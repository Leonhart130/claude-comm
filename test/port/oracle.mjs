/**
 * Claude Toolbox PORT JUDGE, its Node side: a COMMIT, never the tree. The day bin/*.mjs are shims of the program, a judge
 * that reads the tree compares the program with itself and is green for ever, without a word.
 *
 * The commit's bin/, hook/ and install.mjs are taken out by `git archive` into a folder named by its hash, outside the tree,
 * and read again before use: a file changed, missing or added there is taken out of git again.
 * The judge does not play, and says why: no git; the commit absent; a file of that Node side is a shim or calls the program;
 * a Node tool of the tree differs from the commit (`--on-purpose`: it plays, against the commit, and names them).
 * To follow a Node tool changed on main: ORACLE below, moved to the commit of main that holds it.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, lstatSync, renameSync, rmSync, chmodSync, cpSync, realpathSync } from "node:fs"
import { join, dirname, resolve } from "node:path"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { homedir, tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { shimText } from "../port-shim.mjs"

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

/** The folder that holds the commit's files, as the commit has them. Made whole beside and renamed into place, then each
 *  file that is not the commit's is written beside and renamed over: another judge never meets half a folder or a file. */
function takenOut(repo, commit, base) {
	const dir = join(base, commit), want = listed(repo, commit)
	mkdirSync(base, { recursive: true })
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
	const wrong = differs(dir, want, readdirSync(dir))
	// what was added goes first: a link or a file where a folder belongs is one
	for (const { path } of wrong.filter((w) => w.how === "added")) rmSync(join(dir, path), { recursive: true, force: true })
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
	const left = differs(dir, want, readdirSync(dir))
	if (left.length) refuse(`${dir} is not the commit ${commit} even taken out again: ${left.map((w) => `${w.path} (${w.how})`).join(", ")}`)
	return { dir: realpathSync(dir), want }
}

/** What makes a Node file no specification of the program: it is a way to the program. */
const CALLS = [
	[/\bexecve\b/, "is a shim: it becomes another program"],
	[/\b(from|import\()\s*["'`](file:|\/)/, "is a shim: it gives another file's functions"],
	[/TOOLBOX_|toolbox\/(target|build)|[/"'`]toolbox(["'`]|\s+(comm|hook)\b)/, "calls the program"],
]
const programFaults = (dir, want) => [...want.keys()].filter((f) => f.endsWith(".mjs")).flatMap((f) => {
	const text = readFileSync(join(dir, f), "utf8"), hit = CALLS.find(([re]) => re.test(text))
	return hit ? [`${f} ${hit[1]}`] : []
})

/** A file of the tree that is a shim, and no Node tool any more: small, and a way to another file. */
const isShim = (p) => { const st = stat(p); if (!st?.isFile() || st.size >= 3072) return false; const t = readFileSync(p, "utf8"); return /\bexecve\(|export \* from "file:/.test(t) }
/** The tree's Node tools that are not the commit's, and those that are shims by now. A file gone from the tree is a change
 *  too, unless the switch is made (bin/comm.mjs a shim) or no Node tool is left. */
function treeFaults(tree, want) {
	const switched = isShim(join(tree, "bin", "comm.mjs")) || ![...walk(tree, "bin"), ...walk(tree, "install.mjs")].some((f) => f.endsWith(".mjs"))
	const changed = [], shims = []
	for (const { path, how } of differs(tree, want, PARTS, (p) => p.startsWith("hook/target/"))) {
		if (how === "missing" && switched) continue
		if (isShim(join(tree, path))) shims.push(path)
		else changed.push(`${path} (${how})`)
	}
	return { changed, shims }
}

const CACHE = () => join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "claude-toolbox-oracle")
/** The Node side: { root, bin, said: [lines] }, or Refused. `repo` is the folder judged: its git, its Node tools. */
export function nodeOracle({ repo = PKG, commit = ORACLE, cache = CACHE(), onPurpose = process.argv.includes("--on-purpose") } = {}) {
	const top = git(repo, ["rev-parse", "--show-toplevel"])
	if (!top.ok || realpathSync(top.out.trim()) !== realpathSync(repo)) refuse(`no git in ${repo} (${top.ok ? `it belongs to ${top.out.trim()}` : top.why}): the Node side is the commit ${commit}, which only git can give`)
	const { dir, want } = takenOut(repo, commit, resolve(cache))
	const calls = programFaults(dir, want)
	if (calls.length) refuse(`the Node side (commit ${commit}) is not Node's own, the program would be compared with itself:\n    ${calls.join("\n    ")}`)
	const { changed, shims } = treeFaults(repo, want), said = []
	if (changed.length) {
		const what = `the tree's Node tools are not those of ${commit.slice(0, 12)}, the judge's Node side:\n    ${changed.join("\n    ")}`
		if (!onPurpose) refuse(`${what}\n  Move ORACLE in test/port/oracle.mjs to the commit of main that holds them, or say --on-purpose`)
		said.push(`· on purpose: ${what}\n  the judge plays against the commit`)
	}
	if (shims.length) said.push(`· ${shims.length} file(s) of the tree are shims of the program by now, not compared: ${shims.join(", ")}`)
	return { root: dir, bin: join(dir, "bin"), said }
}
let mine
/** This run's Node side, asked once. */
export const held = () => (mine ??= nodeOracle())

// ── no tool's judge may reach the tree's Node side by itself ─────────────────────────────────────────────────────────
const OF_TREE = /\bPKG\s*,\s*["'`](bin|hook|install\.mjs)\b|\$\{PKG\}\/(bin|hook|install\.mjs)|["'`]\.\.\/\.\.\/(bin|hook|install\.mjs)\b/
/** `files`: { name: text } of test/port/. This file is the one that may. */
export const gateFaults = (files) => Object.entries(files).filter(([f]) => f !== "oracle.mjs").flatMap(([f, t]) => t.split("\n").flatMap((l, i) =>
	OF_TREE.test(l) ? [`test/port/${f}:${i + 1} takes Node's side from the tree, not from held() of oracle.mjs: ${l.trim().slice(0, 100)}`] : []))
export const judgeFiles = () => Object.fromEntries(readdirSync(join(PKG, "test", "port")).filter((f) => f.endsWith("js")).map((f) => [f, readFileSync(join(PKG, "test", "port", f), "utf8")]))

// ── the controls: a repository of the commit's own files, then one thing moved at a time ─────────────────────────────
export function oracleControls() {
	const T = realpathSync(mkdtempSync(join(tmpdir(), "port-oracle-")))
	try {
		const repo = join(T, "repo"), cache = join(T, "cache"), from = held().root
		mkdirSync(repo)
		for (const p of PARTS) if (stat(join(from, p))) cpSync(join(from, p), join(repo, p), { recursive: true })
		const run = (...args) => {
			const r = git(repo, ["-c", "user.name=judge", "-c", "user.email=judge@example.invalid", "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args], "utf8", { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" })
			if (!r.ok) throw new Error(`the control's repository: git ${args[0]}: ${r.why}`)
			return r.out.trim()
		}
		const commit = () => { run("add", "-A"); run("commit", "-qm", "x"); return run("rev-parse", "HEAD") }
		/** "" when it plays, else the refusal's words. */
		const asked = (more) => { try { const o = nodeOracle({ repo, cache, onPurpose: false, ...more }); return { no: "", ...o } } catch (e) { if (!(e instanceof Refused)) throw e; return { no: e.message, said: [] } } }
		run("init", "-q")
		const good = commit(), file = (rel) => join(repo, rel), text = (rel) => readFileSync(file(rel))
		const rows = [], row = (name, ok, got) => rows.push({ name, ok: !!ok, got })

		const first = asked({ commit: good })
		row("the commit's own files are a Node side the judge plays", !first.no && !first.said.length, first.no || first.said.join(" "))

		const kept = join(first.root ?? join(cache, good), "bin"), inode = () => stat(join(kept, "comm.mjs"))?.ino
		writeFileSync(join(kept, "comm.mjs"), Buffer.concat([readFileSync(join(kept, "comm.mjs")), Buffer.from(" ")]))
		rmSync(join(kept, "wake.mjs"))
		writeFileSync(join(kept, "added.mjs"), "x\n")
		writeFileSync(join(kept, "..", "package.json"), "x\n")
		const spoiled = inode()
		const again = asked({ commit: good })
		row("a byte changed, a file gone and a file added in the folder are taken out again",
			!again.no && readFileSync(join(kept, "comm.mjs")).equals(text("bin/comm.mjs")) && stat(join(kept, "wake.mjs")) && !stat(join(kept, "added.mjs")) && !stat(join(kept, "..", "package.json")), again.no)
		row("a file taken out again is another file renamed over the old one: another judge never reads half of it", inode() !== spoiled, `inode ${spoiled} kept`)

		const comm = text("bin/comm.mjs")
		writeFileSync(file("bin/comm.mjs"), Buffer.concat([comm, Buffer.from(" ")]))
		const changed = asked({ commit: good }), meant = asked({ commit: good, onPurpose: true })
		row("a byte changed in the tree's bin/comm.mjs is refused by name", /tree's Node tools[\s\S]*bin\/comm\.mjs \(changed\)/.test(changed.no), changed.no)
		row("the same, said on purpose, plays and names it", !meant.no && /bin\/comm\.mjs \(changed\)/.test(meant.said.join(" ")), meant.no || meant.said.join(" "))
		writeFileSync(file("bin/comm.mjs"), comm)

		for (const [name, rel, body, red] of [
			["a Node side replaced by the port's shim", "bin/comm.mjs", () => shimText("comm", "/nowhere/toolbox", "/nowhere/comm.mjs", true), /bin\/comm\.mjs is a shim: it becomes/],
			["a Node side that only gives another file's functions", "bin/who.mjs", () => 'export * from "file:///nowhere/who.mjs"\n', /bin\/who\.mjs is a shim: it gives/],
			["a Node tool that starts the program", "bin/team.mjs", (t) => `${t}\nif (process.argv[9]) spawnSync(join(dirname(COMM), "toolbox"), [])\n`, /bin\/team\.mjs calls the program/],
		]) {
			const was = text(rel)
			writeFileSync(file(rel), body(String(was)))
			// the tree IS that commit: only the Node side's own check can refuse
			const no = asked({ commit: commit() }).no
			row(`${name} is refused by that, and nothing else`, red.test(no) && !/tree's Node tools/.test(no), no)
			writeFileSync(file(rel), was)
		}

		const bare = join(T, "bare")
		cpSync(join(repo, "bin"), join(bare, "bin"), { recursive: true })
		const none = asked({ repo: bare, commit: good })
		row("a folder with no git of its own is said, and not played", /no git in /.test(none.no), none.no)

		const planted = gateFaults({ "x.mjs": 'const N = join(PKG, "bin", "x.mjs")', "y.mjs": 'import { A } from "../../bin/wake.mjs"' })
		row("a tool's judge that takes the tree's bin/, by its path or by an import, is named", planted.length === 2 && !gateFaults({ "x.mjs": 'const N = join(held().bin, "x.mjs")', "y.mjs": 'import { B } from "../../toolbox/build.mjs"' }).length, planted.join(" "))
		return rows
	} finally { rmSync(T, { recursive: true, force: true }) }
}
