/**
 * Claude Toolbox PORT JUDGE, `node bin/relay-due.mjs ...` against `toolbox relay-due ...`, and each export by a probe step
 * (test/port/core.mjs). The probes that write are given their clock.
 *
 *   node test/port-agree.mjs --tool relay-due
 */
import { join } from "node:path"
import { S, put, DIR, any } from "./core.mjs"
import { setup, PATH, CFG, AGENTS, call, USER } from "./hook.mjs"

const NOW = Math.floor(Date.now() / 60_000) * 60_000
const write = (rel, v) => (D) => put(D, rel, typeof v === "function" ? v(D) : v)
const probe = (fn, lines, more = {}) => ({ probe: fn, lines, ...more })
const P = (name, sc) => S(name, { config: CFG, ...sc, env: { PATH, ...(sc.env ?? {}) }, home: (H, D) => setup(H, D, sc) })
const t = (...lines) => [USER, ...lines].join("\n") + "\n"
const cfg = (more) => ({ ...CFG, ...more })
const rec = (more = {}) => (D) => ({ transcript: join(D, "t.jsonl"), armed_at: "2026-05-28T10:00:00.000Z", relayed: null, relay_pid: 999999999, ...more })

// ── the command line ─────────────────────────────────────────────────────────────────────────────────────────────────
const ask = (agent = "app", file = "t.jsonl") => [agent, file]
const CLI = [
	P("cli: help and missing words", { steps: [["--help"], ["app", "--help"], [], ["app"], ["", "x"], ["app", ""]] }),
	P("cli: over its threshold", { files: { "t.jsonl": t(call(200_000)) }, steps: [ask(), ask("web"), ask("nobody")] }),
	P("cli: under", { files: { "t.jsonl": t(call(149_999)) }, steps: [ask(), ask("app", "nowhere.jsonl")] }),
	P("cli: from a folder below", { files: { "app/t.jsonl": t(call(200_000)) }, steps: [{ args: ask(), in: "app" }] }),
	P("cli: no project here", { config: null, steps: [ask()] }),
	P("cli: a config that does not parse", { config: "{", steps: [ask()] }),
	P("cli: a relay armed", { files: { "t.jsonl": t(call(200_000)) }, after: write(".comm/relay/app.json", (D) => ({ ...rec({ armed_at: new Date(NOW + 3_600_000).toISOString() })(D), transcript: "t.jsonl" })), steps: [ask()] }),
	P("cli: TOOLBOX_BIN names the bus", { files: { "t.jsonl": t(call(200_000)) }, env: {}, steps: [{ args: ask(), env: { TOOLBOX_BIN: "$D/elsewhere" } }] }),
]

// ── the exports ──────────────────────────────────────────────────────────────────────────────────────────────────────
const LINES = {
	plain: t(call(1000), call(2000)),
	"three parts": t(JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 5, cache_read_input_tokens: 70, cache_creation_input_tokens: 900 } } })),
	"texts for numbers": t(JSON.stringify({ type: "assistant", message: { usage: { input_tokens: "5", cache_read_input_tokens: 7 } } })),
	"lists and objects for numbers": t(JSON.stringify({ type: "assistant", message: { usage: { input_tokens: [], cache_read_input_tokens: {}, cache_creation_input_tokens: true } } })),
	"empty usage": t(JSON.stringify({ type: "assistant", message: { usage: {} } })),
	"usage of nothing": t(call(3), JSON.stringify({ type: "assistant", message: { usage: 0 } }), JSON.stringify({ type: "assistant" }), "null", '"assistant"', '["assistant"]'),
	"a sub-agent's last": t(call(3), call(9, { isSidechain: true })),
	"a sub-agent's mark that is no boolean": t(call(3), call(9, { isSidechain: 0 }), call(11, { isSidechain: "no" })),
	"cut mid-line": `${call(3)}\n{"type":"assistant","message":{"usage":{"input_tokens":5`,
	"carriage returns": `${call(3)}\r\n${call(4)}\r\n`,
	"a long line of signs": `${call(77)}\n${JSON.stringify({ type: "user", pad: "é\u{1F600}\u2028".repeat(3000) })}\n`,
	"nothing": "", "a newline": "\n", "one line, no newline": call(42), "no call": t(USER),
}
const TAILS = [1, 7, 64, 100, 1000, 4096]
const agents = ["app", "web", "x"]
const RELAYS = [null, 0, "x", {}, [], { app: {} }, { app: { at: 0 } }, { app: { at: -5 } }, { app: { at: "5" } }, { app: { at: 5 } }, { app: 7, "*": { at: 5 } }, { app: [], "*": { at: 5 } }, { app: { say: 1 }, "*": { at: 6 } }, { app: { at: null }, "*": { at: 6 } }, { "*": 5 }, { "*": [] }, { "*": { at: 1e21 } }, [{ at: 5 }], { app: "text", "*": { at: 9 } }]
const PROGRAMS = [undefined, { app: "codex" }, { app: 5 }, "codex", "claude", { "*": "codex" }]
const thresholds = [...RELAYS.flatMap((relay) => agents.map((a) => [{ relay }, a])), ...PROGRAMS.flatMap((program) => agents.map((a) => [{ program, relay: { "*": { at: 8 } } }, a])), [null, "app"], [0, "app"]]
const ARMED = [
	[null, "/t"], [0, "/t"], ["x", "/t"], [{}, "/t"], [{ transcript: "/t" }, "/t"],
	...[{}, { relayed: "x" }, { relayed: false }, { relayed: undefined }, { ended_at: "x" }, { ended_at: 0 }, { transcript: "/u" }, { transcript: 5 }, { armed_at: new Date(NOW - 299_999).toISOString() },
		{ armed_at: new Date(NOW - 300_000).toISOString() }, { armed_at: new Date(NOW + 1e9).toISOString() }, { armed_at: 2020 }, { armed_at: null }, { armed_at: ["2099-01-01"] }, { relay_pid: 0 }, { relay_pid: "self" }, { relay_pid: 1 }]
		.map((more) => [{ transcript: "/t", armed_at: "2026-05-28T10:00:00.000Z", relayed: null, relay_pid: 999999999, ...more }, "/t", NOW]),
]
const AGENT_CFG = [CFG, cfg({ agents: { ...AGENTS, two: "app" } }), cfg({ agents: { app: "./app/", x: "app/sub" } }), cfg({ agents: {} }), {}, null]
const who = (agentRoot, c = CFG) => [{ root: "$D", cfg: c, agentRoot, bus: "$D/.comm/bin/comm.mjs" }]
const ASKS = AGENT_CFG.flatMap((c) => ["$D/app", "$D", "$D/web", "$D/nowhere"].map((r) => who(r, c)))
const declared = (name) => probe("agentOf", [who("$D/app"), who("$D/web"), who("$D/nowhere")], { env: { CLAUDE_COMM_AGENT: name } })
const d = (more = {}, ctx = {}) => [{ root: "$D", cfg: CFG, agent: "app", payload: { transcript_path: "$D/t.jsonl", ...ctx }, relayBin: "$D/.comm/bin/relay.mjs", now: NOW, ...more }]
const both = (name, files, lines, more = {}) => P(name, { files, ...more, steps: [probe("notice", lines), probe("due", lines), probe("notice", lines), probe("due", lines)] })
const HANDOFFS = [{ file: "a/H.md" }, { file: "  H\u00a0", how: " do it " }, { file: "" }, { file: "  " }, { file: 5 }, { how: "x" }, { file: "H", how: "a\nb" }, { file: "H", how: "a\r" }, { file: "H", how: "x".repeat(199) + "\u{1F600}y" }, { file: "H", how: "   " }, { file: "H", how: 7 }, "x", null, []]
const EXPORTS = [
	...Object.entries(LINES).map(([what, text]) => S(`lastContext: ${what}`, { files: { "t.jsonl": text }, steps: [probe("lastContext", [["$D/t.jsonl"], ...TAILS.map((n) => ["$D/t.jsonl", n])])] })),
	S("lastContext: no file, a folder, no name", { files: { "d/x": "x" }, steps: [probe("lastContext", [["$D/nowhere"], ["$D/d"], [""]])] }),
	S("thresholdOf", { steps: [probe("thresholdOf", thresholds)] }),
	S("armedFor", { steps: [probe("armedFor", ARMED)] }),
	P("agentOf", { steps: [probe("agentOf", ASKS)] }),
	P("agentOf, declared", { steps: ["leader", "web", " app\u00a0", "nobody", "constructor", "   "].map(declared) }),
	P("agentOf, declared inside a nearer project", { files: { "app/.comm/config.json": CFG }, steps: [declared("web")] }),
	P("agentOf, a folder that is no text", { steps: [probe("agentOf", [who("$D/app", cfg({ agents: { x: 5 } }))])] }),
	both("due and notice: over, step by step", { "t.jsonl": t(call(200_000)) }, [d()]),
	both("due and notice: writing nothing", { "t.jsonl": t(call(200_000)) }, [d({ mark: false })]),
	both("due and notice: a turn already held", { "t.jsonl": t(call(200_000)) }, [d({}, { stop_hook_active: true }), d({}, { stop_hook_active: 0 })]),
	both("due and notice: why not", { "t.jsonl": t(call(100)) }, [d(), d({ agent: "web" }), d({ cfg: cfg({ program: { app: "codex" } }) }), d({ cfg: cfg({ program: { app: 5 } }) }), d({ cfg: cfg({ program: { web: "codex" } }), agent: "web" }), d({ cfg: null }),
		d({ payload: null }), d({ payload: {} }), d({ payload: { transcript_path: 5 } }), d({}, { transcript_path: "" }), d({}, { transcript_path: "$D/none" })]),
	both("due and notice: around the threshold", { "149999.jsonl": t(call(149_999)), "150000.jsonl": t(call(150_000)), "174999.jsonl": t(call(174_999)), "texts.jsonl": t(JSON.stringify({ type: "assistant", message: { usage: { input_tokens: "200000" } } })) },
		["149999", "150000", "174999", "texts"].map((n) => d({}, { transcript_path: `$D/${n}.jsonl` }))),
	...[["told at a step that is a text", { step: "900000", notice: "x" }], ["told under this step", { step: 150_000, notice: 174_999 }], ["told, steps that are lists", { step: [], notice: {} }], ["told of nothing", {}]].map(([what, more]) =>
		both(`due and notice: ${what}`, { "t.jsonl": t(call(200_000)) }, [d()], { after: write(".comm/relay/app.due.json", (D) => ({ transcript: join(D, "t.jsonl"), other: "kept", "7": 1, ...more })) })),
	both("due and notice: a due that is a list", { "t.jsonl": t(call(200_000)), ".comm/relay/app.due.json": "[1]" }, [d()]),
	both("due and notice: armed", { "t.jsonl": t(call(200_000)) }, [d()], { after: write(".comm/relay/app.json", rec({ armed_at: new Date(NOW - 1000).toISOString() })) }),
	both("due and notice: the record is a pipe's worth of nothing", { "t.jsonl": t(call(200_000)), ".comm/relay/app.json": "{" }, [d()]),
	both("due and notice: the folder cannot be made", { "t.jsonl": t(call(200_000)), ".comm/relay": "x" }, [d()]),
	both("due and notice: the due file is a folder", { "t.jsonl": t(call(200_000)), ".comm/relay/app.due.json": DIR }, [d()]),
	...HANDOFFS.map((handoff, i) => both(`due and notice: handoff ${i}`, { "t.jsonl": t(call(200_000)) }, [d({ cfg: cfg({ relay: { app: { at: 150_000, handoff } } }), mark: false, relayBin: i % 2 ? "rel/relay.mjs" : "$D/a/../b//relay.mjs" })])),
]

const SCENARIOS = [...CLI, ...EXPORTS,
	P("cli: removed cwd before finding the project", { steps: [{ args: ask("app", "$D/t.jsonl"), gone: true }],
		shows: [/ENOENT: process\.cwd failed .*uv_cwd/] }),
]

const CONTROLS = [
	{ name: "swaps one word of the answer", body: '"$REAL" "$@" > "$0.out"; code=$?; sed "s/RELAY SOON/RELAY LATER/" "$0.out"; exit $code', scenario: "cli: over its threshold", red: /stdout/ },
	{ name: "leaves a file undone", body: '"$REAL" "$@"; code=$?; rm -f .comm/relay/app.due.json; exit $code', scenario: "due and notice: over, step by step", red: /only Node/ },
	{ name: "answers one probe wrong", body: '"$REAL" "$@" | sed "s/false/true/"', scenario: "armedFor", red: /stdout/ },
]

// Node adds what it received to its refusal of a path that is no text; nobody reads it but a probe.
const received = (t) => t.replace(/(must be of type string)\. Received [^"\\]*(?:\([^)]*\))?/g, "$1")

// ── the random mix: a transcript, a record, what was told ────────────────────────────────────────────────────────────
const mixed = (rnd) => {
	const tokens = () => any(rnd, [0, 149_999, 150_000, 175_000, 190_000, 1_000_000])
	const lines = Array.from({ length: Math.floor(rnd() * 6) }, () => any(rnd, [() => call(tokens()), () => call(tokens(), { isSidechain: true }), () => USER, () => "{", () => JSON.stringify({ type: "user", pad: "x\u{1F600}".repeat(Math.floor(rnd() * 400)) })])())
	const files = { "t.jsonl": lines.join("\n") + (rnd() < 0.5 ? "\n" : "") }
	const after = []
	if (rnd() < 0.4) { const step = any(rnd, [150_000, 175_000, 200_000]), mine = rnd() < 0.8; after.push(write(".comm/relay/app.due.json", (D) => ({ transcript: mine ? join(D, "t.jsonl") : "/u", step, notice: step - 25_000 }))) }
	if (rnd() < 0.3) { const more = any(rnd, [{}, { armed_at: new Date(NOW + 3_600_000).toISOString() }, { relayed: "x" }]); after.push(write(".comm/relay/app.json", rec(more))) }
	const line = () => d({ mark: rnd() < 0.8 }, rnd() < 0.15 ? { stop_hook_active: true } : {})
	return P("mixed", { files, after, steps: [
		["app", "t.jsonl"], probe("lastContext", [["$D/t.jsonl", any(rnd, TAILS)]]),
		...Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => probe(any(rnd, ["due", "notice"]), [line()])),
	] })
}

export const tool = { word: "relay-due", script: "relay-due.mjs", smooth: received, coverControl: "due and notice: why not", scenarios: SCENARIOS, controls: CONTROLS, mixed }
