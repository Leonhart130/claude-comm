#!/usr/bin/env node
/**
 * The listener's bookkeeping WITHOUT a window: the real voice.mjs, the engines AND the typist standing in through its seams
 * (voice/test/fakes.mjs - the typist answers what the test writes in a file, and writes the user row as Claude Code would:
 * review 1's drive.mjs pattern, review 2's drive2.mjs scenarios). Its claims are the listener's two properties and the
 * phrase's:
 *   - EVERY TYPED PHRASE'S WAIT ENDS, boundedly, in its reply read or a failure said (V2-1, V2-3): a turn with no Stop, a
 *     new conversation, a session gone, a leftover slot - and a second phrase said meanwhile is typed after, in seconds;
 *   - READINGS ARE STRICTLY ORDERED AND WHOLE (B1, V2-2): a waiting phrase is typed only after the reading ends; a reply
 *     that comes during one waits; « Je continue ? » unanswered ends it; « oui » goes to the parts, never typed;
 *   - every phrase that got the "heard" beep ends typed, or with a failure SAID (B2, V2-5, S1, S5, V2-4);
 *   - the mic's watchdog: a capture gone deaf is said once and started again until PCM comes back (V2-6); one that exits is
 *     restarted at a BOUNDED rate, one restart pending at a time (R4-3);
 *   - a parts word acts on a reading only once its « Je continue ? » is open (R4-1); what the owner missed while the headset
 *     was gone is heard exactly once, however it flaps (R4-2); « J'arrête d'écouter. » is said at a stop (N1).
 * The bench (bench.test.mjs) holds what needs the real typist and a window. `node voice/test/listener.test.mjs [--only <claim>]`
 * - PASS/FAIL per claim, exit 1 when any failed. No window, no sound, no model; it starts node processes: through borne,
 * windowless. VOICE_DIR points it at another copy of voice/ (prove-red.mjs's mutants).
 */
import { spawn } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, renameSync, rmSync, existsSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir } from "node:os"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createInterface } from "node:readline"
import { chmodSync } from "node:fs"

const HERE = dirname(fileURLToPath(import.meta.url))
const DIR = process.env.VOICE_DIR || join(HERE, "..")
const FAKES = join(DIR, "test", "fakes.mjs")
const { forTheEar, parts } = await import(pathToFileURL(join(DIR, "lib.mjs")).href)
const only = (() => { const i = process.argv.indexOf("--only"); return i > 0 ? process.argv[i + 1] : null })()
const nap = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms, step = 50) => { for (const t = Date.now(); Date.now() - t < ms; await nap(step)) { const v = fn(); if (v) return v } return fn() }
const lines = (p) => { try { return readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) } catch { return [] } }
const tick = (pid) => { const s = readFileSync(`/proc/${pid}/stat`, "utf8"); return Number(s.slice(s.lastIndexOf(")") + 2).split(" ")[19]) }
const LIM = { WAIT_MS: 4000, ECHO_MARGIN_MS: 300, AWAIT_MS: 6000, IDLE_GRACE_MS: 1500, PARTS_ASK_MS: 3000, MIC_SILENT_MS: 1500 }
const ENDED = "Chef a fini sans répondre à ta phrase."
// a reply over PART_CHARS for the ear: two parts (review 2's drive2.mjs `parts`)
const LONG = Array.from({ length: 6 }, (_, i) => `Étape ${i + 1} : fais revenir les oignons doucement dans le beurre, sans les colorer, pendant cinq bonnes minutes.`).join(" ")

const results = []
const kids = []
const claim = (name, ok, detail = "") => {
	if (only && name !== only) return
	results.push({ name, ok })
	console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: ${detail}`}`)
}
const ROOT = mkdtempSync(join(tmpdir(), "voice-listener-"))
// THE GUARD (review 3's measure): every sound binary first on PATH is a no-op that writes its call down - no test can make a
// sound, and a call to spd-say (R3-6) is seen. spd-say also takes 3 s, as a real one speaking would: a listener that waits for
// it is seen too.
const GUARD = join(ROOT, "guard-bin"), GUARD_LOG = join(ROOT, "guard.log")
mkdirSync(GUARD)
for (const b of ["spd-say", "pw-play", "pw-record", "paplay", "aplay", "pw-cat"]) {
	writeFileSync(join(GUARD, b), `#!/bin/sh\necho "${b}" >> "${GUARD_LOG}"\n${b === "spd-say" ? "sleep 3\n" : ""}exit 0\n`)
	chmodSync(join(GUARD, b), 0o755)
}
const guarded = () => { try { return readFileSync(GUARD_LOG, "utf8").split("\n").filter(Boolean) } catch { return [] } }
process.on("exit", () => { for (const k of kids) try { k.kill("SIGKILL") } catch {} try { rmSync(ROOT, { recursive: true, force: true }) } catch {} })
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(130))

// ── ONE SCENARIO: a listener, its fakes, its registered "sessions" (sleeping processes, each its own transcript) ────────
// opts.lim: limits for this one; opts.agents: more names than Chef; opts.mic: the capture path (a fake pw-record, a fake
// pactl), not --input
async function scenario(name, fn, opts = {}) {
	const dir = join(ROOT, name), rt = join(dir, "rt")
	mkdirSync(join(rt, "reg"), { recursive: true })
	const P = { ctl: join(dir, "ctl.jsonl"), pcm: join(dir, "pcm.jsonl"), said: join(dir, "said.jsonl"), played: join(dir, "played.jsonl"),
		calls: join(dir, "typist.jsonl"), answer: join(dir, "answer.json"), deaf: join(dir, "deaf"), starts: join(dir, "starts.jsonl"), dev: join(dir, "devices.json"), hang: join(dir, "hang") }
	writeFileSync(P.ctl, "")
	const sessions = {}, roster = {}
	for (const n of ["Chef", ...(opts.agents || [])]) {
		const sleeper = spawn("sleep", ["600"], { stdio: "ignore" })
		kids.push(sleeper)
		await nap(50)
		const tx = join(dir, `tx-${n}.jsonl`)
		writeFileSync(tx, "")
		const reg = { v: 1, pid: sleeper.pid, start: tick(sleeper.pid), name: n, followMs: 5000, kittyWindow: null, kittySock: null, transcript: tx, source: "startup", at: new Date().toISOString() }
		writeFileSync(join(rt, "reg", `${sleeper.pid}.json`), JSON.stringify(reg) + "\n")
		sessions[n] = { sleeper, pid: sleeper.pid, tx, reg, n: 0 }
		roster[n] = { folder: join(dir, `agent-${n}`), followMs: 5000 }
	}
	writeFileSync(join(dir, "roster.json"), JSON.stringify(roster))
	const env = { ...process.env, PATH: `${GUARD}:${process.env.PATH}`, VOICE_RUNTIME: rt, VOICE_ROSTER: join(dir, "roster.json"), VOICE_CACHE: join(dir, "cache"),
		VOICE_STT: JSON.stringify([process.execPath, FAKES, "stt", P.ctl, P.pcm]), VOICE_TTS: JSON.stringify([process.execPath, FAKES, "tts", P.said]),
		VOICE_PLAYER: JSON.stringify([process.execPath, FAKES, "player", P.played, P.hang]),
		VOICE_TYPIST: JSON.stringify([process.execPath, FAKES, "scripted-typist", P.calls, P.answer]), VOICE_LIMITS: JSON.stringify({ ...LIM, ...(opts.lim || {}) }) }
	for (const k of ["VOICE_SOURCE", "VOICE_SINK", "VOICE_CAPTURE", "VOICE_PACTL", "KITTY_LISTEN_ON", "KITTY_WINDOW_ID"]) delete env[k]
	if (opts.mic) {
		writeFileSync(P.dev, JSON.stringify({ sources: ["fake-mic"], sinks: ["fake-out"] }))
		Object.assign(env, { VOICE_SOURCE: "fake-mic", VOICE_SINK: "fake-out", VOICE_PACTL: JSON.stringify([process.execPath, FAKES, "pactl", P.dev]),
			VOICE_CAPTURE: JSON.stringify(opts.capture || [process.execPath, FAKES, "capture", P.deaf, P.starts]), VOICE_DEVICE_MS: "500" })
	}
	Object.assign(env, opts.env || {})
	const L = spawn(process.execPath, [join(DIR, "voice.mjs"), ...(opts.mic ? [] : ["--input", "-"])], { env, stdio: ["pipe", "ignore", "pipe"] })
	kids.push(L)
	const events = []
	let exitCode = null, exitAt = null
	createInterface({ input: L.stderr }).on("line", (l) => { try { events.push(JSON.parse(l)) } catch {} })
	L.on("exit", (c) => { exitCode = c; exitAt = Date.now() })
	L.stdin.on("error", () => {})
	const mic = opts.mic ? null : setInterval(() => { if (!L.stdin.destroyed && exitCode === null) L.stdin.write(Buffer.alloc(640, 0x11)) }, 20)
	const spool = (pid, o) => {
		const f = join(rt, "spool", `${Date.now()}-${pid}-${Math.random().toString(36).slice(2)}.json`)
		writeFileSync(`${f}.tmp`, JSON.stringify({ pid, at: Date.now(), ...o })); renameSync(`${f}.tmp`, f)
	}
	const x = {
		P, rt, sessions, events,
		said: () => lines(P.said).map((r) => r.text),
		ev: (e, pred = () => true) => events.filter((r) => r.ev === e && pred(r)),
		say: (text, extra = {}) => appendFileSync(P.ctl, JSON.stringify({ type: "phrase", text, ...extra }) + "\n"),
		answer: (answer, delay = 0) => writeFileSync(P.answer, JSON.stringify({ answer, delay })),
		calls: (phase = "end") => lines(P.calls).filter((r) => r.phase === phase),
		taken: () => lines(P.calls).filter((r) => r.phase === "end" && r.answer.taken).map((r) => r.text),
		// the agent's reply, its Stop dropped as hooks/event.mjs drops it, then its turn closed - as the session writes them
		reply: (text, who = "Chef") => {
			const S = sessions[who]
			appendFileSync(S.tx, JSON.stringify({ type: "assistant", message: { role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text }] } }) + "\n")
			spool(S.pid, { hook_event_name: "Stop", stop_hook_active: false, transcript_path: S.tx, last_assistant_message: text })
			appendFileSync(S.tx, JSON.stringify({ type: "system", subtype: "turn_duration", durationMs: 1 }) + "\n")
		},
		// Esc at the PC, or "No" to a permission: the turn ends with this row and NO Stop
		interrupt: (who = "Chef") => appendFileSync(sessions[who].tx, JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text: "[Request interrupted by user]" }] } }) + "\n"),
		notify: (pid) => spool(pid, { hook_event_name: "Notification", notification_type: "permission_prompt", message: "Claude needs your permission" }),
		marker: (pid) => existsSync(join(rt, "await", String(pid))),
		order: (pred) => events.filter(pred).map((e) => e.ev === "stop" ? "read" : e.ev),
		devices: (here) => writeFileSync(P.dev, JSON.stringify(here ? { sources: ["fake-mic"], sinks: ["fake-out"] } : { sources: [], sinks: [] })),
		// `voix stop` (systemd's SIGTERM), and the listener's exit once it came
		term: () => L.kill("SIGTERM"),
		exit: () => exitCode === null ? null : { code: exitCode, at: exitAt },
		// each text the TTS was asked to say, with when (the fake writes it as it gets it)
		saidAt: (text, from = 0, to = Infinity) => lines(P.said).filter((r) => r.text === text && r.at >= from && r.at < to).length,
	}
	x.answer({ taken: true, proved: true, shownMs: 0 })
	await until(() => x.ev("ready").length && x.said().includes("J'écoute."), 8000)
	await nap(LIM.ECHO_MARGIN_MS + 200)
	try { await fn(x) } catch (e) { console.log(`FAIL ${name}.crashed: ${e.stack}`); results.push({ name: `${name}.crashed`, ok: false }) }
	if (mic) clearInterval(mic)
	if (exitCode === null) { L.kill("SIGTERM"); await until(() => exitCode !== null, 6000) }
	for (const S of Object.values(sessions)) try { S.sleeper.kill() } catch {}
}
const SCEN = {
	queue: ["queue.both-read"], whole: ["queue.whole"], timeout: ["parts.timeout"], queued: ["readings.queued"],
	idle: ["wait.ends-idle"], clear: ["wait.ends-clear"], gone: ["wait.ends-gone"], stale: ["wait.ends-stale"],
	replaced: ["heard.replaced"], carried: ["heard.carried"], carriedUnproved: ["heard.carried-unproved"], third: ["heard.third"],
	unproved: ["sent.proved"], control: ["typed.control-said"], unclear: ["lone.unclear-said"], mic: ["mic.watchdog"], hang: ["sound.unstuck"],
	straddle: ["reading.straddle"], holds: ["headset.holds", "headset.reading-said"], missedReply: ["headset.reply-missed"], exits: ["mic.exits"], ttsFail: ["tts.fails-quiet"],
	lateStop: ["wait.ends-late-stop"],
	// round 4b (REVIEW-voice-4, DISPOSITION-voice-4)
	straddleStop: ["reading.straddle-stop"], straddleLone: ["reading.straddle-lone"], straddleMore: ["reading.straddle-more"],
	flap: ["headset.flap"], cutSaid: ["headset.cut-said", "headset.every-kind"], bye: ["stop.bye-heard"],
}
const want = (s) => !only || SCEN[s].includes(only)
if (only && !Object.values(SCEN).flat().includes(only)) { console.log(`FAIL ${only}: no such claim`); process.exit(1) }
const isTyped = (e) => e.ev === "typed", isRead = (e) => e.ev === "stop" && e.read

// ── B1 + V2-2's positive control: a second phrase during the first one's turn - BOTH replies read, in order; a ONE-part
// first reply still lets the waiting phrase go as soon as its reading ends ──────────────────────────────────────────
if (want("queue")) await scenario("queue", async (x) => {
	const P1 = "[vocal] combien de temps pour les pâtes ?", P2 = "[vocal] et pour le riz ?"
	const RA = "Pour les pâtes : dix minutes.", RB = "Pour le riz : douze minutes."
	x.say("Chef, combien de temps pour les pâtes ?")
	await until(() => x.taken().length >= 1 && x.ev("typed").length >= 1, 5000)
	x.answer({ retry: true, why: "busy" })            // the chef now works on phrase 1: the real typist would say so
	x.say("Chef, et pour le riz ?")
	await until(() => x.ev("waiting").length >= 1, 5000)
	await nap(800)
	x.reply(RA)                                         // phrase 1's ONE Stop
	x.answer({ taken: true, proved: true, shownMs: 0 })
	await until(() => x.taken().includes(P2), 6000)
	x.reply(RB)
	await until(() => x.said().includes(forTheEar(RB)), 5000)
	await nap(300)
	const said = x.said(), ia = said.indexOf(forTheEar(RA)), ib = said.indexOf(forTheEar(RB))
	const order = x.order((e) => isTyped(e) || e.ev === "waiting" || isRead(e) || e.ev === "reading-end")
	const firstRead = order.indexOf("read"), endA = order.indexOf("reading-end"), secondTyped = order.indexOf("typed", order.indexOf("typed") + 1)
	const tEnd = (x.ev("reading-end")[0] || {}).t, tTyped = (x.ev("typed")[1] || {}).t
	// positive controls: phrase 2 really waited DURING phrase 1's turn; and it went at once after a one-part reading
	claim("queue.both-read", ia >= 0 && ib > ia && JSON.stringify(x.taken()) === JSON.stringify([P1, P2]) && order.slice(0, firstRead).includes("waiting") &&
		secondTyped > endA && endA > firstRead && tTyped - tEnd < 2500 && !said.some((t) => /n'a pas répondu|a fini sans/.test(t)), JSON.stringify({ said, taken: x.taken(), order, afterEnd: tTyped - tEnd }))
})

// ── V2-2: a first reply in TWO parts and a phrase waiting - the reading whole, « Oui. » to its parts, never typed ─────
if (want("whole")) await scenario("whole", async (x) => {
	const P1 = "[vocal] la recette de la sauce ?", P2 = "[vocal] et pour le riz ?", RB = "Pour le riz : douze minutes."
	const PA = parts(forTheEar(LONG))
	x.say("Chef, la recette de la sauce ?")
	await until(() => x.taken().length >= 1, 5000)
	x.answer({ retry: true, why: "busy" })
	x.say("Chef, et pour le riz ?")
	await until(() => x.ev("waiting").length >= 1, 5000)
	await nap(500)
	x.answer({ taken: true, proved: true, shownMs: 0 })
	x.reply(LONG)
	await until(() => x.ev("read-end", (e) => e.part === 0 && e.more).length, 10000)
	await nap(LIM.ECHO_MARGIN_MS + 200)
	x.say("Oui.")                                       // the owner answers reply 1's « Je continue ? »
	await until(() => x.taken().includes(P2), 10000)
	x.reply(RB)
	await until(() => x.said().includes(forTheEar(RB)), 8000)
	await nap(300)
	const said = x.said(), i1 = said.indexOf(`${PA[0]} Je continue ?`), i2 = said.findIndex((t) => t.startsWith(PA[1].slice(0, 40))), ib = said.indexOf(forTheEar(RB))
	const order = x.order((e) => isTyped(e) || e.ev === "reading-end")
	claim("queue.whole", PA.length === 2 && i1 >= 0 && i2 > i1 && ib > i2 && JSON.stringify(x.taken()) === JSON.stringify([P1, P2]) &&
		order.indexOf("typed", 1) > order.indexOf("reading-end") && x.ev("reading-end")[0]?.why === "read", JSON.stringify({ parts: PA.length, said: said.map((t) => t.slice(0, 50)), taken: x.taken(), order }))
})

// ── V2-2's bound: « Je continue ? » unanswered - the reading ends after PARTS_ASK_MS, and the waiting phrase goes ──────
if (want("timeout")) await scenario("timeout", async (x) => {
	const P2 = "[vocal] et pour le riz ?", RB = "Pour le riz : douze minutes."
	const PA = parts(forTheEar(LONG))
	x.say("Chef, la recette de la sauce ?")
	await until(() => x.taken().length >= 1, 5000)
	x.answer({ retry: true, why: "busy" })
	x.say("Chef, et pour le riz ?")
	await until(() => x.ev("waiting").length >= 1, 5000)
	x.answer({ taken: true, proved: true, shownMs: 0 })
	x.reply(LONG)
	await until(() => x.taken().includes(P2), LIM.PARTS_ASK_MS + 10000)
	x.reply(RB)
	await until(() => x.said().includes(forTheEar(RB)), 8000)
	await nap(300)
	const said = x.said()
	claim("parts.timeout", x.taken().includes(P2) && said.includes(forTheEar(RB)) && !said.some((t) => t.startsWith(PA[1].slice(0, 40))) &&
		x.ev("reading-end")[0]?.why === "unanswered" && !said.some((t) => /occupé/.test(t)), JSON.stringify({ said: said.map((t) => t.slice(0, 50)), taken: x.taken(), ends: x.ev("reading-end") }))
})

// ── V2-2: two agents' replies back to back - the second WAITS for the first reading, whole; « Oui. » to the first ──────
if (want("queued")) await scenario("queued", async (x) => {
	const RW = "Work : la revue est finie, rien à signaler."
	const PA = parts(forTheEar(LONG))
	x.say("Chef, la recette de la sauce ?")
	await until(() => x.taken().length >= 1, 5000)
	x.say("Work, où en es-tu ?")
	await until(() => x.taken().length >= 2, 5000)
	x.reply(LONG, "Chef")
	await nap(150)                                      // the spool is read in name order: the Chef's Stop first, for sure
	x.reply(RW, "Work")
	await until(() => x.ev("read-end", (e) => e.part === 0 && e.more).length, 10000)
	await nap(LIM.ECHO_MARGIN_MS + 200)
	x.say("Oui.")
	await until(() => x.said().includes(forTheEar(RW)), 10000)
	await nap(1500)
	const said = x.said(), i1 = said.indexOf(`${PA[0]} Je continue ?`), i2 = said.findIndex((t) => t.startsWith(PA[1].slice(0, 40))), iw = said.indexOf(forTheEar(RW))
	claim("readings.queued", i1 >= 0 && i2 > i1 && iw > i2 && !x.taken().some((t) => /Oui/.test(t)) && x.ev("reply-queued").length === 1,
		JSON.stringify({ said: said.map((t) => t.slice(0, 50)), taken: x.taken(), queued: x.ev("reply-queued").length }))
}, { agents: ["Work"] })

// ── V2-2's own bound: the player HANGS on reply 1 - killed past its length, the reading ends, the waiting phrase goes ──
if (want("hang")) await scenario("hang", async (x) => {
	const P2 = "[vocal] et pour le riz ?", RA = "Pour les pâtes : dix minutes.", RB = "Pour le riz : douze minutes."
	x.say("Chef, combien de temps pour les pâtes ?")
	await until(() => x.taken().length >= 1, 5000)
	x.answer({ retry: true, why: "busy" })
	x.say("Chef, et pour le riz ?")
	await until(() => x.ev("waiting").length >= 1, 5000)
	await nap(800)                                      // the "wait" beep played; the next sound's player hangs: reply 1's
	writeFileSync(x.P.hang, "")
	x.answer({ taken: true, proved: true, shownMs: 0 })
	x.reply(RA)
	await until(() => x.ev("player-stuck").length >= 1, 8000)
	rmSync(x.P.hang)
	await until(() => x.taken().includes(P2), 8000)
	x.reply(RB)
	await until(() => x.said().includes(forTheEar(RB)), 8000)
	await until(() => x.ev("reading-end").length >= 2, 8000)   // reply 2's reading ends when its sound has played
	claim("sound.unstuck", x.ev("player-stuck").length >= 1 && x.taken().includes(P2) && x.said().includes(forTheEar(RB)) && x.ev("reading-end").length >= 2,
		JSON.stringify({ stuck: x.ev("player-stuck").length, taken: x.taken(), said: x.said(), ends: x.ev("reading-end").length }))
}, { lim: { PLAYER_SLACK_MS: 1000, WAIT_MS: 20000 } })

// ── V2-1: a turn that ends with NO Stop (Esc) - its wait ends in seconds, said; the phrase waiting behind it is typed ───
if (want("idle")) await scenario("idle", async (x) => {
	const P2 = "[vocal] et le poivre ?"
	// positive control 1: a turn that ends WITH its Stop - the reply read, no wait ended
	x.say("Chef, combien de sel ?")
	await until(() => x.taken().length >= 1, 5000)
	x.reply("Une pincée.")
	await until(() => x.said().includes("Une pincée."), 5000)
	await nap(LIM.IDLE_GRACE_MS + 1200)
	const endedAfterStop = x.said().filter((t) => t === ENDED).length
	// phrase 1, its turn running; phrase 2 waits behind it
	x.say("Chef, mets un minuteur de dix minutes.")
	await until(() => x.taken().length >= 2, 5000)
	x.answer({ retry: true, why: "busy" })
	x.say("Chef, et le poivre ?")
	await until(() => x.ev("waiting").length >= 1, 5000)
	// positive control 2: a turn still running keeps the wait, past the grace
	await nap(LIM.IDLE_GRACE_MS + 1500)
	const keptWhileBusy = !x.said().includes(ENDED) && !x.taken().includes(P2)
	x.answer({ taken: true, proved: true, shownMs: 0 })
	const t = Date.now()
	x.interrupt()
	await until(() => x.taken().includes(P2), 8000)
	const took = Date.now() - t
	// the sentence goes through the sound queue (the failure's beeps first): phrase 2's retry may type it before the sentence
	// reaches the TTS (round 4's first run read `said` 300 ms after the typing, too soon). Bounded: 3 s
	await until(() => x.said().includes(ENDED), 3000)
	await nap(300)
	const said = x.said()
	claim("wait.ends-idle", endedAfterStop === 0 && keptWhileBusy && said.filter((s) => s === ENDED).length === 1 && x.taken().includes(P2) &&
		took < LIM.IDLE_GRACE_MS + 3000 && !said.some((s) => /occupé|n'a pas répondu/.test(s)), JSON.stringify({ endedAfterStop, keptWhileBusy, took, said, taken: x.taken() }))
}, { lim: { WAIT_MS: 10000, AWAIT_MS: 60000 } })

// ── V2-1: the session began another conversation (/clear, then a prompt at the PC) - the wait ends, said ──────────────
if (want("clear")) await scenario("clear", async (x) => {
	const S = x.sessions.Chef
	x.say("Chef, combien de sel ?")
	await until(() => x.taken().length >= 1, 5000)
	await nap(LIM.IDLE_GRACE_MS + 1000)
	const keptWhileBusy = !x.said().includes(ENDED)        // the positive control: its turn running, the wait holds
	const tx2 = join(x.rt, "..", "tx-after-clear.jsonl")
	writeFileSync(tx2, JSON.stringify({ type: "user", message: { role: "user", content: "une question tapée au PC après /clear" } }) + "\n")
	writeFileSync(join(x.rt, "reg", `${S.pid}.json`), JSON.stringify({ ...S.reg, transcript: tx2, source: "clear", at: new Date(Date.now() + 1).toISOString() }) + "\n")
	await until(() => x.said().includes(ENDED), 5000)
	await nap(300)
	claim("wait.ends-clear", keptWhileBusy && x.said().filter((t) => t === ENDED).length === 1 && !x.marker(S.pid), JSON.stringify({ keptWhileBusy, said: x.said(), marker: x.marker(S.pid) }))
}, { lim: { AWAIT_MS: 60000 } })

// ── V2-3 / V2-10: a session gone while its reply is awaited - said; its prompts are never spoken after ────────────────
if (want("gone")) await scenario("gone", async (x) => {
	const S = x.sessions.Chef
	const GONE = "Chef n'est plus là, sa réponse ne sera pas lue."
	x.say("Chef, combien de sel ?")
	await until(() => x.taken().length >= 1, 5000)
	await nap(1500)
	const kept = !x.said().includes(GONE)
	S.sleeper.kill()
	await until(() => x.said().includes(GONE), 4000)
	x.notify(S.pid)
	await nap(1500)
	claim("wait.ends-gone", kept && x.said().filter((t) => t === GONE).length === 1 && !x.said().some((t) => /attend une réponse/.test(t)) && !x.marker(S.pid),
		JSON.stringify({ kept, said: x.said(), marker: x.marker(S.pid) }))
}, { lim: { AWAIT_MS: 60000 } })

// ── V2-3: a phrase retrying, then its session's registration gone - its failure said, its slot not left behind ─────────
if (want("stale")) await scenario("stale", async (x) => {
	const S = x.sessions.Chef
	x.answer({ retry: true, why: "busy" })
	x.say("Chef, combien de sel ?")
	await until(() => x.ev("waiting").length >= 1, 5000)
	const markerWhileRetrying = x.marker(S.pid)
	rmSync(join(x.rt, "reg", `${S.pid}.json`))
	await until(() => x.said().some((t) => /pas là/.test(t)), 5000)
	await nap(2000)
	x.notify(S.pid)
	await nap(1500)
	claim("wait.ends-stale", markerWhileRetrying && x.said().filter((t) => t === "Chef n'est pas là, ta phrase n'est pas partie.").length === 1 &&
		!x.marker(S.pid) && !x.said().some((t) => /attend une réponse/.test(t)), JSON.stringify({ markerWhileRetrying, said: x.said(), marker: x.marker(S.pid) }))
}, { lim: { WAIT_MS: 20000 } })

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

// ── V2-5: ... the attempt then taken but NOT proved (S5) - its failure said, the second one still typed ────────────────
if (want("carriedUnproved")) await scenario("carriedUnproved", async (x) => {
	x.answer({ taken: true, proved: false, shownMs: 0 }, 1500)
	x.say("Chef, combien de sel ?")
	await until(() => x.calls("start").length >= 1, 5000)
	await nap(400)
	x.say("Chef, et combien de poivre ?")
	await until(() => x.ev("phrase", (e) => e.act === "send").length >= 2, 3000)
	x.answer({ taken: true, proved: true, shownMs: 0 })
	await until(() => x.taken().length >= 2, 6000)
	await nap(300)
	claim("heard.carried-unproved", x.said().filter((t) => t === "Je ne vois pas ta phrase chez Chef, sa réponse ne sera pas lue.").length === 1 && x.taken().at(-1) === "[vocal] et combien de poivre ?",
		JSON.stringify({ said: x.said(), taken: x.taken() }))
})

// ── V2-5: a THIRD phrase while the typist runs - the second's place taken, said; then the first's, said: two sentences ──
if (want("third")) await scenario("third", async (x) => {
	x.answer({ retry: true, why: "busy" }, 1500)
	x.say("Chef, combien de sel ?")
	await until(() => x.calls("start").length >= 1, 5000)
	await nap(300)
	x.say("Chef, et le poivre ?")
	x.say("Chef, et l'huile ?")
	await until(() => x.ev("phrase", (e) => e.act === "send").length >= 3, 3000)
	x.answer({ taken: true, proved: true, shownMs: 0 })
	await until(() => x.taken().length >= 1, 6000)
	await nap(500)
	claim("heard.third", x.said().filter((t) => t === "Phrase remplacée.").length === 2 && JSON.stringify(x.taken()) === JSON.stringify(["[vocal] et l'huile ?"]),
		JSON.stringify({ said: x.said(), taken: x.taken() }))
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

// ── V2-4: after « Oui ? », a phrase the gates drop is SAID dropped; a near one goes (the positive control) ─────────────
if (want("unclear")) await scenario("unclear", async (x) => {
	x.say("Chef.")
	await until(() => x.said().includes("Oui ?"), 5000)
	await nap(LIM.ECHO_MARGIN_MS + 300)
	x.say("Tu me passes le sel ?", { level_db: -60 })
	await until(() => x.said().includes("Je n'ai pas compris."), 5000)
	await nap(LIM.ECHO_MARGIN_MS + 500)
	const callsAfterFar = x.calls("start").length
	x.say("Chef.")
	await until(() => x.said().filter((t) => t === "Oui ?").length >= 2, 5000)
	await nap(LIM.ECHO_MARGIN_MS + 300)
	x.say("Combien de sel ?")
	await until(() => x.taken().length >= 1, 5000)
	claim("lone.unclear-said", callsAfterFar === 0 && x.said().filter((t) => t === "Je n'ai pas compris.").length === 1 && JSON.stringify(x.taken()) === JSON.stringify(["[vocal] Combien de sel ?"]),
		JSON.stringify({ callsAfterFar, said: x.said(), taken: x.taken() }))
})

// ── V2-6: the capture goes DEAF (alive, writing nothing) - said once, restarted until PCM comes back ──────────────────
if (want("mic")) await scenario("mic", async (x) => {
	const SILENT = "Le micro ne répond plus."
	const starts = () => lines(x.P.starts).length
	await nap(2500)
	const quietBefore = !x.said().includes(SILENT) && starts() === 1          // the positive control: a live mic, no alarm
	writeFileSync(x.P.deaf, "")
	await until(() => x.said().includes(SILENT), LIM.MIC_SILENT_MS + 4000)
	await nap(3500)                                                        // still deaf: restarted again, not said again
	const saidOnce = x.said().filter((t) => t === SILENT).length, startsDeaf = starts()
	rmSync(x.P.deaf)
	const tBack = Date.now()
	await nap(3500)
	const liveAfter = lines(x.P.pcm).filter((c) => c.at > tBack && !c.zero).length
	claim("mic.watchdog", quietBefore && saidOnce === 1 && startsDeaf >= 3 && liveAfter > 20, JSON.stringify({ quietBefore, saidOnce, startsDeaf, liveAfter, said: x.said() }))
}, { mic: true })

// ── R3-1 (review 3): a phrase transcribed just AFTER the Stop, before « Je continue ? » - it ends nothing, it waits; the
// reading is whole and « Oui. » goes to it. The positive control: a new phrase AFTER the question declines the reading ──
if (want("straddle")) await scenario("straddle", async (x) => {
	const PA = parts(forTheEar(LONG)), P2 = "[vocal] et pour le riz ?", P3 = "[vocal] et le sel ?"
	x.say("Chef, la recette de la sauce ?")
	await until(() => x.taken().length >= 1, 5000)
	await nap(1000)
	x.reply(LONG)
	await nap(150)
	x.say("Chef, et pour le riz ?")                     // spoken while the chef worked, transcribed after its Stop
	await until(() => x.ev("read-end", (e) => e.part === 0 && e.more).length >= 1, 10000)
	const typedBeforeQuestion = x.taken().includes(P2)
	await nap(LIM.ECHO_MARGIN_MS + 200)
	x.say("Oui.")                                       // the owner answers the « Je continue ? » he heard
	await until(() => x.taken().includes(P2), 10000)
	x.reply(LONG)                                       // phrase 2's reply, two parts too
	await until(() => x.ev("read-end", (e) => e.part === 0 && e.more).length >= 2, 10000)
	await nap(LIM.ECHO_MARGIN_MS + 200)
	const tDecline = Date.now()
	x.say("Chef, et le sel ?")                          // the question open: this one declines the rest (the design)
	await until(() => x.taken().includes(P3), 5000)
	const tookP3 = Date.now() - tDecline
	await nap(300)
	const said = x.said(), ends = x.ev("reading-end").map((e) => e.why)
	claim("reading.straddle", !typedBeforeQuestion && said.filter((t) => t.startsWith(PA[1].slice(0, 40))).length === 1 && !x.taken().some((t) => /Oui/.test(t)) &&
		ends[0] === "read" && ends[1] === "a new phrase" && x.taken().includes(P3) && tookP3 < 2500,
		JSON.stringify({ typedBeforeQuestion, said: said.map((t) => t.slice(0, 40)), taken: x.taken(), ends, tookP3 }))
})

// ── R3-3 (review 3): the headset gone during a reading - the phrase waiting is HELD, not typed while nobody hears; on its
// return the cut reading is said, then the phrase goes and its reply is read ────────────────────────────────────────────
if (want("holds")) await scenario("holds", async (x) => {
	const P2 = "[vocal] et pour le riz ?", RB = "Pour le riz : douze minutes."
	x.say("Chef, la recette de la sauce ?")
	await until(() => x.taken().length >= 1, 5000)
	x.answer({ retry: true, why: "busy" })
	x.say("Chef, et pour le riz ?")
	await until(() => x.ev("waiting").length >= 1, 5000)
	x.answer({ taken: true, proved: true, shownMs: 0 })
	x.reply(LONG)
	await until(() => x.ev("reply-sound").length >= 1, 8000)
	x.devices(false)
	await until(() => x.ev("headset", (e) => e.present === false).length, 3000)
	await nap(2500)
	const typedWhileGone = x.taken().includes(P2)
	x.devices(true)
	await until(() => x.taken().includes(P2), 8000)
	x.reply(RB)
	await until(() => x.said().includes(forTheEar(RB)), 8000)
	const said = x.said(), ib = said.indexOf("Le casque a été coupé. Ce qui a été dit pendant est perdu."), ic = said.indexOf("La lecture en cours a été coupée.")
	const order = x.order((e) => e.ev === "headset" || e.ev === "typed")
	claim("headset.holds", !typedWhileGone && ib >= 0 && order.lastIndexOf("typed") > order.lastIndexOf("headset") && said.indexOf(forTheEar(RB)) > ib,
		JSON.stringify({ typedWhileGone, said: said.map((t) => t.slice(0, 50)), order }))
	// N5 (review 4): the cut reading SAID is its own claim, not `holds`'s - the positive control: the reading was cut
	claim("headset.reading-said", x.ev("reading-end", (e) => e.why === "headset lost").length === 1 && ib >= 0 && ic > ib && said.filter((t) => t === "La lecture en cours a été coupée.").length === 1,
		JSON.stringify({ ends: x.ev("reading-end"), said: said.map((t) => t.slice(0, 50)) }))
}, { mic: true, lim: { WAIT_MS: 20000 } })

// ── R3-3: a reply, and a failure, while the headset is gone - neither "read" into the void: both said on its return ────
if (want("missedReply")) await scenario("missedReply", async (x) => {
	const S = x.sessions.Chef, RA = "Pour les pâtes : dix minutes."
	x.say("Chef, combien de temps pour les pâtes ?")
	await until(() => x.taken().length >= 1, 5000)
	x.devices(false)
	await until(() => x.ev("headset", (e) => e.present === false).length, 3000)
	x.notify(S.pid)                                    // a dialog in its window, nobody to hear it
	await nap(300)
	x.reply(RA)                                         // its reply, nobody to hear it
	await nap(1500)
	const nothingWhileGone = !x.said().some((t) => t === forTheEar(RA) || /attend une réponse/.test(t))
	x.devices(true)
	await until(() => x.said().some((t) => /attend une réponse/.test(t)), 5000)
	await nap(300)
	await until(() => x.said().includes("Une réponse de Chef n'a pas été lue."), 3000)
	await nap(2000)                                    // R4-2's positive control: ONE loss says each of them exactly once
	const said = x.said(), ib = said.indexOf("Le casque a été coupé. Ce qui a été dit pendant est perdu.")
	const once = (t) => said.filter((s) => s === t).length === 1
	claim("headset.reply-missed", nothingWhileGone && !said.includes(forTheEar(RA)) && ib >= 0 && said.indexOf("Une réponse de Chef n'a pas été lue.") > ib &&
		said.indexOf("Chef attend une réponse à l'écran.") > ib && once("Une réponse de Chef n'a pas été lue.") && once("Chef attend une réponse à l'écran.") &&
		once("Le casque a été coupé. Ce qui a été dit pendant est perdu."), JSON.stringify({ nothingWhileGone, said }))
}, { mic: true, lim: { AWAIT_MS: 60000 } })

// ── R3-4, R4-3 (reviews 3, 4): a capture that EXITS, again and again - « Le micro ne répond plus. » said ONCE, and its restarts
// BOUNDED: one pending at a time, at most ~2 starts/s over 20 s, for an instant exit AND a 50-ms life (round 4 added a 1-s
// chain per watchdog start: 808 starts in 60 s, rising). The positive controls: it really was restarted (>= 10 starts), and a
// capture that works again recovers (its PCM flows, `mic back`) ────────────────────────────────────────────────────────────
if (want("exits")) {
	const SILENT = "Le micro ne répond plus.", r = {}
	for (const [shape, life] of [["instant", ""], ["50ms", "sleep 0.05; "]]) {
		const dir = join(ROOT, `exits-${shape}`), startLog = join(dir, "capture-starts"), broken = join(dir, "broken")
		mkdirSync(dir, { recursive: true }); writeFileSync(broken, ""); writeFileSync(startLog, "")
		// a pw-record that writes its start down, then exits while `broken` is there - else it is fakes.mjs's live capture
		const capture = ["/bin/sh", "-c", `echo s >> "$0"; if [ -e "$1" ]; then ${life}exit 1; fi; exec "$2" "$3" capture "$4" "$5"`,
			startLog, broken, process.execPath, FAKES, join(dir, "never-deaf"), join(dir, "live-starts.jsonl")]
		await scenario(`exits-${shape}`, async (x) => {
			const starts = () => readFileSync(startLog, "utf8").split("\n").filter(Boolean).length
			const n0 = starts(), t0 = Date.now()
			await nap(20000)
			const n = starts() - n0, s = (Date.now() - t0) / 1000
			rmSync(broken)                                  // the device answers again
			const tBack = Date.now()
			await until(() => x.ev("mic", (e) => e.back).length, 5000)
			await nap(1500)
			r[shape] = { starts: n, perS: Math.round(n / s * 100) / 100, ended: x.ev("capture-ended").length, silentSaid: x.said().filter((t) => t === SILENT).length,
				back: x.ev("mic", (e) => e.back).length, live: lines(x.P.pcm).filter((c) => c.at > tBack && !c.zero).length }
		}, { mic: true, capture })
	}
	const ok = (v) => !!v && v.silentSaid === 1 && v.starts >= 10 && v.starts <= 40 && v.back === 1 && v.live > 20
	claim("mic.exits", ok(r.instant) && ok(r["50ms"]), JSON.stringify(r))
}

// ── R3-6 (review 3): Piper broken - never spd-say (the room, a blocked listener): the failure's beeps on the headset, and
// the next phrase still typed at once ──────────────────────────────────────────────────────────────────────────────────
if (want("ttsFail")) await scenario("ttsFail", async (x) => {
	await nap(1000)
	const t = Date.now()
	x.say("Chef, combien de sel ?")
	await until(() => x.taken().length >= 1, 8000)
	const took = Date.now() - t
	await nap(500)
	claim("tts.fails-quiet", x.ev("tts-failed").length >= 1 && x.ev("sound", (e) => e.kind === "fail").length >= 1 && !guarded().includes("spd-say") && took < 2000,
		JSON.stringify({ ttsFailed: x.ev("tts-failed").length, failBeeps: x.ev("sound", (e) => e.kind === "fail").length, guard: guarded(), took }))
}, { env: { FAKE_TTS_FAIL: "1" } })

// ── R3-5 (review 3): the Stop lands AFTER the session already reads idle (turn closed first) - inside the grace: the reply
// is read, the wait does not end with « a fini sans répondre ». The positive control: the session did read idle first ─────
if (want("lateStop")) await scenario("lateStop", async (x) => {
	const S = x.sessions.Chef, R = "Une pincée."
	const { readTurn } = await import(pathToFileURL(join(DIR, "..", "bin", "wake.mjs")).href)
	const { lookupOf } = await import(pathToFileURL(join(DIR, "reg.mjs")).href)
	x.say("Chef, combien de sel ?")
	await until(() => x.taken().length >= 1, 5000)
	appendFileSync(S.tx, JSON.stringify({ type: "assistant", message: { role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: R }] } }) + "\n")
	appendFileSync(S.tx, JSON.stringify({ type: "system", subtype: "turn_duration", durationMs: 1 }) + "\n")
	const idleFirst = readTurn(S.pid, lookupOf(x.rt)).state === "idle"
	await nap(2000)                                    // the Stop's file lands late, still inside the grace
	const f = join(x.rt, "spool", `${Date.now()}-${S.pid}-late.json`)
	writeFileSync(`${f}.tmp`, JSON.stringify({ pid: S.pid, at: Date.now(), hook_event_name: "Stop", stop_hook_active: false, transcript_path: S.tx, last_assistant_message: R }))
	renameSync(`${f}.tmp`, f)
	await until(() => x.said().includes(R) || x.said().includes(ENDED), 6000)
	await nap(500)
	claim("wait.ends-late-stop", idleFirst && x.said().includes(R) && !x.said().includes(ENDED), JSON.stringify({ idleFirst, said: x.said() }))
}, { lim: { IDLE_GRACE_MS: 3500, AWAIT_MS: 60000 } })

// ── R4-1 (review 4): a PARTS WORD that lands before « Je continue ? » - spoken while the chef worked, transcribed 150 ms after
// its Stop (the reviewer's `stopstraddle`, `lonenon`, and the « vas-y » form) - acts on nothing: the reading is neither ended
// nor advanced, its part 2 is read after the owner's « Oui. » to the question he heard, that « Oui. » is never typed, and the
// early word, a phrase for the chef, is typed AFTER the reading like any other. The positive control, in each: its reply in
// two parts, and the SAME words said after its « Je continue ? » drive that reading ──────────────────────────────────────────
const P1S = "[vocal] la recette de la sauce ?"
async function straddleWord(x, early, typed, again) {
	const PA = parts(forTheEar(LONG))
	x.say("Chef, la recette de la sauce ?")
	await until(() => x.taken().length >= 1, 5000)
	await nap(1000)
	x.reply(LONG)
	await nap(150)
	await early()                                       // spoken while the chef worked, transcribed after its Stop
	await until(() => x.ev("read-end", (e) => e.part === 0).length >= 1, 10000)
	// at the question: nothing ended, part 1 not queued (one reply part asked of the TTS), the early word not typed
	const atQuestion = { ends: x.ev("reading-end").length, partsQueued: x.ev("say", (e) => e.kind === "reply").length, typed: x.taken().includes(typed) }
	await nap(LIM.ECHO_MARGIN_MS + 200)
	x.say("Oui.")                                       // the owner answers the « Je continue ? » he heard
	await until(() => x.taken().includes(typed), 10000)
	// the positive control: the early word's own reply, two parts; at ITS question, the same words
	x.reply(LONG)
	await until(() => x.ev("read-end", (e) => e.part === 0).length >= 2, 10000)
	await nap(LIM.ECHO_MARGIN_MS + 200)
	await again()
	await until(() => x.ev("reading-end").length >= 2, 6000)
	await nap(800)
	// read at the END, every event in: the listener logs `typed` once the typist has EXITED, after the typist's own file shows
	// the text (read at that moment, `typed` could still be missing - round 4b's first full run)
	const tEnd = (x.ev("reading-end")[0] || {}).t, tTyped = (x.ev("typed")[1] || {}).t
	return { atQuestion, part2: x.said().filter((t) => t.startsWith(PA[1].slice(0, 40))).length, ends: x.ev("reading-end").map((e) => e.why),
		typedAfterReading: tTyped > tEnd, taken: x.taken(), said: x.said().map((t) => t.slice(0, 40)) }
}
const quiet = (q) => q.ends === 0 && q.partsQueued === 1 && !q.typed
if (want("straddleStop")) await scenario("straddleStop", async (x) => {
	const r = await straddleWord(x, () => x.say("Chef, stop."), "[vocal] stop.", () => x.say("Chef, stop."))
	claim("reading.straddle-stop", quiet(r.atQuestion) && r.part2 === 1 && r.ends.join() === "read,declined" && r.typedAfterReading &&
		JSON.stringify(r.taken) === JSON.stringify([P1S, "[vocal] stop."]), JSON.stringify(r))
})
if (want("straddleLone")) await scenario("straddleLone", async (x) => {
	// « Chef. », a pause, « Non. » (the reviewer's 400 ms) - and the same pair at the question
	const pair = async () => { x.say("Chef."); await nap(400); x.say("Non.") }
	const r = await straddleWord(x, pair, "[vocal] Non.", async () => { x.say("Chef."); await until(() => x.said().filter((t) => t === "Oui ?").length >= 2, 3000); await nap(LIM.ECHO_MARGIN_MS + 300); x.say("Non.") })
	claim("reading.straddle-lone", quiet(r.atQuestion) && r.part2 === 1 && r.ends.join() === "read,declined" && r.typedAfterReading &&
		JSON.stringify(r.taken) === JSON.stringify([P1S, "[vocal] Non."]) && r.said.filter((t) => t === "Oui ?").length === 2, JSON.stringify(r))
})
if (want("straddleMore")) await scenario("straddleMore", async (x) => {
	const r = await straddleWord(x, () => x.say("Chef, vas-y."), "[vocal] vas-y.", () => x.say("Chef, vas-y."))
	// each reading whole: part 2 read twice (the second by « Chef, vas-y. » at its question), and « vas-y » typed once
	claim("reading.straddle-more", quiet(r.atQuestion) && r.part2 === 2 && r.ends.join() === "read,read" && r.typedAfterReading &&
		JSON.stringify(r.taken) === JSON.stringify([P1S, "[vocal] vas-y."]), JSON.stringify(r))
})

// ── R4-2 (review 4): the headset FLAPS (the reviewer's `flap`) - a reply missed while it was gone; back; gone again 700 ms later,
// while the return's « Le casque a été coupé… » is still being said (« Une réponse de Chef n'a pas été lue. » still queued);
// back; gone again WHILE that sentence is being said (cut mid-sentence); back for good. It is heard exactly ONCE after the last
// return - and, heard, never again at a later loss. Positive controls: each loss came BEFORE it was heard - the second cut
// the return's first sentence and it had not reached the TTS, the third cut it, by the loss event's own word ─────────────
if (want("flap")) await scenario("flap", async (x) => {
	const MISSED = "Une réponse de Chef n'a pas été lue.", CUT = "Le casque a été coupé. Ce qui a été dit pendant est perdu."
	const at = (n, present) => (x.ev("headset", (e) => e.present === present)[n - 1] || {}).t || Infinity
	const cutAt = (n) => (x.ev("headset", (e) => e.present === false)[n - 1] || {}).cut
	const flip = async (present, n) => { x.devices(present); await until(() => x.ev("headset", (e) => e.present === present).length >= n, 3000) }
	x.say("Chef, combien de temps pour les pâtes ?")
	await until(() => x.taken().length >= 1, 5000)
	await flip(false, 1)
	x.reply("Pour les pâtes : dix minutes.")
	await until(() => x.ev("reply-missed").length, 3000)
	await nap(1000)
	await flip(true, 1)
	await nap(700)                                      // « Le casque a été coupé… » is being said (~3.5 s at FAKE_TTS_MS 60)
	await flip(false, 2)
	await nap(1000)
	await flip(true, 2)
	await until(() => x.saidAt(MISSED, at(2, true)) >= 1, 10000)
	await flip(false, 3)                                // while it is being said (~2.3 s)
	await nap(1000)
	await flip(true, 3)
	await until(() => x.saidAt(MISSED, at(3, true)) >= 1, 10000)
	await nap(3000)                                     // heard: played whole
	await flip(false, 4)
	await nap(1000)
	await flip(true, 4)
	await nap(5000)                                     // the last return's own sentence, and anything after it
	const r = { beforeLoss2: x.saidAt(MISSED, at(1, true), at(2, false)), cut2: cutAt(2), afterBack2: x.saidAt(MISSED, at(2, true), at(3, true)), cut3: cutAt(3),
		afterBack3: x.saidAt(MISSED, at(3, true), at(4, true)), afterBack4: x.saidAt(MISSED, at(4, true)), headsetSaid4: x.saidAt(CUT, at(4, true)) }
	claim("headset.flap", r.beforeLoss2 === 0 && r.cut2 === "headset" && r.afterBack2 === 1 && r.cut3 === "missed" && r.afterBack3 === 1 && r.afterBack4 === 0 && r.headsetSaid4 === 1,
		JSON.stringify({ ...r, said: x.said().map((t) => t.slice(0, 40)) }))
}, { mic: true, env: { FAKE_TTS_MS: "60" }, lim: { AWAIT_MS: 120000 } })

// ── R4-2 (review 4): at a loss, the sentence PLAYING is said again on the return (a dialog's « Chef attend une réponse à
// l'écran. », cut mid-sentence), and so is a sentence of another kind than a failure WAITING behind it (the chef's empty
// reply, « Chef a fini sans rien dire. »). Positive controls: the loss cut the failure (the loss event names it), and the
// empty reply had not been said yet ─────────────────────────────────────────────────────────────────────────────────────
if (want("cutSaid")) await scenario("cutSaid", async (x) => {
	const S = x.sessions.Chef, DIALOG = "Chef attend une réponse à l'écran.", EMPTY = "Chef a fini sans rien dire."
	x.say("Chef, combien de sel ?")
	await until(() => x.taken().length >= 1, 5000)
	x.notify(S.pid)
	await nap(60)
	x.reply("")                                         // a turn with no text: the empty reply, queued behind the dialog's sentence
	await until(() => x.said().includes(DIALOG), 5000)  // its sentence starts (~2 s at FAKE_TTS_MS 60)
	x.devices(false)
	await until(() => x.ev("headset", (e) => e.present === false).length, 3000)
	const loss = x.ev("headset", (e) => e.present === false)[0] || {}, emptyBefore = x.said().includes(EMPTY)
	await nap(1000)
	x.devices(true)
	await until(() => x.ev("headset", (e) => e.present === true).length, 3000)
	const back = (x.ev("headset", (e) => e.present === true)[0] || {}).t || Infinity
	await until(() => x.saidAt(EMPTY, back) >= 1 && x.saidAt(DIALOG, back) >= 1, 10000)
	await nap(500)
	const r = { cut: loss.cut, dialogAfter: x.saidAt(DIALOG, back), emptyBefore, emptyAfter: x.saidAt(EMPTY, back), ends: x.ev("reading-end").map((e) => e.why), said: x.said() }
	claim("headset.cut-said", r.cut === "failure" && r.dialogAfter === 1, JSON.stringify(r))
	claim("headset.every-kind", !r.emptyBefore && r.ends.join() === "headset lost" && r.emptyAfter === 1, JSON.stringify(r))
}, { mic: true, env: { FAKE_TTS_MS: "60" }, lim: { AWAIT_MS: 60000 } })

// ── N1 (review 4): `voix stop` (SIGTERM) during a part of a reply - « J'arrête d'écouter. » is SAID, whole, and the listener
// exits at its end, inside the 5-s cap (round 4: it queued behind the part, the cap won, never said). FAKE_TTS_MS 60: the
// part lasts ~27 s ────────────────────────────────────────────────────────────────────────────────────────────────────────
if (want("bye")) await scenario("bye", async (x) => {
	const BYE = "J'arrête d'écouter."
	x.say("Chef, la recette de la sauce ?")
	await until(() => x.taken().length >= 1, 5000)
	x.reply(LONG)
	await until(() => x.ev("reply-sound").length, 8000)
	await nap(500)
	const t = Date.now()
	x.term()
	await until(() => x.exit(), 8000)
	await until(() => x.ev("stopped").length, 1000)    // a child's `exit` may come before its last stderr line is read
	const ex = x.exit() || {}, playedAfter = lines(x.P.played).filter((p) => p.first >= t).length
	const r = { took: ex.at - t, code: ex.code, bye: x.saidAt(BYE, t), playedAfter, stopped: x.ev("stopped").length }
	// played whole after the SIGTERM: the bye alone (the part was cut, it never ended); exited by its end, not the cap
	claim("stop.bye-heard", r.bye === 1 && r.playedAfter === 1 && r.code === 0 && r.stopped === 1 && r.took < 4500, JSON.stringify(r))
}, { env: { FAKE_TTS_MS: "60" } })

const failed = results.filter((r) => !r.ok).length
console.log(failed ? `${failed} FAILED of ${results.length}` : `all ${results.length} passed`)
process.exit(failed ? 1 : 0)
