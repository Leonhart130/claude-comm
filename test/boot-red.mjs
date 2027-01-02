/**
 * The negative control of bin/boot.mjs, run as `node bin/boot.mjs --prove-red [--only <name>]`: the tool imports this file only
 * then, and passes it what it needs (it runs when imported, so this file never imports it back). The orphan guard stays in the tool.
 */
import { realpathSync, lstatSync, readFileSync, writeFileSync, renameSync, closeSync, openSync, existsSync, readdirSync, statSync, utimesSync, mkdtempSync, mkdirSync, cpSync, copyFileSync, rmSync, unlinkSync, symlinkSync, readlinkSync, chmodSync, constants as fsConstants } from "node:fs"
import { tmpdir, homedir } from "node:os"
import { isAbsolute, join, dirname, basename } from "node:path"
import { fileURLToPath } from "node:url"
import { execFileSync, spawnSync, spawn } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { sessionPid, agentPid, startTimeOf, bootId, processState } from "../bin/session-registry.mjs"
import { windowOwnersAbove } from "./window-owners.mjs"

// From the tool, set by proveRed(): its own values and functions. SELF is the tree of the tool that RUNS, SELFFILE that tool.
let opt, SELF, SELFFILE, PROVE_RED_FILE, PROVE_RED_REAL_ARMS, PROVE_RED_WORLD, armWanted, proveRedLaunch, realSuiteWorld, refusalText
let hashOf, detectorPrint, pendingStart, newestRelease, age, sha, OK, UNKNOWN, WARN, RED, GATE_BACKSTOP_MS

// What an arm whose nested runs are `--prove-red` with no `--only` prints when THIS control has no session above it (the guard would refuse those runs): ✗, never a pass.
// PURE, by kind like refusalText (CHECK-fix1 S5): a walk that could not be judged is not a missing session, so it names its cause and gives no launch line.
const couldNotRunNoSession = (w, only, stamp) => ` - THE ARM COULD NOT RUN: ` + (w && w.kind === "missing"
	? `this control has no session above it (${w.why}), and its nested runs are \`--prove-red\` with no \`--only\`, which the orphan guard refuses there. Launch it from a shell of a claude or codex session in a kitty window (a codex: outside its sandbox, and opened with \`--no-daemon\`: without it its commands run under Codex's shared server, and no window is above them): ${proveRedLaunch(only, stamp)}`
	: `it could not be judged whether a session is above this control (${w ? w.why : "no verdict"}), and the orphan guard refuses its nested runs in that state. This is not about how it was launched: fix what could not be read or loaded.`)
const noSessionHere = () => couldNotRunNoSession(PROVE_RED_WORLD, opt("--only", null), new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, ""))
// What --prove-red copies from the proven tree into its fixture: the copy reads it, and so does the record's `dirty` (N2).
// hook/: test/hook-agree.mjs imports it (the suite's A201), and a built program under hook/target comes along with it
const FIXTURE_ENTRIES = [".gitignore", "bin", "hook", "install.mjs", "test", "CLAUDE.md", "README.md", "FINDINGS.md", "STATUS.md", "HISTORY.md", "DESIGN-autonomy.md", "CHANGELOG.md", "LESSONS.md"]
function writeProveRed(root, rec) {
	const p = join(root, PROVE_RED_FILE), t = `${p}.tmp-${process.pid}`
	// R6: a record that cannot land takes its temp file with it - left behind, it was an untracked file the `tree` row warned
	// on at every boot after. (.gitignore also covers the name, for a run killed between the write and the rename.)
	try { writeFileSync(t, JSON.stringify(rec, null, 2) + "\n"); renameSync(t, p) }
	catch (e) { try { rmSync(t, { force: true }) } catch {} throw e }
}

// -- the negative control ---------------------------------------------------
/**
 * Every row of bin/boot.mjs is an assertion about the world, and this project's own history is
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
export function proveRed(tool) {
	if (!tool.parts) return runProof(tool)
	try { return runProof(tool) } catch (e) {
		if (e?.stack) console.error(e)
		const why = String(e?.message || e).replace(/^proof parts: /, "").replace(/[\r\n]+/g, " ")
		console.error("proof parts: " + why)
		process.exit(1)
	}
}

function runProof(tool) {
	// Local to this call. A future hand-written ✗ must survive even a kill before failed++.
	let console = globalThis.console
	// A name the tool stopped passing would be `undefined` here and turn a control red, or green, for no reason of its own.
	const gone = ("opt SELF SELFFILE PROVE_RED_FILE PROVE_RED_REAL_ARMS PROVE_RED_WORLD armWanted proveRedLaunch realSuiteWorld refusalText " +
		"hashOf detectorPrint pendingStart newestRelease age sha OK UNKNOWN WARN RED GATE_BACKSTOP_MS").split(" ").filter((n) => tool[n] === undefined)
	const real = tool.PROVE_RED_REAL_ARMS || [], [NOTE_CAP, R1_INPUT] = real   // two names, each an arm's
	if (real.length !== 2 || !real.every(Boolean)) gone.push("the two names of PROVE_RED_REAL_ARMS")
	if (gone.length) { console.error(`✗ --prove-red: bin/boot.mjs did not pass ${gone.join(", ")} to test/boot-red.mjs`); process.exit(2) }
	;({ opt, SELF, SELFFILE, PROVE_RED_FILE, PROVE_RED_REAL_ARMS, PROVE_RED_WORLD, armWanted, proveRedLaunch, realSuiteWorld, refusalText,
		hashOf, detectorPrint, pendingStart, newestRelease, age, sha, OK, UNKNOWN, WARN, RED, GATE_BACKSTOP_MS } = tool)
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
	// Its own clock and what it proves, for the record it leaves (LESSONS.md §19; PROVE_RED_FILE in bin/boot.mjs).
	const T0 = Date.now(), startedAt = new Date(T0).toISOString()
	const provenHead = (() => { try { return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: SELF, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() } catch { return null } })()
	const provenRelease = newestRelease(SELF).label || null
	// R4: the detector that runs (its bytes now, before anything is copied) and whether what the fixture copies is what HEAD says.
	// `null` where it cannot be said (no git, or no answer within the limit): the row then says the tree's state was NOT read, and warns (CHECK-fix4 S1; it said
	// nothing, which reads as "clean").
	// N2 (round 3): UNTRACKED FILES COUNT. The copy takes bin/, test/ and the documents from the working tree, untracked
	// files included - one untracked test/*.mjs turned an arm red on a record that said `dirty:false`. So: every change or
	// untracked file under what the fixture copies (FIXTURE_ENTRIES). Files git IGNORES there are not counted.
	const provenDetector = hashOf(SELFFILE, fileURLToPath(import.meta.url))   // N3: the bytes that RUN, whatever their name - the tool's, then these arms'
	// CHECK-fix4 S1: this `status` runs in the REAL repository. `--no-optional-locks`: it must not take `.git/index.lock` there - a kill of the whole run (borne's
	// MemoryMax, oomd) is a SIGKILL, and a lock held at that moment stays. The limit of `git()`, 5 s and the default signal: with `.git/info/exclude` a FIFO this call
	// waited without end. No leg sees either (it runs once, before the fixture exists): NAMED.
	const provenDirty = (() => { try { return execFileSync("git", ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all", "--", ...FIXTURE_ENTRIES, ".claude/settings.json"], { cwd: SELF, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).trim() !== "" } catch { return null } })()
	const checkpoint = opt("--resume-proof", null)
	const measure = () => tool.parts.identity(SELF, tool.binary, process.env.REL_DRIVERS, dirname(checkpoint))
	const first = checkpoint ? measure() : null
	// R5: THE START IS RECORDED FIRST, the last verdict kept beside it, so a run that crashes or is killed (borne's MemoryMax, oomd,
	// a timeout) leaves a `started` the row reports, instead of the previous green printed on as if nothing had run.
	if (!opt("--only", null)) {
		let prev = null
		try { prev = JSON.parse(readFileSync(join(SELF, PROVE_RED_FILE), "utf8")) } catch {}
		// N4: the key the registry judges a process by - pid, start time, boot - so a pid reused later is not this run.
		try { writeProveRed(SELF, { ...(prev && typeof prev === "object" ? prev : {}), started: { at: startedAt, pid: process.pid, start: startTimeOf(process.pid), boot: bootId() } }) }
		catch (e) { console.log(`  ⚠ this run's START could not be recorded (${(e && e.code) || e}): a crash would leave no trace`) }
	}
	const tmp = mkdtempSync(join(tmpdir(), "comm-boot-prove-"))
	process.on("exit", () => { try { rmSync(tmp, { recursive: true, force: true }) } catch {} })
	const pkg = join(tmp, "pkg"), proj = join(tmp, "proj")
	// EVERY child inherits this, and it must be set before the first one is spawned.
	// Found by reading a real boot report minutes after the registry shipped: arms
	// run the real boot with --hook, that child's ancestor walk reaches the REAL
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

	let failed = 0, observe = null, accumulated = 0, proofAt = startedAt, history = "", pendingOnly = false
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
		const line = `  ${pass ? "✓" : "✗"} ${name.padEnd(34)} ${detail}`
		observe?.(name, pass, line)
		if (!pass) failed++
		globalThis.console.log(line)
	}
	const arm = (name, label, want, apply, revert, fast = true) => {
		if (!selected(name)) return
		const before = level(run(fast), label)
		apply()
		const after = level(run(fast), label)
		revert()
		const pass = before < want && after === want
		const line = `  ${pass ? "✓" : "✗"} ${name.padEnd(34)} control=${LV[before]} -> armed=${LV[after]} (want ${LV[want]})`
		observe?.(name, pass, line)
		if (!pass) failed++
		globalThis.console.log(line)
	}

	const swap = (p, fn) => {
		const orig = readFileSync(p, "utf8")
		return [() => writeFileSync(p, fn(orig)), () => writeFileSync(p, orig)]
	}

	console.log("\nboot negative control - one variable per arm, boot.mjs itself untouched\n")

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
	// removed before ordinary runs. Resumed runs retain a separate file per failure in the receipt directory.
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
	let realControl = null, realAnchor = null, fastAfter = null
	function judgeAnchor(after) {
		const full = realAnchor ? realAnchor.level : -1, ctl = realControl ? realControl.level : -1
		assert(R1_INPUT, after === WARN && ctl === OK && !!realAnchor && anchorCaught(realAnchor),
			`one anchor renamed in FINDINGS.md -> fast=${LV[after]} full=${realAnchor ? verdictOf(realAnchor) : LV[full]} ` +
			`(want RED naming ${ANCHOR_ARM}: ${caught(realAnchor, ANCHOR_ARM)}; ${realAnchor ? anchorWhy(realAnchor) : "NO REAL RUN"}; ` +
			`the real suite unmutated -> ${realControl ? verdictOf(realControl) : LV[ctl]})`)
	}
	function playReal(part = null) {
		if (!part && !wanted(NOTE_CAP) && !wanted(R1_INPUT)) return
		const evidence = (name) => checkpoint ? join(checkpoint, `suite-${name}-${randomUUID()}.out`) : join(SELF, `.boot-prove-red.${name}.out`)
		if (!checkpoint) for (const name of ["control", "note-cap", "anchor"]) rmSync(evidence(name), { force: true })
		const realGate = (name, wants) => { const r = suiteRun(pkgReal, name); r.kept = keepIf(r, wants(r), evidence(name)); return r }
		if (!part || part === "control") realControl = realGate("control", (r) => r.level === OK)
		// The bus defect is restored in the FIXTURE while the gate stays byte-identical,
		// and the CONSTANT is left alone: raising MAX_NOTE would move the detector as well
		// as the input, which proves a gate can be broken, not that it can detect.
		if (part ? part === "note" : wanted(NOTE_CAP)) {
			const [breakBus, fixBus] = swap(join(pkgReal, "bin", "comm.mjs"), (s) => s.replace(/return flat\.length > MAX_NOTE[^\n]*/, "return flat"))
			breakBus(); const armed = realGate("note-cap", capCaught); fixBus()
			assert(NOTE_CAP, realControl.level === OK && capCaught(armed),
				`the REAL suite: control=${verdictOf(realControl)} -> armed=${verdictOf(armed)} (want ok, then RED naming ${NOTE_CAP_ARM}: ${caught(armed, NOTE_CAP_ARM)}; ` +
				`${capWhy(armed)})`)
		}
		if (part ? part === "anchor" : wanted(R1_INPUT)) { const [b, u] = swap(join(pkgReal, "FINDINGS.md"), ANCHOR); b(); realAnchor = realGate("anchor", anchorCaught); u() }
	}

	// This block is skipped only on a complete, matching stub receipt.
	function playStub() {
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

	// THE PROGRAM (hook/) is compared as the other files are. The LEVEL proves nothing here: `install --check` is red for the same
	// byte, so the row's own words and cause are asked. It needs a program built in the tree under proof; without one it is red.
	{
		const NAME = "field: the installed program differs, and the row's own comparison says so"
		{
			const prog = join(proj, ".comm", "bin", "comm-hook")
			const bytes = existsSync(prog) ? readFileSync(prog) : null
			const control = rowOf(run(true), "field:proj")
			if (bytes) writeFileSync(prog, Buffer.concat([bytes, Buffer.from([0])]))
			const armed = rowOf(run(true), "field:proj")
			if (bytes) writeFileSync(prog, bytes)
			assert(NAME, !!bytes && /bus current \(\d+ files\)(?!, no program)/.test(control.text) && /STALE vs repo: comm-hook/.test(armed.text) && (armed.causes || []).includes("bus-stale:comm-hook"),
				bytes ? `before -> ${/no program/.test(control.text) ? "no program" : "current"}; one byte added -> ${/STALE vs repo: comm-hook/.test(armed.text) ? "names comm-hook" : "SILENT"}`
					: "NOT ARMED: no program was installed in the fixture (node hook/build.mjs, then prove-red again)")
		}
	}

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

	// THE ROW NAMES THREE DRIFTED FILES AND COUNTS THE REST (2026-12-28: 34 names in one row, 6.3 KB of drift in one report). Four files, a bus file MISSING, one STALE, two agents' hooks:
	//   fourNamesThree          the missing one first (nothing else in the row says it), then the two hooks, then `+1 more`: the stale one, which `STALE vs repo:` names in the same row. The installer's own order is another;
	//   thePrintedCommandLists  the command after the count, RUN as printed from this repo's folder: exit 1 and the installer's whole list (a first cut printed no folder: it judged this repo, green);
	//   threeAreAllNamed        three drifted: all three, no count, no command (the bound itself; four and not five above, or a cut that says nothing of a fourth passes). One of them is `.gitignore` without its rule, FIRST:
	//                           the installer lists it after every agent's file, and it is the one that makes live mail committable;
	//   anotherFourth           another stale file in the place of the first: the same row but for STALE, ANOTHER cause: what is not named still counts as a change.
	{
		const [comm, claim, watch, hook, appHook, ignore] = [".comm/bin/comm.mjs", ".comm/bin/claim.mjs", ".comm/bin/watch.mjs", ".claude/comm-hook.mjs", "app/.claude/comm-hook.mjs", ".gitignore"]
		const was = new Map([comm, claim, watch, hook, appHook, ignore].map((f) => [f, readFileSync(join(proj, f))]))
		const listOf = (out) => { try { return JSON.parse(/^claude-comm-drift: (.*)$/m.exec(out || "")[1]) } catch { return [] } }
		const look = (missing, ...changed) => {
			if (missing) rmSync(join(proj, missing))
			for (const f of changed) writeFileSync(join(proj, f), f === ignore ? "node_modules/\n" : Buffer.concat([was.get(f), Buffer.from("\n// drift\n")]))
			const list = listOf(spawnSync(process.execPath, [join(pkg, "install.mjs"), proj, "--check"], { encoding: "utf8" }).stdout)
			const r = rowOf(run(true), "field:proj"), said = (/DRIFT: (.*?)(?: - |$)/.exec(r.text) || [])[1] || "", cmd = (/ \((node install\.mjs .*--check)\)$/.exec(said) || [])[1] || ""
			const typed = cmd ? spawnSync("sh", ["-c", cmd], { cwd: pkg, encoding: "utf8" }) : { status: null, stdout: "" }
			for (const f of [missing, ...changed].filter(Boolean)) writeFileSync(join(proj, f), was.get(f))
			const armed = JSON.stringify([...list].sort()) === JSON.stringify([missing, ...changed].filter(Boolean).sort())
			return { armed, list, red: r.level === RED, said, cmd, typedStatus: typed.status, typedAll: typed.status === 1 && listOf(typed.stdout).join() === list.join(), stale: (/STALE vs repo: (\S+)/.exec(r.text) || [])[1] || "", cause: (r.causes || []).find((c) => c.startsWith("drift:")) || "" }
		}
		const four = look(claim, comm, hook, appHook), other = look(claim, watch, hook, appHook), three = look(null, comm, hook, ignore)
		const names = [claim, hook, appHook].join(", ")
		const legs = { theInstallerListsWhatIsStaged: four.armed && other.armed && three.armed && four.list.slice(0, 3).join(", ") !== names,
			fourNamesThree: four.red && !!four.cmd && four.said === `${names} +1 more (${four.cmd})` && four.stale === "comm.mjs", thePrintedCommandLists: four.typedAll,
			threeAreAllNamed: three.red && three.said === [ignore, hook, comm].join(", ") && three.list.indexOf(ignore) > three.list.indexOf(hook),
			anotherFourth: other.red && other.said === four.said && other.stale === "watch.mjs" && !!four.cause && !!other.cause && other.cause !== four.cause }
		assert("field: DRIFT names three files and counts the rest", Object.values(legs).every(Boolean),
			`${Object.entries(legs).map(([k, v]) => `${k}=${v}`).join(", ")}; four: "${four.said}" (${four.cause}; typed: exit ${four.typedStatus}); three: "${three.said}"; another fourth: "${other.said}" (${other.cause}); the installer's four: ${JSON.stringify(four.list)}`)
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
		// What the group may not leave in the fixture every later arm uses: the one session start of `clearSaysTheSame` is written into its OWN runtime, and the state file is taken back.
		const spath = join(pkg, ".boot-state.json"), rtOwn = join(tmp, "runtime-watch")
		const textOf = (f) => { try { return readFileSync(f, "utf8") } catch { return null } }
		const dirOf = (d) => { try { return readdirSync(d).sort().map((f) => [f, textOf(join(d, f))]) } catch { return null } }
		const world = () => { const r = bootAt(pkg).res; return JSON.stringify({ rows: ["registry"].map((l) => `${l} ${LV[rowOf(r, l).level]} ${rowOf(r, l).text}`), state: textOf(spath), runtime: dirOf(join(process.env.CLAUDE_COMM_RUNTIME, "claude-comm", "sessions")) }) }
		let before = null, after = null
		const stateBefore = textOf(spath)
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
			// what the one session start left: its runtime, the state file (absent stays absent)
			rmSync(rtOwn, { recursive: true, force: true })
			if (stateBefore === null) rmSync(spath, { force: true }); else writeFileSync(spath, stateBefore)
		}
		after = world(); if (!sessionPid()) said.push("leavesNothing: its registry half is NOT ARMED (no claude session above this run)"); want("leavesNothing", before !== null && after === before, `the group left the fixture changed: before ${before} / after ${after}`)
		const LEGS = ["none.quiet", "live", "deadLock", "taskDue.warns", "taskDue.liveWatchSilent", "badRow.warns", "tasksMissing", "tasksFifo", "lockJunk", "lockFifo", "watchInvalid", "noLeader", "noAgents", "configUnreadable", "clearSaysTheSame", "noKey.noRow", "importFails",
			"noSource", "leaderNotOnRoster", "leaderOther", "lockDeadLink", "watchDirFile", "taskOrder", "lookFails", "leavesNothing", "field.configUnreadable",
			"field.none.mention", "field.taskDue.notAWord", "field.live", "field.lockUnreadable.named", "field.invalid.noLevel", "field.noKey.notAWord"]
		ran--; assert("watch: boot says whether the leader's watch lives, and what it could not read", LEGS.every((k) => L[k] === true), `${sessionPid() ? "" : "HALF NOT ARMED (no claude above: the registry half of leavesNothing saw nothing) · "}${LEGS.map((k) => `${k}=${L[k]}`).join(" ")}${said.length ? `; ${said.join("; ")}` : ""}`)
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

	// A real parent by argv[0], as in the registry arm. The window and the configured
	// leader are independent. No real transcript, watch or suite in these fast boots.
	const codexChecks = [
		"window identity and registry", "window advice and leader watch", "page limit and previous report",
		"hidden window and declared name", "refused name", "unreadable watch lock", "due task",
		"missing instructions", "empty instructions", "hook follows Claude", "gate warning",
		"retry quotes the window folder", "retry without a window uses PWD",
	].map((n) => `Codex boot: ${n}`)
	if (codexChecks.some(wanted)) {
		const cfg = join(pkg, ".comm", "config.json"), page = join(pkg, "AGENTS.md"), state = join(pkg, ".boot-state.json")
		const lock = join(pkg, ".comm", "watch", "chief.json"), tasks = join(pkg, "due41.tsv"), proof = join(pkg, PROVE_RED_FILE)
		const saved = [cfg, page, state, lock, tasks, proof].map(p => [p, existsSync(p) ? readFileSync(p) : null])
		const home = join(tmp, "window41"), rt = join(home, "runtime")
		const verdicts = new Map()
		const check = (i, ok, detail) => verdicts.set(i, [!!ok, detail])
		let fault = "not reached"
		try {
			const quotedFolder = join(home, "reader's desk")
			mkdirSync(quotedFolder, { recursive: true })
			for (const host of ["claude", "codex"]) symlinkSync("/bin/sh", join(home, host))
			// The same script, with just the ancestor walk reporting no window, whatever is above this control.
			const hidden = join(home, "boot.mjs")
			copyFileSync(SELFFILE, hidden)
			for (const f of ["comm.mjs", "config.mjs", "watch.mjs"]) symlinkSync(join(dirname(SELFFILE), f), join(home, f))
			writeFileSync(join(home, "session-registry.mjs"), `export * from ${JSON.stringify(new URL("../bin/session-registry.mjs", import.meta.url).href)}\nexport const agentPid = () => 0, sessionPid = () => 0\n`)
			// Only whoami loses its answer. The report must still reach this control.
			const lost = join(home, "lost.mjs")
			writeFileSync(lost, `import cp from "node:child_process"
import { syncBuiltinESMExports } from "node:module"
const spawn = cp.spawnSync
cp.spawnSync = (file, args, opts) => args?.[1] !== "whoami" ? spawn(file, args, opts)
	: process.env.PROVE_RED_WHO === "exit2" ? { status: 2, stdout: "", stderr: "" }
	: process.env.PROVE_RED_WHO === "broken" ? { status: 1, stdout: "", stderr: "SyntaxError: broken bus" }
	: process.env.PROVE_RED_WHO === "optout" ? { status: 0, stdout: "reader41" }
	: process.env.PROVE_RED_WHO === "killed" ? { status: null, signal: "SIGKILL" }
	: process.env.PROVE_RED_WHO === "timeout" ? { status: null, error: { code: "ETIMEDOUT" }, signal: "SIGTERM" }
	: process.env.CLAUDE_COMM_AGENT ? { status: 1, error: new Error("EPERM"), stdout: "" }
	: { status: 0, stdout: "  " }
syncBuiltinESMExports()
`)
			const launch = (host, name = "reader41", hook = false, lose = false) => {
				let args = [process.execPath, ...(lose ? ["--import", lost] : []), host ? SELFFILE : hidden, "--json", "--fast", "--root", pkg, "--field", tmp]
				if (hook) args.push("--hook")
				if (host) args.unshift(join(home, host), "-c", 'unset CLAUDE_COMM_AGENT; "$@"; exit $?', "parent")
				if (hook) args.unshift(join(home, "claude"), "-c", '"$@"; exit $?', "outer")
				const r = spawnSync(args[0], args.slice(1), { cwd: lose === "killed" ? quotedFolder : pkg, encoding: "utf8", timeout: 40000,
					input: hook ? JSON.stringify({ source: "startup", transcript_path: join(home, "hook.jsonl") }) : "",
					env: { ...process.env, CLAUDE_COMM_RUNTIME: rt, CLAUDE_COMM_AGENT: name, PROVE_RED_WHO: String(lose) } })
				try {
					if (r.error || r.signal) throw r.error || new Error(r.signal)
					const result = JSON.parse(r.stdout)
					return (label) => rowOf(result, label)
				} catch (e) {
					const lines = r.stderr?.trim().split(/\r?\n/) || []
					const cause = lines.find(line => /^\s*\w*Error(?: \[[^\]]+\])?:/.test(line)) || lines[0] || "no stderr"
					throw new Error(`${host || "hidden"} ${name} hook=${hook} lost=${lose} exit=${r.status}: ${e.message} / ${cause}`)
				}
			}
			const set = (program, extra = {}) => writeFileSync(cfg, JSON.stringify({ leader: "chief", agents: { chief: ".", reader41: "reader41" }, program, watch: { keepAliveS: 3300, ...extra } }))
			const advice = r => /--no-daemon.*under borne/.test(r("gate").text)
			const start = r => /node bin\/watch\.mjs/.test(r("watch").text)
			const blocked = r => /cannot start under Codex/.test(r("watch").text) && !start(r)
			const denied = r => r("session").level === WARN && /declared "bogus" - REFUSED/.test(r("session").text)
			const okName = r => r("session").level === OK && /declared "reader41" - honoured/.test(r("session").text) && !/no CLAUDE_COMM_AGENT needed/.test(r("session").text)
			const program = { "*": "codex" }
			let prev = {}
			if (existsSync(state)) prev = JSON.parse(readFileSync(state, "utf8"))
			const report = prev.reportBytes || 137
			writeFileSync(state, JSON.stringify({ ...prev, reportBytes: report }))
			const size = 28000 - statSync(join(pkg, "STATUS.md")).size - report
			const fits = Number.isSafeInteger(size) && size > 0 && size <= 28000
			const body = "x".repeat(fits ? size : 1)
			writeFileSync(page, body)
			writeFileSync(proof, "{bad")
			set({ ...program, chief: "claude" })
			const cc = launch("claude"), helper = launch("codex"), quiet = launch(null)
			// Force a non-green Claude row. A green row never exposes its causes.
			writeFileSync(state, JSON.stringify({ ...prev, reportBytes: 28001 }))
			const claudeOver = launch("claude")("budget")
			writeFileSync(state, JSON.stringify({ ...prev, reportBytes: report }))
			set(program)
			const cx = launch("codex")
			const pid = /codex \/proc\/(\d+)/.exec(cx("session").text)?.[1]
			check(0, pid && okName(cx) && cx("registry").level === OK && cx("registry").text.includes("codex pid " + pid + " - the Claude transcript registry") &&
				!existsSync(join(rt, "claude-comm", "sessions", pid + ".json")), cx("session").text + " / " + cx("registry").text)
			const guest = launch("claude")
			check(1, claudeOver.level === RED && !claudeOver.causes?.length && !advice(quiet) && /no claude ancestor/.test(quiet("session").text) && start(quiet) && start(cc) && start(helper) && blocked(cx) && blocked(guest) && !advice(cc) && advice(helper) && advice(cx) && !advice(guest) &&
				helper("budget").text === cc("budget").text && /CLAUDE\.md \+ STATUS\.md/.test(cc("budget").text) && guest("budget").text === cx("budget").text,
				`Claude over cap: ${JSON.stringify(claudeOver)} / ` + [cc, helper, quiet, cx, guest].map(r => `${r("session").text} advice=${advice(r)} watch=${r("watch").text}`).join(" / "))
			writeFileSync(page, body + "x")
			const over = launch("codex")
			check(2, fits && cx("budget").level === WARN && /28000 B of 28000 .*AGENTS\.md \+ STATUS\.md/.test(cx("budget").text) &&
				cx("budget").text.includes("+ " + report + " B of previous report") && !cx("budget").text.includes("tokens") &&
				cx("budget").causes?.join() === "tier0-size" && over("budget").causes?.join() === "tier0-over" &&
				over("budget").level === RED && /28001 B/.test(over("budget").text), `room=${size} / ${cx("budget").text} / ${over("budget").text}`)
			writeFileSync(page, "Read STATUS.md")
			const blind = launch(null), no = launch(null, "bogus"), visible = launch("codex", "bogus")
			check(3, okName(blind) && /no visible agent window.*--no-daemon/.test(blind("session").text) &&
				/no visible agent window/.test(blind("registry").text) && advice(blind), blind("session").text)
			const gates = [cx, blind].map(r => r("gate"))
			check(10, gates.every(g => g.level >= WARN && g.causes?.includes("prove-red:unreadable")), gates.map(g => g.text).join(" / "))
			// Inspect the file written by the hook, before another hook can prune the entry.
			const lostHook = launch("claude", "bogus", true, "timeout")
			const recordedPid = /^pid (\d+) ->/.exec(lostHook("registry").text)?.[1]
			const recorded = recordedPid && JSON.parse(readFileSync(join(rt, "claude-comm", "sessions", recordedPid + ".json"), "utf8")).agent
			const exit2 = launch("codex", "reader41", false, "exit2")("session")
			const broken = launch(null, "reader41", false, "broken")("session")
			const off = [null, "claude"].map(host => launch(host, "none", false, "optout")("session"))
			const killed = launch("claude", "reader41", false, "killed")("session")
			const quotedBus = "'" + join(pkg, "bin", "comm.mjs").split("'").join("'\\''") + "'"
			const retry = "node " + quotedBus + " whoami --agent-root "
			const expectedFolder = "'" + quotedFolder.split("'").join("'\\''") + "'"
			check(11, killed.level === WARN && killed.text.includes(retry + expectedFolder), killed.text)
			check(12, broken.level === WARN && broken.text.includes(retry + '"$PWD"'), broken.text)
			const unknown = [lostHook("session"), exit2, broken, killed, ...["reader41", ""].map(n => launch(null, n, false, true)("session"))]
			check(4, denied(no) && denied(visible) && off.every(r => r.level === OK && /deliberately OFF/.test(r.text)) && /\/proc\/\d+/.test(off[1].text) &&
				/killed by SIGKILL/.test(killed.text) &&
				recorded === "unnamed" && lostHook("registry").level === OK && /declared "bogus".*timed out/.test(lostHook("session").text) &&
				/declared "reader41".*exit 2/.test(exit2.text) && /exit 1/.test(broken.text) &&
				unknown.every(r => r.level === WARN && /bus could not be asked here.*unnamed.*whoami/.test(r.text) &&
					!/REFUSED|off the bus|honoured|by directory/i.test(r.text)),
				`registry agent=${recorded} / ` + [no("session"), visible("session"), ...off, ...unknown].map(r => r.text).join(" / "))
			mkdirSync(dirname(lock), { recursive: true })
			writeFileSync(lock, "{bad")
			const both = () => [launch("codex"), launch(null)]
			const bad = both().map(r => r("watch"))
			check(5, bad.every(w => w.level === WARN && w.causes?.includes("watch-unreadable:lock") &&
				/EJSON.*cannot start under Codex.*remove \.comm\/watch\/chief\.json/.test(w.text) && !/start one|node bin\/watch/.test(w.text)),
				bad.map(w => w.text).join(" / "))
			rmSync(lock)
			set(program, { tasks: "due41.tsv" })
			writeFileSync(tasks, "2020-01-01 09:00\tdo the thing\tsrc\n")
			const due = both()
			check(6, due.every(r => r("watch").level === WARN && r("watch").causes?.includes("watch-task") &&
				/TASK do the thing/.test(r("watch").text) && blocked(r)), due.map(r => r("watch").text).join(" / "))
			set(program)
			const mode = statSync(page).mode & 0o777
			let unreadable, readable = process.getuid?.() === 0
			if (!readable) {
				chmodSync(page, 0o000)
				try {
					try { readFileSync(page); readable = true } catch (e) { if (e.code !== "EACCES") throw e }
					if (!readable) unreadable = launch(null)("budget")
				} finally { chmodSync(page, mode) }
			}
			rmSync(page)
			const missing = launch("codex")("budget")
			check(7, !readable && missing.level === RED && /AGENTS\.md.*do not exist/.test(missing.text) && missing.causes?.includes("tier0-missing") &&
				unreadable.level === RED && /AGENTS\.md.*EACCES.*cannot be read/.test(unreadable.text) && unreadable.causes?.includes("tier0-unreadable"),
				missing.text + " / " + (readable ? "COULD NOT RUN (red, never passed): mode 000 is readable by this user" : "mode 000: " + unreadable.text))
			const empty = ["", " \t\n"].flatMap(s => { writeFileSync(page, s); return both().map(r => r("budget")) })
			writeFileSync(page, " ".repeat(fits ? size : 1))
			const full = launch(null)("budget")
			writeFileSync(page, " ".repeat(fits ? size + 1 : 1))
			const blankOver = launch("codex")("budget")
			check(8, blankOver.level === RED && blankOver.causes?.includes("agents-empty") &&
				blankOver.causes?.includes("tier0-over") && [...empty, full].every(r => r.level === WARN && /^AGENTS\.md is empty or whitespace/.test(r.text.slice(0, 96)) &&
				r.causes?.includes("agents-empty")) && full.causes?.includes("tier0-size"),
				[...empty, full, blankOver].map(r => r.text + " / " + r.causes).join(" / "))
			writeFileSync(page, "Read STATUS.md")
			const hooked = launch("codex", "reader41", true), noWindow = launch(null, "reader41", true)
			check(9, hooked("registry").level === OK && /hook\.jsonl.*written and re-read/.test(hooked("registry").text) && !advice(hooked) &&
				!advice(noWindow) && /no claude ancestor/.test(noWindow("session").text), hooked("registry").text + " / " + noWindow("session").text)
		} catch (e) { fault = e.message }
		finally {
			for (const [path, before] of saved) {
				if (before === null) rmSync(path, { force: true })
				else writeFileSync(path, before)
			}
			rmSync(home, { recursive: true, force: true })
		}
		codexChecks.forEach((name, i) => assert(name, ...(verdicts.get(i) || [false, fault])))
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
	const leakCommand = (mode) => "(cd '" + pkg.split("'").join("'\\''") + "' && node bin/leak-check.mjs " + mode + ")"
	// Shorten only the history scan in the fixture's boot. A normal failure can
	// mention ETIMEDOUT on stderr without hitting the deadline.
	{
		const boot = join(pkg, "bin", "boot.mjs"), scanner = join(pkg, "bin", "leak-check.mjs")
		const src = readFileSync(boot, "utf8"), saved = readFileSync(scanner)
		const scan = (body) => {
			writeFileSync(scanner, 'if (process.argv[2] === "--all-cached") { ' + body + ' }\n')
			const r = spawnSync(process.execPath, [boot, "--json", "--fast", "--root", pkg, "--field", tmp], { encoding: "utf8" })
			return rowOf(JSON.parse(r.stdout), "leak")
		}
		// The caller may be under any window: each world is set by hand, and a line that no longer matches says so.
		const world = (seen, hidden) => {
			let text = src
			for (const [line, put] of [[/(\[lc, "--all-cached"\].*?timeout: )30000/, "$11500"],
				[/^const codexPid = .*$/m, `const codexPid = ${seen ? process.pid : 0}`], [/^const hiddenCodex = .*$/m, `const hiddenCodex = ${hidden}`]]) {
				if (!line.test(text)) throw new Error(`the leak control no longer finds ${line} in bin/boot.mjs`)
				text = text.replace(line, put === "$11500" ? (_, prefix) => prefix + "1500" : put)
			}
			writeFileSync(boot, text)
		}
		const tooSlow = "setTimeout(() => {}, 4000)"
		let slow, failed, killed, seenSlow, noCodex, typed
		try {
			world(true, false)
			seenSlow = scan(tooSlow)
			world(false, false)
			noCodex = scan(tooSlow)
			world(false, true)
			killed = scan('process.kill(process.pid, "SIGKILL")')
			slow = scan(tooSlow)
			failed = scan('console.error("ETIMEDOUT in fixture"); process.exitCode = 7')
			// The advice, typed as printed from a folder below the tree: it must act on the tree.
			writeFileSync(scanner, "console.log(process.cwd())\n")
			const advice = slow.text?.match(/Run without this limit(?: outside the sandbox)?: ([\s\S]+)$/)?.[1] || "exit 9"
			typed = spawnSync("/bin/sh", ["-c", advice + " && pwd -P"], { cwd: join(pkg, "test"), encoding: "utf8" })
		} finally {
			writeFileSync(boot, src)
			writeFileSync(scanner, saved)
		}
		assert("leak: a killed scan names the signal without claiming a timeout",
			killed.level === WARN && killed.causes?.includes("failed") &&
			killed.text === "the scan FAILED (killed by SIGKILL) - nothing was checked", JSON.stringify(killed))
		const history = leakCommand("--all-cached")
		const limit = "nothing was checked - 30s timeout (full history can take longer). Run without this limit"
		assert("leak: only a scan timeout gives the one-off history command",
			[slow, failed].every(r => r.level === WARN && r.causes?.includes("failed")) &&
			slow.text === limit + " outside the sandbox: " + history &&
			failed.text === "the scan FAILED (exit 7) - nothing was checked: ETIMEDOUT in fixture", JSON.stringify([slow, failed]))
		assert("leak: only a Codex, seen or hidden, is told to leave the sandbox",
			[seenSlow, slow].every(r => r.text === limit + " outside the sandbox: " + history) &&
			noCodex.text === limit + ": " + history, JSON.stringify([seenSlow, slow, noCodex]))
		assert("leak: the printed command, typed from a folder below, acts on this tree",
			typed.status === 0 && typed.stdout.startsWith(realpathSync(pkg) + "\n"), JSON.stringify([typed.status, typed.stdout, typed.stderr]))
		assert("leak: the printed command leaves the caller in the original folder",
			typed.status === 0 && typed.stdout === realpathSync(pkg) + "\n" + realpathSync(join(pkg, "test")) + "\n",
			JSON.stringify([typed.status, typed.stdout, typed.stderr]))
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
		const hooksHere = hooksBad(noHooks) && noHooks.text.endsWith(": " + leakCommand("--install-hooks"))
		const scanHere = found(inTree) && inTree.text.endsWith(": " + leakCommand("--all-cached"))
		assert("leak: the hook and private word commands both select this tree",
			hooksHere && scanHere, `--install-hooks targets this tree=${hooksHere}, --all-cached targets this tree=${scanHere}`)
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
		const files = ["STATUS.md", "bin/comm.mjs", "install.mjs", "test/attack.mjs", "test/selftest.mjs", "test/selftest-codex.mjs"]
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
	//   ②b the SAME orphaned run with a stand-in `codex` between it and `setsid -f`: REFUSED still (no kitty), and the session is no longer named as missing - the
	//   guard's own question is agentPid(), seen under a Claude as under a Codex
	//   ⑤ the verdict function, one variable at a time: both above = ok; no claude; no kitty; neither; a walk that could not finish; a module that did not load;
	//   and under a Codex, through the REAL walk and agentPid() on a table of processes: a codex window = ok; the same chain named `kodex`, or `codex app-server`,
	//   or with no kitty = refused, each naming what is missing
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
		// the same, with a stand-in `codex` (node under that name) as the orphan's parent
		const codexRun = (args) => {
			const out = join(io, `${++n}.out`), code = join(io, `${n}.code`), pidf = join(io, `${n}.pid`), link = join(io, "codex")
			const rd = (f) => { try { return readFileSync(f, "utf8") } catch { return "" } }
			try { symlinkSync(process.execPath, link) } catch {}
			const runner = 'const f=require("fs"),c=require("child_process"),[o,k,p,...a]=process.argv.slice(1);f.writeFileSync(p,String(process.pid));' +
				'const r=c.spawnSync(process.execPath,a,{encoding:"utf8",timeout:20000,argv0:"node"});f.writeFileSync(o,String(r.stdout||"")+String(r.stderr||""));f.writeFileSync(k+".tmp",String(r.status));f.renameSync(k+".tmp",k)'
			const sp = spawnSync("setsid", ["-f", link, "-e", runner, "--", out, code, pidf, nested, "--prove-red", ...args], { stdio: "ignore", timeout: 10000, env })
			if (sp.error) return { code: null, out: `setsid: ${sp.error.code || sp.error.message}` }
			for (const until = Date.now() + 25000; Date.now() < until && !existsSync(code); nap(50)) {}
			if (!existsSync(code)) {
				const pid = Number(rd(pidf).trim())
				try { if (pid > 1 && rd(`/proc/${pid}/cmdline`).includes(out)) process.kill(-pid, "SIGKILL") } catch {}
			}
			return { code: existsSync(code) ? Number(rd(code).trim()) : null, out: rd(out) }
		}
		const REFUSED = /refused - this --prove-red would run the REAL suite/, RUNNING = /another --prove-red is RUNNING/
		const BOTH = /a `claude` or `codex` window ancestor[\s\S]*a `kitty` ancestor/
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
			const a2b = codexRun([])
			const unchanged = readFileSync(recFile).equals(planted)
			let emptied = false
			try { emptied = readdirSync(priv).length === 0 } catch {}
			const ok1 = !!a1 && a1.code === 2 && RUNNING.test(a1.out) && !REFUSED.test(a1.out)
			const ok2 = a2.code === 2 && REFUSED.test(a2.out) && BOTH.test(a2.out) && !RUNNING.test(a2.out)
			const ok3 = cheapSpared && a3.code === 2 && RUNNING.test(a3.out) && !REFUSED.test(a3.out)
			const ok4 = a4.every((r) => r.code === 2 && REFUSED.test(r.out) && BOTH.test(r.out) && !RUNNING.test(r.out))
			const ok2b = a2b.code === 2 && REFUSED.test(a2b.out) && /not above this process: a `kitty` ancestor/.test(a2b.out) && /codex \d+ \(by /.test(a2b.out) && !RUNNING.test(a2b.out)
			const hit = (name, pid) => ({ name, pid, by: "comm" })
			const W = (hits, fault = null) => ({ hits, fault })
			const p = [realSuiteWorld(W([hit("claude", 5), hit("kitty", 4)]), 5), realSuiteWorld(W([hit("kitty", 4)]), 0), realSuiteWorld(W([hit("claude", 5)]), 5),
				realSuiteWorld(W([]), 0), realSuiteWorld(W([hit("claude", 5), hit("kitty", 4)], "cannot read /proc/9/stat"), 5),
				realSuiteWorld(null, 0, "test/window-owners.mjs: ERR_MODULE_NOT_FOUND")]
			const ok5 = p[0].ok === true && !p[1].ok && /claude/.test(p[1].why) && !/kitty/.test(p[1].why) && !p[2].ok && /kitty/.test(p[2].why) && !/claude/.test(p[2].why) &&
				!p[3].ok && /claude/.test(p[3].why) && /kitty/.test(p[3].why) && !p[4].ok && p[4].kind === "fault" && /cannot read/.test(p[4].why) &&
				!p[5].ok && p[5].kind === "fault" && /ERR_MODULE_NOT_FOUND/.test(p[5].why)
			// the codex rows: this process (9) under a shell (8) under `argv` (7) under `top` (6) under pid 1 - one thing moves between two rows
			const under = (argv, top = "kitty") => {
				const T = { 9: [8, ["node"]], 8: [7, ["bash"]], 7: [6, argv], 6: [1, [top]], 1: [0, ["systemd"]] }
				const comm = (pid) => String(T[pid][1][0]).split("/").pop()
				const rd = { stat: (pid) => `${pid} (${comm(pid)}) S ${T[pid][0]} 0`, comm, cmdline: (pid) => T[pid][1].join("\0") + "\0", exe: (pid) => `/usr/bin/${comm(pid)}` }
				const session = agentPid(9, rd)
				return { session, ...realSuiteWorld(windowOwnersAbove(9, rd), session) }
			}
			const cx = under(["/x/bin/codex", "--no-daemon"]), kx = under(["/x/bin/kodex", "--no-daemon"]), sv = under(["/x/bin/codex", "app-server"]), nk = under(["/x/bin/codex", "--no-daemon"], "tmux")
			const noAgent = (r) => !r.ok && r.session === 0 && r.kind === "missing" && /a `claude` or `codex` window ancestor/.test(r.why) && !/a `kitty` ancestor/.test(r.why)
			const ok7 = cx.ok === true && cx.session === 7 && /codex 7/.test(cx.found) && noAgent(kx) && noAgent(sv) && /codex 7/.test(sv.found) &&
				!nk.ok && nk.session === 7 && /a `kitty` ancestor/.test(nk.why) && !/`codex` window ancestor/.test(nk.why)
			const tm = refusalText({ ...p[3], needsReal: true }, "R1 a gate", "S"), tf = refusalText({ ...p[5], needsReal: true }, "R1 a gate", "S")
			const cm = couldNotRunNoSession(p[3], "R1 a gate", "S"), cf = couldNotRunNoSession(p[5], "R1 a gate", "S")   // the two arms' own words, same rule
			const ok6 = /--no-daemon/.test(cm) && /--no-daemon/.test(tm) && /kitty window/.test(cm) && cm.includes("--prove-red --only 'R1 a gate'") && !/kitty window|borne node/.test(cf) && cf.includes(p[5].why) && /KITTY window/.test(tm) && BOTH.test(tm) && tm.includes("borne node bin/boot.mjs --prove-red --only 'R1 a gate' > /tmp/comm-prove-red-S.log") &&
				/ERR_MODULE_NOT_FOUND/.test(tf) && !/borne node/.test(tf) && !/Type it/.test(tf) && !/attached/i.test(tf)
			L = { ok1, ok2, ok2b, a2b, ok3, ok4, ok5, ok6, ok7, codex: [cx, kx, sv, nk], unchanged, emptied, world, cheapSpared, a1, a2, a3, a4 }
		} catch (e) { thrown = e } finally {
			try { if (keep) writeFileSync(recFile, keep); else rmSync(recFile, { force: true }) } catch {}
		}
		const said = (r) => !r ? "not run" : `exit ${r.code}, ${REFUSED.test(r.out) ? "REFUSED" : RUNNING.test(r.out) ? "stopped at RUNNING" : JSON.stringify(r.out.slice(0, 90))}`
		if (thrown || !L) assert(NAME, false, `THE LEGS THREW before a verdict: ${(thrown && (thrown.stack || thrown.message)) || thrown}`.split("\n").slice(0, 3).join(" | "))
		else assert(NAME, L.ok1 && L.ok2 && L.ok2b && L.ok3 && L.ok4 && L.ok5 && L.ok6 && L.ok7 && L.unchanged && L.emptied,
			`① attached: ${said(L.a1)}=${L.ok1}; ② the SAME through setsid -f: ${said(L.a2)}, both ancestors named=${L.ok2}; ②b orphaned under a stand-in codex: ${said(L.a2b)}, only the kitty named as missing=${L.ok2b}; ③ orphaned, --only ${JSON.stringify("archive: a gated doc")}: ${said(L.a3)}=${L.ok3}` +
			`${L.cheapSpared ? "" : " (that filter selects a real-suite arm: the control is wrong)"}; ④ orphaned, --only each real-suite arm: ${L.a4.map(said).join(" | ")}, both named=${L.ok4}; ` +
			`⑤ the verdict, one variable each (both above, no claude, no kitty, neither, a walk that failed, a module that did not load)=${L.ok5}; ` +
			`⑥ the refusal's text by kind (missing: the kitty-window remedy + the launch with the caller's --only; fault: its cause, no launch line)=${L.ok6}; ` +
			`⑦ under a codex (a codex window, the same named kodex, codex app-server, no kitty), session and verdict: ${L.codex.map((r) => `${r.session}/${r.ok ? "ok" : "refused"}`).join(" ")}=${L.ok7}; ` +
			`record unchanged=${L.unchanged}, nested TMPDIR empty=${L.emptied}` +
			(L.world ? "" : noSessionHere()))
	}

	if (!tool.parts) playReal()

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
		fastAfter = after
		if (!tool.parts) judgeAnchor(after)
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
	// has been executing bin/session-registry.mjs through the generated stub since A29 was
	// written. A relaxed rule in a tool the suite runs would have left this print
	// byte-identical, and every --fast boot - which is ~100 % of boots -
	// would have gone on saying "last green on these bytes". One variable: one byte in a
	// tool the gate runs and never reads as a document.
	{
		run(false)   // re-record a green on the restored tree
		const quiet = level(run(true), "gate")
		// A matching fingerprint alone cannot date a green. Pair each receipt with the same
		// delivery timestamp in the fixture's log. Restore both before the next fingerprint.
		{
			const state = join(pkg, ".boot-state.json"), log = join(proj, ".comm", "log.jsonl")
			const old = readFileSync(state), mail = existsSync(log) ? readFileSync(log) : null
			const seen = []
			try {
				writeFileSync(state, JSON.stringify({ reportBytes: 137 }))
				const first = rowOf(run(true), "gate")
				assert("gate: report size alone is no recorded green",
					first.level === WARN && first.text.startsWith("never recorded green - "), JSON.stringify(first))
				for (const at of [undefined, "", "not a date", new Date().toISOString(), 1]) {
					writeFileSync(state, JSON.stringify({ ...JSON.parse(old), at }))
					writeFileSync(log, JSON.stringify({ delivered: at }) + "\n")
					const res = run(true), g = rowOf(res, "gate"), f = rowOf(res, "field:proj")
					// boot adds " · prove-red ..." to every gate row, full and --fast: judge the row's own words, before it
					seen.push([g.level, g.text.split(" · ")[0], f.text.match(/last delivery (?:date unknown|\S+ ago)/)?.[0]])
				}
			} finally {
				writeFileSync(state, old)
				if (mail === null) rmSync(log, { force: true })
				else writeFileSync(log, mail)
			}
			assert("gate: a green with no readable date warns even on the same bytes",
				seen.every(([level, text], i) => i === 3 ? level === UNKNOWN && /last green \d+[smhd] ago on these bytes$/.test(text)
					: level === WARN && text.endsWith("last green date unknown on these bytes")), JSON.stringify(seen))
			assert("field: a logged delivery can have an unknown date",
				seen.every(([, , text], i) => i === 3 ? /^last delivery \d+[smhd] ago$/.test(text) : text === "last delivery date unknown"), JSON.stringify(seen))
		}
		const [breakTool, fixTool] = swap(join(pkg, "bin", "claim.mjs"), (t) => `${t}\n// one byte the gate runs\n`)
		breakTool()
		const moved = level(run(true), "gate")
		fixTool()
		// ...and the arms kept OUTSIDE bin/: one byte in a file of test/ (A38 runs claim-red, A128 imports edge-legs), and a file nobody has listed yet,
		// the same answer; a file named as no input of the gate, none.
		const movedTests = {}
		for (const f of ["claim-red.mjs", "edge-legs.mjs", "latency.mjs"]) {
			const [breakArms, fixArms] = swap(join(pkg, "test", f), (t) => `${t}\n// one byte the gate runs\n`)
			breakArms(); movedTests[f] = level(run(true), "gate"); fixArms()
		}
		const tomorrow = join(pkg, "test", "written-tomorrow.mjs")
		writeFileSync(tomorrow, "// nobody has listed this one\n"); movedTests["a new file"] = level(run(true), "gate"); rmSync(tomorrow)
		assert("R11 a TOOL the gate runs is a gate input", quiet === UNKNOWN && moved === WARN && Object.entries(movedTests).every(([f, l]) => l === (f === "latency.mjs" ? UNKNOWN : WARN)),
			`same bytes -> ${LV[quiet]} ("on these bytes"); one byte in bin/claim.mjs -> ${LV[moved]} ("DIFFERENT bytes"); in test/: ${Object.entries(movedTests).map(([f, l]) => `${f} -> ${LV[l]}`).join(", ")} (want latency.mjs alone unmoved)`)
	}

	// hook/'s sources are gate inputs too (A201 judges the program built from them), its target/ is not. One byte each.
	{
		run(false)
		const quiet = level(run(true), "gate"), moved = {}
		for (const f of [join("src", "main.rs"), join("target", "written-by-cargo")]) {
			const p = join(pkg, "hook", f), was = existsSync(p) ? readFileSync(p) : null
			mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, Buffer.concat([was || Buffer.alloc(0), Buffer.from("\n")]))
			moved[f] = level(run(true), "gate")
			if (was) writeFileSync(p, was); else rmSync(p)
		}
		assert("R11 hook/'s sources are in the gate's print, its target/ is not", quiet === UNKNOWN && moved[join("src", "main.rs")] === WARN && moved[join("target", "written-by-cargo")] === UNKNOWN,
			`same bytes -> ${LV[quiet]}; one byte in hook/src/main.rs -> ${LV[moved[join("src", "main.rs")]]} (want ${LV[WARN]}); a file in hook/target -> ${LV[moved[join("target", "written-by-cargo")]]} (want ${LV[UNKNOWN]})`)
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

	// A SUB-AGENT'S COMPACTION IS NOT A START (FINDINGS.md#subagent-start), in THIS repo's `--hook`. ONE VARIABLE over three fires of
	// one compaction, all with an `agent_type`: no `agent_id` (a main session under --agent) and an empty one are this session's - a
	// report, a source counted - and a real one is a sub-agent's: neither.
	{
		const stateOf = () => { try { return readFileSync(join(pkg, ".boot-state.json"), "utf8") } catch { return null } }
		const compacted = (id) => {
			const state = stateOf(), r = spawnSync(process.execPath, [SELFFILE, "--json", "--fast", "--hook", "--root", pkg, "--field", tmp],
				{ encoding: "utf8", input: JSON.stringify({ source: "compact", transcript_path: "/x/88888888-8888-8888-8888-888888888888.jsonl", agent_type: "general-purpose", ...id }) })
			let report = false
			try { report = JSON.parse(r.stdout).rows.length > 0 } catch {}
			return { exit: r.status, bytes: r.stdout.length, report, counted: stateOf() !== state }
		}
		const byMain = compacted({}), byEmpty = compacted({ agent_id: "" }), bySub = compacted({ agent_id: "a2f9a105e9586186f" })
		const isStart = (x) => x.report && x.counted
		assert("a sub-agent's compaction is not this session's start: no report, no count",
			isStart(byMain) && isStart(byEmpty) && bySub.exit === 0 && bySub.bytes === 0 && !bySub.counted,
			`no agent_id -> ${JSON.stringify(byMain)}; an empty one -> ${JSON.stringify(byEmpty)} (both want a report, counted); a sub-agent's -> ${JSON.stringify(bySub)} (wants exit 0 and nothing)`)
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
		const asSession = (runtime, input = JSON.stringify({ source: "startup", transcript_path: tp })) => {
			spawnSync(fake, ["-c",
				`CLAUDE_COMM_RUNTIME=${runtime} ${process.execPath} ${SELFFILE} --json --fast --hook ` +
				`--root ${pkg} --field ${tmp} > ${out} 2>&1; echo done`],
				{ encoding: "utf8", input })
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

		// ONE VARIABLE against it too: the payload does not parse. Boot still reports, and the row says the session was not
		// recorded - a lost `payload &&` would crash boot at that start, and `|| true` in the settings would hide the crash.
		const junk = asSession(join(tmp, "registry-junk"), "not json at all")
		assert("registry: a payload that does not parse still reports, and WARNS",
			junk.level === WARN && /NOT RECORDED/.test(junk.text), `"not json at all" -> ${LV[junk.level] || "NO ROW"}: ${junk.text.slice(0, 46)}`)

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
				const refused = bare.status === 1 && /✗ NOT CLOSED.*carries \d+ acknowledged causes and --amended named none/.test(bare.stdout || "") &&
					!/✓ CLOSED|⟳ amended/.test(bare.stdout)
				// ...and it must change NOTHING: a refusal that half-wrote would be worse than
				// the defect, since the operator would believe nothing happened.
				const untouched = JSON.stringify((stateOf().ackCauses || {}).tree || {}) === JSON.stringify(both)
				touchStatus()
				const missing = closeRun2([...ackWith("cause A: work in flight"), "--amended", "tree@nope=unknown cause"])
				assert("close: an unknown amendment signature refuses without discharging either cause",
					missing.status === 1 && /✗ NOT CLOSED - --amended tree@nope names a cause that was never acknowledged/.test(missing.stdout || "") &&
					!/✓ CLOSED|⟳ amended/.test(missing.stdout) && JSON.stringify(stateOf().ackCauses?.tree) === JSON.stringify(both),
					`tree@nope exit ${missing.status}, causes ${JSON.stringify(stateOf().ackCauses?.tree)}`)
				// Amending A must leave B standing. This is the assertion that fails on a
				// count keyed by row.
				touchStatus()
				const amended = closeRun2([...ackWith("cause B: something else entirely"), "--amended", `tree@${sigA}=it measures something else now`])
				const after = (stateOf().ackCauses || {}).tree || {}
				const aGone = !after[sigA], bStands = !!after[sigB]
				assert("close: an amendment discharges ONE cause, not the whole row",
					separate && aGone && bStands && refused && untouched && amended.status === 0 &&
					/⟳ amended/.test(amended.stdout) && /✓ CLOSED/.test(amended.stdout),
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

		// ── F13: --hook writes the machine's session registry, which --root does not govern ──
		//
		// The registry write lands on the machine, on the LIVE session, and bin/context.mjs is keyed on it. A probe
		// rooted at a throwaway checkout replaced the reviewer's own entry with a scratchpad transcript path while
		// review #7 was being written.
		//
		// THE ARM MUST NOT BE THE DEFECT: CLAUDE_COMM_RUNTIME is what the refusal keys on, so
		// it is unset for the child - and XDG_RUNTIME_DIR is pointed at a throwaway, so if the
		// refusal ever fails the damage lands in the fixture rather than on this machine.
		{
			const other = join(tmp, "other-tree")
			mkdirSync(join(other, "bin"), { recursive: true })
			cpSync(join(pkg, "bin"), join(other, "bin"), { recursive: true })
			const env = { ...process.env, XDG_RUNTIME_DIR: join(tmp, "f13-runtime") }
			delete env.CLAUDE_COMM_RUNTIME
			// under a fake `claude`, so there IS a session to file an entry for, whatever launched the control
			const fake13 = join(tmp, "claude")
			try { symlinkSync("/bin/sh", fake13) } catch {}
			const hookAt = (e) => spawnSync(fake13, ["-c", `${process.execPath} ${SELFFILE} --fast --hook --json --root ${other} --field ${tmp}; exit $?`],
				{ encoding: "utf8", env: e, input: JSON.stringify({ source: "startup", transcript_path: join(tmp, "x.jsonl") }) })
			const entriesIn = (d) => { try { return readdirSync(join(d, "claude-comm", "sessions")).length } catch { return 0 } }
			const rowsOf = (r) => { try { return JSON.parse(r.stdout).rows.map((x) => x.label) } catch { return [] } }
			const refused = hookAt(env)
			// POSITIVE CONTROL: the same command with the registry redirected, which is what
			// the arms and any honest experiment already do. It must NOT be refused.
			const allowed = hookAt({ ...env, CLAUDE_COMM_RUNTIME: join(tmp, "f13-runtime2") })
			assert("hook: --root elsewhere without a redirected registry is refused",
				// NOT `status === 0`: a boot's exit code reports its ROWS, and a bare checkout in a
				// temp directory has red ones. The property is that the call was not REFUSED and
				// the hook reached its registry row - an arm that demanded exit 0 failed on a
				// healthy refusal-free run, which is a different variable than the one in its title.
				refused.status === 2 && /session registry/.test(refused.stdout) && rowsOf(refused).length === 0 && entriesIn(env.XDG_RUNTIME_DIR) === 0 &&
				allowed.status !== 2 && rowsOf(allowed).includes("registry") && entriesIn(join(tmp, "f13-runtime2")) === 1,
				`--hook --root <other> with CLAUDE_COMM_RUNTIME unset -> exit ${refused.status} (want 2), ${rowsOf(refused).length} row(s) (want none), ` +
				`${entriesIn(env.XDG_RUNTIME_DIR)} entr(y/ies) in the throwaway runtime folder (want 0); positive control, the same call with the registry redirected -> exit ${allowed.status} (any but 2), ` +
				`its registry row ${rowsOf(allowed).includes("registry") ? "there" : "ABSENT"}, ${entriesIn(join(tmp, "f13-runtime2"))} entr(y/ies) (want 1)`)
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
		const ownDetector = createHash("sha256").update(readFileSync(join(pkg, "bin", "boot.mjs"))).update("\0").update(readFileSync(join(pkg, "test", "boot-red.mjs"))).digest("hex").slice(0, 12)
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

	assert("the control leaves the machine's real registry untouched", ...registryVerdict())
	} // playStub

	function registryVerdict() {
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
			// only transcripts this control handles are its fixtures'. A session may close after /clear or compaction.
			// Allow its own transcript (~/.claude/projects/) even then. Anything else stays damage -
			// this arm exists because a probe once rewrote a live entry to a SCRATCHPAD path, outside any fixture.
			else if (realAfter.get(f).hash !== v.hash) {
				const t = realAfter.get(f).transcript, pid = Number(String(f).replace(/\.json$/, ""))
				const own = typeof t === "string" && !t.startsWith(tmp) && t.startsWith(join(homedir(), ".claude", "projects") + "/") &&
					Number.isFinite(pid)
				;(own ? relived : changed).push(f)
			}
		}
		for (const [f, v] of realAfter) {
			if (realBefore.has(f)) continue
			;(v.transcript && v.transcript.startsWith(tmp) ? leaked : foreign).push(f)
		}
		const moved = changed.length + vanished.length + leaked.length
		return [moved === 0,
			`${REAL_REG}: ` +
			(moved === 0 ? "no entry changed, vanished, or appeared carrying a fixture transcript"
				: `THIS CONTROL MOVED IT - changed ${JSON.stringify(changed)}, vanished ${JSON.stringify(vanished)}, fixture transcripts ${JSON.stringify(leaked)}`) +
			(foreign.length ? ` · ${foreign.length} session(s) started on this machine during the run (${foreign.join(", ")}) - the world moving, not this control` : "") +
			(relived.length ? ` · ${relived.length} session(s) re-recorded themselves during the run (${relived.join(", ")}) to their own transcripts - the world moving, not this control` : "") +
			(departed.length ? ` · ${departed.length} session(s) ENDED during the run (${departed.join(", ")}) - their pids are gone, so this control did not remove them` : "")]
	}

	if (!tool.parts) playStub()
	else {
		const { inventory, runParts } = tool.parts
		const names = inventory(readFileSync(fileURLToPath(import.meta.url), "utf8"), real)
		const dir = checkpoint
		const result = runParts({ dir, names, real,
			measure, first,
			safe: registryVerdict,
			play(part, report, record) {
				observe = report
				const capture = method => (...args) => {
					const line = args.join(" ")
					const mark = line.match(/^\s*✗\s*(.*)/)
					if (mark) record(mark[1] || part, line)
					globalThis.console[method](...args)
				}
				console = { ...globalThis.console, log: capture("log"), error: capture("error") }
				if (part === "stub") {
					playStub()
					// The quick half of R1 must be true before this part can be saved.
					if (fastAfter !== WARN) console.log("✗ R1: --fast did not warn after the anchor changed")
					return fastAfter === WARN && !failed
				}
				if (part === "control") {
					playReal(part)
					const line = "real control " + verdictOf(realControl)
					if (realControl.level !== OK) record("real control", line)
					console.log(line)
					return realControl.level === OK && !failed
				}
				// Entry here requires a validated control and stub, including the --fast half.
				realControl = { level: OK }
				playReal(part)
				if (part === "anchor") judgeAnchor(WARN)
				return !failed
			},
		})
		console = globalThis.console
		history = result.history
		pendingOnly = result.pendingOnly
		proofAt = result.at ?? startedAt
		ran = result.ran
		accumulated = result.seconds
		if (!result.ok && !pendingOnly && !failed) failed++
		if (result.ok && !failed) console.log(`✓ proof parts complete on ${first.head}`)
	}

	// A RUN THAT ASSERTED NOTHING IS NOT A PASS, and it used to print a tick and exit 0.
	// Review #8 ran --only with a substring matching no arm: 612 s, exit 0, final line
	// "✓ every arm matching ... passed". The caveat lived in the text and never in the
	// exit code, so any caller reading the status got a green control out of a filter typo.
	const nothingRan = ONLY && ran === 0
	// ITS OWN LENGTH AND VERDICT, RECORDED (LESSONS.md §19): beside .boot-state.json in the tree it proved, read by the gate
	// row. A filtered run is not a control and leaves the last record standing. A record that does not land fails the run:
	// the row would go on printing the previous one, and a control nobody can see is the one this record exists to end.
	const secs = Math.max(accumulated, Math.round((Date.now() - T0) / 1000))
	let recorded = null
	if (!ONLY) {
		try {
			writeProveRed(SELF, { v: 1, at: proofAt, end: new Date().toISOString(), secs, verdict: pendingOnly ? "pending" : failed ? "red" : "green", failed, ran, head: provenHead, release: provenRelease,
				detector: provenDetector, dirty: provenDirty })
			recorded = true
		} catch (e) { recorded = (e && e.code) || String(e) }
	}
	console.log(`\n${pendingOnly ? "✗ all parts passed, but an earlier failure still needs an explanation"
		: failed ? `✗ ${failed} boot row(s) could NOT be reddened - that row is decoration`
		: nothingRan ? `✗ --only ${JSON.stringify(ONLY)} selected NO arm - ${skipped} skipped, NOTHING was asserted. This is not a control.`
		: skipped ? `✓ every arm matching ${JSON.stringify(ONLY)} passed - ⚠ ${skipped} SKIPPED: a filtered run is NOT a green control`
		: "✓ every gating boot row demonstrated able to go red"}`)
	console.log(`  ${secs} s (${age(secs * 1000)}) - ${recorded === true ? `recorded in ${join(SELF, PROVE_RED_FILE)}, which the gate row prints`
		: recorded === null ? "NOT recorded: a filtered run is not a control" : `✗ NOT RECORDED (${recorded}): the gate row goes on printing the previous one`}\n`)
	if (history) console.log(history)
	process.exit(pendingOnly || failed || nothingRan || (recorded !== true && recorded !== null) ? 1 : 0)
}

/**
 * THE STUB SUITE a --prove-red fixture runs in place of test/attack.mjs (LESSONS.md §19). It prints what the gate row
 * parses (bin/boot.mjs, section 6): one `  ✓ A<n>` line per arm, a summary that is not itself counted (`^[^\S\n]+✓` - it starts at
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

// Run the isolated receipt and verdict checks with node test/proof-parts.mjs.
export function proofParts() {
	// Optional checkpoints for a full boot negative control. Only the label's locked
	// launcher supplies a directory. Integrity against interruption, not forgery.
	const sum = b => createHash("sha256").update(b).digest("hex")
	const digest = x => sum(JSON.stringify(x))
	const need = (ok, why) => { if (!ok) throw new Error("proof parts: " + why) }
	const file = p => sum(readFileSync(p))
	const git = (cwd, ...args) => execFileSync("git", ["--no-optional-locks", ...args], { cwd, timeout: 5000, encoding: "utf8", stdio: ["ignore","pipe","pipe"] }).trim()

	function identity(root, binary, drivers, queue) {
		const head = git(root, "rev-parse", "--verify", "HEAD")
		need(/^[0-9a-f]{40,64}$/.test(head) && head === process.env.REL_HEAD, "HEAD changed")
		need(!git(root, "status", "--porcelain", "--untracked-files=all"), "tree changed")
		const paths = [process.execPath, binary, ...["node","git","sh","timeout","borne"].map(name =>
			execFileSync("/bin/sh", ["-c", 'command -v "$1"', "sh", name], { encoding: "utf8", stdio: ["ignore","pipe","pipe"] }).trim()),
			...["bin/boot.mjs","test/boot-red.mjs","test/attack.mjs","hook/build.mjs"].map(p => join(root,p)),
			...["release.sh","inner.sh","release-lib.sh"].map(p => join(drivers,p)),
			join(queue,"tmp-room.sh")]
		return { head, root, tools: paths.map(p => [realpathSync(p), file(p)]) }
	}

	// Current declarations use literal calls, named constants and one expanded
	// Codex list. A new form cannot silently pass: compare every observed verdict
	// to this inventory, including on the first run.
	function inventory(source, real) {
		const words = (re, s = source) => Array.from(s.matchAll(re), m => JSON.parse(m[1]))
		const literal = words(/\b(?:arm|assert)\(("(?:[^"\\]|\\.)*")\s*,/g)
		const named = words(/\bconst (?:NAME|KEEP|PRN|ONE|ORPHAN_ARM) = ("(?:[^"\\]|\\.)*")/g)
		const block = source.match(/const codexChecks = \[([\s\S]*?)\]\.map\(\(n\) => `Codex boot: \$\{n\}`\)/)
		need(block, "unknown Codex declarations")
		const codex = words(/("(?:[^"\\]|\\.)*")/g, block[1]).map(n => "Codex boot: " + n)
		const names = [...literal, ...named, ...codex, ...real]
		need(literal.length && named.length && codex.length && real.length === 2 && new Set(names).size === names.length, "ambiguous inventory")
		return names
	}

	function runParts({ dir, names, real, measure, first, play, safe, log = console.log }) {
		need(isAbsolute(dir), "an absolute receipt directory is required")
		mkdirSync(dir, { recursive: true, mode: 0o700 })
		const st = lstatSync(dir)
		need(st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077), "not a private directory")
		const key = first || measure(), id = digest(key), done = new Map(), red = [], receipts = []
		const fixed = () => need(digest(measure()) === id, "inputs changed")
		need(names.length > 2 && real.length === 2 && real.every(n => names.includes(n)) && new Set(names).size === names.length, "invalid plan")
		const plan = [
			["stub", names.filter(n => !real.includes(n))], ["control", []],
			["note", [real[0]]], ["anchor", [real[1]]],
		]
		let control = "", complete = 0, seconds = 0, oldest = Infinity
		// Receipts depend on all inputs. An unexplained failure follows the commit across launcher changes.
		const prefix = "red-" + key.head + "-"
		class RedWriteError extends Error {}
		function remember(part, name, line) {
			red.push(name)
			const data = { part, name, at: new Date().toISOString(), head: key.head, key, line }
			const path = join(dir, prefix + randomUUID() + ".json")
			// Keep even an empty file after a cut write. past() requires an explanation for it.
			try {
				writeFileSync(path, JSON.stringify({ data, check: digest(data) }) + "\n", { flag: "wx", mode: 0o600, flush: true })
			} catch (e) {
				throw new RedWriteError(`${part} / ${name} could not be kept (${e.message}): ${line}`, { cause: e })
			}
			return path
		}
		function checkRegistry(part) {
			const verdict = safe()
			const [ok, detail] = Array.isArray(verdict) ? verdict : [verdict]
			if (ok) return
			const reason = "registry changed" + (detail ? ": " + detail : "")
			const path = remember(part, "registry", reason)
			need(false, part + ": " + reason + " — explain in " + path + ".why")
		}
		function past() {
			let clear = true
			const all = []
			// A different release label must not hide this commit's reds. Only the current
			// directory owns legacy names, which do not identify the commit by name.
			const here = join(dir, "."), up = dirname(here), paths = readdirSync(here).map(f => [here, f])
			for (const entry of readdirSync(up, { withFileTypes: true })) {
				const sibling = join(up, entry.name)
				if (!entry.name.startsWith(".parts-") || !entry.isDirectory() || sibling === here) continue
				for (const f of readdirSync(sibling)) if (f.startsWith(prefix)) paths.push([sibling, f])
			}
			for (const [folder, f] of paths.sort()) {
				// The previous format named a 64-digit key digest. Read its checked head if available.
				const legacy = /^red-[0-9a-f]{64}-/.test(f)
				if ((!f.startsWith(prefix) && !legacy) || !f.endsWith(".json")) continue
				const path = join(folder, f), why = path + ".why"
				let description = "unreadable red " + path
				try {
					if (lstatSync(path).isFile()) {
						const { data, check } = JSON.parse(readFileSync(path, "utf8"))
						if (data && check === digest(data) && data.head && data.key?.head === data.head) {
							if (data.head !== key.head && !f.startsWith(prefix)) continue
							if (data.head === key.head) description = `${data.part} / ${data.name} at ${data.at}` + (folder === here ? "" : " in " + path)
						}
					}
				} catch {} // Even a torn legacy file needs an explanation.
				let firstLine = ""
				try {
					const st = lstatSync(why, { throwIfNoEntry: false })
					if (st?.isFile()) firstLine = readFileSync(why, "utf8").split(/[\r\n]/, 1)[0].trim()
				} catch {}
				if (!firstLine) clear = false
				all.push(`${description} — ${firstLine || "explain in " + why}`)
			}
			return { clear, history: `proof history: ${clear ? "clear" : "pending"} on ${key.head} — ${all.join(" | ") || "none"}`.replace(/[\r\n]+/g, " ") }
		}
		function read(path, part, expected, parent) {
			try {
				if (!lstatSync(path).isFile()) return null
				const { data, check } = JSON.parse(readFileSync(path, "utf8"))
				if (check !== digest(data) || data.v !== 2 || digest(data.key) !== id || data.part !== part ||
					!Number.isSafeInteger(data.start) || data.start <= 0 || data.start > Date.now() ||
					data.parent !== parent || !/^[a-f0-9-]{36}$/.test(data.run) || data.ok !== true ||
					!Number.isSafeInteger(data.seconds) || data.seconds < 0 || !Array.isArray(data.rows) || data.rows.length !== expected.length ||
					!data.rows.every((row, i) => Array.isArray(row) && row.length === 2 && row[0] === expected[i] && row[1] === true)) return null
				return data
			} catch { return null }
		}
		try {
			for (const [part, expected] of plan) {
				const path = join(dir, part + ".json"), parent = control
				fixed()
				let data = read(path, part, expected, parent)
				if (!data) {
					const start = Date.now(), seen = new Map()
					const record = (name, line) => remember(part, name, line)
					const report = (name, pass, line) => {
						if (!pass) record(name, line ?? "✗ " + name)
						need(expected.includes(name) && !seen.has(name), "unexpected or duplicate " + name)
						seen.set(name, !!pass)
						done.set(name, !!pass)
					}
					let passed
					try { passed = play(part, report, record) }
					catch (e) {
						if (e instanceof RedWriteError) throw e
						const path = record("exception", e?.stack || String(e))
						throw new Error(`proof parts: ${part}: ${e?.message || e} — explain in ${path}.why`, { cause: e })
					}
					if (passed !== true || red.length || seen.size !== expected.length) {
						if (!red.length) record(part, passed !== true ? "✗ " + part + " failed" : "✗ missing: " + expected.filter(n => !seen.has(n)).join(" | "))
						break
					}
					checkRegistry(part)
					fixed()
					data = { v: 2, key, part, start, parent, run: randomUUID(), ok: true, rows: expected.map(n => [n, true]), seconds: Math.ceil((Date.now()-start)/1000) }
					const tmp = path + "." + data.run
					try {
						writeFileSync(tmp, JSON.stringify({ data, check: digest(data) }) + "\n", { flag: "wx", mode: 0o600 })
						renameSync(tmp, path)
					} finally { rmSync(tmp, { force: true }) }
					need(read(path, part, expected, parent)?.run === data.run, "receipt not readable")
					log("saved " + part)
				} else {
					log("resumed " + part)
					for (const [n] of data.rows) { done.set(n, true); log("  ✓ " + n + " (receipt)") }
				}
				if (part === "control") control = data.run
				oldest = Math.min(oldest, data.start)
				seconds += data.seconds
				receipts.push(() => read(path, part, expected, parent)?.run === data.run)
				complete++
			}
			fixed()
			checkRegistry("final")
			need(receipts.every(f => f()), "final receipt check failed")
		} finally {
			const missing = names.filter(n => !done.has(n))
			log(`${done.size}/${names.length} controls, ${complete}/${plan.length} parts; missing: ${missing.join(" | ") || "none"}; red: ${red.join(" | ") || "none"}`)
		}
		const { clear, history } = past()
		const passed = complete === plan.length && done.size === names.length && !red.length
		return { ok: passed && clear, pendingOnly: passed && !clear, ran: done.size, seconds,
			at: complete ? new Date(oldest).toISOString() : null, history }
	}
	return { identity, inventory, runParts }
}
