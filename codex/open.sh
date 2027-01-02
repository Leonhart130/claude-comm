#!/bin/sh
# sh open.sh <project> <agent> ["first words"]   see README.md
# The first words never tell the agent to wait: mail enters between two turns only, and a Codex told to wait sleeps inside its
# turn. Nothing is refused; "then end your turn, never wait inside one" (in French) is added after whatever is given.
# One at a time on the machine: two requests at the same moment never make two windows.
H=$(dirname -- "$(readlink -f -- "$0")")
[ -n "$XDG_RUNTIME_DIR" ] || { echo "✗ XDG_RUNTIME_DIR n'est pas défini : rien n'est fait."; exit 2; }
mkdir -p "$XDG_RUNTIME_DIR/claude-toolbox" || exit 2
# -o: the lock is not handed to what this starts.
flock -o -w 90 -E 75 "$XDG_RUNTIME_DIR/claude-toolbox/codex-windows.lock" node "$H/windows.mjs" open "$@"
r=$?; [ $r != 75 ] || echo "✗ Une autre ouverture ou fermeture dure trop : rien n'est fait, réessayez."
exit $r
