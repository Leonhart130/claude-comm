/**
 * Claude Toolbox PORT JUDGE, the scenarios of `context` (bin/context.mjs). The five wrong answers its header was written
 * against have a scenario each. A session above is a stand-in (`under`), or none (`person`); a pid asked for is a stand-in's.
 * The registry and the transcripts are throwaway ones. `--prove-red` is Node's own and is never played here with its arms.
 */
import { writeFileSync, mkdirSync, utimesSync, symlinkSync, openSync, closeSync, rmSync, readFileSync, chmodSync, existsSync } from "node:fs"
import { join, dirname } from "node:path"
import { spawnSync, execFileSync } from "node:child_process"
import { S, any, random, PAST, tickOf } from "./core.mjs"

const DIRS = ".run/claude-comm/sessions"
const write = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" || Buffer.isBuffer(v) ? v : JSON.stringify(v)) }
const file = (rel, v) => ({ do: (D) => write(D, rel, v) })

// ── lines of a transcript ────────────────────────────────────────────────────────────────────────────────────────────
const prompt = (text = "go") => JSON.stringify({ type: "user", message: { role: "user", content: text } })
const result = (n = 10) => JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "tool_result", content: "x".repeat(n) }] } })
const call = (input, read = 0, made = 0, more = {}) => JSON.stringify({ type: "assistant", ...more, message: { usage: { input_tokens: input, cache_read_input_tokens: read, cache_creation_input_tokens: made, output_tokens: 9 } } })
const raw = (usage, type = "assistant") => JSON.stringify({ type, message: { usage } })
const lines = (...l) => `${l.join("\n")}\n`
/** Turns whose context ends at each figure. */
const turns = (...figures) => lines(...figures.flatMap((n) => [prompt(), call(2, n - 2, 0)]))

const T = "t/a.jsonl"
const run = (...args) => ({ args })
const given = (...more) => run("--transcript", T, ...more)
const both = (...more) => [given(...more), given("--json", ...more)]
/** One transcript, read in text and in JSON. */
const over = (name, content, ...more) => S(name, { files: { [T]: content }, steps: both(...more) })
/** Several transcripts side by side. */
const several = (name, contents, ...more) => S(name, { files: Object.fromEntries(contents.map((c, i) => [`t/${i}.jsonl`, c])), steps: contents.flatMap((_, i) => [run("--transcript", `t/${i}.jsonl`, ...more), run("--transcript", `t/${i}.jsonl`, "--json", ...more)]) })

const pad = (bytes) => JSON.stringify({ type: "progress", data: "y".repeat(bytes) })
const KB = 1024
// a call of the tail, then enough to push what is before it out of the last 512 KB
const far = (before, after) => `${before}${pad(600 * KB)}\n${after}`

// ── the registry ─────────────────────────────────────────────────────────────────────────────────────────────────────
const AT = "2026-05-28T10:00:00.000Z"
/** The entry of stand-in `i`: `more` replaces fields, undefined drops them. */
const entry = (i, more = {}) => ({ do: (D, { pids, ticks, boot }) => {
	const rec = { v: 1, pid: pids[i], start: Number(ticks[i]), boot, transcript: join(D, `t/${i}.jsonl`), agent: "app", source: "startup", at: AT, ...more }
	for (const [k, v] of Object.entries(rec)) if (v === undefined) delete rec[k]
	write(D, `${DIRS}/${pids[i]}.json`, rec)
} })
const sessions = (n) => Array.from({ length: n }, () => ({ in: "." }))
/** An entry written by the stand-in above a step itself (core's UNDER reads ENTRY). */
const own = (more = {}) => ({ ENTRY: JSON.stringify({ v: 1, pid: "@PID@", start: "@TICK@", boot: "$BOOT", transcript: "$D/t/a.jsonl", agent: "app", source: "startup", at: AT, ...more }).replace('"@PID@"', "@PID@").replace('"@TICK@"', "@TICK@") })
const under = (env, ...args) => ({ args, under: 1, env })
const mtime = (rel, seconds) => ({ do: (D) => utimesSync(join(D, rel), seconds, seconds) })
const ago = (rel, minutes) => ({ do: (D) => { const t = (Date.now() - minutes * 60_000) / 1000; utimesSync(join(D, rel), t, t) } })

// ── a session launched as another: a stand-in with no session above it, holding a file of its scratch folder ────────
const ROOT = "/tmp/claude-987654321"
const OLD = "0a1b2c3d-1111-2222-3333-444455556666"
const scratch = (i = 0, name = OLD) => ({ do: (D, { pids, ticks }) => {
	const dir = join(ROOT, `port-judge-${process.pid}`, name), shell = join(D, "bin", "claude"), fifo = join(D, "bin", "wait")
	mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, "held"), "x")
	mkdirSync(dirname(shell), { recursive: true })
	if (!existsSync(shell)) { symlinkSync("/bin/sh", shell); execFileSync("mkfifo", [fifo]) }
	const r = spawnSync("/bin/sh", ["-c", 'exec 3<"$1"; "$2" -c "read x < \\"$3\\"" >/dev/null 2>&1 </dev/null & echo $!', "sh", join(dir, "held"), shell, fifo], { encoding: "utf8" })
	const pid = Number(r.stdout.trim())
	// reparented when its parent is gone, and its command line its own once it has execed
	for (let i = 0; i < 200; i++) { try { if (readFileSync(`/proc/${pid}/cmdline`, "utf8").startsWith(shell) && !readFileSync(`/proc/${pid}/status`, "utf8").includes(`PPid:\t${r.pid}\n`)) break } catch {} spawnSync("sleep", ["0.005"]) }
	for (let p = pid; p > 1;) {
		p = Number(/PPid:\s*(\d+)/.exec(readFileSync(`/proc/${p}/status`, "utf8"))[1])
		if (p > 1 && readFileSync(`/proc/${p}/cmdline`, "utf8").split("\0")[0].split("/").pop() === "claude") throw new Error("the stand-in did not leave the session above the judge")
	}
	pids[i] = pid; ticks[i] = tickOf(pid)
} })
const end = (i = 0) => ({ do: (D, { pids }) => { try { process.kill(pids[i], "SIGKILL") } catch {} rmSync(join(ROOT, `port-judge-${process.pid}`), { recursive: true, force: true }); try { rmSync(ROOT) } catch {} } })

// ── no session above, and no pid: the newest transcript of the folder, a guess ───────────────────────────────────────
const slug = (D) => D.replace(/[/.]/g, "-")
const project = (root, files) => ({ do: (D, { H }) => {
	const dir = join(root === "$H" ? join(H, ".claude", "projects") : join(D, root), slug(D))
	mkdirSync(dir, { recursive: true })
	for (const [name, content, at] of files) {
		if (content === null) { mkdirSync(join(dir, name)); continue }
		if (typeof content === "object") { symlinkSync(content.link, join(dir, name)); continue }
		writeFileSync(join(dir, name), content)
		utimesSync(join(dir, name), at ?? PAST, at ?? PAST)
	}
} })
const person = (...args) => ({ args, person: true, env: { CLAUDE_COMM_PROJECTS: "$D/projects" } })
const guessing = (name, files, ...more) => S(name, { steps: [project("projects", files), person(...more), person("--json", ...more), person("--allow-guess", ...more), person("--allow-guess", "--json", ...more)] })

const SCENARIOS = [
	// 1 and 2: the file's size and its characters say nothing, the last call's own figures do
	several("the size of the file is not the context", [lines(pad(300 * KB), prompt(), call(10, 20, 30)), lines(prompt(), call(400_000, 50_000, 21_000)), lines(prompt(), call(5, 5, 5), result(200_000), call(1, 2, 3))]),
	over("the last call, not the largest", lines(prompt(), call(900_000), prompt(), call(1_000), result(), call(700, 1, 1))),
	// 3: nothing says: unknown, never 0
	several("no figure at all is unknown", ["", "\n", lines(prompt("hello")), lines(call(0, 0, 0)), lines(raw({})), lines(raw(null), raw(0), raw(""), raw("x"), raw(5), raw([1]), raw(true)), "not json\n{cut\n[1]\n7\n\"x\"\n", lines(JSON.stringify({ usage: { input_tokens: 5 } }), JSON.stringify({ type: "assistant", message: "usage" }), JSON.stringify({ type: "assistant", message: [1] }), JSON.stringify({ type: "assistant", message: null }))]),
	S("no file at all is unknown", { files: { "t/d/x": "x" }, steps: [...both(), run("--transcript", "nowhere.jsonl"), run("--transcript", "nowhere.jsonl", "--json"), run("--transcript", "t/a\u00e9 😀.jsonl")] }),
	// 4: the budget is an assumption, and the caller's wins
	S("the budget", { files: { [T]: turns(1000, 2000, 300_000) }, steps: [
		...["1000000", "600000", "500000", "857142", "857143", "300000", "1e6", "0x100000", " 2000000 ", "1.5", "0.001", "1e-320", "1e21", "1e308", "3e5"].flatMap((b) => both("--budget", b)),
		given("--budget"), given("--budget", ""), given("--budget", "abc"), given("--budget", "-5"), given("--budget", "0"), given("--budget", "-0"), given("--budget", "Infinity"), given("--budget", "NaN"), given("--budget", "1_000"), given("--budget", "é \" \\ \u2028 😀"), given("--budget", "--json"), run("--sessions", "--budget", "x"), run("--prove-red", "--budget", "x"), given("--budget", "5", "--budget", "abc"),
	] }),
	// the three words and their exit codes, at their edges
	several("ok, watch, close", [349_999, 350_000, 599_999, 600_000, 600_001, 1_000_000, 5_000_000, 1].map((n) => turns(n))),
	several("rounds left", [turns(1000), turns(1000, 2000), turns(1000, 2000, 3000), turns(1000, 2000, 3001), turns(100_000, 200_000, 100_000), turns(3000, 2000, 1000), turns(1000, 1000, 1000), turns(1000, 1001, 1002), turns(100_000, 590_000, 599_000), turns(100_000, 590_000, 610_000), turns(10, 20, 30, 40, 50_000, 90_000), lines(call(5), prompt(), call(10), prompt(), prompt(), call(30)), lines(prompt(), prompt(), prompt(), call(7)), lines(call(100), prompt(), call(200), prompt())]),
	several("a half is rounded as JavaScript rounds it", [turns(2500), turns(7500), turns(12_500), turns(1500), turns(500), turns(449_500), turns(999_500), lines(prompt(), call(1.0005, 0, 0)), lines(prompt(), call(1.2345, 0, 0)), lines(prompt(), call(1234567.8915, 0, 0)), lines(prompt(), call(999.9995, 0, 0)), lines(prompt(), call(0.0005, 0, 0)), lines(prompt(), call(1e-7, 0, 0)), lines(prompt(), call(1e21, 1, 0)), lines(prompt(), call(1.7e308, 1.7e308, 0))]),
	several("figures that are no numbers, added as JavaScript adds", [lines(raw({ input_tokens: "5" })), lines(raw({ input_tokens: "abc" })), lines(raw({ input_tokens: true, cache_read_input_tokens: 2 })), lines(raw({ input_tokens: [7] })), lines(raw({ input_tokens: {}, cache_read_input_tokens: 3 })), lines(raw({ input_tokens: -5 })), lines(raw({ input_tokens: -5, cache_read_input_tokens: 10 })), lines(raw({ cache_creation_input_tokens: "12" })), turns(0).replace(/$/, lines(prompt(), raw({ input_tokens: "100" }), prompt(), raw({ input_tokens: "200" }), prompt(), raw({ input_tokens: "300" }))), lines(prompt(), raw({ input_tokens: "x" }), prompt(), raw({ input_tokens: "0x10" }), prompt(), raw({ input_tokens: " 20 " }))]),
	// a count that cannot be turned into a number: Node stops there, and no figure before it may be given for the last one
	S("a count JavaScript cannot add stops the reading", { shows: [/TypeError: Cannot convert object to primitive value/], files: {
		"t/a.jsonl": lines(call(1000), raw({ input_tokens: { toString: 0 } })),
		"t/b.jsonl": lines(call(1000), raw({ input_tokens: { toString: 0 } }), call(2000)),
		"t/c.jsonl": lines(call(1000), raw({ cache_read_input_tokens: [{ toString: 1 }] })),
		"t/d.jsonl": far(turns(100, 200, 300), lines(raw({ cache_creation_input_tokens: { toString: null } }))),
		"t/e.jsonl": far(lines(raw({ input_tokens: { toString: 0 } })), lines(prompt(), call(5))),
	}, steps: ["a", "b", "c", "d", "e"].flatMap((f) => [run("--transcript", `t/${f}.jsonl`), run("--transcript", `t/${f}.jsonl`, "--json")]) }),
	several("its control: a last count of 700000, and an object that still adds", [lines(call(1000), call(700000)), lines(call(1000), raw({ input_tokens: { valueOf: 0 }, cache_read_input_tokens: 700000 }))]),
	over("a sub-agent's call counts too", lines(prompt(), call(500_000), prompt(), call(2_000, 0, 0, { isSidechain: true }), prompt(), call(3_000, 0, 0, { isSidechain: true }))),
	over("what a turn is", lines(call(1000), prompt(), call(2000), result(), call(9000), JSON.stringify({ type: "user", message: "" }), call(9500), JSON.stringify({ type: "user", message: "words" }), call(9600), JSON.stringify({ type: "user" }), JSON.stringify({ type: "user", message: 0 }), JSON.stringify({ type: "assistant", message: { content: "no" } }), call(9900), JSON.stringify({ type: "user", message: { content: "both", usage: { input_tokens: 12_000 } } }))),
	// the tail: what is read first
	// Four marks suffice for a tail answer. Dropping the last error here would report 4000 without a full read.
	S("a count that throws after four turns in the tail", {
		files: { [T]: far("", turns(1000, 2000, 3000, 4000) + lines(raw({ input_tokens: { toString: 0 } }))) },
		steps: both(), shows: [/TypeError: Cannot convert object to primitive value/],
	}),
	over("two whole turns in the tail", far(turns(100, 200), turns(1000, 2000, 5000))),
	over("one turn in the tail", far(turns(100, 300_000), turns(400_000))),
	over("no call in the tail", far(turns(100, 300_000, 310_000), lines(prompt(), result()))),
	over("two turns in the tail that shrink", far(turns(100, 200, 300), turns(9000, 8000, 7000))),
	over("no call anywhere, and a long file", far(lines(prompt()), lines(prompt()))),
	over("one line longer than the tail", turns(5, 10, 20) + call(77_000) + "\n" + pad(900 * KB)),
	over("one line longer than the tail, with no end", turns(5, 10, 20) + pad(900 * KB)),
	over("a transcript being written", `${turns(1000, 2000, 3000)}{"type":"assistant","message":{"usage":{"input_tokens":999`),
	over("the last line has no end", `${turns(1000, 2000)}${prompt()}\n${call(3000)}`),
	over("the last line has no end, and the file is long", `${pad(600 * KB)}\n${turns(1000, 2000)}${prompt()}\n${call(3000)}`),
	// the cut falls inside an emoji: four bytes each, so every offset of the four is met
	S("a line cut in a character", { steps: [0, 1, 2, 3].flatMap((i) => { const body = `${turns(10, 20, 30)}`; return [file(`t/${i}.jsonl`, `${"😀".repeat(140 * KB)}\n${"z".repeat(i)}${body}`), run("--transcript", `t/${i}.jsonl`, "--json")] }) }),
	several("line ends and a mark at the start", [turns(1000, 2000, 3000).replaceAll("\n", "\r\n"), `\ufeff${turns(1000, 2000, 3000)}`, `  ${call(5)}\n${call(6)}\n`, `${call(5)}\r\n`]),
	over("bytes that are no UTF-8", Buffer.concat([Buffer.from(turns(1000, 2000, 3000)), Buffer.from([0x7b, 0xff, 0xfe, 0x22, 0x0a]), Buffer.from('{"type":"user","message":{"content":"'), Buffer.from([0xe2, 0x82]), Buffer.from('"}}\n' + call(4000) + "\n")])),
	S("a transcript that cannot be read", { files: { "t/d/x": "x", "t/shut.jsonl": { mode: 0o000, content: turns(5) } }, steps: [run("--transcript", "t/d"), run("--transcript", "t/d", "--json"), run("--transcript", "t/shut.jsonl"), run("--transcript", "/proc/version")] }),
	S("a link is followed", { files: { "t/real.jsonl": turns(1000, 2000, 3000), [T]: { link: "real.jsonl" }, "t/gone.jsonl": { link: "nowhere" } }, steps: [...both(), run("--transcript", "t/gone.jsonl")] }),
	// the flags
	S("a flag with no word, and flags as words", { files: { [T]: turns(1000, 2000, 3000), "--json": turns(5) }, steps: [run("--transcript", "--json"), run("--transcript", T, "extra", "--unknown"), run("--transcript", T, "--transcript", "x"), run("--json", "--transcript", T, "--pid", "abc"), run("--transcript", T, "--allow-guess")] }),
	S("a hook's payload", { files: { [T]: turns(1000, 2000, 3000) }, steps: [
		...[JSON.stringify({ transcript_path: T }), JSON.stringify({ transcript_path: "nowhere" }), JSON.stringify({ transcript_path: "" }), JSON.stringify({ transcript_path: 0 }), JSON.stringify({ transcript_path: false }), JSON.stringify({ transcript_path: null }), "{}", "[]", "null", "7", "\"x\"", "not json", "", `\ufeff{"transcript_path":"${T}"}`].flatMap((stdin) => [{ args: ["--hook"], stdin }, { args: ["--hook", "--json"], stdin }]),
		{ args: ["--hook", "--transcript", T], stdin: "{}" }, { args: ["--hook", "--pid", "x"], stdin: JSON.stringify({ transcript_path: T }) },
	] }),
	S("a pid that is no pid", { steps: [...["abc", "0", "01", "", "-5", "1.5", " 5", "5 ", "0x5", "1e3", "é\"\u2028"].map((v) => run("--pid", v)), run("--pid"), run("--json", "--pid"), run("--pid", "x", "--pid", "1")] }),
	S("a pid the registry does not hold", { sessions: sessions(1), steps: [run("--pid", "999999999"), run("--pid", "999999999", "--json"), run("--pid", "99999999999999999999999"), run("--pid", "$P0"), run("--pid", "1")] }),
	S("a pid that is read", { sessions: sessions(1), files: { "t/0.jsonl": turns(1000, 2000, 3000) }, steps: [entry(0), run("--pid", "$P0"), run("--pid", "$P0", "--json")] }),
	S("an entry that is refused", { sessions: sessions(1), files: { "t/0.jsonl": turns(1000) }, steps: [{ start: 1 }, { boot: "x" }, { pid: 5 }, { transcript: "" }, { transcript: undefined }].flatMap((more) => [entry(0, more), run("--pid", "$P0"), run("--pid", "$P0", "--json")]) }),
	S("registered, and no transcript yet", { sessions: sessions(1), steps: [...[AT, "2026-05-28T10:00:00+02:00", "2099-01-01T00:00:00.000Z", "", 0, null, undefined, "soon"].flatMap((at) => [entry(0, { at }), run("--pid", "$P0")]), entry(0), run("--pid", "$P0", "--json")] }),
	S("an agent's name JavaScript cannot make a text of", { sessions: sessions(1), files: { "t/0.jsonl": turns(1000) }, steps: [entry(0, { agent: { toString: 1 } }), run("--sessions", "--json"), run("--sessions")] }),
	S("a transcript that is no text", { sessions: sessions(1), steps: [entry(0, { transcript: 7 }), run("--pid", "$P0"), entry(0, { transcript: ["a"] }), run("--pid", "$P0")] }),
	S("the entry's transcript cannot be read", { sessions: sessions(1), files: { "t/0.jsonl/x": "x" }, steps: [entry(0), run("--pid", "$P0")] }),
	// 5: a session is never inferred from the scratch folder: a miss refuses, a clear is only said
	S("a miss refuses, whatever the scratch folder holds", { files: { [T]: turns(5) }, steps: [scratch(), run("--pid", "$P0"), run("--pid", "$P0", "--json"), end()] }),
	S("launched as another: a clear is said", { files: { "t/0.jsonl": turns(1000, 2000, 3000) }, steps: [scratch(), entry(0), run("--pid", "$P0"), run("--pid", "$P0", "--json"), run("--sessions"), run("--sessions", "--json"), end()] }),
	S("launched as itself: nothing is said", { files: { [`t/${OLD}.jsonl`]: turns(1000) }, steps: [scratch(), { do: (D, c) => entry(0, { transcript: join(D, `t/${OLD}.jsonl`) }).do(D, c) }, run("--pid", "$P0"), end()] }),
	S("the id is another live session's: nothing is said", { sessions: sessions(2), files: { "t/0.jsonl": turns(1000), [`t/${OLD}.jsonl`]: turns(2000) }, steps: [scratch(), entry(0), { do: (D, c) => entry(1, { transcript: join(D, `t/${OLD}.jsonl`) }).do(D, c) }, run("--pid", "$P0"), run("--sessions"), end()] }),
	S("a scratch folder of no session id", { files: { "t/0.jsonl": turns(1000) }, steps: [scratch(0, "not-an-id"), entry(0), run("--pid", "$P0"), end()] }),
	// this process's own session
	S("the session above, and its transcript", { files: { [T]: turns(1000, 2000, 3000) }, steps: [under(own()), under(own(), "--json"), under(own({ at: "soon", transcript: "$D/none.jsonl" }))] }),
	S("the session above, not in the registry", { steps: [under({}), under({}, "--json"), { args: [], under: 2 }] }),
	// no session above, no pid
	guessing("the newest of several, guessed", [["a.jsonl", turns(1000), PAST], ["b.jsonl", turns(2000), PAST + 100], ["c.jsonl", turns(3000), PAST + 50], ["d.txt", "x", PAST + 900]]),
	guessing("two written at the same instant", [["b.jsonl", turns(2000), PAST], ["a.jsonl", turns(1000), PAST], ["c.jsonl", turns(3000), PAST]]),
	guessing("the only transcript, still a guess", [["a.jsonl", turns(400_000, 500_000, 700_000)]]),
	guessing("no transcript in the folder", [["a.json", "x"], [".jsonl.bak", "x"]]),
	guessing("a guess with nothing to say", [["a.jsonl", lines(prompt())]]),
	guessing("a link to nowhere in the folder", [["a.jsonl", turns(1000)], ["b.jsonl", { link: "nowhere" }]]),
	guessing("a folder named as a transcript", [["a.jsonl", turns(1000)], ["b.jsonl", null]]),
	S("no folder of transcripts", { steps: [person(), person("--json")] }),
	S("the folder of transcripts is a file", { steps: [{ do: (D) => write(D, `projects/${slug(D)}`, "x") }, person()] }),
	S("the folder under HOME", { steps: [project("$H", [["a.jsonl", turns(1000), PAST], ["b.jsonl", turns(2000), PAST + 5]]), { args: ["--allow-guess"], person: true }, { args: ["--allow-guess"], person: true, env: { CLAUDE_COMM_PROJECTS: "" } }] }),
	// --sessions
	S("no live session", { steps: [run("--sessions"), run("--sessions", "--json"), run("--sessions", "--transcript", "x")] }),
	S("sessions of every kind", { ordered: true, sessions: sessions(6), files: { "t/0.jsonl": "x", "t/1.jsonl": "x", "t/2.jsonl": "x", "t/3.jsonl": "x" }, steps: [
		entry(0), ago("t/0.jsonl", 44), entry(1, { agent: "a name longer than its column", at: "2026-05-28T10:00:01.000Z" }), ago("t/1.jsonl", 200),
		entry(2, { agent: "", source: 0, at: "2026-05-28T10:00:02.000Z" }), mtime("t/2.jsonl", 4_000_000_000), entry(3, { agent: undefined, source: undefined, at: undefined }), ago("t/3.jsonl", 89),
		entry(4, { agent: ["x", "y"], at: "2026-05-28T10:00:04.000Z" }), entry(5, { agent: {}, source: {}, at: true }), run("--sessions"), run("--sessions", "--json"), ago("t/0.jsonl", 91), ago("t/1.jsonl", 1.7), run("--sessions") ] }),
	S("a session whose transcript is no text", { sessions: sessions(1), steps: [entry(0, { transcript: 5 }), run("--sessions")] }),
]

const CONTROLS = [
	{ name: "says 0 where nothing says", body: '"$REAL" "$@" > "$0.out"; code=$?; sed "s/UNKNOWN - .*/0 tokens/" "$0.out"; exit $code', scenario: "no figure at all is unknown", red: /stdout/ },
	{ name: "says one word otherwise", body: '"$REAL" "$@" > "$0.out"; code=$?; sed "s/GUESSED/guessed/" "$0.out"; exit $code', scenario: "the only transcript, still a guess", red: /stdout/ },
	{ name: "exits 0 where Node refuses", body: '"$REAL" "$@"; exit 0', scenario: "ok, watch, close", red: /exit/ },
]

const STANDIN = [
	{ name: "the other host's transcript, by its hook", exits: [0, 2], files: { [T]: "ask\nspent 100\nask\nspent 200\nask\nspent 300\n" }, steps: [{ args: ["--hook"], stdin: { gizmo: 1, thread: T } }, { args: ["--hook"], stdin: { gizmo: 1, transcript_path: T } }], says: [[/^context: 300 \/ 1,000,000 tokens \(0%\) - OK\n  session rate: ~100\/turn over 2 turn\(s\) -> ~5997 rounds before close\n  source: hook payload - read full\n$/], [/carried no transcript_path/]] },
]

// ── transcripts mixed from pieces ────────────────────────────────────────────────────────────────────────────────────
const FIGURES = [0, 1, 2, 500, 1000, 349_999, 350_000, 600_000, 0.5, 1.5, 2.0005, -1, null, "7", "", "x", true, [], [3], {}, 1e21]
function mixed(rnd) {
	const figure = () => (rnd() < 0.7 ? Math.floor(rnd() * 900_000) : any(rnd, FIGURES))
	const line = () => {
		const r = rnd()
		if (r < 0.3) return prompt()
		if (r < 0.62) return call(figure(), figure(), figure(), rnd() < 0.1 ? { isSidechain: true } : {})
		if (r < 0.7) return raw(rnd() < 0.5 ? { input_tokens: figure() } : any(rnd, [null, 0, "x", [], {}, { input_tokens: null }]), any(rnd, ["assistant", "user", "system"]))
		if (r < 0.76) return result()
		if (r < 0.86) return JSON.stringify({ type: any(rnd, ["user", "assistant", 5]), message: any(rnd, ["", "a", 0, null, false, { content: "c" }, { content: [] }, { content: 0 }, []]) })
		if (r < 0.9) return pad(Math.floor(rnd() * (rnd() < 0.3 ? 700 * KB : 100)))
		return any(rnd, ["", "{", "}", "{}", "[]", "null", "{\"a\":1}x", " {}", "{\"type\":\"user\",\"message\":{\"content\":\"\\ud83d\"}}", `{"a":${"[".repeat(2000)}${"]".repeat(2000)}}`])
	}
	const one = () => {
		let t = Array.from({ length: Math.floor(rnd() * 14) }, line).join("\n") + (rnd() < 0.8 ? "\n" : "")
		if (rnd() < 0.15) t = `${pad(Math.floor(rnd() * 900 * KB))}\n${t}`
		if (rnd() < 0.15) t = t.slice(0, Math.floor(rnd() * t.length))
		return t
	}
	const n = 6, more = () => (rnd() < 0.3 ? ["--budget", any(rnd, ["1000", "700000", "1e6", "3.5", "0", "x", "2000000"])] : [])
	return S("mix", { files: Object.fromEntries(Array.from({ length: n }, (_, i) => [`t/${i}.jsonl`, one()])), steps: Array.from({ length: n }, (_, i) => run("--transcript", `t/${i}.jsonl`, ...(rnd() < 0.5 ? ["--json"] : []), ...more())) })
}

// the seconds a session has been quiet or registered move while the two sides run
const smooth = (t) => t.replace(/since it registered [\d.]+h ago/g, "since it registered <h>h ago")

export const tool = { word: "context", script: "context.mjs", sources: ["context.mjs"], coverControl: "a hook's payload", scenarios: SCENARIOS, controls: CONTROLS, standin: STANDIN, mixed, smooth }
