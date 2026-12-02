/**
 * Claude Toolbox VOICE - the listener's decisions, as pure functions (no audio, no window, no clock of their own).
 *
 * Everything the listener DECIDES is here, so that each decision can be armed without a microphone: which phrase goes to
 * which agent (the name at the start, F12), the follow-up window and its bound (F2), the echo dropped (F8), the ONE Stop
 * read per phrase (F1), the reply's text as work's `derniere-reponse.mjs` assembles it (F1.2), the text made fit for the
 * ear, and the typing limits (F5). `DESIGN-voice.md` (its section "Ce que la revue du plan a changé" overrides the rest),
 * `exchange/WIP-voice-soiree.md` (tonight's cut).
 *
 * Nothing here logs, and nothing here keeps what it was given: the caller holds the owner's words in memory only (F13).
 */

// ── THE CONSTANTS, one place: each is a decision the owner can overrule by changing one line ──────────────────────────
export const LIMITS = Object.freeze({
	FOLLOW_MAX: 2,            // unnamed phrases in a row before the name is required again (F2.2)
	LEVEL_DROP_DB: 10,        // an unnamed phrase may be at most this much quieter than the named one that opened the exchange (F2.3) - NOT measured at the mic
	NO_SPEECH_MAX: 0.6,       // Whisper's own confidence, for an unnamed phrase (F2.3) - Whisper's default threshold, not measured here
	LOGPROB_MIN: -1.0,        // idem
	WAIT_MS: 60_000,          // a phrase while the agent is mid-turn waits at most this, then is dropped and said (F6)
	ECHO_MARGIN_MS: 800,      // listening resumes this long after the player exits (F8) - NOT measured: the dongle's drain is unknown
	ECHO_WINDOW_MS: 30_000,   // a phrase this soon after a reading is compared with it (F8)
	ECHO_RATIO: 0.8,          // ...and dropped when this share of its words is one run of the reply's
	ECHO_MIN_WORDS: 3,
	MAX_CHARS: 800,           // relay.mjs's limit: over it Claude Code shows "[Pasted text]" and the proof cannot see it (F5)
	PART_CHARS: 450,          // a long reply is read in parts of about this, then "Je continue ?"
	LONE_NAME_MS: 8_000,      // "Chef…" alone: the next phrase within this goes to Chef (F12)
	AWAIT_MS: 15 * 60_000,    // a reply not come within this is given up, and said - the LAST resort (V2-1: the sweep ends a wait sooner)
	IDLE_GRACE_MS: 3_000,     // the session seen idle this long, with no Stop for the phrase typed: its turn ended without one (V2-1)
	PARTS_ASK_MS: 20_000,     // « Je continue ? » unanswered this long: the reading ends (V2-2) - the chef's follow-up window
	MIC_SILENT_MS: 3_000,     // the capture should run and no PCM came for this long: said, and the capture restarted (V2-6)
	PLAYER_SLACK_MS: 5_000,   // a player still running this long past its sound's length is killed: one hung pw-play would stall
	TTS_MAX_MS: 60_000,       // every sound after it, the reading, and every phrase waiting for the reading (round 3)
	PREFIX: "[vocal] ",       // load-bearing (F5.5): out of Claude Code's `/`, `!`, `#` line modes, and inert in a shell
})

// Names that belong to agents NOT registered tonight: a phrase starting with one is never routed to anybody else (the
// owner's own example, "Work, où en es-tu ?", must be DROPPED, even inside Chef's follow-up window).
export const OTHER_NAMES = Object.freeze(["work", "toolbox"])
// What may stand before the name (F12, the spec: "an 'euh' before it tolerated"). Short on purpose: each word added is a
// sentence of the kitchen that may route.
export const FILLERS = Object.freeze(["euh", "heu", "hum", "hmm", "hm", "eh", "dis"])

/**
 * Where the listener and the chef's hooks meet: user-private tmpfs, emptied at logout (session-registry.mjs's property 2).
 *   reg/<pid>.json    a session that said who it is (hooks/session-start.mjs): { pid, start, name, follow, transcript }
 *   await/<pid>       EMPTY: the listener awaits this session's reply to a phrase it typed (the hook's one `stat`, F11)
 *   spool/*.json      what a hook drops for the listener: a file, never a pipe or a socket (F11)
 *   listening.json    the listener's pid, while it runs
 * VOICE_RUNTIME is a test seam, as CLAUDE_COMM_RUNTIME is the registry's.
 */
export function runtimeDir(env = process.env) {
	if (env.VOICE_RUNTIME) return env.VOICE_RUNTIME
	const uid = typeof process.getuid === "function" ? process.getuid() : "x"
	return `${env.XDG_RUNTIME_DIR || `/run/user/${uid}`}/claude-comm/voice`
}

/**
 * pw-play / pw-record pinned to ONE device by name (F3): never moved to another when it goes (`node.dont-reconnect`), never
 * started on the default when it is missing (`node.dont-fallback`: WirePlumber 0.5's linking/find-defined-target.lua destroys
 * such a stream with "defined target not found" - read in this machine's /usr/share/wireplumber, 12-02, S2 of review 1).
 * The room never hears a reply, the room's mic never feeds the STT. NOT run: no sound is played to test it.
 */
export const PIN = "{ node.dont-reconnect = true node.dont-fallback = true }"
export const playerArgv = (sink, rate) => ["pw-play", "--raw", "--rate", String(rate), "--channels", "1", "--format", "s16", "--target", sink, "-P", PIN, "-"]
export const captureArgv = (source) => ["pw-record", "--raw", "--rate", "16000", "--channels", "1", "--format", "s16", "--target", source, "-P", PIN, "-"]

/** Lower case, no accents, no punctuation, single spaces: how two transcriptions of one word are compared. */
export const norm = (s) => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
const words = (s) => norm(s).split(" ").filter(Boolean)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * Who is a phrase addressed to? { name, rest } when it starts with a registered name (after fillers), { other } when it
 * starts with a name kept for another agent, else {}. `rest` is the phrase after the name, as Whisper wrote it.
 */
export function addressOf(text, names, others = OTHER_NAMES) {
	const t = String(text || "").normalize("NFC")
	const lead = `^\\s*(?:(?:${FILLERS.map(esc).join("|")})(?![\\p{L}\\p{N}])[\\s,.!?…;:-]*)*`
	// a hyphen right after the name is part of a word, not a pause: "Chef-d'œuvre, ce gâteau." is nobody's (N5, review 1)
	const tail = `(?![\\p{L}\\p{N}\\-\u2010\u2011])[\\s,.!?…;:'"«»-]*(.*)$`
	for (const n of names) {
		// the name as written, accents and case free: Whisper wrote "Work ?" and "Chef," for the owner's two phrases (11-28)
		const m = new RegExp(lead + `(${esc(n)})` + tail, "isu").exec(t)
		if (m) return { name: n, rest: m[2].trim() }
	}
	const w = words(t).filter((x, i, a) => !(a.slice(0, i + 1).every((y) => FILLERS.includes(y))))
	if (w.length && others.includes(w[0])) return { other: w[0] }
	return {}
}

/** The longest run of `a`'s words found, in order and in one piece, in `b`. */
function longestRun(a, b) {
	let best = 0
	const prev = new Array(b.length + 1).fill(0)
	for (let i = 1; i <= a.length; i++) {
		let diag = 0
		for (let j = 1; j <= b.length; j++) {
			const keep = prev[j]
			prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : 0
			if (prev[j] > best) best = prev[j]
			diag = keep
		}
	}
	return best
}
/** Is this phrase the agent's own words coming back through the mic (F8)? One run of the reply holding most of it. */
export function isEcho(phrase, reply, { ratio = LIMITS.ECHO_RATIO, minWords = LIMITS.ECHO_MIN_WORDS } = {}) {
	const p = words(phrase), r = words(reply)
	if (p.length < minWords || !r.length) return false
	return longestRun(p, r) / p.length >= ratio
}

// Whisper's phrases for silence and noise, learned from subtitled video (N2, review 1: both passed the follow-up window).
// Never the owner's words when nobody is named; a NAMED phrase is never dropped for them. The WHOLE phrase must be one of
// them (review 2, V2-7): « Merci d'avoir regardé le four, et maintenant ? » is the owner's.
const SILENCE = ["sous titres? realises? par (la communaute d )?amara org", "sous titrage (st 501|st|societe radio canada)", "merci d avoir regarde( cette video)?", "abonnez vous( a la chaine)?"]
const SILENCE_RE = new RegExp(`^(?:${SILENCE.join("|")})$`)
export const silencePhrase = (t) => SILENCE_RE.test(norm(t))

const MORE = new Set(["oui", "la suite", "suite", "continue", "vas y", "oui continue", "oui vas y"])
const ENOUGH = new Set(["non", "stop", "arrete", "ca suffit", "non merci"])

/**
 * Where a phrase goes. Pure: `st` is the listener's state, read, never written; `now` is the phrase's end, in ms.
 *   st.names       registered voice names (tonight: ["Chef"])
 *   st.follow      { [name]: ms } - each agent's follow-up window, from its install (`--follow-ms`; F2.1: 0, off, by default;
 *                  20 000 for the chef, the owner's 11-28 choice)
 *   st.window      { agent, from, until } - the follow-up window, opened when a reading ends (never during it)
 *   st.run         { [name]: n } - unnamed phrases sent in a row, reset by a named one (F2.2)
 *   st.ref         { [name]: dB } - the level of the named phrase that opened the exchange (F2.3)
 *   st.lone        { agent, until } - a name said alone (F12)
 *   st.lastReply   { agent, text, endedAt } - the last reading, for the echo (F8)
 *   st.parts       { agent, left, asking } - parts of a long reply not read yet; `asking`: its « Je continue ? » is OPEN (heard,
 *                  no next part queued since)
 * Answers { act, agent?, text?, why }: act is send | ask | more | enough | drop.
 */
export function route(seg, st, now, L = LIMITS) {
	const text = String(seg.text || "").trim()
	if (!text) return { act: "drop", why: "empty" }
	const a = addressOf(text, st.names || [])
	const echoOf = (t) => st.lastReply && now - st.lastReply.endedAt <= L.ECHO_WINDOW_MS && isEcho(t, st.lastReply.text, { ratio: L.ECHO_RATIO, minWords: L.ECHO_MIN_WORDS })
	if (a.other) return { act: "drop", why: "another agent's name", closes: true }
	// a parts word acts on a reading ONLY while its « Je continue ? » is open (R4-1, review 4), in every branch below. Before
	// it - a phrase spoken while the agent worked, transcribed after its Stop - the owner has heard nothing of the reading:
	// the word is a phrase like any other, for the agent, typed after the reading (the mic is muted while a part plays, so a
	// real answer can only come after the part's end, which is when `asking` is set)
	const partsCmd = (agent, t) => st.parts && st.parts.agent === agent && st.parts.left > 0 && st.parts.asking ? (MORE.has(norm(t)) ? "more" : ENOUGH.has(norm(t)) ? "enough" : null) : null
	// an UNNAMED phrase must sound like the owner at the mic (F2.3): near the level of the phrase that named the agent, speech
	// by Whisper's own numbers, not one of Whisper's silence phrases. A follow-up, the phrase after a name said alone (N1) and a
	// parts answer (N3) all pass it - only the count is the follow-up's own. A named phrase does not need it.
	const unsure = (ref) => {
		if (typeof ref === "number" && !(seg.level_db >= ref - L.LEVEL_DROP_DB)) return "too far from the mic"
		if (!(seg.no_speech_prob <= L.NO_SPEECH_MAX) || !(seg.avg_logprob >= L.LOGPROB_MIN)) return "not confident it is speech"
		if (silencePhrase(text)) return "one of Whisper's silence phrases"
		return null
	}
	if (a.name) {
		if (echoOf(a.rest)) return { act: "drop", why: "echo of the last reply" }
		if (!a.rest) return { act: "ask", agent: a.name, why: "the name alone" }
		const c = partsCmd(a.name, a.rest)
		if (c) return { act: c, agent: a.name, why: "named" }
		return { act: "send", agent: a.name, text: a.rest, named: true, why: "named" }
	}
	if (st.lone && now <= st.lone.until) {
		// « Chef… oui » split by a pause at an open « Je continue ? »: the answer goes to the reading, never typed (R3-2, review 3)
		const lc = partsCmd(st.lone.agent, text)
		if (lc) return { act: lc, agent: st.lone.agent, why: "after the name said alone" }
		// measured against the lone name's own level (voice.mjs keeps it), else the exchange's
		const lu = unsure(typeof st.lone.level === "number" ? st.lone.level : (st.ref || {})[st.lone.agent])
		// `unclear`: the owner was asked « Oui ? » and is waiting - the drop is said, never silence (V2-4)
		if (lu) return { act: "drop", why: `after the name said alone: ${lu}`, unclear: true }
		if (echoOf(text)) return { act: "drop", why: "echo of the last reply" }
		return { act: "send", agent: st.lone.agent, text, named: true, why: "after the name said alone" }
	}
	const w = st.window
	if (!w || !st.follow || !st.follow[w.agent] || now < w.from || now > w.until) return { act: "drop", why: "not addressed" }
	const c = partsCmd(w.agent, text)
	const u = unsure((st.ref || {})[w.agent])
	if (c && u) return { act: "drop", why: `parts answer: ${u}` }
	if (c) return { act: c, agent: w.agent, why: "follow-up" }
	if (((st.run || {})[w.agent] || 0) >= L.FOLLOW_MAX) return { act: "drop", why: `follow-up: ${L.FOLLOW_MAX} unnamed phrases already, the name is required` }
	if (u) return { act: "drop", why: `follow-up: ${u}` }
	if (echoOf(text)) return { act: "drop", why: "echo of the last reply" }
	return { act: "send", agent: w.agent, text, named: false, why: "follow-up" }
}

/**
 * What never reaches a terminal from the owner's words (S1, review 1: each passed before): every C0 and C1 control and DEL
 * (\p{Cc}: Enter, Tab, Escape and its sequences - ESC [Z is Shift+Tab, which cycles the permission mode -, Ctrl-C, Ctrl-U,
 * NUL, CSI, NEL), the line and paragraph separators, the bidi overrides and isolates. `send-text --stdin` sends bytes as they
 * are. Whisper is the only source, so this is a guard, not a filter: the phrase is refused, and that is said (F5).
 */
export const UNTYPABLE = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u
/** The text typed, or why it cannot be (F5): one line, no control, no backslash, at most MAX_CHARS with its prefix. */
export function typedText(rest, L = LIMITS) {
	const t = L.PREFIX + String(rest).trim()
	if (UNTYPABLE.test(t)) return { ok: false, why: "control" }
	if (t.includes("\\")) return { ok: false, why: "backslash" }
	if (t.length > L.MAX_CHARS) return { ok: false, why: "too long" }
	return { ok: true, text: t }
}

// ── THE REPLY: work's `outils/derniere-reponse.mjs` (R790, 11-14), TAKEN, not rewritten (the review's F1.2) ───────────
// Its `morceaux` and its assembly, verbatim but for three things: it returns instead of writing a file; it does not test
// `entree.cwd !== ROOT` (identity by cwd, which this repo forbids, A13); and it hands back the row it started from, so the
// caller can ask F1's question - is that row exactly the text the listener typed?
// Its header: the turn's text chunks are cut by each tool call. On 11-13 at 23h43 the answer was followed by a tool call
// then a short line, and only that line was kept. Since 11-14: the last chunk, plus every earlier chunk of LONG or more.
const LONG = 400
export function morceaux(lignes) {
	const e = []
	for (const l of lignes) { try { e.push(JSON.parse(l)) } catch {} }
	// le dernier message de lui : un « user » dont le contenu est du texte, pas un résultat d'outil
	let debut = -1
	for (let i = e.length - 1; i >= 0; i--) {
		const m = e[i]
		if (m.type !== "user" || m.isMeta) continue
		const c = m.message?.content
		const texte = typeof c === "string" || (Array.isArray(c) && c.some((b) => b.type === "text") && !c.some((b) => b.type === "tool_result"))
		if (texte) { debut = i; break }
	}
	const segs = [[]]
	for (let i = debut + 1; i < e.length; i++) {
		const m = e[i]
		if (m.type !== "assistant") continue
		for (const b of m.message?.content || []) {
			if (b.type === "tool_use") { if (segs.at(-1).length) segs.push([]) }
			else if (b.type === "text" && b.text?.trim()) segs.at(-1).push(b.text.trim())
		}
	}
	const row = debut >= 0 ? e[debut] : null
	const c = row?.message?.content
	const prompt = row ? (typeof c === "string" ? c : c.filter((b) => b.type === "text").map((b) => b.text).join("")) : null
	return { prompt, segs: segs.map((x) => x.join("\n\n")).filter(Boolean) }
}
/** The reply's text, assembled as derniere-reponse.mjs does: `last_assistant_message` as the last chunk when it is there. */
export function assemble(lastMessage, segsIn) {
	let fin = typeof lastMessage === "string" ? lastMessage.trim() : ""
	let segs = segsIn || []
	if (!fin) fin = segs.at(-1) || ""
	if (!fin) return ""
	if (segs.at(-1) === fin) segs = segs.slice(0, -1)               // le transcript a déjà le dernier morceau
	return [...segs.filter((x) => x.length >= LONG && x !== fin), fin].join("\n\n")
}

/**
 * F1, exactly: is this hook event the ONE Stop to read for the phrase typed as `typed`? The first Stop with
 * `stop_hook_active` false whose turn's last real user row is exactly that text. Everything else - a doorbell's turn, a
 * mail continuation, a relay, the owner typing at the PC - is not read and opens no window.
 */
export function stopToRead(payload, typed, transcriptLines) {
	if (!payload || payload.hook_event_name !== "Stop") return { read: false, why: "not a Stop" }
	if (payload.stop_hook_active === true) return { read: false, why: "a continuation (stop_hook_active)" }
	if (typeof typed !== "string") return { read: false, why: "no phrase awaits a reply" }
	const m = morceaux(transcriptLines || [])
	if (m.prompt === null || m.prompt.trim() !== typed.trim()) return { read: false, why: "the turn's prompt is not the phrase typed" }
	const text = assemble(payload.last_assistant_message, m.segs)
	return { read: true, text }
}

// ── FOR THE EAR ───────────────────────────────────────────────────────────────────────────────────────────────────
/** Markdown, links, code and tables out; what is left is said. */
export function forTheEar(md) {
	let t = String(md || "")
	t = t.replace(/```[\s\S]*?(```|$)/g, " (du code, à l'écran.) ")
	t = t.split("\n").filter((l) => !/^\s*\|/.test(l) && !/^\s*[-=*_]{3,}\s*$/.test(l)).join("\n")
	t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
	t = t.replace(/<?https?:\/\/[^\s>)]+>?/g, "")
	t = t.replace(/`([^`]*)`/g, "$1")
	t = t.replace(/^\s{0,3}#{1,6}\s*(.*)$/gm, "$1.")
	t = t.replace(/^\s*(?:[-*+•]|\d+[.)])\s+(.*)$/gm, (_, x) => /[.!?:;…]$/.test(x.trim()) ? x : `${x}.`)
	t = t.replace(/(\*\*|__|\*|_|~~)(?=\S)([^*_~]+?)(?<=\S)\1/g, "$2")
	t = t.replace(/[→⇒]/g, ", ").replace(/≈|~(?=\s*\d)/g, "environ ").replace(/(\d)\s*°\s*C\b/g, "$1 degrés").replace(/°/g, " degrés")
		.replace(/(\d)\s*%/g, "$1 pour cent").replace(/&/g, " et ")
	t = t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
	t = t.replace(/[*#>|`]/g, " ")
	return t.replace(/\s*\n+\s*/g, " ").replace(/\s{2,}/g, " ").replace(/\s+([.,!?;:])/g, "$1").trim()
}
/** The text said in parts of about PART_CHARS, cut between sentences (a sentence longer than that is a part alone). */
export function parts(text, max = LIMITS.PART_CHARS) {
	const sentences = String(text).split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean)
	const out = []
	for (const s of sentences) {
		if (out.length && (out.at(-1) + " " + s).length <= max) out[out.length - 1] += " " + s
		else out.push(s)
	}
	return out
}
