# Claude Toolbox — tools for a hub-and-spoke team of Claude Code agents, starting with its message bus

**The name.** Until 2026-11-21 this project was called claude-comm, after its message bus. It is now a toolbox: the bus,
and the tools around it that launch, close, relay and restart agents, read context and usage, and hold shared
resources. Only what names the project changed: titles, header comments, the skill's description, the boot's first
line, the installer's result lines and the version notices. **`claude-comm` stays in every name a session or a tool
reads**: `.comm/`, the `claude-comm` skill, `CLAUDE_COMM_*`, `$XDG_RUNTIME_DIR/claude-comm/` (else
`/tmp/claude-comm-<uid>/`), `~/.config/claude-comm/`, the `[claude-comm]` tag of every bell and bus message, and for now
this repository's name. The projects already running it read
those names, so renaming them would break those projects. An independent project, not made by Anthropic.

**In plain words:** when several AI coding assistants (Claude Code sessions) work on one project, each in its own
folder, this lets them pass notes to each other - a lead assistant hands out work, the others report back - without a
person copying messages between windows. Every note points at a file; the file holds the work. Free to read, use and
adapt under the [MIT licence](LICENSE). Trying it needs Linux, Node.js and Claude Code: see [Install](#install). A team of Codex
windows works on the same bus, with tools of its own: [`codex/README.md`](codex/README.md).

**The problem it removes:** the owner is the message bus. A correction found mid-round waits for the
round to end; an expert that finishes or blocks is invisible until you look at that split.

**The one rule everything follows from:** *the file is the artifact, the message is only a doorbell.*

**Where the reasoning lives:** this file is the design. **[`FINDINGS.md`](FINDINGS.md) is why** — every guard
in `bin/comm.mjs` that replaced a measured defect carries a one-line *"what breaks if you remove this"* and a
`FINDINGS.md#anchor`. Read it before simplifying anything in the bus. Those pointers are gated (**A27**): a
dangling one is worse than none, because it reads as *"the reasoning is recorded elsewhere"* when it is gone.

---

## Why a message may only ever carry a POINTER

This was measured, not assumed.

A message carrying raw **content** — *"the protocol is active, reply X"* — is **refused by the receiving
agent as a prompt injection.** It is right to refuse: it cannot tell a leader from an attacker.

The same message as a **pointer** — *"a correction landed in `docs/REVIEW.md`, re-read it"* — is acted on,
because the agent then reads its own trusted file with its own tools.

So `comm send` **requires `--ref`** and there is no `--body`. The substance stays in the versioned file;
the bus only rings the bell. This also keeps authorship clean: a round stays a claim about what *that
expert* verified, not something text injected into their session blurred.

## Transport

| | mechanism | delivers when |
| --- | --- | --- |
| **running agent** | `Stop` hook returns `{decision:"block", reason:<nudge>}` | end of its current **turn** |
| **stopped / crashed agent** | `SessionStart` hook drains the same inbox | next time you launch it |

A continuation (`stop_hook_active`) may block again, `STOP_CHAIN` = 3 times at most, counted per session: mail that
arrives while an agent answers a notice is delivered in the same turn end, and a drain that fails cannot loop (A65,
`FINDINGS.md#stop-continuation`). **Every hook path exits 0 on any internal error** — a broken bus must never break a
session.

**An idle agent is rung, never delivered to.** When mail waits for someone else, a `Stop` hook spawns
`bin/wake.mjs`, and so does the hook after a Bash call (any tool where a relay `at` is set) when it finds another agent's message no hook has looked at (`.comm/wake/looked`,
`FINDINGS.md#looked-mark`). `wake` types a doorbell into that agent's window so it takes a turn — never into a running
turn (A62), never onto anybody's words (A98), one typist at a window, and it proves the text left the box (A111-A113). A ring
refused, or killed with its hook, leaves one `--until-rung` looking again; if the refusal lasts, the owner is told (A114). **Opt-in fresh restart** (A63): with `"freshRestart": ["scribe", "web"]` in `.comm/config.json`, `wake`
first types `/clear` into an agent that is idle, whose last API call is over 60 min old (the cache has expired) and
whose context is at least 300 000 tokens — never a leader, never while a letter from `relay.mjs` waits in its inbox (its
relay did not happen, so its handoff is not proved) or that inbox cannot be read, and a clear counts only when the session
registry names a new transcript. Every ring, whoever caused it, is appended to `.comm/wake/rings.jsonl`. `FINDINGS.md#fresh-restart`.

⭐ **An agent's identity comes from its hook stub's location, never from the session's cwd.** The stub is
installed one per agent at `<agentRoot>/.claude/comm-hook.mjs` and passes that path to the bus. This was a
measured defect, and the worst one found so far: the Stop payload's `cwd` follows the **Bash tool's**
working directory, so a leader running `cd web-app && git log` — the most ordinary thing a reviewing leader
does — ended that turn identified as the *expert*, and its hook drained the expert's inbox. The brief was
announced into the leader's context, moved to `delivered/`, and logged as a normal delivery. The expert
never saw it, `comm sent` said `✓ delivered`, and nothing afterwards could tell it from a real delivery.
Gated by **A13**.

⚠️ **But a directory is not always an agent, and the hub is where that breaks.** A hub-and-spoke owner
parallelises *in the hub's own tree* — classifiers, an adversarial reviewer, the leader, all launched in the
same folder. Identity-from-directory then means **N sessions, one name, one inbox**, and whichever ends a
turn first drains it. Measured with real sessions: a classifier consumed the expert's round report, the log
recorded a clean `via=hook` delivery, and the leader would never have learned the round landed.

So a session may **declare** who it is, and the declaration wins:

```bash
CLAUDE_COMM_AGENT=leader claude    # this session is the leader — mail is for it
CLAUDE_COMM_AGENT=none   claude    # not on the bus: receives nothing, drains nothing
claude                             # unset → falls back to the directory
```

An unknown name means *not on the bus* rather than *guess* — the unsafe case is the one that must be loud.
`comm who` reports when several live sessions resolve to one agent, because that condition used to be
invisible right up until mail went missing. Gated by **A17**. A `claude --bare` (or one under the
`CLAUDE_CODE_SIMPLE` it sets) runs no hook, so no mail reaches it: it is never one of them, nor an off-bus declaration under a `CLAUDE_COMM_AGENT` it inherited, and
`who --all` lists it `off bus (--bare)` (work's 88, **A133**, `FINDINGS.md#bare`).

### Three questions, never one variable

`CLAUDE_COMM_AGENT` is a **postal address**, not a job title. Keep these apart:

1. *Does this session receive mail?* → the bus
2. *As whom?* → the bus (`CLAUDE_COMM_AGENT`)
3. *What does it do, and may it write here?* → **the project. Never the bus.**

Overloading (2) to answer (3) is tempting because the variable is already there. The price is measured: a
declared name that **collides with a real agent name silently puts that session ON the bus**, where it drains
that agent's mail — `curator` leaves the inbox at 1, `app` takes it to 0. `none` is safe only by accident,
because the word resembles no agent; `leader` would not be.

This arrived from the field. The vega leader's staging hook refuses to commit an agent's output while that
agent is running, and read `CLAUDE_COMM_AGENT` to decide — but four of its roles all declare `none`, so the
hook could count off-bus sessions and never tell them apart. It blocked correct commits until `--no-verify`
had been typed five times in 36 commits, *each time justified in the message* — which is the shape a guard
wears while it erodes. The fix was a separate `vega_ROLE`, and that separation is the recommendation here:
a variable that structurally cannot become an address.

In their words, extending the rule that `who --all` came from: **"off bus" is a property of the MAIL — not of
the PRESENCE, and not of the ROLE.**

⚠️ **Known limit, stated plainly:** delivery is at a **turn boundary**, not an interrupt. An agent deep in a
20-minute turn gets the nudge when that turn ends. This takes you from *"waits for the round"* to *"waits for
the turn"* — most of the win, no terminal configuration. A true mid-turn interrupt needs a terminal
transport (kitty `send-text` over a socket); that is deliberately not built here.

## Install

```bash
cd /path/to/your-project
node /path/to/claude-comm/bin/comm.mjs init      # auto-discovers git repos as agents
node /path/to/claude-comm/install.mjs .          # writes hooks into every agent
node /path/to/claude-comm/install.mjs . --check  # gate: fails on drift, or on an agent folder that is not this project's; writes nothing
```

Hooks land in each repo's `.claude/settings.json` (existing keys and unrelated hooks preserved;
`settings.local.json` is never touched). `.comm/` is added to `.gitignore` — it is live state.
The project's path is written into its files by its REAL path (a root reached through a symlink is resolved), so `--check`
gives the same answer whichever spelling of the root it is given (`FINDINGS.md#root-spelling`).

⚠️ Hooks are read at session start, so **an already-running agent picks them up on its next launch.**

## Use

```bash
node .comm/bin/comm.mjs who                     # roster · who is actually running · pending counts
node .comm/bin/comm.mjs send <agent> --ref <f>  # ring the bell            [--note ...] [--kind ...]
node .comm/bin/comm.mjs inbox [<agent>]         # what is waiting
node .comm/bin/comm.mjs log                     # delivery audit trail
```

🔴 **Write the long form in anything an agent will read, and never `comm <subcommand>` on its own.**
`comm` is already a POSIX coreutils binary. Outside an interactive shell — which is every tool call an
agent makes — `comm inbox` does not fail as this bus:

```
error: the following required arguments were not provided:  <FILE2>
Usage: comm [OPTION]... FILE1 FILE2
```

**That is indistinguishable from a broken bus**, and an agent has no way to tell which program answered it.
Reported from the field 2026-09-07 by a leader who had already worked it out and applied the long form.
A shell alias is a convenience for a HUMAN at a prompt; it is not a thing to document for an agent.

`--kind` is `nudge` (a correction/brief landed) · `done` (round finished) · `blocked` (needs a ruling) ·
`fyi`. It defaults to `nudge` from the leader and `done` from an expert.

`comm who` reads `/proc` rather than a registry: **a registry says what was launched, `/proc` says what is
alive**, and those differ exactly when it matters. `send` tells you which one you got, so a message to a
dead expert is never mistaken for a delivered one.

**The watch** (`bin/watch.mjs`). A leader with nothing to do runs `node .comm/bin/watch.mjs` as a background command of its session; it ends at
its first cause, and its exit, with ONE line, is what wakes the session. **Start it again after each wake.** One wake says everything true and not
yet said, up to ten causes: the first in full, then ` (+N more: <kind> <name>, ...)` (more than ten: `K more at the next start`; only what the line
names is marked as said), then the note; `.comm/watch/log.jsonl` holds each cause with its key. Each cause has a **pace**: said again after
`repeatMin` (mail, a task, memory, a whole source that cannot be read), after 2 h (a dialog, one item of a source that cannot be read), or never
while the same thing stays true (a letter, a usage threshold, a window reset, and an agent not running: once for each open request and each death). What stopped being true is forgotten 10 minutes later, at every pass, so its next time is said
(not for the pace of `repeatMin`, which ends by itself; an agent seen running again loses its NOT RUNNING at once, so **an agent that is opened and dies again and again wakes the leader at each death**).
A death no watch saw alive is a new death too: a NOT RUNNING is said again when the agent has started since it was said (its `start` row in `.comm/handoff/<agent>.log`, which the SessionStart hook writes); **an agent with no `start` row the watch can read is said again after 12 h**.
While it is off with its request open the record stays, however short the watches and long the time with none.
The 10 minutes count only while every item of the record's source is read: one folder that stays broken for hours holds the records of the others, for up to 2 h. What was said, in the last 12 hours, to a session that is gone
since is said again by the next session's watch, whatever its pace - except a usage window reset, which is not. A relay types `/clear` in the same process: nothing is said again
to the fresh context, except the NOT RUNNING of the last 12 hours: the watch already running reads the session at every pass and tells the fresh context, once.
Watches that each live under 3 minutes, more than 5 minutes apart, never say that an agent is not running. **The watch does not judge an idle agent**: an agent that has been idle or in `shell` for hours, with a request open, is nothing to say; it judges only
a dialog nobody answered, an agent that is not running and an agent whose turn cannot be read. **Two sessions of one agent are read as one:** a dialog is said from the hour of the OLDEST session that waits, and while one of them is `busy` a dialog in the other is not said, and after a turn of more than 10 minutes it is said again.
It reads `comm who --json` (each agent's `turns`: the runtime's own `status` and since when) and its other sources as data, and **a source, or one
item of it (a letters folder, a dead link, one agent's requests or turn), that cannot be read on two passes in a row is a cause of its own** (exit 4; the
rest goes on, and a line then ends with `[not read: <source> (<code>)]`), never a silence; an item is said again after 2 h, a whole source after `repeatMin`.
Exit 0 a cause, 1 an internal error, 3 the keep-alive, 4 an unreadable source or a setting gone bad during the watch, **5 the session above it is
gone** (nothing is marked as said, and a new session's watch may take its file), 2 a bad call or setting at the start, 128+n a signal. One watch per
agent (the second of the same session is told its exit will wake it); a session started by another session is refused. **Boot** (not shipped: this repo's leader reads it) says, for a tree whose config has a `"watch"`, whether the leader's watch lives (`watch` row: a due dated task, a row of the tasks file that cannot be read, a lock, a tasks file or a config it cannot read, or a `"watch"` that cannot start WARN; a `field:` row only mentions it, never warns). Settings in
`.comm/config.json` `"watch"`, read again at every pass; a key absent is that source off, and a project with none gets this example from the tool:

```json
"watch": {"stuckMin": 20, "unreadMin": 10, "memoryMb": 2500, "keepAliveS": 3300}
```

| key | what it ends the watch for |
| --- | --- |
| `unreadMin` | minutes: your mail unread that long, one cause per mail |
| `letters` | folders (from the project root, or absolute; needs `unreadMin`; **the leader's watch only**): each file of them, not a dot file, older than `unreadMin`, said once (key: path + mtime); a folder inside one is not read, and what was over 24 h old when a folder was first seen is taken as known. A letter already answered is not said: in a folder named `in` or `out`, one whose exact file name stands in an `Answers:` header (front matter at the first byte) of a newer file of the folder `out` or `in` beside it. Otherwise the watch cannot tell a letter read from one unread: one read and not answered can cost one wake, and one more to each new session (what was said in the last 12 hours is said again, and that counts anew each time). **Move a letter out of the folder once it is dealt with** |
| `tasks` | a path from the project root (**the leader's watch only**) to rows `YYYY-MM-DD HH:MM<tab>task<tab>source` whose hour has come; a row of another form is named by its line |
| `stuckMin` | minutes; it turns the agents' source on: an agent stopped on a dialog that long (DIALOG, with a request open or not), an agent whose turn cannot be read for 3 minutes with a request open, an agent not running for 3 minutes with a request open (NOT RUNNING: it says since when it was seen not running, and since when the request is open). **Needs a valid `"teams"`.** An agent that is idle or in `shell` is not judged, whatever it has been for. `"leave": {"<agent>": "YYYY-MM-DD"}` spares one until the midnight that begins that day |
| `memoryMb` | MB: available memory under it (every watch) |
| `keepAliveS` | seconds: that long with nothing to say (exit 3) |
| `repeatMin` | minutes: the pace of mail, a task, memory and a whole source that cannot be read (default 30) |
| `note` | free text printed after the cause |

The usage thresholds are the existing `"usage"` ones (passed, said once per window; or the window reset after a pass over it, judged by the clock).
A reading over 30 minutes old is no cause and every line then ends with `[usage reading N min old]`; over 2 hours old while an agent works, it is an
unreadable source. Its exit resumes the session's turn, so it also cancels a relay or a close that is being armed at that moment (`sinceArming`, `bin/wake.mjs`).

## Topology is enforced, not documented

Every message must have the leader at one end, or join two agents a declared team links (below). Any other peer-to-peer send is **refused with an error**, not
silently rerouted — a silent reroute would let two experts coordinate off-board, which is the divergence a
hub exists to prevent.

```
$ comm send sable-carrier --from sable-seller --ref docs/REVIEW.md
Error: hub-enforced: 'sable-seller' may not message 'sable-carrier' directly.
```

**A project can declare teams** (since `2026-11-08.2`, `FINDINGS.md#teams`): `"teams": {"<chief>": ["<expert>", ...]}` in
`.comm/config.json`. A chief and its experts, the chiefs among themselves and the experts of one team then write to each other
directly, with no end date. It is a declaration, so it still cannot be a side channel: an
agent's name comes from the config, all of it is in `comm log`, and one fault in it makes it no team at all. A leader's or a chief's `nudge` opens
a request, the expert's `done` to it closes it: `send @asker` is the one who waits, else its only chief, else the leader, and it refuses when several
wait rather than guess. A send to the leader still goes to the leader, with a warning: never rerouted.

**What runs under a declaration** (since `2026-11-08.3`, `FINDINGS.md#teams-b`). With `teams`, only the leader or a chief of an agent launches it, proved from the
session's own process, and a first turn opens a request. `close.mjs --agent <x>`: the same two close a window `launch.mjs` opened, at rest, verified gone, by name in its record. `"caps"` refuses
a launch past `working`, `windows` or `availableMb`, with the numbers. An agent whose `"program"` is `"codex"` is never opened, rung or relayed by these tools, which say "not supported yet": its window is opened and closed by `codex/open.sh` and `codex/close.sh`, and a bridge gives it its mail between two turns (`codex/README.md`). A `send` to it may still print that `"reopen"` opens it: `reopen.mjs` then refuses, and the mail waits for its window. `"reopen"` opens a closed agent when mail that asks reaches it, from the sender's hook, once, minimized, inside the caps, and a refusal
tells the owner and the leader; its `"gatherMs"` waits until the oldest such mail has that age, so a burst is one opening, a systemd `--user` timer
ending it, and a kind in `"now"` (default `["blocked"]`) opens at once (since `2026-11-29.2`, work's 115, `FINDINGS.md#reopen-gather`). With no live socket
carried, it opens in the kitty that STARTED first and is not a test bench (a kitty whose own environment holds `CLAUDE_COMM_BENCH=1`), never the first
socket listed; with only a bench alive it opens none and says so (unreleased, `FINDINGS.md#private-bench`). `team.mjs --board`: by chief, each member's state, open requests, `done` and `blocked` since your last look, pointers only.
`team.mjs --withdraw <x>` (`FINDINGS.md#withdraw`): the caller's own request on `x` goes - the caller is its session, another's request cannot be named -
recorded in `.comm/withdrawn.jsonl`, not in the delivery log; a launch over a chief, and a close refused for another's request, print it.

**Under a usage threshold** (since `2026-11-09.1`, `FINDINGS.md#usage-gate`). A reopening is refused at the agent's threshold in `"usage"`, or with no reading under 30 min old (since `2026-11-29.1` its age is its last answer's, not its status bar's: `FINDINGS.md#usage-stale`), and only the leader hears it, once per window of usage. `"usage": {"refuse": true}` holds an ordinary launch to the same, with no flag past it; a threshold alone stays advice.

## Refs resolve for the READER, not the writer

A ref is written relative to the **subject** repo — whichever end is not the leader — because that is what
both sides mean by `docs/REVIEW.md`. It is then re-expressed for whoever receives it:

| | sender writes | recipient is shown |
| --- | --- | --- |
| leader → `web-app` | `docs/REVIEW.md` | `docs/REVIEW.md` |
| `web-app` → leader | `docs/REVIEW.md` | `web-app/docs/REVIEW.md` |

⭐ **This was a measured defect, not a nicety.** An expert sent `docs/REVIEW.md` to a leader whose cwd is the
project root — where a `docs/` directory also exists. The leader would have opened a real, wrong file and
never known. *A pointer that silently resolves to the wrong file is worse than one that errors.*

## The gates

```bash
node test/selftest.mjs              # stands up a scratch project, installs real hooks, runs real sessions
node test/selftest.mjs --prove-red  # removes ONLY the hook — the signal must vanish
node test/selftest-codex.mjs --local  # half a second, no Codex: the test's own judge, and its table of broken trees
node test/selftest-codex.mjs       # the same question for a Codex window: a real Codex, a stand-in model, no login, no usage
node test/selftest-codex.mjs --prove-red  # removes ONLY the bridge — the letter must stay in its box
node test/attack.mjs                # the adversarial arms (it prints their count); aborts on regression
node test/latency.mjs <log.jsonl>   # re-derive the delivery-latency table from a log
```

**The suite needs Rust for the arms on the program in front of the tool-call hook** (`hook/`): run `node hook/build.mjs` first
(cargo, no dependency, offline). Without the program those arms are red by name, never skipped.

**Every one of the 19 has been demonstrated to go RED** by restoring the defect it guards in the bus with
the gate left byte-identical. That is not decoration: A10 spent a session asserting
`after === 0 || after === before`, which is true for every reachable value — *a gate that cannot fail is
worse than no gate, because the method rests on it.*

`attack.mjs` exists because what a nudge injects is attacker-influenced text landing in another agent's
context. **Every one of its cases found a real defect on first run:**

| | what it found |
| --- | --- |
| note cap | a 50 000-char `--note` injected **12 614 tokens** — most of a leader's entire orientation budget, from one message |
| note flattening | a note could forge `[SYSTEM]`-style framing *inside* the nudge; newlines and control chars are now stripped |
| batch cap | 40 pending messages rendered at once, unbounded |
| quarantine | a corrupt message file was silently skipped and stayed in the inbox forever, invisible to every command |
| sender identity | `--from` was free text — any expert could sign as any agent. It is now derived from cwd |
| ref confinement | `--ref ../../../../etc/shadow` was accepted |
| render-before-drain | mail was deleted *before* the nudge was built, so a render failure lost it while the audit log claimed delivery |
| cwd identity | a leader that `cd`s into an expert's repo drained that expert's inbox — four diagnostics reported success |
| valueless flags | `dismiss --force leader` cleared the operator's **own** inbox, by following the tool's own advice |
| audit surfaces | `comm log` and `comm sent` rendered a forged ref raw — the two commands the *leader* reads |

⚠️ **The cautionary one is A8.** Its first version asserted *"the hostile string must not appear"* and
reported HIGH forever — but that property is **wrong**: the recipient legitimately needs to see what a
sender wrote. The real property is structural — *can the note escape its quoted line?* Measuring the wrong
thing produced a confident, plausible, wrong result. A7 likewise failed as an **over-correction**: the first
fix refused `../COORDINATION.md`, which is legitimate. *A safety check that refuses real usage is a defect
too — it is how a check gets disabled wholesale a week later.*

## Known limits, stated rather than discovered

- **Turn-boundary delivery, not interrupt** (above).
- **The doorbell, the fresh restart and the relay type into the human's input line**, because Claude Code offers a
  process no other way in. The screen is read first and text that is not the bus's is never typed into (A98), one typist
  at a time, and the bus's own text never stays there (A111-A114, `FINDINGS.md#left-in-the-box`). Claude Code shows
  only the last lines of a long input in a short window, with no mark: a box of 3 lines or more may hide its start, so
  the bus brings it into view (Ctrl+A) before an Enter - the terminal's cursor on the box's first cell is the proof, on
  the alternate screen - and erases a line only after reading it as its own, never with more presses unseen than its own
  lines in view; a box that does not answer ends the ring (A125, A126, `FINDINGS.md#hidden-head`). A key landing in the milliseconds between a read and a key is the limit that
  cannot be closed from outside the terminal.
- **`comm who` is Linux-only** — it reads `/proc`. Elsewhere it degrades to "not running" for everyone,
  which is safe but useless; `send` still queues correctly.
- **Identity is not a security boundary.** Every agent runs as the same Unix user, so cwd-derived identity
  prevents *accidents and confusion*, not a determined local attacker. There is nothing to defend against
  here that the user could not already do directly.

`selftest.mjs` stands up a scratch project, installs the real hooks, and runs real `claude -p` sessions. It
asks **two** questions and gates only one of them:

| | question | determinism | role |
| --- | --- | --- | --- |
| **transport** | did the hook fire at the turn boundary, drain the right mail, and log it `via=hook`? | deterministic | **the gate** |
| **behaviour** | did the agent then read the file it was pointed at? | not deterministic | reported, never gated |

⭐ **Gating the second one is what made this test flaky (~1 run in 6 red for nothing), and the split is not a
workaround — it follows from the design.** Pointer-not-content exists so the agent stays free to read the
file or not; *a gate demanding obedience measures precisely what this bus refuses to guarantee.* Measured
after the rewrite: **6 runs, transport green 6/6, behaviour 3 read / 3 did not** — every one of those three
would have been a red run before. A gate that reddens at random trains you to re-run it until it agrees
with you, which is worse than no gate, and it makes a green run weak evidence too.

`--prove-red` strips **only** the hook, leaving the message and the file identical — one variable moved. The
mail must then survive undelivered. **A self-test that stays green with its own mechanism removed is testing
nothing.**

`selftest-codex.mjs` asks the transport question of a **Codex** window, and needs no Claude: a real `codex` in a hidden window,
a stand-in model beside it (`test/codex-model.mjs`), the real bridge. A letter must come once, after the turn and never in the
middle of it, with its pointer whole, and be logged. It does not test the model, and it follows few letters: `codex/test-bridge.sh`
holds the rest (many letters, a new folder, a restart), so both must be green. `test/selftest-codex.mutants.json` lists broken trees
that it must redden (`TOOLBOX_TREE` = a copy with one of them). A change of delivery plays the two self-tests, each bare then with
`--prove-red`, the Codex one with `--local` first: nothing else says that the table still fits the code;
a program that is not installed makes its test fail: that is a test **not played**, never a pass.

## Porting to another project

The bus assumes only: one project root, agents in subdirectories, one of them the leader. Nothing is
hardcoded — the hook stub locates the bus by walking up from its own file, so a project can be moved or
cloned without breaking. It meets the NEAREST bus: an agent folder that keeps a `.comm/` of its own (a project made
another's expert) meets that one first and never hears the outer project's mail, and a folder whose `.claude` resolves
outside the root (a `../` path, a link) meets another project's bus or none at all. A stub also hands the bus its
identity, the real folder above its `.claude`: a folder whose `.claude` is a link to another agent's (or to a folder no
agent owns) speaks for that agent, or for none, and a `.claude` linked to nothing runs no hook at all. The installer writes
nothing into such a folder, names it with its two choices - take it off this roster (and out of `"teams"`; never the
leader), or move that `.comm/` aside (give it a real folder, and a `.claude`, of its own inside the root) - and `--check`
fails on it, on a `claude-comm-nested:` line boot's rows read (A142); a folder with no stub of its own fails the install
too. `comm init` auto-discovers any subdirectory containing `.git`; edit
`.comm/config.json` to trim or rename the roster, then re-run the installer.

After a hand edit of `.comm/config.json`, run `node .comm/bin/config.mjs`: each fault on a line, exit 1 if there is one.
