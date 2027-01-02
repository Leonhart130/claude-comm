#!/usr/bin/env node
/**
 * The negative control of bin/claim.mjs: its CLI, run against fixtures, one variable per arm. test/attack.mjs runs it (A38).
 * It was `claim.mjs --prove-red` until 2026-12-25: a shipped tool carries no test of itself. The tool is never imported
 * (it dispatches at load); every case spawns it.
 *
 *   node test/claim-red.mjs        exit 0: every property demonstrated; 1: one is not
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, mkdtempSync, rmSync, chmodSync } from "node:fs"
import { join, dirname, sep } from "node:path"
import { tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"

// the tool's record version and its "held" exit code, spelled here: a case that read them from the tool would follow a change to it
const SCHEMA = 1, EX_HELD = 3
const claimsDir = (root) => join(root, ".comm", "claims")
// A holder's start time and boot, read from /proc here and not from bin/session-registry.mjs (a shim of the program exports nothing). The
// live-holder arm holds them to the tool: a wrong digit in either and it reads that holder as gone.
const startTimeOf = (pid) => { const s = readFileSync(`/proc/${pid}/stat`, "utf8"); return Number(s.slice(s.lastIndexOf(")") + 2).split(" ")[19]) }
const bootId = () => readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim()

/**
 * Every arm moves ONE variable against a control built in the same directory by the same
 * code. The third is the one `FINDINGS.md#claim-file` named in advance as the state a naive
 * implementation gets wrong, and the fourth is the one it did not: a recycled pid.
 */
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
const dir = mkdtempSync(join(tmpdir(), "comm-claim-prove-"))
process.on("exit", () => { try { rmSync(dir, { recursive: true, force: true }) } catch {} })
let failed = 0
const check = (name, pass, detail) => {
	console.log(`  ${pass ? "✓" : "✗"} ${name.padEnd(56)} ${detail}`)
	if (!pass) failed++
}
const self = fileURLToPath(new URL("../bin/claim.mjs", import.meta.url))
const run = (args) => spawnSync(process.execPath, [self, ...args, "--root", dir], { encoding: "utf8" })
const write = (resource, rec) => {
	mkdirSync(claimsDir(dir), { recursive: true })
	writeFileSync(join(claimsDir(dir), `${resource}.json`), JSON.stringify(rec) + "\n")
}
const base = (over) => ({ v: SCHEMA, at: new Date().toISOString(), resource: "port:4173",
	by: "other", pid: process.pid, start: startTimeOf(process.pid), boot: bootId(),
	purpose: "vite dev server", ...over })

console.log("\nclaim negative control - one variable per arm\n")

// 1. CONTROL: a free resource. Every other arm is a deviation from this, and a tool that
//    refused here would be unusable rather than careful.
const free = run(["take", "port:4173", "--purpose", "dev server", "--quiet"])
check("a free resource is taken", free.status === 0 && existsSync(join(claimsDir(dir), "port:4173.json")),
	`exit ${free.status}, file written=${existsSync(join(claimsDir(dir), "port:4173.json"))}`)

// 2. ONE VARIABLE against 1: somebody else's pid, and that pid is ALIVE (this suite's
//    own). It must refuse, name the holder, and change nothing.
write("port:4174", base({ resource: "port:4174" }))
const before = readFileSync(join(claimsDir(dir), "port:4174.json"), "utf8")
const held = run(["take", "port:4174", "--purpose", "mine now", "--quiet"])
const untouched = readFileSync(join(claimsDir(dir), "port:4174.json"), "utf8") === before
check("a live holder refuses, and nothing is changed",
	held.status === EX_HELD && /HELD by/.test(held.stdout) && /vite dev server/.test(held.stdout) && untouched &&
	/you are asking as "/.test(held.stdout),
	`exit ${held.status} (want ${EX_HELD}), names the purpose=${/vite dev server/.test(held.stdout)}, file untouched=${untouched}, ` +
	`NAMES THE ASKER=${/you are asking as "/.test(held.stdout)} (without it two refusals from two ` +
	`different agents are byte-identical and prove nothing about which was refused)`)

// 3. THE ARM THE DESIGN NAMED IN ADVANCE: the holder is DEAD. A naive implementation
//    blocks everybody forever here. It must be taken, and the crash must be REPORTED —
//    silently clearing it would throw away the only evidence that a process died.
//    Pid 2^22-1 is above every pid_max this can meet and is not in use.
write("port:4175", base({ resource: "port:4175", pid: 4194303, start: 1 }))
const dead = run(["take", "port:4175", "--purpose", "taking over", "--quiet"])
check("a claim whose holder is GONE is taken, and the crash is reported",
	dead.status === 0 && /GONE/.test(dead.stderr) && /crash/.test(dead.stderr),
	`exit ${dead.status}, said GONE=${/GONE/.test(dead.stderr)}, called it a crash rather than a stale lock=${/crash/.test(dead.stderr)}`)

// 4. THE ONE THE DESIGN DID NOT NAME: a RECYCLED pid. The pid is alive — it is this very
//    process — and the start time says it is a different program than the one that wrote
//    the claim. ONE VARIABLE against arm 2, which is byte-identical but for `start`.
//    Reading this as "held" would block on a pid that belongs to somebody else entirely.
write("port:4176", base({ resource: "port:4176", start: (startTimeOf(process.pid) || 0) + 12345 }))
const recycled = run(["take", "port:4176", "--purpose", "after recycling", "--quiet"])
check("a RECYCLED pid does not read as a live holder",
	recycled.status === 0 && /GONE/.test(recycled.stderr),
	`same live pid as arm 2, start time moved by 12345 ticks -> exit ${recycled.status} (want 0), reported gone=${/GONE/.test(recycled.stderr)}`)

// 5. Property 3, and review #6 F6's lesson applied before the fact: bytes this cannot
//    read are set aside, never deleted.
mkdirSync(claimsDir(dir), { recursive: true })
writeFileSync(join(claimsDir(dir), "port:4177.json"), "not json at all\n")
const corrupt = run(["take", "port:4177", "--purpose", "over the rubble", "--quiet"])
const aside = readdirSync(claimsDir(dir)).filter((f) => f.startsWith("port:4177.json.corrupt."))
let asideBytes = ""
try { asideBytes = readFileSync(join(claimsDir(dir), aside[0]), "utf8") } catch {}
check("bytes it cannot read are set aside, never dropped",
	corrupt.status === 0 && aside.length === 1 && /not json at all/.test(asideBytes),
	`exit ${corrupt.status}, set aside=${aside.length}, original bytes survived=${/not json at all/.test(asideBytes)}`)

// 6. It ADVISES. --force must work and must say so — a tool that could never take over
//    would be a lock, which property 2 says this is not.
const forced = run(["take", "port:4174", "--purpose", "forced", "--force", "--quiet"])
check("--force takes a live claim over, loudly",
	forced.status === 0 && /FORCING/.test(forced.stderr),
	`exit ${forced.status}, announced=${/FORCING/.test(forced.stderr)}`)

// 7. THE ARM THAT WAS MISSING, and reality found the defect before it did.
//
//    Arms 1-6 all WROTE fixture records with a pid the test chose. Not one of them took a
//    claim through the CLI and then read it back — so `take` recording `process.pid`, the
//    pid of a command that exits milliseconds later, left all six green while every real
//    claim read as "HELD BY A DEAD PROCESS: a crash" within one second of being taken.
//    It was caught by running the tool against a live field project, which is the only
//    reason it is not still there.
//
//    So: take it the way a person does, then ask the way a reader does.
const round = run(["take", "port:5173", "--purpose", "round trip", "--quiet"])
let back = null
try { back = JSON.parse(run(["list", "--json"]).stdout).claims.find((c) => c.resource === "port:5173") } catch {}
check("a claim taken through the CLI still reads as HELD afterwards",
	round.status === 0 && back && back.state === "held",
	`take -> exit ${round.status}; read back -> state=${back && back.state} (want held), ` +
	`holder=${back && back.rec && back.rec.holder} (the CLI's own pid would be "self" and would read gone)`)

// 8. A claim is never WRITTEN for a holder that is already dead. Reporting a dead holder
//    is this tool's job (arm 3); recording one is manufacturing the evidence.
const deadPid = run(["take", "port:5174", "--purpose", "for a corpse", "--pid", "4194303", "--quiet"])
check("a claim for an already-dead --pid is refused, not written",
	deadPid.status !== 0 && !existsSync(join(claimsDir(dir), "port:5174.json")),
	`exit ${deadPid.status} (want non-zero), file written=${existsSync(join(claimsDir(dir), "port:5174.json"))}`)

// ── the arms review #7 found missing, and one of them found the headline ──────────
//
// Arms 1-8 all pass `--root <tmpdir>` explicitly, so not one of them ever exercised root
// RESOLUTION — the same fixture blind spot that hid the pid defect, one layer out: the
// arms chose the root the way they had chosen the pid. Everything below runs the CLI the
// way an agent does, from a cwd, with no --root at all.

// Two directories that ARE one project, and two that are not: the deviation is the
// positive control, and it is what the old code did to every project.
const proj = join(dir, "proj")
mkdirSync(join(proj, ".comm"), { recursive: true })
mkdirSync(join(proj, "app"), { recursive: true })
mkdirSync(join(proj, "api"), { recursive: true })
writeFileSync(join(proj, ".comm", "config.json"),
	JSON.stringify({ leader: "leader", agents: { leader: ".", app: "app", api: "api" } }))
const runIn = (cwd, args, env) => spawnSync(process.execPath, [self, ...args],
	{ cwd, encoding: "utf8", env: { ...process.env, ...(env || {}) } })
const claimJsons = (under) => {
	const out = []
	const walk = (d) => {
		for (const e of readdirSync(d, { withFileTypes: true })) {
			const q = join(d, e.name)
			if (e.isDirectory()) walk(q)
			else if (e.name.endsWith(".json") && dirname(q).endsWith(`${sep}claims`)) out.push(q)
		}
	}
	try { walk(under) } catch {}
	return out
}

// 9. THE HEADLINE (review #7 F1). Two agents standing in two subdirectories of ONE
//    project must contend. The first holder is this suite's own pid — alive, and not the
//    session — so the second take is somebody else's claim rather than a refresh.
const a9first = runIn(join(proj, "app"), ["take", "port:4173", "--purpose", "vite dev server", "--pid", String(process.pid), "--quiet"])
const a9second = runIn(join(proj, "api"), ["take", "port:4173", "--purpose", "mine too", "--quiet"])
const a9files = claimJsons(proj)
check("two agents in one project's subdirectories CONTEND",
	a9first.status === 0 && a9second.status === EX_HELD && a9files.length === 1,
	`app/ take exit ${a9first.status}, api/ take exit ${a9second.status} (want ${EX_HELD}), ` +
	`claim files under the project: ${a9files.length} (want 1) -> ${a9files.map((f) => f.slice(proj.length + 1)).join(", ") || "none"}`)

//    POSITIVE CONTROL for 9: the same two commands where the two directories really are
//    two projects. Two files, two exit-0s — the shape the assertion above forbids, proving
//    it is not vacuous. This is exactly what the shipped tool did for ONE project.
const two = join(dir, "two")
for (const sub of ["a", "b"]) {
	mkdirSync(join(two, sub, ".comm"), { recursive: true })
	writeFileSync(join(two, sub, ".comm", "config.json"), JSON.stringify({ leader: "leader", agents: { leader: "." } }))
}
const c1 = runIn(join(two, "a"), ["take", "port:4173", "--purpose", "x", "--pid", String(process.pid), "--quiet"])
const c2 = runIn(join(two, "b"), ["take", "port:4173", "--purpose", "y", "--pid", String(process.pid), "--quiet"])
const cFiles = claimJsons(two)
check("  positive control: two real projects do NOT contend",
	c1.status === 0 && c2.status === 0 && cFiles.length === 2,
	`exits ${c1.status}/${c2.status} (want 0/0), claim files: ${cFiles.length} (want 2) - the arm above can see this shape`)

// 10. Nowhere is not a project. Creating `.comm/claims/` in an arbitrary directory is the
//     silent split itself, so the answer is a refusal that says where to stand.
const nowhere = mkdtempSync(join(tmpdir(), "comm-claim-nowhere-"))
process.on("exit", () => { try { rmSync(nowhere, { recursive: true, force: true }) } catch {} })
const orphan = runIn(nowhere, ["take", "port:4173", "--purpose", "nowhere", "--quiet"])
const madeDir = existsSync(join(nowhere, ".comm"))
const explicit = runIn(nowhere, ["take", "port:4173", "--purpose", "explicit", "--root", nowhere, "--quiet"])
check("no project above cwd REFUSES, and an explicit --root still works",
	orphan.status !== 0 && !madeDir && /config\.json/.test(orphan.stderr) && explicit.status === 0,
	`implicit exit ${orphan.status} (want non-zero), created .comm/=${madeDir} (want false); ` +
	`positive control --root exit ${explicit.status} (want 0)`)

// 11. Property 3 in `release` (review #7 F6): zero of arms 1-8 exercised release at all,
//     and it destroyed the bytes `take` refuses to touch.
const rel = join(claimsDir(dir), "port:4178.json")
write("port:4178", base({ resource: "port:4178" }))
let chmodWorked = true
try { chmodSync(rel, 0o000); readFileSync(rel, "utf8"); chmodWorked = false } catch {}
const relBad = run(["release", "port:4178"])
const survived = existsSync(rel)
try { chmodSync(rel, 0o644) } catch {}
const relOk = run(["release", "port:4178", "--force"])
check("release REFUSES bytes it cannot read, and still releases bytes it can",
	chmodWorked && relBad.status !== 0 && survived && relOk.status === 0 && !existsSync(rel),
	chmodWorked
		? `unreadable: exit ${relBad.status} (want non-zero), file survived=${survived}; readable: exit ${relOk.status}, removed=${!existsSync(rel)}`
		: "SKIPPED-AS-FAILURE: chmod 000 was still readable (running as root?), so this arm proved nothing")

// 12. NEITHER BRANCH MAY NAME A CAUSE THE RECORD CANNOT SEE. One variable: `holder`,
//     same dead pid, same everything.
//
//     🔴 THIS ARM USED TO FREEZE THE DEFECT IT WAS WRITTEN BESIDE. Review #7 F14 fixed the
//     `holder:"self"` note and made the OTHER branch its positive control, asserting
//     `/a crash/.test(sessLine)` - so "a crash, not a stale lock" for a session holder
//     became a property this suite REQUIRED. Review #8 C6 then measured a process named
//     `claude` taking a claim and exiting cleanly, and the tool accused it of crashing
//     with a green control behind it. An arm can hold a defect in place; that is the
//     sharpest form of CLAUDE.md's 2026-09-04 amendment, because nothing looks wrong.
//
//     The positive control is now that the two branches still DIFFER and each still names
//     what it can see - not that either one names a crash.
write("port:4179", base({ resource: "port:4179", pid: 4194303, start: 1, holder: "self" }))
write("port:4180", base({ resource: "port:4180", pid: 4194303, start: 1, holder: "session" }))
const listed = run(["list"]).stdout
const selfLine = listed.split("\n").find((l) => l.includes("port:4179")) || ""
const sessLine = listed.split("\n").find((l) => l.includes("port:4180")) || ""
check("neither branch names a cause the record cannot see",
	/nothing crashed/.test(selfLine) && !/a crash/.test(selfLine)
		&& !/a crash, not a stale lock/.test(sessLine)
		&& /never released/.test(sessLine) && /a crash OR a clean exit/.test(sessLine),
	`holder:"self" -> ${JSON.stringify(selfLine.trim().slice(-52))}; holder:"session" -> ` +
	`${JSON.stringify(sessLine.trim().slice(-64))} (the two must still differ, and neither ` +
	`may assert a crash)`)

// 13. The verb is a positional, not the first token that is not a flag (review #7 F12).
//     Two shapes the old resolver got wrong: a flag BEFORE the verb, and a flag value that
//     happens to spell the destructive verb.
const flagFirst = run(["--purpose", "dev", "take", "port:4181"])
const valueIsAVerb = run(["take", "port:4182", "--purpose", "release", "--quiet"])
check("the verb survives a leading flag and a value that spells one",
	flagFirst.status === 0 && existsSync(join(claimsDir(dir), "port:4181.json")) &&
	valueIsAVerb.status === 0 && existsSync(join(claimsDir(dir), "port:4182.json")),
	`--purpose dev take ... -> exit ${flagFirst.status}, written=${existsSync(join(claimsDir(dir), "port:4181.json"))}; ` +
	`--purpose release -> exit ${valueIsAVerb.status}, written=${existsSync(join(claimsDir(dir), "port:4182.json"))} (a release dispatch would have unlinked it)`)

// 14. The name is ASKED, not typed (review #7 F11). In the field's ordinary configuration
//     nobody exports CLAUDE_COMM_AGENT, so `by` read `unnamed` for every claim taken by an
//     agent the bus can name exactly — in the one field that tells the next agent whose
//     terminal to walk to. Three states, one variable each.
const askedTake = runIn(join(proj, "app"), ["take", "port:5555", "--purpose", "asked", "--pid", String(process.pid), "--quiet"])
const recOf = (root, r) => { try { return JSON.parse(readFileSync(join(claimsDir(root), `${r}.json`), "utf8")) } catch { return null } }
const askedRec = recOf(proj, "port:5555")
check("`by` is the bus's answer where the bus can answer",
	askedTake.status === 0 && askedRec && askedRec.by === "app" && askedRec.by_source === "bus",
	`in proj/app -> by=${askedRec && askedRec.by} source=${askedRec && askedRec.by_source} (want app/bus; the shipped version recorded "unnamed" here)`)

//     ONE VARIABLE: a declaration the roster does not contain. `comm.mjs whoami` refuses
//     it — which is the bus REFUSING a name, not a bus that could not be reached — and a
//     record that stored it as if it were a name would be F4's defect one file over.
const lieTake = runIn(join(proj, "api"), ["take", "port:5556", "--purpose", "lying", "--pid", String(process.pid)],
	{ CLAUDE_COMM_AGENT: "a-lie" })
const lieRec = recOf(proj, "port:5556")
check("a name the bus REFUSED is recorded as refused, and said out loud",
	lieRec && lieRec.by_source === "refused-by-bus" && /does not know/.test(lieTake.stderr),
	`CLAUDE_COMM_AGENT=a-lie in proj/api -> source=${lieRec && lieRec.by_source} (want refused-by-bus), stderr warned=${/does not know/.test(lieTake.stderr)}`)

//     POSITIVE CONTROL: the same lie where there is no bus to refuse it. Nothing was
//     asked, so nothing was refused, and the record says `env` — a different answer from
//     the same environment, which is what proves the arm above is measuring the bus.
const noBus = runIn(dir, ["take", "port:5557", "--purpose", "off the bus", "--root", dir, "--quiet"], { CLAUDE_COMM_AGENT: "a-lie" })
const noBusRec = recOf(dir, "port:5557")
const forged = runIn(join(proj, "app"), ["take", "port:5558", "--purpose", "typed", "--agent", "leader", "--quiet"])
check("  positive control: off the bus it is `env`, and a contradicting --agent is refused",
	noBus.status === 0 && noBusRec && noBusRec.by === "a-lie" && noBusRec.by_source === "env" && forged.status !== 0,
	`no config.json above -> by=${noBusRec && noBusRec.by} source=${noBusRec && noBusRec.by_source} (want a-lie/env); ` +
	`--agent leader while the bus says app -> exit ${forged.status} (want non-zero)`)

console.log(`\n${failed ? `✗ ${failed} claim propert(y/ies) NOT demonstrated` : "✓ every claim property demonstrated by a moved variable"}\n`)
process.exit(failed ? 1 : 0)
