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
 *                                  LAUNCH IT ATTACHED: a background Bash of a claude session in a kitty window, under borne - never `setsid -f`.
 *                                  Its real-suite arms read the session above them; a run with none is refused (exit 2, nothing written) and prints the form to type.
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
import { readFileSync, writeFileSync, renameSync, closeSync, openSync, existsSync, readdirSync, statSync, lstatSync, utimesSync, mkdtempSync, mkdirSync, cpSync, copyFileSync, rmSync, unlinkSync, symlinkSync, readlinkSync, chmodSync, accessSync, constants as fsConstants } from "node:fs"
import { tmpdir, homedir } from "node:os"
import { join, dirname, resolve, basename } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { execFileSync, spawnSync, spawn } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { record as registryRecord, lookup as registryLookup, registryDir, sessionPid, startTimeOf, bootId, processState } from "./session-registry.mjs"
// NOT AT LINK TIME: boot is what diagnoses this file. A static import of a broken comm.mjs killed boot before its first row, and the session hook hides that.
let teamFaults = () => []
try { ({ teamFaults } = await import(new URL("comm.mjs", import.meta.url).href)) } catch {}
let configFaults = () => []
try { ({ configFaults } = await import(new URL("team.mjs", import.meta.url).href)) } catch {}

const ARGV = process.argv.slice(2)
const has = (f) => ARGV.includes(f)
if (process.argv.includes("--help")) {
	console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
		.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
	process.exit(0)
}
// An unknown flag REFUSES and does nothing (A162; work's letter 219: `--status --agent x` armed a relay), before any read of a session, a window or a file.
const KNOWN = new Set(["--fast","--json","--stamps","--prove-red","--hook","--close"]), VALUED = new Set(["--ack","--amended","--field","--only","--root"])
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
const MODE = new Set([...KNOWN, ...VALUED].filter((f) => !(["--ack", "--amended"].includes(f) && !has("--close")) && !(f === "--only" && !has("--prove-red"))))
const refused = refusal("boot", ARGV, { known: KNOWN, valued: VALUED, eaten: true, allowed: MODE })
if (refused) { process.stderr.write(refused); process.exit(2) }
const opt = (f, d) => { const i = ARGV.indexOf(f); return i >= 0 && ARGV[i + 1] ? ARGV[i + 1] : d }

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
//   R4  `detector`, the hash of the boot.mjs that RAN (round 3, N3), and `dirty`, when what the fixture copies is not HEAD's (round 3, N2:
//       untracked files count, the copy takes them): the row warns when this tree's boot.mjs is not those bytes, the way
//       the gate says "last green on DIFFERENT bytes", and on a dirty proof.
//   R5  a run writes `started` into the record FIRST, keeping the last verdict; its end replaces the whole record. A `started`
//       newer than the record's own run, whose process is gone, is a run that crashed or was killed: the row says so.
//       "Gone" is this repo's rule (round 3, N4): pid + start time + boot, the registry's `processState`, never a command line.
// A filtered run (--only) is not a control and is never recorded. Declared here, before `proveRed()` is called: it writes it.
const PROVE_RED_FILE = ".boot-prove-red.json"
// THE ONE LIST of the arms that run the REAL suite (test/attack.mjs) instead of the stub, and the one rule that selects an arm by `--only`. proveRed()'s
// `wanted` and the orphan guard just below read these two and nothing else, so the guard refuses exactly the runs that execute the real suite.
const PROVE_RED_REAL_ARMS = ["gate: a real bus defect (note cap)", "R1 a gate INPUT changing moves --fast"]
const [NOTE_CAP, R1_INPUT] = PROVE_RED_REAL_ARMS
const armWanted = (only, name) => !only || name.includes(only)
// 🔴 A RUN OF THE REAL SUITE NEEDS THE SESSION ABOVE IT (LESSONS.md §26). Seven of that suite's arms read it: A38 (claim.mjs `take`: sessionPid() is the holder),
// A46 A53 A57 A106 (`launch.mjs --print`, spawned by the suite itself: it REFUSES when resolveWindow(sessionPid(), windows()) names no caller window),
// A50 (names sessionPid() in a fake window), A59 (probes the window `resolveWindow(sessionPid())` names). So BOTH: a `claude` ancestor (what
// sessionPid() finds: argv0 `claude`) and the kitty window it stands in (a window whose shell is an ancestor of it, so `kitty` is an ancestor too).
// NAMED, NOT BUILT (review 1, N1): that is a little WEAKER than the arms. A59 wants `resolveWindow(...).how === "foreground process"` (test/attack.mjs, caller59), so a
// process named `claude` started from a session's Bash (the shape of `claude -p`) passes this guard and leaves A59 without its window; so does a kitty whose socket
// does not answer. The exact question is `resolveWindow(sessionPid(), windows()).how`; it is not asked here (it needs wake.mjs and a kitty that answers).
// PURE: the walk, sessionPid()'s answer and the load fault come in, a verdict goes out, so the arm can hand it a table. A walk that cannot finish, or a module that
// cannot be loaded (walk null), REFUSES (a miss refuses): kind "fault". Missing ancestors: kind "missing".
function realSuiteWorld(walk, session, loadFault = null) {
	const found = walk && walk.hits && walk.hits.length ? walk.hits.map((h) => `${h.name} ${h.pid} (by ${h.by})`).join(", ") : walk ? "no claude and no kitty" : "unknown"
	if (loadFault || !walk || walk.fault) return { ok: false, kind: "fault", found, why: loadFault ? `the ancestor walk could not run (${loadFault})` : `the ancestor walk could not finish: ${walk ? walk.fault : "no walk"}` }
	const missing = []
	if (!(session > 0)) missing.push("a `claude` ancestor (sessionPid() found none)")
	if (!walk.hits.some((h) => h.name === "kitty")) missing.push("a `kitty` ancestor (the window that session stands in)")
	return missing.length ? { ok: false, kind: "missing", found, why: `not above this process: ${missing.join(" and ")}` } : { ok: true, kind: "ok", found, why: "" }
}
// Loaded HERE and only for --prove-red: a tree copied without test/ (bin/boot.mjs is not in the installer's BUS_FILES, but a copy of this repo's bin/ alone is possible) must still boot.
async function proveRedWorld() {
	const only = opt("--only", null), needsReal = PROVE_RED_REAL_ARMS.some((n) => armWanted(only, n))
	let walk = null, loadFault = null
	try { walk = (await import(new URL("../test/window-owners.mjs", import.meta.url).href)).windowOwnersAbove() } catch (e) { loadFault = `test/window-owners.mjs: ${(e && (e.code || e.message)) || e}` }
	return { needsReal, ...realSuiteWorld(walk, walk ? sessionPid() : 0, loadFault) }
}
// The launch to type: attached (a background Bash of a claude session in a kitty window), under borne, the caller's own `--only` kept (review 1, N6).
const proveRedLaunch = (only, stamp) => `cd ${SELF} && BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000 BORNE_DUREE=9000 borne node bin/boot.mjs --prove-red${only ? ` --only '${only.replace(/'/g, `'\\''`)}'` : ""} > /tmp/comm-prove-red-${stamp}.log 2>&1`
// PURE (the arm calls it with a table): the refusal's text, by kind. `missing` -> the launch to type; `fault` -> what could not be read, NO launch line (the form is not the fault).
function refusalText(w, only, stamp) {
	const head = `✗ refused - this --prove-red would run the REAL suite (test/attack.mjs: the two arms "${PROVE_RED_REAL_ARMS.join('" and "')}")`
	if (w.kind === "fault")
		return `${head}, and it could not be judged whether what those arms need is above it: ${w.why}.\n` +
			"  Nothing was written, copied or started. This is not about how it was launched: fix what could not be read or loaded (named above), then run it again.\n" +
			"  A filtered run that selects neither real-suite arm (--only <another arm>) needs no session and is not refused."
	return `${head}, and its arms need a session above it - ${w.why}. Found above: ${w.found}.\n` +
		"  Seven of that suite's arms (A38 A46 A50 A53 A57 A59 A106) read the session above them (sessionPid(), and the kitty window it stands in). A run with neither\n" +
		"  goes red for its LAUNCH, having held the machine's heavy-command lock for its whole length (LESSONS.md §26). Nothing was written, copied or started.\n" +
		"  Type it from a Bash of a claude session that stands in a KITTY window (a launch with no kitty above it - `setsid -f`, cron, a unit, a shell outside the session's window - has none),\n" +
		"  as a background command, under borne (exchange/prove-red-12-10b/run.sh is that form, with a guard that stops the scope on low memory):\n" +
		`    ${proveRedLaunch(only, stamp)}\n` +
		"  A filtered run that selects neither real-suite arm (--only <another arm>) needs no session and is not refused."
}
// Exit 2 (not a verdict), before anything is written, copied or spawned: the RUNNING check and the start record come after this.
function refuseOrphan(w) {
	if (!w.needsReal || w.ok) return
	console.error(refusalText(w, opt("--only", null), new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "")))
	process.exit(2)
}
// What an arm whose nested runs are `--prove-red` with no `--only` prints when THIS control has no session above it (the guard would refuse those runs): ✗, never a pass.
// PURE, by kind like refusalText (CHECK-fix1 S5): a walk that could not be judged is not a missing session, so it names its cause and gives no launch line.
const couldNotRunNoSession = (w, only, stamp) => ` - THE ARM COULD NOT RUN: ` + (w && w.kind === "missing"
	? `this control has no session above it (${w.why}), and its nested runs are \`--prove-red\` with no \`--only\`, which the orphan guard refuses there. Launch it from a Bash of a claude session in a kitty window: ${proveRedLaunch(only, stamp)}`
	: `it could not be judged whether a session is above this control (${w ? w.why : "no verdict"}), and the orphan guard refuses its nested runs in that state. This is not about how it was launched: fix what could not be read or loaded.`)
const noSessionHere = () => couldNotRunNoSession(PROVE_RED_WORLD, opt("--only", null), new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, ""))
// R4: the detector's bytes, hashed the same way where the record is written and where it is read. Round 3 (N3): the record
// hashes the MODULE THAT RAN, the row this tree's bin/boot.mjs - a run of another file (an untracked bin/boot-experiment.mjs)
// recorded bin/boot.mjs's hash, a green proof of bytes that never ran. Now it records its own, and the row says "CHANGED".
function hashOf(file) {
	try { return createHash("sha256").update(readDoc(file)).digest("hex").slice(0, 12) } catch { return null }
}
function detectorPrint(root) { return hashOf(join(root, "bin", "boot.mjs")) }
// R5: the `started` of a run newer than the record's own run: running, or crashed. The row reads it, and so does the
// refusal of a second run (N5), so both judge the same run.
function pendingStart(rec) {
	const st = rec && typeof rec === "object" ? rec.started : null
	return st && typeof st.at === "string" && !(typeof rec.at === "string" && rec.at >= st.at) ? st : null
}
// What --prove-red copies from the proven tree into its fixture: the copy reads it, and so does the record's `dirty` (N2).
const FIXTURE_ENTRIES = [".gitignore", "bin", "install.mjs", "test", "CLAUDE.md", "README.md", "FINDINGS.md", "STATUS.md", "HISTORY.md", "DESIGN-autonomy.md", "CHANGELOG.md", "LESSONS.md"]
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
function writeProveRed(root, rec) {
	const p = join(root, PROVE_RED_FILE), t = `${p}.tmp-${process.pid}`
	// R6: a record that cannot land takes its temp file with it - left behind, it was an untracked file the `tree` row warned
	// on at every boot after. (.gitignore also covers the name, for a run killed between the write and the rename.)
	try { writeFileSync(t, JSON.stringify(rec, null, 2) + "\n"); renameSync(t, p) }
	catch (e) { try { rmSync(t, { force: true }) } catch {} throw e }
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
	if (typeof rec.at !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(rec.at) || isNaN(Date.parse(rec.at)) || !Number.isFinite(rec.secs) || !["green", "red"].includes(rec.verdict) ||
		!(typeof rec.release === "string" || rec.release === null) || typeof rec.detector !== "string" || ![true, false, null].includes(rec.dirty)) {
		// A first run in flight (or crashed) has a `started` and nothing else yet: that is not a corrupt record.
		if (rec.at === undefined && run) return { level: WARN, text: `NO prove-red finished yet${run}`, causes: causes.length ? causes : ["prove-red:none"] }
		return { level: WARN, text: `the prove-red record is unreadable (not its shape)${run}`, causes: ["prove-red:unreadable", ...causes] }
	}
	const day = rec.at.slice(0, 10)
	let text = `prove-red ${day} (${age(Date.now() - Date.parse(rec.at))} ago): ${age(rec.secs * 1000)}, ${rec.verdict === "green" ? "green" : `RED (${rec.failed} row(s))`}`
	if (rec.verdict !== "green") causes.push("prove-red:red")
	if (rec.dirty === true) { text += " on a DIRTY tree"; causes.push("prove-red:dirty") }
	// CHECK-fix4 S1: `null` is a `git status` that gave no answer (its limit, or no git). It was printed as NOTHING, which reads as a clean tree: it is said, and warns.
	else if (rec.dirty === null) { text += " on a tree whose state was NOT read (git status gave no answer)"; causes.push("prove-red:dirty-unknown") }
	const det = detectorPrint(root)
	if (det !== rec.detector) { text += ` - bin/boot.mjs ${det === null ? "UNREADABLE, cannot compare" : "CHANGED since"}`; causes.push("prove-red:detector") }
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
	if (lock.state === "unreadable") {
		const cure = lock.code === "EJSON" || lock.code === "ESHAPE" ? `start one: ${start}. It replaces this file (if an old watch still lives, both will wake you)` : "repair or remove that file; if .comm/watch itself is at fault, repair the folder"
		return { text: `⚠ its lock .comm/watch/${look.agent}.json could not be read (${lock.code}) - whether a watch runs is NOT known; ${cure}`, warn: true, causes: ["watch-unreadable:lock"] }
	}
	if (lock.state === "live") return { text: `watch live: pid ${lock.rec.pid}, since ${String(lock.rec.at || "?").slice(0, 16)}Z`, warn: false, causes: [] }
	const file = cfg.watch.tasks, how = `when you have nothing to do: ${start}`
	if (look.tasks && !Array.isArray(look.tasks)) return { text: `⚠ no watch running, and its tasks file ${cutAtWord(file, 60, 60)} could not be read (${look.tasks.code}) - what is due is NOT known: repair or write it, or correct "tasks" in .comm/config.json`, warn: true, causes: ["watch-unreadable:tasks"] }
	if (look.tasks && look.tasks.length) {
		const f = look.tasks[0], due = f.kind === "TASK"   // the due ones come first, the oldest at the head
		return { text: `⚠ no watch running, and ${look.tasks.length} task row(s) are due or cannot be read - first: ${f.kind} ${cutAtWord(f.thing, 120, 60)}${due ? `, due ${age(Date.now() - f.since)} ago - do it, then take its row out` : " - correct that row"}; ${how}`, warn: true, causes: ["watch-task"] }
	}
	return { text: `◦ no watch running - ${how}`, warn: false, causes: [] }
}
/**
 * A restart note, in the words of the reason the ledger gave for it (`basis`). ONE
 * rendering for the `ledger` row and every `field:` row: the two used to word the same
 * note differently, and both implied the clock was the only thing that could keep it live.
 *
 * `running` is the state three acknowledgements on 2026-09-13 were about — "LAPSED" printed
 * under a leader that was alive and still working. Nothing has lapsed while the armer runs:
 * the restart it declared has not happened yet. `FINDINGS.md#armer`.
 */
const noteWords = (n) => {
	const promise = n.ttl_s === null || n.ttl_s === undefined ? "no promise" : `${age(n.ttl_s * 1000)} promise`
	const old = n.age_s === null || n.age_s === undefined ? "age unmeasurable" : `armed ${age(n.age_s * 1000)} ago`
	if (n.basis === "running") return `◷ restart note for ${n.agent} (${old}) - its armer${n.by_pid ? ` (pid ${n.by_pid})` : ""} is still running, so nothing has lapsed: the ${promise} counts from its exit`
	if (n.basis === "quiet") return `◷ restart note for ${n.agent} waits for the relaunch - its armer exited, quiet ${age(n.quiet_s * 1000)} of a ${promise}`
	if (n.fresh) return `◷ restart note for ${n.agent} (${old}, ${promise})`
	const why = n.armer === "gone"
		? (n.quiet_s === null || n.quiet_s === undefined ? "its armer exited and its last activity could not be measured" : `its armer exited ${age(n.quiet_s * 1000)} ago with no relaunch`)
		: "judged on the clock alone - the note names no session"
	return `⚠ the restart note for ${n.agent} has LAPSED (${old}, ${promise}; ${why}) - its next start scores COLD`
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
	// #7 F2 rather than by any arm, which is why an arm now exists below.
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
let sessionAgent = ""   // who this session is, for the ledger; resolved in row 1
let thisPid = 0         // the pid of this session, for the registry; resolved in row 1
let gateDocs = []   // documents the gate suite declares it reads; feeds the fingerprint (R1)
let nextText = ""   // what the previous close said this session must do first

// The world is judged BEFORE proveRed() reads or writes anything (its RUNNING check and its start record come after).
const PROVE_RED_WORLD = has("--prove-red") ? await proveRedWorld() : null
if (has("--prove-red")) { refuseOrphan(PROVE_RED_WORLD); proveRed() }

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
	// 🔴 `--hook` WRITES TWO INSTRUMENTS, and `--root` governs only one of them (review #7
	// F13). It records a start into the ledger of whatever `--root` it is given — which
	// STATUS.md and the brief both warned about, twice, after it wrote fabricated data into
	// the real ledger twice in one day — and it ALSO writes
	// `$CLAUDE_COMM_RUNTIME/claude-comm/sessions/<pid>.json` for the CALLING process, which
	// `--root` does not touch at all. That second write always lands on the live machine and
	// always on the live session, and `bin/context.mjs` is keyed on it: a probe rooted at a
	// throwaway checkout replaced this session's registry entry with a scratchpad transcript
	// path while review #7 was being written.
	//
	// So a `--hook` aimed at another tree must ALSO have been aimed away from the machine's
	// registry. That is one env var, the arms already set it, and a person at a prompt gets a
	// refusal instead of a silently corrupted instrument. Refusing is safe here: the real
	// SessionStart hook passes no `--root` (see .claude/settings.json), so this branch is
	// unreachable from it.
	if (resolve(ROOT) !== resolve(SELF) && !process.env.CLAUDE_COMM_RUNTIME) {
		const msg = "boot: --hook --root <other tree> writes TWO instruments and --root governs one.\n" +
			`  · the ledger under ${ROOT} - a start recorded there is real data in that experiment\n` +
			"  · the machine-global session registry for THIS pid, which --root does not touch\n" +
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
	// the session's transcript_path and, since Claude Code 2.1.323, an `agent_id`. It took a start row, the source count and this whole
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

// -- 1. session identity, read the way every other scanner reads it ----------
{
	// The walk itself lives in bin/session-registry.mjs, imported by boot, by
	// bin/context.mjs and by the generated field hook stub. It used to be written out
	// here and again there; three copies of "which pid is this session" is three
	// chances for them to disagree about the answer every instrument is keyed on.
	const session = sessionPid()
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
	const declared = env ? (env.get("CLAUDE_COMM_AGENT") || "").trim() : ""
	// The ledger needs a subject and this is the only place that resolves one. An off-bus
	// session is still a session that can author a defect in its first fifteen minutes, so
	// it is recorded under a name that says exactly what it is rather than dropped.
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
	sessionAgent = askBus(session) || "unnamed"
	const kitty = (env && env.get("KITTY_LISTEN_ON") || "").match(/kitty-(\d+)/)
	const where = session ? `/proc/${session}` : "no claude ancestor"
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
	// `whoami` (not in the roster) and record as `unnamed` in the ledger, while `=leader` is
	// honoured — and all three printed the identical `declared "X"` with no mention of the
	// bus at all. A session that typed a typo is off the bus and was told its declaration
	// took.
	//
	// `none` is not a typo: `comm who` prints it as the documented way to take a session OFF
	// the bus deliberately, so it is the one refusal that is not a fault.
	const refused = declared && !onBus
	const deliberate = declared === "none"
	const how = declared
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
	row("session", refused && !deliberate ? WARN : authorExempt ? WARN : OK, `${how} (${where})` +
		`${kitty ? ` - kitty win ${kitty[1]}` : ""}${src}` +
		(authorExempt ? ` - ⚠ THE ROOT AT ${ROOT} SHIPS THE BUS AND IS NOT ON IT: no .comm/config.json` +
			" there, so launch.mjs cannot start an agent in it. Run: node install.mjs . --add-agent <name>=<dir>" : ""))
}

// -- 1b. the ledger: every session start, recorded where a reboot can be compared to it -
/**
 * `bin/ledger.mjs` answers "did the fifteen minutes after a restart cost us a defect".
 * It cannot answer anything without a CONTROL, and the control is every ordinary start -
 * so the recording begins now, months before the reboot mechanism exists. A ledger that
 * only starts recording when the feature ships has one arm and no denominator.
 *
 * Two properties this block is built for, both of them failure modes this repo has paid
 * for already:
 *
 *   · A HOOK MUST NOT BREAK A SESSION. Every path here is wrapped and the row never
 *     rises above WARN. The instrument is not worth one broken boot.
 *   · A SILENT INSTRUMENT MUST NOT READ AS A QUIET WORLD. If the append fails, the
 *     ledger later reports "no reboots recorded", which is indistinguishable from
 *     "no reboots happened" - `prove-the-probe`, exactly. So the write is VERIFIED by
 *     re-reading through the same tool, and a start that did not land is a WARN.
 */
{
	const LEDGER = join(ROOT, "bin", "ledger.mjs")
	const node = (args) => {
		try { return spawnSync(process.execPath, [LEDGER, ...args, "--root", ROOT], { encoding: "utf8", timeout: 5000 }) }
		catch { return null }
	}
	let wrote = null
	// Review #7 F9: what the muted stderr was trying to say, on its way to the row instead.
	let signalTrouble = null
	// R3(a), review #4: this used to require `payload.source` before recording, so a payload
	// that was empty, unparseable, or simply carried no `source` recorded NOTHING and left
	// `wrote` null - and the WARN branch was guarded by `wrote && !wrote.ok`, so the row
	// rendered a plain ✓ with the words "this start recorded" merely absent. Measured: three
	// payloads through the real --hook path gave identical ticks, 1 record and 0 records.
	// A suffix is not a mark. On a --hook run, failing to record is now a WARN, and the
	// reason travels with it.
	if (has("--hook") && !payload) {
		wrote = { ok: false, sid: null, why: "the hook payload was empty or unparseable" }
	} else if (has("--hook") && !(payload.source && sessionAgent)) {
		wrote = { ok: false, sid: null, why: !payload.source ? "the hook payload carried no `source`" : "no agent could be resolved for this session" }
	} else if (has("--hook") && payload && payload.source && sessionAgent) {
		// 🔴 ONE RECORDER PER ROOT, AND AT THIS ROOT IT IS THIS ONE (review #11 R1, then #11b
		// S1/S2). Since this repo went on its own bus `.claude/settings.json` ran this hook AND the
		// stub, and both recorded: 12 records for 6 sessions, the declared restart 214f0a0e scored
		// COLD. The first fix deferred HERE to the stub - on a regex over settings.json, never
		// checking the stub recorded, and handing this repo's instrument to the INSTALLED copy,
		// one install behind the code (in a fresh clone, with no `.comm/bin`, nothing recorded and
		// the row was green). Inverted: this hook runs `bin/` HEAD and re-reads its own write, so
		// it records; the STUB stands aside when ITS OWN directory's hooks wire `bin/boot.mjs --hook`
		// - here, only the root's; an expert's session never runs this hook (#11c T1). If that
		// test ever misses, the cost is a twin, which the ledger collapses - never a lost start.
		// The session id comes from the transcript path, not from a payload field: `Stop`
		// is documented to carry `session_id` and SessionStart was only ever OBSERVED to
		// carry `transcript_path` and `source`. Deriving it from the path uses what was
		// measured instead of what would be convenient.
		const tp = typeof payload.transcript_path === "string" ? payload.transcript_path : ""
		const sid = tp ? basename(tp).replace(/\.jsonl$/, "") : null
		// THE RESTART SIGNAL, CLAIMED HERE TOO. Review #6 F2: the claim lived only in the
		// generated hook stub, and THIS repo has no stub - its SessionStart hook is
		// `boot.mjs --hook`, so boot is the only recorder here. The signal was therefore
		// inert in the project that owns it: a note could be armed, the row would PRINT it,
		// and the same row would file the start as cold in the same sentence. STATUS.md's
		// own ▶ NEXT told the next session to arm one and restart, which could not have
		// worked. Reporting half shipped where the acting half did not exist.
		let sig = []
		let rsMod = null, taken = null
		try {
			const rs = join(ROOT, "bin", "restart-signal.mjs")
			if (existsSync(rs)) {
				const m = await import(pathToFileURL(rs).href)
				rsMod = m
				// Only a fresh context takes the note (review #11 R2/R7) - one list, the module's.
				const c = typeof m.mayClaim !== "function" || m.mayClaim(payload.source)
					? m.claim({ root: ROOT, agent: sessionAgent }) : { ok: true, signal: null }
				if (c.ok && c.signal) taken = c.signal
				// 🔴 THE ONLY TWO LINES THIS FILE WROTE TO STDERR WERE THE TWO IT MUTED. Both live
				// under `--hook`, and `--hook` is invoked by this repo's own SessionStart as
				// `... --hook 2>/dev/null || true` (review #7 F9). So: a note consumed - renamed,
				// gone - then not read, the start filed in the WRONG ARM of the experiment the
				// ledger exists to answer, the row green, and the one sentence that would have
				// said so discarded by configuration. The ledger row already knows how to carry a
				// reason; it carries this one now, and stderr keeps its copy for a direct run.
				if (!c.ok) {
					signalTrouble = `⚠ A RESTART SIGNAL FOR ${sessionAgent} COULD NOT BE CLAIMED (${c.why}) - this start is recorded as COLD and the note may be consumed`
					process.stderr.write(`claude-comm: a restart signal for ${sessionAgent} could not be claimed (${c.why}); this start is being recorded as COLD.\n`)
				}
				else if (c.signal) {
					if (c.signal.prev_session) sig.push("--prev-session", String(c.signal.prev_session))
					sig.push("--signal-src", String(c.signal.by || "unknown"))
					if (Number.isFinite(c.age_s)) sig.push("--signal-age", String(c.age_s))
					if (Number.isFinite(c.signal.ttl_s)) sig.push("--signal-ttl", String(c.signal.ttl_s))
					// The armer, measured at this claim (`FINDINGS.md#armer`): the ledger stores it
					// and `classify()` decides. Absent from an older restart-signal.mjs, and omitted.
					if (c.armer && typeof c.armer.state === "string") sig.push("--signal-armer", c.armer.state)
					if (c.armer && Number.isFinite(c.armer.quiet_s)) sig.push("--signal-quiet", String(c.armer.quiet_s))
				}
			}
		} catch (e) {
			signalTrouble = `⚠ THE RESTART SIGNAL COULD NOT BE LOADED (${(e && e.message) || e}) - this start is recorded as COLD`
			process.stderr.write(`claude-comm: the restart signal could not be loaded (${(e && e.message) || e}); this start is being recorded as COLD.\n`)
		}
		// --pending-auto: the covariate, counted by the ledger itself (one implementation,
		// not one here and one in the stub). See install.mjs's copy of this call.
		const r = node(["record", "start", "--agent", sessionAgent, "--source", payload.source,
			...(sid ? ["--session", sid] : []), "--quiet", "--pending-auto", ...sig])
		wrote = { ok: !!r && r.status === 0, sid, why: r ? (r.stderr || "").trim().split("\n")[0] : "spawn failed" }
		// A start that could not be recorded must not also have eaten the note (review #11 R3).
		if (!wrote.ok && taken && rsMod && typeof rsMod.restore === "function") {
			const back = rsMod.restore({ root: ROOT, agent: sessionAgent, record: taken })
			signalTrouble = `⚠ A RESTART SIGNAL WAS CLAIMED AND NOT RECORDED - ${back.ok ? "the note was PUT BACK for the next start" : `it is LOST (${back.why})`}`
		}
	}
	const q = node(["--json"])
	let a = null
	try { a = JSON.parse((q && q.stdout) || "") } catch {}
	if (!a) row("ledger", UNKNOWN, "bin/ledger.mjs did not answer - the reboot instrument is NOT reporting")
	else {
		// R3(b): this block's contract said the write "is VERIFIED by re-reading through the
		// same tool", and it was not - `wrote.ok` was the child's exit code and the query
		// was a separate call nobody compared it against. With the handoff directory
		// writable but not readable, boot printed "0 cold + 0 reboot start(s)" and "this
		// start recorded" in ONE SENTENCE, green. The re-read now actually happens: the
		// ledger reports the last start it can see, and it must be the one just written.
		const seen = a.lastStart && wrote && wrote.sid
			? (a.lastStart.session === wrote.sid ? "confirmed" : `the ledger's newest start is ${a.lastStart.session}, not the one just written`)
			: (a.lastStart ? "confirmed" : "the ledger reports no start at all")
		const bits = [`${a.starts.cold} cold + ${a.starts.reboot} reboot start(s)`,
			`${a.trials.cold}+${a.trials.reboot} completed trial(s)`,
			`${a.defects.total} defect(s)`, `verdict ${a.verdict}`]
		// R6: `mislabelled` and `exposureSkew` were computed, exported, rendered by the
		// ledger's own report - and dropped by the one rendering anybody reads at session
		// start. A counter written because "a mismatch is either tampering or a writer bug
		// and both need to be visible" was visible only in the tool nobody runs daily.
		if (signalTrouble) bits.push(signalTrouble)
		if (a.unreadable) bits.push(`⚠ ${a.unreadable} unreadable line(s)`)
		if (a.unreadableFiles && a.unreadableFiles.length) bits.push(`⚠ ${a.unreadableFiles.length} UNREADABLE LOG FILE(S)`)
		if (a.dirUnreadable) bits.push(`⚠ the ledger directory could not be read`)
		if (a.mislabelled) bits.push(`⚠ ${a.mislabelled} line(s) naming another agent`)
		if (a.exposureSkew) bits.push(`⚠ the arms' exposure is skewed`)
		// R6 AGAIN, review #6 F5: `caveats` was added to the ledger, printed under every
		// verdict by the ledger's own report - and dropped HERE, in the same commit, hours
		// after the comment above was written about `mislabelled`. A verdict quoted without
		// its caveat is the sub-population error the caveat exists to prevent: this arm
		// holds DECLARED restarts only, and a reader who never sees that will read UNKNOWN
		// or BETTER as a statement about restarts in general.
		//
		// It carries the ledger's POINTER, never a re-worded copy of the ledger's sentence -
		// a second wording here would drift from the one the tool prints, which is how the
		// two renderings disagreed in the first place. A caveat with no pointer falls back
		// to its own opening words, so an unpointed caveat cannot vanish silently.
		//
		// It does NOT redden the row. A caveat is a qualification of the verdict, not a
		// fault, and a row that warns at every boot for a permanent condition is the
		// warning-nobody-reads this file argues against 480 lines below.
		for (const c of a.caveats || []) {
			const ptr = [...String(c).matchAll(/((?:FINDINGS|README|STATUS)\.md#[A-Za-z0-9-]+)/g)].map((m) => m[1])
			bits.push(ptr.length ? `◈ verdict caveat: ${ptr.join(" ")}` : `◈ verdict caveat: ${String(c).slice(0, 60)}…`)
		}
		// A note is a restart somebody DECLARED and has not yet performed, and it is the
		// only state here that expires. Surfaced at boot because the mechanism's first real
		// use showed nothing anywhere would say so: the ~/Dev/mira leader armed one at the
		// start of its close with a 15-minute promise, and a close does not fit in fifteen
		// minutes. It was visible only because I happened to be watching his screen.
		// In THIS tree the fix is mine, so a lapsed note keeps its instruction.
		for (const n of (a.armed && a.armed.notes) || [])
			bits.push(n.fresh ? noteWords(n) : `${noteWords(n)}; re-arm it as the LAST act before the restart`)
		if (a.armed && a.armed.unreadable) bits.push(`⚠ ${a.armed.unreadable} restart note(s) the ledger could not read`)
		const lapsed = ((a.armed && a.armed.notes) || []).some((n) => !n.fresh) || (a.armed && a.armed.unreadable)
		const bad = a.unreadable || (a.unreadableFiles && a.unreadableFiles.length) || a.dirUnreadable
			|| a.mislabelled || a.exposureSkew || lapsed || signalTrouble
		const why = [
			(a.unreadable || (a.unreadableFiles && a.unreadableFiles.length) || a.dirUnreadable) && "log-unreadable",
			a.mislabelled && "mislabelled", a.exposureSkew && "exposure-skew",
			((a.armed && a.armed.notes) || []).some((n) => !n.fresh) && `note-lapsed:${((a.armed && a.armed.notes) || []).filter((n) => !n.fresh).map((n) => n.agent).sort().join(",")}`,
			(a.armed && a.armed.unreadable) && "note-unreadable", signalTrouble && "signal-trouble",
		].filter(Boolean)
		if (wrote && !wrote.ok) row("ledger", WARN, `THIS START WAS NOT RECORDED (${wrote.why || "no reason given"}) - ${bits.join(" - ")}`, ["not-recorded", ...why])
		else if (wrote && seen !== "confirmed") row("ledger", WARN, `THE WRITE WAS NOT SEEN BY THE RE-READ (${seen}) - ${bits.join(" - ")}`, ["write-unseen", ...why])
		else row("ledger", bad ? WARN : OK, bits.join(" - ") + (wrote ? " - this start recorded and re-read" : ""), why)
	}
}

/**
 * The agent name as the BUS resolves it - never a second implementation of the rule.
 * Silent on every failure: a name is a nicety here, and the ledger records `unnamed`
 * rather than nothing when it cannot get one.
 */
function askBus(sessionPidForCwd) {
	try {
		let cwd = ROOT
		try { cwd = readlinkSync(`/proc/${sessionPidForCwd}/cwd`) } catch {}
		const r = spawnSync(process.execPath, [join(ROOT, "bin", "comm.mjs"), "whoami", "--agent-root", cwd],
			{ cwd, encoding: "utf8", timeout: 5000 })
		return r.status === 0 && String(r.stdout).trim() ? String(r.stdout).trim() : null
	} catch { return null }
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
 * Two rules this row inherits from the ledger row directly above it, both paid for:
 *
 *   · A HOOK MUST NOT BREAK A SESSION - `record` returns reasons, never throws.
 *   · THE WRITE IS VERIFIED BY RE-READING IT (R3(b)). A write whose success is the
 *     child's own opinion of itself is not a measurement; this one is read back through
 *     `lookup`, the same function `bin/context.mjs` will use, and must come back with
 *     the same transcript.
 */
{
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
		row("registry", OK, "no claude ancestor - not a session, nothing to register")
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
// the session gets no report. That is still better than no limit (boot never returned). One deadline for the whole boot would close it; a smaller limit per child would not.
// A CONSTANT (CHECK-fix3 S2): `CLAUDE_COMM_BOOT_CHECK_MS` could shorten it and only the arm set it (2 s). That was three times the slowest check measured on a loaded
// machine (662 ms), so a slow check could redden the arm for the installer; and no leg tested the default. The arm now waits the real 5 s (leg `setFifo` asks for
// "did not answer in 5 s"), nothing else read the variable, and it is gone. Of the children boot waits for, the others have a limit of their own
// (comm/claim/ledger 5 s, leak-check 30 s and 5 s, the gate's watchdog its backstop) and `git` (`git()` above: 5 s, since `status` blocks on a FIFO `.git/info/exclude`).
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
	else if (chk.status === 0) row("bus", OK, "this repo's installed bus and hook stubs match its own code")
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
	let leader = "leader", roster = null
	try { const c = JSON.parse(readDoc(join(ROOT, ".comm", "config.json"), "utf8")); leader = c.leader || leader; roster = c.agents || null } catch {}
	let dirs = []
	try { dirs = readdirSync(ibx) } catch (e) { if (e && e.code !== "ENOENT") dirs = null }
	const box = new Map(), bad = []
	for (const a of dirs || []) {
		let files = []
		try { files = readdirSync(join(ibx, a)).filter((f) => f.endsWith(".json")).sort() } catch (e) { if (!e || e.code !== "ENOTDIR") bad.push(a); continue }
		for (const f of files) {
			try { const m = JSON.parse(readDoc(join(ibx, a, f), "utf8")); (box.get(a) || box.set(a, []).get(a)).push(m) } catch { bad.push(`${a}/${f}`) }
		}
	}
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
			parts.push(`⚠ ${mine.length} for ${leader}, UNREAD: ${mine.slice(0, 2).map((m) => `${m.from} [${m.kind}] ${String(m.ts).slice(0, 16)} ref: ${m.refPath || m.ref}`).join("; ")}${mine.length > 2 ? "; …" : ""}` +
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
		if (r.status === 3 || r.status === 4) row("leak", WARN, `NOT ARMED - ${(r.stderr || "").split("\n")[0].replace(/^✗ leak-check NOT ARMED: /, "")}`, ["unarmed"])
		// A hit AND unread files says both (CHECK-fix1 N4): the scanner's "and K file(s) were NOT read" line. `--all-cached` is what lists a word that is only in the TREE.
		else if (r.status === 1) { const un = /and (\d+) (?:tracked|staged) file\(s\) were NOT read \(([^)]*)\)/.exec(r.stderr || ""); row("leak", WARN, `${n} private word(s) in the tracked tree or the history on HEAD - NOT publishable: node bin/leak-check.mjs --all-cached lists them (never the words)` +
			(un ? `; and ${un[1]} tracked file(s) were NOT read (${un[2]}), so that list may be incomplete` : ""), ["found"]) }
		// Exit 5 (boot-reads-why): the scan read what it could, found nothing, and some tracked file could not be read. Not clean, not a crash.
		else if (r.status === 5) row("leak", WARN, `${(r.stderr || "").split("\n")[0].replace(/^✗ leak-check UNREAD \([^)]*\): /, "").slice(0, 200)} - fix the file, then boot again`, ["unread"])
		else if (r.status !== 0) row("leak", WARN, `the scan FAILED (exit ${r.status}${r.error ? `, ${r.error.code}` : ""}) - nothing was checked: ${(r.stderr || "").split("\n")[0].slice(0, 120)}`, ["failed"])
		else if (hooksBad) row("leak", WARN, `clean, but ${hooksBad} - nothing stops the next one: node bin/leak-check.mjs --install-hooks`, ["no-hooks"])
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
		const bits = [`${h} ${age(Date.now() - Number(ct) * 1000)} ago`, statusOut === null ? "uncommitted count NOT known (git status gave no answer)" : dirty ? `${dirty} uncommitted` : "clean"]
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
			if (!f.endsWith(".mjs")) continue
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
 * The list is read from a marker in CLAUDE.md rather than hardcoded here, so the file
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
	try {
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
		let total = 0, missing = [], unreadable = []
		for (const n of names) {
			try { total += statSync(join(ROOT, n)).size } catch (e) { if (e && e.code === "ENOENT") missing.push(n); else unreadable.push(`${n} (${(e && e.code) || e})`) }   // CHECK-fix1 S3: "do not exist" only on ENOENT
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
		row("budget", missing.length || unreadable.length ? RED : total > TIER0_BUDGET ? RED : total > TIER0_BUDGET * 0.85 ? WARN : OK,
			missing.length || unreadable.length
				? [missing.length && `tier 0 names ${missing.join(", ")}, which do not exist`, unreadable.length && `tier 0 names ${unreadable.join(", ")}, which are here and cannot be read`].filter(Boolean).join(" - ")
				: `tier 0 is ${total} B of ${TIER0_BUDGET} (${pct}%, ~${Math.round(total / BYTES_PER_TOKEN)} tokens) across ${names.join(" + ")}` +
				  (reported ? ` + ${reported} B of injected report` : " (report size not yet recorded)") +
				  (total > TIER0_BUDGET ? " - split it or cut it; raising the cap is not a fix" : ""))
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
		for (const rel of ["bin/comm.mjs", "install.mjs", "test/attack.mjs", "test/selftest.mjs"]) {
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
	const repoHash = (f) => sha(join(ROOT, "bin", f))
	for (const { path: p, label: name } of fieldProjects) {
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
		try { installed = readdirSync(join(p, ".comm", "bin")).filter((f) => f.endsWith(".mjs")).sort() } catch (e) { if (e && e.code !== "ENOENT") binErr = e.code || "?" }
		const commGone = linkToNothing(join(p, ".comm"))   // fix 1 S3: `.comm` is a link to nothing - its bin is behind it, not absent: the bus was not compared
		if (commGone) binErr = "ENOENT"
		const uncomparable = installed.filter((f) => repoHash(f) === null)
		const staleFiles = installed.filter((f) => repoHash(f) !== null && sha(join(p, ".comm", "bin", f)) !== repoHash(f))
		// An empty directory must not read as "everything matches": the bus is the file
		// every hook executes, so its absence is the loudest possible staleness.
		const busStale = !installed.length ? true : uncomparable.length ? null : staleFiles.length > 0
		// ONE wording and ONE pair of causes for what that comparison found, read by both rows of this loop (CHECK-fix3 N2). The comparison asks no child, so it
		// stands ABOVE the config check (it was below it, with `about`): a project that is not asked still says a stale, empty or uncompared bus, at the level it always had.
		const busSaid = busStale === null ? `UNCOMPARED (this repo has no ${uncomparable.join(", ")} to compare against)`
			: !installed.length ? "NOTHING INSTALLED in .comm/bin"
			: busStale ? `STALE vs repo: ${staleFiles.join(", ")}`
			: `bus current (${installed.length} files)`
		const busCauses = [busStale === true && `bus-stale:${installed.length ? about(staleFiles) : "empty"}`, busStale === null && "bus-uncompared"].filter(Boolean)
		// A project whose `.comm/config.json` is there but is not a regular file is NOT ASKED. `install --check` and `who` read it, and on a FIFO they wait (CHECK-fix2 S1:
		// 20 s for one project, the SessionStart hook's whole allowance); `claim.mjs` only tests that it exists and `ledger.mjs` never names it, and nothing waits on a
		// directory (CHECK-fix3 N1, measured there) - so the row says "would wait" of those two and of a FIFO only. It names the file and what it is, its own cause.
		// THE LEVEL (CHECK-fix4 S2): only a FIFO made main wait, and that row is new: WARN (DISPOSITION-check-fix2). Anything else (a directory, a link to /dev/null) the
		// installer refuses at once and main's row was RED ("install --check refused"): RED here too - a guard that was red does not become a warning. And RED with the
		// bus's own words and cause when the installed bus is stale, empty or uncompared (N2: RED before this check existed, then WARN with no word of it).
		// NOT restored (named): what main's row also said of such a project without needing its config - letters pending, claims, restart notes.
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
			row(`field:${name}`, !blind && busStale !== false ? RED : WARN,
				`${commGone ? "`.comm` is a link to nothing, not a folder" : `\`.comm/config.json\` ${cfgReach ? `cannot be reached (${cfgReach})` : "is a link to nothing, not a file"}`} - nothing in ${name} was asked (\`install --check\` and \`comm who\` read it): restore it - ${blind ? `the installed bus was not compared (${commGone ? "`.comm` leads nowhere" : `\`.comm/bin\` ${binErr}`})` : busSaid}`,
				["config-unreachable", ...(blind ? [] : busCauses)])
			continue
		}
		if (cfgKind) {
			row(`field:${name}`, busStale !== false || cfgKind !== "a FIFO" ? RED : WARN, `\`.comm/config.json\` is ${cfgKind}, not a file - nothing in ${name} was asked (\`install --check\` and \`comm who\` read it${cfgKind === "a FIFO" ? " and would wait" : ""}): restore it - ${busSaid}`,
				["config-not-file", ...busCauses])
			continue
		}
		const chk = spawnSync("node", [join(ROOT, "install.mjs"), p, "--check"], { encoding: "utf8", timeout: CHECK_MS, killSignal: "SIGKILL" })
		const unanswered = timedOut(chk)   // CHECK-fix1 B1: no answer is not drift, and not "in sync": its own words and cause below
		const drift = chk.status !== 0 && !unanswered, awayF = nestedOf(chk.stdout)   // roster folders that are not its agent (section 1b)
		// One fault in "teams" is no team (comm.mjs): a project that believes it has them must not read green.
		const teamsWrong = (() => { try { return teamFaults(JSON.parse(readDoc(join(p, ".comm", "config.json"), "utf8"))) } catch { return [] } })()
		// A misspelt "caps" refuses every launch there, a misspelt "reopen" is a Monday lost: said here too, before the night finds it.
		const configWrong = (() => { try { return configFaults(JSON.parse(readDoc(join(p, ".comm", "config.json"), "utf8"))) } catch { return [] } })()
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
			last = JSON.parse(lines[lines.length - 1]).delivered || null
		} catch {}
		// THE FIELD IS WHERE THE RESTARTS ARE. A note armed here and left to lapse costs the
		// experiment its scarcest event, and I learned that by watching a peer's terminal
		// rather than by reading my own boot. Cheap first, always: a readdir, and the ledger
		// is spawned only when there is actually something to ask about - the same shape the
		// hook stub uses for the doorbell, so the common boot pays one directory listing.
		let notes = [], noteDirBad = false
		let noteFiles = []
		try { noteFiles = readdirSync(join(p, ".comm", "restart")).filter((f) => f.endsWith(".json")) }
		catch (e) {
			// ABSENCE IS NOT INACCESSIBILITY, and the first version of this block conflated
			// them in one bare catch: a project that has simply never armed a note (no
			// directory at all) rendered as "a restart note is armed here and could not be
			// read". A false alarm in a row that is read at every session start is worse than
			// no row - it is the same defect as a silent miss, wearing the opposite face.
			// Caught on the first run, by the project that had nothing to report.
			if (e && e.code !== "ENOENT") noteDirBad = true
		}
		// WHAT FAILED IS PART OF THE REPORT. Review #6 F11: a failure of this spawn set
		// `noteDirBad`, and the row then said "this project's restart notes could not be read
		// at all" - naming the directory when what had actually failed was asking the ledger.
		// The two send an operator to different places: one is a permission or a corrupt file
		// in `.comm/restart/`, the other is a missing or broken `bin/ledger.mjs` in THIS repo,
		// and only the second is a defect on the machine reading the row.
		let ledgerUnreachable = false
		if (noteFiles.length) {
			try {
				const led = spawnSync("node", [join(ROOT, "bin", "ledger.mjs"), "--root", p, "--json"],
					{ encoding: "utf8", timeout: 5000 })
				notes = JSON.parse(led.stdout).armed.notes || []
			} catch { ledgerUnreachable = true }
		}
		// WHAT THIS PROJECT'S AGENTS ARE HOLDING. The port collision (`FINDINGS.md#claim-file`)
		// happened between two agents in ONE tree, and the peer's own written port registry
		// carries the defect he named himself: *"it only catches the agents that read it."* A
		// tool somebody has to remember to type is that same registry with a JSON extension.
		// So boot asks, at the one moment every agent is guaranteed to be looking.
		//
		// SPAWNED ONLY WHEN THERE IS SOMETHING TO ASK ABOUT - the identical shape as the
		// restart notes above, and for the identical reason: a project that has never claimed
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
			const w = whoRes = spawnSync("node", [join(p, ".comm", "bin", "comm.mjs"), "who", "--json"],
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
				const cl = spawnSync("node", [join(ROOT, "bin", "claim.mjs"), "list", "--json", "--root", p],
					{ encoding: "utf8", timeout: 5000 })
				claims = JSON.parse(cl.stdout).claims || []
			} catch { claimDirBad = true }
		}
		if (noteDirBad) notes = [{ agent: "?", age_s: null, ttl_s: null, fresh: false, unread: "dir" }]
		else if (ledgerUnreachable) notes = [{ agent: "?", age_s: null, ttl_s: null, fresh: false, unread: "ledger" }]
		// 🔴 AMENDED 2026-09-18, on the acknowledgement count and not on an opinion
		// (`FINDINGS.md#peer-state`). This row gated on three states of the PEER's own
		// operations and every acknowledgement said the same thing: only their leader can act.
		// atlas: mail for a stopped expert, 6 acks (under 5 wordings, which is why the counter
		// never fired) - and `send` had already told their leader "NOT running - held in inbox".
		// work: a gone-holder claim and a lapsed note, 6 acks, "only that leader can release them".
		// A row that demands an acknowledgement for what the reader cannot act on is LESSONS
		// form K. So they are PRINTED, never dropped, and no longer gate. What stays gated is
		// what THE BUS is responsible for: drift, a stale bus, mail nothing can deliver (no
		// roster entry, or a bus that would not answer), two sessions on one inbox, claims or
		// notes that could not be read. This loop never includes ROOT, so this repo's own state
		// is untouched by the amendment.
		const notesBad = notes.some((n) => n.unread)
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
				: drift ? ([drifted.length && `DRIFT: ${drifted.join(", ")}`, awayF.length && nestedSaid(awayF)].filter(Boolean).join(" - ") || `install --check refused (exit ${chk.status})`)
				: "hooks in sync",
			...(teamsWrong.length ? [`⚠ "teams" IGNORED, so a star: ${teamsWrong[0]}`] : []),
			...(configWrong.length ? [`⚠ ${configWrong[0]}`] : []),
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
			last ? `last delivery ${age(Date.now() - Date.parse(last))} ago` : "no delivery logged",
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
			...notes.map((n) => n.unread === "dir" ? `⚠ ${noteFiles.length} restart note(s) are here and ${join(p, ".comm", "restart")} could not be read`
				: n.unread === "ledger" ? `⚠ ${noteFiles.length} restart note(s) are here and bin/ledger.mjs could not be asked about them`
				: noteWords(n).replace(/^⚠/, "◦")),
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
			notesBad && "note-unreadable", dormantBad && "fields-unreadable", awake && "dormant-awake", teamsWrong.length > 0 && "teams-ignored", configWrong.length > 0 && "config-fault"].filter(Boolean)
		row(`field:${name}`, drift || busStale !== false ? RED : unanswered || mailStuck || whoSilent || inboxBad.length > 0 || claimsBad || shared.length > 0 || notesBad || dormantBad || awake || teamsWrong.length || configWrong.length ? WARN : OK,
			bits.join(" - "), causes, { letters: busAnswered && !asleep ? [...untoldLetters, ...claims.filter((c) => c.state === "gone").map(claimId)] : null })
	}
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
	// bin/ledger.mjs and bin/session-registry.mjs through the generated stub since the day
	// it was written, A32 imports bin/wake.mjs, and A34 now runs the ledger's own 34 arms.
	// Any of those could be relaxed and every --fast boot would go on printing "last green
	// on these bytes" - review #3 R1's finding, re-earned by accretion rather than by a bad
	// commit. So the set is now ENUMERATED FROM THE DIRECTORY and the exceptions are named:
	// a tool added to bin/ tomorrow is a gate input by DEFAULT. An opt-in list is a promise
	// that whoever adds the next tool will remember this line, and that promise has been
	// broken here twice (see test/attack.mjs's POINTER_SOURCES for the same lesson).
	//
	// The two exclusions are the two files CLAUDE.md already declares are not the bus: they
	// spawn, the gate does not run them, and each carries its own --prove-red. Counting them
	// would redden this row every time the boot is edited - a warning that fires for a
	// reason foreign to what it measures, which is how a row gets ignored.
	const NOT_GATE_INPUTS = new Set(["boot.mjs", "context.mjs"])
	let gateCode = []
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
	const fp = createHash("sha256")
	if (fpBlind.length) fp.update(Buffer.from(`\0BLIND:${fpBlind.join("|")}\0`))
	for (const rel of [...gateCode, "install.mjs", "test/attack.mjs", ".claude/settings.json", ...gateDocs]) {   // the settings: A180 fires the hook they wire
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
		const fresh = prev && Date.now() - Date.parse(prev.at) < 864e5
		// A fingerprint taken over inputs this process could not read does not get to say
		// "these bytes". It says which ones it could not see, and it drops to WARN: the
		// comparison it just made is against a print computed the same blind way, so `same`
		// is true and means nothing.
		row("gate", fpBlind.length || !prev || !same || !fresh ? WARN : UNKNOWN,
			!prev ? "never recorded green - run `node bin/boot.mjs` before touching the bus"
				: `NOT RUN (--fast) - last green ${age(Date.now() - Date.parse(prev.at))} ago` +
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
		} else {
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
	"\n  BEHAVIOUR half is reported, never gated. Run it before changing delivery.\n" + closeReport

process.stdout.write(report)

// What this report costs the session it is injected into (R10).
if (FAST) {
	const bytes = Buffer.byteLength(report)
	updateState((d) => ({ ...d, reportBytes: bytes }))
}
process.exit(closeFailed || worst === RED ? 1 : 0)

// -- the negative control ---------------------------------------------------
/**
 * Every row above is an assertion about the world, and this project's own history is
 * blunt about what an unfalsifiable one is worth: A10 spent a session asserting a
 * property true for every reachable value, and `to_agent` "looked like an audit field
 * and could not fail - and I was its first victim". So each row is DEMONSTRATED to
 * redden here, with exactly one variable moved against a fixture that is otherwise
 * byte-identical, and the boot script itself never touched.
 *
 * Each arm re-measures its own control immediately before arming, rather than reusing
 * one baseline: a control taken through different code than the arm validates nothing.
 *
 * `session` is deliberately absent. It reports what /proc says and has no pass/fail
 * semantics; it is labelled informational rather than dressed up as a gate.
 */
function proveRed() {
	// ONE RUN AT A TIME IN A TREE (round 3, review 2's N5). Two runs share one record: the second's start erased the first's
	// `started`, the first to end erased the second's, and the one killed left no trace (measured). borne's lock already
	// forbids two heavy commands at once; nothing in the code did. The second is refused before it writes anything, the first
	// judged as the row judges it (`pendingStart`, then pid + start time + boot). Filtered runs too: no record, the same load.
	// Exit 2: not a verdict. NOT covered: two runs starting within the same few milliseconds both read no `started`.
	{
		let cur = null
		try { cur = JSON.parse(readFileSync(join(SELF, PROVE_RED_FILE), "utf8")) } catch {}
		const other = pendingStart(cur)
		if (other && processState(other) === "alive") {
			console.log(`✗ another --prove-red is RUNNING in this tree since ${other.at.slice(0, 16)}Z (pid ${other.pid}): one at a time. This one did not start.`)
			process.exit(2)
		}
	}
	// Its own clock and what it proves, for the record it leaves (LESSONS.md §19; PROVE_RED_FILE above).
	const T0 = Date.now(), startedAt = new Date(T0).toISOString()
	const provenHead = (() => { try { return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: SELF, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() } catch { return null } })()
	const provenRelease = newestRelease(SELF).label || null
	// R4: the detector that runs (its bytes now, before anything is copied) and whether what the fixture copies is what HEAD says.
	// `null` where it cannot be said (no git, or no answer within the limit): the row then says the tree's state was NOT read, and warns (CHECK-fix4 S1; it said
	// nothing, which reads as "clean").
	// N2 (round 3): UNTRACKED FILES COUNT. The copy takes bin/, test/ and the documents from the working tree, untracked
	// files included - one untracked test/*.mjs turned an arm red on a record that said `dirty:false`. So: every change or
	// untracked file under what the fixture copies (FIXTURE_ENTRIES). Files git IGNORES there are not counted.
	const provenDetector = hashOf(fileURLToPath(import.meta.url))   // N3: the bytes that RUN, whatever their name
	// CHECK-fix4 S1: this `status` runs in the REAL repository. `--no-optional-locks`: it must not take `.git/index.lock` there - a kill of the whole run (borne's
	// MemoryMax, oomd) is a SIGKILL, and a lock held at that moment stays. The limit of `git()`, 5 s and the default signal: with `.git/info/exclude` a FIFO this call
	// waited without end. No leg sees either (it runs once, before the fixture exists): NAMED.
	const provenDirty = (() => { try { return execFileSync("git", ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all", "--", ...FIXTURE_ENTRIES, ".claude/settings.json"], { cwd: SELF, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).trim() !== "" } catch { return null } })()
	// R5: THE START IS RECORDED FIRST, the last verdict kept beside it, so a run that crashes or is killed (borne's MemoryMax, oomd,
	// a timeout) leaves a `started` the row reports, instead of the previous green printed on as if nothing had run.
	if (!opt("--only", null)) {
		let prev = null
		try { prev = JSON.parse(readFileSync(join(SELF, PROVE_RED_FILE), "utf8")) } catch {}
		// N4: the key the registry judges a process by - pid, start time, boot - so a pid reused later is not this run.
		try { writeProveRed(SELF, { ...(prev && typeof prev === "object" ? prev : {}), started: { at: startedAt, pid: process.pid, start: startTimeOf(process.pid), boot: bootId() } }) }
		catch (e) { console.log(`  ⚠ this run's START could not be recorded (${(e && e.code) || e}): a crash would leave no trace`) }
	}
	const SELFFILE = fileURLToPath(import.meta.url)
	const tmp = mkdtempSync(join(tmpdir(), "comm-boot-prove-"))
	process.on("exit", () => { try { rmSync(tmp, { recursive: true, force: true }) } catch {} })
	const pkg = join(tmp, "pkg"), proj = join(tmp, "proj")
	// EVERY child inherits this, and it must be set before the first one is spawned.
	// Found by reading a real boot report minutes after the registry shipped: the ledger
	// arms run the real boot with --hook, that child's ancestor walk reaches the REAL
	// session running the control, and so the control wrote its own fixture transcript
	// into the machine's live registry under the operator's own pid. The next boot then
	// reported `pid <me> -> 44444444-....jsonl` with a green tick. A control that writes
	// into the world it measures is not a control - this repo has the same lesson written
	// down twice already (STATUS.md, the two measurement traps).
	// G6 (review #5): this suite had the belt and no braces - the override was set, and
	// nothing in the repo would have said if it stopped being. Its arms run the real
	// `boot --hook`, whose ancestor walk reaches the operator's own session, so it is the
	// suite with the most to lose. Same assertion as A31, contents-hashed for the same
	// reason (a delete and an overwrite are different shapes and only one changes a name).
	const REAL_REG = join(process.env.CLAUDE_COMM_RUNTIME || process.env.XDG_RUNTIME_DIR
		|| `/tmp/claude-comm-${process.getuid?.() ?? "nouid"}`, "claude-comm", "sessions")
	// ATTRIBUTED, not merely compared (2026-09-05). This joined its entries into one string,
	// so ANY difference produced the sentence "this suite wrote into the world it measures" —
	// and this control runs for ELEVEN MINUTES, during which a person opening a Claude session
	// anywhere on this machine adds an entry. Measured: three real sessions started at
	// 17:59:57, 18:00:47 and 18:01:15 during one run, and the control named the suite. A check
	// whose job is attribution must not misattribute: an entry that CHANGED or VANISHED is the
	// suite, because nothing else rewrites an existing pid's file; an entry that APPEARED is
	// the suite only if its transcript points inside this fixture.
	const snapReal = () => {
		const out = new Map()
		try {
			for (const f of readdirSync(REAL_REG).sort()) {
				const raw = readFileSync(join(REAL_REG, f))
				let transcript = null
				try { transcript = JSON.parse(raw.toString("utf8")).transcript || null } catch {}
				out.set(f, { hash: createHash("sha256").update(raw).digest("hex").slice(0, 12), transcript })
			}
		} catch {}
		return out
	}
	const realBefore = snapReal()
	// 🔴 THE IDENTITY VARIABLE IS SCRUBBED, and it is this project's own launcher that sets it.
	// bin/launch.mjs:113 passes --env=CLAUDE_COMM_AGENT=<agent> into every session it starts, so
	// the FIRST time that launcher was used - to start the one agent whose charter is to run
	// these controls - every suite in the repo broke for it: attack aborted with 8 red and 36
	// arms never reached, boot went 8 red, claim 2. Mechanism: whoami() returns null when the
	// declared name is not in the roster, and no FIXTURE roster contains a real agent's name.
	// Every child inherits this, which is the same reason CLAUDE_COMM_RUNTIME and
	// CLAUDE_COMM_PROJECTS are overridden here. A control that inherits the world it measures
	// is not a control. Review #9 C1.
	delete process.env.CLAUDE_COMM_AGENT
	// and bare mode's, which a `--bare` session sets for its children: every stand-in below would be bare, counted for nobody
	// (88's review 1, F1, measured on attack.mjs's A19 A20 A23 A25; here by reading only). FINDINGS.md#bare
	delete process.env.CLAUDE_CODE_SIMPLE
	process.env.CLAUDE_COMM_RUNTIME = join(tmp, "runtime")

	mkdirSync(pkg)
	// `.gitignore` is in this list for the same reason the fixture below gets a real upstream:
	// a control must start where the real repo starts. Without it, `.boot-state.json` — which
	// EVERY close writes — is untracked and unignored here, so the `tree` row is yellow for the
	// whole close block and no arm can construct a green one. That cost a red arm on 2026-09-07
	// which read as "the close haunts a healed row" and was nothing of the kind.
	// FINDINGS.md#erosion-arm
	// LESSONS.md is here for the reason A28 exists: bin/ comments point at it, and a fixture
	// missing a pointed-at document reddens the `gate` row - which then failed SEVEN close arms
	// behind it, because a close refuses on a red row. Measured 2026-09-10, and the cascade is
	// the honest behaviour: one dangling pointer, one red row, every gate downstream refusing.
	for (const e of FIXTURE_ENTRIES) {
		if (existsSync(join(SELF, e))) cpSync(join(SELF, e), join(pkg, e), { recursive: true })
	}
	// SAME REASON AS THE .gitignore ABOVE: the `session` row now reddens for a root that
	// ships the bus and carries no roster, and this fixture ships the bus. Written rather
	// than copied from `.comm/` - a control that reads the live state it is measuring is
	// not a control, and this file already carries that lesson twice.
	mkdirSync(join(pkg, ".comm"), { recursive: true })
	writeFileSync(join(pkg, ".comm", "config.json"),
		JSON.stringify({ leader: "leader", agents: { leader: "." } }, null, 2) + "\n")
	// 🔴 A STUB SUITE IN THIS FIXTURE, the real one only where the real verdict IS the property (LESSONS.md §19, 2026-12-01).
	// Every full boot here runs the fixture's test/attack.mjs, and ~40 of them ran the REAL one: ~1 000 s each, 12 h 45 min in
	// all. An arm about the close, the state file, the arm-id ratchet or the fingerprint needs a gate that ANSWERS, not the
	// suite's verdict - so the fixture carries `stubSuite()`: the real suite's `gate-docs` line verbatim (the archive row and
	// the fingerprint read it), one `✓ A<n>` line per arm and the suite's own summary, in milliseconds. COMMITTED, so the tree
	// row is green and `reset --hard baseSha` keeps it. Its mtime is the copy's, so the `status` row still sees a checkout.
	// The arms whose property IS the real suite's verdict run test/attack.mjs itself, in `pkgReal` below.
	const suiteP = join(pkg, "test", "attack.mjs")
	const REAL_SUITE = readFileSync(suiteP, "utf8"), suiteAt = statSync(suiteP)
	writeFileSync(suiteP, stubSuite(REAL_SUITE))
	utimesSync(suiteP, suiteAt.atime, suiteAt.mtime)
	// A FRESH GREEN RECORD of this control, written by the writer the control itself uses: the gate row reads it at every boot,
	// and without it every gate row here would warn "no prove-red". The arm on that note moves this file, one case at a time.
	// The shape a real run writes (round 2): the fixture's own newest release, its own detector's bytes, a clean tree.
	const seedProveRed = () => writeProveRed(pkg, { v: 1, at: new Date().toISOString(), secs: 1, verdict: "green", failed: 0, ran: 1, head: null,
		release: newestRelease(pkg).label || null, detector: detectorPrint(pkg), dirty: false })
	seedProveRed()
	const g = (...a) => execFileSync("git", a, { cwd: pkg, stdio: "ignore" })
	g("init", "-q")
	g("config", "user.email", "boot@fixture"); g("config", "user.name", "boot")
	g("add", "-A"); g("commit", "-qm", "fixture")
	// The fixture gets a real upstream. Without one the tree row sits at warn ("no
	// upstream") before any arm fires, so the uncommitted-work arm would move a row
	// that was already yellow and prove nothing - which is exactly what the first run
	// of this control reported. A control must start where the real repo starts.
	execFileSync("git", ["init", "-q", "--bare", join(tmp, "origin.git")], { stdio: "ignore" })
	g("remote", "add", "origin", join(tmp, "origin.git"))
	g("push", "-q", "-u", "origin", "HEAD")
	const baseSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: pkg, encoding: "utf8" }).trim()
	// THE REAL SUITE'S FIXTURE: this one, copied before any boot has run in it, with test/attack.mjs put back and committed.
	// In a HIDDEN folder, so no `--field` scan of `tmp` takes it for a project: it carries `.comm/config.json` (copied from pkg),
	// and the field scan reads two levels (`tmp/real-suite/pkg` was a project the day it did - 2026-12-06, A152). The scan asks whether
	// a hidden depth-1 folder is itself a project (counted if so) and never descends it: `.real-suite` is safe because it is not
	// itself a project, only its `pkg` is. Its own .boot-state.json, so the real suite's arm ids never meet the stub's in one ratchet (`gate: an arm gone`).
	const pkgReal = join(tmp, ".real-suite", "pkg")
	cpSync(pkg, pkgReal, { recursive: true })
	writeFileSync(join(pkgReal, "test", "attack.mjs"), REAL_SUITE)
	// A180 fires the hook through this repo's own .claude/settings.json: without that file the real suite is red here on a tree whose gate is green (cd-guard REVIEW B1). In pkgReal ONLY: in `pkg` a leg
	// below writes the same path, then takes the folder away. `git add`, for `commit -a` takes no new file. Absent in SELF: A180 says so by itself, in the gate as here.
	if (existsSync(join(SELF, ".claude", "settings.json"))) {
		cpSync(join(SELF, ".claude", "settings.json"), join(pkgReal, ".claude", "settings.json"))
		execFileSync("git", ["add", "-f", "--", ".claude/settings.json"], { cwd: pkgReal, stdio: "ignore" })
	}
	execFileSync("git", ["commit", "-qam", "the real suite"], { cwd: pkgReal, stdio: "ignore" })
	// 🔴 THE REAL SUITE'S GIT READS THE REAL REPOSITORY'S HISTORY (2026-12-07; REVIEW-prove-red-history S1 S2). `pkg` is one fresh root
	// commit, so an arm that asks git for an OLD commit of the package (A142 reads install.mjs at efdca9b) could never arm in the real-suite
	// control: `.3`'s run ended "2 boot row(s) could NOT be reddened" on exactly that, 64 minutes in, the ordinary gate green an hour before.
	// `objects/info/alternates` lets git READ SELF's objects and write only its own: no ref, no HEAD, nothing written into SELF.
	// WRITTEN INTO `pkgReal` ONLY, AND ONLY NOW, AFTER ITS COMMIT: `git add` stores nothing git already finds through an alternate, so a file
	// written before the commit leaves the fixture's OWN blobs in the real repository, where a `gc --prune` can take one (measured, review S1)
	// - and `pkg`, which serves ~100 stub arms that read no history, is byte-for-byte what it was without this.
	// SELF may be a worktree: the COMMON dir holds the objects. Only when SELF is itself the top of a checkout (an empty --show-prefix),
	// never a folder inside some other repository. NOT PRINTED UNTIL READ BACK: SELF's HEAD, which pkgReal's own history does not hold,
	// must resolve through pkgReal's git (a property of SELF, so no commit of A142's is hard-wired here). Any failure removes the file and
	// prints git's own words: a path git cannot read (a newline in it), an older git, a refused safe.directory, a full disk.
	// Known, no arm reads it (review N1): the borrowed store moves a short sha's length once it holds over 16 384 objects (SELF has ~1 300),
	// `fsck` lists SELF's branch tips as dangling, `count-objects -v` adds an `alternate:` line.
	const altFile = join(pkgReal, ".git", "objects", "info", "alternates")
	try {
		const out = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
		if (out(SELF, "rev-parse", "--show-prefix") !== "") throw new Error("SELF is not the top of its git checkout")
		const objs = join(out(SELF, "rev-parse", "--path-format=absolute", "--git-common-dir"), "objects")
		if (!existsSync(objs)) throw new Error(`no object directory at ${JSON.stringify(objs)} (git too old for --path-format?)`)
		const head = out(SELF, "rev-parse", "HEAD")
		mkdirSync(dirname(altFile), { recursive: true })
		writeFileSync(altFile, objs + "\n")
		out(pkgReal, "cat-file", "-e", `${head}^{commit}`)
		console.log(`  history: pkgReal's git reads ${objs} (alternates, read only; SELF's HEAD ${head.slice(0, 7)} resolves there)`)
	} catch (e) {
		try { rmSync(altFile, { force: true }) } catch {}
		const why = String((e && e.stderr && String(e.stderr).trim()) || (e && e.message) || e).split("\n")[0].slice(0, 200)
		console.log(`  ⚠ history: the real-suite control's git has NO old commits (${why}) - an arm that reads one (A142) is NOT ARMED here`)
	}

	mkdirSync(join(proj, "app", "docs"), { recursive: true })
	mkdirSync(join(proj, ".comm", "inbox"), { recursive: true })
	writeFileSync(join(proj, ".comm", "config.json"), JSON.stringify({ leader: "leader", agents: { leader: ".", app: "app" } }))
	writeFileSync(join(proj, "COORDINATION.md"), "# coordination\n")
	execFileSync("node", [join(pkg, "install.mjs"), proj], { stdio: "ignore" })

	const runAt = (root, fast = true, env = null) => {
		const a = [SELFFILE, "--json", "--root", root, "--field", tmp]
		if (fast) a.push("--fast")
		const r = spawnSync(process.execPath, a, { encoding: "utf8", ...(env ? { env: { ...process.env, ...env } } : {}) })
		try { return JSON.parse(r.stdout) } catch { return { worst: -1, rows: [] } }
	}
	const run = (fast = true) => runAt(pkg, fast)
	const level = (res, label) => { const r = res.rows.find((x) => x.label === label); return r ? r.level : -1 }
	// The whole row, for an assertion about WHAT it said and not only how loud it was.
	const rowOf = (res, label) => res.rows.find((x) => x.label === label) || { level: -1, text: "" }
	const LV = { "-1": "absent", 0: "ok", 1: "unknown", 2: "warn", 3: "RED" }

	let failed = 0
	// `--only <substring>` — RUN ONE PART OF THE CONTROL WHEN THE WHOLE WILL NOT RUN.
	//
	// Added 2026-09-05 after this control was KILLED TWICE by the kernel's out-of-memory
	// watchdog, two thirds of the way through, with six Claude sessions live on the machine.
	// It takes ~11 minutes and its six close arms each run a full gate in a fixture, so it is
	// now heavy enough that a busy machine cannot finish it — and a control that cannot be run
	// is not a strict control, it is an absent one. This does NOT make a subset a pass: the
	// summary counts what was skipped, so a filtered run can never be quoted as a green control.
	// MEASURED by review #8, and the comment above was wrong about the only thing that
	// matters: --only CUTS OUTPUT, NOT WORK. A run selecting ZERO arms still took 612 s
	// (10 min 13 s) of the ~13 min suite, because most arms are inline blocks that build
	// their fixture and run full `--close` gates BEFORE reaching their assert. It does not
	// rescue a machine that cannot finish the suite; it only narrows what is printed.
	// FINDINGS.md:1690 already said so - the finding lived everywhere except at the point
	// it applies, which is the one place CLAUDE.md requires it to live.
	// 🔴 AND THE "~13 min" WENT STALE AS THE SUITE GREW (LESSONS.md §19): 37-39 min in late September, then ~1 h, then
	// 12 h 45 min on 2026-12-01 (07:06-19:50, under borne), ~40 full boots each running the real suite at ~1 000 s.
	// Since then the fixture runs a STUB suite (`stubSuite`) and only the real-suite block below runs test/attack.mjs:
	// THREE suite runs. Its length is not written here, where it would go stale again: the `gate` row prints the last
	// run's, from the record this control writes. --only still cuts output, not the stub work; it does skip the three
	// real suite runs unless one of their two arms is selected (`wanted`).
	const ONLY = opt("--only", null)
	let skipped = 0, ran = 0
	const selected = (name) => { if (!ONLY || name.includes(ONLY)) { ran++; return true } skipped++; return false }
	const wanted = (name) => armWanted(ONLY, name)
	const assert = (name, pass, detail) => {
		if (!selected(name)) return
		if (!pass) failed++
		console.log(`  ${pass ? "✓" : "✗"} ${name.padEnd(34)} ${detail}`)
	}
	const arm = (name, label, want, apply, revert, fast = true) => {
		if (!selected(name)) return
		const before = level(run(fast), label)
		apply()
		const after = level(run(fast), label)
		revert()
		const pass = before < want && after === want
		if (!pass) failed++
		console.log(`  ${pass ? "✓" : "✗"} ${name.padEnd(34)} control=${LV[before]} -> armed=${LV[after]} (want ${LV[want]})`)
	}

	const swap = (p, fn) => {
		const orig = readFileSync(p, "utf8")
		return [() => writeFileSync(p, fn(orig)), () => writeFileSync(p, orig)]
	}

	console.log("\nboot negative control - one variable per arm, boot.mjs itself untouched\n")

	const [rmFindings, addFindings] = [() => g("rm", "--cached", "-q", "FINDINGS.md"), () => g("add", "FINDINGS.md")]
	arm("archive: a gated doc left untracked", "archive", RED, rmFindings, addFindings)

	const hook = join(proj, "app", ".claude", "comm-hook.mjs")
	arm("field: an agent's hook drifts", "field:proj", RED, ...swap(hook, (s) => `${s}\n// drift\n`))

	const fieldBus = join(proj, ".comm", "bin", "comm.mjs")
	arm("field: the installed bus goes stale", "field:proj", RED, ...swap(fieldBus, (s) => `${s}\n// stale\n`))

	// The same arm on an INSTRUMENT rather than the bus. It is not decoration: until
	// 2026-09-04 this row compared `comm.mjs` alone, so a stale session registry beside
	// a current bus was invisible - and a stale registry is a context sensor answering
	// for the wrong session, which is the defect the registry was built to remove.
	const fieldReg = join(proj, ".comm", "bin", "session-registry.mjs")
	arm("field: an installed INSTRUMENT goes stale", "field:proj", RED, ...swap(fieldReg, (s) => `${s}\n// stale\n`))

	// F3 — the DRIFT list must name what drifted, and NOTHING ELSE.
	//
	// Review #6: this row took "any line indented four spaces, on either stream" from
	// `install --check` to be a drifted filename. The git-tracking warning shipped in the
	// same commit prints its file list, its "… and N more" line and its fix command at that
	// indent, so the row reported nine names for one drifted file and rendered
	// `git rm -r --cached .comm/ && echo '.comm/' >> .gitignore` as a filename.
	//
	// The arm above ("an agent's hook drifts") could not see any of it: it compares LEVELS,
	// and the level was correctly RED the whole time. What was wrong was the SENTENCE. So
	// this asserts the text, and it stages the two conditions TOGETHER - one real drift, and
	// the confusable prose present - because either alone is a fixture that cannot fail.
	//
	// The POSITIVE CONTROL is the second half: it re-runs the installer directly and requires
	// the confusable prose to actually be on stderr. Without it, a fixture that quietly
	// stopped producing the warning would leave this arm green forever while asserting
	// nothing - the void-probe shape this project keeps finding in its own tests.
	{
		const pg = (...a) => execFileSync("git", a, { cwd: proj, stdio: "ignore" })
		pg("init", "-q"); pg("config", "user.email", "f@f"); pg("config", "user.name", "f")
		pg("add", "-A", "-f"); pg("commit", "-qm", "live state committed on purpose")
		const driftedHook = join(proj, "app", ".claude", "comm-hook.mjs")
		const origHook = readFileSync(driftedHook, "utf8")
		writeFileSync(driftedHook, `${origHook}\n// drift\n`)

		const chk = spawnSync(process.execPath, [join(pkg, "install.mjs"), proj, "--check"], { encoding: "utf8" })
		const proseIsThere = /LIVE BUS STATE are committed/.test(chk.stderr || "") && / {4}\.comm\//.test(chk.stderr || "")

		const rowText = (() => { const r = run(true).rows.find((x) => x.label === "field:proj"); return r ? r.text : "" })()
		// The row joins its bits with " - ", and a FILENAME contains hyphens: the first cut of
		// this arm split on `[^-]*` and read `comm-hook.mjs` as `comm`, then reported the
		// truncation as a failure of the code it was testing. Split on the separator, never
		// on the character it is made of.
		const list = /DRIFT: (.*?)(?: - |$)/.exec(rowText)
		const named = list ? list[1].trim().split(",").map((x) => x.trim()).filter(Boolean) : []
		const onlyTheHook = named.length === 1 && /comm-hook\.mjs$/.test(named[0])
		const noProse = !/git rm/.test(rowText) && !/config\.json/.test(rowText) && !/… and/.test(rowText)

		writeFileSync(driftedHook, origHook)
		rmSync(join(proj, ".git"), { recursive: true, force: true })

		// Through `assert`, like every other check here. It hand-rolled its own ✓/✗ line, which
		// meant a second definition of what a check looks like — and when `--only` was added it
		// was the one check the filter could not see. It always did count (`failed++`), so this
		// is uniformity, not a hole.
		assert("field: DRIFT names only what drifted", onlyTheHook && noProse && proseIsThere,
			`one drifted hook + committed .comm -> DRIFT named ${JSON.stringify(named)}; ` +
			`prose leaked=${noProse ? "no" : "YES"}; installer really printed the confusable warning=${proseIsThere ? "yes (control armed)" : "NO - THIS ARM PROVED NOTHING"}`)
	}

	// TWO SESSIONS ON ONE INBOX. `comm who` has warned about this since A17; THIS row said
	// "hooks in sync - 0 pending" about the identical state, so the one condition that loses
	// mail was invisible in the report a leader reads about other people's projects.
	//
	// ONE VARIABLE: a second live session in the same agent directory. Two `sh` processes
	// named `claude` - the fixture idiom this suite already uses, with two commands in the
	// -c string so the shell cannot exec-optimise its argv[0] away and take the name with it.
	{
		const fakeC = join(proj, "claude")
		try { symlinkSync("/bin/sh", fakeC) } catch {}
		let kids = []
		arm("field: two sessions on one inbox", "field:proj", WARN,
			() => {
				for (let i = 0; i < 2; i++) kids.push(spawn(fakeC, ["-c", "sleep 30; :"], { cwd: proj, stdio: "ignore" }))
				// /proc has to have caught up before the row is computed, or this arm measures
				// the scheduler. Bounded, and it CHECKS rather than sleeping blind.
				const t0 = Date.now()
				while (Date.now() - t0 < 4000) {
					let seen = 0
					for (const k of kids) { try { if (existsSync(`/proc/${k.pid}`)) seen++ } catch {} }
					if (seen === kids.length) break
				}
			},
			() => { for (const k of kids) { try { k.kill("SIGKILL") } catch {} } kids = [] })
	}

	// 🔴 THE WATCH (bin/watch.mjs, part 2, cut): boot is read by THIS repo's leader, who can start a watch in its own session and in nobody else's. So THIS tree's `watch` row warns (a due or unreadable
	// task, a lock or a tasks file it cannot read, an invalid "watch") and a `field:` row only MENTIONS it (`◦`, its control's level, no cause beginning with `watch`). A tree whose config has no "watch" gets
	// not a word - and a boot that printed nothing at all must be red, so that leg also asks for the `session` row. Each leg is a control and ONE variable in the same world; no session test is left (a
	// `clear` says what a hand-run boot says). Every process of the group is killed in the `finally`; nothing is waited on by a fixed time (a dead record: /proc/<pid>/stat; a FIFO: a time LIMIT, a hang is red).
	if (selected("watch: boot says whether the leader's watch lives, and what it could not read")) {
		const L = {}, said = []
		const want = (k, ok, got) => { L[k] = !!ok; if (!ok) said.push(`${k}: ${got}`) }
		const kids = []
		const pcfgP = join(pkg, ".comm", "config.json"), pcfg0 = readFileSync(pcfgP, "utf8"), pbase = JSON.parse(pcfg0)
		const fcfgP = join(proj, ".comm", "config.json"), fcfg0 = readFileSync(fcfgP, "utf8"), fbase = JSON.parse(fcfg0)
		const pwd = join(pkg, ".comm", "watch"), plock = join(pwd, "leader.json"), ptasks = join(pkg, "T.tsv")
		const fwd = join(proj, ".comm", "watch"), flock = join(fwd, "leader.json"), ftasks = join(proj, "T.tsv")
		const setP = (o) => writeFileSync(pcfgP, JSON.stringify({ ...pbase, ...o }))
		const setF = (o) => writeFileSync(fcfgP, JSON.stringify({ ...fbase, ...o }))
		const W = (w) => ({ watch: w })
		const liveLock = (dir, file) => { const k = spawn("sleep", ["60"], { stdio: "ignore" }); kids.push(k); mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify({ pid: k.pid, start: startTimeOf(k.pid), boot: bootId(), at: new Date().toISOString() })); return k }
		const killWait = (k) => { k.kill("SIGKILL"); const t0 = Date.now(); for (;;) { let st = ""; try { st = readFileSync(`/proc/${k.pid}/stat`, "utf8") } catch { break } if (/^\d+ \(.*\) [ZX]/.test(st) || Date.now() - t0 > 5000) break } }
		const bootAt = (root, args = [], input = null, script = SELFFILE, env = null) => {
			const r = spawnSync(process.execPath, [script, "--json", "--fast", ...args, "--root", root, "--field", tmp], { encoding: "utf8", timeout: 40000, killSignal: "SIGKILL", ...(input ? { input } : {}), ...(env ? { env: { ...process.env, ...env } } : {}) })
			let res = { rows: [] }; try { res = JSON.parse(r.stdout) } catch {}
			return { res, hung: !!(r.error && r.error.code === "ETIMEDOUT") }
		}
		const wrow = (a) => rowOf(a.res, "watch"), has = (a, label) => a.res.rows.some((x) => x.label === label)
		const noWatchCause = (r) => !(r.causes || []).some((c) => /^watch/.test(c))
		const day = (y) => `${y}-01-01 09:00`
		// What the group may not leave in the fixture every later arm uses: the one session start of `clearSaysTheSame` is written into its OWN runtime, and the ledger it adds and the state file are taken back.
		const hdir = join(pkg, ".comm", "handoff"), spath = join(pkg, ".boot-state.json"), rtOwn = join(tmp, "runtime-watch")
		const textOf = (f) => { try { return readFileSync(f, "utf8") } catch { return null } }
		const dirOf = (d) => { try { return readdirSync(d).sort().map((f) => [f, textOf(join(d, f))]) } catch { return null } }
		const world = () => { const r = bootAt(pkg).res; return JSON.stringify({ rows: ["registry", "ledger"].map((l) => `${l} ${LV[rowOf(r, l).level]} ${rowOf(r, l).text}`), state: textOf(spath), handoff: dirOf(hdir), runtime: dirOf(join(process.env.CLAUDE_COMM_RUNTIME, "claude-comm", "sessions")) }) }
		let before = null, after = null
		const hdirBefore = dirOf(hdir), stateBefore = textOf(spath)
		try {
			before = world()
			// THIS TREE. The control: a "watch", no lock, no task -> OK, and the line to type.
			setP(W({ keepAliveS: 3300, tasks: "T.tsv" })); writeFileSync(ptasks, `${day(2099)}\tfar\tsrc\n`)
			const none = wrow(bootAt(pkg)); want("none.quiet", none.level === OK && /no watch running - when you have nothing to do: node bin\/watch\.mjs, as a background command of the leader's session/.test(none.text) && noWatchCause(none), `${LV[none.level]} "${none.text.slice(0, 220)}"`)
			// a live watch: nothing else said
			const k = liveLock(pwd, plock); const live = wrow(bootAt(pkg)); want("live", live.level === OK && new RegExp(`^watch live: pid ${k.pid}, since 20\\d\\d-\\d\\d-\\d\\dT`).test(live.text) && !/node bin\/watch\.mjs/.test(live.text), `${LV[live.level]} "${live.text.slice(0, 200)}"`)
			// the same lock file, its process gone: no watch (the control is the line above)
			killWait(k); const dead = wrow(bootAt(pkg)); want("deadLock", dead.level === OK && /no watch running/.test(dead.text) && !/watch live/.test(dead.text), `${LV[dead.level]} "${dead.text.slice(0, 200)}"`)
			rmSync(plock, { force: true })
			// a due task (control: the same row dated 2099 = none.quiet)
			writeFileSync(ptasks, `${day(2020)}\tdo the thing\tsrc\n`); const due = wrow(bootAt(pkg))
			want("taskDue.warns", due.level === WARN && /1 task row\(s\) are due/.test(due.text) && /TASK do the thing \(src\), line 1 of T\.tsv, due \d{4}d ago - do it, then take its row out; when you have nothing to do: node bin\/watch\.mjs/.test(due.text) && (due.causes || []).includes("watch-task"), `${LV[due.level]} "${due.text.slice(0, 260)}"`)
			// the same task, a live watch: silent (it says the rest itself)
			const k2 = liveLock(pwd, plock); const dueLive = wrow(bootAt(pkg)); want("taskDue.liveWatchSilent", dueLive.level === OK && /^watch live/.test(dueLive.text) && !/task/.test(dueLive.text), `${LV[dueLive.level]} "${dueLive.text.slice(0, 200)}"`)
			killWait(k2); rmSync(plock, { force: true })
			// a row of another form (a space for the tab)
			writeFileSync(ptasks, `${day(2099)}\tfar\tsrc\n2099-01-01 09:00 spaces instead of a tab\n`); const badRow = wrow(bootAt(pkg))
			want("badRow.warns", badRow.level === WARN && /TASKS FILE T\.tsv line 2: .* - correct that row; /.test(badRow.text) && (badRow.causes || []).includes("watch-task"), `${LV[badRow.level]} "${badRow.text.slice(0, 260)}"`)
			// the tasks file is not there (control: it is, with its 2099 row)
			rmSync(ptasks); const missing = wrow(bootAt(pkg)); want("tasksMissing", missing.level === WARN && /tasks file T\.tsv could not be read \(ENOENT\).*: repair or write it, or correct "tasks"/.test(missing.text) && !/node bin\/watch\.mjs/.test(missing.text) && (missing.causes || []).includes("watch-unreadable:tasks"), `${LV[missing.level]} "${missing.text.slice(0, 220)}"`)
			// the tasks path is a FIFO: answered with its code, never waited on (a hang is red)
			const tfOk = spawnSync("mkfifo", [ptasks]).status === 0; const tf = bootAt(pkg), tfr = wrow(tf)
			want("tasksFifo", tfOk && !tf.hung && tfr.level === WARN && /tasks file T\.tsv could not be read \(ENOTREG\)/.test(tfr.text), `${tfOk ? "" : "mkfifo missing; "}${tf.hung ? "HUNG; " : ""}${LV[tfr.level]} "${tfr.text.slice(0, 200)}"`)
			rmSync(ptasks, { force: true }); writeFileSync(ptasks, `${day(2099)}\tfar\tsrc\n`)
			// the lock is text that is not a record: said, with its cure
			mkdirSync(pwd, { recursive: true }); writeFileSync(plock, "{junk"); const junk = wrow(bootAt(pkg))
			want("lockJunk", junk.level === WARN && /could not be read \(EJSON\)/.test(junk.text) && /start one: node bin\/watch\.mjs, as a background command of the leader's session \(from the root of this tree\)\. It replaces this file \(if an old watch still lives, both will wake you\)/.test(junk.text) && (junk.causes || []).includes("watch-unreadable:lock") && !/no watch running/.test(junk.text), `${LV[junk.level]} "${junk.text.slice(0, 260)}"`)
			// the lock is a FIFO: answered with its code, never waited on (a hang is red)
			rmSync(plock); const fifoOk = spawnSync("mkfifo", [plock]).status === 0; const fifo = bootAt(pkg), fr = wrow(fifo)
			want("lockFifo", fifoOk && !fifo.hung && fr.level === WARN && /lock \.comm\/watch\/leader\.json could not be read \(ENOTREG\).*repair or remove that file; if \.comm\/watch itself is at fault, repair the folder/.test(fr.text), `${fifoOk ? "" : "mkfifo missing; "}${fifo.hung ? "HUNG; " : ""}${LV[fr.level]} "${fr.text.slice(0, 200)}"`)
			rmSync(plock, { force: true })
			// an invalid "watch": no line to type, the first fault cut at a word and the rest counted
			setP(W({ bogus: 1, memoryMb: -1 })); const inv = wrow(bootAt(pkg))
			want("watchInvalid", inv.level === WARN && /its "watch" cannot start: "watch" has "bogus": .* (tasks|stuckMin|leave|memoryMb|unreadMin|letters|repeatMin|keepAliveS|note|are|read|and)\.\.\. \(\+1 more\)/.test(inv.text) && !/node bin\/watch\.mjs/.test(inv.text) && (inv.causes || []).includes("watch-invalid"), `${LV[inv.level]} "${inv.text.slice(0, 260)}"`)
			// a leader the watch cannot take: said in the watch's own words, no file called undefined.json
			{ const c = { ...pbase, watch: { keepAliveS: 3300 } }; delete c.leader; writeFileSync(pcfgP, JSON.stringify(c)); const nl = wrow(bootAt(pkg))
				want("noLeader", nl.level === WARN && /cannot start: "leader": no usable agent name \(undefined\)/.test(nl.text) && !/undefined\.json/.test(nl.text) && (nl.causes || []).includes("watch-invalid"), `${LV[nl.level]} "${nl.text.slice(0, 220)}"`) }
			// a config with no "agents" (the watch refuses it at its start): said, no line to type
			{ const c = { ...pbase, watch: { keepAliveS: 3300 } }; delete c.agents; writeFileSync(pcfgP, JSON.stringify(c)); const na = wrow(bootAt(pkg))
				want("noAgents", na.level === WARN && /cannot start: the config has no "agents"/.test(na.text) && !/node bin\/watch\.mjs/.test(na.text) && (na.causes || []).includes("watch-invalid"), `${LV[na.level]} "${na.text.slice(0, 220)}"`) }
			// a "watch" with no source on cannot start (the start's own `sourcesOn`): said, no line to type (control: `keepAliveS`, the line above's world)
			setP(W({})); const ns = wrow(bootAt(pkg))
			want("noSource", ns.level === WARN && /cannot start: every source is off, so it would never end: add "tasks", "unreadMin", "stuckMin", "memoryMb" or "keepAliveS"$/.test(ns.text) && !/node bin\/watch\.mjs/.test(ns.text) && (ns.causes || []).includes("watch-invalid"), `${LV[ns.level]} "${ns.text.slice(0, 220)}"`)
			// a leader who is not on the roster: the watch started here would take another lock than the one boot reads
			writeFileSync(pcfgP, JSON.stringify({ ...pbase, leader: "boss", watch: { keepAliveS: 3300 } })); const nr = wrow(bootAt(pkg))
			want("leaderNotOnRoster", nr.level === WARN && /cannot start: "leader": 'boss' is not on the roster \(leader\)/.test(nr.text) && !/node bin\/watch\.mjs/.test(nr.text) && (nr.causes || []).includes("watch-invalid"), `${LV[nr.level]} "${nr.text.slice(0, 220)}"`)
			// a leader called something else, on the roster: ITS lock is the one read (control: the same config with no lock = `no watch running`)
			writeFileSync(pcfgP, JSON.stringify({ ...pbase, leader: "boss", agents: { boss: "." }, watch: { keepAliveS: 3300 } }))
			const bn = wrow(bootAt(pkg)); const kb = liveLock(pwd, join(pwd, "boss.json")); const bl = wrow(bootAt(pkg))
			want("leaderOther", bn.level === OK && /no watch running/.test(bn.text) && bl.level === OK && new RegExp(`^watch live: pid ${kb.pid}, since 20`).test(bl.text), `no lock: ${LV[bn.level]} "${bn.text.slice(0, 120)}"; lock: ${LV[bl.level]} "${bl.text.slice(0, 160)}"`)
			killWait(kb); rmSync(join(pwd, "boss.json"), { force: true })
			// a lock that is a link to nothing, and a `.comm/watch` that is a plain file: never "no watch" (control: no lock at all = `none.quiet`)
			setP(W({ keepAliveS: 3300 })); mkdirSync(pwd, { recursive: true }); symlinkSync(join(pkg, "no-such-lock"), plock); const dl = wrow(bootAt(pkg)); unlinkSync(plock)
			want("lockDeadLink", dl.level === WARN && /lock \.comm\/watch\/leader\.json could not be read \(ELINK\).*repair or remove that file; if \.comm\/watch itself is at fault, repair the folder/.test(dl.text) && !/no watch running/.test(dl.text) && (dl.causes || []).includes("watch-unreadable:lock"), `${LV[dl.level]} "${dl.text.slice(0, 220)}"`)
			rmSync(pwd, { recursive: true, force: true }); writeFileSync(pwd, "not a folder"); const wf = wrow(bootAt(pkg)); rmSync(pwd, { force: true })
			want("watchDirFile", wf.level === WARN && /lock \.comm\/watch\/leader\.json could not be read \(ENOTDIR\).*repair or remove that file; if \.comm\/watch itself is at fault, repair the folder/.test(wf.text) && !/no watch running/.test(wf.text) && (wf.causes || []).includes("watch-unreadable:lock"), `${LV[wf.level]} "${wf.text.slice(0, 220)}"`)
			// (its config has `tasks` and nothing else: a source like any other) the oldest due task is said first, among a bad row and a younger task, with its whole tail (the count, its source, its line and its file) behind words cut at a word
			setP(W({ tasks: "T.tsv" })); writeFileSync(ptasks, `2099-01-01 09:00 spaces instead of a tab\n${day(2021)}\tthe young task\tsrc2\n${day(2020)}\t${"lorem ipsum ".repeat(20)}end\tsrc\n`); const ord = wrow(bootAt(pkg))
			want("taskOrder", ord.level === WARN && /^⚠ no watch running, and 3 task row\(s\) are due or cannot be read - first: TASK lorem ipsum .*\.\.\. .*\(src\), line 3 of T\.tsv, due \d{4}d ago - do it/.test(ord.text) && !/young|TASKS FILE/.test(ord.text), `${LV[ord.level]} "${ord.text.slice(0, 300)}"`)
			// a config that is not JSON: whether a watch is wanted is not known, and it is this leader's to repair
			writeFileSync(pcfgP, "{bad"); const cu = wrow(bootAt(pkg))
			want("configUnreadable", cu.level === WARN && /^⚠ \.comm\/config\.json could not be read \(not JSON\).*repair that file/.test(cu.text) && (cu.causes || []).includes("watch-unreadable:config"), `${LV[cu.level]} "${cu.text.slice(0, 220)}"`)
			// a /clear at a session start says what a hand-run boot says, word for word
			setP(W({ keepAliveS: 3300, tasks: "T.tsv" })); writeFileSync(ptasks, `${day(2020)}\tdo the thing\tsrc\n`)
			const clr = wrow(bootAt(pkg, ["--hook"], JSON.stringify({ source: "clear", transcript_path: "/x/watch-arm.jsonl" }), SELFFILE, { CLAUDE_COMM_RUNTIME: rtOwn }))
			const noAge = (t) => t.replace(/due \d+[smhd] ago/, "due N ago")   // two boots, seconds apart, may fall either side of the hour a task's number of days changes
			want("clearSaysTheSame", clr.level === WARN && (clr.causes || []).includes("watch-task") && /due \d+[smhd] ago/.test(clr.text) && noAge(clr.text) === noAge(due.text), `${LV[clr.level]} "${clr.text.slice(0, 200)}"`)
			// no "watch" in the config: no row - and the boot DID print (the `session` row is there)
			writeFileSync(pcfgP, pcfg0); const nk = bootAt(pkg); want("noKey.noRow", !has(nk, "watch") && has(nk, "session"), `watch row ${has(nk, "watch") ? "there" : "absent"}, session row ${has(nk, "session") ? "there" : "ABSENT (boot printed nothing)"}`)
			// a bin/watch.mjs that throws, in the fixture's own copy only: boot keeps its rows, and the row says so
			{ const own = join(pkg, "bin", "watch.mjs"), t0 = readFileSync(own, "utf8")
				try { setP(W({ keepAliveS: 3300 })); writeFileSync(own, 'throw new Error("watch arm: a watch.mjs that throws")\n')
					const f = bootAt(pkg, [], null, join(pkg, "bin", "boot.mjs")), fw = wrow(f)
					want("importFails", f.res.rows.length > 5 && has(f, "session") && fw.level === WARN && /bin\/watch\.mjs could not be loaded/.test(fw.text) && /NOT known: repair bin\/watch\.mjs, or a file it imports$/.test(fw.text) && !/^watch:/.test(fw.text), `${f.res.rows.length} rows, ${LV[fw.level]} "${fw.text.slice(0, 200)}"`)
					// and a watchLook that throws (no config does it): said with what to repair
					writeFileSync(own, 'export function watchLook() { throw new Error("watch arm: a watchLook that throws") }\n')
					const g = bootAt(pkg, [], null, join(pkg, "bin", "boot.mjs")), gw = wrow(g)
					want("lookFails", g.res.rows.length > 5 && has(g, "session") && gw.level === WARN && /it could not be looked at \(watch arm: a watchLook that throws\) - whether a watch runs is NOT known: repair \.comm\/config\.json or bin\/watch\.mjs$/.test(gw.text) && (gw.causes || []).includes("watch-unreadable:look"), `${g.res.rows.length} rows, ${LV[gw.level]} "${gw.text.slice(0, 220)}"`)
				} finally { writeFileSync(own, t0) } }

			// A FIELD: a mention, never a level, never a cause. The control: its own level without the key.
			const ctl = rowOf(run(true), "field:proj")
			const same = (r) => ctl.level === OK && r.level === OK && noWatchCause(r)   // the control is asked to be OK: a boot that printed nothing, or a row already at WARN, proves nothing
			setF(W({ keepAliveS: 3300, tasks: "T.tsv" }))
			const fm = rowOf(run(true), "field:proj"); want("field.none.mention", same(fm) && /◦ no watch running/.test(fm.text) && !/tasks|task row/.test(fm.text), `${LV[fm.level]} (control ${LV[ctl.level]}) "${fm.text.slice(0, 200)}"`)
			writeFileSync(ftasks, `${day(2020)}\tdo the thing\tsrc\n`)
			const ft = rowOf(run(true), "field:proj"); want("field.taskDue.notAWord", same(ft) && /◦ no watch running/.test(ft.text) && !/do the thing|task|due/.test(ft.text), `${LV[ft.level]} (control ${LV[ctl.level]}) "${ft.text.slice(0, 200)}"`)
			const fk = liveLock(fwd, flock); const fl = rowOf(run(true), "field:proj"); want("field.live", same(fl) && new RegExp(`◦ watch live: pid ${fk.pid}, since 20`).test(fl.text), `${LV[fl.level]} "${fl.text.slice(0, 200)}"`)
			killWait(fk); writeFileSync(flock, "{junk"); const fj = rowOf(run(true), "field:proj"); want("field.lockUnreadable.named", same(fj) && /◦ the watch's lock could not be read \(EJSON\)/.test(fj.text), `${LV[fj.level]} "${fj.text.slice(0, 200)}"`)
			rmSync(flock, { force: true })
			setF(W({ bogus: 1 })); const fi = rowOf(run(true), "field:proj"); want("field.invalid.noLevel", same(fi) && /◦ its "watch" cannot start/.test(fi.text), `${LV[fi.level]} "${fi.text.slice(0, 200)}"`)
			writeFileSync(fcfgP, "{bad"); const fb = rowOf(run(true), "field:proj"); want("field.configUnreadable", /◦ watch: \.comm\/config\.json could not be read \(not JSON\) - whether a watch is wanted here is NOT known/.test(fb.text) && noWatchCause(fb), `${LV[fb.level]} "${fb.text.slice(0, 260)}"`)   // its level is the field's own (the bus row refuses that config too): only the words of the mention are asked
			setF({}); const fn = rowOf(run(true), "field:proj"); want("field.noKey.notAWord", same(fn) && !/watch/i.test(fn.text), `${LV[fn.level]} "${fn.text.slice(0, 200)}"`)
		} finally {
			for (const k of kids) { try { k.kill("SIGKILL") } catch {} }
			writeFileSync(pcfgP, pcfg0); writeFileSync(fcfgP, fcfg0)
			for (const f of [ptasks, ftasks, plock, flock]) rmSync(f, { force: true })
			rmSync(pwd, { recursive: true, force: true }); rmSync(fwd, { recursive: true, force: true })
			// what the one session start left: its runtime, the ledger it wrote, the state file (absent stays absent)
			rmSync(rtOwn, { recursive: true, force: true }); rmSync(hdir, { recursive: true, force: true })
			if (hdirBefore) { mkdirSync(hdir, { recursive: true }); for (const [f, t] of hdirBefore) writeFileSync(join(hdir, f), t) }
			if (stateBefore === null) rmSync(spath, { force: true }); else writeFileSync(spath, stateBefore)
		}
		after = world(); if (!sessionPid()) said.push("leavesNothing: its registry half is NOT ARMED (no claude session above this run)"); want("leavesNothing", before !== null && after === before, `the group left the fixture changed: before ${before} / after ${after}`)
		const LEGS = ["none.quiet", "live", "deadLock", "taskDue.warns", "taskDue.liveWatchSilent", "badRow.warns", "tasksMissing", "tasksFifo", "lockJunk", "lockFifo", "watchInvalid", "noLeader", "noAgents", "configUnreadable", "clearSaysTheSame", "noKey.noRow", "importFails",
			"noSource", "leaderNotOnRoster", "leaderOther", "lockDeadLink", "watchDirFile", "taskOrder", "lookFails", "leavesNothing", "field.configUnreadable",
			"field.none.mention", "field.taskDue.notAWord", "field.live", "field.lockUnreadable.named", "field.invalid.noLevel", "field.noKey.notAWord"]
		ran--; assert("watch: boot says whether the leader's watch lives, and what it could not read", LEGS.every((k) => L[k] === true), `${LEGS.map((k) => `${k}=${L[k]}`).join(" ")}${said.length ? `; ${said.join("; ")}` : ""}`)
	}

	// 🔴 AMENDED 2026-09-18 and CORRECTED by review #11 R4 (`FINDINGS.md#peer-state`). Mail for a
	// PEER's stopped agent is shown, not gated, ONLY when its sender was told at send that the
	// recipient was not running (`to_state`). Mail sent to a live recipient that then went
	// away - an idle agent never reaches its turn end - strands with the sender told the
	// OPPOSITE, and that is the bus's failure: it still gates. ONE VARIABLE: the stamp.
	const msg = join(proj, ".comm", "inbox", "app", "0001-x.json")
	{
		writeFileSync(msg, JSON.stringify({ id: "0001-x", to: "app", to_state: "not-running" }))
		const told = rowOf(run(true), "field:proj")
		writeFileSync(msg, JSON.stringify({ id: "0001-x", to: "app", to_state: "running" }))
		const untold = rowOf(run(true), "field:proj")
		rmSync(msg, { force: true })
		assert("field: stranded mail gates unless its sender was told the recipient was down",
			told.level === OK && /app \(1\) has mail and is not running - its sender was told/.test(told.text) &&
			untold.level === WARN && /nobody was told/.test(untold.text),
			`stamped not-running -> ${LV[told.level]} (want ok, shown); stamped running (the sender was told "delivered when its turn ends") -> ${LV[untold.level]} (want warn)`)
	}

	// THE OTHER DIRECTION, and it is the amendment's whole point. This row used to redden on
	// ANY pending mail, and `field:work` was acknowledged THREE times in one day with the
	// same sentence - their leader wrote to their `db`, `db` is running, it drains at its
	// next turn. CLAUDE.md: a guard defensible every time it is bypassed is already failing,
	// and the rate is the signal. So mail IN FLIGHT to a live agent must leave the row green,
	// and only the arm above may redden it.
	//
	// ONE VARIABLE against that arm: the same message, the same inbox, and a live session in
	// the recipient's directory. Without this half the amendment could be reverted and every
	// gate would stay green.
	{
		const fakeD = join(proj, "claude")
		try { symlinkSync("/bin/sh", fakeD) } catch {}
		let kid = null
		const settle = () => { const t0 = Date.now(); while (Date.now() - t0 < 4000) { try { if (kid && existsSync(`/proc/${kid.pid}`)) break } catch {} } }
		writeFileSync(msg, JSON.stringify({ id: "0001-x", to: "app" }))
		kid = spawn(fakeD, ["-c", "sleep 30; :"], { cwd: join(proj, "app"), stdio: "ignore" })
		settle()
		const withLive = level(run(true), "field:proj")
		try { kid.kill("SIGKILL") } catch {}
		// The recipient is gone again: the SAME pending message (unstamped, so nobody was told it
		// would wait) must now redden, which proves the green above came from the session and
		// not from the row going quiet.
		const t0 = Date.now(); while (Date.now() - t0 < 2000) { if (!existsSync(`/proc/${kid.pid}`)) break }
		const withoutLive = level(run(true), "field:proj")
		rmSync(msg, { force: true })
		assert("field: mail in flight to a RUNNING agent does not redden the row",
			withLive === OK && withoutLive === WARN,
			`same message, recipient live -> ${LV[withLive]} (must stay ok); recipient gone -> ${LV[withoutLive]} (must warn)`)
	}

	const scratch = join(pkg, "uncommitted.txt")
	arm("tree: work left uncommitted", "tree", WARN,
		() => writeFileSync(scratch, "x\n"), () => rmSync(scratch, { force: true }))

	arm("tree: a commit never pushed", "tree", WARN,
		() => { writeFileSync(scratch, "x\n"); g("add", "-A"); g("commit", "-qm", "unpushed") },
		() => { g("reset", "-q", "--hard", baseSha); rmSync(scratch, { force: true }) })

	// THE BRIEF ROW (10-24): one variable, a brief at the root with no reply beside it. BRIEF-*/REPLY-* are gitignored,
	// so the copy starts with none; the positive control is the same brief WITH its reply, which must read answered.
	const brief = join(pkg, "BRIEF-from-armed-peer.md"), briefReply = join(pkg, "REPLY-to-armed-peer.md")
	arm("briefs: a brief left at the root has no reply", "briefs", WARN, () => writeFileSync(brief, "# x\n"), () => rmSync(brief, { force: true }))
	if (selected("briefs: the same brief WITH its reply")) {
		writeFileSync(brief, "# x\n"); writeFileSync(briefReply, "# y\n")
		const lv = level(run(true), "briefs")
		rmSync(brief, { force: true }); rmSync(briefReply, { force: true })
		ran--; assert("briefs: the same brief WITH its reply", lv === OK, `level=${LV[lv]} (want ok)`)
	}
	// The two branches named unarmed on 10-25. ONE VARIABLE each, against the answered brief just above as control.
	// A reply OLDER than its brief: the brief was rewritten after its answer (review #19 §8), so it is open again.
	if (selected("briefs: a brief rewritten after its reply")) {
		writeFileSync(brief, "# x\n"); writeFileSync(briefReply, "# y\n")
		const t = Date.now() / 1000 - 3600
		utimesSync(briefReply, t, t)
		const r = rowOf(run(true), "briefs")
		rmSync(brief, { force: true }); rmSync(briefReply, { force: true })
		ran--; assert("briefs: a brief rewritten after its reply", r.level === WARN && /UNANSWERED - BRIEF-from-armed-peer\.md/.test(r.text),
			`the reply an hour older than its brief -> ${LV[r.level]} (want warn: open again)`)
	}
	// A root that cannot be LISTED - read bit off, traversal kept, so every file is still opened by name and the rest
	// of the boot runs. A brief there cannot be seen, and the row must say so, never read it as "no brief" (form E).
	if (selected("briefs: a root that cannot be listed")) {
		writeFileSync(brief, "# x\n"); writeFileSync(briefReply, "# y\n")
		let r = { level: -1, text: "" }
		chmodSync(pkg, 0o311)
		try { r = rowOf(run(true), "briefs") } finally { chmodSync(pkg, 0o755) }
		rmSync(brief, { force: true }); rmSync(briefReply, { force: true })
		ran--; assert("briefs: a root that cannot be listed", r.level === WARN && /could not be listed \(EACCES\)/.test(r.text),
			`the root's read bit off -> ${LV[r.level]} ${r.text ? `"${r.text.slice(0, 70)}"` : "(no row: the boot did not run)"} (want warn, says it cannot see)`)
	}

	// THE STAMPS ROW (LESSONS §24, form D; `scanStamps`). ONE VARIABLE per block, the file's mtime pinned with utimesSync, and in each
	// block the POSITIVE CONTROL beside it: the control reads the SAME file name through the same row, so a row that simply always
	// warned (or never looked) cannot satisfy it. Every armed read must also NAME its file with the stamp's date and the minute the
	// file was written in - a row that reddens for another reason (the real STATUS.md among them) does not pass for its own title.
	// Fixed local dates after STAMPS_SINCE, never "now": the arms do not depend on the hour they run. Fix round 1 (REVIEW-stamps-1,
	// S5): a mutant of each rule below was run against these arms in a scratch harness (see BUILD-fix1-stamps.md); an arm per fix.
	{
		const ex = join(pkg, "exchange"), statusP = join(pkg, "STATUS.md")
		const BASE = new Date(2026, 11, 20, 12, 34, 56), PAST = new Date(2026, 11, 8, 12, 0, 0), SMALL = new Date(2026, 11, 21, 0, 10, 0)
		const put = (rel, text, mt) => { const f = join(ex, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text); utimesSync(f, mt, mt); return f }
		const wipe = () => { try { chmodSync(join(ex, "sub"), 0o755) } catch {}; try { chmodSync(ex, 0o755) } catch {}; rmSync(ex, { recursive: true, force: true }) }
		const probe = () => rowOf(run(true), "stamps")
		// said = "2026-12-20 12h35", wrote = "2026-12-20 12:34:56": both dates, the way A146's refusal prints them
		const says = (r, file, said, wrote) => r.level === WARN && r.text.includes(`${file} says ${said}, the file was written ${wrote} (its `) && /type a stamp from \$\(date '\+/.test(r.text)
		const show = (r) => `${LV[r.level]} "${r.text.slice(0, 100)}"`
		const read = (r, n) => r.level === OK && r.text.includes(`read ${n} file(s)`)
		const statusWith = (stamp, mt, extra = "") => { writeFileSync(statusP, `# status\n\n## ▶ NEXT\n\n**▶ 2026-12-20 ${stamp} (relay).** do this first\n${extra}`); utimesSync(statusP, mt, mt) }
		const statusOrig = readFileSync(statusP, "utf8"), statusSt = statSync(statusP)
		const statusBack = () => { try { chmodSync(statusP, 0o644) } catch {}; writeFileSync(statusP, statusOrig); utimesSync(statusP, statusSt.atime, statusSt.mtime) }
		wipe()

		if (selected("stamps: a heading stamped a minute ahead")) {
			put("x/DISPOSITION-x.md", "# Disposition (the leader, 2026-12-20 12h34)\n", BASE)
			const ctl = probe()
			put("x/DISPOSITION-x.md", "# Disposition (the leader, 2026-12-20 12h35)\n", BASE)
			const late = probe(); wipe()
			ran--; assert("stamps: a heading stamped a minute ahead", read(ctl, 2) && says(late, "exchange/x/DISPOSITION-x.md:1", "2026-12-20 12h35", "2026-12-20 12:34:56") &&
				/correct this one to 2026-12-20 12h34 and say it was corrected, quoting the old stamp in backquotes/.test(late.text) && /type a stamp from \$\(date '\+%F %Hh%M'\)/.test(late.text),
				`the file written 12:34:56: stamp 12h34 (control, read 2 files) -> ${show(ctl)}; the same file, 12h35 -> ${show(late)}`)
		}
		if (selected("stamps: a decade starting after the mtime")) {
			put("x/BRIEF-d.md", "# Brief (the leader, 2026-12-20 12h3x)\n", BASE)
			const ctl = probe()
			put("x/BRIEF-d.md", "# Brief (the leader, 2026-12-20 12h4x)\n", BASE)
			const late = probe(); wipe()
			ran--; assert("stamps: a decade starting after the mtime", read(ctl, 2) && says(late, "exchange/x/BRIEF-d.md:1", "2026-12-20 12h4x", "2026-12-20 12:34:56"),
				`12h3x holds 12:34:56 (control) -> ${show(ctl)}; 12h4x starts at 12:40 -> ${show(late)}`)
		}
		if (selected("stamps: STATUS.md's NEXT lead stamped ahead")) {
			const real = probe()  // the fixture's own STATUS.md, copied just now: it must read clean first
			let ctl, late
			try { statusWith("12h34", BASE); ctl = probe(); statusWith("12h35", BASE); late = probe() } finally { statusBack() }
			ran--; assert("stamps: STATUS.md's NEXT lead stamped ahead", real.level === OK && ctl.level === OK && says(late, "STATUS.md:5", "2026-12-20 12h35", "2026-12-20 12:34:56"),
				`the fixture's real STATUS.md -> ${show(real)}; NEXT stamped 12h34 (control) -> ${show(ctl)}; 12h35 -> ${show(late)}`)
		}
		// "STATUS.md always": it gates at a mtime BEFORE STAMPS_SINCE, where an exchange file with the same stamp only counts.
		if (selected("stamps: STATUS.md gates before STAMPS_SINCE")) {
			const real = probe()
			put("x/RESULT.md", "# r (the leader, 2026-12-08 12h35)\n", PAST)
			const exch = probe(); wipe()
			let late
			try { statusWith("12h35", PAST); late = probe() } finally { statusBack() }
			ran--; assert("stamps: STATUS.md gates before STAMPS_SINCE", real.level === OK && exch.level === OK && /\(1 older than 12-09 not gating\)/.test(exch.text) && late.level === WARN && late.text.includes("STATUS.md:5 says 2026-12-20 12h35"),
				`an exchange file late at mtime 12-08 12:00 -> ${show(exch)} (counted); STATUS.md late at the same mtime -> ${show(late)} (want warn)`)
		}
		// S3: a checkout or a clone re-dates STATUS.md; its last commit time bounds the write when the working copy IS that commit.
		if (selected("stamps: STATUS.md's last commit bounds its write time")) {
			const cdate = "2026-12-20 12:34:56", later = new Date(2026, 11, 20, 12, 50, 0)
			let clean, dirty
			try {
				writeFileSync(statusP, `# status\n\n## ▶ NEXT\n\n**▶ 2026-12-20 12h35 (relay).** do this first\n`)
				g("add", "STATUS.md")
				execFileSync("git", ["commit", "-qm", "stamps arm", "--", "STATUS.md"], { cwd: pkg, stdio: "ignore", env: { ...process.env, GIT_COMMITTER_DATE: cdate, GIT_AUTHOR_DATE: cdate } })
				utimesSync(statusP, later, later)   // a later write (a checkout, a clone): the file looks honest by its mtime alone
				clean = probe()
				writeFileSync(statusP, `# status\n\n## ▶ NEXT\n\n**▶ 2026-12-20 12h35 (relay).** do this first\nan honest edit later\n`); utimesSync(statusP, later, later)
				dirty = probe()
			} finally { g("reset", "-q", "--hard", baseSha); utimesSync(statusP, statusSt.atime, statusSt.mtime) }
			ran--; assert("stamps: STATUS.md's last commit bounds its write time", says(clean, "STATUS.md:5", "2026-12-20 12h35", "2026-12-20 12:34:56") && clean.text.includes("its last commit's time") && dirty.level === OK,
				`committed 12:34:56, stamp 12h35, mtime 12:50 (the copy IS HEAD) -> ${show(clean)}; the same with one honest edit after the commit (control) -> ${show(dirty)} (want ok: the mtime counts)`)
		}
		if (selected("stamps: an MM-DD date is read")) {
			put("x/BRIEF-m.md", "# Brief (the leader, 12-20 09h00)\n", BASE)
			const ctl = probe()
			put("x/BRIEF-m.md", "# Brief (the leader, 12-21 09h00)\n", BASE)
			const late = probe(); wipe()
			ran--; assert("stamps: an MM-DD date is read", read(ctl, 2) && says(late, "exchange/x/BRIEF-m.md:1", "2026-12-21 09h00", "2026-12-20 12:34:56") && /\$\(date '\+%m-%d %Hh%M'\).*correct this one to 12-20 12h34/.test(late.text),
				`12-20 09h00 at 12-20 12:34 (control) -> ${show(ctl)}; 12-21 09h00 (a day ahead only an MM-DD can say) -> ${show(late)}`)
		}
		if (selected("stamps: a DD/MM/YYYY date is read")) {
			put("x/BRIEF-k.md", "# Brief (the leader, le 19/12/2026 à 09h00)\n", BASE)
			const ctl = probe()
			put("x/BRIEF-k.md", "# Brief (the leader, le 21/12/2026 à 09h00)\n", BASE)
			const late = probe(); wipe()
			ran--; assert("stamps: a DD/MM/YYYY date is read", read(ctl, 2) && says(late, "exchange/x/BRIEF-k.md:1", "2026-12-21 09h00", "2026-12-20 12:34:56") && /correct this one to 20\/12\/2026 12h34/.test(late.text),
				`le 19/12/2026 (control) -> ${show(ctl)}; le 21/12/2026 -> ${show(late)}`)
		}
		if (selected("stamps: a frozen copy is not read")) {
			put("x/DISPOSITION-late.md", "# d 2026-12-20 12h35\n", BASE)
			const ctl = probe(); wipe()
			put("frozen1/x/DISPOSITION-late.md", "# d 2026-12-20 12h35\n", BASE)
			const frozen = probe(); wipe()
			ran--; assert("stamps: a frozen copy is not read", says(ctl, "exchange/x/DISPOSITION-late.md:1", "2026-12-20 12h35", "2026-12-20 12:34:56") && frozen.level === OK && /read 1 file\(s\)/.test(frozen.text),
				`the late file in x/ (control) -> ${show(ctl)}; the same file under frozen1/ -> ${show(frozen)} (want ok, read 1 file: STATUS.md)`)
		}
		if (selected("stamps: a late hour on a body line is not read")) {
			put("x/BRIEF-b.md", "# b\n\nwe meet 2026-12-20 12h35 tonight\n", BASE)
			const body = probe()
			put("x/BRIEF-b.md", "# b\n\n## we meet 2026-12-20 12h35 tonight\n", BASE)
			const head = probe(); wipe()
			ran--; assert("stamps: a late hour on a body line is not read", read(body, 2) && says(head, "exchange/x/BRIEF-b.md:3", "2026-12-20 12h35", "2026-12-20 12:34:56"),
				`the hour on a body line -> ${show(body)} (want ok, read 2 files); the same line as a heading (control) -> ${show(head)}`)
		}
		// S1: the leader's italic byline is read; the list/emoji-led bold lines (planned hours) are not.
		if (selected("stamps: an italic byline is read, a list line is not")) {
			put("x/DISPOSITION-i.md", "# d\n\n*Leader, 2026-12-20 12h34. Read: the summary.*\n", BASE)
			const ctl = probe()
			put("x/DISPOSITION-i.md", "# d\n\n*Leader, 2026-12-20 12h35. Read: the summary.*\n", BASE)
			const late = probe()
			put("x/DISPOSITION-i.md", "# d\n\n- **until** 2026-12-20 12h35\n1. **until** 2026-12-20 12h35\n🔴 **until** 2026-12-20 12h35\n", BASE)
			const lists = probe(); wipe()
			ran--; assert("stamps: an italic byline is read, a list line is not", read(ctl, 2) && says(late, "exchange/x/DISPOSITION-i.md:3", "2026-12-20 12h35", "2026-12-20 12:34:56") && read(lists, 2),
				`the byline 12h34 (control) -> ${show(ctl)}; 12h35 -> ${show(late)}; the same hour on "- **", "1. **", "🔴 **" lines -> ${show(lists)} (want ok: planned hours)`)
		}
		// S2: a date comes only from BEFORE the stamp; a quoted stamp is not read.
		if (selected("stamps: a date after the stamp is not used")) {
			put("x/BRIEF-a.md", "# Brief the leader 12h30 (my share on 2026-12-21)\n", BASE)
			const after = probe()
			put("x/BRIEF-a.md", "# Brief (my share on 2026-12-21) the leader 12h30\n", BASE)
			const before = probe(); wipe()
			ran--; assert("stamps: a date after the stamp is not used", read(after, 2) && says(before, "exchange/x/BRIEF-a.md:1", "2026-12-21 12h30", "2026-12-20 12:34:56"),
				`the other clause's date AFTER the stamp -> ${show(after)} (want ok: the written day); the same date BEFORE it (control) -> ${show(before)}`)
		}
		if (selected("stamps: a quoted stamp is not read")) {
			put("x/DISPOSITION-q.md", "# d (the leader, 2026-12-20 12h34; stamp corrected from `12h4x` and \"12h5x\")\n", BASE)
			const quoted = probe()
			put("x/DISPOSITION-q.md", "# d (the leader, 2026-12-20 12h34; stamp corrected from 12h4x and 12h5x)\n", BASE)
			const bare = probe(); wipe()
			ran--; assert("stamps: a quoted stamp is not read", read(quoted, 2) && says(bare, "exchange/x/DISPOSITION-q.md:1", "2026-12-20 12h4x", "2026-12-20 12:34:56") && /\(\+1 more: exchange\/x\/DISPOSITION-q\.md\)/.test(bare.text),
				`old stamps in backquotes / double quotes -> ${show(quoted)} (want ok); the same words unquoted (control) -> ${show(bare)}`)
		}
		// S3: an undated section stamp takes its date from the nearest dated read line above it, not from a later write.
		if (selected("stamps: an undated stamp is dated from above")) {
			const NEXT_MORNING = new Date(2026, 11, 21, 9, 30, 20)
			put("x/DISPOSITION-r.md", "# Disposition of x (the leader, 2026-12-20)\n\n## Fix 1, 16h06\n\n## Addendum 09h30 (the leader, 2026-12-21)\n", NEXT_MORNING)
			const above = probe()
			put("x/DISPOSITION-r.md", "# Disposition of x (the leader, 2026-12-22)\n\n## Fix 1, 16h06\n\n## Addendum 09h30 (the leader, 2026-12-21)\n", NEXT_MORNING)
			const future = probe(); wipe()
			ran--; assert("stamps: an undated stamp is dated from above", read(above, 2) && says(future, "exchange/x/DISPOSITION-r.md:3", "2026-12-22 16h06", "2026-12-21 09:30:20"),
				`16h06 under a title dated 12-20, the file touched 12-21 09:30 -> ${show(above)} (want ok); the same title dated 12-22 (control: the date is the title's) -> ${show(future)}`)
		}
		if (selected("stamps: an undated 23h5x at 00:10 is the day before")) {
			put("x/DISPOSITION-m.md", "# d (the leader, 23h5x)\n", SMALL)
			const undated = probe()
			put("x/DISPOSITION-m.md", "# d (the leader, 2026-12-21 23h5x)\n", SMALL)
			const dated = probe(); wipe()
			ran--; assert("stamps: an undated 23h5x at 00:10 is the day before", read(undated, 2) && says(dated, "exchange/x/DISPOSITION-m.md:1", "2026-12-21 23h5x", "2026-12-21 00:10:00"),
				`written 00:10:00, no date -> ${show(undated)} (want ok); the same heading dated the same day (control) -> ${show(dated)}`)
		}
		if (selected("stamps: an MM-DD across the year end")) {
			const NYE = new Date(2026, 11, 31, 23, 58, 30), NY = new Date(2027, 0, 1, 0, 5, 0)
			put("x/BRIEF-y.md", "# Brief (the leader, 01-01 00h0x)\n", NYE)
			const late = probe()
			put("x/BRIEF-y.md", "# Brief (the leader, 01-01 00h0x)\n", NY)
			const honest = probe(); wipe()
			ran--; assert("stamps: an MM-DD across the year end", says(late, "exchange/x/BRIEF-y.md:1", "2027-01-01 00h0x", "2026-12-31 23:58:30") && read(honest, 2),
				`01-01 00h0x typed 12-31 23:58:30 -> ${show(late)}; the same file written 01-01 00:05 (control) -> ${show(honest)}`)
		}
		// S4: A146's form - both dates; and the correction, applied literally, reads clean (it stayed red across midnight).
		if (selected("stamps: the correction the text asks for reads clean")) {
			const before = new Date(2026, 11, 20, 23, 49, 57), after = new Date(2026, 11, 20, 23, 52, 0)
			put("x/DISPOSITION-p.md", "# Disposition (the leader, 2026-12-21 00h0x)\n", before)
			const late = probe()
			put("x/DISPOSITION-p.md", "# Disposition (the leader, 2026-12-20 23h49; stamp corrected from `2026-12-21 00h0x`)\n", after)
			const fixed = probe()
			put("x/DISPOSITION-p.md", "# Disposition (the leader, 2026-12-20 23h49; stamp corrected from 2026-12-21 00h0x)\n", after)
			const unquoted = probe(); wipe()
			ran--; assert("stamps: the correction the text asks for reads clean", says(late, "exchange/x/DISPOSITION-p.md:1", "2026-12-21 00h0x", "2026-12-20 23:49:57") && /correct this one to 2026-12-20 23h49/.test(late.text) && read(fixed, 2) && unquoted.level === WARN,
				`written 23:49:57 across midnight -> ${show(late)}; its instruction followed, old stamp in backquotes, saved 23:52 -> ${show(fixed)} (want ok); the old stamp left bare (control) -> ${show(unquoted)} (want warn)`)
		}
		if (selected("stamps: a file before STAMPS_SINCE is counted, not gating")) {
			put("x/RESULT.md", "# r 12h30\n", PAST)
			const old = probe()
			put("x/RESULT.md", "# r 12h30\n", new Date(2026, 11, 20, 12, 0, 0))
			const fresh = probe(); wipe()
			ran--; assert("stamps: a file before STAMPS_SINCE is counted, not gating", old.level === OK && /\(1 older than 12-09 not gating\)/.test(old.text) && says(fresh, "exchange/x/RESULT.md:1", "2026-12-20 12h30", "2026-12-20 12:00:00"),
				`mtime 12-08 12:00, stamp 12h30 -> ${show(old)} (want ok, counted); the same file with mtime 12-20 12:00 (control) -> ${show(fresh)}`)
		}
		// The sweep's four false reads stay unread: ranges and versions are not dates. The control moves ONLY the stamp's minute.
		if (selected("stamps: ranges, times and versions are not dates")) {
			const T1 = new Date(2026, 11, 20, 21, 7, 30), T2 = new Date(2026, 11, 20, 21, 27, 10)
			put("x/DISPOSITION-w.md", "## Witness run 1 -> RED, 20:53-21:00 (398 s), lines 15-24, Claude Code 2.1.334, written 21h07\n", T1)
			const a = probe()
			put("x/DISPOSITION-w.md", "## Witness run 1 -> RED, 20:53-21:00 (398 s), lines 15-24, Claude Code 2.1.334, written 21h08\n", T1)
			const aLate = probe()
			put("x/DISPOSITION-w.md", "## R2 answered by measurement (the leader, 21h17-21h20, Claude Code 2.1.334)\n", T2)
			const b = probe()
			put("x/DISPOSITION-w.md", "## R2 answered by measurement (the leader, 21h30-21h35, Claude Code 2.1.334)\n", T2)
			const bLate = probe(); wipe()
			ran--; assert("stamps: ranges, times and versions are not dates", read(a, 2) && aLate.level === WARN && aLate.text.includes("says 2026-12-20 21h08") && read(b, 2) && bLate.level === WARN && bLate.text.includes("says 2026-12-20 21h30"),
				`"20:53-21:00 ... lines 15-24 ... 2.1.334 ... written 21h07" -> ${show(a)}; 21h08 (control) -> ${show(aLate)}; "21h17-21h20" -> ${show(b)}; 21h30-21h35 (control) -> ${show(bLate)}`)
		}
		if (selected("stamps: a range's second stamp is read")) {
			put("x/BRIEF-r.md", "# x (2026-12-20 12h30-12h34)\n", BASE)
			const ctl = probe()
			put("x/BRIEF-r.md", "# x (2026-12-20 12h30-12h35)\n", BASE)
			const late = probe(); wipe()
			ran--; assert("stamps: a range's second stamp is read", read(ctl, 2) && says(late, "exchange/x/BRIEF-r.md:1", "2026-12-20 12h35", "2026-12-20 12:34:56"),
				`12h30-12h34 (control) -> ${show(ctl)}; 12h30-12h35 -> ${show(late)}`)
		}
		// FORM E: a scan that could not read is not an empty one. The control is the same tree with its read bit back.
		if (selected("stamps: a directory that cannot be read")) {
			put("sub/DISPOSITION-ok.md", "# ok\n", BASE)
			const ctl = probe()
			let blocked, noEx, noRead
			try {
				chmodSync(join(ex, "sub"), 0o000); blocked = probe(); chmodSync(join(ex, "sub"), 0o755)
				chmodSync(ex, 0o000); noRead = probe(); chmodSync(ex, 0o755)
				wipe(); noEx = probe()
			} finally { wipe() }
			ran--; assert("stamps: a directory that cannot be read", ctl.level === OK && blocked.level === WARN && /could not be read \(exchange\/sub: EACCES\).*CANNOT BE SEEN/.test(blocked.text) &&
				noRead.level === WARN && /could not be read \(exchange: EACCES\)/.test(noRead.text) && noEx.level === OK && /no exchange\/ here/.test(noEx.text),
				`readable (control) -> ${show(ctl)}; exchange/sub unreadable -> ${show(blocked)}; exchange/ unreadable -> ${show(noRead)}; no exchange/ at all -> ${show(noEx)} (said, ok)`)
		}
		if (selected("stamps: a file that cannot be read")) {
			const f = put("z/DISPOSITION-u.md", "# u 2026-12-20 12h34\n", BASE)
			const ctl = probe()
			let blocked, noStatus
			try {
				chmodSync(f, 0o000); blocked = probe(); chmodSync(f, 0o644)
				wipe()
				rmSync(statusP, { force: true }); noStatus = probe()
			} finally { wipe(); statusBack() }
			ran--; assert("stamps: a file that cannot be read", read(ctl, 2) && blocked.level === WARN && /could not be read \(exchange\/z\/DISPOSITION-u\.md: EACCES\).*CANNOT BE SEEN/.test(blocked.text) &&
				noStatus.level === OK && /no STATUS\.md - /.test(noStatus.text),
				`readable (control) -> ${show(ctl)}; the file unreadable -> ${show(blocked)}; no STATUS.md -> ${show(noStatus)} (said, ok)`)
		}
		if (selected("stamps: a tree deeper than the cap")) {
			put("a/b/DISPOSITION-shallow.md", "# s 2026-12-20 12h34\n", BASE)
			const ctl = probe(); wipe()
			put(`${"d/".repeat(14)}DISPOSITION-deep.md`, "# s 2026-12-20 12h34\n", BASE)
			const deep = probe(); wipe()
			ran--; assert("stamps: a tree deeper than the cap", read(ctl, 2) && deep.level === WARN && /could not be read \(.*: deeper than 12 levels\)/.test(deep.text),
				`a file 2 levels down (control) -> ${show(ctl)}; 14 levels down -> ${show(deep)} (want warn, said)`)
		}
		// N4: a FIFO named like a brief blocked the scan (readFileSync waits for a writer). The run has its own timeout: a hang reads as no row.
		if (selected("stamps: a FIFO does not hang the scan")) {
			const runT = () => { const r = spawnSync(process.execPath, [SELFFILE, "--json", "--root", pkg, "--field", tmp, "--fast"], { encoding: "utf8", timeout: 20000 }); try { return rowOf(JSON.parse(r.stdout), "stamps") } catch { return { level: -1, text: "" } } }
			put("x/DISPOSITION-late.md", "# d 2026-12-20 12h35\n", BASE)
			const ctl = runT()
			let piped = { level: -1, text: "" }, made = true
			try { execFileSync("mkfifo", [join(ex, "x", "BRIEF-pipe.md")]); piped = runT() } catch { made = false } finally { wipe() }
			ran--; assert("stamps: a FIFO does not hang the scan", made && says(ctl, "exchange/x/DISPOSITION-late.md:1", "2026-12-20 12h35", "2026-12-20 12:34:56") && says(piped, "exchange/x/DISPOSITION-late.md:1", "2026-12-20 12h35", "2026-12-20 12:34:56"),
				`the late file alone (control) -> ${show(ctl)}; beside a FIFO named BRIEF-pipe.md -> ${made ? show(piped) : "mkfifo failed"} (want the same warn, in under 20 s)`)
		}
		// N5: `--stamps` beside --close / --prove-red is refused (exit 2), never run as a listing that pre-empts them.
		if (selected("stamps: --stamps is refused beside --close")) {
			const go = (...a) => spawnSync(process.execPath, [SELFFILE, ...a, "--root", pkg, "--field", tmp], { encoding: "utf8", timeout: 20000 })
			const lone = go("--stamps"), both = go("--stamps", "--close"), pr = go("--stamps", "--prove-red")
			ran--; assert("stamps: --stamps is refused beside --close", lone.status === 0 && /^files \d+, stamps \d+, late \d+/.test(lone.stdout) && both.status === 2 && pr.status === 2 && /does not combine/.test(both.stderr),
				`--stamps alone (control) -> exit ${lone.status}; with --close -> exit ${both.status}; with --prove-red -> exit ${pr.status}`)
		}
	}

	const claudeMd = join(pkg, "CLAUDE.md")
	arm("budget: tier 0 outgrows its cap", "budget", RED,
		...swap(claudeMd, (s) => s + "\n" + "x".repeat(30_000)))
	arm("budget: the tier-0 marker goes missing", "budget", WARN,
		...swap(claudeMd, (s) => s.replace(/<!--\s*boot-tier0:[^>]*-->/, "")))

	// THE ARM FOR LESSONS.md §1. One variable: the roster file. The forbidden state is the
	// one that shipped - a root carrying install.mjs and bin/comm.mjs, with no .comm/config.json,
	// printed as a green tick. The positive control is the SAME root with its roster back:
	// without it, a row that simply always warned would satisfy the assertion and prove
	// nothing, which is the failure this repo amended its own standard about on 2026-09-04.
	{
		const roster = join(pkg, ".comm", "config.json")
		const saved = readFileSync(roster, "utf8")
		const onIt = rowOf(run(true), "session")
		rmSync(roster, { force: true })
		const offIt = rowOf(run(true), "session")
		writeFileSync(roster, saved)
		const restored = level(run(true), "session")
		assert("session: a root that SHIPS the bus and is not ON it",
			onIt.level === OK && restored === OK && offIt.level === WARN && /SHIPS THE BUS AND IS NOT ON IT/.test(offIt.text),
			`roster present -> ${LV[onIt.level]} (positive control); roster removed from a root that ` +
			`ships install.mjs + bin/comm.mjs -> ${LV[offIt.level]} "${offIt.text.slice(-58)}"; roster ` +
			`back -> ${LV[restored]} (if this is not ok the row just always warns)`)
	}

	const chIn = join(pkg, "exchange", "peer", "in"), chOut = join(pkg, "exchange", "peer", "out")
	mkdirSync(chIn, { recursive: true }); mkdirSync(chOut, { recursive: true })
	writeFileSync(join(chOut, "answer.md"), "answered\n")
	// A RESTORE MOVES EVERY MTIME AT ONCE, AND MUST MOVE NO VERDICT. Review #8 C3 measured
	// the old boundary both ways on the real corpus: rsync-fresh mtimes produced 12 false
	// UNANSWERED, and archive-restored mtimes turned the row GREEN AND NAMING - on mtime
	// ordering alone, which is the defect the whole block replaced. The dates now come from
	// the filenames, so this arm moves the mtimes as far as they can go and requires the row
	// NOT to move.
	//
	// THE POSITIVE CONTROL IS THE SECOND HALF, and without it this arm would pass for a row
	// that had stopped reading anything at all: the same two files, one NAME changed, must
	// flip the verdict.
	{
		// The fixture seeds an UNDATED `answer.md` two lines up, and an undated file falls back
		// to its mtime - written just now, so it would be the newest reply on every run and this
		// arm would be measuring the seed instead of its own variable. Moved aside for the
		// duration and put back: an arm that quietly deletes another arm's fixture is the next
		// defect along.
		const seeded = join(chOut, "answer.md"), aside = join(chOut, "..answer.md.aside")
		// try/finally, because four `run(true)` calls and six filesystem calls sit between the
		// borrow and the return: one throw and every arm after this one measures a channel with
		// no reply in it, reporting a defect that is this arm's litter (review #9 A2).
		renameSync(seeded, aside)
		let naturalRow, restoredRow, byName
		try {
		// 🔴 TWO LETTERS, and that is the whole point. The first version of this arm wrote ONE
		// file into in/, so `newest()` could not pick the wrong one and the arm could never
		// exhibit the defect in its own title - the third instance in this repo of the
		// 2026-09-04 amendment, found by review #9 C4 on a two-letter fixture. The live corpus
		// had thirteen letters in one channel at the time.
		const oldA = join(chIn, "2026-09-05-a-old-question.md")
		const openB = join(chIn, "2026-09-07-b-still-waiting.md")
		const oldOut = join(chOut, "2026-09-06-reply.md")
		writeFileSync(oldA, "asked long ago\n"); writeFileSync(openB, "asked after the reply\n")
		writeFileSync(oldOut, "replied\n")
		naturalRow = rowOf(run(true), "channel:peer")
		// THE RESTORE. Only the mtimes move: every filename and every byte is identical, and
		// the reply is made to look like the most recent thing in the channel.
		const ancient = new Date(Date.now() - 400 * 86400000)
		utimesSync(oldA, new Date(), new Date())
		utimesSync(openB, ancient, ancient)
		utimesSync(oldOut, new Date(), new Date())
		restoredRow = rowOf(run(true), "channel:peer")
		// POSITIVE CONTROL, one variable: the waiting letter is renamed to a date BEFORE the
		// reply, so nothing is waiting any more. Its mtime stays scrambled.
		rmSync(openB, { force: true })
		const answeredName = join(chIn, "2026-09-04-b-answered-by-date.md")
		writeFileSync(answeredName, "asked\n"); utimesSync(answeredName, ancient, ancient)
		byName = level(run(true), "channel:peer")
		rmSync(oldA, { force: true }); rmSync(answeredName, { force: true }); rmSync(oldOut, { force: true })
		} finally { try { renameSync(aside, seeded) } catch {} }
		const namesB = (r) => /2026-09-07-b-still-waiting/.test(r.text)
		assert("channel: a restore moves every mtime and no verdict",
			naturalRow.level === WARN && namesB(naturalRow) &&
			restoredRow.level === WARN && namesB(restoredRow) && byName === OK,
			`two letters (09-05, 09-07) and one reply (09-06), mtimes honest -> ${LV[naturalRow.level]} ` +
			`naming the 09-07=${namesB(naturalRow)}; the SAME files with ONLY the mtimes scrambled -> ` +
			`${LV[restoredRow.level]} naming the 09-07=${namesB(restoredRow)} (must not move: this is the ` +
			`arm); the waiting letter renamed to 09-04 -> ${LV[byName]} (POSITIVE CONTROL: if this is not ` +
			`ok the row just always warns)`)
	}

	// THE AGE PRINTED IS THE LETTER'S OWN TIME (11-29: "arrived 19h ago" for a 17h32 letter at 20h10, the day's UTC midnight).
	// One variable per read: (1) the name's hour beats a restored mtime; (2) a day-only name, mtime restored, prints its day;
	// (3) POSITIVE CONTROL, the same file with an honest mtime prints that age; (4) one day's TIE: a day-only letter older by
	// its mtime than a timed one sorting before it (`00h01` < `q`) is named first, and of two replies the later one's age
	// printed; (5) the legacy row (before 2026-09-08) prints its day, and (6) its tie; (7) an hour that does not round-trip
	// (`23h60`) and (8) one 3 h ahead (1 h was the wall clock's own hour at the fall-back: review 2 G3) are no time; (9)-(14) below. The expected age is computed from the name before and after the
	// read, as the row computes it: a slow run or the DST hour is no red. (4) and (6) redden through readdirSync's byte order
	// (Node returns names sorted whatever the disk keeps - libuv sorts: A152's check 6 N1; 12-08, this said "tmpfs, where this runs"). Measured outside the
	// gate (`REVIEW-boot-age`'s harness, 11-29 CET): the code before red on 12 of the 13 reads (not (10): it printed
	// that mtime's age, right); its first version red on (8)-(12);
	// 11 mutants of the new lines each red on its own read; a throw at any of the 13 reads leaves the fixture as it found it.
	{
		const p2 = (n) => String(n).padStart(2, "0"), day = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
		const hm = (d) => `${p2(d.getHours())}h${p2(d.getMinutes())}`, minute = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()).getTime()
		const now = new Date(), today = day(now), ancient = new Date(now - 400 * 86400000)
		const ago37 = new Date(now - 37 * 60000), yday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12), fut = new Date(+now + 3 * 3600_000)
		const inF = (n) => join(chIn, n), outF = (n) => join(chOut, n)
		const timed = inF(`${day(ago37)}-${hm(ago37)}-q.md`), dayOnly = inF(`${today}-q.md`), atOne = inF(`${today}-00h01-q.md`)
		const r1 = outF(`${today}-00h00-r.md`), r2 = outF(`${today}-${hm(now)}-r.md`)
		const legY = inF("2026-09-07-y.md"), legX = inF("2026-09-07-00h01-x.md"), bad = inF(`${day(yday)}-23h60-q.md`), ahead = inF(`${day(fut)}-${hm(fut)}-q.md`)
		const m13 = inF("2026-13-01-10h00-q.md"), feb30 = inF("2026-02-30-q.md"), late = inF(`${day(yday)}-q.md`), undated = inF("q-undated.md"), two = inF(`2026-11-27-x-${day(ago37)}-${hm(ago37)}-q.md`)
		const seeded = join(chOut, "answer.md"), aside = join(chOut, "..answer.md.aside")
		const read = () => { const b = Date.now(), text = rowOf(run(true), "channel:peer").text; return { text, b, a: Date.now() } }
		// every age the row could have computed while it ran (seconds move during a run), never one fixed instant
		const aged = (r, words, t) => { for (let x = r.b; x <= r.a + 500; x += 250) if (r.text.includes(`${words} ${age(x - t)} ago`)) return true; return false }
		const put = (f, mt) => { writeFileSync(f, "x\n"); if (mt) utimesSync(f, mt, mt) }, drop = (...fs) => fs.forEach((f) => rmSync(f, { force: true }))
		let R = {}
		renameSync(seeded, aside)
		try {
			put(timed, ancient); R.hour = read(); drop(timed)
			put(dayOnly, ancient); R.restored = read()
			put(dayOnly, now); R.honestMt = statSync(dayOnly).mtimeMs; R.honest = read()
			const early = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 30)
			utimesSync(dayOnly, early, early); put(atOne); R.tieIn = read(); drop(dayOnly, atOne)
			// the later reply at this minute, so both are of today at any hour (one file at 00h00: harmless)
			put(r1); put(r2); R.tieOut = read(); drop(r1, r2)
			put(legY, ancient); R.legacy = read()
			const legEarly = new Date(2026, 8, 7, 0, 0, 30); utimesSync(legY, legEarly, legEarly); put(legX); R.legacyTie = read(); drop(legY, legX)
			put(bad, ancient); R.bad = read(); drop(bad)
			put(ahead, ancient); R.ahead = read(); drop(ahead)
			// (9) a letter with NO time ties at its LOCAL midnight: named before `00h01` (east of UTC its UTC midnight came after)
			put(dayOnly, ancient); put(atOne); R.tieUnknown = read(); drop(dayOnly, atOne)
			// (10) a month the verdict cannot date is judged by its mtime, and printed by it; (11) of two dates, the verdict's (the first)
			put(m13, ancient); R.month13 = read(); drop(m13)
			put(two, ancient); R.twoDates = read(); drop(two)
			// (12) a day that does not exist (`Date.parse` rolls 02-30 to 03-02): no mtime falls on it, even one of 03-02
			put(feb30, new Date(2026, 2, 2, 12)); R.feb30 = read(); drop(feb30)
			// (13) an mtime AFTER the named day is not on it; (14) a name with no date prints its mtime (review 2 G1, G2)
			put(late, now); R.late = read(); drop(late)
			put(undated, now); R.undatedMt = statSync(undated).mtimeMs; R.undated = read(); drop(undated)
		} finally { drop(timed, dayOnly, atOne, r1, r2, legY, legX, bad, ahead, m13, feb30, late, undated, two); try { renameSync(aside, seeded) } catch {} }
		const ok = {
			hour: aged(R.hour, "arrived", minute(ago37)),
			restored: R.restored.text.includes(`arrived on ${today}`),
			honest: aged(R.honest, "arrived", R.honestMt),
			tieIn: R.tieIn.text.includes(`${today}-q.md arrived`),
			tieOut: aged(R.tieOut, "last reply", minute(now)),
			legacy: R.legacy.text.includes("2026-09-07-y.md arrived on 2026-09-07"),
			legacyTie: /2026-09-07-y\.md arrived/.test(R.legacyTie.text),
			bad: R.bad.text.includes(`arrived on ${day(yday)}`),
			ahead: R.ahead.text.includes(`arrived on ${day(fut)}`),
			tieUnknown: R.tieUnknown.text.includes(`${today}-q.md arrived on ${today}`),
			month13: aged(R.month13, "arrived", +ancient),
			twoDates: R.twoDates.text.includes("arrived on 2026-11-27"),
			feb30: R.feb30.text.includes("arrived on 2026-02-30"),
			late: R.late.text.includes(`arrived on ${day(yday)}`),
			undated: aged(R.undated, "arrived", R.undatedMt),
		}
		const red = Object.keys(ok).filter((k) => !ok[k])
		assert("channel: the age printed is the letter's own time, not its day's midnight", red.length === 0,
			`${Object.keys(ok).length} reads (honest is the POSITIVE CONTROL): ` +
			(red.length ? `RED ${red.map((k) => `${k} -> "${R[k].text.slice(0, 90)}"`).join("; ")}` : "all as the name says"))
	}

	arm("channel: a peer message goes unanswered", "channel:peer", WARN,
		() => writeFileSync(join(chIn, "question.md"), "asked\n"),
		() => rmSync(join(chIn, "question.md"), { force: true }))

	// THE LETTER THAT ASKED SAT BEHIND 33 RECEIPTS (12-20, LESSONS §29): the row named the oldest, and the 33 waited because their replies wrote a number where it reads a file name.
	// One variable per read. Two letters -> the second is named with ITS age, the cause stays the first; one letter (control) -> no "newest"; an undated file older than it by its mtime, a letter
	// dated next year, one a close named -> never "the newest". The same reply with the waiting letter's number -> that letter is named; with a number and a name no waiting letter carries, with
	// that number inside prose, or sent before the letter came (controls) -> not a word; with the two right names (control) -> answered.
	if (selected("channel: the newest unanswered letter, and a reply that gave its number")) {
		const N1 = "2026-12-10-08h00-1-old.md", N2 = "2026-12-12-08h00-2-asks.md", inF = (n) => join(chIn, n), o = join(chOut, "2026-12-13-09h00-r.md"), o2 = join(chOut, "2026-12-12-09h00-r.md"), early = join(chOut, "2026-12-11-09h00-r.md")
		const und = inF("q-undated.md"), ahead = inF(`${new Date().getFullYear() + 1}-01-05-08h00-9-ahead.md`), third = inF("2026-12-11-08h00-3-mid.md"), state = join(pkg, ".boot-state.json")
		const put = (f, v) => writeFileSync(f, `---\nAnswers: ${v}\n---\n\ntext\n`), read = () => { const b = Date.now(), r = rowOf(run(true), "channel:peer"); return { ...r, b, a: Date.now() } }
		const aged = (r, n, t) => { for (let x = r.b; x <= r.a + 500; x += 250) if (r.text.includes(`the newest ${n}, ${age(x - t)} ago)`)) return true; return false }
		const T2 = new Date(2026, 11, 12, 8).getTime(), cause = (r, n) => JSON.stringify(r.causes) === JSON.stringify([`unanswered:${n}`]), silent = (r) => !/"Answers: /.test(r.text)
		const said = `"Answers: 2" in out/2026-12-13-09h00-r.md: if that is ${N2}, write its file name there`
		const L = {}, T = {}, want = (k, r, ok) => { T[k] = r; L[k] = ok }, st0 = existsSync(state) ? readFileSync(state, "utf8") : null
		try {
			writeFileSync(inF(N1), "x\n"); let r = read(); want("one.control", r, r.level === WARN && cause(r, N1) && !/the newest/.test(r.text) && silent(r))
			writeFileSync(inF(N2), "x\n"); r = read(); want("two.newestNamed", r, r.level === WARN && cause(r, N1) && r.text.includes(`${N1} arrived `) && r.text.includes("(+1 more unnamed") && aged(r, N2, T2))
			writeFileSync(und, "x\n"); utimesSync(und, new Date(2026, 11, 12, 7), new Date(2026, 11, 12, 7)); r = read(); rmSync(und); want("undated.older", r, cause(r, N1) && aged(r, N2, T2))
			writeFileSync(ahead, "x\n"); r = read(); rmSync(ahead); want("ahead.passedOver", r, cause(r, N1) && r.text.includes("(+2 more") && aged(r, N2, T2))
			writeFileSync(third, "x\n"); writeFileSync(state, JSON.stringify({ ...(st0 ? JSON.parse(st0) : {}), namedLetters: { "channel:peer": { [N2]: { at: "2026-12-12T09:00:00.000Z", why: "fixture" } } } })); r = read()
			rmSync(third); if (st0 === null) rmSync(state); else writeFileSync(state, st0); want("named.passedOver", r, cause(r, N1) && r.text.includes("the newest 2026-12-11-08h00-3-mid.md, ") && r.text.includes(`${N2} NAMED at a close`))
			put(o, "2"); r = read(); want("number.said", r, r.level === WARN && cause(r, N1) && r.text.includes(said) && !/there \(\+/.test(r.text))
			put(o2, "2"); r = read(); rmSync(o2); want("number.newestReply", r, r.text.includes(`${said} (+1 more)`))
			put(o, `${N1} 2`); r = read(); want("spaces.said", r, cause(r, N2) && r.text.includes(said))
			put(o, "204, 2026-12-10-08h00-1-odl.md"); r = read(); want("noSuchLetter.control", r, r.level === WARN && silent(r))
			put(o, "nothing (it follows 2 and 3) - 4 h"); r = read(); want("prose.control", r, r.level === WARN && silent(r))
			rmSync(o); put(early, "2"); r = read(); rmSync(early); want("sentBefore.control", r, r.level === WARN && silent(r))
			put(o, `${N1}, ${N2}, 2`); r = read(); want("right.control", r, r.level === OK && /^answered/.test(r.text) && silent(r))
		} finally { for (const f of [inF(N1), inF(N2), und, ahead, third, o, o2, early]) rmSync(f, { force: true }); if (st0 === null) rmSync(state, { force: true }); else writeFileSync(state, st0) }
		const LEGS = ["one.control", "two.newestNamed", "undated.older", "ahead.passedOver", "named.passedOver", "number.said", "number.newestReply", "spaces.said", "noSuchLetter.control", "prose.control", "sentBefore.control", "right.control"], red = LEGS.filter((k) => L[k] !== true)
		ran--; assert("channel: the newest unanswered letter, and a reply that gave its number", red.length === 0, red.length ? red.map((k) => `RED ${k} -> ${T[k] ? `${LV[T[k].level]} "${T[k].text.slice(0, 260)}"` : "never read"}`).join("; ") : `${LEGS.length} reads, 5 of them controls`)
	}

	// THE DEFECT THIS ROW ACTUALLY HAD, and the arm above cannot see it. That one moves the
	// newest in-file past the newest out-file, which the old mtime rule already caught. What
	// it never staged is the shape that was live in this repo for seventeen hours: a reply
	// NEWER than the letter and about something else. The old row called that answered, and
	// named the letter it had not read.
	//
	// ONE VARIABLE: the "Answers:" line. Same two files, same order, same mtimes.
	// THE POSITIVE CONTROL IS THE SECOND READ. Without it a row that simply always warned
	// would satisfy the first assertion and prove nothing at all.
	{
		const q = join(chIn, "asked-first.md"), a = join(chOut, "reply-later.md")
		writeFileSync(q, "asked\n")
		writeFileSync(a, "a reply about something else entirely\n")   // newer, names nothing
		const silent = level(run(true), "channel:peer")
		writeFileSync(a, "---\nAnswers: asked-first.md\n---\n\nnow it names what it answers\n")
		const naming = level(run(true), "channel:peer")
		rmSync(q, { force: true }); rmSync(a, { force: true })
		assert("channel: a NEWER reply that names nothing is not an answer",
			silent === WARN && naming === OK,
			`a reply newer than the letter, naming nothing -> ${LV[silent]} (must warn; the old rule ` +
			`said ok AND named the letter); the same two files with "Answers:" added -> ${LV[naming]} ` +
			`(POSITIVE CONTROL: anything but ok means the row just always warns)`)
	}


	// A MARKER IN QUOTED TEXT IS NOT AN ANSWER. These two agents quote each other's letters
	// verbatim, so a header pasted into a body would otherwise mark answered a letter nobody
	// answered - the same "evidence that looks like a claim" the whole block replaces.
	//
	// THIS ARM WAS HALF ARMED AND REVIEW #8 PROVED IT BY MUTATION: with the 20-line cap
	// deleted from the scanner the arm STILL PASSED, because the only form it staged was the
	// FENCED one. Its title said "QUOTED text" while it forbade fences - a gate reddening for
	// a narrower property than its own name, which is exactly what CLAUDE.md's 2026-09-04
	// amendment forbids. The form that was actually live - a marker pasted into plain prose -
	// went green AND printed "(it says so)".
	//
	// So the arm now stages the two forms that must never count and keeps one positive
	// control. Case A is the one that guards the ANCHOR: it pastes a whole letter INCLUDING
	// its `---` front matter into a body, which is what quoting really looks like now, and it
	// can only warn while the scanner's `---` is anchored to the file's first byte.
	{
		const q3 = join(chIn, "quoted.md"), a3 = join(chOut, "quoting.md")
		writeFileSync(q3, "asked\n")
		// A: his ENTIRE letter pasted below a line of prose, front matter and all.
		writeFileSync(a3, "# a reply about something else\n\nhe wrote, and I quote:\n\n---\nAnswers: quoted.md\n---\n\nand that is why I disagree\n")
		const pastedHeader = level(run(true), "channel:peer")
		// B: the bare marker in ordinary prose - the form that was live until review #8.
		writeFileSync(a3, "# a reply about something else\n\nhis header said\n\nAnswers: quoted.md\n\nand I am not answering it\n")
		const inProse = level(run(true), "channel:peer")
		// C: fenced, the only form the old arm ever staged.
		writeFileSync(a3, "# a reply about something else\n\nquoting:\n\n```\nAnswers: quoted.md\n```\n")
		const fenced = level(run(true), "channel:peer")
		// D: POSITIVE CONTROL - the real thing, anchored at the first byte.
		writeFileSync(a3, "---\nAnswers: quoted.md\n---\n\n# now the header names it\n")
		const inHeader = level(run(true), "channel:peer")
		rmSync(q3, { force: true }); rmSync(a3, { force: true })
		assert("channel: a marker QUOTED anywhere below the first byte is not an answer",
			pastedHeader === WARN && inProse === WARN && fenced === WARN && inHeader === OK,
			`his whole letter pasted, front matter included -> ${LV[pastedHeader]} (must warn; this is ` +
			`the arm on the ANCHOR); the bare marker in prose -> ${LV[inProse]} (must warn; THIS was the ` +
			`live defect); fenced -> ${LV[fenced]} (must warn); real front matter -> ${LV[inHeader]} ` +
			`(POSITIVE CONTROL: if this is not ok the marker never works at all)`)
	}

	// A ROW MUST NOT BE ABLE TO DISAPPEAR. The arm below covers an unreadable in/ and out/,
	// and review #8 measured what neither covers: chmod 000 on the CHANNEL DIRECTORY, or on
	// exchange/ itself, produced a report one line SHORTER - no row, no warning, `worst`
	// unmoved. A channel that ceases to exist reads exactly like a project with no peers,
	// and that is the state of every fresh clone, since exchange/ is gitignored.
	//
	// The forbidden state here is ABSENCE, which the harness can already say: level() gives
	// -1 for a row that is not in the report. Two positive controls, because either chmod
	// silently doing nothing would make this arm measure an ordinary read.
	{
		const chDir = join(pkg, "exchange", "peer"), exDir = join(pkg, "exchange")
		const q4 = join(chIn, "vanish.md")
		writeFileSync(q4, "asked\n")
		const before = level(run(true), "channel:peer")
		spawnSync("chmod", ["000", chDir])
		const noChannel = rowOf(run(true), "channel:peer")
		spawnSync("chmod", ["755", chDir])
		const midControl = level(run(true), "channel:peer")
		spawnSync("chmod", ["000", exDir])
		const noRoot = rowOf(run(true), "channel")
		spawnSync("chmod", ["755", exDir])
		const after = level(run(true), "channel:peer")
		rmSync(q4, { force: true })
		assert("channel: an unreadable channel still PRINTS a row",
			before !== -1 && after !== -1 && midControl !== -1 &&
			noChannel.level === WARN && /CANNOT SAY/.test(noChannel.text) &&
			noRoot.level === WARN && /CANNOT BE SEEN/.test(noRoot.text),
			`readable -> ${LV[before]}; channel dir unreadable -> ${LV[noChannel.level]} ` +
			`"${noChannel.text.slice(0, 40)}" (must warn, NOT vanish); exchange/ unreadable -> ` +
			`${LV[noRoot.level]} "${noRoot.text.slice(0, 40)}"; readable again -> ${LV[after]} ` +
			`(POSITIVE CONTROLS: if these are absent, chmod did nothing and this arm measured nothing)`)
	}

	// A FOLDER WITH NEITHER in/ NOR out/ (round 2 F12): a harness is no channel and prints nothing; letters at its top print
	// a WARN, never a silence. POSITIVE CONTROL: the letter moved into an in/ is a channel's, so a row - else `level` sees nothing.
	// NOT RUN BY ITSELF: `--only` narrows the print, not the fixture, whose `--close` ran the whole suite (11-29: I ran it outside borne).
	// Since 12-01 those closes run the fixture's stub suite; a --prove-red still runs full boots and the real-suite block: under borne.
	{
		const hDir = join(pkg, "exchange", "harness")
		mkdirSync(hDir, { recursive: true }); writeFileSync(join(hDir, "a132-cut.mjs"), "x\n")
		const harness = level(run(true), "channel:harness")
		// round 3 F6: a DIRECTORY named like a letter is none; the date embedded and a .txt are letters (the corpus has both)
		mkdirSync(join(hDir, "2026-11-29-dir.md")); const dirLike = level(run(true), "channel:harness"); rmSync(join(hDir, "2026-11-29-dir.md"), { recursive: true, force: true })
		writeFileSync(join(hDir, "work-leader-2026-11-29-reply.txt"), "a letter\n"); const embedded = level(run(true), "channel:harness"); rmSync(join(hDir, "work-leader-2026-11-29-reply.txt"), { force: true })
		// round 4 F9: a LINK to a letter is a letter (isFile() is false for the link); digits no date can be read are none (`1234-56-78`)
		writeFileSync(join(pkg, "exchange", "f9-target.md"), "a letter\n"); symlinkSync(join(pkg, "exchange", "f9-target.md"), join(hDir, "2026-11-29-linked.md"))
		const linked = level(run(true), "channel:harness"); rmSync(join(hDir, "2026-11-29-linked.md"), { force: true }); rmSync(join(pkg, "exchange", "f9-target.md"), { force: true })
		writeFileSync(join(hDir, "bench-1234-56-78.md"), "x\n"); const undatable = level(run(true), "channel:harness"); rmSync(join(hDir, "bench-1234-56-78.md"), { force: true })
		writeFileSync(join(hDir, "2026-11-29-19h00-1-x.md"), "a letter\n")
		const letters = rowOf(run(true), "channel:harness")
		// an EMPTY in/ prints no row either (measured): the letter moves into it
		mkdirSync(join(hDir, "in")); renameSync(join(hDir, "2026-11-29-19h00-1-x.md"), join(hDir, "in", "2026-11-29-19h00-1-x.md"))
		const control = level(run(true), "channel:harness")
		rmSync(hDir, { recursive: true, force: true })
		assert("channel: no in/ nor out/, silent only without letters",
			harness === -1 && dirLike === -1 && embedded === WARN && linked === WARN && undatable === -1 && letters.level === WARN && /letter\(s\) at the top/.test(letters.text) && control !== -1,
			`a harness -> ${harness === -1 ? "no row" : LV[harness]} (must be none); a directory named like a letter -> ${dirLike === -1 ? "no row" : LV[dirLike]} (must be none); ` +
			`a link to a letter -> ${LV[linked] || "no row"} (must warn); \`1234-56-78\` -> ${undatable === -1 ? "no row" : LV[undatable]} (must be none); ` +
			`an embedded-date .txt -> ${LV[embedded] || "no row"} (must warn); letters at its top -> ${LV[letters.level] || "no row"} ` +
			`"${letters.text.slice(0, 50)}" (must warn); moved into in/ -> ${control === -1 ? "no row" : LV[control]} (POSITIVE CONTROL: a row)`)
	}

	// A GATE THAT CANNOT LOOK MUST NOT SAY "ANSWERED". This is the arm for the defect the
	// PREVIOUS arm's own mutation exposed: for mail newer than the convention the marker is
	// the only thing that can warn, so a swallowed scan error would print a green row for a
	// channel nobody read. One variable: whether in/ can be listed.
	//
	// POSITIVE CONTROL FIRST, and it is not decoration - if chmod is ignored (running as
	// root, an exotic filesystem) the "blind" read would be an ordinary read and this arm
	// would pass while measuring nothing. The control is the SAME directory readable again.
	{
		const q2 = join(chIn, "waiting.md")
		writeFileSync(q2, "asked\n")
		writeFileSync(join(chOut, "named.md"), "---\nAnswers: waiting.md\n---\n")
		const readable = level(run(true), "channel:peer")
		spawnSync("chmod", ["000", chIn])
		const blindRow = rowOf(run(true), "channel:peer")
		spawnSync("chmod", ["755", chIn])
		const restored = level(run(true), "channel:peer")
		rmSync(q2, { force: true }); rmSync(join(chOut, "named.md"), { force: true })
		assert("channel: a row that CANNOT read the mail never says answered",
			readable === OK && restored === OK && blindRow.level === WARN && /CANNOT SAY/.test(blindRow.text),
			`readable -> ${LV[readable]} (positive control: an answered channel); in/ unlistable -> ` +
			`${LV[blindRow.level]} "${blindRow.text.slice(0, 46)}"; readable again -> ${LV[restored]} ` +
			`(if this is not ok, chmod did nothing and the arm measured an ordinary read)`)
	}

	// A note that LAPSES costs the experiment its scarcest event - a real restart - and it
	// does so silently: the record that follows looks like an ordinary cold start. The row
	// is armed on the state that actually goes wrong, not on the presence of a note, so a
	// fresh one must leave the row green and only an expired one may redden it.
	const noteDir = join(pkg, ".comm", "restart")
	const notePath = join(noteDir, "leader.json")
	arm("ledger: a restart note left to lapse", "ledger", WARN,
		() => {
			mkdirSync(noteDir, { recursive: true })
			writeFileSync(notePath, JSON.stringify({ v: 1, at: new Date(Date.now() - 3600_000).toISOString(),
				agent: "leader", prev_session: "p", ttl_s: 900, by: "prove-red", by_pid: 1 }) + "\n")
		},
		() => rmSync(notePath, { force: true }))
	// The positive control for the arm above: the SAME note, inside its promise, must not
	// redden anything. Without this the row would pass by reddening on any note at all.
	{
		mkdirSync(noteDir, { recursive: true })
		writeFileSync(notePath, JSON.stringify({ v: 1, at: new Date().toISOString(),
			agent: "leader", prev_session: "p", ttl_s: 900, by: "prove-red", by_pid: 1 }) + "\n")
		const lv = level(run(true), "ledger")
		rmSync(notePath, { force: true })
		assert("ledger: a note inside its promise does NOT redden the row", lv === OK,
			`a note 0s old of a 900s promise -> ${LV[lv]} (must stay ok)`)
	}

	// THE 2026-09-13 ACKNOWLEDGEMENTS, armed in both rows that render a note (`FINDINGS.md#armer`).
	// A note an hour past its 15-minute clock whose ARMER IS STILL RUNNING has not lapsed: the
	// restart it declared has not happened. The live armer is this process, named by (pid,
	// start, boot). One variable per pair: the start tick, moved by one - a recycled pid, i.e.
	// an armer that is GONE with no transcript to measure, which falls back to the spent clock
	// and must redden. That half is the positive control: without it a row that had stopped
	// reading notes at all would pass the first half.
	{
		const liveNote = (start) => JSON.stringify({ v: 1, at: new Date(Date.now() - 3600_000).toISOString(),
			agent: "leader", prev_session: "p", ttl_s: 900, by: "prove-red",
			by_pid: process.pid, by_start: start, by_boot: bootId() }) + "\n"
		const st0 = startTimeOf(process.pid)
		const fieldNote = join(proj, ".comm", "restart", "leader.json")
		const pair = (label, path) => {
			mkdirSync(dirname(path), { recursive: true })
			writeFileSync(path, liveNote(st0)); const running = rowOf(run(true), label)
			writeFileSync(path, liveNote(st0 + 1)); const gone = rowOf(run(true), label)
			rmSync(path, { force: true })
			return { running, gone }
		}
		const own = pair("ledger", notePath), peer = pair("field:proj", fieldNote)
		assert("ledger: a note whose armer still RUNS has not lapsed; armer gone, it has",
			own.running.level === OK && /still running/.test(own.running.text) && own.gone.level === WARN && /LAPSED/.test(own.gone.text),
			`armer alive -> ${LV[own.running.level]}; start tick moved -> ${LV[own.gone.level]} (must be ok, then warn)`)
		// In a PEER's row a lapsed note is shown and does not gate (`FINDINGS.md#peer-state`), so
		// the variable there is the wording, and both levels are asserted ok.
		assert("field: a peer's note whose armer still RUNS has not lapsed; armer gone, it has",
			peer.running.level === OK && /still running/.test(peer.running.text) && !/LAPSED/.test(peer.running.text) &&
			peer.gone.level === OK && /LAPSED/.test(peer.gone.text),
			`armer alive -> ${LV[peer.running.level]} "still running"=${/still running/.test(peer.running.text)}; ` +
			`start tick moved -> ${LV[peer.gone.level]} "LAPSED"=${/LAPSED/.test(peer.gone.text)}`)
	}
	// THIS TREE'S OWN CLAIMS (review #11 R4: the prose said they gated and no row read them).
	// One variable: whether the holder (pid, start, boot) is alive. This process holds the live one.
	{
		const cdir = join(pkg, ".comm", "claims")
		mkdirSync(cdir, { recursive: true })
		const claimRec = (start) => JSON.stringify({ v: 1, at: new Date().toISOString(), resource: "port:4999", by: "leader",
			pid: process.pid, start, boot: bootId(), holder: "session", purpose: "prove-red" }) + "\n"
		writeFileSync(join(cdir, "port:4999.json"), claimRec(startTimeOf(process.pid)))
		const held = rowOf(run(true), "claims")
		writeFileSync(join(cdir, "port:4999.json"), claimRec(startTimeOf(process.pid) + 1))
		const gone = rowOf(run(true), "claims")
		rmSync(cdir, { recursive: true, force: true })
		const none = rowOf(run(true), "claims")
		assert("claims: this tree's own gone-holder claim gates; a held one does not",
			held.level === OK && /1 held: port:4999/.test(held.text) && gone.level === WARN && /HOLDER IS GONE/.test(gone.text) && none.level === -1,
			`holder alive -> ${LV[held.level]}; start tick moved -> ${LV[gone.level]} (want ok, then warn); no claims at all -> ${LV[none.level]} (want absent)`)
	}
	// THIS TREE'S OWN MAIL (`FINDINGS.md#own-mail`: 09-20's close passed with review #13's report in the leader's
	// inbox). One message moved between cases, the detector untouched: for the LEADER it gates AND the close names
	// it; for a stopped agent it gates unless its sender was told; a corrupt one says unreadable. Empty inboxes are
	// the control - no row - and the close run beside it must not name `mail`.
	{
		const cfgP = join(pkg, ".comm", "config.json"), cfg0 = readFileSync(cfgP, "utf8"), ib = join(pkg, ".comm", "inbox")
		writeFileSync(cfgP, JSON.stringify({ leader: "leader", agents: { leader: ".", review: "review" } }, null, 2) + "\n")
		const reset = () => { rmSync(ib, { recursive: true, force: true }); for (const a of ["leader", "review"]) mkdirSync(join(ib, a), { recursive: true }) }
		const put = (agent, to_state, body) => writeFileSync(join(ib, agent, "2026-09-20T00-00-00-000Z-aaaaaa.json"), body ?? JSON.stringify({
			id: "2026-09-20T00-00-00-000Z-aaaaaa", from: "review", to: agent, kind: "done", ref: "REVIEW-13.md", refPath: "review/REVIEW-13.md", ts: "2026-09-20T00:00:00.000Z", to_state }))
		const closeRun = () => spawnSync(process.execPath, [SELFFILE, "--close", "--root", pkg, "--field", tmp], { encoding: "utf8" })
		reset(); const empty = rowOf(run(true), "mail"), closeEmpty = closeRun()
		put("leader", "running"); const mine = rowOf(run(true), "mail"), closeMine = closeRun()
		reset(); put("review", "not-running"); const told = rowOf(run(true), "mail")
		reset(); put("review", "running"); const untold = rowOf(run(true), "mail")
		reset(); put("leader", null, "{"); const corrupt = rowOf(run(true), "mail")
		// Review #15 §3: the five cases above left three rules unpinned. Each one variable against the stranded case.
		reset(); put("review", "idle"); const idleStamped = rowOf(run(true), "mail")
		reset(); mkdirSync(join(ib, "ghost"), { recursive: true }); put("ghost", "not-running"); const ghost = rowOf(run(true), "mail")
		// A running reviewer: a stand-in whose cmdline ends in `claude`, cwd in review/ - what the bus calls running.
		reset(); put("review", "running"); mkdirSync(join(pkg, "review"), { recursive: true })
		mkdirSync(join(tmp, "mail-standin"), { recursive: true }); const fakeR = join(tmp, "mail-standin", "claude"); writeFileSync(fakeR, '#!/bin/sh\nsleep "$1"\n', { mode: 0o755 })
		const standR = spawn(fakeR, ["30"], { cwd: join(pkg, "review"), detached: true, stdio: "ignore" })
		let inFlight = { level: -1, text: "" }
		try { const d = Date.now() + 3000; while (Date.now() < d && existsSync(`/proc/${standR.pid}`) && !(() => { try { return readlinkSync(`/proc/${standR.pid}/cwd`) } catch { return "" } })().endsWith("review")) {} inFlight = rowOf(run(true), "mail") }
		finally { try { process.kill(-standR.pid) } catch {} }
		// The bus not answering `who --json`: the row cannot classify the mail and must not pass it.
		// Content AND mtime put back: the `status` row compares bin/comm.mjs's mtime with STATUS.md's, and a restore that
		// left it at "now" turned every later `status` control yellow - measured, the first run of this case.
		const busP = join(pkg, "bin", "comm.mjs"), bus0 = readFileSync(busP, "utf8"), busSt = statSync(busP)
		reset(); put("review", "not-running"); writeFileSync(busP, "process.exit(3)\n"); const unasked = rowOf(run(true), "mail")
		writeFileSync(busP, bus0); utimesSync(busP, busSt.atime, busSt.mtime)
		rmSync(ib, { recursive: true, force: true }); writeFileSync(cfgP, cfg0)
		const named = (r) => /--ack mail=/.test(r.stdout || "")
		assert("mail: the leader's unread mail gates and the close names it; a stranded message gates unless its sender was told",
			empty.level === -1 && !named(closeEmpty) &&
			mine.level === WARN && /1 for leader, UNREAD: review \[done\].*REVIEW-13\.md/.test(mine.text) && (mine.causes || []).includes("own-unread") &&
			closeMine.status === 1 && named(closeMine) &&
			told.level === OK && /waits for a relaunch - its sender was told/.test(told.text) &&
			untold.level === WARN && (untold.causes || []).includes("stranded-untold:review") &&
			corrupt.level === WARN && /could not be read/.test(corrupt.text) &&
			idleStamped.level === WARN && (idleStamped.causes || []).includes("stranded-untold:review") &&
			ghost.level === WARN && (ghost.causes || []).includes("unaddressable:ghost") &&
			inFlight.level === OK && /review \(1\) waits for a running agent's next turn end/.test(inFlight.text) &&
			unasked.level === WARN && (unasked.causes || []).includes("unasked"),
			`empty inboxes -> ${LV[empty.level]} (want absent), close names mail=${named(closeEmpty)} (want false); ` +
			`one message for the leader -> ${LV[mine.level]} ${JSON.stringify(mine.causes || [])}, close exit ${closeMine.status} names mail=${named(closeMine)}; ` +
			`for a stopped reviewer, sender told -> ${LV[told.level]}; not told -> ${LV[untold.level]} ${JSON.stringify(untold.causes || [])}; ` +
			`corrupt -> ${LV[corrupt.level]}; stopped reviewer, stamped idle -> ${LV[idleStamped.level]} ${JSON.stringify(idleStamped.causes || [])} (told idle is not told "waits for a relaunch"); ` +
			`an inbox on NO roster, sender told -> ${LV[ghost.level]} ${JSON.stringify(ghost.causes || [])}; reviewer RUNNING -> ${LV[inFlight.level]}; ` +
			`the bus not answering -> ${LV[unasked.level]} ${JSON.stringify(unasked.causes || [])}`)
	}
	// THE LEAK ROW (`FINDINGS.md#leak-check`). A synthetic word through CLAUDE_COMM_PRIVATE_WORDS - the real list never
	// enters a fixture. Hooks installed for the arm and REMOVED after it, so no later arm's commit runs them. One variable
	// per case against the clean control: the word in a tracked file, in a commit message, no list, no hooks.
	{
		const list = join(tmp, "leak-words"), env0 = process.env.CLAUDE_COMM_PRIVATE_WORDS
		// The word is BUILT, never written: this file is itself scanned (a fixture copies the tracked tree), and a literal
		// here made the clean control red - measured, the first prove-red of this arm.
		const W = ["zq", "probe", "word"].join("")
		writeFileSync(list, `${W}\n`)
		const setList = (v) => { if (v === undefined) delete process.env.CLAUDE_COMM_PRIVATE_WORDS; else process.env.CLAUDE_COMM_PRIVATE_WORDS = v }
		const hooksDir = join(pkg, ".git", "hooks"), lcP = join(pkg, "bin", "leak-check.mjs")
		let clean = { level: -1, text: "" }, inTree = clean, inMsg = clean, inMsgAgain = clean, inPast = clean, newWord = clean, unarmed = clean, noHooks = clean
		let beforeNew = clean, beforeSwap = clean, swapped = clean, staleHook = clean, noX = clean
		const W2 = ["zq", "second", "word"].join(""), W3 = ["zq", "third", "word"].join("")
		try {
			setList(list)
			spawnSync(process.execPath, [lcP, "--install-hooks"], { cwd: pkg, encoding: "utf8" })
			clean = rowOf(run(true), "leak")
			writeFileSync(join(pkg, "LEAK.md"), `${W}\n`); g("add", "LEAK.md"); inTree = rowOf(run(true), "leak")
			g("rm", "-q", "--cached", "LEAK.md"); rmSync(join(pkg, "LEAK.md"), { force: true })
			g("commit", "-q", "--no-verify", "--allow-empty", "-m", `${W} in a message`); inMsg = rowOf(run(true), "leak")
			// Review #17 §4 (M4): the SAME dirty state at the next boot - a mark written despite the hit would make it silent.
			inMsgAgain = rowOf(run(true), "leak")
			g("reset", "-q", "--soft", "HEAD~1")
			// Review #16 §1: a word in a commit that the NEXT commit removes - the tip and every message are clean.
			writeFileSync(join(pkg, "MID.md"), `${W}\n`); g("add", "MID.md"); g("commit", "-q", "--no-verify", "-m", "adds a file")
			g("rm", "-q", "MID.md"); g("commit", "-q", "--no-verify", "-m", "removes it"); inPast = rowOf(run(true), "leak")
			g("reset", "-q", "--soft", "HEAD~2")
			// Review #17 §4 (M5): a word ADDED to the list must re-read all history. W2 sits in a commit the next one removes;
			// scanned clean under the old list (the mark moves past it), then the list gains W2.
			// Its PRECONDITION is asserted (review #18 §5): the first scan must be CLEAN, or the mark never moved past OLD.md and
			// the case is not armed - with nothing to say so.
			writeFileSync(join(pkg, "OLD.md"), `${W2}\n`); g("add", "OLD.md"); g("commit", "-q", "--no-verify", "-m", "adds a file")
			g("rm", "-q", "OLD.md"); g("commit", "-q", "--no-verify", "-m", "removes it"); beforeNew = rowOf(run(true), "leak")
			writeFileSync(list, `${W}\n${W2}\n`); newWord = rowOf(run(true), "leak")
			writeFileSync(list, `${W}\n`); g("reset", "-q", "--soft", "HEAD~2")
			// Review #18 §5 (M5b survived): a rule REPLACED at an equal count - what the real list went through on 09-27 (its
			// rules rewritten with letter bounds). A mark keyed on the NUMBER of rules caught an added word and missed this.
			writeFileSync(join(pkg, "OLD.md"), `${W3}\n`); g("add", "OLD.md"); g("commit", "-q", "--no-verify", "-m", "adds a file")
			g("rm", "-q", "OLD.md"); g("commit", "-q", "--no-verify", "-m", "removes it"); beforeSwap = rowOf(run(true), "leak")
			writeFileSync(list, `${W3}\n`); swapped = rowOf(run(true), "leak")
			writeFileSync(list, `${W}\n`); g("reset", "-q", "--soft", "HEAD~2")
			setList(join(tmp, "no-such-list")); unarmed = rowOf(run(true), "leak"); setList(list)
			// Review #18 §5: removing the hooks did not tell byte-for-byte from the old substring test. A STALE hook - still
			// naming the scanner, at a path that no longer exists - and a hook without its x bit (§2: git skips it).
			const prePush = join(hooksDir, "pre-push")
			writeFileSync(prePush, readFileSync(prePush, "utf8").split(lcP).join(join(tmp, "gone", "leak-check.mjs"))); staleHook = rowOf(run(true), "leak")
			spawnSync(process.execPath, [lcP, "--install-hooks"], { cwd: pkg, encoding: "utf8" })
			chmodSync(join(hooksDir, "pre-commit"), 0o644); noX = rowOf(run(true), "leak")
			for (const k of ["pre-commit", "pre-merge-commit", "commit-msg", "pre-push"]) rmSync(join(hooksDir, k), { force: true })
			noHooks = rowOf(run(true), "leak")
		} finally {
			for (const k of ["pre-commit", "pre-merge-commit", "commit-msg", "pre-push"]) rmSync(join(hooksDir, k), { force: true })
			setList(env0)
		}
		// "Never prints the word" reads EVERY row of the arm, for every word of the arm (review #18 §5: it read three fixed
		// texts for W alone - the rows that RELAY the scanner's output, `unarmed` and `no-hooks`, were never read).
		const texts = [clean, inTree, inMsg, inMsgAgain, inPast, beforeNew, newWord, beforeSwap, swapped, unarmed, staleHook, noX, noHooks].map((r) => r.text).join(" ")
		const silent = ![W, W2, W3].some((w) => new RegExp(w, "i").test(texts))
		const found = (r) => r.level === WARN && (r.causes || []).includes("found"), hooksBad = (r) => r.level === WARN && (r.causes || []).includes("no-hooks")
		assert("leak: a private word in the tree, a message or a PAST commit warns; no list is NOT ARMED; no hooks warns",
			clean.level === OK && found(inTree) && found(inMsg) && found(inMsgAgain) && beforeNew.level === OK && found(newWord) &&
			beforeSwap.level === OK && found(swapped) && found(inPast) &&
			unarmed.level === WARN && (unarmed.causes || []).includes("unarmed") &&
			hooksBad(staleHook) && hooksBad(noX) && hooksBad(noHooks) && silent,
			`clean, armed, hooks in -> ${LV[clean.level]}; word in a tracked file -> ${LV[inTree.level]} ${JSON.stringify(inTree.causes || [])}; ` +
			`in a commit message -> ${LV[inMsg.level]} ${JSON.stringify(inMsg.causes || [])}; in a file a later commit removed -> ${LV[inPast.level]}; the same message at the next boot -> ${LV[inMsgAgain.level]}; ` +
			`a word ADDED to the list, found only in an old commit -> ${LV[newWord.level]} (the scan before it -> ${LV[beforeNew.level]}); ` +
			`a rule REPLACED at an equal count -> ${LV[swapped.level]} (the scan before it -> ${LV[beforeSwap.level]}); no list -> ${LV[unarmed.level]} ${JSON.stringify(unarmed.causes || [])}; ` +
			`a stale hook -> ${LV[staleHook.level]} ${JSON.stringify(staleHook.causes || [])}; a hook not executable -> ${LV[noX.level]} ${JSON.stringify(noX.causes || [])}; ` +
			`hooks removed -> ${LV[noHooks.level]} ${JSON.stringify(noHooks.causes || [])}; no row prints any of the three words=${silent}`)
	}
	// THIS REPO'S OWN INSTALLED BUS AGAINST ITS OWN CODE (review #11b S2; LESSONS form A: this tree
	// ran 09-11.7 while the field ran .8, unseen). Installed into a COPY of the fixture root - the
	// fixture itself must stay uninstalled for every other arm. One variable: a line appended to
	// bin/comm.mjs after the install. The control is the same copy, just installed: it must be ok.
	{
		const pkgB = join(tmp, "self-bus")
		cpSync(pkg, pkgB, { recursive: true })
		const emptyField = join(tmp, "self-bus-field"); mkdirSync(emptyField, { recursive: true })
		spawnSync(process.execPath, [join(pkgB, "install.mjs"), pkgB], { encoding: "utf8" })
		const busRow = () => { try { return JSON.parse(spawnSync(process.execPath, [SELFFILE, "--json", "--fast", "--root", pkgB, "--field", emptyField], { encoding: "utf8" }).stdout).rows.find((r) => r.label === "bus") || { level: -1, text: "" } } catch { return { level: -1, text: "" } } }
		const current = busRow()
		writeFileSync(join(pkgB, "bin", "comm.mjs"), readFileSync(join(pkgB, "bin", "comm.mjs"), "utf8") + "\n// moved on after the install\n")
		const behindRow = busRow()
		rmSync(pkgB, { recursive: true, force: true })
		assert("bus: this repo's installed bus falls BEHIND its own code",
			current.level === OK && behindRow.level === WARN && /\.comm\/bin\/comm\.mjs/.test(behindRow.text) && (behindRow.causes || [])[0] === "behind:.comm/bin/comm.mjs",
			`installed copy -> ${LV[current.level]} (want ok); bin/comm.mjs moved on -> ${LV[behindRow.level]}, names it=${/\.comm\/bin\/comm\.mjs/.test(behindRow.text)}, cause=${(behindRow.causes || [])[0]}`)
	}



	const busFile = join(pkg, "bin", "comm.mjs")
	const stamp = statSync(busFile)
	arm("status: the code outruns STATUS.md", "status", WARN,
		() => utimesSync(busFile, new Date(), new Date(Date.now() + 36e5)),
		() => utimesSync(busFile, stamp.atime, stamp.mtime))

	// A FRESH CHECKOUT IS NOT A STALE STATUS, and this row used to say it was. `git clone`
	// writes everything in the same instant and the order is arbitrary, so at millisecond
	// resolution the row was ⚠ on a clone about half the time - reporting on git rather than
	// on whether anyone updated STATUS.md (review #9 C7, measured on a real clone).
	//
	// ONE VARIABLE: the spread between the files compared. Both halves are needed and each
	// is the other's control - if only the uniform case were staged, a row that had simply
	// stopped warning would pass it.
	{
		// EXACTLY the set the row reads, and that is the point of listing it here rather than
		// approximating: the first version of this arm left test/selftest.mjs untouched, the row
		// saw a spread of days, and it reported the arm broken when the arm was staging the
		// wrong world. A fixture that is not the row s input measures something else.
		const files = ["STATUS.md", "bin/comm.mjs", "install.mjs", "test/attack.mjs", "test/selftest.mjs"]
			.map((r) => join(pkg, r)).filter((f2) => existsSync(f2))
		const saved = files.map((f2) => { const st = statSync(f2); return [f2, st.atime, st.mtime] })
		const now = Date.now()
		for (const f2 of files) utimesSync(f2, new Date(now), new Date(now))
		const checkout = rowOf(run(true), "status")
		// The same files, one code file pushed a minute past STATUS.md. Nothing else moves.
		utimesSync(join(pkg, "bin", "comm.mjs"), new Date(now + 60000), new Date(now + 60000))
		const outrun = level(run(true), "status")
		for (const [f2, a, m] of saved) utimesSync(f2, a, m)
		assert("status: a fresh checkout is not a stale STATUS",
			checkout.level === OK && /fresh checkout/.test(checkout.text) && outrun === WARN,
			`every file written in the same instant -> ${LV[checkout.level]} "${checkout.text.slice(-42)}"; ` +
			`the same files with bin/comm.mjs pushed 60 s past STATUS.md -> ${LV[outrun]} (POSITIVE ` +
			`CONTROL: if this is not warn the row has stopped reading mtimes at all)`)
	}

	// AN UNREADABLE STATUS.md IS SAID, NEVER A CRASH (stamps CHECK-fix1 N8). Before the fix a bare readFileSync in row 4 threw
	// EACCES out of the whole boot: no JSON, so `run()` gave no rows at all - which is what this arm reddens on: leg 1 prints
	// `mode 000 -> absent named=false` (mutant read-bare), and the control below is then not judged (it needs rows to ack).
	// FOUR LEGS (reviews 1-3): the readable file (the row control: its row must not say UNREADABLE); mode 000 (EACCES) with a close that
	// acks every non-green row and must still refuse; a link into a mode-000 directory (a path test calls it absent; chmod cannot help;
	// archive and budget must not say missing); a directory as STATUS.md (EISDIR, no chmod text). Fixtures are made in node and undone
	// to the SAVED mode. A leg is NOT ARMED when its fixture does not produce its code or the leg throws; the line says which, per leg
	// (`setup threw`, `reads (root?)` - as root a mode-000 file still reads -, `<got> (want <want>)`, `<want>, then threw`), and NOT
	// ARMED is red, never passed, printed IN FRONT of the full detail, never instead of it (CHECK-fix3 N2).
	// Leg 1's variable is the file's mode; the close it runs is the refusal. THE CONTROL (its own labelled conjunct, `controlOk`, judged
	// only when leg 1's full boot returned rows): with the SAME literal acks and STATUS.md readable, with its mtime moved to now, a close must
	// exit 0 and record; then the mtime, the mode and `.boot-state.json` (byte for byte) are put back. Without it a refusal would be
	// indistinguishable from an unacked row. The control still writes `.git/index`, `.git/leak-check-clean` and STATUS.md's ctime (not restorable).
	// Its label names the part that failed (CHECK-fix3 S1): the state unread, a close not taken back, or no close (the refusal proves nothing).
	if (selected("status: an unreadable STATUS.md is said, not a crash")) {
		const sp = join(pkg, "STATUS.md"), side = sp + ".aside", statePath = join(pkg, ".boot-state.json")
		const mode = statSync(sp).mode & 0o7777   // N5: restore THIS, not a literal
		const ctl = rowOf(run(true), "status")
		const probe = () => { try { readFileSync(sp); return "" } catch (e) { return (e && e.code) || String(e) } }
		// N4: an unreadable or unparseable state is "ERR", never "none": an absent file or key is "none", and "ERR" on either side makes the leg NOT ARMED.
		const lastClose = () => {
			let t
			try { t = readFileSync(statePath, "utf8") } catch (e) { return e && e.code === "ENOENT" ? "none" : `ERR:${(e && e.code) || e}` }
			try { return JSON.stringify(JSON.parse(t).lastClose) ?? "none" } catch { return "ERR:parse" }
		}
		const closeOf = (args = []) => spawnSync(process.execPath, [SELFFILE, "--close", ...args, "--root", pkg, "--field", tmp], { encoding: "utf8" })
		// Every row of the field scan: `field:<project>` for each project (this fixture holds one, `proj`), and the bare `field` only when the scan is blind or finds none.
		const fieldRows = (res) => { const f = res.rows.filter((x) => x.label === "field" || String(x.label).startsWith("field:")); return { n: f.length, text: f.map((x) => x.text).join(" | ") } }
		const quiet = (f) => { try { f() } catch {} }
		// One leg = one way for the read to fail. `want` is the code the fixture must really produce, else NOT ARMED (said, never passed).
		// A setup that throws is NOT ARMED for this leg (r.err), never an abort of the run; `undo` takes back only what its setup did (N2).
		const leg = (want, setup, undo, during = null) => {
			const r = { want, armed: false, probed: false, booted: false, got: "", err: "", row: { level: -1, text: "" }, rows: {}, out: "", extra: null }
			try {
				setup(); r.got = probe(); r.probed = true; r.armed = r.got === want
				if (r.armed) {
					const res = run(true); r.booted = true; r.row = rowOf(res, "status"); r.rows = { archive: rowOf(res, "archive"), budget: rowOf(res, "budget"), field: fieldRows(res) }
					r.out = closeOf().stdout || ""; if (during) r.extra = during()
				}
			} catch (e) { r.err = String((e && e.message) || e); r.armed = false } finally { undo() }
			return r
		}
		// N2: the mode-000 directory lives in a scratch folder of its OWN, restored to 700 after leg 2 and after all legs. A kill DURING leg 2
		// leaves it at 000 and neither `rm -rf` nor rmSync can remove it: `chmod -R u+rwx <lockHome>/comm-status-lock` first, then remove it.
		// boot-reads-why (CHECK-fix2 N5): NOT inside `tmp`, which is the `--field` of every boot here - the field scan named the 000 folder
		// as one that "could not be looked into" (a `field` WARN) in leg 2's boots. Kept out in the ARM; the product still names such a folder.
		const lockHome = mkdtempSync(join(tmpdir(), "comm-boot-lock-")), lock = join(lockHome, "comm-status-lock"); mkdirSync(lock, { recursive: true })
		const asideOn = () => renameSync(sp, side), asideOff = () => renameSync(side, sp)
		// 1. the file itself at mode 000 (EACCES). While it is armed: a close with EVERY non-green row acked, as literal argv, must still refuse (S2),
		// and the SAME acks with STATUS.md readable must close (the positive control: the refusal then comes from the read, not from a missing ack).
		const eacces = leg("EACCES", () => chmodSync(sp, 0o000), () => quiet(() => chmodSync(sp, mode)), () => {
			const full = runAt(pkg, false), acked = full.rows.filter((x) => x.label && x.label !== "close" && x.level !== OK).map((x) => x.label)
			const argv = acked.flatMap((l) => ["--ack", `${l}=held by the arm`])
			const before = lastClose()
			const c = closeOf(argv)
			const after = lastClose()
			// the control: same argv, readable. STATUS.md's mtime is moved past any recorded close, then everything is put back byte for byte.
			let saved = null; try { saved = readFileSync(statePath) } catch {}
			const stat0 = statSync(sp), ctl2 = { status: -1, out: "", changed: false, back: false }
			try {
				chmodSync(sp, mode); const now = new Date(); utimesSync(sp, now, now)
				const k = closeOf(argv); ctl2.status = k.status; ctl2.out = k.stdout || ""; ctl2.changed = lastClose() !== after
			} finally {
				quiet(() => chmodSync(sp, 0o000))
				quiet(() => utimesSync(sp, stat0.atime, stat0.mtime))
				quiet(() => { if (saved) writeFileSync(statePath, saved); else rmSync(statePath, { force: true }) })
				ctl2.back = lastClose() === after && (saved === null || readFileSync(statePath).equals(saved))
			}
			return { acked, nrows: full.rows.length, before, after, status: c.status, out: c.stdout || "", ctl2 }
		})
		const modeBack = (statSync(sp).mode & 0o7777) === mode
		// 2. a link into a mode-000 directory (EACCES through the path): a path test says "absent" here (S1), and chmod cannot help (CHECK-fix1 S1).
		const target = join(lock, "real.md")
		let aside2 = false, link2 = false
		const linked = leg("EACCES", () => { writeFileSync(target, "# STATUS\n"); asideOn(); aside2 = true; symlinkSync(target, sp); link2 = true; chmodSync(lock, 0o000) },
			() => { quiet(() => chmodSync(lock, 0o700)); if (link2) quiet(() => rmSync(sp, { force: true })); if (aside2) quiet(asideOff) })
		// 3. a directory where the file should be (EISDIR): no read bit to restore, so no chmod anywhere (S3).
		let aside3 = false, dir3 = false
		const isdir = leg("EISDIR", () => { asideOn(); aside3 = true; mkdirSync(sp); dir3 = true },
			() => { if (dir3) quiet(() => rmSync(sp, { recursive: true, force: true })); if (aside3) quiet(asideOff) })
		quiet(() => chmodSync(lock, 0o700)); quiet(() => rmSync(lockHome, { recursive: true, force: true }))
		// N2: after every leg STATUS.md reads again, with the mode it had.
		const intact = probe() === "" && (statSync(sp).mode & 0o7777) === mode
		// boot-reads-why (CHECK-fix4 N1): `namesCode` is what the ROW said; `named` (the verdict's conjunct) also needs the leg armed. The detail prints the first.
		const namesCode = (r, code) => r.booted && r.row.level === RED && r.row.text.includes(`is here and UNREADABLE (${code})`)
		const named = (r, code) => r.armed && namesCode(r, code)
		const said = (r, code) => r.out.includes(`NOT CLOSED - STATUS.md cannot be read (${code})`) && !/carries no `## ▶ NEXT`/.test(r.out)
		const chmodIn = (r) => /chmod/.test(r.row.text) || /chmod/.test(r.out)
		const namei = (r) => /namei -l STATUS\.md/.test(r.row.text) && /namei -l STATUS\.md/.test(r.out)
		// S3: for the link, the rows that run BEFORE the status row say the file is there and unreachable, not missing / do not exist.
		const archiveOk = linked.armed && /STATUS\.md unreadable \(EACCES\)/.test(linked.rows.archive.text) && !/STATUS\.md missing/.test(linked.rows.archive.text)
		const budgetOk = linked.armed && /STATUS\.md \(EACCES\), which are here and cannot be read/.test(linked.rows.budget.text) && !/STATUS\.md[^-]*do not exist/.test(linked.rows.budget.text)
		// boot-reads-why (CHECK-fix2 N5): the arm's own lock folder must not be a second variable in leg 2's world - no row of the field scan names it.
		// Until 2026-12-20 this read the bare `field` label, which this fixture never prints: false on good code, found by its first run.
		// boot-greens (CHECK-fix6 N1, N4): "a field row exists" is not "the field was scanned" - with the field root closed, or three other closed folders named first, the lock folder is not in the
		// row and the row still exists - so a row that says "could not be looked into" is no clear field either; and a red prints the row's words, not only its count.
		const fieldClear = linked.booted && linked.rows.field.n > 0 && !/comm-status-lock|could not be looked into/.test(linked.rows.field.text)   // N8: a field row must EXIST, else "" would pass
		const x = eacces.extra || { acked: [], nrows: 0, before: "?", after: "?", status: -1, out: "", ctl2: { status: -1, out: "", changed: false, back: false } }
		const k = x.ctl2
		const errs = [x.before, x.after].some((v) => String(v).startsWith("ERR"))
		const control = eacces.armed && !errs && k.status === 0 && /✓ CLOSED/.test(k.out) && k.changed && k.back
		const refused = eacces.armed && x.acked.includes("status") && x.status !== 0 && x.after === x.before && !/✓ CLOSED/.test(x.out) && /NOT CLOSED - STATUS\.md cannot be read/.test(x.out)
		// S1 (CHECK-fix2): the control is its own conjunct, judged only when leg 1's full boot returned rows (no rows = the original crash:
		// the legs' own conjuncts say so, and the line must show them). The disjunct picks the LABEL, never the verdict (CHECK-fix3 N3):
		// with no rows nothing is acked, so `refused` (which needs "status" acked) is red anyway.
		const armed = eacces.armed && linked.armed && isdir.armed
		const controlOk = x.nrows === 0 || control
		// CHECK-fix3 N2: what each leg's fixture did, in words that are true for that leg.
		const lvOf = (r) => r.booted ? LV[r.row.level] : "not run"   // a leg whose boot never ran has no row to call absent
		const legSaid = (r) => !r.probed ? `setup threw: ${r.err}` : r.got === "" ? "reads (root?)" : r.got !== r.want ? `${r.got} (want ${r.want})` : r.err ? `${r.got}, then threw: ${r.err}` : r.got
		// CHECK-fix3 S1: the label names the part of the control that failed.
		const closedNotBack = k.status === 0 && /✓ CLOSED/.test(k.out) && k.changed && !k.back
		const ctlSaid = x.nrows === 0 ? "not judged (leg 1's full boot returned no rows)" : control ? "ok"
			: errs ? `FAILED: the state could not be read (${x.before} / ${x.after})`
			: closedNotBack ? "FAILED: it closed, but its close was not taken back out of .boot-state.json (every later arm sees it)"
			: "FAILED: it did not close, or closed without recording (the refusal above proves nothing)"
		ran--; assert("status: an unreadable STATUS.md is said, not a crash",
			armed && controlOk && ctl.level !== -1 && !/UNREADABLE/.test(ctl.text) && named(eacces, "EACCES") && said(eacces, "EACCES") &&
			/chmod u\+r STATUS\.md/.test(eacces.row.text) && /chmod u\+r STATUS\.md/.test(eacces.out) && modeBack && refused &&
			named(linked, "EACCES") && said(linked, "EACCES") && !chmodIn(linked) && namei(linked) && archiveOk && budgetOk && fieldClear &&
			named(isdir, "EISDIR") && said(isdir, "EISDIR") && !chmodIn(isdir) && namei(isdir) && intact,
			(!armed ? `NOT ARMED (red, never passed): mode 000 -> ${legSaid(eacces)}, link into mode-000 dir -> ${legSaid(linked)}, directory -> ${legSaid(isdir)}; ` : "") +
				  `readable (control) -> ${LV[ctl.level]} "${ctl.text.slice(0, 40)}"; mode 000 -> ${lvOf(eacces)} named=${namesCode(eacces, "EACCES")} ` +
				  `closeNamesRead=${said(eacces, "EACCES")} chmodNamed=${/chmod u\+r STATUS\.md/.test(eacces.row.text) && /chmod u\+r STATUS\.md/.test(eacces.out)} modeBack=${modeBack}; ` +
				  // Leg 1 returned nothing: the default `x` is not a measurement, so none of its values is printed (fix 4's own run, during-throws).
				  (!eacces.extra ? `all-acked close and CONTROL: ${eacces.err ? "none returned (leg 1 threw - see NOT ARMED)" : "not run (leg 1 not armed)"}; `
				  : `all-acked close(${x.acked.length} acked: ${x.acked.join(",")}): exit=${x.status} lastCloseUnchanged=${x.after === x.before} refused=${refused}; ` +
				    `CONTROL ${ctlSaid}: same acks readable exit=${k.status} recorded=${k.changed} stateBack=${k.back}; `) +
				  `link: ${lvOf(linked)} named=${namesCode(linked, "EACCES")} closeNamesRead=${said(linked, "EACCES")} chmodTextAnywhere=${chmodIn(linked)} namei=${namei(linked)} archiveOk=${archiveOk} budgetOk=${budgetOk} fieldClear=${fieldClear} (${linked.rows.field?.n ?? 0} field row(s)${fieldClear ? "" : `: "${String(linked.rows.field?.text ?? "").slice(0, 200)}"`}); ` +
				  `dir: ${lvOf(isdir)} named=${namesCode(isdir, "EISDIR")} closeNamesRead=${said(isdir, "EISDIR")} chmodTextAnywhere=${chmodIn(isdir)} namei=${namei(isdir)}; intact=${intact}`)
	}

	// BOOT'S READS SAY WHY A FILE COULD NOT BE READ (boot-reads-why, 2026-12-19; LESSONS form D). The points left by `exchange/status-unreadable/`,
	// three of them here (the labels and the lock folder are in the arm above): (1) an unreadable CLAUDE.md is not "no marker"; (2) a FIFO where a
	// document should be does not hang boot (a hard timeout: the red case IS the hang); (3) `leak` does not read "clean" when a tracked file was not
	// read, and a commit (`--staged`, which reads the INDEX) is not touched by it - nor is a file git says is deleted, nor a gitlink.
	// FIX 1 (REVIEW-1): the leak legs ask for the scanner's EXACT clean answer (a crashed scan or "NOT ARMED" must not pass for it); a staged gitlink
	// commits and an unread staged blob is refused; "gone" is git's word (a name that is not UTF-8, a hand run from a subfolder, a parent that became
	// a file); a symlink is read as its text; a hit beside unread files says so; the mark is written for a clean history; FIFOs at CHANGELOG.md, FIELDS.json
	// and test/attack.mjs (the fingerprint's and the gate reads' file) do not hang boot.
	// ONE VARIABLE per leg, each against a control that differs only in it. The fixture is put back after every leg. A leg that cannot run says COULD NOT
	// RUN with its reason, and that is RED, never a pass: as root a mode-000 file reads, without `mkfifo` (or when it fails) there is no FIFO.
	if (selected("reads: boot says why a file could not be read, and never hangs")) {
		const sp = join(pkg, "STATUS.md"), cm = join(pkg, "CLAUDE.md"), un = join(pkg, "UNREAD.txt"), gone = join(pkg, "GONE.txt")
		const quiet = (f) => { try { f() } catch {} }
		const isRoot = process.getuid?.() === 0
		const fifoOk = spawnSync("mkfifo", ["--version"], { encoding: "utf8" }).status === 0
		// A boot KILLED at its limit is a hang, said as one: 45 s for a fast boot (~4 s; boot gives `leak` 30 s, so a leak-only regression is seen as
		// the row's FAILED, not as a hang of the whole boot), 120 s for a close. SIGKILL: a blocked open() on a FIFO may not take a polite signal.
		// The synthetic word list is always set, so `leak` runs on the fixture whatever the machine's own list is.
		const timed = (args, env, ms = 45000) => {
			const r = spawnSync(process.execPath, [SELFFILE, ...args, "--root", pkg, "--field", tmp], { encoding: "utf8", timeout: ms, killSignal: "SIGKILL", env: { ...process.env, ...(env || {}) } })
			let res = null; try { res = JSON.parse(r.stdout) } catch {}
			return { hung: !!(r.error && r.error.code === "ETIMEDOUT"), res: res || { rows: [] }, out: (r.stdout || "") + (r.stderr || ""), status: r.status }
		}
		// A reader still blocked on a FIFO (the red case leaves one: a killed boot's child) is released by opening it read-write, which never blocks.
		const release = (f) => quiet(() => closeSync(openSync(f, fsConstants.O_RDWR)))
		let mkfifoWhy = ""
		const mkfifo = (f) => { const r = spawnSync("mkfifo", [f], { encoding: "utf8" }); if (r.status !== 0) mkfifoWhy = `mkfifo ${basename(f)} exit ${r.status}: ${(r.stderr || r.error || "").toString().trim().slice(0, 80)}`; return r.status === 0 }
		// `f` becomes a FIFO for `body`, then is put back (a file that was there is moved aside and renamed back; one that was not is removed).
		const withFifo = (f, body) => {
			const aside = existsSync(f) ? f + ".aside" : null
			if (aside) renameSync(f, aside)
			try { return mkfifo(f) ? body() : null }
			finally { release(f); quiet(() => rmSync(f, { force: true })); if (aside) renameSync(aside, f) }
		}
		const saidOf = (g, label) => g.res.rows.find((x) => x.label === label) || { level: -1, text: "", causes: [] }
		// the synthetic word, built, never written (this file is itself scanned): a list that arms the `leak` row for the fixture only
		const W = ["zq", "reads", "word"].join("")
		const listP = join(tmp, "reads-why-words"); writeFileSync(listP, W + "\n")
		// The limit on `install --check` is boot's own constant (CHECK_MS, 5 s) in every boot of this arm (CHECK-fix3 S2: the arm shortened it to 2 s through the environment,
		// three times the slowest check measured under load, and no leg tested the default). The leg whose .claude/settings.json is a FIFO waits the real 5 s once.
		const env = { CLAUDE_COMM_PRIVATE_WORDS: listP }
		// git2 returns the whole result (its exit code in `.status`); `inIndex` and `mustStage` are how a leg PROVES its state was put in place (CHECK-fix1 N3): a git
		// that failed to stage the name would otherwise leave the scanner a clean tree and the leg a pass.
		const git2 = (...a) => spawnSync("git", a, { cwd: pkg, encoding: "utf8" })
		const inIndex = (name) => (spawnSync("git", ["--literal-pathspecs", "ls-files", "-s", "--", name], { cwd: pkg, encoding: "utf8" }).stdout || "").trim() !== ""
		const mustStage = (name, r) => { if (!inIndex(name)) throw new Error(`NOT ARMED: ${name} is not in the index${r ? ` (git exit ${r.status}: ${String(r.stderr || "").trim().slice(0, 60)})` : ""}`) }
		const lcP = join(pkg, "bin", "leak-check.mjs")
		// the scanner itself, as the hooks and the row run it: { status, out }
		const lc = (args, cwd = pkg, e2 = env) => { const r = spawnSync(process.execPath, [lcP, ...args], { cwd, encoding: "utf8", timeout: 20000, killSignal: "SIGKILL", env: { ...process.env, ...e2 } }); return { status: r.status, out: (r.stdout || "") + (r.stderr || "") } }
		const modeCm = statSync(cm).mode & 0o7777
		const res = { threw: [] }
		// a leg that throws is NOT ARMED for itself (said), never an abort of the legs after it
		const L = (k, f) => { try { res[k] = f() } catch (e) { res.threw.push(`${k}: ${String((e && e.message) || e).slice(0, 80)}`) } }
		// a state put in place, measured, and ALWAYS taken back out
		const at = (setup, measure, undo) => { try { setup(); return measure() } finally { quiet(undo) } }
		// as `at`, but an undo that fails is THROWN (boot-greens fix 1 N6): the state would be left in place for every leg after it, in silence
		const loud = (setup, measure, undo) => { try { setup(); return measure() } finally { undo() } }
		const tracked = (f, text = "plain\n") => { writeFileSync(join(pkg, f), text); mustStage(f, git2("add", f)) }
		const untrack = (f) => { git2("rm", "-q", "--cached", "-r", "-f", f); quiet(() => rmSync(join(pkg, f), { recursive: true, force: true })) }
		const rowIn = saidOf
		const cleanRow = (r) => !!r && r.level !== -1 && /^clean|^no private word in/.test(r.text) && !(r.causes || []).some((c) => ["failed", "unarmed", "unread", "found"].includes(c))
		const cleanScan = (r) => !!r && r.status === 0 && /nothing matched/.test(r.out)

		// 1. CLAUDE.md. Control: readable. The same row with the marker REMOVED (readable) must still say "no marker": the text follows the cause.
		// the control boot also counts the field rows that say "did not answer": none, with every file a file (the control of `cfgFifo`),
		// and keeps its `tree` row: with `.git/info/exclude` a file, `git status` answers (the control of `statusFifo`, CHECK-fix4 N1)
		L("cmCtl", () => { const g = timed(["--json", "--fast"], env); res.ctlUnanswered = g.res.rows.filter((x) => /^field:/.test(x.label || "") && /did not answer/.test(x.text || "")).length; res.ctlTree = rowIn(g, "tree"); res.ctlField = rowIn(g, "field:proj"); return rowIn(g, "budget") })
		if (!isRoot) L("cm000", () => at(() => chmodSync(cm, 0o000), () => rowIn(timed(["--json", "--fast"], env), "budget"), () => chmodSync(cm, modeCm)))
		L("cmNoMarker", () => { const orig = readFileSync(cm, "utf8"); return at(() => writeFileSync(cm, orig.replace(/<!--\s*boot-tier0:[^>]*-->/, "")), () => rowIn(timed(["--json", "--fast"], env), "budget"), () => writeFileSync(cm, orig)) })
		// 1b. A BOOT DOES NOT WRITE THE INDEX of the repo it reports on (CHECK-fix4 S1). The state: STATUS.md's mtime later than its last commit and its bytes those of
		// HEAD, so the index's cached stat is out of date. There the `stamps` row's `git diff --quiet HEAD -- STATUS.md` took `.git/index.lock` and rewrote the index, and
		// before fix 4 the `tree` row's `status` did. Measured on the index itself: same inode, same mtime, same bytes after the boot. THE POSITIVE CONTROL is asked by the
		// leg once the boot has left the index alone: the same diff WITHOUT the setting (one variable) must rewrite it - else nothing here could have shown a write.
		L("idxKept", () => {
			const ix = join(pkg, ".git", "index"), snap = () => { const s = statSync(ix); return `${s.ino} ${s.mtimeMs} ${sha(ix)}` }
			// 2 s AHEAD, not "now": this git compares whole seconds (measured: an mtime moved inside the second the index cached is no change to it, and the control
			// below then has nothing to rewrite - NOT ARMED on a fixture built in that same second).
			const st0 = statSync(sp), later = new Date(Date.now() + 2000)
			try {
				utimesSync(sp, later, later)
				const t = parseInt(git2("log", "-1", "--format=%ct", "--", "STATUS.md").stdout, 10) * 1000
				if (!(t > 0) || t >= statSync(sp).mtimeMs) throw new Error(`NOT ARMED: STATUS.md's mtime is not later than its last commit (${t}): boot would not ask the diff`)
				const before = snap(), g = timed(["--json", "--fast"], env), kept = snap() === before
				if (kept) {
					const ctl = git2("diff", "--quiet", "HEAD", "--", "STATUS.md")
					if (ctl.status !== 0 || snap() === before) throw new Error(`NOT ARMED: the same diff without the setting ${ctl.status !== 0 ? `exited ${ctl.status} (STATUS.md is not HEAD's)` : "did not rewrite the index either"}`)
				}
				// and that boot did print the two rows whose git calls could write: a boot that died before them would leave the index alone too
				return { hung: g.hung, kept, asked: ["tree", "stamps"].every((l) => g.res.rows.some((x) => x.label === l)) }
			} finally { quiet(() => utimesSync(sp, st0.atime, st0.mtime)) }
		})
		// 1c. BOOT'S GREENS THAT WERE NOT READ (boot-greens; CHECK-fix5 S1-S4). One leg per point; in each the state is the ONE variable and the control is the same boot without it.
		// The control for the three field legs is `cmCtl`'s own `field:proj` row (`res.ctlField`: the same fixture, nothing moved), and the S4 leg runs its own control boot.
		// A shim dir holds a `node` that fails only `comm.mjs who` (exit 7, at once) and a `git` that refuses only `diff --quiet HEAD -- STATUS.md` (exit 129): PATH is the variable.
		const shimDir = join(tmp, "reads-shim"), realGit = (spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout || "").trim()
		mkdirSync(shimDir, { recursive: true })
		writeFileSync(join(shimDir, "node"), `#!/bin/sh\ncase "$*" in *comm.mjs\\ who*) exit 7;; esac\nexec '${process.execPath}' "$@"\n`, { mode: 0o755 })
		writeFileSync(join(shimDir, "git"), `#!/bin/sh\ncase "$*" in *diff*--quiet*HEAD*STATUS.md*) exit 129;; esac\nexec '${realGit}' "$@"\n`, { mode: 0o755 })
		const shimEnv = { ...env, PATH: `${shimDir}:${process.env.PATH}` }
		// fix 1 S5 and S2: two more `git` shims, one dir each (PATH is the variable): a `diff` KILLED by a signal at once (`kill -TERM $$`: spawnSync gives status null, no wait - the state of a git that hit its limit),
		// and a `log` refused with git's own words for a broken repository (exit 128, fix 2 S2: a shim that prints nothing never reaches the code that reads them). Each lets every other git call through to the real one.
		const gitShim = (name, line) => { const d = join(tmp, name); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "git"), `#!/bin/sh\ncase "$*" in ${line} esac\nexec '${realGit}' "$@"\n`, { mode: 0o755 }); return { ...env, PATH: `${d}:${process.env.PATH}` } }
		const killEnv = gitShim("reads-shim-kill", "*diff*--quiet*HEAD*STATUS.md*) kill -TERM $$;;"), logEnv = gitShim("reads-shim-log", "*log*-1*--format=%ct*STATUS.md*) echo 'fatal: not a git repository (or any of the parent directories): .git' >&2; exit 128;;")
		const noCommitEnv = gitShim("reads-shim-nocommit", "*log*-1*--format=%ct*STATUS.md*) echo \"fatal: your current branch 'main' does not have any commits yet\" >&2; exit 128;;")
		const fieldProj = (g) => ({ hung: g.hung, row: rowIn(g, "field:proj"), rows: g.res.rows.filter((x) => x.label === "field:proj"), commRows: g.res.rows.filter((x) => x.label === "field:reads-commlink"), labels: g.res.rows.map((x) => x.label).filter((l) => /^field:/.test(l || "")) })
		// S1: an agent's inbox at mode 000, and the whole `.comm/inbox` at mode 000: each was "0 pending", green. The mode is the variable.
		if (!isRoot) L("inboxUnread", () => {
			const ib = join(proj, ".comm", "inbox"), ag = join(ib, "app"), made = !existsSync(ag)
			if (made) mkdirSync(ag, { recursive: true })
			const mAg = statSync(ag).mode & 0o7777, mIb = statSync(ib).mode & 0o7777
			// fix 1 S1 and S3: the states that put an undo of their own are LOUD (`loud`: an undo that fails is thrown, the leg then says NOT ARMED - as `cfgStale`'s comment says), `at`'s is quiet.
			// The control (`ctl2`) is an untold letter for `leader` (box after `app`) and a stray FILE in the inbox: it must say exactly `stranded-untold:leader/m1`, nothing about an inbox
			// (the stray file keeps the ENOTDIR silence in the control). Then ONE variable each: a letter of `app` that is a link to nothing (gone: still exactly the control's row); a
			// letter of `app` that refuses its stat (`app` at 0644) beside a box that is a link to nothing (named `app` and `ghost`, never `.comm/inbox`; `leader`'s letter still counted);
			// and the whole `.comm/inbox` a link to nothing.
			const lead = join(ib, "leader"), leadMade = !existsSync(lead), m1 = join(lead, "m1.json"), stray = join(ib, ".stray")
			if (leadMade) mkdirSync(lead, { recursive: true })
			try {
				const agent = at(() => chmodSync(ag, 0o000), () => fieldProj(timed(["--json", "--fast"], env)), () => chmodSync(ag, mAg))
				const whole = at(() => chmodSync(ib, 0o000), () => fieldProj(timed(["--json", "--fast"], env)), () => chmodSync(ib, mIb))
				writeFileSync(m1, JSON.stringify({ id: "m1", to: "leader" })); writeFileSync(stray, "x")
				const ctl2 = fieldProj(timed(["--json", "--fast"], env))
				const gone = loud(() => symlinkSync(join(tmp, "reads-no-such-letter"), join(ag, "gone.json")), () => fieldProj(timed(["--json", "--fast"], env)), () => rmSync(join(ag, "gone.json"), { force: true }))
				const stat = loud(() => { writeFileSync(join(ag, "m0.json"), "{}"); symlinkSync(join(tmp, "reads-no-such-box"), join(ib, "ghost")); chmodSync(ag, 0o644) }, () => fieldProj(timed(["--json", "--fast"], env)),
					() => { chmodSync(ag, mAg); rmSync(join(ib, "ghost"), { force: true }); rmSync(join(ag, "m0.json"), { force: true }) })
				const wholeLink = loud(() => { renameSync(ib, ib + ".aside"); symlinkSync(join(tmp, "reads-no-such-inbox"), ib) }, () => fieldProj(timed(["--json", "--fast"], env)), () => { rmSync(ib, { force: true }); renameSync(ib + ".aside", ib) })
				return { agent, whole, ctl2, gone, stat, wholeLink }
			} finally { quiet(() => rmSync(stray, { force: true })); quiet(() => rmSync(m1, { force: true })); if (leadMade) quiet(() => rmSync(lead, { recursive: true, force: true })); if (made) quiet(() => rmSync(ag, { recursive: true, force: true })) }
		})
		// S2: the project's config.json a DANGLING LINK, and its `.comm` at mode 000: each had NO ROW. And the control that keeps it quiet: a folder with no `.comm`, and a `.comm` with no
		// config.json, stand in the same field in the same boots and have no row.
		if (!isRoot) L("cfgGone", () => {
			const cm = join(proj, ".comm"), c = join(cm, "config.json"), bare = join(tmp, "reads-bare"), nocomm = join(tmp, "reads-nocomm"), mCm = statSync(cm).mode & 0o7777
			mkdirSync(join(bare, ".comm"), { recursive: true }); mkdirSync(nocomm, { recursive: true })
			// fix 1 S3 (a `.comm` that is itself a link to nothing) rides in the same boots as two more folders: `reads-commlink` (its `.comm` leads nowhere: a row) and, the control, `reads-commok`
			// (its `.comm` is a link to a real folder with no config: no row, like `reads-bare`). Fix 1 N4: the dangling config beside an installed bus that is MISSING (`.comm/bin` moved aside: ENOENT
			// there is "nothing installed", not "not compared"): RED, with the bus's own cause beside ours. Every undo of these states is loud (N6).
			const cl = join(tmp, "reads-commlink"), okc = join(tmp, "reads-commok"), okReal = join(tmp, "reads-commok-real"), bin = join(cm, "bin")
			mkdirSync(okReal, { recursive: true }); mkdirSync(okc, { recursive: true })
			try {
				mkdirSync(cl, { recursive: true }); symlinkSync(join(tmp, "reads-no-such-comm"), join(cl, ".comm")); symlinkSync(okReal, join(okc, ".comm"))
				const link = loud(() => { renameSync(c, c + ".aside"); symlinkSync(join(tmp, "reads-no-such-config"), c) }, () => fieldProj(timed(["--json", "--fast"], env)), () => { rmSync(c, { force: true }); renameSync(c + ".aside", c) })
				const closed = at(() => chmodSync(cm, 0o000), () => fieldProj(timed(["--json", "--fast"], env)), () => chmodSync(cm, mCm))
				const noBus = loud(() => { renameSync(c, c + ".aside"); symlinkSync(join(tmp, "reads-no-such-config"), c); renameSync(bin, bin + ".aside") }, () => fieldProj(timed(["--json", "--fast"], env)),
					() => { rmSync(c, { force: true }); renameSync(c + ".aside", c); renameSync(bin + ".aside", bin) })
				return { link, closed, noBus }
			} finally { for (const d of [bare, nocomm, cl, okc, okReal]) quiet(() => rmSync(d, { recursive: true, force: true })) }
		})
		// S3: `comm who` with no answer and no letter counted: said, with its own cause; and beside a STALE bus, ONE row with both causes. PATH is the variable.
		L("whoSilent", () => {
			const red = fieldProj(timed(["--json", "--fast"], shimEnv))
			const [stale, current] = swap(fieldBus, (x) => `${x}\n// stale\n`); stale()
			try { return { red, stale: fieldProj(timed(["--json", "--fast"], shimEnv)) } } finally { current() }
		})
		// fix 1 N4: the `!pending` half. The same refused `comm who` with ONE letter waiting in `app`: the old words and `bus-unasked` stay, and the second sentence (`who-unanswered`) is not added.
		L("whoPending", () => {
			const lt = join(proj, ".comm", "inbox", "app", "0001-w.json"), made = !existsSync(join(proj, ".comm", "inbox", "app"))
			if (made) mkdirSync(join(proj, ".comm", "inbox", "app"), { recursive: true })
			try { writeFileSync(lt, JSON.stringify({ id: "0001-w", to: "app" })); return fieldProj(timed(["--json", "--fast"], shimEnv)) }
			finally { rmSync(lt, { force: true }); if (made) quiet(() => rmSync(join(proj, ".comm", "inbox", "app"), { recursive: true, force: true })) }
		})
		// S4: `git diff` of STATUS.md with no answer, where the control's answers: the stamp ahead of the COMMIT's time (not of the mtime) is seen by the control and, without this guard,
		// was green in the red case. STATUS.md is committed at 12:34:56 with a stamp of 12h35 and its mtime is put at 12:50 (the idiom of the arm "stamps: STATUS.md's last commit
		// bounds its write time"); the tree goes back to the fixture's commit and the mtime to its own.
		L("stampsGit", () => {
			const dg = join(pkg, ".git"), deadLink = (p) => loud(() => symlinkSync(join(tmp, "reads-no-such-git"), p), () => timed(["--stamps"], env), () => unlinkSync(p))
			const cdate = "2026-12-20 12:34:56", later = new Date(2026, 11, 20, 12, 50, 0), st0 = statSync(sp), stampsOf = (g) => ({ hung: g.hung, row: rowIn(g, "stamps") })
			try {
				writeFileSync(sp, "# status\n\n## ▶ NEXT\n\n**▶ 2026-12-20 12h35 (relay).** do this first\n"); git2("add", "STATUS.md")
				execFileSync("git", ["commit", "-qm", "reads arm: stamps", "--", "STATUS.md"], { cwd: pkg, stdio: "ignore", env: { ...process.env, GIT_COMMITTER_DATE: cdate, GIT_AUTHOR_DATE: cdate } })
				utimesSync(sp, later, later)
				// fix 1 S5 (the diff KILLED, no wait) and S2 (the `log` refused): two more boots, the same commit and mtime, PATH the variable
				return { ctl: stampsOf(timed(["--json", "--fast"], env)), red: stampsOf(timed(["--json", "--fast"], shimEnv)), killed: stampsOf(timed(["--json", "--fast"], killEnv)), logRefused: stampsOf(timed(["--json", "--fast"], logEnv)),
					// fix 1 S4: the listing `--stamps` (the second reader of the same scan) prints what the row says, the control's the same line without it
					listCtl: timed(["--stamps"], env), listRed: timed(["--stamps"], shimEnv),
					// fix 2, the real git, four listings and no boot: `.git` moved aside is the base state (no repository: quiet); then a `.git` that is a link to nothing, here and one
					// folder up (git says "not a git repository" for each, and neither is "there is none"); last, the words of a repository with no commit (quiet)
					...loud(() => renameSync(dg, dg + ".aside"), () => ({ listNone: timed(["--stamps"], env), listLink: deadLink(dg), listAbove: deadLink(join(dirname(pkg), ".git")) }), () => renameSync(dg + ".aside", dg)),
					listNoCommit: timed(["--stamps"], noCommitEnv) }
			} finally {
				// fix 1 N6: the reset is read (the older arm's `g` throws); a failed one leaves the commit in the fixture for every later leg
				const rs = git2("reset", "-q", "--hard", baseSha); quiet(() => utimesSync(sp, st0.atime, st0.mtime))
				if (rs.status !== 0) throw new Error(`NOT UNDONE: git reset --hard ${baseSha.slice(0, 7)} exit ${rs.status}: ${String(rs.stderr || "").trim().slice(0, 80)}`)
			}
		})
		if (fifoOk) {
			L("cmFifo", () => withFifo(cm, () => { const g = timed(["--json", "--fast"], env); return { hung: g.hung, row: rowIn(g, "budget") } }))
			// 2. STATUS.md as a FIFO: the boot and the close both return, and both say what it is; and `leak` says the tracked file was not read.
			L("stFifo", () => withFifo(sp, () => {
				const g = timed(["--json", "--fast"], env), c = timed(["--close"], env, 120000), l = timed(["--json", "--fast"], env)
				return { boot: { hung: g.hung, row: rowIn(g, "status") }, close: { hung: c.hung, out: c.out }, leak: { hung: l.hung, row: rowIn(l, "leak") } }
			}))
			// 2b. the other documents boot reads on every start (S4): CHANGELOG.md (the newest release), FIELDS.json (the dormant list), test/attack.mjs (the
			// gate's fingerprint AND the `test/*.mjs` scan): all three FIFOs at once, one boot - a hang names no file, the mutant that unguards one does.
			// 2c. the word LIST as a FIFO (the scanner reads it for the `leak` row and every hook): NOT ARMED (exit 3) at once, never a wait
			L("listFifo", () => withFifo(join(tmp, "reads-why-fifo-words"), () => lc(["--tree"], pkg, { CLAUDE_COMM_PRIVATE_WORDS: join(tmp, "reads-why-fifo-words") })))
			// 2d. the FIELD PROJECT's config.json as a FIFO (CHECK-fix2 S1a): no child is asked about that project - boot returns at once, its row names config.json and what it is,
			// and NO row says "did not answer" (the limit is not what saved it). The limit has its own leg, `setFifo`.
			L("cfgFifo", () => withFifo(join(proj, ".comm", "config.json"), () => {
				const g = timed(["--json", "--fast"], env)
				return { hung: g.hung, rows: g.res.rows.filter((x) => x.label === "field:proj"), unanswered: g.res.rows.filter((x) => /did not answer/.test(x.text || "")).length }
			}))
			// 2d-bis. the same FIFO AND one installed bus file changed (CHECK-fix3 N2; ONE variable against `cfgFifo`: that file's bytes): comparing the installed bus asks no
			// child, so the row is RED and names the file and the bus's own cause - it was WARN with no word about the bus. `swap` and `fieldBus` are the two the arm
			// "field: the installed bus goes stale" uses. Neither undo here is quiet: a bus left stale, or a config.json that did not come back, would break later legs in silence.
			L("cfgStale", () => { const [stale, current] = swap(fieldBus, (s) => `${s}\n// stale\n`); stale()
				try { return withFifo(join(proj, ".comm", "config.json"), () => { const g = timed(["--json", "--fast"], env); return { hung: g.hung, rows: g.res.rows.filter((x) => x.label === "field:proj") } }) }
				finally { current() } })
			// 2d-ter. the same path a DIRECTORY (CHECK-fix3 N1; ONE variable against `cfgFifo`: what stands at the path): worded as a directory, nothing "would wait" on one,
			// and RED where the FIFO is WARN (CHECK-fix4 S2: the installer refuses a directory at once and main's row was RED there; only the FIFO's row is new).
			L("cfgDir", () => { const c = join(proj, ".comm", "config.json"); let made = false
				renameSync(c, c + ".aside")
				try { mkdirSync(c); made = true; const g = timed(["--json", "--fast"], env); return { hung: g.hung, rows: g.res.rows.filter((x) => x.label === "field:proj") } }
				finally { if (made) quiet(() => rmSync(c, { recursive: true, force: true })); renameSync(c + ".aside", c) } })
			// 2e. the limit itself (CHECK-fix1 B1, CHECK-fix2 S1b): the project's .claude/settings.json a FIFO blocks `install --check` (the leader measured it, killed at 3 s);
			// the row says it did not answer in CHECK_MS - boot's own 5 s, which nothing shortens (CHECK-fix3 S2: a default moved back to 15 s reddens this leg) -,
			// never drift, never "hooks in sync"
			L("setFifo", () => { mkdirSync(join(proj, ".claude"), { recursive: true }); return withFifo(join(proj, ".claude", "settings.json"), () => {
				const g = timed(["--json", "--fast"], env, 90000)
				return { hung: g.hung, rows: g.res.rows.filter((x) => x.label === "field:proj") }
			}) })
			// 2f. `.git/info/exclude` a FIFO: `git status` blocks (measured), `log` / `ls-files` return. The `tree` row must say the count is not known, in time (CHECK-fix2 S2).
			// AND boot leaves no `.git/index.lock` behind (CHECK-fix3 B1): fix 3 ended that `status` with SIGKILL, the lock it held stayed, and nothing could be staged in the
			// repo afterwards. Read once boot has returned and before the FIFO is released; a lock that is there is this leg's red, then it is taken out so the legs below can stage.
			L("statusFifo", () => withFifo(join(pkg, ".git", "info", "exclude"), () => {
				// CHECK-fix4 N2: a lock ALREADY there (an earlier boot of this arm, killed while one of its git calls held it) is taken out first and said on the arm's
				// line: it is not this boot's, and the red would blame the wrong one.
				const lockP = join(pkg, ".git", "index.lock"), lockBefore = existsSync(lockP)
				if (lockBefore) quiet(() => rmSync(lockP, { force: true }))
				const g = timed(["--json", "--fast"], env), lock = existsSync(lockP)
				if (lock) quiet(() => rmSync(lockP, { force: true }))
				return { hung: g.hung, row: rowIn(g, "tree"), lock, lockBefore }
			}))
			L("multiFifo", () => withFifo(join(pkg, "CHANGELOG.md"), () => withFifo(join(pkg, "FIELDS.json"), () => withFifo(join(pkg, "test", "attack.mjs"), () => {
				const g = timed(["--json", "--fast"], env); return { hung: g.hung, rows: g.res.rows.length, proj: rowIn(g, "field:proj"), unanswered: g.res.rows.filter((x) => /^field:/.test(x.label || "") && /did not answer/.test(x.text || "")).length }
			}))))
		}
		// 3. leak. Control: the list armed, nothing unreadable; the scanner's own exact clean answer as well (S3).
		L("lkCtl", () => rowIn(timed(["--json", "--fast"], env), "leak"))
		L("lkCtlDirect", () => lc(["--tree"]))
		if (!isRoot) {
			// a tracked file at mode 000: the row says it, the tree scan is exit 5, a commit's scan (the INDEX) is exit 0, a hit beside it exits 1 and says so,
			// and the history mark is written although the tree could not be read (N2)
			// CHECK-fix3 S1: the staging is these legs' setup, so it stands in an L() like every other. A git that refuses it (a lock left in `.git`: measured, exit 128)
			// reads NOT ARMED for them - `unread000` in "legs threw", the five measures below not run, so `lk000 lkStaged hitUnread mark` read false - where it threw out of
			// proveRed() and lost every later arm. The `finally` runs either way.
			try {
				L("unread000", () => { tracked("UNREAD.txt"); chmodSync(un, 0o000); return true })
				if (res.unread000) {
					L("lk000", () => rowIn(timed(["--json", "--fast"], env), "leak"))
					L("lkStaged", () => lc(["--staged"])); L("lkTree", () => lc(["--tree"]))
					L("hitUnread", () => at(() => tracked("HIT.txt", W + "\n"), () => ({ direct: lc(["--tree"]), row: rowIn(timed(["--json", "--fast"], env), "leak") }), () => untrack("HIT.txt")))
					L("mark", () => { const m = join(pkg, ".git", "leak-check-clean"); rmSync(m, { force: true }); const r = lc(["--all-cached"]); return { r, mark: existsSync(m) ? readFileSync(m, "utf8").split(" ")[0] : "", head: git2("rev-parse", "HEAD").stdout.trim() } })
				}
			} finally { quiet(() => chmodSync(un, 0o600)); untrack("UNREAD.txt") }
		}
		// a tracked file that is gone: the row is clean (S3: its words, no `failed`) and the scanner answers "nothing matched"
		L("lkGone", () => at(() => { tracked("GONE.txt"); rmSync(gone, { force: true }) }, () => ({ row: rowIn(timed(["--json", "--fast"], env), "leak"), direct: lc(["--tree"]) }), () => untrack("GONE.txt")))
		// S1: a staged gitlink whose commit this repo does not hold commits (and, on disk, a directory in its place is not a file); an unread staged blob is refused (N7)
		const fake = (n) => String(n).repeat(40)
		const vend = join(pkg, "vend")
		L("gitlink", () => at(() => { mustStage("vend", git2("update-index", "--add", "--cacheinfo", `160000,${fake(1)},vend`)); mkdirSync(vend, { recursive: true }) },
			() => ({ staged: lc(["--staged"]), tree: lc(["--tree"]) }), () => { git2("update-index", "--force-remove", "vend"); rmSync(vend, { recursive: true, force: true }) }))
		// CHECK-fix2 B1: a staged gitlink whose PATH carries the word is refused (only its content is skipped), and the report never prints the word
		L("gitlinkWord", () => at(() => mustStage(`${W}-sub`, git2("update-index", "--add", "--cacheinfo", `160000,${fake(1)},${W}-sub`)), () => lc(["--staged"]), () => git2("update-index", "--force-remove", `${W}-sub`)))
		L("badBlob", () => at(() => mustStage("bad.txt", git2("update-index", "--add", "--cacheinfo", `100644,${fake(2)},bad.txt`)), () => lc(["--staged"]), () => git2("update-index", "--force-remove", "bad.txt")))
		// N5: a legal name that reads as a stage (`1:x.md`) commits
		L("colonName", () => at(() => tracked("1:x.md"), () => lc(["--staged"]), () => untrack("1:x.md")))
		// S2: the word in a file git says is there. A hand run from a subfolder; a name that is not UTF-8 (opened by its BYTES)
		L("subdir", () => at(() => { mkdirSync(join(pkg, "rsub"), { recursive: true }); tracked("rsub/b.md", W + "\n") }, () => ({ sub: lc(["--tree"], join(pkg, "rsub")), top: lc(["--tree"]) }), () => untrack("rsub")))
		// the name `caf\xe9.md`, and THE SAME NAME staged clean and with the word (S1 of CHECK-fix1: a clean one must commit, one with the word must not)
		const nb = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x2e, 0x6d, 0x64]), fb = Buffer.concat([Buffer.from(pkg + "/"), nb]), z = Buffer.concat([nb, Buffer.from([0])])
		const idx = (flag) => spawnSync("git", ["update-index", flag, "-z", "--stdin"], { cwd: pkg, input: z })
		const nonUtf8At = (text, measure) => at(() => { writeFileSync(fb, text); const r = idx("--add"); if (r.status !== 0 || !(spawnSync("git", ["ls-files", "-z"], { cwd: pkg }).stdout || Buffer.alloc(0)).includes(nb)) throw new Error(`NOT ARMED: the non-UTF-8 name is not in the index (git exit ${r.status})`) },
			measure, () => { idx("--force-remove"); rmSync(fb, { force: true }) })
		L("nonUtf8", () => nonUtf8At(W + "\n", () => lc(["--tree"])))
		L("nonUtf8Staged", () => nonUtf8At(W + "\n", () => lc(["--staged"])))
		L("nonUtf8Clean", () => nonUtf8At("fine\n", () => lc(["--staged"])))
		// intent-to-add (`git add -N`): not in the commit, so not read, and not refused - even with the WORD in it (CHECK-fix2 N3). `ita` reddens under a mutant that reads the
		// working tree or lists it (`diff HEAD`: an all-zero id -> UNREAD); it cannot redden for "not read" alone, since an unread file and a clean one both exit 0 - that is what it is worth.
		L("ita", () => at(() => { writeFileSync(join(pkg, "zz-ita.txt"), W + "\n"); mustStage("zz-ita.txt", git2("add", "-N", "zz-ita.txt")) }, () => lc(["--staged"]), () => untrack("zz-ita.txt")))
		// N3: a tracked symlink is scanned by its own TEXT: to a directory and dangling it is clean, with the word as its text it is a hit
		const link = (name, target) => at(() => { symlinkSync(target, join(pkg, name)); mustStage(name, git2("add", name)) }, () => lc(["--tree"]), () => untrack(name))
		L("symDir", () => link("zz-link-dir", "bin"))
		L("symDangling", () => link("zz-link-dangling", "no-such-target-here"))
		L("symText", () => link("zz-link-word", W))
		// N4: tracked `pdir/b`, and `pdir` is now a FILE: the file is gone (ENOTDIR), not unread
		// S2 of CHECK-fix1: the word in the tree AND the mark's path a directory (it cannot be written): the answer is still exit 1 naming the file, plus a line about the mark
		L("markDir", () => { const m = join(pkg, ".git", "leak-check-clean"); return at(() => { rmSync(m, { force: true }); mkdirSync(m); tracked("HIT2.txt", W + "\n") }, () => lc(["--all-cached"]), () => { quiet(() => rmSync(m, { recursive: true, force: true })); untrack("HIT2.txt") }) })
		// N6: a word list that is a directory, or has no read bit, is NOT ARMED (exit 3) with its code - never exit 1 ("a private word was found")
		L("listDir", () => { const d = join(tmp, "reads-why-wdir"); mkdirSync(d, { recursive: true }); return lc(["--tree"], pkg, { CLAUDE_COMM_PRIVATE_WORDS: d }) })
		if (!isRoot) L("list000", () => { const f = join(tmp, "reads-why-w000"); writeFileSync(f, W + "\n"); return at(() => chmodSync(f, 0o000), () => lc(["--tree"], pkg, { CLAUDE_COMM_PRIVATE_WORDS: f }), () => chmodSync(f, 0o600)) })
		L("parentFile", () => at(() => { mkdirSync(join(pkg, "pdir"), { recursive: true }); tracked("pdir/b"); rmSync(join(pkg, "pdir"), { recursive: true, force: true }); writeFileSync(join(pkg, "pdir"), "now a file\n") },
			() => lc(["--tree"]), () => { rmSync(join(pkg, "pdir"), { force: true }); git2("rm", "-q", "--cached", "-f", "pdir/b") }))
		quiet(() => chmodSync(cm, modeCm))

		const cant = [...(isRoot ? ["as root a mode-000 file still reads"] : []), ...(fifoOk ? [] : ["no mkfifo"]), ...(mkfifoWhy ? [mkfifoWhy] : []), ...(res.threw.length ? [`legs threw: ${res.threw.join(" | ")}`] : [])]
		const unreadRow = (r) => !!r && (r.causes || []).includes("unread")
		// boot-greens: the control row of the field legs exists (`cmCtl`'s boot) and carries no cause of the kind the leg is about; an inbox said by name and code, at WARN or more
		// fix 1 N2: and the control row is GREEN (`OK`) by itself: a row that already warned would make every `>= WARN` below prove nothing
		const ctlQuiet = (re) => !!res.ctlField && res.ctlField.level === OK && !(res.ctlField.causes || []).some((c) => re.test(c))
		const sameRow = (a, b) => !!a && !!b && a.level === b.level && JSON.stringify(a.causes || []) === JSON.stringify(b.causes || [])
		const noProj = /^field:reads-(bare|nocomm|commok|commok-real)$/
		const inboxSaid = (r, name) => !!r && r.level >= WARN && (r.causes || []).includes(`inbox-unreadable:${name}`) && r.text.includes(`could not be read (${name}: EACCES)`)
		const lateOf = (out) => +((/, late (\d+)/.exec(out) || [])[1] ?? NaN)
		const budgetSays = (r, re) => !!r && r.level === WARN && re.test(r.text)
		const is = (r, status, re) => !!r && r.status === status && re.test(r.out)
		const ok = {
			// 1: the control reads; mode 000 says "cannot be read (EACCES)" and NOT "no marker"; the marker really removed still says "no marker"
			cmCtl: !!res.cmCtl && /tier 0 is \d+ B/.test(res.cmCtl.text),
			cm000: budgetSays(res.cm000, /CLAUDE\.md is here and cannot be read \(EACCES\)/) && !/carries no boot-tier0 marker/.test(res.cm000?.text || ""),
			cmNoMarker: budgetSays(res.cmNoMarker, /carries no boot-tier0 marker/) && !/cannot be read/.test(res.cmNoMarker?.text || ""),
			// STATUS.md's mtime moved, its bytes unchanged: the boot returns and the index is as it was - its inode, its mtime, its bytes (CHECK-fix4 S1)
			idxKept: !!res.idxKept && !res.idxKept.hung && res.idxKept.kept === true && res.idxKept.asked === true,
			// boot-greens S1: the row says WHICH inbox could not be read and its code, at WARN or more, with a cause of its own - and the control (the same boot, nothing moved) says none of it
			inboxUnread: !!res.inboxUnread && !res.inboxUnread.agent.hung && !res.inboxUnread.whole.hung && ctlQuiet(/^inbox-unreadable/) && /0 pending/.test(res.ctlField.text) &&
				inboxSaid(res.inboxUnread.agent.row, "app") && inboxSaid(res.inboxUnread.whole.row, ".comm/inbox") &&
				// fix 1 S1 (the letters) and S3 (the links): the control `ctl2` says the untold letter of `leader` and nothing about an inbox (the stray file is silent); the vanished letter of `app` leaves
				// that row EXACTLY (level, causes, and no age counted from 1970); a letter whose stat is refused names `app` (not `.comm/inbox`), the link box `ghost`, and `leader`'s letter is still counted;
				// the whole inbox a link to nothing is said under its own name
				!res.inboxUnread.ctl2.hung && !res.inboxUnread.gone.hung && !res.inboxUnread.stat.hung && !res.inboxUnread.wholeLink.hung &&
				res.inboxUnread.ctl2.row.level === WARN && (res.inboxUnread.ctl2.row.causes || []).some((c) => /^stranded-untold:.*leader\/m1/.test(c)) && !(res.inboxUnread.ctl2.row.causes || []).some((c) => /^inbox-unreadable/.test(c)) &&
				sameRow(res.inboxUnread.gone.row, res.inboxUnread.ctl2.row) && !/\(oldest \d+d\)/.test(res.inboxUnread.gone.row.text) &&
				res.inboxUnread.stat.row.level >= WARN && /2 inboxes could not be read \(app: EACCES, ghost: a link to nothing\)/.test(res.inboxUnread.stat.row.text) && !/\.comm\/inbox: /.test(res.inboxUnread.stat.row.text) &&
				(res.inboxUnread.stat.row.causes || []).some((c) => /^inbox-unreadable:/.test(c)) && (res.inboxUnread.stat.row.causes || []).some((c) => /^stranded-untold:.*leader\/m1/.test(c)) &&
				res.inboxUnread.wholeLink.row.level >= WARN && (res.inboxUnread.wholeLink.row.causes || []).includes("inbox-unreadable:.comm/inbox") && res.inboxUnread.wholeLink.row.text.includes("could not be read (.comm/inbox: a link to nothing)"),
			// boot-greens S2: a dangling config link and a `.comm` at mode 000 each have a row (one, WARN, the cause `config-unreachable`, its words), the bus not compared when `.comm` is closed;
			// and the folders that are no project (no `.comm`; a `.comm` with no config) stand in the same boots with NO row - the control that keeps the rule from going noisy
			cfgGone: !!res.cfgGone && !res.cfgGone.link.hung && !res.cfgGone.closed.hung && ctlQuiet(/^config-unreachable/) &&
				!res.cfgGone.noBus.hung && [res.cfgGone.link, res.cfgGone.closed, res.cfgGone.noBus].every((r) => r.rows.length === 1 && (r.rows[0].causes || []).includes("config-unreachable") && !r.labels.some((l) => noProj.test(l))) &&
				[res.cfgGone.link, res.cfgGone.closed].every((r) => r.rows[0].level === WARN) &&
				// fix 1 S3: `.comm` itself a link to nothing has its row (one, WARN, its own words, the bus not compared); a `.comm` that is a link to a REAL folder with no config does not (it is in the same boot)
				res.cfgGone.link.commRows.length === 1 && res.cfgGone.link.commRows[0].level === WARN && (res.cfgGone.link.commRows[0].causes || []).includes("config-unreachable") &&
				/`\.comm` is a link to nothing, not a folder/.test(res.cfgGone.link.commRows[0].text) && /installed bus was not compared/.test(res.cfgGone.link.commRows[0].text) && !/NOTHING INSTALLED/.test(res.cfgGone.link.commRows[0].text) &&
				// fix 1 N4: beside a MISSING installed bus (`.comm/bin` gone: ENOENT) the same row is RED and carries the bus's own cause - not "not compared"
				res.cfgGone.noBus.rows[0].level === RED && (res.cfgGone.noBus.rows[0].causes || []).includes("bus-stale:empty") && /NOTHING INSTALLED in \.comm\/bin/.test(res.cfgGone.noBus.rows[0].text) && !/not compared/.test(res.cfgGone.noBus.rows[0].text) &&
				/config\.json` is a link to nothing, not a file/.test(res.cfgGone.link.row.text) && / - bus current \(\d+ files\)/.test(res.cfgGone.link.row.text) &&
				/config\.json` cannot be reached \(EACCES\)/.test(res.cfgGone.closed.row.text) && /installed bus was not compared/.test(res.cfgGone.closed.row.text),
			// boot-greens S3: `comm who` with no answer and no letter counted is said, WARN or more, `who-unanswered`; beside a stale bus there is ONE row with both causes
			whoSilent: !!res.whoSilent && !res.whoSilent.red.hung && !res.whoSilent.stale.hung && ctlQuiet(/^who-unanswered|^bus-unasked/) && /0 pending/.test(res.whoSilent.red.row.text) &&
				res.whoSilent.red.row.level >= WARN && (res.whoSilent.red.row.causes || []).includes("who-unanswered") && /`comm who` gave no answer \(exit 7\)/.test(res.whoSilent.red.row.text) &&
				res.whoSilent.stale.rows.length === 1 && res.whoSilent.stale.row.level === RED && (res.whoSilent.stale.row.causes || []).includes("who-unanswered") && (res.whoSilent.stale.row.causes || []).includes("bus-stale:comm.mjs") &&
				// fix 1 N4: with a letter waiting the old words and `bus-unasked` stay and the second sentence is not added
				!!res.whoPending && !res.whoPending.hung && (res.whoPending.row.causes || []).includes("bus-unasked") && !(res.whoPending.row.causes || []).includes("who-unanswered") && !/`comm who` (did not answer|gave no answer)/.test(res.whoPending.row.text),
			// boot-greens S4: the control (git answers) sees the stamp ahead of the commit's time; with the `git diff` refused the row is WARN and says the commit's side was not read - never green
			stampsGit: !!res.stampsGit && !res.stampsGit.ctl.hung && !res.stampsGit.red.hung && res.stampsGit.ctl.row.level === WARN && (res.stampsGit.ctl.row.causes || []).includes("stamps:late") && /its last commit's time/.test(res.stampsGit.ctl.row.text) &&
				res.stampsGit.red.row.level === WARN && (res.stampsGit.red.row.causes || []).includes("stamps:commit-unread") && /whether STATUS\.md IS its last commit was NOT read \(git diff exit 129\)/.test(res.stampsGit.red.row.text) &&
				// fix 1 S5: the diff KILLED (no answer, no exit code) is said; S2: a `log` that gives no answer is said, with the commit TIME as what was not read - neither is green
				!res.stampsGit.killed.hung && res.stampsGit.killed.row.level === WARN && (res.stampsGit.killed.row.causes || []).includes("stamps:commit-unread") && /whether STATUS\.md IS its last commit was NOT read \(git diff did not answer\)/.test(res.stampsGit.killed.row.text) &&
				!res.stampsGit.logRefused.hung && res.stampsGit.logRefused.row.level === WARN && (res.stampsGit.logRefused.row.causes || []).includes("stamps:commit-unread") && /STATUS\.md's last commit time was NOT read \(git log exit 128\)/.test(res.stampsGit.logRefused.row.text) &&
				!res.stampsGit.listCtl.hung && !res.stampsGit.listRed.hung && res.stampsGit.listCtl.status === 0 && res.stampsGit.listRed.status === 0 && /^files \d+, stamps \d+, late \d+/.test(res.stampsGit.listCtl.out) && !/COMMIT UNREAD/.test(res.stampsGit.listCtl.out) && /, COMMIT UNREAD \(git diff exit 129\)/.test(res.stampsGit.listRed.out) &&
				// fix 2: a `.git` that is a link to nothing, here or above, is said; no `.git` at all and a repository with no commit are quiet. In all four the stamp the control counts
				// late (ahead of the commit, behind the mtime) is not: the commit's time was not used, so the state was in place (a shim that no longer fires would leave the count alone)
				["listNone", "listLink", "listAbove", "listNoCommit"].every((k) => !res.stampsGit[k].hung && res.stampsGit[k].status === 0 && /^files \d+, stamps \d+, late \d+/.test(res.stampsGit[k].out) && lateOf(res.stampsGit[k].out) === lateOf(res.stampsGit.listCtl.out) - 1) &&
				["listLink", "listAbove"].every((k) => /, COMMIT UNREAD \(git log exit 128\)/.test(res.stampsGit[k].out)) && ["listNone", "listNoCommit"].every((k) => !/COMMIT UNREAD/.test(res.stampsGit[k].out)),
			cmFifo: !!res.cmFifo && !res.cmFifo.hung && budgetSays(res.cmFifo.row, /CLAUDE\.md is here and cannot be read \(ENOTREG: not a regular file\)/),
			// 2: STATUS.md a FIFO: no hang, the row and the close name it (what it is, not chmod, not namei); `leak` says it was not read, in time
			stFifo: !!res.stFifo && !res.stFifo.boot.hung && res.stFifo.boot.row.level === RED && /UNREADABLE \(ENOTREG\)/.test(res.stFifo.boot.row.text) && /it is a FIFO/.test(res.stFifo.boot.row.text) && !/chmod|namei/.test(res.stFifo.boot.row.text),
			stClose: !!res.stFifo && !res.stFifo.close.hung && /NOT CLOSED - STATUS\.md cannot be read \(ENOTREG\)/.test(res.stFifo.close.out) && /it is a FIFO/.test(res.stFifo.close.out),
			lkFifo: !!res.stFifo && !res.stFifo.leak.hung && unreadRow(res.stFifo.leak.row) && /\(ENOTREG\)/.test(res.stFifo.leak.row.text),
			listFifo: res.listFifo?.status === 3 && /NOT ARMED/.test(res.listFifo.out),
			// no hang AND no field row that says its `install --check` did not answer: the installer answers at once on a CHANGELOG.md that is a FIFO (its own type check),
			// so only the boot's limit would have saved it, and that is not what this leg is for (CHECK-fix1 B1)
			multiFifo: !!res.multiFifo && !res.multiFifo.hung && res.multiFifo.rows > 0 && res.multiFifo.unanswered === 0 && res.ctlUnanswered === 0 &&
				/hooks in sync/.test(res.multiFifo.proj.text) && !/DRIFT/.test(res.multiFifo.proj.text),   // N1: a DRIFTED project never reaches CHANGELOG.md in `--check`, so the leg would pass without the guard
			// config.json a FIFO: boot returns, its row names config.json and what it is, WARN, its own cause - not drift, not "in sync", and no row says "did not answer" (nothing was asked).
			// CHECK-fix3 N1: it names the two that read the file and would wait, no other; N2: it says what the bus comparison found (here: current - the control of `cfgStale`)
			cfgFifo: !!res.cfgFifo && !res.cfgFifo.hung && res.cfgFifo.rows.length === 1 && res.cfgFifo.rows[0].level === WARN && /config\.json` is a FIFO, not a file/.test(res.cfgFifo.rows[0].text) &&
				!/DRIFT|hooks in sync/.test(res.cfgFifo.rows[0].text) && (res.cfgFifo.rows[0].causes || []).includes("config-not-file") && !(res.cfgFifo.rows[0].causes || []).some((c) => /^drift|check-unanswered/.test(c)) && res.cfgFifo.unanswered === 0 &&
				/\(`install --check` and `comm who` read it and would wait\)/.test(res.cfgFifo.rows[0].text) && / - bus current \(\d+ files\)/.test(res.cfgFifo.rows[0].text),
			// the same FIFO and one installed bus file changed: RED, the stale file named, both causes (N2)
			cfgStale: !!res.cfgStale && !res.cfgStale.hung && res.cfgStale.rows.length === 1 && res.cfgStale.rows[0].level === RED && /config\.json` is a FIFO, not a file/.test(res.cfgStale.rows[0].text) &&
				/ - STALE vs repo: comm\.mjs/.test(res.cfgStale.rows[0].text) && (res.cfgStale.rows[0].causes || []).includes("config-not-file") && (res.cfgStale.rows[0].causes || []).includes("bus-stale:comm.mjs"),
			// the same path a directory: said as a directory, the same cause, no "would wait" (N1) - and RED with the bus current, where the FIFO is WARN (CHECK-fix4 S2)
			cfgDir: !!res.cfgDir && !res.cfgDir.hung && res.cfgDir.rows.length === 1 && res.cfgDir.rows[0].level === RED && /config\.json` is a directory, not a file/.test(res.cfgDir.rows[0].text) &&
				!/would wait|not a regular file/.test(res.cfgDir.rows[0].text) && (res.cfgDir.rows[0].causes || []).includes("config-not-file") && / - bus current \(\d+ files\)/.test(res.cfgDir.rows[0].text),
			// .claude/settings.json a FIFO: the limit answers - ITS row says the check did not answer in 5 s (boot's own limit: CHECK-fix3 S2), cause check-unanswered, never drift, never "hooks in sync"
			setFifo: !!res.setFifo && !res.setFifo.hung && res.setFifo.rows.length === 1 && res.setFifo.rows[0].level >= WARN && /did not answer in 5 s/.test(res.setFifo.rows[0].text) && !/DRIFT|hooks in sync/.test(res.setFifo.rows[0].text) &&
				(res.setFifo.rows[0].causes || []).includes("check-unanswered") && !(res.setFifo.rows[0].causes || []).some((c) => /^drift/.test(c)),
			// .git/info/exclude a FIFO: boot returns, and the `tree` row says the count is NOT known (WARN, its own cause) - never "clean", never "0 uncommitted".
			// CHECK-fix3 N3: the reason carries no time ("gave no answer)" closes the bracket). N4: `status-unanswered` is its ONLY cause, so the WARN is this state's alone
			// (a fixture with unpushed work or no upstream is WARN whatever `status` says, and the level would prove nothing). B1: and no `.git/index.lock` is left once boot has returned.
			// CHECK-fix4 N1: and in the CONTROL boot (`cmCtl`: the same fixture, the exclude file a file) the row does NOT carry that cause. Without it this leg passed when
			// git gave no answer for another reason (a flag it refuses: exit 129 at once), the FIFO never read. N5: the single cause depends on the upstream only.
			statusFifo: !!res.statusFifo && !res.statusFifo.hung && res.statusFifo.row.level === WARN && /uncommitted count NOT known/.test(res.statusFifo.row.text) && !/ - clean/.test(res.statusFifo.row.text) && (res.statusFifo.row.causes || []).includes("status-unanswered") &&
				/\(git status gave no answer\)/.test(res.statusFifo.row.text) && (res.statusFifo.row.causes || []).length === 1 && res.statusFifo.lock === false &&
				!!res.ctlTree && res.ctlTree.level !== -1 && !(res.ctlTree.causes || []).includes("status-unanswered"),
			// 3: leak. The control and the deleted file need the row's clean words AND the scanner's own "nothing matched" (S3)
			lkCtl: cleanRow(res.lkCtl) && cleanScan(res.lkCtlDirect),
			lkGone: !!res.lkGone && cleanRow(res.lkGone.row) && cleanScan(res.lkGone.direct),
			lk000: !!res.lk000 && res.lk000.level === WARN && unreadRow(res.lk000) && /\(EACCES\)/.test(res.lk000.text) && /NOT checked/.test(res.lk000.text) && !/^clean|no private word in/.test(res.lk000.text),
			lkStaged: res.lkStaged?.status === 0 && res.lkTree?.status === 5,
			// the scanner says both, and so does the boot row (N4): the hit AND the files it did not read
			hitUnread: is(res.hitUnread?.direct, 1, /private word/) && /were NOT read \(EACCES\)/.test(res.hitUnread?.direct.out || "") && !!res.hitUnread && res.hitUnread.row.level === WARN && (res.hitUnread.row.causes || []).includes("found") && /were NOT read \(EACCES\)/.test(res.hitUnread.row.text),
			mark: !!res.mark && res.mark.r.status === 5 && !!res.mark.head && res.mark.mark === res.mark.head,
			gitlinkWord: is(res.gitlinkWord, 1, /private word/) && !(res.gitlinkWord?.out || "").includes(W),
			gitlinkStaged: res.gitlink?.staged.status === 0 && /nothing matched/.test(res.gitlink.staged.out),
			gitlinkDisk: res.gitlink?.tree.status === 0 && /nothing matched/.test(res.gitlink.tree.out),
			badBlob: is(res.badBlob, 5, /REFUSED/) && /git cat-file -p 2{40}/.test(res.badBlob?.out || ""),
			nonUtf8Staged: is(res.nonUtf8Staged, 1, /private word/),
			nonUtf8Clean: res.nonUtf8Clean?.status === 0 && /nothing matched/.test(res.nonUtf8Clean.out),
			ita: res.ita?.status === 0 && /nothing matched/.test(res.ita.out),
			markDir: is(res.markDir, 1, /HIT2\.txt/) && /private word/.test(res.markDir?.out || "") && /clean mark could not be written \(EISDIR\)/.test(res.markDir?.out || "") && /re-reads the whole history/.test(res.markDir?.out || ""),
			listDir: is(res.listDir, 3, /NOT ARMED.*cannot be read \(EISDIR\)/),
			list000: is(res.list000, 3, /NOT ARMED.*cannot be read \(EACCES\)/),
			colonName: res.colonName?.status === 0 && /nothing matched/.test(res.colonName.out),
			subdir: res.subdir?.sub.status === 1 && res.subdir?.top.status === 1 && /private word/.test(res.subdir?.sub.out + res.subdir?.top.out),
			nonUtf8: is(res.nonUtf8, 1, /private word/),
			symDir: res.symDir?.status === 0 && /nothing matched/.test(res.symDir.out),
			symDangling: res.symDangling?.status === 0 && /nothing matched/.test(res.symDangling.out),
			symText: is(res.symText, 1, /private word/),
			parentFile: res.parentFile?.status === 0 && /nothing matched/.test(res.parentFile.out),
		}
		const need = ["cmCtl", ...(isRoot ? [] : ["cm000"]), "cmNoMarker", "idxKept", ...(isRoot ? [] : ["inboxUnread", "cfgGone"]), "whoSilent", "stampsGit", ...(fifoOk ? ["cmFifo", "stFifo", "stClose", "lkFifo", "listFifo", "multiFifo", "cfgFifo", "cfgStale", "cfgDir", "setFifo", "statusFifo"] : []), "lkCtl", ...(isRoot ? [] : ["lk000", "lkStaged", "hitUnread", "mark"]),
			"lkGone", "gitlinkWord", "gitlinkStaged", "gitlinkDisk", "badBlob", "nonUtf8Staged", "nonUtf8Clean", "ita", "markDir", "listDir", ...(isRoot ? [] : ["list000"]), "colonName", "subdir", "nonUtf8", "symDir", "symDangling", "symText", "parentFile"]
		const hangs = [["CLAUDE.md", res.cmFifo], ["STATUS.md with its mtime moved", res.idxKept], ["a field project's inbox at mode 000", res.inboxUnread?.agent], ["the whole .comm/inbox at mode 000", res.inboxUnread?.whole], ["a field project's config.json as a dangling link", res.cfgGone?.link], ["a field project's .comm at mode 000", res.cfgGone?.closed], ["a dangling config beside a missing bus", res.cfgGone?.noBus], ["an untold letter beside a stray file", res.inboxUnread?.ctl2], ["a letter of an inbox that is a link to nothing", res.inboxUnread?.gone], ["a letter that refuses its stat", res.inboxUnread?.stat], ["the whole .comm/inbox a link to nothing", res.inboxUnread?.wholeLink], ["comm who refused", res.whoSilent?.red], ["comm who refused beside a stale bus", res.whoSilent?.stale], ["comm who refused with a letter waiting", res.whoPending], ["STATUS.md's git diff refused", res.stampsGit?.red], ["STATUS.md's git diff killed", res.stampsGit?.killed], ["STATUS.md's git log refused", res.stampsGit?.logRefused], ["--stamps with the git diff refused", res.stampsGit?.listRed], ["STATUS.md", res.stFifo?.boot], ["STATUS.md close", res.stFifo?.close], ["leak", res.stFifo?.leak], ["CHANGELOG.md / FIELDS.json / test/attack.mjs", res.multiFifo], ["a field project's config.json", res.cfgFifo], ["a field project's config.json beside a stale bus file", res.cfgStale], ["a field project's config.json as a directory", res.cfgDir], ["a field project's .claude/settings.json", res.setFifo], [".git/info/exclude", res.statusFifo]].filter(([, v]) => v && v.hung).map(([n]) => n)
		ran--; assert("reads: boot says why a file could not be read, and never hangs",
			!cant.length && need.every((k) => ok[k]),
			(cant.length ? `COULD NOT RUN (red, never passed): ${cant.join("; ")}; ` : "") + (hangs.length ? `HUNG (killed at its limit): ${hangs.join(", ")}; ` : "") +
			need.map((k) => `${k}=${ok[k]}`).join(" ") + `; leak --staged exit=${res.lkStaged?.status} (want 0), --tree exit=${res.lkTree?.status} (want 5)` +
			(res.lk000 ? `; leak at mode 000 said "${res.lk000.text.slice(0, 110)}"` : "") + (res.cm000 ? `; budget at mode 000 said "${res.cm000.text.slice(0, 80)}"` : "") +
			// B1 and N4: what `statusFifo` read, so a red there says WHICH of its conjuncts it is (the lock, or a second cause)
			(res.statusFifo ? `; tree with .git/info/exclude a FIFO: causes=${JSON.stringify(res.statusFifo.row.causes || [])}, .git/index.lock ${res.statusFifo.lock ? "LEFT BEHIND" : "not left"}` +
				`${res.statusFifo.lockBefore ? " (one was ALREADY there before this boot and was taken out first)" : ""}; the control's tree row ` +
				((res.ctlTree?.causes || []).includes("status-unanswered") ? "had NO ANSWER either (git refused at once: the FIFO was not what was measured)" : res.ctlTree && res.ctlTree.level !== -1 ? "answered" : "is MISSING") : "") +
			// boot-greens: what the four new legs read, so a red says WHICH conjunct (the cause, the words, or the control)
			(res.inboxUnread ? `; inbox 000: agent -> ${JSON.stringify(res.inboxUnread.agent.row.causes || [])}, whole -> ${JSON.stringify(res.inboxUnread.whole.row.causes || [])}; letters: control ${LV[res.inboxUnread.ctl2.row.level]} ${JSON.stringify(res.inboxUnread.ctl2.row.causes || [])}, a letter gone -> ${LV[res.inboxUnread.gone.row.level]} ${JSON.stringify(res.inboxUnread.gone.row.causes || [])}, stat refused -> ${JSON.stringify(res.inboxUnread.stat.row.causes || [])}, whole a link -> ${JSON.stringify(res.inboxUnread.wholeLink.row.causes || [])}` : "") +
			(res.cfgGone ? `; config gone: link -> ${res.cfgGone.link.rows.length} row(s) ${JSON.stringify(res.cfgGone.link.row.causes || [])}, .comm 000 -> ${res.cfgGone.closed.rows.length} row(s) ${JSON.stringify(res.cfgGone.closed.row.causes || [])}, no-project folders with a row: ${[res.cfgGone.link, res.cfgGone.closed, res.cfgGone.noBus].flatMap((r) => r.labels).filter((l) => noProj.test(l)).length}, .comm a link to nothing -> ${res.cfgGone.link.commRows.length} row(s) ${JSON.stringify((res.cfgGone.link.commRows[0] || {}).causes || [])}, beside a missing bus -> ${LV[res.cfgGone.noBus.row.level]} ${JSON.stringify(res.cfgGone.noBus.row.causes || [])}` : "") +
			(res.whoSilent ? `; who refused: ${JSON.stringify(res.whoSilent.red.row.causes || [])}, beside a stale bus: ${res.whoSilent.stale.rows.length} row(s) ${JSON.stringify(res.whoSilent.stale.row.causes || [])}${res.whoPending ? `, with a letter waiting: ${JSON.stringify(res.whoPending.row.causes || [])}` : ""}` : "") +
			(res.stampsGit ? `; stamps with git diff refused: ${LV[res.stampsGit.red.row.level]} ${JSON.stringify(res.stampsGit.red.row.causes || [])} (control ${LV[res.stampsGit.ctl.row.level]} ${JSON.stringify(res.stampsGit.ctl.row.causes || [])}); diff killed: ${LV[res.stampsGit.killed.row.level]} ${JSON.stringify(res.stampsGit.killed.row.causes || [])}; log refused: ${LV[res.stampsGit.logRefused.row.level]} ${JSON.stringify(res.stampsGit.logRefused.row.causes || [])}; --stamps: ${/COMMIT UNREAD[^\n]*/.exec(res.stampsGit.listRed.out)?.[0] ?? "no COMMIT UNREAD clause"}; said with no .git / a dead link / a dead link above / no commit: ${["listNone", "listLink", "listAbove", "listNoCommit"].map((k) => /COMMIT UNREAD/.test(res.stampsGit[k].out)).join(" ")} (want false true true false)` : "") +
			// S1: what `idxKept` read
			(res.idxKept ? `; the index after a boot with STATUS.md's mtime moved: ${res.idxKept.kept ? "not written" : "REWRITTEN"}${res.idxKept.asked ? "" : " (but that boot printed no tree row or no stamps row: it did not ask git)"}` : ""))
	}

	// ══ THE ORPHAN GUARD (LESSONS.md §26): a --prove-red that would run the REAL suite is refused where its arms cannot run ═══════════════
	// Title property: REFUSED BEFORE IT WRITES, and ONLY when it is orphaned and runs the real suite. Every leg runs the FIXTURE's boot, `--prove-red`,
	// with a LIVE `started` planted in the fixture's record (this process's own pid, alive for the whole arm): a run that passes the guard stops at "another
	// --prove-red is RUNNING" at once - never at a second control. ONE VARIABLE between the red case and its control: `setsid -f`.
	//   ① attached, no --only: passes the guard, stops at RUNNING (the control: without it ② would pass for a guard that refuses everything)
	//   ② the same, through `setsid -f` (nothing above it): REFUSED, the text NAMING BOTH missing ancestors (a guard fed a constant session, or one that lost a half, says one)
	//   ③ orphaned `--only` of an arm that is neither real-suite arm: NOT refused by the guard (it stops at RUNNING) - sub-agents' runs are launched so
	//   ④ orphaned `--only` of EACH real-suite arm (read from PROVE_RED_REAL_ARMS, the list `wanted` reads): REFUSED, both named
	//   ⑤ the verdict function, one variable at a time: both above = ok; no claude; no kitty; neither; a walk that could not finish; a module that did not load
	//   ⑥ the refusal's TEXT, by kind, on the function that builds it: `missing` carries the kitty-window remedy and the launch with the caller's `--only`; `fault`
	//   carries its cause and NO launch line
	// WHAT PROVES "BEFORE IT WRITES": the planted record and the ORDER. A guard that ran after the RUNNING check answers RUNNING (② goes red), and the record is
	// byte-identical after every leg. The empty nested TMPDIR is NOT proof of it: a run that wrote and then exited removes its own temp folder (its exit hook), so it only
	// catches one that is still alive or was killed. THIS control needs the session above it for ① (a nested run is attached only if this one is): started orphaned with a
	// filter that spared the guard, ① is not attached and the arm says COULD NOT RUN (✗, never a pass), with the launch to use.
	const ORPHAN_ARM = "prove-red: an orphaned run of the real suite is refused before it writes, an attached or filtered one is not"
	if (wanted(ORPHAN_ARM)) {
		const NAME = ORPHAN_ARM
		const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
		const priv = join(tmp, "orphan-tmp"), io = join(tmp, "orphan-io"), recFile = join(pkg, PROVE_RED_FILE)
		mkdirSync(priv); mkdirSync(io)
		const nested = join(pkg, "bin", "boot.mjs"), env = { ...process.env, TMPDIR: priv }
		const attachedRun = (args) => { const r = spawnSync(process.execPath, [nested, "--prove-red", ...args], { encoding: "utf8", timeout: 20000, killSignal: "SIGKILL", cwd: pkg, env }); return { code: r.status, out: `${r.stdout || ""}${r.stderr || ""}` } }
		let n = 0
		// The orphan writes its OWN pid (the shell's, a session and group leader after setsid) to a file; one that outlives the wait is killed through that pid, by its group,
		// and only after its cmdline is read back as ours (this leg's output path in it) - never by a pattern.
		const orphanRun = (args) => {
			const out = join(io, `${++n}.out`), code = join(io, `${n}.code`), pidf = join(io, `${n}.pid`)
			const rd = (f) => { try { return readFileSync(f, "utf8") } catch { return "" } }
			const sp = spawnSync("setsid", ["-f", "sh", "-c", 'o=$1; c=$2; echo $$ > "$3"; shift 3; "$@" > "$o" 2>&1; echo $? > "$c.tmp"; mv "$c.tmp" "$c"', "sh", out, code, pidf, process.execPath, nested, "--prove-red", ...args],
				{ stdio: "ignore", timeout: 10000, env })
			if (sp.error) return { code: null, out: `setsid: ${sp.error.code || sp.error.message}` }
			for (const until = Date.now() + 25000; Date.now() < until && !existsSync(code); nap(50)) {}
			if (!existsSync(code)) {
				const pid = Number(rd(pidf).trim())
				try { if (pid > 1 && rd(`/proc/${pid}/cmdline`).includes(out)) process.kill(-pid, "SIGKILL") } catch {}
			}
			return { code: existsSync(code) ? Number(rd(code).trim()) : null, out: rd(out) }
		}
		const REFUSED = /refused - this --prove-red would run the REAL suite/, RUNNING = /another --prove-red is RUNNING/
		const BOTH = /a `claude` ancestor[\s\S]*a `kitty` ancestor/
		const keep = (() => { try { return readFileSync(recFile) } catch { return null } })()
		let L = null, thrown = null
		try {
			writeProveRed(pkg, { v: 1, started: { at: new Date().toISOString(), pid: process.pid, start: startTimeOf(process.pid), boot: bootId() } })
			const planted = readFileSync(recFile)
			const cheap = "archive: a gated doc"   // a substring of a cheap arm's name that selects NEITHER real-suite arm (checked below)
			const cheapSpared = !PROVE_RED_REAL_ARMS.some((m) => armWanted(cheap, m))
			const world = !!(PROVE_RED_WORLD && PROVE_RED_WORLD.ok)
			const a1 = world ? attachedRun([]) : null, a2 = orphanRun([]), a3 = orphanRun(["--only", cheap])
			const a4 = PROVE_RED_REAL_ARMS.map((m) => orphanRun(["--only", m]))
			const unchanged = readFileSync(recFile).equals(planted)
			let emptied = false
			try { emptied = readdirSync(priv).length === 0 } catch {}
			const ok1 = !!a1 && a1.code === 2 && RUNNING.test(a1.out) && !REFUSED.test(a1.out)
			const ok2 = a2.code === 2 && REFUSED.test(a2.out) && BOTH.test(a2.out) && !RUNNING.test(a2.out)
			const ok3 = cheapSpared && a3.code === 2 && RUNNING.test(a3.out) && !REFUSED.test(a3.out)
			const ok4 = a4.every((r) => r.code === 2 && REFUSED.test(r.out) && BOTH.test(r.out) && !RUNNING.test(r.out))
			const hit = (name, pid) => ({ name, pid, by: "comm" })
			const W = (hits, fault = null) => ({ hits, fault })
			const p = [realSuiteWorld(W([hit("claude", 5), hit("kitty", 4)]), 5), realSuiteWorld(W([hit("kitty", 4)]), 0), realSuiteWorld(W([hit("claude", 5)]), 5),
				realSuiteWorld(W([]), 0), realSuiteWorld(W([hit("claude", 5), hit("kitty", 4)], "cannot read /proc/9/stat"), 5),
				realSuiteWorld(null, 0, "test/window-owners.mjs: ERR_MODULE_NOT_FOUND")]
			const ok5 = p[0].ok === true && !p[1].ok && /claude/.test(p[1].why) && !/kitty/.test(p[1].why) && !p[2].ok && /kitty/.test(p[2].why) && !/claude/.test(p[2].why) &&
				!p[3].ok && /claude/.test(p[3].why) && /kitty/.test(p[3].why) && !p[4].ok && p[4].kind === "fault" && /cannot read/.test(p[4].why) &&
				!p[5].ok && p[5].kind === "fault" && /ERR_MODULE_NOT_FOUND/.test(p[5].why)
			const tm = refusalText({ ...p[3], needsReal: true }, "R1 a gate", "S"), tf = refusalText({ ...p[5], needsReal: true }, "R1 a gate", "S")
			const cm = couldNotRunNoSession(p[3], "R1 a gate", "S"), cf = couldNotRunNoSession(p[5], "R1 a gate", "S")   // the two arms' own words, same rule
			const ok6 = /kitty window/.test(cm) && cm.includes("--prove-red --only 'R1 a gate'") && !/kitty window|borne node/.test(cf) && cf.includes(p[5].why) && /KITTY window/.test(tm) && BOTH.test(tm) && tm.includes("borne node bin/boot.mjs --prove-red --only 'R1 a gate' > /tmp/comm-prove-red-S.log") &&
				/ERR_MODULE_NOT_FOUND/.test(tf) && !/borne node/.test(tf) && !/Type it/.test(tf) && !/attached/i.test(tf)
			L = { ok1, ok2, ok3, ok4, ok5, ok6, unchanged, emptied, world, cheapSpared, a1, a2, a3, a4 }
		} catch (e) { thrown = e } finally {
			try { if (keep) writeFileSync(recFile, keep); else rmSync(recFile, { force: true }) } catch {}
		}
		const said = (r) => !r ? "not run" : `exit ${r.code}, ${REFUSED.test(r.out) ? "REFUSED" : RUNNING.test(r.out) ? "stopped at RUNNING" : JSON.stringify(r.out.slice(0, 90))}`
		if (thrown || !L) assert(NAME, false, `THE LEGS THREW before a verdict: ${(thrown && (thrown.stack || thrown.message)) || thrown}`.split("\n").slice(0, 3).join(" | "))
		else assert(NAME, L.ok1 && L.ok2 && L.ok3 && L.ok4 && L.ok5 && L.ok6 && L.unchanged && L.emptied,
			`① attached: ${said(L.a1)}=${L.ok1}; ② the SAME through setsid -f: ${said(L.a2)}, both ancestors named=${L.ok2}; ③ orphaned, --only ${JSON.stringify("archive: a gated doc")}: ${said(L.a3)}=${L.ok3}` +
			`${L.cheapSpared ? "" : " (that filter selects a real-suite arm: the control is wrong)"}; ④ orphaned, --only each real-suite arm: ${L.a4.map(said).join(" | ")}, both named=${L.ok4}; ` +
			`⑤ the verdict, one variable each (both above, no claude, no kitty, neither, a walk that failed, a module that did not load)=${L.ok5}; ` +
			`⑥ the refusal's text by kind (missing: the kitty-window remedy + the launch with the caller's --only; fault: its cause, no launch line)=${L.ok6}; ` +
			`record unchanged=${L.unchanged}, nested TMPDIR empty=${L.emptied}` +
			(L.world ? "" : noSessionHere()))
	}

	// ══ THE REAL SUITE: the two arms whose property IS test/attack.mjs's verdict (LESSONS.md §19) ══════════════════
	// Three runs of the real suite, ~1 000 s each on 2026-12-01, in `pkgReal` (a copy of this fixture taken before any boot
	// ran, the real suite put back): the suite as is, which must be GREEN - the control both arms share, without which a
	// suite red in a fixture for any other reason (A126 on 12-01) would pass them both; then one variable each.
	// Every other arm runs the stub: it is about what boot does with a verdict, never about which verdict the suite gives.
	const ANCHOR = (t) => t.replace(/^## `#A17`/m, "## `#A17-renamed`")
	// 🔴 EACH RED MUST BE ITS OWN ARM'S (review round 2, R2): a RED from any cause passed both arms - measured with a stand-in
	// blind to both defects whose earlier run leaked into the next and failed an unrelated A99. The suite's arms that own each
	// defect, read in test/attack.mjs on 12-02 (merged 9e46ed3): A3 "oversized note capped" (l.370) and A27 "every FINDINGS
	// pointer resolves" (l.1289). Renumber either there and these arms go red, naming the id they looked for.
	const NOTE_CAP_ARM = "failed:A3", ANCHOR_ARM = "failed:A27"
	const caught = (r, cause) => !!r && r.level === RED && (r.causes || []).includes(cause)
	// 🔴 AND FOR ITS OWN REASON, NOT ONLY UNDER ITS OWN ID (round 3, N1): a stand-in whose leftovers failed A3 and A27
	// THEMSELVES passed both arms, and the real suite records A3 red once for a foreign reason ("A3 went red at 7623 chars
	// rendering 8 of A2's leftovers", test/attack.mjs ~l.360). So each arm reads its suite arm's ✗ line in the run's whole
	// output (`r.out`, written through PROVE_RED_SUITE_OUT): A3's "50 000-char note -> N chars" must show the WHOLE note
	// rendered, N >= NOTE_SENT; A27's `dangling=` lists must name the renamed anchor. NOTE_SENT is the note A3 sends: measured
	// 12-02 with A3's own steps on this branch (not the suite), the notice is 868 chars capped and 50 617 uncapped, and
	// A2's leftovers gave 7 623. The threshold sits between the foreign cause and the defect, by its definition.
	const NOTE_SENT = 50000, ANCHOR_ID = "A17"
	const outOf = (r) => { try { return readFileSync(r.out, "utf8") } catch { return "" } }
	const failLine = (r, id) => outOf(r).split("\n").find((l) => new RegExp(`^\\s+✗ ${id}\\b`).test(l)) || ""
	const noteRendered = (r) => { const m = /-> (\d+) chars/.exec(failLine(r, "A3")); return m ? Number(m[1]) : null }
	const danglingOf = (r) => [...failLine(r, "A27").matchAll(/dangling=([^;]*)/g)].flatMap((m) => m[1].split(",").map((s) => s.trim()))
	const capCaught = (r) => caught(r, NOTE_CAP_ARM) && (noteRendered(r) || 0) >= NOTE_SENT
	const anchorCaught = (r) => caught(r, ANCHOR_ARM) && danglingOf(r).includes(ANCHOR_ID)
	const capWhy = (r) => `A3 rendered ${noteRendered(r) === null ? "NO A3 ✗ LINE" : `${noteRendered(r)} chars`} (want >= ${NOTE_SENT}: the whole note)`
	const anchorWhy = (r) => `A27 dangling: ${danglingOf(r).filter((d) => d && d !== "none").join(", ") || "NONE"} (want ${ANCHOR_ID})`
	// 🔴 A VERDICT IT DID NOT WANT KEEPS ITS EVIDENCE (the A126 triage, fix 3, 12-02): the 12-01 red here survived as
	// `["failed:A126"]` and nothing more, and could not be triaged. Each real run asks the gate row for the suite's whole
	// output (PROVE_RED_SUITE_OUT); when the level is not the one its arm wants, that output is copied beside this
	// control's record (`.boot-prove-red.<run>.out`, ignored) and the arm's report names the file. Earlier copies are
	// removed before the runs, so a file there is always the last run's. Armed on the stub just below.
	const suiteRun = (root, name) => {
		const out = join(tmp, `suite-${name}.out`)
		rmSync(out, { force: true })
		return { ...rowOf(runAt(root, false, { PROVE_RED_SUITE_OUT: out }), "gate"), out }
	}
	const keepIf = (r, matched, dest) => {
		if (matched) return ""
		try { copyFileSync(r.out, dest); return `; its output KEPT in ${dest}` } catch (e) { return `; its output NOT kept (${(e && e.code) || e})` }
	}
	const verdictOf = (r) => `${LV[r.level]}${r.causes && r.causes.length ? ` ${JSON.stringify(r.causes.slice(0, 4))}` : ""}${r.kept || ""}`
	let realControl = null, realAnchor = null
	if (wanted(NOTE_CAP) || wanted(R1_INPUT)) {
		const evidence = (name) => join(SELF, `.boot-prove-red.${name}.out`)
		for (const name of ["control", "note-cap", "anchor"]) rmSync(evidence(name), { force: true })
		const realGate = (name, wants) => { const r = suiteRun(pkgReal, name); r.kept = keepIf(r, wants(r), evidence(name)); return r }
		realControl = realGate("control", (r) => r.level === OK)
		// The bus defect is restored in the FIXTURE while the gate stays byte-identical,
		// and the CONSTANT is left alone: raising MAX_NOTE would move the detector as well
		// as the input, which proves a gate can be broken, not that it can detect.
		if (wanted(NOTE_CAP)) {
			const [breakBus, fixBus] = swap(join(pkgReal, "bin", "comm.mjs"), (s) => s.replace(/return flat\.length > MAX_NOTE[^\n]*/, "return flat"))
			breakBus(); const armed = realGate("note-cap", capCaught); fixBus()
			assert(NOTE_CAP, realControl.level === OK && capCaught(armed),
				`the REAL suite: control=${verdictOf(realControl)} -> armed=${verdictOf(armed)} (want ok, then RED naming ${NOTE_CAP_ARM}: ${caught(armed, NOTE_CAP_ARM)}; ` +
				`${capWhy(armed)})`)
		}
		if (wanted(R1_INPUT)) { const [b, u] = swap(join(pkgReal, "FINDINGS.md"), ANCHOR); b(); realAnchor = realGate("anchor", anchorCaught); u() }
	}

	// THE EVIDENCE IS KEPT - armed where it costs milliseconds: the same two helpers on the STUB fixture, its suite made to
	// fail with a line that only a kept output can carry. ONE VARIABLE, the suite's verdict. POSITIVE CONTROLS: the failing
	// run is RED (else nothing mismatched and nothing was asked of the keeper), and the suite put back is green and keeps
	// NOTHING - a keeper that copied every time would pass the first half.
	{
		const KEEP = "prove-red: a real-suite verdict it did not want keeps that suite's whole output, and names where"
		const ap = join(pkg, "test", "attack.mjs"), src = readFileSync(ap, "utf8"), st = statSync(ap), dest = join(tmp, "kept-evidence.out")
		writeFileSync(ap, 'console.log("  ✓ A1 a passing arm")\nconsole.log("  ✗ A7 THE-DETAIL-TRIAGE-NEEDS 4711")\nprocess.exit(1)\n')
		const red = suiteRun(pkg, "keep-red"), saidRed = keepIf(red, red.level === OK, dest)
		const kept = (() => { try { return readFileSync(dest, "utf8") } catch { return "" } })()
		writeFileSync(ap, src); utimesSync(ap, st.atime, st.mtime); rmSync(dest, { force: true })
		const green = suiteRun(pkg, "keep-green"), saidGreen = keepIf(green, green.level === OK, dest)
		const hasX = /✗ A7 THE-DETAIL-TRIAGE-NEEDS 4711/.test(kept), hasV = /✓ A1 a passing arm/.test(kept)
		assert(KEEP, red.level === RED && hasX && hasV && saidRed.includes(dest) && green.level === OK && saidGreen === "" && !existsSync(dest),
			`a suite failing A7 -> ${LV[red.level]} (want RED: the mismatch); kept ${kept ? `${kept.length} B, its ✗ line ${hasX}, its ✓ line ${hasV}` : "NOTHING"}; ` +
			`the report said "${saidRed.slice(2) || "nothing"}" (want the whole output kept and its path named); ` +
			`the suite put back -> ${LV[green.level]}, kept ${existsSync(dest) ? "A FILE" : "nothing"} (want ok and nothing: the POSITIVE CONTROL)`)
	}

	// ---- properties review #3 showed the harness could not see ----------------
	// R1: --fast is the path every session runs, and it could render a red gate as a tick.
	// The property is not "it reddens" but "it can NEVER say OK", so it is asserted, not armed.
	{
		run(false)   // record a green on a correct tree
		const fastLevel = level(run(true), "gate")
		assert("R1 the --fast gate row is never OK", fastLevel !== OK,
			`clean tree, fresh green, same bytes -> ${LV[fastLevel]} (must not be ok)`)
		// The SAME anchor renamed in both fixtures: here --fast must move; in `pkgReal` the real suite must go RED, which
		// is what makes FINDINGS.md a gate INPUT and not just a file the print happens to cover (the stub reads nothing).
		const [breakDoc, fixDoc] = swap(join(pkg, "FINDINGS.md"), ANCHOR)
		breakDoc()
		const after = level(run(true), "gate")
		fixDoc()
		// The hook's wiring is a gate input too (A180 reads it): a settings file that appears must move --fast as the anchor does, and its absence again must not.
		const wired = join(pkg, ".claude", "settings.json")
		mkdirSync(dirname(wired), { recursive: true }); writeFileSync(wired, "{}\n")
		const withWiring = level(run(true), "gate")
		rmSync(wired, { force: true })
		const withoutIt = level(run(true), "gate")
		assert("R1 .claude/settings.json is in the gate's print", fastLevel === UNKNOWN && withWiring === WARN && withoutIt === fastLevel,
			`the row before -> ${LV[fastLevel]} (want ${LV[UNKNOWN]}: from a row that already warns this leg would prove nothing); written after a green -> ${LV[withWiring]} (want ${LV[WARN]}); taken away again -> ${LV[withoutIt]} (want ${LV[fastLevel]}, as before)`)
		const full = realAnchor ? realAnchor.level : -1, ctl = realControl ? realControl.level : -1
		assert(R1_INPUT, after === WARN && ctl === OK && !!realAnchor && anchorCaught(realAnchor),
			`one anchor renamed in FINDINGS.md -> fast=${LV[after]} full=${realAnchor ? verdictOf(realAnchor) : LV[full]} ` +
			`(want RED naming ${ANCHOR_ARM}: ${caught(realAnchor, ANCHOR_ARM)}; ${realAnchor ? anchorWhy(realAnchor) : "NO REAL RUN"}; ` +
			`the real suite unmutated -> ${realControl ? verdictOf(realControl) : LV[ctl]})`)
	}

	// F8/F9 — an input the fingerprint COULD NOT READ is not the same as one that did not
	// change. Review #6, both raised as "what I did not check", both mine:
	//
	//   F8 — a bare `catch {}` around the `bin/` enumeration silently narrowed the print to
	//        install.mjs + attack.mjs + docs, while --fast went on saying "on these bytes".
	//   F9 — the per-file `catch {}` hashed "deleted" and "present but locked" identically.
	//
	// R1 above cannot see either: it moves a gate input's CONTENT, and both of these are
	// about inputs that could not be read at all. One variable each, against a green
	// recorded over the same tree moments earlier, and the row is restored at the end as the
	// POSITIVE CONTROL — if the claim does not come back after chmod, something other than
	// the permission moved it and neither reading means anything.
	{
		run(false)   // a green recorded over inputs this process could read
		const gateRow = () => { const r = run(true).rows.find((x) => x.label === "gate"); return r || { level: -1, text: "" } }
		const control = gateRow()
		const binDirF = join(pkg, "bin"), oneInput = join(pkg, "test", "attack.mjs")
		spawnSync("chmod", ["000", binDirF])
		const blindDir = gateRow()
		spawnSync("chmod", ["755", binDirF])
		spawnSync("chmod", ["000", oneInput])
		const blindFile = gateRow()
		spawnSync("chmod", ["644", oneInput])
		const restored = gateRow()

		const claims = (r) => / on these bytes/.test(r.text)
		const pass = claims(control) && claims(restored) &&
			blindDir.level === WARN && /BLIND to bin\//.test(blindDir.text) &&
			blindFile.level === WARN && /BLIND to test\/attack\.mjs/.test(blindFile.text)
		assert("F8/F9 an unreadable gate input is never counted as unchanged bytes", pass,
			`readable -> ${LV[control.level]} ${claims(control) ? '"on these bytes"' : "NO CLAIM (fixture never armed - root ignores chmod?)"}; ` +
			`bin/ unlistable -> ${LV[blindDir.level]} ${/BLIND to bin\//.test(blindDir.text) ? "names bin/" : "SILENT"}; ` +
			`one input locked -> ${LV[blindFile.level]} ${/BLIND to test\/attack\.mjs/.test(blindFile.text) ? "names the file" : "SILENT"}; ` +
			`permissions restored -> ${claims(restored) ? '"on these bytes" again (control)' : "STILL MOVED - something else did this"}`)
	}

	// R11, 2026-09-04. R1 above proves a gate's DOCUMENT is covered. Its CODE was not: the
	// print was taken over the bus, the installer and the gate file only, while the suite
	// has been executing bin/ledger.mjs and bin/session-registry.mjs through the generated
	// stub since A29 was written, and now runs the ledger's own 34 arms in A34. A relaxed
	// classification rule in the instrument the reboot experiment is SCORED FROM would have
	// left this print byte-identical, and every --fast boot - which is ~100 % of boots -
	// would have gone on saying "last green on these bytes". One variable: one byte in a
	// tool the gate runs and never reads as a document.
	{
		run(false)   // re-record a green on the restored tree
		const quiet = level(run(true), "gate")
		const [breakTool, fixTool] = swap(join(pkg, "bin", "ledger.mjs"), (t) => `${t}\n// one byte the gate runs\n`)
		breakTool()
		const moved = level(run(true), "gate")
		fixTool()
		assert("R11 a TOOL the gate runs is a gate input", quiet === UNKNOWN && moved === WARN,
			`same bytes -> ${LV[quiet]} ("on these bytes"); one byte in bin/ledger.mjs -> ${LV[moved]} ("DIFFERENT bytes")`)
	}

	// R2: a full boot used to overwrite the hook's source record wholesale.
	{
		const sp = join(pkg, ".boot-state.json")
		let st = {}
		try { st = JSON.parse(readFileSync(sp, "utf8")) } catch {}
		st.sources = { clear: 7 }; st.lastSource = "clear"
		// THE POSITIVE CONTROL (12-01): the record survives a boot that WROTE. Planted a year back, so the green the boot
		// records must replace it; a boot that wrote nothing - a red gate, a refusal - left the plant and "preserved" proved nothing.
		st.at = "2025-01-01T00:00:00.000Z"
		writeFileSync(sp, JSON.stringify(st, null, 2))
		run(false)
		let after = {}
		try { after = JSON.parse(readFileSync(sp, "utf8")) } catch {}
		const wrote = typeof after.at === "string" && after.at > "2025-01-02"
		assert("R2 a full boot preserves the source record",
			wrote && after.sources && after.sources.clear === 7 && after.lastSource === "clear",
			`sources=${JSON.stringify(after.sources)} lastSource=${JSON.stringify(after.lastSource)}; ` +
			`the boot recorded its green=${wrote} (the positive control: false means nothing wrote, and "preserved" is vacuous)`)
	}

	arm("R4 an undeclared gate dependency", "archive", WARN,
		...swap(join(pkg, "test", "attack.mjs"), (t) => t.replace(/\/\/ gate-docs:.*/, "// gate-docs:") + '\nconst x = readFileSync(join(PKG, "STATUS.md"))\n'))

	// R4's OTHER DIRECTION, and it is the one that actually fired. A document named in a path
	// rooted at a FIXTURE is not a dependency on this repo's copy of it: A36 generates a
	// notice at `<throwaway>/.comm/README.md` and reads it back, and this row announced an
	// undeclared dependency on THIS repo's README.md — naming a document the gate never
	// opens, in the row whose job is to say which documents the gate opens.
	//
	// It flipped on 2026-09-05 on a commit that touched no document at all, because the
	// stripping ran over the CONCATENATION of test/*.mjs and the `/*` markers in those files
	// do not balance (they appear inside strings and regexes), so an edit anywhere moved
	// which text survived. Both halves are fixed above; without this arm only the half that
	// likes noise is held, and the narrowing could be reverted with every gate still green.
	{
		const [addFixtureRef, undo] = swap(join(pkg, "test", "attack.mjs"),
			(t) => t + '\nconst y = readFileSync(join(someFixtureRoot, ".comm", "README.md"))\n')
		addFixtureRef()
		const lv = level(run(true), "archive")
		undo()
		assert("R4b a document named in a FIXTURE path is not a dependency", lv === OK,
			`a read of <fixture>/.comm/README.md added to the suite -> ${LV[lv]} (must stay ok; ` +
			`the R4 arm above proves a PKG-rooted one still reddens it)`)
	}

	arm("R9 this repo's own bus unreadable", "field:proj", RED,
		...swap(join(pkg, "bin", "comm.mjs"), () => ""))

	// ---- the ledger row: an instrument that cannot be seen to fail is not one ----
	// The reboot ledger's whole value is that "no reboots recorded" must never be
	// producible by a broken tool, because it is indistinguishable from "no reboots
	// happened" - the shape `prove-the-probe` is named after.
	{
		const led = join(pkg, "bin", "ledger.mjs")
		arm("ledger: the instrument goes silent", "ledger", UNKNOWN,
			...swap(led, () => "syntax error ((( \n"))

		const log = join(pkg, ".comm", "handoff", "leader.log")
		arm("ledger: a line it cannot read", "ledger", WARN,
			() => { mkdirSync(dirname(log), { recursive: true }); writeFileSync(log, "{torn\n") },
			() => rmSync(log, { force: true }))

		// And the write half, which no `arm` can reach: only a --hook run records.
		const payloadIn = JSON.stringify({ source: "startup", transcript_path: "/x/11111111-2222-3333-4444-555555555555.jsonl" })
		const hookRun = spawnSync(process.execPath, [SELFFILE, "--json", "--fast", "--hook", "--root", pkg, "--field", tmp],
			{ encoding: "utf8", input: payloadIn })
		// THE LOG IS FOUND, NOT NAMED. This read `unnamed.log`, which was only ever right while
		// THIS repo had no roster: the ledger files a start under the agent the operator's own
		// session resolves to, and on 2026-09-10 the bus was installed here, so every start
		// became `leader.log` and both these arms went red with no defect in the code. A
		// control that hard-codes an incidental name measures the operator's identity as well
		// as the property in its title. There is exactly one log because one start was fired;
		// MORE than one would mean this arm is reading somebody else's, so that is a failure
		// too, not a "pick the first" situation.
		const handoffLogs = (() => {
			try { return readdirSync(join(pkg, ".comm", "handoff")).filter((f) => f.endsWith(".log")) } catch { return [] }
		})()
		let recorded = ""
		if (handoffLogs.length === 1) { try { recorded = readFileSync(join(pkg, ".comm", "handoff", handoffLogs[0]), "utf8") } catch {} }
		assert("ledger: a session start is recorded", handoffLogs.length === 1 && /"event":"start"/.test(recorded) && /555555555555/.test(recorded),
			`one --hook boot -> ${handoffLogs.length} log(s) ${JSON.stringify(handoffLogs)}, ` +
			`${recorded.split("\n").filter(Boolean).length} record(s), session id carried=${/555555555555/.test(recorded)}`)
		// The row must SAY it recorded, so a silent writer cannot hide behind a green row.
		let hookRows = []
		try { hookRows = JSON.parse(hookRun.stdout).rows } catch {}
		const lr = hookRows.find((r) => r.label === "ledger")
		assert("ledger: the row states the write happened", !!lr && /this start recorded/.test(lr.text),
			`row: ${lr ? lr.text.slice(0, 60) : "absent"}`)

		// F2 — THE SIGNAL HAS TO CROSS **HERE**, not only through the generated stub.
		//
		// Review #6: `bin/boot.mjs --hook` is this repository's ONLY recorder - it has no
		// stub, because it is not a field project - and it did not claim. So the mechanism
		// was inert in the project that owns it: a note could be armed, the ledger row would
		// print `◷ a restart note is armed`, and the SAME row would file the start as COLD
		// in the same sentence. STATUS.md's own ▶ NEXT instructed the next session to arm one
		// here and restart, which could never have worked.
		//
		// The two asserts above cannot notice, and that is the point worth keeping: they fire
		// the hook with NOTHING ARMED, so they are the control for this arm rather than a
		// test of it. A33 covers the same crossing through the stub, in a field fixture; this
		// covers the path this repo actually runs, and the two failed independently once.
		// THE AGENT IS DISCOVERED, NOT NAMED - for the reason the log above is. This armed a
		// note for "unnamed", which is what the hook resolved to only while THIS repo had no
		// roster; once the bus was installed here the same hook resolved "leader", looked for
		// leader.json, and left an unnamed.json standing. The arm then reported the crossing
		// broken with nothing broken. The name comes from the log the two control asserts
		// above just produced, which IS the identity the recorder used.
		// RE-CHECKED, not inherited. The arm two screens up asserts `handoffLogs.length === 1`
		// and says why: more than one means it is reading somebody else's log. This arm used
		// the same array WITHOUT that test, and `readdirSync` order is not sorted - so on the
		// day a second log appears the first arm goes red correctly and this one silently
		// measures an arbitrary agent, red or green for a reason unrelated to its title.
		// Review #9 A3. A guard consumed without being re-checked is not a guard here.
		if (handoffLogs.length !== 1) {
			assert("F2 a note armed in THIS repo crosses into THIS repo's ledger", false,
				`SKIPPED-AS-FAILURE: ${handoffLogs.length} handoff log(s) ${JSON.stringify(handoffLogs)} - ` +
				`this arm cannot tell which agent it would be arming for, so it measured nothing`)
		} else {
		const hookAgent = handoffLogs[0].replace(/\.log$/, "")
		const rsHere = join(pkg, "bin", "restart-signal.mjs")
		const noteHere = join(pkg, ".comm", "restart", `${hookAgent}.json`)
		spawnSync(process.execPath, [rsHere, "arm", "--agent", hookAgent, "--root", pkg, "--quiet",
			"--prev-session", "PREV-BOOT-HOOK", "--ttl", "900", "--by", "prove-red"], { encoding: "utf8" })
		const armedHere = existsSync(noteHere)
		spawnSync(process.execPath, [SELFFILE, "--json", "--fast", "--hook", "--root", pkg, "--field", tmp],
			{ encoding: "utf8", input: JSON.stringify({ source: "startup", transcript_path: "/x/77777777-7777-7777-7777-777777777777.jsonl" }) })
		let crossedHere = null
		try {
			const ls = readFileSync(join(pkg, ".comm", "handoff", handoffLogs[0] || "unnamed.log"), "utf8").trim().split("\n")
			crossedHere = JSON.parse(ls[ls.length - 1])
		} catch {}
		const consumedHere = !existsSync(noteHere)
		assert("F2 a note armed in THIS repo crosses into THIS repo's ledger",
			armedHere && consumedHere && crossedHere && crossedHere.prev_session === "PREV-BOOT-HOOK" &&
			crossedHere.signal && crossedHere.signal.src === "prove-red" && typeof crossedHere.signal.armer === "string",
			`note armed=${armedHere}; boot --hook -> prev_session=${crossedHere && crossedHere.prev_session}, ` +
			`signal=${crossedHere && JSON.stringify(crossedHere.signal)}; note consumed=${consumedHere} ` +
			`(the two asserts above fire the same hook with nothing armed: that is this arm's control)`)
		}

		// ── review #11 R2/R7 and R1, on THIS repo's recorder ───────────────────────────────
		// (1) A compaction takes no note: the same hook, the same note, ONE VARIABLE - the source.
		//     F2 above is the control: `startup` takes it.
		// (2) ONE RECORDER PER ROOT, and here it is `--hook` (review #11b S1/S2 inverted #11 R1):
		//     with the bus's stub ALSO wired in this root's settings, `--hook` still records and
		//     takes the note - the stub is the one that stands aside (A73). The first fix made
		//     `--hook` defer, and in a fresh clone nothing recorded while the row said it had.
		if (handoffLogs.length === 1) {
			const hookAgent = handoffLogs[0].replace(/\.log$/, "")
			const rsHere = join(pkg, "bin", "restart-signal.mjs")
			const noteHere = join(pkg, ".comm", "restart", `${hookAgent}.json`)
			const logPath = join(pkg, ".comm", "handoff", handoffLogs[0])
			const lines = () => { try { return readFileSync(logPath, "utf8").trim().split("\n").length } catch { return 0 } }
			const fire = (source, sid, more = {}) => spawnSync(process.execPath, [SELFFILE, "--json", "--fast", "--hook", "--root", pkg, "--field", tmp],
				{ encoding: "utf8", input: JSON.stringify({ source, transcript_path: `/x/${sid}.jsonl`, ...more }) })
			spawnSync(process.execPath, [rsHere, "arm", "--agent", hookAgent, "--root", pkg, "--quiet", "--prev-session", "PREV-R2", "--by", "prove-red"], { encoding: "utf8" })
			fire("compact", "88888888-8888-8888-8888-888888888888")
			const keptOnCompact = existsSync(noteHere)
			// A SUB-AGENT'S COMPACTION IS NOT A START (FINDINGS.md#subagent-start). ONE VARIABLE over three fires of one compaction, all with an
			// `agent_type`: no `agent_id` (a main session under --agent) and an empty one are this session's - a report, a row, a source
			// counted - and a real one is a sub-agent's: none of the three.
			const stateOf = () => { try { return readFileSync(join(pkg, ".boot-state.json"), "utf8") } catch { return null } }
			const compacted = (id) => {
				const rows = lines(), state = stateOf(), r = fire("compact", "88888888-8888-8888-8888-888888888888", { agent_type: "general-purpose", ...id })
				let report = false
				try { report = JSON.parse(r.stdout).rows.length > 0 } catch {}
				return { exit: r.status, bytes: r.stdout.length, report, rows: lines() - rows, counted: stateOf() !== state }
			}
			const byMain = compacted({}), byEmpty = compacted({ agent_id: "" }), bySub = compacted({ agent_id: "a2f9a105e9586186f" })
			const isStart = (x) => x.report && x.rows === 1 && x.counted
			assert("a sub-agent's compaction is not this session's start: no report, no row, no count",
				isStart(byMain) && isStart(byEmpty) && bySub.exit === 0 && bySub.bytes === 0 && bySub.rows === 0 && !bySub.counted,
				`no agent_id -> ${JSON.stringify(byMain)}; an empty one -> ${JSON.stringify(byEmpty)} (both want a report, 1 row, counted); a sub-agent's -> ${JSON.stringify(bySub)} (wants exit 0 and nothing)`)
			const settingsDir = join(pkg, ".claude"), settings = join(settingsDir, "settings.json")
			mkdirSync(settingsDir, { recursive: true })
			writeFileSync(settings, JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: "command",
				command: `node "$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs" session-start` }] }] } }))
			const before = lines()
			const deferred = fire("startup", "99999999-9999-9999-9999-999999999999")
			const after = lines(), keptOnDefer = existsSync(noteHere)
			let lr = null
			try { lr = JSON.parse(deferred.stdout).rows.find((r) => r.label === "ledger") } catch {}
			rmSync(settingsDir, { recursive: true, force: true }); rmSync(noteHere, { force: true })
			assert("R2 a compaction takes no restart note (F2's startup, which does, is the control)", keptOnCompact,
				`note armed, --hook with source "compact" -> note still there=${keptOnCompact}`)
			assert("R1 one recorder per root: at this root --hook records even with the stub wired",
				after === before + 1 && !keptOnDefer && !!lr && /this start recorded and re-read/.test(lr.text),
				`settings wire comm-hook.mjs session-start too -> ${after - before} record(s) by --hook (want 1), note taken by it=${!keptOnDefer}, ` +
				`the row re-read its own write=${!!lr && /recorded and re-read/.test(lr.text)}`)
		}

		// ---- review #4 R3: the FAILING direction of this row, which was never armed ----
		const hookLevel = (input) => {
			const r = spawnSync(process.execPath, [SELFFILE, "--json", "--fast", "--hook", "--root", pkg, "--field", tmp],
				{ encoding: "utf8", input })
			try {
				const rows = JSON.parse(r.stdout).rows
				const x = rows.find((y) => y.label === "ledger")
				return { level: x ? x.level : -1, text: x ? x.text : "" }
			} catch { return { level: -1, text: "" } }
		}
		// R3(a). A payload with no `source` recorded nothing and rendered a plain tick; the
		// only difference a reader got was a missing suffix. Measured as three identical ✓
		// over 1 record and 0 records.
		const noSource = hookLevel(JSON.stringify({ transcript_path: "/x/22222222-2222-2222-2222-222222222222.jsonl" }))
		const unparseable = hookLevel("not json at all")
		assert("R3a a --hook boot that records nothing WARNS",
			noSource.level === WARN && unparseable.level === WARN,
			`no source -> ${LV[noSource.level]}; unparseable -> ${LV[unparseable.level]}`)

		// R3(b). The block's contract claimed the write "is VERIFIED by re-reading through
		// the same tool". It was not: with the handoff directory writable but not readable,
		// the append succeeded, the query returned nothing, and the row printed "0 starts"
		// and "this start recorded" in one sentence, green.
		const hd = join(pkg, ".comm", "handoff")
		mkdirSync(hd, { recursive: true })
		spawnSync("chmod", ["300", hd])
		const blind = hookLevel(JSON.stringify({ source: "startup", transcript_path: "/x/33333333-3333-3333-3333-333333333333.jsonl" }))
		spawnSync("chmod", ["755", hd])
		assert("R3b a write the re-read cannot see WARNS", blind.level === WARN && !/ - this start recorded/.test(blind.text),
			`dir writable-not-readable -> ${LV[blind.level]}: ${blind.text.slice(0, 52)}`)

		// R6. `mislabelled` and `exposureSkew` were computed, exported, rendered by the
		// ledger and dropped by the row everyone actually reads at session start.
		//
		// RENAMED, review #6 F5: this assert was titled "the row carries the ledger's own
		// caveats" and measured `mislabelled` - it could go red, and it went red for a
		// different variable than the one in its title, which is the exact failure CLAUDE.md
		// was amended about on 2026-09-04. `caveats` shipped hours later, was dropped by
		// this row, and this arm was structurally incapable of noticing. The title now names
		// the counter it moves, and the caveat half is armed separately below it.
		writeFileSync(join(hd, "leader.log"), Array.from({ length: 12 }, (_, k) =>
			JSON.stringify({ v: 1, at: new Date(Date.UTC(2026, 0, k + 1)).toISOString(), event: "start",
				agent: "SOMEONE-ELSE", session: `s${k}`, source: "startup" })).join("\n") + "\n")
		const tampered = hookLevel(JSON.stringify({ source: "startup", transcript_path: "/x/44444444-4444-4444-4444-444444444444.jsonl" }))
		assert("R6a the row carries the ledger's mislabelled counter",
			tampered.level === WARN && /naming another agent/.test(tampered.text),
			`12 rows naming another agent -> ${LV[tampered.level]}: ${/naming another agent/.test(tampered.text) ? "reported" : "DROPPED"}`)
		try { rmSync(join(pkg, ".comm", "handoff"), { recursive: true, force: true }) } catch {}

		// R6b — the half that was never armed: the VERDICT CAVEAT. Review #6 F5.
		//
		// ONE VARIABLE, and it is the variable the caveat is about: the payload's `source`.
		// `clear` puts the start in the reboot arm, which is the only condition under which
		// the ledger emits its sub-population caveat; `startup` leaves that arm empty and the
		// ledger emits none. The detector is byte-identical across both runs.
		//
		// The second half of this assert is the POSITIVE CONTROL, and it is the half that
		// makes the first half mean anything: it proves the marker is absent when the ledger
		// has no caveat to report, so a `bits.push("◈ verdict caveat")` hard-wired into the
		// row - the shape that would pass a presence-only check while carrying nothing -
		// fails here.
		const freshHandoff = () => {
			try { rmSync(hd, { recursive: true, force: true }) } catch {}
			mkdirSync(hd, { recursive: true })
		}
		freshHandoff()
		const noCaveat = hookLevel(JSON.stringify({ source: "startup", transcript_path: "/x/55555555-5555-5555-5555-555555555555.jsonl" }))
		freshHandoff()
		const withCaveat = hookLevel(JSON.stringify({ source: "clear", transcript_path: "/x/66666666-6666-6666-6666-666666666666.jsonl" }))
		const carried = /◈ verdict caveat: FINDINGS\.md#reboot-signal/.test(withCaveat.text)
		const quiet = !/verdict caveat/.test(noCaveat.text)
		assert("R6b the row carries the ledger's verdict caveats",
			carried && quiet,
			`a clear start -> caveat ${carried ? "carried with its pointer" : "DROPPED"}; ` +
			`a startup-only ledger -> ${quiet ? "no caveat printed (control armed)" : "CAVEAT PRINTED WITH NONE TO REPORT"}`)
		try { rmSync(join(pkg, ".comm", "handoff"), { recursive: true, force: true }) } catch {}
	}

	// -- the session registry: the row, and the direction it must fail in -------
	// Only a --hook run writes it, so no `arm` can reach this either. The registry is the
	// answer to FINDINGS.md#clear-blind: without it, bin/context.mjs reports a cleared
	// session's DEAD transcript with exit 0, and a self-rebooting leader is a cleared
	// session by construction.
	{
		// A fake `claude` parent, so the control has a session pid to key on whatever
		// launched the suite. Without it the row is honestly "not a session", and the
		// property would go untested on exactly the machines that run this from a script.
		// Two commands in the -c string, so the shell cannot exec-optimise itself away and
		// take the argv[0] this depends on with it.
		const fake = join(tmp, "claude")
		try { symlinkSync("/bin/sh", fake) } catch {}
		const out = join(tmp, "registry.out")
		// A REAL file: the row reads what bin/context.mjs reads, so a fixture pointing at a
		// path that does not exist is a session that has already failed. This arm's job is
		// the healthy control, and the unhealthy one is armed below it.
		const tp = join(tmp, "66666666-6666-6666-6666-666666666666.jsonl")
		writeFileSync(tp, JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 10 } } }) + "\n")
		const asSession = (runtime) => {
			spawnSync(fake, ["-c",
				`CLAUDE_COMM_RUNTIME=${runtime} ${process.execPath} ${SELFFILE} --json --fast --hook ` +
				`--root ${pkg} --field ${tmp} > ${out} 2>&1; echo done`],
				{ encoding: "utf8", input: JSON.stringify({ source: "startup", transcript_path: tp }) })
			try {
				const x = JSON.parse(readFileSync(out, "utf8")).rows.find((y) => y.label === "registry")
				return { level: x ? x.level : -1, text: x ? x.text : "" }
			} catch { return { level: -1, text: "" } }
		}

		const rt = join(tmp, "registry-rt")
		const good = asSession(rt)
		const stored = (() => {
			try {
				const d = join(rt, "claude-comm", "sessions")
				return readdirSync(d).map((f) => JSON.parse(readFileSync(join(d, f), "utf8")).transcript)
			} catch { return [] }
		})()
		assert("registry: a --hook boot records this session",
			good.level === OK && /written and re-read/.test(good.text) && stored.includes(tp),
			`row=${LV[good.level]}, on disk: ${stored.length ? stored.map((x) => basename(x)).join(",") : "NOTHING"}`)

		// ONE VARIABLE: the same run against a runtime directory it cannot write. The row
		// must say so, because a registry that silently did not write reads later as a
		// machine with no sessions on it - and the reader would refuse for a session that
		// is perfectly alive.
		const ro = join(tmp, "registry-ro")
		mkdirSync(ro, { recursive: true })
		spawnSync("chmod", ["500", ro])
		const bad = asSession(ro)
		spawnSync("chmod", ["755", ro])
		assert("registry: a write that fails WARNS",
			bad.level === WARN && /NOT RECORDED/.test(bad.text),
			`unwritable runtime dir -> ${LV[bad.level]}: ${bad.text.slice(0, 46)}`)

		// ONE VARIABLE against the healthy control above: the same successful write, to a
		// transcript that is not there. The row used to tick on the lookup alone and say
		// "bin/context.mjs can resolve this session" while context refused - a green row
		// over a dead sensor. Found on a real boot report, not by this suite, which is why
		// it is now armed.
		// TWO cases, because F4 (review #5) split them. At SessionStart the transcript is a
		// PROMISE - measured 9.1 s and 18.6 s behind the hook on real cold starts - so a
		// FRESH entry naming a file that does not exist yet is correct and must stay green.
		// An entry past the grace period naming a file that is not there is a dead sensor
		// and must warn. One variable between them: the entry's age.
		//
		// Both readings must come from the SAME live fake-claude process, in one shell
		// invocation. The first version aged the fake session's entry and then read the row
		// from a plain boot - whose ancestor is the operator's real session - so it warned
		// about the wrong pid entirely and the assert failed for a reason unrelated to what
		// it verifies.
		rmSync(tp, { force: true })
		const freshGone = asSession(join(tmp, "registry-rt2"))
		assert("registry: a FRESH entry whose transcript is not yet there stays green",
			freshGone.level === OK,
			`written seconds ago, file absent -> ${LV[freshGone.level]} (a cold start looks exactly like this)`)

		const ager = join(tmp, "age.mjs")
		writeFileSync(ager, `import { readdirSync, readFileSync, writeFileSync } from "node:fs"\n` +
			`import { join } from "node:path"\n` +
			`const d = join(process.argv[2], "claude-comm", "sessions")\n` +
			`for (const f of readdirSync(d)) {\n` +
			`  const e = JSON.parse(readFileSync(join(d, f), "utf8"))\n` +
			`  e.at = new Date(Date.now() - 600000).toISOString()\n` +
			`  writeFileSync(join(d, f), JSON.stringify(e) + "\\n")\n` +
			`}\n`)
		const rt3 = join(tmp, "registry-rt3"), out3 = join(tmp, "registry3.out")
		const tp3 = join(tmp, "77777777-7777-7777-7777-777777777777.jsonl")
		writeFileSync(tp3, JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 10 } } }) + "\n")
		spawnSync(fake, ["-c",
			`CLAUDE_COMM_RUNTIME=${rt3} ${process.execPath} ${SELFFILE} --json --fast --hook --root ${pkg} --field ${tmp} > /dev/null 2>&1; ` +
			`rm -f ${tp3}; ${process.execPath} ${ager} ${rt3}; ` +
			`CLAUDE_COMM_RUNTIME=${rt3} ${process.execPath} ${SELFFILE} --json --fast --root ${pkg} --field ${tmp} > ${out3} 2>&1; echo done`],
			{ encoding: "utf8", input: JSON.stringify({ source: "startup", transcript_path: tp3 }) })
		const agedGone = (() => {
			try {
				const x = JSON.parse(readFileSync(out3, "utf8")).rows.find((y) => y.label === "registry")
				return { level: x ? x.level : -1, text: x ? x.text : "" }
			} catch { return { level: -1, text: "" } }
		})()
		assert("registry: an AGED entry whose transcript is GONE warns",
			agedGone.level === WARN && /is GONE|does not exist/.test(agedGone.text),
			`same session, entry aged 10 min -> ${LV[agedGone.level]}: ${agedGone.text.slice(0, 52)}`)
	}

	// The close's own two refusals, which no boot row expresses.
	{
		const st2 = join(pkg, "STATUS.md")
		const orig = readFileSync(st2, "utf8")
		const closeRun = (extra = []) => spawnSync(process.execPath,
			[SELFFILE, "--close", "--root", pkg, "--field", tmp, ...extra], { encoding: "utf8" })
		writeFileSync(st2, orig.replace(/^## ▶ NEXT[\s\S]*?(?=^## )/m, ""))
		const noNext = closeRun()
		writeFileSync(st2, orig)
		assert("close refuses without a stated next move", noNext.status === 1 && /carries no `## ▶ NEXT`/.test(noNext.stdout),
			`exit=${noNext.status}`)

		// ONE VARIABLE against the arm above: the SAME section, moved to the end of the file.
		// It must still be found — the section's position is not the property, its presence is.
		//
		// WHAT THIS ASSERTS IS THE REFUSAL'S REASON, not the exit code. The first version
		// demanded exit 0 and failed: the fixture had an unnamed row open, so the close
		// refused for that — correctly — and the arm reported it as a failure to find a
		// section it had in fact found. Twice in one day, an arm of mine measuring a
		// different variable than the one in its title.
		const nextRe = /^## ▶ NEXT[\s\S]*?(?=^## )/m
		const moved = orig.replace(nextRe, "").trimEnd() + "\n\n" + (orig.match(nextRe) || [""])[0].trimEnd() + "\n"
		writeFileSync(st2, moved)
		const lastSection = closeRun()
		const reportHasNext = /▶ NEXT, from the last close/.test(lastSection.stdout)
		const claimedMissing = /carries no `## ▶ NEXT`/.test(lastSection.stdout)
		writeFileSync(st2, orig)
		assert("close: the NEXT section is found wherever it sits",
			!claimedMissing && reportHasNext,
			`## ▶ NEXT moved to the END of STATUS.md -> ` +
			`${claimedMissing ? "REFUSED, claiming the section is absent while it is right there" : "found it"}, ` +
			`report still carries the handoff=${reportHasNext} ` +
			`(the arm above is the control: with the section actually removed, the close MUST refuse)`)

		writeFileSync(join(pkg, "dirty.txt"), "x\n")
		const unacked = closeRun()
		// The rows to name are DERIVED from the fixture's own boot, not listed here. Listed,
		// this arm asserted that acking `tree` closes - and the day a twelfth row was added
		// that warns in a fixture (the registry, 2026-09-04), the arm went red for a reason
		// that had nothing to do with the property it verifies. A control that has to be
		// edited whenever an unrelated row is added is a control that will be edited
		// carelessly. This is also what an operator actually does: read the report, name
		// what it names.
		const openRows = run(false).rows.filter((r) => r.label && r.label !== "close" && r.level !== OK)
		// ACK EVERY LABEL, not only the ones that were open a moment ago. A close runs its OWN
		// boot, and this arm assumed two boots seconds apart produce the same levels. They do
		// not: measured 2026-09-05, `registry` was green in the boot this list came from and
		// WARN in the close that followed, and the arm failed for a row it had never been about.
		// An acknowledgement for a row that turns out to be green costs nothing - the close only
		// counts the ones it actually waved past.
		const allRows = run(false).rows.filter((r) => r.label && r.label !== "close")
		const acked = closeRun(allRows.flatMap((r) => ["--ack", `${r.label}=fixture: deliberately ${r.label}`]))
		rmSync(join(pkg, "dirty.txt"), { force: true })
		assert("close refuses an unnamed row, accepts a named one",
			unacked.status === 1 && /NOT CLOSED/.test(unacked.stdout) && acked.status === 0 && /CLOSED at/.test(acked.stdout),
			`${openRows.length} open row(s) named [${openRows.map((r) => r.label).join(",")}]: unacked exit=${unacked.status}, acked exit=${acked.status}`)
	}

	// ══ review #7's arms ══════════════════════════════════════════════════════════════
	//
	// Five findings whose common shape is a row, a counter or a guard that nothing here
	// exercised. Each moves ONE variable against a control built by the same code.
	{
		const stateOf = () => { try { return JSON.parse(readFileSync(join(pkg, ".boot-state.json"), "utf8")) } catch { return {} } }
		const closeRun2 = (extra = []) => spawnSync(process.execPath,
			[SELFFILE, "--close", "--root", pkg, "--field", tmp, ...extra], { encoding: "utf8" })
		const touchStatus = () => { const t = new Date(); utimesSync(join(pkg, "STATUS.md"), t, t) }
		// A close is `✓ CLOSED`; its EXIT also carries every other row of a full boot (a fixture gate under load went RED
		// and a close that had recorded exited 1, 10-25). So the arms test the close, and print the red rows they did not judge.
		const redsOf = (r) => r.status ? `; red: ${(r.stdout || "").split("\n").filter((l) => /^\s+✗ \S/.test(l)).map((l) => l.trim().slice(0, 80)).join(" | ") || "none printed"}` : ""

		// ── F2: a completed --close erased by another session's ordinary boot ────────────
		//
		// The gate branch read `.boot-state.json` at the top of its row and wrote it back
		// AFTER the suite - up to 26 s later - so a close landing in that window said
		// `✓ CLOSED`, wrote `ackCounts` and `lastClose`, and was then silently replaced by a
		// snapshot older than itself. Two Claude sessions in one tree is the configuration
		// bin/claim.mjs was shipped for, and the reviewer watched it happen live.
		//
		// The arm carries its own positive control: it is not enough that the concurrent
		// write survives - the boot must be shown to have written AFTER it, or "survived"
		// only means "nothing wrote at all".
		{
			const sp = join(pkg, ".boot-state.json")
			// THE WINDOW IS MARKED, NOT GUESSED (12-01): the real suite ran ~1 000 s, so a write 3 s in always landed inside the
			// gate; the stub ends in milliseconds and the same 3 s would land after the boot - this arm red on its positive
			// control, never on the defect. So the stub writes a mark when it STARTS (the gate row has read `prev` before it
			// spawns the suite), and the concurrent close is written the moment the mark appears.
			// 🔴 AND THE WINDOW IS HELD OPEN BY A HANDSHAKE, NOT A DELAY (12-02): with no hold the stub's window was 12 ms
			// (measured, the cut m-f2b: concurrent write 10.939Z, the boot's 10.951Z) - green by luck, a race any stall of this
			// process loses. The stub now waits for `release`, which this arm writes only AFTER its concurrent write, so the
			// boot's write comes second by construction. HOLD_MS bounds the wait (a lost arm must not hang the control).
			// 🔴 AND THE ARM PROVES THE HANDSHAKE ENGAGED (review round 2, R1): the stub writes WHY it stopped holding into the
			// mark, `released` or `expired`, and this asserts `released`. Without it, the wait loop deleted (a 12 ms race) and the
			// release passed under a name the stub does not read (a 30 s timer) both stayed green - an expiry read as a pass.
			const mark = join(tmp, "f2-suite-started"), release = join(tmp, "f2-concurrent-written")
			rmSync(mark, { force: true }); rmSync(release, { force: true })
			const child = spawn(process.execPath, [SELFFILE, "--json", "--root", pkg, "--field", tmp],
				{ encoding: "utf8", stdio: "ignore", env: { ...process.env, PROVE_RED_STUB_MARK: mark, PROVE_RED_STUB_RELEASE: release, PROVE_RED_STUB_HOLD_MS: "30000" } })
			// POLLED THROUGH /proc, NOT THROUGH `child.on("exit")`. A busy-wait blocks the event
			// loop, so the exit callback cannot run inside it and the loop would always spend its
			// whole timeout - the first version of this arm sat for 93 s per run and called it
			// waiting. The filesystem answers a blocked process; a callback does not.
			// 🔴 BUT NOT BY EXISTING: the same blocked loop cannot REAP the child, so an exited boot stays a zombie and
			// its /proc entry stands - this waited out every timeout, and F2 passed only when the boot wrote inside it
			// (measured 10-25: wrote at +94 s, "alive" at 330 s, state Z). A zombie is gone.
			const alive = () => { try { return !/^Z/.test(readFileSync(`/proc/${child.pid}/stat`, "utf8").split(") ").pop()) } catch { return false } }
			// Land inside the gate, which is the whole width of the window: after the suite started, before it ends.
			const t0 = Date.now(); while (Date.now() - t0 < 120_000 && alive() && !existsSync(mark)) {}
			const inGate = existsSync(mark) && alive()
			const midAt = new Date().toISOString()
			const before = stateOf()
			writeFileSync(sp, JSON.stringify({ ...before, ackCounts: { "a-concurrent-close": 7 },
				lastClose: { at: midAt, head: "cafe123", acked: ["a-concurrent-close"] } }, null, 2) + "\n")
			writeFileSync(release, "written\n")
			const t1 = Date.now(); while (Date.now() - t1 < GATE_BACKSTOP_MS + 30_000 && alive()) {}
			const stillRunning = alive()
			const after = stateOf()
			const bootWroteAfter = after.at && Date.parse(after.at) >= Date.parse(midAt)
			const held = (() => { try { return readFileSync(mark, "utf8").trim() } catch (e) { return `unread (${(e && e.code) || e})` } })()
			assert("state: a close written during the gate is not erased",
				held === "released" && inGate && bootWroteAfter && after.ackCounts && after.ackCounts["a-concurrent-close"] === 7 &&
				after.lastClose && after.lastClose.head === "cafe123",
				`the stub stopped holding: ${held} (want released - the handshake ENGAGED; "expired" is a timer's window, a race's pass); ` +
				`the write landed after the suite started, the boot still running=${inGate} (a positive control: false means it missed the window); ` +
				`boot wrote at ${after.at} (after the concurrent write at ${midAt}: ${bootWroteAfter} - the positive control; ` +
				`${stillRunning ? `false because the boot was STILL RUNNING after ${Math.round((Date.now() - t1) / 1000)} s` : `false would mean nothing wrote and "survived" proves nothing`}); ` +
				`ackCounts=${JSON.stringify(after.ackCounts)} lastClose.head=${after.lastClose && after.lastClose.head} (want 7 / cafe123)`)
		}

		// ── F10: the erosion counter - no reset, no arm, and it fired for dead rows ──────
		//
		// CLAUDE.md makes this count the EVIDENCE for amending the protocol, and it was the
		// only load-bearing mechanism here with nothing anywhere demonstrating it. Three
		// properties, in one fixture: it counts, the instruction can be DISCHARGED, and a row
		// this boot does not produce cannot demand anything.
		{
			writeFileSync(join(pkg, "dirty.txt"), "x\n")
			// A CLEAN SLATE, because the property is the counter's behaviour and not the
			// fixture's history: every close above this one acked whatever was open and wrote a
			// count for it, so without this the arm measures rows it never touched. (Measured:
			// it did, and the "silent after the amendment" half failed for a row this arm had
			// never named.)
			{ const st0 = stateOf(); st0.ackCounts = {}; st0.ackCauses = {}; writeFileSync(join(pkg, ".boot-state.json"), JSON.stringify(st0, null, 2) + "\n") }
			// ONE full boot for the ack list, reused: `run(false)` runs the gate, and calling it
			// per close cost four extra suite runs for a list that cannot change.
			const acks = run(false).rows.filter((r) => r.label && r.label !== "close")
				.flatMap((r) => ["--ack", `${r.label}=fixture: deliberately ${r.label}`])
			const ackAll = () => acks
			const amendLine = (out) => (out.split("\n").find((l) => /acknowledged \d+x/.test(l)) || "").trim()
			let outs = []
			for (let i = 0; i < 3; i++) { touchStatus(); outs.push(closeRun2(ackAll()).stdout || "") }
			const countsAfter3 = stateOf().ackCounts || {}
			const demanded = /AMEND THE PROTOCOL/.test(outs[2]) && !/AMEND THE PROTOCOL/.test(outs[0])
			// THE DISCHARGE. Following the instruction must clear it; before this, the only
			// way was a hand-edit of a gitignored file - an unaudited edit to the evidence.
			touchStatus()
			const amended = closeRun2([...ackAll(), "--amended", "tree=fixture: what it measures now"]).stdout || ""
			const stAfter = stateOf()
			const cleared = !(stAfter.ackCounts || {}).tree && (stAfter.amendments || []).some((a) => a.row === "tree")
			touchStatus()
			// AN AMENDMENT DISCHARGES THE ROW IT NAMES, and only that row. The first version of
			// this arm demanded that the next close print no AMEND block at all - and failed,
			// correctly, because `registry` was ALSO being acked in this fixture and had reached
			// five. "Silence" was never the property; "this row stops demanding" is.
			const quiet = closeRun2(ackAll()).stdout || ""
			const treeStillDemanded = /\btree acknowledged \d+x/.test(quiet)
			// A ROW THAT NO LONGER EXISTS. It read the all-time map, so a row amended and then
			// DELETED went on demanding an amendment at every close, forever, in the loudest
			// line of the report - an instruction that following could not discharge.
			const st = stateOf()
			st.ackCounts = { ...(st.ackCounts || {}), "a-row-that-was-deleted": 9 }
			writeFileSync(join(pkg, ".boot-state.json"), JSON.stringify(st, null, 2) + "\n")
			touchStatus()
			const withGhost = closeRun2(ackAll()).stdout || ""
			// AND THE CASE THE FIELD PROVED: a row with a high count that is GREEN in this boot.
			// `tree` warns only because dirty.txt is there; remove it and the same count must
			// stop demanding anything, because nothing was waved past.
			rmSync(join(pkg, "dirty.txt"), { force: true })
			// 🔴 ESTABLISH the green state instead of assuming removing one file produces it.
			// On 2026-09-07, the first time this control ever ran to completion, it did not:
			// the row was still yellow here and this arm reported the CODE as haunting a green
			// row. It was not haunting -- reproduced in a clean clone, a green row carrying a
			// count of 9 is held as history and demands nothing. `clean -fd` deliberately omits
			// -x, so .boot-state.json (gitignored) survives to be rewritten below.
			// FINDINGS.md#erosion-arm
			try { g("reset", "-q", "--hard", baseSha); g("clean", "-qfd") } catch {}
			const st2b = stateOf()
			st2b.ackCounts = { ...(st2b.ackCounts || {}), tree: 9 }
			writeFileSync(join(pkg, ".boot-state.json"), JSON.stringify(st2b, null, 2) + "\n")
			touchStatus()
			const whenGreen = closeRun2(ackAll()).stdout || ""
			const greenSilent = !/\btree acknowledged \d+x/.test(whenGreen)
			// AND THE PRECONDITION, ARMED. Without this the arm asserts "a GREEN row is silent"
			// while never having checked the row is green, so a fixture that drifts yellow is
			// reported as a defect in the code it is pointed at. An arm that does not verify the
			// state it asserts about is an accusation, not a measurement -- and this project has
			// now produced that shape often enough to gate it: a gate that CAN redden is not yet
			// one that reddens for the property in its own title.
			const treeWasGreen = /✓ tree\b/.test(whenGreen)
			const ghostSilent = !/a-row-that-was-deleted acknowledged/.test(withGhost) &&
				/a-row-that-was-deleted/.test(withGhost)   // held as history, and said so
			assert("close: the erosion count is armed, dischargeable, and does not haunt",
				demanded && (countsAfter3.tree || 0) >= 3 && cleared && !treeStillDemanded && ghostSilent && treeWasGreen && greenSilent,
				`3 closes acking the same rows -> tree=${countsAfter3.tree}, AMEND on the 3rd=${demanded} (not on the 1st: control); ` +
				`--amended tree -> count cleared and recorded=${cleared}, the next close no longer demands TREE=${!treeStillDemanded}` +
				`${/AMEND THE PROTOCOL/.test(quiet) ? ` (it still demands, for another row: ${amendLine(quiet)} - correct, that one was not amended)` : ""}; ` +
				`a count for a row this boot does not produce -> demanded=${/a-row-that-was-deleted acknowledged/.test(withGhost)} (want false), named as history=${/a-row-that-was-deleted/.test(withGhost)}; ` +
				`the same count on a row that is GREEN this close -> demanded=${!greenSilent} (want false: a green row was not waved past)` +
				`, and the row really WAS green in that close=${treeWasGreen} (false here means THIS ARM's fixture drifted, not that the code haunts - FINDINGS.md#erosion-arm)`)

			// ── A ROW WARNS FOR SEVERAL CAUSES, AND ONE AMENDMENT MUST NOT CLEAR THEM ALL ──
			//
			// The defect this repo carried longest: the count keyed on the ROW. `field:work`
			// reached NINE on one cause while a second sat undischarged, and a single
			// `--amended` cleared both - so the instrument stopped demanding an amendment for
			// a cause nobody had addressed. FINDINGS.md#ack-amendment.
			//
			// ONE VARIABLE: the row's CAUSE. Since review #11 R5 the ack's words key nothing, so
			// the two causes are two real states of `tree`: work uncommitted (A), then the same
			// work committed and never pushed (B). The third assertion is the one a count keyed
			// by row fails.
			{
				const st0 = stateOf(); st0.ackCounts = {}; st0.ackCauses = {}
				writeFileSync(join(pkg, ".boot-state.json"), JSON.stringify(st0, null, 2) + "\n")
				// THE ROW MUST ACTUALLY BE WAVED PAST, or nothing is counted: only rows in
				// `open` increment, and the block above may have left the tree clean. The first
				// version of this arm acked a GREEN tree three times and then reported the code
				// broken because no cause existed - the fixture, not the mechanism.
				writeFileSync(join(pkg, "dirty-causes.txt"), "x\n")
				// ONE gate run for the row list, reused - `run(false)` runs the whole suite, and
				// building the list per close cost five of them for a list that cannot change.
				const causeRows = run(false).rows.filter((r) => r.label && r.label !== "close").map((r) => r.label)
				const ackWith = (treeWhy) => causeRows
					.flatMap((label) => ["--ack", `${label}=${label === "tree" ? treeWhy : "fixture: deliberately " + label}`])
				const reasonA = ackWith("cause A: work in flight")
				let thirdA = null
				for (let i = 0; i < 3; i++) { touchStatus(); thirdA = closeRun2(reasonA) }
				const causesA = (stateOf().ackCauses || {}).tree || {}
				const sigA = Object.keys(causesA)[0]
				// A SECOND, DIFFERENT CAUSE on the SAME row: the work committed, never pushed.
				g("add", "-A"); g("commit", "-qm", "cause B: committed, not pushed")
				touchStatus()
				const bOnly = closeRun2(ackWith("cause B: something else entirely"))
				const both = (stateOf().ackCauses || {}).tree || {}
				const sigB = Object.keys(both).find((k) => k !== sigA)
				const separate = !!sigA && !!sigB && both[sigA].n === 3 && both[sigB].n === 1
				// ORDER MATTERS HERE, and the first version of this arm got it wrong: the bare
				// --amended must be tried while the row still carries BOTH causes. Tried after
				// the aimed amendment, the row has one cause left and discharging it is correct
				// behaviour - so the arm read a working refusal as absent. The fixture, not the
				// mechanism, and it cost a 13-minute run to see.
				touchStatus()
				const bare = closeRun2([...ackWith("cause A: work in flight"), "--amended", "tree=guessing"])
				const refused = /carries \d+ acknowledged causes and --amended named none/.test(bare.stdout || "")
				// ...and it must change NOTHING: a refusal that half-wrote would be worse than
				// the defect, since the operator would believe nothing happened.
				const untouched = JSON.stringify((stateOf().ackCauses || {}).tree || {}) === JSON.stringify(both)
				// Amending A must leave B standing. This is the assertion that fails on a
				// count keyed by row.
				touchStatus()
				const amended = closeRun2([...ackWith("cause B: something else entirely"), "--amended", `tree@${sigA}=it measures something else now`])
				const after = (stateOf().ackCauses || {}).tree || {}
				const aGone = !after[sigA], bStands = !!after[sigB]
				assert("close: an amendment discharges ONE cause, not the whole row",
					separate && aGone && bStands && refused && untouched && (amended.status === 0),
					`two causes on one row (${sigA}, ${sigB}) -> A=${sigA && both[sigA] && both[sigA].n}x B=${sigB && both[sigB] && both[sigB].n}x kept apart=${separate}; ` +
					`a bare --amended while BOTH stand -> REFUSED=${refused}, state untouched=${untouched}; ` +
					`--amended tree@${sigA} -> A cleared=${aGone}, **B still standing=${bStands}** (this is the one ` +
					`a row-keyed count fails); that close -> exit ${amended.status}` +
					// Printed because the condition tests it: on 2026-09-19 every clause above read true and the arm was red.
					(amended.status ? ` REFUSED: ${(amended.stdout || "").split("\n").filter((l) => /NOT CLOSED|^\s{6}\S/.test(l)).join(" | ").slice(0, 400)}` : ""))
				// A CAUSE GONE IS NOT WAVED PAST, though its row is waved for another (10-30: an answered letter, acked 3x
				// before, was demanded at a close that acked only a NEW letter on the same channel). The same two closes:
				// the third A close, A present (the positive control: demanded), and the B-only close, A gone (silent).
				const demandsA = (o) => !!o && (o.stdout || "").includes(`tree @${sigA} acknowledged`)
				assert("close: a cause demands an amendment only at a close that waves IT past",
					!!sigA && demandsA(thirdA) && !demandsA(bOnly) && /held as history[^\n]*tree@/.test((bOnly && bOnly.stdout) || ""),
					`the 3rd close, cause ${sigA} present -> demanded=${demandsA(thirdA)} (want true: the control); the next close waves ` +
					`tree for ${sigB} alone -> ${sigA} demanded=${demandsA(bOnly)} (want false), held as history=` +
					`${/held as history[^\n]*tree@/.test((bOnly && bOnly.stdout) || "")} (want true)`)
				g("reset", "-q", "--hard", baseSha); rmSync(join(pkg, "dirty-causes.txt"), { force: true })
			}
		}

		// ── the count keys on what the ROW declares, not on how the ack is worded ──────────
		//
		// 2026-09-18, measured in this repo's own state: one atlas cause acknowledged 6 times
		// under 5 wordings, and no signature reached 3 - the operator's text moves with ring
		// counts and release numbers exactly as `#ack-amendment` said the row's text would.
		// Since review #11 R5 EVERY row is keyed on itself - its codes, or its level - so the
		// same three wordings must reach 3 on BOTH rows here, and each code must name what it is
		// about (`drift:<the file>`), not only its kind. The mutation this arm exists for -
		// keying on the ack's words again - spreads each row into three counts of 1.
		{
			const clean = () => { const st0 = stateOf(); st0.ackCounts = {}; st0.ackCauses = {}; writeFileSync(join(pkg, ".boot-state.json"), JSON.stringify(st0, null, 2) + "\n") }
			clean()
			writeFileSync(join(pkg, "dirty.txt"), "x\n")
			const [plant, unplant] = swap(hook, (x) => `${x}\n// drift\n`)
			plant()
			const open3 = run(false).rows.filter((r) => r.label && r.label !== "close" && r.level !== OK)
			const words = ["their leader relaunches it, rung four times", "their leader relaunches it, rung six times",
				"their leader relaunches it - release .7 is installed there"]
			let last = ""
			for (const w of words) {
				touchStatus()
				last = closeRun2(open3.flatMap((r) => ["--ack",
					`${r.label}=${r.label === "field:proj" || r.label === "tree" ? w : "fixture: deliberately " + r.label}`])).stdout || ""
			}
			const fc = (stateOf().ackCauses || {})["field:proj"] || {}
			const tc = (stateOf().ackCauses || {}).tree || {}
			unplant(); rmSync(join(pkg, "dirty.txt"), { force: true }); clean()
			const fk = Object.keys(fc)
			const onCode = fk.length === 1 && /^drift:.*comm-hook\.mjs$/.test(fk[0]) && fc[fk[0]].n === 3 && /field:proj @drift:\S+ acknowledged 3x/.test(last)
			const onTree = Object.keys(tc).length === 1 && tc.uncommitted && tc.uncommitted.n === 3
			assert("close: a cause the row DECLARES is counted however the ack is worded",
				onCode && onTree,
				`3 closes, 3 wordings: field:proj -> ${JSON.stringify(Object.fromEntries(Object.entries(fc).map(([k, v]) => [k, v.n])))} ` +
				`(want one drift:<the hook> at 3), AMEND demanded=${/field:proj @drift/.test(last)}; tree -> ` +
				`${JSON.stringify(Object.fromEntries(Object.entries(tc).map(([k, v]) => [k, v.n])))} (want uncommitted at 3)`)
		}

		// ── a close whose record does not land is not a close ────────────────────────────
		//
		// Not one of review #7's fourteen: found by re-reading the fix for F2. `updateState`
		// inherited `writeState`'s silent catch, so a close whose write failed printed
		// `✓ CLOSED`, exited 0, and left the acknowledgements it had just counted nowhere.
		// ONE VARIABLE: the state file replaced by a directory, so the rename cannot land.
		{
			const sp = join(pkg, ".boot-state.json")
			const saved = (() => { try { return readFileSync(sp, "utf8") } catch { return null } })()
			const acks2 = run(false).rows.filter((r) => r.label && r.label !== "close")
				.flatMap((r) => ["--ack", `${r.label}=fixture: deliberately ${r.label}`])
			rmSync(sp, { force: true })
			mkdirSync(sp, { recursive: true })
			writeFileSync(join(sp, "in-the-way"), "x\n")
			touchStatus()
			// R6 of the cheap prove-red's review (round 2): the write that failed must take its temp file with it. Only files
			// that were NOT there before this close count, so another arm's leftover cannot redden this one.
			const tmpsOf = () => readdirSync(pkg).filter((n) => n.startsWith(".boot-state.json.tmp-")), tmpsBefore = new Set(tmpsOf())
			const blocked = closeRun2(acks2)
			const tmpsLeft = tmpsOf().filter((n) => !tmpsBefore.has(n))
			rmSync(sp, { recursive: true, force: true })
			if (saved !== null) writeFileSync(sp, saved)
			touchStatus()
			const control = closeRun2(acks2)
			assert("close: a record that does not land is not a close, and leaves no temp file",
				blocked.status === 1 && /NOT CLOSED/.test(blocked.stdout) && !/✓ CLOSED/.test(blocked.stdout) && tmpsLeft.length === 0 &&
				control.status === 0 && /✓ CLOSED/.test(control.stdout),
				`.boot-state.json replaced by a directory -> exit ${blocked.status}, ` +
				`${/NOT CLOSED/.test(blocked.stdout) ? "refused and said why" : `WRONG: ${(blocked.stdout || "").slice(-70).trim()}`}, ` +
				`left ${tmpsLeft.length ? tmpsLeft.join(", ") : "no temp file"} (want none); ` +
				`positive control, the file restored -> exit ${control.status} ${/✓ CLOSED/.test(control.stdout) ? "CLOSED" : "STILL REFUSING - the fixture did not come back"}`)
		}

		// ── a stranded letter a close has NAMED stops gating; a new one still gates ──────────
		//
		// `FINDINGS.md#stranded-named`, amended 2026-10-25 on 16x/5x/5x acks of the same old letters. ONE close
		// names letter 1; the next boot must print it `◦ named` at ok. THE POSITIVE CONTROL is letter 2, never
		// named, in the same inbox for the same agent: it must still warn, under ITS OWN id - a demotion keyed on
		// the agent (or on the row) would silence it, and that is the failure this arm forbids. A planted record for
		// a letter that is gone must be dropped by the same close.
		{
			const ib = join(proj, ".comm", "inbox", "app")
			mkdirSync(ib, { recursive: true })
			const L1 = "2026-10-25T00-00-01-000Z-aaaaa1", L2 = "2026-10-25T00-00-02-000Z-aaaaa2"
			const put = (id) => writeFileSync(join(ib, `${id}.json`), JSON.stringify({ id, from: "leader", to: "app", kind: "fyi", ref: "x.md", ts: "2026-10-25T00:00:00.000Z", to_state: "running" }))
			{ const st0 = stateOf(); st0.namedLetters = { "field:proj": { "app/gone-letter": { at: "2026-10-01T00:00:00.000Z", head: "x", why: "planted" } } }; writeFileSync(join(pkg, ".boot-state.json"), JSON.stringify(st0, null, 2) + "\n") }
			put(L1)
			const first = rowOf(run(true), "field:proj")
			const acks3 = run(false).rows.filter((r) => r.label && r.label !== "close")
				.flatMap((r) => ["--ack", `${r.label}=fixture: deliberately ${r.label}`])
			touchStatus()
			const closed = closeRun2(acks3)
			const rec = (stateOf().namedLetters || {})["field:proj"] || {}
			const named1 = rowOf(run(true), "field:proj")
			put(L2)
			const fresh = rowOf(run(true), "field:proj")
			rmSync(join(ib, `${L1}.json`), { force: true }); rmSync(join(ib, `${L2}.json`), { force: true })
			{ const st0 = stateOf(); delete st0.namedLetters; writeFileSync(join(pkg, ".boot-state.json"), JSON.stringify(st0, null, 2) + "\n") }
			const wantFirst = first.level === WARN && (first.causes || []).includes(`stranded-untold:app/${L1}`)
			const wantRec = /✓ CLOSED/.test(closed.stdout || "") && !!rec[`app/${L1}`] && rec[`app/${L1}`].why === "fixture: deliberately field:proj" && !rec["app/gone-letter"]
			const wantNamed = named1.level === OK && /a close NAMED that letter/.test(named1.text)
			const wantFresh = fresh.level === WARN && JSON.stringify(fresh.causes || []) === JSON.stringify([`stranded-untold:app/${L2}`]) && /1 more already named/.test(fresh.text)
			assert("field: a named stranded letter stops gating, a new one gates",
				wantFirst && wantRec && wantNamed && wantFresh,
				`letter 1 unnamed -> ${LV[first.level]} ${JSON.stringify(first.causes || [])} (want warn on its id); ` +
				`close -> ${/✓ CLOSED/.test(closed.stdout || "") ? "CLOSED" : "NOT CLOSED"} (exit ${closed.status}${redsOf(closed)}), recorded=${!!rec[`app/${L1}`]}, the gone letter dropped=${!rec["app/gone-letter"]}; ` +
				`next boot -> ${LV[named1.level]} ${wantNamed ? "named" : `SAID: ${named1.text.slice(0, 80)}`} (want ok, named); ` +
				`**letter 2, never named -> ${LV[fresh.level]} ${JSON.stringify(fresh.causes || [])}** (the positive control: want warn on letter 2 alone)` +
				(closed.status ? ` CLOSE REFUSED: ${(closed.stdout || "").split("\n").filter((l) => /NOT CLOSED|^\s{6}\S/.test(l)).join(" | ").slice(0, 300)}` : ""))
		}

		// ── a letter, or a dead claim, a close has NAMED stops gating; a new one still gates ──
		//
		// NEXT 0 of the 10-25 close, built 10-30: `#stranded-named` covered stranded mail only, so a close that acked a
		// channel (a peer's "read, nothing asked") or a field's dead claim saw both announced again at every boot after.
		// ONE close names letter C1 and claim K1; the next boot must show both at ok, named. THE POSITIVE CONTROLS, in the
		// same channel and on the same resource: letter C2, and the port taken again later (K2) and gone, never named, must
		// warn under their OWN ids - a naming keyed on the peer or on the resource would silence them.
		{
			const ch = join(pkg, "exchange", "peerx"), cd = join(proj, ".comm", "claims"), cf = join(cd, "port:4999.json")
			mkdirSync(join(ch, "in"), { recursive: true }); mkdirSync(join(ch, "out"), { recursive: true }); mkdirSync(cd, { recursive: true })
			const C1 = "2026-10-29-x-read-nothing-asked.md", C2 = "2026-10-30-x-a-question.md"
			const K1 = "2026-10-29T10:00:00.000Z", K2 = "2026-10-30T10:00:00.000Z"
			writeFileSync(join(ch, "out", "2026-10-28-x-a-reply-to-nothing.md"), "# no front matter\n")
			writeFileSync(join(ch, "in", C1), "# read, nothing asked\n")
			const dead = spawnSync(process.execPath, ["-e", ""]).pid   // exited: its holder is GONE
			const claimAt = (at) => writeFileSync(cf, JSON.stringify({ v: 1, at, resource: "port:4999", by: "app", by_source: "bus", pid: dead, start: 1,
				boot: readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim(), holder: "explicit", purpose: "fixture" }))
			claimAt(K1)
			const both = () => { const r = run(true); return [rowOf(r, "channel:peerx"), rowOf(r, "field:proj")] }
			const [ch0, f0] = both()
			touchStatus()
			const closed = closeRun2(run(false).rows.filter((r) => r.label && r.label !== "close")
				.flatMap((r) => ["--ack", `${r.label}=fixture: deliberately ${r.label}`]))
			const recs = stateOf().namedLetters || {}
			const [ch1, f1] = both()
			writeFileSync(join(ch, "in", C2), "# a question\n")
			claimAt(K2)
			const [ch2, f2] = both()
			rmSync(ch, { recursive: true, force: true }); rmSync(cf, { force: true })
			{ const st0 = stateOf(); delete st0.namedLetters; writeFileSync(join(pkg, ".boot-state.json"), JSON.stringify(st0, null, 2) + "\n") }
			const claimCauses = (r) => JSON.stringify((r.causes || []).filter((c) => /^claim:/.test(c)))
			const want0 = ch0.level === WARN && JSON.stringify(ch0.causes || []) === JSON.stringify([`unanswered:${C1}`]) &&
				f0.level === WARN && claimCauses(f0) === JSON.stringify(["claim:port:4999=gone"])
			const wantRec = /✓ CLOSED/.test(closed.stdout || "") && !!(recs["channel:peerx"] || {})[C1] && !!(recs["field:proj"] || {})[`claim:port:4999@${K1}`]
			const want1 = ch1.level === OK && /NAMED at a close/.test(ch1.text) && f1.level === OK && /a close NAMED it/.test(f1.text)
			const want2 = ch2.level === WARN && JSON.stringify(ch2.causes || []) === JSON.stringify([`unanswered:${C2}`]) &&
				f2.level === WARN && claimCauses(f2) === JSON.stringify(["claim:port:4999=gone"])
			assert("channel + claim: a letter or a dead claim a close named stops gating, a new one gates",
				want0 && wantRec && want1 && want2,
				`unnamed -> channel ${LV[ch0.level]} ${JSON.stringify(ch0.causes || [])}, field ${LV[f0.level]} ${claimCauses(f0)} (want warn on each); ` +
				`close -> ${/✓ CLOSED/.test(closed.stdout || "") ? "CLOSED" : "NOT CLOSED"} (exit ${closed.status}${redsOf(closed)}), recorded: letter=${!!(recs["channel:peerx"] || {})[C1]}, ` +
				`claim=${!!(recs["field:proj"] || {})[`claim:port:4999@${K1}`]} (keys ${JSON.stringify(Object.keys(recs["field:proj"] || {}))}); ` +
				`next boot -> channel ${LV[ch1.level]}, field ${LV[f1.level]} (want ok, each saying NAMED${want1 ? "" : `; SAID: ${ch1.text.slice(0, 70)} | ${f1.text.slice(-90)}`}); ` +
				`**C2 and the port taken again (K2), never named -> channel ${LV[ch2.level]} ${JSON.stringify(ch2.causes || [])}, field ${LV[f2.level]} ${claimCauses(f2)}** ` +
				`(the positive controls: want warn on each)`)
		}

		// ── an arm gone from a GREEN suite warns, until a close names its removal ────────────
		//
		// LESSONS.md §7: a block replacement deleted A90 and the suite stayed green at 90 - attack.mjs's own
		// declared-must-report scan cannot see it, the arm leaves both sets. ONE VARIABLE: A91's label, renamed
		// out of the `A<n>` id space, so the suite runs the same checks, green. The positive controls: the same
		// suite before the rename is ok, the close that names the removal makes the next run ok, and an arm ADDED
		// back never warns - a ratchet that fired on additions would be noise.
		// ON THE STUB since 12-01 (`stubSuite`): the ratchet is boot's, never the suite's, so the stub's own `check("A91 ` line
		// is the one renamed. Five real suites here cost ~85 min, and on 12-01 one went red on A126 and failed this arm for it.
		{
			const ap = join(pkg, "test", "attack.mjs")
			const src = readFileSync(ap, "utf8")
			const r0 = rowOf(run(false), "gate")
			writeFileSync(ap, src.replace('check("A91 ', 'check("Z91 '))
			const dropped = run(false)
			const r1 = rowOf(dropped, "gate")
			touchStatus()
			const closed = closeRun2(dropped.rows.filter((r) => r.label && r.label !== "close")
				.flatMap((r) => ["--ack", `${r.label}=fixture: deliberately ${r.label}`]))
			const r2 = rowOf(run(false), "gate")
			writeFileSync(ap, src)
			const r3 = rowOf(run(false), "gate")
			assert("gate: an arm gone from a green suite warns until a close names it",
				r0.level === OK && src.includes('check("A91 ') &&
				r1.level === WARN && JSON.stringify(r1.causes || []) === JSON.stringify(["arms-gone:A91"]) && /A91 is GONE/.test(r1.text) &&
				/✓ CLOSED/.test(closed.stdout || "") && r2.level === OK && r3.level === OK,
				`the suite as is -> ${LV[r0.level]} (control); A91 renamed out -> ${LV[r1.level]} ${JSON.stringify(r1.causes || [])} ` +
				`${/A91 is GONE/.test(r1.text) ? "names it" : `SAID: ${r1.text.slice(0, 90)}`} (want warn on arms-gone:A91); ` +
				`a close naming it -> ${/✓ CLOSED/.test(closed.stdout || "") ? "CLOSED" : "NOT CLOSED"} (exit ${closed.status}${redsOf(closed)}), the next run -> ${LV[r2.level]} (want ok: the removal is the baseline); ` +
				`A91 restored -> ${LV[r3.level]} (want ok: an addition never warns)`)
		}

		// ── a red names its cause, with no failed arm and after one (A134's review, round 2, G5; round 4, note 5) ──────
		//
		// The watchdog refusing its arguments exits 2 and prints a usage line, no ✗: the row said "0 FAILED, 0 passed" and
		// nothing more. Round 3 (finding 4): a stub whose reason is its ONLY line could not see the row naming Node's trailer, nor a
		// signal death naming the last passing arm. So: a REAL crash (Node's stack and trailer after the reason) - after an arm
		// printed an error's text as data on stdout (round 4: stdout was searched first, so the row named that line); a suite that
		// passes an arm and is then SIGKILLed, as oomd does; one that FAILS an arm first (round 4: the kill went unnamed whenever a ✗
		// line existed); the control, the suite with no reason, exits 5 (finding 5: the same 3 in both runs passed a boot printing a
		// constant). The cause each declares is its exit (finding 7), or its signal (round 4: a kill and a crash both said exit:1).
		// Round 5 (A134's review, F3 and F6, each measured on full boots of c1e6c88): a line the SUITE prints is data - an arm's
		// two-line detail forging the kill line before a failed arm (the row invented a SIGKILL), a usage line on stderr before a
		// real SIGKILL (the row named a refusal and lost the kill), a forged SIGTERM before a real SIGKILL (the row said SIGTERM) -
		// and a death by a real-time signal Node cannot name (34), which reaches the watchdog as exit 0 (the row was GREEN).
		// Round 6 (A134's review, F7, measured on full boots of ee66793): the leg armed neither the tag's EXACTNESS nor the closing line's
		// POSITION - a row taking any 16-hex tag, or the closing line anywhere on stdout, kept all eight clauses. So: a kill line tagged
		// by another run (a nested boot, a stale capture), then a failed arm; and the closing line inside an arm's detail, not last,
		// then a death by signal 34. Not armed, named: a suite that READS the tag from /proc/<ppid>/cmdline can forge the line
		// (measured by the review, X3) - the threat model is an accidental forgery, never a suite that means to.
		// Round 7 (A134's review, F9, measured with boot's `wd` cut out on real watchdog output): the leg armed the tag's EXACTNESS
		// (X1) but not its PRESENCE - a row reading this run's tag OR none ("a hand run's grammar") kept all ten clauses. So: an
		// UNTAGGED kill line at column 0 (X4, a nested hand run's line or a suite quoting one), then a failed arm.
		{
			const ap = join(pkg, "test", "attack.mjs")
			const src = readFileSync(ap, "utf8")
			writeFileSync(ap, 'console.log("TypeError: an arm printed this as data, not the cause"); throw new Error("A-REASON-THE-ROW-MUST-CARRY 4711")\n')
			const said = run(false).rows
			writeFileSync(ap, 'console.log("  ✓ A1 a passing arm"); process.kill(process.pid, "SIGKILL")\n')
			const killed = run(false).rows
			writeFileSync(ap, 'console.log("  ✓ A1 a passing arm"); console.log("  ✗ A2 an arm that failed"); process.kill(process.pid, "SIGKILL")\n')
			const failedKilled = run(false).rows
			writeFileSync(ap, "process.exit(5)\n")
			const mute = run(false).rows
			writeFileSync(ap, 'console.log("  ✓ A1 a passing arm whose detail spans two lines:\\n    GATE-WATCHDOG suite killed by SIGKILL"); console.log("  ✗ A2 an arm that failed"); process.exit(1)\n')
			const forgedKill = run(false).rows
			writeFileSync(ap, 'process.stderr.write("GATE-WATCHDOG usage: <suite file> <silence ms, a whole number> - got []\\n"); console.log("  ✓ A1 a passing arm"); process.kill(process.pid, "SIGKILL")\n')
			const forgedUsage = run(false).rows
			writeFileSync(ap, 'console.log("  ✓ A1 a passing arm whose detail spans two lines:\\n    GATE-WATCHDOG suite killed by SIGTERM"); process.kill(process.pid, "SIGKILL")\n')
			const forgedTerm = run(false).rows
			writeFileSync(ap, 'console.log("  ✓ A1 a passing arm"); process.kill(process.pid, 34)\n')
			const unnamed = run(false).rows
			writeFileSync(ap, 'console.log("  ✓ A1 a passing arm"); console.log("GATE-WATCHDOG 0123456789abcdef suite killed by SIGKILL"); console.log("  ✗ A2 an arm that failed"); process.exit(1)\n')
			const foreignTag = run(false).rows
			writeFileSync(ap, 'console.log("  ✓ A1 an arm whose detail carries a nested run:\\n✓ all adversarial checks passed"); console.log("  ✓ A2 a passing arm"); process.kill(process.pid, 34)\n')
			const closedEarly = run(false).rows
			writeFileSync(ap, 'console.log("  ✓ A1 a passing arm"); console.log("GATE-WATCHDOG suite killed by SIGKILL"); console.log("  ✗ A2 an arm that failed"); process.exit(1)\n')
			const untaggedKill = run(false).rows
			writeFileSync(ap, src)
			// The gate row and its detail rows: the unlabelled rows right after it.
			const detail = (rows) => { const i = rows.findIndex((r) => r.label === "gate"); if (i < 0) return null; const more = []; for (let j = i + 1; j < rows.length && rows[j].label === ""; j++) more.push(rows[j]); return { gate: rows[i], next: more[0] || { text: "" }, more } }
			const s = detail(said), k = detail(killed), f = detail(failedKilled), m = detail(mute)
			const fk = detail(forgedKill), fu = detail(forgedUsage), ft = detail(forgedTerm), un = detail(unnamed), fo = detail(foreignTag), ce = detail(closedEarly), ut = detail(untaggedKill)
			const cz = (d) => JSON.stringify((d && d.gate.causes) || [])
			const texts = (d) => d.more.map((r) => r.text.slice(0, 60)).join(" | ")
			const got = (d) => (d ? `${LV[d.gate.level]} ${cz(d)}, then ${texts(d) || "nothing"}` : "no gate row")
			assert("gate: a red names its cause - with no failed arm, a signal death after one, never from a line the suite printed, and an exit 0 the suite never closed",
				!!s && s.gate.level === RED && /^exit 1: Error: A-REASON-THE-ROW-MUST-CARRY 4711/.test(s.next.text) && cz(s) === '["exit:1"]' &&
				!!k && k.gate.level === RED && /^exit 1: GATE-WATCHDOG suite killed by SIGKILL/.test(k.next.text) && cz(k) === '["signal:SIGKILL"]' &&
				!!f && f.gate.level === RED && cz(f) === '["failed:A2","signal:SIGKILL"]' &&
				/^✗ A2 an arm that failed/.test(f.next.text) && f.more.slice(1).some((r) => /^exit 1: GATE-WATCHDOG suite killed by SIGKILL/.test(r.text)) &&
				!!m && m.gate.level === RED && /^exit 5: no output at all/.test(m.next.text) && cz(m) === '["exit:5"]' &&
				!!fk && fk.gate.level === RED && cz(fk) === '["failed:A2"]' && /^✗ A2 an arm that failed/.test(fk.next.text) && !fk.more.some((r) => /GATE-WATCHDOG/.test(r.text)) &&
				!!fu && fu.gate.level === RED && cz(fu) === '["signal:SIGKILL"]' && /^exit 1: GATE-WATCHDOG suite killed by SIGKILL/.test(fu.next.text) &&
				!!ft && ft.gate.level === RED && cz(ft) === '["signal:SIGKILL"]' && /^exit 1: GATE-WATCHDOG suite killed by SIGKILL/.test(ft.next.text) &&
				!!un && un.gate.level === RED && cz(un) === '["exit:0-unclosed"]' && /^exit 0: the suite never printed its closing line/.test(un.next.text) &&
				!!fo && fo.gate.level === RED && cz(fo) === '["failed:A2"]' && /^✗ A2 an arm that failed/.test(fo.next.text) && !fo.more.some((r) => /GATE-WATCHDOG/.test(r.text)) &&
				!!ce && ce.gate.level === RED && cz(ce) === '["exit:0-unclosed"]' && /^exit 0: the suite never printed its closing line/.test(ce.next.text) &&
				!!ut && ut.gate.level === RED && cz(ut) === '["failed:A2"]' && /^✗ A2 an arm that failed/.test(ut.next.text) && !ut.more.some((r) => /GATE-WATCHDOG/.test(r.text)),
				`a suite crashing with a reason, an error's text on its stdout -> ${s ? `${LV[s.gate.level]} ${cz(s)}, then "${s.next.text.slice(0, 80)}"` : "no gate row"} (want RED ["exit:1"], then "exit 1: Error: <the reason>", stderr's); ` +
				`a passing arm, then SIGKILL -> ${k ? `${LV[k.gate.level]} ${cz(k)}, then "${k.next.text.slice(0, 80)}"` : "no gate row"} (want ["signal:SIGKILL"], the signal named, never the arm); ` +
				`a failed arm, then SIGKILL -> ${f ? `${LV[f.gate.level]} ${cz(f)}, then ${texts(f)}` : "no gate row"} (want ["failed:A2","signal:SIGKILL"], the ✗ row, then the kill); ` +
				`the suite with no reason, exit 5 (control) -> ${m ? `${LV[m.gate.level]} ${cz(m)}, then "${m.next.text.slice(0, 80)}"` : "no gate row"} (want RED ["exit:5"], "exit 5: no output at all"); ` +
				`an arm's detail forging the kill line, then a failed arm -> ${got(fk)} (want ["failed:A2"], the ✗ row, no watchdog row); ` +
				`a usage line on the suite's stderr, then a real SIGKILL -> ${got(fu)} (want ["signal:SIGKILL"] and the kill); ` +
				`a forged SIGTERM line, then a real SIGKILL -> ${got(ft)} (want ["signal:SIGKILL"]); ` +
				`a passing arm, then a death by signal 34 -> ${got(un)} (want RED ["exit:0-unclosed"], never a green); ` +
				`a kill line tagged by ANOTHER run, then a failed arm -> ${got(fo)} (want ["failed:A2"], no watchdog row); ` +
				`the closing line inside an arm's detail, not last, then a death by signal 34 -> ${got(ce)} (want RED ["exit:0-unclosed"]); ` +
				`an UNTAGGED kill line at column 0, then a failed arm -> ${got(ut)} (want ["failed:A2"], no watchdog row)`)
		}

		// ── F3: mail for an agent NO ROSTER accounts for ─────────────────────────────────
		//
		// `pending` is a walk of the inbox tree; `stranded` is computed from the roster. When
		// they disagree the row took the GREEN branch and made a positive claim about that
		// mail - "in flight to a running agent" - about a message nothing will ever deliver.
		// ONE VARIABLE against the STRANDED arm above: the agent's entry in config.json.
		{
			const cfgPath = join(proj, ".comm", "config.json")
			const cfg = readFileSync(cfgPath, "utf8")
			const msg2 = join(proj, ".comm", "inbox", "app", "0009-orphan.json")
			mkdirSync(dirname(msg2), { recursive: true })
			writeFileSync(msg2, JSON.stringify({ id: "0009-orphan", to: "app" }))
			const withRoster = run(true).rows.find((r) => r.label === "field:proj") || { level: -1, text: "" }
			writeFileSync(cfgPath, JSON.stringify({ leader: "leader", agents: { leader: "." } }))
			const without = run(true).rows.find((r) => r.label === "field:proj") || { level: -1, text: "" }
			writeFileSync(cfgPath, cfg)
			rmSync(msg2, { force: true })
			assert("field: mail addressed to nobody on the roster",
				/NOT RUNNING/.test(withRoster.text) && withRoster.level === WARN &&
				/ON NO ROSTER/.test(without.text) && without.level === WARN,
				`the same message, agent IN the roster -> ${LV[withRoster.level]} "${(withRoster.text.match(/⚠ [^-]*/) || [""])[0].trim().slice(0, 44)}" (control); ` +
				`agent removed from config.json -> ${LV[without.level]} ${/ON NO ROSTER/.test(without.text) ? "says it is unaddressable" : `SAID: ${without.text.slice(0, 60)}`}`)
		}

		// ── F8/F14: every claim state reaches the row, in claim.mjs's own words ──────────
		//
		// The row reported two of the five states `read()` returns and dropped `corrupt`,
		// `unknown` and `unreadable` - and it re-derived the sentence for `gone` from `state`
		// alone, announcing a claim the tool had itself predicted would read as gone
		// (`holder: "self"`) as evidence of a crash, at every session start.
		{
			const cdir = join(proj, ".comm", "claims")
			mkdirSync(cdir, { recursive: true })
			const rowNow = () => run(true).rows.find((r) => r.label === "field:proj") || { level: -1, text: "" }
			writeFileSync(join(cdir, "port:4173.json"), "not a claim at all\n")
			writeFileSync(join(cdir, "port:5555.json"), JSON.stringify({ v: 1, at: new Date().toISOString(),
				resource: "port:5555", by: "db", pid: 4194303, purpose: "pg" }) + "\n")
			writeFileSync(join(cdir, "port:6000.json"), JSON.stringify({ v: 1, at: new Date().toISOString(),
				resource: "port:6000", by: "db", pid: 4194303, start: 1, boot: "not-this-boot", holder: "self", purpose: "a short-lived command" }) + "\n")
			const seen = rowNow()
			const stillThere = existsSync(join(cdir, "port:4173.json"))
			rmSync(cdir, { recursive: true, force: true })
			assert("field: a claim boot cannot read is not silence",
				seen.level === WARN && /port:4173/.test(seen.text) && /port:5555/.test(seen.text) &&
				/nothing crashed/.test(seen.text) && stillThere,
				`corrupt+unknown+self-held planted -> ${LV[seen.level]}; names the corrupt one=${/port:4173/.test(seen.text)}, ` +
				`the unjudgeable one=${/port:5555/.test(seen.text)}, and says the self-held one is NOT a crash=${/nothing crashed/.test(seen.text)}; ` +
				`the corrupt file was left where it was by a READ=${stillThere} (a listing that moves files makes the next boot blind)`)
		}

		// A GONE-HOLDER CLAIM GATES, alone (review #11 R4 reversed its demotion the same day: the
		// ack "only that leader can release them" was false - `release` refuses only a LIVE
		// holder - and one of work's two was this repo's own debris). The arm above plants three
		// states at once; this one isolates `gone`, so a demotion of it alone cannot hide.
		{
			const cdir = join(proj, ".comm", "claims")
			mkdirSync(cdir, { recursive: true })
			writeFileSync(join(cdir, "port:7000.json"), JSON.stringify({ v: 1, at: new Date().toISOString(),
				resource: "port:7000", by: "db", pid: 4194303, start: 1, boot: "not-this-boot", holder: "session", purpose: "pg" }) + "\n")
			const r = run(true).rows.find((x) => x.label === "field:proj") || { level: -1, text: "" }
			rmSync(cdir, { recursive: true, force: true })
			assert("field: a gone-holder claim gates, on its own",
				r.level === WARN && /⚠ CLAIM port:7000: HOLDER IS GONE/.test(r.text),
				`one claim, holder gone -> ${LV[r.level]} (want warn); named=${/port:7000/.test(r.text)}`)
		}

		// A FIELD THE OWNER DECLARED DORMANT (FINDINGS.md#dormant-field): the same gone-holder claim is printed and
		// does not gate, and its tool's state still does. ONE VARIABLE against the arm above: FIELDS.json. Then
		// drift in the dormant field must still be RED, and an unreadable FIELDS.json must make nothing dormant.
		{
			const cdir = join(proj, ".comm", "claims")
			mkdirSync(cdir, { recursive: true })
			writeFileSync(join(cdir, "port:7000.json"), JSON.stringify({ v: 1, at: new Date().toISOString(),
				resource: "port:7000", by: "db", pid: 4194303, start: 1, boot: "not-this-boot", holder: "session", purpose: "pg" }) + "\n")
			const fp = join(pkg, "FIELDS.json")
			const rowNow = () => run(true).rows.find((x) => x.label === "field:proj") || { level: -1, text: "" }
			writeFileSync(fp, JSON.stringify({ dormant: { proj: { by: "owner", since: "2026-09-19", why: "not launched; keep its bus current" } } }))
			const asleep = rowNow()
			const stub = join(proj, "app", ".claude", "comm-hook.mjs")
			const stubWas = readFileSync(stub, "utf8")
			writeFileSync(stub, stubWas + "\n// drifted\n")
			const asleepDrift = rowNow()
			writeFileSync(stub, stubWas)
			// Review #12 F1: a claim the TOOL cannot read gates even when dormant, and a start after the decision wakes it.
			const cpath = join(cdir, "port:7000.json"), claimWas = readFileSync(cpath, "utf8")
			writeFileSync(cpath, "{ bytes this version cannot read")
			const asleepCorrupt = rowNow()
			writeFileSync(cpath, claimWas)
			const hlog = join(proj, ".comm", "handoff", "fx-woke.log")
			mkdirSync(dirname(hlog), { recursive: true })
			writeFileSync(hlog, JSON.stringify({ v: 1, at: "2026-09-20T08:00:00.000Z", event: "start", agent: "leader", session: "woke" }) + "\n")
			const woke = rowNow()
			rmSync(hlog, { force: true })
			writeFileSync(fp, "{ not json")
			const unreadable = rowNow()
			rmSync(fp, { force: true }); rmSync(cdir, { recursive: true, force: true })
			assert("field: a dormant field shows its own operations and gates only on its tool",
				asleep.level === OK && /◦ CLAIM port:7000/.test(asleep.text) && /DORMANT \(owner, 2026-09-19\)/.test(asleep.text) &&
				asleepDrift.level === RED && unreadable.level === WARN && /FIELDS\.json could not be read/.test(unreadable.text) &&
				asleepCorrupt.level === WARN && woke.level === WARN && /IT IS AWAKE: 'leader' started/.test(woke.text),
				`dormant + gone claim -> ${LV[asleep.level]} (want ok, printed and marked); dormant + a drifted stub -> ${LV[asleepDrift.level]} (want RED); ` +
				`FIELDS.json unreadable -> ${LV[unreadable.level]} (want warn, says so); dormant + a CORRUPT claim -> ${LV[asleepCorrupt.level]} (want warn: the tool's state); ` +
				`dormant + a start after the decision -> ${LV[woke.level]} (want warn, AWAKE)`)
		}

		// ── F13: --hook writes two instruments and --root governs one ────────────────────
		//
		// The ledger damage is confined to the root you name; the registry write is not - it
		// lands on the machine, on the LIVE session, and bin/context.mjs is keyed on it. A
		// probe rooted at a throwaway checkout replaced the reviewer's own entry with a
		// scratchpad transcript path while review #7 was being written.
		//
		// THE ARM MUST NOT BE THE DEFECT: CLAUDE_COMM_RUNTIME is what the refusal keys on, so
		// it is unset for the child - and XDG_RUNTIME_DIR is pointed at a throwaway, so if the
		// refusal ever fails the damage lands in the fixture rather than on this machine.
		{
			const other = join(tmp, "other-tree")
			mkdirSync(join(other, "bin"), { recursive: true })
			cpSync(join(pkg, "bin"), join(other, "bin"), { recursive: true })
			const ledgerOf = (root) => {
				const r = spawnSync(process.execPath, [join(pkg, "bin", "ledger.mjs"), "--json", "--root", root], { encoding: "utf8" })
				try { return JSON.parse(r.stdout).starts.cold } catch { return -1 }
			}
			const env = { ...process.env, XDG_RUNTIME_DIR: join(tmp, "f13-runtime") }
			delete env.CLAUDE_COMM_RUNTIME
			const before13 = ledgerOf(other)
			const refused = spawnSync(process.execPath, [SELFFILE, "--fast", "--hook", "--json", "--root", other, "--field", tmp],
				{ encoding: "utf8", env, input: JSON.stringify({ source: "startup", transcript_path: join(tmp, "x.jsonl") }) })
			const after13 = ledgerOf(other)
			// POSITIVE CONTROL: the same command with the registry redirected, which is what
			// the arms and any honest experiment already do. It must NOT be refused.
			const allowed = spawnSync(process.execPath, [SELFFILE, "--fast", "--hook", "--json", "--root", other, "--field", tmp],
				{ encoding: "utf8", env: { ...env, CLAUDE_COMM_RUNTIME: join(tmp, "f13-runtime2") },
				  input: JSON.stringify({ source: "startup", transcript_path: join(tmp, "x.jsonl") }) })
			assert("hook: --root elsewhere without a redirected registry is refused",
				// NOT `status === 0`: a boot's exit code reports its ROWS, and a bare checkout in a
				// temp directory has red ones. The property is that the call was not REFUSED and
				// the start landed - measured, the first version of this arm demanded exit 0 and
				// failed on a healthy refusal-free run, which is an arm asserting a different
				// variable than the one in its title.
				refused.status === 2 && /governs one/.test(refused.stdout) && after13 === before13 &&
				allowed.status !== 2 && ledgerOf(other) === before13 + 1,
				`--hook --root <other> with CLAUDE_COMM_RUNTIME unset -> exit ${refused.status} (want 2), ` +
				`that tree's ledger ${before13} -> ${after13} (must not move); ` +
				`positive control, the same call with the registry redirected -> exit ${allowed.status} (any but 2), ledger -> ${ledgerOf(other)} (want ${before13 + 1})`)
		}
	}

	// THE LAST PROVE-RED ON THE GATE ROW (LESSONS.md §19: none recorded for three weeks, three releases out without one, and
	// nothing said so). ONE VARIABLE, the record this control writes at its end, moved one case at a time and written by that
	// same writer (`writeProveRed`) - so the arm also proves the row reads what the control writes. The stale case sits ONE
	// DAY before the newest release in the fixture's CHANGELOG.md and its twin ON that day must stay green: the boundary,
	// both sides. POSITIVE CONTROLS: a fresh green record leaves the row where the gate put it (--fast unknown, full ok) and
	// names its day; the seed put back at the end does the same - without them a row that always warned passes every case.
	// ROUND 2 (exchange/REVIEW-cheap-prove-red-1.md): every record here has the shape a real run writes - the fixture's own
	// newest label in `release`, its own detector's hash, a clean tree - so the positive control is also the case R3's clause
	// exempts (a label the tree HAD), and the new cases move one field each: a label it LACKED on the release's own day (R3),
	// a dirty proof and another detector's bytes (R4), a run started after the record, alive and then gone (R5).
	{
		const PRN = "gate: the last prove-red is shown, and warns when it is missing, stale, red, unreadable, dirty, of another detector or unfinished"
		const recP = join(pkg, PROVE_RED_FILE), today = new Date().toISOString().slice(0, 10)
		// The release and the detector's bytes, read here by the arm's own code and never by the detector's: an arm that asks
		// the code under test where the boundary is cannot see the boundary move.
		const relM = /^## (\S+) — bus print `[0-9a-f]{12}` — (\d{4}-\d{2}-\d{2})/m.exec(readFileSync(join(pkg, "CHANGELOG.md"), "utf8")) || []
		const relLabel = relM[1] || null, relDay = relM[2] || null
		const ownDetector = createHash("sha256").update(readFileSync(join(pkg, "bin", "boot.mjs"))).digest("hex").slice(0, 12)
		const fresh = (extra = {}) => writeProveRed(pkg, { v: 1, at: new Date().toISOString(), secs: 2700, verdict: "green", failed: 0, ran: 90, head: "fixture",
			release: relLabel, detector: ownDetector, dirty: false, ...extra })
		const gateOf = (fast) => rowOf(run(fast), "gate")
		const cz = (r) => JSON.stringify((r.causes || []).filter((c) => /^prove-red:/.test(c)))
		const hourAgo = () => new Date(Date.now() - 36e5).toISOString(), dead = spawnSync(process.execPath, ["-e", ""]).pid
		run(false)   // a green recorded on these bytes, so --fast says unknown and not "never recorded green"
		fresh(); const okFast = gateOf(true), okFull = gateOf(false)
		rmSync(recP, { force: true }); const noneFast = gateOf(true), noneFull = gateOf(false)
		const dayBefore = relDay ? new Date(Date.parse(relDay) - 864e5).toISOString() : "2000-01-01T00:00:00.000Z"
		fresh({ at: dayBefore, release: null }); const stale = gateOf(true)
		fresh({ at: relDay ? `${relDay}T00:00:00.000Z` : "2000-01-01T00:00:00.000Z", release: null }); const sameDay = gateOf(true)
		fresh({ at: relDay ? `${relDay}T00:00:00.000Z` : "2000-01-01T00:00:00.000Z", release: "an-older-release" }); const lacked = gateOf(true)
		fresh({ verdict: "red", failed: 2 }); const red = gateOf(true)
		writeFileSync(recP, "{ not json"); const corrupt = gateOf(true)
		fresh({ dirty: true }); const dirty = gateOf(true)
		// CHECK-fix4 S1: a record whose `git status` gave no answer (`dirty: null`) SAYS so and warns. ONE variable against `okFast` (`dirty: false`): that field.
		fresh({ dirty: null }); const unread = gateOf(true)
		fresh({ detector: "000000000000" }); const otherDet = gateOf(true)
		// R5 / N4 (round 3): a run is the process (pid, start time, boot), as the registry judges one. `me` is this run's key.
		const me = { pid: process.pid, start: startTimeOf(process.pid), boot: bootId() }
		fresh({ at: hourAgo(), started: { at: new Date().toISOString(), ...me } }); const running = gateOf(true)
		// The reviewer's planted foreign pid: a LIVE process whose argv even says `bin/boot.mjs --prove-red` (what round 2's
		// command-line test accepted), holding a pid the record took at another start time - a crashed run's pid, reused.
		const foreign = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)", join(tmp, "another-tree", "bin", "boot.mjs"), "--prove-red"], { stdio: "ignore" })
		foreign.unref()
		const foreignUp = (() => { const d = Date.now() + 5000; while (Date.now() < d && startTimeOf(foreign.pid) === null) {} return startTimeOf(foreign.pid) !== null })()
		fresh({ at: hourAgo(), started: { at: new Date().toISOString(), pid: foreign.pid, start: me.start, boot: me.boot } }); const reused = gateOf(true)
		try { foreign.kill("SIGKILL") } catch {}
		fresh({ at: hourAgo(), started: { at: new Date().toISOString(), pid: dead, start: me.start, boot: me.boot } }); const crashed = gateOf(true)
		writeProveRed(pkg, { started: { at: new Date().toISOString(), pid: dead, start: me.start, boot: me.boot } }); const firstCrashed = gateOf(true)
		seedProveRed(); const back = gateOf(true)
		const names = (r) => new RegExp(`prove-red ${today} \\(\\d+[smhd] ago\\): \\S+, green`).test(r.text)
		assert(PRN,
			!!relDay && !!relLabel && okFast.level === UNKNOWN && names(okFast) && cz(okFast) === "[]" && okFull.level === OK && names(okFull) &&
			noneFast.level === WARN && cz(noneFast) === '["prove-red:none"]' && /NO prove-red recorded/.test(noneFast.text) &&
			noneFull.level === WARN && JSON.stringify(noneFull.causes || []) === '["prove-red:none"]' &&
			stale.level === WARN && cz(stale) === '["prove-red:stale"]' && /OLDER than release \S+/.test(stale.text) &&
			sameDay.level === UNKNOWN && cz(sameDay) === "[]" &&
			lacked.level === WARN && cz(lacked) === '["prove-red:stale"]' &&
			red.level === WARN && cz(red) === '["prove-red:red"]' && /RED \(2 row/.test(red.text) &&
			corrupt.level === WARN && cz(corrupt) === '["prove-red:unreadable"]' &&
			dirty.level === WARN && cz(dirty) === '["prove-red:dirty"]' && /DIRTY/.test(dirty.text) &&
			unread.level === WARN && cz(unread) === '["prove-red:dirty-unknown"]' && /state was NOT read/.test(unread.text) && !/DIRTY/.test(unread.text) &&
			otherDet.level === WARN && cz(otherDet) === '["prove-red:detector"]' && /boot\.mjs CHANGED since/.test(otherDet.text) &&
			running.level === UNKNOWN && cz(running) === "[]" && /RUNNING since/.test(running.text) &&
			foreignUp && reused.level === WARN && cz(reused) === '["prove-red:unfinished"]' && /NEVER FINISHED/.test(reused.text) && !/RUNNING/.test(reused.text) &&
			crashed.level === WARN && cz(crashed) === '["prove-red:unfinished"]' && /NEVER FINISHED/.test(crashed.text) &&
			firstCrashed.level === WARN && cz(firstCrashed) === '["prove-red:unfinished"]' && /NO prove-red finished yet/.test(firstCrashed.text) &&
			back.level === UNKNOWN && names(back),
			`a fresh green record of release ${relLabel || "NOT FOUND"} -> fast ${LV[okFast.level]} ${cz(okFast)}, full ${LV[okFull.level]}, its day named=${names(okFast) && names(okFull)} (want unknown [], ok: the POSITIVE CONTROL); ` +
			`none -> fast ${LV[noneFast.level]} ${cz(noneFast)}, full ${LV[noneFull.level]} ${JSON.stringify(noneFull.causes || [])} (want warn ["prove-red:none"] on both); ` +
			`no label, the day before release ${relDay || "NOT FOUND - this arm proves nothing"} -> ${LV[stale.level]} ${cz(stale)}; that release's own day -> ${LV[sameDay.level]} ${cz(sameDay)} (want warn stale, then unknown); ` +
			`that day, the tree LACKING it -> ${LV[lacked.level]} ${cz(lacked)} (want warn stale); ` +
			`red -> ${LV[red.level]} ${cz(red)}; corrupt -> ${LV[corrupt.level]} ${cz(corrupt)}; dirty -> ${LV[dirty.level]} ${cz(dirty)}; its tree's state not read -> ${LV[unread.level]} ${cz(unread)} (want warn ["prove-red:dirty-unknown"]); another detector -> ${LV[otherDet.level]} ${cz(otherDet)}; ` +
			`a run started and RUNNING (this one) -> ${LV[running.level]} ${cz(running)} ${/RUNNING since/.test(running.text) ? "says running" : "SAYS NOTHING"} (want unknown []); ` +
			`its pid held by ANOTHER live process, argv "--prove-red" (up=${foreignUp}) -> ${LV[reused.level]} ${cz(reused)} ${/RUNNING/.test(reused.text) ? "SAYS RUNNING" : "not running"} (want warn unfinished); ` +
			`started and gone -> ${LV[crashed.level]} ${cz(crashed)}; the first run gone -> ${LV[firstCrashed.level]} ${cz(firstCrashed)} (want warn unfinished on both); ` +
			`the seed put back -> ${LV[back.level]} (want unknown, named)`)
	}

	// A RECORD THAT CANNOT LAND LEAVES NO TEMP FILE (review round 2, R6): `writeProveRed` writes `<record>.tmp-<pid>` and renames
	// it; a rename that failed left the temp file, untracked in the proven tree, and the `tree` row warned at every boot after.
	// ONE VARIABLE: the record's path is a directory. POSITIVE CONTROLS: that write THROWS (the failure happened), and the
	// same write with the path free lands, alone in its directory.
	{
		const d = join(tmp, "r6-record")
		mkdirSync(join(d, PROVE_RED_FILE), { recursive: true })
		let threw = null
		try { writeProveRed(d, { v: 1 }) } catch (e) { threw = (e && e.code) || String(e) }
		const left = readdirSync(d).filter((n) => n.startsWith(`${PROVE_RED_FILE}.tmp-`))
		rmSync(join(d, PROVE_RED_FILE), { recursive: true, force: true })
		let landed = false
		try { writeProveRed(d, { v: 1 }); landed = existsSync(join(d, PROVE_RED_FILE)) && readdirSync(d).length === 1 } catch {}
		assert("prove-red: a record that cannot land leaves no temp file behind", !!threw && left.length === 0 && landed,
			`the record's path a directory -> threw ${threw || "NOTHING"} (want a throw: the failure), left ${left.length ? left.join(", ") : "no temp file"} (want none); ` +
			`the same write, the path free -> landed alone=${landed} (the POSITIVE CONTROL)`)
	}

	// ONE RUN AT A TIME (round 3, review 2's N5): a --prove-red started in a tree whose record holds the `started` of a LIVE
	// run is refused, and writes nothing. ONE VARIABLE, that `started`'s process: this run (alive), or a pid that is gone.
	// POSITIVE CONTROL: gone, the same command is NOT refused - it records its own start, and is killed there (run on, it
	// would be a whole nested control). Both in the fixture, their temp files under this run's.
	{
		const ONE = "prove-red: a second run in a tree where one is RUNNING is refused, and writes nothing"
		// S1 (review 1): its nested runs are `--prove-red` with NO `--only` (only an unfiltered run records its own start: that is its positive control), which the orphan
		// guard refuses when this control has no session above it. So: ✗ COULD NOT RUN with the launch to use, never a pass and never a red for the wrong property.
		if (wanted(ONE) && !(PROVE_RED_WORLD && PROVE_RED_WORLD.ok)) assert(ONE, false, `no nested run was made${noSessionHere()}`)
		else if (wanted(ONE)) {
			const recP = join(pkg, PROVE_RED_FILE), nestedTmp = join(tmp, "one-at-a-time"); mkdirSync(nestedTmp, { recursive: true })
			const me = { pid: process.pid, start: startTimeOf(process.pid), boot: bootId() }, dead = spawnSync(process.execPath, ["-e", ""]).pid
			const argv = [join(pkg, "bin", "boot.mjs"), "--prove-red"], env = { ...process.env, TMPDIR: nestedTmp }
			const rec = { v: 1, at: new Date(Date.now() - 36e5).toISOString(), secs: 2700, verdict: "green", failed: 0, ran: 90, head: "fixture", release: null, detector: null, dirty: false }
			writeProveRed(pkg, { ...rec, started: { at: new Date().toISOString(), ...me } })
			const before = readFileSync(recP, "utf8")
			const busy = spawnSync(process.execPath, argv, { encoding: "utf8", env, timeout: 20000, killSignal: "SIGKILL" })
			const untouched = readFileSync(recP, "utf8") === before, said = /another --prove-red is RUNNING in this tree/.test(busy.stdout || "")
			writeProveRed(pkg, { ...rec, started: { at: new Date().toISOString(), pid: dead, start: me.start, boot: me.boot } })
			const free = spawn(process.execPath, argv, { env, stdio: "ignore" })
			let own = false
			const nap = new Int32Array(new SharedArrayBuffer(4))
			for (const until = Date.now() + 20000; Date.now() < until && !own; Atomics.wait(nap, 0, 0, 20)) {
				try { own = JSON.parse(readFileSync(recP, "utf8")).started.pid === free.pid } catch {}
			}
			try { free.kill("SIGKILL") } catch {}
			seedProveRed()
			assert(ONE, busy.status === 2 && said && untouched && own,
				`the record's run ALIVE (this one) -> exit ${busy.status ?? busy.signal} ${said ? "says RUNNING" : "SAYS NOTHING"}, the record ${untouched ? "untouched" : "WRITTEN"} ` +
				`(want 2, says, untouched); the same run GONE -> ${own ? "not refused: it recorded its own start" : "NEVER RECORDED ITS START"} (the POSITIVE CONTROL)`)
		}
	}

	console.log(`\n  session: INFORMATIONAL - reports /proc, has no failing state, is not a gate`)
	// R5: the archive row said "tracked" when git had been asked nothing at all.
	{
		const nogit = join(tmp, "nogit")
		mkdirSync(nogit)
		for (const e of readdirSync(pkg)) {
			if (e === ".git") continue
			cpSync(join(pkg, e), join(nogit, e), { recursive: true })
		}
		const r = spawnSync(process.execPath, [SELFFILE, "--json", "--fast", "--root", nogit, "--field", tmp], { encoding: "utf8" })
		let res = { rows: [] }
		try { res = JSON.parse(r.stdout) } catch {}
		const lv = level(res, "archive")
		assert("R5 no git means UNKNOWN, not 'tracked'", lv === UNKNOWN,
			`archive in a directory with no repository -> ${LV[lv]}`)
	}

	{
		const realAfter = snapReal()
		const changed = [], vanished = [], leaked = [], foreign = [], departed = [], relived = []
		for (const [f, v] of realBefore) {
			// A vanished entry is damage ONLY if its session is still alive. This control cannot
			// kill a live process, so an entry that went away while its pid died is ATTRITION —
			// the world moving during a 12-minute run, which on this machine means an owner
			// restarting windows. Measured 2026-09-07: four entries vanished, all four pids gone,
			// four new sessions started in the same window, and the arm called it damage. The
			// converse is the positive control and is still reported: an entry that disappeared
			// while its process LIVES is this control deleting somebody's registry.
			// FINDINGS.md#A20 — triage a red that arrives with no code change as evidence first.
			if (!realAfter.has(f)) {
				const pid = Number(String(f).replace(/\.json$/, ""))
				if (Number.isFinite(pid) && existsSync(`/proc/${pid}`)) vanished.push(f)
				else departed.push(f)
			}
			// A LIVE SESSION REWRITES ITS OWN ENTRY (2026-09-19): atlas's leader was compacted mid-run and its hook
			// re-recorded it, `source: compact`, pointing at its own real transcript - and this arm called it damage. The
			// only transcripts this control handles are its fixtures'. So the world moving (#A20) is narrow: the pid still
			// LIVES and its entry now names a REAL Claude transcript (~/.claude/projects/). Anything else stays damage -
			// this arm exists because a probe once rewrote a live entry to a SCRATCHPAD path, outside any fixture.
			else if (realAfter.get(f).hash !== v.hash) {
				const t = realAfter.get(f).transcript, pid = Number(String(f).replace(/\.json$/, ""))
				const own = typeof t === "string" && !t.startsWith(tmp) && t.startsWith(join(homedir(), ".claude", "projects") + "/") &&
					Number.isFinite(pid) && existsSync(`/proc/${pid}`)
				;(own ? relived : changed).push(f)
			}
		}
		for (const [f, v] of realAfter) {
			if (realBefore.has(f)) continue
			;(v.transcript && v.transcript.startsWith(tmp) ? leaked : foreign).push(f)
		}
		const moved = changed.length + vanished.length + leaked.length
		assert("the control leaves the machine's real registry untouched", moved === 0,
			`${REAL_REG}: ` +
			(moved === 0 ? "no entry changed, vanished, or appeared carrying a fixture transcript"
				: `THIS CONTROL MOVED IT - changed ${JSON.stringify(changed)}, vanished ${JSON.stringify(vanished)}, fixture transcripts ${JSON.stringify(leaked)}`) +
			(foreign.length ? ` · ${foreign.length} session(s) started on this machine during the run (${foreign.join(", ")}) - the world moving, not this control` : "") +
			(relived.length ? ` · ${relived.length} live session(s) re-recorded themselves during the run (${relived.join(", ")}) to their own transcripts - the world moving, not this control` : "") +
			(departed.length ? ` · ${departed.length} session(s) ENDED during the run (${departed.join(", ")}) - their pids are gone, so this control did not remove them` : ""))
	}

	// A RUN THAT ASSERTED NOTHING IS NOT A PASS, and it used to print a tick and exit 0.
	// Review #8 ran --only with a substring matching no arm: 612 s, exit 0, final line
	// "✓ every arm matching ... passed". The caveat lived in the text and never in the
	// exit code, so any caller reading the status got a green control out of a filter typo.
	const nothingRan = ONLY && ran === 0
	// ITS OWN LENGTH AND VERDICT, RECORDED (LESSONS.md §19): beside .boot-state.json in the tree it proved, read by the gate
	// row. A filtered run is not a control and leaves the last record standing. A record that does not land fails the run:
	// the row would go on printing the previous one, and a control nobody can see is the one this record exists to end.
	const secs = Math.round((Date.now() - T0) / 1000)
	let recorded = null
	if (!ONLY) {
		try {
			writeProveRed(SELF, { v: 1, at: startedAt, end: new Date().toISOString(), secs, verdict: failed ? "red" : "green", failed, ran, head: provenHead, release: provenRelease,
				detector: provenDetector, dirty: provenDirty })
			recorded = true
		} catch (e) { recorded = (e && e.code) || String(e) }
	}
	console.log(`\n${failed ? `✗ ${failed} boot row(s) could NOT be reddened - that row is decoration`
		: nothingRan ? `✗ --only ${JSON.stringify(ONLY)} selected NO arm - ${skipped} skipped, NOTHING was asserted. This is not a control.`
		: skipped ? `✓ every arm matching ${JSON.stringify(ONLY)} passed - ⚠ ${skipped} SKIPPED: a filtered run is NOT a green control`
		: "✓ every gating boot row demonstrated able to go red"}`)
	console.log(`  ${secs} s (${age(secs * 1000)}) - ${recorded === true ? `recorded in ${join(SELF, PROVE_RED_FILE)}, which the gate row prints`
		: recorded === null ? "NOT recorded: a filtered run is not a control" : `✗ NOT RECORDED (${recorded}): the gate row goes on printing the previous one`}\n`)
	process.exit(failed || nothingRan || (recorded !== true && recorded !== null) ? 1 : 0)
}

/**
 * THE STUB SUITE a --prove-red fixture runs in place of test/attack.mjs (LESSONS.md §19). It prints what the gate row
 * parses (section 6): one `  ✓ A<n>` line per arm, a summary that is not itself counted (`^[^\S\n]+✓` - it starts at
 * column 0), and exits 0. Its first line is the real suite's `gate-docs` declaration, verbatim: the archive row and the
 * fingerprint read it. `check("A91 ` is the line "gate: an arm gone from a green suite" renames out. Three variables
 * from the environment, set only by the F2 arm: PROVE_RED_STUB_MARK (a file written when the suite starts),
 * PROVE_RED_STUB_RELEASE (a file it then waits for, written by that arm after its concurrent write) and
 * PROVE_RED_STUB_HOLD_MS (the most it waits) - a window that arm must land inside, which the real suite's ~1 000 s gave
 * for free, held open by a handshake and not by a delay (12 ms without it, measured 12-02). When it stops holding it
 * writes why into the mark, `released` or `expired` (`no-hold` with no hold): F2 asserts the handshake engaged.
 */
function stubSuite(real) {
	const decl = (/^\/\/\s*gate-docs:[^\n]*$/m.exec(real) || [""])[0]
	const arms = ["A1 the stub's first arm", "A2 the stub's second arm", "A3 the stub's third arm", "A91 the arm the arms-gone arm renames out"]
	return [decl,
		"// THE PROVE-RED STUB SUITE, written by bin/boot.mjs --prove-red into its throwaway fixture (`stubSuite`). Never a real tree's.",
		'import { writeFileSync, existsSync } from "node:fs"',
		"const mark = process.env.PROVE_RED_STUB_MARK, release = process.env.PROVE_RED_STUB_RELEASE, hold = Number(process.env.PROVE_RED_STUB_HOLD_MS) || 0",
		'if (mark) writeFileSync(mark, "started " + process.pid + "\\n")',
		'let held = hold > 0 ? "expired" : "no-hold"',
		'for (const end = Date.now() + hold; Date.now() < end;) { if (release && existsSync(release)) { held = "released"; break } await new Promise((r) => setTimeout(r, 20)) }',
		'if (mark) writeFileSync(mark, held + "\\n")',
		'const check = (name) => console.log("  ✓ " + name)',
		'console.log("adversarial gate - the prove-red stub\\n")',
		...arms.map((a) => `check(${JSON.stringify(a)})`),
		`console.log("\\n  ${arms.length} of ${arms.length} declared arms reported")`,
		'console.log("\\n✓ all adversarial checks passed")', ""].join("\n")
}
