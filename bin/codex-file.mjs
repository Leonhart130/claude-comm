/**
 * The reader of a Codex session's file ("rollout"), read-only, Node's own modules only, nothing of ours imported.
 * Written from Codex's source 0.180.0, not from a real file. `file:line` below are under its `codex-rs/`.
 *
 *   fileOf(sessionId, home) -> { path, why }: the newest file of that session, why null; or path null and why
 *     "no file yet" | "folder not readable: <code>"
 *   readSession(path, {now, startedAt}) -> { turn, why, tokens, tokensWhy, window, usage, at, unknown }
 *     ms since 1970. startedAt: when the PROCESS started (never a hook's time); without it a start stays busy.
 *
 * turn    idle | busy | failed | unknown. A line or a file it cannot read is `unknown`, never idle.
 * why     failed: "usage limit" | "error" | "interrupted" | "budget limit". busy: null, "review starting". unknown:
 *         what stopped it. idle: null, "no turn yet", "turn older than the process", "replaced, nothing followed",
 *         "before this process: <a failed reason>".
 * tokens  context used, window: context size. Absent is null, never 0; tokensWhy says why tokens is null.
 * usage   null, or { limit (which bucket: look), primary, secondary, at }; a window: null or { percent, reset,
 *         minutes }, percent null once reset is past.
 * at      ms of the line that settled the turn, else null.
 * unknown kinds not recognised among the lines read; one after the last turn line makes `unknown`.
 *
 * A review announced with no end of its turn_id after it is starting, even before an older turn's end, for 60 s from
 * the newest of those ends, else from the announcement. Past that it settles nothing: a review can be dropped with no
 * end (core/src/tasks/mod.rs:318), so what stands above says the turn, which may be one still running.
 * The cost: a review whose session takes over 60 s to build reads as what stands above until its start is written. An
 * announcement without a turn_id (optional in the old event, protocol/src/protocol.rs:2331) does not hold against an older end.
 * Not built: an end matches by root alone, so a sub-agent's start under an aborted turn's root reads `failed:
 * interrupted` until that turn ends: whoever reads `failed` looks twice before it tells anyone.
 * A caller looks at fileOf's `why` before it calls readSession, which says "no file yet" for any null path.
 */
import { closeSync, fstatSync, openSync, readSync, readdirSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
// rollout/src/rollout_file_name.rs:62 - a reverted thread's file has `_<rollout id>` after the thread id.
const NAME = new RegExp(`^rollout-\\d{4}-\\d\\d-\\d\\dT\\d\\d-\\d\\d-\\d\\d-(${UUID})(?:_(${UUID}))?\\.jsonl(\\.zst)?$`)

export function fileOf(sessionId, home = process.env.CODEX_HOME || join(homedir(), ".codex")) {
	const found = []
	// sessions/YYYY/MM/DD (rollout/src/recorder.rs:1864). A linked folder is followed: Codex writes through it.
	const walk = (dir, depth) => {
		for (const e of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, e.name)
			if (depth < 3) {
				if (/^\d+$/.test(e.name) && (e.isDirectory() || (e.isSymbolicLink() && statSync(path).isDirectory()))) walk(path, depth + 1)
				continue
			}
			const m = NAME.exec(e.name)
			if (m && m[1] === sessionId) found.push({ id: m[2] || m[1], plain: !m[3], path })
		}
	}
	const none = (why) => ({ path: null, why })
	const root = join(home, "sessions")
	// A folder that cannot be listed could hold the newest: no path, and said.
	try {
		walk(root, 0)
		if (!found.length) return none("no file yet")
		// The rollout id is a UUIDv7 (protocol/src/thread_id.rs:30), so it sorts by creation; the name's LOCAL time goes
		// back an hour once a year. The plain file wins over its compressed sibling (rollout/src/compression.rs:1340).
		found.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : b.plain - a.plain))
		let best = found[0]
		let when = statSync(best.path).mtimeMs
		// A revert that fails can leave its new file, and the thread goes on in the old one (revert_thread.rs:135-148).
		for (const f of found) {
			if (!f.plain || f.id === found[0].id) continue
			const t = statSync(f.path).mtimeMs
			if (t > when) [best, when] = [f, t]
		}
		return { path: best.path, why: null }
	} catch (e) {
		// Codex makes `sessions` with its first file.
		return none(e.code === "ENOENT" && e.path === root ? "no file yet" : `folder not readable: ${e.code || e.message}`)
	}
}

// Every top-level kind (history/src/rollout_payload.rs:51); only `event_msg` says anything about the turn.
const KINDS = new Set(["session_meta", "dynamic_tools_updated", "response_item", "inter_agent_communication",
	"inter_agent_communication_metadata", "compacted", "turn_context", "token_usage_record", "world_state",
	"retained_context", "security_risk_score", "event_msg", "realtime_item"])
// Every event the writer keeps, in either history mode (rollout/src/policy.rs:142-187). The others are never written.
const EVENTS = new Set(["token_count", "thread_goal_updated", "thread_rolled_back", "turn_aborted", "task_started",
	"task_complete", "thread_settings_applied", "item_completed", "raw_response_completed", "mcp_tool_call_end",
	"user_message", "agent_message", "agent_reasoning", "agent_reasoning_raw_content", "entered_review_mode",
	"exited_review_mode", "patch_apply_end", "context_compacted", "web_search_end", "image_generation_end",
	"sub_agent_activity",
	// Codex's own reader accepts these two names (protocol/src/protocol.rs:1595, 1604).
	"turn_started", "turn_complete"])
// Response items the writer keeps (rollout/src/policy.rs:95-112); `compaction_summary` is the old name of one.
const ITEMS = new Set(["additional_tools", "message", "agent_message", "reasoning", "local_shell_call", "function_call",
	"tool_search_call", "function_call_output", "tool_search_output", "custom_tool_call", "custom_tool_call_output",
	"web_search_call", "image_generation_call", "configuration_update", "compaction", "compaction_summary",
	"context_compaction"])

// protocol/src/protocol.rs:2148
const USAGE_LIMITS = new Set(["usage_limit_exceeded", "api_key_spend_limit_exceeded", "project_spend_limit_exceeded",
	"organization_spend_limit_exceeded", "gateway_spend_limit_exceeded"])

// null when this error leaves the turn a success (protocol/src/protocol.rs:2160); absent or unknown info fails it (2418).
function failure(error) {
	const info = error.codex_error_info
	const name = typeof info === "string" ? info : info && typeof info === "object" ? Object.keys(info)[0] : null
	if (name === "thread_rollback_failed" || name === "active_turn_not_steerable") return null
	return USAGE_LIMITS.has(name) ? "usage limit" : "error"
}

// The verdict of a turn line.
function verdict(p, at, now, startedAt) {
	const old = startedAt != null && at < startedAt
	if (STARTS.has(p.type)) {
		// Only the live process writes the end of a turn: after a crash the start stays last.
		return old ? ["idle", "turn older than the process"] : ["busy", null]
	}
	let why
	if (p.type !== "turn_aborted") why = p.error ? failure(p.error) : null
	// The reasons of turn_aborted: protocol/src/protocol.rs:4844.
	else if (p.reason === "interrupted") why = (p.error && failure(p.error)) || "interrupted"
	else if (p.reason === "budget_limited") why = "budget limit"
	else if (p.reason === "review_ended") why = null
	else if (p.reason === "replaced") {
		// The next task writes its start at once (core/src/tasks/mod.rs:239); /compact can fail to build it and
		// return without a line (core/src/session/handlers.rs:415-425).
		if (old) return ["idle", "turn older than the process"]
		return now - at >= 60_000 ? ["idle", "replaced, nothing followed"] : ["unknown", "turn replaced, the next one not written yet"]
	} else return ["unknown", `turn_aborted for a reason not known: ${p.reason}`]
	if (!why) return ["idle", null]
	// A fork closes its copy of a running turn with a fresh line that keeps the old start, in whole seconds
	// (core/src/thread_rollout_truncation.rs:89-113).
	const before = old || (startedAt != null && Number.isFinite(p.started_at) && (p.started_at + 1) * 1000 <= startedAt)
	return before ? ["idle", `before this process: ${why}`] : ["failed", why]
}

// A finished turn gives up its slot before it writes its end, so another turn's start can come first
// (core/src/tasks/mod.rs:776, 1049). A review's start is its delegate's: another turn_id, the review's root
// (core/src/tasks/mod.rs:283, codex_delegate.rs:273). An end with no id (a fork of an old history) is believed.
const anonymous = (end) => end.turn_id == null && end.root_turn_id == null
const closes = (end, start) => anonymous(end) || (end.turn_id != null && end.turn_id === start.turn_id)
	|| (end.root_turn_id != null && end.root_turn_id === start.root_turn_id)

const STARTS = new Set(["task_started", "turn_started"])
const TURN = new Set([...STARTS, "task_complete", "turn_complete", "turn_aborted"])
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v)
const positive = (v) => (Number.isFinite(v) && v > 0 ? v : null)

function contextOf(info) {
	const window = positive(info.model_context_window)
	const total = info.total_token_usage
	// "Context window exceeded" writes a total equal to the window and a `last` that is only what was missing to reach
	// it, possibly 0, while the context is full (protocol/src/protocol.rs:2732). A recount after a compaction keeps that
	// total but sets `last_usage_includes_reasoning` (core/src/session/mod.rs:6718), which the filling leaves absent.
	const full = window !== null && total?.total_tokens === window && total.input_tokens === 0 && total.output_tokens === 0
		&& info.last_usage_includes_reasoning == null
	return { tokens: full ? window : positive(info.last_token_usage?.total_tokens), window }
}

function usageOf([snapshot, at], now) {
	const one = (w) => {
		if (!isObject(w)) return null
		const reset = Number.isFinite(w.resets_at) ? w.resets_at * 1000 : null
		const over = reset !== null && now >= reset
		return { percent: !over && Number.isFinite(w.used_percent) ? w.used_percent : null, reset, minutes: w.window_minutes ?? null }
	}
	return { limit: snapshot.limit_id ?? null, primary: one(snapshot.primary), secondary: one(snapshot.secondary), at }
}

// What the lines of one chunk say, read from the last one back. `torn`: the file ends in a cut line. `whole`: no start
// above an end will be looked for further, once `room` bytes of lines stand above the oldest one waiting; `short`: not.
// `more`: the chunk cannot tell.
function scan(lines, { now, startedAt, torn, mtime, start, whole, room }) {
	const out = { turn: null, why: null, at: null, tokens: null, window: null, usage: null, unknown: [], more: false, short: false }
	const ends = [] // ends waiting for the start above them, newest first
	out.counted = out.compacted = false // the newest figure was met, or a compaction that made the older ones stale
	let windowKnown = false
	let other = null // figures of another limit bucket than the main one
	let empty = null // the main bucket with no figure
	const open = () => out.turn === null && !ends.length
	const settle = ([turn, why], at) => Object.assign(out, { turn, why, at })
	const believe = () => settle(verdict(ends[0].p, ends[0].at, now, startedAt), ends[0].at)
	const roomAbove = (i) => {
		let n = 0
		for (let j = 0; j < i && n < room; j++) n += Buffer.byteLength(lines[j]) + 1
		return n >= room
	}
	const strange = (kind) => {
		if (!out.unknown.includes(kind)) out.unknown.push(kind)
		if (open()) Object.assign(out, { turn: "unknown", why: `a line it does not know: ${kind}` })
	}
	// Is the nearest readable line above `i` older than the process? null: none in this chunk. A piece torn by a dead
	// process stays in the file, and Codex adds a newline after it when it reopens (rollout/src/recorder.rs:2299).
	const olderAbove = (i) => {
		for (let j = i - 1; j >= 0; j--) {
			try { const at = Date.parse(JSON.parse(lines[j]).timestamp); if (!Number.isNaN(at)) return at < startedAt } catch {}
		}
		return null
	}
	if (torn) {
		const dead = startedAt != null && mtime < startedAt ? olderAbove(lines.length) : false
		if (dead === null && !start) out.more = true
		else if (!dead) Object.assign(out, { turn: "unknown", why: "last line cut" })
	}
	for (let i = lines.length - 1; i >= 0 && !out.more; i--) {
		if (out.turn !== null && windowKnown && out.usage !== null) break
		if (lines[i].trim() === "") continue
		let line
		try { line = JSON.parse(lines[i]) } catch {
			const dead = startedAt != null ? olderAbove(i) : false
			if (dead === null && !start) out.more = true
			else if (!dead) strange("not JSON")
			continue
		}
		const at = isObject(line) ? Date.parse(line.timestamp) : NaN
		if (Number.isNaN(at) || !isObject(line.payload)) { strange("not a rollout line"); continue }
		const p = line.payload
		if (!KINDS.has(line.type)) { strange(String(line.type)); continue }
		if (line.type === "compacted" && !out.counted) out.compacted = true
		if (line.type === "response_item" && !ITEMS.has(p.type)) strange(`response_item/${p.type}`)
		if (line.type !== "event_msg") continue
		if (!EVENTS.has(p.type)) { strange(`event_msg/${p.type}`); continue }
		// A review is announced, then its session is built before any start is written (core/src/session/review.rs:168,
		// tasks/worker.rs:49). One that cannot be built still writes an end (tasks/review.rs).
		if (out.turn === null && (p.type === "entered_review_mode" || (p.type === "item_completed" && p.item?.type === "EnteredReviewMode"))) {
			const stale = startedAt != null && at < startedAt
			// An older turn that is finishing can write its end AFTER the announcement (tasks/mod.rs:776). The review's
			// own end repeats the announcement's turn_id (core/src/session/mod.rs:3567, tasks/mod.rs:1033, 1322).
			// A turn that takes the slot meanwhile drops the review: no end, ever (tasks/mod.rs:318). So quiet settles nothing.
			const quiet = now - (ends[0]?.at ?? at) >= 60_000
			if (!ends.length) {
				if (stale) settle(["idle", "turn older than the process"], at)
				else if (!quiet) settle(["busy", "review starting"], at)
			} else if (!stale && !quiet && p.turn_id != null && !ends.some((e) => closes(e.p, { turn_id: p.turn_id }))) {
				settle(["busy", "review starting"], at)
			}
		}
		if (out.turn === null && TURN.has(p.type)) {
			if (STARTS.has(p.type)) {
				if (ends.some((e) => closes(e.p, p))) believe()
				else settle(verdict(p, at, now, startedAt), at)
			} else {
				ends.push({ p, at, i })
			}
		}
		if (p.type !== "token_count") continue
		// Both halves are nullable (protocol/src/protocol.rs:2761): each comes from the newest line that has it.
		if (isObject(p.info) && !windowKnown) {
			const c = contextOf(p.info)
			if (!out.compacted) { out.tokens = c.tokens; out.counted = true }
			out.window = c.window
			windowKnown = true
		}
		const limits = p.rate_limits
		if (isObject(limits) && out.usage === null) {
			const main = limits.limit_id == null || limits.limit_id === "codex"
			// An answer at a usage limit can carry no window at all (codex-api/src/rate_limits.rs:57-105).
			const figures = isObject(limits.primary) || isObject(limits.secondary)
			if (main && figures) out.usage = usageOf([limits, at], now)
			else if (main) empty ??= [limits, at]
			else if (figures) other ??= [limits, at]
		}
	}
	if (out.usage === null && (other || empty)) out.usage = usageOf(other || empty, now)
	if (out.turn === null && ends.length) {
		if (!whole) out.more = true
		else if (roomAbove(ends.at(-1).i)) believe()
		else out.short = true
	}
	return out
}

const nothing = (why, tokensWhy = "not read") => ({ turn: "unknown", why, tokens: null, tokensWhy, window: null, usage: null, at: null, unknown: [] })

// The reads are bounded: `tailBytes` first, eight times more while something is missing. No turn line: up to
// `maxBytes`. No start above an end: up to `startBytes`, then the end is believed if `aboveBytes` of lines stand above
// it (the start of a newer turn can stand just above the end of the one before); if not, one read more, past either
// bound, then it is believed: `figureBytes` (a line the chunk cuts can be far longer than `aboveBytes`), or `aboveBytes`
// more than the last read if that is larger. No token count: up to `figureBytes`.
export function readSession(path, { now = Date.now(), startedAt = null, tailBytes = 128 * 1024, startBytes = 1024 * 1024,
	aboveBytes = 256 * 1024, figureBytes = 8 * 1024 * 1024, maxBytes = 16 * 1024 * 1024 } = {}) {
	if (!path) return nothing("no file yet", "none written")
	// A compressed file is not being written (it is made plain again before an append); it is not read here.
	if (String(path).endsWith(".zst")) return nothing("compressed file")
	let fd = null
	try {
		// Before the open: opening a pipe to read would block.
		if (!statSync(path).isFile()) return nothing("unreadable: not a file")
		fd = openSync(path, "r")
		const { size, mtimeMs: mtime } = fstatSync(fd)
		if (size === 0) return nothing("empty file", "none written")
		let kept = null // the turn's verdict, once settled: a longer read for the figures does not change it
		let further = false // the one read more, for the room above an end, was made
		for (let want = Math.max(1, Math.min(tailBytes, maxBytes)); ; ) {
			// One byte more than asked: it tells whether the chunk begins on a line.
			const from = Math.max(0, size - want - 1)
			const buf = Buffer.alloc(size - from)
			let got = 0
			while (got < buf.length) {
				const n = readSync(fd, buf, got, buf.length - got, from + got)
				if (n === 0) return nothing("unreadable: shorter than it was")
				got += n
			}
			const torn = buf[buf.length - 1] !== 10
			// The first piece of a chunk that does not start the file is the end of a line: dropped.
			const first = from === 0 ? 0 : buf.indexOf(10) + 1 || buf.length
			const lines = buf.toString("utf8", first).split("\n")
			lines.pop() // empty after the last newline, or the cut line
			const last = from === 0 || want >= maxBytes
			const { more, short, counted, compacted, ...out } = scan(lines, { now, startedAt, torn, mtime, start: from === 0,
				whole: from === 0 || want >= Math.min(startBytes, maxBytes), room: from === 0 || further ? 0 : aboveBytes })
			if (kept) Object.assign(out, kept)
			const grow = (limit) => { want = Math.min(want * 8, limit, maxBytes) }
			if (out.turn === null) {
				if (short) { further = true; want = Math.max(want + aboveBytes, figureBytes); continue }
				if (!last) { grow(more && want < startBytes ? startBytes : maxBytes); continue }
				if (from !== 0 || more) Object.assign(out, { turn: "unknown", why: `no turn line in the last ${want} bytes` })
				else {
					// No turn line in the whole file: a session with no turn yet, or the new file of an edited prompt.
					let head = null
					try { head = JSON.parse(lines[0]).type } catch {}
					Object.assign(out, head === "session_meta" ? { turn: "idle", why: "no turn yet" } : { turn: "unknown", why: "no session_meta at the start" })
				}
			}
			// A review or two shell commands can push the last count far from the end of the file.
			if (!counted && !compacted && from !== 0 && want < Math.min(figureBytes, maxBytes)) {
				kept = { turn: out.turn, why: out.why, at: out.at }
				grow(figureBytes)
				continue
			}
			const tokensWhy = out.tokens !== null ? null : compacted ? "compacted, not counted yet"
				: counted || from === 0 ? "none written" : `not in the last ${want} bytes`
			return { ...out, tokensWhy }
		}
	} catch (e) {
		return nothing(`unreadable: ${e.code || e.message}`)
	} finally {
		if (fd !== null) closeSync(fd)
	}
}
