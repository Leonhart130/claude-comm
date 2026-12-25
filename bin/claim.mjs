#!/usr/bin/env node
/**
 * Claude Toolbox RESOURCE CLAIMS — the thing an agent is HOLDING, written down.
 *
 *   node bin/claim.mjs take <resource> --purpose "what for" [--pid <holder>] [--agent <name>] [--force] [--quiet]
 *   node bin/claim.mjs list [--json]
 *   node bin/claim.mjs release <resource> [--force] [--quiet]
 *   node bin/claim.mjs ... --root <project>    another project's claims, not the one above your cwd
 *
 * WHY THIS FILE EXISTS. Two agents in ONE project root collided over a port on
 * 2026-09-04 and killed each other's dev servers. **The failure is not transport**, which
 * is why a bigger bus would not have prevented it: both had a hub, both were reachable,
 * and neither could see the other, because nothing in this toolkit has ever had a concept
 * of a thing an agent is HOLDING. `bin/comm.mjs` knows senders and refs; it does not know
 * a port, a socket or a server exists.
 *
 * The `~/Dev/mira` leader measured what makes it expensive, and it is not the collision:
 * **three of his applications declared port 4173, and two agents started in parallel would
 * each have read the result as a broken test rather than a port conflict** — so both would
 * have searched in the wrong place, separately, for as long as it took. A conflict that
 * announces itself is cheap. This one does not.
 *
 * 2026-09-05: he reported three agents and SIX ports scheduled (PostgREST 54331, GoTrue
 * 54332, dev 5174/5175, preview 4174/4175). `FINDINGS.md#claim-file` said "deliberately not
 * next — a second collision would outrank the current plan; a near-miss does not." That
 * line is superseded by his table, not by impatience: the condition it named is met.
 *
 * ── THREE PROPERTIES, each of them a way to build this wrong ─────────────────────────────
 *
 * 1. A STALE CLAIM IS DIAGNOSABLE, NEVER AUTHORITATIVE. The holder's identity is in the
 *    file, so a reader can see the process is gone — and a claim whose holder is gone is
 *    EVIDENCE OF A CRASH, not a lock that outlived the thing that took it. A naive version
 *    blocks everybody forever on the first agent that dies, which is the one state this
 *    ships with an arm for.
 *
 *    Identity is (pid, start time, boot id), NEVER pid alone — `bin/session-registry.mjs`
 *    property 1, and the same reason: pids are recycled, and a recycled pid answering
 *    "held" confidently is exactly the wrong answer this file exists to prevent. That
 *    resolution is IMPORTED rather than rewritten; it has been written twice in this repo
 *    already and a third copy is how two lists start disagreeing.
 *
 * 2. IT ADVISES, IT DOES NOT ENFORCE. Nothing here opens a port, kills a process or blocks
 *    a call. A mutex that every agent can delete is a promise the filesystem does not make,
 *    and writing one would put a guarantee in the design that the mechanism cannot keep.
 *    What it buys is that a collision becomes DIAGNOSABLE in one command instead of looking
 *    like a broken test.
 *
 * 3. BYTES IT CANNOT READ ARE SET ASIDE, NEVER DROPPED: an unreadable claim
 *    means something wrote here that should not have, and deleting it destroys the only
 *    evidence of the writer. Review #6 F6 was this rule applied to one branch and not its
 *    neighbour, so it is stated once here and applied to every refusal.
 *
 * NOT THE BUS. It imports one sibling and, on `take` only, spawns the bus ONCE to ask who
 * the caller is — because the alternative was a third rule for identity in a repository
 * whose stated rule is that there is one (review #7 F11). It is a short-lived process over a
 * directory of small files. The file is the artifact; there is no daemon, no transport and
 * nothing to keep in sync.
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, renameSync, unlinkSync, existsSync } from "node:fs"
import { join, dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { startTimeOf, bootId, sessionPid, processState } from "./session-registry.mjs"

// --help: this header's usage lines and NOTHING else - no window, no mail, no write (A92). The field's .comm/README.md is
// generated from the same lines, so the two cannot disagree (the owner, 2026-10-24: docs every user can trust are current).
if (process.argv.includes("--help")) {
	console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
		.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
	process.exit(0)
}

const SCHEMA = 1
const ARGV = process.argv.slice(2)
const has = (f) => ARGV.includes(f)
const opt = (flag, dflt = null) => {
	const i = ARGV.indexOf(flag)
	if (i === -1) return dflt
	const v = ARGV[i + 1]
	// A flag whose value was eaten by the next flag is refused, never defaulted — the rule
	// every tool here shares.
	if (v === undefined || v.startsWith("--")) die(`${flag} needs a value`)
	return v
}
const EX_USAGE = 64, EX_HELD = 3, EX_IO = 65
const die = (m, code = EX_USAGE) => { process.stderr.write(`claim: ${m}\n`); process.exit(code) }
// An unknown flag REFUSES and does nothing (A162; work's letter 219: `--status --agent x` armed a relay), before any read of a session, a window or a file.
const KNOWN = new Set(["--force","--json","--quiet"]), VALUED = new Set(["--purpose","--pid","--agent","--root"])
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
const refused = refusal("claim", ARGV, { known: KNOWN, valued: VALUED, words: 2 })
if (refused) { process.stderr.write(refused); process.exit(2) }

/**
 * A RESOURCE NAME BECOMES A FILENAME, so it is contained structurally rather than trusted —
 * the same boundary rule as the agent name of the hook stub's start row,
 * duplicated rather than imported because each file guards its own filesystem edge.
 *
 * `:` is allowed where those two forbid it, because the names people actually want are
 * `port:4173` and `socket:pg`. It is an ordinary character in a POSIX filename; `/` and
 * `..` are what must not get through, and they do not.
 */
const RESOURCE_OK = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/
export const safeResource = (r) => typeof r === "string" && RESOURCE_OK.test(r) && !r.includes("..")

export function claimsDir(root) { return join(resolve(root), ".comm", "claims") }
export function claimPath(root, resource) {
	if (!safeResource(resource)) return null
	return join(claimsDir(root), `${resource}.json`)
}

/**
 * Is the process named by this record still the process that wrote it?
 *
 * Three ways to be gone, and none of them may read as held:
 *   · the pid is not running at all;
 *   · the pid is running but started at a different time — RECYCLED, a different program;
 *   · the machine rebooted, so "ticks since boot" is not comparable at all.
 *
 * A record written before this file carried `start`/`boot` cannot be judged on them, and is
 * reported as `unknown` rather than as either answer. Guessing "held" would block everyone
 * on an old file; guessing "gone" would hand somebody else a live port.
 */
export function holderState(rec) {
	// The rule lives in session-registry.mjs since 2026-09-18 — a restart note judges its
	// armer by it too, and this file cannot be imported (it parses --root at load).
	const s = processState({ pid: rec && rec.pid, start: rec && rec.start, boot: rec && rec.boot })
	return s === "alive" ? "held" : s
}

/** Set bytes aside under a name nothing claims, and report where they went. */
function setAside(p, why) {
	const aside = `${p}.${why}.${Date.now()}`
	try { renameSync(p, aside) } catch { return null }
	return aside
}

/**
 * Read one claim. `{ state, rec, path, setAside? }` — `state` is derived here and NEVER
 * stored, so the rule that decides "gone" can be corrected later and every file ever
 * written is re-read under it.
 */
export function read(root, resource, { mayMove = true } = {}) {
	const p = claimPath(root, resource)
	if (!p) return { state: "invalid", path: null }
	let text
	try { text = readFileSync(p, "utf8") }
	catch (e) {
		// ENOENT is "nobody is holding it", the common and correct case. Anything else is a
		// claim that may be sitting right there, and reporting it as free is the comfortable
		// lie this toolkit refuses everywhere else.
		if (e && e.code === "ENOENT") return { state: "free", path: p }
		return { state: "unreadable", path: p, why: (e && e.message) || String(e) }
	}
	let rec = null
	try { rec = JSON.parse(text) } catch {}
	if (!rec || typeof rec !== "object" || rec.v !== SCHEMA) {
		// A READ THAT MOVES FILES IS NOT A READ (review #7 F8). `list` is what `bin/boot.mjs`
		// spawns at every session start of every field project, and it renamed corrupt records
		// out from under the directory listing that had just gated the spawn - so the row said
		// nothing, and the second boot could not even see the file to say nothing about. Only
		// the verbs that must take the path (`take`, `release`) set bytes aside; a reader
		// reports them where they are.
		return { state: "corrupt", path: p, setAside: mayMove ? setAside(p, "corrupt") : null, why: "not a claim this version can read" }
	}
	return { state: holderState(rec), rec, path: p }
}

function allClaims(root) {
	const dir = claimsDir(root)
	let names = []
	try { names = readdirSync(dir).filter((f) => f.endsWith(".json")).sort() }
	catch { return [] }
	return names.map((f) => {
		const resource = f.slice(0, -5)
		return { resource, ...read(root, resource, { mayMove: false }) }
	})
}

// ── CLI ────────────────────────────────────────────────────────────────────────────────

/**
 * WHERE THE CLAIMS DIRECTORY IS — and the first version of this line was
 * `resolve(opt("--root", process.cwd()))`, which is the defect review #7 F1 measured.
 *
 * cwd is where the AGENT stands, not where the project is, and five of the six agents in
 * `~/Dev/mira` live in subdirectories. Each got its own `.comm/claims/` and none could see
 * the others: three agents, three holders of `port:4173`, three exit-0s, and the leader's
 * boot counting one. A tool whose entire value is that two agents look at the SAME file may
 * not choose that file from the caller's cwd.
 *
 * The bus has walked UP for `.comm/config.json` since its first commit (`comm.mjs`'s
 * findRoot) and answers correctly from the very directory that split this. So this walks up
 * too — from `--root` when given, from cwd otherwise.
 *
 * `--root` remains a starting point rather than a licence: `bin/boot.mjs` passes a project
 * root (found immediately) and the arms below pass a scratch directory that is not a project
 * at all (honoured as given, because it is explicit). What is refused is the implicit case
 * with no project above it — creating a claims directory there is how the registry splits
 * silently, and silence is the whole failure.
 */
function findRoot(start) {
	let dir = resolve(start)
	for (;;) {
		if (existsSync(join(dir, ".comm", "config.json"))) return dir
		const up = dirname(dir)
		if (up === dir) return null
		dir = up
	}
}
const ROOT_FLAG = opt("--root", null)
const ROOT = findRoot(ROOT_FLAG || process.cwd()) || (ROOT_FLAG ? resolve(ROOT_FLAG) : null)
const requireRoot = () => {
	if (!ROOT) die(`no project at or above ${process.cwd()} carries .comm/config.json.\n` +
		`  A claims directory created here would be invisible to every other agent — which is the one\n` +
		`  thing this tool exists to prevent. cd into the project, or pass --root <project>.`)
}

/**
 * Positional arguments, with the value-taking flags' values excluded.
 *
 * The list of BOOLEAN flags is explicit rather than inferred. The first version guessed —
 * "a token after a flag is that flag's value unless the flag is --force or --json" — which
 * is a rule that silently swallows the resource name the day somebody adds a third boolean.
 * A guess in an argument parser is how `claim take port:4173 --force` loses its resource.
 */
const BOOLEAN_FLAGS = new Set(["--force", "--json", "--quiet"])
function positional(n) {
	const out = []
	for (let i = 0; i < ARGV.length; i++) {
		const a = ARGV[i]
		if (a.startsWith("--")) { if (!BOOLEAN_FLAGS.has(a)) i++; continue }
		out.push(a)
	}
	return out[n]
}
// THE VERB IS A POSITIONAL, resolved by the parser that knows which flags take values.
// It was `ARGV.find((a) => !a.startsWith("--"))` — the guess the comment above rejects,
// nine lines from the comment rejecting it (review #7 F12). `claim --root R take x` died
// with a usage error while `claim take x --root R` worked, and a flag value that happened
// to read `release` would have dispatched the destructive verb.
const verb = positional(0) || ""

/**
 * Is this claim held by ME? "Me" is the SESSION, not this command — a second `claim take`
 * from the same agent must refresh its own claim rather than refuse it, and the two run in
 * different processes. Compared against the CLI's own pid too, for the `holder: "self"` case.
 */
function isMine(rec) {
	if (!rec) return false
	const sp = sessionPid()
	return rec.pid === process.pid || (sp && rec.pid === sp)
}

/**
 * THE ONE RENDERER. `bin/boot.mjs` printed its own sentence for the same record and keyed on
 * `state` alone, so a claim whose `holder` is `"self"` — the pid of a command that has since
 * exited, exactly as this tool predicted on stderr when it wrote it — was reported to the
 * next agent at every session start as `a crash, not a stale lock` (review #7 F14). The
 * record has carried the field that tells them apart since the day it shipped; no reader
 * read it. Two readers with two sentences is how they start disagreeing, so there is one,
 * it is exported, and `list --json` carries its answer to boot rather than boot re-deriving.
 */
export function verdict(c) {
	switch (c.state) {
		case "held": return { mark: "●", note: "" }
		// WHAT THE EVIDENCE ACTUALLY CARRIES, and it is less than this used to say. The note
		// read "a crash, not a stale lock" for every holder but "self" - and review #8 C6
		// measured a process named `claude` taking a claim and exiting CLEANLY: nothing
		// crashed, and the row accused it anyway. `holder:"session"` is set whenever
		// sessionPid() finds an ancestor named `claude` (below), INCLUDING an ephemeral
		// `claude -p` child, so a clean exit without a release is an ordinary event.
		//
		// A record cannot distinguish a crash from a forgotten release: both leave a live
		// claim behind a dead pid, and nothing on disk says which. So the note names the
		// state it can see - the holder is gone and the claim was never released - and stops
		// naming a cause it cannot. This row's whole purpose is to be believed by another
		// agent, and "a crash" sends them looking for one. `boot.mjs`'s field: row renders
		// this same string, so the accusation reached every boot of every project.
		case "gone": return c.rec && c.rec.holder === "self"
			? { mark: "✗", note: "the COMMAND that took this has exited - no session ever held it and nothing crashed; --pid names the process that does" }
			: { mark: "✗", note: "HOLDER IS GONE and the claim was never released - a crash OR a clean exit that forgot to; the record cannot tell which. Not a lock that merely expired" }
		case "corrupt": return { mark: "?", note: c.setAside
			? `bytes this version cannot read, SET ASIDE at ${c.setAside} - something wrote here that should not have`
			: `BYTES THIS VERSION CANNOT READ, still at ${c.path} - something wrote here that should not have` }
		case "unreadable": return { mark: "?", note: `COULD NOT BE READ (${c.why}) - it may be live, and nothing here has touched it` }
		case "unknown": return { mark: "?", note: "holder CANNOT BE JUDGED (no start time, or written before this machine rebooted)" }
		case "free": return { mark: "·", note: "not claimed" }
		default: return { mark: "?", note: c.state }
	}
}

function describe(c) {
	// A name the bus did not confirm is printed as such: `by` is the one field that tells the
	// next agent whose terminal to walk to, and review #7 F11 found it reading "unnamed" for
	// every claim taken in the field's ordinary configuration.
	const src = c.rec && c.rec.by_source && c.rec.by_source !== "bus" ? ` [name ${c.rec.by_source}, unconfirmed]` : ""
	const who = c.rec ? `${c.rec.by || "someone"}${src} (pid ${c.rec.pid})` : "an unreadable record"
	const what = c.rec && c.rec.purpose ? ` for ${JSON.stringify(c.rec.purpose)}` : ""
	const when = c.rec && c.rec.at ? ` since ${c.rec.at}` : ""
	return `${who}${what}${when}`
}

/**
 * WHOSE NAME GOES IN `by`, and why this file asks the bus instead of answering itself.
 *
 * It read `--agent`, then `CLAUDE_COMM_AGENT`, then `"unnamed"` — a THIRD rule for identity
 * in a repository whose stated rule is that there is one (`CLAUDE.md`: *an agent name comes
 * from `.comm/config.json`, never from message text*). In the field's normal configuration
 * nobody exports that variable, so every claim taken by an agent the bus can name perfectly
 * well recorded `unnamed` (review #7 F11) — in the one field that tells the next agent whose
 * terminal to walk to.
 *
 * So it asks the bus, the same way the generated hook stub does: `comm.mjs whoami
 * --agent-root <cwd>`. That costs one short-lived spawn on `take` only; `list` and `release`
 * ask nobody. A `--agent` that CONTRADICTS the bus is refused rather than believed, which is
 * the rule `comm send` already enforces on `--from` (A6) — identity is not a thing to type.
 */
function busName() {
	const commPath = join(dirname(fileURLToPath(import.meta.url)), "comm.mjs")
	if (!existsSync(commPath)) return null
	const r = spawnSync(process.execPath, [commPath, "whoami", "--agent-root", process.cwd()],
		{ encoding: "utf8", timeout: 5000 })
	// Exit 1 is "no agent resolves here" and is a legitimate answer, not a failure: this
	// command is often run from a directory that is on no roster. Either way the fallback
	// below records WHERE the name came from, so no reader has to assume.
	if (r.status !== 0) return null
	const name = String(r.stdout || "").trim()
	return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name) ? name : null
}

function take() {
	requireRoot()
	const resource = positional(1)
	if (!resource) die("take needs a resource name, e.g. `take port:4173 --purpose \"vite dev server\"`")
	if (!safeResource(resource)) die(`a resource name must match ${RESOURCE_OK} and contain no "..", got ${JSON.stringify(resource)}`)
	const purpose = opt("--purpose", null)
	// A claim with no purpose is a lock, and this is not a lock. The whole value is that the
	// next agent reads WHY the thing is held and can decide; "held by pid 4242" tells them
	// nothing they can act on.
	if (!purpose) die("take needs --purpose: a claim nobody can read the reason for is a lock, and this does not lock anything")

	const cur = read(ROOT, resource)
	if (cur.state === "unreadable") die(`${cur.path} could not be read (${cur.why}) — refusing rather than overwriting a claim that may be live`, EX_IO)
	if (cur.state === "corrupt") {
		process.stderr.write(`claim: the record at ${cur.path} was not readable and was set aside at ${cur.setAside} — taking the resource\n`)
	}
	if (cur.state === "held" && !isMine(cur.rec) && !has("--force")) {
		// 🔴 THE REFUSAL NAMES WHO WAS REFUSED, not only who holds it. Reported 2026-09-10 by
		// the leader of ~/Dev/atlas with two transcripts taken from two different sessions
		// ten minutes apart: they were IDENTICAL TO THE CHARACTER, so nothing in the output
		// could say which agent had been turned away. That matters beyond tidiness - the open
		// measurement in FINDINGS.md is "two DISTINCT agents refuse each other", and a refusal
		// that cannot name the asker cannot carry that property. The transcript had to be
		// believed rather than read.
		//
		// His own second measurement then proved the point twice over: his expert ran from the
		// project ROOT, so the bus named it `leader` - a distinct session with an identical
		// name - and neither of them saw it until the cwd appeared in a report. With this line
		// that mistake is visible in the refusal itself, at the moment it happens.
		const asker = busName() || "unnamed"
		process.stdout.write(`HELD by ${describe(cur)} - you are asking as "${asker}"\n  nothing has been changed. This is advice, not a lock: --force takes it over and says so.\n`)
		process.exit(EX_HELD)
	}
	if (cur.state === "gone") {
		// THE STATE THIS TOOL EXISTS FOR. Not "the lock expired" — the holder crashed, and
		// that is a fact worth printing rather than a condition to clear silently. Unless the
		// record says `holder: "self"`, in which case nothing crashed: the tool itself wrote a
		// claim held by a command it knew would exit (review #7 F14). Same renderer as `list`.
		process.stderr.write(`claim: ${resource} was claimed by ${describe(cur)} — ${verdict(cur).note}. Taking it.\n`)
	}
	if (cur.state === "unknown") {
		process.stderr.write(`claim: ${resource} carries a record whose holder cannot be judged (no start time or written before a reboot). Taking it, and saying so rather than guessing either way.\n`)
	}
	if (cur.state === "held" && has("--force") && !isMine(cur.rec)) {
		process.stderr.write(`claim: FORCING ${resource} away from ${describe(cur)} — that process is alive and does not know.\n`)
	}

	// WHOSE PID GOES IN THE FILE, and the first version of this got it exactly wrong.
	//
	// It recorded `process.pid` — the pid of THIS CLI, which exits milliseconds later. Every
	// claim therefore read as "HELD BY A DEAD PROCESS: a crash" within one second of being
	// taken, and the boot row said so about a resource nobody had crashed on. Six arms were
	// green while it did this: not one of them took a claim THROUGH the CLI and then read it
	// back, they all wrote fixture records with a pid chosen by the test. The measurement
	// that caught it was running the tool for real against a field project.
	//
	// The holder is whatever will still be alive while the resource is held:
	//   · `--pid <n>` when the caller knows it — a dev server, a container, a socket owner;
	//   · otherwise the SESSION, resolved by the one implementation this repo has of "which
	//     process is the agent" (`bin/session-registry.mjs`), because "this agent is holding
	//     port 4173" outlives every command the agent runs;
	//   · and if neither can be resolved, the CLI's own pid with `holder: "self"` recorded,
	//     so a reader can see the claim will read as gone immediately rather than wonder.
	const explicitPid = opt("--pid", null)
	let holderPid = null, holderKind = null
	if (explicitPid !== null) {
		holderPid = Number(explicitPid)
		if (!Number.isFinite(holderPid) || holderPid <= 0) die(`--pid must be a positive number, got ${JSON.stringify(explicitPid)}`)
		if (startTimeOf(holderPid) === null) die(`--pid ${holderPid} is not running — a claim for a dead holder is the state this tool reports, not one it writes`)
		holderKind = "explicit"
	} else {
		const sp = sessionPid()
		if (sp && startTimeOf(sp) !== null) { holderPid = sp; holderKind = "session" }
		else { holderPid = process.pid; holderKind = "self" }
	}
	if (holderKind === "self" && !has("--quiet")) {
		process.stderr.write(`claim: no agent session could be resolved, so this claim is held by the pid of this command (${holderPid}) and will read as GONE as soon as it exits. Pass --pid <n> for the process that actually holds ${resource}.\n`)
	}

	const declaredName = opt("--agent", null)
	const declaredEnv = (process.env.CLAUDE_COMM_AGENT || "").trim() || null
	const asked = busName()
	if (declaredName && asked && declaredName !== asked)
		die(`--agent ${JSON.stringify(declaredName)}, but the bus says this directory is ${JSON.stringify(asked)} — a claim's name is asked, never typed`)
	// A NAME THE BUS WAS ASKED ABOUT AND REFUSED is not the same as a name nobody could
	// check, and writing the first as if it were the second is review #7 F4's defect — the
	// declared-but-refused state read as honoured — reproduced one file over. `comm.mjs`
	// answers nothing for a CLAUDE_COMM_AGENT that is not in the roster (a typo, or a
	// deliberate off-bus declaration), so when a bus is present here and still could not
	// name us, the record says so and so does stderr.
	const busIsHere = !!(ROOT && existsSync(join(ROOT, ".comm", "config.json")))
	const typed = declaredName || declaredEnv
	const by = asked || typed || "unnamed"
	const by_source = asked ? "bus"
		: !typed ? "none"
		: busIsHere ? "refused-by-bus"
		: declaredName ? "flag" : "env"
	if (by_source === "refused-by-bus" && !has("--quiet"))
		process.stderr.write(`claim: the bus in ${ROOT} does not know ${JSON.stringify(by)}, so this claim records a name it REFUSED rather than one it confirmed. The next reader is told.\n`)

	const rec = {
		v: SCHEMA, at: new Date().toISOString(), resource,
		by, by_source,
		pid: holderPid, start: startTimeOf(holderPid), boot: bootId(), holder: holderKind,
		purpose,
	}
	const p = claimPath(ROOT, resource)
	try {
		mkdirSync(dirname(p), { recursive: true })
		const tmp = `${p}.tmp.${process.pid}`
		writeFileSync(tmp, JSON.stringify(rec) + "\n")
		renameSync(tmp, p)
	} catch (e) { die(`cannot write ${p}: ${(e && e.code) || e}`, EX_IO) }
	if (!has("--quiet")) process.stdout.write(`claimed ${resource} -> ${p}\n  ${JSON.stringify(rec)}\n`)
}

function list() {
	requireRoot()
	// `who` and `note` travel in the JSON so that bin/boot.mjs, the reader that prints this at
	// every session start, renders THIS answer instead of deriving a second one from `state`.
	const cs = allClaims(ROOT).map((c) => ({ ...c, ...verdict(c), who: describe(c) }))
	if (has("--json")) { process.stdout.write(JSON.stringify({ root: ROOT, claims: cs }) + "\n"); return }
	if (!cs.length) { process.stdout.write(`no claims in ${claimsDir(ROOT)}\n`); return }
	for (const c of cs) process.stdout.write(`  ${c.mark} ${c.resource.padEnd(20)} ${c.who}${c.note ? `  <- ${c.note}` : ""}\n`)
}

function release() {
	requireRoot()
	const resource = positional(1)
	if (!resource) die("release needs a resource name")
	if (!safeResource(resource)) die(`a resource name must match ${RESOURCE_OK}, got ${JSON.stringify(resource)}`)
	const cur = read(ROOT, resource)
	if (cur.state === "free") { process.stdout.write(`${resource} was not claimed\n`); process.exit(0) }
	// PROPERTY 3, IN THE BRANCH IT WAS MISSING FROM. `take` refuses to overwrite bytes it
	// cannot read; `release` unlinked them — and because the record was unreadable, `isMine`
	// was false, `state` was never "held", and the --force this file calls its one destructive
	// act was never asked for either (review #7 F6). Review #6 F6 was this same rule applied
	// to one branch and not its neighbour, in the file whose header cites review #6 F6.
	if (cur.state === "unreadable")
		die(`${cur.path} could not be read (${cur.why}) — refusing to delete a claim that may be live. Move it aside by hand if you mean to.`, EX_IO)
	if (cur.state === "corrupt") {
		// read() has already moved the bytes; there is nothing left to unlink, and printing
		// "released" would claim an action nobody took on a claim nobody could read.
		process.stdout.write(`${resource} carried bytes this version cannot read; they were SET ASIDE at ${cur.setAside} and the resource is now free\n`)
		process.exit(0)
	}
	if (cur.state === "unknown" && !has("--force"))
		die(`${resource} carries a record whose holder cannot be judged (no start time, or written before this machine rebooted) — it may be live, and deleting it destroys the only evidence of who wrote it. --force if you mean it.`, EX_HELD)
	// Releasing SOMEBODY ELSE's live claim is the one destructive thing here, so it is the
	// one thing that needs saying out loud rather than doing quietly.
	if (cur.state === "held" && !isMine(cur.rec) && !has("--force"))
		die(`${resource} is held by ${describe(cur)} and that process is alive — --force if you mean it`, EX_HELD)
	try { unlinkSync(cur.path) } catch (e) { die(`cannot remove ${cur.path}: ${(e && e.code) || e}`, EX_IO) }
	if (!has("--quiet")) process.stdout.write(`released ${resource}\n`)
}

// ── negative control ───────────────────────────────────────────────────────────────
// DISPATCH LAST, and that is not style. Function declarations hoist and `const` does not,
// so a dispatch at the top ran `positional()` before `BOOLEAN_FLAGS` existed and every verb
// died with a ReferenceError - caught by this tool's own arms (test/claim-red.mjs) on their
// first run, all six red at once, which is what a suite is for.
if (verb === "take") take()
else if (verb === "list") list()
else if (verb === "release") release()
// --pid BELONGS IN THE USAGE LINE, and it was only ever documented in an error message
// you see AFTER getting it wrong. Reported 2026-09-10 by the leader of ~/Dev/atlas on his
// FIRST real use, holding a shared vite port: without --pid the claim binds to the agent
// SESSION, and a port outlives a session and dies before it - so --pid is exactly the flag
// that changes the answer for the resource people actually claim. The one place it was
// written down was the "gone" verdict, which is to say: after the damage.
else die("usage: claim.mjs take <resource> --purpose <why> [--pid <the process that HOLDS it>]\n" +
	"                 | list | release <resource> [--force]   [--root <dir>]\n" +
	"  --pid matters: without it the claim is bound to your SESSION, and a port outlives a session.")
