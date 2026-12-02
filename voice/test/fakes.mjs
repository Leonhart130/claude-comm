#!/usr/bin/env node
// The bench's stand-ins for the engines and the devices, one file, the role in argv[2]. None of them is used by the tool
// itself: voice.mjs takes each through its own seam (VOICE_STT, VOICE_TTS, VOICE_PLAYER, VOICE_PACTL).
//   stt <ctl.jsonl> <pcm.jsonl>   reads PCM on stdin and writes down, per chunk, whether it was all zeros (the mute, F8);
//                                 emits each line the test appends to ctl.jsonl ({type: phrase|error|die})
//   tts <said.jsonl>              writes down the text it is asked to say, answers ~FAKE_TTS_MS ms of PCM per character
//   player <played.jsonl>         reads PCM to its end, takes as long as it would to play it, writes down when
//   pactl <devices.json>          `pactl list short sources|sinks` from a file the test rewrites
import { appendFileSync, readFileSync, existsSync, statSync, openSync, readSync, closeSync } from "node:fs"

const [role, a, b] = process.argv.slice(2)
const now = () => Date.now()

if (role === "stt") {
	let bytes = 0, lastZero = null
	process.stdin.on("data", (d) => {
		bytes += d.length
		let zero = true
		for (let i = 0; i < d.length; i++) if (d[i] !== 0) { zero = false; break }
		appendFileSync(b, JSON.stringify({ at: now(), n: d.length, zero }) + "\n")
		lastZero = zero
	})
	process.stdin.on("end", () => { process.stdout.write(JSON.stringify({ type: "eof" }) + "\n"); process.exit(0) })
	process.stdout.write(JSON.stringify({ type: "ready", load_ms: 1 }) + "\n")
	let off = 0
	setInterval(() => {
		if (!existsSync(a)) return
		const size = statSync(a).size
		if (size <= off) return
		const fd = openSync(a, "r"), buf = Buffer.alloc(size - off)
		readSync(fd, buf, 0, buf.length, off); closeSync(fd)
		const text = buf.toString("utf8"), cut = text.lastIndexOf("\n")
		if (cut < 0) return
		off += Buffer.byteLength(text.slice(0, cut + 1))
		for (const l of text.slice(0, cut + 1).split("\n").filter(Boolean)) {
			const m = JSON.parse(l)
			if (m.type === "die") process.exit(3)
			const end = bytes / 32000
			process.stdout.write(JSON.stringify(m.type === "phrase" ? { level_db: -20, no_speech_prob: 0.05, avg_logprob: -0.3, stt_ms: 5, start: Math.max(0, end - 2), end, ...m } : m) + "\n")
		}
	}, 30)
} else if (role === "tts") {
	let text = ""
	process.stdin.on("data", (d) => { text += d })
	process.stdin.on("end", () => {
		appendFileSync(a, JSON.stringify({ at: now(), text: text.trim() }) + "\n")
		// FAKE_TTS_FAIL: Piper broken - no sound, a failing exit (round 4, R3-6)
		if (process.env.FAKE_TTS_FAIL) process.exit(1)
		const ms = Math.max(150, text.length * Number(process.env.FAKE_TTS_MS || 4))
		const pcm = Buffer.alloc(Math.round(22050 * ms / 1000) * 2, 1)
		process.stdout.write(pcm, () => process.exit(0))
	})
} else if (role === "tee-tts") {
	// the REAL engine, the text it is given written down first (e2e.mjs): `tee-tts <said.jsonl> <engine argv...>`
	const { spawn } = await import("node:child_process")
	const argv = process.argv.slice(4)
	let text = ""
	process.stdin.on("data", (d) => { text += d })
	process.stdin.on("end", () => {
		appendFileSync(a, JSON.stringify({ at: now(), text: text.trim() }) + "\n")
		const p = spawn(argv[0], argv.slice(1), { stdio: ["pipe", "inherit", "ignore"] })
		p.on("close", (code) => process.exit(code ?? 1))
		p.stdin.end(text)
	})
} else if (role === "typist") {
	// e2e.mjs's typist: no window - it writes the order down and says it was taken (the bench arms the real one)
	let s = ""
	process.stdin.on("data", (d) => { s += d })
	process.stdin.on("end", () => {
		const o = JSON.parse(s)
		appendFileSync(a, JSON.stringify({ at: now(), pid: o.pid, text: o.text }) + "\n")
		process.stdout.write(JSON.stringify({ taken: true, proved: true, shownMs: 0 }) + "\n")
	})
} else if (role === "scripted-typist") {
	// listener.test.mjs's typist: `scripted-typist <calls.jsonl> <answer.json>` - answers what answer.json holds WHEN THE CALL
	// STARTS ({answer, delay}), after `delay` ms; writes down each call's start and end (review 1's drive.mjs pattern)
	let s = ""
	process.stdin.on("data", (d) => { s += d })
	process.stdin.on("end", () => {
		const o = JSON.parse(s)
		let plan = { answer: { taken: true, proved: true, shownMs: 0 }, delay: 0 }
		try { plan = { ...plan, ...JSON.parse(readFileSync(b, "utf8")) } } catch {}
		appendFileSync(a, JSON.stringify({ at: now(), phase: "start", text: o.text }) + "\n")
		setTimeout(() => {
			// taken AND proved: the session wrote the user row, as Claude Code does at Enter - in the transcript its registration
			// names (round 3: the listener reads the turn's state there). Not proved: no row (S5's shape)
			if (plan.answer.taken && plan.answer.proved && process.env.VOICE_RUNTIME) try {
				const reg = JSON.parse(readFileSync(`${process.env.VOICE_RUNTIME}/reg/${o.pid}.json`, "utf8"))
				if (reg.transcript) appendFileSync(reg.transcript, JSON.stringify({ type: "user", message: { role: "user", content: o.text } }) + "\n")
			} catch {}
			appendFileSync(a, JSON.stringify({ at: now(), phase: "end", text: o.text, answer: plan.answer }) + "\n")
			process.stdout.write(JSON.stringify(plan.answer) + "\n", () => process.exit(0))
		}, plan.delay || 0)
	})
} else if (role === "capture") {
	// listener.test.mjs's pw-record: `capture <deaf-flag> <starts.jsonl>` - steady non-zero PCM on stdout; once the flag file
	// exists it goes DEAF FOR GOOD (alive, writing nothing: a pw-record refused its device and never exited, V2-6). Only a
	// NEW process started after the flag is gone writes again
	appendFileSync(b, JSON.stringify({ at: now(), pid: process.pid }) + "\n")
	let deaf = existsSync(a)
	setInterval(() => {
		if (deaf || (deaf = existsSync(a))) return
		process.stdout.write(Buffer.alloc(640, 0x11))
	}, 20)
} else if (role === "player") {
	let first = null, n = 0
	process.stdin.on("data", (d) => { if (first === null) first = now(); n += d.length })
	process.stdin.on("end", () => {
		// `player <played.jsonl> [<hang-flag>]`: with the flag there it does not exit - a pw-play that hangs (round 3). Under
		// the mutant that removes the listener's kill, it would outlive the run: it leaves by itself after 60 s, long after
		// any verdict (the first mutant pass left two, killed by pid)
		if (b && existsSync(b)) { setTimeout(() => process.exit(0), 60_000); return }
		const ms = Math.round(n / 44.1)
		setTimeout(() => { appendFileSync(a, JSON.stringify({ first, end: now(), bytes: n }) + "\n"); process.exit(0) }, ms)
	})
} else if (role === "pactl") {
	const d = JSON.parse(readFileSync(a, "utf8"))
	const what = process.argv[process.argv.length - 1]
	const names = what === "sources" ? d.sources : what === "sinks" ? d.sinks : []
	process.stdout.write(names.map((x, i) => `${60 + i}\t${x}\tPipeWire\ts16le 1ch 48000Hz\tSUSPENDED`).join("\n") + (names.length ? "\n" : ""))
} else { process.stderr.write("fakes: role?\n"); process.exit(2) }
