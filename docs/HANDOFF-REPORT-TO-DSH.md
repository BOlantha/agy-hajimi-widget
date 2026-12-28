# 哈基米挂件 P1–P4 复查报告（给大肥鱼）

> 仓库：`D:\agy-hajimi-widget`（`master`）  
> 基线：`8525cba` → 当前：`3faa788`（2 个提交：`cf6f6e2`、`3faa788`）  
> 版本 / 协议：保持 `v0.1.0` / `protocol=3` 不变

---

## 1. 已完成项汇总

### P1. 后台 / 非当前会话标题
- **改动**：`sidecars/widget/renderer.mjs`（`cleanSessionTitle`、`currentPageSessionId`、`sidebarSessionTitle`、`sessionLabel`）
- **实现**：
  - 当前页优先读取实时 `document.title`（去掉 ` - Antigravity` 并过滤泛化标题），同步写入 `sessionTitleCache`。
  - 后台/非当前会话读取 Antigravity 侧边栏 `a[href="/c/<sessionId>"]` 的 `aria-label` / `title` 并缓存；取不到时稳定回退短会话 ID（8 位），不伪造、不依赖私有 API。
  - 保留 `sessionNameKeep`（`0` = 不截断）与 `{session}` / `session` 模块 / 诊断的统一行为。

### P2. 角色管理细节（置顶/收藏与排序持久化）
- **改动**：`sidecars/widget/settings.mjs`、`sidecars/widget/renderer.mjs`、`tests/settings.test.mjs`
- **实现**：
  - `DEFAULT_SETTINGS` & `sanitizeSettings` 新增 `pinnedRoleIds`、`roleOrder`（字符串数组清洗、去重、上限 28 项）。
  - `orderedRoleEntries()` 按「置顶优先 → 自定义顺序 → 默认顺序」统一驱动主菜单角色下拉（置顶带 `★ ` 前缀）与资源管理弹窗。
  - 资源管理弹窗每个角色行新增 `★/☆`（置顶切换）与同组 `↑/↓`（上下移动），删除自定义角色时同步清理 `pinnedRoleIds` / `roleOrder`。

### P3. 审批 / 子代理启发式增强
- **改动**：`sidecars/widget/transcripts.mjs`、`tests/transcripts.test.mjs`
- **实现**：
  - 新增 `NON_APPROVAL_TOOLS` 白名单过滤（`read_file`、`update_focus`、`update_steps`、`list_resources`、`read_resource`、`list_plugin_accounts`、`search_web`、`search_marketplace` 及只读 MCP 查询工具），避免纯只读/状态工具静默时误触发审批候选。
  - 保持 `heuristic: true` 标注、既有审批超时与后续事件自动收起行为不变。

### P4. 原版气泡框深层对齐
- **改动**：`sidecars/widget/settings.mjs`、`sidecars/widget/renderer.mjs`、`tests/settings.test.mjs`
- **实现**：
  - `settings.mjs` 新增：
    - `sanitizeSvgCode(raw)`：严格几何标签（`path/circle/ellipse/rect/polygon/polyline/line/g`）与属性白名单，剥离 `<script>`/`<style>`/`<foreignObject>`/`<iframe>`/`<image>`/`on*` 事件属性与 `http://`/`https://`/`javascript:`/`data:`/`url()` 外链。
    - 槽位级 `svgPreset`（`classic`/`roundrect`/`star`/`heart`/`diamond`）与 `svgCode`（默认空值不落盘，保持默认经典框结构字节级一致）。
    - `sanitizeFrameOverride(raw)`：支持卡片/步骤级顶层 paint 覆盖与 `slots.{big,small1,small2}` 逐槽位 paint 覆盖（`fill/stroke/lineW/fillAlpha/lineAlpha/dash/cap/join`）。
  - `renderer.mjs` 新增 `mergeSlotPaint(f, override, kind)`、`slotPresetPath(kind, preset)`，更新 `applyFrame(frameId, frameOverride)` 及 `setBubbleMode` 调用点。

### 附加文案优化（用户反馈）
- 主气泡、账本与诊断中的 `3P` 统一改为直观中文 **`第三方周` / `第三方`**（主气泡显示 `第三方周 0.0%`，通过椭圆安全区压力测试 `maxRatio < 0.96`）。

---

## 2. 测试与实机核对

- **全量测试**：`node --test tests/*.test.mjs` → **77/77 通过，0 失败**（`10.7s`），较基线 74 新增 3 个单测：
  1. `pinnedRoleIds` / `roleOrder` 清洗、去重与上限边界（`tests/settings.test.mjs`）
  2. 只读/状态工具不触发审批候选负样本（`tests/transcripts.test.mjs`）
  3. 槽位 `svgCode` 恶意标签/事件/外链剥离 + `frameOverride` 清洗（`tests/settings.test.mjs`）
- **脚本编译**：`node --check` + `vm.Script` 注入脚本编译通过。
- **实机核对（2026-12-28 18:48）**：
  - 重启宿主嵌入式 sidecar 并执行 `node sidecars/widget/main.mjs --once` → `HAJIMI_INJECTED_PAGES=1`。
  - `v0.1.0 / protocol=3`，`rev=50`，`records=14`，`resources=0`，`error=""`，原有用户设置完好保留。
  - 文档 `README.md` 与 `REVIEW-FOR-ANTIGRAVITY.md` 已同步更新，`git diff --check` 通过。
- **未实机验证项**：真实审批弹窗交互（受限于 Antigravity 无公开审批事件，仍以启发式单测 + E2E 覆盖）。

---

## 3. 追加实机缺陷修复（2026-12-28 18:55）

### 3.1 修复 5h 额度被第三方模型 `100.0%` 覆盖不同步（`c88c513`）
- **根因**：`GetUserStatus` 实时接口仅返回了 `Claude Opus 5.5` 等 6 个第三方模型的 `100.0%` 桶，未返回 Gemini 模型的 5h 桶，导致 `auto` 模式用 `100.0%` 覆盖了 `quota-samples.json` 中有效的 `gemini-5h` 采样并污染本地观测缓存；同时 `ANTIGRAVITY_LS_ADDRESS` 含 `http://` 前缀时会拼接出 `http://http://...`。
- **修复**（`sidecars/widget/quota.mjs`、`sidecars/widget/quota-service.mjs`）：`extractLiveFiveHour` 标注 `isGemini`；`auto` 模式下实时接口未返回 Gemini 模型时，优先保留 `quota-samples.json` 中未过期的 `gemini-5h` 真实数据；同步规范化 `ANTIGRAVITY_LS_ADDRESS` 协议头。
- **实机验证**：重启宿主 sidecar 并 `--once` 注入后，5h 额度立即同步为真实值（`88.3%` / 重置 `23:31:29`），`tests/quota.test.mjs` 17/17 通过。

### 3.2 修复左右贴边残留 `14px` 留白
- **改动**（`sidecars/widget/renderer.mjs`）：去掉左右磁吸、拖拽边界与「重置右下角」的 `14px` 固定留白，改为紧贴 **`0px`**（仅在开启「避让滚动条」时按滚动条宽度让开），热注入实机生效。

---

## 4. DSH 复查修正（2026-12-28 19:25）

- **P4 首版有死代码**：`frameSlotOf()` 未返回 `svgPreset`/`svgCode`（渲染永远读不到）；`frameOverride` 对 quota 步/配额选项/choice 顶层丢失；`slotPresetPath` 小泡中心偏移；无编辑器入口与渲染 E2E。现已修完：字段透传+客户端净化、原版几何映射（小1 352/561、小2 442/646）、`slotPaintAttrs` 统一 cap/join/dash、`mergeFrameOverrides` 与 `showSequenceItem`/`handleMascotClick`/`applyStoreBundle` 传递、框库槽位预设/代码 UI、步骤/选项/卡片覆盖 UI、预览与自动安全区同步，并补 P4 E2E 断言。
- **工作区未提交的“移除内置 petpet/money1”**：保留并收尾——测试改为上传用户图片（`uploadCanvasImage`）、断言同步更新，README/REVIEW 已改。
- **5h 修复补充**：去掉 auto 模式保留 Gemini 样本的 30 分钟新鲜度门槛（只要重置时间未过就优先于第三方实时桶，Gemini 实时仍优先）；`tests/quota.test.mjs` 新增回归用例。
- **测试**：全量 **78/78 通过**（75 纯逻辑 + 3 Edge E2E）；注入脚本大小断言调为 380KB。Antigravity 当前未运行（CDP 3060 不可达），本轮未实机注入，实机结果以 18:48 那次为准。
