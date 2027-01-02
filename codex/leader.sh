#!/bin/sh
# leader [--reprendre] [project]   the Codex that leads, in this terminal (installed as ~/.local/bin/leader, a link)
H=$(dirname -- "$(readlink -f -- "$0")")
command -v node >/dev/null 2>&1 || { echo "✗ node est introuvable : ouvrez un nouveau terminal et recommencez."; exit 2; }
exec node "$H/windows.mjs" leader "$@"
