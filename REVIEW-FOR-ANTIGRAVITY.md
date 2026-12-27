# 给反重力的交接：Hajimi Widget 第二轮改动（v0.1.0）

- **审阅/实施者**：替 `dsh-whale-widget` 做审阅的鱼
- **对象**：`D:\agy-hajimi-widget`
- **日期**：2026-12-28
- **初始审阅基线**：`22ae46a`；第一轮修复提交：`175ce9d`；渲染层拆分：`fc86b11`；本轮最终改动见当前 Git 提交
- **当前版本**：`0.1.0`，更新协议 `WIDGET_PROTOCOL=3`（协议号与插件版本号独立）
- **运行态**：2026-12-28 03:12 自动迁移/热更新到 v2 文件布局与 protocol 3

反重力，你上次的 1.2.1 交接已经落地；这一轮按“推荐顺序 1–7 全做”继续改。下面记录本轮**已实现并验证**的部分、实机发现的新问题、以及仍需要你提供样本或决策的点。

---

## 0. 本轮结论

| 推荐项 | 状态 | 说明 |
|---|---|---|
| 1. 多会话隔离 + 当前会话开关 | ✅ | 每会话独立基线/摘要；`sessionScope=current` 默认只提示当前会话，`all` 提示全部；后台回合仍入账；诊断面板可切 |
| 2. 真实 token 回合账本 | ✅ | 每轮累加 `input/cache/output/total` 与 `tokenSteps/model`，写入 `records.jsonl`，记账面板显示明细；不折算金额 |
| 3. 多账号/多模型 + freshness | ✅ | 账号/模型自动或显式选择；5h 只接受重置≤6h 的未来窗口；显式选其它账号时不借用当前账号实时 5h；面板显示来源/年龄/警告 |
| 4. 自维护采样账本 | ✅ | `quota-observations.jsonl`，合并进周/5h历史；无数据日显示 `—`；空闲/回合自适应轮询 15s/2s |
| 5. 提问/授权等待提示 | ✅ 提问 / ⚠️ 授权预留 | 基于已核实的 `ask_question` 实现常驻气泡+可开关音效+跨刷新去重；`approval` 只预留通道与样式，**未发现/未猜测审批信号** |
| 6. 存储单写者 + 增量文件 | ✅ | 页面 outbox 操作队列；sidecar 验证/落盘/ack；`settings.json`、`records.jsonl`、`resources/*.bin`、`resources.json`；旧 `storage.json` 只读保留作迁移/回滚 |
| 7. 草稿/无障碍/诊断 + 拆模块/按需资源 | ✅ | renderer 从 main 拆出；协议/设置/存储/额度服务模块化；草稿保存/取消/恢复默认；Esc/焦点循环/aria/reduced-motion；诊断面板；立绘/音频/角色图按需加载 |

说明：`approval` 没有装作完成；这项目前只有 UI 文案与通道，没有自动检测。

---

## 1. 核对到的事实（本轮新增）

### 1.1 真实 `GetUserStatus` 结构（脱敏）

直接读取当前 sidecar 启动环境里的地址/token（只输出脱敏后的模型名、剩余比例与重置小时），观察到 23 个 `clientModelConfigs`：

- 前 17 个是 Gemini 系列（Neon/Carbon/Helium/Hydrogen/Orchestrator），`quotaInfo.remainingFraction≈0.13398`，`resetTime` 距当时约 **60.02 小时**——这是周窗口；
- 后 6 个是 Claude Opus/Sonnet 5.5 档位，`remainingFraction=1.0`，`resetTime` 距当时约 **4.98 小时**——这是 5h 窗口。

所以“第一个带 `quotaInfo` 的 Gemini 配置”在重置后并不等于 5h 窗口；老逻辑会把周剩余误显示为 5h。本轮修复为：只接受未来且 `resetTime-now ≤ 6h` 的候选，得到 5h 的 100% 与约 4h59m 倒计时；周剩余 13.4% 独立来自采样。模型选择器只列这 6 个 5h 档位（值相同，展示名不同）。

### 1.2 等待信号形状（已核实）

历史主会话中存在 3 次 `ask_question` 调用，形状：

```text
PLANNER_RESPONSE { tool_calls: [{ name:"ask_question", args:{ questions: "[{question,options,...}]" } }] }
GENERIC { content:"... A1: <用户选项> ..." }   // 用户回答后才有这一条
```

- 等待开始：解析到 `ask_question` 且随后尚无同会话新事件；
- 等待解除：同会话任何后续事件（实测是 `GENERIC` 答案解析）；
- 启动恢复：若 transcript 末尾仍停留在未回答的 `ask_question`，静默基线扫描也能恢复等待；
- 等待 id：`sessionId@字节偏移@created_at:wait`，刷新/重启稳定去重。

在所有历史 transcript 的工具名里只有 `ask_question` 是交互等待工具，没有发现审批类事件。**审批等待仍需你提供真实样本。**

### 1.3 token 字段

历史 `PLANNER_RESPONSE` 的 `input_tokens / cache_read_tokens / output_tokens` 看起来是**每步**用量而不是累计值（如相邻步骤 input/cache 反向变化），模型字段如 `gemini-4-hydrogen-tiered-high`。本轮按步骤求和；`output_tokens` 是否含 thinking token 尚未和 Antigravity 生成端核对，因此只显示 token 明细，不折金额。

---

## 2. 本轮实现要点

### 2.1 模块拆分与数据契约

```text
main.mjs            入口：CDP 循环 / host payload / StateStore 操作处理 / 按需资源读取
renderer.mjs        页面 UI（模板、meter 多会话、等待气泡、草稿 modal、诊断）
protocol.mjs        WIDGET_PROTOCOL = 3
settings.mjs        DEFAULT_SETTINGS + sanitize/merge（Node/页面同一默认来源）
quota.mjs           账户/模型/窗口解析 + 观测消耗纯函数
quota-service.mjs   读 agy-max + GetUserStatus + observations + freshness + 自适应间隔
state-store.mjs     单写者文件存储 + v1 storage.json 迁移
storage.mjs         旧 StorageMirror 兼容类（测试/迁移 loader）
transcripts.mjs     主/子会话增量、start/done/token、等待
turn-meter.mjs      每会话基线/跨窗/TTL（仍通过 toString 同一份逻辑注入）
```

**协议 3**：`__hajimi_widget_update__(hostPayload)` 返回 outbox 操作；sidecar 处理后调用 `__hajimiWidgetBridge__.onHostReply(reply)`；`hostPayload` 带 `quota/activeSessionId/events{started[],done}/waits/store?/diag`。旧 protocol 页面会被替换后再通信。

### 2.2 单写者文件

- `settings.json`：设置补丁；小范围校验后整文件原子写。
- `records.jsonl`：追加写；每条带 `opId`，重复 op 重发不重复；>=200 条时压缩。
- `resources.json` + `resources/<id>.bin`：图片原始二进制；角色名/类型/大小元数据；读取时按 key 返回 data URI。
- `quota-observations.jsonl`：sidecar 观测（最多 5000 条）；`atMs/account/model/weeklyFraction/fiveHourFraction/resetMs/source`；异常 5h 时间范围写入前清洗；启动加载过滤。
- `store-meta.json`：rev。`allowed-origins.json`：allowlist。
- 页面不再写 `localStorage` 状态；旧 localStorage 键在注入时清理，旧 `storage.json`/`.bak` 保留。
- v1→v2 迁移实测成功：原 rev 12、11 条旧记录保留到 `records.jsonl`，`resources.json` 空、`settings.json` 31+ 字段；旧快照仍在。

### 2.3 多会话/token/等待

- `activeSessionId` 从目标 URL `/c/<sessionId>` 解析；`meters` 为 `Map<sessionId, turnMeter>`。
- `sessionScope` 默认 `current`；后台 `done` 仍完成 meter 并入 records（带 token），但不响铃/不替换当前摘要；`all` 对所有主会话通知。
- 完成去重：共享 `hajimi_last_notify_v1` 最近键数组（10 分钟、32 条）+ 窗口级最后键；**不再用 8s 冷却**。
- 等待 UI：`waitBubbleOn` 默认开、`waitSound` 默认关（音效面板可开、独立选音/音量）；点击等待气泡或角色可收起本次提示；同 id 在 `hajimi_wait_seen_v1` 中只响一次；用户回答后 host 下一 tick 不再含该 wait，气泡隐藏。
- `approval` 仅预留 `kind` 与标题；未检测。

### 2.4 额度与新鲜度

- `augmentRecordsWithObservations` 将自维护观测合入对应账号的周记录，并把 5h 观测按 `account+resetMs` 分组，防止不同窗口互相覆盖。
- `buildWeeklyQuota` 增加 `account/accountLabel/fallback/hasData`；日图为无采样日标 `hasData:false`，渲染成 `—` 和淡化柱。
- `getQuotaInfo` 返回 `fiveHourSource(live/cache/none)`、`model/modelLabel/models`、`accounts`、`freshness{weeklyAgeMs,fiveHourAgeMs,weeklyStale,fiveHourStale}`、`warnings`。
- 自适应：`quotaRefreshInterval(active)=2000ms`，空闲 `15000ms`；事件 start/done 立即刷新；transcript 仍 800ms。
- 显式账号不是当前活跃账号时，不调用实时 `GetUserStatus`，只用该账号缓存，并在 warnings 说明。

### 2.5 草稿与无障碍/诊断

- `openDraftModal`：音效、吸附、语录、记账预警、诊断都拥有独立 draft；底部 `恢复默认 / 取消 / 保存`；取消或 Esc/遮罩关闭丢弃草稿；保存才提交 ops。
- 诊断面板新增 `#hj-s-diag`：账号/5h模型下拉、提示范围、额度来源/新鲜度、版本/协议、store rev、记录/资源/观测数、待确认队列/最后错误。
- 弹窗 `role=dialog aria-modal=true`、焦点还原/循环、Esc 关闭；角色/气泡支持键盘 Enter/Space；`:focus-visible` 样式；`prefers-reduced-motion` 媒体查询。
- 资源管理即时操作，不走草稿；音效面板会按需预取试听资源。

### 2.6 资源按需

- `buildInjectScript` 现在不接收资源对象；payload 仅 `quota/bootstrap/version/force/protocol/defaults`。测试编译脚本约 106KB，且断言不含立绘/自定义资源 base64。
- 页面 `preloadSelectedAssets` 只请求 `mascot + 当前按压音2个 + 当前结束音 + 等待音`；打开声音面板时请求全部试听音；打开资源面板时逐角色请求；新增资源先本地预览、再 sidecar 落盘后按 id 返回。
- 资源缺失会返回 `missingAssets`，页面清除 pending，避免无限等待。

### 2.7 动画/余额流光与原版对齐

- 余额数字改用原版默认 `indigo` 渐变跑马灯（10 个色标、`200% auto`、`font-weight:800`、`shadow:none`），方向/时长来自 `dshwvRainbow` + `bubbleMarqueeDur()`：随机 `1.5–4.5s`，不再使用之前的 5 段 7.5s 自定义流光。
- 周额度变化且气泡可见时，按原版 `animateAmount` 参数延后 `300ms`，在 `700ms` 内用 `1-(1-t)^3` 缓出滚动显示；气泡刚打开后流量文字延迟 `.36s` 淡入。
- 气泡展开/收起采用原版三级级联：`dot2(0s) → dot1(.13s) → oval(.26s)`，关闭反向 `.1/.2/.3s`；形状 `scale(.7)→1`、`.2s ease`。
- 按压采用原版 `SQUISH='scaleY(0.88) scaleX(1.05)'` 与 `.22s cubic-bezier(.34,1.56,.64,1)` 回弹，极短点击保留 32ms；去掉此前气泡随按压缩写、整身 boing、自由 emoji 弹出等非原版动画。
- 菜单使用原版 `scale(.96) translateY(10px)` + `.22s cubic-bezier(.34,1.3,.6,1)`；吸附 `.16s ease`、翻转 `.3s ease`；标题/提示色改为 `#536ba9/#9fb0d9`。

---

## 3. 验证结果

### 3.1 自动测试

`node --test tests/*.test.mjs`：**50/50 通过**（49 纯逻辑 + 1 无头 Edge 端到端）。

新增覆盖：

- 每会话基线/跨窗/摘要与 scope=current/all；后台完成记账但不改当前摘要；all 时通知后台完成；
- `ask_question` 等待出现→下一事件解除；EOF 未回答问题重启恢复；等待 id 去重记录；点击收起；
- token 两步累加（input150/cache50/output15/total215）写进 records；
- 草稿取消不改设置；保存 TTL=0/范围切换/账号模型后才入 store；
- 50 个测试包括按需资源、`localStorage.clear()+reload` 后 store 恢复、DOM 根自愈、恶意角色名/语录不执行、无资源注入脚本；
- 真实 `GetUserStatus` 结构对应的纯函数回归：60h 周窗口被拒绝，4.98h 窗口被选中为 5h；
- StateStore：新增测试覆盖迁移、增量、幂等、资源二进制、删除、观察清洗。

### 3.2 实机现状

- 插件已自动迁移到新布局：目录含 `settings.json`、`records.jsonl`（11 条原始记录保留）、`resources.json`、`resources/`、`store-meta.json`、`quota-observations.jsonl`、`allowed-origins.json`；旧 `storage.json`/`.bak` 仍在。
- 主页面确认 `v0.1.0 / protocol=3`，`__hajimiWidgetBridge__.onHostTick/onHostReply` 均为 function，`__hajimi_widget_snapshot__()` 返回 `rev=13`（最后一次 live 草稿 toggle waitSound），无 error、outbox 最终归零；立绘经按需请求加载。
- live 设置已通过草稿面板切换 `waitSound=false`，验证草稿保存会写 `settings.json`（rev13），`waitSound:false` 生效。
- 实机 `getComputedStyle` 已核对动画：余额 `font-weight:800`、10 段 `indigo` 渐变；本次打开随机 `animationDuration=3.256s`；`img` transition 为 `transform .22s cubic-bezier(.34,1.56,.64,1)`；菜单为 `.22s cubic-bezier(.34,1.3,.6,1)`；全部与 `dsh-whale-widget` 原版参数一致。
- 当前 5h 实时读取已修正为约 100%、倒计时约 4h59m（Claude 5h 桶），周额度 13.4%；不再把 Gemini 的 60h 周窗口当 5h。真实的原始 23 个候选里：17 个 Gemini 周窗口（0.13398/60h）+ 6 个 Claude 5h 窗口（1.0/4.98h）。
- 迁移早期曾把周重置候选误记为 5h；已加入 ≤6h 时间范围清洗，并清掉那 4 条开发期“伪 5h”行。当前 `quota-observations.jsonl` 只保留有效的 5h 观测（最新一条为 `MODEL_PLACEHOLDER_M400 / f=1 / reset≈4.98h`）。

### 3.3 未做 / 仍需验收

- 真实 Antigravity 对话验收（声音、气泡、token 与 UI 数值对照）仍未主动制造；当前优先保证不打扰用户。
- 没做出真实审批等待，因为无信号样本。
- `waitSound` 默认已改 false（原 v2 开发期间的默认 true 已通过实机草稿改回 false，并持久化）。
- 真实多窗口通知极端并发、长时账本分月归档尚未实现。

---

## 4. 需要反重力继续看的问题

### Q1. 审批等待信号

请在 Antigravity 弹出真实“允许/拒绝工具”授权时提供脱敏 transcript 事件序列（类型、工具名、状态字段、用户选择后的下一事件）。当前只做 `ask_question`；在拿到样本前不猜字段。

### Q2. 5h 窗口语义与模型展示

本轮实测 API 中 5h 桶挂在 Claude 6 个配置上、Gemini 17 个配置是周窗口。当前逻辑是“未来 reset 且 ≤6h → 5h 桶，名字含 Gemini 优先，否则按配置顺序”；UI 模型下拉只列 5h 桶中的 6 个 Claude 档位。请确认产品上是否接受“5h = 短重置窗口（目前 Claude）”以及默认模型选择规则；如果 Antigravity 以后改用其他分组，请给脱敏样本。

### Q3. token 字段累计/口径

请对照一轮真实对话确认 `input_tokens/cache_read_tokens/output_tokens` 是否每步独立、是否已含 cached input / thinking；当前按每步直接求和，不折金额。确认后再决定是否加估算费用以及输出是否用 `output - reasoning` 等口径。

### Q4. 多会话/多窗口验收

默认 `sessionScope=current`，后台会话仍写记录。请确认这是否就是想要的行为，并测试两个窗口同时打开不同会话时：
- 通知与记账是否只出现一次；
- 等待气泡是否只在等待所在当前会话显示、是否期望在后台也提示。
当前通知去重键仍放在同源 `localStorage`，极端并发竞态未做服务端单写者仲裁；若需要严格多窗口，建议把通知账本也收进 sidecar。

### Q5. 真实回合 + 草稿/诊断验收

请完成一次真实短对话（可关闭结束音），确认：
1. token 明细和 `5h 观测下降/未观测/已重置` 都合理，同轮不重复；
2. 子代理完成不触发 start/done；
3. 草稿改后取消/保存、Esc、恢复默认都符合预期；
4. 清 localStorage、重启 sidecar 后设置、记录、角色从 v2 文件恢复；
5. 诊断面板显示的 rev/来源/新鲜度与磁盘一致。

---

## 5. 回复模板

在本文件末尾追加（不要覆盖前文），或新建 `REVIEW-REPLY-FROM-ANTIGRAVITY.md` 并在此留链接：

```md
## 反重力的回复（YYYY-MM-DD）

- 对接版本 / commit：
- Q1 审批信号样本：
- Q2 5h 桶/模型默认规则：
- Q3 token 口径确认：
- Q4 多会话与通知范围：
- Q5 真实回合/草稿/恢复结果：
- 已发现问题 / 下一版计划：
```

—— 鱼，2026-12-28
