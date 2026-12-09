#!/usr/bin/env node
/**
 * Claude Toolbox RESTART — a declared restart, in the one order that survives.
 *
 *   node bin/restart.mjs prepare --obligations <file> [--read <p>]... [--guard "<cmd>"]... [--ttl <s>]
 *   node bin/restart.mjs prepare ... [--agent <a>] [--root <dir>] [--prev-session <id>]   when it cannot tell them itself
 *   node bin/restart.mjs --prove-red
 *
 * WHY A THIRD TOOL RATHER THAN TWO CALLS BY HAND. `handoff.mjs` writes what survives and
 * `restart-signal.mjs` arms the note that makes the next start score as a REBOOT instead
 * of a COLD one. Doing both is not the point: doing them IN THIS ORDER is, and it is the
 * consumer's own finding, in their words — *"reboot-then-write is not a smaller version of
 * write-then-reboot; it is the crash we already survived once"*. A tool that enforces the
 * order and refuses when either half fails is the difference between a restart and a loss.
 *
 * ── WHAT THIS DELIBERATELY DOES NOT DO ────────────────────────────────────────────────
 *
 * **It does not relaunch.** `bin/launch.mjs` refuses to start an agent that is already
 * alive (A17: two sessions on one inbox, one of them draining the other's mail), and the
 * caller here IS that live agent. So the last step belongs to the caller: this prints the
 * exact command and stops. Automating it would mean either weakening A17 or having a tool
 * assert something about its caller's future — that it is about to exit — which nothing
 * can verify. **A step named and not taken is honest; a step taken on an unverifiable
 * assumption is the failure this repo keeps paying for.**
 *
 * ── AND WHY THERE IS NO TRIGGER HERE ──────────────────────────────────────────────────
 *
 * Measured 2026-09-10 on 168 real sessions: the share of file-opens that re-open a file
 * already read rises monotonically to 85%, and is ALREADY 52-59% by the second decile.
 * The design proposed that as a threshold-free trigger; this corpus refuses that reading —
 * the curve has no knee, so any trigger from it carries a number. And the ledger still
 * says UNKNOWN on whether a reboot costs a defect at all (it needs 10 declared restarts
 * per arm and has far fewer). **Shipping an automatic trigger before that verdict would be
 * automating a decision whose value is unmeasured.** This tool exists to make the declared
 * restart correct and countable, so the arm fills with real data and the verdict arrives.
 */
import { readFileSync, existsSync, mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve, dirname, sep } from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

// --help: this header's usage lines and NOTHING else - no window, no mail, no write (A92). The field's .comm/README.md is
// generated from the same lines, so the two cannot disagree (the owner, 2026-10-24: docs every user can trust are current).
if (process.argv.includes("--help")) {
	console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
		.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
	process.exit(0)
}

const HERE = dirname(fileURLToPath(import.meta.url))
const ARGV = process.argv.slice(2)
const has = (f) => ARGV.includes(f)
const opt = (f, d = null) => { const i = ARGV.indexOf(f); return i >= 0 && ARGV[i + 1] ? ARGV[i + 1] : d }
const all = (f) => ARGV.reduce((a, v, i) => (v === f && ARGV[i + 1] ? [...a, ARGV[i + 1]] : a), [])
const die = (m, code = 2) => { process.stderr.write(`restart: ${m}\n`); process.exit(code) }
// An unknown flag REFUSES and does nothing (A162; work's letter 219: `--status --agent x` armed a relay), before any read of a session, a window or a file.
const KNOWN = new Set(["--prove-red"]), VALUED = new Set(["--obligations","--read","--guard","--ttl","--agent","--root","--prev-session"])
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
const refused = refusal("restart", ARGV, { known: KNOWN, valued: VALUED, words: 1, eaten: true })
if (refused) { process.stderr.write(refused); process.exit(2) }
// Found, never assumed: see handoff.mjs's ROOT. The caller's folder is its identity, and where its
// --read paths and guards mean something, so handoff is run FROM there.
const HOME_DIR = process.cwd()
const findRoot = (d) => { for (let x = resolve(d); ; x = dirname(x)) { if (existsSync(join(x, ".comm", "config.json"))) return x; if (dirname(x) === x) return null } }
const ROOT = resolve(opt("--root", findRoot(HOME_DIR) || HOME_DIR))
// Review #12 D1: with --root, identity was asked AT THE ROOT - an expert passing --root overwrote the leader's handoff
// and armed the leader's reboot. It is asked where the caller stands whenever that is inside the project; from outside
// it, only --agent can say. D2: no project above the caller and no --root wrote a stray .comm/ there - refused.
const INSIDE = HOME_DIR === ROOT || HOME_DIR.startsWith(ROOT + sep)
// 🔴 D2 AGAIN, review #12b §4: this asked whether a FLAG WAS PASSED, not whether a project is there, and the
// refusal advertised the escape in its own text ("run this from an agent's folder, or pass --root"). Measured:
// `prepare --root <empty dir> --agent web` exited 0, printed "✓ armed", and wrote <empty dir>/.comm/ - the exact
// defect D2 closed, one documented flag away. A76 tested only the no-flag case. The question is about the WORLD,
// so it is asked of the world: is there a project at ROOT. Both files' --prove-red pass --root at real fixture
// roots, so they keep passing.
const PROJECT = existsSync(join(ROOT, ".comm", "config.json"))

function agentName() {
	const declared = opt("--agent", null)
	if (declared) return declared
	for (const b of [join(ROOT, ".comm", "bin", "comm.mjs"), join(HERE, "comm.mjs")]) {
		if (!existsSync(b)) continue
		if (!INSIDE) return null
		const r = spawnSync(process.execPath, [b, "whoami"], { cwd: HOME_DIR, encoding: "utf8" })
		if (r.status === 0 && r.stdout.trim()) return r.stdout.trim()
	}
	return null
}

function prepare() {
	// Form D: this named HOME_DIR while the test is now about ROOT, so a caller who passed --root was sent to
	// inspect the directory it was standing in. Form K: it must hand back the string to TYPE, not only the fault.
	if (!PROJECT) die(opt("--root", null)
		? `no project at --root ${ROOT}: no .comm/config.json there - pass --root <a project's root>, or run this from an agent's folder`
		: `no project here: no .comm/config.json at or above ${HOME_DIR} - run this from an agent's folder, or pass --root <a project's root>`)
	const agent = agentName() || die("cannot tell which agent you are - pass --agent, or run inside an agent's directory")
	const obl = opt("--obligations", null)
	if (!obl) die("--obligations <file> is required - it is what handoff.mjs refuses without, and for the same reason")

	// 1. THE HANDOFF FIRST. If this fails, nothing else may happen: an armed note with no
	//    handoff behind it is a restart that will score as measured and arrive empty.
	const hArgs = ["write", "--obligations", obl, "--root", ROOT, "--agent", agent]
	for (const r of all("--read")) hArgs.push("--read", r)
	for (const g of all("--guard")) hArgs.push("--guard", g)
	const h = spawnSync(process.execPath, [join(HERE, "handoff.mjs"), ...hArgs], { encoding: "utf8", cwd: HOME_DIR })
	process.stdout.write(h.stdout || "")
	if (h.status !== 0) die(`the handoff FAILED (exit ${h.status}) - nothing was armed.\n${(h.stderr || "").trim()}`, 3)

	// 2. RE-READ IT. handoff.mjs checks its own write; this checks the artifact independently,
	//    because the next session is going to act on it and neither of us will be here.
	const v = spawnSync(process.execPath, [join(HERE, "handoff.mjs"), "verify", "--root", ROOT, "--agent", agent], { encoding: "utf8", cwd: ROOT })
	if (v.status !== 0) die(`the handoff was written and does not verify against the disk:\n${(v.stdout || v.stderr || "").trim()}\n` +
		`  Something changed under it between writing and reading. Fix that before restarting.`, 3)

	// 3. ONLY NOW the note. Its TTL is a backstop, not the mechanism: the next start claims it.
	const prev = opt("--prev-session", null)
	const nArgs = ["arm", "--agent", agent, "--root", ROOT, "--ttl", opt("--ttl", "1800"), "--by", "restart.mjs"]
	if (prev) nArgs.push("--prev-session", prev)
	const n = spawnSync(process.execPath, [join(HERE, "restart-signal.mjs"), ...nArgs], { encoding: "utf8", cwd: ROOT })
	if (n.status !== 0) die(`the handoff is written but the restart note could NOT be armed (exit ${n.status}).\n` +
		`${(n.stderr || "").trim()}\n  Restarting now would score COLD and the trial would be lost.`, 3)

	// 4. PROVE THE NOTE IS THERE. `peek` reads what the next start will read.
	const p = spawnSync(process.execPath, [join(HERE, "restart-signal.mjs"), "peek", "--agent", agent, "--root", ROOT], { encoding: "utf8", cwd: ROOT })
	if (p.status !== 0 || !/\S/.test(p.stdout || "")) die(`the note was armed and cannot be read back (exit ${p.status}) - do not restart on it`, 3)

	process.stdout.write(
		`✓ armed: the next start of '${agent}' will score as a REBOOT, not a cold start\n` +
		`  ${(p.stdout || "").trim().split("\n")[0]}\n\n` +
		`  To restart in THIS window with nobody at the keyboard (2026-10-25.6, FINDINGS.md#relay):\n\n` +
		`      node ${join(HERE, "relay.mjs")} --guard "node ${join(HERE, "handoff.mjs")} verify"\n\n` +
		`  Otherwise the last step is yours, and this tool will not take it: launch.mjs refuses an agent\n` +
		`  that is already alive (A17), and you are it. Exit, then:\n\n` +
		`      node ${join(HERE, "launch.mjs")} ${agent} --model <model> --effort <level> --prompt "<first turn>"\n\n` +
		`  (the tier is yours to choose and has no default - launch.mjs refuses without it)\n\n` +
		`  Or relaunch by hand in this project. The next session reads:\n` +
		`      node ${join(HERE, "handoff.mjs")} verify\n`)
}

if (has("--prove-red")) proveRed()
else if (ARGV.find((a) => !a.startsWith("--")) === "prepare") prepare()
else die(`usage: restart.mjs prepare --obligations <file> [--read <p>]... [--guard "<cmd>"]...`)

/**
 * Every arm moves ONE variable. The two that matter are ORDER and REFUSAL: a note armed
 * behind a failed handoff is the exact failure this tool exists to prevent, and it is
 * invisible afterwards - the next start scores a reboot and finds nothing.
 */
function proveRed() {
	const dir = mkdtempSync(join(tmpdir(), "comm-restart-prove-"))
	process.on("exit", () => { try { rmSync(dir, { recursive: true, force: true }) } catch {} })
	let failed = 0
	const check = (name, pass, detail) => { console.log(`  ${pass ? "✓" : "✗"} ${name.padEnd(50)} ${detail}`); if (!pass) failed++ }
	const self = fileURLToPath(import.meta.url)
	const run = (args) => spawnSync(process.execPath, [self, ...args, "--root", dir, "--agent", "probe"], { encoding: "utf8", cwd: dir })
	const notePath = join(dir, ".comm", "restart", "probe.json")
	mkdirSync(join(dir, ".comm", "handoff"), { recursive: true })
	// 🔴 THE FIXTURE MUST BE WHAT IT STANDS FOR - see handoff.mjs's copy of this note. No `.comm/config.json` here
	// meant every arm ran --root at a non-project; three went red the moment the PROJECT test asked the world
	// instead of asking whether a flag was passed (review #12b §4).
	writeFileSync(join(dir, ".comm", "config.json"), JSON.stringify({ leader: "probe", agents: { probe: "." } }))
	const target = join(dir, "pinned.md"); writeFileSync(target, "bytes\n")
	const obl = join(dir, "obl.md"); writeFileSync(obl, "- do not lose this\n")
	const empty = join(dir, "empty.md"); writeFileSync(empty, "  \n")

	console.log("\nrestart negative control - one variable per arm\n")

	const ok = run(["prepare", "--obligations", obl, "--read", target])
	check("a prepared restart writes the handoff AND arms the note",
		ok.status === 0 && existsSync(join(dir, ".comm", "handoff", "probe.md")) && existsSync(notePath),
		`exit ${ok.status}, handoff=${existsSync(join(dir, ".comm", "handoff", "probe.md"))}, note=${existsSync(notePath)}`)

	// ONE VARIABLE: the handoff cannot be written. The note must NOT be armed behind it.
	try { rmSync(notePath, { force: true }) } catch {}
	const bad = run(["prepare", "--obligations", empty, "--read", target])
	check("a FAILED handoff arms no note",
		bad.status !== 0 && !existsSync(notePath),
		`exit ${bad.status}, note armed anyway=${existsSync(notePath)} (this is the order the tool exists for)`)

	// ONE VARIABLE: no obligations at all.
	const noObl = run(["prepare", "--read", target])
	check("prepare REFUSES without obligations", noObl.status !== 0 && /obligations/.test(noObl.stderr || ""),
		`exit ${noObl.status} - ${String(noObl.stderr).trim().split("\n")[0].slice(0, 46)}`)

	// ONE VARIABLE: a pinned file moves between the write and the verify. The tool must
	// refuse rather than arm a note over a handoff that no longer describes the disk.
	const moved = spawnSync(process.execPath, [self, "prepare", "--obligations", obl, "--read", target,
		"--root", dir, "--agent", "probe", "--guard", `printf x >> ${target}`], { encoding: "utf8", cwd: dir })
	check("a handoff that stopped matching the disk arms no note",
		moved.status !== 0 && /does not verify/.test(moved.stderr || ""),
		`exit ${moved.status} - ${String(moved.stderr).trim().split("\n")[0].slice(0, 46)}`)

	console.log(`\n${failed ? `✗ ${failed} restart propert(y/ies) NOT demonstrated` : "✓ every restart property demonstrated by a moved variable"}\n`)
	process.exit(failed ? 1 : 0)
}
