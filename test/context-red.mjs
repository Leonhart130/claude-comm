/**
 * The negative control of bin/context.mjs, run as `node bin/context.mjs --prove-red`: the tool imports this file only then,
 * and passes it what it needs (it runs when imported, so this file never imports it back).
 */
import { readFileSync, readdirSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, unlinkSync, utimesSync, chmodSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { spawnSync, spawn } from "node:child_process"
import { record as registryRecord, registryDir, startTimeOf, sessionPid } from "../bin/session-registry.mjs"

// From the tool, set by proveRed(): its own `argv0Of`, and the path of the tool that RUNS - every child below runs that file.
let argv0Of, SELFFILE

/** The arm's own reading of the ancestry, so the fixture is verified rather than assumed. */
function hasClaudeAncestorForArm(pid) {
	let cur = pid
	for (let hops = 0; hops < 40; hops++) {
		let ppid = 0
		try {
			const m = /^PPid:\s*(\d+)/m.exec(readFileSync(`/proc/${cur}/status`, "utf8"))
			ppid = m ? Number(m[1]) : 0
		} catch { return false }
		if (!ppid || ppid === 1) return false
		if (argv0Of(ppid) === "claude") return true
		cur = ppid
	}
	return false
}

// -- negative control -------------------------------------------------------
/**
 * A sensor that cannot be shown to move is a dial painted on the dashboard. Each arm
 * builds a transcript that differs from its control in ONE way, and asserts the
 * reported number or state changes accordingly.
 */
export function proveRed(tool) {
	// A name the tool stopped passing would be `undefined` here and turn a control red, or green, for no reason of its own.
	const gone = ["argv0Of", "SELFFILE"].filter((n) => tool[n] === undefined)
	if (gone.length) { console.error(`context: --prove-red: bin/context.mjs did not pass ${gone.join(", ")} to test/context-red.mjs`); process.exit(2) }
	;({ argv0Of, SELFFILE } = tool)
	const dir = mkdtempSync(join(tmpdir(), "comm-ctx-prove-"))
	process.on("exit", () => { try { rmSync(dir, { recursive: true, force: true }) } catch {} })
	// The registry arms must build their own registry, never touch the machine's. Set
	// before any child is spawned, because every child inherits it - the same reason
	// CLAUDE_COMM_PROJECTS exists. A control that writes into the real world is not a
	// control, and this one would write into the sensor every live session depends on.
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
	process.env.CLAUDE_COMM_RUNTIME = join(dir, "runtime")
	let n = 0, failed = 0
	const check = (name, pass, detail) => {
		console.log(`  ${pass ? "✓" : "✗"} ${name.padEnd(46)} ${detail}`)
		if (!pass) failed++
	}
	const write = (lines) => {
		const p = join(dir, `t${++n}.jsonl`)
		writeFileSync(p, lines.map((l) => JSON.stringify(l)).join("\n") + "\n")
		return p
	}
	const asst = (tok, pad = 0) => ({
		type: "assistant",
		message: { usage: { input_tokens: 2, cache_read_input_tokens: tok - 2, output_tokens: 10 }, pad: "x".repeat(pad) },
	})
	const user = () => ({ type: "user", message: { content: "hello" } })
	const read = (p, extra = []) => {
		const r = spawnSelf([...(p ? ["--transcript", p] : []), "--json", ...extra])
		try { return { ...JSON.parse(r.stdout), exit: r.status } } catch { return { state: "parse-failed", exit: r.status, raw: r.stdout } }
	}

	console.log("\ncontext sensor - negative control\n")

	const small = read(write([user(), asst(100_000)]))
	const big = read(write([user(), asst(700_000)]))
	check("the reading follows the usage, not the file", small.tokens === 100_000 && big.tokens === 700_000,
		`${small.tokens} then ${big.tokens}`)
	check("state crosses ok -> close on that alone", small.state === "ok" && big.state === "close",
		`${small.state} -> ${big.state}`)

	// One variable: a megabyte of padding on the SAME usage. If the tool were measuring
	// the file, this would move. It must not.
	const fat = read(write([user(), asst(100_000, 1_000_000)]))
	check("a 1 MB transcript with a small context stays small", fat.tokens === 100_000,
		`${fat.tokens} tokens from a ${(statSync(join(dir, `t${n}.jsonl`)).size / 1e6).toFixed(1)} MB file`)

	// The tail window must not be able to answer "no usage": the last usage sits before
	// a padded line far bigger than TAIL.
	const buried = read(write([user(), asst(222_222), { type: "user", message: { content: "x".repeat(2_000_000) } }]))
	check("a usage buried behind a >512 KB line is still found", buried.tokens === 222_222,
		`${buried.tokens} via ${buried.via}`)

	// Absence must not render as a comfortable zero.
	const empty = read(write([user(), { type: "assistant", message: { content: "no usage here" } }]))
	check("no usage entry reports UNKNOWN, never 0", empty.state === "unknown" && empty.tokens === null,
		`state=${empty.state} tokens=${JSON.stringify(empty.tokens)}`)

	// The budget is an input, not a constant of nature: the same file must change state
	// when the ceiling moves, or the percentage is theatre.
	const tight = read(join(dir, "t1.jsonl") && write([user(), asst(100_000)]), ["--budget", "150000"])
	check("the state follows --budget on an identical file", tight.state === "close",
		`100k of 150k -> ${tight.state}`)

	// The growth rate must follow the usage delta, and nothing else.
	// Three prompts, because a rate now needs two whole intervals (R3) - a single interval
	// is unbiased but a sample of one, and this number decides whether a session closes.
	const flat = read(write([user(), asst(200_000), user(), asst(200_000), user(), asst(200_000)]))
	const rising = read(write([user(), asst(200_000), user(), asst(300_000), user(), asst(400_000)]))
	check("growth per turn follows the usage delta", flat.perTurn === null && rising.perTurn > 0,
		`flat=${JSON.stringify(flat.perTurn)} rising=${rising.perTurn}`)

	// REGRESSION GUARD. The first version computed the rate only on a full read, and
	// every real transcript is past the tail threshold - so the one actionable number
	// was null on every real input and present only in fixtures like the ones above.
	// This arm is the one that would have caught it: it must exceed TAIL.
	const bigPath = write([user(), asst(200_000, 300_000), user(), asst(300_000, 300_000), user(), asst(400_000, 300_000)])
	const bigRead = read(bigPath)
	check("a >512 KB file still yields a rate", bigRead.perTurn > 0,
		`${(statSync(bigPath).size / 1024).toFixed(0)} KB, via ${bigRead.via}, perTurn=${bigRead.perTurn}`)

	// ---- properties review #3 showed the harness could not see ----------------

	// R3. The rate must depend on the recent turns and NOTHING else - not on how much
	// history precedes them, which is what decides tail-versus-full. Same three closing
	// turns, one file short enough to read whole and one padded past the tail threshold.
	const recent = [user(), asst(100_000), user(), asst(140_000), user(), asst(180_000)]
	const short = read(write(recent))
	const long = read(write([user(), asst(50_000, 700_000), ...recent]))
	check("R3 the same recent turns give the same rate", short.perTurn === long.perTurn && short.perTurn === 40_000,
		`short(${short.via})=${short.perTurn} long(${long.via})=${long.perTurn}`)
	check("R3 and the same rounds-left", short.roundsLeft === long.roundsLeft,
		`${short.roundsLeft} vs ${long.roundsLeft}`)

	// R6. A budget that cannot be parsed must not produce the most comfortable answer.
	const bad = read(join(dir, "t1.jsonl"), ["--budget", "abc"])
	const eaten = read(join(dir, "t1.jsonl"), ["--budget", "--json"])
	check("R6 an unparseable budget is refused, not defaulted", bad.exit === 2 && eaten.exit === 2,
		`--budget abc -> exit ${bad.exit}; --budget <empty, eats next flag> -> exit ${eaten.exit}`)

	// R7. A guessed reading must be visible to a MACHINE. Reached only by a caller with no
	// claude ancestor, so the arm detaches with setsid --fork, exactly as the reviewer did.
	{
		// Hermetic: the arm builds the ambiguity it tests - two transcripts for one
		// directory - instead of hoping the caller's machine has some.
		const out = join(dir, "guess.out")
		const work = join(dir, "amb"); mkdirSync(work, { recursive: true })
		const proj = join(dir, "projects", work.replace(/[/.]/g, "-"))
		mkdirSync(proj, { recursive: true })
		for (const n of ["one", "two"]) {
			writeFileSync(join(proj, `${n}.jsonl`), JSON.stringify(asst(120_000)) + "\n")
		}
		spawnSync("setsid", ["--fork", "sh", "-c",
			`cd ${work} && CLAUDE_COMM_PROJECTS=${join(dir, "projects")} ${process.execPath} ${SELFFILE} --json > ${out} 2>&1; echo "exit=$?" >> ${out}`],
			{ encoding: "utf8" })
		let txt = ""
		for (let i = 0; i < 40 && !/exit=/.test(txt); i++) {
			try { txt = readFileSync(out, "utf8") } catch {}
			if (!/exit=/.test(txt)) spawnSync("sleep", ["0.1"])
		}
		const code = (txt.match(/exit=(\d+)/) || [])[1]
		const guessed = /"guessed":true/.test(txt)
		check("R7 an ambiguous session refuses a verdict", code === "3" && guessed,
			`detached call -> exit ${code}, guessed=${guessed}`)
	}

	// F3 (review #5). R7's fixture writes TWO transcripts, so it only ever built the
	// labelled branch. With ONE the label was lowercase, `/^GUESSED/` did not match, and
	// the tool produced a full verdict at exit 0 with `guessed:false` - R7's own defect
	// surviving in the branch R7 could not reach. A freshly created project directory
	// holds exactly one transcript, and a self-launched expert is exactly the caller with
	// no `claude` ancestor that lands here.
	{
		const out = join(dir, "single.out")
		const work = join(dir, "single"); mkdirSync(work, { recursive: true })
		const proj = join(dir, "projects3", work.replace(/[/.]/g, "-"))
		mkdirSync(proj, { recursive: true })
		writeFileSync(join(proj, "only.jsonl"), JSON.stringify(asst(400_000)) + "\n")
		spawnSync("setsid", ["--fork", "sh", "-c",
			`cd ${work} && CLAUDE_COMM_PROJECTS=${join(dir, "projects3")} ${process.execPath} ${SELFFILE} --json > ${out} 2>&1; echo "exit=$?" >> ${out}`],
			{ encoding: "utf8" })
		let txt = ""
		for (let i = 0; i < 40 && !/exit=/.test(txt); i++) {
			try { txt = readFileSync(out, "utf8") } catch {}
			if (!/exit=/.test(txt)) spawnSync("sleep", ["0.1"])
		}
		const code = (txt.match(/exit=(\d+)/) || [])[1]
		check("F3 a SINGLE-transcript guess is refused too",
			code === "3" && /"guessed":true/.test(txt),
			`one transcript, no claude ancestor -> exit ${code}, guessed=${/"guessed":true/.test(txt)}`)
	}

	// ---- C4/C5: a DESCENDANT of a session is not the session ------------------
	//
	// Review #8 C4 measured a `claude -p` child - named `claude`, holding its parent's
	// inherited scratch descriptor - being labelled "session CLEARED (launched as <the
	// PARENT's uuid>)". A wrong claim about somebody else's session, printed with the
	// confidence of a measurement. `test/selftest.mjs` spawns exactly this shape.
	//
	// ONE VARIABLE: whether the process has a `claude` ancestor. Everything else is held
	// identical - the same executable named `claude`, the same inherited-looking scratch
	// descriptor, the same registry entry naming a DIFFERENT uuid.
	//
	// 🔴 THE POSITIVE CONTROL CANNOT BE BUILT AS A CHILD OF THIS SUITE, because the suite
	// itself runs under a `claude` session and every descendant inherits that ancestry.
	// It is built with `setsid --fork`, which reparents the process out of this tree. If
	// the machine will not do that - no setsid, or a subreaper named `claude`, which is
	// not a thing - this arm reports SKIPPED-AS-FAILURE rather than passing on a fixture
	// it did not manage to arm. A control that quietly measures nothing is the failure
	// mode this file exists to prevent.
	{
		const uuidA = "aaaaaaaa-1111-2222-3333-444444444444"   // what the process was LAUNCHED as
		const uuidB = "bbbbbbbb-1111-2222-3333-444444444444"   // what the registry names NOW
		// PER-RUN, not fixed. It was /tmp/claude-999999/zz-context-arm for every process on the
		// machine, and this block ends by removing it recursively - so two sensor controls at
		// once (six live sessions here) would delete each other's fixture. Same class as the
		// join(dir,"claude") collision fixed inside this very block one day earlier, which is
		// how it got noticed at all. The /tmp/claude-<digits>/ shape is required: it is what
		// scratchUuidOfPid() matches.
		const scratchRoot = join("/tmp", `claude-9${String(process.pid).padStart(6, "0")}`, "zz-context-arm")
		const scratchA = join(scratchRoot, uuidA, "tasks")
		mkdirSync(scratchA, { recursive: true })
		const held = join(scratchA, "held")
		writeFileSync(held, "")
		// A SECOND scratch dir whose uuid IS owned by a live registry entry - the shape a
		// process holding an INHERITED descriptor is really in, since the session that owns
		// the directory is normally still running. uuidA above is owned by nobody, which is
		// what a genuinely cleared session looks like.
		const uuidOwned = "cccccccc-1111-2222-3333-444444444444"
		const scratchOwned = join(scratchRoot, uuidOwned, "tasks")
		mkdirSync(scratchOwned, { recursive: true })
		const heldOwned = join(scratchOwned, "held")
		writeFileSync(heldOwned, "")
		const transcriptOwned = join(dir, `${uuidOwned}.jsonl`)
		writeFileSync(transcriptOwned, readFileSync(write([user(), asst(111_000)])))
		// ITS OWN DIRECTORY. The file must be NAMED `claude` for argv0 to matter, and an arm
		// two screens down creates join(dir, "claude") as a symlink to /bin/sh - its
		// symlinkSync is wrapped in a silent catch, so whichever arm runs second inherits the
		// other one's file and measures nothing it thinks it is measuring. Found by running
		// the suite, not by reading it.
		const armDir = join(dir, "c4-descendant"); mkdirSync(armDir, { recursive: true })
		const fakeClaude = join(armDir, "claude")
		writeFileSync(fakeClaude, readFileSync(process.execPath))
		chmodSync(fakeClaude, 0o755)
		const transcriptB = join(dir, `${uuidB}.jsonl`)
		writeFileSync(transcriptB, readFileSync(write([user(), asst(222_000)])))

		const script = `require("fs").openSync(process.argv[1],"r");setTimeout(()=>{},30000)`
		const pidOfMarker = (marker) => {
			for (const e of readdirSync("/proc")) {
				if (!/^\d+$/.test(e)) continue
				try {
					if (readFileSync(`/proc/${e}/cmdline`, "utf8").includes(marker)) return Number(e)
				} catch {}
			}
			return 0
		}
		const marker = `zz-ctx-${process.pid}-${Date.now()}`
		// 🔴 NOTHING IS SIGNALLED THAT THIS ARM DID NOT POSITIVELY IDENTIFY, and the reason is
		// the defect review #9 C2 measured in the first version of this block, written the day
		// before: the cleanup read `process.kill(topPid)`, `pidOfMarker` returns **0** when its
		// scan finds nothing, and `kill(2)` with pid 0 signals EVERY PROCESS IN THE CALLER'S
		// PROCESS GROUP. It does not throw, so the `catch {}` caught nothing. Armed against the
		// real code with a `setsid` shim that exits 1 - exactly the failure the comment below
		// anticipates - it killed the suite, its shell and a bystander `sleep`, and the
		// SKIPPED-AS-FAILURE degradation this block promises was never reached, because the
		// cleanup that precedes it is what killed the process.
		//
		// So: a pid is killed only when it is > 0 AND still carries this run's marker, and it
		// is killed BY GROUP (`-pid`), which is the idiom test/attack.mjs already uses in six
		// places. `detached: true` makes the child its own group leader so that group is the
		// unit; the setsid child is a session leader and already is.
		const killMine = (p, mk) => {
			if (!Number.isInteger(p) || p <= 0) return
			try { if (!readFileSync(`/proc/${p}/cmdline`, "utf8").includes(mk)) return } catch { return }
			try { process.kill(-p) } catch { try { process.kill(p) } catch {} }
		}
		// TOP-LEVEL: reparented away from this suite by setsid --fork.
		spawnSync("setsid", ["--fork", fakeClaude, "-e", script, held, marker], { stdio: "ignore" })
		const topPid = pidOfMarker(marker)
		// DESCENDANT: identical in every way except that this suite is its parent.
		const marker2 = `${marker}-child`
		const child = spawn(fakeClaude, ["-e", script, held, marker2], { stdio: "ignore", detached: true })
		const kidPid = child.pid

		// LEG 3, THE ORPHAN. Review #9 C3: a child whose `claude` parent has EXITED is
		// reparented to systemd, has no claude ancestor, and keeps the descriptor it
		// inherited - so ancestry alone hands it the note. The arm could not see that because
		// it held its descendant leg as a LIVE child, which is the one state the defect does
		// not need. Here the parent is a `claude`-named process that spawns and exits.
		const markerO = `${marker}-orphan`
		const spawner = `const{spawn}=require("child_process");spawn(process.argv[1],["-e",process.argv[2],process.argv[3],process.argv[4]],{stdio:"ignore",detached:true}).unref()`
		spawnSync(fakeClaude, ["-e", spawner, fakeClaude, script, heldOwned, markerO], { stdio: "ignore" })
		const orphanPid = pidOfMarker(markerO)
		// The owner of that scratch uuid, alive and registered - the discriminator's input.
		registryRecord({ pid: process.pid, transcript: transcriptOwned, agent: "control", source: "startup" })

		// the live-parented leg needs a claude above THIS control: without one the child has no claude ancestor either, and that leg is not measured
		const above = sessionPid()
		const ancestryOk = topPid > 0 && kidPid > 0 && orphanPid > 0 &&
			!hasClaudeAncestorForArm(topPid) && (!above || hasClaudeAncestorForArm(kidPid)) &&
			!hasClaudeAncestorForArm(orphanPid)
		let topHow = "", kidHow = "", orphanHow = ""
		if (ancestryOk) {
			registryRecord({ pid: orphanPid, transcript: transcriptB, agent: "control", source: "clear" })
			orphanHow = String(read(null, ["--pid", String(orphanPid)]).how || "")
			try { unlinkSync(join(registryDir(), `${orphanPid}.json`)) } catch {}
		}
		if (ancestryOk) {
			registryRecord({ pid: topPid, transcript: transcriptB, agent: "control", source: "clear" })
			registryRecord({ pid: kidPid, transcript: transcriptB, agent: "control", source: "clear" })
			topHow = String(read(null, ["--pid", String(topPid)]).how || "")
			kidHow = String(read(null, ["--pid", String(kidPid)]).how || "")
			for (const p of [topPid, kidPid]) { try { unlinkSync(join(registryDir(), `${p}.json`)) } catch {} }
		}
		killMine(topPid, marker); killMine(kidPid, marker2); killMine(orphanPid, markerO)
		try { unlinkSync(join(registryDir(), `${process.pid}.json`)) } catch {}
		try { rmSync(scratchRoot, { recursive: true, force: true }) } catch {}

		check("only a real session gets the cleared note",
			ancestryOk && /re-registered after a \/clear/.test(topHow) &&
			(!above || !/re-registered/.test(kidHow)) && !/re-registered/.test(orphanHow),
			ancestryOk
				? (above ? "" : "NOT ARMED (no claude above): the live-parented leg was not measured · ") + `top-level, uuid owned by nobody -> "${topHow.slice(-46)}" (POSITIVE CONTROL: the note ` +
				  `must fire here or this arm proves nothing); LIVE-parented child -> "${kidHow.slice(-30)}"; ` +
				  `ORPHAN holding a uuid a live session owns -> "${orphanHow.slice(-30)}"`
				: `SKIPPED-AS-FAILURE: could not build the fixture (top=${topPid} kid=${kidPid} ` +
				  `orphan=${orphanPid}) - nothing was measured`)
	}

	// ---- the registry: pid -> the transcript that pid is writing NOW ----------
	// FINDINGS.md#clear-blind. The scratch directory names the session a process was
	// LAUNCHED as, so after a /clear this tool answered from a DEAD session with exit 0 -
	// and a self-rebooting leader is a cleared session by construction, so the trigger
	// would have re-fired forever and looked like the feature working. These four arms
	// are the ones that would have caught it.
	{
		const live = write([user(), asst(321_000)])
		const me = process.pid
		const entry = join(registryDir(), `${me}.json`)

		// The registry is the AUTHORITY. This process has no claude scratch directory at
		// all, so nothing but the registry can resolve it - and it must.
		const wrote = registryRecord({ pid: me, transcript: live, agent: "control", source: "startup" })
		const hit = read(null, ["--pid", String(me)])
		check("a registered pid resolves to ITS transcript", wrote.ok && hit.tokens === 321_000,
			`write ok=${wrote.ok} -> ${hit.tokens} tokens via ${hit.how}`)

		// ONE VARIABLE: the same pid, the same file, a start time that no longer matches.
		// That is a recycled pid, and it is the exact shape of the failure this replaced -
		// a confident answer about a process that is not the one recorded. It must MISS.
		const good = readFileSync(entry, "utf8")
		writeFileSync(entry, JSON.stringify({ ...JSON.parse(good), start: (startTimeOf(me) || 0) + 1 }) + "\n")
		const recycled = read(null, ["--pid", String(me)])
		writeFileSync(entry, good)
		check("a RECYCLED pid is a miss, not an answer", recycled.exit === 2 && recycled.tokens === null,
			`start moved by one tick -> exit ${recycled.exit}, tokens=${JSON.stringify(recycled.tokens)}`)

		// An unregistered pid must refuse rather than fall back to the resolution this
		// replaced. There is no --allow-guess for this: the old answer was plausible and
		// in range, which is worse than no answer, because a loop cannot tell it apart.
		unlinkSync(entry)
		const missing = read(null, ["--pid", String(me)])
		check("an unregistered pid REFUSES", missing.exit === 2 && missing.tokens === null,
			`exit ${missing.exit} - ${String(missing.why).slice(0, 60)}`)

		// F1 (review #5), the best catch the brief named. A `/clear` leaves pid, boot id and
		// start tick ALL matching, because it is the same process - so an entry whose
		// refresh did not happen was indistinguishable from a fresh one and the sensor
		// answered with the DEAD transcript at exit 0. The fix is that `record()` removes
		// the old entry BEFORE it validates anything, so every failure leaves a miss rather
		// than a lie. One variable: whether the new start managed to record.
		{
			registryRecord({ pid: me, transcript: live, agent: "control", source: "startup" })
			const fresh = read(null, ["--pid", String(me)])
			// the new session starts; its hook fires but carries no transcript_path
			const failed = registryRecord({ pid: me, transcript: "", agent: "control", source: "clear" })
			const after = read(null, ["--pid", String(me)])
			check("a start that CANNOT record invalidates the old entry",
				fresh.tokens === 321_000 && !failed.ok && failed.invalidated === true &&
				after.exit === 2 && after.tokens === null,
				`before=${fresh.tokens} -> a start that could not record -> exit ${after.exit}, ` +
				`tokens=${JSON.stringify(after.tokens)} (a stale answer would be ${fresh.tokens})`)
		}

		// F2 (review #5). An unparseable or shell-eaten --pid used to fall through to the
		// own-session path and answer - a DIFFERENT session's number, exit 0, guessed:false.
		{
			registryRecord({ pid: me, transcript: live, agent: "control", source: "startup" })
			// G1: the first version of this arm was a VOID PROBE. It asserted a refusal and
			// measured a registry MISS - the hermetic registry held no entry for the child's
			// own session, so the fall-through it exists to forbid answered nothing anyway.
			// The fall-through has to be ARMED for the assertion to mean anything. `fallback`
			// is the positive control that proves it is: if that ever stops being a number,
			// this arm has gone void again and every refusal below proves nothing.
			const above = sessionPid()   // the fall-through is a claude's: with none above it cannot be armed, and the leg says so instead of going red for the world
			if (above) registryRecord({ pid: above, transcript: live, agent: "control", source: "startup" })
			const fallback = read(null, [])
			const eaten = read(null, ["--pid"])           // --pid last on the line
			const empty = read(null, ["--pid", ""])       // --pid "$UNSET", quoted
			const junk = read(null, ["--pid", "12x"])
			const zero = read(null, ["--pid", "0"])
			// exit 2 AND no verdict at all. An argument this tool could not honour is a
			// usage error, not missing data, so it takes `--budget`'s idiom: a message on
			// stderr and nothing on stdout. What must never happen is a NUMBER - which is
			// what the own-session fall-through produced, for a different session.
			const noVerdict = (r) => r.exit === 2 && r.tokens == null && !/"state":"(ok|watch|close)"/.test(r.raw || "")
			check("F2/G1 a --pid that was eaten or unparseable REFUSES",
				(!above || fallback.tokens === 321_000) && [eaten, empty, junk, zero].every(noVerdict),
				(above ? "" : "NOT ARMED (no claude above): the refusals were played, the fall-through they forbid is not there to be fallen into · ") +
				`positive control (the own-session fall-through IS armed) = ${fallback.tokens}; ` +
				`--pid <last> -> ${eaten.exit}, --pid "" -> ${empty.exit}, --pid 12x -> ${junk.exit}, ` +
				`--pid 0 -> ${zero.exit} (all must be exit 2 with no verdict)`)
		}

		// THE THIRD STATE (2026-09-08), and the arm is aimed at the WORD, because the word
		// was the defect. A registered session whose transcript does not exist was reported
		// as "that file is gone" - an assertion of LOSS. Measured that morning on four live
		// field sessions: a session that has been launched and has taken no turn has no
		// transcript at all, and those four sat in that state for eight minutes. The word
		// told their leader his sensor was broken while the truth was that his experts had
		// not started. Nothing in the code was wrong; the CLAIM was.
		//
		// ONE VARIABLE: whether the named file exists. The entry, the pid and the start tick
		// are byte-identical across the two reads - the second read is the same registry
		// entry with the file created underneath it.
		//
		// THE POSITIVE CONTROL IS THAT SECOND READ. If `present` ever stops measuring a
		// number and a "quiet" row, this arm has gone void: it would then be asserting a
		// refusal on a path no real session travels, which is exactly the shape review #6
		// found five times. An arm that can only go red is not yet an arm that goes red for
		// the property in its own title.
		{
			const ghost = join(dir, "never-written.jsonl")   // named by the entry, never created
			registryRecord({ pid: me, transcript: ghost, agent: "control", source: "startup" })
			const absent = read(null, ["--pid", String(me)])
			const absentRows = (() => { try { return JSON.parse(spawnSelf(["--sessions", "--json"]).stdout) } catch { return {} } })()
			writeFileSync(ghost, JSON.stringify(asst(50_000)) + "\n")
			const present = read(null, ["--pid", String(me)])
			const presentRows = (() => { try { return JSON.parse(spawnSelf(["--sessions", "--json"]).stdout) } catch { return {} } })()
			const rowOf = (o) => ((o && o.sessions) || []).find((r) => r.pid === me) || {}
			const saysGone = /\bgone\b/.test(String(absent.why))
			check("a session with NO transcript is 'not yet', never 'gone'",
				absent.exit === 2 && absent.tokens === null && !saysGone &&
				/no such file exists/.test(String(absent.why)) &&
				rowOf(absentRows).state === "no-transcript" &&
				present.tokens === 50_000 && rowOf(presentRows).state === "quiet",
				`file absent -> exit ${absent.exit}, --sessions state=${rowOf(absentRows).state}, ` +
				`the word "gone"=${saysGone} (must be false); the SAME entry with the file created -> ` +
				`${present.tokens} tokens, state=${rowOf(presentRows).state} (POSITIVE CONTROL: anything but ` +
				`"quiet" here means the arm measured a path no session travels)`)
			registryRecord({ pid: me, transcript: live, agent: "control", source: "startup" })
		}

		// `--sessions` must report the AGE of the last write, not merely that a file is
		// there. One variable: the transcript's mtime, moved back an hour under an entry
		// that is otherwise untouched. The control is the first read - a file written just
		// now must read as seconds, or the second read proves nothing about the arithmetic.
		{
			const t = join(dir, "aged.jsonl")
			writeFileSync(t, JSON.stringify(asst(10_000)) + "\n")
			registryRecord({ pid: me, transcript: t, agent: "control", source: "startup" })
			const rowNow = (() => { try { return (JSON.parse(spawnSelf(["--sessions", "--json"]).stdout).sessions || []).find((r) => r.pid === me) || {} } catch { return {} } })()
			const hour = new Date(Date.now() - 3600_000)
			utimesSync(t, hour, hour)
			const rowOld = (() => { try { return (JSON.parse(spawnSelf(["--sessions", "--json"]).stdout).sessions || []).find((r) => r.pid === me) || {} } catch { return {} } })()
			check("--sessions measures the SILENCE, not just presence",
				rowNow.state === "quiet" && rowNow.quiet_s !== null && rowNow.quiet_s < 60 &&
				rowOld.state === "quiet" && rowOld.quiet_s >= 3500,
				`written now -> quiet ${rowNow.quiet_s}s (control: must be seconds); mtime moved back 1 h -> ` +
				`quiet ${rowOld.quiet_s}s (must be ~3600 - a row that cannot move is not a measurement)`)
			registryRecord({ pid: me, transcript: live, agent: "control", source: "startup" })
		}

		// REGRESSION GUARD, and the one that matters most. A real session - a process with
		// a `claude` ancestor - that is not in the registry used to fall through to the
		// newest transcript in its directory. Here the directory is deliberately ambiguous,
		// so the fall-through would answer (exit 3, "guessed"). It must refuse instead:
		// exit 2, no number at all. The arm builds a fake `claude` parent because the
		// property is about having an ancestor, not about who is running the test.
		{
			const out = join(dir, "unregistered.out")
			const work = join(dir, "unreg"); mkdirSync(work, { recursive: true })
			const proj = join(dir, "projects2", work.replace(/[/.]/g, "-"))
			mkdirSync(proj, { recursive: true })
			for (const nm of ["one", "two"]) writeFileSync(join(proj, `${nm}.jsonl`), JSON.stringify(asst(120_000)) + "\n")
			const fake = join(dir, "claude")
			try { symlinkSync("/bin/sh", fake) } catch {}
			// Two commands, so the shell cannot exec-optimise itself away and lose the
			// argv[0] this arm depends on.
			spawnSync(fake, ["-c",
				`cd ${work} && CLAUDE_COMM_PROJECTS=${join(dir, "projects2")} ${process.execPath} ${SELFFILE} --json > ${out} 2>&1; echo "exit=$?" >> ${out}`],
				{ encoding: "utf8" })
			let txt = ""
			try { txt = readFileSync(out, "utf8") } catch {}
			const code = (txt.match(/exit=(\d+)/) || [])[1]
			check("an unregistered SESSION refuses, never guesses", code === "2" && !/"tokens":\s*\d/.test(txt),
				`claude-parented, 2 transcripts in reach -> exit ${code} (a guess would be 3)`)
		}
	}

	console.log(`\n${failed ? `✗ ${failed} sensor propert(y/ies) NOT demonstrated` : "✓ every sensor property demonstrated by a moved variable"}\n`)
	process.exit(failed ? 1 : 0)
}

function spawnSelf(args) {
	return spawnSync(process.execPath, [SELFFILE, ...args], { encoding: "utf8" })
}
