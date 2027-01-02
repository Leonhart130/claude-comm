#!/usr/bin/env node
/**
 * Would a message wake this agent now? One answer for a Claude and for a Codex, for a program that carries messages (an application's
 * watcher) and must tell a person when nobody will read. It reads only: nothing is rung, sent or written.
 *   node state.mjs <project> <agent> [--json]     one line, and the exit code below
 *   node state.mjs <project> [--json]             the whole roster, exit 0
 * code  state    what it means
 *  0    repos    its window is open and it does nothing: a message wakes it (a Claude: once rung, wake.mjs; a Codex: by its bridge)
 *  10   occupe   its window is open and it works: it reads the message when its turn ends
 *  11   attend   its window is open and a message does NOT wake it: `why` says what is in the way, mostly for a person to do
 *  12   ferme    no window: the message waits for the next opening
 *  13   inconnu  it cannot be told: never to be read as `ferme`, nor as `repos`
 *  2    (none)   refused: no such project or agent, or a bus that cannot be read
 * A Claude's state is the bus's own word (`comm.mjs who --json`, who.mjs turnOf). A Codex's comes from what Codex 0.180.0 leaves: the
 * process of a window holds the writer's lock of its conversation, whose file says the last turn's start or end. Whose window it is:
 * the rule of bridge.mjs (`stranger`, `ownerOf`), or a message would go to one window and the answer come from another.
 * LIMITS. True at the instant it is read. A Claude outside kitty reads `repos` and cannot be rung; so does one whose input box holds a
 *   person's words (wake.mjs leaves them, and tells the owner). A Codex that waits for a yes reads `occupe`: its turn is running.
 *   While a Claude leads, the bridge gives the mail of an agent with no window to a Codex opened at the leader's folder: here `ferme`.
 *   It must run outside Codex's sandbox, which hides the other processes: inside it says `inconnu`.
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, readlinkSync, realpathSync, statSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { homedir } from "node:os"
import { dirname, join, resolve, sep } from "node:path"

const CODE = { repos: 0, occupe: 10, attend: 11, ferme: 12, inconnu: 13 }
const WORDS = { repos: "ouverte, au repos", occupe: "ouverte, au travail", attend: "ouverte, mais un message ne la réveille pas", ferme: "fermée", inconnu: "je ne sais pas" }
const args = process.argv.slice(2), json = args.includes("--json"), [project, agent, more] = args.filter((a) => a !== "--json")
const refuse = (s) => { console.error(`✗ ${s}`); process.exit(2) }
if (!project || more || [project, agent].some((a) => a?.startsWith("-"))) refuse("usage : state.mjs <projet> [<agent>] [--json]")
const list = (d) => { try { return readdirSync(d) } catch { return [] } }
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const ROOT = (() => { try { return realpathSync(project) } catch { return refuse(`pas de dossier ${project}`) } })()
const BIN = join(ROOT, ".comm", "bin")
const cfg = (() => { try { const c = JSON.parse(readFileSync(join(ROOT, ".comm", "config.json"), "utf8")); if (!c.agents || typeof c.agents !== "object") throw new Error("pas d'agents"); return c } catch (e) { return refuse(`pas de bus lisible dans ${ROOT} : ${e.message}`) } })()
if (agent !== undefined && !own(cfg.agents, agent)) refuse(`« ${agent} » n'est pas un agent de ce projet`)
const { programFor } = await import(join(BIN, "session-registry.mjs")).catch((e) => refuse(`le bus de ${ROOT} est incomplet : ${e.message}`))

// ---- a Claude
// `shell`, the runtime's own word: its turn is over and a command of its own still runs behind (2.1.358: three sessions of three had written
// their turn's end in that same second). wake.mjs rings it, watch.mjs calls it quiet
const rests = (x) => x.state === "idle" || x.status === "shell"
let said
function claude(a) {
	if (!said) {
		const env = { ...process.env }; delete env.CLAUDE_COMM_AGENT; delete env.CLAUDE_PROJECT_DIR
		const r = spawnSync(process.execPath, [join(BIN, "comm.mjs"), "who", "--json"], { cwd: ROOT, env, encoding: "utf8", timeout: 20_000 })
		try { said = JSON.parse(r.stdout).agents } catch { said = {} }
	}
	const w = own(said, a) ? said[a] : null
	if (!w || !Array.isArray(w.turns)) return ["inconnu", "le bus n'a pas répondu"]
	const t = w.turns, pids = t.map((x) => x.pid), some = (f) => t.some(f)
	if (!t.length) return ["ferme", "", pids]
	if (t.every(rests)) return ["repos", t.length > 1 ? `${t.length} fenêtres ouvertes sous ce nom : une seule lira` : "", pids]
	if (some((x) => x.state === "busy")) return ["occupe", "", pids]
	if (some((x) => x.waiting)) return ["attend", "une question est à l'écran : quelqu'un doit y répondre", pids]
	return ["inconnu", String(t.find((x) => !rests(x)).why || "son programme ne dit pas ce qu'il fait"), pids]
}

// ---- a Codex
const NOT_A_WINDOW = new Set(["tcp-tunnel", "exec", "e", "review", "login", "logout", "mcp", "mcp-server", "plugin", "app-server", "exec-server", "remote-control", "app", "completion", "update", "doctor", "sandbox", "debug", "queue", "git-credential", "archive", "unarchive", "delete", "migrate-rollouts", "migrate-nfs-db", "features", "help", "execpolicy"])
const folder = (a) => { const d = resolve(ROOT, cfg.agents[a] || "."); try { return realpathSync(d) } catch { return d } }
/** Whose folder: the deepest agent's that holds it; the root's holds the root itself alone. */
const ownerOf = (d) => Object.keys(cfg.agents).map((a) => [a, folder(a)]).sort((x, y) => y[1].length - x[1].length).find(([, p]) => (p === ROOT ? d === ROOT : d === p || d.startsWith(p + sep)))?.[0]
const busOf = (d) => { for (let x = d; ; x = dirname(x)) { if (existsSync(join(x, ".comm", "config.json"))) return x; if (x === dirname(x)) return null } }
/** Every codex process: its folder, its environment (null: unreadable), and whether it is a window or the server several windows share. */
function processes() {
	const out = []
	for (const p of list("/proc")) if (/^\d+$/.test(p)) try {
		const argv = readFileSync(`/proc/${p}/cmdline`, "utf8").split("\0")
		if (!/(^|\/)codex$/.test(argv[0])) continue
		const server = argv.includes("app-server")
		if (!server && argv.slice(1).some((w) => NOT_A_WINDOW.has(w))) continue
		let env = null, cwd = null
		try { env = readFileSync(`/proc/${p}/environ`, "utf8").split("\0") } catch {}
		try { cwd = readlinkSync(`/proc/${p}/cwd`) } catch {}
		const val = (k) => (env?.find((e) => e.startsWith(`${k}=`)) || "").slice(k.length + 1).trim()
		out.push({ pid: Number(p), server, cwd, as: env && val("CLAUDE_COMM_AGENT"), home: val("CODEX_HOME") || join(val("HOME") || homedir(), ".codex") })
	} catch {}
	return out
}
/** The file's write lock is held: by this process, or by any when none is named. */
let locks
function lockedBy(f) {
	locks ??= new Map([...readFileSync("/proc/locks", "utf8").matchAll(/^\d+: FLOCK\s+\S+\s+WRITE\s+(\d+)\s+([0-9a-f]+):([0-9a-f]+):(\d+)\s/gm)].map((m) => [`${parseInt(m[2], 16)}:${parseInt(m[3], 16)}:${m[4]}`, Number(m[1])]))
	try { const s = statSync(f); return locks.get(`${(s.dev >>> 8) & 0xfff}:${(s.dev & 0xff) | ((s.dev >>> 12) & 0xfff00)}:${s.ino}`) } catch { return undefined }
}
/** The conversations a process holds, sub-agents' left out: { id, f: its newest file or null, cwd }. */
function conversations({ pid, home }) {
	const d = join(home, "thread-writer-locks"), ids = list(d).filter((n) => /^[0-9a-f-]{36}\.lock$/.test(n) && lockedBy(join(d, n)) === pid).map((n) => n.slice(0, 36)), best = new Map()
	const walk = (dir, deep) => {
		let es; try { es = readdirSync(dir, { withFileTypes: true }) } catch { return }
		for (const e of es) {
			const f = join(dir, e.name)
			if (e.isDirectory()) { if (deep < 4) walk(f, deep + 1); continue }
			const id = e.name.endsWith(".jsonl") && ids.find((i) => e.name.includes(i))
			if (id) try { const m = statSync(f).mtimeMs; if (!best.has(id) || m > best.get(id).m) best.set(id, { f, m }) } catch {}
		}
	}
	if (ids.length) walk(join(home, "sessions"), 0)
	return ids.flatMap((id) => {
		const f = best.get(id)?.f
		if (!f) return [{ id, f: null, cwd: null }]
		try { const p = firstLine(f).payload || {}; return typeof p.source === "object" ? [] : [{ id, f, cwd: p.cwd }] } catch { return [{ id, f: null, cwd: null }] }
	})
}
function firstLine(f) {
	const fd = openSync(f, "r")
	try { const b = Buffer.alloc(1 << 20), n = readSync(fd, b, 0, b.length, 0), i = b.indexOf(10); return JSON.parse(b.subarray(0, i < 0 ? n : i).toString("utf8")) } finally { closeSync(fd) }
}
/** The last line of the file that says a turn began or ended, read from the end. */
function lastTurn(f) {
	const fd = openSync(f, "r")
	try {
		let at = statSync(f).size, rest = Buffer.alloc(0)
		while (at > 0) {
			const n = Math.min(at, 1 << 18), b = Buffer.alloc(n)
			at -= n; readSync(fd, b, 0, n, at); rest = Buffer.concat([b, rest])
			const first = at > 0 ? rest.indexOf(10) : -1
			if (at > 0 && first < 0) continue
			for (const line of rest.subarray(first + 1).toString("utf8").split("\n").reverse()) {
				if (!/"(task_started|task_complete|turn_aborted)"/.test(line)) continue
				try { const o = JSON.parse(line); if (o.type === "event_msg" && ["task_started", "task_complete", "turn_aborted"].includes(o.payload?.type)) return o.payload } catch {}
			}
			rest = rest.subarray(0, Math.max(first, 0))
		}
		return null
	} finally { closeSync(fd) }
}
let all
function codex(a) {
	all ??= processes()
	const windows = all.filter((p) => !p.server), bridge = join(ROOT, ".comm", "bridge")
	const named = (() => { try { return JSON.parse(readFileSync(join(bridge, `${a}.json`), "utf8")).named === true } catch { return false } })()
	let mine = windows.filter((w) => w.cwd && ownerOf(w.cwd) === a && busOf(w.cwd) === ROOT && (w.as === null || w.as === a || (!w.as && !named)))
	if (mine.some((w) => w.as === a)) mine = mine.filter((w) => w.as === a)
	const pids = mine.map((w) => w.pid)
	if (!mine.length) return windows.some((w) => !w.cwd) || hidden() ? ["inconnu", "je ne vois pas tous les programmes de ce PC"] : ["ferme", "", pids]
	if (mine.length > 1) return ["attend", `${mine.length} fenêtres sont ouvertes sous ce nom : le courrier n'est donné à aucune`, pids]
	const [w] = mine
	if (lockedBy(join(bridge, `${a}.lock`)) === undefined) return ["attend", "le programme qui lui porte son courrier (le pont) ne tourne pas", pids]
	let held = conversations(w)
	if (!held.length) held = all.filter((p) => p.server && p.home === w.home).flatMap(conversations).filter((c) => c.cwd === w.cwd)   // a window of the shared server holds nothing itself
	if (!held.length) return ["inconnu", "je ne trouve pas la conversation de sa fenêtre", pids]
	if (held.length > 1) return ["inconnu", "sa fenêtre passe d'une conversation à une autre", pids]
	const t = held[0].f && lastTurn(held[0].f)
	if (!t) return ["attend", "elle n'a pas encore eu de tour : quelqu'un doit y écrire une première fois", pids]
	if (t.type === "task_started") return ["occupe", "", pids]
	if (t.type === "turn_aborted") return ["attend", "son dernier tour a été arrêté avec Échap : le message passera après le prochain tour", pids]
	const info = t.error?.codex_error_info, name = typeof info === "string" ? info : info && Object.keys(info)[0]
	if (t.error && name !== "thread_rollback_failed" && name !== "active_turn_not_steerable") return ["attend", `son dernier tour a fini par une erreur : ${String(t.error.message || name || "sans raison").replace(/\s+/g, " ").slice(0, 200)}`, pids]
	return ["repos", "", pids]
}
/** Inside a sandbox the other programs are hidden, and no window seen proves nothing. */
const hidden = () => { try { return readFileSync("/proc/1/comm", "utf8").trim() === "bwrap" } catch { return true } }

function state(a) {
	const program = programFor(cfg, a)
	let r
	try { r = program === "claude" ? claude(a) : program === "codex" ? codex(a) : ["inconnu", `son "program" dans .comm/config.json est illisible`] } catch (e) { r = ["inconnu", `je n'ai pas pu lire : ${e.message}`] }
	return { agent: a, program, state: r[0], why: r[1] || "", pids: r[2] || [] }
}
const show = (s) => `${s.agent} (${s.program === "codex" ? "ChatGPT" : s.program === "claude" ? "Claude" : "?"}) : ${WORDS[s.state]}${s.why ? ` : ${s.why}` : ""}`
if (agent !== undefined) { const s = state(agent); console.log(json ? JSON.stringify(s) : show(s)); process.exitCode = CODE[s.state] }
else { const l = Object.keys(cfg.agents).map(state); console.log(json ? JSON.stringify(l) : l.map(show).join("\n")) }
