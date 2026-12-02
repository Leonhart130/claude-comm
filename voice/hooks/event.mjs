#!/usr/bin/env node
/**
 * Claude Toolbox VOICE - the chef's Stop, StopFailure and Notification hook: it hands the turn's end to the listener.
 *
 *   node <toolbox>/voice/hooks/event.mjs        (the same line under "Stop", "StopFailure" and "Notification", by voice/install.mjs)
 *
 * F11, on the hottest path an agent has: it must never block and cost almost nothing when nobody listens.
 *   - ONE `stat` decides: `await/<pid>` exists only while the listener awaits this session's reply to a phrase it typed.
 *     Absent - the listener dead, or this turn not a voice turn - it exits at once, having read nothing.
 *   - The hand-off is a DROPPED FILE (tmp, then rename) - never a pipe or a socket, which would hang this turn's end when
 *     the listener is dead.
 *   - It decides nothing: which Stop is read (F1) is the listener's, which holds the typed text in memory only.
 * Exits 0 whatever happens: a broken voice must never break a session.
 */
import { existsSync, mkdirSync, writeFileSync, renameSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { sessionPid } from "../../bin/session-registry.mjs"
import { runtimeDir } from "../lib.mjs"

try {
	const pid = sessionPid()
	const rt = runtimeDir()
	if (pid && existsSync(join(rt, "await", String(pid)))) {
		const p = JSON.parse(readFileSync(0, "utf8") || "{}")
		const keep = { pid, at: Date.now(), hook_event_name: p.hook_event_name, stop_hook_active: p.stop_hook_active,
			transcript_path: p.transcript_path, last_assistant_message: p.last_assistant_message,
			notification_type: p.notification_type, message: p.message, error: p.error, error_details: p.error_details }
		// the transcript this session writes NOW (a second witness, as the bus registry's `refresh`): the typist reads it
		if (p.transcript_path) try {
			const rp = join(rt, "reg", `${pid}.json`), r = JSON.parse(readFileSync(rp, "utf8"))
			if (r.transcript !== p.transcript_path) { writeFileSync(`${rp}.tmp-${process.pid}`, JSON.stringify({ ...r, transcript: p.transcript_path }) + "\n", { mode: 0o600 }); renameSync(`${rp}.tmp-${process.pid}`, rp) }
		} catch {}
		const dir = join(rt, "spool")
		mkdirSync(dir, { recursive: true, mode: 0o700 })
		const f = join(dir, `${Date.now()}-${pid}-${process.pid}.json`)
		writeFileSync(`${f}.tmp`, JSON.stringify(keep), { mode: 0o600 })
		renameSync(`${f}.tmp`, f)
	}
} catch {}
process.exit(0)
