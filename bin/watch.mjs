#!/usr/bin/env node
/**
 * Claude Toolbox WATCH — a leader with nothing to do runs this as a BACKGROUND COMMAND of its session; it ends at its first
 * wake, and its exit, with ONE line that says everything that is true and not yet said, is what wakes that session. No daemon, no window,
 * no bell, no new wake path: what it finds, the session handles.
 *
 *   node .comm/bin/watch.mjs [--every <s>]    one pass every <s> seconds (30; fractions allowed, the arms use them); who it is comes from its session
 *
 *   .comm/config.json  "watch": {"tasks": "TASKS.tsv", "stuckMin": 20, "unreadMin": 10, "letters": ["exchange/peer/out"], "memoryMb": 2500, "repeatMin": 30, "keepAliveS": 3300, "leave": {"app": "2026-12-25"}, "note": "..."}
 *                      Read again at every pass. A key ABSENT is that source OFF; a key of the wrong type, an unknown key or an unknown agent is
 *                      refused at the start (exit 2) and, appearing DURING the watch, ends it (exit 4), named.
 *                      "tasks": the dated tasks file (a path from the project root), rows `YYYY-MM-DD HH:MM<tab>task<tab>source`, `#` and empty lines skipped:
 *                      a task whose hour has come ends the watch; a row of another form, and two tasks stuck on one line (a row of more than three fields
 *                      holding two dates), are named and end it too.
 *                      "stuckMin": turns the agents' source on. An agent stopped on a dialog for that long ends it (DIALOG); one whose turn cannot be read for 3 min with a request open
 *                      (UNREADABLE) and one that is not running with a request open for 3 min (NOT RUNNING) end it too. THE WATCH DOES NOT JUDGE AN IDLE AGENT: an agent that is idle, or
 *                      in `shell` (a turn ended, a command of its own still running), is nothing to say, whatever it has been for and whatever is open on it. It needs a valid "teams".
 *                      "unreadMin": mail of yours unread that long ends it, one cause per mail. "letters": folders (from the project root, or absolute; the files of the folder, not
 *                      the folders in it), each file of them older than "unreadMin" is said once and never again (key: path + mtime); it needs "unreadMin". A letter ALREADY ANSWERED is
 *                      not said: in a folder named "in" or "out", a letter whose exact file name stands in an `Answers:` header of a newer file of the folder "out" or "in" beside it. The watch cannot tell a
 *                      letter READ from one UNREAD: one read and not answered can cost one wake, and one more to each new session while its file stays there. "tasks" and "letters" are the LEADER's watch only; "memoryMb" is everyone's.
 *                      "memoryMb": MemAvailable under it ends it. "keepAliveS": it ends, exit 3, after that long with nothing to say.
 *                      "repeatMin": the PACE of mail, a task, memory and a fault of a whole source (default 30): said again after that long while it stays true. A dialog and a fault of
 *                      one ITEM of a source are said again after 2 h; an agent not running once for each open request and each death (again on a new request, when it was seen running and is
 *                      dead again, or when it has STARTED since it was said - its `start` row in .comm/handoff/<agent>.log: a death no watch saw alive; with no `start` row it can read, again
 *                      after 12 h); a letter, a usage threshold and a window reset never (while the same thing stays true).
 *                      "leave": {"<agent>": "YYYY-MM-DD"}: that agent is not judged until the midnight that begins that day. "note": free text, printed after the cause.
 *                      The usage thresholds are the existing "usage" ones, for this agent: passed, or the window reset after a pass over it.
 *
 * ONE WAKE says everything that is true and not yet said, up to 10 causes: the first in full, then (+N more: <kind> <name>, ..., K more at the next start), then the note. ONLY what the
 * line names is marked as said; the rest is said by the next launch. A record of the slow or never pace whose cause is no longer true (its source read well) is forgotten after 10 min, at
 * every pass (one of the repeat pace ends by itself at repeatMin); a NOT RUNNING record goes at once when the agent is seen running, and stays while it is off with that request open,
 * however short the watches and long the time with none.
 * The state keeps the session that heard the last wake: from another one, and that one gone, EVERY record of the last 12 hours is dropped (said again). A usage window RESET is the one exception:
 * what makes it true was deleted when it was said, so it is not said again. A relay types /clear in the SAME process: nothing is said again to the fresh context, except the NOT RUNNING of
 * the last 12 hours. The runtime's record of the process then names a new session; it is read at the start and at every pass, so the watch ALREADY RUNNING tells the fresh context, once, at its
 * next pass. An id that cannot be read drops nothing. Watches that each live under 3 min, more than 5 min apart, never say a death.
 * EXIT CODES. 0 a cause (its line on stdout) · 1 an internal error · 3 the keep-alive · 4 a source that could not be read on two passes in a row (an ITEM of it - a letters folder, a link,
 * one agent's requests or turn - alone, said again only after 2 h; a whole source after "repeatMin"; the other sources going on, and every line then ends with [not read: <source> (<code>)]), or a setting gone bad during the watch ·
 * 5 the session above the watch is gone (nothing is marked as said) · 2 a bad call or a bad setting at the start, nothing done · 128+n a signal. The same line, as JSON, is appended to
 * .comm/watch/log.jsonl (500 lines kept) - also when a signal stopped it. ONE WATCH PER AGENT: .comm/watch/<agent>.json holds its pid, start time and its
 * SESSION's (session-registry.mjs judges them); a second is refused, the file of a watch whose session is dead is taken over. .comm/watch/<agent>.state.json keeps
 * what was said, the windows seen over, the letters' floors, what was seen unreadable, the last pass and the session that heard.
 *
 * WHY (exchange/watch/DESIGN.md). The script this replaces read each source through `2>/dev/null` (a failing source read as "nothing"), read an
 * agent's state from the TEXT of `comm who`, and had three settings copied by hand at every relaunch. Here a source is called once per pass, as a
 * function or as `comm who --json` (data, with `turns`), and a source that fails twice in a row is a CAUSE, never a silence (LESSONS form E).
 * It tells; it decides nothing in the leader's place.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, lstatSync, appendFileSync, renameSync, rmSync, rmdirSync, existsSync, realpathSync, openSync, readSync, closeSync, fstatSync } from "node:fs"
import { join, dirname, resolve, isAbsolute, basename } from "node:path"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { startTimeOf, bootId, processState } from "./session-registry.mjs"
import { thresholdsFor, usagePath, MAX_AGE_MS } from "./usage.mjs"
import { ASKED, teams } from "./comm.mjs"
import { availableMb, callerOf } from "./team.mjs"

const HERE = fileURLToPath(import.meta.url)
const COMM = join(dirname(HERE), "comm.mjs")
const KEYS = ["tasks", "stuckMin", "leave", "memoryMb", "unreadMin", "letters", "repeatMin", "keepAliveS", "note"]
const NUMS = ["stuckMin", "memoryMb", "unreadMin", "repeatMin", "keepAliveS"]
const DEFAULT_REPEAT_MIN = 30
const LOG_LINES = 500
const UNSEEN_MS = 3 * 60_000          // an agent seen unreadable / not running this long, with a request open, is a cause
const DAY_MS = 86_400_000
const RESET_MOVE_MS = 5 * 60_000      // a usage window is a new one only when its `resets_at` moved by more than this
const STALE_USAGE_MS = 2 * 3_600_000  // a reading this old while an agent works is a blind source
const NAMED_MAX = 10                  // a line names at most this many causes; only the named are marked as said, the rest is said by the next launch
const SLOW_MS = 2 * 3_600_000         // the slow pace: a dialog, an agent not running and a fault of one item are said again only this often
const GONE_MS = 10 * 60_000           // a record (not of the repeat pace) whose cause has not been true for this long (its source read well) is forgotten
const HEARD_MS = 12 * 3_600_000       // records this young, said to a session that is gone since, are said again
const PASS_GAP_MS = 5 * 60_000        // a state whose last pass is older than this forgets what it had seen unreadable / not running
const UNRECORDED_MS = 12 * 3_600_000  // an agent with no `start` row at all: its NOT RUNNING is said again after this long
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
	// a request is recorded only in a project with "teams" (comm.mjs `send`), and a faulty "teams" is no teams: stuckMin would be accepted and its requests never seen (as "reopen" needs "caps")
	if (own(w, "stuckMin") && !teams(cfg)) out.push(`"watch" "stuckMin" needs a valid "teams": an open request is recorded only in a project with teams, and a faulty "teams" is no teams, so a request could never be seen`)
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
const sourcesOn = (cfg, me) => [own(cfg.watch, "tasks") && me === cfg.leader && "tasks", own(cfg.watch, "letters") && me === cfg.leader && "letters", own(cfg.watch, "stuckMin") && "agents", own(cfg.watch, "unreadMin") && "mail", own(cfg.watch, "memoryMb") && "memory",
	own(cfg.watch, "keepAliveS") && "keep-alive", Object.keys(thresholdsFor(cfg.usage, me)).length && "usage"].filter(Boolean)
const WRITE_THIS = '{"watch": {"stuckMin": 20, "unreadMin": 10, "memoryMb": 2500, "keepAliveS": 3300}}   (a key you leave out is that source off; "stuckMin" needs "teams"; after "keepAliveS" seconds with nothing to say it ends too)'

// ── the sources, each a function that returns its causes or THROWS with a code ─────────────────────────────────────
// A cause: { kind, key, keys (when it stands for several things: said once ALL are), short, thing, since (ms or null: nothing says since when), pace ("repeat": again after repeatMin, the default; "slow": again after SLOW_MS; "never": while it stays true),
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
	// `turns` is turnOf's raw verdict, {pid, state, at, why?, waiting?, status?}: `state` busy | idle | null; a dialog is `waiting`; `status` the runtime's own word (shell, ...) only when it is not
	// busy or idle; `at` ms, when that status began, present for every record that is this process's. Read here as {pid, state, status, since, why}: `status` is the word whatever the state
	// (waiting, shell, an unknown one; null when the record is no good), `since` its time. The watch decides on `state`, `status` and `since` only; `why` is for the line, NO reader parses it.
	for (const s of Object.values(j.agents)) s.turns = s.turns.map((t) => { const x = isObj(t) ? t : {}, st = x.state === "busy" || x.state === "idle" ? x.state : null
		return { pid: x.pid, state: st, status: st || (x.waiting ? "waiting" : typeof x.status === "string" ? x.status : null), since: Number.isFinite(x.at) && x.at ? x.at : null, ...(st ? {} : { why: typeof x.why === "string" ? x.why : "its turn could not be read" }) } })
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
// A LETTER ALREADY ANSWERED (work's letter 259): a folder "in" or "out" has its other direction beside it, and a reply names what it answers in its header. The line is read as
// bin/boot.mjs's channel row reads it (front matter anchored at the first byte, `Answers:` lines), copied: the bus's files import nothing from boot. Bounded: the header's first bytes, of
// the replies newer than the letter only, and so many of them. A sibling that is not there or cannot be read answers nothing: the letter is said.
const HEADER_BYTES = 4096, REPLIES_READ = 200
function namedInHeader(path) {
	let fd = null
	try {
		fd = openSync(path, "r")
		const b = Buffer.alloc(HEADER_BYTES), fm = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/.exec(b.toString("utf8", 0, readSync(fd, b, 0, HEADER_BYTES, 0))), out = []
		if (fm) for (const m of fm[1].matchAll(/^(?:\*\*)?Answers:(?:\*\*)?[ \t]*(.+?)[ \t]*$/gm)) for (const n of m[1].split(/[,\s]+/)) if (n) out.push(n.replace(/^`|`$/g, ""))
		return out
	} catch { return [] } finally { if (fd !== null) closeSync(fd) }
}
/** The files of the other direction beside `dir`, oldest first: [{ path, at }]. */
function repliesTo(dir) {
	const here = basename(dir), other = here === "in" ? "out" : here === "out" ? "in" : null, out = []
	if (!other) return out
	const sib = join(dirname(dir), other)
	try { for (const n of readdirSync(sib)) if (!n.startsWith(".")) try { const s = statSync(join(sib, n)); if (s.isFile()) out.push({ path: join(sib, n), at: s.mtimeMs }) } catch {} } catch {}
	return out.sort((a, b) => a.at - b.at)
}
// each reply's header is read once a pass however many letters ask: an answered letter is never marked said, so every pass asks again
const answered = (replies, name, since) => replies.filter((r) => r.at > since).slice(0, REPLIES_READ).some((r) => (r.names ||= namedInHeader(r.path)).includes(name))
/** The letters (the leader's, "letters": folders): each file, not a dot file, older than `unreadMin`, said NEVER again (key: path + mtime). The first time a folder is seen, what is
 *  older than 24 h is taken as known (its floor is kept in the state); so is a letter already answered. Nothing on disk says a letter was READ: one read, not answered, can cost one wake. A fault is the ITEM's: a folder
 *  that cannot be read, a link that leads to nothing - the others are read. Only the files of a folder itself are read, not the folders in it. */
function letterCauses(root, w, st, now, item) {
	const out = []
	for (const f of w.letters) {
		const dir = folderOf(root, f)
		out.push(...item("letters", `letters ${f}`, () => {
			const ents = readdirSync(dir, { withFileTypes: true }), got = []   // a folder that is not there is UNREADABLE here, not empty
			if (!Number.isFinite(st.floors[dir]) || st.floors[dir] > now) st.floors[dir] = now - DAY_MS
			let replies = null   // read once a pass, and only when a letter not yet said asks
			for (const e of ents) {
				if (e.name.startsWith(".")) continue
				const p = join(dir, e.name)
				const l = item("letters", `letter ${p}`, () => {
					let s
					try { s = statSync(p) } catch (err) { if (err.code === "ENOENT") { if (e.isSymbolicLink()) throw coded("ELINK", `${p} is a link that leads to nothing`); return [] } throw err }
					if (!s.isFile() || s.mtimeMs < st.floors[dir] || now - s.mtimeMs < w.unreadMin * 60_000) return []
					const key = `letter|${p}|${Math.floor(s.mtimeMs)}`
					if (!st.said[key] && answered((replies ||= repliesTo(dir)), e.name, s.mtimeMs)) return []
					return [{ kind: "LETTER", pace: "never", key, short: safe(e.name), thing: `letter ${safe(e.name)} unread ${minutes(now - s.mtimeMs)} min: ${safe(f)}/${safe(e.name)}`, since: s.mtimeMs }]
				}, [])
				got.push(...l)
			}
			return got
		}, []))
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
		if (t.getTime() <= now) due.push({ at: t.getTime(), stamp: f[0], task: f[1], source: f[2], n })
	})
	due.sort((a, b) => a.at - b.at)
	const out = due.map((d) => ({ kind: "TASK", key: `task|${d.stamp}|${d.task}`, short: flat(d.task, 40), thing: `${flat(d.task, 200)} (${flat(d.source, 100) || "no source"}), line ${d.n} of ${w.tasks}`, since: d.at }))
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
/** What one agent's turns say: busy | dialog | unreadable | off (no session) | quiet (idle, or `shell`: nothing to say), from `turns` as DATA (`status`, `since`), never from `why`. */
function classify(s) {
	if (!s || !s.pids.length) return { cls: "off" }
	const T = s.turns
	if (T.some((t) => t.state === "busy")) return { cls: "busy" }
	const odd = T.find((t) => t.state === null && t.status !== "waiting" && t.status !== "shell")
	if (!T.length || odd) return { cls: "unreadable", why: (odd || {}).why || "its runtime says nothing of its turn" }
	const waiting = T.filter((t) => t.status === "waiting")
	if (waiting.length) { const times = waiting.map((t) => t.since).filter(Number.isFinite); return { cls: "dialog", since: times.length ? Math.min(...times) : null } }
	return { cls: "quiet" }
}
/** When `a` last STARTED a session: the `at` of the last `start` row of .comm/handoff/<a>.log (ledger.mjs's, written by the SessionStart hook; it is still there after the death, where the session
 *  registry's entry and the runtime's record are removed). Its last 16 KB only; a row dated later than `now` (a clock set back) is skipped. null: no such row, or a log that cannot be read. */
function lastStart(root, a, now) {
	let fd = null
	try {
		fd = openSync(join(root, ".comm", "handoff", `${a}.log`), "r")
		const size = fstatSync(fd).size, b = Buffer.alloc(Math.min(size, 16_384))
		for (const line of b.toString("utf8", 0, readSync(fd, b, 0, b.length, size - b.length)).split("\n").reverse()) {
			try { const r = JSON.parse(line), at = Date.parse(r.at); if (r.event === "start" && Number.isFinite(at) && at <= now) return at } catch {}   // an empty line, the cut first one
		}
	} catch {} finally { if (fd !== null) closeSync(fd) }
	return null
}
/** The agents of the project, as the one watch of `me` sees them: stopped on a dialog; unreadable or not running for UNSEEN_MS with a request open. An idle agent, or one in `shell`, is
 *  not judged. `st.unseen` is when each was first seen so (kept in the state). A fault is the AGENT's (its `.comm/asked/<agent>`). `still` is given the keys of what is true but not a cause yet. */
function agentCauses(root, cfg, w, who, me, st, now, item, still) {
	const out = [], next = {}, tm = teams(cfg) || {}, isLeader = me === cfg.leader, today = ymd(new Date(now)), stuckMs = w.stuckMin * 60_000
	const memo = {}, cls = (a) => (memo[a] ||= classify(who.agents[a]))
	const kept = (a) => (isLeader ? requestsOn(root, cfg, a) : requestsOn(root, cfg, a).filter((r) => r.asker === me))   // a watch that is not the leader's keeps the requests ITS agent opened
	// `born`: a start after the first sighting means it ran in between: the count begins again
	const seen = (a, what, born = null) => { const u = st.unseen[a], since = u && u.what === what && u.since <= now && !(born > u.since) ? u.since : now; next[a] = { what, since }; return since }
	for (const a of Object.keys(who.agents)) {
		if (a === me || (own(w.leave, a) && today < w.leave[a])) continue
		out.push(...item("who", `asked ${a}`, () => {
			const c = cls(a)
			if (c.cls !== "off") for (const k of Object.keys(st.said)) if (k.startsWith(`norun|${a}|`)) delete st.said[k]   // seen running: what was said of its death is over, a second death is said again
			const rq = kept(a), askers = [...new Set(rq.map((r) => r.asker))].sort().map(safe).join(", "), oldest = rq.length ? Math.min(...rq.map((r) => r.at)) : null
			if (c.cls === "off") {
				if (!rq.length) return []
				// ONCE PER REQUEST AND PER DEATH (work's watch said it twice for one request, 2 h apart): one key per open request, and the records go when it is seen running.
				const born = lastStart(root, a, now), keys = rq.map((r) => `norun|${a}|${r.at}`)
				// A DEATH NO WATCH SAW ALIVE IS A NEW ONE: what was said before its last start is over. With no start row at all, what was said is over after UNRECORDED_MS.
				for (const k of Object.keys(st.said)) if (k.startsWith(`norun|${a}|`) && (born === null ? now - st.said[k].at >= UNRECORDED_MS : born > st.said[k].at)) delete st.said[k]
				// still true, however short this watch: `tidy` must not count the time when no watch ran as "gone"
				for (const k of keys) still.add(k)
				const since = seen(a, "norun", born)
				if (now - since < UNSEEN_MS) return []
				return [{ kind: "NOT RUNNING", pace: "never", key: `norun|${a}|${oldest}`, keys, short: safe(a), thing: `'${safe(a)}' has been seen not running since ${hm(since)}, and a request from ${askers} has been open since ${hm(oldest)}`, since: null }]
			}
			if (c.cls === "unreadable") {
				if (!rq.length) return []
				const since = seen(a, "turn")
				return now - since >= UNSEEN_MS ? [{ kind: "UNREADABLE", exit: 4, fault: true, pace: "slow", source: `turn of '${safe(a)}'`, code: "ETURN", key: `fault|turn:${a}|ETURN`, short: `turn of ${safe(a)}`,
					thing: `turn of '${safe(a)}': it could not be read for ${minutes(now - since)} min, with a request open from ${askers} (${flat(c.why, 160)})`, since }] : []
			}
			if (c.cls === "dialog") {
				if (!rq.length && !(isLeader || (tm[me] || []).includes(a))) return []
				const since = c.since ?? seen(a, "dialog")
				return now - since >= stuckMs ? [{ kind: "DIALOG", pace: "slow", key: `dialog|${a}|${since}`, short: safe(a), thing: `'${safe(a)}' has waited on a dialog for ${minutes(now - since)} min: a person must answer it${rq.length ? `, a request from ${askers} is open` : ""}`, since }] : []
			}
			return []
		}, []))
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
	const fresh = age <= MAX_AGE_MS   // a reading older than 30 min is no cause (nothing may be spending), and every line says so; a reset is judged by the clock, FIRST
	if (!fresh) ctx.usageOldMin = minutes(age)
	for (const [key, wk] of WINDOWS) {
		const x = r[wk], seen = isObj(st.over[key]) && Number.isFinite(st.over[key].resets_at) ? st.over[key] : null
		if (seen && (now >= seen.resets_at * 1000 || (x && Number.isFinite(x.resets_at) && Math.abs(x.resets_at - seen.resets_at) * 1000 > RESET_MOVE_MS)))
			out.push({ kind: "USAGE RESET", pace: "never", key: `usage-reset|${key}|${seen.resets_at}`, short: key, thing: `the ${key} window reset (it was at ${Math.round(seen.pct)} %, threshold ${seen.T} %)`, since: seen.resets_at * 1000,
				apply: (s) => { delete s.over[key] } })
		else if (fresh && Number.isFinite(Ts[key]) && x && Number.isFinite(x.pct) && x.pct >= Ts[key] && !(x.resets_at && x.resets_at * 1000 <= now)) {
			const rs = seen && Number.isFinite(x.resets_at) ? seen.resets_at : (x.resets_at ?? null)   // the same window: a `resets_at` that wobbles by seconds keeps the key it had
			out.push({ kind: "USAGE", pace: "never", key: `usage|${key}|${rs}|${Ts[key]}`, short: key, thing: `the ${key} is at ${Math.round(x.pct)} % and the threshold is ${Ts[key]} %${x.resets_at ? `, it resets at ${hm(x.resets_at * 1000)}` : ""}`, since: r.at,
				apply: (s) => { if (Number.isFinite(rs) && rs) s.over[key] = { resets_at: rs, pct: x.pct, T: Ts[key] } } })
		}
	}
	// then a reading too old while an agent works is a blind source: a fault beside what the clock said (`.fail`, counted over two passes like any other)
	if (!fresh && age > STALE_USAGE_MS) { const busy = busyNow(); if (busy.length) out.fail = coded("ESTALE", `the usage reading is ${minutes(age)} min old while ${busy.map((a) => `'${a}'`).join(", ")} works: a source that no longer feeds`) }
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
		if (other && other.pid !== process.pid && watchAlive(other)) return { held: other }
		const tmp = `${p}.tmp-${process.pid}`
		writeFileSync(tmp, JSON.stringify(mine) + "\n")
		renameSync(tmp, p)
		return { ok: true, path: p }
	} catch (e) { return { error: e } } finally { try { rmdirSync(mutex) } catch {} }
}
/** THE RULE "is a watch alive", once: the record's own process is the same one (pid, start, boot), it is not a zombie, and the SESSION it names (when it names one) is not gone.
 *  `takeLock` asks it, and so does `readWatch` (what boot says): there is no second copy of it. */
export function watchAlive(rec) {
	return !!rec && processState(rec) === "alive" && !isZombie(rec.pid) && !(isObj(rec.session) && (processState(rec.session) === "gone" || isZombie(rec.session.pid)))
}
/** A process killed a moment ago stays in /proc, a zombie, until its parent reaps it: it is gone. */
const isZombie = (pid) => { try { const t = readFileSync(`/proc/${pid}/stat`, "utf8"); return /^[ZX]/.test(t.slice(t.lastIndexOf(")") + 2)) } catch { return true } }
/** Its own file only: a watch taken over (its session was gone) must not remove the one that took it. */
const releaseLock = (root, agent) => { const p = join(watchDir(root), `${named(agent)}.json`); try { if (JSON.parse(readFileSync(p, "utf8")).pid === process.pid) rmSync(p) } catch {} }
// ── what boot says about the watch (bin/boot.mjs prints it; the rules stay here) ─────────────────────────────────────
/** The lock file of `agent`, read as DATA for boot: { state: "live", rec } | { state: "none" } (no file, or a record whose process or session is gone) | { state: "unreadable", code }.
 *  A lock that cannot be read is NEVER "none" (LESSONS form E): an unreadable path, a link to nothing, a file that is not a file, text that is not JSON, a record that cannot be judged. */
export function readWatch(root, agent) {
	let p
	try { p = join(watchDir(root), `${named(agent)}.json`) } catch (e) { return { state: "unreadable", code: e.code || "EARG" } }
	let st
	try { st = statSync(p) } catch (e) {
		if (e.code !== "ENOENT") return { state: "unreadable", code: e.code || "?" }
		return deadLink(p) ? { state: "unreadable", code: "ELINK" } : { state: "none" }
	}
	if (!st.isFile()) return { state: "unreadable", code: "ENOTREG" }   // a FIFO would be waited on
	let rec
	try { rec = JSON.parse(readFileSync(p, "utf8")) } catch (e) { return e.code === "ENOENT" ? { state: "none" } : { state: "unreadable", code: e.code || "EJSON" } }   // gone between the stat and the read: none
	if (!isObj(rec) || processState(rec) === "unknown") return { state: "unreadable", code: "ESHAPE" }
	return watchAlive(rec) ? { state: "live", rec } : { state: "none" }
}
/** Everything boot says of a project: null when its config has no "watch" (not a word). Otherwise { agent (the leader: the watch is its), faults (what the watch would refuse, one sentence each; first a config with no
 *  "agents", or a leader the watch cannot take, in `named`'s own words, or one who is not on the roster; last a "watch" with no source on, by `sourcesOn`, the start's own function), lock (`readWatch`; null when there is no usable leader: no file called `undefined.json` is read) }, and, only when `withTasks` and no watch is alive, `tasks`:
 *  what `tasksCauses` itself answers (the function the watch calls: due tasks AND bad rows; never a second reading of the file) or { code } when it cannot. A tasks path that is not a file is never read (a FIFO would be waited on). */
export function watchLook(root, cfg, withTasks = false) {
	if (!isObj(cfg) || !own(cfg, "watch")) return null
	const out = { agent: cfg.leader, faults: faults(cfg), lock: null }
	if (!isObj(cfg.agents)) { out.faults.unshift('the config has no "agents"'); return out }   // `readCfg` refuses it too
	try { named(cfg.leader) } catch (e) { out.faults.unshift(`"leader": ${e.message}`); return out }
	if (!own(cfg.agents, cfg.leader)) { out.faults.unshift(`"leader": '${cfg.leader}' is not on the roster (${Object.keys(cfg.agents).join(", ")})`); return out }   // its lock is not the one a watch started here would take
	out.lock = readWatch(root, cfg.leader)
	if (!out.faults.length && !sourcesOn(cfg, cfg.leader).length) out.faults.push('every source is off, so it would never end: add "tasks", "unreadMin", "stuckMin", "memoryMb" or "keepAliveS"')   // the start refuses it: `sourcesOn` is its own function
	if (withTasks && out.lock.state === "none" && !out.faults.length && own(cfg.watch, "tasks")) {
		try {
			const tp = resolve(root, cfg.watch.tasks)
			if (!statSync(tp).isFile()) throw coded("ENOTREG", `${cfg.watch.tasks} is not a file`)
			out.tasks = tasksCauses(root, cfg.watch, Date.now())
		} catch (e) { out.tasks = { code: e.code || "?" } }
	}
	return out
}

/** What was said: `said[key] = {at, pace, goneSince?}` (an old state file kept a number: {at: n, pace: "repeat"}, or {at, once}), the windows seen over, the letters' floors, what was seen
 *  unreadable, the time of the last pass (`pass`) and the session that heard the last wake (`heard`). */
const PACES = ["repeat", "slow", "never"]
const readState = (root, agent) => {
	const blank = { said: {}, over: {}, floors: {}, unseen: {}, pass: null, heard: null }
	try {
		const s = JSON.parse(readFileSync(join(watchDir(root), `${named(agent)}.state.json`), "utf8")), said = {}, floors = {}, unseen = {}
		if (isObj(s.said)) for (const [k, v] of Object.entries(s.said)) {
			if (typeof v === "number" && Number.isFinite(v)) said[k] = { at: v, pace: "repeat" }
			else if (isObj(v) && Number.isFinite(v.at)) said[k] = { at: v.at, pace: PACES.includes(v.pace) ? v.pace : v.once === true ? "never" : "repeat", ...(Number.isFinite(v.goneSince) ? { goneSince: v.goneSince } : {}) }
		}
		if (isObj(s.floors)) for (const [k, v] of Object.entries(s.floors)) if (Number.isFinite(v)) floors[k] = v
		if (isObj(s.unseen)) for (const [k, v] of Object.entries(s.unseen)) if (isObj(v) && typeof v.what === "string" && Number.isFinite(v.since)) unseen[k] = { what: v.what, since: v.since }
		const h = s.heard
		return { said, over: isObj(s.over) ? s.over : {}, floors, unseen, pass: Number.isFinite(s.pass) ? s.pass : null, heard: isObj(h) && Number.isFinite(h.pid) && Number.isFinite(h.start) && typeof h.boot === "string" ? { pid: h.pid, start: h.start, boot: h.boot, ...(typeof h.id === "string" ? { id: h.id } : {}) } : null }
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
/** The source a state key belongs to (a record is forgotten only when ITS source was read well). A fault's name says it: a source, `turn:<agent>`, `asked <agent>`, `letters ...`/`letter ...`. */
const SOURCE_OF = { letter: "letters", dialog: "who", norun: "who", usage: "usage", "usage-reset": "usage" }   // the records the 10 min rule can touch: not the repeat pace (mail, a task, memory)
const sourceOfKey = (k) => { const [h, n = ""] = String(k).split("|"); return h === "fault" ? (/^(turn:|asked )/.test(n) ? "who" : /^letters? /.test(n) ? "letters" : n) : SOURCE_OF[h] || null }
const paceMs = (pace, repeatMs) => (pace === "slow" ? SLOW_MS : pace === "never" ? Infinity : repeatMs)
/** Said already? Within its pace: `repeat` after repeatMin, `slow` after SLOW_MS, `never` while the record stands. A record in the FUTURE (a clock put back) is no record. */
const keysOf = (x) => x.keys || [x.key]
const isSaid = (x, st, now, repeatMs) => keysOf(x).every((k) => { const e = st.said[k]; return !!e && e.at <= now && now - e.at < paceMs(x.pace, repeatMs) })
/** At EVERY pass: a record is dropped when it is in the future, or older than its pace; one (not of the repeat pace) whose source was read well and whose cause is not true gets `goneSince`,
 *  and is dropped GONE_MS later; the cause there again before that, `goneSince` goes. What stopped being true is forgotten, so its next time is said. */
function tidy(st, now, repeatMs, live, read) {
	for (const [k, e] of Object.entries(st.said)) {
		if (!(e.at <= now) || now - e.at >= paceMs(e.pace, repeatMs)) delete st.said[k]
		else if (e.pace === "repeat") continue   // it ends by itself at repeatMin: the 10 min rule does not touch it
		else if (live.has(k)) delete e.goneSince
		else if (read.has(sourceOfKey(k))) { if (!Number.isFinite(e.goneSince)) e.goneSince = now; else if (now - e.goneSince >= GONE_MS) delete st.said[k] }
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

	// WHO IT IS comes from the session above it (team.mjs's callerOf: a session a session started is refused), never from an argument.
	if (!callerOf(null).session) die("it runs as a command of a session (a `claude` above this process), and none is: no one to wake - nothing was done")
	let who0
	try { who0 = readWho(root) } catch (e) { die(`who is asking could not be read: ${e.message} - nothing was done`) }
	const caller = callerOf(who0), spid = caller.pid
	const me = caller.agent
	if (!me) die(`this session (pid ${spid}) is no agent of this project: its folder is not on the roster, it declares itself off the bus, or it runs in bare mode - nothing was done`)
	if (caller.nested) die(`this session (pid ${spid}) was started by another session (pid ${caller.nested}), and a sub-session acts for nobody: its watch would wake the wrong one. Run it from the session above - nothing was done`)
	if (!sourcesOn(cfg, me).length) die(`every source is off for '${me}' (no stuckMin, unreadMin, memoryMb, keepAliveS, nor a "usage" threshold; "tasks" and "letters" are the leader's): the watch would never end - nothing was done`)
	const session = { pid: spid, start: startTimeOf(spid), boot: bootId() }
	// alive = the same process (pid, start, boot) AND not a zombie: a session killed a moment ago is still in /proc until its parent reaps it
	const sessionAlive = () => processState(session) === "alive" && !isZombie(session.pid)

	let lock; try { lock = takeLock(root, me, session) } catch (e) { lock = { error: e } }
	if (lock.held) die(`'${me}' already has a watch: pid ${lock.held.pid} (since ${lock.held.at}) - ${isObj(lock.held.session) && lock.held.session.pid === spid ? "it is this session's own: its exit will wake you - " : ""}one per agent, nothing was done`)
	if (!lock.ok) die(`its lock .comm/watch/${me}.json could not be taken (${lock.error.code || lock.error.message}) - nothing was done`, 4)

	const t0 = Date.now(), st = readState(root, me), fails = {}
	// a source whose failure was said within repeatMin and is still held in the state has been failing for sure: this launch counts that pass as the first of the two
	{ const ms = (own(cfg.watch, "repeatMin") ? cfg.watch.repeatMin : DEFAULT_REPEAT_MIN) * 60_000
		for (const [k, e] of Object.entries(st.said)) { const m = /^fault\|([^|]+)\|/.exec(k); if (m && e.at <= t0 && t0 - e.at < ms) fails[m[1]] = 1 } }
	const onDisk = JSON.stringify({ ...st, pass: 0 }), passOnDisk = st.pass
	// what was seen unreadable or not running by an EARLIER watch, a while ago, is not a first sighting for this one
	if (!(Number.isFinite(st.pass) && st.pass <= t0 && t0 - st.pass <= PASS_GAP_MS)) st.unseen = {}
	// WHO WOULD HEAR A WAKE NOW, at the start and at EVERY pass (a /clear happens under a running watch, and that watch's wake is what the fresh context reads). What was said to a session that is GONE
	// since (the last wake went to it) is said again: EVERY record of the last 12 hours, whatever its pace, is dropped. The same session, or one alive: nothing. The SAME process under another session
	// id (the runtime's record of it: a /clear changes it, measured, session-registry.mjs `witnessStart`) has not been told who is not running: those records only, the others stay (a relay says
	// nothing else again). An id that cannot be read (absent, torn, another process's) drops nothing and never erases the one this process was heard under.
	const hear = (now) => {
		let id = null
		try { const r = JSON.parse(readFileSync(join(process.env.CLAUDE_CONFIG_DIR || join(process.env.HOME, ".claude"), "sessions", `${spid}.json`), "utf8")); if (String(r.procStart) === String(session.start) && typeof r.sessionId === "string") id = r.sessionId } catch {}
		const h = st.heard, same = !!h && h.pid === session.pid && h.start === session.start
		const heardGone = !!h && (processState(h) === "gone" || isZombie(h.pid))
		const cleared = same && !!h.id && !!id && h.id !== id
		for (const [k, e] of Object.entries(st.said)) if (now - e.at < HEARD_MS && (heardGone || (cleared && k.startsWith("norun|")))) delete st.said[k]
		const context = id || (same ? h.id : null)
		st.heard = context ? { ...session, id: context } : session
	}
	hear(t0)
	const stateBody = () => JSON.stringify({ ...st, pass: 0 })
	let lastSaved = onDisk, passSaved = Number.isFinite(passOnDisk) ? passOnDisk : 0, ended = false, warned = false
	/** Written only when it changed (the time of the last pass at most once a minute). */
	const save = () => {
		try { const b = stateBody(); if (b !== lastSaved || Date.now() - passSaved >= 60_000) { writeState(root, me, st); lastSaved = b; passSaved = Date.now() } return true }
		catch (e) { if (!warned) { warned = true; process.stderr.write(`watch: its state could not be written (${e.code || e.message}); this is said once\n`) } return false }
	}
	/** One wake: the first cause in full, then (+N more: <kind> <name>, ...), then the note, then the tails. At most NAMED_MAX are named, and ONLY those are `named` (they are what is marked as said);
	 *  the rest says ", N more at the next start". If the line cannot be built, a plain one names the first alone. */
	const build = (code, list, { tails = [], extra = {} } = {}) => {
		const first = list[0] || { kind: "WAKE", thing: "", since: null }
		try {
			const w = (() => { try { return readCfg().watch } catch { return cfg.watch } })(), note = isObj(w) && typeof w.note === "string" ? flat(w.note, 300) : ""
			const now = Date.now(), d = new Date(now), nm = list.slice(0, NAMED_MAX), later = list.length - nm.length
			const items = [...nm.slice(1).map((r) => `${r.kind} ${flat(r.short ?? r.key ?? "", 50)}`), ...(later ? [`${later} more at the next start`] : [])]
			const more = items.length ? ` (${nm.length > 1 ? `+${nm.length - 1} more: ` : ""}${items.join(", ")})` : ""
			const line = `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${first.kind} - ${flat(first.thing, 400)}${Number.isFinite(first.since) ? ` - since ${hm(first.since)}` : ""}${more}${note ? ` - ${note}` : ""}${tails.map((t) => ` ${t}`).join("")}`
			const rec = { at: d.toISOString(), agent: me, pid: process.pid, exit: code ?? (nm.some((x) => x.exit === 4) ? 4 : 0), cause: first.kind, thing: flat(first.thing, 400), since: Number.isFinite(first.since) ? new Date(first.since).toISOString() : null, ...(note ? { note } : {}),
				...(first.fault ? { source: first.source, error: first.code } : {}), causes: nm.map((x) => ({ kind: x.kind, key: x.key ?? null, thing: flat(x.thing, 400), since: Number.isFinite(x.since) ? new Date(x.since).toISOString() : null })), ...(later ? { later } : {}), ...(tails.length ? { tails } : {}), ...extra }
			return { line, rec, code: rec.exit, named: nm }
		} catch (e) {
			const d = new Date(), c = code ?? (first.exit === 4 ? 4 : 0)
			return { line: `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${flat(first.kind, 40)} - ${flat(first.thing, 400)} (the line could not be built: ${flat(e && e.message || e, 100)}; the others are said at the next start)`,
				rec: { at: d.toISOString(), agent: me, pid: process.pid, exit: c, cause: flat(first.kind, 40), thing: flat(first.thing, 400), fallback: true, causes: [{ kind: flat(first.kind, 40), key: first.key ?? null }], later: Math.max(0, list.length - 1) }, code: c, named: list.slice(0, 1) }
		}
	}
	const emit = (b) => {
		if (ended) return
		ended = true
		console.log(b.line)
		try { appendLog(root, b.rec) } catch (e) { process.stderr.write(`watch: its log could not be written (${e.code || e.message}): ${JSON.stringify(b.rec)}\n`) }
		releaseLock(root, me)
		process.exit(b.code)
	}
	const finish = (code, list, opts) => { if (!ended) emit(build(code, list, opts)) }
	const gone = () => finish(5, [{ kind: "SESSION GONE", thing: `the session above this watch (pid ${session.pid}) is gone: nobody is left to wake, and nothing was marked as said`, since: null }])
	for (const [sig, n] of [["SIGTERM", 15], ["SIGINT", 2], ["SIGHUP", 1]]) process.on(sig, () => finish(128 + n, [{ kind: "STOPPED", thing: `a signal, ${sig}`, since: t0 }], { extra: { signal: sig } }))

	let c = cfg
	const pass = () => {
		const now = Date.now()
		if (!sessionAlive()) return gone()   // FIRST, before any source: a watch whose session is gone wakes nobody
		hear(now)   // before the causes are judged: what a /clear dropped is said by this same pass
		const causes = [], read = new Set(), partial = new Set(), still = new Set(), ctx = { usageOldMin: null }
		const fault = (name, e, isItem = false) => { const code = e.code || (e instanceof SyntaxError ? "EPARSE" : flat(e.message, 40)); return { kind: "UNREADABLE", exit: 4, fault: true, ...(isItem ? { pace: "slow" } : {}), source: name, code, key: `fault|${String(name).replace(/\|/g, "_")}|${code}`, short: name,
			thing: `${name}: could not be read on two passes in a row (${code}) ${flat(e.message, 160)}`, since: null } }
		const count = (name, e, source) => { fails[name] = (fails[name] || 0) + 1; partial.add(source); if (fails[name] >= 2) causes.push(fault(name, e, name !== source)) }
		// a source, or an ITEM of one (a letters folder, a link, one agent's requests): a fault is the item's, the others go on. `.fail` on a result: it was read AND failed.
		const src = (name, fn) => {
			let r = [], err = null
			try { r = fn() } catch (e) { err = e }
			if (!err && r.fail) err = r.fail
			if (err) count(name, err, name); else { fails[name] = 0; read.add(name) }
			causes.push(...r)
		}
		const item = (source, name, fn, dflt) => {
			name = String(name).replace(/\|/g, "_")
			try { const r = fn(); fails[name] = 0; return r } catch (e) { count(name, e, source); return dflt }
		}
		// the settings, again at every pass: a file that cannot be read is a source like the others (the last good one is used meanwhile); one gone bad ends the watch
		let nc = null
		try { nc = readCfg(); fails.config = 0; read.add("config") } catch (e) { fails.config = (fails.config || 0) + 1; if (fails.config >= 2) causes.push(fault("config", e)) }
		if (nc) {
			const bad = faults(nc)
			if (bad.length) return finish(4, [{ kind: "BAD SETTING", thing: bad.join("; "), since: null }], { extra: { source: "config", error: "setting" } })
			if (!sourcesOn(nc, me).length) return finish(4, [{ kind: "BAD SETTING", thing: "every source is off now: the watch would never end", since: null }], { extra: { source: "config", error: "setting" } })
			c = nc
		}
		const w = c.watch, leader = me === c.leader
		let whoNow = null
		const getWho = () => (whoNow ||= readWho(root))
		// (a) mail, letters (b) tasks (c) the agents (d) usage (e) memory - the order of the line when several are true. Tasks and letters are the LEADER's.
		if (own(w, "unreadMin")) { src("inbox", () => mailCauses(root, me, w, now)); if (leader && own(w, "letters")) src("letters", () => letterCauses(root, w, st, now, item)) }
		if (leader && own(w, "tasks")) src("tasks", () => tasksCauses(root, w, now))
		if (own(w, "stuckMin")) src("who", () => agentCauses(root, c, w, getWho(), me, st, now, item, still))
		if (Object.keys(thresholdsFor(c.usage, me)).length) {
			src("usage", () => usageCauses(c, me, st, now, ctx, () => { try { return Object.entries(getWho().agents).filter(([, s]) => s.turns.some((t) => t.state === "busy")).map(([a]) => a) } catch { return [] } }))
			if (ctx.usageOldMin !== null) read.delete("usage")   // an old reading judges no threshold: its records are kept
		}
		if (own(w, "memoryMb")) src("memory", () => memoryCauses(w, now))
		for (const p of partial) read.delete(p)   // a source with an item that failed was not read well: what it said is kept
		const repeatMs = (own(w, "repeatMin") ? w.repeatMin : DEFAULT_REPEAT_MIN) * 60_000
		const ordered = [...causes.filter((x) => x.fault), ...causes.filter((x) => !x.fault)], live = new Set([...ordered.flatMap(keysOf), ...still])
		const fresh = ordered.filter((x) => !isSaid(x, st, now, repeatMs)), held = ordered.filter((x) => x.fault && !fresh.includes(x))
		const tails = [...(held.length ? [`[not read: ${held.map((h) => `${h.source} (${h.code})`).join(", ")}]`] : []), ...(ctx.usageOldMin !== null ? [`[usage reading ${ctx.usageOldMin} min old]`] : [])]
		st.pass = now
		if (fresh.length) {
			if (!sessionAlive()) return gone()   // looked at again just before anything is marked as said
			let b = build(null, fresh, { tails })
			for (const x of b.named) { if (x.apply) x.apply(st); for (const k of keysOf(x)) st.said[k] = { at: now, pace: x.pace || "repeat" } }   // ONLY what the line names is marked
			tidy(st, now, repeatMs, live, read)
			if (!save()) b = build(null, fresh, { tails: [...tails, "[its state could not be written: this will be said again]"] })
			return emit(b)
		}
		tidy(st, now, repeatMs, live, read)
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
