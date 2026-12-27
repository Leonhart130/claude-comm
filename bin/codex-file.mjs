/**
 * The reader of a Codex session's file ("rollout"), read-only, Node's own modules only, nothing of ours imported.
 * Written from Codex's source 0.180.0, not from a real file. `file:line` below are under its `codex-rs/`.
 *
 *   fileOf(sessionId, home)             -> the newest file of that session id, or null
 *   readSession(path, {now, startedAt}) -> { turn, why, tokens, window, usage, at, unknown }
 *     now, startedAt (when the session's process started): ms since 1970. No startedAt: a start with no end is busy.
 *
 * turn    idle | busy | failed | unknown. A line or a file it cannot read is `unknown`, never idle.
 * why     failed: "usage limit" | "error" | "interrupted" | "budget limit"; unknown: what stopped it; idle: null,
 *         "no turn yet" or "turn older than the process".
 * tokens  context used, window: context size. Absent is null, never 0.
 * usage   null, or { limit, primary, secondary }, each window null or { percent, reset, minutes } (reset: ms).
 *         A window whose reset is past `now` has percent null: the figure is the old window's.
 * at      ms of the line that settled the turn, else null.
 * unknown the unrecognised kinds among the lines read ([] when none). One AFTER the last turn line makes `unknown`.
 */
import { closeSync, fstatSync, openSync, readSync, readdirSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
// rollout/src/rollout_file_name.rs:62 - a reverted thread's file has `_<rollout id>` after the thread id.
const NAME = new RegExp(`^rollout-\\d{4}-\\d\\d-\\d\\dT\\d\\d-\\d\\d-\\d\\d-(${UUID})(?:_(${UUID}))?\\.jsonl(\\.zst)?$`)

export function fileOf(sessionId, home = process.env.CODEX_HOME || join(homedir(), ".codex")) {
	if (typeof sessionId !== "string" || !new RegExp(`^${UUID}$`).test(sessionId)) return null
	let best = null
	// sessions/YYYY/MM/DD (rollout/src/recorder.rs:1864). A folder that cannot be listed could hold the newest: null.
	const walk = (dir, depth) => {
		for (const e of readdirSync(dir, { withFileTypes: true })) {
			if (depth < 3) {
				if (e.isDirectory() && /^\d+$/.test(e.name)) walk(join(dir, e.name), depth + 1)
				continue
			}
			const m = NAME.exec(e.name)
			if (!m || m[1] !== sessionId) continue
			// The rollout id is a UUIDv7 (protocol/src/thread_id.rs:30), so it sorts by creation; the name's LOCAL time
			// goes back an hour once a year. The plain file wins over its compressed sibling (rollout/src/compression.rs:1340).
			const key = `${m[2] || m[1]}${m[3] ? "0" : "1"}`
			if (!best || key > best.key) best = { key, path: join(dir, e.name) }
		}
	}
	try { walk(join(home, "sessions"), 0) } catch { return null }
	return best ? best.path : null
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

// The verdict of a turn line, the last one in the file.
function verdict(p, at, startedAt) {
	const old = startedAt != null && at < startedAt
	if (p.type === "task_started" || p.type === "turn_started") {
		// Only the live process writes the end of a turn: after a crash the start stays last.
		return old ? ["idle", "turn older than the process"] : ["busy", null]
	}
	if (p.type === "task_complete" || p.type === "turn_complete") {
		const why = p.error ? failure(p.error) : null
		return why ? ["failed", why] : ["idle", null]
	}
	// turn_aborted: the reasons are protocol/src/protocol.rs:4844.
	if (p.reason === "interrupted") return ["failed", (p.error && failure(p.error)) || "interrupted"]
	if (p.reason === "budget_limited") return ["failed", "budget limit"]
	if (p.reason === "review_ended") return ["idle", null]
	// `replaced`: the next task is about to write its start (core/src/tasks/mod.rs:239).
	if (p.reason === "replaced") return old ? ["idle", "turn older than the process"] : ["unknown", "turn replaced, the next one not written yet"]
	return ["unknown", `turn_aborted for a reason not known: ${p.reason}`]
}

const TURN = new Set(["task_started", "turn_started", "task_complete", "turn_complete", "turn_aborted"])
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v)
const positive = (v) => (Number.isFinite(v) && v > 0 ? v : null)

function contextOf(info) {
	const window = positive(info.model_context_window)
	const total = info.total_token_usage
	// "Context window exceeded" writes a total equal to the window and a `last` that is only what was missing to reach
	// it, possibly 0, while the context is full (protocol/src/protocol.rs:2732).
	const full = window !== null && total?.total_tokens === window && total.input_tokens === 0 && total.output_tokens === 0
	return { tokens: full ? window : positive(info.last_token_usage?.total_tokens), window }
}

function usageOf(snapshot, now) {
	const one = (w) => {
		if (!isObject(w)) return null
		const reset = Number.isFinite(w.resets_at) ? w.resets_at * 1000 : null
		const over = reset !== null && now >= reset
		return { percent: !over && Number.isFinite(w.used_percent) ? w.used_percent : null, reset, minutes: w.window_minutes ?? null }
	}
	return { limit: snapshot.limit_id ?? null, primary: one(snapshot.primary), secondary: one(snapshot.secondary) }
}

// What the lines of one chunk say, read from the last one back.
function scan(lines, now, startedAt) {
	const out = { turn: null, why: null, at: null, tokens: null, window: null, usage: null, unknown: [] }
	let tokensKnown = false // the newest figure was found, or a compaction made the older ones stale
	let windowKnown = false
	let other = null // a rate limit of another bucket than the main one
	const strange = (kind) => {
		if (!out.unknown.includes(kind)) out.unknown.push(kind)
		if (out.turn === null) Object.assign(out, { turn: "unknown", why: `a line it does not know: ${kind}` })
	}
	for (let i = lines.length - 1; i >= 0; i--) {
		if (out.turn !== null && windowKnown && out.usage !== null) break
		if (lines[i].trim() === "") continue
		let line
		try { line = JSON.parse(lines[i]) } catch { strange("not JSON"); continue }
		const at = isObject(line) ? Date.parse(line.timestamp) : NaN
		if (Number.isNaN(at) || !isObject(line.payload)) { strange("not a rollout line"); continue }
		const p = line.payload
		if (!KINDS.has(line.type)) { strange(String(line.type)); continue }
		if (line.type === "compacted") tokensKnown = true
		if (line.type === "response_item" && !ITEMS.has(p.type)) strange(`response_item/${p.type}`)
		if (line.type !== "event_msg") continue
		if (!EVENTS.has(p.type)) { strange(`event_msg/${p.type}`); continue }
		if (out.turn === null && TURN.has(p.type)) {
			const [turn, why] = verdict(p, at, startedAt)
			Object.assign(out, { turn, why, at })
		}
		if (p.type !== "token_count") continue
		// Both halves are nullable (protocol/src/protocol.rs:2761): each comes from the newest line that has it.
		if (isObject(p.info) && !windowKnown) {
			const c = contextOf(p.info)
			if (!tokensKnown) out.tokens = c.tokens
			out.window = c.window
			tokensKnown = windowKnown = true
		}
		if (isObject(p.rate_limits) && out.usage === null) {
			if (p.rate_limits.limit_id == null || p.rate_limits.limit_id === "codex") out.usage = usageOf(p.rate_limits, now)
			else other ??= p.rate_limits
		}
	}
	if (out.usage === null && other) out.usage = usageOf(other, now)
	return out
}

const nothing = (why) => ({ turn: "unknown", why, tokens: null, window: null, usage: null, at: null, unknown: [] })

// `tailBytes` and `maxBytes` bound the read: the tail first, eight times more while no turn line shows, never past the bound.
export function readSession(path, { now = Date.now(), startedAt = null, tailBytes = 128 * 1024, maxBytes = 16 * 1024 * 1024 } = {}) {
	// A compressed file is not being written (it is made plain again before an append); it is not read here.
	if (String(path).endsWith(".zst")) return nothing("compressed file")
	let fd = null
	try {
		// Before the open: opening a pipe to read would block.
		if (!statSync(path).isFile()) return nothing("unreadable: not a file")
		fd = openSync(path, "r")
		const size = fstatSync(fd).size
		if (size === 0) return nothing("empty file")
		for (let want = Math.min(tailBytes, maxBytes); ; want = Math.min(want * 8, maxBytes)) {
			// One byte more than asked: it tells whether the chunk begins on a line.
			const from = Math.max(0, size - want - 1)
			const buf = Buffer.alloc(size - from)
			let got = 0
			while (got < buf.length) {
				const n = readSync(fd, buf, got, buf.length - got, from + got)
				if (n === 0) return nothing("unreadable: shorter than it was")
				got += n
			}
			const cut = buf[buf.length - 1] !== 10
			// The first piece of a chunk that does not start the file is the end of a line: dropped.
			const first = from === 0 ? 0 : buf.indexOf(10) + 1 || buf.length
			const lines = buf.toString("utf8", first).split("\n")
			lines.pop() // empty after the last newline, or the cut line
			const out = scan(lines, now, startedAt)
			if (cut) return { ...out, turn: "unknown", why: "last line cut", at: null }
			if (out.turn !== null) return out
			if (from === 0) {
				// No turn line in the whole file: a session with no turn yet, or the new file of an edited prompt.
				let head = null
				try { head = JSON.parse(lines[0]).type } catch {}
				return head === "session_meta" ? { ...out, turn: "idle", why: "no turn yet" } : { ...out, turn: "unknown", why: "no session_meta at the start" }
			}
			if (want >= maxBytes) return { ...out, turn: "unknown", why: `no turn line in the last ${maxBytes} bytes` }
		}
	} catch (e) {
		return nothing(`unreadable: ${e.code || e.message}`)
	} finally {
		if (fd !== null) closeSync(fd)
	}
}
