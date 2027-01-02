#!/usr/bin/env node
/**
 * Claude Toolbox HOOK AGREE - the tool-call hook's Node stub against comm-hook (hook/), state by state. One property:
 * WHENEVER THE NODE HOOK WOULD ACT, THE BINARY HANDS THE CALL OVER. "Act": a byte on stdout, a change under .comm/, a wake started.
 *
 *   node test/hook-agree.mjs                          the fixed table, with its two controls
 *   node test/hook-agree.mjs --many <n> --seed <s>    n states mixed from the table's variables
 *   ... --bin <path>                                  another binary: its print is then not compared
 *   node test/hook-agree.mjs --mutants <file.json>    builds each mutant of hook/ and says whether its case reddens (compiles)
 *
 * The Node side is the REAL stub, written by the real install.mjs (the tree's; once a Node file of the tree is a shim or calls
 * the program, that of the port judge's commit: test/port/oracle.mjs) into a throwaway project; its wake.mjs is a stand-in that
 * notes its call, so no bell leaves. The binary's side has a `node` first on PATH that notes its arguments and its stdin.
 * Both start from the same bytes at the same path (built, run, removed, built again), with an environment built, not inherited.
 * A201 (test/attack.mjs) plays the table. Exit 0: no fault. 1: faults. 2: nothing was compared.
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, cpSync, lstatSync, linkSync, copyFileSync, readlinkSync, symlinkSync, chmodSync, utimesSync, renameSync, realpathSync } from "node:fs"
import { join, dirname, basename, delimiter } from "node:path"
import { execFileSync, spawnSync, spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { HERE as HOOK, binaryIn, printOf, sourcesOf, build } from "../hook/build.mjs"
import { nodeRoot, Refused } from "./port/oracle.mjs"

const PKG = dirname(dirname(fileURLToPath(import.meta.url)))
const DONE = 97   // the one exit the hook's line reads as "nothing left to do" (hook/src/main.rs): wanted of every silence and every handover

// ── a state ───────────────────────────────────────────────────────────────────────────────────────────────────────
// The plain one: fed, under both thresholds, under its relay "at", the one message looked at. A case changes it.
const call = (tokens, more = {}) => JSON.stringify({ type: "assistant", isSidechain: false, message: { role: "assistant", usage: { input_tokens: tokens } }, ...more })
const user = JSON.stringify({ type: "user", message: { role: "user", content: "go" } })
const plain = (D, t0) => ({
	config: { leader: "leader", agents: { leader: ".", app: "app" }, usage: { statusLine: true, session: 85, week: 93 }, relay: { app: { at: 150000 } } },
	mail: { "leader/m0.json": 60_000 },          // name -> age in ms
	mark: undefined,                             // undefined: every name of `mail`; null: no mark
	reading: { v: 1, at: t0 - 1000, five_hour: { pct: 10, resets_at: 1800000000 }, seven_day: { pct: 20, resets_at: 1800500000 }, session: "s", project: D },
	settings: undefined, local: null,            // app/.claude/settings.json as install.mjs wrote it; settings.local.json
	payload: { session_id: "s", transcript_path: join(D, "t.jsonl"), cwd: join(D, "app"), hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "true" }, tool_response: { stdout: "" } },
	transcript: [user, call(1000)],
	env: { CLAUDE_COMM_RUNTIME: join(D, "run") },
	stub: join(D, "app", ".claude", "comm-hook.mjs"),
	more: [],
	swap: undefined,                             // { to: a file of the state, with: its new content, reading }: the reading is a FIFO with a writer
	node: undefined,                             // the binary's `node`: undefined a `#!/bin/sh` script; "bare" one without `#!`; "broken" one whose interpreter is missing
})
const text = (v) => typeof v === "string" || Buffer.isBuffer(v) ? v : JSON.stringify(v)
const put = (p, v) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, v) }
const week = (s, pct) => { s.reading.seven_day.pct = pct }
const unseen = (s) => { s.mark = Object.keys(s.mail); s.mail["leader/m1.json"] = 60_000 }
const told = (name) => (s, D) => s.more.push(() => put(join(D, ".comm", "usage", name), ""))
const declare = (s, name) => { s.env.CLAUDE_COMM_AGENT = name }
const raw = (s, ...pairs) => { let t = JSON.stringify(s); for (const [a, b] of pairs) t = t.replace(a, () => b); return t }
const app = (s, entry) => { s.config.relay.app = entry }
const star = (s, at) => { s.config.relay["*"] = { at } }
const rename = (s, name) => { s.config.agents = { leader: ".", [name]: "app" }; s.config.relay = { "*": { at: 150000 } } }
// a second agent whose .claude is a link to app's: by the real path the stub is app's (under), by the path as written it is this one's (past)
const linked = (s, D) => {
	s.config.agents.two = "two"; s.config.relay.two = { at: 500 }
	s.more.push(() => { mkdirSync(join(D, "two")); symlinkSync(join(D, "app", ".claude"), join(D, "two", ".claude")) })
	s.stub = join(D, "two", ".claude", "comm-hook.mjs")
}
const deep = (n) => "[".repeat(n) + "]".repeat(n)
const bulk = (mb) => JSON.stringify({ type: "user", message: { role: "user", content: "x".repeat(mb << 20) } })

// ── the table ─────────────────────────────────────────────────────────────────────────────────────────────────────
// [the design's line, name, what Node does: 1 acts, what the binary does: 1 hands over, 2 says it could not (exit 1), the change]
const A = 1, H = 1, _ = 0, GIVES_UP = 2
export const TABLE = [
	["0", "the plain state", _, _, () => {}],

	// not one JSON object: the stub cannot know whose call it is, and says neither note (the ring still runs)
	["1", "stdin empty, week past", _, H, (s) => { s.payload = ""; week(s, 99) }],
	["1", "stdin cut in its middle, an agent_id in the lost half, week past and past its at", _, H, (s) => { const whole = JSON.stringify({ ...s.payload, agent_id: "x" }); s.payload = whole.slice(0, whole.length >> 1); week(s, 99); s.transcript = [call(200000)] }],
	["1", "the same call whole, a main thread's", A, H, (s) => { week(s, 99); s.transcript = [call(200000)] }],
	["1", "stdin a list, week past", _, H, (s) => { s.payload = "[]"; week(s, 99) }],
	["1", "stdin null, week past", _, H, (s) => { s.payload = "null"; week(s, 99) }],
	["1", "stdin empty, mail unseen", A, H, (s) => { s.payload = ""; unseen(s) }],
	["1", "stdin with a BOM naming a sub-agent, week past", _, H, (s) => { s.payload = "\uFEFF" + JSON.stringify({ ...s.payload, agent_id: "x" }); week(s, 99) }],
	["1", "stdin with a byte that is no UTF-8, mail unseen", A, H, (s) => { s.payload = Buffer.concat([Buffer.from('{"a":"'), Buffer.from([0xff, 0]), Buffer.from('"}')]); unseen(s) }],
	["1", "terminal escapes and a surrogate pair in a tool's output", _, _, (s) => { s.payload = raw(s.payload, ['"stdout":""', '"stdout":"\\u001b[0m\\ud83d\\ude00\\b\\f\\/"']) }],

	["1", "a node that is a script without #!, week past", A, H, (s) => { s.node = "bare"; week(s, 99) }],
	["1", "a node that cannot be run, week past", A, GIVES_UP, (s) => { s.node = "broken"; week(s, 99) }],

	["2", "config does not parse, mail unseen", A, H, (s) => { s.config = "{"; unseen(s) }],
	["2", "a number among the agents, after this one, week past", A, H, (s) => { s.config.agents.x = 5; week(s, 99) }],

	["3", "a message not looked at", A, H, (s) => unseen(s)],
	["3", "files that are no message, not in the mark", _, _, (s, D) => s.more.push(() => { put(join(D, ".comm", "inbox", "leader", "m1.json.tmp"), "x"); put(join(D, ".comm", "inbox", "stray"), "x") })],
	["3", "no mark, a message written now", A, H, (s) => { s.mark = null; s.mail = { "leader/m0.json": 0 } }],
	["3", "no mark, an empty inbox", A, H, (s) => { s.mark = null; s.mail = {} }],
	["3", "the mark is a folder", A, H, (s, D) => { s.mark = null; s.more.push(() => mkdirSync(join(D, ".comm", "wake", "looked"), { recursive: true })) }],
	["3", "the mark is an object", A, H, (s) => { s.mark = "{}" }],
	["3", "the mark begins with a BOM", A, H, (s) => { s.mark = '\uFEFF["leader/m0.json"]' }],
	["3", "the mark ends in a comma", A, H, (s) => { s.mark = '["leader/m0.json",]' }],
	["3", "the mark holds 01", A, H, (s) => { s.mark = '["leader/m0.json",01]' }],
	["3", "the mark holds a raw tab in a text", A, H, (s) => { s.mark = '["leader/m0.json","a\tb"]' }],
	["3", "a second value after the mark", A, H, (s) => { s.mark = '["leader/m0.json"] []' }],
	["3", "the mark writes a digit \\u+030", A, H, (s) => { s.mark = '["leader/m\\u+030.json"]' }],
	["3", "the mark is nested 100 000 deep", A, H, (s) => { s.mark = deep(100_000) }],
	["3", "the mark names the message with escapes", _, _, (s) => { s.mark = '["lea\\u0064er\\/m0.json"]' }],
	["3", "an inbox folder that cannot be listed", _, H, (s, D) => { s.shut = join(D, ".comm", "inbox", "app") }],
	["3", "a message whose name is no UTF-8, not looked at", A, H, (s, D) => s.more.push(() => writeFileSync(Buffer.concat([Buffer.from(join(D, ".comm", "inbox", "leader", "m")), Buffer.from([0xff]), Buffer.from(".json")]), "{}"))],
	["3", "a message of the session's own inbox not looked at", _, H, (s) => { s.mark = ["leader/m0.json"]; s.mail["app/m2.json"] = 60_000 }],

	["4", "a sub-agent, week past", _, _, (s) => { s.payload.agent_id = "sub-1"; week(s, 99) }],
	["4", "a sub-agent, past its at", _, _, (s) => { s.payload.agent_id = "sub-1"; s.transcript = [call(200000)] }],
	["4", "a sub-agent, mail unseen", A, H, (s) => { s.payload.agent_id = "sub-1"; unseen(s) }],
	["4", "an empty agent_id, week past", A, H, (s) => { s.payload.agent_id = ""; week(s, 99) }],
	["4", "a numeric agent_id, week past", A, H, (s) => { s.payload.agent_id = 5; week(s, 99) }],
	["4", "agent_id twice, the last empty, week past", A, H, (s) => { week(s, 99); s.payload = raw({ agent_id: "x", ...s.payload, z: 1 }, ['"z":1', '"agent_id":""']) }],
	["4", "agent_id twice, the first empty, week past", _, _, (s) => { week(s, 99); s.payload = raw({ agent_id: "", ...s.payload, z: 1 }, ['"z":1', '"agent_id":"x"']) }],
	["4", "agent_id written with an escape, week past", _, _, (s) => { week(s, 99); s.payload = raw({ ...s.payload, z: "x" }, ['"z"', '"agent\\u005fid"']) }],

	["5", "declared, its own name", _, _, (s) => declare(s, "app")],
	["5", "declared, its own name, week past", A, H, (s) => { declare(s, "app"); week(s, 99) }],
	["5", "declared another agent, whose at is passed", A, H, (s) => { declare(s, "leader"); s.config.relay.leader = { at: 500 } }],
	["5", "declared another agent, which has no at", _, H, (s) => declare(s, "leader")],
	["5", "declared, a nearer config.json that does not know the name", _, _, (s, D) => { declare(s, "app"); star(s, 500); s.more.push(() => put(join(D, "app", ".comm", "config.json"), '{"leader":"other","agents":{"other":"."}}')) }],
	["5", "declared, a nearer config.json that knows the name, past its at", A, H, (s, D) => { declare(s, "app"); app(s, { at: 500 }); s.more.push(() => put(join(D, "app", ".comm", "config.json"), '{"leader":"app","agents":{"app":"."}}')) }],
	["5", "two agents on the folder, the second declared and past its at", A, H, (s) => { s.config.agents.two = "app"; s.config.relay.two = { at: 500 }; declare(s, "two") }],
	["5", "two agents on the folder, JavaScript lists the digit one first, past its threshold", A, H, (s) => { s.config.agents.z = "app"; s.config.usage.agents = { 7: { week: 15 } }; s.config = raw(s.config, ['"z":"app"', '"7":"app"']) }],
	["5", "the folder written ./app/", _, _, (s) => { s.config.agents.app = "./app/" }],
	["5", "the folder written ../<root>/x/../app, week past", A, H, (s, D) => { s.config.agents.app = `../${basename(D)}/x/../app`; week(s, 99) }],
	["5", "the stub reached through a link", _, _, (s, D) => { s.more.push(() => symlinkSync(join(D, "app"), join(D, "ln"))); s.stub = join(D, "ln", ".claude", "comm-hook.mjs") }],
	["5", "a link then .. in the stub's path", _, _, (s, D) => { s.more.push(() => symlinkSync(join(D, "app", ".claude"), join(D, "x"))); s.stub = `${D}/x/../app/.claude/comm-hook.mjs` }],
	["5", "the agent's folder is a link to another", _, H, (s, D) => { s.more.push(() => { renameSync(join(D, "app"), join(D, "real")); symlinkSync(join(D, "real"), join(D, "app")) }) }],
	["5", "an agent named toString, past the *'s at", A, H, (s) => { rename(s, "toString"); star(s, 500) }],

	["5", "a .claude that is a link, past the at of the folder it is in", _, _, (s, D) => linked(s, D)],
	["5", "the same, NODE_OPTIONS keeps links", A, H, (s, D) => { linked(s, D); s.env.NODE_OPTIONS = "--preserve-symlinks-main" }],
	["5", "the same, NODE_PRESERVE_SYMLINKS_MAIN", A, H, (s, D) => { linked(s, D); s.env.NODE_PRESERVE_SYMLINKS_MAIN = "1" }],

	["6", "no usage key, week at 99", _, _, (s) => { delete s.config.usage; week(s, 99) }],
	["6", "no window has a finite threshold", _, _, (s) => { s.config.usage = { week: "90", session: null }; s.settings = {}; week(s, 99) }],
	["6", "a threshold of 1e400 is none", _, _, (s) => { s.config.usage = { week: 1 }; s.settings = {}; s.config = raw(s.config, ['"week":1', '"week":1e400']) }],
	["6", "the agent's own threshold, over the project's, not reached", _, _, (s) => { s.config.usage.week = 10; s.config.usage.agents = { app: { week: 100 } } }],
	["6", "the agent's own threshold reached", A, H, (s) => { s.config.usage.agents = { app: { week: 15 } } }],
	["6", "the agent on codex, week past: the program hands over, node judges none of it", _, H, (s) => { s.config.program = { app: "codex" }; week(s, 99) }],
	["6", "usage.agents a list, the agent a digit", A, H, (s) => { rename(s, "0"); s.config.usage = { statusLine: true, week: 99, agents: [{ week: 1 }] } }],
	["6", "usage written twice, the last low", A, H, (s) => { s.config = raw({ ...s.config, z: 1 }, ['"z":1', '"usage":{"week":1}']) }],
	["6", "usage written twice, the last high", _, _, (s) => { s.config.usage.week = 1; s.config = raw({ ...s.config, z: 1 }, ['"z":1', '"usage":{"week":93}']) }],
	["6", "no statusLine: not fed", A, H, (s) => { s.settings = {} }],
	// both days around t0: Node reads its own clock later, and midnight can fall between
	["6", "not fed, told today", _, H, (s, D, t0) => { s.settings = {}; for (const t of [t0, t0 + 86_400_000]) told(`.told-app-unfed-${new Date(t).toISOString().slice(0, 10)}`)(s, D) }],
	["6", "settings.local.json without a statusLine", _, _, (s) => { s.local = {} }],
	["6", "settings.local.json with a person's statusLine", A, H, (s) => { s.local = { statusLine: { type: "command", command: "x" } } }],
	["6", "a statusLine that only looks like the bus's", A, H, (s) => { s.settings = { statusLine: { command: 'node "x/.claude/comm-hook.mjs" statuslineX' } } }],
	["6", "no reading", _, _, (s) => { s.reading = null }],
	["6", "a reading that does not parse", _, H, (s) => { s.reading = "{" }],
	["6", "a reading of another version, past", _, _, (s) => { s.reading.v = 2; week(s, 99) }],
	["6", "week at the threshold", A, H, (s) => week(s, 93)],
	["6", "week just under the threshold", _, _, (s) => week(s, 92.9)],
	["6", "session at the threshold", A, H, (s) => { s.reading.five_hour.pct = 85 }],
	["6", "pct written as text", A, H, (s) => week(s, "99")],
	["6", "pct null under a threshold of 0", A, H, (s) => { s.config.usage.week = 0; week(s, null) }],
	["6", "past and told", _, _, (s, D) => { week(s, 99); told(".told-app-seven_day-1800500000")(s, D) }],
	["6", "past, told for another reset", A, H, (s, D) => { week(s, 99); told(".told-app-seven_day-1800000000")(s, D) }],
	["6", "both past, one told", A, H, (s, D) => { week(s, 99); s.reading.five_hour.pct = 99; told(".told-app-seven_day-1800500000")(s, D) }],
	["6", "past and told, the marker a dangling link", _, _, (s, D) => { week(s, 99); s.more.push(() => { mkdirSync(join(D, ".comm", "usage"), { recursive: true }); symlinkSync("nowhere", join(D, ".comm", "usage", ".told-app-seven_day-1800500000")) }) }],
	["6", "resets_at written .0, a marker under that spelling", A, H, (s, D) => { week(s, 99); s.reading.seven_day.resets_at = 7; s.reading = raw(s.reading, ['"resets_at":7', '"resets_at":1800500000.0']); told(".told-app-seven_day-1800500000.0")(s, D) }],
	["6", "a window past its reset, pct past, not told", A, H, (s) => { week(s, 99); s.reading.seven_day.resets_at = 1000 }],
	["6", "an old reading, past", A, H, (s) => { week(s, 99); s.reading.at = 1 }],
	["6", "XDG_RUNTIME_DIR alone, the other empty, under", _, _, (s) => { s.env = { CLAUDE_COMM_RUNTIME: "", XDG_RUNTIME_DIR: s.env.CLAUDE_COMM_RUNTIME } }],
	["6", "XDG_RUNTIME_DIR alone, the other empty, past", A, H, (s) => { s.env = { CLAUDE_COMM_RUNTIME: "", XDG_RUNTIME_DIR: s.env.CLAUDE_COMM_RUNTIME }; week(s, 99) }],
	["6", "a runtime folder with .. after a link, past", A, H, (s, D) => { week(s, 99); s.env = { CLAUDE_COMM_RUNTIME: `${D}/x/..` }; const r = s.reading; s.reading = null; s.more.push(() => { symlinkSync(join(D, "app", ".claude"), join(D, "x")); put(join(D, "claude-comm", "usage.json"), text(r)) }) }],

	// two writers, between the Node hook's reads: one other file changes, and then the reading falls under
	["6", "the statusLine goes, then the reading falls under", A, H, (s, D) => { s.swap = { to: join(D, "app", ".claude", "settings.json"), with: "{}" } }],
	["7", "an at already passed comes, then the reading falls under", A, H, (s, D) => { delete s.config.relay; s.swap = { to: join(D, ".comm", "config.json"), with: JSON.stringify({ ...s.config, relay: { app: { at: 500 } } }) } }],

	["7", "no relay key, a long context", _, _, (s) => { delete s.config.relay; s.transcript = [call(900000)] }],
	["7", "its own at 0, over the *'s", _, _, (s) => { app(s, { at: 0 }); star(s, 500) }],
	["7", "at written as text", _, _, (s) => app(s, { at: "500" })],
	["7", "its own at null hides the *'s", _, _, (s) => { app(s, { at: null }); star(s, 500) }],
	["7", "relay written as a list, the agent a digit", A, H, (s) => { rename(s, "0"); s.config.relay = [{ at: 500 }] }],
	["7", "an entry with no at takes the *'s", A, H, (s) => { app(s, { say: "s" }); star(s, 500) }],
	["7", "the context at the at", A, H, (s) => { s.transcript = [user, call(150000)] }],
	["7", "one token under the at", _, _, (s) => { s.transcript = [user, call(149999)] }],
	["7", "three kinds of tokens, only their sum reaches it", A, H, (s) => { s.transcript = [call(0, { message: { usage: { input_tokens: 50000, cache_read_input_tokens: 50000, cache_creation_input_tokens: 50000 } } })] }],
	["7", "tokens written as text", A, H, (s) => { s.transcript = [call("200000")] }],
	["7", "tokens that sum to no number", A, H, (s) => { s.transcript = [raw({ type: "assistant", message: { usage: { input_tokens: 1, cache_read_input_tokens: 2 } } }, ['"input_tokens":1', '"input_tokens":1e400'], ['"cache_read_input_tokens":2', '"cache_read_input_tokens":-1e400'])] }],
	["7", "an earlier call past, the last under", _, _, (s) => { s.transcript = [call(200000), call(1000)] }],
	["7", "a side chain past, after a main call under", _, _, (s) => { s.transcript = [call(1000), call(200000, { isSidechain: true })] }],
	["7", "a side chain under, after a main call past", A, H, (s) => { s.transcript = [call(200000), call(1000, { isSidechain: true })] }],
	["7", "a user line that holds the word and a usage", _, _, (s) => { s.transcript = [call(1000), JSON.stringify({ type: "user", role: "assistant", message: { usage: { input_tokens: 900000 } } })] }],
	["7", "a call with a null usage after one past", A, H, (s) => { s.transcript = [call(200000), call(0, { message: { usage: null } })] }],
	["7", "a call with an empty usage after one past", _, _, (s) => { s.transcript = [call(200000), call(0, { message: { usage: {} } })] }],
	["7", "no call at all", _, _, (s) => { s.transcript = [user, '{"type":"user","role":"assistant"}'] }],
	["7", "a half line at the end, the call before under", _, H, (s) => { s.transcript = `${call(1000)}\n{"type":"assistant","mess` }],
	["7", "3 MB of one line after a call past", A, H, (s) => { s.transcript = [call(200000), bulk(3)] }],
	["7", "17 MB of one line after a call past", A, H, (s) => { s.transcript = [call(200000), bulk(17)] }],
	["7", "a call nested 1 000 deep, past", A, H, (s) => { s.transcript = [raw({ type: "assistant", message: { usage: { input_tokens: 200000 } }, x: 1 }, ['"x":1', `"x":${deep(1000)}`])] }],
	["7", "no transcript_path", _, H, (s) => { delete s.payload.transcript_path }],
	["7", "the agent on codex, past its at: the program hands over, node says nothing", _, H, (s) => { s.config.program = { app: "codex" }; s.transcript = [call(200000)] }],
	["7", "a program nobody can read, past its at: handed over, node says nothing", _, H, (s) => { s.config.program = { app: "codx" }; s.transcript = [call(200000)] }],
]

// ── the two sides ─────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * The writer of a `swap`, started before the side that reads: opening a FIFO to write waits until it is opened to read, so the
 * other file changes exactly while that reader stands at the reading, and the reading arrives after it. No sleep. `timeout` ends a
 * writer nobody came to.
 */
const WRITER = 'exec 3>"$1"; mv "$2" "$3"; printf %s "$4" >&3'
const writer = (fifo, next, to, reading) => { spawn("timeout", ["10", "sh", "-c", WRITER, "sh", fifo, next, to, reading], { stdio: "ignore" }).on("error", () => {}).unref() }
const script = (p, body) => { writeFileSync(p, `#!/bin/sh\n${body}\n`, { mode: 0o755 }) }
const NOTES_ITS_CALL = 'printf \'%s\\n\' "$@" > "$HOOK_AGREE_NOTES/args"\ncat > "$HOOK_AGREE_NOTES/stdin"\necho PASS\nexit 3'


/** One throwaway folder: an installed project to copy, the binary side's fake node, and the two control binaries. */
function kit() {
	// before a folder is made: a refusal leaves none behind
	const node = nodeRoot(PKG)
	const T = realpathSync(mkdtempSync(join(tmpdir(), "comm-hook-agree-")))
	const tpl = join(T, "tpl"), D = join(T, "p"), fake = join(T, "fake"), block = join(T, "block"), notes = join(T, "notes")
	const bare = join(T, "fake-bare"), broken = join(T, "fake-broken")
	for (const d of [join(tpl, "app"), join(tpl, ".comm"), fake, bare, broken, block, notes, join(T, "home")]) mkdirSync(d, { recursive: true })
	for (const b of ["kitten", "kitty", "notify-send", "systemd-run"]) script(join(block, b), "exit 1")
	script(join(fake, "node"), NOTES_ITS_CALL)
	writeFileSync(join(bare, "node"), NOTES_ITS_CALL + "\n", { mode: 0o755 })
	writeFileSync(join(broken, "node"), "#!/nonexistent/sh\n", { mode: 0o755 })
	// both end as the program does, or they would be red for that and not for what each one does
	script(join(T, "says-nothing"), `cat > /dev/null\nexit ${DONE}`)
	script(join(T, "hands-always"), `node "$1" "$2"\nexit ${DONE}`)
	const base = { HOME: join(T, "home"), TZ: "UTC" }
	writeFileSync(join(tpl, ".comm", "config.json"), JSON.stringify(plain(tpl, 0).config))
	const path = (...first) => [...first, block, dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter)
	execFileSync(process.execPath, [join(node, "install.mjs"), tpl], { env: { ...base, PATH: path() }, stdio: "pipe" })
	writeFileSync(join(tpl, ".comm", "bin", "wake.mjs"),
		'import { appendFileSync } from "node:fs"\nappendFileSync(new URL("../../wake-calls", import.meta.url), process.argv.slice(2).join(" ") + "\\n")\n')
	const found = spawnSync("sh", ["-c", "command -v kitten"], { env: { PATH: path() }, encoding: "utf8" }).stdout.trim()
	if (found !== join(block, "kitten")) throw new Error(`the blocked kitten is not first on PATH (${found})`)

	// .comm/bin is the bulk and no case writes in it: linked, not copied (copying it was most of the table's time)
	const linked = join(tpl, ".comm", "bin")
	const clone = (from, to) => {
		const st = lstatSync(from)
		if (st.isDirectory()) { mkdirSync(to); for (const n of readdirSync(from)) clone(join(from, n), join(to, n)) }
		else if (from.startsWith(linked + "/")) linkSync(from, to)
		else copyFileSync(from, to)
	}
	let shut = null
	const unshut = () => { if (shut) try { chmodSync(shut, 0o755) } catch {} shut = null }
	/** The state written at D: the same bytes each time it is called for one case. */
	const build = (change, t0) => {
		unshut(); rmSync(D, { recursive: true, force: true })
		clone(tpl, D)
		const s = plain(D, t0)
		change(s, D, t0)
		put(join(D, ".comm", "config.json"), text(s.config))
		rmSync(join(D, ".comm", "inbox"), { recursive: true, force: true })
		for (const a of ["leader", "app"]) mkdirSync(join(D, ".comm", "inbox", a), { recursive: true })
		for (const [name, age] of Object.entries(s.mail)) {
			const p = join(D, ".comm", "inbox", name), at = new Date(Date.now() - age)
			put(p, JSON.stringify({ id: name, from: "leader", kind: "nudge", ref: "R.md" })); utimesSync(p, at, at)
		}
		if (s.mark !== null) put(join(D, ".comm", "wake", "looked"), text(s.mark ?? Object.keys(s.mail)))
		const fifo = join(D, "run", "claude-comm", "usage.json")
		if (s.swap) { mkdirSync(dirname(fifo), { recursive: true }); execFileSync("mkfifo", [fifo]) }
		else if (s.reading !== null) put(fifo, text(s.reading))
		if (s.settings !== undefined) put(join(D, "app", ".claude", "settings.json"), text(s.settings))
		if (s.local !== null) put(join(D, "app", ".claude", "settings.local.json"), text(s.local))
		put(join(D, "t.jsonl"), Array.isArray(s.transcript) ? s.transcript.join("\n") + "\n" : s.transcript)
		for (const f of s.more) f()
		let armed = true
		if (s.shut) { shut = s.shut; chmodSync(shut, 0o000); try { readdirSync(shut); armed = false } catch {} }
		let swap = null
		if (s.swap) { swap = { ...s.swap, fifo, next: join(D, "next"), reading: text(s.reading) }; writeFileSync(swap.next, swap.with) }
		return { stub: s.stub, input: Buffer.from(text(s.payload)), env: { ...base, ...s.env }, armed, node: s.node, swap }
	}
	// everything under .comm/: a rewrite of the same bytes is a change too. Names as bytes: one case's is no UTF-8
	const snap = (swapped) => {
		const out = []
		const walk = (p) => {
			if (swapped && p.toString() === swapped) return
			const st = lstatSync(p), line = [p.toString("latin1"), st.ino, swapped && p.toString() === dirname(swapped) ? "" : st.mtimeMs, st.mode]
			if (st.isDirectory()) {
				let names
				try { names = readdirSync(p, { encoding: "buffer" }).sort(Buffer.compare) } catch { return void out.push([...line, "shut"].join()) }
				out.push(line.join())
				for (const n of names) walk(Buffer.concat([p, Buffer.from("/"), n]))
			}
			// the linked files are told by their times; the others by their bytes too
			else out.push([...line, st.size, st.ctimeMs, st.isSymbolicLink() ? readlinkSync(p) : st.nlink > 1 ? "" : createHash("sha256").update(readFileSync(p)).digest("hex")].join())
		}
		walk(Buffer.from(join(D, ".comm")))
		return out.join("\n")
	}
	const run = (cmd, args, { input, env, swap }, more) => {
		// a swap plays ONCE: a second run on the same state would read the file already changed, and its case could not redden
		if (swap && !existsSync(swap.next)) throw new Error("this state's swap is spent: build it again for each side")
		if (swap) writer(swap.fifo, swap.next, swap.to, swap.reading)
		return spawnSync(cmd, args, { cwd: join(D, "app"), env: { ...env, ...more }, input, timeout: 15_000, maxBuffer: 64 << 20 })
	}
	// the writer's move is what arms such a case: without it the two sides read a state that never changed
	const moved = (swap) => !swap || !existsSync(swap.next)

	/** Does the real stub act on this state? */
	const nodeSide = (st) => {
		const before = snap(st.swap?.to), r = run(process.execPath, [st.stub, "post-tool"], st, { PATH: path() })
		const did = [r.stdout?.length && "stdout", snap(st.swap?.to) !== before && ".comm changed", existsSync(join(D, "wake-calls")) && "wake"].filter(Boolean)
		const broke = r.status !== 0 ? `node ${r.status ?? r.signal}: ${String(r.stderr).trim().split("\n")[0]}` : moved(st.swap) ? null : "NOT ARMED: Node never came to the reading, nothing was swapped"
		return { acts: did.length > 0, did, broke }
	}
	/** Does `bin` hand it over, and is the handover (or the silence) whole? */
	const binSide = (bin, st) => {
		rmSync(notes, { recursive: true, force: true }); mkdirSync(notes)
		// a node that cannot be run must be the ONLY one on PATH: the shell goes on to the next one past a missing interpreter
		const PATH = st.node === "broken" ? [broken, block].join(delimiter) : path(st.node === "bare" ? bare : fake)
		const before = snap(st.swap?.to), r = run(bin, [st.stub, "post-tool"], st, { PATH, HOOK_AGREE_NOTES: notes })
		const hands = existsSync(join(notes, "args")), wrong = []
		const gaveUp = r.status === 1
		if (r.status !== DONE && !gaveUp) wrong.push(`exit ${r.status ?? r.signal ?? r.error?.code}, ${DONE} wanted: ${String(r.stderr).trim().split("\n")[0]}`)
		if (gaveUp && st.node !== "broken") wrong.push("exit 1 with a node that can run")
		if (String(r.stdout) !== (hands ? "PASS\n" : "")) wrong.push("its stdout is not node's, or not empty")
		if (snap(st.swap?.to) !== before) wrong.push("it changed .comm")
		if (!moved(st.swap)) wrong.push("NOT ARMED: the binary never came to the reading, nothing was swapped")
		if (hands) {
			if (readFileSync(join(notes, "args"), "utf8") !== `${st.stub}\npost-tool\n`) wrong.push("other arguments to node")
			if (!readFileSync(join(notes, "stdin")).equals(st.input)) wrong.push("OTHER BYTES on node's stdin")
		}
		return { hands, gaveUp, wrong }
	}
	/** A handover end to end, `node` being the real one: what the stub says through the binary. */
	const through = (bin, st) => String(run(bin, [st.stub, "post-tool"], st, { PATH: path() }).stdout)
	const why = (bin, st) => String(run(bin, ["--why", st.stub, "post-tool"], st, { PATH: path(fake) }).stdout).trim()
	const close = () => { unshut(); rmSync(T, { recursive: true, force: true }) }
	return { T, build, nodeSide, binSide, through, why, close }
}

/** The faults of one case: what was expected of both sides, against what both did. */
const judge = (node, bin, acts, hands) => [
	node.broke,
	node.acts && !bin.hands && !bin.gaveUp && `SILENT WHERE NODE ACTS (${node.did.join(", ")})`,
	node.acts !== !!acts && `Node ${node.acts ? `acts (${node.did.join(", ")})` : "is silent"}, the case says otherwise`,
	bin.hands !== (hands === 1) && (bin.hands ? "handed over, none expected" : node.acts ? "" : "silent, a handover expected"),
	bin.gaveUp !== (hands === GIVES_UP) && (bin.gaveUp ? `exit 1, ${DONE} expected` : `not exit 1 where it could not hand over: nobody goes on`),
	...bin.wrong,
].filter(Boolean)

/** Plays the table. `controls`: also the two binaries that must be red. */
export function playTable(bin, { controls = false, table = TABLE } = {}) {
	const k = kit(), rows = [], control = { nothing: { red: 0, of: 0 }, always: { red: 0, of: 0 } }
	try {
		// the stand-in must speak before any silence is believed
		const ring = k.nodeSide(k.build(unseen, Date.now()))
		const armed = ring.did.includes("wake")
		const whole = k.through(bin, k.build((s) => week(s, 99), Date.now())).includes('"additionalContext":"[claude-comm] usage:')
		for (const [line, name, acts, hands, change] of table) {
			const t0 = Date.now()
			const node = k.nodeSide(k.build(change, t0))
			const st = k.build(change, t0)
			const got = k.binSide(bin, st)
			const faults = judge(node, got, acts, hands)
			if (!st.armed) faults.push("NOT ARMED: the shut folder can still be listed (root?)")
			rows.push({ line, name, acts: node.acts, hands: got.hands, expectActs: !!acts, expectHands: !!hands, faults })
			if (!controls) continue
			const fresh = () => st.swap ? k.build(change, t0) : st
			if (acts) { const c = control.nothing; c.of++; if (judge(node, k.binSide(join(k.T, "says-nothing"), fresh()), acts, hands).some((f) => f.startsWith("SILENT WHERE"))) c.red++ }
			if (!hands) { const c = control.always; c.of++; if (judge(node, k.binSide(join(k.T, "hands-always"), fresh()), acts, hands).includes("handed over, none expected")) c.red++ }
		}
		return { armed, whole, rows, control }
	} finally { k.close() }
}

// ── the generator: the table's variables, mixed ───────────────────────────────────────────────────────────────────
// Each list's first entry is the plain one. A later variable may overwrite an earlier one's field: a state like another.
const none = () => {}
const MIX = {
	agents: [none, (s) => { s.config.agents.two = "app" }, (s) => rename(s, "constructor"), (s) => rename(s, "7"), (s) => { s.config.agents.x = 5 }],
	folder: [none, (s) => { for (const k of Object.keys(s.config.agents)) if (s.config.agents[k] === "app") s.config.agents[k] = "./app/" }],
	declared: [none, (s) => declare(s, "app"), (s) => declare(s, "leader"), (s) => declare(s, "two")],
	mail: [none, unseen, (s) => { s.mark = null }, (s) => { s.mail["app/m2.json"] = 60_000; s.mark = ["leader/m0.json"] }, (s) => { s.mark = '["leader/m0.json",]' }, (s) => { s.mail = {} }],
	sub: [none, (s) => { s.payload.agent_id = "a" }, (s) => { s.payload.agent_id = "" }],
	usage: [none, (s) => { delete s.config.usage }, (s) => { s.config.usage.agents = { app: { week: 15 } } }, (s) => { s.config.usage.week = "93" }],
	fed: [none, (s) => { s.settings = {} }, (s) => { s.local = {} }],
	reading: [none, (s) => { s.reading = null }, (s) => { if (s.reading?.seven_day) week(s, 99) }, (s) => { if (s.reading?.five_hour) s.reading.five_hour.pct = 85 }, (s) => { if (s.reading) s.reading.five_hour = null }],
	told: [none, (s, D) => told(".told-app-seven_day-1800500000")(s, D), (s, D) => told(".told-app-five_hour-1800000000")(s, D)],
	runtime: [none, (s) => { s.env.XDG_RUNTIME_DIR = s.env.CLAUDE_COMM_RUNTIME; s.env.CLAUDE_COMM_RUNTIME = "" }],
	relay: [none, (s) => { delete s.config.relay }, (s) => star(s, 500), (s) => app(s, { at: 0 }), (s) => app(s, { say: "s" })],
	transcript: [none, (s) => { s.transcript = [call(150000)] }, (s) => { s.transcript = [call(200000), call(10, { isSidechain: true })] }, (s) => { s.transcript = [user] },
		(s) => { s.transcript = `${call(1000)}\n{"type":"assistant"` }, (s) => { s.transcript = [call(200000), call(10)] }],
	stdin: [none, (s) => { s.payload.tool_response.stdout = "\u001b[0m é \u{1F600}" }, (s) => { delete s.payload.transcript_path }, (s) => { s.payload = "not json" }],
}
/** mulberry32: the same seed, the same states. */
const random = (seed) => () => { let t = (seed = (seed + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
export function playMany(bin, n, seed) {
	const k = kit(), rnd = random(seed), names = Object.keys(MIX), out = { seed, n, acted: 0, forNothing: {}, faults: [] }
	try {
		for (let i = 0; i < n; i++) {
			const picks = names.map((v) => rnd() < 0.85 ? 0 : 1 + Math.floor(rnd() * (MIX[v].length - 1)))
			// a payload replaced by text takes no later change of its fields: stdin goes last
			const change = (s, D, t0) => names.forEach((v, j) => MIX[v][picks[j]](s, D, t0)), t0 = Date.now()
			const node = k.nodeSide(k.build(change, t0)), st = k.build(change, t0), got = k.binSide(bin, st)
			const faults = [node.broke, node.acts && !got.hands && `SILENT WHERE NODE ACTS (${node.did.join(", ")})`, ...got.wrong].filter(Boolean)
			if (faults.length) out.faults.push({ state: i, picks: names.map((v, j) => picks[j] && `${v}=${picks[j]}`).filter(Boolean).join(" "), faults })
			if (node.acts) out.acted++
			else if (got.hands) { const line = k.why(bin, st); out.forNothing[line] = (out.forNothing[line] || 0) + 1 }
		}
		return out
	} finally { k.close() }
}

// ── mutants of the Rust source ────────────────────────────────────────────────────────────────────────────────────
// test/mutate.mjs copies tracked files and builds nothing, so it cannot judge these. [{ name, file, find, replace, case }]: `file`
// from the repo's root (hook/src/...), `find` there exactly once, `case` a part of the name of a case that must redden.
export function playMutants(mutants) {
	const k = kit()
	try {
		const made = mutants.map((m, i) => {
			const dir = join(k.T, `mutant-${i}`)
			cpSync(HOOK, dir, { recursive: true, filter: (p) => p !== join(HOOK, "target") })
			const f = join(dir, m.file.replace(/^hook\//, "")), t = readFileSync(f, "utf8"), found = t.split(m.find).length - 1
			if (found !== 1) return { ...m, no: `its find matches ${found} times` }
			writeFileSync(f, t.replace(m.find, () => m.replace))
			const r = build(dir, "pipe")
			if (r.status !== 0) return { ...m, no: `it does not build: ${String(r.stderr || r.error).split("\n").filter((l) => l.startsWith("error"))[0]}` }
			const bin = join(k.T, `bin-${i}`)
			copyFileSync(binaryIn(dir), bin); chmodSync(bin, 0o755)
			rmSync(dir, { recursive: true, force: true })
			return { ...m, bin, red: [] }
		})
		for (const [, name, acts, hands, change] of TABLE) {
			const t0 = Date.now(), node = k.nodeSide(k.build(change, t0)), st = k.build(change, t0)
			for (const m of made) if (m.bin) { const faults = judge(node, k.binSide(m.bin, st.swap ? k.build(change, t0) : st), acts, hands); if (faults.length) m.red.push({ name, faults }) }
		}
		return made
	} finally { k.close() }
}

// ── the source's own gates ────────────────────────────────────────────────────────────────────────────────────────
/** The crate's files as { name: text }. */
export const crate = (dir = HOOK) => Object.fromEntries(sourcesOf(dir).map((f) => [f, readFileSync(join(dir, f), "utf8")]))
/** One package (no dependency), no unsafe, no extern, and the source in one Read (A22's cap, 58 000 B). */
export function sourceFaults(files) {
	const rs = Object.entries(files).filter(([f]) => f.endsWith(".rs")), bytes = rs.reduce((n, [, t]) => n + Buffer.byteLength(t), 0)
	const packages = (String(files["Cargo.lock"]).match(/^\[\[package\]\]/gm) || []).length
	return [
		packages !== 1 && `${packages} packages in Cargo.lock, one wanted`,
		...rs.flatMap(([f, t]) => ["unsafe", "extern"].filter((w) => new RegExp(`\\b${w}\\b`).test(t)).map((w) => `${f} holds "${w}"`)),
		!rs.length && "no .rs file",
		bytes > 58_000 && `the source is ${bytes} B, over one Read (58 000 B)`,
	].filter(Boolean)
}
/** Why `bin` cannot be judged, or null: absent, or built from another source. */
export function unbuilt(bin = binaryIn()) {
	const how = "build it: node hook/build.mjs (or name a built one: CLAUDE_COMM_HOOK_BIN=<path>)"
	if (!existsSync(bin)) return `no binary at ${bin} - ${how}`
	const print = String(spawnSync(bin, ["--print"], { encoding: "utf8", timeout: 5000 }).stdout).trim()
	return print === printOf() ? null : `the binary's print is '${print}', the source's '${printOf()}' - ${how}`
}

let isEntry = false
if (process.argv[1]) try { isEntry = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch {}
if (isEntry) {
	const argv = process.argv.slice(2), opt = (name) => { const i = argv.indexOf(name); return i < 0 ? undefined : argv[i + 1] }
	try { if (nodeRoot(PKG) !== PKG) console.log("· the Node stub is written by the judge's commit: the tree's Node files are a way to the program") }
	catch (e) { if (!(e instanceof Refused)) throw e; console.log(e.message); process.exit(2) }
	if (argv.includes("--mutants")) {
		let survived = 0
		for (const m of playMutants(JSON.parse(readFileSync(opt("--mutants"), "utf8")))) {
			const its = m.red?.find((r) => r.name.includes(m.case))
			if (!its) survived++
			console.log(`${its ? "✓ red" : "✗ NOT RED"} ${m.name} | ${m.no ?? (its ? `[${its.name}] ${its.faults.join("; ")} (${m.red.length} case(s) red)` : `${m.red.length} case(s) red, not '${m.case}'`)}`)
		}
		process.exit(survived ? 1 : 0)
	}
	const bin = opt("--bin") ?? binaryIn(), no = opt("--bin") ? (existsSync(bin) ? null : `no binary at ${bin}`) : unbuilt()
	if (no) { console.error(`✗ nothing compared: ${no}`); process.exit(2) }
	if (argv.includes("--many")) {
		const n = Number(opt("--many")), seed = Number(opt("--seed") ?? (Date.now() % 1e9))
		if (!(n > 0) || !Number.isInteger(seed)) { console.error("✗ usage: --many <n> --seed <s>"); process.exit(2) }
		const r = playMany(bin, n, seed)
		for (const f of r.faults) console.log(`✗ state ${f.state} [${f.picks}]: ${f.faults.join("; ")}`)
		const nothing = Object.values(r.forNothing).reduce((a, b) => a + b, 0)
		console.log(`seed ${seed}: ${n} states, Node acted in ${r.acted}, ${r.faults.length} fault(s), ${nothing} handover(s) for nothing:`)
		for (const [line, c] of Object.entries(r.forNothing).sort((a, b) => b[1] - a[1])) console.log(`  ${String(c).padStart(5)}  ${line}`)
		process.exit(r.faults.length ? 1 : 0)
	}
	const { armed, whole, rows, control } = playTable(bin, { controls: true })
	for (const r of rows) console.log(`${r.faults.length ? "✗" : "✓"} ${r.line} | ${r.name} | node ${r.acts ? "acts" : "silent"} | binary ${r.hands ? "hands over" : "silent"}${r.faults.length ? ` | ${r.faults.join("; ")}` : ""}`)
	const bad = rows.filter((r) => r.faults.length).length, src = sourceFaults(crate())
	for (const f of src) console.log(`✗ source: ${f}`)
	console.log(`${rows.length} cases, ${bad} faulty; Node acts in ${rows.filter((r) => r.acts).length}; the stand-in wake ${armed ? "spoke" : "NEVER SPOKE"}; through the real node the stub ${whole ? "answered" : "DID NOT ANSWER"}`)
	console.log(`controls: "says nothing" red on ${control.nothing.red} of ${control.nothing.of} acting cases; "always hands over" red on ${control.always.red} of ${control.always.of} silent ones`)
	process.exit(bad || src.length || !armed || !whole || control.nothing.red !== control.nothing.of || control.always.red !== control.always.of ? 1 : 0)
}
