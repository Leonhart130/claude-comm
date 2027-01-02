/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox reopen` against bin/reopen.mjs.
 *
 * NOTHING REAL IS REACHED: the stand-ins of test/port/wake.mjs (`kitten`, `kitty`, `notify-send`, `systemd-run`, `systemctl`, the
 * owner's `tell`) first on PATH, the terminal's sockets `JUDGE_SOCKETS`, and a `claude` that is `/bin/sh` on a `sleep`: what a stand-in
 * launch starts, with a working folder in the agent's, is a session to `who`, and is killed before the next side runs.
 */
import { writeFileSync, mkdirSync, readFileSync, readdirSync, readlinkSync, unlinkSync, utimesSync } from "node:fs"
import { join, dirname } from "node:path"
import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { S, msg, idle, busy, testBuild } from "./core.mjs"
import { held } from "./oracle.mjs"
import { STUBS, SILENT_SYSTEMCTL, ENV, closed, screens, listing, drained } from "./wake.mjs"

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
const BIN = { ".comm/bin": { link: held().bin } }
const BASE = { ...STUBS, ...BIN, "app/.k": "", "web/.k": "", ".kitty/calls": "", ".kitty/ls-101.json": "[]" }
const NODE = { do: (D) => spawnSync("/bin/ln", ["-sf", process.execPath, join(D, ".bin", "node")]) }
// a shell, never `sleep` under another name: a `sleep` of one binary for every tool refuses a name it does not know, and the
// stand-in session was dead at birth - every opening of the judge then played the dead session's path alone, on both sides
const SLEEPER = { do: (D) => spawnSync("/bin/ln", ["-sf", "/bin/sh", join(D, ".bin", "claude")]) }
/** Every stand-in session a launch of this project started, killed: the next side starts from nothing. */
const reap = { do: (D) => {
	for (const p of readdirSync("/proc")) {
		if (!/^\d+$/.test(p)) continue
		try {
			if (!readlinkSync(`/proc/${p}/cwd`).startsWith(`${D}/`) || !readFileSync(`/proc/${p}/cmdline`, "utf8").startsWith(`${D}/.bin/claude\0`)) continue
			const below = readFileSync(`/proc/${p}/task/${p}/children`, "utf8").split(" ").filter(Boolean)
			for (const q of [p, ...below]) process.kill(Number(q), "SIGKILL")
		} catch {}
	}
	// what the stand-in's own start wrote is named by its pid, each side its own: taken away once the run is over
	const dir = join(D, ".run/claude-comm/sessions")
	try { for (const f of readdirSync(dir)) if (readFileSync(join(dir, f), "utf8").includes("/opened.jsonl")) unlinkSync(join(dir, f)) } catch {}
} }
/** What a launch does: a window 77 with a session in app's folder; `takes`: it reads its mail; `marked`: it carries the mark. */
const launches = ({ session = true, takes = true, marked = true, registered = true } = {}) => ({ ".kitty/launch.sh": [
	`d=$JUDGE_DIR`,
	session ? `cd "$d/app" && { "$d/.bin/claude" -c 'sleep 20; :' </dev/null >/dev/null 2>&1 & echo $! > "$d/.kitty/started"; }` : `echo 999999999 > "$d/.kitty/started"`,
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
/** A lock that is a FOLDER reads as held while it is young, and as one that cannot be taken past that: the scenarios that
 *  lay one mean the second, so each is aged a minute. `young` keeps it as laid. */
const aged = (sc) => sc.young ? [] : Object.entries(sc.files ?? {}).filter(([k, v]) => k.endsWith(".lock") && v?.dir)
	.map(([k]) => ({ do: (D) => { const t = (Date.now() - 60_000) / 1000; utimesSync(join(D, k), t, t) } }))
export const reopen = (name, sc) => S(name, {
	config: CFG, ...sc,
	files: { ...BASE, ...(Object.hasOwn(sc.files ?? {}, ".comm/inbox/app") ? {} : letter()), ...launches(), ...sc.files },
	env: { ...REENV, ...sc.env },
	steps: [NODE, SLEEPER, ...aged(sc), ...(sc.before ?? []), ...(sc.steps ?? run()), reap],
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
	if (r.error) throw r.error
	writeFileSync(join(D, "fired.out"), `${r.status}\n${r.stdout}\n${r.stderr}\n`)
} })
const H = hash(NAME).slice(0, 12)
const left = (D, rel) => { try { return readFileSync(join(D, rel), "utf8") } catch { return "" } }
const noTry = (D) => left(D, ".kitty/calls").includes("systemd-run|") ? ["requires: Node started a try beside the chain"] : []
const armed = (D) => left(D, ".kitty/calls").includes("systemd-run|") ? [] : ["requires: Node armed no try"]
const firedSays = (D, re) => re.test(left(D, "fired.out")) ? [] : [`requires: the timer's run of Node does not say ${re}`]

const SCENARIOS = [
	// `shows`: each opening is said to reach its own end - a stand-in that dies at once would agree on another one
	reopen("a closed agent with mail is opened", { shows: [/opened in window 77/] }),
	reopen("opened, its session not in the registry and its mail still there", { shows: [/sa session n'a pas démarré/], files: launches({ takes: false, registered: false }), steps: run() }),
	reopen("opened, its session started and its mail still there", { shows: [/opened in window 77/], files: launches({ takes: false }), steps: run() }),
	reopen("opened, its session started, its window without the mark", { shows: [/opened in window 77/], files: launches({ takes: false, marked: false }), steps: run() }),
	reopen("opened, and its session dies at once", { files: launches({ session: false, takes: false }) }),
	reopen("opened, without its mark", { files: launches({ marked: false }) }),
	reopen("opened, no window found", { files: { ".kitty/launch.sh": "true\n" } }),
	reopen("the launch gives no id", { files: { ".kitty/launch.id": "nope\n" } }),
	reopen("the launch fails: refused, owner and leader told", { files: { ".kitty/launch.exit": "1\n" }, steps: [...run(), ...run(), ...run([...ROOT, "--now"])] }),
	reopen("a dry run says it would open it", { steps: run(DRY) }),
	reopen("A206: over the caps", { config: cfg({ caps: { availableMb: 1e12 } }), steps: [...run(), ...run(DRY)] }),
	reopen("nothing bounds it", { config: cfg({ caps: {} }) }),
	reopen("nothing waiting", { files: { ".comm/inbox/app": { dir: true } }, steps: [...run(), ...run(DRY)] }),
	reopen("an fyi opens nothing", { files: letter({ kind: "fyi" }) }),
	reopen("not declared", { steps: [...run(["web", "--root", "$D"]), ...run(["ghost", "--root", "$D"])] }),
	reopen("already running", { sessions: [{ in: "app", record: idle }], steps: [...run(), ...run(DRY)] }),
	reopen("a close forced over this mail", { files: { ".comm/close/app.json": { at: "2026-06-01T00:00:00.000Z", forced: true, by: "leader" } }, steps: [...run(), ...run(DRY)] }),
	reopen("opened once for this mail already", { before: [record({ tried: "2099-01-01T00:00:00.000Z", opened_at: "2099-01-01T00:00:00.000Z" })], steps: [...run(), ...run(), ...run(DRY)] }),
	reopen("the newer mail goes between the check and the lock", { files: { ...letter({ ts: "2026-05-29T10:00:00.000Z" }, "app", NEWER), ".kitty/on.ls": `rm -f "$JUDGE_DIR/.comm/inbox/app/${NEWER}.json"\n` }, before: [record({ tried: "2026-05-28T10:00:00.000Z" })], shows: [/its newer mail has gone meanwhile/], requires: (D) => left(D, ".kitty/calls").includes("|launch|") ? ["requires: Node launched"] : [] }),
	// a server of the environment that answers nothing: the launch AND the mark are given the one that does
	reopen("opened, its window without the mark, a stale server around", { env: { KITTY_LISTEN_ON: "unix:/tmp/kitty-999" }, files: { ...launches({ takes: false, marked: false }), ".kitty/ls-101.json": JSON.stringify([{ id: 1, tabs: [{ id: 2, windows: [{ id: 5, pid: 999999999, user_vars: {}, foreground_processes: [] }] }] }]) }, requires: (D) => {
		const got = left(D, ".kitty/calls").split("\n").filter((l) => l.startsWith("server|"))
		return got.length >= 2 && got.every((l) => l === "server|unix:/tmp/kitty-101|") ? [] : [`requires: Node's launch and mark were given ${JSON.stringify(got)}`]
	}, steps: run() }),
	reopen("newer mail than the opening", { before: [record({ tried: "2000-01-01T00:00:00.000Z" })] }),
	reopen("refused just now: a later hook's", { before: [record(() => ({ refused_at: at(100), refused: "x" }))], files: {}, config: cfg({ reopenTiming: { ...CFG.reopenTiming, retryMs: 60_000 } }), steps: [...run(), ...run([...ROOT, "--now"])] }),
	reopen("an inbox that cannot be read", { files: { ".comm/inbox/app": "a file" }, steps: [...run(), ...run()] }),
	reopen("a program this one does not open", { config: cfg({ program: { app: "codex" } }), steps: [...run(), ...run(DRY)] }),
	reopen("a program nobody can read", { config: cfg({ program: 5 }), steps: [...run(DRY), ...run()] }),
	reopen("a usage threshold and no reading", { config: cfg({ usage: { week: 50 } }), steps: [...run(DRY), ...run(), ...run()] }),
	reopen("the project's launch lock is held", { sessions: [{ in: "web", record: busy }], before: [{ do: (D, { pids, boot }) => put(D, ".comm/launch.lock", { pid: pids[0], start: Number(readFileSync(`/proc/${pids[0]}/stat`, "utf8").split(") ")[1].split(" ")[19]), boot, take: "abc" }) }] }),
	reopen("the project's launch lock cannot be taken", { files: { ".comm/launch.lock": { dir: true } }, steps: [...run(), ...run(DRY)] }),
	reopen("a tell lock that cannot be taken", { files: { ".comm/reopen/tell.lock": { dir: true }, ".kitty/launch.exit": "1\n" } }),
	// ── the arms of test/attack.mjs these carry (p8/arms/P4.tsv): each title says its property ──
	reopen("A206: a refusal is told once a series of mail, and a newer oldest mail is told again", { files: { ".kitty/launch.exit": "1\n" }, steps: [...run(), ...run([...ROOT, "--now"]), ...run(DRY),
		{ do: (D) => { spawnSync("/bin/rm", [join(D, `.comm/inbox/app/${NAME}.json`)]); put(D, `.comm/inbox/app/${NEWER}.json`, msg({ to: "app", id: NEWER })) } }, ...run([...ROOT, "--now"]), ...run(DRY)] }),
	// seven series in a row, each refused and told: the ids of their bells are also what the judge reads for randomness
	reopen("A206: each newer oldest mail is a new series, told once", { files: { ".kitty/launch.exit": "1\n" }, requires: (D) => { const n = left(D, ".kitty/calls").split("\n").filter((l) => l.startsWith("tell|")).length; return n >= 7 ? [] : [`requires: Node told the owner ${n} time(s), 7 wanted`] },
		steps: [...run([...ROOT, "--now"]), ...["30", "31", "32", "33", "34", "35"].flatMap((d, i) => {
			const name = `2026-06-0${i + 1}T10-00-00-000Z-abc${d}0`
			return [{ do: (D) => { for (const f of readdirSync(join(D, ".comm/inbox/app"))) unlinkSync(join(D, ".comm/inbox/app", f)); put(D, `.comm/inbox/app/${name}.json`, msg({ to: "app", id: name, ts: `2026-06-0${i + 1}T10:00:00.000Z` })) } }, ...run([...ROOT, "--now"])]
		})] }),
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
	// the first try's wait is a fixed one, said to the millisecond
	reopen("A205: tries are bounded to six: a timer's run refused tries again", { requires: (D) => left(D, ".kitty/calls").includes("--on-active=60000ms|") ? [] : ["requires: Node armed no try at 60000ms"], config: cfg({ caps: { availableMb: 1e12 } }), steps: [fired(), drained, fired("", `${H}:0`), drained, fired("-abcde", `${H}:4`), drained, fired("-abcde", `${H}:5`), drained, reap] }),
	reopen("a timer's run, its project gone", { steps: [fired("", undefined, ["app", "--root", "$D/gone"]), reap] }),
	reopen("a lock it cannot take: a hook arms the chain", { files: LOCKED, steps: [...run(), ...run(DRY)] }),
	reopen("a lock it cannot take, the timer there already", { files: { ...LOCKED, ".kitty/systemd-run.exit": "1\n" }, steps: [...run(), ...run(DRY)] }),
	reopen("a lock it cannot take: the chain's first try", { files: LOCKED, steps: [fired(), drained, reap] }),
	reopen("A207: one chain a series: a lock it cannot take: a chain under way", { files: LOCKED, shows: [/that chain tells/], requires: (D) => [...noTry(D), ...firedSays(D, /that chain tells/)], before: [units((u) => [timer(`${u}-abcde`), service(`${u}-abcde`, "inactive")])], steps: [...run(DRY), fired(), drained, reap] }),
	reopen("a lock it cannot take: a pending first try", { files: LOCKED, shows: [/a timer of this mail's is pending/], requires: (D) => noTry(D), before: [units((u) => [timer(u), service(`${u}-zz`)])], steps: [...run(DRY)] }),
	reopen("a lock it cannot take: a running timer counts", { files: LOCKED, requires: (D) => [...noTry(D), ...firedSays(D, /that chain tells/)], before: [units((u) => [timer(`${u}-abcde`, "running")])], steps: [fired(), drained, reap] }),
	reopen("a lock it cannot take: a try being started counts", { files: LOCKED, requires: (D) => [...noTry(D), ...firedSays(D, /that chain tells/)], before: [units((u) => [service(`${u}-abcde`, "activating")])], steps: [fired(), drained, reap] }),
	reopen("a lock it cannot take: its own unit is no chain", { files: LOCKED, requires: (D) => armed(D), before: [units((u) => [service(`${u}-abcde`)])], steps: [fired("-abcde"), drained, reap] }),
	reopen("a lock folder just made counts as held", { files: LOCKED, young: true, shows: [/another reopening of it is under way/], requires: (D) => noTry(D), steps: [...run(DRY), ...run()] }),
	reopen("a lock it cannot take: the listing fails", { files: { ...LOCKED, ".kitty/systemctl.exit": "1\n" }, steps: [fired(), drained, fired(), drained, ...run(DRY), reap] }),
	reopen("A205: a lock it cannot take: a retry of the chain, then the spent one", { files: LOCKED, steps: [fired("-abcde", `${H}:1`), drained, fired("-abcde", `${H}:5`), drained, reap] }),
	reopen("a lock it cannot take: a try of an earlier burst", { files: LOCKED, steps: [fired("-abcde", "0123456789ab:1"), drained, fired("-zzzzz"), drained, reap] }),
	reopen("a lock it cannot take: nothing would open", { files: { ...LOCKED, ".comm/inbox/app": { dir: true } }, steps: [...run(), ...run(DRY)] }),
	reopen("the command line", { steps: [...run(["--help"]), ...run(["--nope", "app"]), ...run([]), ...run(["--now"]), ...run(["app", "web"]), ...run(["app", "--root"]), ...run(["app", "--root", "/proc"]), ...run(["app", "--root", "$D/app", "--dry-run"])] }),
	reopen("removed cwd with an absolute project", { files: { ".comm/inbox/app": { dir: true } },
		steps: [{ args: DRY, person: true, gone: true }], exit0: true, shows: [/nothing waiting for it asks anything/] }),
	reopen("removed cwd with an implicit or relative project", { steps: [
		{ args: ["app", "--dry-run"], person: true, gone: true },
		{ args: ["app", "--root", "app", "--dry-run"], person: true, gone: true },
	], shows: [/ENOENT: process\.cwd failed .*uv_cwd/] }),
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
		spawnSync("/bin/ln", ["-s", held().bin, join(D, ".comm", "bin")])
		for (const [rel, v] of Object.entries({ ...STUBS })) { writeFileSync(join(D, rel), v.content, { mode: 0o755 }) }
		for (const [rel, v] of Object.entries({ ...letter(), ...launches(), ".kitty/ls-101.json": "[]" })) put(D, rel, v)
		NODE.do(D); SLEEPER.do(D)
		const env = { HOME: k.H, TZ: "UTC", CLAUDE_COMM_RUNTIME: join(D, ".run"), JUDGE_DIR: D, JUDGE_SOCKETS: "kitty-101", NODE_OPTIONS: ENV.NODE_OPTIONS, PATH: `${D}/.bin:/usr/bin:/bin`, TOOLBOX_BIN: held().bin }
		const done = join(D, ".kitty", "done")
		const line = `"$@" >/dev/null 2>&1; echo >> ${done}`
		const start = (words) => spawn("/bin/sh", ["-c", line, "sh", ...words], { cwd: D, env, stdio: "ignore", detached: true })
		start([process.execPath, join(held().bin, "reopen.mjs"), "app", "--root", D])
		start([door, "reopen", "app", "--root", D])
		for (let i = 0; i < 1500; i++) { try { if (readFileSync(done, "utf8").length >= 2) break } catch {} spawnSync("/bin/sleep", ["0.01"]) }
		const calls = readFileSync(join(D, ".kitty", "calls"), "utf8").split("\n").filter((l) => /\|launch\|/.test(l))
		if (calls.length !== 1) faults.push(`round ${round + 1}: ${calls.length} launches`)
		reap.do(D)
	}
	return faults
}
const CONTROL = `[ "$1" = --print ] && { echo control+standin; exit 0; }\nprintf 'kitten|@|launch|\\n' >> "$JUDGE_DIR/.kitty/calls"`

const SAME = `[ "$1" = --print ] && { echo control+standin; exit 0; }\nexec '${testBuild()}' "$@"`

const CONTROLS = [
	{ name: "says one line more", scenario: "nothing waiting", red: /stdout/, body: `[ "$1" = --print ] && { echo control+standin; exit 0; }\n'${testBuild()}' "$@"; s=$?; echo more; exit $s` },
	// the judge's own holes, each put back: the program is the true one, the stand-in is the one that lies
	{ name: "a systemctl that lists nothing", scenario: "A207: one chain a series: a lock it cannot take: a chain under way", files: { ".bin/systemctl": SILENT_SYSTEMCTL }, red: /requires: |does not show/, body: SAME },
	{ name: "a stand-in session dead at birth", scenario: "a closed agent with mail is opened", files: launches({ session: false }), red: /does not show/, body: SAME },
]

const doorOf = (bin) => String(spawnSync(bin, ["--print"]).stdout).endsWith("+standin\n") ? bin : testBuild()

/** The waits of a chain, said to the millisecond: kept whole, and what is near one of them too. */
const STEPS = [60_000, 120_000, 240_000, 480_000, 960_000, 1_920_000, 3_600_000]
/** The five letters a second arm of a name adds are the clock's, in base 36: those of THIS run, each by the order of its
 *  time, so that the unit started, the one recorded and the one used again are still told apart. */
const SUFFIX = /(comm-reopen-p-[0-9a-f]{4}-app-[A-Za-z0-9]{6})-([0-9a-z]{5})\b/g
const suffixes = new WeakMap()
function suffixesOf(run) {
	if (suffixes.has(run)) return suffixes.get(run)
	const M = 36 ** 5, since = (s) => (parseInt(s, 36) - (run.t0 - 5000) % M + M) % M
	const mine = new Set([...run.out, ...run.files].flatMap((p) => [...`${p.name}\n${p.body}`.matchAll(SUFFIX)].map((m) => m[2])).filter((s) => !["abcde", "zzzzz"].includes(s) && since(s) <= run.t1 - run.t0 + 10_000))
	const ranked = new Map([...mine].sort((a, b) => since(a) - since(b)).map((s, i) => [s, i + 1]))
	suffixes.set(run, ranked)
	return ranked
}

export const tool = {
	word: "reopen", script: "reopen.mjs", testOnly: true,
	portLine: (bin) => (args) => [doorOf(bin), "reopen", ...args],
	smooth: (t, run) => t
		// the words a timer runs: Node's script there, the program's tool here
		.replace(/[^|\n]*\|[^|\n]*\/bin\/reopen\.mjs\|/g, "<reopen>|").replace(/[^|\n]*\/toolbox\|reopen\|/g, "<reopen>|")
		// a second arm of a name ends by the clock; what is left of a gather is counted from it
		.replace(SUFFIX, (all, unit, s) => suffixesOf(run).has(s) ? `${unit}-<new${suffixesOf(run).get(s)}>` : all)
		// a gather's wait is counted from a mail's age: said to ten seconds. A chain's is exact
		.replace(/--on-active=(\d+)ms/g, (all, n) => STEPS.some((s) => Math.abs(Number(n) - s) < 5000) ? all : `--on-active=${Math.round(Number(n) / 10_000) * 10_000}ms`)
		// a time of day a wait ahead of the run, and a date of its record, are said as that; one anywhere else stays and shows
		.replace(/(?<![\dT:-])(\d\d):(\d\d)(?![\d:])/g, (all, h, m) => { const ahead = (Number(h) * 60 + Number(m) - Math.floor(run.t0 / 60_000) % 1440 + 2880) % 1440; return ahead <= 75 || ahead >= 1435 ? "HH:MM" : all })
		.replace(/("(?:until|at)": ?)"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)"/g, (all, key, v) => { const ahead = (Date.parse(v) - run.t0) / 60_000; return Math.abs(ahead) < 4320 ? `${key}"<${Math.round(ahead) || 0} min>"` : all })
		.replace(/[Pp]id \d+/g, "pid N").replace(/"(pid|start)":\d+/g, '"$1":N').replace(/"take":"[0-9a-z]{2,}"/g, '"take":"T"')
		.replace(/"started_after_ms": \d+/g, '"started_after_ms": N').replace(/"caller":"[^"]*"/g, '"caller":"<c>"')
		.replace(/(?<=\/\.bin\/claude\|5\n)\d+/g, "N")
		// what the machine and the clock say, each side its own: the stand-in's pid, the memory free, an age of seconds, the end of a gather
		.replace(/^(\d{3}\n)\d{3,}\n$/, "$1<pid>\n").replace(/\d+ MB are available/g, "N MB are available")
		.replace(/\b(is|refused) \d s (old|ago)/g, "$1 N s $2"),
	scenarios: SCENARIOS,
	checks: [{ name: "two at once, Node and the program: one window", play: twice, control: CONTROL }],
	controls: CONTROLS,
	coverControl: "a lock it cannot take: the listing fails",
}
