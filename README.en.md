<div align="center">

<img src="assets/hajimi-chan.png" alt="Hajimi-chan Mascot" width="180" />

# 🐾 AGY Hajimi Widget

**A cute floating desktop companion plugin for Google Antigravity**  
Live Gemini Weekly & 5h Quota · 3P Weekly Quota · Token Ledger · Pomodoro & Mini Todo · Squishy Audio Feedback · Customizable Comic Speech Bubbles

[![GitHub Repo](https://img.shields.io/badge/GitHub-BOlantha%2Fagy--hajimi--widget-223670?style=flat-square&logo=github)](https://github.com/BOlantha/agy-hajimi-widget)
[![Version](https://img.shields.io/badge/version-0.2.1-5a70c4?style=flat-square)](#)
[![License](https://img.shields.io/badge/license-GPL--3.0-blue?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/Antigravity-Desktop%20Plugin-34c759?style=flat-square)](#)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=node.js&logoColor=white)](#)

<p><a href="README.md">简体中文</a> · <b>English</b></p>

</div>

---

## 📸 Live Preview

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/preview-bubble.png" alt="Floating widget and live quota speech bubble" width="360" /><br/>
      <sub><b>Floating Widget & Live Comic Speech Bubble</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/preview-ledger.png" alt="Token ledger, daily budget, Pomodoro and mini todo panel" width="360" /><br/>
      <sub><b>Token Ledger · Reset Countdowns · Pomodoro & Mini Todo</b></sub>
    </td>
  </tr>
</table>

---

## ✨ Key Features

### 💬 Comic Speech Bubble & Live Quota Tracking
- **Crisp SVG Comic Thought Bubble**: Classic white-fill & deep-navy outline with 3-step GPU-composited pop-in animation and a subtle seamless shimmer.
- **Standalone 3-Bucket Official Quota Tracking** (zero external plugin dependencies):
  - **Gemini Weekly Quota + Reset Pill**: Queries Antigravity's official `RetrieveUserQuotaSummary` RPC directly, detects full weekly resets instantly, and displays a compact `↻ 1d 6h` reset pill right inside the bubble.
  - **5h Rolling Window + Health Colors**: Automatically shifts color by remaining quota — green (`≥50%`), amber (`20–50%`), and coral red (`<20%`) — isolated from third-party models.
  - **Third-Party Weekly Quota**: Independently tracks non-Gemini (Claude / GPT) weekly quota and reset countdowns.
- **Turn Completion Alerts & Live Quote Broadcasts**: Watches local `transcript.jsonl` completion events with silence debouncing and dual deduplication; clicking the bubble cycles meme quotes mixed with live turn counts, daily budget, and reset status.

### 🧸 Squishy Tactile Feel & Smart Edge Snapping
- **Synchronized Press & Spring Rebound**: Holding down the mascot squishes both character and bubble together with spring rebound and paired press/release audio (short taps never clip the tail).
- **4-Edge Magnetic Snapping & Auto-Flip**: Supports pixel or ratio snap offsets, automatic horizontal mirroring when snapped to the left edge, downward flip on the upper half of the screen, plus scrollbar and titlebar avoidance.
- **Alpha-Aware Click-Through**: Automatically computes a convex hull `clip-path` around the mascot's opaque pixels so transparent areas never block clicks underneath.

### 🎨 Deep Customization (Ledger · Todo · Audio · Bubbles · Roles)
- **Token Ledger · Top 5 Sessions · 3-Theme Shareable PNG Card**: Calculates a recommended **daily quota budget** and pacing badge (`Generous / Healthy / Fast / Conserve`), alongside a 7-day bar chart, per-model token & CNY/USD cost breakdown, **🔥 Top 5 Sessions by Tokens**, 90-day archiving, and a **📸 One-Click 720×400 Shareable PNG Report Card** (**Starry / Sky / Sakura** themes + Top 1 model badge, copy or download).
- **Quick Action Bar · DND Mute · Git-less ZIP Auto-Update**: Top-of-menu 4-button quick bar (🔄 Sync / 🍅 25m Pomodoro / 🔕 DND Mute / 📸 Share Card), plus automatic **ZIP download fallback** in one-click updates when Git is not installed.
- **Pomodoro Timer & Two-Way Synced Mini Todo (with Built-in AI Skill)**: Includes a `25 / 45 / 60` min Pomodoro / hydration loop timer and a persistent mini todo list (`todos.json`). Ships with the built-in **`hajimi-todo` Skill** so you can tell Antigravity in *any* conversation to add, check off, or list your widget todos automatically.
- **Dual Built-in Skins · Mood Badges · Bilingual UI (i18n)**: Switch between **Idol Dress** and **Classic Hoodie** built-in skins with reactive mood badges (`💢` low quota / `✨` full quota), plus instant **`Auto / 简体中文 / English`** UI language switching in the About panel.
- **Audio Manager, Focus Opacity & Notifications**: Built-in press sounds, **🐱 Hajimi Meow**, and task-end chimes, plus custom audio import with a visual **waveform trimmer**. Snap settings also include **idle focus opacity** (auto-fades when idle, restores to 100% on hover, AI thinking, or open bubbles).
- **Bubble Frame Library & Click Sequence Editor**: Built-in classic / rounded / spiky / custom SVG frames with per-slot SVG overrides, `frameOverride` colors, `{weekly_reset}` / `{daily_budget}` / `{todo_count}` placeholders, and weighted A/B cards.
- **Role Manager · Config Backup · One-Click Update**: Upload custom PNG / GIF / WebP mascots with **pinning (★)** and **reordering (↑/↓)**; export/import full JSON configs and trigger **one-click GitHub auto-updates** from the About modal.

---

## 📦 Quick Install

### Option 1: One-Line Install / Update (Recommended)

**Windows (PowerShell)** (automatically falls back to ZIP download if Git is not installed):

```powershell
irm https://raw.githubusercontent.com/BOlantha/agy-hajimi-widget/main/install.ps1 | iex
```

**macOS / Linux**:

```bash
curl -fsSL https://raw.githubusercontent.com/BOlantha/agy-hajimi-widget/main/install.sh | bash
```

### Option 2: Ask Antigravity to Install It

Paste this directly into Antigravity chat:

> Please install this Antigravity plugin for me: https://github.com/BOlantha/agy-hajimi-widget

### Option 3: Manual Git Clone (Developers)

```powershell
# Windows
git clone https://github.com/BOlantha/agy-hajimi-widget.git "$env:USERPROFILE\.gemini\config\plugins\agy-hajimi-widget"

# macOS / Linux
git clone https://github.com/BOlantha/agy-hajimi-widget.git ~/.gemini/config/plugins/agy-hajimi-widget
```

> After installing, restart Antigravity or enable **AGY Hajimi Widget** in **Plugins Manager** to summon Hajimi-chan in the bottom-right corner.

<details>
<summary>🔄 Updating & Uninstalling</summary>

- **Update**: Re-run the one-line installer above or use **Check Updates** in the widget's About panel.
- **Uninstall (Windows)**: `& ([scriptblock]::Create((irm https://raw.githubusercontent.com/BOlantha/agy-hajimi-widget/main/install.ps1))) -Uninstall`
- **Uninstall (macOS / Linux)**: `curl -fsSL https://raw.githubusercontent.com/BOlantha/agy-hajimi-widget/main/install.sh | bash -s -- --uninstall`

</details>

---

## 🎮 Controls & Shortcuts

| Action | Behavior |
| :--- | :--- |
| **Left-click mascot** | Pop / refresh the live quota bubble (with squishy animation & audio) |
| **Left-click bubble** | Cycle random Hajimi quotes or advance your custom click sequence |
| **Right-click mascot / Click `☰`** | Open the main settings menu (long-press `1.5s` on touchscreens) |
| **Drag mascot** | Reposition freely with automatic magnetic edge snapping (`0px` flush by default) |
| **`Alt + H`** | Toggle widget visibility |

---

## 🏗️ Project Structure

```text
agy-hajimi-widget/
├── plugin.json                     # Antigravity plugin manifest
├── assets/                         # Hajimi-chan mascot & built-in audio assets
├── skills/hajimi-todo/SKILL.md     # Built-in AI Skill for managing widget mini todos
├── sidecars/widget/
│   ├── sidecar.json                # Persistent sidecar configuration
│   ├── main.mjs                    # Electron CDP injector & background sync loop
│   ├── renderer.mjs                # Floating DOM/CSS, comic bubbles, settings & ledger UI
│   ├── quota.mjs                   # Pure weekly / 5h / 3P quota calculations
│   ├── quota-service.mjs           # Local LS RPC client & observation merger
│   ├── settings.mjs                # Strict settings & SVG whitelist sanitizer
│   ├── state-store.mjs             # Single-writer persistent store & 365-day summaries
│   ├── todo.mjs                    # Mini todo CLI helper (two-way synced with todos.json)
│   ├── transcripts.mjs             # Transcript watcher (turn done / questions / approvals)
│   └── turn-meter.mjs              # Per-turn quota baseline & cross-window reset detector
└── tests/                          # Unit tests & headless Edge E2E test suite
```

---

## 🧪 Development & Testing

```powershell
# Run full test suite (unit + headless Edge E2E)
node --test tests/*.test.mjs

# Hot-inject once into the running Antigravity window during development
node sidecars/widget/main.mjs --once
```

> **Note**: Do not run a persistent `node sidecars/widget/main.mjs` alongside Antigravity's managed sidecar — always use `--once` for local hot-injection.

---

## ❓ FAQ

<details>
<summary><b>The widget didn't appear after installation — what should I check?</b></summary>

1. Verify **Node.js 20+** is installed (`node -v`).
2. Confirm **AGY Hajimi Widget** is enabled in Antigravity's **Plugins Manager** and restart Antigravity once.
3. Press `Alt + H` to make sure it isn't hidden, or inspect `~/.gemini/antigravity/sidecar_data/hajimi-widget/widget/logs/sidecar.log`.

</details>

<details>
<summary><b>Why didn't a completion alert pop up after I switched conversations?</b></summary>

The default notification scope is **Current Session Only**. If you switch chats while a turn is generating, open the menu → **Diagnostics** and switch the scope to **All Main Sessions**.

</details>

---

## 🔒 Privacy & Security

- **100% Local Execution**: Connects only to your local Antigravity process and local data files — **never uploads** credentials, API keys, or conversation content.
- **Minimal Network Access**: Only contacts GitHub's public API (`api.github.com/repos/BOlantha/agy-hajimi-widget`) when you manually click **Check Updates**.
- **Strict SVG Sanitization**: Custom bubble frames and slot SVGs pass through a strict geometric tag & attribute whitelist that strips scripts, event handlers, and external URLs.

---

## 🙏 Credits

- Design inspiration, tactile interactions, and select audio assets pay tribute to **[dsh-whale-widget](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)**.
- Built for the **Google Antigravity** desktop plugin ecosystem.
