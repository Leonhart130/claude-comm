#!/usr/bin/env node
/**
 * Claude Toolbox VOICE - put an agent on the voice, or take it off. One command per agent; one listener for all of them.
 *
 *   node voice/install.mjs <agent-folder> --name Chef [--follow-ms 20000] [--lockdown]   install, or update (idempotent)
 *   node voice/install.mjs <agent-folder> --check                                          is it installed, and live?
 *   node voice/install.mjs <agent-folder> --remove                                         off again; the file as it was
 *   node voice/install.mjs --list                                                          every agent on the voice
 *
 * WHAT IT WRITES, in the agent's folder: `.claude/settings.json`, MERGED - the voice's four hooks (SessionStart, Stop,
 * StopFailure, Notification -> voice/hooks/*.mjs of THIS checkout, by absolute path) added beside whatever is there, any
 * earlier voice entry replaced by its exact form (install.mjs's own rule for the bus: per hook, never per group); and
 * `.claude/voice-install.json`, what this install added and the file as it was before, so `--remove` gives it back
 * byte for byte when nothing else changed it since. Outside the folder: the roster, ~/.config/claude-toolbox-voice/
 * agents.json (the listener's list of voice names). The agent needs no bus: everything the listener needs, the hooks record
 * in the tool's own state.
 *
 *   --name        the voice name, the OWNER's word for this agent (DESIGN-voice.md): short, unique, not a word the
 *                 listener reads as a command
 *   --follow-ms   its follow-up window after a reply is read: unnamed phrases go to it for that long (at most 2 in a row,
 *                 near the mic: F2). 0 - off - unless given; 20000 is the owner's choice for the chef (11-28)
 *   --lockdown    nothing dangerous within reach of a misheard phrase (F2.5, tonight's decision 8): `dontAsk` (anything
 *                 not allowed is refused WITHOUT a dialog - a dialog nobody sees stalls the turn, F3), allowed: web search,
 *                 web pages, reading its own folder (Read rules cover Glob and Grep); denied: shell, writing, editing,
 *                 sub-agents. For an agent that only talks (the chef) - never for one that works (Work).
 *
 * The agent's session must restart to load its hooks (`/exit`, then `claude --continue`, in the same window).
 * The folder's path stays on this machine: it is an argument, never written into this repository.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync, rmdirSync, readdirSync, renameSync } from "node:fs"
import { join, dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"
import { rosterPath, roster, registrations } from "./reg.mjs"
import { runtimeDir } from "./lib.mjs"

const VOICE = dirname(fileURLToPath(import.meta.url))
const ARGV = process.argv.slice(2)
const opt = (f) => { const i = ARGV.indexOf(f); return i >= 0 ? ARGV[i + 1] : undefined }
const die = (m, code = 2) => { console.error(`voice install: ${m}`); process.exit(code) }
const EVENTS = ["SessionStart", "Stop", "StopFailure", "Notification"]
const LOCK = { allow: ["WebSearch", "WebFetch", "Read(./**)"], deny: ["Bash", "Write", "Edit", "MultiEdit", "NotebookEdit", "Task", "Agent"] }
// words the listener reads as commands, or that start ordinary kitchen sentences: never a name (F12)
const RESERVED = new Set(["oui", "non", "stop", "suite", "la", "continue", "pause", "reprends", "qui", "euh", "dis", "ok", "merci", "arrete", "vas"])
const ours = (h) => /\/voice\/hooks\/(event|session-start)\.mjs"/.test(String((h && h.command) || ""))
const run = (script, args = "") => `if command -v node >/dev/null 2>&1; then node "${join(VOICE, "hooks", script)}"${args ? ` ${args}` : ""}; fi`
const readJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")) } catch { return null } }
const writeAtomic = (p, text) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(`${p}.tmp-${process.pid}`, text); renameSync(`${p}.tmp-${process.pid}`, p) }
const norm = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

if (ARGV.includes("--list")) {
	const r = roster(), live = registrations(runtimeDir())
	for (const [n, a] of Object.entries(r)) console.log(`${n}\tfollow ${a.followMs || 0} ms${a.lockdown ? "\tlockdown" : ""}\t${live.some((x) => x.name === n) ? "session live" : "no session"}\t${a.folder}`)
	if (!Object.keys(r).length) console.log("no agent on the voice")
	process.exit(0)
}
const folderArg = ARGV.find((a, i) => !a.startsWith("--") && !["--name", "--follow-ms"].includes(ARGV[i - 1]))
if (!folderArg) die("node voice/install.mjs <agent-folder> --name <Name> [--follow-ms 20000] [--lockdown] | --check | --remove | --list")
const folder = resolve(folderArg)
if (!existsSync(folder)) die(`${folder} does not exist`)
const claudeDir = join(folder, ".claude"), file = join(claudeDir, "settings.json"), side = join(claudeDir, "voice-install.json")

// ── STRIP: the settings without what the voice added ──────────────────────────────────────────────────────────────
function strip(s, rec) {
	const out = JSON.parse(JSON.stringify(s || {}))
	if (out.hooks) {
		for (const e of EVENTS) {
			if (!Array.isArray(out.hooks[e])) continue
			out.hooks[e] = out.hooks[e].map((g) => g && Array.isArray(g.hooks) && g.hooks.some(ours) ? { ...g, hooks: g.hooks.filter((h) => !ours(h)) } : g)
				.filter((g) => !(g && Array.isArray(g.hooks)) || g.hooks.length)
			if (!out.hooks[e].length && rec && !(rec.hadEvents || []).includes(e)) delete out.hooks[e]
		}
		if (!Object.keys(out.hooks).length && rec && !rec.hadHooks) delete out.hooks
	}
	if (rec && rec.added && out.permissions) {
		const p = out.permissions
		for (const k of ["allow", "deny"]) if (Array.isArray(p[k])) { p[k] = p[k].filter((x) => !rec.added[k].includes(x)); if (!p[k].length && !rec.added.had[k]) delete p[k] }
		if (rec.added.mode) { if (rec.added.mode.had) p.defaultMode = rec.added.mode.was; else delete p.defaultMode }
		if (!Object.keys(p).length && !rec.added.had.permissions) delete out.permissions
	}
	return out
}

if (ARGV.includes("--remove")) {
	const rec = readJson(side)
	const cur = existsSync(file) ? readJson(file) : null
	if (existsSync(file) && cur === null) die(`${file} is not JSON - nothing done`)
	const left = strip(cur, rec)
	const before = rec ? rec.before : undefined
	let how
	if (rec && before === null && !Object.keys(left).length) { try { unlinkSync(file) } catch {} how = "removed (there was none before)" }
	else if (rec && typeof before === "string" && isDeepStrictEqual(left, JSON.parse(before))) { writeAtomic(file, before); how = "given back byte for byte" }
	else if (cur) { writeAtomic(file, JSON.stringify(left, null, 2) + "\n"); how = rec ? "the voice's entries removed; the rest changed since the install and is kept" : "the voice's hooks removed (no install record)" }
	try { unlinkSync(side) } catch {}
	if (rec && !rec.hadClaudeDir) try { if (!readdirSync(claudeDir).length) rmdirSync(claudeDir) } catch {}
	const r = roster()
	const name = rec && rec.name || Object.keys(r).find((n) => r[n].folder === folder)
	if (name && r[name] && r[name].folder === folder) { delete r[name]; writeAtomic(rosterPath(), JSON.stringify(r, null, 2) + "\n") }
	console.log(`voice install: ${name || "?"} taken off the voice; ${file}: ${how || "untouched"}. Its session keeps the hooks it loaded until it restarts.`)
	process.exit(0)
}

if (ARGV.includes("--check")) {
	const s = readJson(file) || {}, rec = readJson(side)
	const cmds = (e) => ((s.hooks || {})[e] || []).flatMap((g) => (g && g.hooks) || []).filter(ours).map((h) => h.command)
	const hooks = Object.fromEntries(EVENTS.map((e) => [e, cmds(e).length]))
	const name = rec && rec.name, r = roster()
	const live = registrations(runtimeDir()).filter((x) => x.name === name)
	const listening = readJson(join(runtimeDir(), "listening.json"))
	const here = (c) => c.includes(`"${join(VOICE, "hooks")}/`)
	const ok = !!rec && EVENTS.every((e) => hooks[e] === 1) && EVENTS.every((e) => cmds(e).every(here)) && r[name] && r[name].folder === folder
	console.log(JSON.stringify({ installed: ok, name: name || null, followMs: rec ? rec.followMs : null, lockdown: rec ? rec.lockdown : null, hooks,
		hooksFromThisCheckout: EVENTS.every((e) => cmds(e).every(here)), inRoster: !!(name && r[name] && r[name].folder === folder),
		sessions: live.map((x) => ({ pid: x.pid, window: x.kittyWindow })), listener: listening ? `pid ${listening.pid}` : "not running" }, null, 1))
	process.exit(ok ? 0 : 1)
}

// ── INSTALL ───────────────────────────────────────────────────────────────────────────────────────────────────────
const name = opt("--name")
if (!name || !/^[\p{L}][\p{L}\p{N}-]{1,19}$/u.test(name)) die("--name <Name>: one word, 2 to 20 letters (the owner says it before every phrase)")
if (RESERVED.has(norm(name))) die(`'${name}' is a word the listener reads as a command or a filler - choose another name`)
const followMs = opt("--follow-ms") === undefined ? 0 : Number(opt("--follow-ms"))
if (!Number.isInteger(followMs) || followMs < 0 || followMs > 120_000) die("--follow-ms: 0 (off) to 120000")
const lockdown = ARGV.includes("--lockdown")
const r = roster()
const clash = Object.keys(r).find((n) => norm(n) === norm(name) && r[n].folder !== folder)
if (clash) die(`'${name}' is already the voice name of another agent (${r[clash].folder}) - two agents cannot share a name`)

const text = existsSync(file) ? readFileSync(file, "utf8") : null
let s = {}
if (text !== null) { try { s = JSON.parse(text) } catch (e) { die(`${file} is not JSON (${e.message}) - nothing done`) } }
const prev = readJson(side)
// what was there BEFORE the first install - kept across re-installs, so --remove gives back the owner's file, not ours
const base = prev ? { before: prev.before, hadClaudeDir: prev.hadClaudeDir, hadHooks: prev.hadHooks, hadEvents: prev.hadEvents }
	: { before: text, hadClaudeDir: existsSync(claudeDir), hadHooks: !!s.hooks, hadEvents: EVENTS.filter((e) => s.hooks && Array.isArray(s.hooks[e])) }
// a re-install starts from the file WITHOUT the previous install's additions (a lockdown dropped is dropped)
s = strip(s, prev)
s.hooks = s.hooks || {}
for (const [e, script, args] of [["SessionStart", "session-start.mjs", `--name ${name} --follow-ms ${followMs}`], ["Stop", "event.mjs"], ["StopFailure", "event.mjs"], ["Notification", "event.mjs"]])
	s.hooks[e] = [...(s.hooks[e] || []), { hooks: [{ type: "command", command: run(script, args) }] }]
let added = null
if (lockdown) {
	s.permissions = s.permissions || {}
	const p = s.permissions
	added = { allow: LOCK.allow.filter((x) => !(p.allow || []).includes(x)), deny: LOCK.deny.filter((x) => !(p.deny || []).includes(x)),
		had: { allow: Array.isArray(p.allow), deny: Array.isArray(p.deny), permissions: Object.keys(p).length > 0 || (prev && prev.added ? prev.added.had.permissions : false) },
		mode: { had: p.defaultMode !== undefined, was: p.defaultMode } }
	p.defaultMode = "dontAsk"
	p.allow = [...(p.allow || []), ...added.allow]
	p.deny = [...(p.deny || []), ...added.deny]
}
writeAtomic(file, JSON.stringify(s, null, 2) + "\n")
writeAtomic(side, JSON.stringify({ v: 1, name, followMs, lockdown, ...base, added, at: new Date().toISOString() }, null, 2) + "\n")
for (const n of Object.keys(r)) if (r[n].folder === folder) delete r[n]
r[name] = { folder, followMs, lockdown, at: new Date().toISOString() }
writeAtomic(rosterPath(), JSON.stringify(r, null, 2) + "\n")
console.log(`voice install: ${name} is on the voice - ${file} (${prev ? "updated" : "installed"}; follow-up ${followMs ? `${followMs / 1000} s` : "off"}${lockdown ? "; locked down" : ""}).\n` +
	`  Its session must restart to load the hooks: /exit, then claude --continue, in the same window.` +
	// S6 (the leader measured it on Claude Code 2.1.334, 12-02): the permissions this writes are put to the owner first
	(lockdown ? `\n  --lockdown: at that start Claude Code shows a trust dialog ("This folder pre-approves ${LOCK.allow.length} tool permissions") whose\n` +
		`  DEFAULT is "No, continue without these permissions". Its hooks do not run until it is answered, at the PC.` : ""))
