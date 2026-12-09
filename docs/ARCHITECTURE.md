# 架构设计

[返回首页](../README.md) · [开发指南](DEVELOPMENT.md)

## 技术选型

| 层级 | 实现 |
| --- | --- |
| 前端 | 原生 HTML/CSS/ES Modules，esbuild 构建，局部 DOM 更新 |
| 动效 | CSS 和 Web Animations API；遵循 DESIGN.md |
| 二维码 | jsQR 识别、qrcode 生成，本地打包 |
| Worker | src/worker.js；静态资源及同源 JSON API |
| 存储 | D1 + Worker Secrets |
| 密码与数据加密 | Web Crypto；本地配置脚本使用 Node Crypto |
| 离线 | Service Worker + IndexedDB |
| 测试 | node:test + Playwright Chromium |

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Worker
    participant D as D1
    B->>W: GET /api/auth
    W-->>B: salt, iterations
    B->>B: PBKDF2 password proof
    B->>W: POST /api/login
    W->>D: Write hashed session
    W-->>B: Secure HttpOnly cookie
    B->>W: GET /api/vault
    W->>D: Read revision and ciphertext
    W->>W: AES-GCM decrypt
    W-->>B: Authorized entries, revision
    B->>B: Local OTP and encrypted offline cache
```

## D1 数据模型

| 表 | 用途 |
| --- | --- |
| vault | 固定 id=1，revision、ciphertext、updated_at；整个账户数组加密 |
| sessions | 会话 id、token_hash、auth_epoch、创建/到期时间、User-Agent |
| login_budget | 全局 5 分钟窗口及尝试计数 |

当前不是按账户逐行存储，写入时校验整个 vault，读取旧密文验证密钥，再对 revision 使用条件更新。若另一设备先写入，返回 409，前端同步后由用户重新操作，不进行自动冲突合并。账户上限 500 个，规范化 JSON 不超过 450,000 字节（请求体上限 600,000 字节，因此接近极限时还受传输格式限制）。实际可用规模还取决于平台 CPU/存储。TOTP 每个周期在本机计算；服务端不存放动态验证码。

## API 参考

仅用于本站前端，同源 HTTPS JSON；没有开放给第三方的免登录 OTP API。除了 auth 和 login，均需要有效会话。不要把真实 proof 或密钥写入日志。

| 方法 | 路径 | 请求 / 说明 |
| --- | --- | --- |
| GET | /api/auth | 返回 salt、iterations |
| POST | /api/login | proof，成功设置 Cookie |
| GET | /api/vault | entries、revision、expires、sessionId、serverTime |
| PUT | /api/vault | revision、entries；返回新 revision 与会话信息 |
| POST | /api/export-authorize | proof，备份导出前再次验证 |
| GET | /api/sessions | current、sessions |
| DELETE | /api/sessions | id；注销指定会话 |
| POST | /api/logout | 注销当前会话并清除 Cookie |

常见响应码 400（格式或校验错误）、401（未授权或密码错误）、403（来源检查）、409（修订冲突）、413（体积限制）、415（非 JSON 请求）、429（限流）、503（配置/数据库/加密等运行错误）。未知认证后路径返回 404。该接口为内部实现，不承诺版本间第三方兼容。

## 前端与 PWA

build.mjs 构建 dist 并使用内容摘要生成 JS/CSS/theme 文件名；同一 Service Worker 缓存版本保存完整应用外壳。后台同步时修订号未变化不重建账户 DOM。离线时禁止修改，按最近一次成功同步及会话时间读取本地加密快照。

完整的信任边界见[安全说明](SECURITY.md)。
