#!/bin/bash
# bash test-state.sh      state.mjs on false windows: a false codex (a process of that name, its lock, its file), a false bus word for the Claudes.
# No window, no real Codex, nothing of this machine's user read but /proc. STATE=<file> tests another copy (a mutant).
# Each answer is asked with its exit code; the last line says how many.
H=$(cd "$(dirname -- "$0")" && pwd); STATE=${STATE:-$H/state.mjs}; SRC=${TOOLBOX_BIN:-$H/../bin}
T=$(mktemp -d "${TMPDIR:-/tmp}/state-test-XXXXXX") && [ -n "$T" ] && T=$(cd "$T" && pwd -P) || exit 1
KIDS=(); trap 'nobridge; kill "${KIDS[@]}" 2>/dev/null; rm -rf "${T:?}"' EXIT
ok=0 bad=0
P=$T/proj; CH=$T/codex-home; mkdir -p "$P/.comm/bin" "$P/.comm/bridge" "$P/one/deep" "$P/two" "$P/one/three" "$T/elsewhere" "$CH/thread-writer-locks" "$CH/sessions/2027/01" "$T/bin"
cp "$SRC/session-registry.mjs" "$P/.comm/bin/"
printf 'import { readFileSync } from "node:fs"\nprocess.stdout.write(readFileSync(new URL("../said", import.meta.url), "utf8"))\n' > "$P/.comm/bin/comm.mjs"
conf() { printf '{"leader":"boss","agents":{"boss":".","one":"one","two":"two","three":"one/three","cl":"cl"},"program":%s}' "$1" > "$P/.comm/config.json"; }
conf '{"*":"codex","cl":"claude"}'
# the false codex: <folder> <lock ids, comma> ; holds the locks until killed
cat > "$T/fake.pl" <<'X'
use Fcntl qw(:flock); my ($ready, $home, $ids) = @ARGV; my @h;
for (split /,/, $ids) { open my $l, '>', "$home/thread-writer-locks/$_.lock" or die; flock $l, LOCK_EX; push @h, $l }
open my $r, '>', $ready; close $r; sleep 600;
X
n=0
id() { printf '%08d-0000-4000-8000-000000000000' "$1"; }
window() { # <folder> <ids> [VAR=value...]  ; WORD=<a word of its command line>
	d=$1 ids=$2; shift 2; n=$((n+1)); ( cd "$d" && exec env -u CLAUDE_COMM_AGENT CODEX_HOME="$CH" "$@" bash -c 'exec -a /x/bin/codex perl "$@"' - "$T/fake.pl" "$T/ready.$n" "$CH" "$ids" $WORD ) & KIDS+=($!); LAST=$!
	i=0; while [ ! -e "$T/ready.$n" ] && [ $i -lt 100 ]; do sleep 0.05; i=$((i+1)); done; }
shut() { kill "$LAST" 2>/dev/null; wait "$LAST" 2>/dev/null; }
talk() { # <id> <cwd> <source json> <line...> : a conversation's file
	f="$CH/sessions/2027/01/rollout-2027-01-02T00-00-00-$1.jsonl"; printf '{"type":"session_meta","payload":{"id":"%s","cwd":"%s","source":%s}}\n' "$1" "$2" "$3" > "$f"; shift 3; for l in "$@"; do printf '%s\n' "$l" >> "$f"; done; }
B='{"type":"event_msg","payload":{"type":"task_started"}}'; D='{"type":"event_msg","payload":{"type":"task_complete"}}'; A='{"type":"event_msg","payload":{"type":"turn_aborted"}}'
BR=
bridge() { nobridge; flock -n "$P/.comm/bridge/$1.lock" sleep 600 & BR=$!; KIDS+=($BR); i=0; while ! pgrep -P "$BR" > /dev/null && [ $i -lt 100 ]; do sleep 0.02; i=$((i+1)); done; }   # as the service holds it
nobridge() { [ -z "$BR" ] || { pkill -P "$BR"; wait "$BR" 2>/dev/null; BR=; }; }
ask() { # <title> <agent> <wanted state> <wanted code> [a word the line must hold]
	o=$(cd / && node "$STATE" "$P" "$2" --json 2>&1); c=$?; s=$(printf '%s' "$o" | sed -n 's/.*"state":"\([a-z]*\)".*/\1/p')
	if [ "$s" = "$3" ] && [ "$c" = "$4" ] && case "$o" in *"$5"*) true;; *) false;; esac; then ok=$((ok+1)); else bad=$((bad+1)); echo "✗ $1: wanted $3 $4 « $5 », got $c: $o"; fi; }

# ---- a Codex
I=$(id 1); bridge one
ask "no window" one ferme 12
talk "$I" "$P/one" '"cli"' "$B" "$D"; window "$P/one" "$I"; W0=$LAST
ask "its turn is over" one repos 0
ask "the agent beside it has no window" two ferme 12
talk "$I" "$P/one" '"cli"' "$B" "$D" "$B"; ask "a turn runs" one occupe 10
big=$(head -c 700000 /dev/zero | tr '\0' x); talk "$I" "$P/one" '"cli"' "$B" "$D" "$B" "{\"type\":\"response_item\",\"payload\":\"$big\"}" '{"type":"response_item","payload":"it says \"task_complete\""}'
ask "a turn runs, its start far from the end, and the words of an end in a text" one occupe 10
talk "$I" "$P/one" '"cli"' "$B" "$A"; ask "stopped with Esc" one attend 11 "Échap"
talk "$I" "$P/one" '"cli"' "$B" '{"type":"event_msg","payload":{"type":"task_complete","error":{"message":"limit reached","codex_error_info":"usage_limit_exceeded"}}}'; ask "its turn failed" one attend 11 "limit reached"
talk "$I" "$P/one" '"cli"' "$B" '{"type":"event_msg","payload":{"type":"task_complete","error":{"message":"x","codex_error_info":"thread_rollback_failed"}}}'; ask "an error that is none" one repos 0
talk "$I" "$P/one" '"cli"'; ask "no turn yet" one attend 11 "premi"
rm "$CH/sessions/2027/01/"*; ask "no file yet" one attend 11 "premi"
talk "$I" "$P/one" '"cli"' "$B" "$D"; nobridge; ask "its bridge does not run" one attend 11 "pont"; bridge one
window "$P/one" "$(id 2)"; talk "$(id 2)" "$P/one" '"cli"' "$B" "$D"; ask "two windows of one name" one attend 11 "2 fen"; shut
window "$P/one" "$(id 2)" CLAUDE_COMM_AGENT=one; talk "$(id 2)" "$P/one" '"cli"' "$B"; ask "two windows, one says its name: that one counts" one occupe 10; shut; kill "$W0"; wait "$W0" 2>/dev/null
window "$P/one" "$I" CLAUDE_COMM_AGENT=two; ask "a window there that says another name" one ferme 12; shut
window "$P/one" "$I"; echo '{"named":true}' > "$P/.comm/bridge/one.json"; ask "a window without a name, where the agent's has one" one ferme 12; rm "$P/.comm/bridge/one.json"; shut
window "$P/one/deep" "$I"; ask "a window in a folder below" one repos 0; shut
window "$P/one/three" "$I"; ask "a window in another agent's folder below" one ferme 12; shut
WORD=queue window "$P/one" "$I"; ask "a codex that is no window" one ferme 12; shut
window "$P/one" "$I,$(id 3)"; talk "$(id 3)" "$P/one" '{"subagent":"x"}' "$B"; ask "a sub-agent's conversation beside" one repos 0
talk "$(id 3)" "$P/one" '"cli"' "$B" "$D"; ask "two conversations of its own" one inconnu 13 "conversation"; shut
window "$P/one" ""; ask "it holds no conversation" one inconnu 13 "conversation"; W1=$LAST
talk "$(id 4)" "$P/one" '"cli"' "$B" "$D"; WORD=app-server window "$T/elsewhere" "$(id 4)"; ask "the shared server holds it" one repos 0; shut
talk "$(id 4)" "$P/two" '"cli"' "$B" "$D"; WORD=app-server window "$T/elsewhere" "$(id 4)"; ask "the shared server holds another folder's" one inconnu 13; shut; kill "$W1"; wait "$W1" 2>/dev/null
mkdir -p "$P/one/own/.comm"; echo '{}' > "$P/one/own/.comm/config.json"; window "$P/one/own" "$I"; ask "a folder below that is a project of its own" one ferme 12; shut; rm -rf "$P/one/own"
bridge boss; talk "$I" "$P" '"cli"' "$B" "$D"; window "$P" "$I"; ask "the leader, at the root" boss repos 0; ask "a window at the root is not an agent's" one ferme 12; shut
mkdir -p "$P/nobody"; window "$P/nobody" "$I"; ask "a window in nobody's folder is not the leader's" boss ferme 12; shut
other=$T/other-home; mkdir -p "$other/thread-writer-locks"; cp -r "$CH/sessions" "$other/"; bridge one; n=$((n+1)); ( cd "$P/one" && exec env CODEX_HOME="$other" bash -c 'exec -a codex perl "$@"' - "$T/fake.pl" "$T/ready.$n" "$other" "$I" ) & KIDS+=($!); LAST=$!; i=0; while [ ! -e "$T/ready.$n" ] && [ $i -lt 100 ]; do sleep 0.05; i=$((i+1)); done
ask "a window with a home of its own" one repos 0; shut

# ---- a Claude
say() { printf '{"agents":{"cl":{"pids":[%s],"turns":[%s]}}}' "$1" "$2" > "$P/.comm/said"; }
say '' ''; ask "a Claude with no session" cl ferme 12
say 7 '{"pid":7,"state":"idle"}'; ask "a Claude at rest" cl repos 0
say 7 '{"pid":7,"state":null,"status":"shell","why":"its runtime says shell"}'; ask "at rest, a command behind" cl repos 0
say 7 '{"pid":7,"state":"busy"}'; ask "a Claude that works" cl occupe 10
say 7 '{"pid":7,"state":null,"waiting":true,"why":"x"}'; ask "a dialog is open" cl attend 11 "question"
say 7 '{"pid":7,"state":null,"why":"no record of it"}'; ask "a session that says nothing" cl inconnu 13 "no record"
say 7,8 '{"pid":7,"state":"idle"},{"pid":8,"state":"busy"}'; ask "two sessions, one works" cl occupe 10
say 7,8 '{"pid":7,"state":"idle"},{"pid":8,"state":"idle"}'; ask "two sessions at rest" cl repos 0 "une seule"
echo 'not json' > "$P/.comm/said"; ask "the bus does not answer" cl inconnu 13

# ---- refusals, the roster, the program
say 7 '{"pid":7,"state":"idle"}'
ref() { o=$(node "$STATE" "${@:2}" 2>&1); c=$?; [ $c = 2 ] && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ $1: wanted 2, got $c: $o"; }; }
ref "no argument"; ref "a name that is not there" "$P" ghost; ref "a name every object has" "$P" toString; ref "no project" "$T/none" one; ref "a folder without a bus" "$T/elsewhere" one; ref "a word too many" "$P" one two; ref "an unknown option" "$P" one --all
o=$(node "$STATE" "$P" --json); c=$?; [ $c = 0 ] && [ "$(printf '%s' "$o" | jq -r 'map(.agent+"="+.state)|join(" ")')" = "boss=ferme one=ferme two=ferme three=ferme cl=repos" ] && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ the roster: $c $o"; }
conf '"codex"'; ask "a program nobody can read" one inconnu 13 program
echo "state: $ok good, $bad bad"; [ $bad = 0 ]
