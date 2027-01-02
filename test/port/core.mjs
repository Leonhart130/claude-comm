/**
 * Claude Toolbox PORT JUDGE, the part every tool shares: a throwaway project, stand-in sessions, one scenario played with Node
 * then with the program, times and ids replaced, what differs said by name; the controls, the source's gates, the mutants.
 * A tool's scenarios live in test/port/<tool>.mjs, which exports `tool`; test/port-agree.mjs is the command line.
 */
import { openSync, readSync, fstatSync, closeSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, cpSync, lstatSync, copyFileSync, readlinkSync, symlinkSync, chmodSync, utimesSync, realpathSync, renameSync } from "node:fs"
import { join, dirname } from "node:path"
import { spawnSync, spawn, execFileSync } from "node:child_process"
import { tmpdir } from "node:os"
import { fileURLToPath, pathToFileURL } from "node:url"
import { HERE as CRATE, binaryIn, printOf, sourcesOf, build } from "../../toolbox/build.mjs"
// Node's side is a commit's, never the tree's
import { held, isShim } from "./oracle.mjs"

export { CRATE, binaryIn, printOf, build }
export const PKG = dirname(dirname(dirname(fileURLToPath(import.meta.url))))

/** A file Node loaded that is the tree's, or a shim wherever it stands (a copy of a switched tree): the name to say, or
 *  undefined. This is the proof that Node's side was Node: not how a judge spells its path, what ran. */
const TREE = realpathSync(PKG)
const OWNS = ["bin/", "hook/", "install.mjs"].flatMap((p) => [join(TREE, p), ...(existsSync(join(TREE, p)) ? [`${realpathSync(join(TREE, p))}${p.endsWith("/") ? "/" : ""}`] : [])])
function ofTree(url) {
	if (!url.startsWith("file:")) return
	const path = fileURLToPath(url), own = OWNS.find((o) => o.endsWith("/") ? path.startsWith(o) : path === o)
	if (own) return path.startsWith(`${TREE}/`) ? path.slice(TREE.length + 1) : path
	if (isShim(path)) return path
}
const loadedWords = (f) => `the Node side loaded ${f}: the program would be compared with itself (the proof of what Node ran, test/port/core.mjs)`
/** A trace of a helper is not a trace of the command under test (install starts comm.mjs itself). */
const UNSEEN = "no new coverage of the expected Node entry (the proof of what Node ran, test/port/core.mjs)"
const OTHER_TRACE = "only other coverage was written"
const probeFile = join(PKG, "test", "port", "probe.mjs")

/** V8 writes compact JSON. Look for the full URL field,
 *  reading backwards in overlapping blocks. The collector still parses every report once for coverage and ofTree. */
function hasEntry(file, field) {
	const fd = openSync(file, "r")
	try {
		const buf = Buffer.allocUnsafe(16 * 1024 + field.length - 1)
		let end = fstatSync(fd).size
		while (end >= field.length) {
			const start = Math.max(0, end - buf.length)
			let n = 0
			while (n < end - start) {
				const got = readSync(fd, buf, n, end - start - n, start + n)
				if (!got) return false
				n += got
			}
			if (buf.subarray(0, n).includes(field)) return true
			if (!start) break
			end = start + field.length - 1
		}
		return false
	} finally { closeSync(fd) }
}

/** Freeze the expected path before running the step, independently of the command injected by a control. */
function traceOf(dir, entry) {
	const before = new Set(readdirSync(dir))
	let file
	if (entry) try { file = realpathSync(entry) } catch { /* a missing entry cannot be proven */ }
	const field = file && Buffer.from(`"url":${JSON.stringify(pathToFileURL(file).href)}`)
	return () => {
		const fresh = readdirSync(dir).filter((f) => !before.has(f))
		if (field && fresh.some((f) => hasEntry(join(dir, f), field))) return
		return `${UNSEEN}: ${entry ?? "no entry specified"} (${fresh.length ? OTHER_TRACE : "no coverage was written"})`
	}
}

// ── what differs on purpose ──────────────────────────────────────────────────────────────────────────────────────────
// Applied to BOTH sides' bytes. Each entry is one thing and its reason; nothing else is smoothed. None today: where the
// program says a sentence of its own, the judge writes the whole expected text over Node's (below), and compares whole.
// A difference of VERDICT is smoothed by nothing: its scenario says NAMED in its name and holds both answers (`apart`).
//   - V8 13.6 reads the class of a later alternative under a modifier with the outer flags: regex.mjs, leak-check.mjs
//   - a search past the bound of steps (toolbox/src/regex.rs) says the rule and the place, exit 2: leak-check.mjs
export const NAMED = []
// A NAMED DIFFERENCE of a scenario (`named: { like, from, to }`): the program, run on the scenario, is held to what Node
// does for the scenario `like`. With `from` and `to`, Node cannot take the name `to`: `like` runs the same commands on the
// ordinary name `from`, that name written as the other, and Node is also run on the scenario itself for its `shows` and
// its `holds`. Without them Node would wait for ever on the scenario: it is not run on it.
function renamed(run, from, to) {
	// a column padded to the name keeps its width
	const write = (t) => t.replace(new RegExp(`${from}( *)`, "g"), (m, gap) => gap.length >= 6 ? to.padEnd(from.length + gap.length) : to + gap)
	const all = (list) => list.map((p) => ({ ...p, name: write(p.name), body: write(p.body) }))
	return { ...run, out: all(run.out), files: all(run.files) }
}
/** A failure nobody catches (init, `comm <a name every object answers to> -x`, a folder that is gone): Node prints its
 *  stack, the program one line: the error's own, without its `Error: `. */
export const STACK = /\n {4}at /
export const thrown = (stderr) => `${stderr.slice(0, stderr.search(STACK)).split("\n\n").pop().replace(/^(?:<ref \*\d+> )?Error: /, "")}\n`
/** `sanitizeNote` of bin/comm.mjs: what it does to the words of a config it cannot use. */
const sanitized = (s) => { const flat = s.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim(); return flat.length > 240 ? `${flat.slice(0, 240)} […truncated]` : flat }
const bytesOf = (s) => Buffer.from(s, "utf8").toString("latin1")
const refusal = (t) => { try { JSON.parse(t); return null } catch (e) { return e.message } }
/** A line ends at \n, \r or the pair; a column counts UTF-16 units (measured on V8, Node 24). */
export const lineColumn = (t, at) => { const lines = t.slice(0, at).split(/\r\n|\r|\n/); return { line: lines.length, column: lines.at(-1).length + 1 } }
/** Where V8 stops in a text `JSON.parse` refuses. V8's own line and column where it says them. Where it does not: the end
 *  for "Unexpected end of JSON input", else the unit it names, found as the first cut of the text that no more text saves. */
export function jsonFault(t) {
	const said = refusal(t)
	if (said === null) return null
	const at = said.match(/at position (\d+) \(line (\d+) column (\d+)\)/)
	if (at) return { said, position: Number(at[1]), line: Number(at[2]), column: Number(at[3]) }
	let position = t.length
	if (said !== "Unexpected end of JSON input") for (let n = 1; n <= t.length; n++) {
		const cut = refusal(t.slice(0, n))
		if (cut === null || cut === "Unexpected end of JSON input" || Number(cut.match(/at position (\d+)/)?.[1]) >= n) continue
		position = n - 1
		break
	}
	return { said, position, ...lineColumn(t, position) }
}
/** The program's whole sentence for a config that does not parse: ours, and no byte of the file. */
export const notJson = (f) => `it is not valid JSON at line ${f.line} column ${f.column}`
/** Node's output with each such sentence written as the program must write it, in plain text and inside a hook's JSON. */
export function ownWords(out) {
	let t = out
	for (const path of new Set([...out.matchAll(/(\/[^\n"]*?) cannot be used: /g)].map((m) => m[1]))) {
		let fault
		try { fault = jsonFault(readFileSync(Buffer.from(path, "latin1").toString("utf8"), "utf8")) } catch { continue }
		if (!fault) continue
		const why = sanitized(fault.said), ours = notJson(fault), inJson = (s) => JSON.stringify(s).slice(1, -1)
		for (const [a, b] of [[why, ours], [inJson(why), inJson(ours)]]) t = t.split(`cannot be used: ${bytesOf(a)}`).join(`cannot be used: ${bytesOf(b)}`)
	}
	return t
}

// ── a project ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const AGENTS = { leader: ".", app: "app", web: "web" }
export const CONFIG = { leader: "leader", agents: AGENTS }
export const PAST = 1_780_000_000                       // a fixed time for files, in seconds: 2026-05-28
export const text = (v) => typeof v === "string" || Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 2)
export const put = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text(v)) }
export const msg = (more = {}) => ({ id: "2026-05-28T10-00-00-000Z-abc123", from: "leader", to: "app", kind: "nudge", ref: "R.md", refPath: "R.md", note: "read it", ts: "2026-05-28T10:00:00.000Z", to_state: "idle", ...more })
export const mail = (agent, name, m) => [`.comm/inbox/${agent}/${name}`, m]
export const logLine = (more = {}) => JSON.stringify(msg({ delivered: "2026-05-28T10:05:00.000Z", via: "hook", to_agent: "app", id_src: "stub", ...more }))
export const link = (to) => ({ link: to })
export const DIR = { dir: true }
export const FIFO = { fifo: true }
export const mode = (m, content = "x\n") => ({ mode: m, content })
export const aged = (minutes, content = "one\ntwo\n") => ({ age: minutes, content })

/** The state written at D: `files` as {path: text | object | link | DIR | FIFO | mode | aged}. */
export function makeProject(D, sc) {
	mkdirSync(D, { recursive: true })
	for (const a of ["app", "web"]) mkdirSync(join(D, a))
	mkdirSync(join(D, ".comm"))
	if (sc.config !== null) writeFileSync(join(D, ".comm", "config.json"), text(sc.config ?? CONFIG))
	put(D, "R.md", "root\n")
	put(D, "app/R.md", "one\ntwo\nthree\n")
	put(D, "app/only.md", "app's\n")
	// web sends and is sent to: without this file both sides refused the ref, and agreed on a refusal that is not the subject
	put(D, "web/R.md", "web's\n")
	const made = []
	for (const [rel, v] of [...Object.entries(sc.files ?? {})]) {
		const p = join(D, rel)
		// an entry is made on a bare place: one that takes away what an earlier one made leaves a state the title does not name
		const gone = made.find((m) => m === p || m.startsWith(`${p}/`))
		if (gone) throw new Error(`scenario '${sc.name}': the entry '${rel}' of its files removes '${gone.slice(D.length + 1)}', which an earlier entry made`)
		made.push(p)
		mkdirSync(dirname(p), { recursive: true })
		rmSync(p, { recursive: true, force: true })
		// a text has a `.link` method of its own: only an object says what to make
		const o = typeof v === "object" && v !== null && !Buffer.isBuffer(v) ? v : {}
		if (o.link !== undefined) symlinkSync(o.link, p)
		else if (o.dir === true) mkdirSync(p)
		else if (o.fifo === true) execFileSync("mkfifo", [p])
		else if (o.mode !== undefined && o.content !== undefined) { writeFileSync(p, o.content); chmodSync(p, o.mode) }
		else if (o.age !== undefined) { writeFileSync(p, o.content); const at = (Date.now() - o.age * 60_000) / 1000; utimesSync(p, at, at) }
		else writeFileSync(p, text(v))
	}
	// one time for the files a scenario reads a time from: the same bytes come of it on both sides
	if (sc.config !== null && !sc.liveTimes) for (const f of [".comm/config.json", "R.md"]) { try { utimesSync(join(D, f), PAST + 0.1234567, PAST + 0.1234567) } catch {} }
}

// ── stand-in sessions ────────────────────────────────────────────────────────────────────────────────────────────────
export const tickOf = (pid) => { const s = readFileSync(`/proc/${pid}/stat`, "utf8"); return s.slice(s.lastIndexOf(") ") + 2).split(" ")[19] }
export const record = (more) => (H, pid, tick) => put(H, `.claude/sessions/${pid}.json`, { pid, sessionId: "s", procStart: tick, status: "idle", statusUpdatedAt: Date.now() - 300_000, ...more })
export const busy = record({ status: "busy" }), idle = record({}), waiting = record({ status: "waiting", waitingFor: "permission prompt" })
/** `loose`: a stand-in with no session above it at all - the judge itself may run under a real one. Its shell ends first,
 *  so the system adopts it; it ends by itself after a minute if the judge is cut. */
function looseSession(D, cwd, env, nested) {
	const shell = join(dirname(D), "claude")
	if (!existsSync(shell)) symlinkSync("/bin/sh", shell)
	const one = '"$0" -c "sleep 60; :" claude </dev/null >/dev/null 2>&1 &'
	// `nested`: a stand-in that starts another and waits for it; the second is the session asked about
	const script = nested ? `"$0" -c '${one} echo $! $$; exec >/dev/null 2>&1; wait' "$0" </dev/null 2>/dev/null &` : `${one} echo $!`
	const [pid, ...above] = String(spawnSync("/bin/sh", ["-c", script, shell], { cwd, env, encoding: "utf8" }).stdout).trim().split(" ").map(Number)
	if (!pid) throw new Error("a stand-in session did not start")
	for (let i = 0; i < 2000 && !readFileSync(`/proc/${pid}/cmdline`, "utf8").startsWith(shell); i++) spawnSync("/bin/sleep", ["0.005"])
	return { pid, stdin: { destroy() {} }, kill: () => { for (const p of [pid, ...above]) try { process.kill(p, "SIGKILL") } catch {} } }
}
/** A copy of the shell under a name and a mode of its own: the system names a process by its file, and shuts the /proc
 *  entries of one whose file cannot be read. */
function shellAs(D, name, mode = 0o755) {
	const p = join(dirname(D), name)
	if (!existsSync(p)) { copyFileSync("/bin/sh", p); chmodSync(p, mode) }
	return p
}
/** `{ in: folder, argv, argv0, env, record, loose, program, mode, nested }`: a dash that waits on its stdin, so nothing to kill but itself. */
export function startSessions(D, H, list = [], env) {
	return list.map((s) => {
		const e = { ...env, ...(s.env ?? {}) }
		for (const [k, v] of Object.entries(e)) if (v === null) delete e[k]; else e[k] = v.replaceAll("$H", H).replaceAll("$D", D)
		if (s.loose) {
			const child = looseSession(D, join(D, s.in ?? "."), e, s.nested)
			s.record?.(H, child.pid, tickOf(child.pid))
			return child
		}
		const program = s.program === undefined ? "/bin/sh" : shellAs(D, s.program, s.mode)
		const child = spawn(program, ["-c", "read x", ...(s.argv ?? [])], { argv0: s.argv0 ?? "claude", cwd: join(D, s.in ?? "."), env: e, stdio: ["pipe", "ignore", "ignore"] })
		if (!child.pid) throw new Error("a stand-in session did not start")
		child.on("error", () => {})
		s.record?.(H, child.pid, tickOf(child.pid))
		return child
	})
}
export const stop = (children) => { for (const c of children) { c.stdin.destroy(); c.kill("SIGKILL") } }

// ── the scenarios ────────────────────────────────────────────────────────────────────────────────────────────────────
/** A step: [args] from the root, or { args, in, env, stdin, pipe, do }. Also:
 *    probe: "<function>", lines: [[argument, ...], ...]   one call a line of the tool's export, Node's and the program's
 *    of: "<word>"              of a probe: the tool whose export it is, when not the scenario's own (bin/<word>.mjs)
 *    under: n, record: {...}   run under n stand-in sessions, each with this record (without `record`, none)
 *    then: [[args], ...]       more commands of the tool that the same session runs after this one; a text is a shell line
 *    gone: true                the command runs in a folder that was removed under it
 *    person: true              run with no session above it at all (its parent is gone before it starts); with `under`,
 *                              none above the stand-ins
 *    unproven: "killed"        the step ends Node from outside (a signal, an abort), which writes no coverage: without
 *                              these words such a step is a fault, and the judge counts those that say them
 *  In args, stdin, lines and env: $D the project, $H the home, $P0 $T0 a stand-in session's pid and start tick, $BOOT. */
export const at = (dir, ...args) => ({ args, in: dir })
export const S = (name, sc) => ({ name, ...sc })
export const random = (seed) => () => { let t = (seed = (seed + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
export const any = (rnd, list) => list[Math.floor(rnd() * list.length)]

// ── steps under a session, or under none ─────────────────────────────────────────────────────────────────────────────
// `$1` where the pids are written, `$2` the rest of a session record ("" for none); then the command.
const UNDER = `pids=$1 rest=$2; shift 2
tick=$(awk '{sub(/.*\\) /, ""); print $20}' /proc/$$/stat)
echo "$$ $tick" >> "$pids"
if [ -n "$rest" ]; then mkdir -p "$HOME/.claude/sessions"; printf '{"pid":%s,"procStart":"%s",%s' $$ "$tick" "$rest" > "$HOME/.claude/sessions/$$.json"; fi
if [ -n "$ENTRY" ]; then mkdir -p "$CLAUDE_COMM_RUNTIME/claude-comm/sessions"; printf '%s' "$ENTRY" | sed "s/@PID@/$$/g; s/@TICK@/$tick/g" > "$CLAUDE_COMM_RUNTIME/claude-comm/sessions/$$.json"; fi
"$@"
exit $?`
// `$0` where the exit status goes. The walk is the tools' own: a session still above would answer for "nobody".
const PERSON = `exec 3<&0
( sleep 0.05
  read -r p x < /proc/self/stat
  while [ "$p" -gt 1 ]; do
    a=$(tr '\\0' '\\n' < /proc/$p/cmdline | head -n 1)
    [ "\${a##*/}" = claude ] && { echo 97 > "$0"; exit; }
    p=$(awk '{sub(/.*\\) /, ""); print $2}' /proc/$p/stat)
  done
  "$@" <&3
  echo $? > "$0" ) &`
const quoted = (v) => `'${v.replaceAll("'", `'\\''`)}'`
/** [program, args] of a step: the command itself, or it under stand-in sessions, or under none. */
function wrapped(k, s, command) {
	// `then`: more commands the same session runs after the first, each exit said between them
	// `gone`: a folder is made, entered and removed, then the command takes the shell's place in it
	const typed = s.gone ? ["/bin/sh", "-c", 'mkdir "$PWD/gone" && cd "$PWD/gone" && rmdir "$PWD" && exec "$@"', "gone", ...command] : command
	const argv = s.then ? ["/bin/sh", "-c", [typed, ...s.then].map((a) => typeof a === "string" ? a : a.map(quoted).join(" ")).join('\necho "exit $?"\n')] : typed
	const outer = (all) => s.person ? ["/bin/sh", ["-c", PERSON, join(k.scratch, "status"), ...all]] : [all[0], all.slice(1)]
	if (!s.under) return outer(argv)
	const shell = join(k.scratch, "claude")
	if (!existsSync(shell)) symlinkSync("/bin/sh", shell)
	const rest = s.record ? JSON.stringify({ sessionId: "s", status: "idle", statusUpdatedAt: Date.now() - 300_000, ...s.record }).slice(1) : ""
	let all = argv
	for (let i = 0; i < Number(s.under); i++) all = [shell, "-c", UNDER, "claude", join(k.scratch, "under"), rest, ...all]
	return outer(all)
}

/** A NAMED difference, on a step: `apart: { node: [exit, /re/], port: [exit, /re/] }`. Each side is held to the answer
 *  named for it; when it gives it, both read alike from there on, and when it does not (the day Node's changes) the side's
 *  name makes the two differ. */
function checkApart(r, side, apart) {
	const who = side.node ? "node" : "port", [exit, re] = apart[who]
	if (r.status === String(exit) && re.test(Buffer.from(r.stdout + r.stderr, "latin1").toString("utf8"))) [r.status, r.stdout, r.stderr] = ["apart", "", ""]
	else r.status = `${r.status}, not the answer named for ${who}`
}

// ── a session that stays from one step to the next ───────────────────────────────────────────────────────────────────
// `kept: true` on a step `under: 1`: the steps of a folder run under ONE stand-in, so what one of them told is not heard
// again by a session that is gone. It is loose, as a `person`'s: nothing above it. `$1` its folder, `$2` the rest of its
// record. It runs each command handed to it as a file, and ends when told, or alone after a minute with none.
const KEPT = `d=$1 rest=$2
p=$$
while read -r p x < /proc/$p/stat; do
  p=$(awk '{sub(/.*\\) /, ""); print $2}' /proc/$p/stat)
  [ "$p" -gt 1 ] || break
  a=$(tr '\\0' '\\n' < /proc/$p/cmdline | head -n 1)
  [ "\${a##*/}" = claude ] && { echo "under a session" > "$d/session"; exit 1; }
done
tick=$(awk '{sub(/.*\\) /, ""); print $20}' /proc/$$/stat)
if [ -n "$rest" ]; then mkdir -p "$HOME/.claude/sessions"; printf '{"pid":%s,"procStart":"%s",%s' $$ "$tick" "$rest" > "$HOME/.claude/sessions/$$.json"; fi
echo "$$ $tick" > "$d/session.tmp"; mv "$d/session.tmp" "$d/session"
i=0
while [ ! -e "$d/stop" ] && [ $i -lt 6000 ]; do
  if [ -e "$d/cmd" ]; then mv "$d/cmd" "$d/run"; . "$d/run"; echo $? > "$d/status.tmp"; mv "$d/status.tmp" "$d/status"; i=0
  else sleep 0.01; i=$((i+1)); fi
done`
const until = (there, ms) => { for (let i = 0; i < ms / 5 && !there(); i++) pause(5); return there() }
/** The session of `folder`, started at its first step. `all`: the scenario's, by folder. */
function keptSession(k, all, folder, cwd, env, record) {
	const had = all.get(folder)
	if (had) return { ...had, made: false }
	const shell = join(k.scratch, "claude")
	if (!existsSync(shell)) symlinkSync("/bin/sh", shell)
	const dir = mkdtempSync(join(k.scratch, "kept-"))
	const rest = record ? JSON.stringify({ sessionId: "s", status: "idle", statusUpdatedAt: Date.now() - 300_000, ...record }).slice(1) : ""
	spawnSync("/bin/sh", ["-c", '"$0" -c "$1" claude "$2" "$3" </dev/null >/dev/null 2>&1 &', shell, KEPT, dir, rest], { cwd, env })
	const file = join(dir, "session")
	if (!until(() => existsSync(file), 10_000)) throw new Error("a kept stand-in session did not start")
	const [pid, tick] = readFileSync(file, "utf8").trim().split(" ")
	if (!Number(pid)) throw new Error("a kept stand-in session has a session above it")
	const session = { dir, pid: Number(pid), tick }
	all.set(folder, session)
	return { ...session, made: true }
}
/** One command run by a kept session, as `spawnSync` answers it. */
function keptRun(session, cwd, env, argv) {
	const at = (f) => join(session.dir, f)
	// the program goes by a shell after `env`: a path that holds `=` would be a variable to `env`
	const words = ["/bin/sh", "-c", 'cd "$1" || exit 99; shift; exec "$@"', "sh", cwd, "/usr/bin/env", "-i", ...Object.entries(env).map(([key, v]) => `${key}=${v}`), "/bin/sh", "-c", 'exec "$@"', "sh", ...argv]
	rmSync(at("status"), { force: true })
	writeFileSync(at("cmd.tmp"), `${words.map(quoted).join(" ")} </dev/null >${quoted(at("out"))} 2>${quoted(at("err"))}\n`)
	renameSync(at("cmd.tmp"), at("cmd"))
	const over = until(() => existsSync(at("status")), 15_000)
	const read = (f) => (existsSync(at(f)) ? readFileSync(at(f)) : Buffer.from(""))
	return { status: over ? readFileSync(at("status"), "utf8").trim() : "TIMEOUT", error: over ? undefined : { code: "ETIMEDOUT" }, stdout: read("out"), stderr: read("err") }
}
const endKept = (all) => { for (const s of all.values()) { writeFileSync(join(s.dir, "stop"), ""); try { process.kill(s.pid, "SIGKILL") } catch {} } all.clear() }

// ── one side ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function snapshot(D, skip = () => false) {
	const parts = []
	const walk = (p, rel) => {
		const name = rel.toString("latin1")
		let st
		try { st = lstatSync(p) } catch (e) {
			// A directory can list a name without allowing a lookup of that child.
			if (e.code !== "EACCES" && e.code !== "EPERM") throw e
			return void parts.push({ name, kind: "shut", body: e.code })
		}
		const perm = (st.mode & 0o7777).toString(8)
		if (st.isSymbolicLink()) parts.push({ name, kind: "link", body: readlinkSync(p, "latin1") })
		else if (st.isDirectory()) {
			if (name) parts.push({ name, kind: "folder", body: perm })
			let names
			try { names = readdirSync(p, { encoding: "buffer" }).sort(Buffer.compare) } catch { return void parts.push({ name: `${name}/?`, kind: "shut", body: "" }) }
			for (const n of names) {
				const child = name ? Buffer.concat([rel, Buffer.from("/"), n]) : n
				if (!skip(child.toString("latin1"))) walk(Buffer.concat([p, Buffer.from("/"), n]), child)
			}
		} else if (st.isFile()) {
			let body
			try { body = readFileSync(p, "latin1") } catch { body = "(shut)" }
			parts.push({ name, kind: "file", body: `${perm}\n${body}` })
		} else parts.push({ name, kind: "other", body: perm })
	}
	walk(Buffer.from(D), Buffer.from(""))
	return parts
}
// Open directories before descending, never links. Keep names as bytes even during cleanup.
export const removeAll = (T) => {
	const path = Buffer.from(T)
	const open = (p) => {
		const st = lstatSync(p, { throwIfNoEntry: false })
		if (!st?.isDirectory()) return
		chmodSync(p, 0o755)
		for (const n of readdirSync(p, { encoding: "buffer" })) open(Buffer.concat([p, Buffer.from("/"), n]))
	}
	open(path)
	rmSync(path, { recursive: true, force: true })
}

/** Compare changes, including removals, relative to the fixture each side was actually given. */
function changed(as, before, after) {
	const was = new Map(before.map((p) => [p.name, p])), out = []
	for (const p of after) {
		const q = was.get(p.name)
		was.delete(p.name)
		if (!q || q.kind !== p.kind || q.body !== p.body) out.push({ ...p, name: `${as}/${p.name}` })
	}
	for (const p of was.values()) out.push({ name: `${as}/${p.name}`, kind: "gone", body: "" })
	return out
}

/** The verbs that only read: both programs run one after the other on the SAME project, nothing replaced. */
const READS = new Set(["who", "sent", "log", "inbox", "whoami"])
export const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
// A child killed by spawnSync's deadline did not choose this exit. A real signal keeps its name.
const LATE = "no answer in 15 s, ended by the judge"
const exitOf = (r, status) => r.error?.code === "ETIMEDOUT"
	? LATE
	: status ?? String(r.status ?? r.signal ?? r.error?.code)
// A shell may already have exited with its pipes still open. Only signal its private group.
function endGroup(r, opts) {
	if (!opts.detached || r.error?.code !== "ETIMEDOUT") return
	if (!Number.isSafeInteger(r.pid) || r.pid <= 1) throw new Error(LATE + ", no safe group id")
	try { process.kill(-r.pid, "SIGKILL") } catch (e) { if (e.code !== "ESRCH") throw e }
}
const minuteNow = () => Math.floor(Date.now() / 60_000)
/** The ages a text prints ("IDLE 12 min", "3 h ago"): counted from a stamp, so they turn at that stamp's own second. */
const AGE = /IDLE \d+ min|\d+ (?:min|h) ago|just now/g
const ages = (t) => String(t.match(AGE))
/** A run is played again for an age alone: never unless its exits, and its answers without their ages, are the other's. */
const ageless = (t) => t.replace(AGE, "<AGE>")
/** Which commands only read, where a tool says nothing of its own (`reads`): the verbs of the bus. */
const readsOnly = (args) => READS.has(args[0])

// Observations have a deliberately small grammar. No substitutions, redirects, newlines,
// assignments or user-defined executables. Check each command, including after ; and &&.
const observation = (s) => {
	if (s.observe === undefined) return
	if (typeof s.observe !== "string" || !s.observe.split(/&&|;/).every((part) =>
		/^(?:cat|cmp|ls|test|grep|echo|cd)(?: +[A-Za-z0-9_./:!-]+)*$/.test(part.trim()) && !/[\r\n]/.test(part))
		|| ["args", "probe", "wrap", "bytes", "pipe", "unproven", "under", "person", "record", "kept", "runsTool", "do", "then", "gone", "of"].some((key) => key in s))
		throw new Error("an observation cannot run a tool step")
}

/** Run a scenario on one side. `side`: { cmd: [program, ...first arguments], probe, env, line?, node?, port?, twin?, reads?,
 *  sample?, entry? } (`sample()`: more environment per command, `entry(k, args)`: expected Node script).
 *  `line(args)`, when a tool's two command lines differ by more than what comes first, gives the whole of one.
 *  `twin`: the other side, which runs each read-only step after this one, on this project. A step may name `wrap`, a shell
 *  text that runs the command as "$@" and may leave its exit in "$0".
 *  `mute`: the traced command lines whose own Node entry did not appear in any new report. */
export function play(k, sc, side) {
	if (!k.scratch) {
		const scratch = mkdtempSync(join(dirname(k.T), "port-wrappers-"))
		try { return play({ ...k, scratch }, sc, side) } finally { removeAll(scratch) }
	}
	const { D, H } = k
	removeAll(D); removeAll(H)
	// Only a judge-owned kit may discard fixtures, not a caller's existing files.
	const prior = new Set(readdirSync(k.T, "latin1"))
	mkdirSync(H, { recursive: true })
	const umask = process.umask(sc.umask ?? 0o002)
	let children = []
	const kept = new Map()
	try {
		// the session registry is a throwaway one too, inside the project so that what is written there is compared
		const env = { HOME: H, TZ: "UTC", PATH: "/usr/bin:/bin", CLAUDE_COMM_RUNTIME: "$D/.run", ...(sc.env ?? {}) }
		for (const [key, v] of Object.entries(env)) if (v === null) delete env[key]; else env[key] = v.replaceAll("$D", D).replaceAll("$H", H)
		makeProject(D, sc)
		sc.home?.(H, D)
		const t0 = Date.now()
		children = startSessions(D, H, sc.sessions, env)
		// `ordered`: the pids' order as text must be the order they were started in - a folder lists `<pid>.json` as text,
		// and the count passes a power of ten now and then: started again past it
		for (let again = 0; sc.ordered && again < 3 && children.some((c, i) => i && String(children[i - 1].pid) > String(c.pid)); again++) {
			stop(children)
			children = startSessions(D, H, sc.sessions, env)
		}
		const pids = children.map((c) => c.pid), ticks = children.map((c) => tickOf(c.pid))
		const boot = readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim()
		const started = Date.now()
		const here = (v) => v.replaceAll("$D", D).replaceAll("$H", H).replaceAll("$BOOT", boot).replace(/\$([PT])(\d)/g, (all, kind, i) => (kind === "P" ? pids : ticks)[Number(i)] ?? all)
		// a value that is exactly "$P0" or "$T0" is that number
		const number = (line) => here(line.replace(/"\$([PT])(\d)"/g, (all, kind, i) => (kind === "P" ? pids : ticks)[Number(i)] ?? all))
		/** One step by one side, the `i`th. `under`: the sessions it was run under, as [pid, start tick]. */
		const mute = [], cuts = []
		const run = (by, s, i, pass = "") => {
			const line = (args) => by.line ? by.line(args) : [...by.cmd, ...args]
			// An observation (cat, cmp, ...) receives no tool command. A wrapper always owes a trace.
			const observing = s.observe !== undefined
			const args = observing ? [] : s.probe ? [s.probe] : s.args.map(here), cwd = join(D, s.in ?? ".")
			mkdirSync(cwd, { recursive: true })
			const input = s.probe ? s.lines.map((l) => `${number(JSON.stringify(l))}\n`).join("") : s.stdin === undefined ? "" : typeof s.stdin === "string" ? here(s.stdin) : here(JSON.stringify(s.stdin))
			const more = Object.fromEntries(Object.entries(s.env ?? {}).map(([key, v]) => [key, v === null ? null : here(v)]))
			const merged = { ...env, ...more, ...by.env, ...(observing ? {} : by.sample?.()), ...(by.port ? sc.port?.env : {}) }
			for (const [key, v] of Object.entries(merged)) if (v === null) delete merged[key]
			const opts = { cwd, env: merged, input, timeout: by.patience ?? 15_000, maxBuffer: 64 << 20, killSignal: "SIGKILL",
				detached: !!(s.person || s.under || s.wrap || s.pipe) }
			const probed = s.of ? (by.port ? [by.probe[0], s.of, "probe"] : [...by.probe.slice(0, -1), nodeScript(`${s.of}.mjs`)]) : by.probe
			const traced = by.node && !observing && s.unproven !== "killed" && merged.NODE_V8_COVERAGE
			const proof = traced && traceOf(traced, s.probe ? probeFile : by.entry?.(k, args))
			const [program, ...rest] = observing ? ["/bin/sh", "-c", s.observe] : s.probe ? [...probed, ...args] : line(args)
			let r, status, under = []
			if (observing) r = spawnSync(program, rest, { ...opts, env: { PATH: "/usr/bin:/bin", HOME: H, TZ: "UTC" } })
			else if (s.bytes) {
				// a folder whose name is not UTF-8 cannot be a `cwd` string: a shell goes into it
				r = spawnSync("/bin/sh", ["-c", 'd=$(printf "$0"); mkdir -p "$d" && cd "$d" && exec "$@"', s.bytes, program, ...rest], opts)
			} else if (s.pipe || s.wrap) {
				const file = join(k.scratch, "status")
				rmSync(file, { force: true })
				r = spawnSync("/bin/sh", ["-c", s.wrap ?? '{ "$@"; echo $? > "$0"; } | head -c 1', file, program, ...rest], opts)
				endGroup(r, opts)
				if (existsSync(file)) status = readFileSync(file, "utf8").trim()
			} else if (s.kept && Number(s.under) === 1) {
				const session = keptSession(k, kept, s.in ?? ".", cwd, merged, s.record)
				r = keptRun(session, cwd, merged, [program, ...rest])
				status = r.status
				if (session.made) under = [[String(session.pid), session.tick]]
			} else {
				const whole = s.then && { ...s, then: s.then.map((more) => typeof more === "string" ? here(more) : line(more.map(here))) }
				const [wrapper, words] = wrapped(k, whole || s, [program, ...rest])
				rmSync(join(k.scratch, "status"), { force: true })
				r = spawnSync(wrapper, words, opts)
				endGroup(r, opts)
				if (s.person && r.error?.code !== "ETIMEDOUT") status = readFileSync(join(k.scratch, "status"), "utf8").trim()
				if (s.person && status === "97") throw new Error("a step for a person ran under a session")
				if (s.under && existsSync(join(k.scratch, "under"))) {
					under = readFileSync(join(k.scratch, "under"), "utf8").trim().split("\n").map((line) => line.split(" "))
					rmSync(join(k.scratch, "under"))
				}
			}
			if (r.error?.code === "ETIMEDOUT") cuts.push(`step ${i + 1}${pass}`)
			status = exitOf(r, status)
			const missing = proof && proof()
			if (missing) mute.push(`step ${i + 1} (${args.join(" ").slice(0, 60)}): ${missing}`)
			let stdout = (r.stdout ?? Buffer.from("")).toString("latin1"), stderr = (r.stderr ?? Buffer.from("")).toString("latin1")
			if (by.node) [stdout, stderr] = [stdout, stderr].map((v) => { const said = ownWords(v); return sc.theirs ? sc.theirs(said, D) : said })
			return { args, status, stdout, stderr, under }
		}
		// The project is compared in full. No blanket exemptions for home, status, under or claude.
		const neighbours = () => snapshot(k.T, (name) => name === "p" || sc.ignoreBeside?.includes(name))
		const before = neighbours()
		const out = [], twin = []
		let replays = 0, observed = 0
		for (const [i, step] of (sc.steps ?? []).entries()) {
			side.look?.("step")
			const s = Array.isArray(step) ? { args: step } : step
			observation(s)
			// `other`: the command line and environment of the other side, for a step that has one read what the other wrote
			const line = (by, args) => by.line ? by.line(args) : [...by.cmd, ...args]
			if (s.do) {
				// A held watch runs the command behind its session. Setup steps run no tool.
				const envDo = { ...env, ...side.env, ...(s.runsTool ? side.sample?.() : {}) }
				const proof = s.runsTool && side.node && envDo.NODE_V8_COVERAGE && traceOf(envDo.NODE_V8_COVERAGE, side.entry?.(k, []))
				const cut = () => cuts.push(`step ${i + 1} (held)`)
				s.do(D, { H, cut, scratch: k.scratch, pids, ticks, boot, here, line: (args) => line(side, args), env: envDo, other: side.other && ((args) => ({ line: line(side.other, args), env: { ...env, ...side.other.env } })) })
				const missing = proof && proof()
				if (missing) mute.push(`step ${i + 1} (held): ${missing}`)
				continue
			}
			const r = run(side, s, i)
			if (s.observe !== undefined) observed++
			if (s.apart) checkApart(r, side, s.apart)
			for (const [pid, tick] of r.under) { pids.push(Number(pid)); ticks.push(tick) }
			// the words as the scenario writes them: a pid put in one is that side's own
			const label = `step ${i + 1} (${s.probe ? `probe ${s.probe}` : s.observe !== undefined ? "" : s.args.join(" ").slice(0, 60)})`
			out.push({ name: `${label} exit`, kind: "exit", body: r.status })
			out.push({ name: `${label} stdout`, kind: "stdout", body: r.stdout })
			out.push({ name: `${label} stderr`, kind: "stderr", body: r.stderr })
			if (!side.twin || s.observe !== undefined || s.probe || s.apart || s.pipe || s.wrap || s.bytes || !(side.reads ?? readsOnly)(r.args)) continue
			// `who` prints a session's start to the second: a program that says "now" must be a second away from it
			if (children.length && r.args[0] === "who") pause(Math.max(0, started + 1100 - Date.now()))
			// The twin also runs on Node's project. Its writes can otherwise look identical on both sides.
			// Fixture exclusions only apply across projects. Even .git must stay unchanged during a read.
			const picture = () => ({ project: JSON.stringify(snapshot(D)), beside: snapshot(k.T, (name) => name === "p") })
			const pair = () => {
				const before = picture(), minute = minuteNow()
				const a = run(side, s, i, ", Node rereading"), between = picture()
				const b = run(side.twin, s, i, ", program rereading"), after = picture()
				// the sessions each was run under are its own: their pids are not compared
				const own = (x, text) => x.under.reduce((t, [pid], n) => t.replace(new RegExp(`(?<![0-9])${pid}(?![0-9])`, "g"), `<U${n}>`), text)
				const faults = []
				const checkRead = (who, from, to) => {
					const why = `${label}, on the same project: ${who} changed it`
					if (from.project !== to.project) faults.push(why)
					for (const p of changed("~", from.beside, to.beside)) faults.push(`${why}: file ${p.name}`)
				}
				checkRead("Node's second run", before, between)
				checkRead("the program's run", between, after)
				const unchanged = !faults.length
				if (a.status !== b.status) faults.push(`${label}, on the same project: exit ${a.status} / ${b.status}`)
				if (own(a, a.stdout) !== own(b, b.stdout)) faults.push(`${label} stdout, on the same project: ${differ(own(a, a.stdout), own(b, b.stdout))}`)
				const err = STACK.test(a.stderr) ? thrown(a.stderr) : own(a, a.stderr)
				if (err !== own(b, b.stderr)) faults.push(`${label} stderr, on the same project: ${differ(err, own(b, b.stderr))}`)
				const same = [[a.status, b.status], [own(a, a.stdout), own(b, b.stdout)], [err, own(b, b.stderr)]].every(([x, y]) => ageless(x) === ageless(y))
				return { faults, turned: !cuts.length && unchanged && same && (minute !== minuteNow() || ages(a.stdout) !== ages(b.stdout)) }
			}
			let p = pair()
			if (p.faults.length && p.turned) { p = pair(); replays++ }   // played once more, never smoothed
			twin.push(...p.faults)
		}
		const files = [...snapshot(D), ...changed("~", before, neighbours())]
		// A side may create a .git, or alter a fixture beside the project. Recreate it on every run.
		for (const name of readdirSync(k.T, "latin1")) {
			if (name !== "p" && name !== "home" && !prior.has(name)) k.discardNew?.(name)
		}
		const unproven = (sc.steps ?? []).filter((s) => s.unproven === "killed").length
		return { out, twin, mute, cuts, unproven, observed, replays, files, pids, ticks, t0, t1: Date.now(), tz: env.TZ }
	} finally {
		try { endKept(kept) } finally { stop(children); process.umask(umask) }
	}
}

/** The ids `send` made during a run: its stamp to the random end. */
export function idsOf(run) {
	const ids = new Map()
	for (const p of [...run.out, ...run.files]) for (const [id, y, mo, d, h, mi, s, ms, end] of `${p.name}\n${p.body}`.matchAll(/(\d{4})-(\d\d)-(\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z-([0-9a-f]{6})/g)) {
		const at = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}Z`)
		if (at >= run.t0 - 5000 && at <= run.t1 + 5000) ids.set(id, end)
	}
	return ids
}
/** All the ends of one run differ: two messages of one millisecond would else share a file name, and one be lost. */
const alike = (run, who) => { const ids = idsOf(run), ends = new Set(ids.values()); return ends.size === ids.size ? [] : [`ids: ${ids.size} ids of ${who}, ${ends.size} distinct end(s) (${[...ends].slice(0, 3).join(", ")})`] }
/** Over a whole run, do the ends look random? null, or what does not. Said from 60 ids up. */
export function notRandom(ends) {
	if (ends.length < 60) return `only ${ends.length} ids, 60 wanted to judge them`
	if (new Set(ends).size < ends.length * 0.99) return `${ends.length} ids, ${new Set(ends).size} distinct ends`
	for (let i = 0; i < 6; i++) { const seen = new Set(ends.map((e) => e[i])); if (seen.size < 10) return `digit ${i + 1} takes ${seen.size} value(s) in ${ends.length} ids` }
	return null
}

// Each run contributes its own local clock readings, including the existing one-minute margins.
function minutesOf(run, minutes = new Set()) {
	let zone = run.tz ? run.tz.replace(/^:/, "") : run.tz === "" ? "UTC" : undefined
	try { new Intl.DateTimeFormat("en-GB", { timeZone: zone }) } catch { zone = zone === "JST-9" ? "Asia/Tokyo" : "UTC" }
	const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
	for (let t = run.t0 - 60_000; t <= run.t1 + 60_000; t += 20_000) minutes.add(clock.format(t))
	return minutes
}

// Share only clock readings, never the interval between runs or either side's five-second window.
function paired(node, port, own) {
	const minutes = minutesOf(port, minutesOf(node))
	return [normalized(node, own, minutes), normalized(port, own, minutes)]
}

/** Times and random ids out: ids by rank of appearance, so that two messages swapped still show. A stamp or a start tick
 *  has no rank: two of them are equal or not by a millisecond's chance. */
export function normalized(run, own = (t) => t, minutes = minutesOf(run)) {
	const ranks = { ID: new Map() }
	const rank = (kind, v) => { if (!ranks[kind].has(v)) ranks[kind].set(v, ranks[kind].size + 1); return `<${kind}${ranks[kind].get(v)}>` }
	const near = (ms) => ms >= run.t0 - 5000 && ms <= run.t1 + 5000
	const smooth = (text) => {
		// `own`: what one tool smooths of its own (test/port/<tool>.mjs `smooth`)
		let t = own(text, run)
		for (const n of NAMED) t = n.apply(t)
		t = t.replace(/\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[0-9a-f]{6}/g, (v) => {
			const ms = Date.parse(v.slice(0, 24).replace(/T(\d\d)-(\d\d)-(\d\d)-/, "T$1:$2:$3."))
			return near(ms) ? rank("ID", v) : v
		})
		t = t.replace(/("delivered":\\?"|"told_at": ?\\?")(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)/g, (all, key, v) => near(Date.parse(v)) ? `${key}<NOW>` : all)
		t = t.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, (v) => near(Date.parse(v)) ? "<T>" : v)
		t = t.replace(/(?<![\dT:-]|\d\d-\d\d )\d\d:\d\d(:\d\d)?(?![\d:])/g, (v) => minutes.has(v.slice(0, 5)) ? "<HM>" : v)
		// a stand-in's record says it was written five minutes before it started; its start tick is its own
		t = t.replace(/("at":)(\d{13})\b/g, (all, key, v) => near(Number(v) + 300_000) ? `${key}<AT>` : all)
		for (const tick of run.ticks) t = t.replace(new RegExp(`(?<![0-9])${tick}(?![0-9])`, "g"), "<TICK>")
		for (const [i, pid] of run.pids.entries()) t = t.replace(new RegExp(`(?<![0-9])(0*)${pid}(?![0-9])`, "g"), `$1<P${i}>`)
		return t
	}
	// A step's own stand-in session writes its record while the step runs, so each side has its own clock in it. That value
	// alone, in that file alone: a record written over with the time it is now still shows.
	const standIn = (name, body) => !name.startsWith("~/home/.claude/sessions/") ? body
		: body.replace(/("statusUpdatedAt": ?)(\d{13})\b/g, (all, key, v) => near(Number(v) + 300_000) ? `${key}<AT>` : all)
	return [...run.out, ...run.files].map((p) => {
		// Installed scripts are literal copies. Their constants can equal a PID, a tick or a recent stamp.
		if (p.kind === "file" && /^\.comm\/bin\/[^/]+\.mjs$/.test(p.name)) return p
		// Arbitrary neighbours have no volatile fields. Only session records in HOME
		// need the same PID and tick substitutions as the project.
		if (p.name.startsWith("~/") && !p.name.startsWith("~/home/.claude/sessions/")) return p
		return { ...p, name: p.kind === "exit" || p.kind === "stdout" || p.kind === "stderr" ? p.name : smooth(p.name), body: smooth(standIn(p.name, p.body)) }
	})
}

export const clip = (s) => JSON.stringify(s.length > 400 ? `${s.slice(0, 400)}…` : s)
/** Where two texts first differ, with what comes before. */
const differ = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; const from = Math.max(0, i - 80); return `from char ${i}: node ${clip(a.slice(from, i + 200))} · toolbox ${clip(b.slice(from, i + 200))}` }

// Preserve the cause even when an exit is rewritten, or only a second read timed out.
function cutFaults(node, port) {
	const a = new Set(node.cuts), b = new Set(port.cuts)
	return [...new Set([...a, ...b])].map((step) => {
		const where = step.includes("rereading") ? "on the same project" : !a.has(step) ? "on the program side"
			: !b.has(step) ? "on the Node side" : "on both sides: nothing was compared"
		const why = step.endsWith(" (held)") ? "the held step did not finish" : LATE
		return `${step}: ${why}, ${where}`
	})
}
/** The faults of one scenario: what differs, by name. */
export function compare(node, port, own) {
	const [a, b] = paired(node, port, own), faults = cutFaults(node, port)
	const key = (p) => p.kind === "exit" || p.kind === "stdout" || p.kind === "stderr" ? p.name : `file ${p.name}`
	const theirs = new Map(b.map((p) => [key(p), p]))
	const only = (p, who) => `${key(p)}: only ${who} ${p.kind === "gone" ? "takes it away" : `leaves it (${clip(p.body)})`}`
	for (const p of a) {
		const q = theirs.get(key(p))
		theirs.delete(key(p))
		if (!q) { faults.push(only(p, "Node")); continue }
		const wanted = p.kind === "stderr" && STACK.test(p.body) ? thrown(p.body) : p.body
		if (p.kind !== q.kind || wanted !== q.body) faults.push(`${key(p)}: ${p.kind !== q.kind ? `${p.kind} / ${q.kind}` : differ(wanted, q.body)}`)
	}
	for (const q of theirs.values()) faults.push(only(q, "the program"))
	return [...faults, ...(node.twin ?? []), ...alike(node, "Node"), ...alike(port, "the program")]
}

function kit(base = tmpdir()) {
	const T = realpathSync(mkdtempSync(join(base, "comm-port-agree-")))
	const scratch = realpathSync(mkdtempSync(join(base, "port-wrappers-")))
	return { T, scratch, D: join(T, "p"), H: join(T, "home"), close: () => { removeAll(T); removeAll(scratch) },
		discardNew: (name) => removeAll(Buffer.concat([Buffer.from(T + "/"), Buffer.from(name, "latin1")])) }
}
/** The path of a tool's Node file, for probe.mjs; "-" (and a tool with none) as it is. */
const nodeScript = (script) => script && script !== "-" ? join(held().bin, script) : script
const nodeSide = (tool) => ({
	cmd: [process.execPath, join(held().bin, tool.script ?? "")], probe: [process.execPath, probeFile, nodeScript(tool.script)],
	env: {}, node: true, line: tool.nodeLine,
	// A tool with no script of its own can run a stub named on its command line.
	entry: tool.nodeEntry ?? ((k, args) => tool.script ? nodeScript(tool.script) : tool.nodeLine?.(args)[1]),
})
/** The same, Node's files taken from `from`: for the control of the proof alone. */
const sideFrom = (tool, from) => { const side = nodeSide(tool); return { ...side, line: undefined, cmd: [side.cmd[0], join(from, tool.script)], probe: [...side.probe.slice(0, 2), join(from, tool.script)] } }
// `bare`: a tool whose program finds its bus by itself is never told where it is
const portSide = (tool, bin, testbin = testBuild()) => ({ cmd: [bin, tool.word], probe: [testbin, tool.word, "probe"], env: tool.bare ? {} : { TOOLBOX_BIN: held().bin }, port: true, line: tool.portLine?.(bin) })
let standinSaid
/** `--standin <path>`: the build every probe step and stand-in scenario plays. */
export const useStandin = (path) => { standinSaid = path }
export const testBuild = () => standinSaid ?? binaryIn(CRATE, "target/standin")
export const probes = (list) => list.some((sc) => (sc.steps ?? []).some((s) => s.probe))
/** What a scenario is named for, read in what Node printed: two programs that agree on another refusal prove nothing. */
function unshown(sc, node) {
	const failed = sc.exit0 ? node.out.filter((p) => p.kind === "exit" && p.body !== "0").map((p) => `it does not reach what it is named for: ${p.name} is ${p.body}, 0 wanted`) : []
	const words = (body) => Buffer.from(body, "latin1").toString("utf8")
	// what a run started behind a stand-in session said stands in its files, under `.h`
	const held = sc.steps?.some((s) => s.runsTool) ? node.files.filter((f) => f.kind === "file" && /^\.h(-\d+)?\/(out|err)\d+$/.test(f.name))
		.map((f) => ({ body: f.body.slice(f.body.indexOf("\n") + 1) })) : []
	const said = [...node.out.filter((p) => p.kind !== "exit"), ...held].map((p) => words(p.body)).join("\n")
	// `holds`: what a file Node left must say, for what no step's output can (a hook started by the scenario itself)
	const files = typeof sc.holds === "function" ? sc.holds(node) : Object.entries(sc.holds ?? {}).flatMap(([file, re]) => {
		const part = node.files.find((p) => p.name === file)
		return part?.kind === "file" && re.test(words(part.body)) ? [] : [`it does not show what it is named for: ${re} is not in the file ${file} Node left`]
	})
	return [...failed, ...files, ...(sc.shows ?? []).filter((re) => !re.test(said)).map((re) => `it does not show what it is named for: ${re} is not in what Node printed`)]
}

// ── a `.git` above the throwaway root ──────────────────────────────────────────────────────────────────────────────
/** The first `.git` standing in a folder above `T`, up to `/`; null. It is the world's, not the scenario's: git, and a tool
 *  that walks up looking for one, then answer for it - and another run of this machine makes and removes one in /tmp. */
export function gitAbove(T) {
	for (let d = dirname(T); ; d = dirname(d)) {
		try { lstatSync(join(d, ".git")); return join(d, ".git") } catch {}
		if (d === dirname(d)) return null
	}
}
const AGAIN_MAX = 3
/** What was played again for it, and what was seen. `between`: for the controls, what happens before a replay. */
export const newWorld = (between = () => {}) => ({ pairs: 0, replays: 0, gits: new Set(), hid: [], between })
/** Look before the pair, at step boundaries, between its sides and at the end. Keep the first path even if it disappears.
 *  Only an observed .git triggers this replay, at most AGAIN_MAX times. */
export function judged(T, pair, world) {
	for (let n = 0; ; n++) {
		let found = gitAbove(T)
		const look = () => {
			const path = gitAbove(T)
			if (path) world.gits.add(path)
			found ??= path
		}
		const r = pair(look)
		look()
		if (!found) return r
		world.gits.add(found)
		if (r.cut) return r   // a deadline is final even if a .git came and went
		if (n === AGAIN_MAX) return { ...r, world: true, faults: [`the world has a .git above the root: ${found}`] }
		if (n === 0) world.pairs++
		world.replays++
		if (r.faults.length) world.hid.push({ path: found, faults: [...r.faults] })
		world.between(found)
		pause(1500)
	}
}
export function saidWorld(w) {
	const count = `${w.pairs} pair(s) played again for a .git above the root (${w.replays} replay(s)${w.gits.size ? `; seen: ${[...w.gits].join(", ")}` : ""})`
	if (!w.hid.length) return count
	const total = w.hid.reduce((n, h) => n + h.faults.length, 0)
	return `${count}; ${w.hid.length} try(ies) thrown away DIFFERED (${total} faults), the first: ${w.hid[0].faults[0].slice(0, 300)}`
}

// Record the cut before missing evidence. Only playMutants can accept an expected program timeout.
function incomplete(node, port, tree) {
	const cuts = cutFaults(node, port)
	if (cuts.length) return { node, port, tree, cut: cuts[0], faults: [...cuts, ...node.mute, ...tree.map(loadedWords)] }
}


/** `tool`: what test/port/<tool>.mjs exports. `cover`: Node's side writes its coverage there; with none, one of our own, for
 *  what Node loaded. The rows carry `ids` and `world`, and each the files of the tree it loaded (`tree`), the command lines that left no
 *  trace of their own entry (`mute`) and the steps that say they cannot leave one (`unproven`). `at` supplies base, between, side, judge and minuteTurn for controls. */
export function playScenarios(bin, tool, list = tool.scenarios, cover, testbin = testBuild(), at = {}) {
	const k = kit(at.base), rows = [], seen = cover ?? covering([]), side = at.side ?? (() => nodeSide(tool))
	rows.ids = []
	rows.world = newWorld(at.between)
	rows.replays = 0
	rows.looked = 0
	rows.forced = 0
	try {
		for (const sc of list) {
			const both = (look) => {
				const port = portSide(tool, bin, testbin), base = side()
				const mine = { ...base, env: { ...base.env, ...seen.env }, other: port, look }
				let node = play(k, sc.named?.like ?? sc, { ...mine, twin: sc.named ? undefined : port, reads: tool.reads })
				const tree = seen.take(sc.name)
				let own = node
				if (sc.named?.from) {
					look()
					own = play(k, sc, mine)
					tree.push(...seen.take(sc.name))
					node = renamed(node, sc.named.from, sc.named.to)
					node.mute.push(...own.mute)
					node.cuts.push(...own.cuts.map((step) => step + ", original name"))
					node.unproven += own.unproven
				}
				// Check the files Node left before the other side rebuilds this project.
				const unmet = sc.requires?.(k.D) ?? []
				look()
				const theirs = play(k, sc, { ...port, other: base, look })
				const stopped = incomplete(node, theirs, tree)
				const missing = node.cuts.length ? [] : [...unshown(sc, own), ...unmet]
				if (stopped) return { ...stopped, missing }
				rows.replays += node.replays + theirs.replays
				return { node, port: theirs, tree, missing, faults: [...node.mute, ...tree.map(loadedWords), ...compare(node, theirs, tool.smooth), ...missing] }
			}
			const pair = (look) => {
				const r = both(look), { node, port } = r
				const turn = at.minuteTurn ?? (Math.floor(node.t0 / 60_000) !== Math.floor(port.t1 / 60_000))
				if (turn && at.minuteTurn) rows.forced++
				if (!r.faults.length || r.cut || r.tree.length || node.mute.length || node.twin.length || r.missing.length) return r
				// A minute turning is only a reason to look. Every part must agree without ages,
				// including the files left in and beside the project. Never discard an id fault.
				const said = (x) => ages(x.out.map((p) => p.body).join("\n"))
				if (!turn && said(node) === said(port)) return r
				rows.looked++   // the rule was asked: a control that forces the minute proves it was
				if (alike(node, "Node").length || alike(port, "the program").length) return r
				const [a, b] = paired(node, port, tool.smooth)
				const answers = (parts, reference) => JSON.stringify(parts.map((p) => [
					p.name, p.kind, ageless(reference && p.kind === "stderr" && STACK.test(p.body) ? thrown(p.body) : p.body),
				]))
				if (answers(a, true) !== answers(b, false)) return r
				rows.replays++
				look()
				return both(look)
			}
			const { node, port, tree, faults, world, cut, missing } = (at.judge ?? judged)(k.T, pair, rows.world)
			rows.push({ name: sc.name, faults, world, cut, tree, missing, mute: node.mute, unproven: node.unproven, commands: port.out.length / 3 - port.observed, observed: port.observed, out: node.out })
			rows.ids.push(...idsOf(node).values(), ...idsOf(port).values())
		}
		return rows
	} finally { k.close(); if (!cover) seen.close() }
}
/** The controls of the proof, on one scenario, one thing moved: where Node's side is taken. From the tree's bin/; and from
 *  a shim that stands elsewhere, as a copy of a switched tree would: it becomes another program (here Node on the commit's
 *  file), and what it left in the coverage must name it. Also a command line that
 *  runs no Node, or starts another Node script. A step that kills Node, without and with the words that say so.
 *  `[]`: the tree has no such file to take. */
export function proofControls(bin, tool, sc, testbin = testBuild()) {
	const name = join("bin", tool.script)
	if (name === ".." || name.startsWith("../")) throw new Error(`outside the kit: ${tool.script}`)
	const via = realpathSync(mkdtempSync(join(tmpdir(), "port-shim-")))
	// one step of it is enough, and the faults of its row are read: what the judge would say, not what it noted
	// A probe may read a function as text (bareCd). For the load controls use the actual command beside it.
	const first = sc.steps.findIndex((s) => !s.do && s.observe === undefined)
	const step = sc.steps[first]?.probe && sc.steps[first + 1]?.args ? sc.steps[first + 1] : sc.steps[first]
	// On a named difference, compare raw exits here. A program impersonating Node
	// cannot satisfy Node's regexp, even if both commands have the same exit.
	const raw = step?.apart ? { ...step, apart: undefined } : step
	const cut = { ...sc, shows: [], steps: first < 0 ? [] : [...sc.steps.slice(0, first), raw] }
	const row = (side, one = cut) => playScenarios(bin, tool, [one], undefined, testbin, { side: () => side })[0]
	const seen = (from) => row(sideFrom(tool, from)).faults
	const mute = (r) => r.faults.some((f) => f.includes(UNSEEN))
	// the cut's one command, killed as it starts
	const killed = (more) => ({ ...cut, steps: cut.steps.map((s) => s.do || s.observe !== undefined ? s : { ...(Array.isArray(s) ? { args: s } : s), wrap: '"$@" & kill -9 $!; wait $!; :', ...more }) })
	try {
		// Exercise the program itself, including the kit helper it can start. Keep Node's
		// expected entry, even when the program supplies its own command line.
		const actual = { ...nodeSide(tool), ...portSide(tool, bin, testbin), port: false }
		const fake = row(actual), right = row(nodeSide(tool))
		const self = { name: "the program on both sides cannot prove Node ran",
			ok: mute(fake) && !mute(right) && fake.out[0]?.body === right.out[0]?.body
				&& (tool.word !== "install" || fake.mute.some((f) => f.includes("/kit/install.mjs ("))),
			got: JSON.stringify([right.mute, fake.mute, right.out[0]?.body, fake.out[0]?.body]) }
		if (tool.script === "-" || !existsSync(join(PKG, name))) return [self]
		const shim = join(via, name)
		mkdirSync(join(via, "bin"), { recursive: true })
		mkdirSync(dirname(shim), { recursive: true })
		writeFileSync(shim, `process.execve(process.execPath, [process.execPath, ${JSON.stringify(join(held().bin, tool.script))}, ...process.argv.slice(2)], process.env)\n`)
		const files = [[`Node's side taken from the tree's ${name} is a fault`, seen(join(TREE, "bin")), name], [`Node's side taken from a shim of ${name} that stands elsewhere is a fault`, seen(join(via, "bin")), shim]]
			.map(([what, faults, wanted]) => ({ name: what, ok: faults.includes(loadedWords(wanted)), got: faults.join("; ").slice(0, 300) || "nothing seen" }))
		const none = row({ ...nodeSide(tool), cmd: ["/bin/true"], probe: ["/bin/true"], line: undefined })
		// A successful command with fresh V8 coverage, but only of an unrelated child.
		const child = join(via, "other.mjs")
		writeFileSync(child, 'import { writeSync } from "node:fs"\nwriteSync(1, "other Node\\n")\n')
		const parent = ["/bin/sh", "-c", '"$0" "$1"; exit $?', process.execPath, child]
		const wrong = row({ ...nodeSide(tool), cmd: parent, probe: parent, line: undefined })
		const ran = wrong.out.some((p) => p.kind === "stdout" && p.body === "other Node\n")
		const silent = row(nodeSide(tool), killed()), said = row(nodeSide(tool), killed({ unproven: "killed" }))
		return [self, ...files,
			{ name: "a Node side that runs no Node leaves no trace, and that is a fault", ok: mute(none) && !mute(right), got: `no Node: ${mute(none)}, Node's own: ${mute(right)}` },
			{ name: "coverage of another Node started by the command does not prove the tool ran", ok: ran && wrong.faults.some((f) => f.includes(UNSEEN) && f.includes(OTHER_TRACE)) && !mute(right), got: `child ran: ${ran}, faults: ${wrong.mute.join(", ") || "none"}` },
			{ name: "a step that kills Node is a fault, unless it says so, and then it is counted", ok: mute(silent) && !mute(said) && said.unproven === 1 && right.unproven === 0, got: `not said: ${mute(silent)}, said: ${mute(said)}, counted ${said.unproven}` }]
	} finally { rmSync(via, { recursive: true, force: true }) }
}

// ── coverage: the blocks of the tool's own Node source that no scenario ran ──────────────────────────────────────────
/** `sources`: names under the Node side's bin/. Node writes one file a process in `dir` (NODE_V8_COVERAGE); each is painted (the innermost
 *  range wins), joined, and removed: /tmp is memory. Offsets are UTF-16 units, a JavaScript string's own. */
function covering(sources, copies = []) {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "port-cover-")))
	// `copies`: [{ file, path, text }], what a scenario runs from elsewhere; several places may hold one file
	const all = [...sources.map((f) => ({ file: f, path: join(held().bin, f), text: readFileSync(join(held().bin, f), "utf8") })), ...copies]
	const urls = new Map(all.map((c) => [pathToFileURL(c.path).href, c.file]))
	const texts = new Map(all.map((c) => [c.file, c.text]))
	const ran = new Map()   // scenario -> file -> Uint8Array
	const union = (file, without) => {
		const all = new Uint8Array(texts.get(file).length)
		for (const [name, mine] of ran) if (name !== without) { const m = mine.get(file); for (let i = 0; i < all.length; i++) all[i] |= m[i] }
		return all
	}
	return {
		env: { NODE_V8_COVERAGE: dir },
		/** Also gives the files of the tree that Node loaded since the last call. */
		take(name) {
			const loaded = new Set()
			const mine = ran.get(name) ?? new Map([...texts].map(([f, t]) => [f, new Uint8Array(t.length)]))
			ran.set(name, mine)
			for (const f of readdirSync(dir)) {
				for (const script of JSON.parse(readFileSync(join(dir, f), "utf8")).result) {
					const own = ofTree(script.url)
					if (own) loaded.add(own)
					const file = urls.get(script.url)
					if (!file) continue
					const paint = new Uint8Array(texts.get(file).length)
					const ranges = script.functions.flatMap((fn) => fn.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset)
					for (const r of ranges) paint.fill(r.count > 0 ? 1 : 0, r.startOffset, r.endOffset)
					const into = mine.get(file)
					for (let i = 0; i < paint.length; i++) into[i] |= paint[i]
				}
				rmSync(join(dir, f))
			}
			return [...loaded].sort()
		},
		/** Each `throw` of an Error, and whether its block ran, `without` one scenario: [{ at: "file:line", ran }]. */
		throws(without) {
			return [...texts].flatMap(([file, text]) => {
				const all = union(file, without)
				return [...text.matchAll(/\bthrow (?:new Error\b|Object\.assign\(new Error\b)/g)].map((m) => ({ at: `${file}:${text.slice(0, m.index).split("\n").length}`, ran: !!all[m.index], said: text.slice(m.index, text.indexOf("\n", m.index)) }))
			})
		},
		/** Each block never run, `without` one scenario: [{ at: "file:line", text }]. */
		missed(without) {
			return [...texts].flatMap(([file, text]) => {
				const all = union(file, without)
				const out = []
				for (let i = 0; i < text.length; i++) {
					if (all[i]) continue
					let end = i
					while (end < text.length && !all[end]) end++
					const span = text.slice(i, end)
					// a span of braces, commas and comments alone is no block anybody can reach
					if (span.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "").replace(/\belse\b|[\s{}()\[\];,]/g, "")) {
						const first = i + span.length - span.trimStart().length
						out.push({ at: `${file}:${text.slice(0, first).split("\n").length}`, text: span.trim().replace(/\s+/g, " ").slice(0, 80) })
					}
					i = end
				}
				return out
			})
		},
		close: () => rmSync(dir, { recursive: true, force: true }),
	}
}

/** The refusals of a tool, by the blocks that ran: how many, those never run, and the control - without the scenario
 *  `tool.throwControl` at least one of them has run in none. `tool.unreached`: those no command line can reach. */
export function refusals(tool, cover) {
	const sites = cover.throws().filter((s) => !(tool.unreached ?? []).some((re) => re.test(s.said))), missed = sites.filter((s) => !s.ran).map((s) => s.at)
	const appeared = tool.throwControl ? cover.throws(tool.throwControl).filter((s) => !s.ran && !missed.includes(s.at)).map((s) => s.at) : []
	return { total: sites.length, reached: sites.length - missed.length, missed, control: { name: tool.throwControl, appeared } }
}
export const coverOf = (tool) => covering(tool.sources ?? [tool.script])

/** The scenarios of `tool` played with Node alone: the blocks of its source none ran, and the control - without the scenario
 *  `tool.coverControl` at least one more block is missed. */
export function playCoverage(tool, list = tool.scenarios) {
	const k = kit(), cover = covering(tool.sources ?? [tool.script], tool.copies?.(k.D)), tree = []
	let observed = 0
	try {
		for (const sc of list) {
			const side = nodeSide(tool)
			// A named pipe has no writer. As in playScenarios, Node gets only its readable counterpart.
			for (const sample of sc.named?.from ? [sc.named.like, sc] : [sc.named?.like ?? sc]) {
				const run = play(k, sample, { ...side, env: { ...side.env, ...cover.env } })
				observed += run.observed
				tree.push(...[...run.mute, ...cover.take(sc.name).map(loadedWords)].map((f) => `[${sc.name}] ${f}`))
			}
		}
		const missed = cover.missed(), less = tool.coverControl ? cover.missed(tool.coverControl) : missed
		const appeared = less.filter((b) => !missed.some((a) => a.at === b.at && a.text === b.text))
		return { missed, control: { name: tool.coverControl, appeared }, throws: refusals(tool, cover), tree, observed }
	} finally { cover.close(); k.close() }
}

// ── the controls: a program that swaps a word, one that leaves a file undone, one that exits 1: each red, by what differs ──
export function playControls(bin, tool) {
	const k = kit()
	try {
		return (tool.controls ?? []).map((c) => {
			// both binaries are stood in for: the command line's, and the test build's, which answers a probe
			const over = (name, real) => { const p = join(k.T, name); writeFileSync(p, `#!/bin/sh\nREAL='${real}'\n${c.body}\n`, { mode: 0o755 }); return p }
			// `shows`: one more thing the scenario is said to be named for, to arm that assertion
			const list = tool.scenarios.filter((s) => s.name === c.scenario).map((s) => ({
				...s,
				...(c.shows ? { shows: [...(s.shows ?? []), c.shows] } : {}),
				...(c.files ? { files: { ...s.files, ...c.files } } : {}),
				...(c.exit0 ? { exit0: true } : {}),
			}))
			let rows
			try {
				rows = playScenarios(over("control", bin), tool, list, undefined, over("control-test", testBuild()), { minuteTurn: c.minuteTurn })
			} catch (e) {
				if (!c.files || !e.message.includes("of its files removes")) throw e
				rows = [{ faults: [e.message] }]
			}
			const [row] = rows
			return { ...c, ok: !!row?.faults.some((f) => c.red.test(f)) && (!c.minuteTurn || (rows.looked > 0 && !rows.replays && row.faults.every((f) => f.startsWith("file ")))), faults: row?.faults ?? [] }
		})
	} finally { k.close() }
}

// ── the controls of the `.git` above rule, on the scenario `tool.world` ──────────────────────────────────────────────
/** In a base of their own: nothing is made in the machine's temporary folder itself. */
export function playWorld(bin, tool) {
	const sc = tool.scenarios.find((s) => s.name === tool.world)
	if (!sc) return []
	const base = realpathSync(mkdtempSync(join(tmpdir(), "comm-port-above-"))), git = join(base, ".git")
	const drop = () => rmSync(git, { recursive: true, force: true })
	const run = (program, scenario, between) => { const rows = playScenarios(program, tool, [scenario], undefined, testBuild(), { base, between }); return { row: rows[0], world: rows.world } }
	const control = (name, r, ok) => ({ name, ok, said: `faults ${JSON.stringify(r.row.faults.slice(0, 2))}, ${saidWorld(r.world)}` })
	try {
		let laid = false
		const once = { do: () => { if (!laid) { laid = true; mkdirSync(git) } } }
		const passing = run(bin, { ...sc, steps: [once, ...sc.steps] }, drop)
		drop()
		// Gone by the end of the pair. The first Node run alone sees it.
		let runs = 0
		const during = { do: () => {
			if (++runs === 1) mkdirSync(git)
			else if (runs === 2) drop()
		} }
		const brief = run(bin, { ...sc, steps: [during, ...sc.steps] })
		drop()
		mkdirSync(git)
		const left = run(bin, sc)
		drop()
		const liar = join(base, "says-it")
		writeFileSync(liar, `#!/bin/sh\n'${bin}' "$@"; s=$?; echo "git could not be asked" >&2; exit $s\n`, { mode: 0o755 })
		const words = run(liar, sc)
		return [
			control("a .git made above the root during one pair: played again, then green, and counted", passing, !passing.row.faults.length && passing.world.pairs === 1 && passing.world.gits.has(git)),
			control("a .git present only on Node's side is named and replayed once unless another path appears", brief,
				runs === 2 * (brief.world.replays + 1) && !brief.row.faults.length && brief.world.pairs === 1 && (brief.world.replays === 1 || brief.world.gits.size > 1) && brief.world.gits.has(git)),
			control("a .git left above the root: red, in those words", left, !!left.row.world && /the world has a \.git above the root/.test(left.row.faults[0] ?? "") && left.world.replays === AGAIN_MAX && left.world.pairs === 1),
			control("a difference that says git could not be asked, with no .git above: red", words, !!words.row.faults.length && !words.row.world),
		]
	} finally { removeAll(base) }
}

// ── a tool's own checks, each with its control: the same check on a program that does one thing wrong must find it ──
// A check that waits on a clock has `start(bin, k)`, which returns what reads it, in place of `play`: started before the
// scenarios and read after them, it costs the judge no time of its own.
export function playCheck(bin, check) {
	const k = kit()
	try { return check.start ? check.start(bin, k)() : check.play(bin, k) } finally { k.close() }
}
// A check that THROWS (a step cut on a busy PC) is red in those words, and the tool's judging goes on. A control that throws
// has shown nothing of a wrong program: NOT armed, and `stopped` says why.
export function startChecks(bin, tool) {
	return (tool.checks ?? []).map((check) => {
		const real = check.probe ? testBuild() : bin
		const one = (body) => {
			const k = kit()
			let read
			try {
				let program = real
				if (body !== undefined) { program = join(k.T, "control"); writeFileSync(program, `#!/bin/sh\nREAL=${quoted(real)}\n${body}\n`, { mode: 0o755 }) }
				read = check.start ? check.start(program, k) : () => check.play(program, k)
			} catch (e) { read = () => { throw e } }
			return () => { try { return { faults: read() } } catch (e) { return { faults: [], stopped: String(e?.message ?? e) } } finally { k.close() } }
		}
		const run = one(), controls = [check.control].flat().map(one)
		return () => {
			const own = run(), results = controls.map((read) => read())
			return { name: check.name, faults: own.stopped === undefined ? own.faults : [`the check stopped: ${own.stopped}`],
				armed: results.length > 0 && results.every((r) => r.faults.length > 0), stopped: results.map((r) => r.stopped).filter((x) => x !== undefined) }
		}
	})
}

// ── a panic planted in a hook: exit 0, nothing said, the mail where it was ──────────────────────────────────────────
/** `tool.panic`: { plant: { file, find, replace }, shield: { file, find } }. The crate at `dir` is copied, the panic planted,
 *  built without optimisation (seconds, and `panic = "abort"` as released), and `hook stop` and `hook session-start` played
 *  on one pending message. `bare`: with the shield taken out too, which must abort: [] then says the control did not. */
export function playPanic(tool, dir = CRATE, bare = false) {
	const k = kit()
	try {
		const copy = join(k.T, "planted")
		cpSync(dir, copy, { recursive: true, filter: (p) => !p.startsWith(join(dir, "target")) })
		const edit = (file, find, replace) => {
			const f = join(copy, file), text = readFileSync(f, "utf8")
			if (text.split(find).length !== 2) return `the plant's find matches ${text.split(find).length - 1} times in ${file}: ${find}`
			writeFileSync(f, text.replace(find, () => replace))
			return null
		}
		const { plant, shield } = tool.panic
		const no = edit(plant.file, plant.find, plant.replace) ?? (bare ? edit(shield.file, shield.find, "") : null)
		if (no) return [no]
		const manifest = join(copy, "Cargo.toml")
		writeFileSync(manifest, readFileSync(manifest, "utf8").replace(/^opt-level = .*$/m, "opt-level = 0").replace(/^lto = .*\n/m, "").replace(/^codegen-units = .*\n/m, ""))
		const r = build(copy, "pipe")
		if (r.status !== 0) return [`the planted crate does not build: ${String(r.stderr || r.error).split("\n").filter((l) => l.startsWith("error"))[0]}`]
		const faults = [], { D, H } = k
		for (const event of ["stop", "session-start"]) {
			removeAll(D)
			makeProject(D, { files: Object.fromEntries([mail("app", "m.json", msg())]) })
			const said = spawnSync(binaryIn(copy), [tool.word, "hook", event], { cwd: join(D, "app"), input: "{}", env: { PATH: "/usr/bin:/bin", HOME: H, TZ: "UTC" }, timeout: 15_000 })
			const waits = existsSync(join(D, ".comm", "inbox", "app", "m.json"))
			if (said.status !== 0 || said.stdout.length || said.stderr.length || !waits)
				faults.push(`hook ${event} with a panic in it: exit ${said.status ?? said.signal}, ${said.stdout.length} B on stdout, ${clip(String(said.stderr))} on stderr, the mail ${waits ? "waits" : "is gone"}`)
		}
		return faults
	} finally { k.close() }
}

// ── the stand-in host: expected answers written by hand ──────────────────────────────────────────────────────────────
export function playStandin(bin, tool) {
	const k = kit()
	try {
		return (tool.standin ?? []).map((sc) => {
			const run = play(k, sc, { cmd: [bin, tool.word], probe: [bin, tool.word, "probe"], env: { GIZMO_HOME: join(k.H, "g"), ...(tool.bare ? {} : { TOOLBOX_BIN: held().bin }) }, line: tool.portLine?.(bin) })
			const outs = normalized(run).filter((p) => p.kind === "stdout").map((p) => Buffer.from(p.body, "latin1").toString("utf8"))
			const faults = sc.says.flatMap((wanted, i) => (wanted ?? []).filter((re) => !re.test(outs[i] ?? "")).map((re) => `step ${i + 1}: ${re} not in ${clip(outs[i] ?? "")}`))
			for (const key of ["exits", "errors"]) {
				if (sc[key] !== undefined && sc[key].length !== outs.length) faults.push(`${key}: ${sc[key].length} for ${outs.length} steps`)
			}
			for (const [i, want] of (sc.exits ?? outs.map(() => 0)).entries()) {
				const got = run.out[i * 3]?.body
				if (got !== String(want)) faults.push(`step ${i + 1}: exit ${got}, wanted ${want}`)
			}
			for (const [i, re] of (sc.errors ?? []).entries()) {
				const err = run.out[i * 3 + 2]?.body ?? ""
				if (!re.test(err)) faults.push(`step ${i + 1}: ${re} not in stderr ${clip(err)}`)
			}
			const cuts = cutFaults({}, run)
			return { name: sc.name, cut: cuts[0], faults: [...cuts, ...faults], observed: run.observed }
		})
	} finally { k.close() }
}

// ── the source's own gates ───────────────────────────────────────────────────────────────────────────────────────────
const VENDOR = /claude|anthropic|codex|openai|gemini|\bopus\b|\bsonnet\b|\bhaiku\b|\bfable\b/i
/** The crate's files as { name: text }. */
export const crate = (dir = CRATE) => Object.fromEntries(sourcesOf(dir).map((f) => [f, readFileSync(join(dir, f), "utf8")]))
/** The code alone: comments out, what a string or a char holds out, the lines kept. Read in ONE pass, so a `//` inside a
 *  string opens no comment and a quote inside a comment no string. */
const code = (t) => t.replace(/\bb?r(#*)"[\s\S]*?"\1|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[^\n][^'\n]*|[^'\\\n])'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
	(m) => (m.startsWith("/") ? "" : m.startsWith("'") ? "' '" : '""') + "\n".repeat(m.split("\n").length - 1))
// `print!` and the three like it panic when their stream cannot be written: a full disk, a reader gone
const PANICS = /\.unwrap\(\)|\.expect\(|panic!|\be?print(ln)?!|unreachable!|todo!|assert!\(|assert_eq!|[A-Za-z0-9_)\]?]\[|\.split_at\(|\.split_off\(|thread::spawn\(/
/** What can fail or end the program besides: a line that holds one says why it cannot, `// no panic: <why>`. A division is
 *  let stand by a number written there and not zero; a clamp, a chunk or a step by numbers that cannot be wrong. */
const ALSO = [
	/unimplemented!|assert_ne!/, /\.swap_remove\(|\.copy_from_slice\(|\.clone_from_slice\(|\.rotate_(left|right)\(|process::abort|\babort\(\)/,
	/\.remove\((?!\s*(""|&))/, /\.insert\((?!\s*0\s*,)/, /\.drain\((?!\s*\.\.\s*\))/,
	/[/%]=?(?!\s*=?\s*[1-9][0-9_]*(\.[0-9]+)?(e[0-9]+)?(_?[iuf](8|16|32|64|128|size))?(?![\w.]))/,
	/\.(chunks|chunks_exact|chunks_mut|rchunks|windows|step_by)\((?!\s*[1-9][0-9_]*\s*\))/,
]
/** `thread::spawn` panics where no thread can be made; `Builder::spawn` says so. */
const SPAWNS = /thread::spawn\b/
const badClamp = (line) => [...line.matchAll(/\.clamp\(([^()]*(?:\([^()]*\))?[^()]*)\)/g)].some(([, args]) => { const n = args.split(",").map((a) => Number(a.trim().replaceAll("_", ""))); return n.length !== 2 || !(n[0] <= n[1]) })
export function sourceFaults(files) {
	const rs = Object.entries(files).filter(([f]) => f.endsWith(".rs"))
	const packages = (String(files["Cargo.lock"]).match(/^\[\[package\]\]/gm) || []).length
	return [
		packages !== 1 && `${packages} packages in Cargo.lock, one wanted`,
		// no vendor's word outside the folder that knows vendors, and our own names in their one file
		...rs.filter(([f]) => !f.startsWith("src/host/") && f !== "src/names.rs").flatMap(([f, t]) => t.split("\n").flatMap((l, i) => VENDOR.test(l) ? [`a vendor's word in ${f}:${i + 1}: ${l.trim().slice(0, 80)}`] : [])),
		// `panic = "abort"` cannot be caught: nothing that can fail outside tests
		...rs.filter(([f]) => f !== "src/tests.rs").flatMap(([f, t]) => { const raw = t.split("\n"); return code(t).split("\n").flatMap((l, i) => {
			const line = l.replace(/debug_assert(_eq|_ne)?!/g, ""), excused = /\/\/ no panic: \S/.test(raw[i])
			return PANICS.test(line) || (!excused && (ALSO.some((re) => re.test(line)) || badClamp(line) || SPAWNS.test(line))) ? [`what can panic in ${f}:${i + 1}: ${l.trim().slice(0, 80)}`] : []
		}) }),
		...rs.flatMap(([f, t]) => ["unsafe", "extern"].filter((w) => new RegExp(`\\b${w}\\b`).test(code(t).replace(/forbid\(unsafe_code\)/g, ""))).map((w) => `${f} holds "${w}"`)),
		...rs.filter(([, t]) => Buffer.byteLength(t) > 58_000).map(([f, t]) => `${f} is ${Buffer.byteLength(t)} B, over one Read (58 000 B)`),
		!rs.length && "no .rs file",
	].filter(Boolean)
}
/** Each gate must redden on a copy with its own fault planted. */
export function sourceControls(files = crate()) {
	const plant = (f, line) => sourceFaults({ ...files, [f]: `${files[f]}\n${line}\n` })
	return [
		["a vendor's word", plant("src/comm.rs", "// as Claude Code has it"), /a vendor's word in src\/comm\.rs/],
		["a vendor's folder", plant("src/mail.rs", 'const D: &str = ".claude";'), /a vendor's word in src\/mail\.rs/],
		["an unwrap", plant("src/comm.rs", "fn f(v: Option<u8>) -> u8 { v.unwrap() }"), /what can panic in src\/comm\.rs/],
		["an index", plant("src/paths.rs", "fn g(v: &[u8]) -> u8 { v[0] }"), /what can panic in src\/paths\.rs/],
		...[["unimplemented!", "fn f() { unimplemented!() }"], ["assert_ne!", "fn f(a: u8) { assert_ne!(a, 0); }"], ["a removal by place", "fn f(v: &mut Vec<u8>, i: usize) { v.remove(i); }"],
			["an insertion by place", "fn f(v: &mut Vec<u8>, i: usize) { v.insert(i, 0); }"], ["a drained range", "fn f(v: &mut Vec<u8>, i: usize) { v.drain(i..); }"],
			["a swap_remove", "fn f(v: &mut Vec<u8>, i: usize) { v.swap_remove(i); }"], ["a copy_from_slice", "fn f(a: &mut [u8], b: &[u8]) { a.copy_from_slice(b); }"],
			["a division by a value", "fn f(a: u8, b: u8) -> u8 { a / b }"], ["a remainder by zero", "fn f(a: u8) -> u8 { a % 0 }"], ["a clamp the wrong way round", "fn f(a: u8) -> u8 { a.clamp(5, 1) }"],
			["chunks of none", "fn f(a: &[u8]) { for _ in a.chunks(0) {} }"], ["a step of none", "fn f() { for _ in (0..9).step_by(0) {} }"], ["an abort", "fn f() { std::process::abort() }"],
			["a panic behind a string that holds //", 'fn f(v: Option<u8>) -> u8 { let _ = "a//b"; v.unwrap() }'],
			["a thread that cannot be refused", "fn f() { std::thread::spawn(|| {}); }"],
		].map(([what, line]) => [what, plant("src/paths.rs", line), /what can panic in src\/paths\.rs/]),
		["a thread made with no way to fail", plant("src/paths.rs", "fn f() { std::thread::spawn(|| {}); }"), /what can panic in src\/paths\.rs/],
		...["println!", "eprintln!", "print!", "eprint!"].map((w) => [`a line by ${w}`, plant("src/paths.rs", `fn f() { ${w}("x") }`), /what can panic in src\/paths\.rs/]),
		["a second package", sourceFaults({ ...files, "Cargo.lock": `${files["Cargo.lock"]}\n[[package]]\n` }), /2 packages/],
	].map(([name, faults, red]) => ({ name, ok: faults.some((f) => red.test(f)) }))
		// and what must stay green beside its red twin: a thread whose making can fail
		.concat({ name: "a thread whose making can fail", green: true, ok: !plant("src/paths.rs", "fn f() { let _ = std::thread::Builder::new().spawn(|| {}); }").some((f) => /what can panic in src\/paths\.rs/.test(f)) })
}


// ── the random mix: a tool's `mixed(rnd)` gives a project and its commands ───────────────────────────────────────────
export function playMany(bin, tool, n, seed, judge = judged) {
	const k = kit(), rnd = random(seed), faults = [], outcomes = new Set(), world = newWorld(), cover = covering([])
	let commands = 0, lines = 0, proven = 0, unproven = 0, observed = 0
	// what Node loads is read on one command line in fifty, the first among them
	const sample = () => (lines++ % 50 === 0 ? (proven++, cover.env) : {})
	try {
		for (let i = 0; i < n; i++) {
			const sc = tool.mixed(rnd), theirs = portSide(tool, bin)
			// Replay the same project with the same sampled lines. Count only the pair we judge.
			const firstLine = lines, firstProven = proven
			const pair = (look) => {
				lines = firstLine
				proven = firstProven
				const node = play(k, sc, { ...nodeSide(tool), sample, twin: theirs, reads: tool.reads, look })
				const tree = cover.take(`project ${i}`)
				look?.()
				const port = play(k, sc, { ...theirs, look })
				return incomplete(node, port, tree) ?? { node, faults: [...node.mute, ...tree.map(loadedWords), ...compare(node, port, tool.smooth)] }
			}
			const { node, faults: f } = judge(k.T, pair, world)
			observed += node.observed
			unproven += node.unproven
			if (f.length) faults.push({ project: i, faults: f.slice(0, 4) })
			for (let j = 0; j < node.out.length; j += 3) {
				commands++
				const verb = node.out[j].name.replace(/^step \d+ \(/, "").split(/[ )]/).slice(0, 1)[0]
				const first = (node.out[j + 1].body || node.out[j + 2].body).split("\n")[0].replace(/\d+/g, "N").replace(/'[^']*'/g, "'x'").replace(/\/tmp\/\S+/g, "P").slice(0, 90)
				outcomes.add(`${verb} ${node.out[j].body} ${first}`)
			}
		}
		return { seed, n, commands: commands - observed, observed, proven, lines, unproven, outcomes: outcomes.size, faults, world }
	} finally { cover.close(); k.close() }
}

// The two margins overlap at 12:51 and 12:52. Only the first covers 12:50.
function clockControls() {
	const run = (minute, text, name = "notes") => {
		const at = Date.UTC(2027, 0, 2, 12, minute, 25)
		return { t0: at, t1: at, tz: "UTC", pids: [], ticks: [], out: [], files: [{ name, kind: "file", body: "644\n" + text }] }
	}
	const at = (a, b) => compare(run(51, a), run(52, b))
	const fixed = "a doorbell at 12:50:25Z"
	const same = [...at(fixed, fixed), ...at("12:53", "12:53")]
	const different = at("12:47", "12:48")
	const local = at("12:51:01", "12:52:25")
	const script = (m) => run(m, "60000 43200000 2027-01-02T12:50:25.000Z", ".comm/bin/wake.mjs")
	const copy = compare({ ...script(50), pids: [60000], ticks: [43200000] }, script(51))
	const changed = compare(run(50, "12:50", ".comm/bin/wake.mjs"), run(51, "12:51", ".comm/bin/wake.mjs"))
	return [
		{ name: "a fixed clock reading in only one margin agrees in either direction", ok: !same.length && !local.length, got: JSON.stringify([same, local]) },
		{ name: "different hours outside both margins still differ", ok: different.length === 1 && different[0].startsWith("file notes:"), got: JSON.stringify(different) },
		{ name: "numbers in a copied script stay literal", ok: !copy.length && changed.length === 1, got: JSON.stringify([copy, changed]) },
	]
}

/** Identical answers, including the exit. Only the trace can tell a silent Node script from /bin/true. */
export function judgeControls() {
	const yes = "/bin/true", sc = S("quiet", { files: { "quiet.mjs": "void 0\n", "seen": "observed" }, steps: [["quiet"], { observe: "cat seen" }] })
	const silent = { word: "quiet", script: "quiet.mjs", bare: true, mixed: () => sc,
		nodeLine: () => [yes], portLine: () => () => [yes], nodeEntry: (k) => join(k.D, "quiet.mjs") }
	const speaking = { ...silent, nodeLine: () => [process.execPath, "quiet.mjs"] }
	const real = playMany(yes, speaking, 1, 1)
	// One extra coverage entry in the sampled report. Keep the command and its answer unchanged.
	const url = pathToFileURL(join(TREE, "install.mjs")).href
	const report = `import {writeFileSync} from "node:fs"
writeFileSync(process.env.NODE_V8_COVERAGE + "/extra.json", JSON.stringify({result: [{url: ${JSON.stringify(url)}}]}))`
	const loaded = playMany(yes, { ...speaking, mixed: () => ({ ...sc, files: { ...sc.files, "quiet.mjs": report } }) }, 1, 1)
	const absent = playMany(yes, silent, 1, 1)
	// Force two discarded pairs without waiting for a change in the machine's /tmp.
	const replayed = playMany(yes, silent, 1, 1, (T, pair, world) => { pair(); pair(); return judged(T, pair, world) })
	const forced = { minuteTurn: true }
	const rows = playScenarios(yes, silent, [sc], undefined, yes, forced)
	// A real trace and a different exit reach the minute rule but cannot be replayed.
	const clock = playScenarios(yes, { ...speaking, portLine: () => () => ["/bin/false"] }, [sc], undefined, yes, forced)
	const stale = playScenarios(yes, speaking, [{ ...sc, steps: [["quiet"], { args: ["quiet"], wrap: "exit 0" }] }], undefined, yes)[0]
	const probe = playScenarios(yes, silent, [{ ...sc, steps: [{ probe: "quiet", lines: [] }] }], undefined, yes,
		{ side: () => ({ ...nodeSide(silent), probe: [yes] }) })[0]
	const missing = (f) => f.length === 1 && f[0].includes(UNSEEN)
	const moved = sideFrom(silent, "/other")
	const controls = [
		...clockControls(),
		{ name: "--many names a tree file even with a fresh trace", ok: loaded.faults.length === 1 && loaded.faults[0].faults.includes(loadedWords("install.mjs")), got: JSON.stringify(loaded.faults) },
		{ name: "a previous step cannot prove the next one", ok: missing(stale.faults) && stale.mute[0]?.startsWith("step 2 "), got: JSON.stringify(stale.faults) },
		{ name: "a probe needs its own trace", ok: missing(probe.faults) && probe.mute[0]?.includes(probeFile), got: JSON.stringify(probe.faults) },
		{ name: "--many refuses a sampled line with no Node, even on identical answers", ok: !real.faults.length && missing(absent.faults[0]?.faults ?? []), got: JSON.stringify([real.faults, absent.faults]) },
		{ name: "--many samples and counts only the final pair", ok: replayed.lines === 1 && replayed.proven === 1, got: `${replayed.lines} lines, ${replayed.proven} sampled` },
		{ name: "a missing trace cannot be replayed for a minute turning", ok: rows.forced === 1 && !rows.looked && !rows.replays && missing(rows[0].faults) && clock.looked === 1 && !clock.replays,
			got: `${rows.forced} forced, ${rows.looked}/${clock.looked} looked, ${rows.replays} replays, ${rows[0].faults}` },
		{ name: "moving the Node entry replaces even a tool's own command line", ok: !moved.line && moved.cmd[1] === "/other/quiet.mjs", got: String(moved.line) },
		{ name: "an observation is counted separately and needs no trace", ok: rows[0].out[4]?.body === "observed" && [rows[0], absent, real].every((r) => r.observed === 1 && r.commands === 1), got: `${rows[0].observed}, ${absent.observed}, ${real.observed}` },
	]
	const k = kit()
	try {
		const forbidden = ["args", "probe", "wrap", "bytes", "pipe", "unproven", "under", "person", "record", "kept", "runsTool", "do", "then", "gone", "of"]
		const commands = ["node ../install.mjs --check", "cat R.md && node ../install.mjs", "cat R.md; node x", "cat $(node x)", "cat R.md\nnode x", "echo $@", "echo $*", "echo ${@}", "echo ${*}"]
		for (const extra of [...forbidden.map((key) => ({ [key]: false })), ...commands.map((observe) => ({ observe }))]) {
			let got = "accepted"
			try { play(k, { steps: [{ observe: "cat R.md", ...extra }] }, { cmd: ["/bin/false"] }) } catch (e) { got = e.message }
			controls.push({ name: `an observation refuses ${JSON.stringify(extra)}`, ok: got === "an observation cannot run a tool step", got })
		}
		const expected = { exits: [0, 0], errors: [/^$/, /^$/] }
		const stand = (more) => playStandin(yes, { ...silent, standin: [{ ...sc, says: [[], []], ...expected, ...more }] })[0].faults
		const correct = stand({})
		// No explicit exits: a correct first answer cannot cover a failing last step.
		const implicit = (last) => playStandin(yes, { ...silent, standin: [{
			steps: [["quiet"], { args: [], wrap: `exit ${last}` }], says: [[], []],
		}] })[0].faults
		const zero = implicit(0), nine = implicit(9)
		controls.push({ name: "stand-in expects zero on every step by default",
			ok: !zero.length && nine.length === 1 && nine[0] === "step 2: exit 9, wanted 0", got: JSON.stringify([zero, nine]) })
		for (const key of Object.keys(expected)) {
			const short = stand({ [key]: expected[key].slice(0, 1) })
			const wrong = stand({ [key]: key === "exits" ? [0, 7] : [/^$/, /missing/] })
			controls.push({ name: `stand-in checks the last value of ${key}`, ok: !correct.length && wrong.length === 1 && wrong[0].startsWith("step 2:"), got: JSON.stringify(wrong) })
			controls.push({ name: `stand-in needs as many ${key} as outputs`, ok: !correct.length && short.includes(`${key}: 1 for 2 steps`), got: JSON.stringify([correct, short]) })
		}
		// No tool opts in. An independent side cannot inherit a previous file, even a closed folder.
		const beside = (make) => play(k, { files: { "../old": "initial" }, steps: [{ do: (D) => make(dirname(D)) }] }, { cmd: [yes] })
		const left = beside((T) => {
			put(T, "old", "left")
			put(T, "status", "left")
			put(T, "under", "same")
			put(T, "kind", "same")
			chmodSync(join(T, "kind"), 0o644)
			put(T, "claude/a", "closed")
			chmodSync(join(T, "claude"), 0o500)
		})
		const clean = !existsSync(join(k.T, "claude"))
		const right = beside((T) => {
			put(T, "old", "right")
			put(T, "status", "right")
			mkdirSync(join(T, "under"))
			// Same body as snapshot's regular file, so only the kind distinguishes them.
			symlinkSync("644\nsame", join(T, "kind"))
		})
		const faults = compare(left, right)
		for (const name of ["old", "status", "under", "kind", "claude"]) controls.push({
			name: `the judge sees the neighbour ${name}`, ok: (name !== "claude" || clean) && faults.some((f) => f.startsWith(`file ~/${name}:`)), got: JSON.stringify(faults),
		})
		const still = beside(() => {})
		// Check the words independently of the detection of a missing file.
		const gone = { ...still, files: [...still.files, { name: "~/old", kind: "gone", body: "" }] }
		const words = [...compare(still, gone), ...compare(gone, still)]
		controls.push({ name: "the judge says which side took a neighbour away",
			ok: words.length === 2 && words[0] === "file ~/old: only the program takes it away" && words[1] === "file ~/old: only Node takes it away",
			got: JSON.stringify(words) })
		const dated = (ago) => beside((T) => put(T, "dated", new Date(Date.now() - ago).toISOString()))
		const folder = (mode) => beside((T) => mkdirSync(join(T, "dir"), { mode }))
		const odd = beside((T) => writeFileSync(Buffer.concat([Buffer.from(T + "/"), Buffer.from([0xff])]), "x"))
		const kept = readdirSync(k.T, "latin1").includes("\u00ff")
		for (const [name, diff, file] of [
			["taken away", compare(still, beside((T) => rmSync(join(T, "old")))), "old"],
			["whose folder's mode alone differs", compare(folder(0o700), folder(0o755)), "dir"],
			["whose text is a date", compare(dated(1000), dated(0)), "dated"],
			["whose name is no UTF-8", compare(still, odd), "\u00ff"],
		]) controls.push({ name: `the judge sees the neighbour ${name}`,
			ok: diff.length === 1 && diff[0].startsWith(`file ~/${file}:`) && !(file === "\u00ff" && kept), got: JSON.stringify({ diff, kept }) })
		// Two independent fixtures may have different commits, but neither reader writes to the one it is given.
		const gitRead = (cmd) => play(k, { files: { "../home/repo/.git/HEAD": "ref: refs/heads/main\n" },
			ignoreBeside: ["home/repo/.git"], steps: [["--agent", "app"]] },
			{ cmd: [yes], reads: () => true, twin: { cmd } }).twin
		const quiet = gitRead([yes]), wrote = gitRead(["/bin/sh", "-c", ': > "$HOME/repo/.git/left"', "read"])
		controls.push({ name: "a read cannot write in the fixture's .git",
			ok: !quiet.length && wrote.length === 1 && wrote[0] === "step 1 (--agent app), on the same project: the program's run changed it: file ~/home/repo/.git/left",
			got: JSON.stringify([quiet, wrote]) })
		// What a read takes away or writes over, by either side; what goes from HOME; a file's mode.
		const readBy = (cmd, twin) => play(k, { files: { "../home/kept": "a" }, steps: [["--agent", "app"]] }, { cmd, reads: () => true, twin: { cmd: twin } }).twin
		const sh = (text) => ["/bin/sh", "-c", text, "read"], said = (who) => `step 1 (--agent app), on the same project: ${who} changed it: file ~/home/kept`
		for (const [what, got, who] of [
			["the program writes over a neighbour", readBy([yes], sh('echo b > "$HOME/kept"')), "the program's run"],
			["the program takes a neighbour away", readBy([yes], sh('rm -f "$HOME/kept"')), "the program's run"],
			["Node's second run takes a neighbour away", readBy(sh('[ -e "$HOME/../one" ] && rm -f "$HOME/kept"; : > "$HOME/../one"'), [yes]), "Node's second run"],
		]) controls.push({ name: `during a read, ${what}: seen`, ok: got.length === 1 && got[0] === said(who), got: JSON.stringify(got) })
		// The stand-in's own clock in its record, on one line as a step's session writes it and on several as `record` does,
		// the second side always over 100 ms ahead of the first; then, on one line, what must still show.
		const rec = (ago, more = {}, { at = "home/.claude/sessions/9.json", form = JSON.stringify } = {}) =>
			beside((T) => put(T, at, form({ sessionId: "s", status: "idle", statusUpdatedAt: Date.now() - ago, ...more })))
		for (const [lines, form] of [["one line", JSON.stringify], ["several lines", (v) => v]]) {
			const two = [rec(300_000, {}, { form }), rec(299_900, {}, { form })], clocks = compare(...two)
			const [a, b] = two.map((run) => run.files.map((p) => /"statusUpdatedAt": ?(\d{13})/.exec(p.body)?.[1]).find(Boolean))
			controls.push({ name: `a stand-in's own clock in its record, on ${lines}, is no difference`, ok: !clocks.length && a > 0 && b > a, got: JSON.stringify({ a, b, clocks }) })
		}
		for (const [what, diff, file] of [
			["written over with the time it is now", compare(rec(300_000), rec(0)), "home/.claude/sessions/9.json"],
			["whose status alone differs", compare(rec(300_000), rec(300_000, { status: "busy" })), "home/.claude/sessions/9.json"],
			["of the same words, in another file", compare(rec(300_000, {}, { at: "home/other.json" }), rec(299_900, {}, { at: "home/other.json" })), "home/other.json"],
		]) controls.push({ name: `the judge sees a session's record ${what}`, ok: diff.length === 1 && diff[0].startsWith(`file ~/${file}:`), got: JSON.stringify(diff) })
		const filed = (mode) => beside((T) => chmodSync(join(T, "old"), mode)), modes = compare(filed(0o600), filed(0o644))
		controls.push({ name: "the judge sees the neighbour whose own mode alone differs", ok: modes.length === 1 && modes[0].startsWith("file ~/old:"), got: JSON.stringify(modes) })
		// --many looks above the root between its two sides: one run done, one to come.
		let ran = 0
		const looks = []
		playMany(yes, { ...silent, mixed: () => ({ ...sc, steps: [{ do: () => { ran++ } }, ...sc.steps] }) }, 1, 1, (T, pair, world) => { pair((where) => looks.push(where ? ran : `between ${ran}`)); return judged(T, pair, world) })
		controls.push({ name: "--many looks above the root at each step and between its two sides", ok: looks.join() === "0,1,1,between 1,1,2,2", got: JSON.stringify(looks) })
		// Only an age differs. Between-side looks flank a separate look before the replay.
		const boundaries = []
		// The timeout message printed as data must not disable an ordinary age replay.
		const age = { ...sc, files: { "quiet.mjs": `console.log("${LATE} 1 min ago")` }, steps: [["quiet"]] }
		const turned = playScenarios(yes, { ...speaking, portLine: () => () => ["/bin/echo", LATE, "2 min ago"] }, [age], undefined, yes,
			{ minuteTurn: true, judge: (_, pair) => pair((where) => boundaries.push(where ?? "between")) })
		controls.push({ name: "a look before the minute replay", ok: turned.replays === 1 &&
			boundaries.join() === "step,between,step,between,step,between,step", got: JSON.stringify(boundaries) })
		const term = { signal: "SIGTERM" }, late = { ...term, error: { code: "ETIMEDOUT" } }
		controls.push({ name: "the judge names its own timeout and leaves a real signal alone",
			ok: exitOf(term) === "SIGTERM" && exitOf(late) === "no answer in 15 s, ended by the judge" &&
				exitOf(late, "0") === exitOf(late), got: JSON.stringify([exitOf(term), exitOf(late), exitOf(late, "0")]) })
		for (const more of [{}, { person: true }]) {
			const cut = play(k, { steps: [{ args: ["3"], ...more }] }, { cmd: ["/bin/sleep"], patience: 200 }), both = compare(cut, cut)
			controls.push({ name: `a step${more.person ? " of a person" : ""} cut by the judge says so, and on both sides it is a fault`,
				ok: cut.out[0].body === LATE && both.length === 1 && both[0].endsWith("on both sides: nothing was compared"), got: JSON.stringify([cut.out[0].body, both]) })
		}
		// The right code is never red here on a slow PC; the wrong one writes 0.4 s after the cut.
		play(k, { steps: [{ args: ["-c", 'sleep 0.6; : > "$H/late"'], person: true }] }, { cmd: ["/bin/sh"], patience: 200 })
		pause(1000)
		controls.push({ name: "what a shell started ends with the step the judge cuts", ok: !existsSync(join(k.H, "late")), got: "it wrote after its step" })
		const slow = { cmd: ["/bin/sleep", "3"], patience: 200 }
		const rows = playScenarios(yes, silent, [{ ...sc, steps: [[]] }], undefined, yes,
			{ minuteTurn: true, side: () => ({ ...nodeSide(silent), line: () => slow.cmd, patience: slow.patience }) })
		const first = rows[0]
		controls.push({ name: "a cut on Node comes before missing evidence and cannot be replayed for age",
			ok: first.cut?.includes(LATE) && first.faults[0] === first.cut && first.faults[1] === first.mute[0] &&
				first.mute.length === 1 && !rows.looked && !rows.replays, got: JSON.stringify(first.faults) })
		const reread = play(k, { steps: [[]] }, { cmd: [yes], reads: () => true, twin: slow })
		const faultsAgain = compare(reread, play(k, { steps: [[]] }, { cmd: [yes] }))
		controls.push({ name: "a cut in a second read survives identical primary exits",
			ok: faultsAgain[0]?.includes("program rereading") && faultsAgain[0].includes(LATE), got: JSON.stringify(faultsAgain) })
		// Two different parents in a single try. The first is gone by the last look.
		const outer = join(k.scratch, ".git"), inner = join(k.scratch, "nested/.git"), seen = newWorld()
		mkdirSync(join(k.scratch, "nested/base"), { recursive: true })
		writeFileSync(outer, "")
		judged(join(k.scratch, "nested/base"), (look) => {
			if (seen.replays) return { faults: [] }
			rmSync(outer)
			writeFileSync(inner, "")
			look()
			rmSync(inner)
			return { faults: ["one", "two"] }
		}, seen)
		controls.push({ name: "one discarded try retains both parents and both faults",
			ok: seen.gits.has(outer) && seen.gits.has(inner) && seen.hid[0]?.path === outer &&
				seen.hid[0].faults.join() === "one,two" && saidWorld(seen).includes("DIFFERED (2 faults)"), got: saidWorld(seen) })
		const alone = play(k, { steps: [["3"]] }, { cmd: ["/bin/sleep"], patience: 200, port: true })
		const half = incomplete({ cuts: [], mute: [] }, alone, [])
		controls.push({ name: "a cut of the program alone is noted and leaves the pair incomplete",
			ok: alone.cuts.join() === "step 1" && !!half?.cut?.endsWith("on the program side"), got: JSON.stringify([alone.cuts, half]) })
		for (const perm of [0o600, 0o400]) {
			const shut = beside((T) => {
				for (const dir of ["p/shut", "home/shut", "shut"]) {
					put(T, dir + "/child", "hidden")
					chmodSync(join(T, dir), perm)
				}
			})
			const next = beside(() => {})
			const names = compare(next, shut)
			const again = compare(next, beside(() => {}))
			for (const dir of ["shut", "~/home/shut", "~/shut"]) controls.push({
				name: `a directory without search permission (${perm.toString(8)}) at ${dir} names its child and leaves the next run clean`,
				ok: !again.length && names.some((f) => f.startsWith(`file ${dir}/child: only the program leaves it`)),
				got: JSON.stringify({ names, again }),
			})
		}
	} finally { k.close() }
	return controls
}

// ── mutants of the Rust source ───────────────────────────────────────────────────────────────────────────────────────
// [{ name, tool, file, find, replace, case }]: `tool` "comm" when none; `file` from the repo's root (toolbox/src/...), `find`
// there exactly once, `case` a part of the name of a scenario that must redden (or "standin: <part>", "check: <part>" for one
// of the tool's checks, "panic" for the planted panic, "source" for the source's gates).
export function playMutants(mutants, tools) {
	const k = kit()
	try {
		const previous = standinSaid
		return mutants.map((m, i) => { try {
			const dir = join(k.T, `mutant-${i}`)
			cpSync(CRATE, dir, { recursive: true, filter: (p) => !p.startsWith(join(CRATE, "target")) })
			const f = join(dir, m.file.replace(/^toolbox\//, "")), t = readFileSync(f, "utf8"), found = t.split(m.find).length - 1
			if (found !== 1) return { ...m, no: `its find matches ${found} times` }
			writeFileSync(f, t.replace(m.find, () => m.replace))
			if (m.case === "source") return { ...m, red: sourceFaults(crate(dir)) }
			const tool = tools.find((t) => t.word === (m.tool ?? "comm"))
			if (!tool) return { ...m, no: `no tool '${m.tool}'` }
			if (m.case === "panic") return { ...m, red: playPanic(tool, dir) }
			const standin = m.case.startsWith("standin: ")
			const own = m.case.startsWith("check: ") ? (tool.checks ?? []).filter((c) => c.name.includes(m.case.slice(7))) : []
			// A tool whose terminal needs the test build must run the mutant there too, even for a check.
			const probing = !standin && (tool.testOnly || own.some((c) => c.probe) || probes(tool.scenarios.filter((s) => s.name.includes(m.case))))
			const r = build(dir, "pipe", standin || probing ? { features: ["standin-host"] } : {})
			if (r.status !== 0) return { ...m, no: `it does not build: ${String(r.stderr || r.error).split("\n").filter((l) => l.startsWith("error"))[0]}` }
			const bin = join(k.T, `bin-${i}`, "toolbox") // reopen records the executable name in a timer
			mkdirSync(dirname(bin))
			copyFileSync(binaryIn(dir), bin); chmodSync(bin, 0o755)
			rmSync(dir, { recursive: true, force: true })
			// Even a broken --print must never send a test-only command to the intact binary.
			useStandin(bin)
			const rows = standin ? playStandin(bin, tool).filter((s) => s.name.includes(m.case.slice(9)))
				// `check: ` opens a tool's own check, and a scenario's name too (usage): the checks first, else the scenarios
				: own.length ? own.map((c) => ({ name: c.name, faults: playCheck(bin, c) }))
				: playScenarios(bin, tool, tool.scenarios.filter((s) => s.name.includes(m.case)), undefined, bin)
			// Only an explicitly expected hang can convict on a timeout. A later Node cut still invalidates the run.
			const stopped = rows.find((row) => row.cut && !(m.hangs === true && row.cut.endsWith("on the program side")))
			if (stopped) {
				rmSync(bin, { force: true })
				return { ...m, no: stopped.cut, world: rows.world }
			}
			rmSync(bin, { force: true })   // /tmp is memory
			// Missing evidence on the reference side cannot convict a mutant.
			const unproved = rows.find((row) => row.tree?.length || row.mute?.length || row.missing?.length)
			if (unproved) return { ...m, no: unproved.mute?.[0] ?? unproved.missing?.[0] ?? loadedWords(unproved.tree[0]) }   // every mutant would "redden" for that
			if (!rows.length) return { ...m, no: `no scenario of '${m.case}'` }
			const red = rows.filter((row) => row.faults.length && !row.world).map((row) => `[${row.name}] ${row.faults[0]}`)
			if (!red.length && rows.some((row) => row.world)) return { ...m, no: "the world has a .git above the root: not judged" }
			return { ...m, red, world: rows.world }
		} catch (e) {
			// Even a step that throws a non-Error owes a verdict. Keep the next mutant independent.
			let why = "unknown error"
			try { why = String(e?.message ?? e) } catch {}
			return { ...m, no: `the judge stopped: ${why}` }
		} finally { useStandin(previous) } })
	} finally { k.close() }
}


export function unbuilt(bin, print = printOf()) {
	const how = "build it: node toolbox/build.mjs"
	if (!existsSync(bin)) return `no binary at ${bin} - ${how}`
	const said = String(spawnSync(bin, ["--print"], { encoding: "utf8", timeout: 5000 }).stdout).trim()
	return said === print ? null : `the binary's print is '${said}', the source's '${print}' - ${how}`
}

