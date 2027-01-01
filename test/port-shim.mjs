#!/usr/bin/env node
/**
 * Claude Toolbox PORT SHIM - makes a COPY of this repo answer the bus's command line with `toolbox comm`, so the whole suite can
 * be played against the program: node test/port-shim.mjs <copy> [--bin <toolbox>]
 *
 * Node's own bin/comm.mjs and bin/who.mjs move to <copy>/port-oracle/ (outside bin/, which an arm reads whole). What takes their
 * place STANDS ALONE, because many arms copy those two files and nothing else into a throwaway project: the exports come from
 * the oracle by an absolute path, and the command line of comm.mjs starts the program, with stdin, stdout, stderr and the exit
 * code passed through. TOOLBOX_BIN is the shim's own folder: the bus names the wake.mjs beside it.
 * What reads the SOURCE of the bus on the copy (its size, its imports, a mutant of one of its lines) reads the shim: those arms
 * say nothing there, or redden by construction.
 */
import { readFileSync, writeFileSync, realpathSync, existsSync, mkdirSync, copyFileSync } from "node:fs"
import { join, dirname, resolve, sep } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { binaryIn } from "../toolbox/build.mjs"

const PKG = realpathSync(dirname(dirname(fileURLToPath(import.meta.url))))
const argv = process.argv.slice(2), i = argv.indexOf("--bin")
const bin = resolve(i < 0 ? binaryIn() : argv.splice(i, 2)[1] ?? "")
const no = (why) => { console.error(`✗ ${why}`); process.exit(2) }

if (argv.length !== 1) no("usage: node test/port-shim.mjs <copy of this repo> [--bin <toolbox>]")
if (!existsSync(bin)) no(`no binary at ${bin} - build it: node toolbox/build.mjs`)
if (!existsSync(join(argv[0], "bin", "comm.mjs"))) no(`no bin/comm.mjs under ${argv[0]}`)
const copy = realpathSync(argv[0])
if (copy === PKG || `${PKG}${sep}`.startsWith(`${copy}${sep}`)) no(`${copy} is this repo or holds it: name a copy`)
const oracle = join(copy, "port-oracle")
if (existsSync(oracle)) no(`${oracle} is there: a shim already`)

const files = ["comm.mjs", "who.mjs"].map((f) => ({ f, at: join(copy, "bin", f), own: join(oracle, f) }))
for (const { at } of files) if (!realpathSync(at).startsWith(`${copy}${sep}`)) no(`${at} leads outside the copy`)
mkdirSync(oracle)
for (const { at, own } of files) copyFileSync(at, own)

const head = (own) => `#!/usr/bin/env node
// the port's shim (test/port-shim.mjs): the exports are Node's own, kept outside bin/
export * from ${JSON.stringify(pathToFileURL(own).href)}
`
const command = `
import { spawnSync } from "node:child_process"
import { realpathSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

// the entry test of bin/comm.mjs: by a link too, and never on an import
let entry = false
if (process.argv[1]) try { entry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { entry = resolve(process.argv[1]) === fileURLToPath(import.meta.url) }
if (entry) {
	const run = spawnSync(${JSON.stringify(bin)}, ["comm", ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, TOOLBOX_BIN: dirname(fileURLToPath(import.meta.url)) } })
	// a broken bus never breaks a session: a hook that could not run the program says so and exits 0
	if (run.error) console.error(\`✗ the program did not start: \${run.error.code}\`)
	if (run.signal) process.kill(process.pid, run.signal)
	process.exitCode = run.status ?? (process.argv[2] === "hook" ? 0 : 1)
}
`
for (const { f, at, own } of files) writeFileSync(at, head(own) + (f === "comm.mjs" ? command : ""))
console.log(`${copy}: bin/comm.mjs's command line is ${bin} comm`)
