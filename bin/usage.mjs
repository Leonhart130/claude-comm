#!/usr/bin/env node
/**
 * Claude Toolbox USAGE — the account's usage, read live by Claude Code itself, told to an agent at its threshold.
 *
 *   node .comm/bin/usage.mjs              the last reading on this machine: session and week, their age and reset
 *   node .comm/bin/usage.mjs --json       the same, as the JSON the hooks read
 *
 *   .comm/config.json  "usage": {"week": 93, "session": 85}           a threshold, in % of the 7-day and the 5-hour window
 *   .comm/config.json  "usage": {"agents": {"leader": {"week": 98}}}  one agent's own, over the project's
 *   .comm/config.json  "usage": {"statusLine": true}                  the bar that WRITES the reading: without it, no session of
 *                                                                     this project feeds its thresholds (re-run install.mjs)
 *   .comm/config.json  "usage": {"refuse": true}                      launch.mjs refuses an agent at its threshold, or with no reading under 30 min old; no flag passes it, change the threshold. reopen.mjs always does
 *
 * WHY (`FINDINGS.md#usage-statusline`, asked by work 2026-10-24). Its experts stop at a threshold of the WEEK or of the
 * 5-hour SESSION, and the value came from a page a leader read by hand about once an hour - so it could be an hour old,
 * and at 05h01 on 10-25, with the browser closed, there was no reading at all. Measured before designing: Claude Code
 * hands every session's `statusLine` command `rate_limits.five_hour` / `.seven_day` (`used_percentage`, `resets_at`),
 * live. Usage is the ACCOUNT's, so one file for the whole machine, written by whichever session refreshed last.
 *
 * THREE PARTS, each a function the generated stub calls (`.claude/comm-hook.mjs`):
 *   · `statusline(stdin)` - the statusLine's call: the reading, dated by the last response behind it, written when it is
 *     FRESHER than the file's (115 refreshes in 10 min measured; an idle session's never is, `FINDINGS.md#usage-stale`),
 *     the same values at most once a minute; returns the line the status bar shows.
 *   · `check(...)` - after each Bash call: an agent whose project set a threshold (`.comm/config.json` `usage`) is told
 *     ONCE per window when the reading reaches it, with its age and WHOSE session wrote it, and its leader gets a bus
 *     message pointing at `.comm/usage/<agent>.md`. The bell stays a pointer: the value is in the file, and in the note.
 *     And ONCE A DAY, an agent with a threshold whose own session writes no reading is told so (below, `feeds`).
 *   · the CLI above, for a person.
 * Every path returns quietly on any error: usage is advice, and a hook must never break a session.
 *
 * A THRESHOLD WITH NO READING OF ITS OWN IS SILENT (work, 10-31 01h15; `FINDINGS.md#usage-statusline`). Work set thresholds
 * without `"statusLine": true`, so none of its sessions wrote a reading: its checks read the last one ANY project's session
 * wrote - another project's, frozen at that session's last turn, 20 points below the account's page - and stayed quiet,
 * the error on the reassuring side. The config is read live, so a threshold needs no install to start counting: a warning
 * at install alone could never be seen. So the reading records its project, every note names it, and an agent whose own
 * session has no statusLine of the bus is told once a day.
 */
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, rmSync, readdirSync, realpathSync } from "node:fs"
import { join, resolve, relative, basename } from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { sessionPid, startTimeOf, programFor } from "./session-registry.mjs"

// The registry's formula (session-registry.mjs `registryDir`), so the test seam is the same: CLAUDE_COMM_RUNTIME.
export function usagePath() {
	// the same file from a session and from a cron with no XDG_RUNTIME_DIR, as wake.mjs's lock: a timer's reopening read "no reading" beside one 49 s old (review, 11-09)
	const uid = typeof process.getuid === "function" ? process.getuid() : "nouid"
	const base = process.env.CLAUDE_COMM_RUNTIME || process.env.XDG_RUNTIME_DIR || (existsSync(`/run/user/${uid}`) ? `/run/user/${uid}` : null)
	return base ? join(base, "claude-comm", "usage.json") : `/tmp/claude-comm-${uid}/usage.json`
}
const WINDOWS = [["session", "five_hour"], ["week", "seven_day"]]
const pct = (n) => `${Math.round(n)} %`
const ago = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 90 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h` }
// the LOCAL date: toISOString() pairs a local time with the UTC date (FINDINGS.md#A26, comm.mjs `clock`)
const ymd = (t) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`
const when = (epochS) => { const t = new Date(epochS * 1000); const hm = t.toTimeString().slice(0, 5)
	return t.toDateString() === new Date().toDateString() ? hm : `${ymd(t)} ${hm}` }

// The bus's own statusLine, as install.mjs writes it (`STATUS_COMMAND`). ONE test, imported by the installer: the warning it
// prints at install and the one told here at run time must never disagree about what feeds a reading.
export const oursStatus = (sl) => /\.claude\/comm-hook\.mjs"? statusline\b/.test(String((sl && sl.command) || ""))
// The thresholds that apply to agent `me`: its own entry over the project's, window by window. ONE definition, imported by
// the installer too.
export function thresholdsFor(u, me) {
	if (!u || typeof u !== "object") return {}
	const own = (u.agents && typeof u.agents === "object" && u.agents[me]) || {}, out = {}
	for (const [key] of WINDOWS) { const T = Number.isFinite(own[key]) ? own[key] : u[key]; if (Number.isFinite(T)) out[key] = T }
	return out
}
// Does THIS agent's session write a reading? Only the bus's statusLine writes one, and the installer puts it in the agent's
// `.claude/settings.json` only. `settings.local.json` outranks that file in Claude Code, so a statusLine of a person's own
// there hides ours. A file that cannot be read has no statusLine of the bus in it: said, never assumed fed (LESSONS form E).
export function feeds(agentRoot) {
	const sl = (f) => { try { return JSON.parse(readFileSync(join(agentRoot, ".claude", f), "utf8")).statusLine } catch { return undefined } }
	const local = sl("settings.local.json")
	return local ? oursStatus(local) : oursStatus(sl("settings.json"))
}
// Whose session wrote reading `r`, said from the project `root` that reads it.
const whose = (r, root) => !r.project ? "whose project was not recorded (a bus older than 2026-10-31.2)"
	: resolve(r.project) === resolve(root) ? "of this project" : `of ANOTHER project, ${r.project}`
const sess = (r) => typeof r.session === "string" ? ` (session ${r.session.slice(0, 8)})` : ""

export function read() {
	try { const r = JSON.parse(readFileSync(usagePath(), "utf8")); return r && r.v === 1 && Number.isFinite(r.at) ? r : null } catch { return null }
}

/**
 * MAY THIS AGENT BE OPENED NOW? A window is a boot, and here a threshold stops being advice: reopen.mjs always, launch.mjs where the project says "refuse": true.
 * THE SAME CALCULATION AS check(): its own threshold over the project's, reached at >=.
 * NOT KNOWING REFUSES: no reading, one over 30 min old, one from before its window's reset, one without the week. A frozen reading has lied by 20 points, on the comfortable side (work, 10-31).
 * The 5-hour window alone may be absent, and then compares nothing: measured so on this account, 11-09, with sessions running. A week absent was never measured.
 * 30 min is a choice, not a measurement: work and I kept it, 11-09. Its price: at night with nothing running the agent waits for a person, and the first launch by hand after 30 idle minutes is refused until a session has answered - true only since 11-29: before, an idle session's bar kept `at` fresh (`FINDINGS.md#usage-stale`).
 * An agent of another program ("program" codex) is not judged: these are Claude's figures. Neither refused here nor told by check().
 * `key` is what a refusal is told once per: a window of usage and the threshold reached (another agent's own threshold is news), or a local day of not knowing.
 */
export const MAX_AGE_MS = 30 * 60_000
export function gate(cfg, agent, now = Date.now(), r = read()) {
	const Ts = thresholdsFor(cfg && cfg.usage, agent)
	if (!Object.keys(Ts).length) return { ok: true, line: "" }
	if (programFor(cfg, agent) === "codex") return { ok: true, line: `'${agent}' runs on codex ("program" in .comm/config.json), which is not supported yet, so it was not judged on Claude's usage figures: neither refused nor warned` }
	const unknown = (why, u = undatedNote(now)) => ({ ok: false, why: u ? `${why} - ${u}` : why, key: `unknown-${ymd(new Date(now))}`,
		next: `Not knowing is not room. A reading is as old as the last answer of a session with the bus's statusLine: let one answer once (if none is running, start one by hand in this project: claude), then try again. To look: node .comm/bin/usage.mjs` })
	if (!r) return unknown("there is no usage reading on this machine")
	const age = now - r.at
	if (age < -60_000) return unknown(`the usage reading is dated ${ago(-age)} ahead of this clock`)
	if (age > MAX_AGE_MS) return unknown(`the usage reading is ${ago(age)} old, and one over ${MAX_AGE_MS / 60_000} min says nothing`)
	const seen = [], late = [], absent = []
	for (const [key, w] of WINDOWS) {
		const T = Ts[key], x = r[w]
		if (!Number.isFinite(T)) continue
		if (!x || !Number.isFinite(x.pct)) { absent.push(key); continue }
		if (x.resets_at && x.resets_at * 1000 <= now) { late.push(`${key}: ${when(x.resets_at)}`); continue }
		if (x.pct >= T) return { ok: false, key: `${w}-${x.resets_at}-${T}`,
			why: `the ${key === "week" ? "week" : "5-hour session"} is at ${pct(x.pct)} and the threshold for '${agent}' is ${pct(T)}`,
			next: `${x.resets_at ? `It resets at ${when(x.resets_at)}. ` : ""}No flag passes this: a person changes the threshold in .comm/config.json "usage".` }
		seen.push(`${key} ${pct(x.pct)} (threshold ${pct(T)})`)
	}
	if (late.length) return unknown(`the usage reading is from before its reset (${late.join(", ")})`)
	if (!seen.length || absent.includes("week")) return unknown(`the usage reading does not hold ${absent.join(" or ")}, and '${agent}' has a threshold there`)
	return { ok: true, line: `${seen.join(", ")}, read ${ago(age)} ago${r.unkeyed ? " (dated by its requests only: no claude process above its bar)" : ""}` }
}

// `project` is the stub's own root, passed by it - never the session's cwd (an identity comes from the stub's location).
//
// A READING IS AS OLD AS THE LAST RESPONSE BEHIND IT, NOT ITS BAR (work's 113, 11-25; `FINDINGS.md#usage-stale`). An idle
// session's bar keeps refreshing with its LAST response's rate_limits: one of mine, 25 h old, wrote 61 % over 77 % under
// `at: now`, and launch's "refuse" reads this file. rate_limits carries no date, so a reading is dated by two pieces of
// evidence, the later one: (1) `prompt_cache.expires_at` minus its TTL, the main conversation's last request (measured
// 11-29 on 2.1.331: 14:09:21, :40, :51 against a response logged 14:10:00); (2) THIS session's own values having moved
// since its previous bar - only a response moves them, and a subagent's or a refused one's moves no expires_at (its second
// review, F1, S4) - dated by that previous bar. A window merely gone is no evidence: Claude Code drops one at its reset.
// That note is the Claude Code PROCESS's, not the session id's: a --resume of a session open elsewhere gives two live
// processes one id, and each would read the other's values as its own moving (its third review, F1). No `claude`
// ancestor, no note - and the reading SAYS so (`unkeyed`, in the CLI and gate()'s line): a subagent's answer is then not seen
// (its fourth review, F3). It moves only once the reading it dated is written, or found older than the file's (third, F2).
// Then it is written only when FRESHER than the file's: values are never compared for age, so no idle session's can win,
// and a fall of the percentage (a plan raised) is taken from the next busy session (an earlier fix kept the higher value
// and froze the file for days: its first review, F1). No date at all - no `prompt_cache` yet after a start or a `/clear`,
// one dated over a minute ahead of this clock (F2) - is shown in the bar, never written, and noted for gate() to say
// (F5). A file dated ahead of the clock is no file (F3). The same values are rewritten at most once a minute of answers.
// NAMED, NOT ARMED: two bars may race between the read and the rename; the loser was fresher than the file it replaced,
// and the next fresher answer heals it (the second review measured 28 of 40 rounds of 6 bars not ending on the freshest).
const TTL_S = { "5m": 300, "1h": 3600 }, SKEW_MS = 60_000, SEEN_MS = 15_000
const seenDir = () => join(resolve(usagePath(), ".."), "seen")
// the registry's rule for which process is the session (sessionPid: the nearest `claude` ancestor), and its start, so a recycled pid is another key
export function seenKey(sid, from = process.pid) {
	if (typeof sid !== "string" || !sid) return null
	const pid = sessionPid(from), start = pid ? startTimeOf(pid) : null
	return pid && start !== null ? `${sid.replace(/[^\w-]/g, "_")}.${pid}.${start}` : null
}
export const undatedPath = () => join(resolve(usagePath(), ".."), "usage-undated.json")
export function statusline(raw, now = Date.now(), { project = null } = {}) {
	let rl = null, sid = null, pc = null
	try { const j = JSON.parse(raw); rl = j && j.rate_limits; sid = j && j.session_id; pc = j && j.prompt_cache } catch { return "" }
	if (!rl || typeof rl !== "object") return ""
	const win = (x) => x && Number.isFinite(x.used_percentage) ? { pct: x.used_percentage, resets_at: Number(x.resets_at) || null } : null
	const cur = { five_hour: win(rl.five_hour), seven_day: win(rl.seven_day) }
	if (!cur.five_hour && !cur.seven_day) return ""
	const line = [cur.five_hour && `5h ${pct(cur.five_hour.pct)}`, cur.seven_day && `7d ${pct(cur.seven_day.pct)}`].filter(Boolean).join(" · ")
	// (1) the main conversation's last request
	const ttl = pc && typeof pc === "object" ? TTL_S[pc.ttl] : undefined
	let at = ttl && Number.isFinite(pc.expires_at) ? (pc.expires_at - ttl) * 1000 : null
	let why = at !== null ? null : !pc || typeof pc !== "object" ? "no prompt_cache in its input"
		: !ttl ? `a prompt_cache TTL it does not know (${JSON.stringify(pc.ttl)})` : "prompt_cache.expires_at not a number"
	if (at !== null && at > now + SKEW_MS) { why = `its last request dated ${ago(at - now)} ahead of this clock`; at = null }
	// (2) its own values moved since its previous bar
	let note = null, key = null
	try {
		key = seenKey(sid)
		if (key) {
			const sp = join(seenDir(), `${key}.json`)
			let m = null
			try { m = JSON.parse(readFileSync(sp, "utf8")) } catch {}
			const sound = !!m && !!m.v && typeof m.v === "object" && Number.isFinite(m.seen) && m.seen <= now
			const moved = sound && WINDOWS.some(([, w]) => cur[w] && JSON.stringify(cur[w]) !== JSON.stringify(m.v[w] || null))
			if (moved && (at === null || m.seen > at)) { at = m.seen; why = null }
			if (!sound || moved || now - m.seen >= SEEN_MS) note = { sp, first: !m }
		}
	} catch { /* evidence (1) still holds */ }
	const saveNote = () => { if (note) try { mkdirSync(seenDir(), { recursive: true }); writeFileSync(note.sp, JSON.stringify({ seen: now, v: cur })); if (note.first) prune(seenDir(), now) } catch {} }
	if (at === null) {
		saveNote()
		try { const u = JSON.parse(readFileSync(undatedPath(), "utf8")); if (now - u.at < SKEW_MS && u.at <= now) return line } catch {}
		try { writeFileSync(undatedPath(), JSON.stringify({ at: now, why, session: typeof sid === "string" ? sid : null, project: typeof project === "string" ? project : null })) } catch {}
		return line
	}
	const r = { v: 1, at: Math.min(now, at), ...cur, session: typeof sid === "string" ? sid : null, project: typeof project === "string" ? project : null, ...(key ? {} : { unkeyed: true }) }
	let prev = read()
	if (prev && prev.at > now + SKEW_MS) prev = null
	// A change of writer alone is NOT a change (it would double the writes of two busy projects).
	if (!prev || (r.at > prev.at && (r.at - prev.at >= 60_000 || WINDOWS.some(([, w]) => JSON.stringify(prev[w]) !== JSON.stringify(r[w]))))) {
		const p = usagePath(), tmp = `${p}.${process.pid}.tmp`
		try { mkdirSync(resolve(p, ".."), { recursive: true }); writeFileSync(tmp, JSON.stringify(r) + "\n"); renameSync(tmp, p); saveNote() }
		catch { try { rmSync(tmp, { force: true }) } catch {} /* the bar still shows the value; only the other sessions miss it, and its note keeps the evidence */ }
	} else saveNote()
	return line
}
// One note per session, so a tmpfs of them: those not seen for 2 days go, looked at once an hour, when a new one is made.
function prune(dir, now) {
	const mark = join(dir, ".pruned")
	try { if (now - JSON.parse(readFileSync(mark, "utf8")).at < 3600_000) return } catch {}
	try { writeFileSync(mark, JSON.stringify({ at: now })) } catch { return }
	for (const f of readdirSync(dir)) if (f.endsWith(".json")) try { const m = JSON.parse(readFileSync(join(dir, f), "utf8")); if (!(now - m.seen < 2 * 86400_000)) rmSync(join(dir, f), { force: true }) } catch {}
}
// What gate() and the CLI add to "no reading": sessions DID answer, and theirs could not be dated.
export function undatedNote(now = Date.now()) {
	try { const u = JSON.parse(readFileSync(undatedPath(), "utf8"))
		return now - u.at < MAX_AGE_MS && u.at <= now ? `a bar ${ago(now - u.at)} ago${sess(u)}${u.project ? ` in ${basename(u.project)}` : ""} had no date to be written by: ${u.why}` : ""
	} catch { return "" }
}

export function check({ projectRoot, agentRoot, bus, now = Date.now() }) {
	let cfg
	try { cfg = JSON.parse(readFileSync(join(projectRoot, ".comm", "config.json"), "utf8")) } catch { return "" }
	const u = cfg && cfg.usage
	if (!u || typeof u !== "object") return ""
	const me = Object.keys(cfg.agents || {}).find((a) => resolve(projectRoot, cfg.agents[a] || ".") === resolve(agentRoot))
	if (!me) return ""
	const Ts = thresholdsFor(u, me)
	// silent for codex: said here it would be said at every tool call
	if (!Object.keys(Ts).length || programFor(cfg, me) === "codex") return ""
	const r = read()
	const dir = join(projectRoot, ".comm", "usage")
	// NO READING OF ITS OWN: once a LOCAL day per agent, by the same exclusive create as below. Not sent to the leader:
	// it is a fact about this agent's session, and a leader with a threshold of its own is told in its own session.
	let unfed = ""
	if (!feeds(agentRoot)) try {
		mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, `.told-${me}-unfed-${ymd(new Date(now))}`), "", { flag: "wx" })
		unfed = `[claude-comm] usage: '${me}' has a threshold, and its session writes NO usage reading: no statusLine of the bus in ` +
			`${relative(agentRoot, join(agentRoot, ".claude", "settings.json"))} (or a person's own in settings.local.json hides it). ` +
			(r ? `The reading it checks was written ${ago(now - r.at)} ago by a session ${whose(r, projectRoot)}${sess(r)}, and is only as fresh as that session's last turn`
				: "There is no reading on this machine at all") +
			` - so a threshold can stay silent while the account is past it. To feed it: "statusLine": true in .comm/config.json "usage", ` +
			`then re-run install.mjs (it never replaces a person's own statusLine; that change is the owner's to make). Told once a day.`
	} catch { /* told already today */ }
	if (!r) return unfed
	const hits = []
	for (const [key, w] of WINDOWS) {
		const T = Ts[key], x = r[w]
		if (!Number.isFinite(T) || !x || !(x.pct >= T)) continue
		// ONCE per window, by an exclusive create: two Bash calls ending together must not both tell.
		try { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, `.told-${me}-${w}-${x.resets_at}`), "", { flag: "wx" }) } catch { continue }
		hits.push({ key, w, T, x })
	}
	if (!hits.length) return unfed
	const age = ago(now - r.at), from = whose(r, projectRoot)
	const lines = hits.map((h) => `${h.key === "week" ? "the week (7-day window)" : "the session (5-hour window)"} is at ${pct(h.x.pct)} - ` +
		`the threshold set for '${me}' is ${pct(h.T)}${h.x.resets_at ? `; it resets at ${when(h.x.resets_at)}` : ""}`)
	const rec = join(dir, `${me}.md`)
	try {
		writeFileSync(rec, `# usage: '${me}' reached its threshold\n\n${lines.map((l) => `- ${l}`).join("\n")}\n- the reading is ${age} old ` +
			`(${new Date(r.at).toTimeString().slice(0, 8)}), written by the statusLine of a session ${from}${sess(r)}; told at ${new Date(now).toTimeString().slice(0, 8)}\n` +
			`- the thresholds are this project's: \`.comm/config.json\` "usage"\n`)
	} catch {}
	let toldLeader = false
	if (me !== cfg.leader && bus && existsSync(rec)) {
		const by = !r.project ? "" : resolve(r.project) === resolve(projectRoot) ? ", by this project" : `, by ${basename(r.project)}`
		const note = `usage: ${hits.map((h) => `${h.key} ${pct(h.x.pct)} >= ${pct(h.T)}`).join(", ")} for '${me}' (read ${age} before${by})`
		const s = spawnSync(process.execPath, [bus, "send", cfg.leader, "--ref", relative(agentRoot, rec), "--kind", "fyi", "--note", note],
			{ cwd: agentRoot, encoding: "utf8", timeout: 10_000 })
		toldLeader = s.status === 0
	}
	return (unfed ? `${unfed}\n` : "") + `[claude-comm] usage: ${lines.join("; and ")}. The reading is ${age} old, from a session ${from}. ` +
		(me === cfg.leader ? "You are the leader: nobody else was told." : toldLeader ? `Your leader '${cfg.leader}' has been told.` : `Telling your leader '${cfg.leader}' FAILED - tell them.`) +
		` Act on your project's rule for this threshold (.comm/config.json "usage"; the record: ${relative(agentRoot, rec)}).`
}

// REALPATHS, not the lexical compare (FINDINGS.md#link-main): `argv[1]` through a symlink is not the URL Node realpathed, and the
// old guard then ran nothing and exited 0. A failed realpath falls back to the lexical compare, as before.
let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { isEntry = resolve(process.argv[1]) === fileURLToPath(import.meta.url) }
if (isEntry) {
	if (process.argv.includes("--help")) {
		console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => /^ \*\s{2,}node \S*bin\/[\w-]+\.mjs/.test(l))
			.map((l) => l.replace(/^ \*\s+/, "").replace(/^node (\.comm\/)?bin\//, "node .comm/bin/")).join("\n"))
		process.exit(0)
	}
	const r = read()
	if (process.argv.includes("--json")) { console.log(JSON.stringify(r)); process.exit(r ? 0 : 1) }
	if (!r) {
		console.log(`no usage reading on this machine (${usagePath()}): a session's statusLine writes it - a project opts in with\n` +
			`"usage": {"statusLine": true} in .comm/config.json, then re-runs install.mjs${(() => { const u = undatedNote(); return u ? `\n${u}` : "" })()}`)
		process.exit(1)
	}
	const age = ago(Date.now() - r.at)
	for (const [key, w] of WINDOWS) if (r[w]) console.log(`${key.padEnd(8)} ${pct(r[w].pct).padStart(5)}${r[w].resets_at ? `   resets ${when(r[w].resets_at)}` : ""}`)
	console.log(`read ${age} ago by the statusLine of a session ${r.project ? `in ${r.project}` : "whose project was not recorded (a bus older than 2026-10-31.2)"}${sess(r)} - its age is its last answer's`)
	if (r.unkeyed) console.log("dated by its requests only: no claude process was found above its bar, so a subagent's or a refused answer is not seen")
	if (Date.now() - r.at > MAX_AGE_MS) { const u = undatedNote(); if (u) console.log(u) }
}
