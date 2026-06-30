#!/usr/bin/env bash
# Register (or refresh) a desktop launcher so a source build of the app shows up
# in the application menu (Activities / Super-key), pointing at this checkout's
# release binary. Idempotent: re-running after moving or rebuilding the checkout
# repairs a stale entry. Skips cleanly if the binary isn't built yet, and is a
# no-op on non-Linux platforms (macOS launcher registration to follow).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="$HERE/src-tauri/target/release/app"
APP_NAME="AI Agents Orchestrator"

if [ "$(uname -s)" != "Linux" ]; then
  echo "→ launcher: skipped (only Linux supported for now; $(uname -s) detected)"
  exit 0
fi

if [ ! -x "$BIN" ]; then
  echo "→ launcher: skipped (no release binary at $BIN — build it first, e.g. 'cargo tauri build')" >&2
  exit 0
fi

apps_dir="$HOME/.local/share/applications"
entry="$apps_dir/ai-agents-orchestrator.desktop"
icon="$HERE/src-tauri/icons/128x128.png"

mkdir -p "$apps_dir"
cat > "$entry" <<EOF
[Desktop Entry]
Type=Application
Name=$APP_NAME
Comment=Mission control for parallel Claude Code sessions
Exec=$BIN
Icon=$icon
Terminal=false
Categories=Development;
StartupWMClass=$APP_NAME
EOF

# Refresh the menu cache if the tool is available (not fatal if missing).
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$apps_dir" || true

echo "→ launcher: $entry → $BIN"
