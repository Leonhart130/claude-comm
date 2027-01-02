/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox registry` against bin/session-registry.mjs: the listing by its
 * command line, and every export by a probe step. A session above is always a stand-in (`under`), or none (`pid` given).
 */
import { writeFileSync, mkdirSync, utimesSync, chmodSync, symlinkSync, readFileSync, readdirSync } from "node:fs"
import { join, dirname } from "node:path"
import { spawnSync } from "node:child_process"
import { S, PKG, any, random, clip, makeProject, removeAll } from "./core.mjs"
import { held } from "./oracle.mjs"

const DIRS = ".run/claude-comm/sessions"
const write = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)) }
const AT = "2026-05-28T10:00:00.000Z"
/** The entry of stand-in `i`, as a hook would have written it; `more` replaces fields, null drops them. */
const entry = (i, more = {}, name) => ({ do: (D, { pids, ticks, boot }) => {
	const rec = { v: 1, pid: pids[i], start: Number(ticks[i]), boot, transcript: `/t/${i}.jsonl`, agent: "app", source: "startup", at: AT, ...more }
	for (const [k, v] of Object.entries(rec)) if (v === undefined) delete rec[k]
	write(D, `${DIRS}/${(name ?? "$.json").replace("$", String(pids[i]))}`, rec)
} })
const file = (rel, v) => ({ do: (D) => write(D, rel, v) })
const session = (more = {}) => ({ in: ".", ...more })
const sessions = (n) => Array.from({ length: n }, () => session())
const list = [[]]
const probe = (fn, lines, more = {}) => ({ probe: fn, lines, ...more })

// an `at` that cannot be turned into a text throws where two entries are compared; alone, nothing is compared
const UNSAID = [["an object", { toString: 1 }], ["in a list", [{ toString: null }]]].flatMap(([what, at]) => [
	S(`two entries, an at that cannot be compared, ${what}`, { sessions: sessions(2), steps: [entry(0, { at }), entry(1), [], probe("entries", list)], shows: [/Cannot convert object to primitive value/] }),
	S(`one entry, an at that cannot be compared, ${what}`, { sessions: sessions(1), steps: [entry(0, { at }), probe("entries", list)] }),
])

// what relay-due holds a step told against (the same throw of JavaScript, by its two hooks): an object with no `toString`
// of its own is a NaN and holds the turn, one that has it makes Node say nothing and leave the file
const FILLED = JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 200_000 } } }) + "\n"
const ASK = { root: "$D", cfg: { agents: { app: "app" }, relay: { "*": { at: 100_000 } } }, agent: "app", relayBin: "/x/relay.mjs", payload: { transcript_path: "t.jsonl" }, now: 0 }
const TOLD = [["a step with its own toString", { step: { toString: 0 } }], ["a step in a list", { step: [{ toString: 1 }] }], ["a notice with its own toString", { notice: { toString: 1 } }],
	["a step that is an empty object", { step: {} }], ["a step with its own valueOf", { step: { valueOf: 0 }, notice: { valueOf: 0 } }]]
const HELD = TOLD.flatMap(([what, told]) => ["due", "notice"].map((fn) =>
	S(`a step told, ${fn}, ${what}`, { files: { "t.jsonl": FILLED, ".comm/relay/app.due.json": JSON.stringify({ transcript: "t.jsonl", ...told }) }, steps: [{ ...probe(fn, [[ASK]]), of: "relay-due" }] })))

// ── programFor ───────────────────────────────────────────────────────────────────────────────────────────────────────
const AGENT_NAMES = ["a", "b", "*", "constructor", "__proto__", "toString", "7", "length"]
const PROGRAM_VALUES = ["claude", "codex", "Claude", "", "x", null, 0, 1, true, false, [], ["claude"], {}]
const PROGRAM_CONFIGS = [null, 0, "x", [], {}, { program: null }, { program: 0 }, { program: "codex" }, { program: [] }, { program: ["a"] }, { program: false }, { program: {} },
	{ program: { "*": "codex" } }, { program: { a: "claude", "*": "codex" } }, { program: { a: 5, "*": "codex" } }, { program: { a: null, "*": "codex" } }, { program: { constructor: "codex" } },
	{ program: { __proto__x: 1, b: "codex" } }, { program: { 7: "codex", length: "x" } }]
const programLines = PROGRAM_CONFIGS.flatMap((c) => AGENT_NAMES.map((a) => [c, a]))

// ── processState ─────────────────────────────────────────────────────────────────────────────────────────────────────
const alive = { pid: "$P0", start: "$T0", boot: "$BOOT" }
const STATES = [alive, { ...alive, start: 1 }, { ...alive, start: "$T0 " }, { ...alive, boot: "x" }, { ...alive, boot: null }, { ...alive, pid: "+$P0" }, { ...alive, pid: " $P0 " }, { ...alive, pid: "0x10" },
	{ ...alive, pid: 0 }, { ...alive, pid: -1 }, { ...alive, pid: "x" }, { ...alive, pid: null }, { ...alive, pid: true }, { ...alive, pid: [] }, { ...alive, pid: ["$P0"] }, { ...alive, pid: {} }, { ...alive, pid: 1.5 }, { ...alive, pid: 1e21 },
	{ ...alive, pid: 999999999 }, { pid: "$P0", boot: "$BOOT" }, { pid: "$P0", start: "$T0" }, {}, { pid: "$P0", start: null, boot: "$BOOT" }, { pid: 999999999, start: null, boot: "$BOOT" }]

// ── record, refresh, lookup, entries ─────────────────────────────────────────────────────────────────────────────────
const give = (more = {}) => ({ pid: "$P0", transcript: "/t/new.jsonl", agent: "app", source: "startup", ...more })
const RECORDS = [give(), give({ agent: "", source: 0 }), give({ agent: null, source: null }), { pid: "$P0", transcript: "t" }, give({ transcript: "" }), give({ transcript: null }), { pid: "$P0" },
	give({ pid: 0 }), { transcript: "t" }, give({ pid: 999999999 }), give({ transcript: { a: [1, "é \u2028 😀"] } }), give({ transcript: "é \u2028 \ud800 \" \\ \n 😀", agent: ["x"], source: { y: 1 } }), give({ transcript: 7, agent: 1e21, source: 0.1 })]
// one file of each shape a registry can hold; `$P1` is a second live stand-in
const STALE = [
	entry(1, {}), entry(1, { start: 1 }, "0$.json"), file(`${DIRS}/999999999.json`, { v: 1, pid: 999999999, start: 5, boot: "x" }), file(`${DIRS}/999999998.json`, "garbage"),
	file(`${DIRS}/999999997.json`, "null"), file(`${DIRS}/x.json`, "{}"), file(`${DIRS}/7.json.bak`, "{}"), file(`${DIRS}/8.txt`, "{}"),
	{ do: (D, { pids }) => {
		for (const [name, age] of [[`${pids[1]}.json.tmp-1`, 120], [`${pids[1]}.json.tmp-2`, 5], ["a.tmp-123", 120], ["a.tmp-", 120], ["a.tmp-1x", 120], [".tmp-9", 120]]) {
			write(D, `${DIRS}/${name}`, "half")
			const t = (Date.now() - age * 1000) / 1000
			utimesSync(join(D, DIRS, name), t, t)
		}
		mkdirSync(join(D, DIRS, "999999996.json"))
		// a leftover that cannot be looked at
		symlinkSync("nowhere", join(D, DIRS, "b.tmp-5"))
	} },
]
const LOOKUPS = [{ pid: 999 }, { pid: "x" }, { boot: "x" }, { boot: undefined }, { start: 1 }, { start: "$s" }, { start: undefined }, { start: null }, { transcript: "" }, { transcript: 0 }, { transcript: undefined },
	{ transcript: ["a"] }, { agent: undefined, source: undefined, at: undefined }, { agent: null, source: false, at: 5 }]
const AT_VALUES = [AT, AT, AT, "2026-05-28T10:00:00.001Z", "2026-05-28T09:59:59.999Z", "2027", "", 5, 0, -1, 1e21, true, false, null, undefined, [], ["2027"], [1], {}, "é", "😀", "￿"]

/** `n` stand-ins, each with an entry whose `at` is `at(i)`. */
const many = (name, n, at) => S(name, { ordered: true, sessions: sessions(n), steps: [...Array.from({ length: n }, (_, i) => entry(i, { at: at(i) })), [], probe("entries", list)] })

// ── the sort: arrays of the same seed every time, many ties, long enough for runs to merge and gallop ────────────────
// `{}` compares with nothing, as NaN: then the two comparators contradict themselves, and only the algorithm says the order
const SHUFFLED = (() => {
	const rnd = random(7)
	return [64, 65, 127, 128, 129, 300, 700, 1500].flatMap((n) => ["desc", "asc"].map((way) => {
		let v = 0
		const holes = n % 2 ? 0 : 0.03
		return [Array.from({ length: n }, () => (rnd() < holes ? {} : rnd() < 0.02 ? (v = Math.floor(rnd() * 50)) : (v += rnd() < 0.6 ? 0 : 1))), way]
	}))
})()

// ── witnessStart ─────────────────────────────────────────────────────────────────────────────────────────────────────
const ME = { sid: "s1", root: "$D" }
const mine = { sessionId: "s1", cwd: "$D" }
// This fixture writes a record in HOME during the step. Its date is input, not a tool result.
const recorded = { ...mine, statusUpdatedAt: 1_780_000_000_000 }
const runtime = (name, v) => ({ do: (D, { H, pids, ticks }) => {
	const text = (typeof v === "string" ? v : JSON.stringify(v)).replaceAll("$D", D).replace(/"\$([PT])(\d)"/g, (all, kind, i) => (kind === "P" ? pids : ticks)[Number(i)])
	write(H, `.claude/sessions/${name.replace(/\$P(\d)/, (all, i) => pids[i])}`, text)
} })
const witness = (lines, more = {}) => probe("witnessStart", lines.map((l) => [l]), more)
const other = { pid: "$P0", procStart: "$T0", sessionId: "s1", cwd: "$D" }

const SCENARIOS = [
	...UNSAID,
	...HELD,
	S("no registry folder", { steps: [[], ["--help"], ["anything", "x"], probe("entries", list), probe("registryDir", list), probe("bootId", list)] }),
	S("a released build takes the word probe for any other", { steps: [{ args: ["probe", "programFor"], stdin: '[null,"a"]\n' }] }),
	S("one live entry", { sessions: sessions(1), steps: [entry(0), [], probe("lookup", [["$P0"]]), probe("entries", list)] }),
	S("fields missing or falsy", { sessions: sessions(4), steps: [entry(0, { source: null, agent: "" }), entry(1, { source: undefined, agent: undefined, at: undefined }), entry(2, { source: 5, agent: ["a", "b"], at: 7 }), entry(3, { source: {}, agent: true, at: null }), []] }),
	S("a transcript that is no text kills the listing", { sessions: sessions(2), steps: [entry(0, { at: "2" }), entry(1, { transcript: 7, at: "1" }), []] }),
	S("entries that are no session", { sessions: sessions(2), steps: [entry(0), ...STALE, [], probe("entries", list)] }),
	S("a file filed under a name with leading zeros", { sessions: sessions(1), steps: [entry(0), entry(0, { transcript: "/t/one-zero.jsonl" }, "0$.json"), entry(0, { transcript: "/t/two-zeros.jsonl" }, "00$.json"), []] }),
	S("the same millisecond, and others", { ordered: true, sessions: sessions(5), steps: [entry(0), entry(1, { at: "2026-05-28T10:00:00.001Z" }), entry(2), entry(3, { at: "2026-05-28T09:00:00.000Z" }), entry(4), [], probe("entries", list)] }),
	S("at of every kind", { ordered: true, sessions: sessions(AT_VALUES.length), steps: [...AT_VALUES.map((at, i) => entry(i, { at })), [], probe("entries", list)] }),
	many("thirty entries with ties", 30, (i) => `2026-05-28T10:00:0${(i * 7) % 4}.000Z`),
	many("seventy entries with ties, more than a run", 70, (i) => `2026-05-28T10:00:0${(i * 11) % 5}.000Z`),
	S("the folder from XDG_RUNTIME_DIR", { env: { CLAUDE_COMM_RUNTIME: "", XDG_RUNTIME_DIR: "$D/xdg" }, steps: [[], probe("registryDir", list)] }),
	S("the folder from nothing", { env: { CLAUDE_COMM_RUNTIME: null }, steps: [probe("registryDir", list)] }),
	S("a relative folder, and one with dots", { env: { CLAUDE_COMM_RUNTIME: "a/../b//c/" }, steps: [[], probe("registryDir", list)] }),
	S("the sort V8 does", { steps: [probe("sort", [[[], "desc"], [[1], "asc"], [[1, 1], "desc"], [[2, 1, 2, 1], "asc"], [Array.from({ length: 23 }, (_, i) => i % 3), "desc"], [Array.from({ length: 63 }, (_, i) => (i * 13) % 7), "desc"],
		[Array.from({ length: 64 }, (_, i) => (i * 13) % 7), "asc"], [Array.from({ length: 200 }, (_, i) => (i * 37) % 11), "desc"], [Array.from({ length: 2000 }, (_, i) => Math.floor(i / 300) % 2), "asc"],
		[Array.from({ length: 3000 }, (_, i) => (i < 1500 ? i : i - 1500)), "asc"], [Array.from({ length: 3000 }, (_, i) => ((i * i) % 1009) + (i > 2000 ? 5000 : 0)), "desc"]]), probe("sort", SHUFFLED)] }),
	S("program of an agent", { steps: [probe("programFor", programLines), probe("PROGRAMS", list)] }),
	S("the state of a process", { sessions: sessions(1), steps: [probe("processState", STATES.map((s) => [s])), probe("processState", list), probe("startTimeOf", [["$P0"], [999999999], ["x"], [1.5], [-1]])] }),
	S("the session above", { steps: [probe("sessionPid", list, { under: 1 }), probe("sessionPid", list, { under: 2 }), probe("sessionPid", [[0], [1], [2], [999999999], ["x"]], { under: 1 })] }),
	S("the session above, none", { steps: [probe("sessionPid", list, { person: true })] }),
	S("record", { sessions: sessions(2), steps: [...STALE, probe("record", RECORDS.map((r) => [r])), probe("lookup", [["$P0"], ["$P1"]])] }),
	S("record spares a half-written entry at thirty seconds", {
		sessions: sessions(1), steps: [{ do: (D) => {
			const rel = `${DIRS}/123.json.tmp-456`, t = new Date(Date.now() - 30_000)
			write(D, rel, "half")
			utimesSync(join(D, rel), t, t)
		} }, probe("record", [[give()]])],
		exit0: true, shows: [/"ok":true/], holds: { [`${DIRS}/123.json.tmp-456`]: /half$/ },
	}),
	S("record, one at a time", { sessions: sessions(1), steps: [probe("record", [[give()]]), probe("lookup", [["$P0"]]), probe("record", [[give({ transcript: "" })]]), probe("lookup", [["$P0"]])] }),
	S("record, the folder is a file", { sessions: sessions(1), files: { ".run/claude-comm": "x" }, steps: [probe("record", [[give()]]), probe("entries", list), []] }),
	S("record, the folder is shut", { sessions: sessions(1), steps: [{ do: (D) => { mkdirSync(join(D, DIRS), { recursive: true }); chmodSync(join(D, DIRS), 0o500) } }, probe("record", [[give()]])] }),
	S("record, the folder cannot be listed", { sessions: sessions(1), steps: [{ do: (D) => { mkdirSync(join(D, DIRS), { recursive: true }); chmodSync(join(D, DIRS), 0o300) } }, probe("record", [[give()]]), probe("entries", list), []] }),
	S("lookup, a pid that is not running", { steps: [{ do: (D, { boot }) => write(D, `${DIRS}/999999999.json`, { pid: 999999999, boot, start: 5, transcript: "t" }) }, probe("lookup", [[999999999]]), probe("entries", list), []] }),
	S("record, the entry is a folder", { sessions: sessions(1), steps: [{ do: (D, { pids }) => mkdirSync(join(D, DIRS, `${pids[0]}.json`, "in"), { recursive: true }) }, probe("record", [[give()]]), []] }),
	S("record under another umask", { umask: 0o077, sessions: sessions(1), env: { CLAUDE_COMM_RUNTIME: "$D/.run/deep/er" }, steps: [probe("record", [[give()]])] }),
	S("lookup, every way to miss", { sessions: sessions(1), steps: [probe("lookup", [[0], [999999999], ["$P0"]]), ...LOOKUPS.flatMap((more) => [entry(0, more), probe("lookup", [["$P0"]])]), file(`${DIRS}/1.json`, "[1]"), file(`${DIRS}/2.json`, "5"), file(`${DIRS}/3.json`, "\"x\""), file(`${DIRS}/4.json`, "0"), file(`${DIRS}/5.json`, "{\"pid\":\"5\"}"), probe("lookup", [[1], [2], [3], [4], [5]]),
		// the value as it is given: a text reads the entry of that name and is not the number written in it
		file(`${DIRS}/42.json`, { pid: 42, transcript: "/t/42" }), probe("lookup", [["42"], [42], ["43"], [[42]], [true], [""], ["$P0 "]])] }),
	S("refresh", { sessions: sessions(1), steps: [probe("refresh", [[give()]]), probe("refresh", [[give()]]), probe("refresh", [[give({ agent: "web" })]]), probe("refresh", [[give({ transcript: "/t/other" })]]), probe("refresh", [[give({ transcript: "" })]]), probe("refresh", [[{ transcript: "t" }]]), probe("refresh", [[give({ transcript: ["a"] })]]), probe("refresh", [[give({ transcript: ["a"] })]]), probe("lookup", [["$P0"]])] }),
	// witness: a session above (under), in the project or not
	S("witness, the session above runs elsewhere", { steps: [witness([ME, { sid: "s1", root: "$D/app" }, { sid: "s1", root: "$D/ap" }, { sid: "s1" }, { sid: "s1", root: "" }], { under: 1 }), witness([{ sid: "s1", root: "$D/app" }], { under: 1, in: "app" })] }),
	S("witness, the session above has no readable cwd", { steps: [witness([{ ...ME, pid: 1 }, { ...ME, pid: 999999999 }, { sid: null, root: "$D", pid: 1 }])] }),
	S("witness, no session id", { steps: [witness([{ root: "$D" }, { sid: "", root: "$D" }, { sid: 0, root: "$D" }], { under: 1 }), witness([{ sid: null, root: "$D", pid: 0 }])] }),
	S("witness, no registry of the runtime", { steps: [witness([ME], { under: 1 }), witness([{ ...ME, pid: 0 }]), witness([{ ...ME, pid: 0 }], { env: { HOME: "" } }), witness([{ ...ME, pid: 0 }], { env: { HOME: null } })] }),
	S("witness, the registry of the runtime is a file", { home: (H) => write(H, ".claude/sessions", "x"), steps: [witness([{ ...ME, pid: 0 }])] }),
	S("witness, fired by hand", { sessions: sessions(1), steps: [runtime("1.json", { sessionId: "other", cwd: "$D" }), runtime("2.json", "{torn"), runtime("3.json", "null"), runtime("4.txt", mine), witness([ME], { under: 1 }), witness([{ ...ME, pid: 0 }])] }),
	S("witness, its own file torn", { sessions: sessions(1), steps: [runtime("$P0.json", "{torn"), witness([{ ...ME, pid: "$P0" }])] }),
	S("witness, a replay of another session", { sessions: sessions(2), steps: [runtime("$P1.json", { ...other, pid: "$P1", procStart: "$T1" }), witness([ME], { under: 1 }), witness([{ ...ME, pid: "$P0" }])] }),
	S("witness, ours", { steps: [witness([ME], { under: 1, record: recorded }), witness([{ sid: "s1", root: "$D" }], { under: 2, record: recorded })] }),
	S("witness, the file names a recycled pid", { sessions: sessions(1), steps: [runtime("$P0.json", { ...other, procStart: "1" }), witness([{ ...ME, pid: "$P0" }, { ...ME, pid: 0 }])] }),
	S("witness, a start tick that is a number, or none", { sessions: sessions(1), steps: [runtime("$P0.json", { ...other, procStart: 1 }), witness([{ ...ME, pid: 0 }]), runtime("$P0.json", { ...other, procStart: null }), witness([{ ...ME, pid: 0 }, { ...ME, pid: "$P0" }]), runtime("$P0.json", { pid: "$P0", sessionId: "s1", cwd: "$D" }), witness([{ ...ME, pid: 0 }])] }),
	S("witness, the file names a process that is gone", { steps: [runtime("1.json", { pid: 999999999, sessionId: "s1", cwd: "$D" }), witness([{ ...ME, pid: 0 }]), runtime("1.json", { pid: 3000000000, sessionId: "s1", cwd: "$D" }), witness([{ ...ME, pid: 0 }])] }),
	S("witness, the file names no usable pid", { steps: [...[{}, { pid: "x" }, { pid: 0 }, { pid: -4 }, { pid: 1.5 }, { pid: null }].flatMap((p) => [runtime("1.json", { ...p, sessionId: "s1", cwd: "$D" }), witness([{ ...ME, pid: 0 }])])] }),
	S("witness, the file names another user's process", { steps: [runtime("1.json", { pid: 1, sessionId: "s1", cwd: "$D" }), witness([{ ...ME, pid: 0 }, { ...ME, pid: 1 }])] }),
	S("witness, several files carry the id", { sessions: sessions(3), steps: [runtime("1.json", { pid: 999999999, sessionId: "s1", cwd: "$D" }), runtime("2.json", { ...other, pid: "$P0", procStart: "$T0", cwd: "/elsewhere" }), runtime("3.json", { ...other, pid: "$P1", procStart: "$T1" }), runtime("4.json", { ...other, pid: "$P2", procStart: "$T2", cwd: "/x" }), witness([{ ...ME, pid: 0 }, { ...ME, pid: "$P1" }, { ...ME, pid: "$P0" }, { ...ME, pid: 7 }])] }),
	S("witness, alive but elsewhere", { sessions: sessions(1), steps: [...["/elsewhere", "$Dx", "", 0, null].flatMap((cwd) => [runtime("1.json", { ...other, cwd }), witness([{ ...ME, pid: 0 }])]), runtime("1.json", { pid: "$P0", sessionId: "s1" }), witness([{ ...ME, pid: 0 }])] }),
	S("witness, a cwd that is no text", { sessions: sessions(1), steps: [runtime("1.json", { ...other, cwd: 5 }), witness([{ ...ME, pid: 0 }])] }),
	S("witness, an id that is no text", { sessions: sessions(1), steps: [runtime("1.json", { ...other, sessionId: 5 }), witness([{ sid: 5, root: "$D", pid: 0 }, { sid: "5", root: "$D", pid: 0 }, { sid: ["a", "b"], root: "$D", pid: 0 }, { sid: {}, root: "$D", pid: 0 }])] }),
]

const CONTROLS = [
	{ name: "swaps one word of the listing", body: '"$REAL" "$@" > "$0.out"; code=$?; sed "s/ startup / resume /" "$0.out"; exit $code', scenario: "one live entry", red: /stdout/ },
	{ name: "leaves a file undone", body: '"$REAL" "$@"; code=$?; rm -f .run/claude-comm/sessions/*.json; exit $code', scenario: "one live entry", red: /only Node|the program's run changed it/ },
	{ name: "answers one probe wrong", body: '"$REAL" "$@" | sed "s/alive/gone/"', scenario: "the state of a process", red: /stdout/ },
]

// ── the random mix: arrays for the sort, and records and configs ─────────────────────────────────────────────────────
function mixed(rnd) {
	const n = () => (rnd() < 0.5 ? Math.floor(rnd() * 30) : Math.floor(rnd() * 400))
	const arrays = Array.from({ length: 12 }, () => {
		const length = n(), spread = 1 + Math.floor(rnd() * (rnd() < 0.5 ? 4 : 1000)), runs = rnd() < 0.4, holes = rnd() < 0.5 ? rnd() * 0.2 : 0
		let v = 0
		return [Array.from({ length }, () => (rnd() < holes ? {} : runs ? (rnd() < 0.03 ? (v = Math.floor(rnd() * spread)) : (v += rnd() < 0.5 ? 0 : 1)) : Math.floor(rnd() * spread))), any(rnd, ["asc", "desc"])]
	})
	const configs = Array.from({ length: 20 }, () => [{ program: Object.fromEntries(AGENT_NAMES.filter(() => rnd() < 0.3).map((a) => [a, any(rnd, PROGRAM_VALUES)])) }, any(rnd, AGENT_NAMES)])
	const states = Array.from({ length: 20 }, () => [Object.fromEntries(["pid", "start", "boot"].filter(() => rnd() < 0.85).map((k) => [k, rnd() < 0.5 ? alive[k] : any(rnd, [0, 1, "x", null, true, [], "1"])]))])
	return S("mix", { sessions: sessions(1), steps: [probe("sort", arrays), probe("programFor", configs), probe("processState", states)] })
}

// an entry is written as `<pid>.json.tmp-<its writer's pid>`, and Node's writer and the program are two processes
const smooth = (t) => t.replace(/(\.json\.tmp-)\d{4,}/g, "$1<writer>")

// ── a boot id that cannot be read ────────────────────────────────────────────────────────────────────────────────────
/** One open of the boot id, the `n`th of a process, fails with EIO; each call on both sides, what it said and what it left.
 *  The first failing is the proof that the fault is reached; the second failing changes nothing where it is read once. */
const BOOT_ONCE = {
	name: "a boot id that cannot be read, the first time or the second",
	probe: true,
	play(bin, k) {
		const { T, D, H } = k, faults = []
		const boot = readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim()
		const stat = readFileSync(`/proc/${process.pid}/stat`, "utf8"), start = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19])
		const node = (script, fn) => [process.execPath, join(PKG, "test", "port", "probe.mjs"), join(held().bin, script), fn]
		const lock = join(D, ".comm", "launch.lock"), holder = JSON.stringify({ pid: process.pid, start, boot, take: "t" })
		const calls = [
			["record", "session-registry.mjs", "registry", [{ pid: process.pid, transcript: "/t/new.jsonl", agent: "app", source: "startup" }]],
			["takeLock", "team.mjs", "team", [lock, { waitMs: 60 }]],
		]
		for (const when of [1, 2]) for (const [fn, script, word, args] of calls) {
			const [theirs, ours] = [node(script, fn), [bin, word, "probe", fn]].map((cmd) => {
				removeAll(D); makeProject(D, {})
				if (fn === "takeLock") writeFileSync(lock, holder)
				const r = spawnSync("/usr/bin/strace", ["-f", "-qq", "-o", join(T, "trace"), "-P", "/proc/sys/kernel/random/boot_id", "-e", "trace=openat", "-e", `inject=openat:error=EIO:when=${when}`, ...cmd],
					{ cwd: D, input: JSON.stringify(args) + "\n", env: { PATH: "/usr/bin:/bin", HOME: H, TZ: "UTC", CLAUDE_COMM_RUNTIME: join(D, ".run") }, encoding: "utf8", timeout: 15_000 })
				let left = 0
				try { left = readdirSync(join(D, ".run", "claude-comm", "sessions")).length } catch {}
				let held = ""
				try { held = readFileSync(lock, "utf8") === holder ? "the holder's" : "taken" } catch {}
				return `${String(r.stdout).trim()} | ${left} entries | lock ${held} | exit ${r.status}`
			})
			if (theirs !== ours) faults.push(`${fn}, open ${when} fails: Node ${clip(theirs)} / the program ${clip(ours)}`)
			const wanted = { "record 1": /"ok":false.*0 entries/, "record 2": /"ok":true.*1 entries/, "takeLock 2": /"ok":false.*the holder's/ }[`${fn} ${when}`]
			if (wanted && !wanted.test(theirs)) faults.push(`${fn}, open ${when} fails: Node itself gave ${clip(theirs)}`)
		}
		return faults
	},
	control: '"$REAL" "$@" | sed "s/true/false/"',
}

export const tool = { word: "registry", script: "session-registry.mjs", reads: () => true, smooth, coverControl: "witness, its own file torn", checks: [BOOT_ONCE], scenarios: SCENARIOS, controls: CONTROLS, mixed }
