#!/bin/bash
# bash test-state.sh      state.mjs on false windows: a false codex (a process of that name, its lock, its file), a false bus word for the Claudes.
# No window, no real Codex, nothing of this machine's user read but /proc. STATE=<file> tests another copy (a mutant), FAST=1 stops at the first red. Whether these answers
# are what the real bridge does is test-state-bridge.py's question; here each condition has its arm, and the Claudes, refusals and options.
# Each answer is asked with its exit code; the last line says how many.
H=$(cd "$(dirname -- "$0")" && pwd); STATE=${STATE:-$H/state.mjs}; SRC=${TOOLBOX_BIN:-$H/../bin}
sh "$H/test-scratch.sh" "${TMPDIR:-/tmp}" TMPDIR || exit 2
T=$(mktemp -d "${TMPDIR:-/tmp}/state-test-XXXXXX") && [ -n "$T" ] && T=$(cd "$T" && pwd -P) || exit 1
KIDS=(); trap 'nobridge; kill "${KIDS[@]}" 2>/dev/null; rm -rf "${T:?}"' EXIT
ok=0 bad=0
export HOME="$T"; unset CLAUDE_COMM_AGENT CLAUDE_PROJECT_DIR CODEX_HOME   # the command reads ~/.codex, as the bridge does
P=$T/proj; CH=$T/.codex; mkdir -p "$P/.comm/bin" "$P/.comm/bridge" "$P/one/deep" "$P/two" "$P/one/three" "$T/elsewhere" "$CH/thread-writer-locks" "$CH/sessions/2027/01" "$T/bin"
cp "$SRC/session-registry.mjs" "$P/.comm/bin/"
printf 'import { readFileSync } from "node:fs"\nif (!process.env.CLAUDE_COMM_AGENT) process.stdout.write(readFileSync(new URL("../said", import.meta.url), "utf8"))\n' > "$P/.comm/bin/comm.mjs"
conf() { printf '{"leader":"boss","agents":{"boss":".","one":"one","two":"two","three":"one/three","cl":"cl"},"program":%s}' "$1" > "$P/.comm/config.json"; }
conf '{"*":"codex","cl":"claude"}'
# the false codex: <folder> <lock ids, comma> ; holds the locks until killed. As the real one it opens its reviewer beside each conversation
# (a lock with no file, its id with an f in front, 0.3 s after); -<id>: not for that one; @<s>: waits. NOG=1: none (the shared server's).
cat > "$T/fake.pl" <<'X'
use Fcntl qw(:flock); my ($ready, $home, $ids) = @ARGV; my @h; syscall(157, 4, 0, 0, 0, 0) if $ENV{SHY};   # SHY: what stands in /proc for it is closed to others
sub take { my $f = "$home/thread-writer-locks/$_[0].lock"; if (open my $s, "+<", $f) { unlink $f if flock $s, LOCK_EX | LOCK_NB; close $s }   # left by a kill: made anew, as Codex sweeps it
	open my $l, ">>", $f or die; flock $l, LOCK_EX; push @h, $l }
for (split /,/, $ids) { if (/^@(.*)/) { select undef, undef, undef, $1; next }
	my $bare = s/^-//; take($_); if (!$bare && !$ENV{NOG}) { select undef, undef, undef, 0.3; take("f" . substr($_, 1)) } }
open my $r, '>', $ready; close $r; sleep 600;
X
n=0
id() { printf '%08d-0000-4000-8000-000000000000' "$1"; }
window() { # <folder> <ids> [VAR=value...]  ; WORD=<a word of its command line>
	d=$1 ids=$2; shift 2; n=$((n+1)); nog=; [ "$WORD" != app-server ] || nog=1; ( cd "$d" && exec env -u CLAUDE_COMM_AGENT CODEX_HOME="$CH" NOG="$nog" "$@" bash -c 'exec -a /x/bin/codex perl "$@"' - "$T/fake.pl" "$T/ready.$n" "$CH" "$ids" $WORD ) & KIDS+=($!); LAST=$!
	i=0; while [ ! -e "$T/ready.$n" ] && [ $i -lt 300 ]; do sleep 0.05; i=$((i+1)); done; [ -e "$T/ready.$n" ] || { bad=$((bad+1)); echo "✗ a false window did not start in $d"; }; }
shut() { kill "$LAST" 2>/dev/null; wait "$LAST" 2>/dev/null; }
talk() { # <id> <cwd> <source json> <line...> : a conversation's file
	f="$CH/sessions/2027/01/rollout-2027-01-02T00-00-00-$1.jsonl"; printf '{"type":"session_meta","payload":{"id":"%s","cwd":"%s","originator":"codex-tui","source":%s}}\n' "$1" "$2" "$3" > "$f"; shift 3; for l in "$@"; do printf '%s\n' "$l" >> "$f"; done; }
B='{"type":"event_msg","payload":{"type":"task_started"}}'; D='{"type":"event_msg","payload":{"type":"task_complete"}}'; A='{"type":"event_msg","payload":{"type":"turn_aborted"}}'
BR=
bridge() { nobridge; flock -n "$P/.comm/bridge/$1.lock" sleep 600 & BR=$!; KIDS+=($BR); i=0; while ! pgrep -P "$BR" > /dev/null && [ $i -lt 100 ]; do sleep 0.02; i=$((i+1)); done; }   # as the service holds it
nobridge() { [ -z "$BR" ] || { pkill -P "$BR"; wait "$BR" 2>/dev/null; BR=; }; }
ask() { # <title> <agent> <wanted state> <wanted code> [a word the line must hold]
	o=$(cd / && node "$STATE" "$P" "$2" --json 2>&1); c=$?; s=$(printf '%s' "$o" | sed -n 's/.*"state":"\([a-z]*\)".*/\1/p')
	if [ "$s" = "$3" ] && [ "$c" = "$4" ] && case "$o" in *"$5"*) true;; *) false;; esac; then ok=$((ok+1)); else bad=$((bad+1)); echo "✗ $1: wanted $3 $4 « $5 », got $c: $o"; [ -z "$FAST" ] || exit 1; fi; }

# ---- a Codex
I=$(id 1); bridge one
ask "no window" one ferme 12
talk "$I" "$P/one" '"cli"' "$B" "$D"; window "$P/one" "$I"; W0=$LAST
ask "its turn is over" one repos 0
printf 'const fs = require("fs"), real = fs.readFileSync; let n = 0\nfs.readFileSync = (f, ...a) => f === "/proc/locks" && ++n %% 3 ? "" : real(f, ...a)\nrequire("module").syncBuiltinESMExports()\n' > "$T/miss.cjs"; export NODE_OPTIONS="--require $T/miss.cjs"; ask "two reads of the kernel's list miss its locks, the third holds them" one repos 0; unset NODE_OPTIONS
ask "the agent beside it has no window" two ferme 12
talk "$I" "$P/one" '"cli"' "$B" "$D" "$B"; ask "a turn runs" one occupe 10
big=$(head -c 700000 /dev/zero | tr '\0' x); talk "$I" "$P/one" '"cli"' "$B" "$D" "$B" "{\"type\":\"response_item\",\"payload\":\"$big\"}" '{"type":"response_item","payload":"it says \"task_complete\""}' '{"type":"response_item","payload":{"type":"task_complete"}}'
ask "a turn runs, its start far from the end, and the words of an end in a text" one occupe 10
talk "$I" "$P/one" '"cli"' "$B" "$A"; ask "stopped with Esc" one attend 11 "Échap"
talk "$I" "$P/one" '"cli"' "$B" '{"type":"event_msg","payload":{"type":"task_complete","error":{"message":"limit reached","codex_error_info":"usage_limit_exceeded"}}}'; ask "its turn failed" one attend 11 "limit reached"
talk "$I" "$P/one" '"cli"' "$B" '{"type":"event_msg","payload":{"type":"task_complete","error":{"message":"x","codex_error_info":"thread_rollback_failed"}}}'; ask "an error that is none" one repos 0
talk "$I" "$P/one" '"cli"'; ask "no turn yet" one attend 11 "bonjour"
rm "$CH/sessions/2027/01/"*; ask "no file yet" one attend 11 '"why":"elle n'"'"'a encore rien fait'
talk "$I" "$P/one" '"cli"' "$B" "$D"; nobridge; ask "its bridge does not run" one attend 11 "ne tourne pas"; bridge one
window "$P/one" "$(id 2)"; talk "$(id 2)" "$P/one" '"cli"' "$B" "$D"; ask "two windows of one name" one attend 11 "2 fen"; shut
window "$P/one" "$(id 2)" CLAUDE_COMM_AGENT=one; talk "$(id 2)" "$P/one" '"cli"' "$B"; ask "two windows, one says its name: that one counts" one occupe 10; shut; kill "$W0"; wait "$W0" 2>/dev/null
window "$P/one" "$I" CLAUDE_COMM_AGENT=two; ask "a window there that says another name" one ferme 12 "se présente comme « two »"; shut
window "$P/one" "$I"; echo '{"named":true}' > "$P/.comm/bridge/one.json"; ask "a window without a name, where the agent's has one" one ferme 12; rm "$P/.comm/bridge/one.json"; shut
window "$P/one/deep" "$I"; ask "a window in a folder below" one repos 0; shut
window "$P/one/three" "$I"; ask "a window in another agent's folder below, on its conversation" one attend 11 "lancée d'un autre dossier"; shut
WORD=execpolicy window "$P/one" "$I"; ask "codex execpolicy is no window" one ferme 12; shut
WORD=queue window "$P/one" "$I"; ask "a codex that is no window" one ferme 12; shut
window "$P/one" "$I,$(id 3)"; talk "$(id 3)" "$P/one" '{"subagent":"x"}' "$B"; ask "a sub-agent's conversation beside" one repos 0
talk "$(id 3)" "$P/one" '"cli"' "$B" "$D"; ask "two conversations of its own" one attend 11 "plusieurs conversations"; shut
window "$P/one" ""; ask "it holds no conversation" one attend 11 "conversation"; W1=$LAST
talk "$(id 4)" "$P/one" '"cli"' "$B" "$D"; WORD=app-server window "$T/elsewhere" "$(id 4)"; ask "the shared server holds it" one repos 0; shut
talk "$(id 4)" "$P/two" '"cli"' "$B" "$D"; WORD=app-server window "$T/elsewhere" "$(id 4)"; ask "the shared server holds another folder's" one attend 11; shut; kill "$W1"; wait "$W1" 2>/dev/null
# the shared server holds its conversation, no window stands in its folder: one elsewhere that holds nothing may be showing it
talk "$I" "$P/one" '"cli"' "$B" "$D"; talk "$(id 4)" "$T/elsewhere" '"cli"' "$B" "$D"; WORD=app-server window "$T/elsewhere" "$I"; W1=$LAST
ask "the shared server, no window at all" one ferme 12
window "$T/elsewhere" ""; ask "the shared server, a window elsewhere that holds nothing" one attend 11 "semble ouverte"; ask "the same, the agent beside" two ferme 12; shut
window "$T/elsewhere" "$(id 4)"; ask "the shared server, a window elsewhere that holds its own" one ferme 12; shut
window "$T/elsewhere" "" CODEX_HOME="$T/none"; ask "the shared server, a window elsewhere with a home of its own" one ferme 12; shut
window "$P/one" "" CLAUDE_COMM_AGENT=two; ask "the shared server, another's window in its folder" one ferme 12 "se présente comme « two »"; shut; kill "$W1"; wait "$W1" 2>/dev/null
WORD=app-server window "$T/elsewhere" "$I,$(id 4)"; W1=$LAST; window "$T/elsewhere" ""; ask "the shared server, the window elsewhere shows the server's other conversation" one ferme 12; shut; kill "$W1"; wait "$W1" 2>/dev/null
window "$T/elsewhere" ""; ask "a window elsewhere that holds nothing, and no conversation of ours anywhere" one ferme 12; shut
mkdir -p "$P/one/own/.comm"; echo '{}' > "$P/one/own/.comm/config.json"; window "$P/one/own" "$I"; ask "a folder below that is a project of its own" one ferme 12; shut; rm -rf "$P/one/own"
bridge boss; talk "$I" "$P" '"cli"' "$B" "$D"; window "$P" "$I"; ask "the leader, at the root" boss repos 0; ask "a window at the root is not an agent's" one ferme 12; shut
mkdir -p "$P/nobody"; window "$P/nobody" "$I"; ask "a window in nobody's folder, on the leader's conversation" boss attend 11 "lancée d'un autre dossier"; shut
bridge one; other=$T/other-home; mkdir -p "$other/thread-writer-locks"; cp -r "$CH/sessions" "$other/"; talk "$I" "$P/one" '"cli"' "$B" "$D"
n=$((n+1)); ( cd "$P/one" && exec env CODEX_HOME="$other" bash -c 'exec -a codex perl "$@"' - "$T/fake.pl" "$T/ready.$n" "$other" "$I" ) & KIDS+=($!); LAST=$!; i=0; while [ ! -e "$T/ready.$n" ] && [ $i -lt 100 ]; do sleep 0.05; i=$((i+1)); done
ask "a window with a home of its own, which the bridge does not read" one attend 11 "ailleurs que dans ~/.codex"; shut
talk "$I" "$T/elsewhere" '"cli"' "$B" "$D"; window "$P/one" "$I"; ask "it shows a conversation born elsewhere" one attend 11 "ailleurs"; shut
talk "$I" "$P/one" '"cli"' "$B" "$D"; sed -i 's/"codex-tui"/"codex_exec"/' "$CH/sessions/2027/01/"*"$I"*; window "$P/one" "$I"; ask "a conversation begun by codex exec" one attend 11 "ailleurs"; shut
talk "$I" "$P/one" '"cli"' "$B" "$D"; window "$P/one" "$I"; f2="$CH/sessions/2027/01/rollout-2027-01-02T01-00-00-$I.jsonl"; cp "$CH/sessions/2027/01/"*"T00-00-00-$I.jsonl" "$f2"; printf '%s\n' "$B" >> "$f2"; touch -d '+1 second' "$f2"
ask "two files of one conversation: the newest counts" one occupe 10; rm "$f2"
now=$(date +%s%3N); iso() { date -u -d "@$(( (now - $1 * 1000) / 1000 ))" +%Y-%m-%dT%H:%M:%S.000Z; }
kept() { printf '%s' "$1" > "$P/.comm/bridge/one.json"; }
old="{\"timestamp\":\"$(iso 900)\",\"type\":\"event_msg\",\"payload\":{\"type\":\"task_complete\"}}"; talk "$I" "$P/one" '"cli"' "$B" "$old"
kept "{\"failed\":{\"at\":$((now-300000)),\"why\":\"limit\",\"next\":$((now+900000))}}"; ask "a failure the bridge keeps" one attend 11 "« limit »"
kept "{\"failed\":{\"at\":$((now-300000)),\"why\":\"limit\",\"next\":$((now-1000))}}"; ask "a failure the bridge keeps, its wait over" one repos 0
kept "{\"failed\":{\"at\":$((now-300000)),\"why\":\"limit\",\"next\":$((now+800000000))}}"; ask "a wait of nine days: a clock gone back holds nothing" one repos 0
out() { kept "{\"out\":[{\"at\":\"$(iso 600)\",$1}]}"; }; G="\"gave\":[{\"id\":\"$I\"}]"
out "\"queuedAt\":$((now-600000)),$G"; ask "a letter given ten minutes ago, never seen" one attend 11 "pas encore arrivé"; o=$(node "$STATE" "$P" one --json | jq -r .mail.n); [ "$o" = 1 ] && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ a letter given and not seen counts as not read: $o"; }
out "\"queuedAt\":$((now-600000)),\"seenAt\":$((now-599000)),$G"; ask "the same, seen" one repos 0; o=$(node "$STATE" "$P" one --json | jq -r .mail.n); [ "$o" = 0 ] && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ a letter seen counts no more: $o"; }
out "\"queuedAt\":$((now-20000)),$G"; ask "a letter given 20 seconds ago" one occupe 10 "vient de lui être donné"
out "\"queuedAt\":$((now-7200000)),$G"; ask "a letter given two hours ago: given up" one repos 0
out "\"queuedAt\":$((now-600000)),\"gave\":[{\"id\":\"$(id 9)\"}]"; ask "a letter given to a conversation closed since" one repos 0
talk "$I" "$P/one" '"cli"' "$B" "$D"; out "\"queuedAt\":$((now-600000)),$G"; ask "its turn has just ended: the letter is about to be read" one occupe 10 "vient de lui être donné"
out "\"tries\":2"; ask "Codex refuses the letter" one attend 11 "refuse"
many() { printf '{"hours":{"toCodex":['; seq -s, "$1" | sed "s/[0-9][0-9]*/$((now-($2)))/g" | tr -d '\n'; printf ']}}'; }
kept "$(many 20 60000)"; ask "20 messages in the hour" one attend 11 "trop"; kept "$(many 19 60000)"; ask "19 messages in the hour" one repos 0
kept "$(many 80 7200000)"; ask "80 messages in the day" one attend 11 "trop"; kept "$(many 79 7200000)"; ask "79 messages in the day" one repos 0; kept "$(many 90 90000000)"; ask "90 messages, of the day before" one repos 0
kept "$(many 25 -60000)"; ask "25 messages counted in the future: a clock gone back" one repos 0
kept "$(many 20 600000)"; ask "20 in the hour: when the next go is said" one attend 11 "partent le $(date -d "@$(( (now + 3000000) / 1000 ))" '+%d/%m à %H:%M')"
# its mail, by file, whoever holds it
files() { o=$(cd / && node "$STATE" "$P" "$2" --json | jq -c '.mail|[.n,.files]'); [ "$o" = "$3" ] && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ $1: wanted $3, got $o"; [ -z "$FAST" ] || exit 1; }; }
mkdir -p "$P/.comm/inbox/one" "$P/.comm/delivered"; printf '{"ref":"a.md","refPath":"two/a.md"}' > "$P/.comm/inbox/one/1.json"; printf '{"ref":"b.md","refPath":"b.md"}' > "$P/.comm/delivered/2.json"
kept '{}'; files "a letter in its box" one "[1,[\"$P/two/a.md\"]]"
cp "$P/.comm/inbox/one/1.json" "$P/.comm/delivered/"; kept '{"taking":["1.json","2.json"]}'; files "the bridge is taking two, one read in the box and moved since: counted once" one "[2,[\"$P/two/a.md\",\"$P/b.md\"]]"; rm "$P/.comm/inbox/one/1.json"
ln -s gone "$P/.comm/inbox/one/2.json"; kept '{"taking":["2.json"]}'; files "listed in the box, moved before it was read" one "[1,[\"$P/b.md\"]]"; rm "$P/.comm/inbox/one/2.json"
kept '{}'; echo '{"note":"x"}' > "$P/.comm/inbox/one/4.json"; files "a letter that says no file" one "[1,[null]]"; rm "$P/.comm/inbox/one/4.json"
out "\"queuedAt\":$((now-20000)),$G,\"text\":\"Ta lettre n'est PAS partie\""; files "the bridge's own word is no letter" one "[0,[]]"
out "\"queuedAt\":$((now-20000)),$G,\"about\":[{\"from\":\"boss\",\"file\":\"$P/c.md\"}]"; files "in Codex's queue, by the coming bridge" one "[1,[\"$P/c.md\"]]"
out "\"queuedAt\":$((now-20000)),$G,\"text\":\"x\\n  • from 'boss' (x)\\n    read: ../d.md   (relative to you) — y\""; files "in Codex's queue, by bridge 4.2" one "[1,[\"$P/d.md\"]]"
out "\"queuedAt\":$((now-20000)),$G"; files "in the queue, no file said" one "[1,[null]]"; kept '{}'
echo '[' > "$P/.comm/inbox/one/3.json"; files "a letter nobody can read" one "[1,[null]]"; chmod 000 "$P/.comm/inbox/one"; files "a box nobody can read" one "[null,null]"; ask "a box nobody can read: nothing says it will wake" one inconnu 13 "boîte aux lettres"; chmod 755 "$P/.comm/inbox/one"; rm -r "$P/.comm/inbox" "$P/.comm/delivered"
echo '[' > "$P/.comm/bridge/one.json"; ask "a state of the bridge nobody can read" one repos 0; rm "$P/.comm/bridge/one.json"; shut
bridge boss; talk "$I" "$P" '"cli"' "$B" "$D"; window "$P" "$I"; printf '%s' "$(many 39 60000)" > "$P/.comm/bridge/boss.json"; ask "a leader has 40 in the hour" boss repos 0
printf '%s' "$(many 40 60000)" > "$P/.comm/bridge/boss.json"; ask "40 messages in the hour to the leader" boss attend 11 "trop"; rm "$P/.comm/bridge/boss.json"; shut; bridge one
talk "$I" "$P/one" '"cli"' "$B" "$D"; SHY=1 window "$P/one" "$I"; ask "a window whose folder cannot be read" one inconnu 13 "pas tous"; shut
conf '{"cl":"claude","*":"codex"}'; sed -i 's|"two":"two"|"two":7|' "$P/.comm/config.json"; window "$P/one" "$I"; ask "a roster that breaks the reading" one inconnu 13 "pas pu"; shut; conf '{"*":"codex","cl":"claude"}'
# ---- the reviewer Codex opens beside each conversation (a lock with no file, born just after): every window above holds one
J=$(id 5); sfile() { echo "$CH/sessions/2027/01/rollout-2027-01-02T00-00-00-$1.jsonl"; }
reviewed() { g="f$(echo "$1" | cut -c2-)"; talk "$g" "$P/one" '{"subagent":{"other":"guardian"}}' "$B" "$D"; }   # its file after a first review
bridge one; talk "$I" "$P/one" '"cli"' "$B" "$D"; rm -f "$(sfile "$J")"; GI="f$(echo "$I" | cut -c2-)"
window "$P/one" "$I"; ask "a window at rest and its reviewer with no file" one repos 0; shut
rm "$(sfile "$I")"; window "$P/one" "$I"; ask "a window with no turn yet and its reviewer: not one that moves" one attend 11 '"why":"elle n'"'"'a encore rien fait'; shut; talk "$I" "$P/one" '"cli"' "$B" "$D"
window "$P/one" "$I,-$J"; ask "one each: a lock born just after the reviewer, before its own is there" one attend 11 "plusieurs conversations"; shut
reviewed "$I"; window "$P/one" "$I,-$J"; ask "a reviewer with its file is still that conversation's: the next lock counts" one attend 11 "plusieurs conversations"; shut
# a reviewer with its file takes its own conversation first: a new one born before it, or at its instant, is not taken for a reviewer
window "$P/one" "-$I,@0.05,-$J,@0.05,-$GI"; ask "a reviewer with its file: a new one born before it counts" one attend 11 "plusieurs conversations"
printf 'const fs = require("fs"), real = fs.statSync\nfs.statSync = (f, ...a) => { const s = real(f, ...a); if (/\\/00000005-[^/]*\\.lock$/.test(String(f))) s.birthtimeMs = real(String(f).replace(/[^/]*$/, "%s.lock")).birthtimeMs; return s }\nrequire("module").syncBuiltinESMExports()\n' "$GI" > "$T/tie2.cjs"
NODE_OPTIONS="--require $T/tie2.cjs" ask "a reviewer with its file: a new one born at its instant counts" one attend 11 "plusieurs conversations"; shut
window "$P/one" "-$I,@0.05,-$GI"; ask "  (control) without the new one: at rest" one repos 0; shut
K=$(id 7); GK="f$(echo "$K" | cut -c2-)"; talk "$K" "$P/one" '{"subagent":{"thread_spawn":{"depth":1}}}' "$B" "$D"; reviewed "$K"
window "$P/one" "$I,@0.05,-$K,@0.05,-$J,@0.05,-$GK"; ask "a sub-agent's reviewer with its file: a new one born before it counts" one attend 11 "plusieurs conversations"
sed "s/$GI/$GK/" "$T/tie2.cjs" > "$T/tie3.cjs"; NODE_OPTIONS="--require $T/tie3.cjs" ask "a sub-agent's reviewer with its file: a new one born at its instant counts" one attend 11 "plusieurs conversations"; shut
window "$P/one" "$I,@0.05,-$K,@0.05,-$GK"; ask "  (control) the sub-agent alone: at rest" one repos 0; shut; rm "$(sfile "$K")" "$(sfile "$GK")"
# after a /clear the one that was left is held a minute: the word is to wait, before closing anything
window "$P/one" "$I,-$J"; ask "several: wait two minutes first" one attend 11 "attendez deux minutes"; shut
# a file the bus or a window wrote is opened only if it is a plain one: a pipe would hold the answer for ever. <title> <code wanted, or any> <args>
quick() { t=$1 w=$2; shift 2; o=$(cd / && timeout 5 node "$STATE" "$@" 2>&1); c=$?; if [ $c != 124 ] && { [ "$w" = any ] || [ $c = "$w" ]; }; then ok=$((ok+1)); else bad=$((bad+1)); echo "✗ $t: got $c (124 = no answer in 5 s): $o"; [ -z "$FAST" ] || exit 1; fi; }
mkdir -p "$P/.comm/inbox/one"; mkfifo "$P/.comm/inbox/one/pipe.json"; quick "a pipe for a letter" any "$P" one --json; case "$o" in *'"n":1'*) ok=$((ok+1));; *) bad=$((bad+1)); echo "✗ the pipe is still counted as a letter: $o";; esac; rm "$P/.comm/inbox/one/pipe.json"
mv "$P/.comm/bridge" "$T/bridge.kept"; mkdir "$P/.comm/bridge"; mkfifo "$P/.comm/bridge/one.json"; quick "a pipe for the bridge's state" any "$P" one --json; rm -r "$P/.comm/bridge"; mv "$T/bridge.kept" "$P/.comm/bridge"
mkdir -p "$T/piped/.comm"; mkfifo "$T/piped/.comm/config.json"; quick "a pipe for the roster" 2 "$T/piped" one --json; rm -r "$T/piped"
window "$P/one" "-$GI,-$J"; ask "a reviewer whose conversation is gone explains none" one attend 11 '"why":"elle n'"'"'a encore rien fait'; shut; rm "$(sfile "$GI")"
window "$P/one" "-$I,@5.3,-$J"; ask "a lock born more than 5 s after counts" one attend 11 "plusieurs conversations"; shut
window "$P/one" "-$J,@0.05,-$I"; ask "a lock born before is no reviewer" one attend 11 "plusieurs conversations"; shut
printf 'const fs = require("fs"), real = fs.statSync\nfs.statSync = (f, ...a) => { const s = real(f, ...a), m = /^(.*\\/)(00000005|f0000001)-[^/]*\\.lock$/.exec(String(f)); if (m) s.birthtimeMs = real(m[1] + "%s.lock").birthtimeMs + 300; return s }\nrequire("module").syncBuiltinESMExports()\n' "$I" > "$T/tie.cjs"
rm -f "$(sfile "$GI")"   # neither of the two with no birth apart has a file: a reviewer that has its own takes its conversation first
window "$P/one" "$I,-$J"; export NODE_OPTIONS="--require $T/tie.cjs"; ask "a lock born at the same instant as the reviewer: neither explains the other" one attend 11 "plusieurs conversations"; unset NODE_OPTIONS; shut
window "$P/one" "-$I"; W1=$LAST; window "$P/one" "-$J"; ask "another process's lock, born just after: two windows" one attend 11 "2 fen"; shut; kill "$W1"; wait "$W1" 2>/dev/null
printf 'const fs = require("fs"), real = fs.statSync\nfs.statSync = (f, ...a) => { const s = real(f, ...a); if (String(f).endsWith(".lock")) s.birthtimeMs = 0; return s }\nrequire("module").syncBuiltinESMExports()\n' > "$T/nobirth.cjs"
window "$P/one" "$I"; NODE_OPTIONS="--require $T/nobirth.cjs" ask "no birth time to read: the reviewer counts" one attend 11 "plusieurs conversations"; ask "  (control) read: at rest" one repos 0; shut
WORD=app-server window "$T/elsewhere" "$I,-$J"; W1=$LAST; window "$P/one" ""; ask "the shared server: a lock born just after counts there" one attend 11; shut; kill "$W1"; wait "$W1" 2>/dev/null
WORD=app-server window "$T/elsewhere" "$I"; W1=$LAST; window "$P/one" ""; ask "  (control) alone there" one repos 0; shut; kill "$W1"; wait "$W1" 2>/dev/null

# a Claude leads: the root's window reads for an agent that has none
conf '{"one":"codex","two":"codex"}'; talk "$I" "$P" '"cli"' "$B" "$D"; window "$P" "$I"; ask "a Claude leads: the window at the root reads for it, and it is said" one repos 0 "est fermée ; la fenêtre ChatGPT ouverte à la racine"; W1=$LAST
window "$P/one" ""; ask "the same, its own window open with nothing in it" one repos 0 "est ouverte, mais aucun message n'y arrive encore"; shut; kill "$W1"; wait "$W1" 2>/dev/null
window "$P/one" "$I"; ask "a Claude leads: its own window shows a conversation of the root: nothing to say" one repos 0 '"why":""'; shut
talk "$I" "$P/two" '"cli"' "$B" "$D"; window "$P/two" "$I"; ask "a Claude leads: another agent's window alone" one ferme 12; shut; conf '{"*":"codex","cl":"claude"}'
conf '{"one":"codex","two":"codex"}'; talk "$I" "$P/one" '"cli"' "$B" "$D"; talk "$(id 3)" "$P/one" '"cli"' "$B" "$D"; window "$P" "$I,$(id 3)"; ask "a Claude leads: the window at the root holds two conversations of its own" one attend 11 "plusieurs conversations"; shut; rm "$CH/sessions/2027/01/"*"$(id 3)"*; conf '{"*":"codex","cl":"claude"}'
inside() { ( cd / && bwrap --ro-bind / / --unshare-pid --as-pid-1 --proc /proc --dev /dev node "$STATE" "$P" "$1" --json ); }
say() { printf '{"agents":{"cl":{"pids":[%s],"turns":[%s]}}}' "$1" "$2" > "$P/.comm/said"; }
say '' ''; bwrap --ro-bind / / --unshare-pid --as-pid-1 --proc /proc true 2>/dev/null || { bad=$((bad+1)); echo "✗ no bwrap here: the sandbox's arms are not played"; }
for a in one cl; do o=$(inside $a); c=$?; [ $c = 13 ] && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ in Codex's sandbox, $a: wanted 13, got $c: $o"; }; done

o=$(cd / && bwrap --ro-bind / / --dev-bind /proc /proc --tmpfs /proc/1 node "$STATE" "$P" cl --json); c=$?; [ $c = 13 ] && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ where /proc hides the others' processes: wanted 13, got $c: $o"; }

# ---- a Claude
say '' ''; ask "a Claude with no session" cl ferme 12
o=$(cd / && node "$STATE" "$P" cl --bus "$P/.comm/bin" --json 2>&1); c=$?; case "$c $o" in "13 "*'"state":"inconnu"'*) ok=$((ok+1));; *) bad=$((bad+1)); echo "✗ no bus is run for a Claude with --bus: got $c: $o"; [ -z "$FAST" ] || exit 1;; esac
say 7 '{"pid":7,"state":"idle"}'; ask "a Claude at rest" cl repos 0
say 7 '{"pid":7,"state":null,"status":"shell","why":"its runtime says shell"}'; ask "at rest, a command behind" cl repos 0
say 7 '{"pid":7,"state":"busy"}'; ask "a Claude that works" cl occupe 10
say 7 '{"pid":7,"state":null,"waiting":true,"why":"x"}'; ask "a dialog is open" cl attend 11 "question"
say 7 '{"pid":7,"state":null,"why":"no record of it"}'; ask "a session that says nothing" cl inconnu 13 "no record"; ask "the same, in words" cl inconnu 13 "ne dit pas"
say 7,8 '{"pid":7,"state":"idle"},{"pid":8,"state":"busy"}'; ask "two sessions, one works" cl occupe 10
say 7,8 '{"pid":7,"state":"idle"},{"pid":8,"state":"idle"}'; ask "two sessions at rest" cl repos 0 "une seule"
say 7,8 '{"pid":7,"state":"idle"},{"pid":8,"state":null,"waiting":true,"why":"x"}'; ask "one at rest, a dialog in the other" cl attend 11 "question"
say 7 '{"pid":7,"state":"idle"}'; export CLAUDE_COMM_AGENT=zz; ask "asked from a session of its own name" cl repos 0; unset CLAUDE_COMM_AGENT
mkdir -p "$P/.comm/inbox/cl"; echo '{}' > "$P/.comm/inbox/cl/a.json"; echo x > "$P/.comm/inbox/cl/a.tmp"; ask "a letter in its box is counted" cl repos 0 '"mail":{"n":1,"oldest":"20'; rm -r "$P/.comm/inbox"; ask "no letter" cl repos 0 '"mail":{"n":0,"oldest":null,"files":[]}'
echo 'not json' > "$P/.comm/said"; ask "the bus does not answer" cl inconnu 13

# ---- refusals, the roster, the program
say 7 '{"pid":7,"state":"idle"}'
ref() { o=$(node "$STATE" "${@:2}" 2>&1); c=$?; [ $c = 2 ] && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ $1: wanted 2, got $c: $o"; }; }
ref "no argument"; ref "a name that is not there" "$P" ghost; ref "a name every object has" "$P" toString; ref "no project" "$T/none" one; ref "a folder without a bus" "$T/elsewhere" one; ref "a word too many" "$P" one two; ref "an unknown option" "$P" one --al; ref "no agent named" "$P"; ref "an agent without a letter" "$P" ""; ref "the roster and an agent" "$P" one --all
o=$(node "$STATE" "$P" --all --json); c=$?; [ $c = 0 ] && [ "$(printf '%s' "$o" | jq -r 'map(.agent+"="+.state)|join(" ")')" = "boss=ferme one=ferme two=ferme three=ferme cl=repos" ] && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ the roster: $c $o"; }
conf '"codex"'; ask "a program nobody can read" one inconnu 13 program

# ---- the scratch folder's own refusal looks ABOVE the folder too, for either witness of a bus
mkdir -p "$T/s1/.comm" "$T/s1/a/b" "$T/s2/.comm/bin" "$T/s2/a" "$T/s3/a"; echo '{}' > "$T/s1/.comm/config.json"; : > "$T/s2/.comm/bin/comm.mjs"
scr() { o=$(sh "$H/test-scratch.sh" "$2" TMPDIR 2>&1); c=$?; [ "$c$o" = "$3" ] || { [ "$3" = 2 ] && case "$c$o" in "2Scratch folder inside a bus project."*) :;; *) false;; esac; } && ok=$((ok+1)) || { bad=$((bad+1)); echo "✗ scratch, $1: wanted $3, got $c: $o"; }; }
scr "two levels under a config" "$T/s1/a/b" 2; scr "under a bus program alone" "$T/s2/a" 2; scr "the project itself" "$T/s1" 2; scr "a plain folder" "$T/s3/a" 0
echo "state: $ok good, $bad bad"; [ $bad = 0 ]
