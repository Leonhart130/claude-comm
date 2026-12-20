#!/usr/bin/env node
/**
 * Claude Toolbox WATCH — a leader with nothing to do runs this as a BACKGROUND COMMAND of its session; it ends at its first
 * cause, and its exit, with ONE line that names the cause, is what wakes that session. No daemon, no window, no bell, no new
 * wake path: what it finds, the session handles.
 *
 *   node .comm/bin/watch.mjs [--every <s>]    one pass every <s> seconds (30; fractions allowed, the arms use them); who it is comes from its session
 *
 *   .comm/config.json  "watch": {"tasks": "TASKS.tsv", "idleMin": 20, "unreadMin": 10, "memoryMb": 2500, "repeatMin": 30, "keepAliveS": 3300, "leave": {"app": "2026-12-25"}, "note": "..."}
 *                      Read again at every pass. A key ABSENT is that source OFF; a key of the wrong type, an unknown key or an unknown agent is
 *                      refused at the start (exit 2) and, appearing DURING the watch, ends it (exit 4), named.
 *                      "tasks": the dated tasks file (a path from the project root), rows `YYYY-MM-DD HH:MM<tab>task<tab>source`, `#` and empty lines skipped:
 *                      a task whose hour has come ends the watch; a row of another form, and two tasks stuck on one line, are named and end it too.
 *                      "idleMin": an agent idle that long, with an open request on it and nothing moving under it (its experts, those it asked), ends it.
 *                      "unreadMin": mail of yours unread that long ends it; for the leader, a letter in exchange/<peer>/in newer than the newest of exchange/<peer>/out too.
 *                      "memoryMb": MemAvailable under it ends it. "keepAliveS": it ends, exit 3, after that long with nothing to say.
 *                      "repeatMin": a cause said at the previous exit is not said again for that long (default 30), or a relaunch would loop.
 *                      "leave": {"<agent>": "YYYY-MM-DD"}: that agent is not judged idle before that day. "note": free text, printed after the cause.
 *                      The usage thresholds are the existing "usage" ones, for this agent: passed, or the window reset after a pass over it.
 *
 * EXIT CODES. 0 a cause (its line on stdout) · 3 the keep-alive · 4 a source that could not be read on two passes in a row, or a setting gone bad
 * during the watch · 2 a bad call or a bad setting at the start, nothing done · 128+n a signal. The same line, as JSON, is appended to .comm/watch/log.jsonl
 * (500 lines kept) - also when a signal stopped it. ONE WATCH PER AGENT: .comm/watch/<agent>.json holds its pid and start time (session-registry.mjs
 * judges them); a second is refused, a dead one's file is taken over. .comm/watch/<agent>.state.json keeps what was said, and the windows seen over.
 *
 * WHY (exchange/watch/DESIGN.md). The script this replaces read each source through `2>/dev/null` (a failing source read as "nothing"), read an
 * agent's state from the TEXT of `comm who`, and had three settings copied by hand at every relaunch. Here a source is called once per pass, as a
 * function or as `comm who --json` (data, with `turns`), and a source that fails twice in a row is a CAUSE, never a silence (LESSONS form E).
 * It tells; it decides nothing in the leader's place.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, appendFileSync, renameSync, rmSync, rmdirSync, existsSync, realpathSync } from "node:fs"
import { join, dirname, resolve, isAbsolute } from "node:path"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { sessionPid, startTimeOf, bootId, processState } from "./session-registry.mjs"
import { thresholdsFor, usagePath, MAX_AGE_MS } from "./usage.mjs"
import { ASKED, teams } from "./comm.mjs"
import { availableMb } from "./team.mjs"

const HERE = fileURLToPath(import.meta.url)
const COMM = join(dirname(HERE), "comm.mjs")
const KEYS = ["tasks", "idleMin", "leave", "memoryMb", "unreadMin", "repeatMin", "keepAliveS", "note"]
const NUMS = ["idleMin", "memoryMb", "unreadMin", "repeatMin", "keepAliveS"]
const DEFAULT_REPEAT_MIN = 30
const LOG_LINES = 500
const WINDOWS = [["session", "five_hour"], ["week", "seven_day"]]   // usage.mjs's (not exported there)
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k)
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v)
const coded = (code, message) => Object.assign(new Error(message), { code })
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const p2 = (n) => String(n).padStart(2, "0")
const ymd = (t) => `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`
/** Local time, with the date when not today. */
const hm = (ms) => { const t = new Date(ms), h = `${p2(t.getHours())}:${p2(t.getMinutes())}`; return ymd(t) === ymd(new Date()) ? h : `${ymd(t)} ${h}` }
const flat = (s, n = 300) => String(s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n)
const safe = (s) => String(s).replace(/[^\w.@:/-]/g, "_")
const minutes = (ms) => Math.max(0, Math.round(ms / 60000))

// ── the settings ───────────────────────────────────────────────────────────────────────────────────────────────────
/** The faults of cfg.watch, each one sentence; [] when it can be run. An agent named in "leave" must be on cfg.agents. */
export function faults(cfg) {
	const w = cfg && cfg.watch
	if (w === undefined) return ['.comm/config.json has no "watch"']
	if (!isObj(w)) return ['"watch" is not an object']
	const out = Object.keys(w).filter((k) => !KEYS.includes(k)).map((k) => `"watch" has ${JSON.stringify(k)}: only ${KEYS.join(", ")} are read, and a misspelt one would watch without it`)
	for (const k of NUMS) if (own(w, k) && !(typeof w[k] === "number" && Number.isFinite(w[k]) && w[k] > 0)) out.push(`"watch" "${k}" must be a number above 0, it is ${JSON.stringify(w[k])}`)
	if (own(w, "tasks") && !(typeof w.tasks === "string" && w.tasks.trim())) out.push(`"watch" "tasks" must be a path, it is ${JSON.stringify(w.tasks)}`)
	if (own(w, "note") && typeof w.note !== "string") out.push(`"watch" "note" must be text, it is ${JSON.stringify(w.note)}`)
	if (own(w, "leave")) {
		if (!isObj(w.leave)) out.push('"watch" "leave" must be an object {"<agent>": "YYYY-MM-DD"}')
		else for (const [a, d] of Object.entries(w.leave)) {
			if (!own(cfg.agents, a)) out.push(`"watch" "leave" names '${a}', who is not on the roster (${Object.keys(cfg.agents || {}).join(", ")})`)
			const m = typeof d === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(d), t = m && new Date(+m[1], +m[2] - 1, +m[3])
			if (!m || t.getFullYear() !== +m[1] || t.getMonth() !== +m[2] - 1 || t.getDate() !== +m[3]) out.push(`"watch" "leave" '${a}': ${JSON.stringify(d)} is not a day YYYY-MM-DD`)
		}
	}
	return out
}
/** Which sources are on for `me`; none = the process would never end. */
const sourcesOn = (cfg, me) => [own(cfg.watch, "tasks") && "tasks", own(cfg.watch, "idleMin") && "idle", own(cfg.watch, "unreadMin") && "mail", own(cfg.watch, "memoryMb") && "memory",
	own(cfg.watch, "keepAliveS") && "keep-alive", Object.keys(thresholdsFor(cfg.usage, me)).length && "usage"].filter(Boolean)
const WRITE_THIS = '{"watch": {"idleMin": 20, "unreadMin": 10, "memoryMb": 2500, "keepAliveS": 3300, "tasks": "TASKS.tsv"}}   (a key you leave out is that source off)'

// ── the sources, each a function that returns its causes or THROWS with a code ─────────────────────────────────────
/** `comm who --json`: data, with `turns`. An answer without `turns` is an older bus: unreadable, never "nobody idle". */
function readWho(root) {
	const r = spawnSync(process.execPath, [COMM, "who", "--json"], { cwd: root, encoding: "utf8", timeout: 8000 })
	if (r.error) throw coded(r.error.code || "ESPAWN", `comm who --json did not run: ${r.error.message}`)
	if (r.status !== 0) throw coded(`EXIT${r.status}`, `comm who --json exited ${r.status}: ${flat(r.stderr, 120)}`)
	let j
	try { j = JSON.parse(r.stdout) } catch { throw coded("EJSON", "comm who --json did not answer JSON") }
	if (!isObj(j) || !isObj(j.agents)) throw coded("ESHAPE", "comm who --json has no agents")
	for (const [a, s] of Object.entries(j.agents)) if (!isObj(s) || !Array.isArray(s.pids) || !Array.isArray(s.turns)) throw coded("ESHAPE", `comm who --json says nothing of the turns of '${a}' (a bus older than the watch?)`)
	return j
}
const listDir = (d) => { try { return readdirSync(d, { withFileTypes: true }) } catch (e) { if (e.code === "ENOENT") return []; throw e } }
const ageOf = (path, ts) => { const t = Date.parse(ts); if (Number.isFinite(t)) return t; return statSync(path).mtimeMs }

/** Mail of mine, in my inbox, unread for `unreadMin`; the oldest. */
function mailCause(root, me, w, now) {
	const dir = join(root, ".comm", "inbox", me), out = []
	for (const e of listDir(dir)) {
		if (!e.isFile() || !e.name.endsWith(".json")) continue
		const path = join(dir, e.name)
		let m = null
		try { m = JSON.parse(readFileSync(path, "utf8")) } catch (err) { if (err.code === "ENOENT") continue }   // delivered in the meantime / a corrupt file still waits
		const at = ageOf(path, m && m.ts)
		if (now - at >= w.unreadMin * 60_000) out.push({ at, name: e.name, from: m && typeof m.from === "string" ? m.from : "?" })
	}
	out.sort((a, b) => a.at - b.at)
	return out.length ? [{ kind: "MAIL", key: `mail|${out[0].name}`, thing: `mail from ${safe(out[0].from)} unread ${minutes(now - out[0].at)} min (${out.length} waiting): .comm/inbox/${me}/${safe(out[0].name)}`, since: out[0].at }] : []
}
/** The leader's letters: exchange/<peer>/in/<file> newer than the newest file of exchange/<peer>/out (boot's stateless rule: answering is what changes it),
 *  and older than `unreadMin`. Nothing on disk says a letter was READ (that is a transcript's word, and exchange-bell.mjs is not installed in a project). */
function letterCause(root, w, now) {
	const ex = join(root, "exchange"), found = []
	for (const peer of listDir(ex)) {
		if (!peer.isDirectory()) continue
		const newest = (d) => listDir(d).filter((e) => e.isFile() && !e.name.startsWith(".")).map((e) => ({ name: e.name, at: statSync(join(d, e.name)).mtimeMs }))
		const outs = newest(join(ex, peer.name, "out")).reduce((m, f) => Math.max(m, f.at), 0)
		for (const f of newest(join(ex, peer.name, "in"))) if (f.at > outs && now - f.at >= w.unreadMin * 60_000) found.push({ ...f, peer: peer.name })
	}
	found.sort((a, b) => a.at - b.at)
	return found.length ? [{ kind: "LETTER", key: `letter|${found[0].peer}/${found[0].name}`, thing: `letter from ${safe(found[0].peer)} unanswered ${minutes(now - found[0].at)} min (${found.length} waiting): exchange/${safe(found[0].peer)}/in/${safe(found[0].name)}`, since: found[0].at }] : []
}

/** The dated tasks file. Rows `YYYY-MM-DD HH:MM<tab>task<tab>source`. A row of another form is NAMED (its line number). */
function tasksCauses(root, w, now) {
	const path = resolve(root, w.tasks)
	const text = readFileSync(path, "utf8"), due = [], bad = []
	text.split("\n").forEach((raw, i) => {
		const line = raw.replace(/\r$/, ""), n = i + 1
		if (!line.trim() || line.trimStart().startsWith("#")) return
		const stamps = line.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/g) || []
		if (stamps.length > 1) { bad.push({ n, line, why: "two tasks stuck on one line" }); return }
		const f = line.split("\t"), m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(f[0])
		if (!m) { bad.push({ n, line, why: "it does not start with YYYY-MM-DD HH:MM<tab>" }); return }
		const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
		if (t.getFullYear() !== +m[1] || t.getMonth() !== +m[2] - 1 || t.getDate() !== +m[3] || t.getHours() !== +m[4] || t.getMinutes() !== +m[5]) { bad.push({ n, line, why: `${f[0]} is not a real date and hour` }); return }
		if (f.length !== 3 || !f[1].trim()) { bad.push({ n, line, why: "it is not date<tab>task<tab>source" }); return }
		if (t.getTime() <= now) due.push({ at: t.getTime(), task: f[1], source: f[2], n })
	})
	due.sort((a, b) => a.at - b.at)
	const out = due.map((d) => ({ kind: "TASK", key: `task|${hm(d.at)}|${d.task}`, thing: `${flat(d.task, 200)} (${flat(d.source, 100) || "no source"}), line ${d.n} of ${w.tasks}`, since: d.at }))
	for (const b of bad) out.push({ kind: "TASKS FILE", key: `badrow|${b.n}|${b.line}`, thing: `${w.tasks} line ${b.n}: ${b.why}: ${JSON.stringify(flat(b.line, 80))}`, since: now })
	return out
}

/** An agent idle for `idleMin` with an open request on it and nothing moving under it. */
function idleCauses(root, cfg, w, who, me, now) {
	const out = [], today = ymd(new Date(now)), busy = (a) => !!who.agents[a] && who.agents[a].turns.some((t) => t.state === "busy")
	let askedBy = null   // the agents each one asked: asked/<X>/<a> exists when <a> asked <X>
	const asked = () => askedBy ||= listDir(join(root, ".comm", "asked")).filter((e) => e.isDirectory()).map((e) => e.name)
	for (const [a, s] of Object.entries(who.agents)) {
		if (a === me || !s.pids.length) continue
		if (own(w.leave, a) && today < w.leave[a]) continue
		if (!s.turns.length || !s.turns.every((t) => t.state === "idle" && t.since)) continue
		const since = Math.max(...s.turns.map((t) => t.since))
		if (now - since < w.idleMin * 60_000) continue
		const askers = listDir(ASKED(root, a)).filter((e) => e.isFile()).map((e) => e.name)
		if (!askers.length) continue   // no open request: nothing is owed, idle is its right
		const under = new Set([...((teams(cfg) || {})[a] || []), ...asked().filter((x) => x !== a && existsSync(join(ASKED(root, x), a)))])
		const moving = [...under].filter((x) => x !== a && busy(x))
		if (moving.length) continue   // a chief whose expert works for it is not idle
		out.push({ kind: "IDLE", key: `idle|${a}|${since}`, thing: `'${safe(a)}' idle ${minutes(now - since)} min, request open from ${askers.map(safe).join(", ")}, nothing moving under it`, since })
	}
	return out
}

/** Usage: the thresholds of `me` ("usage"), passed on a fresh reading; or a window seen over that has since reset. `st.over` is what was seen over. */
function usageCauses(cfg, me, st, now) {
	const Ts = thresholdsFor(cfg.usage, me), out = []
	if (!Object.keys(Ts).length) return out
	let r
	try { r = JSON.parse(readFileSync(usagePath(), "utf8")) } catch (e) { throw e instanceof SyntaxError ? coded("EPARSE", `${usagePath()} is not JSON`) : e }
	if (!isObj(r) || r.v !== 1 || !Number.isFinite(r.at)) throw coded("ESHAPE", `${usagePath()} is not a usage reading`)
	const age = now - r.at, fresh = age <= MAX_AGE_MS && age >= -60_000   // a reading older than 30 min says nothing about a pass; a reset is judged by the clock
	for (const [key, wk] of WINDOWS) {
		const x = r[wk], seen = st.over[key]
		if (seen && (now >= seen.resets_at * 1000 || (x && x.resets_at && x.resets_at !== seen.resets_at)))
			out.push({ kind: "USAGE RESET", key: `usage-reset|${key}|${seen.resets_at}`, thing: `the ${key} window reset (it was at ${Math.round(seen.pct)} %, threshold ${seen.T} %)`, since: seen.resets_at * 1000,
				apply: (s) => { delete s.over[key] } })
		else if (fresh && Number.isFinite(Ts[key]) && x && Number.isFinite(x.pct) && x.pct >= Ts[key] && !(x.resets_at && x.resets_at * 1000 <= now))
			out.push({ kind: "USAGE", key: `usage|${key}|${x.resets_at}|${Ts[key]}`, thing: `the ${key} is at ${Math.round(x.pct)} % and the threshold is ${Ts[key]} %${x.resets_at ? `, it resets at ${hm(x.resets_at * 1000)}` : ""}`, since: r.at,
				apply: (s) => { s.over[key] = { resets_at: x.resets_at || null, pct: x.pct, T: Ts[key] } } })
	}
	return out
}

function memoryCause(w, now) {
	const mb = availableMb()
	if (mb === null) { let code = "EMEMINFO"; try { readFileSync("/proc/meminfo", "utf8") } catch (e) { code = e.code || code }; throw coded(code, "/proc/meminfo gives no MemAvailable") }
	return mb < w.memoryMb ? [{ kind: "MEMORY", key: "memory", thing: `${mb} MB available on this machine, the floor is ${w.memoryMb} MB`, since: now }] : []
}

// ── what survives an exit: the lock, the state, the log ───────────────────────────────────────────────────────────
// A path is never built from a name that can be empty: `watchDir("")` would be a RELATIVE ".comm/watch" under whatever the cwd is (the coordinator's rule, 12-20, after a `cd $empty` reached a home folder).
const watchDir = (root) => { if (typeof root !== "string" || !root.trim() || !isAbsolute(root)) throw coded("EROOT", `no absolute project root (${JSON.stringify(root)})`); return join(root, ".comm", "watch") }
const named = (agent) => { if (typeof agent !== "string" || !/^[\w.-]+$/.test(agent)) throw coded("EAGENT", `no usable agent name (${JSON.stringify(agent)})`); return agent }
/** One watch per agent. { ok } | { held: the record of the live one } | { error }. The file is taken under a mutex directory, replaced by a rename: no gap, no two winners. */
export function takeLock(root, agent) {
	const dir = watchDir(root), p = join(dir, `${named(agent)}.json`), mutex = `${p}.taking`
	const mine = { pid: process.pid, start: startTimeOf(process.pid), boot: bootId(), at: new Date().toISOString() }
	try { mkdirSync(dir, { recursive: true }) } catch (e) { return { error: e } }
	let got = false
	for (let i = 0; i < 100 && !got; i++) {
		try { mkdirSync(mutex); got = true } catch (e) {
			if (e.code !== "EEXIST") return { error: e }
			try { if (Date.now() - statSync(mutex).mtimeMs > 10_000) rmdirSync(mutex) } catch {}   // a taker killed inside its microseconds
			nap(20)
		}
	}
	if (!got) return { error: coded("ELOCK", `${mutex} stayed taken`) }
	try {
		let other = null
		try { other = JSON.parse(readFileSync(p, "utf8")) } catch {}
		if (other && other.pid !== process.pid && processState(other) === "alive") return { held: other }
		const tmp = `${p}.tmp-${process.pid}`
		writeFileSync(tmp, JSON.stringify(mine) + "\n")
		renameSync(tmp, p)
		return { ok: true, path: p }
	} catch (e) { return { error: e } } finally { try { rmdirSync(mutex) } catch {} }
}
const releaseLock = (root, agent) => { const p = join(watchDir(root), `${named(agent)}.json`); try { if (JSON.parse(readFileSync(p, "utf8")).pid === process.pid) rmSync(p) } catch {} }
const readState = (root, agent) => {
	const blank = { said: {}, over: {} }
	try { const s = JSON.parse(readFileSync(join(watchDir(root), `${named(agent)}.state.json`), "utf8")); return { said: isObj(s.said) ? s.said : {}, over: isObj(s.over) ? s.over : {} } }
	catch (e) { if (e.code !== "ENOENT") process.stderr.write(`watch: its state file could not be read (${e.code || e.message}): read as empty\n`); return blank }
}
function writeState(root, agent, st) {
	const p = join(watchDir(root), `${named(agent)}.state.json`), tmp = `${p}.tmp-${process.pid}`
	mkdirSync(watchDir(root), { recursive: true }); writeFileSync(tmp, JSON.stringify(st) + "\n"); renameSync(tmp, p)
}
function appendLog(root, rec) {
	const p = join(watchDir(root), "log.jsonl")
	mkdirSync(watchDir(root), { recursive: true })
	appendFileSync(p, JSON.stringify(rec) + "\n")
	const ls = readFileSync(p, "utf8").split("\n").filter(Boolean)
	if (ls.length > LOG_LINES) { const tmp = `${p}.tmp-${process.pid}`; writeFileSync(tmp, ls.slice(-LOG_LINES).join("\n") + "\n"); renameSync(tmp, p) }
}

// ── the CLI ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// REALPATHS, not the lexical compare (FINDINGS.md#link-main).
let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(HERE) } catch { isEntry = resolve(process.argv[1]) === HERE }
if (isEntry) {
	if (process.argv.includes("--help")) {
		console.log(readFileSync(HERE, "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
			.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
		process.exit(0)
	}
	// An unknown flag REFUSES and does nothing (A162), before any read of a session, a window or a file. (The same refusal as handoff.mjs's, copied: tools do not import each other's CLI.)
	const refusal = (tool, argv, { known, valued, words = 0, allowed = null, eaten = false }) => {
		const why = [], lookalike = (a) => /^[\u2010-\u2015\u2212]/.test(a)
		let bare = 0
		argv.forEach((a, i) => {
			if (valued.has(argv[i - 1])) { if (eaten && a.startsWith("-")) why.push(`${argv[i - 1]} needs a value, and ${a} is a flag`); return }
			if (lookalike(a)) why.push(`${a} starts with ${a[0] === "\u2013" ? "an en dash" : a[0] === "\u2014" ? "an em dash" : "U+" + a.codePointAt(0).toString(16)}, not "--"`)
			else if (a.startsWith("-")) { if (!known.has(a) && !valued.has(a)) why.push(`unknown flag ${a}`); else if (allowed && !allowed.has(a)) why.push(`unknown flag ${a} in this call (it belongs to another mode)`) }
			else if (++bare > words) why.push(`unexpected argument ${a} (this tool takes ${words ? "at most " + words : "no"} bare word${words === 1 ? "" : "s"})`)
			if (eaten && valued.has(a) && i === argv.length - 1) why.push(`${a} needs a value`)
		})
		return why.length ? `${tool}: ${why.join("; ")} - nothing was done. ${tool}.mjs --help\n` : null
	}
	const ARGV = process.argv.slice(2)
	const refused = refusal("watch", ARGV, { known: new Set(), valued: new Set(["--every"]), eaten: true })
	if (refused) { process.stderr.write(refused); process.exit(2) }
	const die = (m, code = 2) => { process.stderr.write(`watch: ${m}\n`); process.exit(code) }
	let everyS = 30
	const ei = ARGV.indexOf("--every")
	if (ei >= 0) { everyS = Number(ARGV[ei + 1]); if (!(Number.isFinite(everyS) && everyS > 0)) die(`--every needs a number of seconds above 0, it is ${JSON.stringify(ARGV[ei + 1])} - nothing was done`) }

	let root = process.cwd()
	while (!existsSync(join(root, ".comm", "config.json"))) { const up = dirname(root); if (up === root) die(`no .comm/config.json in ${process.cwd()} or above it - nothing was done`); root = up }
	const readCfg = () => { const c = JSON.parse(readFileSync(join(root, ".comm", "config.json"), "utf8")); if (!isObj(c) || !isObj(c.agents)) throw coded("ESHAPE", ".comm/config.json has no agents"); return c }
	let cfg
	try { cfg = readCfg() } catch (e) { die(`${join(root, ".comm", "config.json")} could not be read (${e.code || e.message}) - nothing was done`) }
	if (cfg.watch === undefined) die(`.comm/config.json has no "watch", so nothing is watched. Write one, for instance:\n  ${WRITE_THIS}\nnothing was done`)
	const f0 = faults(cfg)
	if (f0.length) die(`.comm/config.json: ${f0.join("; ")} - nothing was done`)

	// WHO IT IS comes from the session above it (as team.mjs's callerOf), never from an argument.
	const spid = sessionPid()
	if (!spid) die("it runs as a command of a session (a `claude` above this process), and none is: no one to wake - nothing was done")
	let who0
	try { who0 = readWho(root) } catch (e) { die(`who is asking could not be read: ${e.message} - nothing was done`) }
	const me = Object.keys(who0.agents).find((a) => who0.agents[a].pids.includes(spid))
	if (!me) die(`this session (pid ${spid}) is no agent of this project: its folder is not on the roster, it declares itself off the bus, or it runs '--bare' - nothing was done`)
	if (!sourcesOn(cfg, me).length) die(`every source is off for '${me}' (no tasks, idleMin, unreadMin, memoryMb, keepAliveS, nor a "usage" threshold): the watch would never end - nothing was done`)

	let lock; try { lock = takeLock(root, me) } catch (e) { lock = { error: e } }
	if (lock.held) die(`'${me}' already has a watch: pid ${lock.held.pid} (since ${lock.held.at}) - one per agent, nothing was done`)
	if (!lock.ok) die(`its lock .comm/watch/${me}.json could not be taken (${lock.error.code || lock.error.message}) - nothing was done`, 4)

	const t0 = Date.now(), st = readState(root, me), firstSeen = {}, fails = {}
	let ended = false
	const finish = (code, kind, thing, since, extra = {}) => {
		if (ended) return
		ended = true
		const w = (() => { try { return readCfg().watch } catch { return cfg.watch } })(), note = isObj(w) && typeof w.note === "string" ? flat(w.note, 300) : ""
		const now = Date.now()
		const line = `${p2(new Date(now).getHours())}:${p2(new Date(now).getMinutes())}:${p2(new Date(now).getSeconds())} ${kind} - ${flat(thing, 400)} - since ${hm(since ?? now)}${note ? ` - ${note}` : ""}`
		const rec = { at: new Date(now).toISOString(), agent: me, pid: process.pid, exit: code, cause: kind, thing: flat(thing, 400), since: new Date(since ?? now).toISOString(), ...(note ? { note } : {}), ...extra }
		console.log(line)
		try { appendLog(root, rec) } catch (e) { process.stderr.write(`watch: its log could not be written (${e.code || e.message}): ${JSON.stringify(rec)}\n`) }
		releaseLock(root, me)
		process.exit(code)
	}
	for (const [sig, n] of [["SIGTERM", 15], ["SIGINT", 2], ["SIGHUP", 1]]) process.on(sig, () => finish(128 + n, "STOPPED", `a signal, ${sig}`, Date.now(), { signal: sig }))

	const pass = () => {
		const now = Date.now()
		// the settings, again at every pass: a file that cannot be read is a source like the others; one gone bad ends the watch
		let c
		try { c = readCfg(); fails.config = 0 } catch (e) {
			fails.config = (fails.config || 0) + 1
			if (fails.config >= 2) return finish(4, "UNREADABLE", `config: .comm/config.json could not be read on two passes (${e.code || e.message})`, now, { source: "config", error: e.code || e.message })
			return
		}
		const bad = faults(c)
		if (bad.length) return finish(4, "BAD SETTING", `${bad.join("; ")}`, now, { source: "config", error: "setting" })
		if (!sourcesOn(c, me).length) return finish(4, "BAD SETTING", "every source is off now: the watch would never end", now, { source: "config", error: "setting" })
		const w = c.watch, causes = []
		const src = (name, fn) => {
			try { const r = fn(); fails[name] = 0; causes.push(...r) } catch (e) {
				fails[name] = (fails[name] || 0) + 1
				if (fails[name] >= 2) { finish(4, "UNREADABLE", `${name}: could not be read on two passes in a row (${e.code || e.message}) ${flat(e.message, 160)}`, now, { source: name, error: e.code || e.message }) }
			}
		}
		// (a) mail, (b) tasks, (c) idle, (d) usage, (e) memory - the brief's order is the order of the line when several are true
		if (own(w, "unreadMin")) { src("inbox", () => mailCause(root, me, w, now)); if (me === c.leader) src("letters", () => letterCause(root, w, now)) }
		if (own(w, "tasks")) src("tasks", () => tasksCauses(root, w, now))
		if (own(w, "idleMin")) src("who", () => idleCauses(root, c, w, readWho(root), me, now))
		src("usage", () => usageCauses(c, me, st, now))
		if (own(w, "memoryMb")) src("memory", () => memoryCause(w, now))
		if (ended) return
		const repeatMs = (own(w, "repeatMin") ? w.repeatMin : DEFAULT_REPEAT_MIN) * 60_000
		for (const x of causes) {
			const said = st.said[x.key]
			if (said && now - said < repeatMs) continue   // said at an earlier exit, not long ago: a relaunch must not loop
			x.since = x.since ?? (firstSeen[x.key] ||= now)
			if (x.apply) x.apply(st)
			for (const [k, t] of Object.entries(st.said)) if (now - t >= repeatMs) delete st.said[k]
			st.said[x.key] = now
			try { writeState(root, me, st) } catch (e) { process.stderr.write(`watch: its state could not be written (${e.code || e.message})\n`) }
			return finish(0, x.kind, x.thing, x.since)
		}
		if (own(w, "keepAliveS") && now - t0 >= w.keepAliveS * 1000) finish(3, "KEEP-ALIVE", `${w.keepAliveS} s passed with nothing to say`, t0)
	}
	try {
		for (;;) {
			pass()
			if (ended) break
			await new Promise((r) => setTimeout(r, everyS * 1000))
		}
	} catch (e) { process.stderr.write(`watch: internal error: ${e && e.stack || e}\n`); finish(1, "INTERNAL ERROR", flat(e && e.message || e, 200), Date.now(), { error: e && e.code || "EINTERNAL" }) }
}
