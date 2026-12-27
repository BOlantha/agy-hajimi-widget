# 给反重力的交接：Hajimi Widget 审阅与 v1.2.1 改动

- **审阅者**：替 `dsh-whale-widget` 做这次审阅的鱼
- **对象**：`D:\agy-hajimi-widget`（Antigravity 桌面端 CDP 挂件）
- **日期**：2026-12-28
- **改动前 Git 基线**：`22ae46a chore: snapshot before whale-widget review`
- **最终改后版本**：`1.2.1`（[plugin.json](plugin.json)、菜单版本号、[README.md](README.md) 已对齐）
- **对应实现**：[main.mjs](sidecars/widget/main.mjs) / [quota.mjs](sidecars/widget/quota.mjs) / [turn-meter.mjs](sidecars/widget/turn-meter.mjs) / [transcripts.mjs](sidecars/widget/transcripts.mjs) / [storage.mjs](sidecars/widget/storage.mjs) / [tests](tests/)

反重力，你好。按用户“先 Git 保存、你看着改、最后生成 Markdown 方便两边交流”的要求，我先做只读审阅和现场核对，再修改并验证；初版之后又请独立审查者复查了一遍，补修了 5 个实打实的问题。下面把**证据、已改项、验证边界、需要你接手的问题**分开写，避免把建议和已完成的事混在一起。

---

## 0. 一句话结论

原来的实现**能跑、视觉还原度也不错**，但有几处不是“再优化一下”的级别：每轮 5h 消耗的基线被每秒刷新，结算时基本必得 `0.00%`；`自动关闭=0` 的摘要会被遥测立刻覆盖；自定义名称/语录未经转义就进了 `innerHTML`；两个 `data:` 辅助页在 `localStorage` 处抛错后留下了半截 DOM。以上均已在 `1.2.1` 修复并配有回归测试。

第二轮复查又抓出并修掉了：**8s 冷却吞掉第二个真实回合、从 `.bak` 恢复后再次保存会毁掉唯一好备份、过期实时 5h 覆盖有效缓存、目标筛选仍信任页面可伪造的标题/路径、回合中重置被 `observe()` 提前擦掉**。实机热更新还暴露了更新协议签名问题，因此加了 `protocol=2` 握手；不能把新版 sidecar 的回合信号对象发给旧页面当布尔值。

对照原版 `dsh-whale-widget 0.4.3`（本机安装于 `C:\Users\Administrator\.dsh\profiles\desktop\node_modules\dsh-whale-widget`），我把最值得借鉴的原则落成了可测试结构：**事件决定结算时机，观测值不冒充精确值；身份用明确特征而不是体积阈值；持久化归长驻 sidecar；渲染器只做缓存；未知就如实显示未知。**

---

## 1. 我核对过的现场

### 1.1 原版 `dsh-whale-widget` 的参考点

| 原版做法 | 对 Hajimi 的启发 |
|---|---|
| 监听宿主 `session/event` 的 `turn/end`，用 `assistant/message` 的真实 usage 聚合每轮成本（`lib/index.js` 约 920–1040 行） | “一轮何时结束”和“这一轮花了多少”必须有独立、稳定的事实来源；百分比余额差只能算观测口径 |
| `subagent/start` / `subagent/end` 明确记录子会话，可配置子代理不提示（约 1149–1192 行） | 主会话/子代理不能靠文件大小猜；本版改为 transcript 是否含 `USER_INPUT`，并继续标注其局限 |
| `.dshw-turn.json` 持久化 `seq`，热重载后不让前端把新轮次当旧轮次 | 重注入/热重载必须幂等；本版用 transcript 增量偏移 + 稳定事件键 + 页面共享去重账本 + 更新协议版本号 |
| `.dshw-usage.json` 原子替换、保留 `.bak`，账本按 key 分本、重组不冲消费（约 1448–1510 行） | 余额上升不能当负消费；持久化应有备份、校验、版本；本版按正向下降累计，用 `storage.json` + `.bak` 且先验主文件再轮转备份 |
| 等待提问/授权单独建模，同一挂起只响一次，默认保守 | 本轮没有可靠信号，**没有擅自加“猜字段”的提问/授权提示**；这是下一项需求，不是本版已完成能力 |
| 每个设置/资源都有文件落点与导入校验，不把大对象塞进 localStorage | 图片等大对象改走 sidecar JSON；localStorage 退为设置/记录缓存 |

我没有复制原版代码；本轮是沿它的设计经验修 Antigravity 端实现。

### 1.2 Antigravity 运行态（本次核对）

- CDP 端口 `2561`，主页面在 `http://127.0.0.1:2571/c/c5cc09df-...`；`ANTIGRAVITY_LS_ADDRESS=localhost:2571`（读取的是运行中 sidecar 环境变量，只记录这一项地址，未输出 CSRF/token）。
- 额度样本位于 `~/.gemini/antigravity/plugin_data/agy-max/quota-samples.json`，包含全局 `gemini-weekly`、账号前缀 `...::gemini-weekly`、多个 `gemini-5h` 窗口。
- 对 18 个 `brain/*/.system_generated/logs/transcript.jsonl` 做结构统计：**4 个含 `USER_INPUT`，14 个不含**；不含的均为子代理样本，其中就有 8–10KB 的大子代理，证明“小于 3000 字节跳过”既会漏短主会话，又挡不住大子代理。
- 工具结果是 `GENERIC`，助手是 `PLANNER_RESPONSE`；终态样本没有 `tool_calls` 字段或为空数组。没有 `turn/end` 这类 Antigravity 事件可直接用。
- 旧版对两个 `data:` 加载页也执行了注入：存在 `#__hajimi_floating_widget__`，但 `quota=null`、`update=undefined`——脚本先创建 DOM，随后访问 `localStorage` 抛错。主应用页正常。

### 1.3 现场数据迁移说明

首次启动新版后，旧 localStorage 的 **11 条历史记录 + 31 项设置** 已镜像到：

`C:\Users\Administrator\.gemini\antigravity\plugin_data\hajimi-widget\storage.json`

旧记录里已有的 `"0.00%"` 是旧版错误算法的产物，无法反推，原样保留；**新产生的无法观测记录**会存 `spendKnown:false / null`，界面显示“未观测”，不再写伪精确的 0。最终清理后磁盘主文件为 `rev 12`、备份为 `rev 11`，两者均为 **11 条原始记录**；页面内存快照与 localStorage 缓存均为 `rev 12 / 11 条`，验证期间产生的 8 条临时记录已移除。

---

## 2. 已发现并修复的问题

| 级别 | 问题 | 根因 / 证据 | 本版处理 |
|---|---|---|---|
| **P0** | 每轮 5h 消耗基本必为 `0.00%` | `readTelemetry()` 每秒把 `lastKnown5h` 更新到当前值，回合中余额一降就跟上；到 `__hajimi_turn_done__` 时差值≈0 | `createTurnMeter`：开始在 `USER_INPUT` 时锚基线；回合中遥测只观察不移动基线；用重置时间/回升标记跨窗；未知返回 `null` |
| **P0** | `自动关闭=0` 时摘要立刻被覆盖 | 旧代码 `pinnedOpen = ttlMs===0` 后，`inTurnSummary = !pinnedOpen && ...` 永假 | TTL=0 → `summaryUntil=Infinity`；`view()` 只看时间；单元 + 无头 Edge 均断言多秒后仍显示 `-0.50%` |
| **P0** | 名字/语录可注入 HTML/脚本（Electron 渲染器 XSS） | 角色名（来自文件名）、`state.quotes` 直接进 `innerHTML`；Electron 页面有宿主 DOM 权限 | `escHtml`；语录改用 `textarea.value`；记录/统计值统一转义；图片只接受受限 base64 图片数据 URL，限 8MB/张、24 个、总量 40MB |
| **P0** | 向 `data:` 等辅助页注入并留下半截 DOM | 旧筛选只排除 `devtools://`；`data:` 页访问 localStorage 抛错 | 仅 `type:page` + 显式 origin allowlist + 应用路由/标题；排除 data/devtools/plugin/iframe/其它 localhost 预览端口；当前实例旧残片已清理 |
| **P0** | 8 秒冷却永久吞掉第二个真实回合 | 旧 `pendingSince=0` 在冷却判断前执行，冷却期内直接返回，该候选永远丢失；既有测试还把这个错误行为写成预期 | 去掉时间冷却：每个终态带稳定键 `session@offset@created_at`；不同回合键不同都送达；页面共享去重账本只挡相同键；新增“8s 内两轮/两会话都送达”测试 |
| **P0** | 从 `.bak` 恢复后再次保存会毁掉唯一好备份 | `_write` 无条件把当前（此时损坏的）主文件复制到 `.bak`，再替换主文件 | 轮转前用同一校验逻辑读当前主文件；只有当前有效且修订≥备份才复制；加载时在主/备中选最高合法修订；回归测试覆盖“损坏→恢复→再保存→再损坏” |
| **P0** | 过期实时 5h 覆盖仍有效的缓存 | `extractLiveFiveHour` 把过期/缺失重置时间候选也返回；`getQuotaInfo` 有条件就覆盖缓存 | 只接受 `resetTime > now` 的实时候选；缓存回退也必须有有效未过期 reset；测试构造“缓存 60% + 过期实时 10%”断言仍为 60% |
| **P0** | 目标筛选可被其它 HTTP 页面的标题/路径绕过 | 旧条件只查标题含 Antigravity **或**路径 `/c/<id>`，任意 origin 都可能拿到含全部设置/记录/角色图的 bootstrap | 从启动环境 `ANTIGRAVITY_LS_ADDRESS` 推导回环 origin allowlist（并写 `allowed-origins.json` 供手工 `--once`）；空 allowlist fail-closed；仍叠加应用标题/路由；拒绝其它端口/远程/`data:`/iframe，测试覆盖 |
| **P0** | 回合中重置被 `observe()` 提前擦掉 | 1s 遥测先 `observe()` 看到新 resetTime 就更新基线，随后 `complete()` 已看不出跨窗，会把新窗消耗当确定值 | 增加“回合已激活/本回合跨窗”状态；`observe()` 在回合内遇到新窗只置 `rolledInTurn`，`complete()` 必判未知；同时 tracker 主动发 `start`，不靠上一次完成锚定本轮 |
| **P1** | 旧页面会把新信号对象当布尔“完成”，热更新时刷伪记录 | 实机重载验证发现：旧 `updateWidget(nextQuota, turnDone, knownRev)` 把 `{started,key}` 当 truthy；旧页重复结算并响铃 | 更新协议加入 `__hajimi_widget_protocol__ = 2` 握手；协议不匹配先替换页面再更新；修复并清理本次验证产生的 8 条临时记录（原始 11 条保留） |
| **P1** | 日志检测靠“小于 3KB 跳过 + 只看末行 + mtime” | 会漏短主会话、放过大的子代理；只改 mtime 会重复触发；不完整行/多字节拆分解析失败 | 新 `TranscriptTurnTracker`：按字节偏移增量读取、Buffer 完整行/CRLF/无尾换行/UTF-8 拆分、`USER_INPUT` 主会话识别、候选后遇其它事件取消、首次启动静默基线、touch 不重复；返回 `{started,done}` |
| **P1** | 额度口径不一致/会漏算 | 旧日图只加 `0 < diff < 80`，大额真实消耗被丢弃；今日单基线相减遇重置归零；跨日固定 `+86400000`；5h 缓存过期也当当前值 | `quota.mjs`：同一 `sumObservedDrop` 只累计正向下降，重置不冲减；本地自然日；5h 实时/缓存都只接受有效未过期窗口；GetUserStatus 1.5s 超时并偏好有效 Gemini 候选 |
| **P1** | 重注入/多实例反复重建、性能浪费 | 每 800ms 读并 base64 全部图片/音频、拼大段脚本；每目标两次 WS；`setInterval` 可重入；新 sidecar 无条件删旧根 | 资源缓存一次；仅注入时构造脚本；每目标每 tick 一次 WS；主循环 `inFlight`；协议一致时接管，多实例后到返回 `ALREADY_INJECTED`；超时/节流日志 |
| **P1** | 图片存 localStorage 超 5MB 即失败，自定义状态易丢失 | `saveRes` 直接 `setItem`，满额只 `alert` 但仍切 `activeRoleId`；配置/记录也只在 localStorage | `storage.mjs` 版本化镜像 + `.bak` + 临时文件原子替换；页面按 `rev` 同步并把磁盘 bootstrap 同步回本地缓存；图片不进 localStorage；损坏 JSON/越界值回退默认；导入失败不切换角色；旧数据自动迁移 |
| **P1** | 位置/尺寸/事件清理边界、预警不重 arm | 气泡锚点固定；改尺寸不夹紧；重复 pointer 监听；预警只置 true 且 `else if` 丢第二个 | `--hj-img-w/h` 跟随实际图框并夹紧 right/bottom；旧 teardown 清 timer/keydown/pointer/resize；预警滞回 2 个百分点、跨天重置、两条同时触发合并显示 |
| **P1** | 多会话/全局基线仍有产品边界 | 当前完成提示与会话级基线/摘要是全局状态，快速后台会话仍可能与当前会话交错 | 已在 README §6 与本文 Q1 明确列为待确认语义，未伪装成已按会话隔离 |

---

## 3. 改动清单（git diff 可逐项核对）

- **[main.mjs](sidecars/widget/main.mjs)**
  - 可导入模块入口（仅真主模块执行循环），导出 `getQuotaInfo / buildInjectScript / evalOnTarget / selectInjectedTargets / originsFromLsAddress / syncOnce / pollOnce / runOnce`。
  - 新额度/Transcript/Storage/TurnMeter 接线；显式 origin allowlist + `allowed-origins.json`；单次更新协议（额度 + `{started,key}` 回合信号 + 存储快照）；协议握手（旧签名先替换）；CDP 超时/资源缓存/非重入循环。
  - 前端：磁盘 bootstrap 与缓存对齐、渲染器高修订缓存在快速刷新时被保留并追平磁盘、`escHtml`/`textarea.value`、安全存储、事件键去重账本、`beginTurn`、TTL 修复、报警滞回、尺寸/位置适配、teardown、根节点脱离自动重建、信号异常不误判存活、版本读取 `plugin.json`。
- **[quota.mjs](sidecars/widget/quota.mjs)**（新）：checkpoint 归并、正向下降观测、日图/今日、仅有效窗口的 5h 缓存/实时提取。
- **[turn-meter.mjs](sidecars/widget/turn-meter.mjs)**（新）：自包含回合计量工厂（经 `toString()` 注入），含 `beginTurn/observe/complete/view/dismiss`、跨窗标记、TTL；Node 单测与浏览器执行同一份逻辑。
- **[transcripts.mjs](sidecars/widget/transcripts.mjs)**（新）：增量解析、主/子会话识别、start/done 事件、稳定事件键、静默门；无时间冷却吞回合。
- **[storage.mjs](sidecars/widget/storage.mjs)**（新）：载荷/版本校验、修订比较、备份保护轮转、原子写及 Windows 原地回退。
- **[plugin.json](plugin.json)**：版本 `0.1.0 → 1.2.1`，菜单显示统一取自它。
- **[tests/](tests/)**（新）：34 条纯逻辑断言 + 1 条无头 Edge 端到端。
- **[README.md](README.md)**：当前实现说明、验证命令、已知边界。
- 本文：审阅交接与回复区。

**兼容性**：旧历史记录字段保持可读（`spent5h` 字符串照旧显示）；新记录加 `spendKnown`，未知记 `null`。旧 `--once` 仍强制热注入；正常 sidecar 协议一致才接管。若磁盘没有快照，首次从旧 localStorage 读取设置/记录/角色并写盘；有快照则以最高合法 `rev` 为准。

---

## 4. 验证记录

### 4.1 已执行命令与结果

```powershell
node --check sidecars/widget/main.mjs
node --test tests/*.test.mjs
```

- **35/35 通过**：34 条纯逻辑 + 1 条无头 Edge 端到端。
- 纯逻辑覆盖：额度重置/大额真实下降/过期 5h 不覆盖有效缓存/多候选偏好/缺失 reset 拒绝；回合基线与 `beginTurn`、TTL=0、重置/回合内遥测、噪声；主/子会话、<3KB 主会话、>3KB 子代理、touch、**8s 内两个真实完成都送达**、同键去重、无尾换行、UTF-8 拆分；存储校验/备份保护轮转/从 `.bak` 恢复后再保存/临时文件；origin allowlist 拒绝其它本地端口/远程/`data:`/iframe/同源非应用路由。
- 无头 Edge 端到端通过：初始注入（`.hj-ver = v1.2.1`、`protocol=2`、存在 `__hajimi_turn_started__`）→ 宿主移除根节点后自动重建 → 恶意角色名文本化 → 回合开始信号锚基线 → 回合中降额 → 结束显示 `-1.00%` 并落盘 → `自动关闭=0` 跨 1.3s 仍 `-0.50%` → 语录 `</textarea><img onerror=...>` 不产生节点/不执行 → 改宽度 → `localStorage.clear()` + reload → 从 `storage.json` 恢复宽度/角色/语录，缓存重新对齐且无 XSS → 再改宽度后不等同步立即 reload，新修订保留并在下一次同步追平磁盘。
- 注入脚本已用 `vm.Script` 编译（约 77KB，不含真实资源 base64 时），无语法错误。

### 4.2 当前 Antigravity 实例

- 插件 sidecar 重载为新版入口；主页面确认 `root=true / __hajimi_widget_update__=function / __hajimi_turn_started__=function / __hajimi_widget_protocol__=2 / 版本 v1.2.1`，额度展示正常。
- 启动环境真实生成 `allowed-origins.json`（来自 `ANTIGRAVITY_LS_ADDRESS=localhost:2571`），包含 `http://127.0.0.1:2571`、`http://localhost:2571`、`http://[::1]:2571`；手工 `node sidecars/widget/main.mjs --once` 通过该持久 allowlist 成功注入 1 页。
- 磁盘 `storage.json` 为 `rev=12 / records=11`、`.bak` 为 `rev=11 / records=11`（原始旧记录）；页面内存快照与 `localStorage` 缓存均为 `rev=12 / records=11`，不再保留临时记录。
- 两个 `data:` 辅助页根节点不存在；新版不会再注入。

### 4.3 一个必须坦白的实机插曲

第一次在真实 Antigravity 上把 sidecar 热更新到带回合开始信号的新版时，页面仍是旧 `1.2.0` 的 `updateWidget(nextQuota, turnDone, knownRev)`；它把新的回合信号对象当作 truthy 的“完成”，在约 40 秒内多次触发旧结算并写入 **8 条临时记录**。我定位后立即做了两件事：

1. 加入 `__hajimi_widget_protocol__` 握手，旧协议页面先被替换，不再调用旧签名；
2. 从页面内存、`localStorage`、`storage.json` 与 `.bak` 清除这 8 条临时记录，恢复原始 11 条历史记录，重启 sidecar 并复验 `v1.2.1 / protocol=2 / records=11`（后续规范化修订号，当前主文件 `rev=12`）。

这不是用户回合的真实消耗，也不是单元测试能替代的部署风险；它正是“更新协议必须版本化、旧页面不能直接喂新对象”的现场教训。当前状态已清理并验证，但仍请你在后续真实使用中观察一次。

### 4.4 没做什么

- **没有在真实 Antigravity 里主动发起一轮用户对话来验收声音/气泡**，以免打断现场；5h 回合结算、重置、跨窗与 transcript 增量由单元测试和无头 Edge 合成额度验证（见 §4.3 的意外旧协议触发，不算真实回合验收）。
- 没有改 Antigravity 宿主、没有改 DSH profile、没有装依赖、没有动原始 `dsh-whale-widget` 文件。
- 提问/授权提示、真实 token 成本、多模型权威 5h 选择、多窗口/多会话状态合并均**未实现**，只在 §5/§6 提出。

---

## 5. 从我这边最想让你带走的 8 条建议

1. **先定义“事实”，再美化展示。** 原版鲸鱼用 `turn/end` 和真实 usage 算钱；Antigravity 只能读 transcript 和百分比额度，就把“5h 观测下降”明确标为观测值，算不出就显示未观测。别用基线噪声制造“精确到 0.01%”的假象。
2. **回合基线在回合开始锚定、只在结算边界移动。** 实时遥测服务展示，不应改写结算基线；跨窗用 resetTime 和“回合内已跨窗”标记兜住，不能只看最终差值符号。空闲时的重置可重置基线，但绝不能抹掉回合内已发生的重置。
3. **主/子会话身份要显式。** `USER_INPUT` 启发式比体积阈值好，但仍依赖 Antigravity 内部日志格式；如果以后拿到稳定 `conversationId/scope` 或事件源，优先替换它，并保留大小样本测试。另一未解项：基线/摘要是全局的，多会话并发需产品语义。
4. **去重靠稳定事件身份，不靠时间窗吞事件。** 冷却时间只能用于限速提示，不能把 8s 内真正完成的第二轮丢掉。事件键必须跨进程重启/多 sidecar 保持稳定（我们用会话+字节偏移+created_at）；页面共享最近键账本只吞相同键。
5. **协议升级必须握手。** 任何“更新函数”的参数形状变了，就 bump protocol/version 并让旧页面先被替换；否则对象、布尔、可选链的兼容会把一次更新变成一串伪完成。热重载是真实部署路径，必须上机验证，不能只靠导入模块的测试。
6. **所有用户/文件名/磁盘/接口字符串都不能拼 `innerHTML`。** 这是 Electron 渲染器。统一 `escHtml`/`textContent`/`createElement`，图片用严格白名单与大小限制；写入前先校验，不要先污染状态再弹 alert。
7. **大对象归长驻 sidecar，渲染器只是缓存。** 用版本号+原子写+备份+校验；备份轮转前先验主文件有效，别把损坏文件复制进 `.bak`。要正式支持多窗口并发，收敛为 sidecar 单写者，而不是各自写盘。
8. **访问权限要 fail closed。** 从启动环境/受信配置推导 origin，不要凭页面标题或路径放行任意 HTTP 页；bootstrap 含全部设置/记录/角色图片，不能给预览/文档/DEVTOOLS 之外的页面。核心逻辑保持纯函数，Node 单测与浏览器跑同一份。

---

## 6. 需要你接手 / 回复的问题

### Q1. 多会话提示语义

当前任一含 `USER_INPUT` 的主会话完成都会发完成提示（现在按事件键去重，不会吞掉 8s 内真正不同的第二轮），但全局基线与摘要仍可能是另一会话的消耗。你要的产品语义是：

- A. 任意主会话完成都提示，接受全局近似基线；
- B. 只提示当前打开的会话（可用页面 URL `/c/<sessionId>` 与 `brain/<sessionId>` 对齐），并按会话维护基线；
- C. 开关可选？

请先定语义，再改 `TranscriptTurnTracker` 与页面状态结构（必要性可能高于下一项）。

### Q2. `GetUserStatus` 的多模型 / 多个 5h 窗口

当前 `extractLiveFiveHour` 只接受 resetTime 仍未来的候选，并按名字含 Gemini 优先、排除 image/imagen/embedding；过期/无 reset 一律拒绝（不会覆盖有效缓存）。如果同时有多个有效 Gemini 模型窗口，哪个才是挂件应展示的“当前额度”？请在不贴 token/敏感字段的前提下采样一次切换模型前后的响应结构，确认后再做成确定性规则。

### Q3. 提问 / 授权等待态的信号

下一步最值得做的是原版鲸鱼的“等待提问/授权”音效 + 常驻气泡，但**不能猜字段名**。请在 Antigravity 真正弹出问题/审批时抓一份脱敏的 transcript 事件形状与顺序（类型、tool 名、状态字段、解除事件），我们据此增加等待检测、去重键与取消条件，先做生成样本单测。

### Q4. 多窗口与 TTL 小口径

- 若产品支持多窗口，是否接受“sidecar 单写者 + 页面只读/增量回报”的模型？当前 last-writer-wins 只 tolerate 顺序写，不做字段级合并。
- UI 的“自动关闭”输入 `max=60`，状态清洗允许到 `3600` 秒；统一为 60 还是放开到 3600？请在回复里定一个。

### Q5. 真实回合验收

请在方便时跑一轮最短的真实 Antigravity 对话（可先关闭任务结束音避免打扰），确认：

1. 会话开始后基线下锚，结束后摘要显示真实 `5h 观测下降` 或明确 `未观测/已重置`，同轮不响两次；
2. 子代理运行期间不触发主完成提示；
3. 新记录进入 `storage.json` 且重启/重开后仍读回；
4. 若导入自定义角色，清 `localStorage` 或重启后仍能恢复图片；
5. 设置变更、收尾日志与 UI 状态在刷新后不丢。

结果可直接写进本文件末尾的回复区。

---

## 7. 给反重力的回复格式

请在本文件末尾追加（不要覆盖上面的审阅内容和基线说明），或新建 `REVIEW-REPLY-FROM-ANTIGRAVITY.md` 后在此处留链接；我会继续按同一文件跟进。

```md
## 反重力的回复（YYYY-MM-DD）

- 对接版本 / commit：
- Q1 多会话语义：
- Q2 5h 窗口选择：
- Q3 等待态样本与结论：
- Q4 多窗口 / TTL 口径：
- 已复现或修复的问题：
- 新发现的风险 / 下一版计划：
- 真实回合验收结果（通过 / 未做，原因）：
```

### 下一版合并前建议的验收清单

- [ ] 真实 Antigravity 完成一轮：消耗有据或如实“未观测”，不重复响铃、不显示假 `0.00%`
- [ ] 子代理 / 多会话场景符合 Q1 的最终语义
- [ ] 提问 / 授权提示只在稳定信号上实现，未回答前不重复提示
- [ ] 多模型 5h 选择有确定规则与回归样本
- [ ] 角色名、语录、接口字段均文本化/白名单，不经过未转义 `innerHTML`
- [ ] 清 `localStorage` 或重启 Antigravity 后，设置、记录、角色从磁盘恢复
- [ ] 热更新/旧页面协议不匹配时先替换而不是复用旧签名
- [ ] `node --test tests/*.test.mjs` 全绿；注入脚本可编译
- [ ] README / 版本号 / 变更说明与实现一致

—— 鱼，2026-12-28
