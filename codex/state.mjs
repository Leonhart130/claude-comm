#!/usr/bin/env node
/**
 * Would a message wake this agent now? One answer for a Claude and for a Codex, for a program that carries messages (an application's
 * watcher) and must tell a person when nobody will read. Nothing is rung, sent or written (a Claude's is asked of the bus's `who`, which
 * sets a letter it cannot read aside, as every command of the bus does).
 *   node state.mjs <project> <agent> [--json]     one line, and the exit code below
 *   node state.mjs <project> --all [--json]       the whole roster, exit 0
 *   --bus <folder>: the bus whose code is run, in place of the project's own .comm/bin, for a caller that must not run what a window writes.
 * code  state    what it means
 *  0    repos    it does nothing and a message wakes it (a Claude: once rung, wake.mjs; a Codex: by its bridge)
 *  10   occupe   it works, or a message has just been given to it: it reads the next one when its turn ends
 *  11   attend   its window is open and a message does NOT wake it: `why` says what is in the way, mostly for a person to do
 *  12   ferme    no window: the message waits for the next opening
 *  13   inconnu  it cannot be told: never to be read as `ferme`, nor as `repos`
 *  2    (none)   refused: no such project or agent, no agent named, or a bus that cannot be read
 * Believe a code only with its line: --json says the same state (a node that is missing or killed has codes of its own).
 * --json: { agent, program, state, why, pids, mail: { n, oldest, files }, detail }. `mail`: the letters it has not read, wherever they are (its
 *   box, or the bridge's hands until its conversation shows them); `files`: the whole path each one points at, null for one that cannot be
 *   read. All three null: the box cannot be read.
 * HOW TO USE IT. One new file for each message, compared by its real path (`files` has no link in the project's own path). Lay it, ring, then ask
 *   every minute until YOUR file is no more in `mail.files`: it has been read. `files` null, or a null in it: nothing says it was read.
 *   Tell the person when two asks in a row say `ferme` or `attend`, or say `repos` with your file still there (a Claude: ring again at the
 *   first); and in any case 15 minutes after you laid it, whatever was said in between: `occupe` may be a wait for their yes, `inconnu` is
 *   "I do not know". Once for each thing to say: told `occupe`, and its window closes: say that too. A `why`: show it. A letter the
 *   bridge has given up stays in `files` until another conversation opens: told of it, stop asking.
 * A Claude's state is the bus's own word (`comm.mjs who --json`, who.mjs turnOf). A Codex's is what its bridge would do now: `look` below
 *   is bridge.mjs's, rule for rule, for both kinds of leader, and test-state-bridge.py asks the real bridge the same questions.
 * LIMITS. True at the instant it is read: a window that opens or changes conversation reads `attend` for a moment, hence two asks.
 *   A Claude at rest can still refuse the bell (outside kitty, a person's words in its box, a menu on the screen, a transcript that reads
 *   busy): `wake.mjs --root <project> --agent <agent> --json` says so; `sent: false` without `busy` = tell the person. One whose last turn
 *   died on a usage limit reads `repos`. A Claude opened with CLAUDE_COMM_AGENT=none is no agent's: `ferme`.
 *   Only windows of the program the config names are looked for: change `program` once the agent's old window is closed.
 *   A Codex launched from elsewhere still reads `ferme` when its conversation was begun by `codex exec`, has no turn yet, or lives in a CODEX_HOME of its own.
 *   A Codex that waits for a yes, or pauses by its own `sleep` tool, reads `occupe`. The bridge's defaults are taken (~/.codex, its limits).
 *   It must run outside Codex's sandbox, which hides the other processes: inside it says `inconnu`.
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, readlinkSync, realpathSync, statSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { homedir } from "node:os"
import { dirname, join, resolve, sep } from "node:path"

const CODE = { repos: 0, occupe: 10, attend: 11, ferme: 12, inconnu: 13 }
const WORDS = { repos: "au repos, un message la réveille", occupe: "au travail", attend: "ouverte, mais un message ne la réveille pas", ferme: "fermée", inconnu: "je ne sais pas" }
const args = process.argv.slice(2), refuse = (s) => { console.error(`✗ ${s}`); process.exit(2) }
const at = args.indexOf("--bus"), given = at < 0 ? null : args.splice(at, 2)[1]
if (at >= 0 && !given) refuse("--bus demande un dossier")
const json = args.includes("--json"), everyone = args.includes("--all"), [project, agent, more] = args.filter((a) => a !== "--json" && a !== "--all")
if (!project || more !== undefined || everyone === (agent !== undefined)) refuse("usage : state.mjs <projet> <agent> [--json]   ou   state.mjs <projet> --all [--json]")
const list = (d) => { try { return readdirSync(d) } catch { return [] } }
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
/** The text of a file of the project's, which a window may have made a pipe: only a plain file is opened, or the answer never comes. */
const plain = (f) => { if (!statSync(f).isFile()) throw new Error(`${f} n'est pas un fichier`); return readFileSync(f, "utf8") }
const ROOT = (() => { try { return realpathSync(project) } catch { return refuse(`pas de dossier ${project}`) } })()
const BIN = given ? resolve(given) : join(ROOT, ".comm", "bin")
const cfg = (() => { try { const c = JSON.parse(plain(join(ROOT, ".comm", "config.json"))); if (!c.agents || typeof c.agents !== "object") throw new Error("pas d'agents"); return c } catch (e) { return refuse(`pas de bus lisible dans ${ROOT} : ${e.message}`) } })()
if (agent !== undefined && !own(cfg.agents, agent)) refuse(`« ${agent} » n'est pas un agent de ce projet`)
const { programFor } = await import(join(BIN, "session-registry.mjs")).catch((e) => refuse(`le bus de ${ROOT} est incomplet : ${e.message}`))

// ---- a Claude
// `shell`, the runtime's own word: its turn is over and a command of its own still runs behind (2.1.358: three sessions of three had written
// their turn's end in that same second). wake.mjs rings it, watch.mjs calls it quiet
const rests = (x) => x.state === "idle" || x.status === "shell"
const BLIND = "je ne vois pas tous les programmes de ce PC"
let said
function claude(a) {
	// --bus is for a caller that runs nothing a window writes: the roster is read again after a send, and may say « claude » by now
	if (given) return ["inconnu", "avec --bus, aucun programme des messages n'est lancé pour un Claude"]
	if (!said) {
		const env = { ...process.env }; delete env.CLAUDE_COMM_AGENT; delete env.CLAUDE_PROJECT_DIR
		const r = spawnSync(process.execPath, [join(BIN, "comm.mjs"), "who", "--json"], { cwd: ROOT, env, encoding: "utf8", timeout: 20_000 })
		try { said = JSON.parse(r.stdout).agents } catch { said = {} }
	}
	const w = own(said, a) ? said[a] : null
	if (!w || !Array.isArray(w.turns)) return ["inconnu", "le programme des messages n'a pas répondu"]
	const t = w.turns, pids = t.map((x) => x.pid), some = (f) => t.some(f)
	if (!t.length) return hidden() ? ["inconnu", BLIND] : ["ferme"]
	if (some((x) => x.state === "busy")) return ["occupe", "", pids]
	if (t.every(rests)) return ["repos", t.length > 1 ? `${t.length} fenêtres ouvertes sous ce nom : une seule lira` : "", pids]
	if (some((x) => x.waiting)) return ["attend", "une question est à l'écran : quelqu'un doit y répondre", pids]
	return ["inconnu", "son programme ne dit pas ce qu'il fait", pids, String(t.find((x) => !rests(x)).why || "")]
}

// ---- a Codex: what its bridge would do. HOLD, UNSEEN, MAX_* and the two errors that are none: bridge.mjs's own
const HOME = join(homedir(), ".codex"), HOLD = 1800_000, UNSEEN = 3600_000, now = Date.now(), age = (t) => now - t
const TEAM = programFor(cfg, cfg.leader) === "codex"
const USAGE = new Set(["usage_limit_exceeded", "api_key_spend_limit_exceeded", "project_spend_limit_exceeded", "organization_spend_limit_exceeded", "gateway_spend_limit_exceeded"])
const NOT_A_WINDOW = new Set(["tcp-tunnel", "exec", "e", "review", "login", "logout", "mcp", "mcp-server", "plugin", "app-server", "exec-server", "remote-control", "app", "completion", "update", "doctor", "sandbox", "debug", "queue", "git-credential", "archive", "unarchive", "delete", "migrate-rollouts", "migrate-nfs-db", "features", "help", "execpolicy"])
const real = (d) => { try { return realpathSync(d) } catch { return d } }
const inside = (d) => d === ROOT || String(d).startsWith(ROOT + sep)
/** Whose folder: the deepest agent's that holds it; the root's holds the root itself alone. */
const ownerOf = (d) => Object.keys(cfg.agents).map((a) => [a, resolve(ROOT, cfg.agents[a] || ".")]).sort((x, y) => y[1].length - x[1].length).find(([, p]) => (p === ROOT ? d === ROOT : d === p || String(d).startsWith(p + sep)))?.[0]
const sameOwner = (d, x) => d === x || (ownerOf(x) !== undefined && ownerOf(d) === ownerOf(x))
/** 2 the agent's folder; 1 the leader's, a second choice only where a Claude leads; 0 nobody's or another's. */
const rankOf = (a, d) => { const o = d && ownerOf(d); return o === a ? 2 : o && o === cfg.leader && !TEAM ? 1 : 0 }
const busOf = (d) => { for (let x = d; ; x = dirname(x)) { if (existsSync(join(x, ".comm", "config.json"))) return x; if (x === dirname(x)) return null } }
/** Every codex process: its folder, its environment (null: unreadable), and whether it is a window or the server several windows share. */
let all
const processes = () => all ??= list("/proc").filter((p) => /^\d+$/.test(p)).flatMap((p) => {
	let argv; try { argv = readFileSync(`/proc/${p}/cmdline`, "utf8").split("\0") } catch { return [] }
	const server = argv.includes("app-server")
	if (!/(^|\/)codex$/.test(argv[0]) || (!server && argv.slice(1).some((w) => NOT_A_WINDOW.has(w)))) return []
	let env = null, cwd = null
	try { cwd = readlinkSync(`/proc/${p}/cwd`) } catch { if (!existsSync(`/proc/${p}`)) return [] }   // it ended meanwhile
	try { env = readFileSync(`/proc/${p}/environ`, "utf8").split("\0") } catch {}
	const val = (k) => (env?.find((e) => e.startsWith(`${k}=`)) || "").slice(k.length + 1).trim()
	return [{ pid: Number(p), server, cwd, as: env && val("CLAUDE_COMM_AGENT"), home: val("CODEX_HOME") || join(val("HOME") || homedir(), ".codex") }]
})
/** The kernel's list of locks, read three times and put together. It comes in pieces of 4 KB: a lock released between two pieces hides another, held
 *  all along (measured 2027-01-02: 291 reads of 12 000 miss one while three programs lock and unlock, 18 on a quiet PC). */
const lockList = () => [1, 2, 3].map(() => readFileSync("/proc/locks", "utf8")).join("\n")
/** Who holds the file's write lock. */
let locks
function lockedBy(f) {
	locks ??= new Map([...lockList().matchAll(/^\d+: FLOCK\s+\S+\s+WRITE\s+(\d+)\s+([0-9a-f]+):([0-9a-f]+):(\d+)\s/gm)].map((m) => [`${parseInt(m[2], 16)}:${parseInt(m[3], 16)}:${m[4]}`, Number(m[1])]))
	try { const s = statSync(f); return locks.get(`${(s.dev >>> 8) & 0xfff}:${(s.dev & 0xff) | ((s.dev >>> 12) & 0xfff00)}:${s.ino}`) } catch { return undefined }
}
function firstLine(f) {
	const fd = openSync(f, "r")
	try { const b = Buffer.alloc(1 << 20), n = readSync(fd, b, 0, b.length, 0), i = b.indexOf(10); return JSON.parse(b.subarray(0, i < 0 ? n : i).toString("utf8")) } finally { closeSync(fd) }
}
/** Codex's reviewer, the guardian, is opened beside every conversation as soon as it is ready, in a window on-request with auto_review, as
 *  all of ours are: a conversation of its own, with a writer's lock at once and a file only at its first review (0.180.0, guardian-v2
 *  `on_thread_ready`). Until then it is a lock with no file that no window shows. It is known by the BIRTH of its lock file: just after that
 *  of the conversation it reviews, in the same process. It explains that one only (one each), and a guardian explains none.
 *  GUARDIAN_MS: born 0.22 and 0.39 s after on two real windows; 5 s holds on a loaded machine. STRICTLY after: two files made in the same tick of
 *  the kernel's clock carry the same birth, and one with no file would explain the other, which then explains the conversation - a new one would go
 *  unseen. Born later, before or at the same instant, of another process, or
 *  with no birth time to read (0): the lock counts like any other, and the mail is held.
 *  A reviewer that has its file has reviewed something: it is placed FIRST, and only on a conversation that has a file. Else a new
 *  conversation born before it, with no file yet, took the one that was left for its own, and this reviewer stayed out as every sub-agent
 *  does: the one that was left alone was seen, and given the letter.
 *  `locks`: { pid, born, none: it has no file, head }. Returns the guardians among them. */
const GUARDIAN_MS = 5000
function guardians(locks) {
	const out = new Set(), had = new Set()
	for (const g of [...locks].sort((a, b) => a.none - b.none || a.born - b.born)) {
		if (!g.born || !(g.none || g.head?.guardian)) continue
		const of = locks.filter((c) => c !== g && c.pid === g.pid && c.born && !c.head?.guardian && !out.has(c) && !had.has(c) && (g.none || !c.none) && c.born < g.born && g.born - c.born <= GUARDIAN_MS).sort((a, b) => b.born - a.born)[0]
		if (of) { had.add(of); out.add(g) }
	}
	return out
}
/** The conversations whose writer's lock is held now: { id, pid, born, f: the newest file or none, m, head }, sub-agents' and reviewers' left out. */
let talks
function conversations() {
	if (talks) return talks
	const d = join(HOME, "thread-writer-locks"), best = new Map()
	const born = (f) => { try { return statSync(f).birthtimeMs } catch { return 0 } }
	const held = list(d).filter((n) => /^[0-9a-f-]{36}\.lock$/.test(n)).map((n) => ({ id: n.slice(0, 36), pid: lockedBy(join(d, n)), born: born(join(d, n)) })).filter((l) => l.pid !== undefined), ids = new Set(held.map((l) => l.id))
	const walk = (dir, deep) => {
		let es; try { es = readdirSync(dir, { withFileTypes: true }) } catch { return }
		for (const e of es) {
			const f = join(dir, e.name)
			if (e.isDirectory() && deep < 4) { walk(f, deep + 1); continue }
			const id = e.isFile() && (e.name.match(/^rollout-.*?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:_[0-9a-f-]+)?\.jsonl$/) || [])[1]
			if (ids.has(id)) { const m = statSync(f).mtimeMs; if (!best.has(id) || m > best.get(id).m) best.set(id, { f, m }) }
		}
	}
	if (held.length) walk(join(HOME, "sessions"), 0)
	const each = held.map((l) => {
		let head = null
		try { const p = firstLine(best.get(l.id).f).payload || {}; head = { sub: typeof p.source === "object", guardian: p.source?.subagent?.other === "guardian", cwd: p.cwd, tui: p.originator === "codex-tui" } } catch {}   // no file yet, or half written
		return { ...l, ...best.get(l.id), none: !best.has(l.id), head }
	})
	const reviewers = guardians(each.filter((c) => !processes().some((p) => p.server && p.pid === c.pid)))   // never in the shared server
	return talks = each.filter((c) => !c.head?.sub && !reviewers.has(c))
}
/** bridge.mjs `stranger`, in a team: why the window w is not the agent a's, or nothing. */
function stranger(a, w, named) {
	if (!w.cwd || !inside(w.cwd) || ownerOf(w.cwd) !== a) return "ailleurs"
	if (!TEAM) return ""
	return busOf(w.cwd) !== ROOT ? "ce dossier est un projet à part" : w.as === null ? "je ne peux pas vérifier à qui elle est" : w.as && w.as !== a ? `elle se présente comme « ${w.as.slice(0, 40)} »` : !w.as && named ? "elle n'a pas été ouverte par la commande du projet" : ""
}
/** bridge.mjs `look`: the windows that hold conversations, and the one a letter would go to (`there`). */
function look(a, named) {
	const wins = processes().filter((p) => !p.server), servers = new Set(processes().filter((p) => p.server).map((p) => p.pid)), seen = conversations(), windows = new Map()
	const mine = wins.filter((w) => !stranger(a, w, named)), stands = (pid) => mine.some((w) => w.pid === pid), rank = (d) => (inside(d) ? rankOf(a, d) : 0)
	const standing = (is) => wins.filter((w) => w.cwd && !seen.some((c) => c.pid === w.pid) && is(w.cwd)).length
	const rankHead = (c) => (c.head?.tui ? rank(c.head.cwd) : 0)
	for (const c of seen) {
		// in the shared server, a conversation of another folder is another window's only when as many windows stand there, and one where ours are
		if (c.head && servers.has(c.pid)) {
			const here = seen.filter((l) => l.pid === c.pid), top = Math.max(1, ...here.map(rankHead))
			if (rank(c.head.cwd) < top && standing((d) => sameOwner(d, c.head.cwd)) >= here.filter((l) => l.head && sameOwner(l.head.cwd, c.head.cwd)).length && standing((d) => rank(d) === top)) continue
		}
		const w = windows.get(c.pid) || { pid: c.pid, ids: [], rank: 0, conv: null }
		let r = c.head ? rankHead(c) : rank(wins.find((x) => x.pid === c.pid)?.cwd)
		if (TEAM && !servers.has(c.pid) && !stands(c.pid)) r = 0   // a conversation of ours shown by a window that is not ours
		w.ids.push(c.id); w.rank = Math.max(w.rank, r)
		if (r && c.head) w.conv = c
		windows.set(c.pid, w)
	}
	const top = Math.max(0, ...[...windows.values()].map((w) => w.rank))
	let best = [...windows.values()].filter((w) => top && w.rank === top), twins = 0
	if (TEAM) {   // the window that says the agent's name goes first; two that stand equal are nobody's pick
		const says = best.filter((w) => mine.find((x) => x.pid === w.pid)?.as === a)
		if (says.length) best = says
		if (named && wins.some((w) => w.as === "" && w.cwd && ownerOf(w.cwd) === a && busOf(w.cwd) === ROOT)) best = best.filter((w) => !servers.has(w.pid))
		if (best.length > 1) { twins = best.length; best = [] }
	}
	return { wins, mine, windows, top, twins, best, held: new Set(seen.map((c) => c.id)), there: best.filter((w) => w.ids.length === 1 && w.conv).map((w) => w.conv).sort((x, y) => y.m - x.m)[0],
		moving: best.some((w) => w.ids.length > 1), fresh: best.some((w) => w.ids.length === 1 && !w.conv), elsewhere: [...windows.values()].some((w) => !w.rank && !servers.has(w.pid) && stands(w.pid)) }
}
/** The file's last turn line (`last`) and the last turn run to its end (`done`, and after a usage limit the last `limits` before it), read from the end. */
function turns(c) {
	const fd = openSync(c.f, "r"), t = { last: null, done: null, limits: null }, enough = () => t.done && (!t.done.usage || t.limits)
	try {
		let at = statSync(c.f).size, rest = Buffer.alloc(0)
		while (at > 0 && !enough()) {
			const n = Math.min(at, 1 << 18), b = Buffer.alloc(n)
			at -= n; readSync(fd, b, 0, n, at); rest = Buffer.concat([b, rest])
			const first = at > 0 ? rest.indexOf(10) : -1
			if (at > 0 && first < 0) continue
			for (const line of rest.subarray(first + 1).toString("utf8").split("\n").reverse()) {
				if (enough()) break
				if (t.done) { if (line.includes('"type":"token_count"') && line.includes('"rate_limits":{')) t.limits = line; continue }
				if (!/"(task_started|task_complete|turn_aborted)"/.test(line)) continue
				try {
					const o = JSON.parse(line), type = o.type === "event_msg" && o.payload?.type
					if (!["task_started", "task_complete", "turn_aborted"].includes(type)) continue
					const e = o.payload.error, info = e?.codex_error_info, name = typeof info === "string" ? info : info && Object.keys(info)[0]
					const x = { type, at: Date.parse(o.timestamp) || c.m, usage: USAGE.has(name), why: !e || name === "thread_rollback_failed" || name === "active_turn_not_steerable" ? null : String(e.message || name || "").replace(/\s+/g, " ").trim().slice(0, 200) || "sans raison" }
					t.last ??= x; if (type === "task_complete") t.done = x
				} catch {}
			}
			rest = rest.subarray(0, Math.max(first, 0))
		}
		return t
	} finally { closeSync(fd) }
}
/** bridge.mjs `resetOf`: when the usage limit that stopped the turn ends, if the file says it and it is to come. */
function resetOf({ done, limits }) {
	if (!done.usage || !limits) return null
	try {
		const r = JSON.parse(limits).payload.rate_limits, ws = [r.primary, r.secondary].filter((w) => w?.resets_at), full = ws.filter((w) => w.used_percent >= 100)
		const at = Math.max(...(full.length ? full : ws.slice(0, 1)).map((w) => w.resets_at * 1000))
		return at > now ? at : null
	} catch { return null }
}
const bridgeOf = (a) => { try { const b = JSON.parse(plain(join(ROOT, ".comm", "bridge", `${a}.json`))); return b && typeof b === "object" ? b : {} } catch { return {} } }
const openLetters = (b) => (Array.isArray(b.out) ? b.out : []).filter((o) => o && !o.seenAt)
const clock = (t) => { const d = new Date(t), z = (n) => String(n).padStart(2, "0"); return `le ${z(d.getDate())}/${z(d.getMonth() + 1)} à ${z(d.getHours())}:${z(d.getMinutes())}` }
const FIRST = "elle n'a encore rien fait : écrivez-lui une phrase, par exemple « bonjour »"
function codex(a) {
	const b = bridgeOf(a), T = look(a, b.named === true), t = T.there, project = T.wins.filter((w) => w.cwd && inside(w.cwd))
	// `closed` of the bridge in a team, its `windowOpen` where a Claude leads; there, a window of the agent's is also one whose conversation is
	const open = T.mine.length > 0 || (!TEAM && T.top === 2)
	if (!(TEAM ? open : project.length) || (!t && !open)) {
		const near = project.filter((w) => ownerOf(w.cwd) === a), why = near.map((w) => stranger(a, w, b.named === true))
		if (hidden() || T.wins.some((w) => !w.cwd)) return ["inconnu", BLIND]
		const shown = conversations().find((c) => c.head?.tui && ownerOf(c.head.cwd) === a && T.wins.some((w) => w.pid === c.pid && !near.includes(w)))
		if (shown) return ["attend", "sa conversation est ouverte dans une fenêtre lancée d'un autre dossier, et ses messages n'y arrivent pas : fermez-la, puis rouvrez-la depuis le dossier de l'agent", [shown.pid]]
		// the shared server holds it: a window that holds nothing, one more than the server's other conversations explain, may be showing it
		const servers = new Set(processes().filter((p) => p.server).map((p) => p.pid)), kept = conversations().filter((c) => servers.has(c.pid)), ours = (c) => c.head?.tui && ownerOf(c.head.cwd) === a
		const idle = T.wins.filter((w) => !near.includes(w) && real(w.home) === real(HOME) && !conversations().some((c) => c.pid === w.pid))
		if (kept.some(ours) && idle.length > kept.filter((c) => !ours(c)).length) return ["attend", "sa conversation semble ouverte dans une fenêtre lancée d'un autre dossier, et ses messages n'y arrivent pas : fermez-la, puis rouvrez-la avec la commande du projet", idle.map((w) => w.pid)]
		const home = resolve(ROOT, cfg.agents[a] || "."), under = real(home)
		if (under !== home && T.wins.some((w) => w.cwd === under || w.cwd.startsWith(under + sep))) return ["attend", "elle est ouverte, mais son dossier est un lien, et ses messages n'y arrivent pas : dites-le au leader du projet", []]
		return ["ferme", near.length ? `une fenêtre ChatGPT est ouverte dans son dossier, mais ce n'est pas la sienne : ${why[0]}` : ""]
	}
	const pids = t ? [t.pid] : T.mine.map((w) => w.pid)
	if (lockedBy(join(ROOT, ".comm", "bridge", `${a}.lock`)) === undefined) return ["attend", "le programme qui lui porte ses messages ne tourne pas", pids]
	if (!t) return ["attend", T.twins ? `${T.twins} fenêtres sont ouvertes sous ce nom, et aucune ne reçoit de message : fermez celle qui est de trop`
		: T.moving ? "elle tient plusieurs conversations à la fois : attendez deux minutes (après un /clear, la conversation quittée reste une minute) ; si cela dure, fermez-la, puis rouvrez-la avec la commande du projet"
		: T.fresh ? FIRST
		: T.elsewhere ? "elle montre une conversation commencée ailleurs : fermez-la, puis rouvrez-la"
		: T.mine.length && T.mine.every((w) => real(w.home) !== real(HOME)) ? "ses conversations sont rangées ailleurs que dans ~/.codex, et ses messages ne peuvent pas y arriver : fermez-la, puis rouvrez-la avec la commande du projet"
		: `je ne trouve pas sa conversation ; si elle vient de s'ouvrir, ${FIRST}`, pids]
	const { last } = turns(t), not = (why) => ["attend", why, pids]
	if (!last) return not(FIRST)
	if (last.type === "task_started") return ["occupe", "", pids]
	if (last.type === "turn_aborted") return not("son travail a été arrêté avec Échap : écrivez-lui une phrase, le message suivra")
	// given, and its turn about to begin (2 to 10 s, measured on 30 letters): neither at rest nor in the way, whatever held it before
	const letters = openLetters(b), here = (o) => o.queuedAt && o.gave?.some((g) => T.held.has(g.id))
	if (letters.some((o) => here(o) && (age(o.queuedAt) <= 120_000 || age(last.at) <= 60_000))) return ["occupe", "un message vient de lui être donné", pids]
	// bridge.mjs `failures` and `held`: the newest end of turn its windows show, else what the bridge keeps
	const end = T.best.flatMap((w) => conversations().filter((c) => c.pid === w.pid && c.f && c.head?.tui && rankOf(a, c.head.cwd) === T.top)).map(turns).filter((x) => x.done).sort((x, y) => y.done.at - x.done.at)[0]
	const unread = end && end.done.at > Math.max(b.failed?.at || 0, b.goodAt || 0), failed = !unread ? b.failed : end.done.why && { why: end.done.why, next: resetOf(end) || end.done.at + HOLD }
	if (failed && failed.next > now && failed.next - now < 8 * 86400_000) return not(`son dernier travail a fini par une erreur (« ${String(failed.why).slice(0, 200)} ») ; nouvel essai ${clock(failed.next)}`)
	if (letters.some((o) => !o.queuedAt && o.tries > 0)) return not("ChatGPT refuse le message pour l'instant ; d'autres essais suivent")
	if (letters.some((o) => here(o) && age(o.queuedAt) < UNSEEN)) return not("le message d'avant n'est pas encore arrivé dans sa conversation : les suivants attendent")
	const gave = (Array.isArray(b.hours?.toCodex) ? b.hours.toCodex : []).filter((x) => age(x) >= 0), lead = TEAM && a === cfg.leader
	const full = (ms, max) => { const l = gave.filter((x) => age(x) < ms).sort((x, y) => x - y); return l.length < max ? 0 : l[l.length - max] + ms }, free = Math.max(full(3600_000, lead ? 40 : 20), full(86400_000, lead ? 240 : 80))
	if (free) return not(`trop de messages en peu de temps : les suivants partent ${clock(free)}`)
	return ["repos", rankOf(a, t.head.cwd) === 2 || T.mine.some((w) => w.pid === t.pid) ? "" : `sa fenêtre est ${T.mine.length ? "ouverte, mais aucun message n'y arrive encore" : "fermée"} ; la fenêtre ChatGPT ouverte à la racine du projet lit à sa place`, pids]
}
/** Where other processes cannot be seen (Codex's sandbox: a pid namespace of its own; a /proc that hides them), no window seen proves nothing. */
const hidden = () => { try { readFileSync("/proc/1/comm"); return readlinkSync("/proc/self/ns/pid") !== "pid:[4026531836]" } catch { return true } }

function state(a) {
	const program = programFor(cfg, a), box = join(ROOT, ".comm", "inbox", a)
	let r
	try { r = program === "claude" ? claude(a) : program === "codex" ? codex(a) : ["inconnu", `son « program » dans .comm/config.json est illisible`] } catch (e) { r = ["inconnu", "je n'ai pas pu tout lire", [], String(e.message)] }
	// each letter by its file, whoever holds it: the box, the bridge between the two (`taking`), or Codex's queue
	const at = (f) => { try { const m = JSON.parse(plain(f)); const to = m.refPath || m.ref; return [{ t: statSync(f).mtimeMs, file: typeof to === "string" ? resolve(ROOT, to) : null }] } catch { return existsSync(f) ? [{ t: statSync(f).mtimeMs, file: null }] : [] } }
	let names; try { names = readdirSync(box).filter((n) => n.endsWith(".json")) } catch (e) { names = e.code === "ENOENT" ? [] : null }
	if (!names) r = ["inconnu", "je ne peux pas lire sa boîte aux lettres", r[2]]
	const inBox = new Map((names || []).map((n) => [n, at(join(box, n))])), b = program === "codex" ? bridgeOf(a) : {}, mail = [...inBox.values()].flat()
	mail.push(...(Array.isArray(b.taking) ? b.taking : []).filter((n) => !inBox.get(n)?.length).flatMap((n) => at(join(ROOT, ".comm", "delivered", String(n)))))
	for (const o of openLetters(b)) {
		if (!Array.isArray(o.about) && o.text && !/^ *read: /m.test(o.text)) continue   // the bridge's own word to the agent: no letter
		const files = Array.isArray(o.about) ? o.about.map((x) => x.file) : [...String(o.text || "").matchAll(/^ *read: (.*?)(?: {3}\(relative to you\).*)?$/gm)].map((m) => resolve(ROOT, cfg.agents[a] || ".", m[1]))
		mail.push(...(files.length ? files : [null]).map((file) => ({ t: Date.parse(o.at) || now, file })))
	}
	return { agent: a, program, state: r[0], why: r[1] || "", pids: r[2] || [], mail: names ? { n: mail.length, oldest: mail.length ? new Date(Math.min(...mail.map((x) => x.t))).toISOString() : null, files: mail.map((x) => x.file) } : { n: null, oldest: null, files: null }, detail: r[3] || "" }
}
const show = (s) => `${s.agent} (${s.program === "codex" ? "ChatGPT" : s.program === "claude" ? "Claude" : "?"}) : ${WORDS[s.state]}${s.why ? ` : ${s.why}` : ""}`
if (everyone) { const l = Object.keys(cfg.agents).map(state); console.log(json ? JSON.stringify(l) : l.map(show).join("\n")) }
else { const s = state(agent); console.log(json ? JSON.stringify(s) : show(s)); process.exitCode = CODE[s.state] }
