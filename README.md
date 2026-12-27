# Hajimi Widget（哈基米记账挂件 · Antigravity 版）

> 面向 **Google Antigravity 桌面端（Electron）** 的常驻浮窗挂件，设计灵感与交互体验致敬 [`dsh-whale-widget`](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)，并针对 Antigravity 的 **Gemini 周额度 / 5h 额度** 体系做了原生适配。
>
> 当前版本：**v1.2.1**。审阅基线为 Git 提交 `22ae46a`；本轮问题清单、修改说明与给反重力的协作请求见 [REVIEW-FOR-ANTIGRAVITY.md](REVIEW-FOR-ANTIGRAVITY.md)。

---

## 1. 目录结构

项目路径：`D:\agy-hajimi-widget`（通过目录联接同步至 `C:\Users\Administrator\.gemini\config\plugins\hajimi-widget`）

```text
hajimi-widget/
├── plugin.json                     # Antigravity 插件元数据 (v1.2.1)
├── README.md                       # 本文件
├── REVIEW-FOR-ANTIGRAVITY.md       # 给反重力的审阅交接 / 交流入口
├── sidecars/
│   └── widget/
│       ├── sidecar.json            # Sidecar 配置 (has_web_ui: false, restart_policy: always)
│       ├── main.mjs                # 入口：CDP 注入 / 目标筛选 / 更新与存储同步 / 完整前端
│       ├── quota.mjs               # 纯函数：额度采样归并、5h 回退、GetUserStatus 解析
│       ├── turn-meter.mjs          # 纯函数：每轮 5h 消耗基线、摘要 TTL（同时注入到页面）
│       ├── transcripts.mjs         # 主会话 transcript 增量跟踪与完成判定
│       └── storage.mjs             # 原子落盘存储 + .bak 恢复 + 载荷校验
├── assets/
│   ├── hajimi-chan.png             # 定制“哈基米娘”透明立绘
│   ├── Ya1.mp3 / Ya2.mp3           # 按压/松开音效组：小黄鸭
│   ├── D1.mp3 / D2.mp3             # 按压/松开音效组：音效1
│   ├── cost-default.wav            # 任务结束音：每轮消耗·默认
│   ├── minecraft-exp-orb.wav       # 任务结束音：Minecraft·经验球
│   └── task-end-a.wav              # 任务结束音：A
└── tests/
    ├── quota.test.mjs              # 额度数学 / 回退 / 实时窗口提取
    ├── turn-meter.test.mjs         # 每轮扣量、重置、TTL=0、噪声
    ├── transcripts.test.mjs        # 增量日志、主/子会话识别、start/done 与事件键
    ├── storage.test.mjs            # 载荷校验、原子写、备份恢复
    └── integration.test.mjs        # 无头 Edge 的真实注入 + 刷新恢复端到端测试
```

运行环境只需系统/宿主自带的 Node（项目不依赖第三方 npm 包）；实现使用 `fetch`、`WebSocket`、`AbortSignal.timeout` 等 Node 22+ 能力。

---

## 2. 核心技术架构

### 2.1 Electron CDP 页面注入

- 读取 `%APPDATA%\Antigravity\DevToolsActivePort`（以及 Linux/macOS 常见位置）获取本地调试端口。
- 通过 `http://127.0.0.1:<port>/json/list` 枚举目标，**只注入 Antigravity 自己的页面**：
  - 必须是 `type: "page"` 且有 `webSocketDebuggerUrl`；
  - URL 的 origin 必须命中**显式 origin allowlist**：由启动环境变量 `ANTIGRAVITY_LS_ADDRESS` 推导（实测 `localhost:2571` 对应主页面 `http://127.0.0.1:2571`），并持久化到 `allowed-origins.json` 供手工 `--once` 使用；空 allowlist 直接 fail-closed，不信任页面自报的标题/路径来放行其它 origin；
  - origin 命中后，页面标题还需包含 `Antigravity` 或路径匹配 `/c/<会话 ID>`；
  - **不注入** `data:`、`devtools:`、`about:`、`plugin:`、`chrome*:`、iframe、其它 localhost 预览端口或任意远程页面。
- 初始注入会写入 `window.__hajimi_widget_update__` 与协议号 `__hajimi_widget_protocol__ = 2`。后续每个 800ms 周期只通过**一次 WebSocket `Runtime.evaluate`** 传递额度、回合信号 `{started,key}` 和存储快照；协议号不匹配的旧页面会被强制重建，避免旧签名把对象误当布尔值。
- 主循环非重入；CDP 列表请求 2s 超时、单次求值 8s 超时，错误按类别节流到 30s 一条，避免刷屏。
- 资源只在进程内读取一次并缓存；只有确实需要注入时才构造 HTML/CSS/JS。
- 页面已存在、协议版本一致、持有 `__hajimi_widget_update__` 且根节点仍在文档中时，新启动的 sidecar 直接接管更新，不重复建 DOM；根节点若被宿主移除会自动重注入；回合信号抛异常只记录错误、不误判页面失活。多实例同时注入时后到者返回 `ALREADY_INJECTED`。`--once` 保留强制热刷新语义，并先读取未落盘快照再替换。

### 2.2 真实额度数据源（双路采集）

1. **周额度 / 今日已用 / 近 7 天柱状图**：
   - 读取 `%USERPROFILE%\.gemini\antigravity\plugin_data\agy-max\quota-samples.json` 中 `gemini-weekly` / `*::gemini-weekly` 采样。
   - 对每个连续采样对只累计**正向下降**：`剩余% 下降 = 消耗`；`剩余% 上升` 视为重置/补充，不冲减消耗。
   - 今日与近 7 天使用同一套算法，按本地自然日零点切分（不再用 `+86400000` 固定毫秒，避开夏令时问题）。
   - 修复了旧版的任意 `<80%` 过滤（大额真实消耗会被丢掉）和今日基线/柱状图口径不一致问题；重复/乱序/非法 checkpoint 会先去重排序。
2. **5h 实时额度 & 恢复倒计时**：
   - 优先 `POST http://$ANTIGRAVITY_LS_ADDRESS/.../GetUserStatus`；1.5s 超时，有 CSRF 环境变量时带 `x-codeium-csrf-token`。
   - 只接受 `resetTime` 仍在未来的窗口候选，并按“名字含 Gemini”优先、排除 image/imagen/embedding 干扰；过期或缺失重置时间的实时候选会被拒绝，**不会覆盖**仍有效的缓存。
   - 缓存回退同样只接受未过期且带有效重置时间的 `gemini-5h` 窗口；两者都无有效值时才显示 `--%`，不把旧窗口当作当前值。
   - sidecar 每 2s 刷新额度，页面每秒刷新倒计时与展示。

### 2.3 对话完成检测与每轮消耗

- 新 `TranscriptTurnTracker` 首次启动只记录现有 transcript 偏移，不回放历史完成事件。
- 后续按**新增字节**解析 `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl`：
  - 带 `USER_INPUT` 的 transcript 视为**主会话**；没有 `USER_INPUT` 的视为子代理/内部会话。已验证当前样本：4 个主会话均有 `USER_INPUT`，14 个子会话均没有；不再使用“文件小于 3000 字节就跳过”的错误阈值。
  - `PLANNER_RESPONSE` 且 `tool_calls` 缺省/空数组才视为候选终态；候选后若又追加工具输出、系统事件等，则取消待完成状态。
  - 文件静默 `1.5s` 且候选终态未被后续事件撤销才返回 `done`；同时为新 `USER_INPUT` 返回 `start`。通知去重不再用“8s 内全部丢弃”，而是按**稳定事件键**（`session@文件字节偏移@created_at`）去重：同一终态重复到达只响一次，8s 内先后完成的**不同**真实回合都会各自结算。
  - 页面端复用 `localStorage` 保存最近 10 分钟最多 32 个已通知事件键（同一窗口再用内存键兜底）；无键的旧版调用仍走 5s 时间锁，兼容旧 sidecar。
  - 不完整行按 Buffer 暂存，兼容 UTF-8 多字节拆分和末尾暂时没有换行符的 JSON 行。
- **每轮 5h 消耗基线**：
  - 收到 `start`（新增 `USER_INPUT`）时以当时的 5h 剩余作为本轮基线；回合进行中的遥测**只用于实时展示，不移动回合基线**（若此时出现新重置时间/大幅回升，会记住“本回合跨窗”，不会被后续 `observe()` 擦掉）；结算时 `基线 - 当前剩余` 才是本轮观测消耗。
  - 空闲时检测到 5h 重置时间变化或额度明显回升，只重置基线；回合内跨窗则显示“5h 已重置 · 当前剩余”，不虚构消耗。
  - 差值为 0、过小、缺失基线或无法观测时，记录为 `null / spendKnown:false`，面板显示“未观测”，不再写假的 `0.00%`。
  - 旧记录原样保留（历史 `0.00%` 无法反推）。
- **提示气泡**：每轮完成时更新摘要；`自动关闭 = 0` 时摘要不再被下一秒遥测冲掉，只有用户交互或关闭后才回到常规额度视图。摘要与气泡自动关闭时间一致。

### 2.4 持久化（sidecar JSON 落盘）

运行时数据文件位于 `%USERPROFILE%\.gemini\antigravity\plugin_data\hajimi-widget\`（可用环境变量 `HAJIMI_DATA_DIR` 覆盖，测试用）：

| 文件 | 内容 |
|---|---|
| `storage.json` | `version / rev / updatedAt / settings / records / resources`，字符串内为 JSON |
| `storage.json.bak` | 最近一次成功写入前的上一版有效快照（首次写入后产生） |
| `allowed-origins.json` | 由 `ANTIGRAVITY_LS_ADDRESS` 推导并写入的允许注入 origin 列表，仅含本机回环地址 |

- 渲染器维护 `storageRev`：每次设置变更、导入/删除角色、新增/清空记录都会自增。
- 页面通过 `__hajimi_widget_update__` 在 `rev` 不一致时把快照交给 sidecar；sidecar 校验大小/结构/JSON 合法后写入临时文件，再原子 `rename`；Windows 短暂占用时原地写回退。轮转 `.bak` 前会**先验证当前主文件有效且修订不旧于备份**，因此从 `.bak` 恢复后再次保存不会把损坏主文件写进唯一好备份。
- 启动/重注入时把磁盘快照注入页面，并把设置/记录缓存同步回 `localStorage`（保持 `localStorage`、内存与磁盘一致）；`storage.json` 损坏时在主文件/`.bak` 中选**修订号最高的合法快照**恢复。若刚改完设置就在 800ms 内刷新、渲染器缓存的修订号高于磁盘，则优先保留缓存里的设置/记录，下一次更新把更高修订追平到磁盘。自定义角色/图片不写入 localStorage，绕开约 5MB 容量限制。
- 旧版首次升级时，如磁盘无快照，会从 localStorage 的 `hajimi_floating_state_v2` / `hajimi_turn_records_v1` / `hajimi_custom_res_v1` 迁移并写入磁盘。
- 注意：写入以 sidecar 800ms 轮询为周期，最晚约一个周期后落盘；当前版本按最后写入者胜出处理多窗口并发，不做字段级合并。

### 2.5 输入校验与渲染安全

- 所有来自自定义角色名、语录、用量、额度百分比等展示内容进入 `innerHTML` 前均经 `escHtml`；语录编辑器改为 `textarea.value` 赋值，不再拼进 HTML。
- 自定义图片仅接受 `data:image/(png|jpeg|webp|gif);base64,...`，单张上传 ≤8MB，最多 24 个角色，总量 ≤40MB；新增失败时不会错误切换 `activeRoleId`。
- 设置与记录加载前做类型/范围白名单清洗，损坏的 JSON、异常数值、越界尺寸/音量/吸附值均回退默认值，不再让整个注入因 `JSON.parse` 或 localStorage 异常失败。
- 插件重注入前会执行旧 `__hajimi_teardown__`（如果存在），并清理旧的计时器、键盘/指针/尺寸监听，避免累积泄漏。

---

## 3. 功能清单

### 3.1 气泡与视觉

- 白底深海军蓝描边漫画椭圆气泡，固定 258×158px 大数字淡流光（7.5s 循环，清理了重复的 `@keyframes hj-shimmer` 定义）。
- 气泡的锚点、小圆点、顶部翻转位置会随角色实际渲染宽高调整，120–260px 缩放/自定义长宽比图片都不再重叠或悬空。
- 动画只使用 `translate3d / opacity` 与 `will-change`；点击角色显示额度并重置 4.5s 自动隐藏，点击气泡切换随机语录（不连续重复、可编辑）。

### 3.2 按压与声音

- `pointerdown` 角色压扁并播放按压音；气泡同步下沉 18px 轻压扁；`pointerup` 弹性回弹，短促轻击时等待按压音 `ended` 再衔接松开音。
- 小黄鸭 / 音效1 两套按压音效独立开关/音量/试听；每轮结束音支持默认、Minecraft 经验球、A，独立音量/试听。
- 任务完成音与每轮提示可分别关闭。

### 3.3 拖拽、吸附与位置

- 四边独立吸附距离（0 关闭）；贴左时整体水平镜像，屏幕上半区时气泡/菜单向下展开；避让滚动条可设宽度。
- 缩放或窗口尺寸变化时按实际角色高度重新限制 `right/bottom`，并同步菜单/气泡偏移；`Alt+H` 隐藏/显示。
- 角色、大小、吸附等全部设置持久化到磁盘快照。

### 3.4 主菜单与 5 个二级弹窗

1. **音效与提示设置**：按压音效组/启用/音量/试听；每轮冒泡开关、自动关闭秒数、结束音与音量。
2. **哈基米语录设置**：多行文本域编辑、恢复默认、保存。
3. **吸附与翻转自定义**：四向吸附像素、磁吸/翻转开关、重置右下角。
4. **资源管理**：内置 + 自定义立绘缩略图列表，切换/导入/删除；显示“使用中”。
5. **哈基米记账**：周剩余 / 今日已用 / 5h 剩余概览，近 7 天消耗柱状图，额度预警（带滞回与跨天重置），近 30 条每轮明细与清空。

---

## 4. 与原版 `dsh-whale-widget` 的主要差异

| 维度 | 原版 `dsh-whale-widget` | 当前 `hajimi-widget` |
| :--- | :--- | :--- |
| **宿主与注入方式** | DSH Bundle 插件，宿主直接挂载 | Antigravity Sidecar + 本地 Electron CDP 注入（只选主应用页） |
| **计费与数据源** | DeepSeek 余额 + 真实 usage token + 多厂商 API + Codex 日志 | Antigravity 本地 `GetUserStatus`（5h）+ `agy-max` 采样（周/日，观测口径） |
| **每轮消耗** | 按 `turn/end` 与真实 usage 聚合结算 | 5h 剩余百分比基线差值（观测口径，重置/未知如实标注“未观测”） |
| **气泡排版** | 模块化 6 行×6 列拖拽排版、点击队列、并列加权 | 固定额度模板 + 点击气泡随机语录（本轮未做模块化） |
| **交互提醒** | 每轮消耗 + 提问 + 授权提示 | 每轮消耗 + 周剩余/今日已用预警（带滞回）；**提问/授权提示尚未实现** |
| **持久化** | 宿主服务端配置文件 + `.dshw-*.json`，账本分本归档 | Sidecar `storage.json` + `.bak` 原子镜像，图片只落内存+磁盘 |
| **日志归属** | 宿主 `subagent/start/end` 事件精确标记 | transcript 是否含 `USER_INPUT` 区分主/子会话（已验证样本，无宿主事件可用） |

---

## 5. 测试与验证

```powershell
# 纯逻辑单元测试
node --test tests/quota.test.mjs tests/turn-meter.test.mjs tests/transcripts.test.mjs tests/storage.test.mjs

# 含无头 Edge 的端到端测试（需要本机 Microsoft Edge）
node --test tests/integration.test.mjs

# 一次跑全部（25 项断言）
node --test tests/*.test.mjs
```

当前结果（2026-12-28）：单元测试 **34/34 通过**；端到端 **1/1 通过**（`node --test tests/*.test.mjs` 共 35 项），覆盖：

- 真实 Chromium 环境下的页面注入、版本号与初始额度展示；
- 回合中余额下降不移动基线，结束时准确算出 `-1.00%` 并写入磁盘；
- `自动关闭=0` 时摘要跨遥测周期保持，不再立刻回到周额度概览；
- 角色名与语录中的 `</textarea><img onerror=...>` 载荷不产生节点、不执行脚本；
- 清空 `localStorage`、刷新页面后，从 `storage.json` 恢复宽度设置、语录与自定义角色；
- 回合开始信号（`started`）与完成信号共用一次更新；回合内先遥测到新重置窗口、再结算时仍如实标“已重置”；
- 宿主移除挂件根节点后下次更新自动重建；800ms 内再次改宽度立即刷新时，新修订不会被旧磁盘快照覆盖，下一次同步追平磁盘；
- 8 秒内两轮/两个会话连续完成都产生不同事件键并分别送达；有效缓存不被过期实时响应覆盖；从 `.bak` 恢复后再次写入不毁坏备份；目标 origin allowlist 拒绝其它 localhost 预览端口/伪造标题/`data:`/iframe；
- 写入临时文件已清理，`.bak` 恢复由单元测试覆盖。

此外已在当前运行的 Antigravity 实例上确认：sidecar 重载为新版入口，主页面为 **v1.2.1 / protocol 2**，`__hajimi_widget_update__` 与 `__hajimi_turn_started__` 均为 function，`allowed-origins.json` 已由真实启动环境生成并命中主页面；旧版残留在两个 `data:` 辅助页上的半截 DOM 已清除，新版本不再向这些目标注入。实机联调时发现旧页面会把对象信号误当布尔值，因此补了协议号握手；验证期间生成的 8 条临时记录已清理，原始 11 条历史记录保留。

---

## 6. 已知边界与下一步

以下按价值排序，详细协作请求见 [REVIEW-FOR-ANTIGRAVITY.md](REVIEW-FOR-ANTIGRAVITY.md)：

1. **提问 / 授权等待提示**：尚未实现。需要先确认 Antigravity 在等待用户提问或审批时 transcript / 页面 / 本地 API 的稳定信号，再设计音效与气泡；不要按猜测的字段名直接接入。
2. **多会话并发**：当前任意带 `USER_INPUT` 的主会话完成都会触发提示（事件键去重，不再吞掉 8s 内的第二轮），后台其它会话完成也可能响铃；全局基线/摘要也不按会话隔离。若产品预期是“仅当前打开的会话”，可用页面 URL 中的会话 ID 与 transcript 目录 ID 对齐，但需确认多标签/多窗口语义。
3. **多厂商/多模型 5h 窗口**：`GetUserStatus` 返回多个带 `quotaInfo` 的配置时目前有偏好打分，但没有做“用户当前选中模型”的权威绑定；切换模型后请提供样本回归。
4. **真实 token 成本**：transcript 的 `PLANNER_RESPONSE` 有 `input_tokens / cache_read_tokens / output_tokens` 字段，后续可像原版鲸鱼一样按轮聚合并用模型单价估算，与 5h 百分比并列为第二口径；本轮未贸然定单价。
5. **多窗口合并 / 单写者**：当前最后写入者胜出；若要同时开多个工作窗口，建议把状态写入与广播收敛到 sidecar 单进程，而不是让各渲染器互相覆盖。
6. **等待事件源替代轮询**：800ms 的 `statSync` 扫描目前开销很小；会话数量很大时可换 `fs.watch`，但必须保留事件键去重、回合 `start/done` 语义与主/子会话区分。
7. **产品细节**：菜单显示版本已改为读取 `plugin.json`（单一来源）；后续增加 `icon`、关于/诊断面板、提问/授权音效等时，优先补对应纯函数测试与端到端断言，再改 UI。
