/**
 * The arms of bin/codex-file.mjs, on files written here in the shape Codex's serialiser gives them (0.180.0; `file:line`
 * under its codex-rs/). No real Codex file was read: these prove the reader against the SOURCE, not against the program.
 *
 *   node test/codex-file.mjs              the table
 *   node test/codex-file.mjs --prove-red  one mutant of the reader per guard, each reddening the case it names
 *
 * Writes only under a temp folder of its own. CODEX_HOME points there before any call: ~/.codex is never a default.
 */
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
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
const started = (s = 0) => ev("task_started", { turn_id: "t1", root_turn_id: "t1", started_at: at(s) / 1000, model_context_window: 272000, collaboration_mode_kind: "default" }, s)
const done = (error, s = 1) => ev("task_complete", { root_turn_id: "t1", turn_id: "t1", last_agent_message: "ok", ...(error && { error }), completed_at: at(s) / 1000 }, s)
const aborted = (reason, error, s = 1) => ev("turn_aborted", { root_turn_id: "t1", turn_id: "t1", reason, ...(error && { error }) }, s)
const err = (info) => ({ message: "m", codex_error_info: info })

const use = (total, input = total, output = 0) => ({ input_tokens: input, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: output, reasoning_output_tokens: 0, total_tokens: total })
const info = (last, total = use(5000, 4000, 1000), window = 272000) => ({ total_token_usage: total, last_token_usage: use(last), model_context_window: window })
const win = (used_percent, resets_at = at(3600) / 1000) => ({ used_percent, window_minutes: 300, resets_at })
const limits = (primary, secondary = null, limit_id = "codex") => ({ limit_id, limit_name: null, primary, secondary, credits: null, individual_limit: null, spend_control_reached: null, plan_type: "plus", rate_limit_reached_type: null })
const tokens = (i, r = null, s = 0) => ev("token_count", { info: i, rate_limits: r }, s)
const compacted = (s = 0) => line("compacted", { message: "", replacement_history: [] }, s)
const item = (type) => line("response_item", { type })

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
	...Object.keys(EVENTS).filter((k) => !/^(task_|turn_)/.test(k)).map((k) => ev(k, k === "token_count" ? { info: null, rate_limits: null } : {})),
]

// ── the table ───────────────────────────────────────────────────────────────
const file = (name, text) => { const p = join(TMP, `${name}.jsonl`); writeFileSync(p, text); return p }
const text = (lines) => lines.map((l) => l + "\n").join("")
let n = 0
const read = (mod, lines, opts, raw) => mod.readSession(file(`c${n++}`, raw ?? text(lines)), { now: at(10), ...opts })

const W = "core/src/tasks/mod.rs:1033"
const A = "core/src/tasks/mod.rs:1322"
const S = "core/src/session/mod.rs:2975"
const C = "core/src/session/mod.rs:6765"
const E = "core/src/session/mod.rs:3041"
const before = [meta(), started()]
// The tail alone: exactly the bytes of these lines.
const bytes = (lines) => Buffer.byteLength(text(lines))
const filler = () => line("response_item", { type: "message", content: "x".repeat(3000) })

// [name, source, lines, expected, options, raw text]
const CASES = [
	["complete: idle", W, [...before, done()], { turn: "idle", why: null, at: at(1), unknown: [] }],
	["a start after it: busy", S, [...before, done(), started(2)], { turn: "busy", at: at(2) }],
	["a start older than the process: idle", S, before, { turn: "idle", why: "turn older than the process" }, { startedAt: at(5) }],
	["a start newer than the process: busy", S, before, { turn: "busy" }, { startedAt: at(-5) }],
	["the v2 names are read", "protocol/src/protocol.rs:1595", [meta(), done(), ev("turn_started", {}, 2)], { turn: "busy" }],
	["usage limit", `${W}, ${E}`, [...before, done(err("usage_limit_exceeded"))], { turn: "failed", why: "usage limit" }],
	["a spend limit is a usage limit", "protocol/src/protocol.rs:2148", [...before, done(err("project_spend_limit_exceeded"))], { turn: "failed", why: "usage limit" }],
	["another error", `${W}, ${E}`, [...before, done(err("server_overloaded"))], { turn: "failed", why: "error" }],
	["an error with a payload", "protocol/src/codex_error_info.rs:19", [...before, done(err({ http_connection_failed: { http_status_code: 500 } }))], { turn: "failed", why: "error" }],
	["an error with no class", "protocol/src/protocol.rs:2418", [...before, done({ message: "m", codex_error_info: null })], { turn: "failed", why: "error" }],
	["an error that leaves the turn a success", "protocol/src/protocol.rs:2160", [...before, done(err("thread_rollback_failed"))], { turn: "idle" }],
	["the same, with a payload", "protocol/src/protocol.rs:2160", [...before, done(err({ active_turn_not_steerable: { turn_kind: "review" } }))], { turn: "idle" }],
	["interrupted", A, [...before, aborted("interrupted")], { turn: "failed", why: "interrupted" }],
	["interrupted by a usage limit", "core/src/session/extension_interruption.rs:135", [...before, aborted("interrupted", err("usage_limit_exceeded"))], { turn: "failed", why: "usage limit" }],
	["budget limited", "protocol/src/protocol.rs:4844", [...before, aborted("budget_limited")], { turn: "failed", why: "budget limit" }],
	["review ended: idle", "protocol/src/protocol.rs:4844", [...before, aborted("review_ended")], { turn: "idle", why: null }],
	["replaced: not idle", "core/src/tasks/mod.rs:239", [...before, aborted("replaced")], { turn: "unknown", why: "turn replaced, the next one not written yet" }],
	["replaced before the process: idle", "core/src/tasks/mod.rs:239", [...before, aborted("replaced")], { turn: "idle" }, { startedAt: at(5) }],
	["an abort reason not known", "protocol/src/protocol.rs:4844", [...before, aborted("melted")], { turn: "unknown" }],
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
		{ tokens: 1234, window: 272000, usage: { limit: "codex", primary: { percent: 12.5, reset: at(3600), minutes: 300 }, secondary: { percent: 40, reset: at(3600), minutes: 300 } } }],
	["no token_count: null", C, [...before, done()], { tokens: null, window: null, usage: null }],
	["info null: from the line before", "protocol/src/protocol.rs:2761", [...before, tokens(info(1234)), tokens(null, limits(win(1)))], { tokens: 1234, window: 272000 }],
	["rate_limits null: from the line before", "core/src/session/guardian_checkpoint.rs:63", [...before, tokens(info(1), limits(win(7))), tokens(info(2))],
		{ tokens: 2, usage: { limit: "codex", primary: { percent: 7, reset: at(3600), minutes: 300 }, secondary: null } }],
	["a zero count is no count", C, [...before, tokens(info(900)), tokens(info(0))], { tokens: null, window: 272000 }],
	["a filled window reads full", "protocol/src/protocol.rs:2732", [...before, tokens(info(0, use(272000, 0)))], { tokens: 272000 }],
	["a total that only equals the window is not filled", "protocol/src/protocol.rs:2732", [...before, tokens(info(700, use(272000, 271000, 1000)))], { tokens: 700 }],
	["compacted after the count: stale", `${P}:55`, [...before, tokens(info(200000)), compacted(), done()], { tokens: null, window: 272000 }],
	["a count after compaction", "core/src/compact.rs:493", [...before, tokens(info(200000)), compacted(), tokens(info(3000))], { tokens: 3000 }],
	["the main bucket, not the newest", "codex-api/src/rate_limits.rs:28", [...before, tokens(null, limits(win(11))), tokens(null, limits(win(99), null, "codex_other"))],
		{ usage: { limit: "codex", primary: { percent: 11, reset: at(3600), minutes: 300 }, secondary: null } }],
	["only another bucket: named", "codex-api/src/rate_limits.rs:28", [...before, tokens(null, limits(win(99), null, "codex_other"))],
		{ usage: { limit: "codex_other", primary: { percent: 99, reset: at(3600), minutes: 300 }, secondary: null } }],
	["a window past its reset has no percent", "protocol/src/protocol.rs:2810", [...before, tokens(null, limits(win(90, at(5) / 1000)))],
		{ usage: { limit: "codex", primary: { percent: null, reset: at(5), minutes: 300 }, secondary: null } }],

	["the turn line past the tail: found by growing", S, [meta(), started(), filler(), filler()], { turn: "busy" }, { tailBytes: 256 }],
	["the turn line past the bound: unknown", S, [meta(), started(), filler(), filler()], { turn: "unknown", why: "no turn line in the last 4000 bytes" }, { tailBytes: 256, maxBytes: 4000 }],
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
function home(name, files) {
	const h = join(TMP, `home-${n++}-${name}`)
	for (const f of files) {
		mkdirSync(dirname(join(h, "sessions", f)), { recursive: true })
		writeFileSync(join(h, "sessions", f), "")
	}
	return h
}
const roll = (day, time, ids, z = "") => `2026/12/${day}/rollout-2026-12-${day}T${time}-${ids}.jsonl${z}`
const looks = (mod, h, want) => {
	const got = mod.fileOf(SID, h)
	const full = want && join(h, "sessions", want)
	return got === full ? "" : `${got}, wanted ${full}`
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
	["fileOf: a folder it cannot list is null", "rollout/src/recorder.rs:1864", (m) => {
		const h = home("locked", [roll("26", "09-00-00", SID), roll("27", "09-00-00", `${SID}_${R}`)])
		const d = join(h, "sessions", "2026/12/27")
		chmodSync(d, 0)
		try { return looks(m, h, null) } finally { chmodSync(d, 0o755) }
	}],
	["fileOf: the default home is CODEX_HOME", "utils/home-dir/src/lib.rs:6", (m) => {
		const f = join(process.env.CODEX_HOME, "sessions", roll("27", "09-00-00", SID))
		mkdirSync(dirname(f), { recursive: true })
		writeFileSync(f, "")
		return m.fileOf(SID) === f ? "" : `${m.fileOf(SID)}, wanted ${f}`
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
	["const old = startedAt != null && at < startedAt", "const old = false", "a start older than the process: idle"],
	["const old = startedAt != null && at < startedAt", "const old = startedAt != null", "a start newer than the process: busy"],
	['return why ? ["failed", why] : ["idle", null]', 'return ["idle", null]', "usage limit"],
	['return USAGE_LIMITS.has(name) ? "usage limit" : "error"', 'return "error"', "a spend limit is a usage limit"],
	['return null\n\treturn USAGE_LIMITS', 'return "error"\n\treturn USAGE_LIMITS', "an error that leaves the turn a success"],
	['return ["failed", (p.error && failure(p.error)) || "interrupted"]', 'return ["idle", null]', "interrupted"],
	['return old ? ["idle", "turn older than the process"] : ["unknown", "turn replaced', 'return ["idle", "turn replaced', "replaced: not idle"],
	['return ["unknown", `turn_aborted for', 'return ["idle", `turn_aborted for', "an abort reason not known"],
	['if (out.turn === null) Object.assign(out, { turn: "unknown"', 'if (false) Object.assign(out, { turn: "unknown"', "a kind the source does not have"],
	['if (!EVENTS.has(p.type)) { strange(`event_msg/${p.type}`); continue }', "", "a transient event is never written: unknown"],
	['!ITEMS.has(p.type)) strange', 'false) strange', "a response item it does not know"],
	['try { line = JSON.parse(lines[i]) } catch { strange("not JSON"); continue }', "try { line = JSON.parse(lines[i]) } catch { continue }", "a line that is not JSON after the end"],
	['if (cut) return', "if (false) return", "a whole line with no newline is cut too"],
	['if (size === 0) return nothing("empty file")', 'if (size === 0) return { ...nothing("empty file"), turn: "idle" }', "an empty file"],
	['return head === "session_meta" ?', "return true ?", "no session_meta: unknown"],
	['if (line.type === "compacted") tokensKnown = true', "", "compacted after the count: stale"],
	["positive(info.last_token_usage?.total_tokens)", "info.last_token_usage?.total_tokens", "a zero count is no count"],
	["tokens: full ? window :", "tokens: false ? window :", "a filled window reads full"],
	[" && total.input_tokens === 0 && total.output_tokens === 0", "", "a total that only equals the window is not filled"],
	['if (p.rate_limits.limit_id == null || p.rate_limits.limit_id === "codex")', "if (true)", "the main bucket, not the newest"],
	["const over = reset !== null && now >= reset", "const over = false", "a window past its reset has no percent"],
	["if (want >= maxBytes) return", "if (true) return", "the turn line past the tail: found by growing"],
	["if (want >= maxBytes) return", 'if (want >= maxBytes) return { ...out, turn: "idle" }; if (0) return', "the turn line past the bound: unknown"],
	["const from = Math.max(0, size - want - 1)", "const from = Math.max(0, size - want)", "a chunk that begins on a line keeps it"],
	["const key = `${m[2] || m[1]}", "const key = `${e.name}", "fileOf: by rollout id, not the name's local time"],
	['${m[3] ? "0" : "1"}', '${m[3] ? "1" : "0"}', "fileOf: the plain file over its compressed sibling"],
	["if (!m || m[1] !== sessionId) continue", "if (!m) continue", "fileOf: none is null, never another session's"],
	["try { walk(join(home, \"sessions\"), 0) } catch { return null }", "try { walk(join(home, \"sessions\"), 0) } catch {}", "fileOf: a folder it cannot list is null"],
	["home = process.env.CODEX_HOME || join(homedir(), \".codex\")", "home = join(\"/nonexistent\", \".codex\")", "fileOf: the default home is CODEX_HOME"],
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
		const seen = new Set(inert().concat(started(), done(), aborted("interrupted")).map((l) => JSON.parse(l)).flatMap((l) => [l.type, l.payload.type]))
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
