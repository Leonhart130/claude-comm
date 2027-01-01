/**
 * Claude Toolbox PORT JUDGE, Node's side of a probe step: calls one export of bin/<script> with the values read on stdin, one
 * JSON list a line, and says the JSON of what each call gave, `{"throws": ..}` for an error. The program's side is
 * `toolbox <tool> probe <function>` (toolbox/src/probe.rs), its test build alone.
 *
 *   node test/port/probe.mjs <the whole path of the script, or -> <function>
 *
 * The judge gives the path in its commit's folder (oracle.mjs): a bare name is refused, never looked for in the tree.
 */
import { readFileSync, realpathSync } from "node:fs"
import { isAbsolute } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

/** What V8 says of a pattern and a text: its places and its named groups' places, its sentence for a pattern it refuses. */
function regex(pattern, flags, text) {
	try { new RegExp(pattern, flags) } catch (e) { return { error: e.message } }
	const m = new RegExp(pattern, `${flags}d`).exec(text)
	return m && { spans: m.indices.map((s) => s ?? null), named: Object.fromEntries(Object.entries(m.indices.groups ?? {}).filter(([, s]) => s)) }
}
/** Every unit: its canonical form in a case-blind match (the specification's), then the members of a few classes. */
function units() {
	const all = Array.from({ length: 65536 }, (_, c) => c)
	const fold = all.map((c) => { const u = String.fromCharCode(c).toUpperCase(); return u.length !== 1 || (c >= 128 && u.charCodeAt(0) < 128) ? c : u.charCodeAt(0) })
	const classes = ["\\s", "\\w", "\\d", ".", "(?i:[^a-z])", "(?i:\\W)", "(?i:[\\u0080-\\uffff])", "(?i:[^\\u0000-\\u007f])"].map((p) => { const re = new RegExp(p); return all.filter((c) => re.test(String.fromCharCode(c))) })
	return [fold, ...classes]
}
const OWN = { regex, units }

let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch {}
if (isEntry) {
	const [script, fn] = process.argv.slice(2)
	if (script !== "-" && !isAbsolute(script ?? "")) { console.error(`probe: '${script}' is no whole path - Node's side is the judge's commit (test/port/oracle.mjs)`); process.exit(2) }
	// "-": no tool of bin/ behind it, V8 itself is the reference (the functions below)
	const m = script === "-" ? OWN : await import(pathToFileURL(script).href)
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
