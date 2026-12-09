# 开发指南

[返回首页](../README.md) · [架构设计](ARCHITECTURE.md) · [DESIGN.md](../DESIGN.md) · [AGENTS.md](../AGENTS.md)

## 项目结构

```text
public/              HTML、设计变量、静态图标、PWA、响应头
src/core.js          TOTP、校验、密码派生、AES-GCM
src/worker.js        Worker API、认证、D1
src/client.js        前端数据、同步、业务交互
src/ui.js            通用图标、动效、弹窗
src/select.js        统一圆角选择组件
migrations/          D1 版本化 SQL
scripts/build.mjs    esbuild 与版本化资源
scripts/auth.mjs     远程认证初始化与重置
scripts/check-ui.mjs 隔离 Chromium + 模拟 API 验收
tests/               Node 单元测试
docs/                部署、维护、用户与技术文档
```

## 安装与测试

```bash
git clone https://github.com/openhomek/cf-2fa.git
cd cf-2fa
npm install
npm test
npm run build
```

Node >=22。浏览器验收（只用模拟账户、独立 localhost、模拟 API，无真实数据库访问；不要把实际备份放入测试目录）：

```bash
npm install --no-save playwright@1.56.1
npx playwright install chromium
node scripts/check-ui.mjs
```

Linux 缺少 Chromium 系统依赖时，在受信任的开发环境使用 `npx playwright install --with-deps chromium`。截图输出到 ui-review/，该目录已忽略。GitHub Actions 当前固定 Ubuntu 24.04、Node 22；[最近一次已确认通过的完整 UI 运行](https://github.com/openhomek/cf-2fa/actions/runs/48225268734)。测试不代表完整安全审计。

## 本地 Worker

仅在独立开发 checkout 使用本地数据库和虚构数据。创建 .dev.vars（已被 gitignore 忽略）设置测试 VAULT_KEY、AUTH_CONFIG；可在本地用 Node Crypto 生成与 scripts/auth.mjs 相同格式的测试 verifier。不要运行 npm run auth:configure 初始化本地环境，它会执行远程 Secret 更新。

确保 wrangler.toml 配置有效并指向专用测试资源，禁止 remote=true 或 --remote 指向生产。然后：

```bash
npx wrangler d1 migrations apply DB --local
npm run dev
```

以终端给出的地址访问；Cookie 及 Web Crypto 需要安全上下文，通常使用 localhost。当前并未验证所有 Miniflare 版本的限流绑定；UI-only 迭代优先用独立浏览器验收脚本。真实 Worker 集成测试使用不同 Worker 名、D1 与 Secret。

## 提交规范

复用设计系统，使用独立开发分支，确保未授权请求、错误状态、离线、键盘、320–1440px 布局以及 6/8 位验证码回归。新增 SQL 迁移文件，不改已应用迁移。任何绑定、加密、会话、备份或接口变更要同步维护文档。不得为测试修改生产 Secrets、数据库或路由。上游项目由维护者审查后发布；一键部署创建的用户仓库可能启用 Workers Builds 自动生产部署。推送前核对绑定和迁移。
