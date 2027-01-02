/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox watch` against bin/watch.mjs. A watch runs under a stand-in session
 * that has none above it, always: the one above the judge is a real one. `keepAliveS` ends the runs that have nothing to
 * say. Times are written by a step, from now, on each side: every stamp of the last weeks is then said by its rank among
 * the stamps of the same text, so that order and equality are compared and the instant is not. Where a value can be known
 * it is compared: an hour of a stamp the scenario fixed (`WHEN`), the pid in SESSION GONE, a lock's holder, a memory floor of this
 * machine's own. STAYS REPLACED: the clock at the head of the line (checked separately in Tokyo), the other hours (written from now, on each side), the
 * instant of a stamp (its rank stays), pids and start ticks of processes, the boot id, the MB available when within half
 * of what the judge reads, a temporary file's writer, Node's path in "spawnSync <node> ...".
 */
import { writeFileSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, existsSync, utimesSync, chmodSync, symlinkSync, rmSync, copyFileSync } from "node:fs"
import { isDeepStrictEqual } from "node:util"
import { join, dirname } from "node:path"
import { spawnSync, execFileSync } from "node:child_process"
import { S, any, msg, record, busy, idle, removeAll, play } from "./core.mjs"
import { held as oracleHeld } from "./oracle.mjs"

const AGENTS = { leader: ".", app: "app", web: "web", db: "db" }
const DIRS = { "app/.k": "", "web/.k": "", "db/.k": "", "nobody/.k": "", ".h/.k": "" }
const CFG = { leader: "leader", agents: AGENTS, teams: { app: ["web"] } }
/** `keepAliveS` 0.3 unless said: two passes at --every 0.2. */
const cfg = (watch = {}, more = {}) => ({ ...CFG, ...more, watch: { keepAliveS: 0.3, ...watch } })
// A second held step moves the first one's evidence aside. Check both the live and the saved folders.
const finished = (D) => readdirSync(D, { withFileTypes: true })
	.filter((d) => d.isDirectory() && d.name.startsWith(".h") && existsSync(join(D, d.name, "never")))
	.map((d) => `${d.name}/never: the held step did not finish`)
const watch = (name, w, sc = {}) => S(name, { requires: finished, config: cfg(w), ...sc, files: { ...DIRS, ...sc.files } })

// ── times, written when the step is reached ──────────────────────────────────────────────────────────────────────────
const MIN = 60_000, HOUR = 60 * MIN
const ago = (ms) => Date.now() - ms
/** One instant for both sides, three hours back, and two hours ahead of now: their hours are compared as they are said. */
const WHEN = Math.floor(Date.now() / MIN) * MIN - 3 * HOUR, LATER = WHEN + 5 * HOUR
const KNOWN_HOURS = new Set([WHEN, LATER].map((ms) => new Date(ms).toISOString().slice(11, 16)))
/** What the machine has free, in MB, as the judge reads it: floors of the scenario's own stand far from it. */
const AVAILABLE = Number(/MemAvailable:\s+(\d+)/.exec(readFileSync("/proc/meminfo", "utf8"))[1]) / 1024
const ABOVE = Math.round(AVAILABLE * 8)
const at = (rel, ms, content = "x\n") => step((D) => { write(D, rel, content); utimesSync(join(D, rel), ms / 1000, ms / 1000) })
const iso = (ms) => new Date(ms).toISOString()
const write = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" || Buffer.isBuffer(v) ? v : JSON.stringify(v)) }
const step = (f) => ({ do: (D, k) => f(D, k) })
const put = (rel, v) => step((D, k) => write(D, rel, typeof v === "function" ? v(D, k) : v))
const aged = (D, rel, ms, content = "x\n") => { write(D, rel, content); const at = ago(ms) / 1000; utimesSync(join(D, rel), at, at) }
const old = (rel, ms, content) => step((D) => aged(D, rel, ms, content))
const mail = (name, ms, more = {}, who = "leader") => put(`.comm/inbox/${who}/${name}`, () => msg({ id: name, from: "web", to: who, ts: iso(ago(ms)), ...more }))
const state = (v, who = "leader") => put(`.comm/watch/${who}.state.json`, (D, k) => typeof v === "function" ? v(D, k) : v)
const said = (ms, pace = "repeat", more = {}) => ({ at: ago(ms), pace, ...more })

// ── the watch, run ───────────────────────────────────────────────────────────────────────────────────────────────────
const EVERY = ["--every", "0.2"]
/** A run under a stand-in session in `dir`, with nothing above it. The runs of one folder in one scenario are under ONE
 *  session (`kept`), so that what one said is not said again because its hearer is gone; `{ kept: false }`: a session of
 *  its own, dead when the next run starts. */
const run = (dir = ".", args = EVERY, more = {}) => ({ args, in: dir, under: 1, person: true, record: {}, kept: true, ...more })
const person = (...args) => ({ args, person: true })

// ── what is signalled, killed or run twice: a stand-in session that runs the watch behind itself ──────────────────────
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const quote = (w) => `'${w.replaceAll("'", "'\\''")}'`
// `W <command>` starts a run behind, numbered; `pid n`, `up` (the state written), `ended n` wait for what they name.
// A run is started by a shell of another name: a fork of the stand-in would have its command line, and be a session.
const RUN = `o=$1 n=$2; shift 2; /bin/sh -c 'echo $$ > "$0"; exec "$@"' "$o/pid$n" "$@" > "$o/out$n" 2> "$o/err$n"; echo $? > "$o/status$n"`
const INNER = `O=$1 A=$2; shift 2
tick=$(awk '{sub(/.*\\) /, ""); print $20}' /proc/$$/stat)
mkdir -p "$HOME/.claude/sessions"
rec() { printf '{"pid":%s,"procStart":"%s","sessionId":"%s","status":"idle","statusUpdatedAt":1}' $$ "$tick" "$1" > "$HOME/.claude/sessions/$$.json"; }
rec s
echo "$$ $tick" > "$O/session"
n=0
W() { n=$((n+1)); /bin/sh -c "$RUN" run "$O" "$n" "$@" & }
till() { i=0; until eval "$1"; do i=$((i+1)); [ $i -gt \${TILL:-300} ] && { echo "never: $1" >> "$O/never"; return; }; sleep 0.02; done; }
pid() { till "[ -s $O/pid$1 ]"; cat "$O/pid$1"; }
up() { till '[ -s .comm/watch/leader.state.json ]'; sleep 0.25; }
ended() { till "[ -s $O/status$1 ]"; }
eval "$A"
wait
: > "$O/done"`
const OUTER = `S=$1 mode=$2; shift 2
( sleep 0.05
  read -r p x < /proc/self/stat
  while [ "$p" -gt 1 ]; do
    a=$(tr '\\0' '\\n' < /proc/$p/cmdline 2>/dev/null | head -n 1)
    [ "\${a##*/}" = claude ] && { echo "under a session" > "$1/never"; : > "$1/done"; exit; }
    p=$(awk '{sub(/.*\\) /, ""); print $2}' /proc/$p/stat)
  done
  if [ "$mode" = zombie ]; then "$S" -c "$INNER" claude "$@" & sleep 4; else "$S" -c "$INNER" claude "$@"; fi ) </dev/null >/dev/null 2>&1 &`
/** `actions`: shell text run by the stand-in session; `"$@"` is this side's watch, `$NODE` Node's, `$P0` and `$T0` the
 *  pid and start of the scenario's first session. `want`: the status files that must be there before the step ends (a
 *  session killed writes no `done`). `long`: the step may take that many ms (a `who` that is late takes 8 s, twice). */
const held = (actions, want = [], mode = "reaped", long = 15_000) => ({ runsTool: true, do: (D, { line, env, pids, ticks, scratch, cut }) => {
	const NODE = [process.execPath, join(oracleHeld().bin, "watch.mjs")]
	const O = join(D, ".h"), shell = join(scratch, "claude")
	// what an earlier step of this kind left is compared too: set aside, not removed
	if (existsSync(join(O, "never")) || existsSync(join(O, "done")) || existsSync(join(O, "status1"))) renameSync(O, join(D, `.h-${readdirSync(D).filter((n) => /^\.h-\d+$/.test(n)).length + 1}`))
	removeAll(O)
	mkdirSync(O, { recursive: true })
	if (!existsSync(shell)) symlinkSync("/bin/sh", shell)
	// An explicit Node partner must not supply the trace owed by "$@".
	const names = `NODE=${quote(NODE[0])}; NODEW=${quote(NODE[1])}; P0=${pids[0] ?? ""}; T0=${ticks[0] ?? ""}; TILL=${long / 20}`
	const r = spawnSync("/bin/sh", ["-c", OUTER, "sh", shell, mode, O, `${names}\n${actions}`, ...line([])], { cwd: D, env: { ...env, INNER, RUN }, encoding: "utf8", timeout: long + 5000 })
	if (r.error && r.error.code !== "ETIMEDOUT") throw r.error
	if (r.status !== 0) writeFileSync(join(O, "never"), `the harness: ${r.stderr}`)
	const there = () => existsSync(join(O, "no-lease")) || (want.length ? want.every((n) => existsSync(join(O, `status${n}`)) && readFileSync(join(O, `status${n}`), "utf8").endsWith("\n")) : existsSync(join(O, "done")))
	for (let i = 0; i < long / 20 && !there(); i++) nap(20)
	if (!there()) writeFileSync(join(O, "never"), `the step was not over after ${long / 1000} s`)
	nap(50)
	if (existsSync(join(O, "no-lease"))) throw new Error("could not take the write lease on the session record")
	// Charge the timeout to this side and step, even when both sides left identical files.
	if (existsSync(join(O, "never"))) cut()
	// HOME is compared too. Keep the stand-in's identity even after its death or a torn record.
	const session = join(O, "session")
	if (existsSync(session)) {
		const [pid, tick] = readFileSync(session, "utf8").trim().split(" ")
		pids.push(Number(pid)); ticks.push(tick)
		rmSync(session)
	}
	for (const f of readdirSync(O)) if (/^pid\d+$/.test(f)) rmSync(join(O, f), { force: true })
} })
const LONG = `"$@" --every 30`

// a temporary file is named by its writer's pid: numbered by age, so that two of them stay two. The number goes on from
// those already numbered, and holds no stamp: a stamp would be ranked in each name alone, and two names would be one
const numbered = (dir = ".comm/watch") => step((D) => {
	const at = join(D, dir)
	const left = existsSync(at) ? readdirSync(at).filter((n) => /\.tmp-\d{3,}$/.test(n)) : []
	left.sort((a, b) => statSync(join(at, a)).mtimeMs - statSync(join(at, b)).mtimeMs)
	const done = existsSync(at) ? readdirSync(at).filter((n) => /\.tmp-n\d+$/.test(n)).length : 0
	left.forEach((n, i) => renameSync(join(at, n), join(at, n.replace(/\.tmp-\d+$/, `.tmp-n${done + i}`))))
})

// ── a usage reading ──────────────────────────────────────────────────────────────────────────────────────────────────
const USAGE = ".run/claude-comm/usage.json"
const SOON = () => Math.floor(Date.now() / 1000) + 3600
const reading = (more, ms = 0) => put(USAGE, () => ({ v: 1, at: ago(ms), ...(typeof more === "function" ? more() : more) }))
const use = (name, sc) => watch(name, {}, { ...sc, config: cfg(sc.watch ?? {}, { usage: { session: 80, week: 90 }, ...sc.more }) })

// ── turns ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const dialog = (ms) => (H, pid, tick) => record({ status: "waiting", waitingFor: "permission prompt", statusUpdatedAt: ago(ms) })(H, pid, tick)
const torn = record({ status: "thinking" })
const ask = (agent, asker, ms) => put(`.comm/asked/${agent}/${asker}`, () => iso(ago(ms)))
const WHO_DIES = JSON.stringify(cfg({ stuckMin: 10, keepAliveS: 60 }, { agents: { ...AGENTS, constructor: "c" }, usage: { session: 80 } }))
const stuck = (name, sc) => watch(name, { stuckMin: 10, ...sc.watch }, sc)
const unseen = (a, what, ms) => ({ [a]: { what, since: ago(ms) } })
const startRow = (a, ms) => put(`.comm/handoff/${a}.log`, () => `${JSON.stringify({ at: iso(ago(ms)), event: "start" })}\n`)

// ── letters ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const letters = (name, sc) => watch(name, { unreadMin: 10, letters: ["ex/in"], ...sc.watch }, sc)
const reply = (name, header, ms = MIN) => old(`ex/out/${name}`, ms, `---\n${header}\n---\nbody\n`)

// a plain file under a write lease: an open waits for the lease to be given back or broken by the kernel
const ASKED = { ".h/f-asked": /asked/ }
const LEASE = `HOLD() { python3 -Ic 'import fcntl,os,signal,sys; signal.signal(signal.SIGIO,lambda *_:open(sys.argv[1]+"-asked","w").write("asked")); signal.alarm(40); f=os.open(sys.argv[1],os.O_RDWR); fcntl.fcntl(f,fcntl.F_SETLEASE,fcntl.F_WRLCK); open(sys.argv[1]+"-held","w").close()
while True: signal.pause()' "$1" </dev/null >/dev/null 2>&1 & H=$!; till '[ -e .h/f-held ] || ! kill -0 "$H" 2>/dev/null'; [ -e "$1-held" ] || { : > "$O/no-lease"; exit 1; }; }
R="$HOME/.claude/sessions/$P0.json"
REC() { printf '{"pid":%s,"procStart":"%s","sessionId":"s",%s,"statusUpdatedAt":1000000000000}' $P0 $T0 "$1"; }
`
const piped = (name, rec, more = {}) => stuck(name, { shows: [/UNREADABLE - turn of 'web'/], sessions: [{ in: "web", record: rec }], steps: [ask("web", "leader", 40 * MIN), state(() => ({ pass: ago(MIN), unseen: unseen("web", "turn", 4 * MIN) })), run()], ...more })
const NO_JSON = piped("a record of ours that is no JSON", (H, pid) => write(H, `.claude/sessions/${pid}.json`, "{"))

const SCENARIOS = [
	S("the help", { steps: [["--help"], ["x", "--help"], ["--every", "--help"], ["--help", "--nope"]] }),
	watch("a call refused", {}, { steps: [["--nope"], ["x"], ["--every"], ["--every", "--x"], ["--every", "-1"], ["\u2013every", "1"], ["\u2014x"], ["\u2212y"], ["\u2010z"], ["\u2015"], ["-"], ["", "x y"], ["--every=1"], ["--every", "1", "more"]].map((a) => person(...a)) }),
	watch("a pace that is none", {}, { steps: ["0", "abc", "Infinity", "1e999", "", " ", "NaN", "0x", "1_0", "\u00e9"].map((v) => person("--every", v)) }),
	watch("the first pace is the one read", {}, { steps: [run(".", ["--every", "0.2", "--every", "zz"]), run(".", ["--every", "0x1", "--every"])] }),
	watch("no session above", {}, { steps: [person(), person("--every", "1")] }),
	watch("no project", {}, { steps: [{ args: [], in: "..", person: true, under: 1, record: {} }] }),
	watch("no watch in the config", {}, { config: CFG, steps: [run()] }),
	watch("a config that does not parse", {}, { config: "{no", steps: [run()] }),
	watch("a config with no agents", {}, { config: { leader: "leader", watch: {} }, steps: [run()] }),
	...[["a word", "x"], ["a list", []], ["null", null], ["a key nobody reads", { nope: 1, keepAliveS: 1 }], ["numbers that are none", { stuckMin: "1", memoryMb: 0, unreadMin: -1, repeatMin: null, keepAliveS: {} }], ["tasks and note", { tasks: " ", note: 3 }],
		["letters with no pace", { letters: ["x"] }], ["letters that are none", { letters: [], unreadMin: 1 }], ["leave", { leave: { ghost: "2026-02-30", app: 5 }, keepAliveS: 1 }], ["leave a list", { leave: [], keepAliveS: 1 }]].map(([name, w], i) => watch(`a setting refused: ${name}`, {}, { config: { ...CFG, watch: w }, steps: [run()] })),
	watch("stuck with no teams", {}, { config: { leader: "leader", agents: AGENTS, watch: { stuckMin: 1 } }, steps: [run()] }),
	watch("a folder that is no agent's", {}, { steps: [run("nobody")] }),
	watch("a session another started", {}, { steps: [run(".", EVERY, { under: 2 })] }),
	watch("every source off", {}, { config: { ...CFG, watch: { tasks: "T" } }, steps: [run("app")] }),
	watch("nothing to say", { note: "check the board" }, { steps: [run(), run(), run("app")] }),
	watch("a note that is long and cut inside a sign", { note: `${"n".repeat(298)}\u{1F600}\u{1F600} \u0001 end` }, { steps: [run()] }),

	// ── mail ──
	watch("mail unread", { unreadMin: 10 }, { shows: [/ MAIL - [\s\S]* KEEP-ALIVE - /], steps: [mail("a.json", 30 * MIN), run(), run(), run("app")] }),
	watch("mail said, and said again to a second session once the first is gone: two sessions", { unreadMin: 10 }, { shows: [/ MAIL - [\s\S]* MAIL - /], steps: [mail("a.json", 30 * MIN), run(".", EVERY, { kept: false }), run(".", EVERY, { kept: false })] }),
	watch("mail just under its age", { unreadMin: 10 }, { steps: [mail("a.json", 10 * MIN - 8000), run()] }),
	watch("mail just over its age", { unreadMin: 10 }, { steps: [mail("a.json", 10 * MIN + 100), run()] }),
	watch("mail said lately, and long ago", { unreadMin: 10 }, { steps: [mail("a.json", 60 * MIN), state(() => ({ said: { "mail|a.json": said(30 * MIN - 8000) } })), run(), state(() => ({ said: { "mail|a.json": said(30 * MIN + 100) } })), run()] }),
	watch("mail at another pace", { unreadMin: 10, repeatMin: 5 }, { steps: [mail("a.json", 60 * MIN), state(() => ({ said: { "mail|a.json": said(5 * MIN + 100) } })), run()] }),
	// (the next pass forgets a record in the future by itself: only the line of the FIRST pass, which another cause ends, shows whether it was taken as said)
	watch("a clock put back, beside another cause", { unreadMin: 10, memoryMb: ABOVE }, { shows: [/ MAIL - [^\n]*MEMORY/], steps: [mail("a.json", 60 * MIN), state(() => ({ said: { "mail|a.json": { at: Date.now() + HOUR, pace: "never" } } })), run()] }),
	// (`once` is an old record's "never": the pace of a CAUSE judges whether it is said, the pace of the RECORD how long it is kept. A letter is never said twice, so its
	// old record, an hour old and past the half hour a repeating one is kept, shows it)
	letters("a state file with keys of every kind, an old once that still holds", { shows: [/KEEP-ALIVE - /], steps: [at("ex/in/a.md", WHEN), state((D) => ({ said: { [`letter|${join(D, "ex/in/a.md")}|${WHEN}`]: { at: ago(HOUR), once: true } } })), run()] }),
	watch("a clock put back", { unreadMin: 10 }, { steps: [mail("a.json", 60 * MIN), state(() => ({ said: { "mail|a.json": { at: Date.now() + HOUR, pace: "never" } } })), run()] }),
	watch("mail that says no time", { unreadMin: 10 }, { steps: [old(".comm/inbox/leader/torn.json", 20 * MIN, "{"), old(".comm/inbox/leader/nul.json", 21 * MIN, "null"), old(".comm/inbox/leader/zero.json", 22 * MIN, "0"), old(".comm/inbox/leader/ts.json", 23 * MIN, JSON.stringify({ ts: "not a time", from: 7 })), old(".comm/inbox/leader/list.json", 24 * MIN, "[]"), old(".comm/inbox/leader/note.txt", 99 * MIN), run()] }),
	watch("mail whose names are odd", { unreadMin: 1 }, { steps: [mail("é sp \"q\" \u{1F600}.json", 5 * MIN, { from: "x y\u0001é\u{1F600}" }), mail(`${"l".repeat(200)}.json`, 4 * MIN, { from: "" }), step((D) => { const p = Buffer.concat([Buffer.from(join(D, ".comm/inbox/leader/")), Buffer.from([0xff, 0xfe]), Buffer.from(".json")]); writeFileSync(p, "{}"); utimesSync(p, 1_700_000_000, 1_700_000_000) }), run()] }),
	watch("twelve mails, ten named", { unreadMin: 1 }, { shows: [/\+9 more: [\s\S]* 2 more at the next start[\s\S]*\+1 more: [\s\S]* KEEP-ALIVE - /], steps: [step((D) => { const ts = iso(ago(5 * MIN)); for (let i = 0; i < 12; i++) write(D, `.comm/inbox/leader/m${String(11 - i).padStart(2, "0")}.json`, msg({ from: "web", ts: i < 6 ? ts : iso(ago((6 + i) * MIN)) })) }), run(), run(), run()] }),
	watch("a mail that is a folder or a link", { unreadMin: 1 }, { files: { ".comm/inbox/leader/d.json": { dir: true }, ".comm/inbox/leader/l.json": { link: "gone" } }, steps: [run()] }),
	watch("a box that cannot be read", { unreadMin: 10, memoryMb: 1e9 }, { files: { ".comm/inbox/leader": { dir: true } }, steps: [step((D) => chmodSync(join(D, ".comm/inbox/leader"), 0)), run(), run(), step((D) => chmodSync(join(D, ".comm/inbox/leader"), 0o755))] }),
	// the keep-alive falls between the second pass and the third: a fault that waited for a third would be a KEEP-ALIVE
	watch("a box that is a link to nothing, a cause at its second pass", { unreadMin: 10, keepAliveS: 0.15 }, { shows: [/UNREADABLE - inbox/], files: { ".comm/inbox/leader": { link: "gone/where" } }, steps: [run()] }),
	watch("a box that is a link to nothing", { unreadMin: 10 }, { files: { ".comm/inbox/leader": { link: "gone/where" } }, steps: [run(), run()] }),
	watch("a box that is a file", { unreadMin: 10 }, { files: { ".comm/inbox/leader": "x" }, steps: [run()] }),
	watch("a box under a link to nothing", { unreadMin: 10 }, { files: { ".comm/inbox": { link: "gone" } }, steps: [run()] }),
	watch("a fault said, and what else is true", { unreadMin: 10, memoryMb: 1e9 }, { files: { ".comm/inbox/leader": "x" }, steps: [state(() => ({ said: { "fault|inbox|ENOTDIR": said(MIN) } })), run()] }),
	watch("a mail file that cannot be opened", { unreadMin: 1 }, { files: { ".comm/inbox/leader/m.json": { mode: 0, content: "{}" } }, steps: [step((D) => utimesSync(join(D, ".comm/inbox/leader/m.json"), 1_700_000_000, 1_700_000_000)), run()] }),

	// ── letters ──
	letters("a letter that comes of age while the watch runs", { watch: { keepAliveS: 9 }, shows: [/ LETTER - /], steps: [old("ex/in/a.md", 10 * MIN - 4000), run()] }),
	watch("a mail that comes of age while the watch runs", { unreadMin: 10, keepAliveS: 9 }, { shows: [/ MAIL - /], steps: [mail("a.json", 10 * MIN - 4000), run()] }),
	letters("a reply of the very time of its letter answers nothing", { shows: [/ LETTER - /], steps: [at("ex/in/a.md", WHEN), at("ex/out/r.md", WHEN, "---\nAnswers: a.md\n---\n"), run()] }),
	letters("a letter of twenty-two hours at the first watch", { shows: [/ LETTER - /], steps: [at("ex/in/a.md", WHEN - 19 * HOUR), run()] }),
	letters("a letter, said once", { shows: [/ LETTER - [\s\S]* KEEP-ALIVE - /], steps: [at("ex/in/a.md", WHEN), run(), run()] }),
	use("a cause says since when, and until when, to the minute", { watch: { unreadMin: 10, letters: ["ex/in"] }, steps: [at("ex/in/a.md", WHEN), run(), reading({ five_hour: { pct: 95, resets_at: LATER / 1000 } }), run()] }),
	letters("letters young, old and new to the watch", { steps: [old("ex/in/young.md", 10 * MIN - 8000), old("ex/in/ripe.md", 11 * MIN), old("ex/in/evening.md", 5 * HOUR), old("ex/in/ancient.md", 25 * HOUR), old("ex/in/.dot", 30 * MIN), step((D) => mkdirSync(join(D, "ex/in/sub"), { recursive: true })), step((D) => execFileSync("mkfifo", [join(D, "ex/in/pipe")])), run(), run()] }),
	letters("a floor in the future, and one kept", { steps: [old("ex/in/ancient.md", 25 * HOUR), state((D) => ({ floors: { [join(D, "ex/in")]: Date.now() + HOUR } })), run(), state((D) => ({ floors: { [join(D, "ex/in")]: ago(48 * HOUR), other: "x" } })), run()] }),
	letters("letters answered, each way of saying it", { steps: [...["a", "b", "c", "d", "e", "f", "g", "h", "i"].map((n, i) => old(`ex/in/${n}.md`, (60 - i) * MIN)), reply("1.md", "Answers: a.md"), reply("2.md", "**Answers:** `b.md`, c.md"), reply("3.md", "Answers:d.md   "), reply("4.md", "title: x\r\nAnswers:\te.md\r"), old("ex/out/5.md", MIN, "x\n---\nAnswers: f.md\n---\n"), old("ex/out/6.md", MIN, "---\nAnswers: g.md\n"), reply("7.md", "Answers: h.md", 90 * MIN), reply(".8.md", "Answers: i.md"), run()] }),
	letters("letters answered, past two hundred replies", { shows: [/ LETTER - letter a\.md /], steps: [old("ex/in/a.md", 30 * MIN), old("ex/in/b.md", 29 * MIN), step((D) => { for (let i = 0; i < 205; i++) aged(D, `ex/out/r${i}.md`, 20 * MIN - i * 1000, i === 199 ? "---\nAnswers: b.md\n---\n" : i === 200 ? "---\nAnswers: a.md\n---\n" : "x\n") }), run()] }),
	letters("a header read by its odd forms", { steps: [...["a", "b", "c", "d", "e", "f"].map((n, i) => old(`ex/in/${n}.md`, (60 - i) * MIN)), old("ex/out/1.md", MIN, "---\r\nAnswers:\r\na.md\r\n---"), old("ex/out/2.md", MIN, "---\nanswers: b.md\n Answers: c.md\n**Answers: d.md\nAnswers:** e.md\n---\n"), old("ex/out/3.md", MIN, `---\n${"x".repeat(5000)}\nAnswers: f.md\n---\n`), run()] }),
	letters("a folder whose other side cannot answer", { watch: { letters: ["ex/box", "ex/in"] }, steps: [old("ex/box/a.md", 30 * MIN), old("ex/in/b.md", 31 * MIN), put("ex/out", "a file"), run()] }),
	letters("a folder from the root of the system, and the project's own", { watch: { letters: ["ex/out", "."] }, steps: [old("ex/out/a.md", 30 * MIN), step((D) => { for (const f of ["R.md"]) aged(D, f, 40 * MIN) }), run()] }),
	letters("a folder that is not there", { watch: { letters: ["ex/gone", "ex/in"], repeatMin: 5 }, steps: [old("ex/in/a.md", 30 * MIN), run(), run(), state(() => ({ said: { [`fault|letters ex/gone|ENOENT`]: said(2 * HOUR - 8000, "slow") } })), run()] }),
	letters("a folder that cannot be read, beside one that can", { watch: { letters: ["ex/shut", "ex/in"] }, steps: [old("ex/in/a.md", 30 * MIN), step((D) => { mkdirSync(join(D, "ex/shut"), { mode: 0 }) }), run(), run(), step((D) => chmodSync(join(D, "ex/shut"), 0o755))] }),
	letters("a folder that is a link, and letters that are links", { watch: { letters: ["ex/l", "ex/broken"] }, steps: [old("ex/real/a.md", 30 * MIN), step((D) => { symlinkSync("real", join(D, "ex/l")); symlinkSync("gone", join(D, "ex/broken")); symlinkSync("gone", join(D, "ex/real/dead.md")); symlinkSync("a.md", join(D, "ex/real/twin.md")) }), run(), run()] }),
	letters("a letter's names that are odd", { steps: [old("ex/in/é \"q\" \u{1F600} x|y.md", 30 * MIN), step((D) => { const p = Buffer.concat([Buffer.from(join(D, "ex/in/")), Buffer.from([0xff])]); writeFileSync(p, "x"); const at = ago(30 * MIN) / 1000; utimesSync(p, at, at) }), run()] }),
	letters("a letter is the leader's", { steps: [old("ex/in/a.md", 30 * MIN), run("app")] }),

	watch("a folder of letters named from the root of the system", { unreadMin: 10 }, { steps: [old("ex/in/a.md", 30 * MIN), step((D) => write(D, ".comm/config.json", cfg({ unreadMin: 10, letters: [join(D, "ex/in")] }))), run()] }),
	letters("a reply that cannot be read, and one that leads nowhere", { steps: [old("ex/in/a.md", 30 * MIN), step((D) => { aged(D, "ex/out/shut.md", MIN, "---\nAnswers: a.md\n---\n"); chmodSync(join(D, "ex/out/shut.md"), 0); symlinkSync("gone", join(D, "ex/out/dead.md")) }), run()] }),
	letters("a letter that is a link to itself", { steps: [old("ex/in/a.md", 30 * MIN), step((D) => symlinkSync("loop.md", join(D, "ex/in/loop.md"))), run(), run()] }),

	// ── tasks ──
	watch("tasks whose hour has come", { tasks: "T.tsv" }, { files: { "T.tsv": "# a comment\n\n2026-01-02 03:04\tfirst\tsrc\n2027-12-31 23:59\tlater\tsrc\n2026-01-02 03:04\tsame hour\t \n2025-06-07 08:09\t\u0001odd \u{1F600} task\tx\r\n" }, steps: [run(), run(), run("app")] }),
	watch("tasks rows of another form", { tasks: "T.tsv" }, { files: { "T.tsv": "x\ty\tz\n2026-02-30 10:00\ta\tb\n2026-01-01 24:00\ta\tb\n2026-01-01 10:00\t \tb\n2026-01-01 10:00\tonly two\n2026-01-01 10:00\ta\tb\t2026-01-02 11:00\n2026-01-01 10:00\tnames 2026-01-02 11:00\tb\n2026-13-01 10:00\ta\tb\n  # indented\n0000-01-01 00:00\ta\tb\n" }, steps: [run(), run()] }),
	watch("a task across a change of hour", { tasks: "T.tsv" }, { env: { TZ: "Europe/Paris" }, files: { "T.tsv": "2026-03-29 02:30\tthe hour that is not\ta\n2025-10-26 02:30\tthe hour said twice\ta\n2026-03-29 03:30\tafter\ta\n" }, steps: [run()] }),
	watch("a task to the minute", { tasks: "T.tsv" }, { steps: [put("T.tsv", () => { const s = (ms) => iso(ms).slice(0, 16).replace("T", " "); return `${s(Date.now())}\tnow\ta\n${s(Date.now() + 2 * MIN)}\tsoon\ta\n` }), run()] }),
	watch("a tasks file that is not there", { tasks: "no/T.tsv" }, { steps: [run(), run()] }),
	watch("a tasks file that is a folder", { tasks: "app" }, { steps: [run()] }),
	watch("more tasks than a line names", { tasks: "T.tsv" }, { shows: [/13 more at the next start[\s\S]* 3 more at the next start[\s\S]*\+2 more: [\s\S]* KEEP-ALIVE - /], files: { "T.tsv": Array.from({ length: 23 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")} 00:00\ttask number ${i} ${"y".repeat(60)}\ta`).join("\n") }, steps: [run(), run(), run(), run()] }),

	// ── the agents ──
	stuck("an agent on a dialog", { shows: [/ DIALOG - [\s\S]* KEEP-ALIVE - /], sessions: [{ in: "web", record: dialog(30 * MIN) }, { in: "app", record: busy }], steps: [run(), run(), run("app")] }),
	stuck("a dialog just under and just over", { sessions: [{ in: "web", record: dialog(10 * MIN - 8000) }, { in: "db", record: dialog(10 * MIN + 100) }], steps: [run()] }),
	stuck("a dialog, and who has asked", { sessions: [{ in: "web", record: dialog(30 * MIN) }, { in: "db", record: dialog(20 * MIN) }], steps: [ask("web", "leader", 40 * MIN), ask("web", "app", 50 * MIN), ask("web", "ghost", 60 * MIN), ask("db", "web", 20 * MIN), run(), run("app")] }),
	stuck("a dialog watched by who leads nobody", { sessions: [{ in: "app", record: dialog(30 * MIN) }], steps: [run("web"), ask("app", "web", 40 * MIN), run("web")] }),
	stuck("a dialog with no time of its own", { sessions: [{ in: "web", record: record({ status: "waiting", waitingFor: "x", statusUpdatedAt: 0 }) }], steps: [run(), state(() => ({ pass: ago(MIN), unseen: unseen("web", "dialog", 11 * MIN) })), run()] }),
	stuck("a turn that cannot be read", { sessions: [{ in: "web", record: torn }, { in: "db", record: torn }], steps: [ask("web", "leader", 40 * MIN), run(), state(() => ({ pass: ago(MIN), unseen: unseen("web", "turn", 3 * MIN - 8000) })), run(), state(() => ({ pass: ago(MIN), unseen: unseen("web", "turn", 3 * MIN + 100) })), run(), run()] }),
	stuck("a pass too long ago forgets what was seen", { sessions: [{ in: "web", record: torn }], steps: [ask("web", "leader", 40 * MIN), state(() => ({ pass: ago(5 * MIN + 100), unseen: unseen("web", "turn", 30 * MIN) })), run(), state(() => ({ pass: ago(5 * MIN - 8000), unseen: unseen("web", "turn", 30 * MIN) })), run()] }),
	stuck("seen as something else, or in the future", { sessions: [{ in: "web", record: torn }], steps: [ask("web", "leader", 40 * MIN), state(() => ({ pass: ago(MIN), unseen: unseen("web", "norun", 30 * MIN) })), run(), state(() => ({ pass: Date.now() + HOUR, unseen: unseen("web", "turn", 30 * MIN) })), run(), state(() => ({ pass: ago(MIN), unseen: { web: { what: "turn", since: Date.now() + HOUR } } })), run()] }),
	stuck("an agent not running", { steps: [ask("web", "leader", 40 * MIN), ask("web", "app", 30 * MIN), run(), state(() => ({ pass: ago(MIN), unseen: unseen("web", "norun", 3 * MIN + 100) })), run(), run(), ask("web", "db", MIN), run(), run()] }),
	stuck("not running, and a start since it was seen", { steps: [ask("web", "leader", 40 * MIN), startRow("web", 2 * MIN), state(() => ({ pass: ago(MIN), unseen: unseen("web", "norun", 4 * MIN) })), run(), startRow("web", 10 * MIN), state(() => ({ pass: ago(MIN), unseen: unseen("web", "norun", 4 * MIN) })), run()] }),
	stuck("not running, said before a start", { steps: [ask("web", "leader", 400 * MIN), state((D) => ({ pass: ago(MIN), unseen: unseen("web", "norun", 4 * MIN), said: { [`norun|web|${Date.parse(readFileSync(join(D, ".comm/asked/web/leader"), "utf8"))}`]: said(20 * MIN, "never") } })), startRow("web", 30 * MIN), run(), startRow("web", 10 * MIN), run()] }),
	// seen off a minute: no cause yet, and what was said of it is still true - no `goneSince` is put on it
	stuck("not running, said before a start and seen a minute ago", { steps: [ask("web", "leader", 40 * MIN), state((D) => ({ pass: ago(MIN), unseen: unseen("web", "norun", MIN), said: { [`norun|web|${Date.parse(readFileSync(join(D, ".comm/asked/web/leader"), "utf8"))}`]: said(20 * MIN, "never") } })), run()] }),
	stuck("not running, said with no start known", { steps: [ask("web", "leader", 40 * HOUR), ...[12 * HOUR - 8000, 12 * HOUR + 100].flatMap((age) => [state((D) => ({ pass: ago(MIN), unseen: unseen("web", "norun", 4 * MIN), said: { [`norun|web|${Date.parse(readFileSync(join(D, ".comm/asked/web/leader"), "utf8"))}`]: said(age, "never") } })), run()])] }),
	stuck("start rows that cannot be used", { steps: [ask("web", "leader", 40 * MIN), put(".comm/handoff/web.log", () => [`{"at":"${iso(ago(MIN))}","event":"start"}`, "x".repeat(17_000), "not json", "null", `{"event":"start"}`, `{"at":"${iso(Date.now() + HOUR)}","event":"start"}`, `{"at":"${iso(ago(30 * MIN))}","event":"stop"}`].join("\n")), state(() => ({ pass: ago(MIN), unseen: unseen("web", "norun", 4 * MIN) })), run(), step((D) => { rmSync(join(D, ".comm/handoff/web.log")); mkdirSync(join(D, ".comm/handoff/web.log")) }), state(() => ({ pass: ago(MIN), unseen: unseen("web", "norun", 4 * MIN) })), run()] }),
	stuck("seen running, what was said of its death goes", { sessions: [{ in: "web", record: idle }], steps: [state(() => ({ said: { "norun|web|5": said(MIN, "never"), "norun|web|": said(MIN, "never"), "norun|webx|5": said(MIN, "never") } })), run()] }),
	stuck("on leave", { watch: { leave: { web: "2099-01-01", db: "2000-01-01" } }, sessions: [{ in: "web", record: dialog(30 * MIN) }, { in: "db", record: dialog(30 * MIN) }], steps: [run()] }),
	stuck("requests of an agent that cannot be read", { files: { ".comm/asked/web": "a file", ".comm/asked/db/leader": { link: "gone" }, ".comm/asked/app/leader": { dir: true } }, steps: [run(), run()] }),
	stuck("a request with no time in it", { steps: [old(".comm/asked/web/leader", 40 * MIN, "some day"), state(() => ({ pass: ago(MIN), unseen: unseen("web", "norun", 4 * MIN) })), run()] }),
	stuck("a request file that cannot be opened", { steps: [old(".comm/asked/web/leader", 40 * MIN), step((D) => chmodSync(join(D, ".comm/asked/web/leader"), 0)), state(() => ({ pass: ago(MIN), unseen: unseen("web", "norun", 4 * MIN) })), run()] }),
	stuck("a first sighting dated before 1970 is not kept", { sessions: [{ in: "web", record: torn }], steps: [ask("web", "leader", 40 * MIN), state(() => ({ pass: ago(MIN), unseen: { web: { what: "turn", since: -1e17 } } })), run()] }),
	stuck("a dialog since a time no date holds", { sessions: [{ in: "web", record: record({ status: "waiting", waitingFor: "x", statusUpdatedAt: -9e15 }) }, { in: "db", record: dialog(30 * MIN) }], steps: [run(), run()] }),
	// who alone fails (an agent with the name of what every object answers to; the watch reads the same file and lives): a config no one can read would be read by the
	// watch or by who first, by where in the pass it was written, and the two lines are not the same
	stuck("who fails while the watch runs", { watch: { keepAliveS: 60 }, steps: [ask("web", "leader", 40 * MIN), held(`W "$@" --every 0.1\nup\nprintf '%s' '${WHO_DIES}' > .comm/config.json\nended 1`)] }),
	stuck("a reading too old when who cannot be read", { watch: { keepAliveS: 60 }, config: cfg({ stuckMin: 10, keepAliveS: 60 }, { usage: { session: 80 } }), steps: [reading({}, 3 * HOUR), held(`W "$@" --every 0.1\nup\nprintf '%s' '${WHO_DIES}' > .comm/config.json\nended 1`)], files: { ".run/claude-comm/.k": "" } }),
	stuck("a team that cannot be said, while it runs", { watch: { keepAliveS: 60 }, steps: [held(`W "$@" --every 0.1\nup\nprintf '{"leader":"leader","agents":{"leader":".","app":"app"},"teams":{"app":[{"toString":1}]},"watch":{"stuckMin":10}}' > .comm/config.json\nended 1`)] }),
	stuck("two turns of one agent", { sessions: [{ in: "web", record: dialog(30 * MIN) }, { in: "web", record: busy }, { in: "db", record: idle }, { in: "db", record: dialog(25 * MIN) }, { in: "app", record: record({ status: "shell" }) }], steps: [run()] }),

	// ── the plan's use ──
	use("the plan over its threshold", { shows: [/USAGE - the session [\s\S]* KEEP-ALIVE - [\s\S]*USAGE - the week [\s\S]* KEEP-ALIVE - /], steps: [reading(() => ({ five_hour: { pct: 85.5, resets_at: SOON() }, seven_day: { pct: 89.9, resets_at: SOON() } })), run(), run(), reading(() => ({ five_hour: { pct: 99, resets_at: SOON() + 7 }, seven_day: { pct: 90 } })), run(), run()] }),
	use("a window reset", { steps: [state(() => ({ over: { session: { resets_at: Math.floor(Date.now() / 1000) - 5, pct: 91.4, T: 80 }, week: { resets_at: SOON(), pct: 95, T: "x" } } })), reading(() => ({ five_hour: { pct: 2, resets_at: SOON() + 18000 }, seven_day: { pct: 95, resets_at: SOON() + 400 } })), run(), run()] }),
	use("a window that moved, by little and by much", { steps: [state(() => ({ over: { session: { resets_at: SOON(), pct: 91, T: 80 }, week: { resets_at: SOON(), pct: 91, T: 90 } } })), reading(() => ({ five_hour: { pct: 91, resets_at: SOON() + 290 }, seven_day: { pct: 91, resets_at: SOON() + 310 } })), run()] }),
	use("windows with no reset", { steps: [reading({ five_hour: { pct: 95 }, seven_day: { pct: 95, resets_at: null } }), run(), run(), reading(() => ({ five_hour: { pct: 95, resets_at: "x" }, seven_day: { pct: 95, resets_at: 1 } })), state({}), run(), reading({ five_hour: { pct: 95, resets_at: "99999999999" }, seven_day: { pct: "95" } }), state({}), run(), reading({ five_hour: { pct: 95, resets_at: 1e300 }, seven_day: 5 }), state({}), run()] }),
	use("a reading too old, nobody at work", { sessions: [{ in: "web", record: idle }], steps: [reading(() => ({ five_hour: { pct: 95, resets_at: SOON() } }), 31 * MIN), run(), reading({}, 3 * HOUR), run()] }),
	use("a reading too old while one works", { sessions: [{ in: "web", record: busy }, { in: "app", record: busy }], steps: [reading({}, 3 * HOUR), run(), state({}), reading({}, 2 * HOUR - 8000), run()] }),
	use("a reading too old beside a reset, nobody at work: the record of a window said is kept as it is", { sessions: [{ in: "web", record: idle }], steps: [state(() => ({ said: { "usage|week|5|90": said(3 * HOUR, "never") } })), reading({}, 31 * MIN), run()] }),
	use("a reading too old beside a reset", { sessions: [{ in: "web", record: busy }], steps: [state(() => ({ over: { session: { resets_at: 5, pct: 91, T: 80 } }, said: { "usage|week|5|90": said(3 * HOUR, "never") } })), reading({}, 3 * HOUR), run()] }),
	use("a reading too old, the others of another program", { more: { program: { web: "codex" } }, sessions: [{ in: "web", record: busy }], steps: [reading({}, 3 * HOUR), run()] }),
	use("the watcher of another program", { watch: { memoryMb: 1e9 }, more: { program: { leader: "codex" } }, steps: [reading({ five_hour: { pct: 95 } }), run()] }),
	use("a threshold of one agent", { more: { usage: { session: 99, agents: { leader: { session: 10, week: "x" } } } }, steps: [reading({ five_hour: { pct: 12 } }), run()] }),
	...[["not there", null], ["not JSON", "{"], ["null", "null"], ["a list", "[]"], ["another version", `{"v":2,"at":1}`], ["no time", `{"v":1}`], ["in the future", () => JSON.stringify({ v: 1, at: Date.now() + 61_500 })], ["a minute ahead", () => JSON.stringify({ v: 1, at: Date.now() + 40_000 })]].map(([name, text]) =>
		use(`a usage reading ${name}`, { steps: [...(text === null ? [] : [put(USAGE, () => (typeof text === "function" ? text() : text))]), run()] })),

	// ── memory ──
	watch("memory under its floor", { memoryMb: ABOVE }, { shows: [/ MEMORY - \d+ MB available on this machine, the floor is [\s\S]* KEEP-ALIVE - /], steps: [run(), run(), run("app")] }),
	watch("memory over its floor", { memoryMb: 1 }, { steps: [run()] }),

	// ── all at once ──
	watch("every source true at once", { unreadMin: 5, tasks: "T.tsv", letters: ["ex/in"], stuckMin: 5, memoryMb: 1e9, note: "the board" }, { config: cfg({ unreadMin: 5, tasks: "T.tsv", letters: ["ex/in"], stuckMin: 5, memoryMb: 1e9, note: "the board" }, { usage: { session: 50 } }), files: { "T.tsv": "2026-01-02 03:04\ta task\tsrc\n" }, sessions: [{ in: "web", record: dialog(30 * MIN) }], steps: [mail("a.json", 30 * MIN), old("ex/in/a.md", 30 * MIN), reading({ five_hour: { pct: 75 } }), run(), run()] }),

	// ── what was kept ──
	...[["torn", "{"], ["a list", "[1]"], ["null", "null"], ["a number", "7"], ["nothing", ""], ["a BOM", "\ufeff{}"], ["too deep", `{"over":${"[".repeat(2000)}${"]".repeat(2000)}}`]].map(([name, text]) =>
		watch(`a state file: ${name}`, { memoryMb: 1e9 }, { steps: [state(text), run(), run()] })),
	watch("a state file with keys of every kind", { memoryMb: 1e9, unreadMin: 10 }, { steps: [state(() => `{"said":{"b":{"at":${ago(MIN)},"pace":"never"},"10":${ago(MIN)},"2":{"at":${ago(MIN)},"once":true},"__proto__":{"at":${ago(MIN)}},"a":{"at":${ago(MIN)},"pace":"zz","goneSince":"x"},"c":"x","d":{"at":"1"},"usage|session|1|2":{"at":${ago(MIN)},"pace":"slow","goneSince":${ago(2 * MIN)}}},"over":{"__proto__":{"x":1},"7":[1,"é"],"session":null},"floors":{"__proto__":1,"3":2,"x":"y"},"unseen":{"__proto__":{"what":"a","since":1},"web":{"what":1,"since":1}},"pass":"x","heard":{"pid":1}}`), run(), state(() => ({ over: [1], unseen: 5, floors: "x", said: [1] })), run()] }),
	watch("records the ten minutes forget", { unreadMin: 10, letters: ["ex/in"], stuckMin: 10 }, { config: cfg({ unreadMin: 10, letters: ["ex/in"], stuckMin: 10 }, { usage: { session: 80 } }), files: { "ex/in/.k": "" }, steps: [reading({}), state(() => ({ said: { "letter|/x|1": said(HOUR, "never"), "letter|/y|2": said(HOUR, "never", { goneSince: ago(10 * MIN - 8000) }), "letter|/z|3": said(HOUR, "never", { goneSince: ago(10 * MIN + 100) }), "dialog|web|1": said(MIN, "slow"), "usage|session|1|2": said(HOUR, "never"), "fault|memory|X": said(HOUR, "never"), "fault|turn:web|X": said(HOUR, "slow"), "fault|letters x|X": said(HOUR, "slow"), "fault|inbox|X": said(HOUR, "slow"), "mail|x": said(HOUR, "never"), "nothing": said(HOUR, "slow"), "old": said(2 * HOUR + 100, "slow"), "kept": said(2 * HOUR - 8000, "slow") } })), run(), run()] }),
	watch("a state file that cannot be read", { memoryMb: 1e9 }, { files: { ".comm/watch/leader.state.json": { mode: 0, content: "{}" } }, steps: [run()] }),
	watch("a state file that is a folder", { memoryMb: 1e9 }, { files: { ".comm/watch/leader.state.json": { dir: true } }, steps: [run(), numbered(), run(), numbered()] }),
	watch("a state that cannot be written, nothing to say", {}, { files: { ".comm/watch/leader.state.json": { dir: true } }, steps: [run(), numbered()] }),
	watch("a log that cannot be written", { memoryMb: 1e9 }, { files: { ".comm/watch/log.jsonl": { dir: true } }, steps: [run()] }),
	watch("a log of five hundred lines", { memoryMb: 1e9 }, { files: { ".comm/watch/log.jsonl": `${Array.from({ length: 503 }, (_, i) => `{"n":${i}}`).join("\n")}\n\n\n` }, steps: [run()] }),
	watch("a folder of the watch that is a file", { memoryMb: 1e9 }, { files: { ".comm/watch": "x" }, steps: [run()] }),

	// ── who would hear ──
	watch("what was said to a session that is gone", { unreadMin: 10 }, { steps: [mail("a.json", 60 * MIN), mail("b.json", 61 * MIN), state(() => ({ said: { "mail|a.json": said(MIN, "never"), "mail|b.json": said(12 * HOUR + 100, "never") }, heard: { pid: 999999999, start: 1, boot: "x", id: "s" } })), run()] }),
	watch("a conversation cleared under one process", { unreadMin: 10 }, { shows: [/KEEP-ALIVE - /], steps: [mail("a.json", 60 * MIN), held(`mkdir -p .comm/watch; printf '{"said":{"norun|web|1":{"at":%s,"pace":"never"},"mail|a.json":{"at":%s,"pace":"never"}},"heard":{"pid":%s,"start":%s,"boot":"%s","id":"other"}}' $(date +%s)000 $(date +%s)000 $$ "$tick" "$(cat /proc/sys/kernel/random/boot_id)" > .comm/watch/leader.state.json\nW "$@" --every 0.2`)], config: cfg({ unreadMin: 10 }) }),
	stuck("a conversation cleared while the watch runs", { watch: { keepAliveS: 60 }, steps: [ask("web", "leader", 40 * MIN), state((D) => ({ pass: ago(MIN), unseen: unseen("web", "norun", 4 * MIN), said: { [`norun|web|${Date.parse(readFileSync(join(D, ".comm/asked/web/leader"), "utf8"))}`]: said(20 * MIN, "never") } })), held(`W "$@" --every 0.2\nup\nsleep 0.5\nrec t\nended 1`)] }),
	watch("the same session, its id not read", {}, { steps: [held(`rec s\nW "$@" --every 0.2\nended 1\nprintf x > "$HOME/.claude/sessions/$$.json"\nW "$@" --every 0.2\nended 2`)] }),

	watch("an agent whose name can hold no lock", {}, { config: { leader: "x y", agents: { "x y": "." }, watch: { keepAliveS: 0.3 } }, steps: [run()] }),
	watch("a folder of the watch that cannot be written", {}, { files: { ".comm/watch": { dir: true } }, steps: [step((D) => chmodSync(join(D, ".comm/watch"), 0o555)), run(), step((D) => chmodSync(join(D, ".comm/watch"), 0o755))] }),
	watch("its lock gone when it is stopped", { keepAliveS: 60 }, { steps: [held(`W ${LONG}\nup\nrm .comm/watch/leader.json\nkill -TERM $(pid 1)\nended 1`), held(`W ${LONG}\nup\nprintf '{"pid":1}' > .comm/watch/leader.json\nkill -TERM $(pid 1)\nended 1`)] }),
	watch("an id that was never read", {}, { steps: [held(`printf x > "$HOME/.claude/sessions/$$.json"\nW "$@" --every 0.2\nended 1`)] }),

	// ── signals, deaths, a second watch ──
	watch("stopped while it sleeps", { keepAliveS: 60 }, { steps: [held(`W ${LONG}\nup\nkill -TERM $(pid 1)\nended 1`), held(`W ${LONG}\nup\nkill -INT $(pid 1)\nended 1`), held(`W ${LONG}\nup\nkill -HUP $(pid 1)\nended 1`)] }),
	watch("two signals at once", { keepAliveS: 60 }, { steps: [held(`W ${LONG}\nup\nP=$(pid 1)\nkill -STOP $P\nkill -INT $P\nkill -TERM $P\nkill -CONT $P\nended 1`)] }),
	watch("a second watch is refused, a killed one is taken over", { keepAliveS: 60 }, { steps: [held(`W ${LONG}\nup\nW ${LONG}\nended 2\ngrep -c "already has a watch: pid $(cat $O/pid1) " $O/err2 > $O/named\nkill -9 $(pid 1)\nended 1\nW ${LONG}\nsleep 0.6\nkill -TERM $(pid 3)\nended 3`)] }),
	watch("the session above dies", { keepAliveS: 60 }, { steps: [held(`W "$@" --every 0.1\nup\nkill -9 $$`, [1])] }),
	watch("the session above is a zombie", { keepAliveS: 60 }, { steps: [held(`W "$@" --every 0.1\nup\nkill -9 $$`, [1], "zombie")] }),
	watch("the session above dies with a cause to say", { keepAliveS: 60, unreadMin: 10 }, { steps: [held(`W "$@" --every 0.1\nup\nP=$(pid 1)\nkill -STOP $P\nmkdir -p .comm/inbox/leader\nprintf '{"from":"web","ts":"2026-01-01T00:00:00Z"}' > .comm/inbox/leader/a.json\n/bin/sh -c "sleep 0.3; kill -CONT $P" &\nkill -9 $$`, [1])] }),
	watch("the config goes bad while it runs", { keepAliveS: 60 }, { steps: [held(`W "$@" --every 0.1\nup\nprintf '{"leader":"leader","agents":{"leader":"."},"watch":{"nope":1}}' > .comm/config.json\nended 1`)] }),
	watch("every source goes off while it runs", { keepAliveS: 60 }, { steps: [held(`W "$@" --every 0.1\nup\nprintf '{"leader":"leader","agents":{"leader":"."},"watch":{}}' > .comm/config.json\nended 1`)] }),
	watch("the watch key goes while it runs", { keepAliveS: 60 }, { steps: [held(`W "$@" --every 0.1\nup\nprintf '{"leader":"leader","agents":{"leader":"."}}' > .comm/config.json\nended 1`)] }),
	watch("the config cannot be read while it runs", { keepAliveS: 60 }, { shows: [/UNREADABLE - config: could not be read on two passes in a row \(EPARSE\)/], steps: [held(`W "$@" --every 0.1\nup\nprintf '{' > .comm/config.json\nended 1`)] }),

	// ── one project, both programs ──
	watch("each reads what the other kept", { unreadMin: 10, memoryMb: 1e9, tasks: "T.tsv", letters: ["ex/in"], stuckMin: 5 }, { files: { "T.tsv": "2026-01-02 03:04\ta task\tsrc\n", "ex/in/.k": "" }, steps: [old("ex/in/a.md", 30 * MIN), ask("web", "leader", 40 * MIN), state(() => ({ said: { memory: said(MIN) } })), held(`W "$@" --every 0.2\nended 1\nprintf '2026-01-03 03:04\\tanother\\tsrc\\n' >> T.tsv\nW /usr/bin/env -u NODE_V8_COVERAGE "$NODE" "$NODEW" --every 0.2\nended 2\nmkdir -p .comm/inbox/leader\nprintf '{"from":"web","ts":"2026-01-01T00:00:00Z"}' > .comm/inbox/leader/a.json\nW "$@" --every 0.2\nended 3\nW /usr/bin/env -u NODE_V8_COVERAGE "$NODE" "$NODEW" --every 0.2\nended 4`)] }),
	watch("the first kept by Node, then read", { unreadMin: 10, memoryMb: 1e9 }, { steps: [mail("a.json", 30 * MIN), held(`W /usr/bin/env -u NODE_V8_COVERAGE "$NODE" "$NODEW" --every 0.2\nended 1\nW "$@" --every 0.2\nended 2`)] }),

	// ── a `who` that is held, late or too long ──
	stuck("who held by a record it waits for, at the start", { holds: ASKED, shows: [/who is asking could not be read: .*ETIMEDOUT/], sessions: [{ in: "web", record: idle }], steps: [held(`${LEASE}cp "$R" .h/f; HOLD .h/f; mv .h/f "$R"\nW "$@" --every 0.2\nended 1\nkill $H; rm .h/f-held`, [], "reaped", 30_000)] }),
	stuck("who held by a record it waits for, while the watch runs", { holds: ASKED, shows: [/UNREADABLE - who: [^\n]*ETIMEDOUT/], watch: { keepAliveS: 60 }, sessions: [{ in: "web", record: idle }], steps: [held(`${LEASE}W "$@" --every 0.1\nup\ncp "$R" .h/f; HOLD .h/f; mv .h/f "$R"\nended 1\nkill $H; rm .h/f-held "$R"`, [], "reaped", 30_000)] }),
	// the first `who` is let go after its 8 s, with a record that says a dialog: what it answers then is nobody's
	// the late answer says idle and the dialog begins after it was made, before the next pass: only a `who` asked anew shows it
	stuck("who answers late, and what it answers late is thrown away", { holds: ASKED, shows: [/DIALOG - /], watch: { keepAliveS: 13 }, sessions: [{ in: "db", record: idle }], steps: [held(`${LEASE}W "$@" --every 3\nup\ncp "$R" .h/rec\nREC '"status":"idle"' > .h/f; HOLD .h/f; mv .h/f "$R"\nsleep 12.5\ncp .h/rec "$R.new"; mv "$R.new" "$R"\nkill $H\nsleep 0.5\nREC '"status":"waiting","waitingFor":"x"' > "$R.new"; mv "$R.new" "$R"\nended 1\nrm .h/rec .h/f-held`, [], "reaped", 30_000)] }),
	stuck("who answers past its 1 MiB, at the start", { shows: [/who is asking could not be read: .*ENOBUFS/], sessions: [{ in: "web", record: record({ status: "x".repeat(1_100_000) }) }], steps: [run()] }),
	stuck("who answers past its 1 MiB while the watch runs", { shows: [/UNREADABLE - who: [^\n]*ENOBUFS/], watch: { keepAliveS: 60 }, sessions: [{ in: "web", record: idle }], steps: [held(`W "$@" --every 0.1\nup\nR="$HOME/.claude/sessions/$P0.json"\n{ printf '{"pid":%s,"procStart":"%s","sessionId":"s","status":"' $P0 $T0; head -c 1100000 /dev/zero | tr '\\0' x; printf '"}'; } > .h/big; mv .h/big "$R"\nended 1\nrm "$R"`)] }),

	// a record of ours that is a pipe: Node waits for it and loses the whole who; the program does not open it (P1's named difference), and that agent's turn alone is unreadable
	NO_JSON,
	piped("a record of ours that is a pipe is that agent's fault alone", (H, pid) => { mkdirSync(join(H, ".claude/sessions"), { recursive: true }); execFileSync("mkfifo", [join(H, `.claude/sessions/${pid}.json`)]) }, { named: { like: NO_JSON } }),

	// ── the branches of a watch that lasts ──
	watch("a source that fails, is read, then fails again: one failure each time", { unreadMin: 10, keepAliveS: 3.5 }, { shows: [/KEEP-ALIVE - /], files: { ".comm/inbox/leader": "x" }, steps: [held(`B=.comm/inbox/leader\nW "$@" --every 1\nup\nrm $B; mkdir $B\nsleep 1\nrmdir $B; echo x > $B\nsleep 1\nrm $B; mkdir $B\nended 1`)] }),
	watch("a fault held whose half hour ends while the watch lives", { unreadMin: 10, keepAliveS: 4 }, { shows: [/UNREADABLE - inbox: /], files: { ".comm/inbox/leader": "x" }, steps: [state(() => ({ said: { "fault|inbox|ENOTDIR": said(30 * MIN - 1500) } })), run(".", ["--every", "0.1"])] }),
	watch("the time of the last pass is written again after a minute", { memoryMb: 1 }, { steps: [held(`mkdir -p .comm/watch\nP=$(( $(date +%s) - 61 ))000\nprintf '{"said":{},"over":{},"floors":{},"unseen":{},"pass":%s,"heard":{"pid":%s,"start":%s,"boot":"%s","id":"s"}}' $P $$ "$tick" "$(cat /proc/sys/kernel/random/boot_id)" > .comm/watch/leader.state.json\nW "$@" --every 0.2\nended 1\nN=$(grep -o '"pass":[0-9]*' .comm/watch/leader.state.json | cut -d: -f2)\nif [ $(( N - P )) -gt 30000 ]; then echo new; else echo old; fi > "$O/pass"`)] }),
	watch("a pace of thirty seconds makes one pass in the first seconds", { unreadMin: 10, keepAliveS: 60 }, { shows: [/STOPPED - a signal, SIGTERM/], files: { ".comm/inbox/leader": "x" }, steps: [held(`W ${LONG}\nup\nsleep 1\nkill -TERM $(pid 1)\nended 1`)] }),
	stuck("the session above dies while a pass is held, with a cause to say", { holds: ASKED, shows: [/SESSION GONE - /], watch: { keepAliveS: 60 }, config: cfg({ stuckMin: 10, keepAliveS: 60 }, { usage: { session: 80 } }), sessions: [{ in: "web", record: idle }], steps: [reading({ five_hour: { pct: 10 } }), held(`${LEASE}W "$@" --every 0.2\nup\ncp "$R" .h/f; HOLD .h/f; mv .h/f "$R"\nsleep 0.7\nprintf '{"v":1,"at":%s,"five_hour":{"pct":95}}' $(date +%s)000 > .run/claude-comm/usage.json\n/bin/sh -c 'sleep 0.5; kill $1' sh $H &\nkill -9 $$`, [1])] }),

	// ── stderr that cannot be written ──
	watch("stderr that cannot be written loses no cause", { memoryMb: ABOVE }, { shows: [/ MEMORY - /], steps: [held(`mkdir -p .comm/watch\nprintf '{' > .comm/watch/leader.state.json\nW /bin/sh -c 'exec "$@" 2>/dev/full' sh "$@" --every 0.2\nended 1`), held(`rm .comm/watch/leader.state.json; mkdir .comm/watch/leader.state.json\nW /bin/sh -c 'exec "$@" 2>/dev/full' sh "$@" --every 0.2\nended 1`), numbered()] }),

	// ── the properties of test/attack.mjs's arms that the scenarios above did not hold (p8/arms/P6.tsv) ──
	// A162
	watch("a call refused under a session does nothing", { unreadMin: 10 }, { shows: [/nothing was done[\s\S]* MAIL - /], steps: [mail("a.json", 30 * MIN), run(".", ["--nope"]), run(".", ["--every", "0"]), run()] }),
	// A171
	letters("a letter written again is said again, and answers are read both ways", { shows: [/ LETTER - [\s\S]* LETTER - [\s\S]*KEEP-ALIVE - /], watch: { letters: ["ex/in", "ex/out"] }, steps: [at("ex/in/a.md", WHEN), at("ex/out/b.md", WHEN + MIN), at("ex/out/q.md", WHEN - HOUR), at("ex/in/r.md", WHEN, "---\nAnswers: q.md\n---\n"), run(), at("ex/in/a.md", WHEN + 2 * MIN), run(), run()] }),
	// A172
	watch("tasks of the leader beside a memory floor: another agent hears the memory alone", { tasks: "T.tsv", memoryMb: ABOVE }, { shows: [/ TASK - [\s\S]*3 more at the next start[\s\S]* MEMORY - /], files: { "T.tsv": Array.from({ length: 12 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")} 00:00\tdo ${i} before 2026-12-31 23:59\ta`).join("\n") }, steps: [run(), run("app")] }),
	// A173
	stuck("agents at rest say nothing, and then one of them is on a dialog", { shows: [/KEEP-ALIVE - [\s\S]*DIALOG - 'web'/], sessions: [{ in: "web", record: idle }, { in: "db", record: record({ status: "shell", statusUpdatedAt: 1_000_000_000_000 }) }], steps: [ask("web", "leader", 40 * MIN), ask("db", "leader", 40 * MIN), run(), step((D, { H, pids, ticks }) => dialog(30 * MIN)(H, pids[0], ticks[0])), run()] }),
	// A175
	watch("an item's fault and a source's, both said half an hour ago: the item's is still held", { unreadMin: 10, letters: ["ex/gone"] }, { shows: [/UNREADABLE - inbox: [\s\S]*\[not read: letters ex\/gone \(ENOENT\)\]/], files: { ".comm/inbox/leader": "x" }, steps: [state(() => ({ said: { "fault|inbox|ENOTDIR": said(31 * MIN), "fault|letters ex/gone|ENOENT": said(31 * MIN, "slow") } })), run()] }),
	// A178
	watch("a config made anew while it runs is read at the next pass", { keepAliveS: 60 }, { shows: [/ MEMORY - [^\n]* - the new note/], steps: [held(`W "$@" --every 0.1\nup\nprintf '{"leader":"leader","agents":{"leader":"."},"watch":{"memoryMb":${ABOVE},"note":"the new note"}}' > .comm/new; mv .comm/new .comm/config.json\nended 1`)] }),
	// A181
	watch("the state is written when it changes, not at each pass", { memoryMb: 1, keepAliveS: 1.5 }, { shows: [/KEEP-ALIVE - /], steps: [held(`W "$@" --every 0.1\nup\nA=$(stat -c %y .comm/watch/leader.state.json)\nsleep 0.6\nif [ "$A" = "$(stat -c %y .comm/watch/leader.state.json)" ]; then echo same; else echo written; fi > "$O/writes"\nended 1`)] }),
	// A182
	stuck("a turn that cannot be read beside mail: the fault first", { shows: [/UNREADABLE - turn of 'web'[\s\S]*MAIL from web/], watch: { unreadMin: 10 }, sessions: [{ in: "web", record: torn }], steps: [ask("web", "leader", 40 * MIN), mail("a.json", 30 * MIN), state(() => ({ pass: ago(MIN), unseen: unseen("web", "turn", 4 * MIN) })), run()] }),
	// A185
	use("a threshold moved within one window is said again", { shows: [/threshold is 80 [\s\S]*threshold is 84 [\s\S]*KEEP-ALIVE - /], steps: [reading({ five_hour: { pct: 85, resets_at: LATER / 1000 } }), run(), put(".comm/config.json", cfg({}, { usage: { session: 84 } })), run(), put(".comm/config.json", cfg({}, { usage: { session: 99 } })), run()] }),
	// A186
	watch("what was said to a session that still lives is not said again", { unreadMin: 10 }, { shows: [/KEEP-ALIVE - /], sessions: [{ in: "app", record: idle }], steps: [mail("a.json", 60 * MIN), state((D, { pids, ticks, boot }) => ({ said: { "mail|a.json": said(MIN, "never") }, heard: { pid: pids[0], start: Number(ticks[0]), boot, id: "s" } })), run()] }),

	// ── branches --coverage still named ──
	use("a window kept with a threshold no text can hold: the source says why", { shows: [/UNREADABLE - usage: [^\n]*Cannot convert object to primitive value/], steps: [state(() => ({ over: { session: { resets_at: 5, pct: 91, T: { toString: 1 } } } })), reading({ five_hour: { pct: 2 } }), run(), run()] }),
	watch("a state whose windows are no object", {}, { steps: [state({ over: 5, floors: 5, unseen: 5, said: 5 }), run(), state({ over: [1] }), run()] }),
	watch("the lock of a watch under another session is refused, without calling it this session's own", { keepAliveS: 60 }, { shows: [/already has a watch: pid [^\n]*\) - one per age/], files: { ".comm/watch/.k": "" }, steps: [held(`sleep 20 & p=$!
t=$(awk '{sub(/.*\\) /, ""); print $20}' /proc/$p/stat); b=$(cat /proc/sys/kernel/random/boot_id)
printf '{"pid":%s,"start":%s,"boot":"%s","at":"2026-01-01T00:00:00.000Z","session":{"pid":%s,"start":%s,"boot":"%s"}}' $p $t $b $p $t $b > .comm/watch/leader.json
W "$@" --every 0.2
ended 1
kill $p`)] }),

	// ── the exports a boot reads, by probe ──
	...(() => {
		const me = { pid: "$P0", start: "$T0", boot: "$BOOT" }, gone = { pid: 999999999, start: 1, boot: "x" }
		const locks = [["nothing", null], ["live", me], ["live, its session gone", { ...me, session: gone }], ["live, its session live", { ...me, session: me }], ["live, its session of no kind", { ...me, session: 5 }], ["gone", gone], ["another start", { ...me, start: 1 }], ["another boot", { ...me, boot: "x" }], ["no pid", {}], ["a number", 5], ["null", "null"], ["a list", "[]"], ["torn", "{"]]
		const L = ".comm/watch/leader.json"
		const set = (v) => (v === null ? step((D) => removeAll(join(D, L))) : put(L, (D, { here }) => (typeof v === "string" ? v : here(JSON.stringify(v).replace(/"\$([PT])0"/g, "$$$10")))))
		const probe = (fn, lines) => ({ probe: fn, lines })
		return [
			S("who has a watch, by probe", { sessions: [{ in: "." }], files: DIRS, steps: [...locks.flatMap(([, v]) => [set(v), probe("readWatch", [["$D", "leader"]])]), probe("readWatch", [["$D", ""], ["$D", "a b"], ["$D", null], ["$D", {}], ["$D", []], ["$D", 5], ["", "leader"], ["rel", "leader"], [null, "leader"], [5, "x"]])] }),
			S("a watch alive, by probe", { sessions: [{ in: "." }], steps: [probe("watchAlive", [[me], [{ ...me, session: me }], [{ ...me, session: gone }], [gone], [null], [0], [""], [{}], [[]], [{ ...me, pid: "$P0", session: null }], [{ pid: 1, start: 1, boot: "x" }]])] }),
			S("a lock taken, by probe", { sessions: [{ in: "." }], files: DIRS, steps: [...locks.flatMap(([, v]) => [set(v), probe("takeLock", [["$D", "leader"]])]), set(null), probe("takeLock", [["$D", "leader", me], ["$D", "leader"], ["$D", ""], ["$D", "a/b"], ["$D", null], ["$D", 5], ["", "leader"], ["rel", "x"]])] }),
			S("a lock that cannot be taken, by probe", { files: DIRS, steps: [step((D) => { mkdirSync(join(D, `${L}.taking`), { recursive: true }) }), probe("takeLock", [["$D", "leader"]]), step((D) => { rmSync(join(D, ".comm/watch"), { recursive: true }); writeFileSync(join(D, ".comm/watch"), "x") }), probe("takeLock", [["$D", "leader"]]), probe("readWatch", [["$D", "leader"]]), step((D) => { rmSync(join(D, ".comm/watch")); mkdirSync(join(D, L), { recursive: true }) }), probe("takeLock", [["$D", "leader"]]), numbered(), probe("readWatch", [["$D", "leader"]]), step((D) => { rmSync(join(D, L), { recursive: true }); symlinkSync("gone", join(D, L)) }), probe("readWatch", [["$D", "leader"]]), step((D) => { rmSync(join(D, L)); execFileSync("mkfifo", [join(D, L)]) }), probe("readWatch", [["$D", "leader"]])] }),
			S("an old lock folder is cleared, by probe", { files: DIRS, steps: [step((D) => { const p = join(D, `${L}.taking`); mkdirSync(p, { recursive: true }); utimesSync(p, 1_700_000_000, 1_700_000_000) }), probe("takeLock", [["$D", "leader"]])] }),
		]
	})(),
	S("what boot says of a watch, by probe", { files: { ...DIRS, "T.tsv": "2026-01-02 03:04\ta task\tsrc\nbad\n", "fifo": { fifo: true } }, steps: [{ probe: "watchLook", lines: [CFG, null, 5, [], { watch: 1 }, cfg(), { watch: {} }, { agents: {}, watch: {} }, { leader: "x y", agents: AGENTS, watch: {} }, { leader: 5, agents: AGENTS, watch: {} }, { leader: {}, agents: AGENTS, watch: {} }, { leader: "ghost", agents: AGENTS, watch: {} }, { ...CFG, watch: {} }, { ...CFG, watch: { nope: 1 } }, cfg({ tasks: "T.tsv" }), cfg({ tasks: "none" }), cfg({ tasks: "fifo" }), cfg({ tasks: "app" })].flatMap((c) => [["$D", c], ["$D", c, true]]) }] }),
]

// ── the controls ─────────────────────────────────────────────────────────────────────────────────────────────────────
const CONTROLS = [
	{ name: "swaps a word", body: '"$REAL" "$@" | sed "s/unread/Unread/"', scenario: "mail unread", red: /stdout/ },
	{ name: "leaves a file undone", body: '"$REAL" "$@"; code=$?; rm -f .comm/watch/leader.state.json; exit $code', scenario: "mail unread", red: /only Node/ },
	{ name: "answers one probe wrong", body: '"$REAL" "$@" | sed "s/live/Live/"', scenario: "who has a watch, by probe", red: /stdout/ },
]

// ── what differs from run to run ─────────────────────────────────────────────────────────────────────────────────────
const WEEKS = 20 * 24 * HOUR
const STAMP = /(?<![\d.])1\d{12}(?!\d)|(?<![\d.])1[78]\d{8}(?!\d)|\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z/g
/** Each rule under its name, so that a control can take one out (`smooth(t, name)`) and see what it alone hides. The boot
 *  id is the machine's, the same on both sides: compared. */
export const SMOOTH = [
	// a run-to-run value: Node differs from Node
	["stamps, by rank", (t) => {
		const ms = (v) => (v.length === 13 ? Number(v) : v.length === 10 ? Number(v) * 1000 : Date.parse(v))
		const near = (v) => Math.abs(Date.now() - ms(v)) < WEEKS
		const order = [...new Set((t.match(STAMP) ?? []).filter(near).map(ms))].sort((a, b) => a - b)
		return t.replace(STAMP, (v) => (near(v) ? `<R${order.indexOf(ms(v)) + 1}>` : v))
	}],
	["the clock at the head of a line", (t) => t.replace(/^(\d\d:\d\d:\d\d) /gm, "<NOW> ")],
	["an hour written from now", (t) => t.replace(/(since|resets at) (\d\d:\d\d)/g, (all, word, hour) => (KNOWN_HOURS.has(hour) ? all : `${word} <HM>`))],
	["a pid", (t) => t.replace(/"pid":\d+/g, '"pid":<pid>').replace(/(?<!the session above this watch \()\bpid \d+/g, "pid <pid>")],
	["a start tick", (t) => t.replace(/"start":\d+/g, '"start":<tick>')],
	["the MB available", (t) => t.replace(/\b(\d+) MB available/g, (all, mb) => (Math.abs(Number(mb) - AVAILABLE) < AVAILABLE / 2 ? "N MB available" : all))],
	["a temporary file's writer", (t) => t.replace(/\.tmp-\d+/g, ".tmp-<pid>")],
	// the named differences (BUILD.md): Node says the same to Node, the program says its own
	// Node says its own path where the program, which starts no `node` to ask `who`, says the word
	["Node's path", (t) => t.replace(/spawnSync [^ "]*\/node(?=[ "\\])/g, "spawnSync node")],
	// Only this repeated config fault has a parser message cut at 160, possibly mid-word on a long path.
	// Keep the filename and reason through `cannot be used:` in the line and logs. Other JSON errors still owe their place.
	["the clipped config error", (t) => t.replace(/((?:UNREADABLE - |"thing":")config: could not be read on two passes in a row \(EPARSE\) (?:\\.|[^"\\\r\n])*? cannot be used:) (?:\\.|[^"\\\r\n])+/g, "$1")],
	// a file that is not JSON is said with its place, not in V8's words
	["V8's place", (t) => t.replace(/Expected property name or '\}' in JSON at position \d+ \(line (\d+) column (\d+)\)/g, "it is not valid JSON at line $1 column $2")],
	// ... and the age of what is dated from the fixed instant, which a minute may pass between the two sides (its `since` is compared)
	["the age of a letter dated from the fixed instant", (t) => t.replace(/\bunread (1[7-9]\d|[23]\d\d) min\b/g, "unread <long> min")],
	// ... and of a dialog "since" a time no date holds, counted in tens of millions of minutes or more
	["an age no date holds", (t) => t.replace(/\bfor \d{8,} min\b/g, "for <ages> min")],
	["V8's words with no place", (t) => t.replace(/Unexpected end of JSON input|Unexpected token '(?:[^'\n]{1,6})', "(?:[^"\n]{0,40})" is not valid JSON/g, "it is not valid JSON at line 1 column 1")],
	// a lock's error is its code
	["the fields of Node's error", (t) => t.replace(/"errno":-?\d+,("code":"\w+"),"syscall":"\w+","path":"[^"]*"(,"dest":"[^"]*")?/g, "$1")],
	// a stack, in a file a stand-in session wrote what Node said in
	["Node's stack", (t) => t.replace(/(\n {4}at [^\n]*)+/g, "")],
]
function smooth(t, without) {
	return SMOOTH.reduce((text, [name, rule]) => (name === without ? text : rule(text)), t)
}

// ── the random mix ───────────────────────────────────────────────────────────────────────────────────────────────────
function mixed(rnd) {
	const maybe = (p) => rnd() < p
	const names = Object.keys(AGENTS)
	const w = { keepAliveS: maybe(0.85) ? 0.1 : 0.3 }   // two passes, or three: a tiny time would be one or two by the millisecond
	for (const [k, v, p] of [["unreadMin", 10, 0.7], ["tasks", "T.tsv", 0.5], ["stuckMin", 10, 0.6], ["memoryMb", any(rnd, [1, 1e9]), 0.4], ["repeatMin", any(rnd, [5, 30, 500]), 0.3], ["note", "a note", 0.3]]) if (maybe(p)) w[k] = v
	if (w.unreadMin && maybe(0.6)) w.letters = any(rnd, [["ex/in"], ["ex/in", "ex/gone"], ["ex/out", "ex/in"]])
	if (maybe(0.1)) w.leave = { [any(rnd, names)]: any(rnd, ["2099-01-01", "2000-01-01"]) }
	const c = { ...CFG, teams: any(rnd, [{ app: ["web"] }, { app: ["web", "db"] }, { web: ["db"] }]), watch: w }
	if (maybe(0.5)) c.usage = { session: 80, ...(maybe(0.5) ? { week: 90 } : {}) }
	const who = maybe(0.7) ? "leader" : any(rnd, ["app", "web"])
	const age = (limit) => any(rnd, [limit / 3, limit - 20_000, limit + 2000, limit * 4])
	const recs = { busy: () => busy, idle: () => idle, dialog: () => dialog(age(10 * MIN)), torn: () => torn, shell: () => record({ status: "shell" }) }
	const sessions = names.slice(1).flatMap((a) => (maybe(0.6) ? [{ in: a, record: recs[any(rnd, Object.keys(recs))]() }] : []))
	const mails = Array.from({ length: maybe(0.15) ? 13 : Math.floor(rnd() * 3) }, (_, i) => [`m${i}.json`, age(10 * MIN), any(rnd, names)])
	const lets = Array.from({ length: Math.floor(rnd() * 4) }, (_, i) => [`ex/${any(rnd, ["in", "out"])}/l${i}.md`, age(any(rnd, [10 * MIN, 24 * HOUR])), maybe(0.5) ? `---\nAnswers: l${Math.floor(rnd() * 4)}.md\n---\n` : "x"])
	const asks = []
	for (const a of names) for (const b of names) if (a !== b && maybe(0.15)) asks.push([a, b, any(rnd, [MIN, HOUR, 40 * HOUR])])
	const starts = names.filter(() => maybe(0.15)).map((a) => [a, any(rnd, [MIN, 20 * MIN, 30 * HOUR])])
	const tasks = Array.from({ length: Math.floor(rnd() * 4) }, () => any(rnd, ["2026-01-02 03:04\ta task\tsrc", "2025-01-02 03:04\tolder\t", "2099-01-01 00:00\tlater\tsrc", "no row", "2026-02-30 00:00\tx\ty"])).join("\n")
	const over = maybe(0.3) ? { session: { resets: any(rnd, [-5, 3600, 3900]), pct: 91, T: 80 } } : {}
	const usage = maybe(0.7) ? { ms: any(rnd, [0, 0, 31 * MIN, 3 * HOUR]), five: any(rnd, [10, 85, 99]), seven: any(rnd, [10, 95]), resets: any(rnd, [null, 3600, -10]) } : null
	const kept = []
	const keys = ["memory", "mail|m0.json", "mail|m1.json", "task|2026-01-02 03:04|a task", "fault|inbox|ENOTDIR", "fault|letters ex/gone|ENOENT", "fault|tasks|ENOENT", "fault|usage|ENOENT", "dialog|web|5", "usage|session|null|80", "letter|/x|1", "badrow|1|no row"]
	for (const k of keys) if (maybe(0.15)) kept.push([k, any(rnd, [MIN, 31 * MIN, 3 * HOUR, 13 * HOUR]), any(rnd, ["repeat", "slow", "never"]), maybe(0.3) ? any(rnd, [MIN, 11 * MIN]) : null])
	const norun = asks.filter(() => maybe(0.3)).map(([a, , ms]) => [a, ms, any(rnd, [MIN, 20 * MIN, 13 * HOUR])])
	const seenFirst = names.filter(() => maybe(0.3)).map((a) => [a, any(rnd, ["turn", "norun", "dialog"]), any(rnd, [MIN, 4 * MIN, 30 * MIN])])
	const pass = any(rnd, [null, MIN, MIN, 6 * MIN])
	const heard = any(rnd, [null, null, { pid: 999999999, start: 1, boot: "x" }])
	const box = maybe(0.05)
	const setup = step((D) => {
		// one instant for every time of the case: two ages that are equal give two equal times on both sides (the causes are sorted by them, ties by name)
		const at0 = Date.now(), back = (ms) => at0 - ms
		for (const [name, ms, from] of mails) if (!box) write(D, `.comm/inbox/${who}/${name}`, msg({ from, ts: iso(back(ms)) }))
		if (box) write(D, `.comm/inbox/${who}`, "x")
		mkdirSync(join(D, "ex/in"), { recursive: true })
		for (const [rel, ms, text] of lets) { write(D, rel, text); utimesSync(join(D, rel), back(ms) / 1000, back(ms) / 1000) }
		const at = {}
		for (const [a, b, ms] of asks) { at[a] ??= back(ms); write(D, `.comm/asked/${a}/${b}`, iso(back(ms))) }
		for (const [a, ms] of starts) write(D, `.comm/handoff/${a}.log`, `${JSON.stringify({ at: iso(back(ms)), event: "start" })}\n`)
		if (tasks) write(D, "T.tsv", `${tasks}\n`)
		if (usage) {
			const resets = usage.resets === null ? null : Math.floor(Date.now() / 1000) + usage.resets
			write(D, USAGE, { v: 1, at: back(usage.ms), five_hour: { pct: usage.five, resets_at: resets }, seven_day: { pct: usage.seven, resets_at: resets } })
		}
		const said = Object.fromEntries(kept.map(([k, ms, pace, gone]) => [k, { at: back(ms), pace, ...(gone === null ? {} : { goneSince: back(gone) }) }]))
		for (const [a, , ms] of norun) if (at[a]) said[`norun|${a}|${at[a]}`] = { at: back(ms), pace: "never" }
		write(D, `.comm/watch/${who}.state.json`, { said, over: Object.fromEntries(Object.entries(over).map(([k, o]) => [k, { resets_at: Math.floor(Date.now() / 1000) + o.resets, pct: o.pct, T: o.T }])), floors: {}, unseen: Object.fromEntries(seenFirst.map(([a, what, ms]) => [a, { what, since: back(ms) }])), pass: pass === null ? null : back(pass), heard })
	})
	// both runs under one session; a share under two, the first gone, as a relay by a new process is
	const how = { kept: !maybe(0.15) }, dir = who === "leader" ? "." : who
	return watch("mix", {}, { config: c, sessions, steps: [setup, run(dir, EVERY, how), run(dir, EVERY, how)] })
}

// ── a pass that is held ──────────────────────────────────────────────────────────────────────────────────────────────
// The tasks file is a FIFO nobody writes: the pass never ends. Node's watch cannot be stopped there (its handlers wait
// for the pass); the program ends all the same, says so and releases its lock. Played with the program alone.
/** A check plays the program alone: `sc`'s steps, its files read back, and the said of each step. */
const alone = (bin, k, sc, env = {}) => {
	const r = play(k, sc, { cmd: [bin, "watch"], probe: [bin, "watch", "probe"], port: true, env: { ...env, TOOLBOX_BIN: oracleHeld().bin } })
	if (r.cuts.length) throw new Error(`${sc.name}: cut at ${r.cuts.join(", ")}`)
	const said = (kind) => r.out.filter((p) => p.kind === kind).map((p) => Buffer.from(p.body, "latin1").toString("utf8"))
	return { exit: said("exit"), stdout: said("stdout"), stderr: said("stderr"), left: new Map(r.files.map((f) => [f.name, f.body.slice(f.body.indexOf("\n") + 1)])) }
}
const CANNOT = /cannot block signals here/

const CHECKS = [{
	// Node has no `env` to ask: it hears a signal by itself. The stand-in ends the loop at its 20th start.
	name: "an env that ends well and blocks nothing is tried once, said, and the watch goes on",
	control: 'env x true; exec "$REAL" "$@"',
	play: (bin, k) => {
		const env = { mode: 0o755, content: '#!/bin/sh\necho x >> "${0%/*}/log"\n[ $(wc -l < "${0%/*}/log") -le 20 ] || exit 9\nshift\nexec "$@"\n' }
		const r = alone(bin, k, watch("an env that blocks nothing", {}, { env: { PATH: "$D/.bin:/usr/bin:/bin" }, files: { ".bin/env": env }, steps: [run()] }))
		const faults = [], starts = (r.left.get(".bin/log") ?? "").split("\n").length - 1
		if (starts !== 1) faults.push(`${starts} starts of env, 1 wanted`)
		if (r.exit[0] !== "3" || !/ KEEP-ALIVE - /.test(r.stdout[0] ?? "")) faults.push(`exit ${r.exit[0]}, ${JSON.stringify(r.stdout[0])}: the watch did not go on to its end`)
		if (!CANNOT.test(r.stderr[0] ?? "")) faults.push(`nothing said of it: ${JSON.stringify(r.stderr[0])}`)
		return faults
	},
}, {
	// Hold the original inode open across replacement. Prove the second exec used the replacement's path.
	name: "a program replaced during the watch starts again under its own name",
	control: 'exec "$REAL" "$@"',
	play: (bin, k) => {
		const copy = join(k.T, "watch copy"), launcher = join(k.T, "start-replaced")
		copyFileSync(bin, copy)
		chmodSync(copy, 0o755)
		writeFileSync(launcher, `#!/bin/sh
set -e
exec 3<"$COPY"
rm "$COPY"
cp "$ORIGINAL" "$COPY"
chmod 755 "$COPY"
exec /proc/self/fd/3 "$@"
`, { mode: 0o755 })
		const env = `#!/bin/sh
if [ "$1" = --block-signal=TERM,INT,HUP ] && [ "$2" != cat ]; then
	printf '%s\\n' "$2" >> .h/reexec
fi
exec /usr/bin/env "$@"
`
		const r = alone(launcher, k, watch("replaced", {}, {
			env: { PATH: "$D/.bin:/usr/bin:/bin", ORIGINAL: bin, COPY: copy },
			files: { ".bin/env": { mode: 0o755, content: env } }, steps: [run()],
		}))
		const faults = []
		if (r.exit[0] !== "3" || !/ KEEP-ALIVE - /.test(r.stdout[0] ?? "")) faults.push(`exit ${r.exit[0]}, ${JSON.stringify(r.stdout[0])}, ${JSON.stringify(r.stderr[0])}`)
		const path = r.left.get(".h/reexec")
		if (path !== Buffer.from(copy + "\n").toString("latin1")) faults.push(`wanted one restart at ${copy}, got ${JSON.stringify(path)}`)
		return faults
	},
}, {
	// `env` would read the path as a variable and start the machine's own `watch`
	name: "a program under a folder whose name holds = says it cannot block, and watches",
	control: '"$REAL" "$@" >/dev/null; exit $?',
	play: (bin, k) => {
		const odd = join(k.T, "a=b"), copy = join(odd, "toolbox")
		mkdirSync(odd, { recursive: true })
		copyFileSync(bin, copy)
		chmodSync(copy, 0o755)
		const r = alone(copy, k, watch("a program under a = folder", {}, { steps: [run()] }))
		const faults = []
		if (r.exit[0] !== "3" || !/ KEEP-ALIVE - /.test(r.stdout[0] ?? "")) faults.push(`exit ${r.exit[0]}, ${JSON.stringify(r.stdout[0])}, ${JSON.stringify((r.stderr[0] ?? "").slice(0, 120))}`)
		if (!CANNOT.test(r.stderr[0] ?? "")) faults.push(`nothing said of it: ${JSON.stringify(r.stderr[0])}`)
		return faults
	},
}, {
	// A177
	name: "two watches started at once: one runs, the other is refused",
	control: '"$REAL" "$@"; exit 0',
	play: (bin, k) => {
		const r = alone(bin, k, watch("two at once", { keepAliveS: 60 }, { steps: [held(`W ${LONG}\nW ${LONG}\nsleep 1\ncat "$O"/status* > "$O/early" 2>/dev/null\nfor n in 1 2; do [ -s "$O/status$n" ] || kill -TERM $(pid $n); done\nended 1\nended 2`)] }))
		const faults = [], ends = [r.left.get(".h/status1"), r.left.get(".h/status2")].sort()
		if (r.left.get(".h/early") !== "2\n") faults.push(`ended within a second: ${JSON.stringify(r.left.get(".h/early"))}, one refusal wanted`)
		if (String(ends) !== "143\n,2\n") faults.push(`exits ${JSON.stringify(ends)}, 2 and 143 wanted`)
		for (const name of [".comm/watch/leader.json", ".comm/watch/leader.json.taking"]) if (r.left.has(name)) faults.push(`${name} is left`)
		return faults
	},
}, {
	// A NAMED difference: Node's handler waits for the pass in hand, which then says its cause, marks it and exits 0. The
	// (`j`, not `i`: `till` counts in `i`, and the shell has one scope)
	// mail is written after the TERM, so any pass that finds it began after the watch was told to stop. Twelve times: the
	// signals are read every 200 ms and a pass comes every 50.
	name: "a watch told to stop marks nothing",
	// it hands the TERM on and waits twice: a shell that dies alone leaves the watch and its lock, and the next one is refused
	control: '"$REAL" "$@" & c=$!; trap "kill -TERM $c" TERM; wait $c; wait $c; exit 0',
	play: (bin, k) => {
		const times = 12, body = `for j in ${Array.from({ length: times }, (_, i) => i + 1).join(" ")}; do
rm -f .comm/watch/leader.state.json .comm/inbox/leader/a.json
W "$@" --every 0.05
up
kill -TERM $(pid $j)
printf '{"from":"web","ts":"2026-01-01T00:00:00Z"}' > .comm/inbox/leader/.a; mv .comm/inbox/leader/.a .comm/inbox/leader/a.json
ended $j
grep -q 'mail|' .comm/watch/leader.state.json 2>/dev/null && echo $j >> "$O/marked"
done`
		const r = alone(bin, k, watch("told to stop", { unreadMin: 10, keepAliveS: 60 }, { files: { ".comm/inbox/leader/.k": "" }, steps: [held(body, [], "reaped", 40_000)] }))
		const faults = []
		for (let i = 1; i <= times; i++) {
			const status = r.left.get(`.h/status${i}`), line = r.left.get(`.h/out${i}`) ?? ""
			if (status !== "143\n" || !/ STOPPED - a signal, SIGTERM - /.test(line) || /MAIL/.test(line)) faults.push(`time ${i}: exit ${JSON.stringify(status)}, ${JSON.stringify(line.slice(0, 120))}`)
		}
		if (r.left.has(".h/marked")) faults.push(`mail marked as said in times ${JSON.stringify(r.left.get(".h/marked"))}`)
		if (r.left.has(".h/never")) faults.push(r.left.get(".h/never"))
		return faults
	},
}, {
	name: "a stop ends a pass that is held",
	control: '"$REAL" "$@" >/dev/null; exit $?',
	play: (bin, k) => {
		const sc = watch("a pass that is held", { tasks: "T", keepAliveS: 60 }, { files: { T: { fifo: true } }, steps: [held(`W "$@" --every 30\ntill '[ -s .comm/watch/leader.json ]'\nsleep 0.5\nkill -TERM $(pid 1)\nsleep 1.2\n[ -s "$O/status1" ] && : > "$O/in-time"\n[ -s "$O/status1" ] || kill -9 $(pid 1)\nended 1`)] })
		const { left } = alone(bin, k, sc)
		const faults = []
		if (!left.has(".h/in-time")) faults.push("not over within 1.2 s of a TERM")
		if (left.get(".h/status1") !== "143\n") faults.push(`exit ${JSON.stringify(left.get(".h/status1"))}, 143 wanted`)
		if (!/STOPPED - a signal, SIGTERM - since/.test(left.get(".h/out1") ?? "")) faults.push(`no line of the stop: ${JSON.stringify(left.get(".h/out1"))}`)
		if (left.has(".comm/watch/leader.json")) faults.push("its lock is left")
		return faults
	},
}, {
	// The first open of T follows the scan of letters. Keep its writer open until TERM is pending, then let the pass finish.
	name: "a stop in the first pass keeps the letters floor without marking the letter",
	control: 'if [ -f .h/status1 ]; then mv .comm/watch/leader.state.json .h/lost; fi; exec "$REAL" "$@"',
	play: (bin, k) => {
		const body = `W "$@" --every 0.1
timeout 5 /bin/sh -c 'exec 3>T; kill -TERM "$1"' sh "$(pid 1)" || echo "no stop during the read" >> "$O/never"
ended 1`
		const faults = []
		const over = { resets_at: SOON(), pct: 95, T: 80 }, firstSeen = unseen("web", "norun", 2 * MIN)
		const seed = state({ pass: ago(MIN), over: { session: over }, unseen: firstSeen })
		const restart = step((D) => {
			rmSync(join(D, "T"))
			write(D, "T", "")
			const path = join(D, ".comm/watch/leader.state.json")
			if (!existsSync(path)) return faults.push("the stop left no state")
			const st = JSON.parse(readFileSync(path, "utf8"))
			if (!isDeepStrictEqual(st.over?.session, over)) faults.push("the stop lost over.session")
			if (!isDeepStrictEqual(st.unseen?.web, firstSeen.web)) faults.push("the stop lost unseen.web")
			const floor = st.floors?.[join(D, "ex/in")]
			if (!Number.isFinite(floor) || floor !== st.pass - 24 * HOUR) return faults.push("the first 24 h floor is missing or wrong")
			if (!st.said || Object.keys(st.said).length) faults.push("the first pass must leave an empty said")
			// Just inside the saved day, outside a new one. No race against the time it takes to start the watch.
			const at = (floor + 1) / 1000
			utimesSync(join(D, "ex/in/a.md"), at, at)
		})
		const r = alone(bin, k, letters("the first floor", { watch: { tasks: "T" }, files: { T: { fifo: true } }, steps: [old("ex/in/a.md", 23 * HOUR), seed, held(body), restart, run()] }))
		const line = r.left.get(".h/out1") ?? ""
		if (r.left.has(".h/never")) faults.push(r.left.get(".h/never"))
		if (r.left.get(".h/status1") !== "143\n" || !/ STOPPED - a signal, SIGTERM - /.test(line) || / LETTER - /.test(line)) faults.push(`the first watch did not stop cleanly: ${JSON.stringify(line)}`)
		if (r.exit[0] !== "0" || !/ LETTER - letter a\.md unread /.test(r.stdout[0] ?? "")) faults.push(`the next watch lost a.md: ${JSON.stringify(r.stdout[0])}`)
		return faults
	},
}, {
	// The line and the log use the same instant, even over midnight. Compare before smoothing either one.
	name: "the clock at the head of the line is local in Tokyo",
	control: 'TZ=UTC exec "$REAL" "$@"',
	play: (bin, k) => {
		const r = alone(bin, k, watch("Tokyo", {}, { env: { TZ: "Asia/Tokyo" }, steps: [run()] }))
		const log = r.left.get(".comm/watch/log.jsonl")
		const at = Date.parse(JSON.parse(log || "{}").at)
		if (!Number.isFinite(at)) return ["missing time in the watch log"]
		const clock = iso(at + 9 * HOUR).slice(11, 19)
		return r.exit[0] === "3" && r.stdout[0]?.startsWith(`${clock} KEEP-ALIVE - `) ? [] : [`wanted ${clock} in Tokyo, got ${JSON.stringify(r.stdout[0])}`]
	},
}]

export const tool = { word: "watch", script: "watch.mjs", smooth, reads: () => false, coverControl: "a conversation cleared while the watch runs", throwControl: "a lock that cannot be taken, by probe", scenarios: SCENARIOS, controls: CONTROLS, checks: CHECKS, mixed }
