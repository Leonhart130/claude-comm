// A fake Claude Code session for the voice tool's bench (test/attack.mjs's relayFake pattern): run by a symlink named
// `claude` to node, so sessionPid() and wake's resolveWindow find it as a real session's process. It DRAWS the input box
// as Claude Code does, records every byte typed into it, writes its transcript as Claude Code does (a user row at Enter,
// the reply, a closed turn), and runs the chef's voice hooks with the payloads Claude Code gives them (Stop, StopFailure,
// Notification, SessionStart) - as its own children, so the hooks find it as their session. One scenario per argv[2].
const fs = require("fs"), { spawnSync } = require("child_process")
const c = JSON.parse(fs.readFileSync(process.argv[2], "utf8"))
const ts = () => new Date().toISOString()
const row = (r) => fs.appendFileSync(c.tx, JSON.stringify({ timestamp: ts(), sessionId: "fake", ...r }) + "\n")
const user = (content, extra = {}) => row({ type: "user", message: { role: "user", content }, ...extra })
const asst = (text, stop = "end_turn", extra = {}) => row({ type: "assistant", message: { role: "assistant", model: "claude-fake", stop_reason: stop, content: [{ type: "text", text }] }, ...extra })
const closed = () => row({ type: "system", subtype: "turn_duration", durationMs: 1 })
const hook = (argv, payload) => {
	const t0 = Date.now()
	const r = spawnSync(argv[0], argv.slice(1), { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, ...c.env }, timeout: 10000 })
	fs.appendFileSync(c.keys + ".hooks", JSON.stringify({ at: Date.now(), event: payload.hook_event_name, status: r.status, ms: Date.now() - t0 }) + "\n")
	return r
}
const base = () => ({ session_id: "fake", transcript_path: c.tx, cwd: process.cwd() })

fs.writeFileSync(c.tx, "")
// a bus registry entry only when a scenario asks for one: the voice must not need it (the chef's folder has no bus)
if (c.regDir) {
	const st = fs.readFileSync("/proc/self/stat", "utf8"), start = Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[19])
	fs.mkdirSync(c.regDir, { recursive: true })
	fs.writeFileSync(`${c.regDir}/${process.pid}.json`, JSON.stringify({ v: 1, pid: process.pid, start, boot: c.boot, transcript: c.tx, agent: "chef", source: "startup", at: ts() }))
}
fs.writeFileSync(c.keys, "")
// the voice's SessionStart hook: its registration, and what it prints is what the agent is given
const ss = hook(c.hookStart, { ...base(), hook_event_name: "SessionStart", source: "startup" })
fs.writeFileSync(c.keys + ".sessionstart", ss.stdout || "")
if (c.busyAtStart) { user("une tâche longue, tapée au clavier"); if (c.busyAtStart < 1e8) setTimeout(() => { asst("Fini."); closed() }, c.busyAtStart) }

const RULE = "─".repeat(60)
let line = c.draft || "", dialog = false
const draw = () => process.stdout.write("\x1b[2J\x1b[H" + (dialog
	? " Do you want to proceed?\r\n ❯ 1. Yes\r\n   2. No\r\n\r\n Esc to cancel\r\n"
	: "\r\n\r\n" + RULE + "\r\n❯ " + (line || "\x1b[2mTry \"fake\"\x1b[22m") + "\r\n" + RULE + "\r\n  ⏵⏵ fake session\r\n"))
draw()
if (process.stdin.setRawMode) process.stdin.setRawMode(true)

function answer(prompt) {
	const s = (c.script || []).find((x) => new RegExp(x.match, "i").test(prompt)) || { reply: "D'accord." }
	setTimeout(() => {
		const stop = (last, active = false) => hook(c.hookEvent, { ...base(), hook_event_name: "Stop", stop_hook_active: active, last_assistant_message: last })
		if (s.mode === "failure") {
			asst("API Error: Rate limit reached", "stop_sequence", { isApiErrorMessage: true })
			hook(c.hookEvent, { ...base(), hook_event_name: "StopFailure", error: "rate_limit", last_assistant_message: "API Error: Rate limit reached" })
			return
		}
		if (s.mode === "interrupt") {
			// Esc at the PC (or "No" to a permission): the turn ends with this row and NO Stop hook (round 3, V2-1)
			user([{ type: "text", text: "[Request interrupted by user]" }])
			return
		}
		if (s.mode === "notify") {
			hook(c.hookEvent, { ...base(), hook_event_name: "Notification", notification_type: "permission_prompt", message: "Claude needs your permission to use Bash" })
			dialog = true; draw()
			return
		}
		if (s.mode === "toolsplit") {
			asst(s.reply, "tool_use")
			row({ type: "assistant", message: { role: "assistant", model: "claude-fake", stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "WebSearch", input: {} }] } })
			user([{ type: "tool_result", tool_use_id: "t1", content: "résultats" }])
			asst(s.tail)
			stop(s.tail)
			closed()
			return
		}
		if (s.mode === "otherFirst") {
			// the owner typed at the PC too, queued into this turn: its last real prompt is not the phrase typed
			user("Message tapé au clavier pendant ce temps")
			asst(s.reply)
			stop(s.reply)
			closed()
			return
		}
		asst(s.reply)
		stop(s.reply)
		if (s.mode === "block") {
			// the bus blocked that Stop for mail: the model answers the mail, and the Stop fires again, stop_hook_active
			user("Stop hook feedback: mail is waiting", { isMeta: true })
			asst(s.continuation)
			stop(s.continuation, true)
		}
		closed()
	}, s.busyMs || 300)
}

process.stdin.on("data", (d) => {
	fs.appendFileSync(c.keys, d)
	fs.appendFileSync(c.keys + ".times", JSON.stringify({ at: Date.now(), n: d.length, cr: d.includes(13) }) + "\n")
	for (const ch of d.toString()) {
		if (dialog) continue
		if (ch === "\x15") { line = line.slice(0, Math.max(0, line.length - 60)); draw(); continue }
		if (ch === "\x01" || ch === "\x05") continue
		if (ch !== "\r") { line += ch; draw(); continue }
		const sub = line
		line = ""
		draw()
		if (!sub) continue
		user(sub)
		answer(sub)
	}
})
const t = setInterval(() => { if (fs.existsSync(c.keys + ".quit")) { clearInterval(t); process.exit(0) } }, 100)
setTimeout(() => process.exit(0), c.lifeMs || 300000)
