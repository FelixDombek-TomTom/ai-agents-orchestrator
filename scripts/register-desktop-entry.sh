#!/usr/bin/env bash
# Register (or refresh) the OS launcher entry so the app shows up in the menu:
#   • Linux → ~/.local/share/applications/*.desktop  (Activities / Super-key)
#   • macOS → ~/Applications/<name>.app wrapper       (Launchpad / Spotlight / Dock)
#
# Both point at the *stable* release binary in this checkout, so re-running after a
# repo move or rebuild self-heals the launcher (mirrors update.sh's assumption that
# the binary path is stable). Idempotent. No-op on other platforms.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="$HERE/src-tauri/target/release/app"
APP_NAME="AI Agents Orchestrator"

register_linux() {
  local apps_dir="$HOME/.local/share/applications"
  local entry="$apps_dir/ai-agents-orchestrator.desktop"
  local icon="$HERE/src-tauri/icons/128x128.png"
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
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$apps_dir" || true
  echo "→ launcher: $entry → $BIN"
}

register_macos() {
  local app_dir="$HOME/Applications/$APP_NAME.app"
  local icns="$HERE/src-tauri/icons/icon.icns"
  mkdir -p "$app_dir/Contents/MacOS" "$app_dir/Contents/Resources"

  # Thin launcher that execs the real (resource-embedded) Tauri binary in place.
  cat > "$app_dir/Contents/MacOS/launcher" <<EOF
#!/bin/sh
exec "$BIN" "\$@"
EOF
  chmod +x "$app_dir/Contents/MacOS/launcher"

  # Reuse the real bundle identifier: a bare binary has no Info.plist, so at
  # runtime it adopts this wrapper's identity (dock name/icon/activation).
  cat > "$app_dir/Contents/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>AI Agents Orchestrator</string>
  <key>CFBundleDisplayName</key><string>AI Agents Orchestrator</string>
  <key>CFBundleIdentifier</key><string>com.aiagentsorchestrator.app</string>
  <key>CFBundleExecutable</key><string>launcher</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
EOF

  [ -f "$icns" ] && cp "$icns" "$app_dir/Contents/Resources/icon.icns"
  touch "$app_dir"  # nudge Launch Services to re-read the bundle
  local lsr="/System/Library/Frameworks/CoreServices.framework/Versions/A/Frameworks/LaunchServices.framework/Versions/A/Support/lsregister"
  [ -x "$lsr" ] && "$lsr" -f "$app_dir" >/dev/null 2>&1 || true
  echo "→ launcher: $app_dir → $BIN"
}

case "$(uname -s)" in
  Linux)  register_linux ;;
  Darwin) register_macos ;;
  *) echo "→ launcher: skipped (unsupported platform $(uname -s))"; exit 0 ;;
esac

[ -x "$BIN" ] || echo "  (note: binary not built yet — run scripts/update.sh)" >&2
