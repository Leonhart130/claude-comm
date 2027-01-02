/**
 * Claude Toolbox PORT JUDGE, the hooks: `node <agent>/.claude/comm-hook.mjs <event>` against
 * `toolbox hook <event> <that file>`, in one project of one state (test/port/core.mjs).
 *
 * The stub is the text install.mjs writes, taken once from a real install into a throwaway folder; the bus beside it is a
 * copy of bin/, except wake.mjs and relay.mjs, which are STAND-INS: they note their arguments, their folder and the files
 * they see at that moment in `calls.log`, so that the order of "mail taken", "registry written" and "doorbell rung" is
 * compared. The real ones type into windows and never run from here: the PATH of every command starts with blockers for
 * kitten, kitty, notify-send and systemd-run. Every command runs under a stand-in session: between this machine's real
 * sessions and a command there is always one. The program is never told where the bus is (no TOOLBOX_BIN).
 *
 *   node test/port-agree.mjs --tool hook
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, chmodSync, symlinkSync, unlinkSync, renameSync, utimesSync, openSync, closeSync, readlinkSync, constants } from "node:fs"
import { join, dirname } from "node:path"
import { spawnSync, execFileSync, spawn } from "node:child_process"
import { tmpdir } from "node:os"
import { held as oracleHeld } from "./oracle.mjs"
import { PKG, S, put, msg, mail, mode, aged, random, any, DIR, FIFO, link, tickOf, play } from "./core.mjs"

const NODE_DIR = dirname(process.execPath)
const NOKITTY = [join(PKG, "exchange", "arms-alone", "nokitty"), join(PKG, "..", "..", "..", "exchange", "arms-alone", "nokitty")].find((d) => existsSync(join(d, "kitten")))
const BLOCKED = ["kitten", "kitty", "notify-send", "systemd-run"]
export const PATH = [...(NOKITTY ? [NOKITTY] : []), "$D/../block", NODE_DIR, "/usr/bin", "/bin"].join(":")
/** One minute's mark, taken once: what a file of a state holds is the same bytes on both sides. */
const BASE = Math.floor(Date.now() / 60_000) * 60_000
/** An hour ahead: "just now" however long the run has been going. */
const LATER = new Date(BASE + 3_600_000).toISOString()

// ── what install.mjs writes, taken once ──────────────────────────────────────────────────────────────────────────────
let made
export function installed() {
	if (made) return made
	const T = mkdtempSync(join(tmpdir(), "port-hook-tpl-"))
	try {
		for (const d of ["p/.comm", "p/app", "p/web", "home", "block"]) mkdirSync(join(T, d), { recursive: true })
		for (const b of BLOCKED) writeFileSync(join(T, "block", b), "#!/bin/sh\nexit 1\n", { mode: 0o755 })
		put(T, "p/.comm/config.json", { leader: "leader", agents: { leader: ".", app: "app", web: "web" } })
		const env = { HOME: join(T, "home"), TZ: "UTC", PATH: [join(T, "block"), NODE_DIR, "/usr/bin", "/bin"].join(":") }
		const r = spawnSync(process.execPath, [join(oracleHeld().root, "install.mjs"), join(T, "p")], { env, encoding: "utf8", timeout: 60_000 })
		if (r.status !== 0) throw new Error(`install.mjs failed: ${r.stderr || r.stdout}`)
		const bin = join(T, "p", ".comm", "bin")
		made = { stub: readFileSync(join(T, "p", "app", ".claude", "comm-hook.mjs"), "utf8"), bin: readdirSync(bin).filter((n) => n.endsWith(".mjs")).map((n) => [n, readFileSync(join(bin, n))]) }
		if (!made.stub.includes("session-start")) throw new Error("the stub was not taken")
	} finally { rmSync(T, { recursive: true, force: true }) }
	return made
}

/** `wake` or `relay`: what it was asked, what it saw, what it was given (its descriptors 0 to 2, the names of its
 *  environment) and whether it leads a session of its own (`OWN_UNSAID`: not said). `then`: what it does after. */
const standIn = (tool, flag, then = "") => `import { appendFileSync, writeFileSync, readdirSync, existsSync, rmSync, readFileSync, readlinkSync, openSync, closeSync, constants } from "node:fs"
import { join } from "node:path"
const argv = process.argv.slice(2), D = argv[argv.indexOf("${flag}") + 1]
const ls = (rel) => { try { return readdirSync(join(D, rel), { recursive: true }).filter((n) => !String(n).startsWith("bin")).sort() } catch (e) { return [e.code] } }
const stat = readFileSync("/proc/self/stat", "utf8"), own = Number(stat.slice(stat.lastIndexOf(") ") + 2).split(" ")[3]) === process.pid
const what = (fd) => { try { const to = readlinkSync("/proc/self/fd/" + fd); return to === "/dev/null" ? "null" : /^(pipe|socket):/.test(to) ? to.split(":")[0] : "file" } catch (e) { return e.code } }
// the coverage variable is the judge's own, on Node's side alone
const names = Object.keys(process.env).filter((n) => n !== "NODE_V8_COVERAGE").sort()
appendFileSync(join(D, "calls.log"), JSON.stringify({ tool: "${tool}", argv, cwd: process.cwd(), own: process.env.OWN_UNSAID ? "unsaid" : own, fds: [0, 1, 2].map(what), env: names, comm: ls(".comm"), registry: ls(".run/claude-comm/sessions") }) + "\\n")
${then}
`
const SLEEP = "const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)\n"
export const WAKE_FAILS = `console.log("wake says"); console.error("wake complains"); process.exitCode = 1`
// asked to end, it says so and ends well: only a TERM can be answered, and the caller then reads a success
export const WAKE_HANGS = `process.on("SIGTERM", () => { appendFileSync(join(D, "calls.log"), "wake: asked to end\\n"); process.exit(0) })\nsetTimeout(() => {}, 12_000)`
/** The first call that finds `hold` takes it and waits for `release`: another hook runs meanwhile. */
const WAKE_HELD = `${SLEEP}if (existsSync(join(D, "hold"))) { rmSync(join(D, "hold")); for (let i = 0; i < 400 && !existsSync(join(D, "release")); i++) sleep(20) }`

/** A reaper that lives on a second, and says when it ends. */
const RELAY_LIVES = `${SLEEP}sleep(1000); appendFileSync(join(D, "reaper.done"), "x")`
/** A wake that takes its time and leaves its word at its end: what starts after it sees the word. */
const WAKE_SLOW = `${SLEEP}sleep(500); writeFileSync(join(D, ".comm", "woke"), "")`
/** While it rings, somebody reads the log: a send left waiting there gets its answer and goes on. */
const WAKE_OPENS_LOG = `${SLEEP}try { closeSync(openSync(join(D, ".comm", "log.jsonl"), constants.O_WRONLY | constants.O_NONBLOCK)); sleep(500) } catch {}`

/** The bus and the three stubs at D; then what the scenario changes of them. */
export function setup(H, D, o = {}) {
	const { stub, bin } = installed()
	mkdirSync(join(D, ".comm", "bin"), { recursive: true })
	for (const [n, text] of bin) writeFileSync(join(D, ".comm", "bin", n), text)
	writeFileSync(join(D, ".comm", "bin", "wake.mjs"), standIn("wake", "--root", o.wake))
	writeFileSync(join(D, ".comm", "bin", "relay.mjs"), standIn("relay", "--reap", o.relay))
	for (const a of ["", "app", "web"]) put(D, join(a, ".claude", "comm-hook.mjs"), stub)
	const block = join(dirname(D), "block")
	mkdirSync(block, { recursive: true })
	for (const b of BLOCKED) writeFileSync(join(block, b), "#!/bin/sh\nexit 1\n", { mode: 0o755 })
	const path = PATH.replaceAll("$D", D)
	const found = spawnSync("/bin/sh", ["-c", "command -v kitten"], { env: { PATH: path }, encoding: "utf8" }).stdout.trim()
	if (found !== join(NOKITTY ?? join(D, "..", "block"), "kitten")) throw new Error(`a kitten that is not blocked is first on PATH (${found})`)
	for (const f of [o.after ?? []].flat()) f(D, H)
}

// ── a state ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export const AGENTS = { leader: ".", app: "app", web: "web" }
export const CFG = { leader: "leader", agents: AGENTS, usage: { session: 85, week: 93 }, relay: { app: { at: 150_000 } } }
const cfg = (more) => ({ ...CFG, ...more })
export const call = (tokens, more = {}) => JSON.stringify({ type: "assistant", isSidechain: false, message: { role: "assistant", usage: { input_tokens: tokens } }, ...more })
export const USER = JSON.stringify({ type: "user", message: { role: "user", content: "go" } })
const transcript = (...lines) => ({ "t.jsonl": [USER, ...lines].join("\n") + "\n" })
const write = (rel, v) => (D) => put(D, rel, typeof v === "function" ? v(D) : v)
const OURS = { statusLine: { type: "command", command: 'node "$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs" statusline' } }
const fed = write("app/.claude/settings.json", OURS)
export const reading = (five, week, more = {}) => write(".run/claude-comm/usage.json", (D) => ({
	v: 1, at: BASE - 7_200_000, five_hour: { pct: five, resets_at: 1_900_000_000 }, seven_day: { pct: week, resets_at: 1_900_500_000 },
	session: "sess-of-reading-123", project: D, ...more,
}))
const inbox = (agent, n, more = (i) => ({})) => Object.fromEntries(Array.from({ length: n }, (_, i) => mail(agent, `m${i}.json`, msg({ id: `m${i}`, from: agent === "leader" ? "app" : "leader", to: agent, note: `n${i}`, ...more(i) }))))
const marked = (names) => ({ ".comm/wake/looked": JSON.stringify(names) })
const noMail = { ".comm/inbox/app": DIR, ".comm/inbox/leader": DIR }

export const STUBS = { leader: "$D/.claude/comm-hook.mjs", app: "$D/app/.claude/comm-hook.mjs", web: "$D/web/.claude/comm-hook.mjs" }
/** One hook of `agent`, run from its folder under a stand-in session whose id is `s`. */
export const hook = (event, stdin, { agent = "app", stub = STUBS[agent], ...more } = {}) => ({ args: [event, stub], in: agent === "leader" ? "." : agent, stdin, under: 1, record: {}, ...more })
export const payload = (more = {}) => ({ session_id: "s", transcript_path: "$D/t.jsonl", cwd: "$D/app", ...more })
export const post = (more, opts) => hook("post-tool", payload({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "true" }, tool_response: { stdout: "" }, ...more }), opts)
export const stopped = (more, opts) => hook("stop", payload({ hook_event_name: "Stop", stop_hook_active: false, ...more }), opts)
export const started = (more, opts) => hook("session-start", payload({ hook_event_name: "SessionStart", source: "startup", ...more }), opts)
const bar = (input, opts) => hook("statusline", input, opts)

/** A scenario of this file: its project gets the bus, the stubs and the stand-ins. */
export const H = (name, sc) => S(name, { config: CFG, ...sc, env: { PATH, ...(sc.env ?? {}) }, home: (home, D) => setup(home, D, sc) })

/** After a hook that leaves a relay starting on its own: wait until it is gone. */
export const settled = { do: (D) => {
	const needle = join(D, ".comm", "bin", "relay.mjs")
	const runs = () => readdirSync("/proc").some((p) => { if (!/^\d+$/.test(p)) return false; try { return readFileSync(`/proc/${p}/cmdline`, "utf8").includes(needle) } catch { return false } })
	for (let i = 0; i < 300; i++) { if (!runs()) return; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20) }
	throw new Error("the relay stand-in did not end")
} }

// ── two hooks at once ────────────────────────────────────────────────────────────────────────────────────────────────
const nap = (ms = 20) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
/** Starts one hook of this side on its own: what it says and its exit go to files of D. */
const background = (D, { line, here, env, pids, ticks }, event, stdin, agent) => {
	const argv = line([event, here(STUBS[agent])])
	const input = join(D, "bg.in")
	writeFileSync(input, here(JSON.stringify(stdin)))
	const script = '"$@" < "$0/bg.in" > "$0/bg.out" 2> "$0/bg.err"; echo $? > "$0/bg.exit"'
	const child = spawn("/bin/sh", ["-c", script, D, ...argv], { argv0: "claude", cwd: join(D, agent === "leader" ? "." : agent), env, stdio: "ignore", detached: true })
	child.unref()
	// its session is a stand-in like any other: its number and its start are said by rank
	pids.push(child.pid)
	ticks.push(tickOf(child.pid))
	return child.pid
}
const ended = (D) => existsSync(join(D, "bg.exit")) && readFileSync(join(D, "bg.exit"), "utf8") !== ""
/** Returns once the hook's doorbell holds it. */
const held = (event, stdin, agent = "app") => ({ do: (D, side) => {
	writeFileSync(join(D, "hold"), "")
	background(D, side, event, stdin, agent)
	for (let i = 0; i < 400 && existsSync(join(D, "hold")); i++) nap()
	if (existsSync(join(D, "hold"))) throw new Error("the first hook never rang")
} })
const released = { do: (D) => {
	writeFileSync(join(D, "release"), "")
	for (let i = 0; i < 500 && !ended(D); i++) nap()
	if (!ended(D)) throw new Error("the first hook did not end")
} }

/** Is a process of this project stopped at the opening of a pipe? */
const waitsOnPipe = (D) => readdirSync("/proc").some((p) => { if (!/^\d+$/.test(p)) return false; try { return readFileSync(`/proc/${p}/wchan`, "utf8") === "wait_for_partner" && readlinkSync(`/proc/${p}/cwd`).startsWith(D) } catch { return false } })
/** A turn's end held at its count, a pipe nobody writes: it has read its mail and has not moved it yet. */
let first
const heldAtCount = (stdin) => ({ do: (D, side) => {
	first = background(D, side, "stop", stdin, "app")
	for (let i = 0; i < 500 && !waitsOnPipe(D); i++) nap()
	if (!waitsOnPipe(D)) { try { process.kill(-first, "SIGKILL") } catch {} throw new Error("the first stop never stopped at its count") }
} })
/** The second stop wrote its count into the pipe and so let the first go: the first's own count waits for a reader. */
const releasedAtCount = { do: (D) => {
	const fd = openSync(join(D, ".comm", "stop", "app.json"), constants.O_RDONLY | constants.O_NONBLOCK)
	try { for (let i = 0; i < 500 && !ended(D); i++) nap() } finally { closeSync(fd) }
	if (!ended(D)) { try { process.kill(-first, "SIGKILL") } catch {} }
} }

// ── post-tool ────────────────────────────────────────────────────────────────────────────────────────────────────────
const quiet = { ...noMail, ...transcript(call(1000)) }
const unseen = { ...inbox("leader", 1), ...marked([]), ...transcript(call(1000)) }
const NOT_OBJECTS = ["", "[]", "null", "7", '"x"', "{", "\uFEFF" + JSON.stringify({ agent_id: "x" }), Buffer.from('{"a":"\xff"}', "latin1")]
const tried = (v) => write(".comm/wake/tried", v)
const due = (more) => write(".comm/relay/app.due.json", (D) => ({ transcript: join(D, "t.jsonl"), ...more }))
const record = (more) => write(".comm/relay/app.json", (D) => ({ transcript: join(D, "t.jsonl"), armed_at: "2026-05-28T10:00:00.000Z", relayed: null, relay_pid: 999999999, ...more }))
const handoff = { app: { at: 150_000, handoff: { file: "  app/HANDOFF.md ", how: "write it\u00a0" } } }

const POST = [
	H("post-tool: nothing to say", { files: quiet, steps: [post()] }),
	H("post-tool: a message nobody looked at rings once", { files: unseen, steps: [post(), post()] }),
	H("post-tool: the session's own mail is not rung for", { files: { ...inbox("app", 2), ...marked([]), ...transcript() }, steps: [post(), post({}, { agent: "leader" })] }),
	H("post-tool: the first look, a young message and an old one", { files: { ...transcript(), ".comm/inbox/leader/old.json": aged(3, JSON.stringify(msg())), ".comm/inbox/web/new.json": msg({ to: "web" }) }, steps: [post(), post()] }),
	H("post-tool: the first look, old messages alone", { files: { ...transcript(), ".comm/inbox/leader/old.json": aged(3, JSON.stringify(msg())) }, steps: [post(), post()] }),
	H("post-tool: no inbox at all", { files: transcript(), steps: [post()] }),
	H("post-tool: the inbox is a file", { files: { ...transcript(), ".comm/inbox": "x" }, steps: [post()] }),
	H("post-tool: an inbox that cannot be listed", { files: { ...inbox("leader", 1), ...transcript() }, after: (D) => { mkdirSync(join(D, ".comm", "inbox", "web")); chmodSync(join(D, ".comm", "inbox", "web"), 0) }, steps: [post()] }),
	H("post-tool: names that are no message", { files: { ...transcript(), ".comm/inbox/leader/a.json.tmp": "x", ".comm/inbox/stray": "x", ".comm/inbox/leader/d.json": DIR, ".comm/inbox/web/é\u{1F600}.json": "x", ...marked([]) }, steps: [post(), post()] }),
	...[["{", "broken"], ["{}", "an object"], ['"x"', "a text"], ['[1,null,"leader/m0.json"]', "a list with other things"], ["null", "null"]].map(([mark, what]) =>
		H(`post-tool: the mark is ${what}`, { files: { ...inbox("leader", 2), ...transcript(), ".comm/wake/looked": mark }, steps: [post(), post()] })),
	H("post-tool: the mark is a folder", { files: { ...inbox("leader", 1), ...transcript(), ".comm/wake/looked": DIR }, steps: [post(), post()] }),
	H("post-tool: a wake that fails is not asked again for a minute", { wake: WAKE_FAILS, files: unseen, steps: [post(), post(), post()] }),
	H("post-tool: no wake beside the bus", { files: unseen, after: (D) => unlinkSync(join(D, ".comm", "bin", "wake.mjs")), steps: [post()] }),
	...[["held for a minute", JSON.stringify({ "leader/m0.json": BASE }), "an hour old", JSON.stringify({ "leader/m0.json": BASE - 3_600_000, "gone/x.json": BASE - 10 })],
		["from the future", JSON.stringify({ "leader/m0.json": BASE + 10_000_000 }), "broken", "{"],
		["a list", "[1]", "a text", '"leader"'], ["a number as text", JSON.stringify({ "leader/m0.json": String(BASE), b: "x" }), "null", "null"]].flatMap(([a, x, b, y]) => [
		H(`post-tool: tried is ${a}`, { wake: WAKE_FAILS, files: unseen, after: tried(x), steps: [post()] }),
		H(`post-tool: tried is ${b}`, { wake: WAKE_FAILS, files: unseen, after: tried(y), steps: [post()] }),
	]),
	H("post-tool: tried cannot be written", { wake: WAKE_FAILS, files: { ...unseen, ".comm/inbox/leader/m0.json": aged(3, JSON.stringify(msg())), ".comm/wake/tried": DIR }, steps: [post()] }),
	H("post-tool: tried cannot be written, a young message", { wake: WAKE_FAILS, files: { ...unseen, ".comm/wake/tried": DIR }, steps: [post()] }),
	H("post-tool: a wake past its time", { wake: WAKE_HANGS, files: unseen, steps: [post()] }),

	// whose call it is
	H("post-tool: a sub-agent's call", { files: { ...unseen, ...transcript(call(200_000)) }, after: [fed, reading(99, 99)], steps: [post({ agent_id: "a1" }), post({ agent_id: "" })] }),
	H("post-tool: payloads that are no object", { files: { ...unseen, ...transcript(call(200_000)) }, after: [fed, reading(99, 99)], steps: NOT_OBJECTS.map((p) => hook("post-tool", p)) }),
	H("post-tool: agent_id that is no text", { files: quiet, after: [fed, reading(99, 10)], steps: [post({ agent_id: 7 })] }),

	// usage
	...[84.999, 85, 85.5].map((five) => H(`post-tool: the session at ${five}`, { files: quiet, after: [fed, reading(five, 10)], steps: [post(), post()] })),
	...[92.999, 93, 93.5].map((week) => H(`post-tool: the week at ${week}`, { files: quiet, after: [fed, reading(10, week)], steps: [post(), post()] })),
	H("post-tool: both windows past, then the next window", { files: quiet, after: [fed, reading(99, 99)], steps: [post(), post(), { do: reading(99, 99, { five_hour: { pct: 99.5, resets_at: 1_900_001_000 } }) }, post()] }),
	H("post-tool: the leader past, nobody told", { files: quiet, after: [write(".claude/settings.json", OURS), reading(99, 99)], steps: [post({}, { agent: "leader" })] }),
	H("post-tool: a leader that cannot be told", { config: cfg({ leader: "ghost" }), files: quiet, after: [fed, reading(99, 99)], steps: [post()] }),
	H("post-tool: a leader that is a list", { config: cfg({ leader: ["a", "b"] }), files: quiet, after: [fed, reading(99, 99)], steps: [post()] }),
	H("post-tool: a reading of another project, long ago, with no resets", { files: quiet, after: [fed, reading(99, 99, { project: "/elsewhere/ot\u{1F600}her", session: 5, five_hour: { pct: 99 }, seven_day: { pct: 99.5, resets_at: 0 } })], steps: [post()] }),
	H("post-tool: a reading of no project, reset today", { files: quiet, after: [fed, reading(99, 99, { project: "", five_hour: { pct: 99, resets_at: Math.floor(BASE / 1000) + 600 } })], steps: [post()] }),
	H("post-tool: a reading whose project is a number", { files: quiet, after: [fed, reading(99, 99, { project: 5 })], steps: [post()] }),
	...[["null", "null"], ["of another version", JSON.stringify({ v: 2, at: 1 })], ["broken", "{"], ["with no date", JSON.stringify({ v: 1, at: "x" })]].map(([what, r]) =>
		H(`post-tool: a reading ${what}`, { files: quiet, after: [fed, write(".run/claude-comm/usage.json", r)], steps: [post()] })),
	H("post-tool: unfed, said once a day", { files: quiet, after: reading(10, 10), steps: [post(), post()] }),
	H("post-tool: unfed, no reading at all", { files: quiet, steps: [post(), post()] }),
	H("post-tool: unfed and past", { files: quiet, after: reading(99, 99), steps: [post()] }),
	H("post-tool: a statusLine of one's own hides the bus's", { files: quiet, after: [fed, write("app/.claude/settings.local.json", { statusLine: { command: "my-bar" } }), reading(99, 10)], steps: [post()] }),
	H("post-tool: settings that cannot be read", { files: { ...quiet, "app/.claude/settings.json": "{", "app/.claude/settings.local.json": "{}" }, after: reading(99, 10), steps: [post()] }),
	H("post-tool: an agent's own thresholds", { config: cfg({ usage: { session: 85, week: 93, agents: { app: { week: 50, session: "x" } } } }), files: quiet, after: [fed, reading(84, 50)], steps: [post()] }),
	H("post-tool: no threshold for anyone", { config: cfg({ usage: {} }), files: quiet, after: [reading(99, 99)], steps: [post()] }),
	H("post-tool: usage that is no object", { config: cfg({ usage: 5 }), files: quiet, after: [reading(99, 99)], steps: [post()] }),
	H("post-tool: an agent of the other program", { config: cfg({ program: { app: "codex" } }), files: { ...quiet, ...transcript(call(200_000)) }, after: [fed, reading(99, 99)], steps: [post(), stopped()] }),
	H("post-tool: a program nobody can read", { config: cfg({ program: { app: 5 } }), files: { ...quiet, ...transcript(call(200_000)) }, after: [fed, reading(99, 99)], steps: [post(), stopped()] }),

	// the relay's advice
	...[149_999, 150_000, 175_000].map((n) => H(`post-tool: a context of ${n}`, { files: { ...noMail, ...transcript(call(n)) }, steps: [post(), post()] })),
	H("post-tool: the next step, said again", { files: { ...noMail, ...transcript(call(150_000)) }, steps: [post(), { do: (D) => put(D, "t.jsonl", `${call(174_999)}\n`) }, post(), { do: (D) => put(D, "t.jsonl", `${call(175_000)}\n`) }, post()] }),
	H("post-tool: the declared handoff", { config: cfg({ relay: handoff }), files: { ...noMail, ...transcript(call(200_000)) }, steps: [post()] }),
	H("post-tool: usage and relay in one advice", { files: { ...noMail, ...transcript(call(200_000)) }, after: [fed, reading(99, 10)], steps: [post()] }),
	H("post-tool: the event's name", { files: { ...noMail, ...transcript(call(200_000)) }, after: [fed, reading(99, 10)], steps: [post({ hook_event_name: undefined }), { do: (D) => rmSync(join(D, ".comm", "relay"), { recursive: true }) }, post({ hook_event_name: ["a", 1] }), { do: (D) => rmSync(join(D, ".comm", "relay"), { recursive: true }) }, post({ hook_event_name: 0 })] }),
	H("post-tool: no transcript given", { files: quiet, steps: [post({ transcript_path: undefined }), post({ transcript_path: 5 }), post({ transcript_path: "$D/nowhere" }), post({ transcript_path: "$D" })] }),
	H("post-tool: a transcript cut mid-line, a sub-agent's call last", { files: { ...noMail, "t.jsonl": `${call(200_000)}\n${call(900, { isSidechain: true })}\n{"type":"assistant","mess` }, steps: [post()] }),
	H("post-tool: a long line after the last call", { files: { ...noMail, "t.jsonl": `${call(200_000)}\n${JSON.stringify({ type: "user", pad: "é\u{1F600}".repeat(400_000) })}\n` }, steps: [post()] }),
	H("post-tool: a relay armed and fresh", { files: { ...noMail, ...transcript(call(200_000)) }, after: record({ armed_at: LATER }), steps: [post(), stopped(), settled] }),
	H("post-tool: a relay armed long ago, its watcher gone", { files: { ...noMail, ...transcript(call(200_000)) }, after: record({}), steps: [post()] }),
	H("post-tool: a relay that is done", { files: { ...noMail, ...transcript(call(200_000)) }, after: record({ relayed: "x" }), steps: [post()] }),
	H("post-tool: due written by the other hook", { files: { ...noMail, ...transcript(call(200_000)) }, after: due({ step: 200_000 }), steps: [post(), stopped()] }),
	H("post-tool: due of another session", { files: { ...noMail, ...transcript(call(200_000)) }, after: write(".comm/relay/app.due.json", { transcript: "/other", step: 900_000, notice: 900_000 }), steps: [post()] }),
	H("post-tool: due cannot be written", { files: { ...noMail, ...transcript(call(200_000)), ".comm/relay": "x" }, steps: [post(), stopped()] }),
	H("post-tool: \"at\" for every agent", { config: cfg({ relay: { "*": { at: 500 } } }), files: quiet, steps: [post(), post({}, { agent: "leader" })] }),
	H("post-tool: no \"at\" anywhere", { config: cfg({ relay: {} }), files: { ...noMail, ...transcript(call(900_000)) }, steps: [post(), stopped()] }),
	H("post-tool: two agents on one folder, one declared", { config: cfg({ agents: { ...AGENTS, two: "app" }, relay: { "*": { at: 500 } } }), files: quiet, after: [fed, reading(99, 10)], steps: [post(), post({}, { env: { CLAUDE_COMM_AGENT: "two" } }), post({}, { env: { CLAUDE_COMM_AGENT: " nobody " } })] }),
	H("post-tool: declared another agent's name", { config: cfg({ relay: { "*": { at: 500 } } }), files: { ...inbox("app", 1), ...inbox("leader", 1), ...marked([]), ...transcript(call(1000)) }, steps: [post({}, { env: { CLAUDE_COMM_AGENT: "leader" } })] }),
	H("post-tool: off the bus", { config: cfg({ agents: { leader: ".", app: "app" }, relay: { "*": { at: 500 } } }), files: { ...unseen }, after: [reading(99, 99)], steps: [post({}, { agent: "web" })] }),
	H("post-tool: no config", { config: null, files: unseen, steps: [post()] }),
	H("post-tool: a config that does not parse", { config: '{ "at": 1, "usage"', files: unseen, steps: [post()] }),
	H("post-tool: a config that is null", { config: "null", files: unseen, steps: [post()] }),

	// the stub and its bus
	H("post-tool: the stub reached through a link", { files: { ...unseen, ln: link("app") }, steps: [post({}, { stub: "$D/ln/.claude/comm-hook.mjs" })] }),
	H("post-tool: no bus above the stub", { files: unseen, after: (D) => unlinkSync(join(D, ".comm", "bin", "comm.mjs")), steps: [post(), stopped(), started(), bar({})] }),
	...["usage.mjs", "relay-due.mjs", "session-registry.mjs"].map((m) => H(`post-tool: ${m} is not installed`, { files: { ...noMail, ...transcript(call(200_000)), ...unseen }, after: [fed, reading(99, 99), (D) => unlinkSync(join(D, ".comm", "bin", m))], steps: [post(), stopped(), bar({ session_id: "s", rate_limits: { five_hour: { used_percentage: 3 } } })] })),
]

/** A hook whose stdin is a folder: reading it fails. Its answer and its exit go to files of D. */
const deaf = (event, agent = "app") => ({ do: (D, { line, here, env, pids, ticks }) => {
	const script = '"$@" < "$0" > "$0/bg.out" 2> "$0/bg.err"; echo $? > "$0/bg.exit"'
	rmSync(join(D, "bg.exit"), { force: true })
	const child = spawn("/bin/sh", ["-c", script, D, ...line([event, here(STUBS[agent])])], { argv0: "claude", cwd: join(D, agent === "leader" ? "." : agent), env, stdio: "ignore" })
	pids.push(child.pid)
	ticks.push(tickOf(child.pid))
	for (let i = 0; i < 500 && !(existsSync(join(D, "bg.exit")) && readFileSync(join(D, "bg.exit"), "utf8")); i++) nap()
	if (!existsSync(join(D, "bg.exit"))) throw new Error("a hook with no stdin did not end")
} })

/** A process that looks as a relay waiting for its turn's end does, and its record; the next one ends it. */
let waiting
const watcher = { do: (D, { pids }) => {
	const rel = join(D, ".comm", "relay", "app.json")
	waiting = spawn("/bin/sh", ["-c", "read x", "relay.mjs", "--after-turn", rel], { stdio: ["pipe", "ignore", "ignore"] })
	pids.push(waiting.pid)
	put(D, ".comm/relay/app.json", { armed_at: "2026-05-28T10:00:00.000Z", relayed: null, relay_pid: waiting.pid, transcript: join(D, "t.jsonl") })
} }
const unwatched = { do: () => { waiting.stdin.destroy(); waiting.kill("SIGKILL") } }

// ── stop ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const long = { ...noMail, ...transcript(call(200_000)) }
const armed = (agent, more) => write(`.comm/relay/${agent}.json`, { armed_at: "2026-05-28T10:00:00.000Z", relayed: null, relay_pid: 999999999, transcript: "/x", ...more })

const STOP = [
	H("stop: nothing to say", { files: quiet, steps: [stopped()] }),
	H("stop: mail, then the turn that it made go on", { files: { ...inbox("app", 2), ...transcript() }, steps: [stopped(), stopped({ stop_hook_active: true }), stopped()] }),
	H("stop: mail for another rings", { files: { ...inbox("leader", 1), ...transcript() }, steps: [stopped()] }),
	H("stop: a wake that fails", { wake: WAKE_FAILS, files: { ...inbox("leader", 1), ...transcript() }, steps: [stopped()] }),
	H("stop: a wake past its time", { wake: WAKE_HANGS, files: { ...inbox("leader", 1), ...transcript() }, steps: [stopped()] }),
	H("stop: an inbox that cannot be listed counts as waiting", { files: { ...transcript() }, after: (D) => { mkdirSync(join(D, ".comm", "inbox", "web"), { recursive: true }); chmodSync(join(D, ".comm", "inbox", "web"), 0) }, steps: [stopped()] }),
	H("stop: a file where an inbox should be", { files: { ...transcript(), ".comm/inbox/web": "x", ".comm/inbox/app": DIR }, steps: [stopped()] }),
	H("stop: the relay holds the turn", { files: long, steps: [stopped(), stopped(), stopped({ stop_hook_active: true })] }),
	H("stop: mail comes before the relay", { files: { ...inbox("app", 1), ...transcript(call(200_000)) }, steps: [stopped(), stopped()] }),
	...[149_999, 150_000].map((n) => H(`stop: a context of ${n}`, { files: { ...noMail, ...transcript(call(n)) }, steps: [stopped()] })),
	H("stop: payloads that are no object", { files: { ...inbox("app", 1), ...transcript(call(200_000)) }, steps: NOT_OBJECTS.map((p) => hook("stop", p)) }),
	H("stop: a sub-agent's", { files: { ...inbox("app", 1), ...transcript(call(200_000)) }, steps: [stopped({ agent_id: "a1" })] }),
	H("stop: an event the stub does not know", { files: { ...inbox("app", 1), ...transcript(call(200_000)) }, after: record({}), steps: [hook("stopx", payload()), settled, hook("", payload()), settled] }),
	H("stop: more words after the event", { files: { ...inbox("app", 1), ...transcript() }, steps: [{ args: ["stop", STUBS.app, "--agent-root", "x", "--notice", "y"], in: "app", stdin: payload(), under: 1, record: {} }] }),
	H("stop: off the bus", { config: cfg({ agents: { leader: ".", app: "app" } }), files: { ...inbox("app", 1), ...transcript(call(200_000)) }, steps: [stopped({}, { agent: "web" })] }),
	H("stop: a config that does not parse", { config: '{ "at": ', files: { ...inbox("app", 1), ...transcript() }, steps: [stopped(), stopped()] }),

	// the registry's second witness
	H("stop: the registry follows the transcript", { files: { ...quiet, "u.jsonl": "x" }, steps: [started(), stopped(), stopped({ transcript_path: "$D/u.jsonl" }), stopped({ transcript_path: "" }), stopped({ transcript_path: 5 })] }),
	H("stop: a registry that cannot be written", { files: { ...quiet, ".run/claude-comm/sessions": "x" }, steps: [stopped()] }),
	H("stop: a session that runs elsewhere records nothing", { files: quiet, steps: [{ ...stopped(), in: "/" }] }),

	// a relay left alone
	H("stop: a relay whose watcher is gone", { files: quiet, after: armed("app"), steps: [stopped(), settled] }),
	H("stop: two left, one reap", { files: quiet, after: [armed("app"), armed("web")], steps: [stopped(), settled] }),
	...[["armed just now", { armed_at: LATER }], ["relayed", { relayed: "x" }], ["ended", { ended_at: "x" }], ["with no date", { armed_at: "yesterday-ish" }],
		["relayed false", { relayed: false }], ["ended empty", { ended_at: "" }], ["of a date that is a number", { armed_at: 2020 }], ["of no pid", { relay_pid: undefined }]].map(([what, more]) =>
		H(`stop: a relay ${what}`, { files: quiet, after: armed("app", more), steps: [stopped(), settled] })),
	H("stop: relay files that are no record of the roster", { files: { ...quiet, ".comm/relay/app.due.json": JSON.stringify({ armed_at: "2000-01-01" }), ".comm/relay/web.json": "{", ".comm/relay/leader.json": "null", ".comm/relay/x.txt": "x" }, after: [armed("ghost"), armed("constructor")], steps: [stopped(), settled] }),
	H("stop: a relay and no roster", { config: "null", files: quiet, after: armed("app"), steps: [stopped(), settled] }),
	H("stop: a relay whose watcher is alive", { files: quiet, steps: [watcher, stopped(), settled, unwatched] }),
	H("post-tool, then stop: a relay whose process is alive, armed long ago", { files: long, steps: [watcher, post(), stopped(), settled, unwatched] }),
	H("stop: no relay beside the bus", { files: quiet, after: [armed("app"), (D) => unlinkSync(join(D, ".comm", "bin", "relay.mjs"))], steps: [stopped()] }),
]

// ── session-start ────────────────────────────────────────────────────────────────────────────────────────────────────
const release = (label, body) => `## ${label} — bus print \`0123456789ab\` — 2027-01-01\n${body}\n\n`
const OLDER = release("2026-12-27.3", "older") + release("2026-12-27.2", "oldest")
/** An install the project knows: its label, and the changelog of the sources it came from. */
const installedAs = (label, changelog, more = {}) => [
	write(".comm/INSTALLED.json", (D) => ({ from: join(D, "src"), label, ...more })),
	...(changelog === null ? [] : [write("src/CHANGELOG.md", changelog)]),
]
const news = (body, label = "2027-01-01.1") => installedAs(label, `# Changes\n\n${release(label, body)}${OLDER}`)
const seen = (who, v) => write(`.comm/.seen-${who}`, v)
const git = (what) => (D) => {
	const dir = join(dirname(D), "gitdir")
	rmSync(dir, { recursive: true, force: true })
	const run = (...a) => execFileSync("git", ["-C", D, "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { env: { HOME: dirname(D), PATH: "/usr/bin:/bin" }, stdio: "pipe" })
	run("init", "-q", `--separate-git-dir=${dir}`)
	if (what.length) run("add", "-f", ...what)
}
const big = (n, more = {}) => inbox("app", n, (i) => ({ note: `${i} ${"word ".repeat(60)}`, ref: `R${"x".repeat(380)}.md`, refPath: `R${"x".repeat(380)}.md`, ...more }))
/** The longest mail there is: a note's 240 units are printed as JSON, where a quote takes two and a half pair six. */
const loud = (unit) => ({ note: unit.repeat(240) })
const teams = { app: ["web"] }
const WIDE = "word ".repeat(1200)
const plainStart = { ...transcript(), ...noMail }

const START = [
	H("start: an expert", { files: plainStart, steps: [started()] }),
	H("start: the leader", { files: plainStart, steps: [started({}, { agent: "leader" })] }),
	H("start: a leader with no expert", { config: { leader: "leader", agents: { leader: "." } }, files: plainStart, steps: [started({}, { agent: "leader" })] }),
	H("start: a leader with thirteen experts and more", { config: { leader: "leader", agents: { leader: ".", app: "app", ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`e${i}`, `e${i}`])) } }, files: plainStart, steps: [started({}, { agent: "leader" })] }),
	H("start: in a team, its lead", { config: cfg({ teams }), files: plainStart, steps: [started()] }),
	H("start: in a team, a member", { config: cfg({ teams }), files: plainStart, steps: [started({}, { agent: "web" })] }),
	H("start: in a team, the leader", { config: cfg({ teams }), files: plainStart, steps: [started({}, { agent: "leader" })] }),
	H("start: several chiefs", { config: cfg({ agents: { ...AGENTS, db: "db" }, teams: { app: ["db"], web: ["db"] } }), files: { ...plainStart, "db/x": "x" }, after: (D) => put(D, "db/.claude/comm-hook.mjs", installed().stub), steps: [hook("session-start", payload({ source: "startup" }), { agent: "app", stub: "$D/db/.claude/comm-hook.mjs", in: "db" })] }),
	H("start: a member of two teams' shared expert", { config: cfg({ agents: { ...AGENTS, db: "db" }, teams: { app: ["db"], web: ["db"] } }), files: { ...plainStart, "db/x": "x" }, after: (D) => put(D, "db/.claude/comm-hook.mjs", installed().stub), steps: [started({}, { agent: "db", stub: "$D/db/.claude/comm-hook.mjs" })], shows: [/send <chief> --ref/] }),
	H("start: teams that are ignored", { config: cfg({ teams: 5 }), files: plainStart, steps: [started()] }),
	H("start: a config with a fault", { config: cfg({ program: { web: 5 } }), files: plainStart, steps: [started()] }),
	...["", "x"].flatMap((lead) => [
		H(`start: a team line cut where no name ends ${lead.length}`, { config: cfg({ teams: { app: ["web", `${lead}${"\u{1F600}".repeat(600)}`] } }), files: plainStart, steps: [started()] }),
		H(`start: a team line cut at a name ${lead.length}`, { config: cfg({ teams: { app: ["web", ...Array.from({ length: 120 }, (_, i) => `${lead}m\u{1F600}${i}`)] } }), files: plainStart, steps: [started()] }),
		H(`start: a long name in the first line of a notice ${lead.length}`, { config: { leader: `${lead}${"\u{1F600}".repeat(40)}`, agents: { [`${lead}${"\u{1F600}".repeat(40)}`]: ".", app: "app" } }, files: { ...transcript(), ...big(7), ".comm/inbox/leader": DIR }, after: news(WIDE), steps: [started()] }),
		H(`start: an introduction over its own bound ${lead.length}`, { config: { leader: "leader", agents: { leader: ".", app: "app", ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${lead}${i}${"\u{1F600}".repeat(140)}`, "x"])) } }, files: plainStart, steps: [started({}, { agent: "leader" })] }),
	]),
	H("start: a notice with control characters", { config: { leader: "lea\u0007der\u007f", agents: { "lea\u0007der\u007f": ".", app: "app" } }, files: plainStart, steps: [started()] }),
	H("start: a name with a half pair", { config: '{"leader":"l\\ud800","agents":{"l\\ud800":".","app":"app"}}', files: plainStart, steps: [started()] }),

	// the mail and the notices in one string
	// what two starts say: a start gives six letters, the next one the rest
	...[[0, [/^(?![\s\S]*arrived for)/]], [1, [/1 message arrived for 'app'/, /^(?![\s\S]*arrived for[\s\S]*arrived for)/]], [7, [/7 messages arrived for 'app'[\s\S]*1 message arrived for 'app'/]]].map(([n, shows]) => H(`start: ${n} messages and a release note`, { shows, files: { ".comm/inbox/app": DIR, ...transcript(), ...inbox("app", n) }, after: news("- one thing changed: node .comm/bin/comm.mjs inbox\n- and another"), steps: [started(), started()] })),
	H("start: everything fits", { files: { ...transcript(), ...big(5) }, after: news("word ".repeat(100)), steps: [started()] }),
	H("start: a release note beside long mail, still fits", { files: { ...transcript(), ...big(7) }, after: news(WIDE), steps: [started(), started()] }),
	H("start: fits only without the release note", { files: { ...transcript(), ...big(7, loud('"')) }, after: news(WIDE), steps: [started(), started()], shows: [/1 notice did not fit this start/] }),
	H("start: no notice fits", { files: { ...transcript(), ...big(14, loud("\ud800")) }, after: news(WIDE), steps: [started()], shows: [/2 notices did not fit this start/] }),
	H("start: the teams' line goes with the introduction", { config: cfg({ teams }), files: { ...transcript(), ...big(14, loud("\ud800")) }, after: news("short"), steps: [started()], shows: [/notices did not fit this start/] }),
	H("start: mail that fills more than the bound alone", { files: { ...transcript(), ...big(30, loud("\ud800")) }, after: news("short"), steps: [started()], shows: [/[\s\S]{13000}/, /did not fit this start/] }),

	// the release note
	H("start: a long release note, cut at a line", { files: plainStart, after: news("a line of the note, node .comm/bin/x.mjs here\n".repeat(100)), steps: [started(), started()] }),
	H("start: a long release note, cut at a space", { files: plainStart, after: news("word ".repeat(1000)), steps: [started()] }),
	...["", "x"].map((lead) => H(`start: a long release note of one run ${lead.length}`, { files: plainStart, after: news(lead + "\u{1F600}".repeat(2000)), steps: [started()] })),
	H("start: a release note just over the bound with its frame", { files: plainStart, after: news("word ".repeat(479)), steps: [started()] }),
	H("start: a release note with no body", { files: plainStart, after: installedAs("2027-01-01.1", release("2027-01-01.1", "").trimEnd() + " "), steps: [started()] }),
	H("start: skipped versions", { files: plainStart, after: [...news("new"), seen("app", "2026-12-27.2\n")], steps: [started(), started()] }),
	H("start: more than twelve skipped", { files: plainStart, after: [...installedAs("v20", Array.from({ length: 21 }, (_, i) => release(`v${20 - i}`, `n${i}`)).join("")), seen("app", "v1\n")], steps: [started()] }),
	...["", "x"].map((lead) => H(`start: a last start on a version nobody lists ${lead.length}`, { files: plainStart, after: [...news("new"), seen("app", `${lead}was  here\n\t${"\u{1F600}".repeat(40)}\n`)], steps: [started()] })),
	...["", "x"].map((lead) => H(`start: a very long label ${lead.length}`, { files: { ...transcript(), ...big(7) }, after: news(WIDE, `${lead}v${"\u{1F600}".repeat(30)}`), steps: [started()] })),
	H("start: an unreleased label", { files: plainStart, after: installedAs("2027-01-01.1+unreleased", release("2027-01-01.1", "new") + OLDER), steps: [started(), started()] }),
	H("start: a label the changelog does not hold", { files: plainStart, after: installedAs("2099-01-01.1", OLDER), steps: [started()] }),
	H("start: the project's root agent and a folder with a strange name", { config: { leader: "leader", agents: { leader: ".", app: "a b/é" } }, files: { ...plainStart, "a b/é/x": "x" }, after: [...news("new"), (D) => put(D, "a b/é/.claude/comm-hook.mjs", installed().stub)], steps: [started({}, { agent: "leader" }), hook("session-start", payload({ source: "startup" }), { stub: "$D/a b/é/.claude/comm-hook.mjs", in: "a b/é" })] }),

	// is it up to date
	H("start: a newer version is there", { files: plainStart, after: installedAs("2026-12-27.3", release("2027-01-01.1", "new") + OLDER), steps: [started(), started()] }),
	H("start: the changelog is gone", { files: plainStart, after: installedAs("2026-12-27.3", null), steps: [started(), started()] }),
	H("start: the changelog holds no release", { files: plainStart, after: installedAs("2026-12-27.3", "## not a release\n"), steps: [started()] }),
	...[["missing", null], ["without from", JSON.stringify({ label: "x" })], ["null", "null"], ["broken", "{"], ["with a from that is a number", JSON.stringify({ from: 5, label: "x" })],
		["with a from that is not there", JSON.stringify({ from: "/nowhere/at/all", label: "x" })], ["with no label", JSON.stringify({ from: "/nowhere/at/all" })]].map(([what, v]) =>
		H(`start: INSTALLED.json ${what}`, { files: { ...plainStart, ...(v === null ? {} : { ".comm/INSTALLED.json": v }) }, steps: [started(), started()] })),

	// is the bus in git
	H("start: a repository with nothing of .comm committed", { files: plainStart, after: git([]), steps: [started()] }),
	H("start: .comm committed", { files: { ...plainStart, ".comm/log.jsonl": "x", ".comm/wake/looked": "[]" }, after: git([".comm/config.json", ".comm/log.jsonl", ".comm/wake/looked"]), steps: [started()] }),
	H("start: four files of .comm committed", { files: { ...plainStart, ".comm/a\u{1F600}": "x", ".comm/b": "x", ".comm/c": "x", ".comm/d": "x" }, after: git([".comm/a\u{1F600}", ".comm/b", ".comm/c", ".comm/d"]), steps: [started()] }),
	H("start: git cannot be asked", { files: { ...plainStart, ".git": "not a repository\n" }, steps: [started()] }),
	H("start: no git on the path", { files: { ...plainStart, ".git": DIR }, steps: [started({}, { env: { PATH: [...(NOKITTY ? [NOKITTY] : []), "$D/../nodeonly"].join(":") } })], after: (D) => nodeOnly(D) }),

	// the record
	H("start: each source", { files: plainStart, steps: ["startup", "resume", "clear", "compact", 7, { a: [1] }, ""].map((source) => started({ source })) }),
	H("start: no source", { files: plainStart, steps: [started({ source: undefined })] }),
	H("start: no transcript", { files: plainStart, steps: [started({ transcript_path: undefined }), started({ transcript_path: 5 }), started({ transcript_path: "x.jsonl" })] }),
	H("start: payloads that are no object", { files: { ...plainStart, ...inbox("app", 1) }, steps: NOT_OBJECTS.map((p) => hook("session-start", p)) }),
	H("start: a sub-agent's", { files: { ...transcript(), ...inbox("app", 1) }, after: news("new"), steps: [started({ agent_id: "a1" }), started({ agent_id: "" })] }),
	H("start: no session carries this id", { files: plainStart, steps: [started({ session_id: "other" })] }),
	H("start: no id at all", { files: plainStart, steps: [started({ session_id: undefined })] }),
	H("start: fired from outside the project", { files: plainStart, steps: [{ ...started(), in: ".." }], shows: [/the session registry was NOT updated/] }),
	H("start: a person fires it", { files: plainStart, steps: [{ ...started(), under: 0, record: undefined, person: true }] }),
	H("start: the session's file is another's", { files: plainStart, steps: [started({}, { record: { procStart: "1" } })] }),
	H("start: a registry that cannot be written", { files: { ...plainStart, ".run/claude-comm/sessions": "x" }, steps: [started()] }),
	H("start: a registry folder that cannot be changed", { files: plainStart, after: (D) => { mkdirSync(join(D, ".run", "claude-comm", "sessions"), { recursive: true }); chmodSync(join(D, ".run", "claude-comm", "sessions"), 0o500) }, steps: [started()] }),
	H("start: a start log that cannot be written", { files: { ...plainStart, ".comm/handoff": "x" }, steps: [started()] }),
	H("start: session-registry.mjs is not installed", { files: plainStart, after: (D) => unlinkSync(join(D, ".comm", "bin", "session-registry.mjs")), steps: [started()] }),
	H("start: an agent name that cannot be a file name", { config: { leader: "leader", agents: { leader: ".", "a..b": "app" } }, files: plainStart, steps: [started()] }),
	H("start: off the bus", { config: cfg({ agents: { leader: ".", app: "app" } }), files: plainStart, steps: [started({}, { agent: "web" })] }),
	H("start: no config", { config: null, files: plainStart, steps: [started()] }),
	H("start: a config that does not parse", { config: "{", files: { ...plainStart, ...inbox("app", 1) }, after: news("new"), steps: [started(), started()] }),
	H("start: team.mjs is not installed", { config: cfg({ teams }), files: plainStart, after: (D) => unlinkSync(join(D, ".comm", "bin", "team.mjs")), steps: [started()] }),
	H("start: the marks cannot be written", { files: { ...plainStart, ".comm/.seen-app": DIR }, after: news("new"), steps: [started()] }),
]

// ── the status bar ───────────────────────────────────────────────────────────────────────────────────────────────────
const limits = (five, week) => ({ five_hour: { used_percentage: five, resets_at: 1_900_000_000 }, seven_day: { used_percentage: week, resets_at: 1_900_500_000 } })
const asked = { ttl: "5m", expires_at: BASE / 1000 - 300 }
const BAR = [
	H("bar: a reading written", { files: quiet, steps: [bar({ session_id: "s", rate_limits: limits(10.5, 20), prompt_cache: asked })] }),
	H("bar: no rate limits", { files: quiet, steps: [bar({ session_id: "s" }), bar("{"), bar(""), bar("null")] }),
	H("bar: no date to write it by", { files: quiet, steps: [bar({ session_id: "s", rate_limits: limits(10, 20) }), bar({ session_id: "s", rate_limits: limits(10, 20) })] }),
	H("bar: run by a person", { files: quiet, steps: [{ ...bar({ session_id: "s", rate_limits: limits(1, 2), prompt_cache: asked }), under: 0, record: undefined, person: true }] }),
]

// ── two hooks at once ────────────────────────────────────────────────────────────────────────────────────────────────
const both = { ...inbox("leader", 1), ...inbox("web", 1), ...marked([]), ...transcript(call(200_000)) }
const TWICE = [
	H("two at once: two agents after a tool", { wake: WAKE_HELD, files: both, steps: [held("post-tool", payload({ hook_event_name: "PostToolUse" })), post({}, { agent: "leader" }), released, post()] }),
	H("two at once: one agent twice after a tool", { wake: WAKE_HELD, files: both, steps: [held("post-tool", payload({ hook_event_name: "PostToolUse" })), post(), released] }),
	H("two at once: a turn's end while a tool's call rings", { wake: WAKE_HELD, files: { ...both, ...inbox("app", 1) }, steps: [held("post-tool", payload({ hook_event_name: "PostToolUse" })), stopped(), released] }),
	// the only hold before the mail is moved: both read it, both tell it, as Node does
	H("two at once: one agent's turn ends twice", { shows: [/1 message arrived for 'app'/], holds: { "bg.out": /1 message arrived for 'app'/, "bg.exit": /^\d+\n0\n$/ }, files: { ...inbox("app", 1), ...transcript(), ".comm/stop/app.json": FIFO },
		steps: [heldAtCount(payload({ hook_event_name: "Stop", stop_hook_active: true })), stopped(), releasedAtCount] }),
]

// ── what is given to what a hook starts, and in what order ───────────────────────────────────────────────────────────
/** A PATH with node and no setsid (awk and mkdir are the stand-in session's). */
const nodeOnly = (D) => { const d = join(D, "..", "nodeonly"); rmSync(d, { recursive: true, force: true }); mkdirSync(d); symlinkSync(process.execPath, join(d, "node")); for (const p of ["awk", "mkdir"]) symlinkSync(`/usr/bin/${p}`, join(d, p)) }
const NODE_ONLY = [...(NOKITTY ? [NOKITTY] : []), "$D/../nodeonly"].join(":")
/** The hook with its outputs in a pipe, as a host reads it: did the pipe end while the reaper lived? */
const piped = (event, stdin, agent = "app") => ({ do: (D, { line, here, env, pids }) => {
	const script = '{ "$@" 2>&1; echo $? > "$0/hook.status"; } | cat; [ -e "$0/reaper.done" ] && echo "held until the reaper ended" || echo "the pipe ended while the reaper lived"'
	const r = spawnSync("/bin/sh", ["-c", script, D, ...line([event, here(STUBS[agent])])], { argv0: "claude", cwd: join(D, agent), env, input: here(JSON.stringify(stdin)), timeout: 15_000 })
	pids.push(r.pid)
	if (r.status !== 0) throw new Error(`the piped hook's shell ended with ${r.status ?? r.signal}`)
	writeFileSync(join(D, "pipe.txt"), r.stdout ?? "")
} })
/** What the held hook has said so far. */
const saidSoFar = { do: (D) => writeFileSync(join(D, "said.txt"), readFileSync(join(D, "bg.out"))) }
/** A second after the hook has ended, the log gets a writer: a send left behind there would now send its letter. */
const nothingGoesAfter = { do: (D) => {
	nap(1000)
	try { closeSync(openSync(join(D, ".comm", "log.jsonl"), constants.O_WRONLY | constants.O_NONBLOCK)); nap(500) } catch {}
} }


/** A tool's call whose letter's send waits at the bus's log, a pipe. Seen, into seen.txt: a reader was there; and either
 *  nobody lets it go (the hook ends in [9, 14) seconds, and no reader is left behind), or, `letGo`, `meanwhile` acts and 3 s later the
 *  send gets an empty log to read and a reader for its line. */
const sendHeld = ({ letGo = false, meanwhile = () => {} } = {}) => ({ do: (D, side) => {
	const log = join(D, ".comm", "log.jsonl")
	const opened = (flags) => { try { closeSync(openSync(log, flags | constants.O_NONBLOCK)); return "a reader was left" } catch (e) { return e.code } }
	const t0 = performance.now()
	const pid = background(D, side, "post-tool", payload({ hook_event_name: "PostToolUse", tool_name: "Bash" }), "app")
	while (!waitsOnPipe(D) && !ended(D) && performance.now() - t0 < 9000) nap()
	const seen = [`reader: ${waitsOnPipe(D) ? "yes" : "no"}`]
	let drain
	if (letGo && seen[0] === "reader: yes") {
		meanwhile(D)
		nap(3000)
		// succeeds only if the send still waits: its read then ends, empty
		seen.push(`let go: ${opened(constants.O_WRONLY) === "a reader was left" ? "yes" : "nobody there"}`)
		drain = spawn("/bin/sh", ["-c", 'cat "$0/.comm/log.jsonl" > "$0/log.drained"', D], { stdio: "ignore", detached: true })
		drain.unref()
	}
	for (let i = 0; i < 900 && !ended(D); i++) nap()
	if (!ended(D)) { seen.push("the hook did not end"); try { process.kill(-pid, "SIGKILL") } catch {} }
	if (!letGo) {
		const elapsed = performance.now() - t0
		seen.push(`ended: ${elapsed < 9000 ? "early" : elapsed < 14_000 ? "in time" : "too late"}`, `after: ${opened(constants.O_WRONLY)}`)
	} else {
		// a drain nobody wrote to waits for ever: ended here
		nap(200)
		if (drain) try { process.kill(-drain.pid, "SIGKILL") } catch {}
		const here = (p) => { try { return readdirSync(join(D, p)).filter((n) => n.endsWith(".json")).length } catch { return 0 } }
		seen.push(`letters: ${here(".comm/inbox/leader")}`, `due: ${existsSync(join(D, ".comm", "relay", "app.due.json")) ? "written" : "none"}`)
	}
	writeFileSync(join(D, "seen.txt"), seen.join("\n") + "\n")
} })
const reconfigured = (config) => (D) => { put(D, ".comm/config.json.new", config); renameSync(join(D, ".comm", "config.json.new"), join(D, ".comm", "config.json")) }
const heldSend = (name, sc) => H(name, { ...sc, files: { ...sc.files, ".comm/log.jsonl": FIFO }, after: [fed, reading(99, 10)] })
const NOT_SOON = /^(?![\s\S]*RELAY SOON)[\s\S]*Your leader 'leader' has been told/

const GIVEN = [
	H("stop: the reaper holds nothing of the hook's pipe", { relay: RELAY_LIVES, files: quiet, after: armed("app"), holds: { "pipe.txt": /ended while the reaper lived/, "hook.status": /^\d+\n0\n$/ }, steps: [piped("stop", payload({ hook_event_name: "Stop", transcript_path: "" })), settled] }),
	H("stop: the doorbell rings before the reaper starts", { wake: WAKE_SLOW, files: { ...inbox("leader", 1), ...transcript() }, after: armed("app"), holds: { "calls.log": /"tool":"relay".*"woke"/ }, steps: [stopped({ transcript_path: "" }), settled] }),
	H("stop: the answer is said before the ring", { wake: WAKE_HELD, files: { ...inbox("app", 1), ...inbox("leader", 1), ...transcript() }, holds: { "said.txt": /1 message arrived for 'app'/ }, steps: [held("stop", payload({ hook_event_name: "Stop" })), saidSoFar, released] }),
	H("stop: a reaper where no setsid is", { files: quiet, after: [armed("app"), nodeOnly], holds: { "calls.log": /"tool":"relay"/ }, steps: [stopped({ transcript_path: "" }, { env: { PATH: NODE_ONLY, OWN_UNSAID: "1" } }), settled] }),
	H("post-tool: past, fired from another agent's folder, with a letter that rings", { files: unseen, after: [fed, reading(99, 10)], shows: [/Your leader 'leader' has been told/], holds: { "calls.log": /"tool":"wake".*\/web"/ }, steps: [post({}, { in: "web" })] }),
	heldSend("post-tool: a send past its time is ended, and no letter goes after", { wake: WAKE_OPENS_LOG, files: unseen,
		holds: { "seen.txt": /\nreader: yes\nended: in time\nafter: ENXIO\n$/, "bg.out": /Telling your leader 'leader' FAILED/, "bg.exit": /^\d+\n0\n$/ }, steps: [sendHeld(), nothingGoesAfter] }),
	heldSend("post-tool: a send let go within its time tells the leader, one letter", { files: { ...noMail, ...transcript(call(1000)) },
		holds: { "seen.txt": /\nreader: yes\nlet go: yes\nletters: 1\ndue: none\n$/, "bg.out": /Your leader 'leader' has been told/, "bg.exit": /^\d+\n0\n$/ }, steps: [sendHeld({ letGo: true })] }),
	// the relay's advice reads the config after the send, whichever way it changed while the send waited
	heldSend("post-tool: the relay rule taken out while the send waits", { files: { ...noMail, ...transcript(call(200_000)) },
		holds: { "seen.txt": /\ndue: none\n$/, "bg.out": NOT_SOON, "bg.exit": /^\d+\n0\n$/ }, steps: [sendHeld({ letGo: true, meanwhile: reconfigured(cfg({ relay: {} })) })] }),
	heldSend("post-tool: the relay rule put in while the send waits", { config: cfg({ relay: {} }), files: { ...noMail, ...transcript(call(200_000)) },
		holds: { "seen.txt": /\ndue: written\n$/, "bg.out": /RELAY SOON/, "bg.exit": /^\d+\n0\n$/ }, steps: [sendHeld({ letGo: true, meanwhile: reconfigured(CFG) })] }),
]

/** A stub in a folder that is on no roster. */
const strayStub = (D) => put(D, "off/.claude/comm-hook.mjs", installed().stub)
const stray = (event, more) => hook(event, payload(more), { agent: "off", stub: "$D/off/.claude/comm-hook.mjs" })
const due99 = { ...quiet, ".comm/inbox/app": DIR }
/** What a git of the project's own prints, first on PATH. */
const gitSays = (script) => (D) => { mkdirSync(join(D, "gitbin"), { recursive: true }); writeFileSync(join(D, "gitbin", "git"), `#!/bin/sh\n${script}\n`, { mode: 0o755 }) }

// ── states the blocks of the stub asked for ──────────────────────────────────────────────────────────────────────────
const STATES = [
	...["post-tool", "stop", "session-start", "statusline"].map((e) => H(`${e}: a stdin that cannot be read`, { files: { ...inbox("app", 1), ...transcript(call(200_000)) }, after: [fed, reading(99, 99)], steps: [deaf(e), settled] })),
	H("stop: an empty stdin, a relay at set", { files: long, steps: [hook("stop", "")] }),
	H("stop: from a session outside the project", { files: { ...long, ...inbox("leader", 1) }, steps: [stopped({}, { in: ".." })] }),
	H("stop: a config with no agents", { config: { leader: "leader", usage: { session: 85 }, relay: { app: { at: 1 } } }, files: long, after: record({}), steps: [stopped(), settled, post()] }),
	H("start: a config with no agents", { config: { leader: "leader" }, files: plainStart, steps: [started()] }),
	...["ghost", "web"].map((said) => H(`post-tool: a folder off the roster, ${said} declared`, { files: { ...inbox("leader", 1), ...inbox("web", 1), ...transcript(call(200_000)) }, env: { CLAUDE_COMM_AGENT: said }, after: strayStub, steps: [stray("post-tool", { hook_event_name: "PostToolUse" }), stray("stop")] })),
	H("post-tool: the first look, a name that leads nowhere", { files: { ...transcript(), ".comm/inbox/leader/x.json": link("nowhere"), ".comm/inbox/web/new.json": msg({ to: "web" }) }, steps: [post(), post()] }),
	H("start: git says more than a megabyte", { files: { ...plainStart, ".git": DIR }, after: gitSays("printf 'a\\nb\\nc\\n'; head -c 2000000 /dev/zero | tr '\\0' x"), env: { PATH: `$D/gitbin:${PATH}` }, steps: [started()], shows: [/ENOBUFS/, /4 file\(s\) of LIVE BUS STATE/] }),
	H("start: git that ends badly and says files", { files: { ...plainStart, ".git": DIR }, after: gitSays("printf '.comm/a\\n'; exit 3"), env: { PATH: `$D/gitbin:${PATH}` }, steps: [started()], shows: [/git ls-files exited 3/, /1 file\(s\) of LIVE BUS STATE/] }),
	H("start: git does not answer within its time", { files: { ...plainStart, ".git": DIR }, after: gitSays("exec sleep 8"), env: { PATH: `$D/gitbin:${PATH}` }, steps: [started()], shows: [/ETIMEDOUT/] }),
	H("start: the registry's folder is a file", { files: { ...plainStart, ".run": "x" }, steps: [started()], shows: [/NOT in the session registry/] }),
	H("start: the start log's folder is a file", { files: { ...plainStart, ".comm/handoff": "x" }, steps: [started()], shows: [/its row could not be written/] }),
	H("stop: a payload that is no JSON", { files: { ...inbox("app", 1), ...transcript() }, steps: [hook("stop", "{not json")], shows: [/1 message arrived for 'app'/] }),
	H("post-tool: a name nobody has is declared, a message waiting", { files: { ...unseen }, steps: [post({}, { env: { CLAUDE_COMM_AGENT: "stranger" } })] }),
	H("post-tool: the mark of what was looked at cannot be made", { files: { ...inbox("leader", 1), ...transcript(call(1000)), ".comm/wake": "x" }, steps: [post(), post()] }),
]

const SCENARIOS = [...POST, ...STOP, ...START, ...BAR, ...TWICE, ...STATES, ...GIVEN]

// ── the random mix: states together, several events in a row ─────────────────────────────────────────────────────────
const mixed = (rnd) => {
	const some = (p) => rnd() < p
	const conf = cfg({
		...(some(0.3) ? { teams } : {}),
		...(some(0.3) ? { agents: { ...AGENTS, two: "app" } } : {}),
		...(some(0.3) ? { relay: { "*": { at: 500 } } } : {}),
		...(some(0.2) ? { usage: { week: 50 } } : {}),
		...(some(0.1) ? { program: { app: "codex" } } : {}),
	})
	const files = {
		...transcript(call(any(rnd, [10, 149_999, 150_000, 180_000, 400_000]))),
		...(some(0.5) ? inbox("app", any(rnd, [1, 2, 7])) : {}),
		...(some(0.4) ? inbox("leader", 1) : {}),
		...(some(0.2) ? inbox("web", 1) : {}),
		...(some(0.3) ? marked(any(rnd, [[], ["leader/m0.json"], ["app/m0.json", "web/m0.json"]])) : {}),
		...(some(0.1) ? { ".comm/wake/tried": JSON.stringify({ "leader/m0.json": any(rnd, [BASE, BASE - 3_600_000]) }) } : {}),
		...(some(0.1) ? { ".comm/handoff": "x" } : {}),
		...(some(0.1) ? { ".comm/relay": "x" } : {}),
	}
	// a file where the folder goes: no record can be written there
	const recorded = files[".comm/relay"] === undefined
	const after = [
		...(some(0.7) ? [fed] : []),
		...(some(0.6) ? [reading(any(rnd, [1, 85, 99]), any(rnd, [1, 93, 99]))] : []),
		...(some(0.5) ? news(any(rnd, ["short", "word ".repeat(700), "x\u{1F600}".repeat(2000)])) : []),
		...(some(0.2) ? [seen("app", "2026-12-27.2\n")] : []),
		...(recorded && some(0.2) ? [record({ armed_at: any(rnd, ["2026-05-28T10:00:00.000Z", LATER]) })] : []),
		...(recorded && some(0.15) ? [armed("web")] : []),
	]
	const who = () => ({ agent: any(rnd, ["app", "app", "app", "leader", "web"]), ...(some(0.15) ? { env: { CLAUDE_COMM_AGENT: any(rnd, ["two", "app", "leader", "ghost"]) } } : {}) })
	const more = () => ({ ...(some(0.1) ? { agent_id: "a1" } : {}), ...(some(0.1) ? { stop_hook_active: true } : {}), ...(some(0.1) ? { transcript_path: "" } : {}) })
	const one = () => any(rnd, [
		() => post(more(), who()), () => post(more(), who()), () => stopped(more(), who()), () => stopped(more(), who()), () => started({ source: any(rnd, ["startup", "clear", "compact"]), ...more() }, who()),
		() => hook(any(rnd, ["post-tool", "stop", "session-start"]), any(rnd, NOT_OBJECTS)),
		() => bar({ session_id: "s", rate_limits: limits(any(rnd, [5, 90]), any(rnd, [5, 99])), ...(some(0.7) ? { prompt_cache: asked } : {}) }, who()),
	])()
	const steps = Array.from({ length: 2 + Math.floor(rnd() * 5) }, one)
	// a reaper starts on its own and lists the project when it runs: each step waits for it, or it sees what came after
	return H("mixed", { config: conf, files, after, wake: some(0.2) ? WAKE_FAILS : undefined, steps: steps.flatMap((step) => [step, settled]) })
}

// ── the stand-in host: expected answers written by hand ──────────────────────────────────────────────────────────────
const gizmo = (more) => ({ gizmo: 1, sid: "s", thread: "$D/t.jsonl", ...more })
const gizmoBar = write("app/.gizmo/bar", "x")
const STANDIN = [
	H("the hooks answer a gizmo: after a tool", { config: cfg({ relay: { app: { at: 100 } } }), files: { ...noMail, "t.jsonl": "ctx 200000\n" }, after: [gizmoBar, reading(99, 10)], steps: [hook("post-tool", gizmo({ event: "AfterShell" }))], says: [
		[/^NOTE AfterShell\n\[claude-comm\] usage: the session \(5-hour window\) is at 99 %[\s\S]*\n\n\[claude-comm\] RELAY SOON\. [\s\S]*context is 200 k/]] }),
	H("the hooks answer a gizmo: the turn's end", { config: cfg({ relay: { app: { at: 100 } } }), files: { ...noMail, "t.jsonl": "ctx 5\nctx 200000\n" }, steps: [hook("stop", gizmo({})), hook("stop", gizmo({ again: true }))], says: [
		[/^HOLD\n\[claude-comm\] RELAY DUE\. /], [/^$/]] }),
	H("the hooks answer a gizmo: a start, its bound", { files: { ...inbox("app", 3, () => ({ note: "word ".repeat(40) })), "t.jsonl": "x" }, after: news(WIDE), steps: [hook("session-start", gizmo({ cause: "startup" })), hook("session-start", gizmo({ helper: "h1" }))], says: [
		[/^TELL\n\[claude-comm\] 3 messages arrived/, /did not fit this start \(Gizmo reads the first 3 000 characters of a start, and the mail comes first\)/], [/^$/]] }),
	H("the hooks answer a gizmo: its status bar", { files: quiet, steps: [hook("statusline", { gizmo: 1, sid: "s", asked_at: BASE - 60_000, spent: { five: [12, 1_900_000_000], week: [34] } })], says: [
		[/^5h 12 % · 7d 34 %$/]] }),
	H("the hooks answer a gizmo: unfed", { files: { ...noMail, "t.jsonl": "x" }, steps: [hook("post-tool", gizmo({}))], says: [
		[/^NOTE tool\n\[claude-comm\] usage: 'app' has a threshold, and its session writes NO usage reading: no bar of Gizmo's in .*\/app\/\.gizmo\/bar\. /]] }),
]

// ── what only this tool smooths: a hook's own number in the name of a file written beside, and the clock of this run ──
// A time of the run is after BASE; what a scenario writes itself is BASE or before, or far from it, and stays.
const ofThisRun = (n) => (Number(n) > BASE && Number(n) < BASE + 3_600_000 ? "<MS>" : n)
export const smooth = (t) => t.replace(/((?:looked|tried)\.)\d+/g, "$1<N>").replace(/(\.json\.(?:tmp-)?)\d+/g, "$1<N>").replace(/(?<![0-9])\d{13}(?![0-9])/g, ofThisRun)

const CONTROLS = [
	{ name: "swaps one word of one answer", body: '"$REAL" "$@" > "$0.out"; code=$?; sed "s/RELAY SOON/RELAY LATER/" "$0.out"; exit $code', scenario: "post-tool: a context of 175000", red: /stdout/ },
	{ name: "leaves a file undone", body: '"$REAL" "$@"; code=$?; rm -f ../.comm/wake/looked; exit $code', scenario: "post-tool: a message nobody looked at rings once", red: /file \.comm\/wake\/looked: only Node/ },
	{ name: "exits 1 in place of 0", body: '"$REAL" "$@"; code=$?; [ $code = 0 ] && exit 1; exit $code', scenario: "post-tool: nothing to say", red: /exit/ },
	{ name: "is right, where a later file of the scenario takes away an earlier one", body: 'exec "$REAL" "$@"', scenario: "start: 1 messages and a release note", files: { ".comm/inbox": DIR }, red: /removes '\.comm\/inbox/ },
]

// ── coverage: the copies the scenarios run, and the stubs ────────────────────────────────────────────────────────────
const copies = (D) => {
	const { stub, bin } = installed()
	return [
		...["", "app", "web"].map((a) => ({ file: "comm-hook.mjs", path: join(D, a, ".claude", "comm-hook.mjs"), text: stub })),
		...["usage.mjs", "relay-due.mjs"].map((f) => ({ file: f, path: join(D, ".comm", "bin", f), text: String(bin.find(([n]) => n === f)[1]) })),
	]
}

// ── where the program is meant to do better than Node ────────────────────────────────────────────────────────────────
/** A module the bus imports is not beside it: Node's bus cannot start and the letter waits; the program's bus is inside it. */
const withoutAModule = {
	name: "a module the bus imports is absent: Node keeps the letter, the program delivers it",
	play: (bin, k) => {
		const sc = H("who.mjs absent", { files: { ...inbox("app", 1), ...transcript() }, after: (D) => unlinkSync(join(D, ".comm", "bin", "who.mjs")), steps: [stopped()] })
		const text = (run, kind) => run.out.filter((p) => p.kind === kind).map((p) => Buffer.from(p.body, "latin1").toString("utf8")).join("")
		const waits = (run) => run.files.some((p) => p.name === ".comm/inbox/app/m0.json")
		const node = play(k, sc, { cmd: [process.execPath], env: {}, line: tool.nodeLine }), port = play(k, sc, { cmd: [bin, "hook"], env: {}, line: tool.portLine(bin) })
		return [
			!/the bus could not RUN/.test(text(node, "stderr")) && "Node's bus ran: the scenario is not what it says",
			!waits(node) && "Node took the letter",
			!/1 message arrived for 'app'/.test(text(port, "stdout")) && "the program did not deliver",
			waits(port) && "the program left the letter",
		].filter(Boolean)
	},
	control: "exit 0",
}

/** A start whose answer goes into a pipe already full, read only 2 s later: was the note marked as shown meanwhile? */
const heldStart = { do: (D, { line, here, env }) => {
	writeFileSync(join(D, "bg.in"), here(JSON.stringify(payload({ hook_event_name: "SessionStart", source: "startup" }))))
	const script = '{ head -c 65536 /dev/zero; "$@" < "$0/bg.in"; echo $? > "$0/hook.status"; } | { sleep 2; if [ -e "$0/.comm/.seen-app" ]; then echo marked; else echo not marked; fi > "$0/while-held"; tail -c +65537 > "$0/bg.out"; }'
	const r = spawnSync("/bin/sh", ["-c", script, D, ...line(["session-start", here(STUBS.app)])], { argv0: "claude", cwd: join(D, "app"), env, timeout: 15_000 })
	if (r.status !== 0) throw new Error("the held start did not end")
} }
/** NAMED difference: Node's write to a pipe does not wait, so it marks the notices while its answer is still unread; the
 *  program marks them once the answer has left. A host that stops the hook there hears the note again from the program. */
const marksAfterTheWord = {
	name: "a start whose answer is not read has marked nothing yet (Node has: a named difference)",
	play: (bin, k) => {
		const sc = H("a held start", { files: { ...transcript(), ...noMail }, after: news("- one thing changed"), steps: [heldStart] })
		const text = (run, name) => Buffer.from(run.files.find((p) => p.name === name)?.body ?? "", "latin1").toString("utf8").replace(/^\d+\n/, "")
		const node = play(k, sc, { cmd: [process.execPath], env: {}, line: tool.nodeLine }), port = play(k, sc, { cmd: [bin, "hook"], env: {}, line: tool.portLine(bin) })
		return [
			text(node, "hook.status") !== "0\n" && `Node's hook ended with ${JSON.stringify(text(node, "hook.status"))}`,
			text(port, "hook.status") !== "0\n" && `the program's hook ended with ${JSON.stringify(text(port, "hook.status"))}`,
			text(node, "while-held") !== "marked\n" && "Node had not marked: the difference is not what it was",
			text(port, "while-held") !== "not marked\n" && "the program marked a notice nobody had read",
			!/Claude Toolbox is now/.test(text(port, "bg.out")) && "the program's answer did not come",
			!port.files.some((p) => p.name === ".comm/.seen-app") && "the program never marked it",
		].filter(Boolean)
	},
	control: 'echo x > ../.comm/.seen-app; exec "$REAL" "$@"',
}

export const tool = {
	checks: [withoutAModule, marksAfterTheWord],
	word: "hook", bare: true, fewIds: true, sources: [], covered: "the stub, usage.mjs and relay-due.mjs", copies, smooth, scenarios: SCENARIOS, controls: CONTROLS, standin: STANDIN, mixed,
	coverControl: "start: .comm committed",
	// Establish which stub must leave a fresh trace independently of how the command is built.
	nodeEntry: (_k, [, stub]) => stub,
	nodeLine: ([event, stub, ...more]) => [process.execPath, stub, event, ...more],
	portLine: (bin) => (args) => [bin, "hook", ...args],
}
