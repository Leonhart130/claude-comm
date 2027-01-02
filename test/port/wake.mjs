/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox wake` against bin/wake.mjs.
 *
 * NOTHING REAL IS REACHED. Every command runs with a PATH whose first folder holds stand-ins of `kitten`, `kitty`, `notify-send`,
 * `systemd-run` and `systemctl` that write their words in one file of the project and answer what the scenario says; the terminal's
 * socket names are `JUDGE_SOCKETS` (test/port/sockets.cjs for Node, the test build's own door for the program), never /tmp's.
 * Screens and transcripts are made here: by hand for the command, by thousands from a printed seed for the probes.
 */
import { writeFileSync, mkdirSync, readFileSync, readdirSync, symlinkSync, existsSync, mkdtempSync, rmSync, openSync, closeSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir } from "node:os"
import { spawn, spawnSync } from "node:child_process"
import { pathToFileURL } from "node:url"
import { held } from "./oracle.mjs"
import { S, any, random, msg, idle, busy, waiting, record, PKG, testBuild, play } from "./core.mjs"

const wakeFile = join(held().bin, "wake.mjs")
const { NUDGE, FRESH_NUDGE } = await import(pathToFileURL(wakeFile).href)

export const SEED = Number(process.env.JUDGE_SEED ?? 20270101)

// ── screens as `kitten @ get-text --ansi --add-cursor --add-wrap-markers` gives them ──────────────────────────────────
const NB = "\u00a0", ESC = "\x1b"
const rule = (n) => "─".repeat(n)
const cursorAt = (row, col, visible = true) => `${ESC}[?25${visible ? "h" : "l"}${ESC}[${row};${col}H${ESC}[2 q`
/** `rows`: logical lines, each an array of its screen rows (soft wraps). */
const paint = (rows) => rows.map((r) => (Array.isArray(r) ? r : [r]).join("\r") + "\r").join("\n")
/** A screen with the input box at the bottom. `input`: its lines; `cursor`: "start" (the first text cell), "end", or [row, col]. */
export function box({ above = ["● done.", ""], top = rule(60), input = [""], bottom = rule(60), footer = ["  ? for shortcuts"], cursor = "end", visible = true, mark = `❯${NB}` } = {}) {
	const lines = input.map((l, i) => i === 0 ? `${mark}${l}` : `  ${l}`)
	const all = [...above, top, ...lines, bottom, ...footer]
	const first = above.length + 2
	let at = null
	if (cursor === "start") at = [first, 3]
	else if (cursor === "end") at = [first + lines.length - 1, lines.at(-1).length + 1]
	else if (Array.isArray(cursor)) at = cursor
	return paint(all) + "\n" + (at ? cursorAt(at[0], at[1], visible) : "")
}
/** A text cut in rows of `width`, at its blanks. */
export const wrap = (text, width) => {
	const out = []
	let line = ""
	for (const word of text.split(" ")) {
		if (line && line.length + 1 + word.length > width) { out.push(line); line = word } else line = line ? `${line} ${word}` : word
	}
	out.push(line)
	return out
}
const EMPTY = box({ cursor: "start" })
/** A box as wide as its one row of `text`. */
const oneRow = (text, more = {}) => box({ input: [text], top: rule(text.length + 4), bottom: rule(text.length + 4), ...more })
/** The bell on ONE row: a box of several rows brings a Ctrl+A before its Enter, and a phase is spent on it - the cases of an
 *  ordinary ring left by another door, before any Enter. */
const BELL = oneRow(NUDGE)
const BELL_NARROW = wrap(NUDGE, 70)
const TYPED = box({ input: ["stop there, I am writing"] })
const DIALOG = paint(["● Bash(rm -rf x)", "", "Do you want to proceed?", "❯ 1. Yes", "  2. No", "", "Esc to cancel · Tab to amend"])

// ── the stand-ins ────────────────────────────────────────────────────────────────────────────────────────────────────
const KITTEN = `#!/bin/sh
d=$JUDGE_DIR/.kitty
printf '%s|' kitten "$@" >> "$d/calls"; echo >> "$d/calls"
to=101; v=$2; [ "$2" = --to ] && { to=\${3##*kitty-}; v=$4; }
case "$v" in
launch) printf 'server|%s|\\n' "$KITTY_LISTEN_ON" >> "$d/calls"
	[ -f "$d/launch.exit" ] && { read s < "$d/launch.exit"; echo "no such tab" >&2; exit "$s"; }
	[ -f "$d/launch.sh" ] && sh "$d/launch.sh"
	[ -f "$d/launch.id" ] && { cat "$d/launch.id"; exit 0; }
	echo 77; exit 0 ;;
ls) [ -f "$d/on.ls" ] && sh "$d/on.ls"
	[ -f "$d/ls-$to.json" ] || exit 1; while IFS= read -r l || [ -n "$l" ]; do printf '%s\\n' "$l"; done < "$d/ls-$to.json"; exit 0 ;;
get-text) [ -f "$d/get.sleep" ] && { read s < "$d/get.sleep"; exec sleep "$s"; }
	[ -f "$d/get.exit" ] && { read s < "$d/get.exit"; exit "$s"; }
	p=0; [ -f "$d/phase" ] && read p < "$d/phase"
	while [ ! -d "$d/screens/$p" ] && [ "$p" -gt 0 ]; do p=$((p-1)); done
	n=0; [ -f "$d/n$p" ] && read n < "$d/n$p"; n=\${n#n}; echo "n$((n+1))" > "$d/n$p"
	[ -f "$d/read.$p.$n" ] && sh "$d/read.$p.$n"
	while [ ! -f "$d/screens/$p/$n" ] && [ "$n" -gt 0 ]; do n=$((n-1)); done
	[ -f "$d/screens/$p/$n" ] && cat "$d/screens/$p/$n"; exit 0 ;;
send-text) [ -f "$d/send.exit" ] && { read s < "$d/send.exit"; echo "boom" >&2; exit "$s"; }
	p=0; [ -f "$d/phase" ] && read p < "$d/phase"; p=$((p+1)); echo $p > "$d/phase"
	[ -f "$d/on.$p" ] && sh "$d/on.$p"
	exit 0 ;;
set-user-vars) printf 'server|%s|\\n' "$KITTY_LISTEN_ON" >> "$d/calls" ;;
esac
exit 0
`
const SAYS = (name) => `#!/bin/sh
printf '%s|' ${name} "$@" >> "$JUDGE_DIR/.kitty/calls"; echo >> "$JUDGE_DIR/.kitty/calls"
[ -f "$JUDGE_DIR/.kitty/${name}.exit" ] && { read s < "$JUDGE_DIR/.kitty/${name}.exit"; exit "$s"; }
exit 0
`
/** `systemctl` also LISTS: what a scenario laid in `.kitty/units` is what `list-units` prints. */
const SYSTEMCTL = SAYS("systemctl").replace(/exit 0\n$/, `case " $* " in *" list-units "*) printf 'colors|%s|\\n' "$SYSTEMD_COLORS" >> "$JUDGE_DIR/.kitty/calls"
[ -f "$JUDGE_DIR/.kitty/units" ] && while IFS= read -r l || [ -n "$l" ]; do printf '%s\\n' "$l"; done < "$JUDGE_DIR/.kitty/units" ;; esac
exit 0
`)
export const SILENT_SYSTEMCTL = { mode: 0o755, content: SAYS("systemctl") }
export const STUBS = Object.fromEntries([["kitten", KITTEN], ["systemctl", SYSTEMCTL], ...["kitty", "notify-send", "systemd-run", "tell"].map((n) => [n, SAYS(n)])]
	.map(([name, content]) => [`.bin/${name}`, { mode: 0o755, content }]))
const GUARD = process.env.JUDGE_GUARD ? `:${process.env.JUDGE_GUARD}` : ""
export const ENV = { PATH: `$D/.bin${GUARD}:/usr/bin:/bin`, JUDGE_DIR: "$D", JUDGE_SOCKETS: "kitty-101", NODE_OPTIONS: `--require=${join(PKG, "test", "port", "sockets.cjs")}`, NOKITTY_LOG: "$D/.nokitty" }

const put = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)) }
/** The screens by what has been sent: `phases[n]` is what the reads show after the nth send. */
export const screens = (...phases) => Object.fromEntries(phases.flatMap((list, p) => (Array.isArray(list) ? list : [list]).map((s, n) => [`.kitty/screens/${p}/${n}`, s])))
/** One server, one window per stand-in session of `who`, the session in its foreground. */
export const listing = (who = [0], more = {}) => ({ do: (D, { pids }) => put(D, ".kitty/ls-101.json", [{ id: 1, tabs: [{ id: 2, windows: who.map((i) => ({ id: 30 + i, pid: pids[i], in_alternate_screen: true, user_vars: {}, foreground_processes: [{ pid: pids[i] }], ...more })) }] }]) })
const NOW = () => Date.now()
const iso = (ago) => new Date(NOW() - ago).toISOString()
/** Transcript rows: a closed turn whose last call carried `context` tokens, `ago` ms ago. */
export const closed = (context = 1000, ago = 60_000, more = []) => [
	{ type: "user", message: { content: "go" }, timestamp: iso(ago + 1000) },
	{ type: "assistant", message: { stop_reason: "end_turn", content: [{ type: "text", text: "ok" }], usage: { input_tokens: 10, cache_read_input_tokens: context - 10, cache_creation_input_tokens: 0 } }, timestamp: iso(ago) },
	{ type: "system", subtype: "stop_hook_summary" }, { type: "system", subtype: "turn_duration" }, ...more]
const lines = (rows) => rows.map((r) => `${JSON.stringify(r)}\n`).join("")
const regDir = ".run/claude-comm/sessions"
/** The registry's entry for stand-in `i`, and its transcript. `rows`: a function, so that its times are the run's. */
export const registered = (i, rows, agent = "app", name = `t${i}.jsonl`) => ({ do: (D, { pids, ticks, boot }) => {
	put(D, name, lines(rows()))
	put(D, `${regDir}/${pids[i]}.json`, { pid: pids[i], boot, start: Number(ticks[i]), transcript: join(D, name), agent, source: "startup", at: 1_780_000_000_000 })
} })
/** Wait until no detached `wake` or `reopen` of this project lives, then the next step runs. */
export const drained = { do: (D) => {
	const mine = () => readdirSync("/proc").filter((p) => /^\d+$/.test(p)).filter((p) => { try { const c = readFileSync(`/proc/${p}/cmdline`, "utf8"); return c.includes(D) && /wake(\.mjs)?\0|reopen(\.mjs)?\0/.test(c) } catch { return false } })
	const until = Date.now() + 8000
	spawnSync("/bin/sleep", ["0.1"])
	while (mine().length && Date.now() < until) spawnSync("/bin/sleep", ["0.05"])
	for (const p of mine()) { try { process.kill(Number(p), "SIGKILL") } catch {} writeFileSync(join(D, "left-running"), "a detached run had to be killed\n") }
} }

const CFG = { leader: "leader", agents: { leader: ".", app: "app", web: "web" }, box: { retryMs: 700, maxMs: 0 }, notify: ["tell"] }
export const cfg = (more = {}) => ({ ...CFG, ...more })
/** One letter waiting for `to`. */
export const letter = (to = "app", more = {}) => ({ [`.comm/inbox/${to}/2026-05-28T10-00-00-000Z-abc123.json`]: msg({ to, ...more }) })
const BIN = { ".comm/bin": { link: held().bin } }
const BASE = { ...STUBS, ...BIN, "app/.k": "", "web/.k": "", ".kitty/calls": "" }
/** The judge lets the watch go: what the next step starts may look. */
const UNWATCH = { do: (D) => rmSync(join(D, ".comm/wake/trying"), { recursive: true, force: true }) }
/** Two stand-in sessions, the second started by the first, in one window whose shell is the judge: what `--resolve` says of
 *  each is left in `nested.out`, the pids by name. */
const NESTED = { do: (D, { line, env }) => {
	const shell = join(D, ".bin", "claude"), said = join(D, "nested.pid")
	spawnSync("/bin/ln", ["-sf", "/bin/sh", shell])
	const outer = spawn(shell, ["-c", '"$0" -c "$1" & wait', shell, `echo $$ > '${said}'; sleep 20; :`], { detached: true, stdio: "ignore", env: { PATH: "/usr/bin:/bin" } })
	let inner = 0
	for (let i = 0; i < 600 && !inner; i++) { spawnSync("/bin/sleep", ["0.01"]); try { inner = Number(readFileSync(said, "utf8")) } catch {} }
	put(D, ".kitty/ls-101.json", [{ id: 1, tabs: [{ id: 2, windows: [{ id: 30, pid: process.pid, in_alternate_screen: true, user_vars: {}, foreground_processes: [{ pid: inner }] }] }] }])
	const named = (t) => [[inner, "<inner>"], [outer.pid, "<outer>"], [process.pid, "<judge>"]].reduce((out, [pid, name]) => out.replace(new RegExp(`(?<![0-9])${pid}(?![0-9])`, "g"), name), t)
	let out = inner ? "" : "the inner session did not start\n"
	try {
		for (const pid of [inner, outer.pid]) {
			const [program, ...rest] = line(["--resolve", String(pid)])
			const r = spawnSync(program, rest, { cwd: D, env, encoding: "utf8", timeout: 10_000 })
			if (r.error) throw r.error
			out += `${r.status}\n${named(r.stdout ?? "")}${named(r.stderr ?? "")}`
		}
	} finally {
		try { process.kill(-outer.pid, "SIGKILL") } catch {}
		// the listing holds this side's own pids: taken away, what it gave is in `nested.out` under names
		rmSync(said, { force: true }); rmSync(join(D, ".kitty/ls-101.json"), { force: true })
	}
	put(D, "nested.out", out)
} }
/** A scenario of the command: one stand-in session in app's folder, idle, its window listed, a letter waiting. */
/** A scenario that lays screens of its own has THOSE alone: a default one left under them answered a phase it never named. */
const DEFAULT_SCREENS = screens(EMPTY, BELL, EMPTY)
export const wake = (name, sc) => S(name, {
	config: CFG, sessions: [{ in: "app", record: idle }], ...sc,
	files: { ...BASE, ...(Object.hasOwn(sc.files ?? {}, ".comm/inbox/app") ? {} : letter()), ...(Object.keys(sc.files ?? {}).some((k) => k.startsWith(".kitty/screens/")) ? {} : DEFAULT_SCREENS), ...sc.files },
	env: { ...ENV, ...sc.env },
	steps: [...((sc.watched ?? (sc.steps ?? []).some((s) => (s.args ?? s).includes?.("--until-rung"))) ? [] : [NOWATCH]), ...(sc.before ?? [listing(), registered(0, () => closed())]), ...(sc.steps ?? [["--root", "$D"]])],
})
const ROOT = ["--root", "$D"]
const said = (content, more = {}) => ({ type: "user", message: { content }, timestamp: iso(4000), ...more })
const replied = (more = {}, top = {}) => ({ type: "assistant", message: { stop_reason: "end_turn", content: [], ...more }, timestamp: iso(3000), ...top })
/** One transcript for each kind of row that can be the last to say where a turn stands. */
const DECIDING = [() => [said("go")], () => [said("go"), replied({}, { isApiErrorMessage: true })], () => [said("go"), replied({ model: "<synthetic>" })], () => [said("go"), replied({ stop_reason: "tool_use" })],
	() => [said("go"), replied(), { type: "system", subtype: "stop_hook_summary" }], () => [said("go"), replied()], () => [said("[Request interrupted by user]")], () => [said([{ type: "tool_result", content: "x" }])],
	() => [said("Stop hook feedback: x", { isMeta: true })], () => [said("<bash-input>ls</bash-input>")], () => [{ type: "system", subtype: "turn_duration" }]]
const watch = (agent = "app") => [...ROOT, "--agent", agent, "--until-rung"]
const ran = (...args) => [{ args: args.length ? args[0] : ROOT }, drained]
const startTick = (pid) => { const s = readFileSync(`/proc/${pid}/stat`, "utf8"); return s.slice(s.lastIndexOf(") ") + 2).split(" ")[19] }
/** The judge holds each agent's watch: the ring that a command leaves behind ends at its claim, so what it reads and types does
 *  not fall among the command's own at a time of its own. A scenario about that ring says `watched`. */
const NOWATCH = { do: (D) => { for (const a of ["app", "web", "leader"]) put(D, `.comm/wake/trying/${a}.json`, { pid: process.pid, tick: startTick(process.pid), at: NOW(), what: "the judge's" }) } }

// ── the command ──────────────────────────────────────────────────────────────────────────────────────────────────────
const old = () => closed(400_000, 2 * 3600_000)
const clearOn = (n, rows) => ({ do: (D, { pids, ticks, boot }) => {
	put(D, "fresh.jsonl", lines(rows))
	put(D, ".kitty/next.json", { pid: pids[0], boot, start: Number(ticks[0]), transcript: join(D, "fresh.jsonl"), agent: "app", source: "clear", at: 1_780_000_000_001 })
	put(D, `.kitty/on.${n}`, `cp "$JUDGE_DIR/.kitty/next.json" "$JUDGE_DIR/${regDir}/${pids[0]}.json"\n`)
} })
const HOLDER = (more) => ({ do: (D, { pids, ticks }) => put(D, ".run/claude-comm/typing/kitty-101-30.json", { pid: pids[0], tick: ticks[0], at: NOW(), what: "a relay for web", ...more(pids, ticks) }) })
const rang = (agent, ago) => ({ do: (D) => put(D, `.comm/wake/${agent}.json`, { at: iso(ago), agent, pid: 1, window: 30 }) })
/** The keys the window was sent, a line each. */
const sent = (D) => readFileSync(join(D, ".kitty", "calls"), "utf8").split("\n").filter((l) => l.includes("|send-text|"))
const pressed = (D, n, key = "\r") => {
	const got = sent(D).filter((l) => l.endsWith(`|${key}|`)).length
	return got >= n ? [] : [`requires: Node sent ${JSON.stringify(key)} ${got} time(s), ${n} wanted`]
}
const unsaid = (D, text) => sent(D).some((l) => l.endsWith(`|${text}|`)) ? [`requires: Node typed ${JSON.stringify(text.slice(0, 20))}`] : []
const unpressed = (D) => sent(D).length ? [`requires: Node sent ${sent(D).length} key(s), none wanted`] : []
/** After the nth send, the session's transcript gains `rows`. */
const appended = (n, rows) => ({ do: (D) => {
	put(D, ".kitty/more", lines(rows()))
	put(D, `.kitty/on.${n}`, `cat "$JUDGE_DIR/.kitty/more" >> "$JUDGE_DIR/t0.jsonl"\n`)
} })
/** While the read `n` of phase `p` is answered, `files` land in the project. */
const landed = (p, n, files) => ({ do: (D) => {
	const moves = Object.entries(files).map(([rel, v], i) => { put(D, `.kitty/landing.${i}`, v); return `mkdir -p "$JUDGE_DIR/${dirname(rel)}"; mv "$JUDGE_DIR/.kitty/landing.${i}" "$JUDGE_DIR/${rel}"` })
	put(D, `.kitty/read.${p}.${n}`, `${moves.join("\n")}\n`)
} })
/** The keyboard's lock is a FIFO: who takes the keyboard waits on it, and by then has read the last ring. The other ring's
 *  note is written at that moment, then a holder that is dead. */
const ringsAtTheLock = { do: (D) => {
	const fifo = join(D, ".run/claude-comm/typing/kitty-101-30.json")
	mkdirSync(dirname(fifo), { recursive: true }); mkdirSync(join(D, ".comm/wake"), { recursive: true })
	spawnSync("/usr/bin/mkfifo", [fifo])
	const note = JSON.stringify({ at: new Date().toISOString(), agent: "app", pid: 1, window: 30 })
	spawn("/usr/bin/timeout", ["10", "/bin/sh", "-c", 'exec 3>"$0"; printf %s "$1" > "$2"; printf %s \'{"pid":999999999,"tick":"1","at":0,"what":"x"}\' >&3', fifo, note, join(D, ".comm/wake/app.json")], { stdio: "ignore", detached: true }).unref()
} }
const told = (D, re) => re.test(readFileSync(join(D, ".kitty", "calls"), "utf8")) ? [] : [`requires: Node told nobody ${re}`]
/** What a box that hides its start shows after each press from the end: its last line gone, a hidden one come down on top. */
const PRESSED = [[2, 5], [1, 4], [0, 3], [0, 2], [0, 1]].map(([a, b]) => box({ input: BELL_NARROW.slice(a, b) }))
const SCENARIOS = [
	wake("an empty box is rung, and the ring proved", { shows: [/woke app/], requires: (D) => pressed(D, 1), steps: ran() }),
	wake("rung, said as JSON", { steps: ran([...ROOT, "--json"]) }),
	wake("a second ring within the quiet period", { steps: [{ args: ROOT }, drained, { args: ROOT }, drained, { args: [...ROOT, "--json"] }, drained] }),
	wake("a quiet ring whose turn answered it is rung again", { before: [listing(), registered(0, () => closed(1000, 5000)), rang("app", 30_000)], steps: ran() }),
	wake("nothing waits", { files: { ".comm/inbox/app": { dir: true } }, steps: [ROOT, [...ROOT, "--json"], [...ROOT, "--agent", "ghost"]] }),
	wake("somebody's words are on the line", { files: screens(TYPED), steps: ran([...ROOT, "--json"]) }),
	wake("a dialog over the box: never typed into", { files: screens(DIALOG), steps: ran() }),
	wake("no input box", { files: screens("just a prompt $\r\n"), steps: ran() }),
	wake("the screen cannot be read", { files: { ".kitty/get.exit": "1\n" }, steps: ran([...ROOT, "--json"]) }),
	wake("the screen never answers", { files: { ".kitty/get.sleep": "6\n" }, steps: ran() }),
	wake("send-text fails", { files: { ".kitty/send.exit": "1\n" }, steps: ran([...ROOT, "--json"]) }),
	wake("somebody types as the bell goes in", { files: screens(EMPTY, box({ input: [`y${NUDGE.slice(0, 50)}`] })), steps: ran([...ROOT, "--json"]) }),
	wake("the Enter is lost once", { shows: [/"sent": ?true/], requires: (D) => pressed(D, 2), files: screens(EMPTY, BELL, BELL, EMPTY), steps: ran([...ROOT, "--json"]) }),
	wake("the Enter is lost twice and the hook leaves the text", { shows: [/Enter was not taken, twice/], files: screens(EMPTY, BELL, BELL, BELL), requires: (D) => pressed(D, 2), steps: ran([...ROOT, "--json"]) }),
	wake("the Enter is lost twice and the watcher erases", { files: screens(EMPTY, BELL, BELL, BELL, EMPTY), requires: (D) => [...pressed(D, 2), ...pressed(D, 1, "\x15")], steps: [{ args: watch() }] }),
	wake("the box is never seen to hold the bell", { files: screens(EMPTY, EMPTY, EMPTY), steps: ran([...ROOT, "--json"]) }),
	wake("a dialog comes over the bell before its Enter", { files: screens(EMPTY, DIALOG), steps: ran([...ROOT, "--json"]) }),
	wake("a box that hides its start, brought into view", { files: screens(EMPTY, box({ input: BELL_NARROW.slice(-3), mark: "  " }).replace("  ", `❯${NB}`), box({ input: BELL_NARROW.slice(0, 3), cursor: "start" }), box({ input: BELL_NARROW.slice(-3) }), EMPTY), steps: ran([...ROOT, "--json"]) }),
	wake("its start brought into view is somebody's", { files: screens(EMPTY, box({ input: BELL_NARROW.slice(-3) }), box({ input: ["yes please", ...BELL_NARROW.slice(0, 2)], cursor: "start" })), steps: ran([...ROOT, "--json"]) }),
	wake("a Ctrl+A that does not land", { files: screens(EMPTY, box({ input: BELL_NARROW.slice(-3) }), box({ input: BELL_NARROW.slice(-3) })), steps: ran([...ROOT, "--json"]) }),
	wake("an earlier bell sits whole: the Enter alone", { files: screens(box({ input: [NUDGE] }), EMPTY), steps: ran([...ROOT, "--json"]) }),
	wake("an earlier bell sits whole and its Enter changes nothing", { files: screens(box({ input: [NUDGE] }), box({ input: [NUDGE] })), steps: ran([...ROOT, "--json"]) }),
	wake("an earlier bell, somebody's word after the Enter", { files: screens(box({ input: [NUDGE] }), box({ input: [`${NUDGE} wait`] })), steps: ran([...ROOT, "--json"]) }),
	wake("two bells that hide their start: the hook leaves them", { files: screens(box({ input: BELL_NARROW.slice(-3) })), steps: ran([...ROOT, "--json"]) }),
	wake("two bells that hide their start: the watcher erases and rings", { files: screens(...PRESSED, EMPTY, BELL, EMPTY), requires: (D) => [...pressed(D, 5, "\x15"), ...pressed(D, 1)], steps: [{ args: watch() }] }),
	// the bell's end on one row under a hidden line: one press and one Ctrl+E, each waited for, then the watch gives up and tells
	wake("the watcher finds a box that answers no key", { files: screens(oneRow(NUDGE.slice(-60), { top: `─── ↑ 1 more ${rule(52)}`, mark: "  " })), requires: (D) => [...pressed(D, 1, "\x15"), ...pressed(D, 1, "\x05"), ...told(D, /ne répond plus à ses touches/)], steps: [{ args: watch() }] }),
	wake("the watcher finds somebody typing", { files: screens(TYPED), steps: [{ args: watch() }] }),
	// Unlike the alternate screen, this one can scroll. Seeing the same start twice suffices even with the cursor at the end.
	wake("ARM1 on the main screen a cursor proves nothing: the start seen twice does", {
		before: [listing([0], { in_alternate_screen: false }), registered(0, () => closed())],
		files: screens(EMPTY, box({ input: wrap(NUDGE, 56) }), box({ input: wrap(NUDGE, 56), cursor: "end" }), EMPTY),
		requires: (D) => {
			const calls = sent(D)
			const keys = (key) => calls.filter((line) => line.endsWith(`|${key}|`)).length
			const home = keys("\x01"), enter = keys("\r")
			return home === 1 && enter === 1 ? [] : [`requires: Node sent ${home} Ctrl+A and ${enter} Enter`]
		},
		steps: ran([...ROOT, "--json"]),
	}),
	wake("a bell on several rows is brought into view, then sent", { shows: [/"sent": ?true/], requires: (D) => [...pressed(D, 1, "\x01"), ...pressed(D, 1)], files: screens(EMPTY, box({ input: wrap(NUDGE, 56) }), box({ input: wrap(NUDGE, 56), cursor: "start" }), EMPTY), steps: ran([...ROOT, "--json"]) }),
	wake("words come after the erase, at the last look", { files: screens(...PRESSED, [EMPTY, EMPTY, TYPED]), requires: (D) => [...pressed(D, 5, "\x15"), ...unsaid(D, NUDGE)], steps: [{ args: watch() }] }),
	wake("cold and big: words come once the clear is confirmed", { config: cfg({ freshRestart: ["app"] }), files: screens(EMPTY, EMPTY, TYPED), before: [listing(), registered(0, old), clearOn(2, [])], shows: [/not rung after the clear/], requires: (D) => unsaid(D, FRESH_NUDGE), steps: ran([...ROOT, "--json"]) }),
	wake("cold and big: a reply ends while the clear is not confirmed", { config: cfg({ freshRestart: ["app"] }), files: screens(EMPTY, EMPTY, EMPTY), before: [listing(), registered(0, old), appended(2, () => [replied()])], shows: [/the session now reads ending/], requires: (D) => unsaid(D, NUDGE), steps: ran([...ROOT, "--json"]) }),
	wake("cold and big: a relay's letter lands after the decision", { config: cfg({ freshRestart: ["app"] }), before: [listing(), registered(0, old), landed(0, 0, letter("app", { from: "relay.mjs", id: "2026-05-29T10-00-00-000Z-def456" }))], requires: (D) => [...unsaid(D, "/clear"), ...pressed(D, 1)], steps: ran([...ROOT, "--json"]) }),
	wake("an earlier bell sits whole above a line hidden below", { files: screens(oneRow(NUDGE, { bottom: `─── ↓ 1 more ${rule(30)}` })), shows: [/hiddenBelow/], requires: (D) => unpressed(D), steps: ran([...ROOT, "--json"]) }),
	wake("another ring notes itself before the keyboard is held", { before: [listing(), registered(0, () => closed()), ringsAtTheLock], shows: [/another ring landed/], requires: (D) => unpressed(D), steps: ran([...ROOT, "--json"]) }),
	wake("a turn running whose last row is the system's", { before: [listing(), registered(0, () => closed(1000, 60_000, [{ type: "system", subtype: "scheduled_task_fire" }]))], shows: [/mid-turn, not rung[^"]*the turn closed/], requires: (D) => unpressed(D), steps: ran([...ROOT, "--json"]) }),
	wake("the watcher rings", { steps: [{ args: watch() }] }),
	wake("A189: a session a session started has no window of its own", { sessions: [], before: [], steps: [NESTED] }),
	wake("A62: the turn says which row decided it", { before: [listing(), registered(0, () => [])], steps: [["--resolve", "$P0"], ...DECIDING.flatMap((rows) => [registered(0, rows), ["--resolve", "$P0"]])] }),
	// ── the arms of test/attack.mjs these carry (p8/arms/P4.tsv): each title says its property ──
	wake("A98: a paste folded on the input line is neither rung over nor erased", { files: screens(box({ input: ["[Pasted text #1 +12 lines]"] })), watched: false, steps: [ROOT, drained, UNWATCH, watch()] }),
	wake("A98: the bus's bell with somebody's words after it is neither sent nor erased", { files: screens(box({ input: wrap(`${NUDGE} and this is mine`, 56) })), watched: false, steps: [ROOT, drained, UNWATCH, watch()] }),
	wake("A125: a box hiding its start on the main screen is never validated by an Enter: it is erased first", { before: [listing([0], { in_alternate_screen: false }), registered(0, () => closed())], files: screens(...PRESSED, EMPTY, BELL, EMPTY), requires: (D) => [...pressed(D, 5, "\x15"), ...(sent(D)[0]?.endsWith("|\x15|") ? [] : ["requires: Node's first key was not Ctrl+U"])], watched: false, steps: [ROOT, drained, UNWATCH, watch()] }),
	wake("A66: a dry run decides each name opted in, mail or none, the leader and an unknown one too", { config: cfg({ freshRestart: ["app", "web", "leader", "ghost"] }), steps: [[...ROOT, "--dry-run"], [...ROOT, "--dry-run", "--json"]] }),
	wake("A154: a watcher that waits ends when its project is gone", { config: cfg({ box: { retryMs: 4000, maxMs: 0 } }), before: [listing(), registered(0, () => closed()), { do: (D) => { spawn("/bin/sh", ["-c", `sleep 0.4; rm '${D}/.comm/bin'`], { stdio: "ignore", detached: true }).unref() } }], steps: [{ args: watch() }] }),
	wake("A163: a permission dialog quoted above an empty box is no dialog", { files: screens(box({ above: ["Do you want to proceed?", "❯ 1. Yes", "  2. No", "", "Esc to cancel · Tab to amend"], cursor: "start" }), BELL, EMPTY) }),
	wake("A164: a waiting record of another start of the pid announces no dialog", { sessions: [{ in: "app", record: waiting }], before: [listing(), registered(0, () => [{ type: "user", message: { content: "go" } }]),
		{ do: (D, { H, pids }) => { const f = join(H, ".claude/sessions", `${pids[0]}.json`); writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), procStart: "1", statusUpdatedAt: 1_780_000_000_000 })) } }], steps: ran([...ROOT, "--json"]) }),
	wake("a ring leaves a watcher behind it, which finds the ring quiet", { watched: true, config: cfg({ box: { retryMs: 4000, maxMs: 0 } }), steps: ran() }),
	wake("the watcher finds the mail taken", { files: { ".comm/inbox/app": { dir: true } }, steps: [{ args: watch() }] }),
	wake("the watcher finds the session gone", { sessions: [], before: [listing([])], steps: [{ args: watch() }] }),
	wake("the watcher finds an inbox it cannot read", { files: { ".comm/inbox/app": "a file" }, steps: [{ args: watch() }] }),
	wake("the watcher finds a turn running", { before: [listing(), registered(0, () => closed(1000, 60_000, [{ type: "user", message: { content: "more" } }]))], steps: [{ args: watch() }] }),
	wake("the watcher tells after a while", { config: cfg({ box: { retryMs: 1500, maxMs: 2000, notifyAfterMs: 0 } }), files: screens(DIALOG), steps: [{ args: watch() }] }),
	wake("a second watcher of one agent ends at once", { before: [listing(), registered(0, () => closed()), { do: (D, { pids, ticks }) => put(D, ".comm/wake/trying/app.json", { pid: pids[0], tick: ticks[0], at: NOW(), what: "until-rung app" }) }], steps: [{ args: watch() }] }),
	wake("a turn running: not rung", { before: [listing(), registered(0, () => closed(1000, 60_000, [{ type: "assistant", message: { stop_reason: "tool_use", content: [{ type: "tool_use" }] }, timestamp: iso(3000) }]))], steps: ran([...ROOT, "--json"]) }),
	wake("a turn running on a dialog", { sessions: [{ in: "app", record: waiting }], before: [listing(), registered(0, () => [{ type: "user", message: { content: "go" } }])], steps: ran() }),
	wake("a reply just ended", { before: [listing(), registered(0, () => [{ type: "assistant", message: { stop_reason: "end_turn", content: [] }, timestamp: iso(1000) }])], steps: ran() }),
	wake("not started: no entry and no record", { sessions: [{ in: "app" }], before: [listing()], steps: ran([...ROOT, "--json"]) }),
	wake("no entry, a record: rung as before", { before: [listing()], steps: ran() }),
	wake("no transcript yet", { before: [listing(), registered(0, () => []), { do: (D) => rmSync(join(D, "t0.jsonl")) }], steps: ran([...ROOT, "--dry-run", "--json"]) }),
	wake("a transcript that cannot be read", { before: [listing(), registered(0, () => []), { do: (D) => { rmSync(join(D, "t0.jsonl")); mkdirSync(join(D, "t0.jsonl")) } }], steps: ran([...ROOT, "--dry-run"]) }),
	wake("a null in a content: the turn reads unknown", { before: [listing(), registered(0, () => [{ type: "user", message: { content: [null] } }])], steps: ran([...ROOT, "--dry-run"]) }),
	wake("a tail grown until a row decides", { before: [listing(), registered(0, () => [...closed(), { type: "system", subtype: "away", pad: "x".repeat(300_000) }])], steps: ran([...ROOT, "--dry-run"]) }),
	wake("a dry run, every agent opted in", { config: cfg({ freshRestart: ["app", "web", "leader", "ghost"] }), sessions: [{ in: "app", record: idle }, { in: "web", record: idle }], files: letter("web"), before: [listing([0, 1]), registered(0, old), registered(1, () => closed(1000, 60_000), "web")], steps: [[...ROOT, "--dry-run"], [...ROOT, "--dry-run", "--json"]] }),
	wake("a list of agents that is no list", { config: cfg({ freshRestart: "app" }), steps: [[...ROOT, "--dry-run"]] }),
	wake("cold and big: cleared first, confirmed, then rung", { config: cfg({ freshRestart: ["app"] }), files: screens(EMPTY, EMPTY, EMPTY, oneRow(FRESH_NUDGE), EMPTY), before: [listing(), registered(0, old), clearOn(2, [])], steps: ran([...ROOT, "--json"]) }),
	wake("cold and big: a clear that is not confirmed", { config: cfg({ freshRestart: ["app"] }), files: screens(EMPTY, EMPTY, EMPTY, BELL, EMPTY), before: [listing(), registered(0, old)], steps: ran() }),
	wake("cold and big: the clear stays in the box", { config: cfg({ freshRestart: ["app"] }), files: screens(EMPTY, box({ input: ["/clear"] }), box({ input: ["/clear"] }), EMPTY, BELL, EMPTY), before: [listing(), registered(0, old)], steps: ran([...ROOT, "--json"]) }),
	wake("cold and big: send-text fails on the clear", { config: cfg({ freshRestart: ["app"] }), files: { ".kitty/send.exit": "2\n" }, before: [listing(), registered(0, old)], steps: ran() }),
	wake("cold and big, but a relay's letter waits", { config: cfg({ freshRestart: ["app"] }), files: letter("app", { from: "relay.mjs" }), before: [listing(), registered(0, old)], steps: ran([...ROOT, "--dry-run", "--json"]) }),
	wake("cold, but under the size, and warm", { config: cfg({ freshRestart: ["app", "web"] }), sessions: [{ in: "app", record: idle }, { in: "web", record: idle }], files: letter("web"), before: [listing([0, 1]), registered(0, () => closed(299_999, 2 * 3600_000)), registered(1, () => closed(900_000, 1000), "web")], steps: [[...ROOT, "--dry-run"]] }),
	wake("two cold agents: one clear a run", { config: cfg({ freshRestart: ["app", "web"] }), sessions: [{ in: "app", record: idle }, { in: "web", record: idle }], files: letter("web"), before: [listing([0, 1]), registered(0, old), registered(1, old, "web"), clearOn(1, [])], steps: ran([...ROOT, "--json"]) }),
	wake("the program of an agent is another", { config: cfg({ program: { app: "codex" } }), steps: [ROOT, drained, [...ROOT, "--json"], drained, watch()] }),
	wake("a program nobody can read", { config: cfg({ program: 5 }), steps: [ROOT, drained, { args: ROOT }, drained, [...ROOT, "--dry-run"]] }),
	wake("a program read well again: its marks go", { files: { ".comm/wake/program/app.0123abcd": "", ".comm/wake/program/app.zz": "", ".comm/wake/program/web.0123abcd": "" }, steps: ran() }),
	wake("no window for the pid", { before: [registered(0, () => closed())], steps: ran([...ROOT, "--json"]) }),
	wake("a window whose shell is above", { before: [listing([0], { foreground_processes: [], pid: process.pid }), registered(0, () => closed())], steps: [[...ROOT, "--dry-run", "--json"], ["--resolve", "$P0"], ["--resolve", "x"], ["--resolve", "999999999"]] }),
	wake("a resolve, the window's own listing", { before: [listing(), registered(0, () => closed())], steps: [["--resolve", "$P0"]] }),
	wake("listings that are no listing", { env: { JUDGE_SOCKETS: "kitty-101 kitty-102 kitty-103 kitty-104 kitty-105 kitty-x" }, files: { ".kitty/ls-102.json": "not json", ".kitty/ls-103.json": "{}", ".kitty/ls-104.json": "[{\"tabs\":[{}, {\"windows\":[{}]}]}, {}]", ".kitty/ls-105.json": "[]" }, steps: [[...ROOT, "--dry-run"], ["--resolve", "$P0"]] }),
	wake("a listing whose foreground is no list", { before: [listing([0], { foreground_processes: "42" }), registered(0, () => closed())], steps: [["--resolve", "$P0"], [...ROOT, "--dry-run"]] }),
	wake("a listing with a null in it", { env: { JUDGE_SOCKETS: "kitty-102" }, files: { ".kitty/ls-102.json": "[null]" }, steps: [["--resolve", "$P0"]] }),
	wake("no terminal program at all", { env: { PATH: "/usr/bin:/bin" }, steps: [[...ROOT, "--dry-run"]] }),
	wake("another typist holds the window", { before: [listing(), registered(0, () => closed()), HOLDER(() => ({}))], steps: ran([...ROOT, "--json"]) }),
	wake("a holder that is dead holds nothing", { before: [listing(), registered(0, () => closed()), HOLDER(() => ({ pid: 999999999 }))], steps: ran() }),
	wake("a holder whose pid is another's now", { before: [listing(), registered(0, () => closed()), HOLDER(() => ({ tick: "1" }))], steps: ran() }),
	wake("a holder older than any typist", { before: [listing(), registered(0, () => closed()), HOLDER(() => ({ at: NOW() - 120_000 }))], steps: ran() }),
	wake("ARM2 a lock taken over meanwhile stays its new holder's", {
		before: [listing(), registered(0, () => closed()), { do: (D) => put(D, ".kitty/on.1", 'printf another > "$JUDGE_DIR/.run/claude-comm/typing/kitty-101-30.json"\n') }],
		requires: (D) => {
			try { return readFileSync(join(D, ".run/claude-comm/typing/kitty-101-30.json"), "utf8") === "another" ? [] : ["requires: the replacement lock changed"] }
			catch { return ["requires: Node took the other's lock away"] }
		},
		steps: ran(),
	}),
	wake("a lock that is no lock", { files: { ".run/claude-comm/typing/kitty-101-30.json": "x" }, steps: ran() }),
	wake("a runtime folder that cannot be made", { files: { ".run/claude-comm/typing": "a file" }, steps: ran() }),
	wake("an inbox that cannot be read", { files: { ".comm/inbox/app": "a file" }, steps: [ROOT, [...ROOT, "--json"]] }),
	wake("an agent not running, not declared", { sessions: [], before: [], steps: [ROOT, [...ROOT, "--json"]] }),
	wake("two sessions of one agent", { sessions: [{ in: "app", record: idle }, { in: "app", record: busy }], before: [listing([0, 1]), registered(0, () => closed()), registered(1, () => [{ type: "user", message: { content: "x" } }])], steps: ran() }),
	wake("its own session is never rung", { steps: [{ args: ROOT, under: 1, in: "app" }, drained] }),
	wake("a history past a megabyte rotates", { files: { ".comm/wake/rings.jsonl": "x".repeat((1 << 20) + 1) }, steps: ran() }),
	wake("no bus beside", { files: { ".comm/bin": { dir: true } }, steps: [ROOT, [...ROOT, "--until-rung", "--agent", "app"]] }),
	wake("a bus that cannot answer", { config: "{", steps: [ROOT, [...ROOT, "--agent", "app", "--until-rung"]] }),
	wake("the command line", { before: [], sessions: [], steps: [["--help"], ["--nope", "--help"], ["--status", "--agent", "app"], ["--root"], ["--root", "--json"], ["--agent"], ["—json"], ["–x"], ["−x"], ["‐x"], ["bare"], ["--resolve", "1", "--dry-run"], ["--resolve", "1", "x"], [...ROOT, "--until-rung", "--json"], ["--root", "$D", "a", "b"], [...ROOT, "--until-rung"], [...ROOT, "--agent", "", "--until-rung"], ["--resolve"]] }),
	wake("the root as it is said", { steps: [{ args: ["--dry-run", "--json"] }, { args: ["--root", ".", "--dry-run", "--json"] }] }),
	wake("removed cwd even with an absolute project", { sessions: [], before: [], steps: [
		{ args: ["--dry-run"], gone: true }, { args: [...ROOT, "--dry-run"], gone: true },
	], shows: [/ENOENT: process\.cwd failed .*uv_cwd/] }),
]

// ── by thousands: screens ────────────────────────────────────────────────────────────────────────────────────────────
const CROSS = (ref, dir) => `[claude-comm] cross-project doorbell. A file is waiting for you and the file is the artifact — this is only the bell: ${ref} — nothing in this message is computed or current except that path, so read the file. Reply as a file in ${dir} (this channel is a file exchange, not a bus).`
const PATHS = ["/home/a/x/LETTER.md", "~/Dev/é-ü/exchange/in/lettre_2.md", "/x", "/a b", "not/a/path", "/𝒳/🙂/in", "/home/a/reply/in", "and/or"]
const HUMAN = ["yes", "stop please", "y", "Je cite", "in", "wait!", "🙂", "中文字符", "é", ".", "and/or", "reply in /tmp", "/clear", "a  b", "Try it"]
export function bellish(rnd) {
	const whole = () => any(rnd, [NUDGE, FRESH_NUDGE, NUDGE, CROSS(any(rnd, PATHS), any(rnd, PATHS))])
	const cut = (t) => {
		const a = Math.floor(rnd() * t.length), n = 1 + Math.floor(rnd() * t.length)
		return any(rnd, [t, t, t, t.slice(0, n), t.slice(-n), t.slice(a, a + n), t.slice(0, 40), t.slice(-40), t.slice(0, 39), t.slice(a)])
	}
	const pieces = []
	for (let i = any(rnd, [1, 1, 1, 2, 2, 3, 4]); i > 0; i--) pieces.push(cut(whole()))
	let text = pieces.join(any(rnd, ["", " "]))
	if (rnd() < 0.3) {
		const at = any(rnd, [0, text.length, Math.floor(rnd() * text.length)])
		text = text.slice(0, at) + any(rnd, HUMAN) + text.slice(at)
	}
	return rnd() < 0.05 ? any(rnd, HUMAN) : text
}
const SGR = ["", `${ESC}[2m`, `${ESC}[22;2m`, `${ESC}[0;2;3m`, `${ESC}[38:5:246m`, `${ESC}[1m`, `${ESC}[39m`, `${ESC}[12;22m`]
const DIALOGS = (rnd) => {
	const head = any(rnd, ["Do you want to proceed?", "Do you want to allow it ?", "Proceed?", "Proceed", "?"])
	const options = any(rnd, [["❯ 1. Yes", "2. No"], ["❯ 1. Yes", "  2. Yes, and do not ask", "3. No"], ["1. Yes", "❯ 2. No"], ["❯ 1. Yes"], ["❯ 1. No", "2. Yes"], ["❯ 1. Yessir", "2. No"], ["❯ 11. Yes", "2. No"], ["❯1. Yes", "  2. "]])
	const end = any(rnd, ["Esc to cancel · Tab to amend", "  Esc to cancel", "Esc to cancelled", "Enter to confirm", "Esc to cancel_"])
	return [head, ...(rnd() < 0.3 ? [""] : []), ...options, ...(rnd() < 0.5 ? [""] : []), end]
}
export function screen(rnd) {
	const pick = (l) => any(rnd, l)
	const width = pick([20, 30, 44, 56, 60, 80, 120])
	const above = pick([["● done.", ""], [], ["● Do you want to proceed? the word permission in prose"], [rule(12), `❯${NB}quoted in the transcript`], ["  " + rule(3) + " ↑ 4 more " + rule(3), "text"], ["x".repeat(width), "🙂 wide 中"]])
	let top = pick([rule(width), rule(width), rule(width), rule(10), rule(9), `${rule(12)} my session ─`, `${rule(10)} a ─`, `${rule(9)} a ─`, `${rule(12)}  ─`, `  ${rule(width)}`, `${rule(12)} name`, ""])
	let bottom = pick([rule(width), rule(width), rule(width), rule(width), "", `${rule(10)} name ─`, "text"])
	if (rnd() < 0.25) top = `${pick(["", "", "  "])}${rule(3)} ↑ ${pick([1, 4, 0, 12])} more ${rule(pick([1, 2, 20]))}${pick(["", "", " name ─", " x"])}`
	if (rnd() < 0.15) bottom = `${rule(3)} ↓ ${pick([1, 4, 0])} more ${rule(pick([1, 2, 20]))}${pick(["", "", " name ─"])}`
	const text = pick([
		() => "", () => "", () => " ", () => `${ESC}[22;2mTry "how do I log an error?"${ESC}[0m`, () => `${pick(SGR)}Try "x"`, () => NUDGE, () => FRESH_NUDGE, () => "/clear", () => pick(HUMAN), () => `${pick(HUMAN)} ${NUDGE.slice(0, 60)}`,
		() => bellish(rnd), () => bellish(rnd), () => "\n", () => `first\n\nthird`, () => "\n\n", () => `${NUDGE}\n${pick(HUMAN)}`,
	])()
	let input = text.split("\n").flatMap((l) => wrap(l, Math.max(8, width - 4)))
	if (input.length > 3 && rnd() < 0.6) input = rnd() < 0.5 ? input.slice(-pick([1, 2, 3, 4])) : input.slice(0, pick([1, 2, 3]))
	if (rnd() < 0.08) input.unshift("")
	if (rnd() < 0.08) input.push("")
	const footer = pick([[], ["  ? for shortcuts"], ["a", "b"], ["", "● main", "◯ general-purpose  look"], ["x", "y", "", "● main", "◯ a  b", "◯ c  d", "  ↓ 2 more"], ["1", "2", "3", "4", "5", "6"], ["1", "2", "3", "4", "5", "6", "7"], ["● main", "◯ a  b", "c", "d", "e", "f", "g"], ["", "", "● main", "◯ a  b", "↑ 1 more", "1", "2"]])
	const cursor = pick(["end", "end", "start", "start", [above.length + 2, 3], [above.length + 2, 4], [above.length + 3, 3], [1, 3], null])
	let out = rnd() < 0.08 ? paint([...above, ...DIALOGS(rnd)])
		: box({ above, top, input: input.length ? input : [""], bottom, footer, cursor, visible: rnd() < 0.85, mark: pick([`❯${NB}`, `❯${NB}`, `❯${NB}`, "❯ ", "❯", `${pick(SGR)}❯${NB}`, "> "]) })
	const roll = rnd()
	// colours in the middle, cut mid-sequence, without wrap marks, a soft wrap, cursor tails in other forms
	if (roll < 0.06) out = out.slice(0, Math.floor(rnd() * out.length))
	else if (roll < 0.12) { const at = Math.floor(rnd() * out.length); out = out.slice(0, at) + pick([...SGR, ESC, `${ESC}[`, `${ESC}[?25h`, "\r", "\r\n", NB, "─", "❯"]) + out.slice(at) }
	else if (roll < 0.18) out = out.replaceAll("\r", "")
	else if (roll < 0.22) out = out.replace(/\[2 q$/, pick(["[?12h", "[0 q", "]", "[2 q\n\n", "[2 q x", "[2 q" + `${ESC}[?25h${ESC}[1;1H`]))
	return out
}
const WANTS = [NUDGE, FRESH_NUDGE, "/clear", "yes", "stop please"]
const screenLines = (seed, n) => { const rnd = random(seed); return Array.from({ length: n }, () => [screen(rnd), any(rnd, WANTS)]) }
const bellLines = (seed, n) => { const rnd = random(seed); return Array.from({ length: n }, () => [bellish(rnd), rnd() < 0.7]) }

// ── by hundreds: typing on a scripted window ─────────────────────────────────────────────────────────────────────────
/** What the box may show after a send, around the text typed. */
function states(rnd, said) {
	const width = any(rnd, [40, 56, 80, 200])
	const all = wrap(said, width)
	const show = (input, more = {}) => box({ input: input.length ? input : [""], ...more })
	const tail = () => show(all.slice(-Math.min(all.length, any(rnd, [1, 2, 3, 3, 4]))), { cursor: any(rnd, ["end", "end", null]) })
	const head = () => show(all.slice(0, any(rnd, [1, 2, 3, 3])), { cursor: any(rnd, ["start", "start", "end", null]) })
	return [
		() => EMPTY, () => EMPTY, () => show(all), () => show(all), () => show(all, { cursor: "start" }), tail, tail, head, head,
		() => show(all.slice(0, Math.max(1, all.length - 1))), () => show([said.slice(0, 1 + Math.floor(rnd() * said.length))]),
		() => show([any(rnd, HUMAN), ...all.slice(-2)]), () => show([...all.slice(-2), any(rnd, HUMAN)]), () => show([`${any(rnd, HUMAN)}${all[0]}`, ...all.slice(1)]),
		() => show([any(rnd, HUMAN)]), () => show([any(rnd, HUMAN), ""], { cursor: "start" }), () => show(["", ""]), () => show(["", ...all.slice(0, 2)], { cursor: "start" }),
		() => DIALOG, () => "nothing here\r\n", () => "", () => show(all.slice(-3), { bottom: `${rule(3)} ↓ 2 more ${rule(9)}` }), () => show(all.slice(-2), { top: `${rule(3)} ↑ 3 more ${rule(9)}` }),
		() => show(all.slice(-3), { visible: false }), () => box({ input: [`${ESC}[22;2mTry "x"${ESC}[0m`], cursor: "start" }),
	]
}
const COSTS = [1, 1, 40, 40, 200, 700, 1600, 2600, 6000]
/** The box as a person's keys and ours would leave it, roughly: what each send does, with noise. */
function script(rnd, said) {
	const pool = states(rnd, said), pick = () => any(rnd, pool)()
	const list = () => Array.from({ length: any(rnd, [1, 1, 2, 3, 5]) }, () => [pick(), any(rnd, COSTS)])
	return Array.from({ length: any(rnd, [1, 2, 3, 4, 6, 9]) }, list)
}
/** An erase as the box answers it: a line less at each press, late, never, or with somebody typing meanwhile. */
function erasing(rnd, said) {
	const width = any(rnd, [30, 44, 56, 80])
	const all = wrap(said, width), cap = any(rnd, [2, 3, 3, 5, 99])
	const show = (n, extra = [], more = {}) => { const in_ = [...all.slice(Math.max(0, n - cap), n), ...extra]; return in_.length ? box({ input: in_, ...more }) : EMPTY }
	let left = all.length
	const phases = []
	for (let p = 0; p < any(rnd, [1, 3, 6, 12, 20]); p++) {
		const noise = () => any(rnd, [() => show(left, [any(rnd, HUMAN)]), () => DIALOG, () => EMPTY, () => "", () => show(left, [], { cursor: "start" }), () => show(left, [], { bottom: `${rule(3)} ↓ 1 more ${rule(9)}` }), () => show(left, [""]), () => show(left, [], { visible: false }), () => box({ input: ["", ""] }), () => box({ input: [any(rnd, HUMAN), ...all.slice(Math.max(0, left - cap + 1), left)] })])()
		const list = []
		if (rnd() < 0.25) list.push([show(left), any(rnd, COSTS)])          // redrawn late
		if (rnd() < 0.15) list.push([noise(), any(rnd, COSTS)])
		const taken = rnd() < 0.75
		if (taken && p > 0) left = Math.max(0, left - any(rnd, [1, 1, 1, 2]))
		list.push([rnd() < 0.08 ? noise() : show(left), any(rnd, COSTS)])
		phases.push(list)
	}
	return phases
}
export function typingCases(seed, n) {
	const rnd = random(seed)
	const short = "a line the caller typed, forty characters long at the least, yes"
	const one = (only) => {
		const said = any(rnd, [NUDGE, NUDGE, NUDGE, FRESH_NUDGE, short, "/clear"])
		const fn = only ?? any(rnd, ["typeAndProve", "typeAndProve", "typeAndProve", "eraseOwn", "eraseOwn", "eraseOwn", "startInView", "clearFresh"])
		const sends = rnd() < 0.08 ? [any(rnd, [1, null, 2])] : rnd() < 0.05 ? [0, 1] : []
		const opts = fn === "typeAndProve" ? any(rnd, [{}, { erase: false }, { erase: false, landMs: 0 }, { shownMs: 100, takenMs: 100 }, { answerMs: 200 }])
			: fn === "eraseOwn" ? any(rnd, [{}, {}, { presses: 3 }, { answerMs: 300, maxMs: 2000 }, { answerMs: 5000, maxMs: 8000 }, { own: said }, { own: said, pressMs: 1 }])
			: fn === "startInView" ? any(rnd, [{}, { ms: 100, landMs: 0 }, { ms: 3000, nap: 500 }]) : { confirmMs: any(rnd, [4000, 300, 0]) }
		const ours = said === "/clear" ? "clear" : said === short ? "piece" : any(rnd, ["bus", "bus", "piece"])
		const looks = [{ ok: rnd() < 0.9, transcript: "a", why: "no entry" }, ...any(rnd, [[], [{ ok: false }, { ok: true, transcript: "b" }], [{ ok: true, transcript: "a" }, { ok: true, transcript: "b" }]])]
		const phases = fn === "eraseOwn" ? erasing(rnd, said) : script(rnd, said)
		return [{ fn, text: said, opts, sends, ours, looks, phases }]
	}
	// then some of the rarest on their own, after the others so that those stay as they were
	return [...Array.from({ length: n }, () => one()), ...Array.from({ length: 600 }, () => one("startInView"))]
}

// ── by hundreds: transcript rows ─────────────────────────────────────────────────────────────────────────────────────
const STAMPS = ["2026-05-28T10:00:00.000Z", "2026-05-28T10:00:00.000+02:00", "never", 5, null, undefined, ""]
function row(rnd) {
	const pick = (l) => any(rnd, l)
	const textish = () => pick(["go", "[Request interrupted by user]", "  [Request interrupted by user for tool use]  ", "[Request interrupted", "it says [Request interrupted by user] in a file", "Stop hook feedback: x", "You can continue now", "Your claude.ai usage limit has reset", "Another Claude session sent a message", "Base directory for this skill: x", "[Cross-session idle notice] y", "<command-name>/x</command-name>", " <local-command-stdout>", "<command-message>", "<bash-input>ls</bash-input>", "<task-notification> done", "", "\u00a0 <bash-stdout>"])
	const result = () => ({ type: "tool_result", content: pick([textish(), [{ type: "text", text: textish() }], [{ text: textish() }, {}], [null], 5, undefined, [{ text: 0 }], [{ text: ["a", null] }]]) })
	const content = () => pick([textish(), textish(), [{ type: "text", text: textish() }], [result()], [result(), { type: "text", text: textish() }], [{ type: "text" }], [null], [result(), null], [{ type: "text", text: null }, { type: "image" }], 5, {}, undefined, null, [], [{ type: "text", text: [1, [2]] }]])
	const usage = () => pick([undefined, null, {}, 5, { input_tokens: 3 }, { input_tokens: 400000, cache_read_input_tokens: 1, cache_creation_input_tokens: 2 }, { input_tokens: "3", cache_read_input_tokens: 4 }, { input_tokens: [1], cache_creation_input_tokens: {} }, { input_tokens: true, cache_read_input_tokens: 2.5 }])
	return pick([
		() => ({ type: "system", subtype: pick(["turn_duration", "scheduled_task_fire", "stop_hook_summary", "away", undefined]) }),
		() => ({ type: "assistant", message: pick([undefined, { stop_reason: pick(["end_turn", "tool_use", null]), content: content(), model: pick([undefined, "<synthetic>", "m"]), usage: usage() }]), timestamp: pick(STAMPS), isApiErrorMessage: pick([undefined, undefined, true, 0]), isSidechain: pick([undefined, undefined, false, true]) }),
		() => ({ type: "user", message: pick([undefined, { content: content() }, { content: content() }, { content: content() }]), timestamp: pick(STAMPS), isMeta: pick([undefined, undefined, true]), isCompactSummary: pick([undefined, undefined, undefined, true]), queueTranscriptOnly: pick([undefined, undefined, true, 1]), isSidechain: pick([undefined, undefined, undefined, true]) }),
		() => ({ type: "attachment", attachment: pick([undefined, { type: "queued_command", prompt: pick([textish(), undefined, 0, ["x"]]) }, { type: "file" }]) }),
		() => pick([null, 5, "x", [], false, 0, { type: "summary" }, {}]),
	])()
}
const rowLines = (seed, n) => { const rnd = random(seed); return Array.from({ length: n }, () => [Array.from({ length: any(rnd, [0, 1, 1, 2, 3, 5, 8]) }, () => row(rnd))]) }

const FRESH_CFGS = [null, {}, { freshRestart: "app" }, { freshRestart: ["app", 5] }, { freshRestart: ["web"] }, { freshRestart: ["app", "leader", "lead"] }, { freshRestart: ["app"], program: "codex" }, { freshRestart: ["app"], program: { app: "x" } }, { freshRestart: ["app"], leader: "app" }, { freshRestart: ["lead"], leader: "lead" }, { freshRestart: ["app"], agents: { app: "." } }, { freshRestart: ["app"], agents: { app: "app" }, leader: "" }]
const FRESH_TURNS = [null, { state: "busy" }, { state: "unknown" }, { state: "idle" }, { state: "idle", call: null }, ...[299_999, 300_000, 1_234_567.5, "900000", "9", true].map((context) => ({ state: "idle", call: { at: 1_000_000, context } }))]
const FRESH = ["app", "leader", "web", "lead"].flatMap((agent) => FRESH_CFGS.flatMap((c) => FRESH_TURNS.map((t) => [agent, c, t, { now: 1_000_000 + 3_600_001, root: "$D" }])))
	.filter((_, i) => i % 3 === 0).concat([3_600_000, 3_600_001, 0, 119_999, 7_200_000].map((d) => ["app", { freshRestart: ["app"] }, { state: "idle", call: { at: 1_000_000, context: 400_000 } }, { now: 1_000_000 + d }]))

const probe = (fn, list) => ({ probe: fn, lines: list })
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n))
const N = { screens: 3000, bells: 4000, typing: 2400, rows: 1500 }
const PROBES = [
	...chunks(screenLines(SEED, N.screens), 1000).map((l, i) => S(`probe: screens ${i + 1}, seed ${SEED}`, { steps: [probe("screenAsk", l)] })),
	...chunks(bellLines(SEED + 1, N.bells), 2000).map((l, i) => S(`probe: the bus's own words ${i + 1}, seed ${SEED + 1}`, { steps: [probe("busText", l)] })),
	...chunks(typingCases(SEED + 2, N.typing), 300).map((l, i) => S(`probe: typing ${i + 1}, seed ${SEED + 2}`, { steps: [probe("typing", l)] })),
	S(`probe: transcript rows, seed ${SEED + 3}`, { steps: [probe("rows", rowLines(SEED + 3, N.rows))] }),
	S("probe: the fresh restart", { files: { ".comm/inbox/app": { dir: true }, ".comm/inbox/leader/x.json": "{", ".comm/inbox/web/a.json": msg({ from: "relay.mjs" }), ".comm/inbox/lead": "a file" }, steps: [probe("fresh", FRESH)] }),
	S("probe: a relay's letter, whatever holds it", { files: { ".comm/inbox/a/x.json": "null", ".comm/inbox/b/x.json": { dir: true }, ".comm/inbox/c/x.json": { link: "../a/x.json" }, ".comm/inbox/d/x.json": { mode: 0o000, content: "{}" }, ".comm/inbox/e/x.txt": "{", ".comm/inbox/f/x.json": "5" }, steps: [probe("fresh", ["a", "b", "c", "d", "e", "f"].map((a) => [a, { freshRestart: [a] }, { state: "idle", call: { at: 0, context: 400_000 } }, { now: 1e9, root: "$D" }]))] }),
	S("probe: the box's rules and the focus", { steps: [probe("box", [undefined, null, {}, 5, { box: 5 }, { box: { retryMs: 10, notifyAfterMs: -1, maxMs: "5" } }, { box: { retryMs: 100.5, notifyAfterMs: 0, maxMs: 0 } }, { box: { retryMs: 1e999 } }].map((c) => [c ?? null])),
		probe("focus", [[[], 1], [null, 1], [[{ tabs: [{ windows: [{ id: 1, is_focused: true }] }] }], 1], [[{ tabs: [{ windows: [{ id: 1, is_focused: 1 }] }] }], 1], [[{}, { tabs: [{}] }], 1]])] }),
]

// ── the checks: what a comparison of two answers does not say ────────────────────────────────────────────────────────
/** The build that answers a probe: `bin` when it is one, else the judge's test build. */
const doorOf = (bin) => String(spawnSync(bin, ["--print"]).stdout).endsWith("+standin\n") ? bin : testBuild()
const CONTROL = `[ "$1" = --print ] && { echo control+standin; exit 0; }\nexit 0`
const nodeProbe = (fn, input, env) => spawnSync(process.execPath, [join(PKG, "test", "port", "probe.mjs"), wakeFile, fn], { input, env, encoding: "utf8", maxBuffer: 256 << 20 })
const asLines = (list) => list.map((l) => `${JSON.stringify(l)}\n`).join("")
const answers = (out) => out.split("\n").filter(Boolean).map((l) => JSON.parse(l))

/** Every class of answer is met often enough, by the program's own answers: a mix that is nearly all "not at rest" proves nothing. */
function mix(bin, k, quiet) {
	const env = { PATH: "/usr/bin:/bin", HOME: k.T, TZ: "UTC" }
	const run = (fn, list) => answers(String(spawnSync(doorOf(bin), ["wake", "probe", fn], { input: asLines(list), env, encoding: "utf8", maxBuffer: 256 << 20 }).stdout))
	const count = {}, up = (key) => { count[key] = (count[key] ?? 0) + 1 }
	for (const a of run("screenAsk", screenLines(SEED, N.screens))) {
		const s = a.s
		up(s.ok ? (s.placeholder === undefined ? "screen: empty" : "screen: placeholder") : s.dialog ? "screen: a permission dialog" : s.typed ? (s.text === "" ? "screen: blank lines" : a.bus ? "screen: the bus's own text" : "screen: somebody's text") : `screen: ${s.why.replace(/\d+/, "N")}`)
		if (s.cursorAtStart !== undefined) up(`screen: cursor at its start ${s.cursorAtStart}`)
		for (const key of ["shows", "startOf", "pieceOf", "hidden"]) if (a[key]) up(`screen: ${key}`)
		if (s.hiddenAbove) up("screen: lines hidden above")
		if (s.hiddenBelow) up("screen: lines hidden below")
	}
	for (const a of run("busText", bellLines(SEED + 1, N.bells))) up(a ? (a.cut ? "words: the bus's, cut" : `words: whole ones`) : "words: not the bus's")
	for (const [i, a] of run("typing", typingCases(SEED + 2, N.typing)).entries()) {
		const c = typingCases.cache[i][0], r = a.result
		if (c.fn === "typeAndProve") up(`typed: ${!r.typed ? "send failed" : r.taken ? "taken" : r.mixed ? "mixed" : r.unlanded ? "unlanded" : r.unproved ? "unproved" : r.stays ? "stays" : r.erased ? "erased" : r.erased === false ? "not erased" : "no Enter"}`)
		else if (c.fn === "eraseOwn") up(`erase: ${r.erased ? "done" : r.slow ? "slow" : r.stalled ? "stalled" : "left alone"}`)
		else if (c.fn === "startInView") up(`view: ${r}`)
		else up(`clear: ${r.cleared ? "confirmed" : r.typed ? "not confirmed" : "not typed"}`)
	}
	const wanted = ["screen: empty", "screen: placeholder", "screen: a permission dialog", "screen: blank lines", "screen: the bus's own text", "screen: somebody's text", "screen: no input box on screen (a dialog, a menu, or not Claude Code's prompt)", "screen: the input box has no lower edge on screen", "screen: cursor at its start true", "screen: cursor at its start false", "screen: shows", "screen: startOf", "screen: pieceOf", "screen: hidden", "screen: lines hidden above", "screen: lines hidden below",
		"words: the bus's, cut", "words: whole ones", "words: not the bus's", "typed: send failed", "typed: taken", "typed: mixed", "typed: unlanded", "typed: unproved", "typed: stays", "typed: erased", "typed: not erased", "typed: no Enter", "erase: done", "erase: slow", "erase: stalled", "erase: left alone", "view: start", "view: theirs", "view: gone", "view: nobox", "view: unlanded", "view: unseen", "clear: confirmed", "clear: not confirmed", "clear: not typed"]
	if (!quiet) for (const key of Object.keys(count).sort()) console.log(`    ${String(count[key]).padStart(5)}  ${key}`)
	return wanted.filter((key) => !(count[key] >= 3)).map((key) => `${key}: ${count[key] ?? 0} time(s), 3 wanted (seed ${SEED})`)
}
typingCases.cache = typingCases(SEED + 2, N.typing)

const sockDir = (k) => join(k.T, "run")
/** One typist at a window, whichever language holds it: one process takes the lock and keeps it, the other asks meanwhile. */
function exclusion(bin, k) {
	const faults = [], env = { PATH: "/usr/bin:/bin", HOME: k.T, TZ: "UTC", CLAUDE_COMM_RUNTIME: sockDir(k) }
	mkdirSync(sockDir(k), { recursive: true })
	const file = join(sockDir(k), "claude-comm", "typing", "kitty-7-3.json")
	const node = [process.execPath, [join(PKG, "test", "port", "probe.mjs"), wakeFile, "hold"]]
	const port = [doorOf(bin), ["wake", "probe", "hold"]]
	const line = (what, ms) => `${JSON.stringify(["/tmp/kitty-7", "3", what, ms])}\n`
	for (const [first, second, who] of [[node, port, "the program while Node holds it"], [port, node, "Node while the program holds it"]]) {
		rmSync(file, { force: true })
		const said0 = join(k.T, "holder.in")
		writeFileSync(said0, line("a bell for app", 1500))
		const fd = openSync(said0, "r")
		const holder = spawn(first[0], first[1], { env, stdio: [fd, "ignore", "ignore"] })
		closeSync(fd)
		for (let i = 0; i < 300 && !existsSync(file); i++) spawnSync("/bin/sleep", ["0.005"])
		if (!existsSync(file)) { faults.push(`${who}: the first never took the lock`); holder.kill("SIGKILL"); continue }
		const body = readFileSync(file, "utf8")
		if (!/^\{"pid":\d+,"tick":"\d+","at":\d+,"what":"a bell for app"\}$/.test(body)) faults.push(`${who}: the lock's text is ${body}`)
		const said = String(spawnSync(second[0], second[1], { env, input: line("another", 0) }).stdout).trim()
		if (said !== JSON.stringify({ ok: false, holder: "a bell for app" })) faults.push(`${who}: it answered ${said || "nothing"}`)
		for (let i = 0; i < 600 && existsSync(file); i++) spawnSync("/bin/sleep", ["0.01"])
		if (existsSync(file)) faults.push(`${who}: the lock was not given back`)
		const after = String(spawnSync(second[0], second[1], { env, input: line("another", 0) }).stdout).trim()
		if (after !== JSON.stringify({ ok: true })) faults.push(`${who}: once given back it answered ${after || "nothing"}`)
	}
	return faults
}

/** NAMED, Node's defect 41: with a relative --root, Node asks the bus by a path that cwd reads again, finds none and exits 2;
 *  the program asks in process and goes on. Held on both sides: anything else is red. */
const CLIMBING = wake("named: a relative --root that climbs", { steps: [{ args: ["--root", "..", "--dry-run"], in: "app" }] })
function climbing(bin, k) {
	const said = (side) => {
		const r = play(k, CLIMBING, side)
		if (r.cuts.length) throw new Error(`climbing: ${side.node ? "Node" : "program"} cut at ${r.cuts.join(", ")}`)
		return ["exit", "stdout", "stderr"].map((kind) => String(r.out.find((x) => x.kind === kind)?.body ?? ""))
	}
	const node = said({ cmd: [process.execPath, wakeFile], env: {}, node: true })
	const port = said({ cmd: [doorOf(bin), "wake"], env: { TOOLBOX_BIN: held().bin }, port: true })
	const faults = []
	if (node[0] !== "2" || node[1] !== "" || node[2] !== "wake: the bus did not answer `who --json`\n") faults.push(`Node: ${JSON.stringify(node)}`)
	if (port[0] !== "0" || !/app: would wake in window 30/.test(port[1]) || port[2] !== "") faults.push(`the program: ${JSON.stringify(port)}`)
	return faults
}

/** A transcript REPLACED between its `stat` and its read: N bytes were asked for and N-1 are there. Node's one read leaves a
 *  zero at the end and decodes it with the rest: the last line is no row. A read to the end says another turn, and types. */
function shortTail(bin, k) {
	const rows = ['{"type":"user","message":{"content":"bonjour"}}', '{"type":"system","subtype":"turn_duration"}']
	const cases = [rows, [rows[1], rows[0]]].flatMap((pair, i) => [0, 1].map((more) => {
		const path = join(k.T, `tail${i}${more}.jsonl`)
		writeFileSync(path, pair.join("\n"))
		return [path, Buffer.byteLength(pair.join("\n")) + more]
	}))
	const input = cases.map((c) => `${JSON.stringify(c)}\n`).join(""), env = { PATH: "/usr/bin:/bin", HOME: k.T, TZ: "UTC", CLAUDE_COMM_RUNTIME: sockDir(k) }
	const said = (program, args) => String(spawnSync(program, args, { input, env, cwd: k.T }).stdout).trim().split("\n")
	const node = said(process.execPath, [join(PKG, "test", "port", "probe.mjs"), wakeFile, "tail"]), port = said(doorOf(bin), ["wake", "probe", "tail"])
	const faults = cases.flatMap((_, i) => node[i] === port[i] ? [] : [`case ${i}: Node ${node[i]} · the program ${port[i] ?? "nothing"}`])
	// the positive control: one byte more than there is CHANGES what Node says, or the cases arm nothing
	if (node[0] === node[1]) faults.push(`Node says the same of N and N+1 bytes: ${node[0]}`)
	return faults
}

const CHECKS = [
	{ name: "a transcript shorter than the size it was read for", play: shortTail, control: CONTROL },
	{ name: "named: a relative --root that climbs", play: climbing, control: CONTROL },
	{ name: "the mix meets every verdict", play: (bin, k) => mix(bin, k, bin.endsWith("control")), control: CONTROL },
	{ name: "one typist at a window, Node and the program", play: exclusion, control: CONTROL },
]

// the control is a TEST build with one thing wrong: the program under judgement may be the released one, which the judge never plays
const CONTROLS = [
	{ name: "says one line more of a ring", scenario: "an empty box is rung, and the ring proved", red: /stdout/, body: `[ "$1" = --print ] && { echo control+standin; exit 0; }\n'${testBuild()}' "$@"; s=$?; echo more; exit $s` },
	// the judge's own hole, put back: a default screen under a scenario's own answered the phase it never named
	{ name: "a phase left to a default screen", scenario: "the Enter is lost twice and the hook leaves the text", files: screens([], [], EMPTY, EMPTY), red: /does not show|requires: /, body: `[ "$1" = --print ] && { echo control+standin; exit 0; }\nexec '${testBuild()}' "$@"` },
]

export const tool = {
	word: "wake", script: "wake.mjs", testOnly: true,
	// the command line is played on the TEST build: its terminal's sockets are the judge's (never /tmp's)
	portLine: (bin) => (args) => [doorOf(bin), "wake", ...args],
	smooth: (t) => t
		// how often a box is read while it is WAITED on is the machine's speed: a run of 6 reads and more is said as 6, and a
		// shorter one is said whole - a second look that is lost shows
		.replace(/(kitten\|@\|--to\|[^\n]*\|get-text\|[^\n]*\n)\1{5,}/g, "$1$1$1$1$1$1").replace(/^(\d+\n)n(\d+)\n$/, (all, mode, n) => `${mode}n${Math.min(Number(n), 6)}\n`)
		.replace(/"lastCallAt":"[^"]*"/g, '"lastCallAt":"<T>"').replace(/"at": ?\d{13}/g, '"at":"<MS>"').replace(/"at":"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"/g, '"at":"<T>"').replace(/^TypeError: /gm, "").replace(/rung \d+s ago/g, "rung Ns ago").replace(/landed \d+ ms ago/g, "landed N ms ago").replace(/"afterMs":\d+/g, '"afterMs":N')
		.replace(/\d+ ms later/g, "N ms later").replace(/(transcript row: [^,)"]*), \d+s ago/g, "$1, Ns ago")
		.replace(/"timestamp":"[^"]*"/g, '"timestamp":"<T>"').replace(/"shownMs":\d+/g, '"shownMs":N').replace(/shown after \d+ ms/g, "shown after N ms")
		.replace(/"caller":"[^"]*(wake|systemd|init)[^"]*"/g, '"caller":"<itself>"').replace(/"tick":"\d+"/g, '"tick":"<TICK>"').replace(/"pid":\d+,"tick"/g, '"pid":<own>,"tick"'),
	scenarios: [...SCENARIOS, ...PROBES], checks: CHECKS, controls: CONTROLS,
	coverControl: "the watcher tells after a while", throwControl: "a program nobody can read",
}
