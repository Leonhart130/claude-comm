/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox launch` against bin/launch.mjs: every refusal before anything is
 * opened, what is printed, the words given to the terminal to the last one and in order (the stand-in `kitten` keeps
 * them in .kitty/calls, which is compared), and what follows an opening. Arms of test/attack.mjs: exchange/rust/p8/arms/P5.tsv.
 */
import { join, dirname } from "node:path"
import { mkdirSync, writeFileSync, symlinkSync, chmodSync, rmSync } from "node:fs"
import { S } from "./core.mjs"
import { ENV, stubs, listing, kitty, SOCK, portLine, orphan, reap, byAlone, control, smooth, instant, said } from "./p5-world.mjs"

const AGENTS = { leader: ".", app: "app", web: "web" }
const CFG = { leader: "leader", agents: AGENTS }
const cfg = (more = {}) => ({ ...CFG, ...more })
const TIER = ["--model", "sonnet", "--effort", "high"]
const L = (more = []) => ["app", ...TIER, ...more]
const OS = ["--os-window"], MIN = ["--os-window", "--minimized"]
const launch = (name, sc) => S(name, { config: CFG, env: ENV, ...sc, files: { ...stubs(sc.stubs), ...sc.files } })
const one = (name, args, sc = {}) => launch(name, { ...sc, steps: [...(sc.before ?? []), { args, ...sc.step }] })

const write = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)) }
/** The registry's entry of stand-in `i`, as its start hook writes it. */
const registered = (i, agent) => ({ do: (D, { pids, ticks, boot }) => write(D, `.run/claude-comm/sessions/${pids[i]}.json`,
	{ v: 1, pid: pids[i], start: Number(ticks[i]), boot, transcript: `/t/${i}.jsonl`, agent, source: "startup", at: "2026-05-28T10:00:00.000Z" }) })

// the window a launch is asked from: its shell is the asking session
const MINE = { id: 5, tab: 10, shell: "__ME__" }
const NEW = { id: 77, tab: 10, shell: 4, vars: {} }
const MARKED = { ...NEW, vars: { CLAUDE_COMM_LAUNCHED: "app" } }
const opens = (wins = [NEW], marked = [MARKED]) => [listing([MINE]), listing([MINE, ...wins], "ls.launched"), listing([MINE, ...marked], "ls.marked")]
// no window of these holds whoever asks: the session above the judge is a real one, and must find itself nowhere
const elsewhere = () => [listing([{ id: 5, shell: 4 }]), listing([{ id: 5, shell: 4 }, NEW], "ls.launched"), listing([{ id: 5, shell: 4 }, MARKED], "ls.marked")]
const inWindow = (name, args, sc = {}) => launch(name, { ...sc, steps: [...(sc.before ?? opens()), { args, under: 1, ...sc.step }] })

/** A usage reading of this moment, `week` percent of the week used. */
const reading = (week, minutes = 0, patch = {}) => {
	const time = instant()
	return { do: (D) => { mkdirSync(join(D, ".run", "claude-comm"), { recursive: true }); writeFileSync(join(D, ".run", "claude-comm", "usage.json"), JSON.stringify({ v: 1, at: time(D) - minutes * 60_000, five_hour: { pct: 1, resets_at: 4102444800 }, seven_day: { pct: week, resets_at: 4102444800, ...patch } })) } }
}
const SCENARIOS = [
	// ── the command line ─────────────────────────────────────────────────────────────────────────────────────────────
	one("help", ["--help"]),
	one("help among other words", ["app", "--help", "--nope"]),
	one("an unknown flag", L(["--nope"]), { shows: [/unknown flag --nope/] }),
	one("a dash that is no dash", ["app", "–model", "sonnet"], { shows: [/an en dash/] }),
	one("two bare words", ["app", "web", ...TIER], { shows: [/unexpected argument web/] }),
	one("minimized with no window of its own", L(["--minimized"]), { shows: [/applies to --os-window only/] }),
	one("no prompt after the flag", L(["--prompt"]), { shows: [/A bare --prompt/] }),
	one("a prompt that is a flag", L(["--prompt", "-p"]), { shows: [/read by claude as a FLAG/] }),
	one("a prompt that is a bullet", L(["--prompt", "- read it"]), { shows: [/read by claude as a FLAG/] }),
	one("an empty prompt", L(["--prompt", "", "--print", ...OS])),
	one("no agent", [...TIER], { shows: [/usage: launch.mjs/] }),
	one("nothing at all", [], { shows: [/usage: launch.mjs/] }),
	one("no project above here", L(), { config: null, shows: [/not a bus project/] }),
	one("a config that is not JSON", L(), { config: "{", shows: [/cannot be used/] }),
	one("a config with no agents", L(), { config: { leader: "x" }, shows: [/cannot be used/] }),
	one("an agent not on the roster", ["db", ...TIER], { shows: [/unknown agent 'db'/] }),
	one("an agent with an empty folder", L(), { config: cfg({ agents: { ...AGENTS, app: "" } }), shows: [/unknown agent 'app'/] }),
	one("an agent of another program", L(), { config: cfg({ program: { app: "codex" } }), shows: [/runs on codex/] }),
	one("a program that cannot be read", L(), { config: cfg({ program: { app: 5 } }), shows: [/Fix "program"/] }),

	// ── the tier: required, validated, never passed through ──────────────────────────────────────────────────────────
	one("no tier", ["app"], { shows: [/no --model and no --effort/, /REFUSING. Type:/] }),
	one("no effort", ["app", "--model", "sonnet"], { shows: [/no --effort:/] }),
	one("no model", ["app", "--effort", "high", "--prompt", "x"], { shows: [/no --model:/] }),
	one("a model that is a flag", ["app", "--model", "--print", "--effort", "high"], { shows: [/is not a model name/, /as a FLAG/] }),
	one("a model that is none", ["app", "--model", "gpt", "--effort", "high"], { shows: [/is not a model name/] }),
	one("an empty model", ["app", "--model", "", "--effort", "high"], { shows: [/is not a model name/] }),
	one("an effort that is none", ["app", "--model", "sonnet", "--effort", "huge"], { shows: [/is not an effort level/] }),
	one("a tier asked from a folder of the project", ["app"], { step: { in: "web" }, shows: [/REFUSING. Type:/] }),

	// ── the config's own word on the launch ──────────────────────────────────────────────────────────────────────────
	one("launch arguments that widen its rights", L(["--print", ...OS]), { config: cfg({ launch: { app: { args: ["--permission-mode=bypass"] } } }), shows: [/REFUSING/] }),
	one("launch arguments that are no list", L(["--print", ...OS]), { config: cfg({ launch: { app: { args: "x" } } }), shows: [/list of non-empty strings/] }),
	one("a launch key misspelt", L(["--print", ...OS]), { config: cfg({ launch: { app: { arg: [] } } }), shows: [/only "args" and "env"/] }),
	one("an environment that sets PATH", L(["--print", ...OS]), { config: cfg({ launch: { app: { env: { PATH: "/x" } } } }), shows: [/REFUSING/] }),
	one("the project's arguments and environment, before the tier", L(["--prompt", "read the brief", "--print", ...OS]),
		{ config: cfg({ launch: { app: { args: ["--chrome", "--add-dir", "/tmp/x"], env: { FOO: "a b", BAR: "" } } } }), shows: [/"--chrome"/] }),
	one("an entry of another agent's, broken, costs this one nothing", L(["--print", ...OS]), { config: cfg({ launch: { web: { args: "x" } } }) }),

	// ── teams: the leader or a chief ─────────────────────────────────────────────────────────────────────────────────
	launch("a team's own folder may not launch another", { config: cfg({ teams: { app: ["web"] } }), steps: [byAlone(L(["--print", ...OS]), { in: "web" })] }),
	one("teams that are ignored", L(["--print", ...OS]), { config: cfg({ teams: { ghost: ["app"] } }), shows: [/"teams" is IGNORED/] }),

	// ── already running, and the inbox ───────────────────────────────────────────────────────────────────────────────
	launch("a second session of one identity is refused", { sessions: [{ in: "app" }], steps: [registered(0, "app"), { args: L([...OS, "--print"]) }], shows: [/already running/] }),
	launch("another agent running is not this one", { sessions: [{ in: "web" }], steps: [registered(0, "web"), { args: L([...OS, "--print"]) }], shows: [/"argv"/] }),
	launch("an agent whose name a pattern would read is looked for as a pattern", { config: cfg({ agents: { ...AGENTS, "a.p": "app" } }), sessions: [{ in: "app" }],
		steps: [registered(0, "app"), { args: ["a.p", ...TIER, ...OS, "--print"] }], shows: [/already running/] }),
	launch("an agent whose name is no pattern", { config: cfg({ agents: { ...AGENTS, "a(": "app" } }), steps: [{ args: ["a(", ...TIER, ...OS, "--print"] }], shows: [/Invalid regular expression/] }),
	one("an inbox that cannot be read", L(), { files: { ".comm/inbox/app": "a file where the folder goes" }, shows: [/its inbox .comm\/inbox\/app cannot be read/] }),

	// ── caps and the usage threshold ─────────────────────────────────────────────────────────────────────────────────
	one("caps that cannot be read", L(["--print", ...OS]), { config: cfg({ caps: { windows: "two" } }), shows: [/a cap that cannot be read is no cap/] }),
	launch("past the caps nothing is opened", { config: cfg({ caps: { windows: 1 } }), steps: [orphan("web"), { args: L([...OS, "--print"]) }, reap()], shows: [/past this project's "caps"/] }),
	one("room left under the caps", L(["--print", ...OS]), { config: cfg({ caps: { windows: 3, working: 2 } }), shows: [/"argv"/] }),
	one("a threshold with no reading", L(["--print", ...OS]), { config: cfg({ usage: { refuse: true, statusLine: true, week: 90 } }), shows: [/no usage reading/] }),
	one("a threshold that cannot be read", L(["--print", ...OS]), { config: cfg({ usage: { refuse: true, statusLine: true, week: "x" } }), shows: [/a threshold that cannot be read is no threshold/] }),

	// ── reopen: the declaration is the authority ─────────────────────────────────────────────────────────────────────
	one("a reopening of one not declared", L([...MIN, "--reopen"]), { shows: [/not declared in "reopen"/] }),
	one("a reopening that is not the entry", L([...MIN, "--reopen", "--prompt", "x"]), { config: cfg({ caps: { windows: 3 }, reopen: { app: { model: "sonnet", effort: "high", say: "y" } } }), shows: [/opens exactly the "reopen" entry/] }),
	one("a reopening with nothing asking", L([...MIN, "--reopen", "--prompt", "y"]), { config: cfg({ caps: { windows: 3 }, reopen: { app: { model: "sonnet", effort: "high", say: "y" } } }), shows: [/nothing waiting for 'app' asks for anything/] }),
	one("a reopening by hand, outside reopen's lock", L([...MIN, "--reopen", "--prompt", "y"]),
		{ config: cfg({ caps: { windows: 3 }, reopen: { app: { model: "sonnet", effort: "high", say: "y" } } }), files: { ".comm/inbox/app/2026-05-28T10-00-00-000Z-abc123.json": { id: "2026-05-28T10-00-00-000Z-abc123", from: "leader", to: "app", kind: "nudge", ref: "R.md", refPath: "R.md", note: "read it", ts: "2026-05-28T10:00:00.000Z", to_state: "idle" } }, shows: [/reopen.mjs's own step/] }),
	one("reopen with no caps", L([...MIN, "--reopen", "--prompt", "y"]), { config: cfg({ reopen: { app: { model: "sonnet", effort: "high", say: "y" } } }), shows: [/REFUSING --reopen/] }),

	// ── flags with no value, and the usage threshold ────────────────────────────────────────────────────────────────
	one("an effort flag with no value", ["app", "--model", "sonnet", "--effort"], { shows: [/--effort "" is not an effort level/] }),
	one("a flag where a value is due", ["app", "--effort", "--model", "sonnet"], { shows: [/as a FLAG/] }),
	one("a long dash that is no dash", ["app", "—model", "sonnet"], { shows: [/an em dash/] }),
	one("a threshold that only warns refuses no launch", L(["--print", ...OS]), { config: cfg({ usage: { week: 80 } }), shows: [/"argv"/] }),
	one("a threshold that cannot be read, with no refusal asked, refuses no launch", L(["--print", ...OS]), { config: cfg({ usage: { week: "much" } }), shows: [/"argv"/] }),
	launch("past the usage threshold nothing is opened", { config: cfg({ usage: { refuse: true, statusLine: true, week: 80 } }), steps: [reading(95), { args: L(["--print", ...OS]) }], shows: [/the week is at 95 %/] }),
	inWindow("under the threshold the usage figures are said", L(), { config: cfg({ usage: { refuse: true, statusLine: true, week: 80 } }), before: [reading(20), ...opens()], shows: [/usage: /] }),
	one("a reopening whose inbox cannot be read", L([...MIN, "--reopen", "--prompt", "y"]), { config: cfg({ caps: { windows: 3 }, reopen: { app: { model: "sonnet", effort: "high", say: "y" } } }), files: { ".comm/inbox/app": "a file" }, shows: [/could not be read/] }),
	inWindow("a launch lock that cannot be taken", L(), { config: cfg({ caps: { windows: 5 } }), files: { ".comm/launch.lock/held": "" }, shows: [/launch lock cannot be taken|held this project's lock/] }),
	// ── the programs, found ──────────────────────────────────────────────────────────────────────────────────────────
	one("no agent program to be found", L(), { stubs: { claude: false }, shows: [/cannot resolve 'claude'/] }),
	one("a program that may not be run is no program", L(), { stubs: { claude: false }, files: { ".bin/claude": { mode: 0o644, content: "x" } }, shows: [/cannot resolve 'claude'/] }),
	one("no folder, no window", ["db", ...TIER], { config: cfg({ agents: { ...AGENTS, db: "db" } }), shows: [/does not exist/] }),

	// ── what would be done: --print ──────────────────────────────────────────────────────────────────────────────────
	one("print: a separate window, no session to ask from", L(["--print", ...OS]), { shows: [/"type": "os-window"/, /NO --prompt/] }),
	one("print: minimized, with its first turn", L(["--prompt", "read 'x' now", "--print", ...MIN]), { shows: [/--os-window-state=minimized/] }),
	inWindow("print: a pane beside the caller's window, in its tab, whatever has the focus", L(["--print"]), { shows: [/--next-to/, /"--to"/] }),
	inWindow("print: a separate window asked from a window is its server's", L(["--print", ...MIN]), { shows: [/"--to"/] }),
	one("a pane is refused where no window is the caller's, with the command to type", L(["--prompt", "read 'x' now"]), { shows: [/REFUSING to split/, /--os-window --minimized/] }),
	inWindow("a session another started has no window to split", L(["--print"]), { step: { under: 2 }, before: [listing([{ id: 5, shell: "__ABOVE__", fg: ["__ABOVE__"] }])], shows: [/REFUSING to split/] }),

	// ── the opening itself ───────────────────────────────────────────────────────────────────────────────────────────
	inWindow("a marked pane beside the caller, its first turn passed", L(["--prompt", "read the brief, then report"]), { shows: [/✓ launched 'app'/, /marked CLAUDE_COMM_LAUNCHED=app/, /verified after the fact/] }),
	inWindow("no first turn: said at the launch", L(), { shows: [/NO --prompt/] }),
	inWindow("a long first turn is shown cut", L(["--prompt", "p".repeat(80)]), { shows: [/first turn: "p{57}\.\.\."/] }),
	inWindow("a separate window, minimized", L([...MIN]), { shows: [/window: 77 \(os-window\)/] }),
	inWindow("the pane lands in another tab", L(), { before: [listing([MINE]), listing([MINE, { ...NEW, tab: 11 }], "ls.launched"), listing([MINE, { ...MARKED, tab: 11 }], "ls.marked")], shows: [/NOT the caller's tab/] }),
	one("no window to ask from and no server named", L([...OS]), { before: elsewhere(), shows: [/instance unconfirmed/] }),
	inWindow("the terminal refuses", L(), { before: [...opens(), kitty("launch.exit", "1"), kitty("launch.err", "no such tab\n")], shows: [/kitten @ launch failed \(exit 1\): no such tab/] }),
	inWindow("no window id returned", L(), { before: [...opens(), kitty("launch.id", "nope\n")], shows: [/returned no window id/] }),
	inWindow("a window id that is no whole number", L(), { before: [...opens(), kitty("launch.id", "7.5\n")], shows: [/returned no window id/] }),
	inWindow("the window said and not there", L(), { before: [listing([MINE])], shows: [/said window 77, and no such window is there/] }),
	inWindow("the mark fails: said, the session is up", L(), { before: [...opens(), kitty("mark.exit", "1"), kitty("mark.err", "denied\n")], shows: [/NOT marked \(denied\)/] }),
	inWindow("the mark exits 0 and marks nothing", L(), { before: [listing([MINE]), listing([MINE, NEW], "ls.launched")], shows: [/exited 0 and the variable is not on the window/] }),
	inWindow("another tier is passed exactly too", ["app", "--model", "claude-opus-4-1", "--effort", "xhigh", "--prompt", "go"], { shows: [/--model claude-opus-4-1 --effort xhigh/] }),
	inWindow("a server named by the environment and no caller window: the id is confirmed there", L([...OS]), { step: { env: { KITTY_LISTEN_ON: `unix:${SOCK}` } }, before: [listing([{ id: 5, shell: 4 }]), listing([{ id: 5, shell: 4 }, NEW], "ls.launched"), listing([{ id: 5, shell: 4 }, MARKED], "ls.marked")], shows: [/window: 77 \(os-window\)\n/] }),
	one("a window of that id on another server is not the one", L([...OS]), { step: { env: { KITTY_LISTEN_ON: "unix:/tmp/kitty-9" } }, before: elsewhere(), shows: [/no such window is there/] }),
	inWindow("one launch at a time under caps, and what they counted", L(), { config: cfg({ caps: { windows: 5 } }), shows: [/caps:   windows 0\/5, before this one/] }),
	launch("a chief's launch with a first turn opens a request", { config: cfg({ teams: { web: ["app"] } }), steps: [...opens(), byAlone(["app", ...TIER, "--prompt", "do it"], { in: "web" }), said("ran.txt")], shows: [/now owes 'web' its/] }),
	// A threshold applies at equality, and a number is not proof of a current reading.
	...[["exactly reached", 80, 0, {}, /the week is at 80 %/],
		["stale", 12, 31, {}, /31 min old/],
		["from the future", 12, -3, {}, /3 min ahead/],
		["before reset", 12, 0, { resets_at: 1700000000 }, /from before its reset/],
		["missing a week", null, 0, {}, /does not hold week/],
	].map(([label, week, minutes, patch, why]) => launch("refusal with a reading " + label, {
		config: cfg({ usage: { refuse: true, statusLine: true, week: 80 } }), steps: [reading(week, minutes, patch), { args: L(["--print", ...OS]) }], shows: [why],
	})),
	inWindow("zero is no window identifier", L(), { before: [...opens(), kitty("launch.id", "0\n")], shows: [/returned no window id/] }),
	inWindow("a mark with the wrong name cannot authorise a close", L(), {
		before: opens([NEW], [{ ...NEW, vars: { CLAUDE_COMM_LAUNCHED: "web" } }]), shows: [/NOT marked .*variable is not on the window/],
	}),
	inWindow("the mark failed without a diagnostic", L(), { before: [...opens(), kitty("mark.exit", "7")], shows: [/NOT marked \(exit 7\)/] }),
	inWindow("the first read after launch misses the window and the next finds it", L(), {
		before: [listing([MINE]), listing([MINE, NEW], "later"), listing([MINE, MARKED], "ls.marked"),
			kitty("launch.sh", ': > "$K/launched"\n'), kitty("ls.sh", 'if [ -f "$K/launched" ]; then mv "$K/later" "$K/ls.json"; rm "$K/launched"; fi\n')],
		shows: [/window: 77 \(split\) in this tab/],
	}),
	inWindow("a different focused window cannot change the split target", L(["--print"]), {
		before: [listing([{ id: 9, tab: 90, shell: 4, focus: true }, MINE])],
		shows: [/"--match",\s*"window_id:5",\s*"--next-to",\s*"id:5"/, /"--keep-focus"/],
	}),
]

const CONTROLS = [
	{ name: "a program that drops the last word given to the terminal", scenario: "a marked pane beside the caller, its first turn passed",
		body: control(`"$REAL" "$@"; r=$?; [ -f "$JUDGE_DIR/.kitty/calls" ] && sed -i 's/ \\[read the brief, then report\\]//' "$JUDGE_DIR/.kitty/calls"; exit $r`), red: /calls/ },
	{ name: "a program that exits 0 where it refused", scenario: "no tier", body: control(`"$REAL" "$@"; exit 0`), red: /exit/ },
	{ name: "a program that opens before refusing", scenario: "an agent not on the roster", body: control(`"$kit" @ launch x >/dev/null 2>&1; exec "$REAL" "$@"`), red: /calls/ },
]

// the stand-in build is the command line's too: it alone reads the sockets the judge names
export const tool = {
	word: "launch", script: "launch.mjs", reads: () => false, portLine: portLine("launch"),
	coverControl: "the mark fails: said, the session is up", scenarios: SCENARIOS, controls: CONTROLS,
	smooth: (t, run, name) => {
		if (name?.endsWith(" stderr") && t.includes("REFUSING to split:") && !run.pids.length)
			t = t.replace(/\(pid ([1-9]\d{1,6}) is in no kitty window/, (all, id) => +id <= 4194304 ? "(pid <asker> is in no kitty window" : all)
		return smooth(t, run, name)
	},
}
