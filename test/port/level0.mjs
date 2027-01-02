/**
 * Claude Toolbox PORT JUDGE, level 0: a program declared in the config, with no code ("programs"), and who is calling. Node
 * has nothing like it, so there is no second side: each case has its exact expected output in level0.expected.json, what it
 * must and must not say written here by hand, and a CONTROL, the same case with one thing moved, whose output is pinned too
 * and differs.
 *
 *   node test/port-agree.mjs --tool level0 [--only <text>]
 *   node test/port-agree.mjs --tool level0 --pin --only <exact reviewed title>    inspect the diff before keeping it
 *
 * The program alone runs, in the throwaway project, under stand-ins: a shell whose argv[0] is the name of an agent program
 * is that program to whoever walks its parents. No agent program is ever started.
 */
import { readdirSync, existsSync, readFileSync, writeFileSync, mkdtempSync, realpathSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { play, normalized, snapshot, testBuild, removeAll, clip, PKG, msg, mail, busy } from "./core.mjs"

const EXPECTED = join(dirname(fileURLToPath(import.meta.url)), "level0.expected.json")

// ── the project ──────────────────────────────────────────────────────────────────────────────────────────────────────
const entry = (name, file) => ({ process: name, start: [name], instructions: file })
const GEMINI = { gemini: entry("gemini", "GEMINI.md") }
const AGENTS = { leader: ".", app: "app", gem: "gem" }
const CFG = { leader: "leader", agents: AGENTS, programs: GEMINI, program: { gem: "gemini" } }
/** The same roster, nothing said of any program: every agent runs the default one. */
const PLAIN = { leader: "leader", agents: AGENTS }
const FILES = { "gem/GEMINI.md": "read your inbox\n", "gem/R.md": "gem's\n", "gem/.claude/stub.mjs": "", "app/.claude/stub.mjs": "", ".claude/stub.mjs": "", ".comm/bin/comm.mjs": "// a stand-in: the bus is installed\n" }
const GEM = { in: "gem", argv0: "/opt/x/gemini" }
const FOR_GEM = Object.fromEntries([mail("gem", "m.json", msg({ id: "2026-05-28T10-00-00-000Z-abc123", to: "gem", ref: "R.md", refPath: "gem/R.md" }))])

// ── steps ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A command of a person (or of a service): no agent program above it. */
const person = (...args) => ({ args, person: true })
/** A command run by these programs, the outermost first: `chain("claude", "gemini")` is gemini started by claude. */
const by = (...chain) => ({ in: (dir, ...args) => ({ args, in: dir, chain, person: true }), at: (...args) => ({ args, chain, person: true }) })
const SEND = (to, ref = "R.md") => ["comm", "send", to, "--ref", ref, "--note", "read it"]
const stdin = (step, said) => ({ ...step, stdin: said })

const K = (name, sc) => ({ name, config: CFG, ...sc, files: { ...FILES, ...sc.files } })

/** gem runs codex, whose commands run in a sandbox: the program above them is hidden, its variable is not. */
const SBOX = { ...CFG, programs: { codex: entry("codex", "AGENTS.md") }, program: { gem: "codex" }, teams: { gem: ["app"] } }
const boxed = (sandbox, ...args) => ({ ...by("codex").in("gem", ...args), sandbox, env: { CODEX_THREAD_ID: "t" } })
const DOES = (sandbox) => [
	["comm", "whoami"], ["comm", "inbox"], SEND("leader"), ["comm", "dismiss", "--id", "2026-05-28T10-00-00-000Z-abc123"], ["comm", "sent"], ["comm", "log"], ["comm", "who"], ["comm", "who", "--json"],
	["config"], ["team", "--board"], ["team", "--withdraw", "app"], ["team", "--board"],
].map((args) => boxed(sandbox, ...args))

const NO_STATE = /IDLE|"state": ?"idle"|· working|turn boundary/

const readWho = (folder) => ({ ...boxed(true, "comm", "who", "--json"), in: folder })
const CAP = { ...CFG, caps: { working: 1 } }
const cap = (pids) => ({ probe: "capsCheck", lines: [[CAP, { agents: { gem: { pids } } }]] })
const CASES = [
	K("sandbox: nobody sees no host pids", {
		config: SBOX, steps: [readWho("app")], shows: [/"you":null,"hidden":true/],
		control: { moved: "the caller is in its own folder", steps: [readWho("gem")], shows: [/"you":"gem","hidden":true/] },
	}),
	K("sandbox: assignment alone and a full declaration", {
		config: { ...PLAIN, program: SBOX.program }, steps: [readWho("gem")], shows: [/"you":"gem"/], never: [/"level"/, /"hidden"/],
		control: { moved: "the process is declared", config: { ...PLAIN, program: SBOX.program, programs: SBOX.programs }, shows: [/"hidden":true/, /"level":0/] },
	}),
	K("config: recognizing an ancestor does not declare it", {
		config: { ...PLAIN, program: CFG.program }, steps: [person("config"), by("gemini").in("gem", "comm", "whoami")],
		shows: [/"program" "gem" is "gemini"/, /which runs claude: it is nobody/],
		control: { moved: "the entry is present", config: CFG, shows: [/no fault/, /^gem$/m] },
	}),
	K("two processes do not prove two sessions", {
		config: SBOX, sessions: [{ in: "gem", argv0: "codex" }, { in: "gem", argv0: "codex", argv: ["queue"] }],
		ordered: true, steps: [person("comm", "who")], shows: [/2 processes/], never: [/session/i],
		control: { moved: "no helper", sessions: [{ in: "gem", argv0: "codex" }], shows: [/running \(pid <P0>\)/], never: [/2 processes/] },
	}),
	K("usage: the machine reading belongs to the first host", {
		files: { ".run/claude-comm/usage.json": { v: 1, at: 123 } }, steps: [by("gemini").in("gem", "usage", "--json")],
		shows: [/^null$/m, /machine reading is for claude/, /gemini is level 0/],
		control: { moved: "a person asks", steps: [{ ...person("usage", "--json"), in: "gem" }], shows: [/^{"v":1,"at":123}$/m], never: [/level 0/] },
	}),
	K("level 0: the working cap sees the unknown process", {
		config: CAP, sessions: [{ ...GEM, loose: "gemini" }], steps: [cap(["$P0"])],
		shows: [/"over":\["1 process counts towards working \(gem\) and the cap is 1"\]/, /working 1\/1/],
		control: { moved: "the census is empty", sessions: [], steps: [cap([])], shows: [/"over":\[\]/, /working 0\/1/] },
	}),
	// ── a sandbox that hides processes, and one that also shuts the bus's folder ───────────────────────────────────
	K("sandbox: the bus read-only", {
		config: SBOX, board: true, files: { ".comm/.write-check": "old\n", ...FOR_GEM, "gem/AGENTS.md": "read your inbox\n" }, sessions: [{ in: ".", record: busy }], steps: DOES("read-only"),
		shows: [/^gem$/m, /nothing was sent: \.comm\/ cannot be written from here \(EROFS\)/, /nothing was dismissed, and the mail stays pending/, /start it with --add-dir \$D\/\.comm/,
			/leader +cannot say from this sandbox/, /"hidden": ?true/, /app · cannot say from this sandbox/, /runs in a sandbox that hides its own session/, /\.comm\/inbox\/gem\/m\.json \(file\)/],
		never: [/✓ dismissed/, /✓ gem →/, /leader +not running/, /gem +not running/, /this is no session/],
		control: { moved: "the bus's folder can be written", steps: DOES(true), shows: [/✓ gem → leader/, /✓ dismissed 1 message/, /'leader': whether it is running cannot be told from this sandbox/, /whether 'leader' is running cannot be told/, /"to_state": ?"unknown"/], never: [/cannot be written/, /NOT running/] },
	}),
	K("sandbox: who runs cannot be said by the sender", {
		config: SBOX, files: { "gem/AGENTS.md": "read your inbox\n" }, steps: [boxed(true, ...SEND("app")), boxed(true, "comm", "who")],
		shows: [/'app': whether it is running cannot be told from this sandbox/, /app +cannot say from this sandbox/, /who is running cannot be said from here/],
		never: [/NOT running/, /app +not running/],
		control: { moved: "no sandbox", steps: [boxed(false, ...SEND("app")), boxed(false, "comm", "who")], shows: [/'app' is NOT running/, /app +not running/], never: [/sandbox/] },
	}),
	K("sandbox: a claude agent's command says what it always said", {
		steps: [{ ...by("claude").in("app", ...SEND("leader")), sandbox: true }],
		files: { "app/R.md": "x\n" },
		shows: [/'leader' is NOT running — held in inbox/], never: [/sandbox/, /level 0/],
		control: { moved: "app runs a level-0 program", config: { ...CFG, program: { ...CFG.program, app: "gemini" } }, steps: [{ ...by("gemini").in("app", ...SEND("leader")), sandbox: true }], shows: [/'leader': whether it is running cannot be told/] },
	}),
	// ── who and send ───────────────────────────────────────────────────────────────────────────────────────────────
	K("declared and running", {
		sessions: [GEM], steps: [person("comm", "who"), person("comm", "who", "--json"), person(...SEND("gem", "R.md"))],
		shows: [/gem .*running \(pid <P0>\) since <HM> · cannot say \(level 0\)/, /"level": ?0/, /"program": ?"gemini"/, /"why":"cannot say \(level 0\)"/, /level 0 \(gemini\), no hook there: it is read by `inbox`, typed by the agent itself, as its instructions \(GEMINI\.md\)/],
		never: [NO_STATE, /gem .*not running/, /delivered when/],
		control: { moved: "the process is another name", sessions: [{ in: "gem", argv0: "/opt/x/other" }], shows: [/gem .*not running · level 0/, /'gem' is NOT running — held in inbox\. Level 0/], never: [/running \(pid/] },
	}),
	K("declared and absent", {
		steps: [person("comm", "who"), person(...SEND("gem", "R.md"))],
		shows: [/gem .*not running · level 0/, /'gem' is NOT running — held in inbox\. Level 0 \(gemini\), no hook there: it is read by `inbox`/],
		never: [NO_STATE, /delivered when you next launch/],
		control: { moved: "nothing says gem runs gemini", config: { ...CFG, program: {} }, shows: [/'gem' is NOT running — held in inbox, delivered when you next launch it/], never: [/level 0/] },
	}),
	K("an instructions file that is not there", {
		config: { ...CFG, programs: { gemini: entry("gemini", "NOWHERE.md") } }, steps: [person(...SEND("gem", "R.md"))],
		shows: [/as its instructions \(NOWHERE\.md, which is not there yet\) have it/],
		control: { moved: "the file is there", files: { "gem/NOWHERE.md": "x\n" }, shows: [/as its instructions \(NOWHERE\.md\) have it/], never: [/not there/] },
	}),
	K("two agents of two programs", {
		sessions: [GEM, { in: "app", record: busy }], steps: [person("comm", "who"), person("comm", "who", "--json")],
		shows: [/app .*running \(pid <P1>\).*working/, /gem .*running \(pid <P0>\).*cannot say \(level 0\)/],
		control: { moved: "the gemini session is in app's folder", sessions: [{ in: "app", argv0: "/opt/x/gemini" }, { in: "app", record: busy }], shows: [/gem .*not running · level 0/, /app .*running \(pid <P1>\)/], never: [/<P0>/] },
	}),
	K("the same folder", {
		config: { ...CFG, agents: { leader: ".", app: "app", gem: "app" } }, files: { "app/GEMINI.md": "read your inbox\n" },
		sessions: [{ in: "app", record: busy }, { in: "app", argv0: "/opt/x/gemini", env: { CLAUDE_COMM_AGENT: "gem" } }],
		steps: [person("comm", "who"), { ...by("gemini").in("app", "comm", "whoami"), env: { CLAUDE_COMM_AGENT: "gem" } }, by("gemini").in("app", "comm", "whoami"), by("claude").in("app", "comm", "whoami")],
		shows: [/app .*running \(pid <P0>\)/, /gem .*running \(pid <P1>\).*cannot say/, /^gem$/m, /Here 'gem' runs gemini: set CLAUDE_COMM_AGENT=gem\./, /^app$/m],
		control: {
			moved: "the gemini session does not declare who it is", sessions: [{ in: "app", record: busy }, { in: "app", argv0: "/opt/x/gemini" }],
			shows: [/gem .*not running · level 0/],
		},
	}),
	K("a process name that is the last word of a path", {
		sessions: [{ in: "gem", argv0: "sh", argv: ["/opt/x/gemini"] }], steps: [person("comm", "who")],
		shows: [/gem .*not running · level 0/],
		control: { moved: "it is the program, not a word given to a shell", sessions: [GEM], shows: [/gem .*running \(pid <P0>\)/] },
	}),
	K("a dead pid", {
		sessions: [GEM], steps: [{ do: (D, { pids }) => process.kill(pids[0], "SIGKILL") }, { args: ["comm", "who"], person: true }],
		shows: [/gem .*not running · level 0/],
		control: { moved: "it is not killed", steps: [person("comm", "who")], shows: [/gem .*running \(pid <P0>\)/] },
	}),
	K("an entry half written", {
		config: { ...CFG, programs: { gemini: { start: ["gemini"] } } }, sessions: [GEM], steps: [person("comm", "who"), person("config")],
		shows: [/gem .*not running · level 0/, /"programs" "gemini" "process" must be the bare name of its process/, /"instructions" must name its instructions file/],
		control: { moved: "the entry is whole", config: CFG, shows: [/gem .*running \(pid <P0>\)/], never: [/"programs" "gemini"/] },
	}),
	K("a config cut in the middle", {
		config: '{"leader": "leader", "agents": {"leader": ".", "gem": "gem"}, "program": {"gem": "gemini"}, "programs": {"gemini": {"proc',
		sessions: [GEM], steps: [person("comm", "who"), by("gemini").in("gem", "comm", "whoami")],
		shows: [/it is not valid JSON at line 1/],
		never: [/running/],
		control: { moved: "the file is whole", config: CFG, shows: [/gem .*running \(pid <P0>\)/, /^gem$/m], never: [/not valid/] },
	}),
	// ── the config ─────────────────────────────────────────────────────────────────────────────────────────────────
	K("config: every fault of programs", {
		config: {
			leader: "leader", agents: AGENTS, program: { app: "a", gem: "b" },
			programs: {
				claude: entry("x", "AGENTS.md"),
				a: { process: "/usr/bin/a", start: ["a", "--yolo", "--model=x"], instructions: "../x.md" },
				b: { process: "claude", start: [], instructions: "" },
				c: { process: "node", start: ["c", "--dangerously-skip-permissions"], instructions: "/etc/x", more: 1 },
				d: { process: "dd", start: "dd", instructions: "AGENTS.md" },
				e: { process: "dd", start: ["e"], instructions: "sub/../../x" },
				f: 5,
			},
		},
		steps: [person("config")],
		shows: [/"claude": a name that is a host's already/, /"a" "process" .* is a path/, /"start" holds --model — REFUSING/, /"start" holds --yolo — REFUSING/, /"a" "instructions" .* is not a file inside/,
			/"b" "process" .* is a host's already/, /"b" "start" must be a list/, /"b" "instructions" must name/, /"c" "process" .* is a shell or a runtime/, /"start" holds --dangerously-skip-permissions/, /"c" has "more"/, /"d" "start" must be a list/,
			/"e" "process" is the one of "d" already/, /"e" "instructions" .* is not a file inside/, /"f" is 5, not/, /"c": no agent runs it/],
		control: { moved: "every entry is whole", config: { leader: "leader", agents: AGENTS, program: { app: "a", gem: "b" }, programs: { a: entry("a", "AGENTS.md"), b: entry("b", "sub/B.md") } }, never: [/"programs"/, /"program"/] },
	}),
	K("config: a program nobody declares", {
		config: { ...CFG, program: { gem: "gemeni" } }, steps: [person("config")],
		shows: [/"claude", "codex" or a name of "programs"/, /"gemini": no agent runs it/],
		control: { moved: "the name is spelt", config: CFG, never: [/gemeni/, /no agent runs it/] },
	}),
	K("config: a level-0 agent cannot be reopened", {
		config: { ...CFG, caps: { windows: 3 }, reopen: { gem: { model: "opus", effort: "high", say: "read" } } }, steps: [person("config")],
		shows: [/"reopen" "gem": 'gem' runs gemini, level 0: it cannot be reopened/],
		control: { moved: "gem runs the default program", config: { ...PLAIN, caps: { windows: 3 }, reopen: { gem: { model: "opus", effort: "high", say: "read" } } }, never: [/cannot be reopened/] },
	}),
	K("config: programs is a key that is read", {
		config: { ...CFG, progams: 1 }, steps: [person("config")],
		shows: [/"progams": no tool reads this key, .*, box, programs\)/],
		control: { moved: "no programs in the config", config: { ...PLAIN, progams: 1 }, shows: [/"progams": no tool reads this key/], never: [/box, programs/] },
	}),
	// ── who is calling: the callers ────────────────────────────────────────────────────────────────────────────────
	K("caller: the host's session", {
		steps: [by("claude").at("comm", "whoami"), by("claude").at(...SEND("app"))],
		shows: [/^leader$/m, /✓ leader → app/],
		control: { moved: "the program above is gemini", steps: [by("gemini").at("comm", "whoami"), by("gemini").at(...SEND("app"))], shows: [/run by gemini \(process <P\d> above this command\), and was taken for 'leader' \(by its folder\), which runs claude: it is nobody on this bus/], never: [/✓/] },
	}),
	K("caller: a declared program", {
		steps: [by("gemini").in("gem", "comm", "whoami"), by("gemini").in("gem", ...SEND("leader"))],
		shows: [/^gem$/m, /✓ gem → leader/],
		control: { moved: "the same program in the leader's folder", steps: [by("gemini").at("comm", "whoami"), by("gemini").at(...SEND("app"))], shows: [/run by gemini .* taken for 'leader'/, /add to \.comm\/config\.json: "program": \{"leader": "gemini"\}\./], never: [/✓/] },
	}),
	K("caller: a program known and not declared", {
		config: PLAIN, steps: [by("codex").at("comm", "whoami"), by("codex").at(...SEND("app"))],
		shows: [/run by codex .* taken for 'leader' \(by its folder\), which runs claude/, /add to \.comm\/config\.json: "programs": \{"codex": \{"process": "codex", "start": \["codex"\], "instructions": "AGENTS\.md"\}\}, "program": \{"leader": "codex"\}\./],
		never: [/✓/],
		control: { moved: "the suggested line is added", config: { ...PLAIN, programs: { codex: entry("codex", "AGENTS.md") }, program: { leader: "codex" } }, shows: [/^leader$/m, /✓ leader → app/], never: [/nobody/] },
	}),
	K("caller: a person", {
		config: PLAIN, steps: [person("comm", "whoami"), person(...SEND("app"))],
		shows: [/^leader$/m, /✓ leader → app/],
		control: { moved: "a codex is above", steps: [by("codex").at("comm", "whoami"), by("codex").at(...SEND("app"))], shows: [/nobody on this bus/], never: [/✓/] },
	}),
	K("caller: nested, gemini under claude", {
		steps: [by("claude", "gemini").at("comm", "whoami"), by("claude", "gemini").in("gem", "comm", "whoami")],
		shows: [/run by gemini .* taken for 'leader'/, /^gem$/m],
		control: { moved: "the order: claude under gemini", steps: [by("gemini", "claude").at("comm", "whoami"), by("gemini", "claude").in("gem", "comm", "whoami")], shows: [/^leader$/m, /run by claude .* taken for 'gem' \(by its folder\), which runs gemini/] },
	}),
	K("caller: a sandbox that hides the program", {
		config: PLAIN, steps: [{ ...person("comm", "whoami"), env: { CODEX_THREAD_ID: "t" } }],
		shows: [/run by codex \(by CODEX_THREAD_ID in its environment\)/],
		control: { moved: "no mark", steps: [person("comm", "whoami")], shows: [/^leader$/m] },
	}),
	K("caller: a program two shells above", {
		config: PLAIN, steps: [by("codex", "helper", "helper").at("comm", "whoami")], shows: [/run by codex/],
		control: { moved: "no agent program among them", steps: [by("helper", "helper", "helper").at("comm", "whoami")], shows: [/^leader$/m] },
	}),
	K("caller: a process name with a word before it", {
		steps: [by("codex-helper").at("comm", "whoami")], shows: [/^leader$/m],
		control: { moved: "the name is the program's", steps: [by("codex").at("comm", "whoami")], shows: [/nobody/] },
	}),
	// ── who is calling: each tool ──────────────────────────────────────────────────────────────────────────────────
	K("nobody: inbox, dismiss and sent", {
		config: PLAIN, files: Object.fromEntries([mail("leader", "m.json", msg({ from: "app", to: "leader" }))]),
		steps: [by("codex").at("comm", "inbox"), by("codex").at("comm", "inbox", "leader"), by("codex").at("comm", "dismiss"), by("codex").at("comm", "dismiss", "leader", "--force"), by("codex").at("comm", "sent")],
		shows: [/nobody on this bus/],
		never: [/pending/, /dismissed/],
		control: { moved: "no agent program above", steps: [person("comm", "inbox"), person("comm", "dismiss")], shows: [/inbox 'leader': 1 pending/, /dismissed 1 message/], never: [/nobody/] },
	}),
	K("nobody: who and log only show", {
		config: PLAIN, steps: [by("codex").at("comm", "who"), by("codex").at("comm", "who", "--json"), by("codex").at("comm", "sent", "app"), by("codex").at("comm", "log")],
		shows: [/you: +nobody \(another program than the one 'leader' runs/, /"you": ?null/, /nothing sent by 'app'/],
		control: { moved: "a person asks", steps: [person("comm", "who"), person("comm", "who", "--json")], shows: [/you: +leader/, /"you": ?"leader"/], never: [/another program/] },
	}),
	K("nobody: by the variable", {
		config: PLAIN, steps: [{ ...by("codex").at("comm", "whoami"), env: { CLAUDE_COMM_AGENT: "app" } }],
		shows: [/taken for 'app' \(by CLAUDE_COMM_AGENT\), which runs claude/],
		control: { moved: "claude is above", steps: [{ ...by("claude").at("comm", "whoami"), env: { CLAUDE_COMM_AGENT: "app" } }], shows: [/^app$/m] },
	}),
	K("nobody: whoami of another folder", {
		steps: [by("gemini").in("gem", "comm", "whoami", "--agent-root", "../app")],
		shows: [/taken for 'app' \(by its folder\), which runs claude/],
		control: { moved: "its own folder", steps: [by("gemini").in("gem", "comm", "whoami", "--agent-root", ".")], shows: [/^gem$/m] },
	}),
	K("nobody: team", {
		config: { ...CFG, teams: { app: ["gem"] } }, steps: [by("codex").in("app", "team"), by("codex").in("app", "team", "--board"), by("codex").in("app", "team", "--withdraw", "gem")],
		shows: [/team: this command was run by codex .* taken for 'app'/],
		never: [/LEAD/],
		control: { moved: "claude is above", steps: [by("claude").in("app", "team")], shows: [/LEAD/], never: [/nobody/] },
	}),
	K("nobody: relay-guard", {
		steps: [by("codex").at("relay-guard")], shows: [/relay-guard: this command was run by codex/],
		control: { moved: "claude is above", steps: [by("claude").at("relay-guard")], never: [/nobody/] },
	}),
	// ── level 0 is served ──────────────────────────────────────────────────────────────────────────────────────────
	K("level 0: inbox, then its own dismissal by id", {
		files: FOR_GEM,
		steps: [by("gemini").in("gem", "comm", "inbox"), person("comm", "sent", "leader"), by("gemini").in("gem", "comm", "dismiss", "--id", "2026-05-28T10-00-00-000Z-abc123"), person("comm", "sent", "leader")],
		shows: [/inbox 'gem': 1 pending/, /done with it: {2}<BIN> comm dismiss gem --id /, /⧗ pending — 'gem' is level 0, no hook there: it lands when it reads its inbox/, /dismissed by hand by gem, whether it was read is not known/],
		never: [/NOT shown to the agent/, /node \.comm\/bin\/comm\.mjs dismiss/, /lands when relaunched/],
		control: { moved: "gem runs the default program", config: PLAIN, steps: [by("claude").in("gem", "comm", "inbox"), person("comm", "sent", "leader"), by("claude").in("gem", "comm", "dismiss", "--id", "2026-05-28T10-00-00-000Z-abc123"), person("comm", "sent", "leader")], shows: [/done with it: {2}node \.comm\/bin\/comm\.mjs dismiss gem --id /, /NOT shown to the agent/, /lands when relaunched/], never: [/by hand by/] },
	}),
	K("level 0: a dismissal of all keeps the hard words", {
		files: FOR_GEM, steps: [by("gemini").in("gem", "comm", "dismiss"), person("comm", "sent", "leader")],
		shows: [/NOT shown to the agent/], never: [/by hand by/],
		control: { moved: "by its id", steps: [by("gemini").in("gem", "comm", "dismiss", "--id", "2026-05-28T10-00-00-000Z-abc123"), person("comm", "sent", "leader")], shows: [/dismissed by hand by gem/], never: [/NOT shown/] },
	}),
	K("level 0: another's dismissal by id keeps the hard words", {
		files: FOR_GEM, steps: [person("comm", "dismiss", "gem", "--id", "2026-05-28T10-00-00-000Z-abc123", "--force"), person("comm", "sent", "leader")],
		shows: [/NOT shown to the agent/], never: [/by hand by/],
		control: { moved: "the agent itself", steps: [by("gemini").in("gem", "comm", "dismiss", "--id", "2026-05-28T10-00-00-000Z-abc123"), person("comm", "sent", "leader")], shows: [/dismissed by hand by gem/] },
	}),
	K("level 0: team serves it", {
		config: { ...CFG, teams: { gem: ["app"] } }, steps: [by("gemini").in("gem", "team")],
		shows: [/LEAD/],
		control: { moved: "a codex is above", steps: [by("codex").in("gem", "team")], shows: [/nobody on this bus/], never: [/LEAD/] },
	}),
	K("level 0: the board counts it as unknown, never idle", {
		config: { ...CFG, teams: { app: ["gem"] }, caps: { working: 1 } }, sessions: [GEM], steps: [person("team", "--board")],
		shows: [/gem · cannot say \(level 0\)/], never: [/gem · idle/i],
		control: { moved: "its process is not seen", sessions: [{ in: "gem", argv0: "/opt/x/other" }], never: [/cannot say/] },
	}),
	K("level 0: relay-due says why not", {
		files: { "gem/t.jsonl": "" }, steps: [person("relay-due", "gem", "gem/t.jsonl")],
		shows: [/level 0: no session of it can be read, so it cannot be relayed/],
		control: { moved: "gem runs the default program", config: PLAIN, never: [/level 0/] },
	}),
	// ── hooks: Copilot and Grok read the default host's hook files ────────────────────────────────────────────────
	K("hook: the agent's own declared program fires it", {
		files: FOR_GEM, steps: [by("gemini").in("gem", "hook", "stop", ".claude/stub.mjs"), by("gemini").in("gem", "hook", "session-start", ".claude/stub.mjs"), by("gemini").in("gem", "hook", "post-tool", ".claude/stub.mjs"), stdin(by("gemini").in("gem", "comm", "hook", "stop", "--agent-root", "."), {})],
		shows: [/'gem' runs gemini, level 0: no hook of the bus serves it, and its mail waits to be read by `inbox`, typed by the agent itself/, /\.comm\/inbox\/gem\/m\.json \(file\)/],
		never: [/"decision"/, /\.comm\/delivered\//],
		control: { moved: "gem runs the default program, and it fires it", config: PLAIN, steps: [by("claude").in("gem", "hook", "stop", ".claude/stub.mjs")], shows: [/"decision"/, /read it/] },
	}),
	K("hook: another program fires a claude agent's", {
		config: PLAIN, files: Object.fromEntries([mail("app", "m.json", msg())]),
		steps: [by("grok").in("app", "hook", "stop", ".claude/stub.mjs"), by("grok").in("app", "hook", "session-start", ".claude/stub.mjs"), stdin(by("grok").in("app", "comm", "hook", "stop", "--agent-root", "."), {})],
		shows: [/run by grok .* taken for 'app'/], never: [/"decision"/],
		control: { moved: "claude fires it", steps: [by("claude").in("app", "hook", "stop", ".claude/stub.mjs")], shows: [/"decision"/, /read it/], never: [/nobody/] },
	}),
	K("hook: claude in a declared agent's folder", {
		files: FOR_GEM, steps: [stdin(by("claude").in("gem", "hook", "session-start", ".claude/stub.mjs"), { hook_event_name: "SessionStart", session_id: "s" }), by("claude").in("gem", "hook", "stop", ".claude/stub.mjs")],
		shows: [/additionalContext.*run by claude .* taken for 'gem' \(by its folder\), which runs gemini/],
		never: [/"decision"/],
		control: { moved: "gem runs the default program", config: PLAIN, shows: [/read it/], never: [/nobody/] },
	}),
	// ── the bridge of exchange/codex/bridge: a service, with the variable set ─────────────────────────────────────
	K("the bridge: a service that sends and takes the mail", {
		config: { leader: "leader", agents: { leader: ".", gpt: "gpt" }, programs: { codex: entry("codex", "AGENTS.md") }, program: { gpt: "codex" } },
		files: { "gpt/R.md": "gpt's\n", "gpt/.claude/comm-hook.mjs": "", ...Object.fromEntries([mail("gpt", "m.json", msg({ to: "gpt", refPath: "gpt/R.md" }))]) },
		steps: [
			{ ...person("comm", "send", "leader", "--ref", "R.md", "--note", "from the bridge"), in: "gpt", env: { CLAUDE_COMM_AGENT: "gpt" } },
			{ ...person("hook", "stop", ".claude/comm-hook.mjs"), in: "gpt", env: { CLAUDE_COMM_AGENT: "gpt" }, stdin: { hook_event_name: "Stop", session_id: "t", cwd: "$D/gpt", stop_hook_active: false } },
		],
		shows: [/✓ gpt → leader/, /"decision": ?"block"/, /read it/], never: [/nobody/],
		control: {
			moved: "a gemini is above the service", steps: [
				{ ...by("gemini").in("gpt", "comm", "send", "leader", "--ref", "R.md", "--note", "from the bridge"), env: { CLAUDE_COMM_AGENT: "gpt" } },
				{ ...by("gemini").in("gpt", "hook", "stop", ".claude/comm-hook.mjs"), env: { CLAUDE_COMM_AGENT: "gpt" } },
			], shows: [/run by gemini .* taken for 'gpt' \(by CLAUDE_COMM_AGENT\), which runs codex/], never: [/✓/, /"decision"/],
		},
	}),
]

// ── playing ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const KEPT = /^(\.comm\/(inbox|delivered|asked)\/.*|\.comm\/log\.jsonl|\.run\/.*)$/
// Only normalize the exact line for the message written by this step, in the test's UTC zone.
const minute = (iso) => iso.slice(5, 16).replace("T", " ")
function current(iso, begin, end) {
	const t = Date.parse(iso)
	return t >= begin && t <= end && new Date(t).toISOString() === iso
}
function doneLine(body, m, begin, end) {
	if (!m || m.from !== "gem" || m.to !== "leader" || m.kind !== "done" || m.refPath !== "gem/R.md" || !current(m.ts, begin, end)) return body
	const line = "   done " + minute(m.ts) + " → leader: gem/R.md"
	return body.split("\n").map((s) => s === line ? "   done <SENT> → leader: gem/R.md" : s).join("\n")
}
function boardCheck(D) {
	let message, since
	return (s, r, begin, end) => {
		if (s.args?.join(" ") === SEND("leader").join(" ") && r.status === "0") {
			const dir = join(D, ".comm/inbox/leader"), names = readdirSync(dir)
			if (names.length === 1) message = [JSON.parse(readFileSync(join(dir, names[0]), "utf8")), begin, end]
		}
		if (s.args?.join(" ") !== "team --board") return
		const path = join(D, ".comm/board/gem")
		let body = Buffer.from(r.stdout, "latin1").toString("utf8")
		if (since) body = body.replace("board for 'gem' - since your last look, " + minute(since) + "\n", "board for 'gem' - since your last look, <LOOK>\n")
		else if (message) body = doneLine(body, ...message)
		r.stdout = Buffer.from(body).toString("latin1")
		if (existsSync(path)) {
			since = readFileSync(path, "utf8")
			if (!current(since, begin, end)) throw new Error("board receipt outside its step")
		}
	}
}

// Keep the old pins for mail, plus every other change in the project and beside it.
function effects(before, after) {
	const old = new Map(before.map((p) => [p.name, p]))
	const out = [], label = (p) => p.name.startsWith("p/") ? p.name.slice(2) : "~/" + p.name
	for (const p of after) {
		const prev = old.get(p.name), name = label(p)
		old.delete(p.name)
		if (!KEPT.test(name) && (prev?.kind !== p.kind || prev.body !== p.body)) out.push({ ...p, name })
	}
	for (const p of old.values()) out.push({ name: label(p), kind: "removed", body: "" })
	return out
}
function said(bin, sc, probe) {
	const base = realpathSync(mkdtempSync(join(tmpdir(), "comm-level0-")))
	try {
		const T = mkdtempSync(join(base, "case-")), scratch = mkdtempSync(join(base, "tools-"))
		const k = { T, scratch, D: join(T, "p"), H: join(T, "home") }
		let before
		const side = { cmd: [bin], env: { TOOLBOX_BIN: join(PKG, "bin") }, port: true, line: (args) => [bin, ...args],
			probe: [probe, "team", "probe"], ready: () => { before = snapshot(T) }, after: sc.board ? boardCheck(k.D) : undefined }
		const run = play(k, sc, side)
		const delta = effects(before, snapshot(T))
		const smooth = (t) => t.replaceAll(bin, "<BIN>").replaceAll(k.D, "$D").replaceAll(k.H, "$H").replace(/written (?:just now|\d+ (?:s|min|h|d) ago)/g, "written <AGO>")
			.replace(/(?:\\n|\n)+claude-comm: git could not be asked[^\n]*?the question is unanswered\./g, "")
		const mail = run.files.filter((p) => KEPT.test(p.name))
		const files = [...mail, ...delta.filter((p) => !p.name.startsWith("~/"))]
		const lines = normalized({ ...run, files }, smooth)
		const extra = lines.splice(run.out.length + mail.length)
		extra.push(...delta.filter((p) => p.name.startsWith("~/")))
		const words = (p) => p.name + (p.kind === "file" ? " (file)" : "") + ": " + Buffer.from(p.body, "latin1").toString("utf8")
		return [...lines.map(words), ...extra.map((p) => JSON.stringify([p.kind, p.name, p.body]))]
	} finally { removeAll(base) }
}
const withoutLabels = (lines) => lines.map((l) => l.replace(/^step \d+ \(.*?\) (exit|stdout|stderr): /, "$1: "))
const holds = (lines, sc) => {
	// of a step, what it said alone (its name holds the command's words); of a file, its name too
	const text = lines.map((l) => l.startsWith("step ") ? l.slice(l.indexOf(": ") + 2) : l).join("\n")
	return [...(sc.shows ?? []).filter((re) => !re.test(text)).map((re) => `does not show ${re}`), ...(sc.never ?? []).filter((re) => re.test(text)).map((re) => `shows ${re}, which it must never`)]
}
const first = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i === a.length && i === b.length ? null : `line ${i + 1}: expected ${clip(b[i] ?? "(nothing)")}, got ${clip(a[i] ?? "(nothing)")}` }

/** [{ name, faults }] of the cases whose name holds `only`. `pin`: what is said is written as what is expected. */
function playCases(bin, only = "", pin = false, probe = testBuild()) {
	const expected = JSON.parse(readFileSync(EXPECTED, "utf8"))
	if (pin && (!expected[only] || !CASES.some((c) => c.name === only))) throw new Error("--pin requires one existing reviewed case by exact title")
	const rows = CASES.filter((c) => pin ? c.name === only : c.name.includes(only)).map((c) => {
		const { control, ...main } = c, moved = { ...main, shows: [], never: [], ...control, files: { ...main.files, ...control.files } }
		const got = { main: said(bin, main, probe), control: said(bin, moved, probe) }
		const faults = [...holds(got.main, main), ...holds(got.control, moved).map((f) => `control (${control.moved}): ${f}`)]
		// a control whose output is the case's own has moved nothing
		if (!first(withoutLabels(got.main), withoutLabels(got.control))) faults.push(`control (${control.moved}): the same output as the case`)
		if (pin) expected[c.name] = got
		else for (const side of ["main", "control"]) {
			const d = first(got[side], expected[c.name]?.[side] ?? [])
			if (d) faults.push(`${side === "main" ? "" : "control: "}${d}`)
		}
		return { name: c.name, faults, got }
	})
	if (pin && rows.every((r) => !r.faults.length)) writeFileSync(EXPECTED, `${JSON.stringify(Object.fromEntries(CASES.flatMap((c) => expected[c.name] ? [[c.name, expected[c.name]]] : [])), null, "\t")}\n`)
	return rows
}

export const own = { word: "level0", play: playCases,
	needsProbe: (only) => CASES.some((c) => c.name.includes(only) && [...c.steps, ...(c.control.steps ?? [])].some((s) => s.probe)) }
