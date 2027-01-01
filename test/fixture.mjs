/**
 * The files of bin/ that a fixture of test/attack.mjs is made of, copied in one place. A copy made ON PURPOSE in another way (a
 * stand-in, an edited source, a link, another name) keeps its own line in the suite.
 * The day the program stands in bin/ beside its shims, every fixture gets it too, where a shim looks for it: beside itself.
 * A hard link where one is taken: an arm never WRITES INTO a fixture's `toolbox` (it may be the tree's own), it removes it first.
 */
import { cpSync, existsSync, linkSync, rmSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const BIN = fileURLToPath(new URL("../bin", import.meta.url)), PROGRAM = join(BIN, "toolbox")   // not there today
const program = (dest) => {
	if (!existsSync(PROGRAM)) return
	const at = join(dest, "toolbox")
	rmSync(at, { force: true })
	try { linkSync(PROGRAM, at) } catch { cpSync(PROGRAM, at) }
}
/** The named files of bin/ into `dest`. */
export function fixtureBin(dest, files) {
	for (const f of files) cpSync(join(BIN, f), join(dest, f))
	program(dest)
}
/** All of bin/ as `dest`. */
export function fixtureKit(dest) {
	cpSync(BIN, dest, { recursive: true })
	program(dest)
}
