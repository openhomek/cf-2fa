# Vault · CF-2FA

**部署在 Cloudflare Workers + D1 的私人 TOTP 验证器。**

密码登录 · 365 天在线会话 · AES-256-GCM 加密存储 · 首页完整显示原始密钥 · PWA 离线读取 · 响应式界面 · 加密备份。

## 快速入口

| 文档 | 链接 |
| --- | --- |
| 项目介绍、快速部署 | [完整 README](https://github.com/openhomek/cf-2fa/blob/feat/initial-vault/README.md) |
| 首次部署 | [DEPLOYMENT.md](https://github.com/openhomek/cf-2fa/blob/feat/initial-vault/docs/DEPLOYMENT.md) |
| 原地升级、备份、密码恢复 | [MAINTENANCE.md](https://github.com/openhomek/cf-2fa/blob/feat/initial-vault/docs/MAINTENANCE.md) |
| 使用指南 | [USAGE.md](https://github.com/openhomek/cf-2fa/blob/feat/initial-vault/docs/USAGE.md) |
| 常见问题 | [FAQ.md](https://github.com/openhomek/cf-2fa/blob/feat/initial-vault/docs/FAQ.md) |
| 开发分支 | [feat/initial-vault](https://github.com/openhomek/cf-2fa/tree/feat/initial-vault) |

当前版本 0.1.0 为试用版本。完整应用和文档在开发分支，尚未合并到 main。请按部署文档指定的分支克隆：

```bash
git clone -b feat/initial-vault https://github.com/openhomek/cf-2fa.git
```

先使用公开测试密钥验收，保留独立恢复方式。不要把私人部署作为公开演示。项目参考 [wuzf/2fa](https://github.com/wuzf/2fa) 的功能和文档结构，但采用独立的 D1 架构。
