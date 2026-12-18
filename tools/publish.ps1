# 发布网站到 Cloudflare（静态网站 + 订单与售后系统 + D1 数据库，无限次免费发布）
# 由「发布网站.bat」调用，一般不用直接运行本文件。
$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

function Fail($msg) {
  Write-Host ''
  Write-Host "❌ $msg" -ForegroundColor Red
  exit 1
}

Write-Host '=== 发布网站到 Cloudflare（免备案 · 不限发布次数） ===' -ForegroundColor Cyan
Write-Host ''

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Fail '没有找到 Node.js。请先安装 Node.js 22.23+：https://nodejs.org ，装好后重新双击发布。'
}

if (-not (Test-Path 'node_modules/cf/bin/cf') -or -not (Test-Path 'node_modules/@cloudflare/vite-plugin')) {
  Write-Host '第一次使用：正在安装 Cloudflare 构建组件（只需要一次）……'
  cmd /c 'npm install --no-audit --no-fund'
  if ($LASTEXITCODE -ne 0) { Fail '组件安装失败，请检查网络后重试。' }
}

function Test-CfAuth() {
  try {
    $raw = (node "node_modules/cf/bin/cf" auth whoami 2>$null | Out-String)
    if (-not $raw) { return $false }
    return (($raw | ConvertFrom-Json).authenticated -eq $true)
  } catch { return $false }
}

Write-Host '正在检查 Cloudflare 登录状态……'
if (-not (Test-CfAuth)) {
  Write-Host ''
  Write-Host '第一次发布需要登录 Cloudflare：马上会打开浏览器，请在弹出的网页上核对授权码并点「Confirm / Allow（授权）」……' -ForegroundColor Yellow
  node "node_modules/cf/bin/cf" auth login
  if (-not (Test-CfAuth)) { Fail 'Cloudflare 登录未完成，请重新双击发布并在网页完成授权。' }
  Write-Host '✅ Cloudflare 登录授权成功！' -ForegroundColor Green
}

# 读取或初始化本地部署配置（保存在 .cloudflare/deploy.json，不会提交到 GitHub）
New-Item -ItemType Directory -Force -Path '.cloudflare' | Out-Null
$deployFile = Join-Path (Get-Location) '.cloudflare\deploy.json'
$deployCfg = $null
if (Test-Path $deployFile) {
  try { $deployCfg = Get-Content -LiteralPath $deployFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch {}
}

if (-not $deployCfg -or -not $deployCfg.workerName) {
  Write-Host ''
  Write-Host '首次初始化部署配置（仅保存在本机 .cloudflare/deploy.json，以后可随时修改）：' -ForegroundColor Cyan
  $workerName = ''
  while (-not $workerName) {
    $inputName = (Read-Host -Prompt '1. 请输入 Worker 项目名称（仅小写字母、数字和连字符，直接回车默认 my-online-shop）').Trim().ToLower()
    if (-not $inputName) { $inputName = 'my-online-shop' }
    if ($inputName -match '^[a-z0-9][a-z0-9-]{0,62}$') {
      $workerName = $inputName
    } else {
      Write-Host '   格式不正确：请只使用小写字母、数字和连字符（-），且以字母或数字开头。' -ForegroundColor Yellow
    }
  }

  $customDomain = (Read-Host -Prompt '2. 请输入要绑定的自定义域名（选填，如 shop.example.com；留空则只使用 workers.dev 预览地址）').Trim()
  $customDomain = $customDomain -replace '^https?://', '' -replace '/.*$', ''

  $deployCfg = [PSCustomObject]@{
    workerName   = $workerName
    dbName       = "$workerName-db"
    customDomain = $customDomain
  }
  $cfgJson = $deployCfg | ConvertTo-Json -Depth 4
  [System.IO.File]::WriteAllText($deployFile, $cfgJson, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "✅ 已保存本地部署配置：Worker=$workerName, D1=$workerName-db" -ForegroundColor Green
}

$workerName = [string]$deployCfg.workerName
$customDomain = ([string]$deployCfg.customDomain).Trim()

# 若配置了自定义域名，检查对应 Zone 是否已在 Cloudflare 激活（Active 后自动绑定域名）
$domainActive = $false
$env:CF_BIND_DOMAIN = '0'
if ($customDomain) {
  try {
    $zRaw = (node "node_modules/cf/bin/cf" zones list 2>$null | Out-String)
    if ($zRaw) {
      $zArr = $zRaw | ConvertFrom-Json
      foreach ($z in $zArr) {
        if ($z -and $z.status -eq 'active' -and ($customDomain -eq $z.name -or $customDomain.EndsWith('.' + $z.name))) {
          $domainActive = $true
          $env:CF_BIND_DOMAIN = '1'
          break
        }
      }
    }
  } catch {}
}

# 检查远端 Worker 是否已设置过 ADMIN_PASSWORD；首次发布自动引导设置一次
$hasAdminPw = $false
try {
  $secRaw = (node "node_modules/cf/bin/cf" workers secrets list --worker $workerName 2>$null | Out-String)
  if ($LASTEXITCODE -eq 0 -and $secRaw) {
    $secArr = $secRaw | ConvertFrom-Json
    foreach ($s in $secArr) {
      if ($s.name -eq 'ADMIN_PASSWORD') { $hasAdminPw = $true; break }
    }
  }
} catch {}

if (-not $hasAdminPw) {
  Write-Host ''
  Write-Host '检测到这是首次部署到 Cloudflare，需要先设置一次后台密码（以后发布不再询问）：' -ForegroundColor Yellow
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'setup-secrets.ps1')
  if ($LASTEXITCODE -ne 0) { Fail '首次配置并部署未完成，请重试。' }
} else {
  Write-Host ''
  Write-Host '正在打包并发布到 Cloudflare……' -ForegroundColor Cyan
  node "node_modules/cf/bin/cf" deploy
  if ($LASTEXITCODE -ne 0) { Fail '发布失败，请把上面的报错信息记录下来排查。' }
}

Write-Host ''
Write-Host '====================================================' -ForegroundColor Green
Write-Host '✅ 发布成功！（本次不消耗任何发布点数，不限发布次数）' -ForegroundColor Green
if ($domainActive) {
  Write-Host "🌐 你的正式店铺网址：https://$customDomain" -ForegroundColor Green
  Write-Host "📦 订单与售后后台：  https://$customDomain/admin.html" -ForegroundColor Green
} else {
  Write-Host '🌐 请访问上方 Cloudflare 输出的 workers.dev 网址打开店铺（后台地址为 网址/admin.html）。' -ForegroundColor Green
  if ($customDomain) {
    Write-Host ''
    Write-Host "💡 自定义域名 $customDomain 待激活提示：" -ForegroundColor Yellow
    Write-Host '   请先在 Cloudflare 控制台添加该域名，并按控制台提示修改域名注册商的 Nameservers。' -ForegroundColor Yellow
    Write-Host '   等域名状态显示为 Active 后，再次双击「发布网站.bat」即可自动绑定正式域名与 HTTPS！' -ForegroundColor Yellow
  }
}
Write-Host '====================================================' -ForegroundColor Green
