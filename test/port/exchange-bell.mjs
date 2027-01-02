/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox exchange-bell` against bin/exchange-bell.mjs: the file's own checks,
 * the peer, and the ring. NEVER a real window: kitten and its like are stand-ins (wake's), the terminal's socket names are
 * `JUDGE_SOCKETS` (never /tmp's: the program's side is the TEST build), the peer's project is a throwaway one whose bus is a
 * stand-in, and the sessions are stand-ins too. Both tools are run from a throwaway copy of bin/, so that the default channel
 * folder is never this repo's.
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, utimesSync, copyFileSync, chmodSync, existsSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir } from "node:os"
import { spawnSync } from "node:child_process"
import { S, PKG, testBuild, idle, busy, waiting, record } from "./core.mjs"
import { held } from "./oracle.mjs"
import { STUBS, ENV, box, listing, registered } from "./wake.mjs"

/** The last guard behind the stand-ins: no scenario may reach a real window. A call of one is written down and fails. */
const GUARDED = ["kitten", "kitty", "notify-send", "systemd-run", "systemctl"]
const NODE_DIR = dirname(process.execPath)

let made = null
function selfCopy() {
	if (made) return made
	const top = mkdtempSync(join(tmpdir(), "bell-self-")), self = join(top, "self")
	mkdirSync(join(self, "bin"), { recursive: true })
	for (const f of readdirSync(held().bin)) if (f.endsWith(".mjs")) copyFileSync(join(held().bin, f), join(self, "bin", f))
	process.on("exit", () => rmSync(top, { recursive: true, force: true }))
	return (made = self)
}

/** The peer's bus: says what `.who.json` holds; "SELF" among the pids is the session above whoever asks. */
const BUS = `#!/usr/bin/env node
import { readFileSync, appendFileSync } from "node:fs"
const D = process.env.BELL_D
appendFileSync(D + "/.calls", process.argv.slice(2).join(" ") + " @ " + process.cwd() + "\\n")
let said = "{}"
try { said = readFileSync(D + "/.who.json", "utf8") } catch {}
if (said.includes('"SELF"')) {
	let pid = process.ppid, found = 0
	while (pid > 1 && !found) {
		if (readFileSync("/proc/" + pid + "/cmdline", "utf8").split("\\0")[0].split("/").pop() === "claude") found = pid
		const stat = readFileSync("/proc/" + pid + "/stat", "utf8")
		pid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1])
	}
	said = said.replaceAll('"SELF"', String(found))
}
process.stdout.write(said)
`

// the judge writes no `$D` in a file: home() puts the throwaway root in. Absolute: a relative project never finds its bus (a Node defect, below)
const PEER = { project: "$D/peer", agent: "leader" }
const OUT = "exchange/p/out"
const LETTER = `${OUT}/2026-05-28-10h00-a.md`
const base = {
	[`${OUT}/2026-05-28-10h00-a.md`]: "# a letter\n",
	"exchange/p/peer.json": PEER,
	"peer/.comm/bin/comm.mjs": BUS,
	".who.json": { agents: { leader: { pids: [] } } },
}
const ring = (ref = `$D/${LETTER}`, ...more) => ["--peer", "p", "--exchange", "$D/exchange", "--ref", ref, ...more]

/** `mtime`: the local time the letter was written at, so that a stamp is late or not whatever day this runs. */
function bell(name, { files = {}, args, steps, mtime = "2026-05-28T10:00:30Z", ref = LETTER, env, home, shows, requires, sessions, before = [] } = {}) {
	const all = { ...base, ...files }
	for (const [k, v] of Object.entries(all)) if (v === null) delete all[k]
	return S(name, {
		files: all, shows, requires, sessions,
		env: { PATH: `$H/path:${NODE_DIR}:/usr/bin:/bin`, BELL_D: "$D", ...env },
		get port() { return { env: { TOOLBOX_BIN: join(selfCopy(), "bin") } } },
		home: (H, D) => {
			mkdirSync(join(H, "path"), { recursive: true })
			for (const n of GUARDED) { writeFileSync(join(H, "path", n), `#!/bin/sh\necho "${n} $*" >> "$BELL_D/.guard"\nexit 1\n`); chmodSync(join(H, "path", n), 0o755) }
			if (mtime && all[ref] !== undefined) {
				const t = Date.parse(mtime) / 1000
				try { utimesSync(join(D, ref), t, t) } catch {}
			}
			const sheet = all["exchange/p/peer.json"]
			if (typeof sheet?.project === "string") writeFileSync(join(D, "exchange/p/peer.json"), JSON.stringify({ ...sheet, project: sheet.project.replace("$D", D) }))
			home?.(H, D)
		},
		steps: [...before, ...(steps ?? [{ args: args ?? ring(`$D/${ref}`), person: true }])],
	})
}
const one = (args, more = {}) => ({ args, person: true, ...more })
const named = (name, head, more = {}) => bell(name, { files: { [`${OUT}/${name.match(/`([^`]+)`/)?.[1] ?? "x.md"}`]: head }, ref: `${OUT}/${name.match(/`([^`]+)`/)?.[1] ?? "x.md"}`, ...more })

const LINES = [
	bell("cli: --help", { steps: [one(["--help"]), one(["--nope", "--help"])], shows: [/node \.comm\/bin\/exchange-bell\.mjs --peer/] }),
	bell("cli: unknown, lookalikes, bare words", { steps: [one(["--nope"]), one(["–peer", "p"]), one(["—ref"]), one(["−x"]), one(["word"]), one(["--peer", "p", "word", "--bad"])], shows: [/nothing was done/, /an en dash/, /U\+2212/, /takes no bare words/] }),
	bell("cli: values missing", { steps: [one([]), one(["--peer"]), one(["--peer", "--ref"]), one(["--peer", ""]), one(["--peer", "p", "--exchange"]), one(["--peer", "p", "--exchange", "$D/exchange", "--ref"]), one(["--peer", "p", "--exchange", "$D/exchange", "--ref", ""]), one(["--peer", "p", "--exchange", "$D/exchange", "--project"]), one(["--peer", "p", "--exchange", "$D/exchange"])], shows: [/needs a value/, /needs --peer/, /needs --ref/] }),
	bell("cli: a peer that is no plain name", { steps: ["a/b", ".x", "a..b", "-x", "a b", "é", "x".repeat(65)].map((p) => one(["--peer", p])), shows: [/must be a plain name/] }),
	bell("cli: no channel, and the default one", { steps: [one(["--peer", "q", "--exchange", "$D/exchange"]), one(["--peer", "p", "--exchange", ""])], shows: [/no channel at/] }),
]

const DECL = [
	bell("peer: no sheet", { files: { "exchange/p/peer.json": null }, shows: [/I do not know where p lives/] }),
	bell("peer: a broken sheet, then the flags", { files: { "exchange/p/peer.json": "{" }, steps: [one(ring()), one(ring(undefined, "--project", "$D/peer", "--agent", "leader", "--print-text"))] }),
	bell("peer: flags over the sheet", { steps: [one(ring(undefined, "--agent", "ghost")), one(ring(undefined, "--project", "$D/none")), one(ring(undefined, "--agent", ""))], shows: [/does not know an agent called "ghost"/, /no bus at/] }),
	bell("peer: a sheet that names nothing", { files: { "exchange/p/peer.json": { project: "", agent: 0 } }, shows: [/I do not know where/] }),
	bell("peer: an agent that is a number", { files: { "exchange/p/peer.json": { project: "$D/peer", agent: 5 } }, steps: [one(ring(undefined, "--no-ring")), one(ring())], shows: [/5 is not rung/, /called 5/] }),
]

const REF = [
	bell("ref: outside, missing, a folder, itself", { files: { "exchange/p/in/b.md": "x", [`${OUT}/dir/x`]: "x" }, steps: [one(ring("$D/exchange/p/in/b.md")), one(ring("$D/exchange/p/out/../peer.json")), one(ring(`$D/${OUT}/none.md`)), one(ring(`$D/${OUT}/dir`)), one(ring(`$D/${OUT}`)), one(ring(`$D/${OUT}/..x`))], shows: [/must be a file inside/, /does not exist/, /is not a file/] }),
	bell("ref: relative to where it runs", { steps: [one(["--peer", "p", "--exchange", "exchange", "--ref", `./${LETTER}`, "--print-text"])], shows: [/cross-project doorbell/] }),
	bell("ref: unreadable", { files: { [LETTER]: { mode: 0, content: "x" } }, shows: [/cannot be read: .* \(EACCES\)/] }),
	bell("ref: --print-text and --no-ring", { steps: [one(ring(undefined, "--print-text")), one(ring(undefined, "--no-ring")), one(ring(undefined, "--no-ring", "--print-text", "--force", "--dry-run"))], shows: [/nothing in this message is computed/, /is not rung \(--no-ring\)/] }),
]

const STAMP = [
	named("stamp: a name an hour ahead `2026-05-28-11h00-b.md`", "x\n"),
	named("stamp: a name a minute ahead with no rest `2026-05-28-10h01`", "x\n"),
	named("stamp: a name of the minute is not late `2026-05-28-10h00-c.md`", "x\n", { args: ring(`$D/${OUT}/2026-05-28-10h00-c.md`, "--no-ring"), shows: [/is not rung/] }),
	named("stamp: a name that is no stamp `2026-05-28-23h00x.md`", "x\n", { args: ring(`$D/${OUT}/2026-05-28-23h00x.md`, "--no-ring") }),
	named("stamp: a name of one hour digit, of the next year `2027-01-01-9h05.md`", "x\n", { shows: [/the file name says 2027-01-01 9h05/] }),
	bell("stamp: the free name is taken", { files: { [`${OUT}/2026-05-28-11h00-b.md`]: "x\n", [`${OUT}/2026-05-28-10h00-b.md`]: "x", [`${OUT}/2026-05-28-09h59-b.md`]: "x" }, ref: `${OUT}/2026-05-28-11h00-b.md`, shows: [/mv -n .*09h58-b\.md'/] }),
	bell("stamp: every name is taken", { files: { [`${OUT}/2026-05-28-11h00-b.md`]: "x\n", ...Object.fromEntries(Array.from({ length: 61 }, (_, k) => { const t = new Date(Date.parse("2026-05-28T10:00:00Z") - k * 60000).toISOString(); return [`${OUT}/2026-05-28-${t.slice(11, 13)}h${t.slice(14, 16)}-b.md`, "x"] })) }, ref: `${OUT}/2026-05-28-11h00-b.md`, shows: [/every name from that minute back an hour is taken/] }),
	bell("stamp: a quote in the path", { files: { [`${OUT}/2026-05-28-11h00-it's $x.md`]: "x\n" }, ref: `${OUT}/2026-05-28-11h00-it's $x.md`, shows: [/'\\''s \$x/] }),
	named("stamp: a byline ahead `b1.md`", "# t\n\nÉcrit le 28/05/2026 à 16h32 par x\n", { shows: [/the byline says 28\/05\/2026 16h32/, /date '\+%d\/%m\/%Y %Hh%M'/] }),
	named("stamp: a byline in colons, dashed `b2.md`", "le 2026-05-29, 00:01\n", { shows: [/date '\+%Y-%m-%d %H:%M'/] }),
	named("stamp: a byline of one digit each `b3.md`", "Le 2099-01-01 12h00 (capital, not read)\nle 2/6/2026 vers 9h05\n", { shows: [/the byline says 2\/6\/2026 9h05/] }),
	named("stamp: across midnight, late by its day alone `m1.md`", "le 2026-05-29 à 00h05\n", { mtime: "2026-05-28T23:59:30Z", shows: [/was written 2026-05-28 at 23:59:30/] }),
	named("stamp: both late `2026-05-29-08h00-b4.md`", "le 2026-05-29 à 08h00\n", { shows: [/the byline too: 2026-05-29 08h00/] }),
	named("stamp: not after a letter or a mark `b5.md`", "modèle 2099-01-01 10h00\nmodèle 2099-01-01 10h00\nAnswers: le2099\n𝐀le 2099-01-01 10h00\n", { args: ring(`$D/${OUT}/b5.md`, "--no-ring"), shows: [/is not rung/] }),
	named("stamp: after a dash and a digit `b6.md`", "-le 2099-01-01 10h00\n", { shows: [/2099-01-01 10h00/] }),
	named("stamp: no time on the date's line, the next byline `b7.md`", "le 2099-01-01\n10h00\nle 2099-01-02 un 123h45 et a10h00 puis 10h005 puis 11h00.\n", { shows: [/2099-01-02 11h00/] }),
	named("stamp: the sixteenth line is not read `b8.md`", `${"\n".repeat(15)}le 2099-01-01 10h00\n`, { args: ring(`$D/${OUT}/b8.md`, "--no-ring") }),
	named("stamp: the fifteenth is `b9.md`", `${"\n".repeat(14)}le 2099-01-01 10h00\r\n`, { shows: [/2099-01-01 10h00/] }),
	named("stamp: a byline only the first `b10.md`", "le 2026-05-01 08h00\nle 2099-01-01 10h00\n", { args: ring(`$D/${OUT}/b10.md`, "--no-ring") }),
	named("stamp: a date that is no day `b11.md`", "le 2026-13-45 10h00\n", { shows: [/2026-13-45 10h00/] }),
	named("stamp: a year under a hundred is in the last century `0099-01-01-10h00.md`", "le 0099-01-01 10h00\n", { args: ring(`$D/${OUT}/0099-01-01-10h00.md`, "--no-ring") }),
	named("stamp: TZ set and empty `c1.md`", "le 2099-01-01 10h00\n", { env: { TZ: "" }, shows: [/TZ=""\)/] }),
	named("stamp: TZ Europe, the hour that exists twice `c2.md`", "le 2026-10-25 02h30\n", { env: { TZ: "Europe/Paris" }, mtime: "2026-10-25T00:45:00Z", args: ring(`$D/${OUT}/c2.md`, "--no-ring"), shows: [/is not rung/] }),
	named("stamp: TZ Europe, the hour that does not exist `c3.md`", "le 2026-03-29 02h30\n", { env: { TZ: "Europe/Paris" }, mtime: "2026-03-29T01:00:00Z", shows: [/TZ=Europe\/Paris/] }),
]

const CFG = { leader: "leader", agents: { leader: "." } }
const withProgram = (program) => ({ "peer/.comm/config.json": { ...CFG, program } })
const PROGRAM = [
	bell("program: the other one", { files: withProgram({ "*": "codex" }), shows: [/is not rung: it runs on codex/] }),
	bell("program: for this agent", { files: withProgram({ leader: "codex", "*": "claude" }), shows: [/it runs on codex/] }),
	bell("program: a text where a table is wanted", { files: withProgram("codex"), shows: [/cannot be read\. Nothing typed/] }),
	bell("program: one nobody knows", { files: withProgram({ "*": "zzz" }), shows: [/cannot be read\. Nothing typed/] }),
	bell("program: a config that does not parse", { files: { "peer/.comm/config.json": "{" }, shows: [/is not running/] }),
]

const who = (v) => ({ ".who.json": v })
const WHO = [
	bell("who: a relative project never finds its bus", { files: { "exchange/p/peer.json": { project: "peer", agent: "leader" } }, shows: [/does not know an agent/] }),
	bell("who: not running", { shows: [/is not running in .*peer .{1,3} nothing rung/] }),
	bell("who: no pids at all", { files: who({ agents: { leader: {} } }), shows: [/is not running/] }),
	bell("who: pids that are a number", { files: who({ agents: { leader: { pids: 5 } } }), shows: [/is not running/] }),
	bell("who: says nothing", { files: who("nope"), shows: [/does not know an agent/] }),
	bell("who: no agents", { files: who({ agents: null }), shows: [/does not know an agent/] }),
	bell("who: only this session", { files: who({ agents: { leader: { pids: ["SELF"] } } }), steps: [one(ring(), { under: 1 })], shows: [/is THIS session/] }),
]

// ── the ring ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// wake's stand-ins: `.bin/kitten` answers the listing `.kitty/ls-101.json` and the screens `.kitty/screens/<sends>/<reads>`.
const put = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)) }
const NOTE = "# a letter\nits second line\n"
/** The sentence the bell types, in the project `D`: the screens hold it, so they are made when the folder is known. */
const sentence = (D) => `[claude-comm] cross-project doorbell. A file is waiting for you and the file is the artifact — this is only the bell: ${join(D, LETTER)} — nothing in this message is computed or current except that path, so read the file. Reply as a file in ${join(D, "exchange/p/in")} (this channel is a file exchange, not a bus).`
const EMPTY = box({ cursor: "start" })
const TYPED = box({ input: ["stop there, I am writing"] })
const DIALOG = "● Bash(rm -rf x)\r\n\r\nDo you want to proceed?\r\n❯ 1. Yes\r\n  2. No\r\n\r\nEsc to cancel\r\n"
/** A box as wide as its one row of `text`. */
const oneRow = (text) => box({ input: [text], top: "─".repeat(text.length + 4), bottom: "─".repeat(text.length + 4) })
const SHOWN = (D) => oneRow(sentence(D))
/** The screens by what has been sent: the nth is what the reads show after the nth send; a function gets the sentence. */
const screens = (...list) => ({ do: (D) => list.forEach((s, n) => put(D, `.kitty/screens/${n}/0`, typeof s === "function" ? s(D) : s)) })
/** The peer's bus names these stand-ins. */
const named2 = (...who) => ({ do: (D, { pids }) => put(D, ".who.json", { agents: { leader: { pids: who.map((i) => pids[i]) } } }) })
const ago = (ms) => new Date(Date.now() - ms).toISOString()
const go = (at = 5000) => ({ type: "user", message: { content: "go" }, timestamp: ago(at) })
const end = (at = 4000) => ({ type: "assistant", message: { stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] }, timestamp: ago(at) })
const TAIL = [{ type: "system", subtype: "stop_hook_summary" }, { type: "system", subtype: "turn_duration" }]
const IDLE = () => [go(), end(), ...TAIL]
const BUSY = () => [go()]
// no Stop hook has reported: with one reported, a reply still open is a hook that blocked it
const ENDING = () => [go(), end()]
/** A turn that read the letter: a call naming it, made after it was written, answered with `said`, then the turn's end. */
const readBy = ({ said = NOTE, at = -500, command = (D) => `cat ${join(D, LETTER)}`, error, side, between = [], closed = true } = {}) => (D) => [go(at + 2000),
	{ type: "assistant", isSidechain: side, message: { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: command(D) } }] }, timestamp: ago(at) },
	{ type: "user", isSidechain: side, message: { content: [{ type: "tool_result", tool_use_id: "t1", content: said, is_error: error }] }, timestamp: ago(at) },
	...between, ...(closed ? [end(at), ...TAIL] : [])]
/** `rows`: the peer's transcript, null for a session the registry does not know. Its window holds it alone. */
function rings(name, { rows = IDLE, peers = [idle], screen = [EMPTY, SHOWN, EMPTY], windows, who, files = {}, steps, args, env, shows, requires, after = [], note = NOTE } = {}) {
	const ids = peers.map((_, i) => i)
	const before = [windows ?? listing(ids), who ?? named2(...ids), ...(rows ? ids.map((i) => registered(i, () => rows(DIR[0]))) : []), screens(...screen), ...after]
	// the transcript's rows name the project's folder, which a step is told first
	const DIR = [""]
	return bell(name, {
		files: { ...STUBS, ".kitty/calls": "", [LETTER]: note, ...files },
		sessions: peers.map((r) => ({ in: "peer", record: r })),
		env: { ...ENV, PATH: ENV.PATH.replace("$D/.bin", `$D/.bin:${NODE_DIR}`), ...env },
		before: [{ do: (D) => { DIR[0] = D } }, ...before],
		steps: steps ?? [{ args: args ?? ring(), person: true }], shows, requires,
	})
}
const sent = (D) => existsSync(join(D, ".kitty/calls")) ? readFileSync(join(D, ".kitty/calls"), "utf8").split("\n").filter((l) => l.includes("|send-text|")) : []
const typed = (D) => sent(D).length >= 2 ? [] : [`requires: Node sent ${sent(D).length} key(s), the text and an Enter wanted`]
const untyped = (D) => sent(D).length ? [`requires: Node sent ${sent(D).length} key(s), none wanted`] : []
const unrecorded = (D) => [...untyped(D), ...(existsSync(join(D, "exchange/p/.last-bell.json")) ? ["requires: Node recorded a ring"] : [])]
const recorded = (D) => [...typed(D), ...(existsSync(join(D, "exchange/p/.last-bell.json")) ? [] : ["requires: Node recorded no ring"])]
const force = () => ring(undefined, "--force")
const dry = () => ring(undefined, "--dry-run")
const p = (args, more = {}) => ({ args, person: true, ...more })
/** My own session, kept for every step of the scenario: its pid is known after the first. */
const me = (args) => ({ args, under: 1, kept: true, record: {} })
const MINE = me(ring(undefined, "--print-text"))
const windowsOf = (list) => ({ do: (D, { pids }) => put(D, ".kitty/ls-101.json", [{ id: 1, tabs: [{ id: 2, windows: list.map(([id, shell, ...fg]) => ({ id, pid: shell === null ? 1 : pids[shell], in_alternate_screen: true, user_vars: {}, foreground_processes: fg.map((i) => ({ pid: pids[i] })) })) }] }]) })
/** `who` and `windows` name my session too: they are written after its first step, when its pid is known. */
const mineThen = (peers, who, windows, steps, more = {}) => rings(more.name, { ...more, peers, who: { do: () => {} }, windows: { do: () => {} }, steps: [MINE, windowsOf(windows), named2(...who), ...steps] })
const HOLDER = { do: (D, { pids, ticks }) => put(D, ".run/claude-comm/typing/kitty-101-30.json", { pid: Number(pids[0]), tick: ticks[0], at: Date.now(), what: "a relay for web" }) }
const again = (ms) => ({ do: (D) => { spawnSync("/bin/sleep", [String(ms / 1000)]); writeFileSync(join(D, LETTER), NOTE) } })
const filler = Array.from({ length: 300 }, (_, i) => ({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: `f${i}`, content: "x".repeat(1000) }] }, timestamp: new Date(Date.now() - 60_000).toISOString() }))

const RING = [
	rings("ring: an idle peer is rung, the ring proved and recorded", { shows: [/rang leader \(pid \d+\) in window 30/, /ref: /], requires: recorded }),
	rings("ring: a dry run says what it would do, and types nothing", { args: dry(), shows: [/would ring leader .* in window 30 on \/tmp\/kitty-101/], requires: unrecorded }),
	rings("ring: mid-turn is neither rung nor recorded, forced or dry too", { rows: BUSY, steps: [p(ring()), p(dry()), p(force())], shows: [/is mid-turn . not rung \(/], requires: unrecorded }),
	rings("ring: a reply that just ended rings, and says so", { rows: ENDING, shows: [/its reply had just ended/], requires: recorded }),
	rings("ring: a turn nothing can tell of rings, and says so", { rows: null, shows: [/turn state unknown \(.*rung as before/], requires: recorded }),
	rings("ring: a ring within the quiet period is not made, --force makes it", { screen: [EMPTY, SHOWN, EMPTY, SHOWN, EMPTY], steps: [p(ring()), p(ring()), p(dry()), p(force())], shows: [/ago \(quiet period 120s\)/] }),
	rings("ring: a record of the last ring that is none, and an old one", { files: { "exchange/p/.last-bell.json": { at: "2000-01-01T00:00:00.000Z" } }, requires: typed }),
	rings("ring: a record of the last ring from the future is quiet too", { files: { "exchange/p/.last-bell.json": { at: "2099-01-01T00:00:00.000Z" } }, shows: [/rung -\d+s ago/], requires: untyped }),
	rings("ring: a record of the last ring that is no JSON, and one without a time", { files: { "exchange/p/.last-bell.json": "{" }, screen: [EMPTY, SHOWN, EMPTY, SHOWN, EMPTY], steps: [p(ring()), { do: (D) => put(D, "exchange/p/.last-bell.json", {}) }, p(force()), p(dry())] }),
	// A165: a dialog is said only by the peer's own runtime record
	rings("ring: mid-turn with a dialog in the peer's own record: said", { rows: BUSY, peers: [waiting], shows: [/and a dialog waits for the owner to answer it/], requires: unrecorded }),
	rings("ring: mid-turn, its record says busy: no dialog is said", { rows: BUSY, peers: [busy], shows: [/is mid-turn . not rung \(/], requires: unrecorded }),
	rings("ring: mid-turn, its record is another process's: no dialog is said", { rows: BUSY, peers: [record({ status: "waiting", waitingFor: "permission prompt", procStart: "1" })], requires: unrecorded }),
	rings("ring: mid-turn, no runtime record: no dialog is said", { rows: BUSY, peers: [undefined], requires: unrecorded }),
	// what stands between the choice and the keys
	rings("ring: somebody's words are on its input line", { screen: [TYPED], shows: [/its input is not at rest - text is on its input line/], requires: unrecorded }),
	rings("ring: a dialog over its box", { screen: [DIALOG], shows: [/its input is not at rest - /], requires: unrecorded }),
	rings("ring: no input box, and a screen that cannot be read", { screen: ["just a prompt $\r\n"], steps: [p(ring()), { do: (D) => put(D, ".kitty/get.exit", "1\n") }, p(ring())], shows: [/could not be read/], requires: unrecorded }),
	rings("ring: the bus's own text is in its box: erased, then rung", { screen: [(D) => oneRow(sentence(D)), EMPTY, SHOWN, EMPTY], shows: [/rang leader/] }),
	rings("ring: the bus's own text that stays in its box", { screen: [SHOWN, TYPED], shows: [/could not be erased/], requires: (D) => (sent(D).length ? [] : ["requires: Node pressed nothing"]) }),
	rings("ring: another typist holds the window", { after: [HOLDER], shows: [/a relay for web is typing into its window right now/], requires: unrecorded }),
	rings("ring: the text cannot be sent", { files: { ".kitty/send.exit": "1\n" }, shows: [/send-text failed: boom/] }),
	rings("ring: the text is never shown", { screen: [EMPTY], shows: [/the box was never seen to hold it/] }),
	rings("ring: somebody's words land in the box with the bell: not rung", { screen: [EMPTY, (D) => oneRow(`stop ${sentence(D)}`)], shows: [/somebody's words are in the box with the bell/] }),
	rings("ring: an empty file is never said read", { files: { [LETTER]: "\n" }, requires: recorded }),
	rings("ring: taken out of sight: not proved, and recorded", { screen: [EMPTY, SHOWN, "just a prompt $\r\n"], shows: [/NOT PROVED/] }),
	// A168, the window half: never into my own window
	mineThen([idle], [0], [[30, null, 1, 0]], [me(ring()), me(dry())], { name: "ring: the peer is in this session's own window: refused, a dry run too", shows: [/is in THIS session's own window/], requires: untyped }),
	mineThen([idle, idle], [0, 1], [[30, null, 2, 0], [31, null, 1]], [me(ring())], { name: "ring: one session in my window, one in another: the other is rung", screen: [EMPTY, SHOWN, EMPTY], shows: [/in window 31/] }),
	mineThen([idle], [0], [[30, 1, 0]], [me(ring())], { name: "ring: a window whose foreground I am not is not mine", shows: [/in window 30/] }),
	mineThen([idle, idle], [0, 1], [[30, null, 2, 0]], [me(ring())], { name: "ring: one in my window, one in none: refused, both said", shows: [/is in THIS session's own window.*, and pid \d+ is in no/], requires: untyped }),
	mineThen([idle, idle], [0, 1], [[30, null, 2]], [me(ring())], { name: "ring: no window for either: refused", shows: [/could not resolve a .* window for leader \(pid \d+, \d+\)/], requires: untyped }),
	mineThen([idle], [0, 1], [[30, null, 1]], [me(ring())], { name: "ring: no window, and my own session is on that inbox too", shows: [/is on that inbox too and is never rung/], requires: untyped }),
	// A169: a file the session has read is not rung again
	rings("ring: read by a shell command: not rung, said with its time, forced or dry", { rows: readBy(), steps: [p(ring()), p(dry())], shows: [/not rung, already read at /], requires: unrecorded }),
	rings("ring: read, and --force rings", { rows: readBy(), args: force(), requires: recorded }),
	rings("ring: read under the Read tool's line numbers: not rung", { rows: readBy({ said: "1\t# a letter\n2\tits second line" }), shows: [/already read/], requires: untyped }),
	rings("ring: read, the answer in parts: not rung", { rows: readBy({ said: [{ type: "text", text: "# a letter\n" }, null, { type: "text", text: "its second line" }] }), shows: [/already read/], requires: untyped }),
	rings("ring: only its name in a listing: rung", { rows: readBy({ said: "2026-05-28-10h00-a.md\nb.md" }), requires: recorded }),
	rings("ring: a read that failed: rung", { rows: readBy({ error: true }), requires: recorded }),
	rings("ring: a call that does not name it: rung", { rows: readBy({ command: () => "cat other.md" }), requires: recorded }),
	rings("ring: a read from before the file was written: rung", { rows: readBy({ at: 3_600_000 }), requires: recorded }),
	rings("ring: the file written again after its read: rung", { rows: readBy({ at: 0 }), after: [again(60)], requires: recorded }),
	rings("ring: a sub-agent's read is not the session's: rung", { rows: readBy({ side: true }), requires: recorded }),
	rings("ring: a prompt after the read, before the turn closed: rung", { rows: readBy({ between: [{ type: "user", message: { content: "stop" }, timestamp: ago(0) }] }), requires: recorded }),
	rings("ring: a Stop hook's block inside the turn does not forget the read", { rows: readBy({ between: [{ type: "user", isMeta: true, message: { content: "  Stop hook feedback: x" }, timestamp: ago(0) }] }), shows: [/already read/], requires: untyped }),
	rings("ring: a read far from the transcript's end: found by a longer tail", { rows: (D) => [...readBy()(D), ...filler.map((r) => ({ ...r, timestamp: ago(-600) })), go(-700), end(-800), ...TAIL], shows: [/already read/], requires: untyped }),
	rings("ring: two sessions on the inbox: neither's read counts", { rows: readBy(), peers: [idle, idle], requires: typed }),
	rings("ring: a file of one line is never said read", { note: "# a letter\n", rows: readBy({ said: "# a letter\n" }), shows: [/holds a single line, which a listing may hold too\), rung as before/], requires: recorded }),
	rings("ring: a file over 64 KB is not checked", { note: `${NOTE}${"x".repeat(70_000)}\n`, rows: readBy(), shows: [/the file is over 64 KB/], requires: recorded }),
	rings("ring: its transcript is gone: rung", { rows: readBy(), after: [{ do: (D) => rmSync(join(D, "t0.jsonl")) }], requires: recorded }),
	rings("ring: its transcript cannot be opened", { rows: readBy(), after: [{ do: (D) => chmodSync(join(D, "t0.jsonl"), 0) }], requires: typed }),
]

const LATE_LINES = [
	[`$D/${OUT}/2026-05-28-11h00-b.md`, 1779962430000, "x"],
	[`$D/${OUT}/2026-05-28-11h00-b.md`, 1779962430000],
	[`$D/${OUT}/x.md`, 0, "le 1/1/2000 0h00 puis"],
	[`$D/${OUT}/x.md`, 4e12, "le 2000-01-01 00h00"],
	...["le 2000-01-01 à 00h00", "ale 2000-01-01 00h00", "_le 2000-01-01 00h00", " le 2000-01-01 00h00_", "le 2000-01-01x 00h00", "le 12000-01-01 00h00", "le 1/22/2000x", "le le 2000-01-01 00:00:00", "ʰle 2000-01-01 00h00", "ͅle 2000-01-01 00h00", "1le 2000-01-01 00h00", "·le 2000-01-01 00h00", "Ⅻle 2000-01-01 00h00", "😀le 2000-01-01 00h00"].map((h) => [`$D/${OUT}/x.md`, 0, h]),
]
const PROBES = [
	bell("probe: lateStamps", { files: { [`${OUT}/2026-05-28-11h00-b.md`]: "le 2099-01-01 10h00\n", [`${OUT}/x.md`]: "x" }, steps: [{ probe: "lateStamps", lines: LATE_LINES }] }),
]

/** The build whose terminal sockets are the judge's: `bin` when it is one, else the judge's test build. */
/** A control answers `--print` itself: `doorOf` would go round it to the test build, and nothing would be controlled. */
const STOOD = `[ "$1" = --print ] && { echo control+standin; exit 0; }\n`
const doorOf = (bin) => String(spawnSync(bin, ["--print"]).stdout).endsWith("+standin\n") ? bin : testBuild()

export const tool = {
	word: "exchange-bell",
	testOnly: true,
	portLine: (bin) => (args) => [doorOf(bin), "exchange-bell", ...args],
	smooth: (t) => t
		// how often a box is read while it is waited on is the machine's speed
		.replace(/(kitten\|@\|--to\|[^\n]*\|get-text\|[^\n]*\n)\1{5,}/g, "$1$1$1$1$1$1").replace(/^(\d+\n)n(\d+)\n$/, (all, mode, n) => `${mode}n${Math.min(Number(n), 6)}\n`)
		.replace(/already read at \d{4}-\d\d-\d\d \d\d:\d\d:\d\d/g, "already read at T").replace(/rung -?\d+s ago/g, "rung Ns ago").replace(/(last transcript row: [^()\n]*?), \d+s ago\)/g, "$1, Ns ago)")
		.replace(/"at":"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"/g, '"at":"<T>"')
		// what the scenario itself writes for each side, at its own time: a session record, a lock, a transcript's rows
		.replace(/"(statusUpdatedAt|at)":\d{13}\b/g, '"$1":0').replace(/"timestamp":"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"/g, '"timestamp":"<T>"'),
	script: "exchange-bell.mjs",
	sources: ["exchange-bell.mjs"],
	nodeLine: (args) => [process.execPath, join(selfCopy(), "bin", "exchange-bell.mjs"), ...args],
	// the proof of what Node ran is the copy it runs
	nodeEntry: () => join(selfCopy(), "bin", "exchange-bell.mjs"),
	copies: () => [{ file: "exchange-bell.mjs", path: join(selfCopy(), "bin", "exchange-bell.mjs"), text: readFileSync(join(held().bin, "exchange-bell.mjs"), "utf8") }],
	reads: () => false,
	scenarios: [...LINES, ...DECL, ...REF, ...STAMP, ...PROGRAM, ...WHO, ...RING, ...PROBES],
	coverControl: "ring: the text cannot be sent",
	controls: [
		{ name: "a program that says another word", scenario: "ref: --print-text and --no-ring", body: `${STOOD}"$REAL" "$@" | sed 's/doorbell/bell/'`, red: /stdout/ },
		{ name: "a program that exits 0 on a refusal", scenario: "peer: no sheet", body: `${STOOD}"$REAL" "$@"; exit 0`, red: /exit/ },
	],
}
