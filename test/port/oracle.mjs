/**
 * Claude Toolbox PORT JUDGE, its Node side: a COMMIT, never the tree. The day bin/*.mjs are shims of the program, a judge
 * that reads the tree compares the program with itself and is green for ever, without a word.
 *
 * The commit's bin/, hook/ and install.mjs are taken out by `git archive` into a folder named by its hash, outside the tree,
 * and read again before use: a file changed, missing or added there is taken out of git again.
 * The judge does not play, and says why: no git; the commit absent; a file of that Node side is a shim or calls the program;
 * a Node tool of the tree differs from the commit (`--on-purpose`: it plays, against the commit, names them first and last,
 * and ends with 3 where it would have ended with 0); the cache or the tree cannot be read or written.
 * It plays and says it in one line: main's last commit on those three is not ORACLE; a file there that git does not track;
 * a tool gone from a tree that is switched.
 * That Node really ran the commit's files is not read here: core.mjs takes it from what Node LOADED, step by step.
 * To follow a Node tool changed on main: ORACLE below, moved to the commit of main that holds it.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, lstatSync, renameSync, rmSync, chmodSync, cpSync, realpathSync, symlinkSync, utimesSync, watch } from "node:fs"
import { join, dirname, resolve, isAbsolute } from "node:path"
import { spawnSync, spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { homedir, tmpdir } from "node:os"
import { fileURLToPath } from "node:url"

/** The one place: the last commit of main that touched bin/, hook/ or install.mjs. */
export const ORACLE = "2b8bd705e118785a8e76d6307a0112beb1b8918d"
const PARTS = ["bin", "hook", "install.mjs"]
const PKG = dirname(dirname(dirname(fileURLToPath(import.meta.url))))

export class Refused extends Error {}
const refuse = (why) => { throw new Refused(`✗ the judge does not play: ${why}`) }

/** git in `dir`, deaf to what a caller's git left in the environment; no replaced object, no line end changed. */
function git(dir, args, encoding = "utf8", more = {}) {
	const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))), ...more }
	const r = spawnSync("git", ["--no-replace-objects", "-c", "core.autocrlf=false", "-c", "core.eol=lf", "-C", dir, ...args], { env, encoding, maxBuffer: 64 << 20 })
	return { ok: r.status === 0, out: r.stdout, why: String(r.error?.message ?? r.stderr).trim().split("\n")[0] }
}
const stat = (p) => { try { return lstatSync(p) } catch { return null } }
/** What is no folder under `root`'s parts, as relative paths. */
function walk(root, rel) {
	const st = stat(join(root, rel))
	if (!st) return []
	if (!st.isDirectory()) return [rel]
	// removed meanwhile by another judge: nothing there
	try { return readdirSync(join(root, rel)).flatMap((n) => walk(root, `${rel}/${n}`)) } catch (e) { if (e.code === "ENOENT") return []; throw e }
}
const blobOf = (b) => createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex")
/** The files of the commit: Map path -> { sha, runs }. */
function listed(repo, commit) {
	const r = git(repo, ["ls-tree", "-r", "-z", "--full-tree", commit, "--", ...PARTS])
	if (!r.ok) refuse(`the commit ${commit} cannot be read in ${repo}: ${r.why}`)
	const want = new Map(r.out.split("\0").filter(Boolean).map((line) => { const [head, path] = line.split("\t"), [mode, , sha] = head.split(" "); return [path, { sha, runs: mode === "100755" }] }))
	if (!want.has("bin/comm.mjs")) refuse(`the commit ${commit} holds no bin/comm.mjs`)
	return want
}
/** Where `root` is not those files: [{ path, how: "changed" | "missing" | "added" }]; added ones are looked for under `tops`. */
function differs(root, want, tops = PARTS, skip = () => false) {
	const out = []
	for (const [path, { sha, runs }] of want) {
		const st = stat(join(root, path))
		if (!st) out.push({ path, how: "missing" })
		else if (!st.isFile() || !!(st.mode & 0o100) !== runs || blobOf(readFileSync(join(root, path))) !== sha) out.push({ path, how: "changed" })
	}
	for (const path of tops.flatMap((p) => walk(root, p))) if (!want.has(path) && !skip(path)) out.push({ path, how: "added" })
	return out
}

/** `mkdir -p`, one level at a time: Node's own recursive one turns for ever under a folder that answers "no such file" to a
 *  new one (`/proc`), and says nothing. */
const made = (p) => { if (!stat(p)) { made(dirname(p)); try { mkdirSync(p) } catch (e) { if (e.code !== "EEXIST") throw e } } }

/** The folder that holds the commit's files, as the commit has them. Made whole beside and renamed into place, then each
 *  file that is not the commit's is written beside and renamed over: another judge never meets half a folder or a file. */
function takenOut(repo, commit, base) {
	const dir = join(base, commit), want = listed(repo, commit)
	made(base)
	// what a judge killed mid-way left here, once it is older than a day: nobody's by then
	for (const n of readdirSync(base)) if (/^[0-9a-f]{40}\.new-|^\.part-/.test(n) && stat(join(base, n))?.mtimeMs < Date.now() - 86_400_000) rmSync(join(base, n), { recursive: true, force: true })
	if (!stat(dir)?.isDirectory()) {
		// a file or a link in the folder's place goes; a folder (another judge's, just renamed there) is not removed
		try { rmSync(dir, { force: true }) } catch (e) { if (e.code !== "ERR_FS_EISDIR") throw e }
		const beside = mkdtempSync(join(base, `${commit}.new-`))
		const parts = PARTS.filter((p) => [...want.keys()].some((f) => f === p || f.startsWith(`${p}/`)))
		const tar = git(repo, ["archive", "--format=tar", commit, ...parts], "buffer")
		if (!tar.ok) refuse(`git archive of ${commit} failed: ${tar.why}`)
		const x = spawnSync("tar", ["-x", "-C", beside], { input: tar.out, encoding: "utf8" })
		if (x.status !== 0) refuse(`tar cannot take ${commit} out: ${String(x.error?.message ?? x.stderr).trim()}`)
		try { renameSync(beside, dir) } catch (e) { rmSync(beside, { recursive: true, force: true }); if (!stat(dir)?.isDirectory()) throw e }
	}
	// the folder is ours alone: anything more at its root is added too
	const now = () => differs(dir, want, readdirSync(dir))
	// what was added goes first: a link or a file where a folder belongs is one
	for (const { path } of now().filter((w) => w.how === "added")) rmSync(join(dir, path), { recursive: true, force: true })
	// looked at again: what stood behind a link is gone with it
	const wrong = now()
	for (const { path } of wrong.filter((w) => w.how !== "added")) {
		const { sha, runs } = want.get(path), blob = git(repo, ["cat-file", "blob", sha], "buffer")
		if (!blob.ok) refuse(`git cannot give ${path} of ${commit}: ${blob.why}`)
		const part = join(base, `.part-${process.pid}`), to = join(dir, path)
		rmSync(part, { force: true })
		writeFileSync(part, blob.out)
		chmodSync(part, runs ? 0o755 : 0o644)
		mkdirSync(dirname(to), { recursive: true })
		if (stat(to)?.isDirectory()) rmSync(to, { recursive: true, force: true })
		renameSync(part, to)
	}
	const left = now()
	if (left.length) refuse(`${dir} is not the commit ${commit} even taken out again: ${left.map((w) => `${w.path} (${w.how})`).join(", ")}`)
	return { dir: realpathSync(dir), want, now }
}

/** A Node text without its comments, its strings and patterns as they are. Read through, not searched: a template inside a
 *  template, or a pattern that holds a quote or `/*`, would open what is not there and let the rest of the file pass. */
const uncommented = (t) => {
	const open = []          // one entry a `${` that is not closed yet: the braces opened inside it
	let out = "", i = 0, before = ""   // `before`: the last code that is no blank, to tell a pattern from a division
	const sticky = (re) => { re.lastIndex = i; return re.exec(t)?.[0] }
	const keep = (text) => { out += text; i += text.length }
	const template = () => { keep(sticky(/(?:\\[\s\S]|\$(?!\{)|[^`\\$])*/y)); if (t.startsWith("${", i)) { keep("${"); open.push(0); before = "{" } else { keep(t[i] ?? ""); before = "x" } }
	while (i < t.length) {
		const plain = sticky(/[^/"'`{}A-Za-z_$]+/y)
		if (plain) { keep(plain); before = plain.trimEnd().at(-1) ?? before; continue }
		const c = t[i], comment = c === "/" && sticky(/\/\/[^\n]*|\/\*[\s\S]*?\*\//y)
		if (comment) { out += " "; i += comment.length; continue }
		const pattern = c === "/" && /(^|[=(,:[!&|?{};+\-*%<>~^}]|\b(return|typeof|case|else|in|of|void|delete|do))$/.test(before) && sticky(/\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\//y)
		const whole = pattern || ((c === '"' || c === "'") && sticky(c === '"' ? /"(?:\\[\s\S]|[^"\\\n])*"/y : /'(?:\\[\s\S]|[^'\\\n])*'/y)) || sticky(/[A-Za-z_$][\w$]*/y)
		if (whole) { keep(whole); before = /^[A-Za-z_$]/.test(whole) ? whole : "x"; continue }
		if (c === "`") { keep(c); template(); continue }
		if (c === "}" && open.at(-1) === 0) { open.pop(); keep(c); template(); continue }
		if (open.length && (c === "{" || c === "}")) open[open.length - 1] += c === "{" ? 1 : -1
		keep(c)
		before = c
	}
	return out
}
/** What makes a Node file no specification of the program: it is a way to the program. Words, on the code alone. */
const CALLS = [
	[/\bexecve\b/, "is a shim: it becomes another program"],
	[/\b(from|import)\s*\(?\s*["'`]((file:|\/)|[^"'`\n]*port-oracle\/)/, "is a shim: it gives another file's functions"],
	[/TOOLBOX_|toolbox\/(target|build)|toolbox-(x86_64|aarch64)|[/"'`]toolbox(\\*["'`]|\s+(comm|hook)\b)/, "calls the program"],
]
const programFaults = (dir, files) => files.filter((f) => f.endsWith(".mjs")).flatMap((f) => {
	const raw = readFileSync(join(dir, f), "utf8")
	// most files hold none of the words, comments and all: those are not read through (it costs every run of the judge)
	if (!CALLS.some(([re]) => re.test(raw))) return []
	const text = uncommented(raw), hit = CALLS.find(([re]) => re.test(text))
	return hit ? [`${f} ${hit[1]}`] : []
})

/** A file that is a shim, and no Node tool any more: small, and a way to another file. */
export const isShim = (p) => { const st = stat(p); if (!st?.isFile() || st.size >= 3072) return false; const t = uncommented(readFileSync(p, "utf8")); return /\bexecve\(|export \* from "file:/.test(t) }
/** The tree's Node tools that are not the commit's, those that are shims by now, what git does not track there, and what is
 *  gone once the switch is made (bin/comm.mjs a shim, or no Node tool left): before it, a file gone is a change. */
function treeFaults(tree, want) {
	const switched = isShim(join(tree, "bin", "comm.mjs")) || ![...walk(tree, "bin"), ...walk(tree, "install.mjs")].some((f) => f.endsWith(".mjs"))
	const known = git(tree, ["ls-files", "-z", "--", ...PARTS])
	if (!known.ok) refuse(`git cannot list the files of ${tree}: ${known.why}`)
	const tracked = new Set(known.out.split("\0"))
	const changed = [], shims = [], loose = [], gone = []
	for (const { path, how } of differs(tree, want, PARTS, (p) => p.startsWith("hook/target/"))) {
		if (how === "missing" && switched) gone.push(path)
		// Node's side never comes from the tree: such a file cannot change what is compared
		else if (how === "added" && !tracked.has(path)) loose.push(path)
		else if (isShim(join(tree, path))) shims.push(path)
		else changed.push(`${path} (${how})`)
	}
	return { changed, shims, loose, gone }
}

/** The cache's place. A relative XDG_CACHE_HOME is ignored, as the XDG text says: it would lay the folder in the tree. */
const cacheDir = (env = process.env) => join(isAbsolute(env.XDG_CACHE_HOME ?? "") ? env.XDG_CACHE_HOME : join(homedir(), ".cache"), "claude-toolbox-oracle")
/** main's last commit on the three (origin's where there is no main here), or "". */
const onMain = (repo) => ["refs/heads/main", "refs/remotes/origin/main"].map((ref) => git(repo, ["log", "-1", "--format=%H", ref, "--", ...PARTS])).find((r) => r.ok && r.out.trim())?.out.trim() ?? ""
/** The Node side: { root, bin, said: [lines], again: [the lines to say last too], purpose, reread() }, or Refused.
 *  `repo` is the folder judged: its git, its Node tools. */
export function nodeOracle(more) {
	try { return asCommitted(more) } catch (e) {
		// the system's own errors (a folder shut, a disk full) are a sentence: nothing was compared
		if (e instanceof Refused || !e.code) throw e
		refuse(`the Node side cannot be read or written: ${e.message}`)
	}
}
const clean = new Set()
function asCommitted({ repo = PKG, commit = ORACLE, cache = cacheDir(), onPurpose = process.argv.includes("--on-purpose") } = {}) {
	const top = git(repo, ["rev-parse", "--show-toplevel"])
	if (!top.ok || realpathSync(top.out.trim()) !== realpathSync(repo)) refuse(`no git in ${repo} (${top.ok ? `it belongs to ${top.out.trim()}` : top.why}): the Node side is the commit ${commit}, which only git can give`)
	const { dir, want, now } = takenOut(repo, commit, resolve(cache))
	// the folder's files are the commit's by now (takenOut): one reading of them a commit and a run is enough
	const calls = clean.has(commit) ? [] : programFaults(dir, [...want.keys()])
	if (calls.length) refuse(`the Node side (commit ${commit}) is not Node's own, the program would be compared with itself:\n    ${calls.join("\n    ")}`)
	clean.add(commit)
	const { changed, shims, loose, gone } = treeFaults(repo, want), said = [], again = []
	const main = onMain(repo), short = commit.slice(0, 12)
	if (main && main !== commit) again.push(`· main's last commit on bin/, hook/, install.mjs is ${main.slice(0, 12)}, the judge's Node side is ${short} (ORACLE in test/port/oracle.mjs)`)
	let purpose = false
	if (changed.length) {
		if (!onPurpose) refuse(`the tree's Node tools are not those of ${short}, the judge's Node side:\n    ${changed.join("\n    ")}\n  Move ORACLE in test/port/oracle.mjs to the commit of main that holds them, or say --on-purpose`)
		purpose = true
		again.push(`· on purpose: the tree's Node tools are not those of ${short} (${changed.join(", ")}): the judge plays against the commit`)
	}
	said.push(...again)
	if (shims.length) said.push(`· ${shims.length} file(s) of the tree are shims of the program by now, not compared: ${shims.join(", ")}`)
	if (gone.length) said.push(`· ${gone.length} Node file(s) of the commit are gone from the tree: ${gone.join(", ")}`)
	if (loose.length) said.push(`· ${loose.length} file(s) that git does not track, not compared: ${loose.join(", ")}`)
	// the folder once more: Node's tools ran from it for minutes, and can write there
	const reread = () => { try { return now().map((w) => `${w.path} (${w.how})`) } catch (e) { return [e.message] } }
	return { root: dir, bin: join(dir, "bin"), said, again, purpose, reread }
}
let mine
/** This run's Node side, asked once. */
export const held = () => (mine ??= nodeOracle())
/** For a judge's neighbour (port-shim, hook-agree, whose suite also runs in copies with no git and no toolbox/: this file
 *  imports nothing of the repo at its head): where Node's files are taken. The tree's, its own Node files; once one of
 *  them is a shim or calls the program, the commit's. Asked on purpose: a tree that differs from the commit is why they are
 *  asked (a switched `install.mjs` is a big file that calls the program: a change, no shim). `more`: for its control. */
export function nodeRoot(tree, more) {
	const files = [...walk(tree, "bin"), ...walk(tree, "install.mjs")].filter((f) => f.endsWith(".mjs"))
	return files.some((f) => isShim(join(tree, f))) || programFaults(tree, files).length ? nodeOracle({ ...more, onPurpose: true }).root : tree
}

// ── no tool's judge may reach the tree's Node side by itself ─────────────────────────────────────────────────────────
const OF_TREE = /\bPKG\s*,\s*["'`](bin|hook|install\.mjs)\b|\$\{PKG\}\/(bin|hook|install\.mjs)|["'`]\.\.\/\.\.\/(bin|hook|install\.mjs)\b/
/** One folder up, for the judge's neighbours in test/. hook/ is not one of them there: that is the hook's own program. */
const OF_TREE_UP = /\bPKG\s*,\s*["'`](bin|install\.mjs)\b|\$\{PKG\}\/(bin|install\.mjs)|\b(from|import\()\s*["'`]\.\.\/(bin|install\.mjs)\b/
/** `files`: { name: text }, the name from test/port/. This file is the one that may. A help, by the words of a line: a path
 *  can be built in more ways than words see, and the proof is what Node loaded (core.mjs). */
export const gateFaults = (files) => Object.entries(files).filter(([f]) => f !== "oracle.mjs").flatMap(([f, t]) => t.split("\n").flatMap((l, i) => {
	const up = f.startsWith("../"), said = [`${join("test/port", f)}:${i + 1} takes Node's side from the tree, not from held() of oracle.mjs (the line gate, a help): ${l.trim().slice(0, 100)}`]
	return !up && OF_TREE.test(l) ? said : up && OF_TREE_UP.test(l) ? said : []
}))
export const judgeFiles = () => Object.fromEntries([...readdirSync(join(PKG, "test", "port")).filter((f) => f.endsWith("js")), "../port-shim.mjs", "../hook-agree.mjs"].map((f) => [f, readFileSync(join(PKG, "test", "port", f), "utf8")]))

// ── the controls: a repository of the commit's own files, then one thing moved at a time ─────────────────────────────
// A writer for the command line's control: it opens the FIFO only once that run reads its mutants, changes a file of the
// Node side's folder, then gives the list.
const WRITES = 'exec 3>"$1"; printf x >> "$2"; printf "[]" >&3'
export async function oracleControls() {
	const T = realpathSync(mkdtempSync(join(tmpdir(), "port-oracle-")))
	try {
		const repo = join(T, "repo"), cache = join(T, "cache"), from = held().root
		mkdirSync(repo)
		const { shimText } = await import("../port-shim.mjs")
		const plain = (to) => { for (const p of PARTS) if (stat(join(from, p))) cpSync(join(from, p), join(to, p), { recursive: true }) }
		plain(repo)
		const run = (...args) => {
			const r = git(repo, ["-c", "user.name=judge", "-c", "user.email=judge@example.invalid", "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args], "utf8", { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" })
			if (!r.ok) throw new Error(`the control's repository: git ${args[0]}: ${r.why}`)
			return r.out.trim()
		}
		const commit = () => { run("add", "-A"); run("commit", "-qm", "x"); return run("rev-parse", "HEAD") }
		/** "" when it plays, else the refusal's words. */
		const asked = (more) => { try { const o = nodeOracle({ repo, cache, onPurpose: false, ...more }); return { no: "", ...o, words: o.said.join("\n") } } catch (e) { if (!(e instanceof Refused)) throw e; return { no: e.message, words: "" } } }
		run("init", "-q", "-b", "main")
		const good = commit(), file = (rel) => join(repo, rel), text = (rel) => readFileSync(file(rel))
		const ask = () => asked({ commit: good })
		const rows = [], row = (name, ok, got) => rows.push({ name, ok: !!ok, got })
		/** `body` written over the tree's `rel` (null: the file gone) while `then` looks. */
		const moved = (rel, body, then) => {
			const was = stat(file(rel)) ? text(rel) : null
			if (body === null) rmSync(file(rel))
			else writeFileSync(file(rel), body)
			try { return then() } finally { if (was === null) rmSync(file(rel)); else writeFileSync(file(rel), was) }
		}
		const plus = (rel, more) => `${text(rel)}${more}`

		// ── the folder of the Node side ──
		const first = ask()
		row("the commit's own files are a Node side the judge plays", !first.no && !first.words, first.no || first.words)

		const kept = join(first.root ?? join(cache, good), "bin"), spoil = () => writeFileSync(join(kept, "comm.mjs"), Buffer.concat([readFileSync(join(kept, "comm.mjs")), Buffer.from(" ")]))
		spoil()
		rmSync(join(kept, "wake.mjs"))
		writeFileSync(join(kept, "added.mjs"), "x\n")
		writeFileSync(join(kept, "..", "package.json"), "x\n")
		const again = ask()
		row("a byte changed, a file gone and a file added in the folder are taken out again",
			!again.no && readFileSync(join(kept, "comm.mjs")).equals(text("bin/comm.mjs")) && stat(join(kept, "wake.mjs")) && !stat(join(kept, "added.mjs")) && !stat(join(kept, "..", "package.json")), again.no)

		// what the system says of the folder while a file is repaired: one written in place is "changed", a renamed one is not
		spoil()
		const events = [], watcher = watch(kept, (event, name) => { if (name === "comm.mjs") events.push(event) })
		const whole = ask()
		await new Promise((done) => setTimeout(done, 50))
		watcher.close()
		row("a file taken out again arrives whole, by a rename, and is never written in place: another judge never reads half of it",
			!whole.no && events.includes("rename") && !events.includes("change"), whole.no || events.join(" "))

		rmSync(kept, { recursive: true })
		symlinkSync(file("bin"), kept)
		const through = ask()
		row("a link to the tree's bin/ in the folder's place goes, and what stood behind it is taken out", !through.no && stat(kept)?.isDirectory(), through.no)

		// a control that finds the folder broken says so: it does not die, or it would hide every one after it
		if (stat(join(kept, "launch.mjs"))) chmodSync(join(kept, "launch.mjs"), 0o644)
		const bit = ask()
		row("a file that lost its x bit in the folder is taken out again", !bit.no && stat(join(kept, "launch.mjs"))?.mode & 0o100, bit.no || "the bit is not back")
		// what comes next is not about repair: it starts from no folder at all
		rmSync(cache, { recursive: true, force: true })

		// a `tar` that says, once it has written everything, whether the folder is already at its place
		const slow = join(T, "slow"), note = join(T, "note"), other = join(T, "other"), path = process.env.PATH
		const tar = spawnSync("/bin/sh", ["-c", "command -v tar"], { encoding: "utf8" }).stdout.trim()
		mkdirSync(slow)
		writeFileSync(join(slow, "tar"), `#!/bin/sh\n'${tar}' "$@"; r=$?\nif [ -e '${join(other, good)}' ]; then echo there; else echo away; fi > '${note}'\nexit $r\n`, { mode: 0o755 })
		process.env.PATH = `${slow}:${path}`
		let fresh
		try { fresh = asked({ commit: good, cache: other }) } finally { process.env.PATH = path }
		const where = stat(note) ? readFileSync(note, "utf8").trim() : "that tar never ran"
		row("while the folder is taken out it is not yet at its place: another judge never meets half of it", !fresh.no && where === "away", fresh.no || where)

		const old = (Date.now() - 2 * 86_400_000) / 1000, left = [join(cache, `${good}.new-old000`), join(cache, ".part-1")], young = join(cache, `${good}.new-young0`)
		for (const p of [left[0], young]) mkdirSync(p, { recursive: true })
		writeFileSync(left[1], "x")
		for (const p of left) utimesSync(p, old, old)
		ask()
		row("what a killed judge left goes once it is a day old, and not before", !stat(left[0]) && !stat(left[1]) && stat(young), [...left, young].filter(stat).join(" "))

		row("a relative XDG_CACHE_HOME is ignored", cacheDir({ XDG_CACHE_HOME: "rel" }) === join(homedir(), ".cache", "claude-toolbox-oracle") && cacheDir({ XDG_CACHE_HOME: "/x" }) === "/x/claude-toolbox-oracle", cacheDir({ XDG_CACHE_HOME: "rel" }))

		writeFileSync(join(T, "a-file"), "x")
		let shut
		try { shut = asked({ commit: good, cache: join(T, "a-file", "cache") }).no } catch (e) { shut = `a stack: ${e.message}` }
		row("a cache that cannot be written is a sentence of refusal, not a stack", /^✗ the judge does not play: the Node side cannot be read or written/.test(shut), shut)

		// ── the tree ──
		moved("bin/comm.mjs", plus("bin/comm.mjs", " "), () => {
			const changed = ask(), meant = asked({ commit: good, onPurpose: true })
			row("a byte changed in the tree's bin/comm.mjs is refused by name", /tree's Node tools[\s\S]*bin\/comm\.mjs \(changed\)/.test(changed.no), changed.no)
			row("the same, said on purpose, plays and names it", !meant.no && /bin\/comm\.mjs \(changed\)/.test(meant.words), meant.no || meant.words)
		})
		const big = moved("bin/comm.mjs", plus("bin/comm.mjs", '\nif (process.argv[9]) process.execve("/x", [])\n'), ask)
		row("a whole Node tool with an execve() added is a change, no shim", /bin\/comm\.mjs \(changed\)/.test(big.no), big.no || big.words)
		const shim = (word) => shimText(word, "/nowhere/toolbox", `/nowhere/${word}.mjs`, true)
		const switched = moved("bin/comm.mjs", shim("comm"), () => moved("bin/wake.mjs", shim("wake"), ask))
		row("a tree of the port's shims plays, and they are listed", !switched.no && /2 file\(s\) of the tree are shims[^\n]*bin\/comm\.mjs, bin\/wake\.mjs/.test(switched.words), switched.no || switched.words)
		const gone = moved("bin/wake.mjs", null, ask)
		row("a tool gone from a tree that is not switched is refused by name", /bin\/wake\.mjs \(missing\)/.test(gone.no), gone.no || gone.words)
		const after = moved("bin/comm.mjs", shim("comm"), () => moved("bin/wake.mjs", null, ask))
		row("a tool gone from a switched tree is said", !after.no && /gone from the tree: bin\/wake\.mjs/.test(after.words), after.no || after.words)

		writeFileSync(file("bin/.comm.mjs.swp"), "x")
		const loose = ask()
		run("add", "bin/.comm.mjs.swp")
		const added = ask()
		run("rm", "-qf", "bin/.comm.mjs.swp")
		row("a file git does not track is said, and the judge plays", !loose.no && /does not track[^\n]*bin\/\.comm\.mjs\.swp/.test(loose.words), loose.no || loose.words)
		row("the same file, tracked, is a change", /bin\/\.comm\.mjs\.swp \(added\)/.test(added.no), added.no || added.words)

		// ── the Node side's own files ──
		for (const [name, rel, body, red] of [
			["a Node side replaced by the port's shim", "bin/comm.mjs", () => shimText("comm", "/nowhere/toolbox", "/nowhere/comm.mjs", true), /bin\/comm\.mjs is a shim: it becomes/],
			["a Node side that only gives another file's functions", "bin/who.mjs", () => 'export * from "file:///nowhere/who.mjs"\n', /bin\/who\.mjs is a shim: it gives/],
			["a Node side that only imports another file", "bin/config.mjs", () => 'import "file:///nowhere/config.mjs"\n', /bin\/config\.mjs is a shim: it gives/],
			["a Node side that gives port-oracle's functions", "bin/config.mjs", () => 'export * from "../port-oracle/bin/config.mjs"\n', /bin\/config\.mjs is a shim: it gives/],
			["a Node tool that starts the program", "bin/team.mjs", (t) => `${t}\nif (process.argv[9]) spawnSync(join(dirname(COMM), "toolbox"), [])\n`, /bin\/team\.mjs calls the program/],
			["a Node tool that starts the program's build", "bin/team.mjs", (t) => `${t}\nif (process.argv[9]) spawnSync("toolbox/target/release/x", [])\n`, /bin\/team\.mjs calls the program/],
			["a Node tool that starts a released program, after a pattern that holds /*", "bin/team.mjs", (t) => `${t}\nconst p = /[/*]/, u = "//"\nif (process.argv[9]) spawnSync("./toolbox-x86_64", [])\n/* */\n`, /bin\/team\.mjs calls the program/],
			["a Node tool that starts a released program, behind a template inside a template", "bin/team.mjs", (t) => `${t}\nif (process.argv[9]) spawnSync(\`\${\`a\`}//\`, ["./toolbox-x86_64"])\n`, /bin\/team\.mjs calls the program/],
			["a hook line that calls the program between escaped quotes", "bin/team.mjs", (t) => `${t}\nexport const line = "\\"$HOME/.comm/bin/toolbox\\" hook stop"\n`, /bin\/team\.mjs calls the program/],
		]) {
			const was = text(rel)
			writeFileSync(file(rel), body(String(was)))
			// the tree IS that commit: only the Node side's own check can refuse
			const no = asked({ commit: commit() }).no
			row(`${name} is refused by that, and nothing else`, red.test(no) && !/tree's Node tools/.test(no), no)
			writeFileSync(file(rel), was)
		}
		const spoken = moved("bin/team.mjs", plus("bin/team.mjs", '\n// the program finds its bus by TOOLBOX_BIN\n/* as `toolbox comm` does */\n'), () => asked({ commit: commit() }))
		row("a Node tool whose comments name the program is played", !spoken.no, spoken.no)

		const bare = join(T, "bare"), inner = join(repo, "exchange", "copy")
		cpSync(join(repo, "bin"), join(bare, "bin"), { recursive: true })
		const none = asked({ repo: bare, commit: good })
		row("a folder with no git of its own is said, and not played", /no git in /.test(none.no), none.no)
		plain(inner)
		const within = asked({ repo: inner, commit: good })
		rmSync(join(repo, "exchange"), { recursive: true })
		row("a folder inside another repository is refused", /no git in [^\n]*it belongs to/.test(within.no), within.no || within.words)

		// ── main moved: the commits above are on main, past `good` ──
		commit()
		const ahead = run("rev-parse", "HEAD"), line = /main's last commit on bin\/, hook\/, install\.mjs/, behind = ask()
		row("main's last commit on the three is not the judge's: said, and played", !behind.no && line.test(behind.words), behind.no || behind.words)
		run("update-ref", "refs/remotes/origin/main", ahead)
		run("update-ref", "refs/heads/main", good)
		const even = ask()
		row("main's last commit is the judge's: nothing said", !even.no && !line.test(even.words), even.no || even.words)
		run("update-ref", "-d", "refs/heads/main")
		const origin = ask()
		row("with no main here, origin's is read", !origin.no && line.test(origin.words), origin.no || origin.words)

		const planted = gateFaults({ "x.mjs": 'const N = join(PKG, "bin", "x.mjs")', "y.mjs": 'import { A } from "../../bin/wake.mjs"', "z.mjs": "spawnSync(`${PKG}/bin/x.mjs`)",
			"../hook-agree.mjs": 'execFileSync(process.execPath, [join(PKG, "install.mjs"), tpl])', "../port-shim.mjs": 'import { B } from "../bin/who.mjs"' })
		const clean = gateFaults({ "x.mjs": 'const N = join(held().bin, "x.mjs")', "y.mjs": 'import { B } from "../../toolbox/build.mjs"', "../hook-agree.mjs": 'import { build } from "../hook/build.mjs"' })
		row("a judge that takes the tree's bin/, by its path or by an import, is named", planted.length === 5 && !clean.length, [...planted, ...clean].join(" "))

		// ── the command line, on a copy of this repository whose three are the commit's ──
		const copy = join(T, "line"), fifo = join(T, "fifo"), list = join(T, "no-mutant.json")
		const cloned = spawnSync("git", ["clone", "-q", "--shared", "--no-checkout", "--", PKG, copy], { encoding: "utf8" })
		if (cloned.status !== 0) throw new Error(`the control's copy: ${cloned.stderr}`)
		plain(copy)
		for (const p of ["test/port", "test/port-agree.mjs", "test/port-shim.mjs", "test/hook-agree.mjs", "toolbox/build.mjs", "toolbox/install-texts.mjs"]) cpSync(join(PKG, p), join(copy, p), { recursive: true })
		writeFileSync(list, "[]")
		// a run that says something after its first lines: one "mutant" of a tiny program, judged by the source's gates
		const one = join(T, "one-mutant.json"), crate = join(copy, "toolbox")
		mkdirSync(join(crate, "src"), { recursive: true })
		for (const [f, t] of [["Cargo.toml", ""], ["Cargo.lock", "[[package]]\n[[package]]\n"], ["src/a.rs", "x\n"]]) writeFileSync(join(crate, f), t)
		writeFileSync(one, JSON.stringify([{ name: "said after", file: "toolbox/src/a.rs", find: "x", replace: "x", case: "source" }]))
		const xdg = join(T, "xdg")
		const judgedIn = (home, ...args) => { const r = spawnSync(process.execPath, [join(copy, "test", "port-agree.mjs"), ...args], { env: { ...process.env, XDG_CACHE_HOME: home }, encoding: "utf8", timeout: 20_000 }); return { status: r.status, out: r.stdout.trimEnd(), last: r.stdout.trimEnd().split("\n").pop() } }
		const judged = (...args) => judgedIn(xdg, ...args)
		const got = (r) => `exit ${r.status}: ${r.out.slice(-300)}`
		const as = judged("--mutants", list)
		row("the command line on the commit's own files plays and ends with 0", as.status === 0 && !/on purpose|✗/.test(as.out), got(as))
		const never = judgedIn("/proc", "--mutants", list)
		row("a cache under /proc is refused in words: it does not hang", never.status === 2 && /cannot be read or written/.test(never.out), got(never))
		const tool = join(copy, "bin", "comm.mjs"), comm = readFileSync(tool)
		writeFileSync(tool, Buffer.concat([comm, Buffer.from(" ")]))
		const refused = judged("--mutants", list), meant = judged("--mutants", one, "--on-purpose")
		writeFileSync(tool, comm)
		row("the command line on a changed tree, without --on-purpose, plays nothing: exit 2", refused.status === 2 && /does not play/.test(refused.out), got(refused))
		row("said on purpose, it ends with 3, and its last line says it again", meant.status === 3 && /✓ red said after/.test(meant.out) && /^· on purpose: .*bin\/comm\.mjs \(changed\)/.test(meant.last), got(meant))
		// A changed installer is allowed on purpose, but never as the source of the judge's kit.
		const installer = join(copy, "install.mjs"), original = readFileSync(join(from, "install.mjs")), home = join(T, "kit-home")
		const packed = join(home, "kit", "install.mjs")
		writeFileSync(installer, Buffer.concat([original, Buffer.from(" ")]))
		const kitRun = spawnSync(process.execPath, ["--input-type=module", "-e",
			`import { putKit } from "./test/port/install.mjs"; putKit(${JSON.stringify(home)})`, "--", "--on-purpose"],
			{ cwd: copy, env: { ...process.env, XDG_CACHE_HOME: xdg }, encoding: "utf8", timeout: 20_000 })
		writeFileSync(installer, original)
		row("on purpose, putKit still copies the commit's install.mjs", kitRun.status === 0 && stat(packed) && readFileSync(packed).equals(original), kitRun.stderr || "kit differs")
		const judge = join(copy, "test", "port", "guard.mjs"), guard = readFileSync(judge)
		writeFileSync(judge, `${guard}\nexport const planted = () => join(PKG, "bin", "x.mjs")\n`)
		const lined = judged("--mutants", list)
		writeFileSync(judge, guard)
		row("the line gate runs in a mode that plays no scenario", lined.status === 1 && /✗ judge: test\/port\/guard\.mjs/.test(lined.out), got(lined))
		// port-shim's port-oracle/: Node's files, from the copy it is given, or from the commit once that copy holds a shim
		const fake = join(T, "toolbox"), shimmed = join(T, "shimmed"), branch = join(T, "branch")
		writeFileSync(fake, "#!/bin/sh\necho 'usage: toolbox comm x | toolbox install x' >&2\nexit 2\n", { mode: 0o755 })
		for (const p of [shimmed, branch]) { mkdirSync(p); plain(p) }
		writeFileSync(join(shimmed, "bin", "comm.mjs"), shim("comm"))
		writeFileSync(join(shimmed, "install.mjs"), shim("install"))
		writeFileSync(join(branch, "bin", "comm.mjs"), Buffer.concat([comm, Buffer.from(" ")]))
		const keptBy = (at) => { const r = spawnSync(process.execPath, [join(copy, "test", "port-shim.mjs"), at, "--bin", fake], { env: { ...process.env, XDG_CACHE_HOME: xdg }, encoding: "utf8", timeout: 30_000 }); const to = join(at, "port-oracle", "bin", "comm.mjs"); return { said: r.stdout + r.stderr, kept: r.status === 0 && stat(to) ? readFileSync(to) : Buffer.from("") } }
		const onShims = keptBy(shimmed), onBranch = keptBy(branch)
		const marker = readFileSync(join(shimmed, "install.mjs"), "utf8").split("\n")[1]
		row("the install shim names the commit's installer even over an earlier shim", onShims.kept.equals(comm) && marker === "// toolbox-stands-for: " + createHash("sha256").update(original).digest("hex"), marker ?? onShims.said)
		row("port-shim on a copy that holds shims keeps the commit's files as Node's own, never a shim", onShims.kept.equals(comm), onShims.said)
		row("port-shim on a copy whose Node files are its own keeps those", onBranch.kept.equals(Buffer.concat([comm, Buffer.from(" ")])), onBranch.said)
		// hook-agree asks the same
		const theirs = nodeRoot(repo), became = moved("install.mjs", plus("install.mjs", '\nif (process.argv[9]) process.execve("/x", [])\n'), () => nodeRoot(repo))
		row("a judge's neighbour takes the tree's Node files, and the commit's once one of them is a way to the program", theirs === repo && became === from, `${theirs} then ${became}`)
		// the copy the suite plays on: its install.mjs, rewritten to write the program's stub, differs and is no shim
		const rewritten = moved("install.mjs", plus("install.mjs", '\nif (process.argv[9]) process.execve("/x", [])\n'), () => {
			let root
			try { root = nodeRoot(repo, { repo, cache, commit: good }) } catch (e) { root = e.message }
			return { root, asked: ask().no }
		})
		row("a judge's neighbour is not refused the commit's files for the change that sent it there", rewritten.root === realpathSync(join(cache, good)) && /install\.mjs \(changed\)/.test(rewritten.asked), `${rewritten.root}; the judge itself: ${rewritten.asked.slice(0, 120)}`)
		spawnSync("mkfifo", [fifo])
		spawn("timeout", ["20", "sh", "-c", WRITES, "sh", fifo, join(xdg, "claude-toolbox-oracle", ORACLE, "bin", "comm.mjs")], { stdio: "ignore" }).on("error", () => {}).unref()
		const written = judged("--mutants", fifo)
		row("a file of the Node side written during the run is said before the verdict, and it is not 0", written.status === 1 && /was written during the run[^\n]*bin\/comm\.mjs \(changed\)/.test(written.out), got(written))
		return rows
	} finally { rmSync(T, { recursive: true, force: true }) }
}
