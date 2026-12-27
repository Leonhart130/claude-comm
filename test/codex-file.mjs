/**
 * The arms of bin/codex-file.mjs, on files written here in the shape Codex's serialiser gives them (0.180.0; `file:line`
 * under its codex-rs/). No real Codex file was read: these prove the reader against the SOURCE, not against the program.
 *
 *   node test/codex-file.mjs              the table
 *   node test/codex-file.mjs --prove-red  one mutant of the reader per guard, each reddening the case it names
 *
 * Writes only under a temp folder of its own. CODEX_HOME points there before any call: ~/.codex is never a default.
 */
import fs, { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs"
import { syncBuiltinESMExports } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const READER = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "codex-file.mjs")
const TMP = mkdtempSync(join(tmpdir(), "codex-file-"))
process.env.CODEX_HOME = join(TMP, "env-home")

// ── the serialiser ──────────────────────────────────────────────────────────
// One line: {timestamp, ordinal?, type, payload} + "\n" (rollout/src/recorder.rs:2319-2354). Ordinal: paginated only.
const T = Date.parse("2026-12-27T10:00:00.000Z")
const at = (s) => T + s * 1000
let ordinal = 0
const line = (type, payload, s = 0) => JSON.stringify({ timestamp: new Date(at(s)).toISOString(), ordinal: ordinal++, type, payload })
const ev = (type, fields, s) => line("event_msg", { type, ...fields }, s)

const SID = "019b0000-0000-7000-8000-000000000001"
const meta = (s = 0) => line("session_meta", { session_id: SID, id: SID, timestamp: new Date(at(s)).toISOString(), cwd: "/w", originator: "codex-tui",
	cli_version: "0.180.0", source: "cli", model_provider: "openai", base_instructions: null, history_mode: "paginated" }, s)
// `ids` overrides a turn's own fields: turn_id, root_turn_id, started_at (seconds).
const ids = (id, root = id) => ({ turn_id: id, root_turn_id: root })
const started = (s = 0, who) => ev("task_started", { ...ids("t1"), started_at: at(s) / 1000, model_context_window: 272000, collaboration_mode_kind: "default", ...who }, s)
const done = (error, s = 1, who) => ev("task_complete", { ...ids("t1"), last_agent_message: "ok", ...(error && { error }), completed_at: at(s) / 1000, ...who }, s)
const aborted = (reason, error, s = 1, who) => ev("turn_aborted", { ...ids("t1"), reason, ...(error && { error }), ...who }, s)
const err = (info) => ({ message: "m", codex_error_info: info })

const use = (total, input = total, output = 0) => ({ input_tokens: input, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: output, reasoning_output_tokens: 0, total_tokens: total })
const info = (last, total = use(5000, 4000, 1000), extra) => ({ total_token_usage: total, last_token_usage: use(last), model_context_window: 272000, ...extra })
const win = (used_percent, resets_at = at(3600) / 1000) => ({ used_percent, window_minutes: 300, resets_at })
const limits = (primary, secondary = null, limit_id = "codex") => ({ limit_id, limit_name: null, primary, secondary, credits: null, individual_limit: null, spend_control_reached: null, plan_type: "plus", rate_limit_reached_type: null })
const tokens = (i, r = null, s = 0) => ev("token_count", { info: i, rate_limits: r }, s)
const compacted = (s = 0) => line("compacted", { message: "", replacement_history: [] }, s)
const item = (type) => line("response_item", { type })
// A turn item (protocol/src/items.rs:62), and a review's announcement (core/src/session/review.rs:168).
const turnItem = (type, s = 2) => ev("item_completed", { thread_id: SID, turn_id: "p1", item: { type, id: "i" }, completed_at_ms: at(s) }, s)
const settings = (s) => ev("thread_settings_applied", { thread_settings: {} }, s)

// ── every kind the writer keeps, and where the source says so ───────────────
const P = "rollout/src/policy.rs"
const KINDS = {
	session_meta: `${P}:62`, dynamic_tools_updated: `${P}:61`, response_item: `${P}:36`, inter_agent_communication: `${P}:39`,
	inter_agent_communication_metadata: `${P}:40`, compacted: `${P}:55`, turn_context: `${P}:56`, token_usage_record: `${P}:57`,
	world_state: `${P}:58`, retained_context: `${P}:59`, security_risk_score: `${P}:60`, event_msg: `${P}:45`, realtime_item: `${P}:51`,
}
const EVENTS = {
	token_count: `${P}:150`, thread_goal_updated: `${P}:151`, thread_rolled_back: `${P}:152`, turn_aborted: `${P}:153`,
	task_started: `${P}:154`, task_complete: `${P}:155`, thread_settings_applied: `${P}:156`, item_completed: `${P}:149`,
	raw_response_completed: `${P}:146`, mcp_tool_call_end: `${P}:160`, user_message: `${P}:173`, agent_message: `${P}:174`,
	agent_reasoning: `${P}:175`, agent_reasoning_raw_content: `${P}:176`, entered_review_mode: `${P}:177`,
	exited_review_mode: `${P}:178`, patch_apply_end: `${P}:179`, context_compacted: `${P}:180`, web_search_end: `${P}:181`,
	image_generation_end: `${P}:182`, sub_agent_activity: `${P}:185`,
}
const ITEMS = ["additional_tools", "message", "agent_message", "reasoning", "local_shell_call", "function_call", "tool_search_call",
	"function_call_output", "tool_search_output", "custom_tool_call", "custom_tool_call_output", "web_search_call",
	"image_generation_call", "configuration_update", "compaction", "compaction_summary", "context_compaction"] // policy.rs:95-112
const inert = () => [
	...Object.keys(KINDS).filter((k) => k !== "event_msg" && k !== "response_item").map((k) => line(k, {})),
	...ITEMS.map(item),
	...Object.keys(EVENTS).filter((k) => !/^(task_|turn_|entered_)/.test(k)).map((k) => ev(k, k === "token_count" ? { info: null, rate_limits: null } : {})),
]

// ── the table ───────────────────────────────────────────────────────────────
const file = (name, text) => { const p = join(TMP, `${name}.jsonl`); writeFileSync(p, text); return p }
const text = (lines) => lines.map((l) => l + "\n").join("")
let n = 0
const read = (mod, lines, opts, raw) => {
	const p = file(`c${n++}`, raw ?? text(lines))
	if (opts?.mtime !== undefined) utimesSync(p, opts.mtime / 1000, opts.mtime / 1000)
	return mod.readSession(p, { now: at(10), ...opts })
}

const W = "core/src/tasks/mod.rs:1033"
const A = "core/src/tasks/mod.rs:1322"
const S = "core/src/session/mod.rs:2975"
const C = "core/src/session/mod.rs:6765"
const E = "core/src/session/mod.rs:3041"
const before = [meta(), started()]
// The tail alone: exactly the bytes of these lines.
const bytes = (lines) => Buffer.byteLength(text(lines))
const filler = () => line("response_item", { type: "message", content: "x".repeat(3000) })
const fill = (k) => Array.from({ length: k }, filler)
// A line a crash tore: the start of one, no end.
const TORN = "{\"timestamp\":\"2026-12-27T10:00:0"
const torn = (lines, after = []) => text(lines) + TORN + (after.length ? "\n" + text(after) : "")
// Lines of exactly `size` bytes in all, newlines counted, each about 1 000.
const pad = (size) => {
	const out = []
	for (let left = size; left > 0; ) {
		const n = left < 2000 ? left : 1000
		const l = line("response_item", { type: "message", content: "" })
		if (n <= l.length) throw new Error(`pad: ${n} bytes are less than one line`)
		out.push(l.replace('"content":""', () => `"content":"${"x".repeat(n - l.length - 1)}"`))
		left -= n
	}
	return out
}
// t2 starts, `gap` bytes later the finishing t1 writes its end, `back` bytes from the tail (that end line counted).
const crossed = (gap, back) => {
	const start = started(2, ids("t2"))
	const end = done(undefined, 3)
	return [meta(), started(), start, ...pad(gap - bytes([start])), end, ...pad(back - bytes([end]))]
}
const KiB = 1024
// One line of about `size` bytes, a pasted image's kind.
const big = (size) => line("response_item", { type: "message", content: "x".repeat(size) })
// Three turns crossed: the live third one starts just above the first late end, the second's end comes 300 KB later.
const twoLate = () => {
	const first = done(undefined, 3)
	const second = done(undefined, 4, ids("t2"))
	return [meta(), started(), started(1, ids("t2")), started(2, ids("t3")), ...pad(20 * KiB), first, ...pad(300 * KiB), second,
		...pad(724 * KiB - bytes([first, second]))]
}
// Small bounds, the end alone in the last 512 bytes and the live start above one long line.
const small = (size) => [meta(), started(), started(2, ids("t2")), big(size), done(undefined, 3)]
// q starts, a review is announced under it and dropped: q goes on
const output = (s) => line("response_item", { type: "function_call_output" }, s)
const dropped = (...after) => [meta(), started(), done(), started(2, ids("q")), turnItem("EnteredReviewMode", 3), ...after]
const usage = (percent, s = 0, limit = "codex") => ({ limit, primary: { percent, reset: at(3600), minutes: 300 }, secondary: null, at: at(s) })

// [name, source, lines, expected, options, raw text]
const CASES = [
	["complete: idle", W, [...before, done()], { turn: "idle", why: null, at: at(1), unknown: [] }],
	["a start after it: busy", S, [...before, done(), started(2)], { turn: "busy", at: at(2) }],
	["a start older than the process: idle", S, before, { turn: "idle", why: "turn older than the process" }, { startedAt: at(5) }],
	["a start newer than the process: busy", S, before, { turn: "busy" }, { startedAt: at(-5) }],
	["the v2 name of a start is read", "accepted, no writer found (protocol/src/protocol.rs:1595)", [meta(), done(), ev("turn_started", {}, 2)], { turn: "busy" }],
	["usage limit", `${W}, ${E}`, [...before, done(err("usage_limit_exceeded"))], { turn: "failed", why: "usage limit" }],
	["a spend limit is a usage limit", "protocol/src/protocol.rs:2148", [...before, done(err("project_spend_limit_exceeded"))], { turn: "failed", why: "usage limit" }],
	["another error", `${W}, ${E}`, [...before, done(err("server_overloaded"))], { turn: "failed", why: "error" }],
	["an error with a payload", "protocol/src/codex_error_info.rs:19", [...before, done(err({ http_connection_failed: { http_status_code: 500 } }))], { turn: "failed", why: "error" }],
	["an error with no class", "accepted, no writer found (protocol/src/protocol.rs:2418)", [...before, done({ message: "m", codex_error_info: null })], { turn: "failed", why: "error" }],
	["an error that leaves the turn a success", "accepted, no writer found (protocol/src/protocol.rs:2160)", [...before, done(err("thread_rollback_failed"))], { turn: "idle" }],
	["the same, with a payload", "accepted, no writer found (protocol/src/protocol.rs:2160)", [...before, done(err({ active_turn_not_steerable: { turn_kind: "review" } }))], { turn: "idle" }],
	["interrupted", A, [...before, aborted("interrupted")], { turn: "failed", why: "interrupted" }],
	["interrupted by a usage limit", "core/src/session/extension_interruption.rs:135", [...before, aborted("interrupted", err("usage_limit_exceeded"))], { turn: "failed", why: "usage limit" }],
	["budget limited", "accepted, no writer found (protocol/src/protocol.rs:4844)", [...before, aborted("budget_limited")], { turn: "failed", why: "budget limit" }],
	["review ended: idle", "accepted, no writer found (protocol/src/protocol.rs:4844)", [...before, aborted("review_ended")], { turn: "idle", why: null }],
	["replaced: not idle", "core/src/tasks/mod.rs:239", [...before, aborted("replaced")], { turn: "unknown", why: "turn replaced, the next one not written yet" }],
	["replaced before the process: idle", "core/src/tasks/mod.rs:239", [...before, aborted("replaced")], { turn: "idle" }, { startedAt: at(5) }],
	["an abort reason not known", "no such reason in the source (protocol/src/protocol.rs:4844)", [...before, aborted("melted")], { turn: "unknown" }],
	["no turn yet: idle", "thread-store/src/local/revert_thread.rs:40", [meta()], { turn: "idle", why: "no turn yet", tokens: null, window: null, usage: null, at: null }],
	["no session_meta: unknown", "rollout/src/recorder.rs:2229", [ev("thread_goal_updated", {})], { turn: "unknown", why: "no session_meta at the start" }],
	["every kind after the end stays idle", P, [...before, done(), ...inert()], { turn: "idle", unknown: [] }],
	["every kind after the start stays busy", P, [...before, ...inert()], { turn: "busy", unknown: [] }],
	["a transient event is never written: unknown", `${P}:190`, [...before, done(), ev("error", { message: "m" })], { turn: "unknown", unknown: ["event_msg/error"] }],
	["a kind the source does not have", "history/src/rollout_payload.rs:51", [...before, done(), line("new_thing", {})], { turn: "unknown", unknown: ["new_thing"] }],
	["a response item it does not know", `${P}:112`, [...before, done(), item("new_item")], { turn: "unknown", unknown: ["response_item/new_item"] }],
	["the same before the end: settled", `${P}:112`, [...before, item("new_item"), done()], { turn: "idle", unknown: ["response_item/new_item"] }],
	["an unknown line before the end: settled", "history/src/rollout_payload.rs:51", [...before, line("new_thing", {}), done()], { turn: "idle" }],
	["a line that is not JSON after the end", "rollout/src/recorder.rs:2299", [...before, done(), "{\"timestamp\":"], { turn: "unknown", unknown: ["not JSON"] }],
	["a line with no timestamp", "rollout/src/recorder.rs:2319", [...before, done(), JSON.stringify({ type: "world_state", payload: {} })], { turn: "unknown", unknown: ["not a rollout line"] }],
	["a cut last line", "rollout/src/recorder.rs:2354", [], { turn: "unknown", why: "last line cut" }, {}, text([...before, done()]) + "{\"timest"],
	["a whole line with no newline is cut too", "rollout/src/recorder.rs:2354", [], { turn: "unknown", why: "last line cut" }, {}, text([...before]) + done()],
	["an empty file", "rollout/src/recorder.rs:1903", [], { turn: "unknown", why: "empty file", tokens: null }, {}, ""],

	["tokens, window, usage", `${C}, protocol/src/protocol.rs:2761`, [...before, tokens(info(1234), limits(win(12.5), win(40))), done()],
		{ tokens: 1234, window: 272000, usage: { limit: "codex", primary: { percent: 12.5, reset: at(3600), minutes: 300 }, secondary: { percent: 40, reset: at(3600), minutes: 300 }, at: at(0) } }],
	["no token_count: null", C, [...before, done()], { tokens: null, window: null, usage: null }],
	["info null: from the line before", "protocol/src/protocol.rs:2761", [...before, tokens(info(1234)), tokens(null, limits(win(1)))], { tokens: 1234, window: 272000 }],
	["rate_limits null: from the line before", C, [...before, tokens(info(1), limits(win(7))), tokens(info(2))],
		{ tokens: 2, usage: usage(7) }],
	["a zero count is no count", C, [...before, tokens(info(900)), tokens(info(0))], { tokens: null, window: 272000 }],
	["a filled window reads full", "protocol/src/protocol.rs:2732", [...before, tokens(info(0, use(272000, 0)))], { tokens: 272000 }],
	["a total that only equals the window is not filled", "protocol/src/protocol.rs:2732", [...before, tokens(info(700, use(272000, 271000, 1000)))], { tokens: 700 }],
	["compacted after the count: stale", `${P}:55`, [...before, tokens(info(200000)), compacted(), done()], { tokens: null, window: 272000 }],
	["a count after compaction", "core/src/compact.rs:493", [...before, tokens(info(200000)), compacted(), tokens(info(3000))], { tokens: 3000 }],
	["the main bucket, not the newest", "codex-api/src/rate_limits.rs:28", [...before, tokens(null, limits(win(11))), tokens(null, limits(win(99), null, "codex_other"))],
		{ usage: usage(11) }],
	["only another bucket: named", "codex-api/src/rate_limits.rs:28", [...before, tokens(null, limits(win(99), null, "codex_other"))],
		{ usage: usage(99, 0, "codex_other") }],
	["a window past its reset has no percent", "protocol/src/protocol.rs:2810", [...before, tokens(null, limits(win(90, at(5) / 1000)))],
		{ usage: { limit: "codex", primary: { percent: null, reset: at(5), minutes: 300 }, secondary: null, at: at(0) } }],

	["the turn line past the tail: found by growing", S, [meta(), started(), filler(), filler()], { turn: "busy" }, { tailBytes: 256 }],
	["the turn line past the bound: unknown", S, [meta(), started(), filler(), filler()], { turn: "unknown", why: "no turn line in the last 4000 bytes" }, { tailBytes: 256, maxBytes: 4000 }],
	["a failed end before the process: idle", "core/src/tasks/mod.rs:1033", [...before, done(err("usage_limit_exceeded"))], { turn: "idle", why: "before this process: usage limit" }, { startedAt: at(5) }],
	["a failed end of this process: failed", "core/src/tasks/mod.rs:1033", [...before, done(err("usage_limit_exceeded"))], { turn: "failed", why: "usage limit" }, { startedAt: at(1) }],
	["an interrupted end before the process: idle", A, [...before, aborted("interrupted")], { turn: "idle", why: "before this process: interrupted" }, { startedAt: at(5) }],
	["a fork's closing line: the turn started before the process", "core/src/thread_rollout_truncation.rs:103", [meta(), aborted("interrupted", undefined, 20, { started_at: at(9) / 1000 })],
		{ turn: "idle", why: "before this process: interrupted" }, { startedAt: at(10) }],
	["the same, started in the process's own second", "core/src/thread_rollout_truncation.rs:103", [meta(), aborted("interrupted", undefined, 20, { started_at: at(10) / 1000 })],
		{ turn: "failed", why: "interrupted" }, { startedAt: at(10) }],

	["a recount after an overflow is not full", "core/src/session/mod.rs:6718", [...before, tokens(info(0, use(272000, 0))), done(err("context_window_exceeded")), started(2), compacted(),
		tokens(info(8000, use(272000, 0), { last_usage_includes_reasoning: true })), done(undefined, 3)], { turn: "idle", tokens: 8000, tokensWhy: null }],

	["the end of the turn before does not end the new one", "core/src/tasks/mod.rs:776", [...before, started(2, ids("t2")), done(undefined, 3)], { turn: "busy", why: null, at: at(2) }],
	["its own end does", "core/src/tasks/mod.rs:1033", [...before, started(2, ids("t2")), done(undefined, 3, ids("t2"))], { turn: "idle", at: at(3) }],
	["a review's end closes its delegate's start, by the root", "core/src/codex_delegate.rs:273", [meta(), turnItem("EnteredReviewMode", 0), started(1, ids("d1", "p1")), done(undefined, 3, ids("p1"))], { turn: "idle", at: at(3) }],
	["an end with another root does not", "core/src/codex_delegate.rs:273", [meta(), started(1, ids("d1", "p1")), done(undefined, 3, ids("q1"))], { turn: "busy" }],
	["an end with no root, matched by its turn", "app-server/src/request_processors/daemon_continuation.rs:106", [...before, aborted("interrupted", undefined, 1, { turn_id: "t1", root_turn_id: null })], { turn: "failed", why: "interrupted" }],
	["an end with no id is believed", "core/src/thread_rollout_truncation.rs:148", [...before, aborted("interrupted", undefined, 1, { turn_id: null, root_turn_id: null })], { turn: "failed", why: "interrupted" }],
	["an end with no start of its own, the one above closed", "core/src/tasks/worker.rs:49", [...before, done(), aborted("interrupted", undefined, 3, ids("p1"))], { turn: "failed", why: "interrupted", at: at(3) }],
	["the same with the one above open: busy", "core/src/tasks/worker.rs:49", [...before, aborted("interrupted", undefined, 3, ids("p1"))], { turn: "busy" }],
	["the start past the tail is looked for", S, [...before, ...fill(3), done(undefined, 1, ids("t9"))], { turn: "busy" }, { tailBytes: 512, aboveBytes: 0 }],
	["no start in startBytes: the end is believed", S, [...before, ...fill(3), done(undefined, 1, ids("t9"))], { turn: "idle", at: at(1) }, { tailBytes: 512, startBytes: 1000, aboveBytes: 0 }],
	["the default looks 300 KB back for a start", S, [...before, ...fill(100), done(undefined, 1, ids("t9"))], { turn: "busy" }],
	["and no further than 1 MiB", S, [...before, ...fill(500), done(undefined, 1, ids("t9"))], { turn: "idle" }],
	["the default looks 700 KB back for a start", S, [...before, ...fill(230), done(undefined, 1, ids("t9"))], { turn: "busy" }],
	["256 KiB between the start and the late end, that end at the bound: found", "core/src/tasks/mod.rs:776", crossed(256 * KiB, 1024 * KiB), { turn: "busy", at: at(2) }],
	["one byte more between them: the bigger read finds it", "core/src/tasks/mod.rs:776", crossed(256 * KiB + 1, 1024 * KiB), { turn: "busy", at: at(2) }],
	["256 KiB of room above the end: it is believed", "core/src/tasks/mod.rs:776", crossed(270 * KiB, 768 * KiB - 2000), { turn: "idle", at: at(3) }],
	["1 000 bytes less: read further", "core/src/tasks/mod.rs:776", crossed(256 * KiB, 768 * KiB + 1000), { turn: "busy", at: at(2) }],
	["a 600 KB line between the live start and the late end", "core/src/tasks/mod.rs:776",
		[meta(), started(), started(2, ids("t2")), big(600 * KiB), done(undefined, 3), ...pad(900 * KiB)], { turn: "busy", at: at(2) }],
	["at the last bound too, the end with no room is read past", "core/src/tasks/mod.rs:776", small(3000), { turn: "busy", at: at(2) },
		{ tailBytes: 512, maxBytes: 512, figureBytes: 512, aboveBytes: 8000 }],
	["that read is made once", "core/src/tasks/mod.rs:776", small(30000), { turn: "idle", at: at(3) },
		{ tailBytes: 512, startBytes: 1000, aboveBytes: 20000, figureBytes: 4000 }],
	["two late ends: the room is asked above the older", "core/src/tasks/mod.rs:776", twoLate(), { turn: "busy", at: at(2) }],
	["an end with a turn_id and no root that matches nothing", "app-server/src/request_processors/daemon_continuation.rs:106", [...before, aborted("interrupted", undefined, 1, { turn_id: "p1", root_turn_id: null })], { turn: "busy" }],

	["a torn last line of a dead process", "rollout/src/recorder.rs:2299", [], { turn: "idle", why: "turn older than the process" }, { startedAt: at(5), mtime: at(3) }, torn(before)],
	["the same, the file written since the start", "rollout/src/recorder.rs:2354", [], { turn: "unknown", why: "last line cut" }, { startedAt: at(5), mtime: at(6) }, torn(before)],
	["the same, the line above written since the start", "rollout/src/recorder.rs:2354", [], { turn: "unknown", why: "last line cut" }, { startedAt: at(-1), mtime: at(-2) }, torn(before)],
	["a torn last line longer than the tail", "rollout/src/recorder.rs:2299", [], { turn: "idle" }, { startedAt: at(5), mtime: at(3), tailBytes: 8 }, torn(before)],
	["a torn piece Codex closed with a newline", "rollout/src/recorder.rs:2299", [], { turn: "idle", why: "turn older than the process", unknown: [] }, { startedAt: at(5) }, torn(before, [settings(6)])],
	["the same, after a line of this process", "rollout/src/recorder.rs:2299", [], { turn: "unknown", unknown: ["not JSON"] }, { startedAt: at(-1) }, torn(before, [settings(6)])],
	["two torn pieces in a row", "rollout/src/recorder.rs:2299", [], { turn: "idle" }, { startedAt: at(5) }, torn(before) + "\n" + TORN + "\n" + text([settings(6)])],
	["the line above a torn piece is past the tail", "rollout/src/recorder.rs:2299", [], { turn: "idle" }, { startedAt: at(5), tailBytes: bytes([TORN, settings(6)]) }, torn(before, [settings(6)])],
	["a cut line keeps the figures, and gives no time", "rollout/src/recorder.rs:2354", [], { turn: "unknown", at: null, tokens: 1234, window: 272000, usage: usage(5) }, {},
		text([...before, tokens(info(1234), limits(win(5))), done()]) + TORN],

	["replaced a minute ago, nothing since: idle", "core/src/session/handlers.rs:415", [...before, aborted("replaced")], { turn: "idle", why: "replaced, nothing followed" }, { now: at(61) }],
	["a millisecond less: unknown", "core/src/session/handlers.rs:415", [...before, aborted("replaced")], { turn: "unknown" }, { now: at(61) - 1 }],

	["a count past the tail is looked for", "core/src/codex_delegate.rs:384", [meta(), tokens(info(240000)), filler(), filler(), started(2)], { turn: "busy", tokens: 240000, window: 272000, tokensWhy: null }, { tailBytes: 512 }],
	["not past figureBytes, and said", "core/src/codex_delegate.rs:384", [meta(), tokens(info(240000)), filler(), filler(), started(2)], { tokens: null, window: null, tokensWhy: "not in the last 4000 bytes" }, { tailBytes: 512, figureBytes: 4000 }],
	["the default finds a count 2 MB back", "core/src/codex_delegate.rs:384", [meta(), tokens(info(240000)), ...fill(700), started(2)], { tokens: 240000 }],
	["the default finds a count 5 MB back", "core/src/codex_delegate.rs:384", [meta(), tokens(info(240000)), ...fill(1700), started(2)], { tokens: 240000 }],
	["compacted and not counted yet", `${P}:55`, [meta(), tokens(info(200000)), filler(), compacted(), started(2)], { tokens: null, tokensWhy: "compacted, not counted yet" }, { tailBytes: 512 }],
	["no count in the whole file: none written", C, [...before, done()], { tokens: null, tokensWhy: "none written" }],
	["a zero count after a compaction is none written", C, [...before, compacted(), tokens(info(0))], { tokens: null, tokensWhy: "none written" }],

	["a review announced: busy", "core/src/session/review.rs:168", [...before, done(), turnItem("EnteredReviewMode")], { turn: "busy", why: "review starting", at: at(2) }],
	["the same, in the old history mode", `${P}:177`, [...before, done(), ev("entered_review_mode", {}, 2)], { turn: "busy", why: "review starting" }],
	["a review left is not one starting", "core/src/tasks/review.rs:260", [...before, done(), turnItem("ExitedReviewMode")], { turn: "idle" }],
	["a review announced before the process: idle", "core/src/session/review.rs:168", [...before, done(), turnItem("EnteredReviewMode")], { turn: "idle", why: "turn older than the process" }, { startedAt: at(5) }],
	["a review that could not be built writes its end", "core/src/tasks/review.rs:260", [...before, done(), turnItem("EnteredReviewMode"), turnItem("ExitedReviewMode"), done(undefined, 3, ids("p1"))], { turn: "idle", at: at(3) }],

	["a review typed while a turn finishes: that end comes after", "core/src/tasks/mod.rs:776", [...before, turnItem("EnteredReviewMode"), done(undefined, 3)], { turn: "busy", why: "review starting", at: at(2) }],
	["the same, the old event with its turn_id", "protocol/src/legacy_events.rs:159", [...before, ev("entered_review_mode", { turn_id: "p1" }, 2), done(undefined, 3)], { turn: "busy", why: "review starting" }],
	["an announcement with no turn_id is read as before", "protocol/src/protocol.rs:2331", [...before, ev("entered_review_mode", {}, 2), done(undefined, 3)], { turn: "idle", at: at(3) }],
	["that review's own end after them: idle", "core/src/tasks/mod.rs:1033", [...before, turnItem("EnteredReviewMode"), done(undefined, 3), done(undefined, 4, ids("p1"))], { turn: "idle", at: at(4) }],
	["a review announced 59 s ago: still starting", "core/src/session/review.rs:168", [...before, done(), turnItem("EnteredReviewMode")], { turn: "busy", why: "review starting" }, { now: at(61) }],
	["60 s ago and nothing since: idle", "core/src/tasks/mod.rs:318", [...before, done(), turnItem("EnteredReviewMode")], { turn: "idle", why: null, at: at(1) }, { now: at(62) }],
	// a review announced while q runs, and dropped: what stands above it says the turn (REVIEW-29 S1)
	["under q, 59 s after a review's announcement: busy", "core/src/tasks/mod.rs:318", dropped(), { turn: "busy", why: "review starting", at: at(3) }, { now: at(62) }],
	["at 61 s, still writing: busy", "core/src/tasks/mod.rs:318", dropped(output(63)), { turn: "busy", why: null, at: at(2) }, { now: at(64) }],
	["at 10 min, q's last line 1 s old: busy", "core/src/tasks/mod.rs:318", dropped(output(602)), { turn: "busy", why: null, at: at(2) }, { now: at(603) }],
	["and once q ends: idle", "core/src/tasks/mod.rs:318", dropped(output(602), done(undefined, 603, ids("q"))), { turn: "idle", why: null, at: at(603) }, { now: at(700) }],
	["59 s after the newest waiting end: still starting", "core/src/session/review.rs:168", [...before, turnItem("EnteredReviewMode"), done(undefined, 5, ids("t9")), done(undefined, 30)], { turn: "busy", why: "review starting" }, { now: at(89) }],
	["60 s after it: the end is judged", "core/src/tasks/mod.rs:318", [...before, turnItem("EnteredReviewMode"), done(undefined, 5, ids("t9")), done(undefined, 30)], { turn: "idle", why: null, at: at(30) }, { now: at(90) }],
	["a usage limit behind a dropped review is said", "core/src/tasks/mod.rs:318", [...before, turnItem("EnteredReviewMode"), done(err("usage_limit_exceeded"), 3)], { turn: "failed", why: "usage limit" }, { now: at(63) }],
	["the review's end before the older turn's", "core/src/tasks/mod.rs:1033", [...before, turnItem("EnteredReviewMode"), done(undefined, 3, ids("p1")), done(undefined, 4)], { turn: "idle", at: at(4) }],
	["an end with no id under an announcement ends it", "core/src/thread_rollout_truncation.rs:148", [...before, turnItem("EnteredReviewMode"), aborted("interrupted", undefined, 3, { turn_id: null, root_turn_id: null })], { turn: "failed", why: "interrupted" }],
	["an announcement of before the process hides no later end", A, [meta(), turnItem("EnteredReviewMode", 0), aborted("interrupted", undefined, 6, ids("p2"))], { turn: "failed", why: "interrupted" }, { startedAt: at(5) }],

	["an empty bucket is passed over", "codex-api/src/rate_limits.rs:57", [...before, tokens(null, limits(win(97)), 2), tokens(null, limits(null), 3)], { usage: usage(97, 2) }],
	["a bucket with a figure is not", "codex-api/src/rate_limits.rs:57", [...before, tokens(null, limits(win(97)), 2), tokens(null, limits(win(3)), 3)], { usage: usage(3, 3) }],
	["nor one with a figure in secondary only", "codex-api/src/rate_limits.rs:57", [...before, tokens(null, limits(win(97)), 2), tokens(null, limits(null, win(3)), 3)],
		{ usage: { limit: "codex", primary: null, secondary: { percent: 3, reset: at(3600), minutes: 300 }, at: at(3) } }],
	["only empty ones: given as it is", "codex-api/src/rate_limits.rs:57", [...before, tokens(null, limits(null), 3)], { usage: { limit: "codex", primary: null, secondary: null, at: at(3) } }],
	["another bucket's figures over an empty one", "codex-api/src/rate_limits.rs:28", [...before, tokens(null, limits(win(4), null, "codex_other"), 2), tokens(null, limits(null), 3)], { usage: usage(4, 2, "codex_other") }],

	["the v2 name of an end is read", "accepted, no writer found (protocol/src/protocol.rs:1604)", [...before, ev("turn_complete", ids("t1"), 1)], { turn: "idle", at: at(1) }],
	["an API key's spend limit", "protocol/src/protocol.rs:2148", [...before, done(err("api_key_spend_limit_exceeded"))], { why: "usage limit" }],
	["an organization's", "protocol/src/protocol.rs:2148", [...before, done(err("organization_spend_limit_exceeded"))], { why: "usage limit" }],
	["a gateway's", "protocol/src/protocol.rs:2148", [...before, done(err("gateway_spend_limit_exceeded"))], { why: "usage limit" }],
	["the default reads 300 KB back for a turn line", S, [...before, ...fill(100)], { turn: "busy" }],
	["now is the clock: a window of 1970 is past", "protocol/src/protocol.rs:2810", [...before, tokens(null, limits(win(90, 1000)))], { usage: { limit: "codex", primary: { percent: null, reset: 1e6, minutes: 300 }, secondary: null, at: at(0) } }, { now: undefined }],
	["a window past at its very reset", "protocol/src/protocol.rs:2810", [...before, tokens(null, limits(win(90, at(10) / 1000)))], { usage: { limit: "codex", primary: { percent: null, reset: at(10), minutes: 300 }, secondary: null, at: at(0) } }],
	["a payload that is no object", "rollout/src/recorder.rs:2319", [...before, done(), line("world_state", "x")], { turn: "unknown", unknown: ["not a rollout line"] }],

	["a chunk that begins on a line keeps it", S, [meta(), done(), started(2)], { turn: "busy" }, { tailBytes: bytes([started(2)]), maxBytes: bytes([started(2)]) }],
	["one byte short of it: unknown", S, [meta(), done(), started(2)], { turn: "unknown" }, { tailBytes: bytes([started(2)]) - 1, maxBytes: bytes([started(2)]) - 1 }],
]

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function runCase(mod, [, , lines, want, opts, raw]) {
	const got = read(mod, lines, opts, raw)
	const bad = Object.keys(want).filter((k) => !same(got[k], want[k]))
	return bad.map((k) => `${k}: ${JSON.stringify(got[k])}, wanted ${JSON.stringify(want[k])}`).join("; ")
}

// ── the cases that are not one file's text ──────────────────────────────────
const R = "019b0000-0000-7000-8000-000000000002"
const OTHER = "019b0000-0000-7000-8000-000000000003"
const LATER = "019b0000-0000-7000-8000-000000000009"
// A file is a path, or [path, mtime in seconds]: all written at the same instant unless said.
function home(name, files) {
	const h = join(TMP, `home-${n++}-${name}`)
	for (const f of files) {
		const [path, mtime = 1000] = [f].flat()
		mkdirSync(dirname(join(h, "sessions", path)), { recursive: true })
		writeFileSync(join(h, "sessions", path), "")
		utimesSync(join(h, "sessions", path), mtime, mtime)
	}
	return h
}
// The same home with one of its folders behind a link.
function linked(name, folder, files) {
	const real = home(`${name}-real`, files)
	const h = join(TMP, `home-${n++}-${name}`)
	mkdirSync(dirname(join(h, "sessions", folder)), { recursive: true })
	symlinkSync(join(real, "sessions", folder), join(h, "sessions", folder))
	return h
}
const REVERT = "thread-store/src/local/revert_thread.rs:135"
const roll = (day, time, ids, z = "") => `2026/12/${day}/rollout-2026-12-${day}T${time}-${ids}.jsonl${z}`
const looks = (mod, h, want, why = want ? null : "no file yet") => {
	const got = mod.fileOf(SID, h)
	const full = { path: want && join(h, "sessions", want), why }
	return same(got, full) ? "" : `${JSON.stringify(got)}, wanted ${JSON.stringify(full)}`
}
// What the reader asks the disk for during `run`.
function bytesRead(run) {
	const real = fs.readSync
	let n = 0
	fs.readSync = (...a) => { const got = real(...a); n += got; return got }
	syncBuiltinESMExports()
	try { run() } finally { fs.readSync = real; syncBuiltinESMExports() }
	return n
}
// One read of `path`: the verdict and the bytes it took.
const reads = (m, lines, turn, wanted) => {
	const p = file(`r${n++}`, text(lines))
	let got
	const took = bytesRead(() => { got = m.readSession(p, { now: at(10) }) })
	return got.turn === turn && took === wanted ? "" : `${got.turn}, ${took} bytes, wanted ${turn}, ${wanted}`
}
const FILES = [
	["fileOf: the reverted file of an edited prompt", "rollout/src/rollout_file_name.rs:62", (m) => {
		const want = roll("27", "09-00-00", `${SID}_${R}`)
		return looks(m, home("revert", [roll("26", "10-00-00", SID), want, roll("27", "11-00-00", OTHER)]), want)
	}],
	["fileOf: by rollout id, not the name's local time", "protocol/src/thread_id.rs:30", (m) => {
		const want = roll("27", "02-10-00", `${SID}_${LATER}`)
		return looks(m, home("dst", [roll("27", "02-50-00", `${SID}_${R}`), want]), want)
	}],
	["fileOf: the plain file over its compressed sibling", "rollout/src/compression.rs:1340", (m) => {
		const want = roll("27", "09-00-00", SID)
		return looks(m, home("zst", [want, roll("27", "09-00-00", SID, ".zst")]), want)
	}],
	["fileOf: a newer compressed file is still the newest", "rollout/src/compression.rs:108", (m) => {
		const want = roll("27", "09-00-00", `${SID}_${R}`, ".zst")
		return looks(m, home("zst2", [roll("26", "09-00-00", SID), want]), want)
	}],
	["fileOf: none is null, never another session's", "rollout/src/recorder.rs:1864", (m) => looks(m, home("none", [roll("27", "09-00-00", OTHER)]), null)
		|| looks(m, join(TMP, "no-such-home"), null)],
	["fileOf: a folder it cannot list is said", "rollout/src/recorder.rs:1864", (m) => {
		const h = home("locked", [roll("26", "09-00-00", SID), roll("27", "09-00-00", `${SID}_${R}`)])
		const d = join(h, "sessions", "2026/12/27")
		chmodSync(d, 0)
		try { return looks(m, h, null, "folder not readable: EACCES") } finally { chmodSync(d, 0o755) }
	}],
	["fileOf: a `sessions` that is no folder is said", "rollout/src/recorder.rs:1864", (m) => {
		const h = join(TMP, `home-${n++}-flat`)
		mkdirSync(h)
		writeFileSync(join(h, "sessions"), "")
		return looks(m, h, null, "folder not readable: ENOTDIR")
	}],
	["fileOf: the default home is CODEX_HOME", "utils/home-dir/src/lib.rs:6", (m) => {
		const f = join(process.env.CODEX_HOME, "sessions", roll("27", "09-00-00", SID))
		mkdirSync(dirname(f), { recursive: true })
		writeFileSync(f, "")
		return m.fileOf(SID).path === f ? "" : `${m.fileOf(SID).path}, wanted ${f}`
	}],
	["fileOf: a failed revert, the old file written since", REVERT, (m) => {
		const old = roll("26", "10-00-00", SID)
		return looks(m, home("orphan", [[old, 2000], roll("27", "09-00-00", `${SID}_${R}`)]), old)
	}],
	["fileOf: a compressed sibling written since does not count", REVERT, (m) => {
		const want = roll("27", "09-00-00", `${SID}_${R}`)
		return looks(m, home("orphan-zst", [[roll("26", "10-00-00", SID, ".zst"), 2000], want]), want)
	}],
	["fileOf: a linked day folder is followed", "rollout/src/recorder.rs:1903", (m) => {
		const want = roll("27", "09-00-00", SID)
		return looks(m, linked("day", "2026/12/27", [want]), want)
	}],
	["fileOf: a linked year folder too", "rollout/src/recorder.rs:1903", (m) => {
		const want = roll("27", "09-00-00", SID)
		return looks(m, linked("year", "2026", [want]), want)
	}],
	["fileOf: a link that leads nowhere is said", "rollout/src/recorder.rs:1903", (m) => {
		const h = home("dangling", [roll("26", "09-00-00", SID)])
		symlinkSync(join(TMP, "nowhere"), join(h, "sessions", "2026/12/27"))
		return looks(m, h, null, "folder not readable: ENOENT")
	}],
	["the late end of the turn before, 900 to 1100 KB back: busy at every size", "core/src/tasks/mod.rs:776", (m) => {
		const bad = [900, 1000, 1005, 1010, 1020, 1023, 1025, 1100]
			.map((kb) => [kb, read(m, crossed(20 * KiB, kb * KiB)).turn]).filter(([, turn]) => turn !== "busy")
		return bad.map(([kb, turn]) => `${kb} KB: ${turn}`).join(", ")
	}],
	// 128 KiB, then 1 MiB, each with the byte that tells whether it begins on a line.
	["an idle agent, its end last, reads nothing more", S, (m) => reads(m, [meta(), started(), ...pad(1100 * KiB), tokens(info(1)), done()], "idle", 1152 * KiB + 2)],
	["an end with no start in a file read whole: read once", "core/src/thread_rollout_truncation.rs:148", (m) => {
		const lines = [meta(), done()]
		return reads(m, lines, "idle", bytes(lines))
	}],
	["no path: no file yet", "rollout/src/recorder.rs:2073", (m) => {
		const g = m.readSession(null)
		return g.turn === "unknown" && g.why === "no file yet" && g.tokensWhy === "none written" ? "" : JSON.stringify(g)
	}],
	["a missing file: unknown", "thread-store/src/local/revert_thread.rs:40", (m) => {
		const g = m.readSession(join(TMP, "gone.jsonl"))
		return g.turn === "unknown" && g.why === "unreadable: ENOENT" && g.tokens === null ? "" : JSON.stringify(g)
	}],
	["a folder in its place: unknown", "rollout/src/recorder.rs:1903", (m) => {
		const g = m.readSession(TMP)
		return g.turn === "unknown" && g.why === "unreadable: not a file" ? "" : JSON.stringify(g)
	}],
	["a compressed file: unknown", "rollout/src/compression.rs:108", (m) => {
		const g = m.readSession(file("packed", text([meta()])) + ".zst")
		return g.turn === "unknown" && g.why === "compressed file" ? "" : JSON.stringify(g)
	}],
]

const ALL = [...CASES.map((c) => [c[0], c[1], (m) => runCase(m, c)]), ...FILES]

// ── mutants: [find, replace, the case that must redden] ─────────────────────
const MUTANTS = [
	// what the first build guarded
	["const old = startedAt != null && at < startedAt", "const old = false", "a start older than the process: idle"],
	["const old = startedAt != null && at < startedAt", "const old = startedAt != null", "a start newer than the process: busy"],
	["if (!why) return", "if (true) return", "usage limit"],
	['return USAGE_LIMITS.has(name) ? "usage limit" : "error"', 'return "error"', "a spend limit is a usage limit"],
	['return null\n\treturn USAGE_LIMITS', 'return "error"\n\treturn USAGE_LIMITS', "an error that leaves the turn a success"],
	['why = (p.error && failure(p.error)) || "interrupted"', "why = null", "interrupted"],
	['return now - at >= 60_000 ?', "return true ?", "replaced: not idle"],
	['return ["unknown", `turn_aborted for', 'return ["idle", `turn_aborted for', "an abort reason not known"],
	['if (open()) Object.assign(out, { turn: "unknown"', 'if (false) Object.assign(out, { turn: "unknown"', "a kind the source does not have"],
	['if (!EVENTS.has(p.type)) { strange(`event_msg/${p.type}`); continue }', "", "a transient event is never written: unknown"],
	['!ITEMS.has(p.type)) strange', 'false) strange', "a response item it does not know"],
	['else if (!dead) strange("not JSON")', "", "a line that is not JSON after the end"],
	['else if (!dead) Object.assign(out, { turn: "unknown", why: "last line cut" })', "", "a whole line with no newline is cut too"],
	['return nothing("empty file", "none written")', 'return { ...nothing("empty file", "none written"), turn: "idle" }', "an empty file"],
	['head === "session_meta" ?', "true ?", "no session_meta: unknown"],
	['if (line.type === "compacted" && !out.counted) out.compacted = true', "", "compacted after the count: stale"],
	["positive(info.last_token_usage?.total_tokens)", "info.last_token_usage?.total_tokens", "a zero count is no count"],
	["tokens: full ? window :", "tokens: false ? window :", "a filled window reads full"],
	[" && total.input_tokens === 0 && total.output_tokens === 0", "", "a total that only equals the window is not filled"],
	['const main = limits.limit_id == null || limits.limit_id === "codex"', "const main = true", "the main bucket, not the newest"],
	["const over = reset !== null && now >= reset", "const over = false", "a window past its reset has no percent"],
	["const last = from === 0 || want >= maxBytes", "const last = true", "the turn line past the tail: found by growing"],
	['if (from !== 0 || more) Object.assign(out, { turn: "unknown"', 'if (from !== 0 || more) Object.assign(out, { turn: "idle"', "the turn line past the bound: unknown"],
	["const from = Math.max(0, size - want - 1)", "const from = Math.max(0, size - want)", "a chunk that begins on a line keeps it"],
	["found.push({ id: m[2] || m[1],", "found.push({ id: e.name,", "fileOf: by rollout id, not the name's local time"],
	["b.plain - a.plain", "a.plain - b.plain", "fileOf: the plain file over its compressed sibling"],
	["if (m && m[1] === sessionId) found.push", "if (m) found.push", "fileOf: none is null, never another session's"],
	['return none(e.code ===', 'if (found.length) return { path: found[0].path, why: null }\n\t\treturn none(e.code ===', "fileOf: a folder it cannot list is said"],
	['home = process.env.CODEX_HOME || join(homedir(), ".codex")', 'home = join("/nonexistent", ".codex")', "fileOf: the default home is CODEX_HOME"],
	// the ruling on old ends, and the fork's closing line
	['return before ? ["idle", `before this process: ${why}`] : ["failed", why]', 'return ["failed", why]', "a failed end before the process: idle"],
	["const before = old ||", "const before = false &&", "an interrupted end before the process: idle"],
	["(p.started_at + 1) * 1000 <= startedAt", "false", "a fork's closing line: the turn started before the process"],
	["(p.started_at + 1) * 1000 <= startedAt", "p.started_at * 1000 <= startedAt", "the same, started in the process's own second"],
	// 1
	["\n\t\t&& info.last_usage_includes_reasoning == null", "", "a recount after an overflow is not full"],
	// 2
	["const closes = (end, start) => anonymous(end) ||", "const closes = (end, start) => true ||", "the end of the turn before does not end the new one"],
	["|| (end.root_turn_id != null && end.root_turn_id === start.root_turn_id)", "", "a review's end closes its delegate's start, by the root"],
	["|| (end.turn_id != null && end.turn_id === start.turn_id)", "", "an end with no root, matched by its turn"],
	["const closes = (end, start) => anonymous(end) ||", "const closes = (end, start) =>", "an end with no id is believed"],
	["if (ends.some((e) => closes(e.p, p))) believe()", "if (ends.length && closes(ends[0].p, p)) believe()", "an end with no start of its own, the one above closed"],
	["if (!whole) out.more = true", "if (false) out.more = true", "the start past the tail is looked for"],
	["whole: from === 0 || want >= Math.min(startBytes, maxBytes)", "whole: from === 0", "no start in startBytes: the end is believed"],
	["if (kept) Object.assign(out, kept)", "", "no start in startBytes: the end is believed"],
	["startBytes = 1024 * 1024", "startBytes = 128 * 1024", "an idle agent, its end last, reads nothing more"],
	["startBytes = 1024 * 1024", "startBytes = 16 * 1024 * 1024", "and no further than 1 MiB"],
	// 3
	["startedAt != null && mtime < startedAt ?", "startedAt != null ?", "the same, the file written since the start"],
	["return at < startedAt } catch {}", "return true } catch {}", "the same, the line above written since the start"],
	['if (dead === null && !start) out.more = true\n\t\telse if (!dead) Object', 'if (false) out.more = true\n\t\telse if (!dead) Object', "a torn last line longer than the tail"],
	['if (dead === null && !start) out.more = true\n\t\t\telse if (!dead) strange', 'if (false) out.more = true\n\t\t\telse if (!dead) strange', "the line above a torn piece is past the tail"],
	["const dead = startedAt != null ? olderAbove(i) : false", "const dead = false", "a torn piece Codex closed with a newline"],
	["const dead = startedAt != null ? olderAbove(i) : false", "const dead = true", "the same, after a line of this process"],
	['try { const at = Date.parse(JSON.parse(lines[j]).timestamp); if (!Number.isNaN(at)) return at < startedAt } catch {}', "return Date.parse(JSON.parse(lines[j]).timestamp) < startedAt", "two torn pieces in a row"],
	// 4
	["now - at >= 60_000", "now - at > 60_000", "replaced a minute ago, nothing since: idle"],
	// 5
	["if (!counted && !compacted && from !== 0", "if (false && from !== 0", "a count past the tail is looked for"],
	["grow(figureBytes)", "grow(maxBytes)", "not past figureBytes, and said"],
	["figureBytes = 8 * 1024 * 1024", "figureBytes = 1024 * 1024", "the default finds a count 2 MB back"],
	['compacted ? "compacted, not counted yet"', 'compacted ? "none written"', "compacted and not counted yet"],
	[': counted || from === 0 ? "none written"', ': counted ? "none written"', "no count in the whole file: none written"],
	['if (line.type === "compacted" && !out.counted)', 'if (line.type === "compacted")', "a zero count after a compaction is none written"],
	// 6
	['if (out.turn === null && (p.type === "entered_review_mode"', 'if (false && (p.type === "entered_review_mode"', "a review announced: busy"],
	['p.type === "entered_review_mode" || (', 'false || (', "the same, in the old history mode"],
	['p.item?.type === "EnteredReviewMode"', 'p.item', "a review left is not one starting"],
	["if (stale) settle(", "if (false) settle(", "a review announced before the process: idle"],
	// 8
	["if (t > when) [best, when] = [f, t]", "", "fileOf: a failed revert, the old file written since"],
	["if (t > when)", "if (t >= when)", "fileOf: the reverted file of an edited prompt"],
	["if (!f.plain || f.id === found[0].id) continue", "if (f.id === found[0].id) continue", "fileOf: a compressed sibling written since does not count"],
	["(e.isSymbolicLink() && statSync(path).isDirectory())", "false", "fileOf: a linked day folder is followed"],
	["(e.isSymbolicLink() && statSync(path).isDirectory())", "(e.isSymbolicLink() && !!statSync(path, { throwIfNoEntry: false })?.isDirectory())", "fileOf: a link that leads nowhere is said"],
	// 9
	["if (main && figures) out.usage", "if (main) out.usage", "an empty bucket is passed over"],
	["usageOf(other || empty, now)", "usageOf(empty || other, now)", "another bucket's figures over an empty one"],
	["secondary: one(snapshot.secondary), at }", "secondary: one(snapshot.secondary) }", "a bucket with a figure is not"],
	// 11
	['if (!path) return nothing("no file yet", "none written")', "", "no path: no file yet"],
	// the review's survivors
	['const TURN = new Set([...STARTS, "task_complete", "turn_complete",', 'const TURN = new Set([...STARTS, "task_complete",', "the v2 name of an end is read"],
	['"turn_started", "turn_complete"])', '"turn_started"])', "the v2 name of an end is read"],
	['"api_key_spend_limit_exceeded", ', "", "an API key's spend limit"],
	['\n\t"organization_spend_limit_exceeded",', "\n\t", "an organization's"],
	[', "gateway_spend_limit_exceeded"', "", "a gateway's"],
	["i >= 0 && !out.more; i--", 'i >= 0 && !out.more && out.why !== "last line cut"; i--', "a cut line keeps the figures, and gives no time"],
	['turn: "unknown", why: "last line cut" })', 'turn: "unknown", why: "last line cut", at: 0 })', "a cut line keeps the figures, and gives no time"],
	["maxBytes = 16 * 1024 * 1024", "maxBytes = 128 * 1024", "the default reads 300 KB back for a turn line"],
	["now = Date.now()", "now = 0", "now is the clock: a window of 1970 is past"],
	["now >= reset", "now > reset", "a window past at its very reset"],
	["|| !isObject(line.payload)", "", "a payload that is no object"],
	// room above a late end
	["else if (roomAbove(ends.at(-1).i)) believe()", "else if (true) believe()", "the late end of the turn before, 900 to 1100 KB back: busy at every size"],
	["else if (roomAbove(ends.at(-1).i)) believe()", "else if (room === 0) believe()", "an idle agent, its end last, reads nothing more"],
	["want = Math.max(want + aboveBytes, figureBytes)", "want = want + aboveBytes", "a 600 KB line between the live start and the late end"],
	["want = Math.max(want + aboveBytes, figureBytes)", "want = figureBytes", "at the last bound too, the end with no room is read past"],
	["if (short) {", "if (short && !last) {", "at the last bound too, the end with no room is read past"],
	["from === 0 || further ?", "from === 0 || further || want >= maxBytes ?", "at the last bound too, the end with no room is read past"],
	["aboveBytes = 256 * 1024", "aboveBytes = 128 * 1024", "1 000 bytes less: read further"],
	["aboveBytes = 256 * 1024", "aboveBytes = 512 * 1024", "256 KiB of room above the end: it is believed"],
	["further = true; want", "want", "that read is made once"],
	["roomAbove(ends.at(-1).i)", "roomAbove(ends[0].i)", "two late ends: the room is asked above the older"],
	["room: from === 0 || further", "room: further", "an end with no start in a file read whole: read once"],
	// a review announced before an older turn's end
	["else if (!stale && ", "else if (false && ", "a review typed while a turn finishes: that end comes after"],
	["!stale && !quiet", "!quiet", "an announcement of before the process hides no later end"],
	["p.turn_id != null && !ends", "!ends", "an announcement with no turn_id is read as before"],
	["!ends.some((e) => closes(e.p, { turn_id: p.turn_id }))", "true", "that review's own end after them: idle"],
	["if (!ends.length) {", "if (false) {", "the same, in the old history mode"],
	// a dropped review, and the ends around it
	['else if (!quiet) settle(["busy", "review starting"], at)', 'else settle(quiet ? ["idle", "review announced, nothing followed"] : ["busy", "review starting"], at)', "at 61 s, still writing: busy"],
	["(ends[0]?.at ?? at) >= 60_000", "(ends[0]?.at ?? at) > 60_000", "60 s ago and nothing since: idle"],
	["(ends[0]?.at ?? at) >= 60_000", "(ends[0]?.at ?? at) >= 59_000", "a review announced 59 s ago: still starting"],
	["(ends[0]?.at ?? at)", "at", "59 s after the newest waiting end: still starting"],
	["(ends[0]?.at ?? at)", "(ends.at(-1)?.at ?? at)", "59 s after the newest waiting end: still starting"],
	["!stale && !quiet", "!stale", "60 s after it: the end is judged"],
	["!ends.some((e) => closes(e.p, { turn_id: p.turn_id }))", "!closes(ends[0].p, { turn_id: p.turn_id })", "the review's end before the older turn's"],
	["!ends.some((e) => closes(e.p, { turn_id: p.turn_id }))", "!ends.some((e) => e.p.turn_id === p.turn_id)", "an end with no id under an announcement ends it"],
	// fileOf says which
	['e.code === "ENOENT" && e.path === root ?', "false ?", "fileOf: none is null, never another session's"],
	['e.code === "ENOENT" && e.path === root ?', 'e.code === "ENOENT" ?', "fileOf: a link that leads nowhere is said"],
	['e.code === "ENOENT" && e.path === root ?', "e.path === root ?", "fileOf: a `sessions` that is no folder is said"],
	['if (!found.length) return none("no file yet")', 'if (!found.length) return none("folder not readable: none")', "fileOf: none is null, never another session's"],
	// the check's survivors
	["const anonymous = (end) => end.turn_id == null && ", "const anonymous = (end) => ", "an end with a turn_id and no root that matches nothing"],
	[" || isObject(limits.secondary)", "", "nor one with a figure in secondary only"],
	["figureBytes = 8 * 1024 * 1024", "figureBytes = 3 * 1024 * 1024", "the default finds a count 5 MB back"],
	["startBytes = 1024 * 1024", "startBytes = 512 * 1024", "the default looks 700 KB back for a start"],
]

async function main() {
	const red = []
	if (!process.argv.includes("--prove-red")) {
		const mod = await import(pathToFileURL(READER).href)
		for (const [name, src, run] of ALL) {
			const why = run(mod)
			if (why) red.push(`✗ ${name} (${src}): ${why}`)
		}
		// Every kind the writer keeps is in some case's lines: a list above that no fixture uses proves nothing.
		const seen = new Set(inert().concat(started(), done(), aborted("interrupted"), ev("entered_review_mode", {})).map((l) => JSON.parse(l)).flatMap((l) => [l.type, l.payload.type]))
		for (const k of [...Object.keys(KINDS), ...Object.keys(EVENTS), ...ITEMS]) if (!seen.has(k)) red.push(`✗ no fixture has the kind ${k}`)
		console.log(red.join("\n") || `codex-file: ${ALL.length} cases green, ${Object.keys(KINDS).length} line kinds, ${Object.keys(EVENTS).length} events, ${ITEMS.length} response items`)
		return red.length ? 1 : 0
	}
	const source = readFileSync(READER, "utf8")
	const copy = async (name, code) => { const p = join(TMP, `${name}.mjs`); writeFileSync(p, code); return import(pathToFileURL(p).href) }
	const whole = await copy("unmutated", source)
	for (const [i, [find, replace, target]] of MUTANTS.entries()) {
		const c = ALL.find((x) => x[0] === target)
		const count = source.split(find).length - 1
		if (!c) { red.push(`✗ mutant ${i + 1}: no case "${target}"`); continue }
		if (count !== 1) { red.push(`✗ mutant ${i + 1}: find matches ${count} times: ${find}`); continue }
		const before = c[2](whole)
		if (before) { red.push(`✗ mutant ${i + 1}: "${target}" is red without it: ${before}`); continue }
		// A mutant that does not load proves nothing: the import is outside the case's own run.
		const mod = await copy(`mutant-${i}`, source.replace(find, () => replace))
		let after
		try { after = c[2](mod) } catch (e) { red.push(`✗ mutant ${i + 1}: threw instead of answering wrongly: ${e.message}`); continue }
		if (!after) red.push(`✗ mutant ${i + 1} survives: "${target}" stays green`)
	}
	console.log(red.join("\n") || `codex-file --prove-red: ${MUTANTS.length} mutants, each reddens its case`)
	return red.length ? 1 : 0
}

let code = 2
try { code = await main() } catch (e) { console.error(e) } finally { rmSync(TMP, { recursive: true, force: true }) }
process.exit(code)
