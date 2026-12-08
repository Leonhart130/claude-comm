#!/usr/bin/env node
/**
 * Claude Toolbox MUTATION RUNNER — does each gate redden for the property in its own title?
 *
 *   node test/mutate.mjs <mutants.json> [--jobs N]     baseline + every mutant, N suites at a time
 *   node test/mutate.mjs --baselines N [--jobs N]      N unmodified suites: the parallelism control
 *
 * <mutants.json> is `[{ "name", "file", "find", "replace", "arm", "leg"? }, ...]`. `file` is relative to the repo, `find` is the
 * source bytes EXACTLY as they sit in the file - in `install.mjs` the stub is a template literal, so its `${` is
 * written `\${` there, and a mutant must say so. Nothing is escaped for you: a runner that rewrote its input would
 * be one more thing between the mutant you meant and the one that ran. `arm` ("A132", or a list) is the arm the mutant is
 * MEANT to redden and is required: a spec without it is refused. `leg` is an optional substring that arm's red lines must carry.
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
 *   · THE VERDICT IS PER ARM, against the batch's baselines (fix round 1, 2026-12-08, `REVIEW-mutate-git.md` S1). REDDENED: the
 *     mutant's own arm is green in EVERY baseline and red in the mutant. SURVIVED: green in every baseline, green in the mutant.
 *     UNJUDGEABLE (never a pass, never a red): the arm is red in a baseline, or absent from its output - nothing a mutant does to it
 *     means anything. DID NOT FINISH: no verdict. VOID only when a baseline did not finish or two baselines disagree on an arm (that
 *     is a load signal). Other arms that were green in the baseline and went red are printed as COLLATERAL, never as the verdict.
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
 * gate lets through. `KITTY_PID=0` and `KITTY_WINDOW_ID=0` (the runner's `k>1` is false, kitten's ids start at 1),
 * `KITTY_LISTEN_ON=unix:/nonexistent/comm-mutate-no-kitty` (`reopen.mjs liveSock` asks kitten on it and gets a failure, launch.mjs
 * `ambient` matches no window, a socket that does not exist answers nothing). Every other `KITTY_*` (`KITTY_PUBLIC_KEY`,
 * `KITTY_INSTALLATION_DIR`) is dropped. The repo-location `GIT_*` variables are dropped too (a `GIT_DIR` would aim A107's commits at
 * another repository); `CLAUDE_COMM_*` are kept - none points at a window or a pid, and the arms set or delete the ones they read.
 * 🔴 A CONTROL RUNS BEFORE EVERY BATCH: a child is spawned with the exact environment a suite gets and the batch REFUSES unless that
 * child sees only the inert values; its positive control plants a real pid and a real socket and the same detector must flag them.
 *
 * 🔴 MUTANTS ALWAYS RUN ORPHANED (fix round 1, review S1; it replaces a first build that demanded the opposite). A batch holding ANY
 * mutant is REFUSED, with no override, when a `claude` or a `kitty` process is among its ancestors (the /proc walk itself, each
 * process's comm and argv0, not `sessionPid()`: a batch started from the owner's plain terminal has no `claude` and still has his
 * window's shell above it). Why: the arms resolve a window by ancestry (`wake.resolveWindow`: the foreground process, else ANY
 * window whose shell is an ancestor - `FINDINGS.md#private-bench` S2), `plain-spawn` puts the bench kitty in the suite's own chain,
 * and a bench `ls` that fails in 5 s then finds the LEADER'S window, which three callers type into or split. Orphaned, no window is
 * above the suite. The refusal prints the line to type (`setsid -f` around `borne`, with the caps and a `BORNE_DUREE` that holds the
 * batch). `--baselines N` with no mutant may run under a session and says which world it ran in. COST, named: seven arms read the
 * session (A38 A46 A50 A53 A57 A59 A106 - `FINDINGS.md#mutate-copies`) and are red in an orphaned baseline, so a mutant aimed at
 * one of them is UNJUDGEABLE until their session legs move into the bench under its planted `claude` (A58's way): the follow-up.
 * `--check` runs the refusal, the spec and the environment control, prints the estimate, and exits before any copy or suite.
 *
 * WALL TIME: a suite is ~25 min at `BORNE_MAX=2G` (`--jobs 1`), so a batch of 10 runs is ~4 h and the launcher sets `BORNE_DUREE`
 * above it (borne's default 3 h stops the scope and prints nothing); the start prints the estimate for THIS batch.
 *
 * REVIEW #15 §4, measured both ways, and each is now refused rather than trusted:
 *   · EVERY copy is made before the FIRST suite starts, and `find` is re-counted IN the copy. Copies used to be made
 *     as each run started, so a tracked edit mid-batch made a comment-only mutant read "✓ reddened: A79", exit 0 -
 *     an unarmed property reported armed. A checkout that changes during the batch is still reported at the end.
 *   · A suite that did not FINISH is never a survivor. An abort printed "✗ … FAILED and 3 never ran", which counted
 *     as finished, found no `✗ A<n>` line and printed "SURVIVED - the suite is green". Now: DID NOT FINISH.
 *   · `--timeout <s>` per suite (default 900): a mutant that hangs the suite no longer hangs the runner.
 *   · Since `d348ca6` every suite splits and closes panes inside its OWN private bench kitty, never in the caller's tab, so N
 *     suites at once do not meet in one tab (the old `#split-lands-in-the-active-tab` caution is about the pre-bench suite).
 */
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync, statSync, rmSync } from "node:fs"
import { join, dirname, resolve, basename } from "node:path"
import { spawn, spawnSync, execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { tmpdir, availableParallelism } from "node:os"
import { fileURLToPath } from "node:url"

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i === -1 ? d : args[i + 1] }
const jobs = Math.max(1, Number(opt("--jobs", 2)) || 2)
const timeoutS = Math.max(60, Number(opt("--timeout", 900)) || 900)
const baselines = Number(opt("--baselines", 0)) || 0
const checkOnly = args.includes("--check")
const suitePath = opt("--suite", "test/attack.mjs") // only the tool's own probes pass another: a canned suite that prints what a run would
const specPath = args.find((a, i) => !a.startsWith("--") && !["--jobs", "--baselines", "--timeout", "--suite"].includes(args[i - 1]))

if (!specPath && !baselines) {
	console.error("✗ usage: node test/mutate.mjs <mutants.json> [--jobs N] [--timeout S] [--check]   |   node test/mutate.mjs --baselines N [--jobs N]")
	process.exit(2)
}
if (jobs > availableParallelism()) console.error(`⚠ --jobs ${jobs} is more than this machine's ${availableParallelism()} cores`)

let mutants = []
if (specPath) {
	try { mutants = JSON.parse(readFileSync(specPath, "utf8")) } catch (e) { console.error(`✗ ${specPath}: ${e.message}`); process.exit(2) }
	if (!Array.isArray(mutants) || !mutants.every((m) => m && m.name && m.file && typeof m.find === "string" && typeof m.replace === "string")) {
		console.error(`✗ ${specPath} must be an array of { name, file, find, replace, arm }`); process.exit(2)
	}
	// A mutant that does not say which arm it is meant to redden has no verdict: "something went red" is what a load produces too.
	const armIds = (m) => (Array.isArray(m.arm) ? m.arm : [m.arm])
	const noArm = mutants.filter((m) => !armIds(m).length || !armIds(m).every((a) => typeof a === "string" && /^A\d+[A-Za-z]*$/.test(a)) || (m.leg !== undefined && typeof m.leg !== "string"))
	if (noArm.length) { console.error(`✗ refused - these mutants name no arm ("arm": "A132", or a list; "leg" optional, a string): ${noArm.map((m) => m.name).join(", ")}`); process.exit(2) }
	for (const m of mutants) m.armList = armIds(m)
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

// ── who is above this process (the /proc walk itself; header: MUTANTS ALWAYS RUN ORPHANED) ──────────────────────────────────────
const procInfo = (pid) => {
	try {
		const st = readFileSync(`/proc/${pid}/stat`, "utf8")
		let argv0 = ""
		try { argv0 = basename(readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0")[0] || "") } catch {}
		return { comm: st.slice(st.indexOf("(") + 1, st.lastIndexOf(")")), argv0, ppid: Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[1]) || 0 }
	} catch { return null }
}
const WINDOW_OWNERS = ["claude", "kitty"]
const windowOwnersAbove = (from = process.pid, info = procInfo) => {
	const hits = []
	let pid = from
	for (let i = 0; i < 64 && pid > 1; i++) {
		const p = info(pid)
		if (!p) break
		const name = [p.comm, p.argv0].find((n) => WINDOW_OWNERS.includes(n))
		if (name) hits.push({ pid, name })
		pid = p.ppid
	}
	return hits
}
const runCount = Math.max(baselines, specPath ? 1 : 0) + mutants.length
const estMin = Math.ceil(runCount / jobs) * 25
const estimate = `${runCount} suite run(s), ${jobs} at a time: about ${estMin} min (~25 min a suite at BORNE_MAX=2G, the review's figure - not measured here); BORNE_DUREE=${Math.ceil(estMin * 78)} holds it`
const owners = windowOwnersAbove()
const world = owners.length ? `UNDER a session (${owners.map((o) => `${o.name} ${o.pid}`).join(", ")})` : "orphaned (no claude and no kitty above)"
if (mutants.length && owners.length) {
	console.error(`✗ refused - a batch with mutants runs ORPHANED, and ${owners.map((o) => `${o.name} ${o.pid}`).join(" and ")} stand above this process (header: 'MUTANTS ALWAYS RUN ORPHANED').\n` +
		"  A suite resolves a window by ancestry; with a window above it, a mutant of a guard that keeps it off that window can act on it.\n" +
		"  There is no override. Type, from anywhere:\n" +
		`    cd ${REPO} && setsid -f env BORNE_MAX=2G BORNE_MO=4500 BORNE_DUREE=${Math.ceil(estMin * 78)} borne node test/mutate.mjs ${specPath} --jobs ${jobs} < /dev/null > /tmp/comm-mutate-run.log 2>&1\n` +
		`  (${estimate}.) Add --check first to see this verdict at no cost.`)
	process.exit(2)
}

// git is told WHERE it is by the repo it runs in, never by a variable this process was started with (a hook's GIT_DIR would
// point every call below, and every git call a suite makes, at the wrong repository)
const GIT_WHERE = /^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|NAMESPACE|PREFIX|CEILING_DIRECTORIES)$/
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !GIT_WHERE.test(k)))
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: gitEnv, stdio: ["ignore", "pipe", "pipe"], timeout: 120_000, maxBuffer: 256 << 20 }).toString()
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
// What a suite is spawned with (header: NO REAL KITTY_*). The three names `benchRun` rewrites stay, inert; the rest of KITTY_* and the
// repo-location GIT_* go.
const KITTY_INERT = { KITTY_LISTEN_ON: "unix:/nonexistent/comm-mutate-no-kitty", KITTY_PID: "0", KITTY_WINDOW_ID: "0" }
const strippedKitty = Object.keys(process.env).filter((k) => k.startsWith("KITTY_"))
const suiteEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("KITTY_") && !GIT_WHERE.test(k))), ...KITTY_INERT }
// THE STANDING CONTROL: a child with the exact environment a suite gets reports what it sees; clean = only the three inert KITTY_* and no
// repo-location GIT_*. Its positive control plants a real pid, a real-looking socket and a GIT_DIR: the same detector must flag every one,
// or the detector is blind and the batch is refused for that instead.
const seenBy = (env) => {
	const r = spawnSync(process.execPath, ["-e", "process.stdout.write(JSON.stringify(Object.entries(process.env).filter(([k]) => /^(KITTY_|GIT_)/.test(k))))"], { env, encoding: "utf8", timeout: 10_000 })
	try { return Object.fromEntries(JSON.parse(r.stdout)) } catch { return null }
}
const leaks = (seen) => seen === null ? ["the child could not report"] : [
	...Object.keys(seen).filter((k) => k.startsWith("KITTY_") && !(k in KITTY_INERT)).map((k) => `${k} is set`),
	...Object.entries(KITTY_INERT).filter(([k, v]) => seen[k] !== v).map(([k]) => `${k} is not the inert value`),
	...Object.keys(seen).filter((k) => GIT_WHERE.test(k)).map((k) => `${k} is set`),
]
const envControl = () => {
	const real = leaks(seenBy(suiteEnv))
	const planted = leaks(seenBy({ ...suiteEnv, KITTY_PID: String(process.pid), KITTY_LISTEN_ON: `unix:/tmp/kitty-${process.pid}`, KITTY_WINDOW_ID: "1", KITTY_PUBLIC_KEY: "x", GIT_DIR: "/nonexistent" }))
	const wanted = ["KITTY_PID", "KITTY_LISTEN_ON", "KITTY_WINDOW_ID", "KITTY_PUBLIC_KEY", "GIT_DIR"]
	const missed = wanted.filter((k) => !planted.some((l) => l.startsWith(k)))
	return real.length ? `a suite's environment leaks: ${real.join("; ")}` : missed.length ? `the leak detector is BLIND to: ${missed.join(", ")}` : ""
}
const envFault = envControl()
if (envFault) { console.error(`✗ refused - ${envFault}`); process.exit(2) }
if (checkOnly) {
	console.log(`✓ --check: ${mutants.length} mutant(s) applicable, each naming its arm; world: ${world}; the suites' environment is clean (KITTY_* inert, GIT_* location unset; the positive control flagged all 5 planted); ${estimate}.\n  No copy was made and no suite ran.`)
	process.exit(0)
}
const work = mkdtempSync(join(tmpdir(), "comm-mutate-"))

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
// everything up to the next ✓/✗ at the margin. The id is the token after the mark ("A113a" is not "A113").
const parseSuite = (out) => {
	const arms = new Map()
	let cur = null
	for (const l of out.split("\n")) {
		const h = l.match(/^ {0,3}([✓✗]) (A\d+[A-Za-z]*)(?=\s|$)/)
		if (h) { cur = { red: h[1] === "✗", text: l }; const a = arms.get(h[2]) || []; a.push(cur); arms.set(h[2], a); continue }
		if (/^ {0,3}[✓✗] /.test(l)) { cur = null; continue }
		if (cur) cur.text += "\n" + l
	}
	return arms
}
const redArms = (arms) => [...arms].filter(([, bs]) => bs.some((b) => b.red)).map(([id]) => id)
// one suite run -> { finished, arms }: finished = it printed its own verdict and did not abort
const readSuite = (out, timedOut) => {
	const passed = /all adversarial checks passed/.test(out)
	const ran = !timedOut && (passed || (/adversarial check\(s\) FAILED/.test(out) && !/SUITE ABORTED|never ran|NEVER REPORTED/.test(out)))
	return { passed, ran, arms: parseSuite(out) }
}
// the batch's baselines -> { void: reason | null, red: Set of arms red, seen: Set of every arm reported }
const judgeBaselines = (bases) => {
	if (!bases.length) return { void: "no baseline ran", red: new Set(), seen: new Set() }
	const dnf = bases.filter((b) => !b.ran)
	if (dnf.length) return { void: `${dnf.map((b) => b.name).join(", ")} did not finish`, red: new Set(), seen: new Set() }
	const sets = bases.map((b) => new Set(redArms(b.arms)))
	const all = new Set(sets.flatMap((x) => [...x]))
	const differ = [...all].filter((a) => !sets.every((x) => x.has(a)))
	if (differ.length) return { void: `the baselines disagree on ${differ.join(", ")} (red in some, green in others: that is a load, not a world)`, red: all, seen: new Set() }
	return { void: null, red: all, seen: new Set(bases.flatMap((b) => [...b.arms.keys()])) }
}
// one mutant run against the baselines -> { verdict, why, arms: [{ arm, v }], collateral: [arm] }
const judgeMutant = (m, run, bj) => {
	if (!run.ran) return { verdict: "DNF", why: "aborted or hung: no verdict either way", arms: [], collateral: [] }
	const per = m.armList.map((arm) => {
		if (bj.red.has(arm)) return { arm, v: "UNJUDGEABLE", why: `${arm} is red in the baseline` }
		if (!bj.seen.has(arm)) return { arm, v: "UNJUDGEABLE", why: `${arm} is not in the baseline's output` }
		const bs = run.arms.get(arm)
		if (!bs) return { arm, v: "NOVERDICT", why: `${arm} is not in this mutant's output (the suite never reported it)` }
		const reds = bs.filter((b) => b.red)
		if (!reds.length) return { arm, v: "SURVIVED", why: `${arm} is green with this mutant in it` }
		if (m.leg && !reds.some((b) => b.text.includes(m.leg))) return { arm, v: "WRONGLEG", why: `${arm} reddened but no red line carries "${m.leg}"` }
		return { arm, v: "REDDENED", why: `${arm} reddened${m.leg ? ` on "${m.leg}"` : ""}` }
	})
	const verdict = per.some((p) => p.v === "REDDENED") ? "REDDENED"
		: per.every((p) => p.v === "SURVIVED") ? "SURVIVED"
		: per.some((p) => p.v === "UNJUDGEABLE") ? "UNJUDGEABLE"
		: per.some((p) => p.v === "WRONGLEG") ? "WRONGLEG" : "NOVERDICT"
	const own = new Set(m.armList)
	const collateral = redArms(run.arms).filter((a) => !own.has(a) && !bj.red.has(a))
	return { verdict, why: per.map((p) => p.why).join("; "), arms: per, collateral }
}
// ── end of the verdicts ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const results = []
const runOne = (r) => new Promise((done) => {
	const dir = dirOf(r)
	const start = Date.now()
	let out = "", timedOut = false
	const child = spawn(process.execPath, [suitePath], { cwd: dir, env: suiteEnv, stdio: ["ignore", "pipe", "pipe"] })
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
const queue = [...runs]
await Promise.all(Array.from({ length: Math.min(jobs, runs.length) }, async () => { while (queue.length) await runOne(queue.shift()) }))

const order = new Map(runs.map((r, i) => [r.name, i]))
results.sort((a, b) => order.get(a.name) - order.get(b.name))
const base = results.filter((r) => r.baseline)
const bj = judgeBaselines(base)
console.log(`\n${runs.length} suite run(s), ${jobs} at a time, ${Math.round((Date.now() - t0) / 1000)} s wall - full output of each in ${work}`)
console.log(`  world: ${world}; each copy: git history of ${repoHead.slice(0, 7)} + this checkout's edits; ${strippedKitty.length ? `${strippedKitty.join(" ")} set to inert values / dropped` : "no KITTY_* variable was set"} in every suite's environment\n`)
const verdicts = new Map(results.filter((r) => !r.baseline).map((r) => [r.name, judgeMutant(r, r, bj)]))
for (const r of results) {
	let tag
	if (r.baseline) {
		const red = redArms(r.arms)
		tag = !r.ran ? `✗ DID NOT FINISH (exit ${r.code}${r.timedOut ? `, killed after ${timeoutS} s` : ""})` : red.length ? `red on ${red.join(" ")}` : r.passed && r.code === 0 ? "✓ green" : `✗ NOT GREEN (exit ${r.code}), no arm red: read its output`
	} else {
		const j = verdicts.get(r.name)
		tag = j.verdict === "REDDENED" ? `✓ REDDENED - ${j.why}`
			: j.verdict === "SURVIVED" ? `🔴 SURVIVED - ${j.why}: an unarmed property`
			: j.verdict === "UNJUDGEABLE" ? `? UNJUDGEABLE - ${j.why}; nothing is proved`
			: j.verdict === "DNF" ? `✗ DID NOT FINISH (exit ${r.code}${r.timedOut ? `, killed after ${timeoutS} s` : ""}) - ${j.why}`
			: `✗ ${j.verdict} - ${j.why}`
		if (j.collateral.length) tag += `\n${" ".repeat(36)}also red, green in the baseline (collateral, not the verdict): ${j.collateral.join(" ")}`
	}
	console.log(`  ${r.name.padEnd(28)} ${String(r.secs).padStart(4)} s  ${tag}`)
}
if (treeHash() !== before) console.log(`\n⚠ the checkout CHANGED during this batch: every result above describes the tree as it was at the start (all copies were made then).`)
if (!mutants.length) {
	const green = base.length > 0 && base.every((r) => r.ran && r.passed && r.code === 0 && !redArms(r.arms).length)
	console.log(`\n${green ? `✓ ${base.length}/${base.length} unmodified suites green` : `✗ ${base.length} unmodified suite(s), not all green (red: ${[...bj.red].join(" ") || "none named"}${bj.void ? `; ${bj.void}` : ""})`}, ${jobs} at a time, ${world} - the parallelism control, nothing more`)
	process.exit(green ? 0 : 1)
}
if (bj.void) {
	console.log(`\n✗ VOID: ${bj.void}, so no mutant's result above means anything. Fewer --jobs answers a load.`)
	process.exit(1)
}
if (bj.red.size) console.log(`\nbaseline red on: ${[...bj.red].join(" ")} - a mutant aimed at one of them is UNJUDGEABLE; the rest are judged against baselines that are green on their own arm.`)
const counts = {}
for (const j of verdicts.values()) counts[j.verdict] = (counts[j.verdict] || 0) + 1
const allRed = [...verdicts.values()].every((j) => j.verdict === "REDDENED")
console.log(`\n${allRed ? `✓ every mutant reddened its own arm (${verdicts.size}). Read WHICH leg before calling it armed.` : `✗ not every mutant reddened its own arm: ${Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(", ")} - only REDDENED is a pass; SURVIVED is the finding.`}`)
process.exit(allRed ? 0 : 1)
