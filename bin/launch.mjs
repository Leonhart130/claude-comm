#!/usr/bin/env node
/**
 * Claude Toolbox LAUNCH — start an agent's session, or REFUSE. Never both.
 *
 *   node bin/launch.mjs <agent> --model <m> --effort <e> [--prompt "<first turn>"]     a pane beside YOUR window; refused if none
 *   node bin/launch.mjs <agent> --model <m> --effort <e> ... --print                   the launch it would make; nothing launched
 *   node bin/launch.mjs <agent> --model <m> --effort <e> ... --os-window [--minimized]  a separate OS window (minimized: out of view)
 *   node bin/launch.mjs <agent> --reopen --model <m> --effort <e> --prompt "<say>" --os-window --minimized   what reopen.mjs runs: exactly a "reopen" entry, for mail that asks
 *
 *   With "teams" in .comm/config.json only the leader or a chief of <agent> may launch it (a plain shell, with no session: as without).
 *   With "caps" it refuses past any of them, and the refusal gives the numbers (bin/team.mjs). A --prompt opens a request: the agent's `done` to you closes it, or your `team.mjs --withdraw <agent>`.
 *   With "usage": {"refuse": true} it refuses an agent at its threshold, or with no reading under 30 min old (bin/usage.mjs). No flag passes it: change the threshold.
 *
 *   .comm/config.json  "launch": {"<agent>": {"args": ["--channels", "plugin:telegram@claude-plugins-official"],
 *                                             "env": {"TELEGRAM_STATE_DIR": "/a/folder/of/its/own"}}}
 *                      more for that agent's `claude`, from this file alone, never from a message: "args" go BEFORE
 *                      --model, "env" into its environment. Refused: --model, --effort, -p/--print (each launch's
 *                      own), a flag that widens permissions, PATH and CLAUDE_COMM_* (its hooks and its name).
 *
 * WHY THIS REFUSES INSTEAD OF TRYING. `kitten @ launch` starts the child from the
 * KITTY process, so the child inherits kitty's environment — and kitty here was
 * started from a .desktop file, where nvm has never been on PATH. The session comes
 * up, returns a window id, looks completely normal, and every hook in it is dead: no
 * bus, no ledger, no registry entry, no mail at any turn boundary. That is the exact
 * silent no-op this project keeps paying for, raised to the level of a whole agent.
 * FINDINGS.md#hookless-launch.
 *
 * The published fix used to say "launch through a login shell". It is FALSE on this
 * box — nvm is loaded from ~/.zshrc, which a login shell never reads — and worse, it
 * is a PER-WORKSTATION rule dressed as a framework rule. The field leader named the
 * cost: "whoever applies your fix gets the failure the fix was meant to remove, plus
 * the conviction of having repaired it."
 *
 * So this launcher depends on NO shell profile. It resolves the runtime to absolute
 * paths itself and hands the child an environment that already works:
 *
 *   node   — process.execPath. Absolute BY CONSTRUCTION: if this file is running,
 *            a working node is running it. There is no resolution to get wrong.
 *   claude — searched on PATH and in the known install locations, then checked for
 *            executability. Unresolvable => REFUSE, and return no window id.
 *
 * Resolving `claude` alone would not have been enough, and that is the half a reader
 * skips: the hooks inside the launched session run `node`, and their node comes from
 * the CHILD's PATH. A launcher that resolves claude and lets kitty supply the
 * environment produces a session that starts and still has no bus.
 *
 * Three guard rules come from DESIGN-autonomy.md, each paid for already:
 *   - Only a name in .comm/config.json may be launched. A name from message text
 *     would be command injection wearing the bus's clothes.
 *   - Refuse to launch what is already alive (A17: two sessions, one identity).
 *   - This tool only opens. The closing verb is `bin/close.mjs`: an agent closes ITSELF, and
 *     the leader or a chief of it may close it at rest (--agent, FINDINGS.md#teams-b); never a sibling.
 *
 * ── THE SPLIT (owner, 2026-09-10) ──────────────────────────────────────────────────
 *
 * The owner said that opening a window and launching an agent is great, and that it would
 * be just as good to be able to close it once the agent has finished: otherwise an intense,
 * autonomous setup risks ending up with many windows. An autonomy design that only ever
 * opens is one that fills the screen. So the default is `--type=window` — a pane in the
 * CURRENT tab, what ctrl+shift+enter does by hand — and `--os-window` is the opt-out.
 *
 * 🔴 **The window id is now CAPTURED, and an unparseable one REFUSES.** It used to be
 * thrown away: this file checked kitten's exit status and printed success. A launch that
 * returns no id is the hookless launch in a new costume — a session that looks started
 * and is reachable by nothing — and the id is also what the user variable below is set
 * on, so losing it loses the child's ability to close itself.
 *
 * 🔴 **`CLAUDE_COMM_WINDOW` in the child's environment was DESIGNED AND CANNOT BE BUILT.**
 * DESIGN-autonomy.md's section B says to pass the id "in the child's built environment,
 * beside CLAUDE_COMM_AGENT". It does not exist yet at that moment: kitty only answers
 * with an id AFTER the child is spawned, and by then its environment is fixed. Found by
 * building it, not by reading it.
 *
 * ⇒ **The mark goes on the WINDOW instead, as a kitty user variable**, set immediately
 * after the launch and visible in `kitten @ ls`. That is strictly stronger than the
 * environment variable the design asked for, and for the reason the design itself was
 * worried about (review #8 C4): **an environment variable is inherited by every child a
 * session spawns, so a `claude -p` would carry it and could close its parent's window. A
 * user variable is attached to the window and inherited by nothing.** The trap is closed
 * by construction rather than by a cross-check that has to be remembered.
 */
import { existsSync, accessSync, constants, readFileSync } from "node:fs"
import { join, dirname, delimiter, relative } from "node:path"
import { spawnSync } from "node:child_process"
import { homedir } from "node:os"

// --help: this header's usage lines and NOTHING else - no window, no mail, no write (A92). The field's .comm/README.md is
// generated from the same lines, so the two cannot disagree (the owner, 2026-10-24: docs every user can trust are current).
if (process.argv.includes("--help")) {
	console.log(readFileSync(new URL(import.meta.url).pathname, "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
		.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
	process.exit(0)
}

// An unknown flag REFUSES and does nothing (A162; work's letter 219: `--status --agent x` armed a relay), before any read of a session, a window or a file.
const KNOWN = new Set(["--print","--os-window","--minimized","--reopen"]), VALUED = new Set(["--model","--effort","--prompt"])
// What the parse does not consume is refused too, whatever it looks like (A162; fix 1: S1, S3, S4). Nothing is done for: an unknown flag; a lookalike of "--"
// (U+2010-2015, U+2212: an en dash, an em dash, a minus sign); a bare word past the tool's grammar (`words`); a flag of another mode of this call (`allowed`);
// a valued flag with no value, or whose value is a flag (`eaten`). The value of a valued flag is never read as a flag.
const refusal = (tool, argv, { known, valued, words = 0, allowed = null, eaten = false }) => {
	const why = [], lookalike = (a) => /^[\u2010-\u2015\u2212]/.test(a)
	let bare = 0
	argv.forEach((a, i) => {
		if (valued.has(argv[i - 1])) { if (eaten && a.startsWith("-")) why.push(`${argv[i - 1]} needs a value, and ${a} is a flag`); return }
		if (lookalike(a)) why.push(`${a} starts with ${a[0] === "\u2013" ? "an en dash" : a[0] === "\u2014" ? "an em dash" : "U+" + a.codePointAt(0).toString(16)}, not "--"`)
		else if (a.startsWith("-")) { if (!known.has(a) && !valued.has(a)) why.push(`unknown flag ${a}`); else if (allowed && !allowed.has(a)) why.push(`unknown flag ${a} in this call (it belongs to another mode)`) }
		else if (++bare > words) why.push(`unexpected argument ${a} (this tool takes ${words ? "at most " + words : "no"} bare word${words === 1 ? "" : "s"})`)
		if (eaten && valued.has(a) && i === argv.length - 1) why.push(`${a} needs a value`)
	})
	return why.length ? `${tool}: ${why.join("; ")} - nothing was done. ${tool}.mjs --help\n` : null
}
const refused = refusal("launch", process.argv.slice(2), { known: KNOWN, valued: VALUED, words: 1 })
if (refused) { process.stderr.write(refused); process.exit(2) }
const die = (msg) => { console.error(`✗ ${msg}`); process.exit(1) }
// who may act on whom, the caps, the tier's rules: one reader of the declarations, launch.mjs cannot be imported itself
const team = await import(new URL("team.mjs", import.meta.url))

// ── the runtime, resolved rather than hoped for ──────────────────────────────
const isExec = (p) => { try { accessSync(p, constants.X_OK); return true } catch { return false } }

/** Absolute path to `claude`, or null. Never returns a bare name: a bare name is
 *  what the launched process would have had to resolve itself, which is the bug. */
function resolveClaude(env = process.env) {
	const seen = (env.PATH || "").split(delimiter).filter(Boolean)
	const known = [join(homedir(), ".local", "bin"), "/usr/local/bin", "/usr/bin"]
	for (const dir of [...seen, ...known]) {
		const p = join(dir, "claude")
		if (existsSync(p) && isExec(p)) return p
	}
	return null
}

const agent = process.argv[2]
const printOnly = process.argv.includes("--print")
// Default to the split. The opt-out is a flag rather than the other way round because the
// owner named the failure that decides it: an intense session launches several agents, and
// many OS windows is the thing that goes wrong.
const osWindow = process.argv.includes("--os-window")
// --minimized: the OS window opens minimized (kitty --os-window-state), so it never covers what the owner is looking at.
// Asked by the owner 2026-09-19 - the attack suite's --os-window control popped a window over his work at every run.
// Only with --os-window: a pane in the caller's tab has no window state of its own, and --keep-focus already holds.
const minimized = process.argv.includes("--minimized")
if (minimized && !osWindow) { process.stderr.write("launch: --minimized applies to --os-window only - a pane in your tab has no window state of its own\n"); process.exit(2) }
// 🔴 THE FIRST TURN. Reported by the `atlas` field leader 2026-09-11, after it cost his
// owner two mornings: this launcher started `claude` with NO ARGUMENTS, so the session came
// up and sat at its prompt. **The failure does not look like one** — the window is there,
// the PATH is right, the mail was delivered, `comm who` says `running` — and nothing works.
// It is STATUS item 5's third state arriving by the front door: a session that has taken no
// turn has no transcript at all, and `who` reports it exactly like a working one.
//
// `claude` takes a prompt positionally, so this is one element of argv. The CALLER decides
// the content: there is no default text here and no default in config.json, because a
// launcher that writes an agent's first instruction is a launcher with an opinion about
// the work. What it does instead is REFUSE TO BE QUIET about the consequence — see the
// closing lines, which say plainly that a promptless session will sit inert.
// ONE definition, printed by BOTH the real launch and --print. Two copies of this sentence
// would drift, and the drift would land in the mode nobody reads twice.
const NO_PROMPT_WARNING =
	`  ⚠ NO --prompt: this session will sit at its prompt and take NO TURN. 'comm who' will still say\n` +
	`    'running', and mail delivered at its start will sit in its context unread. Give it a first\n` +
	`    turn with --prompt, or type into the window yourself.`
const pi = process.argv.indexOf("--prompt")
const prompt = pi > -1 ? process.argv[pi + 1] : null
// 🔴 ONE dash, not two. Review #10 A3: the guard was `startsWith("--")` and a single dash walked
// through it — and the realistic shape is not an attack, it is a MARKDOWN BULLET. A leader
// composing a first turn from its notes writes `--prompt "- read REVIEW-10.md first"`, and
// `claude -p` is print mode: the session answers once and exits, which is precisely the
// "takes no turn" failure this flag exists to remove, arriving through the flag itself.
if (pi > -1 && (prompt === undefined || prompt.startsWith("-")))
	die(`--prompt needs TEXT after it, and text that does not begin with "-".\n` +
	    `  ${prompt === undefined ? "A bare --prompt" : `A prompt starting with "-" is read by claude as a FLAG (\`-p\` is print mode), so it`}\n` +
	    `  would launch a session that takes no turn — the exact failure this flag exists to remove.\n` +
	    `  If you meant a bullet, drop the leading "- " or start with the word.`)
if (!agent || agent.startsWith("--")) die(`usage: launch.mjs <agent> --model <model> --effort <level> [--prompt "<first turn>"] [--print] [--os-window [--minimized]]\n` +
	`  --model and --effort are REQUIRED: the tier is chosen for each task, never inherited.\n` +
	`  default: a pane beside YOUR window, refused if none is found. --os-window opens a separate OS window.\n` +
	`  --prompt is what makes the new session TAKE A TURN. Without it, it sits at its prompt\n` +
	`  and does nothing, while 'comm who' reports it as running.`)

// ── the roster is the only source of a launchable name ───────────────────────
let root = process.cwd()
while (!existsSync(join(root, ".comm", "config.json"))) {
	const up = dirname(root)
	if (up === root) die(`no .comm/ found above cwd — this is not a bus project`)
	root = up
}
const cfg = JSON.parse(readFileSync(join(root, ".comm", "config.json"), "utf8"))
if (!cfg.agents[agent]) {
	die(`unknown agent '${agent}'. Known: ${Object.keys(cfg.agents).join(", ")}\n` +
	    `  A launchable name comes from .comm/config.json, never from message text.`)
}

// ── WHO MAY LAUNCH: with "teams", the leader or a chief of this agent ─────────────────────────
// Work's leader, 11-08: nothing checked the caller, only its instructions forbade it. An expert launching a colleague is
// a window, a boot and a place under the caps nobody chose. A plain shell has no session to ask (a person, a timer): as
// before. No "teams": as before, and one fault in it is no team. --reopen has its own authority: the declaration, below.
const reopening = process.argv.includes("--reopen")
let caller = null
if (cfg.teams && !team.teams(cfg)) console.error(`  ⚠ "teams" is IGNORED, so anyone may launch: ${team.teamFaults(cfg)[0]}`)
if (!reopening && team.teams(cfg)) {
	const c = team.callerOf(team.liveState(root))
	if (c.session) {
		const j = team.judge(cfg, c, agent)
		if (!j.ok) die(`REFUSING to launch '${agent}': ${j.why}`)
		caller = j.by
	}
}

// ── THE TIER: which model, at which effort — chosen by the CALLER, on every launch ──
//
// Asked by the owner 2026-09-13: they had worked with agents on Opus 5 at the xhigh effort, the results
// were great, but it cost them too much usage — so a leader picks each expert's tier FOR THE
// TASK, Sonnet when the work is execution against a precise brief. Measured the same day:
// ~/.claude/settings.json sets `model: opus` and `effortLevel: xhigh` for the whole machine, and this
// file passed neither flag — so every expert any leader launched ran on the most expensive tier, and
// nobody had chosen it. The failure that does not look like one, again: the session works, and the
// cost is paid silently on every turn it takes.
//
// 🔴 REQUIRED, never defaulted — and not in config.json either. The tier belongs to the TASK, not to
// the agent: the same `db` expert runs a migration one hour and designs a schema the next. A default
// is exactly how the expensive tier got picked without anyone picking it. A refusal costs one retry and
// names the flags; a silent default costs every turn of every launch.
//
// VERIFIED WHERE IT LANDS, 2026-09-13: `claude -p --model sonnet --effort low` wrote
// "model":"claude-sonnet-5" and "effort":"low" into its own transcript, while an unflagged field session
// wrote claude-opus-5 / xhigh. The transcript is what a session ACTUALLY ran on; this file only asks.
//
// Both values become argv elements of the child, so they are VALIDATED, never passed through: an
// unchecked `--model --dangerously-skip-permissions` would ride into claude as a flag of its own. A57.
const { EFFORTS, MODEL_RE } = team   // team.mjs: a "reopen" entry is judged by the same two rules
const flagValue = (flag) => { const i = process.argv.indexOf(flag); return i > -1 ? (process.argv[i + 1] ?? "") : null }
const model = flagValue("--model"), effort = flagValue("--effort")
const TIER_HELP =
	`  --model  opus | sonnet | haiku | fable, or a full id such as claude-sonnet-5\n` +
	`  --effort ${EFFORTS.join(" | ")}\n` +
	`  Choose for the TASK. First field rule (atlas, 2026-09-13): sonnet for a bounded task whose output an\n` +
	`  external check REFUSES; never for adversarial review, law, or the leader. Effort high by default,\n` +
	`  xhigh for review and law. An indication, not a measurement: .comm/README.md. No default, on purpose.`
if (model === null || effort === null)
	die(`no ${[model === null && "--model", effort === null && "--effort"].filter(Boolean).join(" and no ")}: this launch would inherit the machine's\n` +
	    `  default tier from ~/.claude/settings.json — which is how every expert came to run on the most\n` +
	    `  expensive one without anyone choosing it. REFUSING. Type:\n` +
	    `    node ${relative(process.cwd(), new URL(import.meta.url).pathname)} ${agent} --model <model> --effort <level> <the rest of your arguments, unchanged>\n` +
	    TIER_HELP)
const flagShaped = (v) => v.startsWith("-") ? ` A value beginning with "-" would reach claude as a FLAG.` : ""
if (!MODEL_RE.test(model))
	die(`--model ${JSON.stringify(model)} is not a model name — REFUSING.${flagShaped(model)}\n` + TIER_HELP)
if (!EFFORTS.includes(effort))
	die(`--effort ${JSON.stringify(effort)} is not an effort level — REFUSING.${flagShaped(effort)}\n` + TIER_HELP)

// ── THE AGENT'S OWN LAUNCH: more arguments and environment, from config.json alone (A106) ──
// Asked by a field leader 2026-11-04, for the owner (`exchange/field/in/…-lancer-un-expert-avec-telegram.md`): an expert
// that holds a Telegram channel must start with `--channels plugin:…` - without it the plugin pushes nothing ("not in
// --channels list") - and with a TELEGRAM_STATE_DIR of its own. Neither could be said. Like the agent's name, they come
// from .comm/config.json, never from message text. That file is trusted already (a relay's "guard" is a command run from
// it), so what follows guards against MISTAKES - plus one line of policy: no permission is widened through a launcher an
// agent can run; permissions are set where the owner sets them, in that folder's own settings. Claude Code has options
// this file cannot list (`--channels` is not in its --help), so anything else passes: a guard, not a sandbox.
// The arguments go BEFORE --model: an option that takes several values would otherwise swallow the first prompt.
const OWN_ARGS = ["--model", "--effort", "-p", "--print"]
const WIDENS = ["--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "--permission-mode"]
const extra = (cfg.launch && typeof cfg.launch === "object" ? cfg.launch[agent] : undefined) ?? null
let extraArgs = [], extraEnv = []
if (extra !== null) {
	const where = `.comm/config.json "launch" "${agent}"`
	if (typeof extra !== "object" || Array.isArray(extra)) die(`${where} is not an object — REFUSING. Write: "${agent}": {"args": [...], "env": {...}}`)
	const unknown = Object.keys(extra).filter((k) => k !== "args" && k !== "env")
	if (unknown.length) die(`${where} has ${unknown.map((k) => JSON.stringify(k)).join(", ")} — REFUSING: only "args" and "env" are read, and a misspelt key would launch without it.`)
	const a = extra.args ?? []
	if (!Array.isArray(a) || a.some((x) => typeof x !== "string" || x === "")) die(`${where} "args" must be a list of non-empty strings — REFUSING. It is ${JSON.stringify(a)}.`)
	const named = (list) => a.filter((x) => list.includes(x.split("=")[0]))
	if (named(OWN_ARGS).length) die(`${where} "args" holds ${named(OWN_ARGS).join(", ")} — REFUSING: the model and the effort are chosen for each TASK, on the command line, and a launch is interactive.`)
	if (named(WIDENS).length) die(`${where} "args" holds ${named(WIDENS).join(", ")} — REFUSING: a launcher an agent can run never widens permissions. They are set where the owner sets them: ${join(cfg.agents[agent], ".claude", "settings.json")}.`)
	const e = extra.env ?? {}
	if (typeof e !== "object" || e === null || Array.isArray(e)) die(`${where} "env" must be an object of names to strings — REFUSING.`)
	for (const [k, v] of Object.entries(e)) {
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) die(`${where} "env" name ${JSON.stringify(k)} is not a variable name — REFUSING.`)
		if (k === "PATH" || k.startsWith("CLAUDE_COMM_")) die(`${where} "env" sets ${k} — REFUSING: this launcher builds it (PATH is how the child's hooks find node, CLAUDE_COMM_AGENT is its name).`)
		if (typeof v !== "string" || /[\0\n\r]/.test(v)) die(`${where} "env" ${k} must be a string on one line — REFUSING.`)
	}
	extraArgs = a
	extraEnv = Object.entries(e).map(([k, v]) => `--env=${k}=${v}`)
}

// ── --reopen: THE DECLARATION IS THE AUTHORITY, not the caller ────────────────────────────────
// A sender's hook runs this, and the sender may be anybody who can write to the agent: writing to it already asks for it.
// So it opens exactly what the project declared, for mail that asks, and nothing a flag could add: this is no way round "teams". A122
if (reopening) {
	const faults = team.reopenFaults(cfg, agent), d = cfg.reopen && Object.prototype.hasOwnProperty.call(cfg.reopen, agent) ? cfg.reopen[agent] : null
	if (!d) die(`REFUSING --reopen: '${agent}' is not declared in "reopen" of .comm/config.json.`)
	if (faults.length) die(`REFUSING --reopen: ${faults.join("; ")}`)
	if (model !== d.model || effort !== d.effort || prompt !== d.say || !osWindow || !minimized)
		die(`REFUSING --reopen: it opens exactly the "reopen" entry, in a minimized OS window. Without --reopen, this is an ordinary launch.`)
	const asks = team.asksFor(root, agent)
	if (asks === null) die(`REFUSING --reopen: the inbox of '${agent}' could not be read. Not knowing is not mail.`)
	if (!asks.length) die(`REFUSING --reopen: nothing waiting for '${agent}' asks for anything (an fyi asks nothing).`)
}

// ── ONE LAUNCH AT A TIME, under caps: what they count and the window they refuse are one step ─
// Measured reasoning, not a measurement: a Monday's mail reaches several closed chiefs in ONE hook, and each read of the
// same free room would pass. reopen.mjs holds this lock past the launch and lends it here, so the next one reads the room
// after this session has taken its share. Only a project with "caps" pays for it. FINDINGS.md#teams-b
const capFaults = team.capFaults(cfg)
if (capFaults.length) die(`REFUSING to launch '${agent}': ${capFaults.join("; ")}.\n  Fix .comm/config.json: a cap that cannot be read is no cap, and silence would open the window.`)
// A project that declares "reopen" pays for it too, caps or not: a plain launch racing a reopening is two sessions of one agent (a reviewer's fixture, 6 of 6).
if ((cfg.caps || cfg.reopen) && !printOnly) {
	const lock = team.takeLock(join(root, ".comm", "launch.lock"))
	// a lock its folder cannot take is held by nobody: it said "held for 30 s", at once (round 5 F2, by reading)
	if (!lock.ok && lock.why) die(`this project's launch lock cannot be taken (${lock.why}), so the caps cannot be read as one step. Nothing was opened.`)
	if (!lock.ok) die(`another launch has held this project's lock for 30 s${lock.holder ? ` (pid ${lock.holder.pid})` : ""}, so the caps cannot be read as one step. Nothing was opened: try again.`)
	// reopen.mjs is what keeps "once" and "a forced close stands"; only --print may be asked without it
	if (reopening && !lock.lent) die(`REFUSING --reopen: it is reopen.mjs's own step, under its lock, and that is where "once" and "a forced close stands" are kept. Run: node ${relative(process.cwd(), new URL("reopen.mjs", import.meta.url).pathname)} ${agent}`)
}

// ── refuse to launch what is already alive (A17) ─────────────────────────────
// comm.mjs is resolved RELATIVE TO THIS FILE, never rebuilt from the project root:
// the field layout is .comm/bin/, the dev layout is bin/, and a path guessed from the
// root is wrong in one of them. Getting it wrong is not a visible error — spawnSync
// would return no stdout, the liveness test would read FALSE, and the launcher would
// cheerfully open a second session under one identity, which is the very defect this
// guard exists to prevent. So an unusable `who` REFUSES; it never means "not running".
const commBin = new URL("comm.mjs", import.meta.url).pathname
const who = spawnSync(process.execPath, [commBin, "who"], { cwd: root, encoding: "utf8" })
if (who.status !== 0 || typeof who.stdout !== "string") {
	die(`cannot ask 'comm who' whether '${agent}' is already running (exit ${who.status}) — REFUSING.\n` +
	    `  Not knowing is not the same as knowing it is down: launching now risks two sessions\n` +
	    `  under one identity (A17). Tried: ${commBin}`)
}
if (new RegExp(`^\\s*●\\s+${agent}\\s`, "m").test(who.stdout)) {
	die(`'${agent}' is already running — refusing to give one identity two sessions (A17).`)
}

// ── THE CAPS (work's point 3, letter 48: an idle window keeps its memory, 258 to 591 MB measured there) ──
// Before the placement refusals and --print's exit, so a check refuses exactly as the launch does (A53).
let capsLine = ""
if (cfg.caps) {
	const st = team.liveState(root)
	if (!st) die(`cannot ask 'comm who' who is running, so the caps cannot be read — REFUSING. Not knowing is not room.`)
	const c = team.capsCheck(cfg, st)
	if (c.over.length) die(`REFUSING to launch '${agent}', past this project's "caps": ${c.over.join("; ")}.\n  Nothing was opened. Close a window that has finished (node ${relative(process.cwd(), new URL("close.mjs", import.meta.url).pathname)} --agent <x>), or wait.`)
	capsLine = c.line
}
// THE THRESHOLD: a reopening always, an ordinary launch where the project says so. Asked of a project, not assumed of one with a threshold: two fields hold one
// as advice, and a reading gone stale would have started refusing their launches. No flag: a person changes the threshold (work's R759, 11-09).
let usageLine = ""
if (reopening || (cfg.usage && cfg.usage.refuse !== undefined && cfg.usage.refuse !== false)) {
	const faults = team.usageFaults(cfg, agent)
	if (faults.length) die(`REFUSING to launch '${agent}': ${faults.join("; ")}.\n  Fix .comm/config.json: a threshold that cannot be read is no threshold, and silence would open the window.`)
	const u = (await import(new URL("usage.mjs", import.meta.url))).gate(cfg, agent)
	if (!u.ok) die(`REFUSING to launch '${agent}': ${u.why}.\n  Nothing was opened. ${u.next}`)
	usageLine = u.line
}

// ── the refusal this file exists for ─────────────────────────────────────────
const nodeBin = process.execPath
const claudeBin = resolveClaude()
if (!claudeBin) {
	die(`cannot resolve 'claude' to an absolute path — REFUSING to launch.\n` +
	    `  A launcher that cannot find the runtime must not return a window id: the session\n` +
	    `  would start, look normal, and have no bus, no ledger and no registry entry.\n` +
	    `  FINDINGS.md#hookless-launch`)
}

// The child's PATH is BUILT, not inherited: kitty's environment is the thing that
// was wrong. node's own directory goes first so the session's hooks resolve it.
const childPath = [dirname(nodeBin), dirname(claudeBin), ...(process.env.PATH || "").split(delimiter).filter(Boolean)]
	.filter((d, i, a) => a.indexOf(d) === i).join(delimiter)
const cwd = join(root, cfg.agents[agent] ?? ".")
// 🔴 NO FOLDER, NO WINDOW. kitty opens a window whose --cwd does not exist in its own folder, the session starts THERE, outside
// the project, with no bus: an agent on the roster with no folder is a real shape (work's, 11-08, boot's red row), and a "reopen" entry
// would type its first prompt into a session in somebody's home. Before --print, as every refusal.
if (!existsSync(cwd)) die(`the folder of '${agent}' does not exist: ${cwd} — REFUSING. Fix "agents" in .comm/config.json, or: node <claude-comm>/install.mjs ${root} --add-agent ${agent}`)
const argv = ["@", "launch", `--type=${osWindow ? "os-window" : "window"}`, ...(minimized ? ["--os-window-state=minimized"] : []), "--keep-focus", `--cwd=${cwd}`,
	...extraEnv, `--env=PATH=${childPath}`, `--env=CLAUDE_COMM_AGENT=${agent}`, claudeBin,
	...extraArgs, "--model", model, "--effort", effort,
	...(prompt ? [prompt] : [])]

const wake = await import(new URL("wake.mjs", import.meta.url))
const { sessionPid } = await import(new URL("session-registry.mjs", import.meta.url))
const before = wake.windows()
const mine = wake.resolveWindow(sessionPid(), before)
// EITHER resolution names the caller's window, and for PLACEMENT either is right: a subprocess
// the session spawned runs in that same window. close.mjs refuses the ancestor answer because it
// would hand that subprocess the power to close its parent - a question of who may act, not where.
// Requiring "foreground process" here sent every ancestor-resolved launch into the active tab.
const myTab = mine.ok ? mine.win : null
// 🔴 NO CALLER WINDOW ⇒ NO SPLIT. This used to fall back to kitty's default, "the ACTIVE tab", and
// the active tab is the OWNER's whenever he is working elsewhere - 2026-10-24, about this repo's
// own tests, the owner said that a pane always split the window that had the focus, asked that it
// split only the session's own, and gave the reason: it disturbs them. A pane in the owner's tab
// is not a fallback, it is an intrusion, so this refuses and prints the launch that cannot land there.
// Before --print, which must refuse exactly as the real launch does (A53).
if (!osWindow && !myTab) {
	const q = (s) => /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`
	die(`REFUSING to split: no kitty window of this session was found to put the pane beside (${mine.why}).\n` +
	    `  Without one, kitty splits whichever tab is ACTIVE - the owner's, when he is working in it.\n` +
	    `  To open it in a separate, minimized OS window instead:\n` +
	    `    ${[process.execPath, new URL(import.meta.url).pathname, ...process.argv.slice(2), "--os-window", "--minimized"].map(q).join(" ")}`)
}
// `--match` picks the TAB and `--next-to` the window inside it: kitty ignores --next-to unless the
// window it names is in the target tab, and without it the split goes beside that tab's ACTIVE
// window, which in a tab of several panes need not be the caller's.
if (!osWindow) argv.splice(2, 0, "--match", `window_id:${myTab.id}`, "--next-to", `id:${myTab.id}`)
if (myTab) argv.splice(1, 0, "--to", `unix:${myTab.sock}`)

if (printOnly) {
	// Same resolution, same refusals, same argv — only the spawn is skipped, so a
	// control that uses it travels the code the real launch travels.
	// 🔴 INCLUDING THE PLACEMENT FLAGS. They used to be spliced in BELOW this exit, so
	// `--print` showed an argv the real launch never used — the same "the checking mode is
	// quieter than the thing it checks" defect A53 exists to forbid, one flag-pair over.
	console.log(JSON.stringify({ agent, cwd, node: nodeBin, claude: claudeBin, path: childPath, argv,
		type: osWindow ? "os-window" : "window", model, effort, prompt, launch: extra ? { args: extraArgs, env: extra.env ?? {} } : null }, null, 2))
	// 🔴 THE WARNING BELONGS HERE TOO. Reported by the `atlas` field leader 2026-09-11:
	// --print is the mode someone uses to CHECK a launch before making it, and it was the one
	// mode that omitted the consequence of launching with no first turn. An absent prompt is
	// technically visible in the argv above, which is exactly the excuse — the whole point of
	// the line is that "no turn" does not look like anything. A verification surface that is
	// quieter than the real thing is a verification surface that lies by omission.
	if (!prompt) console.error(NO_PROMPT_WARNING)
	process.exit(0)
}

// WHERE THIS SESSION IS, read BEFORE the launch. It is the only way to say afterwards
// whether the split landed in the tab the caller is sitting in, and it has to be taken
// first: after the launch the tab holds two windows and "the current one" is ambiguous.
// A launcher run from outside any kitty window resolves nothing here, which is not an
// error — it just means there is no current tab to compare against, and the check below
// says so rather than inventing one.

// 🔴 SPLIT BESIDE THE CALLER, NOT INTO "THE ACTIVE TAB". `kitten @ launch --type=window`
// targets whichever tab is ACTIVE, and that is not necessarily the caller's: measured
// 2026-09-11, a concurrent process opened an OS window and my split landed in ITS tab
// (65) while the caller sat in tab 1. For a leader launching several experts while windows
// come and go around it — the whole point of this launcher — "active" is the wrong target
// and it fails silently, because the window IS created and IS returned.
// `--match window_id:<caller>` names the tab by a window we resolved ourselves. With no caller
// window this file now REFUSES (above): "kitty's default is the honest fallback" was written
// here until 2026-10-24, and kitty's default is the owner's tab.
// 🔴 NAME THE INSTANCE. Review #10 A2: the caller is resolved across EVERY socket (wake.mjs
// rule 3) and this was the only kitty call in the repo that then trusted the ambient
// $KITTY_LISTEN_ON — `set-user-vars` two lines below passes --to, so does close.mjs, so does
// wake.mjs. When the two disagree, `--match window_id:` names a window the target instance
// has never heard of.
// A TIMEOUT, under the project's lock: a kitty that hangs must not hold every other launch of this project behind it (a reviewer's fixture: 30 s, 10 min for a reopening).
const r = spawnSync("kitten", argv, { encoding: "utf8", timeout: 15_000 })
if (r.status !== 0) die(`kitten @ launch failed (${r.error ? r.error.code : `exit ${r.status}`}): ${(r.stderr || "").trim()}${r.error && r.error.code === "ETIMEDOUT" ? ` The window may open all the same, with no mark: look at 'comm who' before trying again.` : ""}`)

// 🔴 THE ID, OR A REFUSAL. `kitten @ launch` answers with the new window's id on stdout
// and nothing else. An unparseable answer means the launch went somewhere this process
// cannot name — and a session nothing can name is the hookless launch again: it comes up,
// looks normal, and no closer, no wake and no bell can ever reach it.
const winId = Number((r.stdout || "").trim())
if (!Number.isInteger(winId) || winId <= 0)
	die(`kitten @ launch returned no window id (stdout: ${JSON.stringify((r.stdout || "").trim())}).\n` +
	    `  The child may be running, but nothing can address it: no user variable can be set on\n` +
	    `  it, so it will never be able to close itself. REFUSING to report this as a launch.`)

// THE EFFECT, NOT THE EXIT CODE. Re-read the tree and find the id we were handed; a
// launch that reported an id for a window that is not there is the silent no-op this
// project keeps paying for, and the exit status above would not have shown it.
// Read more than once: one `ls` failing right after a launch left a live session with no mark, which nothing but a person can then close (a reviewer's fixture).
// WHICH INSTANCE. Window ids are per kitty PROCESS, and `windows()` deliberately scans
// every socket (wake.mjs rule 3), so an id alone can match a window in a DIFFERENT kitty —
// and the next line would then mark a stranger's window as ours. The caller's socket is
// the answer when we have one; otherwise the ambient $KITTY_LISTEN_ON, which is the
// instance `kitten` was just talking to. Only if neither is known do we fall back to the
// id, and then it is reported as unconfirmed rather than asserted.
// The retry below asks the SAME question: it asked for the id alone until 2026-12-08, and with a private kitty
// per suite (ids restart at 1) a collision with another instance's window stopped the retries on a window that
// was not ours, while the one we launched had not yet appeared.
const ambient = (process.env.KITTY_LISTEN_ON || "").replace(/^unix:/, "")
const wantSock = myTab ? myTab.sock : (ambient || null)
const isBorn = (w) => w.id === winId && (!wantSock || w.sock === wantSock)
let after = wake.windows()
for (let i = 0; i < 6 && !after.some(isBorn); i++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); after = wake.windows() }
const born = after.find(isBorn)
if (!born)
	die(`kitten @ launch said window ${winId}, and no such window is there.\n` +
	    `  Reported, not assumed: this was re-read from 'kitten @ ls' after the launch.`)

// THE MARK. A user variable on the window, never an environment variable — see the header:
// the environment is inherited by everything the child spawns, this is inherited by nothing.
// A failure here is NOT fatal: the session is up and working, it simply cannot close itself,
// and saying so is more useful than killing a good launch.
let marked = true, markWhy = ""
const mark = spawnSync("kitten", ["@", "--to", `unix:${born.sock}`, "set-user-vars",
	"--match", `id:${winId}`, `CLAUDE_COMM_LAUNCHED=${agent}`], { encoding: "utf8", timeout: 5000 })
if (mark.status !== 0) { marked = false; markWhy = (mark.stderr || "").trim() || `exit ${mark.status}` }
else {
	// Read it back. `set-user-vars` exiting 0 is not evidence the variable is there.
	const w = wake.windows().find((x) => x.id === winId && x.sock === born.sock)
	if (!w || w.vars.CLAUDE_COMM_LAUNCHED !== agent) { marked = false; markWhy = "set-user-vars exited 0 and the variable is not on the window" }
}

const split = !osWindow
const sameTab = myTab ? (born.sock === myTab.sock && born.tab === myTab.tab) : null
console.log(`✓ launched '${agent}' in ${cwd}`)
console.log(`  node:   ${nodeBin}`)
console.log(`  claude: ${claudeBin}`)
console.log(`  the child's PATH was BUILT, not inherited — its hooks can find node.`)
console.log(`  window: ${winId} (${split ? "split" : "os-window"})${wantSock ? "" : " ⚠ instance unconfirmed: no caller window and no KITTY_LISTEN_ON"}` +
	(split ? sameTab === true ? ` in this tab (${born.tab}) — verified after the fact, not assumed`
		: sameTab === false ? ` ⚠ in tab ${born.tab}, NOT the caller's tab ${myTab.tab}`
		: ` in tab ${born.tab} — no caller window to compare against, so "current tab" is unverified here`
	: ""))
console.log(marked
	? `  marked CLAUDE_COMM_LAUNCHED=${agent} on the window — this is what lets it close ITSELF (bin/close.mjs)`
	: `  ⚠ NOT marked (${markWhy}) — the session is up and fine, but it will REFUSE to close itself`)
console.log(`  tier:   --model ${model} --effort ${effort} — the caller's choice; the child's transcript records what it actually ran on`)
if (capsLine) console.log(`  caps:   ${capsLine}, before this one`)
if (usageLine) console.log(`  usage:  ${usageLine}`)
// A FIRST TURN IS WORK ASKED FOR, as a nudge is: `send @asker` reaches this caller, and its `done` closes it. After the
// window exists: a refused launch asked nobody. A launch by its declaration asked nothing, the mail did.
if (prompt && caller && team.openRequest(root, cfg, agent, caller)) {
	// WHAT IS TRUE NOW: with another asker open, its `send @asker` refuses and names you both. And a request over a chief blocks the chief's
	// closes until it goes: work's leader launched a chief's expert, the expert reported to its chief, the chief forced its close three times (letter 78)
	const others = team.askersOf(root, cfg, agent).filter((a) => a !== caller).sort(), hs = team.headsOf(cfg, agent).filter((h) => h !== caller)
	console.log(`  request: '${agent}' now owes '${caller}' its \`done\` (${others.length ? `${others.map((a) => `'${a}'`).join(", ")} ${others.length > 1 ? "wait" : "waits"} on it too: its send @asker will ask it to name one` : "send @asker reaches you"})`)
	if (hs.length) console.log(`           ${hs.map((h) => `'${h}'`).join(" and ")} ${hs.length > 1 ? "lead" : "leads"} it, and a close by ${hs.length > 1 ? "them" : "it"} is refused without --force while this is open: once you no longer wait, ${team.withdrawCmd(agent)}`)
}
// SAY THE CONSEQUENCE, EVERY TIME. A launch with no first turn is the failure that does not
// look like one, so the launcher that created it is the one place a reader is certain to be
// looking. This is deliberately not a refusal: an interactive session a human will type into
// is a legitimate thing to launch, and only the caller knows which this is.
console.log(prompt
	? `  first turn: ${JSON.stringify(prompt.length > 60 ? prompt.slice(0, 57) + "..." : prompt)} — it will act on this immediately`
	: NO_PROMPT_WARNING)
