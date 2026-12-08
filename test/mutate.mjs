#!/usr/bin/env node
/**
 * Claude Toolbox MUTATION RUNNER — does each gate redden for the property in its own title?
 *
 *   node test/mutate.mjs <mutants.json> [--jobs N]     baseline + every mutant, N suites at a time
 *   node test/mutate.mjs --baselines N [--jobs N]      N unmodified suites: the parallelism control
 *
 * <mutants.json> is `[{ "name", "file", "find", "replace" }, ...]`. `file` is relative to the repo, `find` is the
 * source bytes EXACTLY as they sit in the file - in `install.mjs` the stub is a template literal, so its `${` is
 * written `\${` there, and a mutant must say so. Nothing is escaped for you: a runner that rewrote its input would
 * be one more thing between the mutant you meant and the one that ran.
 *
 * WHY IT EXISTS (2026-09-27). Every disposition here ends with a mutation table, and every one was run by a
 * scratch script, one suite after another: nine runs, ~15 min, on one core of twelve (`attack` is 51 s wall for
 * 47 s of CPU). The owner asked for faster tests that stay reliable. Parallel is the speed; these are the reliability:
 *
 *   · THE BASELINE RUNS WITH THE MUTANTS, in the same batch, under the same load. If it is not green, no mutant's
 *     result means anything and the report says VOID - a red that the load produced would read as a red the mutant
 *     produced. `--baselines N` is the control for the parallelism itself: measured 4 wide, 4/4 green (FINDINGS.md
 *     #review13, "one control run" - repeat it before trusting a wider N).
 *   · A MUTANT THAT DOES NOT APPLY IS REFUSED, never run. `find` must match exactly once; zero is an inert probe
 *     (the suite would be green for a mutation that never happened), two is an ambiguous one.
 *   · A MUTANT THAT LEAVES THE SUITE GREEN IS THE FINDING, and is printed as SURVIVED - never as a pass.
 *
 * Each run is a copy of the TRACKED tree as it is on disk now (uncommitted edits included, untracked files not), in
 * its own temporary directory. The suite finds everything relative to its own file, so a copy is a whole world.
 *
 * 🔴 A COPY IS A GIT CHECKOUT WITH THIS REPOSITORY'S HISTORY (2026-12-08, `exchange/ram-4`; `FINDINGS.md#mutate-copies`). It
 * was the tracked files and no `.git`, so every arm that asks git for an old commit (A142 reads install.mjs at efdca9b) read
 * "git gave efdca9b's installer=false" and the baseline was never green - every batch said VOID. Now: `git clone --shared
 * --no-checkout --template=` of this repo (objects are READ through `objects/info/alternates`, nothing is written into this
 * repo: no ref, no index, no hook, no `worktrees/` entry), then `origin` removed (a suite that pushed or fetched would meet
 * THIS repo), `core.hooksPath=/dev/null`, `read-tree HEAD`, and the tracked files copied over. `git status` in a copy is this
 * checkout's `git status` (the edits are in), and a copy that cannot be made REFUSES the batch. Nothing is registered anywhere,
 * so a copy left by a killed batch is a folder in the temp dir and nothing else.
 *
 * 🔴 NO `KITTY_*` IN A SUITE'S ENVIRONMENT (`LESSONS.md` §21 (1)). A mutant removes a guard and a copy inherits what this
 * process holds: under `runner-unmarked-kill` (A153's guard "stop only a marked process" removed) an A119/A130 runner inherited
 * `KITTY_PID` = the OWNER's kitty and would have sent it SIGTERM. Every `KITTY_*` variable is dropped from what each suite is
 * spawned with, and the batch prints their NAMES. No arm needs one: the bench is a private kitty the suite starts and marks, every
 * `kitten @` names its socket with `--to`, and the window of the SESSION is found by /proc ancestry and the socket directory.
 *
 * 🔴 A SUITE NEEDS A `claude` ANCESTOR - a batch started ORPHANED (setsid, a service) cannot give it one. Seven arms read it:
 * A38 (a claim's holder is the session; with none it is "self" and reads gone), A46 A53 A57 A106 (`launch.mjs --print` run
 * from the suite refuses with no caller window: `sessionPid()` is 0), A50 (its recording-kitten legs name `sessionPid()` as a
 * window's foreground process), A59 (the close probe runs against the session's own window). Measured: ram-4's batch, started
 * orphaned, was red on exactly these and on A142, every run. So this REFUSES to start without one (`--without-session` to run
 * anyway: the baseline will then be VOID by design, and only the mutants' own reds are of any use). Not checked here: that the
 * session is a kitty window's foreground process (A59, A46's window) - that takes a `kitten @ ls`, and this opens nothing.
 *
 * REVIEW #15 §4, measured both ways, and each is now refused rather than trusted:
 *   · EVERY copy is made before the FIRST suite starts, and `find` is re-counted IN the copy. Copies used to be made
 *     as each run started, so a tracked edit mid-batch made a comment-only mutant read "✓ reddened: A79", exit 0 -
 *     an unarmed property reported armed. A checkout that changes during the batch is still reported at the end.
 *   · A suite that did not FINISH is never a survivor. An abort printed "✗ … FAILED and 3 never ran", which counted
 *     as finished, found no `✗ A<n>` line and printed "SURVIVED - the suite is green". Now: DID NOT FINISH.
 *   · `--timeout <s>` per suite (default 900): a mutant that hangs the suite no longer hangs the runner.
 *   · ⚠ A50/A51/A53 split and close kitty panes in the CALLER's tab; FINDINGS.md#split-lands-in-the-active-tab says
 *     they are deterministic only when nothing else runs them. N wide, they run N at once: green 4/4, 6/6 and 9/9
 *     so far - three samples, not a property.
 */
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync, statSync, rmSync } from "node:fs"
import { join, dirname, resolve } from "node:path"
import { spawn, execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { tmpdir, availableParallelism } from "node:os"
import { fileURLToPath, pathToFileURL } from "node:url"

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i === -1 ? d : args[i + 1] }
const jobs = Math.max(1, Number(opt("--jobs", 2)) || 2)
const timeoutS = Math.max(60, Number(opt("--timeout", 900)) || 900)
const baselines = Number(opt("--baselines", 0)) || 0
const withoutSession = args.includes("--without-session")
const specPath = args.find((a, i) => !a.startsWith("--") && !["--jobs", "--baselines", "--timeout"].includes(args[i - 1]))

if (!specPath && !baselines) {
	console.error("✗ usage: node test/mutate.mjs <mutants.json> [--jobs N] [--timeout S] [--without-session]   |   node test/mutate.mjs --baselines N [--jobs N]")
	process.exit(2)
}
if (jobs > availableParallelism()) console.error(`⚠ --jobs ${jobs} is more than this machine's ${availableParallelism()} cores`)

let mutants = []
if (specPath) {
	try { mutants = JSON.parse(readFileSync(specPath, "utf8")) } catch (e) { console.error(`✗ ${specPath}: ${e.message}`); process.exit(2) }
	if (!Array.isArray(mutants) || !mutants.every((m) => m && m.name && m.file && typeof m.find === "string" && typeof m.replace === "string")) {
		console.error(`✗ ${specPath} must be an array of { name, file, find, replace }`); process.exit(2)
	}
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

// A suite needs a `claude` ancestor (header). Asked of the ONE implementation of "which process is the session", the function the arms
// themselves call, so this cannot disagree with what they will see. Before any copy: a refusal costs nothing, a VOID batch costs an hour.
let sessionAbove = null
try { sessionAbove = (await import(pathToFileURL(join(REPO, "bin", "session-registry.mjs")).href)).sessionPid() } catch (e) { console.error(`⚠ could not ask who the session is (${e.message}): not checked`) }
if (sessionAbove === 0 && !withoutSession) {
	console.error("✗ refused - no `claude` process above this one, so this batch would be VOID before it began (header: 'A SUITE NEEDS A claude ANCESTOR').\n" +
		"  A38 A46 A50 A53 A57 A59 A106 read it and are red in every run, baseline included. Start this batch from the session's own shell\n" +
		"  (a background task of the session keeps the ancestry; setsid / an orphaned service drops it), or pass --without-session to run it anyway.")
	process.exit(2)
}
if (sessionAbove === 0) console.error("⚠ --without-session: no `claude` ancestor, so A38 A46 A50 A53 A57 A59 A106 will be red in the baseline and every mutant: the batch ends VOID by design.")

// git is told WHERE it is by the repo it runs in, never by a variable this process was started with (a hook's GIT_DIR would
// point every call below at the wrong repository)
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|NAMESPACE|PREFIX|CEILING_DIRECTORIES)$/.test(k)))
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: gitEnv, stdio: ["ignore", "pipe", "pipe"], timeout: 120_000, maxBuffer: 256 << 20 }).toString()
const tracked = git(REPO, "ls-files", "-z").split("\0").filter(Boolean)
const work = mkdtempSync(join(tmpdir(), "comm-mutate-"))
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
// no KITTY_* in what a suite is spawned with (header: LESSONS.md §21 (1)); the names are printed, never the values
const strippedKitty = Object.keys(process.env).filter((k) => k.startsWith("KITTY_"))
const suiteEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("KITTY_")))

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
const results = []
const runOne = (r) => new Promise((done) => {
	const dir = dirOf(r)
	const start = Date.now()
	let out = "", timedOut = false
	const child = spawn(process.execPath, ["test/attack.mjs"], { cwd: dir, env: suiteEnv, stdio: ["ignore", "pipe", "pipe"] })
	const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL") }, timeoutS * 1000)
	child.stdout.on("data", (d) => { out += d })
	child.stderr.on("data", (d) => { out += d })
	child.on("close", (code) => {
		clearTimeout(timer)
		const lines = out.split("\n")
		const reds = lines.filter((l) => /^\s*✗ A\d+/.test(l)).map((l) => l.trim())
		// Any other red a suite can print (a drain check, a registry guard) - not its closing summary lines.
		const otherReds = lines.filter((l) => /^\s*✗ (?!A\d+)/.test(l) && !/adversarial check\(s\) FAILED|NEVER REPORTED|SUITE ABORTED/.test(l)).map((l) => l.trim())
		const passed = /all adversarial checks passed/.test(out)
		const ran = !timedOut && (passed || (/adversarial check\(s\) FAILED/.test(out) && !/SUITE ABORTED|never ran|NEVER REPORTED/.test(out)))
		writeFileSync(join(work, `${r.name.replace(/[^\w.-]/g, "_")}.txt`), out)
		results.push({ ...r, code, reds, otherReds, passed, ran, timedOut, secs: Math.round((Date.now() - start) / 1000) })
		rmSync(dir, { recursive: true, force: true })
		done()
	})
})
const queue = [...runs]
await Promise.all(Array.from({ length: Math.min(jobs, runs.length) }, async () => { while (queue.length) await runOne(queue.shift()) }))

const order = new Map(runs.map((r, i) => [r.name, i]))
results.sort((a, b) => order.get(a.name) - order.get(b.name))
const base = results.filter((r) => r.baseline)
const baseGreen = base.length > 0 && base.every((r) => r.ran && r.passed && r.code === 0 && r.reds.length === 0 && r.otherReds.length === 0)
console.log(`\n${runs.length} suite run(s), ${jobs} at a time, ${Math.round((Date.now() - t0) / 1000)} s wall - full output of each in ${work}`)
console.log(`  each copy: git history of ${repoHead.slice(0, 7)} + this checkout's edits; ${strippedKitty.length ? `${strippedKitty.join(" ")} removed from every suite's environment` : "no KITTY_* variable was set"}\n`)
for (const r of results) {
	const tag = r.baseline ? (r.ran && r.passed && r.code === 0 && !r.reds.length && !r.otherReds.length ? "✓ green" : `✗ NOT GREEN (exit ${r.code})`)
		: !r.ran ? `✗ DID NOT FINISH (exit ${r.code}${r.timedOut ? `, killed after ${timeoutS} s` : ""}) - aborted or hung: not a verdict either way`
		: r.reds.length || r.otherReds.length ? `✓ reddened: ${[...r.reds.map((l) => l.match(/A\d+/)[0]), ...r.otherReds.map((l) => `"${l.slice(2, 40)}"`)].join(", ")}`
		: r.passed && r.code === 0 ? "🔴 SURVIVED - the suite is green with this mutant in it"
		: `✗ UNCLASSIFIED (exit ${r.code}) - finished, nothing red, not green: read its output`
	console.log(`  ${r.name.padEnd(28)} ${String(r.secs).padStart(4)} s  ${tag}`)
}
if (!baseGreen) {
	const baseReds = [...new Set(base.flatMap((r) => [...r.reds.map((l) => l.match(/A\d+/)[0]), ...r.otherReds.map((l) => `"${l.slice(2, 40)}"`)]))]
	console.log(`\n✗ VOID: the baseline is not green, so no mutant's result above means anything.${baseReds.length ? ` It is red on: ${baseReds.join(", ")}.` : ""}` +
		`${base.some((r) => !r.ran) ? " A baseline did not finish." : ""} Read WHY before re-running: an arm red in EVERY run, mutants too, is the copy's world, not the load (a git history, a session above); fewer --jobs answers only a load.`)
	process.exit(1)
}
if (treeHash() !== before) console.log(`\n⚠ the checkout CHANGED during this batch: every result above describes the tree as it was at the start (all copies were made then).`)
const survived = results.filter((r) => !r.baseline && r.ran && r.passed && r.code === 0 && !r.reds.length && !r.otherReds.length)
console.log(!mutants.length ? `\n✓ ${base.length}/${base.length} unmodified suites green, ${jobs} at a time - the parallelism control, nothing more`
	: survived.length ? `\n🔴 ${survived.length} mutant(s) survived - each is an unarmed property.`
	: results.some((r) => !r.baseline && !(r.reds.length || r.otherReds.length)) ? `\n✗ some mutant(s) have NO verdict (did not finish, or unclassified) - nothing is proved for them.`
	: `\n✓ baseline green; every mutant reddened something. Read WHICH arm and WHICH row before calling it armed.`)
process.exit(survived.length || results.some((r) => !r.baseline && (!r.ran || (!r.reds.length && !r.otherReds.length && !(r.passed && r.code === 0)))) ? 1 : 0)
