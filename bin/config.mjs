#!/usr/bin/env node
/**
 * Claude Toolbox CONFIG — what a key of .comm/config.json may hold, written in ONE place: what launch, reopen, relay and watch
 * refuse, and what is said at the start, by the installer and by boot, come from here. After a hand edit of the file, run it.
 *
 *   node .comm/bin/config.mjs                   every fault of this project's config, one a line, then their number
 *   node .comm/bin/config.mjs --file <path>     the same for that file
 *
 * A line that ends in [launch refuses] (or relay, reopen, watch) stops that tool until it is repaired; any other is only said.
 * Exit 0: no fault. 1: faults. 2: the file cannot be read, or a bad call. It changes nothing.
 *
 *   .comm/config.json  "program": {"*": "codex", "<agent>": "claude"}   which program each agent runs; no key = "claude".
 *                      For a Codex agent, launch.mjs, reopen.mjs and relay.mjs refuse. The wake.mjs tool types
 *                      nothing into its window and no usage or relay threshold judges it. A value nobody can read stops launch,
 *                      reopen, relay and wake's typing, and no RELAY SOON and no RELAY DUE is said while it cannot be read.
 *   .comm/config.json  "codex": {"*": {"effort": "high"}, "<agent>": {"model": "..."}}   what a Codex window is opened with
 *                      by default. Without this key Codex uses its own settings. The installed tools are in
 *                      ~/.local/share/claude-toolbox/codex/current/ (open.sh, close.sh, bus.sh and README.md).
 *
 * NOT imported by the bus, which has no room (A22), nor by anything the hook stub loads at a tool call. So what those need stays
 * with them: comm.mjs's `teamFaults` and loadConfig's own refusal ("agents"), and how relay-due.mjs reads "at", wake.mjs "box",
 * "notify" and "freshRestart". The rows below say what these do with a bad value: whoever changes one changes the other.
 */
import { readFileSync, realpathSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { teams, teamFaults, findRoot, loadConfig } from "./comm.mjs"
import { PROGRAMS, programFor } from "./session-registry.mjs"

const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k)
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v)
// THESE SENTENCES REACH EVERY AGENT'S CONTEXT, and a config holds tokens (an "env", a command, a prompt): `held` shows the value of a
// key that has no room for one, `kind` says only what it is, and an entry nobody reads is named, its content never (FINDINGS.md#config-table)
const kind = (v) => Array.isArray(v) ? "a list" : isObj(v) ? "an object" : typeof v === "string" ? "text" : String(v)
const held = (v) => typeof v !== "string" ? kind(v) : JSON.stringify(v.replace(/=[^]+/, "=…").replace(/^([^]{59})[^]{2,}/, "$1…"))

/** The sentences `said`, with nothing in them that `src` may hold in secret or that is not one line: every rule exported here returns through it,
 *  and so does allFaults for the others.
 *  A NAME of the file may be a token's line pasted as a key ({"X_TOKEN=<token>": ""}, at any level) or as an item of a list: each one that holds an "="
 *  is cut there wherever a sentence quotes it, as it is or as JSON writes it, the longest first. And a name or a regex of the file may hold a newline. */
export function cutNames(src, said) {
	const names = new Set(), todo = said.length ? [src] : []
	while (todo.length) { const v = todo.pop(); if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { for (const n of [k, Array.isArray(v) ? x : ""]) if (typeof n === "string" && /=./s.test(n)) names.add(n); todo.push(x) } }
	const cuts = [...names].sort((x, y) => y.length - x.length).flatMap((n) => [n, JSON.stringify(n).slice(1, -1)].map((t) => [t, `${n.slice(0, n.indexOf("="))}=…`]))
	return said.map((f) => cuts.reduce((t, [n, cut]) => t.replaceAll(n, () => cut), f).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " "))
}

// THE TIER's two rules: launch.mjs's flags and a "reopen" entry are judged by the same ones. A57.
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"]   // `claude --help`, 2026-09-13
export const MODEL_RE = /^(opus|sonnet|haiku|fable|claude-[a-z0-9][a-z0-9.-]*)(\[1m\])?$/

// ── "program" (session-registry.mjs programFor: what every tool that acts asks) ──
// A name off the roster may be a typo of an agent with no entry of its own, which is then taken for "*"'s program or claude. It stops
// only such an agent, and only where claude could be opened for another's program (the stray value is not "claude", "*" is not "codex").
const strayStops = (cfg, p, a, v, only) => a !== "*" && !own(cfg.agents, a) && v !== "claude" && p["*"] !== "codex" && (only === null ? Object.keys(cfg.agents) : [only]).some((x) => !own(p, x))
/**
 * `only`: a bad value costs the agents it is read for, "*" those with no entry of their own. A NAME off the roster costs only an agent
 * with no entry of its own, and only where claude could be opened for another's program (strayStops).
 */
function programRules(cfg, only) {
	const p = cfg && cfg.program
	if (p === undefined) return []
	if (!isObj(p)) return [`"program" is ${held(p)}, not {"*": "codex", "<agent>": "claude"}: nobody's program can be told`]
	return Object.entries(p).flatMap(([a, v]) => {
		const at = `"program" ${JSON.stringify(a)}`
		const badStar = own(p, "*") && !PROGRAMS.includes(p["*"])
		if (a !== "*" && !own(cfg.agents, a)) return strayStops(cfg, p, a, v, only) ? [`${at}: not on the roster, so an agent with no entry of its own, if it is the one meant, ${badStar ? `would be read from "*", which is not "claude" or "codex"` : "would be taken for claude"} (an agent's name, or "*"; if that agent has left, remove this line)`] : []
		const read = a === "*" ? (only === null ? Object.keys(cfg.agents) : [only]).some((x) => !own(p, x)) : only === null || a === only
		return PROGRAMS.includes(v) || !read ? [] : [`${at} is ${held(v)}, not "claude" or "codex"`]
	})
}

// the other names off the roster, and a "*" nobody can read that no agent is read from: only said
function programUnread(cfg, only) {
	const p = cfg.program
	if (!isObj(p)) return []
	const idle = own(p, "*") && !PROGRAMS.includes(p["*"]) && Object.keys(cfg.agents).every((x) => own(p, x))
	return [...(idle ? [`"program" "*" is ${held(p["*"])}, not "claude" or "codex": every agent on the roster has an entry of its own, so nothing reads it`] : []), ...Object.entries(p).filter(([a, v]) => a !== "*" && !own(cfg.agents, a) && !strayStops(cfg, p, a, v, only)).map(([a]) => `"program" ${JSON.stringify(a)}: not on the roster, so nothing reads it (if that agent has left, remove this line)`)]
}

// ── "caps" ──
const CAP_KEYS = ["working", "availableMb", "windows"]
function capFaults(cfg) {
	const c = cfg && cfg.caps
	if (c === undefined) return []
	if (!isObj(c)) return ['"caps" is not an object']
	const out = Object.keys(c).filter((k) => !CAP_KEYS.includes(k)).map((k) => `"caps" has ${JSON.stringify(k)}: only ${CAP_KEYS.join(", ")} are read, and a misspelt one would launch without it`)
	for (const k of CAP_KEYS) if (own(c, k) && !(Number.isFinite(c[k]) && c[k] > 0)) out.push(`"caps" "${k}" must be a number above 0, it is ${held(c[k])}`)
	return out
}

// ── "reopen", "reopenTiming" ──
const REOPEN_TIMES = ["startMs", "settleMs", "retryMs", "tellMs", "lockMs"]
/** A typo in the timing changes a delay, not who opens: its default holds, so it is said and refuses nobody. */
function timingFaults(cfg) {
	const tm = cfg && cfg.reopenTiming
	if (tm === undefined) return []
	if (!isObj(tm)) return ['"reopenTiming" is not an object']
	return Object.entries(tm).filter(([k, v]) => !REOPEN_TIMES.includes(k) || !(Number.isFinite(v) && v >= 0)).map(([k]) => `"reopenTiming" "${k}": only ${REOPEN_TIMES.join(", ")} are read, each a number of ms`)
}
/** Why this declaration cannot open `agent`, or nothing. A misspelt one found at night is a Monday lost, so it is also said at every start. */
export const reopenFaults = (cfg, only = null) => cutNames(cfg, reopenRules(cfg, only))
function reopenRules(cfg, only) {
	const r = cfg && cfg.reopen
	if (r === undefined) return []
	if (!isObj(r)) return ['"reopen" is not an object']
	const out = []
	// NO BOUND, NO REOPENING: one night's mail could open every chief at once. `working` alone does not bound it: an idle chief keeps its memory.
	const c = cfg.caps
	if (!c || typeof c !== "object" || !(own(c, "windows") || own(c, "availableMb"))) out.push(`"reopen" needs "caps" with "windows" or "availableMb": without a bound, one night's mail could fill the machine`)
	// `only`: a typo in one entry costs that agent, not the Monday of the others
	for (const [a, d] of Object.entries(r).filter(([k]) => only === null || k === only)) {
		const at = `"reopen" "${a}"`
		if (!own(cfg.agents, a)) { out.push(`${at}: not on the roster`); continue }
		if (!isObj(d)) { out.push(`${at} is not {"model", "effort", "say"}`); continue }
		const extra = Object.keys(d).filter((k) => !["model", "effort", "say", "gatherMs", "now"].includes(k))
		if (extra.length) out.push(`${at} has ${extra.map((k) => JSON.stringify(k)).join(", ")}: only "model", "effort", "say", "gatherMs" and "now" are read`)
		if (typeof d.model !== "string" || !MODEL_RE.test(d.model)) out.push(`${at} "model" is not a model name: ${held(d.model)}`)
		if (!EFFORTS.includes(d.effort)) out.push(`${at} "effort" is not ${EFFORTS.join(" | ")}: ${held(d.effort)}`)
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
// A codex agent has none here: these are Claude's figures (usage.mjs does not judge it), so no shorter gather and no "usage" source of its watch.
const thresholded = ({ usage: u, program }, a) => !!u && typeof u === "object" && programFor({ program }, a) !== "codex" && ["week", "session"].some((k) => Number.isFinite(((u.agents && typeof u.agents === "object" && u.agents[a]) || {})[k]) || Number.isFinite(u[k]))
export function gatherOf(cfg, agent) {
	const d = cfg && cfg.reopen && typeof cfg.reopen === "object" && own(cfg.reopen, agent) ? cfg.reopen[agent] : null
	const at = `"reopen" "${agent}"`, said = []
	let ms = 0, now = ["blocked"]
	if (d && typeof d === "object" && own(d, "gatherMs")) {
		if (Number.isInteger(d.gatherMs) && d.gatherMs >= 0 && d.gatherMs <= GATHER_MAX) ms = d.gatherMs
		else said.push(`${at} "gatherMs" must be a whole number of ms up to ${GATHER_MAX} (1 h), it is ${held(d.gatherMs)}: it opens at once`)
	}
	// a bad entry drops itself, not the good ones beside it
	if (d && typeof d === "object" && own(d, "now")) {
		const bad = Array.isArray(d.now) ? d.now.filter((k) => !ASKING.includes(k)) : null
		// ...and a list a typo EMPTIED is the default's, not none: ["Blocked"] gathered a blocked for the whole gather. [] stays [].
		const good = bad ? d.now.filter((k) => ASKING.includes(k)) : null, emptied = !!bad && bad.length > 0 && !good.length
		if (bad && bad.length) said.push(`${at} "now" holds ${bad.map(held).join(", ")}, which ${bad.length > 1 ? "are" : "is"} not ${ASKING.map((k) => JSON.stringify(k)).join(", ")}: dropped, ${emptied ? 'and with none left ["blocked"] holds' : "the rest holds"}`)
		if (bad && !emptied) now = good
		if (!bad) said.push(`${at} "now" must be a list of ${ASKING.map((k) => JSON.stringify(k)).join(", ")}, it is ${held(d.now)}: ["blocked"] holds`)
	}
	const usage = thresholded(cfg, agent)
	if (ms > GATHER_MAX_UNDER_USAGE && usage) {
		said.push(`${at} "gatherMs" is ${Math.round(ms / 60_000)} min and '${agent}' has a usage threshold: a reopening needs a reading under 30 min old, so it gathers ${GATHER_MAX_UNDER_USAGE / 60_000} min at most, and ends before the reading is that old`)
		ms = GATHER_MAX_UNDER_USAGE
	}
	return { ms, now, said: cutNames(cfg, said), usage }
}
export const gatherFaults = (cfg, only = null) => cfg && isObj(cfg.reopen) ? Object.keys(cfg.reopen).filter((a) => only === null || a === only).flatMap((a) => gatherOf(cfg, a).said) : []

// ── "usage" ──
/**
 * A threshold that refuses and cannot be read would open the window in silence, as a misspelt cap would. And one no session here feeds refuses for want of a reading: said, not discovered.
 * `only`: what stops THIS agent, as reopenFaults. A typo in another's entry costs that agent; a retired name on the list costs nobody, and is only said.
 */
/** Whether a plain launch of this project reads its thresholds; a reopening always does (FINDINGS.md: a project may only want them said). */
export const usageRefuses = (cfg) => !!cfg.usage && cfg.usage.refuse !== undefined && cfg.usage.refuse !== false
const USAGE_KEYS = ["week", "session", "agents", "statusLine", "refuse"], USAGE_WINDOWS = ["week", "session"]
export const usageFaults = (cfg, only = null) => cutNames(cfg, usageRules(cfg, only))
function usageRules(cfg, only) {
	const u = cfg && cfg.usage
	if (u === undefined) return []
	if (!isObj(u)) return ['"usage" is not an object']
	const out = Object.keys(u).filter((k) => !USAGE_KEYS.includes(k)).map((k) => `"usage" has ${JSON.stringify(k)}: only ${USAGE_KEYS.join(", ")} are read`)
	let any = false
	const windows = (where, o, mine = true) => { for (const k of USAGE_WINDOWS) if (own(o, k)) { if (Number.isFinite(o[k])) any = true; else if (mine) out.push(`${where} "${k}" must be a number, it is ${held(o[k])}`) } }
	windows('"usage"', u)
	if (own(u, "agents")) {
		if (!isObj(u.agents)) out.push('"usage" "agents" is not an object')
		else for (const [a, o] of Object.entries(u.agents)) {
			const mine = only === null || a === only
			if (!own(cfg.agents, a)) continue   // `usageNames` says it: it costs nobody
			if (!isObj(o)) { if (mine) out.push(`"usage" "agents" "${a}" is not an object`) }
			else {
				if (mine) out.push(...Object.keys(o).filter((k) => !USAGE_WINDOWS.includes(k)).map((k) => `"usage" "agents" "${a}" has ${JSON.stringify(k)}: only ${USAGE_WINDOWS.join(", ")} are read`))
				windows(`"usage" "agents" "${a}"`, o, mine)
			}
		}
	}
	if (own(u, "refuse") && typeof u.refuse !== "boolean") out.push(`"usage" "refuse" must be true or false, it is ${held(u.refuse)}`)
	if (u.refuse === true && !any) out.push('"usage" "refuse" with no threshold refuses nothing')
	if (any && u.statusLine !== true && (u.refuse === true || cfg.reopen)) out.push(`"usage" has thresholds that refuse and no "statusLine": true: no session here writes a reading, so they refuse for want of one`)
	return out
}

const usageNames = (cfg) => Object.keys(isObj(cfg.usage) && isObj(cfg.usage.agents) ? cfg.usage.agents : {}).filter((a) => !own(cfg.agents, a)).map((a) => `"usage" "agents" names '${a}', who is not on this project's roster`)

// ── "relay" "<agent>" "handoff" (relay-guard.mjs, its header) ──
const HANDOFF_KEYS = ["file", "has", "first", "written", "committed", "clean", "how"]
/** The faults of a declaration, [] when it can be checked. */
export const handoffFaults = (d) => cutNames(d, handoffRules(d))
function handoffRules(d) {
	if (!isObj(d)) return [`"handoff" must be an object such as {"file": "notes/BOARD.md"}`]
	const f = [], rx = (k, v) => { if (typeof v !== "string" || !v) return f.push(`"${k}" must be a non-empty regex string`); try { new RegExp(v, "m") } catch (e) { f.push(`"${k}" is not a regex: ${e.message}`) } }
	for (const k of Object.keys(d)) if (!HANDOFF_KEYS.includes(k)) f.push(`unknown key "${k}" (known: ${HANDOFF_KEYS.join(", ")})`)
	if (typeof d.file !== "string" || !d.file.trim()) f.push(`"file" is required: the handoff's path, from the agent's folder`)
	if ("has" in d) rx("has", d.has)
	if ("first" in d) {
		if (!isObj(d.first)) f.push(`"first" must be {"of": "<regex>", "is": "<regex>"}`)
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
function launchFaults(cfg, agent) {
	const extra = (cfg.launch && typeof cfg.launch === "object" ? cfg.launch[agent] : undefined) ?? null
	if (extra === null) return []
	const where = `"launch" "${agent}"`
	if (!isObj(extra)) return [`${where} is not an object — REFUSING. Write: "${agent}": {"args": [...], "env": {...}}`]
	const out = []
	const unknown = Object.keys(extra).filter((k) => k !== "args" && k !== "env")
	if (unknown.length) out.push(`${where} has ${unknown.map((k) => JSON.stringify(k)).join(", ")} — REFUSING: only "args" and "env" are read, and a misspelt key would launch without it.`)
	const a = extra.args ?? []
	if (!Array.isArray(a) || a.some((x) => typeof x !== "string" || x === "")) out.push(`${where} "args" must be a list of non-empty strings — REFUSING. It is ${Array.isArray(a) ? "a list with an item that is not one" : kind(a)}.`)
	else {
		const named = (list) => a.map((x) => x.split("=")[0]).filter((x) => list.includes(x))   // the option, never its value
		if (named(OWN_ARGS).length) out.push(`${where} "args" holds ${named(OWN_ARGS).join(", ")} — REFUSING: the model and the effort are chosen for each TASK, on the command line, and a launch is interactive.`)
		if (named(WIDENS).length) out.push(`${where} "args" holds ${named(WIDENS).join(", ")} — REFUSING: a launcher an agent can run never widens permissions. They are set where the owner sets them: ${join(cfg.agents[agent], ".claude", "settings.json")}.`)
	}
	const e = extra.env ?? {}
	if (!isObj(e)) out.push(`${where} "env" must be an object of names to strings — REFUSING.`)
	else for (const [k, v] of Object.entries(e)) {
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) out.push(`${where} "env" name ${JSON.stringify(k.replace(/^\d[^]*|\W[^]*/, "…"))} is not a variable name — REFUSING.`)
		else if (k === "PATH" || k.startsWith("CLAUDE_COMM_")) out.push(`${where} "env" sets ${k} — REFUSING: this launcher builds it (PATH is how the child's hooks find node, CLAUDE_COMM_AGENT is its name).`)
		else if (typeof v !== "string" || /[\0\n\r]/.test(v)) out.push(`${where} "env" ${k} must be a string on one line — REFUSING.`)
	}
	return out
}

// ── "watch" (watch.mjs, its header) ──
const WATCH_KEYS = ["tasks", "stuckMin", "leave", "memoryMb", "unreadMin", "letters", "repeatMin", "keepAliveS", "note"]
const WATCH_NUMS = ["stuckMin", "memoryMb", "unreadMin", "repeatMin", "keepAliveS"]
/** The faults of cfg.watch, each one sentence; [] when it can be run. An agent named in "leave" must be on cfg.agents. */
export const watchFaults = (cfg) => cutNames(cfg, watchRules(cfg))
function watchRules(cfg) {
	const w = cfg && cfg.watch
	if (w === undefined) return ['.comm/config.json has no "watch"']
	if (!isObj(w)) return ['"watch" is not an object']
	const out = Object.keys(w).filter((k) => !WATCH_KEYS.includes(k)).map((k) => `"watch" has ${JSON.stringify(k)}: only ${WATCH_KEYS.join(", ")} are read, and a misspelt one would watch without it`)
	for (const k of WATCH_NUMS) if (own(w, k) && !(typeof w[k] === "number" && Number.isFinite(w[k]) && w[k] > 0)) out.push(`"watch" "${k}" must be a number above 0, it is ${held(w[k])}`)
	if (own(w, "tasks") && !(typeof w.tasks === "string" && w.tasks.trim())) out.push(`"watch" "tasks" must be a path, it is ${held(w.tasks)}`)
	if (own(w, "note") && typeof w.note !== "string") out.push(`"watch" "note" must be text, it is ${held(w.note)}`)
	// a request is recorded only in a project with "teams" (comm.mjs `send`), and a faulty "teams" is no teams: stuckMin would be accepted and its requests never seen (as "reopen" needs "caps")
	if (own(w, "stuckMin") && !teams(cfg)) out.push(`"watch" "stuckMin" needs a valid "teams": an open request is recorded only in a project with teams, and a faulty "teams" is no teams, so a request could never be seen`)
	if (own(w, "letters")) {
		if (!Array.isArray(w.letters) || !w.letters.length || !w.letters.every((f) => typeof f === "string" && f.trim())) out.push(`"watch" "letters" must be a list of folders (from the project root, or absolute), it is ${held(w.letters)}`)
		else if (!own(w, "unreadMin")) out.push('"watch" "letters" needs "unreadMin": a letter is said once it is older than that')
	}
	if (own(w, "leave")) {
		if (!isObj(w.leave)) out.push('"watch" "leave" must be an object {"<agent>": "YYYY-MM-DD"}')
		else for (const [a, d] of Object.entries(w.leave)) {
			if (!own(cfg.agents, a)) out.push(`"watch" "leave" names '${a}', who is not on the roster (${Object.keys(cfg.agents || {}).join(", ")})`)
			const m = typeof d === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(d), t = m && new Date(+m[1], +m[2] - 1, +m[3])
			if (!m || t.getFullYear() !== +m[1] || t.getMonth() !== +m[2] - 1 || t.getDate() !== +m[3]) out.push(`"watch" "leave" '${a}': ${held(d)} is not a day YYYY-MM-DD`)
		}
	}
	return out
}
/** Which sources of the watch are on for `me`; none = the process would never end. */
export const sourcesOn = (cfg, me) => [own(cfg.watch, "tasks") && me === cfg.leader && "tasks", own(cfg.watch, "letters") && me === cfg.leader && "letters", own(cfg.watch, "stuckMin") && "agents", own(cfg.watch, "unreadMin") && "mail", own(cfg.watch, "memoryMb") && "memory",
	own(cfg.watch, "keepAliveS") && "keep-alive", thresholded(cfg, me) && "usage"].filter(Boolean)
export const NO_SOURCE = 'every source is off, so it would never end: add "tasks", "unreadMin", "stuckMin", "memoryMb" or "keepAliveS"'
/** What watch.mjs would refuse whoever starts it, its two tests; a project with no "watch" is no fault. */
function watchRefusals(cfg) {
	if (cfg.watch === undefined) return []
	const out = watchFaults(cfg)
	if (!out.length && !Object.keys(cfg.agents).some((a) => sourcesOn(cfg, a).length)) out.push(`"watch": ${NO_SOURCE}`)
	return out
}

// ── the rows that are only said: each names the key, what it holds, and what happens because of it ──
// comm.mjs compares each sender and each receiver with it, by `===`
const leaderFaults = ({ leader: l, agents }) => typeof l === "string" && own(agents, l) ? []
	: [`${l === undefined ? 'there is no "leader"' : `"leader" is ${held(l)}, who is not on the roster`} (roster: ${Object.keys(agents).join(", ")}): nobody is the leader, so the bus refuses every message but those "teams" allow`]
/** Why relay.mjs cannot type `say`, a first prompt that holds something, or null. */
export const sayFault = (say) =>
	/[\r\n]/.test(say) ? "the first prompt must be ONE line: a newline typed into the prompt submits it half-way"
	// kitten's send-text reads its text for backslash escapes ("\n" would be typed as a newline and submit it half-way)
	: say.includes("\\") ? "the first prompt holds a backslash: kitten's send-text reads it as an escape, so the prompt typed would not be the prompt written - write it without one"
	// Claude Code shows a text over 800 characters typed at once as `[Pasted text #1]` (2.1.325's own code, `S9=800`): the relay could
	// never see its prompt, and refuses one it cannot see (the eleventh review of #hidden-head). Point at a file instead.
	: say.length > 800 ? `the first prompt is ${say.length} characters: over 800, Claude Code collapses it into "[Pasted text]" and the relay cannot see it to press its Enter - write the details in a file and name the file in a short prompt`
	: null
// what a relay refuses to arm on: a declared handoff that cannot be checked (relay-guard.mjs), a prompt it cannot type
const relayRefusals = (cfg) => Object.entries(isObj(cfg.relay) ? cfg.relay : {}).filter(([a]) => own(cfg.agents, a)).flatMap(([a, c]) => {
	const f = isObj(c) && c.handoff !== undefined ? handoffFaults(c.handoff) : [], out = f.length ? [`"relay" "${a}" "handoff" cannot be checked, so that agent's relay will refuse: ${f.join("; ")}`] : []
	const say = isObj(c) ? c.say : c, bad = isObj(c) && !own(c, "say") || !isObj(c) && typeof c !== "string" ? null : typeof say !== "string" ? `it is ${kind(say)}, not text` : say.trim() ? sayFault(say) : "it is empty"
	return bad ? [...out, `"relay" "${a}"${isObj(c) ? ' "say"' : ""} is no first prompt, so that agent's relay will refuse (unless --say gives one): ${bad}`] : out
})
// as relay-due.mjs reads "at" (thresholdOf) and relay.mjs "guard"
const RELAY_KEYS = ["at", "say", "guard", "handoff"]
function relayFaults(cfg) {
	const r = cfg.relay
	if (r === undefined) return []
	if (!isObj(r)) return [`"relay" is ${kind(r)}, not an object: no agent gets a threshold, a first prompt or a guard from it`]
	const out = []
	for (const [a, c] of Object.entries(r)) {
		const at = `"relay" ${JSON.stringify(a)}`, all = a === "*"
		if (!all && !own(cfg.agents, a)) out.push(`${at}: not on the roster, so nothing reads it (an agent's name, or "*")`)
		else if (all && !isObj(c)) out.push(`${at} is ${kind(c)}, not {"at": <tokens>}: no agent gets a default threshold from it`)
		else if (!isObj(c)) { if (typeof c !== "string") out.push(`${at} is ${kind(c)}, neither a first prompt nor an object: relay.mjs takes no prompt and no guard from it`) }
		else {
			// under "*" a threshold only: no tool looks for another key there
			for (const k of Object.keys(c)) if (!(all ? ["at"] : RELAY_KEYS).includes(k)) out.push(`${at} has ${JSON.stringify(k)}: only ${all ? '"at" is read there' : '"at", "say", "guard" and "handoff" are read'}, so nothing comes of it`)
			if (own(c, "at") && !(Number.isFinite(c.at) && c.at >= 0)) out.push(`${at} "at" is ${held(c.at)}, not a number of tokens: ${all ? `an agent with no "at" of its own has no threshold` : `'${a}' has no threshold`}, so no turn is held for a relay (0 says none on purpose)`)
			if (!all && own(c, "guard") && ![].concat(c.guard).every((g) => typeof g === "string" && !!g.trim())) out.push(`${at} "guard" is ${kind(c.guard)}, not a command or a list of commands: what is no command there proves nothing to a relay`)
		}
	}
	return out
}
// launch.mjs reads its agent's entry alone: each of the roster's is judged, `only` one of them
const launchRefusals = (cfg, only) => (only !== null ? [only] : Object.keys(cfg.agents)).flatMap((a) => launchFaults(cfg, a))
function launchUnread(cfg) {
	const l = cfg.launch
	if (l === undefined) return []
	if (!isObj(l)) return [`"launch" is ${kind(l)}, not {"<agent>": {"args": [...], "env": {...}}}: every agent is launched with no argument and no variable of its own`]
	return Object.keys(l).filter((a) => !own(cfg.agents, a)).map((a) => `"launch" ${JSON.stringify(a)}: not on the roster, so nothing reads it`)
}
// wake.mjs: freshDecision, notifyOwner, boxRules
function freshFaults(cfg) {
	const l = cfg.freshRestart
	if (l === undefined) return []
	if (!Array.isArray(l) || !l.every((x) => typeof x === "string")) return [`"freshRestart" is ${held(l)}, not a list of agent names: nobody is restarted fresh`]
	return l.flatMap((a) => !own(cfg.agents, a) ? [`"freshRestart" names ${JSON.stringify(a)}, who is not on the roster: nobody is restarted fresh under that name`]
		: a === cfg.leader || cfg.agents[a] === "." ? [`"freshRestart" names ${JSON.stringify(a)}, a leader, who is never restarted fresh`] : [])
}
function notifyFaults(cfg) {
	const n = cfg.notify
	if (n === undefined) return []
	if (!Array.isArray(n) || !n.length) return [`"notify" is ${Array.isArray(n) ? "an empty list, not one" : `${kind(n)}, not a list`} such as ["<cmd>", "<arg>"]: nothing is run, the owner is told by notify-send`]
	const bad = n.filter((x) => typeof x !== "string")
	return bad.length ? [`"notify" holds ${kind(bad[0])}, which is not text: the command is run with it turned into text`] : []
}
const BOX_KEYS = ["retryMs", "notifyAfterMs", "maxMs"]
function boxFaults(cfg) {
	const b = cfg.box
	if (b === undefined) return []
	if (!isObj(b)) return [`"box" is ${kind(b)}, not an object: the three defaults hold`]
	return Object.entries(b).flatMap(([k, v]) => !BOX_KEYS.includes(k) ? [`"box" has ${JSON.stringify(k)}: only "retryMs", "notifyAfterMs" and "maxMs" are read, so the default holds for what it meant`]
		: Number.isFinite(v) && v >= 0 ? [] : [`"box" "${k}" is ${held(v)}, not a number of ms from 0: its default holds`])
}

// ── "codex" (codex/windows.mjs, which imports the two shapes: a model or an effort it cannot pass opens no window) ──
export const CODEX_SHAPES = { model: /^[A-Za-z0-9][\w.:-]{0,79}$/, effort: /^[a-z]{1,16}$/ }
const codexEntries = (cfg, only) => Object.entries(isObj(cfg.codex) ? cfg.codex : {}).filter(([a]) => only === null || a === "*" || a === only)
const codexRefusals = (cfg, only = null) => codexEntries(cfg, only).filter(([a, e]) => (a === "*" || own(cfg.agents, a)) && isObj(e))
	.flatMap(([a, e]) => Object.entries(CODEX_SHAPES).filter(([k, re]) => e[k] !== undefined && !(typeof e[k] === "string" && re.test(e[k]))).map(([k]) => `"codex" ${JSON.stringify(a)} "${k}" is ${held(e[k])}, not ${k === "model" ? "a model's name" : "an effort, one word"}`))
function codexUnread(cfg, only = null) {
	if (cfg.codex === undefined) return []
	const unread = cfg.program === undefined ? ['Nothing reads "codex" without "program". All agents run on claude by default.'] : []
	if (!isObj(cfg.codex)) return [...unread, `"codex" is ${held(cfg.codex)}, not {"*": {"effort": "high"}}: every window is opened with Codex's own settings`]
	return unread.concat(codexEntries(cfg, only).flatMap(([a, e]) => {
		const at = `"codex" ${JSON.stringify(a)}`
		if (a !== "*" && !own(cfg.agents, a)) return [`${at}: not on the roster, so nothing reads it`]
		if (!isObj(e)) return [`${at} is ${held(e)}, not {"model": ..., "effort": ...}: nothing of it is read`]
		return Object.keys(e).filter((k) => !own(CODEX_SHAPES, k)).map((k) => `${at} has ${JSON.stringify(k)}: only "model" and "effort" are read`)
	}))
}

// ── THE TABLE: a row is [key, who refuses on it (null: only SAID), its sentences]. A key in no row, and not "agents" (loadConfig's), no tool reads. ──
const ROWS = [
	["leader", null, leaderFaults],
	["teams", null, (cfg) => { const f = teamFaults(cfg); return f.length ? [`"teams" is IGNORED, so this project is a star: ${f.join("; ")}`] : [] }],
	["program", "launch", programRules],
	["program", null, programUnread],
	["caps", "launch", capFaults],
	["reopen", "reopen", reopenFaults],
	["reopenTiming", null, timingFaults],
	["reopen", null, gatherFaults],
	["usage", (cfg) => usageRefuses(cfg) ? "launch" : cfg.reopen ? "reopen" : null, usageFaults],
	["usage", null, usageNames],
	["relay", "relay", relayRefusals],
	["relay", null, relayFaults],
	["launch", "launch", launchRefusals],
	["launch", null, launchUnread],
	["watch", "watch", watchRefusals],
	["freshRestart", null, freshFaults],
	["notify", null, notifyFaults],
	["box", null, boxFaults],
	["codex", "leader/open", codexRefusals],
	["codex", null, codexUnread],
]
/** Every fault of a config loadConfig took, [{ key, says, refuses }], each `says` ONE line. `only`: a typo in another agent's entry is not this one's (reopen, usage, launch). */
export function allFaults(cfg, only = null) {
	const out = ROWS.flatMap(([key, refuses, says]) => {
		let f
		// a row that throws is a fault, refused as its others: read as none, a broken detector is green
		try { f = says(cfg, only) } catch (e) { f = [`"${key}" could not be judged (${e.message})`] }
		return f.map((s) => ({ key, says: s, refuses: typeof refuses === "function" ? refuses(cfg) : refuses }))
	})
	const read = ["agents", ...new Set(ROWS.map((r) => r[0]))]
	// a key nobody knows is SAID, never refused: an older bus must live with a newer config. "//", "_" or "$" first: a comment, on purpose
	for (const k of Object.keys(cfg)) if (!read.includes(k) && !/^(\/\/|_|\$)/.test(k)) out.push({ key: k, says: `${JSON.stringify(k)}: no tool reads this key, so nothing comes of it (read: ${read.join(", ")})`, refuses: null })
	const cut = cutNames(cfg, out.map((f) => f.says))
	return out.map((f, i) => ({ ...f, says: cut[i] }))
}

// ── the command ──
// REALPATHS, as relay-guard.mjs (FINDINGS.md#link-main): through a symlink `argv[1]` is not the URL Node realpathed.
let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { isEntry = resolve(process.argv[1]) === fileURLToPath(import.meta.url) }
if (isEntry) {
	const argv = process.argv.slice(2)
	if (argv.includes("--help")) {
		console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
			.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
		process.exit(0)
	}
	const die = (m) => { process.stderr.write(`config: ${m}\n`); process.exit(2) }
	if (argv.length && !(argv.length === 2 && argv[0] === "--file")) die("usage: node .comm/bin/config.mjs [--file <path>]")
	const root = argv.length ? null : findRoot()
	if (!argv.length && !root) die(`no .comm/config.json at or above ${process.cwd()}`)
	let cfg
	try { cfg = argv.length ? loadConfig(null, resolve(argv[1])) : loadConfig(root) } catch (e) { die(e.message) }
	const faults = allFaults(cfg)
	for (const f of faults) console.log(`${f.says}${f.refuses ? ` [${f.refuses} refuses]` : ""}`)
	console.log(faults.length ? `${faults.length} fault(s)` : "config.json: no fault")
	process.exitCode = faults.length ? 1 : 0
}
