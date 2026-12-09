# 部署指南

[返回首页](../README.md) · [升级维护](MAINTENANCE.md) · [常见问题](FAQ.md)

本指南以 Workers + D1 架构为准。一键部署只需要浏览器；命令行部署需要 Node.js 终端。部署完成后不依赖该终端运行服务。

> 已有实例请直接阅读[原地升级](MAINTENANCE.md#原地升级)，不要重复执行首次创建数据库和主密钥的步骤。

## Cloudflare 一键部署（推荐）

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/openhomek/cf-2fa)

无需 VPS、无需手动创建 D1。使用 GitHub 和 Cloudflare 账号即可开始。

1. 打开[配置生成器（另存为 HTML）](https://raw.githubusercontent.com/openhomek/cf-2fa/main/tools/setup.html)，将原始文件保存为 `setup.html`，在本机浏览器打开，输入自己的登录密码，生成两项 Secrets。独立备份 VAULT_KEY。
2. 点击上方按钮，授权 GitHub 和 Cloudflare，选择新仓库、Worker 和专用 D1 名称。
3. 将生成的 `VAULT_KEY` 与 `AUTH_CONFIG` 填入对应 Secret，不使用模板占位值。
4. 保持部署命令为 `npm run deploy`，点击 Deploy。Cloudflare 自动创建和绑定 D1，脚本构建前端、执行数据库迁移并发布。
5. 打开部署完成的 HTTPS 地址，用刚才设置的密码登录。

如果向导未展示 Secret 表单，在 Worker → Settings → Variables and Secrets 添加两项 Secret 后发布。未配置前 API 保持锁定，不开放公网抢先设置密码的接口。

此入口用于新安装。已有实例必须原地升级，不要重装或重新生成主密钥。根据 [Cloudflare 官方 Deploy Button 文档](https://developers.cloudflare.com/workers/platform/deploy-buttons/) 配置，真实新账号的端到端一键部署仍待验收。

生成器仅在本机运行，不要将它上传第三方 HTML 预览服务。若 file:// 无法使用 Web Crypto，可使用最新桌面 Chrome/Edge 或下述命令行方案。登录密码允许任意非空内容。AUTH_CONFIG 是派生验证值 JSON，不是明文密码。已有实例只需重置密码时不要使用此工具生成的 VAULT_KEY。

Cloudflare 构建配置：Root directory 为仓库根目录，Node 22+（.node-version），Build command 为 npm run build，Deploy command 为 npm run deploy。请确认新 Worker 和 D1 名称不与已有业务冲突。新仓库开启 Git 构建后，推送生产分支可能自动部署；请先审查修改。

## 命令行部署

## 1. 环境准备

- Cloudflare 账户，Workers Free 即可开始测试，已有域名不是必需项。
- Git、Node.js 22 或以上、npm、OpenSSL。
- 可访问 GitHub/npm/Cloudflare API 的网络及交互式终端。
- 独立密码管理器或离线备份位置，用于保存主密钥与恢复码。

```bash
node -v
npm -v
git --version
openssl version
git clone https://github.com/openhomek/cf-2fa.git
cd cf-2fa
npm install
npm test && npm run build
npx wrangler --version
```

当前仓库没有 lockfile，安装依赖可能解析到更新版本；请保留通过测试的本地 lockfile，并在更新前再次运行测试。Wrangler 设备授权要求版本 4.119.0 或以上。如果安装到较早的兼容 4.x 版本，可先运行 `npm install --save-dev wrangler@^4.119.0` 再检查版本。

## 2. 登录 Cloudflare

本机有浏览器：

```bash
npx wrangler login
```

远程 SSH、VPS 或账号在另一台电脑/手机上：

```bash
npx wrangler login --device --browser=false
```

在另一台设备打开终端显示的验证网址（通常是 https://dash.cloudflare.com/oauth2/device），输入短验证码，核对权限并确认。回到终端，等待登录命令报告成功。该模式不需要转发 localhost:8976，也不需要给 VPS 开放额外端口。

```bash
npx wrangler whoami
```

多个 Cloudflare 账户时，请确保选中的账户就是目标账户；必要时在本地配置文件顶层设置正确的 `account_id`。不要将 OAuth 链接中的 code、API Token 或授权文件发给他人。Wrangler 登录权限较广，建议使用受信任的部署设备；不再使用时执行 `npx wrangler logout`。

## 3. 创建并绑定 D1

先确认是否存在专用数据库：

```bash
npx wrangler d1 list
```

仅在没有目标数据库时执行：

```bash
npx wrangler d1 create cf-2fa
```

如果命令提示自动编辑配置，请检查结果，避免出现重复 DB 绑定。也可以在 Cloudflare Dashboard 的 D1 页面手动创建同名数据库，再复制其 UUID。

编辑项目根目录的 `wrangler.toml`，找到并替换原有 D1 配置中的占位 UUID：

```toml
[[d1_databases]]
binding = "DB"
database_name = "cf-2fa"
database_id = "YOUR_D1_DATABASE_UUID"
```

`YOUR_D1_DATABASE_UUID` 必须替换成实际值。数据库名字可自定义，但必须与实际资源一致；代码引用的 binding 必须是 DB。勿使用其他业务项目的数据库。此配置属于本地部署配置，保留一份安全副本，不要把自己的账户或数据库标识提交到公共上游。

初始化数据库：

```bash
npx wrangler d1 migrations list DB --remote
npx wrangler d1 migrations apply DB --remote
npx wrangler d1 execute DB --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
```

确认目标数据库无误后再接受迁移确认。应存在 vault、sessions、login_budget 及 Wrangler 迁移记录等表。正常升级由 migrations apply 仅执行未应用的迁移，不能通过清空数据库来“初始化”。

## 4. 部署 Worker

核对配置中 Worker 名称、兼容日期、静态资源与限流绑定：

```toml
name = "cf-2fa"
main = "src/worker.js"
compatibility_date = "2026-12-01"
workers_dev = true

[assets]
directory = "./dist"
binding = "ASSETS"
run_worker_first = ["/api", "/api/*"]

[[ratelimits]]
name = "LOGIN_LIMIT"
namespace_id = "20261"
simple = { limit = 6, period = 60 }
```

同一账户中独立测试实例应使用不同 Worker 名、独立 D1 及合适的独立限流 namespace_id。仓库配置默认关闭 Worker observability，避免不必要日志。不要添加记录请求体或密钥的日志。

```bash
npm run deploy
```

必须使用项目部署脚本（构建 dist、执行待应用的 D1 迁移，再 Wrangler 部署）。已应用迁移自动跳过。不要仅上传 public 目录、使用 Pages 静态托管或跳过 build。首次使用 workers.dev 时按 Cloudflare 提示设置账户子域名。记录输出的 HTTPS 网址与 Version ID。此时页面可访问但尚不能登录，API 返回 503 属于预期的未配置状态。

## 5. 设置加密主密钥与密码

```bash
npx wrangler secret list
```

| Secret | 必需 | 格式及用途 |
| --- | --- | --- |
| VAULT_KEY | 是 | 64 个十六进制字符（32 字节）；加密/解密 D1 |
| AUTH_CONFIG | 是 | auth 脚本生成的 JSON，包含 16 字节盐和 32 字节验证值的十六进制表示；不是明文密码 |

### 首次配置 VAULT_KEY

仅限从未初始化且没有需恢复的数据的新实例。先在可信终端运行：

```bash
openssl rand -hex 32
```

将输出原值安全保存至密码管理器或独立离线备份。不要复制到 issue、聊天、shell 命令参数、wrangler.toml 或 GitHub Secrets 以外的非预期位置。随后运行并在提示时粘贴：

```bash
npx wrangler secret put VAULT_KEY
```

也可在 Dashboard → Workers & Pages → 对应 Worker → Settings → Variables and Secrets 新增名为 VAULT_KEY 的 Secret。不要选择明文变量类型。

**已有 VAULT_KEY 时跳过生成与上传。** 正常升级不应修改主密钥。若已加密数据存在但 Secret 丢失，先查找原始备份，不要生成新值尝试解锁旧数据。

### 设置登录密码

```bash
npm run auth:configure
```

在交互提示 New password (hidden) 和 Repeat password 中输入相同的非空密码。没有最少长度、大小写或特殊字符要求，但公开网络部署强烈推荐高强度且不复用的密码。密码派生在本地终端完成，上传的是 AUTH_CONFIG，不是密码。脚本使用项目默认 wrangler.toml，不支持直接通过参数传入另一配置或环境；运行前务必确认目标 Worker。

```bash
npx wrangler secret list
```

应看到两个 Secret 的名字，Cloudflare 不会再次显示原值。Secret 更新会创建 Worker 版本；密码重置会使旧在线会话失效。设置完毕无需重新迁移数据库。

## 6. 部署后验收

打开部署输出地址。先用测试账户（公开示例，不用于真实服务）：

| 字段 | 示例 |
| --- | --- |
| 服务 | Example Test |
| 密钥 | JBSWY3DPEHPK3PXP |
| 算法 | SHA1 |
| 位数 | 6 |
| 周期 | 30 |

- [ ] 正确/错误密码、登录限流、刷新及重开浏览器后的会话。
- [ ] 添加测试账户，完整显示密钥、复制与验证码刷新；与可信验证器同一时刻结果一致。
- [ ] 第二个浏览器登录并同步，尝试同时修改，确认冲突不会静默覆盖。
- [ ] 测试二维码图片/URI 导入、备份导出和合并恢复。
- [ ] 成功联网缓存后断网重开同一网址，确认只读和验证码；恢复网络后同步。
- [ ] 设备注销、退出登录、移动端和深色主题。
- [ ] 无登录访问 /api/vault 应为 401；配置缺失时为 503。检查 API 不被缓存，CSP 等响应头有效。

可用以下无凭据命令检查公开配置接口及未认证行为（先把域名替换为自己的）：

```bash
BASE=https://your-worker.your-subdomain.workers.dev
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/api/auth"
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/api/vault"
curl -sI "$BASE/"
```

正常配置的前两个状态码分别为 200、401。auth 仅返回公开盐和迭代数。请勿在测试命令中加入真实 Cookie、密钥或密码。免费版 CPU、真实浏览器离线安装和服务端安全仍需实际验收；不建议把真实账户直接迁入试用环境。

## 7. 可选：绑定自定义域名

在已有 Cloudflare 托管的 Zone 下选择未占用的子域名，例如 otp.example.com。

Dashboard → Workers & Pages → CF-2FA Worker → Settings → Domains & Routes → Add → Custom Domain。

为保证后续 Wrangler 部署保留相同配置，可在本地 wrangler.toml 中记录：

```toml
[[routes]]
pattern = "otp.example.com"
custom_domain = true
```

Cloudflare 管理相应 DNS 与证书。不要覆盖已有业务域名；检查证书和 HTTPS 后再迁移。若需要仅开放自定义域名，按实际需要评估并设置 workers_dev=false，以及 preview_urls=false，再部署并验证。域名切换意味着新浏览器 Origin：旧 Cookie、IndexedDB 和 Service Worker 不共享，必须在新域名重新登录并同步。云端数据库数据保持不变。

## 8. 费用与配额

项目只依赖 Workers 静态资源/API 和 D1，不需要开启 R2、KV、Paid Workers 或长期付费 VPS。Cloudflare Free 的额度由整个账户及平台政策决定，不是该项目独占。Workers Free 通常为每日 100,000 次动态请求、单次 10ms CPU；D1 Free 的恢复窗口为 7 天。不要据此保证任意规模、任意流量永远免费，尤其要实测加密文档较大时的 CPU 和 D1 配额。当前客户端可见且已登录时约每分钟同步一次，不为每个 TOTP 倒计时请求服务器。

部署前查看 [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)、[Workers limits](https://developers.cloudflare.com/workers/platform/limits/)、[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)、[D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)。如果原账户启用了付费套餐或其他服务，需在账单页面另行确认费用。

## 官方文档

[Wrangler 登录](https://developers.cloudflare.com/workers/wrangler/commands/general/) · [D1 Wrangler 命令](https://developers.cloudflare.com/d1/wrangler-commands/) · [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

一键部署创建的仓库可使用 Workers Builds 自动构建部署。尚未提供自动 Sync Upstream 工作流；密码初始化可通过离线生成器或 CLI 脚本完成。
