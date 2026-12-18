# 商品展示与在线下单系统（空白初始化版）

一个轻量级静态商品展示站 + 在线下单与售后系统，支持通过本地可视化编辑器管理商品与分类，并通过 **Cloudflare Workers + D1** 一键免费部署上线（也兼容 Netlify Functions）。

本仓库为**空白初始化模板**：不包含任何预置商品、图片/视频、收款码、个人域名或后台密码。

## 目录结构

```text
.
├── 商品编辑器.html            # 本地可视化编辑工具（Edge/Chrome 打开直接读写 site/data.js）
├── 发布网站.bat               # Windows 一键部署到 Cloudflare Workers + D1
├── 设置后台密码与邮箱.bat     # 设置或修改订单后台密码（ADMIN_PASSWORD）与 SMTP 提醒邮箱
├── 使用说明.md                # 完整功能与运营指南
├── cloudflare.config.ts       # Cloudflare Workers + Static Assets + D1 配置（通用模板）
├── cloudflare/                # Cloudflare Worker 入口与原生 SMTP 发信模块
├── netlify/                   # 核心 API 逻辑（core.mjs）与 Netlify Functions 适配
├── site/                      # 静态站点目录（index.html、admin.html、app.js、style.css、data.js 等）
└── tools/                     # 发布脚本与编辑器依赖库
```

## 快速开始

### 1. 本地编辑店铺与商品
1. 用 **Edge 或 Chrome** 打开根目录的 `商品编辑器.html`。
2. 点击右上角 **「📁 连接网站文件夹」**，选择项目中的 `site` 目录并授予读写权限。
3. 在编辑器中配置：
   - **店铺与公告**：店名、头像、主题色、店铺公告、页脚文字
   - **分类与商品**：添加商品分类、商品标题、价格、封面图、规格/发货或邀请码选项、图文/视频详情
   - **联系方式 / 在线下单**：填写联系方式，或开启在线下单并上传收款码（固定金额码 / 通用码）
4. 点击 **「💾 保存」**（将写入 `site/data.js`）。

### 2. 一键打包部署到 Cloudflare
1. 确保本地已安装 **Node.js 22.23+**。
2. 双击 `发布网站.bat`（或在终端执行 `npm install && npm run build` 本地验证构建）：
   - 首次运行会引导登录 Cloudflare 授权；
   - 自动引导填写 Worker 名称与可选自定义域名（保存在本地 `.cloudflare/deploy.json`，已加入 `.gitignore` 不会上传仓库）；
   - 自动引导设置后台密码 `ADMIN_PASSWORD`（至少 6 位）及可选的新订单/售后邮件提醒配置（通过 Cloudflare Secrets 加密保存）；
   - 自动创建 D1 数据库并完成全站部署。
3. 部署完成后，访问 `<你的网站地址>/admin.html` 即可登录订单与售后管理后台。

更多功能细节（帮助文档导入、动态验证码 2FA、纯二维码转换、售后流程、月度营业额统计等）请参阅 [使用说明.md](./使用说明.md)。
