#!/usr/bin/env node
/**
 * Claude Toolbox MUTATION RUNNER — does each gate redden for the property in its own title?
 *
 *   node test/mutate.mjs <mutants.json> [--jobs 1] [--baselines 2] [--timeout 3000]   baselines + every mutant, N suites at a time
 *   node test/mutate.mjs --baselines N [--jobs N]      N unmodified suites: the parallelism control
 *   node test/mutate.mjs <mutants.json> --check        the refusals, the spec, the arms' existence, the environment control: no copy, no suite
 *   (a batch with mutants prints the exact line to type - `setsid -f ... borne ...` - when it refuses. The first line MUTATE writes is
 *   `mutate: pid N, work dir W` (match `^mutate: pid`); in the log of the borne line it comes AFTER any `borne :` lines, because borne writes
 *   first: until `^mutate: pid` appears borne is still waiting (for the machine's heavy-command lock, up to 1 h, or for BORNE_MO of free memory)
 *   and `rien lancé` in the log means nothing ran. While borne waits for the LOCK there is no handle on it: `$XDG_RUNTIME_DIR/borne-lourde.lock.qui`
 *   names the lock's HOLDER, another command (CHECK-fix3 N3: in use at 09:33 on 12-08); once borne holds the lock its first line
 *   (`<project>/<dir> · pid <pid> · ...`) names THIS borne, the handle while it waits only for memory.)
 *
 * <mutants.json> is `[{ "name", "file", "find", "replace", "arm", "leg" }, ...]`. `file` is relative to the repo, `find` is the
 * source bytes EXACTLY as they sit in the file - in `install.mjs` the stub is a template literal, so its `${` is
 * written `\${` there, and a mutant must say so. Nothing is escaped for you: a runner that rewrote its input would
 * be one more thing between the mutant you meant and the one that ran. `arm` ("A132", or a list) is the arm the mutant is
 * MEANT to redden and `leg` is a substring one of that arm's red lines must carry: BOTH are required, a spec mutant without either is refused
 * at load (an arm red for any reason is what a load produces too, and is not the property the mutant removed), and so is an arm the suite does
 * not declare (`check("A<id> ` in its source: a typo costs nothing, not a whole run), and so is any key outside those six (a `"baseline": true`
 * would turn a mutant into a baseline that is never mutated: fix round 3, CHECK-fix2 N7). A mutant whose arm reddens WITHOUT its leg is WRONGLEG
 * and never counts toward exit 0.
 * 🔴 WHAT A LEG MUST CARRY (fix round 3, CHECK-fix2 N1/N2): the arm's ARMED STATE next to the conjunct, not the conjunct's `=false` alone. An arm
 * prints `<conjunct>=false` as well when its trial never armed (a bench that died in this run, a target that was never spawned): a bare
 * `reopenFromTheBenchAloneTakesNoSocket=false` reads REDDENED for a flake. So a leg is the control key's `=true` and the leg's `=false`, contiguous
 * as the arm prints them (`theBenchAloneIsListedWhereTheOldCodeWouldHaveTakenIt=true; reopenFromTheBenchAloneTakesNoSocket=false`), or the text
 * that names both the armed observation and the red one (`unmarked sleep: ran true, survived false`). And a leg that the GREEN baselines print
 * too names no property (the control's `called gone=false`, or a bare `=false`): a mutant whose leg occurs in ANY baseline's block of that arm is
 * WRONGLEG, never REDDENED.
 *
 * WHY IT EXISTS (2026-09-27). Every disposition here ends with a mutation table, and every one was run by a
 * scratch script, one suite after another: nine runs, ~15 min, on one core of twelve (`attack` is 51 s wall for
 * 47 s of CPU). The owner asked for faster tests that stay reliable. Parallel is the speed; these are the reliability:
 *
 *   · THE BASELINES RUN WITH THE MUTANTS, in the same batch, under the same load. A baseline that is not green on an ARM only makes the
 *     mutants aimed at that arm UNJUDGEABLE (the rest are judged against baselines that are green on their own arm); the whole batch is VOID only
 *     when a baseline did not finish, when baselines disagree on an arm, or when a baseline prints THE SELF-SCAN IS BROKEN (the suite saying its
 *     own output cannot be trusted). THE LOAD CONTROL IS THE SECOND BASELINE: a single baseline has none (it cannot disagree with itself), so a
 *     load-induced red in the only baseline reads as that arm being red and the line this tool prints carries `--baselines 2`. `--baselines N` alone
 *     is the control for the parallelism itself: measured 4 wide, 4/4 green (FINDINGS.md #review13, "one control run" - repeat it before trusting
 *     a wider N).
 *   · A MUTANT THAT DOES NOT APPLY IS REFUSED, never run. `find` must match exactly once; zero is an inert probe
 *     (the suite would be green for a mutation that never happened), two is an ambiguous one.
 *   · A MUTANT THAT LEAVES THE SUITE GREEN IS THE FINDING, and is printed as SURVIVED - never as a pass.
 *   · THE VERDICT IS PER ARM, against the batch's baselines (fix round 1, 2026-12-08, `REVIEW-mutate-git.md` S1). REDDENED: the
 *     mutant's own arm is green in EVERY baseline and red in the mutant. SURVIVED: green in every baseline, green in the mutant.
 *     UNJUDGEABLE (never a pass, never a red): the arm is red in a baseline, or absent from its output, or the mutant's own run prints THE
 *     SELF-SCAN IS BROKEN - nothing a mutant does to it means anything. DID NOT FINISH: no verdict. VOID: see the bullet above (a VOID batch
 *     prints each row's real cause: which baseline did not finish, or which arm they disagree on). Other arms that were green in the baseline and
 *     went red are printed as COLLATERAL, never as the verdict, and so is every `✗` line that is not an arm (a drain that did not finish, arms
 *     that never reported, an abort): in a baseline it is printed as a baseline fault, in a mutant next to its row.
 *     The red arms are read from each run's output, never listed here: a list written in five places is what drifts.
 *
 * Each run is a copy of the TRACKED tree as it is on disk now (uncommitted edits included, untracked files not), in
 * its own temporary directory. The suite finds everything relative to its own file, so a copy is a whole world.
 *
 * 🔴 A COPY IS A GIT CHECKOUT WITH THIS REPOSITORY'S HISTORY (2026-12-08, `exchange/ram-4`; `FINDINGS.md#mutate-copies`). It
 * was the tracked files and no `.git`, so every arm that asks git for an old commit (A142 reads install.mjs at efdca9b) read
 * "git gave efdca9b's installer=false" and the baseline was never green - every batch said VOID. Now: `git clone --shared
 * --no-checkout --template=` of this repo (objects are READ through `objects/info/alternates`, nothing is written into this
 * repo: no ref, no index, no hook, no `worktrees/` entry), then `origin` removed (a suite that pushed or fetched would meet
 * THIS repo), `core.hooksPath=/dev/null`, `read-tree HEAD`, and the tracked files copied over. A tracked file edited here reads as
 * modified there (not exact: its index is HEAD's, so a STAGED new file reads `??` and no symlink is kept; no arm reads `git status`
 * in its package), and a copy that cannot be made REFUSES the batch. Nothing is registered anywhere,
 * so a copy left by a killed batch is a folder in the temp dir and nothing else.
 *
 * 🔴 NO REAL `KITTY_*` IN A SUITE'S ENVIRONMENT (`LESSONS.md` §21 (1); fix round 1, review S3). A mutant removes a guard and a copy
 * inherits what this process holds: under `runner-unmarked-kill` (A153's guard "stop only a marked process" removed) an A119/A130
 * runner inherited `KITTY_PID` = the OWNER's kitty and would have sent it SIGTERM. The names are KEPT with inert values, not deleted:
 * `benchRun` rewrites `KITTY_LISTEN_ON`/`KITTY_PID`/`KITTY_WINDOW_ID` for a bench job only for a name already present (boot's gate always
 * has them, being run in a window), so deleting them made mutate's bench jobs differ from boot's and could call "reddened" a mutant the
 * gate lets through. `KITTY_PID=none` and `KITTY_WINDOW_ID=0` (the runner's `Number("none")` is NaN so `k>1` is false; kitten's ids start at 1),
 * `KITTY_LISTEN_ON=unix:/nonexistent/comm-mutate-no-kitty` (`reopen.mjs liveSock` asks kitten on it and gets a failure, so `anyKitty()`
 * takes over at reopen.mjs:590 - see THE LIMIT OF THE ISOLATION below; launch.mjs `ambient` matches no window, a socket that does not exist
 * answers nothing). Every other `KITTY_*` (`KITTY_PUBLIC_KEY`, `KITTY_INSTALLATION_DIR`) is dropped. `KITTY_PID` is `none`, NOT 0 (fix round 2,
 * CHECK N5): `process.kill(0, sig)` signals the caller's own process GROUP, which under the printed `setsid` line is the batch; `none` is still
 * present by name (so `benchRun` rewrites it for a bench job), the runner's `Number("none")` is NaN and `k>1` false, and `process.kill(NaN)` throws. The repo-location `GIT_*` variables are dropped too (a `GIT_DIR` would aim A107's commits at
 * another repository); `CLAUDE_COMM_*` are kept - none points at a window or a pid, and the arms set or delete the ones they read.
 * 🔴 NO HANDLE ON THE LEADER'S SESSION EITHER (fix rounds 2-3, CHECK N3 / CHECK-fix2 N5): every name starting `CLAUDE` (`CLAUDE_PID`,
 * `CLAUDECODE`, `CLAUDE_CODE_*` - among them the messaging socket and its token, a live handle on the session that started the batch - and
 * any other name under that prefix, e.g. `CLAUDE_EFFORT`) is dropped from every suite's environment, and so from every bench pane, EXCEPT an
 * ALLOW-list: `CLAUDE_COMM_*` and the two names this repo's own code reads (grep of bin/ test/ install.mjs: `CLAUDE_CONFIG_DIR` - who.mjs,
 * wake.mjs, install.mjs, the arms - and `CLAUDE_PROJECT_DIR` - install.mjs, boot.mjs's hook command, the arms).
 * The boundary is that PREFIX: Claude Code also sets names outside it (CHECK-fix3 N2, names compared: `AI_AGENT`, `GIT_EDITOR`,
 * `COREPACK_ENABLE_AUTO_PIN`, `NoDefaultCurrentDirectoryInExePath` - none a socket or a token, none read by this repo), and those pass. A mutant that got a real
 * `claude` started in a bench pane would otherwise hand it that socket. NAMES only are ever printed, here, in the output and in the reports:
 * never a value.
 * 🔴 A CONTROL RUNS BEFORE EVERY BATCH: a child is spawned with the exact environment a suite gets and the batch REFUSES unless that
 * child sees only the inert values, no `CLAUDE*` name outside the allow-list, a PWD that is its own cwd and no OLDPWD; its positive control plants a
 * real pid, a real-looking socket, a GIT_DIR, each Claude Code name known today, one name outside that list, a wrong PWD and an OLDPWD (fake
 * values) and the same detector must flag every one. The control spawns through `spawnSuite`, the function `runOne` spawns every suite with.
 *
 * 🔴 MUTANTS ALWAYS RUN ORPHANED (fix round 1, review S1; it replaces a first build that demanded the opposite). A batch holding ANY
 * mutant is REFUSED, with no override, when a `claude` or a `kitty` process is among its ancestors (the /proc walk itself - three witnesses
 * per hop, below - not `sessionPid()`: a batch started from the owner's plain terminal has no `claude` and still has his
 * window's shell above it). Why: the arms resolve a window by ancestry (`wake.resolveWindow`: the foreground process, else ANY
 * window whose shell is an ancestor - `FINDINGS.md#private-bench` S2), `plain-spawn` puts the bench kitty in the suite's own chain,
 * and a bench `ls` that fails in 5 s then finds the LEADER'S window, which three callers type into or split. Orphaned, no window is
 * above the suite. THE WALK FAILS CLOSED (fix round 2, CHECK N6): a hop other than pid 1 whose `/proc/<pid>/stat` or `comm` cannot be read, or
 * the hop cap reached, REFUSES (exit 2, naming the pid and the error) - a miss refuses; pid 1 ends the walk. ONLY `stat` and `comm` are mandatory:
 * `exe` is best-effort at EVERY hop, because `readlink /proc/<pid>/exe` fails for systemd --user (the reaper of every orphan here, measured on
 * pid 5040) as it does for pid 1, and requiring it would refuse every orphaned batch. Three witnesses, any one is a hit: `comm` and argv0's basename by PREFIX (`claude`, `kitty`: refusing more is the safe direction), and
 * `/proc/<pid>/exe` - a path SEGMENT `claude` (its exe here is `~/.local/share/claude/versions/2.1.332`, the basename is the version) or a
 * basename starting `kitty`; never a substring of the cmdline (mutate itself runs from `~/Dev/claude-comm`). The reader is a parameter, so both
 * fail-closed paths are probed. The refusal prints the line to type (`setsid -f` around `borne`, `--jobs 1 --baselines 2 --timeout 3000`, the
 * caps `BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000`, a `BORNE_DUREE` of runs x timeout + 2500, the spec as an absolute path, a log named per
 * batch); `--check`'s line is `setsid -f` without borne: it runs no suite. `--baselines N` with no mutant may run under a session and says
 * which world it ran in. `--suite <path>` exists ONLY for this tool's own probes: the path must be a tracked file inside this checkout (so
 * it exists in the copy), it is printed resolved on the start and the verdict lines, every row of a run with a suite other than the gate's is
 * marked PROBE, and such a batch never exits 0. COST, named: seven arms read the
 * session (A38 A46 A50 A53 A57 A59 A106 - `FINDINGS.md#mutate-copies`) and are red in an orphaned baseline, so a mutant aimed at
 * one of them is UNJUDGEABLE until their session legs move into the bench under its planted `claude` (A58's way): the follow-up.
 * 🔴 THE LIMIT OF THE ISOLATION (CHECK N4): orphaning and the environment cover ANCESTRY and ENV, NOT what a suite re-derives from `/tmp/kitty-*`.
 * `wake.windows()` and `reopen.mjs`'s `anyKitty()` scan those sockets whatever the process's ancestry or environment, so a mutant of a
 * fixture's fake-kitten PATH reaches the owner's kitty even orphaned; with `KITTY_LISTEN_ON` dead, `reopen.mjs:590` falls into `anyKitty()`
 * (the same target as boot's ambient value, and as with the variable deleted: not a regression, but not isolated either).
 * `--check` runs the refusal, the spec, the arms' existence and the environment control, prints the estimate and the line, and exits before any
 * copy or suite.
 *
 * WALL TIME, measured: a suite is 1 320 s alone (`exchange/ram-2/summary.json`, durationS) and 1 226-1 493 s inside a batch (`exchange/ram-4/
 * mutate-out.txt`; 1 226 s was anykitty-null) - ram-2 at `BORNE_MAX=3G`, ram-4 at 5G with `--jobs 3`: NO suite has been timed at 2G with one job,
 * the first measured batch is. The start prints the estimate for THIS batch at 1 493 s a suite, and the printed line's
 * `BORNE_DUREE` (runs x timeout + 2500, where borne's default 3 h would stop the scope and print nothing) holds it.
 *
 * REVIEW #15 §4, measured both ways, and each is now refused rather than trusted:
 *   · EVERY copy is made before the FIRST suite starts, and `find` is re-counted IN the copy. Copies used to be made
 *     as each run started, so a tracked edit mid-batch made a comment-only mutant read "✓ reddened: A79", exit 0 -
 *     an unarmed property reported armed. A checkout that changes during the batch is still reported at the end.
 *   · A suite that did not FINISH is never a survivor. An abort printed "✗ … FAILED and 3 never ran", which counted
 *     as finished, found no `✗ A<n>` line and printed "SURVIVED - the suite is green". Now: DID NOT FINISH.
 *   · `--timeout <s>` per suite (default 3000, above the measured 1 493 s; the old 900 killed every suite): a mutant that hangs the suite no longer hangs the runner.
 *   · Since `d348ca6` every suite splits and closes panes inside its OWN private bench kitty, never in the caller's tab, so N
 *     suites at once do not meet in one tab (the old `#split-lands-in-the-active-tab` caution is about the pre-bench suite).
 */
import { mkdtempSync, mkdirSync, readFileSync, readlinkSync, writeFileSync, copyFileSync, existsSync, statSync, rmSync } from "node:fs"
import { join, dirname, resolve, basename, relative, isAbsolute } from "node:path"
import { spawn, execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { tmpdir, availableParallelism } from "node:os"
import { fileURLToPath } from "node:url"

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i === -1 ? d : args[i + 1] }
const jobs = Math.max(1, Number(opt("--jobs", 1)) || 1)
const timeoutS = Math.max(60, Number(opt("--timeout", 3000)) || 3000) // a suite is 1 320 s alone, 1 226-1 493 s in a batch (header, WALL TIME)
const baselines = Number(opt("--baselines", 0)) || 0
const checkOnly = args.includes("--check")
const DEFAULT_SUITE = "test/attack.mjs"
const suiteArg = opt("--suite", DEFAULT_SUITE) // only the tool's own probes pass another: a canned suite that prints what a run would
const specPath = args.find((a, i) => !a.startsWith("--") && !["--jobs", "--baselines", "--timeout", "--suite"].includes(args[i - 1]))

if (!specPath && !baselines) {
	console.error("✗ usage: node test/mutate.mjs <mutants.json> [--jobs N] [--baselines N] [--timeout S] [--check]   |   node test/mutate.mjs --baselines N [--jobs N]")
	process.exit(2)
}

// git is told WHERE it is by the repo it runs in, never by a variable this process was started with (a hook's GIT_DIR would
// point every call below, and every git call a suite makes, at the wrong repository)
const GIT_WHERE = /^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|NAMESPACE|PREFIX|CEILING_DIRECTORIES)$/
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !GIT_WHERE.test(k)))
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: gitEnv, stdio: ["ignore", "pipe", "pipe"], timeout: 120_000, maxBuffer: 256 << 20 }).toString()
// The suite that runs in every copy, and nothing else: a path outside this checkout would run a suite whose PKG is not the copy, so no
// mutation is ever seen (every mutant would read SURVIVED); a file this checkout does not track does not exist in a copy. A suite other than
// the gate is a PROBE of this tool: its rows say so and the batch never exits 0 (fix round 2, CHECK N2).
const suiteRel = relative(REPO, resolve(REPO, suiteArg))
const suiteAbs = join(REPO, suiteRel)
const suiteIsGate = suiteRel === DEFAULT_SUITE
{
	if (!suiteRel || suiteRel.startsWith("..") || isAbsolute(suiteRel)) { console.error(`✗ refused - --suite ${suiteArg} resolves to ${resolve(REPO, suiteArg)}, outside this checkout (${REPO}), so it is not in any copy: it would run a suite that does not see the mutation.`); process.exit(2) }
	let isTracked = false
	try { git(REPO, "ls-files", "--error-unmatch", "--", suiteRel); isTracked = true } catch {}
	if (!isTracked) { console.error(`✗ refused - --suite ${suiteRel} is not a file this checkout tracks, so a copy would not hold it.`); process.exit(2) }
}

let mutants = []
let suiteSrc = ""
try { suiteSrc = readFileSync(suiteAbs, "utf8") } catch (e) { console.error(`✗ refused - the suite ${suiteAbs} cannot be read: ${e.message}`); process.exit(2) }
if (specPath) {
	try { mutants = JSON.parse(readFileSync(specPath, "utf8")) } catch (e) { console.error(`✗ ${specPath}: ${e.message}`); process.exit(2) }
	if (!Array.isArray(mutants) || !mutants.every((m) => m && m.name && m.file && typeof m.find === "string" && typeof m.replace === "string")) {
		console.error(`✗ ${specPath} must be an array of { name, file, find, replace, arm, leg }`); process.exit(2)
	}
	// A key outside the six is refused: `baseline: true` would make the runner treat a mutant as a baseline (never mutated, never judged, still
	// counted), `armList`/`ran`/`faults`... would collide with what the runner adds. (CHECK-fix2 N7)
	const SPEC_KEYS = ["name", "file", "find", "replace", "arm", "leg"]
	const oddKeys = mutants.flatMap((m) => Object.keys(m).filter((k) => !SPEC_KEYS.includes(k)).map((k) => `${m.name}: "${k}"`))
	if (oddKeys.length) { console.error(`✗ refused - a spec mutant may carry only ${SPEC_KEYS.join(", ")}; these carry others: ${oddKeys.join(", ")}`); process.exit(2) }
	// A mutant that does not say which arm it is meant to redden has no verdict: "something went red" is what a load produces too. And an arm
	// is not enough: a red of the arm for ANY reason is not "the arm went red for the property the mutant removed" - the leg says which.
	const armIds = (m) => (Array.isArray(m.arm) ? m.arm : [m.arm])
	const noArm = mutants.filter((m) => !armIds(m).length || !armIds(m).every((a) => typeof a === "string" && /^A\d+[A-Za-z]*$/.test(a)))
	if (noArm.length) { console.error(`✗ refused - these mutants name no arm ("arm": "A132", or a list): ${noArm.map((m) => m.name).join(", ")}`); process.exit(2) }
	const noLeg = mutants.filter((m) => typeof m.leg !== "string" || !m.leg.trim())
	if (noLeg.length) { console.error(`✗ refused - these mutants name no leg ("leg": a substring the arm's red line must carry; an arm red for any reason is not the property): ${noLeg.map((m) => m.name).join(", ")}`); process.exit(2) }
	for (const m of mutants) m.armList = armIds(m)
	// An arm the suite does not declare would cost a whole run to be learned UNJUDGEABLE. Its source says it for free: the same
	// `check("A<id> ` the suite's own self-scan reads (`//` lines dropped, as it does).
	const declaredSrc = suiteSrc.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")
	const absent = mutants.flatMap((m) => m.armList.filter((a) => !new RegExp("\\bcheck\\(\\s*[\"`]" + a + "(?![A-Za-z0-9])").test(declaredSrc)).map((a) => `${m.name}: ${a}`))
	if (absent.length) { console.error(`✗ refused - these arms are not declared in ${suiteRel} (no check("<arm> ...") there): ${absent.join(", ")}`); process.exit(2) }
}

// Refuse BEFORE anything runs: a batch with one inert mutant in it would still print a table that looks complete.
const inert = []
for (const m of mutants) {
	let src = ""
	try { src = readFileSync(join(REPO, m.file), "utf8") } catch { inert.push(`${m.name}: ${m.file} cannot be read`); continue }
	const n = src.split(m.find).length - 1
	if (n !== 1) inert.push(`${m.name}: 'find' matches ${n} time(s) in ${m.file} (want exactly 1)`)
	else if (m.find === m.replace) inert.push(`${m.name}: 'replace' is identical to 'find'`)
}
if (inert.length) { console.error("✗ refused - these mutants would not mutate anything they name:\n  " + inert.join("\n  ")); process.exit(2) }

// ── who is above this process (the /proc walk; header: MUTANTS ALWAYS RUN ORPHANED). Pure: it takes its /proc reader, so a probe can hand
// it a table (fix round 2, CHECK N6). It FAILS CLOSED: a hop it cannot read, or the cap reached, is a refusal, never "orphaned". ────────
const PROC = {
	stat: (pid) => readFileSync(`/proc/${pid}/stat`, "utf8"),
	comm: (pid) => readFileSync(`/proc/${pid}/comm`, "utf8").replace(/\n$/, ""),
	cmdline: (pid) => readFileSync(`/proc/${pid}/cmdline`, "utf8"),
	exe: (pid) => readlinkSync(`/proc/${pid}/exe`),
}
const WINDOW_OWNERS = ["claude", "kitty"]
const WALK_HOPS = 64
// Three witnesses, any one is a hit. comm and argv0's basename by PREFIX (refusing more is the safe direction: `kitty-nightly`, `claude-code`).
// The exe, measured on this machine: claude's is `~/.local/share/claude/versions/2.1.332` (its basename is the VERSION, so the path SEGMENT `claude`
// is what names it), kitty's `~/.local/kitty.app/bin/kitty` (basename). Never a substring of the cmdline: mutate itself runs from `~/Dev/claude-comm`.
const ownerOf = ({ comm, argv0, exe }) => {
	for (const w of WINDOW_OWNERS) {
		if (comm && comm.startsWith(w)) return { name: w, by: "comm" }
		if (argv0 && argv0.startsWith(w)) return { name: w, by: "argv0" }
	}
	if (exe) {
		const segs = exe.replace(/ \(deleted\)$/, "").split("/").filter(Boolean)
		if (segs.includes("claude")) return { name: "claude", by: "exe" }
		if ((segs[segs.length - 1] || "").startsWith("kitty")) return { name: "kitty", by: "exe" }
	}
	return null
}
const best = (f, pid) => { try { return f(pid) } catch { return "" } } // a witness that is only a witness: its absence is not a fault
// -> { hits: [{ pid, name, by }], fault: string | null }. Pid 1 ends the walk. `exe` is best-effort at EVERY hop (measured: `readlink /proc/1/exe` and
// `readlink /proc/<systemd --user>/exe` both fail; requiring it would refuse every orphaned batch); only `stat` (the parent) and `comm` (a name) MUST be readable.
const windowOwnersAbove = (from = process.pid, rd = PROC) => {
	const hits = []
	let pid = from
	const witness = (comm) => {
		const o = ownerOf({ comm, argv0: basename(String(best(rd.cmdline, pid)).split("\0")[0] || ""), exe: best(rd.exe, pid) })
		if (o) hits.push({ pid, ...o })
	}
	for (let hop = 0; hop < WALK_HOPS; hop++) {
		if (pid === 1) { witness(best(rd.comm, 1)); return { hits, fault: null } }
		let st, comm
		try { st = rd.stat(pid) } catch (e) { return { hits, fault: `cannot read /proc/${pid}/stat (hop ${hop}): ${e && (e.code || e.message)}` } }
		try { comm = rd.comm(pid) } catch (e) { return { hits, fault: `cannot read /proc/${pid}/comm (hop ${hop}): ${e && (e.code || e.message)}` } }
		const ppid = Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[1])
		if (!Number.isInteger(ppid) || ppid < 1) return { hits, fault: `/proc/${pid}/stat names no parent (hop ${hop}, ppid read as ${JSON.stringify(st.slice(st.lastIndexOf(")") + 2).split(" ")[1])}): the chain above ${pid} cannot be seen` }
		witness(comm)
		pid = ppid
	}
	return { hits, fault: `the hop cap (${WALK_HOPS}) was reached at pid ${pid} without meeting pid 1` }
}
// ── end of the walk ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const walk = windowOwnersAbove()
if (walk.fault) { console.error(`✗ refused - the ancestor walk could not finish: ${walk.fault}.\n  A walk that cannot see every ancestor cannot say this batch is orphaned, so it refuses (a miss REFUSES). Nothing ran.`); process.exit(2) }
const owners = walk.hits
const ownersTxt = owners.map((o) => `${o.name} ${o.pid} (by ${o.by})`)
const world = owners.length ? `UNDER a session (${ownersTxt.join(", ")})` : "orphaned (no claude and no kitty above)"

// Wall time, measured: a suite is 1 320 s alone (exchange/ram-2/summary.json durationS) and 1 226-1 493 s a suite in the batch of ram-4
// (exchange/ram-4/mutate-out.txt). The figure used is the larger, so the estimate is not low.
const SUITE_S = 1493
const runCount = Math.max(baselines, specPath ? 1 : 0) + mutants.length
const estimateOf = (n, j) => `${n} suite run(s), ${j} at a time: about ${Math.ceil(Math.ceil(n / j) * SUITE_S / 60)} min (a suite measured 1 320 s alone, exchange/ram-2; 1 226-1 493 s in a batch, exchange/ram-4)`
const estimate = estimateOf(runCount, jobs)
// The line to type. Every part of it is there because a batch typed without it cannot give a verdict: --timeout (a suite outlives the old 900 s),
// --jobs 1 (one suite peaks ~1.34 GB, exchange/ram-6; two exceed BORNE_MAX=2G and the scope has no swap), --baselines 2 (the only load control a
// batch has: two baselines that disagree make it VOID), the caps, and a BORNE_DUREE that holds the batch (runs x timeout + 2500). The spec path is
// absolute (the line starts with a `cd`), the log is named per batch.
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "")
const lineTimeout = Math.max(timeoutS, 3000)
const lineBaselines = Math.max(baselines, 2)
const lineRuns = lineBaselines + mutants.length
const suiteFlag = suiteIsGate ? "" : ` --suite ${suiteRel}`
const batchLine = `cd ${REPO} && setsid -f env BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000 BORNE_DUREE=${lineRuns * lineTimeout + 2500} borne node test/mutate.mjs ${specPath ? resolve(specPath) : "<spec>"} --jobs 1 --baselines ${lineBaselines} --timeout ${lineTimeout}${suiteFlag} < /dev/null > /tmp/comm-mutate-run-${stamp}-${process.pid}.log 2>&1`
// --check runs no suite (the refusals, the spec, the arms' existence, the environment control: nothing that spawns a suite), so its line has no borne
// - nothing in it needs the machine's heavy lock. Its cost was not measured; none is claimed.
const checkLine = `cd ${REPO} && setsid -f node test/mutate.mjs ${specPath ? resolve(specPath) : "<spec>"} --check${suiteFlag} < /dev/null > /tmp/comm-mutate-check-${stamp}-${process.pid}.log 2>&1   # then read that log`
const lineEstimate = estimateOf(lineRuns, 1)
if (mutants.length && owners.length) {
	console.error(`✗ refused - a batch with mutants runs ORPHANED, and ${ownersTxt.join(" and ")} stand above this process (header: 'MUTANTS ALWAYS RUN ORPHANED').\n` +
		"  A suite resolves a window by ancestry; with a window above it, a mutant of a guard that keeps it off that window can act on it.\n" +
		"  There is no override. Type, from anywhere. The first line MUTATE writes to that log is `mutate: pid N, work dir W` (grep '^mutate: pid'); it comes AFTER any\n" +
		"  `borne :` lines, because borne writes first: until it appears borne is WAITING (for the heavy-command lock, up to 1 h, or for BORNE_MO of free memory), and\n" +
		"  `rien lancé` in the log means nothing ran. While borne waits for the LOCK there is no handle on it ($XDG_RUNTIME_DIR/borne-lourde.lock.qui names the\n" +
		"  lock's holder, another command); once borne holds it, that file's first line names this borne; once the mutate pid line is there, wait on that pid:\n" +
		`    ${batchLine}\n` +
		`  (${lineEstimate}; BORNE_DUREE = ${lineRuns} runs x ${lineTimeout} s + 2500.)\n` +
		"  To see this verdict first, with no suite run (--check runs the refusal, the spec, the arms' existence and the environment control only; no borne in its line,\n" +
		"  its cost was not measured):\n" +
		`    ${checkLine}`)
	process.exit(2)
}

const tracked = git(REPO, "ls-files", "-z").split("\0").filter(Boolean)
const repoHead = git(REPO, "rev-parse", "HEAD").trim()
const copyTree = (dest) => {
	try {
		git(REPO, "clone", "-q", "--shared", "--no-checkout", "--template=", "--", REPO, dest)
		git(dest, "remote", "remove", "origin")
		git(dest, "config", "core.hooksPath", "/dev/null")
		if (git(dest, "rev-parse", "HEAD").trim() !== repoHead) throw new Error(`the copy's HEAD is not ${repoHead}`)
		git(dest, "read-tree", "HEAD")
	} catch (e) {
		console.error(`✗ refused - a copy with this repository's git history could not be made at ${dest}: ${String(e.stderr || e.message).trim().split("\n")[0]}`)
		rmSync(work, { recursive: true, force: true }); process.exit(2)
	}
	for (const f of tracked) {
		const src = join(REPO, f)
		if (!existsSync(src) || !statSync(src).isFile()) continue
		mkdirSync(dirname(join(dest, f)), { recursive: true })
		copyFileSync(src, join(dest, f))
	}
}
// What a suite is spawned with (header: NO REAL KITTY_*, NO HANDLE ON THE LEADER'S SESSION). The three KITTY_* names `benchRun` rewrites stay, inert;
// the rest of KITTY_*, the repo-location GIT_* and the leader's own Claude Code variables (CLAUDE_PID, CLAUDECODE, every CLAUDE_CODE_* - among them
// the messaging socket and its token) go. CLAUDE_COMM_* stay. Only NAMES are ever printed, never a value.
//   KITTY_PID is the non-numeric `none`, not 0 (CHECK N5): `process.kill(0, sig)` signals the caller's own process GROUP, and under the printed
//   `setsid` line that group is the batch itself; `none` still counts as "present by name" for `benchRun`'s rewrite, and per reader: the A119/A130
//   runner reads `Number("none")` = NaN, `k>1` is false, nothing is read or signalled (an unguarded `process.kill(NaN)` throws, signals nothing);
//   no other file reads KITTY_PID (grep bin/ test/ install.mjs: only attack.mjs's runner at ~4931, `benchRun` ~5089, and the runner's own planted
//   env at ~5191). KITTY_WINDOW_ID=0: written only by `benchRun`, deleted at ~5002, read by no one. KITTY_LISTEN_ON: see the header (reopen, launch).
const KITTY_INERT = { KITTY_LISTEN_ON: "unix:/nonexistent/comm-mutate-no-kitty", KITTY_PID: "none", KITTY_WINDOW_ID: "0" }
// Every name starting CLAUDE goes EXCEPT an allow-list: CLAUDE_COMM_* and the two names this repo's code reads (grep of bin/ test/ install.mjs:
// CLAUDE_CONFIG_DIR - who.mjs, wake.mjs, install.mjs, the arms; CLAUDE_PROJECT_DIR - install.mjs, boot.mjs's hook command, the arms). A deny-list of
// today's names would let tomorrow's pass the strip AND the control (CLAUDE_EFFORT already lives outside CLAUDE_CODE_*).
const CLAUDE_ALLOWED = /^(CLAUDE_COMM_.*|CLAUDE_CONFIG_DIR|CLAUDE_PROJECT_DIR)$/
const LEADER_SESSION = { test: (k) => k.startsWith("CLAUDE") && !CLAUDE_ALLOWED.test(k) }
const strippedKitty = Object.keys(process.env).filter((k) => k.startsWith("KITTY_"))
const strippedClaude = Object.keys(process.env).filter((k) => LEADER_SESSION.test(k))
// OLDPWD and PWD go here (PWD would be the folder mutate was launched from: main's tree); `suiteEnvIn` gives each suite PWD = its own copy.
// A tool a suite spawns without its own env passes PWD on, and a mutant that resolves a path from it must meet the copy, never main (exchange/mutate-pwd).
// Dropping PWD here too is the fail-safe for a spawn that bypasses `spawnSuite` with `suiteEnv`: no PWD (a shell derives it from getcwd), never main's (CHECK-fix1 CN2).
const suiteEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "OLDPWD" && k !== "PWD" && !k.startsWith("KITTY_") && !GIT_WHERE.test(k) && !LEADER_SESSION.test(k))), ...KITTY_INERT }
const suiteEnvIn = (dir) => ({ ...suiteEnv, PWD: dir })
// the ONE place a suite's process is made. runOne spawns every suite through it and the control spawns its child through it,
// so the control travels the spawn's own cwd and env, not a copy of them. `plant` is the positive control's, and only its.
const spawnSuite = (dir, argv, plant = {}) => spawn(process.execPath, argv, { cwd: dir, env: { ...suiteEnvIn(dir), ...plant }, stdio: ["ignore", "pipe", "pipe"] })
// THE STANDING CONTROL: a child with the exact environment a suite gets reports what it sees; clean = only the three inert KITTY_*, no
// repo-location GIT_*, no CLAUDE_PID / CLAUDECODE / CLAUDE_CODE_*, a PWD that names the child's own cwd (compared as realpaths) and no OLDPWD. Its positive control plants a real pid, a real-looking socket, a GIT_DIR,
// a wrong PWD, an OLDPWD and each of those Claude Code names (planted values are fake): the same detector must flag every one, or it is blind and the batch is refused for
// that instead. The child reports a CLAUDE name as `(set)`, never its value, so not even the parent reads one.
// PWD and OLDPWD are reported with their values (paths, not secrets), with PWD's realpath under `$pwdReal` and the child's real cwd under `$cwd`: a PWD whose
// realpath is not the cwd, or any OLDPWD, is a leak; an absent PWD is refused because boot's world has one, not as a leak.
const SEEN = "const fs = require('fs'); const e = Object.entries(process.env).filter(([k]) => /^(KITTY_|GIT_|CLAUDE|PWD$|OLDPWD$)/.test(k) && !/^(CLAUDE_COMM_|CLAUDE_CONFIG_DIR$|CLAUDE_PROJECT_DIR$)/.test(k)).map(([k, v]) => [k, /^(KITTY_|GIT_|PWD$|OLDPWD$)/.test(k) ? v : '(set)']); e.push(['$cwd', fs.realpathSync(process.cwd())]); let pr = '(unresolvable)'; try { pr = fs.realpathSync(process.env.PWD) } catch {} e.push(['$pwdReal', pr]); process.stdout.write(JSON.stringify(e))"
// resolves { seen } or { why }: a child that could not report says WHY (its spawn's code, the 10 s kill, its exit), and the control then
// refuses for THAT, never as a leak or a blind detector it did not measure (CHECK-fix2 DN1). A failed spawn is a refusal, never a crash (CN1).
const seenBy = (dir, plant) => new Promise((ok) => {
	let out = "", killed = false
	const c = spawnSuite(dir, ["-e", SEEN], plant)
	const t = setTimeout(() => { killed = true; c.kill("SIGKILL") }, 10_000)
	c.stdout.on("data", (d) => { out += d })
	c.on("close", (code, sig) => { clearTimeout(t); try { ok({ seen: Object.fromEntries(JSON.parse(out)) }) } catch { ok({ why: killed ? "it did not report in 10 s and was killed" : code !== null ? `it exited ${code} without a report (${out.length} B on stdout)` : `it was killed by ${sig}, not by the control (an OOM kill under a memory cap is the likeliest; ${out.length} B on stdout)` }) } })
	c.on("error", (e) => { clearTimeout(t); ok({ why: `its spawn failed (${e.code || e.message})` }) })
})
const leaks = (seen) => [
	...Object.keys(seen).filter((k) => k.startsWith("KITTY_") && !(k in KITTY_INERT)).map((k) => `${k} is set`),
	...Object.entries(KITTY_INERT).filter(([k, v]) => seen[k] !== v).map(([k]) => `${k} is not the inert value`),
	...Object.keys(seen).filter((k) => GIT_WHERE.test(k) || LEADER_SESSION.test(k)).map((k) => `${k} is set`),
	...("PWD" in seen ? (seen.$pwdReal !== seen.$cwd ? ["PWD is not the child's own cwd"] : []) : ["PWD is absent (it differs from boot's world, which has one: refused, not a leak)"]),
	...("OLDPWD" in seen ? ["OLDPWD is set"] : []),
]
const PLANTED = { KITTY_PID: String(process.pid), KITTY_LISTEN_ON: `unix:/tmp/kitty-${process.pid}`, KITTY_WINDOW_ID: "1", KITTY_PUBLIC_KEY: "x", GIT_DIR: "/nonexistent",
	CLAUDE_PID: String(process.pid), CLAUDECODE: "1", CLAUDE_CODE_MESSAGING_SOCKET: "/nonexistent/planted.sock", CLAUDE_CODE_MESSAGING_TOKEN: "planted-not-a-token", CLAUDE_CODE_SESSION_ID: "planted",
	CLAUDE_EFFORT: "planted", CLAUDE_FUTURE_HANDLE: "planted",
	PWD: "/nonexistent/launcher-tree", OLDPWD: "/nonexistent/previous-tree" }
// CLAUDE_EFFORT and CLAUDE_FUTURE_HANDLE are outside the old CLAUDE_PID|CLAUDECODE|CLAUDE_CODE_* list; PWD (a wrong one) and OLDPWD are the launcher's place: 14 names in all
// the control child runs through `spawnSuite` (the spawn `runOne` uses) in a copy-like dir made the way `runOne`'s is: the same cwd, the same env
const envControl = async () => {
	const w = mkdtempSync(join(tmpdir(), "comm-mutate-ctl-")), probe = join(w, "baseline")
	mkdirSync(probe)
	try {
		const clean = await seenBy(probe)
		if (!clean.seen) return `the control could not run, so nothing was judged - its clean child: ${clean.why}`
		const dirty = await seenBy(probe, PLANTED)
		if (!dirty.seen) return `the control could not run, so nothing was judged - its planted child: ${dirty.why}`
		const real = leaks(clean.seen), planted = leaks(dirty.seen)
		const missed = Object.keys(PLANTED).filter((k) => !planted.some((l) => l.split(" ")[0] === k))
		return real.length ? `a suite's environment is not clean: ${real.join("; ")}` : missed.length ? `the leak detector is BLIND to: ${missed.join(", ")}` : ""
	} finally { rmSync(w, { recursive: true, force: true }) }
}
const envFault = await envControl()
if (envFault) { console.error(`✗ refused - ${envFault}`); process.exit(2) }
const suiteLine = `suite: ${suiteAbs}${suiteIsGate ? " (the gate)" : " - NOT the gate: every row below is a PROBE of this tool and the batch never exits 0"}`
if (checkOnly) {
	console.log(`mutate --check: pid ${process.pid}, no work dir (nothing is copied)`)
	console.log(`${suiteIsGate ? "✓" : "⚠ PROBE:"} --check: ${mutants.length} mutant(s) applicable, each naming its arm and its leg, every arm declared in the suite; world: ${world}; the suites' environment is clean (${Object.keys(KITTY_INERT).length} KITTY_* inert, GIT_* location, no CLAUDE* name outside the allow-list, PWD = the suite's own copy, no OLDPWD; the positive control flagged all ${Object.keys(PLANTED).length} planted).\n  ${suiteLine}\n  ${mutants.length ? `the printed line: ${lineEstimate}` : estimate}\n  No copy was made and no suite ran.${mutants.length ? ` The batch line to type:\n    ${batchLine}` : ""}`)
	process.exit(suiteIsGate ? 0 : 1)
}
const work = mkdtempSync(join(tmpdir(), "comm-mutate-"))
// THE FIRST LINE OF OUTPUT: this process's pid and its work dir, so the leader can wait on a pid (never `pgrep -f`) and find the run's files.
console.log(`mutate: pid ${process.pid}, work dir ${work}`)
if (jobs > 1) console.error(`⚠ --jobs ${jobs}: one suite peaks ~1.34 GB (exchange/ram-6), so more than one at a time exceeds BORNE_MAX=2G; the printed line uses --jobs 1`)
if (jobs > availableParallelism()) console.error(`⚠ --jobs ${jobs} is more than this machine's ${availableParallelism()} cores`)

const runs = [
	...Array.from({ length: Math.max(baselines, specPath ? 1 : 0) }, (_, i) => ({ name: baselines ? `baseline-${i + 1}` : "baseline", baseline: true })),
	...mutants,
]
const t0 = Date.now()
const dirOf = (r) => join(work, r.name.replace(/[^\w.-]/g, "_"))
const treeHash = () => { const h = createHash("sha256"); for (const f of tracked) { try { h.update(f); h.update(readFileSync(join(REPO, f))) } catch {} } return h.digest("hex") }
// ALL COPIES FIRST, then the hash of what they were copied from: every run measures the same tree.
const before = treeHash()
for (const r of runs) {
	copyTree(dirOf(r))
	if (r.baseline) continue
	const p = join(dirOf(r), r.file), src = readFileSync(p, "utf8"), n = src.split(r.find).length - 1
	if (n !== 1) { console.error(`✗ refused - ${r.name}: 'find' matches ${n} time(s) in the COPY of ${r.file} (the tree moved after the check)`); rmSync(work, { recursive: true, force: true }); process.exit(2) }
	writeFileSync(p, src.replace(r.find, () => r.replace))
}
// ── the verdicts (header: THE VERDICT IS PER ARM). Pure functions of the suites' output, so a canned output can be judged. ─────────
// A suite prints `  ✓ A12 title detail` or `  ✗ A12 ...`, with a failing arm's own detail lines indented deeper; a block is that line and
// everything up to the next ✓/✗ at the margin. The id is the token after the mark ("A113a" is not "A113"). A `✗` at the margin that is NOT an
// arm (`attack.mjs:166/252/259/261/278`: a registry left changed, an abort, arms that never reported, THE SELF-SCAN IS BROKEN, a drain that did
// not finish) is a FAULT of the run, kept and printed; the closing `✗ N adversarial check(s) FAILED` is the suite's own tally, not one.
const parseSuite = (out) => {
	const arms = new Map(), faults = []
	let cur = null
	for (const l of out.split("\n")) {
		const h = l.match(/^ {0,3}([✓✗]) (A\d+[A-Za-z]*)(?=\s|$)/)
		if (h) { cur = { red: h[1] === "✗", text: l }; const a = arms.get(h[2]) || []; a.push(cur); arms.set(h[2], a); continue }
		if (/^ {0,3}[✓✗] /.test(l)) {
			cur = null
			if (/^ {0,3}✗ /.test(l) && !/^ {0,3}✗ \d+ adversarial check\(s\) FAILED/.test(l)) faults.push(l.trim().slice(0, 220))
			continue
		}
		if (cur) cur.text += "\n" + l
	}
	return { arms, faults }
}
const redArms = (arms) => [...arms].filter(([, bs]) => bs.some((b) => b.red)).map(([id]) => id)
const SELF_SCAN = /THE SELF-SCAN IS BROKEN/
// one suite run -> { finished, arms, faults, selfScan }: finished = it printed its own verdict and did not abort
const readSuite = (out, timedOut) => {
	const passed = /all adversarial checks passed/.test(out)
	const ran = !timedOut && (passed || (/adversarial check\(s\) FAILED/.test(out) && !/SUITE ABORTED|never ran|NEVER REPORTED/.test(out)))
	const { arms, faults } = parseSuite(out)
	return { passed, ran, arms, faults, selfScan: faults.some((f) => SELF_SCAN.test(f)) }
}
// the batch's baselines -> { void: reason | null, red: Set of arms red, seen: Set of every arm reported, faults: [{ run, line }], blocks: Map arm -> [text of
// every baseline block of that arm] } - the blocks are what a leg is checked against: a leg the baselines print too names no property (CHECK-fix2 N2)
const judgeBaselines = (bases) => {
	const faults = bases.flatMap((b) => (b.faults || []).map((line) => ({ run: b.name, line })))
	const blocks = new Map()
	for (const b of bases) for (const [arm, bs] of b.arms) blocks.set(arm, [...(blocks.get(arm) || []), ...bs.map((x) => x.text)])
	if (!bases.length) return { void: "no baseline ran", red: new Set(), seen: new Set(), faults, blocks }
	const dnf = bases.filter((b) => !b.ran)
	if (dnf.length) return { void: `${dnf.map((b) => b.name).join(", ")} did not finish`, red: new Set(), seen: new Set(), faults, blocks }
	const scan = bases.filter((b) => b.selfScan)
	if (scan.length) return { void: `${scan.map((b) => b.name).join(", ")} says THE SELF-SCAN IS BROKEN (the suite's own output cannot be trusted)`, red: new Set(), seen: new Set(), faults, blocks }
	const sets = bases.map((b) => new Set(redArms(b.arms)))
	const all = new Set(sets.flatMap((x) => [...x]))
	const differ = [...all].filter((a) => !sets.every((x) => x.has(a)))
	if (differ.length) return { void: `the baselines disagree on ${differ.join(", ")} (red in some, green in others: that is a load, not a world)`, red: all, seen: new Set(), faults, blocks }
	return { void: null, red: all, seen: new Set(bases.flatMap((b) => [...b.arms.keys()])), faults, blocks }
}
// one mutant run against the baselines -> { verdict, why, arms: [{ arm, v }], collateral: [arm], faults: [{ line, inBaseline }] }
const judgeMutant = (m, run, bj) => {
	const faults = (run.faults || []).map((line) => ({ line, inBaseline: bj.faults.some((f) => f.line === line) }))
	if (!run.ran) return { verdict: "DNF", why: "aborted or hung: no verdict either way", arms: [], collateral: [], faults }
	// the suite itself says its output cannot be trusted: nothing it printed about this mutant is evidence either way
	if (run.selfScan) return { verdict: "UNJUDGEABLE", why: "this run's own output says THE SELF-SCAN IS BROKEN: the suite cannot be trusted, so neither a red nor a green of it is evidence", arms: [], collateral: [], faults }
	const per = m.armList.map((arm) => {
		if (bj.void) return { arm, v: "UNJUDGEABLE", why: `the batch is VOID (${bj.void}), so ${arm} has no baseline to be judged against` }
		if (bj.red.has(arm)) return { arm, v: "UNJUDGEABLE", why: `${arm} is red in the baseline` }
		if (!bj.seen.has(arm)) return { arm, v: "UNJUDGEABLE", why: `${arm} is not in the baseline's output (it ran and never reported it)` }
		const bs = run.arms.get(arm)
		if (!bs) return { arm, v: "NOVERDICT", why: `${arm} is not in this mutant's output (the suite never reported it)` }
		const reds = bs.filter((b) => b.red)
		if (!reds.length) return { arm, v: "SURVIVED", why: `${arm} is green with this mutant in it` }
		// a red of the arm for ANY reason is not the property the mutant removed: the leg (required in the spec) says which line must be red
		if (!reds.some((b) => b.text.includes(m.leg))) return { arm, v: "WRONGLEG", why: `${arm} reddened but no red line carries "${m.leg}"` }
		// a leg that a (green) baseline's block of the arm prints too tells nothing apart: any red of the arm would satisfy it
		if ((bj.blocks.get(arm) || []).some((t) => t.includes(m.leg))) return { arm, v: "WRONGLEG", why: `${arm} reddened but the green baseline prints the leg "${m.leg}" too: it names no property` }
		return { arm, v: "REDDENED", why: `${arm} reddened on "${m.leg}"` }
	})
	const verdict = per.some((p) => p.v === "REDDENED") ? "REDDENED"
		: per.every((p) => p.v === "SURVIVED") ? "SURVIVED"
		: per.some((p) => p.v === "UNJUDGEABLE") ? "UNJUDGEABLE"
		: per.some((p) => p.v === "WRONGLEG") ? "WRONGLEG" : "NOVERDICT"
	const own = new Set(m.armList)
	const collateral = bj.void ? [] : redArms(run.arms).filter((a) => !own.has(a) && !bj.red.has(a)) // against a VOID batch's baselines there is no "green in the baseline"
	return { verdict, why: per.map((p) => p.why).join("; "), arms: per, collateral, faults }
}
// ── end of the verdicts ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const results = []
const runOne = (r) => new Promise((done) => {
	const dir = dirOf(r)
	const start = Date.now()
	let out = "", timedOut = false
	const child = spawnSuite(dir, [suiteRel])
	const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL") }, timeoutS * 1000)
	child.stdout.on("data", (d) => { out += d })
	child.stderr.on("data", (d) => { out += d })
	child.on("close", (code) => {
		clearTimeout(timer)
		const s = readSuite(out, timedOut)
		writeFileSync(join(work, `${r.name.replace(/[^\w.-]/g, "_")}.txt`), out)
		results.push({ ...r, code, ...s, timedOut, secs: Math.round((Date.now() - start) / 1000) })
		rmSync(dir, { recursive: true, force: true })
		done()
	})
})
console.log(`${world}; ${estimate}`)
console.log(suiteLine)
const queue = [...runs]
await Promise.all(Array.from({ length: Math.min(jobs, runs.length) }, async () => { while (queue.length) await runOne(queue.shift()) }))

const order = new Map(runs.map((r, i) => [r.name, i]))
results.sort((a, b) => order.get(a.name) - order.get(b.name))
const base = results.filter((r) => r.baseline)
const bj = judgeBaselines(base)
const PROBE = suiteIsGate ? "" : "PROBE "
const strippedTxt = [strippedKitty.length ? `${strippedKitty.join(" ")} set to inert values / dropped` : "no KITTY_* variable was set", strippedClaude.length ? `${strippedClaude.join(" ")} dropped` : "no CLAUDE* variable outside the allow-list was set", "OLDPWD" in process.env ? "OLDPWD dropped" : "no OLDPWD was set", "PWD set to each copy's own dir"].join("; ")
console.log(`\n${runs.length} suite run(s), ${jobs} at a time, ${Math.round((Date.now() - t0) / 1000)} s wall - full output of each in ${work}`)
console.log(`  ${suiteLine}`)
console.log(`  world: ${world}; each copy: git history of ${repoHead.slice(0, 7)} + this checkout's edits; ${strippedTxt} in every suite's environment\n`)
const verdicts = new Map(results.filter((r) => !r.baseline).map((r) => [r.name, judgeMutant(r, r, bj)]))
const pad = " ".repeat(36)
for (const r of results) {
	let tag
	const extra = []
	if (r.baseline) {
		const red = redArms(r.arms)
		tag = !r.ran ? `✗ DID NOT FINISH (exit ${r.code}${r.timedOut ? `, killed after ${timeoutS} s` : ""})` : red.length ? `red on ${red.join(" ")}` : r.passed && r.code === 0 ? "✓ green" : `✗ NOT GREEN (exit ${r.code}), no arm red: read its output`
		for (const f of r.faults || []) extra.push(`baseline fault (not an arm): ${f}`)
	} else {
		const j = verdicts.get(r.name)
		tag = j.verdict === "REDDENED" ? `✓ REDDENED - ${j.why}`
			: j.verdict === "SURVIVED" ? `🔴 SURVIVED - ${j.why}: an unarmed property`
			: j.verdict === "UNJUDGEABLE" ? `? UNJUDGEABLE - ${j.why}; nothing is proved`
			: j.verdict === "DNF" ? `✗ DID NOT FINISH (exit ${r.code}${r.timedOut ? `, killed after ${timeoutS} s` : ""}) - ${j.why}`
			: `✗ ${j.verdict} - ${j.why}`
		if (j.collateral.length) extra.push(`also red, green in the baseline (collateral, not the verdict): ${j.collateral.join(" ")}`)
		for (const f of j.faults) extra.push(`collateral, not an arm${f.inBaseline ? " (the baseline has it too)" : ""}: ${f.line}`)
	}
	console.log(`  ${r.name.padEnd(28)} ${String(r.secs).padStart(4)} s  ${PROBE}${tag}` + extra.map((e) => `\n${pad}${e}`).join(""))
}
if (treeHash() !== before) console.log(`\n⚠ the checkout CHANGED during this batch: every result above describes the tree as it was at the start (all copies were made then).`)
if (!mutants.length) {
	const green = base.length > 0 && base.every((r) => r.ran && r.passed && r.code === 0 && !redArms(r.arms).length && !r.selfScan)
	console.log(`\n${green ? `✓ ${base.length}/${base.length} unmodified suites green` : `✗ ${base.length} unmodified suite(s), not all green (red: ${[...bj.red].join(" ") || "none named"}${bj.void ? `; ${bj.void}` : ""})`}, ${jobs} at a time, ${world} - the parallelism control, nothing more${suiteIsGate ? "" : "; PROBE (not the gate): never a pass"}`)
	process.exit(green && suiteIsGate ? 0 : 1)
}
if (bj.void) {
	console.log(`\n✗ ${PROBE}VOID: ${bj.void}, so no mutant's result above means anything (each row names the cause).${suiteIsGate ? "" : " (suite: " + suiteAbs + ")"}`)
	process.exit(1)
}
if (bj.red.size) console.log(`\nbaseline red on: ${[...bj.red].join(" ")} - a mutant aimed at one of them is UNJUDGEABLE; the rest are judged against baselines that are green on their own arm.`)
if (bj.faults.length) console.log(`\nbaseline faults (non-arm ✗ lines, kept): ${bj.faults.map((f) => `${f.run}: ${f.line}`).join(" | ")}`)
const counts = {}
for (const j of verdicts.values()) counts[j.verdict] = (counts[j.verdict] || 0) + 1
const allRed = [...verdicts.values()].every((j) => j.verdict === "REDDENED")
console.log(`\n${suiteIsGate ? "" : `PROBE (suite ${suiteAbs} is not the gate): this is a test of the tool, never a verdict, and the exit is never 0.\n`}${allRed ? `${PROBE}✓ every mutant reddened its own arm and leg (${verdicts.size}).` : `✗ not every mutant reddened its own arm: ${Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(", ")} - only REDDENED is a pass; SURVIVED is the finding.`}  suite: ${suiteAbs}`)
process.exit(allRed && suiteIsGate ? 0 : 1)
