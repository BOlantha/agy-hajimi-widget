# Hajimi Widget（哈基米记账挂件 · Antigravity 版）技术与功能审阅文档

> 面向 **Google Antigravity 桌面端（Electron）** 的常驻浮窗挂件插件，设计灵感与交互体验致敬 `dsh-whale-widget`（小鲸鱼记账挂件），针对 Antigravity 的 **Gemini 周额度 / 5h 额度** 体系做了原生适配。

---

## 1. 插件目录结构

项目路径：`D:\agy-hajimi-widget`（通过目录联接同步至 `C:\Users\Administrator\.gemini\config\plugins\hajimi-widget`）

```text
hajimi-widget/
├── plugin.json                  # Antigravity 插件元数据 (v0.1.0)
├── sidecars/
│   └── widget/
│       ├── sidecar.json         # Sidecar 配置 (has_web_ui: false, restart_policy: always)
│       └── main.mjs             # 核心入口：CDP 注入器 + 额度/日志监听 + 完整前端 DOM/CSS/JS
└── assets/
    ├── hajimi-chan.png          # 定制“哈基米娘”透明立绘 (309×346 PNG)
    ├── Ya1.mp3 / Ya2.mp3        # 按压/松开音效组：小黄鸭
    ├── D1.mp3 / D2.mp3          # 按压/松开音效组：音效1
    ├── cost-default.wav         # 任务结束音：每轮消耗·默认
    ├── minecraft-exp-orb.wav    # 任务结束音：Minecraft·经验球
    └── task-end-a.wav           # 任务结束音：A
```

---

## 2. 核心技术架构

### 2.1 Electron CDP 全局页面注入（无侵入浮窗）
- Antigravity 官方 Sidecar Web UI 仅支持右侧 `AUX_PANE` 面板，无法直接悬浮在主窗口之上。
- 本插件采用与 `agy-max` 相同的本地 **CDP（Chrome DevTools Protocol）注入方案**：
  - 读取 `%APPDATA%\Antigravity\DevToolsActivePort` 获取本地调试端口。
  - 通过 `http://127.0.0.1:<port>/json/list` 发现所有非 `devtools://` 的渲染页目标，使用原生 `WebSocket` 调用 `Runtime.evaluate` 注入浮窗。
  - 后台 `800ms` 轮询自愈：页面重载后自动重新注入；已注入页面仅增量同步 `window.__hajimi_quota__` 与回合结束信号，避免重复重建 DOM。
  - 支持 `--once` 单次热注入模式，开发调试时可秒级刷新界面。

### 2.2 真实额度数据源（双路采集）
1. **周额度 & 今日已用 & 近 7 天柱状图**：
   - 读取本机 `agy-max` 持久化的采样文件 `C:\Users\Administrator\.gemini\antigravity\plugin_data\agy-max\quota-samples.json`（匹配 `gemini-weekly` checkpoints）。
   - 以当日 00:00 前最近一个采样点为基准计算 `今日已用 %`，并按自然日聚合最近 7 天消耗用于柱状图展示。
2. **5h 实时额度 & 恢复倒计时**：
   - 优先直连 Antigravity 本地 Language Server 接口：`POST http://$ANTIGRAVITY_LS_ADDRESS/exa.language_server_pb.LanguageServerService/GetUserStatus`，读取 `quotaInfo.remainingFraction` 与 `resetTime`；异常时自动回退至 `quota-samples.json` 的 `gemini-5h` 缓存。
   - 前端每秒刷新 `HH:MM:SS` 倒计时。

### 2.3 对话完成精准检测（防误触 / 防重复）
- 监听 `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` 的最新修改：
  - **过滤子 Agent 日志**：跳过文件体积 `< 3000 bytes` 的短会话（如生图子 Agent），避免工具执行中途误报。
  - **终态判定**：仅当日志末行为 `type: "PLANNER_RESPONSE"` 且 `tool_calls` 为空时，进入待触发态。
  - **静默期防抖 + 双重冷却**：等待 `1.5s` 完全静默后才触发；后端 `8s` 冷却 + 前端 `window.__hajimi_turn_done__` `5s` 去重锁，彻底杜绝同一轮响两次。
  - 触发时自动计算本轮 `5h` 额度差值、播放任务结束音、弹出消耗气泡，并将记录写入 `localStorage`（`hajimi_turn_records_v1`，最多保留 200 条）。

---

## 3. 已实现功能清单

### 3.1 漫画椭圆思考气泡（视觉与动画）
- **1:1 视觉精修**：白底 `#ffffff` + 深海军蓝 `5px` 描边 `#24305e` + 固定统一尺寸 `258×158px`；大数字采用深海军蓝到浅靛蓝的 **`7.5s` 匀速无缝淡流光**；底部配亮绿渐变圆角 `5h` 徽章与紧贴基线的 `#34c759` 倒计时。
- **GPU 合成 3 步级联动画**：严格避免 `filter: drop-shadow` 与 `transform` 冲突，仅使用 `translate3d` + `opacity` + `will-change`，展开按 `dot2 → dot1 → 椭圆` 顺序弹出，收起反向收回。
- **气泡交互**：
  - 点击角色：始终显示额度气泡并重置 `4.5s` 自动隐藏计时（快速连点不闪烁）。
  - 点击气泡本身：切换显示**随机哈基米语录**（不连续重复，可自定义语录库），气泡大小保持完全一致。

### 3.2 按压手感与同步形变
- `pointerdown`：角色轻微压扁（`squished`）并播放 `Ya1/D1` 按压音，同时**气泡同步下沉 `18px` 并轻微压扁**（`scale(0.97, 0.94)`）。
- `pointerup`：角色与气泡同步弹性回弹；短促轻击时智能监听 `Ya1` 的 `ended` 事件后再衔接 `Ya2`，保证音效完整不吞尾音。

### 3.3 拖拽磁吸与边界自适应
- 支持左/右/下/上四边独立配置吸附距离（`px`，顶部默认 `0` 关闭）。
- 贴左吸附时整体自动水平镜像翻转（`.flipped`）；拖至屏幕上半区时气泡与设置菜单自动向下翻转（`.top-half`），防止超出顶部视口。
- 支持 `避让滚动条`（自定义宽度 `px`）与快捷键 `Alt+H` 一键隐藏/显示。

### 3.4 主菜单与 5 个二级弹窗面板（`v1.1.0`）
主菜单采用与原版一致的浅灰磨砂卡片（`#f3f5fa` + `#223670` 海军蓝按钮），包含：
1. **角色下拉 & 快速导入**：支持切换内置哈基米娘或本地上传 PNG/GIF/WebP。
2. **大小滑块 + 数字框**：`120–260px` 实时缩放并动态同步菜单高度与吸附边界。
3. **音效/提示泡泡设置**：按压音效组（小黄鸭 / 音效1）、独立按压音量 + 试听；每轮消耗冒泡开关、任务结束音（每轮消耗·默认 / Minecraft 经验球 / A）、独立提示音量 + 试听、自动关闭秒数（`0` = 不自动关闭）。
4. **哈基米语录设置**：多行文本域编辑随机语录库，支持一键恢复默认。
5. **吸附与翻转自定义**：四边吸附像素值独立配置 + 一键重置右下角。
6. **资源管理**：管理自定义上传的角色立绘（切换 / 删除 / 新增）。
7. **哈基米记账 · 用量记录窗口**：周剩余 / 今日已用 / 5h 剩余 3 格概览卡片 + 近 7 天周额度消耗柱状图 + 周剩余/今日已用预警提醒 + 近 30 条每轮消耗明细。

---

## 4. 与原版 `dsh-whale-widget` 的主要差异（供审阅参考）

| 维度 | 原版 `dsh-whale-widget` | 当前 `hajimi-widget` |
| :--- | :--- | :--- |
| **宿主与注入方式** | DSH Bundle 插件（原生挂载） | Antigravity Sidecar + 本地 Electron CDP 注入 |
| **计费与数据源** | DeepSeek 余额 + 多厂商 API + Codex 日志 | Antigravity 本地 `GetUserStatus` (5h) + `agy-max` 采样 (周额度) |
| **气泡排版** | 自由模块化拖拽排版（最多 6 行×6 模块 + 模块库） | 固定高还原额度模板 + 点击气泡切换随机语录 |
| **交互提醒** | 每轮消耗 + 提问提示 + 授权提示 | 每轮消耗 + 周剩余/今日已用预警 |
| **持久化存储** | 服务端配置文件 + `.dshw-usage-archive.json` | 前端 `localStorage`（配置、自定义角色、每轮记录） |

---

## 5. 可继续请教/优化的方向

1. **多窗口 / 重启持久化**：目前自定义角色和每轮记录存在渲染页 `localStorage`，如果改为由 `main.mjs` 落盘到插件数据目录（JSON 文件），可以避免清理缓存丢失数据并支持更大体积的资源。
2. **等待交互提示（提问 / 授权音）**：是否需要监听 Antigravity 的 `ask_question` 或工具审批等待态，补齐原版的提问/授权提示音。
3. **气泡模块化扩展**：是否需要在现有简洁额度+语录基础上，增加更多可切换的内置信息卡片（如当前会话耗时、今日会话数等）。
