/**
 * Claude Toolbox PORT JUDGE, Node's side of a probe step: calls one export of bin/<script> with the values read on stdin, one
 * JSON list a line, and says the JSON of what each call gave, `{"throws": ..}` for an error. The program's side is
 * `toolbox <tool> probe <function>` (toolbox/src/probe.rs), its test build alone.
 *
 *   node test/port/probe.mjs <script> <function>
 */
import { readFileSync, realpathSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch {}
if (isEntry) {
	const [script, fn] = process.argv.slice(2)
	const bin = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), "bin")
	const m = await import(pathToFileURL(join(bin, script)).href)
	for (const line of readFileSync(0, "utf8").split("\n")) {
		if (!line) continue
		let said
		try {
			// "sort" is no export: V8's own, with the two comparators the tools give it, which never or rarely say "equal"
			const what = fn === "sort" ? (list, mode) => list.map((v, i) => [v, i]).sort(mode === "desc" ? (a, b) => (a[0] < b[0] ? 1 : -1) : (a, b) => (a[0] < b[0] ? -1 : 1)).map((x) => x[1]) : m[fn]
			said = JSON.stringify(typeof what === "function" ? what(...JSON.parse(line)) : what) ?? "null"
		} catch (e) { said = JSON.stringify({ throws: e.message }) }
		console.log(said)
	}
}
