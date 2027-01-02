// WHO IS ABOVE A PROCESS: the /proc walk shared by test/mutate.mjs (a batch of mutants must run ORPHANED) and bin/boot.mjs --prove-red
// (a run of the real suite needs a session ABOVE it). One walk, so the two cannot disagree about what "above" means. Behaviour moved from
// mutate.mjs unchanged. boot.mjs loads this file only on its --prove-red path (a copy of the repo without test/ must still boot).
import { readFileSync, readlinkSync } from "node:fs"
import { basename } from "node:path"

// ── who is above this process (the /proc walk; mutate.mjs's header: MUTANTS ALWAYS RUN ORPHANED). Pure: it takes its /proc reader, so a probe can hand
// it a table (fix round 2, CHECK N6). It FAILS CLOSED: a hop it cannot read, or the cap reached, is a refusal, never "orphaned". ────────
export const PROC = {
	stat: (pid) => readFileSync(`/proc/${pid}/stat`, "utf8"),
	comm: (pid) => readFileSync(`/proc/${pid}/comm`, "utf8").replace(/\n$/, ""),
	cmdline: (pid) => readFileSync(`/proc/${pid}/cmdline`, "utf8"),
	exe: (pid) => readlinkSync(`/proc/${pid}/exe`),
}
export const WINDOW_OWNERS = ["claude", "codex", "kitty"]
export const WALK_HOPS = 64
// Three witnesses, any one is a hit. comm and argv0's basename by PREFIX (refusing more is the safe direction: `kitty-nightly`, `claude-code`,
// `codex-code-mode-host`, and the `codex` sub-commands with no window, `app-server` first, which agentPid() does not take for a session: a batch of
// mutants is refused under them all the same).
// The exe, measured on this machine: claude's is `~/.local/share/claude/versions/2.1.332` (its basename is the VERSION, so the path SEGMENT `claude`
// is what names it), kitty's `~/.local/kitty.app/bin/kitty` and codex's `~/.codex/packages/standalone/releases/<v>/bin/codex` (basename; `.codex` is not the
// segment). Never a substring of the cmdline: mutate itself runs from `~/Dev/claude-comm`.
export const ownerOf = ({ comm, argv0, exe }) => {
	for (const w of WINDOW_OWNERS) {
		if (comm && comm.startsWith(w)) return { name: w, by: "comm" }
		if (argv0 && argv0.startsWith(w)) return { name: w, by: "argv0" }
	}
	if (exe) {
		const segs = exe.replace(/ \(deleted\)$/, "").split("/").filter(Boolean)
		if (segs.includes("claude")) return { name: "claude", by: "exe" }
		for (const w of ["codex", "kitty"]) if ((segs[segs.length - 1] || "").startsWith(w)) return { name: w, by: "exe" }
	}
	return null
}
const best = (f, pid) => { try { return f(pid) } catch { return "" } } // a witness that is only a witness: its absence is not a fault
// -> { hits: [{ pid, name, by }], fault: string | null }. Pid 1 ends the walk. `exe` is best-effort at EVERY hop (measured: `readlink /proc/1/exe` and
// `readlink /proc/<systemd --user>/exe` both fail; requiring it would refuse every orphaned batch); only `stat` (the parent) and `comm` (a name) MUST be readable.
export const windowOwnersAbove = (from = process.pid, rd = PROC) => {
	const hits = []
	let pid = from
	const witness = (comm) => {
		const o = ownerOf({ comm, argv0: basename(String(best(rd.cmdline, pid)).split("\0")[0] || ""), exe: best(rd.exe, pid) })
		if (o) hits.push({ pid, ...o })
	}
	for (let hop = 0; hop < WALK_HOPS; hop++) {
		if (pid === 1) { witness(best(rd.comm, 1)); return { hits, fault: null } }
		let st, comm
		try { st = rd.stat(pid) } catch (e) { return { hits, fault: `cannot read /proc/${pid}/stat (hop ${hop}): ${e && (e.code || e.message)}` } }
		try { comm = rd.comm(pid) } catch (e) { return { hits, fault: `cannot read /proc/${pid}/comm (hop ${hop}): ${e && (e.code || e.message)}` } }
		const ppid = Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[1])
		if (!Number.isInteger(ppid) || ppid < 1) return { hits, fault: `/proc/${pid}/stat names no parent (hop ${hop}, ppid read as ${JSON.stringify(st.slice(st.lastIndexOf(")") + 2).split(" ")[1])}): the chain above ${pid} cannot be seen` }
		witness(comm)
		pid = ppid
	}
	return { hits, fault: `the hop cap (${WALK_HOPS}) was reached at pid ${pid} without meeting pid 1` }
}
