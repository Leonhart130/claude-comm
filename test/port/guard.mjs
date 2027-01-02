/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox relay-guard` against bin/relay-guard.mjs. The git repositories are
 * made under the throwaway home. Compare .git around each read, never across independently dated fixtures.
 */
import { writeFileSync, mkdirSync, utimesSync, chmodSync, symlinkSync, rmSync } from "node:fs"
import { join, dirname } from "node:path"
import { execFileSync } from "node:child_process"
import { AGENTS, S, any, PAST, aged } from "./core.mjs"

const probe = (fn, lines, more = {}) => ({ probe: fn, lines, ...more })
const relay = (handoff, agent = "app", more = {}) => ({ leader: "leader", agents: AGENTS, relay: { [agent]: { handoff } }, ...more })
const NOTES = "# Notes\n\n## Handoff 12\nread this\n\n## ▶ NEXT\n- one\n"
const ask = ["--agent", "app"]
/** One declaration, asked for the agent "app". */
const judged = (name, handoffs, more = {}) => S(name, {
	files: { "app/n.md": NOTES, ...more.files, ...Object.fromEntries(handoffs.map((h, i) => [`c/${i}`, JSON.stringify(relay(h))])) },
	steps: handoffs.flatMap((_, i) => [{ do: (D) => writeFileSync(join(D, ".comm", "config.json"), JSON.stringify(relay(handoffs[i]))) }, ask]), ...more.sc })

// ── git ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const gitEnv = (H, at) => ({ PATH: "/usr/bin:/bin", HOME: H, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid", GIT_AUTHOR_DATE: `${at} +0000`, GIT_COMMITTER_DATE: `${at} +0000` })
/** $H/repo: `commits` as [minutes ago, { path: content }], then `after` written and not committed. */
const repo = (commits, after = {}, staged = []) => ({ do: (D, { H }) => {
	const R = join(H, "repo")
	rmSync(R, { recursive: true, force: true })
	mkdirSync(R)
	const put = (rel, v) => { const p = join(R, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, v) }
	const git = (at, ...args) => execFileSync("git", ["-C", R, ...args], { env: gitEnv(H, at), stdio: "ignore" })
	git(PAST, "init", "-q", "-b", "main")
	for (const [ago, files] of commits) {
		const at = Math.floor(Date.now() / 1000) - ago * 60
		for (const [rel, v] of Object.entries(files)) put(rel, v)
		git(at, "add", "-A")
		git(at, "commit", "-q", "-m", "c", "--allow-empty")
	}
	for (const [rel, v] of Object.entries(after)) v === null ? rmSync(join(R, rel)) : put(rel, v)
	for (const rel of staged) git(PAST, "add", "--", rel)
} })
const inRepo = (handoff) => relay(handoff, "app", { agents: { ...AGENTS, app: "../home/repo" } })
const guarded = (name, handoff, ...steps) => S(name, {
	// This fixture commits at an age relative to now. Its Git database differs by construction.
	ignoreBeside: ["home/repo/.git"], config: inRepo(handoff), steps: steps.flatMap((s) => [s, ask]) })
/** A stand-in for git on the PATH of one step. */
const fake = (body) => [{ do: (D, { H }) => { mkdirSync(join(H, "bin"), { recursive: true }); writeFileSync(join(H, "bin", "git"), `#!/bin/sh\n${body}\n`, { mode: 0o755 }) } }, { args: ask, env: { PATH: "$H/bin:/usr/bin:/bin" } }]

const LONG = "a very long line of a journal that goes on and on, far past sixty characters, for the cut"
const FIRST = [
	{ of: "^## ", is: "Handoff" }, { of: "^## ", is: "NEXT" }, { of: "^### ", is: "x" }, { of: "^## (?:Handoff|▶)", is: "^## Handoff \\d+$" },
	{ of: "x".repeat(50), is: "y" }, { of: "^## ", is: "z".repeat(40) }, { of: "journal", is: "journal" }, { of: "journal", is: "nothing here" }, { of: "^$", is: "^$" },
]

const SCENARIOS = [
	S("the help", { steps: [["--help"], ["--agent", "--help"], ["--nope", "--help"]] }),
	S("a bad call", { steps: [["--nope"], ["--agent", "app", "--x"], ["--x", "--agent"], ["--agent"], ["--agent", ""], ["--agent", "--agent"], ["--agent", "--nope"], ["--"]] }),
	S("no project above", { steps: [{ args: [], in: ".." }, { args: ask, in: ".." }] }),
	S("the config is broken", { config: "{nope", steps: [[], ask] }),
	S("in a folder that was removed", { config: relay({ file: "only.md" }), steps: [{ args: ask, gone: true }, { args: [], gone: true }, { args: ask, env: { CLAUDE_COMM_AGENT: "app" }, gone: true }, ask, { args: [], in: "app" }], shows: [/uv_cwd/, /only\.md is there/] }),
	S("who the session is", { config: relay({ file: "only.md" }), steps: [
		{ args: [], in: "app" }, { args: ["extra", "words"], in: "app" }, [], { args: [], in: "web" }, { args: [], in: "nobody/here" },
		{ args: [], env: { CLAUDE_COMM_AGENT: "app" } }, { args: [], env: { CLAUDE_COMM_AGENT: "ghost" } }, { args: [], env: { CLAUDE_COMM_AGENT: "  " }, in: "app" },
		ask, { args: ["--agent", "app"], in: "web" }, ["x", "--agent", "app", "y"]] }),
	S("a name with spaces around it", { config: relay({ file: "only.md" }, " app ", { agents: { leader: ".", " app ": "app" } }), steps: [{ args: [], in: "app" }, ["--agent", " app "]] }),
	S("not on the roster", { steps: ["ghost", "constructor", "__proto__", "0", "length"].map((a) => ["--agent", a]) }),
	S("no handoff declared", { config: relay({ file: "n" }, "web"), steps: [ask, ["--agent", "leader"]] }),
	...[["no relay", {}], ["relay is a text", { relay: "x" }], ["relay is a list", { relay: [{ handoff: {} }] }], ["the entry is a prompt", { relay: { app: "boot" } }], ["the entry is a list", { relay: { app: [] } }], ["the entry has none", { relay: { app: { at: 1 } } }], ["the entry is null", { relay: { app: null } }]]
		.map(([name, more]) => S(name, { config: { leader: "leader", agents: AGENTS, ...more }, steps: [ask] })),
	S("names every object answers to", { config: `{"leader":"leader","agents":{"leader":".","constructor":"app","__proto__":"web","0":"app"},"relay":[{"handoff":{"file":"only.md"}}]}`, steps: ["constructor", "__proto__", "0"].map((a) => ["--agent", a]) }),
	judged("a declaration that cannot be checked", [null, 1, "x", [], {}, { file: "n.md", has: "(" }, { file: " ", other: 1, written: 0, clean: [] }, { file: "n.md", first: { of: 1 } }, { file: "n.md", "T=tok": 1 }]),
	judged("is the file there", [{ file: "n.md" }, { file: "none.md" }, { file: "." }, { file: "fifo" }, { file: "shut" }, { file: "link" }, { file: "dangling" }, { file: "../R.md" }, { file: "$D" }, { file: "n.md/x" }, { file: "./a/../n.md" }, { file: "é \u2028 name" }, { file: "a\u0000b" }],
		{ files: { "app/fifo": { fifo: true }, "app/shut": { mode: 0o000, content: "x" }, "app/link": { link: "n.md" }, "app/dangling": { link: "gone" } } }),
	judged("what the file holds", ["^## ▶ NEXT$", "NEXT", "nothing", "^# Notes", "Notes$", "^## (?<n>Handoff) \\d+", "x".repeat(60), "é".repeat(39) + "😀"].map((has) => ({ file: "n.md", has }))),
	judged("the first line of a kind", FIRST.map((first) => ({ file: "j.md", first })), { files: { "app/j.md": `${NOTES}${LONG}\n` } }),
	judged("lines that end as a pc ends them", [{ file: "j.md", first: { of: "^## ", is: "x$" }, has: "x$" }, { file: "j.md", first: { of: "^## ", is: "x\\s$" } }], { files: { "app/j.md": "\ufeffa\r\n## x\r\nb\r\n" } }),
	judged("a line cut through a pair", [{ file: "j.md", first: { of: ".", is: "x" } }, { file: "j.md", first: { of: ".", is: "." } }], { files: { "app/j.md": `${"a".repeat(48)}😀😀😀😀😀😀😀\n` } }),
	judged("written recently", [{ file: "new.md", written: 30 }, { file: "old.md", written: 30 }, { file: "old.md", written: 100 }, { file: "ahead.md", written: 1 }, { file: "none.md", written: 1 }, { file: "old.md", written: 59.5, how: "see CLAUDE.md, then the board" }],
		{ files: { "app/new.md": aged(2), "app/old.md": aged(60), "app/ahead.md": aged(-10) } }),
	guarded("committed recently", { file: "n.md", committed: 30 },
		repo([[10, { "n.md": NOTES }]]), repo([[90, { "n.md": NOTES }]]), repo([[90, { "n.md": NOTES }], [5, { "other": "x" }]]), repo([[1, { "other": "x" }]], { "n.md": NOTES }), repo([], { "n.md": NOTES }), repo([[-10, { "n.md": NOTES }]])),
	guarded("nothing uncommitted", { file: "n.md", clean: ["notes", "n.md"] },
		repo([[10, { "n.md": NOTES, "notes/a": "1" }]]), repo([[10, { "n.md": NOTES, "notes/a": "1", "x": "1" }]], { x: "2" }), repo([[10, { "n.md": NOTES, "notes/a": "1" }]], { "notes/a": "2", "notes/new": "untracked" }),
		repo([[10, { "n.md": NOTES, "notes/a": "1", "notes/b": "1", "notes/c": "1", "notes/d": "1", "notes/e": "1" }]], { "n.md": "x", "notes/a": "2", "notes/b": null, "notes/c": "2", "notes/d": "2", "notes/e": "2" }),
		repo([[10, { "n.md": NOTES, [`notes/${"long".repeat(30)}`]: "1" }]], { [`notes/${"long".repeat(30)}`]: "2", "notes/added": "x" }, ["notes/added"])),
	guarded("every check at once", { file: "n.md", has: "nothing", first: { of: "^## ", is: "zz" }, written: 1, committed: 1, clean: ["."], how: "x" }, repo([[10, { "n.md": NOTES }]], { "n.md": `${NOTES}more\n` })),
	guarded("a handoff in a folder of the repository", { file: "notes/n.md", committed: 30, clean: ["notes"] }, repo([[10, { "notes/n.md": NOTES }]])),
	S("no repository", { config: relay({ file: "n.md", committed: 30, clean: ["n.md"] }), files: { "app/n.md": NOTES }, env: { GIT_CEILING_DIRECTORIES: "$D", GIT_CONFIG_NOSYSTEM: "1" }, steps: [ask] }),
	S("no git", { config: relay({ file: "n.md", committed: 30, clean: ["n.md"] }), files: { "app/n.md": NOTES }, steps: [{ args: ask, env: { PATH: "$D" } }] }),
	S("git that answers badly", { config: relay({ file: "n.md", committed: 30, clean: ["n.md"] }), files: { "app/n.md": NOTES }, steps: [
		...fake("exit 3"), ...fake("echo '  ' >&2; echo first >&2; echo second >&2; exit 128"), ...fake(`printf '%0100d' 0 >&2; exit 1`), ...fake("echo not a time"), ...fake("printf '\\n\\n'"),
		...fake("kill -KILL $$"), ...fake("echo dirty; echo >&2 why; kill -TERM $$"), ...fake("head -c 1100000 /dev/zero | tr '\\0' x"), ...fake("head -c 1100000 /dev/zero | tr '\\0' x >&2"),
		...fake("printf ' M a\\n M b\\n?? c\\n M d\\n'"), ...fake("printf '  -5  \\n'"), ...fake("printf '1e12\\n'")] }),
	S("git that is not executable", { config: relay({ file: "n.md", committed: 30 }), files: { "app/n.md": NOTES, "bin/git": { mode: 0o644, content: "x" } }, steps: [{ args: ask, env: { PATH: "$D/bin" } }] }),
	S("git that never ends", { config: relay({ file: "n.md", committed: 30 }), files: { "app/n.md": NOTES }, steps: fake("exec sleep 60") }),
	S("git answers after four seconds", { config: relay({ file: "n.md", clean: ["notes"] }), files: { "app/n.md": NOTES },
		steps: fake("exec sleep 4"), exit0: true, shows: [/notes: nothing uncommitted/] }),
	S("git lists four dirty paths", { config: relay({ file: "n.md", clean: ["."] }), files: { "app/n.md": NOTES },
		steps: fake("printf ' M a\\n M b\\n M c\\n M d\\n'"), shows: [/uncommitted: M a, M b, M c \(\+1\)/] }),
	// An empty log converts to zero. Even a window reaching back before the epoch needs a commit.
	S("empty git log with a window reaching the epoch", { config: relay({ file: "n.md", committed: 100_000_000 }), files: { "app/n.md": NOTES },
		steps: fake("exit 0"), shows: [/✗ committed +n\.md was never committed/] }),
	// git ends by itself, and something it started holds its pipes past the 10 s limit: Node keeps what it read and judges
	// the status. Each takes 10 s a side; the control holds them 3 s.
	...[["clean", { clean: ["notes"] }, "echo ' M notes/x'", 0, /uncommitted: M notes\/x/], ["committed", { committed: 30 }, "date +%s", 0, /committed 0 min ago/],
		["a complaint", { committed: 30 }, "echo why >&2", 3, /git log failed: why/]].flatMap(([name, more, says, code, shows]) => [13, 3].map((held) =>
		S(`git whose child holds its pipes ${held} s, ${name}`, { config: relay({ file: "n.md", ...more }), files: { "app/n.md": NOTES }, steps: fake(`${says}; sleep ${held} & exit ${code}`), shows: [shows] }))),
	S("the declaration, by probe", { steps: [probe("declared", [{}, { relay: 1 }, { relay: "x" }, { relay: [1, { handoff: 2 }] }, { relay: { app: { handoff: null } } }, { relay: { app: { handoff: [1] } } }, { relay: { app: [] } }, { relay: {} }]
		.flatMap((more) => ["app", "0", "1", "constructor", "length"].map((a) => [{ agents: AGENTS, ...more }, a])))] }),
	S("the checks, by probe", { files: { "app/n.md": NOTES }, steps: [{ do: (D) => utimesSync(join(D, "app", "n.md"), PAST, PAST) },
		probe("checks", [0, 29, 30, 31, 90, -5].map((min) => [{ file: "n.md", written: 30, has: "NEXT" }, "$D/app", (PAST + min * 60 + 29) * 1000]).concat([[{ file: "$D/app/n.md", written: 0.5 }, "$D", (PAST + 30) * 1000], [{ file: "n.md" }, "$D/gone", 0]]))] }),
]

// ── the controls ─────────────────────────────────────────────────────────────────────────────────────────────────────
const CONTROLS = [
	{ name: "writes in HOME during a read", scenario: "no relay", body: ': > "$HOME/read-side"; exec "$REAL" "$@"', red: /^step 1 \(--agent app\), on the same project: the program's run changed it: file ~\/home\/read-side$/ },
	{ name: "swaps a word", body: '"$REAL" "$@" | sed "s/is there/is here/"', scenario: "is the file there", red: /stdout/ },
	{ name: "exits 0 on a failed check", body: '"$REAL" "$@"; exit 0', scenario: "written recently", red: /exit/ },
	{ name: "answers one probe wrong", body: '"$REAL" "$@" | sed "s/true/false/"', scenario: "the checks, by probe", red: /stdout/ },
]

// ── the random mix: declarations and notes from pieces ───────────────────────────────────────────────────────────────
function mixed(rnd) {
	const pieces = ["## Handoff", "## ▶ NEXT", "# ", "x", " ", "\r", "\t", "é", "😀", "-", "2027", "(", "a.b", "\\", "$", "^", "*", "|", "[", "]", "+", "?"]
	const line = (n) => Array.from({ length: Math.floor(rnd() * n) }, () => any(rnd, pieces)).join("")
	const notes = Array.from({ length: Math.floor(rnd() * 12) }, () => (rnd() < 0.15 ? line(60) : line(8))).join("\n")
	const regex = () => (rnd() < 0.3 ? any(rnd, ["^## ", "NEXT$", "x+", "^$", ".", "é|😀", "(?<a>x)\\k<a>", "\\d{4}", "^\\s*-"]) : line(5) || "x")
	const handoff = () => {
		const d = { file: rnd() < 0.9 ? "n.md" : any(rnd, ["none", ".", "R.md"]) }
		if (rnd() < 0.6) d.has = regex()
		if (rnd() < 0.6) d.first = { of: regex(), is: regex() }
		if (rnd() < 0.3) d.written = any(rnd, [1, 30, 100])
		if (rnd() < 0.2) d.how = line(6) || "h"
		return d
	}
	const s = judged("mix", Array.from({ length: 10 }, handoff), { files: { "app/n.md": rnd() < 0.5 ? aged(Math.floor(rnd() * 60), notes) : notes } })
	return { ...s, name: "mix" }
}

export const tool = { word: "relay-guard", reads: () => true, script: "relay-guard.mjs", coverControl: "a bad call", scenarios: SCENARIOS, controls: CONTROLS, mixed }
