/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox reopen` against bin/reopen.mjs.
 *
 * NOTHING REAL IS REACHED: the stand-ins of test/port/wake.mjs (`kitten`, `kitty`, `notify-send`, `systemd-run`, `systemctl`, the
 * owner's `tell`) first on PATH, the terminal's sockets `JUDGE_SOCKETS`, and a `claude` that is `/bin/sleep`: what a stand-in
 * launch starts, with a working folder in the agent's, is a session to `who`, and is killed before the next side runs.
 */
import { writeFileSync, mkdirSync, readFileSync, readdirSync, readlinkSync, unlinkSync } from "node:fs"
import { join, dirname } from "node:path"
import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { S, msg, idle, busy, PKG, testBuild } from "./core.mjs"
import { STUBS, ENV, closed, screens, listing, drained } from "./wake.mjs"

const put = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)) }
const GUARD = process.env.JUDGE_GUARD ? `:${process.env.JUDGE_GUARD}` : ""
const REENV = { ...ENV, PATH: `$D/.bin${GUARD}:/usr/bin:/bin` }
const ROOM = { availableMb: 1 }
const ENTRY = { model: "haiku", effort: "low", say: "read your mail" }
const CFG = { leader: "leader", agents: { leader: ".", app: "app", web: "web" }, caps: ROOM, reopen: { app: ENTRY }, notify: ["tell"], reopenTiming: { startMs: 600, settleMs: 0, retryMs: 1000, tellMs: 0, lockMs: 400 } }
const cfg = (more = {}, app = {}) => ({ ...CFG, reopen: { app: { ...ENTRY, ...app } }, ...more })
const NAME = "2026-05-28T10-00-00-000Z-abc123"
const NEWER = "2026-05-29T10-00-00-000Z-def456"
const letter = (more = {}, to = "app", name = NAME) => ({ [`.comm/inbox/${to}/${name}.json`]: msg({ to, id: name, ...more }) })
const BIN = { ".comm/bin": { link: join(PKG, "bin") } }
const BASE = { ...STUBS, ...BIN, "app/.k": "", "web/.k": "", ".kitty/calls": "", ".kitty/ls-101.json": "[]" }
const NODE = { do: (D) => spawnSync("/bin/ln", ["-sf", process.execPath, join(D, ".bin", "node")]) }
const SLEEPER = { do: (D) => spawnSync("/bin/ln", ["-sf", "/bin/sleep", join(D, ".bin", "claude")]) }
/** Every stand-in session a launch of this project started, killed: the next side starts from nothing. */
const reap = { do: (D) => {
	for (const p of readdirSync("/proc")) {
		if (!/^\d+$/.test(p)) continue
		try { if (readlinkSync(`/proc/${p}/cwd`).startsWith(`${D}/`) && readFileSync(`/proc/${p}/cmdline`, "utf8").startsWith(`${D}/.bin/claude\0`)) process.kill(Number(p), "SIGKILL") } catch {}
	}
	// what the stand-in's own start wrote is named by its pid, each side its own: taken away once the run is over
	const dir = join(D, ".run/claude-comm/sessions")
	try { for (const f of readdirSync(dir)) if (readFileSync(join(dir, f), "utf8").includes("/opened.jsonl")) unlinkSync(join(dir, f)) } catch {}
} }
/** What a launch does: a window 77 with a session in app's folder; `takes`: it reads its mail; `marked`: it carries the mark. */
const launches = ({ session = true, takes = true, marked = true, registered = true } = {}) => ({ ".kitty/launch.sh": [
	`d=$JUDGE_DIR`,
	session ? `cd "$d/app" && { "$d/.bin/claude" 5 </dev/null >/dev/null 2>&1 & echo $! > "$d/.kitty/started"; }` : `echo 999999999 > "$d/.kitty/started"`,
	`read p < "$d/.kitty/started"`,
	// the session's own start, as the hook of a real one writes it
	session && registered ? `mkdir -p "$d/.run/claude-comm/sessions"; : > "$d/opened.jsonl"; printf '{"pid":%s,"boot":"%s","start":%s,"transcript":"%s","agent":"app","source":"startup","at":1780000000000}' "$p" "$(cat /proc/sys/kernel/random/boot_id)" "$(awk '{print $22}' /proc/$p/stat)" "$d/opened.jsonl" > "$d/.run/claude-comm/sessions/$p.json"` : ``,
	`printf '[{"id":1,"tabs":[{"id":2,"windows":[{"id":77,"pid":%s,"in_alternate_screen":true,"user_vars":${marked ? '{"CLAUDE_COMM_LAUNCHED":"app"}' : "{}"},"foreground_processes":[{"pid":%s}]}]}]}]' "$p" "$p" > "$d/.kitty/ls-101.json"`,
	takes ? `rm -f "$d"/.comm/inbox/app/*.json` : ``,
].join("\n") + "\n" })

const at = (ago) => new Date(Date.now() - ago).toISOString()
const young = (ago, more = {}) => ({ do: (D) => put(D, `.comm/inbox/app/${NAME}.json`, msg({ to: "app", id: NAME, ts: at(ago), ...more })) })
const record = (v) => ({ do: (D) => put(D, ".comm/reopen/app.json", typeof v === "function" ? v() : v) })
const ROOT = ["app", "--root", "$D"]
const DRY = [...ROOT, "--dry-run"]
const run = (args = ROOT, env) => [{ args, env, person: true }, drained, reap]
export const reopen = (name, sc) => S(name, {
	config: CFG, ...sc,
	files: { ...BASE, ...letter(), ...launches(), ...sc.files },
	env: { ...REENV, ...sc.env },
	steps: [NODE, SLEEPER, ...(sc.before ?? []), ...(sc.steps ?? run()), reap],
})
const hash = (s) => createHash("sha1").update(s).digest("hex")
const UNITOF = (D, id = NAME) => `comm-reopen-p-${hash(D).slice(0, 4)}-app-${id.replace(/[^A-Za-z0-9]/g, "").slice(-6)}`
const units = (rows) => ({ do: (D) => put(D, ".kitty/units", rows(UNITOF(D)).map((r) => `${r}\n`).join("")) })
const timer = (u, sub = "waiting") => `  ${u}.timer loaded active ${sub} x`
const service = (u, act = "active") => `  ${u}.service loaded ${act} running x`
const LOCKED = { ".comm/reopen/app.lock": { dir: true } }
const unit = (name, more = {}) => ({ COMM_REOPEN_UNIT: name, ...more })
/** A step run as the timer `unitName(D)` runs it. */
const fired = (suffix = "", tryTag, args = ROOT) => ({ do: (D, ctx) => {
	const env = { ...ctx.env, COMM_REOPEN_UNIT: `${UNITOF(D)}${suffix}` }
	if (tryTag !== undefined) env.COMM_REOPEN_TRY = tryTag
	const [program, ...rest] = ctx.line(args.map((a) => a.replace("$D", D)))
	const r = spawnSync(program, rest, { cwd: D, env: { ...env, PATH: env.PATH }, encoding: "utf8", timeout: 15_000 })
	writeFileSync(join(D, "fired.out"), `${r.status}\n${r.stdout}\n${r.stderr}\n`)
} })
const H = hash(NAME).slice(0, 12)

const SCENARIOS = [
	reopen("a closed agent with mail is opened", {}),
	reopen("opened, its session not in the registry and its mail still there", { files: launches({ takes: false, registered: false }), steps: run() }),
	reopen("opened, its session started and its mail still there", { files: launches({ takes: false }), steps: run() }),
	reopen("opened, its session started, its window without the mark", { files: launches({ takes: false, marked: false }), steps: run() }),
	reopen("opened, and its session dies at once", { files: launches({ session: false, takes: false }) }),
	reopen("opened, without its mark", { files: launches({ marked: false }) }),
	reopen("opened, no window found", { files: { ".kitty/launch.sh": "true\n" } }),
	reopen("the launch gives no id", { files: { ".kitty/launch.id": "nope\n" } }),
	reopen("the launch fails: refused, owner and leader told", { files: { ".kitty/launch.exit": "1\n" }, steps: [...run(), ...run(), ...run([...ROOT, "--now"])] }),
	reopen("a dry run says it would open it", { steps: run(DRY) }),
	reopen("A206: over the caps", { config: cfg({ caps: { availableMb: 1e12 } }), steps: [...run(), ...run(DRY)] }),
	reopen("nothing bounds it", { config: cfg({ caps: {} }) }),
	reopen("nothing waiting", { files: { ".comm/inbox/app": { dir: true }, [`.comm/inbox/app/${NAME}.json`]: "" }, steps: [...run(), ...run(DRY)] }),
	reopen("an fyi opens nothing", { files: letter({ kind: "fyi" }) }),
	reopen("not declared", { steps: [...run(["web", "--root", "$D"]), ...run(["ghost", "--root", "$D"])] }),
	reopen("already running", { sessions: [{ in: "app", record: idle }], steps: [...run(), ...run(DRY)] }),
	reopen("a close forced over this mail", { files: { ".comm/close/app.json": { at: "2026-06-01T00:00:00.000Z", forced: true, by: "leader" } }, steps: [...run(), ...run(DRY)] }),
	reopen("opened once for this mail already", { before: [record({ tried: "2099-01-01T00:00:00.000Z", opened_at: "2099-01-01T00:00:00.000Z" })], steps: [...run(), ...run(), ...run(DRY)] }),
	reopen("newer mail than the opening", { before: [record({ tried: "2000-01-01T00:00:00.000Z" })] }),
	reopen("refused just now: a later hook's", { before: [record(() => ({ refused_at: at(100), refused: "x" }))], files: {}, config: cfg({ reopenTiming: { ...CFG.reopenTiming, retryMs: 60_000 } }), steps: [...run(), ...run([...ROOT, "--now"])] }),
	reopen("an inbox that cannot be read", { files: { ".comm/inbox/app": "a file", [`.comm/inbox/app/${NAME}.json`]: "" }, steps: [...run(), ...run()] }),
	reopen("a program this one does not open", { config: cfg({ program: { app: "codex" } }), steps: [...run(), ...run(DRY)] }),
	reopen("a program nobody can read", { config: cfg({ program: 5 }), steps: [...run(DRY), ...run()] }),
	reopen("a usage threshold and no reading", { config: cfg({ usage: { week: 50 } }), steps: [...run(DRY), ...run(), ...run()] }),
	reopen("the project's launch lock is held", { sessions: [{ in: "web", record: busy }], before: [{ do: (D, { pids, boot }) => put(D, ".comm/launch.lock", { pid: pids[0], start: Number(readFileSync(`/proc/${pids[0]}/stat`, "utf8").split(") ")[1].split(" ")[19]), boot, take: "abc" }) }] }),
	reopen("the project's launch lock cannot be taken", { files: { ".comm/launch.lock": { dir: true } }, steps: [...run(), ...run(DRY)] }),
	reopen("a tell lock that cannot be taken", { files: { ".comm/reopen/tell.lock": { dir: true }, ".kitty/launch.exit": "1\n" } }),
	// ── the arms of test/attack.mjs these carry (p8/arms/P4.tsv): each title says its property ──
	reopen("A206: a refusal is told once a series of mail, and a newer oldest mail is told again", { files: { ".kitty/launch.exit": "1\n" }, steps: [...run(), ...run([...ROOT, "--now"]), ...run(DRY),
		{ do: (D) => { spawnSync("/bin/rm", [join(D, `.comm/inbox/app/${NAME}.json`)]); put(D, `.comm/inbox/app/${NEWER}.json`, msg({ to: "app", id: NEWER })) } }, ...run([...ROOT, "--now"]), ...run(DRY)] }),
	// ── the gather ─────────────────────────────────────────────────────────────────────────────────────────────────
	reopen("a young mail is gathered: a timer", { config: cfg({}, { gatherMs: 600_000 }), before: [young(5000)], steps: [...run(DRY), ...run(), ...run()] }),
	reopen("a blocked mail opens at once", { config: cfg({}, { gatherMs: 600_000 }), before: [young(5000, { kind: "blocked" })] }),
	reopen("an old mail is past its gather", { config: cfg({}, { gatherMs: 600_000 }) }),
	reopen("no timer to be had: it opens now", { config: cfg({}, { gatherMs: 600_000 }), files: { ".kitty/systemd-run.exit": "1\n" }, before: [young(5000)] }),
	reopen("a timer of the name is there already", { config: cfg({}, { gatherMs: 600_000 }), before: [young(5000), { do: (D) => put(D, ".bin/systemd-run", "#!/bin/sh\nprintf '%s|' systemd-run \"$@\" >> \"$JUDGE_DIR/.kitty/calls\"; echo >> \"$JUDGE_DIR/.kitty/calls\"\necho 'Failed: Unit x.timer already loaded or has a fragment file.' >&2\nexit 1\n") }] }),
	reopen("a timer that ends later is stopped", { config: cfg({}, { gatherMs: 100_000 }), before: [young(5000), record(() => ({ gathering: { for: NAME, until: new Date(Date.now() + 900_000).toISOString(), unit: "comm-reopen-p-0000-app-zzzzzz" } })), { do: (D) => put(D, ".comm/reopen/app.json", { gathering: { for: NAME, until: new Date(Date.now() + 900_000).toISOString(), unit: UNITOF(D) } }) }] }),
	reopen("a timer's own run, gathering again", { config: cfg({}, { gatherMs: 600_000 }), before: [young(5000)], steps: [fired(), drained, reap] }),
	reopen("a gather with a usage threshold and no reading", { config: cfg({ usage: { week: 50 } }, { gatherMs: 600_000 }), before: [young(5000)], steps: run(DRY) }),
	// ── the chain of retries ───────────────────────────────────────────────────────────────────────────────────────
	reopen("A205: tries are bounded to six: a timer's run refused tries again", { config: cfg({ caps: { availableMb: 1e12 } }), steps: [fired(), drained, fired("", `${H}:0`), drained, fired("-abcde", `${H}:4`), drained, fired("-abcde", `${H}:5`), drained, reap] }),
	reopen("a timer's run, its project gone", { steps: [fired("", undefined, ["app", "--root", "$D/gone"]), reap] }),
	reopen("a lock it cannot take: a hook arms the chain", { files: LOCKED, steps: [...run(), ...run(DRY)] }),
	reopen("a lock it cannot take, the timer there already", { files: { ...LOCKED, ".kitty/systemd-run.exit": "1\n" }, steps: [...run(), ...run(DRY)] }),
	reopen("a lock it cannot take: the chain's first try", { files: LOCKED, steps: [fired(), drained, reap] }),
	reopen("A207: one chain a series: a lock it cannot take: a chain under way", { files: LOCKED, before: [units((u) => [timer(`${u}-abcde`), service(`${u}-abcde`, "inactive")])], steps: [...run(DRY), fired(), drained, reap] }),
	reopen("a lock it cannot take: a pending first try", { files: LOCKED, before: [units((u) => [timer(u), service(`${u}-zz`)])], steps: [...run(DRY)] }),
	reopen("a lock it cannot take: a running timer counts", { files: LOCKED, before: [units((u) => [timer(`${u}-abcde`, "running")])], steps: [fired(), drained, reap] }),
	reopen("a lock it cannot take: the listing fails", { files: { ...LOCKED, ".kitty/systemctl.exit": "1\n" }, steps: [fired(), drained, fired(), drained, ...run(DRY), reap] }),
	reopen("A205: a lock it cannot take: a retry of the chain, then the spent one", { files: LOCKED, steps: [fired("-abcde", `${H}:1`), drained, fired("-abcde", `${H}:5`), drained, reap] }),
	reopen("a lock it cannot take: a try of an earlier burst", { files: LOCKED, steps: [fired("-abcde", "0123456789ab:1"), drained, fired("-zzzzz"), drained, reap] }),
	reopen("a lock it cannot take: nothing would open", { files: { ...LOCKED, ".comm/inbox/app": { dir: true }, [`.comm/inbox/app/${NAME}.json`]: "" }, steps: [...run(), ...run(DRY)] }),
	reopen("the command line", { steps: [...run(["--help"]), ...run(["--nope", "app"]), ...run([]), ...run(["--now"]), ...run(["app", "web"]), ...run(["app", "--root"]), ...run(["app", "--root", "/proc"]), ...run(["app", "--root", "$D/app", "--dry-run"])] }),
]

// ── two at once: one window ──────────────────────────────────────────────────────────────────────────────────────────
/** Both languages at once, over and over: one launch, whoever wins. */
function twice(bin, k) {
	const D = k.D, faults = []
	const door = String(spawnSync(bin, ["--print"]).stdout).endsWith("+standin\n") ? bin : testBuild()
	for (let round = 0; round < 3; round++) {
		spawnSync("/bin/rm", ["-rf", D])
		for (const a of ["app", ".comm", ".kitty", ".bin", ".run"]) mkdirSync(join(D, a), { recursive: true })
		put(D, ".comm/config.json", cfg({ reopenTiming: { ...CFG.reopenTiming, startMs: 900 } }))
		spawnSync("/bin/ln", ["-s", join(PKG, "bin"), join(D, ".comm", "bin")])
		for (const [rel, v] of Object.entries({ ...STUBS })) { writeFileSync(join(D, rel), v.content, { mode: 0o755 }) }
		for (const [rel, v] of Object.entries({ ...letter(), ...launches(), ".kitty/ls-101.json": "[]" })) put(D, rel, v)
		NODE.do(D); SLEEPER.do(D)
		const env = { HOME: k.H, TZ: "UTC", CLAUDE_COMM_RUNTIME: join(D, ".run"), JUDGE_DIR: D, JUDGE_SOCKETS: "kitty-101", NODE_OPTIONS: ENV.NODE_OPTIONS, PATH: `${D}/.bin:/usr/bin:/bin`, TOOLBOX_BIN: join(PKG, "bin") }
		const done = join(D, ".kitty", "done")
		const line = `"$@" >/dev/null 2>&1; echo >> ${done}`
		const start = (words) => spawn("/bin/sh", ["-c", line, "sh", ...words], { cwd: D, env, stdio: "ignore", detached: true })
		start([process.execPath, join(PKG, "bin", "reopen.mjs"), "app", "--root", D])
		start([door, "reopen", "app", "--root", D])
		for (let i = 0; i < 1500; i++) { try { if (readFileSync(done, "utf8").length >= 2) break } catch {} spawnSync("/bin/sleep", ["0.01"]) }
		const calls = readFileSync(join(D, ".kitty", "calls"), "utf8").split("\n").filter((l) => /\|launch\|/.test(l))
		if (calls.length !== 1) faults.push(`round ${round + 1}: ${calls.length} launches`)
		reap.do(D)
	}
	return faults
}
const CONTROL = `[ "$1" = --print ] && { echo control+standin; exit 0; }\nprintf 'kitten|@|launch|\\n' >> "$JUDGE_DIR/.kitty/calls"`

const CONTROLS = [
	{ name: "says one line more", scenario: "nothing waiting", red: /stdout/, body: `[ "$1" = --print ] && { echo control+standin; exit 0; }\n'${testBuild()}' "$@"; s=$?; echo more; exit $s` },
]

const doorOf = (bin) => String(spawnSync(bin, ["--print"]).stdout).endsWith("+standin\n") ? bin : testBuild()

export const tool = {
	word: "reopen", script: "reopen.mjs",
	portLine: (bin) => (args) => [doorOf(bin), "reopen", ...args],
	smooth: (t) => t
		// the words a timer runs: Node's script there, the program's tool here
		.replace(/[^|\n]*\|[^|\n]*\/bin\/reopen\.mjs\|/g, "<reopen>|").replace(/[^|\n]*\/toolbox\|reopen\|/g, "<reopen>|")
		// a second arm of a name ends by the clock; what is left of a gather is counted from it
		.replace(/(comm-reopen-p-[0-9a-f]{4}-app-[A-Za-z0-9]{6})-[0-9a-z]{5}\b/g, "$1-XXXXX")
		.replace(/--on-active=(\d+)ms/g, (all, n) => `--on-active=${Math.round(Number(n) / 10_000) * 10_000}ms`)
		.replace(/(?<![\dT:-])\d\d:\d\d(?![\d:])/g, "HH:MM")
		.replace(/[Pp]id \d+/g, "pid N").replace(/"(pid|start)":\d+/g, '"$1":N').replace(/"take":"[0-9a-z]{2,}"/g, '"take":"T"')
		.replace(/"started_after_ms": \d+/g, '"started_after_ms": N').replace(/"caller":"[^"]*"/g, '"caller":"<c>"')
		.replace(/(?<=\/\.bin\/claude\|5\n)\d+/g, "N")
		// what the machine and the clock say, each side its own: the stand-in's pid, the memory free, an age of seconds, the end of a gather
		.replace(/^(\d{3}\n)\d{3,}\n$/, "$1<pid>\n").replace(/\d+ MB are available/g, "N MB are available")
		.replace(/\b(is|refused) \d s (old|ago)/g, "$1 N s $2").replace(/("(?:until|at)": )"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"/g, '$1"<T>"'),
	scenarios: SCENARIOS,
	checks: [{ name: "two at once, Node and the program: one window", play: twice, control: CONTROL }],
	controls: CONTROLS,
	coverControl: "a lock it cannot take: the listing fails",
}
