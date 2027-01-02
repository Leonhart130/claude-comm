#!/usr/bin/env node
/**
 * Claude Toolbox PORT AGREE - `node bin/<tool>.mjs ...` against `toolbox <tool> ...` (toolbox/). One property: FOR THE SAME
 * COMMANDS IN THE SAME PROJECT, same stdout, stderr and exit, same files left (names, kinds, modes, bytes), once times and
 * random ids are replaced.
 *
 *   node test/port-agree.mjs                          every tool: its scenarios, its controls, then the source's gates
 *   node test/port-agree.mjs --tool <name>            that tool alone (comm, regex, ...: one file each in test/port/)
 *   node test/port-agree.mjs --only <text>            the scenarios whose name holds <text>
 *   node test/port-agree.mjs ... --say                with each, the first line Node answered at each step
 *   node test/port-agree.mjs --tool level0            checks the reviewed pins. To refresh one, add --pin --only <exact title>
 *   node test/port-agree.mjs --coverage               each block of the tool's Node source that no scenario ran (Node alone)
 *   node test/port-agree.mjs --many <n> --seed <s>    n projects and command lists mixed from the same pieces (--tool: comm)
 *   node test/port-agree.mjs --mutants <file.json>    builds each mutant of toolbox/ and says whether its case reddens (compiles)
 *   ... --bin <path> [--standin <path>]               other binaries: their print is then not compared
 *
 * The verbs that only read (who, sent, log, inbox, whoami) also run one after the other on ONE project, nothing replaced.
 * Then each tool's own checks with their controls, the refusals of its Node source counted by the blocks that ran, and a
 * build with a panic planted in a hook (compiled without optimisation: some seconds), with and without the line of main.rs.
 *
 * Each scenario is built, run with Node, removed, built again at the same path and run with the program. The environment is
 * built, never inherited. The sessions `who` must see are stand-ins the judge starts (argv[0] `claude`, cwd in the throwaway
 * project, a record under a throwaway HOME): the machine's own sessions have no folder there, so they stay out of both.
 * Exit 0: no fault. 1: faults. 2: nothing was compared.
 */
import { readFileSync, readdirSync, existsSync, realpathSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL, fileURLToPath } from "node:url"
import { PKG, CRATE, binaryIn, printOf, build, playScenarios, playCoverage, playControls, playChecks, playPanic, coverOf, refusals, notRandom, playStandin, playMany, playMutants, sourceFaults, sourceControls, crate, unbuilt, probes } from "./port/core.mjs"

/** Every file of test/port/ that exports `tool`, in the order of their names; `owns`: those that export `own`, a kind of
 *  their own (no Node side: expected outputs). */
async function toolsOf(owns) {
	const out = []
	for (const f of readdirSync(join(PKG, "test", "port")).sort()) {
		if (!f.endsWith(".mjs")) continue
		const m = await import(pathToFileURL(join(PKG, "test", "port", f)).href)
		if (m.tool) out.push(m.tool)
		if (m.own) owns.push(m.own)
	}
	return out
}

let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch {}
if (isEntry) {
	const argv = process.argv.slice(2), opt = (name) => { const i = argv.indexOf(name); return i < 0 ? undefined : argv[i + 1] }
	const owns = [], all = await toolsOf(owns)
	const named = opt("--tool"), tools = named === undefined ? all : all.filter((t) => t.word === named)
	const kinds = named === undefined ? owns : owns.filter((o) => o.word === named)
	if (!tools.length && !kinds.length) { console.log(`no tool '${named}' (known: ${[...all, ...owns].map((t) => t.word).join(", ")})`); process.exit(2) }
	if (argv.includes("--coverage")) {
		let bad = 0
		for (const tool of tools) {
			const r = playCoverage(tool)
			for (const b of r.missed) console.log(`  never run  ${b.at}  ${b.text}`)
			if (r.throws.total) console.log(`'${tool.word}': ${r.throws.reached}/${r.throws.total} throw sites ran${r.throws.missed.length ? ` - not: ${r.throws.missed.join(", ")}` : ""}`)
			console.log(`'${tool.word}': ${r.missed.length} block(s) of ${tool.covered ?? (tool.sources ?? [tool.script]).join(", ")} that no scenario ran`)
			if (r.control.name === undefined) continue
			if (!r.control.appeared.length) bad++
			console.log(r.control.appeared.length ? `✓ control: without '${r.control.name}', ${r.control.appeared.length} more (${r.control.appeared[0].at})` : `✗ control: without '${r.control.name}' no block appears`)
		}
		process.exit(bad ? 1 : 0)
	}
	const mutants = argv.includes("--mutants") ? JSON.parse(readFileSync(opt("--mutants"), "utf8")) : null
	const witness = mutants && owns.some((o) => mutants.some((m) => m.case.startsWith(o.word + ": ")))
	const bin = opt("--bin") ?? binaryIn()
	const why = mutants && !witness ? null : opt("--bin") ? (existsSync(bin) ? null : `no binary at ${bin}`) : unbuilt(bin)
	if (why) { console.log(why); process.exit(2) }
	// the build with the stand-in host and the probe verb: probe steps and the stand-in scenarios play it
	const standin = opt("--standin") ?? binaryIn(CRATE, "target/standin")
	const stale = opt("--standin") || (mutants && !witness) ? null : unbuilt(standin, `${printOf()}+standin`)
	const needProbe = owns.some((o) => o.needsProbe?.(mutants ? "" : opt("--only") ?? "") &&
		(mutants ? mutants.some((m) => m.case.startsWith(o.word + ": ")) : kinds.includes(o)))
	if (stale && (needProbe || (!mutants && tools.some((t) => t.standin || probes(t.scenarios) || t.mixed)))) {
		const r = build(CRATE, "pipe", { target: "target/standin", features: ["standin-host"] })
		if (r.status !== 0) { console.log(`✗ the test build does not build:\n${r.stderr}`); process.exit(1) }
	}
	if (mutants) {
		let survived = 0
		for (const m of playMutants(mutants, all, owns, bin, standin)) {
			if (!m.red?.length) survived++
			console.log(`${m.red?.length ? "✓ red" : "✗ NOT RED"} ${m.name} | ${m.no ?? m.red?.[0] ?? `no scenario of '${m.case}' reddens`}`)
		}
		process.exit(survived ? 1 : 0)
	}
	if (argv.includes("--many")) {
		const tool = all.find((t) => t.word === (named ?? "comm"))
		if (!tool.mixed) { console.log(`'${tool.word}' has no random mix`); process.exit(2) }
		const r = playMany(bin, tool, Number(opt("--many")), Number(opt("--seed") ?? 1))
		for (const f of r.faults.slice(0, 20)) console.log(`✗ project ${f.project}\n    ${f.faults.join("\n    ")}`)
		console.log(`seed ${r.seed}: ${r.n} projects, ${r.commands} commands, ${r.outcomes} distinct outcomes, ${r.faults.length} project(s) that differ`)
		process.exit(r.faults.length ? 1 : r.commands ? 0 : 2)
	}
	const only = opt("--only")
	let faults = 0, played = 0
	const fail = (line) => { faults++; console.log(line) }
	for (const tool of tools) {
		const list = only ? tool.scenarios.filter((s) => s.name.includes(only)) : tool.scenarios
		if (!list.length) continue
		const cover = only ? undefined : coverOf(tool)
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
		console.log(`${rows.length - differ}/${rows.length} scenarios agree, ${rows.reduce((n, r) => n + r.commands, 0)} commands on each side`)
		if (only) continue
		for (const c of playControls(bin, tool)) { const line = `control: a program that ${c.name} is red`; c.ok ? console.log(`✓ ${line}`) : fail(`✗ ${line} - it was not (${c.faults.slice(0, 2).join("; ")})`) }
		for (const c of playChecks(bin, tool)) {
			c.faults.length ? fail(`✗ ${c.name}\n    ${c.faults.slice(0, 5).join("\n    ")}${c.faults.length > 5 ? `\n    … ${c.faults.length - 5} more` : ""}`) : console.log(`✓ ${c.name}`)
			c.armed ? console.log(`✓ control: the same check finds a program that is wrong`) : fail(`✗ control of '${c.name}': it finds nothing in a wrong program`)
		}
		const odd = rows.ids.length ? notRandom(rows.ids) : null
		odd ? fail(`✗ ids: ${odd}`) : console.log(`✓ ids: ${rows.ids.length} ids of both sides end as random ones do`)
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
	for (const kind of kinds) {
		const rows = kind.play(bin, only ?? "", argv.includes("--pin"), standin)
		if (!rows.length) continue
		played += rows.length
		if (argv.includes("--say")) for (const r of rows) console.log(`· ${r.name}\n${["main", "control"].map((s) => r.got[s].map((l) => `    ${s}  ${l.replace(/\n/g, "⏎").slice(0, 600)}`).join("\n")).join("\n")}`)
		for (const r of rows.filter((r) => r.faults.length)) { faults++; console.log(`✗ ${r.name}\n    ${r.faults.slice(0, 6).join("\n    ")}`) }
		console.log(`${rows.filter((r) => !r.faults.length).length}/${rows.length} ${kind.word} cases hold, each with its control${argv.includes("--pin") && !rows.some((r) => r.faults.length) ? " (expected outputs WRITTEN)" : ""}`)
	}
	if (!only) {
		const src = sourceFaults(crate())
		for (const f of src) console.log(`✗ source: ${f}`)
		faults += src.length
		for (const c of sourceControls()) { if (!c.ok) faults++; console.log(`${c.ok ? "✓" : "✗"} control: ${c.name} planted in the source is red`) }
		if (existsSync(standin)) for (const tool of tools) for (const r of playStandin(standin, tool)) { if (r.faults.length) faults++; console.log(`${r.faults.length ? "✗" : "✓"} stand-in host: ${r.name}${r.faults.length ? `\n    ${r.faults.join("\n    ")}` : ""}`) }
	}
	process.exit(faults ? 1 : played ? 0 : 2)
}
