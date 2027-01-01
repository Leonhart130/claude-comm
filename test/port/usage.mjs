/**
 * Claude Toolbox PORT JUDGE, `node bin/usage.mjs ...` against `toolbox usage ...`, and each export by a probe step
 * (test/port/core.mjs). The reading, the notes and the marks are all in the project's throwaway runtime folder
 * ($D/.run) and HOME: the machine's own reading is never read nor written. The probes that write or answer with a time are
 * given their clock.
 *
 *   node test/port-agree.mjs --tool usage
 */
import { mkdirSync, chmodSync, unlinkSync } from "node:fs"
import { join } from "node:path"
import { S, put, DIR, mode, any, random } from "./core.mjs"
import { setup, PATH, CFG, AGENTS } from "./hook.mjs"

const NOW = Math.floor(Date.now() / 60_000) * 60_000
const FILE = ".run/claude-comm/usage.json"
const write = (rel, v) => (D) => put(D, rel, typeof v === "function" ? v(D) : v)
const win = (pct, resets = 1_900_000_000) => ({ pct, resets_at: resets })
const R = (more = {}) => ({ v: 1, at: NOW - 600_000, five_hour: win(10.5), seven_day: win(20, 1_900_500_000), session: "sess-0123456789", project: "/p/q", ...more })
const file = (v) => write(FILE, v)
const OURS = { statusLine: { type: "command", command: 'node "$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs" statusline' } }
const probe = (fn, lines, more = {}) => ({ probe: fn, lines, ...more })
/** A project with the bus beside it: `check` sends a message to the leader. */
const P = (name, sc) => S(name, { config: CFG, ...sc, env: { PATH, ...(sc.env ?? {}) }, home: (H, D) => setup(H, D, sc) })

// ── the command line ─────────────────────────────────────────────────────────────────────────────────────────────────
const cli = [[], ["--json"]]
const READINGS = [
	["a plain one", R()], ["of no project", R({ project: "" })], ["of a project that is a list", R({ project: ["a", "b"] })], ["with no session", R({ session: 5 })],
	["resets today", R({ five_hour: win(99.5, NOW / 1000 + 60) })], ["resets in the past, a window of no reset", R({ five_hour: win(3, 1_700_000_000), seven_day: { pct: 4 } })],
	["one window", R({ seven_day: null })], ["no window", R({ five_hour: 0, seven_day: "" })], ["percentages that are no numbers", R({ five_hour: { pct: "12.5" }, seven_day: { pct: [], resets_at: "x" } })],
	["dated by requests", R({ unkeyed: true })], ["two hours old", R({ at: NOW - 7_200_000 })], ["a minute old", R({ at: NOW - 60_000 })],
]
const undated = (more = {}) => write(".run/claude-comm/usage-undated.json", { at: NOW - 120_000, why: "no prompt_cache in its input", session: "abcdefghij", project: "/x/proj", ...more })
const CLI = [
	S("usage: no reading", { steps: cli }),
	S("usage: --help anywhere", { steps: [["--help"], ["--json", "--help"], ["x", "--help"]] }),
	S("usage: a word it does not know", { home: (H, D) => file(R())(D), steps: [["x", "y"]] }),
	...READINGS.map(([what, r]) => S(`usage: ${what}`, { home: (H, D) => file(r)(D), steps: cli })),
	...[["broken", "{"], ["null", "null"], ["of another version", R({ v: "1" })], ["with no date", R({ at: null })], ["nested too deep", `{"v":1,"at":1,"x":${"[".repeat(9000)}${"]".repeat(9000)}}`]].map(([what, r]) =>
		S(`usage: a file ${what}`, { home: (H, D) => put(D, FILE, typeof r === "string" ? r : JSON.stringify(r)), steps: cli })),
	S("usage: none, and a bar with no date", { home: (H, D) => undated()(D), steps: cli }),
	S("usage: none, a bar with no date and no project, long ago", { home: (H, D) => undated({ at: NOW - 2_000_000, project: null })(D), steps: cli }),
	S("usage: old, and a bar with no date", { home: (H, D) => { file(R({ at: NOW - 7_200_000 }))(D); undated({ session: 5, project: "" })(D) }, steps: cli }),
	S("usage: a note whose project is a number", { home: (H, D) => undated({ project: 5 })(D), steps: cli }),
	S("usage: the file is a folder", { files: { [FILE]: DIR }, steps: cli }),
	S("usage: where XDG says", { env: { CLAUDE_COMM_RUNTIME: null, XDG_RUNTIME_DIR: "$D/xdg" }, home: (H, D) => put(D, "xdg/claude-comm/usage.json", R()), steps: cli }),
]

// ── the exports ──────────────────────────────────────────────────────────────────────────────────────────────────────
const U = [null, 0, 5, "x", true, [], {}, { session: 80 }, { week: 90, session: "x" }, { session: 80, week: 90, agents: { app: { week: 10 } } }, { agents: { app: [] }, session: 1 }, { agents: 5, week: 2 },
	{ agents: { app: { session: null, week: 1e21 } }, session: 3 }, { agents: [{ session: 4 }], session: 5 }, [1, 2]]
const SETTINGS = [null, {}, { command: "" }, OURS.statusLine, { command: "x .claude/comm-hook.mjs statusline" }, { command: ".claude/comm-hook.mjs statuslines" }, { command: ".claude/comm-hook.mjs  statusline" },
	{ command: "a .claude/comm-hook.mjs\" statusline; b" }, { command: ["node .claude/comm-hook.mjs statusline"] }, { command: 5 }, "x", 0, [], { command: ".claude/comm-hook.mjs statusline_" }, { command: "é.claude/comm-hook.mjs statusline é" }]
const FEEDS = [["ours", OURS, undefined], ["nothing", undefined, undefined], ["ours, hidden by one's own", OURS, { statusLine: { command: "mine" } }], ["ours beside a local with none", OURS, {}],
	["ours in the local one", { statusLine: 5 }, OURS], ["a local that does not parse", OURS, "{"], ["settings that are null", "null", undefined]]
const CONFIGS = [CFG, { ...CFG, program: { app: "codex" } }, { ...CFG, program: { app: 5 } }, { ...CFG, usage: {} }, { ...CFG, usage: { session: 50 } }, null]
const GATE = [
	R(), R({ at: NOW - 1_800_001 }), R({ at: NOW - 1_800_000 }), R({ at: NOW + 60_001 }), R({ at: NOW + 60_000 }), R({ five_hour: win(85) }), R({ five_hour: win(84.999) }), R({ seven_day: win(93) }),
	R({ seven_day: win(99, NOW / 1000 - 1) }), R({ seven_day: win(99, NOW / 1000 + 1) }), R({ five_hour: null }), R({ seven_day: null }), R({ five_hour: null, seven_day: null }),
	R({ seven_day: { pct: "x" } }), R({ five_hour: { pct: 99 } }), R({ unkeyed: true }), R({ seven_day: win(99, 0) }), null, 0, false, {},
]
const gates = CONFIGS.flatMap((c, i) => (i ? [R(), R({ five_hour: win(99) }), null] : GATE).map((r) => [c, "app", NOW, r]))
const input = (five, week, more = {}) => JSON.stringify({ session_id: "s", rate_limits: { five_hour: { used_percentage: five, resets_at: 1_900_000_000 }, seven_day: { used_percentage: week, resets_at: 1_900_500_000 } }, ...more })
const cache = (ago, more = {}) => ({ prompt_cache: { ttl: "5m", expires_at: (NOW - ago) / 1000 + 300, ...more } })
const at = { project: "$D" }
const bars = (name, lines, more = {}) => S(name, { ...more, steps: [probe("statusline", lines, { under: 1 }), probe("read", [[]]), probe("undatedNote", [[NOW]])] })
const STATUS = [
	bars("bar: written, then the same again", [[input(10.5, 20, cache(600_000)), NOW - 30_000, at], [input(10.5, 20, cache(600_000)), NOW, at]]),
	bars("bar: a minute later, and changed", [[input(10, 20, cache(600_000)), NOW, at], [input(10, 20, cache(540_001)), NOW, at], [input(10, 20, cache(540_000)), NOW, at], [input(11, 20, cache(539_000)), NOW, at]]),
	bars("bar: its values moved with no date of its own", [[input(10, 20), NOW - 100_000, at], [input(10, 20), NOW - 80_000, at], [input(12, 20), NOW - 50_000, at], [input(12, 20), NOW, at], [input(12, 21), NOW + 1, at]]),
	bars("bar: moved, and the request older than the previous bar", [[input(10, 20, cache(900_000)), NOW - 100_000, at], [input(50, 20, cache(900_000)), NOW, at]]),
	bars("bar: moved, and a request newer than the previous bar", [[input(10, 20, cache(900_000)), NOW - 100_000, at], [input(50, 20, cache(30_000)), NOW, at]]),
	bars("bar: dated ahead of the clock", [[input(10, 20, cache(-60_001)), NOW, at], [input(10, 20, cache(-60_000)), NOW, at]]),
	...[["no prompt_cache", {}], ["a cache that is a number", { prompt_cache: 5 }], ["a cache that is a list", { prompt_cache: [] }], ["a TTL it does not know", cache(0, { ttl: "2h" })], ["a TTL that is a number", cache(0, { ttl: 5 })],
		["no TTL", { prompt_cache: { expires_at: 1 } }], ["a TTL every object has", cache(0, { ttl: "constructor" })], ["one hour", cache(0, { ttl: "1h" })], ["expires_at that is a text", cache(0, { expires_at: "5" })]].map(([what, more]) =>
		bars(`bar: ${what}`, [[input(1, 2, more), NOW, at], [input(1, 2, more), NOW + 30_000, { project: null }], [input(1, 2, more), NOW + 120_000]])),
	bars("bar: one window, and shapes of none", [[JSON.stringify({ rate_limits: { five_hour: { used_percentage: 99.49 } }, ...cache(0) }), NOW, at], [JSON.stringify({ rate_limits: { seven_day: { used_percentage: 0, resets_at: "x" } }, session_id: 5 }), NOW, at],
		...["", "{", "null", "5", '"x"', "[]", "{}", '{"rate_limits":5}', '{"rate_limits":{}}', '{"rate_limits":{"five_hour":{"used_percentage":"5"}}}', '{"rate_limits":[1]}'].map((raw) => [raw, NOW, at])]),
	bars("bar: a file dated ahead of the clock is no file", [[input(1, 2, cache(0)), NOW, at]], { home: (H, D) => file(R({ at: NOW + 60_001 }))(D) }),
	bars("bar: an older reading never wins", [[input(1, 2, cache(900_000)), NOW, at]], { home: (H, D) => file(R({ at: NOW - 60_000 }))(D) }),
	bars("bar: a session id that cannot name a file", [[input(1, 2, { session_id: "../é\u{1F600} x", ...cache(0) }), NOW, at], [input(1, 2, { session_id: "", ...cache(0) }), NOW, at]]),
	bars("bar: notes of sessions gone are pruned", [[input(1, 2, cache(0)), NOW, at]], { home: (H, D) => {
		const dir = ".run/claude-comm/seen"
		put(D, `${dir}/old.1.2.json`, { seen: NOW - 3 * 86_400_000 }); put(D, `${dir}/new.1.2.json`, { seen: NOW - 60_000 }); put(D, `${dir}/broken.json`, "{"); put(D, `${dir}/null.json`, "null"); put(D, `${dir}/none.json`, {}); put(D, `${dir}/x.txt`, "x")
	} }),
	bars("bar: pruned an hour ago, not again", [[input(1, 2, cache(0)), NOW, at]], { home: (H, D) => { put(D, ".run/claude-comm/seen/.pruned", { at: NOW - 3_599_999 }); put(D, ".run/claude-comm/seen/old.1.2.json", { seen: 1 }) } }),
	bars("bar: where nothing can be written", [[input(1, 2, cache(0)), NOW, at], [input(1, 2), NOW, at]], { files: { ".run/claude-comm": "x" } }),
	bars("bar: notes that are nonsense", [[input(1, 2), NOW, at], [input(3, 2), NOW, at]], { home: (H, D) => undated({ at: "x" })(D) }),
	S("bar: with no session above it", { steps: [probe("statusline", [[input(1, 2, cache(0)), NOW, at]], { person: true }), probe("read", [[]])] }),
]
const checked = (agent = "app") => [{ projectRoot: "$D", agentRoot: join("$D", AGENTS[agent] ?? agent), bus: "$D/.comm/bin/comm.mjs", now: NOW }]
const checks = (name, more = {}, lines = [checked()]) => P(`check: ${name}`, { ...more, steps: [probe("check", lines, { under: 1 }), probe("check", lines, { under: 1 })] })
const fed = write("app/.claude/settings.json", OURS)
const CHECKS = [
	checks("under", { after: [fed, file(R())] }),
	checks("past, told once a window", { after: [fed, file(R({ five_hour: win(85), seven_day: win(93, 0) }))] }),
	checks("the leader past", { after: [write(".claude/settings.json", OURS), file(R({ seven_day: win(99) }))] }, [checked("leader")]),
	checks("no reading", { after: [fed] }),
	checks("unfed with a reading", { after: [file(R())] }),
	checks("unfed, a reading of a number project", { after: [file(R({ project: 5 }))] }),
	checks("past, a reading of a number project", { after: [fed, file(R({ project: 5, five_hour: win(99) }))] }),
	checks("past, the marks cannot be made", { files: { ".comm/usage": "x" }, after: [fed, file(R({ five_hour: win(99) }))] }),
	checks("past, the record cannot be written", { files: { ".comm/usage/app.md": DIR }, after: [fed, file(R({ five_hour: win(99) }))] }),
	checks("past, the leader's inbox cannot be written", { files: { ".comm/inbox/leader": "x" }, after: [fed, file(R({ five_hour: win(99) }))] }),
	checks("past, a resets_at that has no text", { after: [fed, file(`{"v":1,"at":${NOW},"five_hour":{"pct":99,"resets_at":{"toString":1}}}`)] }),
	checks("an agent that is not in the roster", { after: [file(R({ five_hour: win(99) }))] }, [checked("nobody")]),
	checks("agents of a folder that is no text", { config: { ...CFG, agents: { x: 5, app: "app" } }, after: [file(R({ five_hour: win(99) }))] }),
	checks("agents of an empty folder", { config: { ...CFG, agents: { leader: "", app: "app" } }, after: [file(R({ five_hour: win(99) }))] }, [checked("leader")]),
	checks("no config", { config: null }),
	checks("a config of null", { config: "null" }),
]
const EXPORTS = [
	S("thresholdsFor", { steps: [probe("thresholdsFor", U.flatMap((u) => [[u, "app"], [u, "7"]]))] }),
	S("usagePath, each place", { steps: [probe("usagePath", [[]]), probe("undatedPath", [[]]), ...[{ CLAUDE_COMM_RUNTIME: "" , XDG_RUNTIME_DIR: "$D/x" }, { CLAUDE_COMM_RUNTIME: null, XDG_RUNTIME_DIR: "rel/x/.." }, { CLAUDE_COMM_RUNTIME: null, XDG_RUNTIME_DIR: null }].map((env) => probe("usagePath", [[]], { env }))] }),
	S("oursStatus", { steps: [probe("oursStatus", SETTINGS.map((s) => [s]))] }),
	...FEEDS.map(([what, shared, local]) => S(`feeds: ${what}`, { files: { ...(shared === undefined ? {} : { "app/.claude/settings.json": shared }), ...(local === undefined ? {} : { "app/.claude/settings.local.json": local }) }, steps: [probe("feeds", [["$D/app"]])] })),
	S("gate", { steps: [probe("gate", gates)] }),
	S("gate, with a bar that had no date", { home: (H, D) => undated()(D), steps: [probe("gate", [[CFG, "app", NOW, null], [CFG, "app", NOW, R({ at: 0 })]])] }),
	S("gate, reading the file", { home: (H, D) => file(R())(D), steps: [probe("gate", [[CFG, "app", NOW]])] }),
	S("seenKey", { steps: [probe("seenKey", [["s"], [""], [5], [null], ["a b/é\u{1F600}_-9"]], { under: 1 }), probe("seenKey", [["s", 999999999], ["s", 0]])] }),
]

const SCENARIOS = [...CLI, ...EXPORTS, ...STATUS, ...CHECKS]

const CONTROLS = [
	{ name: "swaps one word of the reading", body: '"$REAL" "$@" > "$0.out"; code=$?; sed "s/^session /sitting /" "$0.out"; exit $code', scenario: "usage: a plain one", red: /stdout/ },
	{ name: "leaves a file undone", body: '"$REAL" "$@"; code=$?; rm -f .run/claude-comm/usage.json; exit $code', scenario: "bar: written, then the same again", red: /only Node/ },
	{ name: "answers one probe wrong", body: '"$REAL" "$@" | sed "s/true/false/"', scenario: "oursStatus", red: /stdout/ },
]

// ── the random mix: readings, configs and clocks ─────────────────────────────────────────────────────────────────────
const mixed = (rnd) => {
	// the mix runs for minutes: its ages are from its own now, not from the module's (an age that turned between the two runs)
	const now = Math.floor(Date.now() / 1000) * 1000
	const pct = () => any(rnd, [0, 10.4, 84.999, 85, 85.5, 92.5, 93, 99.5, 100, "5", null])
	const w = () => (rnd() < 0.15 ? null : { pct: pct(), resets_at: any(rnd, [1_900_000_000, now / 1000 - 7200, now / 1000 + 3600, 0, null, "x"]) })
	// no age in seconds: it turns between the two runs
	const r = R({ at: now - any(rnd, [120_000, 600_000, 1_800_001, 5_400_000, -3_600_000]), five_hour: w(), seven_day: w(), ...(rnd() < 0.2 ? { unkeyed: true } : {}), project: any(rnd, ["/p/q", "", "$D", "é\u{1F600}"]) })
	const cfg = { ...CFG, usage: any(rnd, [CFG.usage, { week: 50 }, { session: 10, agents: { app: { week: 90 } } }, {}]) }
	const step = () => input(any(rnd, [10, 11]), any(rnd, [20, 93]), rnd() < 0.5 ? cache(any(rnd, [0, 30_000, 600_000, -90_000])) : {})
	const lines = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, i) => [step(), NOW + i * any(rnd, [0, 14_999, 15_000, 61_000]), at])
	return P("mixed", { config: cfg, after: [...(rnd() < 0.7 ? [file(r)] : []), ...(rnd() < 0.3 ? [undated({ at: now - 120_000 })] : []), ...(rnd() < 0.6 ? [fed] : [])], steps: [
		[], ["--json"], probe("gate", [[cfg, "app", NOW, rnd() < 0.5 ? r : null]]), probe("statusline", lines, { under: 1 }), probe("check", [checked(any(rnd, ["app", "leader"]))], { under: 1 }), probe("read", [[]]),
	] })
}

// Node adds what it received to its refusal of a path that is no text; nobody reads it but a probe.
const received = (t) => t.replace(/(must be of type string)\. Received [^"\\]*(?:\([^)]*\))?/g, "$1")

// ── what only this tool smooths: a writer's own number in the name of its file written beside ────────────────────────
const smooth = (t) => received(t.replace(/(\.json\.)\d+(\.tmp)/g, "$1<N>$2"))

export const tool = { word: "usage", script: "usage.mjs", fewIds: true, smooth, coverControl: "check: past, told once a window", scenarios: SCENARIOS, controls: CONTROLS, mixed }
