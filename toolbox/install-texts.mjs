#!/usr/bin/env node
/**
 * THE LONG TEXTS OF `toolbox install`, cut out of install.mjs, which is their one source until the switch. Not shipped.
 *
 *   node toolbox/install-texts.mjs             writes the files
 *   node toolbox/install-texts.mjs --check     exit 1, each file named, when one is not what the Node oracle’s install.mjs gives
 *   node toolbox/install-texts.mjs ... --from <install.mjs>   reads another copy (the check's own control)
 *
 * The program holds them by `include_str!`, so they are in its source's print (toolbox/build.mjs) and a released binary writes
 * the texts it was reviewed with. Never `import()` of install.mjs: that runs it. Each piece is cut by its first and last
 * bytes, and a function is evaluated alone, then held to `String(f) === the piece` - what busPrint() hashes - before use.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, realpathSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { createHash } from "node:crypto"
import { held } from "../test/port/oracle.mjs"

const CRATE = dirname(fileURLToPath(import.meta.url))
const HOST = join("src", "host", "claude", "texts"), BUS = join("src", "install", "texts")

export function textsOf(src) {
	const fail = (why) => { throw new Error(`install.mjs: ${why}`) }
	/** From `from` to `to`, both kept. `after`: where `from` is looked for. */
	const cut = (from, to, after = 0) => {
		const i = src.indexOf(from, after)
		if (i < 0) fail(`${JSON.stringify(from)} is not there`)
		const j = src.indexOf(to, i + from.length)
		if (j < 0) fail(`nothing ends ${JSON.stringify(from)}`)
		return src.slice(i, j + to.length)
	}
	const value = (expr, names = {}) => new Function(...Object.keys(names), `return (${expr})`)(...Object.values(names))
	const after = (name) => { const line = cut(`\nconst ${name} = `, "\n", 0).slice(1, -1); return line.slice(line.indexOf("= ") + 2) }
	/** A function's own text, as String() gives it, and the function with its free names bound. */
	const fn = (from, to, names, strip = 0) => {
		const text = cut(from, to).slice(strip).replace(/^\n/, "").replace(/\n$/, "")
		const made = value(text, names)
		if (String(made) !== text) fail(`${from.trim()}: the piece cut is not the function's own text`)
		return { text, made }
	}

	// ── the stub and what bounds it ──
	const limitsLine = cut("\nconst NOTE_BODY_MAX = ", "\n").slice(1, -1)
	const limits = Object.fromEntries(limitsLine.slice("const ".length).split(", ").map((p) => p.split(" = ")).map(([k, v]) => [k, Number(v)]))
	const stubPiece = cut("\nconst STUB = `", "\n`\n")
	const STUB = new Function(...Object.keys(limits), `return \`${stubPiece.slice("\nconst STUB = `".length, -2)}\``)(...Object.values(limits))
	const pin = cut("\nconst STUB = `", "\n// STOP.").slice(0, -"\n// STOP.".length)

	// ── what every tree is written besides ──
	const PRETTIER_IGNORED = value(after("PRETTIER_IGNORED"))
	const GITIGNORE_BLOCK = value(after("GITIGNORE_BLOCK"))
	const STATUS_COMMAND = value(after("STATUS_COMMAND"))
	const BUS_FILES = value(after("BUS_FILES"))
	const CLI_TOOLS = value(after("CLI_TOOLS"))
	const RETIRED = value(cut("\nconst RETIRED = {", "\n}\n").slice("\nconst RETIRED = ".length, -1))

	// ── the functions busPrint() hashes ──
	const H = "{{here}}", R = "{{root}}"
	const join2 = (...p) => p.join("/")
	const skillNames = (cfg) => ({
		cfg, FILE_ROOT: R, HERE: H, join: join2, resolve: () => "{{home}}",
		relative: (home, to) => `{{rel:${to.slice(R.length + 1)}}}`,
		shq: (s) => s === `${H}/install.mjs` ? "{{shq_install}}" : s === R ? "{{shq_root}}" : fail(`shq of ${s}`),
	})
	const SKILL = fn("\nfunction SKILL(", "\n}\n", skillNames({ leader: "", agents: {} }))
	const withHooks = fn("\nfunction withHooks(", "\n}\n", {})
	const hookCommandFn = fn("\nconst hookCommand = ", "\n}\n", {}, "\nconst hookCommand = ".length)
	const NOTICE = fn("\nconst NOTICE = ", "\n].join(\"\\n\")", { shq: skillNames({}).shq, join: join2 }, "\nconst NOTICE = ".length)
	const shq = fn("\nfunction shq(", "\n", {})
	const canonRoot = fn("\nfunction canonRoot(", "\n", { realpathSync })
	const printTail = [SKILL, withHooks, hookCommandFn, NOTICE, shq, canonRoot].map((f) => f.text).join("") + PRETTIER_IGNORED.join("\n") + GITIGNORE_BLOCK

	// ── the skill, one file a shape of folder: its role is decided by who stands there ──
	const skill = (leader, ids) => {
		const made = fn("\nfunction SKILL(", "\n}\n", skillNames({ leader, agents: Object.fromEntries(ids.map((a) => [a, "x"])) })).made
		let text = made(ids, "{{home}}")
		if (ids.length > 1) text = text.replace(ids.map((a) => `'${a}'`).join(", "), "{{ids_quoted}}").replace(ids.map((a) => `\`${a}\``).join(", "), "{{ids_ticked}}")
		return text
	}

	const REFERENCE = fn("\nfunction REFERENCE(", "\n}\n", {
		spawnSync: () => ({ status: 0, stdout: "{{help}}" }), join: join2, process: { execPath: "" }, CLI_TOOLS: [],
		readFileSync: () => fail("REFERENCE read a file with no tool"), usageLines: () => [], settingLines: () => [],
	}).made(H)
	const at = REFERENCE.indexOf("\n## Every setting")
	if (at < 0) fail("REFERENCE has no settings part")

	const hookCommand = hookCommandFn.made
	const out = {
		[join(HOST, "stub.txt")]: STUB,
		[join(HOST, "stub-pin.txt")]: pin,
		[join(HOST, "print-tail.txt")]: printTail,
		[join(HOST, "notice.txt")]: NOTICE.made(H, R),
		[join(HOST, "skill-leader.txt")]: skill("{{id}}", ["{{id}}"]),
		[join(HOST, "skill-expert.txt")]: skill("{{leader}}", ["{{id}}"]),
		[join(HOST, "skill-shared.txt")]: skill("{{leader}}", ["{{leader}}", "{{other}}"]),
		[join(HOST, "skill-shared-noleader.txt")]: skill("{{leader}}", ["{{one}}", "{{other}}"]),
		[join(HOST, "cmd-post-tool-program.txt")]: hookCommand("post-tool", "{{up}}").replaceAll("{{up}}/", "{{up_slash}}"),
		[join(HOST, "cmd-post-tool.txt")]: hookCommand("post-tool"),
		[join(HOST, "cmd-stop.txt")]: hookCommand("stop"),
		[join(HOST, "cmd-session-start.txt")]: hookCommand("session-start"),
		[join(HOST, "cmd-statusline.txt")]: STATUS_COMMAND,
		[join(HOST, "prettier.txt")]: PRETTIER_IGNORED.join("\n"),
		[join(BUS, "gitignore.txt")]: GITIGNORE_BLOCK,
		[join(BUS, "bus-files.txt")]: BUS_FILES.join("\n"),
		[join(BUS, "cli-tools.txt")]: CLI_TOOLS.join("\n"),
		[join(BUS, "retired.txt")]: Object.entries(RETIRED).map(([f, ours]) => `${f} ${ours}`).join("\n"),
		[join(BUS, "note-body-max.txt")]: String(limits.NOTE_BODY_MAX),
		[join(BUS, "reference-head.txt")]: REFERENCE.slice(0, at),
		[join(BUS, "reference-settings.txt")]: REFERENCE.slice(at + 1),
		// WHICH install.mjs all of these are: the program compares it with its kit's before it touches anything
		[join(BUS, "install-sha256.txt")]: createHash("sha256").update(src).digest("hex"),
	}
	return out
}

let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch {}
if (isEntry) {
	const argv = process.argv.slice(2), from = argv.indexOf("--from")
	const texts = textsOf(readFileSync(from < 0 ? join(held().root, "install.mjs") : argv[from + 1], "utf8"))
	const drift = []
	for (const [rel, text] of Object.entries(texts)) {
		const p = join(CRATE, rel)
		if (existsSync(p) && readFileSync(p, "utf8") === text) continue
		drift.push(rel)
		if (!argv.includes("--check")) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text) }
	}
	// a text nobody makes any more would stay compiled in
	for (const dir of [HOST, BUS]) for (const f of existsSync(join(CRATE, dir)) ? readdirSync(join(CRATE, dir)) : []) if (texts[join(dir, f)] === undefined) drift.push(`${join(dir, f)} (left over)`)
	for (const rel of drift) console.log(`${argv.includes("--check") ? "not what install.mjs gives: " : "written: "}${rel}`)
	process.exit(argv.includes("--check") && drift.length ? 1 : 0)
}
