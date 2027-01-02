/**
 * `toolbox install` against `node install.mjs`. The installer runs from a KIT: a throwaway copy of the repo's install.mjs,
 * bin/, hook/ (no build) and a CHANGELOG written here, in the scenario's HOME - the program finds it by TOOLBOX_BIN. So
 * `--release` and the `exchange/field` folders are written into the copy, and a last step lists them into the project, where
 * they are compared. The picture of a scenario takes the home (the kit in it) and the folder outside the project too.
 * Every root is the throwaway project of the judge; nothing here installs into a real one.
 */
import { mkdirSync, copyFileSync, readdirSync, readFileSync, writeFileSync, symlinkSync, existsSync, lstatSync, chmodSync, utimesSync, rmSync, appendFileSync, readlinkSync } from "node:fs"
import { join, dirname } from "node:path"
import { execFileSync, spawnSync } from "node:child_process"
import { PKG, S, link, DIR, put, jsonFault, thrown, any, PAST, CONFIG, AGENTS, snapshot, clip } from "./core.mjs"
import { pathToFileURL } from "node:url"
import { held, ORACLE } from "./oracle.mjs"
import { textsOf } from "../../toolbox/install-texts.mjs"

const origin = held().root
const { printOf: hookPrintOf } = await import(pathToFileURL(join(origin, "hook", "build.mjs")).href)

// ── the kit ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const NOTE = (label, print, body) => `## ${label} — bus print \`${print}\` — 2026-05-28\n\n${body}\n\n`
const CHANGELOG = `# CHANGELOG\n\nWhat each release of the bus changes.\n\n${NOTE("2026-05-02.1", "0123456789ab", "- `node .comm/bin/comm.mjs sent` lists what you sent.\n\n- a second line")}${NOTE("2026-05-01.1", "ba9876543210", "- the first one")}`
const HOOK_FILES = ["Cargo.lock", "Cargo.toml", "build.mjs", "src/main.rs", "src/json.rs", "src/node.pin"]
export function putKit(H) {
	const kit = join(H, "kit")
	mkdirSync(join(kit, "bin"), { recursive: true })
	mkdirSync(join(kit, "hook", "src"), { recursive: true })
	copyFileSync(join(origin, "install.mjs"), join(kit, "install.mjs"))
	for (const f of readdirSync(join(origin, "bin"))) if (f.endsWith(".mjs")) copyFileSync(join(origin, "bin", f), join(kit, "bin", f))
	for (const f of HOOK_FILES) copyFileSync(join(origin, "hook", f), join(kit, "hook", f))
	writeFileSync(join(kit, "CHANGELOG.md"), CHANGELOG)
	// a node and nothing else beside it on PATH
	mkdirSync(join(H, "nbin"), { recursive: true })
	if (!existsSync(join(H, "nbin", "node"))) symlinkSync(process.execPath, join(H, "nbin", "node"))
	return kit
}
const ENV = { PATH: "$H/nbin:/usr/bin:/bin", TOOLBOX_BIN: "$H/kit/bin", CLAUDE_COMM_INSTALL_TRACE: "1" }
const NODE = ["/bin/sh", "-c", 'exec node "${TOOLBOX_BIN%/bin}/install.mjs" "$@"', "node-install"]
const INSTALL = (...args) => ({ args })
const CHECK = INSTALL("--check")
/** A step that only prints, on both sides: what a scenario is named for is then in what Node printed. */
const SH = (observe) => ({ observe })
const SHOW = (...files) => SH(`cat ${files.join(" ")}`)

// ── what a step does between two runs ────────────────────────────────────────────────────────────────────────────────
const edit = (rel, f) => ({ do: (D) => { const p = join(D, rel); writeFileSync(p, f(readFileSync(p, "utf8"))) } })
const add = (rel, more) => ({ do: (D) => appendFileSync(join(D, rel), more) })
const gone = (rel) => ({ do: (D) => rmSync(join(D, rel), { recursive: true, force: true }) })
const write = (rel, v) => ({ do: (D) => put(D, rel, v) })
const chmod = (rel, m) => ({ do: (D) => chmodSync(join(D, rel), m) })
const linked = (rel, to) => ({ do: (D) => { mkdirSync(dirname(join(D, rel)), { recursive: true }); rmSync(join(D, rel), { recursive: true, force: true }); symlinkSync(to, join(D, rel)) } })
const walk = (root, f) => {
	for (const name of readdirSync(root).sort()) {
		const p = join(root, name), st = lstatSync(p)
		f(p, st)
		if (st.isDirectory()) walk(p, f)
	}
}
/** Every file's date set back, so that a later run that rewrites one shows. */
const AGE = { do: (D) => walk(D, (p, st) => { if (st.isFile()) utimesSync(p, PAST, PAST) }) }
const DATES = { do: (D) => { const out = []; walk(D, (p, st) => { if (st.isFile() && !p.endsWith("/dates.txt")) out.push(`${p.slice(D.length)} ${st.mtimeMs === PAST * 1000 ? "kept" : "written"}`) }); writeFileSync(join(D, "dates.txt"), out.join("\n")) } }
/** What was written in the kit, listed into the project. */
const KIT = { do: (D, { H }) => {
	const kit = join(H, "kit"), out = []
	walk(kit, (p, st) => out.push(`${p.slice(kit.length)} ${st.isSymbolicLink() ? `-> ${readlinkSync(p)}` : st.isDirectory() ? "folder" : ""}`))
	let log = "(none)"
	try { log = readFileSync(join(kit, "CHANGELOG.md"), "utf8").replace(/\d{4}-\d\d-\d\d(?=\n)/g, "<DAY>") } catch (e) { log = e.code }
	writeFileSync(join(D, "kit.txt"), `${out.join("\n")}\n----\n${log}`)
} }
/** What a folder outside the project holds after the run: nothing of ours. */
const OUTSIDE = { do: (D) => { const o = join(dirname(D), "outside"), out = []; if (existsSync(o)) walk(o, (p) => out.push(p.slice(o.length))); writeFileSync(join(D, "outside.txt"), out.join("\n")) } }
const outside = (more = {}) => (H, D) => {
	const o = join(dirname(D), "outside")
	rmSync(o, { recursive: true, force: true })
	mkdirSync(o)
	for (const [rel, v] of Object.entries(more)) put(o, rel, v)
}

/** One scenario: the kit in HOME, then what it adds to it. */
function I(name, sc) {
	const steps = [...(sc.steps ?? [INSTALL()]), KIT]
	// the picture takes the home (the kit is in it) and the folder outside the project too
	return S(name, { ...sc, theirs, steps, env: { ...ENV, ...(sc.env ?? {}) }, home: (H, D) => { const kit = putKit(H); sc.home?.(H, D, kit) } })
}
const conf = (more) => ({ ...CONFIG, ...more })
const agents = (more, rest = {}) => ({ leader: "leader", agents: { ...AGENTS, ...more }, ...rest })
const settings = (v) => ({ "app/.claude/settings.json": v })

// ── a person's settings ──────────────────────────────────────────────────────────────────────────────────────────────
const MINE = { type: "command", command: "echo mine" }
const OURS_OLD = { type: "command", command: 'node "$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs" stop' }
const THEIRS_LIKE = { type: "command", command: "sh my-telecomm-hook.sh stop" }
const KEYS = `{"zeta":1,"10":"ten","2":"two","a b":null,"__proto__":{"x":1},"constructor":{"y":2},"dup":1,"dup":2,"n":[1e21,-0,1.50,12345678901234567890,1E400,0.1,-1.5e-7],"s":"é\\u2028\\u0007\\ud800","deep":{"b":{"c":[{}, []]}},"toString":"t"}`
const HOOKS_MIXED = { permissions: { allow: ["Bash"] }, hooks: { Stop: [{ hooks: [MINE, OURS_OLD] }, { matcher: "x" }, { hooks: "no list" }, null, 5, { hooks: [OURS_OLD], keep: 1 }, { hooks: [] }, { hooks: [THEIRS_LIKE] }], PreToolUse: [{ matcher: "Edit", hooks: [MINE] }], PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: 'node "$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs" post-tool' }, MINE] }] }, model: "m" }

const settingsScenarios = [
	I("a person's keys, their order, digits, a key twice, __proto__, numbers", { files: settings(KEYS), steps: [INSTALL(), INSTALL(), CHECK] }),
	I("a person's hooks beside ours, in our group, and a name like ours", { files: settings(HOOKS_MIXED), steps: [INSTALL(), INSTALL()] }),
	I("settings with no end of line, CRLF and tabs", { files: { ...settings('{\r\n\t"a": 1\r\n}'), "web/.claude/settings.json": '{"b":2}  \n\n', ".claude/settings.json": "{}" } }),
	I("settings that are no object", { files: { ...settings("[1,2]"), "web/.claude/settings.json": '"text"', ".claude/settings.json": "5" }, steps: [INSTALL(), CHECK] }),
	I("settings null", { files: settings("null") }),
	I("settings with a BOM", { files: settings('﻿{"a":1}'), shows: [/SKIPPED/], steps: [INSTALL(), CHECK] }),
	I("settings with a comment", { files: settings('{\n  // mine\n  "a": 1\n}'), shows: [/not valid JSON/] }),
	I("settings with a trailing comma, another empty", { files: { ...settings('{"a":1,}'), "web/.claude/settings.json": "" }, shows: [/2 agent\(s\) SKIPPED/] }),
	I("settings with a long fault and a lone end", { files: settings('{"a": "' + "x".repeat(300)) }),
	I("a hook list that is an object", { files: settings({ hooks: { Stop: { hooks: [] } } }), shows: [/map is not a function/] }),
	I("a hook list that is a text", { files: settings({ hooks: { SessionStart: "x" } }), shows: [/map is not a function/] }),
	I("hooks that are a list, a text, a number", { files: { ...settings({ hooks: [1, { hooks: [MINE] }] }), "web/.claude/settings.json": { hooks: "ab" }, ".claude/settings.json": { hooks: 7 } }, steps: [INSTALL(), INSTALL()] }),
	I("settings that are a folder", { files: { "app/.claude/settings.json": DIR }, shows: [/EISDIR/] }),
	I("settings nested past what can be written", { files: settings("[".repeat(20_000) + "]".repeat(20_000)), steps: [INSTALL()] }),
]

// ── the status line, the matcher, the skill ──────────────────────────────────────────────────────────────────────────
const optIn = conf({ usage: { statusLine: true, session: 80 } })
const home = (rel, v) => (H) => put(H, rel, v)
const STATUS = { type: "command", command: "my-status" }
const statusScenarios = [
	I("the status line where the project asks", { config: optIn, steps: [INSTALL(), CHECK, write(".comm/config.json", conf({ usage: { statusLine: false } })), INSTALL(), CHECK] }),
	I("a person's status line in the project is kept", { config: optIn, files: settings({ statusLine: STATUS }), shows: [/own statusLine|feeds/] }),
	I("a person's status line at user level", { config: optIn, home: home(".claude/settings.json", JSON.stringify({ statusLine: STATUS }, null, 4)), shows: [/user level/], steps: [INSTALL(), CHECK] }),
	I("a person's status line under CLAUDE_CONFIG_DIR", { config: optIn, env: { CLAUDE_CONFIG_DIR: "$H/other" }, home: home("other/settings.json", { statusLine: STATUS }), shows: [/user level/] }),
	I("a user level that cannot be read", { config: optIn, home: home(".claude/settings.json", "{no") }),
	I("our status line under a person's at user level is taken out", { config: optIn, steps: [INSTALL(), write("u.txt", "x"), { do: (D, { H }) => put(H, ".claude/settings.json", { statusLine: STATUS }) }, INSTALL()] }),
	I("thresholds nothing feeds", { config: conf({ usage: { session: 80, agents: { app: { week: 50 } } } }), shows: [/feeds/] }),
	I("thresholds and no opt-in, one agent of another program", { config: conf({ usage: { week: 80 }, program: { web: "codex" } }), shows: [/feeds/] }),
	I("a relay at: every tool", { config: conf({ relay: { "*": { at: 100000 } } }), shows: [/"matcher": "\*"/], steps: [INSTALL(), CHECK, SHOW("app/.claude/settings.json")] }),
	// app: a program nobody reads, whose "at" still arms every tool; web: another program, which the relay does not know
	I("a relay at for one agent, and a program nobody reads", { config: conf({ relay: { app: { at: 5000 }, web: { at: 5000 } }, program: { app: "nobody-knows", web: "codex" } }), shows: [/app:[\s\S]*"matcher": "\*"[\s\S]*web:(?![\s\S]*"matcher": "\*")[\s\S]*"matcher": "Bash"/],
		steps: [INSTALL(), CHECK, SH("echo app:; cat app/.claude/settings.json; echo web:; cat web/.claude/settings.json")] }),
	I("two agents in one folder, and no leader", { config: { agents: { leader: ".", app: "app", twin: "app", web: "web" } }, steps: [INSTALL(), CHECK] }),
	I("a shared folder with the leader in it", { config: { leader: "app", agents: { leader: ".", app: "app", twin: "./app/", web: "web" } }, steps: [INSTALL(), CHECK] }),
	I("a leader that is a number", { config: { leader: 5, agents: AGENTS } }),
	I("a leader nobody is", { config: { leader: "boss", agents: AGENTS } }),
	I("an agent with a quote in its name, a folder with a space", { config: { leader: "leader", agents: { leader: ".", "a'b $x": "an app's", web: "web" } }, files: { "an app's/R.md": "x" }, steps: [INSTALL(), CHECK] }),
	I("config values that are faults", { config: conf({ usage: { session: 200, wat: 1 }, relay: { at: "x" }, launch: 5, teams: { nobody: ["x"] } }), shows: [/config\.json:/] }),
]

// ── the run twice, --check and its drift ─────────────────────────────────────────────────────────────────────────────
// Run the same kit both ways. Only the program discovers it by walking up from its own executable.
// Remove the temporary copy before the picture of the home, keeping the command's exit.
const above = (step) => ({ ...step, wrap: `if [ "$1" = /bin/sh ]; then exec "$@"; fi
exe="$HOME/kit/standalone"
cp -- "$1" "$exe" && chmod +x "$exe" || exit 97
shift
unset TOOLBOX_BIN
"$exe" "$@"
result=$?
rm -f "$exe" || exit 98
exit "$result"` })
const runScenarios = [
	I("a first install, then a second: nothing is rewritten", { steps: [INSTALL(), AGE, INSTALL(), DATES, CHECK] }),
	I("--check before any install", { shows: [/out of date/], steps: [CHECK] }),
	I("a kit found above the program, with no TOOLBOX_BIN", {
		exit0: true, shows: [/installed at/, /in sync/], steps: [above(INSTALL()), above(CHECK)],
	}),
	I("drift of the bus, a stub, a skill, the README", { shows: [/out of date/], steps: [INSTALL(), add(".comm/bin/comm.mjs", "//x\n"), CHECK, INSTALL(), add("app/.claude/comm-hook.mjs", " "), gone("web/.claude/skills"), add(".comm/README.md", "x"), CHECK, AGE, INSTALL(), DATES, CHECK] }),
	I("drift of the settings: our hook out, a person's key in", { steps: [INSTALL(), edit("app/.claude/settings.json", (t) => { const s = JSON.parse(t); delete s.hooks.Stop; s.mine = 1; return JSON.stringify(s) }), CHECK, INSTALL(), CHECK] }),
	I("drift of nothing: a person's key, written as install writes", { steps: [INSTALL(), edit("app/.claude/settings.json", (t) => `${JSON.stringify({ ...JSON.parse(t), mine: 1 }, null, 2)}\n`), CHECK] }),
	I("drift of the indentation alone", { steps: [INSTALL(), edit("app/.claude/settings.json", (t) => `${JSON.stringify(JSON.parse(t), null, 4)}\n`), CHECK, INSTALL()] }),
	I("drift of .gitignore alone", { steps: [INSTALL(), gone(".gitignore"), CHECK, INSTALL(), CHECK] }),
	I("a run from a folder below the project", { steps: [{ args: [".."], in: "app" }, { args: ["..", "--check"], in: "web" }, { args: ["$D/"], in: "web" }] }),
	I("the root by a link", { files: { "here": link(".") }, steps: [INSTALL("here"), INSTALL("here", "--check"), INSTALL("$D", "--check")] }),
]

// ── .gitignore, prettier, git, the links ─────────────────────────────────────────────────────────────────────────────
const ignore = (t) => I(`.gitignore holding ${JSON.stringify(t)}`, { files: { ".gitignore": t }, steps: [INSTALL(), CHECK] })
const git = (...args) => ({ do: (D) => { const g = join(dirname(D), "gitdir"), env = { PATH: "/usr/bin:/bin", HOME: D, GIT_CONFIG_NOSYSTEM: "1" }; for (const a of args) execFileSync("git", ["-C", D, ...a], { env }) } })
const GIT_INIT = { do: (D) => { const g = join(dirname(D), "gitdir"); rmSync(g, { recursive: true, force: true }); execFileSync("git", ["init", "-q", `--separate-git-dir=${g}`, D], { env: { PATH: "/usr/bin:/bin", HOME: dirname(D), GIT_CONFIG_NOSYSTEM: "1" } }) } }
const LINKS = ["app/.claude/settings.json", "app/.claude/comm-hook.mjs", "app/.claude/skills/claude-comm/SKILL.md", ".comm/bin/comm.mjs", ".comm/README.md", ".gitignore", ".comm/INSTALLED.json", ".comm/bin/wake.mjs"]
const diskScenarios = [
	...["a\n.comm/\n", ".comm\r\nb", " .comm \n", "x", "x\n\n\n\n", "", "#.comm/\n.comm/x\n", "a .comm"].map(ignore),
	I("prettier configured, no ignore file", { files: { "app/.prettierrc": "{}", "web/prettier.config.js": "x" }, steps: [INSTALL(), CHECK, INSTALL()] }),
	I("an ignore file with some of our lines", { files: { "app/.prettierignore": "dist\n  .claude/settings.json  \n\n\n", ".prettierignore": ".claude/comm-hook.mjs\n.claude/settings.json\n.claude/skills/claude-comm/SKILL.md\n" }, steps: [CHECK, INSTALL(), CHECK] }),
	I("live state committed to git", {
		// The fixture's separate Git index records timestamps and inodes of the two different projects.
		ignoreBeside: ["gitdir/index"], shows: [/LIVE BUS STATE/], steps: [GIT_INIT, INSTALL(), write(".comm/log.jsonl", "x\n"), git(["add", "-f", ".comm/config.json", ".comm/log.jsonl", ".comm/bin", ".comm/README.md"]), INSTALL(), CHECK] }),
	I("a git that cannot answer", { shows: [/could not be asked/], files: { "app/.git": "gitdir: nowhere\n", ".git": "gitdir: nowhere\n" } }),
	I("no git on PATH", { env: { PATH: "$H/nbin" }, files: { ".git": DIR }, shows: [/spawnSync git ENOENT/] }),
	...LINKS.map((rel) => I(`a link where ${rel} goes`, { files: { "kept.txt": "a person's file\n" }, steps: [linked(rel, join(...rel.split("/").slice(1).map(() => ".."), "kept.txt")), INSTALL(), CHECK] })),
	I("a link to nothing where the settings go", { steps: [linked("app/.claude/settings.json", "../../nowhere.json"), INSTALL(), CHECK] }),
	I("the inbox is a file", { files: { ".comm/inbox": "x" } }),
	I("a file that cannot be written over: no right on it", { steps: [INSTALL(), write("app/.claude/comm-hook.mjs", "old"), chmod("app/.claude/comm-hook.mjs", 0o444), INSTALL()] }),
	I("the settings' folder cannot be written", { steps: [INSTALL(), write("app/.claude/settings.json", "{}"), chmod("app/.claude", 0o555), INSTALL(), CHECK] }),
	I("the bus folder cannot be written", { steps: [INSTALL(), add(".comm/bin/wake.mjs", "x"), chmod(".comm/bin", 0o555), INSTALL()], shows: [/EACCES/] }),
	I("the project's folder cannot be written", { config: { leader: "leader", agents: { leader: "app", web: "web" } }, steps: [INSTALL(), gone("web/.claude"), chmod("web", 0o555), INSTALL()] }),
	I("a settings file that cannot be read", { files: settings({ a: 1 }), steps: [chmod("app/.claude/settings.json", 0o000), INSTALL()] }),
	I("a stub that cannot be read", { steps: [INSTALL(), chmod("app/.claude/comm-hook.mjs", 0o000), INSTALL()] }),
]

// ── the arguments ────────────────────────────────────────────────────────────────────────────────────────────────────
const REFUSED = [["-x"], ["--chek"], [""], ["--add-agent"], ["--add-agent", ""], ["--add-agent", "--check"], ["--release", "a", "--release"], ["--release", "a", "."], ["--release", "--check"], ["--release", "a", "--add-agent", "x"], [".", "app"], [".", "a b", "it's"], ["--check", "-"], ["—check"]]
const argumentScenarios = [
	I("arguments refused", { shows: [/is not an option/, /takes its label/, /roots given/], steps: REFUSED.map((a) => INSTALL(...a)) }),
	I("no project here", { config: null, steps: [INSTALL(), INSTALL("--check"), INSTALL("nowhere"), INSTALL("--add-agent", "x")], shows: [/no \.comm\/config\.json/] }),
	I("inside a project", { shows: [/inside the project at/], steps: [INSTALL("app"), INSTALL("app", "--check"), INSTALL("app/none"), INSTALL("app", "--add-agent", "x"), { args: [], in: "web" }] }),
	I("inside a project through a link", { config: null, files: { "p2/.comm/config.json": CONFIG, "p2/sub/x": "", "way": link("p2/sub") }, steps: [INSTALL("way"), INSTALL("way/none")] }),
]

// ── --add-agent ──────────────────────────────────────────────────────────────────────────────────────────────────────
const ADD = (...list) => INSTALL(...list.flatMap((v) => ["--add-agent", v]))
const addScenarios = [
	I("an agent added, then again", { steps: [ADD("api", "doc=docs/doc"), ADD("api"), ADD("api=./api", "api2=api"), CHECK, INSTALL("--add-agent", "y", "--check")] }),
	I("an agent whose name or folder is refused", { shows: [/not a usable agent name/, /outside/], steps: [ADD("..x"), ADD("a/b"), ADD("=d"), ADD("x".repeat(65)), ADD("é"), ADD("x=.."), ADD("x=/tmp"), ADD("x=app/../.."), ADD("ok", "bad name")] }),
	I("an agent already there elsewhere", { shows: [/already on the roster/], steps: [ADD("app=web"), ADD("app=app/"), ADD("ok", "app=other")] }),
	I("an agent at the root, and one given by its whole path", { steps: [ADD("top=.", "full=$D/full", "up=app/../up", "same=$D"), CHECK] }),
	I("a folder reached by a link is stored as it is", { files: { "way": link("web"), "deep/er": DIR, "to": link("deep/er") }, steps: [ADD("viaway=way", "viato=to/x")] }),
	I("a folder that is a link out of the project", { home: outside(), files: { "out": link("../outside") }, steps: [ADD("far=out"), ADD("far=out/x"), OUTSIDE] }),
	I("the root by a link, a folder by its real path", { files: { "here": link(".") }, steps: [INSTALL("here", "--add-agent", "n=$D/n"), INSTALL("here", "--check")] }),
	I("a folder that is a file", { files: { "f": "x" }, steps: [ADD("n=f"), ADD("m=f/x")] }),
	I("names every object answers to", { steps: [ADD("constructor"), ADD("toString"), ADD("hasOwnProperty=app"), ADD("__proto__"), ADD("valueOf=x")] }),
	I("a name that is a number", { steps: [ADD("7", "3=three", "010"), CHECK] }),
	I("agents absent", { config: { leader: "leader" }, steps: [ADD("leader=.", "b")] }),
	I("agents a list", { config: { leader: "0", agents: ["app", "web"] }, steps: [ADD("0=app"), ADD("length"), ADD("5", "x=y"), CHECK] }),
	I("agents a text", { config: { agents: "ab" }, steps: [ADD("0=a"), ADD("0=b"), ADD("zz")] }),
	I("agents a number", { config: { agents: 5 }, steps: [ADD("zz")] }),
	I("a roster that holds no text", { config: { agents: { a: 5, b: null, c: false } }, steps: [ADD("a")] }),
	I("a config that is a number", { config: "5", steps: [ADD("zz")] }),
	I("a config that is null", { config: "null", steps: [ADD("zz")] }),
	I("a config that is a list", { config: "[]", steps: [ADD("zz")] }),
	I("the config is a link, and is replaced", { config: null, files: { "real.json": CONFIG, ".comm/config.json": link("../real.json") }, steps: [ADD("n")] }),
]

// ── a roster that is not a roster, a folder that is missing ──────────────────────────────────────────────────────────
const configScenarios = [
	I("an agent with no folder", { config: agents({ gone: "nowhere", also: "x/y" }), shows: [/NO directory/], steps: [INSTALL(), CHECK] }),
	I("a config that does not parse", { config: '{\n  "agents": {,\n}', shows: [/not valid JSON/], steps: [INSTALL(), CHECK, ADD("x")] }),
	I("a config with a BOM", { config: '﻿{"agents":{}}' }),
	I("a config with no agents", { config: {}, steps: [INSTALL(), CHECK] }),
	I("agents a text, installed", { config: { agents: "ab" }, files: { "a/x": "", "b/x": "" } }),
	I("agents a text with no folders", { config: { agents: "ab" } }),
	I("agents a number, installed", { config: { agents: 5 }, steps: [INSTALL(), CHECK] }),
	I("agents null", { config: { agents: null } }),
	I("a config null", { config: "null" }),
	I("a config a list", { config: "[]" }),
	I("a folder that is a number", { config: { agents: { a: 5 } } }),
	I("a folder that is true", { config: { agents: { a: true } } }),
	I("a folder that is an object", { config: { agents: { a: {} } } }),
	I("a folder that is a list", { config: { agents: { a: [] } } }),
	I("a folder that is null", { config: { agents: { leader: ".", a: null } } }),
	I("a folder that is zero below", { config: { agents: { a: 0 } } }),
	I("a folder that is a large number", { config: { agents: { a: 1e21 } } }),
	I("a folder that is empty text", { config: { agents: { leader: "", app: "app" } }, steps: [INSTALL(), CHECK] }),
]

// ── folders that are not this project's agent ────────────────────────────────────────────────────────────────────────
const BUS = (at) => ({ [`${at}/.comm/bin/comm.mjs`]: "// another bus\n" })
const nestedScenarios = [
	I("a folder that holds its own bus", { files: { ...BUS("app"), "app/.claude/x": "" }, shows: [/another project's bus/], steps: [INSTALL(), CHECK] }),
	I("a folder whose .claude meets its own bus, in a team", { config: conf({ teams: { web: ["app", "leader"], app: ["web"] } }), files: BUS("app"), steps: [INSTALL(), CHECK] }),
	I("a folder outside, with no bus", { home: outside(), files: { "web": link("../outside") }, shows: [/outside this project/], steps: [INSTALL(), CHECK, OUTSIDE] }),
	I("a .claude that is a link outside, with another's bus", { home: outside({ ".comm/bin/comm.mjs": "x", ".claude/x": "" }), files: { "app/.claude": link("../../outside/.claude") }, steps: [INSTALL(), CHECK, OUTSIDE] }),
	I("a .claude that is a link to another agent's", { files: { "web/.claude/x": "", "app/.claude": link("../web/.claude") }, shows: [/speaks for/], steps: [INSTALL(), CHECK] }),
	I("a .claude that is a link to nobody's", { files: { "other/.claude/x": "", "app/.claude": link("../other/.claude") }, shows: [/no agent of this roster/], steps: [INSTALL(), CHECK] }),
	I("a .claude that is a link to nothing", { files: { "app/.claude": link("../nowhere") }, shows: [/link to nothing/], steps: [INSTALL(), CHECK] }),
	I("a .claude that is a link to itself", { files: { "app/.claude": link(".claude") }, shows: [/link to nothing/] }),
	I("the leader's folder holds its own bus", { config: { leader: "app", agents: AGENTS }, files: BUS("app"), shows: [/it is this project's leader/], steps: [INSTALL(), CHECK] }),
	I("the leader's folder is a link outside", { config: { leader: "web", agents: AGENTS }, home: outside(), files: { "web": link("../outside") }, shows: [/it is a link to/] }),
	I("the leader's folder is a link to another agent's", { config: { leader: "web", agents: AGENTS }, files: { "web": link("app") }, shows: [/it is this project's leader/] }),
	I("the leader's folder through a link, really the other's", { config: { leader: "a", agents: { leader: ".", a: "way/x", b: "app/x" } }, files: { "app/x/R.md": "", "way": link("app") }, shows: [/another agent of this roster/] }),
	I("the leader's folder through a link, inside", { config: { leader: "a", agents: { leader: ".", a: "way/x" } }, files: { "app/x/.claude": link("../../nowhere"), "way": link("app") }, shows: [/reached through a link/] }),
	I("the leader's folder through a link, outside", { config: { leader: "a", agents: { leader: ".", a: "way/x" } }, home: outside({ "x/R.md": "" }), files: { "way": link("../outside") }, shows: [/outside/], steps: [INSTALL(), OUTSIDE] }),
	I("the leader's .claude is another's", { config: { leader: "app", agents: AGENTS }, files: { "web/.claude/x": "", "app/.claude": link("../web/.claude") }, shows: [/not a link/] }),
	I("the leader at the root, its .claude a link to nothing", { files: { ".claude": link("nowhere") }, shows: [/it is this project's leader/] }),
	I("two nested, one bus outside said once", { config: agents({ api: "api" }), home: outside({ ".comm/bin/comm.mjs": "x", "a/R.md": "", "b/R.md": "" }), files: { "app": link("../outside/a"), "web": link("../outside/b"), "api/x": "", ...BUS("api") }, shows: [/those projects'/], steps: [INSTALL(), CHECK] }),
	I("a name and a folder with U+2028", { config: agents({ "a\u2028b": "odd\u2028one" }), files: BUS("odd\u2028one"), shows: [/\\u2028/], steps: [INSTALL(), CHECK] }),
	I("a team that is no object", { config: conf({ teams: ["app"] }), files: BUS("app") }),
	I("nested and drift together under --check", { files: BUS("app"), steps: [INSTALL(), add(".comm/README.md", "x"), CHECK] }),
]

// ── versions, notes, --release ───────────────────────────────────────────────────────────────────────────────────────
const INSTALLED = (v) => ({ ".comm/INSTALLED.json": v })
const noteOf = (f) => (H, D, kit) => { const p = join(kit, "CHANGELOG.md"); writeFileSync(p, f(readFileSync(p, "utf8"))) }
const REL = (label) => INSTALL("--release", label)
const versionScenarios = [
	I("from an older version: the notes", { files: INSTALLED({ label: "2026-05-01.1", print: "x" }), shows: [/what changed since/], steps: [REL("t.1"), INSTALL()] }),
	I("from an unreleased one", { files: INSTALLED({ label: "2026-05-02.1+unreleased", print: "x" }), steps: [REL("t.1"), INSTALL()] }),
	I("from a version no note names", { files: INSTALLED({ label: "1999", print: "x" }), steps: [REL("t.1"), INSTALL()] }),
	I("from a newer one", { files: INSTALLED({ label: "2026-05-02.1", print: "x" }), home: noteOf((t) => t.replace(/## 2026-05-02[\s\S]*?(?=## 2026-05-01)/, "")) }),
	I("a record with no label, one that is a number", { files: INSTALLED({ label: 5 }), steps: [INSTALL(), write(".comm/INSTALLED.json", "{}"), INSTALL()] }),
	I("a record that is zero, false", { files: INSTALLED("0"), steps: [CHECK, INSTALL(), write(".comm/INSTALLED.json", "false"), CHECK, INSTALL()] }),
	I("a record that does not parse", { files: INSTALLED("{x"), shows: [/not valid JSON/], steps: [INSTALL(), CHECK] }),
	I("the version said by --check", { steps: [CHECK, REL("t.1"), INSTALL(), CHECK, REL("t.2"), add(".comm/INSTALLED.json", " ")] }),
	I("no CHANGELOG", { home: (H, D, kit) => rmSync(join(kit, "CHANGELOG.md")), steps: [INSTALL(), CHECK, REL("t.1"), INSTALL(), CHECK] }),
	I("a CHANGELOG nothing can be read of", { home: noteOf(() => "# only words\n## not one\n"), shows: [/BLIND|records NO version/], steps: [INSTALL(), CHECK, REL("t.1"), INSTALL()] }),
	I("a CHANGELOG that is a folder", { home: (H, D, kit) => { rmSync(join(kit, "CHANGELOG.md")); mkdirSync(join(kit, "CHANGELOG.md")) }, shows: [/not a regular file/], steps: [REL("t.1"), INSTALL()] }),
	I("a CHANGELOG with no right to read", { home: (H, D, kit) => chmodSync(join(kit, "CHANGELOG.md"), 0o000), shows: [/could not be read \(EACCES\)/], steps: [REL("t.1"), INSTALL()] }),
	I("--release refused", { shows: [/needs a label/, /already in/, /could NOT be read back/], steps: [INSTALL("--release"), INSTALL("--release", ""), REL("2026-05-02.1"), REL("two words"), REL("a—b"), REL("t.1"), REL("t.2")] }),
	I("--release of a CHANGELOG with no entry and no end of line", { home: noteOf(() => "# C\n\nwords \n\n"), steps: [REL("t.1"), INSTALL()] }),
	I("--release from anywhere", { config: null, steps: [REL("t.1")] }),
	I("a bus changed since the note", { shows: [/has CHANGED since/], steps: [REL("t.1"), { do: (D, { H }) => appendFileSync(join(H, "kit", "bin", "claim.mjs"), "//\n") }, INSTALL(), CHECK] }),
	I("a kit with no hook folder", { home: (H, D, kit) => rmSync(join(kit, "hook"), { recursive: true }), steps: [REL("t.1"), INSTALL(), CHECK] }),
	I("a tool whose usage lines are odd", { home: (H, D, kit) => { const p = join(kit, "bin", "claim.mjs"); writeFileSync(p, `/*\n *   node bin/claim.mjs one\n *  node  x/bin/claim.mjs   two\n *   node bin/claim.mjs\r\n *   .comm/config.json   "k": 1\n *                          more\n *                    node .comm/bin/claim.mjs no\n *   node claim.mjs\n */\n${readFileSync(p, "utf8")}`) } }),
	I("a bus file that imports the others", { home: (H, D, kit) => { const p = join(kit, "bin", "claim.mjs"); appendFileSync(p, `// from "./who.mjs"; import(new URL("watch.mjs", x)) from './nothing.mjs'\n`) } }),
]

// ── the retired files ────────────────────────────────────────────────────────────────────────────────────────────────
const RETIRED_NAMES = ["ledger.mjs", "restart-signal.mjs", "restart.mjs", "handoff.mjs", "pair.mjs"]
/** The bytes an installer once wrote, out of the repo's history: the first revision of the file that still hashes so. */
let old
function oldBytes() {
	if (old !== undefined) return old
	const out = spawnSync("git", ["-C", PKG, "log", ORACLE, "--format=%H", "-n", "40", "--diff-filter=AM", "--", "bin/pair.mjs"], { encoding: "utf8" })
	const listed = textsOf(readFileSync(join(origin, "install.mjs"), "utf8"))["src/install/texts/retired.txt"] ?? ""
	for (const rev of String(out.stdout).split("\n").filter(Boolean)) {
		const blob = spawnSync("git", ["-C", PKG, "show", `${rev}:bin/pair.mjs`])
		if (blob.status === 0 && listed.includes(sha16(blob.stdout))) return (old = blob.stdout)
	}
	return (old = null)
}
import { createHash } from "node:crypto"
const sha16 = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16)
const OLD = (D) => { const b = oldBytes(); if (b) writeFileSync(join(D, ".comm", "bin", "pair.mjs"), b) }
const retiredScenarios = [
	I("retired names holding a person's bytes", { files: Object.fromEntries(RETIRED_NAMES.map((f) => [`.comm/bin/${f}`, "mine\n"])), shows: [/LEFT/], steps: [INSTALL(), CHECK] }),
	I("a retired file as it was written: removed", { shows: [/removed:/], steps: [INSTALL(), { do: OLD }, CHECK, INSTALL(), CHECK] }),
	I("a retired file that cannot be removed", { shows: [/STILL THERE/], steps: [INSTALL(), { do: OLD }, chmod(".comm/bin", 0o555), INSTALL(), CHECK] }),
	I("a retired name that cannot be read, one a folder, one a link", { files: { ".comm/bin/ledger.mjs": "x", ".comm/bin/restart.mjs": DIR, ".comm/bin/handoff.mjs": link("nowhere") }, steps: [chmod(".comm/bin/ledger.mjs", 0o000), INSTALL(), CHECK] }),
	I("a stuck file with a folder missing", { config: agents({ gone: "nowhere" }), steps: [{ do: (D) => put(D, ".comm/bin/ledger.mjs", "x") }, chmod(".comm/bin/ledger.mjs", 0o000), INSTALL()] }),
]

// ── the program in front of the tool-call hook ───────────────────────────────────────────────────────────────────────
const TARGET = "hook/target/x86_64-unknown-linux-gnu/release/comm-hook"
const PRINT = hookPrintOf(join(origin, "hook"))
const program = (body) => ({ mode: 0o755, body: `#!/bin/sh\n${body}\n` })
const built = (p) => (H, D, kit) => { mkdirSync(dirname(join(kit, TARGET)), { recursive: true }); writeFileSync(join(kit, TARGET), p.body, { mode: p.mode }) }
const GOOD = program(`[ "$1" = --print ] && echo ${PRINT}`), WRONG = program("echo 0000000000000000"), SLOW = program("sleep 5"), FAILS = program(`echo ${PRINT}; exit 1`)
const installedProgram = (p) => write(".comm/bin/comm-hook", p.body)
const executable = chmod(".comm/bin/comm-hook", 0o755)
const programScenarios = [
	I("a program built: copied, then kept", { home: built(GOOD), steps: [INSTALL(), AGE, INSTALL(), DATES, CHECK, chmod(".comm/bin/comm-hook", 0o700), CHECK, INSTALL(), CHECK, REL("t.1")] }),
	I("a program installed and none built: kept", { home: built(GOOD), steps: [INSTALL(), { do: (D, { H }) => rmSync(join(H, "kit", TARGET)) }, INSTALL(), CHECK] }),
	I("a program that answers another print", { home: built(WRONG), shows: [/not taken/], steps: [INSTALL(), CHECK] }),
	I("a program that answers and fails", { home: built(FAILS), shows: [/not taken/] }),
	I("an old program in front of new code is removed", { shows: [/removed: \.comm\/bin\/comm-hook/], steps: [INSTALL(), installedProgram(WRONG), executable, CHECK, INSTALL(), CHECK] }),
	I("an old program replaced by the built one", { home: built(GOOD), steps: [installedProgram(WRONG), executable, CHECK, INSTALL()] }),
	I("a program that does not answer in time", { home: built(SLOW), shows: [/no answer in 2 s/] }),
	I("an old program that cannot be removed", { shows: [/cannot be removed/], steps: [INSTALL(), installedProgram(WRONG), executable, chmod(".comm/bin", 0o555), INSTALL(), CHECK] }),
	I("a program that is a link, a FIFO", { home: built(GOOD), steps: [INSTALL(), linked(".comm/bin/comm-hook", "../../nowhere"), CHECK, INSTALL(), gone(".comm/bin/comm-hook"), { do: (D) => execFileSync("mkfifo", [join(D, ".comm/bin/comm-hook")]) }, INSTALL()] }),
	I("a pin that does not stand: no program is taken", { home: (H, D, kit) => { built(GOOD)(H, D, kit); writeFileSync(join(kit, "hook/src/node.pin"), "0".repeat(16) + "\n") }, shows: [/not taken/] }),
	I("the code to install changes while it runs", { home: built(program(`echo ${PRINT}; echo "//" >> "\${0%/hook/target/*}/bin/usage.mjs"`)), shows: [/changed while this install ran/], steps: [INSTALL()] }),
	I("the built program is the kit's own: a file with no right to run", { home: built({ ...GOOD, mode: 0o644 }), shows: [/not taken/] }),
]

// ── sessions already there ───────────────────────────────────────────────────────────────────────────────────────────
const sessionScenarios = [
	I("a session already runs there", { sessions: [{ in: "app" }, { in: "app" }, { in: "." }], ordered: true, shows: [/FIRST install/], steps: [INSTALL(), INSTALL()] }),
	I("sessions that are not one: printing, another name, below", { files: { "app/deep/x": "" }, sessions: [{ in: "app", argv: ["-p"] }, { in: "web", argv: ["a", "--print"] }, { in: ".", argv0: "notclaude" }, { in: "app/deep" }], steps: [INSTALL()] }),
	I("a session by a whole path of the program", { sessions: [{ in: "web", argv0: "/x/y/claude", argv: ["--printer"] }], shows: [/FIRST install/] }),
]

// ── branches of install.mjs the review found nothing played (a mutant of each survived) ─────────────────────────────
const STUBS = "app/.claude/comm-hook.mjs", SETTINGS = "app/.claude/settings.json"
const NAMED_LIKE = { type: "command", command: 'node "$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs" stopped' }
const newer = { do: (D, { H }) => { const p = join(H, "kit", "CHANGELOG.md"); writeFileSync(p, readFileSync(p, "utf8").replace("## t.1", () => `${NOTE("t.2", "000000000000", "- later")}## t.1`)) } }
/** The Nth rename of the run that follows fails: the temporary file is written, and does not take the file's place. */
const FAILS_AT = (n) => ({ args: [], wrap: `strace -f -qq -o /dev/null -e trace=rename,renameat,renameat2 -e inject=rename,renameat,renameat2:error=EPERM:when=${n} "$@"` })
const branchScenarios = [
	I("a person's hooks beside ours under SessionStart and PostToolUseFailure", { files: settings({ hooks: { SessionStart: [{ hooks: [MINE] }], PostToolUseFailure: [{ matcher: "x", hooks: [MINE] }] } }), shows: [/echo mine/], steps: [INSTALL(), CHECK, SHOW(SETTINGS)] }),
	I("a person's status line in the project is kept where the project asks for none", { files: settings({ statusLine: STATUS }), shows: [/my-status/], steps: [INSTALL(), CHECK, SHOW(SETTINGS)] }),
	I("a name like ours: a command that only starts like ours", { files: settings({ hooks: { Stop: [{ hooks: [NAMED_LIKE] }] } }), shows: [/comm-hook\.mjs\\" stopped/], steps: [INSTALL(), CHECK, SHOW(SETTINGS)] }),
	I("an agent added, then again: a config with other keys", { config: conf({ usage: { session: 80 }, mine: [1] }), shows: [/"usage"/, /"mine"/], steps: [ADD("api"), SHOW(".comm/config.json")] }),
	I("a stub that cannot be read, under --check", { shows: [/EACCES/], steps: [INSTALL(), chmod(STUBS, 0o000), CHECK] }),
	I("a settings file that cannot be read, under --check", { files: settings({ a: 1 }), shows: [/EACCES/], steps: [INSTALL(), chmod(SETTINGS, 0o000), CHECK] }),
	I("a program that is a link to a good one", { home: built(GOOD), shows: [/out of date/], steps: [INSTALL(), linked(".comm/bin/comm-hook", `../../../home/kit/${TARGET}`), CHECK, INSTALL(), CHECK] }),
	I("a kit whose print is an older note than the top one", { shows: [/version: t\.1/, /has CHANGED since/], steps: [REL("t.1"), newer, INSTALL(), CHECK] }),
	I("drift of the settings, and a rename that fails once the temporary file is written", { shows: [/EPERM: operation not permitted, rename/], steps: [INSTALL(),
		edit(SETTINGS, (t) => { const s = JSON.parse(t); delete s.hooks.Stop; s.mine = 1; return JSON.stringify(s) }), FAILS_AT(1), add(".comm/bin/comm.mjs", "//x\n"), FAILS_AT(1)] }),
	// S1: Node's HERE is the real path, whatever the kit was named by
	I("a kit named through a link", { home: (H) => symlinkSync("kit", join(H, "klink")), env: { TOOLBOX_BIN: "$H/klink/bin" }, shows: [/"from": "[^"]*\/home\/kit"/], steps: [INSTALL(), CHECK, REL("t.1"), INSTALL(), CHECK, SHOW(".comm/INSTALLED.json")] }),
]

// a program can be traced by one tracer only: under `strace` (the run that watches what the judge writes) the injection cannot be
const TRACED = !/^TracerPid:\s*0$/m.test(readFileSync("/proc/self/status", "utf8"))
if (TRACED) console.log("under a tracer: the scenario with a rename that fails is LEFT OUT")

const every = [...branchScenarios.filter((s) => !(TRACED && /a rename that fails/.test(s.name))), ...runScenarios, ...settingsScenarios, ...statusScenarios, ...diskScenarios, ...argumentScenarios, ...addScenarios, ...configScenarios, ...nestedScenarios, ...versionScenarios, ...retiredScenarios, ...programScenarios, ...sessionScenarios]
every.push(I("a relative project in a folder that was removed", {
	steps: [{ args: ["--check"], gone: true }, { args: [".", "--check"], gone: true }, CHECK],
	shows: [/uv_cwd/, /out of date/],
}))
// `INSTALL_PART=k/n`: one part of them, for parts run side by side. The controls' scenarios are in every part.
const CONTROLLED = ["a first install, then a second: nothing is rewritten", "a person's keys, their order, digits, a key twice, __proto__, numbers", "--check before any install", "a person's status line at user level"]
const [part, parts] = (process.env.INSTALL_PART ?? "1/1").split("/").map(Number)
const scenarios = every.filter((s, i) => i % parts === part - 1 || CONTROLLED.includes(s.name))

// ── V8's words for a file that is not JSON: ours say where, and no byte of it ────────────────────────────────────────
function theirs(said, D) {
	// a crash Node prints with its stack: the trace lines of what was written before it are kept, and the error's own line
	if (/\n {4}at /.test(said)) said = said.split("\n").filter((l) => /^claude-comm-(write|remove): /.test(l)).map((l) => `${l}\n`).join("") + thrown(said)
	return said.replace(/(\/[^\n]*?) exists but is not valid JSON \(([\s\S]*?)\)\.\n  Refusing/g, (all, path, why) => {
		let fault = null
		try { fault = jsonFault(readFileSync(Buffer.from(path, "latin1").toString("utf8"), "utf8")) } catch {}
		return fault ? all.replace(`(${why})`, () => `(line ${fault.line} column ${fault.column})`) : all
	})
}

// ── the random mix of settings files ─────────────────────────────────────────────────────────────────────────────────
const VALUES = ["1", "-0", "1e21", "0.1", "null", "true", '"x"', '"é\\u2028"', "[]", "{}", '[1,{"a":2}]', "12345678901234567890", "1E400"]
const NAMES = ["a", "b", "10", "2", "__proto__", "constructor", "dup", "permissions", "env", "model", "hooks", "statusLine", "a b", ""]
const COMMANDS = ["echo mine", "sh my-telecomm-hook.sh stop", 'node "$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs" stop', "x/.claude/comm-hook.mjs post-tool", ".claude/comm-hook.mjs statusline", '.claude/comm-hook.mjs" session-start', ".claude/comm-hook.mjs stopped"]
const object = (rnd, depth) => `{${Array.from({ length: Math.floor(rnd() * 4) }, () => `${JSON.stringify(any(rnd, NAMES))}:${depth > 1 || rnd() < 0.7 ? any(rnd, VALUES) : object(rnd, depth + 1)}`).join(any(rnd, [",", ",\n  ", " , "]))}}`
const hook = (rnd) => rnd() < 0.1 ? any(rnd, VALUES) : `{"type":"command","command":${rnd() < 0.05 ? any(rnd, VALUES) : JSON.stringify(any(rnd, COMMANDS))}}`
const group = (rnd) => rnd() < 0.15 ? any(rnd, VALUES) : `{${rnd() < 0.4 ? '"matcher":"x",' : ""}"hooks":${rnd() < 0.1 ? any(rnd, VALUES) : `[${Array.from({ length: Math.floor(rnd() * 3) }, () => hook(rnd)).join(",")}]`}${rnd() < 0.2 ? ',"k":1' : ""}}`
const hooks = (rnd) => rnd() < 0.08 ? any(rnd, VALUES) : `{${["Stop", "SessionStart", "PostToolUse", "PostToolUseFailure", "PreToolUse", "2"].filter(() => rnd() < 0.35).map((e) => `"${e}":${rnd() < 0.05 ? any(rnd, VALUES) : `[${Array.from({ length: Math.floor(rnd() * 3) }, () => group(rnd)).join(",")}]`}`).join(",")}}`
const status = (rnd) => any(rnd, ['{"type":"command","command":"mine"}', '{"command":"node \\"$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs\\" statusline"}', "null", '""', "0", "{}", '"x"'])
function file(rnd) {
	if (rnd() < 0.04) return any(rnd, ["", "{", "[1,]", "﻿{}", "{}//", "nul", "'a'", "{\"a\":01}"])
	if (rnd() < 0.06) return any(rnd, VALUES)
	const parts = []
	const extra = object(rnd, 0).slice(1, -1)
	if (extra) parts.push(extra)
	if (rnd() < 0.7) parts.push(`"hooks":${hooks(rnd)}`)
	if (rnd() < 0.25) parts.push(`"statusLine":${status(rnd)}`)
	if (rnd() < 0.5) parts.reverse()
	return `{${parts.join(",")}}${any(rnd, ["", "\n", "\n\n"])}`
}
function mixed(rnd) {
	const more = {}
	if (rnd() < 0.5) more.usage = { statusLine: rnd() < 0.7 }
	if (rnd() < 0.3) more.relay = rnd() < 0.5 ? { "*": { at: 1000 } } : { app: { at: 1000 } }
	const files = {}
	for (const rel of [".claude/settings.json", "app/.claude/settings.json", "web/.claude/settings.json"]) if (rnd() < 0.8) files[rel] = file(rnd)
	return I("mixed", { config: conf(more), files, steps: [INSTALL(), INSTALL(), CHECK] })
}

// ── the long texts, and the stand-in host ────────────────────────────────────────────────────────────────────────────
const generator = (from = join(origin, "install.mjs")) => spawnSync(process.execPath, [join(PKG, "toolbox", "install-texts.mjs"), "--check", "--from", from], { encoding: "utf8" })
const texts = {
	name: "the long texts of the program are install.mjs's own bytes",
	play(bin, k) {
		const faults = [], same = generator()
		if (same.status !== 0) faults.push(`install-texts.mjs --check: exit ${same.status} ${same.stdout}${same.stderr}`)
		// its control: one byte of the notice moved in a copy of install.mjs
		const moved = join(k.T, "install.mjs"), src = readFileSync(join(origin, "install.mjs"), "utf8")
		writeFileSync(moved, src.replace("by hand to see what it does", "by hand to see what It does"))
		if (generator(moved).status !== 1) faults.push("install-texts.mjs --check is green on a copy of install.mjs with a text moved")
		// and what the binary writes is that stub
		removeProject(k)
		mkdirSync(join(k.D, ".comm"), { recursive: true }); mkdirSync(k.H, { recursive: true }); putKit(k.H)
		writeFileSync(join(k.D, ".comm", "config.json"), JSON.stringify({ leader: "leader", agents: { leader: "." } }))
		spawnSync(bin, ["install"], { cwd: k.D, env: { HOME: k.H, PATH: `${join(k.H, "nbin")}:/usr/bin:/bin`, TOOLBOX_BIN: join(k.H, "kit", "bin") }, timeout: 20_000 })
		const wrote = (() => { try { return readFileSync(join(k.D, ".claude", "comm-hook.mjs"), "utf8") } catch { return "" } })()
		if (wrote !== textsOf(src)["src/host/claude/texts/stub.txt"]) faults.push("the stub the program writes is not install.mjs's STUB")
		return faults
	},
	control: '"$REAL" "$@"; s=$?; echo x >> .claude/comm-hook.mjs; exit $s',
}
const removeProject = (k) => { rmSync(k.D, { recursive: true, force: true }); rmSync(k.H, { recursive: true, force: true }) }

// ── which kit (B1, B2, S1): what the program refuses and Node does not, each on a throwaway project ──
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex")
/** A project of a leader and one agent, and a kit. */
function fresh(k) {
	removeProject(k)
	mkdirSync(join(k.D, ".comm"), { recursive: true })
	mkdirSync(join(k.D, "app"))
	mkdirSync(k.H, { recursive: true })
	putKit(k.H)
	writeFileSync(join(k.D, ".comm", "config.json"), JSON.stringify({ leader: "leader", agents: { leader: ".", app: "app" } }))
}
const runIn = (k, program, args, bin = join(k.H, "kit", "bin")) => spawnSync(program, args, { cwd: k.D, env: { HOME: k.H, PATH: `${join(k.H, "nbin")}:/usr/bin:/bin`, TOOLBOX_BIN: bin }, encoding: "utf8", timeout: 30_000 })
const picture = (k) => JSON.stringify([snapshot(k.D), snapshot(k.H)])
/** `args` must be refused with every one of `words`, and project and home stay as they were, byte for byte. */
function refused(k, faults, what, program, args, words, bin) {
	const before = picture(k), r = runIn(k, program, ["install", ...args], bin)
	const label = `${what}, install ${args.join(" ")}`.trim()
	if (r.status !== 1) faults.push(`${label}: exit ${r.status ?? r.signal}, 1 wanted (${clip(`${r.stdout}${r.stderr}`)})`)
	for (const w of words) if (!w.test(r.stderr)) faults.push(`${label}: ${w} is not in ${clip(r.stderr)}`)
	if (picture(k) !== before) faults.push(`${label}: the project or the home was changed`)
}
const accepted = (k, faults, what, program, args) => {
	const r = runIn(k, program, ["install", ...args])
	if (r.status !== 0) faults.push(`${what}, install ${args.join(" ")}: exit ${r.status ?? r.signal} (${clip(`${r.stdout}${r.stderr}`)})`)
}
/** One change of the kit's install.mjs: its find stands there once. */
const MOVES = [
	["one word of the stub", "// GENERATED by Claude Toolbox's install.mjs — do not edit.", "// GENERATED by Claude Toolbox's install.mjs — never edit."],
	["our Stop command", 'if (verb !== "session-start") return `if command -v node >/dev/null 2>&1; then ${run}; fi`', 'if (verb !== "session-start") return `if command -v node >/dev/null 2>&1; then ${run}; fi # moved`'],
	["a 16th bus file", '"reopen.mjs", "watch.mjs"]', '"reopen.mjs", "watch.mjs", "extra.mjs"]'],
]
function move(k, [, find, replace]) {
	const p = join(k.H, "kit", "install.mjs"), src = readFileSync(p, "utf8")
	if (src.split(find).length !== 2) throw new Error(`the judge's find is not once in install.mjs: ${find}`)
	writeFileSync(p, src.replace(find, () => replace))
	writeFileSync(join(k.H, "kit", "bin", "extra.mjs"), "// a 16th\n")
}
const otherSource = {
	name: "a kit whose install.mjs is not the program's is refused before anything; a shim says which it stands for",
	play(bin, k) {
		const faults = [], words = [/built from another install\.mjs/, /toolbox\/install-texts\.mjs' && node '[^']*toolbox\/build\.mjs'/, /Nothing was written/]
		// the control of the rule: the untouched kit
		fresh(k); accepted(k, faults, "the untouched kit", bin, []); accepted(k, faults, "the untouched kit", bin, ["--check"])
		for (const m of MOVES) {
			fresh(k); move(k, m)
			refused(k, faults, `${m[0]}, a first install`, bin, [], words)
			refused(k, faults, `${m[0]}, no install yet`, bin, ["--check"], words)
			fresh(k); accepted(k, faults, `before ${m[0]}`, bin, []); move(k, m)
			for (const args of [["--check"], [], ["--release", "t.9"]]) refused(k, faults, `${m[0]}, installed`, bin, args, words)
		}
		const shim = (stands) => (k) => writeFileSync(join(k.H, "kit", "install.mjs"), `#!/usr/bin/env node\n// toolbox-stands-for: ${stands}\n// a shim\n`)
		fresh(k); accepted(k, faults, "before the shim", bin, [])
		shim(sha(join(origin, "install.mjs")))(k)
		accepted(k, faults, "a shim with the right line", bin, ["--check"]); accepted(k, faults, "a shim with the right line", bin, [])
		shim("0".repeat(64))(k)
		refused(k, faults, "a shim with a wrong line", bin, ["--check"], words)
		refused(k, faults, "a shim with a wrong line", bin, [], words)
		return faults
	},
	control: '"$REAL" "$@"; exit 0',
}
const noKit = {
	name: "a folder that is no kit is refused before the project is touched, by its name and what it lacks",
	play(bin, k) {
		const faults = []
		for (const [what, make, folder, lacks] of [
			["a folder that is not there", () => "/nowhere/bin", /no kit at \/nowhere \(/, "install.mjs and bin/comm.mjs"],
			["the parent of a kit", () => join(k.H, "kit"), /no kit at [^ ]*\/home \(/, "install.mjs and bin/comm.mjs"],
			["an installed project's own .comm/bin", () => join(k.D, ".comm", "bin"), /no kit at [^ ]*\/p\/\.comm \(/, "install.mjs"],
			["a kit without bin/comm.mjs", () => { rmSync(join(k.H, "kit", "bin", "comm.mjs")); return join(k.H, "kit", "bin") }, /no kit at [^ ]*\/home\/kit \(/, "bin/comm.mjs"],
		]) {
			fresh(k); accepted(k, faults, `before ${what}`, bin, [])
			// what was lost: a program in front of the hook, removed before the run failed
			writeFileSync(join(k.D, ".comm", "bin", "comm-hook"), "#!/bin/sh\n", { mode: 0o755 })
			const at = make()
			const words = [folder, new RegExp(`Missing there as a plain file: ${lacks.replace(/\./g, "\\.")}\\.`), /the folder above TOOLBOX_BIN=/]
			for (const args of [[], ["--check"]]) refused(k, faults, what, bin, args, words, at)
		}
		return faults
	},
	control: '"$REAL" "$@"; s=$?; rm -f .comm/bin/comm-hook; exit $s',
}
const crossed = {
	name: "a kit named through a link: one installs, the other checks, both ways",
	play(bin, k) {
		const faults = []
		const node = (...a) => runIn(k, process.execPath, [join(k.H, "klink", "install.mjs"), ...a], join(k.H, "klink", "bin"))
		const program = (...a) => runIn(k, bin, ["install", ...a], join(k.H, "klink", "bin"))
		for (const [first, then, said] of [[program, node, "the program installs, Node checks"], [node, program, "Node installs, the program checks"]]) {
			fresh(k); symlinkSync("kit", join(k.H, "klink"))
			const a = first(), b = then("--check")
			if (a.status !== 0) faults.push(`${said}: install exit ${a.status} ${clip(a.stderr)}`)
			if (b.status !== 0) faults.push(`${said}: --check exit ${b.status} ${clip(b.stderr)}`)
		}
		return faults
	},
	control: '"$REAL" "$@"; s=$?; if [ -f .comm/README.md ]; then sed -i "s#/home/kit/#/home/klink/#g" .comm/README.md; fi; exit $s',
}

const STANDIN_CONFIG = conf({ program: { web: "codex" } })
/** A person's settings with hooks of their own, and the same as install writes a file. */
const THEIRS = { mine: 1, hooks: { Stop: [{ hooks: [MINE] }], PreToolUse: [{ matcher: "Edit", hooks: [MINE] }] } }
const asWritten = (v) => `${JSON.stringify(v, null, 2)}\n`
const standin = [
	I("an agent of another program gets that host's files and none of the first's", {
		config: STANDIN_CONFIG, files: { "web/.gizmo/hooks.json": { mine: [1], onStop: "x" }, "web/.prettierrc": "{}" },
		steps: [INSTALL(), CHECK, SH('cd web && ls -A . .gizmo && cat .gizmo/hooks.json .gizmo/guide.md .gizmo/run .prettierignore; test ! -e .claude && echo no-claude')],
	}),
	I("two hosts in one folder: each its own files, no agent armed twice", {
		config: { leader: "leader", agents: { leader: ".", app: "app", web: "app" }, program: { web: "codex" } },
		steps: [INSTALL(), CHECK, SH('cd app && ls -A . .gizmo .claude && cat .gizmo/guide.md && grep -c comm-hook.mjs .claude/settings.json')],
	}),
	I("a relay at arms no agent of the other program on every tool", {
		config: conf({ program: { app: "codex", web: "codex" }, relay: { "*": { at: 1000 } } }),
		steps: [INSTALL(), SH("grep matcher .claude/settings.json; cat app/.gizmo/hooks.json web/.gizmo/hooks.json")],
	}),
	// S2: an agent moved to another program leaves the first one unarmed, both ways; a person's own stays byte for byte
	I("an agent moved to another program is taken out of the first one's files, and back", {
		exits: [0, 1, 0, 0, 0, 1, 0, 0, 0],
		config: conf({ usage: { statusLine: true } }),
		files: { "web/.claude/settings.json": THEIRS, "web/.gizmo/hooks.json": { mine: [1] }, "first.json": asWritten(THEIRS), "second.json": asWritten({ mine: [1] }) },
		steps: [INSTALL(), write(".comm/config.json", conf({ usage: { statusLine: true }, program: { web: "codex" } })), CHECK, INSTALL(),
			SH("cmp web/.claude/settings.json first.json && echo first-as-before; test ! -e web/.claude/skills/claude-comm && echo no-first-skill; ls web/.gizmo"), CHECK,
			write(".comm/config.json", conf({ usage: { statusLine: true } })), CHECK, INSTALL(),
			SH("cmp web/.gizmo/hooks.json second.json && echo second-as-before; test ! -e web/.gizmo/guide.md && echo no-second-guide; grep -c comm-hook.mjs web/.claude/settings.json"), CHECK],
	}),
	I("a moved agent whose old files are reached through a link: left as they are, and said", {
		exits: [0, 0, 1],
		config: STANDIN_CONFIG, files: { "web/.claude/settings.json": link("../../app/.claude/settings.json") },
		steps: [INSTALL(), SH("grep -c comm-hook.mjs app/.claude/settings.json; test -L web/.claude/settings.json && echo link-left"), CHECK],
	}),
	I("an agent moved keeps a note, a hook in our group and a personal status line", {
		steps: [INSTALL(), edit("web/.claude/settings.json", (raw) => {
			const settings = JSON.parse(raw)
			settings.hooks.Stop[0].hooks.push(MINE)
			settings.statusLine = STATUS
			return asWritten(settings)
		}), write("web/.claude/skills/claude-comm/note", "keep me\n"), write(".comm/config.json", STANDIN_CONFIG), INSTALL(),
		SH('cd web/.claude && test ! -e skills/claude-comm/SKILL.md && cat skills/claude-comm/note settings.json')],
		exits: [0, 0, 0],
		says: [[/installed at/], [/taken out of web\/\.claude\/settings\.json, web\/\.claude\/skills\/claude-comm\/SKILL\.md/],
			[/^keep me\n/, /"Stop"[\s\S]*"command": "echo mine"/, /"statusLine"[\s\S]*"command": "my-status"/, /^(?![\s\S]*comm-hook\.mjs)/]],
	}),
	I("an agent moved whose old settings cannot be read is counted as skipped", {
		config: STANDIN_CONFIG, files: { "web/.claude/settings.json": "{broken comm-hook.mjs" },
		steps: [INSTALL(), SH("cat web/.claude/settings.json")],
		exits: [1, 0], errors: [/web:[\s\S]*1 agent\(s\) SKIPPED[\s\S]*web\/\.claude\/settings\.json/, /^$/], says: [[], [/^\{broken comm-hook\.mjs$/]],
	}),
]
standin[0].says = [[/installed at/], [/in sync/], [/\.gizmo:[\s\S]*guide\.md[\s\S]*"mine"[\s\S]*"onStop": "gizmo-run"[\s\S]*gizmo guide for web; leader leader[\s\S]*gizmo hook[\s\S]*\.gizmo\/run[\s\S]*no-claude/]]
standin[1].says = [[/installed at/], [/in sync/], [/\.claude:[\s\S]*\.gizmo:[\s\S]*gizmo guide for web; leader leader\n4\n/]]
standin[2].says = [[/installed at/], [/"matcher": "\*"[\s\S]*\{\n  "onStop": "gizmo-run"\n\}\n\{\n  "onStop": "gizmo-run"\n\}/]]
standin[3].says = [[/installed at/],
	[/claude-comm-drift: \[[^\]]*"web\/\.claude\/settings\.json"/, /claude-comm-drift: \[[^\]]*"web\/\.claude\/skills\/claude-comm\/SKILL\.md"/],
	[/taken out of web\/\.claude\/settings\.json, web\/\.claude\/skills\/claude-comm\/SKILL\.md:/], [/^first-as-before\nno-first-skill\nguide\.md\nhooks\.json\nrun/], [/in sync/],
	[/claude-comm-drift: \[[^\]]*"web\/\.gizmo\/hooks\.json"/, /claude-comm-drift: \[[^\]]*"web\/\.gizmo\/guide\.md"/],
	[/taken out of web\/\.gizmo\/hooks\.json, web\/\.gizmo\/guide\.md:/], [/^second-as-before\nno-second-guide\n5\n/], [/in sync/]]
standin[4].says = [[/installed at/], [/^4\nlink-left/], [/claude-comm-drift: \["web\/\.claude\/settings\.json"\]/]]

export const tool = {
	word: "install", script: "../install.mjs", bare: true, scenarios, mixed, standin,
	nodeLine: (args) => [...NODE, ...args],
	// putKit copies the oracle here. The shell may reach the same file through a link.
	nodeEntry: ({ H }) => join(H, "kit", "install.mjs"),
	sources: [], copies: (D) => [{ file: "install.mjs", path: join(dirname(D), "home", "kit", "install.mjs"), text: readFileSync(join(origin, "install.mjs"), "utf8") }],
	covered: "install.mjs", coverControl: "the code to install changes while it runs", world: part === 1 ? "--check before any install" : undefined,
	smooth: (t) => t.replace(/\.tmp-[0-9a-f]{8}\b/g, ".tmp-<R>"),
	// in the first part alone: parts run side by side
	checks: part === 1 ? [texts, otherSource, noKit, crossed] : [],
	controls: [
		{ name: "says another word", scenario: "a first install, then a second: nothing is rewritten", body: 'out=$("$REAL" "$@"); s=$?; printf "%s\\n" "$out" | sed "s/installed at/installed in/"; exit $s', red: /stdout/ },
		{ name: "leaves the README out", scenario: "a first install, then a second: nothing is rewritten", body: '"$REAL" "$@"; s=$?; rm -f .comm/README.md; exit $s', red: /\.comm\/README\.md/ },
		{ name: "drops a person's key", scenario: "a person's keys, their order, digits, a key twice, __proto__, numbers", body: '"$REAL" "$@"; s=$?; sed -i "/\\"zeta\\"/d" app/.claude/settings.json; exit $s', red: /settings\.json/ },
		{ name: "is green on drift", scenario: "--check before any install", body: '"$REAL" "$@"; exit 0', red: /exit/ },
		{ name: "writes beside the project", scenario: "--check before any install", body: '"$REAL" "$@"; s=$?; echo x > ../beside; exit $s', red: /^file ~\/beside:/ },
		{ name: "writes in the person's home", scenario: "a person's status line at user level", body: '"$REAL" "$@"; s=$?; echo x >> "$HOME/.claude/settings.json"; exit $s', red: /^file ~\/home\/\.claude\/settings\.json/ },
		{ name: "writes in the kit", scenario: "a first install, then a second: nothing is rewritten", body: '"$REAL" "$@"; s=$?; echo "//" >> "$HOME/kit/bin/comm.mjs"; exit $s', red: /^file ~\/home\/kit\/bin\/comm\.mjs/ },
	],
}
