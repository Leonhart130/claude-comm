/**
 * Claude Toolbox PORT JUDGE, the scenarios of `leak-check` (bin/leak-check.mjs). The private list is a made-up one, in the
 * throwaway project; every repository is one made here by `git init`, with no global or system config and a made-up
 * author. The real list is never named. git is a stand-in that writes what it was asked (and what it was fed) in `.calls`,
 * so the two sides' processes are compared, in order; it can be told to die, or to answer wrong. A word and its absence:
 * each exit code has its scenario, and the control beside it where the word is taken out.
 */
import { writeFileSync, mkdirSync, rmSync, chmodSync, symlinkSync, readFileSync, existsSync, unlinkSync, copyFileSync, appendFileSync } from "node:fs"
import { join, dirname, basename } from "node:path"
import { spawnSync } from "node:child_process"
import { S, any, random } from "./core.mjs"

// ── the words, made up ──────────────────────────────────────────────────────────────────────────────────────────────
const W = "zorblax", LIST = `# a made-up list\n\n  ${W}  \n\\bquux42\\b\nfrobn[io]z\nxq\n`
const ENV = { CLAUDE_COMM_PRIVATE_WORDS: "$D/.words", PATH: "$D/.bin:/usr/bin:/bin", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
const AUTHOR = { GIT_AUTHOR_NAME: "Ada", GIT_AUTHOR_EMAIL: "ada@example.invalid", GIT_COMMITTER_NAME: "Ada", GIT_COMMITTER_EMAIL: "ada@example.invalid", GIT_AUTHOR_DATE: "1780000000 +0000", GIT_COMMITTER_DATE: "1780000000 +0000" }
const GIT = "/usr/bin/git"

const write = (D, rel, v) => { const p = Buffer.isBuffer(rel) ? Buffer.concat([Buffer.from(`${D}/`), rel]) : join(D, rel); if (!Buffer.isBuffer(rel)) mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, v) }
function git(D, args, input, more = {}) {
	const r = spawnSync(GIT, args, { cwd: D, input, env: { PATH: "/usr/bin:/bin", HOME: join(D, ".nohome"), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", ...AUTHOR, ...more } })
	if (r.status !== 0) throw new Error(`the judge's git ${args.join(" ")}: ${r.stderr}`)
	return String(r.stdout).trim()
}

/** The stand-in git. `.fake` (when there) holds a `case` of "$1 $2" that answers instead. */
const standinGit = (D) => `#!/bin/sh
{ printf 'git'; printf ' [%s]' "$@"; printf ' in %s replace=%s\\n' "$PWD" "$GIT_NO_REPLACE_OBJECTS"; } >> '${D}/.calls'
[ -f '${D}/.fake' ] && . '${D}/.fake'
if [ "$1" = cat-file ] && [ "$2" != -e ]; then tee -a '${D}/.calls' | ${GIT} "$@"; else exec ${GIT} "$@"; fi
`
const repo = (list = LIST) => ({ do: (D) => {
	write(D, ".words", list)
	write(D, ".bin/git", standinGit(D)); chmodSync(join(D, ".bin/git"), 0o755)
	git(D, ["init", "-q", "-b", "main"])
} })
const files = (map) => ({ do: (D) => { for (const [rel, v] of Object.entries(map)) write(D, rel, v) } })
const add = (map) => ({ do: (D) => { for (const [rel, v] of Object.entries(map)) write(D, rel, v); git(D, ["add", "-f", "--", ...Object.keys(map)]) } })
const commit = (map, message = "a commit") => ({ do: (D) => { for (const [rel, v] of Object.entries(map)) write(D, rel, v); if (Object.keys(map).length) git(D, ["add", "-f", "--", ...Object.keys(map)]); git(D, ["commit", "-q", "--allow-empty", "--no-verify", "-F", "-"], message) } })
const sh = (script) => ({ do: (D) => { const r = spawnSync("/bin/sh", ["-c", script], { cwd: D, env: { PATH: "/usr/bin:/bin", D, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", HOME: join(D, ".nohome"), ...AUTHOR } }); if (r.status !== 0) throw new Error(`${script}: ${r.stderr}`) } })
const fake = (cases) => ({ do: (D) => write(D, ".fake", cases ? `case "$1 $2" in\n${cases}\nesac\n` : ":\n") })
const run = (...args) => ({ args })
// the mark's key is the scanner's own: the program's bytes on one side, the script's on the other
const settle = { do: (D) => {
	for (const f of [".git/index", ".git/worktrees"]) rmSync(join(D, f), { recursive: true, force: true })
	const mark = join(D, ".git/leak-check-clean")
	try { writeFileSync(mark, readFileSync(mark, "utf8").replace(/ [0-9a-f]{16}\n/, " <key>\n")) } catch {}
} }
/** A scenario in a throwaway repository: `steps` after `git init`. */
const G = (name, steps, more = {}) => S(name, { env: ENV, ...more, steps: [repo(more.list), ...steps, settle] })

const clean = "nothing here\nat all\n"
const said = `one\ntwo ${W} three\nQUUX42 and quux420\nFrobNiz\n`

// ── the mark and the scanner's own bytes ────────────────────────────────────────────────────────────────────────────
const again = (D, [program, ...args], env) => spawnSync(program, args, { cwd: D, env, stdio: "ignore", timeout: 15_000 })
/** The other side's scanner on this repository: its mark is then the one there. */
const theirs = { do: (D, { other }) => { if (!other) return; const o = other(["--all-cached"]); again(D, o.line, o.env) } }
/** A copy of this side's scanner, one byte longer. */
const longer = { do: (D, { line, env }) => {
	const cmd = line(["--all-cached"]), at = cmd[0] === process.execPath ? 1 : 0, copy = join(dirname(D), "longer", basename(cmd[at]))
	mkdirSync(dirname(copy), { recursive: true })
	rmSync(copy, { force: true })
	copyFileSync(cmd[at], copy)
	appendFileSync(copy, "\n")
	chmodSync(copy, 0o755)
	cmd[at] = copy
	// This copy deliberately contains different executables. Remove just that fixture.
	try { again(D, cmd, env) } finally { rmSync(copy, { force: true }) }
} }
/** The whole history was read `n` times so far, by the git calls. A side that did not says so in a file of its own name. */
const histories = (n) => ({ do: (D, { line }) => {
	const seen = (readFileSync(join(D, ".calls"), "latin1").match(/^git \[rev-list\] \[--objects\]/gm) ?? []).length
	if (seen !== n) write(D, `.histories-${n}`, `${line([])[0]}: ${seen} reading(s), ${n} wanted\n`)
} })

// ── NAMED differences: both answers are held, and the day Node's changes the scenario reddens ────────────────────────
/** Node finds nothing; the program's search passes the bound of steps, says the rule and the place, and is never clean. */
// Check the entire answer before the judge erases a named difference. A name echoed beside it is a failure.
const runaway = (place, ...args) => ({ args, apart: {
	node: [0, new RegExp(`^✓ leak-check ${args[0]}: 2 rule\\(s\\), nothing matched\\n$`)],
	port: [2, new RegExp(`^✗ leak-check FAILED \\(${args[0]}\\): rule 2 passes the bound of steps at ${place} - nothing was checked\\n$`)],
} })
const RUNAWAY = "quux42\n.*zorb.*qqq\n", long = (n) => `zorb ${"a".repeat(n)}`
// names that start as every letter does, so that a long line gives a rule without its words a start at almost each unit
const ABC = "abcdefghijklmnopqrstuvwxyz"
const names = (n) => Array.from({ length: n }, (_, i) => `${ABC[i % 26]}qz${i}x`)
const prose = `${ABC} `.repeat(75_000)

const SCENARIOS = [
	G("NAMED: a class in a later alternative under (?-i: keeps the group's flags (V8 takes those outside)", [files({ m: "Bzorb\n" }), { args: ["--message", "m"], apart: { node: [1, /1 private word\(s\)[\s\S]*message:1 \(rule 1\)/], port: [0, /1 rule\(s\), nothing matched/] } }], { list: "(?-i:a|[bc])zorb\n" }),
	G("its control: the class alone under (?-i: is read alike", [files({ m: "Borb\n", n: "borb\n", o: "Bzorb\n" }), run("--message", "m"), run("--message", "n"), run("--message", "o")], { list: "(?-i:[bc]orb)\n(?-i:[bc])zorb\n" }),
	G("NAMED: the bound of steps says which rule and where, never the text", [
		files({ m: `ok\n${long(5000)}\n`, u: `ok\n${long(500)}\n` }),
		runaway("message:2", "--message", "m"),
		run("--message", "u"),
		runaway("a ref name", "--ref", long(5000)),
		commit({ "big.txt": `a\nb\n${long(5000)}\n` }),
		runaway("big\\.txt:3", "--tree"),
		runaway("big\\.txt:3", "--commits"),
		sh("git rm -q big.txt && git commit -q -m x"),
		commit({ "big.bin": `\0${long(5000)}\0` }),
		runaway("big\\.bin \\(binary, its printable runs\\)", "--tree"),
	], { list: RUNAWAY }),
	G("NAMED: the bound in a marked UTF-16 file", [
		add({ u16: Buffer.from(`\ufeff${long(5200)}\n`, "utf16le") }),
		runaway("u16 \\(binary, its printable runs\\)", "--tree"),
	], { list: RUNAWAY }),
	G("NAMED: the bound in a name only the tree holds", [
		// rev-list names the blob once, by its first name. The second is too long for a file on disk.
		{ do: (D) => {
			const blob = git(D, ["hash-object", "-w", "--stdin"], clean)
			const tree = git(D, ["mktree"], `100644 blob ${blob}\ta\n100644 blob ${blob}\t${long(5200)}\n`)
			git(D, ["update-ref", "refs/tags/only-tree", tree])
		} },
		runaway("a name in tree [0-9a-f]{7}", "--commits", "refs/tags/only-tree"),
	], { list: RUNAWAY }),
	G("NAMED: the bound in the text of a commit", [
		// Root commit: tree, author, committer, blank, subject, blank, then the long line.
		commit({}, `subject\n\n${long(5200)}\n`),
		runaway("[0-9a-f]{7} commit object:7", "--commits"),
	], { list: RUNAWAY }),
	G("NAMED: a path that matches is masked where the bound is met in its file", [commit({ "d/quux42.txt": `${long(5000)}\n` }), { args: ["--tree"], apart: { node: [1, /<a path matching rule 1> - the PATH itself/], port: [2, /^✗ leak-check FAILED \(--tree\): rule 2 passes the bound of steps at <a path matching rule 1>:1 - nothing was checked\n$/] } }], { list: RUNAWAY }),
	// no file of such a name can be on disk: the index alone holds it
	G("NAMED: the bound met in a path itself does not print the path", [commit({ "a.txt": clean }), sh(`blob=$(git rev-parse HEAD:a.txt) && long=zorb && for i in $(seq 1 30); do long="$long/$(printf 'a%.0s' $(seq 1 200))"; done && git update-index --add --cacheinfo "100644,$blob,$long"`), runaway("a path, blob [0-9a-f]{7}", "--staged"),
		// the program stops at the path, Node goes on to read the blobs: the git calls are not compared here
		sh("rm .calls")], { list: RUNAWAY }),
	G("NAMED: a lazy count met by two thousand starts", [files({ m: `${"zorb aaaaaaaaaaaaaaaaaaa ".repeat(2000)}\n` }), { args: ["--message", "m"], apart: { node: [0, /nothing matched/], port: [2, /^✗ leak-check FAILED \(--message\): rule 1 passes the bound of steps at message:1 - nothing was checked\n$/] } }], { list: "zorb.*?qqq\n" }),
	// a rule that is a list of names keeps the words a line must hold to be tried at all
	G("a rule of 300 names, a line of 2 MB with none of them, and the last one on the next line", [files({ c: `${prose}\n`, m: `${prose}\nx ${names(300)[299]} y\n` }), run("--message", "c"), run("--message", "m")], { list: `${names(300).join("|")}\n` }),
	// a line that holds a name is read by the rule from every start: 30 names on 2 MB of letters are past the bound too
	G("NAMED: a list of names whose word is in a line of 2 MB is past the bound", [files({ m: `${prose} ${names(30)[29]}\n` }), { args: ["--message", "m"], apart: { node: [1, /message:1 \(rule 1\)/], port: [2, /^✗ leak-check FAILED \(--message\): rule 1 passes the bound of steps at message:1 - nothing was checked\n$/] } }], { list: `${names(30).join("|")}\n` }),
	G("a rule of 30 names, the last one in the text", [files({ m: `x ${names(30)[29]} y\n` }), run("--message", "m")], { list: `${names(30).join("|")}\n` }),
	G("a rule of 600 names, more than its words are kept for, the last one in the text", [files({ m: `x ${names(600)[599]} y\n` }), run("--message", "m")], { list: `${names(600).join("|")}\n` }),
	// ── branches nothing else plays ──
	G("a SHA-256 repository", [sh("rm -rf .git && git init -q -b main --object-format=sha256"), commit({ "a.txt": "same\n", [`sub/${W}.txt`]: "same\n" }), run("--commits"), run("--tree", "HEAD"), run("--tree"), run("--all-cached"), add({ "b.txt": said }), run("--staged")]),
	G("a run of exactly four characters in a binary", [commit({ "four.bin": "\0zorb\0", "three.bin": "\0zor\0" }), run("--tree")], { list: "zorb\n" }),
	G("a word that spans a tab in a binary", [commit({ "t.bin": "\0zor\tlax\0" }), run("--tree")], { list: "zor\\tlax\n" }),
	// ── the mark and the scanner's own bytes ──
	G("the mark: the other scanner's is not believed, its own is", [commit({ "a.txt": clean }), run("--all-cached"), histories(1), theirs, histories(2), run("--all-cached"), histories(3), run("--all-cached"), histories(3)]),
	G("the mark: a scanner one byte longer reads the whole history again", [commit({ "a.txt": clean }), run("--all-cached"), run("--all-cached"), histories(1), longer, histories(2), run("--all-cached"), histories(3)]),
	// ── every mode, with the word and without it ──
	G("ref: a name", [run("--ref", `refs/heads/${W}`), run("--ref", "refs/heads/Quux42-x"), run("--ref", "refs/heads/main"), run("--ref", ""), run("--ref"), run("--ref", `a\n\n${W}\nb frobnoz ${W}`)]),
	G("message: a file, stdin, and what cannot be read", [files({ m: said, c: clean, e: "", n: `no end ${W}`, r: `a\r\n${W}\r\n` }), run("--message", "m"), run("--message", "c"), run("--message", "e"), run("--message", "n"), run("--message", "r"), run("--message", "none"), run("--message", ".git"), run("--message", ""), run("--message"), { args: ["--message", "-"], stdin: said }, { args: ["--message", "-"], stdin: clean }, { args: ["--ref", "-"], stdin: said }]),
	G("message: the word", [files({ m: said }), run("--message", "m")]),
	G("message: its control, the word taken out", [files({ m: said.replaceAll(W, "").replace(/QUUX42|FrobNiz/g, "") }), run("--message", "m")]),
	G("tree: tracked files on disk", [commit({ "a.txt": said, "dir/b.txt": clean }), run("--tree"), run("--tree", ""), { args: ["--tree"], in: "dir" }, files({ "a.txt": clean }), run("--tree"), files({ "a.txt": clean, "untracked.txt": said }), run("--tree")]),
	G("tree: of a commit", [commit({ "a.txt": said }), commit({ "a.txt": clean }), run("--tree", "HEAD"), run("--tree", "HEAD~1"), run("--tree", "main"), run("--tree", "nothing"), run("--tree", "--all")]),
	G("staged: what the next commit carries", [commit({ "a.txt": clean }), run("--staged"), add({ "a.txt": said, "b c.txt": clean, [`d/${W}.md`]: clean, "bin.dat": "x\0x" }), run("--staged"), add({ "a.txt": `${clean}more\n`, "bin.dat": "y" }), run("--staged"), sh(`git rm -q --cached "d/${W}.md"`), run("--staged")]),
	G("staged: before the first commit", [add({ "a.txt": said }), run("--staged")]),
	G("commits: every object of a range", [commit({ "a.txt": said }, `first\n\n${W} in a message`), commit({ "a.txt": clean }), commit({ "b.txt": clean }, "third"), run("--commits"), run("--commits", "HEAD"), run("--commits", "HEAD~1..HEAD"), run("--commits", "HEAD~2..HEAD"), run("--commits", "HEAD ^HEAD~2"), run("--commits", "HEAD..HEAD"), run("--commits", "^HEAD HEAD"), run("--commits", "--all"), run("--commits", ""), run("--history"), run("--history", "HEAD~1..HEAD"), run("--commits", " HEAD"), run("--commits", "HEAD "), run("--commits", "bad"), run("--commits", "--max-count=0 HEAD")]),
	G("commits: its control", [commit({ "a.txt": clean }), run("--commits")]),
	// what a push can send besides commits
	G("commits: a raw blob, a raw tree", [commit({ "d/a.txt": said }), run("--commits", "HEAD:d/a.txt"), run("--commits", "HEAD^{tree}"), run("--commits", "HEAD:d")], { shows: [/private word/] }),
	G("staged: a file that became a link", [commit({ "a.txt": clean }), sh(`rm a.txt && ln -s /x/${W} a.txt && git add a.txt`), run("--staged")], { shows: [/private word/] }),
	// one planted place of each kind: a message, a tag's, a name in a tree, a blob a later commit removed, the newest, a large one
	G("commits: no place is lost at any chunk bound", [
		commit({ "gone.txt": `${W}\n` }), sh("git rm -q gone.txt && git commit -q -m removed"),
		commit({ "big.txt": `${"filler line of clean text\n".repeat(40)}${W}\n${"filler line of clean text\n".repeat(40)}` }, `a large one ${W}`),
		commit({ "c0.txt": "0\n", "c1.txt": "11\n", "c2.txt": "222\n", [`d/${W}.md`]: "3333\n" }),
		commit({ "newest.txt": `${W}\nclean\n` }),
		sh(`git tag -a v1 -m 'notes ${W}'`),
		...["1", "1000", "100000000", null].map((v) => ({ args: ["--commits", "HEAD v1"], env: { CLAUDE_COMM_LEAK_CHUNK_BYTES: v } })),
	], { shows: [/gone\.txt:1/, /newest\.txt:1/, /big\.txt:41/, /commit object:\d/, /tag object:\d/, /the PATH itself/] }),
	// 32 blobs of 1 MiB and one byte, above the default bound by 24 KB: two calls to `cat-file --batch`, seen in the git calls
	G("commits: at the default bound, a history above 32 MiB is read in two chunks", [{ do: (D) => {
		const size = 1024 * 1024 + 1, line = "a plain line of clean filler text here\n"
		for (let i = 0; i < 32; i++) {
			const tail = i === 0 ? `\n${W}\n` : `\n${i}\n`, head = line.repeat(Math.floor((size - tail.length) / line.length))
			git(D, ["update-index", "--add", "--cacheinfo", `100644,${git(D, ["hash-object", "-w", "--stdin"], head + "x".repeat(size - tail.length - head.length) + tail)},f${String(i).padStart(2, "0")}.txt`])
		}
		git(D, ["commit", "-q", "--no-verify", "-m", "large"])
	} }, run("--commits")], { shows: [/f00\.txt:\d+/] }),
	G("commits: the author of a commit", [sh(`git commit -q --allow-empty -m x --author='${W} <a@example.invalid>'`), run("--commits")]),
	G("commits: an annotated tag, and a tag of a blob", [commit({ "a.txt": clean }), sh(`git tag -a v1 -m 'release ${W}' && echo 'quux42' | git hash-object -w --stdin | xargs git tag blobtag && git tag -a v2 -m 'tag of a tag' v1`), run("--commits", "v1"), run("--commits", "v2"), run("--commits", "blobtag"), run("--commits", "HEAD")]),
	G("commits: a second name of one content is in a tree alone", [commit({ "a.txt": "same\n", [`sub/${W}.txt`]: "same\n", "quux42/x": "other\n" }), run("--commits"), run("--tree", "HEAD")]),
	G("commits: a replaced commit is read as it is", [commit({ "a.txt": said }), commit({ "a.txt": clean }), sh("git replace HEAD~1 HEAD"), run("--commits")]),
	G("more hits than are listed", [commit({ "many.txt": `${W}\n`.repeat(45) }), run("--tree"), run("--commits")]),
	// ── paths ──
	G("a path that matches is masked", [commit({ [`${W}.txt`]: said, [`d/${W}/quux42.md`]: clean }), run("--tree"), run("--tree", "HEAD"), run("--commits"), sh("git commit -q --allow-empty -m x"), run("--all-cached")]),
	G("a path with a line end and the word", [commit({ [`a\n${W}\nb`]: clean }), run("--tree"), run("--commits"), run("--staged")]),
	G("a name that is no UTF-8", [sh(`printf '${W}\\n' > "$(printf 'n\\377m')" && printf 'x' > "$(printf 'z\\302')" && git add -A . ':!.bin' ':!.calls' ':!.words' ':!.comm' ':!app' ':!web' ':!R.md'`), run("--tree"), run("--staged"), sh("git commit -q -m x"), run("--commits"), run("--tree")]),
	G("a deleted file, and one whose folder became a file", [commit({ "a.txt": said, "d/b.txt": said }), sh("rm -r a.txt d && echo x > d"), run("--tree")]),
	G("a gitlink: its path, not its content", [commit({ "a.txt": clean }), sh(`git update-index --add --cacheinfo 160000,$(git rev-parse HEAD),sub/${W} && git update-index --add --cacheinfo 160000,0123456789012345678901234567890123456789,lib`), run("--staged"), run("--tree"), sh("git commit -q -m x"), run("--commits"), run("--tree")]),
	G("a symlink is read by its own text", [commit({ "a.txt": clean }), sh(`ln -s /nowhere/${W}/x l && ln -s a.txt m && git add l m`), run("--tree"), run("--staged"), sh("git commit -q -m x"), run("--commits")]),
	G("an unmerged file has one entry a stage", [commit({ "a.txt": "base\n" }), sh(`git checkout -q -b other && echo ${W} > a.txt && git commit -q -am o && git checkout -q main && echo ours > a.txt && git commit -q -am m && ! git merge -q other`), run("--tree"), run("--staged")]),
	// ── files that cannot be read: exit 5, and 1 with them ──
	G("unread: no read bit, a FIFO, a folder", [commit({ "a.txt": clean, "f.txt": clean, "p.txt": clean, "s.txt": clean }), sh("chmod 000 a.txt && rm f.txt && mkdir f.txt && echo x > f.txt/y && rm p.txt && mkfifo p.txt"), run("--tree"), run("--all-cached"), sh("chmod 644 a.txt"), run("--tree")]),
	G("unread: and a hit", [commit({ "a.txt": clean, "b.txt": said }), sh("chmod 000 a.txt"), run("--tree")]),
	G("unread: its control", [commit({ "a.txt": clean }), run("--tree")]),
	G("unread: a staged blob git does not hold", [commit({ "a.txt": clean }), sh("git update-index --add --cacheinfo 100644,0123456789012345678901234567890123456789,gone && git update-index --add --cacheinfo 100644,1123456789012345678901234567890123456789,gone2"), run("--staged")]),
	G("unread: its git cannot list what was deleted", [commit({ "a.txt": clean, "b.txt": clean }), sh("rm a.txt b.txt"), fake('"ls-files -d") echo secret >&2; exit 3;;'), run("--tree"), fake('"ls-files -d") kill -9 $$;;'), run("--tree")]),
	// ── bytes ──
	G("UTF-16 by its mark, both orders", [commit({ "le.txt": Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(said, "utf16le")]), "be.txt": Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(said, "utf16le").swap16()]), "cjk.txt": Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("漢字漢字\n漢字", "utf16le")]), "odd.txt": Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(W, "utf16le"), Buffer.from([0x41])]), "short.txt": Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("xq\n", "utf16le")]) }), run("--tree"), run("--commits")]),
	G("UTF-16 with no mark, in both orders and both places", [commit({ "a": Buffer.from(`hello ${W} there`, "utf16le"), "b": Buffer.concat([Buffer.from([7]), Buffer.from(`hello quux42 there`, "utf16le")]), "c": Buffer.from(`hello ${W}`, "utf16le").swap16(), "d": Buffer.concat([Buffer.from([7]), Buffer.from(`hello frobnoz`, "utf16le").swap16()]) }), run("--tree"), run("--commits"), run("--staged")]),
	G("one NUL anywhere, and short words in a binary", [commit({ "n.mjs": `const a = "\0"\n// ${W}\n`, "short": "\0\0axqb\0\0", "shorttext": "axqb\n", "runs": Buffer.from(`\x01\x02abc\x03${W}\x7f\xff\0ZORB\0LAX\0zor\0`, "latin1"), "latin1": Buffer.from(`\0caf\xe9 ${W}\0`, "latin1") }), run("--tree")]),
	G("a binary with no run, and a rule that takes the empty text", [commit({ "empty-runs": "\0\x01a\x02\0" }), run("--tree")], { list: "^$\nzzzz\n" }),
	G("an invalid byte beside the word", [commit({ "a.txt": Buffer.concat([Buffer.from([0xc3]), Buffer.from(W), Buffer.from([0xff, 0xfe, 0x0a]), Buffer.from([0xe2, 0x82]), Buffer.from("quux42\n")]) }), run("--tree"), run("--commits")]),
	G("the last line with no end, and an empty file", [commit({ "a.txt": `x\n${W}`, "e.txt": "", "nl.txt": "\n\n\n" }), run("--tree")]),
	G("binary: the word across chunks of every size", [commit({ "big.bin": Buffer.concat([Buffer.alloc(70_000, 0), Buffer.from(W), Buffer.alloc(70_000, 1)]), "a.txt": `${"x".repeat(100_000)}${W}\n`, "b.txt": "quux42\n" }), ...["1", "100", "70000", "1000000", "999999999999999"].map((v) => ({ args: ["--commits"], env: { CLAUDE_COMM_LEAK_CHUNK_BYTES: v } })), { args: ["--staged"], env: { CLAUDE_COMM_LEAK_CHUNK_BYTES: "1" } }]),
	S("the chunk variable that is no positive integer", { env: ENV, steps: [repo(), ...["", "0", "-1", "1.5", "32M", "01", " 5", "1234567890123456", "abc", "1e3", "0x10"].map((v) => ({ args: ["--tree"], env: { CLAUDE_COMM_LEAK_CHUNK_BYTES: v } })), ...[["--staged"], ["--ref", "refs/heads/x"], ["--commits"]].map((args) => ({ args, env: { CLAUDE_COMM_LEAK_CHUNK_BYTES: "32M" } })), { args: ["--nothing"], env: { CLAUDE_COMM_LEAK_CHUNK_BYTES: "x" } }, { args: ["--hooks-dir"], env: { CLAUDE_COMM_LEAK_CHUNK_BYTES: "x" } }, settle] }),
	// ── rules as JavaScript reads them, in `i` ──
	G("rules as JavaScript reads them", [files({ m: ["ÉCLAIR", "éclair", "Straße STRASSE", "Kelvin k K", "ſ s", "foobar foobaz", "foo.bar fooXbar", "colour color", "ab12ab", "x aaab", "(par)", "a#b", "tab\there", "prefix-END", "END-prefix", "ssss", "Δelta δelta", "ǅ ǆ", "prix 100 €", "secretive secret", "@@", "under_score"].join("\n") }), run("--message", "m")], {
		list: "éclair\nstrasse\n\\u212a\n^s$\nfooba[rz]\\b\nfoo\\.bar\ncolou?r\n(ab)\\d+\\1\n(?<!a)aab\n\\(par\\)\na#b\ntab\\there\n(?=prefix)prefix-end$\nend(?!ing)-\n(?:ss){2}\nδelta\nǆ\n\\d+ €\n\\bsecret(?!ive)\n@{2}\nunder_score|nothing\n   spaced out   \n# a comment\n[^\\s\\S]\n.{3000}\n(?i:ab)c\n(?-i:ZZTOP)\n[a-c]{3}x\nzz|yy|xx\n(?:one|two){2,}\n\\d\\d\n" }),
	G("the list with a mark and other line ends", [files({ m: said }), run("--message", "m")], { list: `﻿${W}\r\n  \r\nfrobniz\r\n` }),
	// ── not armed: 3 and 4 ──
	S("not armed: no list, an empty one, comments alone", { env: ENV, steps: [repo(), { args: ["--tree"], env: { CLAUDE_COMM_PRIVATE_WORDS: "$D/none" } }, files({ ".words": "" }), run("--tree"), files({ ".words": "\n  # x\n\n" }), run("--ref", W), { args: ["--tree"], env: { CLAUDE_COMM_PRIVATE_WORDS: "$D/.git" } }, sh("mkfifo fifo"), { args: ["--tree"], env: { CLAUDE_COMM_PRIVATE_WORDS: "$D/fifo" } }, sh("echo x > shut && chmod 000 shut"), { args: ["--tree"], env: { CLAUDE_COMM_PRIVATE_WORDS: "$D/shut" } }, { args: ["--tree"], env: { CLAUDE_COMM_PRIVATE_WORDS: "" } }, { args: ["--tree"], env: { CLAUDE_COMM_PRIVATE_WORDS: "", HOME: "" } }, { args: ["--tree"], env: { CLAUDE_COMM_PRIVATE_WORDS: null, HOME: null } }, settle] }),
	G("the list under HOME", [{ do: (D, { H }) => { write(H, ".config/claude-comm/private-words", `${W}\n`) } }, { args: ["--ref", W], env: { CLAUDE_COMM_PRIVATE_WORDS: "" } }]),
	G("not armed: rules that are no expressions", [files({ ".words": "ok\n(\n# c\n*\nfine\n[\n" }), run("--ref", W), run("--tree"), files({ ".words": "a{2,1}\n" }), run("--tree")]),
	// ── the command line ──
	G("the command line refused", [run(), run(""), run("--nothing"), run("–tree"), run("—staged", "x"), run("−ref"), run("--staged", "x"), run("--all-cached", "x", "y"), run("--install-hooks", "--bare"), run("--tree", "a", "b"), run("", "a", "b"), run("tree"), run("--help")]),
	S("no repository", { env: { ...ENV, GIT_CEILING_DIRECTORIES: "$D" }, steps: [repo(), sh("rm -rf .git"), run("--tree"), run("--staged"), run("--commits"), run("--all-cached"), run("--tree", "HEAD"), run("--hooks-dir"), run("--hooks-check"), run("--install-hooks"), run("--ref", "x")] }),
	G("no commit yet", [run("--commits"), run("--all-cached"), run("--tree"), run("--staged")]),
	// ── a git that dies, or answers wrong ──
	G("git dies", [commit({ "a.txt": said, "b.txt": clean }), fake(`"cat-file --batch") echo "fatal: ${W}" >&2; exit 1;;`), run("--commits"), fake('"cat-file --batch") kill -9 $$;;'), run("--commits"), fake(`"cat-file --batch-check") echo "${W}" >&2; exit 128;;`), run("--commits"), fake('"rev-list --objects") printf "abc"; exit 2;;'), run("--commits"), fake('"ls-files -s") exit 7;;'), run("--tree"), fake('"rev-parse --show-toplevel") exit 7;;'), run("--tree"), fake('"diff --cached") exit 9;;'), run("--staged"), { args: ["--tree"], env: { PATH: "/nowhere" } }, { args: ["--hooks-dir"], env: { PATH: "/nowhere" } }]),
	G("git answers wrong", [commit({ "a.txt": clean }), ...[
		'"cat-file --batch-check") cat >/dev/null; echo "one blob 1"; exit 0;;',
		'"cat-file --batch-check") sed "s/$/ blob 3/"; exit 0;;',
		'"cat-file --batch-check") sed "s/^./0/;s/$/ blob 3/"; exit 0;;',
		'"cat-file --batch-check") sed "s/$/ missing/"; exit 0;;',
		'"cat-file --batch-check") sed "s/$/ ambiguous/"; exit 0;;',
		'"cat-file --batch-check") sed "s/$/ blob x/"; exit 0;;',
		'"cat-file --batch-check") sed "s/$/ blob/"; exit 0;;',
		'"cat-file --batch-check") /usr/bin/git "$@"; echo; exit 0;;',
		'"cat-file --batch") /usr/bin/git "$@" | head -c 100; exit 0;;',
		'"cat-file --batch") /usr/bin/git "$@"; echo; exit 0;;',
		'"cat-file --batch") /usr/bin/git "$@" | sed "\\$ s/^$/X/"; exit 0;;',
		'"cat-file --batch") sed "s/$/ blob 0/"; exit 0;;',
		'"cat-file --batch") cat >/dev/null; exit 0;;',
		'"diff --cached") printf ":100644 100644 a b\\000p\\000"; exit 0;;',
		'"diff --cached") printf ":100644 100644 0000000000000000000000000000000000000000 0000000000000000000000000000000000000000 M\\000p\\000"; exit 0;;',
		'"ls-files -s") printf "no tab here\\000100644 x 0\\tgone\\000"; exit 0;;',
	].flatMap((f) => [fake(f), run("--commits"), run("--staged"), run("--tree")])], { shows: [/could not size every object/, /answered for another object/, /changed or could not be read between sizing and reading/, /was cut short/, /sent more than was asked/, /could not find an object that rev-list listed/] }),
	G("a tree object that is corrupt", [commit({ "a.txt": clean }), fake('"cat-file --batch") /usr/bin/git "$@" | tr "\\000" x; exit 0;;'), run("--commits")], { shows: [/a tree object is corrupt/] }),
	// ── the mark ──
	G("the mark: written, believed, and read on from", [commit({ "a.txt": clean }), run("--all-cached"), run("--all-cached"), commit({ "b.txt": said }), run("--all-cached"), commit({ "b.txt": clean }), run("--all-cached"), files({ ".words": "nothing-like-it\n" }), run("--all-cached"), run("--all-cached"), sh("git checkout -q --orphan other && git commit -q --allow-empty -m o"), run("--all-cached")]),
	G("the mark: a new rule reads all history again", [commit({ "a.txt": "zebra\n" }), commit({ "a.txt": clean }), run("--all-cached"), files({ ".words": `${W}\nzebra\n` }), run("--all-cached")]),
	G("the mark: a word in the tree, a clean history", [commit({ "a.txt": clean }), files({ "a.txt": said }), run("--all-cached"), run("--all-cached")]),
	G("the mark: a history that is not clean is not marked", [commit({ "a.txt": said }), commit({ "a.txt": clean }), run("--all-cached"), run("--all-cached")]),
	G("the mark: that cannot be written", [commit({ "a.txt": clean }), sh("mkdir .git/leak-check-clean"), run("--all-cached"), files({ "a.txt": said }), run("--all-cached"), sh("chmod 000 a.txt"), run("--all-cached")]),
	G("the mark: garbage in it", [commit({ "a.txt": clean }), files({ ".git/leak-check-clean": "x" }), run("--all-cached"), files({ ".git/leak-check-clean": "" }), run("--all-cached"), files({ ".git/leak-check-clean": "a b c d\n" }), run("--all-cached")]),
	G("the mark: from a subfolder", [commit({ "d/e/a.txt": clean }), { args: ["--all-cached"], in: "d/e" }, { args: ["--all-cached"], in: "d/e" }, run("--all-cached")]),
	// ── the hooks ──
	G("hooks: installed and checked", [run("--hooks-check"), run("--hooks-dir"), run("--install-hooks"), run("--hooks-check"), sh("echo '#' >> .git/hooks/pre-push"), run("--hooks-check"), sh("chmod -x .git/hooks/commit-msg && rm .git/hooks/pre-commit && rm .git/hooks/pre-merge-commit && mkdir .git/hooks/pre-merge-commit"), run("--hooks-check"), sh("rmdir .git/hooks/pre-merge-commit"), run("--install-hooks"), run("--hooks-check"), sh("chmod 001 .git/hooks/commit-msg"), run("--hooks-check"), sh("chmod 000 .git/hooks/commit-msg && chmod 500 .git/hooks/pre-push"), run("--hooks-check")]),
	G("hooks: a folder that cannot be written", [sh("chmod 500 .git/hooks"), run("--install-hooks")]),
	...["my/hooks", "$D/abs-hooks", "~/h", "~x"].map((p, i) => G(`hooks: core.hooksPath ${i}`, [sh(`git config core.hooksPath '${p.replace("$D", "'\"$D\"'")}'`), run("--hooks-dir"), ...(p.startsWith("~/") ? [] : [run("--install-hooks"), run("--hooks-check")]), { args: ["--hooks-dir"], env: { HOME: "$D/h$&$$x$`$'$1" } }, { args: ["--hooks-dir"], env: { HOME: "" } }])),
	G("hooks: a worktree and a subfolder", [commit({ "d/a.txt": clean }), sh("git worktree add -q wt"), { args: ["--hooks-dir"], in: "wt" }, { args: ["--install-hooks"], in: "wt/d" }, { args: ["--hooks-check"], in: "d" }, { args: ["--hooks-dir"], in: ".git" }, { args: ["--tree"], in: "wt" }, { args: ["--all-cached"], in: "wt" }]),
]

// the digest the mark is keyed by, on every length about a block's end
const DIGESTS = [[], [""], ["abc"], ["a", "", "bc"], ["é😀\ud800x"], ...Array.from({ length: 200 }, (_, n) => ["x".repeat(n)]), ...[55, 56, 63, 64, 65].map((n) => ["y".repeat(n), "\0", "z".repeat(n * 3)]), ["q".repeat(1_000_000), "tail"]]
SCENARIOS.push(S("the digest, against V8's", { steps: [{ probe: "sha256", lines: DIGESTS }] }))

const CONTROLS = [
	{ name: "says clean where a word is", body: '"$REAL" "$@" >/dev/null 2>&1; echo "✓ leak-check $2: 4 rule(s), nothing matched"; exit 0', scenario: "message: the word", red: /exit|stdout|stderr/ },
	{ name: "says one word otherwise", body: '"$REAL" "$@" 2> "$0.err"; code=$?; sed "s/private word/private thing/" "$0.err" >&2; exit $code', scenario: "message: the word", red: /stderr/ },
	{ name: "leaves a file undone", body: '"$REAL" "$@"; code=$?; rm -f .git/leak-check-clean; exit $code', scenario: "the mark: written, believed, and read on from", red: /only Node/ },
]

// ── histories mixed from pieces ─────────────────────────────────────────────────────────────────────────────────────
const BITS = [W, W.toUpperCase(), "ZorB", "lax", "quux42", "quux4", "frobniz", "frobnoz", "xq", "x", "q", " ", " ", "\n", "\n", "\0", "\r", "\t", "é", "Ü", "a", "b", "z", "\u2028"]
function content(rnd) {
	const t = Array.from({ length: Math.floor(rnd() * 12) }, () => any(rnd, BITS)).join("")
	const way = rnd()
	if (way < 0.55) return Buffer.from(t)
	if (way < 0.65) return Buffer.from(t, "utf16le")
	if (way < 0.72) return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(t, "utf16le")])
	if (way < 0.79) return Buffer.concat([Buffer.from([0x01]), Buffer.from(t, "utf16le").swap16()])
	if (way < 0.9) return Buffer.concat([Buffer.from([0, 0xc3]), Buffer.from(t), Buffer.from([0xff, 1])])
	return Buffer.from(Array.from({ length: Math.floor(rnd() * 200) }, () => Math.floor(rnd() * 256)))
}
const RULES = [W, "\\bquux42\\b", "frobn[io]z", "xq", "é", "^a", "b$", "z{2}", "a.b", "(?:x|q){3}", "zorb(?=lax)", "lax(?!z)", "(?<=q)x", "(x)\\1", "ü+", "^$", "q u"]
function mixed(rnd) {
	const name = () => any(rnd, ["a", "b", "c", `${W}`, "d/e", "d/f", "quux42", "xq", "é"]) + any(rnd, ["", ".txt", ".bin"])
	const some = () => Object.fromEntries(Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => [`f/${name()}`, content(rnd)]))
	const list = `${Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => any(rnd, RULES)).join("\n")}\n`
	const env = rnd() < 0.3 ? { CLAUDE_COMM_LEAK_CHUNK_BYTES: any(rnd, ["1", "20", "100"]) } : {}
	const one = (...args) => ({ args, env })
	const safe = (map) => ({ do: (D, c) => { for (const [rel, v] of Object.entries(map)) { try { commit({ [rel]: v }, "m").do(D, c) } catch {} } } })
	const first = some(), second = some(), staged = some()
	return G("mix", [safe(first), safe(second), { do: (D) => { for (const [rel, v] of Object.entries(staged)) { try { add({ [rel]: v }).do(D) } catch {} } } }, one("--staged"), one("--tree"), one("--commits"), one("--tree", "HEAD"), one("--all-cached"), one("--all-cached")], { list })
}

export const tool = { word: "leak-check", script: "leak-check.mjs", sources: ["leak-check.mjs"], coverControl: "unread: no read bit, a FIFO, a folder", throwControl: "unread: no read bit, a FIFO, a folder",
	// `main` refuses a mode it does not know before `check` is called
	unreached: [/unknown mode/], scenarios: SCENARIOS, controls: CONTROLS, mixed }
