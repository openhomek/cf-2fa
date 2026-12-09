# Vault · CF-2FA

<p align="center">
  <img src="public/icon.svg" alt="Vault" width="76">
</p>

<p align="center"><strong>部署在 Cloudflare 上的私人两步验证器</strong></p>
<p align="center">
  <img alt="Workers" src="https://img.shields.io/badge/Cloudflare-Workers-F38020">
  <img alt="D1" src="https://img.shields.io/badge/Storage-D1-185747">
  <img alt="Version" src="https://img.shields.io/badge/version-0.1.0-185747">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-offline_read_only-53635d">
</p>

<p align="center">
  <a href="docs/DEPLOYMENT.md">部署指南</a> ·
  <a href="docs/USAGE.md">使用指南</a> ·
  <a href="docs/MAINTENANCE.md">升级与恢复</a> ·
  <a href="docs/FAQ.md">常见问题</a>
</p>

CF-2FA 是面向个人、自托管的 TOTP 密钥管理工具。使用 Cloudflare Workers 运行网页和 API，D1 保存加密后的账户数据，验证码在浏览器本地生成。只需一个访问密码，不需要注册账户，不需要长期运行 VPS，不依赖外部验证码服务。

> **项目状态：0.1.0 试用版。** 默认分支 `main` 提供部署源码，`feat/initial-vault` 保留为开发分支。已完成单元测试、构建和模拟 API 的 Chromium 交互验收；未完成独立安全审计、真实移动设备和所有免费版负载场景验证。请先使用公开测试密钥，保留原验证器和服务恢复码，不要将本项目作为唯一的恢复手段。

## 主要功能

| 功能 | 说明 |
| --- | --- |
| 私人登录 | 单用户、密码登录，固定 365 天会话；登录密码不限制长度与字符组合，必须非空 |
| 验证码 | RFC 6238 TOTP，6/8 位、SHA1/SHA256/SHA512、自定义 5–300 秒周期 |
| 密钥管理 | 首页完整显示密钥，复制验证码、密钥和 URI，查看标准迁移二维码 |
| 添加与导入 | 手动 Base32、标准 otpauth URI、二维码图片上传及粘贴、批量 URI |
| 搜索与组织 | 搜索、分组、收藏置顶、编辑删除、多设备同步和冲突检测 |
| 安全存储 | AES-256-GCM 服务端加密；本地 IndexedDB 独立设备密钥；无公开 OTP API |
| 备份 | 手动导出独立密码保护的加密 JSON，导入合并、D1 Time Travel |
| 离线 | PWA 静态资源缓存，已登录设备离线查看和复制；不能离线修改 |
| 界面 | 自适应 12/8/4 栅格、深浅主题、骨架屏、圆角选择器、复制反馈和弹窗动效 |

界面参考 [DESIGN.md](DESIGN.md)。目前没有公开演示站点；维护者的私人部署不是公共测试环境。可以查看 [Chromium 验收记录及模拟数据截图附件](https://github.com/openhomek/cf-2fa/actions/runs/48225268734)（Actions 附件有保留期限）。

## 快速部署

### Cloudflare 一键部署（推荐）

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/openhomek/cf-2fa)

无需 VPS、无需手动创建 D1。使用 GitHub 和 Cloudflare 账号即可开始。

1. 打开[配置生成器（另存为 HTML）](https://raw.githubusercontent.com/openhomek/cf-2fa/main/tools/setup.html)，将原始文件保存为 `setup.html`，在本机浏览器打开，输入自己的登录密码，生成两项 Secrets。独立备份 VAULT_KEY。
2. 点击上方按钮，授权 GitHub 和 Cloudflare，选择新仓库、Worker 和专用 D1 名称。
3. 将生成的 `VAULT_KEY` 与 `AUTH_CONFIG` 填入对应 Secret，不使用模板占位值。
4. 保持部署命令为 `npm run deploy`，点击 Deploy。Cloudflare 自动创建和绑定 D1，脚本构建前端、执行数据库迁移并发布。
5. 打开部署完成的 HTTPS 地址，用刚才设置的密码登录。

如果向导未展示 Secret 表单，在 Worker → Settings → Variables and Secrets 添加两项 Secret 后发布。未配置前 API 保持锁定，不开放公网抢先设置密码的接口。

此入口用于新安装。已有实例必须原地升级，不要重装或重新生成主密钥。根据 [Cloudflare 官方 Deploy Button 文档](https://developers.cloudflare.com/workers/platform/deploy-buttons/) 配置，真实新账号的端到端一键部署仍待验收。

### 命令行部署

适合 Cloudflare Free 账户。安装 Git、Node.js 22+、npm 和 OpenSSL，使用最新兼容的 Wrangler（跨设备授权需要 4.119.0+）。

```bash
git clone https://github.com/openhomek/cf-2fa.git
cd cf-2fa
npm install
npm test && npm run build
npx wrangler login --device --browser=false
npx wrangler whoami
npx wrangler d1 list
```

在浏览器完成设备授权。若尚未创建专用数据库，执行：

```bash
npx wrangler d1 create cf-2fa
```

把返回的数据库 UUID 填入 `wrangler.toml` 中现有的 `database_id`（保持 `binding = "DB"`，不要追加重复的绑定）。然后：

```bash
npx wrangler d1 migrations apply DB --remote
npm run deploy
npx wrangler secret list
```

首次部署且没有原有数据/主密钥时，生成并独立备份 32 字节十六进制主密钥（`openssl rand -hex 32`），再通过交互命令粘贴：

```bash
npx wrangler secret put VAULT_KEY
npm run auth:configure
```

按提示输入两次自己的非空登录密码。访问部署输出的 HTTPS 地址，使用公开测试密钥 `JBSWY3DPEHPK3PXP` 检查验证码。

**已有实例不要重新创建数据库、重新生成 VAULT_KEY 或重置密码。** 更新方法见[原地升级指南](docs/MAINTENANCE.md)。完整配置、图形控制台、跨设备授权和验收步骤见[部署指南](docs/DEPLOYMENT.md)。

一键部署使用 Workers Builds 自动构建；暂未提供 Sync Upstream 自动上游同步工作流。更新时必须复用现有 Worker、D1 和 Secrets。

## 架构

```mermaid
flowchart LR
    B["浏览器 / PWA"] -->|"HTTPS · Cookie"| W["Cloudflare Worker"]
    W -->|"AES-GCM 密文 · 会话哈希"| D["D1"]
    S["Worker Secrets"] --> W
    B -->|"本地 TOTP"| T["6 / 8 位验证码"]
    B -->|"加密快照"| I["IndexedDB"]
    B -->|"静态资源"| C["Service Worker Cache"]
```

无需 KV、R2、Durable Objects、Pages 项目或常驻服务器。D1 当前保存一份带修订号的加密账户文档，最多 500 个账户，同时受 450,000 字节明文 JSON 上限和 Cloudflare 平台限制约束。参见[架构设计](docs/ARCHITECTURE.md)。

## 安全与数据恢复

- 云端必须配置 `VAULT_KEY` 和 `AUTH_CONFIG`；缺失配置时 API 不提供数据。
- 登录密码与数据主密钥分离。忘记登录密码时，使用授权终端运行 `npm run auth:configure`，不需要重建数据库。
- Cloudflare 不会再次显示已保存的 Secret 原值。丢失数据主密钥后，除非有原值或独立加密备份等恢复来源，否则不能解密旧数据。不要随意覆盖主密钥。
- 这是服务端加密，不是端到端零知识保险库。受信任的浏览器必须能读取原始密钥，Cloudflare 管理权限、同源恶意脚本或被入侵的设备可能获取数据。
- 在线会话固定 365 天；离线授权从最近一次成功同步起最多 30 天且不超过会话到期时间。离线期限属于客户端策略，无法立即远程撤销离线设备。

详见[安全说明](docs/SECURITY.md)和[升级与恢复](docs/MAINTENANCE.md)。

## 文档目录

| 文档 | 内容 |
| --- | --- |
| [部署指南](docs/DEPLOYMENT.md) | 环境、Wrangler、D1、Secrets、域名、免费额度与部署验证 |
| [使用指南](docs/USAGE.md) | 添加、复制、搜索、导入导出、设备管理 |
| [升级与恢复](docs/MAINTENANCE.md) | 无损更新、备份、密码重置、回滚、故障恢复 |
| [常见问题](docs/FAQ.md) | 登录、部署、配置、缓存、数据和费用问题 |
| [PWA 指南](docs/PWA_GUIDE.md) | 安装、离线条件、缓存升级和设备安全 |
| [安全说明](docs/SECURITY.md) | 加密、会话、威胁模型和验收边界 |
| [架构设计](docs/ARCHITECTURE.md) | 组件、数据库、API、同步、限制 |
| [开发指南](docs/DEVELOPMENT.md) | 本地开发、测试、项目结构和贡献 |
| [设计规范](DESIGN.md) / [开发约定](AGENTS.md) | 视觉系统、交互与维护规范 |

## 暂未支持

HOTP、Steam Guard、实时摄像头扫码、Google Authenticator 专用迁移二维码、其他验证器专用文件格式、自动 R2/WebDAV/S3/网盘备份、浏览器扩展、多用户、英文界面。标准 TOTP URI 与普通二维码可用于兼容工具间迁移，但不等同于专用迁移格式。

## 贡献与致谢

欢迎通过 [Issues](https://github.com/openhomek/cf-2fa/issues) 反馈问题；请不要在问题、截图或日志中提交真实密钥、密码、Cookie、OAuth 回调或备份文件。

本项目独立实现，产品功能与文档组织参考 [wuzf/2fa](https://github.com/wuzf/2fa)，没有沿用其 KV 架构或公开 OTP 接口。感谢 Cloudflare、jsQR、node-qrcode 及相关开源工具。本仓库暂未声明独立项目许可证，不应将参考项目的许可证自动视为本项目授权。
