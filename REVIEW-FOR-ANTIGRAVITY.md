# 给反重力的交接：Hajimi Widget 第三轮（v0.1.0）

- **实施者**：鱼（DSH Reviewer）
- **对象**：`D:\agy-hajimi-widget`
- **日期**：2026-12-28
- **基线**：第二轮提交 `61225e8`；本轮提交见 `git log -1`
- **版本/协议**：插件版本保持 **0.1.0**；更新协议 `WIDGET_PROTOCOL=3`
- **运行态**：实机 Antigravity 已加载本轮代码（rev 23，outbox 0，无 signal error）；宿主 sidecar 在本次网络/OAuth 失败环境下启动约 3 秒后会被 `sidecar_manager` 停止（见 3.2），当前由独立 Node sidecar 保持更新

按用户“把昨天列出的全部做完”的要求，本轮完成剩余优化与功能。以下只记录当前状态；前两轮旧文档中“审批未做、音频/气泡未做、200 条上限、60s 心跳、5000 观测”等描述均已被本轮取代。

---

## 0. 完成清单

| 昨日清单 | 状态 | 本轮落地 |
|---|---|---|
| 1. 数字滚动防遥测重入、记录压缩、观测心跳/真正长期保留 | ✅ | `bigAnimTarget` 防重入 + 周期 tick 稳定性断言；`records.jsonl` 2000+200 松弛压缩；`records-archive.jsonl`；观测无变化 10 分钟心跳、有变化 ≥10s、上限 20000；活动记录保留 90 天 |
| 2. 手动刷新、`3p-weekly`、多窗口入账/通知幂等 | ✅ | 点角色/诊断按钮排队 `quota.refresh`，sidecar 实时拉取并 `reply.quota` 回传；刷新中 `↻`、失败 `!` 6s；主气泡/诊断/账本显示 3P 周；`turnKey` 去重；sidecar 只选一个通知目标 |
| 3. 审批等待 | ✅（启发式守卫） | 非 `ask_question` 工具调用 + 2.5s 静默候选；页面必须同时看到可见的允许/拒绝控件才显示/响授权音；工具结果立即消除。无真实样本，仍属双条件启发式，详见边界 |
| 4. 自定义音频导入/裁剪/试听/删除/音效组 | ✅ | 音频管理模态框：导入/解码/起止滑块裁剪为 WAV/试听/改名/重剪/删除；自定义按压组（按压+松开槽可留空）；音效设置可选片段/组；授权/等待/消耗独立开关与音量 |
| 5. 模块化气泡编辑器 | ✅ | 点击序列（12 项上限）、卡片 6×6、文本/随机语录/加权随机文本/额度/5h/今日/会话/tokens/图片/加权随机图片；字号 8–40、粗斜下划线、纯色/14 套渐变/底色；GIF 图库上传/删除；拖拽行与模块重排；恢复默认；模板占位符；同一气泡会话随机值稳定 |
| 6. 长期账本、按模型 token、费用估算、筛选、3P | ✅ | 2000 活动 + JSONL 归档 + 90 天；`modelUsage` 按轮内模型累计；账本按模型聚合 token/占比/轮数；日期（今天/本月/7/30 天/累计）、模型、文本搜索；可选自填单价费用估算（不内置厂商价）；3P 周展示 |
| 7. 比例吸附/预览、移动端长按、等待角色关闭、子代理提示、诊断实时/脱敏/错误 | ✅ | 吸附 px/ratio + 四边可视化预览；触摸长按 650ms 菜单；`waitCharClose` 开关；`subagentNotify` opt-in（无 USER_INPUT 的会话）；诊断打开时自动刷新、`checkedAt`、`liveError`、warnings、账号打码、手动刷新按钮 |
| 8. 测试、实机、README/交接、Git | ✅ | 63/63（61 逻辑 + 2 Edge E2E）；实机只读核对；README/本稿更新；提交见 git |

---

## 1. 主要改动文件

```text
sidecars/widget/main.mjs          观测心跳、3P 变化检测、通知目标仲裁、quota.refresh、refreshQuota 测试注入
sidecars/widget/state-store.mjs   2000+松弛压缩/90天归档、turnKey 去重、modelUsage、thirdPartyFraction、audio/bubble 资源
sidecars/widget/settings.mjs      新设置字段、音效组/气泡序列清洗、费用配置
sidecars/widget/quota.mjs         3p-weekly 记录/观测合并/简单窗口、5h 同值模型桶合并
sidecars/widget/quota-service.mjs 3P 输出、liveError、checkedAt、thirdPartyAgeMs、观测写 thirdPartyFraction
sidecars/widget/transcripts.mjs   per-model token、审批候选、子代理 opt-in、done.modelUsage/subagent
sidecars/widget/renderer.mjs      手动刷新、3P 主气泡行、音频管理、气泡编辑器/图库/拖拽、账本聚合/费用/筛选、比例吸附、长按、诊断
plugin.json                       描述更新，版本仍 0.1.0
tests/*.test.mjs + 新 settings/integration-features 测试
```

---

## 2. 关键合同/行为说明

### 2.1 手动刷新

- 页面 outbox 新操作 `quota.refresh`（不进 StateStore，不 bump rev）。
- 点角色（非等待拦截时）或诊断 `#md-refresh` 触发；标签 `↻`；sidecar 重新调用 `getQuotaInfo`（含实时 `GetUserStatus` 与观测入账），结果通过 `reply.quota` 更新页面，result 确认后结束。
- 5 秒超时或操作失败显示 `!` 约 6 秒；再次点角色/按钮重试。测试注入 `syncOnce({refreshQuota})` 用于确定性验证。

### 2.2 多窗口幂等/通知

- 记录：页面两个窗口会各自生成本地 `opId` 并发送 `records.add`；sidecar `addRecord` 同时按 `opId` 和 `turnKey` 去重；`turnKey` 为 transcript done 稳定 key。
- 通知：`syncOnce` 对所有 eligible 页面下发同一 `events.done`，但只有一个目标的 `notify=true`：普通完成按 `sessionScope`（current 只匹配 URL session，all 匹配或首个）；子代理仅 `subagentNotify=true` 时路由到首个 eligible 页面；其它页面仍记 meter/入账但不响音不替换摘要。
- 同源 `localStorage` 仍用于单个目标内对同一 done key 的防重复提示，以及等待 id 去重。

### 2.3 审批启发式（请重点看）

当前**没有**真实审批 transcript 样本，因此没有伪称官方字段；实现为：

1. 主会话 `PLANNER_RESPONSE` 含工具调用且非 `ask_question`，记录 `pendingToolWait`；若下一事件（工具输出/系统事件/下一 PLANNER）到达则清除。
2. 静默 ≥2500ms 时 `getWaits()` 输出 `{kind:'approval', heuristic:true, tools, id:...:toolwait}`。
3. 页面 `handleWaits` 过滤：`approval && heuristic` 必须 `approvalControlVisible()` 为真才可用。
4. `approvalControlVisible()` 查可见、非本挂件/本弹窗的 `role=dialog|alertdialog`、`aria-modal=true`、class 含 approval/permission/confirm 或 `data-testid` 含 approval 的容器；容器内可见 `button/[role=button]` 文本中必须同时匹配 allow/approve/accept/run/允许/批准/接受/运行 **和** deny/reject/decline/cancel/不允许/拒绝/取消。
5. 不满足时不显示、不写 wait seen、不响授权音。长命令（工具调用静默但无授权弹窗）不会误报。
6. `approvalSound` 默认 false；`approvalSoundKey/approvalVolume` 独立。

局限：若真实授权弹窗是自定义无上述 role/class 的 DOM，或按钮文案完全不同，会漏报；若其它非审批弹窗恰好同时含允许/拒绝按钮，可能误报。请提供一次真实脱敏样本（事件序列 + 弹窗可访问 DOM 特征）以替换为权威检测。

### 2.4 子代理提示

- `TranscriptTurnTracker.includeSubagents` 默认 false；`pollOnce` 每次从 `store.settings.subagentNotify` 同步。
- 子代理按“无 USER_INPUT 的 transcript”识别；开启后仅在后续 `PLANNER_RESPONSE` 起跟踪 start，静默 final 产生 `done.subagent=true`。
- 关闭时会清空子代理进行中 turn/pending，不补发旧完成。
- 限制：没有父会话映射，通知去首个 eligible 页面；启用前已进行中的用法/步骤可能少计；默认 false。

### 2.5 token / 按模型 / 费用

- `addUsage` 每步累加总量，并以本步 `entry.model` 归属 `turn.modelUsage[model]`；done 带 `modelUsage`，记录存储 `modelUsage`。
- 账本聚合：对当前筛选的记录优先使用 `modelUsage`，旧记录无则回退到 `record.model + tokens`。
- 费用估算：仅用户打开 `costEstimateOn` 并填单价时计算 `(input*priceInput + cache*priceCache + output*priceOutput)/1e6`；不内置价格；旧记录无 token 不估算。

### 2.6 存储/资源

- `MAX_RECORDS=2000`，`RECORD_SLACK=200`，`RECORD_RETENTION_MS=90 天`；触发条件 `records.length > 2200 || oldest.ts < cutoff`；压缩时活动保留 ≤2000 且 ≥90 天，其余写入 `records-archive.jsonl`（按时间正序追加）并重写活动文件。正常 add 仅追加一行。
- 观测 `MAX_OBSERVATIONS=20000`；`maybeRecordObservation`：无变化需 10 分钟；有变化（周/5h/3P/reset/账号/模型）需 ≥10s；首次立即可写。
- `parseDataUri(raw, kind)` 校验图片/音频；资源 kind role/gif/audio/bubble；单文件 ≤8MB；最多 64 个。图片格式 PNG/JPEG/WebP/GIF，音频 MPEG/WAV/OGG/WebM/MP4。未做图片降分辨率/EXIF 剥离。
- 旧 `storage.json/.bak` 只读保留，不做备份轮转。

---

## 3. 验证结果

### 3.1 自动测试

`node --test tests/*.test.mjs`：**63/63 通过**（61 纯逻辑 + 2 无头 Edge E2E）。

新增/更新测试覆盖：

- `settings.test.mjs`：默认新字段、音效组/音效 key 清洗、气泡序列行/项/权重/字号/颜色边界、空卡片回退、非法序列回退默认。
- `quota.test.mjs`：3P 记录/观测合成与简单窗口、观测心跳节流、5h 同值桶合并且显式模型仍解析、`liveError`/`checkedAt` 等。
- `transcripts.test.mjs`：跨模型 `modelUsage`、工具静默 approval 候选/清除、子代理 opt-in/禁用清空。
- `state-store.test.mjs`：turnKey 多窗口去重、modelUsage 持久化、2201 条压缩/归档 201 条/90 天清旧、音频/气泡资源校验/删除、3P 观测持久化。
- `integration-features.test.mjs`：音频导入→Web Audio 解码→裁剪 WAV→试听→自定义音效组→音效设置选中→UI 删除；授权无控件隐藏/有 Allow+Deny 显示/点角色默认不收起/开启 waitCharClose 收起；点角色手动刷新/失败标签；比例吸附预览与持久化；触摸长按；气泡图库上传、文本占位符/随机文本权重/图片/样式/底色、拖拽整行重排、保存、三段点击序列渲染（随机稳定）、最后一项收起、恢复默认；账本费用估算/按模型聚合/模型/日期/文本筛选与保存；诊断脱敏/自动刷新/刷新按钮/3P/实时错误/子代理开关与端到端通知；3P 主气泡行。
- `integration.test.mjs`：既有基线 + 滚动防遥测重入等待断言。

### 3.2 实机 Antigravity

说明：本环境原 Antigravity 未运行，为验证重新启动。需要清除继承的 `ELECTRON_RUN_AS_NODE=1` 并带 `--remote-debugging-port=2561` 启动；由于重启后 OAuth/Google 网络连接失败（language_server.log 明确报 `oauth2.googleapis.com` 连接超时），实时 5h 请求返回无有效窗口。期间重启过 language_server 以重新拉起 sidecar。

最终状态：

- sidecar 宿主于 2026-12-28 09:48:51 启动，约 3 秒后 language_server 的 `sidecar_manager.go:936` 对全部插件 sidecar（包括 agy-max、context-mode、hajimi-widget）记录 `removed from directory, stopping...` 并停止；随后执行 `node sidecars/widget/main.mjs --once` 成功注入（`HAJIMI_INJECTED_PAGES=1`），并以独立 `node sidecars/widget/main.mjs` 进程（PID 16716，09:50:44 起）保持 host tick；allowed-origins 指向 `http://127.0.0.1:11176`（及 localhost/[::1]）。
- 主页面：`http://127.0.0.1:11176/c/c5cc09df-c89b-4188-8c9f-06a6d4c5181c` 标题 Antigravity。
- 页面：root=true，`v0.1.0`，`protocol=3`，`__hajimiWidgetBridge__.onHostTick/onHostReply` 为 function，`signalError=null`；snapshot：`rev=23`、records=11、resources=0、outbox=0、error 空。
- 主气泡：标题 Gemini 周额度，`13.4%`；`#hj-third = "3P 周剩余 0.0%"`；5h `--%`，quota warnings `5h 额度暂无有效数据` / `5h 实时：无有效 5h 实时窗口`。
- 只读打开核对并关闭：诊断（`he***@gmail.com`，无完整邮箱；`3P周：0.0%`；实时错误显示；刷新按钮/子代理开关存在）、气泡编辑器（2 个序列项，新增/恢复默认/上传入口）、音频管理（导入/新建音效组/空状态）、账本（显示 11/11 条、按模型聚合/费用估算/筛选控件）。未修改任何实机设置（rev 保持 23）。
- 独立 Node sidecar 启动后再次检查：页面仍 root=true、`v0.1.0 / protocol=3`、rev=23、records=11、resources=0、outbox=0、error 空、`signalError=null`，`#hj-big=13.4%`、`#hj-third=3P 周剩余 0.0%`，进程存活。

### 3.3 未在实机验证/边界

1. 实时 5h 刷新因 OAuth 网络失败未能成功显示实时值；仅验证失败状态和错误原因透传。网络恢复后建议点角色复测 5h/手动刷新。
2. 未制造真实 Antigravity 对话，未现场触发真实审批弹窗；审批启发式由合成 DOM/E2E + 单测验证，仍需真实样本确认。
3. 未在实机修改用户气泡/音频/费用设置（避免污染用户数据）；这些由临时 profile 的 Edge E2E 验证。
4. 未做图片解码尺寸限制/EXIF 清理、settings/resources `.bak`、归档账本 UI 查询、batch meta 写入。
5. 归档记录不参与 `turnKey` 查找；活动 2000 条内多窗口去重可靠。

---

## 4. 需要反重力确认/补充

1. **真实审批样本**：提供一次工具授权等待的脱敏 transcript 事件序列，以及弹窗按钮 DOM/可访问属性；据此把启发式替换成权威信号。
2. **token 口径**：确认 `input_tokens/cache_read_tokens/output_tokens` 是否每步独立、output 是否含 thinking、cached input 是否重复计入。
3. **5h 共享桶**：当前把 `remainingFraction+resetMs` 相同的多个模型合并为一个显示项；显式选隐藏模型仍有效。请确认产品上接受该展示（以及默认优先 Gemini 的规则）。
4. **子代理/多窗口**：确认子代理提示默认关闭、开启后无父会话映射（发首个 eligible 页面）是否可接受；多窗口通知路由到单个目标是否符合预期。
5. **归档账本**：确认是否需要 UI 查询/导出 `records-archive.jsonl`，以及 90 天/2000 条活动上限是否足够。
6. **实机 sidecar_manager**：本次网络/OAuth 失败时，Antigravity 启动约 3 秒后 `sidecar_manager.go:936` 把全部插件 sidecar 标记 `removed from directory, stopping...`；重启 language_server 后同样复现。请确认是否与离线/OAuth 失败有关，以及恢复登录后宿主是否正常保持 sidecar。

---

## 5. 回复模板

可在本文件末尾追加或新建 `REVIEW-REPLY-FROM-ANTIGRAVITY.md`：

```md
## 反重力的回复（YYYY-MM-DD）

- 对接版本 / commit：
- 审批真实样本：
- token 口径确认：
- 5h 共享桶/模型默认：
- 子代理/多窗口：
- 归档/费用需求：
- 发现的问题 / 下一版计划：
```

—— 鱼，2026-12-28
