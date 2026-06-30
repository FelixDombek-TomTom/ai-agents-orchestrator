#!/usr/bin/env bash
# Update AI Agents Orchestrator in place: fetch upstream, merge, rebuild.
# Rebuilds the release binary at its stable path and refreshes the OS launcher
# entry to point at it, so the menu shortcut keeps working — even if the repo was
# moved since the last build. No reinstall needed.
#
#   bash scripts/update.sh            # pull your fork (origin) + merge upstream, rebuild
#   bash scripts/update.sh --no-upstream   # only pull origin, skip the upstream merge
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$HERE"

source "$HOME/.cargo/env" 2>/dev/null || true

WITH_UPSTREAM=1
[ "${1:-}" = "--no-upstream" ] && WITH_UPSTREAM=0

branch="$(git rev-parse --abbrev-ref HEAD)"
echo "→ on branch '$branch'"

echo "→ pulling origin/$branch"
git pull --ff-only origin "$branch" || {
  echo "  (non-fast-forward; resolve manually) " >&2; exit 1; }

if [ "$WITH_UPSTREAM" -eq 1 ] && git remote | grep -qx upstream; then
  echo "→ fetching upstream"
  git fetch upstream
  # Merge upstream's default branch (master) into the current branch.
  echo "→ merging upstream/master"
  git merge --no-edit upstream/master
fi

# Cargo/Tauri bake absolute paths into the build cache (src-tauri/target). If the
# repo has been moved since the last build, the cache still points at the old
# location and the build fails with errors like
#   "failed to read plugin permissions: ... No such file or directory".
# Detect a relocated checkout via a marker recording the last build path, and
# wipe the stale cache before building. Only triggers after an actual move, so
# normal updates keep their incremental cache.
build_marker="src-tauri/target/.orchestrator-build-path"
if [ -d src-tauri/target ] && [ "$(cat "$build_marker" 2>/dev/null)" != "$HERE" ]; then
  echo "→ repo path changed since last build — cleaning stale cargo cache"
  (cd src-tauri && cargo clean)
fi

echo "→ building (release binary, no bundle)"
cargo tauri build --no-bundle

# Record the path this build was produced at, so the next run can detect a move.
printf '%s\n' "$HERE" > "$build_marker"

# Refresh the OS launcher entry to point at this checkout's binary. Cheap and
# idempotent — also self-heals the menu entry after the repo has been moved.
bash "$HERE/scripts/register-desktop-entry.sh" || true

echo "✓ updated. Launch from your menu (AI Agents Orchestrator) or:"
echo "    $HERE/src-tauri/target/release/app"
