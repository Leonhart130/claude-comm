#!/usr/bin/env node
/**
 * The only commands a Codex window runs OUTSIDE its sandbox without being judged: <codex home>/rules/toolbox.rules, ours alone.
 *   node rules.mjs <project>...            installs our programs where no window writes, then writes the rules for these projects
 *   node rules.mjs --print <project>...    says the file, writes nothing
 *   node rules.mjs --check <project>...    says what differs from what stands; writes nothing; exit 1 if anything does
 *   node rules.mjs --install               installs the programs only, and says where
 * A project is a name under ~/Dev or a path. The list REPLACES the last one: give them all.
 * A rule is a program AND its verb. Never git (a commit runs hooks a window can write), never a script under a project (its
 * leader's window can rewrite it), and not config.mjs, which no agent needs outside: they go to Codex's reviewer.
 */
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { homedir, tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SRC = dirname(fileURLToPath(import.meta.url))
const BUS = existsSync(join(SRC, "bus", "comm.mjs")) ? join(SRC, "bus") : join(SRC, "..", "bin")
const HOME = homedir()
const BASE = join(HOME, ".local", "share", "claude-toolbox", "codex")   // start.sh's own
const RULES = join(process.env.CODEX_HOME || join(HOME, ".codex"), "rules", "toolbox.rules")
const die = (s) => { console.log(s); process.exit(2) }

const CURRENT = join(BASE, "current")

/** What of the source the copy `current` does not hold as it is here. */
function differing() {
	const same = (a, b) => { try { return readFileSync(a).equals(readFileSync(b)) } catch { return false } }
	let bus = []
	try { bus = readdirSync(join(CURRENT, "bus")) } catch {}
	const ours = readdirSync(SRC).filter((n) => /\.(sh|mjs)$/.test(n) && !/^(test|mutate)-/.test(n))
	const out = [...ours.filter((n) => !same(join(SRC, n), join(CURRENT, n))), ...bus.filter((n) => !same(join(BUS, n), join(CURRENT, "bus", n))).map((n) => `bus/${n}`)]
	return bus.length ? out : [...out, "bus/"]
}
/** One routine installs, start.sh's, so a letter and a rule name the same copy. */
function install() {
	const start = join(SRC, "start.sh")
	if (!existsSync(start)) die("✗ start.sh manque à côté de rules.mjs : c'est lui qui installe la copie.")
	const r = spawnSync("sh", [start, "--install"], { encoding: "utf8", timeout: 60_000 })
	const dir = String(r.stdout).trim().split("\n").pop()
	if (r.status !== 0 || dirname(dir) !== BASE || !/^[0-9a-f]{12}$/.test(basename(dir))) die(`✗ La copie n'a pas été installée (start.sh --install, sortie ${r.status ?? r.error?.message}) : ${String(r.stderr || r.stdout).trim().slice(-300)}`)
	const link = join(BASE, `.current-${process.pid}`)
	rmSync(link, { force: true })
	symlinkSync(basename(dir), link)
	renameSync(link, CURRENT)
	const bad = differing()
	if (bad.length) die(`✗ La copie installée ${dir} ne dit pas la même chose que la source (${bad.slice(0, 5).join(", ")}) : enlevez-la et recommencez.`)
	return dir
}

/** Every installed copy that holds `file`: `current`, and each one start.sh has made (an old copy is left, and a running bridge names it). */
function copies(file) {
	let names = []
	try { names = readdirSync(BASE).filter((n) => /^[0-9a-f]{12}$/.test(n)).sort() } catch {}
	return [join(CURRENT, file), ...names.map((d) => join(BASE, d, file)).filter(existsSync)]
}

function roots(args) {
	return [...new Set(args.map((a) => {
		const p = a === "." || a === ".." || a.includes("/") ? resolve(a) : join(HOME, "Dev", a)
		try { return realpathSync(p) } catch { return die(`✗ Je ne trouve pas le dossier ${p}.`) }
	}))].sort()
}

const executables = (name, more) => [...new Set([...(process.env.PATH || "").split(":").filter((d) => d.startsWith("/")).map((d) => join(d, name)), ...more].filter(existsSync).flatMap((f) => [f, realpathSync(f)]))]

function text(projects) {
	const q = (x) => Array.isArray(x) ? `[${x.map(q).join(", ")}]` : JSON.stringify(x)
	const rule = (pattern, why) => `# ${why}\nprefix_rule(pattern = ${q(pattern)}, decision = "allow")`
	const host = (name, paths) => `host_executable(name = ${q(name)}, paths = ${q(paths)})`
	const withBus = projects.filter((p) => existsSync(join(p, ".comm", "config.json")))
	const out = [
		"# toolbox.rules - written by claude-toolbox's rules.mjs. Ours alone: an edit here is lost at its next run.",
		`# To take it all away: rm ${q(RULES)}   (windows opened after that no longer have it).`,
		`# Projects whose windows may be opened and closed: ${withBus.length ? q(withBus) : "none"}.`,
		"",
		"# Without these two, a file NAMED node or sh that a window writes anywhere (./node) would match the rules below and run outside.",
		host("node", executables("node", [process.execPath, "/usr/bin/node"])),
		host("sh", ["/bin/sh", "/usr/bin/sh"]),
		"",
		rule(["node", copies("bus/comm.mjs"), ["send", "inbox", "sent", "whoami", "log", "who"]], "The bus. Arguments: send writes one letter in the inbox of a roster name, signed by the window's own name (--from: the leader only; --force: a --ref that does not exist yet); inbox, sent, log, who read, and move an unreadable letter to .comm/corrupt/. The project is the one of the folder the command is run in, which the window chooses: it can act under the same name in another project that has a bus."),
		rule(["node", copies("bus/claim.mjs"), ["take", "release", "list"]], "Claims. Arguments: take and release write one small file under .comm/claims/ of the project of the folder, or of --root <any folder>; --force takes or releases another's claim; --purpose is free text in that file."),
	]
	if (withBus.length) out.push(
		rule(["sh", copies("open.sh"), withBus], "Opens a roster Codex agent of a listed project, minimized. Arguments: the agent's name and first words; both are judged by the program (caller, roster, folder, consent, six windows), the words are marked as not the owner's."),
		rule(["sh", copies("close.sh"), withBus], "Closes a window that open.sh opened. Arguments: the agent's name; refused unless the caller is the leader or the opener, at rest, with no letter waiting."),
		rule(["sh", copies("leader-window.sh"), withBus], "Says in one line whether a leader's window is open on a listed project. Arguments: nothing more is read. It changes nothing."),
	)
	return `${out.join("\n")}\n`
}

/** Judged by Codex itself, by its JSON (its exit code says nothing of the decision), in a home of its own. */
function proven(file, projects) {
	const home = mkdtempSync(join(tmpdir(), "toolbox-rules-"))
	try {
		const draft = join(home, "draft.rules")
		writeFileSync(draft, file)
		const decide = (cmd) => {
			const r = spawnSync("codex", ["execpolicy", "check", "--resolve-host-executables", "--rules", draft, "--", ...cmd], { encoding: "utf8", env: { ...process.env, CODEX_HOME: home }, timeout: 20_000 })
			try { const o = JSON.parse(r.stdout); if (!Array.isArray(o.matchedRules)) throw 0; return o.decision ?? "none" } catch { return die(`✗ Codex n'a pas pu juger les règles (${String(r.stderr || r.error?.message).trim().slice(-300)}). Rien n'est écrit.`) }
		}
		const comm = join(CURRENT, "bus", "comm.mjs"), p = projects.find((x) => existsSync(join(x, ".comm", "config.json")))
		const want = [
			[["node", comm, "send", "x"], "allow"], [["node", comm, "config"], "none"], [["node", comm, "dismiss"], "none"],
			[["./node", comm, "send"], "none"], [["git", "commit"], "none"], [["git", "push"], "none"],
			...(p ? [[["node", join(p, ".comm", "bin", "comm.mjs"), "send"], "none"], [["sh", join(CURRENT, "open.sh"), p, "a"], "allow"], [["sh", join(CURRENT, "open.sh"), "/elsewhere", "a"], "none"]] : []),
		]
		for (const [cmd, w] of want) {
			const got = decide(cmd)
			if (got !== w) die(`✗ La règle ne dit pas ce qui est voulu : « ${cmd.join(" ")} » donne ${got}, attendu ${w}. Rien n'est écrit.`)
		}
	} finally { rmSync(home, { recursive: true, force: true }) }
}

const args = process.argv.slice(2)
const mode = args[0]?.startsWith("--") ? args.shift() : ""
if (!["", "--print", "--check", "--install"].includes(mode) || args.some((a) => a.startsWith("-")) || (!args.length && mode !== "--install")) die("✗ Usage : node rules.mjs [--print | --check] <projet>...   ·   node rules.mjs --install")
const projects = roots(args)
if (mode === "--install") {
	console.log(install())
} else if (mode === "--print") {
	process.stdout.write(text(projects))
} else if (mode === "--check") {
	const said = []
	const bad = differing()
	if (bad.length) said.push(`la copie installée (${CURRENT}) manque ou diffère : ${bad.slice(0, 5).join(", ")}`)
	let list = null
	try { list = JSON.parse(readFileSync(join(BASE, "projects.json"), "utf8")).projects } catch {}
	if (JSON.stringify(list) !== JSON.stringify(projects)) said.push(`la liste des projets installée n'est pas celle-ci : ${JSON.stringify(list)}`)
	let have = ""
	try { have = readFileSync(RULES, "utf8") } catch { said.push(`${RULES} manque`) }
	const lines = (s) => s.split("\n").filter((l) => l && !l.startsWith("#")), want = lines(text(projects))
	if (have) for (const [l, sign] of [...want.filter((l) => !lines(have).includes(l)).map((l) => [l, "manque"]), ...lines(have).filter((l) => !want.includes(l)).map((l) => [l, "en trop"])]) said.push(`${sign} : ${l}`)
	console.log(said.length ? said.join("\n") : "✓ Les règles et la copie installée sont à jour.")
	process.exitCode = said.length ? 1 : 0
} else {
	const dir = install()
	const file = text(projects)
	proven(file, projects)
	writeFileSync(join(BASE, "projects.json"), `${JSON.stringify({ projects }, null, 1)}\n`)
	if (existsSync(RULES) && lstatSync(RULES).isSymbolicLink()) die(`✗ ${RULES} est un lien : je n'écris pas à travers.`)
	mkdirSync(dirname(RULES), { recursive: true })
	writeFileSync(`${RULES}.new`, file)
	renameSync(`${RULES}.new`, RULES)
	console.log(`✓ Programmes installés dans ${dir}\n✓ Règles écrites et jugées par Codex : ${RULES} (${projects.length} projet(s))`)
	const noBus = projects.filter((p) => !existsSync(join(p, ".comm", "config.json")))
	if (noBus.length) console.log(`  sans bus, donc sans règle pour eux : ${noBus.join(", ")}`)
}
