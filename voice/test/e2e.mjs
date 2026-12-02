#!/usr/bin/env node
/**
 * The voice tool with its REAL engines and no microphone, no window, no sound: Piper synthesizes the owner's test
 * sentences (Pierre's voice), the real listener hears them through its real STT (Silero VAD + Whisper large-v3-turbo on the
 * GPU), routes them, and reads the chef's reply with the real Piper - into a fake player, never the headset. The typing is
 * a stand-in that writes the order down (the bench, bench.test.mjs, arms the real typist in a real kitty window). The chef
 * is a fake Claude Code with no window, whose Stop hook is the real one.
 *
 * What it measures: the phrase's end -> the typist given it (VAD's end of phrase + Whisper + routing); the hook's file ->
 * the reply's first sound (Piper's first audio); the RSS of the service's whole tree, sampled; Whisper per phrase.
 *
 * 🔴 It loads Whisper (~1.7 GiB): through borne, WINDOWLESS -
 *   env -u KITTY_LISTEN_ON BORNE_MO=5000 BORNE_MAX=2500M BORNE_TACHES=2000 borne node voice/test/e2e.mjs
 */
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, symlinkSync, rmSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir, homedir } from "node:os"
import { fileURLToPath } from "node:url"
import { createInterface } from "node:readline"

const HERE = dirname(fileURLToPath(import.meta.url))
const DIR = process.env.VOICE_DIR || join(HERE, "..")
const FAKES = join(DIR, "test", "fakes.mjs")
const CACHE = process.env.VOICE_CACHE || join(homedir(), ".cache", "claude-toolbox-voice")
const PIPER = join(CACHE, "piper-x", "piper", "piper"), MODEL = join(CACHE, "dl", "fr_FR-upmc-medium.onnx")
const nap = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms, step = 50) => { for (const t = Date.now(); Date.now() - t < ms; await nap(step)) { const v = fn(); if (v) return v } return fn() }
const lines = (p) => { try { return readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) } catch { return [] } }
const ROOT = mkdtempSync(join(tmpdir(), "voice-e2e-"))
process.on("exit", () => { try { rmSync(ROOT, { recursive: true, force: true }) } catch {} })
const results = []
const claim = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` · ${detail}` : ""}`) }

// ── THE OWNER'S SENTENCES, synthesized (Pierre, speaker 1, rate 1.0), 22 050 Hz -> 16 000 Hz ─────────────────────────
function speech(text) {
	const r = spawnSync(PIPER, ["-q", "--model", MODEL, "--speaker", "1", "--length_scale", "1.0", "--output_raw"], { input: text, maxBuffer: 64 << 20 })
	if (r.status !== 0) throw new Error(`piper exit ${r.status}`)
	const src = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 1)
	const n = Math.floor(src.length * 16000 / 22050), out = Buffer.alloc(n * 2)
	for (let i = 0; i < n; i++) {
		const x = i * 22050 / 16000, k = Math.floor(x), f = x - k
		out.writeInt16LE(Math.round(src[k] * (1 - f) + (src[Math.min(k + 1, src.length - 1)] || 0) * f), i * 2)
	}
	return out
}
const S = {
	chef: speech("Chef, combien de temps pour cuire les pâtes ?"),
	work: speech("Work, où en es-tu ?"),
	room: speech("Tu peux me passer le sel ?"),
	follow: speech("Et pour le riz ?"),
}

// ── THE FAKE CHEF, no window: the real hooks, run as its children ───────────────────────────────────────────────────
const vrt = join(ROOT, "vrt"), ccrt = join(ROOT, "ccrt"), keys = join(ROOT, "keys"), tx = join(ROOT, "tx.jsonl")
const P = { said: join(ROOT, "said.jsonl"), played: join(ROOT, "played.jsonl"), typed: join(ROOT, "typed.jsonl"), dev: join(ROOT, "devices.json") }
writeFileSync(P.dev, JSON.stringify({ sources: ["fake-headset-mic"], sinks: ["fake-headset"] }))
let boot = ""
try { boot = readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim() } catch {}
const fake = join(ROOT, "claude")
symlinkSync(process.execPath, fake)
const REPLY1 = "Pour les pâtes : dix minutes dans l'eau bouillante salée. Goûte-les avant de les égoutter."
const REPLY2 = "Pour le riz : douze minutes à feu doux, à couvert."
const rosterFile = join(ROOT, "roster.json")
writeFileSync(rosterFile, JSON.stringify({ Chef: { folder: join(ROOT, "agent"), followMs: 20000 } }))
writeFileSync(join(ROOT, "chef.json"), JSON.stringify({ keys, tx, boot, lifeMs: 600000,
	hookStart: [process.execPath, join(DIR, "hooks", "session-start.mjs"), "--name", "Chef", "--follow-ms", "20000"],
	hookEvent: [process.execPath, join(DIR, "hooks", "event.mjs")], env: { VOICE_RUNTIME: vrt, CLAUDE_COMM_RUNTIME: ccrt },
	script: [{ match: "combien de temps", reply: REPLY1, busyMs: 500 }, { match: "riz", reply: REPLY2, busyMs: 500 }] }))
const chef = spawn(fake, [join(DIR, "test", "fake-chef.cjs"), join(ROOT, "chef.json")], { stdio: ["pipe", "ignore", "inherit"] })
await until(() => { try { return readdirSync(join(vrt, "reg")).some((f) => f.endsWith(".json")) } catch { return false } }, 10000)

// ── THE LISTENER, its real engines ─────────────────────────────────────────────────────────────────────────────────
const env = { ...process.env, VOICE_RUNTIME: vrt, CLAUDE_COMM_RUNTIME: ccrt, VOICE_ROSTER: rosterFile, VOICE_SOURCE: "fake-headset-mic", VOICE_SINK: "fake-headset",
	VOICE_TTS: JSON.stringify([process.execPath, FAKES, "tee-tts", P.said, PIPER, "-q", "--model", MODEL, "--speaker", "0", "--length_scale", "1.176", "--output_raw"]),
	VOICE_PLAYER: JSON.stringify([process.execPath, FAKES, "player", P.played]), VOICE_PACTL: JSON.stringify([process.execPath, FAKES, "pactl", P.dev]),
	VOICE_TYPIST: JSON.stringify([process.execPath, FAKES, "typist", P.typed]) }
const t0 = Date.now()
const L = spawn(process.execPath, [join(DIR, "voice.mjs"), "--input", "-"], { env, stdio: ["pipe", "ignore", "pipe"] })
const events = []
createInterface({ input: L.stderr }).on("line", (l) => { try { events.push(JSON.parse(l)) } catch { process.stderr.write(`listener: ${l}\n`) } })
let code = null
L.on("exit", (c) => { code = c })
L.stdin.on("error", () => {})
const ev = (e, pred = () => true) => events.filter((x) => x.ev === e && pred(x))

// the microphone: real time, 20 ms at a time; queued speech, else silence. When each piece's last sample went: `ends`
const queue = [], ends = []
let written = 0
const feeder = setInterval(() => {
	const due = Math.floor((Date.now() - t0) * 32) & ~1
	while (written < due && code === null) {
		let n = Math.min(due - written, 640), chunk
		if (queue.length) {
			const q = queue[0]
			chunk = q.pcm.subarray(q.at, q.at + n)
			q.at += chunk.length
			if (q.at >= q.pcm.length) { queue.shift(); ends.push({ name: q.name, at: Date.now() }) }
		} else chunk = Buffer.alloc(n)
		written += chunk.length
		L.stdin.write(chunk)
	}
}, 20)
const speak = async (name) => { queue.push({ name, pcm: S[name], at: 0 }); await until(() => ends.some((e) => e.name === name), 20000); return ends.find((e) => e.name === name).at }

// RSS of the service's whole tree, sampled: the listener, the STT, the typist, Piper, the player
const kids = (pid) => { let out = []; try { for (const t of readdirSync(`/proc/${pid}/task`)) out.push(...readFileSync(`/proc/${pid}/task/${t}/children`, "utf8").split(" ").filter(Boolean).map(Number)) } catch {} return out }
const kb = (pid, k) => { try { return Number((readFileSync(`/proc/${pid}/status`, "utf8").match(new RegExp(`^${k}:\\s+(\\d+)`, "m")) || [])[1] || 0) } catch { return 0 } }
let peakTree = 0, peakStt = 0
const sampler = setInterval(() => {
	const all = [], walk = (p) => { all.push(p); for (const k of kids(p)) walk(k) }
	if (L.pid) walk(L.pid)
	peakTree = Math.max(peakTree, all.reduce((s, p) => s + kb(p, "VmRSS"), 0))
	for (const p of all) peakStt = Math.max(peakStt, kb(p, "VmHWM") > 1e6 ? kb(p, "VmHWM") : 0)
}, 200)

try {
	await until(() => ev("ready").length, 120000)
	const load = ev("ready")[0]
	claim("stt.ready", !!load, load ? `Whisper loaded in ${load.load_ms} ms, ready ${Date.now() - t0} ms after start` : "never ready")
	await until(() => lines(P.played).length >= 1, 20000)
	await nap(1500)
	// the drop, with the real ear: another agent's name, and the room
	await speak("work"); await nap(1600)
	await speak("room"); await nap(2500)
	const drops = ev("phrase").map((x) => x.why)
	claim("drop.real", !lines(P.typed).length && drops.includes("another agent's name") && drops.includes("not addressed"), JSON.stringify(drops))
	// routing by name: phrase end -> the typist given `[vocal] …`
	const e1 = await speak("chef")
	await until(() => lines(P.typed).length >= 1, 20000)
	const ty1 = lines(P.typed)[0]
	claim("typed.real", !!ty1 && /^\[vocal\] combien de temps pour cuire les p[âa]tes ?\??$/i.test(ty1.text.replace(/\s+\?/, " ?")), ty1 ? `${JSON.stringify(ty1.text)} · ${ty1.at - e1} ms after the phrase's last sample` : "nothing typed")
	if (ty1) chef.stdin.write(ty1.text + "\r")
	await until(() => ev("read-end").length >= 1, 30000)
	const rs = ev("reply-sound")[0]
	claim("reply.read", lines(P.said).some((x) => /dix minutes/.test(x.text)), rs ? `hook file -> first sound ${rs.from_hook_ms} ms (Piper's first audio ${rs.tts_first_ms} ms)` : "no reply sound")
	// inside the follow-up window, no name
	await nap(1500)
	const e2 = await speak("follow")
	await until(() => lines(P.typed).length >= 2, 20000)
	const ty2 = lines(P.typed)[1]
	claim("follow.real", !!ty2 && /riz/.test(ty2.text), ty2 ? `${JSON.stringify(ty2.text)} · ${ty2.at - e2} ms` : "nothing typed")
	if (ty2) chef.stdin.write(ty2.text + "\r")
	await until(() => ev("read-end").length >= 2, 30000)
	const per = ev("phrase").map((x) => ({ act: x.act, why: x.why, stt_ms: x.stt_ms, level_db: x.level_db, nsp: x.nsp, lp: x.lp }))
	console.log(`MEASURE phrases (Whisper ms per phrase, level, confidence): ${JSON.stringify(per)}`)
	console.log(`MEASURE reply sounds: ${JSON.stringify(ev("reply-sound"))}`)
} finally {
	clearInterval(feeder)
	L.kill("SIGTERM")
	await until(() => code !== null, 8000)
	clearInterval(sampler)
	try { chef.kill() } catch {}
}
let cg = ""
try { const rel = readFileSync("/proc/self/cgroup", "utf8").trim().split("::").pop(); cg = readFileSync(`/sys/fs/cgroup${rel}/memory.peak`, "utf8").trim() } catch {}
console.log(`MEASURE RSS: service tree peak ${Math.round(peakTree / 1024)} MiB (sampled every 200 ms), STT process VmHWM ${Math.round(peakStt / 1024)} MiB; this borne scope's memory.peak ${cg ? Math.round(Number(cg) / 1048576) + " MiB" : "unread"}`)
console.log(`listener exit ${code}`)
const failed = results.filter((r) => !r.ok).length
console.log(failed ? `${failed} FAILED of ${results.length}` : `all ${results.length} passed`)
process.exit(failed ? 1 : 0)
