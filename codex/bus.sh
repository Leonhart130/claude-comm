#!/bin/sh
# sh bus.sh send|inbox|sent|whoami|log|who [arguments] · sh bus.sh claim take|release|list [arguments]   see README.md
# The only way from a window to the bus: the rules run THIS outside the sandbox, never comm.mjs or claim.mjs. Who calls, and on which
# project, come from the window's environment alone; the bus then runs behind a wall (bwrap) that lets it write in the project's .comm
# and nowhere else. A --ref is an absolute path, or relative to your own folder. Exit: the bus's own; 2 = refused, nothing done.
# The folder this is run in is the window's choice: no program is looked for there (a PATH entry that is not absolute is dropped).
set -f; IFS=:; p=
for d in $PATH; do case $d in /*) p=$p${p:+:}$d ;; esac; done
PATH=$p; unset IFS; set +f
H=$(dirname -- "$(readlink -f -- "$0")")
command -v node >/dev/null 2>&1 || { echo "✗ node est introuvable : rien n'est fait."; exit 2; }
exec node "$H/windows.mjs" bus "$@"
