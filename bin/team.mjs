#!/usr/bin/env node
/**
 * Claude Toolbox TEAM — what "teams" in .comm/config.json means: for one agent, for who may act on whom, and on one page.
 *
 *   node .comm/bin/team.mjs                      what is yours: who you lead, who you work for, who you write to with no pair
 *   node .comm/bin/team.mjs --agent-root <dir>   the same for the agent whose stub is there (what the start message prints)
 *   node .comm/bin/team.mjs --board              by chief: each member's state, its open requests, its `done` and `blocked` since your last look; pointers only
 *   node .comm/bin/team.mjs --withdraw <agent>   the request YOU opened on <agent> (a first turn, a nudge) is withdrawn: yours only, your session decides who you are; recorded in .comm/withdrawn.jsonl
 *
 *   .comm/config.json  "teams": {"<chief>": ["<expert>", ...]}   a chief and its experts, the chiefs, the experts of one team write with no pair
 *   .comm/config.json  "caps": {"working": 5, "availableMb": 2500, "windows": 12}   launch.mjs refuses past any of them, and the refusal gives the numbers
 *
 * A start line is nothing when the agent is in no team and leads none, or the project declares none: it writes nothing and rings nobody.
 * Only --board and --withdraw write: the board its reader's last look (.comm/board/<reader>), --withdraw the caller's request, gone, and its record.
 * Out of comm.mjs because the bus is capped at one Read call (A22) and only a start message, launch.mjs, close.mjs and the board need these. FINDINGS.md#teams, #teams-b
 */
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, readdirSync, unlinkSync, statSync, lstatSync, openSync, writeSync, closeSync, fstatSync, realpathSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { join, dirname, resolve, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { teams, headsOf, teamFaults, leads, askersOf, askerOf, ASKED } from "./comm.mjs"
import { turnOf } from "./who.mjs"
import { sessionPid, processState, startTimeOf, bootId } from "./session-registry.mjs"

const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k)
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
export { leads, teams, askersOf, teamFaults, headsOf }

// THE TIER's two rules, here because launch.mjs cannot be imported (it runs) and a "reopen" entry is judged against the same ones. A57.
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"]   // `claude --help`, 2026-09-13
export const MODEL_RE = /^(opus|sonnet|haiku|fable|claude-[a-z0-9][a-z0-9.-]*)(\[1m\])?$/

/** The sentences for agent `a`: empty when none applies. */
export function roleOf(cfg, a) {
	const t = teams(cfg)
	if (!t) return ""
	if (a === cfg.leader) return `This project has teams: ${Object.keys(t).map((h) => `${h} (${t[h].join(", ")})`).join("; ")}. A chief writes to its experts and to the other chiefs without you: carry an order to its chief, and read their reports.`
	const hs = headsOf(cfg, a), lead = own(t, a), bits = []
	if (lead) bits.push(`You LEAD a team: ${t[a].join(", ")}. Write to them, and to the other chiefs (${Object.keys(t).filter((h) => h !== a).join(", ") || "none"}), with no pair; you may open a pair for one of your experts, launch your experts and close their windows (close.mjs --agent <x>).`)
	if (hs.length) bits.push(`You work for ${hs.map((h) => `'${h}'`).join(" and ")}: write directly to them and to your team (${[...new Set(hs.flatMap((h) => t[h]))].filter((x) => x !== a).join(", ") || "nobody else"}).`)
	// Work's review of its skills, letter 51: `@asker` follows requests, and a chief that gave work some other way has none open, so an expert of several chiefs names the one it answers. And it does not reach another chief at all.
	if (lead) bits.push("To another chief, name it: `send <chief>`.")
	if (hs.length > 1) bits.push("You have several chiefs: name the one whose task you answer, `send <chief> --kind done`. A question is `--kind blocked`: a `done` closes the request.")
	else if (lead || hs.length) bits.push("Report with `send @asker --kind done`: it reaches the one who waits on your work, else your chief, else the leader; if several wait it says so, and you name one. A question is `--kind blocked`: a `done` closes the request.")
	return bits.join(" ")
}

// ── WHO IS ASKING: one answer for launch.mjs, close.mjs --agent and the board ──────────────────────────────────
// The session's own process, never this shell: a Bash that moved keeps its session, and `who` already names every session
// by what /proc says of IT (its folder, its CLAUDE_COMM_AGENT), one implementation of "which process is which agent".
// A session a session started is told apart by a `claude` ABOVE it: env and folder are inherited, so nothing else separates
// them (review #8 C4), and a hand-started leader is not its window's process, so close.mjs's strict test cannot be asked of it.
// A guard against mistakes, as launch.mjs's "launch" entry is: an agent can edit config.json. FINDINGS.md#teams-b
const ppidOf = (pid) => {
	try { const st = readFileSync(`/proc/${pid}/stat`, "utf8"); return Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[1]) || 0 } catch { return 0 }
}
const sessionAbove = (pid) => { const p = ppidOf(pid); return p > 1 ? sessionPid(p) : 0 }
const COMM = join(dirname(fileURLToPath(import.meta.url)), "comm.mjs")
/** `comm who --json`, or null: not knowing is not "nobody is running". */
export function liveState(root) {
	const r = spawnSync(process.execPath, [COMM, "who", "--json"], { cwd: root, encoding: "utf8", timeout: 5000 })
	try { return r.status === 0 ? JSON.parse(r.stdout) : null } catch { return null }
}
/** { session: false } in a plain shell; else its pid, the agent it is (or null), and the session above it (or 0). */
export function callerOf(state) {
	const pid = sessionPid()
	if (!pid) return { session: false }
	if (!state) return { session: true, pid, unknown: "`comm who` did not answer" }
	const agent = Object.keys(state.agents).find((a) => state.agents[a].pids.includes(pid)) || null
	return { session: true, pid, agent, nested: sessionAbove(pid) }
}
/** May this caller launch or close `agent`? The leader, or a chief of it. { ok, by } or { ok: false, why }, and `why` says what to do. */
export function judge(cfg, c, agent) {
	if (c.unknown) return { ok: false, why: `who is asking could not be read: ${c.unknown}. Not knowing is not permission.` }
	if (c.nested) return { ok: false, why: `this session (pid ${c.pid}) was started by another session (pid ${c.nested}), and a sub-session acts for nobody. Run it from the session above.` }
	if (!c.agent) return { ok: false, why: `this session (pid ${c.pid}) is no agent of this project: its folder is not on the roster, it declares itself off the bus, or it runs '--bare' (no hook, so no mail). Run it from the leader or a chief.` }
	if (c.agent === cfg.leader || leads(cfg, c.agent, agent)) return { ok: true, by: c.agent }
	return { ok: false, why: `'${c.agent}' is neither the leader nor a chief of '${agent}': only ${[cfg.leader, ...headsOf(cfg, agent)].map((a) => `'${a}'`).join(" or ")} may. Ask them: node ${relative(process.cwd(), COMM)} send @asker --kind blocked --ref <a file saying why>` }
}
/** A launch with a first turn is a request, as a nudge is: the agent's `done` to this caller closes it (comm.mjs, `send`). */
export function openRequest(root, cfg, agent, asker) {
	if (!teams(cfg) || !(asker === cfg.leader || leads(cfg, asker, agent))) return false
	try { mkdirSync(ASKED(root, agent), { recursive: true }); writeFileSync(join(ASKED(root, agent), asker), new Date().toISOString()); return true } catch { return false }
}

// ── A REQUEST WITHDRAWN BY WHO OPENED IT (work's letter 78) ────────────────────────────────────────────────────────
/** The command to type, ABSOLUTE: close.mjs prints it for ANOTHER session, in another folder - a path relative to the closer's cwd
 *  resolved outside the project from the asker's (the review of 11-21). The root is found from the cwd, so it works from any folder of it. */
export const withdrawCmd = (agent) => `node ${JSON.stringify(fileURLToPath(import.meta.url))} --withdraw ${agent}`
/**
 * `--withdraw <agent>`: the CALLER's own request on `agent` goes, and nothing else - no argument names an asker. The caller is
 * its session, as for launch and close: a shell moved into the leader's folder withdraws as itself. Recorded in
 * `.comm/withdrawn.jsonl`, never log.jsonl, whose every reader takes a line for a delivered message. FINDINGS.md#withdraw
 * { ok, code, line }: 0 withdrawn; 2 refused, nothing touched; 4 withdrawn and NOT recorded.
 */
export function withdraw(root, cfg, c, agent, { now = Date.now() } = {}) {
	const no = (why) => ({ ok: false, code: 2, line: `team: nothing withdrawn - ${why}` })
	if (!own(cfg.agents, agent)) return no(`'${agent}' is not on this project's roster: ${Object.keys(cfg.agents || {}).join(", ")}`)
	const f = join(ASKED(root, agent), String(c.agent))
	if (!c.session) return no(`this is no session, and a request is withdrawn by the session that opened it. A person removes one by hand: ${join(ASKED(root, agent), "<asker>")}`)
	if (c.unknown) return no(`who is asking could not be read: ${c.unknown}. Not knowing is not permission.`)
	if (c.nested) return no(`this session (pid ${c.pid}) was started by another session (pid ${c.nested}), and a sub-session acts for nobody. Run it from the session above.`)
	if (!c.agent) return no(`this session (pid ${c.pid}) is no agent of this project, so it opened no request here.`)
	let since
	try { since = readFileSync(f, "utf8").trim() } catch (e) {
		// A FAILED READ IS NOT "NONE OPEN" (form E): only ENOENT is absence
		if (e.code !== "ENOENT") return no(`'${c.agent}''s request on '${agent}' could not be read (${e.code}): ${f}`)
		// a link to nothing reads ENOENT, and readdir still lists it: absent here and open in askersOf, close.mjs refusing over it
		try { lstatSync(f); return no(`'${c.agent}''s request on '${agent}' is a link to nothing: ${f}. The bus writes no links; remove it by hand`) } catch {}
		const open = askersOf(root, cfg, agent).sort()
		return no(`'${c.agent}' has no request open on '${agent}'${open.length ? `. Open: ${open.map((a) => `'${a}'`).join(", ")} - each is withdrawn by its own asker, or closed by the agent's \`done\` to it` : ": none is"}`)
	}
	try { unlinkSync(f) } catch (e) {
		return no(e.code === "ENOENT" ? `'${c.agent}''s request on '${agent}' was closed meanwhile (its \`done\`?)` : `${f} could not be removed (${e.code})`)
	}
	// THE EFFECT, NOT THE CALL. There again: a nudge of yours opened it anew in between (it stays, and is yours to withdraw)
	if (existsSync(f)) return { ok: false, code: 2, line: `team: removed, then there again - a new request of yours opened meanwhile? It stays, and nothing is recorded: ${f}` }
	let recorded = true
	try { appendFileSync(join(root, ".comm", "withdrawn.jsonl"), JSON.stringify({ at: new Date(now).toISOString(), by: c.agent, agent, since: since || null, session: c.pid }) + "\n") } catch { recorded = false }
	const to = askerOf(root, cfg, agent)
	return { ok: true, code: recorded ? 0 : 4, line: `✓ '${c.agent}' withdrew its request on '${agent}'${since ? ` (open since ${when(since)})` : ""}. Its \`send @asker\` now: ` +
		(to ? `it reaches '${to}'` : `several still wait (${askersOf(root, cfg, agent).sort().join(", ")}): it will be asked to name one`) + ".\n" +
		`  '${agent}' is not told: if it is still working on it for you, say so (comm send ${agent} --ref <file>).\n` +
		(recorded ? "  Recorded: .comm/withdrawn.jsonl" : "  ⚠ NOT recorded: .comm/withdrawn.jsonl could not be written") }
}

// ── WHAT A SESSION IS DOING ────────────────────────────────────────────────────────────────────────────────────
const envOf = (pid) => { try { return readFileSync(`/proc/${pid}/environ`, "utf8").split("\0") } catch { return [] } }
export const turnNow = (pid) => turnOf(pid, envOf(pid))

// ── THE CAPS: refused with the numbers, in the file that opens windows ────────────────────────────────────────
const CAP_KEYS = ["working", "availableMb", "windows"]
export function capFaults(cfg) {
	const c = cfg && cfg.caps
	if (c === undefined) return []
	if (!c || typeof c !== "object" || Array.isArray(c)) return ['"caps" is not an object']
	const out = Object.keys(c).filter((k) => !CAP_KEYS.includes(k)).map((k) => `"caps" has ${JSON.stringify(k)}: only ${CAP_KEYS.join(", ")} are read, and a misspelt one would launch without it`)
	for (const k of CAP_KEYS) if (own(c, k) && !(Number.isFinite(c[k]) && c[k] > 0)) out.push(`"caps" "${k}" must be a number above 0, it is ${JSON.stringify(c[k])}`)
	return out
}
/** MemAvailable, the machine's: every window of every project is already in it. Null when it cannot be read. */
export function availableMb() {
	try { const m = readFileSync("/proc/meminfo", "utf8").match(/^MemAvailable:\s+(\d+) kB/m); return m ? Math.floor(Number(m[1]) / 1024) : null } catch { return null }
}
/**
 * { over: [what is past its cap], line: the numbers } for one more session in this project. `working`: the runtime says busy
 * (a session with only sub-agents at work says it too: they are work), or it has no record yet, which is a session starting
 * and about to work. `windows`: every live session on the roster, the leader's included, none that a session started.
 */
export function capsCheck(cfg, state) {
	const c = cfg.caps || {}, over = [], line = []
	const live = Object.entries(state.agents).flatMap(([a, s]) => s.pids.map((pid) => ({ a, pid }))).filter((s) => !sessionAbove(s.pid))
	if (own(c, "working")) {
		const w = live.filter((s) => { const t = turnNow(s.pid); return t.state === "busy" || /keeps no record/.test(t.why || "") })
		line.push(`working ${w.length}/${c.working}`)
		if (w.length >= c.working) over.push(`${w.length} sessions are working (${w.map((s) => s.a).join(", ")}) and the cap is ${c.working}`)
	}
	if (own(c, "windows")) {
		line.push(`windows ${live.length}/${c.windows}`)
		if (live.length >= c.windows) over.push(`${live.length} windows are live in this project (${live.map((s) => s.a).join(", ")}) and the cap is ${c.windows}`)
	}
	if (own(c, "availableMb")) {
		const mb = availableMb()
		line.push(`available ${mb === null ? "?" : mb} MB (floor ${c.availableMb})`)
		if (mb === null) over.push(`/proc/meminfo could not be read, and the floor is ${c.availableMb} MB: not knowing is not room`)
		else if (mb < c.availableMb) over.push(`${mb} MB are available on this machine and the floor is ${c.availableMb} MB`)
	}
	return { over, line: line.join(", ") }
}

// ── ONE LAUNCH AT A TIME: caps read and window opened under one lock, or a burst of reopenings all read the same room ──
// the component that is NOT a folder, walking up: `x/sub` with `x` a file names `x`, not the `sub` that does not exist (round 6 F12, A5)
const notAFolder = (d) => { for (let x = d; ; x = dirname(x)) { let s = null; try { s = statSync(x) } catch {} if (s) return `not a folder: ${s.isDirectory() ? d : x}`; if (dirname(x) === x) return `not a folder: ${d}` } }
/**
 * 🔴 OPEN, THEN FILL: null when `p` was created and filled, else the error. A failed OPEN made nothing, so it removes nothing: EMFILE, ENFILE and
 * ENOMEM come before the path is looked at, and what is there is ANOTHER process's lock (round 6 F2, measured: round 5's one exclusive write
 * removed "what it made" on any error, and unlinked a live holder's lock - a second taker then held it too; EMFILE). Only a fill that fails after
 * OUR open removes the file, and only while the path is still that file (its inode, read with the file still open: a stall of over 5 s lets a
 * stale read replace it) - a failed close too (round 7 F2: it unlinked whatever was there).
 * A FILL THAT SUCCEEDED IS NO LOCK EITHER once the path is another file (round 7 F1, measured: a taker stalled 6.5 s between its open and its
 * fill, its empty file was read stale at 5 s and replaced, its fill then succeeded, and both held): EEXIST, and it removes nothing, the path
 * being another's. Left: the microseconds between a stealer's re-read and its unlink.
 */
function createFilled(p, data) {
	let fd
	try { fd = openSync(p, "wx") } catch (e) { return e }
	let err = null, id = null
	try { const a = fstatSync(fd); id = `${a.dev}:${a.ino}`; const b = Buffer.from(String(data)); for (let o = 0; o < b.length; ) o += writeSync(fd, b, o) } catch (e) { err = e }
	const ours = () => { try { const s = statSync(p); return id === `${s.dev}:${s.ino}` } catch { return false } }
	if (!err && !ours()) { err = new Error(`EEXIST: ${p} became another's while this one filled it`); err.code = "EEXIST" }
	else if (err && ours()) try { unlinkSync(p) } catch {}
	try { closeSync(fd) } catch (e) { if (!err) { err = e; if (ours()) try { unlinkSync(p) } catch {} } }
	return err
}
/**
 * What taking the lock at `path` would meet, with nothing taken: a one-byte probe where the take would write, removed at once. Null when it can be
 * written. A dry run's (round 5 F2: it said "would open it now" where the run itself said EACCES - it never takes the lock, so it could not see).
 * WHAT THE TAKE WOULD MEET, state by state (round 6 F6, measured: four states read otherwise): a directory at the lock's path is EISDIR to the
 * take; a folder that is a link to nothing, ENOENT to its mkdir; a missing folder, and its missing parents, the take makes - so the probe goes in
 * the first that exists. A probe's name is its own (pid and a random part): a pid recycled after a dry run killed between its two calls found the
 * one left, and read EEXIST.
 */
export function lockFault(path) {
	try { if (lstatSync(path).isDirectory()) return "EISDIR" } catch {}
	let d = dirname(path)
	for (;;) {
		let s = null
		try { s = statSync(d) } catch (e) { if (e.code === "ENOTDIR") return notAFolder(d); if (e.code !== "ENOENT") return e.code || e.message }
		if (s) { if (!s.isDirectory()) return notAFolder(d); break }
		try { lstatSync(d); return "ENOENT" } catch {}
		if (dirname(d) === d) return "ENOENT"
		d = dirname(d)
	}
	const probe = join(d, `.lockprobe-${process.pid}-${Math.random().toString(36).slice(2, 10)}`)
	const e = createFilled(probe, "x")
	if (!e) try { unlinkSync(probe) } catch {}
	return !e ? null : e.code === "ENOTDIR" ? notAFolder(d) : e.code || e.message
}
/**
 * The holder a take at `path` would wait on, nothing written: a dry run's (round 9 F3, measured: its folder unwritable and a LIVE holder there, the
 * dry run promised a timer where the run said "under way"). Null when nothing is there, or what is there is stale as `takeLock` reads it.
 */
export function heldBy(path) {
	try { lstatSync(path) } catch { return null }
	let h = null
	try { h = JSON.parse(readFileSync(path, "utf8")) } catch {}
	if (h) return processState(h) === "gone" ? null : h
	try { return Date.now() - lstatSync(path).mtimeMs > 5000 ? null : {} } catch { return null }
}
/**
 * Taken, or { ok: false, holder }, or { ok: false, why } when its folder cannot take it. A holder whose process is gone is no holder; a parent
 * holding it lends it to its child (reopen -> launch).
 * 🔴 TAKING OVER A DEAD HOLDER IS ITS OWN LOCK. Each taker read "stale" and unlinked what was there, so one removed the lock another had just
 * won: a reviewer's six takers after a kill held it two at once, 9 rounds of 25. Now one taker at a time re-reads under `<path>.steal`; nothing can
 * replace a stale file meanwhile (creation needs it gone, and its holder is dead). And a release removes only its own.
 */
export function takeLock(path, { waitMs = 30_000 } = {}) {
	// `take`: THIS CALL's nonce (round 10's reviewer, F4 and F8): what names it at the path was written by this call, and by nothing else
	const me = { pid: process.pid, start: startTimeOf(process.pid), boot: bootId(), take: Math.random().toString(36).slice(2, 12) }
	const read = () => { try { return JSON.parse(readFileSync(path, "utf8")) } catch { return null } }
	// the file's OWN age, a link's too: a link to nothing made stat throw, and was held for ever - at tell.lock, every alarm silenced (round 7 F9)
	const isStale = (h) => { if (h) return processState(h) === "gone"; try { return Date.now() - lstatSync(path).mtimeMs > 5000 } catch { return false } }
	// 🔴 A FOLDER THAT CANNOT TAKE IT is no holder, WHATEVER IS LEFT IN IT (round 5 F2, measured): only the first creation said why; behind a
	// leftover (a dead holder's lock, the empty file a failed write leaves) the same EACCES, EROFS or ENOSPC came from the steal, was swallowed, and
	// read as "held" - 28 s, then "under way", of a holder that was dead. Every write this makes is `createFilled`'s: a file it could not fill it
	// removes itself, and a failed open removes nothing (round 6 F2).
	const cannot = (e) => ({ ok: false, why: e.code === "EEXIST" || e.code === "ENOTDIR" ? notAFolder(dirname(path)) : e.code || e.message })
	let holder = null
	const held = () => {
		const release = () => { const h = read(); if (h && h.pid === me.pid && h.start === me.start) try { unlinkSync(path) } catch {} }
		process.on("exit", release)
		return { ok: true, release }
	}
	for (const t0 = Date.now(); ; nap(50)) {
		// its own step: `.comm/reopen` a FILE makes mkdir throw EEXIST, which the write's catch below read as "held" (round 5 F2's p9)
		try { mkdirSync(dirname(path), { recursive: true }) } catch (e) { return cannot(e) }
		const made = createFilled(path, JSON.stringify(me))
		if (!made) return held()
		if (made.code !== "EEXIST") return cannot(made)
		holder = read()
		// A HOLDER THAT IS THIS CALL is held (round 8 F7, measured: a `stat` failing on the file it had just filled read as another's EEXIST,
		// and it waited its whole waitMs on itself, then left the lock with its pid): its pid, start, boot AND nonce, in any iteration - a read that
		// failed in the iteration that filled finds it at the next (round 10 F8: its one-iteration `filled` waited out its waitMs on itself). A lock
		// left by an EARLIER take of this process - a release that could not unlink - has another nonce: a live holder, as before F7 (round 9 F1,
		// measured: read as held, tell()'s loop told the owner 1 592 times in 8 s of a read-only folder). And a file naming this pid that this call
		// did not write - a dead process's, its pid reused, landed between the fill and its look - is no self (round 10 F4: by pid, two held).
		if (holder && me.start != null && holder.pid === me.pid && holder.start === me.start && holder.boot === me.boot && holder.take === me.take) return held()
		if (holder && holder.pid === process.ppid) return { ok: true, lent: true, release: () => {} }
		// a holder killed: gone by (pid, start, boot). A file with no JSON is a writer between its two calls, or one that died there: old, it is gone too.
		if (isStale(holder)) {
			const steal = `${path}.steal`
			const se = createFilled(steal, String(process.pid)), mine = !se
			if (se && se.code !== "EEXIST") return cannot(se)
			// another taker's, or one that died there: old, it goes - and a folder that cannot let it go cannot take the lock either
			if (se) try { if (Date.now() - lstatSync(steal).mtimeMs > 5000) unlinkSync(steal) } catch (e2) { if (e2.code !== "ENOENT") return cannot(e2) }
			if (mine) {
				let stolen = false, err = null
				try { if (isStale(read())) { unlinkSync(path); stolen = true } } catch (e) { if (e.code !== "ENOENT") err = e }
				try { unlinkSync(steal) } catch {}
				if (err) return cannot(err)
				if (stolen) continue
			}
		}
		// past the takeover too: a folder that cannot take the steal file (read-only, full) spun here for ever, and launch.mjs hung instead of refusing
		if (Date.now() - t0 >= waitMs) return { ok: false, holder }
	}
}

// ── "reopen" ───────────────────────────────────────────────────────────────────────────────────────────────────
const REOPEN_TIMES = ["startMs", "settleMs", "retryMs", "tellMs", "lockMs"]
/** A typo in the timing changes a delay, not who opens: its default holds, so it is said and refuses nobody. */
function timingFaults(cfg) {
	const tm = cfg && cfg.reopenTiming
	if (tm === undefined) return []
	if (!tm || typeof tm !== "object" || Array.isArray(tm)) return ['"reopenTiming" is not an object']
	return Object.entries(tm).filter(([k, v]) => !REOPEN_TIMES.includes(k) || !(Number.isFinite(v) && v >= 0)).map(([k]) => `"reopenTiming" "${k}": only ${REOPEN_TIMES.join(", ")} are read, each a number of ms`)
}
/** Why this declaration cannot open `agent`, or nothing. A misspelt one found at night is a Monday lost, so it is also said at every start. */
export function reopenFaults(cfg, only = null) {
	const r = cfg && cfg.reopen
	if (r === undefined) return []
	if (!r || typeof r !== "object" || Array.isArray(r)) return ['"reopen" is not an object']
	const out = []
	// 🔴 NO BOUND, NO REOPENING: 8 closed chiefs with mail in one hook opened 8 windows (a reviewer's fixture), the very night letter 49 promised against.
	// `working` alone does not bound it: a chief that has read its mail and gone idle does not count as working, and holds its memory all the same.
	const c = cfg.caps
	if (!c || typeof c !== "object" || !(own(c, "windows") || own(c, "availableMb"))) out.push(`"reopen" needs "caps" with "windows" or "availableMb": without a bound, one night's mail could fill the machine`)
	// `only`: a typo in one entry costs that agent, not the Monday of the others
	for (const [a, d] of Object.entries(r).filter(([k]) => only === null || k === only)) {
		const at = `"reopen" "${a}"`
		if (!own(cfg.agents, a)) { out.push(`${at}: not on the roster`); continue }
		if (!d || typeof d !== "object" || Array.isArray(d)) { out.push(`${at} is not {"model", "effort", "say"}`); continue }
		const extra = Object.keys(d).filter((k) => !["model", "effort", "say", "gatherMs", "now"].includes(k))
		if (extra.length) out.push(`${at} has ${extra.map((k) => JSON.stringify(k)).join(", ")}: only "model", "effort", "say", "gatherMs" and "now" are read`)
		if (typeof d.model !== "string" || !MODEL_RE.test(d.model)) out.push(`${at} "model" is not a model name: ${JSON.stringify(d.model)}`)
		if (!EFFORTS.includes(d.effort)) out.push(`${at} "effort" is not ${EFFORTS.join(" | ")}: ${JSON.stringify(d.effort)}`)
		if (typeof d.say !== "string" || !d.say.trim() || d.say.startsWith("-") || /[\0-\x1f]/.test(d.say)) out.push(`${at} "say" must be one line of text not beginning with "-" (claude would read it as a flag)`)
	}
	return out
}
/**
 * THE GATHER (work's 115, 11-29): `"gatherMs"` holds a reopening until the OLDEST mail that asks has that age, so what comes meanwhile falls in
 * the same opening (one costs ~44 k tokens at work, 6 sessions); a mail of a kind in `"now"` (default `["blocked"]`: a blocking that waits is never
 * wanted) opens at once and takes the rest with it. Like the timing, a typo changes a delay, not who opens: its default holds, it is said, and it
 * refuses nobody. UNDER A USAGE THRESHOLD a reopening needs a reading under 30 min old, and the expert whose `done` started the gather has often
 * stopped right after it: a 30-min gather is then refused at its end, at night, by its own design. So 20 min at most there, said (work, its 121).
 */
// AN HOUR AT MOST, a whole number of ms: a gather is a burst's, and a zero too many (12000000) held mail 3 h 20 in silence; 8.64e15 crashed the run
// after it had armed, 1e300 cost every reopening a refused systemd-run (both reviews). comm.mjs's send line copies these two tests (A22 has no room
// for a shared one, and the bus imports nothing of this file's): A132 runs both on the same configs.
const ASKING = ["nudge", "done", "blocked"], GATHER_MAX_UNDER_USAGE = 20 * 60_000, GATHER_MAX = 60 * 60_000
// usage.mjs's thresholdsFor, RE-DERIVED: imported, it broke launch.mjs in every bus copied file by file without usage.mjs (5 arms,
// A46 A50 A53 A57 A106: ERR_MODULE_NOT_FOUND, measured 11-29). A132 holds this to its cases: the project's, its own, another's, none.
const thresholded = (u, a) => !!u && typeof u === "object" && ["week", "session"].some((k) => Number.isFinite(((u.agents && typeof u.agents === "object" && u.agents[a]) || {})[k]) || Number.isFinite(u[k]))
export function gatherOf(cfg, agent) {
	const d = cfg && cfg.reopen && typeof cfg.reopen === "object" && own(cfg.reopen, agent) ? cfg.reopen[agent] : null
	const at = `"reopen" "${agent}"`, said = []
	let ms = 0, now = ["blocked"]
	if (d && typeof d === "object" && own(d, "gatherMs")) {
		if (Number.isInteger(d.gatherMs) && d.gatherMs >= 0 && d.gatherMs <= GATHER_MAX) ms = d.gatherMs
		else said.push(`${at} "gatherMs" must be a whole number of ms up to ${GATHER_MAX} (1 h), it is ${JSON.stringify(d.gatherMs)}: it opens at once`)
	}
	// a bad entry drops itself, not the good ones beside it: ["nudge", "fyi"] gathered the nudge while comm send said it opened at once (both reviews)
	if (d && typeof d === "object" && own(d, "now")) {
		const bad = Array.isArray(d.now) ? d.now.filter((k) => !ASKING.includes(k)) : null
		// ...and a list a typo EMPTIED is the default's, not none: ["Blocked"] gathered a blocked for the whole gather (round 2 F4). [] stays [].
		const good = bad ? d.now.filter((k) => ASKING.includes(k)) : null, emptied = !!bad && bad.length > 0 && !good.length
		if (bad && bad.length) said.push(`${at} "now" holds ${bad.map((k) => JSON.stringify(k)).join(", ")}, which ${bad.length > 1 ? "are" : "is"} not ${ASKING.map((k) => JSON.stringify(k)).join(", ")}: dropped, ${emptied ? 'and with none left ["blocked"] holds' : "the rest holds"}`)
		if (bad && !emptied) now = good
		if (!bad) said.push(`${at} "now" must be a list of ${ASKING.map((k) => JSON.stringify(k)).join(", ")}, it is ${JSON.stringify(d.now)}: ["blocked"] holds`)
	}
	const usage = thresholded(cfg.usage, agent)
	if (ms > GATHER_MAX_UNDER_USAGE && usage) {
		said.push(`${at} "gatherMs" is ${Math.round(ms / 60_000)} min and '${agent}' has a usage threshold: a reopening needs a reading under 30 min old, so it gathers ${GATHER_MAX_UNDER_USAGE / 60_000} min at most, and ends before the reading is that old`)
		ms = GATHER_MAX_UNDER_USAGE
	}
	return { ms, now, said, usage }
}
const gatherFaults = (cfg) => cfg && cfg.reopen && typeof cfg.reopen === "object" && !Array.isArray(cfg.reopen) ? Object.keys(cfg.reopen).flatMap((a) => gatherOf(cfg, a).said) : []
/** Every message waiting for `agent` that asks something, oldest first: an `fyi` asks nothing, and a boot is the price of a reopening. Null when the box cannot be read. */
export function asksFor(root, agent) {
	const dir = join(root, ".comm", "inbox", agent)
	let names
	try { names = readdirSync(dir) } catch (e) { return e.code === "ENOENT" ? [] : null }
	const out = []
	for (const f of names.filter((n) => n.endsWith(".json"))) {
		try { const m = JSON.parse(readFileSync(join(dir, f), "utf8")); if (m.kind !== "fyi" && m.ts) out.push(m) } catch {}
	}
	return out.sort((a, b) => (a.ts < b.ts ? -1 : 1))
}
/**
 * A threshold that refuses and cannot be read would open the window in silence, as a misspelt cap would. And one no session here feeds refuses for want of a reading: said, not discovered.
 * `only`: what stops THIS agent, as reopenFaults. A typo in another's entry costs that agent; a retired name on the list costs nobody, and is only said (review, 11-09).
 */
const USAGE_KEYS = ["week", "session", "agents", "statusLine", "refuse"], USAGE_WINDOWS = ["week", "session"]
export function usageFaults(cfg, only = null) {
	const u = cfg && cfg.usage
	if (u === undefined) return []
	if (!u || typeof u !== "object" || Array.isArray(u)) return ['"usage" is not an object']
	const out = Object.keys(u).filter((k) => !USAGE_KEYS.includes(k)).map((k) => `"usage" has ${JSON.stringify(k)}: only ${USAGE_KEYS.join(", ")} are read`)
	let any = false
	const windows = (where, o, mine = true) => { for (const k of USAGE_WINDOWS) if (own(o, k)) { if (Number.isFinite(o[k])) any = true; else if (mine) out.push(`${where} "${k}" must be a number, it is ${JSON.stringify(o[k])}`) } }
	windows('"usage"', u)
	if (own(u, "agents")) {
		if (!u.agents || typeof u.agents !== "object" || Array.isArray(u.agents)) out.push('"usage" "agents" is not an object')
		else for (const [a, o] of Object.entries(u.agents)) {
			const mine = only === null || a === only
			if (!own(cfg.agents, a)) { if (only === null) out.push(`"usage" "agents" names '${a}', who is not on this project's roster`) }
			else if (!o || typeof o !== "object" || Array.isArray(o)) { if (mine) out.push(`"usage" "agents" "${a}" is not an object`) }
			else {
				if (mine) out.push(...Object.keys(o).filter((k) => !USAGE_WINDOWS.includes(k)).map((k) => `"usage" "agents" "${a}" has ${JSON.stringify(k)}: only ${USAGE_WINDOWS.join(", ")} are read`))
				windows(`"usage" "agents" "${a}"`, o, mine)
			}
		}
	}
	if (own(u, "refuse") && typeof u.refuse !== "boolean") out.push(`"usage" "refuse" must be true or false, it is ${JSON.stringify(u.refuse)}`)
	if (u.refuse === true && !any) out.push('"usage" "refuse" with no threshold refuses nothing')
	if (any && u.statusLine !== true && (u.refuse === true || cfg.reopen)) out.push(`"usage" has thresholds that refuse and no "statusLine": true: no session here writes a reading, so they refuse for want of one`)
	return out
}
/** What is wrong with this project's "caps", "reopen" and "usage", for the start message, the installer and boot. */
export const configFaults = (cfg) => [...capFaults(cfg), ...reopenFaults(cfg), ...timingFaults(cfg), ...gatherFaults(cfg), ...usageFaults(cfg)]

// ── THE BOARD ──────────────────────────────────────────────────────────────────────────────────────────────────
const when = (iso) => { const d = new Date(iso); if (isNaN(d)) return String(iso); const p = (n) => String(n).padStart(2, "0"); return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` }
function stateWord(state, a) {
	const pids = (state && state.agents[a] && state.agents[a].pids) || []
	if (!state) return "state ?"
	if (!pids.length) return "not running"
	if (pids.length > 1) return `${pids.length} sessions`
	const t = turnNow(pids[0])
	return t.state === "busy" ? "working" : t.state === "idle" ? `IDLE${t.at ? ` ${Math.max(0, Math.round((Date.now() - t.at) / 60000))} min` : ""}`
		: t.waiting ? "WAITING on a dialog" : t.status ? `${t.status} (its runtime's word)` : "turn ?"
}
/** Every `done` and `blocked` newer than `since`, from the log (written at delivery) and the inboxes (not delivered yet). Form E: a failed read is said, never an empty board. */
function reports(root, since) {
	const out = [], faults = []
	try {
		for (const l of readFileSync(join(root, ".comm", "log.jsonl"), "utf8").split("\n")) { if (l) try { out.push(JSON.parse(l)) } catch {} }
	} catch (e) { if (e.code !== "ENOENT") faults.push(`.comm/log.jsonl could not be read (${e.code})`) }
	const ibx = join(root, ".comm", "inbox")
	try {
		for (const a of readdirSync(ibx)) for (const f of readdirSync(join(ibx, a)).filter((n) => n.endsWith(".json"))) {
			try { out.push(JSON.parse(readFileSync(join(ibx, a, f), "utf8"))) } catch {}
		}
	} catch (e) { if (e.code !== "ENOENT") faults.push(`.comm/inbox could not be read (${e.code})`) }
	const seen = new Set()
	return { faults, rows: out.filter((m) => (m.kind === "done" || m.kind === "blocked") && m.ts > since && !seen.has(m.id) && seen.add(m.id)).sort((a, b) => (a.ts < b.ts ? -1 : 1)) }
}
export function board(root, cfg, reader, { now = Date.now() } = {}) {
	const t = teams(cfg), mark = join(root, ".comm", "board", String(reader).replace(/[^\w.-]/g, "_"))
	let since = null
	try { since = readFileSync(mark, "utf8").trim() || null } catch {}
	const from = since || new Date(now - 24 * 3600_000).toISOString()
	const state = liveState(root), { rows, faults } = reports(root, from)
	const readAll = !faults.length
	const lines = [`board for '${reader}' - ${since ? `since your last look, ${when(since)}` : "your first look: the last 24 h"}`]
	if (!state) lines.push("⚠ `comm who` did not answer: the states below cannot be read")
	for (const f of faults) lines.push(`⚠ ${f}: reports may be missing below`)
	if (cfg.teams && !t) lines.push(`⚠ "teams" is IGNORED, so a star: ${teamFaults(cfg)[0]}`)
	const member = (a, indent) => {
		lines.push(`${indent}${a} · ${stateWord(state, a)}`)
		for (const asker of askersOf(root, cfg, a)) {
			let at = ""
			try { at = when(readFileSync(join(ASKED(root, a), asker), "utf8").trim()) } catch {}
			lines.push(`${indent}   asked by ${asker}${at ? ` since ${at}` : ""}`)
		}
		for (const m of rows.filter((r) => r.from === a)) lines.push(`${indent}   ${m.kind} ${when(m.ts)} → ${m.to}: ${m.refPath || m.ref}`)
	}
	const chiefs = t ? Object.keys(t) : []
	const mine = t && own(t, reader) ? [reader] : chiefs
	for (const h of mine) { member(h, ""); for (const a of t[h]) member(a, "  ") }
	if (!(t && own(t, reader))) {
		const placed = new Set([cfg.leader, ...chiefs, ...chiefs.flatMap((h) => t[h])])
		const rest = Object.keys(cfg.agents).filter((a) => !placed.has(a))
		if (rest.length) { if (t) lines.push("(no chief)"); for (const a of rest) member(a, t ? "  " : "") }
	}
	// A LOOK THAT COULD NOT READ EVERYTHING IS NO LOOK: moved anyway, a report in a log unreadable for one read showed in neither look (a reviewer's fixture)
	if (!readAll) { lines.push("⚠ your last look was not moved: the next look reads from the same point"); return lines.join("\n") }
	let wrote = true
	try { mkdirSync(dirname(mark), { recursive: true }); writeFileSync(mark, new Date(now).toISOString()) } catch { wrote = false }
	if (!wrote) lines.push(`⚠ your last look could not be written (${mark}): the next look shows these again`)
	return lines.join("\n")
}

// REALPATHS, not the lexical compare (FINDINGS.md#link-main): `argv[1]` through a symlink is not the URL Node realpathed, and the
// old guard then ran nothing and exited 0. A failed realpath falls back to the lexical compare, as before.
let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { isEntry = resolve(process.argv[1]) === fileURLToPath(import.meta.url) }
if (isEntry) {
	// HERE, not at the top: launch.mjs, close.mjs, reopen.mjs and the installer import this file, and `install.mjs --help` would print ours and leave
	if (process.argv.includes("--help")) {
		console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
			.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
		process.exit(0)
	}
	// An unknown flag REFUSES and does nothing (A162; work's letter 219: `--status --agent x` armed a relay), before any read of a session, a window or a file.
	const KNOWN = new Set(["--board"]), VALUED = new Set(["--agent-root","--withdraw"])
	// What the parse does not consume is refused too, whatever it looks like (A162; fix 1: S1, S3, S4). Nothing is done for: an unknown flag; a lookalike of "--"
	// (U+2010-2015, U+2212: an en dash, an em dash, a minus sign); a bare word past the tool's grammar (`words`); a flag of another mode of this call (`allowed`);
	// a valued flag with no value, or whose value is a flag (`eaten`). The value of a valued flag is never read as a flag.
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
	const refused = refusal("team", process.argv.slice(2), { known: KNOWN, valued: VALUED })
	if (refused) { process.stderr.write(refused); process.exit(2) }
	const i = process.argv.indexOf("--agent-root"), at = resolve(i > 0 && process.argv[i + 1] ? process.argv[i + 1] : process.cwd())
	// --withdraw is asked for by a caller who waits for its answer: no project, or a config unread, is said, never a silent exit 0 (form E)
	const W = process.argv.indexOf("--withdraw")
	const quiet = (why) => { if (W < 0) process.exit(0); console.error(`team: nothing withdrawn - ${why}`); process.exit(2) }
	let root = at
	while (!existsSync(join(root, ".comm", "config.json"))) { const up = dirname(root); if (up === root) quiet(`no .comm/config.json in ${at} or above it`); root = up }
	let cfg
	try { cfg = JSON.parse(readFileSync(join(root, ".comm", "config.json"), "utf8")) } catch (e) { quiet(`${join(root, ".comm", "config.json")} could not be read (${e.code || e.message})`) }
	if (W > 0) {
		if (!cfg || typeof cfg !== "object" || !cfg.agents || typeof cfg.agents !== "object") quiet(`${join(root, ".comm", "config.json")} has no "agents"`)
		const agent = process.argv[W + 1]
		if (!agent || agent.startsWith("--")) { console.error("usage: node .comm/bin/team.mjs --withdraw <agent>   the request you opened on <agent>, yours only"); process.exit(2) }
		const r = withdraw(root, cfg, callerOf(liveState(root)), agent)
		;(r.ok ? console.log : console.error)(r.line)
		process.exit(r.code)
	}
	// identity is the bus's to say (comm.mjs whoami), the one place it is resolved
	const whoami = () => { const w = spawnSync(process.execPath, [COMM, "whoami", "--agent-root", at], { cwd: at, encoding: "utf8", timeout: 5000 }); return w.status === 0 ? String(w.stdout).trim() : "" }
	if (process.argv.includes("--board")) {
		// the session's own name when there is one: this shell may have moved. No session is a person, whatever folder: at the root it would read as the leader, and take the leader's look
		const c = callerOf(liveState(root))
		console.log(board(root, cfg, !c.session ? "a person at a shell" : c.nested ? "a sub-session" : c.agent || "a session off the roster"))
		process.exit(0)
	}
	const f = teamFaults(cfg)
	if (f.length) console.log(`"teams" is IGNORED, so this project is a star: ${f.join("; ")}`)
	const line = roleOf(cfg, whoami())
	if (line) console.log(line)
	const bad = configFaults(cfg)
	if (bad.length) console.log(`⚠ .comm/config.json: ${bad.join("; ")}`)
}
