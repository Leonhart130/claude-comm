#!/usr/bin/env node
/**
 * Claude Toolbox PORT SHIM - makes a COPY of this repo answer the command line of every tool the program has, so the whole suite
 * can be played against it: node test/port-shim.mjs <copy> [--bin <toolbox>] [--only comm,claim,...]
 *
 * Which tools: the words the program itself lists in its usage line, met with TOOLS below. A word it lists and TOOLS has not is a
 * refusal (a tool nobody would judge), and so is a name given to --only that it does not answer. What is swapped is printed.
 *
 * Node's own files move to <copy>/port-oracle/ (outside bin/, which an arm reads whole), ALL of bin/ together: they import and
 * start each other by their own folder. What takes a tool's place STANDS ALONE, because many arms copy a few files and nothing
 * else into a throwaway project: the exports come from the oracle by an absolute path, and the command line BECOMES the program
 * (process.execve: same pid, same parent, same stdin; no process in between for an arm to kill or to count in its place).
 * Where the copy already holds shims, or a Node file that calls the program, Node's own is not in it: the oracle's files, and
 * the stub's text, are then those of the judge's commit (test/port/oracle.mjs, nodeRoot()), never a shim.
 * TOOLBOX_BIN is the shim's own folder: a tool names, and looks for, the files beside it. For a tool at the root (install)
 * it is the bin/ beside it: the program takes the folder above as the kit. The shim of install.mjs says in one line which
 * install.mjs it stands for (its sha256): the program refuses a kit whose install.mjs is another than its own.
 * The hook stub: install.mjs writes its text into each project, so on the copy that text is a shim too, `toolbox hook <event>
 * <itself>`. Who it is and where its bus stands is read from its own path, as in Node's. With install swapped too it cannot
 * be: the program writes its own stub. It then stays Node's, and the shim says so.
 * NODE_ONLY: the flags that load a file of test/ and stay in Node; the shim hands them to the oracle.
 * What reads the SOURCE of a tool on the copy (its size, its imports, a mutant of one of its lines) reads the shim: those arms
 * say nothing there, or redden by construction.
 */
import { readFileSync, writeFileSync, realpathSync, existsSync, mkdirSync, copyFileSync, readdirSync, symlinkSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { join, dirname, resolve, sep } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { binaryIn } from "../toolbox/build.mjs"
import { nodeRoot, Refused } from "./port/oracle.mjs"

/** The program's word: the file it answers for. `hook` is the stub's (install.mjs), not a file of bin/. */
export const TOOLS = {
	comm: "bin/comm.mjs", claim: "bin/claim.mjs", config: "bin/config.mjs", registry: "bin/session-registry.mjs", "relay-guard": "bin/relay-guard.mjs",
	"relay-due": "bin/relay-due.mjs", team: "bin/team.mjs", usage: "bin/usage.mjs", wake: "bin/wake.mjs", reopen: "bin/reopen.mjs", launch: "bin/launch.mjs",
	close: "bin/close.mjs", relay: "bin/relay.mjs", watch: "bin/watch.mjs", context: "bin/context.mjs", "cd-guard": "bin/cd-guard.mjs",
	"leak-check": "bin/leak-check.mjs", "exchange-bell": "bin/exchange-bell.mjs", boot: "bin/boot.mjs", install: "install.mjs", hook: null,
}
/** Library alone, no command line: its exports are Node's own. */
const LIBRARY = ["bin/who.mjs"]
const NODE_ONLY = ["--prove-red"]
/** A tool that no session must be broken by: where the program does not start, it says so and exits 0. */
const NEVER_BREAKS = { comm: "hook", "cd-guard": null }

/** The words the program lists: "usage: toolbox comm <verb> ... | toolbox hook <event> <stub> | ...". */
export const wordsOf = (usage) => [...new Set([...usage.matchAll(/\btoolbox ([a-z][a-z-]*)/g)].map((m) => m[1]))]

const ENTRY = `import { accessSync, constants, realpathSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

// the entry test of bin/comm.mjs: by a link too, and never on an import
let entry = false
if (process.argv[1]) try { entry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { entry = resolve(process.argv[1]) === fileURLToPath(import.meta.url) }
if (entry) {
	const args = process.argv.slice(2), at = fileURLToPath(import.meta.url), { TOOLBOX_BIN, ...env } = process.env
	// execve ABORTS (134) on a program it cannot start: looked at before
	const become = (file, words, more, quiet) => {
		try { accessSync(file, constants.X_OK) } catch (e) { console.error(\`✗ the program did not start: \${e.code}\`); process.exit(quiet ? 0 : 1) }
		process.execve(file, [file, ...words], { ...env, ...more })
	}
`
/** What stands in a tool's place. `own`: its oracle; `exports`: whether that file exports anything (one that does not runs on import). */
export function shimText(word, bin, own, exports, standsFor) {
	const quiet = word in NEVER_BREAKS ? (NEVER_BREAKS[word] === null ? "true" : `args[0] === ${JSON.stringify(NEVER_BREAKS[word])}`) : "false"
	const kit = TOOLS[word]?.startsWith("bin/") ? "dirname(at)" : `join(dirname(at), "bin")`
	return `#!/usr/bin/env node
${standsFor ? `// toolbox-stands-for: ${standsFor}\n` : ""}// the port's shim (test/port-shim.mjs) of \`toolbox ${word}\`${exports ? ": the exports are Node's own, kept outside bin/\nexport * from " + JSON.stringify(pathToFileURL(own).href) : ""}
${ENTRY}	if (args.some((a) => ${JSON.stringify(NODE_ONLY)}.includes(a))) become(process.execPath, [${JSON.stringify(own)}, ...args], {}, false)
	become(${JSON.stringify(bin)}, [${JSON.stringify(word)}, ...args], { TOOLBOX_BIN: ${kit} }, ${quiet})
}
`
}
/** The stub install.mjs writes into a project, on the copy. */
export const stubText = (bin) => `#!/usr/bin/env node
// GENERATED by Claude Toolbox's install.mjs — do not edit.
// the port's shim (test/port-shim.mjs) of the hook stub
${ENTRY}	become(${JSON.stringify(bin)}, ["hook", args[0] ?? "", at, ...args.slice(1)], {}, true)
}
`

function main(argv) {
	const no = (why) => { console.error(`✗ ${why}`); process.exit(2) }
	// taken and not used: nodeRoot() of oracle.mjs asks on purpose by itself
	if (argv.includes("--on-purpose")) argv.splice(argv.indexOf("--on-purpose"), 1)
	const take = (flag) => { const i = argv.indexOf(flag); return i < 0 ? null : argv.splice(i, 2)[1] ?? "" }
	const PKG = realpathSync(dirname(dirname(fileURLToPath(import.meta.url))))
	const given = take("--bin"), bin = resolve(given ?? binaryIn()), only = take("--only")
	if (argv.length !== 1) no("usage: node test/port-shim.mjs <copy of this repo> [--bin <toolbox>] [--only <word,word>]")
	if (!existsSync(bin)) no(`no binary at ${bin} - build it: node toolbox/build.mjs`)
	if (!existsSync(join(argv[0], "bin", "comm.mjs"))) no(`no bin/comm.mjs under ${argv[0]}`)
	const copy = realpathSync(argv[0])
	if (copy === PKG || `${PKG}${sep}`.startsWith(`${copy}${sep}`)) no(`${copy} is this repo or holds it: name a copy`)
	const oracle = join(copy, "port-oracle")
	if (existsSync(oracle)) no(`${oracle} is there: a shim already`)
	if (!process.execve) no(`this Node (${process.version}) cannot become another program: process.execve, from 22.15`)

	const said = spawnSync(bin, ["a word no tool has"], { encoding: "utf8" }), known = wordsOf(said.stderr ?? "")
	if (said.status !== 2 || !known.length) no(`the program did not list its tools: exit ${said.status}, ${JSON.stringify(said.stderr)}`)
	const strange = known.filter((w) => !(w in TOOLS))
	if (strange.length) no(`the program answers what this shim does not know: ${strange.join(", ")}`)
	let words = only === null ? known : only.split(",")
	const absent = words.filter((w) => !known.includes(w))
	if (absent.length) no(`the program does not answer: ${absent.join(", ")} (it does: ${known.join(", ")})`)
	// the program writes its own stub: with install swapped, the stub's text on the copy cannot be
	const hookStays = words.includes("hook") && words.includes("install")
	if (hookStays) {
		words = words.filter((w) => w !== "hook")
		console.log("hook: not swapped; play it alone with --only hook")
	}

	// every file is read and every new text made before the first write: a refusal leaves the copy as it was
	const inBin = (root) => readdirSync(join(root, "bin")).filter((f) => f.endsWith(".mjs")).map((f) => `bin/${f}`)
	let node
	try { node = nodeRoot(copy) } catch (e) { if (!(e instanceof Refused)) throw e; no(e.message.replace(/^✗ /, "")) }
	const files = [...new Set([...inBin(copy), ...inBin(node), "install.mjs"])]
	for (const f of files) if (existsSync(join(copy, f)) && !realpathSync(join(copy, f)).startsWith(`${copy}${sep}`)) no(`${f} leads outside the copy`)
	// where Node's file is read: the copy's own, or the commit's once the copy holds a way to the program
	const own = (f) => join(existsSync(join(node, f)) ? node : copy, f)
	if (node !== copy) for (const f of files) if (own(f) === join(copy, f)) no(`${f} is not in the judge's commit, and the copy holds shims: no Node file of it can be taken`)
	const kept = (f) => join(oracle, f), texts = {}
	const exportsIn = (f) => /^export /m.test(readFileSync(own(f), "utf8"))
	const sha = (f) => createHash("sha256").update(readFileSync(own(f))).digest("hex")
	for (const w of words) if (TOOLS[w]) texts[TOOLS[w]] = shimText(w, bin, kept(TOOLS[w]), exportsIn(TOOLS[w]), TOOLS[w] === "install.mjs" ? sha(TOOLS[w]) : null)
	if (words.includes("comm")) for (const f of LIBRARY) texts[f] = `// the port's shim (test/port-shim.mjs): Node's own, kept outside bin/\nexport * from ${JSON.stringify(pathToFileURL(kept(f)).href)}\n`
	if (words.includes("hook")) {
		// the stub's text is a template in install.mjs: the one on the copy writes the shim, its oracle too
		const text = readFileSync(own("install.mjs"), "utf8"), open = "const STUB = `", i = text.indexOf(open), j = text.indexOf("\n`\n", i)
		if (i < 0 || j < 0 || text.indexOf(open, i + 1) >= 0) no("the stub's text was not found once in install.mjs")
		const stub = text.slice(0, i) + `const STUB = ${JSON.stringify(stubText(bin))}` + text.slice(j + 2)
		texts["install.mjs"] = stub
	}
	mkdirSync(join(oracle, "bin"), { recursive: true })
	// the oracle finds what stands beside it in the repo (test/, hook/, the documents) where it always did
	for (const f of readdirSync(copy)) if (!["bin", "install.mjs", ".git", "port-oracle"].includes(f)) symlinkSync(join(copy, f), join(oracle, f))
	for (const f of files) copyFileSync(own(f), kept(f))
	for (const [f, t] of Object.entries(texts)) writeFileSync(join(copy, f), t)
	if (node !== copy) console.log(`· the copy holds a way to the program already: port-oracle/ is the judge's commit, ${node}`)
	console.log(`${copy}: answered by ${bin}: ${words.join(", ")}; still Node: ${Object.keys(TOOLS).filter((w) => !words.includes(w)).join(", ") || "none"}${hookStays ? " (hook: not swapped; play it alone with --only hook)" : ""}`)
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2))
