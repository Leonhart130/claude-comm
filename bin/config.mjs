#!/usr/bin/env node
/**
 * Claude Toolbox CONFIG — what a key of .comm/config.json may hold, written in ONE place: each tool's refusals, and what is
 * said at the start, by the installer and by boot, come from here.
 *
 * NOT imported by the bus, which has no room (A22): what comm.mjs needs at each send, `teamFaults` and loadConfig's own
 * refusal, stays there. Nor by anything the hook stub loads at a tool call.
 */
import { join } from "node:path"
import { teams } from "./comm.mjs"

const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k)
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v)

// THE TIER's two rules: launch.mjs's flags and a "reopen" entry are judged by the same ones. A57.
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"]   // `claude --help`, 2026-09-13
export const MODEL_RE = /^(opus|sonnet|haiku|fable|claude-[a-z0-9][a-z0-9.-]*)(\[1m\])?$/

// ── "caps" ──
const CAP_KEYS = ["working", "availableMb", "windows"]
export function capFaults(cfg) {
	const c = cfg && cfg.caps
	if (c === undefined) return []
	if (!c || typeof c !== "object" || Array.isArray(c)) return ['"caps" is not an object']
	const out = Object.keys(c).filter((k) => !CAP_KEYS.includes(k)).map((k) => `"caps" has ${JSON.stringify(k)}: only ${CAP_KEYS.join(", ")} are read, and a misspelt one would launch without it`)
	for (const k of CAP_KEYS) if (own(c, k) && !(Number.isFinite(c[k]) && c[k] > 0)) out.push(`"caps" "${k}" must be a number above 0, it is ${JSON.stringify(c[k])}`)
	return out
}

// ── "reopen", "reopenTiming" ──
const REOPEN_TIMES = ["startMs", "settleMs", "retryMs", "tellMs", "lockMs"]
/** A typo in the timing changes a delay, not who opens: its default holds, so it is said and refuses nobody. */
export function timingFaults(cfg) {
	const tm = cfg && cfg.reopenTiming
	if (tm === undefined) return []
	if (!tm || typeof tm !== "object" || Array.isArray(tm)) return ['"reopenTiming" is not an object']
	return Object.entries(tm).filter(([k, v]) => !REOPEN_TIMES.includes(k) || !(Number.isFinite(v) && v >= 0)).map(([k]) => `"reopenTiming" "${k}": only ${REOPEN_TIMES.join(", ")} are read, each a number of ms`)
}
/** Why this declaration cannot open `agent`, or nothing. A misspelt one found at night is a Monday lost, so it is also said at every start. */
export function reopenFaults(cfg, only = null) {
	const r = cfg && cfg.reopen
	if (r === undefined) return []
	if (!r || typeof r !== "object" || Array.isArray(r)) return ['"reopen" is not an object']
	const out = []
	// NO BOUND, NO REOPENING: one night's mail could open every chief at once. `working` alone does not bound it: an idle chief keeps its memory.
	const c = cfg.caps
	if (!c || typeof c !== "object" || !(own(c, "windows") || own(c, "availableMb"))) out.push(`"reopen" needs "caps" with "windows" or "availableMb": without a bound, one night's mail could fill the machine`)
	// `only`: a typo in one entry costs that agent, not the Monday of the others
	for (const [a, d] of Object.entries(r).filter(([k]) => only === null || k === only)) {
		const at = `"reopen" "${a}"`
		if (!own(cfg.agents, a)) { out.push(`${at}: not on the roster`); continue }
		if (!d || typeof d !== "object" || Array.isArray(d)) { out.push(`${at} is not {"model", "effort", "say"}`); continue }
		const extra = Object.keys(d).filter((k) => !["model", "effort", "say", "gatherMs", "now"].includes(k))
		if (extra.length) out.push(`${at} has ${extra.map((k) => JSON.stringify(k)).join(", ")}: only "model", "effort", "say", "gatherMs" and "now" are read`)
		if (typeof d.model !== "string" || !MODEL_RE.test(d.model)) out.push(`${at} "model" is not a model name: ${JSON.stringify(d.model)}`)
		if (!EFFORTS.includes(d.effort)) out.push(`${at} "effort" is not ${EFFORTS.join(" | ")}: ${JSON.stringify(d.effort)}`)
		if (typeof d.say !== "string" || !d.say.trim() || d.say.startsWith("-") || /[\0-\x1f]/.test(d.say)) out.push(`${at} "say" must be one line of text not beginning with "-" (claude would read it as a flag)`)
	}
	return out
}
// THE GATHER (FINDINGS.md#reopen-gather): "gatherMs" holds a reopening until the OLDEST mail that asks has that age; a kind in "now"
// (default ["blocked"]) opens at once and takes the rest with it. A typo changes a delay, not who opens: said, and it refuses nobody.
// UNDER A USAGE THRESHOLD a reopening needs a reading under 30 min old, so 20 min at most there. An hour at most otherwise, in whole
// ms: a zero too many held mail 3 h in silence. comm.mjs's send line copies these two tests (A22 has no room to share one): A132.
const ASKING = ["nudge", "done", "blocked"], GATHER_MAX_UNDER_USAGE = 20 * 60_000, GATHER_MAX = 60 * 60_000
// usage.mjs's thresholdsFor, RE-DERIVED: imported, it broke launch.mjs in every bus copied file by file without usage.mjs. A132 holds them alike.
const thresholded = (u, a) => !!u && typeof u === "object" && ["week", "session"].some((k) => Number.isFinite(((u.agents && typeof u.agents === "object" && u.agents[a]) || {})[k]) || Number.isFinite(u[k]))
export function gatherOf(cfg, agent) {
	const d = cfg && cfg.reopen && typeof cfg.reopen === "object" && own(cfg.reopen, agent) ? cfg.reopen[agent] : null
	const at = `"reopen" "${agent}"`, said = []
	let ms = 0, now = ["blocked"]
	if (d && typeof d === "object" && own(d, "gatherMs")) {
		if (Number.isInteger(d.gatherMs) && d.gatherMs >= 0 && d.gatherMs <= GATHER_MAX) ms = d.gatherMs
		else said.push(`${at} "gatherMs" must be a whole number of ms up to ${GATHER_MAX} (1 h), it is ${JSON.stringify(d.gatherMs)}: it opens at once`)
	}
	// a bad entry drops itself, not the good ones beside it
	if (d && typeof d === "object" && own(d, "now")) {
		const bad = Array.isArray(d.now) ? d.now.filter((k) => !ASKING.includes(k)) : null
		// ...and a list a typo EMPTIED is the default's, not none: ["Blocked"] gathered a blocked for the whole gather. [] stays [].
		const good = bad ? d.now.filter((k) => ASKING.includes(k)) : null, emptied = !!bad && bad.length > 0 && !good.length
		if (bad && bad.length) said.push(`${at} "now" holds ${bad.map((k) => JSON.stringify(k)).join(", ")}, which ${bad.length > 1 ? "are" : "is"} not ${ASKING.map((k) => JSON.stringify(k)).join(", ")}: dropped, ${emptied ? 'and with none left ["blocked"] holds' : "the rest holds"}`)
		if (bad && !emptied) now = good
		if (!bad) said.push(`${at} "now" must be a list of ${ASKING.map((k) => JSON.stringify(k)).join(", ")}, it is ${JSON.stringify(d.now)}: ["blocked"] holds`)
	}
	const usage = thresholded(cfg.usage, agent)
	if (ms > GATHER_MAX_UNDER_USAGE && usage) {
		said.push(`${at} "gatherMs" is ${Math.round(ms / 60_000)} min and '${agent}' has a usage threshold: a reopening needs a reading under 30 min old, so it gathers ${GATHER_MAX_UNDER_USAGE / 60_000} min at most, and ends before the reading is that old`)
		ms = GATHER_MAX_UNDER_USAGE
	}
	return { ms, now, said, usage }
}
export const gatherFaults = (cfg) => cfg && cfg.reopen && typeof cfg.reopen === "object" && !Array.isArray(cfg.reopen) ? Object.keys(cfg.reopen).flatMap((a) => gatherOf(cfg, a).said) : []

// ── "usage" ──
/**
 * A threshold that refuses and cannot be read would open the window in silence, as a misspelt cap would. And one no session here feeds refuses for want of a reading: said, not discovered.
 * `only`: what stops THIS agent, as reopenFaults. A typo in another's entry costs that agent; a retired name on the list costs nobody, and is only said.
 */
const USAGE_KEYS = ["week", "session", "agents", "statusLine", "refuse"], USAGE_WINDOWS = ["week", "session"]
export function usageFaults(cfg, only = null) {
	const u = cfg && cfg.usage
	if (u === undefined) return []
	if (!u || typeof u !== "object" || Array.isArray(u)) return ['"usage" is not an object']
	const out = Object.keys(u).filter((k) => !USAGE_KEYS.includes(k)).map((k) => `"usage" has ${JSON.stringify(k)}: only ${USAGE_KEYS.join(", ")} are read`)
	let any = false
	const windows = (where, o, mine = true) => { for (const k of USAGE_WINDOWS) if (own(o, k)) { if (Number.isFinite(o[k])) any = true; else if (mine) out.push(`${where} "${k}" must be a number, it is ${JSON.stringify(o[k])}`) } }
	windows('"usage"', u)
	if (own(u, "agents")) {
		if (!u.agents || typeof u.agents !== "object" || Array.isArray(u.agents)) out.push('"usage" "agents" is not an object')
		else for (const [a, o] of Object.entries(u.agents)) {
			const mine = only === null || a === only
			if (!own(cfg.agents, a)) { if (only === null) out.push(`"usage" "agents" names '${a}', who is not on this project's roster`) }
			else if (!o || typeof o !== "object" || Array.isArray(o)) { if (mine) out.push(`"usage" "agents" "${a}" is not an object`) }
			else {
				if (mine) out.push(...Object.keys(o).filter((k) => !USAGE_WINDOWS.includes(k)).map((k) => `"usage" "agents" "${a}" has ${JSON.stringify(k)}: only ${USAGE_WINDOWS.join(", ")} are read`))
				windows(`"usage" "agents" "${a}"`, o, mine)
			}
		}
	}
	if (own(u, "refuse") && typeof u.refuse !== "boolean") out.push(`"usage" "refuse" must be true or false, it is ${JSON.stringify(u.refuse)}`)
	if (u.refuse === true && !any) out.push('"usage" "refuse" with no threshold refuses nothing')
	if (any && u.statusLine !== true && (u.refuse === true || cfg.reopen)) out.push(`"usage" has thresholds that refuse and no "statusLine": true: no session here writes a reading, so they refuse for want of one`)
	return out
}

/** What is wrong with this project's "caps", "reopen" and "usage", for the start message, the installer and boot. */
export const configFaults = (cfg) => [...capFaults(cfg), ...reopenFaults(cfg), ...timingFaults(cfg), ...gatherFaults(cfg), ...usageFaults(cfg)]

// ── "relay" "<agent>" "handoff" (relay-guard.mjs, its header) ──
const HANDOFF_KEYS = ["file", "has", "first", "written", "committed", "clean", "how"]
/** The faults of a declaration, [] when it can be checked. */
export function handoffFaults(d) {
	if (!d || typeof d !== "object" || Array.isArray(d)) return [`"handoff" must be an object such as {"file": "notes/BOARD.md"}`]
	const f = [], rx = (k, v) => { if (typeof v !== "string" || !v) return f.push(`"${k}" must be a non-empty regex string`); try { new RegExp(v, "m") } catch (e) { f.push(`"${k}" is not a regex: ${e.message}`) } }
	for (const k of Object.keys(d)) if (!HANDOFF_KEYS.includes(k)) f.push(`unknown key "${k}" (known: ${HANDOFF_KEYS.join(", ")})`)
	if (typeof d.file !== "string" || !d.file.trim()) f.push(`"file" is required: the handoff's path, from the agent's folder`)
	if ("has" in d) rx("has", d.has)
	if ("first" in d) {
		if (!d.first || typeof d.first !== "object" || Array.isArray(d.first)) f.push(`"first" must be {"of": "<regex>", "is": "<regex>"}`)
		else { for (const k of Object.keys(d.first)) if (k !== "of" && k !== "is") f.push(`unknown key "first.${k}" (known: of, is)`); rx("first.of", d.first.of); rx("first.is", d.first.is) }
	}
	for (const k of ["written", "committed"]) if (k in d && !(Number.isFinite(d[k]) && d[k] > 0)) f.push(`"${k}" must be a number of minutes above 0`)
	if ("clean" in d && !(Array.isArray(d.clean) && d.clean.length && d.clean.every((p) => typeof p === "string" && p.trim())))
		f.push(`"clean" must be a list of git paths, such as ["notes", "CLAUDE.md"]`)
	if ("how" in d && (typeof d.how !== "string" || !d.how.trim() || /[\r\n]/.test(d.how) || d.how.length > 200)) f.push(`"how" must be one line of at most 200 characters`)
	return f
}

// ── "launch" ──
// THE AGENT'S OWN LAUNCH (A106, FINDINGS.md#launch-extra): `--channels` and its like, and variables, from config.json alone. Against
// MISTAKES, plus one line of policy: a launcher an agent can run never widens permissions. Anything else passes: a guard, not a sandbox.
const OWN_ARGS = ["--model", "--effort", "-p", "--print"]
const WIDENS = ["--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "--permission-mode"]
/** Why `agent`'s "launch" entry cannot be used, in launch.mjs's order (it says the first), or nothing. */
export function launchFaults(cfg, agent) {
	const extra = (cfg.launch && typeof cfg.launch === "object" ? cfg.launch[agent] : undefined) ?? null
	if (extra === null) return []
	const where = `.comm/config.json "launch" "${agent}"`
	if (typeof extra !== "object" || Array.isArray(extra)) return [`${where} is not an object — REFUSING. Write: "${agent}": {"args": [...], "env": {...}}`]
	const out = []
	const unknown = Object.keys(extra).filter((k) => k !== "args" && k !== "env")
	if (unknown.length) out.push(`${where} has ${unknown.map((k) => JSON.stringify(k)).join(", ")} — REFUSING: only "args" and "env" are read, and a misspelt key would launch without it.`)
	const a = extra.args ?? []
	if (!Array.isArray(a) || a.some((x) => typeof x !== "string" || x === "")) out.push(`${where} "args" must be a list of non-empty strings — REFUSING. It is ${JSON.stringify(a)}.`)
	else {
		const named = (list) => a.filter((x) => list.includes(x.split("=")[0]))
		if (named(OWN_ARGS).length) out.push(`${where} "args" holds ${named(OWN_ARGS).join(", ")} — REFUSING: the model and the effort are chosen for each TASK, on the command line, and a launch is interactive.`)
		if (named(WIDENS).length) out.push(`${where} "args" holds ${named(WIDENS).join(", ")} — REFUSING: a launcher an agent can run never widens permissions. They are set where the owner sets them: ${join(cfg.agents[agent], ".claude", "settings.json")}.`)
	}
	const e = extra.env ?? {}
	if (typeof e !== "object" || e === null || Array.isArray(e)) out.push(`${where} "env" must be an object of names to strings — REFUSING.`)
	else for (const [k, v] of Object.entries(e)) {
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) out.push(`${where} "env" name ${JSON.stringify(k)} is not a variable name — REFUSING.`)
		else if (k === "PATH" || k.startsWith("CLAUDE_COMM_")) out.push(`${where} "env" sets ${k} — REFUSING: this launcher builds it (PATH is how the child's hooks find node, CLAUDE_COMM_AGENT is its name).`)
		else if (typeof v !== "string" || /[\0\n\r]/.test(v)) out.push(`${where} "env" ${k} must be a string on one line — REFUSING.`)
	}
	return out
}

// ── "watch" (watch.mjs, its header) ──
const WATCH_KEYS = ["tasks", "stuckMin", "leave", "memoryMb", "unreadMin", "letters", "repeatMin", "keepAliveS", "note"]
const WATCH_NUMS = ["stuckMin", "memoryMb", "unreadMin", "repeatMin", "keepAliveS"]
/** The faults of cfg.watch, each one sentence; [] when it can be run. An agent named in "leave" must be on cfg.agents. */
export function watchFaults(cfg) {
	const w = cfg && cfg.watch
	if (w === undefined) return ['.comm/config.json has no "watch"']
	if (!isObj(w)) return ['"watch" is not an object']
	const out = Object.keys(w).filter((k) => !WATCH_KEYS.includes(k)).map((k) => `"watch" has ${JSON.stringify(k)}: only ${WATCH_KEYS.join(", ")} are read, and a misspelt one would watch without it`)
	for (const k of WATCH_NUMS) if (own(w, k) && !(typeof w[k] === "number" && Number.isFinite(w[k]) && w[k] > 0)) out.push(`"watch" "${k}" must be a number above 0, it is ${JSON.stringify(w[k])}`)
	if (own(w, "tasks") && !(typeof w.tasks === "string" && w.tasks.trim())) out.push(`"watch" "tasks" must be a path, it is ${JSON.stringify(w.tasks)}`)
	if (own(w, "note") && typeof w.note !== "string") out.push(`"watch" "note" must be text, it is ${JSON.stringify(w.note)}`)
	// a request is recorded only in a project with "teams" (comm.mjs `send`), and a faulty "teams" is no teams: stuckMin would be accepted and its requests never seen (as "reopen" needs "caps")
	if (own(w, "stuckMin") && !teams(cfg)) out.push(`"watch" "stuckMin" needs a valid "teams": an open request is recorded only in a project with teams, and a faulty "teams" is no teams, so a request could never be seen`)
	if (own(w, "letters")) {
		if (!Array.isArray(w.letters) || !w.letters.length || !w.letters.every((f) => typeof f === "string" && f.trim())) out.push(`"watch" "letters" must be a list of folders (from the project root, or absolute), it is ${JSON.stringify(w.letters)}`)
		else if (!own(w, "unreadMin")) out.push('"watch" "letters" needs "unreadMin": a letter is said once it is older than that')
	}
	if (own(w, "leave")) {
		if (!isObj(w.leave)) out.push('"watch" "leave" must be an object {"<agent>": "YYYY-MM-DD"}')
		else for (const [a, d] of Object.entries(w.leave)) {
			if (!own(cfg.agents, a)) out.push(`"watch" "leave" names '${a}', who is not on the roster (${Object.keys(cfg.agents || {}).join(", ")})`)
			const m = typeof d === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(d), t = m && new Date(+m[1], +m[2] - 1, +m[3])
			if (!m || t.getFullYear() !== +m[1] || t.getMonth() !== +m[2] - 1 || t.getDate() !== +m[3]) out.push(`"watch" "leave" '${a}': ${JSON.stringify(d)} is not a day YYYY-MM-DD`)
		}
	}
	return out
}
