#!/usr/bin/env node
/**
 * Every claim of the voice tool proves it can go red FOR ITS OWN PROPERTY: one variable moved in a copy of voice/, the
 * detector byte-identical, the claim named must fail - and pass on the bytes as they are (the positive control).
 *
 *   node voice/test/prove-red.mjs                 the lib layer (pure functions, seconds)
 *   node voice/test/prove-red.mjs --layer listener  the real listener with a typist on cue, no window (a minute) - through borne
 *   node voice/test/prove-red.mjs --layer bench   the bench layer (a minimized kitty window, a fake chef; minutes) - through borne
 *   node voice/test/prove-red.mjs --only <claim>
 *
 * A mutant whose `from` is not found exactly once is itself a failure: an arm aimed at nothing proves nothing.
 */
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"

const VOICE = join(dirname(fileURLToPath(import.meta.url)), "..")
const REPO = join(VOICE, "..")
const ARGV = process.argv.slice(2)
const layer = ARGV.includes("--layer") ? ARGV[ARGV.indexOf("--layer") + 1] : "lib"
const only = ARGV.includes("--only") ? ARGV[ARGV.indexOf("--only") + 1] : null

// { claim, file, from, to } - `claim` is the check that must go red; the test layer runs only it
export const MUTANTS = [
	// routing by name
	{ layer: "lib", claim: "route.named", file: "lib.mjs", from: "\tif (a.name) {", to: "\tif (false) {" },
	{ layer: "lib", claim: "route.filler", file: "lib.mjs", from: 'export const FILLERS = Object.freeze(["euh", "heu", "hum", "hmm", "hm", "eh", "dis"])', to: "export const FILLERS = Object.freeze([])" },
	// the drop: another agent's name, and a phrase with no name outside the window
	{ layer: "lib", claim: "route.other", file: "lib.mjs", from: '\tif (a.other) return { act: "drop", why: "another agent\'s name", closes: true }', to: "" },
	{ layer: "lib", claim: "route.unaddressed", file: "lib.mjs", from: '\tif (!w || !st.follow || !st.follow[w.agent] || now < w.from || now > w.until) return { act: "drop", why: "not addressed" }', to: '\tif (!w) return { act: "send", agent: "Chef", text, named: false, why: "mutant" }' },
	// the follow-up window and its bound
	{ layer: "lib", claim: "follow.after", file: "lib.mjs", from: "now < w.from || now > w.until)", to: "now < w.from)" },
	{ layer: "lib", claim: "follow.during", file: "lib.mjs", from: "now < w.from || now > w.until)", to: "now > w.until)" },
	{ layer: "lib", claim: "follow.count", file: "lib.mjs", from: "((st.run || {})[w.agent] || 0) >= L.FOLLOW_MAX", to: "false" },
	{ layer: "lib", claim: "follow.level", file: "lib.mjs", from: "!(seg.level_db >= ref - L.LEVEL_DROP_DB)", to: "false" },
	{ layer: "lib", claim: "follow.confidence", file: "lib.mjs", from: "!(seg.no_speech_prob <= L.NO_SPEECH_MAX) || !(seg.avg_logprob >= L.LOGPROB_MIN)", to: "false" },
	{ layer: "lib", claim: "follow.opt-in", file: "lib.mjs", from: "!st.follow || !st.follow[w.agent] || ", to: "" },
	// the echo
	{ layer: "lib", claim: "echo.dropped", file: "lib.mjs", from: '\tif (echoOf(text)) return { act: "drop", why: "echo of the last reply" }\n\treturn { act: "send", agent: w.agent', to: '\treturn { act: "send", agent: w.agent' },
	{ layer: "lib", claim: "lone.name", file: "lib.mjs", from: '\t\tif (!a.rest) return { act: "ask", agent: a.name, why: "the name alone" }', to: "" },
	// the typing limits
	{ layer: "lib", claim: "typed.limits", file: "lib.mjs", from: "t.length > L.MAX_CHARS", to: "t.length > L.MAX_CHARS + 1" },
	// one Stop read per phrase
	{ layer: "lib", claim: "stop.continuation", file: "lib.mjs", from: "if (payload.stop_hook_active === true)", to: "if (false)" },
	{ layer: "lib", claim: "stop.other-prompt", file: "lib.mjs", from: "m.prompt === null || m.prompt.trim() !== typed.trim()", to: "m.prompt === null" },
	{ layer: "lib", claim: "stop.toolsplit", file: "lib.mjs", from: "segs.filter((x) => x.length >= LONG && x !== fin)", to: "segs.filter(() => false)" },
	{ layer: "lib", claim: "stop.no-field", file: "lib.mjs", from: "\tif (!fin) fin = segs.at(-1) || \"\"\n", to: "" },
	{ layer: "lib", claim: "ear.clean", file: "lib.mjs", from: 't = t.replace(/```[\\s\\S]*?(```|$)/g, " (du code, à l\'écran.) ")', to: "" },
	{ layer: "lib", claim: "parts.split", file: "lib.mjs", from: "(out.at(-1) + \" \" + s).length <= max", to: "true" },
	// the install: merged beside other hooks, idempotent, given back byte for byte, one name one agent
	{ layer: "lib", claim: "install.merge", file: "install.mjs", from: "s.hooks[e] = [...(s.hooks[e] || []), { hooks:", to: "s.hooks[e] = [{ hooks:" },
	{ layer: "lib", claim: "install.idempotent", file: "install.mjs", from: "const ours = (h) => /\\/voice\\/hooks\\/(event|session-start)\\.mjs\"/.test(String((h && h.command) || \"\"))", to: "const ours = () => false" },
	{ layer: "lib", claim: "install.remove", file: "install.mjs", from: "isDeepStrictEqual(left, JSON.parse(before))", to: "false" },
	{ layer: "lib", claim: "install.names", file: "install.mjs", from: "if (clash) die(", to: "if (false) die(" },
	{ layer: "lib", claim: "install.check", file: "install.mjs", from: "process.exit(ok ? 0 : 1)", to: "process.exit(0)" },
	// round 2 (REVIEW-voice-1, DISPOSITION-voice-1): S1, each class of character its own mutant - \r is Enter
	{ layer: "lib", claim: "typed.control", file: "lib.mjs", from: "[\\p{Cc}\\u2028", to: "[\\n\\u2028" },
	{ layer: "lib", claim: "typed.control", file: "lib.mjs", from: "\\u2028\\u2029\\u202A", to: "\\u202A" },
	{ layer: "lib", claim: "typed.control", file: "lib.mjs", from: "\\u202A-\\u202E\\u2066-\\u2069]/u", to: "]/u" },
	{ layer: "lib", claim: "typed.control", file: "lib.mjs", from: 'if (t.includes("\\\\")) return { ok: false, why: "backslash" }', to: "" },
	// N1, N3, N2, N5, S2
	{ layer: "lib", claim: "lone.gated", file: "lib.mjs", from: "\t\tif (lu) return { act: \"drop\", why: `after the name said alone: ${lu}`, unclear: true }\n", to: "" },
	{ layer: "lib", claim: "parts.gated", file: "lib.mjs", from: "\tif (c && u) return { act: \"drop\", why: `parts answer: ${u}` }\n", to: "" },
	{ layer: "lib", claim: "follow.silence", file: "lib.mjs", from: "\t\tif (silencePhrase(text)) return \"one of Whisper's silence phrases\"\n", to: "" },
	{ layer: "lib", claim: "route.hyphen", file: "lib.mjs", from: "\\\\p{N}\\\\-\\u2010\\u2011])", to: "\\\\p{N}])" },
	{ layer: "lib", claim: "device.pinned", file: "lib.mjs", from: " node.dont-fallback = true }", to: " }" },
	// round 4, R3-2: after « Oui ? », the parts commands not asked first (as it was)
	{ layer: "lib", claim: "lone.parts", file: "lib.mjs", from: "\t\tif (lc) return { act: lc, agent: st.lone.agent, why: \"after the name said alone\" }\n", to: "" },
	// round 4b, R4-1 (review 4): ONE branch of `route` back to the parts test without `asking` (as it was), each its own claim
	{ layer: "lib", claim: "parts.asking-named", file: "lib.mjs", from: "\t\tconst c = partsCmd(a.name, a.rest)\n", to: "\t\tconst c = st.parts && st.parts.agent === a.name && st.parts.left > 0 ? (MORE.has(norm(a.rest)) ? \"more\" : ENOUGH.has(norm(a.rest)) ? \"enough\" : null) : null\n" },
	{ layer: "lib", claim: "parts.asking-lone", file: "lib.mjs", from: "\t\tconst lc = partsCmd(st.lone.agent, text)\n", to: "\t\tconst lc = st.parts && st.parts.agent === st.lone.agent && st.parts.left > 0 ? (MORE.has(norm(text)) ? \"more\" : ENOUGH.has(norm(text)) ? \"enough\" : null) : null\n" },
	{ layer: "lib", claim: "parts.asking-window", file: "lib.mjs", from: "\tconst c = partsCmd(w.agent, text)\n", to: "\tconst c = st.parts && st.parts.agent === w.agent && st.parts.left > 0 ? (MORE.has(norm(text)) ? \"more\" : ENOUGH.has(norm(text)) ? \"enough\" : null) : null\n" },
	// round 3 (REVIEW-voice-2, DISPOSITION-voice-2): the silence phrases matched WHOLE, not as a part (V2-7)
	{ layer: "lib", claim: "silence.whole", file: "lib.mjs", from: "`^(?:${SILENCE.join(\"|\")})$`", to: "`(?:${SILENCE.join(\"|\")})`" },
	// S6: --lockdown says the trust dialog
	{ layer: "lib", claim: "install.lockdown-warns", file: "install.mjs", from: "(lockdown ? `\\n  --lockdown: at that start", to: "(false ? `\\n  --lockdown: at that start" },
	// the service's death heard - and only a death, and only in the headset
	{ layer: "lib", claim: "death.heard", file: "stop-post.sh", from: '[ "$SERVICE_RESULT" = "success" ] && exit 0\n', to: "" },
	{ layer: "lib", claim: "death.heard", file: "stop-post.sh", from: 'pactl list short sinks 2>/dev/null | cut -f2 | grep -qxF "$VOICE_SINK" || exit 0\n', to: "" },
	// ── THE LISTENER LAYER: the real voice.mjs, a typist on cue, no window (round 2) ──
	// B1: the next phrase typed at once over the awaited one (the defect as it was: the slot overwritten)
	{ layer: "listener", claim: "queue.both-read", file: "voice.mjs", from: "\tif (prior && prior.sent) return \"a reply awaited\"\n", to: "" },
	// B2: replaced in silence (as it was), and the phrase heard during a refused attempt dropped (as it was)
	{ layer: "listener", claim: "heard.replaced", file: "voice.mjs", from: "\t\tif (p.next) { Object.assign(p, p.next, { next: null }); say(\"Phrase remplacée.\", { kind: \"replaced\" }) }", to: "\t\tif (p.next) Object.assign(p, p.next, { next: null })" },
	{ layer: "listener", claim: "heard.carried", file: "voice.mjs", from: "\tfail(whyOf(agent, res.why))\n\tcarry()\n}", to: "\tfail(whyOf(agent, res.why))\n}" },
	// S5: "sent" for anything taken, proved or not (as it was)
	{ layer: "listener", claim: "sent.proved", file: "voice.mjs", from: "if (res.taken && res.proved) {", to: "if (res.taken) {" },
	// S1: the refusal not said
	{ layer: "listener", claim: "typed.control-said", file: "voice.mjs", from: "log(\"refused\", { agent: d.agent, why: t.why }); fail(", to: "log(\"refused\", { agent: d.agent, why: t.why }); if (t.why === \"too long\") fail(" },
	// round 3, V2-2: a waiting phrase typed during a reading; a reply read over another; « Je continue ? » never ending
	{ layer: "listener", claim: "queue.whole", file: "voice.mjs", from: "\tif (reading()) return \"a reading\"\n", to: "" },
	{ layer: "listener", claim: "readings.queued", file: "voice.mjs", from: "\tif (st.parts) { replies.push({ agent, text, t0 }); log(\"reply-queued\", { agent, behind: st.parts.agent }); return }\n", to: "" },
	{ layer: "listener", claim: "parts.timeout", file: "voice.mjs", from: "\t\t\taskTimer = setTimeout(() => { if (st.parts === P && P.i === i + 1) endReading(\"unanswered\") }, L.PARTS_ASK_MS)\n", to: "" },
	{ layer: "listener", claim: "sound.unstuck", file: "voice.mjs", from: "try { p.kill(\"SIGKILL\") } catch {} }, bytes / (RATE_OUT * 2)", to: "}, bytes / (RATE_OUT * 2)" },
	// round 3, V2-1 / V2-3: each way a wait ends, removed one at a time
	{ layer: "listener", claim: "wait.ends-idle", file: "voice.mjs", from: "\t\t\tif (now - a.idleSince >= L.IDLE_GRACE_MS) { endWait(pid, a, \"idle without its Stop\", ended(a.agent)); continue }\n", to: "" },
	{ layer: "listener", claim: "wait.ends-clear", file: "voice.mjs", from: "\t\tif (reg.at !== a.regAt && (reg.source === \"clear\" || reg.source === \"resume\")) { endWait(pid, a, `a new conversation (${reg.source})`, ended(a.agent)); continue }\n", to: "" },
	{ layer: "listener", claim: "wait.ends-gone", file: "voice.mjs", from: "\t\tif (!reg) { endWait(pid, a, \"registration gone\", `${a.agent} n'est plus là, sa réponse ne sera pas lue.`); continue }\n", to: "" },
	{ layer: "listener", claim: "wait.ends-stale", file: "voice.mjs", from: "\t\tif (!a.sent) { if (!pending.get(a.agent)) { clearAwait(pid); log(\"wait-ended\", { agent: a.agent, why: \"a leftover slot\" }) } continue }", to: "\t\tif (!a.sent) continue" },
	// round 3, V2-5: the two replace/carry points round 2 left unarmed
	{ layer: "listener", claim: "heard.carried-unproved", file: "voice.mjs", from: "\t\tfail(`Je ne vois pas ta phrase chez ${agent}, sa réponse ne sera pas lue.`)\n\t\tcarry()\n", to: "\t\tfail(`Je ne vois pas ta phrase chez ${agent}, sa réponse ne sera pas lue.`)\n" },
	{ layer: "listener", claim: "heard.third", file: "voice.mjs", from: "\t\tif (prev.next) say(\"Phrase remplacée.\", { kind: \"replaced\" })\n", to: "" },
	// round 3, V2-4: the drop after « Oui ? » in silence (as it was)
	{ layer: "listener", claim: "lone.unclear-said", file: "voice.mjs", from: "\t\tif (d.unclear) fail(\"Je n'ai pas compris.\")\n", to: "" },
	// round 3, V2-6: the watchdog that does not say, and the one that does not restart
	{ layer: "listener", claim: "mic.watchdog", file: "voice.mjs", from: "\tif (!micSilentSaid) { micSilentSaid = true; log(\"mic-silent\", { ms: now - lastPcmAt }); fail(\"Le micro ne répond plus.\") }\n", to: "" },
	{ layer: "listener", claim: "mic.watchdog", file: "voice.mjs", from: "\tif (c) try { c.kill(\"SIGKILL\") } catch {}\n\trestartCapture(0)\n}, 500)", to: "\tif (c) try { c.kill(\"SIGKILL\") } catch {}\n}, 500)" },
	// round 4 (REVIEW-voice-3, DISPOSITION-voice-3)
	// R3-1: any phrase ends the reading, the question open or not (as it was)
	{ layer: "listener", claim: "reading.straddle", file: "voice.mjs", from: "\tif (st.parts && st.parts.asking) endReading(\"a new phrase\")", to: "\tif (st.parts) endReading(\"a new phrase\")" },
	// R3-3: phrases typed while the headset is gone (as it was); the cut reading not said; a reply read into the void (as it
	// was); the failures nobody heard not said on its return
	{ layer: "listener", claim: "headset.holds", file: "voice.mjs", from: "\tif (!headset) return \"the headset\"\n", to: "" },
	// N5 (review 4): that sentence's removal reddens what it is - the cut reading SAID - in its own claim, no longer `holds`
	{ layer: "listener", claim: "headset.reading-said", file: "voice.mjs", from: "\t\tif (missed.reading) tell(\"La lecture en cours a été coupée.\", () => { missed.reading = false })\n", to: "" },
	{ layer: "listener", claim: "headset.reply-missed", file: "voice.mjs", from: "\tif (!headset) { missed.replies.push(agent); log(\"reply-missed\", { agent }); return }\n", to: "" },
	{ layer: "listener", claim: "headset.reply-missed", file: "voice.mjs", from: "\t\tfor (const t of [...missed.says]) tell(t, () => { const i = missed.says.indexOf(t); if (i >= 0) missed.says.splice(i, 1) })\n", to: "" },
	// R3-4: each capture's start resets the clock (as it was)
	{ layer: "listener", claim: "mic.exits", file: "voice.mjs", from: "\tcaptureAt = Date.now()\n", to: "\tcaptureAt = Date.now()\n\tlastPcmAt = Date.now()\n" },
	// R3-6: spd-say back
	{ layer: "listener", claim: "tts.fails-quiet", file: "voice.mjs", from: "log(\"tts-failed\", { code: ttsCode }); earcon(\"fail\") }", to: "log(\"tts-failed\", { code: ttsCode }); try { spawnSync(\"spd-say\", [\"-l\", \"fr\", \"-w\", \"La synthèse vocale ne marche pas.\"], { timeout: 15000 }) } catch {} }" },
	// R3-5: the idle grace 0
	{ layer: "listener", claim: "wait.ends-late-stop", file: "voice.mjs", from: "if (now - a.idleSince >= L.IDLE_GRACE_MS)", to: "if (true)" },
	// round 4b (REVIEW-voice-4, DISPOSITION-voice-4)
	// R4-1: the parts word acting before « Je continue ? » (as it was) - in the named branch (« Chef, stop. », « Chef, vas-y. »),
	// in the lone one (« Chef. » then « Non. »)
	{ layer: "listener", claim: "reading.straddle-stop", file: "lib.mjs", from: "\t\tconst c = partsCmd(a.name, a.rest)\n", to: "\t\tconst c = st.parts && st.parts.agent === a.name && st.parts.left > 0 ? (MORE.has(norm(a.rest)) ? \"more\" : ENOUGH.has(norm(a.rest)) ? \"enough\" : null) : null\n" },
	{ layer: "listener", claim: "reading.straddle-lone", file: "lib.mjs", from: "\t\tconst lc = partsCmd(st.lone.agent, text)\n", to: "\t\tconst lc = st.parts && st.parts.agent === st.lone.agent && st.parts.left > 0 ? (MORE.has(norm(text)) ? \"more\" : ENOUGH.has(norm(text)) ? \"enough\" : null) : null\n" },
	{ layer: "listener", claim: "reading.straddle-more", file: "lib.mjs", from: "\t\tconst c = partsCmd(a.name, a.rest)\n", to: "\t\tconst c = st.parts && st.parts.agent === a.name && st.parts.left > 0 ? (MORE.has(norm(a.rest)) ? \"more\" : ENOUGH.has(norm(a.rest)) ? \"enough\" : null) : null\n" },
	// R4-2: `missed` cleared at the return (as it was); never cleared; a sentence CUT by a loss counted heard; the sentence
	// playing at a loss not recorded (as it was); only failures recorded (as it was)
	{ layer: "listener", claim: "headset.flap", file: "voice.mjs", from: "\t\tfor (const t of [...missed.says]) tell(t, () => { const i = missed.says.indexOf(t); if (i >= 0) missed.says.splice(i, 1) })\n", to: "\t\tfor (const t of [...missed.says]) tell(t, () => { const i = missed.says.indexOf(t); if (i >= 0) missed.says.splice(i, 1) })\n\t\tObject.assign(missed, { reading: false, replies: [], says: [] })\n" },
	{ layer: "listener", claim: "headset.flap", file: "voice.mjs", from: "onEnd: () => { if (it.heard) heard() }", to: "onEnd: () => {}" },
	{ layer: "listener", claim: "headset.flap", file: "voice.mjs", from: "it.heard = !it.cut", to: "it.heard = true" },
	{ layer: "listener", claim: "headset.cut-said", file: "voice.mjs", from: "if (current) { current.cut = true; missSay(current) }", to: "if (current) current.cut = true" },
	{ layer: "listener", claim: "headset.every-kind", file: "voice.mjs", from: "\tif (!it || !it.text || it.miss || it.kind === \"headset\" || it.kind === \"ask\") return\n", to: "\tif (!it || !it.text || it.kind !== \"failure\") return\n" },
	// R4-3: a restart scheduled while one is pending - each watchdog start a chain of its own (as it was)
	{ layer: "listener", claim: "mic.exits", file: "voice.mjs", from: "\tif (restartTimer) return\n", to: "" },
	// N1: the sound playing not cut at a stop (as it was)
	{ layer: "listener", claim: "stop.bye-heard", file: "voice.mjs", from: "\tif (stopSound) stopSound()\n", to: "" },
	// ── THE BENCH LAYER: the same claims through the real listener, typist, wake and hooks, in a minimized kitty window ──
	{ layer: "bench", claim: "typed.named", file: "voice.mjs", from: "\tpending.set(d.agent, phraseOf(t, now, seg))\n\tattempt(d.agent)", to: "\tpending.set(d.agent, phraseOf(t, now, seg))" },
	{ layer: "bench", claim: "drop.other", file: "voice.mjs", from: "\tif (d.act === \"drop\") {\n\t\tif (d.closes) st.window = null", to: "\tif (d.closes) Object.assign(d, { act: \"send\", agent: \"Chef\", text: seg.text, named: true })\n\tif (d.act === \"drop\") {\n\t\tif (d.closes) st.window = null" },
	{ layer: "bench", claim: "rule.injected", file: "hooks/session-start.mjs", from: "additionalContext: RULE", to: "additionalContext: \"\"" },
	{ layer: "bench", claim: "parts.more", file: "voice.mjs", from: "if (d.act === \"more\") { st.window = null; st.lone = null; readPart(); return }", to: "if (d.act === \"more\") { st.window = null; st.lone = null; return }" },
	{ layer: "bench", claim: "follow.after", file: "voice.mjs", from: "until: end + followMs }", to: "until: end + 10 * followMs }" },
	{ layer: "bench", claim: "echo.dropped", file: "voice.mjs", from: "st.lastReply = { agent, text: clean, endedAt: Infinity }", to: "st.lastReply = null" },
	{ layer: "bench", claim: "mute.during", file: "voice.mjs", from: "const muted = () => playingNow || Date.now() < muteUntil", to: "const muted = () => false" },
	{ layer: "bench", claim: "mute.margin", file: "voice.mjs", from: "\tmuteUntil = end + L.ECHO_MARGIN_MS", to: "\tmuteUntil = end" },
	{ layer: "bench", claim: "privacy.dropped", file: "voice.mjs", from: "log(\"phrase\", { act: d.act,", to: "log(\"phrase\", { text: seg.text, act: d.act," },
	{ layer: "bench", claim: "privacy.routed", file: "voice.mjs", from: "log(\"typed\", { agent,", to: "log(\"typed\", { text: p.text, agent," },
	{ layer: "bench", claim: "fail.busy", file: "voice.mjs", from: "if (res.retry && Date.now() - p.since - p.paused < L.WAIT_MS && !stopping)", to: "if (res.retry && !stopping)" },
	{ layer: "bench", claim: "wait.then-typed", file: "voice.mjs", from: "\t\tsetTimeout(() => attempt(agent), RETRY_MS)\n\t\treturn\n\t}\n\tclearAwait(pid)", to: "\t\treturn\n\t}\n\tclearAwait(pid)" },
	{ layer: "bench", claim: "fail.draft", file: "typist.mjs", from: "\t\tif (!rest.ok) {", to: "\t\tif (false) {" },
	{ layer: "bench", claim: "fail.stopfailure", file: "voice.mjs", from: "if (ev.hook_event_name === \"StopFailure\") {", to: "if (false) {" },
	{ layer: "bench", claim: "headset.lost", file: "voice.mjs", from: "\tif (!headset) { log(\"phrase\", { act: \"drop\", why: \"headset lost\" }); return }\n", to: "" },
	{ layer: "bench", claim: "fail.notification", file: "voice.mjs", from: "if (SPEAK_FOR.has(ev.notification_type))", to: "if (false)" },
	{ layer: "bench", claim: "stop.other-prompt", file: "voice.mjs", from: "const s = stopToRead(ev, a.typed, lines)", to: "const s = { read: true, text: ev.last_assistant_message || \"\" }" },
	{ layer: "bench", claim: "fail.noreply", file: "voice.mjs", from: "if (Date.now() - a.since > L.AWAIT_MS)", to: "if (false)" },
	{ layer: "bench", claim: "fail.whisper", file: "voice.mjs", from: "log(\"stt-failed\", { why: m.why }); fail(\"Je n'ai pas compris.\"); return", to: "log(\"stt-failed\", { why: m.why }); return" },
	{ layer: "bench", claim: "fail.absent", file: "voice.mjs", from: "[...new Set([...Object.keys(roster()), ...regs.map((r) => r.name)])]", to: "[...new Set([...regs.map((r) => r.name)])]" },
	{ layer: "bench", claim: "fail.stt-died", file: "voice.mjs", from: "\tfail(\"La reconnaissance vocale s'est arrêtée.\")\n", to: "" },
	// round 2: B1 with the real typist; S3, the binding's guards (typist.mjs's start tick, then its window)
	{ layer: "bench", claim: "queue.both-read", file: "voice.mjs", from: "\tif (prior && prior.sent) return \"a reply awaited\"\n", to: "" },
	{ layer: "bench", claim: "wait.ends-idle", file: "voice.mjs", from: "\t\t\tif (now - a.idleSince >= L.IDLE_GRACE_MS) { endWait(pid, a, \"idle without its Stop\", ended(a.agent)); continue }\n", to: "" },
	{ layer: "bench", claim: "queue.whole", file: "voice.mjs", from: "\tif (reading()) return \"a reading\"\n", to: "" },
	{ layer: "bench", claim: "window.other", file: "typist.mjs", from: "if (reg.kittyWindow && String(r.win.id) !== String(reg.kittyWindow)) out({ refused: true, why: \"window\" })\n", to: "" },
	{ layer: "bench", claim: "typist.reused-pid", file: "typist.mjs", from: "if (tick === null || (start !== undefined && start !== null && tick !== start)) out({ refused: true, why: \"gone\" })\n", to: "" },
]

function copyTree() {
	const root = mkdtempSync(join(tmpdir(), "voice-mutant-"))
	cpSync(VOICE, join(root, "voice"), { recursive: true, filter: (s) => !s.includes("__pycache__") })
	cpSync(join(REPO, "bin"), join(root, "bin"), { recursive: true })
	return root
}
function runClaim(layerName, root, claim) {
	const test = join(root, "voice", "test", { lib: "lib.test.mjs", listener: "listener.test.mjs", bench: "bench.test.mjs" }[layerName])
	const r = spawnSync(process.execPath, [test, "--only", claim], { encoding: "utf8", env: { ...process.env, VOICE_DIR: join(root, "voice") }, timeout: 600_000 })
	const line = (r.stdout || "").split("\n").find((l) => l.startsWith(`PASS ${claim}`) || l.startsWith(`FAIL ${claim}`)) || null
	return { pass: !!line && line.startsWith("PASS"), line, status: r.status, tail: (r.stdout || "").split("\n").slice(-4).join(" | ") + (r.stderr || "").slice(-300) }
}

let bad = 0
const chosen = MUTANTS.filter((m) => m.layer === layer && (!only || m.claim === only))
// the bench layer's positive control is ONE clean run of every scenario: a window run per mutant, not two
let benchGreen = null
if (layer === "bench") {
	// --green <file>: the output of a clean bench.test.mjs run of these same bytes, made just before (one window run less)
	const given = ARGV.includes("--green") ? readFileSync(ARGV[ARGV.indexOf("--green") + 1], "utf8") : null
	let r = { stdout: given }
	if (given === null) {
		const clean = copyTree()
		r = spawnSync(process.execPath, [join(clean, "voice", "test", "bench.test.mjs")], { encoding: "utf8", env: { ...process.env, VOICE_DIR: join(clean, "voice") }, timeout: 900_000 })
		rmSync(clean, { recursive: true, force: true })
	}
	benchGreen = new Map((r.stdout || "").split("\n").filter((l) => /^(PASS|FAIL) /.test(l)).map((l) => [l.split(" ")[1].replace(/:$/, ""), l.startsWith("PASS")]))
	console.log(`clean bench: ${[...benchGreen.values()].filter(Boolean).length} of ${benchGreen.size} PASS`)
	for (const l of (r.stdout || "").split("\n")) if (/^(FAIL|MEASURE) /.test(l)) console.log(`  clean: ${l.slice(0, 400)}`)
}
for (const m of chosen) {
	// the positive control: the claim passes on the bytes as they are
	let green
	if (benchGreen) green = { pass: benchGreen.get(m.claim) === true, tail: "the clean run" }
	else { const clean = copyTree(); green = runClaim(layer, clean, m.claim); rmSync(clean, { recursive: true, force: true }) }
	const root = copyTree()
	const f = join(root, "voice", m.file)
	const src = readFileSync(f, "utf8")
	const n = src.split(m.from).length - 1
	let red = null
	if (n === 1) { writeFileSync(f, src.replace(m.from, m.to)); red = runClaim(layer, root, m.claim) }
	rmSync(root, { recursive: true, force: true })
	const ok = green.pass && n === 1 && red && !red.pass && red.line
	if (!ok) bad++
	console.log(`${ok ? "ARMED" : "NOT ARMED"} ${m.claim}: green=${green.pass ? "PASS" : `FAIL (${green.tail})`} · mutant ${n === 1 ? `red=${red.pass ? "PASS (the arm did not see it)" : red.line ? "FAIL" : `no verdict (${red.tail})`}` : `'from' found ${n} times`}${red && !red.pass && red.line ? ` · ${red.line.slice(0, 160)}` : ""}`)
}
console.log(bad ? `${bad} of ${chosen.length} NOT ARMED` : `all ${chosen.length} armed`)
process.exit(bad ? 1 : 0)
