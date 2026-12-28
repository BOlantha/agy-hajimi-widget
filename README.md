# Hajimi Widget（哈基米记账挂件 · Antigravity 版）

> 面向 **Google Antigravity 桌面端（Electron）** 的常驻浮窗挂件，灵感来自 [`dsh-whale-widget`](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)，提供 **Gemini 周额度 / 5h 额度 / 3P 周额度** 展示、回合记账与可定制音频/气泡。
>
> 当前版本：**v0.1.0**（更新协议 `protocol=3`；版本号与协议号独立）。第二轮基线为 `61225e8`，本轮完成剩余功能与优化；最新提交见 `git log -1`。交接与边界说明见 [REVIEW-FOR-ANTIGRAVITY.md](REVIEW-FOR-ANTIGRAVITY.md)。

---

## 1. 目录结构

项目路径：`D:\agy-hajimi-widget`（通过目录联接出现在 `C:\Users\Administrator\.gemini\config\plugins\hajimi-widget`）。

```text
hajimi-widget/
├── plugin.json                      # Antigravity 插件元数据 (0.1.0)
├── README.md
├── REVIEW-FOR-ANTIGRAVITY.md        # 交接稿 / 已知边界 / 待反重力确认项
├── sidecars/widget/
│   ├── sidecar.json
│   ├── main.mjs                     # CDP 注入、host payload、单写者操作、通知目标仲裁、按需资源、手动刷新
│   ├── renderer.mjs                 # 注入 UI：浮窗、面板、音频管理、气泡编辑器、账本、诊断
│   ├── protocol.mjs                 # WIDGET_PROTOCOL = 3
│   ├── settings.mjs                 # 默认设置 + 清洗（含音效组、模块化气泡序列、费用配置）
│   ├── quota.mjs                    # 纯函数：周额度/5h/3P 窗口、观测合并、5h 同值桶合并
│   ├── quota-service.mjs            # 读样本 + GetUserStatus + 自维护观测 + 新鲜度/实时错误
│   ├── turn-meter.mjs               # 每会话 5h 基线、跨窗标记、摘要 TTL
│   ├── transcripts.mjs              # transcript 增量跟踪、token/按模型聚合、提问/授权候选等待、子代理可选
│   ├── state-store.mjs              # 单写者增量存储、2000 条活动账本 + 90 天保留 + 归档
│   └── storage.mjs                  # 旧 storage.json 迁移/兼容
├── assets/                          # 立绘、按压音、结束音（不随注入脚本全量下发）
└── tests/
    ├── quota.test.mjs               # 周/5h/3P、观测节流、5h 共享桶、实时错误
    ├── transcripts.test.mjs         # token、按模型、提问等待、授权候选、子代理开关
    ├── state-store.test.mjs         # 增量、迁移、幂等、压缩/归档/90 天、音频/气泡资源
    ├── settings.test.mjs            # 新设置、音效组、气泡序列清洗
    ├── turn-meter.test.mjs
    ├── storage.test.mjs
    ├── targets.test.mjs
    ├── integration.test.mjs         # 既有 Edge 端到端基线
    ├── integration-features.test.mjs# 音频/气泡/账本/刷新等 Edge 端到端
    └── integration-advanced.test.mjs# A/B、模块库、模块化提醒、关于、账本汇总导出
```

无第三方 npm 依赖，使用 Node 22+ 内置 `fetch`、`WebSocket`、`AbortSignal.timeout`。

---

## 2. 核心架构

### 2.1 注入目标与更新协议 v3

- 从 `DevToolsActivePort` 取 CDP 端口；只注入 **受信 origin** 的 Antigravity 应用页。allowlist 由 `ANTIGRAVITY_LS_ADDRESS` 推导并写入 `allowed-origins.json`，空 allowlist 拒绝注入。
- 还要求 `type:page`、HTTP(S)、标题含 `Antigravity` 或路径 `/c/<会话 ID>`；排除 `data:`、`devtools:`、`plugin:`、iframe 和其它端口。
- 注入脚本携带 `protocol=3` 握手；协议不一致时 teardown 后替换。`__hajimi_widget_update__(hostPayload)` 返回 outbox；`__hajimiWidgetBridge__.onHostReply(reply)` 回传权威 store、操作结果、资源与 `quota` 刷新结果。
- 活跃/近期事件时每 800ms、空闲时 1800ms tick 每个页面一次 `Runtime.evaluate`；只有存在页面操作/资源请求时再发一次 `onHostReply`。
- 根节点被宿主移除会自动重建；已有同协议实例返回 `ALREADY_INJECTED`；`--once` 先处理 outbox 再强制热注入。
- 所有 CDP 请求有超时、错误按类别节流 30s；loop 不可重入；资源与脚本按需构造/传输。

### 2.2 单写者增量存储（v2 文件布局）

运行时目录：`%USERPROFILE%\.gemini\antigravity\plugin_data\hajimi-widget\`（测试可用 `HAJIMI_DATA_DIR` 覆盖）。

| 文件 | 用途 |
|---|---|
| `settings.json` + `settings.json.bak` | 全部设置（`sanitizeSettings` 白名单/范围校验）；每次写入前把有效旧文件轮转到 `.bak`，主文件损坏/缺失时自动恢复 |
| `records.jsonl` | 活动账本，追加写；`opId` 与 `turnKey` 幂等；最多 2000 条 + 200 条松弛；支持单条 `records.delete` 校正 |
| `records-archive.jsonl` | 超过 2000 条 / 超过 90 天时归档的旧记录（JSONL，追加，不删除）；启动加载 `turnKey` 防重复入账，账本可按筛选查询 |
| `resources.json` + `resources.json.bak` | 角色/GIF、音频片段、气泡图库元数据索引；索引损坏自动恢复 |
| `resources/<id>.bin` + `.bin.bak` | 资源二进制；更新已有资源时保留上一版二进制，主文件缺失时可恢复 |
| `quota-observations.jsonl` | 自维护观测账本，最多 20000 条；有变化 ≥10s 一条，无变化 10 分钟心跳 |
| `store-meta.json` | 单写者修订号 `rev` |
| `allowed-origins.json` | 回环 origin allowlist |
| `storage.json` / `.bak` | **旧 v1 快照，只读保留作回滚** |

**写入路径（renderer 不直接落盘）**

1. 页面操作先改乐观 UI，并进入 outbox：`settings.patch`、`records.add/clear`、`resources.add/delete`、`assets.request`、`quota.refresh`。
2. 每次 host tick，页面返回 outbox；sidecar 用操作 id 幂等处理。`records.add` 同时按 `opId` 和 `turnKey` 去重，两个窗口各自生成不同 `opId` 也不会重复入账。`quota.refresh` 不进 StateStore，直接重新拉取额度并通过 `reply.quota` 返回。
3. sidecar 回传结果、权威 bundle 与资源；页面按 ack 清 outbox，权威 bundle 与未确认操作合并重放，失败回滚并记录错误。
4. 多窗口下其它页面按 `store.rev` 变化取得同一份权威 bundle。

**记录压缩/保留**：正常只追加一行；当记录超过 2200 条，或最旧记录早于 90 天时，才把活动记录压缩为最新 2000 条、保留 ≥90 天记录，其余按时间顺序追加进 `records-archive.jsonl` 后重写活动文件。避免此前“到 200 条后每条都重写全文件”。

### 2.3 资源按需注入

- 注入脚本不含任何立绘/音频 base64（当前约 196KB，测试限制 <240KB）。
- 页面按 key 请求：`mascot`、`press:<duck|d1|customGroupId>:<0|1>`、`done:<cost|exp|a>`、`role:<id>`、`gif:<id>`、`clip:<id>`、`bubble:<id>`。
- 打开声音设置时预取试听音；打开资源/音频/气泡管理时按需加载；资源只存在页面内存缓存，刷新后按需重载。
- 音频片段为 `kind:'audio'`（MP3/WAV/OGG/WebM/M4A 上传，解码/裁剪后保存为 PCM WAV）；气泡图库与角色为 PNG/JPEG/WebP/GIF。
- 非 GIF 图片在浏览器端用 canvas 重编码：最长边限制 1024px、JPEG/WebP 质量 0.9，同时去掉 EXIF 等元数据；GIF 保留原始字节与动画，不做重编码。

### 2.4 额度：多账号 / 窗口 / 新鲜度 / 观测账本

- 周额度：合并 `agy-max/quota-samples.json` 与 sidecar 自己的观测账本，按账号分别保留采样；只累计正向下降，重置不冲减。
- 账号选择：`quotaAccount` 可为 `auto` 或具体账号；显式选其它账号时 5h 只用该账号有效缓存，不会借用当前登录账号的实时窗口。
- 5h 实时：只接受未来 reset 且 `resetTime-now ≤ 6h` 的候选（拒绝约 60h 的 Gemini 周窗口）。`quotaModel` 可显式选择；同一 `remainingFraction+resetMs` 的多个配置会合并成一个“共享额度桶（N 个模型）”，避免 6 个同值选项误导；显式选到被合并的原始模型仍可解析。
- **3P 周额度**：计算/合并 `3p-weekly` 窗口；主气泡增加 `3P 周剩余 xx%` 行（有数据时显示），诊断与账本同时显示 `3P周` 数值和来源/年龄。
- 自维护观测：变更（周/5h/3P ≥0.05 个百分点）且距上次 ≥10s 写一条；无变化每 10 分钟心跳一条；最多 20000 条（空闲约 138 天）。记录 `thirdPartyFraction`。
- 新鲜度：`freshness.checkedAt/weeklyAgeMs/weeklyStale/fiveHourAgeMs/fiveHourStale/thirdPartyAgeMs`；`fiveHourSource=live/cache/none`；`liveError` 记录实时检查失败原因并进入 `warnings`。
- 自适应轮询：额度在活跃回合每 2s、空闲 15s 刷新；start/done 立即刷新；主循环在有活跃回合/事件后 15 秒内保持 800ms，空闲降为 1800ms（非 `fs.watch`）。

### 2.5 回合账本、token、等待与子代理

- `TranscriptTurnTracker` 首启静默扫描历史，只记录偏移，不重放历史完成。
- 主会话按 `USER_INPUT` 分轮；子代理（无 `USER_INPUT`）默认忽略，只有 `subagentNotify:true` 才纳入 start/done。
- 每个主会话独立维护回合与 token：
  - `USER_INPUT` → `start`，重置 token；
  - 每个带 token 字段的 `PLANNER_RESPONSE`（含工具步骤和最终回复）累加总量，同时维护 `modelUsage[model] = {tokens:{input,cache,output,total}, steps}`；
  - 终态为 `tool_calls` 缺省/空的 `PLANNER_RESPONSE`，等待 1.5s 静默后产生 `done`；候选后出现工具结果/系统事件则取消；
  - 新回合用新的稳定事件键，移除旧 8s 冷却。
- 每会话独立 turn-meter：收到 start 以当前 5h 剩余锚定；回合内观察到 reset/≥0.5 点回升标记跨窗；结束返回消耗/未观测/已重置；`turnAutoCloseSec=0` 摘要常驻。
- **通知路由与幂等**：sidecar 按 `sessionScope` 与 `events.done.subagent` 只选一个通知目标；子代理只有 `subagentNotify` 开启才路由；`done.notify=false` 的页面仍入账/记 meter，但不响音、不替换摘要。入账由 `turnKey` 去重，归档文件中的 `turnKey` 也会在启动时建立索引，防止旧事件重新写回活动账本。同源 localStorage 仅保留同事件首次提示键。
- **等待提示**：
  - 提问：`PLANNER_RESPONSE.tool_calls` 含 `ask_question` → `kind:'question'`；同会话后续任何事件解除；启动遇到未回答 EOF 可恢复；id 稳定去重。
  - 授权：没有真实审批 transcript 样本，采用 **双条件守卫**：`PLANNER_RESPONSE` 含非 `ask_question` 工具调用后静默 ≥2.5s 生成 `kind:'approval', heuristic:true` 候选；页面还必须检测到可见的、非本挂件/弹窗的 `dialog/alertdialog/aria-modal/approval/permission/confirm` 容器中同时出现允许类与拒绝类按钮，才显示/响授权音。工具结果/下一事件立即清除候选。无控件时绝不误报。
  - `waitSound` 与 `approvalSound` 独立开关/音效/音量；默认都关，只冒泡。`waitCharClose` 控制点角色是否收起等待气泡（默认 false，只点气泡或椭圆收起）；气泡问题解决后自动消失。
  - 提示文案可自定义：气泡标题、本轮消耗/未观测/已重置标题、额度与摘要副标题、周/今日预警文案（支持 `{weekly}{today}{fivehour}{spent}{threshold}{quota}`）；每轮消耗/等待/授权音量支持“跟随全局音量”或单独覆盖。

### 2.6 UI：音频、气泡编辑器、账本、吸附与诊断

- **自定义音频管理**（`#hj-s-audio-panel`）：
  - 导入 MP3/WAV/OGG/WebM/M4A（≤8MB/60s），Web Audio 解码为 PCM；起止滑块试听片段，保存为裁剪 WAV（过大时自动降为单声道，仍过大则提示缩短）；
  - 片段可试听、改名/重新裁剪、删除；
  - 自定义音效组：任意数量组，名称 + 按压槽 + 松开槽，槽位可选片段或留空（静音）；按压/松开组可在音效设置选择。
  - 音效设置含按压组、按压音量、每轮消耗音/音量、等待/授权各自开关/音效/音量、等待角色收起开关、每项音量“跟随全局”开关，以及可编辑的气泡/摘要/预警文案模板。
- **模块化气泡编辑器**（`#hj-s-bubble-editor`）：
  - 点击序列：默认“额度卡片 → 随机语录卡片”，最多 12 项；交互与 `dsh-whale-widget` 的 `whaleClick()/bubbleNext()/sceneOpen()` 对齐：**气泡关闭时点角色从第 1 项（额度卡）弹出**（形状容器点击即从 scale(.7)/透明弹出，约 0.2s 成形；文字在 0.26s 后才淡入）；**正在显示语录/卡片时点角色回到第 1 项并淡出淡入文字**；**已是第 1 项时点角色仅续时 5 秒**（不重播形状、不换内容）；**点气泡才在语录/自定义卡片之间推进**（A/B 每轮按权重抽一个且不连续重复；切换时文字 120ms 淡出再淡入），最后一张再点收起；旧的 `clickQueueOn` 字段保留兼容但不再改变该交互（默认 false）；
  - 自定义卡片：最多 6 行 × 6 模块，每行可拖拽重排/增删，模块可拖拽重排/增删；每模块支持类型、字号 8–40、粗/斜/下划线、文字纯色/14 套跑马灯渐变（indigo/macaron/candy/rouge/bamboo/aurora/deepsea/sunset/forest/champagne/lavender/mint/lava/galaxy）、底色/底色渐变；
  - 模块类型：`text`（支持 `{quota}{fivehour}{today}{session}{tokens}` 占位符）、`randomQuote`、`randomText`（每行 `权重|文本` 加权不连续重复）、`quota`、`fivehour`、`today`、`session`、`tokens`、`image`（单选图库）、`randomImage`（每行 `权重|图片ID` 加权不连续重复）；
  - 图片/GIF 图库：上传、缩略图/ID、删除；同一气泡会话内随机文本/随机图片选择保持稳定，遥测刷新不换；
  - 恢复默认、上移/下移/删除卡片与行/模块、即时保存/返回不保存编辑。
- **长期账本**（`#hj-s-ledger`）：
  - 活动账本 2000 条/90 天，超出写 `records-archive.jsonl`；面板显示活动条数与当前筛选显示条数；
  - 归档账本卡：按当前时间/模型/文本筛选通过 `records.archive.query` 只读查询 `records-archive.jsonl`（最新 60 条/次），显示归档总数与匹配数；
  - 活动记录可单条“删/校正”，删除后本模态框内可“撤销删除”（撤销会重新 `records.add`）；归档记录只读不可单条删除；
  - 每轮明细含时间、5h 消耗/未观测、周剩余、模型、token 明细分模型、可选估算；
  - 当前筛选下按模型聚合 token 总量与占比（输入/缓存/输出/总 token/轮数）；
  - 筛选：今天/本月/近7天/近30天/累计、模型下拉、会话/模型/文本搜索；
  - **可选费用估算**默认关闭：启用后由用户填写输入/缓存/输出每百万单价与币种，只按本轮/筛选聚合 token 估算，不内置任何厂商价格；
  - 7 天周观测图、预警阈值、清空。
- **吸附**：`px` 绝对像素或 `ratio` 屏幕比例（左/右/上/下比例%），设置面板显示四边可见预览区域；拖动中与松手时均按当前模式吸附。
- **移动端触摸**：非鼠标指针长按约 650ms 唤出菜单，移动阈值 4px 取消长按，舞台 `touch-action:none`，`setPointerCapture` 容错。
- **诊断**（`#hj-s-diag`）：账号下拉与实时区打码邮箱（如 `he***@gmail.com`）；显示周/3P/5h、来源、模型、新鲜度、`liveError`/warnings、运行与存储诊断；新增归档条数、最近 tick 时间/耗时/次数、tracker/活跃回合状态、sidecar 最近 12 条错误（错误文本中的邮箱同样打码）；打开期间每次 host tick/回复自动刷新；`↻ 手动刷新额度` 按钮与点角色都会排队 `quota.refresh`，刷新中转圈、失败在 5h 标签显示 `!` 约 6s，再点重试。
- **设置草稿**：音效/吸附/语录/记账预警/诊断均草稿保存/取消/Esc/恢复默认；资源管理与音频/气泡编辑器为即时保存。
- **无障碍**：弹窗 `role=dialog aria-modal=true`、焦点移入/循环、Esc 关闭还原焦点；角色/气泡 Enter/Space；`prefers-reduced-motion` 禁用动画。

### 2.7 与原版 `dsh-whale-widget` 对齐的动画/流光

- **余额流光**：indigo 10 段渐变、`background-size:200% auto`、`background-clip:text`、`font-weight:800`、`background-position 0%→200%`，每次打开随机 `1.5–4.5s`。
- **数字滚动**：周额度变化且气泡打开时延迟 300ms，用 700ms `1-(1-t)^3` 缓出滚动；`bigAnimTarget` 防遥测重入（目标不变时不取消/重排，动画结束后周期 tick 不重启）。
- **气泡展开**：`dot2(0s)→dot1(.13s)→oval(.26s)`，`scale(.7)→1` + 淡入 `.2s ease`，文字 `.36s` 后淡入；收起 oval/dot1/dot2 延迟 `.1/.2/.3s`。
- **按压**：`scaleY(0.88) scaleX(1.05)`，`.22s cubic-bezier(.34,1.56,.64,1)` 回弹，短点保留 32ms 压扁态。
- **菜单/吸附/翻转**：菜单 `scale(.96) translateY(10px)` + `.22s cubic-bezier(.34,1.3,.6,1)`；吸附 `.16s ease`；翻转 `.3s ease`。标题/提示色 `#536ba9/#9fb0d9`。

### 2.8 高级气泡 / 提醒 / 关于 / 账本补全（非宿主差异）

- **气泡点击序列**：新增 A/B 加权选择步骤（2–4 个选项，每项权重 1–100，每轮按权重抽一个且不连续重复；选项可以是额度卡或自定义卡，编辑器可在额度/卡片之间切换类型）。角色点击只负责弹出额度气泡；气泡点击负责切换语录/自定义卡片，不再由角色点击推进队列。
- **气泡与动效按原版重做（参考 `dsh-whale-widget`）**：不再用固定 258px 的 CSS 椭圆硬塞文字；改用原版经典 SVG 气泡轮廓（`viewBox 0 0 1026 700`，大泡泡 path + 两个拖尾小椭圆 `.hj-b1/.hj-b2`，`#FFFFFF` 填充、`#203170` 18 描边），放在与角色同尺寸基准的 `.hj-body` 里。角色宽度 `--hj-img-w`（默认 196px）时，根节点/气泡基准 `--hj-base = --hj-img-w / 0.5945`（默认约 329.7×224.9px），所有字号与间距用 `--hj-u = --hj-base / 1026` 等比缩放。额度排版参照原版紧凑布局：把“今日已用”与“3P 周剩余”合并为同一行（中间圆点分隔），给大字留空间；放大后字号为标题 62u（约 19.9px）/ 大数字 125u（约 40.2px）/ 今日 45u（约 14.5px）/ 3P 35u（约 11.3px）/ 5h 行 36u（约 11.6px）/ 标签 29u；自定义模块 `size px × 3.112u`、语录 50u，拖动大小滑块时整个气泡与文字一起缩放。文字层复刻原版 `.dshwv-text`：居中于气泡（left 44.25% / top 36%，宽 66% / 高 64%，`translate(-50%,-50%)`）。**打开时序已按用户反馈修正**：气泡形状改为对整层 `.hj-shapewrap` 做合成层 transition（点击即开始，0.2s 内 opacity 0→1、scale .7→1；`.hj-bshape/.hj-b1/.hj-b2` 不再各自延迟/逐元素缩放，避免页面繁忙时 SVG 主线程动画滞后于文字）；文字层等气泡成形后延迟 0.26s 再淡入（0.14s），任何负载下都是气泡先出、文字后显。按压时 `.hj-body` 整体 `scaleY(.88) scaleX(1.05)` 回弹（角色与气泡一起弹，`cubic-bezier(.34,1.56,.64,1)`）。**5h 行不再拼接 `· 缓存` 后缀**：实时请求与缓存回退会随网络在 `live/cache` 间来回切换，内联后缀会造成文字和行宽反复跳动；现在 5h 行固定显示 `百分比 · 倒计时`，当前来源/警告只放在气泡悬浮提示（`title`）和诊断面板中。按原版内椭圆对真实文字节点和带底色/下划线 span 做角点校验：普通文案比例 0.822，E2E 用合成最坏串 `100.0% · 04:59:12 · 缓存` 做布局压力测试仍 <0.96；点击只命中可见 SVG 形状，拖尾圆点/透明区域不拦截页面。
- **模块库**：编辑器模块“存库”保存（默认以文本/类型命名，最多 40 个），可在任意卡片选择目标行后点击插入，也可把模块库条目拖到目标模块/行（插到该位置；图片模块会建独立行）；根视图可删除。
- **超链接模块**：`link` 模块支持独立链接文字和 `https://` 地址（非 http/https 会被丢弃），渲染为可点击链接且不触发点击序列推进。
- **自定义字体族**：模块 `font` 字段经清洗后应用到自定义字体；同时仍支持字号/粗斜下划线/纯色/渐变/底色。
- **图片模块约束对齐原版**：图片/随机图片模块在保存时强制独占一行，且每个卡片只保留第一个图片模块；编辑器改成图片类型时会自动拆到独立行，拖拽/并入/拆行/模块库插入也会阻止图片与其它模块混排。
- **编辑器高级排版**：模块“并入上行/拆行”、整行“并入上行”、模块库插入；桌面原生拖拽保留，新增触摸端长按约 0.4 秒进入拖拽（pointer 长按 + `elementFromPoint` 排序）。
- **快捷编辑**：渲染中的文本/随机文本/超链接模块显示悬浮 `✎`（触摸端常显），点开快速编辑文本或 `权重|文本`；随机语录打开语录库；保存后立即重渲染当前气泡。
- **模块化提醒**：设置 `reminderCards.{turn,alert,wait}` 可分别启用自定义卡片（完整模块排版，支持图片/随机图/随机语录等）。本轮消耗用 `{spent}`（兼容 `{cost}`）、`{weekly}{fivehour}{today}{session}{tokens}`；预警用 `{weekly}{today}{threshold}{weeklyThreshold}{todayThreshold}`；等待用 `{prompt}{kind}{session}`。未启用时回退原有额度卡/纯文本提醒。
- **提醒自动关闭**：`alertAutoCloseSec`（默认 6 秒，0=不自动关闭）与 `waitAutoCloseSec`（默认 0=常驻）可配置；每轮摘要继续使用 `turnAutoCloseSec`。
- **气泡图库**：**不内置任何图片**（DSH 原版的 petpet/money1 与本插件无关，已从代码与 `assets/` 中移除：`BUILTIN_ASSETS` 不再登记 `bubble:*`，`BUILTIN_BUBBLE_IMAGES=[]`）；图库只显示用户上传的图片（PNG/GIF/WebP/JPEG，单张 ≤8MB、同类 ≤24 张），可删；槽位图片帧/预警卡图片均取用户图库。
- **默认与音量语义对齐原版**：新安装默认任务结束音改为内置 `Minecraft·经验球`（`exp`）；每轮/等待/授权音量默认跟随全局，移动滑块即切为独立值，也可用“跟随全局”重新跟随。
- **面板整理**：音效与提示设置的五个区块改为可折叠 `<details>` 摘要（按压 / 每轮消耗 / 提问 / 授权 / 提示与预警文案；显示当前音效/音量/自动关秒数/模板入口）；资源管理改为原版式“图片 / 音频”两个折叠入口（入口行右侧显示角色/气泡图/音效组/片段数量）：图片区含角色导入/切换/删除、气泡图上传/删除/打开编辑器；音频区内嵌片段试听/删除和音效组只读摘要，并可进入音频管理导入/裁剪/编辑；折叠时自动暂停内部试听。
- **关于 / 自检**：菜单底部版本号改为可点击按钮，打开关于/自检面板：版本/协议、数据目录、rev、活动/归档记录/资源/观测数、轮询 tick/次数/活跃回合、额度与实时错误、最近 sidecar 错误；支持一键复制诊断信息；更新检查暂未接入，按钮明确提示“尚未发布到 GitHub，上 GitHub 后再接真实版本检查”，不会假联网。
- **账本增强**：新增 `records.ledger.summary`（活动+归档按 cutoff/model/text 汇总）；面板显示今日/本月/近7天/累计（活动+归档）token 与估算费用、最近 12 个月和最近 30 天按日/月折叠汇总；活动记录按日期折叠明细；模型占比增加进度条；新增 `records.archive.export` 下载 `hajimi-records-archive.jsonl`。

### 2.9 差距审计补充（2026-12-28 下午，按原版 dsh-whale-widget 补齐）

- **气泡框库（对齐原版自定义框）**：设置新增 `bubbleFrames`（默认经典 / 圆角 / 锯齿，最多 12 个）与 `bubbleFrameId`；框字段扩展为 `{id,name,type,fill,stroke,lineW,fillAlpha,lineAlpha,dash,cap,join,path,safe:{x,y,w,h},slots:{big,small1,small2}}`，`type` 支持 `classic|roundrect|zigzag|custom`。内置框含原版经典路径、`FRAME_ROUNDRECT_D` 与移植的 `frameZigzagBuild()` 锯齿路径；**自定义框**支持填写 SVG path（仅允许 M/L/H/V/C/S/Q/T/A/Z 指令与数字，最长 4000），渲染为 `.hj-bshape` 的 `d`。高级编辑（每框 `<details>`）：底色α/描边α（0–1）、虚线 `dash`（如 `18 10`，留空=实线）、端点 `cap`（round/butt/square）、连接 `join`（round/miter/bevel）；槽位大泡/小1/小2 各自 `dx/dy/scale` 与小泡显示开关（通过 SVG `transform` 围绕各自中心变换）；文字安全区 `safe{x,y,w,h}`（1026×700 框单位）可手填，也可点“自动测量安全区”——用 canvas 画路径（填充后以 lineW+14 白描边内缩）再做最大内接矩形直方图搜索得到安全区。文字层改为读取 `--hj-safe-x/y/w/h`（由 `applyFrame` 按 safe 写入），因此换框/改安全区实时改变文字排版；预览 SVG 同步反映透明度/虚线/槽位。气泡编辑器框库支持预览、新建（含自定义）、删除、改名称/类型/颜色/粗细、设默认；点击序列每一步与 **A/B 每个选项** 都可单独选 `frameId`，卡片/提醒卡编辑页也可指定；删框会清理所有引用。
- **音频波形裁剪**：音频管理裁剪窗口新增 `<canvas id="au-wave">` 波形图（600 点峰值、最多两声道混合），蓝色高亮选区与起止边界；可直接在波形上拖动选择裁剪区间（最小 0.05s，和起止滑块双向同步）；`au-zoom` 支持 1–16× 水平放大，`au-offset` 滑条与放大后滚轮可平移视窗，两端显示当前视窗时间。裁剪保存仍输出 PCM WAV（超 8MB 自动降单声道）。
- **逐模型费用 / USD 汇率**：设置新增 `modelPrices`（每模型 `{input,cache,output,currency:'CNY'|'USD'}`，最多 60 个）与 `usdRate`（默认 7.2，0.01–1000）；全局 `priceCurrency` 限定 CNY/USD。账本费用卡新增 USD→CNY 汇率输入和逐模型单价行（输入/缓存/输出/币种，留空=沿用全局）。估算统一以 ¥ 结算：优先用该模型自身单价，否则用全局价；美元价按 `usdRate` 折算；一条记录有 `modelUsage` 时按各模型 token 分别计价后汇总（不再按单一模型价粗算）。**归档/日/月/总计汇总已补逐模型计价**：`summarizeLedger()` 的 totals、每个 byDay/byMonth 桶都附带 `byModel` token 映射，账本“按日 / 月用量汇总”的今日/本月/近7天/累计、月汇总、日汇总均按 `byModel` 逐模型计价后再相加（E2E 断言活动+归档累计 ¥5.5384，其中归档 model-a 按 CNY 价、model-b 按 USD→CNY 价）。
- **原版内置角色**：打包原版 `DSniang1.png`（→ `assets/dsniang.png`）与 `rua.gif`，角色下拉与资源管理现在有 哈基米娘 / DSniang / rua 三个内置角色（另加用户上传）；`BUILTIN_ASSETS` 增加 `role:dsniang` / `role:rua`，按需请求并在 `readRequestedAssets` 中回退内置资源；资源管理角色总数改为 `上传数 + 3`。
- **验证**：`node --test tests/*.test.mjs` 增至 **74/74 通过**（71 纯逻辑 + 3 Edge E2E）。新增覆盖：帧清洗/颜色/粗细/引用、气泡编辑器框库 UI 与按步选框切换（roundrect 路径 `M 146 15 H 762…` + lineW 12）、音频波形 canvas + 缩放/偏移范围、逐模型 CNY 覆盖全局 USD 价并按 modelUsage 分模型计费（¥4.8944）、原版内置角色选项与按需加载。
- **实机验证（2026-12-28 14:57）**：页面 `http://127.0.0.1:3063/`，`v0.1.0 / protocol=3`；宿主 sidecar（经 `~/.gemini/config/plugins/hajimi-widget` junction 指向工作区）加载新代码后：设置快照含 `bubbleFrames=[classic,roundrect,zigzag]`、`bubbleFrameId=frame_classic`、`usdRate=7.2`、`modelPrices={}`；角色下拉含 `default,dsniang,rua`；气泡编辑器框库有 3 个默认选项、3 个类型选择、3 个 SVG 预览、2 个按步选框。实机把默认框切到圆角后：`.hj-oval.dataset.frame=frame_roundrect`，`.hj-bshape` 的 `d` 以 `M 146 15 H 762` 开头，点击角色稳定弹出圆角气泡（opacity 1、文字已放大版），随后切回经典框并在页面与磁盘 settings 都确认 `bubbleFrameId=frame_classic`、outbox 0。账本费用面板可见 USD→CNY 汇率 7.2、币种 CNY/USD 下拉；当前记录无 token 时逐模型单价行显示“暂无模型记录…”提示。资源 `resources` 仍为 0（内置角色走内置资产键，不占用户资源）。
- **实机排障：双 sidecar 抢写**：核对气泡框切换时发现修改会被弹回。查明反重力宿主还存活旧的插件 sidecar（如 PID 7152/16532，早于新代码加载的旧内存 store rev 29），同时我此前启动的独立 Node sidecar（PID 15868）也在处理同一页面的 outbox，两者交替回包不同 rev 的 store bundle（29↔31/33）。停掉独立 Node sidecar（以及被替换的旧宿主进程）后，由宿主 sidecar（核对时 PID 9020，14:56:13 起；`~/.gemini/config/plugins/hajimi-widget` 为指向 `D:\agy-hajimi-widget` 的 junction，加载最新代码）单独维护页面，气泡框切换、经典恢复、设置持久化与 outbox 归零均稳定，不再回弹。此后不要再并行启动独立 Node sidecar，以免再次出现双写。
- **对话名（真实标题 + 保留长度）**：`sessionLabel()` 优先读取当前页面 `document.title`（去掉 “ - Antigravity” 后缀）；`Antigravity` / `Untitled Conversation` / `New Conversation` / `新对话` / `未命名对话` / `无标题对话` 等泛化标题回退为短会话 ID（前 8 位）。新增设置 `sessionNameKeep`（默认 12，范围 0–120；**0 = 不截断**），在 `数据来源 / 提示范围` 面板提供 `对话名保留` 数字输入（`#md-session-keep`）。`{session}` 占位符、`session` 内置模块、等待/本轮消耗/预警提醒卡、气泡标题/副标题模板与诊断“当前会话”统一使用 `sessionLabel()`；原版式的截断末尾显示 `…`。
- **角色透明像素穿透（凸包命中）**：`updateRoleHitMask()` 在角色图加载/切换时把当前角色图绘到 112px 画布，取 alpha ≥ 24 的不透明像素求凸包（Andrew 单调链），当不透明覆盖率低于 98.5% 且凸包面积不超过包围盒 93% 时给 `#hj-stage` 设置 `clip-path: polygon(...)`；点击角色周围透明区域会穿透到下层页面，全不透明矩形图/无法读取像素（canvas 异常）自动不加裁剪。`img` 的 load 事件同时刷新位置与命中遮罩；角色切换后遮罩随新图重算。实机核对：默认哈基米娘生成 197 字符 polygon，切到 DSniang（610×610）生成 263 字符 polygon，切回默认恢复 197 字符；期间 outbox 归零。
- **打磨后实机（2026-12-28 15:06）**：宿主重启加载最新代码（sidecar.log：hajimi-widget started at 15:06:14；宿主嵌入式 sidecar 连 CDP 的 PID 21372/22728 之一为 hajimi-widget，独立 Node sidecar 保持停止），用 `--once` 强制注入新渲染器。页面 `http://127.0.0.1:3063/`：`v0.1.0 / protocol=3`、`bubbleFrameId=frame_classic`、`activeRoleId=default`、`sessionNameKeep=12`、`outbox=0`、`error` 空、`signalError=null`。实测把 `document.title` 临时设为 `打磨测试对话 - Antigravity` 后，诊断面板“当前会话：打磨测试对话”显示正确，`#md-session-keep` 值为 12；未保存任何实机设置变更（`sessionNameKeep` 保持 12、`activeRoleId` 保持 default、`bubbleFrameId` 保持 classic），`document.title` 已还原。`node --test tests/*.test.mjs`：**74/74 通过**（含新增 `sessionNameKeep` 清洗断言与高级 E2E 的对话标题/保留长度断言）。
- **框编辑器高级版实机（2026-12-28 15:28）**：宿主重启加载最新代码（sidecar.log: started at 15:28:24）并 `--once` 注入。页面 `v0.1.0 / protocol=3`、`bubbleFrameId=frame_classic`、`activeRoleId=default`、`sessionNameKeep=12`、`outbox=0`、`error` 空、`signalError=null`；实机 `bubbleFrames` 经典框字段已包含 `fillAlpha/lineAlpha/dash/cap/join/path/safe/slots`，默认 safe `{x:115.5,y:28,w:677,h:448}`、slots 默认 `dx/dy=0,scale=1,on=true`。气泡编辑器新建框类型下拉含 `classic,roundrect,zigzag,custom`（4 项），框库内 3 个自定义 path 输入框 + 3 个“自动测量安全区”按钮（每个框一个高级折叠）；用户当前序列为 [quota, card]，故无 A/B 选项选框，A/B 选项选框由 E2E 覆盖。E2E 覆盖：自定义框 `M 100 20 H 900 V 480 H 100 Z`、fillAlpha 0.5、dash `18 10`、大泡 dx 25、隐藏小1、自动安全区、设为默认后渲染断言（`d`/`stroke-dasharray`/`fill-opacity`/`transform`/`b1 display:none`/`--hj-safe-w`）及 A/B 选项 `frameId` 持久化；全量 **74/74 通过**。
- **图片槽位框（对齐原版 `<image>` 槽位）**：`bubbleFrames[].slots.{big,small1,small2}` 在原有 `dx/dy/scale/on` 基础上新增 `kind:'svg'|'image'`、`imgId`、`imgScale`（0.1–6）、`imgOpacity`（0–1）。`imgId` 来自气泡图库（内置 `petpet`/`money1` + 用户上传），清洗时仅接受 `[a-zA-Z0-9_-]{1,64}`，kind=image 但 imgId 无效时回退 svg。渲染沿用原版几何：大泡图片按 `FRAME_BOX(81,15,746,464)`、小泡按经典椭圆外接盒，`preserveAspectRatio="xMidYMid meet"` 不拉伸，外层再应用槽位 `dx/dy/scale`；图片槽位下对应 `.hj-bshape`/`.hj-b1/.hj-b2` 隐藏，图片本身 `pointer-events:none`，另加覆盖图片矩形的 `fill-opacity="0.004"` 白矩形接管点击（透明区仍穿透）。编辑器每个槽位新增画法/图片/图缩放/透明度控件（3 槽均可用），预览同步显示图片；删除气泡图片时清理所有框里对该图的引用并回退 svg。安全区“自动测量”对图片大泡改为先量不透明像素包围盒（canvas，alpha≥24），再按 `meet` 实际显示矩形映射并内缩 1%；量不到则回退原形状测量。顺手修复：store bundle 刷新时不再删除内置 `bubble:petpet`/`money1` 与 `role:dsniang`/`rua` 的资产缓存（之前每次同步都丢弃并重复请求）。
- **365 天持久化日汇总表**：新增 `daily-summary.json`（`{version:1,updatedAt,days:{'YYYY-MM-DD':{key,records,tokens:{input,cache,output,total},byModel:{模型:tokens}}}}`）。`addRecord()` 同步累加当日桶；按 `now-365 天` 裁剪更早的桶（与活动记录保留 90 天、归档不裁剪相互独立，原始数据仍保留在 `records-archive.jsonl`）；活动记录删除/清空时从活动+归档重建日表；启动时表缺失/损坏/旧数据同样自动重建。`summarizeLedger()` 返回值新增 `history:{updatedAt,days}`；账本“按日汇总”在无模型/文本/时间筛选时改用持久化日表（并标注“持久化 365 天”），有筛选时仍按扫描结果；今日/本月/近7天也来自同一日表，月/总累计仍扫活动+归档并逐模型计价。诊断新增 `dailySummaryDays`。
- **桌面标题栏避让 + 触摸长按 1500ms**：复刻原版 `desktopTitlebarBottom()/widgetTopMin()`——检测 `navigator.windowControlsOverlay`，`visible!==false` 时用 `getTitlebarAreaRect()` 得到顶带高度（取不到时回退 44px），并监听 `geometrychange` 重算位置；挂件顶部在任何拖动/边界钳制/磁吸中都不进入标题栏控件带（普通浏览器/无叠层时为 0，不影响现有位置）。触摸长按打开菜单改为原版 **1500ms**（位移 >4px 即取消并转为拖拽），桌面鼠标交互不变。
- **最终打磨实机（2026-12-28 18:28）**：宿主 sidecar 重启加载最新代码（sidecar.log: started at 18:28:53）后 `--once` 注入成功。页面仍为 Antigravity `http://127.0.0.1:3063/c/...`：`v0.1.0 / protocol=3`、`bubbleFrameId=frame_classic`、`activeRoleId=default`、`sessionNameKeep=12`、records=11、resources=0、outbox 0、error 空、signalError=null；经典框 slots 字段已含 `kind/imgId/imgScale/imgOpacity`（默认 svg/空/1/1）。打开气泡编辑器核对：每种槽位控件各 9 个（3 框 × 3 槽），自动测量安全区按钮 3 个，新建框类型含 `custom`，槽位图片下拉含 `petpet`；关闭后未改动任何设置，outbox 最终 0。实机 `%USERPROFILE%\.gemini\antigravity\plugin_data\hajimi-widget\daily-summary.json` 已生成：`days=1`（2026-12-28，records=11，tokens=0，models=1，现有 11 条旧记录无 token），与快照一致。图片槽位渲染/自动安全区、A/B 选框、标题栏 60px 模拟、隐藏菜单按钮后 800ms 不触发/1700ms 触发长按均由 Edge E2E 覆盖；全量 **74/74 通过**。

---

## 3. 数据与文件契约摘要

- 设置 schema 默认值在 [settings.mjs](sidecars/widget/settings.mjs)：新增 `approvalSound/approvalSoundKey/approvalVolume/waitCharClose/subagentNotify/snapMode/snap*Ratio/customSoundGroups/bubbleSequence/costEstimateOn/priceInput/priceCache/priceOutput/priceCurrency`，以及 `doneVolumeFollow/waitVolumeFollow/approvalVolumeFollow`、`bubbleTitle/turnSpentTitle/turnUnknownTitle/turnResetTitle/quotaSubTemplate/turnSubTemplate/alertWeeklyText/alertTodayText`。
- 第三轮新增设置：`alertAutoCloseSec`、`waitAutoCloseSec`、`moduleLibrary`、`reminderCards.{turn,alert,wait}`；模块字段新增 `href`（仅 http/https）、`font`（字体族）；点击序列新增 `{type:'choice',options:[{type:'quota'|'card',weight,...}]}`；默认 `doneSoundKey:'exp'`、三项 `*VolumeFollow:true`。
- 气泡序列：`[{id,type:'quota'}]` 或 `{id,type:'card',name,rows:[{items:[{id,type,text,size,bold,italic,underline,color,rgb,bg,bgRgb,randomText:[{text,weight}],randomImage:[{imageId,weight}],imageId}]}]}`；卡片 ≤12、行/项 ≤6、随机项 ≤40。
- store 读模型：`{rev,settings,records(≤2000),resources[]}` + 资源 data URI；另持久化 `daily-summary.json`（365 天日汇总，见 2.9）；诊断数据包含 `recordCount/archiveCount/dailySummaryDays/resourceCount/observationCount`。
- 协议 `WIDGET_PROTOCOL=3`；调试快照 `__hajimi_widget_snapshot__()` 返回 `{rev,settings,records:count,resources:count,outbox:count,error}`。
- `events.done` 新字段：`modelUsage`, `subagent`, `notify`（由 sidecar 按目标设置）；`waits` 新增 `kind:'approval',heuristic:true,tools`。
- 新操作：`records.delete {recordKey}`（按 turnKey/opId 单条校正）、`records.archive.query {cutoff,model,text,limit,offset}`（只读查询归档）。
- 第三轮新操作：`records.ledger.summary {cutoff,model,text,filterKey}`（活动+归档日/月/模型聚合）、`records.archive.export`（下载完整归档 JSONL）；对应 `reply.ledgerSummary` / `reply.archiveExport`；`diag.dataDir` 供关于/自检显示。
- 完成事件投递幂等：sidecar 为每个页面目标维护 `deliveredDoneKeys`（Set，最多 200 个），同一 `done.key` 重放时不再把 `done` 下发给该目标（即使页面 localStorage/窗口级去重被清空）；页面刷新后的新 target 重新建立集合。
- `reply` 新字段：`quota?`（手动刷新结果）、`archive?`（归档查询结果/错误）。
- `diag` 新字段：`archiveCount`, `lastTickAt`, `lastTickMs`, `pollCount`, `trackerStates`, `activeTurn`, `recentErrors[]`。
- 备份：`settings.json.bak`、`resources.json.bak`、`resources/<id>.bin.bak`；`.bak` 轮转只复制可解析的有效 JSON/上一版二进制。

---

## 4. 验证

```powershell
node --test tests/*.test.mjs
```

当前结果（2026-12-28 19:25 复查修正后）：**78/78 通过**（75 条纯逻辑 + 3 条无头 Edge 端到端）。

- 纯逻辑覆盖：周/5h/3P 额度与观测合并、观测有变化/10 分钟心跳节流、5h 同值桶合并、实时错误、自适应间隔；存储增量/迁移/幂等/`turnKey` 多窗口去重/2000+200 压缩/90 天保留/归档/音频与气泡资源；设置清洗/音效组/气泡序列边界；transcript 总量+按模型 token、提问等待/解除/EOF、工具静默授权候选、子代理 opt-in；turn-meter 基线/跨窗/TTL；origin allowlist。
- 新 Edge 端到端（`integration-features.test.mjs`）覆盖：音频导入→Web Audio 解码→滑块裁剪→保存 WAV→试听 DOM→自定义音效组→音效设置选中；授权候选无控件不显示/有 Allow+Deny 显示/点角色默认不收/开启 waitCharClose 收起；点角色手动刷新 outbox→reply 更新额度/3P/5h，失败标签 `!`；比例吸附预览与持久化；触摸长按菜单；气泡图库上传、卡片编辑器（文本/占位符/随机文本权重/图片/样式/底色）、拖拽整行重排、保存、点击序列显示与随机稳定、恢复默认；账本费用估算/模型聚合/模型/日期/文本筛选与持久化；诊断脱敏、自动刷新、刷新按钮、3P/liveError、子代理设置与通知；UI 删除音频。
- 既有 Edge 端到端（`integration.test.mjs`）继续覆盖：协议3、无资源注入、按需立绘、DOM 自愈、XSS、草稿取消/保存、Esc/aria、TTL=0、token 入账、scope=current/all、等待气泡、localStorage.clear()+reload 恢复、动画参数与数字滚动防遥测重入。
- 补充轮新增覆盖：`main.test.mjs` 的空闲/活跃 tick 延迟与最近错误环形去重/邮箱打码；设置模板/音量跟随默认与清洗；StateStore 的 `.bak` 恢复（settings/resources 索引/二进制）、归档查询/筛选/分页、归档 `turnKey` 防回写、单条 `records.delete` 与批量 meta 写入。
- 补充轮 Edge E2E：自定义提示/预警文案与占位符、音量跟随全局 UI/持久化、归档账本查询、记录删/撤销、诊断最近错误脱敏与轮询/归档诊断、非 GIF 图片 2048×1024→1024×512 降采样并重编码。
- 第三轮新增覆盖：`settings.test.mjs` 的 A/B/模块库/link/font/reminderCards/自动关闭/新默认值/图片独占行与单图约束；`state-store.test.mjs` 的 `summarizeLedger` 按日/月/模型聚合与 `exportArchive`；`integration-advanced.test.mjs` 的 A/B 编辑与加权渲染、模块库存/插、超链接/字体、拆行/合并、快捷编辑、模块化本轮/预警/等待提醒（含内置 GIF 图片）、sidecar 重复 done 不重投、SVG 气泡弹出动画（`.hj-bshape` opacity 1 / transform 无）、角色重复点击不重播（0 个形状动画）且保持额度、点气泡 120ms 淡出淡入切到语录与最后一张收起、原版内椭圆角点比例（含缓存后缀）、关于/自检复制/更新说明、账本按日/月汇总/占比条/按日折叠/归档导出。
- **第四轮补齐覆盖（2026-12-28 18:28）**：`tests/settings.test.mjs` 增加槽位图片字段清洗（合法 imgId、路径穿越 imgId 回退 svg、imgScale 6/imgOpacity 0 边界）；`tests/state-store.test.mjs` 新增“365 天日汇总”测试（写入即落盘、跨重启读表、大于 365 天桶裁剪、删除/清空后重建、损坏表自动恢复）；`tests/integration-advanced.test.mjs` 增加图片大泡帧（自定义框槽位切 image → 选 `petpet` → 图缩放 1.25/透明度 0.8 → 设为默认 → 断言 `.hj-bshape` 隐藏、`.hj-fimgs image` 尺寸/透明度、命中矩形、不透明范围自动安全区并恢复经典默认）、`windowControlsOverlay` 60px 顶带下拖拽钳制、隐藏菜单按钮后触摸 800ms 未触发 / 1700ms 触发长按；`tests/integration-features.test.mjs` 的长按断言同步改为 1.5s 门限。全量 74/74。
- **实机 Antigravity（2026-12-28 14:31 去掉内联缓存后缀后热注入）**：最新页面为 `http://127.0.0.1:3063/`（标题 Antigravity；CDP 3060，同源 `allowed-origins.json` 指向 3063），`v0.1.0 / protocol=3`，bridge/协议正常，records=11、resources=0、outbox 最终 0、error 空、`signalError=null`（rev 随观测/交互更新，核对时 29）。主气泡周额度 `13.4%`、`3P 周剩余 0.0%`、5h `100.0%`；原有用户设置保留（`width=196`、`bubbleOn=true`、`bubbleSequence=[quota,card]`、`clickQueueOn=true` 仍被忽略；`doneSoundKey=cost`、`doneVolumeFollow=true`）。气泡形状、尺寸（基准 329.7×224.9px）、按压联动与打开时序（整层 `.hj-shapewrap` 0.2s 弹出、文字 0.26s 后淡入）保持上一版。本次针对用户反馈“缓存来回跳”：确认 5h 实时请求随网络在 live/cache 间波动，去掉气泡内 `· 缓存` 后缀后，实机 5h 行稳定显示 `100.0% · 04:59:26`（不含“缓存”），来源仍可在悬浮提示看到（如 `5h 实时` / `5h 缓存`）；E2E 新增 cache 回退断言：`#hj-timer` 不含“缓存”、格式为 `百分比 · 倒计时`，`#hj-oval.title` 仍包含 `5h 缓存`。文字放大版保持不变：标题 19.92px、大数字 40.17px、今日 14.46px、3P 11.25px、5h 行 11.57px、标签约 9.3px。按原版内椭圆（rx 364u、ry 223u、中心 454u/247u）计算真实文字与 `5h`/计时 span 四角：普通文案角点比例 0.822；E2E 用合成最坏串 `100.0% · 04:59:12 · 缓存` 做布局压力测试仍低于 0.96 阈值；截图确认文字与下划线完全在气泡内、留白充足。此前已用真实鼠标核对：按住角色时 `.hj-body` 整体压扁回弹；关闭状态点角色打开额度气泡；已显示额度再点角色只续时不重播；点气泡 120ms 淡出淡入切到语录且形状保持打开，最后一张收起；语录卡片与新气泡层正常显示。sidecar 维护方式后续已改为宿主进程独占（见 2.9；独立 Node sidecar PID 4380 已于 14:52 停止）。
- 本次重启初期曾出现网络/OAuth 连接失败（language_server 日志 `oauth2.googleapis.com` 连接超时，5h 一度显示 `--%`/缓存）；核查期间 `fiveHourSource` 会在 `live`（`100.0%`、warnings/liveError 为空）与 `cache`（`LS HTTP 401` / `fetch failed`）之间波动，两种来源切换不是解析回归。界面不再因来源切换而追加/移除“缓存”后缀，5h 行保持稳定；来源仅在 tooltip 与诊断中体现。

---

## 5. 已知边界 / 仍需确认

1. **审批等待**：仍无真实授权弹窗 transcript 样本；当前是“工具调用静默 + 页面可见允许/拒绝控件”双条件启发式，不是官方事件字段。可能漏掉非标准 UI 文案的授权弹窗；如果其它非审批对话框恰好同时含允许/拒绝按钮，存在极小误报可能。默认不响音、只冒泡。获得真实样本后应替换/补强。
2. **子代理提示**：以“无 `USER_INPUT`”识别子代理是启发式；开启后只跟踪开启后发生的工具/最终回复事件，无法关联父会话窗口，通知路由到首个 eligible 页面；默认关闭。子代理完成的使用量/基线仍按页面 meter 估算。
3. **token/费用口径**：按 `PLANNER_RESPONSE` 各步骤字段求和、按当时 `model` 归属；字段是否已将 cached input 独立、output 是否含 thinking 仍以生成端为准。费用估算只用用户自填单价，不内置 Antigravity 价格、不支持峰谷计价。
4. **长期账本**：活动账本 2000 条/90 天，超出自动写 `records-archive.jsonl`；UI 可按时间/模型/文本只读查询归档并导出 JSONL。**日汇总已持久化为 `daily-summary.json`（365 天）**，无筛选的按日/今日/本月/近7天读该表；月/总累计与带筛选查询仍按需扫描活动+归档（原始归档不裁剪）。归档记录不可单条校正/删除，未实现充值/赠金/余额校正分类（5h 观测口径下暂无对应可靠事件）。活动记录可单条校正/撤销，但撤销仅在账本模态框打开期间可用。
5. **多窗口通知**：通知目标选择已收敛到 sidecar（同一 `done` 只选一个窗口提示），入账按 `turnKey` 去重；同源 localStorage 仍用于同一目标内防重复提示；极端同事件重放/清 localStorage 后通知幂等性依赖 transcript 不再重放。
6. **资源**：非 GIF 图片已做 1024px 重编码/元数据剥离，GIF 保留动画不重编码；气泡图库不内置 petpet/money1（默认空，仅用户上传）；未生成独立缩略图资源。音频导入上限 8MB/60s，超长裁剪可能仅保留单声道或提示缩短。
7. **轮询/存储**：主循环空闲 1800ms、活跃/事件后 15 秒内 800ms，未改为 `fs.watch`；transcript 仍每 tick 扫描目录，CDP 每 tick 发 update；批量 `applyOps` 已合并 meta 写入，但独立 `addRecord` 仍每次 bump；已归档记录的 `turnKey` 已加载进去重集合。
8. **配置恢复**：`settings.json`/`resources.json` 与资源二进制已有 `.bak` 恢复；`records.jsonl` 仍靠归档+原子写，`store-meta.json` 仍单独写；旧 `storage.json/.bak` 仅作迁移回滚。
9. **实机 sidecar 托管**：网络/OAuth 失败期间 Antigravity 的 sidecar_manager 曾约 3 秒后停止插件 sidecar，当时用独立 Node sidecar 兜底；现在宿主 sidecar 已能持续运行（`~/.gemini/config/plugins/hajimi-widget` junction 到工作区），**不要再并行启动独立 Node sidecar**：双 sidecar 会各自持有不同 rev 的内存 store、交替回包，导致设置/气泡框切换被旧状态弹回（详见 2.9 实机排障）。若宿主再次停止 sidecar，再临时用独立进程兜底并先确认没有两个 hajimi sidecar 同时连着 CDP。
10. **提示文案**：纯文本模板不渲染 HTML/Markdown；模块化提醒卡片支持完整气泡模块与 `{spent}{cost}{weekly}{today}{fivehour}{threshold}{prompt}{session}{tokens}` 等占位符，未知占位符原样保留。图片模块已强制独占一行且每卡仅一个。
11. **关于/更新**：关于/自检与复制诊断已做；“检查更新”暂未接入，只提示尚未发布到 GitHub、上 GitHub 后再接，不联网检查。
12. **未做（按要求暂不做的宿主差异）**：DeepSeek 账号/API key 余额、充值/赠金/余额校正、34 厂商余额模板、Codex 会话统计、DeepSeek 峰谷计价/节假日模块、DSH 真实 usage/审批事件。


## 2026-12-28 迭代记录（P1–P3 + 第三方文案）

- **P1 后台/非当前会话标题**：`sessionLabel(id)` 优先读取当前页 `document.title`，对后台/非当前会话读取 Antigravity 侧边栏 `a[href="/c/<id>"]` 的 `aria-label`（并做内存缓存），取不到时稳定回退短 ID；保留 `sessionNameKeep`（0=不截断）。
- **P2 角色管理细节**：新增持久化字段 `pinnedRoleIds`、`roleOrder`（经 `sanitizeSettings` 清洗去重）；资源管理弹窗支持角色置顶/收藏（`★/☆`）与同组上下移动（`↑/↓`），下拉框同步展示置顶星标与排序。
- **P3 审批启发式增强**：`transcripts.mjs` 新增 `NON_APPROVAL_TOOLS` 只读/状态工具黑名单（如 `read_file`、`update_focus`、`update_steps`、`search_web` 等；未知只读工具仍可能触发，不是白名单），避免已知纯只读工具静默时误触发审批候选；仍标注 `heuristic: true`（未实机触发真实审批）。
- **文案优化**：主气泡、账本与诊断中的 `3P` 统一改为直观中文 `第三方周` / `第三方`。
- **实机核对（2026-12-28 18:41）**：全量测试 `76/76` 通过；宿主 sidecar 重启后 `--once` 注入 `HAJIMI_INJECTED_PAGES=1`，`v0.1.0 / protocol=3`，`rev=50`，`records=14`，`resources=0`，`error=""`，用户原有设置完整保留。

- **P4 气泡框深层对齐（2026-12-28 18:48 首版，19:25 复查修正）**：
  - `settings.mjs` 新增 `sanitizeSvgCode`（自包含的严格几何标签/属性白名单，剥离 `<script>`/`<foreignObject>`/`on*` 事件与外链 `http/https/javascript/data/url()`；函数体自包含以便嵌入页面脚本）、槽位级 `svgPreset`（`classic/roundrect/zigzag/star/heart/diamond`）与 `svgCode`，以及卡片/步骤级 `sanitizeFrameOverride`（支持顶层及逐槽位 paint 覆盖：fill/stroke/lineW/fillAlpha/lineAlpha/dash/cap/join）。
  - `renderer.mjs`：`frameSlotOf` 现在真正把 `svgPreset`/`svgCode` 透传（并用客户端嵌入的 `cleanSvgCode` 再净化）；`frameSlotTransform`/预设几何统一在 1026×700 画布坐标（中心 454/247）绘制，小泡按原版方式映射进各自经典外接框（小1：352/561、rx37.5/ry26；小2：442/646、rx24.5/ry18），修正首版小泡中心偏移；`applyFrame` 支持大泡/小泡预设与 svgCode（`slotPaintAttrs` 统一带 fill/stroke/lineW/透明度/cap/join/dash），`framePreviewSvg` 同步反映；自动安全区对大泡预设按预设形状测量；默认经典框输出不变。
  - `frameOverride` 数据流修正：新增 `frameOverride` 合并（选项覆盖优先于步/choice 顶层），`showSequenceItem` 与 `handleMascotClick`（额度步）都传递覆盖，`applyStoreBundle` 在气泡打开时保留 `activeFrameOverride`。`mergeSlotPaint` 仍按“槽位覆盖 > 顶层覆盖 > 气泡框”取值。
  - 编辑器 UI：框库高级区每个槽位新增“SVG 预设 + 槽位 SVG 代码”输入（代码保存前净化、非法给出提示，留空用预设/经典形状）。（原先在步骤/选项/卡片编辑页加的 frameOverride 编辑入口已在 20:55 框模型对齐中撤掉，回到原版 v827 做法：只保留数据兼容与渲染。）
  - 测试：`tests/settings.test.mjs` 恶意 SVG/非法字段剥离与槽位预设清洗；`tests/integration-advanced.test.mjs` 新增 P4 E2E（槽位 big 预设 roundrect 替换自定义框路径、small1 svgCode 优先于 star 预设、事件属性被剥离、small2 zigzag 映射变换锚定 442/646、大泡 svgCode 隐藏 `.hj-bshape`、预览反映、额度步/卡片/A-B 选项/choice 顶层覆盖的持久化与实际 `.hj-bshape`/`.hj-b1` 填色、dash 继承）。全量测试 **78/78** 通过（75 纯逻辑 + 3 Edge E2E），三处注入脚本大小断言由 340k 放宽到 380k（当前约 345k）。

## 2026-12-28 19:25 复查修正（DSH）

- **内置气泡图移除收尾**：工作区原有的未提交改动（`main.mjs` 删 `bubble:petpet` / `bubble:money1`，`renderer.mjs` 把 `BUILTIN_BUBBLE_IMAGES` 置空并去掉提示文案）予以保留。图库默认空、只显示用户上传；相关 E2E 改为通过画布上传 128×128 PNG 作为槽位图片 / 预警卡图片（`tests/integration-advanced.test.mjs` 新增 `uploadCanvasImage`），`tests/integration-features.test.mjs` 的图库缩略图断言由“含内置 ≥3”改为“上传后 ≥1”。`assets/bubble-petpet.gif` / `bubble-money1.gif` 文件仍留在仓库但不再打包引用。
- **5h 额度修复复核（`c88c513` + 本轮调整）**：`quota-service.mjs` 在 auto 模式下，若实时 `GetUserStatus` 选出的 5h 桶不是 Gemini（只有第三方模型），且有重置时间仍在未来的 `gemini-5h` 样本，则保留该 Gemini 样本（来源标 `cache`）而不写入第三方 100%；此前实现要求样本 30 分钟内，会在 sidecar 空闲超过 30 分钟后让第三方桶再次覆盖，本轮去掉 30 分钟门槛（仍要求重置时间未过）。实时接口确实返回 Gemini 模型时仍以实时为准。`ANTIGRAVITY_LS_ADDRESS` 带 `http://` 前缀不再拼成 `http://http://…`。`tests/quota.test.mjs` 新增回归用例（第三方实时 100% 不覆盖 60% Gemini 样本、45 分钟前但仍未重置的样本继续有效、Gemini 实时 30% 胜出、地址规范化）。
- **0px 贴边复核（`d9dae94`）**：左右磁吸、`maxRight` 与重置默认均改为 0px；仅当 `avoidScrollbar` 开启时 `effectiveRight` 仍按滚动条宽度留让。
- **验证**：`node --test tests/*.test.mjs` → **78/78 通过**；`node --check` 与 `vm.Script` 注入编译通过。Antigravity 当前未运行（CDP 3060 不可达），本轮未做实机重新注入；P4 渲染/覆盖、上传图库、标题栏避让与 1.5s 长按均由临时 profile 的无头 Edge E2E 验证。

## 2026-12-28 20:15 安全区换行对齐（原版 `.textsafe`）

- **启用条件**：对齐原版 `frameTextStyleOf()/applyBubbleTextFrame()`——非内置经典框（或经典框安全区被改动）时，`applyFrame()` 给 `#hj-oval` 加 `hj-textsafe` 类；默认经典框（safe 仍为 stock `115.5/28/677/448`）不加类，保持原固定 66%×64% + 不换行外观，不影响已确认的气泡排版。`hj-safe-x/y/w/h` 仍按所选框的 safe 写入（宽度为硬约束、中心定位不变）。
- **CSS**：`.hj-oval.hj-textsafe > .hj-bubble-layer` 改为 `height: auto`（`max-height: none; overflow: visible`），行数变多时以安全区中心上下对称生长；`.hj-title/.hj-big/.hj-sub/#hj-third/.hj-info-row/.hj-status-row/.hj-timer/.hj-bubble-quote/.hj-tpl-row/.hj-tpl-item/.hj-tpl-text/.hj-wait-title/.hj-wait-text` 统一 `white-space: normal; word-break: normal; overflow-wrap: normal; max-width: 100%`（只在词间/标点换行，不拆数字）；`.hj-info-row/.hj-status-row/.hj-tpl-row` 允许 `flex-wrap: wrap`；模板条目不因固定 188/192px 宽度溢出安全区。
- **测试**：`tests/integration-advanced.test.mjs` 新增断言：自定义框安全区收窄到 `{x:363,y:250,w:300,h:200}` 后，`#hj-oval` 带 `hj-textsafe`、文字层宽=安全区宽、高度 auto 超出安全区高度、标题换行为多行、5h 状态行把计时器换到标签下方、卡片 `.hj-tpl-item` 使用 normal 换行且宽度不超过安全区；恢复经典默认框后 `hj-textsafe` 移除、`.hj-info-row` 回到 `nowrap`。
- **验证**：`node --test tests/*.test.mjs` → **78/78 通过**；`node --check` 与注入脚本 `vm.Script` 编译通过。Antigravity 仍未运行（CDP 3060 不可达），本轮未做实机注入；由无头 Edge E2E 验证。

## 2026-12-28 20:55 框模型对齐（经典只读 / 槽位默认 paint / 原版覆盖语义与 UI）

- **内置经典框只读**：`settings.mjs` 新增 `classicBubbleFrame()`；`sanitizeBubbleFrames()` 对 `id === 'frame_classic'` 强制还原为内置定义（type `classic`、`#FFFFFF`/`#203170`/18、无 dash、safe `{115.5,28,677,448}`、slots 全默认，不带 paint），篡改无效；若原始列表缺少 `frame_classic` 会自动追加（保留其它帧顺序；非空列表上限 12 时挤掉最后一个自定义帧；空数组仍回默认三框）。编辑器里经典框只显示预览 + “经典（内置只读）” + 设为默认/默认标记，不再渲染名称/类型/颜色/粗细/删除/高级入口。
- **槽位级默认 paint**：`slots.{big,small1,small2}.paint` 可选，清洗字段 `fill/stroke/lineW/fillAlpha/lineAlpha/dash/cap/join/bgOn/lineOn/dashOn`（`sanitizePaintPatch` 增加 `bgOn/lineOn/dashOn` 布尔；空对象省略 paint）。渲染 `mergeSlotPaint` 按“逐项槽位覆盖 > 逐项顶层覆盖 > 槽位默认 paint > 框级 paint”取值，`bgOn:false`→fill `none`、`lineOn:false`→stroke `none`、`dashOn:false`→清除虚线；预览与真实渲染共用。框库高级新增“槽位默认 paint（可选，留空=沿用框级）”折叠区：大泡/小1/小2 各可设底色、描边、粗细、透明度、虚线、cap/join 与底色/描边开关。
- **原版覆盖语义与 UI**：按原版 v827（`whale-widget.js:11885`）撤掉步骤/选项/卡片编辑页里的 `frameOverride` 编辑入口（覆盖按钮、覆盖页面、卡片样式覆盖折叠区），只保留数据模型、净化、落盘与渲染兼容。`showSequenceItem` 对齐原版 `bubbleShowSeqNext` 的 frameCtx 规则：选中项有自己的 `frameId` ⇒ 只用该项自己的 `frameOverride`（忽略步骤级）；选中项没 `frameId` 且步骤有 ⇒ 用步骤 `frameId` + `(item.frameOverride || step.frameOverride)`（整份替换、不逐字段合并）；其它 ⇒ 选中项自己的 `frameId`/`frameOverride`；额度步（`handleMascotClick`）仍使用额度步自己的 `frameId`/`frameOverride`；`applyStoreBundle` 打开时保留 `activeFrameOverride`。
- **E2E 调整**：框库 UI 断言类型下拉由 3 变 2（经典无控件），新增经典只读行/无编辑入口断言、槽位默认 paint 写入后大泡 fill/stroke 与 `.hj-b2` `fill="none"` 渲染断言；`frameOverride` 不再走 UI，改为直接改 store 内存字段并提升 `store.rev` 后 `sync()`，断言：额度步 slot 覆盖优先于顶层、卡片覆盖、choice 选项无自身 frameId 时 `item.frameOverride || step.frameOverride` 整份替换（选项覆盖不带步骤 dash）、移除选项覆盖后步骤覆盖+步骤 frameId 生效、带自身 frameId 的选项忽略步骤覆盖并使用自己框的槽位 paint（`#ffeedd`）。`settings.test.mjs` 新增经典框篡改强制还原/缺失自动追加/槽位 paint 清洗用例。全量 **79/79 通过**（76 纯逻辑 + 3 Edge E2E）。
- **验证**：`node --check` 与注入脚本 `vm.Script` 编译通过（约 344KB）。Antigravity 仍未运行（CDP 3060 不可达），本轮未做实机注入，均由临时 profile 的无头 Edge E2E 验证。

## 2026-12-28 21:10 提醒兜底卡片 / svgCode 自动安全区 / 每框文字色 / P1·P2 E2E

- **气泡不可用时的居中兜底卡片**：`renderer.mjs` 在挂件根节点内新增 `#hj-notice-mask` / `#hj-notice-card`（固定居中、`pointer-events` 仅卡片可点、不遮住页面其他区域，右上角 × 关闭；根 CSS 的 `.hj-tpl-*` 样式可直接复用）。`renderTemplateCard(item, fresh, extraVars, targetEl)` 现在可渲染到指定容器。触发条件：`state.bubbleOn === false` 且事件自己的开关开启时——`turnBubbleOn` → 本轮消耗卡/默认文字（自动关闭 `turnAutoCloseSec`）、`waitBubbleOn` → 等待/授权卡或兜底文字（随 `waitAutoCloseSec` 与等待解除自动收起；关闭按钮只关卡片）、`alertOn` → 额度预警卡/文本（自动关闭 `alertAutoCloseSec`）。模块（文字/图片/随机等）与图片同样渲染；`bubbleOn=true` 时保持原气泡路径不变。新增 `closeNoticeCard()/showNoticeCard()/showWaitNotice()` 与关闭按钮监听；teardown 清理定时器。
- **大泡 `svgCode`/预设 的自动安全区按真实形状测量**：新增 `bigSlotShapeSvg(f)` 生成与 `applyFrame` 相同的大泡形状 SVG（含 svgCode 或预设、槽位默认 paint、`dx/dy/scale` 变换），`measureRasterSafe()` 用 `Image` 加载 `data:image/svg+xml` 画到 308×210 canvas，取 alpha>24 的不透明像素做最大内接矩形（直方图栈；修正了 left 索引用高度值的笔误），再内缩 1% 映射回 1026×700。`measureFrameAutoSafe` 对 `big.kind==='svg' && (svgCode||svgPreset)` 走栅格测量，失败回退原 Path2D 测量；图片槽位仍走不透明包围盒路径。
- **每框默认文字色 `textColor`**：`sanitizeBubbleFrames` 保留非经典框的 `textColor`（`#RGB/#RRGGBB`，非法置空；内置经典框强制为空）。`applyFrame` 写入/移除 `#hj-oval` 的 `--hj-frame-text`；CSS 中 `.hj-title`、`.hj-bubble-quote`、`.hj-tpl-text`、`.hj-wait-text` 用它作默认色（回退原默认色），模板模块自带 `color` 或彩虹渐变仍以模块为准（`renderTemplateCard` 未设 `mod.color` 时不再写内联颜色）。框库高级新增“文字色”输入（留空=默认）。
- **P1/P2 E2E 补齐**（`tests/integration-advanced.test.mjs`）：
  - P1：注入侧边栏 `a[href="/c/bg-session-1234"][aria-label="后台打磨会话 - Antigravity"]`，临时设 `sessionScope='all'`、`sessionNameKeep=0`、把等待提醒首行改为 `{session}`，用等待事件 `sessionId=bg-session-1234` 断言气泡渲染“后台打磨会话”（侧边栏标题去后缀生效）；移除链接后用未知会话 `zz-session-9999` 断言回退短 ID `zz-sessi`；测试后恢复 `sessionScope='current'`、`sessionNameKeep=2` 与提醒文案。
  - P2：打开资源管理，点 rua 的置顶、断言 `#hj-s-role` 首项为 rua 且带 `★ `，把 dsniang 在同组上移，断言下拉顺序 `['rua','dsniang','default']` 且持久化 `pinnedRoleIds` 含 rua、`roleOrder` 为 `['rua','dsniang','default']`；再取消置顶并确认持久化移除。
  - 另新增断言：`svgCode` 大泡（rect 200..600×100..400，槽位 dx=25）自动安全区落在 `x≥200、x+w≤650、y≥75、y+h≤425`（区别于按框 path 会得到约 800 宽的结果）；frame `textColor='#aa3300'` 后 `#hj-title` 计算色为 `rgb(170, 51, 0)`；兜底卡片测试覆盖 wait（文本含“兜底卡片问题”、不再打开气泡、关闭按钮收起）、turn（文本含“本轮消耗”）、alert（文本含“周额度预警”、`.hj-notice-body .hj-tpl-img` 为 `data:image/png;base64,`）。
- **验证**：`node --test tests/*.test.mjs` → **79/79 通过**（76 纯逻辑 + 3 Edge E2E）；`node --check` 与注入编译通过。Antigravity 仍未运行（CDP 3060 不可达），本轮未做实机注入。内置 `petpet`/`money1` 去留仍未动（保持空图库，待你决定是否按原版恢复）。

## 2026-12-28 21:20 恢复内置气泡图 / 框库置顶排序上限 50 / 框编辑预览拖拽

- **恢复原版内置气泡图**：`main.mjs` `BUILTIN_ASSETS` 重新登记 `bubble:petpet`/`bubble:money1`，`renderer.mjs` `BUILTIN_BUBBLE_IMAGES` 恢复两项，图库提示改回“内置 petpet / money1（不可删）+ 用户上传”。高级 E2E 恢复断言打开编辑器有两个内置缩略图、文本含 petpet/money1，再上传画布 PNG 后共 3 项，仍用上传图 `bi_*` 做槽位图片与预警卡图片；features E2E 图库缩略图断言恢复 ≥3。
- **框库置顶/排序/上限 50**：`sanitizeBubbleFrames` 支持 `pinned`（0–9999）与 `createdAt`，按原版 `framesNorm` 规则“pinned 降序 → createdAt 降序（同值保持原顺序）”，**内置经典框固定排最后只读**；自定义框上限 50；空列表仍返回默认三框；`sanitizeSettings` 的 `bubbleFrameId` 缺失时优先回退 `frame_classic`。编辑器每个可编辑框行新增 ☆/★（置顶/取消置顶）与 ↑/↓（仅同 pinned 组内移动，交换后重写 createdAt）；新建框带 `pinned:0, createdAt:Date.now(), textColor:''`，非经典框满 50 时提示“气泡框最多 50 个”。
- **框编辑预览拖拽（WYSIWYG）**：`framePreviewSvg(f,w,h,interactive)` 叠加槽位透明拖拽命中区（按各槽位 dx/dy/scale 变换；图片槽位按实际图片矩形）与安全区蓝色虚框/四角缩放把手；框库高级区新增 300×205 实时预览。`[data-frame-stage]` 通过事件委托处理 pointerdown，并在 window 上监听 pointermove/pointerup/pointercancel：拖动中只重绘预览，松开时写回 `slots.<kind>.dx/dy` 或 `safe`（安全区限制在 0..1026×0..700，四角缩放最小 40×40，越界钳制）；取消时重渲染还原。
- **测试**：`settings.test.mjs` 新增框库排序/上限 50/默认框回退用例；`integration-advanced.test.mjs` 新增预览拖拽（大泡 dx 25→125、安全区平移 +40/+25、SE 把手缩小 60×40 并撤回 dx 断言）、框库置顶 zigzag 排首个/同组上移/取消置顶后保持顺序、内置图库缩略图断言。全量 `node --test tests/*.test.mjs` → **80/80 通过**（77 纯逻辑 + 3 Edge E2E）。
- **实机**：Antigravity 仍未运行（CDP 3060 不可达），本轮未做实机注入，均由无头 Edge E2E 与单测验证。

## 2026-12-28 21:40 按用户要求移除 DSH 内置气泡图（petpet / money1）

- 用户明确：气泡图库的内置图已去掉，与 Antigravity 无关的不要。`main.mjs` 移除 `bubble:petpet`/`bubble:money1` 登记；`renderer.mjs` `BUILTIN_BUBBLE_IMAGES=[]`，图库提示回到“图片模块和随机图片模块从图库取图…”；删除未再使用的 `assets/bubble-petpet.gif`、`assets/bubble-money1.gif`。
- 测试回到空图库口径：`integration-advanced.test.mjs` 断言初始 0 缩略图且无 petpet/money1 文案，画布上传一张 PNG 后为 1 项；`integration-features.test.mjs` 断言上传后 ≥1。全量 **80/80 通过**。
- 说明：`assets/dsniang.png` / `assets/rua.gif`（内置角色）与气泡框/安全区/费用/提醒等功能保留；历史小节中“恢复内置图”的记录被本节撤销。

## 2026-12-28 21:55 实机验收（Antigravity CDP 6885 / 页面 origin 6888）

- **环境**：Antigravity 于 21:39:46 重启，`DevToolsActivePort` 给出 CDP `6885`，页面 `http://127.0.0.1:6888/c/...`；旧的 `3063`/`3060` 已失效，`--once` 用旧 origin 会得到 `HAJIMI_INJECTED_PAGES=0`。改用当前 origin 执行 `node sidecars/widget/main.mjs --once` → `HAJIMI_INJECTED_PAGES=1`，`allowed-origins.json` 自动更新为 `127.0.0.1/localhost/[::1]:6888`；宿主 sidecar 最近启动 21:40:17，测试期间未另起常驻 Node sidecar。
- **方法**：在真实 Antigravity 页面通过 CDP `evalOnTarget` 驱动 DOM/合成 pointer 事件（未用 OS 级真实鼠标）；测试前备份 `settings.json` 为 `settings.pre-accept-check.bak`，所有改动用临时自定义框/临时阈值完成，测后删除临时框并把设置恢复。期间用户手动点击过页面（切到用量记录/关闭弹窗/改回默认框），故重跑并改为每步确认弹窗；最终结果以恢复后的状态为准。
- **实机通过项**：
  - 气泡图库初始 0 项、无 petpet/money1；画布上传 128×128 PNG 后为 1 项（`bi_*`），点删除后回到 0 项、resources=0。
  - 经典框显示“经典（内置只读）默认”，无 name/type/fill/del 控件；无 per-item override UI（`[data-seq-ov]/[data-opt-ov]/#be-card-override` 均不存在）。
  - 临时自定义框保存持久化（`textColor=#aa3300`、大泡槽位 paint `#ffeedd/#334455`、小2 `bgOn:false`、大泡预设 roundrect）；设为默认后真实气泡：`.hj-bshape` `d` 以 `M 146 15 H 762` 开头、fill `#ffeedd`、stroke `#334455`、`#hj-title` 计算色 `rgb(170, 51, 0)`、`.hj-b2` fill `none`、`#hj-oval.hj-textsafe=true`。
  - 框库置顶/取消置顶：点 ☆ 后临时框排到可编辑框首位且 `pinned=1` 持久化；取消后 `pinned=0` 持久化。
  - 预览拖拽：大泡 dx 0→50（合成 pointer 拖动 +50 帧单位）；安全框平移 safe.x 115.5→155（+39.5）、safe.y 28→53（+25）；SE 把手把 safe 从 677×448 缩到 617×408（-60/-40，x 由 115.5 四舍五入为 116）。
  - 大泡 svgCode 保存为 `<rect x="200" y="100" width="400" height="300" fill="#00ff00"/>`；真实气泡隐藏 `.hj-bshape`、显示 `.hj-fslot-svg [data-slot="big"] rect fill=#00ff00`；自动安全区为 `{x:197,y:93,w:405,h:314}`（落在绿色矩形内，而非整框轮廓）。
  - 安全区设为 `{x:363,y:250,w:300,h:200}` 后：`hj-textsafe` 开启，标题高 45.8px（字号 19.92px，两行以上）、info 行 `white-space:normal`/`flex-wrap:wrap`、5h 状态行高 29.8px（计时器 14.6px，已换行）、文字层宽 96.4px = 安全区宽 96.4px、高度 151.5px > 安全区高 64.3px；文字色仍为 `rgb(170, 51, 0)`。
  - 兜底卡片：`bubbleOn=false` 且周额度阈值临时调到 95% 后，出现 `#hj-notice-mask.open`，文字“⚠️ 周额度预警：当前仅剩 10.0%”，`#hj-thought` 未打开；点 × 关闭。
- **恢复与收尾**：临时框已删除，默认框 `frame_classic`，`bubbleOn=true`、`alertWeeklyLow=20`、`alertTodayHigh=30`、`sessionScope='current'`、`sessionNameKeep=12`、`resources=0`、`outbox=0`、error 空、`signalError=null`、弹窗/气泡/兜底卡片均关闭；磁盘 `settings.json` 与备份逐键对比仅 `bubbleFrames` 因新增字段（`pinned/createdAt/textColor`、经典框固定末位）不同，帧内容等价，其余键全部相同。
- **本轮未在实机覆盖（仍由 Edge E2E/单测覆盖）**：槽位图片帧与预警卡图片渲染、等待/本轮消耗兜底卡片、角色置顶排序 UI、后台会话标题、5h 真实口径、标题栏避让、真实鼠标 OS 级拖动。

## 2026-12-28 21:58 收尾清理

- 移除 DSH 原版遗留且无实际作用的设置字段：`activeGifId`、`gifBubbleOn`、`quoteBubbleOn`（`DEFAULT_SETTINGS`、布尔清洗列表、`sanitizeSettings` 中删除旧键）；`renderer.mjs` 移除 `s.activeGifId`、未使用的 `getActiveGifUri()` 与空 `BUILTIN_BUBBLE_IMAGES` 常量，`bubbleImageUri` 只查用户 `bubble` 资源，`bubbleImageResources()` 直接返回用户图库过滤结果。
- `settings.test.mjs` 新增“legacy DSH-only gif/quote bubble settings are stripped”用例：确认清洗后三个旧键不存在且 `bubbleOn` 保留。
- **验证**：全量 `node --test tests/*.test.mjs` → **81/81 通过**（78 纯逻辑 + 3 Edge E2E）；注入脚本约 364KB（仍低于 380KB 上限）。重启宿主 sidecar（21:57:08 起）并用当前 origin `http://127.0.0.1:6888`（CDP 6885）重新注入成功：页面 `v0.1.0 / protocol=3`、`frame_classic`、`role=default`、`bubbleOn=true`、`alertWeeklyLow=20`、`sessionNameKeep=12`、records=21、resources=0、outbox=0、error 空、`signalError=null`、弹窗/气泡/兜底卡片均关闭；页面 settings 中三个旧键已不存在，磁盘 `settings.json` 的旧键会在下次设置保存时一起清掉（当前帧/开关/阈值/记录等均与验收前一致）。

## 2026-12-28 22:01 DSH 残留复审

- 删除最后一个 DSH 原版专用且被忽略的设置 `clickQueueOn`（`DEFAULT_SETTINGS`、布尔清洗列表；`sanitizeSettings` 额外 `delete merged.clickQueueOn` 清理旧持久化字段）；`tests/settings.test.mjs` 旧键用例改名为 `legacy gif/quote/clickQueue bubble settings are stripped` 并断言 `clickQueueOn` 被剥离。
- `renderer.mjs`：`loadRes()` 去掉已无用的 `gifs` 返回项；`BUILTIN_ROLES` 名称去掉“（原版）”改为 `DSniang` / `rua`；气泡编辑器底部的“原版 dsh-whale-widget 交互”文案改为“点击交互”；若干注释里的 `dsh-whale-widget/dshwv/--dshw-u` 提法改为通用描述。`sidecars/widget/*.mjs` 中除清理旧字段的注释外已无 DSH/whale/clickQueueOn 等引用。
- **复审确认保留的项**：`thirdParty` / `3p-weekly` 数据确实来自 Antigravity 的 `agy-max/quota-samples.json`（实测文件含 `3p-weekly` 记录），属 AGY 额度，保留；`storage.json` 迁移里的 `gifs` 数组仅为兼容旧持久化（`state-store` `_migrateLegacy`），不再有 UI/运行逻辑使用；`assets/dsniang.png`/`assets/rua.gif` 仍是可选角色素材（仍作为内置角色，如需一并去掉另行确认）。
- **验证**：全量 **81/81 通过**；注入脚本约 364KB；重启宿主 sidecar（22:01:07 起）并以 `http://127.0.0.1:6888`（CDP 6885）注入 `HAJIMI_INJECTED_PAGES=1`。页面 `v0.1.0 / protocol=3`、`frame_classic`、`role=default`、`bubbleOn=true`、`alertWeeklyLow=20`、`sessionNameKeep=12`、records=21、resources=0、outbox=0、error 空、`signalError=null`；页面 settings 中 `activeGifId/gifBubbleOn/quoteBubbleOn/clickQueueOn` 均不存在；角色下拉为 `哈基米娘 (默认) / DSniang / rua`。
