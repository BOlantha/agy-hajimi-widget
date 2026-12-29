---
name: hajimi-todo
description: Read and manage the user's floating AGY Hajimi Widget mini todo list (哈基米小便签) stored in `todos.json`, which syncs live with the desktop widget's Ledger modal and speech bubble (`{todo_count}`). Use whenever the user asks to add a reminder/note/todo to their Hajimi widget ("记到便签里", "加到小便签", "写进哈基米便签", "帮我记一下"), list current widget todos ("看看便签里有什么"), mark items done/undone ("划掉第N条便签", "完成便签"), delete an item, or clear completed items.
---

# Hajimi Widget Mini Todo (`哈基米小便签`)

The **AGY Hajimi Widget** desktop companion keeps a lightweight persistent todo list at:

- **Windows**: `%USERPROFILE%\.gemini\antigravity\plugin_data\agy-hajimi-widget\todos.json`
- **macOS / Linux**: `~/.gemini/antigravity/plugin_data/agy-hajimi-widget/todos.json`

The widget sidecar polls and syncs this file automatically every few seconds — changes appear live in the **哈基米记账** panel and `{todo_count}` speech bubble without restarting Antigravity.

## Quick CLI Commands

Use the bundled zero-dependency Node CLI script inside the plugin directory:

- **Windows (PowerShell)**:
  ```powershell
  $todo = "$env:USERPROFILE\.gemini\config\plugins\agy-hajimi-widget\sidecars\widget\todo.mjs"
  node $todo list
  node $todo add "待办内容（最多60字）"
  node $todo done 1
  node $todo undone 1
  node $todo del 1
  node $todo clear
  ```
- **macOS / Linux**:
  ```bash
  TODO="$HOME/.gemini/config/plugins/agy-hajimi-widget/sidecars/widget/todo.mjs"
  node "$TODO" list
  node "$TODO" add "Todo text (max 60 chars)"
  node "$TODO" done 1
  node "$TODO" undone 1
  node "$TODO" del 1
  node "$TODO" clear
  ```

### Command Reference

| Subcommand | Description |
| :--- | :--- |
| `list` | List all current todos with 1-based index and `[x]` / `[ ]` status. |
| `add <text>` | Prepend a new todo (trimmed to 60 chars; list capped at 30 items). |
| `done <index>` | Mark 1-based item as completed. |
| `undone <index>` | Re-open a completed 1-based item. |
| `del <index>` / `remove <index>` | Delete a 1-based item permanently. |
| `clear` | Remove all completed (`done: true`) items. |

## Direct JSON Format (for Batch Edits)

If you need to add or reorder multiple items at once, you may read/write `todos.json` directly. Keep it as a UTF-8 JSON array (at most 30 entries):

```json
[
  { "id": "td_m0abc123", "text": "Push and release v0.1.3", "done": false }
]
```

## Response Guidelines

- Keep confirmation concise: state what was added, checked off, or removed, and mention that it will sync to the floating Hajimi widget automatically.
- If the user asks to mark or delete an item by description rather than index, run `list` first to find the exact 1-based index before running `done` / `del`.
