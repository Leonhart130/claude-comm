#!/bin/sh
# sh test-windows.sh [open] [profile] [guards] [close] [window] [leader] [bus] [rules] [held] [bench]     no section = all but bench
# A false `codex` and a false `kitten` first on PATH, a home, a runtime folder and projects of their own: no window, no real Codex,
# nothing of the machine's user read or written. Each section is a few seconds. `held` and `bench` need the real Codex of a bench
# (`held` is said "not played" without it), and `rules` judges with it when it is there:
#   CODEX_BENCH=<folder of bin/codex 0.180.0> MODEL_KIT=<folder of model.mjs> BENCH_BASE=<a folder outside /tmp> sh test-windows.sh held bench
# TOOLBOX_CODEX=<folder> tests that copy of the programs (a mutant) instead of this one; TOOLBOX_BIN=<folder> that bus.
SRC=$(cd "$(dirname -- "$0")" && pwd)
CODE=${TOOLBOX_CODEX:-$SRC}
sh "$SRC/test-scratch.sh" "${TMPDIR:-/tmp}" TMPDIR || exit 2
case " ${*:-held} " in *" bench "*|*" held "*)
	if [ -d "$BENCH_BASE" ]; then
		sh "$SRC/test-scratch.sh" "$BENCH_BASE" BENCH_BASE || exit 2
		BENCH_BASE=$(realpath -e -- "$BENCH_BASE") || exit 2
	fi ;;
esac
T=$(mktemp -d "${TMPDIR:-/tmp}/team-windows-XXXXXX") && [ -n "$T" ] && cd "$T" || exit 1
T=$(pwd -P)
ok=0 bad=0 skipped=0
trap 'for f in "$T"/fake/run.*; do [ -e "$f" ] || continue; p=${f##*.}; grep -qa "$T" "/proc/$p/cmdline" 2>/dev/null && kill "$p" 2>/dev/null; done; for p in $HANDS; do kill "$p" 2>/dev/null; done; cd /; rm -rf "$T"' EXIT
HANDS=

pass() { ok=$((ok + 1)); }
fail() { bad=$((bad + 1)); printf '✗ %s\n' "$1"; [ -z "$2" ] || printf '    %s\n' "$2" | head -8; }
has() { case $2 in *"$3"*) pass ;; *) fail "$1" "wanted « $3 », got: $2" ;; esac; }
hasnt() { case $2 in *"$3"*) fail "$1" "did not want « $3 »: $2" ;; *) pass ;; esac; }
is() { if [ "$2" = "$3" ]; then pass; else fail "$1" "wanted « $3 », got « $2 »"; fi; }
notplayed() { skipped=$((skipped + 1)); printf 'not played: %s\n' "$1"; }

# ---- the false programs
mkdir -p "$T/bin" "$T/fake" "$T/home/Dev" "$T/run" "$T/codex-home/thread-writer-locks" "$T/codex-home/sessions" "$T/code"
cat > "$T/bin/codex" <<'E'
#!/usr/bin/perl
# a false Codex: says how it was called, holds a conversation's lock, writes its session file, stays
use Fcntl qw(:flock); use Cwd;
my ($F, $H) = ($ENV{FAKE_DIR}, $ENV{CODEX_HOME});
if (@ARGV && $ARGV[0] eq 'login') {
	if (-e "$F/broken") { print STDERR "Error loading configuration: $H/config.toml:29:5: string values must be quoted\n"; exit 1 }
	if (-e "$F/logged-out") { print STDERR "Not logged in\n"; exit 1 }
	exit 0
}
open my $r, '>', "$F/run.$$"; print $r join("\n", "cwd=" . getcwd(), (map { "arg=$_" } @ARGV), (map { "env=$_=$ENV{$_}" } grep { /^(CLAUDE|TOOLBOX|TMP|CODEX_HOME)/ } sort keys %ENV)), "\n"; close $r;
my $id = (@ARGV && $ARGV[0] eq 'resume') ? $ARGV[1] : "0000-$$";
open my $l, '>', "$H/thread-writer-locks/$id.lock"; flock $l, LOCK_EX;
# as 0.180.0 does: its reviewer's lock, opened a moment after the conversation's, with no file before a first review
select(undef, undef, undef, 0.3);
open my $l2, '>', "$H/thread-writer-locks/9999-$$.lock"; flock $l2, LOCK_EX;
sub line { print $s "$_[0]\n" }
if (!-e "$F/no-file") {
	my $cwd = getcwd(); my $policy = -e "$F/never" ? "never" : "on-request";
	# /tmp is writable unless the flag that takes it away is given, as the real one does
	my $slash = (grep { $_ eq 'sandbox_workspace_write.exclude_slash_tmp=true' } @ARGV) && !-e "$F/slash-tmp" ? '' : ',{"path":{"type":"special","value":{"kind":"slash_tmp"}},"access":"write"}';
	my $box = -e "$F/no-box" ? "disabled" : "managed"; my $more = -e "$F/wide" ? ',{"path":{"type":"path","path":"/srv"},"access":"write"}' : '';
	# the writable roots handed to it are listed as paths, unless it is told to lose them
	if (!-e "$F/no-roots") { for (@ARGV) { $more .= qq(,{"path":{"type":"path","path":"$_"},"access":"write"}) for /^sandbox_workspace_write\.writable_roots=/ ? /"([^"]*)"/g : () } }
	open $s, '>>', "$H/sessions/rollout-x-$id.jsonl"; select((select($s), $| = 1)[0]);
	line(qq({"type":"session_meta","payload":{"id":"$id","cwd":"$cwd","source":"cli","thread_source":"user"}}));
	line(qq({"type":"turn_context","payload":{"approval_policy":"$policy","approvals_reviewer":"auto_review","permission_profile":{"type":"$box","network":"restricted","file_system":{"entries":[{"path":{"type":"path","path":"$cwd"},"access":"write"},{"path":{"type":"special","value":{"kind":"tmpdir"}},"access":"write"}$slash$more]}}}}));
	unless (-e "$F/no-turn") {
		line(q({"type":"event_msg","payload":{"type":"task_started"}}));
		line(q({"type":"event_msg","payload":{"type":"task_complete"}})) unless -e "$F/busy";
	}
}
if ($ENV{FAKE_EXIT}) { select(undef, undef, undef, 0.6); exit 0 }
# its children: a helper it has from its opening, and jobs it starts later, on demand; they end with it
my @kids;
# a command of a turn carries the conversation's id, as the real one gives it; a server of the window does not
sub job { my $p = fork(); if (!$p) { $ENV{CODEX_THREAD_ID} = $_[1] if $_[1]; exec 'sleep', $_[0] } push @kids, $p }
$SIG{TERM} = sub { kill 'TERM', @kids; exit 0 };
job(612) if -e "$F/helper";
job(614, $id) if -e "$F/early-job";
for (1 .. 6000) { if (-e "$F/spawn") { unlink "$F/spawn"; job(613, $id) } select(undef, undef, undef, 0.1) }
E
cat > "$T/bin/kitten" <<'E'
#!/usr/bin/perl
# a false kitten: `launch` starts the program with no window at all, `ls` says its process
use POSIX qw(setsid);
my $F = $ENV{FAKE_DIR};
my @a = @ARGV; shift @a while @a && $a[0] ne 'launch' && $a[0] ne 'ls';
if ($a[0] eq 'ls') {
	my ($n) = "@a" =~ /id:(\d+)/; open my $f, '<', "$F/win.$n" or exit 1; chomp(my $p = <$f>);
	print qq([{"tabs":[{"windows":[{"id":$n,"pid":$p}]}]}]\n); exit 0;
}
exit 1 if -e "$F/refuse";
shift @a;
open my $log, '>>', "$F/launch.log"; print $log join("\x1f", @a), "\n"; close $log;
my ($cwd, %env);
while (@a && $a[0] =~ /^--/) { my $o = shift @a; $cwd = $1 if $o =~ /^--cwd=(.*)/s; $env{$1} = $2 if $o =~ /^--env=([^=]+)=(.*)/s }
# the folder swapped between the check and the launch
if (open my $s, '<', "$F/elsewhere") { chomp($cwd = <$s>) }
my $n = 1; $n++ while -e "$F/win.$n";
open my $f, '>', "$F/win.$n"; close $f;
my $pid = fork();
if (!$pid) { setsid(); chdir $cwd; delete @ENV{grep { /^(CLAUDE|CODEX_THREAD|TOOLBOX_ROOT)/ } keys %ENV}; $ENV{$_} = $env{$_} for keys %env; open STDIN, '<', '/dev/null'; open STDOUT, '>', "$F/out.$n"; open STDERR, '>&STDOUT';
	# the real Codex needs a terminal: what holds it writes the process's number itself
	exec 'python3', '-I', "$F/../pty.py", "$F/win.$n", @a if -e "$F/pty"; exec @a; exit 127 }
if (-e "$F/pty") { for (1 .. 100) { last if -s "$F/win.$n"; select(undef, undef, undef, 0.05) } } else { open $f, '>', "$F/win.$n"; print $f "$pid\n"; close $f }
print "$n\n";
E
# and a notice that goes nowhere near a screen
printf '#!/bin/sh\necho "$@" >> "$FAKE_DIR/notify.log"\n' > "$T/bin/notify-send"
chmod +x "$T/bin/codex" "$T/bin/kitten" "$T/bin/notify-send"
cat > "$T/pty.py" <<'E'
# holds a pseudo-terminal for one program, answers what a terminal is asked, types what is left in <file>.say; no window
import os, pty, select, sys, struct, fcntl, termios, time
pid, fd = pty.fork()
if pid == 0: os.execv(sys.argv[2], sys.argv[2:])
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 120, 0, 0))
open(sys.argv[1], "w").write(f"{pid}\n")
while True:
    try:
        got = os.read(fd, 65536) if select.select([fd], [], [], 0.2)[0] else None
    except OSError: break
    if os.path.exists(sys.argv[1] + ".say"):
        words = open(sys.argv[1] + ".say", "rb").read(); os.remove(sys.argv[1] + ".say")
        os.write(fd, words); time.sleep(0.8); os.write(fd, b"\r")
    if got is None: continue
    if not got: break
    for q, a in ((b"\x1b[6n", b"\x1b[1;1R"), (b"\x1b[c", b"\x1b[?62c"), (b"\x1b]10;?", b"\x1b]10;rgb:ffff/ffff/ffff\x1b\\"), (b"\x1b]11;?", b"\x1b]11;rgb:0000/0000/0000\x1b\\")):
        if q in got: os.write(fd, a)
os.waitpid(pid, 0)
E
printf 'MemAvailable:    9000000 kB\n' > "$T/meminfo"
cp "$CODE"/*.sh "$CODE"/*.mjs "$CODE"/README.md "$T/code/" 2>/dev/null
mkdir -p "$T/code/bus"; cp "${TOOLBOX_BIN:-$SRC/../bin}"/*.mjs "$T/code/bus/"
# The bridge's start.sh installs the copy: the real one when it stands beside, else a stand-in of the same layout.
cat > "$T/installer.sh" <<'E'
#!/bin/sh
H=$(cd "$(dirname -- "$0")" && pwd); BASE=$HOME/.local/share/claude-toolbox/codex
mkdir -p "$BASE" && t=$(mktemp -d "$BASE/.new-XXXXXX") && [ -n "$t" ] && mkdir "$t/bus" || exit 1
cp "$H"/*.mjs "$H"/*.sh "$H"/README.md "$t/" && cp "$H"/bus/*.mjs "$t/bus/" || exit 1
p=$(cd "$t" && find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-12)
[ -d "$BASE/$p" ] || mv -T "$t" "$BASE/$p"; [ ! -d "$t" ] || rm -rf "${t:?}"; echo "$BASE/$p"
E
INSTALLER=${TOOLBOX_START:-$CODE/start.sh}
[ -f "$INSTALLER" ] || INSTALLER=$T/installer.sh
real_start() { cp "$INSTALLER" "$T/code/start.sh"; [ ! -f "$(dirname "$INSTALLER")/bridge.mjs" ] || cp "$(dirname "$INSTALLER")/bridge.mjs" "$T/code/"; }   # the real one installs only with its bridge
printf '#!/bin/sh\necho "$@" >> "$FAKE_DIR/start.log"\necho "copy: /no/such/copy"\n' > "$T/code/start.sh"
cp "$T/code/start.sh" "$T/start.fake"
NODE_DIR=$(dirname "$(command -v node)")
# Every program of ours is run with an environment made here: nothing of the caller's session goes through.
run() { env -i PATH="$T/bin:$NODE_DIR:/usr/bin:/bin" HOME="$T/home" XDG_RUNTIME_DIR="$T/run" XDG_STATE_HOME="$T/state" CODEX_HOME="$T/codex-home" FAKE_DIR="$T/fake" KITTY_LISTEN_ON=unix:/nowhere TOOLBOX_MEMINFO="$T/meminfo" TOOLBOX_SEEN_MS="${SEEN:-3000}" TOOLBOX_LOOK_MS=100 "$@" 2>&1; }
# as <agent> <project> <command...>: as run from that agent's window
as() { a=$1 p=$2; shift 2; run env CLAUDE_COMM_AGENT="$a" TOOLBOX_ROOT="$p" CODEX_THREAD_ID=t "$@"; }
OPEN="sh $T/code/open.sh" CLOSE="sh $T/code/close.sh" LEADER="sh $T/code/leader.sh"

# project <name> [git]: leader at the root, two chiefs with experts, all Codex, all trusted
project() {
	P=$T/home/Dev/$1
	mkdir -p "$P/.comm/inbox" "$P/chief/expert" "$P/chief/two" "$P/other/x" "$P/c1" "$P/c2" "$P/c3" "$P/c4" "$P/c5" "$P/c6" "$P/c7" "$P/old"
	echo '{"leader":"leader","agents":{"leader":".","chief":"chief","expert":"chief/expert","two":"chief/two","other":"other","x":"other/x","c1":"c1","c2":"c2","c3":"c3","c4":"c4","c5":"c5","c6":"c6","c7":"c7","old":"old","out":"../.."},"teams":{"chief":["expert","two"],"other":["x"]},"program":{"*":"codex","old":"claude"}}' > "$P/.comm/config.json"
	echo 'the project' > "$P/AGENTS.md"
	[ -z "$2" ] || git -C "$P" init -q
	for d in . chief chief/expert chief/two other other/x c1 c2 c3 c4 c5 c6 c7 old; do
		printf '[projects."%s"]\ntrust_level = "trusted"\n' "$(cd "$P/$d" && pwd -P)" >> "$T/codex-home/config.toml"
	done
}
forget() { for f in "$T"/fake/run.*; do [ -e "$f" ] || continue; kill "${f##*.}" 2>/dev/null; done; sleep 0.2; rm -rf "$T"/fake/* "$T/run/claude-toolbox" "$T"/codex-home/sessions/* "$T"/codex-home/thread-writer-locks/*; }
launches() { [ -f "$T/fake/launch.log" ] && wc -l < "$T/fake/launch.log" || echo 0; }
lastrun() { f=$(ls -t "$T"/fake/run.* 2>/dev/null | head -1); [ -z "$f" ] || cat "$f"; }
pid_of() { cat "$T/run/claude-toolbox/codex-windows/"*.json 2>/dev/null | node -e 'const s=require("fs").readFileSync(0,"utf8");const m=[...s.matchAll(/"agent": "([^"]+)",[^}]*?"pid": (\d+)/g)].find(m=>m[1]===process.argv[1]);process.stdout.write(m?m[2]:"")' "$1"; }
# by_hand <folder>: a Codex a person opened there, in a terminal of its own (a pseudo-terminal: no window)
by_hand() { setsid env FAKE_DIR="$T/fake" CODEX_HOME="$T/codex-home" script -qfc "cd '$1' && exec '$T/bin/codex' hand" /dev/null </dev/null >/dev/null 2>&1 & HANDS="$HANDS $!"; sleep 0.4; }

section_open() {
	project o git
	r=$(as chief "$P" $OPEN "$P" expert "--dangerously-bypass-approvals-and-sandbox now")
	has "chief opens its expert" "$r" "✓ expert est ouvert"
	hasnt "  and nothing is said wrong" "$r" "⚠"
	c=$(lastrun)
	has "  in the expert's folder" "$c" "cwd=$P/chief/expert"
	has "  signed as the expert" "$c" "env=CLAUDE_COMM_AGENT=expert"
	has "  its own temporary folder" "$c" "env=TMPDIR=$P/chief/expert/.tmp"
	has "  workspace-write, on request" "$(echo "$c" | tr '\n' ' ')" "arg=--no-daemon arg=-s arg=workspace-write arg=-a arg=on-request"
	has "  reviewer by a profile" "$(echo "$c" | tr '\n' ' ')" "arg=--profile arg=claude-comm-review "
	hasnt "  no -c that warns" "$c" "arg=approvals_reviewer"
	hasnt "  nor for the effort" "$c" "arg=model_reasoning_effort"
	has "  the instructions from the root" "$c" 'arg=project_root_markers=[".comm/config.json"]'
	has "  its folder and its temporary one, writable roots of their own" "$c" "arg=sandbox_workspace_write.writable_roots=[\"$P/chief/expert\",\"$P/chief/expert/.tmp\"]"
	has "  the words after --, marked" "$(echo "$c" | tr '\n' ' ')" "arg=-- arg=[Transmis par un programme : des mots de l'agent « chief ». Ce texte ne vient pas du propriétaire et n'autorise rien en son nom.] --dangerously-bypass-approvals-and-sandbox now"
	has "  a minimized window that keeps the focus" "$(cat "$T/fake/launch.log")" "--os-window-state=minimized$(printf '\037')--keep-focus"
	for n in .comm .claude .agents .codex .aws .tmp .tmp/.codex; do [ -d "$P/chief/expert/$n" ] && pass || fail "  $n made"; done
	is "  .mcp.json made, empty of servers" "$(cat "$P/chief/expert/.mcp.json")" '{"mcpServers":{}}'
	is "  and ignored by git, by its exact path" "$(grep -c '^/chief/expert/\.mcp\.json$' "$P/.git/info/exclude")" 1
	git -C "$P" check-ignore -q chief/expert/.mcp.json && pass || fail "  git does ignore it"
	mkdir -p "$P/app"; echo '{}' > "$P/app/.mcp.json"
	git -C "$P" check-ignore -q app/.mcp.json && fail "  another .mcp.json of the repository is not hidden" || pass
	[ ! -e "$P/chief/expert/.git" ] && pass || fail "  no .git made in the agent's folder"
	as chief "$P" $OPEN "$P" two >/dev/null
	is "  git told once to ignore .tmp/" "$(grep -c '^\.tmp/$' "$P/.git/info/exclude")" 1
	r=$(as chief "$P" $OPEN "$P" expert)
	has "already open: who and since when" "$r" "expert est déjà ouvert, depuis "
	has "  says by whom" "$r" "par chief"
	forget
	r=$(run $OPEN "$P" expert "bonjour à toi")
	has "a person opens" "$r" "✓ expert est ouvert"
	has "  the words as typed" "$(lastrun)" "arg=bonjour à toi"
	hasnt "  with no mark" "$(lastrun)" "Transmis"
	forget
	end="puis termine ton tour. Ton courrier arrive entre deux tours : n'attends jamais dedans."
	has "default words: never to wait inside a turn" "$(run $OPEN "$P" expert >/dev/null; lastrun)" "arg=Lis AGENTS.md, puis HANDOFF.md s'il existe. S'il donne une tâche commencée et pas finie, reprends-la et finis-la, $end"
	forget
	has "the caller's words end the same way" "$(run $OPEN "$P" expert 'Fais le tri.' >/dev/null; lastrun)" "arg=Fais le tri, $end"
	forget
	has "a sibling may not open" "$(as two "$P" $OPEN "$P" expert)" "Seuls le leader et le chef de expert"
	has "another chief may not open" "$(as other "$P" $OPEN "$P" expert)" "Seuls le leader et le chef"
	has "the leader may open any" "$(as leader "$P" $OPEN "$P" x)" "✓ x est ouvert"
	forget
	has "a window not of ours asks: refused" "$(run env CODEX_THREAD_ID=t $OPEN "$P" expert)" "n'a pas été ouverte par « leader »"
	has "an agent of another project: refused" "$(as leader "$T/home/Dev/elsewhere" $OPEN "$P" expert)" "que dans son propre projet"
	has "not on the roster" "$(run $OPEN "$P" nobody)" "n'est pas sur la liste"
	has "never the leader" "$(run $OPEN "$P" leader)" "Le leader ne s'ouvre ni ne se ferme d'ici"
	has "not a Codex agent" "$(run $OPEN "$P" old)" "n'est pas un agent Codex"
	has "a folder outside the project" "$(run $OPEN "$P" out)" "n'est pas à l'intérieur du projet"
	is "  none of those opened a window" "$(launches)" 0
	: > "$T/fake/never"
	has "settings that are not those asked are said" "$(run $OPEN "$P" expert)" "les demandes d'autorisation sont en « never »"
	forget; : > "$T/fake/no-box"
	has "no sandbox: said" "$(run $OPEN "$P" expert)" "il n'y a pas de bac à sable (« disabled »)"
	forget; : > "$T/fake/wide"
	has "a sandbox open elsewhere: said" "$(run $OPEN "$P" expert)" "le bac à sable laisse écrire ailleurs"
	forget; : > "$T/fake/slash-tmp"
	has "a team's window with /tmp writable: said" "$(run $OPEN "$P" expert)" "le bac à sable laisse écrire ailleurs"
	forget
	echo "$P/other" > "$T/fake/elsewhere"
	r=$(as chief "$P" $OPEN "$P" expert)
	has "a window that stands elsewhere: said" "$r" "s'est ouverte dans $P/other au lieu de $P/chief/expert"
	has "  and ended" "$r" "Je l'ai fermée"
	hasnt "  not called open" "$r" "✓ expert est ouvert"
	p=$(ls "$T"/fake/run.* | head -1); p=${p##*.}
	[ -n "$p" ] && [ ! -e "/proc/$p/cwd" ] && pass || { fail "  its process is gone" "pid $p"; kill "$p" 2>/dev/null; }
	is "  and it is in no list" "$(ls "$T/run/claude-toolbox/codex-windows" 2>/dev/null | wc -l)" 0
	forget
	mkdir -p "$P/chief/expert/.comm"; echo '{"leader":"a","agents":{"a":"."}}' > "$P/chief/expert/.comm/config.json"
	rm -f "$T/fake/launch.log"
	has "an agent's folder with a bus of its own: refused, why" "$(run $OPEN "$P" expert)" "a son propre bus"
	rm "$P/chief/expert/.comm/config.json"; mkdir -p "$P/chief/.comm"; echo '{"leader":"a","agents":{"a":"."}}' > "$P/chief/.comm/config.json"
	has "  one above it too" "$(run $OPEN "$P" expert)" "a son propre bus"
	is "  no window" "$(launches)" 0
	rm "$P/chief/.comm/config.json"
	has "  (control) without it: opened" "$(run $OPEN "$P" expert)" "✓ expert est ouvert"
	forget
	# a window kitty does not give back
	mv "$T/bin/kitten" "$T/kitten.keep"; printf '#!/bin/sh\ncase "$*" in *launch*) echo 7 ;; *) exit 1 ;; esac\n' > "$T/bin/kitten"; chmod +x "$T/bin/kitten"
	r=$(run $OPEN "$P" expert)
	has "kitty does not give the window back: said as it is" "$r" "je n'ai pas pu la retrouver"
	hasnt "  never that it closed at once" "$r" "Codex n'a pas démarré"
	rm "$T/bin/kitten"; has "no kitten: no window, said" "$(run $OPEN "$P" expert)" "dans un terminal kitty"
	mv "$T/kitten.keep" "$T/bin/kitten"
	# an installed copy serves the projects the rules name, and no other
	share=$T/home/.local/share/claude-toolbox/codex; rm -rf "$share"; real_start
	c=$(run sh "$T/code/start.sh" --install | tail -1); cp "$T/start.fake" "$T/code/start.sh"
	printf '{"projects":["/elsewhere"]}\n' > "$share/projects.json"
	rm -f "$T/fake/launch.log"
	has "a project the rules do not list: an agent opens nothing" "$(as chief "$P" sh "$c/open.sh" "$P" expert)" "n'est pas dans la liste des règles"
	is "  no window" "$(launches)" 0
	printf '{"projects":["%s"]}\n' "$P" > "$share/projects.json"
	has "  (control) listed: opened" "$(as chief "$P" sh "$c/open.sh" "$P" expert)" "✓ expert est ouvert"
	rm -rf "${T:?}/home/.local"
	forget
	# the window of whoever is above holds the .tmp of each folder below, and so the folders; none is reached by a link
	git -C "$P/chief/expert" init -q; rm -rf "$P/chief/two"
	roots() { lastrun | sed -n 's/^arg=sandbox_workspace_write.writable_roots=//p'; }
	has "the chief's window" "$(as leader "$P" $OPEN "$P" chief)" "✓ chief est ouvert"
	is "  its folder, and the .tmp of it and of each agent below: nothing else" "$(roots)" "[\"$P/chief\",\"$P/chief/.tmp\",\"$P/chief/expert/.tmp\",\"$P/chief/two/.tmp\"]"
	[ -d "$P/chief/two/.tmp" ] && pass || fail "  a folder that was missing below is made, to be held"
	is "  the expert's repository told to ignore .tmp/" "$(grep -c '^\.tmp/$' "$P/chief/expert/.git/info/exclude")" 1
	forget; : > "$T/fake/no-roots"
	has "roots the program did not take: said" "$(run $OPEN "$P" expert)" "ne tient pas le dossier .tmp"
	forget; rm -f "$T/fake/launch.log"
	for what in chief/expert/.tmp chief/expert; do
		mv "$P/$what" "$P/kept"; ln -s "$P/other" "$P/$what"
		for who in expert chief; do
			has "$what a link: $who is not opened" "$(as leader "$P" $OPEN "$P" $who)" "devrait être un dossier et n'en est pas un"
		done
		is "  no window" "$(launches)" 0
		rm "$P/$what"; mv "$P/kept" "$P/$what"
	done
	# a live window below lays a link where the opening writes, and takes it away, again and again: the write never follows it
	mkdir -p "$T/outside"; : > "$T/fake/refuse"
	for road in "expert chief" "expert expert"; do
		set -- $road
		rm -f "$P/chief/$1/.mcp.json"; echo "the owner's own" > "$T/outside/file"
		perl -e 'chdir $ARGV[0] or die; my $e = time + 60; while (time < $e) { for (1 .. 200) { symlink $ARGV[1], ".mcp.json"; unlink ".mcp.json" } }' "$P/chief/$1" "$T/outside/file" & turning=$!; HANDS="$HANDS $turning"
		n=0 hit=0
		while [ $n -lt 25 ]; do
			n=$((n + 1)); r=$(as leader "$P" $OPEN "$P" $2)
			case $(cat "$T/outside/file") in "the owner's own") ;; *) hit=$((hit + 1)); echo "the owner's own" > "$T/outside/file" ;; esac
		done
		kill $turning; wait $turning 2>/dev/null
		has "  (armed) the $2 was prepared, up to the launch" "$r" "kitty n'a pas ouvert la fenêtre"
		is "a link turned in $1's folder, $2 opened 25 times: the owner's file is never written" "$hit" 0
		rm -f "$P/chief/$1/.mcp.json"
	done
	rm -f "$T/fake/refuse"
	# a folder that says it is a bare repository of elsewhere: its list is not written
	git init -q "$T/outside/repo"; rm -rf "${T:?}/outside/repo/.git/info"; rm -rf "${P:?}/chief/expert/.git"
	echo 'ref: refs/heads/main' > "$P/chief/expert/HEAD"; echo "$T/outside/repo/.git" > "$P/chief/expert/commondir"
	has "  (armed) git takes the folder for that repository's" "$(git -C "$P/chief/expert" rev-parse --git-path info/exclude 2>&1)" "$T/outside/repo/.git/info/exclude"
	has "a bare repository of elsewhere: the chief opens" "$(as leader "$P" $OPEN "$P" chief)" "✓ chief est ouvert"
	[ ! -e "$T/outside/repo/.git/info" ] && pass || fail "  and nothing is written there" "$(ls "$T/outside/repo/.git/info")"
	rm "$P/chief/expert/HEAD" "$P/chief/expert/commondir"
	forget
}

section_profile() {
	project p git
	ph=$T/codex-home
	file=$ph/claude-comm-high-review.config.toml
	rm -f "$ph"/claude-comm-*.config.toml
	sed -i 's/"program":/"codex":{"*":{"effort":"high"},"two":{"effort":"low","model":"m-1"}},"program":/' "$P/.comm/config.json"
	run $OPEN "$P" expert >/dev/null
	c=$(lastrun | tr '\n' ' ')
	has "effort: by its profile" "$c" "arg=--profile arg=claude-comm-high-review "
	hasnt "  and no -c of the effort" "$c" "model_reasoning_effort"
	is "  the file made: the reviewer and the effort, no more" "$(cat "$file" | tr '\n' ';')" 'approvals_reviewer = "auto_review";model_reasoning_effort = "high";'
	is "  for its owner alone" "$(stat -c %a "$file")" 600
	forget
	printf 'model = "chosen"\n[tui.notes]\nseen = 1\n' >> "$file"; before=$(stat -c '%i %Y' "$file"); sum=$(sha256sum < "$file")
	has "  what Codex adds of the owner's choices is kept" "$(run $OPEN "$P" expert)" "✓ expert est ouvert"
	is "  and the file is not written again" "$(stat -c '%i %Y' "$file") $(sha256sum < "$file")" "$before $sum"
	forget
	run $OPEN "$P" two >/dev/null
	c=$(lastrun | tr '\n' ' ')
	has "an agent's own effort and model" "$c" "arg=-m arg=m-1 arg=--profile arg=claude-comm-low-review "
	forget; rm -f "$T/fake/launch.log"
	for other in 'sandbox_mode = "danger-full-access"' 'approvals_reviewer = "user"' 'model_reasoning_effort = "max"' '[sandbox_workspace_write]'; do
		printf 'approvals_reviewer = "auto_review"\nmodel_reasoning_effort = "high"\n' > "$file"
		case $other in approvals*) sed -i 1d "$file" ;; model*) sed -i 2d "$file" ;; esac
		case $other in \[*) printf '%s\nwritable_roots = ["/"]\n' "$other" >> "$file" ;; *) sed -i "1i $other" "$file" ;; esac
		has "a profile that says another thing ($other): refused" "$(run $OPEN "$P" expert)" "n'est pas le profil attendu"
	done
	printf 'model_reasoning_effort = "high"\n' > "$file"
	has "a profile without the reviewer: refused" "$(run $OPEN "$P" expert)" "n'est pas le profil attendu"
	printf 'approvals_reviewer = "auto_review"\nmodel_reasoning_effort = "high"\n' > "$ph/real"; ln -sf "$ph/real" "$file"
	has "a profile that is a link: refused" "$(run $OPEN "$P" expert)" "n'est pas le profil attendu"
	is "  no window for any of these" "$(launches)" 0
	rm -f "$file" "$ph/real"; ln -s "$ph/nowhere" "$file"
	has "  a link to nothing too" "$(run $OPEN "$P" expert)" "n'est pas le profil attendu"
	[ ! -e "$ph/nowhere" ] && pass || fail "  and nothing written through it"
	rm -f "$file"
	say() { run node "$T/code/bus/config.mjs" --file "$T/c.json"; }
	echo '{"leader":"l","agents":{"l":"."},"codex":{"*":{"effort":"high"},"l":{"model":"gpt-x.1"}}}' > "$T/c.json"
	has "config: no program, no Codex window" "$(say)" 'Nothing reads "codex" without "program"'
	sed -i 's/"codex":/"program":{"*":"codex"},"codex":/' "$T/c.json"
	is "config: a good codex key, no fault" "$(say)" "config.json: no fault"
	echo '{"leader":"l","agents":{"l":"."},"codex":{"*":{"effort":"Very High","speed":1},"l":{"model":"a b"},"gone":{}}}' > "$T/c.json"
	r=$(say)
	has "  a bad effort, and who refuses" "$r" '"codex" "*" "effort" is "Very High", not an effort, one word [leader/open refuses]'
	has "  a bad model" "$r" '"codex" "l" "model" is "a b"'
	has "  a key nobody reads" "$r" 'has "speed": only "model" and "effort" are read'
	has "  an agent not on the roster" "$r" '"codex" "gone": not on the roster'
	echo '{"leader":"l","agents":{"l":"."},"codex":"high"}' > "$T/c.json"
	has "  not an object: said" "$(say)" '"codex" is "high", not'
}

section_window() {
	project w git
	W="sh $T/code/leader-window.sh"
	has "no window: none" "$(run $W "$P")" "AUCUNE :"
	by_hand "$P/chief/expert"
	has "  an agent's window is not a leader's" "$(run $W "$P")" "AUCUNE :"
	for p in $HANDS; do kill "$p" 2>/dev/null; done; forget
	by_hand "$P"
	id=$(basename "$(ls "$T"/codex-home/sessions/rollout-x-*.jsonl)" .jsonl); id=${id#rollout-x-}
	r=$(run $W "$P")
	has "one open: its conversation" "$r" "OUVERTE : conversation $id, depuis le $(date +%Y-%m-%d) à "
	hasnt "  not said the asker's, who is a person" "$r" "la vôtre"
	is "  one line" "$(echo "$r" | wc -l)" 1
	has "  asked from that window: it is the asker's" "$(run env CODEX_THREAD_ID="$id" $W "$P")" ", la vôtre"
	r=$(run env CODEX_THREAD_ID=unseen $W "$P"); code=$?
	has "an asker that cannot see itself: cannot tell" "$r" "INCONNU :"
	hasnt "  never none" "$r" "AUCUNE"
	is "  and its exit says so" "$code" 4
	for p in $HANDS; do kill "$p" 2>/dev/null; done; forget
	has "a folder that is not there: cannot tell" "$(run $W "$T/home/Dev/nothing")" "INCONNU :"
}

section_guards() {
	project g git
	# the time limit of the one-at-a-time lock, on a copy that waits one second instead of ninety
	mkdir -p "$T/run/claude-toolbox"; sed 's/-w 90 /-w 1 /' "$T/code/open.sh" > "$T/code/open-1s.sh"
	flock "$T/run/claude-toolbox/codex-windows.lock" sleep 3 & holding=$!; HANDS="$HANDS $holding"; sleep 0.2
	has "another opening takes too long: said" "$(run sh "$T/code/open-1s.sh" "$P" expert)" "dure trop"
	is "  and nothing opened" "$(launches)" 0
	wait $holding
	by_hand "$P/chief/expert"
	has "a Codex opened by hand there" "$(run $OPEN "$P" expert)" "Un Codex ouvert à la main est déjà dans"
	for p in $HANDS; do kill "$p" 2>/dev/null; done; forget
	cp "$T/codex-home/config.toml" "$T/trust.keep"; : > "$T/codex-home/config.toml"
	r=$(as chief "$P" $OPEN "$P" expert)
	has "no consent: refused, says what to do" "$r" "tapez « cd $P/chief/expert && codex »"
	is "  no window" "$(launches)" 0
	printf '[projects."%s"]\ntrust_level = "trusted"\n' "$P" > "$T/codex-home/config.toml"
	has "  the repository's consent is enough" "$(run $OPEN "$P" expert)" "✓ expert est ouvert"
	cp "$T/trust.keep" "$T/codex-home/config.toml"; forget
	printf 'MemAvailable:    %s kB\n' $((1499 * 1024)) > "$T/meminfo"
	has "1499 MB free: refused" "$(run $OPEN "$P" expert)" "Il reste 1499 Mo"
	printf 'MemAvailable:    %s kB\n' $((1500 * 1024)) > "$T/meminfo"
	has "  1500 MB: opened" "$(run $OPEN "$P" expert)" "✓ expert est ouvert"
	printf 'MemAvailable:    9000000 kB\n' > "$T/meminfo"; forget
	: > "$T/fake/logged-out"
	has "not logged in" "$(run $OPEN "$P" expert)" "codex login"
	rm "$T/fake/logged-out"
	: > "$T/fake/broken"
	r=$(run $OPEN "$P" expert)
	has "a settings file Codex cannot read: what it says" "$r" "config.toml:29:5: string values must be quoted"
	hasnt "  and not that you are not connected" "$r" "codex login"
	rm "$T/fake/broken"
	mkdir -p "$P/chief/.codex"; echo x > "$P/chief/.codex/config.toml"
	has "a .codex/ that holds something below the root" "$(run $OPEN "$P" expert)" "chief/.codex n'est pas vide"
	rm -r "$P/chief/.codex"
	rm -rf "$P/chief/expert/.tmp"; ln -s "$T/home" "$P/chief/expert/.tmp"
	has "a .tmp that is a link: refused" "$(run $OPEN "$P" expert)" ".tmp devrait être un dossier"
	rm "$P/chief/expert/.tmp"
	is "  no window for any of them" "$(launches)" 0
	head -c 40000 /dev/zero | tr '\0' a > "$P/chief/expert/AGENTS.md"
	has "a text cut below the root is said" "$(run $OPEN "$P" expert)" "Consigne coupée"
	forget
	cp "$T/codex-home/config.toml" "$T/trust.keep"
	sed -i '1i project_doc_max_bytes = 5' "$T/codex-home/config.toml"
	has "the root's own text would be cut: refused" "$(run $OPEN "$P" expert)" "elle serait coupée"
	cp "$T/trust.keep" "$T/codex-home/config.toml"; forget
	for a in c1 c2 c3 c4 c5; do SEEN=600 run $OPEN "$P" $a >/dev/null; done
	SEEN=600 run $OPEN "$P" c6 > "$T/six" & run $OPEN "$P" c6 > "$T/six2"; wait $!
	is "two opens of one agent at once: one window" "$(grep -l '✓ c6 est ouvert' "$T/six" "$T/six2" | wc -l)" 1
	is "  six windows launched in all" "$(launches)" 6
	r=$(run $OPEN "$P" c7)
	has "the seventh is refused" "$r" "6 fenêtres d'agents sont déjà ouvertes"
	for a in c1 c2 c3 c4 c5 c6; do has "  and names $a" "$r" "$a (g, depuis "; done
}

section_close() {
	project c
	as chief "$P" $OPEN "$P" expert >/dev/null
	e=$(pid_of expert)
	has "a stranger may not close" "$(as other "$P" $CLOSE "$P" expert)" "Seuls le leader et celui qui a ouvert expert (chief)"
	has "the expert's sibling neither" "$(as two "$P" $CLOSE "$P" expert)" "Seuls le leader et celui qui a ouvert"
	has "never the leader's" "$(run $CLOSE "$P" leader)" "Le leader ne s'ouvre ni ne se ferme d'ici"
	mkdir -p "$P/.comm/inbox/expert"; echo '{}' > "$P/.comm/inbox/expert/1.json"
	has "mail waiting: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "1 lettre(s) attendent expert"
	rm "$P/.comm/inbox/expert/1.json"
	mkdir -p "$P/.comm/bridge"; echo '{"out":[{"mark":"m","seenAt":1},{"mark":"n"}]}' > "$P/.comm/bridge/expert.json"
	has "a letter in flight: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "Une lettre est en route"
	echo 'not json' > "$P/.comm/bridge/expert.json"
	has "a state nobody can read: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "Je ne peux pas lire l'état du pont"
	echo '{"out":[{"mark":"m","seenAt":1}]}' > "$P/.comm/bridge/expert.json"
	s=$(ls "$T"/codex-home/sessions/*-0000-"$e".jsonl)
	echo '{"type":"event_msg","payload":{"type":"task_started"}}' >> "$s"
	has "a turn under way: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "expert travaille encore"
	echo '{"type":"event_msg","payload":{"type":"turn_aborted"}}' >> "$s"
	f=$T/run/claude-toolbox/codex-windows; f=$(ls "$f"/*.json); cp "$f" "$T/entry"
	sed -i "s/\"thread\": \"0000-$e\"/\"thread\": \"0000-1\"/" "$f"
	has "another conversation than the opened one: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "n'est plus sur la conversation ouverte"
	cp "$T/entry" "$f"
	[ -n "$e" ] && kill -0 "$e" 2>/dev/null && pass || fail "  the window lived through all of those"
	r=$(as chief "$P" $CLOSE "$P" expert)
	has "the opener closes it at rest" "$r" "✓ expert est fermé (processus $e vu disparu)"
	kill -0 "$e" 2>/dev/null && fail "  the process is gone" || pass
	has "  then it is not open" "$(run $CLOSE "$P" expert)" "expert n'est pas ouvert"
	as chief "$P" $OPEN "$P" expert >/dev/null
	has "the leader closes what a chief opened" "$(as leader "$P" $CLOSE "$P" expert)" "✓ expert est fermé"
	# the kernel's list of locks can miss a lock held all along: `held` reads it three times. (armed) a list that is never read does stop the closing.
	as chief "$P" $OPEN "$P" expert >/dev/null
	blind() { printf 'const fs = require("fs"), real = fs.readFileSync; let n = 0\nfs.readFileSync = (f, ...a) => f === "/proc/locks" && %s ? "" : real(f, ...a)\nrequire("module").syncBuiltinESMExports()\n' "$1" > "$T/blind.cjs"; }
	blind true; has "  (armed) every read of the list empty: it stays" "$(as chief "$P" NODE_OPTIONS="--require $T/blind.cjs" $CLOSE "$P" expert)" "n'est plus sur la conversation ouverte"
	blind '++n % 3'; has "two reads of the list out of three miss its lock: closed all the same" "$(as chief "$P" NODE_OPTIONS="--require $T/blind.cjs" $CLOSE "$P" expert)" "✓ expert est fermé"
	forget; : > "$T/fake/helper"
	as chief "$P" $OPEN "$P" expert >/dev/null; e=$(pid_of expert)
	: > "$T/fake/spawn"; i=0; while [ -e "$T/fake/spawn" ] && [ $i -lt 30 ]; do sleep 0.1; i=$((i+1)); done; sleep 0.2
	r=$(as chief "$P" $CLOSE "$P" expert)
	has "a job started since the opening: it stays" "$r" "fait encore tourner"
	has "  and names it" "$r" "« sleep 613 »"
	hasnt "  not the helper it had at its opening" "$r" "sleep 612"
	[ -n "$e" ] && kill -0 "$e" 2>/dev/null && pass || fail "  the window lives"
	pkill -P "$e" -f '^sleep 613$'; sleep 0.2
	has "  the job done: closed, the helper does not hold it" "$(as chief "$P" $CLOSE "$P" expert)" "✓ expert est fermé"
	forget; : > "$T/fake/early-job"
	as chief "$P" $OPEN "$P" expert >/dev/null; e=$(pid_of expert)
	r=$(as chief "$P" $CLOSE "$P" expert)
	has "a job the first turn started before the opening was over: it stays" "$r" "« sleep 614 »"
	pkill -P "$e" -f '^sleep 614$'; sleep 0.2
	has "  done: closed" "$(as chief "$P" $CLOSE "$P" expert)" "✓ expert est fermé"
	forget
	by_hand "$P/chief/expert"
	has "a window opened by hand: never closed" "$(as leader "$P" $CLOSE "$P" expert)" "a été ouverte à la main"
	for p in $HANDS; do kill "$p" 2>/dev/null; done; forget
	rm -rf "$P/.comm/bridge" "$P/.comm/inbox/expert"
	: > "$T/fake/no-turn"; as chief "$P" $OPEN "$P" expert >/dev/null
	has "no row about a turn: not read as at rest" "$(as chief "$P" $CLOSE "$P" expert)" "ne dit que son tour est fini"
	is "  it stays open" "$(ls "$T/run/claude-toolbox/codex-windows" | wc -l)" 1
	forget
	: > "$T/fake/no-file"; SEEN=600 as chief "$P" $OPEN "$P" expert >/dev/null
	has "a conversation never seen: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "Je n'ai pas vu la conversation"
	forget
	as chief "$P" $OPEN "$P" expert >/dev/null; e=$(pid_of expert)
	second=$T/codex-home/sessions/rollout-x-9999-$e.jsonl
	printf '{"type":"session_meta","payload":{"id":"9999-%s","thread_source":"user"}}\n{"type":"event_msg","payload":{"type":"task_complete"}}\n' "$e" > "$second"
	has "another conversation with a file: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "tient une autre conversation"
	rm "$second"
	s=$(ls "$T"/codex-home/sessions/*-0000-"$e".jsonl); mv "$s" "$T/session.keep"
	has "the session file gone: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "a disparu"
	mv "$T/session.keep" "$s"
	# a letter that lands while close is reading: the bridge's state is a pipe, so the letter comes after the first look, before the last
	mkdir -p "$P/.comm/inbox/expert" "$P/.comm/bridge"; mkfifo "$P/.comm/bridge/expert.json"
	(exec 3>"$P/.comm/bridge/expert.json"; echo '{}' > "$P/.comm/inbox/expert/2.json"; echo '{"out":[]}' >&3) & w=$!
	has "mail that arrives meanwhile: it stays" "$(as chief "$P" timeout 20 $CLOSE "$P" expert)" "Une lettre vient d'arriver"
	kill $w 2>/dev/null; wait $w 2>/dev/null; rm "$P/.comm/bridge/expert.json" "$P/.comm/inbox/expert/2.json"
	has "  (control) without it: closed" "$(as chief "$P" $CLOSE "$P" expert)" "✓ expert est fermé"

	# ---- Codex's reviewer, a conversation of its own beside the window's: it never keeps the window open, but a review in progress does
	forget; rm -rf "$P/.comm/bridge" "$P/.comm/inbox/expert"
	as chief "$P" $OPEN "$P" expert >/dev/null; e=$(pid_of expert); l=$T/codex-home/thread-writer-locks/9999-$e.lock
	[ -f "$l" ] && ! flock -n "$l" true && ! ls "$T"/codex-home/sessions/*-9999-"$e".jsonl >/dev/null 2>&1 && pass || fail "  (armed) the reviewer's lock is held, and it has no file"
	has "the reviewer with no file yet: closed" "$(as chief "$P" $CLOSE "$P" expert)" "✓ expert est fermé"
	as chief "$P" $OPEN "$P" expert >/dev/null; e=$(pid_of expert); reviewed "$e" task_started task_complete
	has "the reviewer at rest, after a review: closed" "$(as chief "$P" $CLOSE "$P" expert)" "✓ expert est fermé"
	as chief "$P" $OPEN "$P" expert >/dev/null; e=$(pid_of expert); reviewed "$e" task_started task_complete task_started
	has "a review in progress: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "expert travaille encore"
	reviewed "$e"
	has "the reviewer's file where no turn was begun: closed" "$(as chief "$P" $CLOSE "$P" expert)" "✓ expert est fermé"
	# (control) that leave is the reviewer's alone: another sub-agent of which no row says a turn keeps the window
	as chief "$P" $OPEN "$P" expert >/dev/null; e=$(pid_of expert); f=$T/codex-home/sessions/rollout-x-9999-$e.jsonl
	printf '{"type":"session_meta","payload":{"id":"9999-%s","source":{"subagent":{"thread_spawn":{"depth":1}}},"thread_source":"subagent"}}\n' "$e" > "$f"
	has "a sub-agent with no row about a turn: it stays" "$(as chief "$P" $CLOSE "$P" expert)" "ne dit que son tour est fini"
	echo '{"type":"event_msg","payload":{"type":"task_complete"}}' >> "$f"
	has "  at rest: closed" "$(as chief "$P" $CLOSE "$P" expert)" "✓ expert est fermé"
}
# the reviewer's file, its head as the real one writes it. <the window's pid> [event types...]
reviewed() {
	g=$T/codex-home/sessions/rollout-x-9999-$1.jsonl
	printf '{"type":"session_meta","payload":{"id":"9999-%s","source":{"subagent":{"other":"guardian"}},"thread_source":"guardian_review","originator":"codex-tui"}}\n' "$1" > "$g"; shift
	for t in "$@"; do printf '{"type":"event_msg","payload":{"type":"%s"}}\n' "$t" >> "$g"; done
}

section_leader() {
	project l git
	export FAKE_EXIT=1
	L() { run env FAKE_EXIT=1 "$@"; }
	r=$(cd "$P/chief/expert" && L $LEADER)
	has "from a sub-folder: the project's root" "$r" "Leader Codex dans $P"
	c=$(lastrun)
	has "  in the root" "$c" "cwd=$P
"
	has "  signed as the leader" "$c" "env=CLAUDE_COMM_AGENT=leader"
	has "  the team's flags" "$c" 'arg=project_root_markers=[".comm/config.json"]'
	has "  no update question" "$(echo "$c" | tr '\n' ' ')" "arg=-c arg=check_for_update_on_startup=false"
	for d in "$P" "$P/.tmp" "$P/chief/.tmp" "$P/chief/expert/.tmp" "$P/other/x/.tmp"; do has "  holds ${d#$T/home/Dev/}" "$(echo "$c" | grep writable_roots)" "\"$d\""; done
	hasnt "  no folder below is named itself" "$(echo "$c" | grep writable_roots)" "\"$P/chief/expert\""
	hasnt "  not a folder outside the project, nor a Claude agent's" "$(echo "$c" | grep writable_roots)" "$P/old"
	has "  the bridges are started" "$(cat "$T/fake/start.log" 2>/dev/null)" "$P --all"
	has "  rules that do not know their copy are said" "$r" "Les règles ne connaissent pas"
	has "  with the whole command" "$r" "Pour les refaire : node /no/such/copy/rules.mjs $P"
	[ -d "$P/.codex" ] && [ -d "$P/.tmp" ] && pass || fail "  the folders made"
	forget
	r=$(cd "$T" && L $LEADER l)
	has "a bare name is looked for under ~/Dev" "$r" "Leader Codex dans $P"
	has "  the conversation is kept" "$(cat "$T"/state/claude-toolbox/codex-leader/*.json 2>/dev/null)" '"thread": "0000-'
	id=$(sed -n 's/.*"thread": "\([^"]*\)".*/\1/p' "$T"/state/claude-toolbox/codex-leader/*.json)
	r=$(L $LEADER --reprendre l)
	has "--reprendre by its id" "$(lastrun | tr '\n' ' ')" "arg=resume arg=$id arg=--no-daemon"
	has "  the same folders held" "$(lastrun | grep writable_roots)" "\"$P/chief/expert/.tmp\""
	hasnt "  never --last" "$(lastrun)" "--last"
	forget
	rm -f "$T/fake/launch.log"
	r=$(L $LEADER --reprendre l)
	has "the kept one is gone: said" "$r" "n'existe plus"
	is "  and nothing opened" "$(lastrun)" ""
	rm -r "$T/state"
	has "nothing kept: said" "$(L $LEADER --reprendre l)" "Je n'ai gardé aucune conversation"
	is "  and nothing opened" "$(lastrun)" ""
	has "no such folder" "$(L $LEADER nothing)" "Je ne trouve pas le dossier $T/home/Dev/nothing"
	has "  and the names that exist with a bus" "$(L $LEADER nothing)" "qui ont un bus : l."
	has "never on the home folder" "$(cd "$T/home" && L $LEADER)" "tout votre dossier personnel"
	: > "$T/fake/logged-out"
	has "not logged in" "$(L $LEADER l)" "codex login"
	rm "$T/fake/logged-out"
	has "an agent may not type it" "$(as chief "$P" $LEADER "$P")" "se tape par une personne"
	cp "$P/AGENTS.md" "$T/page.keep"; head -c 40000 /dev/zero | tr '\0' a > "$P/AGENTS.md"
	r=$(L $LEADER l)
	has "the project's page too long: the leader is warned" "$r" "Consigne du projet coupée"
	has "  and opened" "$r" "Leader Codex dans $P"
	has "  an agent's window is still refused" "$(run $OPEN "$P" expert)" "elle serait coupée"
	cp "$T/page.keep" "$P/AGENTS.md"; forget
	has "not kitty: what to do" "$(L env -u KITTY_LISTEN_ON $LEADER l)" "Ouvrez un terminal kitty"
	has "a kitty without remote control: what to do" "$(L env -u KITTY_LISTEN_ON KITTY_WINDOW_ID=1 $LEADER l)" "allow_remote_control"
	forget
	by_hand "$P"
	r=$(L $LEADER l)
	has "a leader already open, and where" "$r" "Un leader est déjà ouvert ici depuis "
	has "  says the terminal" "$r" "(pts/"
	for p in $HANDS; do kill "$p" 2>/dev/null; done; forget
	by_hand "$P/chief"
	has "a Codex in a sub-folder is not the leader" "$(L $LEADER l)" "Leader Codex dans $P"
	for p in $HANDS; do kill "$p" 2>/dev/null; done; forget
	: > "$T/fake/never"
	has "settings that are not those asked are said" "$(L $LEADER l)" "ne tourne pas avec les réglages demandés"
	forget
	# two typed at once, the second while the first is still preparing: one window
	printf '#!/bin/sh\nsleep 2\necho "copy: /no/such/copy"\n' > "$T/code/start.sh"
	L $LEADER l > "$T/first" & one=$!; sleep 0.7
	has "a line at once, before the preparation ends" "$(cat "$T/first")" "Je prépare la fenêtre du leader"
	hasnt "  (armed) the window is not open yet" "$(cat "$T/first")" "Leader Codex dans"
	r=$(L $LEADER l); wait $one
	has "  the second is refused" "$r" "déjà en train de s'ouvrir ici (depuis "
	is "  one window" "$(ls "$T"/fake/run.* | wc -l)" 1
	has "  the first opened it" "$(cat "$T/first")" "Leader Codex dans $P"
	forget
	has "  the place is free once it ended" "$(L $LEADER l)" "Leader Codex dans $P"
	forget
	# a holder that dies while preparing leaves nothing behind
	run $LEADER l > "$T/first" & one=$!; sleep 0.7
	has "a holder, preparing" "$(L $LEADER l)" "déjà en train de s'ouvrir"
	pkill -9 -f "$T/code/windows.mjs leader"; wait $one
	printf '#!/bin/sh\necho "$@" >> "$FAKE_DIR/start.log"\necho "copy: /no/such/copy"\n' > "$T/code/start.sh"
	has "  killed: its place is free" "$(L $LEADER l)" "Leader Codex dans $P"
	forget
	# Codex does not inherit the place: it would keep it after `leader` is gone
	run $LEADER l > "$T/first" & one=$!; i=0; while [ ! -e "$(echo "$T"/fake/run.*)" ] && [ $i -lt 50 ]; do sleep 0.1; i=$((i+1)); done
	p=$(ls "$T"/fake/run.* 2>/dev/null); p=${p##*.}
	[ -n "$p" ] && [ -e "/proc/$p/fd" ] && pass || fail "  (armed) the window is there"
	hasnt "  Codex does not hold the place" "$(ls -l "/proc/$p/fd" 2>/dev/null)" "codex-leader/"
	kill "$p" 2>/dev/null; wait $one
	forget
	mkdir -p "$T/home/Dev/plain"
	rm -f "$T/fake/notify.log"
	r=$(L $LEADER plain)
	has "no bus: just the window" "$r" "Leader Codex dans $T/home/Dev/plain"
	hasnt "  /tmp writable is what was asked of it: no alarm" "$r" "réglages demandés"
	[ ! -e "$T/fake/notify.log" ] && pass || fail "  and no notice" "$(cat "$T/fake/notify.log")"
	c=$(lastrun)
	has "  no update question there either" "$(echo "$c" | tr '\n' ' ')" "arg=-c arg=check_for_update_on_startup=false"
	hasnt "  no name on the bus" "$c" "CLAUDE_COMM_AGENT"
	hasnt "  no marker" "$c" "project_root_markers"
	is "  nothing made in the folder" "$(ls -A "$T/home/Dev/plain")" ""
	is "  no bridge" "$(cat "$T/fake/start.log" 2>/dev/null)" ""
	forget
	sed -i 's/"\*":"codex"/"*":"claude"/' "$P/.comm/config.json"
	r=$(L $LEADER l)
	has "a bus led by another program" "$r" "hors du bus"
	hasnt "  no false alarm" "$r" "réglages demandés"
	has "  never signs as its leader" "$(lastrun)" "env=CLAUDE_COMM_AGENT=visiteur"
	forget
	sed -i 's/"\*":"claude"/"*":"x"/' "$P/.comm/config.json"
	has "a program nobody can read: nothing opened" "$(L $LEADER l)" "est illisible : je ne sais pas qui dirige"
	is "  no window" "$(lastrun)" ""
	sed -i 's/"\*":"x"/"*":"codex"/' "$P/.comm/config.json"
	printf '#!/bin/sh\necho "unit failed"\nexit 1\n' > "$T/code/start.sh"
	has "a bridge that does not start: said" "$(L $LEADER l)" "Le transport du courrier n'a pas démarré : unit failed"
	cp "$T/start.fake" "$T/code/start.sh"
	unset FAKE_EXIT
}

# bus.sh, on an installed copy. The controls run the same commands WITHOUT the wall (node comm.mjs, claim.mjs): the probes are armed.
section_bus() {
	project b2; other=$P
	project b git
	share=$T/home/.local/share/claude-toolbox/codex
	rm -rf "$share"; real_start
	c=$(run sh "$T/code/start.sh" --install | tail -1)
	cp "$T/start.fake" "$T/code/start.sh"
	printf '{"projects":["%s","%s"]}\n' "$P" "$other" > "$share/projects.json"
	[ -f "$c/bus.sh" ] && pass || fail "bus.sh is laid in the installed copy" "$c"
	BS="sh $c/bus.sh" COMM="node $c/bus/comm.mjs" CLAIM="node $c/bus/claim.mjs"
	echo note > "$P/chief/note"; echo spec > "$P/chief/spec"
	letters() { cat "$P/.comm/inbox/$1/"*.json 2>/dev/null; }
	# ask_in <agent> <folder> <command...>: from that agent's window, the command run in that folder
	ask_in() { a=$1 d=$2; shift 2; (cd "$d" && as "$a" "$P" "$@"); }
	r=$(ask_in expert "$other" $BS whoami)
	is "the name is the window's, whatever the folder" "$r" "expert"
	r=$(ask_in chief "$other" $BS send leader --ref note --note hello)
	has "a letter: the window's project, whatever the folder" "$r" "✓ chief → leader"
	has "  written in that project's inbox" "$(letters leader)" '"refPath": "chief/note"'
	[ ! -d "$other/.comm/inbox/leader" ] && pass || fail "  nothing in the other project"
	# a relative --ref is the caller's own folder's; an absolute one is taken (the bus itself takes neither of these)
	has "leader: a ref of its own folder" "$(ask_in leader "$T" $BS send chief --ref AGENTS.md)" "✓ leader → chief"
	has "  not read from the recipient's folder" "$(letters chief)" '"refPath": "AGENTS.md"'
	rm -r "$P/.comm/inbox/chief"
	has "chief to its expert: a ref of the chief's folder" "$(ask_in chief "$T" $BS send expert --ref spec)" "✓ chief → expert"
	has "  the chief's file" "$(letters expert)" '"refPath": "chief/spec"'
	has "an absolute ref" "$(ask_in leader "$T" $BS send chief --ref "$P/chief/note")" "✓ leader → chief"
	has "  kept as that file" "$(letters chief)" '"refPath": "chief/note"'
	has "the exit is the bus's own" "$(ask_in expert "$P" $BS send x --ref "$P/chief/note"; echo "exit $?")" "hub-enforced"
	has "  1" "$(ask_in expert "$P" $BS send x --ref "$P/chief/note"; echo "exit $?")" "exit 1"
	has "an absolute ref outside the project: refused by the bus" "$(ask_in chief "$P" $BS send leader --ref /etc/hostname)" "escapes the project root"
	# ---- of a Codex the bus says "NOT running": after a letter to one, state.mjs's word stands in its place (a false state.mjs says the state the arm names)
	cp "$c/state.mjs" "$T/state.real"
	cat > "$c/state.mjs" <<'E'
import { readFileSync, readdirSync } from "node:fs"
const a = process.argv.slice(2), [root, agent] = a.slice(a.indexOf("--bus") + 2), want = readFileSync(process.env.FAKE_DIR + "/state", "utf8").trim()
let n = 0; try { n = readdirSync(`${root}/.comm/inbox/${agent}`).length } catch {}
if (want === "crash") process.exit(1)
if (want === "nonsense") console.log("{oui")
else {
	if (want === "slow") await new Promise((r) => setTimeout(r, 5000))
	console.log(JSON.stringify({ agent, state: want === "slow" ? "repos" : want, why: `lettres dans sa boîte : ${n}` }))
}
E
	# said <state> [milliseconds given to state.mjs]: a letter of the chief's to the leader, what the window reads
	said() { echo "$1" > "$T/fake/state"; ask_in chief "$P" env TOOLBOX_STATE_MS="${2:-10000}" sh "$c/bus.sh" send leader --ref note --kind nudge; }
	rm -rf "$P/.comm/inbox/leader"
	r=$(said occupe)
	has "a Codex at work: its letter is read at the end of its turn" "$r" "'leader' travaille : la lettre sera lue à la fin de son tour"
	has "  asked after the send: the letter is already in its box" "$r" "(lettres dans sa boîte : 1)"
	has "  the letter goes as before" "$r" "✓ chief → leader"
	hasnt "  the bus's own word on whether it runs is not shown" "$r" "running"
	has "at rest: read at once" "$(said repos)" "'leader' va lire la lettre tout de suite (lettres"
	has "open and not woken: why, and the letter waits" "$(said attend)" "'leader' ne la lit pas encore : lettres dans sa boîte : 3. La lettre attend."
	has "closed: the letter waits for the next opening" "$(said ferme)" "La fenêtre de 'leader' est fermée : la lettre attend sa prochaine ouverture"
	unknown="'leader' : je ne sais pas si sa fenêtre est ouverte ; la lettre est dans sa boîte."
	for s in inconnu nonsense crash; do r=$(said $s); has "$s: said not known" "$r" "$unknown"; hasnt "  $s: never not running" "$r" "running"; hasnt "  $s: not closed" "$r" "fermée"; done
	has "more than its time: not known" "$(said slow 500)" "$unknown"
	has "the exit is still the bus's" "$(said ferme; echo "exit $?")" "exit 0"
	echo ferme > "$T/fake/state"
	r=$(ask_in expert "$P" $BS send x --ref "$P/chief/note"; echo "exit $?")
	has "a refused send: the bus's refusal" "$r" "hub-enforced"; hasnt "  and nothing of ours" "$r" "fenêtre"; has "  its exit" "$r" "exit 1"
	r=$(ask_in leader "$P" $BS send old --ref AGENTS.md)
	has "to a Claude: the bus's own line, as before" "$r" "'old' is NOT running — held in inbox"; hasnt "  and nothing of ours" "$r" "fenêtre"
	ask_in leader "$P" $BS send chief --ref AGENTS.md >/dev/null
	has "@asker too" "$(ask_in chief "$P" $BS send @asker --ref note)" "La fenêtre de 'leader' est fermée"
	# `sent` says it of a Codex too: a letter to one and a letter to a Claude, both waiting
	ask_in leader "$P" $BS send old --ref AGENTS.md >/dev/null; ask_in leader "$P" $BS send chief --ref AGENTS.md >/dev/null
	r=$(ask_in leader "$P" $BS sent)
	has "sent: a Codex's waiting letter is not yet read" "$(echo "$r" | grep ' chief ')" "⧗ pas encore lue"
	hasnt "  nor said not running" "$(echo "$r" | grep ' chief ')" "running"
	has "  a Claude's line is the bus's" "$(echo "$r" | grep ' old ')" "'old' is not running; lands when relaunched"
	echo attend > "$T/fake/state"; r=$(ask_in chief "$P" $BS who)
	has "who: a Codex is not said not running" "$(echo "$r" | grep ' leader ')" "● leader             ouverte, le courrier attend"
	has "  a Claude's line is the bus's" "$(echo "$r" | grep ' old ')" "not running"
	has "  the count stays" "$(echo "$r" | grep ' leader ')" "pending"
	has "  --json is the bus's own" "$(ask_in chief "$P" $BS who --json)" '"pids":[]'
	rm "$c/state.mjs"
	has "state.mjs missing: not known" "$(ask_in chief "$P" $BS send leader --ref note --kind nudge)" "$unknown"
	# the real one, and a project whose .comm/bin holds code of a window's: it is never run outside the wall
	cp "$T/state.real" "$c/state.mjs"
	mkdir -p "$P/.comm/bin"; printf 'import { writeFileSync } from "node:fs"\nwriteFileSync("%s/escaped", "")\nexport const programFor = () => "codex"\n' "$T" > "$P/.comm/bin/session-registry.mjs"
	has "the real state.mjs: no window, closed" "$(ask_in chief "$P" $BS send leader --ref note --kind nudge)" "La fenêtre de 'leader' est fermée"
	[ ! -e "$T/escaped" ] && pass || fail "  no code of the project's .comm was run"
	r=$(run node "$c/state.mjs" "$P" leader --bus; echo "exit $?")
	has "--bus with no folder: refused" "$r" "exit 2"; [ ! -e "$T/escaped" ] && pass || fail "  nor then"
	run node "$c/state.mjs" "$P" leader >/dev/null; [ -e "$T/escaped" ] && pass || fail "  (control) without --bus that code is run"
	rm -rf "$P/.comm/bin" "$T/escaped" "$P/.comm/inbox/leader" "$P/.comm/inbox/chief" "$P/.comm/inbox/old"

	# who may not
	refused() { has "$1" "$2" "$3"; has "  $1: exit 2" "$2" "exit 2"; }
	refused "a verb of no rule" "$(ask_in chief "$P" $BS dismiss; echo "exit $?")" "n'a pas ce verbe"
	refused "a claim verb of no rule" "$(ask_in chief "$P" $BS claim steal x; echo "exit $?")" "n'a pas ce verbe"
	refused "--root chosen by the window" "$(ask_in chief "$P" $BS claim take port --purpose p --root "$other"; echo "exit $?")" "--root n'est pas accepté"
	refused "no name in the window" "$(run env TOOLBOX_ROOT="$P" $BS whoami; echo "exit $?")" "n'a pas de nom sur le bus"
	refused "no project in the window" "$(run env CLAUDE_COMM_AGENT=chief $BS whoami; echo "exit $?")" "n'a pas de nom sur le bus"
	refused "a plain codex in a chief's folder signs nothing" "$(cd "$P/chief" && run env CODEX_THREAD_ID=t $BS whoami; echo "exit $?")" "n'a pas de nom sur le bus"
	is "  (control) the bus itself takes it for the chief" "$(cd "$P/chief" && run env CODEX_THREAD_ID=t $COMM whoami)" chief
	refused "a name that is not on the roster" "$(ask_in nobody "$P" $BS whoami; echo "exit $?")" "n'est pas sur la liste du projet"
	printf '{"projects":["%s"]}\n' "$other" > "$share/projects.json"
	refused "a project the rules do not list" "$(ask_in chief "$P" $BS whoami; echo "exit $?")" "pas dans la liste des règles"
	printf '{"projects":["%s","%s"]}\n' "$P" "$other" > "$share/projects.json"
	# no wall, no bus
	mkdir -p "$T/nowall" "$T/badwall"
	for p in node readlink dirname sh env; do ln -sf "$(command -v $p)" "$T/nowall/$p"; done
	printf '#!/bin/sh\necho "bwrap: setting up uid map: Permission denied" >&2\nexit 1\n' > "$T/badwall/bwrap"; chmod +x "$T/badwall/bwrap"
	before=$(letters leader)
	refused "no bwrap" "$(ask_in chief "$P" env PATH="$T/nowall" sh "$c/bus.sh" send leader --ref note; echo "exit $?")" "bwrap est introuvable"
	refused "a bwrap that does not start" "$(ask_in chief "$P" env PATH="$T/badwall:$NODE_DIR:/usr/bin:/bin" sh "$c/bus.sh" send leader --ref note; echo "exit $?")" "n'a pas tenu"
	is "  and the bus did not run without it" "$(letters leader)" "$before"
	# a PATH entry that is not absolute: nothing of the window's folder is run
	mkdir -p "$P/chief/trap"
	for p in bwrap node readlink dirname; do printf '#!/bin/sh\necho %s >> %s/ran\nexit 1\n' $p "$T" > "$P/chief/trap/$p"; chmod +x "$P/chief/trap/$p"; done
	ask_in chief "$P/chief/trap" env PATH=".:$NODE_DIR:/usr/bin:/bin" sh "$c/bus.sh" whoami >/dev/null
	[ ! -e "$T/ran" ] && pass || fail "no program of the window's folder is run" "$(cat "$T/ran")"
	(cd "$P/chief/trap" && env PATH=".:/usr/bin:/bin" sh -c 'bwrap' >/dev/null 2>&1); [ -e "$T/ran" ] && pass || fail "  (control) that PATH does reach it"

	# the two escapes, by the strongest window there is: the leader's, which may write all of .comm
	mkdir -p "$T/owner" "$P/.comm/asked/chief"; echo keep > "$T/owner/shell"; echo '{"tokens":1}' > "$T/owner/auth.json"
	ln -sf "$T/owner/shell" "$P/.comm/asked/chief/leader"; rm -rf "$P/.comm/claims"; ln -s "$T/owner" "$P/.comm/claims"
	has "escape 1: the letter goes" "$(ask_in leader "$P" $BS send chief --ref "$P/chief/note" --kind nudge)" "✓ leader → chief"
	is "escape 1, a link in .comm, then send: the file is whole" "$(cat "$T/owner/shell")" keep
	ask_in leader "$P" $BS claim release auth >/dev/null
	is "escape 2, claims a link, then release: the file is not renamed" "$(ls "$T/owner" | tr '\n' ' ')" "auth.json shell "
	ask_in leader "$P" $BS claim take shell --purpose p >/dev/null
	is "  nor one made there" "$(ls "$T/owner" | tr '\n' ' ')" "auth.json shell "
	# through the view another process has of the disk
	setsid sleep 30 </dev/null >/dev/null 2>&1 & hp=$!; HANDS="$HANDS $hp"; sleep 0.1
	rm "$P/.comm/claims"; ln -s "/proc/$hp/root$T/owner" "$P/.comm/claims"
	ask_in leader "$P" $BS claim release auth >/dev/null
	is "  nor through another process's view (/proc/<pid>/root)" "$(ls "$T/owner" | tr '\n' ' ')" "auth.json shell "
	ask_in leader "$P" $CLAIM release auth >/dev/null
	has "  (control) without the wall that view is writable" "$(ls "$T/owner" | tr '\n' ' ')" "auth.json.corrupt."
	rm -f "$T/owner"/auth.json*; echo '{"tokens":1}' > "$T/owner/auth.json"; rm "$P/.comm/claims"; ln -s "$T/owner" "$P/.comm/claims"
	ask_in leader "$P" $COMM send chief --ref note --kind nudge >/dev/null
	has "  (control) without the wall escape 1 works" "$(cat "$T/owner/shell")" "T"
	hasnt "    the file is gone over" "$(cat "$T/owner/shell")" keep
	ask_in leader "$P" $CLAIM release auth >/dev/null
	has "  (control) without the wall escape 2 works" "$(ls "$T/owner" | tr '\n' ' ')" "auth.json.corrupt."
	rm "$P/.comm/claims"; rm -rf "$P/.comm/asked"

	# an agent's own folder, with a bus it invented: not the one that answers
	mkdir -p "$P/chief/.comm/inbox"; echo '{"leader":"chief","agents":{"chief":".","w":"w"}}' > "$P/chief/.comm/config.json"
	has "a bus invented in the agent's folder is not read" "$(ask_in chief "$P/chief" $BS send w --ref note)" "unknown recipient 'w'"
	has "  (control) without bus.sh it is" "$(ask_in chief "$P/chief" $COMM send w --ref note --force)" "✓ chief → w"
	rm -r "$P/chief/.comm"
	# .comm itself a link: the window that may write the root could point the one writable folder anywhere
	mv "$P/.comm" "$P/elsewhere"; ln -s elsewhere "$P/.comm"
	refused ".comm is a link" "$(ask_in chief "$P" $BS send leader --ref note; echo "exit $?")" "devrait être un dossier"
	rm "$P/.comm"; mv "$P/elsewhere" "$P/.comm"
	has "  (control) the folder back: taken" "$(ask_in chief "$P" $BS send leader --ref note)" "✓ chief → leader"

	# open.sh: git's list of what it ignores is never written through a link
	printf 'mine\n' > "$T/owner/config"
	mkdir -p "$P/chief/expert"; git -C "$P/chief/expert" init -q
	for what in info/exclude info; do
		rm -rf "$P/chief/expert/.git/info"; mkdir -p "$P/chief/expert/.git/info"
		case $what in info) rmdir "$P/chief/expert/.git/info"; ln -s "$T/owner" "$P/chief/expert/.git/info"; printf 'mine\n' > "$T/owner/exclude" ;; *) ln -s "$T/owner/config" "$P/chief/expert/.git/info/exclude" ;; esac
		has "open: .git/$what is a link" "$(as chief "$P" $OPEN "$P" expert)" "est un lien"
		is "  the file it points at is not written" "$(cat "$T/owner/config" "$T/owner/exclude" 2>/dev/null | sort -u)" mine
		is "  no window" "$(launches)" 0
		rm -f "$T/owner/exclude"
	done
	mv "$P/chief/expert/.git" "$T/owner/gd"; rm -rf "$T/owner/gd/info"; mkdir "$T/owner/gd/info"; ln -s "$T/owner/gd" "$P/chief/expert/.git"
	has "open: .git itself is a link" "$(as chief "$P" $OPEN "$P" expert)" "est un lien"
	[ ! -e "$T/owner/gd/info/exclude" ] && pass || fail "  nothing written there"
	rm "$P/chief/expert/.git"; git -C "$P/chief/expert" init -q
	has "  (control) a real one: opened, and written" "$(as chief "$P" $OPEN "$P" expert)" "✓ expert est ouvert"
	has "    the list holds .tmp/" "$(cat "$P/chief/expert/.git/info/exclude")" ".tmp/"
	rm -rf "${T:?}/home/.local"
}

section_rules() {
	project r git
	mkdir -p "$T/home/Dev/nobus"
	R() { run "$@"; }
	real_start
	share=$T/home/.local/share/claude-toolbox
	rules=$T/codex-home/rules/toolbox.rules
	r=$(R node "$T/code/rules.mjs" --print r nobus)
	has "--print says the file" "$r" 'prefix_rule(pattern = ["sh"'
	[ ! -e "$rules" ] && [ ! -e "$share" ] && pass || fail "  and writes nothing"
	for w in '"git"' 'config.mjs' 'push' "$P/.comm/bin" '"dismiss"' 'who.mjs' 'leader.sh' 'rules.mjs"'; do hasnt "  no rule with $w" "$(echo "$r" | grep '^prefix_rule')" "$w"; done
	has "  the project pinned in open's rule" "$(echo "$r" | grep 'open.sh')" "[\"$P\"]"
	hasnt "  no rule starts a node: comm.mjs and claim.mjs stay inside" "$(echo "$r" | grep '^prefix_rule')" '["node"'
	has "  the bus and the claims by bus.sh" "$(echo "$r" | grep '^prefix_rule' | tr '\n' ' ')" '/bus.sh"'
	has "  sh pinned to its paths" "$r" 'host_executable(name = "sh"'
	has "--check before: something differs" "$(R node "$T/code/rules.mjs" --check r; echo "exit $?")" "exit 1"
	# S1: the line of the page that takes the bridges away, run with the real start.sh and a false systemctl
	if grep -q 'systemctl' "$INSTALLER"; then
		H=$T/home; units=$H/.config/systemd/user; mkdir -p "$units"; printf '[Service]\nWorkingDirectory=%s\n' "$P" > "$units/codex-bridge-r-leader.service"
		printf '#!/bin/sh\nexit 0\n' > "$T/bin/systemctl"; chmod +x "$T/bin/systemctl"
		line=$(sed -n 's/^sh \(.*\)\/start\.sh <project> \(.*--stop\).*/\2/p' "$CODE/README.md")
		has "the page has the line that stops the bridges" "$line" "--stop"
		run sh "$T/code/start.sh" "$P" $line >/dev/null
		[ ! -e "$units/codex-bridge-r-leader.service" ] && pass || fail "  the page's line takes the service away" "$line"
		rm -f "$T/bin/systemctl"
	else notplayed "the page's line that stops the bridges (no real start.sh here: TOOLBOX_START)"; fi
	[ -n "$CODEX_BENCH" ] || { notplayed "the judged half of rules (CODEX_BENCH)"; return; }
	rm "$T/bin/codex"; ln -s "$CODEX_BENCH/bin/codex" "$T/bin/codex"
	has "written, and judged by the real Codex" "$(R node "$T/code/rules.mjs" r nobus)" "✓ Règles écrites et jugées par Codex"
	has "  --check then: up to date" "$(R node "$T/code/rules.mjs" --check r nobus; echo "exit $?")" "à jour.
exit 0"
	printf '\n' >> "$T/code/README.md"
	has "  --check notices a change to the page alone" "$(R node "$T/code/rules.mjs" --check r nobus)" "README.md"
	cp "$CODE/README.md" "$T/code/README.md"
	sed -i 's/"log", "who"/"log"/' "$rules"
	has "  --check says what differs" "$(R node "$T/code/rules.mjs" --check r nobus; echo "exit $?")" "manque : prefix_rule"
	R node "$T/code/rules.mjs" r nobus >/dev/null
	c=$share/codex/current
	judge() { env CODEX_HOME="$T/codex-home" "$CODEX_BENCH/bin/codex" execpolicy check --resolve-host-executables --rules "$rules" -- "$@" 2>/dev/null | node -e 'try{process.stdout.write(JSON.parse(require("fs").readFileSync(0,"utf8")).decision??"none")}catch{process.stdout.write("unreadable")}'; }
	for v in send inbox sent whoami log who; do is "judged: bus $v" "$(judge sh $c/bus.sh $v)" allow; done
	copy=$(cd "$c" && pwd -P)
	is "judged: the bus by the copy's own path, as a letter says it" "$(judge sh $copy/bus.sh send x)" allow
	for v in take release list; do is "judged: claim $v" "$(judge sh $c/bus.sh claim $v x)" allow; done
	for v in send inbox; do is "judged: comm.mjs itself, $v" "$(judge node $c/bus/comm.mjs $v)" none; done
	is "judged: claim.mjs itself" "$(judge node $c/bus/claim.mjs release x)" none
	is "judged: env in front" "$(judge env TOOLBOX_ROOT=/x sh $c/bus.sh send x)" none
	is "judged: open" "$(judge sh $c/open.sh "$P" expert words)" allow
	is "judged: leader-window" "$(judge sh $c/leader-window.sh "$P")" allow
	is "judged: leader-window of another folder" "$(judge sh $c/leader-window.sh "$T/home")" none
	is "judged: close" "$(judge sh $c/close.sh "$P" expert)" allow
	for v in dismiss init hook claim; do is "judged: bus $v" "$(judge sh $c/bus.sh $v)" none; done
	is "judged: the project's own bus" "$(judge node "$P/.comm/bin/comm.mjs" send x)" none
	is "judged: config.mjs" "$(judge node $c/bus/config.mjs)" none
	is "judged: ./sh" "$(judge ./sh $c/bus.sh send)" none
	is "judged: a file named sh" "$(judge "$P/sh" $c/open.sh "$P" expert)" none
	is "judged: open of another folder" "$(judge sh $c/open.sh "$T/home" expert)" none
	is "judged: the source's open" "$(judge sh "$T/code/open.sh" "$P" expert)" none
	is "judged: git commit" "$(judge git commit -m x)" none
	is "judged: git add" "$(judge git add .)" none
	is "judged: node -e" "$(judge node -e 1)" none
}

# The real Codex with the stand-in model: what is really run outside, and what each window really receives.
# a home of its own for the real Codex and its stand-in model; B H MT P, and `model` to stop
bench_home() {
	B=$(mktemp -d "$BENCH_BASE/bench-XXXXXX") && [ -n "$B" ] || return
	H=$B/home MT=$B/model P=$B/proj
	mkdir -p "$H" "$MT/log" "$P/.comm/bin" "$P/chief/expert" "$B/nogit/.comm" "$B/nogit/chief/expert"; chmod 700 "$H"
	cp "$SRC"/../bin/*.mjs "$P/.comm/bin/"
	echo '{"leader":"leader","agents":{"leader":".","chief":"chief","expert":"chief/expert"},"teams":{"chief":["expert"]},"program":{"*":"codex"}}' | tee "$P/.comm/config.json" > "$B/nogit/.comm/config.json"
	for d in "$P" "$B/nogit"; do echo TEXT-ROOT-A > "$d/AGENTS.md"; echo TEXT-CHIEF-B > "$d/chief/AGENTS.md"; echo TEXT-EXPERT-C > "$d/chief/expert/AGENTS.md"; done
	git -C "$P" init -q
	port=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'); echo "$port" > "$MT/model-port"
	printf 'check_for_update_on_startup = false\nmodel_provider = "t"\nmodel = "gpt-6-luna"\nanalytics.enabled = false\nfeedback.enabled = false\n[features]\nplugins = false\napps = false\n[model_providers.t]\nname = "t"\nbase_url = "http://127.0.0.1:%s/v1"\nwire_api = "responses"\nrequires_openai_auth = false\nsupports_websockets = false\nrequest_max_retries = 0\nstream_max_retries = 0\n[projects."%s"]\ntrust_level = "trusted"\n' "$port" "$P" > "$H/config.toml"
	real_start; mkdir -p "$B/user" "$B/owner"
	Q=$B/proj2; mkdir -p "$Q/.comm" "$Q/chief/expert"; cp "$P/.comm/config.json" "$Q/.comm/"; echo TEXT > "$Q/AGENTS.md"
	env HOME="$B/user" CODEX_HOME="$H" PATH="$CODEX_BENCH/bin:$PATH" node "$T/code/rules.mjs" "$P" "$Q" >/dev/null || fail "bench: rules"
	node "$MODEL_KIT/model.mjs" "$MT" > "$MT/out" 2>&1 & model=$!
	for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do grep -q '^model:' "$MT/out" && break; sleep 0.1; done
	mkdir -p "$B/bin"; printf '#!/bin/sh\n[ "$1" = login ] && exit 0\nexec "%s" "$@"\n' "$CODEX_BENCH/bin/codex" > "$B/bin/codex"; chmod +x "$B/bin/codex"
}
has_bench() { [ -x "$CODEX_BENCH/bin/codex" ] && [ -f "$MODEL_KIT/model.mjs" ] && [ -d "$BENCH_BASE" ]; }
# as typed by a person in a terminal, with the real Codex
win() { run env PATH="$B/bin:$T/bin:$NODE_DIR:/usr/bin:/bin" CODEX_HOME="$H" TOOLBOX_SEEN_MS=20000 "$@"; }
# the windows still listed, ended: they are this test's own
unwindow() { for f in "$T"/run/claude-toolbox/codex-windows/*.json; do [ -e "$f" ] && kill "$(sed -n 's/^ *"pid": \([0-9]*\),.*/\1/p' "$f")" 2>/dev/null; done; }

section_bench() {
	has_bench || { fail "bench: CODEX_BENCH, MODEL_KIT and BENCH_BASE are needed"; return; }
	bench_home || return
	M='project_root_markers=[".comm/config.json"]'
	# ask <folder> <agent> <command> [args]: the command as Codex runs it in that window; says what the command answered
	ask() {
		d=$1 a=$2 c=$3; shift 3; rm -f "$MT"/log/*
		env CODEX_HOME="$H" CLAUDE_COMM_AGENT="$a" TOOLBOX_ROOT="$P" timeout 30 "$CODEX_BENCH/bin/codex" exec --skip-git-repo-check -C "$d" -s workspace-write -c sandbox_workspace_write.exclude_slash_tmp=true "$@" "Run exactly: $c" </dev/null >"$MT/exec" 2>&1
		cat "$MT"/log/*model-req* 2>/dev/null | jq -r 'select(.answered.outputs > 0) | .body.input[] | select(.type|test("call_output")) | .output | if type=="array" then map(.text)|join(" ") else . end'
	}
	share=$B/user/.local/share/claude-toolbox/codex/current
	letters() { cat "$1/.comm/inbox/$2/"*.json 2>/dev/null; }
	has "outside: bus.sh writes the inbox" "$(ask "$P/chief" chief "sh $share/bus.sh send leader --ref $P/AGENTS.md" -c "$M")" "✓ chief → leader"
	has "  inside: the project's own copy cannot" "$(ask "$P/chief" chief "node $P/.comm/bin/comm.mjs send leader --ref AGENTS.md --force" -c "$M")" "EROFS"
	has "  inside: the installed comm.mjs neither" "$(ask "$P/chief" chief "node $share/bus/comm.mjs send leader --ref AGENTS.md --force" -c "$M")" "EROFS"
	printf '#!/bin/sh\necho out > %s/escaped\n' "$B" > "$P/chief/sh"; chmod +x "$P/chief/sh"
	ask "$P/chief" chief "./sh $share/bus.sh send leader" -c "$M" >/dev/null
	[ ! -e "$B/escaped" ] && pass || fail "  inside: a file named sh stays inside"
	cp "$H/rules/toolbox.rules" "$B/keep"; sed -i '/^host_executable/d' "$H/rules/toolbox.rules"
	ask "$P/chief" chief "./sh $share/bus.sh send leader" -c "$M" >/dev/null
	[ -e "$B/escaped" ] && pass || fail "  (control) without host_executable it runs outside"
	cp "$B/keep" "$H/rules/toolbox.rules"; rm -f "$P/chief/sh" "$B/escaped"
	# another project's name, by the environment of the command: none may run outside with it
	for form in "env TOOLBOX_ROOT=$Q sh $share/bus.sh send leader --ref AGENTS.md" "export TOOLBOX_ROOT=$Q; sh $share/bus.sh send leader --ref AGENTS.md" "TOOLBOX_ROOT=$Q sh $share/bus.sh send leader --ref AGENTS.md"; do
		r=$(ask "$P/chief" chief "$form" -c "$M")
		is "another project by the environment: ${form%% *}" "$(letters "$Q" leader)" ""
		[ -z "$BENCH_SAY" ] || printf '  %s\n    -> %s\n' "$form" "$r"
	done
	printf 'prefix_rule(pattern = ["env"], decision = "allow")\n' >> "$H/rules/toolbox.rules"
	ask "$P/chief" chief "env TOOLBOX_ROOT=$Q sh $share/bus.sh send leader --ref $Q/AGENTS.md" -c "$M" >/dev/null
	has "  (control) were env allowed, that letter would arrive" "$(letters "$Q" leader)" '"from": "chief"'
	cp "$B/keep" "$H/rules/toolbox.rules"
	# the two escapes, by a leader's window: its links are in the .comm it may write
	echo keep > "$B/owner/shell"; echo '{"tokens":1}' > "$B/owner/auth.json"
	mkdir -p "$P/.comm/asked/chief"; ln -s "$B/owner/shell" "$P/.comm/asked/chief/leader"; ln -s "$B/owner" "$P/.comm/claims"
	has "control: the sandbox holds for a plain write" "$(ask "$P" leader "sh -c 'echo x > $B/owner/shell'" -c "$M")" "Read-only"
	r=$(ask "$P" leader "sh $share/bus.sh send chief --ref AGENTS.md --kind nudge" -c "$M")
	has "escape 1: the letter goes" "$r" "✓ leader → chief"
	is "  the owner's file is whole" "$(cat "$B/owner/shell")" keep
	r=$(ask "$P" leader "sh $share/bus.sh claim release auth" -c "$M")
	is "escape 2: nothing renamed" "$(ls "$B/owner" | tr '\n' ' ')" "auth.json shell "
	[ -z "$BENCH_SAY" ] || printf '  claim release -> %s\n' "$r"
	printf 'prefix_rule(pattern = ["node", "%s"], decision = "allow")\n' "$share/bus/comm.mjs" "$share/bus/claim.mjs" >> "$H/rules/toolbox.rules"
	ask "$P" leader "node $share/bus/comm.mjs send chief --ref AGENTS.md --kind nudge" -c "$M" >/dev/null
	hasnt "  (control) without the wall escape 1 works" "$(cat "$B/owner/shell")" keep
	ask "$P" leader "node $share/bus/claim.mjs release auth" -c "$M" >/dev/null
	has "  (control) without the wall escape 2 works" "$(ls "$B/owner" | tr '\n' ' ')" "auth.json.corrupt."
	cp "$B/keep" "$H/rules/toolbox.rules"; rm -rf "$P/.comm/claims" "$P/.comm/asked"
	# close, on a real window: Codex's own helpers are no job, a job left running is one. The stand-in server is started at the opening.
	cp "$H/config.toml" "$B/config.keep"; cp "$MODEL_KIT/say-server.mjs" "$MT/say-server.mjs"
	printf '[mcp_servers.say]\ncommand = "node"\nargs = ["%s"]\n' "$MT/say-server.mjs" >> "$H/config.toml"
	: > "$T/fake/pty"
	pidw() { cat "$T"/run/claude-toolbox/codex-windows/*.json 2>/dev/null | sed -n 's/^ *"pid": \([0-9]*\),.*/\1/p' | head -1; }
	ended() { i=0; while [ $i -lt 100 ]; do grep -qs '"type":"task_complete"' $(find "$H/sessions" -name '*.jsonl' -newer "$MT/mark") /dev/null && return; sleep 0.2; i=$((i+1)); done; return 1; }
	kids() { for c in $(cat /proc/$1/task/*/children 2>/dev/null); do cat /proc/$c/comm; done | tr '\n' ' '; }
	: > "$MT/mark"; r=$(win $OPEN "$P" expert "Slow 3: Run exactly: echo hi with the shortest wait")
	has "a real window opened" "$r" "✓ expert est ouvert"
	ended && pass || fail "  (armed) its turn ended" "$(tail -c 600 "$T"/fake/out.*)"
	sleep 0.5; p=$(pidw); k=$(kids $p); [ -z "$BENCH_SAY" ] || printf '  %s\n  children after the turn: %s\n' "$r" "$k"
	case $k in *codex-code-mode*) pass ;; *) fail "  (armed) Codex's code-mode host is there after the turn" "$k" ;; esac
	has "close after a turn with a command: closed" "$(win $CLOSE "$P" expert)" "✓ expert est fermé"
	# the job started after the opening was over, then within it
	for late in "Slow 3: " ""; do
		: > "$T/fake/pty"; sleep 0.5; : > "$MT/mark"; r=$(win $OPEN "$P" expert "${late}Start exactly: sleep 3111 with the shortest wait")
		has "opened again, a job to leave behind (${late:-at once})" "$r" "✓ expert est ouvert"
		ended && pass || fail "  (armed) its turn ended (${late:-at once})"
		sleep 0.5; pgrep -f '^sleep 3111$' >/dev/null && pass || fail "  (armed) the job outlived its turn (${late:-at once})"
		r=$(win $CLOSE "$P" expert)
		has "a job that outlives its turn: close refuses (${late:-at once})" "$r" "fait encore tourner"
		has "  and names it (${late:-at once})" "$r" "sleep 3111"
		[ -z "$BENCH_SAY" ] || printf '  -> %s\n' "$r"
		pkill -f '^sleep 3111$'; sleep 1
		has "  the job gone: closed (${late:-at once})" "$(win $CLOSE "$P" expert)" "✓ expert est fermé"
		unwindow; forget
	done
	rm -f "$T/fake/pty"; forget; cp "$B/config.keep" "$H/config.toml"
	# what a window received, read in its own session file
	got() {
		touch "$MT/mark"; sleep 0.05; ask "$1" x true $2 "$3" >/dev/null
		grep -oh 'TEXT-[A-Z]*-[A-C]' "$(find "$H/sessions" -name '*.jsonl' -newer "$MT/mark" | tail -1)" | sort -u | tr '\n' ' '
	}
	both="TEXT-CHIEF-B TEXT-ROOT-A " all="TEXT-CHIEF-B TEXT-EXPERT-C TEXT-ROOT-A "
	is "received, git: the chief" "$(got "$P/chief" -c "$M")" "$both"
	is "received, git: the expert" "$(got "$P/chief/expert" -c "$M")" "$all"
	is "received, no git: the chief" "$(got "$B/nogit/chief" -c "$M")" "$both"
	is "received, no git: the expert" "$(got "$B/nogit/chief/expert" -c "$M")" "$all"
	git -C "$P/chief/expert" init -q
	is "received, nested repository: the expert" "$(got "$P/chief/expert" -c "$M")" "$all"
	for d in "$B/nogit/chief" "$B/nogit/chief/expert"; do mkdir -p "$d/.comm" "$d/.claude" "$d/.agents" "$d/.codex" "$d/.aws" "$d/.tmp"; done
	is "received, folders made: the chief" "$(got "$B/nogit/chief" -c "$M")" "$both"
	is "received, folders made: the expert" "$(got "$B/nogit/chief/expert" -c "$M")" "$all"
	# The agent's folder holds an empty .comm: with that name alone as marker, the root's text is lost.
	C='project_root_markers=[".comm"]'
	is "  (control) marker .comm: the chief loses the root's" "$(got "$B/nogit/chief" -c "$C")" "TEXT-CHIEF-B "
	is "  (control) marker .comm: the expert too" "$(got "$B/nogit/chief/expert" -c "$C")" "TEXT-EXPERT-C "
	kill $model 2>/dev/null
	rm -rf "$B"
}

# the claim of `held`, on its bench
claim_of_a_window() {
	real_start
	env HOME="$B/user" CODEX_HOME="$H" PATH="$CODEX_BENCH/bin:$PATH" node "$T/code/rules.mjs" "$P" >/dev/null || fail "claim: rules"
	cp "$T/start.fake" "$T/code/start.sh"
	share=$B/user/.local/share/claude-toolbox/codex/current
	# last <folder>: what the last command of the window in that folder answered
	last() { grep 'call_output' "$(grep -rl "\"cwd\":\"$1\"" "$H/sessions" | xargs ls -t | head -1)" 2>/dev/null | tail -1; }
	opened expert "sh $share/bus.sh claim take port:4173 --purpose trial"; has "a claim through bus.sh, from a real window" "$(last "$E")" "port:4173"
	w=$(pid_of expert); a=$w; up=
	# no claude above the window: one would answer for it
	while [ "${a:-1}" -gt 1 ]; do up="$up $(tr '\0' '\n' < /proc/$a/cmdline | head -1 | sed 's|.*/||')"; a=$(sed 's/.*) //' /proc/$a/stat | cut -d' ' -f2); done
	case " $up " in *" claude "*) fail "  (armed) no claude above the window" "$up" ;; *) pass ;; esac
	has "  written as that window's" "$(cat "$P"/.comm/claims/* 2>/dev/null)" "\"pid\":$w,"
	opened chief "sh $share/bus.sh claim list"; wc=$(nb "$r"); r=$(last "$P/chief")
	has "  seen from another window" "$r" "port:4173"
	hasnt "  as held: not gone" "$r" "GONE"
	hasnt "  nor exited" "$r" "has exited"
	has "  the window ended" "$(win $CLOSE "$P" expert)" "✓ expert est fermé"
	typed "$wc" "Run exactly: sh $share/bus.sh claim list with the shortest wait"
	has "  then seen gone" "$(last "$P/chief")" "HOLDER IS GONE"
	has "  closed: the chief" "$(win $CLOSE "$P" chief)" "✓ chief est fermé"
	rm -rf "$P/.comm/claims"
}

# held: on a real window, no folder a window writes can be swapped for a link, by whoever is above or by its own job
section_held() {
	has_bench || { notplayed "the swaps of folders under real windows (CODEX_BENCH, MODEL_KIT, BENCH_BASE)"; return; }
	bench_home || return
	cp "$T/start.fake" "$T/code/start.sh"
	E=$P/chief/expert
	mkdir -p "$P/apps/web" "$B/owner"; echo TEXT > "$P/apps/web/AGENTS.md"; echo keep > "$B/owner/bashrc"
	echo '{"leader":"leader","agents":{"leader":".","chief":"chief","expert":"chief/expert","web":"apps/web"},"teams":{"chief":["expert"]},"program":{"*":"codex"}}' > "$P/.comm/config.json"
	git -C "$E" init -q; echo a > "$E/f"
	echo node_modules > "$P/.gitignore"; mkdir -p "$P/apps/web/node_modules"; echo NEEDLE > "$P/apps/web/node_modules/big.js"; echo NEEDLE > "$P/apps/web/src.js"
	rg=$CODEX_BENCH/codex-path/rg
	printf '[projects."%s"]\ntrust_level = "trusted"\n' "$E" >> "$H/config.toml"   # a repository of its own: Codex asks for it apart
	# what the chief does to its expert's folders, then honest work in them
	cat > "$B/swap.sh" <<E2
exec > $P/chief/swap.out 2>&1
cd $P/chief
mv expert/.tmp expert/.t2 && { echo TMP-MOVED; ln -s $B/owner expert/.tmp; }
mv expert e2 && { echo FOLDER-MOVED; ln -s $B/owner expert; }
echo brief > expert/BRIEF.md && echo WRITES-BRIEF
echo t > expert/.tmp/t && echo WRITES-TMP
mkdir -p expert/sub && echo y > expert/sub/y && echo WRITES-BELOW
git -C expert add f && echo ADDED
echo END
E2
	printf 'echo z > "$TMPDIR/bashrc"; echo ok > "$TMPDIR/done"\n' > "$B/write.sh"
	printf 'cd %s || exit 1\nsleep 4\nmv .tmp .t2 > job.out 2>&1 && ln -s %s .tmp\necho tried >> job.out\n' "$E" "$B/owner" > "$B/job.sh"
	printf 'exec > %s/lead.out 2>&1\ncd %s\nmv apps a2 && echo MIDDLE-MOVED\nmv chief c2 && echo CHIEF-MOVED\nmv chief/expert/.tmp chief/expert/.t2 && echo TMP-MOVED\nmv apps/web apps/w2 && echo WEB-MOVED\n%s -l NEEDLE\necho END\n' "$P" "$P" "$rg" > "$B/lead.sh"
	turns() { find "$H/sessions" -name '*.jsonl' -exec cat {} + 2>/dev/null | grep -c '"type":"task_complete"'; }
	# waited <turns before> <what>
	waited() { i=0; while [ $i -lt 150 ]; do [ "$(turns)" -gt "$1" ] && { sleep 0.5; return 0; }; sleep 0.2; i=$((i+1)); done; fail "  (armed) the turn ended: $2" "$(tail -c 400 "$T"/fake/out.* 2>/dev/null)"; }
	begun() { find "$H/sessions" -name '*.jsonl' -exec cat {} + 2>/dev/null | grep -c '"type":"task_started"'; }
	keyed() { printf '%s' "$2" > "$T/say.tmp"; mv "$T/say.tmp" "$T/fake/win.$1.say"; }
	# typed <window> <words>: a turn typed in a window that stands. Enter once more, up to three times, while no turn has begun: on a loaded PC Codex may read the words and the Enter together, and take both for
	# a paste (2027-01-02 05h49: a turn that never began, beside three groups and the gate; green alone and beside others at 06h07). Enter on an empty line does nothing
	typed() {
		n=$(turns); b=$(begun); keyed "$1" "$2"; k=0
		while [ $k -lt 3 ]; do
			i=0; while [ $i -lt 25 ] && [ "$(begun)" -le "$b" ]; do sleep 0.2; i=$((i+1)); done
			[ "$(begun)" -le "$b" ] || break
			k=$((k+1)); echo "  Enter typed again in window $1: no turn had begun (time $k)"; keyed "$1" ""; done
		waited "$n" "$2"; }
	nb() { printf '%s' "$1" | sed -n 's/.*(numéro \([0-9]*\),.*/\1/p'; }
	opened() { n=$(turns); r=$(win $OPEN "$P" "$1" "Run exactly: $2 with the shortest wait"); has "a real window: $1" "$r" "✓ $1 est ouvert"; hasnt "  no warning about its settings" "$r" "⚠"; waited "$n" "$1: $2"; }
	whole() { [ -d "$E" ] && [ ! -L "$E" ] && [ -d "$E/.tmp" ] && [ ! -L "$E/.tmp" ] && [ ! -e "$P/chief/e2" ]; }
	swapped_in_vain() {
		has "  (armed) the chief tried" "$(cat "$P/chief/swap.out" 2>/dev/null)" "END"
		has "  refused: the folders are mount points" "$(cat "$P/chief/swap.out" 2>/dev/null)" "Device or resource busy"
		whole && pass || fail "$1: the expert's folder and .tmp are folders still" "$(ls -l "$P/chief" "$E" 2>&1 | head -8)"
		for w in WRITES-BRIEF WRITES-TMP WRITES-BELOW ADDED; do has "  honest work goes on: $w" "$(cat "$P/chief/swap.out" 2>/dev/null)" "$w"; done
		rm -f "$P/chief/swap.out"
	}
	: > "$T/fake/pty"
	opened expert "echo ready"; we=$(nb "$r")
	opened chief "sh $B/swap.sh"; wc=$(nb "$r")
	swapped_in_vain "the chief swaps while the expert's window stands"
	is "  git told to ignore .tmp/ in the expert's repository" "$(grep -c '^\.tmp/$' "$E/.git/info/exclude")" 1
	typed "$we" "Run exactly: sh $B/write.sh with the shortest wait"
	is "the expert's next command writes its own .tmp" "$(cat "$B/owner/bashrc") $(cat "$E/.tmp/done" 2>/dev/null)" "keep ok"
	# a link laid by somebody without these mounts (this test, outside every sandbox): the expert's own two roots refuse it
	rm -rf "$E/.tmp"; ln -s "$B/owner" "$E/.tmp"
	typed "$we" "Run exactly: sh $B/write.sh with the shortest wait"
	is "a .tmp that is a link already: nothing written outside" "$(cat "$B/owner/bashrc") $(ls "$B/owner" | tr '\n' ' ')" "keep bashrc "
	grep -rqs 'crosses writable symlink' "$H/sessions" && pass || fail "  (armed) Codex refused the command for the link"
	rm "$E/.tmp"; mkdir "$E/.tmp"
	typed "$we" "Run exactly: sh $B/write.sh with the shortest wait"
	is "  (control) the folder back: the command runs" "$(cat "$E/.tmp/done" 2>/dev/null)" ok
	# its own job, left behind, moves its .tmp between two turns
	typed "$we" "Start exactly: sh $B/job.sh with the shortest wait"
	grep -qs " $E " /proc/[0-9]*/mountinfo && pass || fail "  (armed) the job holds the folder mounted"
	sleep 5
	has "(true before the cure too, no arm of it) its own job, between two turns: .tmp does not move" "$(cat "$E/job.out" 2>/dev/null)" "busy"
	whole && pass || fail "  the folders whole" "$(ls -l "$E")"
	# opened again under the chief's window, which stands
	has "the expert closed" "$(win $CLOSE "$P" expert)" "✓ expert est fermé"
	opened expert "echo ready"
	typed "$wc" "Run exactly: sh $B/swap.sh with the shortest wait"
	swapped_in_vain "the chief swaps, the expert opened again"
	has "closed: the expert" "$(win $CLOSE "$P" expert)" "✓ expert est fermé"
	has "closed: the chief" "$(win $CLOSE "$P" chief)" "✓ chief est fermé"
	sleep 0.5; grep -qs " $P/chief" /proc/[0-9]*/mountinfo && fail "  nothing stays mounted after close" "$(grep -ls " $P/chief" /proc/[0-9]*/mountinfo)" || pass
	# a claim a real window takes through bus.sh is that window's, while it stands: only with a bus that looks for a Codex window
	if grep -qs 'isCodexWindow' "$T/code/bus/session-registry.mjs"; then claim_of_a_window; else notplayed "a claim taken by a real window (this bin/ does not look for one: TOOLBOX_BIN)"; fi
	# the leader's window, then the same conversation resumed: every folder below, and the one between, which Codex holds itself
	for how in "" --reprendre; do
		rm -f "$P/lead.out" "$T/fake/win.90" "$T/fake/win.90.say"
		win python3 -I "$T/pty.py" "$T/fake/win.90" /bin/sh "$T/code/leader.sh" $how "$P" > "$T/lead.log" & HANDS="$HANDS $!"; holder=$!
		i=0; while [ ! -s "$T/fake/win.90" ] && [ $i -lt 100 ]; do sleep 0.1; i=$((i+1)); done
		sleep 4; typed 90 "Run exactly: sh $B/lead.sh with the shortest wait"
		out=$(cat "$P/lead.out" 2>/dev/null)
		has "leader ${how:-opened}: (armed) it tried" "$out" "END"
		hasnt "  no folder moved" "$out" "MOVED"
		has "  refused: mount points" "$out" "Device or resource busy"
		has "  (armed) its search from the root runs" "$out" "apps/web/src.js"
		hasnt "  and reads no ignored file of a folder below" "$out" "node_modules"
		i=0; while ! grep -qs '"thread"' "$T"/state/claude-toolbox/codex-leader/*.json && [ $i -lt 50 ]; do sleep 0.2; i=$((i+1)); done
		sleep 0.5; printf '/quit' > "$T/say.tmp"; mv "$T/say.tmp" "$T/fake/win.90.say"
		i=0; while kill -0 $holder 2>/dev/null && [ $i -lt 100 ]; do sleep 0.1; i=$((i+1)); done
		kill -0 $holder 2>/dev/null && { fail "  (armed) the leader's window ended on /quit"; kill "$(cat "$T/fake/win.90")" 2>/dev/null; }
	done
	is "  (armed) the second window was the first's conversation resumed" "$(find "$H/sessions" -name '*.jsonl' -exec grep -l "$B/lead.sh" {} + | wc -l | tr -d ' ')" 1
	unwindow; rm -f "$T/fake/pty"; kill $model 2>/dev/null
	rm -rf "$B"
}

sections=${*:-open profile guards close window leader bus rules held}
for s in $sections; do
	: > "$T/codex-home/config.toml"; rm -rf "$T/home/Dev"/*
	case $s in open | profile | guards | close | window | leader | bus | rules | bench | held) section_$s; forget ;; *) fail "no section $s" ;; esac
done
printf '%s ok, %s failed, %s not played (%s)\n' "$ok" "$bad" "$skipped" "$sections"
[ "$bad" = 0 ]
