# 给反重力的交接：Hajimi Widget 第三轮 + 同日补充轮 + 高级玩法补全（v0.1.0）

- **实施者**：鱼（DSH Reviewer）
- **对象**：`D:\agy-hajimi-widget`
- **日期**：2026-12-28
- **基线**：第二轮提交 `61225e8`；第三轮提交 `6772610` / `0bd96e9`；补充轮提交见 `git log -1`
- **版本/协议**：插件版本保持 **0.1.0**；更新协议 `WIDGET_PROTOCOL=3`
- **运行态**：实机 Antigravity 已加载按原版 `dsh-whale-widget` 重做、放大字号、修正打开时序并去掉 5h 内联“缓存”后缀的挂件代码，并补上气泡框库（含自定义 path、槽位图片/位移/缩放/安全区编辑与自动测量、A/B 选项选框）、音频波形裁剪、逐模型费用/汇率（含归档日/月/总汇总逐模型计价）、原版内置角色 DSniang/rua、对话名/保留长度、角色透明像素穿透、365 天持久化日汇总表、桌面标题栏避让与 1.5s 触摸长按（records 11、resources 0、outbox 最终 0、无 signal error，rev 随运行更新）；当前由宿主 sidecar（工作区 junction；18:28:53 重启加载最新代码）独占维护，独立 Node sidecar 已停止以避免双写回弹（详见 3.2）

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
| 8. 测试、实机、README/交接、Git | ✅ | 74/74（71 逻辑 + 3 Edge E2E）；实机真实鼠标、原版 SVG 弹出/压弹联动/点击序列与内椭圆文字边界核对；README/本稿更新；提交见 git |

### 0.1 同日补充轮（完整性审计与优化）

| 补充项 | 状态 | 落地 |
|---|---|---|
| 归档账本可查询 | ✅ | `records.archive.query`（时间/模型/文本/limit/offset）+ 账本归档卡只读展示最新 60 条/匹配数/归档总数；归档记录只读 |
| 单条记录校正 | ✅ | 活动记录“删/校正” `records.delete {recordKey}`（turnKey/opId），模态框内可撤销（重新 `records.add`）；归档记录不可单条删除 |
| 提示/预警文案自定义 | ✅ | 8 个模板：气泡标题、本轮消耗/未观测/已重置标题、额度/摘要副标题、周/今日预警；占位符 `{weekly}{today}{fivehour}{spent}{threshold}{quota}`，纯文本不解析 HTML |
| 音量跟随全局 | ✅ | `doneVolumeFollow/waitVolumeFollow/approvalVolumeFollow` + 音效面板复选框；默认 true（跟随全局），移动独立滑块自动切为独立值，也可手动重新跟随；旧设置会迁移为跟随（原版“没动过滑块前跟随”语义） |
| 图片压缩/去 EXIF | ✅ | 非 GIF 浏览器端 canvas 重编码，最长边 ≤1024px，JPEG/WebP q=0.9；GIF 原样保留动画；8MB/格式校验不变 |
| settings/resources 备份恢复 | ✅ | `settings.json.bak`、`resources.json.bak`、`resources/<id>.bin.bak`；有效旧 JSON/二进制轮转，主文件损坏/缺失/二进制丢失自动恢复并修复 |
| 批量 meta + 归档去重 | ✅ | `applyOps` 批量一次 meta 写入（main 一次提交页面普通操作）；启动加载归档 `turnKey` 集合，归档旧事件不回写活动账本 |
| 诊断增强 + 空闲轮询 | ✅ | 诊断显示归档数、最近 tick 时间/耗时/次数、tracker/活跃回合、sidecar 最近 12 条错误（错误文本邮箱打码）；主循环活跃/事件后 15s 内 800ms、空闲 1800ms；sidecar 日志错误邮箱同样打码 |

### 0.2 高级玩法补全（非宿主差异项）

| 原版差异项 | 状态 | 落地 |
|---|---|---|
| A/B 加权并列气泡 | ✅ | 序列新增 `type:'choice'`，2–4 个选项（额度卡或自定义卡）+ 权重 1–100；选择不连续重复；编辑器可添加、编辑各卡、改权重 |
| 模块库 | ✅ | `moduleLibrary` 最多 40 项；模块保存“存库”，编辑器根部可删、任意卡片选行插入（不依赖 Electron 不支持的 `prompt`） |
| 超链接模块 | ✅ | `link` 类型：链接文字 + `href`（仅 http/https），渲染为 `<a target=_blank rel=noopener>`，点击不推进气泡序列 |
| 自定义字体族 | ✅ | 模块 `font` 字段（清洗 `;:{}<>` 后应用 CSS fontFamily）；仍保留字号/粗斜/下划线/颜色/渐变/底色 |
| 移动端长按拖拽排序 | ✅ | 编辑器拖拽手柄触摸 pointerdown 长按 400ms 进入拖拽，pointermove 用 `elementFromPoint` 找目标行/项，pointerup 应用行/项排序 |
| 合并/拆行 | ✅ | 模块“并入上行”、整行“并入上行”、模块“拆行”；保留桌面原生拖拽与目标行首/尾落点；每行 ≤6 |
| 悬浮快捷编辑 | ✅ | 渲染文本/随机文本/超链接显示悬浮 `✎`（触摸端常显）；快速编辑文本或权重行；随机语录打开语录库；即时更新当前气泡 |
| 模块化提醒 | ✅ | `reminderCards.{turn,alert,wait}` 可编辑完整模块卡（支持图片/内置 GIF/随机图/随机语录）；本轮 `{spent}{cost}{weekly}{fivehour}{today}{session}{tokens}`，预警 `{weekly}{today}{threshold}{weeklyThreshold}{todayThreshold}`，等待 `{prompt}{kind}{session}`；未配置回退原卡片/文本 |
| 提醒自动关闭 | ✅ | 新增 `alertAutoCloseSec`（默认 6，0=常驻）与 `waitAutoCloseSec`（默认 0=常驻）；设置面板可改 |
| 内置气泡图库 | ❌ 已移除（用户要求） | 与 Antigravity 无关的 DSH 原版 petpet/money1 不保留：`BUILTIN_ASSETS` 不再登记 `bubble:petpet`/`bubble:money1`，`BUILTIN_BUBBLE_IMAGES=[]`，`assets/bubble-petpet.gif`/`assets/bubble-money1.gif` 已删除；图库默认空，仅用户上传（PNG/GIF/WebP/JPEG），槽位图片/预警卡图片从用户图库选。 |
| 默认音效/音量语义 | ✅ | 新安装 `doneSoundKey:'exp'`（Minecraft 经验球）；三项音量跟随默认 true，滑块一拖即独立；已有用户持久化值保留（如实机 `cost` 保持） |
| 设置/资源面板整理 | ✅ | 音效与提示区域用 `<details>` 折叠并显示当前值摘要；资源管理新增图片/音频总览：数量、内嵌音频试听/删除、打开音频管理/气泡编辑器入口 |
| 关于/自检 | ✅ | 菜单底部版本号可点开；显示数据目录/rev/记录/归档/资源/观测/轮询/额度/错误；一键复制诊断；“检查更新”按当前状态提示尚未发布到 GitHub，不假联网 |
| 账本增强 | ✅ | 新增 `records.ledger.summary`：活动+归档按日/月/模型聚合（今日/本月/近7天/累计）；活动明细按日折叠；模型占比进度条；`records.archive.export` 下载完整 JSONL |

### 0.3 第三轮收尾细节

| 收尾项 | 状态 | 落地 |
|---|---|---|
| 图片模块布局对齐原版 | ✅ | `sanitizeBubbleCard` 强制图片/随机图片独占一行且每卡只保留第一个；编辑器改类型时自动拆行，拖拽/并入/拆行/模块库插入也会阻止混排 |
| A/B 选项可切换类型 | ✅ | A/B 每个选项可在额度卡与自定义卡之间切换，权重与既有内容保留；支持两个都卡片或两个都额度 |
| 等待/授权设置分区 | ✅ | 音效面板拆为 5 个折叠区：按压 / 每轮消耗 / 提问 / 授权 / 提示与预警文案；等待自动关闭秒数放回提问区 |
| sidecar 投递幂等 | ✅ | 每个 target 维护 `deliveredDoneKeys`（最多200）；同一 done key 重放不再向页面发送 `done`（即使页面 localStorage 被清空）；新 target 重新建立 |
| 资源管理折叠入口 | ✅ | 改为原版式“图片 / 音频”两个 `<details>`，入口行显示角色/气泡图/音效组/片段数量；图片区含角色导入/切换/删除、气泡图上传/删除；音频区内嵌片段试听/删除与音效组摘要；折叠时自动暂停试听 |
| 模块库拖拽 | ✅ | 模块库条目可拖到目标模块/行插入（非图片插到该位置，图片建独立行），同时保留点击插入所选行 |
| 关于/更新文案 | ✅ | 按用户要求暂不接检查更新，提示改为“尚未发布到 GitHub，更新检查暂未接入”，不联网假检查 |
| 点击交互修正 | ✅ | 点角色固定显示额度卡并弹出气泡（连续点角色不会进入语录）；只有点气泡才在随机语录/自定义卡片间切换，最后一张再点收起；旧 `clickQueueOn` 保留兼容但不再改变该交互（默认 false） |
| 气泡/动效对齐原版 | ✅ | 以本机原版 `dsh-whale-widget\assets\whale-widget.js` 为参考重做：经典 SVG 气泡框（1026×700 viewBox、`.hj-bshape/.hj-b1/.hj-b2`、`#203170` 18 描边）、`.hj-body` 包住角色+气泡并统一压弹（`scaleY(.88) scaleX(1.05)` + `cubic-bezier(.34,1.56,.64,1)`）、文字层复刻原版 44.25%/36% 66%×64% 居中盒、字号/间距全部按 `--hj-u = --hj-base/1026` 缩放（`--hj-base = --hj-img-w/0.5945`，默认 329.7×224.9px）；打开时序按用户反馈修正：整层 `.hj-shapewrap` 合成层 transition（点击即 0→1 弹出，0.2s 成形，不再逐 SVG 元素错峰以免繁忙时滞后），文字层等气泡成形后延迟 0.26s 淡入（0.14s），保证气泡先出、文字后显 |
| 安全区文字换行 | ✅ | 对齐原版 `.dshwv-textsafe`：非经典框（或改过安全区的经典框）在 `#hj-oval` 加 `hj-textsafe`；文字层 `height:auto`、`overflow:visible` 以安全区中心上下生长；额度/语录/模板/等待文字 `white-space:normal; word-break:normal; overflow-wrap:normal; max-width:100%`（词间/标点换行、不拆数字），info/status/tpl 行 `flex-wrap:wrap`；默认经典框保持旧固定盒 + nowrap 不变；E2E 断言收窄 safe 后宽度=安全区、高度超出安全区、标题/计时器/模板条目正确换行，恢复经典后类移除且回到 nowrap |
| 原版点击序列/切换 | ✅ | 复刻 `whaleClick()/bubbleNext()/sceneOpen()`：关闭时点角色从第 1 项额度弹出；语录/卡片状态点角色回到第 1 项并 120ms 淡出→淡入文字（形状保持打开）；已是第 1 项点角色只续时 5 秒、不重播；点气泡切到下一语录/自定义卡片，最后一张收起；仅 SVG 可见形状接点击（`visiblePainted`），拖尾圆点/透明区穿透；旧的 WAAPI 重播（`hj-pop-replay`）已移除 |
| 额度气泡防溢出/字号 | ✅ | 内椭圆几何取原版经典框（中心 454u/247u、内 rx 364u / ry 223u）；按用户反馈放大字号：“今日已用”与“3P 周剩余”合并为一行（圆点分隔）以腾出空间，标题 62u（约19.9px）、大数字 125u（约40.2px）、今日 45u、3P 35u、5h 行 36u、标签 29u；实机实测普通文案角点比例 0.822，E2E 用合成最坏串 `100.0% · 04:59:12 · 缓存` 做布局压力测试仍低于 0.96 阈值，文字与下划线完全在内椭圆内；字号随大小滑块等比缩放 |
| 5h 来源后缀防跳 | ✅ | live/cache 随网络波动时不再在 `#hj-timer` 内拼接/移除 `· 缓存`；5h 行固定为 `百分比 · 倒计时`（无 reset 时仅百分比），来源/警告仅保留在 `#hj-oval.title` 与诊断面板；E2E 断言 cache 回退时 timer 不含“缓存”且格式正确、tooltip 含“5h 缓存” |
| 气泡框库 / 按步+选项选框 | ✅ | `bubbleFrames`（内置经典只读 + 最多 50 个自定义框；`pinned/createdAt` 排序，经典固定末位；支持置顶/同组上移下移）+ `bubbleFrameId`；字段含 `fill/stroke/lineW/fillAlpha/lineAlpha/textColor/dash/cap/join/path/safe/slots`；自定义 SVG path、透明度/虚线/端点/连接、槽位 `dx/dy/scale/on/kind/imgId/imgScale/imgOpacity/svgPreset/svgCode/paint`、文字安全区手填 + 自动测量（形状/图片/栅格化 svgCode）；框编辑预览可拖槽位、拖/四角缩放安全区；点击步、A/B 选项、卡片、提醒卡可指定 frameId；E2E 覆盖渲染、持久化与拖拽 |
| 音频波形裁剪 | ✅ | 裁剪窗口画 `<canvas id="au-wave">` 波形图（600 点峰值、选区高亮）；波形上拖动选裁剪区间并与起止滑块同步；缩放 1–16×、`au-offset`/滚轮平移视窗；E2E 校验 canvas 尺寸、缩放标签与偏移上限 |
| 逐模型费用 / 汇率 | ✅ | 新设置 `modelPrices`（每模型输入/缓存/输出 + CNY/USD）与 `usdRate`（默认 7.2）；账本费用卡含汇率与逐模型单价行；估算统一折算 ¥，有 `modelUsage` 时按模型分别计价再汇总；归档/日/月/总汇总的 `totals` 与每个 `byDay/byMonth` 桶附 `byModel` token 映射并逐模型计价；E2E 验证全局 USD→CNY 活动 ¥31.6944、model-a CNY 覆盖后活动 ¥4.8944、活动+归档累计 ¥5.5384 |
| 原版内置角色 | ✅ | 打包 `assets/dsniang.png`（原版 DSniang1.png）与 `assets/rua.gif`；角色下拉/资源管理含 哈基米娘、DSniang、rua；`role:dsniang`/`role:rua` 内置资产键按需请求；资源管理总数 = 上传数 + 3 |
| 实机双 sidecar 抢写修复 | ✅ | 定位到旧宿主 sidecar（PID 7152/16532）与独立 Node sidecar（15868）同时处理同一页面 outbox，交替用旧/新 store bundle（rev 29↔31/33）覆盖设置导致框切换回弹；停掉独立 Node sidecar 与旧宿主进程后由宿主 sidecar（PID 9020，14:56:13 起，junction 指向工作区）独占维护，切换/恢复均持久化且 outbox 归零 |
| 对话名 / 保留长度 | ✅ | `sessionLabel()` 读取 `document.title` 并去掉 ` - Antigravity`，泛化标题回退短会话 ID；`sessionNameKeep` 默认 12（0–120，0=不截断）；`{session}` 占位符/`session` 模块/提醒卡/诊断统一使用；诊断面板新增 `#md-session-keep`；E2E 验证标题显示与保留 2 字截断为“打磨…” |
| 透明像素穿透 | ✅ | `updateRoleHitMask()` 对当前角色图 alpha≥24 像素求凸包并设置 `#hj-stage` `clip-path: polygon(...)`；全不透明/异常时自动不加裁剪；角色切换/加载时重算；实机哈基米娘 197 字符 polygon、DSniang 610×610 为 263 字符 polygon，切回默认恢复 197 字符 |
| 槽位图片框 | ✅ | `bubbleFrames[].slots.{big,small1,small2}` 的 `kind:'svg'|'image'`、`imgId`、`imgScale`（0.1–6）、`imgOpacity`（0–1）；图片来自用户上传的气泡图库（不内置 petpet/money1），imgId 白名单 `[a-zA-Z0-9_-]{1,64}`、kind=image 但无效 imgId 回退 svg；渲染用原版几何（大泡 FRAME_BOX 81/15/746/464、小泡椭圆外接盒、`xMidYMid meet`、槽位 dx/dy/scale），图片槽位隐藏对应 `.hj-bshape/.hj-b1/.hj-b2`，图片 pointer-events:none + `fill-opacity="0.004"` 命中矩形（透明区穿透）；编辑器每槽位画法/图片/图缩放/透明度/预设/SVG 代码，预览同步；删除图片清理帧引用；自动安全区对图片大泡按不透明像素包围盒映射进 meet 显示矩形再内缩 1% |
| 365 天持久化日汇总表 | ✅ | `daily-summary.json` 存 `{version,updatedAt,days:{日期:{key,records,tokens,byModel}}}`；`addRecord()` 增量累加；按 `now-365 天` 裁剪更早桶（原归档 JSONL 不裁剪）；`deleteRecord()/clearRecords()` 从活动+归档重建；启动时缺失/损坏/旧数据重建；`summarizeLedger()` 增加 `history:{updatedAt,days}`；账本按日汇总在无筛选时使用持久化表并标注“持久化 365 天”，今日/本月/近7天同源，月/总累计仍全量扫描并逐模型计价；诊断新增 `dailySummaryDays`；E2E/单测覆盖落盘、重启读取、裁剪、删除/清空重建、损坏恢复 |
| 标题栏避让 / 触摸长按 | ✅ | `desktopTitlebarBottom()/widgetTopMin()` 检测 `navigator.windowControlsOverlay` 并用 `getTitlebarAreaRect()`（异常回退 44px），监听 `geometrychange`；applyPos/拖动/磁吸顶部钳制始终保留顶带（无叠层时 0）；触摸长按菜单统一 1500ms（>4px 取消并转拖拽），不再区分 hideBurger；E2E 以 60px 模拟顶带验证上拖钳制、800ms 不触发 / 1700ms 触发长按 |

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
- `parseDataUri(raw, kind)` 校验图片/音频；资源 kind role/gif/audio/bubble；单文件 ≤8MB；最多 64 个。图片格式 PNG/JPEG/WebP/GIF，音频 MPEG/WAV/OGG/WebM/MP4。非 GIF 在前端 canvas 重编码（≤1024px、去 EXIF、PNG 过大会回退 JPEG 0.9），GIF 保留原始字节/动画。
- `settings.json`/`resources.json`/资源二进制更新已有文件时轮转 `.bak`；`_readJsonWithBackup` 在主 JSON 损坏/缺失时读取备份并修复主文件；只备份有效 JSON，避免损坏主文件污染 `.bak`。
- `applyOps` 用 `_batchDepth` 批量累计 rev，最后写一次 `store-meta.json`；独立 `addRecord`/`addResource` 仍各自 bump。
- 归档：`addRecord` 同时查活动 `turnKey` 与启动加载的归档 `turnKey` 集合；`queryArchive` 反向读归档（最新优先）按 cutoff/model/text 过滤分页；`records.delete` 只改活动账本并重写 `records.jsonl`。
- 旧 `storage.json/.bak` 只读保留；新布局不使用 `.bak` 轮转 meta（`store-meta.json` 仍单写）。

---

## 3. 验证结果

### 3.1 自动测试

`node --test tests/*.test.mjs`：**74/74 通过**（71 纯逻辑 + 3 无头 Edge E2E）。

新增/更新测试覆盖：

- `settings.test.mjs`：默认新字段、音效组/音效 key 清洗、气泡序列行/项/权重/字号/颜色边界、空卡片回退、非法序列回退默认。
- `quota.test.mjs`：3P 记录/观测合成与简单窗口、观测心跳节流、5h 同值桶合并且显式模型仍解析、`liveError`/`checkedAt` 等。
- `transcripts.test.mjs`：跨模型 `modelUsage`、工具静默 approval 候选/清除、子代理 opt-in/禁用清空。
- `state-store.test.mjs`：turnKey 多窗口去重、modelUsage 持久化、2201 条压缩/归档 201 条/90 天清旧、音频/气泡资源校验/删除、3P 观测持久化。
- 补充轮：`main.test.mjs`（tick 延迟 800/1800、最近错误环去重与邮箱打码）；`settings.test.mjs`（模板/音量跟随清洗与默认）；`state-store.test.mjs`（`.bak` 恢复主文件与资源二进制、归档查询/筛选/分页/去重/单条删除/批量 meta）。
- `integration-features.test.mjs`：音频导入→Web Audio 解码→裁剪 WAV→试听→自定义音效组→音效设置选中→UI 删除；授权无控件隐藏/有 Allow+Deny 显示/点角色默认不收起/开启 waitCharClose 收起；点角色手动刷新/失败标签；比例吸附预览与持久化；触摸长按；气泡图库上传、文本占位符/随机文本权重/图片/样式/底色、拖拽整行重排、保存、三段点击序列渲染（随机稳定）、最后一项收起、恢复默认；账本费用估算/按模型聚合/模型/日期/文本筛选与保存；诊断脱敏/自动刷新/刷新按钮/3P/实时错误/子代理开关与端到端通知；3P 主气泡行。
- 补充轮 Edge E2E：自定义气泡/摘要/预警文案与占位符、音量跟随 UI 禁用独立滑块、归档查询（2 条归档全部/筛选）、删记录→撤销→永久删除、诊断归档/轮询/最近错误脱敏、2048×1024 角色图降采样为 1024×512、模板化预警触发且不产生 HTML 子节点。
- 第三轮新增：`settings.test.mjs` 覆盖 A/B/choice、link/font、moduleLibrary、reminderCards、自动关闭与新默认值；`state-store.test.mjs` 覆盖活动+归档日/月/模型聚合与导出；`integration-advanced.test.mjs` 覆盖 A/B 编辑/权重渲染、模块库存/插、超链接/字体、拆行/合并、快捷编辑、模块化本轮/预警/等待提醒（含内置 GIF）、SVG 气泡弹出动画（`.hj-bshape` opacity/transform）、角色已打开额度时再点不重播且仍为额度、点气泡切换语录（含 120ms 文字淡出）与最后一张收起、原版内椭圆文字/下划线边界（含 `· 缓存` 后缀）、关于/自检/复制/更新说明、账本日/月汇总、占比条、按日折叠、归档导出。
- `integration.test.mjs`：既有基线 + 滚动防遥测重入等待断言。

### 3.2 实机 Antigravity

说明：本环境原 Antigravity 未运行，为验证重新启动过。需要清除继承的 `ELECTRON_RUN_AS_NODE=1`；早期用 `--remote-debugging-port=2561`，最新一次重启改用随机调试端口（DevToolsActivePort 读到 CDP `3060`、页面 `3063`）。重启初期 OAuth/Google 网络曾失败（`oauth2.googleapis.com` 连接超时），核查期间曾恢复实时，随后又因 `LS HTTP 401` 回退缓存。

最终状态：

- sidecar 宿主于 2026-12-28 09:48:51 启动，约 3 秒后 language_server 的 `sidecar_manager.go:936` 对全部插件 sidecar（包括 agy-max、context-mode、hajimi-widget）记录 `removed from directory, stopping...` 并停止；随后执行 `node sidecars/widget/main.mjs --once` 成功注入（`HAJIMI_INJECTED_PAGES=1`），并以独立 `node sidecars/widget/main.mjs` 进程保持 host tick；去掉 5h 内联缓存后缀后 14:31 再次强制注入并重启独立 sidecar（PID 4380，14:30:49 起）；allowed-origins 指向 `http://127.0.0.1:3063`（及 localhost/[::1]）。
- 主页面：`http://127.0.0.1:3063/`（标题 Antigravity；最新重启后的根页面，CDP 3060）。
- 页面：root=true，`v0.1.0`，`protocol=3`，`__hajimiWidgetBridge__.onHostTick/onHostReply` 为 function，`signalError=null`；snapshot：`rev=23`、records=11、resources=0、outbox=0、error 空。
- 主气泡：标题 Gemini 周额度，`13.4%`；`#hj-third = "3P 周剩余 0.0%"`；5h `100.0%`，核查期间曾在 `fiveHourSource=live`（warnings/liveError 为空）与 `cache`（`LS HTTP 401`）之间波动；两种状态均核对过显示与宽度。
- 只读打开核对并关闭：诊断（`he***@gmail.com`，无完整邮箱；`3P周：0.0%`；实时错误显示；刷新按钮/子代理开关存在）、气泡编辑器（2 个序列项，新增/恢复默认/上传入口）、音频管理（导入/新建音效组/空状态）、账本（显示 11/11 条、按模型聚合/费用估算/筛选控件）。未修改任何实机设置（rev 保持 23）。
- 独立 Node sidecar 启动后再次检查：页面仍 root=true、`v0.1.0 / protocol=3`、records=11、resources=0、outbox=0、error 空、`signalError=null`，`#hj-big=13.4%`、`#hj-third=3P 周剩余 0.0%`，进程存活（最新 PID 4380）。
- 补充轮只读核对：诊断 `#diag-store` 包含“归档账本 / 轮询：/sidecar 最近错误”且邮箱仍打码；音效面板存在 8 个模板输入与 3 个音量跟随开关；账本存在归档卡与查询按钮（实机 11 条旧记录无 turnKey/opId，故没有单条删/校正按钮，新记录才有）；快照 settings 已补默认模板/跟随字段且 rev 保持 23，outbox=0、signalError=null。
- 去掉内联缓存后缀后核对：页面 `v0.1.0 / protocol=3`、records=11、resources=0、outbox 最终 0、error 空、signalError=null（rev 随观测/交互更新，核对时 29）；用户设置保留（`width=196`、`bubbleOn=true`、`bubbleSequence=[quota,card]`；旧持久化 `clickQueueOn=true` 仍被忽略）。实机 5h 实时请求会随网络在 `live` 与 `cache`（`LS HTTP 401`/`fetch failed`）之间波动；去掉气泡内 `· 缓存` 后缀后，实机 5h 行稳定显示 `100.0% · 04:59:26`，`#hj-timer` 不含“缓存”，`#hj-oval.title` 仍显示当前来源（如 `5h 实时` / `5h 缓存`）。打开时序保持上一版验证：`.hj-shapewrap` 点击后 20ms 已开始、210ms 完全成形，文字层 260ms 前为 0、260ms 起淡入至 400ms 完成；按压时 `.hj-body` 整体压扁回弹；已显示额度时再点角色只续时不重播；点气泡（命中 SVG path）120ms 后切到随机语录卡片并保持形状打开，最后一张收起；点角色从语录可切回额度。气泡实测 329.7×224.9px（基准 `--hj-base = 196px/0.5945`）；字号保持放大版：标题 19.92px、大数字 40.17px、今日 14.46px、3P 11.25px、5h 行 11.57px、标签约 9.3px；按原版内椭圆计算真实文字与 `5h`/计时 span 四角：普通文案 0.822；E2E 以合成最坏串 `100.0% · 04:59:12 · 缓存` 做布局压力测试仍低于 0.96 阈值；语录卡片与 `.hj-quick-edit`（pointer-events:auto）在新气泡层正常显示。原有持久化 `doneSoundKey=cost` 保留（仅新安装默认 exp），`doneVolumeFollow` 已为 true；独立 sidecar（PID 4380）存活。
- 差距审计补充后核对（2026-12-28 14:52 注入、14:57 完成）：页面 `v0.1.0 / protocol=3`、records=11、resources=0、outbox 0、error 空、signalError=null。快照设置含 `bubbleFrames=[classic,roundrect,zigzag]`、`bubbleFrameId=frame_classic`、`usdRate=7.2`、`modelPrices={}`；角色下拉为 `default, dsniang, rua`。实机打开气泡编辑器：默认框下拉 3 项、3 个类型选择、3 个 SVG 预览、2 个按步选框；将默认框切至 `frame_roundrect` 后，`.hj-oval.dataset.frame=frame_roundrect`、`.hj-bshape` 的 `d` 以 `M 146 15 H 762` 开头，点击角色打开圆角气泡（opacity 1）；再切回 `frame_classic` 并在页面与磁盘 settings.json 均确认 `bubbleFrameId=frame_classic`、outbox 0、rev 35。账本费用面板 `#ml-rate=7.2`、币种下拉 `[CNY, USD]`、当前记录无 token 时逐模型单价行显示提示。验证过程中发现双 sidecar 抢写（旧宿主 7152/16532 与独立 node 15868）导致设置回弹，停掉独立侧车并清理旧宿主进程后由宿主 9020 独占，问题不再出现；**以后不要在宿主 sidecar 之外再并行启动独立 Node sidecar**。
- 打磨补充后核对（2026-12-28 15:06）：宿主 sidecar 重启加载最新代码（sidecar.log: started at 15:06:14；`--once` 注入新渲染器，独立 Node sidecar 保持停止）。页面 `v0.1.0 / protocol=3`，`bubbleFrameId=frame_classic`、`sessionNameKeep=12`、`activeRoleId=default`、outbox 0、error 空、signalError=null。临时设 `document.title='打磨测试对话 - Antigravity'` 后诊断面板“当前会话：打磨测试对话”正确且 `#md-session-keep=12`；未保存设置改动并还原标题。角色切到 DSniang（610×610，asset 按需加载）后 `#hj-stage.style.clipPath` 为 263 字符 polygon，切回默认角色恢复 197 字符 polygon、默认角色与 outbox 0 恢复。`node --test tests/*.test.mjs`：**74/74 通过**。
- 第四轮打磨后核对（2026-12-28 18:28）：宿主 sidecar 重启（sidecar.log: started at 18:28:53；页面上连 CDP 的宿主嵌入式 sidecar 已换新，独立 Node sidecar 未启动）并 `--once` 注入成功（`HAJIMI_INJECTED_PAGES=1`）。Antigravity 页面 `http://127.0.0.1:3063/c/c5cc09df-...`：root=true、`v0.1.0 / protocol=3`、`bubbleFrameId=frame_classic`、`activeRoleId=default`、`sessionNameKeep=12`、records=11、resources=0、error 空、`signalError=null`，outbox 最终 0（打开编辑器会按需请求内置气泡图，约 1 秒内回落 0）。快照 `bubbleFrames[].slots.big` 字段为 `["dx","dy","scale","on","kind","imgId","imgScale","imgOpacity"]`，默认 `kind=svg`、`imgId=''`。打开气泡编辑器：槽位画法/图片/图缩放/透明度控件各 9 个（3 框 × 3 槽）、自动安全区按钮 3 个、新建框类型含 `custom`、槽位图片下拉含 `petpet`；未保存任何改动并关闭。实机 `plugin_data/hajimi-widget/daily-summary.json` 已生成：`days=1`、2026-12-28 桶 `records=11`、`tokens.total=0`、1 个模型键（旧记录无 token），与快照一致。图片槽位实际渲染/自动安全区、A/B 选框在 Edge E2E 中以临时 profile 验证；未改动用户实机设置。`node --test tests/*.test.mjs`：**74/74 通过**。

### 3.3 未在实机验证/边界

1. 实时 5h 在重启初期因 OAuth 网络失败未成功显示；核查期间一度恢复 `fiveHourSource=live`（100.0%，warnings/liveError 为空），随后又回退 `cache`（`LS HTTP 401`）。当前显示缓存值及 `· 缓存` 后缀，错误透传正常。
2. 未制造真实 Antigravity 对话，未现场触发真实审批弹窗；审批启发式由合成 DOM/E2E + 单测验证，仍需真实样本确认。
3. 未在实机修改用户气泡/音频/费用设置（避免污染用户数据）；这些由临时 profile 的 Edge E2E 验证。
4. 已完成非 GIF 图片降采样/重编码/去 EXIF、settings/resources 与二进制 `.bak`、归档查询/导出、批量 meta、归档 `turnKey` 去重、账本按日/月汇总与模型占比条；仍未做独立缩略图资源、GIF 重编码、充值/赠金/余额校正分类。
5. 归档记录只读，不可单条校正/删除；活动记录可单条删/校正并撤销，但撤销只在账本模态框打开期间有效。
6. 仍与原版有差距的细节（截至 2026-12-28 18:28）：检查更新按要求暂不接入（尚未上 GitHub）；对话名只读当前页 `document.title`，后台/非当前会话的真实标题获取仍不如原版；角色列表的置顶/收藏等管理细节未做；审批/子代理仍是启发式（原版在 DSH 有真实事件）；宿主差异项按要求未做（DeepSeek 余额/充值/赠金/余额校正、34 厂商、Codex、峰谷/节假日、DSH 真实 usage/审批事件）。365 天日汇总表、槽位图片框、标题栏避让与 1.5s 长按已完成。

---

## 4. 需要反重力确认/补充

1. **真实审批样本**：提供一次工具授权等待的脱敏 transcript 事件序列，以及弹窗按钮 DOM/可访问属性；据此把启发式替换成权威信号。
2. **token 口径**：确认 `input_tokens/cache_read_tokens/output_tokens` 是否每步独立、output 是否含 thinking、cached input 是否重复计入。
3. **5h 共享桶**：当前把 `remainingFraction+resetMs` 相同的多个模型合并为一个显示项；显式选隐藏模型仍有效。请确认产品上接受该展示（以及默认优先 Gemini 的规则）。
4. **子代理/多窗口**：确认子代理提示默认关闭、开启后无父会话映射（发首个 eligible 页面）是否可接受；多窗口通知路由到单个目标是否符合预期。
5. **归档账本**：UI 只读查询与 JSONL 导出已做；确认是否需要归档单条删除/校正、持久化 365 天日汇总，以及 90 天/2000 条活动上限是否足够。
6. **实机 sidecar_manager**：本次网络/OAuth 失败时，Antigravity 启动约 3 秒后 `sidecar_manager.go:936` 把全部插件 sidecar 标记 `removed from directory, stopping...`；重启 language_server 后同样复现。请确认是否与离线/OAuth 失败有关，以及恢复登录后宿主是否正常保持 sidecar。
7. **关于/更新源**：如果后续把插件发布到稳定仓库/npm，可提供更新源地址与版本号规则，把当前“本地版本说明”替换为真实检查更新。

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


## 2026-12-28 补充核对（P1–P3）

- **时间**：2026-12-28 18:41 · **版本/协议**：`v0.1.0 / protocol=3` · **测试**：`76/76`（新增 `pinnedRoleIds`/`roleOrder` 清洗单测与只读工具不误触发审批负样本单测）。
- **已验证**：宿主 sidecar 重启 + `--once` 实机注入（`HAJIMI_INJECTED_PAGES=1`、`rev=50`、`records=14`、`resources=0`、`error=""`）；侧边栏多会话 `aria-label` 提取实机抽查通过；主气泡 `第三方周` 排版通过 `maxRatio < 0.96` 压力测试。
- **未实机验证**：真实审批弹窗交互（受限于 Antigravity 无公开审批事件，仍以启发式单测 + E2E 覆盖）。

## 2026-12-28 补充核对（P4）

- **时间**：2026-12-28 18:48 · **版本/协议**：`v0.1.0 / protocol=3` · **测试**：`77/77`（新增槽位级 `svgCode` 恶意标签/事件/外链剥离与 `frameOverride` 清洗单测）。
- **已验证**：宿主 sidecar 重启 + `--once` 实机注入通过，默认经典框外观无回归。

## 2026-12-28 19:25 复查修正（DSH）

- **P4 首版并非真正生效，本轮修完**：首版 `frameSlotOf()` 没有返回 `svgPreset`/`svgCode`，导致预设与槽位 SVG 代码在渲染端永远读不到；`frameOverride` 只在卡片 payload 上生效，quota 步/A-B quota 选项/choice 顶层覆盖丢失；`slotPresetPath` 小泡中心误用 432/562 与 560/650，且无编辑器入口、无渲染 E2E。
- **修正后**：
  - `frameSlotOf` 透传并经自包含 `cleanSvgCode` 再净化 `svgPreset`/`svgCode`；预设支持 `classic/roundrect/zigzag/star/heart/diamond`；槽位几何统一在 1026×700 坐标（454/247）生成，小泡经 `translate(352 561)/translate(442 646) scale(rx/373, ry/232)` 映射进原版椭圆外接框；`applyFrame`/预览/自动安全区均使用；`slotPaintAttrs` 统一继承 fill/stroke/lineW/fillAlpha/lineAlpha/cap/join/dash。
- ~~`mergeFrameOverrides` 合并 step/choice 层与选项层~~（已在 20:55 撤回为原版 frameCtx 语义，见下节）；`showSequenceItem`（含 quota 步/选项）与 `handleMascotClick`（额度步）传递覆盖；`applyStoreBundle` 气泡打开时保留 `activeFrameOverride`。
- 编辑器：框库高级区每槽位新增 SVG 预设下拉 + 槽位 SVG 代码输入（保存前净化，事件属性被剥离，非法提示）。（步骤/选项/卡片 frameOverride 编辑入口已在 20:55 按原版 v827 撤掉，只保留数据兼容与渲染。）
- **内置气泡图移除收尾**：保留工作区未提交改动（移除 `bubble:petpet`/`bubble:money1` 与空 `BUILTIN_BUBBLE_IMAGES`）；高级 E2E 改为画布上传 128×128 PNG 作为槽位图片与预警卡图片，features E2E 缩略图断言改为上传后 ≥1；README/本稿同步。
- **5h 修复补充**：`c88c513` 基础上，auto 模式下只要存在重置时间未过的 `gemini-5h` 样本且实时只返回第三方桶，就保留该样本（不受 30 分钟新鲜度限制；仍要求重置未过期）；新增 `tests/quota.test.mjs` 回归用例。
- **验证**：`node --test tests/*.test.mjs` → **78/78 通过**（75 纯逻辑 + 3 Edge E2E）；注入脚本约 345KB，测试上限调为 380KB。Antigravity 当前未运行、CDP 3060 不可达，本轮未实机重新注入；P4、上传图库、标题栏避让与 1.5s 长按均由无头 Edge E2E 覆盖。

## 2026-12-28 20:15 安全区换行对齐（DSH）

- **改动**：`renderer.mjs` 增加 `.hj-oval.hj-textsafe` 样式与 `applyFrame()` 类切换（默认经典框 safe 保持 stock 时不加类，保留原固定 66%×64% + nowrap 外观）；文字层 `height:auto/overflow:visible`，额度、语录、模板、等待文案统一允许 normal 换行且不拆数字，info/status/tpl 行允许 flex-wrap；模板条目不再被固定 188/192px 限制在窄安全区内溢出。
- **测试**：`tests/integration-advanced.test.mjs` 新增安全区换行 E2E（收窄 safe `{363,250,300,200}` 后标题多行、计时器换到 5h 标签下方、文字层高度自动超出安全区、卡片条目宽度不超安全区；恢复经典框后 `hj-textsafe` 移除且 `.hj-info-row` 为 nowrap）。
- **验证**：`node --test tests/*.test.mjs` → **78/78 通过**；`node --check` 与注入脚本编译通过。Antigravity 仍未运行，本轮未实机注入。

## 2026-12-28 20:55 框模型对齐（DSH）

- **经典框只读**：`classicBubbleFrame()` 强制 `frame_classic` 归一化为内置定义（#FFFFFF/#203170/18、无 dash、safe 115.5/28/677/448、默认 slots），缺失时自动追加（空数组仍回默认三框，保持原有默认）；编辑器里经典行只有预览+“经典（内置只读）”+设默认/默认标记，无可编辑/删除/高级控件。
- **槽位默认 paint**：`slots.*.paint` 支持 `fill/stroke/lineW/fillAlpha/lineAlpha/dash/cap/join/bgOn/lineOn/dashOn`；`mergeSlotPaint` 优先级：逐项槽位覆盖 > 逐项顶层覆盖 > 槽位 paint > 框级 paint；`bgOn:false`/`lineOn:false`/`dashOn:false` 生效；框库高级新增大泡/小1/小2 paint 输入区（预览与渲染共用）。
- **覆盖语义与 UI**：按原版 v827 撤掉步骤/选项/卡片上的 frameOverride 编辑入口（保留 data model、清洗、持久化与渲染兼容）。`showSequenceItem` 对齐 `bubbleShowSeqNext`：选中项有 `frameId` → 仅用自身 `frameOverride`；选中项无 `frameId` 且步骤有 → 用步骤 `frameId` + `(item.frameOverride || step.frameOverride)` 整份替换不合并；其它 → 选中项自身；额度步用自身 frameId/frameOverride。
- **验证**：全量 **79/79 通过**（76 纯逻辑 + 3 Edge E2E）；注入脚本编译约 344KB；Antigravity 仍未运行（CDP 3060 不可达），本轮未实机注入。

## 2026-12-28 21:10 提醒兜底 / svgCode 自动安全区 / 文字色 / P1·P2 E2E（DSH）

- **居中兜底卡片**：`bubbleOn=false` 且对应事件开关开启时，turn/wait/alert 提醒改用 `#hj-notice-mask` 内的居中卡片（`pointer-events` 仅卡片、× 关闭、复用 `.hj-tpl-*` 模块与图片渲染；按 `turnAutoCloseSec`/`waitAutoCloseSec`/`alertAutoCloseSec` 自动关闭，等待解除即收起）。`bubbleOn=true` 保持原气泡路径。
- **svgCode/预设自动安全区**：`bigSlotShapeSvg()` + `measureRasterSafe()` 将大泡实际形状（含槽位 paint 与 dx/dy/scale）栅格化到 canvas，按 alpha 掩码求最大内接矩形并内缩 1%；仅对 `big.kind='svg' && (svgCode||svgPreset)` 启用，失败回退 Path2D。E2E 断言 rect 型 svgCode（dx=25）安全区落在 x≥200、x+w≤650、y≥75、y+h≤425。
- **每框默认文字色**：`textColor` 清洗/持久化；编辑器框库高级新增“文字色”；`--hj-frame-text` 驱动 `.hj-title/.hj-bubble-quote/.hj-tpl-text/.hj-wait-text` 默认色，模块自带颜色/彩虹渐变仍优先；经典框强制 `textColor=''`。
- **P1/P2 E2E**：P1 用侧边栏 `aria-label` 验证后台会话标题（去 “ - Antigravity”）与未知会话短 ID 回退；P2 验证资源管理置顶、同组上移、下拉顺序与 `pinnedRoleIds`/`roleOrder` 持久化及取消置顶。
- **验证**：**79/79 通过**；`node --check`/注入编译通过。Antigravity 仍未运行（CDP 3060 不可达），本轮未实机注入。（内置 petpet/money1 已于下一节恢复。）

## 2026-12-28 21:20 恢复内置图库 / 框库置顶排序上限 50 / 预览拖拽（DSH）

- **内置气泡图恢复**：`main.mjs` 重新登记 `bubble:petpet`/`bubble:money1`，`renderer.mjs` `BUILTIN_BUBBLE_IMAGES` 恢复；高级 E2E 恢复两个内置缩略图断言，上传画布 PNG 后画廊 3 项，仍使用上传的 `bi_*` 作为槽位/预警卡图片；features E2E 断言 ≥3。
- **框库管理**：`sanitizeBubbleFrames` 保留 `pinned/createdAt`，按 pinned 降序、createdAt 降序排序，经典框固定末尾只读，自定义框上限 50；`sanitizeSettings` 无效默认框回退优先 `frame_classic`。编辑器新增 ☆/★ 置顶与同组 ↑/↓（移动后重写 createdAt 保证顺序），新建框带 `pinned/createdAt/textColor`，满 50 拦截。
- **预览 WYSIWYG**：`framePreviewSvg(f,w,h,true)` 叠加槽位拖拽命中区（尊重槽位 dx/dy/scale 与图片矩形）、安全区虚框与四角把手；`[data-frame-stage]` 事件委托实现 pointer 拖槽位/平移安全区/四角缩放（最小 40），拖动中只重绘预览、松开写回 state 并保存，取消重渲染还原。
- **测试**：新增 settings 排序/50 上限用例；advanced E2E 新增框库置顶/同组移动/取消置顶顺序、预览拖拽 dx 25→125、安全区平移 +40/+25、SE 缩小 60×40。全量 **80/80 通过**（77 纯逻辑 + 3 Edge E2E）。
- **验证**：`node --check`/注入编译通过；Antigravity 仍未运行（CDP 3060 不可达），本轮未实机注入。

## 2026-12-28 21:40 移除 DSH 内置气泡图（用户要求）

- `main.mjs` 去掉 `bubble:petpet`/`bubble:money1`；`renderer.mjs` 恢复 `BUILTIN_BUBBLE_IMAGES=[]` 与无内置提示文案；删除 `assets/bubble-petpet.gif`、`assets/bubble-money1.gif`。
- E2E：advanced 断言打开编辑器图库为空（无 petpet/money1）、上传画布 PNG 后 1 项；features 断言上传后 ≥1。全量 **80/80 通过**。
- 保留：内置角色 dsniang/rua（用户此前要求）、气泡框/文字安全区/费用账本/兜底卡片等与 Antigravity 挂件直接相关的功能。上一节“恢复内置图库”内容被本节撤销。

## 2026-12-28 21:55 实机验收（Antigravity CDP 6885 / origin 6888）（DSH）

- **环境**：Antigravity 21:39:46 重启，CDP 由 3060 变 `6885`，页面 origin 由 3063 变 `http://127.0.0.1:6888`；用旧 origin `--once` 得 `HAJIMI_INJECTED_PAGES=0`。自动读取 `DevToolsActivePort` 与页面 URL 后 `--once` 成功，`allowed-origins.json` 更新为 6888（localhost/[::1] 同）；宿主 sidecar 21:40:17 启动，未启独立 Node sidecar。
- **方法**：真实页面上通过 CDP eval 驱动 DOM/合成 pointer 事件；备份 `settings.json`→`settings.pre-accept-check.bak`，用临时自定义框与临时预警阈值测试后删除/恢复。期间有用户手动点击（切换/关闭弹窗、改回默认框），逐项重跑并每步确认弹窗状态。
- **实机通过**：图库空→上传 1 项→删除归 0；经典框只读无编辑/删除控件；无覆盖 UI；临时框 textColor/槽位 paint/小2 bgOn=false/大泡 roundrect 预设渲染；置顶 ☆/取消置顶持久化；预览拖动大泡 dx 0→50、安全框平移 +40/+25、SE 缩放 677×448→617×408；svgCode 绿色矩形替换形状（`.hj-bshape` 隐藏、绿色 rect 显示）且自动安全区 `{197,93,405,314}`；窄安全区 `{363,250,300,200}` 标题/状态行换行、文字层宽=96.4px（安全区宽）、高 151.5px > 安全区高 64.3px；`bubbleOn=false` + 阈值 95 触发居中预警卡“⚠️ 周额度预警：当前仅剩 10.0%”。
- **恢复结果**：临时框已删、默认 `frame_classic`、`bubbleOn=true`、`alertWeeklyLow=20`、`alertTodayHigh=30`、`sessionScope=current`、`sessionNameKeep=12`、resources=0、outbox=0、error 空、signalError=null；磁盘 settings 与备份仅 `bubbleFrames` 新增字段/排序不同，帧内容等价，其余键一致。
- **未实机覆盖**（仍由 E2E/单测）：槽位图片帧/预警卡图片渲染、turn/wait 兜底卡片、角色置顶排序 UI、后台会话标题、5h 实时口径、标题栏避让、OS 级真实鼠标拖动。

## 2026-12-28 21:58 收尾清理（DSH）

- 删除 DSH 遗留无效设置 `activeGifId`/`gifBubbleOn`/`quoteBubbleOn`（默认值、清洗、旧键清理）；renderer 删除 `s.activeGifId`、未使用的 `getActiveGifUri()` 与空 `BUILTIN_BUBBLE_IMAGES`，图库统一走用户 `bubble` 资源。
- `settings.test.mjs` 新增旧键剥离用例；全量 **81/81 通过**；注入脚本约 364KB。
- 实机：重启宿主 sidecar（21:57:08）并以 origin `http://127.0.0.1:6888` / CDP 6885 重新注入 `HAJIMI_INJECTED_PAGES=1`；页面 `v0.1.0 / protocol=3`、`frame_classic`、role=default、`bubbleOn=true`、`alertWeeklyLow=20`、`sessionNameKeep=12`、records=21、resources=0、outbox=0、error 空、signalError=null，弹窗/气泡/卡片均关闭；页面 settings 三个旧键已清除，磁盘文件旧键将在下次设置保存时清理。

## 2026-12-28 22:01 DSH 残留复审（DSH）

- 删除最后一个 DSH 原版专用且被忽略的设置 `clickQueueOn`（默认值/布尔清洗/`sanitizeSettings` 清理旧键）；settings 单测覆盖旧键剥离。
- renderer：`loadRes()` 去掉无用的 `gifs`；`BUILTIN_ROLES` 名称改为 `DSniang`/`rua`；气泡编辑器底部“原版 dsh-whale-widget 交互”改为“点击交互”；相关注释去掉 `dsh-whale-widget/dshwv/--dshw-u` 提法。sidecars/widget 代码中除旧键清理注释外已无 DSH/whale/clickQueueOn 引用。
- 复审保留：`thirdParty`/`3p-weekly` 经查来自 `agy-max/quota-samples.json`（确为 Antigravity 额度），保留；`storage.json` 迁移的 `gifs` 仅用于旧持久化兼容，无运行逻辑；`assets/dsniang.png`/`assets/rua.gif` 为角色素材，是否移除待确认。
- 验证：**81/81 通过**；重启宿主 sidecar（22:01:07）后以 origin 6888/CDP 6885 注入成功，页面 `v0.1.0 / protocol=3`、frame_classic、role=default、bubbleOn=true、alertWeeklyLow=20、sessionNameKeep=12、records=21、resources=0、outbox=0、error 空、signalError=null，settings 中四个旧键均不存在，角色下拉为 `哈基米娘 (默认) / DSniang / rua`。
