/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox claim` against bin/claim.mjs: a session (a stand-in) or a person
 * takes, lists and releases. Nothing of claim.mjs can be imported (it runs at load), so every export is reached by a
 * command line: `list --json` gives the state, the verdict and the words.
 */
import { writeFileSync, mkdirSync, chmodSync, symlinkSync, existsSync, renameSync } from "node:fs"
import { join, dirname } from "node:path"
import { spawnSync } from "node:child_process"
import { S, any, busy, clip, makeProject, removeAll } from "./core.mjs"
import { held } from "./oracle.mjs"

const AGENTS = { leader: ".", app: "app", web: "web" }
const DIRS = { "app/.k": "", "web/.k": "", "nobody/.k": "" }
const claim = (name, sc) => S(name, { ...sc, files: { ...DIRS, ...sc.files } })
const write = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)) }

const take = (r, ...more) => ["take", r, "--purpose", "vite dev server", ...more]
const as = (dir, args, more = {}) => ({ args, in: dir, under: 1, person: true, ...more })
const person = (args, more = {}) => ({ args, person: true, ...more })
const nested = (dir, args) => ({ args, in: dir, under: 2, person: true })

const AT = "2026-05-28T10:00:00.000Z"
/** A shell line of a session: the pids of the records written between quotes. */
const UNQUOTE = `sed -i 's/"pid":\\([0-9]*\\)/"pid":"\\1"/' "$D"/.comm/claims/*.json`
const rec = (more = {}) => ({ v: 1, at: AT, resource: "port:1", by: "web", by_source: "bus", pid: 999999999, start: 1, boot: "x", holder: "session", purpose: "the api", ...more })
const claims = (name, v) => `.comm/claims/${name}.json`
/** Records whose holder is a stand-in session of the scenario, or dead, or of no boot: written with this boot's id. */
const holders = (list) => ({ do: (D, { pids, ticks, boot }) => {
	for (const [name, more] of list) {
		const live = more.live === undefined ? {} : { pid: pids[more.live], start: Number(ticks[more.live]), boot }
		const { live: n, now, ...rest } = more
		write(D, claims(name), rec({ resource: name, ...live, ...(now ? { boot } : {}), ...rest }))
	}
} })
const STATES = [
	["port:1", { live: 0 }], ["port:2", { now: true }], ["port:3", { now: true, holder: "self" }], ["port:4", {}], ["port:5", { start: undefined }], ["port:6", { boot: undefined }], ["port:7", { pid: "x" }],
	["port:8", { live: 0, by: "app", by_source: "env" }], ["port:9", { live: 0, by_source: "refused-by-bus", purpose: "a \"quote\" é\u2028", at: "" }], ["db.a", { live: 0, by: "", by_source: "", purpose: "", at: 0 }],
	["db.b", { live: 0, by: 5, by_source: 7, purpose: [1], at: {} }], ["db.c", { live: 0, by: {}, pid: undefined }], ["db.d", { pid: 0 }], ["db.e", { pid: -3 }], ["db.f", { pid: null }],
	// a live pid that is not the holder: used again (another start), or from another boot
	["db.g", { live: 0, start: 1 }], ["db.h", { live: 0, boot: "x" }],
]
const BAD = { "corrupt.a": "{", "corrupt.b": "null", "corrupt.c": "[]", "corrupt.d": "{\"v\":2}", "corrupt.e": "\"s\"", "corrupt.f": "{\"v\":\"1\"}", "corrupt.g": "" }
const badFiles = Object.fromEntries(Object.entries(BAD).map(([n, t]) => [claims(n), t]))
const ODD = { ".comm/claims/.hidden.json": "{}", ".comm/claims/a b.json": "{}", ".comm/claims/x..y.json": "{}", ".comm/claims/.json": "{}", ".comm/claims/note.txt": "x", [`.comm/claims/${"n".repeat(70)}.json`]: "{}" }
const UNREAD = { ".comm/claims/shut.json": { mode: 0o000, content: "x" }, ".comm/claims/folder.json": { dir: true }, ".comm/claims/gone.json": { link: "nowhere" } }
const ONE = [{ in: "web", record: busy }]
const LISTS = [["list"], ["list", "--json"]]

// Only these two self claims are volatile. Move the original files after the last read so the
// ordinary claim comparison sees their bytes and modes. Leave every other neighbour in place.
const collectSelfClaims = { do: (D, { H }) => {
	for (const name of ["a.json", "b.json"]) {
		const file = join(H, "none/.comm/claims", name)
		if (existsSync(file)) renameSync(file, join(D, `outside-${name}`))
	}
} }

const SCENARIOS = [
	claim("the help", { steps: [["--help"], ["take", "--help"], ["x", "--help", "--nope"]] }),
	claim("a call refused", { steps: [["--nope"], ["--status", "--agent", "x"], ["list", "--board"], ["take", "a", "b"], ["take", "a", "b", "c"], ["\u2013force"], ["\u2014x"], ["\u2212y"], ["\u2010z"], ["-f"], ["--json=1"], ["--purpose", "--nope", "take", "x", "y"], ["take", "a", "--purpose", "x", "y", "z"]] }),
	claim("a flag with no value", { steps: [["--root"], ["list", "--root", "--json"], ["take", "a", "--purpose"], ["take", "a", "--purpose", "--quiet"], ["take", "a", "--purpose", "x", "--pid"], ["take", "a", "--purpose", "x", "--agent", "--force"], ["take", "a", "--purpose", ""], ["take", "a", "--purpose", "x", "--pid", ""], ["--root", "", "list"]] }),
	claim("no project above", { steps: [{ args: ["list"], in: ".." }, { args: take("a"), in: ".." }, { args: ["release", "a"], in: ".." }, { args: ["nothing"], in: ".." }, { args: ["list", "--root", ""], in: ".." }], shows: [/no project at or above/] }),
	claim("another project, by --root", { steps: [{ args: ["list", "--root", "p"], in: ".." }, { args: ["list", "--root", "$D/app"], in: ".." }, person(["list", "--root", "$H/none"]), person(take("a", "--root", "$H/none")), person(["list", "--root", "$H/none"]), person(["list", "--json", "--root", "$H/none/../none"]), person(["release", "a", "--root", "$H/none"])], shows: [/claimed a ->/] }),
	// K0: a relative --root looks nowhere; with an absolute one `take` stops where it asks the bus, and writes nothing
	claim("in a folder that was removed, a relative root", { steps: [...[take("port:1", "--root", "app"), ["list", "--root", "app"], ["release", "port:1", "--root", "app"], ["list"], take("port:2")].map((a) => as(".", a, { gone: true })), as(".", take("port:3", "--root", "app")), person(["list", "--root", "app"])], shows: [/uv_cwd/, /claimed port:3/] }),
	claim("in a folder that was removed, an absolute root", { files: { ".comm/claims/.k": "" }, sessions: ONE, steps: [holders([["port:2", { live: 0 }]]), ...[take("port:1", "--root", "$D"), take("port:2", "--root", "$D"), ["list", "--root", "$D"], ["release", "port:3", "--root", "$D"]].map((a) => as(".", a, { gone: true })), as(".", take("port:4", "--root", "$D")), person(["list"])], shows: [/uv_cwd/, /claimed port:4/] }),
	// K1: a record whose pid is a text is another's, whoever the number is; the record left as it was is mine
	claim("a pid written as a text", { steps: [as("app", take("port:1"), { then: [UNQUOTE, take("port:1")] }), as("app", take("port:2"), { then: [UNQUOTE, ["release", "port:2"]] }),
		as("app", take("port:3"), { then: [take("port:3"), ["release", "port:3"]] })], shows: [/HELD by app/, /is held by app/, /released port:3/] }),
	claim("no verb", { steps: [[], ["x"], ["--root", "app"], ["--force"], ["--root", "list", "take"], ["--root=x", "list"], ["--json", "list"]] }),
	claim("take refused", { steps: [["take"], ["take", ""], ...["..", "a..b", "a/b", ":a", ".a", "-", "a b", "é", "n".repeat(65), "a\"b\\c\u0001"].map((r) => ["take", r, "--purpose", "x"]), ["take", "a"]], shows: [/a resource name must match/, /needs --purpose/] }),
	claim("release refused", { steps: [["release"], ["release", ""], ["release", ".."], ["release", "a/b"], ["release", "n".repeat(65)], ["release", "free"]], shows: [/release needs a resource name/, /was not claimed/] }),
	claim("a person takes", { steps: [person(take("port:4173")), person(["list"]), person(["list", "--json"]), person(take("port:4173")), person(take("n".repeat(64), "--quiet")), person(["release", "port:4173"]), person(["release", "port:4173"])], shows: [/no agent session could be resolved/, /HOLDER|COMMAND that took this/] }),
	claim("a session takes, by folder", { sessions: ONE, steps: [as(".", take("port:1")), as("app", take("port:2")), as("web", take("port:3", "--quiet")), as("nobody", take("port:4")), nested("app", take("port:5")), person(["list"]), person(["list", "--json"])], shows: [/"by":"app"/, /"holder":"session"/, /"by_source":"none"/] }),
	claim("the same session again, and let go", { steps: [as("app", take("port:1"), { then: [take("port:1"), ["take", "port:1", "--purpose", "other"], ["release", "port:1"], take("port:1", "--quiet"), ["release", "port:1", "--quiet"]] })], shows: [/released port:1/, /"purpose":"other"/] }),
	claim("another's claim stands", { sessions: ONE, steps: [holders([["port:1", { live: 0 }]]), as("app", take("port:1")), as("nobody", take("port:1")), person(take("port:1")), as(".", ["release", "port:1"]), person(["release", "port:1"])], shows: [/HELD by web/, /you are asking as "app"/, /you are asking as "unnamed"/, /is held by web/] }),
	claim("another's claim forced", { sessions: ONE, steps: [holders([["port:1", { live: 0 }], ["port:2", { live: 0 }]]), as("app", take("port:1", "--force")), as("app", ["release", "port:2", "--force"])], shows: [/FORCING port:1/, /released port:2/] }),
	claim("the holder by --pid", { sessions: ONE, steps: [person(take("port:1", "--pid", "$P0")), person(["list"]), person(["release", "port:1"]), ...["0", "-1", "abc", "1.5", "1e3", "999999999", "Infinity", "NaN", " ", "1e999", "0x1"].map((v) => person(take("port:2", "--pid", v))), person(take("port:3", "--pid", " $P0 ")), person(["list", "--json"])], shows: [/"holder":"explicit"/, /--pid must be a positive number/, /is not running/] }),
	claim("a holder gone", { steps: [holders([["port:1", { now: true }], ["port:2", { now: true, holder: "self" }], ["port:3", {}]]), as("app", take("port:1")), as("app", take("port:2")), as("app", take("port:3"))], shows: [/HOLDER IS GONE/, /COMMAND that took this/] }),
	claim("a holder nobody can judge", { steps: [holders([["port:1", { start: undefined }], ["port:2", { boot: undefined }], ["port:3", { pid: "x" }]]), as("app", ["release", "port:1"]), as("app", take("port:1")), as("app", ["release", "port:2", "--force"]), as("app", take("port:3", "--quiet"))], shows: [/--force if you mean it/, /cannot be judged/] }),
	claim("bytes this version cannot read", { files: badFiles, steps: [person(["list"]), person(["list", "--json"]), as("app", take("corrupt.a")), as("app", take("corrupt.b", "--quiet")), person(["release", "corrupt.c"]), person(["release", "corrupt.d", "--quiet"]), person(["release", "corrupt.e"]), person(["list"])], shows: [/SET ASIDE at/, /BYTES THIS VERSION CANNOT READ/, /set aside at/] }),
	claim("bytes that cannot be set aside", { files: { [claims("c")]: "{" }, steps: [{ do: (D) => chmodSync(join(D, ".comm/claims"), 0o555) }, person(take("c")), person(["release", "c"]), person(["list"])], shows: [/set aside at null/, /cannot write/] }),
	claim("a claim that cannot be read", { files: UNREAD, steps: [person(["list"]), person(["list", "--json"]), as("app", take("shut")), as("app", take("folder")), person(["release", "shut"]), person(["release", "folder"]), as("app", take("gone")), person(["list"])], shows: [/could not be read \(EACCES/, /could not be read \(EISDIR/, /COULD NOT BE READ/] }),
	claim("where nothing can be written", { files: { ".comm/claims": "a file" }, steps: [person(take("a")), person(["list"]), person(["list", "--json"]), person(["release", "a"])], shows: [/could not be read|cannot write/, /no claims in/] }),
	claim("a folder that cannot be written", { files: { ".comm/claims/.k": "" }, steps: [holders([["port:1", { now: true }]]), { do: (D) => chmodSync(join(D, ".comm/claims"), 0o555) }, person(take("port:1")), person(take("other")), person(["release", "port:1"])], shows: [/cannot write .*EACCES/, /cannot remove .*EACCES/] }),
	claim("the list of every state", { sessions: ONE, files: { ...badFiles, ...ODD, ...UNREAD }, steps: [holders(STATES), ...LISTS.map((a) => person(a))], shows: [/\[name env, unconfirmed\]/, /\[name refused-by-bus, unconfirmed\]/, /\[object Object\]/, /holder CANNOT BE JUDGED|CANNOT BE JUDGED/] }),
	claim("the list, ordered as text", { steps: [holders(["b", "a", "B", "a10", "a9", "a-b", "a.b", "a:b", "a_b", "Z"].map((n) => [n, { now: true }])), ...LISTS.map((a) => person(a))] }),
	claim("the list of nothing", { files: { ".comm/claims/.k": "" }, steps: [...LISTS.map((a) => person(a))], shows: [/no claims in/, /"claims":\[\]/] }),
	claim("a name that cannot be said", { steps: [holders([["a", { by: { toString: 1 }, now: true }]]), person(["list"]), person(["list", "--json"]), person(take("a")), person(["release", "a"])] }),
	claim("a name typed", { steps: [as("app", take("a", "--agent", "web")), as("app", take("a", "--agent", "app")), as("app", take("b", "--agent", "app"), { env: { CLAUDE_COMM_AGENT: "web" } }), as("nobody", take("c", "--agent", "app")), as("nobody", take("d"), { env: { CLAUDE_COMM_AGENT: "ghost" } }), as("nobody", take("e", "--quiet"), { env: { CLAUDE_COMM_AGENT: "ghost" } }), as("app", take("f"), { env: { CLAUDE_COMM_AGENT: " web " } }), as("nobody", take("g", "--agent", "")), person(["list"])], shows: [/a claim's name is asked, never typed/, /a name it REFUSED/, /\[name refused-by-bus, unconfirmed\]/] }),
	claim("a name where no bus is", { steps: [
		person(take("a", "--root", "$H/none", "--agent", "someone"), { in: ".." }),
		person(take("b", "--root", "$H/none"), { in: "..", env: { CLAUDE_COMM_AGENT: "app" } }),
		person(["list", "--root", "$H/none"], { in: ".." }),
		// The program also rereads list in Node's project. Plant the control on a write after that read.
		person(take("c", "--agent", "x"), { in: ".." }),
		collectSelfClaims,
	], shows: [/"by_source":"flag"|\[name flag/, /"by_source":"env"|\[name env/] }),
	claim("the config is broken", { config: "{no", steps: [as("app", take("a")), as("app", take("b", "--agent", "app")), person(["list"])], shows: [/"by_source":"(none|refused-by-bus)"/] }),
	claim("a config with no agents", { config: { leader: "leader" }, steps: [as("app", take("a")), person(["list"])] }),
	claim("a name the bus says that no claim takes", { config: { leader: "le ader", agents: { "le ader": ".", app: "app" } }, steps: [as(".", take("a")), person(["list"])] }),
]

// ── the controls ─────────────────────────────────────────────────────────────────────────────────────────────────────
const CONTROLS = [
	// Change only the stored author, after the list has already answered.
	{ name: "lies in a self claim outside the project", scenario: "a name where no bus is", red: /file outside-a\.json: from char/,
		body: `"$REAL" "$@"; code=$?
if [ "$2" = take ] && [ "$3" = c ]; then sed -i 's/"by":"someone"/"by":"elsewhere"/' "$HOME/none/.comm/claims/a.json"; fi
exit "$code"` },
	{ name: "swaps a word", body: '"$REAL" "$@" | sed "s/claimed/Claimed/"', scenario: "a person takes", red: /stdout/ },
	{ name: "leaves a file undone", body: '"$REAL" "$@"; code=$?; rm -f .comm/claims/*.json; exit $code', scenario: "a person takes", red: /only Node|the program's run changed it/ },
	{ name: "exits 0 where it refused", body: '"$REAL" "$@"; exit 0', scenario: "take refused", red: /exit/ },
]

// ── both on one project: what a Node tool holds, the program honours, and back ────────────────────────────────────────
/** `first` runs under session A, `second` under session B, which A starts: its own pid, so another agent. */
const both = (k, first, second) => {
	const { T, D, H } = k
	removeAll(D); removeAll(H); mkdirSync(H, { recursive: true })
	makeProject(D, { config: { leader: "leader", agents: AGENTS }, files: DIRS })
	const shell = join(T, "claude")
	if (!existsSync(shell)) symlinkSync("/bin/sh", shell)
	const lists = (a, b) => `echo '<<'; ${a} list --json; echo '||'; ${b} list --json; echo '>>'; echo '<<'; ${a} list; echo '||'; ${b} list; echo '>>'\n`
	writeFileSync(join(T, "b.sh"), `cd app\n${second} take port:1 --purpose second; echo "b1 $?"\n${second} release port:1; echo "b2 $?"\n${lists(second, first)}`)
	writeFileSync(join(T, "c.sh"), `cd app\n${second} take port:1 --purpose forced --force; echo "b3 $?"\n${first} take port:1 --purpose seen; echo "b4 $?"\n${lists(first, second)}`)
	writeFileSync(join(T, "a.sh"), [
		`${first} take port:1 --purpose first; echo "a1 $?"`,
		`'${shell}' '${join(T, "b.sh")}' claude`,
		`${second} take port:1 --purpose again; echo "a2 $?"`,
		`${first} take port:1 --purpose third; echo "a3 $?"`,
		`'${shell}' '${join(T, "c.sh")}' claude`,
		lists(first, second),
		`${second} release port:1; echo "a4 $?"`,
		`${first} list; ${second} list`,
	].join("\n"))
	const r = spawnSync(shell, [join(T, "a.sh"), "claude"], { cwd: D, env: { HOME: H, TZ: "UTC", PATH: "/usr/bin:/bin", CLAUDE_COMM_RUNTIME: join(D, ".run") }, encoding: "utf8", timeout: 30_000 })
	const out = String(r.stdout), faults = []
	const wants = [/^a1 0$/m, /^HELD by leader/m, /^b1 3$/m, /^b2 3$/m, /^a2 0$/m, /^a3 0$/m, /^b3 0$/m, /^b4 0$/m, /^a4 0$/m, /^released port:1$/m]
	for (const re of wants) if (!re.test(out)) faults.push(`${re} is not in what was printed`)
	if (!/is held by leader/.test(String(r.stderr))) faults.push("the release of another's claim was not refused")
	const pairs = [...out.matchAll(/<<\n([\s\S]*?)\|\|\n([\s\S]*?)>>\n/g)]
	if (pairs.length !== 6) faults.push(`${pairs.length} pairs of listings, 6 wanted`)
	for (const [i, [, a, b]] of pairs.entries()) if (!a || a !== b) faults.push(`listing ${i + 1} differs: ${clip(a)} / ${clip(b)}`)
	return faults
}
const MIXED = {
	name: "claims of a Node tool and of the program, on one project",
	play(bin, k) {
		const quoted = (v) => `'${v.replaceAll("'", `'\\''`)}'`
		const node = `${quoted(process.execPath)} ${quoted(join(held().bin, "claim.mjs"))}`, port = `${quoted(bin)} claim`
		return [...both(k, node, port).map((f) => `Node first: ${f}`), ...both(k, port, node).map((f) => `the program first: ${f}`)]
	},
	// the second forces: the program would take what Node holds, and only a check that looks at the refusal sees it
	control: ['"$REAL" "$@" | sed "s/HELD by/HELD/"', 'exec "$REAL" "$@" --force'],
}

// ── the random mix ───────────────────────────────────────────────────────────────────────────────────────────────────
function mixed(rnd) {
	const names = ["port:1", "port:2", "db", "a.b"]
	const recs = names.filter(() => rnd() < 0.6).map((n) => [n, any(rnd, [{ live: 0 }, { now: true }, { now: true, holder: "self" }, {}, { start: undefined }, { live: 0, by: "app", by_source: "env" }])])
	const who = () => any(rnd, [".", "app", "web", "nobody"])
	const name = () => any(rnd, [...names, "..", "x y"])
	const step = () => {
		const flags = [rnd() < 0.3 ? "--force" : null, rnd() < 0.2 ? "--quiet" : null].filter(Boolean)
		const args = any(rnd, [take(name(), ...flags), ["release", name(), ...flags], ["list"], ["list", "--json"], take(name(), "--agent", any(rnd, ["app", "web", "leader"])), ["take", name(), "--pid", any(rnd, ["$P0", "0", "999999999"]), "--purpose", "p"]])
		return rnd() < 0.7 ? as(who(), args) : person(args)
	}
	return claim("mix", { sessions: ONE, files: rnd() < 0.2 ? { [claims("db")]: "{" } : {}, steps: [holders(recs), ...Array.from({ length: 6 }, step)] })
}

/** A claim taken by a command for lack of a session holds that command's own pid and start: its own at each run. */
const smooth = (t) => t
	.replace(/"pid":\d+,"start":\d+(,"boot":"[^"]*","holder":"self")/g, '"pid":<own>,"start":<own>$1')
	.replace(/\(pid \d+\)(?=[^\n]{0,200}the COMMAND that took this)/g, "(pid <own>)")
	.replace(/(?<=the COMMAND that took this[^\n]{0,200}"who":"[^"]{0,80})\(pid \d+\)/g, "(pid <own>)")
	.replace(/pid of this command \(\d+\)/g, "pid of this command (<own>)")
	.replace(/\.tmp\.\d+/g, ".tmp.<own>")
	.replace(/\.corrupt\.\d{13}/g, ".corrupt.<ms>")

export const tool = { word: "claim", script: "claim.mjs", smooth, reads: (args) => args.includes("list"), coverControl: "the holder by --pid", checks: [MIXED], scenarios: SCENARIOS, controls: CONTROLS, mixed }
