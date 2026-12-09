#!/usr/bin/env node
/**
 * Claude Toolbox LEDGER — did the reboots cost us anything? A query, not a debate.
 *
 *   node bin/ledger.mjs                     the question, over every agent's log
 *   node bin/ledger.mjs --agent leader      one agent
 *   node bin/ledger.mjs --window 15         minutes after a start that count as "first minutes"
 *   node bin/ledger.mjs --json | --prove-red
 *   node bin/ledger.mjs record <event> ...  the writer (see RECORDS below)
 *   node bin/ledger.mjs record <event> --agent <a> [--session <id>] [--context <n>] [--trigger <t>] [--source <s>] [--prev-session <id>] [--quiet]
 *   node bin/ledger.mjs record <event> [--manifest-checked <n>] [--manifest-moved <a,b>] [--signal-src <s>] [--signal-age <n>] [--signal-ttl <n>] [--signal-armer <a>] [--signal-quiet <n>]
 *   node bin/ledger.mjs record <event> [--pending <n> | --pending-auto] [--ref <f>] [--authored-at <iso> | --authored-session <id> | --authored-unknown] [--found-at <iso>]
 *   A flag not listed here, a bare word past these lines, an en dash for "--": REFUSED, exit 64 (usage, R8; 2 stays UNKNOWN), nothing done (A162)
 *   node bin/ledger.mjs --root <tree>       another tree's ledger - a field's
 *
 * The `~/Dev/work` leader's charter, and the reason this file exists before the reboot
 * mechanism does: *"nobody can answer whether a rebooted session is measurably worse,
 * because there has never been a reboot. A feature with no ledger is a hobby."*
 *
 * THE QUESTION IS NOT "did the reboot save tokens". It measured its own defects and
 * found four of five authored in the FIRST THIRTEEN MINUTES of a session, at 35–42 % of
 * that session's peak context — the least-read state, not the most-crowded one. A reboot
 * manufactures more first minutes. So the question this file answers is:
 *
 *     DID THE FIFTEEN MINUTES AFTER A RESTART COST US A DEFECT?
 *
 * and it is answerable only against a control, which is why this ledger records EVERY
 * session start and not only the reboots. Cold starts accumulate from the day this ships;
 * without them the first reboot would arrive with no denominator and the query would be
 * UNKNOWN forever. (`DESIGN-autonomy.md#the-ledger` carries the reasoning.)
 *
 * ── RECORDS ────────────────────────────────────────────────────────────────────────
 * One JSON object per line, appended, in `.comm/handoff/<agent>.log` — beside the
 * handoff, in the same gitignored live-state territory. `v` is the schema version.
 *
 *   start    {v,at,event,agent,session,source,prev_session,signal,trigger,context,manifest}
 *   handoff  {v,at,event,agent,session,context,trigger,manifest,ref}
 *   defect   {v,at,event,agent,ref,authored_at,authored_session,found_at}
 *
 * Written through `record <event>`, by the hook stub and the restart tools - not by hand (A92 holds this list to the
 * code): --agent --session --source --prev-session --trigger --context --manifest-checked --manifest-moved --ref
 * --signal-src --signal-age --signal-ttl --signal-armer --signal-quiet --pending --pending-auto --authored-at
 * --authored-session --authored-unknown --found-at --quiet
 *
 * FOUR PROPERTIES THIS FILE REFUSES TO GIVE UP, each of which is a way to produce a
 * confident wrong number — this project's signature failure:
 *
 * 1. IT STORES MEASUREMENTS AND DERIVES CLASSIFICATIONS. A record carries `source`,
 *    `trigger` and `prev_session`; nothing carries "this was a reboot". Whether
 *    `/clear` even reports `source: "clear"` is UNVERIFIED (DESIGN-autonomy.md), so the
 *    rule that turns a source into an arm is one function here — correct it later and
 *    every record ever written is re-interpreted. A stored verdict would have frozen
 *    today's guess into the data.
 *
 * 2. IT SAYS UNKNOWN RATHER THAN A NUMBER. Two arms of 1 produce a percentage that
 *    reads exactly like a finding. No verdict is issued below MIN_ARM starts per arm,
 *    and MIN_ARM is not invented: it is the consumer's own "the first ten reboots".
 *
 * 3. IT SURVIVES THE WORST READING OF WHAT IT COULD NOT READ. Unattributable defects
 *    and unparseable lines are not dropped and not assumed harmless: the verdict is
 *    recomputed with all of them loaded into each arm in turn, and if that changes the
 *    answer the answer is UNKNOWN. A ledger that silently skips half its lines and
 *    prints a clean number is the failure this whole repo is built against.
 *
 * 4. IT CANNOT BE WRONG IN THE COMFORTABLE DIRECTION. The bias that would flatter the
 *    feature is misattribution by TIME: a defect recorded with only `found_at` would be
 *    charged to whichever session was running when someone noticed it, and reboots
 *    manufacture sessions — so the newest arm would collect defects it did not author.
 *    `record defect` therefore REFUSES a defect with no authored time unless the caller
 *    says `--authored-unknown` out loud, and that admission lands in property 3's pool.
 */
import { readFileSync, writeFileSync, appendFileSync, existsSync, readdirSync, statSync, mkdirSync, mkdtempSync, rmSync, utimesSync } from "node:fs"
import { join, dirname, resolve, basename } from "node:path"
import { tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { armerOf } from "./restart-signal.mjs"
import { bootId, startTimeOf } from "./session-registry.mjs"

// --help: this header's usage lines and NOTHING else - no window, no mail, no write (A92). The field's .comm/README.md is
// generated from the same lines, so the two cannot disagree (the owner, 2026-10-24: docs every user can trust are current).
if (process.argv.includes("--help")) {
	console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
		.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
	process.exit(0)
}

const ARGV = process.argv.slice(2)
const has = (f) => ARGV.includes(f)
const nowISO = () => new Date().toISOString()
// R8. `exit 2` used to mean both "UNKNOWN" and "you called me wrong", so no consumer but
// boot - which parses stdout - could tell a withheld verdict from a bad invocation. 64 is
// EX_USAGE, and it now covers the writer's I/O failures too: `record` is a human and
// field-stub interface, and it answered an ordinary misconfiguration with a Node stack
// trace and exit 1.
//   0  a verdict was issued and it is not a degradation
//   1  WORSE - a degradation is reported
//   2  UNKNOWN - the question was asked and cannot be answered yet
//  64  the call or the environment was wrong; nothing was measured
const EX_USAGE = 64
const die = (msg) => { console.error(`ledger: ${msg}`); process.exit(EX_USAGE) }
// An unknown flag REFUSES and does nothing (A162; work's letter 219: `--status --agent x` armed a relay), before any read of a session, a window or a file.
const KNOWN = new Set(["--prove-red","--json","--quiet","--pending-auto","--authored-unknown"]), VALUED = new Set(["--root","--agent","--window","--session","--context","--trigger","--manifest-checked","--manifest-moved","--source","--prev-session","--signal-src","--signal-age","--signal-ttl","--signal-armer","--signal-quiet","--pending","--ref","--authored-at","--authored-session","--found-at"])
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
const refused = refusal("ledger", ARGV, { known: KNOWN, valued: VALUED, words: ARGV[0] === "record" ? 2 : 0 })
if (refused) { process.stderr.write(refused); process.exit(EX_USAGE) }
/**
 * A flag that is PRESENT but whose value was eaten is an error, never the default.
 * `--window --json` used to leave WINDOW_MIN standing and print a rate against a window
 * nobody asked for - the comfortable answer arriving exactly when the caller mistyped.
 * Same defect class as context.mjs R6 (`--budget $UNSET` -> "NaN tokens - OK", exit 0).
 */
const opt = (f, d) => {
	const i = ARGV.indexOf(f)
	if (i < 0) return d
	const v = ARGV[i + 1]
	if (v === undefined || v.startsWith("--")) die(`${f} needs a value; the next argument is ${v === undefined ? "the end of the line" : JSON.stringify(v)}`)
	return v
}

const SCHEMA = 1
// The window the consumer's measurement points at: "four of five defects authored in the
// first thirteen minutes". 15 is that number with slack, and it is an ASSUMPTION with its
// evidence attached, not a constant of nature. --window moves it, and every report prints
// the value it used, because a rate without its window is not a number.
const WINDOW_MIN = 15
// A verdict needs this many starts in BOTH arms. Their charter: "the first ten reboots
// should each leave a marker". Ten is therefore the sample the feature was promised to
// survive, not a threshold this file picked to be able to speak sooner.
const MIN_ARM = 10
// A convention, and named as one. It decides only whether a DIFFERENCE is reported; the
// counts are printed either way and are the durable part of the record.
const ALPHA = 0.05
// The longest a restart signal may claim to stay valid. The signal carries its own
// `ttl_s` because only the armer knows whether a program or a human hand is doing the
// restarting — but the armer is also the only party with an interest in the reboot arm
// filling, so it may SHORTEN its promise and not extend it. Without this ceiling a signal
// armed with ttl_s = 10^9 turns every later start into a reboot, and the ledger would
// have no way to tell that from a real one. One hour: longer than any restart anybody has
// performed here, shorter than a working day.
const SIGNAL_TTL_MAX_S = 3600


/**
 * Where the logs live. `--root` wins (that is how a hook in a field project calls this,
 * since bin/ lives in the claude-comm checkout and the log belongs to the project); then
 * an upward search for a `.comm/`, the same convention the bus uses; then this checkout.
 */
function ledgerDir() {
	const explicit = opt("--root", null)
	if (explicit) return join(resolve(explicit), ".comm", "handoff")
	let dir = process.cwd()
	for (;;) {
		if (existsSync(join(dir, ".comm"))) return join(dir, ".comm", "handoff")
		const up = dirname(dir)
		if (up === dir) break
		dir = up
	}
	return join(dirname(dirname(fileURLToPath(import.meta.url))), ".comm", "handoff")
}

/** The project root the ledger is speaking for — `.comm/handoff/` minus its two segments. */
function rootDir() { return dirname(dirname(ledgerDir())) }

/**
 * When did anybody last sit down here? Read from the ledger's own records rather than from
 * a clock, so the covariate below counts what accumulated since the last START and not
 * since an arbitrary hour. No records yet -> null, and `pendingSince` returns null in turn:
 * the FIRST start in a project has nothing to be measured against, and inventing 0 for it
 * would put a fabricated point in the arm this whole file exists to fill.
 */
function lastStartMs(dir) {
	const rd = readRecords(dir, null)
	let newest = null
	for (const r of rd.records) {
		if (r.event !== "start") continue
		const t = Date.parse(r.at)
		if (Number.isFinite(t) && (newest === null || t > newest)) newest = t
	}
	return newest
}

// An agent name becomes a FILENAME. It arrives here from a flag rather than from message
// text (the bus's pointer-not-content rule already forbids the latter for process
// control), but a name is still the one field that leaves the JSON and touches the
// filesystem, so it is contained structurally rather than trusted.
const AGENT_OK = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const safeAgent = (a) => AGENT_OK.test(a) && !a.includes("..")

// ── the writer ─────────────────────────────────────────────────────────────────────

function parseTrigger(raw) {
	// name=value or name=value/threshold — e.g. refetch=7/5
	if (!raw) return null
	const m = /^([A-Za-z][A-Za-z0-9_-]*)=(-?[0-9.]+)(?:\/(-?[0-9.]+))?$/.exec(raw)
	if (!m) die(`--trigger must look like name=value or name=value/threshold, got ${JSON.stringify(raw)}`)
	return { name: m[1], value: Number(m[2]), threshold: m[3] === undefined ? null : Number(m[3]) }
}

const OFFSETLESS = /[T ]\d{2}:\d{2}/
const HASZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i
function isoOrDie(raw, flag) {
	// R4. `Date.parse("2026-09-04T12:05:00")` is LOCAL time while every stamp this file
	// writes is UTC, so on this box the value moved 120 minutes - eight times the window -
	// and was then stored as a clean UTC string carrying no trace of the reinterpretation.
	// Measured: it moved one defect out of the reboot arm and into the cold arm's
	// numerator, in-window at both ends, so the unknown pool never saw it. `date -Is` and
	// a human clock both produce exactly this shape. The parser was `Date.parse`; the flag
	// was documented as `<iso>`. Refuse at the door, where the caller can still see it.
	if (OFFSETLESS.test(raw) && !HASZONE.test(raw)) {
		die(`${flag} carries a time but no timezone (${JSON.stringify(raw)}).\n` +
			`  It would be read as LOCAL time and stored as UTC - a silent shift, and this box is 120 min off.\n` +
			`  Add Z for UTC, or an explicit offset: ${raw.trim()}Z`)
	}
	const t = Date.parse(raw)
	// A timestamp that does not parse must not become a null that reads like "not
	// applicable" three months from now. Refuse it at the door, where the caller can see it.
	if (!Number.isFinite(t)) die(`${flag} must be an ISO timestamp, got ${JSON.stringify(raw)}`)
	return new Date(t).toISOString()
}

function writeRecord() {
	const event = ARGV[1]
	if (!["start", "handoff", "defect"].includes(event || "")) {
		die(`record needs an event: start | handoff | defect (got ${JSON.stringify(event || "")})`)
	}
	const agent = opt("--agent", process.env.CLAUDE_COMM_AGENT || null)
	if (!agent) die("record needs --agent (or CLAUDE_COMM_AGENT); a ledger with no subject is not a ledger")
	if (!safeAgent(agent)) die(`--agent must match ${AGENT_OK} — it becomes a filename`)

	const numOrNull = (f) => { const v = opt(f, null); if (v === null) return null; const n = Number(v); if (!Number.isFinite(n)) die(`${f} must be a number, got ${JSON.stringify(v)}`); return n }
	const rec = { v: SCHEMA, at: nowISO(), event, agent }

	if (event === "start" || event === "handoff") {
		rec.session = opt("--session", null)
		rec.context = numOrNull("--context")
		rec.trigger = parseTrigger(opt("--trigger", null))
		const checked = numOrNull("--manifest-checked")
		const moved = opt("--manifest-moved", null)
		rec.manifest = checked === null && moved === null ? null
			: { checked, moved: moved === null ? null : moved.split(",").filter(Boolean) }
		if (event === "start") {
			// Stored verbatim, never interpreted here. `source` is whatever the hook payload
			// said; property 1 is what keeps that honest.
			rec.source = opt("--source", null)
			rec.prev_session = opt("--prev-session", null)
			// HOW the prev_session got here, and how old it was when it arrived. Stored,
			// never applied: `classify()` decides whether that age still counts, so the
			// rule can be corrected later and every record ever written is re-read under
			// it. A record that said `stale: true` would freeze today's TTL into the data.
			// See bin/restart-signal.mjs — property 2. FINDINGS.md#reboot-signal
			const sigSrc = opt("--signal-src", null)
			const sigAge = numOrNull("--signal-age")
			const sigTtl = numOrNull("--signal-ttl")
			// THE ARMER, as measured at the claim — the only moment it can be: once the
			// successor runs, /proc can no longer say whether the session that declared the
			// restart was still alive when it started. Stored verbatim, never applied, like the
			// age and like `source`: `signalIsFresh` honours the one exact string "gone" and
			// nothing else, so a value this version does not know cannot promote a start —
			// and refusing it here would cost the whole start record, which is worse.
			// `FINDINGS.md#armer`.
			const sigArmer = opt("--signal-armer", null)
			const sigQuiet = numOrNull("--signal-quiet")
			rec.signal = sigSrc === null && sigAge === null && sigTtl === null && sigArmer === null
				? null : { src: sigSrc, age_s: sigAge, ttl_s: sigTtl,
					...(sigArmer === null ? {} : { armer: sigArmer, quiet_s: sigQuiet }) }
			// WHAT WAS WAITING IN FRONT OF THE SESSION WHEN IT OPENED — the covariate the
			// ~/Dev/work leader's measurement demanded, and the one his measurement KILLED is
			// not this one. He priced a crashed restart at 115 609 tokens against a declared
			// one at 116 413: the CLEAN restart cost more, and he named the confound — 246
			// lines of expert report were sitting on disk waiting for it. The boot turn is
			// governed by what the session finds in front of it, so without this both arms
			// measure the luck of the queue.
			//
			// My proposal was INBOX DEPTH, and he refuted it with his own session #41: the
			// mailbox was empty, the covariate would have read 0, and the real queue was a
			// 246-line report on disk plus a marching-order line. "The session with the
			// largest queue of my last five boots would have been scored empty" — not a
			// partial covariate, an ANTICORRELATED one, on the very case that motivated it.
			// His replacement is what is stored here, and it is his: files in the project
			// newer than the last recorded start. Measured on his tree before adopting it —
			// 14 of 891 files, 17 ms.
			//
			// PARTIAL, AND LABELLED SO. It cannot see a queue that lives in someone's head,
			// in a terminal scrollback, or in a file older than the last start that nobody
			// had got to yet. It is a proxy, it is free, and it is not the thing itself.
			rec.pending = has("--pending-auto")
				? pendingSince(rootDir(), lastStartMs(ledgerDir()))
				: numOrNull("--pending")
		} else {
			rec.ref = opt("--ref", null)
		}
	} else {
		// A defect carries a POINTER to where it is written down, never the story — the
		// same rule the bus enforces on every message (`--ref` required, no `--body`).
		const ref = opt("--ref", null)
		if (!ref) die("record defect needs --ref: a pointer to where the defect is recorded (there is no --body)")
		rec.ref = ref
		const at = opt("--authored-at", null), sess = opt("--authored-session", null)
		if (!at && !sess && !has("--authored-unknown")) {
			die("record defect needs --authored-at <iso>, --authored-session <id>, or an explicit --authored-unknown.\n" +
				"  A defect timed by when it was FOUND is charged to whichever session noticed it, and\n" +
				"  reboots manufacture sessions — the bias runs toward blaming the newest one.")
		}
		rec.authored_at = at ? isoOrDie(at, "--authored-at") : null
		rec.authored_session = sess
		rec.found_at = opt("--found-at", null) ? isoOrDie(opt("--found-at"), "--found-at") : rec.at
	}

	const dir = ledgerDir()
	try { mkdirSync(dir, { recursive: true }) }
	catch (e) { die(`cannot create the ledger directory ${dir}: ${e.code || e.message}`) }
	// One line, and JSON.stringify is what makes a newline inside any field unable to
	// forge a second record. Proved rather than assumed — see the prove-red arm.
	try { appendFileSync(join(dir, `${agent}.log`), JSON.stringify(rec) + "\n") }
	catch (e) { die(`cannot append to ${join(dir, `${agent}.log`)}: ${e.code || e.message}`) }
	if (!has("--quiet")) console.log(`ledger: ${event} recorded for ${agent} in ${join(dir, `${agent}.log`)}`)
}

// ── the query ──────────────────────────────────────────────────────────────────────

function readRecords(dir, agentFilter) {
	// The filter travels WITH the read. Review #6 F10: `analyse()` called `armedNotes(read.dir)`
	// and there was nowhere for it to learn who had been asked about, so `--agent leader`
	// answered with every agent's armed notes - a report that names one subject and shows
	// another's state, which is this project's signature defect in its smallest form.
	const out = { records: [], unreadable: 0, unreadableFiles: [], mislabelled: 0, dirUnreadable: false, files: [], dir,
		agent: agentFilter || null }
	let names = []
	// R2, second instance: `readdirSync` throwing used to return the same shape as an
	// empty directory - so an I/O failure was explained to the operator as a sampling
	// shortfall. Absence and inaccessibility are different facts and only one of them
	// means "nothing has happened yet".
	try { names = readdirSync(dir).filter((f) => f.endsWith(".log")).sort() }
	catch (e) { if (existsSync(dir)) out.dirUnreadable = true; return out }
	for (const f of names) {
		const agent = basename(f, ".log")
		if (agentFilter && agent !== agentFilter) continue
		out.files.push(f)
		let text = ""
		// R2: a whole FILE that cannot be read used to increment the same counter as one
		// torn line, so a 100 000-record log contributed 1 to the sensitivity pool and the
		// tool grew MORE confident the more completely it failed to read its own history.
		// An unreadable file has UNKNOWN MAGNITUDE - it cannot be priced into a pool at all,
		// so it withdraws the verdict outright rather than being counted as anything.
		try { text = readFileSync(join(dir, f), "utf8") } catch { out.unreadableFiles.push(f); continue }
		for (const line of text.split("\n")) {
			if (!line.trim()) continue
			let d
			// A line that will not parse is COUNTED, never skipped. An append-only log can
			// end in a torn write; what it must never do is quietly shrink its own sample.
			try { d = JSON.parse(line) } catch { out.unreadable++; continue }
			if (!d || typeof d !== "object" || !d.event) { out.unreadable++; continue }
			// A12, one level up: identity comes from the LOCATION, never from the claim
			// inside. A row in `leader.log` saying `"agent":"helix"` would otherwise be
			// scored against helix - the exact shape of every theft class this project
			// has had. The filename wins and the disagreement is counted, because a
			// mismatch is either tampering or a writer bug and both need to be visible.
			if (d.agent && d.agent !== agent) out.mislabelled++
			d.agent = agent
			out.records.push(d)
		}
	}
	return out
}

/**
 * Restart notes ARMED and not yet claimed.
 *
 * Reported here because this is the file that will have to classify them, and because a
 * note nobody claims is invisible until it quietly mislabels a start. Found the hard way
 * on the mechanism's FIRST REAL USE, 2026-09-04: the `~/Dev/work` leader armed a note at
 * the start of its close — the natural place to write a handoff — with a 15-minute
 * promise, and a close does not fit in fifteen minutes. Nothing anywhere would have said
 * so; I only knew because I was watching. `FINDINGS.md#reboot-signal`.
 *
 * This READS, it never claims: taking the note is `bin/restart-signal.mjs`'s job and its
 * one-shot property is the whole mechanism. A note whose shape this cannot read is
 * COUNTED rather than skipped — a file sitting in that directory that the ledger renders
 * as silence is the void-probe shape, and it is precisely the case where something else
 * is writing there.
 */
/**
 * THE COVARIATE: how much was already waiting in front of this session when it opened.
 *
 * `--pending-auto` on a `record start`, computed HERE so there is ONE implementation of it
 * rather than one in bin/boot.mjs and another in the generated stub — the "two lists that
 * had to agree" family, which this project has now shipped three times.
 *
 * Counted against the LAST RECORDED START, not a clock: the question is what accumulated
 * since anybody last sat down here.
 *
 * A TRUNCATED WALK RETURNS null, NEVER A COUNT. A number produced by a walk that stopped
 * early is smaller than the truth and reads exactly like a quiet project — the comfortable
 * lie this file refuses everywhere else. Unknown is the honest answer.
 */
function pendingSince(root, sinceMs) {
	if (!Number.isFinite(sinceMs)) return null
	const SKIP = new Set([".git", ".comm", "node_modules", ".next", "dist", "build", ".venv", "target", ".cache"])
	const BUDGET = 20_000, MAX_DEPTH = 8
	let seen = 0, hits = 0, truncated = false, unreadable = 0
	const walk = (dir, depth) => {
		if (truncated || depth > MAX_DEPTH) return
		let entries = []
		try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
		for (const e of entries) {
			if (truncated) return
			if (SKIP.has(e.name) || (e.name.startsWith(".") && e.isDirectory())) continue
			const p = join(dir, e.name)
			if (e.isDirectory()) { walk(p, depth + 1); continue }
			if (++seen > BUDGET) { truncated = true; return }
			// A FILE THIS COULD NOT STAT MAKES THE COUNT INCOMPLETE, and an incomplete count
			// here is indistinguishable from a quiet project. Written after this very block
			// returned a confident `0`: `statSync` was not in the import list above, every
			// call threw ReferenceError, and a bare `catch {}` turned a broken walk into
			// "nothing was waiting" — the F9 class, from review #6, re-committed by hand an
			// hour after fixing it in bin/boot.mjs. The catch now records rather than eats.
			try { if (statSync(p).mtimeMs > sinceMs) hits++ } catch { unreadable++ }
		}
	}
	walk(resolve(root), 0)
	return truncated || unreadable ? null : hits
}

function armedNotes(handoffDir, agentFilter = null) {
	const out = { notes: [], unreadable: 0 }
	const dir = join(dirname(handoffDir), "restart")
	let names = []
	try { names = readdirSync(dir).filter((f) => f.endsWith(".json")).sort() }
	catch { return out }
	// The FILENAME is the address here exactly as it is in restart-signal.mjs, so the filter
	// applies to it and not to anything inside the file - a note whose `agent` field
	// disagrees with its filename is tampering, and claim() refuses it; deciding whose note
	// this is by reading the writer's own claim about it would let that tampering choose
	// which report it appears in. Filtered BEFORE the read, so another agent's unreadable
	// note cannot raise this agent's `unreadable` count either.
	if (agentFilter) names = names.filter((f) => basename(f, ".json") === agentFilter)
	for (const f of names) {
		let d = null
		try { d = JSON.parse(readFileSync(join(dir, f), "utf8")) } catch { out.unreadable++; continue }
		if (!d || typeof d !== "object" || Array.isArray(d)) { out.unreadable++; continue }
		const now = Date.now()
		const t = Date.parse(d.at)
		const age = Number.isFinite(t) ? (now - t) / 1000 : null
		const ttl = typeof d.ttl_s === "number" && Number.isFinite(d.ttl_s) ? d.ttl_s : null
		const armer = armerOf(d, { now })
		// The MEANING comes from one place: the same rule that will judge the record when
		// this note is finally claimed. A second freshness test here could disagree with
		// the classification, and a boot row that says "fresh" over a ledger that will
		// score it cold is worse than no row at all.
		//
		// ONE STATE HAS NO CLAIM-TIME TWIN, and it is the one the 09-13 acknowledgements were
		// about: the armer is still RUNNING. Nothing has been claimed, so nothing can have
		// lapsed — the restart it declared simply has not happened. Its promise will run
		// from that session's last sign of life, which `signalIsFresh` measures when the
		// successor claims it. Reported as `waiting`, never as fresh-by-the-clock, so the row
		// can say which of the two it is.
		// A note with no usable promise can never score a reboot, so it is not waiting for
		// anything — it stays on the rule, which calls it lapsed.
		const waiting = (armer.state === "alive" || armer.state === "self") && ttl !== null && ttl > 0
		// WHICH REASON keeps it live, so a row can say it instead of implying the clock:
		// `running` its armer has not exited · `clock` inside the promise since it was armed ·
		// `quiet` its armer exited and went quiet inside the promise · null: lapsed.
		const basis = waiting ? "running"
			: signalIsFresh({ age_s: age, ttl_s: ttl }) ? "clock"
			: signalIsFresh({ age_s: age, ttl_s: ttl, armer: armer.state, quiet_s: armer.quiet_s }) ? "quiet" : null
		out.notes.push({ agent: basename(f, ".json"), age_s: age, ttl_s: ttl, by: d.by || null,
			prev_session: d.prev_session || null, armer: armer.state, quiet_s: armer.quiet_s, by_pid: d.by_pid ?? null,
			waiting, basis, fresh: basis !== null })
	}
	return out
}

/**
 * Was the restart signal still good when it was claimed?
 *
 * THE MECHANISM'S ONE REAL WEAKNESS, and this is where it is contained: a signal armed for
 * a restart that never happened waits on disk and hands `prev_session` to whatever start
 * comes next — hours later, from a cold launch nobody restarted. The armer says how long
 * its promise is good for, the claimer measures how old it actually was, and this decides.
 *
 * Three ways to be not-fresh, and none of them may read as fresh:
 *   · older than the promise;
 *   · a promise longer than SIGNAL_TTL_MAX_S, which is the armer overreaching;
 *   · a signal that names no promise at all — an unverifiable claim is not a fresh one,
 *     and defaulting it here would put the guess back that `ttl_s` exists to remove;
 *   · an age that could not be measured at all (an unparseable stamp), or one that is
 *     NEGATIVE — a signal stamped in the future is a clock problem or a forgery, and it
 *     is the reading that would otherwise look freshest of all.
 *
 * `signal === null` is honoured: that is every record written before this field existed,
 * and any caller that sets `--prev-session` directly. Refusing those would silently
 * re-classify history the day this shipped.
 */
function signalIsFresh(sig) {
	if (sig === null || sig === undefined) return true
	if (!sig || typeof sig !== "object") return false
	// `typeof x === "number"`, NOT `Number(x)`. Caught by arm 18 below on the day this was
	// written: `Number(null)` is 0, so an age that could not be measured at all — the
	// field's own way of saying "unknown" — passed `0 >= 0 && 0 <= ttl` as the FRESHEST
	// reading obtainable, and every unmeasurable signal became a reboot. A coercion that
	// turns absence into a favourable number is this project's signature defect wearing
	// arithmetic. A string "5" is refused for the same reason: it did not come from the
	// writer, so it is not a measurement this file made.
	const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null)
	const ttl = num(sig.ttl_s)
	if (ttl === null || ttl <= 0) return false
	const bound = Math.min(ttl, SIGNAL_TTL_MAX_S)
	const age = num(sig.age_s)
	if (age !== null && age >= 0 && age <= bound) return true
	// THE ARMER, 2026-09-18 (`FINDINGS.md#armer`). The clock above counts from the moment the
	// note was ARMED, and the natural moment to arm is the start of a close, which does not
	// fit in the promise: a real restart that followed a long close scored COLD, and three
	// acknowledgements on 09-13 were a note "lapsed" under a leader still working. The
	// promise is about how long a human may take to relaunch, so it is measured from the
	// armer's LAST SIGN OF LIFE when the note can name one: its session gone at the claim,
	// its transcript last written within the promise.
	//
	// It only ADDS reboots, never removes one the clock granted, and only on a measurement:
	// `alive` (a second session while the armer runs), `self` (a /clear or compaction —
	// `source` classifies those below), `unknown` and an unmeasured `quiet_s` all stay on
	// the clock, and a negative quiet is a clock problem, not the freshest reading.
	if (sig.armer === "gone") {
		const quiet = num(sig.quiet_s)
		if (quiet !== null && quiet >= 0 && quiet <= bound) return true
	}
	return false
}

/**
 * The one place a measurement becomes an arm. Correct THIS when `/clear`'s `source` is
 * finally observed, and every record ever written is re-read under the new rule.
 *
 *   reboot — a lifecycle restart: the mechanism fired, or the session was cleared
 *   cold   — a fresh session nobody restarted
 *   other  — a resume, a compaction, or a fork (`--fork-session` reports `source: "fork"`,
 *            measured by review #14): neither a fresh start nor a restart. Counted,
 *            reported, and kept OUT of the comparison rather than dropped, because
 *            silently folding it into either arm would move the answer. 🔴 Kept out of
 *            the comparison is NOT irrelevant to it: an `other` start still ENDS the
 *            previous start's span, so a dropped one lengthens that window - review #14
 *            measured a constructed ledger going UNKNOWN -> WORSE on that alone.
 */
function classify(r) {
	if (r.trigger) return "reboot"
	// The SIGNAL is the assertion "this start is a restart"; `prev_session` is evidence
	// about it, and the armer does not always know it — a human hand restarting an agent
	// knows it is restarting long before it knows a session id. Keying the arm on
	// prev_session alone would have thrown away every signal a human left. Either one
	// reaches the arm, and both are subject to the same freshness rule; `signal === null`
	// is fresh by definition, which is what keeps every pre-existing record readable.
	if ((r.signal || r.prev_session) && signalIsFresh(r.signal)) return "reboot"
	const s = (r.source || "").toLowerCase()
	if (s === "clear") return "reboot"
	if (s === "startup") return "cold"
	if (s === "resume" || s === "compact") return "other"
	return "other"
}

const lfactCache = [0]
function lfact(n) { for (let i = lfactCache.length; i <= n; i++) lfactCache[i] = lfactCache[i - 1] + Math.log(i); return lfactCache[n] }

/** Fisher's exact test, two-sided, on the 2x2 [a b / c d]. Exact because n is small. */
function fisher(a, b, c, d) {
	const r1 = a + b, r2 = c + d, c1 = a + c, c2 = b + d, n = r1 + r2
	if (!r1 || !r2 || !c1 || !c2) return 1
	const K = lfact(r1) + lfact(r2) + lfact(c1) + lfact(c2) - lfact(n)
	const lp = (x) => K - lfact(x) - lfact(r1 - x) - lfact(c1 - x) - lfact(r2 - c1 + x)
	const obs = lp(a)
	let p = 0
	for (let x = Math.max(0, c1 - r2); x <= Math.min(r1, c1); x++) {
		const l = lp(x)
		if (l <= obs + 1e-9) p += Math.exp(l)
	}
	return Math.min(1, p)
}

/** cold = [with-defect, without], reboot = [with-defect, without]. */
function verdictOf(cold, reboot, rebootReachable = true) {
	const [a, b] = cold, [c, d] = reboot
	if (a + b < MIN_ARM || c + d < MIN_ARM) {
		// A SHORTFALL YOU CANNOT CLOSE IS NOT A SHORTFALL. Found 2026-09-04 by the
		// ~/Dev/work leader, against this instrument, an hour after it started recording
		// there: the owner restarted him deliberately, the cleanest reboot available, and
		// it landed in the COLD arm. `prev_session` is null because NOTHING SURVIVES THE
		// RESTART TO CARRY IT, so at the hook a relaunch and a cold start are the same
		// event. The line still said "needs 10 starts in each arm", reporting a sampling
		// problem where the truth is a classification one - ten more sessions would not
		// have moved it. That is this project's own recurring shape, turned on itself: a
		// row asserting something it never checked. FINDINGS.md#reboot-signal
		if (c + d < MIN_ARM && !rebootReachable) {
			return { verdict: "UNKNOWN", p: null,
				why: `the reboot arm is UNREACHABLE here - no start has ever carried a signal that survives a restart ` +
					`(a trigger, a prev_session, or source "clear"), so a relaunch is indistinguishable from a cold start ` +
					`at the hook. This is not a sampling shortfall and more sessions will not close it. ` +
					`cold=${a + b}` }
		}
		return { verdict: "UNKNOWN", why: `needs ${MIN_ARM} starts in each arm; have cold=${a + b}, reboot=${c + d}`, p: null }
	}
	const p = fisher(a, b, c, d)
	const rc = a / (a + b), rr = c / (c + d)
	if (p < ALPHA && rr > rc) return { verdict: "WORSE", why: `reboot starts carry more first-window defects (p=${p.toFixed(4)})`, p }
	if (p < ALPHA && rr < rc) return { verdict: "BETTER", why: `reboot starts carry fewer first-window defects (p=${p.toFixed(4)})`, p }
	return { verdict: "NO DIFFERENCE DETECTED", why: `not distinguishable from chance at this sample (p=${p.toFixed(4)}) — which is not evidence of no difference`, p }
}

function analyse(read, windowMin) {
	const W = windowMin * 60_000
	const all = read.records.filter((r) => r.event === "start")
		.map((r) => ({ ...r, t: Date.parse(r.at), kind: classify(r) }))
		.filter((r) => Number.isFinite(r.t))
		.sort((x, y) => x.t - y.t)
	// 🔴 A TWIN IS NOT A SECOND TRIAL (review #11 R1). Two recorders on one root wrote every
	// start twice, 40-60 ms apart, only one carrying the claimed note - and the twin ENDED the
	// first one's span, so the declared restart was excluded as "cut short" and its sig=null
	// twin scored COLD (session 214f0a0e, restart.mjs, 304 s of 1 800). Collapsed here, at
	// read, so every record ever written is re-read under the rule (property 1): same agent,
	// same session id, same source, within TWIN_MS - the one carrying a signal or a
	// predecessor is kept, else the first. Counted and reported, never silent.
	const TWIN_MS = 5_000
	const carries = (r) => !!(r.signal || r.prev_session)
	const starts = []
	let twins = 0
	for (const s of all) {
		const i = starts.findIndex((o) => o.agent === s.agent && o.session && o.session === s.session &&
			(o.source || null) === (s.source || null) && s.t - o.t <= TWIN_MS)
		if (i < 0) { starts.push(s); continue }
		twins++
		if (carries(s) && !carries(starts[i])) starts[i] = s
	}
	// A session's span ends where the same agent's next session begins. Without this a
	// reboot five minutes in would leave the previous session credited with a fifteen
	// minute window it never had, and exposure is half of any rate.
	const NOW = Date.now()
	for (const s of starts) {
		const next = starts.find((o) => o.agent === s.agent && o.t > s.t)
		s.spanEnd = next ? next.t : Infinity
		s.winEnd = Math.min(s.t + W, s.spanEnd)
		s.exposureMin = (s.winEnd - s.t) / 60_000
		s.inWindow = 0
		s.total = 0
		// 🔴 R1 + R9, and they are ONE property. A start is a completed trial only if its
		// whole window actually elapsed - not cut short by the next start (R1), and not
		// still running (R9).
		//
		// R1 is the finding that mattered most in review #4, and it did not need a
		// contrivance: a reboot IS a start followed by another start, so the arm the
		// mechanism defines is the arm whose windows the mechanism truncates. Measured on
		// this repo's own first four records, the gap was already 93%. With 20 starts per
		// arm authoring a defect at exactly +5 min - IDENTICAL density - the tool published
		// `BETTER (p=0.0000), exit 0`, and 100% of that effect was exposure. The file's own
		// property 4 says it cannot be wrong in the comfortable direction; that was a
		// second route straight into it, and the pool could not see it because nothing was
		// unknown.
		//
		// The fix is structural rather than a warning: a truncated or unfinished window is
		// not a weaker trial, it is NOT A TRIAL - fifteen minutes that did not happen
		// cannot be asked whether they cost a defect. Excluded starts are counted and
		// REPORTED, never dropped, and the operator's lever is `--window`: if restarts
		// really are five minutes apart, measure a five-minute window and the cohort fills.
		s.complete = s.t + W <= Math.min(s.spanEnd, NOW)
	}
	// R5(a): keyed by AGENT AND session, because the attribution branch that reads this map
	// applied no agent check while the branch below it did - so a defect in `leader.log`
	// naming a session id belonging to `helix.log` was scored against helix's arm,
	// with `mislabelled` at 0 because the A12 guard compares a different field. The
	// crossing happened through the session id, which no guard covered.
	//
	// R5(b): a session id that repeats within one agent makes attribution ambiguous, and
	// first-wins silently resolved it toward the EARLIEST start - draining the reboot arm
	// toward "clean", the comfortable direction. A repeated id is now unusable for
	// attribution: the defect falls through to its timestamp, or to the pool.
	const key = (agent, session) => `${agent}\u0000${session}`
	const bySession = new Map(), duplicated = new Set()
	for (const s of starts) {
		if (!s.session) continue
		const k = key(s.agent, s.session)
		if (bySession.has(k)) duplicated.add(k)
		else bySession.set(k, s)
	}
	for (const k of duplicated) bySession.delete(k)

	const defects = read.records.filter((r) => r.event === "defect")
	let unattributable = 0, sessionOnly = 0
	for (const dfc of defects) {
		let owner = null
		const k = dfc.authored_session ? key(dfc.agent, dfc.authored_session) : null
		if (k && bySession.has(k)) owner = bySession.get(k)
		else if (dfc.authored_at) {
			const t = Date.parse(dfc.authored_at)
			if (Number.isFinite(t)) {
				const cands = starts.filter((s) => s.agent === dfc.agent && s.t <= t && t < s.spanEnd)
				owner = cands[cands.length - 1] || null
			}
		}
		if (!owner) { unattributable++; continue }
		owner.total++
		const t = Date.parse(dfc.authored_at || "")
		// Inside the window means inside it at BOTH ends. A defect attributed by session id
		// whose stamp predates that session's start is a clock or a record that disagrees
		// with itself, and counting it would credit the window with work done before it.
		if (Number.isFinite(t) && t >= owner.t && t < owner.winEnd) owner.inWindow++
		// A defect belonging to a known session but to no known MINUTE cannot be placed
		// inside or outside the window. It joins the unknown pool rather than defaulting to
		// "outside" - the reading that would flatter the feature.
		else if (!Number.isFinite(t)) sessionOnly++
	}

	const arm = (k) => starts.filter((s) => s.kind === k)
	const cold = arm("cold"), reboot = arm("reboot"), other = arm("other")
	// R1/R9: only COMPLETED windows are trials. Every included start therefore has exactly
	// the same exposure, so the arms are comparable by construction rather than by warning.
	const coldT = cold.filter((s) => s.complete), rebootT = reboot.filter((s) => s.complete)
	const tally = (list) => [list.filter((s) => s.inWindow > 0).length, list.filter((s) => s.inWindow === 0).length]
	const anyDefect = (list) => list.filter((s) => s.total > 0).length
	const cTally = tally(coldT), rTally = tally(rebootT)
	// Has ANY start here ever carried a signal that crosses a restart? Not "did the reboot
	// arm fill" - whether it CAN. Read from the same records the arms are built from.
	const rebootReachable = starts.some((s) => s.kind === "reboot")
	// Defects authored inside a window that never completed are not scored against anyone -
	// so they are reported, loudly, rather than vanishing between the two arms.
	const inExcluded = [...cold, ...reboot, ...other].filter((s) => !s.complete)
		.reduce((n, s) => n + s.inWindow, 0)

	const base = verdictOf(cTally, rTally, rebootReachable)
	// Property 3. Everything unreadable or unplaceable could be a first-window defect.
	// Load the whole pool into each arm in turn; if the answer moves, there is no answer.
	const U = unattributable + read.unreadable + sessionOnly + inExcluded
	let sensitivity = null
	if (base.verdict !== "UNKNOWN" && U > 0) {
		const push = ([w, wo], n) => { const add = Math.min(n, wo); return [w + add, wo - add] }
		const worstReboot = verdictOf(cTally, push(rTally, U), rebootReachable)
		const worstCold = verdictOf(push(cTally, U), rTally, rebootReachable)
		if (worstReboot.verdict !== base.verdict || worstCold.verdict !== base.verdict) {
			sensitivity = { pool: U, ifAllReboot: worstReboot.verdict, ifAllCold: worstCold.verdict }
		}
	}
	const final = sensitivity
		? { verdict: "UNKNOWN", why: `${U} record(s) could not be placed; the verdict flips depending on where they land (reboot→${sensitivity.ifAllReboot}, cold→${sensitivity.ifAllCold})`, p: base.p }
		: base

	const mean = (l) => l.length ? l.reduce((s, x) => s + x.exposureMin, 0) / l.length : null
	const expCold = mean(coldT), expReboot = mean(rebootT)
	// Now an INVARIANT rather than a warning: every included start has a full window, so
	// any skew at all means the completeness filter above did not do its job. Belt to the
	// structural braces - if it ever fires, the verdict is withdrawn rather than footnoted.
	const exposureSkew = expCold !== null && expReboot !== null && Math.max(expCold, expReboot) > 0
		&& Math.abs(expCold - expReboot) / Math.max(expCold, expReboot) > 0.2

	// R2: an unreadable FILE has unknown magnitude and cannot be priced into the pool at
	// all, so it withdraws outright. An unreadable DIRECTORY is not an empty one.
	const blockers = []
	if (read.unreadableFiles.length) blockers.push(`${read.unreadableFiles.length} agent log(s) could not be READ (${read.unreadableFiles.join(", ")}) - their size is unknown, so no pool can bound them`)
	if (read.dirUnreadable) blockers.push(`the ledger directory exists but could not be read - this is an I/O failure, not an empty ledger`)
	if (exposureSkew) blockers.push(`the arms' mean exposure differs (${expCold.toFixed(1)} vs ${expReboot.toFixed(1)} min) although every counted start should carry a full window - the completeness filter is not holding`)
	const withheld = blockers.length
		? { verdict: "UNKNOWN", why: blockers.join("; "), p: final.p }
		: final

	return {
		dir: read.dir, files: read.files, window: windowMin, minArm: MIN_ARM,
		records: read.records.length, unreadable: read.unreadable, mislabelled: read.mislabelled,
		unreadableFiles: read.unreadableFiles, dirUnreadable: read.dirUnreadable,
		starts: { cold: cold.length, reboot: reboot.length, other: other.length, twins },
		trials: { cold: coldT.length, reboot: rebootT.length,
			excluded: starts.length - coldT.length - rebootT.length - other.length, defectsInExcluded: inExcluded },
		sources: starts.reduce((m, s) => (m[s.source || "(none)"] = (m[s.source || "(none)"] || 0) + 1, m), {}),
		defects: { total: defects.length, attributed: defects.length - unattributable, unattributable, sessionOnly },
		cold: { withDefect: cTally[0], without: cTally[1], anyTime: anyDefect(coldT), meanExposureMin: expCold },
		reboot: { withDefect: rTally[0], without: rTally[1], anyTime: anyDefect(rebootT), meanExposureMin: expReboot },
		lastStart: starts.length ? { agent: starts[starts.length - 1].agent, session: starts[starts.length - 1].session || null, at: starts[starts.length - 1].at } : null,
		armed: armedNotes(read.dir, read.agent),
		// THE ARM SAMPLES A SUB-POPULATION, and the place to say so is where the verdict is
		// READ. Found 2026-09-04 by the ~/Dev/work leader, an hour after the mechanism
		// shipped and minutes after he armed the first real note: *a session that CRASHES
		// never closes, so it never arms — and a crash is one of the commonest reasons a
		// restart happens at all.* He measured one: his session #39 was cut off mid-work,
		// never archived, and his next boot cost 115 609 tokens against 100 725. A real,
		// consequential restart that lands in `cold` — correctly by these rules and wrongly
		// for the question. He declined to propose a fix, which was right: widening the arm
		// would trade a clean semantic for a noisy one. So the arm is not widened and the
		// bias is NAMED, every time the arm has anything in it.
		caveats: reboot.length ? [
			"the reboot arm can only hold restarts that were DECLARED - a note armed before the relaunch, or a /clear. " +
			"A session that CRASHES never closes, never arms, and its restart lands in cold. This arm therefore samples " +
			"CLEAN reboots, not all restarts, and the two may not cost the same. FINDINGS.md#reboot-signal",
		] : [],
		exposureSkew, sensitivity, ...withheld,
	}
}

function render(a) {
	const pct = (w, wo) => (w + wo) ? `${((w / (w + wo)) * 100).toFixed(1)}%` : "—"
	const lines = [
		``,
		`ledger — ${a.dir}`,
		`  ${a.records} record(s) across ${a.files.length} agent log(s)` +
			(a.unreadable ? `  ⚠ ${a.unreadable} UNREADABLE line(s)` : ``) +
			(a.unreadableFiles.length ? `  ⚠ ${a.unreadableFiles.length} UNREADABLE FILE(S): ${a.unreadableFiles.join(", ")}` : ``) +
			(a.dirUnreadable ? `  ⚠ THE DIRECTORY ITSELF COULD NOT BE READ` : ``) +
			(a.mislabelled ? `  ⚠ ${a.mislabelled} line(s) NAMING ANOTHER AGENT (scored to the file they are in)` : ``),
		`  starts        cold ${a.starts.cold} · reboot ${a.starts.reboot} · other ${a.starts.other}` +
			`   [${Object.entries(a.sources).map(([k, v]) => `${k}:${v}`).join(" ")}]`,
		`  trials        cold ${a.trials.cold} · reboot ${a.trials.reboot}` +
			(a.starts.twins ? `   (${a.starts.twins} duplicated start record(s) collapsed - two recorders on one root, FINDINGS.md#armer)` : ``) +
			(a.trials.excluded ? `   (${a.trials.excluded} start(s) excluded: the window was cut short or has not elapsed` +
				(a.trials.defectsInExcluded ? `, carrying ${a.trials.defectsInExcluded} defect(s) now in the pool` : ``) + `)` : ``),
		`  defects       ${a.defects.attributed} attributed · ${a.defects.unattributable} unattributable` +
			(a.defects.sessionOnly ? ` · ${a.defects.sessionOnly} without a minute` : ``),
		`  window        ${a.window} min after a start`,
		``,
		`  a defect authored in the first ${a.window} minutes`,
		`    cold      ${String(a.cold.withDefect).padStart(3)} of ${a.cold.withDefect + a.cold.without} trials  ${pct(a.cold.withDefect, a.cold.without)}` +
			(a.cold.meanExposureMin === null ? `` : `   mean exposure ${a.cold.meanExposureMin.toFixed(1)} min`),
		`    reboot    ${String(a.reboot.withDefect).padStart(3)} of ${a.reboot.withDefect + a.reboot.without} trials  ${pct(a.reboot.withDefect, a.reboot.without)}` +
			(a.reboot.meanExposureMin === null ? `` : `   mean exposure ${a.reboot.meanExposureMin.toFixed(1)} min`),
	]
	lines.push(`    (anywhere in the session: cold ${a.cold.anyTime}, reboot ${a.reboot.anyTime})`)
	// A note is a restart somebody has DECLARED and not yet performed. It is the one piece
	// of state here that is about the future, so it is rendered as a countdown, not a count.
	if (a.armed && a.armed.notes.length) {
		lines.push(``, `  armed restart note(s) — declared, not yet claimed`)
		for (const n of a.armed.notes) {
			const age = n.age_s === null ? "age unmeasurable" : `${Math.round(n.age_s / 60)}m old`
			const promise = n.ttl_s === null ? "no promise declared" : `${Math.round(n.ttl_s / 60)}m promise`
			const armer = n.basis === "running" ? `   its armer (pid ${n.by_pid}) is still running — nothing has lapsed`
				: n.basis === "quiet" ? `   its armer exited, quiet ${Math.round(n.quiet_s / 60)}m — waiting for the relaunch`
				: ``
			lines.push(`    ${n.agent.padEnd(10)} ${age} of its ${promise}${n.by ? ` (by ${n.by})` : ``}${armer}` +
				(n.fresh ? `` : `   ⚠ LAPSED — the next start will be scored COLD; re-arm it as the LAST act before the restart`))
		}
	}
	if (a.armed && a.armed.unreadable) lines.push(`  ⚠ ${a.armed.unreadable} restart note(s) this ledger could not read`)
	if (a.exposureSkew) lines.push(`    ⚠ the arms had unequal exposure — the verdict is withheld, not footnoted`)
	lines.push(``, `  verdict: ${a.verdict}`, `           ${a.why}`)
	for (const c of a.caveats || []) lines.push(``, `  ⚠ ${c}`)
	lines.push(``)
	console.log(lines.join("\n"))
}

function query() {
	const w = Number(opt("--window", WINDOW_MIN))
	if (!Number.isFinite(w) || w <= 0) die(`--window must be a positive number of minutes, got ${JSON.stringify(opt("--window", null))}`)
	const agent = opt("--agent", null)
	if (agent && !safeAgent(agent)) die(`--agent must match ${AGENT_OK}`)
	const a = analyse(readRecords(ledgerDir(), agent), w)
	if (has("--json")) console.log(JSON.stringify(a))
	else render(a)
	process.exit(a.verdict === "WORSE" ? 1 : a.verdict === "UNKNOWN" ? 2 : 0)
}

// ── negative control ───────────────────────────────────────────────────────────────
/**
 * A ledger that cannot be shown to swing is a number waiting to be believed. Every arm
 * moves ONE variable against a control built in the same directory by the same code.
 */
function proveRed() {
	const dir = mkdtempSync(join(tmpdir(), "comm-ledger-prove-"))
	process.on("exit", () => { try { rmSync(dir, { recursive: true, force: true }) } catch {} })
	let failed = 0, n = 0
	const check = (name, pass, detail) => {
		console.log(`  ${pass ? "✓" : "✗"} ${name.padEnd(52)} ${detail}`)
		if (!pass) failed++
	}
	const self = fileURLToPath(import.meta.url)
	const run = (root, args = []) => {
		const r = spawnSync(process.execPath, [self, "--root", root, "--json", ...args], { encoding: "utf8" })
		try { return { ...JSON.parse(r.stdout), exit: r.status } } catch { return { verdict: "parse-failed", exit: r.status, raw: r.stdout + r.stderr } }
	}
	const T0 = Date.parse("2026-01-01T00:00:00.000Z")
	const iso = (ms) => new Date(T0 + ms).toISOString()
	const MIN = 60_000, DAY = 86_400_000

	/** A world: `starts` sessions per arm, `defects` of them carrying a defect at `atMin`. */
	const world = (opts) => {
		const root = join(dir, `w${++n}`)
		mkdirSync(join(root, ".comm", "handoff"), { recursive: true })
		const lines = []
		let i = 0
		const add = (kind, count, defects, atMin, cutAfterMin) => {
			for (let k = 0; k < count; k++) {
				const t = (++i) * DAY
				const session = `${kind}-${k}`
				lines.push({ v: 1, at: iso(t), event: "start", agent: "leader", session,
					source: kind === "cold" ? "startup" : "clear", prev_session: null, trigger: null, context: 100_000, manifest: null })
				if (k < defects) {
					lines.push({ v: 1, at: iso(t + 10 * DAY), event: "defect", agent: "leader", ref: "FINDINGS.md#ledger-blame",
						authored_at: iso(t + atMin * MIN), authored_session: null, found_at: iso(t + 10 * DAY) })
				}
				// R1's shape, and it is what a reboot IS: a start followed by another start.
				if (cutAfterMin) {
					lines.push({ v: 1, at: iso(t + cutAfterMin * MIN), event: "start", agent: "leader",
						session: `${session}-cut`, source: "resume", prev_session: null, trigger: null, context: 1, manifest: null })
				}
			}
		}
		add("cold", opts.coldStarts, opts.coldDefects, opts.coldAtMin === undefined ? 5 : opts.coldAtMin, opts.coldCutAfterMin)
		add("reboot", opts.rebootStarts, opts.rebootDefects, opts.rebootAtMin === undefined ? 5 : opts.rebootAtMin, opts.rebootCutAfterMin)
		let text = lines.map((l) => JSON.stringify(l)).join("\n") + "\n"
		if (opts.extra) text += opts.extra
		writeFileSync(join(root, ".comm", "handoff", "leader.log"), text)
		return root
	}

	const rec = (root, args) => spawnSync(process.execPath, [self, "record", ...args, "--root", root, "--quiet"], { encoding: "utf8" })

	console.log("\nledger - negative control\n")

	// 1. A degradation that IS there must be reported.
	const bad = run(world({ coldStarts: 20, coldDefects: 1, rebootStarts: 20, rebootDefects: 16 }))
	check("a real degradation is reported as WORSE", bad.verdict === "WORSE" && bad.exit === 1,
		`cold 1/20 vs reboot 16/20 -> ${bad.verdict} (p=${bad.p && bad.p.toExponential(2)}, exit ${bad.exit})`)

	// 2. One variable moved back: the same sample with the same rates in both arms.
	const same = run(world({ coldStarts: 20, coldDefects: 8, rebootStarts: 20, rebootDefects: 8 }))
	check("no degradation is NOT reported as one", same.verdict === "NO DIFFERENCE DETECTED" && same.exit === 0,
		`cold 8/20 vs reboot 8/20 -> ${same.verdict}`)

	// 3. THE ARM THAT MATTERS MOST. The same lopsided world, below the promised sample.
	//    A ledger willing to speak here would have made every early reboot "evidence".
	const tiny = run(world({ coldStarts: 3, coldDefects: 0, rebootStarts: 3, rebootDefects: 3 }))
	check("a huge effect under MIN_ARM still says UNKNOWN", tiny.verdict === "UNKNOWN" && tiny.exit === 2,
		`cold 0/3 vs reboot 3/3 -> ${tiny.verdict}`)

	// 4. The window is a measurement, not a decoration: the same defects, later.
	const late = run(world({ coldStarts: 20, coldDefects: 1, rebootStarts: 20, rebootDefects: 16, rebootAtMin: 120 }))
	check("a defect outside the window leaves the window rate", late.reboot.withDefect === 0,
		`16 defects at +120 min -> ${late.reboot.withDefect} in-window (${late.verdict})`)
	const wide = run(world({ coldStarts: 20, coldDefects: 1, rebootStarts: 20, rebootDefects: 16, rebootAtMin: 120 }), ["--window", "180"])
	check("and --window brings exactly those back", wide.reboot.withDefect === 16 && wide.verdict === "WORSE",
		`same file at --window 180 -> ${wide.reboot.withDefect} in-window, ${wide.verdict}`)

	// 5. Property 3: an unreadable line must be able to withdraw a verdict it could flip.
	const torn = run(world({ coldStarts: 20, coldDefects: 1, rebootStarts: 20, rebootDefects: 16, extra: "{not json\n" }))
	check("one unreadable line cannot flip WORSE, and does not", torn.verdict === "WORSE" && torn.unreadable === 1,
		`unreadable=${torn.unreadable} -> ${torn.verdict}`)
	const tornEdge = run(world({ coldStarts: 20, coldDefects: 5, rebootStarts: 20, rebootDefects: 12, extra: "{not json\n".repeat(8) }))
	check("enough unreadable lines withdraw it", tornEdge.verdict === "UNKNOWN" && tornEdge.sensitivity,
		`8 unreadable on 5/20 vs 12/20 -> ${tornEdge.verdict}`)

	// 6. Absence must not render as a comfortable zero: an empty ledger has no answer.
	const empty = (() => { const r = join(dir, "empty"); mkdirSync(join(r, ".comm", "handoff"), { recursive: true }); return run(r) })()
	check("an empty ledger is UNKNOWN, never 0%", empty.verdict === "UNKNOWN" && empty.records === 0,
		`${empty.records} records -> ${empty.verdict}`)

	// 7. A defect must be charged to the session that AUTHORED it, not the one that found
	//    it. The found_at here sits ten days later, inside a much later session.
	const attrib = run(world({ coldStarts: 20, coldDefects: 20, rebootStarts: 20, rebootDefects: 0 }))
	check("a defect is charged by authored_at, not found_at", attrib.cold.withDefect === 20 && attrib.reboot.withDefect === 0,
		`cold ${attrib.cold.withDefect}/20, reboot ${attrib.reboot.withDefect}/20 with every found_at +10 days`)

	// 8. Exposure: a session cut short by the next start is NOT a shorter trial, it is not
	//    a trial. Fifteen minutes that did not happen cannot be asked whether they cost a
	//    defect. Review #4 R1: the previous version of this arm checked that truncation
	//    shortened exposure and stopped there, which is why R1 was reachable past it.
	{
		const root = join(dir, "exposure")
		mkdirSync(join(root, ".comm", "handoff"), { recursive: true })
		writeFileSync(join(root, ".comm", "handoff", "leader.log"),
			[{ v: 1, at: iso(0), event: "start", agent: "leader", session: "a", source: "startup" },
			 { v: 1, at: iso(5 * MIN), event: "start", agent: "leader", session: "b", source: "clear" }]
				.map((l) => JSON.stringify(l)).join("\n") + "\n")
		const r = run(root)
		check("a start cut short is excluded, not counted short",
			r.trials.cold === 0 && r.trials.excluded >= 1 && r.starts.cold === 1,
			`1 cold start rebooted at +5 -> trials.cold=${r.trials.cold}, excluded=${r.trials.excluded}`)
	}

	// 🔴 8-R1. THE ARM REVIEW #4 ASKED FOR, and the one it said to build if only one thing
	//    were done: equal defect density, unequal exposure, and NO directional verdict.
	//    Before the fix this exact world published `BETTER (p=0.0000), exit 0` with 100% of
	//    the effect coming from exposure - 15.0 min against 2.0 - and the confound was
	//    computed, exported and rendered as a one-line ⚠ under a green exit.
	{
		const skewed = run(world({ coldStarts: 20, coldDefects: 20, rebootStarts: 20, rebootDefects: 20,
			rebootCutAfterMin: 2 }))
		check("equal density + unequal exposure -> no directional verdict",
			skewed.verdict === "UNKNOWN" && skewed.exit === 2,
			`identical density, reboots cut at +2 min -> ${skewed.verdict} (exit ${skewed.exit}), ` +
			`trials cold=${skewed.trials.cold} reboot=${skewed.trials.reboot}`)
		// The control: the same world with the truncating starts removed. Both arms now
		// qualify, and a REAL equality is still reportable - the fix must not have bought
		// safety by making the tool mute.
		const flat = run(world({ coldStarts: 20, coldDefects: 20, rebootStarts: 20, rebootDefects: 20 }))
		check("and the same world untruncated still answers",
			flat.verdict === "NO DIFFERENCE DETECTED" && flat.trials.cold === 20 && flat.trials.reboot === 20,
			`same densities, no cut -> ${flat.verdict}, trials ${flat.trials.cold}/${flat.trials.reboot}`)
	}

	// 8-R9. A start younger than the window has not completed a trial either. Every --hook
	//    boot writes a start and queries immediately, so this state is in EVERY boot report.
	{
		const root = join(dir, "young")
		mkdirSync(join(root, ".comm", "handoff"), { recursive: true })
		writeFileSync(join(root, ".comm", "handoff", "leader.log"),
			JSON.stringify({ v: 1, at: new Date(Date.now() - 30_000).toISOString(), event: "start",
				agent: "leader", session: "now", source: "clear" }) + "\n")
		const r = run(root)
		check("a session still running is not a completed trial",
			r.trials.reboot === 0 && r.starts.reboot === 1,
			`a start 30 s old -> starts.reboot=${r.starts.reboot}, trials.reboot=${r.trials.reboot}`)
	}

	// 8a. The p-value is hand-rolled (log-factorials, "sum the tables at most as probable").
	//     A wrong tail sum would not look wrong - it would look like a p-value, and a
	//     p-value decides whether the reboot feature is allowed to exist. So it is checked
	//     against a SECOND implementation that shares no code and no floating point in the
	//     part that matters: exact BigInt binomials, with the "at most as probable" test
	//     done by comparing integers rather than logs.
	{
		const C = (n, k) => {
			if (k < 0 || k > n) return 0n
			let r = 1n
			for (let i = 0n; i < BigInt(k); i++) r = (r * BigInt(n - Number(i))) / (i + 1n)
			return r
		}
		const exact = (a, b, c, d) => {
			const r1 = a + b, r2 = c + d, c1 = a + c, n = r1 + r2
			const w = (x) => C(r1, x) * C(r2, c1 - x)
			const obs = w(a)
			let num = 0n
			for (let x = Math.max(0, c1 - r2); x <= Math.min(r1, c1); x++) if (w(x) <= obs) num += w(x)
			return Number(num) / Number(C(n, c1))
		}
		// And the reference itself is anchored to a published value, so the two
		// implementations cannot be wrong the same way: Fisher's tea-tasting table
		// [3 1 / 1 3] is 0.4857142857 in every textbook and in R's fisher.test.
		const tea = exact(3, 1, 1, 3)
		let worst = 0, cases = 0
		for (const [cd, rd] of [[1, 16], [8, 8], [3, 11], [0, 5], [10, 2], [19, 4], [2, 3]]) {
			const r = run(world({ coldStarts: 20, coldDefects: cd, rebootStarts: 20, rebootDefects: rd }))
			const ref = exact(cd, 20 - cd, rd, 20 - rd)
			if (typeof r.p === "number") { worst = Math.max(worst, Math.abs(r.p - ref) / Math.max(ref, 1e-300)); cases++ }
		}
		check("the p-value agrees with an exact-integer Fisher",
			cases === 7 && worst < 1e-9 && Math.abs(tea - 0.4857142857) < 1e-9,
			`${cases}/7 tables compared, worst relative error ${worst.toExponential(2)}; ` +
			`reference on the tea-tasting table = ${tea.toFixed(10)} (want 0.4857142857)`)
	}

	// 8b. A defect attributed BY SESSION ID whose stamp predates that session's start is a
	//     record disagreeing with itself. It stays attributed and stays out of the window.
	{
		const root = join(dir, "backdated")
		mkdirSync(join(root, ".comm", "handoff"), { recursive: true })
		writeFileSync(join(root, ".comm", "handoff", "leader.log"),
			[{ v: 1, at: iso(60 * MIN), event: "start", agent: "leader", session: "a", source: "startup" },
			 { v: 1, at: iso(DAY), event: "defect", agent: "leader", ref: "FINDINGS.md#ledger-blame",
			   authored_at: iso(55 * MIN), authored_session: "a", found_at: iso(DAY) }]
				.map((l) => JSON.stringify(l)).join("\n") + "\n")
		const r = run(root)
		check("a defect stamped before its session is not in-window",
			r.cold.withDefect === 0 && r.cold.anyTime === 1 && r.defects.unattributable === 0,
			`in-window=${r.cold.withDefect}, in-session=${r.cold.anyTime}, unattributable=${r.defects.unattributable}`)
	}

	// 8-R2. An unreadable FILE is not one unreadable LINE. Review #4 measured the same tree
	//    answering WORSE at mode 000 and UNKNOWN at mode 644: making records HARDER to read
	//    turned a withdrawal into a published verdict, monotone in the wrong direction.
	{
		const root = world({ coldStarts: 20, coldDefects: 1, rebootStarts: 20, rebootDefects: 16 })
		const other = join(root, ".comm", "handoff", "helix.log")
		writeFileSync(other, Array.from({ length: 20 }, (_, k) =>
			JSON.stringify({ v: 1, at: iso(k * MIN), event: "defect", agent: "helix", ref: "FINDINGS.md#ledger-blame",
				authored_at: null, authored_session: null, found_at: iso(k * MIN) })).join("\n") + "\n")
		const readable = run(root)
		spawnSync("chmod", ["000", other])
		const locked = run(root)
		spawnSync("chmod", ["644", other])
		check("an unreadable FILE withdraws the verdict, not 1 from the pool",
			readable.verdict === "UNKNOWN" && locked.verdict === "UNKNOWN" && locked.unreadableFiles.length === 1,
			`mode 644 -> ${readable.verdict} (pool sees 20); mode 000 -> ${locked.verdict}, ` +
			`unreadableFiles=${locked.unreadableFiles.length}, unreadable lines=${locked.unreadable}`)
	}

	// 8-R2b. An unreadable DIRECTORY is not an empty one - the tool used to explain an I/O
	//    failure as a sampling shortfall, in bytes identical to a ledger with no records.
	{
		const root = join(dir, "lockeddir")
		mkdirSync(join(root, ".comm", "handoff"), { recursive: true })
		const absent = join(dir, "nodir"); mkdirSync(join(absent, ".comm"), { recursive: true })
		const before = run(absent)
		spawnSync("chmod", ["000", join(root, ".comm", "handoff")])
		const locked = run(root)
		spawnSync("chmod", ["755", join(root, ".comm", "handoff")])
		check("an unreadable directory is distinguishable from an empty one",
			locked.dirUnreadable === true && before.dirUnreadable === false && /I\/O failure/.test(locked.why),
			`absent -> dirUnreadable=${before.dirUnreadable}; mode 000 -> dirUnreadable=${locked.dirUnreadable}`)
	}

	// 8-R4. A stamp with a time and no zone is LOCAL. Stored as UTC it moved a defect 120
	//    minutes - eight windows - out of one arm's numerator and into the other's, and the
	//    pool never saw it because it was in-window at both ends.
	{
		const root = join(dir, "tz")
		mkdirSync(join(root, ".comm"), { recursive: true })
		const naive = rec(root, ["defect", "--agent", "leader", "--ref", "FINDINGS.md#ledger-blame", "--authored-at", "2026-09-04T12:05:00"])
		const zoned = rec(root, ["defect", "--agent", "leader", "--ref", "FINDINGS.md#ledger-blame", "--authored-at", "2026-09-04T12:05:00Z"])
		const offset = rec(root, ["defect", "--agent", "leader", "--ref", "FINDINGS.md#ledger-blame", "--authored-at", "2026-09-04T12:05:00+02:00"])
		check("a timestamp with no zone is refused, an explicit one is not",
			naive.status === EX_USAGE && zoned.status === 0 && offset.status === 0,
			`no zone -> exit ${naive.status}; Z -> ${zoned.status}; +02:00 -> ${offset.status}`)
	}

	// 8-R5a. A defect naming another AGENT's session id was scored against that agent's arm,
	//    and `mislabelled` stayed 0 because the A12 guard compares a different field. The
	//    crossing went through the session id, which no guard covered.
	{
		const root = join(dir, "crossagent")
		mkdirSync(join(root, ".comm", "handoff"), { recursive: true })
		const h = join(root, ".comm", "handoff")
		writeFileSync(join(h, "helix.log"),
			JSON.stringify({ v: 1, at: iso(0), event: "start", agent: "helix", session: "shared-id", source: "clear" }) + "\n")
		writeFileSync(join(h, "leader.log"),
			[{ v: 1, at: iso(0), event: "start", agent: "leader", session: "leader-own", source: "startup" },
			 { v: 1, at: iso(DAY), event: "defect", agent: "leader", ref: "FINDINGS.md#ledger-blame",
			   authored_at: null, authored_session: "shared-id", found_at: iso(DAY) }]
				.map((l) => JSON.stringify(l)).join("\n") + "\n")
		const r = run(root)
		check("a defect cannot reach another agent through a session id",
			r.reboot.withDefect === 0 && r.reboot.anyTime === 0 && r.defects.unattributable === 1,
			`helix reboot arm: ${r.reboot.withDefect} in-window / ${r.reboot.anyTime} in-session, ` +
			`pool=${r.defects.unattributable}`)
	}

	// 8-R5b. A repeated session id made attribution ambiguous, and first-wins resolved it
	//    silently toward the EARLIEST start - draining the reboot arm toward "clean".
	{
		const root = join(dir, "dupid")
		mkdirSync(join(root, ".comm", "handoff"), { recursive: true })
		writeFileSync(join(root, ".comm", "handoff", "leader.log"),
			[{ v: 1, at: iso(0), event: "start", agent: "leader", session: "same", source: "startup" },
			 { v: 1, at: iso(60 * MIN), event: "start", agent: "leader", session: "same", source: "clear" },
			 { v: 1, at: iso(DAY), event: "defect", agent: "leader", ref: "FINDINGS.md#ledger-blame",
			   authored_at: null, authored_session: "same", found_at: iso(DAY) }]
				.map((l) => JSON.stringify(l)).join("\n") + "\n")
		const r = run(root)
		check("a repeated session id is unusable, not first-wins",
			r.defects.unattributable === 1 && r.cold.anyTime === 0,
			`two starts sharing an id -> pool=${r.defects.unattributable}, charged to the earlier=${r.cold.anyTime}`)
	}

	// 9. A flag present with no value must refuse, not fall back to the default. The
	//    fixture is lopsided, so a silent default at --window 15 would print WORSE and
	//    read like a finding; the caller asked a question this tool never answered.
	{
		const root = world({ coldStarts: 20, coldDefects: 1, rebootStarts: 20, rebootDefects: 16 })
		const eaten = spawnSync(process.execPath, [self, "--root", root, "--window", "--json"], { encoding: "utf8" })
		check("a flag whose value was eaten is refused, not defaulted", eaten.status === EX_USAGE && !/verdict/.test(eaten.stdout),
			`--window --json -> exit ${eaten.status}, printed a verdict=${/verdict/.test(eaten.stdout)}`)
	}

	// 10. A record that names a DIFFERENT agent than the file holding it is scored to the
	//     file and the disagreement is surfaced. Every theft class this project has had
	//     worked by making the thief resolve to the victim's name.
	{
		const root = world({ coldStarts: 20, coldDefects: 20, rebootStarts: 20, rebootDefects: 0 })
		const f = join(root, ".comm", "handoff", "leader.log")
		writeFileSync(f, readFileSync(f, "utf8").replace(/"agent":"leader"/g, '"agent":"helix"'))
		const r = run(root)
		check("a row naming another agent is scored where it LIVES", r.mislabelled > 0 && r.cold.withDefect === 20,
			`mislabelled=${r.mislabelled}, cold ${r.cold.withDefect}/20 still scored in leader.log`)
	}

	// ---- the writer, and the one field that reaches the filesystem -------------------
	{
		const root = join(dir, "writer")
		mkdirSync(join(root, ".comm"), { recursive: true })

		// 11. A newline in a pointer must not forge a second record.
		const forged = `x","event":"start","agent":"leader\n{"v":1,"at":"${iso(0)}","event":"start","agent":"leader","session":"ghost","source":"startup"}`
		rec(root, ["start", "--agent", "leader", "--session", "s1", "--source", "startup"])
		// Authored just after that start, so this one DOES attribute — arm 13 then reads a
		// pool of exactly one, and that one is the admission below rather than this.
		rec(root, ["defect", "--agent", "leader", "--ref", forged, "--authored-at", new Date(Date.now() + 1000).toISOString()])
		const after = readRecords(join(root, ".comm", "handoff"), null)
		check("a newline in --ref cannot forge a record", after.records.length === 2 && after.unreadable === 0,
			`2 writes -> ${after.records.length} records, ${after.unreadable} unreadable`)

		// 12. A defect with no authored time is refused unless the caller admits it.
		const silent = rec(root, ["defect", "--agent", "leader", "--ref", "FINDINGS.md#ledger-blame"])
		const admitted = rec(root, ["defect", "--agent", "leader", "--ref", "FINDINGS.md#ledger-blame", "--authored-unknown"])
		check("an untimed defect is refused, admitted only out loud", silent.status === EX_USAGE && admitted.status === 0,
			`no flag -> exit ${silent.status}; --authored-unknown -> exit ${admitted.status}`)

		// 13. And once admitted it lands in the unknown pool rather than in an arm.
		const q = run(root)
		check("an admitted-unknown defect is unattributable, not scored",
			q.defects.unattributable === 1 && q.defects.attributed === 1,
			`unattributable=${q.defects.unattributable}, attributed=${q.defects.attributed}`)

		// 8-R8. An ordinary misconfiguration answered with a Node stack trace and exit 1.
		//     `record` is a human and field-stub interface; it must use this file's own
		//     error idiom, and a usage failure must be distinguishable from UNKNOWN.
		{
			const ro = join(dir, "iofail")
			mkdirSync(join(ro, ".comm"), { recursive: true })
			writeFileSync(join(ro, ".comm", "handoff"), "I am a file, not a directory\n")
			const r = rec(ro, ["start", "--agent", "leader", "--source", "startup"])
			check("an I/O failure is refused in this file's idiom, not a stack trace",
				r.status === EX_USAGE && /^ledger: /.test(r.stderr) && !/node:fs/.test(r.stderr),
				`handoff exists as a FILE -> exit ${r.status}, stderr starts "${(r.stderr || "").slice(0, 28).trim()}"`)
		}

		// 14. The agent name becomes a filename, so it is contained structurally.
		const esc = rec(root, ["start", "--agent", "../../../../tmp/pwned", "--source", "startup"])
		check("an agent name cannot traverse out of the log directory", esc.status === EX_USAGE && !existsSync("/tmp/pwned.log"),
			`exit ${esc.status}, /tmp/pwned.log exists=${existsSync("/tmp/pwned.log")}`)
	}

	// A SHORTFALL YOU CANNOT CLOSE MUST NOT BE REPORTED AS A SAMPLING PROBLEM.
	// Found against this instrument by the ~/Dev/work leader, who WAS the reboot: the owner
	// restarted him deliberately, and the start landed in the cold arm because nothing
	// survives a restart to say otherwise. The line still asked for "10 starts in each arm".
	// One variable between these two worlds: whether a single record carries `source: clear`.
	{
		const mk = (name, sources) => {
			const r = join(dir, name)
			mkdirSync(join(r, ".comm", "handoff"), { recursive: true })
			writeFileSync(join(r, ".comm", "handoff", "leader.log"), sources.map((src, k) =>
				JSON.stringify({ v: 1, at: new Date(Date.UTC(2026, 0, k + 1)).toISOString(), event: "start",
					agent: "leader", session: `s${k}`, source: src })).join("\n") + "\n")
			return run(r)
		}
		const unreachable = mk("unreach", ["startup", "startup", "startup"])
		const reachable = mk("reach", ["startup", "startup", "clear"])
		check("an arm that CANNOT fill says so, not 'needs 10'",
			/UNREACHABLE/.test(unreachable.why || "") && /needs \d+ starts/.test(reachable.why || ""),
			`only relaunches -> ${String(unreachable.why).slice(0, 46)}...; one clear -> ${String(reachable.why).slice(0, 34)}...`)
	}

	// ── THE SIGNAL THAT CROSSES THE RESTART ────────────────────────────────────────
	// The arm above proves the reboot arm can be UNREACHABLE. These prove the mechanism
	// that reaches it, and each of them arms the failure IT forbids rather than the
	// nearest failure that happens to be easy to stage (CLAUDE.md, amended 2026-09-04).
	// Every world below is `source: "startup"` throughout, so a `/clear` cannot reach the
	// arm behind the signal's back and flatter any of them. bin/restart-signal.mjs.
	{
		const mkSig = (name, recs) => {
			const r = join(dir, name)
			mkdirSync(join(r, ".comm", "handoff"), { recursive: true })
			writeFileSync(join(r, ".comm", "handoff", "leader.log"),
				recs.map((x) => JSON.stringify(x)).join("\n") + "\n")
			return run(r)
		}
		const st = (k, extra) => ({ v: 1, at: new Date(Date.UTC(2026, 0, k + 1)).toISOString(), event: "start",
			agent: "leader", session: `s${k}`, source: "startup", ...extra })
		const world = (name, sig, prev = "p") => mkSig(name, [st(0, {}), st(1, {}), st(2, { prev_session: prev, signal: sig })])

		// 15. THE ONE THAT MATTERS. Two identical worlds; the only difference is two
		//     seconds of age across the promise the armer made. A signal whose restart
		//     never came must not turn the next cold launch into a reboot — that is the
		//     mechanism's one real weakness and the reason it carries a TTL at all.
		//     The verdict TEXT is checked too: it is what a session actually reads.
		const fresh = world("sig-fresh", { src: "test", age_s: 899, ttl_s: 900 })
		const stale = world("sig-stale", { src: "test", age_s: 901, ttl_s: 900 })
		check("a signal fills the reboot arm, and a stale one leaves it unreachable",
			fresh.starts.reboot === 1 && stale.starts.reboot === 0 && stale.starts.cold === 3 &&
			/needs \d+ starts/.test(fresh.why || "") && /UNREACHABLE/.test(stale.why || ""),
			`age 899 of ttl 900 -> reboot=${fresh.starts.reboot}, "${String(fresh.why).slice(0, 24)}"; ` +
			`age 901 of the same ttl -> reboot=${stale.starts.reboot}, cold=${stale.starts.cold}, "${String(stale.why).slice(0, 24)}"`)

		// 16. The armer declares the promise, so the armer is the party that would extend
		//     it. A ttl of a billion seconds turns every later start into a reboot and
		//     nothing downstream could tell that from a real one.
		const over = world("sig-over", { src: "test", age_s: 100_000, ttl_s: 1e9 })
		const under = world("sig-under", { src: "test", age_s: 100, ttl_s: 1e9 })
		check("a promise longer than the ceiling is capped, not honoured",
			over.starts.reboot === 0 && under.starts.reboot === 1,
			`ttl 1e9, age 100000 -> reboot=${over.starts.reboot}; same ttl, age 100 -> reboot=${under.starts.reboot} (ceiling ${SIGNAL_TTL_MAX_S}s)`)

		// 17. A signal stamped in the FUTURE is a clock fault or a forgery, and it is the
		//     reading that would otherwise look freshest of all — a negative age passes
		//     every naive `age <= ttl` test ever written.
		const future = world("sig-future", { src: "test", age_s: -5, ttl_s: 900 })
		const past = world("sig-past", { src: "test", age_s: 5, ttl_s: 900 })
		check("an age from the future is not the freshest reading of all",
			future.starts.reboot === 0 && past.starts.reboot === 1,
			`age -5 -> reboot=${future.starts.reboot}; age +5 -> reboot=${past.starts.reboot}`)

		// 18. A signal with no promise and no measured age cannot be SHOWN fresh, and an
		//     unverifiable claim must not be given the benefit of the doubt — defaulting
		//     here would restore the guess `ttl_s` exists to remove.
		const noTtl = world("sig-nottl", { src: "test", age_s: 1, ttl_s: null })
		const noAge = world("sig-noage", { src: "test", age_s: null, ttl_s: 900 })
		const both = world("sig-both", { src: "test", age_s: 1, ttl_s: 900 })
		check("a signal that cannot be shown fresh is not counted as one",
			noTtl.starts.reboot === 0 && noAge.starts.reboot === 0 && both.starts.reboot === 1,
			`no ttl -> ${noTtl.starts.reboot}; no age -> ${noAge.starts.reboot}; both present -> ${both.starts.reboot}`)

		// 19. Every record written before this field existed carries `prev_session` and no
		//     `signal`. Refusing those would silently re-classify history on the day this
		//     shipped — the same class of harm as storing a verdict in the data.
		const legacy = mkSig("sig-legacy", [st(0, {}), st(1, {}),
			{ v: 1, at: new Date(Date.UTC(2026, 0, 3)).toISOString(), event: "start", agent: "leader",
			  session: "s2", source: "startup", prev_session: "p" }])
		const none = mkSig("sig-none", [st(0, {}), st(1, {}), st(2, {})])
		check("a record older than this mechanism keeps the arm it always had",
			legacy.starts.reboot === 1 && none.starts.reboot === 0,
			`prev_session with no signal field -> reboot=${legacy.starts.reboot}; neither -> ${none.starts.reboot}`)

		// 20. The armer does not always know a session id — a hand that restarts an agent
		//     knows it is restarting long before it knows what to call the predecessor. A
		//     fresh signal alone must reach the arm, or every human-armed restart is lost.
		const sigOnly = world("sig-only", { src: "hand", age_s: 3, ttl_s: 900 }, null)
		check("a fresh signal reaches the arm even with no predecessor id",
			sigOnly.starts.reboot === 1,
			`prev_session=null, signal fresh -> reboot=${sigOnly.starts.reboot}`)

		// 20b. THE BIAS MUST BE NAMED WHERE THE NUMBER IS READ. A reboot arm that holds only
		//      DECLARED restarts is not a general sample of restarts — a crashed session
		//      never closes, never arms, and lands in cold. The caveat must appear exactly
		//      when there is something to caveat, and stay silent otherwise, or it becomes
		//      boilerplate nobody reads. One variable: whether any start reached the arm.
		const withArm = fresh, withoutArm = stale
		check("the arm's sub-population is named when the arm is non-empty, and not before",
			withArm.caveats.length === 1 && /CRASHES/.test(withArm.caveats[0]) && withoutArm.caveats.length === 0,
			`reboot=${withArm.starts.reboot} -> ${withArm.caveats.length} caveat(s); ` +
			`reboot=${withoutArm.starts.reboot} -> ${withoutArm.caveats.length}`)

		// 20c. THE ARMER (`FINDINGS.md#armer`). The restart the clock used to lose: a note
		//      armed at the start of a long close, its session exiting at the end of it. The
		//      clock is SPENT in both worlds (4000 s of a 900 s promise); the one variable is
		//      how long the armer had been quiet when its successor claimed the note.
		const late = (q) => world(`sig-armer-q${q}`, { src: "test", age_s: 4000, ttl_s: 900, armer: "gone", quiet_s: q })
		const inside = late(120), outside = late(1000)
		check("an armer gone quiet inside the promise still scores its restart",
			inside.starts.reboot === 1 && outside.starts.reboot === 0,
			`clock spent; armer gone, quiet 120s -> reboot=${inside.starts.reboot}; quiet 1000s -> reboot=${outside.starts.reboot}`)

		// 20d. ...and ONLY a measured "gone" extends it. An armer ALIVE at the claim is a second
		//      session beside it, not its successor; `self` is a /clear, which `source`
		//      classifies; an unmeasured, negative or string quiet is not a measurement; a state
		//      this version does not know is not "gone" however it is spelled. Every case
		//      carries the quiet that promoted 20c, which is this arm's positive control.
		const cases = [["alive", "alive", 120], ["self", "self", 120], ["unknown", "unknown", 120],
			["GONE", "GONE", 120], ["nullq", "gone", null], ["negq", "gone", -5], ["strq", "gone", "120"]]
		const promoted = cases.filter(([tag, a, q]) =>
			world(`sig-armer-${tag}`, { src: "test", age_s: 4000, ttl_s: 900, armer: a, quiet_s: q }).starts.reboot !== 0).map(([tag]) => tag)
		check("only an armer measured GONE and quiet in time extends the clock",
			promoted.length === 0, promoted.length ? `promoted by: ${promoted.join(", ")}` : `${cases.length} near-misses, none promoted`)

		// 20f. A TWIN IS NOT A SECOND TRIAL (review #11 R1). Two recorders wrote each start
		//      twice, 50 ms apart, one carrying the note: the twin cut the first one's span, so
		//      the restart was excluded and its bare twin scored COLD. Both orders, because
		//      which recorder wins was never modelled. Control: the SAME two records under two
		//      session ids are two starts and are not merged.
		{
			const T = Date.UTC(2026, 0, 3)
			const at = (ms) => new Date(T + ms).toISOString()
			const hot = (ms, sid) => ({ v: 1, at: at(ms), event: "start", agent: "leader", session: sid, source: "startup",
				prev_session: "p", signal: { src: "test", age_s: 10, ttl_s: 900 } })
			const bare = (ms, sid) => ({ v: 1, at: at(ms), event: "start", agent: "leader", session: sid, source: "startup",
				prev_session: null, signal: null })
			const sigFirst = mkSig("twin-sig-first", [st(0, {}), st(1, {}), hot(0, "s2"), bare(50, "s2")])
			const sigLast = mkSig("twin-sig-last", [st(0, {}), st(1, {}), bare(0, "s2"), hot(50, "s2")])
			const two = mkSig("twin-control", [st(0, {}), st(1, {}), hot(0, "s2"), bare(50, "s3")])
			check("a twin start record is not a second trial, whichever twin carries the note",
				sigFirst.trials.reboot === 1 && sigFirst.starts.twins === 1 && sigLast.trials.reboot === 1 && sigLast.starts.twins === 1 &&
				two.starts.twins === 0 && two.starts.reboot + two.starts.cold === 4,
				`note on the 1st twin -> reboot trials ${sigFirst.trials.reboot}, twins ${sigFirst.starts.twins}; on the 2nd -> ${sigLast.trials.reboot}, ${sigLast.starts.twins}; ` +
				`control, two session ids -> twins ${two.starts.twins}, starts ${two.starts.reboot + two.starts.cold} (want 4)`)
		}

		// 20e. THE PATH THE CLAIMERS USE — `record start --signal-armer/--signal-quiet`, which
		//      the stub and `boot --hook` send. A value this version does not know is STORED,
		//      not refused: a refusal costs the whole start record, and 20d proves an unknown
		//      value cannot promote. One variable: the armer string.
		{
			const cli = (name, armer) => {
				const r = join(dir, name)
				mkdirSync(join(r, ".comm", "handoff"), { recursive: true })
				for (let k = 0; k < 2; k++) writeFileSync(join(r, ".comm", "handoff", "leader.log"), JSON.stringify(st(k, {})) + "\n", { flag: "a" })
				const w = rec(r, ["start", "--agent", "leader", "--source", "startup", "--session", "s9", "--signal-src", "test",
					"--signal-age", "4000", "--signal-ttl", "900", "--signal-armer", armer, "--signal-quiet", "60"])
				return { exit: w.status, q: run(r) }
			}
			const gone = cli("sig-cli-gone", "gone"), odd = cli("sig-cli-odd", "departed")
			check("the claimers' flags cross, and an unknown armer is stored, not refused",
				gone.exit === 0 && gone.q.starts.reboot === 1 && odd.exit === 0 && odd.q.starts.reboot === 0 && odd.q.records === 3,
				`--signal-armer gone -> exit ${gone.exit}, reboot=${gone.q.starts.reboot}; ` +
				`"departed" -> exit ${odd.exit}, reboot=${odd.q.starts.reboot}, records=${odd.q.records}`)
		}
	}

	// ── ARMED NOTES: the only state here that is about the future ──────────────────
	// A note is a restart DECLARED and not yet performed. Reporting it exists because the
	// mechanism's first real use showed nothing would have said so, and the failure was
	// silent by construction: an armed note that lapses costs the experiment its scarcest
	// event and leaves the record looking like an ordinary cold start.
	{
		const mkNote = (name, note) => {
			const r = join(dir, name)
			mkdirSync(join(r, ".comm", "handoff"), { recursive: true })
			mkdirSync(join(r, ".comm", "restart"), { recursive: true })
			writeFileSync(join(r, ".comm", "handoff", "leader.log"), JSON.stringify({ v: 1,
				at: new Date(Date.UTC(2026, 0, 1)).toISOString(), event: "start", agent: "leader",
				session: "s0", source: "startup" }) + "\n")
			writeFileSync(join(r, ".comm", "restart", "leader.json"), typeof note === "string" ? note : JSON.stringify(note) + "\n")
			return r
		}
		const note = (ageS, ttl) => ({ v: 1, at: new Date(Date.now() - ageS * 1000).toISOString(),
			agent: "leader", prev_session: "p", ttl_s: ttl, by: "test", by_pid: 1 })

		// 21. One variable — how long ago the note was written, across its own promise.
		const fresh = run(mkNote("note-fresh", note(60, 900)))
		const lapsed = run(mkNote("note-lapsed", note(1000, 900)))
		check("an armed note is reported, and one past its own promise says so",
			fresh.armed.notes.length === 1 && fresh.armed.notes[0].fresh === true &&
			lapsed.armed.notes.length === 1 && lapsed.armed.notes[0].fresh === false,
			`60s of a 900s promise -> fresh=${fresh.armed.notes[0] && fresh.armed.notes[0].fresh}; ` +
			`1000s of the same promise -> fresh=${lapsed.armed.notes[0] && lapsed.armed.notes[0].fresh}`)

		// 22. THE FAILURE THIS REPORTER COULD CAUSE. Taking the note is the claimer's job and
		//     its one-shot property is the whole mechanism; a reporter that consumed one
		//     would delete the restart it was reporting, and the boot row that printed it
		//     would be the thing that destroyed it. Read twice, must be there twice.
		const twice = mkNote("note-twice", note(60, 900))
		const first = run(twice), second = run(twice)
		check("reporting a note does not take it",
			first.armed.notes.length === 1 && second.armed.notes.length === 1 &&
			existsSync(join(twice, ".comm", "restart", "leader.json")),
			`two queries -> ${first.armed.notes.length} then ${second.armed.notes.length} note(s), file still present=${existsSync(join(twice, ".comm", "restart", "leader.json"))}`)

		// 23. A file sitting in that directory that this renders as SILENCE is the void-probe
		//     shape, and it is exactly the case where something else is writing there.
		const bad = run(mkNote("note-bad", "{ not json\n"))
		check("a note the ledger cannot read is counted, never silence",
			bad.armed.unreadable === 1 && bad.armed.notes.length === 0,
			`unparseable note -> unreadable=${bad.armed.unreadable}, notes=${bad.armed.notes.length}`)

		// 24. And a project that has simply never armed one must report NOTHING, or the row
		//     cries wolf at every session start in every project that does not use this.
		const bare = join(dir, "note-none")
		mkdirSync(join(bare, ".comm", "handoff"), { recursive: true })
		writeFileSync(join(bare, ".comm", "handoff", "leader.log"), JSON.stringify({ v: 1,
			at: new Date(Date.UTC(2026, 0, 1)).toISOString(), event: "start", agent: "leader",
			session: "s0", source: "startup" }) + "\n")
		const none = run(bare)
		check("a project with no restart directory reports no notes",
			none.armed.notes.length === 0 && none.armed.unreadable === 0,
			`no .comm/restart at all -> notes=${none.armed.notes.length}, unreadable=${none.armed.unreadable}`)

		// 24b. THE 2026-09-13 ACKNOWLEDGEMENTS: "LAPSED" three times under a leader that was
		//      alive and still working. A note long past its clock whose ARMER IS RUNNING has
		//      not lapsed - the restart it declared has not happened. One variable: whether
		//      (pid, start, boot) still names a live process. This process is the live armer;
		//      the same record with its start tick moved is a recycled pid, i.e. gone, and
		//      with no transcript to measure it falls back to the clock - which is spent.
		{
			const live = { ...note(4000, 900), by_pid: process.pid, by_start: startTimeOf(process.pid), by_boot: bootId() }
			const running = run(mkNote("note-running", live)).armed.notes[0] || {}
			const recycled = run(mkNote("note-recycled", { ...live, by_start: live.by_start + 1 })).armed.notes[0] || {}
			check("a note whose armer still runs has not lapsed; the same note, armer gone, has",
				running.fresh === true && running.basis === "running" && recycled.fresh === false && recycled.armer === "gone",
				`armer alive -> fresh=${running.fresh} basis=${running.basis}; start moved -> fresh=${recycled.fresh} armer=${recycled.armer}`)

			// 24c. An armer that has EXITED is judged from its last sign of life: its transcript's
			//      mtime. One variable: that mtime, either side of the promise. A dead pid with a
			//      start and boot is gone; the clock is spent in both.
			const tx = join(dir, "armer-transcript.jsonl")
			writeFileSync(tx, "{}\n")
			const dead = { ...note(4000, 900), by_pid: 4194303, by_start: 1, by_boot: bootId(), by_transcript: tx }
			const at = (sAgo) => { const t = new Date(Date.now() - sAgo * 1000); utimesSync(tx, t, t) }
			at(120); const quiet = run(mkNote("note-quiet", dead)).armed.notes[0] || {}
			at(2000); const silent = run(mkNote("note-silent", dead)).armed.notes[0] || {}
			check("an exited armer quiet inside its promise waits; quiet past it has lapsed",
				quiet.fresh === true && quiet.basis === "quiet" && silent.fresh === false && silent.armer === "gone",
				`transcript 120s old -> fresh=${quiet.fresh} basis=${quiet.basis}; 2000s old -> fresh=${silent.fresh} armer=${silent.armer}`)
		}

		// 25. WHOSE notes. Review #6 F10: every arm above asked an unfiltered ledger, so
		//     `armedNotes` could ignore `--agent` entirely - and it did - while all of them
		//     stayed green. A report that says "leader" at the top and shows another agent's
		//     armed restart is not a cosmetic error here: an armed note is the one piece of
		//     state a reader acts on IMMEDIATELY (re-arm it, or restart now), and acting on
		//     somebody else's is how two agents fight over one restart.
		//
		//     ONE VARIABLE, both directions, in ONE fixture holding two notes: the same
		//     directory answers `--agent leader` with one note and no filter with two. A
		//     filter that dropped everything would pass a "does not show app" check on its
		//     own, so the unfiltered read is the positive control that forbids it.
		const two = join(dir, "note-two-agents")
		mkdirSync(join(two, ".comm", "handoff"), { recursive: true })
		mkdirSync(join(two, ".comm", "restart"), { recursive: true })
		for (const who of ["leader", "app"]) {
			writeFileSync(join(two, ".comm", "handoff", `${who}.log`), JSON.stringify({ v: 1,
				at: new Date(Date.UTC(2026, 0, 1)).toISOString(), event: "start", agent: who,
				session: `s-${who}`, source: "startup" }) + "\n")
			writeFileSync(join(two, ".comm", "restart", `${who}.json`),
				JSON.stringify({ ...note(60, 900), agent: who }) + "\n")
		}
		const mine = run(two, ["--agent", "leader"])
		const all = run(two)
		const mineNames = (mine.armed.notes || []).map((x) => x.agent).sort()
		const allNames = (all.armed.notes || []).map((x) => x.agent).sort()
		// 26. THE COVARIATE, and the reason it is not inbox depth. The ~/Dev/work leader
		//     measured a crashed restart at 115 609 tokens against a declared one at 116 413:
		//     the CLEAN restart cost MORE, and the confound was 246 lines of report waiting on
		//     disk. My proposal was inbox depth; he refuted it with his own session #41 - empty
		//     mailbox, largest real queue of his last five boots - so that covariate would have
		//     been ANTICORRELATED with the truth on the case that motivated it. This is his
		//     replacement: files newer than the last recorded start.
		//
		//     ONE VARIABLE - a file touched between two starts - and the first start is the
		//     control in the other direction: it has no previous start to count against, so it
		//     must be `null` and NEVER 0. A fabricated 0 would put an invented point in the
		//     arm this whole file exists to fill.
		//
		//     An incomplete walk is null too, and that is not decoration: the first version of
		//     `pendingSince` returned a confident 0 because `statSync` was missing from this
		//     file's import list and a bare catch ate every ReferenceError. Review #6 F9's
		//     class, re-committed by hand an hour after being fixed elsewhere.
		{
			const cov = join(dir, "covariate")
			mkdirSync(join(cov, "src"), { recursive: true })
			mkdirSync(join(cov, ".comm", "handoff"), { recursive: true })
			writeFileSync(join(cov, "src", "a.txt"), "a\n")
			const rec = (sess) => spawnSync(process.execPath, [self, "record", "start", "--agent", "leader",
				"--root", cov, "--source", "startup", "--session", sess, "--pending-auto", "--quiet"], { encoding: "utf8" })
			const readBack = () => readFileSync(join(cov, ".comm", "handoff", "leader.log"), "utf8")
				.trim().split("\n").map((l) => JSON.parse(l))
			rec("first")
			// mtime resolution is not infinite: the touched file must be provably newer than
			// the start it is counted against, or this arm measures the clock.
			const t = Date.now(); while (Date.now() - t < 1100) { /* past one whole second */ }
			writeFileSync(join(cov, "src", "b.txt"), "b\n")
			rec("second")
			const got = readBack()
			const firstNull = got[0] && got[0].pending === null
			const secondCounted = got[1] && got[1].pending === 1
			check("the covariate counts what was waiting, and invents nothing for the first start",
				firstNull && secondCounted,
				`first start (no previous to count against) -> ${got[0] && JSON.stringify(got[0].pending)} (want null, never 0); ` +
				`one file touched, second start -> ${got[1] && JSON.stringify(got[1].pending)} (want 1)`)
		}

		check("armed notes answer the agent that was asked about",
			mineNames.length === 1 && mineNames[0] === "leader" && allNames.length === 2,
			`--agent leader -> ${JSON.stringify(mineNames)} (want ["leader"]); ` +
			`unfiltered -> ${JSON.stringify(allNames)} (control: both must still be visible)`)
	}

	console.log(`\n${failed ? `✗ ${failed} ledger propert(y/ies) NOT demonstrated` : "✓ every ledger property demonstrated by a moved variable"}\n`)
	process.exit(failed ? 1 : 0)
}

if (has("--prove-red")) proveRed()
else if (ARGV[0] === "record") writeRecord()
else query()
