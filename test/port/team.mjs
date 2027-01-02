/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox team` against bin/team.mjs: the command under stand-in sessions
 * or as a person (never under the judge's own session), and every export by a probe step, the locks' among them.
 */
import { writeFileSync, mkdirSync, chmodSync, symlinkSync, utimesSync } from "node:fs"
import { join, dirname } from "node:path"
import { pathToFileURL } from "node:url"
import { spawnSync } from "node:child_process"
import { S, any, random, msg, logLine, busy, idle, waiting, record, removeAll, clip, makeProject, PAST } from "./core.mjs"
import { held } from "./oracle.mjs"

const AGENTS = { leader: ".", app: "app", web: "web", db: "db", doc: "doc" }
const TEAMS = { app: ["web"], db: ["web", "doc"] }
const CFG = { leader: "leader", agents: AGENTS, teams: TEAMS }
const cfg = (more = {}) => ({ ...CFG, ...more })
const DIRS = { "app/.k": "", "web/.k": "", "db/.k": "", "doc/.k": "", "nobody/.k": "" }
const team = (name, sc) => S(name, { config: CFG, ...sc, files: { ...DIRS, ...sc.files } })
const write = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)) }
/** A command of a session in `dir`'s folder, of a person, of a session another started. */
const as = (dir, ...args) => ({ args, in: dir, under: 1, person: true })
const person = (...args) => ({ args, person: true })
const nested = (dir, ...args) => ({ args, in: dir, under: 2, person: true })
const probe = (fn, lines, more = {}) => ({ probe: fn, lines, ...more })
const AT = "2026-05-28T10:00:00.000Z", LATER = "2099-01-02T03:04:05.000Z"

// ── the role ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const WHERE = [".", "app", "web", "db", "doc", "nobody"]
const ROLES = WHERE.flatMap((dir) => [{ args: [], in: dir }, ["--agent-root", dir]])
const TEAM_SHAPES = [{ app: ["web"] }, { app: ["web", "db"], web: ["doc"] }, { leader: ["app"] }, { app: [] }, { app: ["web"], db: ["web"] }, {}, { app: ["app"] }, "x", null, 0, { app: ["web"], db: ["doc"] }]

// ── a withdrawal ─────────────────────────────────────────────────────────────────────────────────────────────────────
const W = (agent) => ["--withdraw", agent]
const asked = (who, agent = "web", v = AT) => ({ [`.comm/asked/${agent}/${who}`]: v })

// ── the board ────────────────────────────────────────────────────────────────────────────────────────────────────────
const report = (more) => msg({ kind: "done", from: "web", to: "app", ts: LATER, refPath: "web/R.md", ref: "R.md", ...more })
const row = (more) => logLine({ kind: "done", from: "web", to: "app", ts: LATER, ...more })
const LOG = [
	row({ id: "a" }), row({ id: "b", kind: "blocked", from: "doc", to: "db", ts: "2099-01-01T00:00:00.000Z" }), row({ id: "a" }), row({ id: "c", kind: "nudge" }), row({ id: "d", ts: "2000-01-01T00:00:00.000Z" }),
	"not json", "null", "5", row({ id: "e", ts: "bad", delivered: "2099-03-04T05:06:07.000Z" }), row({ id: "f", ts: "bad", delivered: "worse" }), row({ id: "g", from: "ghost" }), row({ id: "h", from: "web", to: "x y", refPath: "", ref: "plan.md" }),
	row({ id: "i", from: "db", to: "leader", refPath: undefined, ref: undefined }), row({ id: { n: 1 } }), row({ id: { n: 1 } }), row({ id: 7 }), row({ id: 7 }), row({ id: undefined }), row({ id: undefined }), row({ id: null, from: "leader" }), row({ id: "j", from: "app", refPath: "a\nb\u2028c".repeat(100) }),
].join("\n")
const BOXES = {
	".comm/log.jsonl": LOG,
	".comm/inbox/app/m1.json": report({ id: "k", note: "n" }),
	".comm/inbox/app/m2.json": report({ id: "l", kind: "blocked", ts: "not a time" }),
	".comm/inbox/db/m3.json": report({ id: "m", from: "doc", to: "db", ts: "2099-01-01T00:00:00.000Z" }),
	".comm/inbox/db/skip.txt": "x", ".comm/inbox/db/torn.json": "{",
	".comm/asked/web/app": AT, ".comm/asked/web/db": "2026-05-28 11:12:13+02:00", ".comm/asked/web/leader": "some day", ".comm/asked/web/doc": AT, ".comm/asked/doc/db": "", ".comm/asked/app/leader": AT,
}
// m2 has no readable time. The board uses min(mtime, ctime), so fix a recent past minute
// once for both runs. Keep it inside the first reader's 24 h and require it to be shown.
const reportTime = new Date(Math.floor(Date.now() / 60_000) * 60_000 - 3_600_000)
const reportMinute = reportTime.toISOString().slice(5, 16).replace("T", " ")
const fixReportTime = { do: (D) => utimesSync(join(D, ".comm/inbox/app/m2.json"), reportTime, reportTime) }

// Require the whole board on Node's side. `shows` joins stdout and the empty stderr with a newline.
const wordBoard = (ten) => new RegExp(`^board for 'a person at a shell' - since your last look, 05-28 00:00
app · not running
  web · not running
     asked by leader since 05-28 00:00
db · not running
   asked by leader since ${ten}
  web · not running
     asked by leader since 05-28 00:00
  doc · not running
     asked by leader since ${ten}\\n\\n$`)

// Compare the instant as well as what the board prints. In Paris a local hour may be missing or repeated.
const MONTHS = "January February March April May June July August September October November December".split(" ")
const ZONES = "UT UTC GMT Z EDT EST CDT CST MDT MST PDT PST".split(" ")
const DATES = [
	AT, "2026-05-28 10:00 UTC", "2026-05-28 10:00 GMT", "2026-05-28 10:00:00 EST", "2026-05-28 10:00 PM",
	"2026-05-28 (x) 10:00", "May 28 2026", "28 May 2026 10:00 UTC", "2026/05/28 10:00 x", "x 2026/05/28 10:00",
	"May 5", "May 2026", "May 32", "May 0", "5-May-26", "May5 2026", "2026 May 5", "28 mAy 2026", "jUniper 8 2026",
	"Thu, 28 May 2026 10:00:00 GMT", "29 Mar 2026 02:30", "25 Oct 2026 02:30", "Thu, 01 Jan 2026 00:00:00 GMT",
	"May 5 2026 10:00", "May 5 2026 10:00 \0 PM", "2026-05-28 10:00 gMt", "2026-05-28 10:00 pDt",
	"x2026/05/28", "2026-05-28 (x (PM) 5) 10:00", "28 May 2026 PM", "May 5 2026 10:00\u00a0pm",
	...["0:15 PM", "12:01 am", "12:02 PM", "13:00 PM", "10:00PM", "10:00Z", "10:00GMT", "10:00 (x)", "10:00 (x",
		"10:00 PM PST", "10:00 GMT+0230", "10:00 UTC-02:30", "10:00 UTCx", "10:00 CEST", "10:00 é"].map((t) => `2026-05-28 ${t}`),
	...MONTHS.map((m) => `5 ${m} 2026`), ...ZONES.map((z) => `28 May 2026 10:00 ${z}`),
]
function mixedDates(rnd) {
	const pick = (list) => any(rnd, list), int = (n) => Math.floor(rnd() * n)
	return Array.from({ length: 512 }, () => {
		const year = 1998 + int(38), month = int(12), day = 1 + int(28), name = MONTHS[month]
		const m = pick([name, name.slice(0, 3).toUpperCase(), name.toLowerCase()])
		const date = pick([`${day} ${m} ${year}`, `${m} ${day}, ${year}`, `${year} ${m} ${day}`, `${day}-${m}-${year}`, `${year}/${month + 1}/${day}`])
		const clock = `${int(25)}:${String(int(60)).padStart(2, "0")}`
		return pick(["", "Thu, ", "x "]) + date + pick([" ", " (note) "]) + clock + pick(["", " am", " PM", ""]) + pick(["", "", " " + pick(ZONES), " GMT+0200", " x"])
	})
}
const dateLines = [...DATES, ...mixedDates(random(0x129))].map((s) => [s])

// Each look has a report to include and one to leave out. The mark and the clock stay fixed.
const boardLook = (name, mark, out, inside, heading) => {
	const config = { leader: "leader", agents: { leader: ".", web: "web" } }
	const entry = (id, ts) => row({ id, ts, to: "leader", refPath: undefined, ref: id })
	return team(`the board, ${name}`, {
		config, files: { ...(mark && { ".comm/board/a": mark }), ".comm/log.jsonl": [entry("excluded", out), entry("included", inside)].join("\n") },
		steps: [probe("board", [["$D", config, "a", { now: Date.parse("2026-05-29T09:00:00Z") }]], { person: true })], exit0: true,
		shows: [heading, /done 05-28 10:00 → leader: included/, /^(?![\s\S]*excluded)/],
	})
}
const SESSIONS = [{ in: "app", record: busy }, { in: "web", record: idle }, { in: "db", record: waiting }, { in: "doc", record: record({ status: "thinking" }) }]
const boards = (more = {}) => [person("--board"), as(".", "--board"), as("app", "--board"), as("db", "--board"), as("web", "--board"), nested("app", "--board"), as("nobody", "--board")].map((s) => ({ ...s, ...more }))

// ── the exports, by probe ────────────────────────────────────────────────────────────────────────────────────────────
const callers = [{ session: false }, { session: true, pid: 5, unknown: "x" }, { session: true, pid: 5, agent: "leader", nested: 0 }, { session: true, pid: 5, agent: "app", nested: 0 }, { session: true, pid: 5, agent: "web", nested: 0 }, { session: true, pid: 5, agent: null, nested: 0 }, { session: true, pid: 5, agent: "app", nested: 9 }]
const JUDGE_CONFIGS = [CFG, cfg({ teams: undefined }), cfg({ leader: 5 }), cfg({ teams: { app: [] } })]
const PIDS = { agents: { app: { pids: ["$P0", "$P1"] }, web: { pids: ["$P2"] }, db: { pids: ["$P3", "$P4"] }, doc: { pids: [999999999] } } }
const CAPS = [undefined, {}, "x", { working: 1 }, { working: 99 }, { working: "2" }, { working: [2] }, { working: null }, { working: {} }, { working: true }, { windows: 1 }, { windows: 99 }, { windows: "x" }, { availableMb: 1 }, { availableMb: 1e12 }, { availableMb: "0" }, { working: 3, windows: 4, availableMb: 1 }, { working: { toString: 1 } }]
const CAP_SESSIONS = [{ in: "app", record: busy, loose: true }, { in: "app", record: idle, loose: true }, { in: "web", loose: true }, { in: "db", record: waiting, loose: true }, { in: "db", record: record({ status: "keeps no record" }), loose: true }]

// what stands at a lock's path: each case is a step that makes it
const lock = (path) => `$D/locks/${path}`
const make = (what) => ({ do: (D, { pids, ticks, boot }) => {
	const L = join(D, "locks")
	removeAll(L)
	mkdirSync(L)
	what(L, { pids, ticks, boot })
} })
const holder = (v) => (L) => writeFileSync(join(L, "a"), typeof v === "string" ? v : JSON.stringify(v))
const old = (p) => utimesSync(p, PAST, PAST)
const DEAD = { pid: 999999999, start: 1, boot: "x", take: "t" }
// The second open meets the writer only after the probe took a. Before giving that reader the
// dead holder, replace both names. A fresh read of b and the release of a must spare the successors.
const SWAP = `mkfifo locks/b || exit 1
timeout --foreground 6 sh -ec '
    exec 3>locks/b
    test -s locks/a
    mv locks/next-a locks/a
    mv locks/next-b locks/b
    printf %s "$1" >&3
' sh '${JSON.stringify(DEAD)}' &
writer=$!
"$@"
code=$?
wait "$writer" || code=97
echo "$code" > "$0"
`
const LOCKS = [
	["nothing there", () => {}],
	["a dead holder", holder(DEAD)],
	["a dead holder, its folder's leftover steal young", (L) => { holder(DEAD)(L); writeFileSync(join(L, "a.steal"), "1") }],
	["a dead holder, an old steal", (L) => { holder(DEAD)(L); writeFileSync(join(L, "a.steal"), "1"); old(join(L, "a.steal")) }],
	["a steal that is a folder", (L) => { holder(DEAD)(L); mkdirSync(join(L, "a.steal")); old(join(L, "a.steal")) }],
	["a young file with no JSON", holder("{")],
	["an old file with no JSON", (L) => { holder("")(L); old(join(L, "a")) }],
	["a holder that is a number", (L) => { holder("0")(L); old(join(L, "a")) }],
	["a young null", holder("null")],
	["a holder nobody can judge", holder({})],
	["a live holder", (L, { pids, ticks, boot }) => holder({ pid: pids[0], start: Number(ticks[0]), boot, take: "t" })(L)],
	["a holder of another boot", (L, { pids, ticks }) => holder({ pid: pids[0], start: Number(ticks[0]), boot: "another", take: "t" })(L)],
	["a pid used again", (L, { pids, boot }) => holder({ pid: pids[0], start: 1, boot, take: "t" })(L)],
	["the parent holds it", holder({ pid: process.pid, start: 1, boot: "x" })],
	["a link to nothing", (L) => symlinkSync("gone", join(L, "a"))],
	["a folder at the path", (L) => mkdirSync(join(L, "a"))],
	["the folder cannot be written", (L) => chmodSync(L, 0o555)],
	["the folder cannot be written, a dead holder", (L) => { holder(DEAD)(L); chmodSync(L, 0o555) }],
	["the folder cannot be read", (L) => chmodSync(L, 0o000)],
]
const PATHS = ["a", "sub/deeper/a", "a/under"]
const lockSteps = (fn, lines) => LOCKS.flatMap(([, what]) => [make(what), probe(fn, lines)])
const odd = (fn, lines) => [
	make((L) => writeFileSync(join(L, "f"), "x")), probe(fn, ["f/a", "f/sub/a", "f"].map((p) => [lock(p), ...lines])),
	make((L) => symlinkSync("gone", join(L, "l"))), probe(fn, ["l/a", "l/sub/a"].map((p) => [lock(p), ...lines])),
	make((L) => { mkdirSync(join(L, "ro")); chmodSync(join(L, "ro"), 0o555) }), probe(fn, ["ro/sub/a", `ro/${"n".repeat(300)}`].map((p) => [lock(p), ...lines])),
	make((L) => symlinkSync("loop", join(L, "loop"))), probe(fn, [[lock("loop/a"), ...lines]]),
]

const SCENARIOS = [
	team("the help", { steps: [["--help"], ["--board", "--help"], ["x", "--help"]] }),
	team("a call refused", { steps: [["--nope"], ["x"], ["--board", "x"], ["--board", "--all"], ["\u2013board"], ["\u2014x"], ["\u2212y"], ["\u2010z"], ["\u2015"], ["--agent-root", "app", "--y", "z"], ["--withdraw", "web", "more"], ["-"], ["", "x y"], ["--board=1"]] }),
	team("the role, by folder", { steps: ROLES }),
	team("the role, by declaration", { steps: ["leader", "app", "web", "db", "doc", "ghost", " app "].map((a) => ({ args: [], env: { CLAUDE_COMM_AGENT: a }, in: "web" })) }),
	team("the role asked for a folder that is none", { steps: [["--agent-root", "app/R.md"], ["--agent-root", "app/no/such"], ["--agent-root", "app/../db"], ["--agent-root", "$D/web"], ["--agent-root", "--board", "--help"], ["--agent-root", ""], ["--agent-root"]] }),
	...TEAM_SHAPES.map((t, i) => team(`teams shaped, ${i}`, { config: cfg({ teams: t }), steps: [{ args: [], in: "." }, { args: [], in: "app" }, { args: [], in: "web" }, { args: [], in: "db" }, { args: [], in: "doc" }] })),
	team("no teams", { config: { leader: "leader", agents: AGENTS }, steps: ROLES.slice(0, 4).concat([person("--board")]) }),
	team("a leader that is no agent", { config: cfg({ leader: 5 }), steps: ROLES.slice(0, 2) }),
	team("the config's faults are said", { config: cfg({ box: 1, "T=tok": 1 }), steps: [[], { args: [], in: "app" }, { args: [], in: "nobody" }] }),
	// S1: nothing is looked for under "/"; an absolute --agent-root needs no folder, as in Node
	team("in a folder that was removed", { files: asked("app"), steps: [...[[], ["--agent-root", "app"], ["--board"], W("web"), ["--agent-root", "app", "--board"], ["--agent-root", "$D/web"]].map((a) => ({ ...as(".", ...a), gone: true })), as(".", "--agent-root", "app"), as("app", "--board"), as("app", ...W("web"))],
		shows: [/uv_cwd/, /You work for/, /withdrew its request/] }),
	team("no project", { steps: [{ args: [], in: ".." }, { args: ["--board"], in: ".." }, { args: W("web"), in: ".." }, ["--agent-root", "/"], ["--board", "--agent-root", "/"], ["--withdraw", "web", "--agent-root", "/"]] }),
	team("the config is broken", { config: "{no", steps: [[], ["--board"], W("web")] }),
	team("a withdrawal, half said", { steps: [["--withdraw"], ["--withdraw", "--board"], ["--withdraw", ""], ["--board", "--withdraw"]] }),
	team("who cannot withdraw", { files: asked("app"), steps: [person(...W("web")), person(...W("ghost")), as("nobody", ...W("web")), nested("app", ...W("web")), as("app", ...W("ghost")), { ...as("app", ...W("web")), env: { CLAUDE_COMM_AGENT: "ghost" } }] }),
	team("a request withdrawn", { files: asked("app"), steps: [as("app", ...W("web")), as("app", ...W("web"))] }),
	team("the leader withdraws, others wait", { files: { ...asked("leader"), ...asked("app"), ...asked("db") }, steps: [as(".", ...W("web")), as("app", ...W("web")), as("db", ...W("web"))] }),
	team("the last but one goes", { files: { ...asked("app"), ...asked("db", "web", ""), ...asked("doc") }, steps: [as("app", ...W("web"))] }),
	team("no request of this caller", { files: { ...asked("db"), ...asked("app", "doc") }, steps: [as("app", ...W("web")), as("app", ...W("db")), as("app", "--agent-root", "web", ...W("web"))] }),
	team("a request that cannot be read", { files: { ".comm/asked/web/app": { dir: true }, ".comm/asked/doc/app": { mode: 0o000, content: "x" }, ".comm/asked/db/app": { link: "gone" } }, steps: [as("app", ...W("web")), as("app", ...W("doc")), as("app", ...W("db"))] }),
	team("a request that cannot be removed", { files: asked("app"), steps: [{ do: (D) => chmodSync(join(D, ".comm/asked/web"), 0o555) }, as("app", ...W("web"))] }),
	team("the record cannot be written", { files: { ...asked("app", "web", "not a time"), ".comm/withdrawn.jsonl": { dir: true } }, steps: [as("app", ...W("web"))] }),
	team("the board, every report", { files: BOXES, sessions: SESSIONS, env: { TZ: "UTC" }, steps: [fixReportTime, ...boards()], shows: [new RegExp(`blocked ${reportMinute} → app: web/R[.]md`)] }),
	team("the board in another zone", { files: BOXES, env: { TZ: "Asia/Kolkata" }, steps: [person("--board")] }),
	team("the board, since the last look", { files: { ...BOXES, ".comm/board/a_person_at_a_shell": "2098-01-01T00:00:00.000Z", ".comm/board/leader": "2099-01-01T12:00:00.000Z\n", ".comm/board/app": "  " }, steps: [person("--board"), person("--board"), as(".", "--board"), as("app", "--board")] }),
	team("the board, no session running", { files: { ".comm/board/a_person_at_a_shell": "a while ago" }, steps: [person("--board")] }),
	team("the board, two sessions of one agent", { sessions: [{ in: "web" }, { in: "web", record: busy }], steps: [person("--board")] }),
	team("the board, teams that are ignored", { config: cfg({ teams: { app: [], ghost: ["x"] } }), files: BOXES, steps: [person("--board"), as("app", "--board")] }),
	team("the board, a log and a box unreadable", { files: { ".comm/log.jsonl": { mode: 0o000, content: "x" }, ".comm/inbox/app/m.json": report({ id: "k" }), ".comm/inbox/db": "a file, not a box", ".comm/inbox/web/m.json": report({ id: "z" }) }, steps: [person("--board")] }),
	team("the board, its mark cannot be written", { files: { ".comm/board": "x" }, steps: [person("--board")] }),
	team("a message that is no file", { files: { ".comm/inbox/db/link.json": { link: "../../log.jsonl" }, ".comm/inbox/db/dir.json": { dir: true }, ".comm/log.jsonl": LOG }, steps: [person("--board")] }),
	team("a name that cannot be said, in a team", { config: cfg({ teams: { app: [{ toString: 1 }] } }), steps: [[], { args: [], in: "app" }, person("--board")] }),
	// C2: a time JavaScript cannot read is replaced by the delivery's; one it can read is older than the mark, and is not shown
	...[["a time with a colon too many", "005:", /done 03-01 10:00 → leader: r/], ["the same time without it", "", /since your last look/]].map(([name, more, shows]) =>
		team(`the board, ${name}`, { config: { leader: "leader", agents: { leader: ".", web: "web" } }, files: { ".comm/board/a": "2026-02-01T00:00Z", ".comm/log.jsonl": row({ id: "a", to: "leader", ts: `2025-01-01 01:02:03:004:${more}`, delivered: "2026-03-01T10:00Z", refPath: undefined, ref: "r" }) }, steps: [probe("board", [["$D", { leader: "leader", agents: { leader: ".", web: "web" } }, "a", { now: Date.parse("2026-03-02T00:00Z") }]], { person: true })], shows: [shows] })),
	boardLook("a report exactly at the last look", AT, AT, "2026-05-28T10:00:00.001Z", /since your last look, 05-28 10:00/),
	boardLook("a first look at reports 36 and 23 hours old", null, "2026-05-27T21:00:00.000Z", AT, /your first look: the last 24 h/),
	...["UTC", "Europe/Paris"].map((TZ) => team(`the board, dates typed by hand, in ${TZ}`, {
		env: { TZ }, files: { ...asked("leader", "web", "2026-05-28 10:00 PM"), ...asked("leader", "db", "2026/05/28 10:00 x"), ...asked("leader", "doc", "May 5") },
		steps: [person("--board"), probe("dateParse", dateLines)], exit0: true,
		shows: [/asked by leader since 05-28 22:00/, /asked by leader since 2026\/05\/28 10:00 x/, /asked by leader since 05-05 00:00/,
			/"2026\/05\/28 10:00 x",null\]/, TZ === "UTC" ? /"2026-05-28 10:00 PM",1780005600000\]/ : /"2026-05-28 10:00 PM",1779998400000\]/],
	})),
	// Marks and requests with and without month names go through the same comparison.
	...[["digits", ["1", "0", "2026", "2026-05", "2026-05-28", "+002026-05-28T10:00:00Z", "2026/05/28", "t2026-05-28t10:00:00z", "2099-01-01"]], ["words", ["May 28 2026", "28 May 2026 10:00 UTC", "Thu, 28 May 2026 10:00:00 GMT"]]]
		.flatMap(([kind, shapes]) => ["UTC", "Asia/Kolkata"].map((TZ) => team(`the board, times of every shape in ${kind}, in ${TZ}`, { env: { TZ }, files: {
			".comm/board/a_person_at_a_shell": "2026/05/28",
			...Object.fromEntries(shapes.map((v, i) => [`.comm/asked/${["web", "doc", "db"][i % 3]}/${["leader", "app", "web", "db", "doc"].filter((a) => a !== ["web", "doc", "db"][i % 3])[Math.floor(i / 3)]}`, v])),
		}, steps: [person("--board")], exit0: true, shows: [kind === "words" ? wordBoard(TZ === "UTC" ? "05-28 10:00" : "05-28 15:30") : /since your last look, 05-28/] }))),
	// a box of no agent: nothing sets the torn file aside before the board reads it, and a good report is behind it
	team("the board, a torn box", { files: { ".comm/inbox/zz/bad.json": "{", ".comm/inbox/zz/ok.json": report({ id: "z" }) }, steps: [person("--board")], shows: [/done [0-9: -]+ → app: web\/R\.md/] }),
	team("the role, by probe", { steps: [probe("roleOf", JUDGE_CONFIGS.concat(TEAM_SHAPES.map((t) => cfg({ teams: t })), [cfg({ teams: { app: [{ toString: 1 }] } })]).flatMap((c) => ["leader", "app", "web", "db", "doc", "ghost", "", "5"].map((a) => [c, a])))] }),
	team("who may, by probe", { steps: [probe("judge", JUDGE_CONFIGS.flatMap((c) => callers.flatMap((k) => ["web", "doc", "leader", "ghost"].map((a) => [c, k, a])))), { ...probe("judge", [[CFG, { session: true, pid: 5, agent: "doc", nested: 0 }, "web"]]), in: "app" }, probe("withdrawCmd", [["web"], ["a b"]]), probe("callerOf", [[null], [{ agents: {} }], [{ agents: { app: { pids: [] } } }]], { person: true }), probe("callerOf", [[null], [{ agents: {} }]], { under: 1, person: true })] }),
	team("a request opened, by probe", { files: { ".comm/asked/doc": "x" }, steps: [probe("openRequest", [["$D", CFG, "web", "app"], ["$D", CFG, "web", "leader"], ["$D", CFG, "app", "web"], ["$D", CFG, "doc", "db"], ["$D", cfg({ teams: undefined }), "web", "leader"], ["$D", CFG, "web", ""]])] }),
	team("a withdrawal, by probe", { files: { ...asked("app"), ...asked("db") }, steps: [probe("withdraw", [...callers.map((k) => ["$D", CFG, k, "web", { now: 0 }]), ["$D", CFG, callers[3], "web", { now: 1_000_000_000_000 }], ["$D", CFG, callers[2], "ghost", { now: 0 }]])] }),
	team("the turns, by probe", { sessions: [...CAP_SESSIONS, { in: "web", record: busy, env: { HOME: null } }, { in: "web", env: { HOME: "", CLAUDE_CONFIG_DIR: "$H/.claude" }, record: idle }, { in: "web", record: record({ procStart: "1" }) }, { in: "web", record: record({ status: "idle", statusUpdatedAt: 0 }) }, { in: "web", argv0: "sh", record: busy }], steps: [probe("turnNow", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => [`$P${i}`]).concat([[999999999], [1]]))] }),
	team("the caps, by probe", { sessions: CAP_SESSIONS, steps: [probe("capsCheck", CAPS.map((caps) => [cfg({ caps }), PIDS]).concat([[cfg({ caps: { working: 1, windows: 1 } }), { agents: {} }]]))] }),
	// the second is the control of the first: the same session with nobody above it counts
	...[["sessions another started", true, /working 0\/1, windows 0\/1/], ["a session nobody started", false, /working 1\/1, windows 1\/1/]].map(([name, nested, shows]) =>
		team(`the caps, ${name}`, { sessions: [{ in: "app", record: busy, loose: true, nested }], steps: [probe("capsCheck", [[cfg({ caps: { windows: 1, working: 1 } }), { agents: { app: { pids: ["$P0"] } } }]])], shows: [shows] })),
	team("what asks of an agent, by probe", { files: { ...BOXES, ".comm/inbox/web/a.json": msg({ id: "1", ts: "2026-05-28T10:00:02.000Z" }), ".comm/inbox/web/b.json": msg({ id: "2", ts: "2026-05-28T10:00:01.000Z", kind: "blocked" }), ".comm/inbox/web/c.json": msg({ id: "3", kind: "fyi" }), ".comm/inbox/web/d.json": msg({ id: "4", ts: "" }), ".comm/inbox/web/e.json": "null", ".comm/inbox/web/f.json": "[]", ".comm/inbox/web/g.json": msg({ id: "5", ts: "2026-05-28T10:00:01.000Z", from: "x y", kind: "zz" }), ".comm/inbox/doc": "a file" }, steps: [{ do: (D) => { for (const f of ["a", "b", "g"]) utimesSync(join(D, `.comm/inbox/web/${f}.json`), PAST, PAST) } }, probe("asksFor", [["$D", "web"], ["$D", "app"], ["$D", "doc"], ["$D", "ghost"]])] }),
	team("the page, by probe", { files: BOXES, sessions: SESSIONS, steps: [probe("board", [["$D", CFG, "app", { now: 1_700_000_000_000 }], ["$D", CFG, "é r/x", { now: 0 }], ["$D", cfg({ teams: undefined }), "leader", { now: 4_000_000_000_000 }]], { person: true })] }),
	team("a lock taken", { sessions: [{ in: "." }], steps: lockSteps("takeLock", [[lock("a"), { waitMs: 60 }]]) }),
	team("lock successors survive both the steal and the release", {
		steps: [make((L) => { for (const k of ["a", "b"]) write(L, `next-${k}`, { successor: k }) }),
			probe("takeLock", ["a", "b"].map((k) => [lock(k), { waitMs: 0 }]), { wrap: SWAP })],
		exit0: true, shows: [/"ok":true/, /"ok":false,"holder":\{"pid":999999999/],
		holds: { "locks/a": /"successor":"a"/, "locks/b": /"successor":"b"/ },
	}),
	team("lock without a holder after two and a half seconds", {
		steps: [make((L) => {
			holder("{")(L)
			const t = new Date(Date.now() - 2500)
			utimesSync(join(L, "a"), t, t)
		}), probe("takeLock", [[lock("a"), { waitMs: 0 }]])],
		exit0: true, shows: [/"ok":false,"holder":null/], holds: { "locks/a": /\{$/ },
	}),
	team("a lock taken twice by one call, and deeper", { steps: [make(() => {}), probe("takeLock", [[lock("a"), { waitMs: 60 }], [lock("a"), { waitMs: 120 }], [lock("sub/deeper/a"), { waitMs: 60 }]]), ...odd("takeLock", [{ waitMs: 60 }])] }),
	team("what a take would meet", { sessions: [{ in: "." }], steps: [...lockSteps("lockFault", PATHS.map((p) => [lock(p)])), ...odd("lockFault", [])] }),
	team("who holds a lock", { sessions: [{ in: "." }], steps: [...lockSteps("heldBy", PATHS.map((p) => [lock(p)])), ...odd("heldBy", [])] }),
]

// ── the controls ─────────────────────────────────────────────────────────────────────────────────────────────────────
const CONTROLS = [
	{ name: "changes the board beside the dates", scenario: "the board, times of every shape in words, in UTC",
		body: '"$REAL" "$@" | sed "s/app · not running/app · running/"', red: /stdout/ },
	{ name: "drops PM from an instant", scenario: "the board, dates typed by hand, in UTC",
		body: '"$REAL" "$@" | sed "s/1780005600000/1779962400000/"', red: /stdout/ },
	{ name: "swaps a word", body: '"$REAL" "$@" | sed "s/You LEAD/You lead/"', scenario: "the role, by folder", red: /stdout/ },
	{ name: "leaves a file undone", body: '"$REAL" "$@"; code=$?; rm -f .comm/withdrawn.jsonl ../.comm/withdrawn.jsonl; exit $code', scenario: "a request withdrawn", red: /only Node/ },
	{ name: "answers one probe wrong", body: '"$REAL" "$@" | sed "s/true/false/"', scenario: "a lock taken", red: /stdout/ },
	...["pid", "start"].map((k) => ({ name: `names another ${k} for the holder`, body: `"$REAL" "$@" | sed '/"take":"t"/s/"${k}":[0-9]*/"${k}":1/'`, scenario: "a lock taken", red: /stdout/ })),
]

// ── one launch lock, a Node tool and the program ─────────────────────────────────────────────────────────────────────
const HOLD = `const [url, path] = process.argv.slice(2)
const m = await import(url)
const r = m.takeLock(path, { waitMs: 200 })
process.stdout.write(JSON.stringify({ pid: process.pid, ok: r.ok, lent: r.lent ?? false, holder: r.holder?.pid ?? null, fault: m.lockFault(path), heldBy: m.heldBy(path)?.pid ?? null }) + "\\n")
process.stdin.on("end", () => process.exit(0)); process.stdin.resume()
`
// Node holds, the program asks; Node lets go, the program takes. Then the other way round.
const ORDER = `cd "$1" || exit 9
node=$2 hold=$3 url=$4 bin=$5 L=$6
ask() { printf '["%s",{"waitMs":200}]\\n' "$L" | "$bin" team probe "$1"; }
wait_line() { i=0; while [ ! -s "$1" ] && [ $i -lt 500 ]; do sleep 0.01; i=$((i+1)); done; }
mkfifo in1 in2
"$node" "$hold" "$url" "$L" < in1 > o1 & h=$!
exec 3> in1
wait_line o1
echo "node $(cat o1)"
echo "take $(ask takeLock)"
echo "held $(ask heldBy)"
echo "fault $(ask lockFault)"
exec 3>&-
wait $h
echo "then $(ask takeLock)"
[ -e "$L" ] && echo "left"
"$bin" team probe takeLock < in2 > o2 & h=$!
exec 4> in2
printf '["%s",{"waitMs":200}]\\n' "$L" >&4
wait_line o2
echo "port $h $(cat o2)"
echo "nodes $("$node" "$hold" "$url" "$L" < /dev/null)"
exec 4>&-
wait $h
echo "after $("$node" "$hold" "$url" "$L" < /dev/null)"
[ -e "$L" ] && echo "left"
exit 0
`
const MIXED_LOCK = {
	name: "a launch lock held by one program is held for the other",
	probe: true,
	play(bin, k) {
		const { T, D } = k
		makeProject(D, {})
		writeFileSync(join(T, "hold.mjs"), HOLD)
		writeFileSync(join(T, "order.sh"), ORDER)
		const lock = join(D, ".comm", "launch.lock")
		const r = spawnSync("/bin/sh", [join(T, "order.sh"), T, process.execPath, join(T, "hold.mjs"), pathToFileURL(join(held().bin, "team.mjs")).href, bin, lock], { env: { PATH: "/usr/bin:/bin", HOME: k.H, TZ: "UTC" }, encoding: "utf8", timeout: 30_000 })
		const said = Object.fromEntries(String(r.stdout).split("\n").filter(Boolean).map((l) => [l.split(" ")[0], l.slice(l.indexOf(" ") + 1)]))
		const read = (key) => { try { return JSON.parse(said[key].replace(/^\d+ /, "")) } catch { return {} } }
		const faults = [], want = (what, ok) => { if (!ok) faults.push(`${what} (${clip(String(r.stdout) + String(r.stderr))})`) }
		const node = read("node"), port = Number(said.port?.split(" ")[0])
		want("Node took the free lock", node.ok === true)
		want("the program is refused the lock Node holds, and names it", read("take").ok === false && read("take").holder?.pid === node.pid)
		want("the program says who holds it", read("held")?.pid === node.pid)
		want("the program finds the folder can take it", said.fault === "null")
		want("the program takes it once Node let go", read("then").ok === true)
		want("the program took it", read("port").ok === true)
		want("Node is refused the lock the program holds, and names it", read("nodes").ok === false && read("nodes").holder === port && read("nodes").heldBy === port)
		want("Node takes it once the program let go", read("after").ok === true)
		want("no lock is left", said.left === undefined && !/^left$/m.test(String(r.stdout)))
		return faults
	},
	control: '"$REAL" "$@" | sed "s/false/true/"',
}

// ── the random mix: teams, requests, reports ─────────────────────────────────────────────────────────────────────────
function mixed(rnd) {
	const names = Object.keys(AGENTS)
	const teams = {}
	for (const h of names) if (rnd() < 0.35) teams[h] = names.filter(() => rnd() < 0.3)
	const c = cfg({ teams: rnd() < 0.1 ? undefined : teams })
	if (rnd() < 0.2) c.caps = { windows: 3 }
	const files = {}
	for (const a of names) for (const b of names) if (rnd() < 0.15) files[`.comm/asked/${a}/${b}`] = rnd() < 0.8 ? AT : ""
	const when = () => any(rnd, [LATER, AT, "2099-01-01T00:00:00.000Z", "2026-05-28 11:00:00+02:00", "bad", ""])
	files[".comm/log.jsonl"] = Array.from({ length: Math.floor(rnd() * 20) }, () => row({ id: any(rnd, ["a", "b", "c", "d", 1, null]), kind: any(rnd, ["done", "blocked", "nudge"]), from: any(rnd, names), to: any(rnd, names), ts: when() })).join("\n")
	for (let i = 0; i < 5; i++) if (rnd() < 0.5) files[`.comm/inbox/${any(rnd, names)}/${i}.json`] = report({ id: any(rnd, ["a", "e", "f"]), kind: any(rnd, ["done", "blocked"]), from: any(rnd, names), ts: when() })
	const who = () => any(rnd, [".", "app", "web", "db", "doc", "nobody"])
	const steps = [
		{ args: [], in: who() }, ["--agent-root", who()], person("--board"), as(who(), "--board"), as(who(), ...W(any(rnd, names))), as(who(), ...W(any(rnd, names))), nested(who(), ...W(any(rnd, names))), as(who(), "--board"),
		probe("roleOf", names.map((a) => [c, a])), probe("judge", Array.from({ length: 6 }, () => [c, any(rnd, callers), any(rnd, names)])),
	]
	return team("mix", { config: c, files, steps })
}

/** What differs from run to run: a lock's nonce and its holder's own process, the machine's memory. */
// `<own>`: a holder a take of this run wrote, which is the probe's own process; any other holder is compared as it is
const smooth = (t) => t.replace(/"take":"[0-9a-z]{2,}"/g, '"take":"<take>"').replace(/"holder":\{"pid":\d+,"start":\d+,(?="boot":"[^"]*","take":"<take>")/g, '"holder":{"pid":<own>,"start":<own>,').replace(/available \d+ MB/g, "available N MB").replace(/\d+ MB are available/g, "N MB are available")

export const tool = { word: "team", script: "team.mjs", smooth, reads: (args) => !args.includes("--board") && !args.includes("--withdraw"), coverControl: "the board, its mark cannot be written", throwControl: "a message that is no file", checks: [MIXED_LOCK], scenarios: SCENARIOS, controls: CONTROLS, mixed }
