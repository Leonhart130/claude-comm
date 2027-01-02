/**
 * Claude Toolbox PORT JUDGE, Node's side of a probe step: calls one export of bin/<script> with the values read on stdin, one
 * JSON list a line, and says the JSON of what each call gave, `{"throws": ..}` for an error. The program's side is
 * `toolbox <tool> probe <function>` (toolbox/src/probe.rs), its test build alone.
 *
 *   node test/port/probe.mjs <the whole path of the script, or -> <function>
 *
 * The judge gives the path in its commit's folder (oracle.mjs): a bare name is refused, never looked for in the tree.
 */
import { syncBuiltinESMExports } from "node:module"
import fs, { readFileSync, realpathSync } from "node:fs"
import { createHash } from "node:crypto"
import { basename, isAbsolute } from "node:path"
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
/** The scanner's way of `test`: the shortcuts may change nothing, so Node's side is `test` itself. */
function found(pattern, flags, text) {
	try { new RegExp(pattern, flags) } catch (e) { return { error: e.message } }
	return { found: new RegExp(pattern, flags).test(text), held: true }
}
/** SHA-256 of the strings one after the other: V8's, for the program's own. */
const sha256 = (...parts) => parts.reduce((h, p) => h.update(p), createHash("sha256")).digest("hex")
// Keep the original string beside its milliseconds. JSON writes NaN as null.
const dateParse = (s) => [s, Date.parse(s)]
const OWN = { regex, units, found, sha256, dateParse }
// a script that cannot be imported (it reads stdin when loaded): its text from the first mark to the second, evaluated
const CUT = { "cd-guard.mjs": ["const noHeredocs", "\ntry {", "bareCd"] }
function cut(file, [from, to, names]) {
	const t = readFileSync(file, "utf8"), a = t.indexOf(from), b = t.indexOf(to, a)
	if (a < 0 || b < 0) throw new Error(`the marks of ${file} are not there`)
	return new Function(`${t.slice(a, b)}\nreturn { ${names} }`)()
}

// ── wake: what its exports say together, and its typing on a scripted window with a clock of its own ──────────────────
const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v
const threw = (call) => { try { return call() } catch (e) { return { throws: e.message } } }
const squash = (s) => String(s).replace(/\s+/g, "")
const wakeCalls = (w) => ({
	screenAsk: (screen, want) => {
		const s = w.promptAtRest(screen), hidden = w.mayHide(s)
		const own = (t, o) => typeof t === "string" ? w.busText(t, o) : null
		return canon({ s, hidden, shows: w.shows(s, want), startOf: w.startOf(s, want), pieceOf: w.pieceOf(s, want), why: w.ownerWhy(s) ?? null, bus: own(s.text, { hidden }), whole: own(s.text) })
	},
	rows: (rows) => canon({
		verdicts: rows.map((r) => threw(() => w.rowVerdict(r))),
		state: threw(() => { const t = w.turnState(rows); return { state: t.state, row: t.row === null ? null : rows.indexOf(t.row) } }),
		call: threw(() => w.lastCall(rows)),
		since: threw(() => w.sinceArming(rows)),
	}),
	busText: (t, hidden) => canon(w.busText(t, { hidden })),
	fresh: (agent, cfg, turn, opts = {}) => canon(w.freshDecision(agent, cfg || null, turn || null, opts)),
	box: (cfg) => canon(w.boxRules(cfg)),
	focus: (tree, id) => w.windowHasFocus(tree, id),
	// `readTurn` with the size a `stat` gave SAID: the transcript may hold less by the time it is read
	tail: (path, size) => {
		const real = fs.statSync
		fs.statSync = (p, ...rest) => { const s = real(p, ...rest); if (p === path) s.size = size; return s }
		syncBuiltinESMExports()
		try { return canon(threw(() => { const t = w.readTurn(0, () => ({ ok: true, transcript: path })); return { state: t.state, why: t.why } })) }
		finally { fs.statSync = real; syncBuiltinESMExports() }
	},
	hold: (sock, id, what, ms) => {
		const kb = w.holdKeyboard({ sock, id }, what)
		Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
		if (kb.ok) kb.release()
		return kb.ok ? { ok: true } : { ok: false, holder: String(kb.holder) }
	},
	typing: ({ fn, text = "", opts = {}, phases, sends = [], ours = "bus", looks = [] }) => {
		const realNow = Date.now, realWait = Atomics.wait
		let clock = 1000, phase = 0, index = 0, sent = 0, looked = 0
		const trace = []
		Date.now = () => clock
		Atomics.wait = (a, i, v, ms) => { clock += Math.max(0, ms ?? 0); return "timed-out" }
		const read = () => {
			const list = phases[Math.min(phase, phases.length - 1)], [screen, cost] = list[Math.min(index, list.length - 1)]
			index++; clock += cost; trace.push(["r", clock])
			return w.promptAtRest(screen)
		}
		const send = (t) => {
			trace.push(["s", t, clock]); phase++; index = 0; clock += 1
			const status = sent < sends.length ? sends[sent] : 0
			sent++
			return { status, stderr: "boom\n" }
		}
		const ownership = {
			bus: (t, s) => !!w.busText(t, { hidden: w.mayHide(s) }),
			clear: (t) => w.sameText(t, "/clear"),
			piece: (t, s) => w.pieceOf(s, text) && squash(t).length >= Math.min(40, squash(text).length),
		}
		try {
			const result = fn === "eraseOwn" ? w.eraseOwn(read, send, ownership[ours], opts)
				: fn === "typeAndProve" ? w.typeAndProve(read, send, text, opts)
				: fn === "startInView" ? w.startInView(read, text, opts.ms, opts.nap, opts.landMs)
				: fn === "clearFresh" ? w.clearFresh(1, () => looks[Math.min(looked++, looks.length - 1)], send, opts.confirmMs ?? 4000)
				: null
			return canon({ result, trace })
		} finally { Date.now = realNow; Atomics.wait = realWait }
	},
})

let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch {}
if (isEntry) {
	const [script, fn] = process.argv.slice(2)
	if (script !== "-" && !isAbsolute(script ?? "")) { console.error(`probe: '${script}' is no whole path - Node's side is the judge's commit (test/port/oracle.mjs)`); process.exit(2) }
	// "-": no tool of bin/ behind it, V8 itself is the reference (the functions below)
	const name = basename(script)
	const tool = script === "-" || Object.hasOwn(OWN, fn) ? OWN : Object.hasOwn(CUT, name) ? cut(script, CUT[name]) : await import(pathToFileURL(script).href)
	const m = script.endsWith("/wake.mjs") ? { ...tool, ...wakeCalls(tool) } : tool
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
