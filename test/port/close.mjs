/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox close` against bin/close.mjs: which window is closed and whose,
 * every refusal, the probe that outlives the window (`--verify`, its three states), `--cancel`, `--agent`. The stand-in
 * `kitten` keeps every call in .kitty/calls. Arms of test/attack.mjs: exchange/rust/p8/arms/P5.tsv.
 */
import { join, dirname } from "node:path"
import { mkdirSync, writeFileSync } from "node:fs"
import { spawn } from "node:child_process"
import { S } from "./core.mjs"
import { ENV, stubs, listing, kitty, portLine, inSession, until, byAlone, orphan, reap, control, smooth, said } from "./p5-world.mjs"

const AGENTS = { leader: ".", app: "app", web: "web" }
const CFG = { leader: "leader", agents: AGENTS }
const cfg = (more = {}) => ({ ...CFG, ...more })
const close = (name, sc) => S(name, { config: CFG, env: ENV, ...sc, files: { ...stubs(), ...sc.files } })

const ME = { id: 5, shell: "__ME__", vars: { CLAUDE_COMM_LAUNCHED: "app" } }
const mine = (more = {}) => listing([{ ...ME, ...more }])
/** `close ...` asked by a session in app's folder, which its window holds. */
const asks = (name, args, sc = {}) => close(name, { ...sc, steps: [...(sc.before ?? [mine()]), { args, in: "app", under: 1, ...sc.step }] })

const write = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)) }
const MAIL = { ".comm/inbox/app/2026-05-28T10-00-00-000Z-abc123.json": { id: "2026-05-28T10-00-00-000Z-abc123", from: "leader", to: "app", kind: "nudge", ref: "R.md", refPath: "R.md", note: "read it", ts: "2026-05-28T10:00:00.000Z", to_state: "idle" } }
// the box as the agent program draws it
const RULE = "─".repeat(40)
const screen = (typed = "") => `some words above\r\n${RULE}\r\n❯ ${typed}\r\n${RULE}\r\n  status line\r\n`
const CLAIM = { ".comm/claims/port:3000.json": { v: 1, resource: "port:3000", by: "app", purpose: "dev server" } }
const record = (more = {}) => ({ agent: "app", window: 5, sock: "/tmp/kitty-101", session: 1, at: "2026-05-28T10:00:00.000Z", blocks: [], forced: false, verified_at: null, gone: null, ...more })
const verify = (name, sc, shows) => close(name, { ...sc, shows, steps: [...sc.before, { args: ["--verify", "$D/.kitty/sock", "5", "$D/.comm/close/app.json"] }] })
const sock = kitty("sock", "")

const REST = '{"type":"user","message":{"content":"work"}}\n{"type":"system","subtype":"turn_duration"}\n'
/** `close --agent ...` asked by the leader; app's session, at rest unless said, holds the marked window. */
const theirs = (name, args, { files = {}, before = [], after = [], vars = ME.vars, runtime = null, config = CFG, shows } = {}) => close(name, { config, ...(shows ? { shows } : {}), files: { "t1.jsonl": REST, ...files }, steps: [
	orphan("app", "$D/t1.jsonl", runtime), listing([{ id: 5, shell: "P0", vars }]), kitty("screen", screen()), kitty("close.sh", `echo '[]' > "$K/ls.json"\n`), ...before,
	byAlone(args), said("ran.txt"), reap(), ...after,
] })

const SCENARIOS = [
	close("help", { steps: [["--help"]] }),
	close("an unknown flag", { steps: [["--now", "--nope"]], shows: [/unknown flag --nope/] }),
	close("a bare word", { steps: [["app"]], shows: [/unexpected argument app/] }),
	close("no session here, nothing to close", { steps: [{ args: [], person: true }], shows: [/not running inside a claude session/] }),

	// ── which window is mine: the guards no flag passes ──────────────────────────────────────────────────────────────
	asks("no window holds this session", ["--force"], { before: [listing([{ id: 5, shell: 4, fg: [4] }])], shows: [/is in no kitty window this user can see \(1 checked\)/] }),
	asks("a session another started is refused, even forced", ["--force", "--now"], { step: { under: 2 }, before: [listing([{ id: 5, shell: "__ABOVE__", fg: ["__ABOVE__"], vars: ME.vars }])], shows: [/behind another claude session/, /never the session that started it/] }),
	asks("a session under the window's shell, not in its foreground, is refused", ["--force", "--now"], { before: [listing([{ id: 5, shell: "__ME__", fg: [4], vars: ME.vars }])], shows: [/only as "ancestor of the window's shell"/] }),
	asks("a session that is not the window's own process is refused", ["--force", "--now"], { before: [listing([{ id: 5, shell: 4, fg: ["__ME__"], vars: ME.vars }])], shows: [/running INSIDE window 5 but is not the window's own/] }),
	asks("a window nobody marked is a person's", ["--force", "--now"], { before: [listing([{ id: 5, shell: "__ME__" }])], shows: [/carries no CLAUDE_COMM_LAUNCHED mark/] }),
	asks("a mark for another than this session calls itself", ["--force", "--now"], { step: { env: { CLAUDE_COMM_AGENT: "web" } }, shows: [/Two answers about one identity/] }),

	// ── the housekeeping refusals ────────────────────────────────────────────────────────────────────────────────────
	asks("mail waiting keeps the window, and is named", ["--now"], { files: MAIL, shows: [/mail is waiting: inbox/, /--force closes anyway/] }),
	asks("a claim held keeps the window, and is named", ["--now"], { files: CLAIM, shows: [/still holding port:3000 \(dev server\)/] }),
	asks("another's claim does not keep the window", ["--dry-run"], { files: { ".comm/claims/gpu.json": { v: 1, resource: "gpu", by: "web", purpose: "a run", pid: 1 } }, shows: [/would_close/] }),
	asks("claims that cannot be listed are not none", ["--now"], { files: { ".comm/claims/gpu.json": '{"v":1,"resource":"gpu","by":{"toString":1}}' }, shows: [/could not read the claims/] }),
	asks("an inbox that cannot be read is not empty", ["--now"], { files: { ".comm/inbox/app": "a file" }, shows: [/could not read the inbox for 'app'/] }),

	// ── cancel ───────────────────────────────────────────────────────────────────────────────────────────────────────
	asks("cancel with nothing armed", ["--cancel"], { shows: [/nothing is armed for 'app'/] }),
	asks("a record whose closer is gone is not armed", ["--cancel"], { files: { ".comm/close/app.json": record({ closer_pid: 999999999 }) }, shows: [/nothing is armed/] }),
	asks("a recycled pid is not our closer", ["--cancel"], { before: [mine(), { do: (D, { pids }) => write(D, ".comm/close/app.json", record({ closer_pid: 1 })) }], shows: [/nothing is armed/] }),

	// ── the probe: gone, there, and could not look are three things ──────────────────────────────────────────────────
	verify("the probe sees the window go with its socket", { files: { ".comm/close/app.json": record() }, before: [] }),
	verify("the probe sees the window gone from the listing", { files: { ".comm/close/app.json": record() }, before: [sock, listing([{ id: 6, shell: 4 }])] }),
	verify("the probe sees the window still there", { files: { ".comm/close/app.json": record() }, before: [sock, listing([{ id: 5, shell: 4 }])] }),
	verify("a probe that cannot look says so, never gone", { files: { ".comm/close/app.json": record() }, before: [sock, kitty("ls.exit", "1")] }),
	verify("a listing that is no listing is not gone", { files: { ".comm/close/app.json": record() }, before: [sock, kitty("ls.json", "nope")] }),
	verify("an intent record that cannot be read is written over", { files: { ".comm/close/app.json": "{" }, before: [] }),

	// ── another's window: the leader or a chief, at rest only ────────────────────────────────────────────────────────
	close("the flag with no name", { steps: [["--agent"]], shows: [/--agent needs the agent's name/] }),
	close("another's close is never deferred", { steps: [["--agent", "app", "--now"]], shows: [/closes at once/] }),
	close("an agent not on the roster", { steps: [["--agent", "db"]], shows: [/unknown agent 'db'/] }),
	close("a person closes with their own keys", { steps: [{ args: ["--agent", "app"], person: true }], shows: [/A person closes a window with/] }),
	close("itself is closed with plain close", { steps: [byAlone(["--agent", "app"], { in: "app" }), said("ran.txt")] }),
	close("an expert may not close another", { config: cfg({ teams: { app: ["web"] } }), steps: [byAlone(["--agent", "app"], { in: "web" }), said("ran.txt")] }),
	close("an agent that is not running has no window", { steps: [byAlone(["--agent", "app"]), said("ran.txt")] }),
	theirs("the leader sees what closing an agent at rest would do", ["--agent", "app", "--dry-run"]),
	theirs("the leader closes an agent at rest, and the probe sees it go", ["--agent", "app"]),
	theirs("an agent with mail is not closed by another", ["--agent", "app"], { files: MAIL }),
	theirs("an agent in the middle of a turn is not closed by another", ["--agent", "app"], { files: { "t1.jsonl": '{"type":"user","message":{"content":"work"}}\n' } }),
	theirs("words in an agent's box keep its window, forced or not", ["--agent", "app", "--force"], { before: [kitty("screen", screen("half a line"))] }),
	theirs("a window nobody marked is not closed by another either", ["--agent", "app"], { vars: {} }),
	theirs("two sessions of one agent: neither window is closed", ["--agent", "app"], { before: [orphan("app", "$D/t1.jsonl")], after: [reap(1)] }),
	// ── at rest, by the three witnesses: what the bus itself left in the box holds nothing, anything else does ──────
	theirs("its relay's own sentence in the box does not keep an agent's window", ["--agent", "app"], { files: { ".comm/relay/app.json": { say: "hey app" } }, before: [kitty("screen", screen("hey app"))], shows: [/Verified gone/] }),
	theirs("the agent program's own clear in the box does not keep an agent's window", ["--agent", "app"], { before: [kitty("screen", screen("/clear"))], shows: [/Verified gone/] }),
	theirs("a box that may hide somebody's words keeps the window", ["--agent", "app"], { before: [kitty("screen", screen("hey app\r\n  two\r\n  three"))], shows: [/may hide somebody's words/] }),
	theirs("an agent whose runtime says busy is not closed by another", ["--agent", "app"], { runtime: { status: "busy" }, shows: [/its runtime says busy/] }),
	theirs("an agent on a dialog is not closed by another", ["--agent", "app"], { runtime: { status: "waiting", waitingFor: "a permission" }, shows: [/it is WAITING on a permission/] }),
	theirs("an agent another waits on is not closed by a third", ["--agent", "app"], { config: cfg({ teams: { web: ["app"] } }), files: { ".comm/asked/app/web": "2026-05-28T10:00:00.000Z\n" }, shows: [/'web' waits on its work since 2026-05-28/] }),
]

// ── its own window, closed: at once, or once the turn that asked has ended ───────────────────────────────────────────
const TURN = { "t0.jsonl": '{"type":"user","message":{"content":"work"}}\n' }
/** The close empties the listing, as a closed window leaves it. */
const goes = kitty("close.sh", `echo '[]' > "$K/ls.json"\n`)
const over = (args, how = {}) => inSession(args, { record: ".comm/close/app.json", done: '"verified_at": "\\|_at": ".*"cancel\\|"cancelled_at"\\|"abandoned_at"\\|"session_gone_at"', ...how })
const asked = (name, args, how = {}, sc = {}) => close(name, { ...sc, files: { ...TURN, ...sc.files }, steps: [...(sc.before ?? [mine(), goes]), over(args, how), until(".comm/close/app.json", /"verified_at": "|"cancelled_at"|"abandoned_at"|"session_gone_at"/), said()] })

SCENARIOS.push(
	asked("a dry run of its own close says what would happen, and closes nothing", ["--dry-run"]),
	asked("at once: the window closes and the probe sees it go", ["--now"]),
	asked("at once: a close the terminal refuses is said, and the window stays", ["--now"], {}, { before: [mine(), kitty("close.exit", "1"), kitty("close.err", "no such window\n")] }),
	asked("armed: the window closes only after the turn that asked has ended", [], { between: 'sleep 2.6; cp "$JUDGE_DIR/.kitty/calls" "$JUDGE_DIR/calls.in-the-turn"' }),
	asked("armed: a second asking in the same turn is already armed", [], { between: '"$@" >> "$JUDGE_DIR/armed.txt" 2>&1' }),
	asked("armed then cancelled: the window stays", [], { between: 'sleep 0.3; "$SIDE0" "$SIDE1" --cancel >> "$JUDGE_DIR/armed.txt" 2>&1' }),
	asked("armed, then a prompt typed: the window stays", [], { between: `printf '{"type":"user","message":{"content":"one more"}}\\n' >> "$JUDGE_DIR/t0.jsonl"; sleep 0.5` }),
	asked("armed, then mail: the window stays and the mail is read", [], { between: `mkdir -p "$JUDGE_DIR/.comm/inbox/app"; printf '{"id":"2026-05-28T10-00-00-000Z-abc123","from":"leader","to":"app","kind":"nudge","ref":"R.md","refPath":"R.md","note":"read it","ts":"2026-05-28T10:00:00.000Z","to_state":"busy"}' > "$JUDGE_DIR/.comm/inbox/app/2026-05-28T10-00-00-000Z-abc123.json"` }),
	asked("armed by a session the registry does not know: closed after the grace alone", [], { env: { UNREGISTERED: "1" } }),
	asked("armed: a close the terminal refuses is written in the record", [], {}, { before: [mine(), kitty("close.exit", "1"), kitty("close.err", "no such window\n")] }),
)

const CONTROLS = [
	{ name: "a program that closes what it should refuse", scenario: "a window nobody marked is a person's", body: control(`"$kit" @ close-window >/dev/null 2>&1; exec "$REAL" "$@"`), red: /calls/ },
	{ name: "a program that says a blind probe saw it go", scenario: "a probe that cannot look says so, never gone",
		body: control(`"$REAL" "$@"; r=$?; f="$JUDGE_DIR/.comm/close/app.json"; sed -i 's/"gone": null/"gone": true/' "$f"; exit $r`), red: /close\/app.json/ },
]

export const tool = {
	word: "close", script: "close.mjs", reads: () => false, portLine: portLine("close"),
	coverControl: "the probe sees the window still there", scenarios: SCENARIOS, controls: CONTROLS, smooth,
}
