#!/usr/bin/env bash
# Keep node_modules out of iCloud. Idempotent; safe to run any time.
#
# ---------------------------------------------------------------------------
# Why this exists
# ---------------------------------------------------------------------------
# This project sits in ~/Documents/Coding, which macOS syncs to iCloud Drive.
# With "Optimize Storage" on, iCloud evicts file contents and leaves dataless
# placeholders behind, causing Vite / build tools to stall for minutes reading
# dependency files through fileproviderd.
#
# iCloud Drive skips any path whose name ends in `.nosync`. So the real
# directory is `node_modules.nosync` and `node_modules` is a symlink to it.
# npm's reify step removes symlinks, so this script is invoked via postinstall
# to ensure the symlink is restored after every install.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

REAL="node_modules.nosync"
LINK="node_modules"

# Already correct: a symlink pointing at the real directory. Nothing to do.
if [ -L "$LINK" ] && [ "$(readlink "$LINK")" = "$REAL" ] && [ -d "$REAL" ]; then
  exit 0
fi

if [ -d "$LINK" ] && [ ! -L "$LINK" ]; then
  if [ -d "$REAL" ]; then
    # Freshly installed tree replaces stale target
    rm -rf "$REAL"
  fi
  mv "$LINK" "$REAL"
fi

[ -d "$REAL" ] || mkdir -p "$REAL"
rm -f "$LINK"
ln -s "$REAL" "$LINK"

printf '\033[2m[nosync] node_modules -> %s (excluded from iCloud)\033[0m\n' "$REAL"
