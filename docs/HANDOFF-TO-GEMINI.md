# 哈基米挂件后续开发交接（给 Gemini）

> 目标：把面向 Antigravity 的 `hajimi-widget` 继续按本机原版 `dsh-whale-widget` 对齐。只做功能与体验对齐，不追平台/模型差异。
>
> 仓库：`D:\agy-hajimi-widget`（`master`），当前基线 `8525cba`。**保持版本 `0.1.0`、协议 `3`。**

## 1. 现状基线（2026-12-28 18:28）

- 工作区干净，`node --test tests/*.test.mjs` → **74/74 通过**（71 纯逻辑 + 3 无头 Edge E2E）。
- 实机 Antigravity 页面：`http://127.0.0.1:3063/`，`v0.1.0 / protocol=3`，`bubbleFrameId=frame_classic`、`activeRoleId=default`、`sessionNameKeep=12`、records=11、resources=0、outbox=0、error 空、`signalError=null`。
- 宿主 sidecar 最近启动：2026-12-28 18:28:53（运行日志 `~/.gemini/antigravity/sidecar_data/hajimi-widget/widget/logs/sidecar.log`）。
- 已实现并实机/测试验证的重点：
  - 原版 SVG 气泡、压弹联动、打开时序、字号、点击序列（点角色=额度；点气泡=语录/卡片/收起）、5h 行防跳。
  - 气泡框库：经典/圆角/锯齿/自定义 SVG path，底色/描边/透明度/虚线/端点/连接，槽位位移/缩放/显示，**槽位图片**（`slots[k].{kind,imgId,imgScale,imgOpacity}`，来自气泡图库，含命中矩形），文字安全区手填 + 自动测量（形状内接矩形 / 图片不透明范围），每步 / A/B 选项 / 卡片 / 提醒卡可选框。
  - 音频波形裁剪（缩放、平移、拖动选区）、逐模型费用 + USD 汇率（含归档日/月/总汇总逐模型计价）、原版内置角色 DSniang/rua。
  - 对话名（当前页 `document.title` 去 “ - Antigravity” + `sessionNameKeep`，0=不截断）、角色透明像素穿透（凸包 clip-path）。
  - **365 天持久化日汇总表** `daily-summary.json`；账本按日汇总在无筛选时读该表。
  - **桌面标题栏避让**（`navigator.windowControlsOverlay`）与 **触摸长按 1500ms** 打开菜单。
  - 文档：`README.md`、`REVIEW-FOR-ANTIGRAVITY.md` 已同步（修改后继续同步）。

## 2. 硬约束

1. **不要再改气泡视觉方向**：用户已多次确认现有气泡是原版对齐结果；不要自创 CSS 椭圆、WAAPI 重播、固定文字位置。改气泡前先读原版 `whale-widget.js` 对应函数。
2. **不做平台/模型差异**：DeepSeek 余额/充值/赠金/余额校正、34 厂商余额模板、Codex、DeepSeek 峰谷/节假日、DSH 真实 usage/审批事件。
3. **检查更新暂不接入**：等上 GitHub；现在只保留“尚未发布到 GitHub”的提示，不联网假检查。
4. **实机只允许宿主 sidecar**：不要并行启动常驻 `node sidecars/widget/main.mjs`。宿主侧车与独立 Node 侧车会各自持有不同 rev 的内存 store，交替回包导致设置/框切换回弹（历史故障见 `README.md` 2.9）。临时注入只用 `--once`。
5. **改到 `settings` 新字段时必须重启宿主 sidecar**：`--once` 只换页面脚本，旧宿主内存的清洗逻辑不会保存新字段。
6. 每次交付：全量测试、实机核对、更新两份文档、`git diff --check` 后提交。提交身份用：
   `git -c user.name='DSH Reviewer' -c user.email='dsh-reviewer@local' commit -m '...'`
7. 中文回复，改动保持简洁；不提升版本号、不改协议号。

## 3. 待办（按优先级）

### P1. 后台 / 非当前会话标题（对话名完整性）

- 现状：`sessionLabel()` 只读当前页面 `document.title`，去掉 ` - Antigravity`；泛化标题回退短会话 ID。后台/非当前会话拿不到真实标题。
- 要做：在不伪造的前提下，尽可能从 Antigravity 的页面状态/会话列表/transcript 元数据取到稳定标题；取不到继续回退短 ID，不能用标题猜测。保留 `sessionNameKeep`（0=不截断）与 `{session}` / `session` 模块 / 提醒卡 / 诊断的统一行为。
- 验收：当前会话标题正确；切到后台会话/无标题时稳定回退；不引入对 Antigravity 私有 API 的强依赖；补单测或 E2E；实机抽查至少两个不同标题会话。

### P2. 角色管理细节

- 现状：角色下拉为 哈基米娘 / DSniang / rua + 用户上传，支持切换、上传、删除；没有原版的置顶/收藏等管理细节。
- 要做：对照原版角色管理（置顶/收藏/排序等），补最实用的能力并持久化；不破坏内置角色和现有上传/删除流程。
- 验收：设置持久化、刷新页面保留；资源上限与清洗规则不变；E2E 覆盖排序/置顶后的下拉顺序；实机只读核对 UI 后恢复用户原设置。

### P3. 审批 / 子代理启发式增强

- 现状：Antigravity 侧审批/子代理是启发式（transcript 工具名/关键词），有单测与 E2E，但可靠性低于 DSH 真实事件；界面已如实标注。
- 要做：看能否从 Antigravity transcript/UI 获得更可靠信号，减少误报/漏报；不能伪称“真实审批事件”；仍保持原有超时、自动关闭、音效、提醒卡行为。
- 验收：既有 waiver/approval 测试全绿；补负样本（非审批工具不误触发、拒绝/允许后正确收起）；实机若无法制造真实审批，文档写清“未实机验证”。

### P4. 原版气泡框更深层对齐（可选，评估收益后再做）

- 现状：框级 `type/path` + 每槽位图片/位移/缩放等已支持。
- 原版还有而本仓库没有的：
  - 每个槽位独立 `svgPreset` / `svgCode`（小泡也能用预设/自定义 SVG，而非只跟随框级 path）。
  - 每条卡片 item / 步骤的 **逐字段 paint 覆盖**（原版 `mergeSlotPaint(frame, override, slot)` / `item.frameOverride`，可只覆盖某个槽位的底色、描边、虚线等）。
- 要做（如做）：先扩展 `sanitizeBubbleFrames` 白名单清洗，再调整 `applyFrame` / `framePreviewSvg` / 编辑器；SVG 代码需严格标签/属性白名单，禁止外链和事件属性。
- 验收：单测覆盖恶意 SVG/非法字段被剥离；E2E 覆盖槽位级 svgCode 与 item 级 paint 覆盖；不影响默认经典框的外观（默认输出保持现有字节/属性）。

### P5. 自行审计出的其它差距

- 先做一次新审计：对比原版 `README.md` / `whale-widget.js` 功能清单与本仓库，列出真正剩余且非平台差异的项，再挑受益最大的做。
- 不要在没把握时大改已稳定模块；优先补测试空白与边界。

## 4. 关键文件

| 文件 | 作用 |
|---|---|
| `sidecars/widget/renderer.mjs` | 页面脚本 + 全部 CSS（大模板字符串，注意反引号 / `${}` 转义）；`applyFrame/frameImageRect/measureFrameAutoSafe/sessionLabel/updateRoleHitMask` 等 |
| `sidecars/widget/settings.mjs` | `DEFAULT_SETTINGS`、`sanitizeSettings`、`sanitizeBubbleFrames`、`sanitizeBubbleSequence` |
| `sidecars/widget/state-store.mjs` | 设置/记录/资源持久化、`summarizeLedger`、`daily-summary.json`（`_accumulateDailyRecord/_rebuildDailySummary`） |
| `sidecars/widget/main.mjs` | `BUILTIN_ASSETS`、`readRequestedAssets`、inject/update、`syncOnce`、sidecar 循环 |
| `sidecars/widget/transcripts.mjs` | Antigravity transcript 解析（审批/子代理/用量信号来源） |
| `tests/*.test.mjs` | `settings`、`state-store`、`integration-advanced`、`integration-features`、`integration` 等 |
| 原版参考 | `C:\Users\Administrator\.dsh\profiles\desktop\node_modules\dsh-whale-widget\assets\whale-widget.js`、同目录 `lib\index.js`、`README.md` |

## 5. 验证与实机手册

```powershell
# 全量测试（期望 tests 74+ / fail 0）
node --test tests/*.test.mjs

# 语法 + 注入脚本编译
node --check sidecars/widget/renderer.mjs
node --check sidecars/widget/settings.mjs
node --check sidecars/widget/state-store.mjs
@'
import vm from 'node:vm';
import { buildInjectScript } from './sidecars/widget/renderer.mjs';
import { getQuotaInfo } from './sidecars/widget/quota-service.mjs';
const quota = await getQuotaInfo({ nowMs: Date.now(), observations: [] });
new vm.Script(buildInjectScript({ quota, bootstrap: null, version: '0.1.0', force: true }));
console.log('inject compile OK');
'@ | node --input-type=module -
```

重启宿主 sidecar（只杀连着 CDP 3060 的宿主嵌入式 sidecar，进程名 `Antigravity.exe` 且命令行含 `register_loader.js main.mjs`），等约 6 秒，然后临时注入：

```powershell
$env:ANTIGRAVITY_LS_ADDRESS='http://127.0.0.1:3063'
node sidecars/widget/main.mjs --once    # 期望 HAJIMI_INJECTED_PAGES=1
```

读取实机快照（Node ESM，使用仓库的 `evalOnTarget`）：

```js
import { evalOnTarget } from './sidecars/widget/main.mjs';
const list = await (await fetch('http://127.0.0.1:3060/json/list')).json();
const page = list.find(x => x.type === 'page' && /^http:\/\/127\.0\.0\.1:3063\//.test(x.url || ''));
console.log(await evalOnTarget(page.webSocketDebuggerUrl,
  "JSON.stringify(window.__hajimi_widget_snapshot__())"));
```

- 磁盘设置：`%USERPROFILE%\.gemini\antigravity\plugin_data\hajimi-widget\settings.json`
- 日汇总表：同目录 `daily-summary.json`
- 实机操作验证用 CDP 原始 WebSocket 发 `Input.dispatchMouseEvent`；合成 DOM 事件只作补充（真实鼠标曾用来核对压弹/点击序列）。
- 不要改用户实机设置；如需临时切换，测试后恢复并在文档写清。
- 注意 PowerShell here-string 里中文字面量有时乱码：复杂中文脚本写临时 `.mjs` 文件，或内联用 `\uXXXX`。

## 6. 交付清单

- 改动代码 + 测试（新行为必须有测试；优先补负样本）。
- 实机核对结果写进 `README.md` 与 `REVIEW-FOR-ANTIGRAVITY.md`（含时间、sidecar 启动时间、版本/协议、outbox/error、验证了什么、没验证什么）。
- 全量测试通过；工作区干净；提交信息用 `feat:` / `fix:` 前缀。
- 最终回复：改了什么、测试数、实机状态、剩余差距与估算完善度（保持简洁，中文）。
