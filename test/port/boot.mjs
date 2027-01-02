/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox boot` against bin/boot.mjs. NEVER a real tree, field or gate:
 * `--root` and `--field` are always throwaway folders, every program boot starts in them is a stand-in that says what the
 * scenario answers and writes down how it was called, `test/attack.mjs` is one of these stand-ins, and both tools are run
 * from a throwaway copy of bin/ (so a run with no `--root` boots that copy). The real test/boot-red.mjs is never copied.
 * No window is ever reached: kitten, kitty and their like are stand-ins first on the PATH.
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, chmodSync, symlinkSync, utimesSync, existsSync, copyFileSync, appendFileSync, linkSync, truncateSync, renameSync } from "node:fs"
import { join, dirname } from "node:path"
import { execFileSync } from "node:child_process"
import { tmpdir } from "node:os"
import { S, PKG, PAST } from "./core.mjs"
import { held as oracleHeld } from "./oracle.mjs"
import { installed } from "./hook.mjs"

/** The last guard behind the stand-ins: no scenario may reach a real window. A call of one is written down and fails. */
const GUARDED = ["kitten", "kitty", "notify-send", "systemd-run", "systemctl"]
const NODE_DIR = dirname(process.execPath)

// ── the tool under test, run from a throwaway copy ───────────────────────────────────────────────────────────────────
let made = null
function selfCopy() {
	if (made) return made
	const top = mkdtempSync(join(tmpdir(), "boot-self-")), self = join(top, "self")
	mkdirSync(join(self, "bin"), { recursive: true })
	for (const f of readdirSync(oracleHeld().bin)) if (f.endsWith(".mjs")) copyFileSync(join(oracleHeld().bin, f), join(self, "bin", f))
	process.on("exit", () => rmSync(top, { recursive: true, force: true }))
	return (made = self)
}

// ── the stand-in every program boot starts is ────────────────────────────────────────────────────────────────────────
const STANDIN = `#!/usr/bin/env node
import { readFileSync, appendFileSync, mkdirSync } from "node:fs"
import { join, basename } from "node:path"
const D = process.env.BOOT_D, tool = basename(process.argv[1], ".mjs"), args = process.argv.slice(2)
const where = [...args, process.cwd()].map((a) => a.startsWith(D + "/field/") ? a.slice(D.length + 7).split("/.comm")[0] : "").find(Boolean) || "root"
mkdirSync(join(D, ".calls"), { recursive: true })
appendFileSync(join(D, ".calls", tool + "-" + where.replaceAll("/", "+")), args.join(" ") + " @ " + process.cwd() + "\\n")
let all = {}
try { all = JSON.parse(readFileSync(join(D, ".standin.json"), "utf8")) } catch {}
const s = (all[tool] || []).find((x) => !x.when || (args.join(" ") + " @" + where).includes(x.when)) || {}
const out = (t) => t === undefined ? "" : typeof t === "string" ? t : JSON.stringify(t)
if (s.silent) {
	const parent = readFileSync("/proc/" + process.ppid + "/cmdline", "utf8").split("\\0").filter(Boolean)
	process.stdout.write(out(s.out) + "\\nGATE-WATCHDOG " + parent.at(-1) + " silent 301 s\\n")
	process.exit(124)
}
if (s.sleep) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s.sleep)
process.stdout.write(out(s.out))
process.stderr.write(out(s.err))
if (s.sig) process.kill(process.pid, s.sig)
process.exitCode = s.code || 0
`
const GIT = `#!/bin/sh
d=$BOOT_D; mkdir -p "$d/.calls"
case "$PWD" in "$d"/field/*) k=field;; *) k=root;; esac
printf '%s @ %s\\n' "$*" "$PWD" >> "$d/.calls/git-$k"
if [ -f "$d/.git-fail" ]; then for a in "$@"; do grep -qxF -- "$a" "$d/.git-fail" && exit 3; done; fi
exec /usr/bin/git "$@"
`
const ATTACK = (gateDocs) => `// gate-docs:${gateDocs}\n${STANDIN.slice(STANDIN.indexOf("\n") + 1)}`

const GREEN = { out: "  ✓ A1 one\n  ✓ A2 two\n\n✓ all adversarial checks passed\n" }
const NEXT = "# STATUS — 2026-05-28\n\n## ▶ NEXT\n\nDo **the** thing first.\nThen the other.\n\nMore after.\n\n## OPEN\n\n1. **First `item`** and why\n2. **Second** here\n"
const CHANGELOG = "# changes\n\n## 1.2 — bus print `0123456789ab` — 2026-05-20\n\nwords\n"
const AT = "2026-05-28T10:00:00.000Z"
const CFG = { leader: "leader", agents: { leader: ".", app: "app", web: "web" } }

/** The root that boots green as far as a throwaway tree can. */
const BASE = {
	"STATUS.md": NEXT, "CLAUDE.md": "<!-- boot-tier0: CLAUDE.md STATUS.md -->\n", "README.md": "read\n", "FINDINGS.md": "found\n", "HISTORY.md": "then\n",
	"DESIGN-autonomy.md": "design\n", "CHANGELOG.md": CHANGELOG, "bin/comm.mjs": STANDIN, "bin/claim.mjs": STANDIN, "bin/leak-check.mjs": STANDIN,
	"install.mjs": STANDIN, "test/attack.mjs": ATTACK(" FINDINGS.md"),
}
/** A field project: `.comm/` with the bus this root ships. */
const project = (name, more = {}) => ({
	[`field/${name}/.comm/config.json`]: more.config ?? CFG,
	[`field/${name}/.comm/bin/comm.mjs`]: more.bus ?? STANDIN,
})
const WHO = { agents: { leader: { pids: [1], pending: 0 }, app: { pids: [2], pending: 0 }, web: { pids: [], pending: 0 } } }
const STANDINS = {
	comm: [{ when: "whoami", code: 1 }, { when: "who --json", out: WHO }],
	claim: [{ out: { claims: [] } }],
	attack: [GREEN],
}

// ── setting the tree up ──────────────────────────────────────────────────────────────────────────────────────────────
const git = (D, ...args) => execFileSync("/usr/bin/git", ["-C", D, "-c", "user.name=judge", "-c", "user.email=judge@users.noreply.github.com", "-c", "init.defaultBranch=main", "-c", "core.hooksPath=/dev/null", ...args],
	{ env: { PATH: "/usr/bin:/bin", HOME: D, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_AUTHOR_DATE: "2026-05-28T10:00:00Z", GIT_COMMITTER_DATE: "2026-05-28T10:00:00Z" }, stdio: "ignore" })
function repo(H, D, { remote = true } = {}) {
	writeFileSync(join(D, ".gitignore"), ".run/\n.calls/\n.standin.json\n.git-fail\nfield/\n.boot-state.json\n.boot-prove-red.json\nlocks/\n")
	// the git folder outside D: its index and objects hold times and inodes, which no two runs share
	git(D, "init", "-q", `--separate-git-dir=${join(H, "gitdir")}`)
	git(D, "add", "-A")
	git(D, "commit", "-qm", "the tree as it stands here, with a subject long enough to be cut")
	if (!remote) return
	const bare = join(H, "remote.git")
	git(D, "init", "-q", "--bare", bare)
	git(D, "remote", "add", "origin", bare)
	git(D, "push", "-qu", "origin", "main")
}

/** One boot of a throwaway tree. `files` over BASE (`null` takes one out), `say` over the stand-ins' answers. */
function boot(name, { files = {}, say = {}, git: gitState = {}, fail, args = ["--fast"], steps, home, env, config, sessions, field = project("one"), base = BASE, shows, liveTimes, requires } = {}) {
	const all = { ...base, ...field, ".standin.json": { ...STANDINS, ...say }, ...files }
	for (const [k, v] of Object.entries(all)) if (v === null) delete all[k]
	return S(name, {
		files: all, config, sessions, shows, liveTimes, requires,
		env: { PATH: `$H/path:${NODE_DIR}:/usr/bin:/bin`, BOOT_D: "$D", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", ...env },
		get port() { return { env: { TOOLBOX_BIN: join(selfCopy(), "bin") } } },
		home: (H, D) => {
			put(join(H, "path", "git"), GIT, 0o755)
			for (const n of GUARDED) put(join(H, "path", n), `#!/bin/sh\necho "${n} $*" >> "$BOOT_D/.guard"\nexit 1\n`, 0o755)
			mkdirSync(join(D, "field"), { recursive: true })
			if (gitState !== null) repo(H, D, gitState)
			if (fail) writeFileSync(join(D, ".git-fail"), `${fail.join("\n")}\n`)
			home?.(H, D)
		},
		steps: steps ?? [run(...args)],
	})
}
const put = (p, text, mode) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof text === "string" ? text : JSON.stringify(text)); if (mode) chmodSync(p, mode) }
/** boot of the throwaway root and field, run by a person (never under the session above the judge). */
const run = (...args) => ({ args: ["--root", "$D", "--field", "$D/field", ...args], person: true })
const under = (args, more = {}) => ({ args: ["--root", "$D", "--field", "$D/field", ...args], person: true, under: 1, ...more })
const bare = (...args) => ({ args, person: true })
const write = (rel, v) => ({ do: (D) => put(join(D, rel), v) })
/** A record that names the scenario's first stand-in session: its pid, its start tick, this boot. */
const naming = (rel, of) => ({ do: (D, c) => put(join(D, rel), of({ pid: c.pids[0], start: Number(c.ticks[0]), boot: c.boot })) })
const age = (rel, days) => ({ do: (D) => { const t = Math.floor(Date.now() / 3_600_000) * 3600 - days * 86_400; utimesSync(join(D, rel), t, t) } })

// a file's time, the same on both sides of a pair: each side writes its own copy, a second apart
const hourAgo = (...rels) => ({ do: (D) => { const t = Math.floor(Date.now() / 3_600_000) * 3600 - 3600; for (const rel of rels) utimesSync(join(D, rel), t, t) } })

// ── the scenarios ────────────────────────────────────────────────────────────────────────────────────────────────────
const line = (...a) => [...a].join("")
const STATE = (more) => ({ ".boot-state.json": { print: "000000000000", at: AT, head: "abc1234", pass: 2, arms: ["A1", "A2"], ...more } })
const CLOSED = { lastClose: { at: "2026-05-28T11:00:00.000Z", head: "abc1234" } }
const PROVE = (more) => ({ ".boot-prove-red.json": { at: "2026-05-28T10:00:00.000Z", secs: 700, verdict: "green", release: "1.2", detector: "000000000000", dirty: false, ...more } })
const said = (out, code = 0, err) => ({ out, code, err })

// 1. the command line, the help, the modes
const LINES = [
	boot("cli: --help", { steps: [bare("--help"), bare("--fast", "--help", "--nope")], shows: [/node \.comm\/bin\/boot\.mjs --fast/] }),
	boot("cli: an unknown flag, a lookalike, a bare word", { steps: [bare("--fats"), bare("–fast"), bare("—root", "x"), bare("−x"), bare("status"), bare("--fast", "x", "y")], shows: [/nothing was done/, /an en dash/, /an em dash/, /U\+2212/] }),
	boot("cli: a flag of another mode, a value that is a flag or missing", { steps: [bare("--ack", "x=y"), bare("--amended", "x=y"), bare("--only", "x"), bare("--root"), bare("--root", "--fast"), bare("--field", "-x"), bare("--close", "--ack")], shows: [/belongs to another mode/, /needs a value/] }),
	boot("cli: --stamps beside --close or --prove-red", { steps: [run("--stamps", "--close"), run("--stamps", "--prove-red")] }),
	boot("cli: --prove-red where test/boot-red.mjs is not", { steps: [run("--prove-red"), run("--prove-red", "--only", "x")] }),
	boot("cli: --json", { args: ["--fast", "--json"], shows: [/"worst"/, /"label": "gate"/] }),
	boot("cli: the report, fast, with a remote", { files: STATE(CLOSED), shows: [/▶ NEXT, from the last close/, /open \(STATUS\.md's claim/, /1\. First item/] }),
	boot("cli: a STATUS with no OPEN and no NEXT", { files: { "STATUS.md": "# STATUS 2026-01-02\n\nnothing\n" } }),
	boot("cli: a STATUS whose list is on the next line", { files: { "STATUS.md": "# STATUS\n## OPEN\n1.\n\n**Spread** out\n12. **x**\n## ▶ NEXT\nsolo" } }),
]

// 2. session and registry
const SESSION = [
	boot("session: nobody, no session above", { shows: [/not on any roster here - off the bus/, /nothing to register/] }),
	boot("session: by directory", { say: { comm: [{ when: "whoami", out: "app\n" }, { when: "who", out: WHO }] }, steps: [under(["--fast"])], shows: [/"app" by directory/] }),
	boot("session: declared and honoured", { say: { comm: [{ when: "whoami", out: "app\n" }] }, steps: [under(["--fast"], { env: { CLAUDE_COMM_AGENT: " app " } })], shows: [/declared "app" - honoured/] }),
	boot("session: declared, the bus says another", { say: { comm: [{ when: "whoami", out: "web\n" }] }, steps: [under(["--fast"], { env: { CLAUDE_COMM_AGENT: "app" } })], shows: [/but the bus resolved "web"/] }),
	boot("session: declared none", { steps: [under(["--fast"], { env: { CLAUDE_COMM_AGENT: "none" } })], shows: [/deliberately OFF/] }),
	boot("session: declared and refused, in a window", { steps: [under(["--fast"], { env: { CLAUDE_COMM_AGENT: "ghost", KITTY_LISTEN_ON: "unix:/tmp/kitty-417" } })], shows: [/REFUSED by the bus/, /kitty win 417/] }),
	boot("session: the author's tree is not on its bus", { config: null, shows: [/SHIPS THE BUS AND IS NOT ON IT/] }),
	boot("registry: a hook writes it and reads it back", { steps: [under(["--fast", "--hook"], { stdin: { source: "clear", transcript_path: "$D/R.md" } }), under(["--fast", "--hook"], { stdin: { source: "clear", transcript_path: "$D/R.md" } })], shows: [/written and re-read/, /started: clear/] }),
	boot("registry: a hook whose transcript is not there yet", { steps: [under(["--fast", "--hook"], { stdin: { transcript_path: "$D/none.jsonl" } })], shows: [/written and re-read/] }),
	boot("registry: a hook with no transcript is not recorded", { steps: [under(["--fast", "--hook"], { stdin: { source: "startup" } })], shows: [/NOT RECORDED/] }),
	boot("registry: a hook with no session above it", { steps: [run("--fast", "--hook")], shows: [/NOT RECORDED/] }),
	boot("registry: the hook of a sub-agent says nothing", { steps: [under(["--fast", "--hook"], { stdin: { agent_id: "a1", source: "x" } }), { do: () => {} }] }),
	boot("registry: a hook with a broken payload", { steps: [under(["--fast", "--hook"], { stdin: "{not" }), under(["--fast", "--hook"], { stdin: "5" })] }),
	boot("registry: a hook outside its tree with no throwaway runtime", { env: { CLAUDE_COMM_RUNTIME: null }, steps: [under(["--fast", "--hook"], { stdin: {} })], shows: [/Set CLAUDE_COMM_RUNTIME/] }),
	boot("registry: a session with no entry", { steps: [under(["--fast"])], shows: [/is not in the session registry/] }),
	boot("registry: an entry whose transcript is gone", { steps: [under(["--fast", "--hook"], { stdin: { transcript_path: "$D/t.jsonl" } }), under(["--fast"])] }),
]

// 3. claims, bus, mail
const claim = (resource, state, note) => ({ resource, state, note, rec: { at: AT } })
const held = { ".comm/claims/x.json": {} }
const CLAIMS = [
	boot("claims: held only", { files: held, say: { claim: [{ out: { claims: [claim("port-1", "held"), claim(null, "held")] } }] }, shows: [/2 held: port-1, /] }),
	boot("claims: one gone, one held", { files: held, say: { claim: [{ out: { claims: [claim("gpu", "gone", "its agent is gone"), claim("port", "other"), claim("x", "held")] } }] }, shows: [/CLAIM gpu: its agent is gone - ⚠ CLAIM port: other/] }),
	boot("claims: claim.mjs says nothing", { files: held, say: { claim: [said("nonsense", 1)] }, shows: [/could not be asked/] }),
	boot("claims: none in the answer", { files: held, say: { claim: [{ out: "{}" }] } }),
	boot("claims: the folder cannot be read", { files: held, home: (H, D) => chmodSync(join(D, ".comm", "claims"), 0), git: null, shows: [/a claim may be there/] }),
]
const rootBus = { ".comm/bin/comm.mjs": STANDIN }
const drift = (list) => `words\nclaude-comm-drift: ${JSON.stringify(list)}\n`
const nested = (list) => `claude-comm-nested: ${JSON.stringify(list)}\n`
const AWAY = [{ folder: "sub", kind: "alias", speaksFor: "app" }, { folder: "b", kind: "broken" }, { folder: "c", kind: "other", bus: true }, { folder: "d", kind: "other" }, { folder: "e", kind: "alias" }, { kind: "x" }, null]
const BUS = [
	boot("bus: its own, current", { files: rootBus, shows: [/match its own code - no program/] }),
	boot("bus: its own, with the program", { files: { ...rootBus, ".comm/bin/comm-hook": "x" }, shows: [/match its own code/] }),
	boot("bus: its own, behind", { files: rootBus, say: { install: [said(drift(["a.mjs", 5, ".claude/x.json"]), 1)] }, shows: [/BEHIND its own code: a\.mjs, \.claude\/x\.json/] }),
	boot("bus: its own, behind by many", { files: rootBus, say: { install: [said(drift(Array.from({ length: 12 }, (_, i) => `bin/file-${i}.mjs`)) + nested(AWAY), 1)] }, shows: [/; and nested: sub speaks for app/] }),
	boot("bus: its own, refused", { files: rootBus, say: { install: [said("", 7)] }, shows: [/refused \(exit 7\)/] }),
	boot("bus: its own, only folders that are not agents", { files: rootBus, say: { install: [said(nested(AWAY), 1)] }, shows: [/not its agent: nested: sub speaks for app, b has a \.claude linked to nothing, c meets another bus, d meets no bus, e speaks for no agent/] }),
	boot("bus: its own, the check does not answer", { files: rootBus, say: { install: [{ sleep: 7000 }] }, shows: [/did not answer in 5 s/] }),
]
const M = (more = {}) => ({ from: "app", kind: "nudge", ts: AT, refPath: "app/R.md", ref: "R.md", to_state: "idle", ...more })
const MAIL = [
	boot("mail: none", { files: { ".comm/inbox/leader/x.txt": "" } }),
	boot("mail: the leader's own, three", { files: { ".comm/inbox/leader/1.json": M({ from: "a\nb\u2028c", refPath: "" }), ".comm/inbox/leader/2.json": M({ from: 5, ts: "x".repeat(40) }), ".comm/inbox/leader/3.json": M() }, shows: [/3 for leader, UNREAD: a b c \[nudge\] .* ref: R\.md; \? \[nudge\]/] }),
	boot("mail: for others, running, untold, told, on no roster", { files: { ".comm/inbox/app/1.json": M(), ".comm/inbox/web/1.json": M(), ".comm/inbox/web/2.json": M({ to_state: "not-running" }), ".comm/inbox/ghost/1.json": M(), ".comm/inbox/leader/1.json": M() }, shows: [/ghost \(1\) is on NO roster/, /web \(2\) NOT RUNNING/, /app \(1\) waits for a running agent/, /stranded-untold|NOT RUNNING/] }),
	boot("mail: for one who was told", { files: { ".comm/inbox/web/2.json": M({ to_state: "not-running" }) }, shows: [/◦ web \(1\) waits for a relaunch/] }),
	boot("mail: the bus cannot say who runs", { files: { ".comm/inbox/web/1.json": M(), ".comm/inbox/app/1.json": M() }, say: { comm: [{ when: "whoami", code: 1 }, { when: "who", out: "nope" }] }, shows: [/could not say who is running/] }),
	boot("mail: unreadable", { files: { ".comm/inbox/web/1.json": "{", ".comm/inbox/web/2.json": "null", ".comm/inbox/app/d.json": { dir: true }, ".comm/inbox/app/file": "x", ".comm/inbox/x": "not a folder" }, shows: [/could not be read - mail for this tree may be there/] }),
	boot("mail: the inbox itself cannot be read", { files: { ".comm/inbox/app/1.json": M() }, home: (H, D) => chmodSync(join(D, ".comm", "inbox"), 0), git: null, shows: [/inbox could not be read/] }),
	boot("mail: a leader that is no name", { config: { leader: 5, agents: CFG.agents }, files: { ".comm/inbox/leader/1.json": M() } }),
	boot("mail: a config that does not parse", { config: "{", files: { ".comm/inbox/leader/1.json": M() } }),
]

// 4. the watch
// a watch with no source on cannot start, and "stuckMin" without "teams" is refused: the 7 scenarios of the lock showed "cannot start" (01-02)
const watch = (more) => ({ ...CFG, watch: { keepAliveS: 600 }, ...more })
const WATCHCFG = (w, more) => ({ leader: "leader", agents: CFG.agents, watch: w, ...more })
const TASKS = "# comment\n\n2026-01-02 03:04\tdo the thing\tthe source\n2025-01-01 00:00\ta task with a very long description that goes on and on past any width one could want for a row of a boot report, so it is cut at a word somewhere here\tfrom R.md line 12 of the file that says it and goes on\n2099-01-01 00:00\tfuture\ts\n2026-02-30 00:00\tnot a day\ts\nbad row\n2026-01-01 00:00\t\tempty task\n2026-01-01 00:00 2026-01-02 00:00\ta\tb\tc\n"
const WATCH = [
	boot("watch: not wanted", { config: CFG }),
	boot("watch: wanted, none", { config: watch(), shows: [/no watch running - when you have nothing to do/] }),
	boot("watch: stuckMin with no teams is refused", { config: WATCHCFG({ stuckMin: 10 }), shows: [/needs a valid "teams"/] }),
	boot("watch: its rules refuse it", { config: WATCHCFG("x"), shows: [/⚠ its "watch" cannot start/] }),
	boot("watch: many faults", { config: WATCHCFG({ every: -1, tasks: 5, nope: 1 }), shows: [/\(\+\d+ more\)/] }),
	boot("watch: a leader not on the roster", { config: WATCHCFG({}, { leader: "ghost" }), shows: [/'ghost' is not on the roster/] }),
	boot("watch: no usable leader", { config: WATCHCFG({}, { leader: { a: 1 } }), shows: [/no usable agent name \(an object or a list\)/] }),
	boot("watch: no agents", { config: { leader: "leader", watch: {} }, shows: [/has no "agents"/] }),
	boot("watch: a lock that is no lock", { config: watch(), files: { ".comm/watch/leader.json": "{" }, shows: [/EJSON/] }),
	boot("watch: a lock of no shape", { config: watch(), files: { ".comm/watch/leader.json": {} }, shows: [/ESHAPE/] }),
	boot("watch: a lock that is a folder", { config: watch(), files: { ".comm/watch/leader.json": { dir: true } }, shows: [/ENOTREG/] }),
	boot("watch: a lock that leads nowhere", { config: watch(), files: { ".comm/watch": { link: "/nonexistent/x" } }, shows: [/ELINK/] }),
	boot("watch: live", { config: watch(), sessions: [{ in: "." }], steps: [naming(".comm/watch/leader.json", (who) => ({ ...who, at: AT })), run("--fast")] }),
	boot("watch: a dead lock", { config: watch(), files: { ".comm/watch/leader.json": { pid: 999999999, start: 1, boot: "x", at: AT } }, shows: [/no watch running/] }),
	boot("watch: tasks due and rows it cannot read", { config: WATCHCFG({ tasks: "TASKS.tsv" }), files: { "TASKS.tsv": TASKS }, shows: [/row\(s\) are due or cannot be read - first: TASK/] }),
	boot("watch: only a row it cannot read", { config: WATCHCFG({ tasks: "TASKS.tsv" }), files: { "TASKS.tsv": "x\ty\tz\r\n" }, shows: [/TASKS FILE TASKS\.tsv line 1/] }),
	boot("watch: a tasks file that is not there", { config: WATCHCFG({ tasks: "nope/TASKS-with-a-very-long-name-that-goes-past-sixty-characters-for-the-cut.tsv" }), shows: [/could not be read \(ENOENT\)/] }),
	boot("watch: a tasks file that is a folder", { config: WATCHCFG({ tasks: "app" }), shows: [/ENOTREG/] }),
	boot("watch: its config cannot be read", { config: "{", shows: [/whether a watch is wanted here is NOT known/] }),
]

// 5. leak, tree, archive, budget, status
const LEAK = [
	boot("leak: clean", { shows: [/no private word/] }),
	boot("leak: not armed", { say: { "leak-check": [said("", 3, "✗ leak-check NOT ARMED: no list\nmore\n")] }, shows: [/NOT ARMED - no list/] }),
	boot("leak: words found, and files unread", { say: { "leak-check": [{ when: "--all-cached", code: 1, err: "3 private words in 2 files and 4 staged file(s) were NOT read (too big)\n" }, { code: 0 }] }, shows: [/private word\(s\)/, /and 4 tracked file\(s\) were NOT read \(too big\)/] }),
	boot("leak: unread", { say: { "leak-check": [{ when: "--all-cached", code: 5, err: "✗ leak-check UNREAD (x): the file f cannot be read\n" }, { code: 0 }] }, shows: [/the file f cannot be read - fix the file/] }),
	boot("leak: failed", { say: { "leak-check": [{ when: "--all-cached", code: 2, err: "boom\n" }, { code: 0 }] }, shows: [/the scan FAILED \(exit 2\)/] }),
	boot("leak: no hooks", { say: { "leak-check": [{ when: "--hooks-check", code: 1, err: "✗ leak-check: pre-push is not there\n" }, { code: 0 }] }, shows: [/pre-push is not there - nothing stops/] }),
	boot("leak: hooks check with no words", { say: { "leak-check": [{ when: "--hooks-check", code: 4 }, { code: 0 }] }, shows: [/--hooks-check exit 4/] }),
	boot("leak: no script in a repo", { files: { "bin/leak-check.mjs": null }, shows: [/is MISSING/] }),
	boot("leak: no script, no repo", { files: { "bin/leak-check.mjs": null }, git: null, shows: [/not a git repository/] }),
]
const TREE = [
	boot("tree: clean with a remote", { shows: [/ clean - "/] }),
	boot("tree: dirty", { steps: [write("new.txt", "x"), write("README.md", "y"), run("--fast")], shows: [/2 uncommitted/] }),
	boot("tree: no upstream", { git: { remote: false }, shows: [/no upstream/] }),
	boot("tree: unpushed", { home: (H, D) => { git(D, "commit", "-qm", "more", "--allow-empty") }, shows: [/1 unpushed/] }),
	boot("tree: status gives no answer", { fail: ["--porcelain"], shows: [/NOT known/] }),
	boot("tree: no git", { git: null, shows: [/⚠ tree\s+not a git repository/] }),
]
const ARCHIVE = [
	boot("archive: present and tracked", { shows: [/7 core documents present and tracked, 1 declared/] }),
	boot("archive: one missing", { files: { "HISTORY.md": null }, shows: [/HISTORY\.md missing/] }),
	boot("archive: a gate input missing", { files: { "test/attack.mjs": ATTACK(" FINDINGS.md, NOPE.md") }, shows: [/NOPE\.md missing \(a GATE reads it\)/] }),
	boot("archive: untracked", { steps: [write("EXTRA.md", "x"), write("test/extra.mjs", "// x\n"), write("test/attack.mjs", ATTACK(" EXTRA.md")), run("--fast")], shows: [/EXTRA\.md untracked \(a GATE reads it\) - lives in this working tree only: green here/] }),
	boot("archive: only untracked", { steps: [{ do: (D) => git(D, "rm", "-q", "--cached", "HISTORY.md") }, run("--fast")], shows: [/HISTORY\.md untracked - lives in this working tree only(?!: green)/] }),
	boot("archive: a file that cannot be read", { files: { "HISTORY.md": { link: "HISTORY.md" } }, shows: [/unreadable \(ELOOP\)/] }),
	boot("archive: no marker", { files: { "test/attack.mjs": STANDIN }, shows: [/carries no `\/\/ gate-docs:` marker/] }),
	boot("archive: named and not declared", { files: { "test/b.mjs": "const x = join(PKG, \"README.md\")\n/* PKG HISTORY.md */\n// PKG DESIGN-autonomy.md\n  const y = [PKG, 'FINDINGS.md']\n" }, shows: [/names README\.md but does not declare/] }),
	boot("archive: the controls are not the gate", { files: { "test/boot-red.mjs": "PKG README.md\n", "test/context-red.mjs": "PKG HISTORY.md\n" } }),
	boot("archive: git cannot be read", { fail: ["ls-files"], shows: [/tracking NOT checked/] }),
	boot("archive: a test that cannot be read", { files: { "test/a.mjs": { dir: true } }, shows: [/declares reading|present and tracked|marker/] }),
]
const big = (n) => "x".repeat(n)
const BUDGET = [
	boot("budget: within", { files: STATE({ reportBytes: 100 }), shows: [/B of 28000 .* \+ 100 B of injected report/] }),
	boot("budget: near the cap", { files: { "STATUS.md": NEXT + big(24_000) }, shows: [/⚠ budget/] }),
	boot("budget: over", { files: { "STATUS.md": NEXT + big(28_000) }, shows: [/split it or cut it/] }),
	boot("budget: a file not there, one unreadable", { files: { "CLAUDE.md": "<!--boot-tier0: A.md  L.md STATUS.md-->\n", "L.md": { link: "L.md" } }, shows: [/names A\.md, which do not exist - tier 0 names L\.md \(ELOOP\)/] }),
	boot("budget: no marker", { files: { "CLAUDE.md": "<!-- boot-tier0: > -->\n" }, shows: [/carries no boot-tier0 marker/] }),
	boot("budget: no project file", { files: { "CLAUDE.md": null }, shows: [/CLAUDE\.md is missing/] }),
	boot("budget: a project file that is a folder", { files: { "CLAUDE.md": { dir: true } }, git: null, shows: [/cannot be read \(ENOTREG: not a regular file\)|cannot be read/] }),
]
const STATUS = [
	boot("status: newer than the code", { steps: [age("bin/comm.mjs", 9), age("install.mjs", 9), age("test/attack.mjs", 9), run("--fast")], shows: [/newer than the code it describes/] }),
	boot("status: older than the code", { steps: [age("STATUS.md", 3), age("bin/comm.mjs", 1), run("--fast")], shows: [/is newer by 2d: read it as a claim|but bin\/comm\.mjs|but install\.mjs/] }),
	boot("status: all written at once", { shows: [/fresh checkout/] }),
	boot("status: absent", { files: { "STATUS.md": null }, shows: [/STATUS\.md absent/] }),
	boot("status: undated", { files: { "STATUS.md": "# notes\n## ▶ NEXT\nx\n" }, shows: [/headed undated/] }),
	boot("status: shut", { files: { "STATUS.md": { mode: 0, content: NEXT } }, git: null, shows: [/UNREADABLE \(EACCES\)[^]*chmod u\+r/] }),
	boot("status: a folder", { files: { "STATUS.md": { dir: true } }, git: null, shows: [/it is not a regular file|UNREADABLE \(EISDIR\)|UNREADABLE \(ENOTREG\)/] }),
	boot("status: a loop", { files: { "STATUS.md": { link: "STATUS.md" } }, git: null, shows: [/UNREADABLE \(ELOOP\)[^]*namei/] }),
	boot("status: a pipe", { files: { "STATUS.md": { fifo: true } }, git: null, shows: [/it is a FIFO/] }),
]

// 6. the field
const F = (name, more, files = {}) => ({ field: { ...project("one"), ...project(name, more) }, files })
const inbox = (p, a, n, m = M()) => ({ [`field/${p}/.comm/inbox/${a}/${n}.json`]: m })
const who = (agents) => ({ comm: [{ when: "whoami", code: 1 }, { when: "who --json", out: { agents } }] })
const old = { age: 60 * 72, content: JSON.stringify(M()) }
const FIELD = [
	boot("field: none", { field: {}, shows: [/no installed project under/] }),
	boot("field: healthy", { shows: [/field:one\s+hooks in sync - bus current \(1 files\), no program - 0 pending - no delivery logged/] }),
	boot("field: two levels, dot and node_modules", { field: { ...project("one"), ...project("grp/two"), ...project("grp/.hidden"), ...project("node_modules/x"), ...project(".dot"), "field/file": "x" }, shows: [/field:grp\/two/, /field:\.dot/] }),
	boot("field: a folder that cannot be looked into", { home: (H, D) => { put(join(D, "field", "shut", "x"), "x"); chmodSync(join(D, "field", "shut"), 0) }, git: null, shows: [/1 folder under .* CANNOT BE SEEN/] }),
	boot("field: folders that cannot be looked into, and no project", { field: {}, home: (H, D) => { for (const n of ["a", "b", "c", "d"]) { mkdirSync(join(D, "field", n)); chmodSync(join(D, "field", n), 0o600) } }, git: null, shows: [/4 folders .* and 1 more.*no installed project was found in the rest/] }),
	boot("field: the field is a file", { field: {}, home: (H, D) => { rmSync(join(D, "field"), { recursive: true }); writeFileSync(join(D, "field"), "x") }, git: null, shows: [/could not be looked into \(/] }),
	boot("field: the field cannot be searched", { field: {}, home: (H, D) => chmodSync(join(D, "field"), 0o600), git: null, shows: [/not searchable: EACCES/] }),
	boot("field: drift, and a stale bus", { ...F("two", { bus: "other" }), say: { install: [{ when: "@two", code: 1, out: drift([".comm/bin/comm.mjs", "a", ".claude/settings.json", "z", "q"]) }, { code: 0 }] }, shows: [/DRIFT: a, z, q \+2 more \(node install\.mjs field\/two --check\)/, /STALE vs repo: comm\.mjs/] }),
	boot("field: drift where the path needs quotes", { field: project("it's"), say: { install: [{ code: 1, out: drift(["a", "b", "c", "d"]) }] }, shows: [/node install\.mjs 'field\/it'\\''s' --check/] }),
	boot("field: refused, and folders that are not agents", { ...F("two", {}), say: { install: [{ when: "@two", code: 1, out: nested(AWAY) }, { code: 9 }] }, shows: [/refused \(exit 9\)/, /nested: sub speaks for app/] }),
	boot("field: nothing installed", { field: { "field/two/.comm/config.json": CFG, "field/two/.comm/bin/comm-hook": "x" }, shows: [/NOTHING INSTALLED in \.comm\/bin/] }),
	boot("field: a bus with no counterpart, and the program", { field: { ...project("one"), "field/one/.comm/bin/extra.mjs": "x", "field/one/.comm/bin/comm-hook": "x" }, shows: [/UNCOMPARED \(this repo has no .*extra\.mjs/] }),
	boot("field: a config that is a folder", { field: { "field/two/.comm/config.json": { dir: true }, "field/two/.comm/bin/comm.mjs": STANDIN }, shows: [/is a directory, not a file/] }),
	boot("field: a config that is a pipe", { field: { "field/two/.comm/config.json": { fifo: true }, "field/two/.comm/bin/comm.mjs": STANDIN }, git: null, shows: [/is a FIFO, not a file .*would wait/] }),
	boot("field: a config that is a link to nothing", { field: { "field/two/.comm/config.json": { link: "/nonexistent" }, "field/two/.comm/bin/comm.mjs": "stale" }, shows: [/is a link to nothing, not a file/] }),
	boot("field: a config that cannot be reached", { field: { "field/two/.comm/config.json": { link: "config.json" }, "field/two/.comm/bin/comm.mjs": STANDIN }, git: null, shows: [/cannot be reached \(ELOOP\)/] }),
	boot("field: a .comm that is a link to nothing", { field: { "field/two/.comm": { link: "/nonexistent" } }, shows: [/`\.comm` is a link to nothing, not a folder/] }),
	boot("field: a config with faults", { field: project("two", { config: { ...CFG, nope: 1, usage: "x", teams: 5 } }), shows: [/⚠ .*\(and \d+ more: `node \.comm\/bin\/config\.mjs` there\)/] }),
	boot("field: mail in flight", { field: project("one"), files: inbox("one", "app", "m"), say: who({ app: { pids: [5], pending: 1 } }), shows: [/1 pending, in flight to a running agent/] }),
	boot("field: mail on no roster", { files: inbox("one", "ghost", "m", old), say: who({ app: { pids: [5], pending: 0 } }), shows: [/IS ON NO ROSTER/] }),
	boot("field: mail stranded and untold", { files: { ...inbox("one", "web", "m"), ...inbox("one", "web", "n") }, say: who({ web: { pids: [], pending: 2 } }), shows: [/has mail and is NOT RUNNING, and 2 for web/] }),
	boot("field: mail stranded, told", { files: inbox("one", "web", "m", M({ to_state: "not-running" })), say: who({ web: { pids: [], pending: 1 } }), shows: [/its sender was told so at send/] }),
	boot("field: mail stranded, named at a close", { files: { ...inbox("one", "web", "m"), ...STATE({ namedLetters: { "field:one": { "web/m": { at: AT, why: "waits on the owner" } } } }) }, say: who({ web: { pids: [], pending: 1 } }), shows: [/a close NAMED that letter \(2026-05-28: "waits on the owner"\)/] }),
	boot("field: mail stranded, one named and one not", { files: { ...inbox("one", "web", "m"), ...inbox("one", "web", "n"), ...STATE({ namedLetters: { "field:one": { "web/m": { at: AT, why: "x" } } } }) }, say: who({ web: { pids: [], pending: 2 } }), shows: [/1 more already named at a close/] }),
	boot("field: mail and the bus cannot be asked", { files: inbox("one", "web", "m"), say: { comm: [{ when: "whoami", code: 1 }, { when: "who --json", code: 1, out: "x" }] }, shows: [/could not be asked who is running/] }),
	boot("field: who silent with no mail", { say: { comm: [{ when: "whoami", code: 1 }, { when: "who --json", code: 3 }] }, shows: [/`comm who` gave no answer \(exit 3\)/] }),
	boot("field: who does not answer", { say: { comm: [{ when: "whoami", code: 1 }, { when: "who --json", sleep: 7000 }] }, shows: [/`comm who` did not answer in 5 s/] }),
	boot("field: the check does not answer", { say: { install: [{ sleep: 7000 }] }, shows: [/`install --check` did not answer in 5 s - hook drift NOT known/] }),
	boot("field: inboxes that cannot be read", { files: { ...inbox("one", "app", "m"), "field/one/.comm/inbox/web": { link: "/nonexistent" }, "field/one/.comm/inbox/x": "a file", "field/one/.comm/inbox/db": { link: "db" } }, say: who({ app: { pids: [5] } }), git: null, shows: [/could not be read \(.*a link to nothing.*\) - mail waiting there is NOT counted/] }),
	boot("field: the inbox folder is a file", { files: { "field/one/.comm/inbox": "x" }, shows: [/\.comm\/inbox: ENOTDIR/] }),
	boot("field: a last delivery", { files: { "field/one/.comm/log.jsonl": `${JSON.stringify({ delivered: "2026-05-01T00:00:00.000Z" })}\n` }, shows: [/last delivery \d+d ago/] }),
	boot("field: two sessions on one inbox", { say: who({ app: { pids: [5, 6], pending: 0 } }), shows: [/ONE INBOX, TWO SESSIONS: app \(2\)/] }),
	boot("field: claims", { files: { "field/one/.comm/claims/a.json": {} }, say: { claim: [{ out: { claims: [claim("gpu", "gone", "left"), claim("p", "held"), claim("q", "other", "odd")] } }] }, shows: [/CLAIM gpu: left/, /1 resource\(s\) claimed: p/] }),
	boot("field: a claim named at a close", { files: { "field/one/.comm/claims/a.json": {}, ...STATE({ namedLetters: { "field:one": { [`claim:gpu@${AT}`]: { at: AT, why: "known" } } } }) }, say: { claim: [{ out: { claims: [claim("gpu", "gone", "left")] } }] }, shows: [/a close NAMED it \(2026-05-28: "known"\)/] }),
	boot("field: claims that cannot be read", { files: { "field/one/.comm/claims/a.json": {} }, say: { claim: [said("no", 1)] }, shows: [/1 resource claim\(s\) are here and could not be read/] }),
	boot("field: dormant", { files: { ...inbox("one", "web", "m"), "FIELDS.json": { dormant: { one: { by: "owner", why: "paused", since: "2026-05-28" } } }, "field/one/.comm/claims/a.json": {} }, say: { ...who({ web: { pids: [], pending: 1 } }), claim: [{ out: { claims: [claim("gpu", "gone", "left")] } }] }, shows: [/◦ DORMANT \(owner, 2026-05-28\): paused/, /◦ CLAIM gpu/] }),
	boot("field: dormant and awake", { files: { "FIELDS.json": { dormant: { one: { by: "o", why: "w", since: "2026-05-28" } } }, "field/one/.comm/handoff/a.log": `x\n${JSON.stringify({ event: "start", at: "2026-05-29T01:02:03.000Z", agent: "app" })}\n` }, say: who({ app: { pids: [4] } }), shows: [/BUT IT IS AWAKE: app running, 'app' started 2026-05-29T01:02Z/] }),
	boot("field: FIELDS.json that cannot be read", { files: { "FIELDS.json": "{" }, steps: [run("--fast"), { do: (D) => rmSync(join(D, ".boot-state.json"), { force: true }) }], shows: [/FIELDS\.json could not be read/] }),
	boot("field: FIELDS.json with an entry with no why", { files: { "FIELDS.json": { dormant: { one: { by: "o" } } } }, shows: [/entry 'one' lacks by\/why/] }),
	boot("field: a watch in the field", { field: project("two", { config: watch() }), shows: [/◦ no watch running/] }),
	boot("field: a watch that cannot start in the field", { field: project("two", { config: { ...CFG, watch: 5 } }), shows: [/◦ watch: |◦ its "watch"/] }),
	boot("field: many projects", { field: Object.assign({}, ...["a", "b", "c", "d", "e", "f", "g"].map((n) => project(n))), shows: [/field:g/] }),
]

// 7. channels, briefs, stamps, disk, close
const ex = (peer, dir, name, text = "x\n") => ({ [`exchange/${peer}/${dir}/${name}`]: text })
const ANSWERS = (names) => `---\nfrom: x\nAnswers: ${names}\n---\nbody\n`
const CHANNEL = [
	boot("channel: none", { shows: [/no exchange\/ directory/] }),
	boot("channel: exchange is a file", { files: { exchange: "x" }, shows: [/could not be read \(ENOTDIR\)/] }),
	boot("channel: a peer with nothing", { files: { "exchange/p/in": { dir: true }, "exchange/p/out": { dir: true }, "exchange/q/x": "x" } }),
	boot("channel: letters at the top", { files: { "exchange/p/2026-09-10-a.md": "x", "exchange/p/2026-09-11-b.txt": "x", "exchange/p/nodate.md": "x" }, shows: [/2 letter\(s\) at the top of exchange\/p\//] }),
	boot("channel: answered by name", { files: { ...ex("p", "in", "2026-09-10-q.md"), ...ex("p", "out", "2026-09-11-a.md", ANSWERS("`2026-09-10-q.md`")) }, shows: [/answered - last reply .* to 2026-09-10-q\.md \(it says so\)/] }),
	boot("channel: unanswered, several", { files: { ...ex("p", "in", "2026-09-10-q.md"), ...ex("p", "in", "2026-09-12-08h30-r.md"), ...ex("p", "out", "2026-09-11-a.md", ANSWERS("other.md")) }, shows: [/UNANSWERED - 2026-09-10-q\.md arrived .* \(\+1 more unnamed by any reply, the newest 2026-09-12-08h30-r\.md/] }),
	boot("channel: a number where the name is asked", { files: { ...ex("p", "in", "2026-09-10-10h00-12-q.md"), ...ex("p", "out", "2026-09-11-10h00-a.md", "---\r\n**Answers:** 12, 13\r\n---\r\n") }, shows: [/"Answers: 12" in out\/2026-09-11-10h00-a\.md: if that is 2026-09-10-10h00-12-q\.md/] }),
	boot("channel: unanswered by date", { files: { ...ex("p", "in", "2026-09-01-old.md"), "exchange/p/out": { dir: true } }, shows: [/by date: this predates the Answers/] }),
	boot("channel: answered by date", { files: { ...ex("p", "in", "2026-09-01-old.md"), ...ex("p", "in", "2026-09-02-older.md"), ...ex("p", "out", "2026-09-03-a.md") }, shows: [/answered - last reply on 2026-09-03|answered - last reply/] }),
	boot("channel: named at a close", { files: { ...ex("p", "in", "2026-09-10-q.md"), ...ex("p", "in", "2026-09-10-s.md"), "exchange/p/out": { dir: true }, ...STATE({ namedLetters: { "channel:p": { "2026-09-10-q.md": { at: AT, why: "wait" }, "2026-09-10-s.md": { at: AT, why: "w2" } } } }) }, shows: [/◦ unanswered, and 2 letters NAMED at a close/] }),
	boot("channel: one named, one new", { files: { ...ex("p", "in", "2026-09-10-q.md"), ...ex("p", "in", "2026-09-13-t.md"), "exchange/p/out": { dir: true }, ...STATE({ namedLetters: { "channel:p": { "2026-09-10-q.md": { at: AT, why: "wait" } } } }) }, shows: [/ - ◦ 2026-09-10-q\.md NAMED at a close/] }),
	boot("channel: names with no date", { files: { ...ex("p", "in", "q.md"), ...ex("p", "in", "2026-02-30-x.md"), ...ex("p", "in", "2026-13-01-y.md"), ...ex("p", "out", "a.md") } }),
	boot("channel: in cannot be read", { files: { "exchange/p/in": "x", ...ex("p", "out", "2026-09-11-a.md") }, shows: [/CANNOT SAY/] }),
	boot("channel: both cannot be read", { files: { "exchange/p/in": "x", "exchange/p/out": "y" }, shows: [/CANNOT SAY .* \(ENOTDIR\)/] }),
	boot("channel: a reply cannot be read", { files: { ...ex("p", "in", "2026-09-10-q.md"), "exchange/p/out/d.md": { dir: true }, "exchange/p/out/l.md": { link: "l.md" } }, git: null, shows: [/CANNOT SAY/] }),
]
const BRIEFS = [
	boot("briefs: none", { shows: [/no brief left at the root/] }),
	boot("briefs: answered", { steps: [write("BRIEF-from-x.md", "q"), age("BRIEF-from-x.md", 3), write("REPLY-to-x.md", "a"), run("--fast")], shows: [/1 brief\(s\) at the root, each answered/] }),
	boot("briefs: two unanswered, one rewritten", { steps: [write("BRIEF-from-a.md", "q"), write("BRIEF-from-b.md", "q"), write("REPLY-to-a.md", "a"), age("REPLY-to-a.md", 5), age("BRIEF-from-a.md", 2), age("BRIEF-from-b.md", 4), run("--fast")], shows: [/UNANSWERED - BRIEF-from-b\.md left at the root 4d ago \(\+1 more\)/] }),
]
const LATE = "## 2026-06-01 10h00 an early one\n**2026-12-31 23h59** and 31/12/2026 23h5x\n*by someone, 12-31 22h00*\n### `2026-12-31 09h00` quoted\n# 9h15 alone\n"
const STAMPS = [
	boot("stamps: none", { args: ["--stamps"] }),
	boot("stamps: late ones listed", { files: { "exchange/x/DISPOSITION-1.md": LATE, "exchange/x/BRIEF.md": "## 2099-01-01 10h00\n", "exchange/in/RESULT.md": "## 2099-01-01 10h00\n", "exchange/frozen-1/BRIEF.md": "## 2099-01-01 10h00\n", "exchange/x/notes.md": "## 2099-01-01 10h00\n", "STATUS.md": "# STATUS 2026-05-28\n## 2099-01-01 10h00\n## ▶ NEXT\nx\n" }, steps: [hourAgo("exchange/x/DISPOSITION-1.md", "exchange/x/BRIEF.md"), run("--stamps"), run("--fast")], shows: [/late \d/, /GATES/, /that minute had not begun/] }),
	boot("stamps: old ones do not gate", { files: { "exchange/x/BRIEF.md": LATE }, steps: [age("exchange/x/BRIEF.md", 400), run("--fast"), run("--stamps")] }),
	boot("stamps: unreadable", { files: { "exchange/x/BRIEF.md": { link: "BRIEF.md" }, "exchange/y/a/b/c/d/e/f/g/h/i/j/k/l/BRIEF.md": "x", "exchange/z": { dir: true } }, home: (H, D) => chmodSync(join(D, "exchange", "z"), 0), git: null, shows: [/could not be read \(/] }),
	boot("stamps: STATUS as its last commit has it", { files: { "STATUS.md": "# STATUS 2026-05-28\n## 2026-05-28 13h00\n## ▶ NEXT\nx\n" }, steps: [run("--fast"), run("--stamps")], shows: [/last commit's time/] }),
	boot("stamps: git log gives no answer", { fail: ["--format=%ct"], shows: [/last commit time was NOT read/] }),
	boot("stamps: git diff gives no answer", { fail: ["--quiet"], shows: [/whether STATUS\.md IS its last commit was NOT read/] }),
	boot("stamps: a repository with no commit", { git: null, home: (H, D) => git(D, "init", "-q"), steps: [run("--fast"), run("--stamps")] }),
	boot("stamps: a time zone", { env: { TZ: "Europe/Paris" }, files: { "exchange/x/BRIEF.md": "## 2099-03-29 02h30\n## 2099-10-25 02h30\n" }, steps: [hourAgo("exchange/x/BRIEF.md"), run("--fast"), run("--stamps")], shows: [/TZ=Europe\/Paris/] }),
]
const DISK = [
	boot("disk: exchange measured", { files: { "exchange/a/b.txt": "x".repeat(2_000_000) }, shows: [/disk\s+\d+ MB of 4000 \(exchange \d+\)/] }),
	boot("disk: a folder it cannot read", { files: { "exchange/a/b.txt": "x", "exchange/shut": { dir: true } }, home: (H, D) => chmodSync(join(D, "exchange", "shut"), 0), git: null, shows: [/NOT measured \(EACCES on /] }),
]
const CLOSE_ROW = [
	boot("close row: never", { shows: [/no session has ever closed here/] }),
	boot("close row: closed", { files: STATE(CLOSED), shows: [/last close \d+d ago at abc1234/] }),
	boot("close row: started since", { files: STATE({ ...CLOSED, lastStart: "2026-05-29T10:00:00.000Z" }), shows: [/did NOT close/] }),
	boot("close row: a state that is no object", { files: { ".boot-state.json": "5" } }),
]

// 8. the gate
const gate = (name, more) => boot(`gate: ${name}`, { field: {}, args: [], ...more })
const GATE = [
	gate("never recorded, fast", { args: ["--fast"], shows: [/never recorded green/] }),
	gate("recorded on other bytes, fast", { args: ["--fast"], files: STATE({}), shows: [/on DIFFERENT bytes/] }),
	gate("a green run, then fast on the same bytes", { steps: [run(), run("--fast")], shows: [/attack 2\/2 in/, /on these bytes/] }),
	gate("blind to a gate input", { files: { "bin/shut.mjs": { mode: 0, content: "x" } }, git: null, steps: [run(), run("--fast")], shows: [/BLIND to bin\/shut\.mjs \(EACCES\)/] }),
	gate("an arm is gone", { files: STATE({ arms: ["A1", "A2", "A9"] }), shows: [/A9 is GONE - the last green \(abc1234\)/] }),
	gate("many arms gone", { files: STATE({ arms: Array.from({ length: 30 }, (_, i) => `A${i + 100}`) }), shows: [/are GONE/] }),
	gate("fewer than a state with no arms", { files: STATE({ arms: undefined, pass: 9 }), shows: [/7 arm\(s\) FEWER/] }),
	gate("red with arms", { say: { attack: [{ out: "  ✓ A1 ok\n  ✗ A2 broke\n  ✗ A3   twice\n ✗ no arm here but a long line that says what failed in many words\n  ✗ A4\n  ✗ A5\n", code: 1 }] }, shows: [/5 FAILED, 1 passed/] }),
	gate("red on the same code", { steps: [run(), write(".standin.json", { ...STANDINS, attack: [{ out: "  ✗ A2 broke\n", code: 1 }] }), run()], shows: [/CODE UNCHANGED/] }),
	gate("a crash says why", { say: { attack: [{ err: "file:1\nthrow x\n\nTypeError: x is no function\n    at y\n\nNode.js v24.18.0\n", code: 1 }] }, shows: [/exit 1: TypeError: x is no function/] }),
	gate("a red with nothing said", { say: { attack: [{ code: 3 }] }, shows: [/exit 3: no output at all/] }),
	gate("a red with a last line", { say: { attack: [{ out: "starting\nhalfway\n", err: "(Use `node --trace-warnings ...` to show)\n", code: 2 }] }, shows: [/exit 2: halfway/] }),
	gate("killed after an arm failed", { say: { attack: [{ out: "  ✗ A2 broke\n", sig: "SIGKILL" }] }, shows: [/GATE-WATCHDOG suite killed by SIGKILL/] }),
	gate("an exit 0 with no closing line", { say: { attack: [{ out: "  ✓ A1 ok\n" }] }, shows: [/never printed its closing line/] }),
	gate("hung", { say: { attack: [{ silent: true, out: "  ✓ A1 ok\n" }] }, shows: [/attack HUNG — silent for 301 s \(past 300\)/] }),
	gate("a line that only looks like the watchdog's", { say: { attack: [{ out: "GATE-WATCHDOG silent 301 s\nGATE-WATCHDOG suite killed by SIGTERM\n", code: 124 }] }, shows: [/attack: 0 FAILED/] }),
	gate("not there", { files: { "test/attack.mjs": null }, shows: [/attack: 0 FAILED/] }),
	gate("its output is kept", { env: { PROVE_RED_SUITE_OUT: "$D/kept.txt" }, shows: [/attack 2\/2/] }),
	gate("a state that cannot be written", { files: { ".boot-state.json": { dir: true } }, git: null }),
	gate("prove-red: a green one, older release, other detector", { args: ["--fast"], files: PROVE({}), shows: [/prove-red 2026-05-28 \(\d+d ago\): 12m, green - test\/boot-red\.mjs or bin\/boot\.mjs UNREADABLE/] }),
	gate("prove-red: red, dirty", { args: ["--fast"], files: PROVE({ verdict: "red", failed: 3, dirty: true, release: "1.1" }), shows: [/RED \(3 row\(s\)\) on a DIRTY tree.*OLDER than release 1\.2/] }),
	gate("prove-red: state not read, no release", { args: ["--fast"], files: { ...PROVE({ dirty: null, release: null }), "CHANGELOG.md": "## x\n" }, shows: [/NOT read.*yields no release/] }),
	gate("prove-red: a release with no date", { args: ["--fast"], files: { ...PROVE({}), "CHANGELOG.md": "## 2.0 — bus print `0123456789ab`\n" }, shows: [/release 2\.0 carries no date/] }),
	gate("prove-red: no CHANGELOG", { args: ["--fast"], files: { ...PROVE({}), "CHANGELOG.md": null }, shows: [/CHANGELOG\.md unreadable \(ENOENT\)/] }),
	gate("prove-red: not its shape", { args: ["--fast"], files: { ".boot-prove-red.json": { at: "yesterday" } }, shows: [/not its shape/] }),
	gate("prove-red: not JSON", { args: ["--fast"], files: { ".boot-prove-red.json": "{" }, shows: [/unreadable \(not JSON\)/] }),
	gate("prove-red: started and never finished", { args: ["--fast"], files: { ".boot-prove-red.json": { started: { at: AT, pid: 999999999, start: 1, boot: "x" } } }, shows: [/NO prove-red finished yet · one started .* NEVER FINISHED/] }),
	gate("prove-red: running", { sessions: [{ in: "." }], steps: [naming(".boot-prove-red.json", (who) => ({ ...PROVE({})[".boot-prove-red.json"], started: { at: "2026-06-01T00:00:00.000Z", ...who } })), run("--fast")], shows: [/RUNNING since/] }),
	gate("hook of the tree and of the gate's inputs", { args: ["--fast"], files: { "hook/src/a.rs": "a", "hook/build.mjs": "b", "hook/target/x": "never", ".claude/settings.json": "{}" } }),
]

// 9. the close
const NAMES = ["session", "registry", "claims", "bus", "mail", "watch", "leak", "tree", "archive", "budget", "status", "field", "channel", "briefs", "stamps", "disk", "gate"]
const ackAll = (why = "w") => NAMES.flatMap((n) => ["--ack", `${n}=${why}`]).concat(["--ack", "field:one=w"])
const closing = (name, more) => boot(`close: ${name}`, { field: {}, ...more })
const CLOSES = [
	closing("no NEXT", { files: { "STATUS.md": "# STATUS\n" }, args: ["--close"], shows: [/carries no `## ▶ NEXT` section/] }),
	closing("STATUS unread", { files: { "STATUS.md": { mode: 0, content: NEXT } }, git: null, args: ["--close"], shows: [/cannot be read \(EACCES\)/] }),
	closing("STATUS untouched since", { files: STATE({ lastClose: { at: "2099-01-01T00:00:00.000Z" } }), args: ["--close"], shows: [/not been touched/] }),
	closing("rows neither fixed nor named", { args: ["--close"], shows: [/neither fixed nor named/, /--ack field="why this is acceptable"/] }),
	closing("all named", { args: ["--close", ...ackAll()], shows: [/✓ CLOSED at [0-9a-f]{7}/] }),
	closing("named three times", { steps: [run("--close", ...ackAll("again")), write("STATUS.md", `${NEXT}one\n`), run("--close", ...ackAll("again")), write("STATUS.md", `${NEXT}two\n`), run("--close", ...ackAll("again"))], shows: [/AMEND THE PROTOCOL/] }),
	closing("amended", { files: STATE({ ackCounts: { field: 3 }, ackCauses: { field: { "field-empty": { n: 3, why: "old" } } } }), args: ["--close", ...ackAll(), "--amended", "field=now measures less", "--amended", "gate=x"], shows: [/⟳ amended       field: now measures less/] }),
	closing("amended by cause", { files: STATE({ ackCauses: { field: { "field-empty": { n: 3, why: "old" }, other: { n: 2, why: "b" } } } }), args: ["--close", ...ackAll(), "--amended", "field@other=n"], shows: [/⟳ amended       field@other/] }),
	closing("amended a cause nobody raised", { files: STATE({ ackCauses: { field: { x: { n: 1, why: "y" } } } }), args: ["--close", ...ackAll(), "--amended", "field@nope=n"], shows: [/names a cause that was never acknowledged/, /@x "y"/] }),
	closing("amended a row with none", { args: ["--close", ...ackAll(), "--amended", "tree@zz=n"], shows: [/Nothing has been acknowledged for tree/] }),
	closing("amended which of several", { files: STATE({ ackCauses: { field: { a: { n: 1, why: "y" }, b: { n: 4, why: "z" } } } }), args: ["--close", ...ackAll(), "--amended", "field=n"], shows: [/carries 2 acknowledged causes/] }),
	closing("stale counts held", { files: STATE({ ackCounts: { claims: 5 }, ackCauses: { field: { gone: { n: 4, why: "y" } } } }), args: ["--close", ...ackAll()], shows: [/held as history/] }),
	closing("names the letters and the claims", { field: { ...project("one"), ...inbox("one", "web", "m"), "field/one/.comm/claims/a.json": {} }, files: ex("p", "in", "2026-09-10-q.md"), say: { ...who({ web: { pids: [], pending: 1 } }), claim: [{ out: { claims: [claim("gpu", "gone", "left")] } }] }, args: ["--close", ...ackAll("seen"), "--ack", "channel:p=seen"], shows: [/✓ CLOSED/] }),
	closing("drops letters no longer there", { files: STATE({ namedLetters: { "channel:p": { "x.md": { at: AT, why: "y" } } }, ...{} }), steps: [write("exchange/p/out/2026-09-11-a.md", ""), run("--close", ...ackAll())] }),
	closing("accepts the gate's arms", { files: STATE({ arms: ["A1", "A2", "A9"] }), args: ["--close", ...ackAll()], shows: [/A9 is GONE/] }),
	closing("a state that is a number", { files: { ".boot-state.json": "5" }, args: ["--close", ...ackAll()], shows: [/CLOSED/] }),
	closing("a state that cannot be written", { files: { ".boot-state.json": { dir: true } }, git: null, args: ["--close", ...ackAll()], shows: [/could not be written/] }),
	closing("--json", { args: ["--close", "--json"] }),
	closing("--ack that is not one", { args: ["--close", "--ack", "noequals", "--ack", "=x", "--amended", "y", "--amended", "@z=1"] }),
]

// ── the arms of test/attack.mjs these carry (exchange/rust/p8/arms/P7c.tsv) ──
// A210: the disk row. Both places are measured only without --root: then the root is the copy, the scratch is under $H
const disk = (name, setup, shows) => boot(`disk: ${name}`, { field: {}, home: (H) => setup(join(H, ".cache", "claude-toolbox-scratch"), H), steps: [bare("--fast", "--json")], shows })
const MB2 = "x".repeat(2 * 1048576)
const shutIn = (name) => disk(`a shut folder under an odd name is said in quotes: ${JSON.stringify(name).slice(0, 40)}`, (sc) => { mkdirSync(join(sc, name, "shut"), { recursive: true }); chmodSync(join(sc, name, "shut"), 0) }, [/NOT measured \(EACCES on '?~\/\.cache/])
const ARM_DISK = [
	disk("the scratch folder is measured, its bytes two levels down", (sc) => put(join(sc, "b", "deep", "er", "g"), MB2), [/\(exchange 0, scratch 3\)|scratch [23]\)/]),
	disk("a file linked three times counts once", (sc) => { put(join(sc, "a", "f"), MB2); for (const d of ["b", "c"]) { mkdirSync(join(sc, d)); linkSync(join(sc, "a", "f"), join(sc, d, "f")) } }, [/scratch [23]\)/]),
	disk("blocks, not apparent size", (sc) => { put(join(sc, "a", "sparse"), ""); truncateSync(join(sc, "a", "sparse"), 100 * 1048576) }, [/scratch [01]\)/]),
	disk("a place that is a link is read through", (sc, H) => { put(join(H, "moved", "b", "g"), MB2); mkdirSync(join(H, ".cache")); symlinkSync(join(H, "moved"), sc) }, [/scratch [23]\)/]),
	disk("a file listed and not looked at is not measured", (sc) => { put(join(sc, "a", "f"), "x"); chmodSync(join(sc, "a"), 0o400) }, [/NOT measured \(EACCES on ~\/\.cache\/claude-toolbox-scratch\/a\/f\)/]),
	disk("a place whose parent is shut is not measured", (sc, H) => { mkdirSync(sc, { recursive: true }); chmodSync(join(H, ".cache"), 0) }, [/NOT measured \(EACCES/]),
	disk("a name that is not UTF-8 is not measured", (sc) => { mkdirSync(sc, { recursive: true }); mkdirSync(Buffer.concat([Buffer.from(join(sc, "caf")), Buffer.from([0xe9])])) }, [/NOT measured/]),
	...["a\nb", "a*", "a'b", "a$(echo RAN >&2)", "a b", "a;b", "a{b,c}", "a-b_1.x+y", "n".repeat(200), "é".repeat(100)].map(shutIn),
]
// A134: the gate's watchdog runs the suite once, with the caller's environment and no argument of its own, never itself
const SUITE = `import { appendFileSync } from "node:fs"
appendFileSync(process.env.BOOT_D + "/.suite", JSON.stringify({ argv: process.argv.length, cwd: process.cwd(), mark: process.env.JUDGE_MARK ?? null }) + "\\n")
console.log("  ✓ A1 one\\n\\n✓ all adversarial checks passed")
`
const ARM_GATE = [
	gate("the watchdog runs the suite once, with the caller's environment and no argument", { files: { "test/attack.mjs": SUITE }, env: { JUDGE_MARK: "kept" }, shows: [/attack 1\/1/] }),
]
// A211: the field rows, their children asked for three projects at a time; one child of a project at a time; a hang holds its own
const STAND211 = `import { appendFileSync, mkdirSync, readFileSync, renameSync } from "node:fs"
import { basename, dirname, join } from "node:path"
const a = process.argv.slice(2), D = process.env.BOOT_D
const kind = a.includes("--check") ? "check" : a[0] === "who" ? "who" : a[0] === "whoami" ? "me" : "claim"
const dir = kind === "check" ? a[0] : kind === "who" ? process.cwd() : a[a.indexOf("--root") + 1]
if (!dir || basename(dirname(dir)) !== "field") process.exit(kind === "me" ? 1 : 0)
const name = basename(dir), order = join(D, ".order-" + name)
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const how = (JSON.parse(readFileSync(join(D, ".stand211.json"), "utf8"))[name] || {})[kind] || ""
appendFileSync(order, "start " + kind + "\\n")
if (kind === "check") {
	const all = join(D, ".run-starts"), seen = () => { try { return readFileSync(all, "utf8").length } catch { return 0 } }
	// its number is claimed by a folder: a count read then written gave two of them the same one
    let mine = 0; for (;; mine++) { try { mkdirSync(join(D, ".slot-" + mine)); break } catch {} }
    appendFileSync(all, "x")
	if (mine < 3) { for (let i = 0; i < 150 && seen() < 3; i++) nap(10); nap(250); appendFileSync(join(D, ".met-" + mine), seen() + "\\n") }
}
if (how === "hang") { process.on("SIGTERM", () => {}); nap(6_000) }
if (how === "move") renameSync(join(dir, ".comm", "inbox", "e1", "m.json"), join(dir, "moved.json"))
appendFileSync(order, "end " + kind + "\\n")
if (how === "dead") process.kill(process.pid, "SIGKILL")
if (how === "dead7") process.exit(7)
if (how === "garbage") console.log("{not json")
else if (how === "big") process.stdout.write("x".repeat(2 * 1048576))
else if (how === "drift") { console.log('claude-comm-drift: [".claude/comm-hook.mjs"]'); process.exitCode = 1 }
else if (kind === "who") console.log(JSON.stringify({ agents: { e1: { pids: [], pending: 0 } } }))
else if (kind === "claim") console.log(JSON.stringify({ claims: [{ resource: "port:1", state: "held" }] }))
`
const LANES = (bad) => {
	const files = { "install.mjs": STAND211, "bin/claim.mjs": STAND211, ".stand211.json": bad }
	const field = {}
	for (let i = 0; i < 9; i++) Object.assign(field, { [`field/p${i}/.comm/config.json`]: { leader: "boss", agents: { boss: ".", e1: "e1" } }, [`field/p${i}/.comm/bin/comm.mjs`]: STAND211 })
	for (const i of [4, 5]) field[`field/p${i}/.comm/claims/port.json`] = {}
	field["field/p6/.comm/inbox/e1/m.json"] = { age: 60 * 72, content: JSON.stringify({ to_state: null }) }
	return { files, field }
}
const ARM_LANES = [
	boot("field: nine projects, three at a time, one child of a project at once, a letter counted before who moves it", { ...LANES({ p6: { who: "move" } }), shows: [/field:p8/, /1 pending/] }),
	boot("field: a hang, a drift, a death, garbage and too much output each stay on their own project's row", { ...LANES({ p0: { check: "hang", who: "hang" }, p2: { check: "drift", who: "dead" }, p3: { check: "dead7", who: "garbage" }, p4: { check: "big", claim: "dead" } }), shows: [/did not answer in 5 s/, /DRIFT: \.claude\/comm-hook\.mjs/] }),
]
// A209: the inbox boot reads follows no link
const ARM_MAIL = [
	boot("mail: a link as a letter, an agent's box or delivered/ is not followed", { files: { ".comm/inbox/leader/l.json": { link: "../../../R.md" }, ".comm/inbox/leader/1.json": M(), ".comm/inbox/leader/delivered": { link: "../../.." }, ".comm/inbox/web": { link: "leader" }, ".comm/inbox/app/d.json": { link: "/nonexistent" } } }),
]

// A73: ONE START, ONE ROW - boot's hook and the stub on one start of the root: the stub writes the row, boot writes none
const startRows = (D) => { const p = join(D, ".comm/handoff/leader.log"); return existsSync(p) ? readFileSync(p, "utf8").trim().split("\n").length : 0 }
const ARM_START = [
	boot("start: boot --hook and the stub on one start of the root write one row", { config: CFG, shows: [/written and re-read/], requires: (D) => startRows(D) === 1 ? [] : [`requires: Node wrote ${startRows(D)} start row(s), 1 wanted; the stub said: ${existsSync(join(D, "stub.err")) ? readFileSync(join(D, "stub.err"), "utf8") : "(it was not run)"}`],
		steps: [{ do: (D) => { const { stub, bin } = installed(); for (const [n, t] of bin) put(join(D, ".comm/bin", n), t); put(join(D, ".claude/comm-hook.mjs"), stub); put(join(D, "payload.json"), { source: "startup", cwd: D, transcript_path: join(D, "R.md"), session_id: "s" }) } },
			under(["--fast", "--hook"], { record: {}, stdin: { source: "startup", transcript_path: "$D/R.md", session_id: "s" }, then: ["node .claude/comm-hook.mjs session-start < payload.json > /dev/null 2> stub.err"] })] }),
]

const scenarios = [...ARM_DISK, ...ARM_GATE, ...ARM_LANES, ...ARM_MAIL, ...LINES, ...SESSION, ...CLAIMS, ...BUS, ...MAIL, ...WATCH, ...LEAK, ...TREE, ...ARCHIVE, ...BUDGET, ...STATUS, ...FIELD, ...CHANNEL, ...BRIEFS, ...STAMPS, ...DISK, ...CLOSE_ROW, ...GATE, ...CLOSES, ...ARM_START]

export const tool = {
	word: "boot",
	script: "boot.mjs",
	sources: ["boot.mjs"],
	nodeLine: (args) => [process.execPath, join(selfCopy(), "bin", "boot.mjs"), ...args],
	// the proof of what Node ran is the copy it runs
	nodeEntry: () => join(selfCopy(), "bin", "boot.mjs"),
	copies: () => ["boot.mjs", "watch.mjs"].map((f) => ({ file: f, path: join(selfCopy(), "bin", f), text: readFileSync(join(oracleHeld().bin, f), "utf8") })),
	reads: () => false,
	// what a run takes and an age of a few seconds, and the watchdog's own program (a `node -e` text there, ours here)
	smooth: (t) => t.replace(/( in |after )\d+\.\ds/g, "$1<S>s").replace(/(?<![0-9])[0-9]s ago/g, "<now> ago").replace(/oldest \d+s\b/g, "oldest <N>s")
		// the temporary file a state is written to carries the writer's pid
		.replace(/(boot-state\.json\.tmp-)\d+/g, "$1<pid>")
		// the session record the scenario writes for each side, at its own time
		.replace(/"statusUpdatedAt":\d{13}\b/g, '"statusUpdatedAt":0')
		// why a JSON text did not parse is each side's own words
		.replace(/\(Expected property name or '\}' in JSON at position 1 \(line 1 column 2\)\)|\(it is not valid JSON at line 1 column 2\)/g, "(<not JSON>)"),
	scenarios,
	selfCopies: () => [{ file: "boot.mjs", path: join(selfCopy(), "bin", "boot.mjs"), text: readFileSync(join(oracleHeld().bin, "boot.mjs"), "utf8") }],
	coverControl: "field: dormant and awake",
	throwControl: "field: FIELDS.json with an entry with no why",
	controls: [
		{ name: "a program that says another word", scenario: "cli: --json", body: `"$REAL" "$@" | sed 's/level/Level/'`, red: /stdout/ },
		{ name: "a program that leaves a call undone", scenario: "claims: held only", body: `"$REAL" "$@"; r=$?; rm -f "$BOOT_D/.calls/claim-root"; exit $r`, red: /\.calls\/claim-root/ },
		{ name: "a program that exits 0 on a red", scenario: "gate: a red with nothing said", body: `"$REAL" "$@"; exit 0`, red: /exit/ },
	],
}
