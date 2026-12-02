/**
 * Claude Toolbox VOICE - who is registered, read from the tool's OWN state: it never depends on the bus being installed
 * in the agent's folder (an agent may have no `.comm/` at all). Two sources, both written by this tool:
 *   - the ROSTER, ~/.config/claude-toolbox-voice/agents.json, written by `voice/install.mjs`: every voice name installed,
 *     running or not - so "Chef, …" with no Chef session running is answered "Chef n'est pas là", not dropped in silence;
 *   - the REGISTRATIONS, <runtime>/reg/<pid>.json, written by hooks/session-start.mjs at every start of a session: its pid
 *     AND start tick (a reused pid is nobody, session-registry.mjs's property 1), its kitty window, its transcript.
 * The bus's own primitives are used where they are primitives (`startTimeOf`, `sessionPid`: /proc only), never its registry.
 */
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { homedir } from "node:os"
import { startTimeOf } from "../bin/session-registry.mjs"
import { runtimeDir } from "./lib.mjs"

/** Every LIVE registration: its pid running, with the start tick it registered. */
export function registrations(rt = runtimeDir()) {
	const out = []
	let names = []
	try { names = readdirSync(join(rt, "reg")) } catch { return out }
	for (const f of names) {
		if (!/^\d+\.json$/.test(f)) continue
		try {
			const r = JSON.parse(readFileSync(join(rt, "reg", f), "utf8"))
			if (r && r.pid && startTimeOf(r.pid) === r.start) out.push(r)
		} catch {}
	}
	return out
}
/** The live registration of `pid`, or null. */
export const regOf = (pid, rt = runtimeDir()) => registrations(rt).find((r) => r.pid === pid) || null
/** wake.readTurn's `lookup`, from the tool's own registration (the transcript its SessionStart and Stop hooks saw). */
export const lookupOf = (rt = runtimeDir()) => (pid) => {
	const r = regOf(pid, rt)
	return r && r.transcript ? { ok: true, transcript: r.transcript } : { ok: false, why: `pid ${pid} has no live voice registration` }
}
export const rosterPath = (env = process.env) => env.VOICE_ROSTER || join(env.HOME || homedir(), ".config", "claude-toolbox-voice", "agents.json")
/** { <voice name>: { folder, followMs, … } } - {} when nothing is installed. */
export function roster(env = process.env) {
	try { const r = JSON.parse(readFileSync(rosterPath(env), "utf8")); return r && typeof r === "object" ? r : {} } catch { return {} }
}
