/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox exchange-bell` against bin/exchange-bell.mjs: everything that
 * comes before the ring (the ring is wake's, joined later). NEVER a real window: kitten and its like are stand-ins first
 * on the PATH, the peer's project is a throwaway one whose bus is a stand-in, and the session above is a stand-in too. Both tools
 * are run from a throwaway copy of bin/, so that the default channel folder is never this repo's.
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, utimesSync, copyFileSync, chmodSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir } from "node:os"
import { S, PKG } from "./core.mjs"

/** The last guard behind the stand-ins: no scenario may reach a real window. A call of one is written down and fails. */
const GUARDED = ["kitten", "kitty", "notify-send", "systemd-run", "systemctl"]
const NODE_DIR = dirname(process.execPath)

let made = null
function selfCopy() {
	if (made) return made
	const top = mkdtempSync(join(tmpdir(), "bell-self-")), self = join(top, "self")
	mkdirSync(join(self, "bin"), { recursive: true })
	for (const f of readdirSync(join(PKG, "bin"))) if (f.endsWith(".mjs")) copyFileSync(join(PKG, "bin", f), join(self, "bin", f))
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
function bell(name, { files = {}, args, steps, mtime = "2026-05-28T10:00:30Z", ref = LETTER, env, home, shows } = {}) {
	const all = { ...base, ...files }
	for (const [k, v] of Object.entries(all)) if (v === null) delete all[k]
	return S(name, {
		files: all, shows,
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
		steps: steps ?? [{ args: args ?? ring(`$D/${ref}`), person: true }],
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

export const tool = {
	word: "exchange-bell",
	script: "exchange-bell.mjs",
	sources: ["exchange-bell.mjs"],
	nodeLine: (args) => [process.execPath, join(selfCopy(), "bin", "exchange-bell.mjs"), ...args],
	copies: () => [{ file: "exchange-bell.mjs", path: join(selfCopy(), "bin", "exchange-bell.mjs"), text: readFileSync(join(PKG, "bin", "exchange-bell.mjs"), "utf8") }],
	reads: () => false,
	scenarios: [...LINES, ...DECL, ...REF, ...STAMP, ...PROGRAM, ...WHO, ...PROBES],
	coverControl: "ref: --print-text and --no-ring",
	controls: [
		{ name: "a program that says another word", scenario: "ref: --print-text and --no-ring", body: `"$REAL" "$@" | sed 's/doorbell/bell/'`, red: /stdout/ },
		{ name: "a program that exits 0 on a refusal", scenario: "peer: no sheet", body: `"$REAL" "$@"; exit 0`, red: /exit/ },
	],
}
