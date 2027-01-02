/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox config` against bin/config.mjs: the command on many configs (each a
 * file, named by --file), and every export by a probe step.
 */
import { AGENTS, S, any, random } from "./core.mjs"

const probe = (fn, lines, more = {}) => ({ probe: fn, lines, ...more })
const cfg = (more = {}) => ({ leader: "leader", agents: AGENTS, ...more })
/** One `--file` step for each config: a text is written as it is. */
const judged = (name, configs, more = {}) => S(name, {
	files: Object.fromEntries(configs.map((c, i) => [`c/${i}.json`, c])),
	steps: configs.map((_, i) => ["--file", `c/${i}.json`]), ...more })
const keyed = (key, values, more = {}) => values.map((v) => cfg({ ...more, [key]: v }))

const KEYS = ["leader", "teams", "program", "caps", "reopen", "reopenTiming", "usage", "relay", "launch", "watch", "freshRestart", "notify", "box"]
const KINDS = [0, 1, -1.5, "", "x", "a=b", "=", [], [1], ["x"], ["a=b"], {}, null, true, false, 1e300]
const long = "l".repeat(70), pair = `${"p".repeat(58)}😀😀`
const SECRETS = [long, pair, `T=${long}`, "X=", "=Y", "A=1\nB=2", "tab\there"]

const TEAMS = [{ app: ["web"] }, { app: ["web"], web: ["app"] }, { leader: ["app"] }, { ghost: ["app"] }, { app: [] }, { app: "web" }, { app: ["leader", "app", "ghost", 1, null, true, ["x", "y"], {}] },
	{ app: [{ toString: 1 }] }, { "N=secret": ["T=other"] }, { app: ["web"], "*": 0 }, { "\n=x": ["a\u2028b"] }]

const PROGRAMS = [{}, { "*": "claude" }, { "*": "codex" }, { "*": "x" }, { "*": 1 }, { app: "codex" }, { app: "nope" }, { ghost: "codex" }, { ghost: "claude" }, { ghost: 2, "*": "codex" },
	{ ghost: "x", "*": "bad" }, { "*": "bad", leader: "claude", app: "claude", web: "codex" }, { "*": "claude", "T=tok": "x=y" }, { "*": "claude", leader: "claude", app: "claude", web: "codex", ghost: "codex" }, { app: null, web: [], leader: {} }]

const CAPS = [{ working: 1 }, { working: 0 }, { availableMb: "5" }, { windows: -1 }, { window: 1, "A=b": 2 }, { working: 2, availableMb: 100, windows: 3 }, { working: 1e400 }, { windows: null }]

const ENTRY = { model: "opus", effort: "high", say: "boot" }
const REOPEN = [
	{ app: ENTRY }, { ghost: ENTRY }, { app: "x" }, { app: [] }, { app: {} },
	{ app: { ...ENTRY, extra: 1, "K=v": 2 } },
	...["opus", "sonnet", "haiku", "fable", "claude-x", "claude-x[1m]", "opus[1m]", "claude-", "claude--x", "Opus", "opus\n", "opus[2m]", "gpt", "claude-x.y-1", "[1m]", "T=abc", 3].map((model) => ({ app: { ...ENTRY, model } })),
	...["low", "medium", "xhigh", "max", "High", "", 1].map((effort) => ({ app: { ...ENTRY, effort } })),
	...["", "  ", "-x", "a\tb", "a\nb", " -x", 1, "é"].map((say) => ({ app: { ...ENTRY, say } })),
]
const GATHER = [
	...[0, 1, 1.5, -1, 1_200_000, 1_200_001, 2_000_000, 3_600_000, 3_600_001, "5", null, 1e21].map((gatherMs) => ({ app: { ...ENTRY, gatherMs } })),
	...[[], ["nudge"], ["done", "blocked"], ["Blocked"], ["Blocked", "x"], ["nudge", "NUDGE=1"], "blocked", 1, null, {}, [1, null, [], {}]].map((now) => ({ app: { ...ENTRY, now } })),
	{ web: { gatherMs: "x", now: "y" }, ghost: { gatherMs: "x" } },
]
const USAGE = [{ week: 50 }, { session: "x" }, { week: null, session: 1e400 }, { other: 1, "O=p": 2 }, { agents: 1 }, { agents: [] }, { agents: { app: 1 } }, { agents: { app: { week: 1 } } },
	{ agents: { app: { week: "x", day: 1 } } }, { agents: { ghost: { week: 1 }, "G=h": 1 } }, { refuse: true }, { refuse: "yes" }, { refuse: false, week: 1 }, { refuse: true, week: 1 },
	{ refuse: true, week: 1, statusLine: true }, { week: 1, statusLine: "true" }, { week: 1 }]

const HANDOFF = [1, null, [], "x", {}, { file: " " }, { file: "n.md" }, { file: "n.md", other: 1, "K=v": 1 }, { file: "n.md", has: "" }, { file: "n.md", has: 1 }, { file: "n.md", has: "(" }, { file: "n.md", has: "a{2,1}" },
	{ file: "n.md", has: "^## ▶ NEXT$" }, { file: "n.md", has: "T=tok(" }, { file: "n.md", has: "a\n(" }, { file: "n.md", has: "(?<a>.)(?<a>.)" },
	{ file: "n.md", first: 1 }, { file: "n.md", first: {} }, { file: "n.md", first: { of: "x", is: "[z-a]", more: 1 } }, { file: "n.md", first: { of: "^#", is: "NEXT" } },
	{ file: "n.md", written: 0 }, { file: "n.md", written: "5", committed: -1 }, { file: "n.md", written: 5, committed: 5 },
	{ file: "n.md", clean: [] }, { file: "n.md", clean: "notes" }, { file: "n.md", clean: [""] }, { file: "n.md", clean: ["notes", 1] }, { file: "n.md", clean: ["notes", "CLAUDE.md"] },
	{ file: "n.md", how: "" }, { file: "n.md", how: "a\rb" }, { file: "n.md", how: "h".repeat(201) }, { file: "n.md", how: "h".repeat(200) }, { file: "n.md", how: 1 }]
const SAYS = ["boot", "", "a\nb", "a\rb", "a\\b", "s".repeat(800), "s".repeat(801), "😀".repeat(401)]

const RELAY = [
	{ app: "boot" }, { app: 1 }, { app: null }, { app: "" }, { app: "  " }, { app: {} }, { app: { say: 1 } }, { app: { say: "" } }, { app: { say: "a\nb" } }, { app: { say: ["x"] } }, { app: { say: null } }, { app: { say: {} } },
	{ app: { handoff: { file: "" , has: "(" } } }, { app: { handoff: 0 } }, { app: { handoff: { file: "n" } } }, { ghost: { say: 1, handoff: 1 } },
	{ "*": { at: 5 } }, { "*": { at: -1, say: "x" } }, { "*": "boot" }, { "*": 1 }, { "T=x": {} }, { app: [] },
	{ app: { at: "5", other: 1 } }, { app: { at: 0, guard: "x" } }, { app: { guard: ["a", "b"] } }, { app: { guard: ["a", ""] } }, { app: { guard: 5 } }, { app: { guard: [["a"]] } }, { app: { guard: [] } }, { app: { at: 1e400 } },
]
const LAUNCH = [
	{ app: {} }, { app: null }, { app: 1 }, { app: [] }, { app: { argz: [] } }, { app: { args: "x" } }, { app: { args: [1] } }, { app: { args: [""] } }, { app: { args: null, env: null } },
	{ app: { args: ["--channels", "--model=x", "-p", "--print=1"] } }, { app: { args: ["--dangerously-skip-permissions"] } }, { leader: { args: ["--permission-mode=T=tok", "--allow-dangerously-skip-permissions"] } },
	{ app: { env: 1 } }, { app: { env: [] } }, { app: { env: { "1A": "x", "a-b": "x", "é": "x", "": "x", "a b=c": "x", _ok: "x" } } },
	{ app: { env: { PATH: "x", CLAUDE_COMM_AGENT: "x", CLAUDE_COMM_RUNTIME: "x", CLAUDE_COMMX: "x" } } }, { app: { env: { A: 1, B: "x\ny", C: "x\u0000", D: "fine", E: null } } },
	{ ghost: {} }, { "T=tok": 1 }, { app: { args: ["T=tok"], env: { "T=tok": "v" } } },
]
const WATCH = [
	{}, { tasks: "t.md" }, { tasks: " " }, { note: 1 }, { note: "n" }, { other: 1, "O=p": 1 },
	...["stuckMin", "memoryMb", "unreadMin", "repeatMin", "keepAliveS"].map((k) => ({ [k]: "1" })), { stuckMin: 0, memoryMb: -1, unreadMin: 1e400, repeatMin: null, keepAliveS: 5 },
	{ stuckMin: 5 }, { letters: [] }, { letters: "x" }, { letters: ["a", " "] }, { letters: ["a"] }, { letters: ["a"], unreadMin: 5 }, { leave: 1 }, { leave: [] }, { leave: { ghost: "2027-01-01" } },
	{ leave: { app: "2027-01-01", web: "2027-02-29" } }, ...["2028-02-29", "2027-13-01", "2027-00-10", "2027-01-00", "2027-04-31", "0099-01-01", "0100-01-01", "1969-07-20", "2027-1-01", "2027-01-01\n", "x", "9999-12-31", 20270101, null, "T=2027"].map((d) => ({ leave: { app: d } })),
	{ memoryMb: 100 }, { repeatMin: 5 },
]
const FRESH = [[], ["app"], ["ghost"], ["leader"], ["app", 1], "app", ["T=tok"], {}]
const NOTIFY = [[], ["cmd"], ["cmd", 1], [null], ["cmd", ["a"], {}], "cmd", 1, null, {}]
const BOX = [{}, { retryMs: 0, notifyAfterMs: 1, maxMs: 2 }, { retryMs: -1 }, { maxMs: "1" }, { other: 1, "O=p": 2 }, [], "x", null]
const LEADERS = ["leader", "ghost", "app", 1, null, "T=tok", long, ["leader"], {}]

const NAMES = ["A=b", "\"q\"=v", "back\\slash=v", "nl\n=v", "A=b=c", "long".repeat(9) + "=v", "=v", "v=", "é=\u2028"]

const SECOND = { agents: { leader: ".", app: "app", "T=tok\nen": "web", constructor: "c", __proto__x: "p", "9": "n" } }
const proto = (key, value) => `{"leader":"leader","agents":{"leader":".","app":"app","__proto__":"p","constructor":"c","0":"z","length":"l","push":"q"},${JSON.stringify(key)}:${value}}`

const ALL_KINDS = KEYS.flatMap((key) => KINDS.map((v) => cfg({ [key]: v })))

// ── the exports, by probe ────────────────────────────────────────────────────────────────────────────────────────────
const GATHER_CONFIGS = [...GATHER, ...REOPEN.slice(0, 6), [ENTRY], [{ gatherMs: 5 }], "x", 1, null, { "0": { gatherMs: 3_000_000 } }]
const USAGE_OF = [undefined, 1, "x", [], {}, { week: 1 }, { session: 1 }, { agents: { app: { week: 1 } } }, { agents: { app: { session: "x" } } }, { agents: [{ week: 1 }], week: "x" }, { agents: "x" }, { agents: { app: 5 } }]
const PROGRAM_OF = [undefined, { "*": "codex" }, { app: "claude", "*": "codex" }, { app: "x" }, "x"]
const USAGES = USAGE_OF.flatMap((usage) => PROGRAM_OF.map((program) => cfg({ usage, program, reopen: { app: { ...ENTRY, gatherMs: 3_600_000 } } })))
const AGENTS_ASKED = ["app", "web", "leader", "ghost", "0", "length", "constructor"]
const probes = [
	probe("gatherOf", GATHER_CONFIGS.flatMap((reopen) => ["app", "web", "0", "length", "1"].map((a) => [cfg({ reopen }), a]))),
	probe("gatherOf", USAGES.map((c) => [c, "app"])),
	probe("sourcesOn", [...WATCH, undefined, 1, [], "x"].flatMap((watch) => ["leader", "app"].map((a) => [cfg({ watch }), a]))),
	probe("sourcesOn", [...USAGES.map((c) => [{ ...c, watch: {} }, "app"]), [cfg({ usage: { agents: [{ week: 1 }] }, watch: {} }), "0"]]),
]
const ONLY = [
	...REOPEN.map((reopen) => cfg({ reopen })), ...PROGRAMS.map((program) => cfg({ program })), ...USAGE.map((usage) => cfg({ usage })), ...LAUNCH.map((launch) => cfg({ launch })), ...GATHER.slice(-1).map((reopen) => cfg({ reopen })),
]
const ONLY_ASKED = ["app", "web", "ghost", "leader"]

const SCENARIOS = [
	S("a clean config", { steps: [[]] }),
	S("the help", { steps: [["--help"], ["x", "--help"], ["--help", "--file"]] }),
	S("a bad call", { steps: [["x"], ["--file"], ["--file", "a", "b"], ["--File", "a"], ["", ""]] }),
	S("no project above", { steps: [{ args: [], in: ".." }, { args: ["--file", "p/R.md"], in: ".." }] }),
	// S1: a relative path in a folder that is gone is read from nowhere, never from "/"
	S("in a folder that was removed", { steps: [{ args: [], gone: true }, { args: ["--file", "etc/hostname"], gone: true }, { args: ["--file", ".comm/config.json"], gone: true }, { args: ["--file", "$D/.comm/config.json"], gone: true }, [], ["--file", ".comm/config.json"]],
		shows: [/uv_cwd/, /config\.json: no fault/] }),
	S("a config from below", { steps: [{ args: [], in: "app/deep" }] }),
	S("the project's own faults", { config: cfg({ leader: "ghost", box: 1 }), steps: [[], { args: [], in: "web" }] }),
	S("a file that cannot be used", { files: { "dir.json": { dir: true }, "shut.json": { mode: 0o000, content: "{}" }, "broken.json": "{", "none.json": "{}", "list.json": "[]", "text.json": "\"x\"", "number.json": "{\"agents\":{\"T=tok\":1}}", "agents.json": "{\"agents\":[]}" },
		steps: ["missing.json", "dir.json", "shut.json", "broken.json", "none.json", "list.json", "text.json", "number.json", "agents.json"].map((f) => ["--file", f]) }),
	S("the project's config is broken", { config: "{nope", steps: [[]] }),
	judged("every key, kind by kind", ALL_KINDS),
	judged("the leader", LEADERS.map((leader) => ({ agents: AGENTS, leader })).concat([{ agents: AGENTS }, { agents: {} }, { agents: {}, leader: "x", watch: {} }])),
	judged("teams", [...keyed("teams", TEAMS), `{"leader":"leader","agents":{"leader":".","app":"app"},"teams":{"app":[${"[".repeat(6000)}${"]".repeat(6000)}]}}`,
		...keyed("teams", [{ app: ["web"] }, { app: [{ toString: 1 }] }, { app: "x" }, {}, 0, "x", []], { watch: { stuckMin: 5 } })]),
	judged("programs", keyed("program", PROGRAMS)),
	judged("caps", keyed("caps", CAPS)),
	judged("reopenings", [...keyed("reopen", REOPEN, { caps: { windows: 3 } }), ...keyed("caps", [{ availableMb: 1 }, { working: 1 }, [], "x", {}], { reopen: { app: ENTRY } }), ...keyed("reopen", [{ "T=tok": ENTRY }, { app: ENTRY, ghost: 1 }])]),
	judged("the reopening's timing", keyed("reopenTiming", [{ startMs: 1, settleMs: 0, retryMs: 2, tellMs: 3, lockMs: 4 }, { startMs: -1 }, { startMs: "1", other: 1 }, { "O=p": 1 }])),
	judged("gathers", [...keyed("reopen", GATHER), ...keyed("reopen", GATHER, { usage: { week: 90 }, caps: { windows: 1 } })]),
	judged("usage", [...keyed("usage", USAGE), ...keyed("usage", USAGE.slice(-5), { reopen: { app: ENTRY } }), ...keyed("usage", [1, "x", { refuse: 0 }], { launch: 1 })]),
	judged("handoffs", HANDOFF.map((handoff) => cfg({ relay: { app: { handoff } } }))),
	judged("first prompts", SAYS.flatMap((say) => [cfg({ relay: { app: say } }), cfg({ relay: { app: { say } } })])),
	judged("relays", keyed("relay", RELAY)),
	judged("launches", [...keyed("launch", LAUNCH), ...keyed("launch", [{ T: 1 }, []])]),
	judged("launches under inherited names", ["1", "[]", "\"x\"", "{}", "{\"__proto__\":{\"args\":1}}", "{\"constructor\":{\"args\":1},\"push\":5}", "[{\"args\":1},[]]", "null"].map((v) => proto("launch", v))),
	judged("inherited names elsewhere", ["program", "reopen", "usage", "relay", "watch"].flatMap((k) => ["{}", "{\"__proto__\":{\"say\":1},\"constructor\":{},\"0\":{\"week\":1},\"length\":1}", "[]"].map((v) => proto(k, v)))),
	judged("watches", [...keyed("watch", WATCH), ...keyed("watch", [{ stuckMin: 5 }, { unreadMin: 5 }, { tasks: "t" }], { teams: { app: ["web"] } })]),
	judged("who is restarted fresh", keyed("freshRestart", FRESH).concat([{ leader: "app", agents: { app: "x", web: "." }, freshRestart: ["app", "web"] }])),
	judged("how the owner is told", keyed("notify", NOTIFY)),
	judged("the box", keyed("box", BOX)),
	judged("keys nobody reads", [cfg({ "//": 1, _x: 2, $y: 3, x: 4, "T=tok": 5, "": 6, "a\nb": 7, "9": 8, "__proto__x": 9 }), `{"agents":{"a":"."},"leader":"a","__proto__":1,"constructor":{"n":["K=v"]},"2":0,"1":0}`]),
	judged("program value cut at exactly 61 units", [cfg({ program: "p".repeat(61) })], { shows: [/p{59}…"/] }),
	S("overlapping names are cut longest first", { steps: [probe("cutNames", [[["K=x", "K=xyz"], ["K=xyz K=x"]]])],
		exit0: true, shows: [/K=… K=…/] }),
	judged("a secret in a name is cut wherever it is quoted", [
		...NAMES.map((n) => cfg({ [n]: 1, teams: { [n]: [n] }, relay: { [n]: 1 }, program: { [n]: 1 } })),
		cfg({ deep: [[["A=secret-in-a-list"]]], teams: { app: ["A=secret-in-a-list"] } }),
		cfg({ reopen: { app: { ...ENTRY, "K=12345": 1, model: "K=12345" } }, x: { "K=12345": 0, "K=123456789": 0 } }),
	]),
	judged("long and secret values", SECRETS.flatMap((v) => [cfg({ leader: v, program: v, relay: { app: { at: v } } }), cfg({ watch: { tasks: [v], note: [v], letters: v, leave: { app: v } }, box: { maxMs: v } })])),
	judged("an agent with a folder of its own", [{ ...SECOND, launch: { app: { args: ["--permission-mode"] }, "9": { args: ["--permission-mode"] }, constructor: { args: ["--permission-mode"] } } }, { ...SECOND, freshRestart: ["9", "app"], leader: "9" }]),
	S("gathers, as the library gives them", { steps: probes.slice(0, 2) }),
	S("the watch's sources", { steps: probes.slice(2) }),
	S("one agent's reopening faults", { steps: [probe("reopenFaults", ONLY.flatMap((c) => ONLY_ASKED.map((a) => [c, a])).concat(ONLY.map((c) => [c])))] }),
	S("one agent's usage faults", { steps: [probe("usageFaults", ONLY.flatMap((c) => ["app", "ghost"].map((a) => [c, a])).concat(ONLY.map((c) => [c]))), probe("usageRefuses", [...USAGE, 0, 1, "x", [], null, undefined].map((usage) => [cfg({ usage })]))] }),
	S("all faults, for one agent", { steps: [probe("allFaults", ONLY.flatMap((c) => ["app", "ghost"].map((a) => [c, a]))), probe("allFaults", ["constructor", "__proto__", "x", "push"].flatMap((a) => [[cfg({ launch: { x: { args: ["--print"] } } }), a], [cfg({ launch: [] }), a]]).concat([[cfg({ launch: { x: { args: ["--permission-mode"] } } }), "x"]]))] }),
	S("the exports of one sentence", { steps: [probe("handoffFaults", HANDOFF.map((d) => [d])), probe("sayFault", SAYS.map((s) => [s])), probe("watchFaults", [...WATCH, undefined, 1].map((watch) => [cfg({ watch })]).concat([[cfg({ watch: { stuckMin: 1 }, teams: { app: [{ toString: 1 }] } })]])),
		probe("cutNames", [[cfg(), ["a=b"]], [{ "a=b": 1 }, ["a=b a=b \"a=b\"\n"]], [{ x: ["k=1", "k=12"] }, ["k=12 k=1"]], [{ x: "k=1" }, ["k=1"]], [["a\"=1"], ["a\\\"=1 and a\"=1"]], [{ "k=1": 1 }, []]]), probe("EFFORTS", [[]]), probe("NO_SOURCE", [[]])] }),
]

// ── the controls ─────────────────────────────────────────────────────────────────────────────────────────────────────
const CONTROLS = [
	{ name: "swaps a word", body: '"$REAL" "$@" | sed "s/roster/rota/"', scenario: "the leader", red: /stdout/ },
	{ name: "exits 0 on faults", body: '"$REAL" "$@"; exit 0', scenario: "caps", red: /exit/ },
	{ name: "answers one probe wrong", body: '"$REAL" "$@" | sed "s/keep-alive/x/"', scenario: "the watch's sources", red: /stdout/ },
]

// ── the random mix: every key with a value mixed from the pieces of the scenarios ────────────────────────────────────
const POOL = { leader: LEADERS, teams: TEAMS, program: PROGRAMS, caps: CAPS, reopen: [...REOPEN, ...GATHER], reopenTiming: [{ startMs: 1 }, { a: 1 }], usage: USAGE, relay: RELAY, launch: LAUNCH, watch: WATCH, freshRestart: FRESH, notify: NOTIFY, box: BOX }
const AGENT_NAMES = ["leader", "app", "web", "constructor", "__proto__", "*", "0", "length", "T=tok", "toString"]
function mixed(rnd) {
	/** A value of the pool, and now and then one of its parts changed. */
	const twist = (v, depth = 0) => {
		if (rnd() < 0.08) return any(rnd, KINDS)
		if (Array.isArray(v)) return v.map((x) => twist(x, depth + 1))
		if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [rnd() < 0.1 ? any(rnd, AGENT_NAMES) : k, twist(x, depth + 1)]))
		return v
	}
	const one = () => {
		const agents = Object.fromEntries(["leader", "app", "web", ...AGENT_NAMES.filter(() => rnd() < 0.08)].map((a) => [a, rnd() < 0.2 ? "." : a === "__proto__" ? "p" : a]))
		const c = { agents, leader: "leader" }
		for (const k of KEYS) if (rnd() < 0.35) {
			const parts = POOL[k]
			let v = twist(any(rnd, parts))
			// two entries of one key in one object
			if (v && typeof v === "object" && !Array.isArray(v) && rnd() < 0.4) { const w = twist(any(rnd, parts)); if (w && typeof w === "object" && !Array.isArray(w)) v = { ...v, ...w } }
			c[k] = v
		}
		if (rnd() < 0.1) c[any(rnd, NAMES)] = 1
		return c
	}
	const configs = Array.from({ length: 12 }, one)
	const lines = configs.flatMap((c) => [[c, any(rnd, AGENT_NAMES.slice(0, 3).concat("ghost"))]])
	return S("mix", { ...judged("mix", configs), name: "mix", steps: [...configs.map((_, i) => ["--file", `c/${i}.json`]), probe("allFaults", lines), probe("gatherOf", lines), probe("sourcesOn", lines)] })
}

export const tool = { word: "config", reads: () => true, script: "config.mjs", coverControl: "relays", scenarios: SCENARIOS, controls: CONTROLS, mixed }
