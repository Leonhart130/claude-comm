/**
 * Claude Toolbox PORT JUDGE, the scenarios of `toolbox relay` against bin/relay.mjs: what is typed, in what order and
 * only after which proof, every record and what each end says to whom. The session is a stand-in that arms, ends its
 * turn and stays; the stand-in `kitten` answers each key as a session would. Arms of test/attack.mjs:
 * exchange/rust/p8/arms/P5.tsv.
 */
import { join, dirname } from "node:path"
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs"
import { S } from "./core.mjs"
import { ENV, stubs, listing, kitty, portLine, inSession, orphan, reap, control, smooth, said, instant } from "./p5-world.mjs"

const AGENTS = { leader: ".", app: "app", web: "web" }
const SAY = "resume from STATUS.md"
const CFG = { leader: "leader", agents: AGENTS, relay: { app: { say: SAY, guard: "test -f handoff" } }, box: { retryMs: 50, maxMs: 300, notifyAfterMs: 100 } }
const cfg = (more = {}) => ({ ...CFG, ...more })

// the box as the agent program draws it: two rules, and between them its mark and what is typed
const RULE = "─".repeat(40)
const screen = (typed = "") => `some words above\r\n${RULE}\r\n❯ ${typed}\r\n${RULE}\r\n  status line\r\n`
const titled = (typed = "") => screen(typed).replace(RULE, `${"─".repeat(20)} a session's title ${"─".repeat(3)}`)
const relay = (name, sc) => S(name, { config: CFG, env: ENV, ...sc, files: { ...stubs(), "app/handoff": "written", "t0.jsonl": '{"type":"user","message":{"content":"work"}}\n', ...sc.files } })

/** What the stand-in terminal does at each key: the clear gives the session a new transcript, the prompt shows in the box,
 *  its Enter writes the user row. */
const SEND = `
case "$3" in
/clear) printf '%s' cleared > "$K/typed"; printf 'some words above\\r\\n${RULE}\\r\\n❯ /clear\\r\\n${RULE}\\r\\n  status line\\r\\n' > "$K/screen" ;;
"$(printf '\\r')") if [ "$(cat "$K/typed")" = cleared ]; then
		sed -i 's/t0\\.jsonl/t1.jsonl/' "$JUDGE_DIR"/.run/claude-comm/sessions/*.json
		: > "$JUDGE_DIR/t1.jsonl"
		cat "$K/empty" > "$K/screen"
	else
		printf '{"type":"user","message":{"content":"%s"}}\\n' "$(cat "$K/typed")" >> "$JUDGE_DIR/t1.jsonl"
		cat "$K/empty" > "$K/screen"
	fi ;;
*) printf '%s' "$3" > "$K/typed"; printf 'some words above\\r\\n${RULE}\\r\\n❯ %s\\r\\n${RULE}\\r\\n  status line\\r\\n' "$3" > "$K/screen" ;;
esac
`
/** SEND with one thing changed: never the same text by mistake. */
const sendBut = (a, b) => { if (!SEND.includes(a)) throw new Error(`SEND no longer holds ${a}`); return SEND.replace(a, () => b) }
const terminal = [listing([{ id: 5, shell: "__ME__" }]), kitty("empty", screen()), kitty("screen", screen()), kitty("send.sh", SEND)]

const session = (args, how = {}) => inSession(args, { record: ".comm/relay/app.json", done: '"relayed": \\(true\\|false\\)', ...how })
const armed = (name, args, how = {}, sc = {}) => relay(name, { ...sc, steps: [...(sc.before ?? terminal), session(args, how), said()] })
const write = (D, rel, v) => { const p = join(D, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, typeof v === "string" ? v : JSON.stringify(v)) }
const MAIL = { ".comm/inbox/app/2026-05-28T10-00-00-000Z-abc123.json": { id: "2026-05-28T10-00-00-000Z-abc123", from: "leader", to: "app", kind: "nudge", ref: "R.md", refPath: "R.md", note: "read it", ts: "2026-05-28T10:00:00.000Z", to_state: "idle" } }

/** In a session's `between`: wait for the watcher to have said its pid, into `pid`. */
const STARTED = `i=0; pid=
while [ -z "$pid" ] && [ $i -lt 100 ]; do
	sleep 0.05; i=$((i+1))
	p=$(sed -n 's/^relay watcher \\([0-9]*\\) for .app., armed .*/\\1/p' "$JUDGE_DIR/.comm/relay/app.err")
	if [ "$p" -gt 1 ] 2>/dev/null && grep -q "\\"relay_pid\\": *$p," "$JUDGE_DIR/.comm/relay/app.json" &&
		tr '\\000' '\\n' < "/proc/$p/cmdline" | grep -Fxq -- "$JUDGE_DIR/.comm/relay/app.json"; then pid=$p; fi
done
if [ -z "$pid" ]; then echo "watcher not identified" >> "$JUDGE_DIR/armed.txt"; exit 1; fi`
const ARMED_AT = "2026-05-28T10:00:00.000Z"
const record = (more) => ({ agent: "app", window: 5, sock: "/tmp/kitty-101", armed_at: ARMED_AT, say: SAY, guards: ["true"], relayed: null, relay_pid: 999999999, phase: "waiting for its box", ...more })
/** A record whose watcher is gone, of the session just started. */
const dead = { do: (D, { pids }) => write(D, ".comm/relay/app.json", record({ session: pids[0] })) }
const gone = { do: (D) => write(D, ".comm/relay/app.json", record({ session: 999999999 })) }
const ringTime = instant()
const thrice = { do: (D) => write(D, ".comm/relay/app.json", { agent: "app", relayed: false, ended_at: ARMED_AT, woken: [1, 2, 3].map((i) => new Date(ringTime(D) - i * 60_000).toISOString()) }) }
// The output of the arming cannot say whether the watcher succeeded. Read
// its final record AND what the terminal saw, independently of keys_sent.
const keys = ["/clear", "\r", SAY]
const hidden = screen("resume\r\n  from\r\n  STATUS.md")
const exact = (s) => new RegExp("^" + s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "m")
const outcome = { do: (D) => {
	const read = p => existsSync(join(D, p)) ? readFileSync(join(D, p), "utf8") : ""
	const r = JSON.parse(read(".comm/relay/app.json") || "{}")
	const transcript = join(D, "t1.jsonl")
	const rows = read("t1.jsonl").split("\n").filter(Boolean).flatMap(line => {
		try { return [JSON.parse(line)] } catch { return [] }
	})
	const proof = rows.some(x => x.type === "user" && !x.isMeta && !x.isSidechain &&
		(x.message?.content === SAY || (Array.isArray(x.message?.content) &&
		x.message.content.filter(b => b?.type === "text").map(b => b.text).join("") === SAY)))
	const traces = read(".kitty/sent").split("\n")
	if (traces.at(-1) === "") traces.pop()
	const complete = r.clear?.typed === true && r.clear?.cleared === true &&
		r.new_transcript === transcript && r.relay_pid === null && r.keys_sent?.enter_after_prompt === (r.relayed === true)
	const done = r.relayed === true && r.phase === "relayed - its prompt taken by the fresh session" &&
		r.transcript_now === transcript && proof && !("fresh_note" in r) && !r.refused
	const refused = r.relayed === false && !proof && r.fresh_note?.includes("CLEARED THIS SESSION") &&
		r.fresh_note.includes(SAY) && !!r.refused
	write(D, "after.txt", [
		"keys " + JSON.stringify(traces), "result " + (!complete ? "incomplete" : done ? "proved" : refused ? "refused with fresh note" : "wrong end"),
		"again " + !!r.enter_again_at, "start " + !!r.prompt_start?.seen, "reason " + (r.refused ?? "-"),
	].join("\n") + "\n")
} }
const after = (name, { send = SEND, extra = [], presses = ["\r"], reason, again = false, start = false, how = {} } = {}) =>
	relay(name, { steps: [...terminal, ...(reason ? [thrice] : []), kitty("send.sh", send), ...extra, session([], how), said(), outcome, said("after.txt")],
		shows: [/relay: armed/, exact("keys " + JSON.stringify([...keys, ...presses])),
			exact("again " + again), exact("start " + start), ...(reason ? [/^result refused with fresh note$/m, reason] : [/^result proved$/m])] })

// Only the action on a first prompt changes. Control keys never overwrite the text the user submits.
const onPrompt = (body, controls = "") => sendBut('*) printf \'%s\' "$3" > "$K/typed";', controls + '\n*) printf \'%s\' "$3" > "$K/typed"; ' + body + '; exit 0;')
const ctrlA = '"$(printf \'\\001\')") ', ctrlE = '"$(printf \'\\005\')") exit 0 ;;'
const capped = (onA) => onPrompt('cp "$K/hidden" "$K/screen"', ctrlA + onA + ' ;;\n' + ctrlE)
const hiddenBox = [kitty("hidden", hidden)]
const late = sendBut('> "$K/screen" ;;\nesac', '> "$K/screen.late" ;;\nesac')
const draw = `if [ -f "$K/screen.late" ]; then
	if [ -f "$K/seen" ]; then mv "$K/screen.late" "$K/screen"; else : > "$K/seen"; fi
fi`
const retry = sendBut('\telse\n\t\tprintf', `	elif [ ! -f "$K/lost" ]; then
		: > "$K/lost"
		# Neither a malformed row, a different prompt, a meta row nor a side chain proves this Enter.
		cat "$K/decoys" >> "$JUDGE_DIR/t1.jsonl"
	else
		printf`)
const decoys = ['{"type":"user",', ...[{ isMeta: true }, { isSidechain: true }, { message: { content: SAY + " later" } }]
	.map(extra => JSON.stringify({ type: "user", message: { content: SAY }, ...extra }))].join("\n") + "\n"
const blocks = sendBut('printf \'{"type":"user","message":{"content":"%s"}}\\n\' "$(cat "$K/typed")"', 'cat "$K/blocks"')
const blockRow = JSON.stringify({ type: "user", message: { content: [{ type: "text", text: "resume " }, { type: "image" }, { type: "text", text: "from STATUS.md" }] } }) + "\n"

// Even a zero exit without a final record leaves work to report. Check both
// letters at the exit/signal boundaries, with the ids the two senders made.
const kept = (rc, how) => relay(`kept: status ${rc} means ${how}`, {
	steps: [...terminal, orphan("app"), dead, { args: ["--kept", "$D/.comm/relay/app.json", String(rc), ARMED_AT] }, reap(),
		{ do: D => {
			const read = name => JSON.parse(readFileSync(join(D, ".comm", name), "utf8"))
			const letter = (to, from, kind, ref) => {
				const dir = "inbox/" + to
				const files = existsSync(join(D, ".comm", dir)) ? readdirSync(join(D, ".comm", dir)) : []
				if (files.length !== 1) return
				const msg = read(dir + "/" + files[0])
				if (files[0] === msg.id + ".json" && /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[a-f0-9]{6}$/.test(msg.id) &&
					msg.from === from && msg.to === to && msg.kind === kind && msg.refPath === ".comm/relay/app." + ref + ".md") return msg.id
			}
			const r = read("relay/app.json")
			const leader = letter("leader", "app", "blocked", "died"), app = letter("app", "relay.mjs", "fyi", "refused")
			const sent = leader && app && leader !== app && r.died?.told?.leader === "sent" && r.died?.told?.agent === "sent"
			write(D, "after.txt", "keeper " + r.died?.how + "\nletters " + (sent ? "both" : "wrong") + "\n")
		} }, said("after.txt")],
	shows: [exact("keeper " + how), /^letters both$/m],
})

const SCENARIOS = [
	relay("help", { steps: [["--help"]] }),
	relay("an unknown flag does nothing", { steps: [["--status", "--agent", "x"]], shows: [/unknown flag --status/] }),
	relay("a flag of another mode", { steps: [["--reap", "x", "--guard", "y"]], shows: [/belongs to another mode/] }),
	relay("a valued flag with none", { steps: [["--guard"]], shows: [/needs a value/] }),
	relay("no session here", { steps: [{ args: [], person: true }], shows: [/not running inside a claude session/] }),
	armed("a session another started relays nobody", ["--dry-run"], { deeper: true }, { shows: [/runs inside another claude session/] }),
	armed("a print run has no prompt to type into", ["--dry-run"], { words: ["-p"] }, { shows: [/-p' run/] }),
	armed("a session the registry does not know", ["--dry-run"], { env: { UNREGISTERED: "1" } }, { shows: [/cannot name this session's transcript/] }),
	armed("no first prompt", ["--guard", "true"], {}, { config: cfg({ relay: {} }), shows: [/no first prompt for 'app'/] }),
	armed("no guard, no relay", ["--say", SAY], {}, { config: cfg({ relay: {} }), shows: [/no guard: pass --guard/] }),
	armed("a red guard arms nothing", ["--guard", "echo not yet >&2; exit 7"], {}, { shows: [/a guard failed, so the handoff is not proved/, /exit 7: not yet/] }),
	armed("mail waiting arms nothing", [], {}, { files: MAIL, shows: [/1 message\(s\) wait for 'app'/] }),
	armed("an agent of another program is not typed into", [], {}, { config: cfg({ program: { app: "codex" } }), shows: [/it runs on codex/] }),
	armed("a dry run reads the screen and arms nothing", ["--dry-run"], {}, { shows: [/"screen_now": "at rest, empty"/] }),
	armed("a dry run says what is in the way", ["--dry-run"], {}, { before: [...terminal, kitty("screen", screen("half a line"))], shows: [/would_arm/] }),
	armed("the handoff declared is checked by the bus itself", ["--dry-run"], {}, { config: cfg({ relay: { app: { say: SAY, handoff: { file: "handoff", has: "nothing-such" } } } }), shows: [/relay-guard\.mjs' --agent/] }),
	armed("cancel with nothing armed", ["--cancel"], {}, { shows: [/nothing is armed for 'app'/] }),

	after("the clear, then the first prompt, each proved"),
	after("Enter waits for the prompt to show in the box", {
		send: late.replace("if [", 'if [ -f "$K/screen.late" ]; then : > "$K/too-early"; exit 1; fi; if ['), extra: [kitty("screen.sh", draw)],
	}),
	after("an Enter that is lost is pressed once more, on the prompt left whole", {
		send: retry, extra: [kitty("decoys", decoys)], presses: ["\r", "\r"], again: true, how: { env: { WAIT_TICKS: "400" } },
	}),
	after("a user row of text blocks in the new transcript proves the first prompt", { send: blocks, extra: [kitty("blocks", blockRow)] }),
	after("after the clear a failed send leaves a fresh note and presses no Enter", {
		send: onPrompt("exit 7"), presses: [], reason: /first prompt could not be typed \(send-text exit 7\)/,
	}),
	after("somebody adds words to the first prompt before Enter", {
		send: onPrompt('cp "$K/other" "$K/screen"'), extra: [kitty("other", screen(SAY + " later"))],
		presses: [], reason: /somebody's words are in the box with it - no Enter pressed/,
	}),
	after("the first prompt is only partly drawn and stays in the box", {
		send: onPrompt('cp "$K/partial" "$K/screen"'), extra: [kitty("partial", screen("resume from"))],
		presses: [], reason: /box never showed it whole within 5 s - no Enter pressed/,
	}),
	after("a tall prompt needs its start checked even when every word is visible", {
		send: capped(":"), extra: hiddenBox, presses: ["\x01", "\r"], start: true,
	}),
	after("words hidden above the prompt bring the cursor back without Enter", {
		send: capped('cp "$K/other" "$K/screen"'), extra: [...hiddenBox, kitty("other", screen("mine " + SAY))],
		presses: ["\x01", "\x05"], reason: /somebody's words are in front of it - no Enter pressed/,
	}),
	after("a box emptied under Ctrl+A gets neither Enter nor Ctrl+E", {
		send: capped('cp "$K/empty" "$K/screen"'), extra: hiddenBox, presses: ["\x01"], reason: /it left the box when its start was asked for/,
	}),
	after("a dialog takes Ctrl+A then the returned prompt proves its start", {
		send: capped('if [ ! -f "$K/once" ]; then : > "$K/once"; : > "$K/dialog"; fi'),
		extra: [...hiddenBox, kitty("screen.sh", 'if [ -f "$K/dialog" ]; then rm "$K/dialog"; echo dialog; exit 0; fi')],
		presses: ["\x01", "\x01", "\r"], start: true,
	}),
	armed("a guard red at the moment of the relay types nothing", [], { between: 'rm "$JUDGE_DIR/app/handoff"', env: { WAIT_TICKS: "400" } }),
	armed("somebody's words in the box type nothing, and the owner is told", [], { between: `cp "$JUDGE_DIR/.kitty/words" "$JUDGE_DIR/.kitty/screen"` }, { before: [...terminal, kitty("words", screen("half a line"))] }),
	armed("a clear that is not proved types no prompt", [], { env: { WAIT_TICKS: "300" } }, { before: [...terminal, kitty("send.sh", "exit 0\n")] }),
	// ── what was armed, ended from outside ──────────────────────────────────────────────────────────────────────────
	armed("armed then cancelled: nothing is typed", [], { between: `${STARTED}; "$SIDE0" "$SIDE1" --cancel >> "$JUDGE_DIR/armed.txt" 2>&1` }),
	armed("a relay of this side's is cancelled by Node's", [], { between: `${STARTED}; "$NODE0" "$NODE1" --cancel >> "$JUDGE_DIR/armed.txt" 2>&1` }),
	armed("a relay of Node's is cancelled by this side's", [], { byNode: true, between: `${STARTED}; "$SIDE0" "$SIDE1" --cancel >> "$JUDGE_DIR/armed.txt" 2>&1` }),
	armed("a relay of Node's reads as armed to this side's", [], { byNode: true, between: `${STARTED}; "$SIDE0" "$SIDE1" >> "$JUDGE_DIR/armed.txt" 2>&1` }),
	armed("a relay of this side's reads as armed to Node's", [], { between: `${STARTED}; "$NODE0" "$NODE1" >> "$JUDGE_DIR/armed.txt" 2>&1` }),
	armed("a cancel while somebody else is ending it says so", [], { between: `${STARTED}; printf 1 > "$JUDGE_DIR/.comm/relay/app.json.reap"; "$SIDE0" "$SIDE1" --cancel >> "$JUDGE_DIR/armed.txt" 2>&1; rm "$JUDGE_DIR/.comm/relay/app.json.reap"` }),
	armed("a watcher ended by TERM: its keeper writes it down and the leader is told", [], { between: `${STARTED}; kill -TERM "$pid"; sleep 1.5` }),
	armed("a watcher ended by KILL: its keeper writes it down", [], { between: `${STARTED}; kill -KILL "$pid"; sleep 1.5` }),
	armed("a record that is another arming's now is left alone", [], { between: `${STARTED}; sed -i 's/"armed_at": "[^"]*"/"armed_at": "2000-01-01T00:00:00.000Z"/' "$JUDGE_DIR/.comm/relay/app.json"`, env: { WAIT_TICKS: "80" } }),
	armed("a fault inside the watcher: it writes its end itself", [], { between: `${STARTED}; printf '{"type":"user","message":{"content":[null]}}\\n' >> "$JUDGE_DIR/t0.jsonl"; sleep 1` }),
	armed("after three rings in an hour it is not rung again", [], { between: 'rm "$JUDGE_DIR/app/handoff"', env: { WAIT_TICKS: "400" } }, { before: [...terminal, thrice] }),
	armed("its log is cut on a line when it grows past its size", [], { between: 'rm "$JUDGE_DIR/app/handoff"', env: { WAIT_TICKS: "400" } }, { files: { ".comm/relay/app.log.jsonl": `${'{"n":"' + "x".repeat(990) + '"}'}\n`.repeat(540) } }),

	// ── the keeper's word on a watcher that ended with none ──────────────────────────────────────────────────────────
	kept(0, "exited 0 without writing its end"),
	kept(128, "exited 128 without writing its end"),
	kept(159, "was killed by signal 31 (SIGSYS)"),
	kept(160, "was killed by signal 32"),
	...[["1", "exit 1"], ["137", "KILL"], ["143", "TERM"], ["134", "a fault it could not catch"], ["129", "HUP"], ["130", "INT"], ["70", "exit 70"]].map(([rc, what]) =>
		relay(`kept: a watcher ended by ${what}`, { steps: [...terminal, orphan("app"), dead, { args: ["--kept", "$D/.comm/relay/app.json", rc, ARMED_AT] }, reap()] })),
	relay("kept: a record of another arming is not touched", { steps: [...terminal, orphan("app"), dead, { args: ["--kept", "$D/.comm/relay/app.json", "1", "2000-01-01T00:00:00.000Z"] }, reap()] }),
	relay("reap: a relay whose watcher is gone is written down", { steps: [...terminal, orphan("app"), dead, { args: ["--reap", "$D"] }, reap()] }),
	relay("reap: a session that is gone too is told to nobody", { steps: [gone, { args: ["--reap", "$D"] }] }),

	armed("a second arming in one turn is already armed", [], { between: '"$@" >> "$JUDGE_DIR/armed.txt" 2>&1' }),
	after("a title on the top rule: an empty box is still typed into", { extra: [kitty("empty", titled()), kitty("screen", titled())] }),
	armed("a title on the top rule hides no words in the box", [], { between: `cp "$JUDGE_DIR/.kitty/words" "$JUDGE_DIR/.kitty/screen"` }, { before: [...terminal, kitty("words", titled("half a line"))] }),
]

const CONTROLS = [
	{ name: "a program that types before the proof", scenario: "somebody's words in the box type nothing, and the owner is told",
		body: control(`"$kit" @ send-text --match id:5 /clear >/dev/null 2>&1; exec "$REAL" "$@"`), red: /calls|sent/ },
	{ name: "a program that arms over a red guard", scenario: "a red guard arms nothing", body: control(`"$REAL" "$@"; exit 0`), red: /armed\.txt/ },
]

export const tool = {
	word: "relay", script: "relay.mjs", reads: () => false, portLine: portLine("relay"),
	coverControl: "no guard, no relay", scenarios: SCENARIOS, controls: CONTROLS,
	smooth: (t, run, name) => {
		// Only the watcher's crash can lose its JS frames. A field in a record
		// must quote the very stack seen in app.err, up to Node's 2000-unit cut.
		const report = ".comm/relay/app.err"
		const diagnostic = run?.files?.find(f => f.name === report)?.body ?? ""
		const match = /CRASHED at [^\n]+:\n((?:Type)?Error: [^\n]+)((?:\n    at [^\n]+)+)\n$/.exec(diagnostic)
		if (match) {
			const [, first, frames] = match
			if (name === report) t = t.slice(0, -frames.length - 1) + "\n"
			if (name === ".comm/relay/app.json" || name === ".comm/relay/app.log.jsonl") {
				const quote = v => Buffer.from(JSON.stringify(Buffer.from(v, "latin1").toString().slice(0, 2000))).toString("latin1")
				const full = quote(first + frames)
				t = t.replace(/("crashed":\s*\{\s*"at":\s*"[^"]+",\s*"error":\s*)("(?:\\.|[^"\\])*")/g,
					(all, key, value) => value === full ? key + quote(first) : all)
			}
		}
		return smooth(t.replace(/'[^'\n]*\/node' '[^'\n]*\/relay-guard\.mjs'|'[^'\n]*' relay-guard(?= --agent)/g, "<relay-guard>"), run, name)
	},
}
