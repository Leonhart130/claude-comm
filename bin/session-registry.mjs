#!/usr/bin/env node
/**
 * Claude Toolbox SESSION REGISTRY - which transcript is a pid writing NOW.
 *
 *   node bin/session-registry.mjs          list what this machine has recorded
 *
 * Written because the obvious answer was wrong, silently, with exit 0.
 * `bin/context.mjs` resolved pid -> transcript through the descriptor a session holds
 * on `/tmp/claude-<uid>/<slug>/<uuid>/`, and that uuid names the session the PROCESS
 * WAS LAUNCHED AS - permanently. A `/clear` mints a new session and a new transcript,
 * the process keeps the old scratch directory open, and the sensor then reports a DEAD
 * session's final context as if it were the live one (`FINDINGS.md#clear-blind`).
 *
 * A self-rebooting leader IS a cleared session by construction, and its pre-clear
 * context is large by definition - so the trigger would have re-fired at once and the
 * agent would have rebooted forever, looking from outside exactly like the feature
 * working.
 *
 * MEASURED, not assumed: the SessionStart hook is handed the LIVE session's
 * `transcript_path`. This repo's own start log carried the proof - at 10:41:04 on
 * 2026-09-04 a `clear` start was recorded as session `57ede2e1` while that same
 * process's scratch directory still named `803208db`. The hook sees the live session.
 * Nothing else on this machine does, which is why this file exists at all.
 *
 * Four properties, each of them a way this could have been built wrong:
 *
 * 1. KEYED BY (pid, start time, boot id) - NEVER BY pid ALONE. Pids are recycled, and a
 *    recycled pid answering confidently would be the identical failure this file exists
 *    to remove. Start time alone is not enough either: it is measured in ticks since
 *    BOOT, so across a reboot a pid could carry the same pair honestly. Any mismatch is
 *    a MISS.
 *
 * 2. IT LIVES WHERE PIDS LIVE, not where projects do. A pid is a machine-global name; a
 *    per-project registry would look the same pid up in whichever project the reader
 *    happened to be standing in. `$XDG_RUNTIME_DIR` is user-private, is tmpfs, and is
 *    emptied at logout - the exact lifetime of the pids it keys.
 *
 * 3. ONE FILE PER PID, not one shared JSON. `FINDINGS.md#clear-blind` decided
 *    `sessions.json`; the REASON it gave was about location, and that is kept exactly.
 *    The layout differs because a shared file is read-modify-write, and "two interleaved
 *    writers lose one update" is already an open, unmeasured risk on this repo's own
 *    `.boot-state.json` (STATUS.md, what was NOT verified). Here a lost update means a
 *    session that cannot be resolved at all, and the whole value of this thing is that
 *    unresolvable stays rare. A per-pid file has no merge to lose.
 *
 * 4. A MISS REFUSES. The reader never falls back to the scratch-directory resolution
 *    this replaces. That answer is plausible, in range, and wrong - strictly worse than
 *    no answer, because a loop cannot tell it from a good one. Refusal it can.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, renameSync, statSync, readlinkSync, realpathSync } from "node:fs"
import { join, basename } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * The boot id changes on every boot, and a pid's start time is ticks since THAT boot.
 * Without it, `/tmp` surviving a reboot (which is not guaranteed either way) could let a
 * stale entry match a fresh process on both pid and start time. Three lines to close a
 * class of wrong answer.
 */
const BOOT_ID = (() => {
	try { return readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim() || null } catch { return null }
})()

/**
 * Exported so `bin/claim.mjs` can key a holder on (pid, start time, boot id) without a
 * second copy of this constant. It is the same value for the same reason: "ticks since
 * boot" is only comparable within one boot, and a claim that survived a reboot must not be
 * matched against a fresh process that happens to share both other fields.
 */
export function bootId() { return BOOT_ID }

/**
 * Is the process named by (pid, start, boot) still the process that wrote them?
 *
 * Three ways to be gone, and none of them may read as alive:
 *   · the pid is not running at all;
 *   · the pid is running but started at a different time — RECYCLED, a different program;
 *   · the machine rebooted, so "ticks since boot" is not comparable at all.
 *
 * A record that does not carry `start`/`boot` cannot be judged on them, and is `unknown`
 * rather than either answer.
 *
 * MOVED HERE from `bin/claim.mjs`'s `holderState`, 2026-09-18, byte-for-byte in its logic: other tools need the same
 * judgment, and claim.mjs cannot be imported (it parses `--root` at load and may exit the importer). Two copies of
 * "is this process still that process" is the shape this project has paid for three times.
 */
export function processState({ pid, start, boot } = {}) {
	const p = Number(pid)
	if (!Number.isFinite(p) || p <= 0) return "unknown"
	if (start === undefined || boot === undefined) return "unknown"
	if (boot !== BOOT_ID) return "gone"
	const st = startTimeOf(p)
	if (st === null) return "gone"
	return st === start ? "alive" : "gone"
}

/**
 * `CLAUDE_COMM_RUNTIME` is a TEST SEAM and nothing else: the negative controls must build
 * their own registry rather than write into the machine's, exactly as `CLAUDE_COMM_PROJECTS`
 * does for transcripts. The `/tmp` fallback keeps the tool usable where `XDG_RUNTIME_DIR`
 * is unset (a bare `su`, a cron shell); property 1 is what makes that safe rather than
 * merely convenient.
 */
export function registryDir() {
	const base = process.env.CLAUDE_COMM_RUNTIME || process.env.XDG_RUNTIME_DIR
	if (base) return join(base, "claude-comm", "sessions")
	const uid = typeof process.getuid === "function" ? process.getuid() : "nouid"
	return `/tmp/claude-comm-${uid}/sessions`
}

/**
 * Field 22 of /proc/<pid>/stat. The comm field is parenthesised and may contain spaces
 * and parens itself, so the split starts after the LAST ')' - the same idiom boot.mjs
 * uses for ppid. After that slice, index 0 is field 3, so starttime is index 19.
 */
export function startTimeOf(pid) {
	try {
		const s = readFileSync(`/proc/${pid}/stat`, "utf8")
		const f = s.slice(s.lastIndexOf(")") + 2).split(" ")
		if (f.length <= 19) return null
		const t = Number(f[19])
		return Number.isFinite(t) && t >= 0 ? t : null
	} catch { return null }
}

// WHICH PROGRAM AN AGENT RUNS, .comm/config.json "program" (the shape of "relay": "*" for all, an agent's own over it). Here and not
// in config.mjs: every tool that asks has this file beside it, usage.mjs among them, which the hook stub loads; the bus has no room (A22).
export const PROGRAMS = ["claude", "codex"]
/** "claude" (no key, or nothing said of `agent`), "codex", or null: a value nobody can read (config.mjs says which). */
export function programFor(cfg, agent) {
	const p = cfg ? cfg.program : undefined
	if (p === undefined) return "claude"
	if (!p || typeof p !== "object" || Array.isArray(p)) return null
	const own = (k) => Object.prototype.hasOwnProperty.call(p, k)
	const v = own(agent) ? p[agent] : own("*") ? p["*"] : "claude"
	return PROGRAMS.includes(v) ? v : null
}

/**
 * The nearest ancestor that IS the session, by argv[0]. Walk up, do not match the whole
 * chain: on this box the session's argv is exactly `claude`, its parent is the shell and
 * its grandparent kitty, so a chain match would also match kitty and init.
 *
 * ONE implementation, deliberately. It was written twice already - boot's row 1 and
 * context's own-session path - and the field hook stub was about to make three. An
 * identity rule with three copies is an identity rule that will disagree with itself,
 * and this project has already paid for that once: `whoami` in the bus exists because
 * two ways of naming an agent produced two different answers and the log recorded the
 * wrong one. The registry is this rule's natural home, because a registry keyed on a pid
 * is the thing that has to agree with everyone about which pid that is.
 */
export function sessionPid(from = process.pid, read = PROC_READ) { return ancestorWith(from, isClaudeArgv, read) }

/**
 * The nearest ancestor that is an agent's WINDOW program: what stands in a kitty window and holds a claim. Asked by the
 * tools that work under a Codex as under a Claude (launch, claim, the long checks' guard) and by nothing else: the
 * registry, context, relay, usage, team and close read Claude's own files and stay on `sessionPid()`.
 *
 * A `claude` by the rule of `sessionPid()`, or a `codex` that opens a window: argv0's basename EXACTLY (its helper
 * `codex-code-mode-host` is not it) and no sub-command that opens none. The NEAREST of the two wins, being the one that
 * runs the command: so it answers what `sessionPid()` answers unless a codex window stands between the caller and the claude.
 */
export function agentPid(from = process.pid, read = PROC_READ) { return ancestorWith(from, (argv) => isClaudeArgv(argv) || isCodexWindow(argv), read) }
// The sub-commands of `codex` that open no window. `codex app-server` runs as a service for days: a claim held by it would never end.
export const CODEX_NOT_A_WINDOW = new Set(["tcp-tunnel", "exec", "e", "review", "login", "logout", "mcp", "mcp-server", "plugin", "app-server", "exec-server", "remote-control", "app", "completion", "update", "doctor", "sandbox", "debug", "queue", "git-credential", "archive", "unarchive", "delete", "migrate-rollouts", "migrate-nfs-db", "features", "help"])
const isClaudeArgv = (argv) => basename(argv[0] || "") === "claude"
const isCodexWindow = (argv) => basename(argv[0] || "") === "codex" && !argv.slice(1).some((w) => CODEX_NOT_A_WINDOW.has(w))

// THE ONE WALK both use. The /proc reader is a parameter, so that an arm can hand it a table.
const PROC_READ = {
	stat: (pid) => readFileSync(`/proc/${pid}/stat`, "utf8"),
	cmdline: (pid) => readFileSync(`/proc/${pid}/cmdline`, "utf8"),
}
function ancestorWith(from, isIt, read) {
	const ppidOf = (pid) => {
		try {
			const st = read.stat(pid)
			return Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[1]) || 0
		} catch { return 0 }
	}
	const argvOf = (pid) => {
		try { return read.cmdline(pid).split("\0") } catch { return [] }
	}
	// F8 (review #5): measured field depth is 3 (claude -> sh -> node) and no realistic
	// chain exceeded 12, but exhausting the walk was indistinguishable from "not a session
	// at all" - both return 0 and both fell through to the same unannotated guess. The
	// fall-through is now labelled in BOTH its branches (F3), so exhaustion lands somewhere
	// a machine can see; the limit is raised anyway, because its only job is to stop a
	// cycle, and 32 is as cheap as 12.
	let pid = from
	for (let i = 0; i < 32 && pid > 1; i++) {
		if (isIt(argvOf(pid))) return pid
		pid = ppidOf(pid)
	}
	return 0
}

/**
 * THE SECOND WITNESS - is this START a session of THIS project's?
 *
 * `sessionPid()` above returns 0 for "no `claude` ancestor". That is the honest answer for
 * two situations that have nothing to do with each other: a real session whose walk cannot
 * be done (off Linux, another argv0), and NO SESSION AT ALL - a probe, a test, cron, a CI
 * runner, `systemd-run`. Both readings of that 0 have now been shipped and both were wrong,
 * because each was a GUESS about which situation it was:
 *
 *   review #12 E1   read 0 as FOREIGN  -> dropped real starts
 *   its disposition read 0 as CANNOT TELL and RECORDED
 *                   -> review #12b measured the cost: a stub fired with no `claude`
 *                      ancestor writes a PHANTOM cold start into the start log of any tree,
 *                      byte-shaped like a real one, with nothing marking it unwitnessed.
 *
 * The watch reads that log to tell a second death from the first, so a phantom is not noise:
 * it is a start that never happened. Guessing harder is not the fix; asking a second witness is.
 *
 * The runtime keeps one: `~/.claude/sessions/<pid>.json`, one file per live session,
 * carrying its `pid`, `procStart`, `sessionId` and `cwd`. MEASURED 2026-09-20 against a real
 * `claude -p` session, and 2026-09-27 against an INTERACTIVE one through a startup and two
 * `/clear`s (`FINDINGS.md#review13`): at the moment the SessionStart hook fires, the file
 * already carries the id that hook's payload carries - 3 of 3, both re-mints included, so the
 * a relay's start (`source: "clear"`) is witnessed as well as the cold one. So the payload's
 * `session_id` is MATCHED instead of guessed at, and it is matched on BOTH paths:
 *
 *   no session file carries the id              ->  there is no such session: a PHANTOM
 *   a `claude` ancestor whose file is not it    ->  a replay of another session's payload
 *   the file's process is dead, or recycled     ->  a stale file witnesses nothing
 *   the session runs outside this project       ->  foreign, refuse
 *   otherwise                                   ->  ours, record it
 *
 * 🔴 AN ANCESTOR IS NOT A WITNESS (review #13 §1). This function used to answer on /proc's
 * word alone whenever a `claude` process sat above the fire, and never opened the file - so
 * the probe this repo ACTUALLY runs, a stub fired by hand from a Bash call inside a session
 * in the project, still wrote a phantom, stderr empty. And A77 asserted that very fire as its
 * positive control: CLAUDE.md's 2026-09-04 amendment, eighth instance. An ancestor proves a
 * session is ABOVE the fire; only the runtime's own file proves that session is the one
 * STARTING. The ancestor keeps its veto - a session running elsewhere does not speak for
 * this project, whatever id it can quote.
 *
 * `process.env.HOME`, never `homedir()`: HOME is the seam an arm moves, and a control that
 * reads the machine's real session registry is a control that inherits the world it
 * measures (`FINDINGS.md#measurement-traps`).
 *
 * 🔴 THIS ANSWERS FOR THE START ROW, NOT FOR THIS REGISTRY. The registry is keyed on /proc
 * facts, so it may only ever record a session /proc itself resolved - a hand-fired stub
 * carrying a real session id must not be able to point a live pid's entry at a transcript
 * from somewhere else, which is `FINDINGS.md#clear-blind` silently inverted. The caller
 * keeps the two decisions apart; `by` says which witness answered.
 *
 * Returns { own, by: "proc" | "runtime" | "none", pid, why } - `why` is a whole clause,
 * because it is printed to a human who has to decide what to do about it.
 */
export function witnessStart({ sid, root, pid = sessionPid() } = {}) {
	const inside = (cwd) => !!cwd && !!root && (cwd === root || cwd.startsWith(root + "/"))
	const above = pid > 0 ? `a 'claude' ancestor (pid ${pid})` : `no 'claude' ancestor`
	if (pid > 0) {
		let cwd = null
		try { cwd = readlinkSync(`/proc/${pid}/cwd`) } catch {}
		if (cwd === null) return { own: false, by: "proc", pid,
			why: `the session I resolved (pid ${pid}) has no readable cwd, so I cannot tell whether it runs inside ${root}` }
		if (!inside(cwd)) return { own: false, by: "proc", pid,
			why: `the session I resolved (pid ${pid}) is running in ${cwd}, not inside ${root}` }
	}
	if (!sid) return { own: false, by: "none", pid,
		why: `${above} and the payload carried no session_id, so nothing witnesses this start` }
	const home = process.env.HOME || ""
	const dir = home ? join(home, ".claude", "sessions") : ""
	// Form E: a scan that FAILED must not read like a scan that found nothing. The two
	// refusals below say different things because they are different facts about the world.
	let files = null, dirWhy = ""
	try { files = readdirSync(dir).filter((f) => f.endsWith(".json")) }
	catch (e) { dirWhy = (e && e.code) || (e && e.message) || String(e) }
	if (files === null) return { own: false, by: "none", pid,
		why: `${above}, and this runtime's session registry could not be read (${dir || "no HOME"}: ${dirWhy}), so nothing witnesses this start` }
	// Form E again, one level down: a file that would not PARSE is skipped, so counting the
	// files found would report them as "read" and a directory of corrupt entries would read
	// exactly like a directory of honest misses.
	// EVERY match, never the first (measured 2026-09-27, the arms that fire one id three times): a process that
	// died without removing its file leaves a second file carrying the same id, and a `--resume` of that session
	// would then be judged by whichever file readdir happened to list first.
	// ONE RETRY on a file that will not parse (review #14 §5): the runtime rewrites `<pid>.json` IN PLACE, several
	// times within ~0.5 s of SessionStart - the very moment this runs - so a torn read is the likeliest way a real
	// start meets an unreadable file. Unobserved either way; the retry costs nothing unless a parse fails.
	let parsed = 0
	const hits = [], unreadable = []
	for (const f of files) {
		let c = null
		for (let tries = 0; tries < 2 && c === null; tries++) {
			if (tries) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30)
			try { c = JSON.parse(readFileSync(join(dir, f), "utf8")) } catch {}
		}
		if (c === null) { unreadable.push(f); continue }
		parsed++
		if (c && c.sessionId === sid) hits.push(c)
	}
	// Form D: "fired by hand" is a claim about the world, and an unreadable OWN file is not evidence for it.
	if (!hits.length && pid > 0 && unreadable.includes(`${pid}.json`)) return { own: false, by: "runtime", pid,
		why: `this session's own file (${pid}.json) could not be parsed, twice - torn mid-rewrite or corrupt - so nothing witnesses ` +
			`this start; if it was a real start, it is LOST, not a probe` }
	if (!hits.length) return { own: false, by: "none", pid,
		why: `${above}, and no session of this runtime carries id ${sid} (${files.length} session file(s) found, ${parsed} readable): ` +
			(pid > 0 ? `the stub was fired BY HAND from inside a session - a probe, a script - not by a session starting, so this is a PHANTOM start`
				: `there is no such session, so this is a PHANTOM start`) }
	const pids = hits.map((h) => Number(h.pid) || 0)
	if (pid > 0) {
		const j = hits.find((h) => Number(h.pid) === pid)
		if (!j) return { own: false, by: "runtime", pid,
			why: `session ${sid} is pid ${pids.join("/")}, but this start was fired from under pid ${pid}: a replay of another session's payload, not a start` }
		// Review #13 §3 applies here too: a file named for this pid may be a previous holder's.
		const live = liveSession(pid, j.procStart)
		if (!live.ok) return { own: false, by: "runtime", pid,
			why: `the session file carrying ${sid} names ${live.why}, so it witnesses nothing - a stale file, not a session` }
		return { own: true, by: "proc", pid,
			why: `pid ${pid} is a session running inside ${root}, and this runtime's own session file says it is session ${sid}` }
	}
	// Review #13 §3: a file whose process is gone would witness every start that quotes its id, forever.
	const lives = hits.map((h) => ({ h, live: liveSession(Number(h.pid) || 0, h.procStart) }))
	const alive = lives.filter((x) => x.live.ok).map((x) => x.h)
	if (!alive.length) return { own: false, by: "runtime", pid: pids[0],
		why: `the session file carrying ${sid} names ${lives[0].live.why}, so it witnesses nothing - a stale file, not a session` }
	const j = alive.find((h) => inside(h.cwd)) || alive[0]
	const own = inside(j.cwd)
	return { own, by: "runtime", pid: Number(j.pid) || 0,
		why: own ? `no 'claude' ancestor, but this runtime's own session file witnesses session ${sid} running in ${j.cwd}`
			: `session ${sid} is a real session of this runtime, running in ${j.cwd}, not inside ${root}` }
}

/**
 * Is the process a runtime session file names still THAT process? `kill(pid, 0)` is the
 * portable half - it answers off Linux too, where the witness is the only one there is. The
 * start tick is the Linux half, the same (pid, start) test `lookup()` uses against reuse; a
 * file with no `procStart` gets the portable half only, and nothing claims more than that.
 *
 * `EPERM` is NOT alive (review #14 §5, which measured it counting as alive). These files live
 * in this user's HOME, mode 0700, written by this user's runtime; a pid this user may not
 * signal belongs to someone else, so it is a pid recycled out from under a dead session - the
 * tick catches that on Linux, and off Linux nothing else would.
 */
function liveSession(pid, procStart) {
	if (!Number.isInteger(pid) || pid <= 0) return { ok: false, why: `no usable pid (${JSON.stringify(pid)})` }
	try { process.kill(pid, 0) } catch (e) {
		return { ok: false, why: e && e.code === "EPERM" ? `pid ${pid}, which belongs to ANOTHER user - not a session of this user's runtime`
			: `pid ${pid}, which is not running` }
	}
	const start = startTimeOf(pid)
	if (start !== null && procStart != null && String(start) !== String(procStart))
		return { ok: false, why: `pid ${pid}, which started at tick ${start} while the file says ${procStart} - the pid was RECYCLED` }
	return { ok: true }
}

/** Read one entry, or null. Never throws - a corrupt entry is a miss, not a crash. */
function readEntry(p) {
	try { return JSON.parse(readFileSync(p, "utf8")) } catch { return null }
}

/**
 * Drop entries whose process is gone, was replaced, or predates this boot.
 *
 * The registry is unbounded otherwise: one file per session ever started, in a tmpfs.
 * A `.tmp-` leftover is only removed once it is a minute old - a younger one may belong
 * to a writer that is between `writeFileSync` and `renameSync` right now, and deleting
 * that would make an honest write fail.
 */
function prune(dir) {
	let names = []
	try { names = readdirSync(dir) } catch { return }
	for (const n of names) {
		const p = join(dir, n)
		const m = n.match(/^(\d+)\.json$/)
		if (!m) {
			if (!/\.tmp-\d+$/.test(n)) continue
			try { if (Date.now() - statSync(p).mtimeMs > 60_000) unlinkSync(p) } catch {}
			continue
		}
		const r = readEntry(p)
		const pid = Number(m[1])
		if (r && r.pid === pid && r.boot === BOOT_ID && startTimeOf(pid) === r.start) continue
		try { unlinkSync(p) } catch {}
	}
}

/**
 * Record pid -> transcript. Called ONLY from the SessionStart hook, because that is the
 * only caller holding the live session's path on authority rather than by inference.
 * Every failure returns a reason: a registry that silently did not write would read,
 * later, as a machine with no sessions on it.
 */
export function record({ pid, transcript, agent, source }) {
	if (!pid) return { ok: false, why: "no session pid could be resolved - nothing to key an entry on" }
	const dir = registryDir()

	// INVALIDATE BEFORE WRITING. Found by adversarial review #5 as F1, the best catch the
	// brief named, and it is `FINDINGS.md#clear-blind` reachable THROUGH its own fix.
	//
	// The three proofs below - pid, boot id, start tick - all still match after a `/clear`,
	// because it is the same process. They can tell a recycled pid from a live one; they
	// can say nothing whatever about whether the session inside that process has been
	// replaced. So an entry whose refresh did not happen stayed indistinguishable from a
	// fresh one, and the sensor answered with the DEAD transcript at exit 0 - measured at
	// 813 000 tokens, `state:"close"`, `guessed:false`: an affirmative instruction to
	// reboot, derived from a session that had ended.
	//
	// A SessionStart firing for this pid IS the event that invalidates the old entry, and
	// it is the only moment anything on this machine knows. So the entry is removed FIRST
	// and every failure below now leaves NO entry rather than a stale one. A miss refuses;
	// that is the whole contract. Removing a good entry costs a refusal until the next
	// start, which is the direction this file is allowed to be wrong in.
	let invalidated = false
	try { unlinkSync(join(dir, `${pid}.json`)); invalidated = true } catch {}

	if (!transcript) return { ok: false, invalidated, why: "the hook payload carried no transcript_path" }
	if (!BOOT_ID) return { ok: false, invalidated, why: "no /proc boot id - a stale entry could not be told from a live one" }
	const start = startTimeOf(pid)
	if (start === null) return { ok: false, invalidated, why: `/proc/${pid}/stat is unreadable - the (pid, start) pair cannot be built` }
	try {
		mkdirSync(dir, { recursive: true, mode: 0o700 })
		const rec = { v: 1, pid, start, boot: BOOT_ID, transcript,
			agent: agent || null, source: source || null, at: new Date().toISOString() }
		const p = join(dir, `${pid}.json`)
		const tmp = `${p}.tmp-${process.pid}`
		writeFileSync(tmp, JSON.stringify(rec) + "\n", { mode: 0o600 })
		renameSync(tmp, p)
		prune(dir)
		return { ok: true, path: p, transcript }
	} catch (e) {
		return { ok: false, invalidated, why: `${dir}: ${(e && e.message) || e}` }
	}
}

/**
 * Resolve a pid. Every non-answer says WHY, because the caller's only correct response
 * to a miss is to refuse, and a refusal a person cannot act on is a dead end.
 */
export function lookup(pid) {
	if (!pid) return { ok: false, why: "no pid to look up" }
	const dir = registryDir()
	const raw = readEntry(join(dir, `${pid}.json`))
	if (!raw) {
		// `why` is one line because a boot row renders it; `hint` is the part a person
		// needs and a row does not, so the two are separate fields rather than one long
		// sentence that gets truncated in the place it matters least.
		return { ok: false, why: `pid ${pid} is not in the session registry`,
			hint: "the SessionStart hook never recorded it - a session older than the registry, or a hook that did not run" }
	}
	if (raw.pid !== pid) return { ok: false, why: `the registry entry filed under pid ${pid} names pid ${raw.pid}` }
	if (raw.boot !== BOOT_ID) return { ok: false, why: `the entry for pid ${pid} was written before the last reboot - that pid is not this process` }
	const start = startTimeOf(pid)
	if (start === null) return { ok: false, why: `pid ${pid} is not running` }
	if (start !== raw.start) {
		return { ok: false, why: `pid ${pid} started at tick ${start}, the registry entry at ${raw.start} - ` +
			`the pid was RECYCLED, so this is a miss and not an answer` }
	}
	if (!raw.transcript) return { ok: false, why: `the registry entry for pid ${pid} carries no transcript` }
	return { ok: true, transcript: raw.transcript, agent: raw.agent, source: raw.source, at: raw.at }
}

/**
 * Confirm, at a turn boundary, that this pid's entry still names the session it is
 * writing. Writes only when it does not.
 *
 * G2 (review #5, second pass). Invalidate-before-write turned "record() ran and failed"
 * from a lie into a miss - and did nothing for "record() was never REACHED". Measured,
 * four of five paths still produced the original defect: the module absent, the module
 * unloadable, the runtime directory unwritable, and the hook killed during delivery. Each
 * one leaves the previous entry standing and answering, and after a `/clear` that entry
 * names a session that has ended - 813 000 tokens, state "close", exit 1. An affirmative
 * instruction to reboot, from a session that is gone.
 *
 * No proof added to `lookup()` can see that: pid, boot id and start tick all still match,
 * because it is the same process. The only thing that KNOWS is a payload that carries the
 * live transcript, and `Stop` carries one at every turn boundary. So the fix is not a
 * better test, it is a second witness - and it makes every one of those paths
 * self-healing within one turn instead of standing forever.
 *
 * The cost is bounded on purpose: a lookup and a string compare, and a write ONLY when
 * the transcript differs - once per session, plus once after a clear. `Stop` is the
 * hottest path in this system and it does not get a write per turn.
 */
export function refresh({ pid, transcript, agent, source }) {
	if (!pid || !transcript) return { ok: false, unchanged: false, why: "no pid or no transcript in the payload" }
	const cur = lookup(pid)
	if (cur.ok && cur.transcript === transcript) return { ok: true, unchanged: true }
	return { ...record({ pid, transcript, agent, source }), unchanged: false }
}

/** Every live entry, newest first - for a person asking what this machine thinks it has. */
export function entries() {
	const dir = registryDir()
	let names = []
	try { names = readdirSync(dir) } catch { return [] }
	const out = []
	for (const n of names) {
		const m = n.match(/^(\d+)\.json$/)
		if (!m) continue
		const r = lookup(Number(m[1]))
		if (r.ok) out.push({ pid: Number(m[1]), ...r })
	}
	return out.sort((a, b) => (a.at < b.at ? 1 : -1))
}

// REALPATHS, not the lexical compare (FINDINGS.md#link-main): `argv[1]` through a symlink is not the URL Node realpathed, and the
// old guard then ran nothing and exited 0. A failed realpath falls back to the lexical compare, as before.
let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { isEntry = process.argv[1] === fileURLToPath(import.meta.url) }
if (isEntry) {
	const live = entries()
	console.log(`session registry: ${registryDir()}`)
	if (!live.length) console.log("  (no live sessions recorded - it is written by the SessionStart hook)")
	for (const e of live) console.log(`  pid ${String(e.pid).padEnd(8)} ${basename(e.transcript)}  ${e.source || "?"}  ${e.agent || "?"}  ${e.at}`)
}
