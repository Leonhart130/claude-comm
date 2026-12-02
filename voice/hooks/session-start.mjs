#!/usr/bin/env node
/**
 * Claude Toolbox VOICE - an agent's SessionStart hook: it tells the listener who this session is, and gives the agent the
 * `[vocal]` rule. Written into the agent's own `.claude/settings.json` by `voice/install.mjs`, beside any other hook:
 *
 *   node <toolbox>/voice/hooks/session-start.mjs --name Chef --follow-ms 20000
 *
 * `--name`: the voice name, the owner's word for this agent (DESIGN-voice.md: "le nom vocal est celui du propriétaire"),
 * from this settings file - never from what was heard. `--follow-ms`: this agent's follow-up window (F2.1: 0, off, unless
 * the install opted it in).
 *
 * STANDALONE: the agent's folder needs no bus. What the listener needs to find the window and prove it again before every
 * phrase (F10) is recorded HERE, in the tool's own state (<runtime>/reg/<pid>.json): the session's pid AND start tick, its
 * kitty window (KITTY_WINDOW_ID, KITTY_LISTEN_ON - this session's own environment), its transcript.
 * At EVERY start - startup, resume, `/clear`, a compaction - so the rule survives a `/clear` (F10), the transcript follows a
 * `/clear`, and a new pid after `/exit` + `claude --continue` registers itself. Exits 0 whatever happens.
 */
import { mkdirSync, writeFileSync, renameSync, readdirSync, readFileSync, unlinkSync } from "node:fs"
import { join } from "node:path"
import { sessionPid, startTimeOf } from "../../bin/session-registry.mjs"
import { runtimeDir } from "../lib.mjs"

// F9, F10, F2.4, F4, F8: what a reply to a voice must be. In French: it is the agent's language with the owner.
const RULE = [
	"Règle vocale (outil vocal de Claude Toolbox). Un message qui commence par `[vocal]` est une phrase du propriétaire, dite à voix haute",
	"loin de l'écran et transcrite par une machine : il ne voit pas l'écran, il entend ta réponse lue par une voix de synthèse.",
	"Pour ces messages : commence TOUJOURS par ce que tu as compris, en quelques mots (« Pour les pâtes : … ») - la transcription peut",
	"être fausse et c'est sa seule vérification. Puis des phrases courtes, une étape à la fois ; les quantités en toutes lettres",
	"(« deux cents grammes ») ; ni tableau, ni liste longue, ni code, ni lien, ni emoji. Ne finis pas chaque réponse par une question.",
	"N'utilise jamais AskUserQuestion ni le mode plan : il ne peut pas répondre à l'écran. Tu n'as pas d'horloge : si on te demande un",
	"minuteur, dis que tu ne peux pas en poser. Avant tout acte qu'on ne peut pas défaire, relis-lui ce que tu vas faire et attends",
	"qu'il redise ton nom et « oui ».",
].join(" ")

try {
	const args = process.argv.slice(2)
	const opt = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d }
	let payload = {}
	try { payload = JSON.parse(readFileSync(0, "utf8") || "{}") } catch {}
	const pid = sessionPid()
	const start = pid ? startTimeOf(pid) : null
	if (pid && start !== null) {
		const dir = join(runtimeDir(), "reg")
		mkdirSync(dir, { recursive: true, mode: 0o700 })
		const rec = { v: 1, pid, start, name: opt("--name", "Chef"), followMs: Math.max(0, Number(opt("--follow-ms", "0")) || 0),
			kittyWindow: process.env.KITTY_WINDOW_ID || null, kittySock: process.env.KITTY_LISTEN_ON || null,
			transcript: payload.transcript_path || null, source: payload.source || null, at: new Date().toISOString() }
		const p = join(dir, `${pid}.json`), tmp = `${p}.tmp-${process.pid}`
		writeFileSync(tmp, JSON.stringify(rec) + "\n", { mode: 0o600 })
		renameSync(tmp, p)
		// a dead session's registration names nobody: gone, so two of one name are two LIVE sessions
		for (const f of readdirSync(dir)) {
			const m = /^(\d+)\.json$/.exec(f)
			if (!m || Number(m[1]) === pid) continue
			let old = null
			try { old = JSON.parse(readFileSync(join(dir, f), "utf8")) } catch {}
			if (!old || startTimeOf(old.pid) !== old.start) try { unlinkSync(join(dir, f)) } catch {}
		}
	}
	process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: RULE } }) + "\n")
} catch {}
process.exit(0)
