#!/usr/bin/env node
/**
 * The windows of a Codex team: what leader.sh, open.sh and close.sh do (README.md beside).
 *   node windows.mjs leader [--reprendre] [project]      the Codex that leads, in THIS terminal
 *   node windows.mjs open <project> <agent> ["words"]    an agent's window, minimized   (open.sh holds the lock)
 *   node windows.mjs close <project> <agent>             closes what `open` opened      (close.sh holds the lock)
 *   node windows.mjs window <project>                    one line: is a leader's window open on it   (leader-window.sh)
 *   node windows.mjs bus <verb> [arguments]              the bus for a window, behind a wall         (bus.sh)
 * Run outside Codex's sandbox through an allow rule: every argument is an agent's to choose, and is judged here.
 * A missing proof leaves things as they are. What a person reads is French.
 * LIMITS: a window holds the .tmp of each agent's folder below it (held_roots), so those folders cannot be moved or linked away; their
 * .codex, .agents and .aws stay writable from above, and what no window holds can still swap a folder (README.md, "Where a window writes").
 */
import { closeSync, constants, existsSync, ftruncateSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs"
import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { homedir } from "node:os"
import { basename, dirname, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))
// In the installed copy the bus's files stand in bus/ (start.sh makes it); in the repository, in bin/.
const BUS = existsSync(join(HERE, "bus", "comm.mjs")) ? join(HERE, "bus") : join(HERE, "..", "bin")
const { findRoot, loadConfig, leads, askerOf } = await import(join(BUS, "comm.mjs"))
const { programFor } = await import(join(BUS, "session-registry.mjs"))
const { CODEX_SHAPES } = await import(join(BUS, "config.mjs"))

const MAX_WINDOWS = 6, MIN_MB = 1500, DOC_MAX = 32768, SEEN_MS = 20_000
const env = process.env
const HOME = homedir()
const CODEX_HOME = env.CODEX_HOME || join(HOME, ".codex")
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k)
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 12)
const real = (p) => { try { return realpathSync(p) } catch { return null } }
const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const two = (n) => String(n).padStart(2, "0")
const hm = (t) => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}` }

class No extends Error {}
const no = (s) => { throw new No(s) }
const say = (s) => process.stdout.write(`${s}\n`)

// ---- processes
const stat = (pid) => { try { const s = readFileSync(`/proc/${pid}/stat`, "utf8"); return s.slice(s.lastIndexOf(")") + 2).split(" ") } catch { return null } }
const startOf = (pid) => stat(pid)?.[19] ?? null
const alive = (pid, start) => { const s = stat(pid); return !!s && s[19] === String(start) && s[0] !== "Z" }
const bootMs = () => Number(/^btime (\d+)/m.exec(readFileSync("/proc/stat", "utf8"))?.[1] ?? 0) * 1000
/** The processes `pid` has started and that still run. */
function children(pid) {
	const ids = []
	try { for (const t of readdirSync(`/proc/${pid}/task`)) ids.push(...readFileSync(`/proc/${pid}/task/${t}/children`, "utf8").split(" ").filter(Boolean)) } catch {}
	return ids.flatMap((c) => { const s = stat(c); return s && s[0] !== "Z" ? [{ pid: Number(c), start: s[19] }] : [] })
}
const exeOf = (pid) => { try { return readlinkSync(`/proc/${pid}/exe`) } catch { return "" } }
/**
 * A command Codex runs as a tool carries the conversation's id; its servers and helpers do not (seen on 0.180.0). Unread = a command.
 * The first turn may have started one before the opening is over: it was not there at the opening all the same.
 */
const isCommand = (pid) => { try { return readFileSync(`/proc/${pid}/environ`, "utf8").split("\0").some((v) => v.startsWith("CODEX_THREAD_ID=")) } catch { return true } }
/**
 * Codex's own code-mode host, beside the window's program: started at the first tool call, it lives as long as the window (seen on
 * 0.180.0) and runs no job itself (a command stands under its sandbox, a child of Codex). Found at a closing, it is no job.
 */
const ownHost = (pid, codex) => exeOf(pid) === join(dirname(exeOf(codex)), "codex-code-mode-host") && !children(pid).length
/** What a process is there for: the commands at the end of its own chain (a job stands behind its sandbox). */
function running(pid) {
	const kids = children(pid)
	if (kids.length) return kids.flatMap((c) => running(c.pid))
	let cmd = ""
	try { cmd = clean(readFileSync(`/proc/${pid}/cmdline`, "utf8").replaceAll("\0", " ")) } catch {}
	return [`« ${cmd.slice(0, 120) || "?"} » (processus ${pid})`]
}
/** Every Codex that holds a terminal, so a window: never a service, never a `codex queue` of a bridge. */
function codexWindows() {
	const out = []
	out.unread = 0
	for (const pid of readdirSync("/proc").filter((p) => /^\d+$/.test(p))) {
		try {
			if (readFileSync(`/proc/${pid}/comm`, "utf8") !== "codex\n") continue
			const s = stat(pid), tty = Number(s[4])
			if (!tty || s[0] === "Z") continue
			const argv = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0")
			if (argv.some((a) => ["app-server", "exec-server", "queue", "login", "exec", "execpolicy", "mcp-server"].includes(a))) continue
			const major = (tty >> 8) & 0xfff, minor = tty & 0xff
			out.push({ pid: Number(pid), cwd: readlinkSync(`/proc/${pid}/cwd`), tty: major >= 136 && major <= 143 ? `pts/${(major - 136) * 256 + minor}` : "un terminal", since: bootMs() + Number(s[19]) * 10 })
		} catch { if (existsSync(`/proc/${pid}/comm`)) try { if (readFileSync(`/proc/${pid}/comm`, "utf8") === "codex\n") out.unread++ } catch {} }
	}
	return out
}

// ---- Codex: its program, its settings, its conversations
const onPath = (name) => (env.PATH || "").split(":").map((d) => join(d, name)).find((f) => { try { return statSync(f).isFile() && (statSync(f).mode & 0o111) } catch { return false } })
function codexBin() {
	const bin = onPath("codex") || no("✗ Codex n'est pas installé (aucune commande « codex » trouvée).")
	// From the home folder: Codex would read the settings of the folder it is called in, which a window can write.
	const r = spawnSync(bin, ["login", "status"], { encoding: "utf8", timeout: 20_000, cwd: HOME })
	if (r.status !== 0) {
		const out = clean(`${r.stderr ?? ""} ${r.stdout ?? ""}`)
		if (/Not logged in/.test(out)) no("✗ Codex n'est pas connecté à votre compte. Tapez : codex login")
		// A settings file it cannot read, or no answer in 20 s: logging in repairs neither.
		no(`✗ Codex n'a pas pu dire si vous êtes connecté. Il répond : ${out.slice(0, 400) || clean(r.error?.message ?? `rien (sortie ${r.status ?? r.signal})`)}. Rien n'est ouvert ; regardez ${join(CODEX_HOME, "config.toml")}.`)
	}
	return bin
}
/** The three things of config.toml that are read, and nothing else of it. */
function settings() {
	const f = join(CODEX_HOME, "config.toml")
	if (!existsSync(f)) return { projects: {}, max: DOC_MAX, names: [] }
	const py = "import json,sys,tomllib\nc=tomllib.load(open(sys.argv[1],'rb'))\nprint(json.dumps({'projects':{k:v.get('trust_level') for k,v in c.get('projects',{}).items()},'max':c.get('project_doc_max_bytes'),'names':c.get('project_doc_fallback_filenames',[])}))"
	const r = spawnSync("python3", ["-I", "-c", py, f], { encoding: "utf8" })
	if (r.status !== 0) no(`✗ Je ne peux pas lire la configuration de Codex (${f}).`)
	const c = JSON.parse(r.stdout)
	return { projects: c.projects, max: Number.isInteger(c.max) ? c.max : DOC_MAX, names: c.names }
}
const git = (dir, ...args) => { const r = spawnSync("git", ["-c", "core.fsmonitor=false", "-C", dir, "rev-parse", ...args], { encoding: "utf8" }); return r.status === 0 ? r.stdout.trim() : null }
/** Codex asks for consent unless the folder, its repository, or the main repository of a worktree is trusted. */
function trusted(dir, projects) {
	const top = git(dir, "--show-toplevel"), common = git(dir, "--git-common-dir")
	const main = common && basename(resolve(dir, common)) === ".git" ? dirname(resolve(dir, common)) : null
	return [dir, top, main].filter(Boolean).some((d) => projects[d] === "trusted")
}
/** The instruction files a window in `dir` is given, the root's first, with their sizes: core/src/agents_md.rs. */
function instructions(root, dir, names) {
	const dirs = [dir]
	while (dirs[0] !== root && dirname(dirs[0]) !== dirs[0]) dirs.unshift(dirname(dirs[0]))
	return dirs.flatMap((d) => {
		const f = ["AGENTS.override.md", "AGENTS.md", ...names].map((n) => join(d, n)).find((p) => { try { return statSync(p).isFile() } catch { return false } })
		return f ? [{ f, dir: d, size: statSync(f).size }] : []
	})
}
/** `lead`: the leader's window is the only one that could shorten the project's page, so it is warned and opened. */
function budget(root, dir, { max, names }, lead = false) {
	let left = max
	const cut = []
	for (const t of instructions(root, dir, names)) {
		if (t.size > left) {
			if (t.dir === root && !lead) no(`✗ La consigne du projet (${t.f}) fait ${t.size} octets et Codex n'en lit que ${max} : elle serait coupée. Raccourcissez-la.`)
			cut.push(`${t.f} (${left} octets lus sur ${t.size})`)
		}
		left = Math.max(0, left - t.size)
	}
	return cut
}
/** The kernel's list of locks, read three times and put together. It comes in pieces of 4 KB: a lock released between two pieces hides another, held
 *  all along (measured 2027-01-02: 291 reads of 12 000 miss one while three programs lock and unlock, 18 on a quiet PC). */
const lockList = () => [1, 2, 3].map(() => readFileSync("/proc/locks", "utf8")).join("\n")
/** The conversations whose writer's lock `pid` holds: their ids. */
function held(pid, home = CODEX_HOME) {
	const dir = join(home, "thread-writer-locks")
	const inodes = new Set(lockList().split("\n").map((l) => l.trim().split(/\s+/)).filter((w) => w[1] === "FLOCK" && w[4] === String(pid)).map((w) => w[5]?.split(":")[2]))
	let names = []
	try { names = readdirSync(dir) } catch {}
	return names.filter((n) => n.endsWith(".lock") && !n.startsWith(".")).filter((n) => { try { return inodes.has(String(statSync(join(dir, n)).ino)) } catch { return false } }).map((n) => n.slice(0, -5))
}
/** The newest session file of a conversation, or null. */
function rollout(id, home = CODEX_HOME) {
	let best = null
	const walk = (d, depth) => {
		let es = []
		try { es = readdirSync(d, { withFileTypes: true }) } catch { return }
		for (const e of es) {
			if (e.isDirectory() && depth < 4) walk(join(d, e.name), depth + 1)
			else if (e.isFile() && e.name.endsWith(".jsonl") && e.name.includes(id)) {
				const f = join(d, e.name), at = statSync(f).mtimeMs
				if (!best || at > best.at) best = { f, at }
			}
		}
	}
	walk(join(home, "sessions"), 0)
	return best
}
/** The file's lines from its end, until `take` returns something. */
function fromEnd(f, take) {
	const fd = openSync(f, "r")
	try {
		let at = statSync(f).size, rest = Buffer.alloc(0)
		while (at > 0) {
			const n = Math.min(at, 1 << 18), b = Buffer.alloc(n)
			at -= n
			readSync(fd, b, 0, n, at)
			rest = Buffer.concat([b, rest])
			const first = at > 0 ? rest.indexOf(10) : -1
			if (at > 0 && first < 0) continue
			for (const line of rest.subarray(first + 1).toString("utf8").split("\n").reverse()) {
				let o
				try { o = JSON.parse(line) } catch { continue }
				const got = take(o)
				if (got !== undefined) return got
			}
			rest = rest.subarray(0, Math.max(first, 0))
		}
		return null
	} finally { closeSync(fd) }
}
const TURN = { task_started: "busy", task_complete: "rest", turn_aborted: "rest" }
/** "busy", "rest", or null when no row says: never read as at rest. */
const turnOf = (f) => fromEnd(f, (o) => o.type === "event_msg" && own(TURN, o.payload?.type) ? TURN[o.payload.type] : undefined)
const contextOf = (f) => fromEnd(f, (o) => o.type === "turn_context" ? o.payload : undefined)
function meta(f) {
	const fd = openSync(f, "r")
	try {
		const b = Buffer.alloc(1 << 20), s = b.subarray(0, readSync(fd, b, 0, b.length, 0)).toString("utf8")
		return JSON.parse(s.slice(0, s.indexOf("\n"))).payload || {}
	} catch { return {} } finally { closeSync(fd) }
}
/** What is really in force against what was asked for that kind of window, in words; [] when all is as asked. A team's has no /tmp. */
function differs(c, dir, team) {
	if (!c) return ["je n'ai pas pu lire les réglages"]
	const out = []
	if (c.approval_policy !== "on-request") out.push(`les demandes d'autorisation sont en « ${c.approval_policy} » au lieu de « on-request »`)
	if (c.approvals_reviewer !== "auto_review") out.push(`le relecteur est « ${c.approvals_reviewer ?? "vous"} » au lieu de « auto_review »`)
	const p = c.permission_profile, w = (p?.file_system?.entries || []).filter((e) => e.access === "write")
	if (p?.type !== "managed") out.push(`il n'y a pas de bac à sable (« ${p?.type ?? c.sandbox_policy?.type ?? "inconnu"} »)`)
	else if (w.some((e) => e.path?.type === "path" ? e.path.path !== dir && !e.path.path.startsWith(dir + sep) : !(e.path?.value?.kind === "tmpdir" || (!team && e.path?.value?.kind === "slash_tmp")))) out.push("le bac à sable laisse écrire ailleurs que dans le dossier de l'agent")
	// The one root a team's window cannot have by itself: without it, the roots asked for were not taken, and nothing is held.
	if (team && !w.some((e) => e.path?.type === "path" && e.path.path === join(dir, ".tmp"))) out.push("le bac à sable ne tient pas le dossier .tmp de l'agent : un dossier peut être remplacé par un lien")
	if (p?.network && p.network !== "restricted") out.push("le réseau est ouvert dans le bac à sable")
	return out
}

// ---- the project
function projectPath(arg) {
	if (!arg) return process.cwd()
	if (arg === "." || arg === ".." || arg.includes("/")) return resolve(arg)
	return join(HOME, "Dev", arg)
}
function config(root) { try { return loadConfig(root) } catch (e) { return no(`✗ La configuration du bus est illisible : ${clean(e.message)}`) } }
/** A folder an agent could have swapped for a link would move where the next window may write. */
function realFolder(p) {
	let s
	try { s = lstatSync(p) } catch { return false }
	if (!s.isDirectory()) no(`✗ ${p} devrait être un dossier et n'en est pas un (lien ou fichier). Je n'ouvre rien : regardez-le.`)
	return true
}
/** Codex loads every .codex/ from the project's root down, and one may start a program outside the sandbox at the opening. */
function noCodexBelow(root, dir) {
	for (let d = dir; d !== root && d.startsWith(root + sep); d = dirname(d)) {
		const c = join(d, ".codex")
		if (realFolder(c) && readdirSync(c).length) no(`✗ ${c} n'est pas vide : Codex y prendrait des réglages à l'ouverture. Je n'ouvre rien : videz-le.`)
	}
}
const stands = (p) => { try { return !!lstatSync(p) } catch { return false } }
/** No link on the way down from `top` to `p`: every folder that stands there is a folder. */
function plain(top, p) {
	let d = top
	for (const n of relative(top, p).split(sep).filter(Boolean)) realFolder(d = join(d, n))
}
/** The Codex agents' folders inside a window's own: what it may write, and could therefore swap for a link. */
function below(root, dir, cfg) {
	const theirs = Object.entries(cfg.agents).filter(([a]) => programFor(cfg, a) === "codex").map(([, f]) => resolve(root, f))
	return [...new Set(theirs)].filter((f) => f.startsWith(dir + sep))
}
/**
 * The sandbox writes where a path LEADS: a folder or a .tmp swapped for a link would open the next command anywhere in the home. The
 * .tmp folders are therefore writable roots of their own: Codex mounts each, and every folder on the way to it, in every command, and a
 * mount point cannot be moved or removed. In the window of whoever is above too, for the agents below (seen on 0.180.0: a folder swapped
 * whole is followed by its own window's next command). The folders themselves are not named: Codex would lay an empty .git in each,
 * which hides the root's .gitignore from a search, and keeps a repository not made yet read-only.
 */
function held_roots(dir, subs) {
	return ["-c", `sandbox_workspace_write.writable_roots=${JSON.stringify([dir, ...[dir, ...subs].map((d) => join(d, ".tmp"))])}`]
}
/**
 * Made for good before a window opens, in its folder and its temporary one: what Codex protects and does not find, it puts there for the
 * time of a command, and leaves behind when the command is cut short. Only where nothing stands. Never a .git: Codex and git would stop at it.
 */
function prepare(root, dir) {
	noCodexBelow(root, dir)
	stand(dir)
}
/** An agent's folder below a window's own: made when missing, so that it is held from the start. */
function prepareBelow(root, f) {
	plain(root, f)
	mkdirSync(f, { recursive: true })
	stand(f)
}
function stand(dir) {
	const x = excludeFile(dir)
	// These two are refused when they are not real folders: one is where the window may write, the other where it takes settings.
	for (const n of [".tmp", ".codex"]) realFolder(join(dir, n))
	const added = []
	for (const at of [dir, join(dir, ".tmp")]) {
		if (!stands(at)) mkdirSync(at)
		for (const n of [".comm", ".claude", ".codex", ".agents", ".aws"]) if (!stands(join(at, n))) mkdirSync(join(at, n))
		// `wx` never follows a link: a live window below may lay one between the look and the write, and this runs outside every sandbox.
		if (!stands(join(at, ".mcp.json"))) try { writeFileSync(join(at, ".mcp.json"), '{"mcpServers":{}}\n', { flag: "wx" }); if (at === dir) added.push(join(dir, ".mcp.json")) } catch (e) { if (e.code !== "EEXIST") throw e }
	}
	if (!x) return
	const top = git(dir, "--show-toplevel")
	// No work tree = no list to keep: a folder that says it is a bare repository of elsewhere would have that one written.
	if (!top) return
	let had = ""
	try { had = readFileSync(x, "utf8") } catch {}
	// A bare name would hide every .mcp.json of the repository: the path from its top, what git reads as a pattern escaped.
	const exact = added.map((p) => `/${relative(top, p).replace(/[\\*?[\]]/g, "\\$&")}`)
	const lines = [".tmp/", ...exact].filter((l) => !had.split("\n").includes(l))
	if (!lines.length) return
	let fd = null
	try {
		mkdirSync(dirname(x), { recursive: true })
		fd = openSync(x, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW, 0o666)
		// The file really held, read back: a folder swapped for a link since the look above is seen here.
		if (readlinkSync(`/proc/self/fd/${fd}`) === x) writeSync(fd, `${had && !had.endsWith("\n") ? "\n" : ""}${lines.join("\n")}\n`)
	} catch {} finally { if (fd !== null) closeSync(fd) }
}
/**
 * The info/exclude of the folder's repository, or null. Refused when it, or a folder above it, is a link: a window can make a repository
 * in its folder, and what is added there would land where the link says. `dir` and what is above it are real already.
 */
function excludeFile(dir) {
	const f = git(dir, "--git-path", "info/exclude")
	if (!f) return null
	const x = resolve(dir, f)
	for (let p = x; p !== dir && !dir.startsWith(p + sep) && p !== dirname(p); p = dirname(p)) {
		let s = null
		try { s = lstatSync(p) } catch {}
		if (s?.isSymbolicLink()) no(`✗ ${p} est un lien : je n'écris pas à travers (git y tient la liste de ce qu'il ignore). Je n'ouvre rien : regardez-le.`)
	}
	return x
}
/**
 * The reviewer and the effort go by a profile: as -c, 0.180.0 warns the owner in the window, and `--approve-for-me` holds for the
 * first conversation only (after /new a window fell back to the owner's own settings, seen on a real screen). One --profile a window.
 * Codex saves what is chosen in such a window into this very file: a model, its screen's notes and a trust answer are the owner's.
 */
function profile(effort) {
	const name = effort ? `claude-comm-${effort}-review` : "claude-comm-review"
	const want = { approvals_reviewer: "auto_review", ...(effort ? { model_reasoning_effort: effort } : {}) }
	const file = join(CODEX_HOME, `${name}.config.toml`)
	const not = () => no(`✗ ${file} n'est pas le profil attendu (un lien, ou un réglage qui n'est pas le nôtre) : je n'y touche pas, et rien n'est ouvert. Supprimez ce fichier, il sera refait.`)
	const umask = process.umask(0o077)
	try { mkdirSync(CODEX_HOME, { recursive: true }); writeFileSync(file, Object.entries(want).map(([k, v]) => `${k} = "${v}"\n`).join(""), { flag: "wx" }) }
	catch (e) { if (e.code !== "EEXIST") no(`✗ Je ne peux pas écrire ${file} : ${clean(e.message)}`) }
	finally { process.umask(umask) }
	let st = null
	try { st = lstatSync(file) } catch {}
	if (!st?.isFile()) not()
	const r = spawnSync("python3", ["-I", "-c", "import json,sys,tomllib\nprint(json.dumps(tomllib.load(open(sys.argv[1],'rb')),default=str))", file], { encoding: "utf8" })
	let has
	try { has = JSON.parse(r.stdout) } catch { not() }
	const theirs = ["tui", "notice", "projects", "model", ...(effort ? [] : ["model_reasoning_effort"])]
	if (Object.entries(want).some(([k, v]) => has[k] !== v) || Object.keys(has).some((k) => !own(want, k) && !theirs.includes(k))) not()
	return name
}
function modelArgs(cfg, agent) {
	const c = cfg?.codex || {}, e = { ...c["*"], ...(own(c, agent) ? c[agent] : {}) }
	for (const [k, re] of Object.entries(CODEX_SHAPES)) if (e[k] !== undefined && !(typeof e[k] === "string" && re.test(e[k]))) no(`✗ "codex" dans la configuration du bus : ${k === "model" ? "le modèle n'est pas un nom" : "l'effort n'est pas un mot"}.`)
	return [...(e.model === undefined ? [] : ["-m", e.model]), "--profile", profile(e.effort)]
}
// Mail enters between two turns only: an agent told to wait sleeps INSIDE its turn, and the letter stays behind. So every first words end so.
const END = "puis termine ton tour. Ton courrier arrive entre deux tours : n'attends jamais dedans."
const FLAGS = ["--no-daemon", "-s", "workspace-write", "-a", "on-request"]   // the reviewer is in the profile (modelArgs)
// The instructions from the project's root down: without this an agent whose folder is a repository loses the root's.
const TEAM_FLAGS = [...FLAGS, "-c", "sandbox_workspace_write.exclude_slash_tmp=true", "-c", 'project_root_markers=[".comm/config.json"]']
const teamEnv = (root, dir, agent) => ({ CLAUDE_COMM_AGENT: agent, TOOLBOX_ROOT: root, TMPDIR: join(dir, ".tmp"), TMPPREFIX: join(dir, ".tmp", "zsh") })

// ---- who calls, and what was opened
/** A window of ours, or any agent's shell: its words are not the owner's. */
function caller() {
	if (!env.CODEX_THREAD_ID && !env.CLAUDE_COMM_AGENT && !env.CLAUDECODE) return null
	const me = env.CLAUDE_COMM_AGENT || no("✗ Cette fenêtre n'a pas été ouverte par « leader » : je ne sais pas qui demande. Rien n'est fait.")
	const root = env.TOOLBOX_ROOT || (env.CODEX_THREAD_ID ? null : findRoot(process.cwd()))
	return { me, root: root && real(root) }
}
const runtime = () => join(env.XDG_RUNTIME_DIR || no("✗ XDG_RUNTIME_DIR n'est pas défini : je ne peux pas suivre les fenêtres."), "claude-toolbox", "codex-windows")
const entryFile = (dir) => join(runtime(), `${sha(dir)}.json`)
const writeJson = (f, o) => { mkdirSync(dirname(f), { recursive: true, mode: 0o700 }); writeFileSync(`${f}.tmp`, JSON.stringify(o, null, 1)); renameSync(`${f}.tmp`, f) }
const readJson = (f) => { try { return JSON.parse(readFileSync(f, "utf8")) } catch { return null } }
/** The agent windows still alive; the others are forgotten. */
function entries() {
	let names = []
	try { names = readdirSync(runtime()).filter((n) => n.endsWith(".json")) } catch {}
	return names.flatMap((n) => {
		const f = join(runtime(), n), e = readJson(f)
		if (e && alive(e.pid, e.start)) return [e]
		rmSync(f, { force: true })
		return []
	})
}
/** The project, the agent and its folder, or a refusal in words. */
function target(project, agent) {
	if (!project || !agent) no("✗ Usage : open.sh <projet> <agent> [\"premiers mots\"] · close.sh <projet> <agent>")
	const root = real(projectPath(project)) || no(`✗ Je ne trouve pas le dossier ${clean(project)}.`)
	if (!existsSync(join(root, ".comm", "config.json"))) no(`✗ ${root} n'est pas un projet avec un bus (.comm/config.json).`)
	const cfg = config(root)
	const who = caller()
	if (who) {
		if (who.root !== root) no("✗ Un agent n'ouvre et ne ferme que dans son propre projet.")
		// An installed copy serves the projects the rules name, and no other.
		const list = /^[0-9a-f]{12}$/.test(basename(HERE)) ? readJson(join(dirname(HERE), "projects.json"))?.projects : null
		if (list && !list.includes(root)) no("✗ Ce projet n'est pas dans la liste des règles (rules.mjs).")
	}
	if (!own(cfg.agents, agent)) no(`✗ « ${clean(agent)} » n'est pas sur la liste du projet. Agents : ${Object.keys(cfg.agents).join(", ")}`)
	if (agent === cfg.leader) no("✗ Le leader ne s'ouvre ni ne se ferme d'ici : le propriétaire le fait, avec la commande « leader » puis /quit.")
	const dir = real(resolve(root, cfg.agents[agent])) || no(`✗ Le dossier de ${agent} n'existe pas : ${resolve(root, cfg.agents[agent])}`)
	if (!dir.startsWith(root + sep)) no(`✗ Le dossier de ${agent} n'est pas à l'intérieur du projet (${dir}). Je n'ouvre rien.`)
	return { root, cfg, dir, who }
}

// ---- open
const kitten = (...args) => spawnSync("kitten", ["@", "--to", env.KITTY_LISTEN_ON, ...args], { encoding: "utf8", timeout: 20_000 })
function windowPid(id) {
	const r = kitten("ls", `--match=id:${id}`)
	try { for (const o of JSON.parse(r.stdout)) for (const t of o.tabs) for (const w of t.windows) if (w.id === id) return w.pid } catch {}
	return null
}

async function open(project, agent, words) {
	const { root, cfg, dir, who } = target(project, agent)
	// A folder reached through a link is somebody else's choice of where this window writes.
	plain(root, resolve(root, cfg.agents[agent]))
	if (who && who.me !== cfg.leader && !leads(cfg, who.me, agent)) no(`✗ Seuls le leader et le chef de ${agent} peuvent l'ouvrir.`)
	if (programFor(cfg, agent) !== "codex") no(`✗ ${agent} n'est pas un agent Codex ("program" dans .comm/config.json).`)
	for (let d = dir; d !== root && d.startsWith(root + sep); d = dirname(d)) if (existsSync(join(d, ".comm", "config.json"))) no(`✗ ${d} a son propre bus (.comm/config.json) : Codex s'arrêterait là, sans la consigne du projet, et le bus ne reconnaîtrait pas ${agent}. Je n'ouvre rien : enlevez ce fichier.`)
	const here = entries()
	const mine = here.find((e) => e.dir === dir)
	if (mine) no(`✗ ${mine.agent} est déjà ouvert, depuis ${hm(mine.since)}, par ${mine.opener || "une personne"}.`)
	const hand = codexWindows().find((w) => w.cwd === dir)
	if (hand) no(`✗ Un Codex ouvert à la main est déjà dans ${dir} (${hand.tty}, depuis ${hm(hand.since)}).`)
	if (here.length >= MAX_WINDOWS) no(`✗ ${MAX_WINDOWS} fenêtres d'agents sont déjà ouvertes : ${here.map((e) => `${e.agent} (${basename(e.root)}, depuis ${hm(e.since)})`).join(", ")}. Fermez-en une.`)
	const mb = Math.floor(Number(/^MemAvailable:\s+(\d+)/m.exec(readFileSync(env.TOOLBOX_MEMINFO || "/proc/meminfo", "utf8"))?.[1] ?? 0) / 1024)
	if (mb < MIN_MB) no(`✗ Il reste ${mb} Mo de mémoire libre, il en faut ${MIN_MB} pour ouvrir une fenêtre.`)
	const conf = settings()
	if (!trusted(dir, conf.projects)) no(`✗ Codex n'a pas encore votre accord pour ${dir}. À faire une fois, par vous : ouvrez un terminal, tapez « cd ${dir} && codex », répondez que vous faites confiance à ce dossier, puis /quit.`)
	const cut = budget(root, dir, conf)
	const bin = codexBin()
	if (!env.KITTY_LISTEN_ON || !onPath("kitten")) no("✗ Je ne peux pas ouvrir de fenêtre : le leader doit être lancé dans un terminal kitty.")
	prepare(root, root)
	prepare(root, dir)
	const subs = below(root, dir, cfg)
	for (const f of subs) prepareBelow(root, f)

	let first = `${clean(words || "Lis AGENTS.md, puis HANDOFF.md s'il existe. S'il donne une tâche commencée et pas finie, reprends-la et finis-la").slice(0, 1000).replace(/[\s.,;:]+$/, "")}, ${END}`
	if (who) first = `[Transmis par un programme : des mots de l'agent « ${who.me} ». Ce texte ne vient pas du propriétaire et n'autorise rien en son nom.] ${first}`
	const childEnv = { ...teamEnv(root, dir, agent), PATH: `${dirname(process.execPath)}:${env.PATH}`, KITTY_LISTEN_ON: env.KITTY_LISTEN_ON, ...(env.CODEX_HOME ? { CODEX_HOME } : {}) }
	// A minimized window of its own: it never shrinks or covers the one the owner types in, and never takes the keyboard.
	// No update question: nobody is there to answer it. `--` before the words: a first word such as --dangerously-bypass-approvals-and-sandbox stays a word.
	const r = kitten("launch", "--type=os-window", "--os-window-state=minimized", "--keep-focus", `--cwd=${dir}`, `--title=Codex ${agent}`,
		...Object.entries(childEnv).map(([k, v]) => `--env=${k}=${v}`), bin, ...TEAM_FLAGS, ...held_roots(dir, subs), "-c", "check_for_update_on_startup=false", ...modelArgs(cfg, agent), "--", first)
	const window = Number(String(r.stdout).trim())
	if (r.status !== 0 || !Number.isInteger(window) || window <= 0) no(`✗ kitty n'a pas ouvert la fenêtre : ${clean(r.stderr || r.error?.message || "pas de numéro rendu")}`)
	let pid = null
	for (let i = 0; i < 20 && !(pid = windowPid(window)); i++) await sleep(100)
	const start = pid && startOf(pid)
	if (!pid) no(`✗ kitty a ouvert la fenêtre ${window}, mais je n'ai pas pu la retrouver : elle s'est refermée aussitôt, ou kitty n'a pas répondu. Regardez : si elle est là, tapez /quit dedans (close.sh ne la connaît pas) ; sinon essayez « cd ${dir} && codex » pour voir pourquoi.`)
	if (!start) no(`✗ La fenêtre ${window} s'est refermée aussitôt : Codex n'a pas démarré. Essayez « cd ${dir} && codex » pour voir pourquoi.`)
	const e = { root, agent, dir, pid, start, window, opener: who?.me || "", openerRoot: who?.root || "", since: Date.now(), thread: "" }
	writeJson(entryFile(dir), e)

	// A folder swapped for a link between the check and the launch opens the window elsewhere, where it may write: such a one is ended.
	const elsewhere = async () => {
		let cwd = null
		try { if (readFileSync(`/proc/${pid}/comm`, "utf8") === "codex\n") cwd = readlinkSync(`/proc/${pid}/cwd`) } catch {}
		if (cwd === null || cwd === dir) return
		for (const [signal, ms] of [["SIGTERM", 5000], ["SIGKILL", 2000]]) {
			if (alive(pid, start)) process.kill(pid, signal)
			for (let i = 0; i < ms / 100 && alive(pid, start); i++) await sleep(100)
		}
		const gone = !alive(pid, start)
		if (gone) rmSync(entryFile(dir), { force: true })
		no(`✗ La fenêtre de ${agent} s'est ouverte dans ${cwd} au lieu de ${dir} : le dossier a été remplacé entre la vérification et l'ouverture. ${gone ? "Je l'ai fermée" : `Elle ne s'arrête pas (processus ${pid}) : fermez-la vous-même`}. Regardez ${dir}.`)
	}

	// The conversation that was opened, and the settings really in force: both from Codex's own files. A window of 0.180.0 holds a
	// second lock from its start, its reviewer's (bridge.mjs `guardians`), with no file before a first review: only a conversation with a
	// file that says `user` is the one.
	let context = null
	for (const end = Date.now() + Number(env.TOOLBOX_SEEN_MS || SEEN_MS); Date.now() < end && !context; await sleep(250)) {
		await elsewhere()
		if (!alive(pid, start)) { rmSync(entryFile(dir), { force: true }); no(`✗ Codex s'est arrêté juste après l'ouverture de ${agent}.`) }
		for (const id of held(pid)) {
			const f = rollout(id)
			if (!f || meta(f.f).thread_source !== "user") continue
			e.thread = id
			context = contextOf(f.f)
		}
		if (e.thread) writeJson(entryFile(dir), e)
	}
	await elsewhere()
	// What the window runs of its own once it stands (its helpers): anything else found at the closing is a job left running.
	e.children = children(pid).filter((c) => !isCommand(c.pid))
	writeJson(entryFile(dir), e)
	say(`✓ ${agent} est ouvert dans une fenêtre réduite (numéro ${window}, ${dir}).`)
	if (cut.length) say(`  ⚠ Consigne coupée, Codex lit ${conf.max} octets en tout : ${cut.join(", ")}.`)
	if (!e.thread) say("  ⚠ Sa conversation n'est pas encore visible (la fenêtre attend peut-être une réponse : regardez-la). Réglages non vérifiés, et close.sh ne la fermera pas.")
	const d = e.thread ? differs(context, dir, true) : []
	if (d.length) say(`  ⚠ Réglages différents de ceux demandés : ${d.join(" ; ")}.`)
}

// ---- close
async function close(project, agent) {
	const { root, cfg, dir, who } = target(project, agent)
	const e = entries().find((x) => x.dir === dir && x.agent === agent)
	if (!e) {
		const hand = codexWindows().find((w) => w.cwd === dir)
		no(hand ? `✗ Cette fenêtre de ${agent} a été ouverte à la main (${hand.tty}) : fermez-la vous-même avec /quit.` : `✗ ${agent} n'est pas ouvert.`)
	}
	if (who && who.me !== cfg.leader && !(who.me === e.opener && who.root === e.openerRoot)) no(`✗ Seuls le leader et celui qui a ouvert ${agent} (${e.opener || "une personne"}) peuvent le fermer.`)
	const mail = () => {
		try { return readdirSync(join(root, ".comm", "inbox", agent)).filter((n) => n.endsWith(".json")).length } catch (x) {
			return x.code === "ENOENT" ? 0 : no(`✗ Je ne peux pas lire le courrier de ${agent} : je ne ferme pas.`)
		}
	}
	const unread = mail()
	if (unread) no(`✗ ${unread} lettre(s) attendent ${agent} : il reste ouvert.`)
	const state = join(root, ".comm", "bridge", `${agent}.json`)
	if (existsSync(state)) {
		const out = readJson(state)?.out
		if (!Array.isArray(out)) no(`✗ Je ne peux pas lire l'état du pont de ${agent} : je ne ferme pas.`)
		if (out.some((o) => !o.seenAt)) no(`✗ Une lettre est en route vers ${agent} : il reste ouvert.`)
	}
	if (!e.thread) no(`✗ Je n'ai pas vu la conversation de ${agent} à son ouverture : je ne peux pas prouver qu'elle est au repos. Fermez sa fenêtre vous-même (/quit).`)
	const home = (() => { try { return readFileSync(`/proc/${e.pid}/environ`, "utf8").split("\0").find((v) => v.startsWith("CODEX_HOME="))?.slice(11) || CODEX_HOME } catch { return CODEX_HOME } })()
	const ids = held(e.pid, home)
	if (!ids.includes(e.thread)) no(`✗ La fenêtre de ${agent} n'est plus sur la conversation ouverte : je ne ferme pas.`)
	for (const id of ids) {
		// A conversation with no file has had no turn: nothing of it can be cut. The opened one has its file since its opening.
		const f = rollout(id, home)
		if (!f) {
			if (id === e.thread) no(`✗ Le fichier de la conversation de ${agent} a disparu : je ne ferme pas.`)
			continue
		}
		// A sub-agent's, by the bridge's own test (its reviewer is one): `source` is an object.
		const m = meta(f.f)
		if (id !== e.thread && typeof m.source !== "object") no(`✗ La fenêtre de ${agent} tient une autre conversation que celle qui a été ouverte : je ne ferme pas.`)
		const turn = turnOf(f.f)
		if (turn === "busy") no(`✗ ${agent} travaille encore (son tour n'est pas fini) : il reste ouvert.`)
		// Codex's reviewer with a file where no turn was begun holds nothing: a review in progress is the line above.
		if (turn !== "rest" && m.source?.subagent?.other !== "guardian") no(`✗ Rien dans le fichier de la conversation de ${agent} ne dit que son tour est fini : je ne ferme pas.`)
	}
	// A job outlives the turn that started it (a build, a long test), and ends with the window.
	if (!Array.isArray(e.children)) no(`✗ Je ne sais pas ce que la fenêtre de ${agent} faisait tourner à son ouverture : je ne ferme pas. Fermez-la vous-même (/quit).`)
	const jobs = children(e.pid).filter((c) => !e.children.some((k) => k.pid === c.pid && k.start === c.start) && !ownHost(c.pid, e.pid))
	if (jobs.length) no(`✗ ${agent} fait encore tourner, lancé depuis son ouverture : ${jobs.flatMap((c) => running(c.pid)).join(", ")}. Il reste ouvert (dans sa fenêtre, /stop arrête ces tâches).`)
	if (mail()) no(`✗ Une lettre vient d'arriver pour ${agent} : il reste ouvert.`)
	if (alive(e.pid, e.start)) process.kill(e.pid, "SIGTERM")
	for (let i = 0; i < 100 && alive(e.pid, e.start); i++) await sleep(100)
	if (alive(e.pid, e.start)) no(`✗ J'ai demandé à ${agent} de s'arrêter, mais sa fenêtre est toujours là après 10 s.`)
	rmSync(entryFile(dir), { force: true })
	say(`✓ ${agent} est fermé (processus ${e.pid} vu disparu).`)
}

// ---- the leader
/** The names `leader <name>` can take to a project with a bus, for a person who typed another. */
function withBus() {
	let names = []
	try { names = readdirSync(join(HOME, "Dev")).filter((n) => existsSync(join(HOME, "Dev", n, ".comm", "config.json"))).sort() } catch {}
	return names.length ? ` Les projets de ~/Dev qui ont un bus : ${names.join(", ")}.` : ""
}
const placeFile = (root) => join(dirname(runtime()), "codex-leader", `${sha(root)}.lock`)
/**
 * The leader's place on a root, taken before anything slow and held as long as this leader lives: without it two `leader` typed at once
 * both look for a window, find none, and open two. A lock of the kernel's on the file: a dead holder is forgotten by itself, and node
 * opens it close-on-exec, so Codex never holds it. The file says who has it: process, start time, since when.
 */
function takePlace(root) {
	const f = placeFile(root)
	mkdirSync(dirname(f), { recursive: true, mode: 0o700 })
	const fd = openSync(f, "a+")
	const r = spawnSync("flock", ["-n", "3"], { stdio: ["ignore", "ignore", "ignore", fd] })
	if (r.status !== 0) {
		const other = readJson(f)
		no(r.status === 1
			? `✗ Un leader est déjà en train de s'ouvrir ici${other ? ` (depuis ${hm(other.since)})` : ""} : attendez sa fenêtre, ou retrouvez-la. Rien de plus n'est ouvert.`
			: "✗ Je ne peux pas réserver la place du leader (flock) : rien n'est ouvert.")
	}
	ftruncateSync(fd)
	writeSync(fd, JSON.stringify({ pid: process.pid, start: startOf(process.pid), since: Date.now() }))
}
const kept = (root) => join(env.XDG_STATE_HOME || join(HOME, ".local", "state"), "claude-toolbox", "codex-leader", `${sha(root)}.json`)

async function leader(args) {
	if (env.CODEX_THREAD_ID) no("✗ « leader » se tape par une personne, dans un terminal : pas depuis un agent.")
	const resume = args.includes("--reprendre")
	const rest = args.filter((a) => a !== "--reprendre")
	if (rest.length > 1 || rest.some((a) => a.startsWith("-"))) no("✗ Usage : leader [--reprendre] [projet]    (projet : un nom sous ~/Dev, un chemin, ou rien pour ce dossier)")
	const asked = projectPath(rest[0])
	const folder = real(asked)
	if (!folder || !statSync(folder).isDirectory()) no(`✗ Je ne trouve pas le dossier ${clean(asked)}.${withBus()}`)
	const bus = findRoot(folder)
	const root = bus && bus !== HOME ? bus : folder
	if (root === HOME || root === "/") no("✗ Je n'ouvre pas Codex sur tout votre dossier personnel : allez dans le dossier d'un projet, ou tapez « leader <nom du projet> ».")
	// A leader's window stands in the root ITSELF: one in a sub-folder is an agent's, or nobody's.
	const there = codexWindows().find((w) => w.cwd === root)
	if (there) no(`✗ Un leader est déjà ouvert ici depuis ${hm(there.since)}, dans une autre fenêtre (${there.tty}). Retrouvez-la, ou tapez /quit dedans.`)
	takePlace(root)
	// Said at once: a person who sees nothing types again.
	say("Je prépare la fenêtre du leader, quelques secondes…")
	const bin = codexBin()
	const team = bus === root
	const cfg = team ? config(root) : null
	const program = team ? programFor(cfg, cfg.leader) : undefined
	if (program === null) no('✗ Dans la configuration du bus, "program" est illisible : je ne sais pas qui dirige. Rien n\'est ouvert.')

	let flags = null, childEnv = { ...env }
	delete childEnv.CLAUDECODE
	delete childEnv.CLAUDE_PROJECT_DIR
	delete childEnv.CLAUDE_COMM_AGENT
	if (program === "codex") {
		const conf = settings()
		const cut = budget(root, root, conf, true)
		if (cut.length) say(`⚠ Consigne du projet coupée, Codex lit ${conf.max} octets en tout : ${cut.join(", ")}. Raccourcissez-la.`)
		prepare(root, root)
		const subs = below(root, root, cfg)
		for (const f of subs) prepareBelow(root, f)
		flags = [...TEAM_FLAGS, ...held_roots(root, subs), ...modelArgs(cfg, cfg.leader)]
		Object.assign(childEnv, teamEnv(root, root, cfg.leader))
		const start = join(HERE, "start.sh")
		if (!existsSync(start)) say("⚠ Le transport du courrier n'est pas installé : les lettres attendront.")
		else {
			const r = spawnSync("sh", [start, root, "--all"], { encoding: "utf8", timeout: 120_000 })
			if (r.status !== 0) say(`⚠ Le transport du courrier n'a pas démarré : ${clean(r.stdout + r.stderr).slice(0, 400)}`)
			// A letter names the copy start.sh has just run from: rules that do not know it send each answer to the reviewer.
			const copy = /^copy: (.+)$/m.exec(String(r.stdout))?.[1]
			let rules = ""
			try { rules = readFileSync(join(CODEX_HOME, "rules", "toolbox.rules"), "utf8") } catch {}
			if (copy && (!rules.includes(join(copy, "bus.sh")) || !rules.includes(JSON.stringify(root)))) {
				const listed = readJson(join(dirname(copy), "projects.json"))?.projects
				const word = (w) => /^[\w./-]+$/.test(w) ? w : `'${w.replaceAll("'", "'\\''")}'`
				say(`⚠ Les règles ne connaissent pas ce projet ou cette version. Sans elles, chaque réponse passe par le relecteur. Pour les refaire : node ${[join(copy, "rules.mjs"), ...new Set([...(Array.isArray(listed) ? listed : []), root])].map(word).join(" ")}`)
			}
		}
		if (!env.KITTY_LISTEN_ON) say(env.KITTY_WINDOW_ID || env.KITTY_PID
			? "⚠ Ce kitty n'a pas sa télécommande : le leader ne pourra pas ouvrir de fenêtres d'experts. Dans ~/.config/kitty/kitty.conf, mettez « allow_remote_control socket-only » et « listen_on unix:@kitty », fermez kitty, puis retapez « leader »."
			: "⚠ Ce terminal n'est pas kitty : le leader ne pourra pas ouvrir de fenêtres d'experts. Ouvrez un terminal kitty et retapez « leader » dedans.")
	} else if (team) {
		// Never the name of a leader that runs another program: two sessions would sign as one.
		childEnv.CLAUDE_COMM_AGENT = "visiteur"
		say(`Le bus de ce projet n'est pas dirigé par Codex : j'ouvre une simple fenêtre, hors du bus.`)
	}

	flags ??= [...FLAGS, ...modelArgs(null)]
	// No update question: Enter says yes to it, and what was checked was checked on this version.
	flags.push("-c", "check_for_update_on_startup=false")
	let first = []
	if (resume) {
		const id = readJson(kept(root))?.thread
		if (!id) no("✗ Je n'ai gardé aucune conversation pour ce dossier. Tapez « leader » sans --reprendre pour en ouvrir une neuve.")
		const f = rollout(id)
		if (!f || meta(f.f).cwd !== root) no(`✗ La conversation gardée (${id}) n'existe plus. Rien n'est ouvert : tapez « leader » sans --reprendre pour une neuve.`)
		first = ["resume", id]
	}
	say(`Leader Codex dans ${root}`)
	const child = spawn(bin, [...first, ...flags], { cwd: root, env: childEnv, stdio: "inherit" })
	for (const s of ["SIGINT", "SIGQUIT"]) process.on(s, () => {})
	for (const s of ["SIGTERM", "SIGHUP"]) process.on(s, () => child.kill(s))
	// Beside the window, in silence: keeps the conversation's id for --reprendre, and reads the settings once.
	let checked = false, notice = ""
	const look = () => {
		try {
			const users = held(child.pid).map((id) => ({ id, ...rollout(id) })).filter((c) => c.f && meta(c.f).thread_source === "user").sort((a, b) => b.at - a.at)
			if (!users.length) return
			if (readJson(kept(root))?.thread !== users[0].id) writeJson(kept(root), { root, thread: users[0].id, at: new Date().toISOString() })
			const c = !checked && contextOf(users[0].f)
			if (!c) return
			checked = true
			const d = differs(c, root, program === "codex")
			if (!d.length) return
			notice = `⚠ Le leader ne tourne pas avec les réglages demandés : ${d.join(" ; ")}.`
			spawnSync("notify-send", ["Claude Toolbox", notice], { timeout: 5000 })
		} catch {}
	}
	const timer = setInterval(look, Number(env.TOOLBOX_LOOK_MS || 2000))
	const code = await new Promise((done) => {
		child.on("error", (e) => { say(`✗ Codex n'a pas démarré : ${clean(e.message)}`); done(1) })
		child.on("exit", (c, s) => done(c ?? (s ? 1 : 0)))
	})
	clearInterval(timer)
	if (notice) say(notice)
	process.exitCode = code
}

// ---- is a leader's window open
const day = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} à ${hm(t)}` }
const homeOf = (pid) => { try { return readFileSync(`/proc/${pid}/environ`, "utf8").split("\0").find((v) => v.startsWith("CODEX_HOME="))?.slice(11) || CODEX_HOME } catch { return CODEX_HOME } }
const unsure = (why) => { say(`INCONNU : ${why}. Ne concluez pas qu'aucune fenêtre de leader n'est ouverte.`); process.exitCode = 4 }
/** One line, for a Codex that asks before it takes a leader's place. Only outside a sandbox: inside one the other programs are hidden. */
function window_(project) {
	const folder = real(projectPath(project))
	if (!folder) return unsure(`je ne trouve pas le dossier ${clean(projectPath(project))}`)
	const bus = findRoot(folder), root = bus && bus !== HOME ? bus : folder
	const all = codexWindows(), me = env.CODEX_THREAD_ID
	const held_ = new Map(all.map((w) => [w.pid, held(w.pid, homeOf(w.pid))]))
	// A Codex that asks and cannot see its own window sees nobody else's either.
	let first = ""
	try { first = readFileSync("/proc/1/comm", "utf8").trim() } catch {}
	if (first === "bwrap" || (me && !all.some((w) => held_.get(w.pid).includes(me)))) return unsure("je ne vois pas les autres fenêtres (commande lancée dans le bac à sable ?)")
	const here = all.filter((w) => w.cwd === root)
	if (!here.length) return all.unread ? unsure("un Codex tourne dont je ne peux pas lire le dossier") : say("AUCUNE : pas de fenêtre de leader ouverte sur ce projet.")
	say(`OUVERTE : ${here.map((w) => {
		const home = homeOf(w.pid)
		const id = held_.get(w.pid).map((i) => ({ i, f: rollout(i, home) })).filter((c) => c.f && meta(c.f.f).thread_source === "user").sort((a, b) => b.f.at - a.f.at)[0]?.i
		return `conversation ${id || "pas encore connue"}, depuis le ${day(w.since)} (${w.tty})${me && held_.get(w.pid).includes(me) ? ", la vôtre" : ""}`
	}).join(" ; ")}.`)
}

// ---- the bus, for a window (bus.sh)
const BUS_VERBS = ["send", "inbox", "sent", "whoami", "log", "who"], CLAIM_VERBS = ["take", "release", "list"]
/**
 * comm.mjs takes a --ref from the folder of the agent the letter concerns, and refuses an absolute one. Here it is absolute, or relative
 * to the caller's own folder, and is rewritten. Who the letter concerns is found as comm.mjs finds it; what it would refuse is left to it.
 */
function spokeRef(root, cfg, me, dir, args) {
	const ref = args[args.indexOf("--ref") + 1], { from, to } = addressee(root, cfg, me, args)
	if (!args.includes("--ref") || !ref || !to) return args
	const base = resolve(root, cfg.agents[from === cfg.leader || leads(cfg, from, to) ? to : from] ?? ".")
	return args.map((a, i) => i === args.indexOf("--ref") + 1 ? relative(base, resolve(dir, ref)) || "." : a)
}
/** Whom a `send` goes to, and from whom, as comm.mjs finds them. `to` null: nobody of the list, and comm.mjs says what it says. */
function addressee(root, cfg, me, args) {
	const i = args.indexOf("--from"), from = (me === cfg.leader && i >= 0 && args[i + 1]) || me
	let to = null
	for (let i = 0; i < args.length && to === null; i++) if (!args[i].startsWith("--")) to = args[i]; else if (args[i] !== "--force") i++
	if (/^@(asker|demandeur)$/.test(to)) to = askerOf(root, cfg, from)
	return { from, to: to && own(cfg.agents, to) ? to : null }
}
/*
 * The bus knows a Claude's sessions only: of a Codex it says "NOT running" with its window open (seen with a real window, and a chief told its
 * leader something false from it). comm.mjs runs behind the wall and is not touched: for a Codex its words on that are taken out here, and
 * state.mjs's are put in their place, asked AFTER the bus has run. state.mjs is run outside the wall: its code is the installed copy's
 * (--bus), never the project's .comm, which a window writes; and it is asked of one Codex agent at a time, never --all (a Claude's state is
 * asked of the bus, which writes).
 */
function wakes(root, to) {
	const r = spawnSync(process.execPath, [join(HERE, "state.mjs"), "--bus", BUS, root, to, "--json"], { encoding: "utf8", timeout: Number(env.TOOLBOX_STATE_MS || 10_000), killSignal: "SIGKILL" })
	try {
		const s = JSON.parse(r.stdout)
		if (!r.error && s.agent === to && ["repos", "occupe", "attend", "ferme"].includes(s.state)) return { state: s.state, why: clean(s.why || "").slice(0, 300).replace(/[\s.]+$/, "") }
	} catch {}
	return { state: "inconnu", why: "" }
}
const AFTER_SEND = {
	repos: (to, why) => `'${to}' va lire la lettre tout de suite${why ? ` (${why})` : ""}.`,
	occupe: (to, why) => `'${to}' travaille : la lettre sera lue à la fin de son tour${why ? ` (${why})` : ""}.`,
	attend: (to, why) => `'${to}' ne la lit pas encore : ${why || "quelque chose l'en empêche"}. La lettre attend.`,
	ferme: (to, why) => `La fenêtre de '${to}' est fermée : la lettre attend sa prochaine ouverture${why ? ` (${why})` : ""}.`,
	inconnu: (to) => `'${to}' : je ne sais pas si sa fenêtre est ouverte ; la lettre est dans sa boîte.`,
}
const IN_WHO = { repos: "au repos, joignable", occupe: "au travail", attend: "ouverte, le courrier attend", ferme: "fermée", inconnu: "je ne sais pas" }
/** What `send` printed, its line on whether `to` runs (and the ring lines under it) replaced. No such line: nothing is added. */
function sentTo(out, root, to) {
	const l = out.split("\n"), i = l.findIndex((x) => x.startsWith(`  '${to}' is NOT running `) || x.startsWith(`  '${to}' is running `))
	if (i < 0) return out
	let n = 1
	while (/^  (The doorbell tries|End your turn, or ring now:|If it is idle, only a ring) /.test(l[i + n] || "")) n++
	const s = wakes(root, to)
	l.splice(i, n, `  ${AFTER_SEND[s.state](to, s.why)}`)
	return l.join("\n")
}
/** What `sent` printed: of a Codex the bus cannot say whether it runs, so a letter that waits is only not yet read. */
const notYet = (out, cfg) => out.split("\n").map((l) => {
	const m = /⧗ (?:pending|PENDING|STUCK) — (?:a session in )?'([^']*)'[^⧗]*$/.exec(l)
	return m && own(cfg.agents, m[1]) && programFor(cfg, m[1]) === "codex" ? `${l.slice(0, m.index)}⧗ pas encore lue` : l
}).join("\n")
/** What `who` printed, "not running" replaced on each Codex agent's line. */
const rosterOf = (out, root, cfg) => out.split("\n").map((l) => {
	const m = /^  ○ (\S+) +not running */.exec(l)
	if (!m || !own(cfg.agents, m[1]) || programFor(cfg, m[1]) !== "codex") return l
	const s = wakes(root, m[1])
	return `  ${s.state === "ferme" || s.state === "inconnu" ? "○" : "●"} ${m[1].padEnd(18)} ${IN_WHO[s.state].padEnd(39)} ${l.slice(m[0].length)}`
}).join("\n")
/**
 * The bus, outside the sandbox and behind a wall: everything is read-only but the project's .comm. What a window chooses (its folder,
 * the arguments) decides neither the project nor the name: both come from the environment it was opened with.
 */
function bus(args) {
	const [verb, ...rest] = args, claim = verb === "claim"
	if (claim ? !CLAIM_VERBS.includes(rest[0]) : !BUS_VERBS.includes(verb)) no(`✗ bus.sh n'a pas ce verbe. Il a : ${BUS_VERBS.join(", ")}, et claim ${CLAIM_VERBS.join(" | ")}.`)
	if (claim && rest.includes("--root")) no("✗ --root n'est pas accepté ici : le projet est celui de votre fenêtre.")
	const me = env.CLAUDE_COMM_AGENT, asked = env.TOOLBOX_ROOT
	if (!me || !asked) no("✗ Cette fenêtre n'a pas de nom sur le bus (elle n'a été ouverte ni par « leader » ni par open.sh) : rien n'est fait.")
	const root = real(asked)
	const list = readJson(join(dirname(HERE), "projects.json"))?.projects
	if (!root || !Array.isArray(list) || !list.includes(root)) no("✗ Ce projet n'est pas dans la liste des règles (rules.mjs) : rien n'est fait.")
	const cfg = config(root)
	if (!own(cfg.agents, me)) no(`✗ « ${clean(me)} » n'est pas sur la liste du projet : rien n'est fait.`)
	const dir = real(resolve(root, cfg.agents[me]))
	if (!dir || (dir !== root && !dir.startsWith(root + sep))) no(`✗ Le dossier de ${me} n'est pas dans le projet : rien n'est fait.`)
	const bwrap = onPath("bwrap") || no("✗ bwrap est introuvable, et le courrier ne passe pas sans ce mur : rien n'est fait.")
	// The one folder that may be written: opened here, never a link, and handed to bwrap as it is. Swapped meanwhile, the new one is read-only.
	const comm = join(root, ".comm")
	let fd
	try { fd = openSync(comm, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW) } catch { no(`✗ ${comm} devrait être un dossier et n'en est pas un (lien ou fichier) : rien n'est fait.`) }
	const program = claim ? [join(BUS, "claim.mjs"), ...rest, "--root", root] : [join(BUS, "comm.mjs"), verb, ...(verb === "send" ? spokeRef(root, cfg, me, dir, rest) : rest)]
	// Whose words are read again before they are shown: a letter to a Codex, what was sent, and the roster.
	const to = verb === "send" ? addressee(root, cfg, me, rest).to : null
	const again = (to && programFor(cfg, to) === "codex") || verb === "sent" || (verb === "who" && !rest.includes("--json"))
	// Run from the project's root, never from a folder a window writes: the bus takes the project from the nearest .comm/config.json above.
	const r = spawnSync(bwrap, ["--die-with-parent", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--bind-fd", "3", comm, "--chdir", root, process.execPath, ...program], { stdio: ["inherit", again ? "pipe" : "inherit", "pipe", fd], maxBuffer: 1 << 26 })
	closeSync(fd)
	if (again) {
		const out = String(r.stdout || "")
		process.stdout.write(r.status !== 0 ? out : to ? sentTo(out, root, to) : verb === "sent" ? notYet(out, cfg) : rosterOf(out, root, cfg))
	}
	const err = String(r.stderr || "")
	process.stderr.write(err)
	if (r.status === null || (r.status !== 0 && err.startsWith("bwrap: "))) no("✗ Le mur (bwrap) n'a pas tenu : le courrier ne passe pas sans lui.")
	process.exitCode = r.status
}

const [verb, ...args] = process.argv.slice(2)
try {
	if (verb === "leader") await leader(args)
	else if (verb === "open" && args.length <= 3) await open(...args)
	else if (verb === "close" && args.length === 2) await close(...args)
	else if (verb === "window" && args.length === 1) window_(args[0])
	else if (verb === "bus") bus(args)
	else no("✗ Usage : leader [--reprendre] [projet] · open.sh <projet> <agent> [\"premiers mots\"] · close.sh <projet> <agent>")
} catch (e) {
	if (verb === "window") unsure(clean(e.message).slice(0, 300))
	else say(e instanceof No ? e.message : `✗ Erreur imprévue, rien de plus n'est fait : ${clean(e.stack || e.message).slice(0, 600)}`)
	process.exitCode ||= verb === "bus" ? 2 : 1
}
