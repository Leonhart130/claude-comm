/** Check what the shell finds without executing the command. Compare the two files
 * with -ef, so a path containing /../ works even if a component is a symlink. */
import { join } from "node:path"
import { spawnSync } from "node:child_process"

export function checkKitten(path, directory) {
	const expected = join(directory, "kitten")
	const check = 'found=$(command -v kitten) && [ -f "$1" ] && [ ! -L "$1" ] && [ ! -L "$found" ] && [ "$found" -ef "$1" ]'
	const r = spawnSync("/bin/sh", ["-c", check, "sh", expected], { env: { PATH: path }, stdio: "ignore" })
	if (r.error) throw r.error
	if (r.status !== 0) throw new Error(`a kitten that is not blocked is first on PATH or missing (expected ${expected})`)
}
