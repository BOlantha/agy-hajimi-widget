# 分发与上架清单（Hajimi Widget）

> 本文件是发布操作手册，**不包含在插件发布包内**。以下信息于 2026-12-28 核对自各官方/社区文档；发布前请再确认最新规则。

## 0. 先决条件（本地现状）

- [x] **GitHub**：已接入现成仓库 <https://github.com/BOlantha/agy-hajimi-widget>（`origin` 已设为 `git@github.com:BOlantha/agy-hajimi-widget.git`，本地 `core.sshCommand` 指向 Windows OpenSSH 并读取 `~/.ssh/config`；账号 `BOlantha` 已通过 SSH 认证）。
- [x] **身份字段**：`plugin.json` 的 `author` 为 `BOlantha`、`repository`/`homepage` 已指向该 GitHub 仓库。
- [x] **许可证**：`LICENSE` 采用仓库现有的 **GPL-3.0**（推送到 `main` 时保留了远端初始提交的 GPL-3.0 LICENSE）；来自 `dsh-whale-widget` 的 MIT 部分保留在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)；素材决定沿用现有文件，见 [PROVENANCE.md](PROVENANCE.md)。
- [x] **素材决定（已确认沿用）**：`assets/dsniang.png`、`assets/rua.gif` 以及 7 个提示音继续沿用现有素材，不替换/不移除；来源与许可范围见 [PROVENANCE.md](PROVENANCE.md)（其 `assets/**` 不在 MIT 范围，如实记录 as-is 来源；若原作者提出权利主张再替换或移除）。
- [ ] **官方市场合规风险**：本插件用插件 sidecar + 本地 CDP 注入 Antigravity App 页面。官方文档支持插件 sidecar；但 UI 注入是否能通过 Google 人工审核无法保证，最终以 Marketplace review 为准。

## 1. 本地打包（已就绪）

```powershell
node scripts/package-release.mjs
```

产物：`dist/agy-hajimi-widget-0.1.1/` 与 `dist/agy-hajimi-widget-0.1.1.tar.gz`（只含 `plugin.json`、两份 README、`LICENSE`、`PROVENANCE.md`、`THIRD_PARTY_NOTICES.md`、`agy-market.json`、`assets/`、`sidecars/`，不含 tests / 文档 / 脚本；脚本会检查 `plugin.json` 顶层字段白名单、logo 存在、sidecar.json 字段、无 symlink）。脚本同时输出 tar.gz 的 `sha256`。

本地安装验证（发布前可在自己的 Antigravity 上用发布包验证一次）：

```powershell
# 解压到你的插件目录后用 Antigravity 验证；或把解压目录作为本地插件安装
agy plugin validate --strict <解压目录>
agy plugin install <解压目录>
```

> 本机 PATH 里暂未找到 `agy` CLI（只有 `agy-desktop-helper.exe`/`agy-desktop-rtc.exe`）；需要你先让 `agy` 可用，或用 App 内 Plugins 页面安装/验证。

## 2. 渠道一：GitHub（源码 + Release）

1. 在 GitHub 新建仓库（建议名 `agy-hajimi-widget`，公开）。
2. `plugin.json` 已含 `repository` / `homepage`（https://github.com/BOlantha/agy-hajimi-widget）。
3. 推送代码并发布正式 Release（`v0.1.1` 已于 2026-12-29 发布；`v0.1.0` 保持不可变）：
   ```powershell
   git push -u origin main
   git tag v0.1.1
   git push origin v0.1.1
   # 用网页或 gh CLI 创建 Release，上传 dist/agy-hajimi-widget-0.1.1.tar.gz（正式 Release，不要 Draft/Pre-release）
   ```
4. 仓库 About topics 已通过 API 设置：`antigravity-plugin`、`antigravity`、`agy`、`google-antigravity`、`desktop-widget`、`quota-monitor`、`hajimi`、`speech-bubble`；Release 已创建并上传 `agy-hajimi-widget-0.1.1.tar.gz`（2026-12-29）；`v0.1.0` 的附件保留不覆盖。
5. 用户可通过 `agy plugin install https://github.com/BOlantha/agy-hajimi-widget` 安装；或下载 Release tar.gz 解压到 `~/.gemini/config/plugins/agy-hajimi-widget` 后重启 Antigravity App。

## 3. 渠道二：官方 Antigravity Marketplace

官方文档（2026-12-26 版）说明：通过 **Antigravity Marketplace partner intake form** 提交，需人工/合作审核，无自助上传接口。

- 提交入口：<https://forms.gle/2EX5RFYPoJe1UgxR9>（Google 表单，需要你的 Google 账号；我无法代填/代登录）
- 提交前检查：`plugin.json` 含 `name`、`displayName`、`description`、`version`、`logo`、`author`（`suggestedPrompts` 为建议项，本插件暂无对应 agent 技能，故未填）；`README.md` 与 `assets/logo.png` 已随包；建议同时提供 GitHub 仓库与 Release 链接。
- 已具备：`$schema`、`name=agy-hajimi-widget`（kebab-case）、`displayName=AGY Hajimi Widget`、`version=0.1.1`、`logo=assets/logo.png`（512×512 PNG）、`author`、`license=GPL-3.0-only`、`keywords`。
- 待补：Google 表单里的联系人/邮箱/说明（`repository`/`homepage` 已填好）；另外由你自行用 `agy plugin validate --strict` 验证（本机缺 `agy` 命令）。
- 审核通过后（partner 目录）可用深链：
  - `antigravity://plugin/agy-hajimi-widget?marketplace=antigravity-plugins-partners`
  - `antigravity://customizations/marketplaces/antigravity-plugins-partners/plugins/agy-hajimi-widget`
  - `https://antigravity.google/docs/marketplace/?plugin=agy-hajimi-widget#browse-marketplace-plugins`
- 官方参考：<https://antigravity.google/docs/build-plugins.md>、<https://antigravity.google/docs/sidecars.md>、<https://antigravity.google/docs/marketplace/>

> 备注：有社区项目（如 agy-capsule 的 issue）反馈官方市场对客户端 UI 增强类插件审核较严/不支持自助上传；Sidecar 在官方文档中是受支持组件，但本插件能否过审以官方审核为准，请同时用社区渠道与 GitHub 分发。

## 4. 渠道三：社区 AGY Market（明确欢迎 CDP UI 增强插件）

AGY Market 是 Antigravity 右侧 Sidebar 的社区插件市场（客户端：<https://github.com/azwosile/agy-market>，目录：<https://github.com/azwosile/agy-market-catalog>）。其投稿指南明确欢迎 Sidecar / CDP 宿主界面增强插件（仅标注提示徽章）。

### 4.1 Track 1：官方认证目录（一次 PR，之后自动同步新版本）

条件：
- 仓库创建满 24 小时（未满会挂 `pending: repo-age`，满后自动复审合并）；建议有 ≥3 个非空提交（不同 tree hash，本仓库已有大量提交）。
- 至少一个正式 SemVer Tag / Release；推荐上传 `dist/agy-hajimi-widget-0.1.1.tar.gz`（预构建自包含包，无需 npm）；**Tag 一旦发布不要 force-push 或覆盖同名资产**，修问题发新版本号。
- `plugin.json` 只能含官方 v1 的 15 个顶层键（本仓库已符合；已写 `$schema`、`license`、`keywords` 等，均在白名单内）。
- 已添加 `agy-market.json`（`categories: ["ui-themes","monitoring-quota"]`、`platforms: ["win32"]`、`releaseAsset: "agy-hajimi-widget-0.1.1.tar.gz"`），若版本号变化请同步修改 `releaseAsset`。

步骤：
1. Fork <https://github.com/azwosile/agy-market-catalog>。
2. 在 `data/plugins/` 新建唯一 YAML 文件：`data/plugins/bolantha__agy-hajimi-widget.yml`（全小写，双下划线；与仓库 URL 一致）。
3. 填入以下模板（已按本仓库填好）：
   ```yaml
   url: https://github.com/bolantha/agy-hajimi-widget
   pluginRoot: .
   category: ui-themes
   description:
     zh: 面向 Antigravity 桌面的 Gemini娘浮窗挂件：实时额度气泡、逐模型 token 账本、提醒、音效与可拖拽编辑的自定义气泡框。
     en: Gemini-chan desktop widget for Antigravity with live quota bubbles, a per-model token ledger, reminders, sounds and a draggable speech-bubble frame editor.
   ```
   （本仓库实际 YAML：`data/plugins/bolantha__agy-hajimi-widget.yml`，`url: https://github.com/bolantha/agy-hajimi-widget`；分类可只用 `ui-themes` 或 `monitoring-quota`；YAML 缩进 2 空格、不要 Tab、不要手写 `sha256` 等机算字段；一个 PR 只加这一个 `.yml` 文件。）
4. 提 PR，等待自动门禁/维护者审核合并。合并后每 30 分钟自动同步 SemVer Release。**已提交：<https://github.com/azwosile/agy-market-catalog/pull/92>**（Track 1；新仓库未满 24 小时时会挂 `pending: repo-age`，满 24 小时后自动复审合并；简介文案已同步为 Gemini娘 / Gemini-chan）。

### 4.2 免 PR 快捷通道：Track 2 / Tier-0
- 给 GitHub 仓库加 topic `antigravity-plugin` → 每 6 小时自动发现进入 Track 2（用户需在 AGY Market 设置开启“实验性 Track 2”可见）。
- 或在 agy-market-catalog 开 Issue（`.github/ISSUE_TEMPLATE/nominate-plugin.yml`）提名任意公开仓库，进入 `unverified-index.json`。

## 5. 渠道四：Awesome Antigravity Plugins 社区列表

- `biTQ-m/awesome-antigravity-plugins`（<https://github.com/biTQ-m/awesome-antigravity-plugins>）收录社区工具与插件，包含 Desktop tools / Pets & stickers / Interface controls 等分区；收录后可被社区用户发现。按该仓库 CONTRIBUTING（PR/Issue）提交一条链接+简介；需要 GitHub 仓库公开后你手动提交（没有 gh 登录态我无法代开 PR）。
- **已提交 PR：<https://github.com/biTQ-m/awesome-antigravity-plugins/pull/228>**（Pets & stickers / 桌宠与表情，双语同步；简介文案已用 Gemini-chan / Gemini娘；本地 `python scripts/validate.py` 通过：321 社区插件 + 63 Marketplace = 384 条）。等待维护者审核合并。
- `rdmgator12/awesome-antigravity-plugins`（<https://github.com/rdmgator12/awesome-antigravity-plugins>）是官方 Google/partner 市场插件的自动整理目录；等官方 Marketplace 上架后自然覆盖，不需要单独提交。

## 6. 其它/不建议的渠道

- **npm**：AGY Market 与 `agy plugin install` 都不需要 npm 发布；本机 `npm whoami` 返回 E401（未登录）。无需走 npm（若以后想扩大发现，可另发 npm 包并参考 AGY Market 多源发现，但不是必要步骤）。
- **VS Code / Open VSX Marketplace**：不适用——本插件是 Antigravity App 的 sidecar/UI 注入，不是 IDE 扩展。
- **Gitee / GitCode 镜像**（可选）：面向中国大陆访问，可手动镜像 GitHub 仓库；不是必需，且需对应账号。
- **社区发帖/推广**（可选，非上架）：Antigravity 相关 Discord/Reddit/V2EX/即刻/小红书等分享 GitHub + 市场链接；需要你的账号或链接后我再准备文案。

## 7. 我现在能/不能做的

- 已完成：logo、`plugin.json` 完整元数据、`sidecar.json` 清理、`LICENSE`、`PROVENANCE.md`、`agy-market.json`、精简版 `README.md`（中文）+ `README.en.md`、老 README 移至 `docs/DEVELOPMENT.md`、打包脚本 `scripts/package-release.mjs`、本地发布包（见 `dist/`）。
- 已完成（2026-12-29）：GitHub 推送 `main` + tag `v0.1.0`、Release + tar.gz 资产、仓库描述/topics；AGY Market 目录 PR #92；awesome-antigravity-plugins PR #228。
- 已完成（2026-12-29，v0.1.1）：对外简介角色名统一为 Gemini娘 / Gemini-chan；重新打包并发布 `v0.1.1`（包含最新 README 致谢与简介）；仓库描述、旧 Release 备注与两个社区 PR 的条目/描述同步更新。`v0.1.0` tag 与附件保持不可变。
- 我不能代做：提交官方 Antigravity Marketplace 的 Google partner intake 表单（<https://forms.gle/2EX5RFYPoJe1UgxR9>，需你的 Google 账号登录）；本机没有 `agy` CLI，`agy plugin validate --strict` 需要你在有 CLI 的环境执行后补填表单。
- 还需你手动做：填官方 partner intake 表单（数据已齐备）；关注 AGY Market PR #92 与 awesome PR #228 审核；如 PR 要求修改再告诉我。
