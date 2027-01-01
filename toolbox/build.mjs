#!/usr/bin/env node
/**
 * Builds `toolbox` (toolbox/src), with its source's print put in. Not shipped.
 *
 *   node toolbox/build.mjs
 *
 * `printOf` is THE function for the print: whoever installs the program compares `toolbox --print` with it, so a binary is never
 * taken for another source's. A build that does not go through here says `unknown`, which matches nothing. Static, no
 * dependency, offline: it writes under toolbox/target/ and needs no crate from anywhere. CARGO names another cargo than
 * ~/.cargo/bin's. The judge's stand-in agent program is a cargo feature this never turns on.
 */
import { createHash } from "node:crypto"
import { readFileSync, readdirSync, existsSync, realpathSync } from "node:fs"
import { join, dirname, relative } from "node:path"
import { homedir } from "node:os"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

export const HERE = dirname(fileURLToPath(import.meta.url))
export const TARGET = "x86_64-unknown-linux-gnu"
export const binaryIn = (dir = HERE, target = "target") => join(dir, target, TARGET, "release", "toolbox")

/** The files the binary is made of, relative to the crate, in one order. */
export const sourcesOf = (dir = HERE) => ["Cargo.lock", "Cargo.toml",
	...readdirSync(join(dir, "src"), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)))].sort()
export function printOf(dir = HERE) {
	const h = createHash("sha256")
	for (const f of sourcesOf(dir)) { const b = readFileSync(join(dir, f)); h.update(`${f}\0${b.length}\0`); h.update(b) }
	return h.digest("hex").slice(0, 16)
}

/**
 * The caller's environment minus what would build another program from the same source: CARGO_ENCODED_RUSTFLAGS wins over
 * RUSTFLAGS (+crt-static would be lost), and CARGO_BUILD_*, CARGO_PROFILE_*, CARGO_TARGET_* change the target or the profile.
 */
export const buildEnv = (dir, target = "target", env = process.env) => ({
	...Object.fromEntries(Object.entries(env).filter(([k]) => !/^CARGO_(ENCODED_RUSTFLAGS$|BUILD_|PROFILE_|TARGET_)/.test(k))),
	RUSTFLAGS: "-C target-feature=+crt-static", CARGO_TARGET_DIR: join(dir, target), TOOLBOX_PRINT: printOf(dir),
})
export function build(dir = HERE, stdio = "inherit", { target = "target", features = [] } = {}) {
	const own = join(homedir(), ".cargo", "bin", "cargo")
	const cargo = process.env.CARGO || (existsSync(own) ? own : "cargo")
	return spawnSync(cargo, ["build", "--release", "--offline", "--locked", "--target", TARGET, "--manifest-path", join(dir, "Cargo.toml"),
		...(features.length ? ["--features", features.join(",")] : [])], { cwd: dir, stdio, encoding: "utf8", env: buildEnv(dir, target) })
}

let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch {}
if (isEntry) {
	const r = build()
	if (r.error) console.error(`build: cargo cannot be run: ${r.error.message}`)
	if (r.status === 0) console.log(`${binaryIn()}  print ${printOf()}`)
	process.exit(r.status === 0 ? 0 : 1)
}
