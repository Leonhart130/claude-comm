#!/usr/bin/env node
/**
 * The listener's bookkeeping WITHOUT a window: the real voice.mjs, the engines AND the typist standing in through its seams
 * (voice/test/fakes.mjs - the typist answers what the test writes in a file: review 1's drive.mjs pattern). What a phrase
 * becomes when the typist is slow, refuses, cannot prove, or the agent is still answering the previous one:
 *   - every reply typed for is read, in order, even when a second phrase was said during the first one's turn (B1);
 *   - every phrase that got the "heard" beep ends typed, or with a failure SAID (B2, S1);
 *   - "sent" plays only for a phrase proved in the conversation; otherwise the failure is said at once (S5).
 * The bench (bench.test.mjs) holds what needs the real typist and a window; this holds what needs a typist that answers
 * on cue. `node voice/test/listener.test.mjs [--only <claim>]` - PASS/FAIL per claim, exit 1 when any failed.
 * No window, no sound, no model; it starts a few node processes: run it through borne, windowless.
 * VOICE_DIR points it at another copy of voice/ (prove-red.mjs's mutants).
 */
import { spawn } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, renameSync, rmSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir } from "node:os"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createInterface } from "node:readline"

const HERE = dirname(fileURLToPath(import.meta.url))
const DIR = process.env.VOICE_DIR || join(HERE, "..")
const FAKES = join(DIR, "test", "fakes.mjs")
const { forTheEar } = await import(pathToFileURL(join(DIR, "lib.mjs")).href)
const only = (() => { const i = process.argv.indexOf("--only"); return i > 0 ? process.argv[i + 1] : null })()
const nap = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms, step = 50) => { for (const t = Date.now(); Date.now() - t < ms; await nap(step)) { const v = fn(); if (v) return v } return fn() }
const lines = (p) => { try { return readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) } catch { return [] } }
const tick = (pid) => { const s = readFileSync(`/proc/${pid}/stat`, "utf8"); return Number(s.slice(s.lastIndexOf(")") + 2).split(" ")[19]) }
const LIM = { WAIT_MS: 4000, ECHO_MARGIN_MS: 300, AWAIT_MS: 6000 }

const results = []
const kids = []
const claim = (name, ok, detail = "") => {
	if (only && name !== only) return
	results.push({ name, ok })
	console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: ${detail}`}`)
}
const ROOT = mkdtempSync(join(tmpdir(), "voice-listener-"))
process.on("exit", () => { for (const k of kids) try { k.kill("SIGKILL") } catch {} try { rmSync(ROOT, { recursive: true, force: true }) } catch {} })
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(130))

// ── ONE SCENARIO: a listener, its fakes, one registered "session" (a sleeping process, its own transcript) ─────────
async function scenario(name, fn) {
	const dir = join(ROOT, name), rt = join(dir, "rt")
	mkdirSync(join(rt, "reg"), { recursive: true })
	const P = { ctl: join(dir, "ctl.jsonl"), pcm: join(dir, "pcm.jsonl"), said: join(dir, "said.jsonl"), played: join(dir, "played.jsonl"),
		calls: join(dir, "typist.jsonl"), answer: join(dir, "answer.json"), tx: join(dir, "tx.jsonl") }
	writeFileSync(P.ctl, ""); writeFileSync(P.tx, "")
	const sleeper = spawn("sleep", ["600"], { stdio: "ignore" })
	kids.push(sleeper)
	await nap(50)
	const pid = sleeper.pid
	writeFileSync(join(rt, "reg", `${pid}.json`), JSON.stringify({ v: 1, pid, start: tick(pid), name: "Chef", followMs: 5000, kittyWindow: null, kittySock: null, transcript: P.tx }) + "\n")
	writeFileSync(join(dir, "roster.json"), JSON.stringify({ Chef: { folder: join(dir, "agent"), followMs: 5000 } }))
	const env = { ...process.env, VOICE_RUNTIME: rt, VOICE_ROSTER: join(dir, "roster.json"), VOICE_CACHE: join(dir, "cache"),
		VOICE_STT: JSON.stringify([process.execPath, FAKES, "stt", P.ctl, P.pcm]), VOICE_TTS: JSON.stringify([process.execPath, FAKES, "tts", P.said]),
		VOICE_PLAYER: JSON.stringify([process.execPath, FAKES, "player", P.played]),
		VOICE_TYPIST: JSON.stringify([process.execPath, FAKES, "scripted-typist", P.calls, P.answer]), VOICE_LIMITS: JSON.stringify(LIM) }
	// a file or stdin fed by hand with no device named: nothing pinned, nothing watched (voice.mjs's WATCH)
	for (const k of ["VOICE_SOURCE", "VOICE_SINK", "VOICE_CAPTURE", "KITTY_LISTEN_ON", "KITTY_WINDOW_ID"]) delete env[k]
	const L = spawn(process.execPath, [join(DIR, "voice.mjs"), "--input", "-"], { env, stdio: ["pipe", "ignore", "pipe"] })
	kids.push(L)
	const events = []
	let exitCode = null
	createInterface({ input: L.stderr }).on("line", (l) => { try { events.push(JSON.parse(l)) } catch {} })
	L.on("exit", (c) => { exitCode = c })
	L.stdin.on("error", () => {})
	const mic = setInterval(() => { if (!L.stdin.destroyed && exitCode === null) L.stdin.write(Buffer.alloc(640, 0x11)) }, 20)
	let n = 0
	const x = {
		said: () => lines(P.said).map((r) => r.text),
		ev: (e, pred = () => true) => events.filter((r) => r.ev === e && pred(r)),
		events,
		say: (text) => appendFileSync(P.ctl, JSON.stringify({ type: "phrase", text }) + "\n"),
		answer: (answer, delay = 0) => writeFileSync(P.answer, JSON.stringify({ answer, delay })),
		calls: (phase = "end") => lines(P.calls).filter((r) => r.phase === phase),
		taken: () => lines(P.calls).filter((r) => r.phase === "end" && r.answer.taken).map((r) => r.text),
		user: (text) => appendFileSync(P.tx, JSON.stringify({ type: "user", message: { role: "user", content: text } }) + "\n"),
		// the chef's reply and its Stop, as the session writes the one and its hook drops the other (hooks/event.mjs's shape)
		reply: (text) => {
			appendFileSync(P.tx, JSON.stringify({ type: "assistant", message: { role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text }] } }) + "\n")
			const f = join(rt, "spool", `${Date.now()}-${pid}-${++n}.json`)
			writeFileSync(`${f}.tmp`, JSON.stringify({ pid, at: Date.now(), hook_event_name: "Stop", stop_hook_active: false, transcript_path: P.tx, last_assistant_message: text }))
			renameSync(`${f}.tmp`, f)
		},
	}
	x.answer({ taken: true, proved: true, shownMs: 0 })
	await until(() => x.ev("ready").length && x.said().includes("J'écoute."), 8000)
	await nap(LIM.ECHO_MARGIN_MS + 200)
	try { await fn(x) } catch (e) { console.log(`FAIL ${name}.crashed: ${e.stack}`); results.push({ name: `${name}.crashed`, ok: false }) }
	clearInterval(mic)
	if (exitCode === null) { L.kill("SIGTERM"); await until(() => exitCode !== null, 6000) }
	sleeper.kill()
}
const SCEN = { queue: ["queue.both-read"], replaced: ["heard.replaced"], carried: ["heard.carried"], unproved: ["sent.proved"], control: ["typed.control-said"] }
const want = (s) => !only || SCEN[s].includes(only)
if (only && !Object.values(SCEN).flat().includes(only)) { console.log(`FAIL ${only}: no such claim`); process.exit(1) }

// ── B1: a second phrase during the first one's turn - BOTH replies read, in order ────────────────────────────────────
if (want("queue")) await scenario("queue", async (x) => {
	const P1 = "[vocal] combien de temps pour les pâtes ?", P2 = "[vocal] et pour le riz ?"
	const RA = "Pour les pâtes : dix minutes.", RB = "Pour le riz : douze minutes."
	x.say("Chef, combien de temps pour les pâtes ?")
	await until(() => x.taken().length >= 1 && x.ev("typed").length >= 1, 5000)
	x.user(P1)
	x.answer({ retry: true, why: "busy" })            // the chef now works on phrase 1: the real typist would say so
	x.say("Chef, et pour le riz ?")
	await until(() => x.ev("waiting").length >= 1, 5000)
	await nap(800)
	x.reply(RA)                                         // phrase 1's ONE Stop
	x.answer({ taken: true, proved: true, shownMs: 0 })
	await until(() => x.taken().includes(P2), 5000)
	x.user(P2)
	x.reply(RB)
	await until(() => x.said().includes(forTheEar(RB)), 5000)
	await nap(300)
	const said = x.said(), ia = said.indexOf(forTheEar(RA)), ib = said.indexOf(forTheEar(RB))
	const order = x.events.filter((e) => e.ev === "typed" || e.ev === "waiting" || (e.ev === "stop" && e.read)).map((e) => e.ev === "stop" ? "read" : e.ev)
	const firstRead = order.indexOf("read"), secondTyped = order.indexOf("typed", order.indexOf("typed") + 1)
	// the positive control: phrase 2 really waited DURING phrase 1's turn (a "waiting" before the first reply was read)
	claim("queue.both-read", ia >= 0 && ib > ia && JSON.stringify(x.taken()) === JSON.stringify([P1, P2]) && order.slice(0, firstRead).includes("waiting") &&
		secondTyped > firstRead && !said.some((t) => /n'a pas répondu/.test(t)), JSON.stringify({ said, taken: x.taken(), order }))
})

// ── B2: a phrase heard while the typist runs, the attempt then RETRIED - it takes the first one's place, and that is said
if (want("replaced")) await scenario("replaced", async (x) => {
	x.answer({ retry: true, why: "busy" }, 1500)
	x.say("Chef, combien de sel ?")
	await until(() => x.calls("start").length >= 1, 5000)
	await nap(400)
	x.say("Chef, et combien de poivre ?")               // during the typist's run
	await until(() => x.ev("phrase", (e) => e.act === "send").length >= 2, 3000)
	x.answer({ taken: true, proved: true, shownMs: 0 })
	await until(() => x.taken().length >= 1, 6000)
	await nap(300)
	claim("heard.replaced", x.said().includes("Phrase remplacée.") && JSON.stringify(x.taken()) === JSON.stringify(["[vocal] et combien de poivre ?"]) &&
		x.ev("phrase", (e) => e.act === "send").length === 2, JSON.stringify({ said: x.said(), taken: x.taken() }))
})

// ── B2: ... the attempt then REFUSED - the first one's failure is said, the second one is still tried, and typed ─────
if (want("carried")) await scenario("carried", async (x) => {
	x.answer({ refused: true, why: "window" }, 1500)
	x.say("Chef, combien de sel ?")
	await until(() => x.calls("start").length >= 1, 5000)
	await nap(400)
	x.say("Chef, et combien de poivre ?")
	await until(() => x.ev("phrase", (e) => e.act === "send").length >= 2, 3000)
	x.answer({ taken: true, proved: true, shownMs: 0 })
	await until(() => x.taken().length >= 1, 6000)
	await nap(300)
	const failSaid = x.said().filter((t) => t === "Je ne trouve pas la fenêtre de Chef, ta phrase n'est pas partie.").length
	claim("heard.carried", failSaid === 1 && JSON.stringify(x.taken()) === JSON.stringify(["[vocal] et combien de poivre ?"]), JSON.stringify({ said: x.said(), taken: x.taken() }))
})

// ── S5: taken but NOT proved - no "sent", the failure said at once, and the next phrase is not held behind it ─────────
if (want("unproved")) await scenario("unproved", async (x) => {
	x.answer({ taken: true, proved: false, shownMs: 0 })
	x.say("Chef, combien de sel ?")
	const SENT = "Je ne vois pas ta phrase chez Chef, sa réponse ne sera pas lue."
	await until(() => x.said().includes(SENT), 6000)
	const sentBefore = x.ev("sound", (e) => e.kind === "sent").length, failBefore = x.ev("sound", (e) => e.kind === "fail").length
	await nap(LIM.ECHO_MARGIN_MS + 300)
	// the positive control: proved, the next phrase is typed at once, with its "sent"
	x.answer({ taken: true, proved: true, shownMs: 0 })
	const t = Date.now()
	x.say("Chef, et le poivre ?")
	await until(() => x.ev("typed").length >= 1, 5000)
	const took = Date.now() - t
	claim("sent.proved", x.said().includes(SENT) && sentBefore === 0 && failBefore === 1 && x.ev("typed").length === 1 && x.ev("sound", (e) => e.kind === "sent").length === 1 &&
		!x.ev("waiting").length && took < 2500, JSON.stringify({ said: x.said(), sentBefore, failBefore, typed: x.ev("typed").length, took }))
})

// ── S1: a control character Whisper wrote - refused, said, and the typist never called ───────────────────────────────
if (want("control")) await scenario("control", async (x) => {
	x.say("Chef, a\u001b[Zb, et le sel ?")
	await until(() => x.said().includes("Phrase impossible à taper, elle n'est pas partie."), 5000)
	await nap(500)
	claim("typed.control-said", x.said().includes("Phrase impossible à taper, elle n'est pas partie.") && x.calls("start").length === 0 &&
		x.ev("sound", (e) => e.kind === "fail").length === 1, JSON.stringify({ said: x.said(), calls: x.calls("start").length }))
})

const failed = results.filter((r) => !r.ok).length
console.log(failed ? `${failed} FAILED of ${results.length}` : `all ${results.length} passed`)
process.exit(failed ? 1 : 0)
