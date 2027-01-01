/**
 * Claude Toolbox PORT JUDGE, the part every tool shares: a throwaway project, stand-in sessions, one scenario played with Node
 * then with the program, times and ids replaced, what differs said by name; the controls, the source's gates, the mutants.
 * A tool's scenarios live in test/port/<tool>.mjs, which exports `tool`; test/port-agree.mjs is the command line.
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, cpSync, lstatSync, copyFileSync, readlinkSync, symlinkSync, chmodSync, utimesSync, realpathSync } from "node:fs"
import { join, dirname } from "node:path"
import { spawnSync, spawn, execFileSync } from "node:child_process"
import { tmpdir } from "node:os"
import { fileURLToPath, pathToFileURL } from "node:url"
import { HERE as CRATE, binaryIn, printOf, sourcesOf, build } from "../../toolbox/build.mjs"

export { CRATE, binaryIn, printOf, build }
export const PKG = dirname(dirname(dirname(fileURLToPath(import.meta.url))))

// ── what differs on purpose ──────────────────────────────────────────────────────────────────────────────────────────
// Applied to BOTH sides' bytes. Each entry is one thing and its reason; nothing else is smoothed.
export const NAMED = [
	{
		name: "the words for a broken JSON",
		why: "V8's sentence for a parse error (position, snippet) is its own; the program says `it is not valid JSON`",
		apply: (t) => t.replace(/(cannot be used: )(?:it is not valid JSON|(?:Unexpected|Expected|Unterminated|Bad |No number|Exponent part|Unable)[\s\S]*?|[\s\S]{0,300}?is not valid JSON[\s\S]*?)(?=\. No mail is|\n|"\}|$)/g, "$1<why>"),
	},
]
/** A failure nobody catches (init, `comm <a name every object answers to> -x`): Node prints its stack, the program one line. */
export const STACK = /\n {4}at /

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
	for (const [rel, v] of [...Object.entries(sc.files ?? {})]) {
		const p = join(D, rel)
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
function looseSession(D, cwd, env) {
	const shell = join(dirname(D), "claude")
	if (!existsSync(shell)) symlinkSync("/bin/sh", shell)
	const pid = Number(spawnSync("/bin/sh", ["-c", '"$0" -c "sleep 60; :" claude </dev/null >/dev/null 2>&1 & echo $!', shell], { cwd, env, encoding: "utf8" }).stdout)
	if (!pid) throw new Error("a stand-in session did not start")
	for (let i = 0; i < 2000 && !readFileSync(`/proc/${pid}/cmdline`, "utf8").startsWith(shell); i++) spawnSync("/bin/sleep", ["0.005"])
	return { pid, stdin: { destroy() {} }, kill: () => { try { process.kill(pid, "SIGKILL") } catch {} } }
}
/** `{ in: folder, argv, argv0, env, record, loose }`: a dash that waits on its stdin, so nothing to kill but itself. */
export function startSessions(D, H, list = [], env) {
	return list.map((s) => {
		const e = { ...env, ...(s.env ?? {}) }
		for (const [k, v] of Object.entries(e)) if (v === null) delete e[k]; else e[k] = v.replaceAll("$H", H).replaceAll("$D", D)
		if (s.loose) {
			const child = looseSession(D, join(D, s.in ?? "."), e)
			s.record?.(H, child.pid, tickOf(child.pid))
			return child
		}
		const child = spawn("/bin/sh", ["-c", "read x", ...(s.argv ?? [])], { argv0: s.argv0 ?? "claude", cwd: join(D, s.in ?? "."), env: e, stdio: ["pipe", "ignore", "ignore"] })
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
 *    under: n, record: {...}   run under n stand-in sessions, each with this record (without `record`, none)
 *    person: true              run with no session above it at all (its parent is gone before it starts); with `under`,
 *                              none above the stand-ins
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
/** [program, args] of a step: the command itself, or it under stand-in sessions, or under none. */
function wrapped(k, s, argv) {
	const outer = (all) => s.person ? ["/bin/sh", ["-c", PERSON, join(k.T, "status"), ...all]] : [all[0], all.slice(1)]
	if (!s.under) return outer(argv)
	const shell = join(k.T, "claude")
	if (!existsSync(shell)) symlinkSync("/bin/sh", shell)
	const rest = s.record ? JSON.stringify({ sessionId: "s", status: "idle", statusUpdatedAt: Date.now() - 300_000, ...s.record }).slice(1) : ""
	let all = argv
	for (let i = 0; i < Number(s.under); i++) all = [shell, "-c", UNDER, "claude", join(k.T, "under"), rest, ...all]
	return outer(all)
}

// ── one side ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function snapshot(D) {
	const parts = []
	const walk = (p, rel) => {
		const st = lstatSync(p)
		const name = rel.toString("latin1"), perm = (st.mode & 0o7777).toString(8)
		if (st.isSymbolicLink()) parts.push({ name, kind: "link", body: readlinkSync(p, "latin1") })
		else if (st.isDirectory()) {
			if (name) parts.push({ name, kind: "folder", body: perm })
			let names
			try { names = readdirSync(p, { encoding: "buffer" }).sort(Buffer.compare) } catch { return void parts.push({ name: `${name}/?`, kind: "shut", body: "" }) }
			for (const n of names) walk(Buffer.concat([p, Buffer.from("/"), n]), name ? Buffer.concat([rel, Buffer.from("/"), n]) : n)
		} else if (st.isFile()) {
			let body
			try { body = readFileSync(p, "latin1") } catch { body = "(shut)" }
			parts.push({ name, kind: "file", body: `${perm}\n${body}` })
		} else parts.push({ name, kind: "other", body: perm })
	}
	walk(Buffer.from(D), Buffer.from(""))
	return parts
}
export const removeAll = (T) => {
	if (!existsSync(T)) return
	const open = (p) => { try { const st = lstatSync(p); if (!st.isDirectory()) return; chmodSync(p, 0o755); for (const n of readdirSync(p)) open(join(p, n)) } catch {} }
	open(T)
	rmSync(T, { recursive: true, force: true })
}

/** Run a scenario on one side. `side`: { cmd: [program, ...first arguments], env }. */
export function play(k, sc, side) {
	const { D, H } = k
	removeAll(D); removeAll(H)
	mkdirSync(H, { recursive: true })
	const umask = process.umask(sc.umask ?? 0o002)
	let children = []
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
		const here = (v) => v.replaceAll("$D", D).replaceAll("$H", H).replaceAll("$BOOT", boot).replace(/\$([PT])(\d)/g, (all, kind, i) => (kind === "P" ? pids : ticks)[Number(i)] ?? all)
		const out = []
		for (const [i, step] of (sc.steps ?? []).entries()) {
			const s = Array.isArray(step) ? { args: step } : step
			if (s.do) { s.do(D, { H, pids, ticks, boot }); continue }
			const args = s.probe ? [s.probe] : s.args.map(here), cwd = join(D, s.in ?? ".")
			mkdirSync(cwd, { recursive: true })
			// a value that is exactly "$P0" or "$T0" is that number
			const number = (line) => here(line.replace(/"\$([PT])(\d)"/g, (all, kind, i) => (kind === "P" ? pids : ticks)[Number(i)] ?? all))
			const input = s.probe ? s.lines.map((l) => `${number(JSON.stringify(l))}\n`).join("") : s.stdin === undefined ? "" : typeof s.stdin === "string" ? here(s.stdin) : here(JSON.stringify(s.stdin))
			const more = Object.fromEntries(Object.entries(s.env ?? {}).map(([key, v]) => [key, v === null ? undefined : here(v)]))
			const opts = { cwd, env: { ...env, ...more, ...side.env }, input, timeout: 15_000, maxBuffer: 64 << 20 }
			const [program, ...first] = s.probe ? side.probe : side.cmd
			let r, status
			if (s.bytes) {
				// a folder whose name is not UTF-8 cannot be a `cwd` string: a shell goes into it
				r = spawnSync("/bin/sh", ["-c", 'd=$(printf "$0"); mkdir -p "$d" && cd "$d" && exec "$@"', s.bytes, program, ...first, ...args], opts)
				status = String(r.status ?? r.signal ?? r.error?.code)
			} else if (s.pipe) {
				const file = join(k.T, "status")
				r = spawnSync("/bin/sh", ["-c", '{ "$@"; echo $? > "$0"; } | head -c 1', file, program, ...first, ...args], opts)
				status = readFileSync(file, "utf8").trim()
			} else {
				const [run, rest] = wrapped(k, s, [program, ...first, ...args])
				rmSync(join(k.T, "status"), { force: true })
				r = spawnSync(run, rest, opts)
				status = s.person ? readFileSync(join(k.T, "status"), "utf8").trim() : String(r.status ?? r.signal ?? r.error?.code)
				if (s.person && status === "97") throw new Error("a step for a person ran under a session")
				if (existsSync(join(k.T, "under"))) {
					for (const line of readFileSync(join(k.T, "under"), "utf8").trim().split("\n")) { const [pid, tick] = line.split(" "); pids.push(Number(pid)); ticks.push(tick) }
					rmSync(join(k.T, "under"))
				}
			}
			const label = `step ${i + 1} (${s.probe ? `probe ${s.probe}` : args.join(" ").slice(0, 60)})`
			out.push({ name: `${label} exit`, kind: "exit", body: status })
			out.push({ name: `${label} stdout`, kind: "stdout", body: (r.stdout ?? Buffer.from("")).toString("latin1") })
			out.push({ name: `${label} stderr`, kind: "stderr", body: (r.stderr ?? Buffer.from("")).toString("latin1") })
		}
		return { out, files: snapshot(D), pids, ticks, t0, t1: Date.now(), tz: env.TZ }
	} finally { stop(children); process.umask(umask) }
}

/** Times and random ids out: ids by rank of appearance, so that two messages swapped still show. A stamp or a start tick
 *  has no rank: two of them are equal or not by a millisecond's chance. */
export function normalized(run, own = (t) => t) {
	const ranks = { ID: new Map() }
	const rank = (kind, v) => { if (!ranks[kind].has(v)) ranks[kind].set(v, ranks[kind].size + 1); return `<${kind}${ranks[kind].get(v)}>` }
	const near = (ms) => ms >= run.t0 - 5000 && ms <= run.t1 + 5000
	// the times of day the run went through, in its zone
	let zone = run.tz ? run.tz.replace(/^:/, "") : run.tz === "" ? "UTC" : undefined
	try { new Intl.DateTimeFormat("en-GB", { timeZone: zone }) } catch { zone = zone === "JST-9" ? "Asia/Tokyo" : "UTC" }
	const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
	const minutes = new Set()
	for (let t = run.t0 - 60_000; t <= run.t1 + 60_000; t += 20_000) minutes.add(clock.format(t))
	const smooth = (text) => {
		// `own`: what one tool smooths of its own (test/port/<tool>.mjs `smooth`)
		let t = own(text)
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
	return [...run.out, ...run.files].map((p) => ({ ...p, name: p.kind === "exit" || p.kind === "stdout" || p.kind === "stderr" ? p.name : smooth(p.name), body: smooth(p.body) }))
}

export const clip = (s) => JSON.stringify(s.length > 400 ? `${s.slice(0, 400)}…` : s)
/** Where two texts first differ, with what comes before. */
const differ = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; const from = Math.max(0, i - 80); return `from char ${i}: node ${clip(a.slice(from, i + 200))} · toolbox ${clip(b.slice(from, i + 200))}` }

/** The faults of one scenario: what differs, by name. */
export function compare(node, port, own) {
	const a = normalized(node, own), b = normalized(port, own), faults = []
	const key = (p) => p.kind === "exit" || p.kind === "stdout" || p.kind === "stderr" ? p.name : `file ${p.name}`
	const theirs = new Map(b.map((p) => [key(p), p]))
	for (const p of a) {
		const q = theirs.get(key(p))
		theirs.delete(key(p))
		if (!q) { faults.push(`${key(p)}: only Node leaves it (${clip(p.body)})`); continue }
		if (p.kind === "stderr" && STACK.test(p.body)) { if (!q.body) faults.push(`${key(p)}: Node dies with a stack, the program says nothing`); continue }
		if (p.kind !== q.kind || p.body !== q.body) faults.push(`${key(p)}: ${p.kind !== q.kind ? `${p.kind} / ${q.kind}` : differ(p.body, q.body)}`)
	}
	for (const [name, q] of theirs) faults.push(`${name}: only the program leaves it (${clip(q.body)})`)
	return faults
}

function kit() {
	const T = realpathSync(mkdtempSync(join(tmpdir(), "comm-port-agree-")))
	return { T, D: join(T, "p"), H: join(T, "home"), close: () => removeAll(T) }
}
const nodeSide = (tool) => ({ cmd: [process.execPath, join(PKG, "bin", tool.script)], probe: [process.execPath, join(PKG, "test", "port", "probe.mjs"), tool.script], env: {} })
const portSide = (tool, bin, testbin = testBuild()) => ({ cmd: [bin, tool.word], probe: [testbin, tool.word, "probe"], env: { TOOLBOX_BIN: join(PKG, "bin") } })
export const testBuild = () => binaryIn(CRATE, "target/standin")
export const probes = (list) => list.some((sc) => (sc.steps ?? []).some((s) => s.probe))

/** `tool`: what test/port/<tool>.mjs exports. */
export function playScenarios(bin, tool, list = tool.scenarios, keep, testbin = testBuild()) {
	const k = kit(), rows = []
	try {
		for (const sc of list) {
			const node = play(k, sc, nodeSide(tool)), port = play(k, sc, portSide(tool, bin, testbin))
			rows.push({ name: sc.name, faults: compare(node, port, tool.smooth), commands: node.out.length / 3 })
			keep?.(sc, node)
		}
		return rows
	} finally { k.close() }
}

// ── coverage: the blocks of the tool's own Node source that no scenario ran ──────────────────────────────────────────
/** `sources`: names under bin/. Node writes one file a process in `dir` (NODE_V8_COVERAGE); each is painted (the innermost
 *  range wins), joined, and removed: /tmp is memory. Offsets are UTF-16 units, a JavaScript string's own. */
function covering(sources) {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "port-cover-")))
	const texts = new Map(sources.map((f) => [pathToFileURL(join(PKG, "bin", f)).href, { file: f, text: readFileSync(join(PKG, "bin", f), "utf8") }]))
	const ran = new Map()   // scenario -> url -> Uint8Array
	return {
		env: { NODE_V8_COVERAGE: dir },
		take(name) {
			const mine = ran.get(name) ?? new Map([...texts].map(([u, t]) => [u, new Uint8Array(t.text.length)]))
			ran.set(name, mine)
			for (const f of readdirSync(dir)) {
				for (const script of JSON.parse(readFileSync(join(dir, f), "utf8")).result) {
					const t = texts.get(script.url)
					if (!t) continue
					const paint = new Uint8Array(t.text.length)
					const ranges = script.functions.flatMap((fn) => fn.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset)
					for (const r of ranges) paint.fill(r.count > 0 ? 1 : 0, r.startOffset, r.endOffset)
					const into = mine.get(script.url)
					for (let i = 0; i < paint.length; i++) into[i] |= paint[i]
				}
				rmSync(join(dir, f))
			}
		},
		/** Each block never run, `without` one scenario: [{ at: "file:line", text }]. */
		missed(without) {
			return [...texts].flatMap(([url, { file, text }]) => {
				const all = new Uint8Array(text.length)
				for (const [name, mine] of ran) if (name !== without) { const m = mine.get(url); for (let i = 0; i < all.length; i++) all[i] |= m[i] }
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

/** The scenarios of `tool` played with Node alone: the blocks of its source none ran, and the control - without the scenario
 *  `tool.coverControl` at least one more block is missed. */
export function playCoverage(tool, list = tool.scenarios) {
	const k = kit(), cover = covering(tool.sources ?? [tool.script])
	try {
		for (const sc of list) {
			const side = nodeSide(tool)
			play(k, sc, { ...side, env: { ...side.env, ...cover.env } })
			cover.take(sc.name)
		}
		const missed = cover.missed(), less = tool.coverControl ? cover.missed(tool.coverControl) : missed
		const appeared = less.filter((b) => !missed.some((a) => a.at === b.at && a.text === b.text))
		return { missed, control: { name: tool.coverControl, appeared } }
	} finally { cover.close(); k.close() }
}

// ── the controls: a program that swaps a word, one that leaves a file undone, one that exits 1: each red, by what differs ──
export function playControls(bin, tool) {
	const k = kit()
	try {
		return (tool.controls ?? []).map((c) => {
			const list = tool.scenarios.filter((s) => s.name === c.scenario)
			// both binaries are stood in for: the command line's, and the test build's, which answers a probe
			const over = (name, real) => { const p = join(k.T, name); writeFileSync(p, `#!/bin/sh\nREAL='${real}'\n${c.body}\n`, { mode: 0o755 }); return p }
			const [row] = playScenarios(over("control", bin), tool, list, undefined, over("control-test", testBuild()))
			return { ...c, ok: !!row?.faults.some((f) => c.red.test(f)), faults: row?.faults ?? [] }
		})
	} finally { k.close() }
}

// ── the stand-in host: expected answers written by hand ──────────────────────────────────────────────────────────────
export function playStandin(bin, tool) {
	const k = kit()
	try {
		return (tool.standin ?? []).map((sc) => {
			const run = play(k, sc, { cmd: [bin, tool.word], probe: [bin, tool.word, "probe"], env: { GIZMO_HOME: join(k.H, "g"), TOOLBOX_BIN: join(PKG, "bin") } })
			const outs = normalized(run).filter((p) => p.kind === "stdout").map((p) => Buffer.from(p.body, "latin1").toString("utf8"))
			const faults = sc.says.flatMap((wanted, i) => (wanted ?? []).filter((re) => !re.test(outs[i] ?? "")).map((re) => `step ${i + 1}: ${re} not in ${clip(outs[i] ?? "")}`))
			return { name: sc.name, faults }
		})
	} finally { k.close() }
}

// ── the source's own gates ───────────────────────────────────────────────────────────────────────────────────────────
const VENDOR = /claude|anthropic|codex|openai|gemini|\bopus\b|\bsonnet\b|\bhaiku\b|\bfable\b/i
/** The crate's files as { name: text }. */
export const crate = (dir = CRATE) => Object.fromEntries(sourcesOf(dir).map((f) => [f, readFileSync(join(dir, f), "utf8")]))
const code = (t) => t.replace(/\/\/[^\n]*/g, "").replace(/'(\\.|[^'\\])'/g, "' '").replace(/"(\\[\s\S]|[^"\\])*"/g, '""')
export function sourceFaults(files) {
	const rs = Object.entries(files).filter(([f]) => f.endsWith(".rs"))
	const packages = (String(files["Cargo.lock"]).match(/^\[\[package\]\]/gm) || []).length
	return [
		packages !== 1 && `${packages} packages in Cargo.lock, one wanted`,
		// no vendor's word outside the folder that knows vendors, and our own names in their one file
		...rs.filter(([f]) => !f.startsWith("src/host/") && f !== "src/names.rs").flatMap(([f, t]) => t.split("\n").flatMap((l, i) => VENDOR.test(l) ? [`a vendor's word in ${f}:${i + 1}: ${l.trim().slice(0, 80)}`] : [])),
		// `panic = "abort"` cannot be caught: nothing that can fail outside tests
		...rs.filter(([f]) => f !== "src/tests.rs").flatMap(([f, t]) => code(t).split("\n").flatMap((l, i) => /\.unwrap\(\)|\.expect\(|panic!|unreachable!|todo!|assert!\(|assert_eq!|[A-Za-z0-9_)\]?]\[|\.split_at\(|\.split_off\(/.test(l.replace(/debug_assert!/g, "")) ? [`what can panic in ${f}:${i + 1}: ${l.trim().slice(0, 80)}`] : [])),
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
		["a second package", sourceFaults({ ...files, "Cargo.lock": `${files["Cargo.lock"]}\n[[package]]\n` }), /2 packages/],
	].map(([name, faults, red]) => ({ name, ok: faults.some((f) => red.test(f)) }))
}


// ── the random mix: a tool's `mixed(rnd)` gives a project and its commands ───────────────────────────────────────────
export function playMany(bin, tool, n, seed) {
	const k = kit(), rnd = random(seed), faults = [], outcomes = new Set()
	let commands = 0
	try {
		for (let i = 0; i < n; i++) {
			const sc = tool.mixed(rnd), node = play(k, sc, nodeSide(tool)), port = play(k, sc, portSide(tool, bin)), f = compare(node, port, tool.smooth)
			if (f.length) faults.push({ project: i, faults: f.slice(0, 4) })
			for (let j = 0; j < node.out.length; j += 3) {
				commands++
				const verb = node.out[j].name.replace(/^step \d+ \(/, "").split(/[ )]/).slice(0, 1)[0]
				const first = (node.out[j + 1].body || node.out[j + 2].body).split("\n")[0].replace(/\d+/g, "N").replace(/'[^']*'/g, "'x'").replace(/\/tmp\/\S+/g, "P").slice(0, 90)
				outcomes.add(`${verb} ${node.out[j].body} ${first}`)
			}
		}
		return { seed, n, commands, outcomes: outcomes.size, faults }
	} finally { k.close() }
}

// ── mutants of the Rust source ───────────────────────────────────────────────────────────────────────────────────────
// [{ name, tool, file, find, replace, case }]: `tool` "comm" when none; `file` from the repo's root (toolbox/src/...), `find`
// there exactly once, `case` a part of the name of a scenario that must redden (or "standin: <part>", or "source" for the
// source's gates).
export function playMutants(mutants, tools) {
	const k = kit()
	try {
		return mutants.map((m, i) => {
			const dir = join(k.T, `mutant-${i}`)
			cpSync(CRATE, dir, { recursive: true, filter: (p) => !p.startsWith(join(CRATE, "target")) })
			const f = join(dir, m.file.replace(/^toolbox\//, "")), t = readFileSync(f, "utf8"), found = t.split(m.find).length - 1
			if (found !== 1) return { ...m, no: `its find matches ${found} times` }
			writeFileSync(f, t.replace(m.find, () => m.replace))
			if (m.case === "source") return { ...m, red: sourceFaults(crate(dir)) }
			const tool = tools.find((t) => t.word === (m.tool ?? "comm"))
			if (!tool) return { ...m, no: `no tool '${m.tool}'` }
			const standin = m.case.startsWith("standin: ")
			const probing = !standin && probes(tool.scenarios.filter((s) => s.name.includes(m.case)))
			const r = build(dir, "pipe", standin || probing ? { features: ["standin-host"] } : {})
			if (r.status !== 0) return { ...m, no: `it does not build: ${String(r.stderr || r.error).split("\n").filter((l) => l.startsWith("error"))[0]}` }
			const bin = join(k.T, `bin-${i}`)
			copyFileSync(binaryIn(dir), bin); chmodSync(bin, 0o755)
			rmSync(dir, { recursive: true, force: true })
			const rows = standin ? playStandin(bin, tool).filter((s) => s.name.includes(m.case.slice(9))) : playScenarios(bin, tool, tool.scenarios.filter((s) => s.name.includes(m.case)), undefined, probing ? bin : testBuild())
			rmSync(bin, { force: true })   // /tmp is memory
			if (!rows.length) return { ...m, no: `no scenario of '${m.case}'` }
			return { ...m, red: rows.filter((row) => row.faults.length).map((row) => `[${row.name}] ${row.faults[0]}`) }
		})
	} finally { k.close() }
}


export function unbuilt(bin, print = printOf()) {
	const how = "build it: node toolbox/build.mjs"
	if (!existsSync(bin)) return `no binary at ${bin} - ${how}`
	const said = String(spawnSync(bin, ["--print"], { encoding: "utf8", timeout: 5000 }).stdout).trim()
	return said === print ? null : `the binary's print is '${said}', the source's '${print}' - ${how}`
}

