/**
 * What the scenarios of launch, close and relay stand in: a terminal (`kitten`), the agent program, `node`, the owner's
 * line. Everything lives in the scenario's own project; the stand-in `kitten` keeps every call in `.kitty/calls`, which the
 * judge compares with everything else. No socket, no real server: see p5-tmp.cjs. Not a tool: it exports none.
 */
import { join, dirname } from "node:path"
import { mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, rmSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { PKG, testBuild } from "./core.mjs"

const KITTEN = `#!/bin/sh
K=$JUDGE_DIR/.kitty
{ printf 'kitten'; for a in "$@"; do printf ' [%s]' "$a"; done; printf '\\n'; } >> "$K/calls"
shift
sock=""
if [ "$1" = --to ]; then sock=$2; shift 2; fi
verb=$1; shift
hook() { [ -f "$K/$1.sh" ] && . "$K/$1.sh"; return 0; }
out() { [ -f "$K/$1.err" ] && cat "$K/$1.err" >&2; if [ -f "$K/$1.exit" ]; then exit "$(cat "$K/$1.exit")"; fi; exit 0; }
case $verb in
ls) if [ -f "$K/ls.json" ]; then
		# "__ME__": the nearest session above whoever asks; "__ABOVE__": the one above that
		me=0; above=0; p=$PPID
		while [ "$p" -gt 1 ]; do
			case $(tr '\\000' '\\n' < "/proc/$p/cmdline" | head -n 1) in claude|*/claude) if [ "$me" = 0 ]; then me=$p; else above=$p; break; fi ;; esac
			p=$(sed 's/.*) //' "/proc/$p/stat" | cut -d' ' -f2)
		done
		sed "s/\\"__ME__\\"/$me/g; s/\\"__ABOVE__\\"/$above/g" "$K/ls.json"
	fi; hook ls; out ls ;;
launch) [ -f "$K/ls.launched" ] && cp "$K/ls.launched" "$K/ls.json"; hook launch; if [ -f "$K/launch.id" ]; then cat "$K/launch.id"; else echo 77; fi; out launch ;;
set-user-vars) [ -f "$K/ls.marked" ] && cp "$K/ls.marked" "$K/ls.json"; hook mark; out mark ;;
get-text) hook screen; cat "$K/screen" 2>/dev/null; out screen ;;
send-text) printf '%s\\n' "$3" >> "$K/sent"; hook send; out send ;;
close-window) hook close; out close ;;
esac
exit 0
`
const SAY = (name) => `#!/bin/sh
{ printf '${name}'; for a in "$@"; do printf ' [%s]' "$a"; done; printf '\\n'; } >> "$JUDGE_DIR/.kitty/calls"
exit 0
`

export const ENV = {
	PATH: "$D/.bin:/usr/bin:/bin", JUDGE_DIR: "$D", JUDGE_SOCKETS: "kitty-101",
	NODE_OPTIONS: `--require=${join(PKG, "test", "port", "p5-tmp.cjs")}`,
}
export const SOCK = "/tmp/kitty-101"

/** The stand-in build is the command line's too: it alone reads the sockets the judge names. A binary given that is one
 *  (a mutant's) is used as it is. */
export const portLine = (word) => (bin) => {
	const door = String(spawnSync(bin, ["--print"]).stdout).endsWith("+standin\n") ? bin : testBuild()
	return (args) => [door, word, ...args]
}

/** A control's body. The judge asks a program `--print` with ITS OWN environment, where `kitten` is the machine's: a
 *  control answers that first, does nothing outside a scenario, and reaches the stand-in by its whole path only
 *  (2027-01-02: a body without this called the machine's `kitten @ launch`, stopped by the blocked one on PATH). */
export const control = (body) => `[ "$1" = --print ] && { echo control+standin; exit 0; }
[ -n "$JUDGE_DIR" ] || exit 97
kit="$JUDGE_DIR/.bin/kitten"
${body}
`

/** What differs by construction between the two sides, and nothing else: the pid of the program that answers or watches
 *  (none is a stand-in's), and how many times a wait of a fixed length looked - a line repeated three times or more, and
 *  the count of blind looks, become "several". */
export const smooth = (t) => t
	.replace(/(ancestor of pid |above pid |relay watcher |the armed closer \(pid |the closer, pid |watcher, pid |its watcher \(pid )\d+/g, "$1<own>")
	.replace(/("(?:closer_pid|relay_pid|woke_agent)": ?)\d+/g, "$1<own>")
	.replace(/(inside another claude session \(pid |the relay of '\w+' \(pid |"pid":)\d{3,}/g, "$1<own>")
	.replace(/("waited_ms": ?)\d+/g, "$1<ms>")
	.replace(/("blind_looks": )(?:[4-9]|\d\d+)\b/g, "$1<several>")
	.replace(/^(.*\n)(?:\1){2,}/gm, "$1$1(several)\n")

/** The files of the stand-ins, for a scenario's `files`. `claude`, `node`: false to leave one out. */
export function stubs({ claude = true, node = true, kitten = true } = {}) {
	const at = {}
	if (kitten) at[".bin/kitten"] = { mode: 0o755, content: KITTEN }
	at[".bin/notify-send"] = { mode: 0o755, content: SAY("notify-send") }
	at[".bin/systemd-run"] = { mode: 0o755, content: SAY("systemd-run") }
	if (claude) at[".bin/claude"] = { mode: 0o755, content: "#!/bin/sh\nexit 0\n" }
	if (node) at[".bin/node"] = { link: process.execPath }
	at[".kitty/keep"] = ""
	return at
}

/** A step that writes the terminal's listing. `wins`: [{ id, tab, os, shell, fg, vars, alt, focus }], where `shell` and `fg`
 *  name stand-in sessions by rank ("P0") or are numbers. `to`: the listing's name (ls.json, ls.launched, ls.marked). */
export const listing = (wins, to = "ls.json") => ({ do: (D, { pids }) => {
	const pid = (v) => typeof v === "string" && /^P\d+$/.test(v) ? pids[Number(v.slice(1))] : v
	const os = new Map()
	for (const w of wins) {
		const o = os.get(w.os ?? 1) ?? new Map()
		os.set(w.os ?? 1, o)
		const t = o.get(w.tab ?? 10) ?? []
		o.set(w.tab ?? 10, t)
		t.push({ id: w.id ?? 5, pid: pid(w.shell ?? "P0"), foreground_processes: [w.fg ?? w.shell ?? "P0"].flat().map((p) => ({ pid: pid(p) })), user_vars: w.vars ?? {}, in_alternate_screen: w.alt ?? false, is_focused: w.focus ?? false })
	}
	const tree = [...os].map(([id, tabs]) => ({ id, is_focused: true, tabs: [...tabs].map(([tab, windows]) => ({ id: tab, is_focused: true, windows })) }))
	mkdirSync(join(D, ".kitty"), { recursive: true })
	writeFileSync(join(D, ".kitty", to), JSON.stringify(tree))
} })

/** A step that writes one file the stand-in reads (launch.id, mark.exit, screen, close.sh, ...). */
export const kitty = (name, text) => ({ do: (D) => { mkdirSync(join(D, ".kitty"), { recursive: true }); writeFileSync(join(D, ".kitty", name), text) } })


// its parent is gone before it does anything: no session is above it, whoever runs the judge (itself often a session's)
// (`JUDGE_PARENT`, not `$PPID`: a shell that starts after its parent died reads its new parent there, which stays)
const ALONE = 'while kill -0 "$JUDGE_PARENT" 2>/dev/null; do sleep 0.01; done\n'
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const shellIn = (D) => {
	const shell = join(dirname(D), "claude")
	if (!existsSync(shell)) symlinkSync("/bin/sh", shell)
	mkdirSync(join(D, ".kitty"), { recursive: true })
	return shell
}
/** `argv` started so that it is no session's child, and waited for until it writes `.kitty/done`. */
function alone(D, argv, cwd, env) {
	const done = join(D, ".kitty", "done")
	rmSync(done, { force: true })
	spawnSync("/bin/sh", ["-c", 'JUDGE_PARENT=$$ "$@" </dev/null >/dev/null 2>&1 & exit 0', "sh", ...argv], { cwd, env, stdio: "ignore" })
	for (const t = Date.now(); !existsSync(done) && Date.now() - t < 40_000;) nap(20)
}
const filled = (D, env, more) => Object.fromEntries(Object.entries({ ...env, ...more }).map(([k, v]) => [k, v.replaceAll("$D", D)]))

/** A step: the tool run by a session of `at` that no session started. What it answered: `ran.txt`. */
export const byAlone = (args, { in: at = ".", env: more = {} } = {}) => ({ do: (D, { pids, ticks, line, env }) => {
	const shell = shellIn(D), who = join(D, ".kitty", "session")
	const RUN = `${ALONE}printf '%s %s\\n' $$ "$(sed 's/.*) //' /proc/$$/stat | cut -d' ' -f20)" > "$JUDGE_DIR/.kitty/session"
"$@" >> "$JUDGE_DIR/ran.txt" 2>&1
echo "exit $?" >> "$JUDGE_DIR/ran.txt"
: > "$JUDGE_DIR/.kitty/done"
`
	alone(D, [shell, "-c", RUN, "claude", ...line(args)], join(D, at), filled(D, env, more))
	if (existsSync(who)) { const [pid, tick] = readFileSync(who, "utf8").trim().split(" "); pids.push(Number(pid)); ticks.push(tick) }
} })

/** A registered session of `agent` that no session started, left running until `reap`. */
export const orphan = (agent, transcript = "/t/o.jsonl", runtime = null) => ({ do: (D, { pids, ticks, boot, env }) => {
	const shell = shellIn(D)
	const pid = Number(String(spawnSync("/bin/sh", ["-c", `cd "$1" && { "$2" -c 'sleep 25; :' </dev/null >/dev/null 2>&1 & echo $!; }`, "sh", join(D, agent), shell], { encoding: "utf8", ...(runtime ? { env: filled(D, env, {}) } : {}) }).stdout).trim())
	const tick = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ").pop().split(" ")[19]
	pids.push(pid); ticks.push(tick)
	// the agent program's own record of it (`~/.claude/sessions/<pid>.json`), where a scenario gives one
	if (runtime) { const own = join(env.HOME, ".claude", "sessions"); mkdirSync(own, { recursive: true }); writeFileSync(join(own, `${pid}.json`), JSON.stringify({ procStart: tick, ...runtime })) }
	const at = join(D, ".run", "claude-comm", "sessions")
	mkdirSync(at, { recursive: true })
	writeFileSync(join(at, `${pid}.json`), JSON.stringify({ v: 1, pid, start: Number(tick), boot, transcript: transcript.replaceAll("$D", D), agent, source: "startup", at: "2026-05-28T10:00:00.000Z" }))
} })
export const reap = (rank = 0) => ({ do: (D, { pids }) => { try { process.kill(pids[rank]) } catch {} } })

/** The session: a shell named as the agent program, registered, which runs the tool, ends its turn, and waits for the end
 *  of what the tool armed. `$1`: what it does between the arming and the turn's end. */
const BODY = `
n=$1; shift $((n + 1))
between=$1; shift
tick=$(sed 's/.*) //' /proc/$$/stat | cut -d' ' -f20)
boot=$(cat /proc/sys/kernel/random/boot_id)
mkdir -p "$JUDGE_DIR/.run/claude-comm/sessions"
printf '%s %s\\n' $$ $tick > "$JUDGE_DIR/.kitty/session"
[ -n "$UNREGISTERED" ] || printf '{"v":1,"pid":%s,"start":%s,"boot":"%s","transcript":"%s","agent":"app","source":"startup","at":"2026-05-28T10:00:00.000Z"}' $$ $tick "$boot" "$JUDGE_DIR/t0.jsonl" > "$JUDGE_DIR/.run/claude-comm/sessions/$$.json"
"$@" > "$JUDGE_DIR/armed.txt" 2>&1
echo "exit $?" >> "$JUDGE_DIR/armed.txt"
eval "$between"
printf '{"type":"system","subtype":"turn_duration"}\\n' >> "$JUDGE_DIR/t0.jsonl"
r="$JUDGE_DIR/$RECORD"
i=0
while [ -f "$r" ] && [ $i -lt \${WAIT_TICKS:-200} ]; do
	grep -q "$DONE" "$r" && break
	sleep 0.05; i=$((i+1))
done
sleep 0.3
: > "$JUDGE_DIR/.kitty/done"
`

/** A step: the tool run from inside such a session. `record`, `done`: the file that says the armed part ended, and the
 *  pattern in it. `deeper`: a session under another one. `words`: the agent program's own arguments. `byNode`: the
 *  relay is Node's on both sides. */
export const inSession = (args, { record, done, between = ":", env: more = {}, deeper = false, words = [], byNode = false }) => ({ do: (D, { pids, ticks, line, env }) => {
	const shell = shellIn(D), who = join(D, ".kitty", "session")
	const inner = [shell, "-c", deeper ? BODY : ALONE + BODY, "claude", String(words.length), ...words, between, ...(byNode ? [process.execPath, join(PKG, "bin", "relay.mjs"), ...args] : line(args))]
	// a session under another one: the outer one is alone, the inner one is its child
	const argv = deeper ? [shell, "-c", `${ALONE}"$@"; exit $?`, "claude", ...inner] : inner
	// `SIDE0 SIDE1`: the side's own program, for what is done between; `NODE0 NODE1`: Node's, whatever the side
	const [SIDE0, SIDE1] = line([])
	alone(D, argv, join(D, "app"), filled(D, env, { RECORD: record, DONE: done, SIDE0, SIDE1, NODE0: process.execPath, NODE1: join(PKG, "bin", "relay.mjs"), ...more }))
	if (existsSync(who)) { const [pid, tick] = readFileSync(who, "utf8").trim().split(" "); pids.push(Number(pid)); ticks.push(tick) }
} })

/** A step whose "answer" is a file the stand-in session wrote: a scenario's `shows` reads only what a step printed. */
export const said = (file = "armed.txt") => ({ args: ["--help"], wrap: `cat "$JUDGE_DIR/${file}" 2>/dev/null` })

/** A step that waits, at most 12 s, for `rel` to hold `re`: for what a detached process writes. */
export const until = (rel, re) => ({ do: (D) => {
	if (!existsSync(join(D, rel))) return   // the tool has ended: what it would have armed is written already
	for (const t = Date.now(); Date.now() - t < 12_000; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)) {
		try { if (re.test(readFileSync(join(D, rel), "utf8"))) return } catch {}
	}
} })
