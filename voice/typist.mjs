#!/usr/bin/env node
/**
 * Claude Toolbox VOICE - the typist: ONE attempt to type one phrase into one agent's window, by wake.mjs's rules 1-10.
 *
 * Spawned by voice.mjs for each attempt, its order on STDIN (never argv: /proc/<pid>/cmdline is readable by every process
 * of the user, F13): {"pid": <session pid>, "start": <its start tick>, "text": "[vocal] …"}. The keys go to kitty the same
 * way, `kitten @ send-text --stdin` (wake and relay pass their FIXED texts as an argument; the owner's words never are).
 * One JSON answer on stdout:
 *   {"taken": true, "proved": true|false, ...}     the box was seen to hold the text, then to let it go (wake rule 9);
 *                                                  `proved`: a user row carrying exactly it is in the session's transcript
 *   {"retry": true, "why": "busy"|"keyboard"|"draft"|"bell"|"box"|"unknown"}  not now - voice.mjs looks again, up to WAIT_MS (F6)
 *   {"refused": true, "why": "gone"|"window"|"mixed"|"unproved"|"erased"|"stays"|"untaken"|"order"}  said, never retried
 *
 * STANDALONE: the agent's folder needs no bus. The transcript `readTurn` reads is the one the tool's own hooks recorded
 * (reg.mjs), never the bus's registry; `holdKeyboard` is wake's, machine-wide in $XDG_RUNTIME_DIR, so the voice and every
 * bell of every tree still take turns at one window.
 * Every rule of wake.mjs's header applies (F5), through its own functions - not a second implementation:
 *   - the window is the session's by its FOREGROUND PROCESS (relay.mjs's arming), never by ancestry (F10);
 *   - the pid's start tick is the one registered: a pid reused by another process types into nobody (F10);
 *   - everything from the screen read to the last key is inside `holdKeyboard` (rule 9), machine-wide, so no bell of any
 *     tree lands between them;
 *   - only at `idle` (rule 6; `ending` is refused too: F6);
 *   - only into an EMPTY box (rule 8): a person's draft, a dialog, the bus's own bell are never typed into or over;
 *   - `typeAndProve(…, { erase: true })`: this is a process no hook's 10 s can kill, so its own text left in a box is
 *     erased by itself (F5.3), never left to the others.
 * What this cannot cover (F5.6, named): killed between its keys and their proof, the owner's words stay in the box.
 */
import { readFileSync, statSync } from "node:fs"
import { spawnSync } from "node:child_process"
import * as wake from "../bin/wake.mjs"
import { startTimeOf } from "../bin/session-registry.mjs"
import { lookupOf, regOf } from "./reg.mjs"

const out = (o) => { process.stdout.write(JSON.stringify(o) + "\n"); process.exit(0) }
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const PROOF_MS = 5000   // how long the transcript is read for the user row (relay.mjs's step 6)

let order
try { order = JSON.parse(readFileSync(0, "utf8")) } catch { out({ refused: true, why: "order" }) }
const { pid, start, text } = order
if (!pid || typeof text !== "string") out({ refused: true, why: "order" })
// F10: the binding, proved again before every phrase
const tick = startTimeOf(pid)
if (tick === null || (start !== undefined && start !== null && tick !== start)) out({ refused: true, why: "gone" })
const lookup = lookupOf()
const reg = regOf(pid)
if (!reg) out({ refused: true, why: "gone" })
const r = wake.resolveWindow(pid, wake.windows())
if (!r.ok || r.how !== "foreground process") out({ refused: true, why: "window" })
// the window the session started in (its own KITTY_WINDOW_ID): another one running it is not the window registered
if (reg.kittyWindow && String(r.win.id) !== String(reg.kittyWindow)) out({ refused: true, why: "window" })
const send = (t) => spawnSync("kitten", ["@", "--to", `unix:${r.win.sock}`, "send-text", "--stdin", "--match", `id:${r.win.id}`], { input: t, encoding: "utf8", timeout: 5000 })
const kb = wake.holdKeyboard(r.win, "the voice")
if (!kb.ok) out({ retry: true, why: "keyboard" })
let answer
try {
	const turn = wake.readTurn(pid, lookup)
	if (turn.state !== "idle") answer = { retry: true, why: turn.state === "unknown" ? "unknown" : "busy", state: turn.state }
	else {
		const read = () => wake.screenAtRest(r.win)
		const rest = read()
		if (!rest.ok) {
			const bell = rest.typed === true && wake.busText(rest.text, { hidden: wake.mayHide(rest) })
			answer = { retry: true, why: bell ? "bell" : rest.typed ? "draft" : "box" }
		} else {
			let size = 0, tx = null
			const hit = lookup(pid)
			if (hit.ok) { tx = hit.transcript; try { size = statSync(tx).size } catch {} }
			const p = wake.typeAndProve(read, send, text, { erase: true })
			if (p.taken) {
				// the strongest proof (relay.mjs's step 6): the session wrote the text as a user row
				let proved = false
				for (const until = Date.now() + PROOF_MS; tx && !proved && Date.now() < until; nap(100)) proved = takenIn(tx, size, text)
				answer = { taken: true, proved, shownMs: p.shownMs, again: !!p.again }
			} else answer = { refused: true, why: p.mixed ? "mixed" : p.unproved ? "unproved" : p.erased ? "erased" : p.stays ? "stays" : "untaken" }
		}
	}
} finally { kb.release() }
out(answer)

/** A user row carrying exactly `text`, written past `from` (relay.mjs's `taken`). */
function takenIn(tx, from, text) {
	let raw = ""
	try { raw = readFileSync(tx).subarray(from).toString("utf8") } catch { return false }
	for (const l of raw.split("\n")) {
		if (!l.includes('"user"')) continue
		let row
		try { row = JSON.parse(l) } catch { continue }
		if (row.type !== "user" || row.isMeta || row.isSidechain) continue
		const c = row.message?.content
		const t = typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (x.type === "text" ? x.text : "")).join("") : ""
		if (t.trim() === text.trim()) return true
	}
	return false
}
