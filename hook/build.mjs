#!/usr/bin/env node
/**
 * Builds comm-hook, the tool-call hook's "nothing to do" (hook/src/main.rs), with its source's print put in. Not shipped.
 *
 *   node hook/build.mjs                  builds; says, and exits 1, when the pin below is not the Node code's
 *
 * `printOf` is THE function for the print: the installer compares `comm-hook --print` with it, so a binary is never taken for
 * another source's. A build that does not go through here says `unknown`, which matches nothing. Static, no dependency, offline:
 * it writes under hook/target/ and needs no crate from anywhere. CARGO names another cargo than ~/.cargo/bin's.
 */
import { createHash } from "node:crypto"
import { readFileSync, readdirSync, existsSync, realpathSync } from "node:fs"
import { join, dirname, relative } from "node:path"
import { homedir } from "node:os"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

export const HERE = dirname(fileURLToPath(import.meta.url))
export const TARGET = "x86_64-unknown-linux-gnu"
export const binaryIn = (dir = HERE) => join(dir, "target", TARGET, "release", "comm-hook")

/** The files the binary is made of, relative to the crate, in one order. */
export const sourcesOf = (dir = HERE) => ["Cargo.lock", "Cargo.toml",
	...readdirSync(join(dir, "src"), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)))].sort()
export function printOf(dir = HERE) {
	const h = createHash("sha256")
	for (const f of sourcesOf(dir)) { const b = readFileSync(join(dir, f)); h.update(`${f}\0${b.length}\0`); h.update(b) }
	return h.digest("hex").slice(0, 16)
}

// ── the Node code the program answers for ─────────────────────────────────────────────────────────────────────────
// hook/src/node.pin holds its hash, in the source and so in the print: a program built before a change there cannot pass for one
// built after it. A new hash is written by a person, after reading the Node change against hook/src/main.rs.
/**
 * What a `post-tool` call runs in Node: the stub from its first line to its `// STOP.` (the post-tool branch and what stands
 * before it: who it is, where the bus is), the two files that branch imports, and every file of bin/ they import, read from
 * their `import ... from "./x.mjs"` lines. An `await import()` inside one (comm.mjs, in relay-due's command line) is not on
 * that path, and neither is what runs as a process of its own (wake.mjs, `comm.mjs send` and `whoami`). So comm.mjs stays out:
 * where the program answers for what `whoami` says (a config.json nearer than the project's), test/hook-agree.mjs plays the real one.
 */
export function nodeSideOf(pkg = dirname(HERE)) {
	const install = readFileSync(join(pkg, "install.mjs"), "utf8")
	const from = install.indexOf("\nconst STUB = `"), to = install.indexOf("\n// STOP.", from)
	if (from < 0 || to < 0) throw new Error("install.mjs: the stub, or its '// STOP.', is not found - the pin has nothing to stand on")
	const files = []
	const visit = (f) => {
		if (files.includes(f)) return
		files.push(f)
		for (const m of readFileSync(join(pkg, "bin", f), "utf8").matchAll(/^(?:import|export)\b[^;'"]*?["']\.\/([\w.-]+\.mjs)["']/gm)) visit(m[1])
	}
	for (const f of ["usage.mjs", "relay-due.mjs"]) visit(f)
	return [["the stub", install.slice(from, to)], ...files.sort().map((f) => [`bin/${f}`, readFileSync(join(pkg, "bin", f), "utf8")])]
}
/** THE one function of the pin: this file, A201 and install.mjs ask it. */
export function pinOf(pkg) {
	const h = createHash("sha256")
	for (const [name, text] of nodeSideOf(pkg)) h.update(`${name}\0${Buffer.byteLength(text)}\0${text}`)
	return h.digest("hex").slice(0, 16)
}
export function pinnedIn(dir = HERE) { try { return readFileSync(join(dir, "src", "node.pin"), "utf8").trim() } catch { return "" } }
/** Why the pin does not stand, in the words to act on; null when it does. */
export function pinFault(pkg = dirname(HERE)) {
	const now = pinOf(pkg), pinned = pinnedIn(join(pkg, "hook"))
	return now === pinned ? null : `the Node code comm-hook answers for has changed (hook/src/node.pin says '${pinned}', it is '${now}'): read that change ` +
		`against hook/src/main.rs line by line, then write ${now} in hook/src/node.pin, and build`
}

/**
 * The caller's environment minus what would build another program from the same source: CARGO_ENCODED_RUSTFLAGS wins over
 * RUSTFLAGS (+crt-static would be lost), and CARGO_BUILD_*, CARGO_PROFILE_*, CARGO_TARGET_* change the target or the profile.
 */
export const buildEnv = (dir, env = process.env) => ({
	...Object.fromEntries(Object.entries(env).filter(([k]) => !/^CARGO_(ENCODED_RUSTFLAGS$|BUILD_|PROFILE_|TARGET_)/.test(k))),
	RUSTFLAGS: "-C target-feature=+crt-static", CARGO_TARGET_DIR: join(dir, "target"), COMM_HOOK_PRINT: printOf(dir),
})
export function build(dir = HERE, stdio = "inherit") {
	const own = join(homedir(), ".cargo", "bin", "cargo")
	const cargo = process.env.CARGO || (existsSync(own) ? own : "cargo")
	return spawnSync(cargo, ["build", "--release", "--offline", "--locked", "--target", TARGET, "--manifest-path", join(dir, "Cargo.toml")], {
		cwd: dir, stdio, encoding: "utf8",
		env: buildEnv(dir),
	})
}

let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch {}
if (isEntry) {
	const r = build()
	if (r.error) console.error(`build: cargo cannot be run: ${r.error.message}`)
	if (r.status === 0) console.log(`${binaryIn()}  print ${printOf()}`)
	// built all the same, so that the comparison can help the reading; no installer takes it while this stands
	const pin = pinFault()
	if (pin) console.error(`build: ${pin}`)
	process.exit(r.status === 0 && !pin ? 0 : 1)
}
