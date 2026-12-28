#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://github.com/BOlantha/agy-hajimi-widget.git"
PLUGINS_DIR="${HOME}/.gemini/config/plugins"
TARGET_DIR="${PLUGINS_DIR}/agy-hajimi-widget"
LEGACY_DIR="${PLUGINS_DIR}/hajimi-widget"

if [[ "${1:-}" == "--uninstall" ]]; then
  for d in "$TARGET_DIR" "$LEGACY_DIR"; do
    if [[ -e "$d" ]]; then
      rm -rf "$d"
      echo "[OK] Removed $d"
    fi
  done
  echo "AGY Hajimi Widget uninstalled. Restart Antigravity to complete cleanup."
  exit 0
fi

echo "==> Installing AGY Hajimi Widget..."
if command -v node >/dev/null 2>&1; then
  echo "[OK] Node.js: $(node -v)"
else
  echo "[WARN] Node.js 20+ not found in PATH. Antigravity sidecar requires Node.js."
fi

mkdir -p "$PLUGINS_DIR"
if [[ -d "$LEGACY_DIR" && ! -e "$TARGET_DIR" ]]; then
  TARGET_DIR="$LEGACY_DIR"
fi

if [[ -d "${TARGET_DIR}/.git" ]]; then
  echo "==> Existing git install found at ${TARGET_DIR}, updating..."
  git -C "$TARGET_DIR" pull --ff-only
else
  rm -rf "$TARGET_DIR"
  git clone --depth 1 "$REPO_URL" "$TARGET_DIR"
fi

if [[ ! -f "${TARGET_DIR}/plugin.json" ]]; then
  echo "[ERROR] Installation verification failed: plugin.json missing" >&2
  exit 1
fi

echo ""
echo "[SUCCESS] AGY Hajimi Widget installed to: ${TARGET_DIR}"
echo "          Restart Antigravity (or enable it in Plugins Manager) to see Hajimi-chan!"
