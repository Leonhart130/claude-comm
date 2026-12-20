#!/usr/bin/env node
/**
 * Claude Toolbox LEAK CHECK — no private word reaches a public commit.
 *
 *   node bin/leak-check.mjs --tree [<commit>]      the tracked files on disk (and their paths), or <commit>'s tree
 *   node bin/leak-check.mjs --staged               what the next commit would carry (pre-commit, pre-merge-commit)
 *   node bin/leak-check.mjs --message <file|->     a commit or tag message (commit-msg; `-` reads stdin)
 *   node bin/leak-check.mjs --commits [<range>]    every OBJECT in <range> (default HEAD) - `rev-list --objects`: each
 *                                                  commit and tag raw (author, message), every path, every blob
 *   node bin/leak-check.mjs --ref <name>           a branch or tag name
 *   node bin/leak-check.mjs --all-cached           --tree + --commits since the last CLEAN scan (boot, every start);
 *                                                  the mark lives in .git/, keyed on HEAD and on the list itself
 *   node bin/leak-check.mjs --install-hooks        pre-commit, pre-merge-commit, commit-msg, pre-push
 *   node bin/leak-check.mjs --hooks-dir            where git runs this repo's hooks (worktrees, core.hooksPath)
 *   node bin/leak-check.mjs --hooks-check          the four hooks, byte for byte against what --install-hooks writes
 *
 * EXIT CODES: 0 clean · 1 a private word found · 2 the scan itself failed (nothing was checked) · 3 / 4 NOT ARMED (no list / an invalid rule) ·
 * 5 nothing matched, but some tracked or staged file could NOT be read (a FIFO, no read bit, an unreadable blob): not clean, the mark is
 * written for a clean HISTORY whatever the tree said, and a commit is refused. A hit with unread files is still exit 1, the list ends with the count of files
 * not read. NOT unread: a file `git ls-files -d` lists as deleted, and a gitlink (mode 160000, on disk or staged). A symlink is scanned by its own text.
 *
 * NAMED, NOT BUILT (boot-reads-why, CHECK-fix1; 0 such files in this repo): a sparse checkout reads UNREAD at every start (`ls-files -d` does not list skip-worktree files);
 * a tracked file replaced by a directory reads UNREAD (EISDIR) until `git add -A`; a SHALLOW clone that is later unshallowed keeps its mark, so commits the shallow
 * scan never saw are never read - the mark can say clean about history it did not read (delete `.git/leak-check-clean` after `git fetch --unshallow`); `--staged` by hand
 * during a conflict does not read unmerged paths (git refuses that commit itself); one cut-short staged object ends the scan (exit 2, "git exited 128") without
 * naming the hit another file may hold - the commit is refused all the same; a mark that cannot be written is said on stdout at exit 0 and the boot row shows no
 * word of it (only the time of a full history read, at every start); a mark that is a FIFO blocks the scan.
 *
 * WHY (2026-09-27). This public repo carried a private project's name in 105 lines of 15 files and 35 commit messages,
 * plus a home path, for three weeks - written by me, one measured field note at a time. The owner had the GitHub repo
 * deleted and rebuilt from a rewritten history. `FINDINGS.md#leak-check`.
 *
 * THE WORDS ARE NEVER IN THE REPO. A list committed here would publish them; a list of their hashes would too (a
 * seven-letter word falls to a brute force of its SHA-256 in minutes). The list lives OUTSIDE any repo:
 * `$CLAUDE_COMM_PRIVATE_WORDS`, else `~/.config/claude-comm/private-words` - one case-insensitive JS regex per line,
 * `#` comments. Absent or empty: NOT ARMED, exit 3 - silence must never read as clean (LESSONS form E).
 * A hit prints WHERE and the rule NUMBER, never the matched text - and a path that matches is itself masked.
 *
 * REVIEW #16 (`FINDINGS.md#review16`), each measured, each closed here: the push read only the pushed TIP, so a word in
 * a commit that a later commit removed went public; a binary's NAME was never read; the refusal printed a matching path;
 * ref names and annotated-tag messages were never read; merges run `pre-merge-commit`, not `pre-commit`.
 */
import { readFileSync, writeFileSync, existsSync, chmodSync, mkdirSync, accessSync, constants, realpathSync, statSync, lstatSync, readlinkSync } from "node:fs"
import { join, resolve } from "node:path"
import { execFileSync, spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { createHash } from "node:crypto"

export function loadRules(path = process.env.CLAUDE_COMM_PRIVATE_WORDS || join(process.env.HOME || "", ".config", "claude-comm", "private-words")) {
	if (!existsSync(path)) return { armed: false, path, rules: [], why: `no private word list at ${path}` }
	// A FIFO, socket or device where the list should be would make `readFileSync` wait: boot's `leak` row and every hook would hang (boot-reads-why S4).
	try { const st = statSync(path); if (!st.isFile() && !st.isDirectory()) return { armed: false, path, rules: [], why: `${path} is not a regular file` } } catch {}
	const rules = [], bad = []
	// A list that is a directory or has no read bit is NOT ARMED with its code (exit 3), never an uncaught throw: exit 1 means "a private word was found" (CHECK-fix1 N6).
	let text
	try { text = readFileSync(path, "utf8") } catch (e) { return { armed: false, path, rules: [], why: `${path} is here and cannot be read (${(e && e.code) || e})` } }
	text.split("\n").map((l) => l.trim()).filter((t) => t && !t.startsWith("#")).forEach((t, k) => {
		try { rules.push(new RegExp(t, "i")) } catch { bad.push(k + 1) }
	})
	if (bad.length) return { armed: false, path, rules: [], invalid: bad, why: `rule(s) ${bad.join(", ")} of ${path} are not valid regular expressions` }
	if (!rules.length) return { armed: false, path, rules, why: `${path} holds no rule (only blanks or comments)` }
	return { armed: true, path, rules }
}

/** Every hit in `text`, as { line, rule } - rule is the 1-based rule number, never the matched text. */
export function scan(text, rules) {
	const hits = []
	const lines = String(text).split("\n")
	for (let i = 0; i < lines.length; i++) rules.forEach((re, k) => { if (re.test(lines[i])) hits.push({ line: i + 1, rule: k + 1 }) })
	return hits
}

// git's own stderr is CAPTURED, never inherited: it prints paths and arguments in clear, above the masked report (review
// #17 §2, measured with a gitlink named after the word: "fatal: bad object :<the path>").
// And git's REPLACE refs are not followed (review #18 §4): `rev-list` and `cat-file` read a replacement, `pack-objects`
// sends the original - measured, a dirty commit behind `git replace` was pushed while the hook read its clean stand-in.
const gitEnv = () => ({ ...process.env, GIT_NO_REPLACE_OBJECTS: "1" })
const git = (args, cwd, input) => execFileSync("git", args, { cwd, env: gitEnv(), encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 512 * 1024 * 1024 })
const gitBuf = (args, cwd, input) => execFileSync("git", args, { cwd, env: gitEnv(), input, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 512 * 1024 * 1024 })
/** Our own refusals: their text is fixed, so FAILED may print it (git's own message may carry the word, never printed). */
const unread = (why) => Object.assign(new Error(why), { ours: true })

const swap16 = (b) => Buffer.from(b.slice(0, b.length - (b.length % 2))).swap16()
/**
 * Text of a file or blob: UTF-16 by its BOM (PowerShell's `>` writes it), else UTF-8 - and a buffer holding a NUL is NOT
 * skipped as "binary". Review #18 §1, measured: ONE NUL anywhere made a file unread and the tool printed "nothing
 * matched" - a `.mjs` with a NUL separator (`test/latency.mjs` has two), a PNG's `tEXt` chunk, a PDF's `/Author`, UTF-16
 * with no BOM, a stored zip's inner file NAME. Such a buffer is read as its printable RUNS (4 characters or more, `strings`
 * style), decoded as UTF-8, latin1 and UTF-16 in both byte orders and both alignments. Compressed content (a deflated PDF
 * stream, a docx) stays unread: no byte scanner sees it.
 */
function textOf(buf) {
	if (buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString("utf16le")
	if (buf[0] === 0xfe && buf[1] === 0xff) return swap16(buf.slice(2)).toString("utf16le")
	if (!buf.includes(0)) return buf.toString("utf8")
	const runs = (s) => s.split(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]+/).filter((r) => r.trim().length >= 4)
	const odd = buf.slice(1)
	return [buf.toString("utf8"), buf.toString("latin1"), buf.slice(0, buf.length - (buf.length % 2)).toString("utf16le"),
		odd.slice(0, odd.length - (odd.length % 2)).toString("utf16le"), swap16(buf).toString("utf16le"), swap16(odd).toString("utf16le")]
		.flatMap(runs).join("\n")
}

// THE OWNER'S CALL, 2026-10-25 (review #19 §5): in a BINARY, a rule whose word is shorter than 4 letters is not applied.
// Measured: 18 of 20 random 100 KB files refused by one two-letter rule - two given letters sit somewhere in almost any
// binary, so committing an image or a PDF was a false alarm nearly every time. Offered three choices, he took "Ignorer les
// mots courts". The cost, named: a private word of 2-3 letters INSIDE a binary passes. Text, UTF-16 with a BOM included,
// keeps every rule. A rule's length is its letters outside lookarounds and character classes - an approximation, so a
// rule with alternatives counts all of them. Numbers are kept: a skipped rule becomes one that never matches.
const NEVER = /(?!)/
const lettersOf = (re) => re.source.replace(/\(\?<?[=!][^)]*\)/g, "").replace(/\[[^\]]*\]/g, "").replace(/\\./g, "").replace(/[^a-z]/gi, "").length
/** Hits in a buffer. A binary's are one per RULE, with no line: its runs are decoded several ways, so a line would name
 * nothing, and one word would count once per decoding. */
function hitsOf(buf, rules) {
	const bom = (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff)
	const h = scan(textOf(buf), buf.includes(0) && !bom ? rules.map((re) => lettersOf(re) >= 4 ? re : NEVER) : rules)
	if (!buf.includes(0)) return h.map((x) => ({ ...x, at: `:${x.line}` }))
	return [...new Set(h.map((x) => x.rule))].map((rule) => ({ rule, at: " (binary, its printable runs)" }))
}

/** A path shown in a report: itself, unless it matches a rule - then masked, with the blob that carries it. */
const shown = (p, rules, blob = "") => {
	const h = scan(p, rules)
	return h.length ? `<a path matching rule ${h[0].rule}${blob ? `, blob ${blob.slice(0, 7)}` : ""}>` : p
}

/**
 * Scan `entries` = [{ path, read() -> Buffer | null }]: the PATH first, then the content - a binary's printable runs included.
 * A read that throws is a file the scan did NOT look at, and it is pushed to `unreadable` ({ path (masked), code }), never skipped in
 * silence (boot-reads-why, 2026-12-19; REVIEW-1 N3 of status-unreadable: a skipped file left the scan "clean" and the mark written).
 * `read` returns null for a file that is simply GONE: nothing there to publish, so not "unread".
 */
function scanEntries(entries, rules, prefix = "", unreadable = []) {
	const out = []
	for (const e of entries) {
		const p = shown(e.path, rules, e.blob)
		for (const h of scan(e.path, rules)) out.push(`${prefix}${p} - the PATH itself (rule ${h.rule})`)
		let buf
		try { buf = e.read() } catch (err) { unreadable.push({ path: p, code: (err && err.code) || (err && err.status != null ? `git exited ${err.status}` : "error") }); continue }
		if (buf === null) continue
		for (const h of hitsOf(buf, rules)) out.push(`${prefix}${p}${h.at} (rule ${h.rule})`)
	}
	return out
}
/** A clean scan with files it could not read is not clean: exit 5, and the line names how many, the codes, the first path (masked), and
 * what to do - the commit is refused when it is a commit's scan (REVIEW-1 N7). The commands name `<path>`, never the path: it may be masked. */
const unreadCodes = (un) => [...new Set(un.map((u) => u.code))].join(", ")
const refuseUnread = (un, what) => Object.assign(unread(`${un.length} ${what} file(s) could not be read (${unreadCodes(un)}) and were NOT checked, the first: ${un[0].path} - nothing matched in the rest` +
	(what === "staged" ? `. This commit is REFUSED: a check that did not look cannot say it is clean. See what git holds: git cat-file -p ${un[0].id || "<blob id>"}`
		: `. See the file: ls -ld -- <path>`)), { unreadFiles: true })
/** The scan's answer: a hit is exit 1, and when files were also unread the report says so (N6: it must not read as the whole list); no hit and
 * unread files is exit 5. Callers print `hits.unread`. */
function finish(hits, un, what) {
	if (!hits.length && un.length) throw refuseUnread(un, what)
	if (un.length) hits.unread = { un, what }
	return hits
}
/**
 * One tracked file on disk, as { pb (its name as BYTES), mode (git's, from the index) } -> its bytes, or null when there is nothing to read, or a throw.
 * NULL ONLY FOR WHAT GIT SAYS IS NOT THERE (S2 of REVIEW-1, older than this change): a gitlink (mode 160000: a directory, not a file), or a file
 * `git ls-files -d` lists as deleted (also when its parent became a file: ENOTDIR). An ENOENT on a file git says is there - a name that is not UTF-8
 * decoded to U+FFFD, a path joined to the wrong folder - is UNREAD, never "gone". `isGone` runs `ls-files -d` once, and only when a file is missing.
 * A symlink is scanned by its own TEXT (`readlink`: what git publishes), never followed (N3). A FIFO, socket or device is ENOTREG: no read is tried
 * (`readFileSync` would wait for a writer, and the boot row gives this scan 30 s). A directory that is not a gitlink is EISDIR.
 */
function readTracked(top, ent, isGone) {
	if (ent.mode === "160000") return null
	const f = Buffer.concat([Buffer.from(top + "/"), ent.pb])
	let st
	try { st = lstatSync(f) } catch (e) { if (e && (e.code === "ENOENT" || e.code === "ENOTDIR") && isGone(ent.pb)) return null; throw e }
	if (st.isSymbolicLink()) return readlinkSync(f, { encoding: "buffer" })
	if (st.isDirectory()) throw Object.assign(new Error("a directory"), { code: "EISDIR" })
	if (!st.isFile()) throw Object.assign(new Error("not a regular file"), { code: "ENOTREG" })
	return readFileSync(f)
}

/**
 * THE BOUND (leak-stream, 2026-12-09). A scan used to send every object to ONE `cat-file --batch` and hold the whole answer
 * as one Buffer: the unpacked history, 305 MB, peak RSS 756 MB measured; past 512 MB `gitBuf`'s maxBuffer would throw ENOBUFS (by
 * reading it: the old code was never run above that). Now the sizes come first (one
 * `--batch-check`: ~70 bytes an object, not the content), the objects are cut into CHUNKS of at most CHUNK_BYTES of content
 * (an object larger than that is a chunk alone), and each chunk is one `cat-file --batch`, scanned and DROPPED before the
 * next. That limits the CONTENT HELD AT ONCE. It does NOT make memory a constant (FINDINGS.md#leak-stream, the numbers):
 * the peak still grows with the bytes read (at the 32 MB default 177 / 286 / 330 MB after 55 / 331 / 734 MB of history: the first
 * two on this repo's own history, the 734 MB one on a synthetic history of 840 objects, 330 MB with 352d64e's scanner in review 1, 328 MB with 8759990's in check 1), a
 * binary blob costs about 40 times its size through `textOf` (24 MB: 999 MB, the same as before this change) and each object
 * costs about 90 bytes more than before. The 8 MB bound on that 734 MB history would trade +2.7 to +7.6 s (the same two runs: 5.0 and 6.0 s
 * at the default) for about 110 MB less (216 MB); not taken.
 * The bound only changes batching, never coverage. CLAUDE_COMM_LEAK_CHUNK_BYTES (A157 sets 1 = every object alone) unset is
 * the default; set, it must be a positive integer, and anything else (0, a negative, a fraction, `32M`, empty) is REFUSED,
 * exit 2 naming the variable: it is never read as the default, and never as "read nothing" (A161).
 * Form E: each chunk's answer must be EXACTLY the objects asked, in order, with the type and size `--batch-check` gave, and
 * nothing left over: a short, long, reordered, resized or `missing` answer is a LOUD error, never "nothing matched" (A160, one
 * damage per check).
 */
const BOUND_VAR = "CLAUDE_COMM_LEAK_CHUNK_BYTES"
const chunkBytes = (v = process.env[BOUND_VAR]) => {
	if (v === undefined) return 32 * 1024 * 1024
	if (!/^[1-9][0-9]{0,14}$/.test(v)) throw unread(`${BOUND_VAR} is set and is not a positive integer - nothing was checked`)
	return Number(v)
}
const TYPES = ["blob", "tree", "commit", "tag"]

/** Objects of `shas` as [sha, { type, buf }], read chunk by chunk (a generator: one chunk is alive at a time). `soft` (the staged scan, whose ids
 * come from the index, where a blob can be absent): an object git does not hold is yielded as { type: "missing", buf: null }, first, instead of ending the read. */
function* readObjects(shas, cwd, bound = chunkBytes(), soft = false) {
	const uniq = [...new Set(shas)]
	if (!uniq.length) return
	const sizes = gitBuf(["cat-file", "--batch-check"], cwd, uniq.join("\n") + "\n").toString("utf8").split("\n")
	if (sizes.pop() !== "" || sizes.length !== uniq.length) throw unread("git could not size every object - nothing was read")
	const want = [], absent = []   // the objects that exist, in order: { sha, type, n }; the ones git does not hold (soft only)
	sizes.forEach((l, i) => {
		const [sha, type, size] = l.split(" ")
		if (sha !== uniq[i]) throw unread("git answered for another object - nothing after it was read")
		// rev-list dies on a missing object, so `missing` here is a race or corruption: loud, never skipped (review leak-stream-1 N3).
		if (type === "missing") { if (soft) { absent.push(sha); return } throw unread("git could not find an object that rev-list listed - nothing after it was read") }
		// `ambiguous`, or anything new: Number(undefined) made the loop stop IN SILENCE, every later object unread (review #18 §8).
		if (!TYPES.includes(type) || !/^[0-9]+$/.test(size ?? "")) throw unread("git could not read an object - nothing after it was read")
		want.push({ sha, type, n: Number(size) })
	})
	for (const sha of absent) yield [sha, { type: "missing", buf: null }]
	for (let from = 0; from < want.length;) {
		let to = from, total = 0
		while (to < want.length && (to === from || total + want[to].n <= bound)) total += want[to++].n
		const chunk = want.slice(from, to)
		from = to
		const buf = gitBuf(["cat-file", "--batch"], cwd, chunk.map((o) => o.sha).join("\n") + "\n")
		let at = 0
		for (const o of chunk) {
			const nl = buf.indexOf(10, at)
			if (nl < 0 || buf.slice(at, nl).toString("utf8") !== `${o.sha} ${o.type} ${o.n}`) throw unread("an object changed or could not be read between sizing and reading - nothing after it was read")
			const start = nl + 1
			if (start + o.n + 1 > buf.length || buf[start + o.n] !== 10) throw unread("an object was cut short - nothing after it was read")
			yield [o.sha, { type: o.type, buf: buf.slice(start, start + o.n) }]
			at = start + o.n + 1
		}
		if (at !== buf.length) throw unread("git sent more than was asked - nothing after it was read")
	}
}

export function hooksDir(cwd) {
	const top = git(["rev-parse", "--show-toplevel"], cwd).trim()
	let custom = ""
	try { custom = git(["config", "core.hooksPath"], cwd).trim() } catch {}
	if (custom) return resolve(top, custom.replace(/^~(?=\/)/, process.env.HOME || "~"))
	return resolve(top, git(["rev-parse", "--git-common-dir"], cwd).trim(), "hooks")
}

/** The tracked files as they are on disk now: { hits, un } - `un` the files not read (see scanEntries). Listed FROM THE TOP (`ls-files` prints paths
 * relative to its cwd: a hand run from a subfolder joined them to the wrong folder), with the index modes (`-s`), as BYTES (a name that is not UTF-8
 * is opened by its bytes). Git processes on a clean tree: this one `ls-files` (and the caller's `rev-parse`); `ls-files -d` only if a file is missing. */
function treeOnDisk(cwd, rules) {
	const top = git(["rev-parse", "--show-toplevel"], cwd).trim(), un = []
	const seen = new Set(), ents = []
	for (const rec of gitBuf(["ls-files", "-s", "-z"], top).toString("latin1").split("\0")) {
		if (!rec) continue
		const tab = rec.indexOf("\t"), pl = rec.slice(tab + 1)
		if (tab < 0 || seen.has(pl)) continue   // an unmerged path has one entry per stage
		seen.add(pl); ents.push({ pb: Buffer.from(pl, "latin1"), mode: rec.slice(0, rec.indexOf(" ")) })
	}
	let gone = null
	const isGone = (pb) => { if (!gone) gone = new Set(gitBuf(["ls-files", "-d", "-z"], top).toString("latin1").split("\0")); return gone.has(pb.toString("latin1")) }
	const hits = scanEntries(ents.map((e) => ({ path: e.pb.toString("utf8"), read: () => readTracked(top, e, isGone) })), rules, "", un)
	return { hits, un }
}

let markNote = ""   // set by --all-cached when its mark could not be written; printed by main() beside whatever the scan answered
export function check(mode, arg, { cwd = process.cwd(), rules, stdin = "" }) {
	if (mode === "--ref") return scan(arg || "", rules).map((h) => `a ref name (rule ${h.rule})`)
	if (mode === "--message") {
		const text = arg === "-" ? stdin : readFileSync(arg, "utf8")
		return scan(text, rules).map((h) => `message:${h.line} (rule ${h.rule})`)
	}
	if (mode === "--staged") {
		// BY ID, NEVER BY NAME (CHECK-fix1 S1): `diff --cached --raw -z` gives each entry's mode and blob id; a gitlink (mode 160000: a commit of another
		// repo, whose object this one does not hold) has its path scanned and its content skipped, by its mode; the blobs are read by id through the batch reader; no name goes back to git, so a
		// name that is not UTF-8, one that reads as a stage (`1:x.md`) or a pathspec (`*`) is read like any other. An entry whose blob git does not hold is
		// UNREAD (exit 5), with its id. Intent-to-add entries are not listed by `--cached` (measured) and are not committed. --no-renames: one path per entry.
		const toks = git(["diff", "--cached", "--raw", "-z", "--no-abbrev", "--no-renames", "--no-relative", "--diff-filter=ACMT"], cwd).split("\0")
		const ents = []
		for (let i = 0; i + 1 < toks.length; i += 2) {
			const f = toks[i].replace(/^:/, "").split(" ")   // oldmode newmode oldsha newsha status
			if (f.length !== 5) throw unread("git diff --cached --raw gave a line this scan cannot read - nothing was checked")
			ents.push({ path: toks[i + 1], sha: f[3], gitlink: f[1] === "160000" })
		}
		const un = [], out = [], byId = new Map()
		for (const e of ents) {
			for (const h of scan(e.path, rules)) out.push(`${shown(e.path, rules, e.sha)} - the PATH itself (rule ${h.rule})`)
			// A GITLINK's PATH is scanned like any other (CHECK-fix2 B1: it was skipped with the content, and a submodule named with a private word committed); only its
			// content is skipped. An all-zero id is a blob this scan cannot name: UNREAD, never skipped in silence (git does not keep such an entry in the index, as far as measured).
			if (e.gitlink) continue
			if (/^0+$/.test(e.sha)) { un.push({ path: shown(e.path, rules, e.sha), code: "all-zero blob id", id: e.sha }); continue }
			if (!byId.has(e.sha)) byId.set(e.sha, [])
			byId.get(e.sha).push(e.path)
		}
		for (const [sha, o] of readObjects([...byId.keys()], cwd, chunkBytes(), true)) {
			for (const path of byId.get(sha)) {
				const p = shown(path, rules, sha)
				if (o.type === "missing") { un.push({ path: p, code: "no such blob", id: sha }); continue }
				for (const h of hitsOf(o.buf, rules)) out.push(`${p}${h.at} (rule ${h.rule})`)
			}
		}
		return finish(out, un, "staged")
	}
	if (mode === "--tree" && !arg) {
		const t = treeOnDisk(cwd, rules)
		return finish(t.hits, t.un, "tracked")
	}
	// THE OBJECTS, NOT THE COMMITS (review #17 §1). `rev-list <range>` lists commits only, and a tag pointing at a blob, a
	// tree or another tag has none: nothing was read and the tool said "nothing matched". `rev-list --objects` lists what
	// git sends - commits, trees with their paths, blobs, and every tag of a chain - and a single tip that yields NOTHING
	// is an error, never a clean scan (form E).
	if (mode === "--tree" || mode === "--commits") {
		const spec = mode === "--tree" ? [`${arg}^{tree}`] : (arg ? arg.split(/\s+/) : ["HEAD"])
		const lines = git(["rev-list", "--objects", ...spec], cwd).split("\n").filter(Boolean)
		if (!lines.length && !spec.some((x) => x.includes("..") || x.startsWith("^"))) throw unread("the range names no object - nothing was read")
		const objs = lines.map((l) => { const i = l.indexOf(" "); return i < 0 ? { sha: l, path: "" } : { sha: l.slice(0, i), path: l.slice(i + 1) } })
		const out = [], pathOf = new Map()
		for (const o of objs) {
			if (o.path && !pathOf.has(o.sha)) pathOf.set(o.sha, o.path)
			if (o.path) for (const h of scan(o.path, rules)) out.push(`${shown(o.path, rules, o.sha)} - the PATH itself (rule ${h.rule})`)
		}
		const read = readObjects(objs.map((o) => o.sha), cwd)
		for (const [sha, { type, buf }] of read) {
			// EVERY NAME IN EVERY TREE: rev-list prints one path per OBJECT, so a second file with the same content under a
			// name carrying the word was never listed - measured, A85's "file NAME pushed" case. The tree holds all names.
			if (type === "tree") {
				for (let at = 0; at < buf.length;) {
					const sp = buf.indexOf(32, at), nul = sp < 0 ? -1 : buf.indexOf(0, sp)
					// An entry with no NUL (or cut short) used to loop forever: at = -1 + 1 + 20 (review leak-stream-1 S2). Loud now.
					if (nul < 0 || nul + 1 + sha.length / 2 > buf.length) throw unread("a tree object is corrupt - nothing after it was read")
					const name = buf.slice(sp + 1, nul).toString("utf8")
					for (const h of scan(name, rules)) out.push(`<a name matching rule ${h.rule}, in tree ${sha.slice(0, 7)}> - the PATH itself (rule ${h.rule})`)
					at = nul + 1 + sha.length / 2   // the entry's own id: 20 bytes in a SHA-1 repo, 32 in a SHA-256 one
				}
				continue
			}
			const where = type === "blob" ? shown(pathOf.get(sha) || `blob ${sha.slice(0, 7)}`, rules, sha) : `${sha.slice(0, 7)} ${type} object`
			for (const h of hitsOf(buf, rules)) out.push(`${where}${h.at} (rule ${h.rule})`)
		}
		return out
	}
	if (mode === "--history") return check("--commits", arg, { cwd, rules })
	if (mode === "--all-cached") {
		// A new rule re-reads ALL history: the mark is keyed on the list's own content, never on its mtime - AND on this
		// scanner's own bytes (review #18 §3, measured): a mark written by a WEAKER scanner was believed by a stronger one, so
		// history it had "cleared" was never re-read with the new coverage (v2 skipped UTF-16, v3 every NUL).
		const top = git(["rev-parse", "--show-toplevel"], cwd).trim()
		const mark = resolve(top, git(["rev-parse", "--git-path", "leak-check-clean"], cwd).trim())
		const key = createHash("sha256").update(rules.map((r) => r.source).join("\n")).update("\0")
			.update(readFileSync(fileURLToPath(import.meta.url))).digest("hex").slice(0, 16)
		const head = git(["rev-parse", "HEAD"], cwd).trim()
		let since = ""
		try {
			const [h, k] = readFileSync(mark, "utf8").trim().split(" ")
			if (k === key && spawnSync("git", ["merge-base", "--is-ancestor", h, head], { cwd, env: gitEnv() }).status === 0) since = h
		} catch {}
		const t = treeOnDisk(cwd, rules)
		const past = since === head ? [] : check("--commits", since ? `${since}..${head}` : head, { cwd, rules })
		// THE MARK SPEAKS OF THE HISTORY (REVIEW-1 N2): written whenever the history scan is clean, whatever the tree said - the tree is re-read at every
		// call, and withholding it only made every boot re-read all history while a file stayed unread (or a word sat in the tree).
		// A MARK THAT CANNOT BE WRITTEN NEVER REPLACES THE ANSWER (CHECK-fix1 S2): the exit code and the hits are the scan's; one more line says it, and `main` prints it.
		if (!past.length) try { writeFileSync(mark, `${head} ${key}\n`) } catch (e) { markNote = `⚠ leak-check: the clean mark could not be written (${(e && e.code) || e}) - the next start re-reads the whole history` }
		return finish([...t.hits, ...past], t.un, "tracked")
	}
	throw new Error(`unknown mode ${mode}`)
}

/** The four hooks, exactly as installed - also what `--hooks-check` compares against, byte for byte. */
export function hookBodies(me = fileURLToPath(import.meta.url)) {
	const h = (body) => `#!/bin/sh\n# written by bin/leak-check.mjs --install-hooks\n${body}\n`
	return {
		"pre-commit": h(`exec node "${me}" --staged`),
		"pre-merge-commit": h(`exec node "${me}" --staged`),
		"commit-msg": h(`exec node "${me}" --message "$1"`),
		// Per pushed ref: the REMOTE ref's name (the local one does not leave), then every OBJECT of the pushed range.
		// A remote tip unknown here is not a bound: everything reachable from the pushed object is read instead.
		"pre-push": h([
			"z=0000000000000000000000000000000000000000",
			"while read lref lsha rref rsha; do",
			"  [ \"$lsha\" = \"$z\" ] && continue",
			`  node "${me}" --ref "$rref" || exit 1`,
			"  if [ \"$rsha\" = \"$z\" ] || ! git cat-file -e \"$rsha\" 2>/dev/null; then range=\"$lsha\"; else range=\"$rsha..$lsha\"; fi",
			`  node "${me}" --commits "$range" || exit 1`,
			"done",
		].join("\n")),
	}
}

function installHooks(cwd) {
	const dir = hooksDir(cwd)
	mkdirSync(dir, { recursive: true })
	for (const [name, body] of Object.entries(hookBodies())) { writeFileSync(join(dir, name), body); chmodSync(join(dir, name), 0o755) }
	return dir
}

/**
 * Which hooks are missing, differ from what --install-hooks writes now (an old version, a dead path, a comment), or are
 * NOT EXECUTABLE - git skips such a hook with a hint that `advice.ignoredHook=false` silences, and this read it "current"
 * byte for byte (review #18 §2, measured: a word committed and pushed past four `chmod -x` hooks).
 */
export function hooksCheck(cwd) {
	const dir = hooksDir(cwd)
	const bad = Object.entries(hookBodies()).filter(([name, body]) => {
		try { accessSync(join(dir, name), constants.X_OK); return readFileSync(join(dir, name), "utf8") !== body } catch { return true }
	})
	return { dir, bad: bad.map(([n]) => n) }
}

function main() {
	const [mode, arg] = process.argv.slice(2)
	const cwd = process.cwd()
	// --install-hooks WRITES the hooks: a token after a mode that takes none was ignored, and the hooks were written (A162). It is an unexpected ARGUMENT, not an
	// unknown flag (fix 1, N6), and a mode typed with an en dash, an em dash or a minus sign for "--" is named as that (S1), not read as "no mode".
	if (/^[\u2010-\u2015\u2212]/.test(mode || "")) { console.error(`✗ leak-check: ${mode} starts with a dash-like character, not "--" - nothing was done`); process.exit(2) }
	const NOARG = ["--install-hooks", "--hooks-dir", "--hooks-check", "--staged", "--all-cached"], room = NOARG.includes(mode) ? 1 : 2   // tokens after the program: the mode, and its one argument if it takes one
	if (process.argv.length - 2 > room) { console.error(`✗ leak-check: unexpected argument ${process.argv.slice(2 + room).join(" ")} - nothing was done. ${mode} takes ${room === 1 ? "no argument" : "one argument at most"}`); process.exit(2) }
	if (mode === "--install-hooks") { console.log(`✓ pre-commit, pre-merge-commit, commit-msg, pre-push written to ${installHooks(cwd)}`); return }
	if (mode === "--hooks-dir") { console.log(hooksDir(cwd)); return }
	if (mode === "--hooks-check") {
		const { dir, bad } = hooksCheck(cwd)
		if (bad.length) { console.error(`✗ leak-check: ${bad.join(", ")} missing, not executable, or not as --install-hooks writes them, in ${dir}`); process.exit(1) }
		console.log(`✓ leak-check: the four hooks are current in ${dir}`); return
	}
	// No mode used to reach check() and print "FAILED (undefined): error" - a refusal that named nothing to type (10-26,
	// mine, at a commit). It still exits 2 and checks nothing; it now says what to type. A97
	const MODES = ["--tree", "--staged", "--message", "--commits", "--history", "--ref", "--all-cached"]
	if (!MODES.includes(mode)) {
		console.error(`✗ leak-check: ${mode ? `no mode ${mode}` : "no mode given"} - nothing was checked. One of: ${MODES.join(" ")}, or --install-hooks --hooks-dir --hooks-check (this file's header says what each reads)`)
		process.exit(2)
	}
	try { chunkBytes() } catch (e) { console.error(`✗ leak-check: ${e.message}`); process.exit(2) }
	const { armed, rules, why, invalid } = loadRules()
	if (!armed) {
		console.error(`✗ leak-check NOT ARMED: ${why}. Nothing was checked.`)
		process.exit(invalid ? 4 : 3)
	}
	let hits
	const stdin = arg === "-" ? readFileSync(0, "utf8") : ""
	// FAILED names the mode and git's exit status - never git's message or arguments, which may carry the word.
	try { hits = check(mode, arg, { cwd, rules, stdin }) } catch (e) {
		if (e.unreadFiles) { console.error(`✗ leak-check UNREAD (${mode}): ${e.message}`); if (markNote) console.error(markNote); process.exit(5) }
		const why = e.ours ? e.message : e.status !== undefined && e.status !== null ? `git exited ${e.status}` : (e.code || "error")
		console.error(`✗ leak-check FAILED (${mode}): ${why}`); process.exit(2)
	}
	if (hits.length) {
		console.error(`✗ leak-check: ${hits.length} private word(s) - this must not reach the public repo:\n  ${hits.slice(0, 40).join("\n  ")}${hits.length > 40 ? `\n  … ${hits.length - 40} more` : ""}` +
			(hits.unread ? `\n  and ${hits.unread.un.length} ${hits.unread.what} file(s) were NOT read (${unreadCodes(hits.unread.un)}), the first: ${hits.unread.un[0].path} - this list is not complete` : ""))
		if (markNote) console.error(markNote)
		process.exit(1)
	}
	console.log(`✓ leak-check ${mode}: ${rules.length} rule(s), nothing matched`)
	if (markNote) console.log(markNote)
}

// REALPATHS, not the lexical compare (FINDINGS.md#link-main): `argv[1]` through a symlink is not the URL Node realpathed, and the
// old guard then ran nothing and exited 0. A failed realpath falls back to the lexical compare, as before.
let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { isEntry = resolve(process.argv[1]) === fileURLToPath(import.meta.url) }
if (isEntry) main()
