#!/usr/bin/env node
/**
 * The listener's decisions (voice/lib.mjs), each claim a named check: `node voice/test/lib.test.mjs [--only <claim>]`.
 * No audio, no window, no Whisper. VOICE_DIR points it at another copy of voice/ - prove-red.mjs's mutants.
 * Prints PASS/FAIL per claim; exit 1 when any failed.
 */
import { join, dirname } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const DIR = process.env.VOICE_DIR || join(dirname(fileURLToPath(import.meta.url)), "..")
const { route, typedText, stopToRead, forTheEar, parts, isEcho, playerArgv, captureArgv, LIMITS: L } = await import(pathToFileURL(join(DIR, "lib.mjs")).href)
const only = (() => { const i = process.argv.indexOf("--only"); return i > 0 ? process.argv[i + 1] : null })()
let failed = 0
const claim = (name, fn) => {
	if (only && name !== only) return
	let r
	try { r = fn() } catch (e) { r = `threw ${e.message}` }
	if (r === true) console.log(`PASS ${name}`)
	else { failed++; console.log(`FAIL ${name}: ${r}`) }
}
const seg = (text, o = {}) => ({ text, level_db: -20, no_speech_prob: 0.05, avg_logprob: -0.3, ...o })
const base = () => ({ names: ["Chef"], follow: { Chef: 20_000 }, window: null, run: {}, ref: { Chef: -20 }, lone: null, lastReply: null, parts: null })
const open = (now) => ({ ...base(), window: { agent: "Chef", from: now - 1000, until: now + 10_000 } })
const T = 1_000_000

claim("route.named", () => {
	const d = route(seg("Chef, combien de temps pour cuire les pâtes ?"), base(), T)
	return d.act === "send" && d.agent === "Chef" && d.text === "combien de temps pour cuire les pâtes ?" && d.named === true || JSON.stringify(d)
})
claim("route.filler", () => {
	const d = route(seg("Euh, Chef, et le sel ?"), base(), T), e = route(seg("Dis chef. Combien de sel ?"), base(), T)
	return d.act === "send" && d.text === "et le sel ?" && e.act === "send" && e.text === "Combien de sel ?" || JSON.stringify([d, e])
})
claim("route.other", () => {
	// the owner's own sentence, outside AND inside Chef's follow-up window: never Chef's
	const out = route(seg("Work ? Où en es-tu ?"), base(), T), inside = route(seg("Work, où en es-tu ?"), open(T), T)
	return out.act === "drop" && inside.act === "drop" && inside.closes === true || JSON.stringify([out, inside])
})
claim("route.unaddressed", () => {
	const d = route(seg("Tu me passes le sel ?"), base(), T), e = route(seg("Le chef a dit de saler."), base(), T)
	return d.act === "drop" && e.act === "drop" || JSON.stringify([d, e])
})
claim("follow.inside", () => {
	const d = route(seg("Et pour le riz ?"), open(T), T)
	return d.act === "send" && d.agent === "Chef" && d.named === false || JSON.stringify(d)
})
claim("follow.after", () => {
	const st = { ...base(), window: { agent: "Chef", from: T - 30_000, until: T - 1 } }
	const d = route(seg("Et pour le riz ?"), st, T)
	return d.act === "drop" || JSON.stringify(d)
})
claim("follow.during", () => {
	// the window opens after the reading and its margin: a phrase before `from` is never routed
	const st = { ...base(), window: { agent: "Chef", from: T + 500, until: T + 20_000 } }
	const d = route(seg("Et pour le riz ?"), st, T)
	return d.act === "drop" || JSON.stringify(d)
})
claim("follow.count", () => {
	const st = { ...open(T), run: { Chef: 2 } }
	const d = route(seg("Et pour le riz ?"), st, T), e = route(seg("Et pour le riz ?"), { ...open(T), run: { Chef: 1 } }, T)
	return d.act === "drop" && e.act === "send" || JSON.stringify([d, e])
})
claim("follow.level", () => {
	const far = route(seg("Et pour le riz ?", { level_db: -20 - L.LEVEL_DROP_DB - 5 }), open(T), T)
	const near = route(seg("Et pour le riz ?", { level_db: -20 - L.LEVEL_DROP_DB + 1 }), open(T), T)
	return far.act === "drop" && near.act === "send" || JSON.stringify([far, near])
})
claim("follow.confidence", () => {
	const d = route(seg("Et pour le riz ?", { no_speech_prob: 0.9 }), open(T), T), e = route(seg("Et pour le riz ?", { avg_logprob: -1.6 }), open(T), T)
	return d.act === "drop" && e.act === "drop" || JSON.stringify([d, e])
})
claim("follow.opt-in", () => {
	const st = { ...open(T), follow: {} }
	const d = route(seg("Et pour le riz ?"), st, T)
	return d.act === "drop" || JSON.stringify(d)
})
claim("echo.dropped", () => {
	const reply = "Pour les pâtes : dix minutes dans l'eau bouillante salée. Dis-moi quand l'eau bout."
	const st = { ...open(T), lastReply: { agent: "Chef", text: reply, endedAt: T - 2000 } }
	const echo = route(seg("Dis-moi quand l'eau bout."), st, T)
	const real = route(seg("Et pour les pâtes fraîches ?"), st, T)   // shares words, not a run: the positive control
	const named = route(seg("Chef, dis-moi quand l'eau bout."), st, T)
	return echo.act === "drop" && real.act === "send" && named.act === "drop" || JSON.stringify([echo, real, named])
})
claim("echo.ratio", () => isEcho("quand l'eau bout", "dis-moi quand l'eau bout") && !isEcho("le sel", "mets le sel") && !isEcho("et pour les pâtes", "cuire les pâtes") || "isEcho")
claim("lone.name", () => {
	const a = route(seg("Chef."), base(), T)
	const st = { ...base(), lone: { agent: "Chef", until: T + 5000 } }
	const b = route(seg("Combien de sel ?"), st, T)
	return a.act === "ask" && b.act === "send" && b.agent === "Chef" || JSON.stringify([a, b])
})
// the reading's state as the listener writes it at a part's end with more to read: « Je continue ? » heard, OPEN (R4-1)
const asked = { agent: "Chef", left: 1, asking: true }, notYet = { agent: "Chef", left: 1, asking: false }
claim("parts.commands", () => {
	const st = { ...open(T), parts: asked }
	const m = route(seg("Oui."), st, T), n = route(seg("Chef, la suite."), st, T), s = route(seg("Non."), st, T)
	return m.act === "more" && n.act === "more" && s.act === "enough" || JSON.stringify([m, n, s])
})
claim("typed.limits", () => {
	const ok = typedText("x".repeat(L.MAX_CHARS - L.PREFIX.length)), over = typedText("x".repeat(L.MAX_CHARS - L.PREFIX.length + 1))
	const nl = typedText("a\nb"), bs = typedText("a\\b")
	return ok.ok && ok.text.startsWith("[vocal] ") && !over.ok && over.why === "too long" && !nl.ok && !bs.ok || JSON.stringify([ok.ok, over, nl, bs])
})

// S1 (review 1): every control, separator and bidi override refused, ONE BY ONE (a mutant keeping `\n` and dropping `\r`
// must redden: `\r` is Enter); the positive control - French as Whisper writes it - goes through untouched
claim("typed.control", () => {
	const bad = { CR: "\r", LF: "\n", TAB: "\t", "ESC [Z (Shift+Tab)": "\x1b[Z", "Ctrl-C": "\x03", "Ctrl-U": "\x15", DEL: "\x7f", NUL: "\x00",
		"C1 CSI": "\x9b", NEL: "\x85", LS: "\u2028", PS: "\u2029", RLO: "\u202e", LRE: "\u202a", LRI: "\u2066", PDI: "\u2069", backslash: "\\" }
	const through = Object.entries(bad).filter(([, c]) => typedText(`a${c}b`).ok).map(([k]) => k)
	const fr = "Crème brûlée : 2 œufs « bio », l'été… à 180 °C — 3 € ?"
	const good = typedText(fr)
	return !through.length && good.ok && good.text === `[vocal] ${fr}` || JSON.stringify({ through, good })
})
// N1 (review 1): the phrase after a name said alone passes the level and confidence gates - against the lone name's level
claim("lone.gated", () => {
	const st = { ...base(), ref: {}, lone: { agent: "Chef", until: T + 5000, level: -20 } }
	const far = route(seg("Tu me passes le sel ?", { level_db: -60 }), st, T)
	const noise = route(seg("Tu me passes le sel ?", { no_speech_prob: 0.95, avg_logprob: -2 }), st, T)
	const near = route(seg("Combien de sel ?", { level_db: -22 }), st, T)
	// `unclear`: the listener says « Je n'ai pas compris. » for it (V2-4, armed in listener.test.mjs)
	return far.act === "drop" && far.unclear === true && noise.act === "drop" && noise.unclear === true && near.act === "send" && near.agent === "Chef" || JSON.stringify([far, noise, near])
})
// N3 (review 1): a "oui" / "non" for the parts, unnamed, passes the same gates (not the count: it is no phrase to type)
claim("parts.gated", () => {
	const st = { ...open(T), parts: asked, run: { Chef: 2 } }
	const far = route(seg("Oui.", { level_db: -60 }), st, T), noise = route(seg("Non.", { no_speech_prob: 0.95 }), st, T)
	const near = route(seg("Oui.", { level_db: -21 }), st, T), named = route(seg("Chef, non.", { level_db: -60 }), st, T)
	return far.act === "drop" && noise.act === "drop" && near.act === "more" && named.act === "enough" || JSON.stringify([far, noise, near, named])
})
// N2 (review 1): Whisper's silence phrases never pass the window unnamed; a named phrase with the same words still goes
claim("follow.silence", () => {
	const a = route(seg("Sous-titres réalisés par la communauté d'Amara.org"), open(T), T)
	const b = route(seg("Merci d'avoir regardé cette vidéo !"), open(T), T)
	const lone = route(seg("Sous-titrage ST' 501"), { ...base(), lone: { agent: "Chef", until: T + 5000, level: -20 } }, T)
	const ok = route(seg("Et pour le riz ?"), open(T), T), named = route(seg("Chef, merci d'avoir regardé cette vidéo."), base(), T)
	return a.act === "drop" && b.act === "drop" && lone.act === "drop" && ok.act === "send" && named.act === "send" || JSON.stringify([a, b, lone, ok, named])
})
// R3-2 (review 3): « Chef. » then « Oui. » at an open « Je continue ? » - the answer goes to the reading, never typed; with no
// reading open, the same « Oui. » after « Oui ? » is a phrase for the chef (the positive control)
claim("lone.parts", () => {
	const lone = { agent: "Chef", until: T + 5000, level: -20 }
	const st = { ...base(), lone, parts: asked }
	const a = route(seg("Oui."), st, T), b = route(seg("Non."), st, T), c = route(seg("Oui."), { ...base(), lone }, T)
	return a.act === "more" && b.act === "enough" && c.act === "send" && c.text === "Oui." || JSON.stringify([a, b, c])
})
// R4-1 (review 4): a parts word that lands BEFORE « Je continue ? » (part 0 still queued or playing: `left` is already 1,
// `asking` not yet) acts on nothing - it is a phrase for the agent, sent like any other. One claim per branch of `route`,
// each with its positive control: the same words with the question open drive the reading
claim("parts.asking-named", () => {
	const words = ["Chef, stop.", "Chef, non.", "Chef, vas-y.", "Chef, oui."]
	const before = words.map((w) => route(seg(w), { ...base(), parts: notYet }, T)), open_ = words.map((w) => route(seg(w), { ...base(), parts: asked }, T))
	return before.every((d) => d.act === "send" && d.agent === "Chef" && d.named === true) && before.map((d) => d.text).join("|") === "stop.|non.|vas-y.|oui." &&
		open_.map((d) => d.act).join() === "enough,enough,more,more" || JSON.stringify({ before, open_ })
})
claim("parts.asking-lone", () => {
	// « Chef. » then « Non. » split by a pause (the reviewer's `lonenon`), and « Oui. », « Vas-y. »
	const lone = { agent: "Chef", until: T + 5000, level: -20 }, words = ["Non.", "Oui.", "Vas-y.", "Stop."]
	const before = words.map((w) => route(seg(w), { ...base(), lone, parts: notYet }, T)), open_ = words.map((w) => route(seg(w), { ...base(), lone, parts: asked }, T))
	return before.every((d, i) => d.act === "send" && d.agent === "Chef" && d.text === words[i]) && open_.map((d) => d.act).join() === "enough,more,more,enough" || JSON.stringify({ before, open_ })
})
claim("parts.asking-window", () => {
	// the follow-up window open for Chef while its reading's question is not: an unnamed « Oui. » / « Non. » is a follow-up
	const words = ["Oui.", "Non.", "La suite."]
	const before = words.map((w) => route(seg(w), { ...open(T), parts: notYet }, T)), open_ = words.map((w) => route(seg(w), { ...open(T), parts: asked }, T))
	return before.every((d, i) => d.act === "send" && d.agent === "Chef" && d.named === false && d.text === words[i]) && open_.map((d) => d.act).join() === "more,enough,more" || JSON.stringify({ before, open_ })
})
// V2-7 (review 2): the WHOLE phrase must be a silence phrase - the owner's sentence that starts like one still goes
claim("silence.whole", () => {
	const a = route(seg("Merci d'avoir regardé le four, et maintenant ?"), open(T), T), b = route(seg("Abonnez-vous à quoi ?"), open(T), T)
	const c = route(seg("Merci d'avoir regardé cette vidéo !"), open(T), T), d = route(seg("Sous-titrage ST' 501"), open(T), T)
	return a.act === "send" && b.act === "send" && c.act === "drop" && d.act === "drop" || JSON.stringify([a, b, c, d])
})
// N5 (review 1): a hyphen right after the name is part of a word; a hyphen after a space is a pause
claim("route.hyphen", () => {
	const a = route(seg("Chef-d'œuvre, ce gâteau."), base(), T), b = route(seg("Chef‑d’œuvre, ce gâteau."), base(), T)
	const c = route(seg("Chef - combien de sel ?"), base(), T), d = route(seg("Chefs, à table !"), base(), T)
	return a.act === "drop" && b.act === "drop" && c.act === "send" && c.text === "combien de sel ?" && d.act === "drop" || JSON.stringify([a, b, c, d])
})
// S2 (review 1): the player and the capture pinned to their device by NAME, never moved, never fallen back to the default
claim("device.pinned", () => {
	const pl = playerArgv("casque-sortie", 22050), ca = captureArgv("casque-micro")
	const pinned = (a, dev) => a[a.indexOf("--target") + 1] === dev && /node\.dont-reconnect = true/.test(a[a.indexOf("-P") + 1]) && /node\.dont-fallback = true/.test(a[a.indexOf("-P") + 1])
	return pl[0] === "pw-play" && ca[0] === "pw-record" && pinned(pl, "casque-sortie") && pinned(ca, "casque-micro") || JSON.stringify([pl, ca])
})

// ── F1: which Stop is read ──────────────────────────────────────────────────────────────────────────────────────
const U = (content, extra = {}) => JSON.stringify({ type: "user", message: { role: "user", content }, ...extra })
const A = (text, stop = "end_turn") => JSON.stringify({ type: "assistant", message: { role: "assistant", stop_reason: stop, content: [{ type: "text", text }] } })
const TOOL = JSON.stringify({ type: "assistant", message: { role: "assistant", stop_reason: "tool_use", content: [{ type: "tool_use", id: "t", name: "WebSearch", input: {} }] } })
const RES = U([{ type: "tool_result", tool_use_id: "t", content: "résultats" }])
const typed = "[vocal] combien de temps pour cuire les pâtes ?"
const stop = (o = {}) => ({ hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: "Pour les pâtes : dix minutes.", ...o })
claim("stop.plain", () => {
	const s = stopToRead(stop(), typed, [U("bonjour"), A("salut"), U(typed), A("Pour les pâtes : dix minutes.")])
	return s.read && s.text === "Pour les pâtes : dix minutes." || JSON.stringify(s)
})
claim("stop.continuation", () => {
	const s = stopToRead(stop({ stop_hook_active: true, last_assistant_message: "Courrier lu." }), typed, [U(typed), A("Pour les pâtes : dix minutes."), U("Stop hook feedback: mail", { isMeta: true }), A("Courrier lu.")])
	return !s.read || JSON.stringify(s)
})
claim("stop.other-prompt", () => {
	// a doorbell's turn, the owner at the PC: its last real user row is not the phrase typed
	const s = stopToRead(stop({ last_assistant_message: "Rien en attente." }), typed, [U(typed), A("Pour les pâtes : dix minutes."), U("[claude-comm] doorbell. mail"), A("Rien en attente.")])
	return !s.read || JSON.stringify(s)
})
claim("stop.toolsplit", () => {
	// derniere-reponse's own case (11-13 23h43): the answer, a tool call, then a short line
	const long = "Pour les pâtes : " + "fais bouillir l'eau, sale-la, mets les pâtes. ".repeat(12)
	const s = stopToRead(stop({ last_assistant_message: "Je note." }), typed, [U(typed), A(long, "tool_use"), TOOL, RES, A("Je note.")])
	return s.read && s.text.startsWith("Pour les pâtes") && s.text.endsWith("Je note.") || JSON.stringify(s).slice(0, 200)
})
claim("stop.no-field", () => {
	const s = stopToRead(stop({ last_assistant_message: undefined }), typed, [U(typed), A("Pour les pâtes : dix minutes.")])
	return s.read && s.text === "Pour les pâtes : dix minutes." || JSON.stringify(s)
})
claim("stop.not-a-stop", () => {
	const s = stopToRead({ ...stop(), hook_event_name: "StopFailure" }, typed, [U(typed), A("x")])
	return !s.read || JSON.stringify(s)
})
claim("ear.clean", () => {
	const t = forTheEar("## Pâtes\n\n- **Eau** : 2 L → bouillante\n- Sel : 10 g ([source](https://x.y/z))\n\n```sh\nrm -rf /\n```\n| a | b |\n|---|---|\nÀ 100 °C 😀")
	return !/[#*`|]|https?:|rm -rf|😀/.test(t) && /Pâtes\./.test(t) && /source/.test(t) && /degrés/.test(t) || t
})
claim("parts.split", () => {
	const t = "Phrase numéro un, assez longue pour compter. ".repeat(30)
	const p = parts(t, L.PART_CHARS)
	return p.length > 1 && p.every((x) => x.length <= L.PART_CHARS) && p.join(" ") === t.trim() || JSON.stringify(p.map((x) => x.length))
})

// ── THE CHEF'S SETTINGS, merged beside the bus's hooks; THE SERVICE'S DEATH, heard in the headset only ───────────────
const { mkdtempSync, writeFileSync, readFileSync, mkdirSync, chmodSync, existsSync, rmSync } = await import("node:fs")
const { tmpdir } = await import("node:os")
const { spawnSync } = await import("node:child_process")
// voice/install.mjs on a folder of its own: merged beside other hooks, idempotent, removed byte for byte, names unique
const install = (env, ...args) => spawnSync(process.execPath, [join(DIR, "install.mjs"), ...args], { encoding: "utf8", env: { ...process.env, ...env } })
const sandbox = () => {
	const d = mkdtempSync(join(tmpdir(), "voice-install-"))
	const env = { VOICE_ROSTER: join(d, "roster.json"), VOICE_RUNTIME: join(d, "rt") }
	const agent = join(d, "agent"), other = join(d, "other"), bare = join(d, "bare")
	for (const f of [agent, other, bare]) mkdirSync(f)
	mkdirSync(join(agent, ".claude"))
	// the owner's file, in a form no serializer of ours writes: 4 spaces, its own key order, objects on one line
	const bus = 'if command -v node >/dev/null 2>&1; then node "$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs" stop; fi'
	const original = `{\n    "permissions": {"allow": ["Read(./**)"], "defaultMode": "default"},\n    "hooks": {"Stop": [{"hooks": [{"type": "command", "command": ${JSON.stringify(bus)}}]}]},\n    "model": "opus"\n}\n`
	writeFileSync(join(agent, ".claude", "settings.json"), original)
	return { d, env, agent, other, bare, bus, original, file: join(agent, ".claude", "settings.json") }
}
claim("install.merge", () => {
	const x = sandbox()
	try {
		const r = install(x.env, x.agent, "--name", "Chef", "--follow-ms", "20000", "--lockdown")
		const s = JSON.parse(readFileSync(x.file, "utf8"))
		const cmds = (e) => (s.hooks[e] || []).flatMap((g) => g.hooks.map((h) => h.command))
		const ro = JSON.parse(readFileSync(x.env.VOICE_ROSTER, "utf8"))
		return r.status === 0 && cmds("Stop").length === 2 && cmds("Stop")[0] === x.bus && /voice\/hooks\/event\.mjs"/.test(cmds("Stop")[1]) &&
			cmds("StopFailure").length === 1 && cmds("Notification").length === 1 && /session-start\.mjs" --name Chef --follow-ms 20000/.test(cmds("SessionStart")[0]) &&
			s.model === "opus" && s.permissions.defaultMode === "dontAsk" && s.permissions.deny.includes("Bash") && s.permissions.allow.filter((p) => p === "Read(./**)").length === 1 &&
			ro.Chef && ro.Chef.folder === x.agent && ro.Chef.followMs === 20000 || JSON.stringify({ r: r.stderr, s }).slice(0, 400)
	} finally { rmSync(x.d, { recursive: true, force: true }) }
})
claim("install.idempotent", () => {
	const x = sandbox()
	try {
		install(x.env, x.agent, "--name", "Chef", "--follow-ms", "20000", "--lockdown")
		const once = readFileSync(x.file, "utf8")
		install(x.env, x.agent, "--name", "Chef", "--follow-ms", "20000", "--lockdown")
		install(x.env, x.agent, "--name", "Chef", "--follow-ms", "20000", "--lockdown")
		const thrice = readFileSync(x.file, "utf8")
		const side = JSON.parse(readFileSync(join(x.agent, ".claude", "voice-install.json"), "utf8"))
		return once === thrice && side.before === x.original || JSON.stringify({ same: once === thrice, before: side.before === x.original, once: once.slice(0, 300), thrice: thrice.slice(0, 300) })
	} finally { rmSync(x.d, { recursive: true, force: true }) }
})
claim("install.remove", () => {
	const x = sandbox()
	try {
		install(x.env, x.agent, "--name", "Chef", "--follow-ms", "20000", "--lockdown")
		install(x.env, x.agent, "--name", "Chef", "--follow-ms", "5000")          // re-installed without the lockdown
		const rm = install(x.env, x.agent, "--remove")
		install(x.env, x.bare, "--name", "Work")                                   // a folder with no .claude at all
		install(x.env, x.bare, "--remove")
		const ro = JSON.parse(readFileSync(x.env.VOICE_ROSTER, "utf8"))
		return rm.status === 0 && readFileSync(x.file, "utf8") === x.original && !existsSync(join(x.agent, ".claude", "voice-install.json")) &&
			!existsSync(join(x.bare, ".claude")) && !Object.keys(ro).length || JSON.stringify({ out: rm.stdout, now: readFileSync(x.file, "utf8"), bare: existsSync(join(x.bare, ".claude")), ro })
	} finally { rmSync(x.d, { recursive: true, force: true }) }
})
claim("install.check", () => {
	const x = sandbox()
	try {
		const none = install(x.env, x.agent, "--check").status
		install(x.env, x.agent, "--name", "Chef", "--follow-ms", "20000")
		const c = install(x.env, x.agent, "--check"), j = JSON.parse(c.stdout)
		install(x.env, x.agent, "--remove")
		const after = install(x.env, x.agent, "--check").status
		return none === 1 && c.status === 0 && j.installed === true && j.name === "Chef" && after === 1 || JSON.stringify({ none, c: c.stdout, after })
	} finally { rmSync(x.d, { recursive: true, force: true }) }
})
// S6 (the leader's E2, measured on Claude Code 2.1.334): --lockdown says the trust dialog and its default; without it, nothing
claim("install.lockdown-warns", () => {
	const x = sandbox()
	try {
		const locked = install(x.env, x.agent, "--name", "Chef", "--lockdown").stdout, plain = install(x.env, x.other, "--name", "Work").stdout
		const warns = (o) => /trust dialog/.test(o) && /No, continue without these permissions/.test(o) && /hooks do not run until it is answered/.test(o)
		return warns(locked) && !warns(plain) && /is on the voice/.test(plain) || JSON.stringify({ locked, plain })
	} finally { rmSync(x.d, { recursive: true, force: true }) }
})
claim("install.names", () => {
	const x = sandbox()
	try {
		install(x.env, x.agent, "--name", "Chef")
		const twice = install(x.env, x.other, "--name", "chef"), word = install(x.env, x.other, "--name", "Oui"), ok = install(x.env, x.other, "--name", "Work")
		const ro = JSON.parse(readFileSync(x.env.VOICE_ROSTER, "utf8"))
		return twice.status !== 0 && word.status !== 0 && ok.status === 0 && Object.keys(ro).sort().join() === "Chef,Work" || JSON.stringify({ twice: twice.status, word: word.status, ok: ok.status, ro })
	} finally { rmSync(x.d, { recursive: true, force: true }) }
})
claim("death.heard", () => {
	// stop-post.sh with pactl and pw-play stood in for on PATH: a failure plays the sound on the headset; a clean stop, or the
	// headset gone (PipeWire fell back to the PC's speakers), plays nothing
	const d = mkdtempSync(join(tmpdir(), "voice-death-"))
	try {
		const bin = join(d, "bin"), log = join(d, "played")
		mkdirSync(bin); mkdirSync(join(d, "cache", "sounds"), { recursive: true }); writeFileSync(join(d, "cache", "sounds", "ecoute-arretee.wav"), "RIFF")
		writeFileSync(join(bin, "pactl"), `#!/bin/sh\nprintf '60\\t%s\\tPipeWire\\n' "$FAKE_SINK"\n`)
		writeFileSync(join(bin, "pw-play"), `#!/bin/sh\necho "$@" >> "${log}"\n`)
		chmodSync(join(bin, "pactl"), 0o755); chmodSync(join(bin, "pw-play"), 0o755)
		const run = (result, sink) => spawnSync("/bin/sh", [join(DIR, "stop-post.sh")], { env: { PATH: `${bin}:/usr/bin:/bin`, VOICE_CACHE: join(d, "cache"), VOICE_SINK: "headset", FAKE_SINK: sink, SERVICE_RESULT: result } })
		run("oom-kill", "headset"); const crash = existsSync(log) ? readFileSync(log, "utf8") : ""
		rmSync(log, { force: true }); run("success", "headset"); const clean = existsSync(log)
		rmSync(log, { force: true }); run("exit-code", "pc-speakers"); const room = existsSync(log)
		return /--target headset .*ecoute-arretee\.wav/.test(crash) && !clean && !room || JSON.stringify({ crash, clean, room })
	} finally { rmSync(d, { recursive: true, force: true }) }
})

console.log(failed ? `${failed} FAILED` : "all passed")
process.exit(failed ? 1 : 0)
