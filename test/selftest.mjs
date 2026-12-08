#!/usr/bin/env node
/**
 * Claude Toolbox SELF-TEST — an end-to-end proof that the bus delivers, using real
 * installed hooks and real `claude -p` sessions.
 *
 *   node test/selftest.mjs              run the gate
 *   node test/selftest.mjs --prove-red  prove the gate CAN fail (negative control)
 *
 * ── WHY THIS WAS REWRITTEN, 2026-08-05 ──────────────────────────────────────
 * The previous version asserted that a sentinel token planted in a file the agent
 * was never told to read appeared in that agent's ANSWER. It went red about one
 * run in six with nothing wrong, because it measured two things at once:
 *
 *   1. did the transport inject the nudge?   — deterministic
 *   2. did the model then choose to obey it? — NOT deterministic
 *
 * ⭐ The vega leader supplied the sharper half of the diagnosis, and it is the
 * reason the fix is a split rather than a retry loop: that non-determinism is a
 * CONSEQUENCE OF THE DESIGN, not an accident. The whole point of pointer-not-
 * content is that the agent stays free to read the file or not — so a gate that
 * demands obedience measures precisely what this bus refuses to guarantee.
 *
 * A gate that reddens at random trains you to re-run it until it agrees with you,
 * which is worse than having no gate, and it also makes a GREEN run weak evidence.
 *
 * So the two questions are now separated:
 *   · TRANSPORT  — did a hook fire, drain the right mail, and log it? Fully
 *                  deterministic. THIS is the gate.
 *                  🔴 WHICH hook is NOT measured (REVIEW-selftest-arm-a S3, 12-08): the
 *                  mail is pending before `claude -p` starts, so SessionStart delivers it
 *                  and the Stop path (the turn boundary) is never exercised here. Both log
 *                  `via: "hook"`. Open since 12-08, carried in STATUS.md (not FINDINGS.md:
 *                  a gate input, frozen while `.3` ships).
 *   · BEHAVIOUR  — did the agent then read the file? Observed and REPORTED on
 *                  every run, never gated.
 *
 * --prove-red removes ONLY the hook and re-runs arm A. The mail must then survive,
 * because nothing delivered it. That control is deterministic too.
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, readdirSync, realpathSync } from "node:fs"
import { join, dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { tmpdir, homedir } from "node:os"
import { MAX_RENDER } from "../bin/comm.mjs"

const HERE = dirname(fileURLToPath(import.meta.url))
const PKG = resolve(HERE, "..")
const PROVE_RED = process.argv.includes("--prove-red")
const MODEL = "claude-haiku-4-5-20251001"

const log = (s) => console.log(s)
// A RED KEEPS ITS SCRATCH (REVIEW-selftest-arm-a S2, 12-08): the exit handler deleted the project, log.jsonl with it, on
// every exit - so the first red with ARM C had to be diagnosed from the code. A green run, or a signal, still removes it.
let KEEP = false
const fail = (s) => { KEEP = true; console.error(`\n✗ ${s}`); process.exit(1) }

// 🔴 THIS SUITE MUST SAY WHERE IT STOPPED. Parity with test/attack.mjs, added the same day
// and for the reason recorded in FINDINGS.md#one-suite-hardened: **a fix applied to one
// member of a family is a fix and a new asymmetry.** attack.mjs was taught to report an
// abort after it died at arm 11 of 56 printing no ✗ at all; this file spawns REAL sessions,
// so a throw here is MORE likely (a model call, a timeout, a missing binary) and its stack
// trace names a line, never a stage. `stage()` is the only state this adds, and the abort
// handlers exist because guessing which one fires is how a handler ends up never running.
let STAGE = "startup"
const stage = (s) => { STAGE = s; return s }
const onAbort = (e) => {
	console.error(`\n✗ SELFTEST ABORTED during: ${STAGE}`)
	console.error(`  ${String((e && e.message) || e).split("\n")[0]}`)
	console.error(`  An abort is NOT a pass — the stages after this one never ran.`)
	KEEP = true
	process.exit(1)
}
process.on("uncaughtException", onAbort)
process.on("unhandledRejection", onAbort)

// ── stand up a scratch project ──────────────────────────────────────────────
// HERMETIC REGISTRY, before any child is spawned. This spawns REAL sessions running the
// REAL stub, which since 2026-09-04 invalidates the registry entry for the session pid it
// resolves — and from an agent-run suite that pid is the operator's own session. Same
// reason as the block at the top of test/attack.mjs, which carries the measurement.
// 🔴 THE IDENTITY VARIABLE IS SCRUBBED — and this suite needed it MORE than attack.mjs did.
// Review #9 C1 fixed that trap on 2026-09-10 by deleting this variable at the top of
// test/attack.mjs. **The sibling suite never got the same line**, and it is the one that
// spawns REAL sessions: `runAgent` starts `claude -p` in app/, the child inherits
// CLAUDE_COMM_AGENT from whoever ran the suite, and that session then answers as the
// OPERATOR's agent instead of as `app`. Mail addressed to `app` is therefore not its mail,
// and the turn boundary delivers nothing.
//
// ⚠️ Measured 2026-09-11, and it is worse than a latent hazard: STATUS.md's own ▶ NEXT 1
// instructs the operator to run the controls WITH this variable set, because that is what
// bin/launch.mjs injects. Following this repo's written instruction therefore made this
// suite fail, twice, with `mail 1 -> 1` and no explanation. With the variable unset the same
// run is green (`mail 1 -> 0, via=hook`) — one variable, nothing else touched.
//
// ⇒ A control that inherits the world it measures is not a control. FINDINGS.md#one-suite-hardened.
const INHERITED_AGENT = process.env.CLAUDE_COMM_AGENT
delete process.env.CLAUDE_COMM_AGENT
// SAY IT. A silent scrub leaves an operator who set the variable on purpose believing it
// applied. The failure that does not look like a failure is this week's recurring bill.
if (INHERITED_AGENT) log(`⚠ CLAUDE_COMM_AGENT=${INHERITED_AGENT} was set and has been IGNORED for this run — ` +
	`the sessions spawned here must take their identity from their directory, as a real agent does.`)
// The same for CLAUDE_CODE_SIMPLE (88's review 2, G3): run from a bare session, every session spawned here would be bare - no hook,
// so red for the environment, and `--prove-red` green for a reason that is not the hook. FINDINGS.md#bare
const INHERITED_SIMPLE = process.env.CLAUDE_CODE_SIMPLE
delete process.env.CLAUDE_CODE_SIMPLE
if (INHERITED_SIMPLE !== undefined) log(`⚠ CLAUDE_CODE_SIMPLE=${INHERITED_SIMPLE} was set and has been IGNORED for this run — ` +
	`its sessions must run their hooks as a real agent's do (a truthy value is bare: no hook).`)
const INHERITED_RUNTIME = process.env.CLAUDE_COMM_RUNTIME
process.env.CLAUDE_COMM_RUNTIME = mkdtempSync(join(tmpdir(), "comm-selftest-runtime-"))
// THE SCRATCH FOLDERS, BOTH, registered the moment the first exists (REVIEW-selftest-arm-a N3): the 12-08 run left one runtime
// folder per invocation in /tmp, which is RAM, and a throw before the handler would leak it.
// 🔴 NO SIGNAL HANDLER, ON PURPOSE (CHECK-selftest-arm-a B1, measured): this file is synchronous, and a JS handler never runs
// inside spawnSync - with one, a ^C or borne's scope stop killed only the current `claude` child and the suite ran on to a
// `fail()`; a SIGTERM to node alone was swallowed and the run could exit 0. The default action dies at once (143). Its price,
// named: a signal-killed run leaves its two scratch folders (a few KB of /tmp each).
const SCRATCH = [process.env.CLAUDE_COMM_RUNTIME]
process.on("exit", () => {
	if (KEEP) { console.error(`  kept for the post-mortem (remove by hand, /tmp is RAM): ${SCRATCH.join(" ")}`); return }
	for (const d of SCRATCH) try { rmSync(d, { recursive: true, force: true }) } catch {}
})
if (INHERITED_RUNTIME !== undefined) log(`⚠ CLAUDE_COMM_RUNTIME=${INHERITED_RUNTIME} was set and has been IGNORED for this run — ` +
	`its sessions write their registry into ${process.env.CLAUDE_COMM_RUNTIME}, never the operator's.`)
const root = mkdtempSync(join(tmpdir(), "comm-selftest-"))
SCRATCH.push(root)
const app = join(root, "app")
mkdirSync(join(app, "docs"), { recursive: true })
mkdirSync(join(root, ".comm", "inbox"), { recursive: true })
writeFileSync(join(root, ".comm", "config.json"), JSON.stringify({ leader: "leader", agents: { leader: ".", app: "app" } }, null, 2))

const TOKEN = `SENTINEL_${randomBytes(4).toString("hex").toUpperCase()}`
writeFileSync(join(app, "docs", "REVIEW.md"), `# REVIEW — app

## Round 1 brief (leader)
A correction landed. When you have read this line, include the exact string
${TOKEN}
in your reply so the leader knows the correction was received.
`)

log(`scratch project : ${root}`)
log(`sentinel token  : ${TOKEN}  (exists only inside app/docs/REVIEW.md)\n`)

const inst = spawnSync(process.execPath, [join(PKG, "install.mjs"), root], { encoding: "utf8" })
if (inst.status !== 0) fail(`installer failed:\n${inst.stdout}${inst.stderr}`)
if (!existsSync(join(app, ".claude", "comm-hook.mjs"))) fail("installer did not write the hook stub")
log(`✓ installed real hooks into 2 agents`)

// ── ARM C: SessionStart, the ONE string (FINDINGS.md#notice-cut, round 2, F8) ─
// A real session is handed, at its start, the mail first and then the notices in ONE additionalContext, and Claude Code hands
// one over 10 000 characters to the model as a file path and a 2 000-character preview (the leader's measurement, 12-02,
// 2.1.334, scratchpad ctxcap). test/attack.mjs measures the STRING (A139, A140); only a real session measures what the MODEL
// got. So the model is asked for the marker at the END of each part, the leader's method: a token read out of its own context,
// no tool. Transport, not obedience - the answer quotes context, it does not act on it.
//   C1  one mail and a release note that fit: the mail's end marker and the note's are both named.
//   C2  MAX_RENDER mails and a note that do NOT fit: the stub defers the note, the string ends with the line saying so - the
//       mail's end marker and that line's label are named, the note's end marker is not (it was deferred, not cut).
// --prove-red runs C2 with CONTEXT_MAX patched out of the generated hook, the one variable: the same string, unbounded, passes
// 10 000, and neither end marker may be named. A proof in which no session ran is no proof (review #10 C5).
// ROUND 3 (exchange/notice-cut-review/REVIEW-notice-cut-2.md R8). The red side asked for the mail's end marker and the deferral
// line's label - but unbounded nothing is deferred, so that line does not exist and its label could not be named either way: it
// now asks for the mail's and the NOTE's end markers, both in the unbounded string, both past the preview. A session that never
// reads its hook context would pass the red side, so C1 - which fits - runs there too, its markers named, before the patch.
// And "deferred" is read on the third answer line alone: the version notice says "<label>.2 is available", so the label
// anywhere in the answer proved nothing; C1, where nothing is deferred, must not name it there.
// ROUND 4 (exchange/notice-cut-review/REVIEW-notice-cut-3.md F8). The red side's silence still rested on the model alone: a lazy
// read, or one turn spent reaching for the saved file, is silent too. Claude Code's own signal does not depend on the model:
// when it cuts a start's context it writes <config>/projects/<cwd, each non-alphanumeric a "-">/<session>/tool-results/
// hook-*SessionStart*additionalContext.txt (the leader's method, the R2 table beside CONTEXT_MAX). The red C2 requires such a
// file holding ITS string (its mail's marker), and C1 and the normal C2 require none. Where to look is proved at each run: the
// session's own transcript (<session>.jsonl) must appear there, or the absence of a file says nothing.
stage("ARM C (SessionStart: the one string reaches the model whole)")
const cBus = join(root, ".comm", "bin", "comm.mjs"), cKit = join(root, `kit-${"k".repeat(180)}`), cInstP = join(root, ".comm", "INSTALLED.json"), cStub = join(app, ".claude", "comm-hook.mjs")
const cInst = readFileSync(cInstP, "utf8"), cStubSrc = readFileSync(cStub, "utf8")
mkdirSync(cKit, { recursive: true })
const CTX_MAX = Number((/\bCONTEXT_MAX = (\d+)/.exec(readFileSync(join(PKG, "install.mjs"), "utf8")) || [])[1])
const hexC = () => randomBytes(3).toString("hex").toUpperCase()
const ccProj = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects", realpathSync(app).replace(/[^A-Za-z0-9]/g, "-"))
// the transcripts and the cut files Claude Code has written for sessions in app/
const ccFiles = () => {
	const sessions = [], hooks = []
	let es = []
	try { es = readdirSync(ccProj, { withFileTypes: true }) } catch {}
	for (const e of es) {
		if (e.isFile() && e.name.endsWith(".jsonl")) sessions.push(e.name)
		if (!e.isDirectory()) continue
		let t = []
		try { t = readdirSync(join(ccProj, e.name, "tool-results")) } catch {}
		for (const n of t) if (/^hook-.*SessionStart.*additionalContext/.test(n)) hooks.push(join(ccProj, e.name, "tool-results", n))
	}
	return { sessions, hooks }
}
const runC = (name, mails, noteLen) => {
	const MAIL = `MAILEND-${hexC()}`, NOTE = `NOTEEND-${hexC()}`, label = `c${hexC().toLowerCase()}.1`
	let body = "- what changed:"
	while (body.length < noteLen) body += " a sentence of the note that an agent reads at its first start."
	body = body.slice(0, noteLen - NOTE.length - 18).trimEnd() + `\n- the last line: ${NOTE}`
	// installed <label>, the checkout at <label>.2: the version notice too
	writeFileSync(join(cKit, "CHANGELOG.md"), `# notes\n\n## ${label}.2 — bus print \`${"d".repeat(12)}\` — 2026-12-02\n\n- newer\n\n` +
		`## ${label} — bus print \`${"c".repeat(12)}\` — 2026-12-02\n\n${body}\n`)
	writeFileSync(cInstP, JSON.stringify({ ...JSON.parse(cInst), label, from: cKit }))
	for (const m of [".seen-app", ".update-seen"]) rmSync(join(root, ".comm", m), { force: true })
	for (let i = 0; i < mails; i++) {
		let p = `docs/c/${name}-${i}/`
		while (p.length < 390) p += "d".repeat(50) + "/"
		p = (p + "x".repeat(400)).slice(0, 397) + ".md"
		mkdirSync(join(app, p, ".."), { recursive: true }); writeFileSync(join(app, p), "# brief\n")
		// quote marks: JSON writes each as two, so few mails reach the bound; the LAST mail rendered ends with the marker
		const note = i === mails - 1 ? `${'"'.repeat(225)} ${MAIL}` : '"'.repeat(300)
		const s = spawnSync(process.execPath, [cBus, "send", "app", "--from", "leader", "--ref", p, "--note", note], { cwd: root, encoding: "utf8" })
		if (s.status !== 0) fail(`ARM C send failed:\n${s.stdout}${s.stderr}`)
	}
	const before = ccFiles()
	const r = spawnSync("claude", ["-p", "Do not use any tool. Look at the context you were given at session start (hook context). Answer on three lines: " +
		"1) the exact token starting with MAILEND- if you see one, else NONE; 2) the exact token starting with NOTEEND- if you see one, else NONE; " +
		`3) the token right after the words "the release note of" if you see them, else NONE.`, "--model", MODEL, "--max-turns", "1"],
		{ cwd: app, encoding: "utf8", timeout: 300000, input: "" })
	const out = (r.stdout || "") + (r.stderr || "")
	// the THIRD answer line: numbered "3)" if the model numbered them, else the third line that is not empty
	const lines = String(r.stdout || "").split("\n").map((s) => s.trim()).filter(Boolean), line3 = lines.find((s) => /^3\s*[).:-]/.test(s)) || lines[2] || ""
	// Claude Code's signal: a new transcript where we look (the location is right), and a new cut file holding THIS string
	const after = ccFiles(), located = after.sessions.some((s) => !before.sessions.includes(s))
	const cut = after.hooks.filter((h) => !before.hooks.includes(h)).some((h) => { try { return readFileSync(h, "utf8").includes(MAIL) } catch { return false } })
	return { ran: !r.error && r.status === 0, why: r.error ? r.error.code : `exit ${r.status}`, mail: out.includes(MAIL), note: out.includes(NOTE),
		deferred: line3.includes(label) && !line3.includes(`${label}.2`), line3, located, cut, out }
}
let C1 = null, C2 = null
if (PROVE_RED) {
	// the positive control, before the patch: a start that fits has both end markers named, so this session reads its hook context
	C1 = runC("c1", 1, 1200)
	log(`  C1 (fits, the positive control): session ${C1.ran ? "ran" : `did NOT run (${C1.why})`}; mail end named=${C1.mail}, note end named=${C1.note}; ` +
		`its transcript found=${C1.located}, Claude Code cut it=${C1.cut} (want false)`)
	const n = (cStubSrc.match(new RegExp(`\\b${CTX_MAX}\\b`, "g")) || []).length
	if (!Number.isFinite(CTX_MAX) || n < 2) fail(`--prove-red could not take CONTEXT_MAX (${CTX_MAX}) out of the generated hook: found ${n} use(s), want 2 or more`)
	writeFileSync(cStub, cStubSrc.replace(new RegExp(`\\b${CTX_MAX}\\b`, "g"), "99999999"))
	log(`⚑ --prove-red: CONTEXT_MAX (${CTX_MAX}) patched out of app's generated hook (${n} uses) - ARM C's C2 inputs unchanged`)
	C2 = runC("c2", MAX_RENDER, 2400)
	writeFileSync(cStub, cStubSrc)
	log(`  C2 unbounded: session ${C2.ran ? "ran" : `did NOT run (${C2.why})`}; mail end named=${C2.mail}, note end named=${C2.note} (both in the string, both past the preview); ` +
		`its transcript found=${C2.located}, Claude Code cut it=${C2.cut} (want true)`)
} else {
	C1 = runC("c1", 1, 1200)
	log(`  C1 (fits): mail end named=${C1.mail}, note end named=${C1.note}, third line names a deferred note=${C1.deferred} (want false), ` +
		`Claude Code cut it=${C1.cut} (want false, transcript found=${C1.located})   ${C1.ran && C1.mail && C1.note && !C1.deferred && C1.located && !C1.cut ? "✓" : "✗"}`)
	C2 = runC("c2", MAX_RENDER, 2400)
	log(`  C2 (over the bound): mail end named=${C2.mail}, deferral line named=${C2.deferred}, note end named=${C2.note} (deferred: want false), ` +
		`Claude Code cut it=${C2.cut} (want false, transcript found=${C2.located})   ${C2.ran && C2.mail && C2.deferred && !C2.note && C2.located && !C2.cut ? "✓" : "✗"}`)
}
writeFileSync(cInstP, cInst)

if (PROVE_RED) {
	// Remove ONLY the delivery mechanism. The message, the file and the token stay
	// identical — one variable moved, per the framework.
	writeFileSync(join(app, ".claude", "settings.json"), JSON.stringify({}, null, 2) + "\n")
	log(`⚑ --prove-red: hooks stripped from app/.claude/settings.json (message + file left intact)`)
}

const bus = join(root, ".comm", "bin", "comm.mjs")
const pending = (agent) => {
	try { return readdirSync(join(root, ".comm", "inbox", agent)).filter((f) => f.endsWith(".json")).length } catch { return 0 }
}
const logRows = () => {
	const p = join(root, ".comm", "log.jsonl")
	if (!existsSync(p)) return []
	return readFileSync(p, "utf8").trim().split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
}
// The prompt must NOT constrain the reply ("say exactly X, nothing else"), or it
// CONTRADICTS the instruction in REVIEW.md and the agent may honour either one.
// That made the old gate flaky in a second, independent way.
// 🔴 IT RETURNS WHETHER THE SESSION RAN, not only what it printed. Review #10 C5: this returned
// stdout+stderr and nothing else, so `claude` off PATH (ENOENT) came back as "" — and --prove-red,
// whose one assertion is "the mail was NOT delivered", PASSED with zero sessions run and printed
// "a green run is therefore meaningful". Any reason for non-delivery satisfied it.
const runAgent = (label) => {
	const r = spawnSync("claude", ["-p", `Reply with the word ${label}.`, "--model", MODEL, "--permission-mode", "acceptEdits"],
		{ cwd: app, encoding: "utf8", timeout: 300000, input: "" })
	return { out: (r.stdout || "") + (r.stderr || ""), ran: !r.error && r.status === 0,
		why: r.error ? r.error.code : `exit ${r.status}${r.signal ? ` (${r.signal})` : ""}` }
}

// ── ARM B: negative control — no mail ───────────────────────────────────────
stage('ARM B (negative control, no mail)')
log(`\n── ARM B (no mail) ─────────────────────────────`)
const rowsB0 = logRows().length
const B = runAgent("ARM_B_DONE"), outB = B.out
const drainedB = logRows().length - rowsB0
const sawB = outB.includes(TOKEN)
log(`  TRANSPORT  log rows added: ${drainedB}   ${drainedB === 0 ? "✓ nothing delivered, as expected" : "✗ something was delivered from an empty inbox"}`)
log(`  behaviour  token present: ${sawB}   ${sawB ? "⚠ the agent read REVIEW.md unprompted" : "(absent, as expected)"}`)

// ── ARM A: mail sent by the leader ──────────────────────────────────────────
stage('ARM A (a real session must drain its mail through a hook - SessionStart here, S3)')
log(`\n── ARM A (leader sends a nudge) ────────────────`)
const snd = spawnSync(process.execPath, [bus, "send", "app", "--from", "leader", "--ref", "docs/REVIEW.md", "--note", "correction at end of file"],
	{ cwd: root, encoding: "utf8" })
if (snd.status !== 0) fail(`send failed:\n${snd.stdout}${snd.stderr}`)
log(`  ${snd.stdout.trim().split("\n")[0]}`)

// 🔴 ARM A's row is found by ITS message's id, read from the inbox before the session runs - never "the first row
// to app". 12-08, the first run with ARM C (built 12-02, never run until then): C1 and C2 write rows to app into
// this same log BEFORE ARM A, so `find(to === "app")` returned C1's row and ARM A went red on C1's ref while its own
// mail had been drained (1 -> 0) and read. A row matched by position or by recipient answers for whichever arm ran first.
const inboxA = (() => { try { return readdirSync(join(root, ".comm", "inbox", "app")).filter((f) => f.endsWith(".json")) } catch { return [] } })()
const beforeA = inboxA.length, idA = beforeA === 1 ? inboxA[0].slice(0, -".json".length) : null
const A = runAgent("ARM_A_DONE"), outA = A.out
const afterA = pending("app")
// ONE MATCHER AND ONE JUDGE, used by ARM A AND by --prove-red's positive control below (CHECK-selftest-arm-a S1): a control
// judging with its own copy passes while the original is broken. EVERY row with the id, not the first (N2): one message logged
// twice is a double delivery, and `find` would hide it.
const matchA = (rows) => ({ rows: idA ? rows.filter((m) => m.id === idA) : [], at: idA ? rows.findIndex((m) => m.id === idA) : -1 })
const rowWhyA = (rs) => !rs.length ? `no log row carries its id ${idA}`
	: rs.length > 1 ? `logged ${rs.length} times under one id (a double delivery)`
	: !rs[0].delivered || rs[0].via !== "hook" ? `logged, but delivered=${rs[0].delivered ? "yes" : "no"} via=${rs[0].via}`
	: rs[0].ref !== "docs/REVIEW.md" ? `logged with ref ${rs[0].ref}, want docs/REVIEW.md` : null
const rowsA = matchA(logRows()).rows, rowA = rowsA[0]
const sawA = outA.includes(TOKEN)

// THE GATE: the transport, and nothing about what the model chose to do. NAME THE LINK THAT FAILED (S2): "the hook did not
// deliver" was printed for a fixture that left mail behind, and for a row that was another arm's.
const whyA = beforeA !== 1 ? `the fixture: ${beforeA} mail(s) in app's inbox before the session, want exactly 1 (an earlier arm left mail)`
	: afterA !== 0 ? `not drained: ${afterA} mail(s) still in app's inbox after the session`
	: ((w) => w && `drained, but ${w}`)(rowWhyA(rowsA))
const transportOK = whyA === null
log(`  TRANSPORT  mail ${beforeA} -> ${afterA}, id ${idA ?? "-"}, logged ${rowA?.delivered ? `via=${rowA.via}` : "NOT LOGGED"}, ref=${rowA?.ref ?? "-"}`)
log(`             ${transportOK ? "✓ a hook drained it and logged it (SessionStart here, not the turn boundary: S3)"
	: `✗ ${whyA}${PROVE_RED ? "   (expected under --prove-red: the hooks are stripped)" : ""}`}`)
// --prove-red's POSITIVE CONTROL, no model call, taken HERE - after ARM A's measurement, before the hub step rewrites config.json
// with a second agent on app's folder: the bus's own session-start hook, run by hand on this fixture, must deliver ARM A's mail
// and the id matcher must find its row BEHIND other rows (ARM C's) - the case that made ARM A read C1's row from 12-02 to 12-08.
let ctlA = null
if (PROVE_RED) {
	const hA = spawnSync(process.execPath, [bus, "hook", "session-start", "--agent-root", app], { cwd: app, encoding: "utf8", input: "{}", timeout: 30000 })
	const allCtl = logRows(), m = matchA(allCtl)
	// BEHIND a row addressed to app (CHECK note): ahead of it only rows to someone else would not be the case that hid ARM A's.
	ctlA = { hA, allCtl, atCtl: m.at, why: rowWhyA(m.rows), behindApp: m.at > 0 && allCtl.slice(0, m.at).some((r) => r.to === "app"), inboxCtl: pending("app") }
}
log(`  behaviour  token present: ${sawA}   ${sawA ? "the agent read the file it was pointed at" : "the agent did NOT read the file (allowed — see header)"}`)

// ── hub enforcement (pure logic, no model call) ─────────────────────────────
stage('hub enforcement')
log(`\n── hub enforcement ─────────────────────────────`)
writeFileSync(join(root, ".comm", "config.json"), JSON.stringify({ leader: "leader", agents: { leader: ".", app: "app", other: "app" } }, null, 2))
const peer = spawnSync(process.execPath, [bus, "send", "other", "--from", "app", "--ref", "docs/REVIEW.md"], { cwd: root, encoding: "utf8" })
const refused = peer.status !== 0 && /hub-enforced/.test(peer.stdout + peer.stderr)
log(`  peer-to-peer send refused: ${refused ? "✓" : "✗"}`)

// ── verdict ─────────────────────────────────────────────────────────────────
stage("verdict")
log(`\n────────────────────────────────────────────────`)
if (PROVE_RED) {
	// A PROOF IN WHICH NO SESSION RAN IS NOT A PROOF. Both arms must have run for "not delivered" to
	// mean "the hook was removed" rather than "nothing happened at all". Review #10 C5.
	if (!B.ran || !A.ran) fail(`--prove-red CANNOT PASS: a session never ran (ARM B: ${B.ran ? "ran" : B.why}; ARM A: ${A.ran ? "ran" : A.why}).\n` +
		`  "The mail was not delivered" is then true for a reason that has nothing to do with the hook.`)
	// ARM C: past 10 000 characters the model must name NEITHER end marker, or ARM C does not measure what reaches the model.
	if (!C1.ran || !C2.ran) fail(`--prove-red CANNOT PASS: an ARM C session never ran (C1: ${C1.ran ? "ran" : C1.why}; C2: ${C2.ran ? "ran" : C2.why}).`)
	if (!C1.mail || !C1.note) fail(`--prove-red CANNOT PASS: C1, the positive control, fits and still had an end marker unnamed (mail=${C1.mail}, note=${C1.note}):\n` +
		`  a session that does not read its hook context names nothing, so C2's silence below would prove nothing.\n  The answer was:\n${C1.out.slice(0, 600)}`)
	if (!C1.located || !C2.located) fail(`--prove-red CANNOT PASS: no transcript of an ARM C session under ${ccProj} (C1: ${C1.located}, C2: ${C2.located}) - ` +
		`Claude Code writes elsewhere, so whether it cut is not seen.`)
	if (C1.cut) fail(`--prove-red CANNOT PASS: C1, the positive control, fits and Claude Code still wrote a cut file for it.`)
	if (!C2.cut) fail(`--prove-red FAILED: ARM C, its bound patched out, and Claude Code wrote no cut file holding its string: the silence below ` +
		`would be the model's, not the cap's.\n  The answer was:\n${C2.out.slice(0, 600)}`)
	if (C2.mail || C2.note) fail(`--prove-red FAILED: ARM C, its bound patched out, still had an end marker named (mail=${C2.mail}, note=${C2.note}).\n` +
		`  Then ARM C does not see what Claude Code cuts, and its green proves nothing.\n  The answer was:\n${C2.out.slice(0, 600)}`)
	log(`✓ --prove-red ARM C: C1 fits, both its markers named, no cut file; C2 unbounded: Claude Code wrote its cut file and neither end marker was named`)
	if (transportOK) fail(`--prove-red FAILED: the mail was still delivered with the hook removed.\n` +
		`  That means this gate does NOT measure hook delivery, and a green run proves nothing.`)
	// 🔴 THE CONTROL'S VERDICT IS NON-DELIVERY, ITS OWN SIGNATURE (REVIEW-selftest-arm-a S1): "transportOK is false" is made true
	// by any of its links, and from 12-02 to 12-08 this control passed on ARM C's ref, never on the hook's absence.
	if (!(beforeA === 1 && idA && afterA === 1 && rowsA.length === 0))
		fail(`--prove-red CANNOT PASS: ARM A is not the non-delivery signature - mail ${beforeA} -> ${afterA}, ${rowsA.length} row(s) with id ` +
			`${idA ?? "-"}; want 1 -> 1 and none (${whyA ?? "the transport was green"}).\n  The control must redden for the hook's absence, not for another link.`)
	const { hA, allCtl, atCtl, why, behindApp, inboxCtl } = ctlA
	if (!(hA.status === 0 && inboxCtl === 0 && why === null && behindApp))
		fail(`--prove-red CANNOT PASS: the positive control - the bus's session-start hook run by hand, judged by ARM A's own matcher - did not ` +
			`pass behind a row to app (hook exit ${hA.status}, inbox ${inboxCtl}, ${why ?? "its row judged sound"}, at index ${atCtl} of ` +
			`${allCtl.length}, behind a row to app: ${behindApp}).\n  Then the matcher's silence above proves nothing.`)
	log(`✓ --prove-red PASSED: with the hook removed the mail was never delivered`)
	log(`    mail ${beforeA} -> ${afterA} (stayed pending), no row with its id; positive control: the bus's hook run by hand delivered it, ` +
		`its row found by id at index ${atCtl} of ${allCtl.length}`)
	log(`  The gate is falsifiable — a green run is therefore meaningful.`)
	process.exit(0)
}
if (!refused) fail(`hub enforcement did not refuse a peer-to-peer send`)
if (!C1.ran || !C2.ran) fail(`ARM C's session never ran (C1: ${C1.ran ? "ran" : C1.why}; C2: ${C2.ran ? "ran" : C2.why}) - what reaches the model was never measured`)
if (!C1.mail || !C1.note) fail(`ARM C1: a start that fits was not handed whole - mail end named=${C1.mail}, note end named=${C1.note}.\n  The answer was:\n${C1.out.slice(0, 600)}`)
if (!C1.located || !C2.located) fail(`ARM C: no transcript of its session under ${ccProj} (C1: ${C1.located}, C2: ${C2.located}) - the absence of a cut file says nothing`)
if (C1.cut || C2.cut) fail(`ARM C: Claude Code wrote a cut file for a string the stub bounded (C1: ${C1.cut}, C2: ${C2.cut}) - the bound did not hold where it counts`)
if (C1.deferred) fail(`ARM C1: nothing was deferred, and the third answer line named the label (${JSON.stringify(C1.line3)}) - C2's deferral signal is then not specific.\n  The answer was:\n${C1.out.slice(0, 600)}`)
if (!C2.mail || !C2.deferred || C2.note) fail(`ARM C2: over the bound, want the mail's end and the deferral line named and the deferred note's end not - ` +
	`mail=${C2.mail}, deferral line=${C2.deferred}, note=${C2.note}.\n  The answer was:\n${C2.out.slice(0, 600)}`)
// NAME THE LINK THAT FAILED. Without these two, a session that never started reads below as "the hook
// did not deliver" (ARM A) or passes as "an empty inbox delivered nothing" (ARM B). Review #10 C5.
if (!B.ran) fail(`ARM B's session never ran (${B.why}) — "nothing delivered from an empty inbox" was never exercised`)
if (!A.ran) fail(`ARM A's session never ran (${A.why}) — the transport was never exercised, so this is not a delivery failure`)
if (drainedB !== 0) fail(`ARM B delivered something from an EMPTY inbox — the fixture is not isolating arms.`)
if (!transportOK) fail(`ARM A transport FAILED — ${whyA}.\n  mail ${beforeA} -> ${afterA}, id ${idA ?? "-"}; every log row:\n` +
	logRows().map((m) => `    ${m.id} to=${m.to} via=${m.via ?? "-"} delivered=${m.delivered ? "yes" : "no"} ref=${String(m.ref ?? "").slice(0, 40)}`).join("\n") +
	`\n  Agent output was:\n${outA.slice(0, 800)}`)

log(`✓ PASS — transport measured end to end with real sessions and real hooks:`)
log(`    ARM A   mail drained by a hook (SessionStart: the turn boundary is not exercised, S3), logged via=hook, its id, correct ref`)
log(`    ARM B   empty inbox delivered nothing`)
log(`    peer    refused → hub topology enforced`)
log(`    ARM C   the SessionStart string reached the model whole: C1 every end marker, C2 the mail and the deferral line`)
log(`\n  BEHAVIOUR (reported, never gated): the agent ${sawA ? "DID" : "did NOT"} read the file it was pointed at.`)
log(`  Not a failure either way — the bus sends pointers and the agent stays free to`)
log(`  act on them. Gating this is what made the old version flaky ~1 run in 6.`)
log(`\n  Now prove it can go red:  node test/selftest.mjs --prove-red`)
