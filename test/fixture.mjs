/**
 * The files of bin/ that a fixture of test/attack.mjs is made of, copied in one place. A copy made ON PURPOSE in another way (a
 * stand-in, an edited source, a link, another name) keeps its own line in the suite.
 * The day the program stands in bin/ beside its shims, every fixture gets it too, where a shim looks for it: beside itself.
 * NEVER A LINK TO THE TREE'S PROGRAM: the run makes one copy of it in a throwaway folder of its own, removed at exit, and every
 * fixture links to that copy (takes a copy of it where the link is refused). So that file is SHARED by the fixtures: an arm that
 * writes into a fixture's `toolbox` removes it first, or it writes into what the others run. A213 of the suite holds all this.
 */
import { cpSync, existsSync, linkSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs"
import { createHash } from "node:crypto"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const BIN = fileURLToPath(new URL("../bin", import.meta.url)), PROGRAM = join(BIN, "toolbox")   // not there today

/** The tree's program: its content, size and mode, or null where there is none. */
export const programSaid = () => {
	if (!existsSync(PROGRAM)) return null
	const s = statSync(PROGRAM)
	return { sha: createHash("sha256").update(readFileSync(PROGRAM)).digest("hex"), size: s.size, mode: s.mode & 0o7777 }
}
/** The same, as it was when the suite loaded. */
export const PROGRAM_AT_LOAD = programSaid()

let copy = null   // the run's one copy of the program
const runsCopy = () => {
	if (copy) return copy
	const home = mkdtempSync(join(tmpdir(), "comm-attack-program-"))
	process.on("exit", () => { try { rmSync(home, { recursive: true, force: true }) } catch {} })
	cpSync(PROGRAM, join(home, "toolbox"))
	return (copy = join(home, "toolbox"))
}
// A SHIM AND NO PROGRAM (a shim becomes the `toolbox` beside it): a fixture of such a tree would say nothing and exit 0, and an arm
// that wants silence would be green over nothing. The port's trial copies name their program by a whole path: not these.
let shim = null
const refuseShim = () => {
	shim ??= readdirSync(BIN).filter((f) => f.endsWith(".mjs")).find((f) => {
		const text = readFileSync(join(BIN, f), "utf8")
		return text.includes("process.execve(") && !text.includes("// the port's shim (test/port-shim.mjs) of ")
	}) ?? ""
	if (shim) throw new Error(`bin/${shim} is a shim and bin/toolbox is not there: build the program (node toolbox/build.mjs) and put it at bin/toolbox`)
}
const program = (dest) => {
	if (!existsSync(PROGRAM)) return refuseShim()
	const at = join(dest, "toolbox"), from = runsCopy()
	rmSync(at, { force: true })
	try { linkSync(from, at) } catch { cpSync(from, at) }
}
/** The named files of bin/ into `dest`. */
export function fixtureBin(dest, files) {
	for (const f of files) cpSync(join(BIN, f), join(dest, f))
	program(dest)
}
/** All of bin/ as `dest`. The program is not copied with the rest: `program` alone puts it. */
export function fixtureKit(dest) {
	cpSync(BIN, dest, { recursive: true, filter: (s) => s !== PROGRAM })
	program(dest)
}
