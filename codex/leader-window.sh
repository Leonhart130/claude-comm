#!/bin/sh
# sh leader-window.sh <project>   one line: AUCUNE / OUVERTE : conversation, since when / INCONNU (never "nobody"). Reads only.
# Exit: 0 answered, 4 cannot tell. For a Codex before it takes a leader's place; allowed outside the sandbox by rules.mjs.
H=$(cd "$(dirname -- "$(readlink -f "$0")")" && pwd)
command -v node >/dev/null || { echo "INCONNU : node manque. Ne concluez pas qu'aucune fenêtre de leader n'est ouverte."; exit 4; }
exec node "$H/windows.mjs" window "$@"
