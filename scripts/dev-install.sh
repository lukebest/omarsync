#!/usr/bin/env bash
# Copy this checkout into the Omarchy plugin directory and reload the shell.
# The plugin folder cannot contain symlinks, so this is a real copy.

set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
ID="io.github.lukebest.omarsync"
DEST="$HOME/.config/omarchy/plugins/$ID"

# 先构建 CLI 产物(打包成单个 dist/index.js)
BUN_BIN=$(command -v bun 2>/dev/null || true)
if [[ -z $BUN_BIN && -x "$HOME/.bun/bin/bun" ]]; then
  BUN_BIN="$HOME/.bun/bin/bun"
fi

if [[ -n $BUN_BIN ]]; then
  (cd "$ROOT/cli" && "$BUN_BIN" run build)
elif [[ -x "$ROOT/cli/node_modules/.bin/packem" ]]; then
  (cd "$ROOT/cli" && ./node_modules/.bin/packem build && node scripts/check-bundle.mjs)
fi

mkdir -p "$DEST"
rsync -a --delete \
  --exclude .git \
  --exclude preview.png \
  --exclude cli/node_modules \
  "$ROOT/" "$DEST/"
chmod +x "$DEST/bin/omarsync" "$DEST/scripts/"*.sh

if command -v omarchy-shell >/dev/null 2>&1; then
  omarchy-shell shell rescanPlugins || true
fi

if command -v omarchy-restart-shell >/dev/null 2>&1; then
  omarchy-restart-shell || true
fi

printf 'installed %s\n' "$DEST"
