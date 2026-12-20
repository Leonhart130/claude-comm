#!/usr/bin/env node
/**
 * Claude Toolbox WATCH — a leader with nothing to do runs this as a BACKGROUND COMMAND of its session; it ends at its first
 * wake, and its exit, with ONE line that says everything that is true and not yet said, is what wakes that session. No daemon, no window,
 * no bell, no new wake path: what it finds, the session handles.
 *
 *   node .comm/bin/watch.mjs [--every <s>]    one pass every <s> seconds (30; fractions allowed, the arms use them); who it is comes from its session
 *
 *   .comm/config.json  "watch": {"tasks": "TASKS.tsv", "idleMin": 20, "unreadMin": 10, "letters": ["exchange/peer/out"], "memoryMb": 2500, "repeatMin": 30, "keepAliveS": 3300, "leave": {"app": "2026-12-25"}, "note": "..."}
 *                      Read again at every pass. A key ABSENT is that source OFF; a key of the wrong type, an unknown key or an unknown agent is
 *                      refused at the start (exit 2) and, appearing DURING the watch, ends it (exit 4), named.
 *                      "tasks": the dated tasks file (a path from the project root), rows `YYYY-MM-DD HH:MM<tab>task<tab>source`, `#` and empty lines skipped:
 *                      a task whose hour has come ends the watch; a row of another form, and two tasks stuck on one line (a row of more than three fields
 *                      holding two dates), are named and end it too.
 *                      "idleMin": an agent idle that long, counted from the LATER of its idle time and its oldest open request, with a request open on it
 *                      and nothing moving under it, ends it (kind IDLE; the agent in `shell` - a turn ended, a command of its own still running - is said ONCE).
 *                      An agent stopped on a dialog for that long (DIALOG), one whose turn cannot be read for 3 min with a request open (UNREADABLE) and one
 *                      that is not running with a request open for 3 min (NOT RUNNING) end it too. It needs a valid "teams": a request exists only there.
 *                      "unreadMin": mail of yours unread that long ends it, one cause per mail. "letters": folders (from the project root, or absolute), each file of them
 *                      older than "unreadMin" is said ONCE (key: path + mtime); leader only; it needs "unreadMin". The watch cannot tell a letter READ from one UNREAD:
 *                      one already read can cost one wake.
 *                      "memoryMb": MemAvailable under it ends it. "keepAliveS": it ends, exit 3, after that long with nothing to say.
 *                      "repeatMin": a cause said is not said again for that long (default 30), or a relaunch would loop - except those said ONCE (a letter, a usage
 *                      threshold, a task in `shell`, not running), which are not said again while the same thing stays true.
 *                      "leave": {"<agent>": "YYYY-MM-DD"}: that agent is not judged before that day (the day begins at midnight). "note": free text, printed after the cause.
 *                      The usage thresholds are the existing "usage" ones, for this agent: passed, or the window reset after a pass over it.
 *
 * ONE WAKE says everything that is true and not yet said: the first cause in full, then (+N more: <kind> <name>, ...) (5 named at most), then the note.
 * The log row holds all of them, each with its key; all are marked as said.
 * EXIT CODES. 0 a cause (its line on stdout) · 3 the keep-alive · 4 a source that could not be read on two passes in a row (said again only after "repeatMin",
 * the other sources going on, and every line then ends with [not read: <source> (<code>)]), or a setting gone bad during the watch · 5 the session above the
 * watch is gone (nothing is marked as said) · 2 a bad call or a bad setting at the start, nothing done · 128+n a signal. The same line, as JSON, is appended to
 * .comm/watch/log.jsonl (500 lines kept) - also when a signal stopped it. ONE WATCH PER AGENT: .comm/watch/<agent>.json holds its pid, start time and its
 * SESSION's (session-registry.mjs judges them); a second is refused, the file of a watch whose session is dead is taken over. .comm/watch/<agent>.state.json keeps
 * what was said, the windows seen over, the letters' floors and what was seen unreadable.
 *
 * WHY (exchange/watch/DESIGN.md). The script this replaces read each source through `2>/dev/null` (a failing source read as "nothing"), read an
 * agent's state from the TEXT of `comm who`, and had three settings copied by hand at every relaunch. Here a source is called once per pass, as a
 * function or as `comm who --json` (data, with `turns`), and a source that fails twice in a row is a CAUSE, never a silence (LESSONS form E).
 * It tells; it decides nothing in the leader's place.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, lstatSync, appendFileSync, renameSync, rmSync, rmdirSync, existsSync, realpathSync } from "node:fs"
import { join, dirname, resolve, isAbsolute } from "node:path"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { startTimeOf, bootId, processState } from "./session-registry.mjs"
import { thresholdsFor, usagePath, MAX_AGE_MS } from "./usage.mjs"
import { ASKED, teams, headsOf } from "./comm.mjs"
import { availableMb, callerOf } from "./team.mjs"

const HERE = fileURLToPath(import.meta.url)
const COMM = join(dirname(HERE), "comm.mjs")
const KEYS = ["tasks", "idleMin", "leave", "memoryMb", "unreadMin", "letters", "repeatMin", "keepAliveS", "note"]
const NUMS = ["idleMin", "memoryMb", "unreadMin", "repeatMin", "keepAliveS"]
const DEFAULT_REPEAT_MIN = 30
const LOG_LINES = 500
const UNSEEN_MS = 3 * 60_000          // an agent seen unreadable / not running this long, with a request open, is a cause
const DAY_MS = 86_400_000
const RESET_MOVE_MS = 5 * 60_000      // a usage window is a new one only when its `resets_at` moved by more than this
const STALE_USAGE_MS = 2 * 3_600_000  // a reading this old while an agent works is a blind source
const MORE_NAMED = 5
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
const folderOf = (root, f) => (isAbsolute(f) ? f : resolve(root, f))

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
	// a request is recorded only in a project with "teams" (comm.mjs `send`), and a faulty "teams" is no teams: idleMin would be accepted and never fire (as "reopen" needs "caps")
	if (own(w, "idleMin") && !teams(cfg)) out.push(`"watch" "idleMin" needs a valid "teams": an open request is recorded only in a project with teams, and a faulty "teams" is no teams, so idleMin could never fire`)
	if (own(w, "letters")) {
		if (!Array.isArray(w.letters) || !w.letters.length || !w.letters.every((f) => typeof f === "string" && f.trim())) out.push(`"watch" "letters" must be a list of folders (from the project root, or absolute), it is ${JSON.stringify(w.letters)}`)
		else if (!own(w, "unreadMin")) out.push('"watch" "letters" needs "unreadMin": a letter is said once it is older than that')
	}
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
const WRITE_THIS = '{"watch": {"idleMin": 20, "unreadMin": 10, "memoryMb": 2500, "keepAliveS": 3300, "tasks": "TASKS.tsv"}}   (a key you leave out is that source off; "idleMin" needs "teams")'

// ── the sources, each a function that returns its causes or THROWS with a code ─────────────────────────────────────
// A cause: { kind, key, short, thing, since (ms or null: nothing says since when), once (said ONCE: never again while it stays true; else it REPEATS after repeatMin),
//            fault + source + code + exit 4 (a source that cannot be read), apply(state) (what to keep when it is said) }.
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
/** The first part of `d` that is a LINK leading to nothing, or null (a part that is simply not there is a real absence). */
const deadLink = (d) => {
	let p = isAbsolute(d) ? "/" : ""
	for (const part of d.split("/").filter(Boolean)) {
		p = join(p, part); let l
		try { l = lstatSync(p) } catch { return null }
		if (l.isSymbolicLink()) { try { statSync(p) } catch (e) { if (e.code === "ENOENT") return p } }
	}
	return null
}
/** A folder's entries. A folder that is not there is empty; a LINK that leads to nothing is not "empty", it is unreadable. */
const listDir = (d) => {
	try { return readdirSync(d, { withFileTypes: true }) } catch (e) {
		if (e.code !== "ENOENT") throw e
		const link = deadLink(d)
		if (link) throw coded("ELINK", `${link} is a link that leads to nothing`)
		return []
	}
}
const ageOf = (path, ts) => { const t = Date.parse(ts); if (Number.isFinite(t)) return t; return statSync(path).mtimeMs }

/** Mail of mine, in my inbox, unread for `unreadMin`: ONE cause per mail. */
function mailCauses(root, me, w, now) {
	const dir = join(root, ".comm", "inbox", me), out = []
	for (const e of listDir(dir)) {
		if (!e.isFile() || !e.name.endsWith(".json")) continue
		const path = join(dir, e.name)
		let m = null
		try { m = JSON.parse(readFileSync(path, "utf8")) } catch (err) { if (err.code === "ENOENT") continue }   // delivered in the meantime / a corrupt file still waits
		let at; try { at = ageOf(path, m && m.ts) } catch (err) { if (err.code === "ENOENT") continue; throw err }
		if (now - at >= w.unreadMin * 60_000) { const from = m && typeof m.from === "string" ? safe(m.from) : "?"
			out.push({ kind: "MAIL", key: `mail|${e.name}`, short: `from ${from}`, thing: `mail from ${from} unread ${minutes(now - at)} min: .comm/inbox/${me}/${safe(e.name)}`, since: at }) }
	}
	return out.sort((a, b) => a.since - b.since)
}
/** The letters (the leader's, "letters": folders): each file, not a dot file, older than `unreadMin`, said ONCE (key: path + mtime). The first time a folder is seen, what is
 *  older than 24 h is taken as known (its floor is kept in the state). Nothing on disk says a letter was READ: one already read can cost one wake. */
function letterCauses(root, w, st, now) {
	const out = []
	for (const f of w.letters) {
		const dir = folderOf(root, f)
		const ents = readdirSync(dir, { withFileTypes: true })   // a folder that is not there is UNREADABLE here, not empty
		if (!Number.isFinite(st.floors[dir]) || st.floors[dir] > now) st.floors[dir] = now - DAY_MS
		for (const e of ents) {
			if (e.name.startsWith(".")) continue
			const p = join(dir, e.name); let s
			try { s = statSync(p) } catch (err) { if (err.code === "ENOENT") { if (e.isSymbolicLink()) throw coded("ELINK", `${p} is a link that leads to nothing`); continue } throw err }
			if (!s.isFile() || s.mtimeMs < st.floors[dir] || now - s.mtimeMs < w.unreadMin * 60_000) continue
			out.push({ kind: "LETTER", once: true, key: `letter|${p}|${Math.floor(s.mtimeMs)}`, short: safe(e.name), thing: `letter ${safe(e.name)} unread ${minutes(now - s.mtimeMs)} min: ${safe(f)}/${safe(e.name)}`, since: s.mtimeMs })
		}
	}
	return out.sort((a, b) => a.since - b.since)
}

/** The dated tasks file. Rows `YYYY-MM-DD HH:MM<tab>task<tab>source`. A row of another form is NAMED (its line number). */
function tasksCauses(root, w, now) {
	const path = resolve(root, w.tasks)
	const text = readFileSync(path, "utf8"), due = [], bad = []
	text.split("\n").forEach((raw, i) => {
		const line = raw.replace(/\r$/, ""), n = i + 1
		if (!line.trim() || line.trimStart().startsWith("#")) return
		const stamps = line.match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/g) || [], f = line.split("\t")
		if (stamps.length > 1 && f.length > 3) { bad.push({ n, line, why: "two tasks stuck on one line" }); return }   // a good row may NAME another date: stuck only past three fields
		const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(f[0])
		if (!m) { bad.push({ n, line, why: "it does not start with YYYY-MM-DD HH:MM<tab>" }); return }
		const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
		if (t.getFullYear() !== +m[1] || t.getMonth() !== +m[2] - 1 || t.getDate() !== +m[3] || t.getHours() !== +m[4] || t.getMinutes() !== +m[5]) { bad.push({ n, line, why: `${f[0]} is not a real date and hour` }); return }
		if (f.length !== 3 || !f[1].trim()) { bad.push({ n, line, why: "it is not date<tab>task<tab>source" }); return }
		if (t.getTime() <= now) due.push({ at: t.getTime(), task: f[1], source: f[2], n })
	})
	due.sort((a, b) => a.at - b.at)
	const out = due.map((d) => ({ kind: "TASK", key: `task|${hm(d.at)}|${d.task}`, short: flat(d.task, 40), thing: `${flat(d.task, 200)} (${flat(d.source, 100) || "no source"}), line ${d.n} of ${w.tasks}`, since: d.at }))
	for (const b of bad) out.push({ kind: "TASKS FILE", key: `badrow|${b.n}|${b.line}`, short: `line ${b.n}`, thing: `${w.tasks} line ${b.n}: ${b.why}: ${JSON.stringify(flat(b.line, 80))}`, since: null })
	return out
}

/** The open requests on `a`: a file of `.comm/asked/<a>/` whose asker is on the roster, with its time (the file holds its `ts`; unreadable, its mtime). */
function requestsOn(root, cfg, a) {
	const dir = ASKED(root, a), out = []
	for (const e of listDir(dir)) {
		if (!e.isFile() || !own(cfg.agents, e.name)) continue
		const p = join(dir, e.name); let at = NaN
		try { at = Date.parse(readFileSync(p, "utf8").trim()) } catch {}
		if (!Number.isFinite(at)) { try { at = statSync(p).mtimeMs } catch (err) { if (err.code === "ENOENT") continue; throw err } }
		out.push({ asker: e.name, at })
	}
	return out
}
/** What one agent's turns say: busy | dialog | shell | idle | unreadable | off (no session), from `turns` as DATA (`status`, `since`), never from `why`. */
function classify(s) {
	if (!s || !s.pids.length) return { cls: "off" }
	const T = s.turns
	if (T.some((t) => t.state === "busy")) return { cls: "busy" }
	const odd = T.find((t) => t.state === null && t.status !== "waiting" && t.status !== "shell")
	if (!T.length || odd) return { cls: "unreadable", why: (odd || {}).why || "its runtime says nothing of its turn" }
	const times = T.map((t) => t.since).filter(Number.isFinite), since = times.length === T.length ? Math.max(...times) : null
	if (T.some((t) => t.status === "waiting")) return { cls: "dialog", since: times.length ? Math.max(...times) : null }
	if (since === null) return { cls: "unreadable", why: "its runtime record has no time (statusUpdatedAt)" }
	return { cls: T.some((t) => t.status === "shell") ? "shell" : "idle", since }
}
/** The agents of the project, as the one watch of `me` sees them: idle (or in `shell`) with a request open and nothing moving under it; stopped on a dialog; unreadable or
 *  not running for UNSEEN_MS with a request open. `st.unseen` is when each was first seen so (kept in the state). */
function agentCauses(root, cfg, w, who, me, st, now) {
	const out = [], next = {}, tm = teams(cfg) || {}, isLeader = me === cfg.leader, today = ymd(new Date(now)), idleMs = w.idleMin * 60_000
	const memo = {}, cls = (a) => (memo[a] ||= classify(who.agents[a])), reqs = {}
	const all = (a) => (reqs[a] ||= requestsOn(root, cfg, a))
	const kept = (a) => (isLeader ? all(a) : all(a).filter((r) => r.asker === me))   // a watch that is not the leader's keeps the requests ITS agent opened
	const seen = (a, what) => { const u = st.unseen[a], since = u && u.what === what && u.since <= now ? u.since : now; next[a] = { what, since }; return since }
	let askedDirs = null
	const asked = () => (askedDirs ||= listDir(join(root, ".comm", "asked")).filter((e) => e.isDirectory() && own(cfg.agents, e.name)).map((e) => e.name))
	// a member that works counts as moving for `a` if the work may be a's: a request FROM a, or no other chief, or no request at all (nothing says for whom it works)
	const counts = (m, a) => { const r = all(m); return r.some((x) => x.asker === a) || headsOf(cfg, m).length <= 1 || r.length === 0 }
	const moving = (a) => [...new Set([...(tm[a] || []), ...asked().filter((x) => x !== a && existsSync(join(ASKED(root, x), a)))])]
		.filter((x) => x !== a && own(who.agents, x) && ["busy", "shell"].includes(cls(x).cls) && counts(x, a))
	for (const a of Object.keys(who.agents)) {
		if (a === me || (own(w.leave, a) && today < w.leave[a])) continue
		const c = cls(a), rq = kept(a), askers = [...new Set(rq.map((r) => r.asker))].sort().map(safe).join(", "), oldest = rq.length ? Math.min(...rq.map((r) => r.at)) : null
		if (c.cls === "off") {
			if (!rq.length) continue
			if (now - seen(a, "norun") < UNSEEN_MS) continue
			out.push({ kind: "NOT RUNNING", once: true, key: `norun|${a}|${oldest}`, short: safe(a), thing: `'${safe(a)}' is not running, and a request from ${askers} is open`, since: oldest })
		} else if (c.cls === "unreadable") {
			if (!rq.length) continue
			const since = seen(a, "turn")
			if (now - since >= UNSEEN_MS) out.push({ kind: "UNREADABLE", exit: 4, fault: true, source: `turn of '${safe(a)}'`, code: "ETURN", key: `fault|turn:${a}|ETURN`, short: `turn of ${safe(a)}`,
				thing: `turn of '${safe(a)}': it could not be read for ${minutes(now - since)} min, with a request open from ${askers} (${flat(c.why, 160)})`, since })
		} else if (c.cls === "dialog") {
			if (!rq.length && !(isLeader || (tm[me] || []).includes(a))) continue
			const since = c.since ?? seen(a, "dialog")
			if (now - since >= idleMs) out.push({ kind: "DIALOG", key: `dialog|${a}|${since}`, short: safe(a), thing: `'${safe(a)}' has waited on a dialog for ${minutes(now - since)} min: a person must answer it${rq.length ? `, a request from ${askers} is open` : ""}`, since })
		} else if ((c.cls === "idle" || c.cls === "shell") && rq.length) {
			const base = Math.max(c.since, oldest)   // counted from the LATER of: idle since, the oldest request kept (asked just now is not idle for 40 min)
			if (now - base < idleMs || moving(a).length) continue
			const shell = c.cls === "shell"
			out.push({ kind: "IDLE", once: shell, key: `${shell ? "shell" : "idle"}|${a}|${base}`, short: safe(a),
				thing: `'${safe(a)}' idle ${minutes(now - base)} min, request open from ${askers}, nothing moving under it${shell ? ", a background command of its own still runs" : ""}`, since: base })
		}
	}
	st.unseen = next
	return out
}

/** Usage: the thresholds of `me` ("usage"), passed on a fresh reading; or a window seen over that has since reset. `st.over` is what was seen over (never for a null `resets_at`). */
function usageCauses(cfg, me, st, now, ctx, busyNow) {
	const Ts = thresholdsFor(cfg.usage, me), out = []
	if (!Object.keys(Ts).length) return out
	let r
	try { r = JSON.parse(readFileSync(usagePath(), "utf8")) } catch (e) { throw e instanceof SyntaxError ? coded("EPARSE", `${usagePath()} is not JSON`) : e }
	if (!isObj(r) || r.v !== 1 || !Number.isFinite(r.at)) throw coded("ESHAPE", `${usagePath()} is not a usage reading`)
	const age = now - r.at
	if (age < -60_000) throw coded("EFUTURE", `${usagePath()} is dated in the future (${minutes(-age)} min)`)
	const fresh = age <= MAX_AGE_MS   // a reading older than 30 min is no cause (nothing may be spending), and every line says so; a reset is judged by the clock
	if (!fresh) {
		ctx.usageOldMin = minutes(age)
		const busy = age > STALE_USAGE_MS ? busyNow() : []
		if (busy.length) throw coded("ESTALE", `the usage reading is ${minutes(age)} min old while ${busy.map((a) => `'${a}'`).join(", ")} works: a source that no longer feeds`)
	}
	for (const [key, wk] of WINDOWS) {
		const x = r[wk], seen = isObj(st.over[key]) && Number.isFinite(st.over[key].resets_at) ? st.over[key] : null
		if (seen && (now >= seen.resets_at * 1000 || (x && Number.isFinite(x.resets_at) && Math.abs(x.resets_at - seen.resets_at) * 1000 > RESET_MOVE_MS)))
			out.push({ kind: "USAGE RESET", once: true, key: `usage-reset|${key}|${seen.resets_at}`, short: key, thing: `the ${key} window reset (it was at ${Math.round(seen.pct)} %, threshold ${seen.T} %)`, since: seen.resets_at * 1000,
				apply: (s) => { delete s.over[key] } })
		else if (fresh && Number.isFinite(Ts[key]) && x && Number.isFinite(x.pct) && x.pct >= Ts[key] && !(x.resets_at && x.resets_at * 1000 <= now)) {
			const rs = seen && Number.isFinite(x.resets_at) ? seen.resets_at : (x.resets_at ?? null)   // the same window: a `resets_at` that wobbles by seconds keeps the key it had
			out.push({ kind: "USAGE", once: true, key: `usage|${key}|${rs}|${Ts[key]}`, short: key, thing: `the ${key} is at ${Math.round(x.pct)} % and the threshold is ${Ts[key]} %${x.resets_at ? `, it resets at ${hm(x.resets_at * 1000)}` : ""}`, since: r.at,
				apply: (s) => { if (Number.isFinite(rs) && rs) s.over[key] = { resets_at: rs, pct: x.pct, T: Ts[key] } } })
		}
	}
	return out
}

function memoryCauses(w, now) {
	const mb = availableMb()
	if (mb === null) { let code = "EMEMINFO"; try { readFileSync("/proc/meminfo", "utf8") } catch (e) { code = e.code || code }; throw coded(code, "/proc/meminfo gives no MemAvailable") }
	return mb < w.memoryMb ? [{ kind: "MEMORY", key: "memory", short: "memory", thing: `${mb} MB available on this machine, the floor is ${w.memoryMb} MB`, since: null }] : []
}

// ── what survives an exit: the lock, the state, the log ───────────────────────────────────────────────────────────
// A path is never built from a name that can be empty: `watchDir("")` would be a RELATIVE ".comm/watch" under whatever the cwd is (the coordinator's rule, 12-20, after a `cd $empty` reached a home folder).
const watchDir = (root) => { if (typeof root !== "string" || !root.trim() || !isAbsolute(root)) throw coded("EROOT", `no absolute project root (${JSON.stringify(root)})`); return join(root, ".comm", "watch") }
const named = (agent) => { if (typeof agent !== "string" || !/^[\w.-]+$/.test(agent)) throw coded("EAGENT", `no usable agent name (${JSON.stringify(agent)})`); return agent }
/** One watch per agent. { ok } | { held: the record of the live one } | { error }. The file is taken under a mutex directory, replaced by a rename: no gap, no two winners.
 *  The record also names the SESSION above the watch: a watch whose session is gone is a dead one, whatever its own pid says (it ends by itself at its next pass). */
export function takeLock(root, agent, session = null) {
	const dir = watchDir(root), p = join(dir, `${named(agent)}.json`), mutex = `${p}.taking`
	const mine = { pid: process.pid, start: startTimeOf(process.pid), boot: bootId(), at: new Date().toISOString(), ...(session ? { session } : {}) }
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
		if (other && other.pid !== process.pid && processState(other) === "alive" && !(isObj(other.session) && processState(other.session) === "gone")) return { held: other }
		const tmp = `${p}.tmp-${process.pid}`
		writeFileSync(tmp, JSON.stringify(mine) + "\n")
		renameSync(tmp, p)
		return { ok: true, path: p }
	} catch (e) { return { error: e } } finally { try { rmdirSync(mutex) } catch {} }
}
/** Its own file only: a watch taken over (its session was gone) must not remove the one that took it. */
const releaseLock = (root, agent) => { const p = join(watchDir(root), `${named(agent)}.json`); try { if (JSON.parse(readFileSync(p, "utf8")).pid === process.pid) rmSync(p) } catch {} }
/** What was said: `said[key] = {at, once}` (an old state file kept a number: {at: n, once: false}), the windows seen over, the letters' floors, what was seen unreadable. */
const readState = (root, agent) => {
	const blank = { said: {}, over: {}, floors: {}, unseen: {} }
	try {
		const s = JSON.parse(readFileSync(join(watchDir(root), `${named(agent)}.state.json`), "utf8")), said = {}, floors = {}, unseen = {}
		if (isObj(s.said)) for (const [k, v] of Object.entries(s.said)) { if (typeof v === "number" && Number.isFinite(v)) said[k] = { at: v, once: false }; else if (isObj(v) && Number.isFinite(v.at)) said[k] = { at: v.at, once: v.once === true } }
		if (isObj(s.floors)) for (const [k, v] of Object.entries(s.floors)) if (Number.isFinite(v)) floors[k] = v
		if (isObj(s.unseen)) for (const [k, v] of Object.entries(s.unseen)) if (isObj(v) && typeof v.what === "string" && Number.isFinite(v.since)) unseen[k] = { what: v.what, since: v.since }
		return { said, over: isObj(s.over) ? s.over : {}, floors, unseen }
	} catch (e) { if (e.code !== "ENOENT") process.stderr.write(`watch: its state file could not be read (${e.code || e.message}): read as empty\n`); return blank }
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
/** The source a state key belongs to (so a `once` entry is dropped only when ITS source was read well). */
const SOURCE_OF = { mail: "inbox", letter: "letters", task: "tasks", badrow: "tasks", idle: "who", shell: "who", dialog: "who", norun: "who", usage: "usage", "usage-reset": "usage", memory: "memory" }
const sourceOfKey = (k) => SOURCE_OF[String(k).split("|")[0]] || null
/** Said already? `repeat`: within repeatMs. `once`: ever, while the entry stands. A record in the FUTURE (a clock put back) is no record. */
const isSaid = (x, st, now, repeatMs) => { const e = st.said[x.key]; return !!e && e.at <= now && (x.once || now - e.at < repeatMs) }
/** Entries dropped: a future one; `repeat` and older than repeatMin; `once`, over 24 h old, its source read well in this pass and its cause not true any more. */
function tidy(st, now, repeatMs, live, read) {
	for (const [k, e] of Object.entries(st.said)) {
		if (!(e.at <= now) || (!e.once && now - e.at >= repeatMs) || (e.once && now - e.at > DAY_MS && read.has(sourceOfKey(k)) && !live.has(k))) delete st.said[k]
	}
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
	if (own(cfg.watch, "letters")) for (const f of cfg.watch.letters) { let ok = false; try { ok = statSync(folderOf(root, f)).isDirectory() } catch {} ; if (!ok) die(`"watch" "letters": ${JSON.stringify(f)} is not a folder that can be read - nothing was done`) }

	// WHO IT IS comes from the session above it (team.mjs's callerOf: a session a session started is refused), never from an argument.
	if (!callerOf(null).session) die("it runs as a command of a session (a `claude` above this process), and none is: no one to wake - nothing was done")
	let who0
	try { who0 = readWho(root) } catch (e) { die(`who is asking could not be read: ${e.message} - nothing was done`) }
	const caller = callerOf(who0), spid = caller.pid
	const me = caller.agent
	if (!me) die(`this session (pid ${spid}) is no agent of this project: its folder is not on the roster, it declares itself off the bus, or it runs '--bare' - nothing was done`)
	if (caller.nested) die(`this session (pid ${spid}) was started by another session (pid ${caller.nested}), and a sub-session acts for nobody: its watch would wake the wrong one. Run it from the session above - nothing was done`)
	if (!sourcesOn(cfg, me).length) die(`every source is off for '${me}' (no tasks, idleMin, unreadMin, memoryMb, keepAliveS, nor a "usage" threshold): the watch would never end - nothing was done`)
	const session = { pid: spid, start: startTimeOf(spid), boot: bootId() }
	// alive = the same process (pid, start, boot) AND not a zombie: a session killed a moment ago is still in /proc until its parent reaps it
	const sessionAlive = () => { if (processState(session) !== "alive") return false; try { const t = readFileSync(`/proc/${session.pid}/stat`, "utf8"); return !/^[ZX]/.test(t.slice(t.lastIndexOf(")") + 2)) } catch { return false } }

	let lock; try { lock = takeLock(root, me, session) } catch (e) { lock = { error: e } }
	if (lock.held) die(`'${me}' already has a watch: pid ${lock.held.pid} (since ${lock.held.at}) - ${isObj(lock.held.session) && lock.held.session.pid === spid ? "it is this session's own: its exit will wake you - " : ""}one per agent, nothing was done`)
	if (!lock.ok) die(`its lock .comm/watch/${me}.json could not be taken (${lock.error.code || lock.error.message}) - nothing was done`, 4)

	const t0 = Date.now(), st = readState(root, me), fails = {}
	// a source whose failure was said within repeatMin and is still held in the state has been failing for sure: this launch counts that pass as the first of the two
	{ const ms = (own(cfg.watch, "repeatMin") ? cfg.watch.repeatMin : DEFAULT_REPEAT_MIN) * 60_000
		for (const [k, e] of Object.entries(st.said)) { const m = /^fault\|([^|]+)\|/.exec(k); if (m && e.at <= t0 && t0 - e.at < ms) fails[m[1]] = 1 } }
	let lastSaved = JSON.stringify(st), ended = false
	const save = () => { try { const s = JSON.stringify(st); if (s !== lastSaved) { writeState(root, me, st); lastSaved = s } return true } catch (e) { process.stderr.write(`watch: its state could not be written (${e.code || e.message})\n`); return false } }
	/** One wake: the first cause in full, then (+N more: <kind> <name>, ...), then the note, then the tails. The line and the row are built BEFORE `ended`, a plain fallback if they cannot be. */
	const finish = (code, list, { tails = [], extra = {} } = {}) => {
		if (ended) return
		const first = list[0] || { kind: "WAKE", thing: "", since: null }
		let line, rec
		try {
			const w = (() => { try { return readCfg().watch } catch { return cfg.watch } })(), note = isObj(w) && typeof w.note === "string" ? flat(w.note, 300) : ""
			const now = Date.now(), d = new Date(now), rest = list.slice(1)
			const more = rest.length ? ` (+${rest.length} more: ${[...rest.slice(0, MORE_NAMED).map((r) => `${r.kind} ${flat(r.short ?? r.key ?? "", 50)}`), ...(rest.length > MORE_NAMED ? [`and ${rest.length - MORE_NAMED} others`] : [])].join(", ")})` : ""
			line = `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${first.kind} - ${flat(first.thing, 400)}${Number.isFinite(first.since) ? ` - since ${hm(first.since)}` : ""}${more}${note ? ` - ${note}` : ""}${tails.map((t) => ` ${t}`).join("")}`
			rec = { at: d.toISOString(), agent: me, pid: process.pid, exit: code, cause: first.kind, thing: flat(first.thing, 400), since: Number.isFinite(first.since) ? new Date(first.since).toISOString() : null, ...(note ? { note } : {}),
				...(first.fault ? { source: first.source, error: first.code } : {}), causes: list.map((x) => ({ kind: x.kind, key: x.key ?? null, thing: flat(x.thing, 400), since: Number.isFinite(x.since) ? new Date(x.since).toISOString() : null })), ...(tails.length ? { tails } : {}), ...extra }
		} catch (e) {
			const d = new Date()
			line = `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${flat(first.kind, 40)} - ${flat(first.thing, 400)} (the line could not be built: ${flat(e && e.message || e, 100)})`
			rec = { at: d.toISOString(), agent: me, pid: process.pid, exit: code, cause: flat(first.kind, 40), thing: flat(first.thing, 400), fallback: true }
		}
		ended = true
		console.log(line)
		try { appendLog(root, rec) } catch (e) { process.stderr.write(`watch: its log could not be written (${e.code || e.message}): ${JSON.stringify(rec)}\n`) }
		releaseLock(root, me)
		process.exit(code)
	}
	const gone = () => finish(5, [{ kind: "SESSION GONE", thing: `the session above this watch (pid ${session.pid}) is gone: nobody is left to wake, and nothing was marked as said`, since: null }])
	for (const [sig, n] of [["SIGTERM", 15], ["SIGINT", 2], ["SIGHUP", 1]]) process.on(sig, () => finish(128 + n, [{ kind: "STOPPED", thing: `a signal, ${sig}`, since: t0 }], { extra: { signal: sig } }))

	let c = cfg
	const pass = () => {
		const now = Date.now()
		if (!sessionAlive()) return gone()   // FIRST, before any source: a watch whose session is gone wakes nobody
		const causes = [], read = new Set(), ctx = { usageOldMin: null }
		const fault = (name, e) => { const code = e.code || (e instanceof SyntaxError ? "EPARSE" : flat(e.message, 40)); return { kind: "UNREADABLE", exit: 4, fault: true, source: name, code, key: `fault|${name}|${code}`, short: name,
			thing: `${name}: could not be read on two passes in a row (${code}) ${flat(e.message, 160)}`, since: null } }
		const src = (name, fn) => {
			try { const r = fn(); fails[name] = 0; read.add(name); causes.push(...r) } catch (e) { fails[name] = (fails[name] || 0) + 1; if (fails[name] >= 2) causes.push(fault(name, e)) }
		}
		// the settings, again at every pass: a file that cannot be read is a source like the others (the last good one is used meanwhile); one gone bad ends the watch
		let nc = null
		try { nc = readCfg(); fails.config = 0 } catch (e) { fails.config = (fails.config || 0) + 1; if (fails.config >= 2) causes.push(fault("config", e)) }
		if (nc) {
			const bad = faults(nc)
			if (bad.length) return finish(4, [{ kind: "BAD SETTING", thing: bad.join("; "), since: null }], { extra: { source: "config", error: "setting" } })
			if (!sourcesOn(nc, me).length) return finish(4, [{ kind: "BAD SETTING", thing: "every source is off now: the watch would never end", since: null }], { extra: { source: "config", error: "setting" } })
			c = nc
		}
		const w = c.watch
		let whoNow = null
		const getWho = () => (whoNow ||= readWho(root))
		// (a) mail, letters (b) tasks (c) the agents (d) usage (e) memory - the order of the line when several are true
		if (own(w, "unreadMin")) { src("inbox", () => mailCauses(root, me, w, now)); if (me === c.leader && own(w, "letters")) src("letters", () => letterCauses(root, w, st, now)) }
		if (own(w, "tasks")) src("tasks", () => tasksCauses(root, w, now))
		if (own(w, "idleMin")) src("who", () => agentCauses(root, c, w, getWho(), me, st, now))
		if (Object.keys(thresholdsFor(c.usage, me)).length) src("usage", () => usageCauses(c, me, st, now, ctx, () => { try { return Object.entries(getWho().agents).filter(([, s]) => s.turns.some((t) => t.state === "busy")).map(([a]) => a) } catch { return [] } }))
		if (own(w, "memoryMb")) src("memory", () => memoryCauses(w, now))
		const repeatMs = (own(w, "repeatMin") ? w.repeatMin : DEFAULT_REPEAT_MIN) * 60_000
		const ordered = [...causes.filter((x) => x.fault), ...causes.filter((x) => !x.fault)]
		const fresh = ordered.filter((x) => !isSaid(x, st, now, repeatMs)), held = ordered.filter((x) => x.fault && !fresh.includes(x))
		const tails = [...(held.length ? [`[not read: ${held.map((h) => `${h.source} (${h.code})`).join(", ")}]`] : []), ...(ctx.usageOldMin !== null ? [`[usage reading ${ctx.usageOldMin} min old]`] : [])]
		if (fresh.length) {
			if (!sessionAlive()) return gone()   // looked at again just before anything is marked as said
			for (const x of fresh) { if (x.apply) x.apply(st); st.said[x.key] = { at: now, once: !!x.once } }
			tidy(st, now, repeatMs, new Set(ordered.map((x) => x.key)), read)
			if (!save()) tails.push("[its state could not be written: this will be said again]")
			return finish(fresh.some((x) => x.exit === 4) ? 4 : 0, fresh, { tails })
		}
		save()
		if (own(w, "keepAliveS") && now - t0 >= w.keepAliveS * 1000) finish(3, [{ kind: "KEEP-ALIVE", thing: `${w.keepAliveS} s passed with nothing to say`, since: t0 }], { tails })
	}
	try {
		for (;;) {
			pass()
			if (ended) break
			await new Promise((r) => setTimeout(r, everyS * 1000))
		}
	} catch (e) { process.stderr.write(`watch: internal error: ${e && e.stack || e}\n`); finish(1, [{ kind: "INTERNAL ERROR", thing: flat(e && e.message || e, 200), since: null }], { extra: { error: e && e.code || "EINTERNAL" } }) }
}
