# 配置 Cloudflare 订单后台密码与新订单提醒邮箱（密钥加密上传至 Cloudflare Worker，不会写入代码仓库）
$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

function Read-SecretPlain($prompt) {
  $sec = Read-Host -Prompt $prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Test-CfAuth() {
  try {
    $raw = (node "node_modules/cf/bin/cf" auth whoami 2>$null | Out-String)
    if (-not $raw) { return $false }
    return (($raw | ConvertFrom-Json).authenticated -eq $true)
  } catch { return $false }
}

if (-not (Test-CfAuth)) {
  Write-Host '需要先登录 Cloudflare：马上会打开浏览器，在网页上确认授权（Confirm / Allow）即可……' -ForegroundColor Yellow
  node "node_modules/cf/bin/cf" auth login
  if (-not (Test-CfAuth)) {
    Write-Host '❌ Cloudflare 登录未完成，请重试。' -ForegroundColor Red
    exit 1
  }
}

# 读取本地部署配置里的自定义域名，判断是否已激活
$env:CF_BIND_DOMAIN = '0'
$deployFile = Join-Path (Get-Location) '.cloudflare\deploy.json'
if (Test-Path $deployFile) {
  try {
    $deployCfg = Get-Content -LiteralPath $deployFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $customDomain = ([string]$deployCfg.customDomain).Trim()
    if ($customDomain) {
      $zRaw = (node "node_modules/cf/bin/cf" zones list 2>$null | Out-String)
      if ($zRaw) {
        $zArr = $zRaw | ConvertFrom-Json
        foreach ($z in $zArr) {
          if ($z -and $z.status -eq 'active' -and ($customDomain -eq $z.name -or $customDomain.EndsWith('.' + $z.name))) {
            $env:CF_BIND_DOMAIN = '1'
            break
          }
        }
      }
    }
  } catch {}
}

Write-Host ''
Write-Host '=== 设置订单后台密码与提醒邮箱（Cloudflare） ===' -ForegroundColor Cyan
Write-Host '提示：输入密码或授权码时屏幕不会显示字符，输完按回车即可。' -ForegroundColor DarkGray
Write-Host ''

$adminPw = ''
while ($adminPw.Length -lt 6) {
  $adminPw = Read-SecretPlain '1. 请输入订单后台登录密码 ADMIN_PASSWORD（必填，至少 6 位）'
  if ($adminPw.Length -lt 6) {
    Write-Host '   密码至少需要 6 位，请重新输入。' -ForegroundColor Yellow
  }
}

Write-Host ''
Write-Host '2. 新订单 / 新售后邮件提醒（选填：如果不需要邮件提醒，直接按回车跳过）' -ForegroundColor Cyan
$smtpHost = (Read-Host -Prompt '   发信服务器 SMTP_HOST（如 smtp.qq.com / smtp.gmail.com，可留空）').Trim()

$secrets = @{ ADMIN_PASSWORD = $adminPw }

if ($smtpHost) {
  $smtpPort = (Read-Host -Prompt '   端口 SMTP_PORT（直接回车默认 465）').Trim()
  if (-not $smtpPort) { $smtpPort = '465' }

  $smtpUser = (Read-Host -Prompt '   发信邮箱地址 SMTP_USER（如 12345@qq.com）').Trim()
  $smtpPass = Read-SecretPlain '   邮箱授权码 / 应用专用密码 SMTP_PASS（留空则暂不启用邮件提醒）'
  $notifyTo = (Read-Host -Prompt "   接收提醒邮箱 NOTIFY_EMAIL（直接回车默认发给 $smtpUser）").Trim()
  if (-not $notifyTo) { $notifyTo = $smtpUser }

  if ($smtpUser -and $smtpPass) {
    $secrets['SMTP_HOST'] = $smtpHost
    $secrets['SMTP_PORT'] = $smtpPort
    $secrets['SMTP_USER'] = $smtpUser
    $secrets['SMTP_PASS'] = $smtpPass
    if ($notifyTo) { $secrets['NOTIFY_EMAIL'] = $notifyTo }
  } else {
    Write-Host '   未填写邮箱授权码，本次跳过邮件提醒配置（以后可随时双击「设置后台密码与邮箱.bat」补填）。' -ForegroundColor Yellow
  }
}

New-Item -ItemType Directory -Force -Path '.cloudflare' | Out-Null
$tmpSecrets = Join-Path (Get-Location) '.cloudflare\tmp-secrets.json'
try {
  $jsonText = $secrets | ConvertTo-Json -Compress
  [System.IO.File]::WriteAllText($tmpSecrets, $jsonText, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host ''
  Write-Host '正在将加密配置同步并部署到 Cloudflare……' -ForegroundColor Cyan
  node "node_modules/cf/bin/cf" deploy --secrets-file "$tmpSecrets"
  if ($LASTEXITCODE -ne 0) {
    Write-Host '❌ 上传配置失败，请检查上方提示后重试。' -ForegroundColor Red
    exit 1
  }
  Write-Host '✅ 后台密码与提醒配置已加密保存至 Cloudflare！' -ForegroundColor Green
} finally {
  if (Test-Path $tmpSecrets) { Remove-Item -Force $tmpSecrets -ErrorAction SilentlyContinue }
}
