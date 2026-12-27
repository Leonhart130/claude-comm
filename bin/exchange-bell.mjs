#!/usr/bin/env node
/**
 * Claude Toolbox EXCHANGE BELL — tell a peer project's leader that a file is waiting.
 *
 *   node bin/exchange-bell.mjs --peer work-leader --ref exchange/work-leader/out/X.md
 *   node bin/exchange-bell.mjs --peer work-leader --ref ... --dry-run
 *   node bin/exchange-bell.mjs --peer work-leader --ref ... --print-text   the sentence, nothing else
 *   node bin/exchange-bell.mjs --peer work-leader --ref ... --no-ring      a letter that asks nothing: the file is checked as ever, nothing is typed, exit 3
 *   node bin/exchange-bell.mjs --peer <p> --ref <f> [--exchange <dir>] [--project <dir>] [--agent <a>] [--force]   another channel dir, a peer named by hand, a ring inside the quiet period or of a file already read
 *   A flag not listed here, a bare word past these lines, an en dash for "--", a flag of another mode: REFUSED, exit 2, nothing done (A162)
 *
 * WHY THIS EXISTS, and it is not "because ringing by hand is tedious".
 *
 * `exchange/` is a file exchange, not a bus (exchange/README.md). `bin/boot.mjs` tells ME
 * when a peer has written; NOTHING tells the peer when I have. So for one evening the
 * channel ran on me typing `kitten @ send-text` by hand, three times — and the third one
 * carried a **stale number**. It said *"your note expires 20:41:59 (armed 18:26:59Z)"*
 * while the note on disk read `18:30:34Z`: the peer had re-armed twice, the file was
 * current, and I had quoted what I remembered arming. The tool I asked had answered
 * correctly; the sentence I typed had not.
 *
 * The peer caught it and quoted my own rule back at me — *"a row that speaks for another
 * tool has to read what that tool reads"* — and named the consequence exactly: **a stale
 * expiry warning is an alarm that fires when nothing is wrong**, and had he trusted it
 * over the file he would have re-armed in a panic mid-report, which is the rushed ordering
 * my previous message existed to prevent. Two mechanisms fighting each other.
 *
 * ── THE ONE PROPERTY ───────────────────────────────────────────────────────────────────
 *
 * **THE BELL CARRIES A POINTER AND NOTHING ELSE.** Not a summary, not a deadline, not a
 * count — nothing that can be true when it is composed and false when it is read. This is
 * the bus's own rule (`--ref` is required, there is no `--body`) applied to the one path
 * that had been exempt from it because a human was typing. State that goes stale cannot be
 * embedded here because there is nowhere to put it: the text is fixed, and the only
 * variable in it is a path this tool has just confirmed exists.
 *
 * Everything else is `bin/wake.mjs`'s rules, reused rather than reimplemented — resolve by
 * pid then send, never `--match` on a guess (it exits 0 on no match); every socket, not just
 * `$KITTY_LISTEN_ON`; no daemon; a quiet period, which is a written record consulted by the
 * next run, not a timer; and — only since 2026-09-13, A64 — **never into a running turn**.
 * This paragraph said "five rules, unchanged and reused" for a whole release after `wake`
 * learned the sixth, and the bell went on typing into peers' turns. FINDINGS.md#bell-mid-turn
 *
 * WHAT IT DOES NOT DO. It never rings the session that runs it, nor anything in that session's window (A168, FINDINGS.md#bell-self),
 * as long as a process named `claude` is above it: started detached, it cannot know whose bell it is, and rings. It does not deliver: the file is the artifact and the peer reads it
 * when their turn ends. IT DOES NOT RING FOR NOTHING (A169, FINDINGS.md#bell-read). A peer with ONE session, that printed this very text since the file
 * was last written, in a turn that closed, is not rung (exit 3, "already read at"; --force rings anyway). Everything else rings, whatever is in doubt;
 * except a letter its writer says asks nothing, with --no-ring (a flag, never the letter's words). Once it has rung it does not know whether they read it —
 * the channel's answer is their file in `in/`, which is what boot's `channel:` row already watches.
 *
 * EXIT CODES. 0 rang (--dry-run: would ring) · 3 not rung, nothing typed, nothing recorded: the file is written and waits (not running, mid-turn,
 * quiet period, its input not at rest), or was already read, or --no-ring · 64 refused, with the reason · 2 an argument it does not know.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync, openSync, readSync, closeSync, realpathSync } from "node:fs"
import { join, dirname, basename, resolve, relative, isAbsolute } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { spawnSync } from "node:child_process"

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

// A doorbell rung twice a second is a fault. Nothing sleeps: this is a written record of
// the last ring, consulted by the next run. Same constant and same reasoning as wake.mjs.
const QUIET_MS = 120_000

/** A refusal: usage exit 64 with a reason, THROWN, so the function returns it instead of exiting its caller. */
class Refusal extends Error {}

/**
 * THE WHOLE BELL AS A FUNCTION, so a gate can EXECUTE it (A64). Until 2026-09-13 this was a script with
 * `process.exit` on every path, and the only way to reach its ring was a peer leader alive under kitty — which no
 * machine running a gate has. So rule 6 could only have been gated by reading this source, the shape review #6 F4
 * caught in A35. `wins`, `lookup`, `send` and `who` are the four things a test machine lacks; every other line is
 * the code the CLI runs. Returns { code, out, err }: 0 rang or would ring · 3 not rung (not running, mid-turn,
 * quiet period, already read, --no-ring) · 64 refused.
 */
export async function bell(argv, { wins = null, lookup, send = null, who = null, screen = null } = {}) {
	const has = (f) => argv.includes(f)
	const die = (m) => { throw new Refusal(m) }
	// An unknown flag REFUSES and does nothing (A162; work's letter 219: `--status --agent x` armed a relay), before any read of a session, a window or a file.
	const KNOWN = new Set(["--dry-run", "--print-text", "--force", "--no-ring"]), VALUED = new Set(["--peer", "--ref", "--exchange", "--project", "--agent"])
	// What the parse does not consume is refused too, whatever it looks like (A162; fix 1: S1, S3, S4). Nothing is done for: an unknown flag; a lookalike of "--"
	// (U+2010-2015, U+2212: an en dash, an em dash, a minus sign); a bare word past the tool's grammar (`words`); a flag of another mode of this call (`allowed`);
	// a valued flag with no value, or whose value is a flag (`eaten`). The value of a valued flag is never read as a flag.
	const refusal = (tool, argv, { known, valued, words = 0, allowed = null, eaten = false }) => {
		const why = [], lookalike = (a) => /^[\u2010-\u2015\u2212]/.test(a)
		let bare = 0
		argv.forEach((a, i) => {
			if (valued.has(argv[i - 1])) { if (eaten && a.startsWith("-")) why.push(`${argv[i - 1]} needs a value, and ${a} is a flag`); return }
			if (lookalike(a)) why.push(`${a} starts with ${a[0] === "\u2013" ? "an en dash" : a[0] === "\u2014" ? "an em dash" : "U+" + a.codePointAt(0).toString(16)}, not "--"`)
			else if (a.startsWith("-")) { if (!known.has(a) && !valued.has(a)) why.push(`unknown flag ${a}`); else if (allowed && !allowed.has(a)) why.push(`unknown flag ${a} in this call (it belongs to another mode)`) }
			else if (++bare > words) why.push(`unexpected argument ${a} (this tool takes ${words ? "at most " + words : "no"} bare word${words === 1 ? "" : "s"})`)
			if (eaten && valued.has(a) && i === argv.length - 1) why.push(`${a} needs a value`)
		})
		return why.length ? `${tool}: ${why.join("; ")} - nothing was done. ${tool}.mjs --help\n` : null
	}
	const refused = refusal("exchange-bell", argv, { known: KNOWN, valued: VALUED })
	if (refused) return { code: 2, out: "", err: refused }
	function opt(flag, dflt = null) {
		const i = argv.indexOf(flag)
		if (i === -1) return dflt
		const v = argv[i + 1]
		// A flag whose value was eaten by the next flag is refused, never defaulted.
		if (v === undefined || v.startsWith("--")) die(`${flag} needs a value`)
		return v
	}
	try {
		const peer = opt("--peer", null)
		if (!peer) die("needs --peer <name> (the directory under exchange/)")
		// The peer name becomes a path segment. Contained structurally, like every other name in
		// this toolkit that touches the filesystem.
		if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(peer) || peer.includes("..")) die(`--peer must be a plain name, got ${JSON.stringify(peer)}`)

		// Where the channels live. Defaults to this checkout's `exchange/`, and is a flag because
		// a gate that could only exercise this against the LIVE channel would have to write into
		// the correspondence it is testing — a control that writes into the world it measures is
		// not a control (FINDINGS.md#measurement-traps), and this project has met that trap three
		// times in one day.
		const chanDir = join(resolve(opt("--exchange", join(ROOT, "exchange"))), peer)
		const outDir = join(chanDir, "out"), inDir = join(chanDir, "in")
		if (!existsSync(outDir)) die(`no channel at ${outDir} — exchange/README.md has the shape`)

		/**
		 * Where the peer's own bus lives, DECLARED rather than guessed. `exchange/<peer>/peer.json`
		 * carries `{project, agent}`; --project and --agent override it. A tool that inferred the
		 * project from a name would be one rename away from ringing the wrong terminal.
		 */
		let decl = {}
		try { decl = JSON.parse(readFileSync(join(chanDir, "peer.json"), "utf8")) } catch {}
		const project = opt("--project", decl.project || null)
		const agent = opt("--agent", decl.agent || null)
		if (!project || !agent) die(`I do not know where ${peer} lives. Write ${join(chanDir, "peer.json")} as {"project": "/abs/path", "agent": "leader"}, or pass --project and --agent`)

		// THE REF. It must exist, and it must be inside this channel's out/. A dangling pointer is
		// worse than no pointer — it reads as "the reasoning is recorded elsewhere" while the
		// reasoning is gone (A27/A28's rule) — and a ref outside the channel points the peer at
		// something the channel does not carry.
		const refArg = opt("--ref", null)
		if (!refArg) die("needs --ref <file>: the artifact. There is no --body; a bell carries a pointer or it carries nothing")
		const ref = resolve(isAbsolute(refArg) ? refArg : join(process.cwd(), refArg))
		const inside = relative(outDir, ref)
		if (inside.startsWith("..") || isAbsolute(inside)) die(`--ref must be a file inside ${outDir}, got ${ref}`)
		if (!existsSync(ref)) die(`--ref does not exist: ${ref}. A bell for a file that is not there is worse than no bell`)
		// Two statements, not one try: with a THROWING die, "is not a file" raised inside the try became "cannot be read".
		let st = null
		try { st = statSync(ref) } catch { die(`--ref cannot be read: ${ref}`) }
		if (!st.isFile()) die(`--ref is not a file: ${ref}`)

		// A STAMP IS A MEASUREMENT, OR IT IS NOT WRITTEN (LESSONS.md form D). Letter 153 to work said "16h45 (`date`)" in its
		// byline and its name; the file was written at 16:29:18 and `date` had not run - work saw it (its 154). Above the text
		// and the ring for the reason review #6 F4 moved the text up: a gate reaches it with --print-text, no peer needed.
		// A146
		// Review 1 (exchange/form-d-review/REVIEW-form-d-1.md): S1 - a DATE on both sides, or across midnight the line names an
		// hour while it measured a date and an hour (form D in form D's own guard); N1 - the mv shell-quoted, never over a letter;
		// N2 - the clock named; N9 - a bounded read, and a read that fails refuses (form E) instead of passing as "no byline".
		let head
		try { head = headOf(ref) } catch (e) { die(`--ref cannot be read: ${ref} (${e.code || e.message})`) }
		const late = lateStamps(ref, st.mtimeMs, head)
		if (late.length) {
			const s = late[0], wrote = clock(st.mtimeMs)
			die(`${s.where} says ${s.said}, but this file was written ${wrote.ymd} at ${wrote.hms} (its mtime, in this process's local ` +
				// SET names the clock, EMPTY included: glibc and node read UTC under TZ="" (review 2 N2)
				`time${process.env.TZ !== undefined ? `, TZ=${process.env.TZ || '""'}` : ""}): that minute had not begun, so the stamp was typed, not read ` +
				`(LESSONS.md form D). ` + (s.where === "the file name"
				? (s.fixed ? `Rename it to the minute it was written or earlier: mv -n ${sh(ref)} ${sh(join(dirname(ref), s.fixed))}`
					: `Rename it to a free name at or before ${wrote.ymd} ${wrote.hhmm}: every name from that minute back an hour is taken.`)
				: `Put the date and time \`date '${s.fmt}'\` prints into the byline, save, and ring again.`) +
				(late.length > 1 ? ` (${late.slice(1).map((x) => `${x.where} too: ${x.said}`).join("; ")})` : ""))
		}

		// THE TEXT. Fixed, except for the path. Read the header: everything that is not a pointer
		// is something that can be true when it is composed and false when it is read.
		//
		// MOVED UP HERE, review #6 F4. It sat below the bus lookup, the window resolution and the
		// quiet period, so the sentence could only be produced on a machine with the peer's leader
		// actually running under kitty - which is no machine the gate ever runs on. The result was
		// that NOTHING EXECUTED THE BELL: A35 read this file's source, counted `${…}` holes and
		// called that the property, so a value appended with `+` - `+ new Date().toISOString()` -
		// was invisible to the one gate whose entire title is that this message carries nothing
		// that can go stale. It depends on `ref` and `inDir` and on nothing else, which is the
		// whole claim, so it belongs at the first point where both are known.
		const TEXT = `[claude-comm] cross-project doorbell. A file is waiting for you and the file is the artifact — ` +
			`this is only the bell: ${ref} — nothing in this message is computed or current except that path, so read the file. ` +
			`Reply as a file in ${inDir} (this channel is a file exchange, not a bus).`

		// Render without ringing. No peer, no bus, no kitty, no quiet period - the sentence, on
		// stdout, so a gate can read what would have been sent instead of reading the source and
		// inferring it.
		if (has("--print-text")) return { code: 0, out: TEXT + "\n", err: "" }

		// NOTHING ASKED, NOTHING RUNG (A169). A letter that says "nothing to do" still cost its reader a whole turn (work's letter 234). Its WRITER says so,
		// with a flag: the bell never reads a letter's meaning. Every check of the file above has run; the bus, the windows and the quiet period are not asked.
		if (has("--no-ring")) return { code: 3, out: `○ ${agent} is not rung (--no-ring): nothing typed, nothing recorded. The file is written and waits: ${ref}\n`, err: "" }

		// THE PEER'S PROGRAM, from the peer's own config: what is typed below is for Claude Code's box. A config that cannot be read changes nothing.
		let program = "claude"
		try {
			const { loadConfig } = await import(pathToFileURL(join(ROOT, "bin", "comm.mjs")).href)
			const { programFor } = await import(pathToFileURL(join(ROOT, "bin", "session-registry.mjs")).href)
			program = programFor(loadConfig(project), agent)
		} catch {}
		if (program !== "claude") return { code: 3, out: `○ ${agent} is not rung: ${program ? `it runs on codex ("program" in ${project}'s .comm/config.json), which is not supported yet` : `its "program" in ${project}'s .comm/config.json cannot be read`}. Nothing typed, nothing recorded. The file is written and waits: ${ref}\n`, err: "" }

		// The peer's pid comes from THEIR bus, asked rather than reimplemented. A second
		// implementation of "which claude process is which agent" has already disagreed with the
		// first twice in this project (wake.mjs, rule 2).
		let state = null
		if (who) state = who(project)
		else {
			const bus = join(project, ".comm", "bin", "comm.mjs")
			if (!existsSync(bus)) die(`no bus at ${bus} — is ${project} installed?`)
			const q = spawnSync(process.execPath, [bus, "who", "--json"], { cwd: project, encoding: "utf8", timeout: 5000 })
			try { state = JSON.parse(q.stdout) } catch {}
		}
		if (!state || !state.agents || !state.agents[agent]) die(`${project}'s bus does not know an agent called ${JSON.stringify(agent)}`)
		const pids = state.agents[agent].pids || []
		if (!pids.length) {
			// NOT an error, and not a silent success either. Their next session start is when they
			// would see it anyway; the file is already written and is the artifact.
			return { code: 3, out: `${agent} is not running in ${project} — nothing rung. The file is written and waits: ${ref}\n`, err: "" }
		}

		// NEVER MYSELF: with `--project <this repo>` the pid that bus names is the session running this bell, and the sentence would be typed into
		// the turn that rang it (12-19, seen on a --dry-run). wake's rule: my own pid is skipped, another session on that inbox is rung. And never
		// a pid that climbs to MY window - mine only if I am its foreground process. A `claude -p` I started no longer climbs there: `resolveWindow`
		// refuses a session behind another one (#nested-window), so it is unresolved; and a bell run INSIDE one has no window of its own, so nothing
		// is "mine" and the session that started it may be rung. No registry, or no `claude` above this process: self is 0 and it rings as before. A168
		let self = 0
		try { self = (await import(pathToFileURL(join(ROOT, "bin", "session-registry.mjs")).href)).sessionPid() } catch {}
		const others = pids.filter((p) => p !== self)
		if (!others.length) die(`${agent} of ${project} is THIS session (pid ${self}): a bell to yourself would type into your own turn. ` +
			`Name the peer's project (--project, or ${join(chanDir, "peer.json")}); an agent of your own project is written to with comm.mjs send`)

		const wake = await import(pathToFileURL(join(ROOT, "bin", "wake.mjs")).href)
		if (!wins) wins = wake.windows()
		const mine = wake.resolveWindow(self, wins), inMine = (w) => mine.ok && mine.how === "foreground process" && w.sock === mine.win.sock && w.id === mine.win.id
		const found = others.map((p) => ({ pid: p, r: wake.resolveWindow(p, wins) })).filter((x) => x.r.ok)
		const target = found.find((x) => !inMine(x.r.win))
		if (!target && found.length) die(`${agent} of ${project} (pid ${found.map((x) => x.pid).join(", ")}) is in THIS session's own window: the bell would type into your own turn` +
			`${found.length < others.length ? `, and pid ${others.filter((p) => !found.some((x) => x.pid === p)).join(", ")} is in no kitty window` : ""}. ` +
			`Nothing else to ring; if you started it, hand it the path yourself. The file is written and waits: ${ref}`)
		// Rule 1: a refusal that says why, never a hopeful --match. `send-text --match` exits 0
		// when it matches nothing, so an unresolved bell would read exactly like one that worked.
		if (!target) die(`could not resolve a kitty window for ${agent} (pid ${others.join(", ")}): ${others.map((p) => wake.resolveWindow(p, wins).why).join("; ")}` +
			`${others.length < pids.length ? `; this session (pid ${self}) is on that inbox too and is never rung` : ""}`)

		// RULE 6, wake.mjs's — the one this file claimed to reuse and did not. `wake` stopped typing into running turns in
		// `.5` (A62); this bell went on, so a letter rung while a peer leader works lands INSIDE that turn, in the window
		// its owner talks in. Busy is neither rung nor recorded, so the next run looks again; unknown rings as before and
		// says so; a reply that just ended rings - all exactly as `wake` decides. A64, FINDINGS.md#bell-mid-turn
		if (lookup === undefined) {
			try { ({ lookup } = await import(pathToFileURL(join(ROOT, "bin", "session-registry.mjs")).href)) } catch { lookup = null }
		}
		const turn = wake.readTurn(target.pid, lookup)
		if (turn.state === "busy") {
			// wake's own reader of the runtime's record (a dialog waits for the owner); a wake without it (TypeError) or a throw says what it always said
			let dialog = false
			try { dialog = wake.runtimeWaiting(target.pid) === true } catch {}
			return { code: 3, out: `○ ${agent} (pid ${target.pid}) is mid-turn — not rung${dialog ? ", and a dialog waits for the owner to answer it" : ""} (${turn.why}). The file is written and waits: ${ref}\n`, err: "" }
		}
		const turnNote = turn.state === "unknown" ? ` · turn state unknown (${turn.why}), rung as before` : turn.state === "ending" ? " · its reply had just ended" : ""

		const quietFile = join(chanDir, ".last-bell.json")
		let prev = null
		try { prev = JSON.parse(readFileSync(quietFile, "utf8")) } catch {}
		const sinceMs = prev ? Date.now() - Date.parse(prev.at) : Infinity
		if (sinceMs < QUIET_MS && !has("--force")) {
			return { code: 3, out: `rung ${Math.round(sinceMs / 1000)}s ago (quiet period ${QUIET_MS / 1000}s) — not ringing. --force overrides.\n`, err: "" }
		}

		// ALREADY READ, NOT RUNG (A169, FINDINGS.md#bell-read). work, 12-20: it read letter 232 at 00h23 when it started; the bell for it came at 00h29 into
		// the same session and cost a whole turn. Replayed on its 70 past bells: 14 rang a session that already held the letter's text. THE LAST GATE before
		// anything is typed, so every answer above says what it said. Not asked when the turn reader could not read that transcript: its note says so
		// already. A file written again rings. --force rings anyway: the text was printed to that session, and nothing here can tell that anyone acted on it.
		// Nor asked with several sessions on that inbox (a `claude -p` the peer started counts): one's read says nothing of the others, and they ring as before.
		let readNote = ""
		if (others.length === 1 && turn.state !== "unknown" && !has("--force")) {
			const hit = lookup(target.pid), seen = hit.ok ? alreadyRead(hit.transcript, ref, wake.rowVerdict) : { why: hit.why }
			if (seen && seen.at !== undefined) {
				const c = clock(seen.at)
				return { code: 3, out: `○ ${agent} (pid ${target.pid}): not rung, already read at ${c.ymd} ${c.hms} - a tool call of that session, made after the file was last ` +
					`written, was answered with its whole text (its transcript). A file written again rings; --force rings anyway. The file is written and was read: ${ref}\n`, err: "" }
			}
			if (seen) readNote = ` · not known whether it has read the file (${seen.why}), rung as before`
		}

		if (has("--dry-run")) return { code: 0, out: `would ring ${agent} (pid ${target.pid}) in window ${target.r.win.id} on ${target.r.win.sock} — ${target.r.how}${turnNote}${readNote}\n  ${TEXT}\n`, err: "" }
		// WAKE'S RULE 8, NEVER INTO SOMEBODY'S WORDS. This bell is the one that cut the owner's half-written message to a peer
		// leader (09-27): the turn was over, so it typed. The screen, read now; not recorded, so the next run looks again. A98
		const read = () => (screen || wake.screenAtRest)(target.r.win)
		const typeInto = send ? (t) => send(target.r.win, t) : (t) => spawnSync("kitten", ["@", "--to", `unix:${target.r.win.sock}`, "send-text", "--match", `id:${target.r.win.id}`, t],
			{ encoding: "utf8", timeout: 5000 })
		// WAKE'S RULE 9: one typist at a window, whichever project's bell it is, and the bus's own text is the bus's to clear.
		const kb = wake.holdKeyboard(target.r.win, `the exchange bell of ${peer}`)
		if (!kb.ok) return { code: 3, out: `○ ${agent} (pid ${target.pid}): not rung, ${kb.holder} is typing into its window right now. The file is written and waits: ${ref}\n`, err: "" }
		try {
		let rest = read()
		let wiped = null
		if (!rest.ok && rest.typed && wake.busText(rest.text, { hidden: wake.mayHide(rest) })) { wiped = wake.eraseOwn(read, typeInto, (t, s) => !!wake.busText(t, { hidden: wake.mayHide(s) })); rest = read() }
		// what its own erase said, not "a person typing" (the twenty-eighth review)
		if (wiped && !wiped.erased && !rest.ok) return { code: 3, out: `○ ${agent} (pid ${target.pid}): not rung - the bus's own text is in its box and could not be erased (${wiped.why}). The file is written and waits: ${ref}\n`, err: "" }
		if (!rest.ok) return { code: 3, out: `○ ${agent} (pid ${target.pid}): not rung, its input is not at rest - ${rest.typed ? "text is on its input line (a person typing, or a draft left there)" : rest.why}. The file is written and waits: ${ref}\n`, err: "" }
		const p = wake.typeAndProve(read, typeInto, TEXT)
		if (!p.typed) die(p.why)
		if (!p.taken && !p.unproved) return { code: 3, out: `○ ${agent} (pid ${target.pid}): not rung - ${p.why}. The file is written and waits: ${ref}\n`, err: "" }
		try { writeFileSync(quietFile, JSON.stringify({ at: new Date().toISOString(), peer, agent, pid: target.pid, ref }) + "\n") } catch {}
		return { code: 0, out: `● rang ${agent} (pid ${target.pid}) in window ${target.r.win.id} — ${target.r.how}${turnNote}${readNote}${p.unproved ? ` · NOT PROVED: ${p.why}` : ""}\n  ref: ${ref}\n`, err: "" }
		} finally { kb.release() }
	} catch (e) {
		if (e instanceof Refusal) return { code: 64, out: "", err: `exchange-bell: ${e.message}\n` }
		throw e
	}
}

const pad = (n) => String(n).padStart(2, "0")
/** Local wall-clock parts of an epoch ms: the clock a byline is written in. */
function clock(ms) {
	const d = new Date(ms)
	return {
		ymd: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
		hms: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`, hhmm: `${pad(d.getHours())}h${pad(d.getMinutes())}`,
	}
}
/** A path for a POSIX shell (and zsh): single quotes expand nothing, `$`, backquotes and `!` included (review 1 N1). */
const sh = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`
/**
 * The first 15 lines of a letter, from its first 64 KB: the byline is near the top, and a ref may be any size (N9). Both
 * bounds are MARGINS, not measured edges (review 2 N5): over the corpus a byline sits at most on line 8, ending at byte
 * 563, and the largest 15-line head is 3.0 KB, so the margins sit above those. A146 pins the corpus' depth, not the
 * margins: a late byline on line 8 ending at byte 563 must be read (review 3 S3: 512 B or 7 lines left 3 real letters unread).
 */
function headOf(path) {
	const fd = openSync(path, "r")
	try {
		const buf = Buffer.alloc(65_536)
		return buf.subarray(0, readSync(fd, buf, 0, buf.length, 0)).toString("utf8").split("\n").slice(0, 15).join("\n")
	} finally { closeSync(fd) }
}
// The byline: "le" then a date (02/12/2026 or 2026-11-05), then the first hh[h:]mm on the SAME line ("à 16h32",
// ", écrit à 01h13", "à 20:22"). "le " keeps the Answers: line out - it carries the ANSWERED letter's stamp. Not after a
// letter (`modèle 2026-…`, review 1 N3): \b is ASCII-only, so the look-behind is \p{L}; and \p{M}, since a decomposed
// (NFD) « modèle » ends in e + U+0300, a mark, not a letter (review 2 N3).
const BYLINE = /(?<![\p{L}\p{M}])le (?:(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{4})-(\d{2})-(\d{2}))\b[^\n]*?\b(\d{1,2})([h:])(\d{2})\b/u
const NAME = /^(\d{4})-(\d{2})-(\d{2})-(\d{1,2})h(\d{2})(?=-|\.|$)/
/**
 * The stamps of a letter whose minute STARTS after its file was written: the name's leading YYYY-MM-DD-HHhMM, and the
 * byline's date and time in its first 15 lines (its first match only: a body may well say a later hour). Earlier is never
 * refused: drafting takes minutes, and an edit moves the mtime on. Each stamp is read WITH its date: across midnight, or
 * on a mistyped day, an hour alone is a different instant (review 1 S1, S3).
 * The name's fix is the mtime's own date and minute - never the name's day kept - and, if a letter already holds that
 * name, the minute before, back an hour: `mv -n` alone exits 0 and moves nothing (measured, GNU coreutils 9.7).
 * NOT covered, named: a stamp copied from an older letter (too EARLY; an edit makes that shape honest too: 0 of the 18
 * bylines of letters written on 12-02 sit over 30 min behind their mtime, measured 12-02 21h4x); a byline in another
 * format (`Le` capitalised, English, a time before the date: review 1 N3, none in my 168); the first match on a title
 * line (N4, none in the corpus); a stamp in the repeated DST hour (N5); a draft moved into out/ keeps its mtime (N6).
 * Named by review 2, not built (one line each):
 * - a byline in underscore italics, `_le 02/12/2026 à 16h50_`: no \b between `0` and `_`, so it is not read (0 in the corpus);
 * - an out-of-range stamp, `16h75`, is read as 17h15: no range check (0 of 206 real bylines out of range);
 * - a DIRECTORY created at the mv's target after the refusal swallows the letter (`mv -n` moves it inside); `mv -T`
 *   would stop it but is GNU-only, and the refusal itself already counts a directory there as taken;
 * - the autumn DST fold: from a taken 02h00 (second pass) the step back offers 02h59, read in the FIRST pass: it rings, 59 min ahead;
 * - peers' date-only names and bold bylines without « le » (`**<date>, HHhMM · …**`) are not read: this bell never rings in/;
 * - a one-digit hour (`9h05`) is read by both patterns and pinned by no leg (0 in the corpus, 0 verdicts change).
 * Named by review 3, not built (one line each):
 * - under some POSIX TZ strings node reads /etc/localtime while `date` follows the string (`EST5EDT,M3.2.0,M11.1.0`, uutils
 *   0.10): a stamp up to 6 h ahead rings, and the refusal names TZ=<string> over another clock's reading (0 such TZ seen;
 *   GNU date, the opposite direction and Intl's resolvedOptions() not measured);
 * - a sub-minute UTC offset breaks the minute's floor (ms / 60 000) here and in A146's assertion alike (no zone in 2026 has one).
 * The clock is this PROCESS's local time (its TZ), which the refusal names. Measured 2026-12-02 over exchange/*\/out:
 * 168 letters, 107 bylines and 95 names read, 19 letters late (153's 16 min; 10-25's "01h30" written 00:45:25; 3 of the
 * 19 by under a minute). Over exchange/*\/in, the peers' letters this tool never rings: 15 of 174 late, 5 by under a minute.
 */
export function lateStamps(path, mtimeMs, head = null) {
	const late = []
	const at = (y, mo, d, h, mi) => new Date(+y, +mo - 1, +d, +h, +mi).getTime()
	const n = basename(path).match(NAME)
	if (n && at(...n.slice(1, 6)) > mtimeMs) {
		const rest = basename(path).slice(n[0].length), minute = Math.floor(mtimeMs / 60_000) * 60_000
		let fixed = null
		for (let k = 0; k <= 60 && !fixed; k++) {
			const c = clock(minute - k * 60_000), name = `${c.ymd}-${c.hhmm}${rest}`
			if (!existsSync(join(dirname(path), name))) fixed = name
		}
		late.push({ where: "the file name", said: `${n[1]}-${n[2]}-${n[3]} ${n[4]}h${n[5]}`, fixed })
	}
	const b = (head ?? headOf(path)).match(BYLINE)
	if (b) {
		const [y, mo, d] = b[3] ? [b[3], b[2], b[1]] : [b[4], b[5], b[6]]
		const date = b[3] ? `${b[1]}/${b[2]}/${b[3]}` : `${b[4]}-${b[5]}-${b[6]}`
		const fmt = `+${b[3] ? "%d/%m/%Y" : "%Y-%m-%d"} ${b[8] === ":" ? "%H:%M" : "%Hh%M"}`
		if (at(y, mo, d, b[7], b[9]) > mtimeMs) late.push({ where: "the byline", said: `${date} ${b[7]}${b[8]}${b[9]}`, fmt })
	}
	return late
}

// The most of a transcript's END read to learn whether a file was read. The passes grow 64 KB, 256 KB, 1, 4, 16 MB and stop at the first whose first row
// is older than the file. Replayed on work's 70 past bells (12-20): the transcript written since the letter was 0 B at the median, 278 KB at p90, 2.0 MB
// at most, so the first pass decides the median bell. 16 MB that do not go back that far: not known, and the bell rings as before and says so.
const READ_MAX = 1 << 24
// The rows no tool answered that come INSIDE a turn: a Stop hook's block, a skill the model opened. Each was seen there (FINDINGS.md#bell-read).
const INSIDE = /^\s*(Stop hook feedback:|Base directory for this skill)/
/**
 * HAS THE SESSION THAT WRITES `transcript` ALREADY READ THIS FILE? (A169, FINDINGS.md#bell-read) The proof is the file's TEXT, never its name:
 *   a tool call of that session (an `assistant` row, not a sub-agent's) stamped AFTER the file was last written (its mtime, or its ctime if later: a
 *   `mv` of an older draft over a letter keeps an old mtime) NAMES the file (its basename is in the call's input), and the row that answers it
 *   (`tool_result`, the same id, not an error) HOLDS the file's whole text: as printed (a shell `cat`), or under the Read tool's line numbers.
 * So a name in a message, a listing, a checksum or a search result is not a read (no answer holds the text), a failed read is not one, and a file
 * written again after the read rings. Not a shell parser on purpose: work read letter 232 with `cd … && ls -t … | head -5; echo ---; cat out/<letter>`,
 * and its 14 reads of 14 were Bash calls, never the Read tool: the answer holding the text is what they share.
 * The call's stamp is compared, not the answer's: the call precedes the read, so a file written between the two rings.
 * AND THE TURN THAT READ IT CLOSED: its own `turn_duration` row comes after the answer. Before that row, an API error, a usage limit, an Esc, or ANY row
 * that can begin a turn (a `user` row that is no tool result: a prompt, a slash command, another session's message, a compaction's summary; a scheduled
 * task) forgets the read: the turn died, or was killed and the session resumed, and the bell is what starts it again. Only INSIDE's two rows do not. An
 * `end_turn` reply is not enough (a Stop hook may block it, and the turn then die). A read whose turn closed stays read, whatever a later turn does.
 * `verdict` is wake's rowVerdict, the one reader of "this row ends a turn".
 * Returns { at } (the call's stamp, ms) · null (not read) · { why } (cannot say: the caller rings as before and says so).
 * NOT covered, named: a read whose turn closed BEFORE a compaction or a `/resume` still counts, though the text may be out of that session's context;
 * so does one the session was rewound past (parentUuid is not followed), and one in the transcript of before a `/clear` whose hook did not run (the
 * registry names the old one until the next Stop): --force is the way out of the three. Text given by an attachment (@file) or a hook is not seen,
 * and rings; a letter over 64 KB is not checked (221 letters: 13.5 KB at most), nor one whose name needs a JSON escape;
 * one of a single line is never "read" (a listing could hold that line; the shortest letter here has 6 that are not blank); the numbers the Read tool
 * puts before each line were `N<tab>` on 12-20 (3 rows of this machine's Claude Code): another form is not recognised, and rings.
 */
export function alreadyRead(transcript, ref, verdict) {
	let want, written, size, fd
	try {
		const st = statSync(ref)
		if (st.size > 65_536) return { why: "the file is over 64 KB" }
		want = readFileSync(ref, "utf8").trim()
		written = Math.max(st.mtimeMs, st.ctimeMs)
	} catch (e) { return { why: `the file cannot be read (${e.code || e.message})` } }
	// an empty file: every answer "holds" it
	if (!want) return null
	try { size = statSync(transcript).size } catch (e) { return e.code === "ENOENT" ? null : { why: `its transcript cannot be read (${e.code || e.message})` } }
	const base = basename(ref), textOf = (c) => typeof c === "string" ? c : Array.isArray(c) ? c.map((y) => (y && y.text) || "").join("") : ""
	const holds = (s) => s.includes(want) || s.replace(/^\d+\t/gm, "").includes(want)
	try {
		fd = openSync(transcript, "r")
		for (let n = 1 << 16; ; n *= 4) {
			const len = Math.min(n, size, READ_MAX), buf = Buffer.alloc(len)
			readSync(fd, buf, 0, len, size - len)
			const lines = buf.toString("utf8").split("\n"), asked = new Map()
			if (len < size) lines.shift()
			// `first`: the stamp of the first row held (0: the whole file is). At or before `written`, nothing earlier can be a read of this text.
			// `held`: the stamp of a read whose turn has not closed yet; `at`: of one whose turn has.
			let first = len < size ? null : 0, at = null, held = null
			for (const l of lines) {
				// only a row that names the file, or answers a call that did, is parsed - and the first rows, until one carries a stamp; and the rest of a turn that read it
				if (first !== null && held === null && !l.includes(base) && ![...asked.keys()].some((id) => l.includes(id))) continue
				let r
				try { r = JSON.parse(l) } catch { held = null; continue }
				if (!r) continue
				const t = Date.parse(r.timestamp), c = !r.isSidechain && r.message && r.message.content
				if (first === null && !Number.isNaN(t)) first = t
				if (held !== null && !r.isSidechain) {
					const v = verdict(r), begins = r.type === "system" ? v === "busy" : r.type === "user" && !(Array.isArray(c) && c.some((x) => x && x.type === "tool_result")) &&
						!(r.isMeta && INSIDE.test(textOf(c)))
					if (v === "idle" && r.type === "system") { at = held; held = null }
					else if (v === "idle" || begins) held = null
				}
				if (!Array.isArray(c)) continue
				for (const x of c) {
					if (!x) continue
					if (r.type === "assistant" && x.type === "tool_use" && typeof x.id === "string" && t > written &&
						Object.values(x.input || {}).some((v) => typeof v === "string" && v.includes(base))) asked.set(x.id, t)
					else if (r.type === "user" && x.type === "tool_result" && asked.has(x.tool_use_id)) {
						if (!x.is_error && holds(textOf(x.content))) held = asked.get(x.tool_use_id)
						asked.delete(x.tool_use_id)
					}
				}
			}
			// one line of text may be held by a line of a listing that names the file
			if (at !== null) return want.includes("\n") ? { at } : { why: "the file holds a single line, which a listing may hold too" }
			if (first !== null && first <= written) return null
			if (len === READ_MAX) return { why: `the last ${READ_MAX >> 20} MB of its transcript do not go back to when the file was written` }
		}
	} catch (e) {
		return { why: `its transcript cannot be read (${e.code || e.message})` }
	} finally {
		if (fd !== undefined) try { closeSync(fd) } catch {}
	}
}

// Run only when this file IS the program — the guard wake.mjs and session-registry.mjs use — so a gate can import it.
// REALPATHS, not the lexical compare (FINDINGS.md#link-main): `argv[1]` through a symlink is not the URL Node realpathed, and the
// old guard then ran nothing and exited 0. A failed realpath falls back to the lexical compare, as before.
let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { isEntry = resolve(process.argv[1]) === fileURLToPath(import.meta.url) }
if (isEntry) {
	if (process.argv.includes("--help")) {
		console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
			.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
		process.exit(0)
	}
	const r = await bell(process.argv.slice(2))
	if (r.out) process.stdout.write(r.out)
	if (r.err) process.stderr.write(r.err)
	process.exit(r.code)
}
