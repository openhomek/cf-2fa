# 升级、备份与恢复

[返回首页](../README.md) · [部署指南](DEPLOYMENT.md) · [安全说明](SECURITY.md)

## 原地升级

一键部署用户在自己的仓库审查、同步上游源码，保留 Cloudflare 自动生成的 Worker 名、D1 UUID、路由和 Secrets。Workers Builds 可能在推送后自动部署。不要重新点击部署按钮升级；当前未提供自动 Sync Upstream 工作流。

目标始终是同一个 Cloudflare 账户、Worker、D1、主密钥及认证配置。不删除资源、不重建数据库、不覆盖真实 UUID，不重新生成 VAULT_KEY，不为普通更新重新配置密码。修改 UI 不需要重置任何认证配置。

### 升级前

1. 在已登录网页的设置中导出加密备份；在独立设备安全保存文件和备份密码。
2. 保存部署配置（包括本地 wrangler.toml、现有名称、DB UUID、域名、限流配置），确认数据主密钥原值已经另行备份。
3. 记录目前 Worker 的 Version ID，在 GitHub 核对新提交、Actions 结果、迁移变化，确保没有不希望部署的修改。
4. 本地执行 `git status --short` 和 `git diff` 检查本地修改。不要把含有秘密的输出发到公共 issue。

### 推荐：干净的新 checkout，保留原有部署配置

下面使用新目录进行构建，旧目录仍可用于比对与回退。两条 cd 命令之间需要在终端修改目录名以符合本机实际路径。

```bash
# 在已有项目的上级目录执行，示例假定原目录名为 cf-2fa
git clone https://github.com/openhomek/cf-2fa.git cf-2fa-next
cd cf-2fa-next
diff -u wrangler.toml ../cf-2fa/wrangler.toml
```

diff 返回 1 表示文件有差异，并非一定出错。把原有的部署参数合并到新版 wrangler.toml（不可机械整份覆盖新版配置，若新版增加绑定要一并处理）。确认 Worker 名称和 DB UUID 不变后：

```bash
npm install
npm test && npm run build
npx wrangler whoami
npx wrangler secret list
npx wrangler d1 migrations list DB --remote
```

应能看到原来的两个 Secret 名称。如果未出现，先停止并检查是否指向了错误 Worker。若确有新迁移且已核对兼容性和备份，再执行 `npx wrangler d1 migrations apply DB --remote`。没有新迁移时无需重复初始化。最后：

```bash
npm run deploy
```

### 已按早期教程在 VPS 安装：仅同步项目文件

如果本地 wrangler.toml 已填真实 UUID，且其他代码没有需要保留的本地改动，可在原目录更新。先查看 Git 差异以及上游配置：

```bash
cd /root/cf-2fa
git status --short
git fetch origin main
git diff HEAD FETCH_HEAD -- wrangler.toml
```

以下命令会覆盖列出的代码/文档目录内的本地修改，不移动当前 HEAD，也不会覆盖 wrangler.toml、已有 Secrets 或 .env。它适合当前版本的目录结构；如果上游以后新增配置文件或依赖，需要额外审查。

```bash
git restore --source=FETCH_HEAD --worktree -- \
  public/ src/ scripts/ tests/ migrations/ docs/ tools/ \
  README.md DESIGN.md AGENTS.md package.json .node-version .dev.vars.example
npm install
npm test && npm run build
npx wrangler secret list
npx wrangler d1 migrations list DB --remote
```

确认仍然使用同一个 Worker、DB 和 Secrets。若有待应用迁移，按上述步骤审查并执行；若没有，直接 `npm run deploy`。本方式不是 Git 分支同步（git log 的 HEAD 可能仍是旧提交）；建议以后迁移到干净 checkout，便于准确记录部署版本。不要使用 git reset --hard 或强行覆盖本地配置。

完成更新后验证测试账户、旧账户数量、登录、同步及离线缓存。关闭全部旧标签页和已安装 PWA 后联网重开。如果界面仍旧，见[FAQ](FAQ.md#页面更新后仍然显示旧版本)。

## 备份

### 推荐：应用加密备份

设置 → 数据备份 → 导出加密备份。需要再次验证登录密码，另设至少 16 字符的独立备份密码并确认。生成 vault-日期.backup.json，格式 cf2fa-backup-v1。

备份密码与登录密码、VAULT_KEY 独立。把文件与密码安全分开保管；备份不会自动上传 R2 或第三方。请在独立测试实例验证恢复能力，而不是用真实数据测试公共实例。

### 可选：D1 SQL 导出

用于平台级诊断与恢复，不能直接作为应用的 JSON 备份导入：

```bash
(umask 077; mkdir -p "$HOME/cf-2fa-backups")
npx wrangler d1 export DB --remote --output="$HOME/cf-2fa-backups/database-$(date -u +%Y%m%dT%H%M%SZ).sql"
```

目标目录应限制权限，导出文件同样视为敏感数据，因为包括密文、会话哈希和元数据。导出可能短时阻塞数据库请求。恢复这些密文需要原 VAULT_KEY，SQL 备份不包含主密钥。勿直接把 SQL 文件执行到生产库；需先在隔离数据库验证结构和恢复过程。

## 忘记网站登录密码

在已配置、且具有正确 Cloudflare 授权的项目目录：

```bash
npx wrangler whoami
npx wrangler secret list
npm run auth:configure
```

设置任意非空新密码，两次一致。AUTH_CONFIG 的变化会改变认证 epoch，原在线会话失效；不需要重新生成 VAULT_KEY，不会修改 vault 数据。离线设备不能立即收到撤销通知，最多按客户端离线期限继续访问本地缓存。丢失或被盗设备涉及真实种子时，应到相应服务重新绑定 2FA。

## 数据主密钥丢失

如果 Cloudflare Secret 仍有效而网站能正常打开，立即用独立密码导出加密备份并验证，不要先覆盖 VAULT_KEY。若 Secret 已丢失，优先恢复原值。只有确认独立备份可用时，才考虑使用新 Worker、独立 D1 和新主密钥恢复该备份。若原值和可解密备份都不可用，旧 AES-GCM 密文不能通过重置登录密码解密；请使用各服务的恢复码或重新绑定验证器。

## 回滚代码

优先在 Cloudflare Worker 的 Deployments 页面选择此前正常版本；或根据 [Workers Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) 执行 `npx wrangler rollback` 并确认选中的版本。回滚可能重新启用旧配置或旧静态资源，需重新核对绑定、认证配置和当前数据库兼容性。Worker 版本回滚不等于数据库恢复，也不是密码恢复手段；不要盲目回到存在安全问题的版本。

## D1 时间点恢复

[Time Travel 官方文档](https://developers.cloudflare.com/d1/reference/time-travel/)：Free 账户通常保留最近 7 天历史，Paid 账户通常为 30 天。恢复会原地覆盖数据库全部内容（包括会话和限流记录），并丢失目标时间之后的写入。

仅在真实灾难恢复时操作：停止/隔离业务写入，备份当前数据库、确认目标时间与原主密钥，核对官方文档和部署账号。在确定正确的恢复点前先查询：

```bash
npx wrangler d1 time-travel info DB
```

恢复命令使用明确的数据库名称与目标 bookmark 或 timestamp。不得将恢复写成日常升级步骤。恢复后应重新配置 AUTH_CONFIG 使旧在线会话失效，重新登录验证，检查旧数据及备份，再恢复正常访问。若已有离线设备，还需考虑本地快照和重复 revision；在有独立备份后重新登录/清理旧离线快照以避免显示陈旧数据。

## 停用或卸载

停用前先导出并验证备份。可在 Dashboard 中停用相应路由/Worker；只删除 Worker 不等于删除 D1，且会失去其当前 Secrets。永久删除 D1 会导致数据丢失，因此不提供默认一键删除命令。确认专用资源、保留策略、恢复码和备份后再操作。
