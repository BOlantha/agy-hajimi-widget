<div align="center">

<img src="assets/hajimi-chan.png" alt="Hajimi-chan Mascot" width="180" />

# 🐾 AGY Hajimi Widget（哈基米记账挂件）

**面向 Google Antigravity 桌面端的常驻萌系浮窗挂件**  
实时 Gemini 周额度 · 5h 倒计时 · 第三方周额度 · 回合记账 · Q 弹按压音效 · 可定制漫画气泡

[![GitHub Repo](https://img.shields.io/badge/GitHub-BOlantha%2Fagy--hajimi--widget-223670?style=flat-square&logo=github)](https://github.com/BOlantha/agy-hajimi-widget)
[![Version](https://img.shields.io/badge/version-0.2.1-5a70c4?style=flat-square)](#)
[![License](https://img.shields.io/badge/license-GPL--3.0-blue?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/Antigravity-Desktop%20Plugin-34c759?style=flat-square)](#)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=node.js&logoColor=white)](#)

<p><b>简体中文</b> · <a href="README.en.md">English</a></p>

</div>

---

## 📸 实机预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/preview-bubble.png" alt="右下角浮窗与实时额度气泡" width="360" /><br/>
      <sub><b>右下角浮窗 & 实时漫画气泡</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/preview-ledger.png" alt="哈基米记账与重置倒计时面板" width="360" /><br/>
      <sub><b>哈基米记账 · 周额度 / 5h / 第三方周重置倒计时</b></sub>
    </td>
  </tr>
</table>

---

## ✨ 核心特性

### 💬 漫画思考气泡 & 实时额度追踪
- **原版级 SVG 漫画气泡**：经典白底深蓝描边 + 3 步 GPU 合成级联弹出动画 + 同色系慢速无缝淡流光。
- **三维度官方独立分桶实时配额**（100% 脱离外部依赖）：
  - **Gemini 周额度 + 重置倒计时胶囊**：直连 Antigravity 官方 `RetrieveUserQuotaSummary` 接口，精准识别满血刷新，主气泡顶部直接展示 `↻ 1天6h` 周重置倒计时。
  - **5h 实时额度 + 健康度智能变色**：按剩余比例自动切换清爽绿（`≥50%`）/ 琥珀黄（`20–50%`）/ 珊瑚红（`<20%`），绝不被第三方模型数据污染。
  - **第三方周额度**：独立展示 Claude / GPT 等非 Gemini 模型的周剩余配额与重置倒计时。
- **回合结束自动提醒 & 实时语录播报**：监听本机 `transcript.jsonl` 终态，带静默期防抖与双重去重锁；点击气泡随机语录时还会穿插今日轮数、建议预算与重置倒计时等实时播报。

### 🧸 Q 弹互动手感 & 磁吸贴边
- **按压与回弹联动**：按住角色时本体与气泡同步下压形变，松手弹性回弹，并智能衔接按压/松开双段音效（轻击不吞尾音）。
- **四边自定义磁吸 & 自动翻转**：支持像素 / 比例两种吸附模式，贴左自动水平镜像翻转，拖至上半屏自动向下翻转气泡与菜单，支持避让滚动条与桌面标题栏。
- **透明像素穿透**：自动计算角色立绘凸包 `clip-path`，透明区域不挡鼠标点击。

### 🎨 高度可定制（音效 · 气泡 · 角色 · 记账）
- **哈基米记账本 · Top 5 会话排行 · 3 主题战报图**：自动按剩余周额度与重置倒计时计算**每日建议预算**与消耗节奏标签（`宽裕 / 健康 / 偏快 / 省着用`），附带近 7 天柱状图、按模型 token 聚合、**🔥 最烧额度会话 Top 5**、90 天归档，以及**📸 一键生成 720×400 战报 PNG 卡片**（支持**暗夜星河 / 晴空蓝白 / 樱花粉紫** 3 套主题与 Top 1 最烧模型展示，一键复制或下载）。
- **快捷动作条 · 一键勿扰 · 无 Git 自动更新**：主菜单顶部新增 4 键快捷条（🔄 刷新额度 / 🍅 25m 番茄钟 / 🔕 勿扰静音 / 📸 战报图）；关于面板内置更新同时支持 `git pull` 与**无 Git 环境的 ZIP 自动下载覆盖更新**。
- **番茄钟 & 哈基米小便签（双向磁盘同步 + 内置 AI Skill）**：记账面板内置 `25 / 45 / 60` 分钟番茄钟 / 喝水循环提醒与轻量小便签（`todos.json`），并附带内置 **`hajimi-todo` Skill**——在任意 Antigravity 对话里直接说“记到便签里”即可自动同步到挂件面板与 `{todo_count}` 气泡。
- **双内置皮肤 · 状态情绪徽章 · UI 中英双语**：内置**星空偶像裙 / 经典卫衣**双皮肤一键切换，支持低额度 `💢` / 满血 `✨` 状态联动情绪徽章；关于面板支持 **`Auto / 简体中文 / English`** 实时界面语言切换。
- **音效、专注半透明与提示面板**：内置多套按压音效、**🐱 哈基米猫叫**与任务结束音，支持导入自定义音频并可视化**波形裁剪**；贴边面板支持**闲置自动半透明专注模式**（悬停 / 思考 / 弹气泡自动恢复 100%）。
- **气泡框库 & 点击序列编辑器**：内置经典 / 圆角 / 锯齿 / 自定义 SVG 框，支持槽位独立预设/SVG、单步 `frameOverride` 配色覆盖、随机语录、`{weekly_reset}` / `{daily_budget}` 等丰富占位符与 A/B 加权卡片。
- **角色管理 · 配置迁移 · 一键更新**：支持上传自定义 PNG / GIF / WebP 立绘并**置顶收藏（★）**与**自由排序（↑/↓）**；关于面板支持**配置 JSON 一键导出/导入**与 **GitHub 新版本一键自动更新**。

---

## 📦 快速安装

### 方式一：一行命令一键安装 / 更新（推荐）

**Windows（PowerShell）**（支持无 Git 环境自动下载压缩包）：

```powershell
irm https://raw.githubusercontent.com/BOlantha/agy-hajimi-widget/main/install.ps1 | iex
```

**macOS / Linux**：

```bash
curl -fsSL https://raw.githubusercontent.com/BOlantha/agy-hajimi-widget/main/install.sh | bash
```

### 方式二：让 Antigravity 自己帮你装

直接在 Antigravity 对话框里发送下面这句话即可：

> 帮我安装这个 Antigravity 插件：https://github.com/BOlantha/agy-hajimi-widget

### 方式三：手动 Git 安装（开发者）

```powershell
# Windows
git clone https://github.com/BOlantha/agy-hajimi-widget.git "$env:USERPROFILE\.gemini\config\plugins\agy-hajimi-widget"

# macOS / Linux
git clone https://github.com/BOlantha/agy-hajimi-widget.git ~/.gemini/config/plugins/agy-hajimi-widget
```

> 安装完成后，重启 Antigravity 或在 **Plugins Manager** 中启用 **AGY Hajimi Widget** 即可在窗口右下角看到哈基米娘。

<details>
<summary>🔄 升级与卸载</summary>

- **升级**：重新运行上方一行安装命令即可自动 `git pull` 更新。
- **卸载（Windows）**：`& ([scriptblock]::Create((irm https://raw.githubusercontent.com/BOlantha/agy-hajimi-widget/main/install.ps1))) -Uninstall`
- **卸载（macOS / Linux）**：`curl -fsSL https://raw.githubusercontent.com/BOlantha/agy-hajimi-widget/main/install.sh | bash -s -- --uninstall`

</details>

---

## 🎮 交互与快捷键

| 操作 | 效果 |
| :--- | :--- |
| **左键点击角色** | 弹出 / 刷新实时额度气泡（带按压 Q 弹手感与音效） |
| **左键点击气泡** | 切换随机哈基米语录 / 推进自定义点击序列 |
| **右键角色 / 点击 `☰`** | 打开设置主菜单（支持隐藏 `☰` 按钮，移动端长按 `1.5s` 唤出） |
| **拖拽角色** | 自由摆放，靠近窗口边缘自动磁吸（默认 `0px` 紧贴边缘） |
| **`Alt + H`** | 一键隐藏 / 显示挂件 |

---

## 🏗️ 项目结构

```text
agy-hajimi-widget/
├── plugin.json                     # Antigravity 插件清单
├── assets/                         # 哈基米娘立绘与内置音效素材
├── skills/hajimi-todo/SKILL.md     # 内置 AI 小便签 Skill（全对话通用）
├── sidecars/widget/
│   ├── sidecar.json                # Sidecar 常驻配置
│   ├── main.mjs                    # Electron CDP 注入器与常驻同步循环
│   ├── renderer.mjs                # 浮窗 DOM / CSS / 气泡框 / 设置与记账弹窗
│   ├── quota.mjs                   # 周额度 / 5h / 第三方周纯函数计算
│   ├── quota-service.mjs           # 本地 LS 实时接口 + 采样合并服务
│   ├── settings.mjs                # 设置白名单清洗（含 SVG 安全过滤）
│   ├── state-store.mjs             # 单写者持久化存储与 365 天日汇总表
│   ├── todo.mjs                    # 小便签 CLI 工具（双向同步 todos.json）
│   ├── transcripts.mjs             # 会话日志监听（回合完成 / 提问 / 审批启发式）
│   └── turn-meter.mjs              # 回合额度基线与跨窗重置检测
└── tests/                          # 单元测试与端到端测试
```

---

## 🧪 开发与测试

```powershell
# 运行全量测试（单元测试 + 无头 Edge E2E）
node --test tests/*.test.mjs

# 开发时单次热注入到当前 Antigravity 窗口
node sidecars/widget/main.mjs --once
```

> **提示**：请勿在宿主 Sidecar 运行时并行启动常驻 `node sidecars/widget/main.mjs`，开发调试仅使用 `--once`。

---

## ❓ 常见问题（FAQ）

<details>
<summary><b>安装后右下角没有出现挂件怎么办？</b></summary>

1. 确认本机已安装 **Node.js 20+**（终端运行 `node -v` 检查）。
2. 在 Antigravity 的 **Plugins Manager** 中确认 **AGY Hajimi Widget** 已启用，并重启一次 Antigravity。
3. 若仍未出现，可按 `Alt + H` 确认是否处于隐藏状态，或查看运行日志 `~/.gemini/antigravity/sidecar_data/hajimi-widget/widget/logs/sidecar.log`。

</details>

<details>
<summary><b>切换对话后为什么没有弹出消耗提醒？</b></summary>

默认提示范围为「仅当前会话」。如果习惯在回复生成时切到其他会话，可在右键菜单 → **诊断** 中将「提示范围」切换为 **全部主会话**。

</details>

---

## 🔒 隐私与安全

- **纯本地运行**：仅连接本机 Antigravity 进程与本地日志/数据文件，**不上传**任何账号凭据、API Key 或对话内容。
- **最小网络访问**：仅在你手动点击「检查更新」时请求 GitHub 公开 API（`api.github.com/repos/BOlantha/agy-hajimi-widget`）。
- **SVG 安全过滤**：自定义气泡框与槽位 SVG 均经过严格标签与属性白名单清洗，拒绝脚本与外链注入。

---

## 🙏 致谢

- 设计灵感、部分交互细节与音效素材致敬 **[dsh-whale-widget](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)**（小鲸鱼记账挂件）。
- 感谢 **Google Antigravity** 桌面端插件体系。
