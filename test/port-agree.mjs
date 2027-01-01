#!/usr/bin/env node
/**
 * Claude Toolbox PORT AGREE - `node bin/<tool>.mjs ...` against `toolbox <tool> ...` (toolbox/). One property: FOR THE SAME
 * COMMANDS IN THE SAME PROJECT, same stdout, stderr and exit, same files left (names, kinds, modes, bytes), once times and
 * random ids are replaced.
 *
 *   node test/port-agree.mjs                          every tool: its scenarios, its controls, then the source's gates
 *   node test/port-agree.mjs --tool <name>            that tool alone (comm, ...: one file each in test/port/)
 *   node test/port-agree.mjs --only <text>            the scenarios whose name holds <text>
 *   node test/port-agree.mjs ... --say                with each, the first line Node answered at each step
 *   node test/port-agree.mjs --coverage               each block of the tool's Node source that no scenario ran (Node alone)
 *   node test/port-agree.mjs --many <n> --seed <s>    n projects and command lists mixed from the same pieces (--tool: comm)
 *   node test/port-agree.mjs --mutants <file.json>    builds each mutant of toolbox/ and says whether its case reddens (compiles)
 *   ... --bin <path> [--standin <path>]               other binaries: their print is then not compared
 *
 * Each scenario is built, run with Node, removed, built again at the same path and run with the program. The environment is
 * built, never inherited. The sessions `who` must see are stand-ins the judge starts (argv[0] `claude`, cwd in the throwaway
 * project, a record under a throwaway HOME): the machine's own sessions have no folder there, so they stay out of both.
 * Exit 0: no fault. 1: faults. 2: nothing was compared.
 */
import { readFileSync, readdirSync, existsSync, realpathSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL, fileURLToPath } from "node:url"
import { PKG, CRATE, binaryIn, printOf, build, playScenarios, playCoverage, playControls, playStandin, playMany, playMutants, sourceFaults, sourceControls, crate, unbuilt, probes } from "./port/core.mjs"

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
	const all = await toolsOf()
	const named = opt("--tool"), tools = named === undefined ? all : all.filter((t) => t.word === named)
	if (!tools.length) { console.log(`no tool '${named}' (known: ${all.map((t) => t.word).join(", ")})`); process.exit(2) }
	if (argv.includes("--mutants")) {
		let survived = 0
		for (const m of playMutants(JSON.parse(readFileSync(opt("--mutants"), "utf8")), all)) {
			if (!m.red?.length) survived++
			console.log(`${m.red?.length ? "✓ red" : "✗ NOT RED"} ${m.name} | ${m.no ?? m.red?.[0] ?? `no scenario of '${m.case}' reddens`}`)
		}
		process.exit(survived ? 1 : 0)
	}
	if (argv.includes("--coverage")) {
		let bad = 0
		for (const tool of tools) {
			const r = playCoverage(tool)
			for (const b of r.missed) console.log(`  never run  ${b.at}  ${b.text}`)
			console.log(`'${tool.word}': ${r.missed.length} block(s) of ${tool.covered ?? (tool.sources ?? [tool.script]).join(", ")} that no scenario ran`)
			if (r.control.name === undefined) continue
			if (!r.control.appeared.length) bad++
			console.log(r.control.appeared.length ? `✓ control: without '${r.control.name}', ${r.control.appeared.length} more (${r.control.appeared[0].at})` : `✗ control: without '${r.control.name}' no block appears`)
		}
		process.exit(bad ? 1 : 0)
	}
	const bin = opt("--bin") ?? binaryIn()
	const why = opt("--bin") ? (existsSync(bin) ? null : `no binary at ${bin}`) : unbuilt(bin)
	if (why) { console.log(why); process.exit(2) }
	// the build with the stand-in host and the probe verb: probe steps and the stand-in scenarios play it
	const standin = opt("--standin") ?? binaryIn(CRATE, "target/standin")
	const stale = opt("--standin") ? null : unbuilt(standin, `${printOf()}+standin`)
	if (stale && tools.some((t) => t.standin || probes(t.scenarios) || t.mixed)) {
		const r = build(CRATE, "pipe", { target: "target/standin", features: ["standin-host"] })
		if (r.status !== 0) { console.log(`✗ the test build does not build:\n${r.stderr}`); process.exit(1) }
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
	for (const tool of tools) {
		const list = only ? tool.scenarios.filter((s) => s.name.includes(only)) : tool.scenarios
		if (!list.length) continue
		let said = ""
		const rows = playScenarios(bin, tool, list, (sc, node) => {
			const words = (p) => Buffer.from(p.body, "latin1").toString("utf8")
			said += node.out.filter((p) => p.kind !== "exit").map(words).join("\n")
			if (!argv.includes("--say")) return
			console.log(`· ${sc.name}`)
			for (let i = 0; i < node.out.length; i += 3) console.log(`    ${node.out[i].name.replace(/ exit$/, "")} → ${node.out[i].body}: ${(words(node.out[i + 1]) || words(node.out[i + 2])).split("\n")[0].slice(0, 170)}`)
		}, standin)
		played += rows.length
		let differ = 0
		for (const r of rows.filter((r) => r.faults.length)) { differ++; console.log(`✗ ${r.name}\n    ${r.faults.slice(0, 5).join("\n    ")}${r.faults.length > 5 ? `\n    … ${r.faults.length - 5} more` : ""}`) }
		faults += differ
		console.log(`${rows.length - differ}/${rows.length} scenarios agree, ${rows.reduce((n, r) => n + r.commands, 0)} commands on each side`)
		if (!only) {
			for (const c of playControls(bin, tool)) { if (!c.ok) faults++; console.log(`${c.ok ? "✓" : "✗"} control: a program that ${c.name} is red${c.ok ? "" : ` - it was not (${c.faults.slice(0, 2).join("; ")})`}`) }
			if (tool.throws) {
				const t = tool.throws(said)
				console.log(`throw sites of comm.mjs and who.mjs reached: ${t.reached}/${t.total}${t.missed.length ? ` - not: ${t.missed.join(", ")}` : ""}`)
				if (t.missed.length) faults++
			}
		}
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
