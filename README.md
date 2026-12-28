# AGY Hajimi Widget（哈基米挂件 · Antigravity 版）

面向 **Google Antigravity 桌面端（Electron）** 的常驻浮窗挂件：右下角的 Gemini娘会实时显示 **Gemini 周额度 / 5h 额度 / 第三方周额度**，并支持逐模型 token 账本、提醒、音效、角色素材、可拖拽编辑的气泡框和语音气泡序列。

当前版本：`0.1.1`（bubble/renderer 协议 `protocol=3`）。

## 功能亮点

- **额度气泡**：圆角/经典/锯齿/自定义 SVG 气泡；支持图片槽位、槽位级 SVG 预设/代码、每框文字色、槽位默认 paint、虚线/端点/连接等样式；自定义安全区支持自动换行与原版 `.textsafe` 风格。
- **点击交互**：点角色弹出额度卡；点气泡在语录 / 自定义卡片之间切换（支持 A/B 加权选择）；点角色在语录状态回到额度卡。
- **逐模型费用账本**：按模型汇总 token 与估算费用，支持 CNY/USD 单价、USD→CNY 汇率、全局/逐模型价格覆盖；记录与逐日 `daily-summary.json` 365 天持久化。
- **模块化气泡/提醒**：文本、链接、随机语录、随机图片、图片模块；本轮消耗 / 额度预警 / 等待提醒可自定义卡片；气泡不可用时退化为居中卡片。
- **音效与角色**：导入音频后可试听、波形裁剪（缩放/平移/选区）、自定义音效组；内置角色 哈基米娘 / DSniang / rua，支持用户上传角色与气泡图片，图库支持置顶/排序。
- **气泡框编辑器**：框库置顶/排序（最多 50 个自定义框，经典框内置只读）、预览里直接拖槽位/安全区/四角缩放、自动测量安全区（形状 / 图片不透明范围 / svgCode 栅格化）。
- **诊断与备份**：数据来源、额度新鲜度、轮询与最近错误、脱敏邮箱；设置/资源 `.bak` 备份恢复。

## 安装

> 仓库：<https://github.com/BOlantha/agy-hajimi-widget>。也可从官方 Antigravity Marketplace 或社区 AGY Market 搜索 `agy-hajimi-widget` 安装。

### 方式 A：Antigravity 插件市场（审核通过后）

1. 打开 Antigravity 的 **Plugins / Customizations → Marketplace**
2. 搜索 **AGY Hajimi Widget** / `agy-hajimi-widget` 并安装
3. 如果插件显示 Disabled，到 **Plugins → Installed → Enable** 启用后重启 App

### 方式 B：AGY Market 社区市场

安装 [AGY Market](https://github.com/azwosile/agy-market) 后搜索 `agy-hajimi-widget`；或按 [AGY Market 收录说明](DISTRIBUTION.md) 提交。

### 方式 C：GitHub / 本地发布包（推荐先这样用）

```powershell
# 从 GitHub 仓库直接安装
agy plugin install https://github.com/BOlantha/agy-hajimi-widget

# 或使用 GitHub Release 中的 tar.gz 发布包：解压到
#   <用户目录>\.gemini\config\plugins\agy-hajimi-widget
# 然后重启 Antigravity App
```

也可以把仓库克隆到本地后执行 `agy plugin install <本地仓库目录>`。

> **注意**：本插件使用 Antigravity **插件 sidecar** 与本地 CDP 注入。sidecar 只在 Antigravity **桌面 App** 的全局插件（`~/.gemini/config/plugins/<插件名>/`）中运行；CLI 与工作区插件（`.agents/plugins/`）不会运行 sidecar。当前仅在 **Windows + Antigravity App** 实机验证；macOS/Linux 尚未实测。

## 使用

- **左键点角色**：弹出/续期额度气泡
- **左键点气泡**：在语录与自定义卡片间切换（A/B 加权按权重抽取，末项再点收起）
- **右键角色 / 点 ☰**：打开设置菜单（角色、大小、音效与提示、气泡开关、气泡编辑、音频管理、资源管理、吸附与翻转、隐藏菜单按钮、账本、数据来源/诊断）
- **气泡编辑**：管理点击序列、卡片/提醒模块、气泡框库与图库
- **Alt+H**：隐藏/恢复挂件
- **拖动**：角色可拖拽并吸附边缘，支持水平镜像翻转与自定义吸附区

## 数据与隐私

- 所有数据保存在本机 `~/.gemini/antigravity/plugin_data/agy-hajimi-widget/`（`settings.json`、`records.jsonl`、`records-archive.jsonl`、`daily-summary.json`、`quota-observations.jsonl`、`resources/`），可用环境变量 `AGY_HAJIMI_DATA_DIR`（兼容旧名 `HAJIMI_DATA_DIR`）覆盖。从旧 `hajimi-widget` 版本首次启动时会自动把旧目录数据复制到新目录，不删除旧数据。
- sidecar 在插件启用期间后台运行：读取本机 Antigravity 额度样本 / 本地语言服务、监听本机 transcript 目录、通过本机 CDP 把浮窗注入当前 Antigravity App 页面；**不向外部服务器上传数据**。
- 使用的额度/账本来自 Antigravity 本机数据与本地估算，不包含任何 DeepSeek 余额或其它厂商余额逻辑。

## 兼容与限制

- 目前以 **Windows（Antigravity App）** 为已验证平台；不适用于 Antigravity CLI（sidecar 不运行）。
- 审批/子代理提醒为本地 transcript 启发式，非官方事件；等待/额度提醒依赖本机 Antigravity 状态。
- 内置角色 DSniang / rua 与部分提示音来自原版项目的素材，请见 [PROVENANCE.md](PROVENANCE.md) 的再分发说明。
- 检查更新尚未接入（等待 GitHub 发布后再接）。

## 开发与测试

完整开发日志、实机验收记录与设计细节见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) 与 [REVIEW-FOR-ANTIGRAVITY.md](REVIEW-FOR-ANTIGRAVITY.md)。

```powershell
node --test tests/*.test.mjs
```

当前基线 **81/81 通过**（78 条纯逻辑 + 3 条无头 Edge E2E）。打包发布用：

```powershell
node scripts/package-release.mjs
```

## 许可

本项目代码与文档采用 **GPL-3.0** 许可（见 [LICENSE](LICENSE)）；其中源自 `dsh-whale-widget` 的 MIT 许可部分的版权声明保留在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。`assets/` 中来自原版的素材不纳入上述代码许可，说明见 [PROVENANCE.md](PROVENANCE.md)。

## 灵感来源与致谢

- **灵感来源**：本项目的挂件形态、点击交互（点角色/点气泡推进）、气泡框与安全区换行（`.textsafe`）、槽位级 SVG 预设/代码、逐项 `frameOverride` 兼容等设计参考并借鉴自 **`dsh-whale-widget`**（小鲸鱼记账挂件，作者 MeteorNOX）：<https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget>。
- 感谢原作者开源；原项目的**代码**采用 MIT 许可（版权声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)），其 `assets/**` 素材按原项目说明不纳入 MIT，来源记录见 [PROVENANCE.md](PROVENANCE.md)。
- 本项目面向 **Google Antigravity** 重写/适配，去除了 DSH 专属逻辑（余额、峰谷、厂商模板等），并新增 Antigravity 额度来源、插件 sidecar、CDP 注入与 AGY 相关体验；以下功能不包含原项目代码或素材：Antigravity 额度采样/5h 防覆盖、transcript 记账、AGY 插件打包与分发等。
