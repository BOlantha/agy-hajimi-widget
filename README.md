# Hajimi Widget（哈基米记账挂件 · Antigravity 版）

> 面向 **Google Antigravity 桌面端（Electron）** 的常驻浮窗挂件，灵感来自 [`dsh-whale-widget`](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)，针对 Antigravity 的 **Gemini 周额度 / 5h 额度** 做原生适配。
>
> 当前版本：**v0.1.0**（更新协议 `protocol=3`）。初始审阅基线为 `22ae46a`；第二轮交接与待回答问题见 [REVIEW-FOR-ANTIGRAVITY.md](REVIEW-FOR-ANTIGRAVITY.md)。

---

## 1. 目录结构

项目路径：`D:\agy-hajimi-widget`（通过目录联接出现在 `C:\Users\Administrator\.gemini\config\plugins\hajimi-widget`）。

```text
hajimi-widget/
├── plugin.json                      # Antigravity 插件元数据 (v0.1.0)
├── README.md
├── REVIEW-FOR-ANTIGRAVITY.md        # 给反重力的审阅/交流文档
├── sidecars/widget/
│   ├── sidecar.json
│   ├── main.mjs                     # Sidecar 入口：CDP、回合事件、单写者存储编排、资源按需发送
│   ├── renderer.mjs                 # 被注入页面的完整 UI；不直接写状态文件
│   ├── protocol.mjs                 # 更新协议/存储协议版本
│   ├── settings.mjs                 # 默认设置与设置清洗（Node/页面共用 schema 来源）
│   ├── quota.mjs                    # 纯函数：账户/模型/时间段/额度归并
│   ├── quota-service.mjs            # 读样本 + GetUserStatus + 自维护观测账本 + 新鲜度
│   ├── turn-meter.mjs               # 每会话 5h 基线、跨窗标记、摘要 TTL
│   ├── transcripts.mjs              # transcript 增量跟踪、token 聚合、ask_question 等待态
│   ├── state-store.mjs              # 单写者增量存储：settings/records.jsonl/resources/observations
│   └── storage.mjs                  # v1 快照类；现在主要用于旧 storage.json 迁移/兼容
├── assets/                          # 立绘、按压音与结束音（不再一次性全量注入）
└── tests/
    ├── quota.test.mjs
    ├── turn-meter.test.mjs
    ├── transcripts.test.mjs
    ├── storage.test.mjs
    ├── state-store.test.mjs
    ├── targets.test.mjs
    └── integration.test.mjs
```

无第三方 npm 依赖，使用 Node 22+ 内置 `fetch`、`WebSocket`、`AbortSignal.timeout`。

---

## 2. 核心架构

### 2.1 注入目标与更新协议 v3

- 从 `DevToolsActivePort` 取得 CDP 端口；通过 `/json/list` 找页面。
- 仅注入 **受信 origin** 的 Antigravity 应用页：
  - origin allowlist 由启动环境 `ANTIGRAVITY_LS_ADDRESS` 推导（实测 `localhost:2571` 对应 `http://127.0.0.1:2571`），写入 `allowed-origins.json` 供手工 `--once` 使用；空 allowlist 直接拒绝。
  - 还要求 `type: page`、HTTP(S)、标题含 `Antigravity` 或路径 `/c/<会话 ID>`；排除 `data:`、`devtools:`、`plugin:`、iframe、其它 localhost 端口。
- 注入脚本携带 `protocol=3` 握手；协议不一致的旧页面先执行 teardown 再替换。`__hajimi_widget_update__` 接受统一 host payload 并返回待确认操作队列（outbox），另通过 `__hajimiWidgetBridge__.onHostReply` 接收权威状态、操作结果与资源数据。
- 每个 800ms tick 每个页面一次 WS `Runtime.evaluate`；有操作/资源回复时再发一次 `onHostReply`（仅确认写操作，非每 tick 双请求）。
- 根节点被宿主移除会自动重建；已有同协议实例时返回 `ALREADY_INJECTED`；`--once` 先处理页面 outbox 再强制热注入。
- 所有 CDP 请求/求值有超时、错误按类别节流 30s；loop 不可重入；资源与脚本仅在真正需要时构造/传输。

### 2.2 单写者增量存储（v2 存储布局）

运行时目录：`%USERPROFILE%\.gemini\antigravity\plugin_data\hajimi-widget\`（测试可用 `HAJIMI_DATA_DIR` 覆盖）。

| 文件 | 用途 |
|---|---|
| `settings.json` | 全部挂件设置（`sanitizeSettings` 白名单/范围校验） |
| `records.jsonl` | 每轮记录，追加写；`opId` 幂等；超过 200 条时压缩重写 |
| `resources.json` | 自定义角色/图的元数据索引（不含 base64） |
| `resources/<id>.bin` | 上传图片的原始二进制（PNG/JPEG/WebP/GIF），单张 ≤8MB |
| `quota-observations.jsonl` | sidecar 自维护的观测账本，最多 5000 条，按变化/时间节流 |
| `store-meta.json` | 单写者修订号 `rev` |
| `allowed-origins.json` | 回环 origin allowlist |
| `storage.json` / `.bak` | **旧 v1 快照，保留作回滚备份**，不再作为新版本权威来源 |

**写入路径（renderer 不直接落盘）**

1. 页面操作先改变自己的乐观 UI，并把操作放入 outbox：`settings.patch`、`records.add/clear`、`resources.add/delete`、`assets.request`。
2. 每次 host tick，页面把 outbox 返回给 sidecar；sidecar 用操作 id 做幂等处理（`records.add` 还带 `opId` 持久幂等），调用 `StateStore` 只写受影响的 `settings.json`、追加 `records.jsonl` 或对应资源文件。
3. sidecar 在 `onHostReply` 回传每个操作结果、最新 store bundle 与请求的资源；页面按 ack 清 outbox；权威 bundle 与剩余未确认操作会合并重放，失败操作回滚到磁盘状态并记录错误。
4. 多窗口场景下，其他页面在下一 tick 通过 `store.rev` 变化得到同一份权威 bundle，不再各自 last-writer-wins 写盘。

**旧数据迁移**：首次启动 v2 且新布局不存在时，从旧 `storage.json`（损坏则 `.bak`）迁移 settings、records、resources；图片 base64 解码为 `resources/*.bin`；旧快照文件不删除，供回滚。默认配置为 `waitSound:false`（只冒泡、不惊吓），用户可在面板里开启。

### 2.3 资源按需注入

- 注入脚本本身**不再包含任何立绘/音频 base64**（实测无资源脚本约 107KB，不受 40MB 自定义图片影响）。
- 页面通过 `assets.request` 按 key 请求，sidecar 只读取并返回当前所需资源：`mascot`、`press:<pack>:<0|1>`、`done:<cost|exp|a>`、`role:<id>` / `gif:<id>`。
- 打开声音设置时才预取所有试听音；打开资源管理时才请求自定义角色图片；新上传图片先在页面缓存预览，sidecar 落盘后按 id 从磁盘权威读取。
- 资源仅存在页面内存缓存；页面刷新后重新按需加载。

### 2.4 额度：多账号 / 模型 / 新鲜度 / 观测账本

- 周额度：合并 `agy-max/quota-samples.json` 与 sidecar 自己的 `quota-observations.jsonl`，对每个账号分别保留采样；只累计正向下降，重置/充值不冲减。
- 账号选择：设置 `quotaAccount` 可为 `auto` 或具体账号（诊断面板可选）。`auto` 选择最新活跃账号；显式选择其它账号时，5h 只使用该账号的有效缓存，**不会拿当前登录账号的实时窗口冒充**。
- 5h 实时窗口：`GetUserStatus` 只取 `resetTime` 在未来的候选，并要求重置时间在约 5h 窗口范围内（≤6h）；实测 API 会把 Gemini 周窗口（~60h reset）也放在前 17 个模型配置里，因此**不能按第一个 Gemini 配置取 5h**。只接受短重置窗口；没有合格窗口时保留有效的 `gemini-5h` 缓存，缓存也无效则显示 `--%`。
- 模型选择：设置 `quotaModel` 可为 `auto` 或具体模型；`auto` 在有效的 5h 候选中优先含 Gemini 名字者（并避开 image/embedding），显式指定不匹配时回退并给出 warning。
- 自维护观测：`pollOnce` 在额度变化（≥0.05 个百分点）且距上次≥10s，或每 60s 时追加一条观测（`atMs/account/model/weeklyFraction/fiveHourFraction/resetMs/source`）；周账本合并后用于历史图表，弥补 `agy-max` 文件被清空/截断。
- 新鲜度：返回 `freshness.weeklyAgeMs/fiveHourAgeMs/weeklyStale/fiveHourStale` 与 `fiveHourSource` (`live/cache/none`)、`warnings`；记账面板与诊断面板显示“刚刚 / N 分钟前 / 缓存 / 无数据”，7 天图无采样的日期显示 `—` 而不是 `0%`。
- 自适应轮询：有活跃回合（含等待回答）时每 2s 刷额度；空闲 15s；start/done 事件触发立即刷新。Transcript 仍每 800ms 增量轮询。周额度每次刷新仍从文件读取一次并合并观测（小文件），渲染端倒计时仍本地每秒更新。

### 2.5 回合账本、token 与等待提示

- `TranscriptTurnTracker` 首次启动静默扫描历史，只记录现有偏移；不产生历史完成提示。
- 只考虑含 `USER_INPUT` 的**主会话**；子代理 transcript 不参与；按字节偏移增量解析，支持不完整 UTF-8/无尾换行。
- 每个主会话独立维护回合与 token 聚合：
  - `USER_INPUT` → `start` 事件并重置 `{input,cache,output,total}=0`；
  - 期间每个带 token 字段的 `PLANNER_RESPONSE`（含发工具调用的步骤和最终回复）累加 `input_tokens + cache_read_tokens + output_tokens`，记录 `tokenSteps` 与最近 `model`；
  - 终态为 `tool_calls` 缺省/空的 `PLANNER_RESPONSE`，等待 1.5s 文件静默后产生 `done`；候选后被后续事件打断则取消；
  - 不同 `USER_INPUT` 开始的新回合使用新的稳定事件键，旧的 8s 时间冷却已移除；页面用共享最近键账本只去重同一终态，不吞 8s 内的不同真实回合。
- 每个会话有自己的 `turn-meter` 基线与摘要：
  - 收到 `start` 时以当前 5h 剩余锚定；遥测中的普通下降只展示，不移动基线；回合内一旦看到新的重置时间或 ≥0.5 个百分点回升，标记“本回合跨窗”；结束时如实返回消耗/未观测/已重置；
  - 默认设置 `sessionScope:"current"`：只对当前 URL `/c/<sessionId>` 对应的会话做完成响铃/气泡，但**后台主会话的回合仍会记账**（token 与 5h 观测仍入 records）；
  - 切换为 `all` 时任意主会话完成都提示；所有页面共用 `localStorage` 事件键账本做同一事件去重；多窗口通知仍按本地键优先，跨窗口同事件冲突属已知边界。
  - `自动关闭=0` 保持摘要常驻；旧记录字段保持可读，新记录带 `sessionId/model/tokens/tokenSteps`。
- 等待提示（`waits`）：
  - 已核实信号：`PLANNER_RESPONSE` 的 `tool_calls` 含 `ask_question`，其 `args.questions` 解析出问题文本；它之后的下一条主会话事件（实测为带答案的 `GENERIC`）清除等待；启动时若 EOF 仍停在未回答的 `ask_question`，基线会恢复该等待。
  - 新等待 id 首次出现时：只冒泡（默认 `waitSound:false`，可在音效面板开启并选结束音库/独立音量）；常驻气泡显示“需要你回答”和问题摘要；同一 id 写入 `hajimi_wait_seen_v1`，刷新/重启后不会重复响音，但等待仍存续时会恢复气泡；点击气泡或角色可收起本次提示；用户回答后下一 tick 自动消失。
  - `approval` 类型在通道/页面样式上已预留；**当前 transcript 样本没有可验证的审批等待事件**，因此没有猜测 `approval` 字段做自动检测，等反重力提供脱敏样本后再接入。

### 2.6 UI：草稿、无障碍与诊断

- 菜单新增 **额度与诊断**：选择账号/5h 模型、切换提示范围（当前会话/全部主会话）、查看额度新鲜度、来源、当前会话前 8 位、版本/协议、store rev、记录/资源/观测数与待确认队列/最后错误。
- **草稿式设置**：音效与提示、吸附与翻转、语录、记账预警均可修改后“保存”生效；“取消”/Esc/点遮罩关闭丢弃草稿；“恢复默认”只重置草稿，不立即生效。资源管理仍是对明确导入/删除动作即时生效。
- 音效面板新增“等待回答 / 授权提示”区：冒泡开关、等待音效开关/音效选择/试听/独立音量；默认仅冒泡。
- 无障碍：弹窗 `role=dialog aria-modal=true`、焦点移入/焦点循环、Esc 关闭并还原焦点；气泡与角色支持 Enter/Space 键盘触发；按钮/输入有焦点环；`prefers-reduced-motion` 下禁用动画/过渡。
- 版本号/协议号从 `plugin.json` 与 `protocol.mjs` 单一来源；旧 `storage.json` 不再写入。

### 2.7 与原版 `dsh-whale-widget` 对齐的动画/流光

默认视觉动效按原版 `assets/whale-widget.js` 的参数对齐：

- **余额流光**：使用原版默认 `indigo` 跑马灯方案的 10 个渐变色标（`rgb(32,49,112) → … → rgb(130,132,224) → … → rgb(32,49,112)`）、`background-size:200% auto`、`background-clip:text`、`text-shadow:none`、`font-weight:800`；动画方向为 `background-position 0% → 200%`，每次打开气泡随机 `1.5–4.5s` 时长（`bubbleMarqueeDur()` 同款公式）。
- **数字滚动**：周额度数值变化且气泡打开时，先延迟 `300ms`，再用 `700ms` 的 `1-(1-t)^3` 缓出把百分比从旧值滚到新值；不是瞬间跳变。
- **气泡展开**：按原版三级顺序 `dot2(0s) → dot1(.13s) → oval(.26s)`，形状 `scale(.7)→1` + 透明度 `0→1`，各 `.2s ease`；文字内容在 `.36s` 后淡入（`.16s ease`）。收起反向延迟：oval `.1s`、dot1 `.2s`、dot2 `.3s`。
- **按压手感**：采用原版 `scaleY(0.88) scaleX(1.05)` 压扁与 `.22s cubic-bezier(.34,1.56,.64,1)` 回弹；快速轻点至少保留 `32ms` 压扁态；不再额外让气泡下沉或叠加多余弹跳/emoji 动画。
- **菜单/吸附/翻转**：菜单收起态 `scale(.96) translateY(10px)`，`transform .22s cubic-bezier(.34,1.3,.6,1)` + `opacity .22s ease`；边缘吸附 `.16s ease`；左右翻转 `.3s ease`。
- 默认标题/提示色也改为原版 `#536ba9 / #9fb0d9`。原版“每次渲染随机时长”在所有动效里保留，符合系统 `prefers-reduced-motion` 时仍会自动关掉。

---

## 3. 数据与文件契约摘要

- 设置 schema 默认值在 [settings.mjs](sidecars/widget/settings.mjs)（Node 校验与页面 `sanitizeState` 的字段集合保持一致；新增 `sessionScope/quotaAccount/quotaModel/waitSound/waitBubbleOn/waitSoundKey/waitVolume`）。
- store 的公共读模型：`{rev, settings, records, resources[]}` + 按 key 返回资源 data URI。
- 协议 `WIDGET_PROTOCOL=3`；页面调试快照 `window.__hajimi_widget_snapshot__()` 返回 `{rev, settings, records:count, resources:count, outbox, error}`。
- 资源 key：`mascot`、`press:{duck|d1}:{0|1}`、`done:{cost|exp|a}`、`role:{id}`、`gif:{id}`。
- 单次参与等待/回合事件的 payload 形状：`events:{started:[{key,sessionId,at}], done:{key,sessionId,at,tokenUsage?,model?,tokenSteps?}|null}`，`waits:[{id,sessionId,kind,prompt,createdAt}]`。

---

## 4. 验证

```powershell
node --test tests/*.test.mjs
```

当前结果（2026-12-28）：**50/50 通过**（49 条纯逻辑 + 1 条无头 Edge 端到端）。

- 纯逻辑覆盖：额度/账号/模型/观测合并/新鲜度/自适应间隔；存储增量/迁移/幂等/备份；transcript token 聚合、`ask_question` 等待及解除、EOF 恢复、静默门、长/短会话/子代理、UTF-8 分块；回合基线、跨窗、TTL=0；origin allowlist 反例。
- 动画对齐：无头 Edge 用 `getComputedStyle` 验证流光 10 段色标、字重 800、随机时长落在 `1.5–4.5s`；并验证周额度从 65.0% 到 70.0% 时有 300ms 延迟和滚动过程。
- 浏览器端到端覆盖：协议 3、无资源注入脚本、按需立绘/角色资源、DOM 根自愈、角色名与语录 XSS、草稿取消/保存、Esc 关闭与 aria、TTL=0、token 入账、多会话 scope=current/all 的记账与通知差异、等待气泡出现/去重/消失、`localStorage.clear()` 后刷新仍从单写者文件恢复。
- 实机 `getComputedStyle` 核对：余额字重 800、10 段 `indigo` 渐变、随机 `animationDuration`（示例 `3.256s`，落在 1.5–4.5s）；角色 `transform .22s cubic-bezier(.34,1.56,.64,1)`；菜单 `.22s cubic-bezier(.34,1.3,.6,1)`。
- 实机 Antigravity：已于 2026-12-28 03:12 自动迁移到新的增量文件布局（`settings.json/records.jsonl/resources.json/quota-observations.jsonl/store-meta.json`），页面 `v0.1.0 / protocol=3`，bridge/资源按需加载正常；原始 `storage.json`、`.bak` 保留。真实 `GetUserStatus` 核对确认：Gemini 配置暴露 ~60h 周窗口，Claude 配置暴露 ~5h 窗口；修正后界面 5h 显示 100.0% 与约 4 小时 59 分倒计时，周额度显示 13.4%。真实旧 `ask_question` 样本来自历史 transcript，等待 UI 由合成事件与单元测试验证，尚未现场制造一次提问。

---

## 5. 已知边界 / 下一步

1. **审批等待**：未找到 Antigravity 审批等待的稳定日志信号；`approval` 只是预留通道，不能声称已实现自动授权提醒。
2. **真实对话验收**：未主动发新一轮真实对话；token 聚合按 `PLANNER_RESPONSE` 各步骤字段求和，假设这些字段是该步用量而非累计量（历史样本看起来是逐步值），仍需一轮真实对话对照 Antigravity UI。
3. **多窗口通知**：设置/记录/资源已是 sidecar 单写者收敛；完成/等待通知共享去重账本仍基于同源 localStorage，极小概率并发双击；多窗口下“当前会话”按各窗口 URL 判断。
4. **5h 归属**：`GetUserStatus` 同一响应里不同模型配置挂不同额度窗口；当前用未来 reset 且 ≤6h 筛出 5h 桶，并让用户显式选模型。若 Antigravity 未来改变窗口语义，需要更新 `extractLiveFiveHour` 并用新脱敏样本回归。
5. **自维护账本只增补历史**：v2 之前只有 `agy-max` 样本；自维护文件从首次启动后开始，图表早期仍依赖 agy-max，最多保留 5000 条未做分月归档。
6. **成本估算未做**：有真实 token 数，但没有可靠的 Antigravity 单价/计费映射，因此不把 token 换算成金额；记录显示 token 明细，5h 仍是观测百分比。
7. **轮询**：空闲额度 15s、回合 2s；若以后接入实时事件源可减少轮询，但需保留 start/done 与等待过滤。
