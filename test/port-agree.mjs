#!/usr/bin/env node
/**
 * Claude Toolbox PORT AGREE - `node bin/<tool>.mjs ...` against `toolbox <tool> ...` (toolbox/). One property: FOR THE SAME
 * COMMANDS IN THE SAME PROJECT, same stdout, stderr and exit, same files left (names, kinds, modes, bytes), once times and
 * random ids are replaced.
 * A green run with --only, --coverage or --mutants skips the judge's own controls and cannot vouch for the judge.
 *
 *   node test/port-agree.mjs                          every tool: its scenarios, its controls, then the source's gates
 *   node test/port-agree.mjs --tool <name>            that tool alone (comm, regex, ...: one file each in test/port/)
 *   node test/port-agree.mjs --only <text>            the scenarios whose name holds <text>
 *   node test/port-agree.mjs ... --say                with each, the first line Node answered at each step
 *   node test/port-agree.mjs --coverage               each block of the tool's Node source that no scenario ran (Node alone)
 *   node test/port-agree.mjs --many <n> --seed <s>    n projects and command lists mixed from the same pieces (--tool: comm)
 *   node test/port-agree.mjs --mutants <file.json>    builds each mutant of toolbox/ and says whether its case reddens (compiles)
 *   ... --bin <path> [--standin <path>]               other binaries: their print is then not compared
 *   ... --on-purpose                                  plays although the tree's Node tools differ from the judge's commit
 *
 * Node's side is a COMMIT (test/port/oracle.mjs), never the tree: where it cannot be that, nothing is played (exit 2). And
 * what Node LOADS is read at each step (NODE_V8_COVERAGE; with --many, on one command line in fifty): one file of the
 * tree's bin/, hook/ or install.mjs is a fault, and so is a Node command line that leaves none. A step that ends Node from
 * outside says so (`unproven: "killed"`), and those steps are counted in what is printed.
 *
 * The verbs that only read (who, sent, log, inbox, whoami) also run one after the other on ONE project, nothing replaced.
 * Then each tool's own checks with their controls, the refusals of its Node source counted by the blocks that ran, and a
 * build with a panic planted in a hook (compiled without optimisation: some seconds), with and without the line of main.rs.
 *
 * In the project and HOME/.claude/sessions, recognized times near the run are smoothed.
 * Other neighbours retain dates as text. Filesystem timestamps are ignored.
 * With --mutants, only "hangs": true accepts a timeout as a fault of the program. A Node timeout always prevents a verdict.
 * For "no answer in 15 s, ended by the judge", replay that scenario 50 times before changing the program.
 * Look for a parent `.git` before, between and after the sides and at each step, including --many.
 * A visit entirely between two looks can escape detection. Use a TMPDIR outside any repository.
 * A timeout is final. Otherwise count each affected pair once and replay it at most three times. A .git seen on the last attempt is a fault.
 * Read the replay count and paths even on green, since a replay may hide an intermittent failure.
 * Each scenario is built, run with Node, removed, built again at the same path and run with the program. The environment is
 * built, never inherited. The sessions `who` must see are stand-ins the judge starts (argv[0] `claude`, cwd in the throwaway
 * project, a record under a throwaway HOME): the machine's own sessions have no folder there, so they stay out of both.
 * Exit 0: no fault. 1: faults. 2: nothing was compared. 3: no fault, but --on-purpose: never to be taken for 0.
 */
import { readFileSync, readdirSync, existsSync, realpathSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL, fileURLToPath } from "node:url"
import { PKG, CRATE, binaryIn, printOf, build, playScenarios, judgeControls, proofControls, playCoverage, playControls, playWorld, saidWorld, startChecks, playPanic, coverOf, refusals, notRandom, playStandin, playMany, playMutants, sourceFaults, sourceControls, crate, unbuilt, probes, useStandin } from "./port/core.mjs"
import { held, Refused, oracleControls, gateFaults, judgeFiles } from "./port/oracle.mjs"

/** Every file of test/port/ that exports `tool`, in the order of their names. */
async function toolsOf() {
	const out = []
	for (const f of readdirSync(join(PKG, "test", "port")).sort()) {
		if (!f.endsWith(".mjs")) continue
		const m = await import(pathToFileURL(join(PKG, "test", "port", f)).href)
		if (m.tool) out.push(m.tool)
	}
	return out
}

let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch {}
if (isEntry) {
	const argv = process.argv.slice(2), opt = (name) => { const i = argv.indexOf(name); return i < 0 ? undefined : argv[i + 1] }
	// before a tool's judge is even read: Node's side is there and is Node's own, or nothing is played
	let node
	try { node = held() } catch (e) { if (!(e instanceof Refused)) throw e; console.log(e.message); process.exit(2) }
	for (const line of node.said) console.log(line)
	// in every mode: the line gate, then at the very end the Node side's folder read again, and what must be said last
	const lines = gateFaults(judgeFiles())
	for (const f of lines) console.log(`✗ judge: ${f}`)
	process.on("exit", (code) => {
		const written = node.reread()
		if (written.length) console.log(`✗ the Node side's folder was written during the run, what it compared is not the commit: ${written.join(", ")}`)
		for (const line of node.again) console.log(line)
		if ((written.length || lines.length) && code === 0) process.exitCode = 1
		else if (node.purpose && code === 0) process.exitCode = 3
	})
	// Some controls capture the test build when their module loads.
	if (opt("--standin")) useStandin(opt("--standin"))
	const all = await toolsOf()
	const named = opt("--tool"), tools = named === undefined ? all : all.filter((t) => t.word === named)
	if (!tools.length) { console.log(`no tool '${named}' (known: ${all.map((t) => t.word).join(", ")})`); process.exit(2) }
	if (argv.includes("--mutants")) {
		let survived = 0
		for (const m of playMutants(JSON.parse(readFileSync(opt("--mutants"), "utf8")), all)) {
			if (!m.red?.length) survived++
			console.log(`${m.red?.length ? "✓ red" : "✗ NOT RED"} ${m.name} | ${m.no ?? m.red?.[0] ?? `no scenario of '${m.case}' reddens`}`)
			if (m.world?.pairs) console.log(`    ${saidWorld(m.world)}`)
		}
		process.exit(survived ? 1 : 0)
	}
	if (argv.includes("--coverage")) {
		let bad = 0
		for (const tool of tools) {
			const r = playCoverage(tool)
			console.log(`${tool.word}: ${r.observed} observation step(s) on Node’s side`)
			for (const f of r.tree) { bad++; console.log(`✗ ${f}`) }
			for (const b of r.missed) console.log(`  never run  ${b.at}  ${b.text}`)
			if (r.throws.total) console.log(`'${tool.word}': ${r.throws.reached}/${r.throws.total} throw sites ran${r.throws.missed.length ? ` - not: ${r.throws.missed.join(", ")}` : ""}`)
			console.log(`'${tool.word}': ${r.missed.length} block(s) of ${tool.covered ?? (tool.sources ?? [tool.script]).join(", ")} that no scenario ran`)
			if (r.control.name === undefined) continue
			if (!r.control.appeared.length) bad++
			console.log(r.control.appeared.length ? `✓ control: without '${r.control.name}', ${r.control.appeared.length} more (${r.control.appeared[0].at})` : `✗ control: without '${r.control.name}' no block appears`)
		}
		process.exit(bad ? 1 : 0)
	}
	const observations = (n) => console.log(`· ${n} observation step(s) per side, counted separately from tool commands`)
	const controls = () => {
		let bad = 0
		for (const c of judgeControls()) {
			if (!c.ok) bad++
			console.log(`${c.ok ? "✓" : "✗"} control: ${c.name}${c.ok ? "" : " - " + c.got}`)
		}
		return bad
	}
	const unseen = (n) => n && console.log(`· ${n} step(s) say they end Node from outside (unproven: "killed"): what Node ran there is not proven`)
	const bin = opt("--bin") ?? binaryIn()
	const why = opt("--bin") ? (existsSync(bin) ? null : `no binary at ${bin}`) : unbuilt(bin)
	if (why) { console.log(why); process.exit(2) }
	// the build with the stand-in host and the probe verb: probe steps and the stand-in scenarios play it
	const standin = opt("--standin") ?? binaryIn(CRATE, "target/standin")
	useStandin(standin)
	const stale = opt("--standin") ? null : unbuilt(standin, `${printOf()}+standin`)
	if (stale && tools.some((t) => t.standin || t.testOnly || t.checks?.some((c) => c.probe) || probes(t.scenarios) || t.mixed)) {
		const r = build(CRATE, "pipe", { target: "target/standin", features: ["standin-host"] })
		if (r.status !== 0) { console.log(`✗ the test build does not build:\n${r.stderr}`); process.exit(1) }
	}
	if (argv.includes("--many")) {
		const tool = all.find((t) => t.word === (named ?? "comm"))
		if (!tool.mixed) { console.log(`'${tool.word}' has no random mix`); process.exit(2) }
		const r = playMany(bin, tool, Number(opt("--many")), Number(opt("--seed") ?? 1))
		for (const f of r.faults.slice(0, 20)) console.log(`✗ project ${f.project}\n    ${f.faults.join("\n    ")}`)
		console.log(`seed ${r.seed}: ${r.n} projects, ${r.commands} commands, ${r.outcomes} distinct outcomes, ${r.faults.length} project(s) that differ`)
		console.log(saidWorld(r.world))
		console.log(`· what Node loaded was read on ${r.proven} of the ${r.lines} command lines Node was given (one in fifty)`)
		observations(r.observed)
		unseen(r.unproven)
		process.exit(controls() || r.faults.length ? 1 : r.commands ? 0 : 2)
	}
	const only = opt("--only")
	let faults = 0, played = 0
	const fail = (line) => { faults++; console.log(line) }
	for (const tool of tools) {
		const list = only ? tool.scenarios.filter((s) => s.name.includes(only)) : tool.scenarios
		if (!list.length) continue
		const cover = only ? undefined : coverOf(tool)
		const checks = only ? [] : startChecks(bin, tool)
		const rows = playScenarios(bin, tool, list, cover)
		if (argv.includes("--say")) for (const row of rows) {
			const words = (p) => Buffer.from(p.body, "latin1").toString("utf8")
			console.log(`· ${row.name}`)
			for (let i = 0; i < row.out.length; i += 3) console.log(`    ${row.out[i].name.replace(/ exit$/, "")} → ${row.out[i].body}: ${(words(row.out[i + 1]) || words(row.out[i + 2])).split("\n")[0].slice(0, 170)}`)
		}
		played += rows.length
		let differ = 0
		for (const r of rows.filter((r) => r.faults.length)) { differ++; console.log(`✗ ${r.name}\n    ${r.faults.slice(0, 5).join("\n    ")}${r.faults.length > 5 ? `\n    … ${r.faults.length - 5} more` : ""}`) }
		faults += differ
		console.log(`${rows.length - differ}/${rows.length} scenarios agree, ${rows.reduce((n, r) => n + r.commands, 0)} commands on each side, ${rows.replays} run(s) played again for an age`)
		console.log(saidWorld(rows.world))
		observations(rows.reduce((n, r) => n + r.observed, 0))
		unseen(rows.reduce((n, r) => n + r.unproven, 0))
		if (only) continue
		for (const c of playControls(bin, tool)) { const line = `control: a program that ${c.name} is red`; c.ok ? console.log(`✓ ${line}`) : fail(`✗ ${line} - it was not (${c.faults.slice(0, 2).join("; ")})`) }
		for (const c of playWorld(bin, tool)) c.ok ? console.log(`✓ control: ${c.name}`) : fail(`✗ control: ${c.name} - it was not (${c.said})`)
		for (const read of checks) {
			const c = read()
			c.faults.length ? fail(`✗ ${c.name}\n    ${c.faults.slice(0, 5).join("\n    ")}${c.faults.length > 5 ? `\n    … ${c.faults.length - 5} more` : ""}`) : console.log(`✓ ${c.name}`)
			c.armed ? console.log(`✓ control: the same check finds a program that is wrong`) : fail(`✗ control of '${c.name}': ${c.stopped.length ? `it stopped: ${c.stopped.join("; ")}` : "it finds nothing in a wrong program"}`)
		}
		// the proof's own controls: the same scenario, Node's files taken from where they must not be
		if (tool.script) {
			// A named difference of EXITS cannot serve: the first control wants the program's exit and Node's alike, to tell
			// "no proof" from "another answer" (leak-check's first scenario was one, and its control was red for that alone).
			const parts = (s) => s.steps.some((t) => t.apart && t.apart.node[0] !== t.apart.port[0])
			const proof = proofControls(bin, tool, list.find((s) => !parts(s)) ?? list[0], standin)
			if (!proof.length) console.log(`· no ${join("bin", tool.script)} in the tree: the proof of what Node loads is not armed for '${tool.word}'`)
			for (const c of proof) c.ok ? console.log(`✓ control: ${c.name}`) : fail(`✗ control: ${c.name} - not seen (${c.got})`)
		} else console.log(`· '${tool.word}' names no script of its own: the proof of what Node loads is not armed for it`)
		// `fewIds`: a tool that sends a letter now and then; its ids are only held apart within a run
		const odd = rows.ids.length && !tool.fewIds ? notRandom(rows.ids) : null
		if (!tool.fewIds) odd ? fail(`✗ ids: ${odd}`) : console.log(`✓ ids: ${rows.ids.length} ids of both sides end as random ones do`)
		const t = refusals(tool, cover)
		cover.close()
		if (t.total) {
			const line = `throw sites of ${(tool.sources ?? [tool.script]).join(" and ")} whose block ran: ${t.reached}/${t.total}`
			t.missed.length ? fail(`✗ ${line} - not: ${t.missed.join(", ")}`) : console.log(`✓ ${line}`)
			t.control.appeared.length ? console.log(`✓ control: without '${t.control.name}', ${t.control.appeared.join(", ")} ran in none`) : fail(`✗ control: without '${t.control.name}' every throw site still ran`)
		}
		if (tool.panic) {
			const held = playPanic(tool), bare = playPanic(tool, CRATE, true)
			held.length ? fail(`✗ a panic planted in a hook\n    ${held.join("\n    ")}`) : console.log("✓ a panic planted in a hook: exit 0, nothing said, the mail waits")
			bare.some((f) => /exit SIGABRT/.test(f)) ? console.log("✓ control: the same without the line of main.rs aborts") : fail(`✗ control: without the line of main.rs the planted panic does not abort (${bare.join("; ") || "nothing seen"})`)
		}
	}
	if (!only) {
		faults += controls()
		const src = sourceFaults(crate())
		for (const f of src) console.log(`✗ source: ${f}`)
		faults += src.length
		faults += lines.length
		for (const c of await oracleControls()) c.ok ? console.log(`✓ oracle: ${c.name}`) : fail(`✗ oracle: ${c.name} - not so: ${c.got}`)
		for (const c of sourceControls()) { if (!c.ok) faults++; console.log(`${c.ok ? "✓" : "✗"} control: ${c.name} planted in the source is ${c.green ? "not " : ""}red`) }
		if (existsSync(standin)) for (const tool of tools) for (const r of playStandin(standin, tool)) { if (r.faults.length) faults++; console.log(`${r.faults.length ? "✗" : "✓"} stand-in host: ${r.name} (${r.observed} observations)${r.faults.length ? `\n    ${r.faults.join("\n    ")}` : ""}`) }
	}
	process.exit(faults ? 1 : played ? 0 : 2)
}
