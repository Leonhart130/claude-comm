#!/usr/bin/env node
/**
 * Claude Toolbox BOOT — the orientation a session opening this repo runs first.
 *
 *   node bin/boot.mjs              state + the adversarial gate      (attack 957.5 s on 2026-12-01: heavy, under borne)
 *   node bin/boot.mjs --fast       state only, no gate               (~0.3 s)
 *   node bin/boot.mjs --json       the same rows, machine-readable
 *   node bin/boot.mjs --root <tree> [--field <dir>] [--only <name>] [--hook]   another tree; where the fields are; one control of --prove-red; the session hook's mode
 *   node bin/boot.mjs --close [--ack <row>="why"]... [--amended <name>="why"]...   the close: see CLAUDE.md. A flag not listed here, a bare word past these lines, an en dash for "--", a flag of another mode: REFUSED, exit 2, nothing done (A162)
 *   node bin/boot.mjs --stamps     every stamp the `stamps` row finds ahead of its file (read-only; refused beside --close/--prove-red)
 *   node bin/boot.mjs --prove-red  negative control: every row shown able to redden (three real suites; its last
 *                                  length is on the `gate` row, read from the record it writes - never quote a number from here)
 *                                  Its arms are test/boot-red.mjs, loaded only then; the orphan guard is here.
 *                                  LAUNCH IT ATTACHED: a background Bash of a claude session in a kitty window, under borne - never `setsid -f`.
 *                                  Its real-suite arms read the session above them; a run with none is refused (exit 2, nothing written) and prints the form to type.
 *   node bin/boot.mjs --prove-red --resume-proof <absolute dir>   the same control in four parts, each with its receipt there: an interrupted run loses the part it was playing. Typed by a release's launcher only. Refused beside --only
 *
 * Three rules, each of them already paid for once:
 *
 * 1. IT MEASURES; IT DOES NOT QUOTE CLAIMS. `STATUS.md` says what was true the day it
 *    was written. git, /proc and the installer say what is true now. Where they
 *    disagree this report says so instead of repeating the document — a status file
 *    read as state is how "vega ran a bus 4 commits stale" survived four sessions.
 *
 * 2. IDENTITY COMES FROM /proc, NEVER FROM THIS PROCESS'S OWN ENV. An `export` inside a
 *    running session DOES reach its children — so boot would happily see it — but it
 *    never reaches /proc/<session>/environ, which is what `comm who` and vega's
 *    staging hook actually scan. Reading our own env would report a session as
 *    correctly declared while every real scanner sees nothing. Measured 2026-08-06.
 *
 * 3. THE GATE IS NEVER SKIPPED BECAUSE THE CODE DID NOT CHANGE. On 2026-08-06 A19 went
 *    red with no commit since it was written: a live `leader` session in another
 *    project had leaked into the gate's own temp roster. FINDINGS.md#A20 — "a gate
 *    that reddens with no code change is reporting a change in the world; triage it as
 *    evidence before suspecting the test." The fingerprint below LABELS a red. It must
 *    never be used to suppress a run, which is the optimisation that would have hidden
 *    that finding.
 *
 * This is NOT the bus. It spawns git, the installer and the gate, so it sits outside
 * A21's import allowlist by design — and stays a short-lived process for exactly the
 * reason the bus does: nothing here lives long enough to leak.
 */
import { readFileSync, writeFileSync, renameSync, existsSync, readdirSync, statSync, lstatSync, rmSync, readlinkSync, accessSync, constants as fsConstants } from "node:fs"
import { join, dirname, resolve, relative, basename } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { homedir } from "node:os"
import { execFile, execFileSync, spawnSync } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { record as registryRecord, lookup as registryLookup, registryDir, sessionPid, agentPid, programFor, processState } from "./session-registry.mjs"
// NOT AT LINK TIME: boot is what diagnoses these files. A static import of a broken comm.mjs killed boot before its first row, and the session hook hides that.
let loadConfig = null, allFaults = null
try { ({ loadConfig } = await import(new URL("comm.mjs", import.meta.url).href)); ({ allFaults } = await import(new URL("config.mjs", import.meta.url).href)) } catch {}

const ARGV = process.argv.slice(2)
const has = (f) => ARGV.includes(f)
if (process.argv.includes("--help")) {
	console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
		.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
	process.exit(0)
}
// An unknown flag REFUSES and does nothing (A162; work's letter 219: `--status --agent x` armed a relay), before any read of a session, a window or a file.
const KNOWN = new Set(["--fast","--json","--stamps","--prove-red","--hook","--close"]), VALUED = new Set(["--ack","--amended","--field","--only","--root","--resume-proof"])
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
// --ack and --amended are flags of --close, --only of --prove-red: outside their mode they were read by nobody and the full gate ran
const MODE = new Set([...KNOWN, ...VALUED].filter((f) => !(["--ack", "--amended"].includes(f) && !has("--close")) && !(["--only", "--resume-proof"].includes(f) && !has("--prove-red"))))
const refused = refusal("boot", ARGV, { known: KNOWN, valued: VALUED, eaten: true, allowed: MODE })
if (refused) { process.stderr.write(refused); process.exit(2) }
const opt = (f, d) => { const i = ARGV.indexOf(f); return i >= 0 && ARGV[i + 1] ? ARGV[i + 1] : d }

if (has("--resume-proof") && (has("--only") || !opt("--resume-proof", null))) {
	console.error("boot: --resume-proof needs a directory and a full --prove-red without --only")
	process.exit(2)
}
const SELF = dirname(dirname(fileURLToPath(import.meta.url)))
const ROOT = resolve(opt("--root", SELF))
// Field installs are found beside this repo rather than from a hardcoded list: the
// framework's shape is "one project per directory", and a list would go stale in the
// one direction that matters — a project installed and then forgotten.
const FIELD = resolve(opt("--field", dirname(ROOT)))
const CLOSE = has("--close")
// A close runs the gate: it is the moment the tree is handed to the next session, and
// "not measured" is not a state to hand anyone.
const FAST = has("--fast") && !CLOSE
const JSONOUT = has("--json")
// --ack <row>=<reason>, repeatable. A close may not pass over a row silently; it may
// only pass over one it NAMES. The reason is recorded, and so is the count.
const ACKS = new Map()
for (let i = 0; i < ARGV.length; i++) {
	if (ARGV[i] !== "--ack" || !ARGV[i + 1]) continue
	const eq = ARGV[i + 1].indexOf("=")
	if (eq > 0) ACKS.set(ARGV[i + 1].slice(0, eq), ARGV[i + 1].slice(eq + 1))
}
// --amended <row>="what changed about what it measures", repeatable. THE DISCHARGE FOR THE
// AMEND INSTRUCTION, and until review #7 F10 there was none: the erosion count was monotone
// with no reset path anywhere in this file, so the loudest line of the close demanded an
// amendment that following could not clear. The only way to clear it was a hand-edit of a
// gitignored file - an unaudited edit to the evidence `CLAUDE.md` names as the authority for
// changing this protocol. So the reset is a flag, it is recorded with its reason and the
// head it landed at, and the history stays in the file.
// 🔴 A ROW WARNS FOR SEVERAL CAUSES, AND THE COUNT USED TO KEY ON THE ROW. `field:work`
// reached NINE on one cause while a second sat undischarged, and a single `--amended`
// cleared both - so the instrument stopped demanding an amendment for a cause nobody had
// addressed. The oldest open item in this repo, and a flaw in the mechanism that governs
// every other guard. Design and rejected alternatives: FINDINGS.md#ack-amendment.
//
// The cause is the ACK'S OWN REASON, not the row's text: the operator already has to state
// why they are waving the row past, and that sentence is the cause. Normalising the ROW's
// text was rejected - it moves with ages, pids and filenames, so it would either never
// accumulate (the detector goes silent, the worst direction for a guard whose job is to
// notice repetition) or need per-row knowledge inside a generic mechanism.
//
// 🔴 AMENDED 2026-09-18, on a measurement: THE OPERATOR'S TEXT MOVES TOO. `field:atlas` holds
// one cause - their expert has mail and is not running, only their leader relaunches it -
// acknowledged 6 times under 5 wordings (ring counts, release numbers, one dropped article),
// so no signature ever reached 3 and the instrument stayed silent: the direction rejected
// above, reached through the operator instead of the row. So a row that KNOWS its causes
// declares them as codes where it computes them (`row(..., causes)`), and the close counts
// those; the per-row knowledge lives in the row, not in this mechanism. A row that declares
// nothing is keyed on its own level (review #11 R5a), never on the words. This hash survives
// only to shorten a long code - `drift:` over twelve files - and it hashes the DATA, never the
// operator's reason. `FINDINGS.md#armer`, `#peer-state`.
const causeSig = (why) => {
	const flat = String(why ?? "").toLowerCase().replace(/\s+/g, " ").trim()
	let h = 5381
	for (let i = 0; i < flat.length; i++) h = ((h * 33) ^ flat.charCodeAt(i)) >>> 0
	return h.toString(16).padStart(8, "0").slice(0, 6)
}
// `--amended <row>=<what changed>` or `--amended <row>@<sig>=<what changed>`. The sig is
// printed by the amend instruction itself, so it is copied rather than derived; without it
// a row carrying ONE eroding cause discharges that one, and a row carrying several REFUSES
// and lists them. Never a silent multi-discharge - that is the defect being fixed.
const AMENDED = new Map()
for (let i = 0; i < ARGV.length; i++) {
	if (ARGV[i] !== "--amended" || !ARGV[i + 1]) continue
	const eq = ARGV[i + 1].indexOf("=")
	if (eq <= 0) continue
	const head = ARGV[i + 1].slice(0, eq), why = ARGV[i + 1].slice(eq + 1)
	const at = head.indexOf("@")
	AMENDED.set(at > 0 ? head.slice(0, at) : head, { why, sig: at > 0 ? head.slice(at + 1) : null })
}

// Four levels, because three forced "not measured" to borrow OK's tick - and OK is a
// verdict about now while UNKNOWN is the absence of one. Review #3 R1/R5: --fast could
// render a genuinely red gate as ✓, and the archive row said "tracked" when git had
// been asked nothing. Ordered so UNKNOWN outranks OK without outranking a real warning,
// and exit stays 1 only for RED.
const OK = 0, UNKNOWN = 1, WARN = 2, RED = 3
const MARK = ["✓", "?", "⚠", "✗"]
// The gate's ceiling on `attack` (section 6), at module scope because a control that WAITS for a gate must wait at
// least this long - F2's 90 s wait read a suite grown to 94 s as "nothing wrote" (2026-10-25).
// 🔴 A HANG DETECTOR, NOT A BUDGET: past it the row says "attack HUNG". Measured 2026-11-08 with A119-A123: 349 s, the owner at work on the machine, 300 s would have
// called a healthy suite hung. So it sits well above the honest run. That the suite is slow is STATUS's item C, and a ceiling hides nothing about it: the row prints the seconds. 2026-11-09: 410 s on a loaded machine before A124, so 480 s went too (FINDINGS.md#usage-gate).
// 🔴 2026-11-23: A HANG IS SILENCE, NOT LENGTH. The total-time ceiling (600 s) killed a healthy suite at load 9 (553-581 s honest,
// 123 arms printed, none red) and called it HUNG - a row naming something other than what it measured. Measured that evening,
// every arm's gap timed (517 s, 125 arms): the longest silence between two lines is 93 s (A122), then 81 (A125), 46 (A95). The
// hang this exists for - a loop waiting for an inbox a render exception left full - prints nothing, ever. So: SILENCE past
// GATE_SILENCE_MS (3.2x the longest gap) is a hang; the backstop only bounds a suite that prints and never ends. Its speed is
// still STATUS's item C: a detector that cannot be tripped by slowness says nothing about slowness, and the row prints the seconds.
// 2026-12-25: 1 800 s was at the edge of an honest run (1 841 s on 12-20, 1 728 s one arm before its end tonight), so 2 700.
const GATE_SILENCE_MS = 300_000, GATE_BACKSTOP_MS = 2_700_000
// The watchdog between boot and the suite: the suite's two streams passed through as they come, the clock reset by each chunk;
// SIGTERM past the silence (as spawnSync's timeout sent), SIGKILL 5 s later, then a marker line boot reads, and exit 124.
// DECIDED ON THE SUITE'S EXIT, not on its pipes closing (the review of #gate-silence, F6): a grandchild holding stdout made a
// suite that had passed read as silent, and a killed one wait for the backstop. After the exit, 3 s for the pipes to drain, no
// more, and never "silent" again. Its own SIGTERM (spawnSync's backstop) is passed to the suite, which ran on unparented before.
// 🔴 RUN BY ITS PATH, IT MUST STILL RUN THE SUITE (2026-11-30, LESSONS.md §18, A134). Boot runs it by `-e`, where argv[1] is the
// suite. My hand copy of it in a file, run as `node watchdog.cjs <suite> <ms>`, read argv[1] - ITS OWN PATH - as the suite and
// spawned itself without end: agents.slice +300 MB/s from the first second, then oomd killed my window. So the arguments start
// where the mode puts them (`__filename` is "[eval]" under -e, measured), and a ceiling that is not a whole number refuses
// (exit 2) instead of a NaN that never times out. A suite killed by a signal (oomd's SIGKILL) says so on a marked line: exit 1
// alone made the gate row name the suite's last PASSING arm as the cause (A134 review round 3, finding 4, measured).
// 🔴 ITS LINES CARRY BOOT'S TAG, AN ARGUMENT THE SUITE NEVER SEES (A134 review round 5, F3, measured on full boots): the row took the
// first `GATE-WATCHDOG` line on any stream, and the suite's own output is forwarded into those very streams - an arm's two-line
// detail invented a SIGKILL, a usage line on stderr hid a real one, a forged SIGTERM replaced a real SIGKILL. Boot passes a fresh
// random tag as the third argument; the watchdog prints it in every line it writes and hands the suite only `[file]`, never its
// own arguments nor an environment carrying it (A134's `tag` fault). A line without this run's tag is the suite's data. Untagged
// (a hand run, no third argument), the lines read as before.
// 🔴 ITS ONE CALL IS HELD BYTE FOR BYTE (A134 round 6, D1): `spawn(process.execPath, [file], { stdio: ["ignore", "pipe", "pipe"] })`,
// once, with process.env untouched. Any other kind, command, argument, option, stdio or env - even an honest one - reddens A134 on
// purpose: change the call and the arm together, in review. Five rounds of an arm that judged "a run of the suite" by rules were
// each green on a watchdog that ran the suite twice.
const GATE_WATCHDOG = `const { spawn } = require("child_process")
const a = process.argv.slice(__filename === "[eval]" ? 1 : 2), [file, ms] = a
const mark = "GATE-WATCHDOG " + (a[2] ? a[2] + " " : "")
if (!file || !/^[1-9][0-9]*$/.test(String(ms))) { process.stderr.write(mark + "usage: <suite file> <silence ms, a whole number> [its tag] - got " + JSON.stringify(a) + "\\n"); process.exit(2) }
const c = spawn(process.execPath, [file], { stdio: ["ignore", "pipe", "pipe"] })
let last = Date.now(), silent = 0, code = null, done = false
const pass = (to) => (d) => { last = Date.now(); to.write(d) }
c.stdout.on("data", pass(process.stdout)); c.stderr.on("data", pass(process.stderr))
const finish = () => { if (done) return; done = true; clearInterval(t); if (silent) process.stdout.write("\\n" + mark + "silent " + Math.round(silent / 1000) + " s\\n"); process.exit(silent ? 124 : code === null ? 1 : code) }
const t = setInterval(() => { const q = Date.now() - last; if (code === null && !silent && q > Number(ms)) { silent = q; try { c.kill("SIGTERM") } catch {} setTimeout(() => { try { c.kill("SIGKILL") } catch {} }, 5000).unref() } }, 1000)
c.on("exit", (x, sig) => { code = x === null ? 1 : x; if (sig && !silent) process.stdout.write("\\n" + mark + "suite killed by " + sig + "\\n"); setTimeout(finish, 3000) })
c.on("close", () => { if (code !== null) finish() })
process.on("SIGTERM", () => { try { c.kill("SIGKILL") } catch {} process.exit(124) })`
// 🔴 THE NEGATIVE CONTROL RECORDS ITSELF (LESSONS.md §19, 2026-12-01). `--prove-red` was announced at "11 to 15 minutes", read from a
// comment here, and held the machine's heavy-job lock 12 h 45 min; none had been recorded since 11-08 and three releases went out
// without one, while nothing said so. So the control writes its start, length and verdict in this ignored file beside
// .boot-state.json, and the `gate` row (full and --fast) prints them and WARNS when there is none, when it cannot be read, when the
// last one was red, or when it is OLDER than the newest release in CHANGELOG.md.
// ROUND 2 of its review (exchange/REVIEW-cheap-prove-red-1.md, 12-02) - the record says WHAT it proved, and the row checks it:
//   R3  OLDER is judged on the record's `release`, the newest label the proven tree carried: a newest release it did not carry
//       came after it, whatever the days say (a control at 08:00, three bus fixes and a release stamped at 22:00 printed a quiet
//       green). So stamp the release, THEN run the control. A record with no label (a tree with no release) falls back on the day.
//   R4  `detector`, the hash of the boot.mjs and the test/boot-red.mjs that RAN (round 3, N3), and `dirty`, when what the fixture copies is not HEAD's (round 3, N2:
//       untracked files count, the copy takes them): the row warns when this tree's two files are not those bytes, the way
//       the gate says "last green on DIFFERENT bytes", and on a dirty proof.
//   R5  a run writes `started` into the record FIRST, keeping the last verdict; its end replaces the whole record. A `started`
//       newer than the record's own run, whose process is gone, is a run that crashed or was killed: the row says so.
//       "Gone" is this repo's rule (round 3, N4): pid + start time + boot, the registry's `processState`, never a command line.
// A filtered run (--only) is not a control and is never recorded. Declared here, before `proveRed()` (test/boot-red.mjs) is called: it writes it.
const PROVE_RED_FILE = ".boot-prove-red.json"
const TOOL_CONTROLS = ["boot-red.mjs", "context-red.mjs"]   // in test/: this file's and context.mjs's negative controls, no part of the gate suite
// THE ONE LIST of the arms that run the REAL suite (test/attack.mjs) instead of the stub, and the one rule that selects an arm by `--only`. proveRed()'s
// `wanted` (test/boot-red.mjs) and the orphan guard just below read these two and nothing else, so the guard refuses exactly the runs that execute the real suite.
const PROVE_RED_REAL_ARMS = ["gate: a real bus defect (note cap)", "R1 a gate INPUT changing moves --fast"]
const armWanted = (only, name) => !only || name.includes(only)
// 🔴 A RUN OF THE REAL SUITE NEEDS THE SESSION ABOVE IT (LESSONS.md §26). Seven of that suite's arms read it: A38 (claim.mjs `take`: agentPid() is the holder),
// A46 A53 A57 A106 (`launch.mjs --print`, spawned by the suite itself: it REFUSES when resolveWindow(agentPid(), windows()) names no caller window),
// A50 (names agentPid() in a fake window), A59 (probes the window `resolveWindow(agentPid())` names). So BOTH: an agent above (what agentPid() finds: a `claude`,
// or a codex window) and the kitty window it stands in (a window whose shell is an ancestor of it, so `kitty` is an ancestor too).
// NAMED, NOT BUILT (review 1, N1): that is a little WEAKER than the arms. A59 wants `resolveWindow(...).how === "foreground process"` (test/attack.mjs, caller59), so a
// process named `claude` or `codex` started from a session's shell (the shape of `claude -p`, `codex exec`) passes this guard and leaves A59 without its window; so does
// a kitty whose socket does not answer. The exact question is `resolveWindow(agentPid(), windows()).how`; it is not asked here (it needs wake.mjs and a kitty that answers).
// PURE: the walk, agentPid()'s answer and the load fault come in, a verdict goes out, so the arm can hand it a table. A walk that cannot finish, or a module that
// cannot be loaded (walk null), REFUSES (a miss refuses): kind "fault". Missing ancestors: kind "missing".
function realSuiteWorld(walk, session, loadFault = null) {
	const found = walk && walk.hits && walk.hits.length ? walk.hits.map((h) => `${h.name} ${h.pid} (by ${h.by})`).join(", ") : walk ? "no claude, no codex and no kitty" : "unknown"
	if (loadFault || !walk || walk.fault) return { ok: false, kind: "fault", found, why: loadFault ? `the ancestor walk could not run (${loadFault})` : `the ancestor walk could not finish: ${walk ? walk.fault : "no walk"}` }
	const missing = []
	if (!(session > 0)) missing.push("a `claude` or `codex` window ancestor (agentPid() found none; a `codex` sub-command that opens no window, `app-server` among them, is not one)")
	if (!walk.hits.some((h) => h.name === "kitty")) missing.push("a `kitty` ancestor (the window that session stands in)")
	return missing.length ? { ok: false, kind: "missing", found, why: `not above this process: ${missing.join(" and ")}` } : { ok: true, kind: "ok", found, why: "" }
}
// Loaded HERE and only for --prove-red: a tree copied without test/ (bin/boot.mjs is not in the installer's BUS_FILES, but a copy of this repo's bin/ alone is possible) must still boot.
async function proveRedWorld() {
	const only = opt("--only", null), needsReal = PROVE_RED_REAL_ARMS.some((n) => armWanted(only, n))
	let walk = null, loadFault = null
	try { walk = (await import(new URL("../test/window-owners.mjs", import.meta.url).href)).windowOwnersAbove() } catch (e) { loadFault = `test/window-owners.mjs: ${(e && (e.code || e.message)) || e}` }
	return { needsReal, ...realSuiteWorld(walk, walk ? agentPid() : 0, loadFault) }
}
// The launch to type: attached (a background Bash of a claude session in a kitty window, or a codex's shell outside its sandbox), under borne, the caller's own `--only` kept (review 1, N6).
const proveRedLaunch = (only, stamp) => `cd ${SELF} && BORNE_MAX=2G BORNE_MO=5500 BORNE_TACHES=2000 BORNE_DUREE=9000 borne node bin/boot.mjs --prove-red${only ? ` --only '${only.replace(/'/g, `'\\''`)}'` : ""} > /tmp/comm-prove-red-${stamp}.log 2>&1`
// PURE (the arm calls it with a table): the refusal's text, by kind. `missing` -> the launch to type; `fault` -> what could not be read, NO launch line (the form is not the fault).
function refusalText(w, only, stamp) {
	const head = `✗ refused - this --prove-red would run the REAL suite (test/attack.mjs: the two arms "${PROVE_RED_REAL_ARMS.join('" and "')}")`
	if (w.kind === "fault")
		return `${head}, and it could not be judged whether what those arms need is above it: ${w.why}.\n` +
			"  Nothing was written, copied or started. This is not about how it was launched: fix what could not be read or loaded (named above), then run it again.\n" +
			"  A filtered run that selects neither real-suite arm (--only <another arm>) needs no session and is not refused."
	return `${head}, and its arms need a session above it - ${w.why}. Found above: ${w.found}.\n` +
		"  Seven of that suite's arms (A38 A46 A50 A53 A57 A59 A106) read the session above them (agentPid(): a claude or a codex window; and the kitty window it stands in). A run with neither\n" +
		"  goes red for its LAUNCH, having held the machine's heavy-command lock for its whole length (LESSONS.md §26). Nothing was written, copied or started.\n" +
		"  Type it from a shell of a claude or of a codex session that stands in a KITTY window, the codex one opened with `--no-daemon`: without it its commands run under Codex's shared server, and no window is above them (a launch with no kitty above it - `setsid -f`, cron, a unit, a shell outside the session's window - has none),\n" +
		"  as a command the session keeps attached (a claude: a background Bash; a codex: outside its sandbox, which hides the processes above), under borne (exchange/prove-red-12-10b/run.sh is that form, with a guard that stops the scope on low memory):\n" +
		`    ${proveRedLaunch(only, stamp)}\n` +
		"  A filtered run that selects neither real-suite arm (--only <another arm>) needs no session and is not refused."
}
// Exit 2 (not a verdict), before anything is written, copied or spawned: the RUNNING check and the start record come after this.
function refuseOrphan(w) {
	if (!w.needsReal || w.ok) return
	console.error(refusalText(w, opt("--only", null), new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "")))
	process.exit(2)
}
// R4: the detector's bytes, hashed the same way where the record is written and where it is read. Round 3 (N3): the record
// hashes the MODULES THAT RAN, the row this tree's bin/boot.mjs and test/boot-red.mjs - a run of another file (an untracked
// bin/boot-experiment.mjs) recorded bin/boot.mjs's hash, a green proof of bytes that never ran. Now it records its own, and
// the row says "CHANGED".
// The detector is TWO files, the tool then its arms (test/boot-red.mjs): one print over both, in that order, a NUL between.
function hashOf(...files) {
	try { const h = createHash("sha256"); files.forEach((f, i) => { if (i) h.update("\0"); h.update(readDoc(f)) }); return h.digest("hex").slice(0, 12) } catch { return null }
}
function detectorPrint(root) { return hashOf(join(root, "bin", "boot.mjs"), join(root, "test", "boot-red.mjs")) }
// R5: the `started` of a run newer than the record's own run: running, or crashed. The row reads it, and so does the
// refusal of a second run (N5), so both judge the same run.
function pendingStart(rec) {
	const st = rec && typeof rec === "object" ? rec.started : null
	return st && typeof st.at === "string" && !(typeof rec.at === "string" && rec.at >= st.at) ? st : null
}
function newestRelease(root) {
	let text
	try { text = readDoc(join(root, "CHANGELOG.md"), "utf8") } catch (e) { return { why: `CHANGELOG.md unreadable (${(e && e.code) || "?"})` } }
	// Split on EVERY "## " line and take the first part that opens with a release heading: the newest release, the same one
	// install.mjs's releases() reads first - it splits on release headings only (a lookahead), and a "## " subheading inside an
	// entry is a part this loop skips, never a release.
	for (const part of text.split(/^## /m).slice(1)) {
		const m = /^(\S+) — bus print `[0-9a-f]{12}`(?: — (\d{4}-\d{2}-\d{2}))?/.exec(part)
		if (m) return m[2] ? { label: m[1], day: m[2] } : { label: m[1], why: `release ${m[1]} carries no date` }
	}
	return { why: "CHANGELOG.md yields no release" }
}
// Kept SHORT: the --fast report is tier 0 (R10), counted in the `budget` row at every boot.
function proveRedNote(root) {
	let rec
	try { rec = JSON.parse(readDoc(join(root, PROVE_RED_FILE), "utf8")) }
	catch (e) {
		// A FAILED READ IS NOT AN ABSENT RECORD (LESSONS form E): each says which it is.
		if (e && e.code === "ENOENT") return { level: WARN, text: "NO prove-red recorded: run `node bin/boot.mjs --prove-red`", causes: ["prove-red:none"] }
		return { level: WARN, text: `the prove-red record is unreadable (${(e && e.code) || "not JSON"})`, causes: ["prove-red:unreadable"] }
	}
	if (!rec || typeof rec !== "object") return { level: WARN, text: `the prove-red record is unreadable (not its shape)`, causes: ["prove-red:unreadable"] }
	const causes = []
	// R5: a run started after the recorded one, and not finished.
	let run = ""
	const st = pendingStart(rec)
	if (st) {
		// N4: the process that wrote it, by pid + start time + boot. A pid now held by another program, even another
		// --prove-red, is gone; a `started` without start/boot (round 2's shape) cannot be judged alive, so it is not.
		if (processState(st) === "alive") run = ` · one RUNNING since ${st.at.slice(0, 16)}Z (pid ${st.pid})`
		else { run = ` · one started ${st.at.slice(0, 16)}Z and NEVER FINISHED: crashed or killed`; causes.push("prove-red:unfinished") }
	}
	if (typeof rec.at !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(rec.at) || isNaN(Date.parse(rec.at)) || !Number.isFinite(rec.secs) || !["green", "red", "pending"].includes(rec.verdict) ||
		!(typeof rec.release === "string" || rec.release === null) || typeof rec.detector !== "string" || ![true, false, null].includes(rec.dirty)) {
		// A first run in flight (or crashed) has a `started` and nothing else yet: that is not a corrupt record.
		if (rec.at === undefined && run) return { level: WARN, text: `NO prove-red finished yet${run}`, causes: causes.length ? causes : ["prove-red:none"] }
		return { level: WARN, text: `the prove-red record is unreadable (not its shape)${run}`, causes: ["prove-red:unreadable", ...causes] }
	}
	const day = rec.at.slice(0, 10)
	const verdict = rec.verdict === "pending" ? "pending explanation" : rec.verdict === "green" ? "green" : `RED (${rec.failed} row(s))`
	let text = `prove-red ${day} (${age(Date.now() - Date.parse(rec.at))} ago): ${age(rec.secs * 1000)}, ${verdict}`
	if (rec.verdict !== "green") causes.push("prove-red:" + rec.verdict)
	if (rec.dirty === true) { text += " on a DIRTY tree"; causes.push("prove-red:dirty") }
	// CHECK-fix4 S1: `null` is a `git status` that gave no answer (its limit, or no git). It was printed as NOTHING, which reads as a clean tree: it is said, and warns.
	else if (rec.dirty === null) { text += " on a tree whose state was NOT read (git status gave no answer)"; causes.push("prove-red:dirty-unknown") }
	const det = detectorPrint(root)
	if (det !== rec.detector) { text += ` - test/boot-red.mjs or bin/boot.mjs ${det === null ? "UNREADABLE, cannot compare" : "CHANGED since"}`; causes.push("prove-red:detector") }
	const rel = newestRelease(root)
	if (rel.why) { text += ` - CANNOT SAY if it predates the newest release: ${rel.why}`; causes.push("prove-red:no-release") }
	else if (rel.label !== rec.release && (rec.release !== null || rel.day > day)) { text += ` - OLDER than release ${rel.label}`; causes.push("prove-red:stale") }
	return { level: causes.length ? WARN : OK, text: text + run, causes }
}
let worst = OK
const rows = []
// `causes`: the codes a row DECLARES for what made it non-green, where it computed them.
// The close counts acknowledgements per code (`FINDINGS.md#armer`, 2nd finding); a row that
// declares none is counted on the hash of the operator's reason, as before.
// `extra`: data the CLOSE needs from a row and the reader does not - `letters` on a `field:` row.
const row = (label, level, text, causes = null, extra = null) => {
	rows.push({ label, level, text, ...(level !== OK && causes && causes.length ? { causes } : {}), ...(extra || {}) })
	if (level > worst) worst = level
}

// -- the stamps scanner (LESSONS §24, form D) ----------------------------------------------------------------------------------
// A146 (`bin/exchange-bell.mjs`, `lateStamps`) refuses, at ring time, a LETTER whose stamp sits in a minute that had not begun when
// the file was written. It does not read exchange/**/DISPOSITION*.md, BRIEF*.md, RESULT*.md, nor STATUS.md - and 2026-12-08 found
// both kinds written by hand a minute or ten ahead (the worst: a triage window, so a later triage searched the wrong suite;
// STATUS.md's NEXT stamped "21h4x" and committed at 21:37:45). This is the same rule, as a boot row, over those files.
// Same conventions as `lateStamps`: the machine's LOCAL time, an instant = the START of its minute, late = instant > the file's raw
// mtime (so "21h37" in a file written at 21:37:45 is honest), a refusal that names BOTH dates and the clock (A146 review 1 S1, N2).
// WHERE IT DIFFERS: it reads every heading, bold-lead (`**`) and italic (`*x`, the leader's byline) line, not one byline; a decade
// `H h Mx` (instant = the decade's first minute); an optional `~`; a range-checked hour 0-23 and minute 00-59.
// The leader's corpus sweep (`exchange/stamps/sweep-leader.mjs`, 12-08, 0.09 s): 111 files, 77 stamps, 15 truly ahead (1-16 min),
// 4 more FALSE (a loose MM-DD read "20:53-21:00" and "h17-21h20" as dates) - this parser's lookarounds refuse those four. Review 1
// (`exchange/stamps/REVIEW-stamps-1.md`, 12-08) measured the italic bylines (+17 true, worst 47 min) and the false reds below.
// A DATE for a stamp: the nearest `YYYY-MM-DD`, `DD/MM/YYYY` or a real `MM-DD` BEFORE it on its line (never one after it: another
// clause's date made 16 false versions of STATUS.md); else the nearest dated READ line ABOVE it in the file (a section stamp under a
// dated title); else the file's written-at day. Undated all the way and more than 12 h ahead = the DAY BEFORE (a `23h5x` heading
// written at 00:10). An `MM-DD` more than 180 days from the written-at takes the neighbouring year. A stamp inside backquotes or
// double quotes is a QUOTED one (a correction note's old stamp) and is not read, nor is a date there.
// WRITTEN-AT: the mtime; for STATUS.md also its last commit's time when the working copy IS that commit (a checkout or clone
// re-dates the file, and the leader's trigger case read green in any clone) - the smaller of the two. Git failing = the mtime alone.
// WHAT GATES: STATUS.md always; an exchange file only when its mtime is on or after STAMPS_SINCE (the guard's own day) - the 15
// older ones are history, counted in the row's text and never gating. NOT READ, named: a stamp in a body line or on a list/emoji-led
// bold line (`- **`, `1. **`, `🔴 **`: 7 of their 9 "ahead" are PLANNED hours - so LESSONS §24's own headline line, the triage window,
// stays unread and `$(date)` in the writing command is the guard there), a letter (A146's: `in/`, `out/`), a copy (`frozen*`,
// `trees`, `.git`, `node_modules`: their mtime is the copy's), a symlink, a non-regular file (a FIFO hung the scan), a stamp too
// early (copied from older text), a duration written like a stamp in a heading ("a 1h05 run"), a range like "lines 03-12" in a
// heading that is a real month/day. NAMED LIMITS, not built: an exchange file's LATER write launders an earlier late stamp (no other
// clock: exchange/ is gitignored); an undated `00h0x` typed at 23:52 reads as the same day's 00:00; a date from another clause
// BEFORE the stamp wins; the DST fold (1 h a year); `exchange/` itself a symlink is read through. A failed scan is never an empty one
// (form E): an unreadable path, a tree deeper than 12, a missing STATUS.md is said.
// NAMED by CHECK-fix1 (exchange/stamps/CHECK-fix1-stamps.md, 0 S 8 N, none met in the corpus or STATUS.md's 405 versions): the date
// carried down from a line above is that line's LAST date (a title "... - ships with the 12-22 release" dates the sections below it);
// a planned or past-event hour on a READ line still gates (6 of 405 versions; every hit > 12 h ahead was false); a section typed ahead
// across midnight under the previous day's dated title reads green (a89bafd caught it); an unpaired `"` can hide a stamp; four rules
// of fix 1 have no arm. An unreadable STATUS.md no longer exits boot at the status row (2026-12-09): that row says it, and this one lists it.
const STAMPS_SINCE = new Date(2026, 11, 9, 0, 0).getTime()
const STAMP_LINE = /^(?:#{1,6} |\*\*|\*[^*\s])/
const STAMP_AT = /(?<![\w:./])(\d{1,2})h([0-5][0-9x])(?![\w])/g
const STAMP_FULL = /(?<![\w:.\-/])(\d{4})-(\d{2})-(\d{2})(?![\w:.\-/]|\.\d)/g
const STAMP_DMY = /(?<![\w:.\-/])(\d{1,2})\/(\d{1,2})\/(\d{4})(?![\w:.\-/])/g
const STAMP_SHORT = /(?<![\w:.\-/])(\d{2})-(\d{2})(?![\w:/]|-\d|\.\d)/g
const STAMP_QUOTED = /`[^`]*`|"[^"]*"/g
const STAMP_SKIP_DIR = /^(?:frozen.*|trees|\.git|node_modules|in|out)$/
const stampsPad = (n) => String(n).padStart(2, "0")
const stampsHHMMSS = (ms) => { const d = new Date(ms); return `${stampsPad(d.getHours())}:${stampsPad(d.getMinutes())}:${stampsPad(d.getSeconds())}` }
const stampsYMD = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${stampsPad(d.getMonth() + 1)}-${stampsPad(d.getDate())}` }
const stampsSinceMD = () => { const d = new Date(STAMPS_SINCE); return `${stampsPad(d.getMonth() + 1)}-${stampsPad(d.getDate())}` }
const validDay = (y, mo, d) => { const t = new Date(y, mo - 1, d); return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d }
// Every stamp of one READ line: [{said, instant, kind}] (`kind`: the form of the date the LINE itself carries before the stamp, or
// null). `ref` is the file's written-at; `ctx.carry` the date of the nearest dated read line above (updated here).
function stampsOfLine(line, ref, ctx = { carry: null }) {
	const out = [], m = new Date(ref)
	const quoted = [...line.matchAll(STAMP_QUOTED)].map((x) => [x.index, x.index + x[0].length])
	const inQ = (i) => quoted.some(([a, b]) => i >= a && i < b)
	const dates = []
	for (const x of line.matchAll(STAMP_FULL)) if (!inQ(x.index) && validDay(+x[1], +x[2], +x[3])) dates.push({ at: x.index, y: +x[1], mo: +x[2], d: +x[3], kind: "full" })
	for (const x of line.matchAll(STAMP_DMY)) if (!inQ(x.index) && validDay(+x[3], +x[2], +x[1])) dates.push({ at: x.index, y: +x[3], mo: +x[2], d: +x[1], kind: "dmy" })
	for (const x of line.matchAll(STAMP_SHORT)) {
		const mo = +x[1], d = +x[2]
		if (inQ(x.index) || (!validDay(2024, mo, d) && !(mo === 2 && d === 29))) continue // a real month/day (a leap day is read as one)
		let y = m.getFullYear()
		const t = new Date(y, mo - 1, d).getTime()
		if (t > ref + 180 * 864e5) y--; else if (t < ref - 180 * 864e5) y++   // "12-31" read in January is last year's; "01-01" typed 12-31 is next year's
		dates.push({ at: x.index, y, mo, d, kind: "short" })
	}
	dates.sort((a, b) => a.at - b.at)
	for (const s of line.matchAll(STAMP_AT)) {
		const h = +s[1], mm = s[2][1] === "x" ? +s[2][0] * 10 : +s[2]
		if (h > 23 || mm > 59 || inQ(s.index)) continue
		const before = dates.filter((x) => x.at < s.index).pop(), dt = before || ctx.carry
		let instant = dt ? new Date(dt.y, dt.mo - 1, dt.d, h, mm).getTime() : new Date(m.getFullYear(), m.getMonth(), m.getDate(), h, mm).getTime()
		if (!dt && instant > ref + 12 * 36e5) instant = new Date(m.getFullYear(), m.getMonth(), m.getDate() - 1, h, mm).getTime()
		out.push({ said: `${s[1]}h${s[2]}`, instant, kind: before ? before.kind : null })
	}
	if (dates.length) { const l = dates[dates.length - 1]; ctx.carry = { y: l.y, mo: l.mo, d: l.d } }
	return out
}
// Is there a `.git` - a folder, a file (a worktree), a link even to nothing - in `d` or in a folder above it, where git looks? `lstat`: a link to nothing is there. A folder that
// cannot be looked into is not "there is none" (boot-greens fix 2 S1). A `.git` above a mount point, which git does not cross, counts too: that errs towards saying it.
function dotGitFrom(d) {
	for (d = resolve(d); ; d = dirname(d)) {
		try { lstatSync(join(d, ".git")); return true } catch (e) { if (!e || (e.code !== "ENOENT" && e.code !== "ENOTDIR")) return true }
		if (dirname(d) === d) return false
	}
}
// STATUS.md's last commit time when the working copy IS that commit and it is older than the mtime, else null.
// `unread` (boot-greens S4): a `git diff` that gave NO ANSWER (killed at its limit, or git refused: exit other than 0 or 1) is not "the copy differs" (exit 1, a null that is
// right): it was pushed on this list, and the `stamps` row says the commit's side was not read, where it had turned from WARN to green by comparing against the mtime alone.
function stampsCommitBound(root, mtimeMs, unread) {
	try {
		// `LC_ALL=C` and a piped stderr (boot-greens fix 1 S2): the `log` that gives no answer is told from "not a repository" / "no commit yet" by git's own words, which must not depend on the owner's language
		const git = (...a) => spawnSync("git", a, { cwd: root, encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, LC_ALL: "C" } })
		const log = git("log", "-1", "--format=%ct", "--", "STATUS.md")
		// A `log` with NO ANSWER (killed, no git, or an exit other than 0) is unread, as the diff's is below - except where git says there is nothing to read: no commit yet, or no repository here.
		// "Not a git repository" is also what git says of a corrupt HEAD and of a `.git` it cannot open (measured), so it is quiet only where there is no `.git` at all, here or above (fix 2 S1).
		// A limit: a branch whose ref file is gone reads "does not have any commits yet" too, and git cannot tell the two apart from this call.
		const said = String(log.stderr || ""), nothing = /does not have any commits yet/i.test(said) || (/not a git repository/i.test(said) && !dotGitFrom(root))
		if (log.status !== 0 && unread && (log.status === null || !nothing)) unread.push(log.status === null ? `git log did not answer${log.error && log.error.code ? ` (${log.error.code})` : ""}` : `git log exit ${log.status}`)
		const t = log.status === 0 ? parseInt(log.stdout, 10) * 1000 : NaN
		if (!(t > 0) || t >= mtimeMs) return null
		// `-c diff.autoRefreshIndex=false` (CHECK-fix4 S1): here the mtime is later than the commit, so when the bytes did not change the index's cached stat is out of
		// date, and a plain `git diff` then takes `.git/index.lock` and REWRITES the index of the repo boot reports on (and holds the lock for as long as it waits).
		// `--no-optional-locks` does not stop that write (measured); this setting does, with the same answer (git 2.53.0: exit 0, the index's inode, mtime and bytes
		// unchanged; exit 1 when the bytes differ). The arm's leg `idxKept` reddens if a boot writes the index again.
		const d = git("-c", "diff.autoRefreshIndex=false", "diff", "--quiet", "HEAD", "--", "STATUS.md")
		if (d.status !== 0 && d.status !== 1 && unread) unread.push(d.status === null ? "git diff did not answer" : `git diff exit ${d.status}`)
		return d.status === 0 ? t : null
	} catch { return null }
}
// A DOCUMENT READ THAT CANNOT HANG (boot-reads-why, 2026-12-19; REVIEW-1 N1 of status-unreadable, measured: STATUS.md as a FIFO, no output
// at the 30 s cap). `readFileSync` on a FIFO waits for a writer, on a character device it may never end: boot would print nothing and the
// SessionStart hook (20 s) would give the session no report and no reason. `statSync` never blocks, so the type is read first and anything
// that is neither a regular file nor a directory throws code ENOTREG, naming its type. A directory is left to `readFileSync` (EISDIR). A file
// swapped for a FIFO between the two calls is not covered: no tool here makes one, and the stat is the cheap half.
function docKind(st) { return st.isFIFO() ? "a FIFO" : st.isSocket() ? "a socket" : st.isCharacterDevice() ? "a character device" : st.isBlockDevice() ? "a block device" : "not a regular file" }
function readDoc(p, enc) {
	const st = statSync(p)
	if (!st.isFile() && !st.isDirectory()) throw Object.assign(new Error(`${basename(p)} is ${docKind(st)}, not a file`), { code: "ENOTREG" })
	return readFileSync(p, enc)
}
// boot-greens fix 1 (S3): is `p` a symbolic link whose target is not there? `lstat` sees the link, `stat` finds nothing (ENOENT). False for anything else, a link loop included.
function linkToNothing(p) {
	let l
	try { l = lstatSync(p) } catch { return false }
	if (!l.isSymbolicLink()) return false
	try { statSync(p); return false } catch (e) { return !!e && e.code === "ENOENT" }
}
// Walk exchange/ and read STATUS.md. Never throws; `unreadable` lists what could not be read, `noExchange` / `noStatus` say there is none.
function scanStamps(root) {
	const files = [], unreadable = [], res = { files: 0, stamps: 0, late: [], unreadable, commitUnread: [], noExchange: false, noStatus: false }
	const note = (p, e, why) => unreadable.push({ path: p.slice(root.length + 1) || p, why: why || (e && e.code) || "?" })
	const walk = (d, depth) => {
		if (depth > 12) { note(d, null, "deeper than 12 levels"); return }
		let es
		try { es = readdirSync(d, { withFileTypes: true }) } catch (e) { if (d === join(root, "exchange") && e && e.code === "ENOENT") res.noExchange = true; else note(d, e); return }
		for (const e of es) {
			const p = join(d, e.name)
			if (e.isDirectory()) { if (!STAMP_SKIP_DIR.test(e.name)) walk(p, depth + 1) }
			else if (e.isFile() && /^(?:DISPOSITION|BRIEF|RESULT).*\.md$/.test(e.name)) files.push({ p, always: false })   // regular files only: a FIFO blocks the read
		}
	}
	walk(join(root, "exchange"), 0)
	files.push({ p: join(root, "STATUS.md"), always: true })
	for (const f of files) {
		let st, txt
		try { st = statSync(f.p); txt = readDoc(f.p, "utf8") } catch (e) { if (f.always && e && e.code === "ENOENT") res.noStatus = true; else note(f.p, e); continue }
		res.files++
		const bound = f.always ? stampsCommitBound(root, st.mtimeMs, res.commitUnread) : null, ref = bound ?? st.mtimeMs, ctx = { carry: null }
		for (const [i, l] of txt.split("\n").entries()) {
			if (!STAMP_LINE.test(l)) continue
			for (const s of stampsOfLine(l, ref, ctx)) {
				res.stamps++
				if (s.instant > ref) res.late.push({ file: f.p.slice(root.length + 1), line: i + 1, said: s.said, ymd: stampsYMD(s.instant), kind: s.kind, mtimeMs: ref, bound: bound !== null, ahead: s.instant - ref, gating: f.always || st.mtimeMs >= STAMPS_SINCE })
			}
		}
	}
	return res
}
if (has("--stamps") && (has("--prove-red") || has("--close"))) { console.error("--stamps only lists the late stamps; it does not combine with --prove-red or --close (it would pre-empt them)"); process.exit(2) }
if (has("--stamps")) { // every late stamp, the way the row reads them; read-only, writes nothing
	const r = scanStamps(ROOT)
	console.log(`files ${r.files}, stamps ${r.stamps}, late ${r.late.length}${r.noExchange ? ", no exchange/" : ""}${r.noStatus ? ", no STATUS.md" : ""}${r.unreadable.length ? `, UNREADABLE ${r.unreadable.map((u) => `${u.path} ${u.why}`).join("; ")}` : ""}${r.commitUnread.length ? `, COMMIT UNREAD (${r.commitUnread[0]})` : ""}`)
	for (const x of r.late.sort((a, b) => a.ahead - b.ahead)) console.log(`${String(Math.round(x.ahead / 6e4)).padStart(5)} min  ${x.gating ? "GATES" : "older"}  ${x.file}:${x.line}  says ${x.ymd} ${x.said}, written ${stampsYMD(x.mtimeMs)} ${stampsHHMMSS(x.mtimeMs)}${x.bound ? " (last commit)" : ""}`)
	process.exit(0)
}

const age = (ms) => {
	const s = Math.max(0, Math.round(ms / 1000))
	if (s < 90) return `${s}s`
	if (s < 5400) return `${Math.round(s / 60)}m`
	if (s < 172800) return `${Math.round(s / 3600)}h`
	return `${Math.round(s / 86400)}d`
}
const dateMs = (value) => typeof value === "string" ? Date.parse(value) : NaN
const ago = (at) => Number.isFinite(at) ? `${age(Date.now() - at)} ago` : "date unknown"
/**
 * THE WATCH (bin/watch.mjs, the night watch's part 2). boot is read by THIS repo's leader only, who can start a watch in its own session and in nobody else's: so THIS tree's `watch` row may warn,
 * and a `field:` row gets one mention, always `◦`, with no level and no cause. A tree whose `.comm/config.json` has no "watch" gets not a word. The rule "is a watch alive" is `watchAlive` in
 * bin/watch.mjs (the one `takeLock` uses) and the tasks are read by `tasksCauses`, the function the watch calls: boot only asks and prints. `watch.mjs` is loaded only when a config has the key.
 * Returns null | { text, warn, causes }. This tree: a live watch OK; none OK with the line to type; a due task, a row of the tasks file that cannot be read, a tasks file, a lock or a config that
 * cannot be read, a "watch" that cannot start, WARN. What cannot be read is said (a lock is never "no watch"). Each WARN says what CLEARS it, and starting a watch clears neither a due task nor a
 * missing file: it would end at once on the task, at its second pass (30 s later) on the file, saying the same (measured, CHECK-build2-cut S1).
 */
let watchLib
/** `t` cut at a word after `n` code points, its last `tail` kept: a task's source, line and file are at its end. NOT every emoji is whole: `flat` (bin/watch.mjs) has cut the task at 200 UTF-16 units before, and one of several code points can still be cut at its joiner. */
const cutAtWord = (t, n, tail = 0) => { const x = [...String(t)]; if (x.length <= n + tail) return x.join(""); const c = x.slice(0, n).join(""), i = c.lastIndexOf(" "); return `${(i > n / 2 ? c.slice(0, i) : c).replace(/[ ,;:-]+$/, "")}...${tail ? ` ${x.slice(-tail).join("")}` : ""}` }
async function watchSaid(root, { tree = false } = {}) {
	let cfg
	try { cfg = JSON.parse(readDoc(join(root, ".comm", "config.json"), "utf8")) } catch (e) {
		if (e && (e.code === "ENOENT" || e.code === "ENOTDIR")) return null
		return { text: `${tree ? "⚠ " : ""}.comm/config.json could not be read (${(e && e.code) || "not JSON"}) - whether a watch is wanted here is NOT known${tree ? ": repair that file" : ""}`, warn: tree, causes: tree ? ["watch-unreadable:config"] : [] }
	}
	if (!cfg || typeof cfg !== "object" || !Object.prototype.hasOwnProperty.call(cfg, "watch")) return null
	if (watchLib === undefined) { try { watchLib = await import(new URL("watch.mjs", import.meta.url).href) } catch (e) { watchLib = { failed: (e && e.code) || (e && e.message) || "?" } } }
	if (watchLib.failed) return { text: `bin/watch.mjs could not be loaded (${String(watchLib.failed).slice(0, 60)}) - whether a watch runs is NOT known${tree ? ": repair bin/watch.mjs, or a file it imports" : ""}`, warn: tree, causes: tree ? ["watch-unreadable:lib"] : [] }
	let look
	try { look = watchLib.watchLook(root, cfg, tree) } catch (e) { return { text: `it could not be looked at (${(e && e.code) || (e && e.message) || "?"}) - whether a watch runs is NOT known${tree ? ": repair .comm/config.json or bin/watch.mjs" : ""}`, warn: tree, causes: tree ? ["watch-unreadable:look"] : [] } }
	if (!look) return null
	const { lock, faults: bad } = look, hasMore = bad.length > 1 ? ` (+${bad.length - 1} more)` : ""
	const invalid = `its "watch" cannot start: ${cutAtWord(bad[0] || "", 110)}${hasMore}`
	if (!tree) {   // a mention: no level, no cause, nothing about tasks
		if (bad.length) return { text: `◦ ${invalid}`, warn: false, causes: [] }
		if (lock.state === "unreadable") return { text: `◦ the watch's lock could not be read (${lock.code})`, warn: false, causes: [] }
		return { text: lock.state === "live" ? `◦ watch live: pid ${lock.rec.pid}, since ${String(lock.rec.at || "?").slice(0, 16)}Z` : "◦ no watch running", warn: false, causes: [] }
	}
	if (bad.length) return { text: `⚠ ${invalid}`, warn: true, causes: ["watch-invalid"] }
	const start = "node bin/watch.mjs, as a background command of the leader's session (from the root of this tree)"
	const unavailable = "this watch requires a Claude leader and cannot start under Codex"
	if (lock.state === "unreadable") {
		const cure = lock.code === "EJSON" || lock.code === "ESHAPE" ? (codexLeader ? `${unavailable} - remove .comm/watch/${look.agent}.json` : `start one: ${start}. It replaces this file (if an old watch still lives, both will wake you)`) : "repair or remove that file; if .comm/watch itself is at fault, repair the folder"
		return { text: `⚠ its lock .comm/watch/${look.agent}.json could not be read (${lock.code}) - whether a watch runs is NOT known; ${cure}`, warn: true, causes: ["watch-unreadable:lock"] }
	}
	if (lock.state === "live") return { text: `watch live: pid ${lock.rec.pid}, since ${String(lock.rec.at || "?").slice(0, 16)}Z`, warn: false, causes: [] }
	const file = cfg.watch.tasks, how = codexLeader ? unavailable : `when you have nothing to do: ${start}`
	if (look.tasks && !Array.isArray(look.tasks)) return { text: `⚠ no watch running, and its tasks file ${cutAtWord(file, 60, 60)} could not be read (${look.tasks.code}) - what is due is NOT known: repair or write it, or correct "tasks" in .comm/config.json`, warn: true, causes: ["watch-unreadable:tasks"] }
	if (look.tasks && look.tasks.length) {
		const f = look.tasks[0], due = f.kind === "TASK"   // the due ones come first, the oldest at the head
		return { text: `⚠ no watch running, and ${look.tasks.length} task row(s) are due or cannot be read - first: ${f.kind} ${cutAtWord(f.thing, 120, 60)}${due ? `, due ${age(Date.now() - f.since)} ago - do it, then take its row out` : " - correct that row"}; ${how}`, warn: true, causes: ["watch-task"] }
	}
	return { text: `◦ no watch running - ${how}`, warn: false, causes: [] }
}
const sha = (p) => { try { return createHash("sha256").update(readDoc(p)).digest("hex").slice(0, 12) } catch { return null } }
const git = (...a) => {
	// A LIMIT OF 5 s (CHECK-fix2 S2; it had none, and a comment saying git "does not open a non-regular file", which is false): with STATUS.md or `.gitignore` a FIFO,
	// `status --porcelain`, `ls-files` and `log` return at once, but with `.git/info/exclude` or `.gitattributes` a FIFO `status` BLOCKS (measured, killed at 2 s) - and so does `git diff`
	// (CHECK-fix5 N1: `log`, `rev-list` and `ls-files` still return in 9-12 ms), which `stampsCommitBound` asks with a limit of 3 s of its own. A null answer
	// is a command that gave none: callers must not read it as "nothing to report" (the `tree` row says the count is not known).
	// 🔴 ENDED WITH THE DEFAULT SIGNAL (SIGTERM), NEVER SIGKILL (CHECK-fix3 B1; fix 3 had SIGKILL here). `git status` takes `.git/index.lock` BEFORE it reads the exclude
	// file and drops it at the end; a git that is SIGKILLed cannot remove it. Measured on git 2.53.0 (by the check and by its disposition), `.git/info/exclude` a FIFO,
	// killed at 1 s: SIGKILL -> the lock stays and the next `git add` in that repo exits 128 until someone deletes the lock; SIGTERM -> no lock, `add` exits 0. Boot did
	// that to the repo it reports on. The `tree` row also asks with `--no-optional-locks` (no lock is taken at all), which covers what this signal cannot: a boot that is
	// itself killed from outside (the SessionStart hook's limit) while its `status` still waits. Fix 4 measured this row with both cures (no lock) and with neither (the lock).
	// NOT covered: a git that does not die of SIGTERM would hold boot - node sends the signal once and then waits for the child (measured on a child that ignores it).
	// Git does not ignore it, and an ignore set above boot is not inherited: what node spawns starts with the default (CHECK-fix4 N4, measured there: SigIgn 0 in
	// node's child). What is left is a git stuck in the kernel, and SIGKILL would not end that one either.
	try { return execFileSync("git", a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).trim() }
	catch { return null }
}


/**
 * Atomic state write, in install.mjs's idiom and for its reason: two writers touch this
 * file - the --hook branch and the gate branch - and both do read-modify-write. A
 * truncating write leaves a window in which a concurrent reader sees a partial file.
 * Review #3 flagged the race as reasoned-about but unmeasured; rename(2) removes the
 * question rather than leaving it open.
 *
 * 🔴 WHAT rename(2) DOES NOT FIX, and review #7 F2 measured it in this repository while the
 * review was being written. The pair is read-modify-write, and the gate branch read `prev`
 * at the top of the row and wrote it back AFTER the suite - twenty-six seconds later. A
 * `--close` landing in that window said `✓ CLOSED`, wrote `ackCounts` and `lastClose`, and
 * the ordinary boot then put back the snapshot it had read before the close existed. The
 * close happened, said so, and left no trace - and `ackCounts` is the evidence `CLAUDE.md`
 * makes load-bearing for amending the protocol, while `lastClose` is what the next close
 * compares STATUS.md's mtime against. Two Claude sessions in one tree is not a corner case:
 * it is the configuration `bin/claim.mjs` was shipped for, and the reviewer watched
 * `ackCounts.field:work` go 3 -> 4 -> 5 underneath them.
 *
 * So every writer goes through `updateState`, which re-reads the bytes ON DISK immediately
 * before the write and merges into those, never into a snapshot from earlier in the run.
 * The remaining window is between that read and the rename - microseconds, not the length
 * of a gate - and it is still not atomic. Losing a count in that window is recoverable;
 * losing a close was not.
 */
let updateStateWhy = null
function updateState(mutate) {
	updateStateWhy = null
	let tmp = null
	try {
		const sp = join(ROOT, ".boot-state.json")
		let disk = {}
		try { disk = JSON.parse(readDoc(sp, "utf8")) || {} } catch {}
		// A THROW IN THE MUTATOR IS NOT A WRITE FAILURE, and this reported it as one: the
		// whole body was inside one try, so a bug in the caller's callback printed ".boot-state
		// .json could not be written" and sent the reader to check permissions on a healthy
		// disk. Measured 2026-09-10 while reworking the erosion counter - the message cost more
		// time than the bug. The reason is now carried out so the caller can say which it was.
		let next
		try { next = mutate(disk) }
		catch (e) { updateStateWhy = `the close could not compute its new state: ${(e && e.message) || e}`; return false }
		if (!next) return false
		tmp = `${sp}.tmp-${process.pid}`
		writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n")
		renameSync(tmp, sp)
		return true
	} catch (e) {
		// A WRITE THAT DID NOT LAND TAKES ITS TEMP FILE WITH IT (review of the cheap prove-red, round 2, R6): left behind, it was an
		// untracked file the `tree` row warned on at every boot after. Armed in --prove-red's "a record that does not land".
		if (tmp) try { rmSync(tmp, { force: true }) } catch {}
		updateStateWhy = updateStateWhy || `.boot-state.json could not be written: ${(e && e.message) || e}`; return false
	}
	// IT REPORTS. The first version of this function swallowed its failures the way
	// `writeState` did, and for the hook and the report-size record that is right - a broken
	// instrument may not break a session. For the CLOSE it is not: the close's whole output
	// is a promise that the next boot inherits a recorded state, and a `✓ CLOSED` printed
	// over a write that did not land is the silent-instrument-reading-as-a-quiet-world shape
	// this repository keeps finding in its own rows. Found by re-reading the fix for review
	// #7 F2 rather than by any arm, which is why an arm now exists in --prove-red (test/boot-red.mjs).
}

let statusText = ""
let statusUnreadable = ""   // the error code when STATUS.md is not ENOENT and cannot be read (row 4)
// chmod u+r ONLY when it can work (CHECK-fix1 S1): the file stats, is the caller's, and has no owner read bit. EACCES also comes from a
// search bit on a directory in the path (stat then fails), and EISDIR/ENOTDIR/ELOOP/another owner have no bit the caller may set.
// Everything else names `namei -l`, which lists each path component with its type, mode and owner and stops at the one at fault.
const statusRemedy = (c, p) => {
	// ENOTREG (boot-reads-why): not a file at all, so neither chmod nor namei helps - name what it is, and the way back.
	if (c === "ENOTREG") { let k = "not a regular file"; try { k = docKind(statSync(p)) } catch {} return `it is ${k}, not a file (ls -l STATUS.md shows its type): remove it and restore the file (git restore STATUS.md)` }
	try { const s = statSync(p); if (c === "EACCES" && s.uid === process.getuid?.() && !(s.mode & 0o400)) return "restore its read bit (chmod u+r STATUS.md)" } catch {}
	return "find what blocks it (namei -l STATUS.md: each path component, its type, mode and owner)"
}
let sessionAgent = ""   // who this session is, for the registry; resolved in row 1
let thisPid = 0         // the pid of this session, for the registry; resolved in row 1
let gateDocs = []   // documents the gate suite declares it reads; feeds the fingerprint (R1)
let nextText = ""   // what the previous close said this session must do first

// The world is judged BEFORE proveRed() (test/boot-red.mjs) reads or writes anything (its RUNNING check and its start record come after).
const PROVE_RED_WORLD = has("--prove-red") ? await proveRedWorld() : null
if (has("--prove-red")) {
	// The arms are test/boot-red.mjs, loaded only here: a tree copied without test/ still boots.
	const at = new URL("../test/boot-red.mjs", import.meta.url)
	if (!existsSync(at)) { console.error("✗ refused - --prove-red needs test/boot-red.mjs beside this bin/, and it is not there"); process.exit(2) }
	const red = await import(at.href)   // a fault INSIDE it is Node's to say, with its line
	refuseOrphan(PROVE_RED_WORLD)
	const parts = has("--resume-proof") ? red.proofParts() : null
	const binary = parts ? (await import(new URL("../hook/build.mjs", import.meta.url).href)).binaryIn() : null
	red.proveRed({ parts, binary, opt, SELF, SELFFILE: fileURLToPath(import.meta.url), PROVE_RED_FILE, PROVE_RED_REAL_ARMS, PROVE_RED_WORLD, armWanted, proveRedLaunch, realSuiteWorld, refusalText,
		hashOf, detectorPrint, pendingStart, newestRelease, age, sha, OK, UNKNOWN, WARN, RED, GATE_BACKSTOP_MS })
}

/**
 * When run FROM the SessionStart hook, boot is handed the payload that no other
 * vantage point can see. One field in it decides whether the self-reboot loop is
 * buildable at all: `source`, which is `"startup"` on a launch and is EXPECTED to be
 * `"clear"` after `/clear` - expected, never observed, and unobservable from a
 * headless probe. So rather than ask anyone to go and test it, every hook firing
 * records what it saw. The answer arrives the first time someone clears in this repo.
 *
 * Everything here is wrapped: a hook that throws is a hook that breaks a session.
 */
let payload = null
if (has("--hook")) {
	// 🔴 `--hook` WRITES THE MACHINE'S SESSION REGISTRY, and `--root` does not govern that write (review #7 F13): it files
	// `$CLAUDE_COMM_RUNTIME/claude-comm/sessions/<pid>.json` for the CALLING process, always on the live machine and the
	// live session, and `bin/context.mjs` is keyed on it: a probe rooted at a throwaway checkout replaced this session's
	// registry entry with a scratchpad transcript path while review #7 was being written.
	//
	// So a `--hook` aimed at another tree must ALSO have been aimed away from the machine's
	// registry. That is one env var, the arms already set it, and a person at a prompt gets a
	// refusal instead of a silently corrupted instrument. Refusing is safe here: the real
	// SessionStart hook passes no `--root` (see .claude/settings.json), so this branch is
	// unreachable from it.
	if (resolve(ROOT) !== resolve(SELF) && !process.env.CLAUDE_COMM_RUNTIME) {
		const msg = "boot: --hook --root <other tree> writes the machine-global session registry, which --root does not govern:\n" +
			`  the entry for THIS pid would name what a probe of ${ROOT} hands it.\n` +
			"  Set CLAUDE_COMM_RUNTIME to a throwaway directory first, or drop --root.\n"
		process.stdout.write(msg)
		process.stderr.write(msg)
		process.exit(2)
	}
	// R8: readFileSync(0) waits for EOF, so this hangs silently at a terminal. The
	// SessionStart hook closes the pipe, but `|| true` in settings.json only rewrites an
	// exit code - it does nothing about a hang, and the 20 s timeout is the harness's
	// promise, not this repo's.
	if (process.stdin.isTTY) {
		console.error("boot: --hook reads a hook payload on stdin; there is none at a terminal")
		process.exit(2)
	}
	try { payload = JSON.parse(readFileSync(0, "utf8")) } catch { payload = null }
	// A SUB-AGENT'S COMPACTION IS NOT THIS SESSION'S START (FINDINGS.md#subagent-start): the runtime fires this hook there too, with
	// the session's transcript_path and, since Claude Code 2.1.323, an `agent_id`. It was counted as a start and got this whole
	// report (6.9 KB, 4 to 10 s) into the sub-agent's context, four times on 2026-12-20. Nothing is written, nothing said: the bus's stub,
	// fired beside this one, leaves the line that tells it happened.
	if (payload && typeof payload.agent_id === "string" && payload.agent_id !== "") process.exit(0)
	if (payload && payload.source) {
		updateState((st) => {
			st.sources = st.sources || {}
			st.sources[payload.source] = (st.sources[payload.source] || 0) + 1
			st.lastSource = payload.source
			st.lastSourceAt = new Date().toISOString()
			return st
		})
	}
}

// The closest window identifies a manual caller. A SessionStart hook still belongs to Claude.
// The reading budget and watch belong to the configured leader, even when a helper asks.
const quote = path => "'" + path.replaceAll("'", "'\\''") + "'"
let codexLeader = false
let treeLeader = "leader", treeRoster = null
try { const c = JSON.parse(readDoc(join(ROOT, ".comm", "config.json"), "utf8")); treeLeader = c.leader || treeLeader; treeRoster = c.agents || null; codexLeader = programFor(c, treeLeader) === "codex" } catch {}
const claudePid = sessionPid()
const windowPid = has("--hook") ? claudePid : agentPid()
const codexPid = windowPid && windowPid !== claudePid ? windowPid : 0
const hiddenCodex = codexLeader && !windowPid && !has("--hook")

// -- 1. session identity, read the way every other scanner reads it ----------
{
	// The walk itself lives in bin/session-registry.mjs, imported by boot, by
	// bin/context.mjs and by the generated field hook stub. It used to be written out
	// here and again there; three copies of "which pid is this session" is three
	// chances for them to disagree about the answer every instrument is keyed on.
	const session = windowPid
	let env = null
	if (session) {
		try {
			env = new Map()
			for (const kv of readFileSync(`/proc/${session}/environ`, "utf8").split("\0")) {
				const i = kv.indexOf("=")
				if (i > 0) env.set(kv.slice(0, i), kv.slice(i + 1))
			}
		} catch { env = null }
	}
	thisPid = session
	// Without a window, whoami inherits the shell's declaration.
	const declared = env ? (env.get("CLAUDE_COMM_AGENT") || "").trim()
		: hiddenCodex || codexPid ? (process.env.CLAUDE_COMM_AGENT || "").trim() : ""
	// The registry needs a subject and this is the only place that resolves one. An off-bus
	// session is recorded under a name that says exactly what it is rather than dropped.
	// F7 (review #5). This was `declared || "unnamed"` - the env var alone - while the
	// field stub asks the BUS, which also matches a directory against the roster. Two rules
	// for one name, writing the same two instruments: measured, a session declaring nothing
	// in ~/Dev/mira/helix is `helix` to the stub and would be `unnamed` here. Latent
	// only because this repo carries no roster; live the moment a self-rebooting leader
	// runs boot somewhere that does. The bus is the single place identity is resolved, so
	// this asks it, exactly as the stub does, and keeps the env var as the first authority
	// because `whoami` gives it precedence too.
	// G7 (review #5): `declared ||` short-circuited PAST the bus. `whoami` gives the env var
	// precedence only after two tests - the name must be in the roster, and the caller's
	// root must be the target's - and returns nothing otherwise. So a name the bus REFUSES
	// was being written into both instruments as fact. The bus is asked first now; a
	// declared name still wins, but it wins through the checks instead of around them.
	const deliberate = declared === "none"
	let windowFolder
	if (session && !deliberate) {
		try { windowFolder = readlinkSync(`/proc/${session}/cwd`) } catch {}
	}
	const { agent, problem } = deliberate ? {} : askBus(windowFolder || ROOT, codexPid && env ? declared : undefined)
	const unasked = !!problem
	sessionAgent = agent || "unnamed"
	const kitty = (env && env.get("KITTY_LISTEN_ON") || "").match(/kitty-(\d+)/)
	const where = codexPid ? `codex /proc/${session}` : session ? `/proc/${session}`
		: hiddenCodex ? "no visible agent window - run outside the sandbox from a kitty window opened with codex --no-daemon" : "no claude ancestor"
	const src = payload && payload.source ? ` - started: ${payload.source}` : ""
	// THE ROW REPORTS WHAT THE BUS RESOLVED, not whether an environment variable was typed.
	//
	// Found 2026-09-05, from the owner asking whether agents could set `CLAUDE_COMM_AGENT`
	// themselves. Measured first, and the measurement made the question moot: NOT ONE live
	// session in `~/Dev/mira` declares it, and `comm who` names all of them correctly - by
	// directory, which is what `whoami` falls back to and what delivery has always anchored
	// on. The variable was never needed for the ordinary case.
	//
	// 🔴 But this row said it was. Three lines above, `askBus` resolves the identity the way
	// the field stub does - and this line THREW THAT ANSWER AWAY and printed
	// "no CLAUDE_COMM_AGENT - off the bus" whenever the variable was absent. So a `db` agent
	// that is on the bus, receiving mail and recording as `db` in both instruments, was told
	// by the most-read line of the most-read report that it was off the bus. That is this
	// project's signature defect - a row naming something other than what it measured - sat
	// in the first row of its own boot protocol, and it is the reason a person types the
	// variable at every launch: the tool told them to.
	//
	// Three states, and they are genuinely different: DECLARED (someone overrode it), by
	// DIRECTORY (the ordinary case, and it is on the bus), and off the bus (no roster match
	// at all - which is what this repo itself is, having no `.comm/` of its own).
	const onBus = sessionAgent && sessionAgent !== "unnamed"
	// 🔴 FOUR STATES, NOT THREE — and the fix for the defect above moved it rather than
	// removed it (review #7 F4). `declared` is the raw environment variable; `sessionAgent`
	// is what the BUS resolved three lines up, and this branch discarded it again — the same
	// sentence the comment above says was fixed, now in the present case instead of the
	// absent one. Measured, one variable, same fixture: `=none` and `=bogus` are REFUSED by
	// `whoami` (not in the roster) and record as `unnamed`, while `=leader` is
	// honoured — and all three printed the identical `declared "X"` with no mention of the
	// bus at all. A session that typed a typo is off the bus and was told its declaration
	// took.
	//
	// `none` is not a typo: `comm who` prints it as the documented way to take a session OFF
	// the bus deliberately, so it is the one refusal that is not a fault.
	const refused = !unasked && declared && !onBus
	const how = unasked
		? (declared ? `declared "${declared}" - ` : "") +
			`the bus could not be asked here (${problem}) - identity unknown, recording as unnamed. From the window folder retry node ${quote(join(ROOT, "bin", "comm.mjs"))} whoami --agent-root ${windowFolder ? quote(windowFolder) : '"$PWD"'}`
		: declared
		? (onBus && sessionAgent === declared ? `declared "${declared}" - honoured by the bus`
			: onBus ? `declared "${declared}" but the bus resolved "${sessionAgent}" - the record follows the bus`
			: deliberate ? `declared "none" - deliberately OFF the bus (the documented recipe); it receives nothing and records as unnamed`
			: `declared "${declared}" - REFUSED by the bus: no such agent on this roster, so this session is OFF the bus and records as unnamed`)
		: onBus ? `"${sessionAgent}" by directory - on the bus, no CLAUDE_COMM_AGENT needed`
		: "not on any roster here - off the bus"

	// 🔴 THE AUTHOR IS NOT EXEMPT FROM HIS OWN TOOL, and this row printed the exemption in
	// GREEN for weeks. `~/Dev/claude-comm` was the one project on this machine with no
	// `.comm/config.json`, so `bin/launch.mjs` - written here, verified here, installed in
	// two field trees - could not launch an agent IN THE FOLDER IT LIVES IN, and `review/`
	// had never been created. The owner had already written the rule three days earlier:
	// they must not have to remind anyone at all that the tool exists and that it must be
	// used. LESSONS.md §1, form A.
	//
	// "off the bus" is a NEUTRAL FACT for an ordinary project and a DEFECT for this one, so
	// the row cannot judge it without knowing which it is looking at. The test is whether
	// this root SHIPS the bus: an installer and a bus beside it. That is also true of a
	// fresh clone, where it is the right thing to say - nobody has run the installer yet.
	//
	// Knowing the rule does not protect you; running a control does. Armed as
	// "session: a root that SHIPS the bus and is not ON it".
	const shipsTheBus = existsSync(join(ROOT, "install.mjs")) && existsSync(join(ROOT, "bin", "comm.mjs"))
	const authorExempt = shipsTheBus && !existsSync(join(ROOT, ".comm", "config.json"))
	row("session", unasked || (refused && !deliberate) || authorExempt ? WARN : OK, `${how} (${where})` +
		`${kitty ? ` - kitty win ${kitty[1]}` : ""}${src}` +
		(authorExempt ? ` - ⚠ THE ROOT AT ${ROOT} SHIPS THE BUS AND IS NOT ON IT: no .comm/config.json` +
			" there, so launch.mjs cannot start an agent in it. Run: node install.mjs . --add-agent <name>=<dir>" : ""))
}

/**
 * The agent name as the BUS resolves it - never a second implementation of the rule.
 * A negative reply ({}) is distinct from a failed query ({ problem }).
 * In a sandbox spawnSync can report both status 0 and EPERM, with no output.
 */
function askBus(cwd, declared) {
	const failure = e => {
		const code = e?.code || (/^E[A-Z]+$/.test(e?.message) && e.message) || e?.name || "unknown error"
		return { problem: code === "ETIMEDOUT" ? "timed out after 5 s"
			: code === "ENOENT" ? "window folder or executable missing (ENOENT)" : `whoami failed (${code})` }
	}
	try {
		const r = spawnSync(process.execPath, [join(ROOT, "bin", "comm.mjs"), "whoami", "--agent-root", cwd],
			{ cwd, encoding: "utf8", timeout: 5000, ...(declared === undefined ? {} : { env: { ...process.env, CLAUDE_COMM_AGENT: declared } }) })
		if (r.error) return failure(r.error)
		if (r.signal) return { problem: "killed by " + r.signal }
		// An unhandled Node error and an unusable roster also exit 1. Never echo arbitrary stderr.
		const err = r.stderr || ""
		if (r.status === 1 && (!err || err.replace(/\r?\n$/, "") === "no .comm/ found above cwd. Run `comm init` at your project root.")) return {}
		if (r.status !== 0) return { problem: `exit ${r.status}` + (err ? " with a diagnostic" : "") }
		const agent = r.stdout?.trim()
		return agent ? { agent } : { problem: "empty reply" }
	} catch (e) { return failure(e) }
}

// -- 1c. the session registry: which transcript is THIS pid writing NOW? -----
/**
 * `bin/context.mjs` used to answer that from the scratch directory a process holds
 * open, and that names the session the process was LAUNCHED as - forever. After a
 * `/clear` it reports a DEAD session's final context with exit 0
 * (`FINDINGS.md#clear-blind`), which would have made a self-rebooting leader reboot
 * forever while looking like a working feature.
 *
 * The SessionStart hook is the only vantage point on this machine that is HANDED the
 * live session's transcript, so it is the only thing entitled to write this down.
 * Recording it is therefore a hook-path job, and every other caller only reads.
 *
 * Two rules this row is held to, both paid for:
 *
 *   · A HOOK MUST NOT BREAK A SESSION - `record` returns reasons, never throws.
 *   · THE WRITE IS VERIFIED BY RE-READING IT (R3(b)). A write whose success is the
 *     child's own opinion of itself is not a measurement; this one is read back through
 *     `lookup`, the same function `bin/context.mjs` will use, and must come back with
 *     the same transcript.
 */
if (codexPid) {
	row("registry", OK, `codex pid ${codexPid} - the Claude transcript registry and bin/context.mjs do not cover this window`)
} else {
	// F4 (review #5). At `SessionStart` the payload's `transcript_path` is a PROMISE, not
	// a file: Claude Code creates it afterwards. Measured on two real cold starts, the gap
	// was 9.1 s and 18.6 s - so the row this project reads at every session start was ⚠ on
	// every cold start, for a state that is not a defect. That is the "train people to
	// ignore the row" failure this same file warns about two branches down, and it spends
	// the --close ack budget that is meant to BE the drift signal. The existence check is
	// right on the read path and wrong on the write path; `at` is the field that tells them
	// apart, and until now nothing had ever asked it a question. 120 s is ~6x the largest
	// gap measured; past it, a missing transcript is a real fault again.
	const PROMISE_GRACE_MS = 120_000
	const justPromised = (e) => {
		const t = Date.parse(e && e.at || "")
		return Number.isFinite(t) && Date.now() - t < PROMISE_GRACE_MS
	}
	let wrote = null
	if (has("--hook")) {
		const tp = payload && typeof payload.transcript_path === "string" ? payload.transcript_path : ""
		wrote = registryRecord({ pid: thisPid, transcript: tp, agent: sessionAgent, source: payload && payload.source })
	}
	const back = registryLookup(thisPid)
	const where = registryDir()
	if (has("--hook")) {
		if (!wrote.ok) {
			row("registry", WARN, `THIS SESSION WAS NOT RECORDED (${wrote.why}) - bin/context.mjs will REFUSE for it`, ["not-recorded"])
		} else if (!back.ok || back.transcript !== wrote.transcript) {
			// The re-read is the whole point: a write nobody read back is a claim.
			row("registry", WARN, `THE WRITE WAS NOT SEEN BY THE RE-READ (${back.ok ? `it names ${basename(back.transcript)}` : back.why})`, ["write-unseen"])
		} else if (!existsSync(back.transcript) && !justPromised(back)) {
			row("registry", WARN, `recorded ${basename(back.transcript)} for pid ${thisPid}, and that file does not exist`, ["transcript-missing"])
		} else if (!existsSync(back.transcript)) {
			row("registry", OK, `pid ${thisPid} -> ${basename(back.transcript)} (${back.source || "no source"}) - written and re-read - ${where}`)
		} else {
			row("registry", OK, `pid ${thisPid} -> ${basename(back.transcript)} (${back.source || "no source"}) - written and re-read - ${where}`)
		}
	} else if (!thisPid) {
		// Not a session at all: a script, a cron shell, a fixture run. There is nothing
		// to register, and inventing a warning here would train people to ignore the row.
		row("registry", OK, "no visible agent window - nothing to register")
	} else if (back.ok && !existsSync(back.transcript) && !justPromised(back)) {
		// The row used to say "bin/context.mjs can resolve this session" on the strength of
		// a lookup alone - a claim about ANOTHER tool that this one had not checked. When
		// a stale entry named a file that did not exist, context refused and the row stayed
		// green: a green row over a dead sensor, which is the one shape this project keeps
		// paying for. If the row is going to speak for the reader, it reads what the reader
		// reads.
		row("registry", WARN, `pid ${thisPid} -> ${basename(back.transcript)}, and that file is GONE - bin/context.mjs will REFUSE`, ["transcript-gone"])
	} else if (back.ok) {
		row("registry", OK, `pid ${thisPid} -> ${basename(back.transcript)} (${back.source || "no source"}) - bin/context.mjs can resolve this session`)
	} else {
		// Truthful and self-healing: the next SessionStart in this process records it.
		// Until then `bin/context.mjs` refuses for this session, which is the point.
		row("registry", WARN, `${back.why} - bin/context.mjs will REFUSE for this session (--transcript still answers)`, ["unresolved"])
	}
}

// -- 1c. this tree's own resource claims ---------------------------------------
// Review #11 R4: `#peer-state` said "this repo's own claims still gate" and NO row read them -
// the `field:` loop, the only reader of claims, excludes ROOT by design. A guard in the prose
// that does not exist in the code (LESSONS form A, the author exempt). Silent when there is
// nothing to read, like the field's own claim check: one directory listing per boot.
{
	let files = []
	try { files = readdirSync(join(ROOT, ".comm", "claims")).filter((f) => f.endsWith(".json")) }
	catch (e) { if (e && e.code !== "ENOENT") files = null }
	if (files === null) row("claims", WARN, `${join(ROOT, ".comm", "claims")} could not be read - a claim may be there`, ["unreadable"])
	else if (files.length) {
		let cl = null
		try {
			const r = spawnSync(process.execPath, [join(ROOT, "bin", "claim.mjs"), "list", "--json", "--root", ROOT], { encoding: "utf8", timeout: 5000 })
			cl = JSON.parse(r.stdout).claims || []
		} catch {}
		if (!cl) row("claims", WARN, `${files.length} claim file(s) here and bin/claim.mjs could not be asked about them`, ["unasked"])
		else {
			const bad = cl.filter((c) => c.state !== "held")
			row("claims", bad.length ? WARN : OK, [
				...bad.map((c) => `⚠ CLAIM ${c.resource}: ${c.note || c.state}`),
				...(cl.length - bad.length ? [`${cl.length - bad.length} held: ${cl.filter((c) => c.state === "held").map((c) => c.resource).join(", ")}`] : []),
			].join(" - "), bad.map((c) => `${c.resource}=${c.state}`))
		}
	}
}

// install --check's marked line for roster folders that are not the project's agent (install.mjs section 1b): read, never scraped.
const nestedOf = (stdout) => {
	const m = /^claude-comm-nested: (.*)$/m.exec(stdout || "")
	try { const v = m ? JSON.parse(m[1]) : []; return Array.isArray(v) ? v.filter((x) => x && typeof x.folder === "string") : [] } catch { return [] }
}
// Each kind in install's words (section 1b): an alias names the agent its hook speaks for, a broken .claude what it is.
// THREE NAMES, THEN A COUNT. A release that changes the hook's command line drifts every agent folder of every field at once: on 2026-12-28 the 14 `field:` rows were 6.3 KB of a 9.9 KB report, one row
// 34 names long, and tier 0 went red for it in every session until the last field was installed. The remedy is the same for one file or thirty-four, and the command printed after the count gives them all.
// WHICH three (review of 12-28, S2): first what nothing else in the row says and is not an agent's file (`.gitignore` without its `.comm/` rule, a bus file MISSING there), then the agents' `.claude/` files, and last
// the bus files that `STALE vs repo:` names in the same row. The installer lists the bus first: in its order the three names said that part twice and hid the rest.
// THE COMMAND NAMES THE FOLDER (S1): `install.mjs --check` alone judges the folder it is typed in - typed here it said "in sync", exit 0, about this repo, for a field with 22 drifted files.
// The CAUSE is not cut (`about(drifted)`, below; a signature over 60 characters): a drift that moves past the third name is still another drift.
const DRIFT_NAMED = 3
const driftSaid = (files, dir, staleSaid) => {
	const rank = (f) => staleSaid.includes(f) ? 2 : /(^|\/)\.claude\//.test(f) ? 1 : 0
	const named = [...files].sort((a, b) => rank(a) - rank(b)).slice(0, DRIFT_NAMED), at = relative(ROOT, dir) || "."
	return `DRIFT: ${named.join(", ")}${files.length > DRIFT_NAMED ? ` +${files.length - DRIFT_NAMED} more (node install.mjs ${/^[\w./-]+$/.test(at) ? at : `'${at.replace(/'/g, "'\\''")}'`} --check)` : ""}`
}
const nestedSaid = (away) => `nested: ${away.map((x) => `${x.folder} ${x.kind === "alias" ? `speaks for ${typeof x.speaksFor === "string" ? x.speaksFor : "no agent"}`
	: x.kind === "broken" ? "has a .claude linked to nothing" : `meets ${x.bus ? "another bus" : "no bus"}`}`).join(", ")}`

// THE LIMIT ON `install.mjs --check` (boot-reads-why fix 2, CHECK-fix1 B1; 5 s since fix 3, CHECK-fix2 S1): every node child boot waits for has one; this call per field
// project had NONE, and a project whose `.claude/settings.json` (or the kit's CHANGELOG.md) is a FIFO blocked the whole boot in the installer. 5 s is the limit every other
// per-project child has (a normal check takes ~0.2 s, measured): the SessionStart hook is killed at 20 s and prints nothing before the end, so one silent project must not
// be able to use that up (15 s of this, then `comm who`'s 5 s, was 20 s for ONE project). A project whose `.comm/config.json` is not a file is not asked at all (field loop).
// THE HOOK'S 20 s ARE STILL NOT SAFE (CHECK-fix4 N3; named, not built). The sums (CHECK-fix5 N1: the first version of this comment counted three waits of 5 s and no more):
// a fast boot is ~3.8 s, and three 5 s waits ALONE would end at ~18.8 s. But a `.git/info/exclude` that is a FIFO blocks `git diff` as well as `git status` (each killed at its
// limit, measured), and when STATUS.md is newer than its commit that one file costs 3 s (the diff) + 5 s (the status) = 8 s: the exclude file alone ends at ~12 s, with ONE silent
// project at ~17 s, with TWO at ~22 s - past the limit. So three reads that each wait their limit do NOT fit in 20 s when one of them is the exclude file; three 5 s waits fit only
// when none of them is. Under load, where the check's brief puts a fast boot at 18 s, ONE wait - a silent project, or a `git status` that gives no answer - ends past the limit:
// the session gets no report. (Since 2026-12-27 silent PROJECTS wait side by side, three at a time: the sums above are one after the other.) That is still better than no limit (boot never returned). One deadline for the whole boot would close it; a smaller limit per child would not.
// A CONSTANT (CHECK-fix3 S2): `CLAUDE_COMM_BOOT_CHECK_MS` could shorten it and only the arm set it (2 s). That was three times the slowest check measured on a loaded
// machine (662 ms), so a slow check could redden the arm for the installer; and no leg tested the default. The arm now waits the real 5 s (leg `setFifo` asks for
// "did not answer in 5 s"), nothing else read the variable, and it is gone. Of the children boot waits for, the others have a limit of their own
// (comm/claim 5 s, leak-check 30 s and 5 s, the gate's watchdog its backstop) and `git` (`git()` above: 5 s, since `status` blocks on a FIFO `.git/info/exclude`).
const CHECK_MS = 5000
const timedOut = (r) => !!(r && r.error && r.error.code === "ETIMEDOUT")

// -- 1d. this repo's OWN installed bus, against its own code -----------------
// LESSONS form A, measured twice on 2026-09-18: this tree ran `2026-09-11.7` while the field
// ran `.8`, and no row said so, because the `field:` loop excludes ROOT by design (review #11
// E, #11b S2). The delivery that reaches THIS session goes through `.comm/bin` and the stubs,
// not `bin/`. Silent when this root has no install, like every row about something absent.
if (existsSync(join(ROOT, ".comm", "bin"))) {
	const chk = spawnSync(process.execPath, [join(ROOT, "install.mjs"), ROOT, "--check"], { encoding: "utf8", timeout: CHECK_MS, killSignal: "SIGKILL" })
	let behind = []
	const decl = /^claude-comm-drift: (.*)$/m.exec(chk.stdout || "")
	if (decl) { try { const v = JSON.parse(decl[1]); if (Array.isArray(v)) behind = v.filter((x) => typeof x === "string") } catch {} }
	const list = [...behind].sort().join(",")
	// A ROSTER FOLDER THAT IS NOT THIS PROJECT'S AGENT has a marked line of its own (install.mjs section 1b): read by its name,
	// never as "behind" - REVIEW-notice-cut-5 F2 measured this row calling it a bus BEHIND its code, every clause false.
	const away = nestedOf(chk.stdout), awayL = away.map((x) => x.folder).sort().join(",")
	// A check that did not answer is neither "in sync" nor "behind": it said nothing (status null). Said as that, never as drift (forms D, E).
	if (timedOut(chk)) row("bus", WARN, `\`install.mjs --check\` did not answer in ${CHECK_MS / 1000} s - whether this repo's installed bus matches its own code is NOT known (it may be waiting on a file that is not a regular file)`, ["check-unanswered"])
	else if (chk.status === 0) row("bus", OK, "this repo's installed bus and hook stubs match its own code" + (existsSync(join(ROOT, ".comm", "bin", "comm-hook")) ? "" : " - no program (hook/)"))
	else if (away.length && !behind.length) row("bus", WARN, `this repo's roster has ${away.length} folder(s) that are not its agent: ${nestedSaid(away)} - ` +
		`this project's mail to them is never handed over. \`node install.mjs . --check\` names the two choices`,
		[`nested:${awayL.length > 60 ? `${away.length}#${causeSig(awayL)}` : awayL}`])
	else row("bus", WARN, `this repo runs an installed bus BEHIND its own code: ${behind.length ? behind.join(", ") : `install --check refused (exit ${chk.status})`}` +
		` - the delivery reaching THIS session is not what bin/ says. \`node install.mjs .\`` + (away.length ? `; and ${nestedSaid(away)}` : ""),
		[`behind:${!behind.length ? "refused" : list.length > 60 ? `${behind.length}#${causeSig(list)}` : list}`,
			...(away.length ? [`nested:${awayL.length > 60 ? `${away.length}#${causeSig(awayL)}` : awayL}`] : [])])
}

// -- 1e. this repo's OWN mail --------------------------------------------------
// 2026-09-20 the close passed with review #13's report in MY inbox: the Stop hook drained it after the close and
// STATUS.md was its only carrier for a week (`FINDINGS.md#own-mail`). The `field:` loop excludes ROOT, so no row read
// this tree's inboxes at all - LESSONS form A a fourth time, after claims, the bus and the notes above.
// The subject is the tree's LEADER, not "this session": the close is the leader's act, and askBus resolves through
// the live session's cwd, so a row keyed on it would measure whoever runs the control. Mail for another agent here
// follows the field's rule (`#peer-state`): waiting for a relaunch its sender was TOLD of is shown; otherwise it
// gates. Silent when every inbox is empty; an inbox that cannot be read says so (form E).
{
	const ibx = join(ROOT, ".comm", "inbox")
	const leader = treeLeader, roster = treeRoster
	let dirs = []
	try { dirs = readdirSync(ibx) } catch (e) { if (e && e.code !== "ENOENT") dirs = null }
	const box = new Map(), bad = []
	for (const a of dirs || []) {
		let files = []
		try { files = readdirSync(join(ibx, a)).filter((f) => f.endsWith(".json")).sort() } catch (e) { if (!e || e.code !== "ENOTDIR") bad.push(a); continue }
		for (const f of files) {
			try { const m = JSON.parse(readDoc(join(ibx, a, f), "utf8")); if (!m) throw 0; (box.get(a) || box.set(a, []).get(a)).push(m) } catch { bad.push(`${a}/${f}`) }
		}
	}
	// a message file is hand-writable: each field on one line and cut, so that none puts a line of its own in this report
	const said = (v, n) => (typeof v === "string" ? v : "?").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").slice(0, n)
	const mine = box.get(leader) || [], others = [...box.entries()].filter(([a]) => a !== leader)
	if (dirs === null || bad.length) row("mail", WARN, `${dirs === null ? ibx : bad.join(", ")} could not be read - mail for this tree may be there`, ["unreadable"])
	else if (mine.length || others.length) {
		let live = null
		if (others.length) {
			try { live = JSON.parse(spawnSync(process.execPath, [join(ROOT, "bin", "comm.mjs"), "who", "--json"], { cwd: ROOT, encoding: "utf8", timeout: 5000 }).stdout).agents || null } catch {}
		}
		const running = (a) => live && ((live[a] && live[a].pids) || []).length > 0
		const untold = live ? others.filter(([a, ms]) => (!roster || Object.prototype.hasOwnProperty.call(roster, a)) && !running(a) && ms.some((m) => m.to_state !== "not-running")).map(([a]) => a) : []
		const parts = [], causes = []
		if (mine.length) {
			parts.push(`⚠ ${mine.length} for ${leader}, UNREAD: ${mine.slice(0, 2).map((m) => `${said(m.from, 64)} [${said(m.kind, 16)}] ${said(m.ts, 16)} ref: ${said(m.refPath || m.ref, 400)}`).join("; ")}${mine.length > 2 ? "; …" : ""}` +
				` - read before closing: node .comm/bin/comm.mjs inbox, then comm dismiss ${leader} --id <id> for each one acted on`)
			causes.push("own-unread")
		}
		if (others.length && !live) { parts.push(`mail for ${others.map(([a, ms]) => `${a} (${ms.length})`).join(", ")} and the bus could not say who is running`); causes.push("unasked") }
		// A name on NO roster: no hook delivers it and no relaunch can - the field's third state (review #7 F3), which
		// this row claimed to follow and did not (review #15 §2). Checked before liveness: it needs no bus to answer.
		const lost = roster ? others.filter(([a]) => !Object.prototype.hasOwnProperty.call(roster, a)) : []
		for (const [a, ms] of lost) parts.push(`⚠ ${a} (${ms.length}) is on NO roster - nothing can ever deliver it`)
		if (lost.length) causes.push(`unaddressable:${lost.map(([a]) => a).join(",")}`)
		for (const [a, ms] of others) {
			if (!live || lost.some(([x]) => x === a)) continue
			parts.push(running(a) ? `${a} (${ms.length}) waits for a running agent's next turn end`
				: untold.includes(a) ? `⚠ ${a} (${ms.length}) NOT RUNNING and its sender was not told it would wait for a relaunch`
				: `◦ ${a} (${ms.length}) waits for a relaunch - its sender was told`)
		}
		if (untold.length) causes.push(`stranded-untold:${untold.join(",")}`)
		row("mail", causes.length ? WARN : OK, parts.join(" - "), causes.length ? causes : null)
	}
}

// -- 1e2. the leader's watch of THIS tree (the `field:` loop excludes ROOT; a field gets a mention in its own row) ----
// A tree whose `.comm/config.json` has no "watch" gets no row. No test of the session: a session start, a /clear, a resume and a run by hand say the same.
{
	const w = await watchSaid(ROOT, { tree: true })
	if (w) row("watch", w.warn ? WARN : OK, w.text, w.causes)
}

// -- 1f. a private word in what this repo would publish ------------------------
// 2026-09-27: a private project's name sat in 105 lines of 15 files and 35 commit messages of this PUBLIC repo, and a
// home path beside it - three weeks of measured field notes, written by me. The owner had the repo deleted and rebuilt
// (`FINDINGS.md#leak-check`). The words live outside every repo; this row runs the scanner the git hooks run: the
// tracked tree, and EVERY commit (object, paths, blobs) since the last clean scan - review #16: reading only messages
// and the tip let a removed word go public. It finds the hooks where git RUNS them (a worktree, core.hooksPath), and a
// scanner that failed or is missing says so: a check that could not run never reads as clean (form E).
{
	const lc = join(ROOT, "bin", "leak-check.mjs")
	if (existsSync(join(ROOT, ".git")) && !existsSync(lc)) row("leak", WARN, "bin/leak-check.mjs is MISSING - nothing checks what this repo publishes", ["missing"])
	else if (existsSync(lc)) {
		const r = spawnSync(process.execPath, [lc, "--all-cached"], { cwd: ROOT, encoding: "utf8", timeout: 30000 })
		const n = Number((/(\d+) private word/.exec(r.stderr || "") || [])[1] || 0)
		// Byte for byte against what --install-hooks writes NOW (review #17 §3): a v1 hook, a hook naming a scanner path that
		// no longer exists, or one holding the word only in a comment all read "in place" to a substring test.
		const hc = spawnSync(process.execPath, [lc, "--hooks-check"], { cwd: ROOT, encoding: "utf8", timeout: 5000 })
		const hooksBad = hc.status !== 0 ? ((hc.stderr || "").replace(/^✗ leak-check: /, "").split("\n")[0] || `--hooks-check exit ${hc.status}`) : ""
		const outside = codexPid || hiddenCodex ? " outside the sandbox" : ""
		// leak-check works on the folder it is typed in: a whole path alone would scan, or hook, another one.
		// Keep the reader in the original folder after either command.
		const command = (mode) => "(cd " + quote(ROOT) + " && node bin/leak-check.mjs " + mode + ")"
		if (r.error?.code === "ETIMEDOUT") row("leak", WARN, `nothing was checked - 30s timeout (full history can take longer). Run without this limit${outside}: ${command("--all-cached")}`, ["failed"])
		else if (r.signal && !r.error) row("leak", WARN, `the scan FAILED (killed by ${r.signal}) - nothing was checked`, ["failed"])
		else if (r.status === 3 || r.status === 4) row("leak", WARN, `NOT ARMED - ${(r.stderr || "").split("\n")[0].replace(/^✗ leak-check NOT ARMED: /, "")}`, ["unarmed"])
		// A hit AND unread files says both (CHECK-fix1 N4): the scanner's "and K file(s) were NOT read" line. `--all-cached` is what lists a word that is only in the TREE.
		else if (r.status === 1) { const un = /and (\d+) (?:tracked|staged) file\(s\) were NOT read \(([^)]*)\)/.exec(r.stderr || ""); row("leak", WARN, `${n} private word(s) in the tracked tree or the history on HEAD - NOT publishable. List them (never the words)${outside}: ${command("--all-cached")}` +
			(un ? `; and ${un[1]} tracked file(s) were NOT read (${un[2]}), so that list may be incomplete` : ""), ["found"]) }
		// Exit 5 (boot-reads-why): the scan read what it could, found nothing, and some tracked file could not be read. Not clean, not a crash.
		else if (r.status === 5) row("leak", WARN, `${(r.stderr || "").split("\n")[0].replace(/^✗ leak-check UNREAD \([^)]*\): /, "").slice(0, 200)} - fix the file, then boot again`, ["unread"])
		else if (r.status !== 0) row("leak", WARN, `the scan FAILED (exit ${r.status}${r.error ? `, ${r.error.code}` : ""}) - nothing was checked: ${(r.stderr || "").split("\n")[0].slice(0, 120)}`, ["failed"])
		else if (hooksBad) row("leak", WARN, `clean, but ${hooksBad} - nothing stops the next one. Run${outside}: ${command("--install-hooks")}`, ["no-hooks"])
		else row("leak", OK, "no private word in the tracked tree or any commit on HEAD; the four git hooks are in place")
	}
}

// -- 2. the tree: what git says, not what a document says --------------------
{
	const head = git("log", "-1", "--format=%h %ct %s")
	if (!head) row("tree", WARN, "not a git repository", ["no-git"])
	else {
		const [h, ct, ...rest] = head.split(" ")
		// null: it gave no answer (the limit, or git refusing at once: a corrupt index) - NOT "clean" (CHECK-fix2 S2), and said without a time, which only the limit has (CHECK-fix3 N3).
		// `--no-optional-locks`: a status that is only read must not take `.git/index.lock` in the repo it reports on (CHECK-fix3 B1, the comment above `git()`).
		const statusOut = git("--no-optional-locks", "status", "--porcelain")
		const dirty = (statusOut || "").split("\n").filter(Boolean).length
		const aheadRaw = git("rev-list", "--count", "@{u}..HEAD")
		const ahead = aheadRaw === null ? -1 : Number(aheadRaw)
		const bits = [`${h} ${ago(ct ? Number(ct) * 1000 : NaN)}`, statusOut === null ? "uncommitted count NOT known (git status gave no answer)" : dirty ? `${dirty} uncommitted` : "clean"]
		if (ahead > 0) bits.push(`${ahead} unpushed`)
		else if (ahead < 0) bits.push("no upstream")
		row("tree", dirty || ahead !== 0 || statusOut === null ? WARN : OK, `${bits.join(" - ")} - "${rest.join(" ").slice(0, 44)}"`,
			[dirty && "uncommitted", statusOut === null && "status-unanswered", ahead > 0 && "unpushed", ahead < 0 && "no-upstream"].filter(Boolean))
	}
}

// -- 3. the archive the gates and this protocol READ - is it in git? ---------
/**
 * A gate that reads a file git does not carry is green in one working tree and red
 * everywhere else - measured: a fresh clone failed A27 with 21 dangling pointers.
 *
 * Which documents the gates read is DECLARED by the gate suite, in a marker inside
 * `test/attack.mjs`. It used to be inferred by regexing the gate source for
 * `join(PKG, "X.md")`, and review #3 R4 broke that in one line: a gate written with the
 * filename in a const is invisible to the regex, so boot downgraded RED to WARN and
 * exited 0 while a clone crashed the whole suite. "Structural beats guesswork" was the
 * right instinct, but matching an IDIOM is a style dependency, not a structural one -
 * it is always one refactor behind.
 *
 * The inference is kept, demoted to a DRIFT DETECTOR: any core document named anywhere
 * in the gate source but absent from the declaration is reported, because the dangerous
 * direction is a dependency that exists and is undeclared.
 */
{
	const lsFiles = git("ls-files")
	const tracked = new Set((lsFiles || "").split("\n").filter(Boolean))
	let gateSrc = "", gateProse = ""
	const gateStripped = []
	try {
		for (const f of readdirSync(join(ROOT, "test"))) {
			// not the two tools' own controls: the text an arm of theirs PLANTS to redden this row kept it at WARN on every boot, hiding its reds (2026-12-25)
			if (!f.endsWith(".mjs") || TOOL_CONTROLS.includes(f)) continue
			const t = readDoc(join(ROOT, "test", f), "utf8")
			gateProse += t
			// STRIPPED PER FILE, never over the concatenation. Found 2026-09-05, by this row
			// going yellow on a commit that touched no document: `/* … */` is matched
			// non-greedily, and these files carry `/*` inside STRINGS and REGEXES (this very
			// detector's own `/\/\*[\s\S]*?\*\//g` is one), so the markers do not balance.
			// Concatenating first let an unclosed `/*` in one file swallow the beginning of
			// the next, and which text survived depended on readdir order and on edits
			// elsewhere. The row therefore flipped for a reason foreign to what it measures -
			// which is how a row gets ignored, and this file says so in four other places.
			gateStripped.push(t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""))
		}
	} catch {}
	// Strip comments before looking for a dependency, in A21's idiom and for its reason:
	// PROSE about a document must not redden a check about reading one. Measured on the
	// first run of this detector - `test/latency.mjs` says "STATUS.md's latency table is
	// this project's flagship" in a header comment, and the row went yellow claiming an
	// undeclared gate dependency that does not exist. A check that fires for a reason
	// foreign to what it claims is how a row gets ignored.
	gateSrc = gateStripped.join("\n")
	const decl = gateProse.match(/\/\/\s*gate-docs:([^\n]*)/)
	const needed = new Set(decl ? decl[1].trim().split(/[\s,]+/).filter(Boolean) : [])
	gateDocs = [...needed]
	// CLAUDE.md is in here because the boot contract is subject to its own rule: the
	// file that tells a session to run this tool is worth nothing if git does not
	// carry it. `*.md` in .gitignore already swallowed FINDINGS.md once.
	// Not "what is read at boot" - "what this repo cannot afford to lose". HISTORY.md is
	// tier 2 and deliberately unread at boot, but losing it loses how every closed
	// decision was reached, which is the same failure the *.md ignore rule already caused.
	// CHANGELOG.md joined this list on 2026-09-05: it is the only record of what a FIELD
	// project gained at each update, it is read by `install.mjs` rather than by a person
	// only, and an untracked one would be lost with the machine that holds it.
	const READ_FIRST = ["CLAUDE.md", "README.md", "STATUS.md", "FINDINGS.md", "HISTORY.md", "DESIGN-autonomy.md", "CHANGELOG.md"]
	const bad = [], undeclared = []
	for (const f of new Set([...READ_FIRST, ...needed])) {
		const gated = needed.has(f)
		// NAMED IN A LINE THAT ALSO NAMES THE PACKAGE ROOT. A bare basename match reported
		// `A36` reading `join(rootG, ".comm", "README.md")` - a notice this suite GENERATES
		// into a throwaway fixture - as an undeclared dependency on THIS repo's README.md.
		// The row then named a document the gate never opens, in the row whose job is to say
		// which documents the gate opens. A real dependency resolves against PKG, and the
		// R4 arm's own staged one (`readFileSync(join(PKG, "STATUS.md"))`) still trips it.
		//
		// This narrows the drift detector, and the trade is named: a gate that reads a core
		// document through a path built on an earlier line stays invisible here. That was
		// already true of this detector (review #3 R4 - "matching an idiom is a style
		// dependency, always one refactor behind"), the DECLARATION is the mechanism, and
		// this remains only the drift alarm beside it. A false positive in an alarm read at
		// every session start costs more than this particular false negative.
		if (!gated && gateStripped.some((t) => t.split("\n").some((l) => l.includes(f) && /\bPKG\b/.test(l))))
			undeclared.push(f)
		// MISSING ONLY ON ENOENT (CHECK-fix1 S3): any other stat error is a file that is there and cannot be reached, and says so.
		let gone = null
		try { statSync(join(ROOT, f)) } catch (e) { gone = (e && e.code) || String(e) }
		if (gone === "ENOENT") bad.push({ f, gated, why: "missing" })
		else if (gone) bad.push({ f, gated, why: `unreadable (${gone})`, code: "unreadable" })
		else if (lsFiles !== null && !tracked.has(f)) bad.push({ f, gated, why: "untracked" })
	}
	// R5: git returning nothing is not git saying "all tracked". The row's whole purpose
	// is "does git carry these", so when git could not be asked it must say so rather
	// than assert the reassuring half of the answer it never obtained.
	if (!decl) row("archive", WARN, "test/attack.mjs carries no `// gate-docs:` marker - gate dependencies undeclared", ["no-marker"])
	else if (undeclared.length) row("archive", WARN, `the gate suite names ${undeclared.join(", ")} but does not declare reading it`, [`undeclared:${[...undeclared].sort().join(",")}`])
	else if (lsFiles === null) row("archive", UNKNOWN, "git could not be read - tracking NOT checked")
	else if (!bad.length) row("archive", OK, `${READ_FIRST.length} core documents present and tracked, ${needed.size} declared as gate inputs`)
	else {
		const gatedBad = bad.filter((b) => b.gated)
		// CHECK-fix2 S2: "green here, red on any clone" is true only of a gated doc git does not carry; an unreadable or missing one is red here too.
		// CHECK-fix3 N1: so it is said in THAT entry's own text, never as a row suffix that lands after whichever entry came last.
		row("archive", gatedBad.length || bad.some((b) => b.why !== "untracked") ? RED : WARN,
			bad.map((b) => `${b.f} ${b.why}${b.gated ? " (a GATE reads it)" : ""}` +
				(b.why === "untracked" ? ` - lives in this working tree only${b.gated ? ": green here, red on any clone" : ""}` : "")).join(" - "),
			bad.map((b) => `${b.code || b.why}:${b.f}`).sort())
	}
}

// -- 3b. the orientation budget: what every boot pays, forever ---------------
/**
 * The cost of a boot is paid on EVERY session for the life of the project, so it is
 * the one number that compounds. Measured 2026-09-04 on the owner's live project
 * leader: a median boot of 99 809 tokens, worst 220 200, against rounds of 56 172 -
 * the read set, not the conversation, is what fills a window. This repo's own tier 0
 * was 24 k tokens before that measurement and is ~6 k after.
 *
 * Codex has a fixed list below. For Claude the marker in CLAUDE.md means the file
 * that TELLS a session what to read is the same file that counts against the cap. A
 * hardcoded copy would drift from the prose the moment someone adds a tier-0 file, and
 * drift in this direction is invisible - the boot just gets quietly more expensive.
 *
 * The cap is set with ~30% headroom over the size on the day it was written, in A22's
 * idiom: when it reddens the fix is to SPLIT OR CUT, never to raise the ceiling.
 */
{
	const TIER0_BUDGET = 28_000
	let names = [], claudeWhy = ""
	if (codexLeader) names = ["AGENTS.md", "STATUS.md"]
	else try {
		const m = readDoc(join(ROOT, "CLAUDE.md"), "utf8").match(/<!--\s*boot-tier0:([^>]*?)-->/)
		if (m) names = m[1].trim().split(/\s+/).filter(Boolean)
	} catch (e) { claudeWhy = (e && e.code) || String(e) }   // boot-reads-why: a file that could not be read is not a file without a marker
	if (!names.length) {
		// A missing marker must not read as "budget fine": that is the void-probe shape
		// this project keeps finding - a check that passes because it measured nothing.
		// And the text names what was measured: no CLAUDE.md, one that cannot be read (with the code), or one without the marker.
		row("budget", WARN, claudeWhy === "ENOENT" ? "CLAUDE.md is missing - the boot read set is ungoverned"
			: claudeWhy ? `CLAUDE.md is here and cannot be read (${claudeWhy}${claudeWhy === "ENOTREG" ? ": not a regular file" : ""}) - the boot read set is ungoverned`
			: "CLAUDE.md carries no boot-tier0 marker - the boot read set is ungoverned")
	} else {
		let total = 0, missing = [], unreadable = [], blank = false
		for (const n of names) {
			try {
				const file = join(ROOT, n)
				if (codexLeader && n === "AGENTS.md") {
					const page = readDoc(file)
					blank = !page.toString("utf8").trim()
					total += page.length
				}
				else total += statSync(file).size
			} catch (e) { if (e && e.code === "ENOENT") missing.push(n); else unreadable.push(`${n} (${(e && e.code) || e})`) }   // CHECK-fix1 S3: "do not exist" only on ENOENT
		}
		// R10: the --fast report is injected into every session, so it IS tier 0 - and
		// CLAUDE.md's table listed it while the marker did not, which is exactly the drift
		// the marker was introduced to prevent. It cannot be measured before it is
		// rendered, so the previous run's size is used and labelled.
		let reported = 0
		try { reported = JSON.parse(readDoc(join(ROOT, ".boot-state.json"), "utf8")).reportBytes || 0 } catch {}
		total += reported
		const pct = Math.round((total / TIER0_BUDGET) * 100)
		// MEASURED, not assumed. This row counts BYTES while the reason the cap exists is
		// a cost in TOKENS, and a ratio nobody checked is how the ~/Dev/mira leader spent a
		// day reporting a 25 k-token saving that was worth approximately nothing: he used
		// bytes/4, his corpus tokenises at ~2.0, and the error ran in the comfortable
		// direction. Measured here 2026-09-04 by two `claude -p` probes differing in one
		// thing - 19 739 B of this repo's own tier 0 pasted into the prompt, not read
		// through a tool, so no preamble inflates it: 7 317 tokens, 2.70 B/token.
		// Re-measure if this corpus changes character. FINDINGS.md#tier0-calibration
		const BYTES_PER_TOKEN = 2.70
		const size = total > TIER0_BUDGET * 0.85
		const causes = codexLeader ? [blank && "agents-empty", total > TIER0_BUDGET ? "tier0-over" : size && "tier0-size",
			missing.length && "tier0-missing", unreadable.length && "tier0-unreadable"].filter(Boolean) : null
		// --close prints only the first 96 characters of an unacknowledged row.
		const why = blank ? "AGENTS.md is empty or whitespace only, so Codex skips it. Add the leader's instructions - " : ""
		const detail = missing.length || unreadable.length
			? [missing.length && `tier 0 names ${missing.join(", ")}, which do not exist`, unreadable.length && `tier 0 names ${unreadable.join(", ")}, which are here and cannot be read`].filter(Boolean).join(" - ")
			: `tier 0 is ${total} B of ${TIER0_BUDGET} (${pct}%${codexLeader ? "" : `, ~${Math.round(total / BYTES_PER_TOKEN)} tokens`}) across ${names.join(" + ")}` +
			  (reported ? ` + ${reported} B of ${codexLeader ? "previous" : "injected"} report` : " (report size not yet recorded)") +
			  (total > TIER0_BUDGET ? " - split it or cut it; raising the cap is not a fix" : "")
		row("budget", missing.length || unreadable.length || total > TIER0_BUDGET ? RED : blank || size ? WARN : OK,
			why + detail, causes)
	}
}

// -- 4. does STATUS.md still describe the code, or does it predate it? -------
{
	const p = join(ROOT, "STATUS.md")
	// AN UNREADABLE STATUS.md IS SAID, NEVER A CRASH (stamps CHECK-fix1 N8, 2026-12-08). A bare readFileSync here threw
	// EACCES out of the whole boot: exit 1, no row, no JSON - and the SessionStart hook runs boot with `2>/dev/null || true`,
	// so the session got NO report and nothing said why (form E). RED, not the absent case's WARN: a file that is here and
	// cannot be read is never a legitimate state. `statusUnreadable` also keeps `--close` from saying "no NEXT section".
	// ABSENT ONLY ON ENOENT, by the read itself (review 1 S1): a path test says false for EACCES through a directory, ELOOP, ENOTDIR.
	// The remedy is `chmod u+r` only when that can work (statusRemedy), else `namei -l`: EACCES also comes from a directory in the path.
	let gone = false
	try { statusText = readDoc(p, "utf8") } catch (e) { const c = (e && e.code) || String(e); if (c === "ENOENT") gone = true; else statusUnreadable = c }
	if (gone) row("status", WARN, "STATUS.md absent - nothing states what is OPEN")
	else if (statusUnreadable) row("status", RED, `STATUS.md is here and UNREADABLE (${statusUnreadable}) - nothing can read what is OPEN, ` +
		`nor the NEXT the last close handed on; ${statusRemedy(statusUnreadable, p)} before acting on anything`)
	else {
		const txt = statusText
		const m = statusText.match(/^#\s*STATUS.*?(\d{4}-\d{2}-\d{2})/m)
		const stamp = m ? m[1] : "undated"
		const doc = statSync(p).mtimeMs
		let newest = 0, newestFile = ""
		// Deliberately NOT bin/boot.mjs: this file is not the bus, and letting it count
		// here would redden the row every time the boot itself is edited - a warning
		// that fires for a reason foreign to what it claims to measure is how a row
		// gets ignored.
		let oldest = Infinity
		for (const rel of ["bin/comm.mjs", "install.mjs", "test/attack.mjs", "test/selftest.mjs", "test/selftest-codex.mjs"]) {
			const fp = join(ROOT, rel)
			if (!existsSync(fp)) continue
			const mt = statSync(fp).mtimeMs
			if (mt > newest) { newest = mt; newestFile = rel }
			if (mt < oldest) oldest = mt
		}
		// A FRESH CHECKOUT IS NOT A STALE STATUS. `git clone` writes every file within the same
		// instant, so which one lands last is arbitrary - and this row compared raw mtimes at
		// millisecond resolution, which made it ⚠ on a clone roughly half the time, for the
		// order the checkout happened to use. Review #9 C7. A row that fires on the order of a
		// clone is reporting on git, not on whether anyone updated STATUS.md.
		//
		// So the SPREAD decides: when everything compared was written inside the same two
		// seconds, mtimes carry no information here and the row says exactly that rather than
		// inventing a verdict from noise. Two seconds is a checkout, not an edit - nobody
		// edits STATUS.md and the bus inside two seconds, and if they do the next boot says so.
		const CHECKOUT_MS = 2000
		const uniform = Number.isFinite(oldest) && newest - oldest < CHECKOUT_MS && Math.abs(doc - newest) < CHECKOUT_MS
		const stale = !uniform && newest > doc + CHECKOUT_MS
		// SPLIT ON THE HEADING, never a lookahead ending in `\Z`. This read
		// `(?=^## |\Z)` — and `\Z` is not an anchor in JavaScript, it is the letter Z — so the
		// match depended entirely on ANOTHER `## ` section existing after this one. Move
		// `## ▶ NEXT` to the end of STATUS.md, which is an ordinary edit and arguably the
		// natural place for it, and the whole section becomes invisible: the boot report drops
		// the handoff line, and `--close` REFUSES with "STATUS.md carries no `## ▶ NEXT`
		// section" while the section is sitting right there. Confidently wrong about the one
		// thing the close protocol exists to protect. Found on 2026-09-05 by attacking the
		// neighbour of the identical bug in install.mjs's changelog parser, an hour after
		// fixing that one.
		const sections = txt.split(/^## /m)
		const nx = sections.find((sec) => /^\s*▶\s*NEXT\b/.test(sec))
		nextText = nx ? nx.slice(nx.indexOf("\n") + 1).trim() : ""
		row("status", stale ? WARN : OK,
			`headed ${stamp}` +
			(stale ? ` - but ${newestFile} is newer by ${age(newest - doc)}: read it as a claim`
				: uniform ? " - every file here was written within the same 2 s: this is a fresh checkout and mtimes say nothing"
				: " - newer than the code it describes"))
	}
}

// -- 5. the field: drift, bus staleness, and mail that never landed ----------
{
	// WHERE A PROJECT CAN STAND: `<FIELD>/<a>` (label `<a>`, byte for byte what it always was - acks, named letters and FIELDS.json
	// all key on it) or `<FIELD>/<a>/<b>` (label `<a>/<b>`, which no depth-1 name can equal). Measured 2026-12-06: one read of FIELD
	// saw 12 projects and missed the 13th, installed two levels down, and nothing said so (form E). Rules, each armed by A152:
	//   - nothing at or inside ROOT counts, at either depth (this repo has subfolders);
	//   - a folder that IS a project is not read: its subfolders are its agents' folders, not projects (0 of 12 field projects
	//     here has a depth-2 `.comm/config.json` inside it, measured 2026-12-06);
	//   - a depth-1 folder is COUNTED when it is itself a project, hidden or not (a hidden project kept its row, `field:.name`, as it
	//     had before this scan read two levels - review 1 S1); but a hidden folder (.git, .claude, a probe box, boot's own
	//     `.real-suite` fixture) and `node_modules` are never DESCENDED - tool state, and `node_modules` is what would make this
	//     scan cost. At depth 2 a hidden folder is not counted either;
	//   - a DEPTH-1 folder that cannot be looked into is NAMED (path, the call that refused, its code), not dropped: it may hold a
	//     project, and "could not look" is not "none" (form E). Two calls, two words: `not searchable` (the access test: a
	//     directory at mode 0644 lists its names and fails every stat under it - review 1 N3) and `unreadable` (`readdirSync`). A
	//     000 folder fails the access test first, so it reads "not searchable". A depth-2 folder that cannot be looked into stays
	//     silent (as on main; review 2 N3). FIELD itself is tested the same way BEFORE its children, and a root that cannot be
	//     looked into is a failure row naming THE ROOT, never "no installed project" and never its child (review 2 S6).
	const scanBad = []
	const scanBadPaths = []   // the same folders, WITHOUT the call and code that refused them: what the cause key hashes (review 3 N2)
	const fieldProjects = []   // { path, label }
	let fieldErr = null
	{
		// boot-greens S2 (CHECK-fix5 S2): `existsSync` is false for a config that is a DANGLING LINK and for one behind a `.comm` at mode 000, and such a project had NO ROW at all.
		// A project is also a folder whose `.comm` is there and whose config the stat cannot answer for any reason but "nothing there": a link (lstat sees it), EACCES, ELOOP.
		// A folder with no `.comm`, or a `.comm` with no config.json (ENOENT), or a `.comm` that is a file (ENOTDIR) stays no project, and has no row: the positive control.
		const isProject = (d) => {
			const c = join(d, ".comm", "config.json")
			if (existsSync(c)) return true
			try { lstatSync(c); return true } catch (e) {
				// fix 1 S3: ENOENT here may be a `.comm` that is itself a link to nothing (a disk not mounted): that is a project, said. ENOENT and ENOTDIR otherwise: no project.
				if (!e || e.code === "ENOENT" || e.code === "ENOTDIR") return linkToNothing(join(d, ".comm"))
				// fix 3: NO `.comm` SEEN, NO PROJECT, whatever the code. EACCES here is the folder itself that is closed (000, 0644), ENOTCONN a mount whose server is gone (CHECK-fix3 S1): nobody saw
				// a `.comm`, so the scan below names the folder ("could not be looked into", A152) where main does, and is silent where main is (hidden, node_modules, two levels down).
				// deb33f9 gave it a `field:` row that said "restore it", found by a mutant that survived (N1-lock-in-the-field-renamed). No arm makes a dead mount: that half was measured by hand.
				try { lstatSync(join(d, ".comm")); return true } catch (e2) { return false }
			}
		}
		let top = []
		const codeOf = (e) => (e && e.code) || (e && e.message) || "unknown error"
		const bad = (a, call, e) => { scanBad.push(`${a} (${call}: ${codeOf(e)})`); scanBadPaths.push(a) }
		try { accessSync(FIELD, fsConstants.X_OK) } catch (e) { fieldErr = `not searchable: ${codeOf(e)}` }
		if (!fieldErr) try { top = readdirSync(FIELD, { withFileTypes: true }) } catch (e) { fieldErr = `unreadable: ${codeOf(e)}` }
		for (const d of top) {
			if (!d.isDirectory()) continue
			const a = join(FIELD, d.name)
			if (resolve(a) === ROOT) continue
			if (isProject(a)) { fieldProjects.push({ path: a, label: d.name }); continue }
			if (d.name.startsWith(".") || d.name === "node_modules") continue
			let subs = []
			try { accessSync(a, fsConstants.X_OK) } catch (e) { bad(a, "not searchable", e); continue }
			try { subs = readdirSync(a, { withFileTypes: true }) } catch (e) { bad(a, "unreadable", e); continue }
			for (const s of subs) {
				if (!s.isDirectory() || s.name.startsWith(".")) continue
				const b = join(a, s.name)
				if (resolve(b) !== ROOT && isProject(b)) fieldProjects.push({ path: b, label: `${d.name}/${s.name}` })
			}
		}
	}
	const projects = fieldProjects.map((x) => x.path)
	const fieldBlind = fieldErr ? `${FIELD} could not be looked into (${fieldErr}) - no field project could be seen, which is not the same as having none`
		: scanBad.length ? `${scanBad.length} folder${scanBad.length > 1 ? "s" : ""} under ${FIELD} could not be looked into (${scanBad.slice(0, 3).join(", ")}${scanBad.length > 3 ? `, and ${scanBad.length - 3} more` : ""}) - a project inside ${scanBad.length > 1 ? "them" : "it"} CANNOT BE SEEN` : ""
	// THE CAUSES THIS ROW DECLARES (review 1 N4, the mechanism above): "no project", "the field could not be read" and "these folders
	// could not be looked into" are different causes and were counted as one `warn`. The blind code carries a hash of WHICH
	// folders, whatever call refused them (review 3 N2: the PATHS only, never the call word - one folder moving from 000 to 0311
	// changes the call that refuses it, not the folder, and must not restart its ack count), so a new unreadable folder is a new
	// cause and the same ones stay one. A sha256 and not `causeSig`: that one keeps the first 6 of its 8 hex digits, and the last
	// character of the string only moves the last 2, so two paths differing only in their LAST character (`p1`, `p2`) got ONE key
	// once the call and code were taken off the end (measured 12-06: locked2/locked3 and p1/p2 collide under causeSig).
	// The cause `field-unreadable` (a root that lists but cannot be searched, or cannot be listed)
	// keeps the word chosen in round 2 although the row now says "could not be looked into": renaming a cause renames its acks.
	const fieldCauses = fieldErr ? ["field-unreadable"]
		: [...(scanBad.length ? [`field-blind:${createHash("sha256").update([...scanBadPaths].sort().join("\0")).digest("hex").slice(0, 6)}`] : []), ...(!projects.length ? ["field-empty"] : [])]
	if (fieldBlind) row("field", WARN, fieldBlind + (!fieldErr && !projects.length ? `; and no installed project was found in the rest` : ""), fieldCauses)
	else if (!projects.length) row("field", WARN, `no installed project under ${FIELD}`, fieldCauses)
	// 🟡 DORMANT BY THE OWNER'S WORD, NEVER BY MINE (2026-09-19). The owner said they had not launched work for quite
	// a while and did not intend to; the day it becomes necessary, the owner and I look at it together; as long as it has the
	// tool up to date, that is what counts. So a field he names in FIELDS.json keeps gating on what makes its TOOL out of date
	// or broken - drift, a stale bus, mail nothing can deliver, two sessions on one inbox, anything unreadable - and
	// its own operations (gone-holder claims, mail waiting for a relaunch) are printed, marked dormant, not gated:
	// nobody may act on them until he wakes it. Every entry carries who decided and why, printed in the row. A file
	// that exists and cannot be read makes NOTHING dormant, and every field row says so (form E: a failed read must
	// not look like an empty one). FINDINGS.md#dormant-field
	let dormant = {}, dormantBad = null
	const fieldsP = join(ROOT, "FIELDS.json")
	if (existsSync(fieldsP)) {
		try {
			const d = JSON.parse(readDoc(fieldsP, "utf8")).dormant || {}
			for (const [k, v] of Object.entries(d)) if (!(v && typeof v.why === "string" && v.why && typeof v.by === "string" && v.by)) throw new Error(`entry '${k}' lacks by/why`)
			dormant = d
		} catch (e) { dormantBad = (e && e.message) || String(e) }
	}
	// 🔴 AMENDED 2026-10-25, on the count and not on an opinion (`FINDINGS.md#stranded-named`): `stranded-untold` was
	// acked 16x, 5x and 5x, each time for the SAME old letter in a field I do not run - the row re-announced a fact it
	// had already reported. So a close records each letter it waved past (`namedLetters`, by `<agent>/<id>`), that
	// letter is printed `◦ named` from then on, and only a letter no close has named gates - keyed on ITS id, so three
	// strands are three causes, never one count. A state file that cannot be read names nothing: every letter warns
	// again, the loud direction (form E).
	let named = {}
	try { named = JSON.parse(readDoc(join(ROOT, ".boot-state.json"), "utf8")).namedLetters || {} } catch {}
	// Every file the field hooks actually EXECUTE, not just the bus. `comm.mjs` was the
	// only one compared until the two instruments started travelling beside it
	// (2026-09-04); a copy that can go stale and is compared by nothing is a drift class
	// with no detector, which is the shape this row exists to remove.
	//
	// ENUMERATED from what is actually installed, never listed here. The first version of
	// this widening was a literal list — and `install.mjs` has its own list of what it
	// copies, so two lists had to agree and nothing checked that they did. That is the
	// identical defect A27/A28 carried for three reviews, re-created hours after being
	// removed, by the person who had just removed it. Reading the directory also catches
	// what a list never could: a module left behind by an older install that the repo no
	// longer ships, still sitting on the path a hook executes.
	// THE PROGRAM (hook/, comm-hook) is compared as the other files are, with the one built here; a project with none is a fact, said in green
	let builtProgram = null
	try { if (existsSync(join(ROOT, "hook", "build.mjs"))) builtProgram = (await import(pathToFileURL(join(ROOT, "hook", "build.mjs")).href)).binaryIn(join(ROOT, "hook")) } catch {}
	const repoHash = (f) => sha(f === "comm-hook" ? builtProgram || join(ROOT, "hook", "target", f) : join(ROOT, "bin", f))
	// ONE PROJECT'S ROW, top to bottom: its reads and its children keep their order (`who` may move a letter the inbox walk has just counted). `ran` asks a child.
	const fieldRow = async ({ path: p, label: name }, ran) => {
		// WHAT each cause is about, not only its kind (review #11 R5b): `drift` over relay's
		// missing hooks and `drift` over a stale web hook are two problems, and one code for both
		// would demand an amendment for a row that was right three times. A long list is
		// shortened to a hash of the list - of the DATA, never of the ack's words.
		const about = (xs) => { const l = [...xs].sort().join(","); return l.length > 60 ? `${xs.length}#${causeSig(l)}` : l }
		// Checked independently of the installer's own count: the installed bus is the
		// file the hooks actually execute, and it going stale is a defect this project
		// has already shipped twice without noticing.
		// R9: a null repoBus used to DISABLE the comparison, so the row printed the
		// reassuring "bus current" having compared nothing - a void probe standing behind
		// a working one, since the installer happens to fail on the same condition.
		let installed = [], binErr = null   // boot-greens S2: why `.comm/bin` could not be listed (a `.comm` that cannot be searched), else null
		try { installed = readdirSync(join(p, ".comm", "bin")).filter((f) => f.endsWith(".mjs") || f === "comm-hook").sort() } catch (e) { if (e && e.code !== "ENOENT") binErr = e.code || "?" }
		const commGone = linkToNothing(join(p, ".comm"))   // fix 1 S3: `.comm` is a link to nothing - its bin is behind it, not absent: the bus was not compared
		if (commGone) binErr = "ENOENT"
		const uncomparable = installed.filter((f) => repoHash(f) === null)
		const staleFiles = installed.filter((f) => repoHash(f) !== null && sha(join(p, ".comm", "bin", f)) !== repoHash(f))
		// An empty directory must not read as "everything matches": the bus is the file
		// every hook executes, so its absence is the loudest possible staleness.
		const noBus = !installed.some((f) => f !== "comm-hook")   // a program alone is no bus
		const busStale = noBus ? true : uncomparable.length ? null : staleFiles.length > 0
		// ONE wording and ONE pair of causes for what that comparison found, read by both rows of this loop (CHECK-fix3 N2). The comparison asks no child, so it
		// stands ABOVE the config check (it was below it, with `about`): a project that is not asked still says a stale, empty or uncompared bus, at the level it always had.
		const busSaid = busStale === null ? `UNCOMPARED (this repo has no ${uncomparable.join(", ")} to compare against)`
			: noBus ? "NOTHING INSTALLED in .comm/bin"
			: busStale ? `STALE vs repo: ${staleFiles.join(", ")}`
			: `bus current (${installed.length} files)${installed.includes("comm-hook") ? "" : ", no program"}`
		const busCauses = [busStale === true && `bus-stale:${noBus ? "empty" : about(staleFiles)}`, busStale === null && "bus-uncompared"].filter(Boolean)
		// A project whose `.comm/config.json` is there but is not a regular file is NOT ASKED. `install --check` and `who` read it, and on a FIFO they wait (CHECK-fix2 S1:
		// 20 s for one project, the SessionStart hook's whole allowance); `claim.mjs` only tests that it exists, and nothing waits on a
		// directory (CHECK-fix3 N1, measured there) - so the row says "would wait" of those two and of a FIFO only. It names the file and what it is, its own cause.
		// THE LEVEL (CHECK-fix4 S2): only a FIFO made main wait, and that row is new: WARN (DISPOSITION-check-fix2). Anything else (a directory, a link to /dev/null) the
		// installer refuses at once and main's row was RED ("install --check refused"): RED here too - a guard that was red does not become a warning. And RED with the
		// bus's own words and cause when the installed bus is stale, empty or uncompared (N2: RED before this check existed, then WARN with no word of it).
		// NOT restored (named): what main's row also said of such a project without needing its config - letters pending, claims.
		// boot-greens S2: a config that cannot be STAT'ed is said too, with a cause of its own (`config-unreachable`): a link to nothing (`cfgKind`), or any other refusal (`cfgReach`,
		// its code: a `.comm` at mode 000). WARN, as the FIFO is: new rows, main printed none. RED only with a stale bus (as every row here) - and when `.comm` itself cannot be
		// searched the bus was not compared at all, and the row says so rather than "NOTHING INSTALLED".
		let cfgKind = "", cfgReach = ""
		try { const st = statSync(join(p, ".comm", "config.json")); if (!st.isFile()) cfgKind = st.isDirectory() ? "a directory" : docKind(st) } catch (e) {
			const code = (e && e.code) || "?"
			if (code === "ENOENT") { try { lstatSync(join(p, ".comm", "config.json")); cfgKind = "a link to nothing" } catch {} }
			else if (code !== "ENOTDIR") cfgReach = code
		}
		if (cfgKind === "a link to nothing" || cfgReach || commGone) {
			const blind = !!binErr
			return [`field:${name}`, !blind && busStale !== false ? RED : WARN,
				`${commGone ? "`.comm` is a link to nothing, not a folder" : `\`.comm/config.json\` ${cfgReach ? `cannot be reached (${cfgReach})` : "is a link to nothing, not a file"}`} - nothing in ${name} was asked (\`install --check\` and \`comm who\` read it): restore it - ${blind ? `the installed bus was not compared (${commGone ? "`.comm` leads nowhere" : `\`.comm/bin\` ${binErr}`})` : busSaid}`,
				["config-unreachable", ...(blind ? [] : busCauses)]]
		}
		if (cfgKind) {
			return [`field:${name}`, busStale !== false || cfgKind !== "a FIFO" ? RED : WARN, `\`.comm/config.json\` is ${cfgKind}, not a file - nothing in ${name} was asked (\`install --check\` and \`comm who\` read it${cfgKind === "a FIFO" ? " and would wait" : ""}): restore it - ${busSaid}`,
				["config-not-file", ...busCauses]]
		}
		const chk = await ran("node", [join(ROOT, "install.mjs"), p, "--check"], { encoding: "utf8", timeout: CHECK_MS, killSignal: "SIGKILL" })
		const unanswered = timedOut(chk)   // CHECK-fix1 B1: no answer is not drift, and not "in sync": its own words and cause below
		const drift = chk.status !== 0 && !unanswered, awayF = nestedOf(chk.stdout)   // roster folders that are not its agent (section 1b)
		// ITS SETTINGS, by config.mjs's table: one fault in "teams" is no team, a misspelt "caps" refuses every launch there, a misspelt "reopen" is a
		// Monday lost. A file that cannot be read is `comm who`'s to say, below, and the watch's refusals have their own words in this row (A198).
		const configWrong = (() => {
			if (!allFaults) return ["its settings were NOT judged: bin/comm.mjs or bin/config.mjs of this repo did not load"]
			let c
			try { c = loadConfig(p) } catch { return [] }
			return allFaults(c).filter((f) => f.refuses !== "watch").map((f) => f.says)
		})()
		// NAME WHAT DRIFTED. This row printed "HOOK DRIFT" for any non-zero exit, and on
		// 2026-09-04 it said exactly that when what had actually changed was the field
		// project's `.gitignore` - its owner had just put the repo under git and dropped the
		// `.comm/` rule, so live delivery state became committable. The row sent a reader to
		// look at hooks that were byte-perfect. A row that names something other than what it
		// measured is this project's signature defect, and here it was in the row whose whole
		// job is to report on somebody else's machine. The installer already prints the list;
		// only this file was throwing it away.
		// READ THE INSTALLER'S DECLARED LIST, NEVER ITS PROSE. Review #6 F3: this took "any
		// line indented four spaces, on either stream" to be a drifted filename - and the
		// git-tracking warning added in the same commit prints its file list, its "… and N
		// more" line AND its fix command at exactly that indent. Measured: nine names for one
		// drifted file, five bus files listed as DRIFT beside "bus current (5 files)" in the
		// same sentence, and `git rm -r --cached .comm/ && echo '.comm/' >> .gitignore`
		// rendered as a filename. The wording this replaced said only "HOOK DRIFT", which was
		// vague; this was CONFIDENTLY WRONG, in the row whose whole job is to report on
		// somebody else's machine. Matching an idiom is a style dependency (review #3 R4,
		// same lesson, same file); the installer now says what drifted on a marked line.
		//
		// NO FALLBACK to the old scrape. A reader that guesses when the structured answer is
		// absent is the guess, preserved: an installer too old to emit the marker leaves this
		// empty, and the branch below already has honest wording for a refusal it has not
		// read. Silence about a list is recoverable; a wrong list is not.
		let drifted = []
		const declared = /^claude-comm-drift: (.*)$/m.exec(chk.stdout || "")
		if (declared) {
			try {
				const v = JSON.parse(declared[1])
				if (Array.isArray(v)) drifted = v.filter((x) => typeof x === "string")
			} catch { /* an unparseable declaration is no declaration; the row says "refused" */ }
		}
		// (the comparison of the installed bus files - `installed`, `staleFiles`, `busStale` - now stands at the top of this loop, above the config check: CHECK-fix3 N2)
		let pending = 0, oldest = 0
		// PER DIRECTORY, because "how much mail" and "whose mail" are different questions and
		// the row answered the second one from a different source than the first (review #7 F3).
		const perDir = new Map()
		const ibx = join(p, ".comm", "inbox")
		const unannounced = new Map()
		// boot-greens S1 (CHECK-fix5 S1): an inbox that cannot be listed was `continue`d, and the whole `.comm/inbox` fell to a bare catch: both read "0 pending", green.
		// Said now, with the code. Not said: a name that is gone (ENOENT) or that is a file (ENOTDIR) - there is no mail to count there, and main was silent about it too.
		const inboxBad = []
		try {
			for (const a of readdirSync(ibx)) {
				let files = []
				try { files = readdirSync(join(ibx, a)) } catch (e) {
					// fix 1 S3: a listed name that is a link to nothing is said; a name that is gone or a file (ENOENT, ENOTDIR) is not
					const code = (e && e.code) || "?"
					if (code === "ENOENT" ? linkToNothing(join(ibx, a)) : code !== "ENOTDIR") inboxBad.push({ name: a, code: code === "ENOENT" ? "a link to nothing" : code })
					continue
				}
				for (const f of files) {
					if (!f.endsWith(".json")) continue
					// fix 1 S1: the letter's own stat first, in its own `try`. Gone (ENOENT: drained since the listing): it is not counted and the walk goes on. Any other code
					// is THIS box's (named), and the walk goes on to the next box - a letter that fails its stat no longer ends the walk of every later inbox.
					let mt
					try { mt = statSync(join(ibx, a, f)).mtimeMs } catch (e) {
						const code = (e && e.code) || "?"
						if (code === "ENOENT") continue
						inboxBad.push({ name: a, code }); break
					}
					pending++
					perDir.set(a, (perDir.get(a) || 0) + 1)
					// Was its sender told the recipient was NOT running? Only then is a stranded
					// message the sender's own knowledge (review #11 R4); unstamped mail (sent
					// before 2026-09-18) and mail sent to a live recipient count as unannounced.
					let told = false
					try { told = JSON.parse(readDoc(join(ibx, a, f), "utf8")).to_state === "not-running" } catch {}
					if (!told) unannounced.set(a, [...(unannounced.get(a) || []), `${a}/${f.slice(0, -5)}`])
					if (!oldest || mt < oldest) oldest = mt
				}
			}
		} catch (e) { if (!(e && e.code === "ENOENT")) inboxBad.push({ name: ".comm/inbox", code: (e && e.code) || "?" }); else if (linkToNothing(ibx)) inboxBad.push({ name: ".comm/inbox", code: "a link to nothing" }) }
		let last = null
		try {
			const lines = readDoc(join(p, ".comm", "log.jsonl"), "utf8").trim().split("\n")
			last = dateMs(JSON.parse(lines[lines.length - 1]).delivered)
		} catch {}
		// WHAT THIS PROJECT'S AGENTS ARE HOLDING. The port collision (`FINDINGS.md#claim-file`)
		// happened between two agents in ONE tree, and the peer's own written port registry
		// carries the defect he named himself: *"it only catches the agents that read it."* A
		// tool somebody has to remember to type is that same registry with a JSON extension.
		// So boot asks, at the one moment every agent is guaranteed to be looking.
		//
		// SPAWNED ONLY WHEN THERE IS SOMETHING TO ASK ABOUT: a project that has never claimed
		// anything must pay one directory listing and print nothing. A row that appears in
		// every project every session is a row nobody reads.
		// TWO SESSIONS ON ONE INBOX IS MAIL LOSS, and the bus already computes it. Measured
		// 2026-09-05: `comm who` says "2 SESSIONS SHARE THIS INBOX - mail is drained by
		// whichever ends a turn FIRST, the others never see it, and the sender is still told
		// it was delivered", and THIS row said `hooks in sync - 0 pending` about the same
		// state. The tool computed it and the row everyone reads dropped it - review #6 F5's
		// defect, in the row whose whole job is to report on somebody else's machine.
		//
		// Asked of the BUS rather than re-derived here: `liveAgents` is one implementation of
		// "which claude process is which agent" and a second copy in this file is the shape
		// this project has now shipped three times. One spawn per field project per boot,
		// which is what the condition is worth: it is silent, it is live, and the sender gets
		// a success either way.
		let shared = [], stranded = [], strandedNames = [], unaddressable = [], busAnswered = false, liveNames = [], whoRes = null
		try {
			const w = whoRes = await ran("node", [join(p, ".comm", "bin", "comm.mjs"), "who", "--json"],
				{ cwd: p, encoding: "utf8", timeout: 5000 })
			const ag = JSON.parse(w.stdout).agents || {}
			busAnswered = true
			liveNames = Object.entries(ag).filter(([, v]) => ((v && v.pids) || []).length > 0).map(([n]) => n)
			// 🔴 THE THIRD STATE, and the amendment below created it (review #7 F3). `pending` is
			// a walk of every directory under .comm/inbox/; `stranded` is computed from the
			// ROSTER. When those two disagree — an agent renamed or retired while it had mail —
			// the row took the green branch and made a POSITIVE claim about that mail: "in flight
			// to a running agent". Nothing will ever drain it: `comm who` does not know the name,
			// no hook delivers it, and `install --check` reports no drift for the orphaned stub.
			// One edit of `.comm/config.json` reaches this state, and this session's own notice
			// tells field agents to make that edit.
			unaddressable = [...perDir.entries()].filter(([name, n]) => n > 0 && !Object.prototype.hasOwnProperty.call(ag, name))
				.map(([name, n]) => `${name} (${n})`)
			shared = Object.entries(ag).filter(([, v]) => ((v && v.pids) || []).length > 1)
				.map(([name, v]) => `${name} (${v.pids.length})`)
			// AMENDED 2026-09-05, on the acknowledgement count and not on an opinion. This row
			// reddened on ANY pending mail, and `field:work` was acknowledged THREE times in one
			// day with the identical sentence: their leader wrote to their `db`, `db` is running,
			// it drains at its next turn boundary. CLAUDE.md's rule is that a guard defensible
			// every time it is bypassed is already failing and the RATE is the signal.
			//
			// Mail in flight to a RUNNING agent is the bus working. Mail for an agent that is
			// NOT running waits until somebody relaunches it, and nothing else says so — that is
			// the half worth a warning, and it is the half the old row buried by warning about
			// both. Split with the answer the bus already gave for the shared-inbox check above;
			// no second spawn, and no second definition of "running".
			const strandedE = Object.entries(ag).filter(([, v]) => (v && v.pending) > 0 && !((v && v.pids) || []).length)
			stranded = strandedE.map(([name, v]) => `${name} (${v.pending})`)
			strandedNames = strandedE.map(([name]) => name)
		} catch { /* the bus not answering: said below, whatever the count of letters (boot-greens S3) */ }
		// boot-greens S3 (CHECK-fix5 S3): this catch said nothing when no letter was counted, on the comment that a silent bus "is already the DRIFT/STALE half". Not so for a `who` that
		// times out (5 s) beside a current bus: with it unasked, two sessions on one inbox (mail loss) and a live session in a dormant project are not read. With letters waiting the
		// row already says "the bus could not be asked" and `bus-unasked`; with none it says it here, `who-unanswered`. A bus that is also DRIFT or STALE keeps ONE row, both causes.
		const whoSilent = !busAnswered && !pending
		const whoWhy = !whoRes ? "was not run" : timedOut(whoRes) ? "did not answer in 5 s" : `gave no answer (exit ${whoRes.status === null ? "none" : whoRes.status})`
		let claims = [], claimDirBad = false
		let claimFiles = []
		try { claimFiles = readdirSync(join(p, ".comm", "claims")).filter((f) => f.endsWith(".json")) }
		catch (e) { if (e && e.code !== "ENOENT") claimDirBad = true }
		if (claimFiles.length) {
			try {
				const cl = await ran("node", [join(ROOT, "bin", "claim.mjs"), "list", "--json", "--root", p],
					{ encoding: "utf8", timeout: 5000 })
				claims = JSON.parse(cl.stdout).claims || []
			} catch { claimDirBad = true }
		}
		// 🔴 AMENDED 2026-09-18, on the acknowledgement count and not on an opinion
		// (`FINDINGS.md#peer-state`). This row gated on three states of the PEER's own
		// operations and every acknowledgement said the same thing: only their leader can act.
		// atlas: mail for a stopped expert, 6 acks (under 5 wordings, which is why the counter
		// never fired) - and `send` had already told their leader "NOT running - held in inbox".
		// work: a gone-holder claim and a lapsed note, 6 acks, "only that leader can release them".
		// A row that demands an acknowledgement for what the reader cannot act on is LESSONS
		// form K. So they are PRINTED, never dropped, and no longer gate. What stays gated is
		// what THE BUS is responsible for: drift, a stale bus, mail nothing can deliver (no
		// roster entry, or a bus that would not answer), two sessions on one inbox, claims
		// that could not be read. This loop never includes ROOT, so this repo's own state
		// is untouched by the amendment.
		// 🔴 CORRECTED the same day by review #11 R4: gone-holder claims were demoted too, on the
		// ack "only that leader can release them" - FALSE: `claim release` refuses a LIVE holder,
		// never a gone one, and one of work's two claims was debris from THIS repo's measurement.
		// They gate again. Only stranded mail whose sender WAS told stays shown-not-gated.
		const asleep = Object.prototype.hasOwnProperty.call(dormant, name) ? dormant[name] : null
		// Only a GONE holder is the peer's own operation (review #12 F1): corrupt and unreadable are the TOOL failing
		// to read its own records - a SCHEMA bump would turn work's two claims corrupt - and gate even when dormant.
		// A GONE claim a close NAMED stops gating (`FINDINGS.md#stranded-named`, extended 2026-10-30: the close of 10-25
		// acked a field's dead claim and every boot since re-announced it). Keyed on the claim ITSELF - its resource and the
		// moment it was taken - so a new claim on the same port is a new cause. Corrupt and unreadable still gate (F1).
		const claimId = (c) => `claim:${c.resource}@${(c.rec && c.rec.at) || "?"}`
		const namedHere = named[`field:${name}`] || {}
		const namedClaim = (c) => c.state === "gone" ? namedHere[claimId(c)] || null : null
		const claimsBad = claimDirBad || claims.some((c) => c.state !== "held" && (!asleep || c.state !== "gone") && !namedClaim(c))
		// AND THE TRIPWIRE the finding promised and nothing built (F1): a dormant field with a live session, or a start
		// recorded after the decision, is awake - its hidden states are real again, and the owner must be asked.
		let wokeAt = null
		if (asleep) {
			const since = Date.parse(asleep.since || "")
			try {
				for (const f of readdirSync(join(p, ".comm", "handoff")).filter((x) => x.endsWith(".log"))) {
					for (const l of readDoc(join(p, ".comm", "handoff", f), "utf8").split("\n")) {
						if (!l.includes('"event":"start"')) continue
						let r = null; try { r = JSON.parse(l) } catch { continue }
						const at = Date.parse(r.at || "")
						if (Number.isFinite(since) && at > since && (!wokeAt || at > wokeAt.at)) wokeAt = { at, agent: r.agent }
					}
				}
			} catch {}
		}
		const awake = !!asleep && (liveNames.length > 0 || !!wokeAt)
		// The untold letters of agents that are NOT running, split by whether a close has named them (`named`, above).
		const fieldNamed = named[`field:${name}`] || {}
		const untoldLetters = strandedNames.flatMap((n) => unannounced.get(n) || [])
		const newUntold = asleep ? [] : untoldLetters.filter((id) => !fieldNamed[id])
		const namedUntold = untoldLetters.filter((id) => fieldNamed[id])
		const firstNamed = namedUntold.length ? fieldNamed[namedUntold[0]] : null
		const perAgent = new Map()
		for (const id of newUntold) { const a = id.slice(0, id.indexOf("/")); perAgent.set(a, (perAgent.get(a) || 0) + 1) }
		const unannouncedStranded = [...perAgent].map(([n, k]) => `${k} for ${n}`)
		// the leader's watch (bin/watch.mjs), said only for a project whose config has a "watch"
		const watchRow = await watchSaid(p)   // a mention: no level, no cause (boot is read by this repo's leader, who cannot start a watch in another project's session)
		const bits = [
			// An unparsed non-zero exit must not borrow the confident wording of a parsed one:
			// it means the installer refused for a reason this row has not read.
			unanswered ? `\`install --check\` did not answer in ${CHECK_MS / 1000} s - hook drift NOT known (a file it reads may not be a regular file)`
				: drift ? ([drifted.length && driftSaid(drifted, p, busStale && !noBus ? staleFiles.map((f) => `.comm/bin/${f}`) : []), awayF.length && nestedSaid(awayF)].filter(Boolean).join(" - ") || `install --check refused (exit ${chk.status})`)
				: "hooks in sync",
			...(configWrong.length ? [`⚠ ${configWrong[0]}${configWrong.length > 1 ? ` (and ${configWrong.length - 1} more: \`node .comm/bin/config.mjs\` there)` : ""}`] : []),
			...(watchRow ? [watchRow.text.startsWith("◦") ? watchRow.text : `◦ watch: ${watchRow.text}`] : []),
			busSaid,
			!pending ? "0 pending"
				: unaddressable.length ? `⚠ ${unaddressable.join(", ")} has mail and IS ON NO ROSTER - nothing will ever deliver it: the bus does not know the name (oldest ${age(Date.now() - oldest)})`
				: stranded.length && unannouncedStranded.length ? `⚠ ${stranded.join(", ")} has mail and is NOT RUNNING, and ${unannouncedStranded.join(", ")} was sent while it ran or before sends were stamped - nobody was told it would wait for a relaunch (oldest ${age(Date.now() - oldest)})${namedUntold.length ? ` - ${namedUntold.length} more already named at a close` : ""}`
				: stranded.length && namedUntold.length && !asleep ? `◦ ${stranded.join(", ")} has mail and is not running - its sender was not told, and a close NAMED ${namedUntold.length === 1 ? "that letter" : `those ${namedUntold.length} letters`} (${String(firstNamed.at || "").slice(0, 10)}: "${String(firstNamed.why || "").slice(0, 80)}"); only a newly stranded letter gates (oldest ${age(Date.now() - oldest)})`
				: stranded.length ? `◦ ${stranded.join(", ")} has mail and is not running - its sender was told so at send; it lands at the relaunch (oldest ${age(Date.now() - oldest)})`
				: busAnswered ? `${pending} pending, in flight to a running agent (oldest ${age(Date.now() - oldest)})`
				: `${pending} pending (oldest ${age(Date.now() - oldest)}) - the bus could not be asked who is running`,
			...(inboxBad.length ? [`⚠ ${inboxBad.length} inbox${inboxBad.length > 1 ? "es" : ""} could not be read (${inboxBad.slice(0, 3).map((x) => `${x.name}: ${x.code}`).join(", ")}${inboxBad.length > 3 ? `, and ${inboxBad.length - 3} more` : ""}) - mail waiting there is NOT counted above`] : []),
			...(whoSilent ? [`⚠ \`comm who\` ${whoWhy} - which agents are running, and whether two share an inbox, is NOT known`] : []),
			last === null ? "no delivery logged" : `last delivery ${ago(last)}`,
			// Held is information; a holder that is GONE is a crash somebody should see, and
			// it is the state a naive claim tool turns into a lock nobody can clear.
			...(shared.length ? [`⚠ ONE INBOX, TWO SESSIONS: ${shared.join(", ")} - mail goes to whichever ends a turn first, the others never see it, and the sender is told it was delivered`] : []),
			...(claimDirBad ? [`⚠ ${claimFiles.length} resource claim(s) are here and could not be read`] : []),
			// EVERY STATE `claim.mjs read()` CAN RETURN, in ITS words. This reported two of five
			// and dropped `corrupt`, `unknown` and `unreadable` on the floor (review #7 F8) —
			// `corrupt` being the one that means something wrote into the claims directory that
			// should not have, which the tool's own property 3 calls the only evidence of the
			// writer. And it re-derived the sentence for `gone` from `state` alone, so a claim
			// the tool had itself predicted would read as gone — `holder: "self"`, warned about
			// on stderr as it was written — was announced at every session start as a crash
			// (F14). `note` comes from claim.mjs's one renderer; there is no second wording here.
			...claims.filter((c) => c.state !== "held" && c.note)
				.map((c) => `${(asleep && c.state === "gone") || namedClaim(c) ? "◦" : "⚠"} CLAIM ${c.resource}: ${c.note}` +
					(namedClaim(c) ? ` - a close NAMED it (${String(namedClaim(c).at || "").slice(0, 10)}: "${String(namedClaim(c).why || "").slice(0, 80)}"); a new claim gates` : "")),
			...(asleep ? [`◦ DORMANT (${asleep.by}${asleep.since ? `, ${asleep.since}` : ""}): ${String(asleep.why).slice(0, 160)} - only its tool's state gates`] : []),
			...(awake ? [`⚠ BUT IT IS AWAKE: ${liveNames.length ? `${liveNames.join(", ")} running` : ""}${liveNames.length && wokeAt ? ", " : ""}${wokeAt ? `'${wokeAt.agent}' started ${new Date(wokeAt.at).toISOString().slice(0, 16)}Z, after the decision` : ""} - ask the owner, and edit FIELDS.json`] : []),
			...(dormantBad ? [`⚠ FIELDS.json could not be read (${dormantBad.slice(0, 80)}) - no field is treated as dormant`] : []),
			...(claims.some((c) => c.state === "held")
				? [`${claims.filter((c) => c.state === "held").length} resource(s) claimed: ${claims.filter((c) => c.state === "held").map((c) => c.resource).join(", ")}`] : []),
		]
		// `pending` no longer reddens on its own (2026-09-05), nor mail for a stopped agent
		// (2026-09-18): what reddens is mail NOTHING can deliver, or a bus that could not be
		// asked and so cannot tell the cases apart.
		const mailStuck = pending > 0 && (unaddressable.length > 0 || !busAnswered || unannouncedStranded.length > 0)
		// (`about`, what each cause is about, is defined at the top of this loop: the config check's row reads it too)
		const causes = [unanswered && "check-unanswered", drift && (drifted.length || !awayF.length) && `drift:${drifted.length ? about(drifted) : "refused"}`, awayF.length > 0 && `nested:${about(awayF.map((x) => x.folder))}`,
			...busCauses,
			pending > 0 && unaddressable.length > 0 && `unaddressable:${about(unaddressable)}`, pending > 0 && !busAnswered && "bus-unasked", whoSilent && "who-unanswered",
			inboxBad.length > 0 && `inbox-unreadable:${about(inboxBad.map((x) => x.name))}`,
			unannouncedStranded.length > 0 && `stranded-untold:${about(newUntold)}`,
			shared.length > 0 && `shared-inbox:${about(shared)}`,
			claimsBad && `claim:${claimDirBad ? "unreadable" : about(claims.filter((c) => c.state !== "held" && !namedClaim(c)).map((c) => `${c.resource}=${c.state}`))}`,
			dormantBad && "fields-unreadable", awake && "dormant-awake", configWrong.length > 0 && "config-fault"].filter(Boolean)
		return [`field:${name}`, drift || busStale !== false ? RED : unanswered || mailStuck || whoSilent || inboxBad.length > 0 || claimsBad || shared.length > 0 || dormantBad || awake || configWrong.length ? WARN : OK,
			bits.join(" - "), causes, { letters: busAnswered && !asleep ? [...untoldLetters, ...claims.filter((c) => c.state === "gone").map(claimId)] : null }]
	}
	// THREE PROJECTS AT A TIME. Measured 2026-12-27 on the real tree, best of 4, and the peak PSS of the whole: one 4 462 ms, 118 MB; two 3 212, 153;
	// three 2 891, 175; four 2 745, 205. `ran` gives the answer of an `execFile` in `spawnSync`'s shape, the options going to it as written. NO THREAD: one that
	// the machine refused took the whole report with it (review of the first version). For the same reason a project whose row throws has a RED row of its
	// own, and the others stay. Rows are appended in the projects' order. One state where they differ from the serial way: two projects sharing
	// ONE `.comm` by a link, an unreadable letter in it (`who` moves it once, both may have counted it). A211
	const ran = (cmd, args, o) => new Promise((ok) => {
		const say = (e, stdout) => ok({ status: !e ? 0 : Number.isInteger(e.code) ? e.code : null, stdout, error: c && c.killed && typeof e?.code !== "string" ? { code: "ETIMEDOUT" } : e })
		let c
		try { c = execFile(cmd, args, o, say); c.stdin?.on("error", () => {}).end() } catch (e) { say(e, null) }
	})
	const lost = (x) => (e) => [`field:${x.label}`, RED, `this project could not be judged: ${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 160)}`, ["row-threw"]]
	const said = []
	let next = 0
	await Promise.all([0, 1, 2].map(async () => { for (let i = next++; i < fieldProjects.length; i = next++) said[i] = await fieldRow(fieldProjects[i], ran).catch(lost(fieldProjects[i])) }))
	for (const r of said) row(...r)
}

// -- 5b. cross-project channels: is a peer waiting on me? --------------------
/**
 * `exchange/<peer>/in|out/` is a file exchange, NOT the bus - two projects have two
 * hubs, and joining them would be the off-board coordination the hub rule exists to
 * prevent. A channel is unanswered when the newest thing they wrote is newer than the
 * newest thing I wrote.
 *
 * Deliberately STATELESS: no watermark, no read receipt, nothing to mark as seen. A
 * notification that can be consumed can be consumed by accident - which is exactly how
 * this project lost mail twice (A13, A17) and how a full boot erased the hook's source
 * record earlier today. An unanswered message here stays visible at every boot until it
 * is answered, because answering is the only thing that changes the state.
 */
{
	const root = join(ROOT, "exchange")
	let peers = [], rootErr = null
	try {
		peers = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
	} catch (e) { rootErr = e.code || e.message }
	// ENOENT is an ANSWER - there are no channels here, which is the state of every fresh
	// clone because exchange/ is gitignored. Any other error is a BLINDNESS, and review #8
	// measured that this bare catch printed neither: no row, no warning, no change to
	// `worst`. A reader cannot tell "no peers" from "could not look", and the fresh-clone
	// case made that indistinguishable state the DEFAULT one.
	if (rootErr === "ENOENT") row("channel", OK, `no exchange/ directory at ${root} - this project has no channels`)
	else if (rootErr) row("channel", WARN, `exchange/ could not be read (${rootErr}) - this project's channels ` +
		`CANNOT BE SEEN, which is not the same as having none`)
	// A LETTER A CLOSE NAMED stops making its channel UNANSWERED (`FINDINGS.md#stranded-named`, extended 2026-10-30): a
	// peer's "read, nothing asked" is acked at a close, and a reply to it would only ping-pong with the peer's own boot.
	// Keyed on the letter's name, so the next letter gates. Unreadable state names nothing: every letter warns (form E).
	let namedCh = {}
	try { namedCh = JSON.parse(readDoc(join(ROOT, ".boot-state.json"), "utf8")).namedLetters || {} } catch {}
	// A NAME'S DATE, or null: here, above the loop, because the top-letters filter reads it too (round 4 F9: a bare digit pattern took
	// `1234-56-78` for a date the verdict could not read)
	const nameDate = (f) => {
		const m = /(\d{4})-(\d{2})-(\d{2})/.exec(f || "")
		if (!m) return null
		const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`)
		return Number.isFinite(t) ? t : null
	}
	for (const peer of peers) {
		// A DIRECTORY THAT COULD NOT BE READ IS NOT AN EMPTY DIRECTORY. This returned
		// {at:0} for both, and `continue` below then DELETED THE WHOLE ROW: review #8
		// measured chmod 000 on the channel directory and got a report one line shorter,
		// nothing added, `worst` unmoved - a channel that ceases to exist reads exactly
		// like a project with no peers. The `blind`/`unread` branches two screens down
		// were added against this very failure class for in/ and out/; this is the same
		// class, one level up, in the helper that feeds them.
		const newest = (dir) => {
			let best = 0, name = null
			try {
				for (const f of readdirSync(join(root, peer, dir))) {
					if (f.startsWith(".")) continue
					const m = statSync(join(root, peer, dir, f)).mtimeMs
					if (m > best) { best = m; name = f }
				}
			} catch (e) { return { at: 0, name: null, err: e.code || e.message } }
			return { at: best, name, err: null }
		}
		const inb = newest("in"), outb = newest("out")
		// NEITHER SIDE THERE is no channel: a folder a reviewer left its harness in (11-29: `review-reopen-gather-1b/`
		// printed "CANNOT SAY whether mail here is answered" - a row naming a channel that never was one, form D). A
		// side that exists and cannot be read is still the loud case below. LETTERS AT ITS TOP are a peer writing past
		// in/ and out/: a row, never a silence (round 2 F12: the skip made such a folder vanish, form E).
		if (inb.err === "ENOENT" && outb.err === "ENOENT") {
			let letters = []
			// a letter as the channels hold them (11-29: 301 .md, 2 .txt), its date ANYWHERE in the name (`work-leader-2026-09-04-...`, as
			// nameDate reads it), a FILE: round 3 F6 measured the date-first `.md` rule silent on both of those, and loud on a directory. A LINK TO
			// A FILE is one (round 4 F9: `isFile()` is false for the link itself, and a symlinked letter fell silent)
			const isFile = (e) => e.isFile() || (e.isSymbolicLink() && (() => { try { return statSync(join(root, peer, e.name)).isFile() } catch { return false } })())
			try {
				letters = readdirSync(join(root, peer), { withFileTypes: true })
					.filter((e) => isFile(e) && nameDate(e.name) !== null && /\.(md|txt)$/.test(e.name)).map((e) => e.name)
			} catch (e) { letters = [`(${e.code || e.message})`] }
			if (letters.length) row(`channel:${peer}`, WARN, `${letters.length} letter(s) at the top of exchange/${peer}/ and neither in/ nor out/ - ` +
				`read as no channel, so nobody can say whether they are answered (newest name: ${letters.sort().pop()})`)
			continue
		}
		// Both sides unreadable means the channel directory itself is: say so LOUDLY rather
		// than silently, and never fall through to the `continue` that removes the row.
		if (inb.err && outb.err) {
			row(`channel:${peer}`, WARN, `CANNOT SAY whether mail here is answered - the channel ` +
				`directory could not be read (${inb.err}) - this is NOT the same as having no mail`, ["unreadable"])
			continue
		}
		if (!inb.at && !outb.at) continue

		// WHAT THIS ROW USED TO SAY, and why it was a lie (2026-09-08). It compared the
		// newest mtime on each side, so a reply written 34 minutes after a letter marked
		// that letter answered - and NAMED it - whatever the reply was actually about.
		// Measured on this repo's own correspondence: the field's letter about `who`
		// arrived 16:26, a reply landed 17:00 answering two OTHER letters with no section
		// on `who` at all, and this row printed "answered ... to <the who letter>" for
		// seventeen hours. The field's own second-order point, fired on our instrument:
		// with the state unexposed every agent invents a proxy, and a proxy errs in the
		// COMFORTABLE direction.
		//
		// So a reply now NAMES what it answers - `Answers: <in filename>`, repeatable -
		// and the row computes the set nobody named. Still STATELESS: the evidence is the
		// letter's own text, there is no watermark and no read receipt, because a signal
		// that can be consumed gets consumed by accident (A13, A17).
		//
		// Letters that predate the convention are judged by the OLD rule and the row SAYS
		// so, rather than reddening on history it cannot re-derive. That grandfathering is
		// a constant, not a stored watermark, and it expires on its own as mail turns over.
		// 🔴 A DATE IN A FILENAME IS A FACT. AN MTIME IS NOT. This boundary was an mtime, and
		// review #8 C3 measured both directions on the real corpus: rsync-fresh mtimes gave 12
		// false UNANSWERED, and archive-restored mtimes turned the row GREEN AND NAMING - the
		// exact defect the marker replaced, re-entered through the grandfathering constant. A
		// `git checkout`, an `rsync` or a restore moves every letter across an mtime boundary
		// at once, and nothing on the row would say it had happened.
		//
		// The corpus already carried the answer and it was measured before this was written:
		// **15 of 15 letters on both sides name their own date** (`2026-09-08-...`, or embedded
		// as in `work-leader-2026-09-04-...`). A name survives every operation an mtime does
		// not. Day resolution, UTC, and the boundary is the DAY the convention was declared, so
		// a letter dated 09-08 is judged by the marker rather than grandfathered by an hour.
		//
		// AN UNDATED FILE IS TREATED AS NEW, which is the safe direction: it must be named by a
		// reply or the row warns. The unsafe direction would grandfather anything unparseable.
		const CONVENTION_DAY = Date.parse("2026-09-08T00:00:00Z")
		// The letter's OWN date when it has one, its mtime only as a last resort.
		const stampOfName = (name, mtime) => { const nd = nameDate(name); return nd === null ? mtime : nd }
		// THE AGE A ROW PRINTS IS NOT THE STAMP IT DECIDES BY. The verdict keeps the name's DAY (above: it survives a
		// restore); the age printed was that day's UTC midnight, so at 20h10 a letter named `2026-11-29-17h32-...` read
		// "arrived 19h ago" (11-29, STATUS NEXT 5) - a row naming what it did not measure. Now the name's HOUR, local as
		// `date` wrote it (161 of 161 timed names within 1 h of their mtime, measured 11-29); else the mtime when it falls
		// on the named day; else the day itself, never an age a restored mtime made up. The same time breaks a tie of two
		// letters of one day, which the day alone leaves to `readdir`'s order. Review `REVIEW-boot-age` (11-29), on the first
		// version: the hour is read off the SAME first date the verdict reads (a name with two dates printed the second's
		// age), and only when it ROUND-TRIPS (`2026-13-01-10h00` rolled into 2027 and printed "0s ago" while the verdict took
		// the mtime; `25h00`, `0099`); a time over 2 min ahead is no time (it printed "0s ago", the loudest false "fresh").
		// A name the verdict cannot date is judged by its mtime, and printed by it.
		const dayOf = (name) => {
			const m = /(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})h(\d{2}))?/.exec(name || "")
			if (!m || nameDate(name) === null) return null
			const [y, mo, d] = [+m[1], +m[2] - 1, +m[3]], d0 = new Date(y, mo, d)
			const ok = d0.getFullYear() === y && d0.getMonth() === mo && d0.getDate() === d
			let at = null
			if (ok && m[4] !== undefined) {
				const t = new Date(y, mo, d, +m[4], +m[5])
				if (t.getDate() === d && t.getHours() === +m[4] && t.getMinutes() === +m[5] && t.getTime() <= Date.now() + 120_000) at = t.getTime()
			}
			return { text: `${m[1]}-${m[2]}-${m[3]}`, d0: ok ? d0.getTime() : null, d1: ok ? new Date(y, mo, d + 1).getTime() : null, at }
		}
		const shownAt = (name, mtime) => {
			const n = dayOf(name)
			if (!n) return mtime > 0 ? mtime : null
			if (n.at !== null) return n.at
			return n.d0 !== null && mtime >= n.d0 && mtime < n.d1 ? mtime : null
		}
		const since = (name, mtime) => {
			const t = shownAt(name, mtime), n = dayOf(name)
			// the last: an undated name whose stat failed - never printed today (its stamp 0 is grandfathered), kept so a row never prints NaN
			return t !== null ? `${age(Date.now() - t)} ago` : n ? `on ${n.text}` : "at a time nothing says"
		}
		// a time nothing says is the start of its LOCAL day (the hours it is compared with are local), else the verdict's stamp
		const tieOf = (name, mtime, at) => { const t = shownAt(name, mtime); if (t !== null) return t; const n = dayOf(name); return n && n.d0 !== null ? n.d0 : at }
		// 🔴 EVERY LETTER, NEVER "THE NEWEST ONE". The first version of this fix read the date
		// out of the filename and then handed it `newest()`'s pick - which is still ordered by
		// MTIME - so a channel holding more than one letter went on deciding by mtime after all.
		// Review #9 C4 measured it on a two-letter fixture: names identical, only the mtimes
		// scrambled, and the row went from "UNANSWERED - the 09-07 letter" to "answered, to the
		// 09-05 one". Verbatim the failure the previous commit claimed to have removed. Live
		// exposure at the time: 14 of the 15 real letters were on that side, 13 of them in one
		// channel. `newest()` survives for exactly one question - WHEN did mail last arrive -
		// and decides nothing.
		const answered = new Set()
		// An `Answers:` that gives a letter's NUMBER (12-20, LESSONS §29): 25 replies did, where this row reads its file name, so 33 letters read "unanswered" and hid the one that asked
		// something. Said only when a letter that WAITS carries that number, and is not younger than the reply: the two sides share one numbering, so a number alone may be a letter of ours
		// (the first version accused 204 and 225, both ours, and five names that live in another channel: CHECK of 68eb817, S1). Any other wrong name gives its reader nothing to write.
		const claims = [], numberOf = (n) => (/\d{2}h\d{2}-(\d{1,4})-/.exec(n) || [])[1]
		let outMaxStamp = 0, outLast = null
		let unread = 0
		try {
			for (const f of readdirSync(join(root, peer, "out"))) {
				if (f.startsWith(".")) continue
				let txt = ""
				try { txt = readDoc(join(root, peer, "out", f), "utf8") } catch { unread++; continue }
				// The reply side needs the same treatment: a restore can make an OLD reply the
				// newest by mtime, and the legacy comparison below would then be judged against it.
				const nd = nameDate(f), omt = (() => { try { return statSync(join(root, peer, "out", f)).mtimeMs } catch { return 0 } })()
				const st = nd === null ? omt : nd, tie = tieOf(f, omt, st)
				if (st > outMaxStamp || (st > 0 && st === outMaxStamp && outLast && tie > outLast.tie)) { outMaxStamp = st; outLast = { name: f, mt: omt, tie } }
				// THE MARKER LIVES IN A HEADER ANCHORED TO THE FILE'S FIRST BYTE, and a file has
				// exactly one. The rule used to be "before the first fence, within 20 lines", and
				// review #8 MEASURED what that actually forbids: the fenced form, and nothing else.
				// A pasted `Answers: x.md` at line 5 of ordinary prose still marked x.md answered
				// AND printed "(it says so)" - evidence that looks like a claim, which is the exact
				// defect this whole block was written to remove, reintroduced by its own fix. The
				// blockquote form only failed by accident, on the `^\s*` in the old regex.
				//
				// POSITION IN FREE TEXT CANNOT SEPARATE A QUOTE FROM A CLAIM: whatever window is
				// chosen, prose can occupy it, and these two agents quote each other by pasting.
				// So the region is no longer guessed, it is ANCHORED - a `---` on line 1, closed by
				// the next `---`. Quoting a whole letter, front matter and all, cannot forge one:
				// the quoted `---` is not the file's first line. Two false NEGATIVES of the old
				// window go with it (a marker below an early fence, or past line 20): under an
				// anchored rule the position is defined rather than guessed, so neither is a
				// judgement call any more.
				//
				// The cost was measured on the corpus BEFORE the rule was chosen: 33 letters, one
				// carries a marker, one had to be migrated. Documented where a letter-writer reads
				// it - `exchange/README.md` - because a constraint that lives only in this comment
				// is one the next writer loses silently (review #8 D1).
				const fm = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/.exec(txt)
				if (fm) for (const m of fm[1].matchAll(/^(?:\*\*)?Answers:(?:\*\*)?[ \t]*(.+?)[ \t]*$/gm)) {
					for (const nm of m[1].split(/[,\s]+/)) if (nm) answered.add(nm.replace(/^`|`$/g, ""))
					for (const p of m[1].split(",")) { const ws = p.trim().split(/\s+/).map((x) => x.replace(/^`|`$/g, "")); if (ws.every((w) => /^(\d{1,4}|\S+\.md)$/.test(w))) for (const w of ws) if (!w.endsWith(".md")) claims.push({ w, f, tie }) }
				}
			}
		} catch { unread = -1 }
		// A SCAN THAT FAILED IS NOT AN EMPTY SCAN. Found by attacking this very fix, minutes
		// after writing it: with the marker logic disabled, BOTH channel arms went green rather
		// than falling back to anything - because the legacy rule only covers letters older
		// than the convention. For new mail the marker is the ONLY thing that can warn, so a
		// swallowed readdir error - an unreadable in/, a permission change, a regex that stops
		// matching - would print "answered" for a channel it never managed to look at. That is
		// the exact shape this row was rewritten to remove, reintroduced by its own try/catch.
		let open = [], legacyOpen = [], newestLetter = null, blind = null
		try {
			for (const f of readdirSync(join(root, peer, "in"))) {
				if (f.startsWith(".")) continue
				const mt = (() => { try { return statSync(join(root, peer, "in", f)).mtimeMs } catch { return 0 } })(), at = stampOfName(f, mt)
				if (!newestLetter || at > newestLetter.at) newestLetter = { name: f, at }
				// The old rule, applied to EACH pre-convention letter rather than to whichever
				// one happened to be newest by mtime: it is waiting when no reply is dated after
				// it. Grandfathered, and it expires on its own as mail turns over.
				if (at < CONVENTION_DAY) { if (at > outMaxStamp) legacyOpen.push({ name: f, at, mt }); continue }
				if (!answered.has(f)) open.push({ name: f, at, mt })
			}
		} catch (e) { blind = "in/ could not be read (" + (e.code || e.message) + ")" }
		const byWait = (a, b) => a.at - b.at || tieOf(a.name, a.mt, a.at) - tieOf(b.name, b.mt, b.at)
		open.sort(byWait)                     // the one waiting LONGEST first
		legacyOpen.sort(byWait)
		const legacyWaiting = legacyOpen.length > 0
		const dated = " (by date: this predates the Answers: convention)"

		// A reply this row could not read may be the very one that names the waiting letter, so
		// an unreadable out/ is reported as NOT KNOWING, never as an answer.
		const namedC = namedCh[`channel:${peer}`] || {}
		const openNew = open.filter((o) => !namedC[o.name]), openNamed = open.filter((o) => namedC[o.name])
		const first = openNamed.length ? namedC[openNamed[0].name] : null
		const namedNote = first ? `${openNamed.length === 1 ? openNamed[0].name : `${openNamed.length} letters`} NAMED at a close ` +
			`(${String(first.at || "").slice(0, 10)}: "${String(first.why || "").slice(0, 80)}")` : ""
		// every unanswered letter, named or not: the close keeps a naming while its letter is listed, and drops it after
		const letters = { letters: open.map((o) => o.name) }
		if (blind || unread) {
			row(`channel:${peer}`, WARN, "CANNOT SAY whether mail here is answered - " +
				(blind || (unread < 0 ? "out/ could not be listed" : unread + " repl(y/ies) could not be read")), ["unreadable"])
		} else if (openNew.length) {
			// the one waiting longest AND the newest: a letter that asked something sat behind 33 receipts, and the row named the oldest of them (12-20, LESSONS §29). By the letter's own time
			// (`tieOf`), and never one dated ahead: it would hold the place until it is answered, and hide the letter that just came.
			const when = (o) => tieOf(o.name, o.mt, o.at), last = openNew.filter((o) => when(o) <= Date.now() + 120_000).sort((a, b) => when(b) - when(a))[0]
			const newest = last && last !== openNew[0] ? `, the newest ${last.name}, ${since(last.name, last.mt)}` : ""
			const meant = claims.map((c) => ({ ...c, letter: openNew.find((o) => numberOf(o.name) === c.w && when(o) <= c.tie) })).filter((c) => c.letter).sort((a, b) => b.tie - a.tie)
			const meantNote = meant.length ? ` - ◦ "Answers: ${meant[0].w}" in out/${meant[0].f}: if that is ${meant[0].letter.name}, write its file name there${meant.length > 1 ? ` (+${meant.length - 1} more)` : ""}` : ""
			row(`channel:${peer}`, WARN,
				`UNANSWERED - ${openNew[0].name} arrived ${since(openNew[0].name, openNew[0].mt)}` +
				(openNew.length > 1 ? ` (+${openNew.length - 1} more unnamed by any reply${newest})` : "") + meantNote + (namedNote ? ` - ◦ ${namedNote}` : ""),
				[`unanswered:${openNew[0].name}`], letters)
		} else if (legacyWaiting) {
			row(`channel:${peer}`, WARN, `UNANSWERED - ${legacyOpen[0].name} arrived ` +
				`${since(legacyOpen[0].name, legacyOpen[0].mt)}${dated}` +
				(legacyOpen.length > 1 ? ` (+${legacyOpen.length - 1} more on the old rule)` : ""), [`unanswered:${legacyOpen[0].name}`], letters)
		} else if (openNamed.length) {
			row(`channel:${peer}`, OK, `◦ unanswered, and ${namedNote} - only a new letter gates`, null, letters)
		} else {
			// NAMED BY DATE, not by mtime. The green branch printed `inb.name` - newest by
			// mtime - so a restore made the row name the wrong letter while the verdict was
			// right (review #9 C4, second half).
			row(`channel:${peer}`, OK,
				`answered - last reply ${outLast ? since(outLast.name, outLast.mt) : `${age(Date.now() - outb.at)} ago`}` +
				(newestLetter ? `, to ${newestLetter.name}${answered.has(newestLetter.name) ? " (it says so)"
					: newestLetter.at < CONVENTION_DAY ? dated : ""}` : ""))
		}
	}
}

// -- 5b'. briefs left at the root: is a peer waiting on me THERE? ------------
// 2026-10-24: three briefs atlas's leader left at this repo's root (BRIEF-from-*.md, 09-18..09-26) sat a month with no
// reply - the owner's own request among them - while every channel row above read green: they were not in exchange/.
// A brief is answered when REPLY-to-<the same name>.md stands beside it, the name its writer asked for. A root that
// cannot be listed is said, never read as "no brief" (LESSONS form E).
{
	let names = null, why = null
	try { names = readdirSync(ROOT).filter((f) => /^BRIEF-from-.+\.md$/.test(f)) } catch (e) { why = e.code || e.message }
	const reply = (f) => f.replace(/^BRIEF-from-/, "REPLY-to-")
	const at = (f) => { try { return statSync(join(ROOT, f)).mtimeMs } catch { return Date.now() } }
	// answered = a reply AT LEAST AS NEW as the brief: a brief rewritten after its reply is open again (review #19 §8)
	const open = names ? names.filter((f) => !existsSync(join(ROOT, reply(f))) || at(reply(f)) < at(f)).sort((x, y) => at(x) - at(y)) : []
	if (why) row("briefs", WARN, `the repo root could not be listed (${why}) - a brief left there CANNOT BE SEEN`)
	else if (open.length) row("briefs", WARN, `UNANSWERED - ${open[0]} left at the root ${age(Date.now() - at(open[0]))} ago` +
		(open.length > 1 ? ` (+${open.length - 1} more)` : "") + ` - its writer reads ${reply(open[0])}`, open.map((f) => `unanswered:${f}`))
	else row("briefs", OK, names.length ? `${names.length} brief(s) at the root, each answered beside it` : "no brief left at the root")
}

// -- 5b''. stamps typed ahead of the minute they were written in (LESSONS §24, form D) ------------------------------------------
// A146 guards the LETTERS at ring time; this reads the files it does not: STATUS.md (always) and exchange/**/DISPOSITION*.md,
// BRIEF*.md, RESULT*.md written on or after STAMPS_SINCE (2026-12-09), review 1 fixed (REVIEW-stamps-1). The leader's sweep of 12-08 (`exchange/stamps/sweep-leader.mjs`,
// read-only): 112 files, 77 stamps in heading/bold-lead lines, 15 ahead of their file's mtime by 1-16 min - those older than
// STAMPS_SINCE are counted in the text, never gating. Rules and what it does not read: `scanStamps`.
{
	const r = scanStamps(ROOT), gate = r.late.filter((x) => x.gating).sort((a, b) => b.mtimeMs - a.mtimeMs || (a.file < b.file ? -1 : 1))
	const old = r.late.length - gate.length, causes = []
	const hhmm = (ms) => `${stampsPad(new Date(ms).getHours())}h${stampsPad(new Date(ms).getMinutes())}`
	// the correction in the SAME form as the stamp's own date (a dated line needs a dated stamp, or it stays ahead across midnight)
	const form = { full: ["%F %Hh%M", (ms) => `${stampsYMD(ms)} ${hhmm(ms)}`], short: ["%m-%d %Hh%M", (ms) => `${stampsYMD(ms).slice(5)} ${hhmm(ms)}`],
		dmy: ["%d/%m/%Y %Hh%M", (ms) => `${stampsYMD(ms).split("-").reverse().join("/")} ${hhmm(ms)}`], none: ["%Hh%M", hhmm] }
	let text = ""
	if (gate.length) {
		const x = gate[0], f = form[x.kind || "none"]
		text = `${x.file}:${x.line} says ${x.ymd} ${x.said}, the file was written ${stampsYMD(x.mtimeMs)} ${stampsHHMMSS(x.mtimeMs)} (${x.bound ? "its last commit's time" : "its mtime"}, local time` +
			`${process.env.TZ !== undefined ? `, TZ=${process.env.TZ || '""'}` : ""}): that minute had not begun` +
			` - type a stamp from $(date '+${f[0]}') in the command that writes the file; correct this one to ${f[1](x.mtimeMs)} and say it was corrected, quoting the old stamp in backquotes` +
			(gate.length > 1 ? ` (+${gate.length - 1} more: ${[...new Set(gate.slice(1).map((y) => y.file))].slice(0, 3).join(", ")})` : "")
		causes.push("stamps:late")
	}
	if (r.unreadable.length) {
		const u = r.unreadable
		text += `${text ? "; " : ""}${u.length} path(s) could not be read (${u[0].path}: ${u[0].why}) - a stamp there CANNOT BE SEEN`
		causes.push("stamps:unreadable")
	}
	// boot-greens S4 (fix 1 N1): the commit's side of STATUS.md was not read: its time (the `log`), or whether the file IS that commit (the `diff`) - a stamp ahead of the commit's time, but not of the mtime, would be green here (it was)
	if (r.commitUnread.length) {
		text += `${text ? "; " : ""}${/^git log/.test(r.commitUnread[0]) ? "STATUS.md's last commit time" : "whether STATUS.md IS its last commit"} was NOT read (${r.commitUnread[0]}) - a stamp ahead of its last commit's time but not of the file's mtime CANNOT BE SEEN`
		causes.push("stamps:commit-unread")
	}
	if (!text) text = `${r.noExchange ? "no exchange/ here - " : ""}${r.noStatus ? "no STATUS.md - " : ""}read ${r.files} file(s), ${r.stamps} stamp(s), none ${old ? "gating" : "ahead"}`
	if (old) text += ` (${old} older than ${stampsSinceMD()} not gating)`
	row("stamps", causes.length ? WARN : OK, text, causes)
}

// -- 5b'''. what the leader's own files take on the disk (row `disk`) -------------------------------------------------------
// 2026-12-27: the owner had to ask for the disk back (13 GB of old test clones in the scratch, 5 GB of `.git` in 82 review copies
// under exchange/) and no row had said it. BLOCKS, not apparent size; a hard-linked file once, across both places. It removes nothing.
// A folder removed while it is read (agents do that during a boot) takes no room and is not said; any other failure, a name that is not
// UTF-8 (listed, then never found), or the time limit is WARN "NOT measured", never OK (form E). A place that does not exist is 0; neither, no row.
// A printed path is exact, or in single quotes with its odd characters as `?`: a shell makes no other folder of it, and runs nothing.
function diskSaid(places, { home = "", limit = 4000, ms = 5000, now = () => performance.now() } = {}) {
	const MB = 1048576, started = now(), linked = new Set(), folders = []
	let unread = null, late = false, present = false
	const gone = (e) => e.code === "ENOENT" || e.code === "ENOTDIR"
	const failed = (e, path) => { unread ||= { why: e.code || e.message, path } }
	const room = (s) => {
		if (s.nlink > 1 && !s.isDirectory()) { const key = `${s.dev}:${s.ino}`; if (linked.has(key)) return 0; linked.add(key) }
		return s.blocks * 512
	}
	const sizes = places.map(({ path }) => {
		let top
		try { top = statSync(path) } catch (e) { if (!gone(e)) { present = true; failed(e, path) } return 0 }   // stat: a place that is a link is read through
		present = true
		let total = room(top)
		const todo = top.isDirectory() ? [[path, null]] : []
		while (todo.length) {
			if (now() - started > ms) { late = true; break }
			const [dir, first] = todo.pop()
			let names = []
			try { names = readdirSync(dir) } catch (e) { if (!gone(e)) failed(e, dir) }
			for (const name of names) {
				if (now() - started > ms) { late = true; break }
				const p = `${dir}/${name}`   // not join(): 1.3 s with it, 1.0 s without, measured
				let s
				try { s = lstatSync(p) } catch (e) { if (!gone(e) || p.includes("\uFFFD")) failed(e, p); continue }
				const bytes = room(s)
				let folder = first
				if (s.isDirectory()) { if (!folder) folders.push(folder = { path: p, bytes: 0 }); todo.push([p, folder]) }
				total += bytes
				if (folder) folder.bytes += bytes
			}
		}
		return total
	})
	if (!present) return null
	const typed = (path) => {
		const p = home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path
		if (/^[\w~./+@%:,=-]{1,75}$/.test(p)) return p
		const c = [...p.replace(/[^\p{L}\p{N}~./+@%:,=_ -]/gu, "?")], n = c.length
		while (Buffer.byteLength(c.join("")) > 70) c.pop()
		return `'${c.join("")}${c.length < n ? "…" : ""}'`
	}
	const mb = (bytes) => Math.ceil(bytes / MB)
	const all = sizes.reduce((a, b) => a + b, 0), over = all > limit * MB
	const parts = places.map((x, i) => `${x.name} ${mb(sizes[i])}`).join(", ")
	const bad = late ? `time limit ${ms / 1000} s met` : unread ? `${unread.why} on ${typed(unread.path)}` : ""
	if (!bad && !over) return { level: OK, text: `${mb(all)} MB of ${limit} (${parts})`, causes: null }
	const most = folders.reduce((a, b) => (!a || b.bytes > a.bytes ? b : a), null)
	const head = bad ? `NOT measured (${bad}): ${over ? "at least" : "saw"} ${mb(all)} MB, limit ${limit}` : `${mb(all)} MB, over ${limit}`
	return { level: WARN, text: `${head}: ${parts}` + (over && most ? ` - most: ${typed(most.path)} (${mb(most.bytes)} MB)` : ""),
		causes: [...(bad ? ["disk:unmeasured"] : []), ...(over ? ["disk:over"] : [])] }
}
try {
	const home = homedir()
	const said = diskSaid([{ name: "exchange", path: join(ROOT, "exchange") }, ...(has("--root") ? [] : [{ name: "scratch", path: join(home, ".cache", "claude-toolbox-scratch") }])], { home })
	if (said) row("disk", said.level, said.text, said.causes)
} catch (e) { row("disk", WARN, `NOT measured (${String(e.message).slice(0, 80)})`, ["disk:unmeasured"]) }   // a boot is never lost for this row

// -- 5c. did the previous session close? ------------------------------------
/**
 * The boot and the close are one loop, and this row is where they touch. A close writes
 * a marker; every session start writes another. If a start is newer than the last close,
 * the session before this one ended without one - so whatever it knew and did not write
 * down is gone, and this boot should not assume otherwise.
 *
 * It reports rather than blocks: a session may legitimately be killed, and a boot that
 * refuses to run because the last one crashed is a boot that gets bypassed.
 */
{
	let st = {}
	try { st = JSON.parse(readDoc(join(ROOT, ".boot-state.json"), "utf8")) } catch {}
	const closedAt = st.lastClose && Date.parse(st.lastClose.at)
	const startedAt = st.lastStart && Date.parse(st.lastStart)
	if (!closedAt) row("close", WARN, "no session has ever closed here - the protocol is new or unused")
	else if (startedAt && startedAt > closedAt)
		row("close", WARN, `the previous session did NOT close (started ${age(Date.now() - startedAt)} ago, last close ${age(Date.now() - closedAt)} ago) - anything it held and did not write down is gone`)
	else row("close", OK, `last close ${age(Date.now() - closedAt)} ago at ${st.lastClose.head || "?"}`)
}

// -- 6. the gate - run it; never infer it from a fingerprint -----------------
{
	// The fingerprint covers every input the gate READS, not only the code it lives in.
	// Review #3 R1 moved one variable to prove the gap: renaming an anchor in FINDINGS.md
	// - which A27 reads - left the fingerprint byte-identical at 817a7c78e24a while the
	// gate went red. A fingerprint that misses a gate's inputs claims a green it cannot
	// support, which is the whole failure class this project keeps finding.
	//
	// Widened 2026-09-04, and the hole was three tools wide before anyone looked: the list
	// read `bin/comm.mjs, install.mjs, test/attack.mjs`, while A29 has been executing
	// bin/session-registry.mjs through the generated stub since the day it was written,
	// and A32 imports bin/wake.mjs.
	// Any of those could be relaxed and every --fast boot would go on printing "last green
	// on these bytes" - review #3 R1's finding, re-earned by accretion rather than by a bad
	// commit. So the set is now ENUMERATED FROM THE DIRECTORY and the exceptions are named:
	// a tool added to bin/ tomorrow is a gate input by DEFAULT. An opt-in list is a promise
	// that whoever adds the next tool will remember this line, and that promise has been
	// broken here twice (see test/attack.mjs's POINTER_SOURCES for the same lesson).
	//
	// The two exclusions are the two files CLAUDE.md already declares are not the bus: they
	// spawn, and each carries its own --prove-red (the suite does start boot in fixtures: A39, A73, A142, A152). Counting them
	// would redden this row every time the boot is edited - a warning that fires for a
	// reason foreign to what it measures, which is how a row gets ignored.
	const NOT_GATE_INPUTS = new Set(["boot.mjs", "context.mjs"])
	// test/ THE SAME WAY since 2026-12-25: claim-red.mjs, then edge-legs.mjs (A128's 47 legs) and edge-screens.mjs (A130) were each found
	// outside a list written by hand. Named here: what a person runs and no arm of the gate executes, imports or reads.
	// TOOL_CONTROLS are out of the gate as their two tools are (NOT_GATE_INPUTS); A27 and A28 read their pointers, as they read the tools'.
	const NOT_GATE_TESTS = new Set([...TOOL_CONTROLS, "box-real.mjs", "kitty-resolve.mjs", "latency.mjs", "mutate.mjs", "proof-parts.mjs", "teams-real.mjs", "turn-corpus.mjs", "window-owners.mjs"])
	let gateCode = [], gateTests = ["test/attack.mjs"]
	// WHAT COULD NOT BE READ IS PART OF THE FINGERPRINT, and part of the row. Review #6 F8
	// and F9, both raised as "what I did not check" and both real:
	//
	//   F8 — a bare `catch {}` around the enumeration. A `bin/` that cannot be listed left
	//        `gateCode` EMPTY, silently narrowing the fingerprint to install.mjs +
	//        attack.mjs + docs, while the row went on saying "last green on these bytes".
	//        The bytes it meant were a third of the ones it named. Same class as R9, and it
	//        was mine, written in the commit that widened this set to close R1's hole.
	//   F9 — the per-file `catch {}`. "File deleted" and "file present but unreadable"
	//        hashed IDENTICALLY, so removing a gate input and locking one produced the same
	//        print, and the second is the state a broken permission actually leaves.
	//
	// Both are fixed the same way, and it is the way this file already fixed R9: an
	// unreadable input CHANGES the print (so the cached green cannot survive it) and is
	// NAMED (so nobody has to guess which). The error code goes into the hash, which is what
	// separates ENOENT from EACCES.
	let fpBlind = []
	try {
		gateCode = readdirSync(join(ROOT, "bin")).filter((f) => f.endsWith(".mjs") && !NOT_GATE_INPUTS.has(f))
			.sort().map((f) => `bin/${f}`)
	} catch (e) { fpBlind.push(`bin/ could not be listed (${(e && e.code) || "unreadable"})`) }
	try {
		gateTests = [...new Set([...gateTests, ...readdirSync(join(ROOT, "test")).filter((f) => f.endsWith(".mjs") && !NOT_GATE_TESTS.has(f)).map((f) => `test/${f}`)])].sort()
	} catch (e) { if (!e || e.code !== "ENOENT") fpBlind.push(`test/ could not be listed (${(e && e.code) || "unreadable"})`) }   // no test/ at all: attack.mjs, hashed as missing, says it
	const fp = createHash("sha256")
	if (fpBlind.length) fp.update(Buffer.from(`\0BLIND:${fpBlind.join("|")}\0`))
	// hook/ too: its sources and build.mjs, never target/ - A201 judges a program built from them
	const hookInputs = []
	const walkHook = (dir) => {
		for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
			const rel = `${dir}/${e.name}`
			if (rel === "hook/target") continue
			if (e.isDirectory()) walkHook(rel)
			else hookInputs.push(rel)
		}
	}
	try { walkHook("hook") } catch (e) { if (!e || e.code !== "ENOENT") fpBlind.push(`hook/ could not be listed (${(e && e.code) || "unreadable"})`) }
	if (fpBlind.some((x) => x.startsWith("hook/"))) fp.update(Buffer.from("\0BLIND:hook\0"))
	for (const rel of [...gateCode, "install.mjs", ...gateTests, ".claude/settings.json", ...gateDocs, ...hookInputs.sort()]) {   // the settings: A180 fires the hook they wire
		try { fp.update(readDoc(join(ROOT, rel))) }
		catch (e) {
			const code = (e && e.code) || "ERR"
			fp.update(Buffer.from(`\0UNREAD:${rel}:${code}\0`))
			// A gate input that is GONE is a different fact from one that is there and shut,
			// and only the second is a machine that needs attention. Both change the print;
			// only the second is worth a sentence.
			if (code !== "ENOENT") fpBlind.push(`${rel} (${code})`)
		}
	}
	const print = fp.digest("hex").slice(0, 12)
	const statePath = join(ROOT, ".boot-state.json")
	let prev = null
	try { prev = JSON.parse(readDoc(statePath, "utf8")) } catch {}

	if (FAST) {
		// NEVER OK. Review #3 R1: this branch could render a genuinely red gate as a tick,
		// and --fast is the path the SessionStart hook runs, so it was the verdict on
		// ~100% of boots. "Last green an hour ago on the same bytes" is evidence about the
		// PAST; the row is read as a verdict about NOW, and the header's own rule 3 forbids
		// inferring one from the other. UNKNOWN is the honest ceiling for a gate not run.
		const same = prev && prev.print === print
		const greenAt = dateMs(prev?.at)
		const fresh = Number.isFinite(greenAt) && Date.now() - greenAt < 864e5
		// A fingerprint taken over inputs this process could not read does not get to say
		// "these bytes". It says which ones it could not see, and it drops to WARN: the
		// comparison it just made is against a print computed the same blind way, so `same`
		// is true and means nothing.
		row("gate", fpBlind.length || !prev || !same || !fresh ? WARN : UNKNOWN,
			!prev?.print ? "never recorded green - run `node bin/boot.mjs` before touching the bus"
				: `NOT RUN (--fast) - last green ${ago(greenAt)}` +
				  (fpBlind.length ? ` - THE FINGERPRINT IS BLIND to ${fpBlind.join(", ")}, so "these bytes" names less than it sounds like`
					: same ? " on these bytes" : " on DIFFERENT bytes"))
	} else {
		const t0 = Date.now()
		// 🔴 A CEILING. Review #10 C6: the suite can HANG — a render exception leaves the
		// inbox undrained by design, and a loop waiting for it to empty never ends. Without
		// a timeout that hang is inherited by EVERY boot, and boot runs at every session
		// start, so one bad commit would make the project unstartable. 300 s was ~7× the
		// suite's 25-40 s; it is 3.2× its 94 s measured 2026-10-25. A ceiling, not a budget.
		// Rounded: the watchdog refuses a ceiling that is not a whole number (A134), and a computed one (93e3*1.1*3 =
		// 306900.00000000006, the 11-30 review's F5) would make every gate red with no row naming why.
		// The tag: this run's own, so a line the suite prints can never pass for the watchdog's (A134 review round 5, F3).
		const tag = randomBytes(8).toString("hex")
		const g = spawnSync("node", ["-e", GATE_WATCHDOG, join(ROOT, "test", "attack.mjs"), String(Math.round(GATE_SILENCE_MS)), tag],
			{ encoding: "utf8", timeout: GATE_BACKSTOP_MS, maxBuffer: 64 << 20 })
		const out = `${g.stdout || ""}${g.stderr || ""}`
		// The watchdog's own lines: exactly its grammar, after exactly this tag, nothing else (round 5, F3: no trim, no "first line
		// starting with", no stream order - an arm's indented detail, a `\r`, a usage line on stderr are all the suite's data).
		const wd = (s, re) => { for (const l of (s || "").split("\n")) { const m = l.startsWith(`GATE-WATCHDOG ${tag} `) && re.exec(l.slice(15 + tag.length)); if (m) return m } return null }
		// spawnSync's own failure first: an output past maxBuffer is ENOBUFS, with the SIGTERM it then sent as `signal` (round 3, finding 6, measured)
		const exitOf = (r) => r.error && r.error.code ? r.error.code : r.status !== null ? String(r.status) : r.signal || "?"
		// THE SUITE'S WHOLE OUTPUT, FOR TRIAGE (the A126 triage, fix 3, 12-02): the 12-01 red in a --prove-red fixture left
		// `["failed:A126"]` and nothing else, so nobody could say why. --prove-red sets this for the boots it runs on the REAL
		// suite, and keeps the file when the verdict is not the one its arm wants. Never set by a session; a failed write
		// changes no verdict. Armed in --prove-red ("prove-red: a real-suite verdict it did not want keeps ...").
		if (process.env.PROVE_RED_SUITE_OUT) try { writeFileSync(process.env.PROVE_RED_SUITE_OUT, `${out}\n[boot: the suite exited ${exitOf(g)}]\n`) } catch {}
		// A TIMEOUT IS NOT A FAILING SUITE and must not be reported as one: the arms that
		// did run say nothing about the arms that never did. Named separately, or a reader
		// goes looking for a red case that does not exist.
		const silentFor = (wd(g.stdout, /^silent (\d+) s$/) || [])[1]
		const hung = (g.status === 124 && !!silentFor) || !!(g.error && g.error.code === "ETIMEDOUT")
		// 🔴 EXIT 0 IS A GREEN ONLY WITH THE SUITE'S OWN LAST LINE (A134 review round 5, F6, measured): a suite killed by a signal Node
		// cannot name (34-64, the real-time ones) reaches the watchdog as exit 0 - libuv's raw exit is [0, ""], so the number is
		// lost before any JavaScript sees it, and no watchdog can say which signal it was. test/attack.mjs ends every run it finishes
		// with this line, last on its stdout (`finish`); a 0 without it is a death reported as 0, or an exit before the end.
		const closed = (g.stdout || "").split("\n").filter((l) => l.trim()).pop() === "✓ all adversarial checks passed"
		// F5 (review #5): `\s` matches a NEWLINE, so under /m the blank line before
		// test/attack.mjs's summary let `^\s+✓` swallow the banner itself - the row claimed
		// 31 where the suite ran 30, and that inflated number then propagated into CLAUDE.md
		// and into an adversarial brief. A counter that counts its own summary is the "two
		// lists that had to agree" family with a list and a counter. `[^\S\n]` is whitespace
		// that is not a line break.
		const pass = (out.match(/^[^\S\n]+✓/gm) || []).length
		const fails = out.split("\n").filter((l) => /^\s+✗/.test(l))
		const secs = ((Date.now() - t0) / 1000).toFixed(1)
		if (hung) {
			row("gate", RED, `attack HUNG — ${silentFor ? `silent for ${silentFor} s (past ${GATE_SILENCE_MS / 1000}), killed` : `still running at the ${GATE_BACKSTOP_MS / 1000} s backstop, killed`} after ${secs}s. The ${pass} arm(s) that ` +
				`ran are not a verdict on the ones that never did. A render exception leaves the inbox ` +
				`undrained BY DESIGN, and a loop waiting for it to empty then never ends. ` +
				`FINDINGS.md#suite-abort-reads-clean`, ["hung"])
		} else if (g.status === 0 && pass > 0 && closed) {
			// 🔴 AN ARM THAT NO LONGER EXISTS REDDENS NOTHING (LESSONS.md §7, 2026-10-25): a block replacement in
			// attack.mjs took A90 with it and the suite went from 91 to 90, all green. attack.mjs cannot see it - a
			// deleted arm leaves its declared AND its reported set - and review #10 A1 said why: a ratchet needs state
			// and a discharge. Both live here. The last green's arm ids are kept; one missing now warns, and this green
			// is NOT recorded until a close names the removal (`--ack gate=`), which records it. Ids, not a count: a
			// deleted arm and a new one keep the count. A state with no ids yet falls back on the count.
			const arms = [...new Set([...out.matchAll(/^[^\S\n]+✓\s+(A\d+)\b/gm)].map((m) => m[1]))].sort((a, b) => a.slice(1) - b.slice(1))
			const gone = prev && Array.isArray(prev.arms) ? prev.arms.filter((a) => !arms.includes(a)) : []
			const fewer = prev && !Array.isArray(prev.arms) && prev.pass > pass ? prev.pass - pass : 0
			// A green recorded over inputs that could not be read would be a cached green
			// covering less than the row claims, consulted by every --fast boot afterwards.
			if (fpBlind.length) row("gate", WARN, `attack ${pass}/${pass} in ${secs}s - but the fingerprint is BLIND to ${fpBlind.join(", ")}; this green is NOT being recorded`, [`blind:${fpBlind.join(",")}`])
			else if (gone.length || fewer) {
				const what = gone.length ? `${gone.join(", ")} ${gone.length === 1 ? "is" : "are"} GONE - the last green (${prev.head}) ran ${gone.length === 1 ? "it" : "them"}` : `${fewer} arm(s) FEWER than the last green (${prev.pass}, ${prev.head})`
				row("gate", WARN, `attack ${pass}/${pass} in ${secs}s - but ${what}, and an arm that no longer exists reddens nothing (LESSONS.md §7). ` +
					`Restore it, or name the removal at a close (--ack gate=), which records this green`,
					[`arms-gone:${gone.length ? (gone.join(",").length > 60 ? `${gone.length}#${causeSig(gone.join(","))}` : gone.join(",")) : `${prev.pass}->${pass}`}`],
					{ accept: { print, head: git("rev-parse", "--short", "HEAD"), pass, arms } })
			}
			else row("gate", OK, `attack ${pass}/${pass} in ${secs}s`)
			// MERGE. Review #3 R2: this wrote the object wholesale and erased `sources`,
			// `lastSource` and `lastSourceAt` - the record that exists to answer whether
			// /clear reports source "clear", which decides if the reboot loop is buildable.
			// CLAUDE.md tells every session to run a full boot, so the wipe happened through
			// documented use, and the file is gitignored so there was no recovery.
			// MERGED INTO THE BYTES ON DISK, not into `prev` - `prev` was read before the gate
			// ran and is up to 26 s old by now (review #7 F2, above).
			if (!fpBlind.length && !gone.length && !fewer) updateState((d) => ({ ...d, print, at: new Date().toISOString(), head: git("rev-parse", "--short", "HEAD"), pass, arms }))
		} else {
			// The single inference this tool may draw - and it never suppresses a run.
			const unchanged = prev && prev.print === print
			// The watchdog's own line - its refusal, or the suite's signal death - and every cause searched in STDERR FIRST (A134
			// round 4, note 5, measured by its review with these rows' code on the real watchdog: a suite that failed an arm and was
			// then SIGKILLed named only the ✗ arm, its kill and the arms it kept from running gone; a kill and a crash both said `exit:1`).
			const linesOf = (s) => (s || "").split("\n").map((l) => l.trim()).filter(Boolean)
			const errLines = linesOf(g.stderr), outLines = linesOf(g.stdout)
			// Round 5 (F3): the watchdog's kill line from STDOUT and its refusal from STDERR, each only with this run's tag (`wd`).
			const kill = wd(g.stdout, /^suite killed by (SIG[A-Z0-9]+)$/), usage = wd(g.stderr, /^usage: (.*)$/)
			const killedBy = kill ? kill[1] : undefined
			const watchdogSaid = kill ? `GATE-WATCHDOG suite killed by ${killedBy}` : usage ? `GATE-WATCHDOG usage: ${usage[1]}` : null
			const unclosed = g.status === 0 && !closed
			// Codes name WHICH arms failed (review #11b S5): three different red arms acknowledged
			// on three closes are three problems, not one guard waved past three times. A signal death is a code of its own, an arm
			// failed before it or not: an OOM kill and a crash are two causes, not one `exit:1`. So is an exit 0 the suite never
			// closed (round 5, F6): `exit:0-unclosed`, never `exit:0`, which reads as a pass.
			row("gate", RED,
				`attack: ${fails.length} FAILED, ${pass} passed in ${secs}s` +
				(unchanged ? " - CODE UNCHANGED since last green: the world moved, not the test (FINDINGS.md#A20)" : ""),
				[...(fails.length ? fails.map((f) => `failed:${(/✗\s+(A\d+)/.exec(f) || [null, f.replace(/^\s*✗\s*/, "").slice(0, 32).trim()])[1]}`).sort() : []),
					...(killedBy ? [`signal:${killedBy}`] : unclosed ? ["exit:0-unclosed"] : fails.length ? [] : [`exit:${exitOf(g)}`])])
			for (const f of fails.slice(0, 4)) row("", RED, f.trim().replace(/\s+/g, " ").slice(0, 150))
			// A RED WITH NO ✗ LINE SAYS WHY (A134's review, round 2, G5): the watchdog refusing its own arguments (exit 2) printed
			// "0 FAILED, 0 passed" and nothing else - every gate red, no row naming the cause. Round 3 (finding 4, measured on real
			// boots): `out` is stdout THEN stderr, so "the last line" was Node's own trailer (`Node.js v24.18.0`) for a syntax error
			// or a missing import, and a suite killed by a signal named its last PASSING arm. So: the watchdog's line, a row of its
			// own WHENEVER it is there, ✗ lines or not (round 4: the HUNG branch's rule - the arms that ran are no verdict on the
			// ones that never did - holds for a kill after a ✗ too); with neither, an error's own line, stderr's before stdout's
			// (round 4: an arm may print an error's text as data on stdout), then the last line that is not Node's trailer nor
			// its trace-warnings tip. Armed in --prove-red ("gate: a red names its cause").
			if (watchdogSaid) row("", RED, `exit ${exitOf(g)}: ${watchdogSaid.replace(/\s+/g, " ").slice(0, 150)}`)
			else if (unclosed) row("", RED, `exit 0: the suite never printed its closing line ("✓ all adversarial checks passed") - a death Node reports as exit 0 ` +
				`(a signal it cannot name, 34-64) or an exit before its end; its last line: ${(outLines.pop() || "none").replace(/\s+/g, " ").slice(0, 60)}`)
			else if (!fails.length) {
				const isError = (l) => /^[A-Za-z_.]*(Error|Exception)\b/.test(l)
				const why = errLines.find(isError) || outLines.find(isError) ||
					[...outLines, ...errLines].filter((l) => !/^Node\.js v\d/.test(l) && !/--trace-warnings/.test(l)).pop() || "no output at all"
				row("", RED, `exit ${exitOf(g)}: ${why.replace(/\s+/g, " ").slice(0, 150)}`)
			}
		}
	}
	// THE LAST NEGATIVE CONTROL, on the same row, full and --fast (LESSONS.md §19; `proveRedNote` above). Its own causes, so a
	// close that waves it past is counted apart from the suite's. It only ever RAISES the row: a red suite stays red.
	// Armed in --prove-red ("gate: the last prove-red is shown, and warns when it is missing, stale, red or unreadable").
	{
		const pr = proveRedNote(ROOT), r = rows.find((x) => x.label === "gate")
		if (r) {
			r.text += ` · ${pr.text}`
			if (codexPid || hiddenCodex) r.text += " · Codex: full boot, --close and real --prove-red need an authorized shell attached to the kitty window (codex --no-daemon), under borne with the window ancestors visible. Set TMPDIR=/var/tmp/<yours> outside every project, with no bus above it"
			if (pr.level > r.level) r.level = pr.level
			if (pr.causes.length) r.causes = [...(r.causes || []), ...pr.causes]
			if (r.level > worst) worst = r.level
		}
	}
}

// -- the close ---------------------------------------------------------------
/**
 * The close protocol, and it is deliberately not a checklist.
 *
 * A checklist is satisfied by feeling satisfied. This one is satisfied by the BOOT: a
 * session is closed when a full boot - gate included - reports nothing that is not
 * either fixed or NAMED. That makes the two protocols one loop with a single source of
 * truth, and it means the close cannot drift away from what the boot measures, because
 * it has no criteria of its own.
 *
 * Three rules follow:
 *
 * 1. NO SILENT PASS. A non-green row is either resolved or acknowledged by name with a
 *    reason (`--ack <row>=<why>`). There is no flag that waves everything through.
 *
 * 2. ACKNOWLEDGEMENTS ARE COUNTED, NOT JUST RECORDED. The standard the owner set, as CLAUDE.md's Close holds it: a
 *    guard that is defensible every time it is bypassed is already failing - count the
 *    bypasses, not their justifications; the RATE is the signal. A row waved past
 *    repeatedly is a row that is not doing its job, and this is where a protocol
 *    amendment gets its evidence instead of its opinion.
 *
 * 3. THE CLOSE WRITES A MARKER AND EVERY SESSION START WRITES ANOTHER, so the next boot
 *    can say whether the last session ended properly. That is the only state the two
 *    protocols share, and it is one timestamp each.
 */
let closeReport = ""
let closeFailed = false
if (CLOSE) {
	const EROSION = 3
	// What an ack of a row waves past: the causes it declares, or - declaring none - its level (review #11 R5a).
	const causesOf = (r) => r.causes && r.causes.length ? r.causes : [["ok", "unknown", "warn", "red"][r.level] || "open"]
	let st = {}
	try { st = JSON.parse(readDoc(join(ROOT, ".boot-state.json"), "utf8")) } catch {}

	// The `close` row describes the state BEFORE this run, and this run is what changes
	// it - so it reports, it does not block. Blocking on it would make every first close
	// require an acknowledgement for the condition it exists to remove, and would inflate
	// the erosion count of a row that was never the problem.
	// A close that does not carry the next move forces the next session to re-derive it -
	// which is the boot cost this whole project has been fighting, paid in judgment
	// instead of tokens. The section is written BY ME in STATUS.md, never by this tool:
	// a mechanism that authors the handoff is a plausible answer standing where a real
	// one should be, and it is the one thing I promised the other project's leader I
	// would not build.
	const statusPath = join(ROOT, "STATUS.md")
	let statusTouched = false
	try {
		const stc = st.lastClose && Date.parse(st.lastClose.at)
		statusTouched = !stc || statSync(statusPath).mtimeMs > stc
	} catch {}
	if (statusUnreadable) {
		closeFailed = true
		closeReport = `\n  ✗ NOT CLOSED - STATUS.md cannot be read (${statusUnreadable}), so its \`## ▶ NEXT\` section cannot be checked.\n` +
			`    To fix: ${statusRemedy(statusUnreadable, statusPath)}, then close again.\n`
	} else if (!nextText) {
		closeFailed = true
		closeReport = "\n  ✗ NOT CLOSED - STATUS.md carries no `## ▶ NEXT` section.\n" +
			"    Write what the next session must do FIRST, in enough detail that a session with no\n" +
			"    memory of this one can act on it without re-deriving anything.\n"
	} else if (!statusTouched) {
		closeFailed = true
		closeReport = "\n  ✗ NOT CLOSED - STATUS.md has not been touched since the last close.\n" +
			"    Either this session changed nothing, or the record does not reflect what it changed.\n"
	}

	const open = rows.filter((r) => r.label && r.label !== "close" && r.level !== OK)
	const unacked = open.filter((r) => !ACKS.has(r.label))
	const lines = []

	if (closeFailed) { /* the NEXT check already failed the close */ }
	else if (unacked.length) {
		closeFailed = true
		lines.push("  ✗ NOT CLOSED - these rows are neither fixed nor named:")
		for (const r of unacked) lines.push(`      ${r.label}  ${r.text.slice(0, 96)}`)
		lines.push("")
		lines.push("    Fix them, or name each one:  node bin/boot.mjs --close \\")
		lines.push(`      ${unacked.map((r) => `--ack ${r.label}="why this is acceptable"`).join(" \\\n      ")}`)
	} else {
		for (const r of open) lines.push(`  · acknowledged  ${r.label}: ${ACKS.get(r.label)}`)
		const head = git("rev-parse", "--short", "HEAD")
		const at = new Date().toISOString()
		// COUNTED AGAINST THE BYTES ON DISK, not against the snapshot `st` read at the top of
		// this block: review #7 F2. What the report prints is what was actually written.
		// REFUSE BEFORE WRITING, never after. An amendment that clears more than the operator
		// named is exactly the defect this rework exists to remove, so it is checked against
		// the state ON DISK first: a row with several eroding causes will not discharge on a
		// bare `--amended <row>=`, and a `@sig` nobody has acked is refused rather than
		// invented. Both refusals print what to type instead.
		{
			let disk = {}
			try { disk = JSON.parse(readDoc(join(ROOT, ".boot-state.json"), "utf8")) || {} } catch {}
			const known = disk.ackCauses || {}
			for (const [label, { sig }] of AMENDED) {
				const rowCauses = known[label] || {}
				const sigs = Object.keys(rowCauses)
				if (sig && !rowCauses[sig]) {
					closeFailed = true
					lines.length = 0
					lines.push(`  ✗ NOT CLOSED - --amended ${label}@${sig} names a cause that was never acknowledged.`)
					lines.push(sigs.length
						? `    The causes counted for ${label} are: ${sigs.map((x) => `@${x} "${rowCauses[x].why}"`).join(" · ")}`
						: `    Nothing has been acknowledged for ${label} at all.`)
					lines.push("    An amendment for a cause nobody raised discharges an imaginary debt.")
					break
				}
				if (!sig && sigs.length > 1) {
					closeFailed = true
					lines.length = 0
					lines.push(`  ✗ NOT CLOSED - ${label} carries ${sigs.length} acknowledged causes and --amended named none of them.`)
					for (const x of sigs) lines.push(`      @${x}  ${rowCauses[x].n}x  "${rowCauses[x].why}"`)
					lines.push(`    Amending one must not discharge the others - that is the defect this refusal exists for.`)
					lines.push(`    Name it:  node bin/boot.mjs --close --amended ${label}@<sig>="what it measures now"`)
					break
				}
			}
		}
		let written = {}, writtenCauses = {}
		const recorded = closeFailed ? false : updateState((d) => {
			const c = { ...(d.ackCounts || {}) }
			for (const r of open) c[r.label] = (c[r.label] || 0) + 1
			// PER CAUSE, alongside the row total. The total stays because arms and readers use
			// it; the three-strikes instruction now fires on a CAUSE. Migration is forward-only:
			// an old state file has no `ackCauses`, which reads as "no cause acked yet" - the
			// safe direction, since it demands more amendments rather than fewer.
			const causes = JSON.parse(JSON.stringify(d.ackCauses || {}))
			for (const r of open) {
				const why = ACKS.get(r.label)
				if (why === undefined) continue
				causes[r.label] = causes[r.label] || {}
				// Every cause the row declared was waved past by this ack, whatever it says. A row
				// that declares none is keyed on ITSELF - its level - never on the operator's
				// words (review #11 R5a: the hash fallback left every uncoded row evadable).
				for (const sig of causesOf(r)) {
					const prev = causes[r.label][sig] || { n: 0, why }
					causes[r.label][sig] = { n: prev.n + 1, why }
				}
			}
			// THE DISCHARGE (review #7 F10), now aimed. An amendment clears the CAUSE it names
			// and leaves the row's other causes standing - which is the whole point, and the
			// arm the previous code would have failed.
			const hist = Array.isArray(d.amendments) ? [...d.amendments] : []
			for (const [label, { why, sig }] of AMENDED) {
				const rowCauses = causes[label] || {}
				const target = sig || Object.keys(rowCauses)[0] || null
				const from = target && rowCauses[target] ? rowCauses[target].n : (c[label] || 0)
				hist.push({ row: label, why, at, head, from, cause: target, causeWhy: target && rowCauses[target] ? rowCauses[target].why : null })
				if (target && rowCauses[target]) {
					delete rowCauses[target]
					causes[label] = rowCauses
					if (!Object.keys(rowCauses).length) { delete causes[label]; delete c[label] }
					else c[label] = Object.values(rowCauses).reduce((a, v) => a + v.n, 0)
				} else delete c[label]
			}
			// THE LETTERS THIS CLOSE NAMED (`FINDINGS.md#stranded-named`): a `field:` row lists every untold letter it
			// sees, named or not. One acked here is recorded with the ack; one already named keeps its first naming; one
			// no longer stranded is dropped. A row whose bus did not answer lists `null` and its record is left alone.
			const namedAll = JSON.parse(JSON.stringify(d.namedLetters || {}))
			for (const r of rows) {
				if (!Array.isArray(r.letters)) continue
				const prev = namedAll[r.label] || {}, next = {}
				for (const id of r.letters) {
					if (prev[id]) next[id] = prev[id]
					else if (r.level !== OK && ACKS.has(r.label)) next[id] = { at, head, why: ACKS.get(r.label) }
				}
				if (Object.keys(next).length) namedAll[r.label] = next
				else delete namedAll[r.label]
			}
			d.namedLetters = namedAll
			// An arm removal NAMED here becomes the baseline (`gate`, LESSONS.md §7): the green the gate row held back.
			const gr = rows.find((r) => r.label === "gate" && r.accept)
			if (gr && gr.level !== OK && ACKS.has("gate")) Object.assign(d, gr.accept, { at })
			written = c
			writtenCauses = causes
			d.ackCounts = c
			d.ackCauses = causes
			if (hist.length) d.amendments = hist
			d.lastClose = { at, head, acked: [...ACKS.keys()], amended: [...AMENDED.keys()] }
			return d
		})
		// `!recorded` is TWO states and it used to render as one: the write genuinely failed,
		// or this close REFUSED before attempting it. Clobbering the refusal here replaced a
		// message naming which cause to amend with "the file could not be written" - a report
		// that sends the reader to check permissions on a healthy disk. Found by running it.
		if (!recorded && !closeFailed) {
			closeFailed = true
			lines.length = 0
			lines.push(`  ✗ NOT CLOSED - ${updateStateWhy || ".boot-state.json could not be written."}`)
			lines.push("    The acknowledgements and the close timestamp did not land, so the next boot would")
			lines.push("    inherit no record of this close at all. Fix the file, then close again.")
		} else if (!closeFailed) {
		for (const [label, { why, sig }] of AMENDED)
			lines.push(`  ⟳ amended       ${label}${sig ? "@" + sig : ""}: ${why} - THAT CAUSE's count is cleared, ` +
				`any other cause on the row still stands, and the amendment is recorded`)
		// Amendment evidence. Not a suggestion to think about it - a count.
		//
		// 🔴 ONLY FOR ROWS THIS BOOT ACTUALLY PRODUCED. It read the all-time map, so a row
		// that had been amended and DELETED went on demanding an amendment at every close,
		// forever, in the loudest line of the report - an instruction nobody could discharge,
		// about a guard that no longer existed (review #7 F10). A row that cannot be
		// acknowledged again cannot be eroding.
		// AND ONLY FOR ROWS THIS CLOSE ACTUALLY WAVED PAST. First it was every row ever counted
		// (a row amended and deleted demanded an amendment forever); then every row this boot
		// PRODUCES, which is still wrong in the direction that matters, and `field:work` proved
		// it the same day: acknowledged eight times, right every single time, and resolved on
		// 2026-09-05 by its owner relaunching the agent — after which the row was GREEN and the
		// close went on demanding that the guard be amended or deleted. A green row was not
		// waved past. It cannot be eroding, and the only way to silence it would have been to
		// misuse `--amended` on a guard that needed no amendment, which corrupts the very
		// evidence `CLAUDE.md` builds the amendment protocol on.
		const waved = new Set(open.map((r) => r.label))
		// ...AND PER CAUSE: a row waved for a NEW cause does not wave its old ones (10-30: a letter answered at 22h07, acked
		// 3x before, was demanded at a close that acked only the next letter on the same channel). It is demanded again the
		// next time IT is waved past, so real erosion is still caught.
		const wavedCauses = new Set(open.filter((r) => ACKS.has(r.label)).flatMap((r) => causesOf(r).map((sig) => `${r.label}@${sig}`)))
		// PER CAUSE. A row waved past three times for three DIFFERENT reasons is not eroding -
		// it is a row doing its job on three different problems, and demanding an amendment
		// there would push the operator to misuse `--amended` on a guard that needs none,
		// corrupting the evidence CLAUDE.md builds the whole protocol on.
		const eroding = []
		for (const [label, byCause] of Object.entries(writtenCauses)) {
			if (!waved.has(label)) continue
			for (const [sig, v] of Object.entries(byCause)) if (v.n >= EROSION && wavedCauses.has(`${label}@${sig}`)) eroding.push([label, sig, v])
		}
		const stale = [...Object.keys(written).filter((label) => !waved.has(label) && written[label] >= EROSION),
			...Object.entries(writtenCauses).filter(([label]) => waved.has(label)).flatMap(([label, byCause]) =>
				Object.entries(byCause).filter(([sig, v]) => v.n >= EROSION && !wavedCauses.has(`${label}@${sig}`)).map(([sig]) => `${label}@${sig}`))]
		if (eroding.length) {
			lines.push("")
			lines.push("  🔴 AMEND THE PROTOCOL - these CAUSES are being waved past, not acted on:")
			for (const [label, sig, v] of eroding) {
				lines.push(`      ${label} @${sig} acknowledged ${v.n}x for the same reason: "${v.why}"`)
				lines.push(`      A row defensible every time it is bypassed is already failing. Change what it`)
				lines.push(`      measures, or delete it. Raising nothing is not a fix.`)
				lines.push(`      When you have: node bin/boot.mjs --close --amended ${label}@${sig}="what it measures now"`)
			}
		}
		if (stale.length) lines.push(`  · ${stale.length} count(s) held as history for row(s) or cause(s) this close did not wave past (${stale.join(", ")}) - a row that is green, or a cause gone, is not eroding`)
		lines.push("")
		lines.push(`  ✓ CLOSED at ${head} - the next boot inherits a tree whose every row is green or named.`)
		}
	}
	if (!closeReport) closeReport = "\n" + lines.join("\n") + "\n"
}

// -- render -----------------------------------------------------------------
if (JSONOUT) {
	console.log(JSON.stringify({ worst, rows }, null, 2))
	process.exit(worst === RED ? 1 : 0)
}
const pad = Math.max(...rows.map((r) => r.label.length))
const open = statusText.split(/^## /m).find((x) => /OPEN/.test(x.slice(0, 12)))

// Assembled once and printed once, so the recorded size IS the emitted size. Printing in
// stages and summing the parts undercounted by the newline console.log adds per call -
// small, but a budget row that under-reports its own subject fails in the one direction
// that matters.
const report =
	`\nClaude Toolbox boot - ${new Date().toISOString().slice(0, 10)} - ${ROOT}\n\n` +
	// The headline only. The full section is in STATUS.md, which is tier 0 and read
	// anyway - printing all of it here would put the boot's own cost back where this
	// session spent the morning removing it.
	(nextText
		? `  ▶ NEXT, from the last close:\n` +
		  nextText.split("\n\n")[0].split("\n").map((l) => "    " + l.replace(/\*\*/g, "")).join("\n") +
		  `\n    (full section: STATUS.md ## NEXT)\n\n`
		: "") +
	rows.map((r) => `  ${r.label ? MARK[r.level] : " "} ${r.label.padEnd(pad)}  ${r.text}`).join("\n") + "\n" +
	(open
		? "\n  open (STATUS.md's claim - verify before acting):\n" +
		  [...open.matchAll(/^(\d+)\.\s+\*\*(.+?)\*\*/gm)]
			  .map((m) => `    ${m[1]}. ${m[2].replace(/`/g, "").slice(0, 96)}`).join("\n") + "\n"
		: "") +
	"\n  not run here: test/selftest.mjs - it spawns real `claude -p` sessions (minutes), and its" +
	"\n  BEHAVIOUR half is reported, never gated. Run it before changing delivery, and test/selftest-codex.mjs.\n" + closeReport

process.stdout.write(report)

// What this report costs the session it is injected into (R10).
if (FAST) {
	const bytes = Buffer.byteLength(report)
	updateState((d) => ({ ...d, reportBytes: bytes }))
}
process.exit(closeFailed || worst === RED ? 1 : 0)
