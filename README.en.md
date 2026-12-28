# AGY Hajimi Widget

A persistent floating desktop widget for **Google Antigravity (Electron)**: a cute Hajimi-chan in the bottom-right corner showing **live Gemini weekly / 5h / third-party weekly quota**, plus a per-model token ledger, reminders, sounds, role assets, a draggable bubble-frame editor and customizable speech-bubble sequences.

Current version: `0.1.0` (renderer protocol `protocol=3`).

## Highlights

- **Quota bubbles**: classic / rounded / zigzag / custom SVG frames; image slots, per-slot SVG presets/code, per-frame text color, slot paint, dash/cap/join styles; free-form safe area with automatic wrapping.
- **Click interaction**: click the character to open the quota bubble; click the bubble to cycle quotes / custom cards (A/B weighted choices are supported).
- **Token ledger**: per-model token usage and estimated cost, CNY/USD unit prices, USD→CNY rate, global/per-model overrides; active records and a persisted 365-day daily summary.
- **Modular bubbles & reminders**: text, links, random quotes/images, images; customizable turn-spent / quota-alert / wait reminder cards, falling back to a centered card when bubbles are unavailable.
- **Audio & roles**: import audio, waveform crop (zoom/pan/selection), custom sound groups; built-in characters Hajimi-chan / DSniang / rua plus custom uploads and a reorderable/pinnable bubble gallery.
- **Frame editor**: pin/reorder up to 50 custom frames (classic is built-in read-only); live preview dragging for slots and safe area (with 4-corner resize); auto-measure safe area for shapes, image opacity bounds and rasterized svgCode.
- **Diagnostics & backup**: quota freshness, polling stats, masked recent errors; `.bak` recovery for settings/resources.

## Install

> Repository: <https://github.com/BOlantha/agy-hajimi-widget>. You can also search `agy-hajimi-widget` in the official Antigravity Marketplace or community AGY Market.

- **Official Marketplace** (after review): Plugins → Marketplace → search **AGY Hajimi Widget** → Install; if it shows Disabled, enable it in **Plugins → Installed** and restart the App.
- **AGY Market**: install [AGY Market](https://github.com/azwosile/agy-market) and search `agy-hajimi-widget`.
- **GitHub / release archive**:
  ```powershell
  agy plugin install https://github.com/BOlantha/agy-hajimi-widget
  # or extract agy-hajimi-widget-0.1.0.tar.gz into
  #   <home>\.gemini\config\plugins\agy-hajimi-widget
  # then restart Antigravity App
  ```

> **Note**: this plugin uses an Antigravity plugin **sidecar** plus local CDP injection. Sidecars only run in **Antigravity Desktop App** global plugins (`~/.gemini/config/plugins/<name>/`), not in the CLI or workspace plugins (`.agents/plugins/`). Verified on **Windows + Antigravity App** only; macOS/Linux are untested.

## Usage

- **Left-click character**: open / renew the quota bubble
- **Left-click bubble**: cycle quotes and custom cards (A/B weighted; clicking the last item closes)
- **Right-click character / ☰**: settings menu (role, size, sounds & prompts, bubble switch, bubble editor, audio manager, resources, snap/flip, hide button, ledger, diagnostics)
- **Alt+H**: show/hide the widget
- **Drag**: move the character with edge snapping, mirroring and configurable snap zones

## Data & Privacy

- All data stays on this machine under `~/.gemini/antigravity/plugin_data/agy-hajimi-widget/` (`settings.json`, `records.jsonl`, `records-archive.jsonl`, `daily-summary.json`, `quota-observations.jsonl`, `resources/`); override with `AGY_HAJIMI_DATA_DIR` (legacy `HAJIMI_DATA_DIR` still honored). On first launch after upgrading from the old `hajimi-widget` folder, existing data is copied to the new folder without deleting the old one.
- While enabled, the sidecar runs in the background: reads local Antigravity quota samples / local language server, watches local transcript files, and injects the overlay into the local Antigravity App page through local CDP. It does **not** upload data to external servers.
- No DeepSeek balance or other provider-balance logic is included.

## Compatibility & Limits

- Verified on **Windows + Antigravity App**; not usable in Antigravity CLI (no sidecars there).
- Approval / subagent alerts are local transcript heuristics, not official events.
- Some bundled play/role assets come from the original project with separate asset terms; see [PROVENANCE.md](PROVENANCE.md).
- Update checking is not wired yet (planned after GitHub release).

## Development & Tests

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) and [REVIEW-FOR-ANTIGRAVITY.md](REVIEW-FOR-ANTIGRAVITY.md) for full history, live acceptance records and design notes.

```powershell
node --test tests/*.test.mjs        # 81/81 (78 unit + 3 headless Edge E2E)
node scripts/package-release.mjs     # build release staging + tar.gz under dist/
```

## License

Source code and docs are licensed under **GPL-3.0** (see [LICENSE](LICENSE)); MIT-licensed portions derived from `dsh-whale-widget` retain their copyright notice in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Media assets sourced from the original project are not covered by the code license; see [PROVENANCE.md](PROVENANCE.md).

## Credits & Inspiration

- **Inspired by `dsh-whale-widget`** (DeepSeek Balance Whale Widget by MeteorNOX): <https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget>. Several interaction and bubble-editor ideas were adapted from it: click-to-cycle character/bubble interaction, `.textsafe` bubble wrapping, slot-level SVG presets/code, and `frameOverride` data compatibility.
- Thanks to the original author for open-sourcing it. The original **code** is MIT-licensed (copyright notice retained in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)); its `assets/**` are excluded from that MIT license per its own provenance notes (see [PROVENANCE.md](PROVENANCE.md) for the assets bundled here).
- This project is a rewrite/adaptation for **Google Antigravity**: DSH-specific logic (balance, peak/off-peak pricing, provider balance templates) is not included, and Antigravity-side features (quota sampling and 5h protection, transcript ledger, plugin sidecar / CDP injection, AGY packaging and distribution) are original to this project.
