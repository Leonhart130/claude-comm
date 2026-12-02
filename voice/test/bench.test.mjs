#!/usr/bin/env node
/**
 * The voice tool end to end WITHOUT a microphone and without Whisper: the real listener (voice.mjs), the real typist and
 * wake.mjs's library, the real hooks - typing into a fake Claude Code in a MINIMIZED kitty window (test/attack.mjs's
 * bench pattern), never the owner's view, never the real chef. The engines stand in through the listener's seams
 * (voice/test/fakes.mjs): the phrases are what the test hands the fake STT, the speech is the text the fake TTS is given,
 * the headset is a file. `node voice/test/bench.test.mjs [--only <claim> | --scenario <a,b>]` - PASS/FAIL per claim, exit 1
 * when any failed.
 *
 * 🔴 It opens a window: run it through borne, windowed (BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000 borne node …).
 * VOICE_DIR points it at another copy of voice/ (prove-red.mjs's mutants); the copy's ../bin is the wake it uses.
 */
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, existsSync, readdirSync, statSync, symlinkSync, rmSync } from "node:fs"
import { join, dirname } from "node:path"
import { tmpdir, homedir } from "node:os"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createInterface } from "node:readline"

const HERE = dirname(fileURLToPath(import.meta.url))
const DIR = process.env.VOICE_DIR || join(HERE, "..")
const BIN = join(DIR, "..", "bin")
const FAKES = join(DIR, "test", "fakes.mjs"), CHEF = join(DIR, "test", "fake-chef.cjs")
const only = (() => { const i = process.argv.indexOf("--only"); return i > 0 ? process.argv[i + 1] : null })()
const { forTheEar, parts } = await import(pathToFileURL(join(DIR, "lib.mjs")).href)
const nap = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms, step = 50) => { for (const t = Date.now(); Date.now() - t < ms; await nap(step)) { const v = fn(); if (v) return v } return fn() }
const lines = (p) => { try { return readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) } catch { return [] } }
const FOLLOW = 5000   // the chef's --follow-ms on the bench (20 000 in the field)
// « Je continue ? » stays open as long as the bench's follow-up window (both 20 s in the field)
const LIM = { WAIT_MS: 6000, ECHO_MARGIN_MS: 300, AWAIT_MS: 6000, IDLE_GRACE_MS: 1000, PARTS_ASK_MS: FOLLOW }

const results = []
// --only: the run ends at its claim's verdict - a mutant that breaks an early step would otherwise sit through every later wait
// (the first mutant pass, 16h40: 4 min for one). The privacy claims are judged at the very end anyway.
const listeners = []
const claim = (name, ok, detail = "") => {
	if (only && name !== only) return
	results.push({ name, ok })
	console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: ${detail}`}`)
	if (only) process.exit(ok ? 0 : 1)
}

// ── THE BENCH: one minimized OS window, each fake chef a window in it ──────────────────────────────────────────────
const ROOT = mkdtempSync(join(tmpdir(), "voice-bench-"))
const T0 = Date.now()
let bench = null
const opened = []
const kit = (args) => spawnSync("kitten", ["@", "--to", `unix:${bench.sock}`, ...args], { encoding: "utf8", timeout: 10000 })
async function openBench() {
	const wk = await import(pathToFileURL(join(BIN, "wake.mjs")).href)
	const { sessionPid } = await import(pathToFileURL(join(BIN, "session-registry.mjs")).href)
	const me = wk.resolveWindow(sessionPid(), wk.windows())
	const sock = me.ok ? me.win.sock : (process.env.KITTY_LISTEN_ON || "").replace(/^unix:/, "")
	if (!sock) return null
	const id = Number(spawnSync("kitten", ["@", "--to", `unix:${sock}`, "launch", "--type=os-window", "--os-window-state=minimized", "--keep-focus",
		`--cwd=${ROOT}`, process.execPath, "-e", "setTimeout(() => {}, 3600e3)"], { encoding: "utf8", timeout: 10000 }).stdout)
	if (!(id > 0)) return null
	bench = { sock, id }
	opened.push(id)
	kit(["goto-layout", "--match", `window_id:${id}`, "stack"])
	return bench
}
function closeAll() {
	if (!bench) return
	for (const id of opened.reverse()) try { kit(["close-window", "--match", `id:${id}`]) } catch {}
}
// a listener this run started never outlives it (the first mutant pass, stopped by SIGTERM, left one and its fake STT)
process.on("exit", () => { for (const l of listeners) try { l.kill("SIGKILL") } catch {} closeAll(); try { rmSync(ROOT, { recursive: true, force: true }) } catch {} })
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(130))

// ── ONE SCENARIO: a listener, its fakes, its runtime dirs, and the chefs it is given ─────────────────────────────────
let boot = ""
try { boot = readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim() } catch {}
async function scenario(name, fn) {
	const dir = join(ROOT, name)
	mkdirSync(dir, { recursive: true })
	const vrt = join(dir, "vrt"), ccrt = join(dir, "ccrt"), regDir = join(ccrt, "claude-comm", "sessions")
	const P = { ctl: join(dir, "ctl.jsonl"), pcm: join(dir, "pcm.jsonl"), said: join(dir, "said.jsonl"), played: join(dir, "played.jsonl"), dev: join(dir, "devices.json") }
	writeFileSync(P.ctl, ""); writeFileSync(P.dev, JSON.stringify({ sources: ["fake-headset-mic"], sinks: ["fake-headset"] }))
	// the roster voice/install.mjs writes: Chef is installed, whether or not its session runs
	const rosterFile = join(dir, "roster.json")
	writeFileSync(rosterFile, JSON.stringify({ Chef: { folder: join(dir, "agent"), followMs: FOLLOW } }))
	const fake = join(dir, "claude")
	symlinkSync(process.execPath, fake)
	const env = { ...process.env, VOICE_RUNTIME: vrt, CLAUDE_COMM_RUNTIME: ccrt, VOICE_ROSTER: rosterFile, VOICE_SOURCE: "fake-headset-mic", VOICE_SINK: "fake-headset",
		VOICE_STT: JSON.stringify([process.execPath, FAKES, "stt", P.ctl, P.pcm]), VOICE_TTS: JSON.stringify([process.execPath, FAKES, "tts", P.said]),
		VOICE_PLAYER: JSON.stringify([process.execPath, FAKES, "player", P.played]), VOICE_PACTL: JSON.stringify([process.execPath, FAKES, "pactl", P.dev]),
		VOICE_LIMITS: JSON.stringify(LIM), VOICE_DEVICE_MS: "200" }
	const L = spawn(process.execPath, [join(DIR, "voice.mjs"), "--input", "-"], { env, stdio: ["pipe", "pipe", "pipe"] })
	listeners.push(L)
	const events = []
	let stderr = "", exitCode = null
	L.stderr.on("data", (d) => { stderr += d })
	createInterface({ input: L.stderr }).on("line", (l) => { try { events.push(JSON.parse(l)) } catch {} })
	L.on("exit", (code) => { exitCode = code })
	L.stdin.on("error", () => {})
	// the microphone: a steady non-zero signal, so a zero chunk can only be the listener's mute (F8)
	const mic = setInterval(() => { if (!L.stdin.destroyed && exitCode === null) L.stdin.write(Buffer.alloc(640, 0x11)) }, 20)
	const chefs = []
	const ctx = {
		dir, vrt, P, events, env, get stderr() { return stderr }, get exitCode() { return exitCode },
		said: () => lines(P.said).map((x) => x.text),
		say: (o) => appendFileSync(P.ctl, JSON.stringify(typeof o === "string" ? { type: "phrase", text: o } : o) + "\n"),
		ev: (e, pred = () => true) => events.filter((x) => x.ev === e && pred(x)),
		async chef(cfg = {}) {
			const k = chefs.length, keys = join(dir, `keys-${k}`), tx = join(dir, `tx-${k}.jsonl`), cfgPath = join(dir, `chef-${k}.json`)
			// NO bus registry entry: the agent's folder has no bus, the tool finds everything in its own state
			writeFileSync(cfgPath, JSON.stringify({ keys, tx, boot, lifeMs: 240000,
				hookStart: [process.execPath, join(DIR, "hooks", "session-start.mjs"), "--name", "Chef", "--follow-ms", String(FOLLOW)],
				hookEvent: [process.execPath, join(DIR, "hooks", "event.mjs")], env: { VOICE_RUNTIME: vrt, CLAUDE_COMM_RUNTIME: ccrt, ...(cfg.hookEnv || {}) }, ...cfg }))
			const id = Number(kit(["launch", "--type=window", "--keep-focus", "--match", `window_id:${bench.id}`, "--next-to", `id:${bench.id}`, `--cwd=${dir}`, fake, CHEF, cfgPath]).stdout)
			if (id > 0) opened.push(id)
			const reg = await until(() => { try { return readdirSync(join(vrt, "reg")).find((f) => /^\d+\.json$/.test(f) && !chefs.some((c) => c.pid === Number(f.slice(0, -5)))) } catch { return null } }, 10000)
			const c = { id, keys, tx, pid: reg ? Number(reg.slice(0, -5)) : 0,
				typed: () => lines(tx).filter((r) => r.type === "user" && typeof r.message?.content === "string" && r.message.content.startsWith("[vocal]")).map((r) => r.message.content),
				close: async () => { writeFileSync(keys + ".quit", ""); await nap(300); try { kit(["close-window", "--match", `id:${id}`]) } catch {} } }
			chefs.push(c)
			return c
		},
	}
	await until(() => ctx.ev("ready").length && ctx.said().includes("J'écoute.") && lines(P.played).length >= 1, 8000)
	await nap(LIM.ECHO_MARGIN_MS + 100)
	try { await fn(ctx) } catch (e) { console.log(`FAIL ${name}.crashed: ${e.stack}`); results.push({ name: `${name}.crashed`, ok: false }) }
	clearInterval(mic)
	if (exitCode === null) { L.kill("SIGTERM"); await until(() => exitCode !== null, 6000) }
	for (const c of chefs) try { await c.close() } catch {}
	return ctx
}

// the claims each scenario holds: --only runs the scenario holding its claim
const SCEN = {
	talk: ["drop.other", "drop.unaddressed", "typed.named", "rule.injected", "stop.continuation", "follow.inside", "parts.more", "echo.dropped", "follow.after", "follow.count", "mute.during", "mute.margin", "privacy.dropped", "privacy.routed", "hook.cost"],
	busy: ["fail.busy", "wait.then-typed"],
	draft: ["fail.draft"],
	failure: ["fail.stopfailure", "headset.lost"],
	notify: ["fail.notification"],
	other: ["stop.other-prompt", "fail.noreply"],
	queue: ["queue.both-read"],
	idle: ["wait.ends-idle"],
	whole: ["queue.whole"],
	window: ["window.other", "typist.reused-pid"],
	nochef: ["fail.whisper", "fail.toolong", "fail.absent", "fail.stt-died"],
}
const scen = (() => { const i = process.argv.indexOf("--scenario"); return i > 0 ? process.argv[i + 1].split(",") : null })()
const want = (s) => only ? SCEN[s].includes(only) : scen ? scen.includes(s) : true
if (only && !Object.values(SCEN).flat().includes(only)) { console.log(`FAIL ${only}: no such claim`); process.exit(1) }

if (!(await openBench())) { console.log("FAIL bench: no kitty window could be opened - THE ARMS COULD NOT RUN"); process.exit(1) }

// the argv of every process, sampled through the run: the owner's words never in a command line (F13)
const CANARY = { dropped: "zanzibar", routed: "xylophone" }
const inArgv = { dropped: 0, routed: 0 }
const argvScan = setInterval(() => {
	for (const p of readdirSync("/proc")) {
		if (!/^\d+$/.test(p)) continue
		let cl = ""
		try { cl = readFileSync(`/proc/${p}/cmdline`, "utf8") } catch { continue }
		for (const k of Object.keys(CANARY)) if (cl.includes(CANARY[k])) inArgv[k]++
	}
}, 25)

// ── TALK: routing, the drop, one Stop per phrase, the follow-up window and its bounds, the echo, the mute, privacy ────
const R1 = "Pour les pâtes : **dix minutes** dans l'eau bouillante salée. Goûte avant d'égoutter."
const LONG = "Pour le riz : " + "rince-le, compte une mesure de riz pour une mesure et demie d'eau, couvre et laisse cuire à feu doux. ".repeat(6)
const TAIL = "Bonne cuisson, et goûte avant de servir."
let talkCtx = null
if (want("talk")) talkCtx = await scenario("talk", async (s) => {
	const chef = await s.chef({ script: [
		{ match: "combien de temps", mode: "block", reply: R1, continuation: "Courrier lu, rien d'urgent pour la cuisine." },
		{ match: "riz", mode: "toolsplit", reply: LONG, tail: TAIL },
		{ match: "sel", reply: "Une pincée." }, { match: "poivre", reply: "Un tour de moulin." }, { match: "huile", reply: "Une cuillère." },
	] })
	const readEnds = () => s.ev("read-end").length
	const afterReading = async (n) => { await until(() => readEnds() >= n, 15000); await nap(LIM.ECHO_MARGIN_MS + 150) }
	const sessionStart = (() => { try { return readFileSync(chef.keys + ".sessionstart", "utf8") } catch { return "" } })()
	claim("rule.injected", /"additionalContext"/.test(sessionStart) && sessionStart.includes("[vocal]") && sessionStart.includes("commence TOUJOURS par ce que tu as compris"), sessionStart.slice(0, 120))
	// the drop: another agent's name (a canary inside), and a phrase with no name, no window open
	s.say(`Work, où en es-tu avec ${CANARY.dropped} ?`)
	s.say("Tu me passes le sel ?")
	await nap(1500)
	const keys0 = readFileSync(chef.keys, "utf8")
	claim("drop.other", !chef.typed().length && !keys0.includes("Work") && !keys0.includes(CANARY.dropped), JSON.stringify(chef.typed()))
	claim("drop.unaddressed", !chef.typed().length && !keys0.includes("sel"), JSON.stringify(chef.typed()))
	// routing by name, an "euh" before it
	s.say("Euh, Chef, combien de temps pour cuire les pâtes ?")
	// the row is in the transcript BEFORE the typist returns: it reads the transcript for that row, its proof (the first bench
	// run, 16h38, checked in between and failed with the right text typed)
	await until(() => chef.typed().length >= 1 && s.ev("typed").length >= 1 && s.ev("sound", (x) => x.kind === "sent").length >= 1, 15000)
	claim("typed.named", chef.typed()[0] === "[vocal] combien de temps pour cuire les pâtes ?" && s.ev("typed").length === 1 && s.ev("sound", (x) => x.kind === "heard").length >= 1 && s.ev("sound", (x) => x.kind === "sent").length >= 1, JSON.stringify(chef.typed()))
	// ONE Stop read: the reply, never the mail continuation the bus's block made the model write
	await afterReading(1)
	await nap(800)
	const r1 = forTheEar(R1)
	claim("stop.continuation", s.said().filter((t) => t === r1).length === 1 && !s.said().some((t) => /Courrier/.test(t)), JSON.stringify(s.said()))
	// the follow-up window: no name, inside it
	s.say("Et pour le riz ?")
	await until(() => chef.typed().length >= 2, 15000)
	claim("follow.inside", chef.typed()[1] === "[vocal] Et pour le riz ?", JSON.stringify(chef.typed()))
	// a long reply in parts, the answer split by a tool call (derniere-reponse's case): "oui" reads the next part
	const P2 = parts(forTheEar(LONG + "\n\n" + TAIL))
	await afterReading(2)
	s.say("Oui.")
	await afterReading(3)
	const saidNow = s.said()
	claim("parts.more", P2.length >= 2 && saidNow.includes(`${P2[0]} Je continue ?`) && saidNow.some((t) => t.startsWith(P2[1].slice(0, 40))) && !chef.typed().some((t) => /Oui/.test(t)), JSON.stringify({ parts: P2.length, said: saidNow.slice(-3).map((t) => t.slice(0, 60)) }))
	// the echo: the reply's own last words coming back through the mic, inside the window
	s.say(TAIL)
	await nap(1500)
	claim("echo.dropped", !chef.typed().some((t) => /Bonne cuisson/.test(t)) && s.ev("phrase", (x) => x.why === "echo of the last reply").length === 1, JSON.stringify(chef.typed()))
	// the window's time bound: no name, after FOLLOW_MS
	await nap(FOLLOW)
	s.say("Et le beurre ?")
	await nap(1500)
	claim("follow.after", !chef.typed().some((t) => /beurre/.test(t)), JSON.stringify(chef.typed()))
	// the window's count bound: after a named phrase, two unnamed ones go, the third does not
	s.say(`Chef, et le sel ? Retiens ${CANARY.routed}.`)
	await until(() => chef.typed().some((t) => /sel/.test(t)), 15000)
	await afterReading(4)
	s.say("Et le poivre ?")
	await until(() => chef.typed().some((t) => /poivre/.test(t)), 15000)
	await afterReading(5)
	s.say("Et l'huile ?")
	await until(() => chef.typed().some((t) => /huile/.test(t)), 15000)
	await afterReading(6)
	s.say("Et le vinaigre ?")
	await nap(1500)
	const ty = chef.typed()
	claim("follow.count", ty.some((t) => /poivre/.test(t)) && ty.some((t) => /huile/.test(t)) && !ty.some((t) => /vinaigre/.test(t)), JSON.stringify(ty))
	// the mute: every chunk the STT got while a sound played, and for the margin after it, was zeros - and only then
	const pcm = lines(s.P.pcm), played = lines(s.P.played)
	const zeroIn = (a, b) => pcm.filter((x) => x.at >= a && x.at <= b)
	let during = 0, duringBad = 0, margin = 0, marginBad = 0
	for (const p of played) {
		for (const x of zeroIn(p.first + 60, p.end)) { during++; if (!x.zero) duringBad++ }
		for (const x of zeroIn(p.end + 60, p.end + LIM.ECHO_MARGIN_MS - 80)) { margin++; if (!x.zero) marginBad++ }
	}
	const live = pcm.filter((x) => !x.zero).length
	claim("mute.during", played.length >= 6 && during > 20 && duringBad === 0 && live > 50, JSON.stringify({ played: played.length, during, duringBad, live }))
	claim("mute.margin", margin > 10 && marginBad === 0, JSON.stringify({ margin, marginBad }))
	// the hooks' cost, on the turn end (F11): measured, not a claim of a bound
	const hooks = lines(chef.keys + ".hooks").filter((h) => h.event === "Stop").map((h) => h.ms).sort((a, b) => a - b)
	claim("hook.cost", hooks.length >= 5 && hooks.every((h) => h < 2000), JSON.stringify(hooks))
	console.log(`MEASURE stop-hook ms (awaited, spooled): ${JSON.stringify(hooks)}; typed latency ms (fake STT, from the phrase handed over): ${JSON.stringify(s.ev("typed").map((x) => x.latency_ms))}; reply->first sound ms: ${JSON.stringify(s.ev("reply-sound").map((x) => x.from_hook_ms))}`)
})
// ── BUSY: a phrase while the chef works waits at most WAIT_MS, then is dropped and said; within it, typed after ────
if (want("busy")) await scenario("busy", async (s) => {
	const c1 = await s.chef({ busyAtStart: 1e9 })
	const t = Date.now()
	s.say("Chef, tu es là ?")
	await until(() => s.said().some((x) => /occupé/.test(x)), LIM.WAIT_MS + 8000)
	const took = Date.now() - t
	claim("fail.busy", s.said().includes("Chef est occupé, ta phrase n'est pas partie.") && !c1.typed().length && s.ev("sound", (x) => x.kind === "wait").length === 1 && took >= LIM.WAIT_MS && took < LIM.WAIT_MS + 4000, JSON.stringify({ took, typed: c1.typed(), said: s.said() }))
	await c1.close()
	await nap(500)
	const c2 = await s.chef({ busyAtStart: 2000 })
	s.say("Chef, tu es là ?")
	await until(() => c2.typed().length, 10000)
	claim("wait.then-typed", c2.typed()[0] === "[vocal] tu es là ?" && s.said().filter((x) => /occupé/.test(x)).length === 1, JSON.stringify({ typed: c2.typed(), said: s.said() }))
})

// ── DRAFT: somebody's words in the box are never typed into (wake rule 8), and the refusal is said ────────────────────
if (want("draft")) await scenario("draft", async (s) => {
	const c = await s.chef({ draft: "un brouillon à moi" })
	s.say("Chef, tu es là ?")
	await until(() => s.said().some((x) => /du texte/.test(x)), LIM.WAIT_MS + 8000)
	claim("fail.draft", s.said().includes("Il y a du texte dans la fenêtre de Chef, ta phrase n'est pas partie.") && readFileSync(c.keys, "utf8") === "", JSON.stringify({ said: s.said(), keys: readFileSync(c.keys, "utf8").length }))
})

// ── FAILURE: an API error or the usage limit (StopFailure), then the headset lost and back ───────────────────────────
if (want("failure")) await scenario("failure", async (s) => {
	const c = await s.chef({ script: [{ match: "quota", mode: "failure" }] })
	s.say("Chef, teste le quota.")
	await until(() => s.said().some((x) => /limite/.test(x)), 10000)
	claim("fail.stopfailure", c.typed().length === 1 && s.said().includes("Chef : limite d'usage atteinte."), JSON.stringify(s.said()))
	await nap(1500)
	const n0 = s.said().length
	writeFileSync(s.P.dev, JSON.stringify({ sources: ["pc-mic"], sinks: ["pc-speakers"] }))   // PipeWire fell back to the PC's own devices
	await until(() => s.ev("headset", (x) => x.present === false).length, 3000)
	s.say("Chef, pendant la coupure.")
	await nap(1500)
	const quiet = s.said().length === n0 && !c.typed().some((t) => /coupure/.test(t))
	writeFileSync(s.P.dev, JSON.stringify({ sources: ["fake-headset-mic", "pc-mic"], sinks: ["fake-headset", "pc-speakers"] }))
	await until(() => s.said().some((x) => /casque/.test(x)), 3000)
	await nap(LIM.ECHO_MARGIN_MS + 500)
	s.say("Chef, après la coupure.")
	await until(() => c.typed().some((t) => /après/.test(t)), 10000)
	// "est perdu" is the property: the phrase heard during the loss is never typed, not even after the return (round 4's hold
	// alone would type it then; the bench mutant `headset.lost` was green against this claim without this line, 12-02 20h35)
	const lostStaysLost = !c.typed().some((t) => /pendant/.test(t))   // "après la coupure" has "coupure" too
	claim("headset.lost", quiet && lostStaysLost && s.said().includes("Le casque a été coupé. Ce qui a été dit pendant est perdu.") && c.typed().some((t) => /après/.test(t)), JSON.stringify({ quiet, lostStaysLost, said: s.said().slice(n0), typed: c.typed() }))
})

// ── NOTIFY: a permission dialog in the chef's window is said ────────────────────────────────────────────────────────
if (want("notify")) await scenario("notify", async (s) => {
	await s.chef({ script: [{ match: "permission", mode: "notify" }] })
	s.say("Chef, demande une permission.")
	await until(() => s.said().some((x) => /attend une réponse/.test(x)), 10000)
	claim("fail.notification", s.said().includes("Chef attend une réponse à l'écran."), JSON.stringify(s.said()))
})

// ── OTHER: a turn whose last real prompt is not the phrase typed is not read - its wait ends when the turn does, said;
// a turn that never ends: AWAIT_MS, the last resort, said ────────────────────────────────────────────────────────────
if (want("other")) await scenario("other", async (s) => {
	const c = await s.chef({ script: [{ match: "clavier", mode: "otherFirst", reply: "Réponse au message tapé au clavier." }] })
	s.say("Chef, test clavier.")
	await until(() => c.typed().length, 10000)
	await until(() => s.said().some((x) => /a fini sans répondre/.test(x)), 8000)
	claim("stop.other-prompt", c.typed().length === 1 && !s.said().some((x) => /tapé au clavier/.test(x)) && s.ev("stop", (x) => x.read === false).length >= 1 &&
		s.said().includes("Chef a fini sans répondre à ta phrase."), JSON.stringify(s.said()))
	await c.close()
	await nap(500)
	const c2 = await s.chef({ script: [{ match: "silence", busyMs: 1e9 }] })
	s.say("Chef, test du silence.")
	await until(() => c2.typed().length, 10000)
	await until(() => s.said().some((x) => /n'a pas répondu/.test(x)), LIM.AWAIT_MS + 8000)
	claim("fail.noreply", s.said().includes("Chef n'a pas répondu."), JSON.stringify(s.said()))
})

// ── QUEUE (B1, review 1 + the leader's real-session e2e): a phrase said during the previous one's turn - BOTH replies read ─
if (want("queue")) await scenario("queue", async (s) => {
	const RA = "Pour les pâtes : dix minutes.", RB = "Pour le riz : douze minutes."
	const c = await s.chef({ script: [{ match: "pâtes", reply: RA, busyMs: 1800 }, { match: "riz", reply: RB }] })
	s.say("Chef, combien de temps pour les pâtes ?")
	await until(() => c.typed().length >= 1 && s.ev("typed").length >= 1, 15000)
	s.say("Chef, et pour le riz ?")                       // the chef is working on the first one
	await until(() => s.said().includes(forTheEar(RB)), 15000)
	await nap(500)
	const said = s.said(), ia = said.indexOf(forTheEar(RA)), ib = said.indexOf(forTheEar(RB))
	const order = s.events.filter((e) => e.ev === "typed" || e.ev === "waiting" || (e.ev === "stop" && e.read)).map((e) => e.ev === "stop" ? "read" : e.ev)
	const firstRead = order.indexOf("read"), secondTyped = order.indexOf("typed", order.indexOf("typed") + 1)
	// the positive control: the second phrase really waited DURING the first one's turn
	claim("queue.both-read", ia >= 0 && ib > ia && JSON.stringify(c.typed()) === JSON.stringify(["[vocal] combien de temps pour les pâtes ?", "[vocal] et pour le riz ?"]) &&
		order.slice(0, firstRead).includes("waiting") && secondTyped > firstRead && !said.some((t) => /n'a pas répondu/.test(t)), JSON.stringify({ said, typed: c.typed(), order }))
})

// ── IDLE (V2-1, review 2): a turn ended with NO Stop (Esc) - its wait ends in seconds, said; the phrase behind it typed ──
if (want("idle")) await scenario("idle", async (s) => {
	const R = "Un tour de moulin."
	const c = await s.chef({ script: [{ match: "minuteur", mode: "interrupt", busyMs: 1500 }, { match: "poivre", reply: R }] })
	s.say("Chef, mets un minuteur de dix minutes.")
	await until(() => c.typed().length >= 1 && s.ev("typed").length >= 1, 15000)
	s.say("Chef, et le poivre ?")                          // its turn running: this one waits
	await until(() => s.said().includes(forTheEar(R)), 15000)
	await nap(300)
	const said = s.said(), ENDED = "Chef a fini sans répondre à ta phrase.", ie = said.indexOf(ENDED), ir = said.indexOf(forTheEar(R))
	const order = s.events.filter((e) => e.ev === "waiting" || e.ev === "wait-ended" || e.ev === "typed").map((e) => e.ev)
	// the positive control: the second phrase really waited while the first turn ran, and was typed only after its wait ended
	claim("wait.ends-idle", ie >= 0 && ir > ie && said.filter((t) => t === ENDED).length === 1 && JSON.stringify(c.typed()) === JSON.stringify(["[vocal] mets un minuteur de dix minutes.", "[vocal] et le poivre ?"]) &&
		order.indexOf("waiting") < order.indexOf("wait-ended") && order.lastIndexOf("typed") > order.indexOf("wait-ended") && !said.some((t) => /occupé|n'a pas répondu/.test(t)),
		JSON.stringify({ said, typed: c.typed(), order }))
})

// ── WHOLE (V2-2, review 2): a first reply in two parts, a phrase waiting - the reading whole, « Oui. » to its parts ──────
if (want("whole")) await scenario("whole", async (s) => {
	const RA = Array.from({ length: 6 }, (_, i) => `Étape ${i + 1} : fais revenir les oignons doucement dans le beurre, sans les colorer, pendant cinq bonnes minutes.`).join(" ")
	const RB = "Pour le riz : douze minutes.", PA = parts(forTheEar(RA))
	const c = await s.chef({ script: [{ match: "sauce", reply: RA, busyMs: 1500 }, { match: "riz", reply: RB }] })
	s.say("Chef, la recette de la sauce ?")
	await until(() => c.typed().length >= 1 && s.ev("typed").length >= 1, 15000)
	s.say("Chef, et pour le riz ?")
	await until(() => s.ev("read-end", (e) => e.part === 0 && e.more).length, 15000)
	await nap(LIM.ECHO_MARGIN_MS + 200)
	s.say("Oui.")                                           // the owner answers reply 1's « Je continue ? »
	await until(() => s.said().includes(forTheEar(RB)), 15000)
	await nap(300)
	const said = s.said(), i1 = said.indexOf(`${PA[0]} Je continue ?`), i2 = said.findIndex((t) => t.startsWith(PA[1].slice(0, 40))), ib = said.indexOf(forTheEar(RB))
	const order = s.events.filter((e) => e.ev === "typed" || e.ev === "reading-end").map((e) => e.ev)
	claim("queue.whole", PA.length === 2 && i1 >= 0 && i2 > i1 && ib > i2 && JSON.stringify(c.typed()) === JSON.stringify(["[vocal] la recette de la sauce ?", "[vocal] et pour le riz ?"]) &&
		order.indexOf("typed", 1) > order.indexOf("reading-end"), JSON.stringify({ said: said.map((t) => t.slice(0, 50)), typed: c.typed(), order }))
})

// ── WINDOW (S3, review 1): the binding's guards, each with the real typist at a real window ──────────────────────────
if (want("window")) await scenario("window", async (s) => {
	// the registration names ANOTHER window than the one whose foreground process is the session: nothing typed, said
	const c1 = await s.chef({ hookEnv: { KITTY_WINDOW_ID: String(bench.id) } })
	s.say("Chef, tu es là ?")
	await until(() => s.said().some((x) => /fenêtre de Chef/.test(x)), 10000)
	await nap(500)
	claim("window.other", s.said().includes("Je ne trouve pas la fenêtre de Chef, ta phrase n'est pas partie.") && readFileSync(c1.keys, "utf8") === "" && !c1.typed().length,
		JSON.stringify({ said: s.said(), keys: readFileSync(c1.keys, "utf8").length, typed: c1.typed() }))
	await c1.close()
	await nap(500)
	// a reused pid: the order's start tick is not the process's - the typist types into nobody (the listener's own registry
	// check hides this from voice.mjs, so the typist is called directly); the SAME order with the right tick types: the control
	const c2 = await s.chef()
	const start = JSON.parse(readFileSync(join(s.vrt, "reg", `${c2.pid}.json`), "utf8")).start
	const typist = (st) => { const r = spawnSync(process.execPath, [join(DIR, "typist.mjs")], { input: JSON.stringify({ pid: c2.pid, start: st, text: "[vocal] essai du pid repris" }), encoding: "utf8", env: s.env, timeout: 30000 }); try { return JSON.parse(r.stdout.trim().split("\n").pop()) } catch { return { none: r.stdout } } }
	const wrong = typist(start + 1)
	await nap(800)
	const keysWrong = readFileSync(c2.keys, "utf8")
	const right = typist(start)
	await until(() => c2.typed().length, 5000)
	claim("typist.reused-pid", wrong.refused === true && wrong.why === "gone" && keysWrong === "" && right.taken === true && c2.typed()[0] === "[vocal] essai du pid repris",
		JSON.stringify({ wrong, keysWrong: keysWrong.length, right, typed: c2.typed() }))
})

// ── NO CHEF: Whisper's error, a phrase too long, nobody registered, the STT dying ──────────────────────────────────
if (want("nochef")) await scenario("nochef", async (s) => {
	s.say({ type: "error", why: "RuntimeError" })
	await until(() => s.said().some((x) => /compris/.test(x)), 5000)
	claim("fail.whisper", s.said().includes("Je n'ai pas compris."), JSON.stringify(s.said()))
	s.say(`Chef, ${"a".repeat(900)}`)
	await until(() => s.said().some((x) => /trop longue/.test(x)), 5000)
	claim("fail.toolong", s.said().includes("Phrase trop longue, elle n'est pas partie."), JSON.stringify(s.said()))
	await nap(LIM.ECHO_MARGIN_MS + 300)
	s.say("Chef, tu es là ?")
	await until(() => s.said().some((x) => /pas là/.test(x)), 5000)
	claim("fail.absent", s.said().includes("Chef n'est pas là, ta phrase n'est pas partie."), JSON.stringify(s.said()))
	await nap(LIM.ECHO_MARGIN_MS + 300)
	s.say({ type: "die" })
	await until(() => s.exitCode !== null, 20000)
	claim("fail.stt-died", s.said().includes("La reconnaissance vocale s'est arrêtée.") && s.exitCode === 1, JSON.stringify({ said: s.said(), code: s.exitCode }))
})

clearInterval(argvScan)
if (want("talk")) {
	// privacy (F13): the canaries, scanned once every listener has stopped - the dropped one nowhere at all, the routed one
	// only where the design puts it (the chef's transcript and keyboard) and in the test's own microphone stand-in
	const dir = join(ROOT, "talk")
	const found = { dropped: [], routed: [] }
	const allowRouted = (p) => /\/(ctl\.jsonl|tx-\d+\.jsonl|keys-\d+(\.times)?)$/.test(p)
	const files = []
	const walk = (d, depth = 0) => { let n = []; try { n = readdirSync(d, { withFileTypes: true }) } catch { return } for (const e of n) { const p = join(d, e.name); if (e.isDirectory()) { if (depth < 6 && e.name !== "node_modules") walk(p, depth + 1) } else if (e.isFile()) files.push(p) } }
	walk(dir); walk(join(homedir(), ".cache", "claude-toolbox-voice")); walk(DIR)
	try { for (const e of readdirSync(tmpdir(), { withFileTypes: true })) if (e.isFile()) files.push(join(tmpdir(), e.name)) } catch {}
	for (const p of files) {
		let st
		try { st = statSync(p) } catch { continue }
		if (st.mtimeMs < T0 || st.size > 20e6) continue
		let raw = ""
		try { raw = readFileSync(p, "utf8") } catch { continue }
		if (raw.includes(CANARY.dropped) && !/ctl\.jsonl$/.test(p)) found.dropped.push(p)
		if (raw.includes(CANARY.routed) && !allowRouted(p)) found.routed.push(p)
	}
	// the listener's stderr is what journald keeps on disk
	const stderrHas = (w) => !talkCtx || talkCtx.stderr.includes(w)
	claim("privacy.dropped", !found.dropped.length && !stderrHas(CANARY.dropped) && inArgv.dropped === 0, JSON.stringify({ files: found.dropped, stderr: stderrHas(CANARY.dropped), argv: inArgv.dropped }))
	claim("privacy.routed", !found.routed.length && !stderrHas(CANARY.routed) && inArgv.routed === 0, JSON.stringify({ files: found.routed, stderr: stderrHas(CANARY.routed), argv: inArgv.routed }))
}
const failed = results.filter((r) => !r.ok).length
console.log(failed ? `${failed} FAILED of ${results.length}` : `all ${results.length} passed`)
process.exit(failed ? 1 : 0)
