#!/usr/bin/env node
/**
 * Claude Toolbox VOICE - the listener: the headset's microphone to an agent's window, its reply to the headset.
 *
 *   node voice/voice.mjs                  listen on VOICE_SOURCE, speak on VOICE_SINK (both NAMED: F3, never the default)
 *   node voice/voice.mjs --input <file>   16 kHz s16le mono read in real time instead of the microphone (a test, a check)
 *   node voice/voice.mjs --input -        the same from stdin, paced by whoever writes it
 *   node voice/voice.mjs --check          the engines, the devices, the registrations: what would run - no sound, no capture
 *
 * Run as its own systemd --user service (voice/voix, F7), never by an agent's Bash. DESIGN-voice.md (its section "Ce que
 * la revue du plan a changé" overrides the rest) and exchange/WIP-voice-soiree.md (tonight's cut) say what and why.
 *
 * THE LOOP. The microphone's PCM goes to voice/stt.py (Silero VAD cuts phrases, faster-whisper writes them); each phrase
 * comes back as text, IN MEMORY, and lib.mjs's `route` decides: a phrase starting with "Chef" (an "euh" before it
 * tolerated) is typed into the chef's window as `[vocal] <rest>` by voice/typist.mjs, with ALL of wake.mjs's rules; a
 * phrase without a name inside the follow-up window goes there too, within its bounds (F2); anything else is dropped at
 * once - never written anywhere (F13). The chef's Stop hook (voice/hooks/event.mjs) drops a file; the ONE Stop answering
 * the phrase typed (F1) is read aloud by Piper, in parts, while the microphone sends zeros (F8).
 *
 * THE SOUNDS (README.md says them to the owner): heard (one high beep) · sent (two rising) · waiting (one low) · failure
 * (two falling, then a sentence) · ok (one short). Every failure is a sound AND a sentence (F3).
 *
 * WHAT IT NEVER DOES (F13): print, log or write a word it heard or a reply it read. stderr carries events, counts and
 * reasons only (journald keeps it on disk). The typed text reaches the typist by stdin, and kitty by `send-text --stdin`.
 */
import { spawn, spawnSync } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, existsSync, watch } from "node:fs"
import { join, dirname } from "node:path"
import { homedir } from "node:os"
import { fileURLToPath } from "node:url"
import { createInterface } from "node:readline"
import { LIMITS as BASE, route, typedText, stopToRead, forTheEar, parts, runtimeDir, playerArgv, captureArgv } from "./lib.mjs"
import { registrations, roster, lookupOf } from "./reg.mjs"
// the typist's own reader of a session's turn (rule 6): `idle`, `ending` (a reply whose Stop hooks still run), `busy`
import { readTurn } from "../bin/wake.mjs"

const HERE = dirname(fileURLToPath(import.meta.url))
const ARGV = process.argv.slice(2)
const opt = (f, d = null) => { const i = ARGV.indexOf(f); return i >= 0 && ARGV[i + 1] !== undefined ? ARGV[i + 1] : d }
const env = process.env
const json = (s, d) => { try { return s ? JSON.parse(s) : d } catch { return d } }
const L = { ...BASE, ...json(env.VOICE_LIMITS, {}) }
const CACHE = env.VOICE_CACHE || join(homedir(), ".cache", "claude-toolbox-voice")
const RT = runtimeDir()
const SOURCE = env.VOICE_SOURCE || "", SINK = env.VOICE_SINK || ""
const INPUT = opt("--input", env.VOICE_INPUT || null)
// the voice names: every agent installed (voice/install.mjs's roster), running or not, and every session registered
const namesNow = (regs) => [...new Set([...Object.keys(roster()), ...regs.map((r) => r.name)])]
const VENV_LIB = (() => { try { return join(CACHE, "venv", "lib", readdirSync(join(CACHE, "venv", "lib")).find((d) => d.startsWith("python"))) } catch { return "" } })()
const STT = json(env.VOICE_STT, [join(CACHE, "venv", "bin", "python"), "-I", join(HERE, "stt.py")])
// Jessica (fr_FR-upmc-medium, speaker 0), rate 0.85 -> --length_scale 1/0.85 (owner, 11-28)
const TTS = json(env.VOICE_TTS, [join(CACHE, "piper-x", "piper", "piper"), "-q", "--model", join(CACHE, "dl", "fr_FR-upmc-medium.onnx"),
	"--speaker", "0", "--length_scale", "1.176", "--output_raw"])
const RATE_OUT = 22050
const PLAYER = json(env.VOICE_PLAYER, playerArgv(SINK, RATE_OUT))
const CAPTURE = json(env.VOICE_CAPTURE, captureArgv(SOURCE))
const PACTL = json(env.VOICE_PACTL, ["pactl"])
const TYPIST = json(env.VOICE_TYPIST, [process.execPath, join(HERE, "typist.mjs")])
const RETRY_MS = 1000
const SPEAK_FOR = new Set(["permission_prompt", "elicitation_dialog", "agent_needs_input", "elicitation_url_dialog", "worker_permission_prompt"])

/** Events, counts and reasons - NEVER a word heard or read (F13). */
const log = (ev, o = {}) => { try { process.stderr.write(JSON.stringify({ t: Date.now(), ev, ...o }) + "\n") } catch {} }

// ── CHECK ────────────────────────────────────────────────────────────────────────────────────────────────────────
if (ARGV.includes("--check")) {
	const ok = (p) => existsSync(p) ? "ok" : "MISSING"
	const devs = devicesNow()
	console.log(JSON.stringify({ cache: CACHE, runtime: RT, stt: [STT[0], ok(STT[0])], model: ok(join(CACHE, "models", "large-v3-turbo", "model.bin")),
		tts: [TTS[0], ok(TTS[0])], voice: ok(join(CACHE, "dl", "fr_FR-upmc-medium.onnx")), source: SOURCE || "UNSET", sink: SINK || "UNSET",
		sourcePresent: devs.source, sinkPresent: devs.sink, roster: Object.keys(roster()), registrations: registrations(RT).map((r) => ({ name: r.name, pid: r.pid, followMs: r.followMs, window: r.kittyWindow })) }, null, 1))
	process.exit(0)
}
if (!INPUT && (!SOURCE || !SINK)) { log("refused", { why: "VOICE_SOURCE and VOICE_SINK must name the headset (voix install writes them)" }); process.exit(2) }

// ── THE RUNTIME DIR ──────────────────────────────────────────────────────────────────────────────────────────────
for (const d of ["reg", "await", "spool"]) mkdirSync(join(RT, d), { recursive: true, mode: 0o700 })
// what a previous run left: its markers would make the hooks drop files for a listener that awaits nothing
for (const d of ["await", "spool"]) for (const f of readdirSync(join(RT, d))) try { unlinkSync(join(RT, d, f)) } catch {}
writeFileSync(join(RT, "listening.json"), JSON.stringify({ pid: process.pid, since: new Date().toISOString() }) + "\n")

function bindingOf(name) {
	const regs = registrations(RT).filter((r) => r.name === name)
	return regs.length === 1 ? { reg: regs[0] } : { why: regs.length ? "two" : "absent" }
}

// ── STATE (lib.mjs's `route` reads it; only this file writes it) ────────────────────────────────────────────────────
const st = { names: [], follow: {}, window: null, run: {}, ref: {}, lone: null, lastReply: null, parts: null }
const pending = new Map()     // agent -> { text, since, phraseEnd, running, waitSaid }   at most ONE phrase waits per agent (F6)
// pid -> { agent, typed, since, sent, regAt, idleSince }: the ONE phrase typed into that session whose Stop is awaited (F1).
// Set before its first key (a Stop that comes at once is not missed), `sent` once the typist proves it. While a sent phrase's
// wait is not ended, the next phrase for that session WAITS (B1): typed at once, it would take the text F1 compares, and the
// first reply would be lost without a word. Every sent phrase's wait ENDS, boundedly (V2-1): see `sweep`.
// A slot NOT sent lives only while its phrase is pending: that phrase's own attempt decides it.
const awaiting = new Map()
let headset = true, stopping = false, sttReady = false

// ── SOUND: one queue, the microphone muted from its first sample to its end + ECHO_MARGIN_MS (F8) ────────────────
let playingNow = false, muteUntil = 0, player = null
const queue = []
const muted = () => playingNow || Date.now() < muteUntil
const tone = (spec) => {
	const pcm = []
	for (const [f, ms] of spec) {
		const n = Math.round(RATE_OUT * ms / 1000), ramp = RATE_OUT * 0.005
		for (let i = 0; i < n; i++) pcm.push(Math.round(0.25 * 32767 * Math.sin(2 * Math.PI * f * i / RATE_OUT) * Math.min(1, i / ramp, (n - i) / ramp)))
		for (let i = 0; i < RATE_OUT * 0.03; i++) pcm.push(0)
	}
	const b = Buffer.alloc(pcm.length * 2)
	pcm.forEach((v, i) => b.writeInt16LE(v, i * 2))
	return b
}
const EARCONS = { heard: tone([[880, 90]]), sent: tone([[660, 70], [990, 100]]), wait: tone([[440, 220]]), fail: tone([[494, 140], [330, 220]]), ok: tone([[660, 60]]) }
const earcon = (kind) => { log("sound", { kind }); play({ pcm: EARCONS[kind], kind }) }
const say = (text, o = {}) => { log("say", { kind: o.kind || "info", chars: text.length }); play({ text, ...o }) }
const fail = (text) => { earcon("fail"); say(text, { kind: "failure" }) }
function play(item) { queue.push(item); pump() }
// THE HEADSET GONE (R3-3, review 3): nothing is typed while nobody can hear its reply (`holdOf`), no reply is "read" into the
// void (`readReply`), and what the owner missed is said when it comes back - the reading cut, each reply not read, and every
// sentence nobody heard (fixed sentences: never a word of his, F13).
// R4-2 (review 4): a record leaves `missed` only once its sentence is HEARD - played whole, the headset there (`tell`). A
// headset that flaps before then (a second loss while the return's sentences are still being said) keeps it for the next
// return; round 4 cleared it at the return, and « Une réponse de Chef n'a pas été lue. » was never said.
const missed = { reading: false, replies: [], says: [] }
// At a loss, every sentence queued or PLAYING is recorded, whatever its kind, but four: a reply's part (« La lecture en
// cours a été coupée. » says it), « Le casque a été coupé… » (every return says it), « Oui ? » (the name's LONE_NAME_MS does
// not wait for the headset: « Ce qui a été dit pendant est perdu. » tells him to say it again), and a sentence of `missed`
// itself (`miss`: its record stays until it is heard). Beeps are not sentences: not recorded (N4, review 4).
const missSay = (it) => {
	if (!it || !it.text || it.miss || it.kind === "headset" || it.kind === "ask") return
	if (it.kind === "reply") { missed.reading = true; return }
	if (missed.says.length < 5) missed.says.push(it.text)
}
// the item playing now: cut by a loss, it is recorded too (R4-2), and never counted heard
let current = null
async function pump() {
	if (playingNow || stopping && !queue.length) return
	const it = queue.shift()
	if (!it) return
	playingNow = true
	current = it
	try { if (headset) { await (it.pcm ? playPcm(it.pcm) : playTts(it)); it.heard = !it.cut } else missSay(it) } catch (e) { log("sound-error", { why: e && e.code || "throw" }) }
	current = null
	const end = Date.now()
	muteUntil = end + L.ECHO_MARGIN_MS
	playingNow = false
	if (it.onEnd) try { it.onEnd(end) } catch {}
	pump()
}
// A sound's player that never exits (a pw-play whose device went, S2) would stall the queue: every sound after it, the
// reading - and every phrase that waits for the reading, whose wait does not count while it reads (V2-2). So each player is
// killed past its sound's length + PLAYER_SLACK_MS, and Piper past TTS_MAX_MS: the queue always moves on (round 3).
const capPlayer = (p, bytes) => setTimeout(() => { log("player-stuck", { bytes }); try { p.kill("SIGKILL") } catch {} }, bytes / (RATE_OUT * 2) * 1000 + L.PLAYER_SLACK_MS)
// cuts the sound playing now, its player and its Piper (N1, review 4: at a stop, « J'arrête d'écouter. » is said NOW - behind
// a part of a reply, the 5-s cap won and it never was)
let stopSound = null
const kill9 = (...ps) => { for (const p of ps) try { p.kill("SIGKILL") } catch {} }
function playPcm(pcm) {
	return new Promise((resolve) => {
		const p = spawn(PLAYER[0], PLAYER.slice(1), { stdio: ["pipe", "ignore", "ignore"] })
		player = p
		stopSound = () => kill9(p)
		const cap = capPlayer(p, pcm.length)
		p.on("error", () => resolve())
		p.on("close", () => { clearTimeout(cap); player = null; stopSound = null; resolve() })
		p.stdin.on("error", () => {})
		p.stdin.end(pcm)
	})
}
function playTts(it) {
	return new Promise((resolve) => {
		const t0 = Date.now()
		const tts = spawn(TTS[0], TTS.slice(1), { stdio: ["pipe", "pipe", "ignore"] })
		const p = spawn(PLAYER[0], PLAYER.slice(1), { stdio: ["pipe", "ignore", "ignore"] })
		player = p
		stopSound = () => kill9(tts, p)
		let bytes = 0, done = 0, ttsCode = null
		const finish = () => { if (++done < 2) return; player = null; stopSound = null
			// F3 (R3-6, review 3): Piper failed, so no sentence can be said: the failure's two beeps, on the HEADSET (the player
			// pinned by name, capped). Never spd-say: it spoke on the default sink - the room - and its spawnSync blocked the listener
			if ((ttsCode !== 0 || !bytes) && !stopping) { log("tts-failed", { code: ttsCode }); earcon("fail") }
			resolve() }
		tts.on("error", () => { ttsCode = -1 })
		tts.stdout.on("data", (d) => {
			if (!bytes && it.onFirst) try { it.onFirst(Date.now() - t0) } catch {}
			bytes += d.length
			if (!p.stdin.destroyed) p.stdin.write(d)
		})
		let pCap = null
		const ttsCap = setTimeout(() => { log("tts-stuck", {}); try { tts.kill("SIGKILL") } catch {} }, L.TTS_MAX_MS)
		tts.on("close", (code) => { clearTimeout(ttsCap); pCap = capPlayer(p, bytes); ttsCode = ttsCode ?? code; try { p.stdin.end() } catch {} finish() })
		p.on("error", () => {})
		p.stdin.on("error", () => {})
		p.on("close", () => { clearTimeout(pCap); finish() })
		tts.stdin.on("error", () => {})
		tts.stdin.end(it.text + "\n")
	})
}

// ── HEARING: stt.py's phrases ────────────────────────────────────────────────────────────────────────────────────
const sttEnv = { ...env, LD_LIBRARY_PATH: [join(VENV_LIB, "site-packages", "nvidia", "cublas", "lib"), join(VENV_LIB, "site-packages", "nvidia", "cudnn", "lib"), env.LD_LIBRARY_PATH].filter(Boolean).join(":") }
const stt = spawn(STT[0], STT.slice(1), { stdio: ["pipe", "pipe", "inherit"], env: sttEnv })
stt.stdin.on("error", () => {})
stt.on("error", (e) => log("stt-error", { why: e.code }))
stt.on("close", (code, sig) => {
	if (stopping) return
	log("stt-died", { code, sig })
	fail("La reconnaissance vocale s'est arrêtée.")
	// out after the sentence, so systemd restarts it (Restart=on-failure) and its ExecStopPost sounds too
	const bye = setInterval(() => { if (!playingNow && !queue.length) { clearInterval(bye); shutdown(1, false) } }, 100)
	setTimeout(() => shutdown(1, false), 15000)
})
// byte offset of the feed -> when it was written: a phrase's end in wall time, for the latency measured
const fed = []
let fedBytes = 0
function feed(chunk) {
	if (stopping || stt.stdin.destroyed) return
	const out = muted() || !headset ? Buffer.alloc(chunk.length) : chunk
	fedBytes += out.length
	fed.push([fedBytes, Date.now()])
	if (fed.length > 4000) fed.splice(0, 1000)
	stt.stdin.write(out)
}
const wallOf = (sec) => { const b = sec * 32000; const e = fed.find(([n]) => n >= b); return e ? e[1] : Date.now() }
createInterface({ input: stt.stdout }).on("line", (line) => {
	let m
	try { m = JSON.parse(line) } catch { return }
	if (m.type === "ready") { sttReady = true; log("ready", { load_ms: m.load_ms }); say("J'écoute.", { kind: "ready" }); return }
	if (m.type === "error") { log("stt-failed", { why: m.why }); fail("Je n'ai pas compris."); return }
	if (m.type === "phrase") onPhrase({ ...m, wallEnd: wallOf(m.end) })
})

function onPhrase(seg) {
	const now = Date.now()
	if (!headset) { log("phrase", { act: "drop", why: "headset lost" }); return }
	const regs = registrations(RT)
	st.names = namesNow(regs)
	st.follow = Object.fromEntries(regs.filter((r) => r.followMs > 0).map((r) => [r.name, r.followMs]))
	const d = route(seg, st, now, L)
	log("phrase", { act: d.act, why: d.why, agent: d.agent, level_db: seg.level_db, nsp: seg.no_speech_prob, lp: seg.avg_logprob, stt_ms: seg.stt_ms, after_end_ms: now - seg.wallEnd })
	if (d.act === "drop") {
		if (d.closes) st.window = null
		// V2-4: asked « Oui ? », the owner is waiting - a phrase the gates drop then is said, never silence
		if (d.unclear) fail("Je n'ai pas compris.")
		return
	}
	if (d.act === "ask") { st.lone = { agent: d.agent, until: now + L.LONE_NAME_MS, level: seg.level_db }; say("Oui ?", { kind: "ask" }); return }
	if (d.act === "more") { st.window = null; st.lone = null; readPart(); return }
	if (d.act === "enough") { st.window = null; st.lone = null; endReading("declined"); earcon("ok"); return }
	// send: a new phrase while « Je continue ? » is OPEN declines the rest of that reading. Before the question - a phrase
	// whose transcription lands just after the Stop (R3-1, review 3) - it ends nothing: it waits behind the reading (`holdOf`)
	st.lone = null; st.window = null
	if (st.parts && st.parts.asking) endReading("a new phrase")
	if (d.named) { st.run[d.agent] = 0; st.ref[d.agent] = seg.level_db } else st.run[d.agent] = (st.run[d.agent] || 0) + 1
	const t = typedText(d.text, L)
	if (!t.ok) { log("refused", { agent: d.agent, why: t.why }); fail(t.why === "too long" ? "Phrase trop longue, elle n'est pas partie." : "Phrase impossible à taper, elle n'est pas partie."); return }
	earcon("heard")
	const prev = pending.get(d.agent)
	if (prev) {
		// F6: at most one phrase waits; the new one takes its place, and that is said
		if (!prev.running) { Object.assign(prev, phraseOf(t, now, seg)); say("Phrase remplacée.", { kind: "replaced" }); return }
		// a third phrase while the typist runs: the second one's place is taken, and that is said too (B2)
		if (prev.next) say("Phrase remplacée.", { kind: "replaced" })
		prev.next = phraseOf(t, now, seg)
		return
	}
	pending.set(d.agent, phraseOf(t, now, seg))
	attempt(d.agent)
}

// a phrase waiting to be typed: `paused` is the time it waited for a READING, which WAIT_MS does not count (V2-2: a long
// reading is not the agent being busy)
const phraseOf = (t, now, seg) => ({ text: t.text, since: now, phraseEnd: seg.wallEnd, paused: 0, heldBy: null, checkedAt: now })

// ── TYPING: one attempt at a time per agent, retried while it may (F6) ────────────────────────────────────────────────
const markerOf = (pid) => join(RT, "await", String(pid))
const clearAwait = (pid) => { awaiting.delete(pid); try { unlinkSync(markerOf(pid)) } catch {} }
function runTypist(order) {
	return new Promise((resolve) => {
		const p = spawn(TYPIST[0], TYPIST.slice(1), { stdio: ["pipe", "pipe", "inherit"] })
		let out = ""
		const kill = setTimeout(() => { try { p.kill("SIGKILL") } catch {} }, 150_000)
		p.stdout.on("data", (d) => { out += d })
		p.on("error", () => {})
		p.on("close", () => { clearTimeout(kill); resolve(json(out.trim().split("\n").pop(), { refused: true, why: "typist" })) })
		p.stdin.on("error", () => {})
		p.stdin.end(JSON.stringify(order))
	})
}
const WHY = {
	busy: (a) => `${a} est occupé, ta phrase n'est pas partie.`,
	keyboard: (a) => `La fenêtre de ${a} était prise, ta phrase n'est pas partie.`,
	draft: (a) => `Il y a du texte dans la fenêtre de ${a}, ta phrase n'est pas partie.`,
	bell: (a) => `La fenêtre de ${a} n'était pas libre, ta phrase n'est pas partie.`,
	box: (a) => `Une question est ouverte dans la fenêtre de ${a}, ta phrase n'est pas partie.`,
	unknown: (a) => `Je ne sais pas si ${a} travaille, ta phrase n'est pas partie.`,
	gone: (a) => `${a} n'est plus là, ta phrase n'est pas partie.`,
	window: (a) => `Je ne trouve pas la fenêtre de ${a}, ta phrase n'est pas partie.`,
	absent: (a) => `${a} n'est pas là, ta phrase n'est pas partie.`,
	two: (a) => `${a} a deux fenêtres ouvertes, ta phrase n'est pas partie.`,
	headset: (a) => `Le casque était coupé, ta phrase pour ${a} n'est pas partie.`,
}
const whyOf = (agent, why) => (WHY[why] || ((a) => `${a} n'a pas pris ta phrase.`))(agent)
/** What a phrase for this session waits for, or null - its two holds, each ENDING boundedly (V2-1, V2-2). */
function holdOf(pid) {
	// R3-3: nobody can hear its reply - held (WAIT_MS counts: past it, its failure is said when the headset comes back)
	if (!headset) return "the headset"
	const prior = awaiting.get(pid)
	// B1: the phrase typed before this one: its wait not ended (its reply read, or a failure said - `sweep`)
	if (prior && prior.sent) return "a reply awaited"
	// V2-2: a reading not ended - all its parts, « non », or « Je continue ? » unanswered for PARTS_ASK_MS
	if (reading()) return "a reading"
	return null
}
async function attempt(agent) {
	const p = pending.get(agent)
	if (!p || p.running || stopping) return
	const b = bindingOf(agent)
	if (!b.reg) { pending.delete(agent); log("refused", { agent, why: b.why }); fail(whyOf(agent, b.why)); return }
	const pid = b.reg.pid
	const now = Date.now()
	if (p.heldBy === "a reading") p.paused += now - p.checkedAt
	const hold = holdOf(pid)
	Object.assign(p, { heldBy: hold, checkedAt: now })
	if (hold) {
		if (now - p.since - p.paused < L.WAIT_MS && !stopping) {
			log("waiting", { agent, why: hold })
			if (!p.waitSaid) { p.waitSaid = true; earcon("wait") }
			setTimeout(() => attempt(agent), RETRY_MS)
			return
		}
		pending.delete(agent)
		const why = hold === "the headset" ? "headset" : "busy"
		log("refused", { agent, why, waited_ms: now - p.since })
		fail(whyOf(agent, why))
		return
	}
	p.running = true
	// the marker BEFORE the first key: a Stop that comes at once is not missed (F11: it is the hook's one stat)
	try { writeFileSync(markerOf(pid), "") } catch {}
	const text = p.text
	const slot = { agent, typed: text, since: Date.now(), sent: false, regAt: b.reg.at, idleSince: 0 }
	awaiting.set(pid, slot)
	const res = await runTypist({ pid, start: b.reg.start, text })
	p.running = false
	// B2: a phrase heard while the typist ran (`p.next`) ends like every phrase that got the "heard" beep - typed, or a
	// failure said - whatever this attempt's end
	const carry = () => { const n = p.next; p.next = null; if (n) { pending.set(agent, { ...n }); setTimeout(() => attempt(agent), RETRY_MS) } }
	if (res.taken && res.proved) {
		log("typed", { agent, latency_ms: Date.now() - p.phraseEnd, proved: res.proved, shown_ms: res.shownMs, again: res.again })
		earcon("sent")
		if (awaiting.get(pid) === slot) Object.assign(slot, { sent: true, since: Date.now() })
		pending.delete(agent)
		carry()
		return
	}
	if (res.taken) {
		// S5: the box let the text go, but no user row carries it - the shape of text absorbed into a turn that began between
		// the idle read and the Enter (FINDINGS.md#wake-mid-turn). F1 can never match it: said now, not in AWAIT_MS
		if (awaiting.get(pid) === slot) clearAwait(pid)
		pending.delete(agent)
		log("refused", { agent, why: "unproved" })
		fail(`Je ne vois pas ta phrase chez ${agent}, sa réponse ne sera pas lue.`)
		carry()
		return
	}
	if (res.retry && Date.now() - p.since - p.paused < L.WAIT_MS && !stopping) {
		log("waiting", { agent, why: res.why })
		if (!p.waitSaid) { p.waitSaid = true; earcon("wait") }
		// the phrase heard meanwhile takes this one's place, and that is said (F6), as when no attempt runs
		if (p.next) { Object.assign(p, p.next, { next: null }); say("Phrase remplacée.", { kind: "replaced" }) }
		setTimeout(() => attempt(agent), RETRY_MS)
		return
	}
	clearAwait(pid)
	pending.delete(agent)
	log("refused", { agent, why: res.why, waited_ms: Date.now() - p.since })
	fail(whyOf(agent, res.why))
	carry()
}

// ── THE REPLY: the chef's hooks drop files; the ONE Stop answering the phrase is read (F1) ──────────────────────
// READINGS ARE STRICTLY ORDERED, AND EACH IS WHOLE before the next thing happens (V2-2, review 2): a reading runs from its
// first part queued until all its parts are read, or « non », or a new phrase, or its « Je continue ? » unanswered for
// PARTS_ASK_MS. A reply that comes meanwhile waits behind it (`replies`); a phrase to type waits for it (`holdOf`).
const replies = []
let askTimer = null
const reading = () => !!st.parts
function readReply(agent, text, t0) {
	if (!headset) { missed.replies.push(agent); log("reply-missed", { agent }); return }
	if (st.parts) { replies.push({ agent, text, t0 }); log("reply-queued", { agent, behind: st.parts.agent }); return }
	const clean = forTheEar(text), ps = parts(clean)
	if (ps.length) st.lastReply = { agent, text: clean, endedAt: Infinity }
	st.parts = { agent, all: ps.length ? ps : [`${agent} a fini sans rien dire.`], i: 0, left: ps.length || 1, t0, empty: !ps.length }
	readPart()
}
function endReading(why) {
	const P = st.parts
	st.parts = null
	clearTimeout(askTimer); askTimer = null
	if (P) log("reading-end", { agent: P.agent, why, left: P.left })
	const n = replies.shift()
	if (n) readReply(n.agent, n.text, n.t0)
}
function readPart() {
	const P = st.parts
	if (!P || P.i >= P.all.length) return
	clearTimeout(askTimer); askTimer = null
	P.asking = false
	const i = P.i++
	P.left = P.all.length - P.i
	const more = P.left > 0
	say(P.all[i] + (more ? " Je continue ?" : ""), {
		kind: P.empty ? "empty" : "reply",
		onFirst: i === 0 ? (ms) => log("reply-sound", { agent: P.agent, from_hook_ms: Date.now() - P.t0, tts_first_ms: ms }) : null,
		onEnd: (end) => {
			log("read-end", { agent: P.agent, part: i, more })
			if (st.lastReply && st.lastReply.agent === P.agent) st.lastReply.endedAt = end
			// the follow-up window opens when the reading ENDS, after the echo margin: never during it, nor just after (F2, F8)
			const followMs = st.follow[P.agent] || 0
			st.window = followMs ? { agent: P.agent, from: end + L.ECHO_MARGIN_MS, until: end + followMs } : null
			if (st.parts !== P) return
			if (!more) { endReading("read"); return }
			// « Je continue ? » is open (no next part queued meanwhile): a new phrase may decline it now (R3-1), and unanswered,
			// the reading ends (and what waits for it goes on)
			if (P.i === i + 1) P.asking = true
			askTimer = setTimeout(() => { if (st.parts === P && P.i === i + 1) endReading("unanswered") }, L.PARTS_ASK_MS)
		},
	})
}
function onHook(ev) {
	const a = awaiting.get(ev.pid)
	if (!a) { log("hook", { event: ev.hook_event_name, why: "not awaited" }); return }
	if (ev.hook_event_name === "Stop") {
		let lines = []
		try { lines = readFileSync(ev.transcript_path, "utf8").split("\n") } catch {}
		const s = stopToRead(ev, a.typed, lines)
		log("stop", { agent: a.agent, read: s.read, why: s.why || null })
		if (!s.read) return
		clearAwait(ev.pid)
		readReply(a.agent, s.text, ev.seenAt)
		return
	}
	if (ev.hook_event_name === "StopFailure") {
		clearAwait(ev.pid)
		log("stop-failure", { agent: a.agent, error: ev.error })
		fail(`${a.agent} : ${ev.error === "rate_limit" ? "limite d'usage atteinte" : ev.error === "overloaded" ? "le service est surchargé" : ev.error === "max_output_tokens" ? "sa réponse a été coupée" : "erreur de l'API"}.`)
		return
	}
	if (ev.hook_event_name === "Notification") {
		log("notification", { agent: a.agent, type: ev.notification_type })
		if (SPEAK_FOR.has(ev.notification_type)) fail(`${a.agent} attend une réponse à l'écran.`)
	}
}
function drainSpool() {
	let names = []
	try { names = readdirSync(join(RT, "spool")).filter((f) => f.endsWith(".json")).sort() } catch { return }
	for (const f of names) {
		const p = join(RT, "spool", f)
		let ev = null
		try { ev = JSON.parse(readFileSync(p, "utf8")) } catch {}
		try { unlinkSync(p) } catch {}
		if (ev) try { onHook({ ...ev, seenAt: Date.now() }) } catch (e) { log("hook-error", { why: e && e.name }) }
	}
}
try { watch(join(RT, "spool"), () => drainSpool()) } catch {}
const spoolTimer = setInterval(drainSpool, 500)
// ── EVERY TYPED PHRASE'S WAIT ENDS, boundedly, in its reply read or a failure SAID (V2-1, V2-3, V2-10; review 2) ──────
// Its Stop read, a StopFailure, S5's unproved: decided where they happen. The rest here, every second, AFTER the spool is
// drained (a Stop already dropped is decided first; `idle` is written after the Stop hooks have run, so nothing races):
//   - its registration gone (the session ended, or its pid is another process now) - said;
//   - the session began another conversation (its SessionStart, source clear or resume) - said;
//   - the session seen IDLE (wake.readTurn; `ending` is not idle) for IDLE_GRACE_MS: its turn ended without a Stop for the
//     phrase (Esc, a permission refused, another prompt taken into it) - said;
//   - AWAIT_MS, the last resort - said.
// A slot not sent whose phrase is no longer pending is a leftover: dropped (its phrase's end was said by its attempt).
const lookup = lookupOf(RT)
const ended = (agent) => `${agent} a fini sans répondre à ta phrase.`
function endWait(pid, a, why, sentence) { clearAwait(pid); log("wait-ended", { agent: a.agent, why }); fail(sentence) }
function sweep() {
	if (stopping) return
	drainSpool()
	const regs = registrations(RT), now = Date.now()
	for (const [pid, a] of [...awaiting]) {
		if (awaiting.get(pid) !== a) continue
		if (!a.sent) { if (!pending.get(a.agent)) { clearAwait(pid); log("wait-ended", { agent: a.agent, why: "a leftover slot" }) } continue }
		const reg = regs.find((r) => r.pid === pid)
		if (!reg) { endWait(pid, a, "registration gone", `${a.agent} n'est plus là, sa réponse ne sera pas lue.`); continue }
		if (reg.at !== a.regAt && (reg.source === "clear" || reg.source === "resume")) { endWait(pid, a, `a new conversation (${reg.source})`, ended(a.agent)); continue }
		if (readTurn(pid, lookup).state === "idle") {
			if (!a.idleSince) a.idleSince = now
			if (now - a.idleSince >= L.IDLE_GRACE_MS) { endWait(pid, a, "idle without its Stop", ended(a.agent)); continue }
		} else a.idleSince = 0
		if (Date.now() - a.since > L.AWAIT_MS) { clearAwait(pid); log("no-reply", { agent: a.agent }); fail(`${a.agent} n'a pas répondu.`) }
	}
}
const awaitTimer = setInterval(sweep, 1000)

// ── THE MICROPHONE, or what stands in for it ──────────────────────────────────────────────────────────────────────
// `lastPcmAt`: the last REAL PCM - never reset by a capture's start (R3-4, review 3: a pw-record that EXITS at once, restarted
// every second, then never looked silent); reset when the listener starts and when the headset comes back
let capture = null, captureTimer = null, lastPcmAt = Date.now(), captureAt = 0, micSilentSaid = false, restartTimer = null
function startCapture() {
	if (INPUT || stopping || capture || !headset) return
	const c = spawn(CAPTURE[0], CAPTURE.slice(1), { stdio: ["ignore", "pipe", "ignore"] })
	capture = c
	captureAt = Date.now()
	c.stdout.on("data", (d) => { lastPcmAt = Date.now(); if (micSilentSaid) { micSilentSaid = false; log("mic", { back: true }) } feed(d) })
	c.on("error", () => {})
	c.on("close", (code) => { if (capture !== c) return; capture = null; if (!stopping && headset) { log("capture-ended", { code }); restartCapture(1000) } })
}
// ONE CAPTURE RESTART PENDING AT A TIME (R4-3, review 4): a capture that exits, and the watchdog, both start the next one
// through this one timer, and neither schedules while it is pending. Round 4 let each watchdog start add one more
// self-renewing 1-s chain: a pw-record that exits at once was restarted ever faster (808 starts in 60 s, rising to ~20/s)
function restartCapture(ms) {
	if (restartTimer) return
	restartTimer = setTimeout(() => { restartTimer = null; startCapture() }, ms)
}
// THE MIC'S WATCHDOG (V2-6, R3-4): the capture should run (the headset here) and no real PCM came for MIC_SILENT_MS - a
// pw-record that hangs, or exits again and again. Said ONCE per silence; the capture replaced until PCM comes back, each new
// one given MIC_SILENT_MS of its own to connect before it is replaced in turn - through `restartCapture`: while a restart is
// pending (a capture that exited), the watchdog starts nothing (R4-3).
const micTimer = setInterval(() => {
	if (INPUT || stopping || !headset) return
	const now = Date.now()
	if (now - lastPcmAt < L.MIC_SILENT_MS) return
	if (!micSilentSaid) { micSilentSaid = true; log("mic-silent", { ms: now - lastPcmAt }); fail("Le micro ne répond plus.") }
	if (capture && now - captureAt < L.MIC_SILENT_MS) return
	const c = capture
	capture = null
	if (c) try { c.kill("SIGKILL") } catch {}
	restartCapture(0)
}, 500)
function stopCapture() { clearTimeout(restartTimer); restartTimer = null; if (capture) try { capture.kill() } catch {} capture = null }
if (INPUT === "-") process.stdin.on("data", feed)
else if (INPUT) {
	let pcm = Buffer.alloc(0)
	try { pcm = readFileSync(INPUT) } catch { log("refused", { why: "input unreadable" }); process.exit(2) }
	let at = 0
	const t0 = Date.now()
	captureTimer = setInterval(() => {
		const due = Math.floor((Date.now() - t0) * 32) & ~1
		if (due <= at) return
		const end = due
		const chunk = Buffer.alloc(end - at)
		if (at < pcm.length) pcm.copy(chunk, 0, at, Math.min(end, pcm.length))
		at = end
		feed(chunk)
	}, 20)
}

// ── THE HEADSET (F3): pinned by name; gone, nothing is captured and nothing is said to the room ────────────────────
function devicesNow() {
	const list = (what) => { const r = spawnSync(PACTL[0], [...PACTL.slice(1), "list", "short", what], { encoding: "utf8", timeout: 5000 }); return r.status === 0 ? r.stdout : null }
	const src = list("sources"), snk = list("sinks")
	const has = (out, name) => out !== null && !!name && out.split("\n").some((l) => l.split("\t")[1] === name)
	return { source: has(src, SOURCE), sink: has(snk, SINK), read: src !== null && snk !== null }
}
// a file or stdin fed by hand with no device named: nothing to pin, nothing to watch
const WATCH = !(INPUT && !SOURCE && !SINK)
function checkDevices() {
	if (stopping || !WATCH) return
	const d = devicesNow()
	if (!d.read) return
	const here = d.source && d.sink
	if (!here && headset) {
		headset = false
		log("headset", { present: false, source: d.source, sink: d.sink, cut: current ? current.kind || "sound" : null })
		stopCapture()
		// what was playing first, then what waited: each sentence the owner did not hear is said on the return (R4-2)
		if (current) { current.cut = true; missSay(current) }
		for (const it of queue) missSay(it)
		queue.length = 0
		for (const r of replies) missed.replies.push(r.agent)
		replies.length = 0
		if (st.parts) { if (!st.parts.empty) missed.reading = true; endReading("headset lost") }
		if (player) try { player.kill() } catch {}
	} else if (here && !headset) {
		headset = true
		log("headset", { present: true, missed: { reading: missed.reading, replies: missed.replies.length, says: missed.says.length } })
		lastPcmAt = Date.now(); micSilentSaid = false
		startCapture()
		say("Le casque a été coupé. Ce qui a été dit pendant est perdu.", { kind: "headset" })
		// `missed` is NOT cleared here: each record leaves it once its sentence is heard (R4-2)
		if (missed.reading) tell("La lecture en cours a été coupée.", () => { missed.reading = false })
		for (const a of [...new Set(missed.replies)]) {
			const n = missed.replies.filter((x) => x === a).length
			tell(n === 1 ? `Une réponse de ${a} n'a pas été lue.` : `${n} réponses de ${a} n'ont pas été lues.`, () => {
				for (let k = 0; k < n; k++) { const i = missed.replies.indexOf(a); if (i >= 0) missed.replies.splice(i, 1) }
			})
		}
		for (const t of [...missed.says]) tell(t, () => { const i = missed.says.indexOf(t); if (i >= 0) missed.says.splice(i, 1) })
	}
}
// a sentence of what the owner missed: `heard` takes its record out of `missed` - only once the sentence was played whole
// with the headset there (pump's `it.heard`); dropped from the queue or cut by a loss, its record stays (R4-2)
function tell(text, heard) {
	const it = { text, kind: "missed", miss: true, onEnd: () => { if (it.heard) heard() } }
	log("say", { kind: "missed", chars: text.length })
	play(it)
}
const first = WATCH ? devicesNow() : { read: false }
if (first.read && !(first.source && first.sink)) { headset = false; log("headset", { present: false, source: first.source, sink: first.sink, at: "start" }) }
else startCapture()
const devTimer = setInterval(checkDevices, Number(env.VOICE_DEVICE_MS) || 2000)

// ── STOP ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function shutdown(code, sayBye) {
	if (stopping) return
	stopping = true
	clearInterval(devTimer); clearInterval(spoolTimer); clearInterval(awaitTimer); clearInterval(micTimer); clearTimeout(askTimer); if (captureTimer) clearInterval(captureTimer)
	stopCapture()
	for (const pid of [...awaiting.keys()]) clearAwait(pid)
	try { unlinkSync(join(RT, "listening.json")) } catch {}
	try { stt.stdin.end() } catch {}
	try { stt.kill() } catch {}
	const out = () => { log("stopped", { code }); process.exit(code) }
	if (!sayBye || !headset) return out()
	queue.length = 0
	// the sound playing is cut first (its close comes later, so the sentence waits for it, not for its end): said now, inside
	// the cap - queued behind a part of a reply, it never was (N1, review 4)
	if (stopSound) stopSound()
	play({ text: "J'arrête d'écouter.", onEnd: out })
	setTimeout(out, 5000)
}
process.on("SIGTERM", () => shutdown(0, true))
process.on("SIGINT", () => shutdown(0, true))
log("started", { input: INPUT ? (INPUT === "-" ? "stdin" : "file") : "microphone", names: namesNow(registrations(RT)).length })
