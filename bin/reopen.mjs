#!/usr/bin/env node
/**
 * Claude Toolbox REOPEN — mail for a closed agent its project declared: open it, once, inside the caps, minimized.
 *
 *   node .comm/bin/reopen.mjs <agent> [--root <dir>]             what wake.mjs runs, detached, from the sender's hook
 *   node .comm/bin/reopen.mjs <agent> [--root <dir>] --now       without waiting out a recent refusal: what a close runs, room having just been freed
 *   node .comm/bin/reopen.mjs <agent> [--root <dir>] --dry-run   what it would do and why, and WHEN: nothing opened, nobody told, no timer armed
 *                      A chain of retries under way is in no file (its count rides in the unit): `systemctl --user list-timers 'comm-reopen-*'`;
 *                      at a lock that cannot be taken those units ARE the dedup: a first try that lists one for its mail starts no second chain
 *
 *   .comm/config.json  "reopen": {"<agent>": {"model": "<m>", "effort": "<e>", "say": "<its first prompt, one line>"}}
 *                      mail that asks (not an fyi) for this agent when it is closed: the next hook in the project opens it, in a minimized
 *                      OS window, inside "caps", which must then bound it ("windows" or "availableMb"). A refusal tells the owner and the leader
 *                      once per mail waiting. .comm/reopen/<agent>.json says what happened. At its "usage" threshold, or with no reading under
 *                      30 min old, it is refused too: the leader alone is told, an fyi at .comm/reopen/usage.md, once per window of usage.
 *                      The leader's bell points at .comm/reopen/refused.md: this alarm's agents, then each declared one told earlier, or whose bell failed, whose mail of that tell still waits.
 *   .comm/config.json  "reopen": {"<agent>": {..., "gatherMs": 1200000, "now": ["blocked"]}}   from the next hook, wait until the OLDEST mail that asks
 *                      anew is that old (1 h at most), so what comes meanwhile falls in the same opening; a kind in "now" (default ["blocked"]) opens at once.
 *                      A systemd --user timer opens it at the end, comm-reopen-<project>-<4 hex of its path>-<agent>-<mail> in `systemctl --user list-timers`;
 *                      no timer to be had, it opens at once. Under a usage threshold, 20 min at most, and over before the reading is 30 min old
 *                      and before its window resets. Refused when the timer fires, a timer tries again: retryMs (1 min at least), doubling, 6 times (63 min)
 *   .comm/config.json  "reopenTiming": {"startMs": 60000, "settleMs": 8000, "retryMs": 60000, "tellMs": 5000, "lockMs": 600000}   how long a start may take, how long the next one waits for it, between two tries after a refusal, how long a burst's refusals gather into one alarm, how long the project's launch lock may stay held before somebody is told
 *
 * WHY. Work's leader, 11-08, its review of the hierarchy: 13 chiefs reopened by hand for one Monday, because a chief closed
 * between two tasks is closed when its expert reports, and mail for a closed agent waits for a person. So it wrote "a chief
 * stays open until its chain is done", which is memory held all night. Delivery does not change: the opened session's own
 * start hands it its mail, as for any start. FINDINGS.md#teams-b
 *
 * WHAT CAN GO WRONG IS A MACHINE FULL OF WINDOWS, AND EACH RULE HERE IS ONE WAY OF IT:
 *   - Inside the caps, read and acted on under the project's launch lock, held past the launch until the new session has
 *     taken its share: several closed agents get mail in ONE hook, and each read of the same free room would pass.
 *     Measured on a real session (2.1.319, Haiku): its start ran 1.2 s after the launch, busy at 2 s, 300 MB by then, flat after.
 *     Already over a cap, it refuses without queueing: a waiter costs 53 MB of its own.
 *   - ONCE for a piece of mail. A session that dies at its start leaves its mail waiting, and every later hook of every
 *     agent would open it again, a boot each. What was opened for is recorded; only NEWER mail opens it again.
 *   - An `fyi` opens nothing: it asks nothing, and a boot is the price.
 *   - A close forced over mail is not undone by that mail: whoever forced it has read the refusal.
 *   - A refusal retries at later hooks, since room comes back, and a close that frees room looks at once; one at a gather's timer
 *     by a timer too, since at night no hook may come and room comes back with no close (the memory freed, a window shut). It says so once per
 *     mail waiting, and a burst of them is ONE alarm: 8 closed chiefs at a full cap were 6 critical notifications in 6 s.
 *   - It gates on the effect: a window opened is not a session started (a dialog, a crash), nor one anybody can close (no mark). Told.
 *
 * Every path of a hook exits 0 on internal error; this one is detached from it, and still has nothing to break.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, realpathSync } from "node:fs"
import { join, dirname, relative, resolve, basename, delimiter } from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { homedir } from "node:os"
import { createHash } from "node:crypto"
import { findRoot, loadConfig } from "./comm.mjs"
import { usageFaults, gatherOf } from "./config.mjs"

if (process.argv.includes("--help")) {
	console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
		.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
	process.exit(0)
}

const ARGV = process.argv.slice(2)
const agent = ARGV[0]
// An unknown flag REFUSES and does nothing (A162; work's letter 219: `--status --agent x` armed a relay), before any read of a session, a window or a file.
const KNOWN = new Set(["--now","--dry-run"]), VALUED = new Set(["--root"])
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
const refused = refusal("reopen", ARGV, { known: KNOWN, valued: VALUED, words: 1 })
if (refused) { process.stderr.write(refused); process.exit(2) }
const opt = (f) => { const i = ARGV.indexOf(f); return i >= 0 ? ARGV[i + 1] : null }
const dryRun = ARGV.includes("--dry-run")
// THIS RUN IS A GATHER'S TIMER (arm() below names it). Taken out of the environment: what this spawns - a tell's send, a wake - is no timer's run.
const UNIT = process.env.COMM_REOPEN_UNIT || ""
// AND ITS PLACE IN A CHAIN OF RETRIES (retryLater): 12 hex of the burst's key, and n. In the unit, not only the record: a count that must be WRITTEN
// to bound the chain was no bound when it could not be (round 4 F1: a lock unwritable, every retry "1 of 6" at 1 min, for ever), and the run that
// waited in vain for the agent lock wrote the record unlocked, racing the holder's opening note (round 4 F5).
const TRY = (() => { const m = /^([0-9a-f]{12}):(\d{1,3})$/.exec(process.env.COMM_REOPEN_TRY || ""); return m ? { h: m[1], n: Number(m[2]) } : null })()
delete process.env.COMM_REOPEN_UNIT; delete process.env.COMM_REOPEN_TRY
if (!agent || agent.startsWith("--")) { console.error("usage: reopen.mjs <agent> [--root <dir>] [--now] [--dry-run]"); process.exit(2) }
let root = resolve(opt("--root") || process.cwd())
// A UNIT'S ROOT IS EXACT: armed with its project's physical path. That project gone, the walk up below acted on an ancestor's .comm (round 4, by reading).
if (UNIT && !existsSync(join(root, ".comm", "config.json"))) { console.log(`reopen ${agent}: its project at ${root} is gone: nothing to do`); process.exit(0) }
root = findRoot(root)
if (!root) { console.error("reopen: no .comm/ found"); process.exit(2) }
const say = (what) => { console.log(`reopen ${agent}: ${what}`) }

const HERE = dirname(fileURLToPath(import.meta.url))
const team = await import(new URL("team.mjs", import.meta.url))
const wake = await import(new URL("wake.mjs", import.meta.url))
const { lookup, programFor } = await import(new URL("session-registry.mjs", import.meta.url))
let cfg
try { cfg = loadConfig(root) } catch (e) { console.error(`reopen: ${e.message}`); process.exit(2) }
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k)
if (!own(cfg.agents, agent) || !own(cfg.reopen, agent)) { say(`not declared in "reopen": nothing to do`); process.exit(0) }

// Claude's figures, and their faults, are asked for a claude agent alone: the refusal of a "program" comes before them, dry run and real alike
const claude = programFor(cfg, agent) === "claude"
const usage = cfg.usage && claude ? await import(new URL("usage.mjs", import.meta.url)) : null
const usageNow = () => usage ? usage.gate(cfg, agent) : { ok: true, line: "" }
// Said whatever else is true, mail or no mail, running or not: a project lowers a threshold, looks, and has its witness (work's letter 57).
if (dryRun) {
	const faults = claude ? usageFaults(cfg, agent) : [], u = usageNow()
	if (faults.length || !u.ok) { say(`would be refused: ${faults.length ? faults.join("; ") : u.why}`); process.exit(0) }
	if (u.line) say(`usage: ${u.line}`)
}

const num = (k, d) => { const v = cfg.reopenTiming && cfg.reopenTiming[k]; return Number.isFinite(v) && v >= 0 ? v : d }
const START_MS = num("startMs", 60_000), SETTLE_MS = num("settleMs", 8000), RETRY_MS = num("retryMs", 60_000), TELL_MS = num("tellMs", 5000), LOCK_MS = num("lockMs", 10 * 60_000)
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

const dir = join(root, ".comm", "reopen"), recOf = (a) => join(dir, `${a}.json`)
// A TIMER'S NAME (see THE GATHER below), here because a unit's run that cannot take the agent lock arms a retry at once (round 3 F1). Its 4 hex
// and its basename from the PHYSICAL path: a symlinked spelling armed a second timer, and each spelling then read the other's as foreign (round 3 F7).
const PHYS = (() => { try { return realpathSync(root) } catch { return root } })()
const UNIT_BASE = `comm-reopen-${part(basename(PHYS))}-${createHash("sha1").update(PHYS).digest("hex").slice(0, 4)}-${part(agent)}-`
// A PROJECT DELETED UNDER THIS (a test's, measured: 60 s later it re-created the folder, and told a session had died): nothing to say, and nowhere to say it.
const gone = () => !existsSync(join(root, ".comm", "config.json"))
const readRec = (a = agent) => { try { return JSON.parse(readFileSync(recOf(a), "utf8")) || {} } catch { return {} } }
const note = (o, a = agent) => { if (gone()) process.exit(0); try { mkdirSync(dir, { recursive: true }); const t = `${recOf(a)}.t${process.pid}`; writeFileSync(t, JSON.stringify({ ...readRec(a), agent: a, ...o }, null, 1) + "\n"); renameSync(t, recOf(a)) } catch {} }
// WHOLE OR NOT AT ALL, as `note`: `w` truncates first, so a full disk's write left refused.md EMPTY, another agent's refusal in it lost (round 7 F6, measured)
const writeWhole = (f, text) => { const t = `${f}.t${process.pid}`; try { writeFileSync(t, text); renameSync(t, f) } catch (e) { try { rmSync(t, { force: true }) } catch {} throw e } }

// ONE of these per agent, whichever hook came first; the others have nothing to add, and each would hold 53 MB waiting.
// A TIMER'S RUN WAITS FOR IT, then reads again: the hook's run holding it may be reading this very unit's name, its service still running, as
// "already armed" - and then nobody ends the gather (both reviews of the gather; 1b measured it with a slow systemd-run: 0 launches). A hook's run
// holds it for milliseconds, one arming for a kitten's look and two systemd calls at most (their timeouts: 23 s; round 2 F7, 20 s was not), and
// `liveState`'s `comm who` (5 s): the 5 s added is that, no margin (round 3 F9). One that is opening the agent, or waiting for the project's launch
// lock, holds it longer still - and may then be REFUSED, a hook's run arming no retry: so a unit that waited in vain arms the next try itself
// (round 3 F1: the strand of round 2's F1 again, through this lock). Bounded by the same 6, counted in the unit; an opening meanwhile clears it,
// and it fires into nothing. A LOCK THAT CANNOT BE WRITTEN is no holder (round 4 F1), whatever is left in its folder (round 5 F2): said so, and a
// unit's run tries again by the same bounded chain - its count needs no write since round 4, and "no timer" stranded the mail a disk full for one
// minute at a gather's end had refused, until a hook (round 5 F2). A dry run probes it, taking nothing: it said "would open it now" there.
const KITTEN_MS = 3000, SYSTEMD_MS = 10_000, RETRIES = 6
// the chain's wait before its try i (0-based): retryLater's, and the span below counts the same
const stepMs = (i) => Math.min(Math.max(RETRY_MS, 60_000) * 2 ** i, 3600_000)
// A CHAIN'S SPAN, from its first try: its six waits, and 5 min - its spent try runs inside it. How long a first try's tell stands for its burst (toldOf)
const spanMs = () => { let s = 300_000; for (let i = 0; i < RETRIES; i++) s += stepMs(i); return s }
// how long a tell's "running" line alone holds (toldOf): its command's bound, and 30 s. HERE, above the first read: toldOf runs before its own line
const RUNNING_MS = wake.NOTIFY_MS + 30_000
// what a retry n armed now promises: retryLater's line, and the first try's tell, said BEFORE its arm (round 10 F6)
const planOf = (n) => { let last = Date.now(); for (let i = n; i < RETRIES; i++) last += stepMs(i); return ` A timer tries again at ${hhmm(Date.now() + stepMs(n))} (${n + 1} of ${RETRIES}; the last about ${hhmm(last)}, then a later hook or a close looks).` }
let chainN = null   // this run's place in its chain, as retryLater counted it
// a burst's key, as the chain counts it in its unit (COMM_REOPEN_TRY's 12 hex): retryLater's, and the first try's below
const keyHash = (o) => createHash("sha1").update(String(o.id || o.ts)).digest("hex").slice(0, 12)
if (dryRun) {
	// AT A LOCK IT CANNOT TAKE, WHAT THE RUN WOULD DO THERE, in its order and written nowhere (round 9 F3, measured: a timer and two tells promised in
	// six states where the run armed nothing): a live holder ("under way", as the take says), mail nothing would open (wontOpen's own words), then
	// its burst's units LISTED as the first try lists them (chainOf: a chain under way, this mail's try pending, systemd unreachable), and whether the
	// owner was told of this mail already (toldOf). Only then the promise. Read-only: a listing and a file read.
	const lp = join(dir, `${agent}.lock`), f = team.lockFault(lp)
	if (f && team.heldBy(lp)) { say("would be refused: another reopening of it is under way"); process.exit(0) }
	if (f) {
		const a = team.asksFor(root, agent), no = wontOpen(a), head = `would be refused: its lock cannot be taken (${f})`, o = a ? oldestAnew(a) : { id: "inbox" }
		if (no) { say(`${head}, and nothing would open: ${no}`); process.exit(0) }
		// toldOf as the first try will read it, at its time (round 11 F8): a record that lapses before then holds nothing
		const c = chainOf(o), n = Math.round(stepMs(0) / 60_000), at = Date.now() + stepMs(0), t0 = toldOf(o), t = t0 && Date.parse(t0) + spanMs() > at ? t0 : ""
		say(`${head}: ${!c.ok ? `nothing opens it until it can, and no timer can try (${c.why}): a later hook looks; if systemd-run arms the hook's try all the same, that try arms nothing and ${t ? `tells nobody (told at ${hhmm(Date.parse(t))}, not again before ${hhmm(Date.parse(t) + spanMs())})` : "tells the owner and the leader"}`
			// the hook's run arms a try under the base name all the same (round 10 F9: said nowhere), and that try's run sees the chain
			: c.unit ? `a chain of tries for this mail is under way (${c.unit}): that chain tells, not this${c.base ? "" : "; a hook arms one try more, which finds it and ends"}`
			: c.base ? `a timer of this mail's is pending (${c.base}): its run tries, and ${toldWords(o, Date.now())}`
			: `nothing opens it until it can; a timer tries in ${n} min, then ${RETRIES} times more over ${Math.round((spanMs() - 300_000) / 60_000)} min, telling the owner and the leader at ${t ? `the last (they were told of this mail at ${hhmm(Date.parse(t))})` : "the first and the last"}, then a later hook`}`)
		process.exit(0)
	}
	// what the record says of a chain, as what it is: the last retry written under the lock, never "armed" - a chain that ran without the lock wrote none (round 5 F6).
	// THIS BURST'S, with a date (round 6 F9, measured: an older mail's retry kept in the record was said as the chain's, and a malformed one as NaN:NaN)
	const r = readRec().retry, a0 = team.asksFor(root, agent) || [], o0 = a0.length ? oldestAnew(a0) : null
	// and as it reads (round 7, Q6): a try past six is no chain's, a unit unrecorded is not "undefined", a date gone by "was due"
	if (r && Number.isInteger(r.n) && r.n >= 0 && r.n < RETRIES && o0 && r.for === (o0.id || o0.ts) && Number.isFinite(Date.parse(r.at))) say(`the record's last retry: try ${r.n + 1} of ${RETRIES}, ${r.unit ? String(r.unit) : "its unit unrecorded"}, ${Date.parse(r.at) < Date.now() ? "was due" : "due"} ${hhmm(Date.parse(r.at))}; a chain under way writes no file - systemctl --user list-timers 'comm-reopen-*' shows it`)
	if (TRY) say(`this run is try ${TRY.n + 1} of ${RETRIES} of a chain (COMM_REOPEN_TRY)`)
}
// THE REFUSAL in launch.mjs's text, for a person: its "✗ " line, else the first. A warning printed before it was told as the reason (check N2). `clean` has
// already taken the mark off a refusal that comes first. A function: the early paths reach it before this line.
function reason(why) { const l = String(why).split("\n"); return (l.find((x) => x.startsWith("✗ ")) || l[0]).replace(/^✗ /, "") }
// REFUSALS THAT STILL STAND (12-25: two alarms, both bells pointing at refused.md, the first agent gone from it): declared in "agents" and "reopen", no tell
// pending, and the mail of the tell still waits - `told_for`, or `owner_for` where the leader's bell failed (`leader_told` false; an opening nulls both).
// Only the mail was looked at: the reason is the one of THEN, and a later refusal is said beside it. An inbox that cannot be read KEEPS its refusal: a line
// too many, not one lost. `said`: this alarm's agents. alarmUnrecorded writes no record: a later alarm drops an agent only it told.
function standing(said) {
	let names = []
	try { names = readdirSync(dir).filter((f) => f.endsWith(".json")) } catch {}
	return names.flatMap((f) => {
		const r = readRec(f.slice(0, -5)), k = r.told_for || (r.leader_told === false && r.owner_for)
		if (!k || r.pending_tell || said.includes(r.agent) || !own(cfg.agents, r.agent) || !own(cfg.reopen, r.agent)) return []
		const a = team.asksFor(root, r.agent)
		if (a && !a.some((m) => (m.id || m.ts) === k)) return []
		const then = r.told_for ? `Told earlier, at ${r.told_at}` : `The leader's own bell for this one failed, at ${r.told_at}`
		const mail = a ? "its mail still waits" : "its inbox cannot be read now, so nobody can say whether its mail waits"
		const since = r.refused && r.refused_at > r.told_at ? `\nRefused again since, at ${r.refused_at}: ${reason(r.refused)}` : ""
		return [`## ${r.agent}\n\n${then}; ${mail}. ${r.told_for ? "Told" : "Said"} then: ${r.told}${since}\n\nRecord: .comm/reopen/${r.agent}.json`]
	})
}
/**
 * 🔴 TOLD WITH NOTHING WRITTEN (round 6 F3, measured: an agent lock its folder cannot take ran a chain of 6 tries, owner told 0, leader 0, while the
 * launch lock's told once). A tell is noted in the record, and the record is where the lock could not be: so it tells the owner and rings the leader
 * at once, at refused.md if it can be written, else at the record or the config (a pointer must exist). At its chain's first try and its spent one.
 * A HOOK'S RUN TELLS NOBODY ITSELF; IT ARMS THE CHAIN (round 7 F3, measured: `.comm/reopen` unwritable from the start - a sudo once - armed no
 * timer, so no chain, and three hooks and a close told nobody, ever). Round 7 told from the hook, deduped on the leader's box: round 8 F1 measured
 * the leader's own Stop emptying it and ringing it again at every turn end. Rounds 8-10 deduped by a systemd LEASE per burst: a second state that
 * had to agree with the chain's own units, and round 10's four design findings were it not agreeing (F1, F2, F6, F7). DELETED in round 11:
 * THE CHAIN'S OWN UNITS ARE ITS DEDUP (chainOf, listed by every first try), and the first try's TELL has its own, apart from the chain: this
 * line's record in .comm/wake/notified.jsonl (notifyOwner's, keyed by agent and burst; a folder other than the one that cannot be taken), read for a
 * chain's span (toldOf). Neither is the leader's box. While the lock stays untakeable: ONE CHAIN PER BURST AT A TIME - a run is its burst's first
 * try only under that burst's OWN NAMES (round 12 F1): its base, where systemd's name serialises it with every other first try armed there (a
 * hook's, a close's, a gather's end, a re-keyed run's arm), or `<base>-xxxxx`, a gather's re-armed end, which every other first try's listing
 * counts as a chain under way; a run under an earlier burst's name, by its COMM_REOPEN_TRY or by its name alone, arms this burst's base and ends -
 * and the listing refuses a second chain. ONE TELL AT A FIRST TRY PER SPAN, its record written BEFORE the notify command runs (round 12 F4) and,
 * while it has no outcome, holding only for that command's bound and 30 s (round 13 F1); ONE AT EACH SPENT TRY. Per AGENT: two agents' chains
 * are two alarms each (round 7 Q3). A listing that FAILS while systemd-run works arms nothing, and tells once per span all the same (round 11 F4).
 * NAMED, NOT CLOSED: `:0`'s arm failing while the hook's arm works AND .comm/wake unwritable - a tell at every first try, one per hook-minute (a
 * triple fault), and the same with a listing that fails instead of `:0`'s arm; a STALE notified record suppresses one tell - this mail's from an
 * earlier episode within the span (the lock fixed, then untakeable again), or one dated ahead by a clock set back; THE LOCK FIXED with a chain
 * under way and a hook's first try pending beside it (round 11 F6, measured): that try takes the lock, is refused at the caps, and its retry and
 * the chain's leapfrog on the record's count - two chains for the tries left, the six spent sooner, no tell more (told_for) and no second opening
 * (the agent lock, `tried`); AN INBOX UNREADABLE, THEN READABLE mid-chain (round 11 F7, measured): its mail is a new burst, told once more - the
 * true new fact that it reads again - and its count starts again. A NOTIFY COMMAND FAILING, KILLED OR CUT AT ITS BOUND WHILE
 * THIS RUN LIVES: its outcome line says what it answered (`null` for a signal, "ETIMEDOUT") and holds the tell for the span, as round 12's did
 * - the owner told nothing for 68 min while the next tries' lines say they were told (REVIEW-reopen-gather-14 F1, measured). Reading `null` or
 * "ETIMEDOUT" as untold would tell twice when the command died AFTER showing it: a design choice, not made. THIS RUN KILLED INSIDE IT (round
 * 13 F1, measured: told nobody for 68 min): its "running" line alone holds for the command's bound and 30 s (toldOf), then the next first try
 * tells. Its costs: a run killed between its command showing the owner the notice and its outcome line (the command's whole remaining
 * time, not microseconds: -14 F5) is told twice; a first try that reads such a line within those 35 s (one already
 * pending, firing then) tells nobody, its line saying they were told, and, its listing working, starts the chain in silence - the owner hears at
 * its spent try, 63 min on (measured, round 14's v2i); a
 * command or a run outliving its bound by more than the margin (a stall in swap, a suspend inside it) reads as killed, and a first try reading
 * then tells again. A hook's line or a dry run made inside another first try's command reads its "running" line as told ("tells nobody (told
 * at"); that command killed, the try tells after all - words, nobody left unaware. Two first tries whose listing fails, each reading toldOf
 * before either writes - the microseconds between a read and its append, no longer the command's 5 s - tell twice. A RE-KEYED RUN WHOSE ARM OF
 * THE BASE FAILS (systemd-run refusing it, not "already loaded") is the first try itself, under its old name, which nothing serialises with a
 * hook's first try for the new burst: two chains if systemd-run fails for the one and works for the other, both listing before either arms
 * (round 13 review F4, measured on the fakes: 2 chains, owner 3, bells 3, round 12's X1 numbers; `.2`'s lease arm failing made a second chain
 * with no race at all). A unit's name outside this agent's (none of reopen's arms makes one: a hand-made unit, a project whose physical path
 * changed under its timer) is not re-keyed, as before; and a RETRY pending under such a name (a project moved, a link left at its old path: its
 * name keeps the old basename and hash) is in no listing, so the next hook's first try starts a second chain beside it, with no race needed
 * (round 13 review F6, measured on the fakes: 2 retries pending at once, owner 3; `.2`'s lease had the old name too).
 * A FAILED UNIT of a base's name left loaded (no --collect: every arm here passes it, so a hand-made one; round 12 F6, measured on 259) makes
 * every arm of that name "already loaded" - read as pending, for ever - while the listing sees nothing.
 */
function alarmUnrecorded(line, detail, o) {
	wake.notifyOwner(root, cfg, agent, `réouverture : ${line}`, String(o.id || o.ts))
	if (agent === cfg.leader) return
	const bell = `reopen of ${agent}: ${line}`.slice(0, 200)
	let ref = join(dir, "refused.md")
	try { writeWhole(ref, `# Not reopened (${new Date().toISOString()})\n\n## ${agent}\n\n${detail}\n\nNothing could be recorded: this is said at a chain's first try, once per ${Math.round(spanMs() / 60_000)} min for this mail (.comm/wake/notified.jsonl), and at its spent try; one chain of tries for this mail at a time.\n${standing([agent]).map((s) => `\n${s}\n`).join("")}`) } catch { ref = [recOf(agent), join(root, ".comm", "config.json")].find((f) => existsSync(f)) }
	const s = spawnSync(process.execPath, [join(HERE, "comm.mjs"), "send", cfg.leader, "--from", agent, "--kind", "blocked", "--ref", relative(join(root, cfg.agents[agent] ?? "."), ref), "--note", bell],
		{ cwd: root, encoding: "utf8", timeout: 5000, env: { ...process.env, CLAUDE_COMM_AGENT: cfg.leader } })
	if (s.status === 0) spawnSync(process.execPath, [join(HERE, "wake.mjs"), "--root", root, "--agent", cfg.leader], { cwd: root, stdio: "ignore", timeout: 10_000 })
}
const agentLock = dryRun ? {} : team.takeLock(join(dir, `${agent}.lock`), { waitMs: UNIT ? KITTEN_MS + 2 * SYSTEMD_MS + 5000 : 0 })
/**
 * WOULD THIS MAIL OPEN ANYTHING (round 8 F3, measured: a close forced over it, an opening spent on it, and a lock that cannot be taken alarmed
 * "nothing opens it until it can" for mail nothing would open). The checks below the lock, read-only, before it: "" if it would, else why not.
 * An inbox that cannot be read says nothing either way: it would (round 8 F11). And the last of them, "already running" (round 9 F5, measured: a
 * close's --now, run for every declared agent with mail, armed a chain for a RUNNING one, whose first try alarmed): `comm who`, paid only here.
 */
function wontOpen(a) {
	if (!a) return ""
	if (!a.length) return "nothing waiting for it asks anything (an fyi asks nothing)"
	const newest = a[a.length - 1].ts, c = closedOf(), r = readRec()
	if (c && c.forced && c.at >= newest) return `a close was forced over this mail at ${c.at}${c.by ? ` by ${c.by}` : ""}: it stands until newer mail`
	if (r.tried && r.tried >= newest) return `it was opened at ${r.opened_at} for this very mail and is closed again with the mail unread: not again`
	if (running(team.liveState(root))) return "already running"
	return ""
}
/**
 * THE HOOK'S ARMING (round 8, amended on measurement: exchange/round8/m/; round 9 F2). A hook - or a close's --now - at a lock it cannot take arms
 * the chain's first try, a unit's run with no COMM_REOPEN_TRY, under the BASE name, and nothing else: a timer of that name pending (a gather's for
 * this burst, another hook's first try) and systemd refuses it, that timer's run being the try. That run LISTS the burst's units (below), so a
 * chain begun anywhere - a gather's end, a refusal at the caps or the launch lock, a try re-keyed to a newer burst - is seen (round 10 F2: the
 * lease saw only chains begun at a first try). Cost: one quiet run per retryMs at most while hooks come, one a minute by default. No systemd at
 * all (no user bus, older than 254): no try, nobody told - round 7 F3's "told nobody, ever" stays THERE.
 */
function armChain(a) {
	const o = a ? oldestAnew(a) : { id: "inbox" }, at = Date.now() + stepMs(0), t = arm(stepMs(0), o)
	if (!t.ok) return `and no timer can try (${t.why}): a later hook looks`
	if (!t.armed) return `a timer of this mail's is pending (${t.unit}): its run tries, and ${toldWords(o, Date.now())}`
	return `a timer tries at ${hhmm(at)} (${t.unit}); its run ${toldWords(o, at)}`
}
// WHAT A FIRST TRY'S RUN WILL SAY to the owner and the leader, as its own dedup (toldOf) will read it at `when`: the hook's line, the dry run's, a
// re-keyed try's (round 11 F8: they promised a tell that toldOf then held - round 9 F3's class, a promise the run does not keep). AND ITS EXCEPTIONS,
// both (round 12 F5, measured: the hook's line said "unless a chain for this mail is under way"; before its try ran, another first try for the same
// mail - a gather's re-armed end at a listing that failed - told, and the try then found no chain, read that record, and told nobody)
function toldWords(o, when) {
	const t = toldOf(o), until = t ? Date.parse(t) + spanMs() : 0
	return until > when ? `tells nobody (told at ${hhmm(Date.parse(t))}, not again before ${hhmm(until)})` : "tells the owner and the leader unless a chain for this mail is under way or another first try has already told them of it"
}
if (!dryRun && !agentLock.ok && agentLock.why) {
	const a = team.asksFor(root, agent), no = wontOpen(a), head = `its lock cannot be taken (${agentLock.why})`
	if (no) { say(`${head}, and nothing would open: ${no}`); process.exit(0) }
	if (!UNIT) { say(`${head}: nothing opens it until it can; ${armChain(a)}`); process.exit(0) }
	// AN INBOX THAT CANNOT BE READ keys its chain on "inbox", as retryLater keys any burst (round 10, measured: before, one try and no chain)
	const o = a ? oldestAnew(a) : { id: "inbox" }, line = `son verrou ne peut pas être pris (${agentLock.why})${a ? "" : ", et sa boîte ne peut pas être lue"}`
	const detail = `Its lock .comm/reopen/${agent}.lock cannot be taken (${agentLock.why})${a ? "" : ", and its inbox cannot be read"}: nothing opens it until it can.`
	// A TRY RE-KEYED TO ANOTHER BURST (its mail read meanwhile, newer behind it; its inbox readable again, or no longer) STARTS NO CHAIN ITSELF. It runs
	// under its old burst's name, which nothing serialises with the new burst's first try - the hook's, under the BASE name - and each listed before
	// the other armed: two chains, four tells (round 11 F1, measured: owner 4 against 3). It arms the new burst's BASE name and ends: refused "already
	// loaded", the hook's first try is pending or running, and that run is the chain's. One first try per burst at a time, by systemd's name, as for
	// hooks; cost one wait (stepMs(0)). Its arm failing otherwise (systemd-run broken under a unit): this run is the first try, below, as before.
	// RE-KEYED BY ITS NAME AS WELL AS BY ITS TRY (round 12 F1, measured: a hook's first try or a gather's end for mail read meanwhile carries no
	// COMM_REOPEN_TRY, and under its old burst's name it was the new burst's first try beside the hook's under the new base - 2 chains, owner 3
	// against 2; `.2`'s lease, armed by ANY first try, had serialised it). The burst's own names are its base and `<base>-xxxxx` (a gather's
	// re-armed end, which every other first try's listing counts as a chain): any other name of this agent's is an earlier burst's. A name outside
	// this agent's (UNIT_BASE: none of reopen's arms makes one) is not re-keyed, as before - named in the header.
	const u0 = unitOf(o), ownName = UNIT === u0 || (UNIT.startsWith(u0) && /^-[0-9a-z]{5}$/.test(UNIT.slice(u0.length)))
	if ((TRY && TRY.h !== keyHash(o)) || (UNIT.startsWith(UNIT_BASE) && !ownName)) {
		const b = arm(stepMs(0), o), at = Date.now() + stepMs(0)
		if (b.ok) { say(`${head}: this try was for an earlier burst: ${b.armed ? `this mail's first try is armed at ${hhmm(at)} (${b.unit}); its run ${toldWords(o, at)}` : `a timer of this mail's is pending (${b.unit}): its run is the first try`}`); process.exit(0) }
	}
	// A UNIT'S RUN IS ITS CHAIN'S FIRST TRY with no COMM_REOPEN_TRY, under its burst's own name - a gather's end, a hook's arming - or a re-keyed one
	// whose arm failed. It LISTS its burst (chainOf). A chain under way: that chain tells, not this - no tell, no retry. The listing FAILED: no
	// timer - 🔴 never a chain on a listing that could not be read, a second chain being what it is read for - but the TELL has its own dedup, readable apart: told iff toldOf holds no
	// record (round 11 F4: round 11 told nobody for as long as the listing failed; `.2` told there, undeduped). Mail nobody is ever told of is the
	// worse failure: the agent may never reopen. Its residual is NAMED in the header: that record unwritable too, a tell at every first try.
	if (!TRY || TRY.h !== keyHash(o)) {
		const c = chainOf(o)
		if (!c.ok) {
			const t = toldOf(o)
			if (!t) alarmUnrecorded(line, `${detail} Whether a chain of tries for it is under way cannot be read (${c.why}): no timer tries again; a later hook looks.`, o)
			say(`${head}: cannot tell whether a chain of tries for this mail is under way (${c.why}): no timer armed, a later hook looks; ${t ? `the owner and the leader were told of this mail at ${hhmm(Date.parse(t))} (.comm/wake/notified.jsonl): not again before ${hhmm(Date.parse(t) + spanMs())}` : "the owner and the leader told"}`); process.exit(0)
		}
		if (c.unit) { say(`${head}: a chain of tries for this mail is under way (${c.unit}): that chain tells, not this`); process.exit(0) }
		// NONE: THIS RUN IS THE CHAIN. It TELLS FIRST, then arms its first retry (round 10 F6: killed between, the owner has heard and no chain stands; the
		// next hook's first try finds none and starts one, its tell deduped) - unless told of this mail within a span (toldOf): then it arms in silence.
		// ITS COUNT STARTS AT ONE, whatever a record says: the listing found no chain, so a record's retry is of a chain that is over. Raised by it, a
		// record left at its sixth spent every first try at once: no chain ever while it stands, the mail looked at by hooks alone (round 10 F7's state).
		const t = toldOf(o)
		if (!t) alarmUnrecorded(line, `${detail}${planOf(0)}`, o)
		const more = retryLater(false, o, true)
		say(`${head}: nothing opens it until it can.${t ? ` The owner and the leader were told of this mail at ${hhmm(Date.parse(t))} (.comm/wake/notified.jsonl): not again before ${hhmm(Date.parse(t) + spanMs())}.` : ""}${more}`); process.exit(0)
	}
	// A RETRY OF ITS CHAIN: on, silent - and at its SPENT try it always tells (once per chain; chains are one at a time)
	const more = retryLater(false, o)
	if (chainN >= RETRIES) alarmUnrecorded(line, `${detail}${more}`, o)
	say(`${head}: nothing opens it until it can.${more}`); process.exit(0)
}
if (!dryRun && !agentLock.ok) { say(`another reopening of it is under way.${UNIT ? retryLater(false) : ""}`); process.exit(0) }
// its own end: an arm below writes it again (1a F10: every exit of a fired run left an `until` in the past)
if (UNIT && !dryRun && (readRec().gathering || {}).unit === UNIT) note({ gathering: null })

/**
 * THE OWNER AND THE LEADER. Once per mail waiting: `told_for` is the oldest message that asks, so more mail behind it is silent, and once that one
 * has been read (opened here, by hand, or by anyone) the next refusal is a new one. A flag cleared only on an opening HERE went silent for good after a hand opened it.
 * ONE ALARM FOR A BURST: a refusal notes what it would say, one teller gathers the others until they stop coming, then one line to the owner and one bell to the leader at one file.
 * Each channel keeps its own account: a send that failed is tried again at this agent's next try, and the owner is not alarmed a second time for it.
 * The teller looks again after letting go: a refusal notes itself BEFORE it tries the lock, so either this look sees it, or that try finds the lock free.
 * A teller killed leaves `pending_tell` for the next try of anybody's. Two agents' records are merged here unlocked: a lost update needs both within a millisecond, and costs one alarm or one opening.
 */
// THE BURST is the oldest mail that asks ANEW: newer than a close forced over mail, and than the mail an opening was spent on. The gather's
// clock and the tell's key, both (round 2 F3: the tell kept the leftover's key, and a refusal for new mail behind it told nobody).
function closedOf() { try { return JSON.parse(readFileSync(join(root, ".comm", "close", `${agent}.json`), "utf8")) } catch { return null } }
function oldestAnew(asks) {
	const c = closedOf(), since = [c && c.forced ? String(c.at) : "", String(readRec().tried || "")].reduce((a, b) => (b > a ? b : a))
	return asks.find((m) => m.ts > since) || asks[0]
}
const pendingRecs = () => { let n = []; try { n = readdirSync(dir).filter((f) => f.endsWith(".json")) } catch {} return n.map((f) => readRec(f.slice(0, -5))).filter((r) => r.pending_tell) }
// a pending tell, as one: its agent, its mail and when it was noted - what sendPending returns of what it sent
const tellOf = (r) => `${r.agent} ${r.pending_tell.for} ${r.pending_tell.at}`
function sendPending() {
	for (const t0 = Date.now(); Date.now() - t0 < 60_000; nap(100)) {
		const last = Math.max(0, ...pendingRecs().map((r) => Date.parse(r.pending_tell.at)))
		if (Date.now() - last >= TELL_MS) break
	}
	const recs = pendingRecs()
	if (!recs.length || gone()) return []
	const names = recs.map((r) => r.agent), head = recs[0].pending_tell.line
	const fresh = recs.filter((r) => r.owner_for !== r.pending_tell.for)
	if (fresh.length) wake.notifyOwner(root, cfg, fresh.map((r) => r.agent).join(", "), `réouverture : ${fresh[0].pending_tell.line}`)
	const file = join(dir, "refused.md"), from = names.find((a) => a !== cfg.leader)
	let leaderTold = !from
	try {
		writeWhole(file, `# Not reopened (${new Date().toISOString()})\n\n${[...recs.map((r) => `## ${r.agent}\n\n${r.pending_tell.detail}\n\nRecord: .comm/reopen/${r.agent}.json`), ...standing(names)].join("\n\n")}\n\nA closed agent takes its waiting mail at its next start, one that is up at the end of its turn. Later hooks try again unless the record says it was opened once already for this mail.\n`)
		if (from) {
			// from the root, signed: an agent whose folder is gone is one of the reasons this is sent (a cwd that does not exist ran nothing, and only the owner heard)
			const s = spawnSync(process.execPath, [join(HERE, "comm.mjs"), "send", cfg.leader, "--from", from, "--kind", "blocked", "--ref", relative(join(root, cfg.agents[from] ?? "."), file), "--note", `reopen of ${names.join(", ")}: ${head}`.slice(0, 200)],
				{ cwd: root, encoding: "utf8", timeout: 5000, env: { ...process.env, CLAUDE_COMM_AGENT: cfg.leader } })
			leaderTold = s.status === 0
			if (leaderTold) spawnSync(process.execPath, [join(HERE, "wake.mjs"), "--root", root, "--agent", cfg.leader], { cwd: root, stdio: "ignore", timeout: 10_000 })
		}
	} catch {}
	for (const r of recs) { const k = r.pending_tell.for
		note({ owner_for: k, leader_for: leaderTold ? k : null, told_for: leaderTold ? k : null, told_at: new Date().toISOString(), told: r.pending_tell.line, leader_told: leaderTold, pending_tell: null }, r.agent) }
	return recs.map(tellOf)
}
function tell(line, detail, covered = null) {
	if (dryRun) return
	// this process has done what it came for: the close that frees room while this gathers must find the agent free (it found "under way", and nothing looked again)
	if (agentLock.release) agentLock.release()
	const first = oldestAnew(team.asksFor(root, agent) || [])
	// the burst's oldest mail; an inbox that cannot be read has none, so the day's key (UTC): each tell rings the leader, and by the hour one folder left shut could wake it ten times in a night.
	// AFTER AN OPENING, the mail it was for: `tried` is written by then, and the burst's oldest is mail that came during the start wait - keyed on it, a
	// later refusal for that mail was told to nobody (round 3 F2)
	const key = covered || (first ? (first.id || first.ts) : `no-mail-${Math.floor(Date.now() / 86_400_000)}`)
	if (readRec().told_for === key) return
	note({ pending_tell: { line, detail, for: key, at: new Date().toISOString() } })
	for (;;) {
		const t = team.takeLock(join(dir, "tell.lock"), { waitMs: 0 })
		// A TELL LOCK THAT CANNOT BE TAKEN is no other teller (round 6 F8, measured: a directory left at tell.lock silenced every alarm of the project,
		// its pending_tell left): told without it, never by nobody - once per teller that reads the pending records before the first has noted them
		// (round 7 F4: no bound but the tellers' timing, 2 alarms of 3 tellers measured)
		if (!t.ok && t.why) { say(`its tell lock cannot be taken (${t.why}): told without it`); sendPending(); return }
		if (!t.ok) return
		const sent = sendPending()
		t.release()
		const left = pendingRecs()
		if (!left.length || gone()) return
		// ITS OWN BOUND: nothing pending but what it just sent - their records could not be written (round 9 F1, measured: `.comm/reopen` turned
		// read-only mid-tell kept pending_tell, and this loop told the owner 1 592 times in 8 s). Whatever else holds it, this does. Said untruly in one
		// race, named (round 10 F1(b)): another run's stale note resurrecting a pending tell in the same milliseconds fires it with the record writable.
		if (left.every((r) => sent.includes(tellOf(r)))) { say("its record cannot be written: told once"); return }
	}
}

const asks = team.asksFor(root, agent)
if (asks === null) {
	// `asksFor` answers null without the code: asked again for it, for the person who must fix the folder
	let code = "it reads again now"
	try { readdirSync(join(root, ".comm", "inbox", agent)) } catch (e) { code = e.code }
	tell("sa boîte de réception n'a pas pu être lue", `Its inbox .comm/inbox/${agent} could not be read (${code}), so nobody can say whether mail waits. Nothing is delivered from it until it can be read again.`)
	say("its inbox could not be read"); process.exit(0)
}
if (!asks.length) { say("nothing waiting for it asks anything (an fyi asks nothing)"); process.exit(0) }
const newest = asks[asks.length - 1].ts

// A CLOSE FORCED OVER THIS MAIL stands: `at` is when, and only what came after asks anew.
const closed = closedOf()
if (closed && closed.forced && closed.at >= newest) { say(`a close was forced over this mail at ${closed.at}${closed.by ? ` by ${closed.by}` : ""}: it stands until newer mail`); process.exit(0) }

// ONCE.
const rec = readRec()
if (rec.tried && rec.tried >= newest) {
	const why = `it was opened at ${rec.opened_at} for this very mail and is closed again with the mail unread`
	// keyed on the mail the opening was for, as its own tell was (round 4 F2: behind a leftover the box's oldest is another mail, and it alarmed twice)
	// A RECORD FROM BEFORE round 4 has no `opened_for`: its died tell's `told_for` is that opening's (the opening's note cleared it), so the upgrade alarms no second time (round 5 F4)
	tell(`rouvert une fois pour ce courrier, et de nouveau fermé sans l'avoir lu`, `${why}. It is not opened again for this mail: a session that dies at its start would otherwise take a boot at every hook. Newer mail opens it again, or a person does.`, rec.opened_for || rec.told_for || null)
	say(`${why}: not again`)
	process.exit(0)
}
// not for a timer's run: it IS the try scheduled, and it exiting here left nobody to try again (1a F1)
if (!dryRun && !ARGV.includes("--now") && !UNIT && rec.refused_at && Date.now() - Date.parse(rec.refused_at) < RETRY_MS) { say(`refused ${Math.round((Date.now() - Date.parse(rec.refused_at)) / 1000)} s ago: the next try is a later hook's`); process.exit(0) }

function running(st) { return !!st && st.agents[agent].pids.length > 0 }
if (running(team.liveState(root))) { say("already running"); process.exit(0) }

// A SOCKET IS LIVE WHEN A KITTY ANSWERS ON IT. Its kitty closed while a timer waited, kitten would fail on it and another may answer. Not its file:
// a kitty killed leaves it, and a `tcp:` or an abstract `@` one has none - this dropped them, on every path, gather or not (a regression: both reviews).
function liveSock(v, kit = "") {
	const s = String(v || "").replace(/^\//, "unix:/")
	return s && spawnSync(join(kit, "kitten"), ["@", "--to", s, "ls"], { stdio: "ignore", timeout: KITTEN_MS }).status === 0 ? s : null
}
/**
 * "ANY KITTY", WHEN NONE IS AMBIENT (review of the private bench, 2026-12-08, S3). The first socket `wake.windows()` listed was taken - and a
 * test suite's PRIVATE kitty (its bench, `FINDINGS.md#private-bench`) is a socket in the same /tmp, listed in Node's BYTE order of the names
 * (`readdirSync` sorts; not the kernel's newest-first, corrected 12-08): whenever a bench's pid string sorted first - or, whatever the order, the
 * bench was the only live kitty - a real agent reopened while a suite ran would open as a window of the suite's kitty, in its cgroup and its temp
 * registry, and die with the suite. Not seen on a real agent: what A132's fixture showed is the launch going to the bench's socket through a fake
 * kitten (ram-4's `first-socket` and `no-mark` mutants).
 * So: a kitty whose own environment holds CLAUDE_COMM_BENCH=1 (set at its spawn, read from /proc, gone with no window to lose it) is never
 * taken; among the others the one whose process STARTED FIRST is (stat field 22 - the owner's session kitty, not a newer helper), never
 * the directory's order. A pid whose stat or environ cannot be read sorts AFTER every readable one: it is not skipped, and it is not trusted.
 * NAMED, NOT BUILT (the second review, C4): when the owner's kitty is the NEWEST (restarted after an oomd kill) the oldest unmarked OTHER kitty is taken
 * - a lingering bench of a pre-mark build, an unmarked probe kitty, another tool's. The better rule is the kitty whose tree holds a live session of
 * this project, then oldest-unmarked. The mark is armed by A132's "only the bench" leg; the sort has NO leg of its own (the "other one" leg lists one unmarked kitty, the mark covers it).
 */
function anyKitty() {
	const socks = [...new Set(wake.windows().map((w) => w.sock))]
	const facts = socks.map((s, i) => {
		const pid = Number((/^\/tmp\/kitty-(\d+)$/.exec(s) || [])[1])
		let bench = false, start = Infinity
		try { bench = readFileSync(`/proc/${pid}/environ`, "utf8").split("\0").includes("CLAUDE_COMM_BENCH=1") } catch {}
		try { const t = readFileSync(`/proc/${pid}/stat`, "utf8"); start = Number(t.slice(t.lastIndexOf(")") + 2).split(" ")[19]) || Infinity } catch {}
		return { s, i, bench, start }
	})
	return facts.filter((f) => !f.bench).sort((a, b) => (a.start === b.start ? a.i - b.i : a.start < b.start ? -1 : 1))[0]?.s || null
}
function hhmm(t) { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` }

/**
 * THE GATHER (work's 115; config.mjs gatherOf). Until the oldest mail that asks has `gatherMs`, nothing opens, and the end is a SYSTEMD --USER TIMER's:
 * at night nobody's hook comes. Measured 11-29 before building (`FINDINGS.md#reopen-gather`): it holds no process while it waits (a node waiter
 * is 53 MB); systemd batches timers to the minute, so AccuracySec=1s; and a unit has systemd's PATH, which has neither kitten nor claude - a real
 * timer refused `kitten @ launch failed (ENOENT)`, the same one given this hook's PATH opened a real window whose session started in 889 ms.
 * So the unit carries this PATH, kitten's folder first if found, and this kitty's socket if it is still there.
 * NAMED BY THE OLDEST MAIL, not only the agent: a unit that has fired is still loaded while its service runs, and refused a timer of its own name
 * (measured), so a run that must wait for a NEWER mail - the one it was armed for read meanwhile - could not arm it. One timer per mail that
 * starts a gather; the name taken is the "already armed" (a refusal costs 10 ms); a stale one fires into a run that finds nothing to do.
 * A FIRED RUN THAT MUST WAIT AGAIN FOR THE SAME MAIL (its "gatherMs" raised meanwhile, a clock stepped back) would meet its own name, read the
 * refusal as "already armed", and leave nobody to end the gather: the unit is told its name, and a run inside it arms under another.
 * NO TIMER TO BE HAD (no systemd, no user bus): it opens at once, as before the gather. A gather with nobody to end it would hold mail till a hook.
 * 4 HEX OF THE PROJECT'S PATH in the name: a copy of a tree (a frozen one, for a review) has the same basename and the same mail ids, and its gather
 * would read the original's timer as its own (1b F11), and its --root the PHYSICAL path: a link removed or retargeted later fired into another tree
 * (round 4 F8). NO ${VAR} EXPANSION: systemd >= 254 expands it in the command line (measured on 259, a
 * `${HOME}` became the path), so a project path holding one failed every run; an older systemd refuses the flag, and the arm failing opens at once.
 */
function part(s) { return String(s).replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 48) }
function unitOf(oldest) { return `${UNIT_BASE}${String(oldest.id || oldest.ts).replace(/[^A-Za-z0-9]/g, "").slice(-6)}` }
// systemd's answer: armed, or "already" - the name is live, refused as the real one refuses (measured, 259) - or why it failed
function armed(r, unit, more = {}) {
	if (r.status === 0) return { ok: true, unit, armed: true, ...more }
	if (/already loaded|already exists/.test(String(r.stderr || ""))) return { ok: true, unit, armed: false, ...more }
	return { ok: false, why: failedWhy("systemd-run", r) }
}
// ended by a signal (a kill, an OOM), `status` is null: said by its name, not "exit null" (round 11 F9)
function failedWhy(tool, r) { const err = String(r.stderr || "").trim(); return `${tool} ${r.error ? r.error.code : r.signal ? `ended by ${r.signal}` : `exit ${r.status}`}${err ? `: ${err.split("\n")[0].slice(0, 160)}` : ""}` }
/**
 * THE CHAIN'S OWN UNITS ARE ITS DEDUP (round 11: the lease deleted - two systemd states that had to agree, and round 10's four design findings
 * where they did not). The burst's units LISTED, read-only: a retry `<unit>-xxxxx` live - its timer waiting or running, or its service activating
 * or active (a try running) - this run's own excluded: a chain under way, whoever began it (a first try, a gather's end, a refusal at the caps or
 * the launch lock); a gather's re-armed end has that name too, a first try about to run: under way, rightly. And the base `<unit>`, the hook's
 * first try, for the dry run. Measured on 259 before building (exchange/round11/probe-listing.out): a pending timer `loaded active waiting` (its
 * service `inactive dead`), a fired one `active running` with its service `active running`, collected within 3 s of its end, success or failure;
 * a pattern matching nothing exits 0 with no line, a dead bus exits 1. So EMPTY and FAILED are told apart - by the exit code, and a listing ended
 * by a signal (`status` null) is FAILED too. A TIMER RUNNING COUNTS ALONE (round 11 F5, measured on 259: fired while its service's start job
 * waits, the timer is `active running` and its service `inactive dead`, job `start`: neither row counted, and a lister saw no chain). AND NO
 * COLOURS (round 11 F2, measured on 259): with SYSTEMD_COLORS in the environment - a unit inherits its manager's, which a login's
 * `import-environment` fills from a shell - the last row of the services is underlined, its escapes glued to the name, and a running retry alone
 * read as no chain. So the listing is spawned with SYSTEMD_COLORS=0 (SYSTEMD_URLIFY=1 leaves the names plain: measured, 12-02).
 * { ok: true, unit: a chain's or "", base: the first try's or "" }, or { ok: false, why }.
 */
function chainOf(o) {
	const u = unitOf(o), s = spawnSync("systemctl", ["--user", "list-units", "--all", "--plain", "--no-legend", `${u}*`], { encoding: "utf8", timeout: SYSTEMD_MS, env: { ...process.env, SYSTEMD_COLORS: "0" } })
	if (s.status !== 0) return { ok: false, why: failedWhy("systemctl", s) }
	let unit = "", base = ""
	for (const l of String(s.stdout).split("\n")) {
		const [n = "", , act, sub] = l.trim().split(/\s+/), m = /^(.+)\.(timer|service)$/.exec(n)
		if (!m || m[1] === UNIT || !(m[2] === "timer" ? act === "active" && (sub === "waiting" || sub === "running") : act === "active" || act === "activating")) continue
		if (m[1] === u) base = u
		else if (/^-[0-9a-z]{5}$/.test(m[1].slice(u.length)) && m[1].startsWith(u)) unit = unit || m[1]
	}
	return { ok: true, unit, base }
}
// THE TELL'S OWN DEDUP (round 10 F1): notifyOwner's record of each owner line, in .comm/wake - another folder than the one that cannot be taken -
// for THIS agent and THIS burst within a chain's span: when, else "" (none, or the file absent or unreadable: it tells)
// A "RUNNING" LINE ALONE HOLDS ONLY AS LONG AS ITS COMMAND CAN RUN (round 13 F1, measured: a first try killed inside its notify command left the
// line written before it, and the next first tries read it as told for the span - nobody told for 68 min, the record saying they were). Written
// before the command (round 12 F4) so that a first try reading inside that command tells nobody; the command's outcome line, the same `at`,
// holds the span by itself, so a "running" line holds only within the command's bound (notifyOwner's spawnSync timeout) and a margin for a run
// slowed or stalled around it, EITHER SIDE of its `at`: a clock set back does not stretch it. Past that, nobody was told, and the try tells -
// as round 12 did. Two runs at one `at`: told if either ended. A line of an older bus (no "running") holds the span, as it did. (RUNNING_MS.)
function toldOf(o) {
	const k = String(o.id || o.ts)
	let t = ""
	try { for (const l of readFileSync(join(root, ".comm", "wake", "notified.jsonl"), "utf8").split("\n")) { try { const r = JSON.parse(l), age = Date.now() - Date.parse(r.at); if (r.agent === agent && r.burst === k && (r.answered === "running" ? Math.abs(age) < RUNNING_MS : age < spanMs())) t = r.at } catch {} } } catch {}
	return t
}
function arm(ms, oldest, again = false, tryTag = "") {
	let unit = unitOf(oldest)
	if (again || UNIT === unit) unit = `${unit}-${Date.now().toString(36).slice(-5)}`
	const PATHS = (process.env.PATH || "").split(delimiter).filter(Boolean)
	const kit = [...PATHS, join(homedir(), ".local", "kitty.app", "bin"), "/usr/local/bin", "/usr/bin"].find((p) => existsSync(join(p, "kitten")))
	const path = [...new Set([dirname(process.execPath), ...(kit ? [kit] : []), ...PATHS])].join(delimiter), sock = liveSock(process.env.KITTY_LISTEN_ON, kit)
	const r = spawnSync("systemd-run", ["--user", `--unit=${unit}`, `--on-active=${Math.max(1000, Math.ceil(ms))}ms`, "--timer-property=AccuracySec=1s", "--collect", "--quiet", "--expand-environment=no",
		`--setenv=PATH=${path}`, `--setenv=COMM_REOPEN_UNIT=${unit}`, ...(tryTag ? [`--setenv=COMM_REOPEN_TRY=${tryTag}`] : []), ...(sock ? [`--setenv=KITTY_LISTEN_ON=${sock}`] : []),
		process.execPath, fileURLToPath(import.meta.url), agent, "--root", PHYS], { encoding: "utf8", timeout: SYSTEMD_MS })
	return armed(r, unit, { kitten: !!kit })
}
const g = gatherOf(cfg, agent), urgent = asks.find((m) => g.now.includes(m.kind))
// A THRESHOLD THAT REFUSES ALREADY: no gather, the refusal now, while hooks still come (round 3 F3: it gathered 20 min, was refused at its timer, and
// retried six times before any reset). The same rule as no reading: a gather needs a reading that lets it open.
const gateNow = g.ms > 0 && !urgent && g.usage ? usageNow() : { ok: true }
if (!gateNow.ok) say(`no gather: ${gateNow.why}: it tries now`)
if (g.ms > 0 && urgent) say(`no gather: a ${urgent.kind} from ${urgent.from} waits, and "now" opens it at once with the rest`)
// an agent of another program is refused below, at once: nothing to gather for a window that will not open
const program = programFor(cfg, agent)
if (g.ms > 0 && !urgent && gateNow.ok && program === "claude") {
	// THE CLOCK is the oldest mail that asks ANEW: one a forced close stood over, or an opening was spent on, starts no burst
	// (both reviews: behind a 2 h old one, a new mail opened at once, and the next one 3 min later opened it again)
	const oldest = oldestAnew(asks), age = Date.now() - Date.parse(oldest.ts)
	// UNDER A THRESHOLD IT ENDS WHILE THE READING HOLDS: fresh (one 15 min old at the mail was 35 min old at a 20-min end, and refused, at night:
	// 1b F2), and from before no reset of a window with a threshold (round 2 F2: a gather across the week's reset was refused at its end, where the
	// same mail opened at the hook). No reading, one too old already, a reset within 2 min: no gather, and the try is now, while hooks still come.
	const reading = g.usage ? usage.read() : null, W = { session: "five_hour", week: "seven_day" }
	const fresh = reading ? reading.at + usage.MAX_AGE_MS - 120_000 : 0
	const resets = reading ? Object.keys(usage.thresholdsFor(cfg.usage, agent)).map((k) => (reading[W[k]] || {}).resets_at).filter((t) => Number.isFinite(t) && t > 0).map((t) => t * 1000 - 120_000) : []
	const holds = g.usage ? Math.min(fresh, ...resets) : Infinity
	const end = Math.min(Date.parse(oldest.ts) + g.ms, holds), left = end - Date.now()
	if (age < g.ms && !(left > 0)) say(`no gather: the usage reading ${!reading ? "is missing" : holds === fresh ? `would be over ${usage.MAX_AGE_MS / 60_000} min old by its end` : `is from before its window's reset at ${hhmm(holds + 120_000)}`}, and a reopening needs one that holds: it tries now`)
	// an undatable mail is no reason to wait: NaN is not over anything, so it opens as before
	if (left > 0) {
		const span = (ms) => ms < 120_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`
		const why = `the oldest asking mail (${oldest.kind}, from ${oldest.from}) is ${span(Math.max(0, age))} old, gatherMs ${span(g.ms)}${end < Date.parse(oldest.ts) + g.ms ? ", ended while the usage reading holds" : ""}, ${asks.length} waiting${g.now.length ? `; a ${g.now.join(" or ")} opens it at once` : ""}`
		// and what the run at its end would meet: the project's launch lock (round 7 F5, measured: "would open it at" where that run said EACCES)
		// and what follows: that run is a unit's, and a unit's refusal arms the chain (round 8 F10: this said "a later hook looks again")
		if (dryRun) { const lf = team.lockFault(join(root, ".comm", "launch.lock")); say(`would open it at ${hhmm(end)}, a systemd --user timer ending the gather (none to be had, it opens now): ${why}${lf ? `; and it would then be refused: the project's launch lock cannot be taken (${lf}): a timer tries again, ${RETRIES} times, then a later hook` : ""}`); process.exit(0) }
		// THIS TREE'S OWN TIMER only: a copied tree carries the record, read the original's timer as armed, and would have stopped it (round 2 F5)
		const key = oldest.id || oldest.ts, gat = rec.gathering && rec.gathering.for === key && String(rec.gathering.unit).startsWith(UNIT_BASE) ? rec.gathering : null, until = gat ? Date.parse(gat.until) : NaN
		// A HOOK DURING THE GATHER of this mail: its timer is armed, nothing to ask systemd (1b F10: every hook of every session was a node and a
		// systemd-run). A timer lost (a logout) costs nothing more: the first hook after its end finds the mail old enough, and opens.
		if (!UNIT && until > Date.now() && until <= end + 1000) { say(`gathering until ${hhmm(until)} (${why}): timer ${gat.unit} already armed`); process.exit(0) }
		// ONE ENDING LATER than this end ("gatherMs" lowered, a threshold added): stopped, and armed again under another name (1a F5: 9 min late)
		const later = until > end + 1000
		if (later) spawnSync("systemctl", ["--user", "stop", `${gat.unit}.timer`], { stdio: "ignore", timeout: SYSTEMD_MS })
		const t = arm(left, oldest, later)
		if (t.ok) {
			note({ gathering: { for: key, until: new Date(end).toISOString(), unit: t.unit }, gather_skipped: null })
			say(`gathering until ${hhmm(end)} (${why}): timer ${t.unit} ${t.armed ? "armed" : "already armed"}${later ? `, the one ending at ${hhmm(until)} stopped` : ""}${t.kitten ? "" : " - and no kitten found on PATH or in ~/.local/kitty.app/bin: its opening will fail, and say so"}`)
			process.exit(0)
		}
		note({ gathering: null, gather_skipped: `${t.why} at ${new Date().toISOString()}` })
		say(`no timer to end the gather (${t.why}): it opens now`)
	}
}

/**
 * A TIMER'S RUN REFUSED TRIES AGAIN BY TIMER. A hook's refusal waits for a later hook, as hooks are coming (but at a lock it cannot TAKE: armChain);
 * a timer's run is where the gather put
 * the try so that hooks may have stopped, and room comes back with no close (memory freed, a window shut by hand). Round 2 F1, measured: refused
 * at the caps, room back, nothing looked; the leader's turn the alarm caused ended inside the retry wait, and its hook's run was that wait's.
 * BOUNDED AND RECORDED: retryMs (1 min at least: room is not freed in seconds), doubling, an hour at most between two, 6 tries (63 min with the default),
 * `retry` in the record for the burst's mail; an opening clears it, a NEW BURST starts again at one (more mail behind an unopened one keeps its count).
 * Then a later hook, or a close, looks: the first tell to the LEADER says when the last try is (round 3 F4: told once, the spent chain was said only to
 * the journal). THE COUNT RIDES IN THE UNIT (COMM_REOPEN_TRY), so the bound holds with no write; the record's, written only under the agent lock, can
 * only raise it (round 4 F1, F5). `locked` false: the run that waited in vain for that lock writes nothing of this agent's. `o0`: the burst, given
 * where the inbox cannot be read ({ id: "inbox" }); `fresh`: a first try at a lock it cannot take, whose listing found no chain - its count is 0.
 */
function retryLater(locked = true, o0 = null, fresh = false) {
	if (!UNIT || dryRun) return ""
	const a = o0 ? [] : team.asksFor(root, agent) || [], o = o0 || (a.length ? oldestAnew(a) : null)
	if (!o) return ""
	const key = o.id || o.ts, h = keyHash(o), r0 = readRec().retry
	const was = (v) => (Number.isInteger(v) && v >= 0 ? v : -1)
	const n = fresh ? 0 : 1 + Math.max(r0 && r0.for === key ? was(r0.n) : -1, TRY && TRY.h === h ? TRY.n : -1)
	chainN = n
	if (n >= RETRIES) return ` No timer tries again: ${RETRIES} tries spent; a later hook or a close looks.`
	const ms = stepMs(n), t = arm(ms, o, true, `${h}:${n}`)
	if (!t.ok) return ` No timer to try again (${t.why}): a later hook or a close looks.`
	if (locked) note({ retry: { for: key, n, unit: t.unit, at: new Date(Date.now() + ms).toISOString() } })
	return planOf(n)
}

const d = cfg.reopen[agent] || {}
const argv = [join(HERE, "launch.mjs"), agent, "--reopen", "--model", String(d.model), "--effort", String(d.effort), "--prompt", String(d.say), "--os-window", "--minimized"]
// A timer's run has no kitty around it, and this may have outlived its hook's session: any kitty of this user's will do, the window is minimized.
const env = { ...process.env }, sock = liveSock(env.KITTY_LISTEN_ON)
if (sock) env.KITTY_LISTEN_ON = sock
else { const s = anyKitty(); if (s) env.KITTY_LISTEN_ON = `unix:${s}`; else delete env.KITTY_LISTEN_ON }

// The project's lock goes before anybody is told: a teller gathers for seconds, and the next in the queue is what it is gathering.
let lock = null
const letGo = () => { if (lock && lock.release) lock.release(); lock = null }
/**
 * AT ITS THRESHOLD, OR NO READING TO SAY: the leader's box alone, an fyi at a file, once per `key` (usage.mjs gate). Not the owner, not an alarm: nothing is broken, the next hook
 * after the reset opens it, and in a project what reaches its owner may go through its leader (work, 11-09). NOT RUNG: waking an idle leader is a turn, spent at its threshold of all
 * moments; the fyi is there at its next turn. By an exclusive create, as usage.mjs: two hooks ending together must not both tell, and a send that failed is tried again at the next
 * refusal. The file lists every agent refused for this whose mail still waits, so one fyi covers the others. A declared leader has nobody above it but its owner, told the same way.
 */
function refuseUsage(u) {
	letGo()
	note({ refused: u.why, refused_at: new Date().toISOString(), usage_refused: true })
	const more = retryLater()
	say(`refused: ${u.why}${more}`)
	if (agentLock.release) agentLock.release()
	const file = join(dir, "usage.md"), told = join(dir, `.told-usage-${u.key}`)
	try {
		let names = []
		try { names = readdirSync(dir).filter((f) => f.endsWith(".json")) } catch {}
		const recs = names.map((f) => readRec(f.slice(0, -5))).filter((r) => r.usage_refused && (team.asksFor(root, r.agent) || []).length)
		writeFileSync(file, `# Not reopened: usage (${new Date().toISOString()})\n\n${recs.map((r) => `- **${r.agent}**: ${r.refused} (${r.refused_at})`).join("\n")}\n\n${u.next}\n\nThe mail waits in each inbox. Later hooks try again, and open it once this no longer holds.${more}\n`)
		writeFileSync(told, "", { flag: "wx" })
		if (agent === cfg.leader) wake.notifyOwner(root, cfg, agent, `réouverture : ${u.why}`)
		else {
			const s = spawnSync(process.execPath, [join(HERE, "comm.mjs"), "send", cfg.leader, "--from", agent, "--kind", "fyi", "--ref", relative(join(root, cfg.agents[agent] ?? "."), file), "--note", `reopen of ${agent}: ${u.why}`.slice(0, 200)],
				{ cwd: root, encoding: "utf8", timeout: 5000, env: { ...process.env, CLAUDE_COMM_AGENT: cfg.leader } })
			if (s.status !== 0) rmSync(told, { force: true })
		}
	} catch {}
	process.exit(1)
}
const refuse = (why) => {
	const u = usageNow()
	if (!u.ok) refuseUsage(u)   // launch.mjs read it after the look below, and it had moved
	letGo()
	note({ refused: why, refused_at: new Date().toISOString(), usage_refused: false })
	const more = retryLater()
	tell(reason(why).slice(0, 300), `${why}${more}`)
	say(`refused: ${why}${more}`)
	process.exit(1)
}
const clean = (r) => String(r.stderr || "").replace(/^✗ /, "").trim() || (r.error ? r.error.code : `launch.mjs exit ${r.status}`)
// IT IS UP: launch.mjs's A17 sentence and no other. "cannot ask 'comm who' whether 'x' is already running" holds the same words, and read as that one,
// a reopening whose `comm who` failed ended in silence: its mail waiting, nobody told (12-25).
const isUp = (why) => why.split("\n").some((l) => l.replace(/^✗ /, "").startsWith(`'${agent}' is already running`))
// launch.mjs refuses it too: said here in this tool's words, and told as any refusal
if (program !== "claude") {
	const why = program
		? `'${agent}' was not reopened: it runs on codex ("program" in .comm/config.json), which is not supported yet, and its mail waits in its inbox.`
		: `'${agent}' was not reopened: its "program" in .comm/config.json cannot be read (node .comm/bin/config.mjs says why), and its mail waits in its inbox.`
	if (dryRun) { say(`would be refused: ${why}`); process.exit(0) }
	refuse(why)
}
if (!dryRun) { const u = usageNow(); if (!u.ok) refuseUsage(u) }
// launch.mjs's own refusals, every one of them, before queueing: --print refuses exactly as the launch does (A53). A17 is the mechanism working: whoever opened it first has it.
const checked = spawnSync(process.execPath, [...argv, "--print"], { cwd: root, encoding: "utf8", timeout: 30_000, env })
// AND THE PROJECT'S LAUNCH LOCK, which the run takes past this point (round 6 F4, measured: `.comm` unwritable, the dry run said "would open it now"
// where the run said EACCES - `--print` takes no lock)
const launchFault = dryRun && checked.status === 0 ? team.lockFault(join(root, ".comm", "launch.lock")) : null
if (dryRun) { say(checked.status !== 0 ? `would be refused: ${clean(checked)}` : launchFault ? `would be refused: the project's launch lock cannot be taken (${launchFault}): a later hook looks again` : `would open it now, for ${asks.length} message(s), the newest ${newest}`); process.exit(0) }
if (checked.status !== 0) {
	if (isUp(clean(checked))) { say("already running"); process.exit(0) }
	refuse(clean(checked))
}

// THE PROJECT'S LOCK, past the launch (launch.mjs borrows it). A long queue is no refusal of this agent's, but somebody must hear of a lock held for 10 min: something is stuck.
const got = team.takeLock(join(root, ".comm", "launch.lock"), { waitMs: LOCK_MS })
if (!got.ok && got.why) {
	// NOT HELD, UNWRITABLE: it said "held for 10 min" of a lock nobody held, at once (round 5 F2, by reading)
	const more = retryLater()
	tell(`le verrou de lancement du projet ne peut pas être pris (${got.why})`, `The project's launch lock cannot be taken (${got.why}): no launch here can read its caps as one step until it can. A later hook looks again.${more}`)
	say(`the project's launch lock cannot be taken (${got.why}): a later hook looks again.${more}`)
	process.exit(0)
}
if (!got.ok) {
	const by = got.holder ? ` (pid ${got.holder.pid})` : "", mins = Math.round(LOCK_MS / 60_000), more = retryLater()
	tell(`le verrou de lancement du projet reste pris depuis ${mins} min${by}`, `The project's launch lock has been held for ${mins} min${by}: every launch here waits behind it. A later hook looks again.${more}`)
	say(`the project's launch lock stayed held: a later hook looks again.${more}`)
	process.exit(0)
}
lock = got
// Read again under it: the wait may have been long, and somebody may have opened it, or it may have read its mail.
if (running(team.liveState(root))) { say("already running"); process.exit(0) }
const now = team.asksFor(root, agent)
if (!now || !now.length) { say("its mail has gone meanwhile"); process.exit(0) }
const covers = now[now.length - 1].ts, openedFor = (() => { const o = oldestAnew(now); return o.id || o.ts })()
// and ONCE again: the newer mail read by hand meanwhile, what is left is mail an opening was spent on (round 4, by reading)
if ((readRec().tried || "") >= covers) { say(`its newer mail has gone meanwhile, and it was opened once already for the rest: not again`); process.exit(0) }

const r = spawnSync(process.execPath, argv, { cwd: root, encoding: "utf8", timeout: 60_000, env })
const why = clean(r)
// kitty answered and the window cannot be found, or no id came back: a session that went out and is perhaps not there.
// That is an opening spent, not a refusal: retried, a crash at start would open a window at every hook of every agent.
// A kitty that answered past launch.mjs's 15 s may have opened it all the same: the same, and the look below finds out.
const wentOut = /no such window is there|returned no window id|ETIMEDOUT/.test(why)
if (r.status !== 0 && !wentOut) {
	if (isUp(why)) { say("already running"); process.exit(0) }
	refuse(why)
}
const window = Number((`${r.stdout}${r.stderr}`.match(/window:? (\d+)/) || [])[1]) || null
note({ tried: covers, opened_for: openedFor, opened_at: new Date().toISOString(), window, refused: null, refused_at: null, usage_refused: false, told_for: null, owner_for: null, leader_for: null, told_at: null, told: null, pending_tell: null, started: null, gathering: null, retry: null })

// THE EFFECT: its own start ran (the registry has it) or its mail has left the box. Not the window: `kitten @ launch` has answered
// for a session at its trust dialog, whose default is "No, exit" (A88). Then the room it takes, before the lock goes on to the next.
const t0 = Date.now()
let pid = 0, started = false
for (; Date.now() - t0 < START_MS && !started; nap(200)) {
	if (gone()) process.exit(0)
	const st = team.liveState(root)
	pid = (st && st.agents[agent].pids[0]) || 0
	if (st && !pid && Date.now() - t0 > 3000) break   // no session in that window after 3 s: it died
	started = !!pid && (lookup(pid).ok || (() => { const left = team.asksFor(root, agent); return !!left && !left.some((m) => m.ts === covers) })())
}
if (!started) {
	const line = pid ? `fenêtre ${window} ouverte, sa session n'a pas démarré en ${Math.round(START_MS / 1000)} s (un dialogue ?)` : `fenêtre ${window} ouverte, et sa session est morte à l'instant`
	note({ started: false, gave_up_at: new Date().toISOString() })
	letGo()
	tell(line, pid ? `Window ${window} was opened and pid ${pid} is alive, but its SessionStart never ran in ${START_MS / 1000} s and its mail is still there: a dialog at its start, probably.` : `Window ${window} was opened and no session of it is alive any more. It is not opened again for this mail.`, openedFor)
	say(line)
	process.exit(1)
}
note({ started: true, started_after_ms: Date.now() - t0 })
for (const t = Date.now(); Date.now() - t < SETTLE_MS && team.turnNow(pid).state !== "busy"; nap(200)) {}
nap(Math.min(SETTLE_MS, 1000))
letGo()
// A SESSION NOTHING CAN CLOSE holds its place under the caps until a person comes (an `ls` lost right after the launch, a kitty that answered late): marked here if
// that is all it lacks, since this opened it and it is its window's own process; said if not. Read three times: one blip of `ls` is no missing mark. A session already gone needs none.
const marked = (w) => w.ok && w.win.vars.CLAUDE_COMM_LAUNCHED === agent
let found = wake.resolveWindow(pid, wake.windows())
for (let i = 0; i < 2 && !marked(found); i++) { nap(250); found = wake.resolveWindow(pid, wake.windows()) }
if (!marked(found) && found.ok && found.win.shellPid === pid) {
	spawnSync("kitten", ["@", "--to", `unix:${found.win.sock}`, "set-user-vars", "--match", `id:${found.win.id}`, `CLAUDE_COMM_LAUNCHED=${agent}`], { encoding: "utf8", timeout: 5000, env })
	found = wake.resolveWindow(pid, wake.windows())
}
const st = team.liveState(root)
if (!marked(found) && st && st.agents[agent].pids.includes(pid)) {
	note({ marked: false })
	tell(`fenêtre ${window} ouverte sans sa marque : seule une personne peut la fermer`, `Pid ${pid} is up and working, but its window carries no CLAUDE_COMM_LAUNCHED mark (${found.ok ? `window ${found.win.id}` : found.why}), so neither it nor close.mjs --agent can close it: a person must, when it is done.`, openedFor)
}
say(`opened in window ${window}, for ${now.length} message(s)`)
