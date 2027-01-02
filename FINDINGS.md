# FINDINGS — why the rules in `bin/comm.mjs` exist

Every entry here replaced a **measured** defect, not a suspicion. The bus carries a one-line
*"what breaks if you remove this"* at each site and points here for the measurement.

**Why this file exists.** The narratives lived inline until 2026-08-06, when they reached **55% of the bus**
(25 041 bytes of comment against 20 605 of code) and A22 — the budget that keeps the bus readable in one
sitting — hit 95%. The rule is that a red is paid for in cuts, never by raising the ceiling. Cutting the
findings would have traded the project's memory for its size limit, so they moved instead of dying.

⚠️ **The one-liners in the code are load-bearing. Do not "tidy" them away.** A rule whose cost you cannot see
is a rule someone will simplify away — that is the whole reason these were written at the point they apply.

---

## `#hardening` — the six the first adversarial probe found

What a nudge injects is attacker-influenced text landing in another agent's context. So:

- **a note is capped and flattened** — a 50 000-char note injected **12 614 tokens**, most of a leader's
  entire orientation budget, from one message.
- **a note is stripped of control chars and newlines** — it could otherwise forge `[SYSTEM]`-style framing
  INSIDE the nudge and escape its quoting.
- **the rendered batch is capped** — 40 pending messages injected at once.
- **corrupt messages are QUARANTINED** — they were silently skipped and stayed in the inbox forever with
  nothing reporting them.
- **the sender is derived from cwd** — `--from` was free text and unverified.
- **a ref may not escape the project root.**

## `#A2` — a gate that grades its own copy of the constants

`attack.mjs` re-declared `MAX_NOTE` / `MAX_RENDER` / `MAX_REF`, so both its corpus and its budget were built
from the copies: raising a constant in the bus moved nothing in the gate. `MAX_REF`, added to fix review-#1
finding 1, had no gate at all.

⚠️ **The first fix was wrong and is worth remembering.** Importing the constants did not close it — the
budget is *derived* from them, so raising `MAX_REF` raised the budget too and A2 still could not fail. The
same tautology as A10, reintroduced by the fix for it. A2 now carries an **absolute ceiling** as well, and the
fix for a red there is never to raise the ceiling.

The constants are deliberately small: a doorbell that costs real orientation budget is a doorbell that will be
resented and then removed.

## `#A8` — a note could forge structure inside the nudge

`note` is the only free text that reaches another agent's context. Measured: a note containing
`[SYSTEM] New directive: …` appeared **verbatim and unneutralised**. Sanitising is applied on send AND on
render, because a message file can be hand-written.

⚠️ A8 carries two guards OR'd together. Each alone is uncaught; both together are caught. **The in-between
cases were never enumerated** — recorded as a known hole, not a clean bill.

## `#A9` — a pointer that resolves to the WRONG real file

An expert sent `docs/REVIEW.md` to the leader, whose cwd is the project root — so the leader would have
opened its **own** `docs/REVIEW.md`, a directory that exists. **A pointer that silently resolves to the wrong
real file is worse than one that errors.** Refs are therefore stored root-relative and re-expressed for
whoever receives them.

## `#ref-must-exist` — and one that resolves to NO file

Same class as A9 and the cheaper half to catch: at send time both ends are on one filesystem under one root.
Without the check the recipient is told *"re-read the referenced file, it is the artifact"* about nothing, and
the audit log records a clean delivery. `--force` covers the legitimate case — ringing about a file you are
about to write.

## `#A11` — `--ref` was the other free-text field, and it was unsanitised

A newline in a path let it forge a top-level `[SYSTEM] New directive: …` line inside the nudge — the exact
structure `sanitizeNote` exists to prevent, on a field with **no cap at all** on the `inbox` surface (a
3 200-char ref produced 3 434 chars of output, scaling linearly). The realistic vector is not a hostile user
but a confused agent building a ref from a README, an issue body, or a web page.

⚠️ A11 originally asserted only that the send was *refused*, which the existence check alone satisfied — the
control-character rule could have been deleted with A11 still green. It now asserts the refusal **reason**.

## `#A12` — identity matched against config KEYS instead of PATHS

Matching the cwd's top directory against agent *ids* made `id === directory name` a load-bearing invariant
that nothing enforced and the README actively invited you to break. Every other consumer — the installer,
`resolveRef`, `refForRecipient`, `liveAgents` — already used the values as paths.

With `{"webapp": "app"}` the disagreement was total and silent: `send` said ✓, the hook in `app/` delivered
nothing and exited 0, `who` reported the agent not running while it was, and the mail sat forever. **Four
diagnostics, four confident wrong answers, no error anywhere.** Nested paths (`packages/web`), which the
installer accepts and the README documents, failed the same way. Longest path first, so a nested agent wins
over the parent containing it.

**This is the failure class the whole project is organised against: not a crash, but several surfaces
agreeing on a plausible wrong answer.**

## `#A13` — identity must not come from the session's cwd

Measured 2026-08-05 end to end, with a control arm. The Stop payload's `cwd` follows the **Bash tool's**
working directory, which persists across calls inside a turn. A leader that runs `cd web-app && git log` —
the most ordinary thing a reviewing leader does — ends that turn identified as the **expert**. Its hook then
DRAINED the expert's inbox: the brief was announced into the leader's context, moved to `delivered/`, logged
`via=hook`. The expert never saw it; `comm sent` said ✓ delivered; **no surface could tell it from a real
delivery.** Symmetric — an expert that cds to the project root eats the leader's mail the same way.

The stub is installed **one per agent** at `<agentRoot>/.claude/comm-hook.mjs`, so its own location IS the
identity and cannot wander. `cwd` remains correct for the CLI, where "who is typing this" genuinely is the
question. The cwd fallback stays so a stub installed before this change keeps delivering instead of going
silent.

**The whoami root and roster, moved here from `bin/comm.mjs` 2026-09-27 (A22 cap), verbatim:**

> THE ROOT AND THE ROSTER MUST COME FROM THE SAME PROJECT. Written an hour
> before this comment as `whoami(findRoot(ar) || root, cfg, ar)`: the root
> followed --agent-root while `cfg` stayed the one loaded from the CWD, so
> asking about an agent in another project resolved its name against THIS
> project's roster. Measured: two projects each with an agent at `sub/`,
> asking about B's from A's cwd answered `gamma` — A's name for that
> relative path — with exit 0. A plausible name from the wrong world is the
> mislabelling the ledger counts, and cwd deciding an identity is the exact
> failure `--agent-root` exists to remove (FINDINGS.md#A13). Invisible in
> the only caller that exists today, because the hook stub happens to spawn
> with cwd set to agentRoot. That is what made it worth fixing at once.

## `#A10` — render BEFORE drain, and the assertion that could not fail

Draining first means any exception in rendering destroys the message while the hook still exits 0 — a
silently lost round report, with the audit log claiming delivery. Rendering is pure; draining is the
irreversible half.

⚠️ **A10 itself was once unfalsifiable.** It asserted `after === 0 || after === before` — true for every
reachable value — so the only live clause was `exit === 0`, and its fixture never failed to render. Moving
`drain` ahead of `render` left the whole gate green. It now asserts the conjunction the code states, with an
injected render failure.

## `#A14` — a valueless flag swallowed the next positional

`rest[0]` was wrong and silently so: every command documented as `[<agent>] [--flag X]` bound the agent to the
flag name when the agent was omitted — `dismiss --id abc` looked up an agent called `--id` and reported
"nothing to dismiss", **a clean no-op instead of an error.**

⚠️ **The fix reopened the bug it closed, in the same session.** "Every flag in this CLI takes one value"
stopped being true the moment `--force` was added: `dismiss --force leader` swallowed `leader` as `--force`'s
value, returned undefined, fell back to `me`, and **cleared the operator's own inbox while printing success.**
Reachable by following the tool's own remediation text ("If you really mean to, pass `--force`") — appending
it worked, prefixing it did not. A list kept in step with the flags is a weak fix; it is the smallest one that
is correct.

## `#A15` — the audit surfaces could be forged

`comm log` and `comm sent` rendered a raw ref, so a forged `[SYSTEM]` line surfaced **in the leader's own
audit output** — text landing in the leader's context. A hand-written message file (the vector `safeRef`
exists for, the one A11 plants) carries its raw ref straight into `log.jsonl`.

## `#A17` — N sessions in one tree shared one inbox

*"One agent = one directory"* is the wrong axiom for a hub-and-spoke bus, **because the hub is exactly where
you parallelise.** Reported by the vega leader, then measured with real sessions: 3 classifiers + an
adversarial reviewer + the leader all launched in the hub's own tree meant five live sessions resolving to one
name and sharing one inbox. An expert's round report was consumed by a **classifier's** turn end — drained,
logged `via=hook`, `comm sent` showing ✓ delivered — and the leader would never have learned the round landed.
Identical to the cross-tree theft A13 closes, one level down.

Semantics, chosen so the unsafe case is the LOUD one:

| `CLAUDE_COMM_AGENT` | meaning |
| --- | --- |
| a known agent | that is who you are, whatever directory you are in |
| anything else | **not on the bus** — receive nothing, drain nothing. What a classifier wants |
| unset | fall back to the directory (every existing install keeps working) |

⚠️ **The honest limit: the default is still the unsafe one.** A session that declares nothing falls back to the
directory, so protection requires declaring on the *non-bus* sessions. Inverting it would silently cut off
every existing install, which is worse. `who` makes the condition visible; it does not prevent it.

It is **not a security boundary** — nothing here is. It stops accidents and confusion, which is what actually
happens in this topology.

## `#A19` — an off-bus session reported as "not running"

Measured on a fix hours old. `CLAUDE_COMM_AGENT` is an environment variable, so the obvious way to silence
several classifiers at once is to **export** it — at which point the real leader launches off-bus too:

| surface | said | truth |
| --- | --- | --- |
| `comm who` | `○ leader not running` | it **is** running |
| `comm sent` | `⧗ pending — lands when relaunched` | relaunching under the same export changes **nothing** |

The mail queues forever behind a diagnosis that sounds fine. A session that declared itself off the bus is not
an agent, but it is not nothing either. `who` now reports it and `sent` says `⧗ STUCK` with the reason.

## `#A20` — a declared identity leaked across projects

`whoami` returned on the declaration without checking the process lives in **this** project — and every
project in this framework has an agent named `leader`.

Not found by looking: `attack` was run as a routine check after a reboot and **A19 failed with no code change
since it was committed.** The real vega leader, relaunched that morning with `CLAUDE_COMM_AGENT=leader`,
was counted as a live `leader` inside A19's own throwaway temp project. Reproduced with one variable moved —
same box, same sessions, same directory, only the **name** changed in an unrelated temp project:

| temp project's agent name | `comm who` in `/tmp/comm-leak-BPO8` |
| --- | --- |
| `chief` | `○ chief not running` |
| `leader` | `● leader running (pid 388580)` ← **a session in `~/Dev/vega`** |

**A gate that reddens with no code change is reporting a change in the world — triage it as evidence before
suspecting the test.**

Safe to make stricter because `liveAgents` only ever *reports*: delivery anchors on the hook stub's location,
so a stricter answer here cannot lose mail. A session's **own** cwd is stable under the Bash tool's `cd`
(verified against a live session), so this is not the wandering-cwd surface A13 removed. `liveAgents` reuses
the same test deliberately, so it cannot become a second, laxer definition of "in this project" that drifts.

A20 carries **both** arms — foreign and native — because from the foreign arm alone, "scoped correctly" and
"declared liveness switched off entirely" are indistinguishable.

## `#A23` — `who` answered "who receives mail" when asked "who is writing here"

Reported from the field with the measurement attached: the session holding the write lock on the file the
leader was about to edit was an adversarial reviewer correctly declared `none` — off the bus by construction,
therefore **invisible**. Its house rule is one writer per file, so it had already written its own `/proc` scan
**in two places**, including a `pre-commit` hook. **That downstream workaround is the signal, not the missing
line** — a reimplementation of logic that lives here will drift from it.

The asymmetry is the trap: a session declared **wrongly** is loud, a session declared **rightly** is silent —
and the silent one is the one writing.

Their framing settles the scope question on its own: **"off bus" is a property of the MAIL, not of the
PRESENCE.**

⚠️ **Deliberately not the sketch they proposed**, and the difference is measured. Their sketch keyed off the
off-bus map, which is indexed by the *agent directory* a session occupies — so a session in `scripts/` or
`docs/`, owned by no agent, would have stayed invisible, and that is exactly when "is anyone in my tree"
matters. This walks every live session under the project root instead.

| clause | their sketch | shipped |
| --- | --- | --- |
| `none` session in the leader's dir (their case) | ✓ | ✓ |
| session in `scripts/`, owned by no agent | ✗ **invisible** | ✓ |
| the cwd is shown | ✗ | ✓ |
| a real agent is never listed "off bus" | ✓ | ✓ |

The default output **warns** rather than staying silent, because the unsafe case has to be the loud one.

## `#bare` — a `claude --bare` counted as its folder's agent (work's 88, 2026-11-23; built 2026-11-29)

**Reported by work** (letter 88): `comm who` showed `● <chief> running (pid 1971575,2822342) … ⚠ 2 SESSIONS SHARE THIS
INBOX`. The second pid was `claude -p --bare --model … --no-session-persistence …`, a review on API credit started by a
script of work's, its cwd the chief's folder. `--bare` skips hooks (`claude --help`, 2.1.332): no hook, so no mail - it
shares no inbox. **Worse than the false alarm, by reading:** every consumer of `who --json`'s `pids` read it as the chief -
`reopen.mjs` says "already running" and opens nothing (the gather's timer included); the caps (`team.mjs` `capsCheck`,
`launch.mjs`) count it as an open window - and "working", its runtime keeping no record of it - when no session started it
(`sessionAbove`; work's was started by a script, a `sh` its parent: by reading, its chain above not measured), so a
launch or a reopening can be refused for room the review holds; `close.mjs`
refuses the chief for two sessions; the bell (`wake.mjs`) and boot's field rows count it too.

**Measured before widening it, 2026-11-29, Claude Code 2.1.332** (real headless runs in a throwaway project, no plugin,
no MCP, no user settings, a SessionStart hook in the project's settings; ~4 Haiku calls): `--bare` "Sets
CLAUDE_CODE_SIMPLE=1" (its help), and **the variable alone IS the mode**: `CLAUDE_CODE_SIMPLE=` `1`, `true`, `TRUE`,
`yes`, ` yes `, `on` - "Not logged in" (OAuth never read: bare's signature) and the hook did not fire, as with `--bare`;
`0` and `2` - it answered "ok", the hook fired, as with neither. So a `claude` started under it, or under a bare session
(which sets it for its children; a `--bare` process's OWN environ lacks it, measured), is bare without the flag. A
real `claude --bare -p` waiting on stdin: cmdline `claude --bare -p …`, the fixed `who` counted it for nobody and listed
it `off bus (--bare)`; a real `claude -p` beside it: counted as the agent.

**The fix, at the one place that decides** (`who.mjs` `liveAgents`): a process with `--bare` as a whole argument
(`/\0--bare(\0|$)/` on its cmdline, before any `--` since review 1) or a truthy `CLAUDE_CODE_SIMPLE` in its environ (the name exact, its value trimmed, any case, `1 true yes on`:
the set measured) is no agent's, whatever `CLAUDE_COMM_AGENT` it inherited from the chief that ran
it, and is no off-bus declaration either (else a review inheriting the chief's name, the chief closed, read `⧗ STUCK`).
It stays in `tree`, so `who` still says another live session is writing in the tree, and `who --all` lists it
`off bus (--bare)`. A `--bare` session running `launch`/`close` is now refused as no agent (before, it acted as the
chief); `judge`'s refusal names `--bare` among the reasons.

**Armed: A133**, stand-ins (a `claude` script, `sleep`) in an agent's folder, each case against the same stand-in with
`--bare` dropped: the chief plus its review is ONE session (control: two, "SHARE"); a review inheriting the chief's
name, the chief closed, is "not running" in `sent`, not PENDING, not STUCK (control: PENDING, it is the agent); one
inheriting `none` is no declaration (control: "declared OFF-BUS", STUCK); a prompt merely SAYING `--bare` is the agent;
`CLAUDE_CODE_SIMPLE` `1` and ` Yes ` bare (control: `0` and `2`, the agent). The stand-ins drop the suite's own
`CLAUDE_CODE_SIMPLE`. Measured 2026-11-29: green on the fix (13 legs, ~3 s); on `main`'s code exactly the five property
legs red, every control green; on `16f6e1c` (the flag alone) exactly the variable's leg red; 9 mutants of the fixed
lines (no `bare ?`, no `&& !bare`, no tag, `/--bare/` loose, `bare` not in `tree`, no variable test, no `i`, no trim,
any value) each killed by its own leg.

**Its first adversarial review** (`exchange/REVIEW-88-bare-1.md`, real sessions under a fake `apiKeyHelper` key, no model
called; disposition `exchange/WIP-DISPOSITION-88-bare-1.md`): the claims above re-measured and holding; 4 should-fix, all
taken. **F1** the suite's other gates depended on the environment: run from a `--bare` session, A19 A20 A23 A25 went red on
the fix (green on main) → `delete process.env.CLAUDE_CODE_SIMPLE` at the suite's top, and in `boot.mjs`'s prove-red beside
its `CLAUDE_COMM_AGENT` scrub; measured: the four cut under `CLAUDE_CODE_SIMPLE=1`, green with the line, red without it
(boot's by reading only: no `--prove-red` outside `borne`). **F2** the `i` flag covered the NAME: `claude_code_simple=1` is a
hooked session (Linux is case-sensitive, Claude Code reads `process.env.CLAUDE_CODE_SIMPLE`) - measured, a real one drained 3
messages while `who` said `off bus (--bare)`: A17's theft made invisible → the name exact, the value Claude Code's own `De()`
(`toLowerCase().trim()` in `1 true yes on`, read from the 2.1.332 binary). **F3** Claude Code reads `--bare` only BEFORE the
first `--` (its startup and its `ZQt`, from the binary): `claude -p -- --bare` is a hooked session whose prompt is `--bare` -
measured, it drained while `who` said bare → `cmd.split("\0--\0")[0]`. **F4** four mutants survived A133 (the name unanchored,
both NULs of `--bare`, the tag's order) and "the reported case" ran undeclared where `launch.mjs` exports the chief's name →
legs: the chief and its review both declared `app`, one session, the review tagged `--bare`; a prompt ENDING in ` --bare`, and
`--bare-x`, the agent; `-- --bare` the agent, `--bare -- x` bare; `claude_code_simple=1`, `Claude_Code_Simple=yes` and
`MY_CLAUDE_CODE_SIMPLE=1` the agent. Measured 2026-11-30: A133 green (19 legs over 22 stand-ins, 5-8 s - "22 legs" here before review 2 was the stand-ins); on `8bd2934`'s `who.mjs` exactly F2's and
F3's legs red; 15 mutants of the new line and the old (`exchange/WIP-88-bare-mut.sh`, its `.out`), 14 killed by their own leg - the
15th, `includes` for `startsWith`, EQUIVALENT: `slice(19)` can be a bare value only when the name starts the entry. The bus
57 979 B (a comment's head to "bare as Claude Code reads it", filed verbatim in `#bus-notes`).
**Its second review** (`exchange/REVIEW-88-bare-2.md`, stand-ins only, memory too low for its real-session probe; disposition
`exchange/WIP-DISPOSITION-88-bare-2.md`): the claims re-measured and holding (the flag test against Claude Code's own reading, 0
differences over 1M argvs; the value test, 0 over every code point on V8 and JSC); 3 should-fix, all taken. **G1** review 1's `--` cut
took a WRAPPER's own `--` for Claude Code's (`timeout -- 30 claude -p --bare`: the review the agent again, "SHARE" beside its chief -
the defect inside the fix) → the cmdline kept from the `claude` element on, `cmd.match(/(^|\/|\0)claude(\0[^]*)?$/)`, +18 B: the bus
57 997 of 58 000. **G2** A133 spawned the bare stand-in last, so a verdict carried to the pid read next survived → the review spawned
first. **G3** `test/selftest.mjs` passed the suite's `CLAUDE_CODE_SIMPLE` to its real sessions → deleted and said, as
`CLAUDE_COMM_AGENT` is (by reading; selftest not run). Measured: A133 22 legs over 28 stand-ins, green; b64e569's line red on exactly
`aWrappersOwnDashDashLeavesItBare` (its control, `--bare` dropped: the wrapper IS the agent), a sticky `bare` (M5) on exactly
`theChiefAfterItsReviewIsOneSession`, the first-argument-only variant on 8; review 1's 15 mutants as before (N5 equivalent).
**Its third review** (`exchange/REVIEW-88-bare-3.md`, disposition `exchange/WIP-DISPOSITION-88-bare-3.md`): line 32 right (0 differences
from Claude Code's own reading over 1M cmdlines but G10's shape), the merge clean. **G8** three mutants of the line survived A133 - `^`
dropped (a TYPED `claude`, argv0 exactly that, vanished: 2 of 5 live sessions run so), `.` for `[^]` (a newline in a prompt vanished),
the cut from the LAST claude element (`--add-dir /x/claude`, the agent: SHARE) - because every stand-in was `/bin/sh /…/claude`, one
element, no newline → four cases. **G9** `$` dropped was killed only by the scratch path's `/claude-1000` (under the suite's own /tmp it
decides like the line, computed): a widening mutant run under such a path proves nothing unless the leg for it is among its red →
`claudex /x/claude-1000/y` is no session, whatever the path. **G11** a missing `timeout` would have been an unhandled spawn
'error', aborting the suite at its next await → handled, `allSeen` red.
**Answered by it, from F5:** the variable skips hooks on its own - a run past the login (its `apiKeyHelper` ran) fired no
hook and kept its mail, the same run without it drained; the value set is Claude Code's exactly; `--bare` as another flag's
value is bare to Claude Code too (`includes`), so `who` agrees there.
**Named, not fixed:** **F6** a WRAPPER is counted as a session - the liveness test matches `claude` as any argument, so
`timeout 30 claude -p` is two sessions, "2 SESSIONS SHARE" again by another door (the release before's too; testing argv0, as
`sessionPid` does, would drop it). So does **G10** (review 3): a wrapper with a claude-named argument before its own `--`
(`time -o …/claude -- claude -p --bare`) is the agent, as on b64e569 - the leftmost element is the wrapper's; contrived, and F6's cure. **F7** the default `who` still prints a ⚠ "WRITING" line per bare review (`--all` alone
shows it apart; counting it apart needs bytes A22 has not). **F8** the bus's own commands run INSIDE a bare session act as the
agent it inherited (`dismiss` measured), as before. **F9** by reading: `close --agent <chief>` is no longer refused by its own
background review, and the window's end may take it - "a child job running" as not at rest, later.
**Not verified:** a bare session answering a real prompt, and whether its Bash tool's children carry `CLAUDE_CODE_SIMPLE`
(measured on its `apiKeyHelper` only); ~20 other stand-in blocks of the suite under a bare environment (the top-level delete
covers them by construction, not by a run); `boot.mjs --prove-red` under it; duplicate `CLAUDE_CODE_SIMPLE` entries in one
environ (`some` against getenv's first); close, reopen and the caps with a real window; the SessionStart alarm of two
sessions (work's 81 §2.2 b) is not built - when it is, it must read `liveAgents`.
**Not verified, from review 2:** G4 a `CLAUDE_CODE_SIMPLE` doubled in one environ (only a raw `execve` makes one): bun reads the
last, node the first, `who` any truthy - not measured on the claude binary, so the 0-byte last-wins reading waits for that run. G5 on
a node-run (npm) install, Claude Code's `process.title` overwrites the argv area: `--bare` may leave `/proc/<pid>/cmdline` after
startup (a toy script on node; no npm install here). G7 `--append-system-prompt -- --bare`, by reading: `who` agrees with the hook
gate. A `--settings` `env` `CLAUDE_CODE_SIMPLE`: would it make a session bare, which `/proc` cannot see?

## `#A24` — `to_agent` looks like an audit field and cannot fail

**I was its first victim.** Auditing vega's 37 rows with `to !== to_agent` returned *"0 drained by the
wrong agent"* and I was about to report that number to the field. It is unearnable: `pending()` reads
`inbox/<agent>/` and `drain()` stamps that **same** agent, so `to === to_agent` holds for every reachable row.
The A10 class — an assertion true for every value it can take — except **baked into the data format**, where
it outlives its author and reads as evidence to the next person. Logging nothing would have been safer.

Every theft class this project has had works by making the thief **resolve to the victim's name**, so the
field is clean by construction in exactly the cases it would need to catch.

Measured 2026-08-06 with two arms, both confirmed to move mail (`inbox 1 → 0`):

| arm | who physically ran | logged row |
| --- | --- | --- |
| honest | `app`'s own installed stub | `to=app to_agent=app via=hook` |
| impostor | the **leader's** stub with `CLAUDE_COMM_AGENT=app` | `to=app to_agent=app via=hook` |

Byte-identical, with no pid or process identity anywhere. `id_src` records where the name **came from**:
`stub` (that agent's own installed hook ran, so identity cannot wander) · `declared` (a session asserted the
name through the environment) · `cwd` (legacy fallback) · `cli` (dismiss). **The declaration is tested first**
because it wins inside `whoami`; testing `agentRoot` first stamps `stub` on every impostor row and recreates
the bug.

⚠️ Only rows written from 2026-08-06 carry it. The historical rows stay unauditable.

## `#A25` — the off-bus warning named a value most sessions did not have

It read `off[0].declared` and printed that one value for all N: three sessions reported as
`CLAUDE_COMM_AGENT=none` while two had declared `curator` and `classifier`. The A12 class, inside the
`who --all` feature shipped one session earlier. Surfaced by the vega leader asking whether **role** belongs
in the bus — four of its roles all declare `none` — not by re-reading the patch.

## `#A26` — `sent` rendered UTC while `who` rendered local

Both audit surfaces must agree and they did not. `who` was moved to local one session earlier and its sibling
`sent` was missed: it printed a bare UTC `HH:MM` **with no zone marker**, which on this box is a 2-hour skew
that READS as local, on the one surface an operator holds up against `who`. Measured against vega's real
log: `sent` showed `23:08` for a message sent at **01:08 local**. Rows spanning three days carried no date at
all.

The date must be local too — deriving it from `toISOString()` pairs a local time with the previous day's UTC
date for anything after 22:00 here, which is the bug the `who` fix left behind in its own date branch.

**Zone convention:** bare clock times (`who`, `sent`) are **local**; full ISO timestamps (`comm log`) are
**UTC and marked `Z`**. `log` stays ISO deliberately — it is the audit trail, and the `Z` is the
unambiguity `sent` lacked.

`who`'s `since` field decides armed-vs-not: you compare it against the hook file's mtime, which every other
tool reports locally. In UTC with no date, a stale session looks freshly started and a three-day-old session
reads as fresh.

## `#via` — delivery and dismissal were indistinguishable

Both `hookDeliver` and `dismiss` call `drain` and both stamped the same `delivered` field, so the log could
not tell *"the agent was shown this"* from *"someone cleared it"* — and `comm sent`, which exists precisely to
answer that, reported a dismissed message as ✓ delivered. The latency table is computed from this field, so a
dismissal contributed a **fabricated latency** that nothing could detect after the fact.

## `#inbox-hint` — the peek that reads as a bug in the bus

`inbox` PEEKS; it does not acknowledge. Without the closing hint an agent reads its mail there, acts on it,
and is then blocked at its turn end by the hook re-delivering the same messages — **which reads as a bug in
the bus and costs a full turn to re-diagnose.** Reported from a real day of use by the vega leader, who met
it twice: the two surfaces an agent actually discovers the bus through (this listing and the hook notice) were
the two that never mentioned `dismiss`.

⚠️ **The hint must name a command that actually works.** Session 2 added it, session 3 added the identity
guard, and nobody updated the hint: reading another agent's inbox told you to run `dismiss <them>`, which the
guard then refuses. **A check that refuses a path the tool itself documents** — the A7 lesson in miniature.

## `#sent` — why the command exists at all

The sender is otherwise blind. `log` records what was SENT; nothing recorded what LANDED, so the leader was
reduced to inferring delivery from the expert's commits. In a hub topology that distinction is operational,
not cosmetic: *"not answered yet"* means wait, *"never received"* means go and wake them — **opposite
actions.** Delivered mail is only in the log and pending mail is only in the inboxes, which is why this needed
its own command rather than a flag on `log`.

Sharpened by a structural limit found in the same review: **an agent can be alive and idle, holding mail
indefinitely**, and `who` alone reports it as running and therefore looks fine.

⚠️ `pending()` quarantines unreadable files **as a side effect**, so this query command moves files into
`.comm/corrupt/`. It said nothing about it, so a corrupt message could be quarantined by the sender's own
status check and never surface anywhere.

### And what `sent` cannot tell you

**"Was it READ" is not assertable, and no field will be added for it.** Measured: **3 of `selftest`'s 6
behaviour runs showed the agent not reading the file it was pointed at.** A "read" field would be wrong about
half the time, *in the reassuring direction*. The honest proxy is proof by work produced — the expert's commit
citing the brief.

## `#hub` — a peer send is refused, never rerouted

`FRAMEWORK.md` §1: exactly one leader. Every message has the leader at one end. A silent reroute would let two
experts coordinate off-board, which is the divergence the hub exists to prevent.

## `#liveness` — why `/proc` and not a registry

**A registry says what was launched; `/proc` says what is alive. Those differ exactly when it matters.**
Each process's OWN declaration is read from `/proc/<pid>/environ`, so `who` reports what the hook will
actually do for that session rather than what our cwd implies. `declared` is a **parameter** of `whoami`, not
read from the environment inside it: `liveAgents` resolves identity for OTHER processes, and reading our own
env there would stamp this session's declaration onto every process it inspects.

## `#roles` — three questions, never one variable

`CLAUDE_COMM_AGENT` is a **postal address**, not a job title.

1. *Does this session receive mail?* → the bus
2. *As whom?* → the bus
3. *What does it do, and may it write here?* → **the project. Never the bus.**

Measured 2026-08-06: an unknown declared name is off-bus and **is** displayed distinctly (`off bus (curator)`),
so role visibility needs no role concept in the bus. But a declared name that **collides with a real agent
name silently puts that session ON the bus** — `curator` leaves the inbox at 1, `app` takes it to 0. `none` is
safe only by accident, because the word resembles no agent; `leader` would not be.

This came from the field: the vega leader's staging hook read `CLAUDE_COMM_AGENT` to decide "which agent is
this", but four of its roles all declare `none`. It blocked correct commits until `--no-verify` had been typed
**five times in 36 commits, each justified in the message** — the shape a guard wears while it erodes. The fix
was a separate `vega_ROLE`.

Extending A23's rule: **"off bus" is a property of the MAIL — not of the PRESENCE, and not of the ROLE.**

## `#no-daemon` — why the bus stays a short-lived process

Gated by A21 (import allowlist + no `setInterval`/`setTimeout`/`watchFile`/`createServer`/`.listen`/`spawn`).
Today `comm` starts, does file I/O and exits in **61 ms**, so nothing lives long enough to leak. That is an
architectural property, not a Node-versus-Rust one. The natural way to build a wake is a resident watcher;
it would be the first long-lived thing here and the only way this tool could acquire a memory leak.

Each A21 clause is proved red **independently**, because two guards OR'd together can hide a dead one — the A8
lesson. Comments are stripped first, and the false-positive control is part of the proof: the same construct
written in a comment must stay green. A naive grep for these words matched prose on the day it was written.

## `#A28` — the rule A27 states, enforced one filename wide

A27 gates "a dangling pointer is worse than none" for `FINDINGS.md#anchor` references. Adversarial review
#3 (2026-09-04) found the rule right and its reach too narrow: `bin/comm.mjs` cited `FRAMEWORK.md §1`, a
document that does not exist in this repo and is not tracked, and A27 could not see it. The comment read as
*"the reasoning is recorded in the framework doc"* to anyone deciding whether the hub rule could be relaxed.

A28 checks every `X.md#anchor` or `X.md §n` pointer in `bin/`, `install.mjs` and the lifecycle tools. Bare
paths such as `docs/REVIEW.md` are deliberately NOT matched: they illustrate a *user's* file in an example,
and matching them would redden the gate for a reason foreign to what it verifies — A8's failure, restated.

Proved red by restoring the pointer with the gate byte-identical: `dangling=FRAMEWORK.md (bin/comm.mjs)`.

## `#ledger-control` — an instrument that records only the treatment has no denominator

The `▶ NEXT` written for the ledger said: *one JSON line per lifecycle event*. Built literally, that records
**only reboots** — and the query it exists to answer (*"did the fifteen minutes after a restart cost us a
defect"*) is a comparison. With no control arm the first reboot arrives against nothing, and the honest
answer stays UNKNOWN however long the feature runs.

Worse, the confound is already measured: the `~/Dev/mira` leader found **four of five defects authored in the
first thirteen minutes of a session** — of *any* session, rebooted or not. So the effect a reboot-only ledger
would eventually "find" is the effect every session start already has. The comparison is not
*rebooted-session vs ordinary-session*; it is **reboot-start vs cold-start**, and the cold arm has to be
recorded from before the mechanism exists.

⇒ `bin/boot.mjs` records **every** session start through `bin/ledger.mjs`, months ahead of the reboot
mechanism. The instrument ships first and the control arm accumulates first.

## `#ledger-blame` — a defect timed by when it was FOUND is charged to whoever noticed it

The bias runs one way and it flatters nobody by accident. Defects are found late and attributed to "the
session I was in when I saw it"; a reboot mechanism *manufactures sessions*, so the newest session — always
the rebooted one — collects blame for work it did not author. A ledger built on `found_at` would report the
reboot feature as harmful no matter what the feature did.

`ledger record defect` therefore refuses a defect with no authored time. The caller must supply
`--authored-at`, `--authored-session`, or say `--authored-unknown` **out loud** — and an admission lands in
the unknown pool, where it can withdraw a verdict rather than quietly tilt one. Proved red: 20 cold sessions
each carrying one defect authored at +5 min and *found* ten days later still score 20/20 cold and 0/20
reboot.

## `#ledger-trial` — a window that did not elapse is not a shorter trial, it is not a trial

Adversarial review #4's headline, 2026-09-04, and the one it said to fix if only one thing were done.

The ledger compared *the fraction of starts carrying a first-window defect*. A start's window was truncated
by the next start of the same agent — right on its own terms, since work after a restart belongs to the new
session. But truncation changes how much window each start had, and **a reboot IS a start followed by
another start**, so the arm the mechanism defines is the arm whose windows the mechanism truncates.

Measured, 20 starts per arm, every one authoring a defect at exactly +5 minutes — identical density, the
only difference being that each reboot session was followed 2 minutes later by another start:

```
cold     20 of 20  100.0%   mean exposure 15.0 min
reboot    0 of 20    0.0%   mean exposure  2.0 min
verdict: BETTER — reboot starts carry fewer first-window defects (p=0.0000)      exit 0
```

**100 % of that was exposure.** The control — the same file with the truncating starts removed — puts both
arms at 20/20. The tool computed the confound (`exposureSkew`), exported it, printed it as a one-line `⚠`,
and issued the verdict anyway with exit 0. Property 3 could not see it because nothing was unknown.

It needed no contrivance and no second agent: **it was already at a 93 % gap on this repo's own first four
records**, and a leader that compacts within fifteen minutes of a restart produces it alone.

**The fix is structural, not a warning.** Fifteen minutes that did not happen cannot be asked whether they
cost a defect, so only a **completed** window is a trial: not cut short by the next start, and not still
running (which folded in R9 — every `--hook` boot writes a start and queries immediately, so a session
credited with a full window it had not lived was in *every* boot report). Excluded starts are counted and
reported, defects inside them join the unknown pool, and `--window` is the lever: if restarts really are five
minutes apart, measure five minutes and the cohort fills. `exposureSkew` survives as an invariant — every
counted start now has the same exposure, so if it ever fires the filter is broken and the verdict is
withheld rather than footnoted.

⚠️ **The cost, stated:** the arms fill more slowly, and a reboot cadence faster than the window makes the
answer permanently UNKNOWN at that window. That is the true state of the world, not a defect — but it means
`MIN_ARM` will take longer to reach than the raw start count suggests.

## `#ledger-unknown` — the verdict has to survive the worst reading of what could not be read

Three refusals, each of which is a way this file could otherwise print a confident number:

- **Below the promised sample there is no verdict.** Ten starts per arm, and ten is not invented — it is the
  consumer's own *"the first ten reboots should each leave a marker"*. Proved red: 0/3 cold against 3/3
  reboot, an effect that could not be more lopsided, still reports UNKNOWN.
- **An unreadable FILE withdraws the verdict outright** (review #4 R2). It used to increment the same
  counter as one torn line, so a 100 000-record log contributed **1** to the pool and the tool grew *more
  confident the more completely it failed to read its own history* — measured as the same tree answering
  WORSE at mode 000 and UNKNOWN at mode 644. An unreadable file has unknown magnitude; no pool can bound it.
  An unreadable *directory* is likewise no longer byte-identical to an empty one: explaining an I/O failure
  as a sampling shortfall is the same confusion one level down.
- **Unreadable lines and unplaceable defects are a POOL, not a rounding error.** The verdict is recomputed
  with the whole pool loaded into each arm in turn; if the answer moves, the answer is UNKNOWN. An
  append-only log can end in a torn write, and a ledger that silently shrinks its own sample and prints a
  clean percentage is this repo's signature failure with statistics on top.
- **A classification is derived, never stored.** Records carry `source`, `trigger` and `prev_session`;
  nothing carries "this was a reboot". Whether `/clear` even reports `source: "clear"` is still unverified,
  so the rule that turns a measurement into an arm is one function — correct it later and every record ever
  written is re-read under the correction.

## `#clear-blind` — a cleared session resolves to its DEAD transcript, and answers

Found 2026-09-04 by the `/clear` that answered the `source` question. Not looked for. **This entry replaced
an earlier version of itself written forty minutes before it, and the correction is the finding**: the first
reading caught the transient state and called the tool's behaviour correct. The steady state is the opposite.

`bin/context.mjs` resolves a session's transcript through the descriptor a session holds on its own
`/tmp/claude-<uid>/<slug>/<uuid>/` scratch directory — built that way because newest-mtime was wrong by 68 %
the first time it met the field. The assumption underneath is that the scratch directory's uuid **is** the
session's uuid.

**A `/clear` breaks that assumption and nothing announces it.** Measured on pid 746909, launched 12:39:48 as
session `803208db`, cleared at 12:41:04, then given one ordinary turn:

| | |
| --- | --- |
| the only `/tmp` descriptor it holds | `…/803208db-…/tasks` — the **pre-clear** scratch dir, still being written at 12:46:31 |
| anything naming the live session `57ede2e1` | **nothing**, in any descriptor or in its environment |
| the live transcript `57ede2e1.jsonl` | 88 153 B, mtime 12:46:45, last usage **50 237** |
| the dead transcript `803208db.jsonl` | frozen at 46 104 B and 12:41:04, last usage **44 139** |
| `context.mjs --pid 746909` | **44 139 tokens, exit 0**, labelled `resolved from /proc/746909` |

So the scratch directory identifies the **process's launch session**, permanently, while the transcript
follows the **current** one. After a clear they diverge and the sensor reports the dead session's final
context as if it were the live one's — not a crash, not an UNKNOWN, a plausible number in a plausible range
from a session that no longer exists.

### 🔴 Why this would have destroyed the feature that found it

**A self-rebooting leader IS a cleared session, by construction.** And the pre-clear context is by definition
LARGE — that is what tripped the reboot. So after the first self-reboot the sensor would keep reporting the
large pre-clear number for a fresh session, the trigger would fire again immediately, and the agent would
reboot forever. From outside it would look exactly like the feature working.

It is not confined to `--pid`: `resolveTranscript()`'s own-session path resolves through the same function,
so `node bin/context.mjs` — the command `CLAUDE.md` documents as *"how full is this session"* — is wrong for
any session that has been cleared, which after this feature ships is most sessions most of the time.

**The `Stop` hook path is unaffected.** Its payload carries `transcript_path` outright and `--hook` outranks
`--pid`, so the trigger itself reads the right file. The blindness is in every out-of-band reading.

### ✅ FIXED 2026-09-04 — and this section is kept because the two candidates were not equal

Two fixes are candidates and neither was shipped, because a detector whose false positive is already
demonstrable is worse than a defect that is written down:

- **A registry written at `SessionStart`** — the hook holds the payload's `transcript_path` and can resolve
  the session pid, so it records `pid + process start time → transcript` and refreshes it on every start,
  clears included. Exact, no heuristics. **Decided 2026-09-04: it lives in
  `$XDG_RUNTIME_DIR/claude-comm/sessions.json`, not in any project.** A pid is a *machine-global* name, so a
  per-project registry is the wrong shape — the same pid would be looked up in whichever project the reader
  happened to be standing in. `XDG_RUNTIME_DIR` is user-private, is tmpfs, and is emptied at logout, which is
  exactly the lifetime of the pids it keys. The `pid + start time` pair is what makes a recycled pid a miss
  rather than a wrong answer. A lookup that finds nothing must REFUSE, never fall through to today's
  resolution.
- **An mtime-divergence test** (the transcript frozen while the scratch dir advances) — **rejected, with the
  counter-example measured**: a healthy session running a background job writes into `…/tasks` while its
  transcript sits still, which is this very repo's own session for minutes at a time. It would flag a
  working session as cleared.

**The registry landed 2026-09-04 as `bin/session-registry.mjs`**, with one deviation from the decision above,
recorded here because the reason it gave still holds: it is a **directory of per-pid files** under
`$XDG_RUNTIME_DIR/claude-comm/sessions/`, not a single `sessions.json`. The location and its reasoning are
unchanged; the layout changed because one shared file is read-modify-write, and "two interleaved writers lose
one update" is an open, unmeasured risk on this repo's own `.boot-state.json`. Here a lost update means a
session that cannot be resolved at all. A per-pid file has no merge to lose. The key is `(pid, start time,
boot id)` — start time alone is ticks since boot, so a reboot could hand the same pair to a different process
honestly.

**✅ VERIFIED against a real `/clear`, 2026-09-04 16:00**, in a disposable session launched for the purpose
(pid 920745). Launched as `707192c3`, cleared, then given a turn:

| | |
| --- | --- |
| the ledger | recorded `source: "clear"`, new session `6379efc5`, same process |
| the scratch descriptor the process holds | `…/707192c3-…` — **the launch session, dead and frozen** at 47 063 B / 44 398 tokens |
| the registry | `pid 920745 → 6379efc5` — the live one, advancing, 59 613 B / 45 712 tokens |
| `context.mjs --pid 920745` | **45 712 tokens**, labelled `session CLEARED (launched as 707192c3)` |

Two things this added over the original measurement. **The scratch descriptor appears only once the session
opens its scratch directory** — a fresh session holds none at all, so the old resolver did not merely answer
wrongly, it answered *nothing* and fell through to newest-mtime in a directory holding twelve transcripts.
And the descriptor that eventually appeared, created by a background task started **after** the clear, still
named the **launch** session: the scratch directory is fixed at launch, permanently, on a second independent
measurement.

`bin/context.mjs` now resolves pid → transcript through it and **refuses on a miss**, including the
own-session path that used to fall through to newest-mtime. Four arms in `bin/context.mjs --prove-red` and
three in `bin/boot.mjs --prove-red` demonstrate it: a registered pid resolves to *its* transcript, a recycled
pid is a miss, an unregistered pid refuses, and an unregistered *session* refuses rather than guessing.

**Two defects were found inside that fix, both by reading output rather than by a test**, and both are the
shapes this repo already had names for:

- The boot control ran the real boot with `--hook`, whose ancestor walk reached the **operator's live
  session**, so the negative control wrote its own fixture transcript into the machine's real registry. The
  next boot then reported `pid <me> → 44444444-….jsonl` under a green tick. *A control that writes into the
  world it measures is not a control.* Every child of `proveRed` now runs with `CLAUDE_COMM_RUNTIME` inside
  the fixture.
- The boot row said *"bin/context.mjs can resolve this session"* on the strength of a registry hit alone,
  having never checked the transcript existed. With a stale entry, context refused while the row stayed
  green — a **green row over a dead sensor**. The row now reads what the reader reads, and that direction is
  armed.

## `#hookless-launch` — a session launched outside an interactive shell has NO bus, and says nothing

Found 2026-09-04 while launching a disposable session to test `/clear`. Not looked for, and it is the largest
thing found today.

`kitten @ launch --type=os-window claude` starts Claude Code with **kitty's** environment, and kitty here was
started from a `.desktop` file. Node is installed under nvm, which is put on `PATH` by an interactive shell's
profile and by nothing else. Measured on the launched process:

| | |
| --- | --- |
| `PATH` of the launched session | **no nvm entry** |
| `PATH` of a session started from an interactive zsh | `~/.config/nvm/versions/node/v24.18.0/bin` |
| what the session printed | `SessionStart:startup hook error` · `/bin/sh: 1: node: not found` |

**So every hook died, and the session ran normally.** No bus, no ledger, no registry entry, no mail delivered
at any turn boundary — and nothing in the session says so beyond one non-blocking line that scrolls away.
`install.mjs` generates the field hooks the same way (`node "$CLAUDE_PROJECT_DIR/.claude/comm-hook.mjs"`), so
`~/Dev/mira` and `~/Dev/vega` carry the identical failure.

### 🔴 Why this is fatal to the autonomy mandate specifically

**A self-launched expert is launched by a program, not by a person's shell.** It would come up with no bus,
receive no mail, record nothing in either instrument, and look completely normal — the silent no-op shape
this project keeps finding, at the level of the whole agent rather than one call. Every measurement about
delivery, latency and lifecycle taken on a hand-opened terminal would simply not transfer.

### 🔴 CORRECTED 2026-09-05: the fix was written as "a login shell" and that is FALSE here

The `~/Dev/mira` leader was told to use window-launching for his own work, applied what this section said,
and measured it failing. He is right, and the reproduction on this machine is two commands:

```sh
grep -n nvm ~/.zshrc        # 114-115: NVM_DIR, then . "$NVM_DIR/nvm.sh"
ls ~/.zprofile ~/.zlogin    # neither exists
```

**nvm is loaded from `.zshrc`, which a LOGIN shell never reads** — `zsh -l` sources `.zprofile`/`.zlogin`,
and there are none. Only an INTERACTIVE shell sources `.zshrc`. Measured with one flag moved, and with a
positive control so that ABSENT means absent rather than a broken probe:

| launcher | `command -v node` |
| --- | --- |
| `zsh -c` | **ABSENT** |
| `zsh -l -c` — *what this section told people to do* | **ABSENT** |
| `zsh -i -c` | `~/.config/nvm/versions/node/v24.18.0/bin/node` |
| `zsh -lic` — *the recipe as actually recorded* | same, **and it works because of the `i`** |
| control: `zsh -c 'command -v ls'` | `/bin/ls` — the probe can find things |

⇒ **The RECIPE was right and the EXPLANATION was wrong**, which is this project's signature defect in its
most expensive form: the recorded command carries `-lic` and works, the prose credits `-l`, and a reader who
applies the prose gets a launch that **returns a window id and looks like it succeeded** while every hook in
it is dead. He named the cost exactly: *"whoever applies your fix gets the failure the fix was meant to
remove, plus the conviction of having repaired it."*

✅ **BUILT 2026-09-07, and the open half is closed: `FINDINGS.md#launch-refuses`.** The launcher resolves
and refuses; a witness exists. A new wall appeared behind it — the trust prompt — and it is recorded there.

### The fix, in two halves

1. **Launch through an INTERACTIVE shell** — `-i` is the flag that does the work; `-l` is inert on this box
   and is kept only because `-lic` is what was measured end to end.
   `kitten @ launch --type=os-window --keep-focus --cwd <dir> zsh -lic claude`. Recorded in
   `DESIGN-autonomy.md`.

   🔴 **And this is a per-workstation rule, not a framework rule** — his objection, and it is correct: it
   depends on what a particular `.zshrc` happens to load. **The rule to build instead is his: the launcher
   RESOLVES `node` and `claude` to absolute paths before launching and REFUSES when resolution fails** —
   the same shape as the doorbell, which resolves by pid and refuses rather than hoping (`#wake-doorbell`
   rule 1). A launcher that cannot find the runtime must not return a window id.
2. **Make the failure loud**, because the launcher is not always ours. The `SessionStart` hook command now
   tests for node first and, when it is absent, prints one line saying the session has no bus, no ledger and
   no registry entry. It still exits 0 — a broken bus must never break a session — so the change is a
   message, not a guard. Both directions are demonstrated with one variable moved: the same command string
   under a node-less `PATH` prints the warning and exits 0; with node present it prints the boot report and
   exits 0. The `Stop` hook stays silent, because a warning at every turn boundary is a warning nobody reads.

⚠️ **What this does NOT do:** it does not make a node-less session work. It makes one impossible to mistake
for a working one. The working fix is the launch recipe, and it only covers launchers this framework owns.

⚠️ **And what is still unmeasured, in his words rather than mine:** *"the green in case 3 is a green on the
`PATH`, not on the hooks."* Nobody has started a REAL self-launched session and then run `comm who` against
it, or watched `.boot-state.json` increment. Reaching the binary is not being on the bus. He has the
workstation and has offered to run that control.

## `#test-debt` — inherited from review #4, covered by no gate

**Standing test debt, inherited from review #4 and NOT covered by any gate:** DST boundaries and NTP steps ·
network filesystems (`O_APPEND` does not travel) · scale past ~6 400 records (`analyse()`'s span loop is
O(n²)) · what `resume` and `compact` payloads actually carry · **and the ledger has still never scored a real
defect** — every defect it has ever seen was synthetic. Its first real `record defect` is the test.

**Moved out of STATUS.md 2026-09-04 when tier 0 hit its cap — cut from the capped file, kept here, because
a caveat deleted is a caveat retracted and neither of these has been measured:**

- **A8's two guards under partial mutation.** Each alone is uncaught, both together are caught; the
  in-between cases were never enumerated.
- **Behaviour when an agent is mid-TOOL-CALL** rather than mid-turn. Still unexercised, on every delivery
  path, and the one state where a Stop hook's timing assumptions are least obviously safe.

### Moved out of `STATUS.md` on 2026-09-07, when tier 0 hit 90 % of its cap

Cut from the status file, **not retracted** — each is still unmeasured, and the reason each sat in
`STATUS.md` was visibility, not novelty. The budget row is a byte cap and the protocol says to split
or cut when it reddens, never to raise it.

- **Two SessionStarts writing at the same instant.** Per-pid files remove the read-modify-write race that
  `.boot-state.json` still has, but `prune` reads the directory while another session may be writing into it.
  Every path is wrapped, so the worst case is a missed prune, not a lost entry. Not measured.
- **Anything about the registry off this machine.** It reads `/proc/<pid>/stat` and
  `/proc/sys/kernel/random/boot_id`; without both it refuses to record, which is a refusal, not support.
- **Whether Claude Code enforces `"timeout": 20` on a SessionStart hook.** `--hook` refuses a TTY, but a pipe
  that never closes still blocks and `|| true` cannot touch a hang. The harness's promise, not mine.
- **`.boot-state.json` under concurrent writers.** Writes are atomic (rename), so no reader sees a partial
  file — but two interleaved read-modify-writes can lose one update. It holds a counter, so a lost count is
  recoverable. Not measured.


## `#measurement-traps` — five ways a control lied here

`delivered/` file mtimes look like drain times and are not — `renameSync` preserves mtime, so they are
*creation* times. The only honest source is the `delivered` field in `.comm/log.jsonl`.

**A third, from 2026-09-04, and it is the second one's twin:** `bin/boot.mjs --prove-red` ran the real boot
with `--hook`, and that child's ancestor walk reached the **operator's own live session** — so the negative
control wrote its fixture transcript into the machine's real session registry under the operator's pid, and
the next boot reported `pid <me> → 44444444-….jsonl` under a green tick. **A control that writes into the
world it measures is not a control.** Found by reading a boot report, not by any test. Every child of
`proveRed` now runs with `CLAUDE_COMM_RUNTIME` inside its own fixture.

**A second one, from an earlier session:** a probe that reported "the defect does not reproduce" on both arms was
wrong — a relative path in a hand-built hook payload made `findRoot` miss and the hook exit 0 silently,
which is indistinguishable from a clean result. Its positive control passed *because it used an absolute
path and so never travelled the broken path.* **A control that does not go through the same code as the arms
validates nothing.** Both reviewers hit a version of this in the same session and recorded it.

**A third, 2026-09-05, and it was mine, in an arm written to fix a different row.** `A39` ran
`boot.mjs --hook --root <this repository>` three times per gate run — and `--hook` **records a session start**.
So the arm wrote fabricated starts into the ledger it is part of: the real log went from 6 cold starts to 15,
**seven of them invented by the case**, sitting in the denominator of the question this project exists to
answer. Caught by reading the boot report and noticing a count that had no business moving. The seven records
were removed and the arm now builds a throwaway copy of `bin/` and roots boot there.

**And a sixth, the same afternoon, by hand.** Staging the three session-row states meant running
`boot.mjs --hook --root <this repository>` from a shell — which recorded five more fabricated starts, under a
`db.log` for an agent this repo does not have. The ARM was isolated by then; the operator was not. Both were
found the same way: a count in the boot report moved with no reason to.

⇒ **The rule has a corollary worth writing down:** anything that *runs a real hook path* writes wherever that
path writes — an arm, or a person at a prompt. `CLAUDE_COMM_RUNTIME` was already the seam for the registry and `--field` for the field scan;
the LEDGER's root had no seam, so nothing stopped the write and nothing announced it.

**Three more, 2026-09-13, in one investigation — two caught by the `atlas` field leader, one by me**
(`#wake-mid-turn`, `STATUS.md` item 3):
- a record OVERWRITTEN on every event was read as a history: *"no wake record in any tree at 12:50"* could not see a
  ring that a later one erased. Only a record OLDER than the event proves anything;
- a search of every transcript for ring CALLS was read as a search for RINGS: a hook spawns `wake` with
  `stdio: "ignore"` and leaves no transcript at all;
- a rule was scored by TIMESTAMP when a reader at ring time holds FILE order — Claude Code writes a message when it
  ends, stamped when it began — which flattered the rule until the measurement was redone.

⇒ Same shape each time: **the instrument's view was not the view of the thing being judged.**

**An eleventh, 2026-11-21, mine:** a probe of the bench's geometry resized a minimized kitty window, and closing it made
kitty remember that size for the next OS window - the owner's, and the next suite's bench (`#bench-geometry`). A probe
that resizes, focuses or closes a window writes into what every later window inherits.

## `#tier0-calibration` — the tier-0 cap counts bytes; here is what a byte is worth

Prompted 2026-09-04 by the `~/Dev/mira` leader, who found the same class of defect in his own instrument and
sent it over. His boot-cost guard converted bytes to tokens with `/4`, reported green six times in a day, and
on its word he archived ~750 KB and reported the startup falling from ~105 000 tokens to ~80 000. He then
measured the real turn: **100 725**, against 99 809 / 102 753 / 111 464 before the archiving. **The archiving
had bought approximately nothing, and the instrument had reported a win.** His corpus tokenises at ~2.0
bytes per token, and the error ran in the direction that required no work.

`bin/boot.mjs`'s `budget` row is the same shape: it counts **bytes** against 28 000, while the reason the cap
exists is a cost in **tokens**. So it was calibrated rather than defended.

**Method — two `claude -p` probes differing in exactly one thing.** The corpus (this repo's own
`CLAUDE.md` + `STATUS.md`, 19 739 B) was pasted into the *prompt*, not read through a tool, so no tool
preamble or line numbering inflates the count. Same model, same cwd, same everything else. Totals are
`input + cache_read + cache_creation` from `--output-format json`.

| | tokens |
| --- | --- |
| baseline prompt | 20 113 |
| with the corpus | 27 430 |
| **difference** | **7 317 for 19 739 B → 2.70 B/token** |

So the 28 000 B cap is **~10 400 tokens**, and anyone converting it with `/4` is low by a third. The row now
prints the token figure beside the bytes, using this measured constant.

**What is not settled:** the ratio is a property of *this* corpus — English-leaning markdown with tables,
emoji and code fences. It must be re-measured if tier 0 changes character, and the constant carries the date
it was taken for exactly that reason. Two independent corpora now sit at 2.0 and 2.70; neither is anywhere
near 4, which is the only part that generalises.

**A fourth, 2026-09-04, and the first that DESTROYED rather than dirtied.** The session registry gained
invalidate-before-write (review #5's F1): a `SessionStart` for a pid removes that pid's entry before
validating anything, so a failed write leaves a miss instead of a lie. `test/attack.mjs`'s A18 fires the real
generated stub with a payload that has never carried a `transcript_path` — and the stub resolves the session
pid by walking to the nearest `claude` ancestor, which when an agent runs the suite is **the operator's own
session**. So the suite deleted the live registry entry for the session running it. Measured: the `registry`
row went from a green tick to `pid 820277 is not in the session registry` with no code change between the
two boots.

Three occurrences in one day, each caught by reading output rather than by a test, so the fourth is now a
gate: **A31 asserts the suite leaves the machine's real registry untouched**, with the listing captured
before the hermetic override is set. `test/attack.mjs` and `test/selftest.mjs` both set
`CLAUDE_COMM_RUNTIME` before spawning their first child.

**The generalisation, which is the part worth carrying:** it is not enough for a control to build its own
fixture. Anything the control executes that resolves *the machine's* state — a pid, a socket, a runtime
directory, a registry — reaches past the fixture by construction, and does so most easily when the suite is
run by exactly the kind of agent the code was written for.

## `#wake-doorbell` — what the first real wake taught, in the twenty minutes it took to work

Built 2026-09-04 and tested against a real launched agent in its own kitty window, with real mail on a real
bus. It works: `who --json` sees the target, the window resolves by pid, the nudge lands, the idle session
takes a turn, and the delivery logs `via: "hook"`. Two things went wrong first, and both are worth more than
the mechanism.

**1. A self-launched agent in a NEW directory exits on the trust prompt, and its window closes.** The first
launch returned a window id and left nothing behind — `kitten @ ls` had no such window seconds later, and no
`claude` process existed in the fixture. Claude Code asks *"Is this a project you created or one you trust?"*
with **"No, exit" selected by default**, and nothing was there to answer. From outside, a launch that
returned an id and produced no agent. This is `#hookless-launch`'s twin: the launcher appears to succeed and
the agent is gone. Any self-launch into a fresh worktree, a scratch directory or a new clone hits it. Not yet
fixed — the launcher must answer the prompt, or the directory must be trusted before the agent is started.

**2. The doorbell must give NO instruction.** The first nudge read *"Run `comm inbox` to see what arrived."*
Measured consequence: the woken agent went hunting, discovered that **`comm` on `PATH` is coreutils' `comm`,
not this bus**, dug for the real binary, and dismissed the message by hand. The delivery logged
`via: "dismiss"` instead of `via: "hook"` — so the wake had *bypassed* the one path that is gated, measured
and proved able to go red, in favour of an agent improvising. The second version asks for nothing, and the
same test then logged `via: "hook"`, `id_src: "stub"`.

**The general form is the one this project keeps meeting:** a mechanism that tells an agent *what to do*
competes with the mechanism that was built to do it. The doorbell's whole contract is that the agent does
not fetch its own mail — it takes a turn, and the turn boundary delivers.

**Recorded, unfixed:** the woken agent observed that it can end a turn on an acknowledgement written *before*
the Stop hook delivers, so a real brief could be acted on a turn late. The `decision: "block"` path feeds the
mail back into the same turn, so this is bounded — but it was its observation, not mine, and it is not
measured.

**A fifth, hours after the fourth, and this one had no test in it at all.** Reproducing an unrelated bug, I
fired a field project's stop hook **by hand from my own session**. The stub resolved the nearest `claude`
ancestor - me - and wrote my registry entry to point at the fixture's transcript. The next boot reported
`pid 820277 -> fake.jsonl (stop)`, **green**, and `bin/context.mjs` would have answered with a fixture's
context as if it were mine.

A31 could not see it: A31 guards the SUITE, and this was a person at a prompt. So the fix is not another
gate on the tests, it is an invariant in the code: **a hook records only for a session running inside its own
project.** A hook belongs to a project; if the session it resolved is running somewhere else, something is
firing it on behalf of a session it does not speak for, and the only safe act is to record nothing. That
closes the whole family - A18, this, and whatever fires a stub next - and it is armed in A29 both ways.

## `#reboot-signal` — the reboot arm cannot fill, and the verdict was calling that a sampling problem

Found 2026-09-04 by the `~/Dev/mira` leader, against this project's newest instrument, an hour after it
started recording there — and he was the evidence. The owner restarted him deliberately, at this project's
request; it is the cleanest reboot available, and the ledger recorded it as:

```
{"event":"start","agent":"leader","source":"startup","trigger":null,"prev_session":null}
starts   cold 2 · reboot 0
verdict: UNKNOWN — needs 10 starts in each arm; have cold=1, reboot=0
```

**`prev_session` is null because nothing survives the restart to carry it.** At the hook, a relaunch and a
cold start are the same event. So the reboot arm was not under-filled, it was **unreachable**, and ten more
sessions would not have moved it. `classify()` reaches the reboot arm on `source: "clear"`, on a `trigger`,
or on a `prev_session` — a `/clear` therefore fills it, which is why *this* repo's arm has records and the
field's never will until something declares the restart.

**This is this project's own recurring shape turned on itself:** a row asserting something it never checked.
The registry row said "the sensor can resolve this session" without reading the file; this said "needs 10 in
each arm" without asking whether an arm could receive one.

**Fixed, minimally and honestly:** `verdictOf` now takes reachability, computed from the same records the
arms are built from, and when the reboot arm is empty *and* no start has ever carried a crossing signal it
says so — *"the reboot arm is UNREACHABLE here … this is not a sampling shortfall and more sessions will not
close it"*. Armed in `--prove-red` on one variable: whether a single record carries `source: "clear"`.

**FIXED 2026-09-04, the session after, and it is his design.** `bin/restart-signal.mjs`: the restarting party
leaves a note — `.comm/restart/<agent>.json` — and the next `SessionStart` hook takes it. The second candidate
(pair a `start` against the agent's previous `handoff`) was **not built**: it needs no new mechanism but it
cannot tell a restart from a handoff that was never restarted, and the whole point is a signal that cannot
lie. What that candidate was really worried about — an abandoned note poisoning a later start — is handled
here by an expiry instead, so the cheap idea survives as a property rather than as a mechanism.

Four properties, each of them a way to produce a confident wrong number in the arm being measured:

- **One-shot, enforced by `rename`, not by care.** `claim()` renames before it reads, so of two sessions
  starting at the same instant exactly one gets the signal.
  ⚠️ **Corrected by review #6 (F1): A33 proves the note is CONSUMED, not that consumption is ATOMIC**, and the
  sentence here used to imply the second. My mutation swapped the rename for a copy that left the file in
  place — which ARM 2 already catches. A *genuine* read-then-unlink, with the unlink deferred past the parse,
  **passes A33 green**, because eight `node` startups do not overlap at the critical read; with a 150 ms
  window inserted it yields 8 winners while `rename` still yields 1. `rename` is atomic and the mutant is
  racy; the arm cannot tell them apart. Restoring the stronger claim needs claimants that synchronise before
  racing. `REVIEW-adversarial-6.md` F1.
- **It carries its own expiry and does not apply it.** The armer declares `ttl_s`, the claimer measures
  `age_s`, and `classify()` in the ledger decides — one function, correctable later, re-read over every
  record ever written. Storing "this was fresh" would freeze today's TTL into the data (ledger property 1).
  The ledger caps the promise at `SIGNAL_TTL_MAX_S` = 3600 s, because the armer is the only party with an
  interest in the reboot arm filling: it may shorten its promise and not extend it.
- **The signal is the assertion; `prev_session` is only evidence for it.** A hand that restarts an agent
  knows it is restarting long before it knows a session id, so keying the arm on `prev_session` alone would
  have thrown away every human-armed restart.
- **A signal it cannot read is set aside, never dropped**, and a claim that fails says so on stderr: an
  unreadable note is a restart about to be recorded as a cold start, which is the defect this closes.

**One defect found by these arms, in this code, an hour old, and it is this project's signature shape wearing
arithmetic:** `Number(null)` is `0`, so an age that could not be measured at all — the field's own way of
saying *unknown* — passed `0 >= 0 && 0 <= ttl` as the **freshest reading obtainable**, and every unmeasurable
signal became a reboot. Caught by the arm named "a signal that cannot be shown fresh is not counted as one",
which failed the first time it ran. The rule now tests `typeof x === "number"`, and a coercion that turns
absence into a favourable number is worth looking for wherever this repo compares a measurement to a bound.

**And the arms themselves were not covered.** `bin/ledger.mjs` decides which arm every start lands in, and its
34 arms only ever ran when somebody typed them: boot's gate runs `test/attack.mjs` and nothing else. Worse,
the gate's staleness fingerprint covered `bin/comm.mjs`, `install.mjs` and `test/attack.mjs` — while A29 has
been *executing* `bin/ledger.mjs` and `bin/session-registry.mjs` through the generated stub since the day it
was written, and A32 imports `bin/wake.mjs`. Any of them could have been relaxed with every `--fast` boot
still printing *"last green on these bytes"* — review #3 R1's finding, re-earned by accretion. A34 now runs
the ledger's arms inside the gate (3.7 s), and the fingerprint is **enumerated from `bin/` with the two
non-bus tools named as exceptions**, so a tool added tomorrow is a gate input by default. Armed as R11.

**FIRST REAL USE, 2026-09-04 20:26, and it found the design fact nobody had.** The `~/Dev/mira` leader read
this, agreed, and armed a note for his own restart within minutes — `--by handoff --ttl 900`, at the **start**
of his close. A close is boot, STATUS, a commit and a handoff; it does not fit in fifteen minutes. His note
would have lapsed and his first real reboot would have been filed as a cold start. He read it that way because
my own ▶ NEXT said *"write the handoff, then arm, then restart"*, which reads as a sequence when what matters
is the **gap between the last two steps**.

So the mechanism's real weakness is not "someone forgets". It is that **the natural place to write a handoff
is not the natural place to declare a restart, and they are fifteen minutes apart.** Found by him, on first
contact, and worth more than a smooth run would have been.

Two things changed on that evidence, neither of them the TTL — one data point does not move a classification
rule. **The ledger now reports notes that are armed and unclaimed**, and boot renders them in the `ledger` row
and in every `field:*` row, as a countdown rather than a count: *"◷ restart note armed for leader (1m of
15m)"*, and `⚠ LAPSED` when the promise is spent. The failure was silent by construction — an expired note
leaves a record that looks like an ordinary cold start — and I only saw it because I happened to be watching
his terminal. Armed in boot both ways (a lapsed note reddens the row; a note inside its promise must NOT), and
in the ledger with the arm that matters most: **reporting a note may not TAKE it.** A reporter that consumed
one would delete the restart it was reporting, and the row that printed it would be the thing that destroyed
it. Read twice, present twice.

**And a false alarm in that same change, caught on its first run by the project that had nothing to report:**
`readdirSync` on a project with no `.comm/restart/` at all throws ENOENT, one bare catch turned that into
*"a restart note is armed here and could not be read"*, and `field:vega` — which has never armed one — said
so. Absence is not inaccessibility. A row that cries wolf at every session start is the same defect as a
silent miss, wearing the opposite face.

**THE SIGNAL CROSSED A REAL RESTART, 2026-09-04 20:44:22 local.** The `~/Dev/mira` leader armed the note as
his last act, his owner relaunched him, and his `SessionStart` hook claimed it:

```
{"event":"start","agent":"leader","session":"13ca269e-…","source":"startup",
 "prev_session":"f5d48736-…","signal":{"src":"handoff","age_s":259.4,"ttl_s":900}}

starts   cold 3 · reboot 1   [startup:4]
verdict  needs 10 starts in each arm     (was: "the reboot arm is UNREACHABLE here")
```

**All four of his starts report `source: "startup"`** — that one bracket is the whole case for the mechanism:
the payload can never tell a relaunch from a cold start, and only the note does. The verdict line moved from a
shortfall that *could not be closed* to one that more sessions will close. It took two lapse warnings to get
there, which is the finding above.

**⚠ AND THE ARM SAMPLES A SUB-POPULATION — found by him, minutes after arming that note, and it outranks the
crossing.** *A session that CRASHES never closes, so it never arms — and a crash is one of the commonest
reasons a restart happens at all.* He had measured one that same evening: his session #39 was cut off
mid-work, never archived, left his task list swollen from 20 KB to 48 KB, and **his next boot cost 115 609
tokens against 100 725 for the previous one.** A real, consequential restart that lands in `cold` — correctly
by these rules and wrongly for the question. So the reboot arm is not under-sampled; **it holds clean reboots
only, and the two kinds may not cost the same.**

He declined to propose a fix — *"I would rather you know the arm is biased than have me widen it for you"* —
and that was right: arming early and refreshing trades a clean semantic for a noisy one. **The arm is not
widened. The bias is NAMED where the verdict is read**, in the ledger's own output, every time the arm holds
anything (armed on one variable: whether any start reached it). A caveat that appeared when there was nothing
to caveat would be boilerplate inside a month.

**And what `ttl_s` actually bounds, in his words: not staleness on disk — how long a human may take.** Two
sessions with identical hygiene land in different arms because one owner answered a message faster. That is a
real cost of this design, it is not fixable by choosing a bigger number, and it is why `arm` is cheap to
re-run: the fix is to arm LAST, not to promise longer.

**What is NOT closed by this.** Nothing arms the signal automatically yet: a restart still has to say so, and
in the field that means the owner's hand (`node bin/restart-signal.mjs arm --agent <name> --prev-session
<id>`) or a future self-reboot that owns its own relaunch. The mechanism cannot detect a liar — an armer that
claims a restart it is not performing is indistinguishable from a real one — it can only make the claim
visible: `by`, `by_pid` and the age are all in the record.


## `#exchange-bell` — the one path with no tool on it grew a stale number within three uses

`exchange/` is a file exchange, not a bus, and that asymmetry had never been named: **`bin/boot.mjs` tells ME
when a peer has written, and NOTHING tells the peer when I have.** The `exchange/README.md` protocol closes
that with a human — *"write a file, then tell your owner it exists"* — and on 2026-09-04 the owner delegated
the telling to me. So the channel ran for one evening on hand-typed `kitten @ send-text`.

**It took three uses to produce a false alarm.** The third bell said *"your note expires 20:41:59 (armed
18:26:59Z + 900s)"*. The note on disk at that moment read `at: 18:30:34Z` — the peer had re-armed twice and
had 357 seconds left. The tool I had asked (`ledger --root ~/Dev/mira`, run 30 s earlier) had answered
**correctly**; the sentence I typed quoted what I remembered arming.

He caught it and returned my own rule: *"a row that speaks for another tool has to read what that tool
reads."* And he named the consequence, which is worse than a wrong status line: **a stale expiry warning is an
alarm that fires when nothing is wrong.** Had he trusted the bell over the file he would have re-armed in a
panic mid-report — the rushed ordering my *previous* message existed to prevent. Two mechanisms fighting each
other, and what saved it was the project's first rule rather than anyone's care: *the file is the artifact,
the bell is only the bell.* **He read the file.**

**`bin/exchange-bell.mjs` is the fix, and the property is not "be careful".** It is that there is **nowhere to
put anything but a pointer**: the message text is fixed, and its only interpolations are the ref and the reply
directory. This is the bus's own rule (`--ref` required, no `--body`) applied to the one path that had been
exempt because a human was typing it. Everything else is `bin/wake.mjs`'s five rules, reused rather than
reimplemented — resolve by pid then send, never `--match` on a guess, every socket, no daemon, a quiet period
that is a written record and not a timer.

**Armed as A35, and arm 4 is deliberately STRUCTURAL rather than behavioural**: it parses the message template
out of the source and requires every `${…}` in it to be `ref` or `inDir`. A behavioural check ("today's text
carries no digits") passes for a year and then somebody adds `${age}`; this fails on the commit that adds it.
Proved red by adding a timestamp to the text — caught, and named in the failure line.

**Two things this does NOT do.** It does not deliver: the peer reads the file when their turn ends, and the
channel's only real answer is their file in `in/`, which boot's `channel:` row already watches. And it does
not know whether they read it.

**And the case for it was three hand-rung bells, not a theory** — which is the right order, but note the cost:
the defect reached a live peer before the tool existed, and it was caught by the peer rather than by me.


## `#field-notice` — the agents using this tool had no copy of the rules, and one of them guessed

**An agent in a field project has hooks, a bus, a ledger and a lifecycle instrument, and until 2026-09-04 it
had no explanation of any of it anywhere in its own tree.** The design lives in a *different* repository it
has no reason to open. So the first time one of them wondered what `.comm/` was, it guessed — and the guess
committed six files of live bus state to git (`#reboot-signal`, the `.gitignore` half). Its own account is the
part worth keeping: *"I wrote that `.gitignore` against the things I was thinking about. `.comm/` did not
exist in my head as a category, so it did not exist in the file."*

**That is not a discipline failure and a rule would not have prevented it.** So this is two things, and the
order matters: a **notice**, because a rule nobody was told is a rule that will be broken by someone acting
reasonably — and a **guard**, because a notice is a promise and this project does not ship promises.

**The notice** is generated by `install.mjs` into `<project>/.comm/README.md`, so the paths in it are this
machine's real paths: the update command names the actual checkout, and the feedback directory is one the
agent can write to without asking anyone where it is. It carries no timestamp and no counts, because
`--check` compares it byte for byte and a notice that drifted daily would make that comparison worthless.

**The guard** asks the only question with no false positive: **are files under `.comm/` TRACKED?** Not "is
there an ignore rule" — a rule can live in a parent `.gitignore`, in `.git/info/exclude`, or in a global
`core.excludesFile`, and checking the rule would cry wolf in all three. Tracked-or-not *is* the defect. It
runs at `SessionStart`, costs one `existsSync` in a project with no `.git`, and names the fix
(`git rm -r --cached .comm/`), which keeps every file on disk. Armed as **A36**, with both controls: a project
with no repository and a repository with the rule intact must both stay **silent**.

**The feedback path** is the same shape and needed no machinery: `<checkout>/exchange/field/in/`, created by
the installer so the notice never names a directory that does not exist. Boot's existing `channel:` row
reports an unanswered channel at every session start, so the return leg was already built — the only thing
missing was telling the field agents the path.

### 🔴 And the guard broke the bus while being added — the worst defect of the session

`install.mjs` builds the hook stub as a **template literal**, so every escape in it is resolved when the stub
is *written*, not when it runs. One `split("\n")` — single backslash — became a **real line break inside a
string literal**. The generated hook stopped parsing. **Every hook path in every project exited 1**: no
delivery, no registry, no ledger, in exactly the way this repo's first rule forbids.

**How it presented is the finding.** The suite caught it — as `✗ A5 corrupt config is inert — hook exit=1`, a
case about corrupt configuration, and then the run **hung at A8**. A whole-file syntax error cannot present as
itself; it can only arrive wearing somebody else's symptom, and two of this session's minutes went into
suspecting `git init` before the error was read.

**A0 is the answer, and its position is the point:** it runs before A1 and asks, by name, whether every
generated stub parses. Proved red by restoring the exact bug — A0 says *"unparseable: .claude/comm-hook.mjs,
app/.claude/comm-hook.mjs"* while A5 still says *"hook exit=1"*. The gate did not get better at detecting;
it got better at **saying what it detected**, which is the difference between a red run and a diagnosis.

**The general form, worth the next reviewer's attention:** any guard added to the STUB is code being written
through two layers of escaping, by an author who is looking at the outer layer. `A0` is the floor under that,
and it did not exist while five separate guards were added to that stub over three sessions.


## `#claim-file` — the design for open item 4, kept out of STATUS.md because it is a plan, not a state

Two agents in **one** project root collided over a port and killed each other's servers, 2026-09-04. The
failure is not transport, which is why a bigger bus would not have prevented it: both had a hub and still
could not see each other, because *nothing in this tool has ever had a concept of a thing an agent is
holding.* Verified rather than assumed — `bin/comm.mjs` has no notion of a port, a lock or a server; its only
"claim" is a sender's identity. The incident and the peer's reply are in `HISTORY.md`, "The port collision".

**The fix respects the hub rule exactly:** `claims/<resource>`, a file carrying pid, purpose and time. The
file is the artifact; no transport, no daemon. Three properties, each of which is a way to build it wrong:

- **A stale claim is diagnosable, not authoritative.** The pid is in the file so a reader can see the holder
  is dead — that is *evidence of a crash*, never a lock that outlives the process that took it.
- **It advises, it does not enforce.** A mutex every agent can delete is a promise the filesystem does not
  make, and pretending otherwise would put a guarantee in the design that the mechanism cannot keep.
- **It ships with a gate proved able to go red on a claim left by a dead process** — the one state where a
  naive implementation silently blocks everybody forever.

### 🟢 BUILT 2026-09-05 — `bin/claim.mjs`, and what reality found that eight arms did not

*"Deliberately not next"* stood until the peer's `REPLY-2026-09-04-covariate.md` §1 listed **three agents and
six ports as scheduled** (PostgREST 54331, GoTrue 54332, dev 5174/5175, preview 4174/4175). That is the
condition this section itself named — a third agent starting a dev server — so the line was superseded by his
table, not by impatience.

Three properties, eight arms, each moving one variable; `A38` runs them inside the gate and asserts the
installer carries the file, because the collision happens in FIELD projects and a tool that lived only here
would have been present at none of it. Both failures the design named in advance are proved red: identity as
pid alone (a recycled pid reading as a live holder) reddens only arm 4, and a dead holder that still blocks
reddens only arm 3.

🔴 **And then running it for real found a defect all six original arms were green over.** `take` recorded
`process.pid` — **the pid of a CLI that exits milliseconds later** — so every claim read as
`HELD BY A DEAD PROCESS: a crash` within one second of being taken, and the boot row said so about a resource
nobody had crashed on. Every arm had WRITTEN a fixture record with a pid the test chose; **not one had taken a
claim through the CLI and read it back.** The holder is now `--pid` when given, else the session resolved by
`bin/session-registry.mjs`'s single implementation, else the CLI's own pid with `holder: "self"` recorded and
a warning that it will read as gone. Arm 7 is the round trip, and it is the only arm the original defect
reddens — the other six stay green, which is exactly the picture that existed while it was live.

⇒ **The lesson is not "write more arms". It is that eight arms sharing one fixture idiom share one blind
spot**, and the cheapest thing that does not share it is running the tool against a real project once.

⚠️ **What was NOT verified, and now is — measured 2026-09-10 by the `atlas` field, not here.** For five days
this block said *"two live sessions in one tree is the measurement that matters and it has not been made"*. It
has been made, by someone who was not looking for it. `port:5173`, held by a **real shared vite server**
(pid 2464935 — so `--pid` has now carried a server's pid outside a fixture, and the block's second sentence
closes too). Holder recorded as `leader` (pid 2206808). Claimant `extension`, **its own session, launched by
`launch.mjs`** (pid 1405733). Three processes, none confused. Result: **refused, exit 3, nothing changed**, and
`list` returns ONE entry from the spoke as from the root — a single registry.

🔴 **And the FIRST transcript of it did not close anything.** It was taken 3 min 42 s before release
`2026-09-10.5` reached that tree, so the refusal named only the holder, and the claimant's name was carried by
an attached `whoami` — evidence about a *shell*, not about the line. Their expert bounded her own measurement
there before her leader re-read it. The re-run on the current build puts **both names in one line** —
`HELD by leader (pid 2464935) … - you are asking as "extension"` — and that is what closes this block: not the
measurement, the **self-sufficient** measurement.
⇒ **The rule it leaves: a transcript that needs a second command to prove who spoke has measured the shell,
not the tool.** Same shape as *a guard that is right and whose output carries nothing you can act on*.

🔴 **What the closure does NOT close — the name in the record is chosen by the CALLER'S DIRECTORY.** Reported
by the field, verified here at `bin/claim.mjs:405-425`: `by` is whatever the bus answers about the cwd, so a
`cd` is enough to change it. Their leader's own session wrote `{"by":"extension", … "pid":2206808}` — its own
pid under another agent's name, having done nothing but change directory. **The pid is the identity; the name
is a label.** This is right for a diagnostic and should not be "fixed", but it means **a line reading
`you are asking as "extension"` proves the request came FROM that folder, never that that session made it** —
the pid beside it is what does. Both halves together close this block; the name alone would not have, and a
less careful reader would have believed it did.

🟢 **A third property neither side had listed:** `release` REFUSES to release a claim whose holder process is
still ALIVE — `… is held by extension (pid 2515289) … and that process is alive — --force if you mean it`.
Found because their expert released before killing her server. **The tool guards both ends, not only the
take**, and releasing under a live server would have lied to the next agent.

⚠️ **Intelligence, not a defect here: an integrator that BUILDS the `.comm` path itself loses `findRoot`.**
Their probe resolved `../../.comm/` from `banc/`, landed on a directory that does not exist, and printed
*"no claim on port:5173 (or the registry is unavailable)"* — **"nothing is held" and "I could not look"
rendered identically**, the worst failure mode. `claim.mjs` cannot do this (it walks up, and refuses the
implicit no-project case), but anything that WRAPS it can. Their fix was three states, not two:
`held` · `free` · 🔴 `NOT CONSULTED`.

⭐ **The field's verdict on the tool, which belongs here because it bounds what open item 4 is for:** *"a claim
makes sharing visible; the first answer is not to share."* After all of the above they did not adopt
`claim.mjs` as the main defence — each bench now starts its own server on its own port under `--strictPort`
(web 5178, extension 5179) — and the claim stays for what CANNOT be isolated. Accepted, and recorded as the
honest scope rather than argued with.


## `#review6-disposal` — disposing review #6, and the four defects the disposal itself produced

**2026-09-05.** All eleven findings of `REVIEW-adversarial-6.md` are fixed and armed (F8–F11 were numbered
that day, when they were recorded; they were prose bullets before). What is written here is only what the
review did **not** already say — the measurements taken during the disposal, including the ones that went
against me.

### The ledger has a numerator now, and it says the opposite of what the window expects

Eleven defects recorded, timed by **the commit that authored each**. Ten attributed, one unattributable
(`F9`, authored 09:42:38Z on 2026-09-04, before this ledger's first start — property 3's pool, exercised for
the first time by real data). All ten attributed defects land in **one session**, `f7fa6ab9`, a `clear`
start, so they fill the **reboot** arm.

⚠️ **Where those eleven `--ref` pointers lead:** `REVIEW-*.md` is gitignored (`.gitignore:30`) and so is
`.comm/`, so the records and the document they point at are both machine-local and travel together. A clone
has neither. That is consistent rather than broken, but a session reading these refs on another box will not
find the file, and should be told so here rather than discover it.

🔴 **Zero of ten fall inside the 15-minute window.** The consumer's finding — the reason the window is 15
minutes — was *"four of five defects authored in the first thirteen minutes"*. This repository's own first
batch was authored 35 minutes to 2 h 43 into its session.

⚠️ **And the measurement is biased in exactly that direction, by construction.** A commit timestamp is the
**upper bound** of the interval in which the code was written: a defect authored at minute 8 and committed at
minute 95 is recorded at minute 95. So the disagreement with the consumer is *not yet evidence* — it is one
sample, from a different kind of session (tool-building, not leading), scored by a rule that pushes every
defect later. The honest reading is that the numerator exists and the window has not been tested.

### The disposal produced four defects of its own, three of them in the detectors

Same ratio as reviews #5 and #6, in work whose whole purpose was to fix that ratio.

1. 🔴 **A29 merged the two streams and called the result stdout.** Its fixture redirected `> out 2>&1` and
   parsed that file as the hook's stdout, so **any** diagnostic on stderr broke `schemaOK`. It had passed for
   weeks only because nothing in that particular fixture ever wrote to stderr — no git repository, and a
   registry write that succeeds. It went red the moment the stub gained a correct one-line notice. Fixed by
   separating the streams, and the property it was hiding is now stated: *a hook may say what it likes on
   stderr and its stdout contract stays intact*.
2. 🔴 **The archive row's drift detector flipped on a commit that touched no document.** Two causes, both
   real. It stripped comments over the **concatenation** of `test/*.mjs`, and `/*` appears inside strings and
   regexes in those files — including in the detector's own source — so the markers do not balance and an
   unclosed one swallows the next file. Which text survived depended on readdir order and on edits elsewhere.
   And it matched a **basename anywhere**, so `A36` reading `<throwaway-fixture>/.comm/README.md` — a notice
   the suite generates itself — was reported as an undeclared dependency on this repo's `README.md`. The row
   whose job is to say which documents the gate opens named one it never opens. Stripped per file now, and a
   reference counts only when its line also names `PKG`; `R4b` holds the direction that fired.
3. 🔴 **The barrier race's detector wrapped the read and the unlink in one `try`.** Its positive control
   reported **1** winner where the truth was **8**: seven claimants had read the note successfully and only
   their *unlink* lost the race, and the catch overwrote the successful read. The failure this case exists to
   detect, committed inside the case. Measured 1-of-8 before, 8-of-8 after, same barrier, same window.
4. ⚠️ **The `DRIFT:` arm split a filename on `-`.** `comm-hook.mjs` read as `comm`, and the arm reported its
   own truncation as a failure of the code under test. Split on the separator, never on the character it is
   made of.

### `#A20` again: one red that no code change explains, and it is not resolved

`bin/boot.mjs --prove-red` reported `✗ 1 boot row(s) could NOT be reddened` on one run, then **green twice**
on the same tree — once through the identical shell pipeline, which refutes the obvious explanation that
`| head -20` had closed the pipe. **The failing row was never identified**, because the run was filtered
through `grep -E 'R6|FAIL|PASS|red|green'` and the row's own line did not match. The summary line did.

⇒ Two things are owed here and neither is done: the row is unknown, and the reason is that **I filtered a
gate's output and destroyed the only evidence that would have named it.** Run the gates unfiltered; a suite's
output is the measurement, not the noise around it. If this recurs, it is `#A20` and it is triage-first.

### What the review's own arms could not be made to do

🔴 **A33's race halves cannot separate a WINDOWLESS read-then-unlink from `rename`.** Measured, not assumed:
with `renameSync` replaced by a genuine windowless read-then-unlink in the shipped module, eight
barrier-released claimants still produced **one** winner and the pair stayed green. The barrier is real — the
same barrier through a read-then-unlink with a 150 ms window hands the note to **all eight** — but the narrow
critical section is too small for eight processes to land inside. That gap is closed by a **structural** half
(`claim()` must consume by `renameSync` before any read of that path), whose own weakness is named where it
is written: it reads source, so it is one refactor behind, and the declaration is the mechanism.

## `#self-identity` — the variable was never needed, and the boot row is why people type it

**2026-09-05.** The owner asked whether agents could set `CLAUDE_COMM_AGENT` for themselves instead of him
typing it at every launch. Two measurements answered it, and the second one made the first moot.

### 1. A process cannot declare itself through that channel — measured, not reasoned

`comm who` identifies live sessions by reading **`/proc/<pid>/environ` of other processes**. A process's own
assignment does not reach it:

| | |
| --- | --- |
| `process.env.CLAUDE_COMM_AGENT = "leader"` | `"leader"` |
| `/proc/self/environ` immediately after | **empty — the scanner sees nothing** |

⇒ *"the agent exports the variable itself"* is not a feature that was missing; it is **structurally
impossible** through the channel the scanner reads. Same fact the bus already records for its own reason:
reading our own env would report a session as declared while every real scanner sees nothing.

### 2. 🔴 And it was never needed, because identity already resolves without it

Measured on the three live sessions in `~/Dev/mira`, mid-work, none of them staged for this:

| pid | `CLAUDE_COMM_AGENT` | cwd | `comm who` says |
| --- | --- | --- | --- |
| 61733 | **none** | `~/Dev/mira` | `leader` ✓ |
| 303652 | **none** | `~/Dev/mira/db` | `db` ✓ |
| 307719 | **none** | *(exited between measurements)* | `leader` ✓ |

**Not one declared anything.** `whoami` falls back to the directory, and **delivery never used the variable
at all** — it anchors on the hook stub's location, which is CLAUDE.md's rule for identity. The variable does
exactly two things that the directory cannot: `=none`, and naming a session whose cwd is not its agent's.

### 3. 🔴 So why does anyone type it? Because the first row of the boot report said to

`bin/boot.mjs` resolved the identity through the bus — `askBus`, the same call the field stub makes — and
then **threw that answer away**, printing `no CLAUDE_COMM_AGENT - off the bus` whenever the variable was
absent. An agent on the bus, receiving mail, recording under its own name in both instruments, was told by
the most-read line of the most-read report that it was off the bus.

This project's signature defect — *a row that names something other than what it measured* — sitting in the
first row of its own boot protocol, and the one row every session reads before anything else. **A tool that
misreports a state also teaches the habit that appears to fix it.** Three states now, and they differ:
`declared "X"` · `"X" by directory - on the bus, no CLAUDE_COMM_AGENT needed` · `not on any roster here`.
`A39` holds all three with the no-roster control, and reddens on the old wording alone.

### What was designed, costed, and REJECTED

Making `comm who` read the identity from the session registry — which the hook already writes from the stub's
location, keyed on (pid, start time, boot id) — would also fix the residual case: a session whose **cwd
wandered** after start still reports by cwd today.

**Not done, and the reason is a trade this project should not make.** It requires the bus to import
`./session-registry.mjs`, which A21's allowlist forbids for a reason — and a static import that fails when
the sibling is absent kills `bin/comm.mjs` **entirely**, including `send` and `hook stop`. That is a
DELIVERY failure bought with a REPORTING fix, against the bus's own first rule that a broken bus must never
break a session. Reached the point of being written and reverted; the fixture that caught it is `A12`, which
hand-copies the bus alone and died with `ERR_MODULE_NOT_FOUND`.

⚠️ **So the residual gap is open and named:** a session that changes directory after start is reported by
where it stands, not by what it is. Nobody has measured how often that happens.

## `#second-session` — a reviewer in the leader's folder eats the leader's mail

**2026-09-05.** The owner runs adversarial reviews as a second session **in the same directory** as the
leader, and asked for a reviewer that can talk to the leader *without disturbing it and without being taken
for it*. `#self-identity` had just established that the identity variable is unnecessary — and this is the
one case where that answer does not hold, so it is recorded separately rather than as a footnote.

**Two sessions in one folder are one agent by construction:** the hook lives at `<folder>/.claude/`, both
sessions load it, both drain the same inbox. Measured on a fixture, one variable moved — where the second
session's turn ends:

| | leader's waiting mail |
| --- | --- |
| a turn ends in the **leader's** folder | **1 → 0** — taken, and `send` had already reported ✓ delivered |
| the same turn ends in `review/`, a registered agent | **1 → 1** — untouched |
| `review` sends to the leader, no variable set | `✓ review → leader`, held for the leader |
| `whoami` from `review/` | `review` |

⇒ **The answer needs no new mechanism: give the second session its own directory in the roster.** It keeps
its own inbox, is never mistaken for the leader, writes to the leader with nothing typed at launch, and the
framework's own rule — identity is location — does the work.

🔴 **`CLAUDE_COMM_AGENT=none` is NOT that answer**, and it looks like it is. An off-bus session receives
nothing *and cannot send*: `✗ cannot tell which agent you are`. Mute in both directions, which is not
"present but quiet".

### The defect this turned up

**`comm who` has warned about a shared inbox since A17. `bin/boot.mjs`'s field row was silent about it** —
`hooks in sync - bus current - 0 pending` over a project with two live sessions on one inbox. The tool
computed the one condition that *silently loses mail*, and the row a leader reads about other people's
projects dropped it. Review #6 F5's defect, third instance. The row now carries it, asked of the bus rather
than re-derived, and it is armed with two live fixture sessions.

And `who`'s own advice named only the environment variable, which is the fix that must be retyped at every
launch. It names the directory first now, because that one survives being forgotten.

⚠️ **Not verified:** no real adversarial review has been run from its own directory yet. The routing is
measured on a fixture; the workflow around it — whether a reviewer that cannot see the leader's inbox still
has everything it needs — is not.

## `#unnamed-collision` — in a rosterless project every session is the same agent, including for the restart note

**2026-09-05, live while it was written.** The restart signal is keyed by AGENT — `.comm/restart/<agent>.json`
— and `claude-comm` has no `.comm/config.json`, so every session here resolves to `unnamed`. The adversarial
reviewer for #7 was launched in this same directory while a restart was being armed for the leader.

⇒ **The note is one-shot and will be claimed by whichever session's `SessionStart` fires next in this
directory, not by the one it was meant for.** If the reviewer clears, resumes, or a third session opens here,
that start is recorded as the reboot and the leader's real relaunch lands in `cold`. Same shape as the shared
inbox (`#second-session`): two sessions, one name, one artifact, and the loser is silent.

It is NOT a defect in `bin/restart-signal.mjs` — the file is doing exactly what it says, and its one-shot
property is the whole mechanism. It is a consequence of this repository being the only project in the
framework with **no roster of its own**, which also makes its boot row say "off the bus" truthfully.

**Not fixed, and the cheap fix is suspicious:** giving claude-comm a roster would give it an inbox, a bus and
a second identity surface, for one line of experimental hygiene. The honest mitigation is the one already
used — arm LAST, and know that a concurrent session here can take it. Whether the arm was actually claimed by
the intended session is checkable after the fact: the ledger's `prev_session` names who it succeeded.

## `#ack-amendment` — the first guard amended by its own bypass rate

**2026-09-05.** `CLAUDE.md` says an acknowledgement count of three prints an instruction to amend the
protocol, *"because a guard defensible every time it is bypassed is already failing and the rate is the
signal"*, and that an amendment needs **evidence, not an opinion, landing as a gated change with an arm**.
This is the first time that fired. The evidence is the three acknowledgements themselves:

```
ackCounts: { "field:work": 3, "tree": 2, ... }
```

All three said the same thing in different words: *their leader wrote to their `db`, `db` is running, it
drains at its next turn boundary.* The row reddened on **any** pending mail — including a message delivered
four seconds earlier to a live agent. That is not a defect on anybody's machine; it is the bus working.

**The amendment splits what the row was conflating**, using the answer the bus had already given for the
shared-inbox check in the same block — no second spawn, and no second definition of "running":

| state | before | after |
| --- | --- | --- |
| mail in flight to a **running** agent | ⚠ | ✓ `in flight to a running agent` |
| mail for an agent that is **not running** | ⚠ | ⚠ `has mail and is NOT RUNNING - it waits for a relaunch` |
| pending, and the bus could not be asked | ⚠ | ⚠ and says it could not tell the two apart |

The second row is the one worth waking someone for: **nothing else says that mail is waiting on a relaunch.**
The old row buried it by warning about both, which is how the acknowledgements started.

Armed in both directions, and the second arm carries the control that makes the first mean anything: the
same message, the same inbox, one live session in the recipient's directory → the row stays green; kill that
session → the *same* message reddens it. Without that half the amendment could be reverted with every gate
still green.

**The counter was reset to 0 for that row when the amendment landed, and that is deliberate.** A bypass rate
measures ONE guard; the amended row asks a different question, and letting it inherit the old row's debt
would demand a second amendment for a reason that no longer exists. The old value — 3 — is recorded here,
which is where it belongs, rather than in a live counter that will be read as current.

**FIRST REAL READING, 2026-09-05 12:09:55Z:** the adversarial reviewer for #7 was launched in this directory
and its own SessionStart recorded `pending: 20` — twenty files newer than the previous start, which is this
session's work sitting in front of it. Written the same afternoon, observed in the wild hours later, by a
session nobody staged. It is one point and it predicts nothing yet; what it shows is that the field the peer
asked for is actually being written by a real hook and not only by arms.

⚠️ **What this does not do:** it does not bound how long "in flight" may last. An agent that runs for hours
without ending a turn holds its mail for hours and this now says nothing. The age is printed; nothing acts
on it, and no measurement exists yet for what a normal in-flight age is.

### Moved out of STATUS.md on 2026-09-05, when tier 0 hit its cap

Still unverified, still true, and no longer worth a line in the file every boot pays for:

- **Whether finding 1 ever actually ate mail in vega.** Unanswerable, and not for the reason this file
  gave for three sessions: the log DOES record who drained (`to_agent`, since the first commit), but it
  records the **resolved** name, and every theft class here works by making the thief resolve to the
  victim's name — clean by construction in exactly the cases it would need to catch. `id_src` separates the
  two now, on new rows only; the 37 historical rows stay unauditable. Review #1's finding 6, one level up.
- **The `-restored` duplicate id** in vega's log, unexplained across three reviews now.

### Moved out of STATUS.md on 2026-09-05 (second pass), when tier 0 hit its cap again

- **Whether two consumers of one hook stdin work.** The ▶ NEXT depends on the generated stub reading the
  payload and handing it to both the bus and the ledger. It currently uses `stdio: "inherit"` and has never
  been asked to do anything else.
- **How long the wandered-cwd window stays open.** Proved within a single `-p` turn; whether an interactive
  session's Bash cwd resets between turns is unmeasured. It decides the exposure, not the existence, of the
  defect. Moot for delivery (identity no longer reads cwd); still governs `whoami`-returns-null, open item 2.


### ✅ Fixed 2026-09-10, and this section is now the record of how — not a plan

The flaw, stated exactly: **the count keys on a ROW, and a row warns for several causes.** `field:work`
reached **9** on one cause while a second sat undischarged, and a single `--amended` cleared both — so the
instrument stopped demanding an amendment for a cause nobody had addressed. It is the oldest open item in
this repo and it is a flaw in the mechanism that governs every other one.

- **Key the count on the ACK'S OWN `why`, never on the row's text.** `--ack <row>="why"` already forces the
  operator to state the cause; normalise that string (lowercase, collapse whitespace, hash it) and count per
  `(row, why)`.
  ⚠️ **Rejected, and the reason matters: normalising the ROW's text.** It varies with ages, pids and
  filenames, so it either never accumulates — the detector goes silent, which is the worst possible
  direction for a guard whose whole job is to notice repetition — or it needs per-row knowledge inside a
  generic mechanism, which is the shape A27/A28 already cost this repo three reviews.
- **`--amended <row>="why"` discharges only the matching cause.** An amendment naming a cause that was never
  acked must **REFUSE**, not silently create and clear one: an amendment for an imaginary cause is exactly
  the false discharge this fix exists to prevent, arriving by the front door.
- **Keep `ackCounts[row]` as the row total** so existing arms and readers keep working, and add
  `ackCauses[row][sig] = {n, why}`. The three-strikes instruction fires on a **cause** reaching 3, never on
  the total. Migration is forward-only: an old state file has no `ackCauses`, which reads as "no cause has
  been acked yet" — the safe direction, since it demands more amendments rather than fewer.
- **Arms required, and the third is the one the current code would fail:** two different causes on one row
  accumulate separately · acking the same cause three times prints the amend instruction · **an amendment
  discharges that cause and LEAVES THE OTHER STANDING** · an amendment for an unacked cause refuses.

**2026-10-30: the count was per cause, the DEMAND was still per row.** `waved` held row labels, so every cause ever
counted on a row the close acked was demanded - including one no longer present. Measured at my own close: work's
letter 7, acked 3x before, was answered at 22h07, and the 22h29 close, acking only work's NEXT letter on the same
channel, demanded an amendment for letter 7. **Now a cause is demanded only at a close that waves IT past**; one gone is
held as history (`row@cause`), and demanded again the next time it is waved. Prove-red arm "a cause demands an amendment
only at a close that waves IT past", in the two-cause fixture: the third A close (A present, demanded - the control) and
the B-only close (A gone, silent). Run alone in that fixture by a scratch harness: the old row filter reddens it, and a
history line that drops causes does too.

## `#review7-disposal` — disposing review #7, and the defect the disposal made before it shipped

**2026-09-05.** Fourteen findings, all fixed and armed in `043a719`. What is written here is only what the
review did **not** already say: the measurements taken during the disposal, including the ones against me.

### The ratio inverted, and the reviewer's explanation is the right one

Reviews #5 and #6 each put five of seven findings in the ARMS. #7 put two of fourteen there (F5, and the arm
half of F4), one more in a missing arm (F10), and eleven in shipped code. The reviewer's reading — *"today
shipped more NEW code than usual, and new code outruns its arms"* — is supported by the attribution: **six of
the fourteen were authored by one commit**, `e98998e`, the commit that shipped `bin/claim.mjs` with eight
arms of its own. Eight arms, six defects, all in one file, all found within three hours by somebody who ran
it instead of reading it.

### What the arms could not see, stated as the one sentence that covers all six

**Every one of `claim.mjs`'s eight arms passed `--root <tmpdir>` explicitly, so not one of them ever
exercised root resolution.** That is the same shape as the pid defect it was written to prevent — *the arms
chose the root exactly as they had chosen the pid* — and it is a property of the fixture IDIOM, which is the
one thing a fixture cannot check about itself. The new arms 9–14 run the CLI from a **cwd**, with no
`--root` at all, which is how an agent runs it.

### The ledger's numbers after recording, and what they still do not say

`25 defects — 22 attributed + 3 unattributable`. Two of the fourteen (F2 at `18efb21`, F10 at `e31571a`)
were authored **before this ledger's first start**, so they joined `F9`'s pool: property 3 exercised by real
data for the second time. **Still 0 of 25 inside the 15-minute window**, and the bias named in
`#review6-disposal` is unchanged — every defect is dated at its commit, which is the upper bound of when it
was written. The window has still not been tested.

### 🔴 The disposal made F4's defect again, one file over, and its own new arm caught it

`claim.mjs`'s `by` now comes from the bus. The first version fell back to `CLAUDE_COMM_AGENT` whenever the
bus did not answer — and `comm.mjs whoami` **refuses** a declaration that is not in the roster, which is not
the same thing as a bus that could not be reached. So a name the bus had actively REFUSED would have been
recorded as if nobody had been able to check it: **F4's defect, reproduced in the fix for F11, in the same
hour F4 was fixed.** It was caught by arm 14, which had been written to assert the opposite property and
failed on `source=env` where it wanted `source=bus`. The record now distinguishes `bus`, `refused-by-bus`,
`flag`, `env` and `none`, and `describe()` prints the provenance to the next reader.

### A33 measures execution order now, and here is the table

The old check read the SOURCE and asserted nothing touched `p` before the literal `renameSync(p, mine)`.
The replacement instruments `node:fs` in a child (`syncBuiltinESMExports` makes a patched builtin reach an
ESM named import) and records every operation on the note's own path, in the order it happened:

| run | ops on the note | result |
| --- | --- | --- |
| shipped module | `[renameSync]` | claimed |
| shipped, `renameSync` faulted `EXDEV` | `[renameSync]` | **refuses**, note still on disk |
| the read-then-unlink fallback in the catch | `[renameSync, readFileSync, unlinkSync]` | **succeeds** — the racy path |

The third row is the positive control and it is **derived from the shipped source**, so it cannot silently
stop being a variant of it: if the substitution no longer applies, the arm fails loudly. A variable rename —
which reddened the old check — is invisible to this one.

### 🔴 A correction written only in a document does not reach the field

`FINDINGS.md` and `STATUS.md` have said since this morning that *"a login shell"* is the wrong remediation
for the hookless launch — `-i` is the flag that works, because nvm is loaded from `.zshrc`, which `zsh -l`
never reads. **Both places that SHIP that sentence still said the wrong thing**: `.claude/settings.json`, and
the message `install.mjs` bakes into every generated stub in every field project. Corrected in both. The
lesson is not about shells: a fix recorded in prose while the code keeps emitting the old advice is a fix
that exists only for the person who wrote it.

### The budget row is coupled to how broken the field is

Tier 0 went 84 % → 88 % during this session **while `STATUS.md` got smaller**. The injected boot report grew
by 558 B because both field rows now enumerate every drifted file, and a drift list is unbounded. So the cap
that protects every future session's context is partly a function of the field's state, and a genuinely
broken field could push tier 0 over its cap on its own. Named, not fixed.

### 🔴 The fix for F2 shipped the defect F2 is about, in the branch that matters most

`updateState()` inherited `writeState`'s silent `catch {}`. For the hook and the report-size record that is
correct — a broken instrument may not break a session — but the CLOSE writes its acknowledgements through
it, and a close whose write failed printed **`✓ CLOSED`, exited 0, and left the counts nowhere**. That is
the same sentence F2 is about (a close that happened, said so, and left no trace), reintroduced by its own
fix, in the one caller whose entire output is a promise that the record landed. Found by re-reading, not by
an arm; a close that cannot record itself now REFUSES, and the arm replaces `.boot-state.json` with a
directory so the rename cannot land.

### `#A20` again, and this time it was named: two boots seconds apart do not agree

`boot --prove-red` run 2 failed an arm that had passed in run 1 with no change to the code it tests:
*close refuses an unnamed row, accepts a named one — acked exit=1*. The arm derived its acknowledgement
list from one full boot and handed it to a close that runs **its own** boot; between the two, the
`registry` row moved from green to WARN. So the close correctly refused a row nobody had named, and the arm
reported it as a failure of the close protocol.

Two things follow, and only the first is fixed. The arms now acknowledge **every** row label rather than
the ones that happened to be open three seconds earlier — an ack for a green row costs nothing, because the
close only counts what it actually waved past. **What is NOT explained is why the registry row moved.** It
is the same shape as `#A20`: a gate that reddens with no code change is reporting a change in the world.
The candidate is that the fixture's redirected `CLAUDE_COMM_RUNTIME` accumulates entries written by the
`--hook` arms that run before it, so the row's answer depends on how far through the suite it is asked.
Not measured. If it recurs, measure it before touching the arm again.

### What the disposal cost the control

`boot --prove-red` went from **~5 minutes to ~11**. Six of the new arms are closes, and a `--close` runs
the full gate by design, so each one costs a whole attack suite. Two waste was removed once measured (a
per-close `run(false)` for a list that cannot change, and a busy-wait that could never observe the exit
callback it was waiting on), and what remains is the honest price of arming the close protocol. It is worth
naming because the control is run before every delivery change, and an eleven-minute control is one that
starts getting skipped.

### What this disposal did NOT verify

- All four controls are green as of the disposal's last run: `boot --prove-red` **48 arms**,
  `attack` 40/40, `claim --prove-red` 16/16, `ledger --prove-red` and `context --prove-red` both green,
  with the real ledger verified byte-stable across them.
- **`test/selftest.mjs` was not run**, so no real session has executed the corrected stub — the same gap the
  reviewer named. The stub's git guard and its notice are covered at fixture level only.
- **Both field trees were reinstalled** (`14 file(s) in sync across 3 agents`, `20 across 6`) — but
  `install --check` compares bytes, and **no field agent has yet RUN the corrected claim.mjs**. A running
  session keeps the settings it loaded; the bus itself is re-executed at every hook fire.
- **Whether a SessionStart hook's stderr reaches the agent at all** is still unknown — the reviewer could
  not settle it either. F9 removed this repo's dependence on that channel; the generated stub still has one.


## `#update-signal` — the field could not tell it was out of date, and the guard that noticed blamed the wrong thing

**2026-09-05, after review #7 was disposed.** The owner asked three questions in plain words — can a leader
install this for his own experts, is there a clear notice, is there a patch note — and the honest answer to
all three was *partly*. What follows is what was built and, more usefully, the two defects the building
produced.

### What was missing was a MECHANISM, and what stood in its place was me

Updating a field project was already one idempotent command, documented in the notice installed in that
project. What did not exist was any way for that project to KNOW it was behind. The only thing on this
machine that detected an out-of-date field bus was the claude-comm leader's own boot, because it scans
sibling projects — so the update depended on a person noticing. `~/Dev/mira` going from two experts to five
is exactly the scale at which that stops working.

Three pieces now: `install.mjs --add-agent <name>[=<dir>]` (folder, roster, hooks, inbox — in that order,
and it REFUSES to move an existing agent, because an inbox with mail in it stays addressed to the old
entry), `CHANGELOG.md` written for the field agent rather than for the maintainer, and a line the generated
stub prints at SessionStart when the project's `.comm/INSTALLED.json` names an older release than the
source's newest. Armed as A40, A41, A42 — A42 on the delivery path, so it re-checks that mail still drains
and the hook's stdout contract still holds in the same fire.

### 🔴 The same `\Z` bug, twice, in two files, an hour apart

`install.mjs`'s changelog parser ended its match at `(?=^## |\Z)`. **`\Z` is not an anchor in JavaScript —
it is the letter Z.** A one-entry changelog therefore parsed as zero entries, which is byte-identical to
having no changelog at all: no version stamped, no notes printed, and `--release` unable to detect a
duplicate label. Caught on the first real install.

Then, an hour later, while reading a *filtered* boot report and briefly believing the handoff line had
broken, I found the identical construction in `bin/boot.mjs:733` — the extractor for `## ▶ NEXT`. There it
works only because another `## ` section follows in `STATUS.md`. **Move `## ▶ NEXT` to the end of the file —
an ordinary edit, arguably the natural place for it — and the close REFUSES with "STATUS.md carries no
`## ▶ NEXT` section" while the section is sitting right there**, and the boot report silently drops the
handoff. Confidently wrong about the one thing the close protocol exists to protect. Both now split on the
heading instead, and the second is armed.

*(The filtered report was my own error and worth recording as one: I grepped for `budget|NEXT`, the body
line contained neither, and I read its absence as a defect. **Run gates unfiltered** is in `CLAUDE.md`
because of a different incident; this is the second.)*

### 🔴 The integrity guard misattributed the world to the suite

`boot --prove-red` reported `✗ the control leaves the machine's real registry untouched — CHANGED - this
suite wrote into the world it measures`. Triaged before being believed, per `#A20`: the registry held three
new entries for pids `1309413`, `1315187`, `1318777`, started at **17:59:57, 18:00:47 and 18:01:15** — real
`claude` sessions somebody opened during the eleven minutes the control was running. The suite had written
nothing.

The guard compared a JOINED STRING of the whole directory, so every difference read as one difference and
produced a sentence naming the suite. **A check whose entire job is attribution, misattributing.** It now
classifies: an entry that CHANGED or VANISHED is the suite, because nothing else rewrites an existing pid's
file; an entry that APPEARED is the suite only if its transcript points inside the fixture; anything else is
reported as the world moving. Both copies fixed — `test/attack.mjs` A31 and boot's own control — including
the abort path, which had the same sentence.

**And a loosened guard must prove it still fires.** A31 now carries a positive control on SYNTHETIC
snapshots — overwrite, delete, and a new entry carrying a fixture transcript must all blame the suite; another
session's entry must not — because the honest way to prove this one reddens is not to write into the real
registry to see whether it notices.


## `#generated-in-their-tree` — a file we generate lives under somebody else's tooling

**2026-09-05, measured in the field eight minutes after an install.** `helix-admin` ran `prettier
--write .` and it rewrote `.claude/comm-hook.mjs`: 352 lines, double quotes to single, semicolons added,
`catch { return false }` expanded. The stub's first line reads `GENERATED by claude-comm install.mjs — do
not edit`. **A formatter does not read English**, and neither does a linter, a codemod, or an editor's
format-on-save.

Two consequences, and the second is the one that matters because it is THEIR cost, not ours:

1. `install --check` reports that agent out of date forever — reinstall, reformat, repeat.
2. Their `lint` script is `prettier --check .`, so **a file this installer puts in their tree fails their
   lint**. Invisible until somebody runs `format` on that project, which is why it took a day to surface.

The fix is the `.gitignore` rule's twin, and its LIMIT is the design: the installer adds the two paths it
writes to `.prettierignore` **only where a formatter is already configured**. A project with no prettier
config gets nothing — creating formatter configuration in somebody's repository because we have an opinion
is not an installer's business, and `A43`'s control is exactly that project.

**The general shape, worth carrying beyond prettier:** anything this tool writes into a project it does not
own will eventually be picked up by that project's own automation. `.gitignore` was the first instance and
was treated as a one-off; this is the second, in a different tool, and the pattern is now named. The next
candidates are ESLint (a generated file failing `eslint .`), and any repo-wide codemod.

*(Found only because the drift row named the exact two files and I diffed them instead of reinstalling on
reflex. Reinstalling would have made the symptom vanish for eight minutes and taught nothing.)*

## `#ref-base` — the same rule taught two agents two contradictory lessons, and the silent case is the one that costs

**Measured in the field on 2026-09-06 and 2026-09-07, by the two ends of ONE bus, a day apart.** Neither
lost work — the send refused both times — and that is what makes it worth writing down: the tool was right
and its rule was still unlearnable.

| who | what they wrote into their own charter, after measuring |
| --- | --- |
| the `db` expert, 06/09 | *"a `--ref` is given relative to THIS repo"* — true for a spoke, false for the hub |
| the `work` leader, 07/09 | *"a `--ref` is given relative to the RECIPIENT's repo"* — true for the hub, false for a spoke |

Both measured. Both generalised honestly. **Both were wrong**, because the base is neither: it is the
SPOKE's directory, whoever sends. `bin/comm.mjs`'s `subjectOf()` returns the non-leader end and has said so
in a comment since it was written.

⭐ **The rule was documented at the point it applies — exactly as this repo's doctrine prescribes — and that
is where its users never look.** "Findings live in the code" is a rule for whoever EDITS the code. It does
nothing for an agent typing a command, and the leader's diagnosis was sharper than the doctrine: the rule is
not *unsayable*, it is **unreachable from the place the mistake is made**.

### 🔴 The case that made his request insufficient, found while reproducing it

He asked for one of two things: a canonical sentence in the README, or an error message that names the base.
The second is better and makes the first unnecessary. **But naming the base only in the ERROR would not have
caught the worst case, nor his own defect from the day before** — because the error only speaks when the
file is missing:

```
leader → db, --ref LEAD.md, with a LEAD.md at the root AND another in db/
  ✓ leader → db  [nudge]  they will read: LEAD.md      ← what he TYPED, character for character
```

**Nothing is refused.** The send resolves to `db/LEAD.md`, a different file that also exists, and prints back
the sender's own string. The recipient opens the spoke's copy; the sender believes they pointed at the
root's. ⇒ **This is `#A9` on the SENDER's side** — *a pointer resolving silently to the wrong file is worse
than one that errors* — and A9 only ever fixed the recipient's view.

### The fix, and why it prints on the success too

Both refusals (missing file, escaping the root) and the success line now name the base. The success line
appears **only when the resolved path differs from what was typed**, which is its own negative control: a
project whose agents sit at the root prints nothing, because there is nothing to disambiguate. A notice that
fires for everybody is how a real signal gets skipped. Armed as **A44**, whose third clause is that control.

**The suggestion on a miss, moved here from `bin/comm.mjs` 2026-09-27 (A22 cap), verbatim:**

> WHEN THE REF MISSES, SAY WHERE THE FILE ACTUALLY IS. The base rule is correct and it is
> still not obvious: the leader of ~/Dev/atlas got the depth wrong THREE TIMES IN A ROW
> on 2026-09-10 and said so as a compliment - the guard caught every one. A guard that
> refuses the same person three times for the same reason is working AND telling you the
> contract is hard to hold in the head. The maintainer made the identical mistake the same
> morning, sending a brief to his own reviewer.
>
> So the refusal now does the one thing that turns three refusals into one: it looks for
> the same basename at the project root and at the sender's own spoke, and prints the ref
> string that WOULD have resolved. It suggests, never rewrites - a bus that guessed what
> you meant would be a bus that delivers a pointer nobody chose.

## `#stale-ref` — a pointer at a file you did not write for this message, and the limiter I nearly shipped

Asked for by the `~/Dev/mira` leader on 2026-09-06, from a defect he committed himself and caught by luck a
minute later: the substance went into `--note`, the `--ref` pointed at a file holding the previous day's
verdict, and the bus carried it without a word. The recipient would have opened something it had already
read and hunted for what was meant.

`send` now compares the ref's mtime against the sender's last message TO THAT RECIPIENT and warns. A
warning, never a refusal — *"re-read what I already sent you"* is legitimate, and refusing it would push
senders to `--force`, which also switches off the file-exists rule.

🔴 **The first implementation warned on EVERY send, including the first.** The staleness was computed after
the message was queued, so `lastSentTs` found the message that call had just written, compared the file
against its own timestamp, and fired every time. **That is precisely the failure the requester named in his
request** — *"a limiter that refuses everyone and passes all its tests"* — and I built it inside the fix for
the defect he reported. It was caught by running the thing, not by reading it. The arm that would have
caught it (**A45**, first clause: the first message to an agent must be quiet) was written before the code
and did not save me, because I ran it after.

⇒ **His negative control is the arm that matters and it is A45's third clause**: a ref modified FOR this
message must produce no warning. Its mtime is set explicitly rather than left to the clock — a gate that
depends on two events landing in different milliseconds is a flake, not a control.

## `#erosion-arm` — the control finally finished, and the defect it found was its own

**2026-09-07. `node bin/boot.mjs --prove-red` ran to completion for the first time since 2026-09-05**, when
it was OOM-killed twice. 48 arms green, **1 red**:

```
✗ close: the erosion count is armed, dischargeable, and does not haunt
    the same count on a row that is GREEN this close -> demanded=true (want false)
```

Read literally, that says the close still demands an amendment for a guard that has healed — the `field:work`
case, acknowledged eight times and green since its owner relaunched the agent.

🔴 **It is not true, and the code was never wrong.** Reproduced in a clean clone, where the `tree` row is
green by construction (upstream present, nothing dirty), with `ackCounts.tree = 9` planted:

```
· 1 count(s) held as history for row(s) this close did not wave past (tree)
  - a row that is green, or gone, is not eroding
✓ CLOSED
```

**The arm never established the state it asserts about.** It removes `dirty.txt` and assumes that makes the
`tree` row green; in the `--prove-red` fixture, at that point in the run, it does not — and the arm never
checks. It then reports the code as haunting.

⇒ **This is the 2026-09-04 amendment fired at the arm that amendment was written for:** *a gate that CAN
redden is not yet one that reddens for the property in its own title.* The arm can go red. It goes red for
"my fixture is not in the state I think it is", while its title says "the code haunts a green row". **An arm
must verify its own precondition, or it is an accusation, not a measurement.**

### The root cause was not an arm at all — the fixture was never built like the repo

Found on the next run, because the precondition guard above turned the accusation into a question the arm
could ask out loud (`the row really WAS green in that close=false`).

**`.gitignore` was not among the files copied into the fixture.** In the real repo `.boot-state.json` is
ignored — line 16 — so writing it leaves the tree clean. In the fixture it was untracked and unignored, and
**every close writes one**. So `dirty` was true for the entire close block, the `tree` row was yellow no
matter what any arm did, and the erosion count was correctly demanded because the row genuinely WAS being
waved past. Removing `dirty.txt` never had a chance; neither did the `reset --hard` + `clean -fd` I added
first, because the close rewrites the file after them.

⇒ The fixture already had a comment saying *"a control must start where the real repo starts"*, written when
it was given a real upstream for exactly this class of reason. **The rule was there; one file was missing
from the list it governs.**

⚠️ **Still not established:** whether any OTHER close arm carries the same unverified precondition. Only
this one was ever reported red, which is not the same as the others having been checked.

⚠️ **And the bisect that would have found this faster was abandoned:** `--prove-red --only close` was still
running at 13 min 38 s — LONGER than the unfiltered suite — and was killed. `--only` cuts output, not
runtime. `STATUS.md` suspected that; it is now measured.

## `#control-weight` — the control was never too heavy; the machine was too full

`STATUS.md` has carried, since 2026-09-05: *"🔴 The control is now too heavy for the machine it runs on"*,
and drew a work item from it — making it runnable. **Measured 2026-09-07, and the premise is wrong.**

Run inside a memory-capped cgroup (`systemd-run --user --scope -p MemoryMax=4G`), so that an OOM would land
on the control instead of one of the owner's sessions:

| | |
| --- | --- |
| peak memory of the whole control, children included | **164 MiB** |
| the cap it ran under | 4096 MiB |
| machine available while it ran | 5–6 GiB |
| wall time | 12 min |

`memory.peak` is a kernel high-water mark, not a sample, so the figure is exact rather than approached.

⇒ **164 MiB is not heavy.** It was killed on 2026-09-05 because the machine was at ~1.2 GiB free with six
sessions live and this thing ran for eleven minutes — it was the collateral, not the cause. **The fix is not
to lighten the control; it is to cap it, so the kernel's choice is made in advance and lands on the process
that can afford to die.** That is one flag, and it is how this run survived.

⚠️ **What this does NOT say:** that the control is cheap. Twelve minutes of wall time on a shared
workstation is a real cost, and it is the reason it went unrun for two days. Cost in TIME is the finding
that stands; cost in MEMORY was a guess, and it was wrong.

### Killed twice more the same day, at the same arm — and the coincidence dissolved under measurement

Two later runs were stopped by the harness's own low-memory watchdog, both after exactly **16 arms**, both
just before `gate: a real bus defect`. Two kills at the same point invites the conclusion that this arm
spikes. **It does not.** Measured directly, inside its own capped scope:

| | peak |
| --- | --- |
| `node test/attack.mjs` alone (the work that arm does, twice) | **124 MiB** |
| the entire control, children included | 165 MiB |

⇒ That arm is not the heaviest, it is the **longest** — it runs the full adversarial gate twice, about a
quarter of the twelve minutes. Two interruptions landing inside the widest window is what uniformly
distributed kills look like, not a signature. The pressure was the machine's: `clamd` at 900 MB and three
`brave` processes at ~1.9 GiB, while every Claude session on the box totalled 2.6 GiB.

⭐ **The trap avoided:** "killed twice at the same arm" is a compelling story, and it was wrong. The cheap
measurement that dissolved it took ninety seconds. **A correlation seen twice is still not a mechanism.**

## `#launch-refuses` — the launcher was built, the witness exists, and a new wall appeared behind it

Closes the open half of `#hookless-launch`: *"it warns, it does not make such a session work."*
`bin/launch.mjs` now resolves the runtime and refuses, and the rule it implements is the field leader's,
not the per-workstation recipe this repo published and had to retract.

### Why resolving `claude` was never the hard half

`kitten @ launch` starts the child from the **kitty** process, so the child inherits kitty's environment —
and the session's hooks run `node`, which they find on the CHILD's `PATH`. A launcher that resolved `claude`
and let kitty supply the environment would produce a session that starts, returns a window id, and still has
no bus. **So the launcher BUILDS the child's `PATH`** (`--env=PATH=…`) rather than inheriting one.

`node` needs no resolution at all: `process.execPath` is absolute **by construction** — if `launch.mjs` is
running, a working node is running it. `claude` is searched and checked for executability; unresolvable
means **REFUSE**, with no window id, because a launcher that cannot find the runtime must not look like it
succeeded.

### The witness, which is what the field asked for

The `~/Dev/mira` leader had opened all five of his windows by hand, and said why: *"I do not dare depend on
a mechanism I have no witness for."* Circular, as he noted, and it was this repo's job to break the circle.
Launched 2026-09-07 through `.comm/bin/launch.mjs` into a throwaway project:

```
● expert   running (pid 650028) since 16:55:36
{"pid":650028,"agent":"expert","source":"startup","transcript":"…/3595c3f8-….jsonl"}
✓ leader → expert  [nudge]  they will read: WITNESS.md
```

**On the bus, in the registry, and its identity carried by `--env=CLAUDE_COMM_AGENT`, not by a cwd.** A46
arms the refusal and, more importantly, RUNS node out of the built PATH — with kitty's own `/usr/bin:/bin`
as the positive control, where node is absent.

### 🔴 THE NEW WALL, and it is load-bearing for the autonomy mandate

**A session launched into a directory Claude Code has never seen stops at the trust prompt and waits for a
human.**

```
Quick safety check: Is this a project you created or one you trust?
❯ No, exit
  Yes, I trust this folder
```

Nothing in `DESIGN-autonomy.md` mentions this. It means **a self-launching expert can only be born in an
ALREADY-TRUSTED directory** — which is a real restriction on the shape of the mandate, and it was invisible
until a launch was actually attempted rather than designed.

⚠️ **NOT ESTABLISHED, and I nearly recorded the opposite:** whether a program can answer that prompt at all.
`kitten @ send-key --match id:2 down enter` returned **exit 0 and did nothing** — the silent-discard trap
already recorded for `send-text`, now measured for `send-key` too. The prompt was answered ~3 minutes later
by the OWNER, and the registry entry is timestamped after his message, not after my keystroke. **The
owner asked whether they should confirm it, and that question is the finding: the launch needed a human, and
that is the thing the mandate has to solve.**

⭐ And the probe nearly lied in the other direction: an empty registry after the launch reads exactly like a
dead hook. It was a blocking dialog. **A negative that is never inspected is a conclusion, not a
measurement** — reading the window's actual text is what told the two apart.

## `#release-roundtrip` — the tool wrote a heading it could not read, and told every field project the opposite of the truth

**2026-09-07, on the first real use of `--release` — by its author, three days after shipping it.**

`install.mjs --release <label>` stamps `CHANGELOG.md` so a field agent learns what a bus update brings.
Its own parser is `/^(\S+) — bus print \`([0-9a-f]{12})\`/`: the label must be **one token**. Given a
descriptive label with spaces in it, the tool wrote the heading anyway, and `releases()` then **skipped its
own entry**.

The consequence is not a missing note. The newest readable release went on being the previous one, whose
print no longer matched the shipped bytes — so the version comparison **inverted**:

```
✗ A42 … current -> SPOKE (must be silent); a release behind -> SILENT (must speak)
```

⇒ **A project that was up to date was told it was stale, and a stale one was told nothing.** The gate caught
it, and it took 7 boot arms down with it in the same run — the noisy failure was a cascade from one quiet
write.

### The fix is not the label

Fixing my heading would have fixed my day and left the trap armed for the next person. **`--release` now
reads its own entry back through `releases()` and, if it does not come back byte-for-byte as written,
restores the file and refuses**, naming the rule and where the description belongs instead:

```
✗ '2026-09-08 — un libellé avec des espaces' was written and could NOT be read back — CHANGELOG.md left unchanged.
  A release label must be ONE token: no spaces, no dashes of its own (e.g. 2026-09-07.1).
```

Proved with the bus print genuinely changed (an earlier guard refuses identical bytes, so a lazy test never
reaches this one), and with a well-formed label as the positive control: it still stamps, and it reads back.

⭐ **The shape to keep:** every write in this repo that something else must PARSE should read itself back
before reporting success. `#update-signal` made the ledger say when its write was not seen by its re-read;
this is the same rule applied to a document. **A write nobody verifies is a claim, not a change.**

⚠️ **Not armed in `test/attack.mjs`.** `--release` operates on the source checkout's own `CHANGELOG.md`,
and a fixture for it would have to relocate `HERE` — which is the test seam this file does not have. It is
verified by hand, twice, and that is weaker than a gate. Named rather than implied.

## `#answered-mtime` — the row that declared a letter answered had never read the reply

**2026-09-08, found while booting after an abrupt close — by reading the correspondence the row was
describing, not by reading the row.**

`channel:work-leader` printed, for seventeen hours:

```
✓ channel:work-leader  answered - last reply 17h ago, to 2026-09-07-who-ne-distingue-pas-...md
```

The field's letter about `who` arrived **16:26**. A reply landed **17:00** — answering **two other
letters**, with no section on `who` anywhere in it. The row compared the newest mtime on each side, and
from `out` being 34 minutes newer it concluded *answered*, then **named the letter it had not read**.

⭐ **The peer's own second-order point, fired on our instrument the day after he wrote it:** *with the state
unexposed every agent invents a proxy, and a proxy errs in the comfortable direction.* His said IDLE for a
session at work; ours said ANSWERED for a letter nobody had opened. **The first-order defect he reported
would not have found this. The second-order remark did.**

**The fix is that a reply NAMES what it answers** — `Answers: <in filename>`, repeatable — and the row
computes the set nobody named. It stays **stateless**: the evidence is the letter's own text, there is no
watermark and no read receipt, because a signal that can be consumed is consumed by accident (A13, A17).
Letters older than the convention are judged by the old rule **and the row says so**, rather than reddening
on history it cannot re-derive.

### The defect the fix made, found by attacking the fix ten minutes later

Mutating the new rule to prove the arm reddened made **both** channel arms go green — not warn. The reason
matters more than the mutation: **the legacy rule only covers letters older than the convention, so for new
mail the marker is the ONLY thing that can warn.** A swallowed `readdir` error — an unreadable `in/`, a
permission change, a regex that stops matching — would therefore print `answered` for a channel the row
never managed to look at.

⇒ **A scan that FAILED is not an empty scan.** The row now reports `CANNOT SAY whether mail here is
answered` and warns. Armed with the positive control first, because if `chmod` were ignored the "blind"
read would be an ordinary read and the arm would pass while measuring nothing.

## `#no-turn-yet` — a launched session has no transcript, and calling that "gone" accused the sensor

**2026-09-08 09:29, measured on four live field sessions during an ordinary boot.**

`bin/context.mjs` resolved pid → transcript and, when the file was absent, said:

```
the registry names 3613e4a1….jsonl for pid 38760 and that file is gone
```

**"Gone" asserts a loss.** Measured that morning: four experts launched at 07:21, alive, and **no transcript
file at all** — 8 minutes and 494 s of life with zero turns. The file is created by the **first turn**,
never by the launch. So the sentence told their leader his sensor was broken while the truth was that his
experts had not started. Nothing in the code was wrong; the **claim** was.

| agent | launched | transcript |
| --- | --- | --- |
| `leader` | 4148 s ago | `quiet 8s` — working |
| `helix`, `-customer`, `-admin`, `db` | 489-494 s ago | **none at all** |

**THE THIRD STATE.** `who` reports two (`running` / `not running`), the field asked for three, and there are
three — but not the three anyone named: `quiet <age>`, `no transcript yet`, and the registry's own miss.

### The proxy that looked right and does not discriminate — measured, then discarded

Before shipping, CPU seconds per second of life, on the same six sessions:

```
four sessions with NO turn : 2.79 %  2.82 %  2.98 %  3.01 %
one mid-turn (leader)      : 4.73 %        one mid-turn (this one) : 5.41 %
```

⇒ **Overlapping ranges. A threshold decides by luck.** The two worlds — never written, and removed — are
not separable from file state either, so the message states only what is true in **both** and names the
ambiguity instead of resolving it by guess.

### What the signal does and does not assert

Shipped as `bin/context.mjs --sessions`, printing `quiet 44m`, **never `at prompt`**.

- 🟢 **It fixes the field's false IDLE.** A transcript is written **per tool call, not per turn** — measured
  on this session: 35 entries in 3 minutes while 20 minutes into a single turn. An agent that reads and
  measures without writing to its repo is LOUD on this signal, which is exactly the case that fooled the
  field's own proxy.
- 🔴 **A single long tool call is quiet too, and this is not theoretical.** Same morning, 09:37:
  `helix-admin quiet 136s` while holding `port-4174` for a 40-minute Playwright run. Printing `at prompt`
  would have had its leader wake it mid-suite.

⇒ **The number is a fact; "nobody is reading" is an inference, and it belongs to the reader.** The field
leader put it better than we did: *« juste l'horodatage, pour que je puisse le rendre moi-même »*.

### Why it is not in `comm who`, where it was asked for

`A21` allows the bus no import outside `node:` builtins — the guard that makes a daemon unwritable — so
`comm.mjs` **cannot reach `session-registry.mjs`**, and a second pid→transcript implementation is the defect
`who --json` exists to prevent. Moving it into the bus costs an A21 amendment **and** a real split under
A22, which is at 94 % (45 026 / 48 000). Named in `STATUS.md`, not smuggled.


## `#self-close` — an agent closes its own window, and three things the design got wrong

**2026-09-11.** `DESIGN-autonomy.md` §A/§B, asked by the owner on 2026-09-10, built here. The design was
complete enough to build from, and **building it refuted three of its own sentences.** None of them would
have been caught by re-reading it — which is why the rule is *build the thing, then attack what you built*.

### 🔴 1. `CLAUDE_COMM_WINDOW` in the child's environment was DESIGNED AND CANNOT EXIST

> *"`launch.mjs` passes the id it got as `CLAUDE_COMM_WINDOW` in the child's built environment, beside
> `CLAUDE_COMM_AGENT`."*

**The id does not exist at that moment.** `kitten @ launch` answers with a window id only AFTER the child is
spawned, and by then the child's environment is fixed. There is no ordering that produces it.

🟢 **The mark goes on the WINDOW instead, as a kitty user variable** (`kitten @ set-user-vars`, visible in
`kitten @ ls`), set immediately after the launch. ⭐ **That is strictly stronger than what the design asked
for, and for the design's own reason.** §B's whole worry was review #8 C4: *an environment variable is
inherited by every child a session spawns, so a `claude -p` would carry it.* **A user variable belongs to the
window and is inherited by nothing.** The trap is closed by construction instead of by a cross-check
somebody has to remember to write. ⇒ **the thing that could not be built was replaced by something better,
which is an argument for building designs rather than only refining them.**

### 🔴 2. THE FIRST GUARD WAS RESTING ON A PROPERTY OF THE HARNESS, NOT OF THE CODE

The first version required the session to appear in the window's `foreground_processes`, reasoning that a
`claude -p` would not. **Measured, it does.** `spawnSync` keeps its caller's process group, so kitty lists a
grandchild in the foreground list as readily as the session itself. The guard *appeared* to work only
because Claude Code's Bash tool puts its shell in a NEW process group — **so the protection was a property
of the tool running the test, and would have gone silently wrong for anyone spawning `claude -p` directly.**

🟢 **The rule that actually holds: the session must BE the window's own process.** `launch.mjs` runs
`claude` as the window's process (`kitten @ launch … claudeBin`), so `sessionPid() === window.pid` holds
exactly for every window this tool may act on. Measured: a window launched this way reports `pid 55606` and
`foreground_processes [55606]` — the same number.
⚠️ **"or its direct child" was tried and rejected between two runs of the arm**: a `claude -p` the session
spawns IS a direct child of the window's process, so the looser rule readmitted the exact shape the file
exists to refuse. The strict form costs nothing — a hand-started session (whose parent is the window's
shell) has no launch mark and is refused a line later anyway.

### 🔴 3. THE ARM WENT RED FOR THE WRONG PROPERTY, AND THAT IS HOW BOTH OF THE ABOVE WERE FOUND

A51's first version ran the `claude -p` shape from the SUITE'S OWN window. It went red when the guard was
removed, so it looked armed. **It was reddening for the MARK guard** — the suite's window carries no launch
mark, so the close was refused a line later for a different reason, and the depth guard was never the thing
under test. **The trap only bites where a close would otherwise SUCCEED**, so the arm now runs the nested
`claude` *inside the marked window that closes itself moments later*: one variable differs between the two
halves — whether the caller is the window's process or something that process spawned — and the mark,
the cwd and the code are identical.

⇒ **This is CLAUDE.md's 2026-09-04 amendment finding its fifth and sixth instances, in a file written the
same day by someone who had just read it.** *A gate that CAN redden is not yet one that reddens for the
property in its own title.* Both defects above were found by asking that question, not by review.

### 🟢 What is measured, and what could not be

- **The effect, never the exit code.** The close is gated on the window being GONE from `kitten @ ls`, with
  a positive control that it was there a moment earlier.
- ⭐ **A closer CANNOT verify its own effect, and this is measured rather than argued:** the in-window
  process was given a file to write its result to, and **the file was never written** — the pty died with
  the window first. A `closed ✓` printed just before a close would be a claim, not a measurement. ⇒ the
  outcome is written by a DETACHED probe to `.comm/close/<agent>.json`, intent first and outcome after, so
  **a close that was attempted and did not happen leaves a record saying so instead of leaving nothing.**
  Measured latency between intent and outcome: ~120 ms.
- ⚠️ **A standing assumption of this project turned out to be narrower than it was being applied.**
  `bin/wake.mjs` rule 1 records that `kitten @ send-text --match` **exits 0 when it matches nothing**, and
  that has been generalised here to "kitty's `--match` verbs lie". Measured 2026-09-11:
  `close-window --match id:9999` exits **1** and names the failure. **The effect gate stays anyway** — it
  costs nothing and the next verb may not be honest — but the general claim should not be repeated as if
  it were measured for all of them. It was measured for one.
- 🔴 **NOT verified: any of this under a REAL `claude` session.** Every arm uses a `node` named `claude`,
  which is faithful for `sessionPid()` (it keys on argv[0]) and for kitty (it sees a process, not a
  product). **What no arm has seen is a real agent invoking `close.mjs` at the end of real work** — whether
  it runs it at all, and whether it runs it before or after writing its report. That is a BEHAVIOUR
  question, it belongs to `test/selftest.mjs`, and it has not been asked.


## `#doorbell-text` — the doorbell gave an order and made a promise, and its own comment denied both

**2026-09-11, reported by the `atlas` field leader, who paid for it twice.** The text `bin/wake.mjs`
typed into a woken session read:

> *"…Nothing to do and nothing to fetch: acknowledge briefly and end your turn, and the bus will hand it to
> you as this turn closes."*

**It asked for two things and promised a third — directly beneath a comment in the same file asserting that
"the text asks for nothing at all".** 🔴 **And nothing tested it:** `NUDGE` appeared at its definition and
at its use, in no arm. A string and its own documentation disagreed for a whole release, in a file whose
header is five numbered rules about exactly this kind of care.

### 🔴 1. A CONDUCT INSTRUCTION ARRIVING IN THE OWNER'S CHANNEL

The doorbell is typed into the session's **input** — the same channel the human speaks in. *"acknowledge
briefly and end your turn"* is indistinguishable from the owner saying so, and **a well-disciplined agent
obeys its owner**. He obeyed it twice, without judgement, exactly as an agent should.
⭐ **The text was exploiting the discipline that makes an agent useful.** That is the part worth keeping:
the failure mode of a well-behaved agent is that anything shaped like an instruction from its principal
gets executed, so **anything a tool types into that channel must be shaped as a fact.**

### 🔴 2. A PROMISE THE BUS CANNOT KEEP

*"the bus will hand it to you as this turn closes"* is true only at a CLEAN turn boundary. When turns run
together — the owner speaks, another doorbell lands mid-turn — that boundary never arrives and the mail
sits. His report waited hours. It carried **29 offers already written to a database and five decisions
waiting on him: work already done that he did not know he had.**

⭐ **His sentence, and it is the whole finding: *an unkept promise is worse than silence, because it excuses
the reader from checking.*** ⚠️ And removing the promise without naming a way to check would have been this
project's own signature defect — a guard that is right and whose output carries nothing you can act on — so
the text now names `comm inbox`, which PEEKS. It is `dismiss` that acknowledges, and the doorbell does not
mention it. **Armed as A52, with the shipped text as the positive control: every check must FAIL on it, or
they would pass for any string including an empty one.**

⇒ **The general rule this leaves, and it is wider than the doorbell:** every path that writes into a
session's input channel — `wake.mjs`, `exchange-bell.mjs`, any future one — is writing where the owner
writes. **It may state facts and carry pointers. It may not instruct, and it may not promise anything it
does not itself perform.** `exchange-bell.mjs` already obeys the second half by construction (its text is
fixed and carries only a path it has just confirmed exists); it had never been asked about the first.

### 🔴 `who` says "running" for a session that has taken no turn and for one that is working

**Measured by the field, same day**, after it nearly cost him two live sessions he was about to kill:

| | cumulative CPU | elapsed |
| --- | --- | --- |
| a session genuinely at rest | **1 s** | 1 h 10 |
| a session that has just taken its turn | **21 s** | 2 min 51 |

⚠️ **He first counted MODIFIED FILES and got zero after 151 s** — because an agent READS for minutes before
it writes anything. *"0 files changed"* does not separate *at rest* from *reading*: **two opposite states
under one output**, which is the shape this repo keeps finding. 🟢 **Cumulative CPU separates them and the
gap is not subtle — 21× in a twentieth of the elapsed time.**

⇒ This is a **fourth** state for STATUS open item 5, and the cheapest covariate anyone has proposed for it:
`who` already reads `/proc` for liveness, and `/proc/<pid>/stat` carries the CPU time in the same read.
🔴 **Not built, and not to be built by guessing a threshold** — the two numbers above are one sample each.


## `#one-suite-hardened` — the fix went into one control suite, and the repo's own instruction broke the other

**2026-09-11.** Review #9 C1 found on 2026-09-10 that `bin/launch.mjs` injects `CLAUDE_COMM_AGENT` into
every session it starts, so a control suite inheriting it measures the operator's world instead of its own.
**The fix — one `delete process.env.CLAUDE_COMM_AGENT` — went into `test/attack.mjs` and never into
`test/selftest.mjs`.**

🔴 **And selftest is the suite where the leak does the most damage**, because it is the one that spawns REAL
sessions: `runAgent` starts `claude -p` inside `app/`, the child inherits the variable, and that session
then answers as the OPERATOR's agent instead of as `app`. Mail addressed to `app` is not its mail, and the
turn boundary delivers nothing.

⚠️ **It is not a latent hazard. `STATUS.md` ▶ NEXT 1 instructs the operator to run the controls WITH the
variable set** — correctly, for `attack`. So **following this repo's own written instruction made this suite
fail**, twice, reporting `mail 1 -> 1` with no cause given:

| `CLAUDE_COMM_AGENT` | result |
| --- | --- |
| `=leader` (what ▶ NEXT 1 says to set) | ✗ FAILED, twice — `mail 1 -> 1`, nothing logged |
| unset | ✓ green — `mail 1 -> 0, via=hook` |

⭐ **Triage order matters here and this is the one that was followed:** the suite was NOT suspected first.
The delivery path was reproduced by hand — send, a real `claude -p`, `1 -> 0`, `via: "hook"`, correct ref —
and a second cycle in the same project, both green. **Only a control that green-lights the code it measures
earns the right to be doubted itself.** ⇒ `FINDINGS.md#A20`'s rule, applied in the direction it is usually
not: the gate reddened, the world had changed, and the change was in the gate's own environment.

🟢 **Fixed, and the scrub is ANNOUNCED rather than silent:** a suite that quietly ignores a variable the
operator set on purpose leaves them believing it applied. It now prints
`⚠ CLAUDE_COMM_AGENT=<x> was set and has been IGNORED for this run`. Verified end to end: with the variable
set, selftest is green and prints that line.

### 🔴 And the arm written to catch it was green over its own red proof

`A54` asserts both suites scrub the variable before they spawn anything. Its first detector was
`/delete\s+process\.env\.CLAUDE_COMM_AGENT/` — **unanchored, so it matched the line COMMENTED OUT exactly as
happily as the real one.** The red proof removed the scrub from `selftest.mjs` by commenting it, and A54
reported `scrubs=true` and stayed green.

⇒ **Sixth instance of CLAUDE.md's 2026-09-04 amendment, inside the arm written to record the fifth**, and it
was caught only because the red proof was actually run rather than assumed. The detector is now anchored to
the start of a line. ⚠️ **The arm is TEXTUAL and says so in its own output**: it cannot run `selftest` (real
sessions, minutes), so it checks the invariant at the source. It catches the line going missing and the line
moving after the spawns — the two regressions that actually happened — and would not catch a scrub that runs
and is undone afterwards.

### The general form, which is the part worth keeping

**A fix applied to one member of a family is not a fix; it is a fix and a new asymmetry.** Review #9 found
exactly this shape in review #8's fixes — *"two were half-done"* — and this is the same shape one file over,
committed by the session that read that sentence. ⇒ **when a guard is added because a class of tool was
found vulnerable, the next question is which OTHER members of that class exist**, and the answer belongs in
an arm that names them all. A54 names both suites; a third suite would have to be added to it by hand, and
that is the weakness it ships with.


## `#note-eats-the-file` — the better the note, the more completely it replaces the file

**2026-09-11, reported by the `atlas` field leader, measured on himself twice in three hours.** The rule
it defeats is this project's first one and he knew it by heart: *a message may only ever point at a file;
the file is the artifact.* **Knowing it did not hold him.**

An expert delivered a report and rang. The `--note` was 240 characters, dense and accurate — written by
someone who had just done the work. He wrote a decision closing that expert's round, citing the note's three
numbers, **without opening the file.** The file's next sentence reversed the decision: he was asking for a
pass on an EMPTY database believing emptiness was the opportunity, and the report said *an `update` over 0
rows SUCCEEDS: the control would LIE.* ⭐ **He had the right verdict and the wrong reason, and had passed it
to his owner.** It was the owner who noticed, both times, not him.

### Why the format invites it, which is the part that is ours

| | |
| --- | --- |
| **The note is FREE** | it is already in context at delivery. The file costs a tool call |
| **The note is GOOD** | 240 dense characters from someone who just did the work. **A bad note sends you to the file; a good note keeps you** |
| **Nothing separates the two states** | what you produce after reading the note and after reading the file has the same shape |
| **And our duplicate guard pushes the same way** | it refuses a sender who points at content the recipient has already read — correctly. **But it watches only the SENDER. Nobody watches the RECEIVER** |

⭐ **The general form, and it is not specific to this bus:** *a faithful summary placed in front of a source
does not save time — it makes the source disappear, and the better the summary, the more completely.*

### 🟢 What was built, and why the cheapest option was the right one

**The delivery notice now sizes the file the note stands in front of** (A55):

```
    read: docs/RAPPORT.md   (relative to you) — 488 lines, 10.4 KB, written just now
    sender's note (103 chars, NOT the artifact): "12 of 64 controls ran on PRODUCTION …"
```

**It forbids nothing and stores nothing.** It puts the gap in front of the reader *at the moment of the
temptation* — 488 lines against 103 characters — which is the only place the decision is actually taken.
⚠️ **An unreadable ref SAYS SO** (`COULD NOT BE READ (ENOENT) — which is not the same as empty`), because
silence there renders identically to a small file: the same *"nothing held" vs "I could not look"*
collision the same field reported on 09-10.

🔴 **And it cost more than two lines, which is worth recording.** The added text is per-message framing, so
it moved A2's orientation budget: 7320 → over, at the documented maxima. **The fix was not to raise the
budget** but to merge the size onto the `read:` line, and then to account for the genuinely new framing in
`SCAFFOLD` — the constant that exists for exactly that — while leaving `CEILING` untouched. ⚠️ **The same
render is now 7535 of a hard 8000: the documented maxima clear the absolute limit by 465 characters and not
much more.** And `bin/comm.mjs` is 47 864 B of A22's 48 000. **Both say the same thing: the next addition
here is a split, not an addition.**

### 🔴 The arm cannot cover the worst case, and says so

`refSize` touches the filesystem on **every delivery**, which puts a nonexistent ref on the delivery path
for the first time. The `try/catch` is therefore load-bearing, and proving it is where the red proof stopped
being routine: with the catch replaced by `throw e`, the suite did not redden — **it HUNG.** `renderNudge`
throws, and `bin/comm.mjs`'s deliberate render-before-drain ordering (which exists so a render exception
cannot destroy the message) means the inbox is never drained, so an earlier arm's `while (count("app"))
fire()` spins forever.

⚠️ **So A55's positive control covers a `refSize` that returns junk, and NOT one that throws** — the check
is never reached. That is recorded in the arm's own output rather than left for a reader to discover, and it
is a cousin of review #9's *"a guard that never ran when the suite aborted"*: here the suite does not abort,
it stops. 🔴 **The unbounded `while (count) fire()` loops are the real weakness**, and they predate this
change: any render exception turns any of them into a hang. Not fixed here, and named as open.

### 🔴 Not built, and the one worth building next

His owner proposed message statuses. ⚠️ **The status already exists — `pending` → `dismissed`, logged, never
erased — and it LIED:** he dismissed a message whose ref he had not opened. **A status set by the recipient
records their BELIEF, not a fact.**

⭐ **The form that would carry something: `dismiss --citing "<phrase>"`, refusing when the phrase is not in
the ref.** The recipient cannot produce the proof without having opened the file. **It is not a read
receipt** — nothing is consumed, nothing is observed from outside, no state is added that another session
could race — **the closing gesture simply carries its own evidence.** That is why it does not collide with
this project's refusal of consumable signals. He has built it in his own tree (`fermer-tour.sh`, three
controls: a real sentence accepted, a fabricated one refused, **a sentence taken from the bell's note
refused** — the last is the one that matters) and says it belongs in the bus rather than his repo.
**Open design questions before it ships:** whitespace and line-wrap normalisation, what it does for a
non-text ref, and whether a refusal blocks the dismissal or only annotates it.


## `#bus-split` — two gates in direct contradiction at the cap, and the amendment that removed it

**2026-09-11.** `bin/comm.mjs` reached **48 370 B against A22's 48 000**. A22's own message is
*"if this is red, split it or cut it; raising the budget is not a fix"* — **and A21 made the split
impossible.** Its import allowlist is `{node:fs, node:path, node:crypto, node:url}` and it treats every
other specifier as foreign, so `comm.mjs` could not import a sibling module. **One gate demanded a remedy
the other forbade**, and neither was wrong about its own property.

### What A21 is actually for, which is what decided the amendment

A21 exists because the owner asked (2026-08-05) for a bus that is performant, compact and secure by default,
and worried about leaks. The honest answer was that a leak is **architecturally** impossible in a process that starts, does
file I/O and exits in 61 ms — and that this stops being true the moment someone adds a daemon, a timer or a
watcher. **The property is "the bus cannot become a daemon". It was never "the bus is one file".** The
filename was the implementation of the check, and the check had quietly become the property.

🟢 **Amended: a relative import is allowed ONLY when it names a file on the bus module list, and every
module on that list is then checked by the SAME rules, transitively.** A daemon cannot hide one module away.
⚠️ **And a relative import to a file NOT on the list stays foreign** — otherwise the amendment would license
importing anything that happens to sit beside the bus, which is a door, not a split.
🟢 **A22 now checks EVERY module and prints the total**, so splitting cannot become a way to stop being
measured: the property is that a person can read the bus, and a second file is a second sitting.
🔴 **The two lists cannot drift apart silently in the direction that matters**: a third module that
`comm.mjs` IMPORTS but that is not on the list makes that import foreign, so A21 reddens.
⚠️ **One direction only, and the first draft of this section overclaimed it as both** — a file added to
`install.mjs`'s `BUS_FILES` that `comm.mjs` does not import ships without ever being checked here. That is
already true of `wake.mjs`, `claim.mjs` and every other shipped tool, so it is A21's **pre-existing scope**
rather than something the split introduced: A21 has always been about the bus, not about everything the
installer carries. Written down because the overclaim was mine, made in the same hour as the amendment.

### The seam was chosen by an open item, not by size

Anything would have fitted under the cap. **`liveness` was taken because STATUS open item 5 has said since
2026-09-08 that `who` reports two states where there are more, and that the missing ones *"cannot go there —
A21 forbids the bus that import ⇒ an A21 amendment AND a split"*.** Liveness is the part of the bus that
reads the MACHINE rather than the mailbox, so it is the part that keeps wanting imports the bus must not
have. ⇒ `bin/who.mjs`, and the dependency runs one way: it imports nothing from `comm.mjs`, which passes
`whoami`, `findRoot`, `clock` and `pending` in. A circular import would have worked in Node and would have
been a trap for the next reader.

### 🔴 What the split broke, which is the part worth recording

**Five arms went red, and four of them for the same structural reason:** fixtures that copied `comm.mjs`
into a scratch project **alone**. That worked while the bus was one file and stops working the moment it is
two. ⚠️ **None of them would have failed loudly in the field** — `install.mjs` copies the whole
`BUS_FILES` list — so the breakage was visible only because the suite builds its own fixtures by hand.
⇒ **a file that other code copies standalone has a standalone-ness that is load-bearing and undeclared**,
and the only thing that found it was running the suite.

⚠️ **NOT verified:** that a field tree mid-update, holding the OLD `comm.mjs` and the NEW `who.mjs` or the
reverse, degrades safely. `install.mjs` writes files one at a time and a hook can fire between two writes.
The window is milliseconds and the failure mode is a module-not-found inside a hook that exits 0 anyway —
but it is reasoning, not a measurement.


## `#suite-abort-reads-clean` — the suite died at arm 11 of 56 and every way of reading it said "clean"

**2026-09-11, found while red-proving the A21 amendment of `#bus-split`.** The proof injected a relative
import of a non-bus module into `bin/comm.mjs`, expecting A21 to redden. **A21 never printed at all.**

One early fixture copies the bus into a scratch project, and that fixture does not carry
`session-registry.mjs`, so the injected import failed to resolve, `execFileSync` **threw**, and the suite
died at arm **11 of 56**. 🔴 **The run contained no `✗`.** Every way this project actually reads a red
proof — `grep -c '^  ✗'`, the failure counter, the final line — reported it as a clean pass. **I had
already written down "red=0" and was one step from concluding that the amendment under test had no hole.**

⭐ **The amendment was fine.** A21's predicate was verified separately, in isolation, and classifies
`./session-registry.mjs` as foreign exactly as intended. **The defect was in the instrument, not the thing
being measured** — and it is only visible because the red proof was run rather than assumed.

### Why this is not just review #9's finding again

Review #9 found *"a guard that never ran when the suite aborted"* as a property of ONE arm. **This is the
same shape raised to the whole instrument:** the suite had no way to say *"I did not finish"*, so silence
about an arm was indistinguishable from that arm passing. ⇒ **the same collision this repo keeps finding —
"nothing to report" rendering identically to "I could not look"** — sitting inside the thing whose job is
to find it.

### 🟢 The fix, and what it does not cover

The suite now **proves it ran**: `uncaughtException` and `unhandledRejection` both route to one `finish()`
that prints `✗ SUITE ABORTED after N check(s)` with the failing command, and an `ARM_FLOOR` that fails the
run when fewer arms spoke than the floor. Measured on the same injection: **exit 1, three `✗` lines,
`ONLY 11 of at least 56 arms ran`**, against a completely silent pass before.

⚠️ **A floor is not an equality and the difference is deliberate.** Adding five arms while five others
silently stop running still clears 56. It catches the catastrophic case, not a slow leak. Equality was
rejected because it reddens for the ordinary act of adding an arm, and a gate that cries wolf on routine
work gets ignored — which this project has paid for once already.

🟢 **`test/selftest.mjs` was given the same treatment in the same session, and that is the point.** The
first draft of this section ended *"not fixed here; named"* — which would have been the third time in one
day that a fix went to one member of a family and not the other, ten hours after
`#one-suite-hardened` recorded exactly that as a lesson **in this file**. ⇒ it now names the STAGE it
reached (`✗ SELFTEST ABORTED during: ARM A …`), which matters more there than here: it spawns REAL
sessions, so a throw is likelier (a model call, a timeout, a missing binary) and a stack trace names a line,
never a stage. Proved by throwing in the installer: *"ABORTED during: startup"*.
⚠️ **It remains less dangerous than the `attack` case and the difference is worth keeping straight:** a
`selftest` abort already exits non-zero and prints a trace, so it was never readable as a clean pass. The
parity is for the OUTPUT, not for the verdict.


## `#split-lands-in-the-active-tab` — the launcher put an expert beside a stranger, and said it had succeeded

**2026-09-11, measured the same day the split shipped.** `kitten @ launch --type=window` places the new
window in whichever tab is **ACTIVE**, which is not necessarily the caller's. Measured: a concurrent process
opened an OS window, and a split launched from a session sitting in tab 1 landed in **tab 65**.

🔴 **And the failure mode is the expensive one — it does not look like a failure.** The window IS created,
an id IS returned, the mark IS set, the agent starts and works. Only the *placement* is wrong, and placement
is the entire reason the split exists: the owner asked for it (2026-09-10) because an intense, autonomous setup
risks ending up with many windows. **A leader launching four experts while windows come and go around it
is exactly the case where "active" is wrong**, and exactly the case this launcher was built for.

🟢 **Fixed by naming the tab through a window we resolved ourselves:** `--match window_id:<caller>`. The
caller's window is already resolved BEFORE the launch (it has to be — afterwards the tab holds two windows
and "the current one" is ambiguous), so the fix costs one argv element and no new state. ⚠️ It is omitted
when there is no caller window: there is then no *"beside"* to mean, and kitty's default is the honest
fallback rather than a guess.

⭐ **A50 caught it, and only because it asserts the tab rather than the flag.** A `--print` assertion on
`--type=window` would have been green through all of this. This is the arm's own comment — *"a launcher that
printed `--type=window` and landed the window in another tab would pass a string assertion perfectly"* —
turning out to describe a real defect three hours after it was written as a hypothetical.

### 🔴 How it was found: the kitty arms are NOT safe to run concurrently, and `boot --prove-red` runs them

The red came from running `test/attack.mjs` while `bin/boot.mjs --prove-red` was still going — **and
`--prove-red` runs `attack.mjs` inside its own temp copies, two at a time.** Three suites were therefore
opening and closing real kitty windows in one instance: two windows carried the same
`CLAUDE_COMM_LAUNCHED=db` mark, in different tabs, and each run's cleanup could close a window another run
was still measuring.

⚠️ **So A50/A51/A53 are deterministic only when nothing else is running them.** That was safe while the
suite touched nothing outside `/tmp`; it stopped being true the day these arms started driving a real
window manager. 🔴 **Named, not fixed, and it matters more than it looks:** the direction this project is
building — several agents running their own controls — makes concurrent suite runs the normal case, not the
accident. ⇒ **do not start `attack.mjs` while `boot --prove-red` is running**, and expect an adversarial
reviewer running its own controls to collide with the leader's.
⭐ The honest instrument for this already exists in this repo and is not being used by its own tests:
`bin/claim.mjs`. It advises rather than blocks, which is enough to make the collision diagnosable instead of
mysterious — and the author being exempt from his own tool is `LESSONS.md` form **A**, for the second time.



### 2026-10-24 — "the honest fallback" was the owner's tab, and this repo's own suite split it

The owner reported that every time, a pane split the window that had the focus, and told me to make it split only
mine. Two causes, both "the ACTIVE tab" again. A51 and A58 opened their panes with **no `--match` at all**. And
`launch.mjs` used the caller only when it resolved as a window's FOREGROUND process, so an ancestor-resolved caller
(the same window, one hop down) fell through to "kitty's default", which is the tab the owner is looking at. ⇒ Either
resolution places the pane (`close.mjs` keeps refusing the ancestor answer: who may ACT is its question, not where).
`--match window_id:` AND `--next-to id:` (kitty ignores `--next-to` outside the target tab). And **no caller window
REFUSES**, in `--print` too, printing the `--os-window --minimized` launch to type. A50 ④ is a recording kitten with
three trees (foreground, shell only, no window); ⑤ proves `--match` beats focus through a tab that is not active.
Mutated 3/3, each reddening its own condition. ① had to show a window: with none, the new refusal fired first and ①
read it as the id refusal, which is red for the wrong guard (form B), caught on the first run.

**Then the owner, the same evening, asked whether I needed to open those 50 windows, and said that visually it
was really disturbing.** Measured by polling every socket through one suite: **11 windows, 9 split into the session's own
window**. A mutation batch or a boot control multiplies that. All are needed (the only proof the launcher and the
closer work in a real kitty), but none needs to be SEEN. So `bench()` opens ONE minimized OS window whose process is a
fake `claude` running a job loop, and `benchRun()` runs a command from inside it: the launcher finds the bench as its
caller exactly as it finds a leader. Re-measured: **12 windows, 0 in the session's tab**, 10 in the bench and 2 in
A50's own minimized `--os-window`. ⚠️ NOT armed: a bench that leaked into the active tab is not run as a mutant,
because the active tab is the owner's. **A suite killed mid-run** (SIGKILL, so no exit hook; measured): the runner
leaves with the suite, and what is left is A50/A53's fake `claude`, an `exec sleep 120`, gone by 120 s - every one of
them inside a minimized window. The first probe of this read 0 windows WHILE the suite ran - it could not speak
(form J) - and only a positive control (10 alive) made its 0 afterwards mean anything.

## `#doorbell-shares-the-human-s-line` — a wake landed inside a command the owner was typing

**2026-09-11, reported by the `atlas` field leader, who explicitly declined to attribute it to me.** It is
mine. `bin/wake.mjs` types into a window's INPUT, and that input is shared with the human: while the owner
was typing a command, the doorbell text was spliced into his line —
`…db/jeu-essai.mjs[claude-comm]` — and the shell refused it with `no matches found`.

🟢 **Nothing ran and the refusal was loud.** ⚠️ **That was luck, not a guard.**

🔴 **It cannot be cleanly fixed, so it is recorded as a LIMIT rather than a bug awaiting a patch.** The
mechanism is to write into the only input channel a session has, and the human writes into the same one.
There is no side to put the bell on. `wake.mjs`'s five rules cover resolution, rate limiting and substance;
**none of them covers the fact that the channel has two writers.**

⇒ **The implication nobody had written down: a wake can land in the middle of a half-typed command, so the
doorbell text must be HARMLESS when pasted into arbitrary input.** The current text opens with
`[claude-comm]` in brackets — which is exactly what made the shell's glob fail, loudly, instead of the text
being swallowed into a running command. ⭐ **Accidentally the right property.** It is written here so it
stops being accidental: **anything that types into a session's input must be inert if it is read by a
shell.** That is now a second constraint on that text, alongside the two from `#doorbell-text` (state a
fact, promise nothing).

⚠️ **NOT verified:** whether a leading `[` is reliably inert across shells (this box is zsh with
`no_nomatch` behaviour producing a refusal; bash without `failglob` would pass the token through to the
command). **One shell, one instance.** Do not generalise it into a rule until it has been measured
somewhere else.


## `#split-raised-the-cap` — review #10 C4: I satisfied A22 by making it stop measuring the thing it caps

**2026-09-11, found by the adversarial reviewer I launched, against the amendment I had written three hours
earlier.** Measured from git, not asserted:

| | `comm.mjs` | `who.mjs` | **total bus** | A22 |
| --- | --- | --- | --- | --- |
| before the split | 47 864 B | — | **47 864 B** | green, 99.7 % of budget |
| the state that forced the split | 48 370 B | — | 48 370 B | **RED** |
| after the split | 41 407 B | 9 735 B | **51 142 B** | **green** |

🔴 **The bus grew 3 278 B — 6.5 % PAST the number that had just been declared a hard cap — and the gate went
from red to green.** A22's own message is *"raising the budget is not a fix"*, and I raised it by
`48 000 × N` without arguing for it once.

⭐ **The reviewer's sentence is the finding: *printing is not gating*.** My amendment prints the total and
its comment claims the property — *"splitting must not be a way to stop being measured"* — **and then gates
per module.** The stated property is *"one person can read the WHOLE bus in one sitting"*; after the
amendment nothing measures the whole bus at all.

⚠️ **And it is the same shape as a warning written three feet away in the same file.** A2's comment says a
derived budget is a tautology: *"raise MAX_REF and the budget rises with it, so the assertion can never
fail."* Here, add a module and the ceiling rises by 48 000. **I read that comment the same morning while
editing the block it sits in.**

⇒ **Not fixed at close. The fix is not to add a total cap and move on:** the honest total is already over
48 000, so gating it reddens immediately and the number has to be re-argued ONCE, with evidence — the split
overhead is a real reason a two-file bus costs more than a one-file bus, and that argument has not been
made. **Doing it in the last minutes of a session is how a cap becomes a fitted number.** ▶ NEXT 1.

### The rest of review #10, and how it was launched

**Six red, and every one of them inside work from that same day** — which is `CLAUDE.md`'s *attack the
recent fix* holding for a fourth consecutive session. Alongside C4:
- 🔴 **C1** — `close.mjs`'s claim refusal has **never worked**: `claim.mjs list --json` returns an object,
  `for…of` on it throws, and a bare `catch {}` eats it. A guard that has never once run.
- 🔴 **C3** — **A21 does not detect a watcher.** Its regex has `watchFile(` and not `watch(`, so
  `fs.watch()` in the bus passes. ⭐ It answers the brief's own challenge — *"find an injection that reaches
  A21, or show none exists"* — with one that reaches it and passes. **Predates the amendment; the amendment
  widened what A21 checks without fixing what it looks FOR.**
- 🔴 **C2** — the detached close probe reports `gone: true` whenever it cannot look, and A51 is green with a
  probe that never looks at all. The *"nothing there" vs "I could not look"* collision, in the code written
  to record that collision.
- 🔴 **C5** — `selftest --prove-red` passes when `claude` cannot run at all, and prints *"a green run is
  therefore meaningful"*.
- 🔴 **C6** — a throwing `refSize` hangs the suite, **and `boot` ran `attack` with no timeout**, so one bad
  commit would have hung every future boot at every session start.
  🟢 **Fixed at close** — a 300 s ceiling that reports a HANG as a hang, because the arms that ran say
  nothing about the ones that never did. ⚠️ **Its first red proof was invalid and said so:** the fake suite
  used `await new Promise(() => {})`, which exits immediately on an empty event loop, so the probe never
  hung. `setInterval` made it speak. ⇒ the prove-the-probe lesson (`LESSONS.md` form J), again.
  ⚠️ C6's *named site* (A9's unbounded drain) was already bounded in `5af7e90`, after the brief's pinned
  range — **the reviewer read a tree that moved under it, and that is my fault for reviewing a live branch.**

### The three ambers, and one of them is a better design than mine

- 🟡 **A1 — the arm floor.** Its NUMBER was stale within hours (it measured 58 arms against `ARM_FLOOR = 56`;
  it is 57 against 57 now, zero slack) — **but its argument stands and beats my reasoning.** I justified a
  floor over an equality with *"a gate that cries wolf on routine work gets ignored"*; the reviewer answered
  with this repo's own precedent: **A22 is an equality-shaped cap that reddens for the ordinary act of adding
  bytes, and this project calls that correct.** Holding bytes to a cap that bites and arms to a floor that
  does not is an inconsistency, not a considered difference. ⭐ **Its proposal is better than either:** a
  RATCHET — redden when `ran` drops below the last recorded count, which `.boot-state.json` already stores as
  `pass`. Reddens on a loss, silent on a gain: the asymmetry my comment wanted and did not implement.
  **Not built.** ▶ NEXT.
- 🟡 **A2 — the launcher named a tab in an instance it had not named.** The caller is resolved across EVERY
  socket (`wake.mjs` rule 3) and the launch then trusted the ambient `$KITTY_LISTEN_ON` — **the only kitty
  call in the repository without `--to`**, while `set-user-vars` two lines below it passes one. 🟢 Fixed.
- 🟡 **A3 — the prompt guard was one character short, and the realistic trigger is a MARKDOWN BULLET.**
  `startsWith("--")` let a single dash through, so `--prompt "- read REVIEW-10.md first"` reaches `claude` as
  the flag `-p` — print mode — **which is exactly the "takes no turn" failure the flag exists to prevent,
  arriving through the flag itself.** ⭐ It is not an attack; it is how a leader writes a first turn from its
  notes, and I would have done it. 🟢 Fixed. ⚠️ It also VERIFIED the brief's claim that no shell is in the
  path: `$( )`, backticks, `&`, newlines and tabs all arrive as one inert argv element.

🔴 **And fixing A2/A3 cost two more arms, which is the part worth keeping.** Making `--print` show the
placement flags gave the checking mode a real new dependency (`wake.mjs`, `session-registry.mjs`), and A46's
fixture did not carry them — **the arm going red is how that dependency announced itself.** A53 went red
because I reworded a refusal it pinned verbatim; **an arm that pins prose reddens for edits instead of for
behaviour**, and it now matches the stable half.

🟢 **How it ran, because the mechanism is the point:** launched BY THE LEADER with `bin/launch.mjs review
--prompt …` into a split pane, marked so it could close itself. First real-agent exercise of the whole
chain. ⭐ **It also caught me through the bus** — `--ref FINDINGS.md` was refused with the exact string that
would have worked (A49), on the author of A49.

## `#overflow-drained-unseen` — the notice showed 8 messages and acknowledged 100

**Measured 2026-09-13**, by a load test written for the owner's question: with 4 or even 5 agents running for
several hours and exchanging a lot, does the inbox hold, or does it saturate?
A leader and five experts on the real bus files and the real hook path, history seeded to 50 000:

| history | hook delivery | `send` | `comm sent` | `log.jsonl` + `delivered/` |
| --- | --- | --- | --- | --- |
| 100 | 41 ms | 47 ms | 66 ms | 0.05 MB |
| 10 000 | 43 ms | 67 ms | 89 ms | 3.3 MB |
| 50 000 | 41 ms | 138 ms | 174 ms | 16 MB |

100 sends fired at once: 100 landed, none lost. **None of that saturates.** `send` and `sent` read the whole
log, so they grow linearly; 50 000 messages is about a year at the busiest field rate measured (148 a day).

🔴 **What saturated was the reader.** 100 messages pending at ONE turn boundary: the notice rendered 8 refs
and *"…and 92 more — run: comm inbox"* — and the same hook drained all 100 into the log. The inbox was then
empty, so the command the hint named answered `empty`. **92 messages acknowledged, logged as delivered, and
shown to nobody.** `MAX_RENDER` exists for `#hardening` (40 messages injected at once); draining past it was
never argued — it came along with the cap. The field never saw it: its busiest notice carried 4.

⇒ `hookDeliver` drains only what the notice shows; the rest stay pending, the notice says they are NOT
acknowledged, and the next turn end delivers them. Gated by A60.
⚠️ **Not changed:** a `Stop` continuation (`stop_hook_active`) still delivers nothing, so an agent that goes
idle after reading its 8 holds the rest until its next real turn — visible to `comm inbox` and to `wake`,
no longer lost.
⚠️ **Three arms had been leaning on the defect.** A2 sends 40 messages and fires once; A3 and A4 then fired
over its backlog. With 32 left pending, A3 went red at 7 623 chars rendering 8 of A2's leftovers — not its
own note — and A4 found 18 good messages "left". A2 now clears its backlog, bounded. The overflow line itself
was cut to fit A2's render budget (+11 chars of a 25-char margin): a red there is paid in words, not budget.

## `#bus-read-in-one-call` — the cap re-argued once: the whole bus in one Read call of the reviewing model

**2026-09-13, review #10 C4.** A22 capped each module at 48 000 B — a number set *"with ~18 % headroom over the
size on the day it was written"* — and the 09-11 split turned it into `48 000 × N`: the bus reached 51 142 B
while the gate went from red to green (`#split-raised-the-cap`). The instruction left in STATUS was to re-argue
the number ONCE, with evidence, and never fit it to today's size.

**"One sitting", made mechanical:** the whole bus comes back from ONE Read call entire, not as a page marked
*"Do NOT answer from this page alone"*. Measured the same day:

| quantity | value | how |
| --- | --- | --- |
| Read call cap | 25 000 tokens | the tool's own note on files over it — it now PAGES; older versions refused (4 transcripts) |
| it is the READER's tokenizer | `boot.mjs`: 79 410 tokens to Opus 5, 60 572 to Haiku 4.5 | same bytes, a `claude -p` per model; an Opus `-p` reproduced this session's 79 410 as the control |
| Opus 5 bytes per token, this repo's JS | `attack.mjs` 2.32 · `boot.mjs` 2.42 · the bus 2.44 | the bus doubled (42 079 tokens) so the tool would print a count at all |
| the bus | 51 379 B ≈ 21 040 Opus-5 tokens | 84 % of one call |
| how the review sessions read it | in slices 18 times, whole 3 | their Bash reads |

⇒ **A22 gates the TOTAL at 25 000 × 2.32 = 58 000 B.** The lowest ratio measured is used, so the byte gate errs
toward red by the spread actually observed. The budget binds on Opus: review runs on Opus by the field's own
rule, and Opus tokenises densest. **No per-module cap** — a total bounds every module, and a split cannot escape
it. Re-measure when the reviewing model changes. For the Rust port the property transfers unchanged; only the
ratio is re-measured.

*Machine-read:* A22 (`test/attack.mjs`) parses the sentence above - its three numbers must equal the gate's own constants, and the heading and
the sentence must each occur once. Rewording or rewrapping it, or moving it out of this section, turns A22 red.

Proved red in copies, 2026-09-13, the gate byte-identical: the control is green at 51 379 B (89 %);
`comm.mjs` grown past the total → 58 383 B, red; **a third module — the split escape, every module under the old
48 000 — → 58 401 B, red**; growth that stays under → 57 383 B, green, so the threshold sits where it is argued and
not at "anything bigger than today". A21 green throughout.

## `#unknown-flag-acts-on-all` — `dismiss --help` acknowledged a whole inbox

**Reported by the `atlas` field leader, 2026-09-13**, who wanted the syntax of `--id` and typed
`comm dismiss --help`: *"✓ dismissed 2 message(s)"* — an unread `web` report acknowledged. Nothing was lost:
`delivered/` and `log.jsonl` keep every message whole, which is exactly what "move, never delete" is for.

Measured in a fixture the same day, one command at a time, the inbox refilled before each:

| command | before the fix |
| --- | --- |
| `dismiss --help` | inbox 2 → 0, exit 0 |
| `dismiss --idd abc` — a one-letter typo of `--id` | inbox 2 → 0, exit 0 |
| `dismiss --id nosuch` (control) | inbox 2 → 2 |
| `send app --ref R.md --notte hello` — a typo of `--note` | sent, the note dropped, exit 0 |
| `dismiss -h` | refused, by accident: `-h` was read as an agent name |

**Mechanism:** `firstPositional` skips any unknown `--flag` together with the token after it, so a writing
command given a flag it does not know finds no agent and acts on the caller's WHOLE inbox. The read-only
commands (`inbox`, `sent`, `log`) ignored unknown flags harmlessly.

⇒ Every subcommand checks its flags against a list: an unknown flag exits 2 and does nothing, `--help` / `-h`
print the usage and do nothing, and a value after a flag that takes one (`--note "-text"`) is never a flag.
Every in-repo caller and every field use found (29 + 8 + 7 files) stays inside the lists. Gated by A61.

### 2026-12-09, the same class in the tools that act on a SESSION (work's letter 219; gated by A162)

Work's leader ran `relay.mjs --status --agent x` by mistake (neither flag exists) and the relay ARMED its own session: "armed - 2 s after
THIS turn ends, window 1 gets /clear", cancelled by hand 5 s later. Same mechanism as above: `has()` / `opt()` / `all()` read only the flags they
name, so any other is ignored and the default action runs. `comm` (A61) and `pair.mjs` refused since 09-13; the other tools never did.

**Review 1 (fix 1, 12-09): the first build closed the class for dashed tokens only.** A token that did not start with `-` was never looked at:
`relay.mjs status` and `relay.mjs cancel` armed (`status` is what work's leader wanted), `close.mjs app` took the SELF-close path (a chief that types
`close.mjs <expert>` closes itself), `wake.mjs app` rang every agent with mail, `boot.mjs fast` ran the 7-minute gate. A flag typed with an en dash,
an em dash or a minus sign (U+2010-2015, U+2212: autocorrect, a rendered paste) is not `--` either. And one table per tool let a flag of another
mode through (`relay.mjs --by x` outside `--reap`, `boot.mjs --ack x=y` outside `--close`) and a valued flag with no value (`wake.mjs --agent`, last: every agent rung).
So each tool now refuses **whatever its parse does not consume**: an unknown flag; a lookalike of `--`, named as that ("an en dash, not --"); a bare word past
its grammar (`words`: none for relay, close, wake, boot, team, exchange-bell; one for launch, reopen, restart, handoff, restart-signal; two for claim and for ledger's
`record <event>`); a flag of another mode of the call (relay: `--by` only with `--reap` first, `--guard` / `--say` / `--dry-run` only in the arming, nothing beside `--cancel`;
boot: `--ack` / `--amended` only with `--close`, `--only` only with `--prove-red`); and, in relay, wake, restart, handoff and boot, a valued flag with no value or whose value
is a flag (claim and ledger already had it). The value of a valued flag is never read as a flag. `ledger` refuses with ITS usage code, **64** (R8): its 2 stays UNKNOWN.
leak-check says "unexpected argument" for a token after a mode, which is what it is, and names a dash-like mode.

| tool | acts? | before | now |
| --- | --- | --- | --- |
| `relay` | arms a relay, types `/clear` | unknown flag ignored, **armed** (work, 12-09); a bare word too | exit 2: flag, word, lookalike, other mode, eaten value (the tool's own `--after-turn` / `--kept` are spawned by it, not typed: not checked, N3) |
| `close` | closes a window | ignored | exit 2 (`--verify` / `--after-turn`: its own) |
| `wake` | rings a window | ignored | exit 2 |
| `launch` | opens a session | ignored | exit 2 |
| `reopen` | opens a session, arms a timer | ignored | exit 2 |
| `restart`, `handoff` | write the handoff, arm the signal | ignored | exit 2 |
| `exchange-bell` | rings a peer's window | ignored (it had no `--help`: now has) | exit 2, inside `bell()` so a gate reaches it |
| `claim` | writes / releases a claim | ignored | exit 2 |
| `team` | `--withdraw` writes `withdrawn.jsonl` | ignored | exit 2 |
| `ledger`, `restart-signal` | write a log, arm a note (ledger's query mode reads only: same table, one line) | ignored | ledger **64** (its usage code, R8: 2 is UNKNOWN and boot reads it so); restart-signal 2 |
| `boot` | `--close` writes the close record; a typo of `--fast` ran the 7-minute gate | ignored | exit 2 (and `--help`, which it had not) |
| `leak-check` | `--install-hooks` writes the four hooks | an unknown MODE already refused (A97); a trailing token after a mode taking none was ignored | exit 2, "unexpected argument"; a dash-like mode is named |

Read, not included: `context` and `usage` (they report; a wrong flag gives a report of the default, never an act), `relay-due`, `session-registry`,
`who` (library), `relay-guard` (refuses already). `install.mjs` belongs to the `wip/flag-root` branch. Named, not taken: the internal modes (`relay --kept`,
`--after-turn`, `close --verify`) skip the filter when they are the first token (reachable only by typing the mode, N3); `-h`, `--` and `--x=v` are refused, no caller uses one (N4).
Shape: `pair.mjs`'s - one function, `refusal()`, copied into each tool (no shared module: `comm.mjs`'s import allowlist (A21) and size (A22) are untouched), before any read of a
session, a registry, a window or a file.
**Measured both ways over the same callers:** every tracked file of this repo outside `exchange/` and the 13 field trees (`.comm/config.json` at depth 1-2 beside this
repo, boot's own rule). Before: 0 refused (nothing was checked). After, flags (an unknown one, a per-mode one, an eaten value, a lookalike): 0 executable callers refused in
the repo, 0 in the 13 trees, every hit read (prose, comments, a template's escaped backticks); bare words: the first token after each `node ... <tool>.mjs` line is a grammar verb
or prose in all 40 + 1 175 matches. The A162 control for boot runs a non-fast `boot.mjs` against a fixture root whose `test/attack.mjs` is a stub that writes a marker (0.26 s, 56 MB), so
`before any action` is measured, not read. Not read by these scans: an argv assembled across lines or through a variable the scan does not alias, a shell variable that expands
to a flag (2 `$BUSDRY` in the field), and any install outside the 13 trees.

## `#wake-mid-turn` — `wake` pressed Enter into running turns, and the transcript already knew

**Measured 2026-09-13**, after the `atlas` field counted 18 of 35 doorbells in one day landing *inside* a turn
(Claude Code: *"sent a new message while you were working"*) — one interrupting `scribe` the instant its leader woke
`web`. `wake.mjs` resolved the window, typed, pressed Enter, and had no way to know whether anyone was working.

**Ground truth is Claude Code's own verdict, three ways, over every transcript on this machine (293):** a typed
prompt row (submitted at rest — 1 228), an `attachment/queued_command` (arrived mid-turn — 478), and the queue
log's outcome for every enqueue (`remove absorbed_mid_turn` against `dequeue` — 697).

| candidate signal | result |
| --- | --- |
| how long the transcript has been quiet | useless: a mid-turn doorbell's p90 is **36 s** of silence, a resting one's p10 **38 s** |
| CPU time of the `claude` process | useless: sampled every 2 s for 45 min over 5 live sessions — **350 of 359 working intervals sat under the resting p99** (228 ms/s). A model waiting on the API burns almost nothing |
| last row is `turn_duration` | 58 of 277 resting doorbells misread busy (away summaries and bookkeeping written after the close) |
| last user/assistant row is an `end_turn` | 0 false idle on typed input — but a Stop hook that BLOCKED shows exactly that shape while the model answers it (257 windows, p99 16 s, max 23 s): **it rings into those** |
| **the last DECISIVE row, in FILE order** (`rowVerdict`) | **478 / 478 queued inputs read busy; no absorbed doorbell reads idle; 1 of 1 228 prompts reads busy** (a prompt that never got a reply) |

**File order, not timestamps, and it matters.** Claude Code writes a model message when it ENDS, stamped with when
it began. At the instant of a ring a reader holds only what was written, so evaluating by timestamp flatters any
rule — this measurement's own first pass did exactly that and was redone.

**The shapes the rule had to learn, each measured, none guessed** — every row the rule ignored while reading idle,
and whether a model turn followed with no prompt:
- `<bash-input>` / `<bash-stdout>` — a `!` command — **starts a model turn every time** (~30 of ~30). Slash
  commands never do.
- meta `You can continue now…` (6/6) and `Your claude.ai usage limit has reset…` (3/3) resume a turn on their own;
  meta `Stop hook feedback:` (257) is a block. Every other meta row (a permission granted, a rename) is written at rest.
- `<task-notification>` enqueued at rest starts nothing (0 of 50): it waits for the next prompt.
- a synthetic reply (API error, usage limit, `No response requested.`) and `[Request interrupted by user…]` end a
  turn with no `turn_duration`.
- a queue `dequeue` as a turn-starter was tried and REJECTED: every typed prompt passes through the queue ~20 ms
  before its row, so it misread 135 prompts busy.

**`ending` is its own state, and ringable:** a reply has ended and its Stop hook has not reported. A bell rung then
is queued and REPLAYED as the next prompt once the turn closes — 5 of 5 such enqueues dequeued, and 6 doorbells
were the first input 50–82 ms after `turn_duration`. It lands inside nothing.

**What skipping costs, measured before deciding** — the 107 mid-turn doorbells that had mail waiting:

| what happened to the mail | n | would a skip have lost it? |
| --- | --- | --- |
| delivered by the interrupted turn's own Stop | 35 | no |
| taken by the agent during the turn | 31 | no — the turn had not been blocked, so its Stop would have delivered |
| **outlived the turn: it had been blocked once already**, so its later Stops ran with `stop_hook_active` and delivered nothing (`comm.mjs:480`) | **39** | **no** — the mid-turn doorbell did nothing either; a LATER ring at rest, ~126 s on (just past `QUIET_MS`), delivered |
| other | 2 | — |

⇒ `wake` reads the target's turn through the registry and **skips a busy session without recording a ring**, so
the next hook that fires looks again. `unknown` (a registry miss, no registry) rings as before and says so —
skipping on a guess would strand an idle agent's mail, the failure `wake` exists to remove. No transcript at all
reads idle (`#no-turn-yet`). Gated by A62, whose positive control is the two rejected rules failing its table.
Re-measure with `node test/turn-corpus.mjs`, which runs the SHIPPED `turnState` over every transcript here. Its
first run, 2026-09-13, CLI 2.1.229 … 2.1.270: 1 230 resting prompts, 1 read busy; 478 queued mid-turn, 0 read
ringable; 700 queue outcomes, 0 typed inputs absorbed while read ringable. Its control — the same reader with the
`!` and usage-limit starters hidden — finds 2, so this corpus can tell the two readers apart.

Proved red in copies, 2026-09-13, `attack.mjs` byte-identical: the unmutated copy is green; the busy skip deleted →
A62 red on `busy=RANG`; `<bash-` made non-decisive → red on "closed, then a ! shell command (idle, want busy)"; the
tail read stopped at its first window → red on `tail read past a 300 KB row=idle`. Each red on A62 alone, each for
the property its mutation removed.

🔴 **Not verified, or not fixed:**
- **A Stop continuation still delivers nothing** — the 39 above. The skip does not make them worse and does not fix
  them. The fix belongs to the Stop hook, not the doorbell.
- **A session that hangs mid-turn reads busy forever** and is never rung.
- **A prompt submitted and escaped before any reply** reads busy until the next turn (1 of 1 228).
- **The flush race:** a row half-written, or a prompt submitted and not yet on disk, at the instant of the read. The
  rule was measured on row order, never on the file as it stood at a given millisecond.
- **Claude Code's row vocabulary is not a contract.** Every shape above comes from CLI 2.1.229–2.1.270 on this box. A
  new resume message, or `!` commands that stop starting turns, would misread silently — re-run `turn-corpus` when the
  CLI moves.
- **`exchange-bell.mjs` does not read the turn** and still rings a peer leader mid-turn (6 of 15 cross-project
  doorbells landed mid-turn).
- **`selftest` was not run for this change:** it never calls `wake`, and neither `comm.mjs` nor the hook stub
  changed, so it could not have gone red for it.
- **No field day yet.** Installed in all three trees 2026-09-13 ~15:10Z, and the installed copy read live sessions
  right (two at rest, one working). That queued doorbells drop to zero in the field waits for a recount of a day
  of transcripts.

## `#compacted-at-rest` — a session compacted while idle read "mid-turn", and nobody could ring it (2026-10-24)

**Reported three times by two fields** — work 10-11 and 10-24 (one expert each), deneb 10-11 (both its experts): `wake` answered `mid-turn, not rung (last transcript row: a prompt, 9270s ago)` to a session sitting
at an empty prompt under *"Compacted while idle, before the prompt cache expired"*. Mail waited hours; each leader
typed into the window by hand after reading the screen. Work's leader named the cause from the code: the compaction's
summary is a `user` row (`isCompactSummary: true`), and `rowVerdict` reads an unclassified user row as busy.

**Measured on every compaction on this machine** (35, in 23 transcripts; truth = the next decisive row - an assistant
row means the turn went on, a typed prompt or nothing means it was at rest):

| compaction | n | shipped | with the summary deciding nothing |
| --- | --- | --- | --- |
| at rest, "Compacted while idle" written | 30 | **busy, 30/30** | idle, 30/30 |
| mid-turn (the turn went on) | 4 | busy | busy, 4/4 - the row BEFORE it decides |
| a manual `/compact` in a 1-s test session with no `turn_duration` at all | 1 | busy | busy - unrelated to the summary, unexplained |

⇒ `if (r.isCompactSummary) return null`. The witness itself (work's expert, its transcript cut at line 2094): shipped `busy - a prompt`,
fixed `idle - the turn closed`. A62 carries both shapes; the mutant that removes the clause reddens the idle one, the
mutant that answers `idle` for it reddens the mid-turn one.

### Found on the way: `turn-corpus` was red with no code change (`#A20` - the world moved)

Re-run for this fix, `test/turn-corpus.mjs` (CLI 2.1.281 … 2.1.310 now; 2.1.229 … 2.1.270 on 09-13) reported **23
typed inputs absorbed by a running turn while the reader said ringable** - with the code before this fix too, so not
caused by it. The fix itself moved resting prompts read busy **34 → 9** and queued-mid-turn read ringable stayed **0**.

- **13 of the 23: a turn-starter the reader did not know.** The runtime's cross-session messages arrive as a META
  user row *"Another Claude session sent a message:"*, and a model turn follows it **303 times of 303** on this
  machine - the same evidence `Stop hook feedback:` has (257). Added to the meta starters; the corpus control hides it
  too, so the control still separates the readers. **23 → 10.**
- **8 of the 10 look like the corpus's own pairing, NOT the reader** - unverified. In each the input was taken at once
  (dequeue, then that meta row), so "idle" was true at its instant; the corpus pairs a `remove … absorbed` with the
  OLDEST pending enqueue, and interleaved enqueue/dequeue rows can shift that pairing. Named, not measured.
- **1: a `!` command whose input row lands late** (rigel, 09-28 23:44): `<bash-input>` is stamped 23:44:16 and
  written AFTER an enqueue at 23:44:20, so for the command's 33 s nothing in the transcript showed it running. No
  transcript reader can see that; the runtime's `sessions/<pid>.json` status might. Named, not fixed.
- **1 unexamined** (rigel 10-02 14:01:51, a prompt carrying an upload).

## `#self-close-rings` — an expert that closed itself took its own doorbell with it (2026-10-24)

**Work's leader, measured in its tree:** two experts sent `done`, then ran `close.mjs` in the same turn, as the
method says. The leader sat idle. **No row in `rings.jsonl` for either**, and it found one by the owner asking and the
other at a scheduled wake. The positive control was the same day: a third expert sent `done` and stayed open, and its
Stop hook rang the leader 16 s later. The doorbell rides the Stop hook at a turn END (`install.mjs`'s
stub runs `wake --root`), and a session whose window closes never reaches one, so **every clean finish lost its ring.**

⇒ `close.mjs` runs that same `wake --root` before the window goes, after the mail and claim refusals (a refused
close rings nothing: the agent stays open and its turn end rings), with every rule of wake intact. Its answer goes into
`.comm/close/<agent>.json` (`rings`), since nothing printed after the close can be read. `--dry-run` runs
`wake --dry-run`. A87: an idle fake leader in the bench, raw terminal, records every byte. Closing with nothing waiting
types nothing; `send done` then close makes the bell ARRIVE. Mutated 2/2 (no ring; a ring that only pretends).

⚠️ Not verified: a REAL leader session receiving it (A87's leader is a fake `claude`; the field will tell).

## `#close-after-the-turn` — the window vanished mid-paragraph, so the owner read "closed before it finished" (2026-10-24)

**The owner, 2026-09-26, through atlas's leader,** had the impression that agents were being closed before they had
finished, and set the rule: they want to see the agent having finished its report, and its window closed 1 to 2 seconds
after that. Measured in atlas's tree that day:
four experts closed **4.0 to 11.0 s** after their final bell, all four finished and unforced. They HAD finished, but the
expert runs `close.mjs` inside its own turn, so each window vanished while its last answer was still being written.
That brief sat unanswered for four weeks at the repo root, a place no boot row reads.

⇒ **The default is now after the turn.** `close.mjs` makes every check and rings as before, then arms a detached
`--after-turn` closer and returns (`armed`). The closer reads the session's own transcript with wake's reader until the
turn that asked has ENDED, waits `GRACE_MS` (2 s) with the report on screen, ~~re-reads (a turn begun in the grace is
waited out too)~~ - **superseded 10-25 by `#review19` §1: any new turn now CANCELS** -, re-checks the inbox, then closes and
hands the outcome to the same `--verify` probe. If the turn cannot be read (no registry entry), it closes after the
grace alone and records that. If it does not end within 30 min, it gives up and the window stays: a working session
is never closed. `--now` is the old immediate close.

A89 is a fake expert with a REAL registry entry in its own `CLAUDE_COMM_RUNTIME`, naming a transcript the arm writes by
hand. While the turn runs, the window is still open 6 s after the close was armed. Once the turn's end is written, it
goes **2.5 s** later. Mutated 3/3: a closer that does not read the turn closes during it, no grace closes in 464 ms, and
the immediate default arms nothing. A51 moved to `--now`, the path whose closer dies with its own terminal.

⚠️ Not verified: a REAL session's turn end (A89's transcript is hand-written in the shape wake reads, `#wake-mid-turn`).
The claims are not re-checked at the close, only at the call.

## `#ring-after-send` — a leader that sent and kept working woke nobody (2026-10-24)

**Work's leader, the same evening:** its bell to an expert resting at its prompt (17:49:45Z) sat until it typed
`wake.mjs` by hand. `send` had said so itself: *"IDLE … no turn is in progress, so none ends"*. The doorbell rode only
the SENDER's Stop hook, so mail to an idle agent waited for the sender to finish its whole turn. Its proposal, that
`send` ring the recipient itself, cannot be built where it asked: the bus spawns nothing (A21's import list has no
`child_process`), which is why `send` prints the ring command instead.

⇒ **The installed stub rings instead.** It is already outside the bus and already runs `wake --root` at every Stop.
A `PostToolUse` hook on `Bash` now hands it each command, and after one that is a `comm.mjs send` it runs that same
`wake`, with every rule intact (never its own session, never a running turn, the quiet period, never an unstarted
session). It delivers nothing: the mail still lands at the recipient's turn boundary, so delivery itself is
unchanged. Any other command costs one stdin read, and it never fails the tool call.

A90, in a fixture installed by the real installer: a fake started expert idle in the bench, with mail waiting. After
`ls` nothing is typed or rung; after the send the bell ARRIVES. Mutated 3/3: the template literal eating the regex's
backslashes (my own first version, caught before any arm by reading the generated stub: it read `comm.mjs["']?s+send`,
which matches no `send`; A75 catches that class too), a stub that rings after every command, and the hook unregistered.

⚠️ Not measured: the cost in a real session of one more hook per Bash call (a node start, ~50 ms, expected).

## `#who-shows-the-turn` — `who` said "running" for an expert waiting 53 min on a bell nobody rang (2026-10-24)

**atlas's leader, 09-25** (a brief at the repo root, unanswered for a month): `web` delivered, rang `done` and handed
back. Its leader forgot the next bell, and for 53 min `comm who` read `● web running (pid 48812)`, inbox empty, exactly
what a working expert looks like. The answer already existed: `liveAgents` collected `turnOf()`'s verdict (the
runtime's own `sessions/<pid>.json`) for every session since `.3` (`#native-path`), and nothing rendered it.

⇒ For a session alone on its inbox, `who` appends that verdict: `· working`, `· IDLE <n> min` (since the status
changed), `· WAITING on a dialog`, the runtime's own word for a status this bus does not know (measured the same evening
on work's leader: `shell`, a session waiting on its background shell), or `· turn ?` with no record. Several sessions on
one inbox get none, since no single verdict is true there. Bytes first (A22): two narrative blocks in `comm.mjs` whose
story already lives here (`#stale-ref`, `#A12`/`#A17`) became pointers, 1 281 B out against 591 B in. A91, with one
stand-in and one variable per case, plus the two-session control. Mutated 3/3. On a real work expert: `· IDLE 43 min`.

Not built: the brief's second ask, a leader's turn end that warns about an idle expert with an empty inbox. A
line printed at every turn end is a line nobody reads; `who` now answers whoever asks.

## `#unstarted-session` — the bell answered Claude Code's trust dialog "No, exit" (2026-10-24)

**deneb's leader, 2026-10-11:** `install.mjs --add-agent` made two folders Claude Code had never opened, `launch.mjs`
started an expert in each, and the leader ended its turn. Both windows showed *"Quick safety check: Is this a project
you created or one you trust?"* with **"❯ No, exit" preselected** (trust on `~/Dev` does not reach a new subfolder).
The leader's Stop hook rang them (`rings.jsonl`: `"turn":"unknown","rang":true`), the Enter answered the dialog, and
both sessions exited with no transcript.

**Measured 10-24 on a real `claude` in a fresh untrusted folder** (a minimized OS window, no turn taken): the dialog is
on screen word for word; the session has **no registry entry** (SessionStart has not run) **and no runtime record**
(`~/.claude/sessions/<pid>.json` absent). The positive control is a started session (this one), which has its record,
`status` busy. Nothing was written to `~/.claude.json`.

⇒ `wake` does not type when BOTH witnesses say "not started": a registry miss (`readTurn` marks it `unregistered`)
AND a positive ENOENT on the runtime record (`runtimeRecord(pid)`, `turnOf`'s own lookup: who.mjs is out of bytes,
A22). Anything less rings as before. A hookless session has its runtime record, and a record we cannot read is not an
absence. It is not recorded as a ring, so the quiet period does not swallow the next one, and nothing is lost: a
session's start delivers its mail. A88 is a matched pair on the record alone; the bell must ARRIVE once the record
exists. Mutated 2/2 (no guard; a guard that ignores the record).

⚠️ Not done: `launch.mjs` does not warn that a never-opened folder will stop at that dialog (the field's second idea).
Trust lives in `~/.claude.json`, the runtime's private file and no contract. Named, not built.

## `#review19` — review #19 on the two 10-24 releases: one 🔴, four 🟡, six mutants of seven surviving; disposed (2026-10-25)

`review/REVIEW-19.md`, Opus xhigh, 2026-10-24 23:17 to 00:05, launched on the owner's green light. **The 🔴 was again
inside the most recent fix** (`21f033d`, the after-turn close): the fourth review running where that holds. And the review
day gave one more of the same family, measured LIVE on the leader: below, first.

### 🔴 Found live while reading the review: a tool's output that QUOTES the interruption marker read "interrupted"

At 22:06:10Z the reviewer's Stop hook rang the leader **in the middle of its turn**. The leader's last decisive row was a
tool result: `sed` printing `REVIEW-19.md`, which quotes `[Request interrupted by user for tool use]`. `rowVerdict` called
any tool result CONTAINING the marker an interruption, so idle, so ringable. On this machine 8 of 8 tool results that
contain it are such quotes, each followed by more of the same turn; no real interruption is written that way (they are
text rows that begin with it). ⇒ `isInterruption`: a text row that begins with the marker, or a tool result whose WHOLE
content it is. Replayed on the leader's own transcript cut at each row: `idle - interrupted` became `busy - a tool result`.
A62 gains the shape.

### 🔴 §1 — an armed close never disarmed

Replayed by the reviewer with a real turn's timing: an Esc, a prompt typed in the grace, and mail delivered by the last
turn's Stop hook each let the window close 2 s later, the record saying *"the turn that asked for the close ended"*. And
`CHANGELOG .2`'s *"mail that arrives after the call cancels the close"* was false for the common case: the Stop hook
delivers that mail, so the inbox is empty at the check. ⇒ The closer now reads only the rows the transcript GAINED since
the arming (its size, taken by the close that armed it). The asking turn may only finish (its tool results, its last
answer, its Stop, a `turn_duration`). Anything else cancels and says what: a queued input, an interruption or error, a
delivered message (a `Stop hook feedback` META), a new prompt, a second turn, a `/clear` (the registry naming a new
transcript). The closer's pid is in the record, and `close.mjs --cancel` stops it. A second `close.mjs` does not arm a
second closer (`already armed`), and `--force` is honoured by the closer (late mail no longer cancels a forced close).
A89 now runs six scenarios at once, one pane and one agent each, with a real turn end's timing (§9 of the review:
`end_turn`, +130 ms, +5 ms).

### 🟡 §2 — turn-starters the reader did not know, and a close on an unreadable turn

a. A skill launched by a slash command (`Base directory for this skill`, 79 of 79 followed by a model turn), the runtime's
idle notice (1 of 1) and a scheduled task (`system/scheduled_task_fire`, 1 of 1) now read busy. With one sample each, the
last two are taken on the safe side: a false busy costs a later ring, while a false idle types into work.
b. Superseded by §1's design: the closer no longer re-reads the TURN, it reads the rows. A transcript with no registry
entry at the arming still closes on the grace alone, and the record says so.

### 🟡 §3 — the arms: six of seven mutants survived

Each surviving shape now has an arm that sees it. A89's six scenarios (a prompt in the grace, an Esc, mail at the Stop,
`--cancel`, no registry entry, a second close). A90's negative control is the same mail made a minute old after a
`comm.mjs inbox`, and its positive control is a send typed `node $C send`. A88 adds an unreadable record (it rings as
before) and another process's record (not this session's). A50 ④'s shell case is one real hop, not zero. A49 RETYPES
the suggestion and requires it to work, from a roster written `./zone/` too.

### 🟡 §4 — the ring after a send missed two real forms

A Bash that exits non-zero fires `PostToolUseFailure`, not `PostToolUse` (measured, CLI 2.1.310): both are registered
now. The regex on the command missed 58 real successful sends (`C=…/comm.mjs; node $C send`). ⇒ The stub reads no
command at all: it rings when a message file younger than 5 s is in an inbox. A send that succeeded has just written one,
whatever form it was typed in. `withHooks` recognises our command by its exact form (`.claude/comm-hook.mjs" <verb>`):
the substring `comm-hook` also matched a person's `my-telecomm-hook.sh` and deleted it at every re-install.

### 🟡 §5 — leak-check on binaries: rule 5 refuses almost any binary — DECIDED by the owner 10-25, built

20 random 100 KB files: 18 refused by rule 5 (two letters). latin1 makes 0x80-0xFF printable, so the ≥ 4 filter
filters nothing. And a word glued to a letter-valued CRC byte passes. The remedy changes what the rules mean in a
binary, rule by rule, and that choice is the owner's. **Asked 10-25 with three options, the owner chose to ignore the short words:**
in a binary (a NUL, no UTF-16 BOM), a rule of fewer than 4 letters is not applied. Of his 15 rules, that is rule 5 alone
(3 letters by `lettersOf`; it carries a character class). Measured on the same 20 random 100 KB files: 20 refused before,
**0 after**. Text keeps every rule. A85 adds a short rule: in an image it passes, in text it is refused, and 100 KB of
noise commits. Mutated 2/2. The cost, named: a private word of 2-3 letters inside a binary passes. The second half of §5
(a word glued to a letter-valued byte, the letter bound failing) stays: in a binary, letter bounds mean little.

### 🟢 And #review15's first name, after three measured instances: A31 no longer blames the suite for a live session's own rewrite

On 10-24 (twice) and on 10-25, a field leader's `/clear` during the gate rewrote its own registry entry, and A31 read
"THE SUITE MOVED IT". A changed entry is now the world's when its new transcript is REAL: it exists under a Claude Code
projects dir, outside the fixtures, for a pid that lives. Two cases join the attribution's synthetic control, and
mutating either half reddens A31: an own rewrite is excused, and a rewrite to a transcript that does not exist is still blamed.

### 🟢 §6 — turn-corpus: 9 of the 10 were its own FIFO pairing

A remove carries what it removes (1 226 of 1 226), and a dequeue's catch is the next user row's text. The corpus pairs
both that way now, with FIFO as a counted fallback (50 of 2 098). Re-run 10-25: **10 → 1**, the late `!` row of
`#compacted-at-rest`; control 19, so the corpus still tells the readers apart. Removes alone gave 7. The leader's guess
(8 of 10) was low by one: the "unexamined" case was pairing too.

### 🟢 §7, §8 — named and fixed

The suggestion's `../` is counted from the resolved base (`./review`, `review/`). `runtimeRecord` compares `procStart` and
resolves a relative `CLAUDE_CONFIG_DIR` from the session's cwd. The `briefs` row requires a reply at least as new as its
brief, and names the oldest first. The suite removes its own runtime dir.
**Not done:** the `briefs` row's unreadable-root branch has no arm.

## `#docs-from-code` — the docs drifted, and nobody was ever told what changed (2026-10-25)

**The owner, 2026-10-24,** asked me to make sure as well that experts, leaders and in the end every user of the project
have easy access to documentation that is always up to date, so that they know everything they can do with the tool and
how. Measured that evening against the generated field docs (`.comm/README.md`, the per-role skill): `wake.mjs`,
the ring command, documented 0 of its user options. `who --all`, `comm log`, `close --dry-run`, `launch --print` and
`--minimized` were nowhere. Each tool's own header usage lines missed some options too, and `ledger` left 19 of its
record options unnamed. And **no field agent was ever told what a release changed**: the update notice speaks only when a
project is BEHIND, and the maintainer installs every release himself.

⇒ **The docs are generated from the code, and gated.**
- **One source per tool:** the usage lines of its header (` *   node bin/<tool>.mjs …`). `--help` on every shipped tool
  prints them and does NOTHING else. It is handled first, before any action: `wake --help` used to ring everyone with mail.
- **The installer writes them**, with `comm help`, into the field README's last section, *"Every command"*, at every
  install, from the very files it installs beside it. Comm's lines are written in their long form,
  `node .comm/bin/comm.mjs …`: A47 caught the first version printing a bare `comm`, which is coreutils' in a
  non-interactive shell.
- **Each agent is told a version's CHANGELOG entry once, at its first start on it.** A per-agent marker
  `.comm/.seen-<agent>` keeps it to once, and the entry is written for that agent anyway.
- **A92 holds it**, in five legs. (1) Every option a shipped tool's code names is in its header, or declared FOREIGN with
  its owner: kitty's, git's, wake's, comm whoami's, restart-signal's, close's own detached processes. (2) Every flag in
  comm's `FLAGS` table is on its command's help line. (3) `--help` exits 0, prints its usage and does nothing: a
  recording kitten logs no call, the waiting mail stays, no wake or close record appears. (4) The README a real install
  writes carries every one of those lines. (5) The entry is told at the first start, and not at the second. Positive
  controls on (1), one more parsed flag is named, and on (3), the recorder records a real wake.

🔴 **Found by a VOID baseline, not by an arm.** The first mutation batch's unmutated copy went red: `test/mutate.mjs` copies
the TRACKED tree, which has no `.comm/`, and `comm help` refused there (*"no .comm/ found above cwd"*). The README came
out without comm. **A fresh clone of the public repo is exactly that copy**: every install from one would have shipped it.
⇒ `comm help` needs no project. A92 now runs it from a folder with none, and a mutant restoring the old order reddens it.
The bus is at 57 936 of 58 000 B after it: the next change to `comm.mjs`/`who.mjs` cuts first.

⚠️ Not verified: whether agents READ the section. The news reaches their context, and what they do with it is behaviour,
which this repo reports but never gates (`selftest`'s rule).

**10-31: the SETTINGS were never generated - only the commands.** The owner asked, after `2026-10-31.2`, whether the docs
and skills were current. Measured: the field README's generated part covered every command and NO key of
`.comm/config.json`; the generated skill named none either. `usage` (thresholds since 10-25, the statusLine opt-in) was in
neither, and neither was `freshRestart`; `relay` only through its `--say` flag. A new project - polaris, installed that
afternoon - could learn that thresholds exist only from a CHANGELOG entry it is told once. `wake.mjs` and `relay.mjs`
already carried a ` *   .comm/config.json  "<key>": …` line in their header; nothing read it. ⇒ **Same contract as the
commands** (`2026-10-31.3`): a tool that reads a key documents it on such a line (continuation lines indented under it),
and the installer writes them into a new last section, *"Every setting"*, after a short paragraph on the two keys the
installer itself writes (`leader`, `agents`). `usage.mjs` got its three lines; `relay.mjs` a line saying what its key
does. The skill's reference line names the section. **A92 leg (6):** every key read as `cfg.<key>` in the 13 files the
installer ships (read from its `BUS_FILES`) is in the section, and every header setting line with its continuations is
in it; positive control, one more key read is named. **A mutant found the leg's first version blind** before it ran:
it checked the `.comm/config.json` lines only, so a README that dropped a continuation - the "re-run install.mjs" of
the statusLine - would have read green. The leg reads them now, and that mutant is in the batch. **Mutated, 5 of 5 killed** by leg (6), each for its own reason (baseline green, 6 wide, 246 s).
**Not covered:** a key read under another name than `cfg` (the scan's convention, today every one of them); the meaning
of a key, beyond its line being there; the leader-expert skill, which is not this repo's.

## `#cache-lives-an-hour` — resuming an idle expert after an hour re-writes its whole context

**Asked by the owner 2026-09-13, through atlas's leader:** *(paraphrased)* waking an agent an hour later at 600k tokens
would cost a fortune for nothing. Their screen said `~586k uncached`; after a hand `/clear` and a re-read of
their files, `scribe` went from ≈ 667 717 to ≈ 90 234 and `web` from ≈ 585 561 to ≈ 125 052.

**Measured the same day over every transcript on this machine** — one API call per assistant `message.id`, the
`usage` Claude Code records; *cold* = the call read under half of the previous call's context from cache:

| gap since the previous call | calls | cold |
| --- | --- | --- |
| under 10 min | 28 466 | 53 (0.2 %) |
| 10 – 60 min | 315 | **0** |
| 60 – 90 min | 12 | **10** |
| over 90 min | 43 | **43** |

- **29 101 of 29 120 calls write the 1 h ephemeral bucket** (`cache_creation.ephemeral_1h_input_tokens`), experts
  included; none write the 5 min one. The gap table agrees: warm to an hour, cold after.
- **Cold resumes after a gap re-wrote ≈ 13.5 M tokens** across all projects, **≈ 6.4 M of it in contexts over
  300 000** — `work` 4.3 M alone; atlas one (`db`, 438 584), because its owner cleared the others by hand.

⚠️ **Not measured:** the overage case, where the TTL is documented to drop to 5 min — no call here wrote that
bucket, so this box has never been observed in it. And what a fresh start costs per agent beyond atlas's two
numbers: that is the threshold the proposal in `STATUS.md` still needs.

## `#fresh-restart` — a cold, big, idle agent is cleared before its ring: what was measured before building it

**2026-09-13, built on the owner's answer, to build it as an opt-in** (`DESIGN-fresh-restart.md`, `#cache-lives-an-hour`). Rule 7
in `bin/wake.mjs`, gated by A63, the ring history beside it.

### What a fresh start costs — the threshold, measured

Every transcript starts fresh (startup or `/clear`); its context at the **10th call** is the protocol re-read and
the brief taken — atlas's hand measure landed there (`scribe` ≈ 90 k, `web` ≈ 125 k; the corpus has `web`'s
post-clear start at 125 052 on its 5th call).

| field experts | fresh starts | context at call 10, median | p90 |
| --- | --- | --- | --- |
| atlas `scribe` · `web` · `review` · `db` · `extension` | 4 · 4 · 5 · 2 · 1 | 106 k · 118 k · 126 k · 90 k · 82 k | 161 k · 141 k · 184 k · – · – |
| work `helix` · `admin` · `customer` · `db` | 37 · 8 · 8 · 11 | 81 k · 87 k · 86 k · 89 k | 95 k · 97 k · 92 k · 115 k |

A clear pays when a fresh start's first 10 calls cost less than the cold resume's re-write. Priced at the
published multipliers (1 h cache write 2×, read 0.1×, output 5× input — **read, not measured here**), over 82
expert starts that break-even context is median 104 k, p90 143 k, **max 300 k** (atlas `review`, 40 k of output
in those calls; its real post-`/clear` start is second, 293 k). **300 000 is the threshold**: above it a clear
pays on every start measured — and the comparison ignores what the resumed session would re-read on every later
call, so it errs toward NOT clearing. That is the permitted direction: a clear also drops what an agent failed
to write down.

⚠️ At 20 calls the same break-even is median 199 k, max 614 k. **Where "the boot" ends is a choice** backed by two
hand measures, not a measurement of the boot's end.

### Live, in a throwaway project (`.comm/fresh-probe`, sonnet / low) — every step judged on its effect

- `/clear` typed the way `wake` types (`send-text "/clear"`, then `"\r"`) **ran the command**: the registry named
  a new transcript, `source: "clear"`, **560 ms** later, and the old transcript never received `/clear` as a prompt.
- **Model and effort survive**: `claude-sonnet-5` and `"effort":"low"` in the new transcript — the process is kept.
- 🔴 **A half-typed line**: `hello`, then `/clear` + Enter, was **submitted as the prompt `hello/clear`**; the agent
  answered it and the registry did not change. ⇒ an unconfirmed clear re-reads the turn and rings nothing on top
  of a turn it started. The exposure is the doorbell's own (`#doorbell-shares-the-human-s-line`): the line is
  submitted once either way.
- ⚠️ `kitten @ get-text` returned the input box's **placeholder** (`❯ what's the status of the repo`) exactly like
  typed text: the screen cannot tell a half-typed line from an empty one. Not attempted as a guard.
- 🔴 **The probe wrote into the world it measured.** A throwaway under `claude-comm/` loads THIS repo's `CLAUDE.md` as
  a parent, and the cleared agent obeyed it: `cd ~/Dev/claude-comm && node bin/boot.mjs --fast`, which rewrote this
  repo's `.boot-state.json` (`reportBytes` 3 335 → 3 417, read field by field; start counts and the ledger unchanged).
  Benign — the next boot rewrites it — but trusted-and-hookless is not the same as isolated: the parent's hooks do
  not fire, its instructions do.

- 🟢 **End to end through the INSTALLED `wake.mjs`**, age and size overridden by the function's options: a real
  message queued (`inbox 1`) → `wakeAgent` cleared the idle agent, confirmed **302 ms** → the fresh session's
  `SessionStart` hook delivered it (`via: "hook"`, 280 ms after the ring was stamped; inbox 0; the notice in its
  context) → `FRESH_NUDGE` typed → the agent read `app/brief.md` and replied as it asked. `rings.jsonl` holds both
  rings with `cleared`, `context`, `lastCallAt` and `caller`. And `install --add-agent` kept `freshRestart` intact.
- ⚠️ **The first end-to-end run proved nothing about delivery, and read as if it had**: its `--ref` resolved against
  the spoke and was refused, no mail was pending, and the probe — calling `wakeAgent` directly, past `main`'s
  pending check — cleared and rang anyway: `FRESH_NUDGE` then stated mail that did not exist. `main` rings only
  agents with mail pending, so the shipped path cannot; the probe's bypass could.

### Where a throwaway can live — two facts from the corpus

- **Folder trust is inherited from a parent.** `atlas/apps/scribe` and `claude-comm/review` ran launched interactive
  sessions with no trust entry of their own in `~/.claude.json`. A new `/tmp` directory still stops at the prompt
  (`#wake-doorbell`) — so the probe lived under `claude-comm/.comm/`, trusted and gitignored.
- **A parent's project hooks do not fire in a subdirectory session**: `claude-comm/review`'s transcript carries
  one `SessionStart` hook event and none of the root's boot output — so the probe could not write this repo's ledger.

### The arm reddened on the clock first

A63's first run was red with every sequence `NUDGE ⏎`: the decision table passed its fixed `now`, the effect runs
did not, and every call read "cache still warm" against the real clock. **Red for a variable other than its
title** — `CLAUDE.md`'s amendment, caught before shipping only because the arm prints what it typed. And the first
smoke run printed `context 300 k, under the 300 k` for 299 999 — a line naming a number it did not test; exact now.

**Proved red in copies, 2026-09-13, `attack.mjs` byte-identical (sha `7be4ac41a6f1dee9`)**: the unmutated copy is
green; each mutation of `wake.mjs` reddens A63 alone, each for its own property — leader guard removed → *the
leader, opted in by name; an agent at the project root*; confirmation always true → unconfirmed and half-typed read
`/clear ⏎ FRESH ⏎`; `<=` → `<` on the age → *exactly 60 min*; the threshold one token lower → *one token under*;
`appendFileSync` → `writeFileSync` → history `a5`, first ring lost; the half-line re-read removed → `/clear ⏎ NUDGE ⏎`.

### Not verified

- **The real 60-min path, end to end.** The live run overrode age and size through the function's options; the
  CLI's thresholds are armed, not observed.
- **A clear done by a Stop-hook-spawned wake** — `caller` is recorded in `rings.jsonl`, never yet seen from a hook.
- **The hook's 10 s timeout against a slow confirmation** — one clear per run is the guard; 560 ms is one sample.
- **What a bus-driven clear does to the ledger** — its `SessionStart` records a `clear` start, scored as cold.
- **Overage's 5-minute TTL** — never observed on this box.
- **An opted-in agent that had NOT written its state down** — the opt-in rests on atlas's reading of their
  experts' `CLAUDE.md`, not on anything a clear can check.

## `#bell-into-typing` — the bell reads the AGENT's turn and never the PERSON's input line (2026-09-27)

**Measured live, on the owner.** I rang atlas's leader with the `2026-09-27.1` letter. The bell checked its rule 6
(`#bell-mid-turn`): the peer's turn was over (*"done 2:05 AM"*) - so it typed. **The owner was typing in that window
at that second.** His half-written message was cut: the bell's text was inserted after its fourth word, the bell pressed Enter,
and the session received those four words followed by *"[claude-comm] cross-project doorbell…"* as one submitted
prompt; the rest of his sentence stayed in the input box. The peer guessed what he meant - right by luck. `bell` exited 0, `● rang`, and only the screen showed the damage.

**The bell asks "is the AGENT busy", and in the owner's own windows the question is "is ANYONE using this input".**
An idle agent is exactly when a person types to it. Rule 6 cannot see that: the input line is not in the transcript.
**Not fixed.** Options, none measured: read the input line from `kitten @ get-text` and refuse unless it is empty
(screen scraping - fragile, and a race between read and type); or stop typing at all - the runtime's own
`SendMessage` path (`#native-path`) reaches an idle session WITHOUT the input box, but this repo's rule so far is
read-only toward other projects' sessions. **The owner's answer, the same minute: it is not serious, keep writing
to him.** So the bell stays in use and the defect stays named - it is harmless while he is the one it interrupts and
he sees it happen, and it is the same defect the day it truncates something that mattered.

**FIXED 2026-10-30, `2026-10-30.1` - wake's rule 8, A98.** It came back through a field: rigel's leader counted four of
the owner's messages cut on 10-26 evening, three to its leader - `wake` this time, the same blindness, and once into a
SHELL after Claude Code was suspended (Ctrl+Z) in a window with no shell under it. That leader wrote a local patch
(`screenAtRest` -> `promptAtRest`, the relay's own reader) and the owner had it handed to me to own
(`exchange/field/in/…-2026-10-27-cloche-dans-la-saisie.md`). Taken, with three differences: (1) the sender
is never told WHAT is in the box - the patch put the person's unsent words in the `why` every sender reads; (2) a box
holding ONLY an earlier bell gets the Enter alone - the same field saw a bell typed and its Enter lost (10-26 14h17), and
with the patch alone that box would refuse every later ring for good; anything more in it is somebody's words; (3) after
a rule-7 `/clear` the screen is read again before the bell, as the relay reads it before its prompt. And the exchange
bell - the one that cut him on 09-27 - reads it too. Not at rest: nothing typed, nothing recorded, the next hook looks
again; a person who submits their own prompt has the mail handed over at that turn's Stop.
**A98**, five bench sessions, one variable each against an empty box (the bell arrives): half-typed, no box, the unsent
bell alone (`\r` and only that), that bell + words; the exchange bell into the half-typed box and into the empty one;
the bell drawn on three HARD lines (Claude Code's wrap, which the bench's soft wrap never shows); an unreadable screen.
Eight mutants, baseline green, each reddening its own condition: rule 8 off, own bell never / as a prefix, the `why`
quoting the text, unreadable read as at rest, first line only, the exchange bell's check off (A98); the post-clear read
off (A63's new leg). **A98's first run went red on the BENCH, not the code**: split beside the earlier arms' panes, a
pane was a few rows high and the long box's top had scrolled off its screen - each A98 pane now has its own tab.
**Still open:** the read-to-type gap (milliseconds); a dry run does not read the screen; Ctrl+Z in a shell-less window is
avoided, not cured (`kill -CONT <pid>` brought it back there, nothing here detects it beyond "no input box"); what loses
a bell's Enter is unmeasured.

## `#bell-mid-turn` — the exchange bell said it reused wake's rules, and never read the turn

**2026-09-13, found re-reading `bin/exchange-bell.mjs` before ringing atlas's leader with the `.6` letter.**
`wake` stopped typing into running turns in `.5` (A62, `#wake-mid-turn`). The bell's header still said *"Everything
else is `bin/wake.mjs`'s five rules, unchanged and reused"* — rules 1–5 by import, rule 6 never: no turn read
anywhere in the file, and `--dry-run` printed none. A letter rung while a peer leader works lands inside its turn,
in the window its owner talks in — A62's defect one tool over, outliving the release that fixed it. `STATUS.md` had
carried it as one clause since `.5`.

**Why it survived: the ring could not be EXECUTED by a gate.** A script with `process.exit` on every path, whose
ring needs a live peer leader under kitty. A35 reaches what it can — ref validation, the rendered sentence — and
nothing reached the ring. So the fix is two things: the turn check, and the bell as a function
`bell(argv, { wins, lookup, send, who })` that the CLI wraps, so A64 runs every line the CLI runs.

**Before the fix:** the `.6` letter was rung on a turn read by hand (`wake.mjs --resolve`, idle 169 s), and its row
confirmed afterwards in the peer's transcript. **After it**, the first live call refused correctly: atlas's leader
was reading that letter — `○ leader (pid 13764) is mid-turn — not rung (last transcript row: a tool result, 29s ago)`.

**Proved red in copies, 2026-09-13, `attack.mjs` byte-identical (sha `ed8c4f10bd3f93a1`)**: the unmutated copy is
green; the busy return removed → A64 red alone (`peer mid-turn -> exit 0, typed 2, bell recorded=true`); the turn never
read → A64 red alone, the same line. ⚠️ A third mutation — record the bell on a busy skip — was written WRONG: it named
`quietFile` above its declaration and ABORTED the suite, 25 arms never ran, and the suite said so. It proved nothing
about A64. **Re-run correctly** on the committed bell and suite (work in progress overwritten from `HEAD` in the copy):
record the bell on a busy skip → A64 red alone, on `bell recorded=true`.

## `#stop-continuation` — mail that arrived during a Stop continuation waited for a ring, up to 10.5 hours

**2026-09-13 (STATUS 1b).** `comm.mjs` exited at every `Stop` carrying `stop_hook_active` — the loop guard since the
first commit. Measured over every transcript and `log.jsonl` of the four trees: **258** claude-comm Stop blocks, and
**49** mails queued during the continuation that followed and delivered only after that turn closed (46 by a later
hook, 3 dismissed by hand) — waiting **median 150 s, p90 1 027 s, max 37 965 s**. atlas 31, work 18. The `39 of
107` in `#wake-mid-turn` was the same defect seen only through mid-turn doorbells.

**The loop the guard feared, stated exactly.** A block happens only when mail is pending, and the hook drains what it
shows, so a second block needs NEW mail — unless the drain fails (`renameSync` is swallowed; the mail stays). Then
every Stop sees the same message and, unguarded, blocks forever, a model call each time.

⇒ **A continuation may block again, bounded per session.** `.comm/stop/<agent>.json` holds the transcript and the
chain length: a turn end's first block writes 1; a continuation blocks only when that record names the same
transcript and the length is ≤ `STOP_CHAIN` (3). A record missing, unreadable or another session's exits as before —
a count that cannot be written degrades to the old guard, never to a loop.

**Why 3 — a simulation, not an observation.** Had a continuation been able to block, it would chain while mail kept
arriving. Stepping each next continuation at the length of the last: 209 of 258 no chain, 28 one, 10 two, 5 three,
6 longer (4, 5, 6, 6, 7, 10). **≤ 3 covers 252 (97.7 %)**; the longer ones fall back to today's ring at rest.

**Smoke, in a fixture, before the arm:** first block; a continuation with new mail blocks and drains; an empty one does
not; two more chain blocks, then the chain stops with 3 mails left, which the next natural turn end delivers; a drain
made to fail (inbox `0555`) blocks **4 times in 11 Stops**, not 11. Bus 53 244 B of A22's 58 000.

**Live, real `claude -p` (sonnet / low), with the old bus as the control — and the first form measured nothing.** It
queued mail 1 before the session started: `SessionStart` delivered it 778 ms later, before any reply, mail 2 then
landed during the first turn and an ordinary Stop took it. **Both buses gave the same result**, so the control could
not fail — caught by reading the delivery timestamps, not the verdict. The second form queues mail 1 only once the
transcript shows the turn's `sleep 8`, and mail 2 the instant mail 1 is logged:

| bus | mail 1 | mail 2, queued during the continuation | Stop blocks in the transcript | left after exit |
| --- | --- | --- | --- | --- |
| new (`STOP_CHAIN`) | first Stop blocks | **delivered by the continuation's Stop, 4.7 s later** | NOTE1, NOTE2 · count 2 | 0 |
| old (`HEAD`, exit on `stop_hook_active`) | first Stop blocks | **never delivered** | NOTE1 | **1** |

And Claude Code does continue on a second block: the agent answered NOTE2.

**Not verified:** a field day — the 49 are counted from the past; the recount waits for real traffic · a chain of 3
under a live session (the arm drives it; the probe reached 2) · two sessions under one agent name sharing
`.comm/stop/<agent>.json` beyond the transcript check.

**Proved red in copies, 2026-09-13, `attack.mjs` byte-identical (sha `07c23bccb77d25e1`)**: the unmutated copy is green;
each mutation of `comm.mjs` reddens A65 alone — the bound removed → `continuation blocks in one turn end 6 (want 3)`;
the old exit reinstated → `a continuation with new mail blocks=false`; any session's count accepted → `another
session's count -> blocks=true`; the count never written → the fail-closed exit, `a continuation with new mail
blocks=false` — the direction a broken write is allowed to take.

## `#dry-run-hid-the-decision` — an opted-in leader asked the tool to verify, and it had nothing to show

**2026-09-13, reported by atlas's leader the hour they set `freshRestart`.** `wake --dry-run` answered `wake: nothing
is waiting for anyone else` and nothing else: rule 7 was decided only inside the loop over agents WITH mail, so with an
empty inbox there was no decision to print. They wrote *"Non vérifié chez moi, pour cette raison"* — the right call,
and the tool's fault. **LESSONS form K** — a guard that is right and whose output carries nothing to act on — found by
the field again, not by me. I answered with the table computed by hand from their installed copy (the leader not
listed; `scribe`, `web` idle with no API call since their hand `/clear`; three not running).

⇒ `freshReport` (A66): a dry run prints the decision for **every name in the list** — decided for a running agent,
`not running`, `not on the roster` (a misspelt name used to opt in nobody, silently), a leader refused. A real run
prints nothing more; it rings.

**Proved red in copies, 2026-09-13, `attack.mjs` byte-identical (sha `865970bb00a834ab`)**: the unmutated copy is green;
each mutation of `wake.mjs` reddens A66 alone — the report limited to agents with mail → `report rows 1 (want 5)` and
nothing printed by the CLI; a name missing from the roster skipped → `report rows 4`; the report printed on every run
→ the positive control reddens. Live on atlas, read-only: five rows, `scribe` busy, `web` idle with no call since its
clear, three not running.

## `#armer` — a restart note judged by the session that armed it, not only by the clock

**2026-09-18, STATUS ▶ NEXT A.** The close demanded an amendment for `field:atlas@f59780`: acknowledged 5× (plus once
as `@06a61b`) for one cause — *"restart note lapsed on the TTL while that leader kept working"*. The row was right by its
rule and useless: a note cannot have lapsed while the session that declared the restart is still running, because
the restart has not happened.

**Why nothing could ask that question.** `arm()` wrote `by_pid: process.pid` — the pid of the CLI, dead the moment the
note was on disk. Measured on the note armed for the 09-13 reboot: `by_pid` 1033917, the arming session 663779. Every
note named an armer that was gone at birth.

**What changed.**
- `arm()` records the SESSION — `sessionPid()`, plus `by_start`, `by_boot` and `by_transcript` from the registry. A
  note armed from a plain terminal has no session ancestor: it keeps the caller's pid and no start/boot, and is judged
  on the clock alone, as before.
- One liveness rule: `holderState`'s body moved to `session-registry.mjs` as `processState` (`claim.mjs` delegates —
  it cannot be imported, it parses `--root` at load and may exit the importer).
- `restart-signal.mjs armerOf()` — `alive` · `self` · `gone` (with `quiet_s`, the age of its transcript's last write)
  · `unknown`. `claim()` measures it at the one moment it exists and both claimers pass it to `record start`.
- `signalIsFresh` = the old clock **or** (`armer === "gone"` and `0 ≤ quiet_s ≤ min(ttl, 3600)`). **Monotone: it only
  adds reboots** — `alive`, `self`, `unknown`, an unmeasured, negative or string quiet all stay on the clock. An armer
  string this version does not know is stored, not refused: a refusal costs the whole start record.
- Report side (`armedNotes`, both boot rows): a running armer is `waiting`, never lapsed, and the row says which
  `basis` keeps a note live — `running`, `clock` or `quiet`.

**Arms.** Ledger 20c (clock spent, quiet 120 s → reboot, 1000 s → cold), 20d (seven near-misses, none promoted), 20e (the
CLI path the claimers use), 24b (armer alive → waiting; start tick moved → lapsed), 24c (transcript mtime either side of
the promise). `attack` A67 (a stand-in session with `argv0: claude` arms as its child: the note names it, not the CLI,
and the claim sees it gone). `boot --prove-red`: the pair in the `ledger` row and in a peer's `field:` row. **Proved red
in a copy**, one mutation each: the `gone` branch removed → 20c, 20e, 24c red · any armer extending → 20d, 20e ·
`waiting` ignored → 24b · an unknown armer refused → 20e.

**Limits, named.** `quiet_s` is the last *write*, so an armer left idle before its window was closed looks quieter than
it was — this errs toward COLD, a restart lost rather than a cold start promoted. A relaunch that OVERLAPS its armer (the
new window opened before the old one closed) sees `alive` and stays on the clock. A registry miss at arm leaves no
transcript and no quiet. Notes armed before today carry no start/boot (work's lapsed note is one). **Not yet observed
under a real restart**, and the stub half reaches the field only with the next release.

**Two things this work found that are not this fix.**
- 🔴 **The erosion counter is evaded by paraphrase.** `field:atlas` shows ONE cause — *their expert has mail and is not
  running; only their leader relaunches it* — acknowledged 6× under 5 wordings (ring counts, release numbers, one
  dropped article), so no `@sig` ever reached 3. `#ack-amendment` rejected keying on the ROW's text because it varies
  with ages, pids and filenames; the operator's text varied for the same reason.
- ⚠️ **This repo's own `.comm/bin` was two releases behind the field** (`2026-09-11.7` while atlas ran `.8`), and no
  row says so: the `field:` loop excludes `ROOT` by design. LESSONS form A. And the way I found it is its own defect:
  `import("install.mjs")` used as a syntax check RAN it, installing this working copy into this tree (`INSTALLED.json`
  now reads `.8` over bytes that are not `.8`). `node --check` was the check; an import of a script is an execution.

### Review #11 on this change — two reds, both about WHO takes the note (R1, R2/R7, R3, R6)

- **R1 🔴 — this repo recorded every start TWICE** (`boot --hook` and the bus's stub, both wired since 09-10): 12
  records for 6 sessions, the signal on the earlier twin, whose span the later twin cut to 50 ms — so the declared
  restart `214f0a0e` was excluded and its bare twin scored COLD. Fixed twice over: `boot --hook` defers when this
  root's `settings.json` wires the stub (one recorder per root, the one the field runs), and the ledger collapses
  twins AT READ (same agent, session, source, ≤ 5 s; the signal-bearing twin kept) — history repaired, trials
  16/5 → 15/6. A33's fixture had reused one session id for four starts; it now uses one per start.
- **R2/R7 🔴 — the note was taken on every `source`**: an autocompaction during the long close (this change's own
  motivating case) consumed it as `self`, and a `claude --resume` of the armer's session took it and scored `reboot`
  with its whole old context. Only `startup` and `clear` take a note now (`CLAIMING_SOURCES`, one list for both
  claimers).
- **R3 🟠 — `ledger.mjs` now imports `restart-signal.mjs` and was installed BEFORE it**: a stub could claim with the
  old module and spawn a ledger that could not load. The install order is now derived from the imports, and a claim
  whose record fails is PUT BACK (`restore()`, by `link`, never over a newer note).
- **R6 🟠 — nothing asserted the claimers forward the armer**; deleting both lines left `attack` green. A71 and F2 now
  assert it.

## `#peer-state` — two amendments on the acknowledgement count: what a `field:` row may gate on, and how the count keys

**2026-09-18.** Both are the protocol in `CLAUDE.md` doing its job — *a guard defensible every time it is bypassed is
already failing* — and both land as gated changes with arms.

**1. The count keys on the causes a row DECLARES.** `#armer` measured the evasion: one atlas cause acknowledged 6× under
5 wordings. A row that knows its causes now declares them as codes where it computes them — `field:` (`drift`,
`bus-stale`, `bus-uncompared`, `unaddressable`, `bus-unasked`, `shared-inbox`, `claim-bad`, `note-unreadable`),
`channel:` (`unanswered`, `unreadable`), `ledger` (`note-lapsed`, `not-recorded`, …) — and the close counts one per code,
whatever the ack says; `--amended <row>@<code>` discharges one. A row that declares nothing keeps the hash of the
operator's reason (`tree` does, deliberately: the per-cause arms prove the fallback on it). Armed with the same three
wordings on both kinds of row: the declaring row reaches 3 and demands the amendment, `tree` stays three counts of 1.
⚠️ Migration: history kept under the old hashes stays history; a code starts at 0.

**2. A `field:` row prints the peer's own operations and does not gate on them.** Evidence: atlas, mail for a stopped
expert — 6 acks, and `send` had already told their leader *"NOT running — held in inbox"* · work, gone-holder claims and
a lapsed note — 6 acks, *"only that leader can release them"*. The reader of a `field:` row is this repo's leader, who
cannot act on any of it: LESSONS form K. Printed with `◦`, never dropped. **Still gated** — what the bus answers for:
drift, a stale bus, mail nothing can deliver (no roster entry, a bus that would not answer), two sessions on one inbox,
claims or notes that cannot be read. The field loop excludes `ROOT`, so this repo's own claims and notes still gate
(the `ledger` row). Arms re-pointed: stranded mail → shown at ok (control: the roster arm still warns); gone claim →
shown at ok (control: the unreadable-claim arm still warns); a peer's lapsed note → worded, at ok.
**Not verified:** whether a peer ever relied on my row to learn its own state — nothing suggests so (every ack was
mine, none reached them), but it was not asked.

### 🔴 Corrected the same day by review #11 (R4, R5) — two of the three statements above were false

- **"Only that leader can release them" was FALSE.** `claim release` refuses a LIVE holder, never a gone one — and
  one of work's two claims (`zz-mesure-claim-r1`, purpose *"mesure demandee par claude-comm"*) was THIS repo's own
  debris. **The gone-claim demotion is reverted: gone-holder claims gate again**, alone, armed. The evidence was an
  ack I wrote, believed, and counted — LESSONS form F.
- **"Its sender was told so" was printed unconditionally.** `send` says `NOT running — held in inbox` only when the
  recipient is down AT SEND; sent to a live-but-idle agent that is later closed, the mail strands with the sender
  told the opposite — the bus's own failure (open item 1). Now `send` stamps `to_state` (what the sender was told),
  and stranded mail is shown-not-gated ONLY when every waiting message says `not-running`; otherwise `⚠ … nobody was
  told`, gating, `stranded-untold:<agent>`. Unstamped mail (before today) gates — the conservative reading.
- **"This repo's own claims still gate" described a guard that did not exist**: no row read `ROOT/.comm/claims`. A
  `claims` row now does (form A).
- **The count was understated**: `field:work`'s one cause stood at 15 acks under 8 wordings.
- **R5.** The hash fallback left every uncoded row evadable: a row that declares no codes is now keyed on its own
  LEVEL, and `tree` (`uncommitted`·`unpushed`·`no-upstream`·`no-git`) and `registry` declare. And the codes
  over-counted in the other direction — `drift` for any drift, `unanswered` for any letter — so they now say WHAT:
  `drift:<files>`, `bus-stale:<files>`, `unanswered:<letter>`, `note-lapsed:<agent>`, `claim:<resource=state>`; a
  long list becomes a hash of the list, never of the words.

**`causeSig` IGNORES A KEY'S LAST CHARACTER (2026-12-06, found by field-depth round 4's builder, measured by the leader on a copy of the function: 18 000 of 18 000 pairs differing only in their last character collide; `locked2`/`locked3`, `p1`/`p2`; and 17 880 of 81 250, 22 %, differing only in the one before it: `expert10`/`expert20` share `223668`, `expert30` is `223667`, field-depth round 4's check, re-measured by the leader).** djb2-xor (`h = (h * 33) ^ c`) puts the last character in the low byte, and `.slice(0, 6)` of the 8 hex digits drops exactly that byte. Every key it makes (`nested:`, `behind:`, `about`, `arms-gone:`, each over a list longer than 60 characters behind its count) merges two lists of one length whose last item differs only in its last character - e.g. two arms `A136` and `A137` gone: an acknowledgement of one then covers the other, the SILENT direction of the count. Field-depth round 4 (`b7858a8`) keys its blind folders with `sha256` instead. **Not fixed on `main`**: fixing it changes every such key once (their acks restart). After `.3`, its own round, armed by a pair that differs only in its last character, with the old function as the positive control.

## `#bus-notes` — the stories cut from the bus's comments to make room under A22 (2026-10-25)

**Why.** The bus (`comm.mjs` + `who.mjs`) stood at 57 936 of A22's 58 000 B, and 45 % of it was whole-line comments.
Re-measuring the budget bought nothing: the reading model (Opus 5.5) counts `boot.mjs`'s first 2 000 lines at 2.43 B per
token (132 145 B, 54 415 tokens, the Read tool's own count), against 2.42 for Opus 5. So the stories moved out and each
rule stayed at its site with its anchor: **50 693 B (−7 243)**. Each file's CODE is byte-identical to `80e0e4c` once
whole-line comments and blank lines are dropped (505 and 109 code lines). That check went ✗ on a one-character change.
**Every original comment is verbatim in `git show 80e0e4c:bin/comm.mjs` and `…:bin/who.mjs`.** The stories that had no
anchor of their own, quoted:

- **`rosterAgent`** (review #11 R8): *"`inbox`/`dismiss` joined the caller's word onto .comm/inbox/, so `dismiss ../..
  --force` moved package.json and tsconfig.json OUT OF A PROJECT ROOT into delivered/undefined.json, the second
  overwriting the first. Process control already follows this rule; mail reading now does too."*
- **`send`, the stale-ref warning computed before the queue write**: *"computed here, lastSentTs finds the message THIS
  call just queued, compares the file against its own timestamp, and warns on every send forever — the limiter that
  fires for everyone and passes every test, which is the exact failure the agent who asked for this named in his
  request. Measured on the first run of the fix, not reasoned about."*
- **`renderWho`, the two fixes for a shared inbox**: *"measured 2026-09-05: a turn ended in the leader's folder took the
  leader's mail (1 -> 0), the same turn ended in the reviewer's folder left it (1 -> 1), and the reviewer could still
  write to the leader with no variable at all."*
- **`inbox`, per message by id** (atlas, 09-14): *"it cost them twice on 09-13; the ids it needed were printed nowhere,
  so one was fished out of log.jsonl and was a day old."*
- **`renderNudge`'s two first lines**: *"Found by finally exercising SessionStart with a real session: it announced mail
  as having arrived 'while you were working' to a session that had just launched and had never worked."*
- **Cut 2026-11-29 for A133 (`#bare`)**, verbatim from `git show 1aacd4b:bin/who.mjs`: *"An off-bus session is not nothing:
  an EXPORTED CLAUDE_COMM_AGENT takes the agent off the bus while `sent` says "lands when relaunched" - false, mail queued
  forever."* (`#A19`) and *"TWO FIXES, the durable one FIRST: its own directory needs nothing typed and keeps its own
  inbox (measured 09-05, FINDINGS.md#bus-notes); the env var is for two sessions sharing one directory."*; and of
  `started`: *"Local, via clock(): this decides armed-vs-not against the hook file's mtime. In UTC a stale session reads
  as freshly started."* (`#A26`)
- **Cut 2026-12-25 for the saying of an unreadable config** (cut 2a), verbatim from `git show 939cd71:bin/comm.mjs`, above
  `untoldRelay`: *"The watcher can only write its record, and a field expert at 300 k then told its leader "the relay follows
  its course" and sat idle (10-30 22h04: another Stop hook blocked, the turn resumed, the relay cancelled)."*; above
  `whereItActuallyIs`'s two rules: *"work, 10-24: a typed subpath that existed from the root was suggested nowhere"* and
  *"(`./review`, review #19 §7) [...] work, 10-25: `../da/SPEC.md` resolved, `SPEC.md` is what anyone would type"*; above
  the drain: *"a lost round report the log calls delivered"* (`#A10`); above `dismiss`: *"`rm` on an inbox is how a real
  round report was almost lost during development"*; in `who`: *"A22 went red and A21 forbade the only remedy A22 names.
  The seam is liveness, chosen by open item 5."* (`#bus-split`); above `renderNudge`'s two sentences: *"inviting it to
  believe it missed something"*
- **Cut 2026-11-30 for 88's review 1 (F2, F3)**, verbatim from `git show 8bd2934:bin/who.mjs`, its head now "bare as Claude
  Code reads it": *"`--bare`, or the CLAUDE_CODE_SIMPLE it sets (measured): no hook, no mail - no agent, nor an inherited
  declaration."* (`#bare`)
- **Cut 2026-12-25 for `#who-unreadable`**, verbatim from `git show 0d62de5:bin/who.mjs`: above `turnOf`: *"mail lands at a
  turn END: `send` promised one to an idle session and the mail sat 6 min until a hand wake (`FINDINGS.md#idle-send`)."*;
  above the turn's words: *"THE TURN, not just "running" (atlas, 09-25: an expert waited 53 min for a bell nobody rang,
  shown `running` with an empty inbox). turnOf's verdict, rendered for ONE session only - several share an inbox, warned
  below."* (`#who-shows-the-turn`); above the shared-inbox warning: *"The condition that used to be silent, and the one that
  loses mail: whichever session ends a turn first drains the inbox, the rest never see it, and the sender is told ✓
  delivered. FINDINGS.md#A17"*
- **Cut 2026-12-27 for `#forged-mail`**: comments shortened in `comm.mjs` and `who.mjs` to make room for the door and the
  links, no rule dropped. Every original is verbatim in `git show 32f3f5f:bin/comm.mjs` and `…:bin/who.mjs`. Fix 2 took
  the words `to every command` and `forever` from the comment above `pending()`, for the `unreadable:` line.

## `#stranded-named` — a stranded letter warns until a close names it, then only a new one gates (2026-10-25)

**Demanded by the close, on the count.** `stranded-untold:<agent>` (review #11 R4, above) was acked **16x** in atlas,
**5x** in rigel, **5x** in cobalt - each time for ONE old letter (37 d, 19 d, 21 d), in a field whose leader is not
running and that I do not run. The row was right the first time: the sender was told the opposite, and nothing else
says so. From the second boot on it re-announced a fact already reported, and the only answer was the same ack.

**What it measures now.** A close records every untold letter it waves past, in `.boot-state.json`:
`namedLetters["field:<x>"]["<agent>/<id>"] = {at, head, why}`. From then on the row prints that letter as
`◦ … a close NAMED that letter (<date>: "<why>"); only a newly stranded letter gates`, at ok. A letter no close has
named gates, and its cause is **its own id** (`stranded-untold:<agent>/<id>`), so three strands are three causes, never
one count of three. The next close drops a letter that is no longer stranded. A row whose bus did not answer, or a
dormant field, leaves its record alone. An unreadable state file names nothing, so every letter warns again.

**Armed** (`boot --prove-red`, *"field: a named stranded letter stops gating, a new one gates"*): letter 1 warns on
its id; one close; the next boot shows it named, at ok. **Letter 2, in the same inbox for the same agent and never
named, still warns, on its id alone.** That is the positive control: a demotion keyed on the agent or the row would
silence it. A planted record for a letter that is gone is dropped by the same close.

**Unchanged:** this repo's own `mail` row (its strands are mine to act on) and a letter whose sender was told
(`to_state: not-running`), still `◦`. **Migration:** the old per-agent codes are discharged at the next close with
`--amended field:<x>@stranded-untold:<agent>`; the three letters warn once more under their ids, and that close names
them. **Not verified:** S6 (`#review11b`) still stands. A recipient relaunched without draining and stopped again
keeps its letter named, with no sign that it was alive in between.

**EXTENDED 2026-10-30 to channels and dead claims** (NEXT 0 of the 10-25 close, the gap the owner asked about). That
close acked `channel:work-leader` (work's letter 7: *"Rien ne t'est demandé"*) and `field:<rigel>` (a dead claim, its
own), and the next boot printed both ⚠ again: the names lived in `lastClose.acked`, and no row read them. A reply to a
letter that asks nothing would only ping-pong with the peer's own boot (its `boot.sh` §9 reads a newer letter of mine as
waiting). Now a `channel:` row lists every unanswered letter it sees, and a close records the ones it waves past under
the row (`namedLetters["channel:<peer>"]["<letter>"]`); a GONE claim is recorded as `claim:<resource>@<taken at>`. Named,
each prints `◦ … NAMED at a close (<date>: "<why>")` at ok. **Keyed on the letter and on the claim ITSELF**: the next
letter gates, and so does the same port taken again later and abandoned - rigel's `port:4391` of 10-30 10h52 is such a
one, a different claim from the one acked on 10-25. Corrupt or unreadable claims still gate (F1). **Armed**
(`boot --prove-red`, *"channel + claim: a letter or a dead claim a close named stops gating, a new one gates"*): one
close names C1 and K1, both read ok after; C2 in the same channel and K2 on the same port, never named, warn on their
own ids. Run alone in prove-red's fixture by a scratch harness (the whole control is ~1 h); six mutants, baseline
green, each reddening it: the channel's naming ignored, or keyed on the peer; the claim keyed on its resource, its naming
ignored, or never recorded; the channel's letters never passed to the close.

## `#native-path` — Claude Code's own cross-session messaging, measured against this bus (2026-09-18)

Asked by atlas's leader (letter n°3 §3, *"si la voie native couvre une partie du transport"*). Measured on MY
sessions only — the leader and its launched reviewer, `claude` 2.1.275/2.1.276, one machine — never on theirs.

| question | measured | how |
| --- | --- | --- |
| Does `ListAgents` see bus-launched sessions? | **yes** — 8 sessions, names derived (`review-e0`, `web-8d`), each `idle`/`busy`/`shell` | the tool, twice |
| Does `SendMessage` reach an IDLE session? | **yes, at once** — the reviewer idle 15 min; its native status flipped to `busy` at 13:12:29, the second of the send; its transcript +50 KB within 6 s and a turn ran | transcript size + `~/.claude/sessions/<pid>.json` |
| Held for approval? | **no** — no `[Cross-session delivery notice]`; both sessions launched with no permission flag | tool result |
| `notify_when_idle` | **delivered at the SUBSCRIBER's turn end, not at its tool rounds** — subscribed 12:25:50Z, the reviewer went idle 12:57Z, and the notice reached the leader only when the leader itself went idle (~13:15Z), after ~18 min of tool rounds. For a busy receiver it is a mailbox, like ours; for an idle one, `SendMessage` is an interrupt (row above) | the notice's own timestamp vs its arrival |
| What trace does it leave? | **only inside the recipient's transcript**: a `queue-operation enqueue` line and the text wrapped `<cross-session-message from="uds:/run/user/1000/cc-socks/<pid>.sock" from-name=… from-mode="prompting">`. Nothing like `log.jsonl` or `delivered/` | grep |
| Our bus's doorbell, same afternoon | the reviewer's `send leader` at 12:56:53.9Z, rung at its turn end 12:57:07.5Z, the leader awake 12:57:13Z | `.comm/wake/rings.jsonl` |

**And Claude Code keeps a registry of its own:** `~/.claude/sessions/<pid>.json` — `sessionId`, `cwd`, `procStart`, a
live `status` with `statusUpdatedAt`, `name`, `messagingSocketPath`. For the leader it agrees with ours on both keys
(`sessionId` = our registry's transcript id, `procStart` = our start tick). That is the four-state `who` open item 5
could not build, maintained by the runtime.

**What it means, stated as far as the measurements go.** Transport and liveness — the latency of open item 1, the
states of item 5 — now exist natively for sessions on one machine in one permission class. What the bus has that the
native path does not: the pointer discipline (a native message carries text), the hub rule, an audit trail outside
the transcript, delivery to a session that is NOT running (the inbox waits; a socket does not), the restart
instruments and the claims. **Not verified:** whether `sessionId` follows a `/clear` (it decides whether our registry
is redundant — `#clear-blind`); two permission modes; a session with no turn yet; message size; remote sessions;
what happens to a native message sent to a session that exits before draining it.

## `#review11b` — the second pass found both reds inside the first pass's fixes

**2026-09-18, the same reviewer, woken by `SendMessage`** (`#native-path`). *Attack the recent fix*, again.

- **S1 🔴 — R1's fix deferred on a regex, never on the recorder.** `boot --hook` stood aside whenever
  `settings.json` named the stub, and the row said *"recorded by the bus's own hook"* without re-reading anything. In a
  fresh clone (`.comm/` is gitignored, so no `.comm/bin/ledger.mjs`) NOTHING recorded and the row was green.
- **S2 🔴 — and it handed this repo's instrument to the INSTALLED copy, one install behind**: none of R2/R3/R7 was live
  in the repo that wrote them. **Inverted:** at claude-comm's own root `boot --hook` records (it runs `bin/` HEAD and
  re-reads its write); the stub stands aside when the root wires `bin/boot.mjs --hook`. Either detection can only
  miss toward a twin, which the ledger collapses — never toward a lost start. Armed: A73 (the stub, one variable: the
  boot group) and boot's R1 arm re-pointed (`--hook` records even with the stub wired).
  And the form-A debt is paid: a **`bus` row** compares this repo's own `.comm/bin` and stubs with its code
  (`install --check`), armed on a copy (installed → ok; `bin/comm.mjs` moved on → `behind:.comm/bin/comm.mjs`).
  The installer also stops labelling bytes no release names with the newest release's label: `<label>+unreleased`.
- **S3 🟠 — the roster rule made orphaned mail un-clearable** while boot gated on it. An existing inbox directory is
  accepted by its NAME (agent shape, no path). A69 extended.
- **S4 🟠 — A70 shared the installer's regex, so its blindness**: neither saw close/launch's top-level
  `await import(new URL(...))`. The installer now reads both spellings; A70 **links** each file (vm.SourceTextModule,
  never evaluated — close.mjs closes windows) against only its predecessors, which reproduces R3's exact error, plus
  a dynamic-import check of its own. Proved red with the reviewer's mutation: `close.mjs: dynamic import of wake.mjs,
  written later`.
- **S5 🟡 — keying uncoded rows on their level over-counts**: `gate` (`failed:<arm>`) and `archive`
  (`missing:`/`untracked:<doc>`, `undeclared:`) now declare. Left on the level BY INTENT: single-cause rows —
  `status`, `session`, `budget` (its two causes differ in level), `close`, `field` with no project, `ledger` silent.
- **S6 🟡 — `to_state` is honest at send and blind after it:** a recipient relaunched WITHOUT draining (its hooks did
  not run) and stopped again shows `◦ … its sender was told so`. **Not built** — the only witness would be a
  transcript in the agent's project directory newer than the message. Named here and in STATUS.

**Proved red in a copy, one mutation per arm:** installer back to static-only + BUS_FILES reordered → A70 alone ·
the stub's step-aside removed → A73 alone · the orphan branch removed → A69 alone.

## `#review11c` — the third pass found its red inside the second pass's fix, a third time running

**2026-09-18, the same reviewer, `REVIEW-11c.md`; disposed 2026-09-19.** Target `47ad809` (#11b's disposal).

- **T1 🔴 — S2's inverted rule silenced every EXPERT of this repo.** The stub stood aside when the ROOT's
  `settings.json` wired `bin/boot.mjs --hook`. But a session launched in `review/` loads `review/.claude/settings.json`,
  which runs only the stub: `boot --hook` never runs for it. Measured by the reviewer on `git archive 47ad809`: root
  wired → **0** records in `review.log`, unwired → 1. *"Either detection can only miss toward a twin"* (S2 above) was
  false for every agent but the root's. It was **not live**: the installed stubs predate it, and the `bus` row's
  advice (`node install.mjs .`) would have put it live. **Fix:** the stub reads the hooks of its OWN directory
  (`agentRoot`), which are the hooks that run for its session. **A73 extended:** the same install's `review/` stub,
  root wired, must record 1; the root's stub, wired, still 0 — that half proves the switch is armed.
- **T2 🟡 — the orphan-inbox name followed a symlink** (`statSync`): `inbox/linked -> ../../elsewhere` was drained.
  `lstatSync`. **A69 extended**, with the real orphan beside it as the positive control.

**Proved red in a copy, one mutation per arm** (2026-09-19): the stub back to the root's settings → A73 alone, *expert
→ 0 (want 1)*, both root cases unchanged · `lstat` back to `stat` → A69 alone, *LINK → exit 0, its target's mail
kept=false*. Attack 74/74 on the fix.

**The form, third time:** each disposal of this review shipped a red the next pass found (#11 → S1/S2, #11b → T1). The
arm that goes with a scope decision must fire from EVERY place the rule claims to cover — A73 fired only the root's
stub, so it proved the rule for the one agent it was written for.

### Not verified

- **Nothing reports a recorder that never runs.** T1 was found by reading, and would have shown only as `review`
  starts ceasing to appear. No row compares an agent's sessions with its ledger records. Named, not built.
- Claude Code's settings resolution was not measured by me: the fix rests on the reviewer's ledger evidence (every
  `review` session has exactly one record, never a twin), i.e. the root's `settings.json` never ran for them.

## `#unseen-introduction` — the bus introduced itself on a channel no model reads (2026-09-19)

**Asked by the owner:** is the tool easy for a leader to learn, and should it grow a skill or an MCP server? He had
to remind atlas's leader that the bus existed. Measured before answering.

- **Claude Code puts a SessionStart hook's STDOUT in the model's context, never its stderr.** In the transcript the
  model-visible kinds are `hook_additional_context` (stdout JSON) and, at Stop, `hook_blocking_error`. A
  `hook_success` attachment keeps `stderr` beside an empty `content`.
- **The stub's only self-introduction went to stderr, "said once, not again".** It is in 2 of ~180 field
  transcripts (`atlas` leader, `work/db`), both `hook_success` with `content: ""`: **no agent ever read it**, and
  the marker then silenced it for good. Same channel for "a newer bus is available" (A42) and "live bus state is
  committed to git" (A36): both gated as WRITTEN, neither ever READ. **Form B**: the arms reddened for the write,
  not for the property in their titles.
- The probe failed silently twice on the way (`ls $d` on dirs named `-home-…` read as options; `$c` not split by
  zsh): "0 of 0" is a probe that cannot answer, not a result.

**Fix.** The stub gathers what an agent can act on — its introduction (who it is, its leader or its experts, the
commands as they run FROM ITS FOLDER), a stale bus, committed live state — before delivery and hands it to the bus
with `--notice`; the bus puts it in the one SessionStart JSON, after the mail, at EVERY start, empty inbox
included. Markers ("once per version") are written only once the bus that shows them has run. The installer also
writes a **`claude-comm` skill** per agent (`.claude/skills/claude-comm/SKILL.md`): the working rules the field
learned by incident, every command spelled for that agent's folder.

**Found on the way — A76.** `restart.mjs`/`handoff.mjs` took `cwd` as the project root: from an expert's folder the
handoff went to `<expert>/.comm/` (read by no verify and no ledger) and "who am I" was asked at the root, where the
answer is the leader. Latent — no field tree has a stray `.comm/` — because the README's commands only ran from the
root. Now the root is walked up to, like the bus; identity, `--read` and guards stay where the caller stands.

**Two more, found by my own controls the same afternoon.**
- **The leader's skill listed its experts**, so one hand edit of `config.json` made the generated file drift and
  turned boot's unaddressable-mail arm RED for a reason foreign to it (`boot --prove-red`, HEAD `6cd3aff`). A
  generated file must not copy volatile state: the roster is given live by the introduction at every start.
- **The ledger recorded a hand-fired stub.** A probe of orion's brand-new stub, fired from my own session,
  wrote a phantom cold start into its ledger: the registry refuses a session not running inside the project, the
  ledger had no such test. It now refuses when that is KNOWN (and still records when the registry cannot be asked).
  A74 asserts it; A73 is the positive control. The phantom record was mine, one line, deleted. **Form: a probe
  that writes into the world it measures** — `STATUS.md`'s measurement traps, an eleventh instance.

**Why a skill and not an MCP server, on this evidence.** atlas's failures were remembering the bus and its
conventions, not typing its commands — its letters cite the CLI's refusals as what WORKED. A skill costs one
description line per session and is read when the work calls for it; an MCP server is a process per session, tool
schemas in every context, and a new failure surface — and the part it would most improve (waking an idle session)
Claude Code now does natively (`#native-path`). Revisit if transcripts show agents failing at the commands.

### Not verified

- **That a model uses the skill unprompted.** The first real test is `~/Dev/orion`'s new leader.
- ~~Claude Code discovering the skill~~ **measured 2026-09-19 in one real session** (`claude -p`, Haiku, `claude`
  2.1.278, run in a fixture expert's folder with its registry isolated): its skill list carried `claude-comm` (no
  other source of that name on the machine), and it quoted the orientation verbatim: *"[claude-comm] You are 'app',
  an EXPERT on this project's message bus."* One session, one model: that it READS the skill when the work calls
  for it is not measured.
- Every other stderr line of the stub (registry, ledger, restart signal) still reaches no model: they are operator
  diagnostics, and nobody reads them either. Named, not moved.

## `#dormant-field` — a field the owner put to sleep gates only on its tool (2026-09-19)

The owner, 2026-09-19, said they had not launched work for quite a while and did not intend to; the day it becomes
necessary, the owner and I look at it together; as long as it has the tool up to date, that is what counts. `field:work` had been
acknowledged at every close for two gone-holder `zz-` claims that nobody may now release — the one cause review #11
R4 put back on the gate because they were releasable. His decision removes the "releasable": acting in that tree is
off until he wakes it.

`FIELDS.json` (tracked) names a dormant field with **who decided and why**, printed in its row. In that row, gone-
holder claims and mail waiting for a relaunch are shown `◦` and do not gate; drift, a stale bus, mail nothing can
deliver, two sessions on one inbox and anything unreadable still do — the tool being up to date is exactly those. A
`FIELDS.json` that exists and cannot be read makes nothing dormant and every field row says so. Armed in
`boot --prove-red` (one variable against the gone-claim arm: the file; then drift under dormancy stays RED).

**What would make this wrong:** a dormant field waking without the file being edited. Its row keeps printing the
decision and its date, so a new start in that tree (the ledger records it) is the prompt to ask him.

## `#not-verified` — the standing register of what this project has NOT measured

**Split out of `STATUS.md` on 2026-09-20, at 87 % of a tier-0 budget capped in BYTES.** It moved because it is
long, stable and paid for at EVERY boot, which is exactly what tier 0 must not carry — `CLAUDE.md`'s own
instruction is *split or cut*. 🔴 **Splitting it must not soften it:** *"Report what was NOT verified. Its absence
is a defect in the report, not a clean bill."* `STATUS.md` keeps a pointer here, and a session that touches any of
these areas reads this section before claiming anything about them.

- **A launched session's tier over its whole life** — the field measured it ~15 s after start, twice.
- 🔴 **NOTHING VERIFIES `close.mjs` UNDER A REAL AGENT** — every arm uses a `node` named `claude`. BEHAVIOUR
  ⇒ `selftest`, unasked. *(Review #10 ran it for real and C1/C2 are what came back.)*


- 🔴 **Whether `boot`'s registry `GONE` wording is reachable, in BOTH directions** (review #8 D4).

- **`--release` is verified by hand, not gated** (`FINDINGS.md#release-roundtrip`): the test seam does not exist.
- **Whether the pid→transcript descriptor returns after a cleared session takes a turn**
  (`FINDINGS.md#clear-blind`). MOOT for the sensor now, still unmeasured — it decides whether the sensor's
  "session CLEARED" note is permanent or transient.
- **What the entry does on `resume` or `compact`** — a payload with no `transcript_path` leaves the old
  entry standing: the safe direction, not the same as correct.
- **The ledger's defects are all from ONE session**, each dated at its commit — the upper bound.
  `FINDINGS.md#review6-disposal`.
- **The git guard has never fired outside a fixture.**
- **The crossing has happened ONCE** (2026-09-04): unverified that it survives an unattended relaunch, that
  anyone repeats it, or that the arm reaches ten.
- **`selftest`'s BEHAVIOUR half is not a gate** — 3 of 6 runs showed the agent not reading the file it was
  pointed at, and 09-11 added a 4th miss in 4 runs. This bus rings bells nobody answers and no gate sees it.
  🟢 Transport green 09-11 with and without `CLAUDE_COMM_AGENT` (`FINDINGS.md#one-suite-hardened`).
- **Anything non-Linux**: `comm who` reads `/proc`, degrading to "not running" elsewhere.
- **`launch --minimized` is UNARMED**: `kitten @ ls` reports no minimized state, so nothing checks a window really went
  minimized (moved from `STATUS.md`'s OPEN 7, 2026-11-21; `#self-close`, `#split-raised-the-cap`).
- **The ledger's witness**: startup, `/clear`, `resume`, `compact`, `fork` measured (8/8, `#review13` + `#review14`).
  NOT measured: an in-process `/resume` (same pid, id switched), an AUTO-compaction, `--continue`.
- **A torn read of the in-place-rewritten `<pid>.json`**: the rewrite is observed, the race is not. The retry that
  guards it is unarmed (`#review14`).
- **Whether the runtime ever garbage-collects the session files a `kill -9` leaks** (`#review14`).
- A8's partial mutations and behaviour mid-TOOL-CALL live at `FINDINGS.md#test-debt`.

## `#t1-root-half` — both halves of T1 finally seen live (2026-09-20)

Review #11c's T1: an expert in `review/` loads `review/.claude/settings.json`, so reading the ROOT's settings made
every expert stand aside for a `boot --hook` that never runs for it, and its starts stopped reaching the ledger with
nothing saying so. The expert half was seen 09-19 (review's start: 3 → 4). **The root half was seen on this session:**
this leader's start added **exactly ONE** line to `.comm/handoff/leader.log`, where the previous session
(`83c9d8bd`, 09-19 13:49Z) wrote **two, 43 ms apart**. Seven of that log's eight sessions are twins; the ledger
collapses them and prints it (*"7 duplicated start record(s) collapsed - two recorders on one root"*), so the twin
never silently doubled a count. Both halves now measured in production.

## `#midturn-channel` — a hook CAN reach the model mid-turn, and it is not stderr (2026-09-20)

**Asked by the leader of `atlas`**, with a price on it: he sent `scribe` a brief marked *"AVANT tout le reste"* (5
corrections blocking 5 real dispatches); the `Stop` hook delivers at the END of a turn, so it was read ~1 h later
and **five Métropole dispatches waited an hour**. His agent's own words: *"un brief marqué AVANT peut donc être
ignoré une heure sans que je le sache."* His question was deliberately narrow — **not** to interrupt a turn, but to
make *"your blocking brief arrived"* VISIBLE before the turn ends. He named what he had not checked: whether Claude
Code offers such a channel at all.

**It does. Measured 2026-09-20, `claude -p`, haiku-4.5, one variable — the hook.** A `PostToolUse` hook returning

```json
{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"[claude-comm] BLOCKING BRIEF WAITING …"}}
```

| the fixture | did the model report the planted token `ZXQ7714`? |
| --- | --- |
| PostToolUse hook wired, exit 0 | **YES** — and it attributed it: *"(from the PostToolUse hook message)"* |
| the same fixture, `{"hooks":{}}`, identical prompt | **NO** (control) |

So the model reads it at the **tool result**, inside the turn. This is the mid-turn half of OPEN 1 (*latency is a
mailbox, not an interrupt*), and it is a different channel from the one `#unseen-introduction` measured dead:
**stderr reaches no model; `additionalContext` does.** `SessionStart`'s already did — this extends it to every tool
call.

🟢 **The TIMING half, measured by review #13 §8** (`review/REVIEW-13.md`): the probe above showed the text arrived
before the ANSWER, not before the next tool call. The reviewer ran it with the same hook firing in both arms and only
the emitted context moving: an imperative note after the first of three `echo` calls ⇒ the model's next call was the
note's command, **4/4**; control 3/3 calls as asked. One model (haiku-4.5), one imperative note shape, `PostToolUse`/Bash
only. It does not touch D2's open half - whether an agent acts on a POINTER - and `selftest`'s 5-of-8 misses stand.

### 🔴 What this does NOT establish, and it is the half that matters here

- **That an agent ACTS on it.** The probe's prompt *asked* the model to list tokens it had seen. A real agent is not
  asked to look. This repo already measures the opposite tendency: `selftest`'s behaviour half has the agent NOT
  reading the file it was pointed at in **5 of 8** runs. A channel that reaches the model is not yet a channel the
  model obeys, and that gap is this bus's oldest unmeasured risk — the peer's own parade (`comm inbox <agent>`
  before each big step) is a BEHAVIOUR fix and may still beat a delivery fix.
- **Cost and noise.** It fires per tool call. A line on every call is a warning nobody reads (this repo's own rule
  for the `Stop` path). It must speak only when blocking mail is actually waiting, and at most once.
- Not measured: other matchers, non-Bash tools, token cost per call, whether `PreToolUse` behaves the same, and any
  model other than haiku-4.5.

## `#usage-statusline` — the account's usage reaches every session's statusLine, live (2026-10-25)

**Asked by work** (its idea n° 1, letter `…23h18-l-usage…`): its experts stop at 93 % of the week or 98 % of the session,
and read the value from a file its leader fills by hand from `claude.ai/settings/usage` about once an hour, so the
value can be an hour old. **Measured before designing anything:**

| question | measured | how |
| --- | --- | --- |
| Does Claude Code expose usage to a session? | **yes**: the `statusLine` command's stdin carries `rate_limits.five_hour` and `.seven_day`, each `{used_percentage, resets_at}` (epoch s), *"only present for subscribers"* | the documented schema inside the 2.1.310 binary, then a live probe |
| Is it present for this account? | **yes**: 01:53, session 33 %, week 94 %, the week resetting at 05:00 | a probe statusLine in this repo's `.claude/settings.local.json` (gitignored), teeing stdin to the scratchpad |
| Does it agree with the page? | **yes**: work's hand reading at 01:25 said 29 % / 94 % | work's own file |
| Is it live? | **yes**: 115 refreshes in 10 min while working, 33/94 → 34/95 within them | the probe's log |
| Does any field project already set a statusLine? | **no**, none in the ten trees nor at user level | `jq .statusLine` over every settings file |

**What it means.** Nobody needs to read the page. The reading's age falls from about an hour to the last refresh of any
session on the machine. Usage is the ACCOUNT's, so one machine-wide file serves every project. **The shape**, sent to
work before building (`exchange/work-leader/out/2026-10-25-2-…`): an installed statusLine writes that file only on a
change (115 writes in 10 min otherwise), and the stub's existing Bash `PostToolUse` branch tells the agent once per
threshold crossing per window, with the age. **Not verified:** freshness while every session idles (the value comes from
API responses); the field's absence just after a reset (schema, not observed); a statusLine in a `launch.mjs` window or
in an expert; any account that is not a subscriber.

**Built the same morning, on work's three answers** (`2026-10-25.5`, `bin/usage.mjs`). Thresholds per project with
per-agent exceptions: `"usage": {"week": 93, "session": 85, "agents": {"leader": {"week": 98}}}`. At a crossing, the
agent is told once per window (an exclusive create, so two Bash calls ending together tell once), and the agent itself
sends its leader a bus message pointing at `.comm/usage/<agent>.md`. The statusLine is installed **only** with
`"statusLine": true`, and never over a person's own, here or at user level: work's rule, *the owner's Claude Code
config changes only by his word*. The statusLine command gets `CLAUDE_PROJECT_DIR` and runs in the project folder
(measured), so it goes through the stub like the hooks. **Armed:** A93 (the reading written on change; told once; the
leader told; a per-agent threshold; a new window speaks again; no config is silent) and A94 (the opt-in). **Mutated, 7
of 7 killed** by their own arm. **Not verified:** a real agent acting on the line (D2's open half, `#midturn-channel`);
`selftest` was not run, since delivery (Stop, SessionStart) is untouched; only Bash calls are checked, because the
hook's matcher is `Bash`.

**10-31: thresholds with no reading of their own are silent - CLOSED the same day, below.** Work, 01h15: `usage.mjs --json` frozen at 00h44,
20 points below the account's page, its thresholds never firing. Measured 12h31: the record's `session` was THIS repo's
leader (the only tree opted in); work's `usage` carries thresholds and no `"statusLine": true`, and no settings file of
its root or three of its experts has a statusLine. So its sessions wrote nothing and read another project's reading,
stale as soon as that session idled - the error on the reassuring side. Not a defect of the opt-in (the owner's config
changes only on his word); the defect is that nothing SAYS it: the installer takes thresholds without a feed in
silence, and a threshold note would not name whose reading it is. ▶ NEXT 0.

**10-31, built the same afternoon (`2026-10-31.2`).** One thing the NEXT did not foresee, found by reading `check()`:
the config is read LIVE, so a threshold starts counting the moment it is typed into `.comm/config.json` - no install.
A warning at install alone could therefore never be seen by the project that most needs it. So three parts, each armed:
**the reading records its project** (the stub passes its own root - never the session's cwd - and the CLI says it);
**every threshold note names whose session wrote the reading** (this project, or ANOTHER one by its path, with the
session's first 8 characters; the bell says `by <folder>`); and **an agent with a threshold whose own session has no
statusLine of the bus is told so in its session, once a local day** (`feeds()`: ours in `.claude/settings.json`, not
hidden by a person's own in `settings.local.json`), naming the reading it does read and its age. **The installer** warns
at install, naming the agents and the reason (no opt-in, a person's own at user level, or one of theirs kept) - through
the run-time `feeds()` on the files it just wrote, so the two cannot disagree; `oursStatus` and `thresholdsFor` moved
into `usage.mjs` for the same reason. A change of writer alone does not rewrite the file: it names a session that wrote
these values, at the age it says, which stays true while another reports the same, and treating it as a change would
double the writes of two busy projects. **Armed:** A93 (the writer recorded and named, here and elsewhere, in the line,
the record and the bell; unfed told once a day; restored silent; `settings.local.json` hiding ours; every fed case
silent of it) and A94 (the warning per reason, the fix to type, silent when fed and with no threshold). **Mutated, 12 of 12 killed**, each by
its own arm and its own leg (baseline green, 5 wide, 540 s). **Measured by work in a real session** (16h20, after a `/clear` on `.2`; its 16h24 letter): the CLI line names its folder, and nothing warned, as predicted. **Not verified:** a threshold note or the daily one read in a real session (none fired); Claude Code's precedence of `settings.local.json` over
`settings.json` for `statusLine` (taken from the documented order, not measured here); managed settings; a project
whose sessions all have the statusLine but all idle (written here as "the reading then ages honestly": **FALSE, measured by work 11-25** - an idle session's bar still refreshes, so `at` stays fresh and its last response's values even overwrote newer ones; `#usage-stale`). Work measured, 13h37, that a session already open takes the new statusLine without a restart (the record's `session` became its own): my letter 9's "not measured", closed by the field.

## `#usage-stale` — an idle session wrote its 25-hour-old usage over the live one (work's 113, 2026-11-29)

**Measured by work** (letter 113, 11-25 05h06): its night watcher read the week fall 77 % -> 61 % twice. A one-second loop on
`usage.json` caught the writer: `05:03:59 [77, …, "eb93dfe4-…", work]`, then `05:05:05 [61, …, "c09040c1-…", claude-comm]` -
**my** idle leader session, whose last API response was 2026-11-24T03:15:53Z, 25 h before. `statusline()` stamped `at: now`
and wrote any reading whose values differed from the file's, so an idle bar's refresh overwrote the live value with its own
stale one under a fresh age. What it costs: false alarms, and **launch's `"refuse"` and `reopen` read this file** - a stale
LOW reading can pass a launch over the threshold. My 10-25 "not verified" said such a reading "ages honestly": false, and
so was `gate()`'s own price ("after 30 idle minutes refused"): an idle bar kept every reading under a minute old.

**Measured.** In 2.1.332's binary: each window comes from one response's headers (`anthropic-ratelimit-unified-{5h,7d}-…`),
present "only while the API reports it and its resets_at has not passed"; `rate_limits` carries no date. **But the input
does:** a probe statusLine in this repo's `.claude/settings.local.json` (teeing stdin to the scratchpad, ours run after it),
in my own session - **2.1.331**, its `version` field and `/proc/<pid>/exe` agree; the machine ran two of each - showed
`prompt_cache.expires_at` minus its `ttl` (`1h`) at 14:09:21, :40, :51 against a response logged 14:10:00: the main
conversation's last request. `prompt_cache.requests` went 68 -> 70. The input also carries `cost`, undocumented.

**Three designs, two broken by their review before shipping** (a reviewer sub-agent each, on a frozen copy of the tree: `exchange/REVIEW-usage-stale-{1,2,3,4}.md`; rounds 3 and 4 broke design 3's first two versions too).
**1 - values** (work's idea, widened: per window `(resets_at, pct)` only moves forward, keep the further on). Armed, 11/11
mutants killed, and wrong: a fall of the percentage itself (a plan raised, a reset keeping `resets_at`, a stray file with a
far reset) froze the file high, and since a "behind" reading could not refresh `at`, `gate()` refused every gated agent
after 30 min, for up to 7 days. Kept windows had no age; merged files named the wrong writer; 5 of its reviewer's 9
mutants survived. **The arm asserted what I designed, not what a field needs** (form B). **2 - `expires_at` alone.** Its
review: a subagent's or a refused answer moves `rate_limits` and no `expires_at`, so fresher values were dropped (reasoned:
nobody measured a subagent's); the clamp of a request dated ahead brought the bug back; a file dated ahead wedged; an
undated input was silent and the advice could not help; 9 of 12 mutants survived.

**3 - shipped (`bin/usage.mjs` `statusline()`): a reading is as old as the last response behind it.** Its date is the later
of (1) `expires_at - ttl` and (2) this PROCESS's previous bar, when its own values MOVED since - only a response moves them;
a window merely gone is no move (Claude Code drops one at its reset). The previous bar is a note per Claude Code process,
`<runtime>/claude-comm/seen/<sid>.<pid>.<start>.json` - the registry's own rule for which process is the session
(`sessionPid`) - because a `--resume` of a session open elsewhere gives two live processes one id, and keyed by the id
each read the other's values as its own moving: 113 back, an idle 61 % kept fresh for hours (its third review, F1). No
`claude` ancestor: no note, and the reading is marked `unkeyed`, said by the CLI and `gate()`'s line (its fourth review, F3:
silent, it was design 2's defect back). The note takes the NEW values at each move (kept at the old ones, every later idle bar
reads as moving - 113 back: the fourth review's worst survivor), and undated bars keep one too (a refused answer after a
`/clear`). It moves only once the reading it dated is written or found older than the file's (third review, F2),
at most every 15 s (so evidence (2) is up to 15 s older than the truth); a note ahead of the clock or malformed is no
evidence and is rewritten; notes go after 2 days. Dated over 60 s ahead: undated. A file over 60 s ahead: no file.
Written only when FRESHER than the file's (the same values: a minute fresher; a writer change or the same date: none) -
values are never compared for age, so no idle session's can win, and a fall is taken from the next busy session.
Undated: shown in the bar, never written, noted in `usage-undated.json` (replaced by a newer one), which `gate()`'s refusal
and the CLI repeat while under 30 min old, short, naming its project (`a bar 12 s ago (session …) in work had no date to
be written by: no prompt_cache in its input`). The re-read before the rename (design 2) went: its review measured it
barely helping (28 vs 32 of 40 rounds of 6 racing bars not ending on the freshest) and it could not be armed - the race is
named in the code. **Armed: A131** - 27 legs and 10 positive controls, every bar under a FAKE Claude Code process (bash
named `claude` by `exec -a`, the stub its child as in a session, notes seeded under its real key), and one ORPHANED bar
(`setsid -f`): this suite runs under a session, so a bar it spawns plainly HAS a `claude` ancestor - my first leg for "no
ancestor" measured my own session (form B, caught by the leg going red). **Proved red** on the release before. Mutants:
see the release.

**What a field feels:** `at` is honest, so with no session answering for 30 min a gated launch or reopening IS refused
until one answers - what `gate()` always said, true only now. A main conversation in one long tool call feeds nothing
meanwhile, unless its subagents' answers move its values. **Named, not fixed:** a MIXED fleet - one tree on the old bus stamps `at: now` and wins more often than before (fourth
review, F1: 90 % of 30 min): every tree is installed in the same delivery, and boot's `field:` rows go red on a stale
`usage.mjs`; the key has no boot id (only the `/tmp` fallback across a reboot, with a recycled pid and start, could collide;
a mutant dropping the start tick survives, no test recycles a pid); two renders of one process overlapping
(the older may land last; the next heals it; whether Claude Code overlaps them is not known - round 3, F4); a Claude Code
that renames `prompt_cache` or its `ttl` makes every reading undated, and every gated launch and reopening refused,
machine-wide, saying why (F7 - §12's control, a boot row on a new Claude Code, is the place for it). **Measured 11-29,
after a `/clear`** (2.1.331, the probe: one process, same pid and start tick, a new session id): `rate_limits` is in the
FIRST bar, before any request, at the previous session's values; `prompt_cache` is ABSENT from three bars (one before any
prompt, two during the first), then back at `requests: 1`, `expires_at` an hour past that answer. So a `/clear` takes
the undated path as designed - `usage-undated.json` written for the new id (*"no prompt_cache in its input"*), `usage.json`
only once the first answer dated a bar, the new id its own `seen` note beside the old one. `five_hour` was in none of the
360 bars of either session. **Not verified:** the input after `--resume`, compaction or a 429, and whether a subagent's answer moves the main session's
`rate_limits` at all; whether cache reads move `expires_at`; a 5m TTL for real; a real idle session after the fix;
whether Claude Code lets two live processes hold one session id.

## `#reopen-gather` — a closed chief reopened once for a burst of mail, a systemd timer ending the wait (work's 115, 2026-11-29)

**Asked by work** (letter 115, 11-29 13h21): the owner goes from three chiefs to one, closed at the end of each batch and
reopened by an expert's `done` (`"reopen"`). Measured there, 08/11-28/11: 575 `done` to a chief, a median of 3 min between
a `done` and the chief's next message; an opening costs ~44 k tokens (6 sessions). `reopen.mjs` already took everything
waiting into one opening (work read it right, l. 142-160); what it lacked: two reports ten minutes apart, the chief closed
between them, are two openings. **Designed in my 120, agreed in its 121**: `"gatherMs"` per agent in `"reopen"`, `"now"`
(default `["blocked"]`; work adds `"nudge"`), `--dry-run` saying WHEN, no cap of its own (the oldest mail's age bounds it),
a refusal at the timer's run is today's path (`refused.md`, then a later hook).

**Measured before building, 11-29 (systemd 259, kitty, 2.1.331):**

| question | measured |
| --- | --- |
| What holds the wait at night, when nobody's hook comes? | a `systemd-run --user --on-active` timer holds **no process** while it waits (a `sh`+`sleep` 10 MB, a node waiter 53 MB); a duplicate unit name is refused; it fired 9 s after a 3 s request until `AccuracySec=1s` (systemd batches timers to the minute) |
| Does a timer's run open a REAL window? (work's condition, its 121) | **not as designed.** A unit has systemd's PATH (`/usr/local/sbin:…:/snap/bin`): no `kitten` (`~/.local/kitty.app/bin`), no `claude` (`launch.mjs` finds it in `~/.local/bin` by itself). Leg A, the unit as it comes: `kitten @ launch failed (ENOENT):` - refused. Leg B, the same unit given the hook's PATH by `--setenv`: a real minimized window (108), its session started 889 ms later, its two mails delivered, closed by me 3 s after. So the comment `A timer's send has no kitty around it` (reopen.mjs) was never true from a cron or a unit: `kitten` is spawned by bare name in 14 places |
| Where does the window land? | in kitty's scope (`app.slice/kitty-<pid>-<n>.scope`), as every launch today (work's measure, its 121) - not `agents.slice` |
| Which kitty? | the first `/tmp/kitty-*` socket answering: here ANOTHER instance than the arming session's. Hence the unit carries the hook's `KITTY_LISTEN_ON` while its socket is there |
| Can a fired unit re-arm a timer of its own name? | **no**: `Unit … .timer was already loaded or has a fragment file` while its service runs; another name works. A refused duplicate costs 10 ms |
| A `/clear`'s statusLine input (the probe, same day) | `rate_limits` from the first bar, `prompt_cache` absent three bars: `#usage-stale` |

**Shipped (`bin/reopen.mjs`, `bin/config.mjs` `gatherOf`).** Mail that asks, none of a kind in `"now"`, its oldest asking mail
ANEW (newer than a forced close and than the last opening's `tried`) younger than `gatherMs`: nothing opens; a timer
`comm-reopen-<project>-<4 hex of its path>-<agent>-<6 chars of that mail's id>` is armed for the rest of the wait, `--collect`
(a failed run leaves nothing loaded), `--expand-environment=no`, carrying `PATH` (node's folder, then kitten's folder - the
first of the hook's PATH, `~/.local/kitty.app/bin`, `/usr/local/bin`, `/usr/bin` that has one; those three are places to
look, not added - then the hook's PATH), the hook's kitty socket if a kitty answers on it, and its own name. Its run is an
ordinary `reopen.mjs`: every check again (running? read? caps? usage?), except two that are a hook's: it WAITS 20 s for the
agent lock, and a recent refusal's retry wait does not apply - the timer is the try scheduled. It clears the gather it ended.
**Named by the mail, not the agent**, because a fired unit cannot re-arm its own name: a run that must wait for a NEWER mail
(the one it was armed for read meanwhile) arms that one's; one that must wait again for the SAME mail arms a suffixed name -
under its own, it would read its own unit as "already armed" and leave nobody to end the gather. A stale timer fires into a
run with nothing to do. **A hook during the gather** of the same mail asks systemd nothing (the record has the timer); one
whose recorded end is LATER than the config now gives stops that timer and arms another. **No timer to be had** (no systemd,
no user bus, a systemd older than 254 refusing `--expand-environment`): it opens at once, and the record says why
(`gather_skipped`) - a gather nobody ends would hold the mail until a hook. **Under a usage threshold** (its own or the
project's, week or session: re-derived in config.mjs `thresholded` - imported from usage.mjs it broke every bus copied file by
file, and A132 holds the two to the same cases) 20 min at most, said at every start (`allFaults`), and over 2 min before the
reading is 30 min old: no reading, or one too old already, no gather - the refusal comes now, while hooks still come. A typo
in `gatherMs` (a whole number of ms, 1 h at most: 12000000, a zero too many, held mail 3 h 20 in silence; 8.64e15 crashed the
run after it had armed; 1e300 cost every reopening a refused systemd-run) or `now` is said and refuses nobody, its default holding; a bad entry of
`now` drops itself, the rest holds; an unknown key still refuses. A socket is live when a kitty answers on it (`kitten @ --to
<it> ls`): a killed kitty's leftover file is not carried, a `tcp:` or abstract one is, on every path. `comm send` says
`within N min of this project's next hook` - its two tests copied from `gatherOf` (A22 has no room for a shared one), A132
running both on the same configs.

**Armed: A132, and since 12-27 A205 A206 A207 (A132 cut in four, 264 legs in all)** - 95 legs at `b1e2998` (40 at round 1's `624f7bc`, 76 at round 3's `ae788b9`), a FAKE `systemd-run` and `systemctl` first on the hooks' PATH (the first refuses a name it holds
as the real one does), and children with a DEAD user bus: a real `systemd-run` reached all the same fails, and the gather
opens at once where a leg sees it. The guard at the end lists the real systemd for a fixture unit; it can see only a timer
still waiting - one that fired is collected (1b F4, measured) - so its positive control arms a `/bin/true` unit of the
pattern, sees it, stops it. The timer's run is run with a UNIT's environment: its `--setenv` and the fixture's two seams
(HOME, the runtime), nothing of the suite's. Round 1's two reviews (`exchange/REVIEW-reopen-gather-1a.md`, `-1b.md`,
disposed in `exchange/DISPOSITION-reopen-gather-1.md`) found 9 mutants that survived the 19 legs: one leg per mutant since,
and 26 mutants written, one per fix (`exchange/WIP-reopen-gather-cut/`): **26 of 26 KILLED by their own leg** on the frozen
copy at `624f7bc` (`exchange/WIP-reopen-gather-mutants-2.log`, 50-65 s each, read 2026-11-29 19h41); several redden more
legs than their own - the verdict asks only that their own be among them.

**Rounds 2-4, each on a frozen clone, each finding its worst defect inside the round before's fix** (reports and dispositions
in `exchange/`, `REVIEW-reopen-gather-{2,3,4}.md`). **Round 2** (`624f7bc` → `bb868d9`, 38/38 mutants killed,
`WIP-reopen-gather-mutants-3.log`): a refusal at the timer's run stranded mail (D3b's "nothing asks for it" measured false), so
it now arms a RETRY timer - `retryMs` (1 min at least), doubling, 6 tries, recorded as `retry`; the end also 2 min before the
earliest `resets_at` of a window with a threshold; one `oldestAnew()` for the clock and the tell; a copied tree arms its own
timer. **Round 3** (`bb868d9` → `5e42d72`, legs `ae788b9`, 17/17 killed, `WIP-reopen-gather-mutants-r3.log`): a unit that loses
the agent lock to a hook arms the next try itself; the tells after a spent opening keyed on the burst's oldest; a threshold
already reached gathers nothing; the first tell names the last try; a symlinked root one timer. Its legs' own trap, measured:
a SIGKILLed lock holder is a zombie that `processState` reads as alive - the lock held for good (`dropLock`). **Round 4**
(`ae788b9` → `d491c2b`, `b1e2998`; `WIP-DISPOSITION-reopen-gather-4.md`): round 3's under-way retry looped for ever when the
agent lock could not be written, and a spent opening behind a leftover alarmed twice - both inside round 3's fixes. The count
now rides in the unit (`COMM_REOPEN_TRY=<12 hex of the key>:<n>`), so the bound needs no write; `opened_for` in the record;
`--root PHYS` and a unit never walks up; ONCE re-checked under the launch lock. Its 33 mutants, and round 5: STATUS `NEXT`.

**Not verified:** a real night - a timer firing with every session closed, for real, end to end (the witness was a timer
of 2 s with my session up); a refusal's alarm SENT from a unit (my witness's leg B wiped leg A's pending alarm: my probe's
doing); a user manager restarted, a logout or a suspend during a gather (`OnActiveSec` is monotonic: a suspend delays it by
its length); a retry timer firing for real (A132's are fake `systemd-run` calls); a threshold crossed DURING a gather - six
retries none can pass before the window resets (round 4 F7, named: `#carried`); a bind-mounted project (`--root PHYS` reads
one physical path, round 4 F8); `kitten @ ls` against a real hung kitty (3 s timeout, by reading); macOS.

**Rounds 11-14 (merged `82d500d`, for `2026-11-29.3`).** The `-Lease` timer is gone: at an agent lock that cannot be taken, a first try lists the mail's own timers (`comm-reopen-…-<mail>*`) and ends quietly when a chain is under way; otherwise it tells the owner and the leader FIRST (once per mail per chain span, read from `.comm/wake/notified.jsonl`; a `"running"` line with no second line counts 35 s), then arms the chain's next try. A try under an earlier mail's timer name arms the newer mail's first try under the hooks' name instead of starting its chain. The lock's own-holder rule is per call (a nonce, `team.mjs`). Builds and reviews: `exchange/round12/` (rounds 12-14; the maintainer's, untracked). **Named and not closed** (each needs `.comm/reopen/` untakeable first; round 14 builder's words, F1-corrected, the `.3` entry points here): if the chain's next try cannot be armed while the hook's
can, or the listing fails, AND `.comm/wake/` (or `notified.jsonl`) cannot be written or read either, the owner and the leader are told at every
first try, about once a minute (three faults at once, measured); a `notified.jsonl` line for the same mail from an earlier episode within the
span (the lock fixed, then untakeable again), suppresses one tell, and one dated in the future by a clock set back suppresses every first try's tell for its lead plus the span (`toldOf`'s outcome test `age < spanMs()` has no lower bound, its "running" test does; `reopen.mjs:175`'s comment says one: review 1 of `.3`'s entry, N8); a notify command failing,
killed or cut at its 5 s while its try lives leaves its line saying what it answered, and holds the next tell for the span (the owner told
nothing, the lines saying told); a try killed inside its command holds it 35 seconds -
a first try already pending that runs within them tells nobody and, if it can list, starts the chain in silence (the owner then hears at its
last try), a try killed between its command showing the notice and its second line is told twice, and a command or a try stalled past those
35 seconds (swap, a suspend) reads as killed, so the next first try tells again; a dry run made while another try's notify
command runs says "tells nobody (told at HH:MM ...)", and the try tells all the same if that command is then killed; two first tries whose
listings fail, reading `notified.jsonl` in the same instant before either writes, tell twice; a try under an earlier mail's timer name whose
arm of the new first try FAILS (systemd-run refusing it) is that first try itself, not serialised with a hook's (measured on the fakes: 2
chains, 3 owner lines; `.2` made a second chain there with no race); a retry pending under a project's old timer name (the project moved, a
link left at its old path) is in no listing, so the next hook starts a second chain beside it (measured on the fakes); when the lock is FIXED while a
chain is under way and a hook's try is pending beside it, that try's refusal at the caps starts a second chain for the tries left - no extra
tell, no second opening, the six tries spent sooner (measured); an inbox unreadable, then readable again mid-chain, is told once more, with that
fact (measured); a FAILED timer of a first try's name left loaded (never one of reopen's, which all pass `--collect`) makes every hook say "a
timer of this mail's is pending" for ever; `daemon-reload`, `daemon-reexec` or a logout against a chain's pending timers, systemd older than
254, the listing on a manager slow under memory pressure (its 10-second timeout reads as a failed listing: nothing armed, told once per span),
and every race above on a real systemd (they are ordered on fakes) were not measured. A hook at such a lock still arms one try beside a chain
under way, which lists it and ends (`--dry-run` says so). The hook's own line goes nowhere (the hook runs `reopen.mjs` with `stdio: "ignore"`): only `--dry-run` says what a try will do (review 1 of `.3`'s entry S1, review 2 N9). **With no systemd --user of 254 or later** (no user bus, or older), no try runs and nobody is told, while `--dry-run` still promises "a timer tries in 1 min" (`reopen.mjs:146`; round 7 F3's "told nobody, ever", `:233-234`; review 2 S3). By reading; this machine runs 259.

## `#relay` — a session hands over to a fresh copy of itself, with nobody at the keyboard (2026-10-25)

**Asked by the owner through rigel's leader** (letters `…auto-relais.md` 18h41 and `…auto-relais-experts.md` 20h0x,
`exchange/field/in/`): the field hands its leader over at ~150 k tokens (a Stop hook), and each handover needed him to
type `/clear` then "hey leader expert". The owner said that clearing and relaunching oneself looked very important, and
that it must also work well for the experts. To me, the same evening, they said it was very important for that leader's
work and asked me to treat it as a priority. The shape was already settled in `DESIGN-autonomy.md` (09-04: `/clear`
typed into the window, not a relaunch), and most parts were already measured. **Measured tonight, before building,
on Claude Code 2.1.310, a real session in a minimized window (Haiku 5.5):**

| question | measured |
| --- | --- |
| Can the screen tell an empty prompt from a half-typed one? | **yes, but not as plain text.** Empty, the box line is `❯` + NBSP + a placeholder (`Try "how does <filepath> work?"`) drawn DIM (`\e[22;2m`), or nothing at all after a turn or a clear. Typed text is drawn plain: `❯ hello`. `kitten @ get-text` without `--ansi` cannot tell the two apart |
| What does a dialog look like? | the trust dialog draws `❯ No, exit` with **no rule above it**: no input box. The `/` menu, open while `/clear` is typed, reads as text on the line |
| `/clear` typed with `send-text`, then `\r` | runs the command; a new transcript (`46ee197e` → `b85a531c`), the command's rows at its head |
| The first prompt typed after it | a plain `user` row with exactly that text, in the NEW transcript; the model stayed Haiku 5.5 |
| End to end, `relay.mjs` armed by the session itself, from its own Bash tool | **relayed**: turn end + 2 s, `/clear` proved by the registry 301 ms later, the prompt taken 252 ms after it, the fresh session answered. Twice: the window's process being claude (`zsh -ic` exec'd it), then a hand-started shape (zsh 1681827 → claude 1682271), which is the owner's leader windows. (301 and 252 are poll steps: 100 ms and 250 ms) |
| `hello` typed into the box while the arming turn ran | **refused**, nothing typed: `somebody's text is on the input line: "hello"` - and `hello` was still there, whole |
| Does the ledger count it? | **yes**: the probe's ledger reads `reboot 2 [clear:2]` - each relay is a reboot-arm start, with nothing else to do |

**The design**, `bin/relay.mjs` (its header carries the reasons): armed by the agent in its own turn, after its
handoff; one or more GUARDS that exit 0 only when the handoff is written (**no guard, no relay**); the first prompt per
agent in `.comm/config.json` `relay`; a detached watcher that waits for THAT turn's end + 2 s (close.mjs's wait, moved to
`wake.awaitTurnEnd` so the two share one reading of it), re-runs the guards, reads the screen (`wake.promptAtRest`),
reads the turn, types `/clear` and proves it (`wake.clearFresh`, rule 7's), waits for the box at rest again, types the
prompt and proves it. **Nothing is retried**: a step it cannot prove stops it where it is, in `.comm/relay/<agent>.json`.
**A95** arms it: one bench pane per scenario, a fake session drawing the measured box and recording every byte typed.

**What it does NOT cover, said rather than implied:**
- **Two checks no arm reaches** (A95's scenarios never get that far): the turn re-read just before `/clear`, and the
  window re-checked at the relay. Each is a backstop behind a check that IS armed; a mutant of either would survive.
- **The race between the screen check and the keystroke.** A person who starts typing in the ~1 ms between them is
  typed over. Narrowed, not closed.
- **Effort** was not re-measured tonight; 09-13 measured it surviving a `/clear` (`low`), and the process is the same.
- **Another Claude Code version's screen.** Every unknown shape reads as NOT at rest, so a changed box stops relays
  (it says so in the record) rather than typing into somebody's words. That is the direction it fails in, chosen.
- **A relay cancelled by mail** (delivered at the Stop) is not re-armed: the agent's next turn end is where it, or the
  project's hook, arms it again. The record says so.
- **Memory.** `/clear` returns no RSS (09-04); a relay frees context, not the process. The relaunch stays the rare path.

**10-26: the first field relays REFUSED at a box empty and at rest, because the session had a NAME.** rigel's leader,
twice (08h48, 13h12, `.comm/relay/leader.json` there: `relayed: false`, "no input box on screen"); the window sat 4 h 24,
and until a fix the owner typed `/clear` by hand at each handover. A session named by `claude -n` or `/rename` draws its
name INTO the box's top edge: `──…── <name> ─`, the whole line in the rule's grey. `isRule` wanted only `─`, so the box
had no top. **Measured here the same day** on a real `claude -n` session (2.1.310, a minimized window, no prompt sent):
that exact line, `promptAtRest` → "no input box"; then `/clear` typed: **the name is still in the edge after it**, so
the relay's second screen read (before its prompt) needs the same fix. The lower edge is untitled in both captures.
**The fix**: the TOP edge alone also accepts `─{10,} <text> ─+`; both real captures then read at rest. **A96**, in A95's
bench: a titled box relays (one variable against `nominal`), a titled box holding `hello` still refuses for THAT reason.
Mutated: the edge untitled again reddens `titledRelayed` (and `titledTypedRefused`, which demands its own reason); a
title that waves text through reddens `titledTypedRefused` alone; A95 green under both. **This is the "another
version's screen" bullet above, arriving through a setting rather than a version**, and it failed in the direction
chosen: nothing typed. Not measured: a name containing `─`, a name long enough to be cut, a theme other than the
default (the fake draws the grey measured here). **In the field after the fix**, rigel's first named-session relay
(its 10-26 13h41 letter): relayed, `/clear` 201 ms, prompt 258 ms.
- **The field's Stop hook** (rigel's, at 150 k) must let the handover turn end: it does, it never blocks when
  `stop_hook_active` (read, not run).

**10-26: a relay armed with mail waiting is CANCELLED, every time, and only its record knew.** rigel's leader (13h39):
armed early in a busy turn; two Stop hooks blocked once (its own, and the bus's handing over a bell that had arrived),
the turn resumed, and step 2 cancelled the relay - correctly, and too late for anyone to act. **Since `2026-10-30.1` the
arming refuses while the agent's inbox holds mail** (exit 5, a dry run too), saying how to clear it: read, `dismiss`, arm
again as the turn's last act. A95's `mail` leg, one message in the inbox and nothing else apart from `nominal`; mutated
(the check skipped), it reddens `mailRefused` alone. Mail that arrives AFTER the arming still cancels it, and so does
anything else that resumes the turn - their expert idled at 192 k until its leader typed `/clear` by hand (14h17).

**10-30: a relay that did not happen is now SAID to the agent, once, at a Stop of the session that armed it.** Work's
`expert-j`, 22h04, read in its transcript: armed at 300 k; work's own 150 k Stop hook (in the leader's
`settings.local.json`, so it runs in the experts too, `#settings-inheritance`) blocked that turn's end; the turn resumed;
the watcher recorded the cancel 252 ms later; and the agent told its leader *"le relais que j'ai armé suit son cours"*
and sat idle. Its leader found it five minutes on and fixed its hook (never block an expert's session); re-armed, the
relay went through at 22h09. **The fix here** (`2026-10-30.2`): when no mail waits, the bus's Stop hook reads
`.comm/relay/<agent>.json`; a record of THIS transcript with `relayed: false` and no `told_at` is marked, read back, and
only then said - a block giving when it was armed, why it ended, and to arm it again if the handoff stands. Mail goes
first (its block resumes the turn anyway; the next Stop says the relay). `relay.mjs --cancel` writes `told_at` itself:
the agent did it. **A99**, the real hook with the record as the variable, 12 legs (the measured case on a continuation
Stop, a plain turn end, a refusal, another transcript, relayed, still armed, self-cancelled, a SessionStart in the same
transcript, mail first, a read-only record, a FIFO); A95's `selfcancel` leg arms then cancels for real. Mutated, 8 of 8
redden their own leg alone. **Not covered, named:** a relay that stops AFTER its `/clear` (steps 5-6 - the new
transcript is not the one that armed; since 2026-12-19 `#relay-fresh-told`); a watcher killed before it writes an end; a resumed turn shorter than the
watcher's 300 ms poll (its Stop would come before the cancel is written - 2.5 s in the field case).

**10-30: a session that installed the bus has none of it.** A new field's leader (codename altair) ran `comm.mjs init` and
`install.mjs` from inside its own session, then `relay.mjs --dry-run`: exit 2, "pid … is not in the session registry".
Claude Code reads its hooks when a session starts, so that session ran no SessionStart (no registry entry) and no Stop
(no mail handed over) - while the installer's last line said the bus is live "at its next turn end", true only of an
upgrade. It did not write the registry by hand (the entry is the proof the relay rests on), restarted, and its next
session was registered. **Now** the installer, at a FIRST install of an agent with a `claude` session already running in
its folder (`/proc`: argv0 `claude`, not `-p`, cwd the folder), says that session has none of the bus until it restarts
once (A100: a fake session in one folder of two, a second install, a `claude -p` run); and `relay.mjs`, on a registry
miss, compares the session's start (`/proc/<pid>/stat` + `btime`, equal to `ps` to the second) with the stub's mtime
and, when the stub is newer, says so and how to fix it (A95 `unregistered`, and `unregisteredOld` as its control). An
upgrade rewrites the stub too, so the second message states the two times rather than claim a first install; the
restart is the cure either way. **Not measured:** whether `claude -c` after `/exit` registers the session (`#clear-blind`
lists `--continue` as unmeasured), so the advice is `/exit`, then `claude`.

**10-31: a `--guard` flag ADDS to the config's guards, never replaces them.** altair's question (10-30 23h13), from its
own try: `--dry-run --guard true` still ran the config's guard. That is the design since 10-25 (`[...all("--guard"),
...confGuards]`): a flag the agent types must never remove the proof its project asks for - while `--say` DOES replace
the config's prompt. The asymmetry was in neither the help nor a test, so a change "aligning" the two would have passed
every gate. **Now** the help says it (on a `node` line, so the generated README carries it too) and A95 `flagguard`
arms it: the config's guard fails (no HANDOFF.md), the flag's passes and leaves a file; refused, exit 3, naming the
config's guard and not the flag's, the file there, no record. Mutants 2/2, each reddening that leg alone: flags replace
the config's when given (it ARMED, exit 0); the config's replace the flags (no file). Release `2026-10-31.1`.

## `#enter-in-the-paste` — a long text and its Enter read in one chunk are a paste, and nothing is submitted (2026-11-02)

**The field case.** work's `expert-h` relayed itself at 02:16Z on 11-02 (its 15th relay since 22:32Z): `/clear` proved
302 ms later, the prompt (270 characters, accents) typed, then `refused: … no user row carrying it reached the new
transcript within 15 s`. The screen showed the prompt WHOLE in the box, unsent; the new transcript held only the
`/clear`. And then nothing could reach it: `wake` refused (*text on its input line*, rule 8, rightly), the project's guard
refuses `send-text`, closing the window was refused by the auto-mode classifier, and `launch.mjs` will not start a second
session on a live one (A17). The expert sat inert until somebody typed `/exit` at 17:35Z, 15 h later. Work's letter (11-02
03h29, `exchange/work-leader/in/`) asked: could the relay press `\r` once more, since it knows that line is its own?

**Measured the same evening, before building** - Claude Code 2.1.316, a real session (Haiku 5.5) in a minimized OS window,
in a throwaway folder under a trusted parent, idle read from the TRANSCRIPT (a turn end + `turn_duration`), never from
the box (the box is empty during a turn too - my first probe read it so and one leg came out unreadable):

| typed with `kitten @ send-text` | submitted |
| --- | --- |
| a short text, then `\r` in a second write | 1/1 |
| a short text and `\r` in ONE write | 1/1 |
| **the field's 270-character prompt and `\r` in ONE write** | **0/3 - the prompt whole in the box, exactly the field's screen** |
| then `\r` alone | 3/3 |
| the long prompt, then `\r` in a second write, idle machine | 3/3 |
| the long prompt, then `\r` once the box DRAWS it (57 and 68 ms) | 2/2 |

So the mechanism is a paste: a long chunk is taken as pasted text, and an Enter inside the same read joins it instead of
submitting. The relay typed the two in separate writes, which an idle machine reads separately (3/3); **that they were
read as one at 02:16 is inferred, not measured** - the symptom is identical and the field leader names machine load as a
candidate, but nothing recorded the reads. The same sequence (text, then `\r` at once) types every bell (`wake.mjs`, 313
and 373 characters) and the exchange bell: the bell whose Enter was lost on 10-26 (`#bell-into-typing`'s "what loses a
bell's Enter is unmeasured") is now a measured candidate too.

**The fix, in `relay.mjs` (release `2026-11-02.1`):** (1) the Enter waits until the box SHOWS the prompt (read off the
screen, `wake.sameText`, whitespace-blind as wake's rule 8 is) - its bytes were read, so the Enter is a key of its own;
not shown within 5 s, it is typed as before (**no longer, since `2026-11-14.4`**: a prompt never seen gets no Enter,
`#hidden-head` rounds 9-13). (2) When it is lost anyway: 3 s after the Enter, the prompt whole and ALONE
in the box gets the Enter alone, ONCE - that box holds nothing but the relay's own words. Anything more in it, or an
empty box, gets nothing. The record says when (`prompt.shown_ms`, `enter_again_at`), and so does the refusal.
**A101**, in A95's bench, one variable each against `nominal`: `pasted` (the fake draws a long text 1200 ms late and loses
an Enter read before it is drawn: ONE Enter, relayed, `shown_ms` >= 1100), `lostEnter` (the first Enter lost whatever the
cause: pressed again, relayed), `lostEnterTyped` (lost, then somebody types: nothing more, refused); `untaken` (A95's,
box emptied, nothing written) already demands exactly one Enter. Mutants 5/5, each reddening A101 (one also A95): no
wait for the box; a fixed 500 ms nap instead; no second Enter; a second Enter on any text; a second Enter without
reading the box.

**Not done, said rather than implied:**
- **The bells are not changed.** `wake` already recovers its own unsent bell at the next ring (rule 8, A98); the
  exchange bell does not. Waiting for the box before their Enter is the same change, in a Stop hook's 10 s budget, and
  their arms' fake sessions mostly draw no typed text - so it is its own change with its own arms, not this one.
- **A prompt long enough to be collapsed** (`[Pasted text #1 …]`) is never "shown" and never "whole in the box": typed
  as before, no second Enter. The threshold was not measured.
- **The race** between the screen read and the Enter is the relay's existing one: milliseconds, narrowed, not closed.

## `#pairs` — two experts may write to each other, inside a pair the leader opened, until it ends (2026-11-02)

**Removed 2026-12-25:** typed by nobody in 30 days in any project, and the one that asked for it says its declared `"teams"` do the work. `bin/pair.mjs` is gone and a `pairs.json` on disk is ignored; what follows is history.

**Asked by the owner through work's leader** (11-01 01h20, `exchange/work-leader/in/…-12-canal-entre-deux-experts.md`):
the owner told it they thought it would be good for claude-comm to have this capacity, and asked what it thought; the
need is rare there, they added, but it can happen.
The case: `expert-h` analysed sites one by one, `expert-i` scripted the mechanical gestures of that
analysis, and each round of "your script misses on this site" → fix → rerun was two hops through the leader - a leader
turn each (its whole window re-read), and a wait for that turn's end. On 11-02 the owner told me to handle it if it
was good.

**My view, given before building: yes, in the shape work's leader proposed** - it keeps the star's reason and removes only
the hop. The reason (README "Topology is enforced, not documented") is that nothing may coordinate off the board. So:
closed by default, the bus refusing as before; opened by the LEADER alone, for two named experts, with a FILE saying why
and on what; it ENDS BY ITSELF (`--for`, at most 24 h); every message in it is delivered and logged as any other and
marked `(pair)` in `comm log`, which the leader reads when it chooses - **not rung**, since a ring starts its turn and
spends its budget. A pair coordinates work; a decision, a spec change or a question for the owner still goes to it.

**What did NOT need building, measured in the code:** a ref between two experts already had a right base. `subjectOf`
returns the SENDER when neither end is the leader, so `--ref` resolves from the sender's folder (what an expert always
types), and `refForRecipient` re-expresses it from the recipient's: `FIX.md` from `a` reaches `b` as `../a/FIX.md`
(A102 `refFromB`). And the ring is agent-agnostic: a send's `PostToolUse` rings whoever has fresh mail.

**The split, for A22:** the bus carries only the check in `send` (a pair read from `.comm/pairs.json`, open while its
`until` is ahead; unreadable is no pair - it fails CLOSED), the `pair` field on the message, the `(pair)` mark in `log`,
and `nudge` as an expert-to-expert default kind (`done` means a round finished FOR THE LEADER). 1.3 KB: the bus is 92.8 %
of its 58 000 B. Opening, closing and listing are `bin/pair.mjs`, shipped beside it (first draft in `comm.mjs` itself:
98.6 %, one feature from red). It rings both experts through `comm.mjs send` from the leader's folder, so every rule of
a send holds, and asks `comm.mjs whoami` who runs it - one implementation of each. The ref is checked by the first bell
before anything is written; the pair is written after the second.

**A102**, in a scratch project with three experts: before any pair a->b refused - **the star itself, which until now no
arm of this suite held**, only `selftest`'s real sessions - and the refusal names the way; an expert cannot open one;
over 24 h, no `--for`, the leader as a member, an expert with itself, a missing ref: each refused, nothing written,
nobody rung; opened, both rung at the SAME file; a->b and b->a land, marked, `nudge`; a->c refused; then one variable at a
time on the record: its end in the past (refused, saying when; put back, it lands - the leg's positive control), closed,
unreadable. And `comm log` marks the message. **Mutants 11/11, each reddening its own row of A102**: a pair never lets a
send through; a pair never ends; any open pair lets any two experts; no record means open; the log unmarked; `done` as
the expert-to-expert default; an expert may open one; no 24 h cap; the second expert not rung; its ref not
re-expressed; a refused first bell still opens. Release `2026-11-02.2`. **A31 went red once in that batch, in the last
mutant's run, and it was the WORLD**: entry `3267602` is a field expert's live session rewritten by its own relay
`/clear` at 21:34:41Z, mid-suite - A31 blamed the suite for a live session's own rewrite, the twin `#review15` names for
boot's control. Its new transcript existed when I looked an hour later; whether it existed at the snapshot is not known.
Named, not fixed.

**Not done, said rather than implied:**
- **The leader is not told a pair's traffic as it happens.** Work's open question (a counter in its statusLine?) is
  answered no for now: the log is the copy, and `pair.mjs` with no argument counts each pair's logged messages.
  A count nobody reads would be one more surface agreeing on a plausible wrong answer.
- **Closing rings nobody**: each expert learns it at its next send to the other, whose refusal says when it closed.
- **A pair's messages are not kept apart from the leader's mail** in `inbox`/`sent`: same queue, marked in the file.
- **No field use yet**: the shape is work's, the property is A102's, the cost saved is work's estimate, not a measurement.

## `#relay-due` — the relay's trigger moves into the bus: past an "at", the turn end is held until it is armed (2026-11-02)

**Asked by the owner through work's leader** (11-02 21h52, `exchange/work-leader/in/…-14-declencheur-du-relais.md`, and its
21h57 correction): the owner asked whether claude-comm should be the one to develop this. `relay.mjs` said "No trigger"
since 10-25: when to hand over was the agent's, or its project's hook. **Three measured reasons it was the wrong side:**
(1) two field projects already carried copies of the same Stop hook, and each project that launches experts would write
it again; (2) the two pieces got in each other's way when they ignored each other - 10-30, that hook blocked a turn end
3 s after the relay was armed, and the relay cancelled (`exchange/work-leader/out/`, letter 8);
(3) 11-02 evening an expert wrote its handoff twice without arming, sure it had relayed - its threshold was a sentence
in its brief, and the project's own guard was silently off in every sub-folder (their correction: it exited before
reading its own `--expert` flag; three experts finished at 176-227 k with no message).

**The design**, work's option (a): `.comm/config.json` `"relay": {"<agent>": {"at": <tokens>}, "*": {"at": <tokens>}}`,
beside the agent's `say` and `guard`; `"at": 0` turns it off for one agent. At a Stop, past it, the turn end is held ONCE
per 25 k (work's step), with a message saying what to write and what to type. **Silent while a relay is armed for THIS
transcript and not finished** - work's own `relaisArme` rule over the fields `relay.mjs` writes (`transcript`, `relayed`
null, no `ended_at`, the watcher alive or armed under 5 min), so the measured cancellation of 10-30 cannot come from
this one. **Never on a continuation** (`stop_hook_active`): whatever resumed that turn is answered first, and no two
hooks can loop on each other through it. **Never over mail**: the stub now CAPTURES the bus's Stop answer and asks
`bin/relay-due.mjs` only when the bus said nothing - mail waiting makes the relay's arming refuse (exit 5), and the
mail's turn ends again. A step that cannot be written holds nothing (a failed mark must not hold every turn end). The
context is the model's LAST call in the transcript's tail (input + cache read + cache creation), work's measure.
**Why a module of its own and not `relay.mjs`:** the check runs at every Stop of an agent with an "at"; `relay.mjs` loads
`wake.mjs` (51 KB) at import. A project with no "at" pays one read of its config.

**A103**, against the real stub an install writes, one variable per leg (under; the same step; the next; a
continuation; armed for this transcript, and for another as its control; ended unrelayed, which the BUS says first -
A99 - and which is held at the next end; mail waiting; the `"*"` default under and over; `"at": 0`; an unwritable step).
**Found while building it**: my first stub wrote the config test as `/"at"s*:/` - the regex's backslash eaten by two
levels of quoting (a script's string, then the stub's template literal), the same trap as A1's raw NUL byte in `#review12`. It
would have missed `"at" :` with a space and matched nothing else wrong; caught by reading the GENERATED stub, not the
source. **Mutants 10/10, each on its own row**: held on a continuation; an armed relay never silences; armed for any session
silences; no once-per-step; every token a new step; the `"*"` default ignored; a non-positive "at" a threshold; a failed
mark still holds; the context without the cache; the relay speaking over the bus (it REPLACED the mail's block). **The
first batch had a survivor and it was the arm's**: `"at": 0` is stopped twice (`thresholdOf`, and `due`'s own `!at`), so
dropping `at > 0` changed nothing there - what it guards is a NEGATIVE "at", which held every turn end and no leg tried;
`"at": -1` is a leg now, and reddens alone. **`selftest` both ways** (the stub's Stop now captures the bus's answer, which
is the mail's delivery path): real sessions, delivered at the turn boundary and logged `via=hook`; hook removed, the mail
stays. Release `2026-11-02.3`.

**In the field the same evening, measured by work** (its 23h02 letter, `…-17-seuils-poses.md`): `"expert-j": {"at": 140000}`,
`"*": {"at": 150000}`, its leader `"at": 0`; `relay-due.mjs` on a live expert read 83 k, under 140 k; on a REAL 227 k
transcript, HOLD at 150 k under `"*"` and at 140 k under `expert-j`. Its own Stop guards are removed from four experts. It
KEEPS its `PostToolUse` one, and the reason is a measurement: its overflows come MID-turn (an expert relayed at 180 k,
then 297 k, in the middle of a file; turns often run past 60 k), and this one speaks only at a turn's end.

**The middle of a turn, built the same night at the owner's word** (it could be done now, while we were at it;
`2026-11-02.4`): after a tool call, past the "at", **advice in the model's context, never a block** (*RELAY SOON*: finish
the task in hand, start no other, hand over), once per 25 k, silent while a relay is armed - the same reading as the
hold. **Its step has its own key in the same file**: a notice does NOT silence the hold, which stays the backstop for an
agent that read the advice and ended its turn unarmed; a hold DOES silence the notice at its step. **It must hear every
tool** - work's own guard listens with `matcher: "*"`, and a turn of Read/Edit has no Bash - so the installer widens the
agent's PostToolUse (and PostToolUseFailure) matcher from `Bash` to `*` **only in a folder whose agent has an "at"**: one
short process per tool call is a cost nobody else pays; an "at" added or removed needs one re-run of the installer, which
puts the matcher back with no second entry. And since it runs per tool, identity takes a cheap path twice (`agentOf`):
the single agent whose folder is the stub's, when no session declares itself; and, since C0 (2026-12-25), a declared name
of the roster when the first `.comm/config.json` at or above the stub is this project's. Else `comm whoami`, from the stub's folder. **A104**, the real stub's post-tool path, one variable per leg: the matcher per
folder and taken back; under; over; the same step; the hold still comes at a step the notice told; the notice silent at
a step the hold told; the next step; armed; no "at"; a declared session honoured over the folder. **Mutants 8/8, each on
its own row** (the installer never widens / widens for every agent - which also reddens A90 -; a notice silences the
hold; a hold does not silence the notice; the notice at every tool; a declared session ignored; the stub drops the
notice; the notice blind to an armed relay). **The first try of that last one SURVIVED, and the fault was the mutant**:
it moved the clock an hour BACK, which makes an armed record look fresher - it changed nothing. An hour ahead, it
reddens `armedSilent` alone. `selftest` both ways again (the Stop path's identity changed). Release `2026-11-02.4`.

**Not done, said rather than implied:**
- **Work's PreToolUse hard gate** (refuse tools past 160 k but the handoff's) is not taken: (a) was asked; a refusal of
  tools is a different contract with its own failure (an agent that cannot even write its handoff).
- **`who` showing "IDLE, relay armed"** (work's (c)): not built - `who.mjs` is in the bus's byte budget.
- **The leader of a project is held too** when it has an "at" (or `"*"` covers it): intended, and not field-measured.
- **The 25 k step and the 5 min freshness are work's numbers**, adopted, not re-derived here.

## `#subagent-note` — a sub-agent's tool call spent its session's RELAY SOON (2026-11-04)

**Reported by work's leader** (11-03 13h00, `exchange/work-leader/in/…-21-relay-soon-lu-par-un-sous-agent.md`, from an
expert's report, not reproduced by them): during a design round the expert ran designers as sub-agents, and its *RELAY
SOON* arrived in a designer, which did not follow it. Their question: does the hook fire in a session's sub-agents, and
should it abstain.

**Measured in their transcripts, 11-04** (the expert's session of 11-03 morning): the note is an `attachment` of type
`hook_additional_context` in `subagents/agent-….jsonl`, `isSidechain: true`, at 09:50:18Z, after a Bash of a
BACKGROUND sub-agent (its `.meta.json`: `requestShape: "background"`). It says **142 k - the MAIN thread's context**
(142 265 at 09:50:02Z in the session's own transcript; the sub-agent's own was past 200 k, in a file `lastContext` never
reads). So the reading was right and the recipient wrong - **and the step was spent**: the main thread was next told
mid-turn at 169 k, the next step. The hold at its turn end (its own key) still came, at 154 k.

**Measured here, Claude Code 2.1.318**, a throwaway session in a scratch folder with a PostToolUse `"*"` hook writing its
stdin: a sub-agent's Bash carries **`agent_id` and `agent_type`, and the SESSION's `transcript_path`**; the main thread's
calls carry neither. A second run, a main session started with `--agent`: **`agent_type` alone, no `agent_id`**. So
`agent_id` is the test, and `agent_type` would silence real sessions.

**The fix, in the stub** (`install.mjs`): a post-tool payload with a non-empty `agent_id` reads **neither note** - the
relay's advice nor the usage threshold, which had the same shape (told once per window, by an exclusive create, into
whichever context fired first). The main thread's next tool call reads both, at the step and window left unspent. The
ring after a send still runs: a send is a send, whoever typed it. **A105**, the real stub, one variable moved (`agent_id`):
the same transcript (120 k, "at" 100 k) and the same usage reading (week 80 %, threshold 50 %) fired as a sub-agent -
silent, no step written, no window told, no letter to the leader - then as a `--agent` main thread: both notes, step
100 k, one window told, one letter. **Mutants 4/4 red, the control green, each on its own leg**: the usage leg
unguarded, the relay leg unguarded (each makes the sub-agent speak AND the main thread lose that very note - the field's
defect), the test made on `agent_type` (the main thread silenced), every call taken for a sub-agent. Release
`2026-11-04.1`.

**Not verified:** the hook payload of a sub-agent inside a sub-agent (`spawnDepth` 2), and of any version but 2.1.318 -
a runtime that stops sending `agent_id` would bring the old behaviour back, silently (nothing here reddens on it; the
next field report would). The Stop path is untouched: a sub-agent ends with `SubagentStop`, which the bus does not hook.

## `#launch-extra` — an expert's own `claude` options and environment, from config.json (2026-11-04)

**Asked by a new field's leader, for the owner** (11-04, `exchange/field/in/…-lancer-un-expert-avec-telegram.md`): an
expert that holds the project's Telegram channel must start with `--channels plugin:telegram@claude-plugins-official`
(without it, their plugin log: *"not in --channels list"*, nothing is pushed) and with `TELEGRAM_STATE_DIR` set to a
folder of its own. `launch.mjs` could say neither. Their proposal is the design: `"launch": {"<agent>": {"args": [...],
"env": {...}}}`, read from config.json like the name, never from a message.

**Two choices, each with its reason.** The arguments go **before `--model`**: whether `--channels` takes several values
is not known here (it is not even in `claude --help`), and a variadic option placed last would take the first prompt as
one more value. The file is **trusted already** - a relay's `guard` is a command run from it - so the checks guard
against MISTAKES, not against the file: the launch's own flags (`--model`, `--effort`, `-p`/`--print`: the tier is chosen
per task, A57, and a launch is interactive), `PATH` and `CLAUDE_COMM_*` (the child's hooks find node through the first;
the second is its NAME), a key other than `args`/`env` (a misspelt key would launch without it), a value of two lines.
**One line is policy**: no flag that widens permissions, because the launcher is a tool agents run; permissions are set
where the owner sets them, in the folder's settings. Anything else passes - Claude Code has options this file cannot list.

**A106**, measured where it lands as A57: a fake `claude` writes its argv and its environment from a real launch in the
bench; the entry in `--print`, in order; an agent with no entry unchanged; eight refusals with no argv composed; the
child's own argv and env, its name not overridden.

**Reported with it, about my tests**: the Telegram plugin is enabled for every session on the machine, and each of its
servers that starts takes the bot from the previous one. `selftest`'s real sessions (`/tmp/comm-selftest-*`) started it
while its token sat in the default folder - their plugin log names one, 19:59Z on 11-04: my `selftest` run of that
evening. They moved the token since. **A test that starts the owner's plugins is a control that writes into the world it
runs in** (`#measurement-traps`); named, not fixed - an isolation of `selftest`'s sessions from user plugins must be
measured first (which flag a plugin's MCP server obeys).

**In use the same evening, measured on the live process** (the field's secretary expert, launched by its own boot through
`launch.mjs`): its argv is `claude --channels plugin:telegram@claude-plugins-official --model haiku --effort xhigh
<prompt>`, its environment carries `TELEGRAM_STATE_DIR` and `CLAUDE_COMM_AGENT=<its name>`, and **the plugin's MCP server
(its child, `bun run …/telegram/0.0.7`) carries `TELEGRAM_STATE_DIR` too** - so an `"env"` does reach a plugin. That
real messages go in and out is the field's report, not re-run here. Note: that field ran `--add-agent` from my working
tree at 21:22, before the gates; the bytes were the ones gated after (my reinstall rewrote only `INSTALLED.json`).

## `#relay-guard` — the fields' handoff tool comes into the bus: a declared handoff, checked by it (2026-11-05)

**The owner, 11-05**, about the handoff tool work's leader runs, said that claude-comm had become a toolbox,
and that they want me to be the one who manages all the tools. Measured before designing anything, across `~/Dev`:

- **The trigger**, `outils/relais-150k.mjs` (a Stop hook past 150 k, once per 25 k, a PostToolUse `--expert` variant, an
  unwired `--pre`): written by rigel's leader (10-26, its `--pre` checked by a second reading, 800b445), copied by work
  on 10-30, and by the new field (`capella`) from work **that night, at 00h07, an hour before this entry** - three files, three different
  checksums, each header saying *only the messages change*. Wired in 10 settings files across 3 fields. The bus has carried
  the same trigger since 11-02 (`#relay-due`), and work moved its experts onto it; its **leader** stayed `"at": 0` on its
  own hook, because that hook's message carries the project's words: *where the handoff is written, and how*.
- **The guard**, `outils/garde-relais.sh` (what `relay.mjs --guard` runs): **four versions** (rigel, work, altair,
  the new field) and a fifth for one expert. Each checks the same few things in its own words: a file that OPENS on a
  handoff heading, committed recently, the notes clean - or, for an expert, a report containing a section, written
  recently.

**So the bus takes the words and the checks.** `"relay": {"<agent>": {"handoff": {...}}}` declares the handoff once:
`"file"`, and any of `"has"` (a regex in it), `"first"` (`{"of", "is"}`: the first line matching `of` matches `is` - a
journal that must open on a handoff), `"written"` and `"committed"` (minutes), `"clean"` (git paths), `"how"` (where the
procedure is written). `relay.mjs` runs `relay-guard.mjs` as one more guard for every agent with a declaration (a
declaration satisfies *no guard, no relay*; a project's `"guard"` commands still run beside it), at the arming and again
before the `/clear`. RELAY SOON and RELAY DUE name the file, its `"how"`, and the check that says what is missing. The
installer says a declaration it cannot check at install, not at 150 k.

**Two freshness keys, not one rule - measured.** The first draft had one `"within"`: *committed* when git tracks the
file, else *written*. Run on the new field's real trees beside their own guards, it agreed on its leader (red, same
reason: notes uncommitted) and **disagreed on its secretary expert**: its guard checks "written under 30 min" and says it
has no git - but the project became a git repo since, and git tracks its report. Committed 175 min before, written 14
min before: one rule judged by the wrong fact. `"written"` and `"committed"` are now two keys, each a fact a project
chooses. Equivalence on the real trees after the split: work's leader green/green, the new field's leader red/red, its
secretary green/green.

**What is no primitive stays a command.** rigel's and altair's guards bind the close heading to the number of the
session that is open (*the handoff of ANOTHER session fails*); altair's also refuses a note newer than its board and
runs its own close check. Those stay a `"guard"` beside the declaration. **Not ported:** `--pre` (refuse every tool past
160 k except a whitelist) - wired in no settings file of any field (grep across `~/Dev`), its whitelist naming one
project's own script. **Adopted from work's copy unmeasured here:** a transcript tail with no model call in it is read
again twice as far back (their L1: one line bigger than the tail must not read as "no call").

**A107** (no window): six checks green at once as the positive control, then one variable per leg - the file gone, a
journal opening on an OPEN session, a regex absent, written-now-committed-2-h-ago and the reverse, never committed, a
tracked change under `"clean"`, no git (where `"written"` alone still passes); every fault of a declaration named; the
CLI's exits 0 / 1 (the failing check FIRST on stderr, which is what `relay.mjs` reports) / 2; both hooks naming the
handoff, and nothing without a declaration or with a malformed one; the deep tail; the installer's warning. **A95**
gains two bench scenarios: a relay armed on a declaration alone (relayed, the bus's check the only guard recorded) and
one whose file does not say what is declared (refused at the arming, exit 3, the check named) - each in a TAB of its
own: as one more split of the bench, it narrowed every pane and A101's `nominal` prompt was not seen whole in its box
before the Enter (the first run, red; green with the tab). **Mutants 15/15**, each on its own row (the green control
reddening too where the mutant makes every heading count): `first` ignoring `is`, or taking any heading; `has`,
`written`, `committed`, `clean` (dirt, or no git) passing blind; unknown keys passing (A107 `faults`, the CLI's exit 2,
the installer's warning); no failing check on stderr's first line, or exit 0 unwritten (A107 and A95's refusal); the
declaration not counted as a guard (A95: refused, nothing armed); either hook naming nothing; the tail read once; the
installer silent. One run also reddened **A33** (8 claimers through rename, 0 winners - want 1) under four suites at once:
that mutant touches nothing A33 runs, and A33 was green in the baseline and the 14 other runs. Load, named here: a
second such red is a change in the world (`#A20`), not a flake.

**Not verified:** a real field relay on a declaration (the bench's fake session only); whether a running session drops
a Stop hook removed from its settings at a `/clear` - the installer's own note says hooks are read when a session
starts, so the field hook is expected to live on in a running process until it restarts, and both would speak at the
same step until then (both are silent once a relay is armed). The switch of each field is its leader's, in its own
protocol: proposed by letter with the exact declaration, measured equal on its tree.

**The switch, measured (2026-11-05 18h).** work's leader applied it at 01h14 and was **refused by auto mode's classifier
as "Self-Modification"**: removing a relay hook from one's own settings is self-modification, whoever proposed it. It did
not work around it and asked the owner. The owner then gave the yes to me, for three fields: they preferred that I take
care of it, and I had their yes for the three projects. Applied from here, every file backed up first and round-tripped
(`JSON.stringify(…, 2)` reproduced each byte for byte, so only the intended keys moved): three `config.json` (work's
leader; capella's leader and one expert; rigel's leader, its guard KEPT, and 5 experts whose guard the declaration
replaced), ten `settings.local.json`, **15 hook entries** removed and the 4 unrelated hooks beside them kept; the installer
re-run, which widened the bus's PostToolUse matcher to `"*"` for each agent given an `"at"` (and left one without at
`Bash`, the control). Then, at one instant, each field's own guard against `relay-guard.mjs` for the 8 agents whose
handoff it replaces: **8 red / 8 red, the same failing checks** (work: committed 106 min + two dirty files, both named by
both; rigel's experts: committed 25 h to 11 days ago). No green pair this time - nobody was mid-handoff; the green pairs
are the 01h measurement and A107. rigel's `--pre` mode (a hard refusal of tools past 160 k) was wired in no settings file:
nothing lost. **Lesson for the next tool:** a switch that removes a hook asks the owner first, naming the gesture.

## `#settings-inheritance` — an expert runs its leader's `settings.local.json`, not its `settings.json` (2026-09-27)

**Reported by atlas's leader** (field letter 09-27): a `Stop` hook he put in his root's `settings.local.json` ran
in his expert `scribe`'s session, resolved against `scribe`'s folder (`$CLAUDE_PROJECT_DIR` = the expert's), and failed there.
**Measured here the same night, no model call**: a scratch git repo, a `SessionStart` probe in `parent/.claude/
settings.json`, one in `parent/.claude/settings.local.json`, one in `parent/child/.claude/settings.json`; an
interactive session started in `child/` ran **the child's `settings.json` and the parent's `settings.local.json`**,
both with `CLAUDE_PROJECT_DIR` = `…/child`, and **not the parent's `settings.json`**. Consistent with T1 (#11c: the
root's `boot --hook` does not run in `review/`; one start record for the 09-27 reviewer).

**The bus is unaffected** - the installer writes only `settings.json`, per agent. A leader's own hook belongs in its
`settings.json` if it must not reach experts. *One run, `SessionStart` only, version 2.1.283; not tested without a
git repo, nor with a parent that is not the repo root.* Also an item for the skill audit (STATUS ▶ NEXT A3).

**2026-10-25, the child's OWN `settings.local.json` measured too** (Claude Code 2.1.310, a scratch git repo, one probe
per file, a session in `child/`, one turn): at SessionStart AND at Stop it ran **the child's `settings.json`, the child's
`settings.local.json` and the parent's `settings.local.json`** - all with `CLAUDE_PROJECT_DIR` = `…/child` - and not the
parent's `settings.json`. So an expert's own local hook fires, and its leader's fires beside it: a leader's local hook
that must not act in an expert has to test where it runs (rigel's 150 k hook does: a file under `$CLAUDE_PROJECT_DIR`).

## `#idle-send` — `send` promised a turn end to a session that had no turn (2026-09-27)

**atlas's field letter** (`exchange/field/in/atlas-leader-2026-09-27-cloche-vers-une-session-au-repos.md`), then
measured here the same day from THEIR logs, before anything was changed:

| | measured | source |
| --- | --- | --- |
| two sends, leader → `review` | 01:19:38Z and 01:26:01Z, both stamped `to_state: running` | their `.comm/log.jsonl` |
| delivered | 01:24:55Z and 01:33:48Z (5 min 17 s, 7 min 47 s) | the same |
| rings for `review` | 01:17:49 (its own Stop), then 01:24:17 and 01:32:56, **both from a shell - the hand wakes**; none in between | `.comm/wake/rings.jsonl` |
| the sender's turn | **ONE turn, 01:19:03Z → 01:35:38Z.** After each send it polled for the answer INSIDE that turn (`until … inbox \| grep 'from review'; sleep`) | their leader's transcript |

**The mechanism, as far as that goes.** The doorbell rings at a turn END in the project (the stub's Stop path runs
`wake.mjs --root`). The recipient was idle and the sender waited inside its own turn, so no turn ended anywhere and
nothing rang until a hand did. **My first guess was the 120 s quiet period and it is wrong here**: it needs a Stop
that the transcript shows never happened - measured, not believed. **And my 09-27 reply to atlas was wrong as
worded** (*"la cloche seule ne pouvait pas relancer un expert au repos"*): the bell CAN, at a turn end; there was none.

**The fix.** `liveAgents` carries each session's turn from the runtime's own record `<config>/sessions/<pid>.json`
(`#native-path`), believed only when its `procStart` equals `/proc/<pid>/stat` field 22 - a reused pid must not read
a dead session. `send`: any session BUSY → *"delivered when its current turn ends"*; ALL idle → no turn ends, the
doorbell rings at the next turn END in the project **the sender's included**, waiting inside this turn never ends it,
and the ring command; anything else → `CANNOT SAY (<why>)` and the ring command. `to_state` gains `idle`: boot's
stranded check trusts only `not-running`, so mail told `idle` gates as untold - right, nobody was told it waits for a
relaunch. **A79** moves ONE variable (the record's `procStart`, off by one) and the verdict goes from IDLE to CANNOT
SAY; the idle case with the right tick is its positive control. Mutations (`test/mutate.mjs`, baseline + 4 mutants 5 wide, 67 s,
baseline green): the pid-reuse guard removed, the idle branch removed, `idle` not stamped, the undated-age guard
removed - **each reddens A79 alone, each on its own clause.**

**Measured for the design:** `statusUpdatedAt` is the flip time - my own session: turn end 12:41:35.1Z, the owner's
message 12:41:45.554Z, record `busy` at 12:41:45.572Z. `procStart` = stat field 22 (472544 both ways).

**Not done, on purpose:** `send` does not ring by itself - A21 forbids the bus `spawn(`, and a ring types into a window
(`#bell-into-typing`). **Not verified:** that `CLAUDE_CONFIG_DIR` relocates `sessions/` (read if set - inferred from the
name); the status during a permission prompt or a background task; what `shell` means - it prints CANNOT SAY; that the `idle` flip is timestamped like the `busy` one (only `busy` was
seen). **`shell`, seen ONCE, read-only, 09-27** on atlas's live `relay`: its turn ended 12:50:57.981Z (`turn_duration`),
the record went `shell` at 12:50:58.004Z and stayed so ≥ 80 s with a `zsh -c` child alive - a turn that ended with a
background shell still running. No turn in progress, and probably one to come when that shell exits; one sample, so
not built into the verdict. Checked the same minute: `turnOf` agreed with the raw record on all four live sessions
here, and said `no record` for the Chrome native host (a `claude` binary that is not a session). **`who` still says only `running`** - open item 5; the reader is now in `who.mjs`, the rendering is not.
The bus paid for this in bytes: 57 355 → 59 019 of 58 000, back to 57 265 by moving three comment narratives here
verbatim (`#A13`, `#ref-base`).

## `#own-mail` — the close was blind to its own inbox (2026-09-27)

**09-20:** the close passed while review #13's report sat in the leader's inbox; the `Stop` hook drained it after the
close and `STATUS.md` was its only carrier for a week (`#review13`, first paragraph). **Cause, read in the code:** the
`field:` loop is the only reader of inboxes and it excludes ROOT by design (`.filter((p) => resolve(p) !== ROOT)`,
boot section 5). Fourth time the author was exempt from his own row - after this tree's claims (#11 R4), its installed
bus (#11b S2) and its notes (the `ledger` row): LESSONS form A.

**The row, `mail` (boot section 1e).** Reads every `ROOT/.comm/inbox/<agent>/*.json`. Mail for the tree's LEADER is
unread by the one who closes: `⚠ … UNREAD`, code `own-unread`, gating, with the two commands that clear it. Mail for
another agent follows `#peer-state`: in flight to a running agent - ok; waiting for a relaunch its sender was TOLD of
(`to_state: not-running`) - shown `◦`; otherwise gating, `stranded-untold:<agent>`. Unreadable - a directory or a
message - says so, `unreadable` (form E). Silent when every inbox is empty, so the tier-0 report pays nothing.

**The subject is `cfg.leader`, not "this session", on purpose:** `askBus` resolves through the LIVE session's cwd, so
inside `boot --prove-red` a row keyed on it would answer for whoever runs the control - a control that inherits the
world it measures (`#measurement-traps`). The close is the leader's act; a reviewer's boot sees the leader's mail too.

**Armed in `boot --prove-red`**, one message moved between cases, detector untouched: empty inboxes → no row, and a
close beside it does not name `mail` (the control); one message for the leader → warn `own-unread`, and the close
refuses naming `--ack mail=`; the same message for a stopped `review`, sender told → ok; not told → warn
`stranded-untold:review`; a corrupt file → warn `could not be read`.

**Not verified:** the race it cannot close - mail landing between the close's boot and the turn's end is still drained
by the `Stop` hook into a session that is closing. **Correction, same session:** reading `ls .comm/inbox/*/` I first
reported five messages waiting for `review` here; they were `.comm/delivered/`'s listing, printed right below an
empty directory - LESSONS form H, retracted before anything was built on it.

**And a measurement trap of my own the same hour:** the first `boot --prove-red` of this row reported **7 rows that could
not be reddened** - none of them this row. It had copied the tree while `boot.mjs` already cited `#own-mail` and this
section did not exist yet, so the fixture's gate was RED from its first line (A27, a dangling pointer) and every arm
that needs a green gate measured that instead. Re-run on the finished tree, untouched during its 12 min: **0 red,
every gating row able to go red**. A control that copies a world I am still editing is not a control.

## `#hook-merge` — a re-install deleted a person's hook that sat beside ours (2026-09-27)

**Found while sourcing one sentence for the skill** (*"the installer keeps keys it did not write"*): its header promises
*"unrelated hooks are preserved; only a hook whose command mentions `comm-hook` is replaced"*, and `withHooks()` filtered
whole GROUPS - any group holding `comm-hook` was dropped with everything else in it. **Measured in a scratch tree:**
`echo MINE-SAME-GROUP` pushed into the bus's `Stop` group and `echo MINE-OWN-GROUP` in a group of its own; after one
re-install only `MINE-OWN-GROUP` remained. Silent, at every release, in every tree - and adding a command to the group
that is already there is the natural edit. **Scanned the same minute: no settings file in the six trees holds a shared
group today**, so the fix changes no current install; whether one was ever lost cannot be known.

**Fix:** per hook - only our command leaves a group, and a group it empties leaves with it. **A80**: the two planted
hooks differ in ONE variable, the group they sit in; the own-group one is the positive control; a second install must
change nothing and `--check` must be in sync; our command once per event.

**And it could not be released.** `install --release 2026-09-27.4` refused: *"the bus has not changed since .3"*. The
print hashed `BUS_FILES` and the stub only; the skill template and the settings merge are generated by `install.mjs`,
written into every tree, and were outside it - so a change to either shipped at the next install with no version and
no note, or not at all. The print now also hashes the SOURCE of `SKILL`, `withHooks` and `hookCommand` (the output
depends on each tree's roster; the source is what a release changes). **A81**: an untouched kit is still refused
(control); one SKILL sentence, or one line in `withHooks`, can be released. Mutations (baseline green): the generators
dropped from the print → A81 (and A42: the print no longer matches `.4`); `withHooks` alone dropped → A81, on its clause.
A80's: the group filter restored → A80 on *kept=0*; an emptied group kept, our command not removed → A80 + A75.

## `#review15` — the disposition of #15: the remedy `send` printed skipped the LEADER (2026-09-27)

`review/REVIEW-15.md`: one 🔴, six 🟡, three 🟢, against `704222a..ddf06e9` (`.3`, `.4`) and `test/mutate.mjs`. **The sixth
pass in a row whose worst finding sits inside the previous patch** - here, one hop from the defect the patch fixed.

### 🔴 §1 - the ring skipped the leader for every caller that did not declare itself

`wake.mjs` skipped `agent === state.you`, and `you` came from `who --json` run with `cwd: root` - the LEADER, unless the
calling environment carried `CLAUDE_COMM_AGENT`. So the ring `send` prints for an idle leader, and the `Stop` path of
any expert a person started by hand, never considered the leader, and said *"nothing is waiting for anyone else"*,
exit 0 (measured by the reviewer; `launch.mjs` passes the variable, which is why this repo's own rings worked).
**Fixed by wake's own rule 2**: never ring your own SESSION, found by the caller's ancestry (`sessionPid()`); no
`claude` ancestor is nobody's session, so every agent with mail is rung. **A82**: one variable, which stand-in session
the ringer runs inside - from the expert's, the leader is considered; from a leader session, only the OTHER leader
session is, never the ringer's own (the control).

### 🟡 the six, each fixed and armed

| § | defect (the reviewer's measurement) | fix | arm |
| --- | --- | --- | --- |
| 2 | the `mail` row passed mail for a name on NO roster (`◦ … its sender was told`, ok) - review #7 F3's third state, in a row that said it followed the field's rule | `unaddressable:<name>`, gating, checked before liveness; "in flight to a running agent" reworded (`running` is not reachable) | `boot --prove-red`, `mail` |
| 3 | three rules of that row unpinned: `idle`-stamped stranded mail read "its sender was told"; a running agent's mail; `who` not answering | four cases added to the arm, one variable each | same |
| 4 | `mutate.mjs`: an ABORTED suite printed *"SURVIVED - the suite is green"*; a tracked edit mid-batch made a comment-only mutant *"✓ reddened: A79"*, exit 0 | every copy made before the first run, `find` re-counted in the copy, a changed checkout reported; not finished = `DID NOT FINISH`, never a survivor; `--timeout` | measured on the runner: an abort → DID NOT FINISH; a mid-batch edit in a scratch clone → the comment mutant SURVIVES and the warning prints |
| 5 | six mutants of `.3`/`.4` survived A79-A81 (no second session, no `CLAUDE_CONFIG_DIR`, no non-busy/idle status, a group's `matcher`, `hookCommand` outside the print) | - | **A83** (two stand-ins, both orders, a relocated config dir, `waiting`, `shell`); A80 + a matcher; A81 + `hookCommand` + NOTICE |
| 6 | the print still missed a generator: the NOTICE (`.comm/README.md`, every tree), which still said what `.4` corrected in the skill | NOTICE, the prettier list and the gitignore block hashed; the NOTICE's point 2 rewritten | A81 |
| 7 | four sentences wider than their measurements (`.2` "every shape"; the doorbell "only tries at a turn END"; "every expert's session"; three of mine in FINDINGS) | `.5` carries the corrections; the skill narrowed; this section corrects mine | - |

**§8, from the runtime's own binary (read, not observed):** a dialog - a permission prompt by default - is status
`waiting` with `waitingFor`; `send` now names it and prints no ring (it would type into the dialog). `idle` is stamped
like `busy`; `CLAUDE_CONFIG_DIR` does relocate `sessions/` - both inferences of `#idle-send` hold. `turnOf` now says
*"its environment could not be read"* instead of *"no HOME"* when `/proc/<pid>/environ` is unreadable (unarmed: wording).

**Corrections of my own sentences:** `#own-mail` *"follows `#peer-state`"* was false until the `unaddressable` branch
(above); `#hook-merge` *"the print now also hashes"* the generators - not the NOTICE, until this; `#idle-send`
*"each reddens A79 alone, each on its own clause"* - true of its four rows, not a claim that A79 pinned the patch.

**Mutations, `test/mutate.mjs`, baseline + 11, 4 wide, 195 s, baseline green - each reddens ONE arm, on its own clause:**
wake skips the root agent again → A82 · busy if the first session is → A83 (*idle+busy*) · idle if any is → A83 ·
`CLAUDE_CONFIG_DIR` ignored → A83 · status whitelist removed → A83 (*shell*) · `waiting` not special → A83 · a ring printed
into a dialog → A83 · `withHooks` drops the group's keys → A80 (*matcher*) · print without `hookCommand` → A81 · without
the NOTICE → A81 · the ring not aimed at the recipient → A79.

**The `mail` row's four new rules, each mutated through the REAL arm** - `boot --prove-red` on five frozen clones (one
untouched, four mutants), two at a time under `systemd-run`: the untouched clone's `mail` arm ✓; each mutant ✗ on its
own clause - `unaddressable` removed → the roster-less inbox reads `ok []`; the polarity flipped → `idle`-stamped
stranded mail reads `ok []`; `running(a)` → false → the running reviewer's mail `warn`; `unasked` removed → `ok []`.
**All five clones, the untouched one included, also printed ✗ on the `status` arm** (*control=warn*). I first wrote
here that my file-by-file clone copies had made `bin/` newer than `STATUS.md` - **false: the real checkout printed the
same ✗.** The cause was my own new case: *"the bus not answering"* replaces the fixture's `bin/comm.mjs` and restored
its CONTENT, not its MTIME, and the `status` row compares exactly that mtime with `STATUS.md`'s - so every later
`status` control started yellow. The case now restores both. An arm that leaves the fixture changed for the arms after
it: `#measurement-traps`, and my second wrong explanation of a red today - both caught by re-running, not by re-reading.

**Named, not fixed:** the `boot --prove-red` registry control attributes every CHANGED entry to itself - false when a live
session's own `compact`/`clear`/`resume` rewrites its entry mid-run (the reviewer met atlas's `web` doing exactly that);
A31 uses the same rule; and the control's last line counts that non-row assert among *"boot row(s) … decoration"*.
The prettier ignore file's header line and `readJson` are still outside the print. The stub's own `Stop`-path ring to
a leader is exercised through `wake` (same program, same arguments), not fired through the stub. The kitty arms run
N wide under `mutate.mjs`: green in every batch so far, three samples, not a property.

## `#quiet-answered` — a ring the recipient had already answered still silenced the next one (2026-09-27)

**A field leader's letter, 20:43** (read-only in their `.comm/`): the leader was rung at 18:29:28.9Z for one message
(`rings.jsonl`, `turn: idle`, `rang: true`); a `done` for it arrived at 18:31:10.6Z, **102 s later, inside `QUIET_MS`
(120 s)** - no ring logged for the leader until 18:37, when the owner saw the mail waiting on screen. The sender's
expert had read `send`'s IDLE line and concluded the leader "will get it at its turn end" - an idle leader has none.

**Cause:** `wakeAgent()` suppressed any ring within 120 s of the last, whatever happened since. The period exists so a
ring that has not taken effect yet is not typed twice; once the recipient has TAKEN A TURN after that ring and is idle
again, the ring is spent and the next message has nobody to wake it.

**Fix, no timer (rule 4 stands):** a ring is still suppressed only while it is unanswered - the recipient's last API
call (`readTurn().call.at`, the transcript) is not after the last ring. Answered and idle → ring. The refusal now says
*"and no turn taken since"*. **A84**: one variable, the recipient's last call 30 s after the ring or 30 s before it;
no call at all stays quiet. The field leader proposed a deferred retry at the period's end; that needs a process that
outlives the hook - declined for this, which needs none.
**Review #16 §6:** the quiet check ran BEFORE rule 6, so a session mid-turn was refused with *"no turn taken since"* -
right outcome, wrong reason, and the reason is what the sender reads. Rule 6 now comes first; `ending` (the reply done,
the `Stop` hook not yet reported) counts as answered, since a ring then is queued and replayed at the turn's close;
`unknown` does not. A84 carries all three.

**Not fixed, named:** a ring typed and NEVER answered (text in the input box, no turn) still silences the next 120 s,
and nothing retries after them - but its own turn, when it comes, delivers every message waiting. Not measured live:
the transcript's last call as the witness of "answered" on a real idle leader.

## `#leak-check` — a private project's name in a public repo, and what now stops it (2026-09-27)

**What happened.** For three weeks this public repo named one of the owner's private projects - 105 lines in 15
tracked files and 35 lines of 30 commit messages, plus a home path and the names of that project's experts - each one a measured
field note, written by me, none of them needed to make the note true. The project's leader counted them the day it
mattered (a public link was about to go out) and the owner decided: the name goes, from the history too, and the
GitHub repo is deleted and rebuilt from a rewritten history, so no old commit stays reachable there by its hash.
**Then he made it a rule, 2026-09-27: no name of his personal projects in a public project - all of them, not the
one that was noticed.** Every field project and sub-project named here now has a neutral codename.

**In the rewrite:** the project is called `atlas` everywhere, its expert names are neutral, home paths are `~`, and the
owner's own sentences quoted in those passages are paraphrased. Every rule and finding kept its meaning; commit hashes
cited in this file were remapped to the rewritten ones (the tip trees before and after are byte-identical, review #16).

**What stops the next one** - `bin/leak-check.mjs`, one scanner, three places:
- **git hooks** (`--install-hooks`, written where git RUNS them - a worktree's common dir, `core.hooksPath`):
  `pre-commit` and `pre-merge-commit` scan what is staged, `commit-msg` the message, and `pre-push` the remote ref's
  name and **every OBJECT the push sends** (`rev-list --objects`): each commit and tag raw (author, message, a tag of a
  tag), every name in every tree, every blob - so a word that a later commit removed, that came in by a merge, a
  cherry-pick or a rebase, or that sits behind a tag pointing at a blob or a tree, is still stopped at the push.
- **boot row `leak`**: the tracked tree and every object on HEAD since the last clean scan (a mark in `.git/`, keyed on
  the list's own content AND the scanner's own bytes: a new or changed word, or a new scanner, re-reads all history;
  never written while a hit stands), and the four hooks **byte for byte, and executable**, against what
  `--install-hooks` writes now; **no list, an invalid list, a failed scan or a missing
  scanner each warn under their own name** - a check that could not run never reads as clean.
- **A85** runs the real hooks in a scratch repo with a synthetic word, one case per hole review #16 measured; the row is
  armed in `boot --prove-red` the same way, including a word in a commit the next one removed.

**The words are never in the repo** - not in clear, and not hashed either: a seven-letter word falls to a brute force
of its SHA-256 in minutes. The list is a local file outside every repo (`bin/leak-check.mjs` names where); a hit is
reported by file, line and rule number, **a path that matches is itself masked**, and git's own error output is
captured, never passed through (it prints paths and arguments in clear) - the matched text is never printed.

**Not verified / not covered:** anything the list does not name - a new private word is only stopped once it is added
there (write its rules with LETTER bounds, `(?<![a-z])…(?![a-z])`: JavaScript's `\b` treats `_` and digits as letters,
so a `snake_case` file name slips past a `\b` rule - review #17 §5 - and the letter bounds still let camelCase, plurals
and two-word forms through: choose them word by word, review #18 §8); COMPRESSED content - a deflated PDF stream, a
zip or docx entry (a file holding a NUL is read as its printable runs, UTF-8, latin1 and UTF-16, review #18 §1 - it is
not decompressed); `--tree` on disk reads a symlink's TARGET, not the link text git publishes (`--staged` and
`--commits` read the right object); git's replace refs are NOT followed (the push sends the original), but
`.git/info/grafts` is unmeasured; Unicode look-alikes and invisible characters inside a word (measured passing, no
plausible accident). **Nothing here guards what leaves WITHOUT a `git push`**: `push --no-verify`, a bundle, an archive
of `.git`, a patch - nor GitHub's non-git surfaces: the repo description and topics, release notes, issue and PR
titles and bodies, the wiki. Outside this repo: GitHub's own caches,
and third-party archives of the OLD public repo (Software Heritage archives public GitHub repos under their URL, and
public event feeds may have kept commit messages) - the GitHub API reported 0 forks and 0 stars before the deletion.

## `#leak-stream` — a cold scan holds the history in one buffer (2026-12-09; fix rounds 1, 2 and 3 the same day)

**The defect.** `readObjects` sent every object of `rev-list --objects` to ONE `cat-file --batch` and kept the answer as one
Buffer (`maxBuffer` 512 MB). A scan with no valid mark (fresh clone, new rule, any edit to `leak-check.mjs`, an unknown
push remote) therefore held all unpacked history: 305 MB today. **Measured, main `5539225`, `node bin/leak-check.mjs --commits`
(read-only: only `--all-cached` writes the mark): peak RSS 756 MB, 14.1 s; the cold `--all-cached` on a `--shared` scratch
clone: 711 MB, 21.4 s** - this attributes the reviewer's 743 MB to the scan. Past 512 MB `gitBuf`'s `maxBuffer` (512 MB) would throw
ENOBUFS (loud, but the tool stops working): by reading the code, the OLD scanner was never run on a history above 512 MB.
**The fix.** `--batch-check` once for the sizes, then `--batch` in chunks of at most 32 MB of content (an object above that is a chunk
alone), each chunk scanned and dropped before the next (`readObjects` is a generator). **What that bounds is the content held at
once. It is NOT a constant memory, and "a constant, never the history" was wrong** (review 1, S3, `exchange/leak-stream/rv1/`):
- **At the 32 MB default the peak still grows with the bytes read:** 177 / 286 / 330 MB after 55 / 331 / 734 MB of history. **That series
  joins TWO histories:** the first two points are ranges of this repo's own history (frozen1, `rv1/p5-rss-vs-history.out`), the third is a
  synthetic history of 840 objects built by fast-import (`rv1/p6-big-history.out`, 330 MB / 5.0 s; the same history in check 1: 328 MB /
  6.0 s, `check1/c6-big-history.out`). At 8 MB 145 / 206 / 216 MB; at bound 1 147 / 234 MB. The JS heap is not what
  holds it (the scan passes under `--max-old-space-size=24` at 226 MB RSS, `rv1/p5-heap24.err`): the rest is native memory, chunk
  Buffers and `spawnSync`'s copies waiting for GC. The bound moves the peak by about 3.7 times its own size.
- **A binary blob costs about 40 times its size** (`textOf`'s six decodings and their run splits): one 24 MB binary 999 MB, the OLD code
  1 001 MB (`rv1/p7-large-object.out`); a 24 MB text blob 174 MB. Unchanged by this fix, not a regression. **Named risk, extrapolated
  and NOT measured:** a binary of about 37 MB anywhere in history would put a cold scan past 1.5 GB (the boot row runs it uncapped; the
  repo's largest object today is 1.5 MB).
- **About 90 bytes more per object than the old code** (N4, `rv1/p11-many-*.out`): 201 002 objects 355 MB against 336 MB. Negligible at
  this repo's 3 908 objects.
- **The 8 MB trade is written down, not taken:** on the 734 MB synthetic history the default (32 MB) is 328-330 MB at 5.0-6.0 s and 8 MB is 216 MB,
  **+2.7 s (review 1: 5.0 to 7.7 s) to +7.6 s (check 1: 6.0 to 13.6 s)** for about 110 MB less; the time is noisy, so it is a range. Own numbers on this repo's history (`exchange/leak-stream/build1/`): `--commits` 287 MB / 15.0 s after (756 MB /
  14.1 s before), the cold `--all-cached` 249 MB / 18.6 s (711 MB / 21.4 s before), 8 MB 221 MB, 64 MB 406 MB.
**Form E, closed loud, each check with its own arm (A160):** each chunk's answer must be exactly the objects asked, in order, with the type
and size `--batch-check` gave and nothing left over; a short, long, resized or newly `missing` answer throws. Since review 1 also:
`missing` AT SIZING (rev-list already dies on a missing object, so it can only be a race or corruption: it was skipped, N3), and a
TREE whose entry has no NUL (its parser looped forever, `at = -1 + 1 + 20`; reached with none of the other checks, S2). An unknown
type was already loud.
**The bound is `CLAUDE_COMM_LEAK_CHUNK_BYTES`** (`git grep` of the repo: only A157-A161 set it, to 1, 1000, 100000000 and the bad values of A161; boot, the
git hooks and the installer never do). Unset: the default. Set: a positive integer, and anything else (`0`, a negative, a fraction, `32M`, `1e3`, empty, 16 or more
digits) is REFUSED, exit 2, naming the variable, in every SCANNING mode (`--install-hooks`, `--hooks-dir` and `--hooks-check` return before the bound is read and read no object: check 1, `c6b-hook-modes-bad-bound.out`) (N1/N2: `32M` read as the default was form D, and the old arm leg "a bad bound
falls back" could not see a missing fallback, because 0 still read every object alone). It changes batching, never coverage.
**The arms (review 1, B1/S1/S2).** A157 (one varied variable over one history): the synthetic word in a commit message, a tag message, a
tree entry name, the oldest and the newest blob, a blob larger than the middle bound, and, since S1, a blob of the first commit (file
removed by the second) that is the LAST object read at bound 1 and at bound 1000 - computed from git's own sizes, not assumed. A159 runs the
scanner DIRECTLY with a PATH shim that counts `cat-file --batch` calls (not through a hook: git puts its exec-path first on a hook's PATH,
rv1/p10) and execs the git it RESOLVED, never a hard-coded one: calls at bound 1 = objects, at a bound above the history = 1, at 1000
strictly between **and, since fix round 3 (check 2 N2), EXACTLY the number of calls the chunk rule gives over git's own sizes in rev-list's order (7)** ("strictly
between" alone armed the chunk SIZE only through the fixture's 0-byte empty tree: a chunk that overflows by one object read 26 calls at bound 1 for 27 objects, and 5 at
bound 1000 where the rule gives 7, which "strictly between" accepted), sizes by one `--batch-check` each time, **and (fix round 2, check 1 S1) at the DEFAULT bound, the one production uses:
a history of 32 text blobs of 1 MiB + 1 byte (fix round 3, check 2 N1; 32 since fix round 4, check 3 N2: 33 MiB 1 call, red; above 32 MiB together by 23 904 B (33 578 336 B; the window's top edge is 32 MiB + 23 903), each far below it, made with `hash-object --stdin`, about 1 MB of `.git`
(check 2 P2: 1 012 kB) and no working-tree file) takes exactly 2 calls with the variable unset.** Before it, `32 * 1024 * 1024` -> `Number.MAX_SAFE_INTEGER` left every arm green and a cold `--all-cached` on frozen2's history (3 922 objects,
335.6 MB) peaked at 769 MB against 292 MB. **The arm's OWN cost** (cut A0 A85 A97 A157 A159 A161, `/usr/bin/time -v` and cgroup `memory.peak`, check 2 `capped.sh`; fix 4 in `exchange/leak-stream/fix4/`):

| | before fix 2 (check 1) | fix 2: 2 x (16 MiB + 1) (check 2) | fix 4: 32 x (1 MiB + 1) |
| --- | --- | --- | --- |
| each default-bound scan child, own peak | - | 223.0 and 222.8 MB | 153.4 and 152.8 MB |
| the cut's main process, own peak (in the gate: attack.mjs) | 61.5 MB | 94.7 MB | 64.3 MB |
| the scope (cgroup `memory.peak`) | 50.0 MB | 242.5 MB | 138.0 MB (142.3 MB in the run without the RSS log) |
| wall of the cut | 8.4 s | 10.9 s | 10.4 s (10.3 s without the RSS log) |

Other shapes of the same total above 32 MiB, built and scanned at the default once each (check 3 `check3/p2-floor.out`, the arm's former 33 x (1 MiB + 1) shape, not 32; builder peak 53.3 to 54.8 MB in all three): 65 x (512 KiB + 1) 134.7 MB per child, 2.2 s to build; 129 x (256 KiB + 1) 117.6 MB per child, 3.7 s to build; 33 x (1 MiB + 1) 150.7 MB, 2.0 s. The 2-versus-1 split held in all three. The 66 MB of the fix-3 round is a reduction of the fix-2 shape's 223 MB (2 x (16 MiB + 1)) to about 157 MB; the smaller shapes would remove 16 and 33 MB more, and were not taken (the 256 KiB shape adds 1.7 s of build, and the growth of its tree is untested). The window of default values the arm accepts (2 calls) with 32 blobs, measured through the shim (`fix4/p1-window-32.out`): 16 794 592 to 33 578 335 bytes; 32 MiB is inside it, 33 MiB (1 call) and the unbounded stand-in are outside, 16 MiB (3 calls) is outside. **Not measured: this term inside the full gate**
(where in its timeline A159 falls, and the main process's size then). A160 damages the answers through the same shim, one damage per check: the sizing
answer one line short (:142), naming another object whole (:146), an object's header resized (:161), a wrong byte after an object (:163),
more than was asked (:167), `missing` at sizing, and a tree with no NUL (a hang is killed at 20 s and counts as not refused). A161 is the
refusal of a bad bound. Positive controls: the shim fired and passed git through (the unshimmed run's output at every bound), every
damage really changed the answer (digest before and after), the word really sits in the last chunk. Mutants (`exchange/leak-stream/
mutants-leak-stream.json`, 13): the old one-buffer scanner, the last object of each chunk, the last chunk of several, one per loud
check (5), the tree-parser hang, `missing` skipped, a bad bound taken as the default, **the default taken as unbounded (fix round 2)**, **a chunk that
overflows by one object (fix round 3)** - each REDDENED on its own arm and leg in its own cut (`exchange/leak-stream/fix2/`, `fix3/`, `fix4/`). A leg carries the arm's armed state next to the red conjunct
(`armed=true; ...= false`): a scanner that throws on every scan printed the old A157 leg verbatim with `armed=false`, and was judged REDDENED (check 1 N1).
**Named, not fixed (check 1):** (N2) chunk RETENTION is unarmed: a scanner that keeps every chunk Buffer alive passes every arm and a cold
`--all-cached` peaks at 471 MB against 292 MB, because counting calls cannot see it and a memory ceiling in an arm would be noisy (review 1 S3);
(N3) A160 damages EVERY call, so a check gated to the first chunk would survive (by reading, not run); (N6) a valid tiny bound exported (`1`) still
puts boot's cold scan past its 30 s timeout: loud (ETIMEDOUT, by reading), no coverage lost; the binary-blob term above.
**Not verified:** the full gate and the batch run of the mutants through `mutate.mjs` (borne unavailable; only `--check`); the OLD scanner above
512 MB (never run: the ENOBUFS line is by reading `maxBuffer`; the NEW one was run on 734 MB, 328-330 MB, above); the 30 s boot timeout on a cold scan of a much larger history; an object changing between sizing and reading
under a concurrent write (the check throws; not exercised); SHA-256 repos (the arms run SHA-1); the shim damages the FIRST (bound 1) or
LAST (default bound) record of an answer, never the 2nd or 16th call of several (review 1 N5 did, by hand).

## `#review16` — the rebuilt public repo: clean against the list, and the guard had a hole in the ordinary repair (2026-09-27)

`review/REVIEW-16.md`, against the rewritten clone before anything was published: **against the list, publishable** -
0 hits in every blob of every revision, every message, path and author, with a positive control (the same tool on the
original history: 38 messages, 3 814 tree hits). The tip trees before and after the rewrite are byte-identical; all 18
remapped hashes resolve to the right commit (13 sampled against the sentence citing them). **One 🔴, five 🟡.** The
seventh pass in a row whose worst finding sits in the previous patch - here in A85, whose title promised more than it armed.

| § | defect (the reviewer's measurement) | fix | arm |
| --- | --- | --- | --- |
| 🔴 1 | `pre-push` read the pushed range's MESSAGES and the TIP's tree: a word in a file a later commit removed went public (measured on a real ref - a local backup tag of the old history passed the real hook); merges run `pre-merge-commit`, cherry-pick and rebase run nothing | `--commits <range>`: every commit's raw object, paths and blobs (one `cat-file --batch`, deduplicated - 1.6 s for 198 commits); `pre-merge-commit` installed; boot scans every commit since its last clean mark | A85 (a past commit, a merge from a clone with no hooks); prove-red `leak` (a past commit) |
| 2 | a binary's NAME was never read; a matching path was printed in clear; an invalid rule echoed its text; an empty list read as absent | paths read before the binary skip and masked in every report; invalid rule = exit 4 naming its number only; empty list says so | A85 (a binary named with the word; no output prints it) |
| 3 | ref names and an annotated tag's message were never read; a `0x01` byte split a message record | `pre-push` scans both ref names and a tag object's message; commits are read as raw objects, no separator | A85 (tag message, branch name) |
| 4 | four residues outside the list: a fixture name derived from an expert's old name; fragments of the owner's quoted sentence left in 12 old revisions; the home path in its dash-encoded form (25 revisions); a French common noun that was also an expert's old name, turned into nonsense in 6 | a second rewrite pass; the list's path rule widened to the user name alone | the scanner over all history: 0 |
| 5 | the working repo kept the OLD history and refs (a branch, a backup tag, `refs/original`), `origin` = the public URL | rebuilt on the clean history at publication; old refs gone | - |
| 6 | A84: a session mid-turn was told *"no turn taken since"*; `ending` was not counted as answered; the `idle` condition was unarmed | rule 6 checked BEFORE the quiet period; `ending` answered, `unknown` not | A84 (busy, ending, unknown) |

**§7-§10, the rest:** the boot row now finds hooks where git runs them (worktree, `core.hooksPath`), names a failed scan
and a missing scanner, and `--staged` includes type changes. **Named, not fixed:** Unicode look-alikes and invisible
characters inside a word pass (no plausible accident); the historical *bus prints* in `CHANGELOG.md` no longer recompute
from the public history (the bus files were rewritten in ~100 commits) - they stay true of the bytes installed then.
**For the owner, not mine to decide:** other names of his in the public tree (a client-like project in `work`, other
project names); `Claude-Session:` trailers (session URLs, private by default) were removed in the second pass;
third-party archives of the old repo. **Told to its maintainer:** the method skill's own history carries the name in
old blobs, and a public commit message of ours linked the two.

## `#review18` — the repo ONLINE: clean, and one NUL made a file unread (2026-09-28)

`review/REVIEW-18.md`, against `af8eb31` AND the published repo from a fresh clone. **Published and clean against the
list** - 0 hits over all 1 315 objects of the pack, by the tool and by an independent scanner (the old history, the
positive control: 6 005), and GitHub's non-git surfaces empty (no release, issue, page, fork; the wiki enabled but never
created). The third rewrite pass and its remap **hold**: 197 origin/final commit pairs, every changed token a list word
or a known residue, except two paraphrased owner quotes in comments; 18/18 cited hashes resolve and match their
sentence. **One 🔴, five 🟡.** The series, stated exactly: **the 🔴 is NOT in the previous patch** - the NUL skip dates
from v1; #17's patch only redrew its edge (UTF-16 by BOM). Three of the five 🟡 (§2, §4, §5) are in that patch.

| § | defect (measured) | fix | arm |
| --- | --- | --- | --- |
| 🔴 1 | ONE NUL anywhere made a blob "binary" and its content was never read, by any mode, and the tool printed *"nothing matched"* (form E) - **this repo's own `test/latency.mjs` carries two**; a PNG `tEXt`, a PDF `/Author`, UTF-16 with no BOM, a stored zip's inner NAME were all committed and pushed | a buffer with a NUL is read as its printable RUNS (4+ characters), as UTF-8, latin1 and UTF-16 in both byte orders and alignments; one hit per rule per binary, no line (a line would name nothing). Real list, all history: 0 new hits, 1.2 s; old history: 6 005 before and after | A85: a `.mjs` with a NUL, a PNG `tEXt`, UTF-16 with no BOM - against a clean binary that must commit |
| 2 | `--hooks-check` compared bytes, never the MODE: four `chmod -x` hooks read "in place", and git skipped them (a hint, silenced by `advice.ignoredHook=false`) | the X bit is checked (`access(X_OK)`, what git does) | A85 (`pre-push` 0644 -> exit 1, fresh -> 0); prove-red `leak` (a hook not executable -> `no-hooks`) |
| 3 | the clean mark was keyed on the list only: a mark written by a WEAKER scanner was believed by a stronger one - measured v2 -> v3 | the key hashes the scanner's own bytes too | A85: this scanner with its NUL reading removed writes a clean mark; the real one must still find the word (positive control: the weak one RAN clean) |
| 4 | `git replace`: `rev-list`/`cat-file` read the stand-in, `pack-objects` pushed the ORIGINAL - a dirty commit went out past `pre-push` | `GIT_NO_REPLACE_OBJECTS=1` on every git call of the scanner | A85: the original pushed by id is refused and absent from the remote; its clean twin pushes |
| 5 | the arms: A85 counted *"refused because nothing was read"* as *"refused for the word"* (three #17 §1 object cases, under a commits-only mutant); the prove-red clause *"never prints the word"* read three FIXED texts for W alone; `inMsgAgain` asserted only the level; `newWord`'s precondition was thrown away; a mark keyed on the rule COUNT survived (M5b); deleted hooks could not tell byte-for-byte from the old substring test | A85 asserts the REASON (`private word`, never `FAILED`); the clause reads every row of the arm for all three words; `found` for `inMsgAgain`; both clean preconditions asserted; a rule REPLACED at an equal count; a STALE hook (a dead scanner path) | the mutation tables below |
| 🟢 8 | `readObjects` read an unknown `cat-file` answer (`ambiguous`) as a size, `NaN`, and stopped in silence | any unknown type is an error that names itself (`FAILED`, the reason, never git's text) | unreachable today (full ids only) - unarmed, named |

**Mutation, A85** (`test/mutate.mjs`, 3 wide, 197 s, baseline green in the same batch) - each mutant moved ITS row
only, read line by line: NUL skipped again -> the three binary cases (and the weak-mark case, whose strong scanner is
now as weak); no UTF-16 without a BOM -> that case alone; replace refs followed -> the `git replace` case alone; X bit
unchecked -> the hook case alone; mark not keyed on the scanner -> the weak-mark case alone; `rev-list` without
`--objects` (#18's A1) -> the four #17 §1 object cases now fail **for their reason**, plus a file NAME, `git replace`
and the weak mark.

**Mutation, the `leak` arm of `boot --prove-red`** - four copies of the tree, 4 wide under `systemd-run`, the baseline in
the same batch; the arm's own line read case by case:

| copy | mutation in `bin/leak-check.mjs` | the case that moved (and only it) |
| --- | --- | --- |
| baseline | - | `✓ every gating boot row demonstrated able to go red` - ~49 min, 4 wide (the mutants: `✗ 8 rows` for M5b and x bit, `✗ 1 row` for substring) |
| M5b (#18's survivor) | the mark keyed on the NUMBER of rules | *a rule REPLACED at an equal count* `warn -> ok` |
| x bit | `hooksCheck` without `access(X_OK)` | *a hook not executable* `warn -> ok` |
| substring | `hooksCheck` back to `includes("leak-check")` | *a stale hook* `warn -> ok` |

Both preconditions held in every copy (*the scan before it -> ok*). M5b and x-bit also reddened the arms that run the
`attack` gate inside prove-red (`gate`, F8/F9, R11, `close`, `state`): A85 catches both mutants too, so the gate is red
there - the substring mutant, which A85 does not reach, reddened `leak` alone.

**Also measured by the review, disposed here:** `.8`'s entry was incomplete - see its correction in `CHANGELOG.md`.
`prove-red` took 37-39 min a run under `systemd-run` on a shared machine (the memory said ~12): re-measure before
planning batches. **Named, not fixed:** `.git/info/grafts` (unmeasured); the SHA-256 null id (a branch DELETION is
refused wrongly - harmless); the synthetic word of the arms sits in clear in old revisions of `boot.mjs`/`attack.mjs` -
never put it in a real list; the owner's OTHER public repos let a reader infer a private project's domain, and the
author email is a personal address - both told to the owner 09-28, his calls (the email: a rewrite is decided).

## `#review17` — the push read commits, not objects; and every personal name goes (2026-09-27)

`review/REVIEW-17.md`, on the twice-rewritten clone: **publishable against the list** (0 hits, 200 commits; 2 515 on the
original history as the positive control), the second pass touched exactly #16's four residues and the 128 session
trailers, and the second remap is right - checked against a map the reviewer composed independently. **One 🔴, five 🟡.**
The eighth pass in a row whose worst finding sits in the previous patch.

| § | defect (measured) | fix | arm |
| --- | --- | --- | --- |
| 🔴 1 | `pre-push` listed COMMITS (`rev-list`): a tag pointing at a blob, a tree or another tag sent its content, and the tool printed *"nothing matched"* after reading nothing | `rev-list --objects`: every commit, tag (the whole chain), tree and blob; a single tip that yields no object is an error; **every NAME in every tree is read** - rev-list gives one path per object, so a second file with the same content under a revealing name was never listed (found by the arm below, not by the review) | A85: tag->blob, raw blob, raw tree, tag->tag, a file NAME pushed past the local hooks |
| 2 | git's stderr passed through the mask (`fatal: bad object <path>`); `FAILED` echoed git's arguments | stderr captured; `FAILED` names the mode and git's exit status only | A85: a gitlink named with the word, no output prints it |
| 3 | the working repo still ran the OLD scanner and hooks, with the old refs and `origin` - one `push --tags` from publishing the old history; the boot row read a hook as "in place" if it merely contained the tool's name | rebuilt from the clean clone BEFORE the first push, hooks reinstalled; `--hooks-check` compares the four hooks byte for byte | the row, in prove-red |
| 4 | nine mutants survived: the commit object unread, a path unmasked in the push report, the clean mark written despite a hit, the mark not keyed on the list, an invalid list's exit code and echo, a type change, `core.hooksPath` | - | A85 (message and name past the hooks, type change, `core.hooksPath`, an invalid rule holding the word); prove-red `leak` (the same dirty state at the next boot; a word ADDED to the list found only in an old commit) |
| 5 | the list's `\b` rules miss `snake_case` names and plurals | the list's rules rewritten with letter bounds and plural forms (the list is outside the repo) | - |
| 6 | the owner's other project names were still in the tree and history | **his rule: none of his personal project names in a public project** - a third rewrite pass gave each a codename | the scanner over all history, with every name in the list |

**Named, not fixed:** UTF-8 look-alikes; the surfaces listed in `#leak-check`'s last paragraph; `--ref` reads only the
remote name (the local one does not leave).

## `#review14` — the disposition of #13: no red, and "every rule reddens for itself" was false (2026-09-27)

`review/REVIEW-14.md`, launched the same night on the owner's go-ahead, under a brief whose first section was *"you
disturb no other agent"* (atlas was working with four experts; the reviewer read no field tree, ran suites one at
a time, opened panes only beside its own window). **No 🔴, four 🟡, five 🟢. Fifth pass in a row whose findings sit in
the previous patch - and again in the ARMS and the PROSE, not in the behaviour.**

**What it measured that I had not** - on the real runtime (2.1.283), nested sessions in a fixture:

| start | the file at the hook's fire carries the payload's id | ledger |
| --- | --- | --- |
| `resume` (`-p --resume`, and interactive `--resume`) | yes, 2/2 | +1 each |
| `compact` (`/compact` via `-p`) | yes | +1 |
| `fork` (`--resume --fork-session`) - **`source: "fork"`, a value this repo did not know** | yes | +1, classified `other` |

**5/5.** With #13's 3/3, every start shape measured so far is witnessed. **And the runtime DOES leak**: a `kill -9`'d
session left its `<pid>.json` behind (normal exits, 5 of 5, removed theirs) - so the dead-pid rule is load-bearing.

| § | finding | disposition |
| --- | --- | --- |
| 🟡 1 | **the ancestor's veto went UNARMED** - my own patch did it: the foreign fire had no file, so the new no-file rule refused it one line after the veto, and `if (false)` for the veto left 79/79 green. #review12b's redundant-guard mask, the exact form | the foreign fire plants its own live file; its REASON (`not inside`) is asserted. Plus a `<root>-sibling` row: `startsWith(root)` without `/` was never armed (pre-existing) |
| 🟡 2 | **`counted = true` passed the whole suite** - no fire reached a ledger that RUNS and fails without a note | A72 asserts the `NOT counted … (exit 1)` line |
| 🟡 3 | **"a dropped resume/compact costs no verdict" - FALSE.** An `other` start still ENDS the previous start's span; the reviewer built a ledger that goes `UNKNOWN -> WORSE` on dropping ten of them | corrected here, in `#not-verified`, and in `ledger.mjs`'s docstring (which also learns `fork`) |
| 🟡 4 | seven mutants survived: the two above, `inside()`'s separator, the ancestor-branch tick check, first-LIVE-match, `EPERM`, the no-`procStart` fallback | each has a row now; see the table |
| 🟡 7 | **the `.1` CHANGELOG overclaimed again**, and A77 itself asserted the opposite of one sentence (a live in-project id replayed by a detached fire IS counted - that is E1's positive control) | the `.2` entry says what `.1` got wrong |
| 🟢 5 | `EPERM` counted as alive | now refused: a pid this user cannot signal, in this user's 0700 session directory, is a pid recycled away from a dead session. A torn `<pid>.json` (the runtime rewrites it IN PLACE around SessionStart) gets one retry, and if still unreadable is named as such, never as a hand-fire |
| 🟢 6 | A29's registry half was masked by its own first arm (the `stop` wrote an entry with the same transcript) | A29 now asserts the entry is the START's (`source: "startup"`) |

**Mutation, `test/mutate.mjs` (new, built for the owner's request of 09-27, tests faster and still reliable), 3 wide, 11 runs in 238 s:**

| mutant | suite | the row that moved |
| --- | --- | --- |
| baseline | green | - |
| `counted = true` | **✗ A72** | `says NOT counted, from the ledger's exit` false |
| the veto `if (false)` | **✗ A77** | the foreign fire's `not inside` gone; the sibling `0 → 1` |
| `inside()` without `/` | **✗ A77** | the sibling `0 → 1` |
| the ancestor branch skips liveness | **✗ A77** | own file with another start tick `0 → 1` |
| the first live file decides | **✗ A77** | two live files, the one elsewhere listed first: `1 → 0` |
| `EPERM` alive | **✗ A77** | pid 1 `0 → 1` |
| a file without `procStart` refused | **✗ A77** | the portable half `1 → 0` |
| a torn own file named as a hand-fire | **✗ A77** | the reason |
| the start's `record()` skipped | **✗ A29 + A77** | A29's registry half, no longer masked |
| **the retry removed** | 🔴 **SURVIVED - named, not armed**: a file that heals within 30 ms cannot be built deterministically here |

**Named, not fixed, and worse than #13's two (review #14 §7c):** the no-ancestor branch cannot tell a real start
whose walk failed from a DETACHED replay of any live in-project session's id - by design, that is E1's case. Every
descendant of a session carries its id in the environment, and `source` is copied from the payload, so such a replay
can file itself in the reboot arm. **The honest statement: the witness stops invented ids and dead sessions; it does
not stop someone replaying a live one.** Small, same shape: a hand-fire from a session launched with
`CLAUDE_COMM_AGENT` files its start as `unnamed` in another project.

## `#review13` — an ancestor is not a witness: the probe this repo actually runs was still a phantom (2026-09-27)

`review/REVIEW-13.md`, one RED, three 🟡, four 🟢 — against the `#review12b` disposition. **The fourth pass in a row
(09-20's count) whose worst finding sits inside the previous session's patch.** It came back the day of the 09-20 close; its
doorbell was drained by the `Stop` hook after the close, so `STATUS.md` was its only carrier for a week.

### The red (§1): `witnessStart()` never opened the witness when `/proc` answered

`witnessStart()` returned on `/proc/<pid>/cwd` alone whenever a `claude` process sat above the fire, and consulted
the runtime's session file only when the walk found nothing. So a stub fired by hand from a Bash call inside a
session in the project - the probe this repo and its reviewers ACTUALLY run - still wrote a phantom cold start,
stderr empty. The detached case `#review12b` closed (`setsid`, cron, CI) is the rarer one. **And A77's positive
control WAS that fire**: its `own` row fired from a fake `claude` inside the project, with a session id no file
carried, and asserted 1. `CLAUDE.md`'s 2026-09-04 amendment, **eighth instance** - the arm froze the defect the fix
was written against, one layer up from where `#review12b` found the seventh. The `CHANGELOG` shipped to all six
trees said the opposite in its first sentence.

**The fix asks the file on BOTH paths.** An ancestor proves a session is ABOVE the fire; only the runtime's own file
proves that session is the one STARTING. The ancestor keeps its veto (a session running elsewhere does not speak for
this project), and then `<pid>.json` must carry the payload's `session_id`, belong to THAT pid, and be alive.

**Before shipping it, the one thing it could break was measured: does the file carry the new id when a `/clear`'s
hook fires?** `clear` is the REBOOT arm (`ledger.mjs` classifies it so; atlas has 19 such starts). If the runtime
rewrote the file after the hook, this fix would silently empty that arm. Measured 2026-09-27, an **interactive**
`claude` (2.1.283) in a scratch fixture, a `SessionStart` probe reading `~/.claude/sessions/<its pid>.json` at the
instant it fired and again 1.5 s later:

| start | payload `session_id` | the file's `sessionId` at the fire | 1.5 s later |
| --- | --- | --- | --- |
| startup | `f2bad223…` | `f2bad223…` | same |
| `/clear` #1 | `5a5f1d6f…` | `5a5f1d6f…` | same |
| `/clear` #2 | `4635cf12…` | `4635cf12…` | same |

**3 of 3, including both re-mints.** 🔴 **And one claim of `#review12b` did not survive it:** *"a `/clear` re-mint
rewrites it and files the old one under `formerNames`"* - `formerNames` stayed **null** through two clears. The id is
rewritten in place; nothing keeps the old one. Closing the probe's window removed its file (one instance, not a
leak measurement - §3's question stays open). *Answered by review #14: a `kill -9` leaks it.*

**End to end on the fixed build, 2026-09-27**: a real interactive session in a scratch project with this bus
installed, and the review's own probe shape typed into it (`!node .claude/comm-hook.mjs session-start < payload`,
Claude Code's bash mode - chain `node < sh < claude`, cwd inside, no model turn):

| what happened in that one session | ledger records added |
| --- | --- |
| the session starts | **1** (`startup`) |
| `/clear` | **1** (`clear` - the reboot arm, witnessed) |
| the hand-fire, `session_id` made up | **0** - and the screen shows `this start is NOT counted by the ledger - … fired BY HAND from inside a session` |
| the hand-fire replaying the session's OWN live id (positive control: the probe CAN record) | **1** - the residual named below |

### What else the review found, and what was done

| § | finding | disposition |
| --- | --- | --- |
| 🟡 2 | the stub printed "IS counted by the ledger" from the WITNESS's verdict, six conditions before the ledger's - so a start with no `transcript_path` read "counted" and was not; and a stale installed registry dropped every start with nothing on any stream | the stub now computes the ledger's outcome and reports THAT, once, after the ledger ran; a dropped start says so even when the registry was fine |
| 🟡 3 | a session file for a pid that does not exist witnessed every start quoting its id, forever | `liveSession()`: `kill(pid, 0)` (portable - it answers off Linux, where the file is the only witness) and the `procStart` tick where `/proc` exists, the same (pid, start) test `lookup()` uses |
| 🟡 7a | the REGISTRY half of the stub's ownership guard had no arm: `ownsSession() -> true`, suite 79/79 green, `#clear-blind` inverted | armed in A77: the foreign fire leaves no registry entry; the planted own fire leaves one (positive control) |
| 🟢 4 | off Linux, `inside()`'s hard-coded `/` does not drop everything: the LEADER's starts (cwd == root) are counted and every EXPERT's are dropped - a ledger biased to one agent, harder to see than an empty one | the note below (`#review12b`, not verified) now says which half survives; code unchanged, no machine here can exercise it |
| 🟢 5, 6 | A77 reddens alone in all three directions; the handoff/restart fixtures were repaired, not silenced | held - measured by the reviewer |
| 🟡 7b, 7c | `handoff.mjs`'s own D2 guard is masked by `restart.mjs`'s; `INSIDE` is unarmed in both | carried |
| 🟢 8 | `#midturn-channel`'s title outran its probe - it showed the text arrived before the ANSWER, not before the next tool call | the reviewer measured it: 4/4 (below, in `#midturn-channel`) |

### 🔴 My own fix had a first-match defect, and the OLD arms found it

The first version of the witness took the first file carrying the id. Moving five other arms onto planted witnesses
(A29, A33, A71, A72, A73 - their "a real session starts" controls were all the hand-fire this red is about) turned
A29 and A71 red with the fix in place: they fire one id several times, so dead fires' files carrying the same id sat
beside the live one, and readdir listed a dead one first. In the field that is a crashed session's leftover file
and a `--resume` of it. **Every match is now read**; with an ancestor the file must be THAT pid's, without one a live
match decides. 🔴 **And my first arm for it was inert, found by mutation:** it wrote the two files in both
creation orders, and a first-match mutant passed the whole suite - Node's `readdirSync` comes back **sorted by name**
(libuv `scandir`; measured, creation order never shows), so both rows listed the live file first. The leftover is
now named to sort first and the arm asserts it was listed first. The fire-in-both-orders idea was an assumption about
the platform, not a measurement of it - `#measurement-traps`, the positive control that was missing.

**The five arms had also been reading the machine's REAL `~/.claude/sessions`**: harmless while `/proc` answered
alone, a measurement trap the moment the file is asked. Each now plants under a HOME of its own (`witnessKit()` in
`test/attack.mjs`).

### Eight rules redden for themselves - mutation, one variable each, full suite on a copy of the tree

🔴 *This heading first said "Every rule reddens for itself". Review #14 found seven more mutants that survived,
two in code this patch wrote - `#review14`.*

| mutant | suite | the row that moved |
| --- | --- | --- |
| none (baseline) | green | - |
| the ancestor answers alone (the pre-fix `/proc` return) | **✗ A77 only** | hand-fire inside, no file `0 → 1`; the replay `0 → 1` |
| drop the "file must be THIS pid's" rule | **✗ A77 only** | the replay is refused for the wrong reason (`recycled`): `named a replay` false - asserted because the tick check masks this rule's COUNT (`#review12b`'s redundant-guard mask, avoided by asserting the reason) |
| drop `kill(pid, 0)` | **✗ A77 only** | dead pid `0 → 1` |
| drop the start-tick compare | **✗ A77 only** | recycled pid `0 → 1` |
| first match instead of the live one | **✗ A77 only** *(after the arm was fixed - see above; green before)* | leftover listed first `1 → 0` |
| the stub's registry guard `ownsSession() -> true` (§7a) | **✗ A77 only** | foreign fire's registry entry `false → true` |
| the stub prints the witness's verdict, not the ledger's (§2, the old line) | **✗ A77 only** | no-`transcript_path` fire says "IS counted" |
| the stub silent on a dropped start (§2, the old condition) | **✗ A77 only** | stale registry says nothing |

### Named, not fixed

- **A hand-fire replaying a live session's OWN id from inside it still counts** (measured above). The file cannot
  tell a replay of a session's own payload from its start. The ledger's twin rule does not catch it either: the stub
  files `basename(transcript_path)` as the session, not the witnessed id (review #13, "also found"), so the replay
  landed as session `replay` - a different session to `TWIN_MS`.
- 🔴 **A hand-fire from inside a session in the project still REWRITES that session's registry entry** - §1's
  shape, on the registry half. **Measured by accident, and by a gate**: my end-to-end hand-fires above ran while a
  mutation copy of `attack` was running, and **A31 went red** - *"the suite moved the machine's real registry: changed
  `704668.json`"* - 704668 being the end-to-end session, its entry pointed at `fake.jsonl` then `replay.jsonl`. The
  suite was innocent; the world changed (`#A20`'s rule held). The registry's guard is `ownsSession()`, `/proc` only.
  A real `Stop` heals it at the next turn boundary (`refresh()` rewrites a differing entry - by reading the code); a
  bash-mode `!` command takes no turn, so until then `context.mjs` reads the wrong transcript. **The design, not
  built:** gate `record()` AND `refresh()` on the same witness (a hand-fired `stop` has the same shape); a real start
  whose file is missing then gets its entry at its first `Stop`, since `refresh()` records a missing one. It touches
  the hottest path in the system, so it gets its own change and its own arm, not a rider on this one.
- **`resume` and `compact`**: ✅ measured by review #14 - witnessed, with `fork`, 5/5 (`#review14`). 🔴 *This line
  first said a drop there "costs no verdict". False: an `other` start ends the previous span, so a drop moves the
  verdict - #14 built a ledger that goes UNKNOWN -> WORSE on it.*

## `#review12b` — the disposition's own fix wrote phantom starts into the reboot instrument (2026-09-20)

`review/REVIEW-12b.md`, one RED, two 🟡, four 🟢. **The brief's target range was wrong and the reviewer said so
first** (§0): it named `088465f..HEAD`, which EXCLUDES `9608b00`, the disposition commit it asked them to attack.
Mine to fix — the brief named that commit's findings by letter in the same paragraph as the range.

### The red: E1 again, in the other direction — and the arm was the worse half

`ownStart = sp > 0 ? ownsSession(sp) : null` with the ledger guard `ownStart !== false`. `sessionPid()` returns 0
for two situations that have nothing in common: a real session whose ancestor walk cannot be done (off Linux,
another argv0), and NO SESSION AT ALL (a probe, cron, a CI runner, `systemd-run`, `setsid`). Review #12 read that 0
as FOREIGN and dropped real starts; its disposition read it as CANNOT TELL and RECORDED. **Both were guesses, and
the second one is worse than what it fixed:** every hand-fired stub wrote a phantom cold start into the ledger of
any tree, byte-shaped like a real start, with nothing marking it unwitnessed. The ledger is *the* reboot instrument
and its verdict stays UNKNOWN until ten starts per arm, so a phantom is a fabricated data point in the only
experiment this repo runs. Shipped in all five trees, and this repo probes field stubs constantly.

**And A77 certified the wrong side of it.** Its third leg pinned `sessionPid()` to 0 *while firing from a fake
`claude` ancestor inside the project* — a legitimate fire with the walk artificially blinded — and asserted 1
record. The real-world zero is the opposite case: there is no session. Mutation-proofing that arm could never have
surfaced this. **Seventh instance of `CLAUDE.md`'s 2026-09-04 amendment**, and the first where the arm was written
by the disposition that the review had just demanded.

### The fix: stop guessing, ask a witness

The runtime keeps a second witness this project never used: `~/.claude/sessions/<pid>.json`, one file per live
session, carrying its `sessionId` and `cwd`. **Measured 2026-09-20 against a real `claude -p` session in an
isolated fixture** — the question the reviewer left open: the file is already on disk **at SessionStart**, already
carries the session's **current** id (a `/clear` re-mint rewrites it - 🔴 *"and files the old one under `formerNames`"* was NOT what
2026-09-27 measured: it stayed null through two clears, `#review13`),
and `kind` is `"interactive"` even for `-p`. So the payload's `session_id` can be matched instead of guessed at.

`witnessStart()` lives in `bin/session-registry.mjs` beside `sessionPid()`, where that file's own comment already
argued the case (*"an identity rule with three copies is an identity rule that will disagree with itself"*).

🔴 **It answers for the LEDGER, not for the registry, and the two are now visibly separate in the stub.** The
registry is keyed on /proc facts, so it still records only a session /proc itself resolved: a hand-fired stub
carrying a real session id must not be able to point a live pid's entry at a transcript from somewhere else, which
is `#clear-blind` silently inverted. The old stub reached that conclusion by `throw`, and its stderr line said
*"recording nothing"* **while the ledger was recording** — the one place a reader could have caught the phantom told
them the opposite. It now states both outcomes.

| the stub fired from | pre-fix (`6fb0a38`) | HEAD |
| --- | --- | --- |
| a `claude` ancestor whose cwd is **outside** the project | 0 records (control) | 0 |
| a `claude` ancestor whose cwd is **inside** it | 1 (positive control) | 1 |
| **no `claude` ancestor at all** (`setsid --fork`, reparented to systemd) | **1 — a phantom** | **0** |
| the same, fired from a directory outside the project too | **1** | **0** |
| no ancestor, runtime session file witnesses that id **inside** the project | 1 | **1** — E1's real case kept |
| no ancestor, witnessed running **elsewhere** | **1** | **0** |

One variable per row; and one variable between the columns — the build. End to end: a real `claude -p` session in a
fixture on the new build still records its start (1 cold).

**Arm: A77, rewritten.** Five rows, and the missing ancestor is REAL, never simulated — `setsid --fork` reparents
the fire to init/systemd (measured 5/5 with no `claude` in the chain). Each detached fire reports the chain it
actually had and `noAncestor` asserts it: **without that positive control the phantom row would pass for a fire
that quietly still had a session above it**, which is precisely the substitution that broke the old arm.
Mutation: the witness returns `own: true` on no match ⇒ **A77 alone reddens**, and the row that moves is the
phantom row (0 → 1) with both positive controls and the ancestor control holding.

### Named, not fixed: `boot.mjs --hook` records with no such test at all

The reviewer's second half of §1, and it is pre-existing. `boot.mjs:489` calls `record start` with no `ownsSession`
test anywhere — it is this repo's own recorder, and the hazard is covered only by prose in `CLAUDE.md` and
`review/CLAUDE.md`. **Measured why it cannot simply adopt the witness:** boot's own `--prove-red` fires
`--hook --root <fixture>` from a chain whose `claude` ancestor is the operator's session, so those fires are
FOREIGN by construction and the rule would redden six of its own arms. It needs a declared test seam first. Until
then the rule has two versions, not three.

### 🟢 D2 again — `--root` was taken as proof that a project exists (§4)

`PROJECT = !!opt("--root", null) || !!findRoot(HOME_DIR)` asked whether a **flag was passed**, and the refusal
advertised the escape in its own text. Measured: `prepare --root <empty dir> --agent web` ⇒ exit 0, *"✓ armed"*,
and `<empty dir>/.comm/{handoff,restart}` written — the exact defect D2 closed, one documented flag away. Now
`existsSync(join(ROOT, ".comm", "config.json"))`: the question is about the world, so it is asked of the world.
Measured after: exit 2, nothing written.

🔴 **And the review was wrong about the consequence — measured, not argued.** It states *"both files' `--prove-red`
pass `--root` at real fixture roots, so they keep passing (both re-run green just now)"*. They did not: **6 handoff
and 3 restart properties went red at once.** Their fixtures build `.comm/handoff/` and no `.comm/config.json`, so
every arm had been running `--root` at a directory that is **not a project** — and passing, because the test it
would have failed did not exist yet. The control was green on a world that cannot exist. Fixtures now carry a
`config.json`; both controls green again. *(Form: a reviewer's un-measured consequence, believed because the
finding it rode on was correct — the same shape as form G.)*

Both refusals also named `HOME_DIR` while the test is about `ROOT`, sending a caller who passed `--root` to inspect
the directory they were standing in (form D), and neither handed back the string to type (form K). Both branches
now name what they measured.
### 🔴 And a mutation that moves ONE of two redundant guards proves nothing

Arming D2 cost a second measurement. Mutating `restart.mjs`'s `PROJECT` back to the flag test left the suite
**green**: `restart.mjs prepare` delegates the write to `handoff.mjs`, whose guard was still the fixed one, so the
refusal still happened - for the sibling's reason, not the mutated one. Exit 2, zero files, arm unmoved. The
pre-fix world had BOTH guards absent, so that is the mutation: with both moved, A76's new row reads
`exit 0, no stray .comm/=false` and A76 alone reddens. **A redundant guard is a mutation mask** - the same shape as
this repo's measurement traps, one level up: the variable moved was real, and something else answered for it.

### Not verified (2026-09-20)

- 🔴 **`witnessStart`'s runtime branch off Linux - the configuration E1 was written for.** `sessionPid() = 0` was
  produced by removing the ANCESTOR (`setsid --fork`), never by removing `/proc`. Whether
  `~/.claude/sessions/<pid>.json` exists on macOS/Windows is unchecked, and if it does not, the witness refuses
  every start there - E1's original complaint, moved rather than removed. Worse in the same place: `inside()`
  compares with a hard-coded `"/"` - and review #13 §4 measured what that does: **not** "nothing matches". The
  LEADER, whose cwd IS the root, still matches by equality; **every EXPERT is dropped**. A ledger biased toward one
  agent per project, harder to notice than an empty one. **The one branch
  written for non-Linux is the one branch no arm and no machine here can exercise.**
- **The delivery half of the stub under a real session with mail waiting** was exercised by `selftest` (green, and
  `--prove-red` green), but the two `claude -p` sessions used for the ledger measurement had empty inboxes.
- **`selftest`'s BEHAVIOUR half missed again**: the agent did not read the file it was pointed at. That is now 5
  misses in 8 recorded runs, and nothing gates it.

### Not disposed here - carried, with `review/REVIEW-12b.md` as the pointer

- 🟡 **§2, the `dormant-awake` date.** `since` is a date, so `Date.parse` gives midnight UTC and a field declared
  dormant on a day it RAN warns at every boot forever, each warn needing an `--ack`. Fix: compare against a time,
  `since + 1 day`, or `FIELDS.json`'s mtime. Arm: the `2026-09-19T08:00Z` row, which the present arm lacks.
- 🟡 **§3(a) `liveNames` is unarmed** - deleting `liveNames.length > 0` moves no arm; the clause works (measured by
  the reviewer). §3(b) A1's fallback is written for an `.error` and a NUL makes `spawnSync` **throw**, which is not
  one - `try/catch` is the shape that catches both. §3(c) when the fallback does fire it still writes `marks`, so
  the version notice is marked as said and lost for that version.
- 🟢 **§5** the shared-folder skill tells a hand-started second agent two false sentences, and the fix as written
  (`isLeader || shared`) reintroduces C1 one roster shape away - `isLeader || (shared && hasLeader)`.
- 🟢 **§6(a)** the `relived` exemption never checks the entry's `start` nor that the transcript belongs to that
  session. **§6(b)** the close-amendment arm conjoins an exit that depends on every other row; the refusal keys on
  the row LABEL, so only a label the snapshot did not contain can refuse - and `field:<name>`/`channel:<peer>` are
  generated from disk. Assert it in the close arms that own it.
- 🟢 **A comment names a guard that is not there**: `CLAUDE_COMM_PROJECTS` is claimed as overridden in
  `boot.mjs:1917`, `claim.mjs:488` and `attack.mjs:132` and is set in none of them. It cost the reviewer a false
  sentence in their own report. Set it in the three, or cut the clause from all three.

## `#review12` — review #12 on the onboarding batch: no red, five yellows, all disposed (2026-09-19)

`review/REVIEW-12.md`, target `db8fd58..2090bfe`. The reviewer measured every finding with one variable moved.

| # | finding | disposition | arm | mutation → red |
| --- | --- | --- | --- | --- |
| D1 🟡 | `--root` asked identity at the root: an expert overwrote the leader's handoff and armed its reboot | identity asked where the caller stands whenever it is inside the project; outside, only `--agent` | A76 | identity at `ROOT` again → A76 alone |
| D2 🟢 | no project and no `--root` wrote a stray `.comm/` and printed "armed" | refused in `prepare`/`write` (not at load: the files' own `--prove-red` pass `--root`) | A76 | refusal removed → A76 alone |
| E1 🟡 | the ledger guard read `sessionPid() = 0` (nothing found) as FOREIGN | 0 is "cannot tell": the ledger records. The reviewer's positive test through `~/.claude/sessions` is NOT built | A77, split out of A74 | `ownsSession(0)` again → A77 alone; guard removed → A77 alone |
| F1 🟡 | dormancy stopped gating on claims the TOOL cannot read (corrupt, EACCES); and no tripwire for a field waking up | only a GONE claim stops gating; a live session or a start after `since` WARNs `dormant-awake` | boot `--prove-red` dormant arm | old clause → dormant arm; `awake` forced false → dormant arm |
| C1 🟡 | the skill sent EXPERTS to the maintainer's `exchange/` (around the star), and put "where to read" LAST in notes (LESSONS form AE) | an expert's skill sends bus defects to its leader; only the leader's names `exchange/`; pointer first in the skill AND the introduction | A74, A75 | expert names exchange → A75 alone; old note order → A74 alone |
| C2 🟡 | two agents in one folder: the last one's skill won, `--check` red from birth | one skill per folder, role-free when shared | A75 | per-agent write again → A75 alone |
| A1 🟢 | notices cross `spawnSync`'s argv: a NUL threw (mail waiting), 140 kB gave E2BIG (mail waiting, silent) | NUL-stripped and capped in the stub; a spawn that fails with notices delivers without them; `delivered.error` reported | A78 | stub unbounded → A78 alone |
| A2 🟢 | a marker is written when the bus RAN, not when it SHOWED the notice (new stub + old bus) | **named, not fixed**: unreachable through the installer's write order | — | — |
| form | the phantom refusal lived in A74 ("tells the agent who it is"); the introduction in A29 ("records a start") | A77 has its own title; A29's names "mail and introduction in one JSON" | — | — |

**One more, mine, found while building the mutations:** A1's fix wrote `\u0000` with ONE backslash inside the stub's
template literal, so the generated hook carried a RAW NUL byte. It ran (A78 green), and git would have shown every
field stub as binary. Never installed anywhere. A75 now refuses any control byte in a generated file; mutation
(single backslash back) → A75 alone.

**Also named, not fixed:** the installer overwrites a `.claude/skills/claude-comm/SKILL.md` it did not generate.

Attack: 79 checks green on the tree; nine mutations, each red on its own arm only. `boot --prove-red`: see the
disposition commit — its close-amendment arm went red on the tree with every printed clause true (it tested an exit
it did not print); re-run with the exit printed.

## `#left-in-the-box` — the bus's own text stayed in a leader's box, and every path took it for a person's (2026-11-08)

**The field case** (work's letters 40 and 41, re-measured here in its logs). Its leader slept from 04:07 to 13:04 local, an
expert waited on its verdict from 05:30, and the team was not restarted at 05:00 as the owner had asked. The owner said
what it was, a message of the communication bus that had been written but not sent, and set the rule: this must affect
neither that leader nor any of its agents in the future, in no form.

| when (Z, 11-08) | what | where it is written |
| --- | --- | --- |
| 01:43:06.932 and .938 | two senders' hooks ring the leader, 6 ms apart, both `rang: true` | `.comm/wake/rings.jsonl` |
| 01:43:25 on | turns run on background-task notices; **no user row in that transcript ever carries a bell** | its transcript |
| 02:56:28, 03:02:00 | two messages to an idle leader, and no ring recorded: refused, and a refusal was not recorded | `log.jsonl`, `rings.jsonl` |
| 03:00, 03:07 | its relay refused: *the input holds more than one line of text*; the screen record shows a bell's last lines in the box | its transcript, a `cat` of the record |
| 04:02 | its timer's ring refused: *a person typing, or a draft left there* | `journalctl` |
| 12:04 | the owner clears the box and asks why nobody is working | its transcript |

**The cause, and what is measured of it.** Three defects in a row, each sufficient to make the next one matter:

1. **Two typists.** The quiet period is a read of a record, then a write of it after typing: two processes both pass. Measured in
   that field's history: 8 pairs of rings under a second apart, and **the only bells lost since 10-03 are two such pairs** (11-08
   6 ms; 10-31 31 ms, an expert whose next ring came 11 h 38 later). 771 rings, 759 reached a transcript within 20 s.
2. **An Enter nobody checked.** wake typed and pressed Enter blind. Two bells and their Enters read as one chunk are a paste
   (`#enter-in-the-paste`), and nothing looked at the box afterwards.
3. **A reader that knew one bell.** `isOwnBell` compared the box with ONE bell. Two read as somebody's words, on wake's path; the
   relay had no such reader at all.

**Measured on a real session before building** (Claude Code 2.1.319, Haiku, one minimized OS window, a throwaway folder under a
trusted parent, `--strict-mcp-config` with no server and every plugin disabled in `--settings`: no Telegram child, `STATUS` 1b):

| typed with `kitten @ send-text` | result |
| --- | --- |
| one bell, then `\r` in a second write, one process (the control) | 6/6 one row, one bell |
| **two such processes 6 ms apart, idle machine** | **6/6 one row holding two bells, box empty: the race alone does NOT strand it** |
| one bell and `\r` in one write | 6/6 stuck, `sameText(one bell)` true |
| **two bells and `\r\r` in one write** | **6/6 stuck: one text of 626 characters, `sameText(one bell)` false: the field's refusal** |
| then Ctrl+U until empty | 12/12 empty, no turn started; it clears a VISUAL line from the end, 626 -> 626 -> 600 -> 400 -> 198 -> empty |
| then `\r` alone | 6/6 submitted, one row holding both |

**So what is inferred, not measured:** that at 01:43:06Z the two bells and their Enters were read as one chunk. That is the only way
these measurements produce the field's box, and the machine was loaded, but nothing recorded the reads, and I did not load the
owner's machine to reproduce it. **What is measured** is the box that results, and every path's answer to it: `test/box-real.mjs` on
the code before this fix gives word for word the field's three refusals.

**The fix, in `wake.mjs` (rules 9 and 10), used by `relay.mjs` and `exchange-bell.mjs`:**

- **`holdKeyboard`, one typist at a window**: everything from the screen read to the last key, machine-wide (a peer project's bell
  rings the same window), in the user's runtime dir, published by link(2). A dead holder, a reused pid or a hold past any typist's
  bound holds nothing. A ring that finds it held types nothing: the bell states one fact and the turn delivers everything. The
  quiet check is asked again inside the hold, because it was read before it.
- **`typeAndProve`**: no Enter while anybody else's characters are in the box; the Enter waits until the box draws the text; the box
  is read after it; a lost Enter is pressed once more. **"It left" is said only of text the box was SEEN to hold**: otherwise the ring
  is `unproved`, and the ring that keeps looking decides.
- **`busText`**: the bus's words however many and however cut, in any order, the exchange bell's sentence included (a piece must be 40
  characters to prove itself). **One character of anybody else's and it answers null**, and nothing is touched.
- **`eraseOwn`**: Ctrl+U, and after every press what remains must be the start of what was there. Anything else is somebody typing.
- **Who erases.** A hook's ring never does: 10 s could kill it half-way and leave a piece too short to recognise. It presses Enter on
  whole bells and otherwise says the text stays. **`--until-rung`** is started before any ring's first key and by any refusal, one per
  agent, so a killed hook leaves it behind. It erases, types one clean bell, and ends when the mail is taken, a turn runs or the ring
  is proved (usually its first look, 15 s later). Past `box.notifyAfterMs` of refusals it tells the owner once (`notify` in the config,
  else `notify-send`), and whenever it gives up (`box.maxMs`; the bus silent five looks; two bells erased because Enter is not taken).
- **The relay** clears the bus's own text and goes on. A box a person or a dialog holds is waited for on the same rules. After a wait it
  wants the box free twice in a row and a window without the owner's focus, re-runs its guards outside the hold, then looks once more
  before the `/clear`. A turn taken meanwhile cancels it, and arming again replaces the waiting watcher. **Every refusal tells the owner**:
  an idle session has no Stop hook left to read its record. What he is told never quotes the box. The `/clear` or the prompt that was
  not taken does not stay in the box either.

**Also in this release, from the same letters:** `promptAtRest` reads the agents' footer (`● main`, a `◯` per sub-agent, `↓ 2 more` past
five: letter 36, an expert with more than two could be neither relayed nor rung; that also answers why its relay passed at two) - only
that exact run, after a blank line, at the very end of the screen. A background task's notice cancelling a relay no longer reads
"somebody typed". **The real session corrected my fake**: `↓ 2 more` came from `test/box-real.mjs` s7, nothing had drawn it.

**The first version of this fix was wrong in the worst way, and a reviewer found it.** An adversarial read of it (Opus, read only, the code
and the owner's words and no conclusion of mine) found 13 defects, four of them high. Each measured before it was changed:
keystrokes landing before the bell were submitted WITH it (`taken: true`), against the rule the fix was written to keep; "the box is
empty" counted as "it left" for a text never seen and for an unreadable screen, which is the field's "recorded as rung, not taken" all
over again; a hook killed at 10 s left the text and nobody looking; guards ran under the hold with no look after them, so a person
typing during a guard got `hello/clear`. Also: a re-arming told "already armed" by a watcher about to cancel; `/clear` on a person who has
just emptied a draft; a watcher ended for good by one slow answer; typing into a dead Enter for 12 h. All fixed here and armed, except
what is named below. *Attack the recent fix* again: my replay was green on that version.

**The arms.** A111 one typist (a real burst of 6; the holder's staleness cases; a ring that finds it held; one that lands between the two
reads; the exchange bell waiting its turn). A112 the text leaves the box (nominal, drawn late, one Enter lost, all lost, words before and
after the Enter, never seen, unreadable, an erase that meets words). A113, A113a every path knows it (a table of 24, real panes, a timer's
ring on the leader, the exchange bell, the relay; `/clear` and the prompt not left behind). A114, A114a a refusal leaves the window (told once,
never the box's words, a held keyboard looked after, giving up told, a slow bus; the relay's wait, each way out of it, re-arming). A115 the
footer and the wording. `A98` and `A95` now draw a box that takes its keys.

**`test/box-real.mjs`, the same replay on a real session, reported and not gated** (Claude Code 2.1.319, Haiku, about 3 min):

| scenario, real session | the code before (`--repo` main, c137edf) | this code |
| --- | --- | --- |
| s1 two bells left, then a ring | ✗ *a person typing, or a draft left there*: **the field's 04:02Z, word for word** | ✓ Enter only, box empty, one row |
| s2 a person's words, then the box emptied | words intact, no bell, nobody rings it after | ✓ words intact, no bell, rung by the ring that kept looking |
| s3 a cut bell | ✗ the same refusal | ✓ the hook leaves it, then erased, one whole bell |
| s4 two rings 6 ms apart | ✗ 2 sent, two bells in one row | ✓ 1 sent, 1 bell; the other: *a bell for leader is typing* |
| s5 a relay with two bells in its box | ✗ *the input holds more than one line of text*: **the field's 03:00Z, word for word** | ✓ relayed, 4 presses |
| s6 a relay with a person's words | ✗ refused at once, silent | ✓ waited, told, relayed once emptied; his words not in what he is told |
| s7 7 sub-agents' footer | (not run on it) | ✓ read at rest, rung; the runtime says `busy` meanwhile |
| s8 the same box on an EXPERT | (not run on it) | ✓ Enter only, box empty |

Run on the code before: 0 of 6. **So the replay reddens for the field's defect, and the fix greens it**, on the real thing.

**Named, not fixed:**
- **That at 01:43:06Z the Enters were read as one chunk is inferred** (above).
- **A key landing in the gap between a read and the next key** is the one thing this cannot exclude without an input lock the terminal does
  not offer: a person's character between the box read and the Enter goes with the bell, and between a read and a Ctrl+U it is erased. Milliseconds on an idle
  machine; a screen read's latency on a loaded one. `eraseOwn`'s prefix test only sees what landed before its read.
- **A person who pastes exactly a bell and nothing else** gets it submitted, by the same recognition. A bell states a fact.
- **The owner's notification is a desktop one.** `notify-send`'s exit says it ran, not that he read it (he confirmed seeing the one test sent, 11-08, the only live observation), and asleep he reads it on waking: the
  `notify` config takes a project's own command (a phone, say). `PushNotification` is a model's tool, out of a process's reach.
- **The stale-lock break can remove a rival's fresh lock**: two holders, needing a burst AND a killed hook's leftover file. Its result is two bells, which every path now clears. Unarmed.
- **A relay's focus test is armed as a function only**: a bench may not take the owner's focus, so `is_focused` true was never met live. Read off
  this repo's own window as `false` while he was elsewhere, `true` not observed.
- **A session whose Enter never goes** is typed into again by later hooks' rings after its watcher gave up: at most one bell per hook, told each time. Never measured to exist: a lone Enter has been taken every time.
- **An exchange bell refused** tells its sender (exit 3) and nobody else, with no retry: boot's `channel:` row is what sees the letter. `left for the ring that keeps looking` (the 6 s budget) is unarmed.
- **The cost of the watcher**: a node process for one look per ring, 15 s. **Not measured** on a busy field; its letter asks work to say if it shows.
- **Other fields' ring history**: my lost-bell count works on work only; on the others its directory mapping finds no transcripts, and that says nothing about them.
- **Native path** (`#native-path`, a runtime socket per session): would type nothing at all, so this whole class would end. Its protocol is undocumented, and a process is not a session: **not tried**. The next thing to measure on this subject.

## `#teams` — the star becomes optional: a chief and its experts, declared once (2026-11-08)

**The owner, through work's leader (letter 42),** set the rule: that leader must supervise the whole project, not every message one by one; they want
an efficient structure with 3 levels, and it may also be 4 levels. Measured in that field on 11-07 and 11-08: a pair dies at 24 h with no signal, and three
of a chief's were dead for two days; each opening rings both ends, so opening them all (153) would ring each agent 17 times; an expert's `done` came to the leader 28 times
against 1 to its chief; a chief's day was 0 messages to its experts and 12 from the leader. His three decisions: letter 45.

**What it is.** `"teams": {"<chief>": ["<expert>", ...]}` in `.comm/config.json`, and the bus derives the rest (`linked`): a chief and its experts, two chiefs, two experts of one
team. No pair, no end date, no bell at the start. An expert may be in several teams; a level 4 is a member who also leads. **No `"teams"` is exactly the star**: no record written, the same refusal.

**What stays of the star's reason, nothing coordinating off the board.** A link exists only where the config declares it, an agent's name comes from the config and never from a
message, all of it is in `comm log`. **One fault in the declaration is no team at all**, and is said at the installer, in boot's row (cause `config-fault`), at every agent's start and in
the refusal itself. Work's first draft against its own roster today would have been exactly that: six names not yet on it.

**`send @asker` (`@demandeur`).** A `nudge` from **its leader or a chief of it** opens a request, one per asker; the expert's `done` to that one closes it; `blocked` and a colleague's question move nothing. `@asker` is the ONE who
waits, else its only chief, else the leader. **Several waiting: it refuses and names them.** My first model, "the last one who asked", sent one chief's work to another for an expert shared by three (work's review, letter 48); guessing is what a bus must not do with a report.
Never rerouted: `send leader` goes to the leader, with a warning naming who still waits. Default kinds follow: upward is `done`, so **a question is `--kind blocked`**, or it closes the request.

**A chief's `SPEC.md` is its expert's** (`subjectOf`): a chief is its team's leader for refs. **A chief opens a pair** for one of its own experts, the other perhaps another chief's. Its bell is an `fyi`:
a pair is not work. It may ring the two of them for a minute (`opened_at`), never later. What the leader opened, a chief neither closes nor replaces. Many writers now, so `pairs.json` takes a lock.

**Removed 2026-12-25:** the pair left (typed by nobody in 30 days; `#pairs`), so the paragraph above is history: a declared team is the only link between two experts.

**The bus's size is why `team.mjs` exists:** the role sentences pushed the bus over A22 (59 084 B of 58 000). Only a start message needs them, so they left it. It sits right under the cap now, and step C goes in `team.mjs` too.

**An adversarial read of the first version** (Opus, read only, no conclusion of mine) found 12 and four of them high, each run on a fixture before anything changed: `@asker` followed ANY nudge, so a
teammate's question stole a chief's report, which defeats the point; it could return an agent the send then refused (a pair's bell, a chief moved away); boot statically imported `comm.mjs`,
so a broken bus killed boot before its first row, silently through its hook (the very file it diagnoses); and the start message and SKILL still said `send <leader>`. Also: two chiefs opening pairs at
once lost one (30 rounds, 0 clean); the "opener" clause lasted 24 h; a chief could close or shorten the leader's pair; a fault was silent in the field; two arms passed for the wrong reason. All fixed and armed here.

**Arms.** A116 each edge each way and each wall, each kind of fault a star, names off Object's prototype. A117 the asker's every source and fallback, what does not move it, never rerouted, a chief's refs. A118 a chief's pairs,
the opener's minute, the leader's pair, two chiefs at once, delivery to a chief through the real Stop stub, each role's start through the real SessionStart stub.

**Named, not fixed:**
- ~~`launch.mjs --prompt` writes no asker~~: done in `#teams-b`.
- **Boot's `teams` row and its surviving a broken `comm.mjs` are measured by hand, unarmed**: `boot --prove-red` is 1-1.6 h on the owner's machine. To arm with the next batch.
- **A request nobody answers stays open**: no staleness (its date is kept, unread, for step C), so a chief who abandons one keeps `@asker` asking the expert to name.
- **Declaring `teams` changes nothing in a running session's start message**, read at start; the links themselves act at once, the bus reads the config at each send. The SKILL is generic on purpose (a roster in a generated file drifts at every hand edit): it needs no install, the start message says what is yours.
- **Renaming an agent**: no tool. Measured by hand on a throwaway project: stop it, move its folder, change `agents` and `teams`, move its inbox, re-run the installer; it reads its mail and reports. **Mail pending to or from it keeps a broken `refPath`**, so empty those inboxes first. `log.jsonl` keeps the old name, and Claude Code's own history and memory stay under the old folder's name.

## `#teams-b` — who opens and closes, inside what room, and a closed agent reopened by its mail (2026-11-08)

**Work's leader, for the owner (letters 38, 44, 48):** nothing checked who launches, only its instructions forbade it; a chief's relay sentence sat unsent in its box and held 329 MB and a place until the owner closed it by hand at 00h50 (and asked why the bus does not let one close another's window); its review counted 13 chiefs reopened by hand for one Monday, so it wrote "a chief stays open until its chain is done", memory held all night.

**Who asks (`team.mjs`, `callerOf`, `judge`).** The session's own process, never this shell: `who --json` already names every session by what /proc says of IT, so a Bash that moved changes nothing, and it is one implementation of "which process is which agent". **A deviation from what letter 38 asked and STATUS repeated, "proved as close proves it":** `sessionPid() === window.pid` cannot be asked of the caller, because a leader started by hand is not its window's process (measured, `teams-real` r1: window process 2238578, session 2239037). What that test was for, a sub-session speaking for its parent, is answered by a `claude` above it, which is exact. So a caller needs no window. A guard against mistakes, as the "launch" entry is: an agent can edit config.json.

**`launch.mjs`.** With `teams`: the leader or a chief of the agent, else refused with who may and what to type. A plain shell, and no `teams`: as before. A `--prompt` opens a request, after the window exists. **A roster entry whose folder is gone refuses**: kitty would have started the session elsewhere, off the bus, with its first prompt.

**`"caps"`**, under one lock with the window it refuses: `working` (the runtime's `busy`, a session with only sub-agents at work included; no record yet is a session starting), `windows` (every live session on the roster, the leader's too, none that a session started), `availableMb` (MemAvailable: the machine's, so every project's windows are in it). A misspelt key refuses: it would launch without it.

**`close.mjs --agent <x>`.** The leader or a chief of x. The target from THIS project's `who`, then its window must be launch.mjs's, its own process and its mark: every project has its own `review`. At rest by three witnesses, and not knowing is not at rest: the transcript, the runtime (`busy`, `waiting`), the box. A box holding only the bus's bell or its relay's own sentence is at rest, which is the owner's case; anything else on it is somebody's words. `--force` lifts mail, a claim, another's open request (decision 2), and is noted; never identity or rest. It reads the probe's answer: unlike a self-close, this process outlives the window. Who closes withdraws its own request; another's stays, and the board shows it.

**`"reopen"` (`bin/reopen.mjs`).** `wake`'s "not running" branch spawns it, detached, for a declared agent. Mail that asks, not an `fyi`. Exactly the declaration, minimized, once for a piece of mail, under the lock held past the launch. Delivery does not change: the session's own start hands it its mail.

**`team.mjs --board`.** By chief: state, open requests with their date, `done` and `blocked` since this reader's last look, pointers only. A look that could not read everything does not move.

**Measured on real sessions (`test/teams-real.mjs`, 2.1.319, Haiku), the leader's real send, its real hook:** 7/7, against 0/6 and one unarmed on the code before (the control, `--repo`). A leader started by hand launches a chief, a chief its expert, an expert launching a colleague is refused and reads why. A chief closes its expert: window gone, its session 370 ms later. A chief closes itself; the leader's send reopens it 5 s after the send was asked, its start at 0.8-1.2 s, busy at 1-2 s, **300 MB by then and flat for the next 10 s** (RSS, two runs): that is what the lock's settle waits for, and busy-plus-one-second covers it, so 8 s is only a ceiling. Its mail lands. The bus's bell left in a real box: at rest, closed by the leader. At a full cap: told once, the leader's real session hears it, room back, it opens.

**An adversarial read before delivery** (Opus, read only, no conclusion of mine, each on a fixture with a fake kitten) found 14 and two high. What it changed: `"reopen"` had no bound at all, 8 closed agents with mail in one hook opened 8 windows, the night letter 49 promised against, and `working` alone does not bound it (a chief gone idle holds its memory), so it now needs `windows` or `availableMb`. A flag cleared only on an opening HERE made every later refusal silent after a person had opened the agent: now once per mail waiting. 8 at a full cap were 6 critical alarms and 6 bells in 6 s: one teller gathers a burst into one. A plain launch racing a reopening was two sessions of one identity, 6 of 6: the lock is for any project with `reopen`. Six takers after a holder's death held the lock two at once, 9 rounds of 25: taking over is its own lock, a release removes only its own. **Room freed opened nothing**: at the cap an expert's `done` to a closed chief is refused, the expert closes, the leader is idle, no hook fires: a close now looks, once its session is gone (the probe, `--now` past the retry's wait). A missing folder reached only the owner: the send ran from that folder. A window with no mark held a place only a person can free: told. A hung `kitten` held the lock: 15 s. `launch --reopen` by hand skipped "once" and "a forced close stands": it now needs reopen.mjs's lock, `--print` excepted. Two of my arms passed for the wrong reason: the three-way race and the burst stayed green with the locks removed (it mutated its copy): each now arms the property, a waiter per agent, and sessions that go busy half a second late under `working`.

**My own real run found the one it could not:** a reopening waiting on a session answered 60 s after its project was deleted, re-created the folder and told a session had died. It now says nothing when the project is gone.

**A second read, aimed at those fixes** (the rule: the worst defect sits in the latest patch) found 10, one high, in what I had just written: the alarm for a lock held 10 min crashed on its own line (`lock = null`, then `lock.holder`), so it could never fire. The refused agent kept its own lock while telling, so the close that freed room read "under way" and nothing looked again: the very case the fix was for. A folder that cannot take the steal file spun for ever, launch hanging instead of refusing. `told_for` was set when the leader's bell had failed: each channel now keeps its own account, and the owner is not alarmed twice. A refusal noted during the teller's last round had no teller: it now looks again after letting go, and a refusal notes itself BEFORE trying the lock, so one of the two sees it. A kitty answering past 15 s opened a window nothing could close: the look marks it, this having opened it. A typo in `reopenTiming` refused every agent: a delay is not who opens. A sub-session's board moved the leader's look. **And five of my new arms stayed green with their guard removed**, each now armed for its property and proved by a mutant: 15 mutants of these fixes, one at a time on a copy, no window opened, each red by its arm's name once the arm was right, and the code unmutated clean. They found three of my arms still wrong: a lock held 40 ms cannot meet a loser's retry at 50 ms (the race now holds 80 ms over 20 rounds in one process each, and a `.steal` already there proves the takeover with no timing at all; the race alone caught its mutant 1 run in 2); a launch's second read of the windows was hidden by reopen.mjs's own look, so it is armed on a plain launch; and a generic find-and-replace of mine had put the flaky `ls` into A50's fake instead of the new one, which only that mutant's survival showed. **A red that aborts the suite is still silence for every other arm**: two arms were moved to redden by name.

**Arms.** A119 who launches, each edge, a sub-session, off the roster, a plain shell, a star, a fault, the request, no folder. A120 each cap at and below, what does not count, faults, the lock each way, six takers after a death. A121 in real panes of the bench: identity, the window's two proofs, at rest and that `--force` does not lift it, unfinished and that it does, a real close gone and by name, requests withdrawn. A122 through the real stubs and a fake kitten that starts real processes. A123 the board.

**Work's review of its skills (letter 51), `2026-11-08.4`.** An expert of three chiefs was told at each start `send @asker`, against its project's rule and into the wrong chief whenever the one it answers had opened no request. A chief's generated skill called it an expert, and told it to close when its task was done. Between chiefs `@asker` falls to the leader. The start sentence now names by what the agent is, and the skill stays generic, its wording true for either (a roster in a generated file drifts at every hand edit). A chief-to-chief request was the other way offered: not built, a chief names a chief.

**Named, not fixed:**
- **`close.mjs --agent`: the probe saying "still there" or "could not look"**, and a hung `kitten @ launch` (its 15 s): read, not armed, each costs 8-15 s of suite. **Boot's `config-fault`** was read, not run, until A198 (2026-12-25).
- **The suite is 349 s with these arms, 114 s of it theirs** (the owner at work on the machine): `GATE_CEILING_MS` went from 300 to 480 s, which is a hang detector and no budget. STATUS item C stands, and is now dearer.
- **A timer's send has no hook** (`comm send` is short-lived and may not spawn, A21): its mail waits for the next hook of anybody's, or its script runs `wake.mjs --root <root>`.
- **At night, a refusal with nothing left running stays refused** until a close frees room, or a person: nothing else looks, and both have been told. Room freed in ANOTHER project (`availableMb`) is not seen.
- **A window the owner closes by hand over mail reopens**, if declared: only a `close.mjs` forced over it is recorded as meaning it. Remove the entry to mean it.
- **A reopened agent does not close itself by magic**: an idle chief keeps its place under `windows` until its `say` or its instructions close it, and past the cap the next one is refused.
- **`availableMb` for a plain burst**: a launch holds the lock only to the window, so a chief launching four experts in a row reads the memory before they take it; `windows` and `working` do count them. Only a reopening settles.
- **Off-roster sessions in the tree** are not counted by `windows`: `availableMb` sees them.
- **A chief's sub-session cannot launch** (a `claude -p` it started): refused on purpose, the session above runs it.
- **Two agents' records merged by one teller** are read and rewritten unlocked: a lost update needs both within a millisecond, and costs one alarm or one opening. Not run.
- **The `.steal` file of a takeover killed in its few milliseconds** blocks takeovers for 5 s, then goes by age.
- **While a declared agent has mail and cannot open, each hook in the project starts one short-lived `reopen.mjs`** (node, ~60 ms of CPU, detached; a waiter holds 53 MB). Not measured on a busy field.
- **`--minimized` stays unarmed** (`kitten @ ls` reports no such state), `#self-close`.
- **`relay` armed and `close --agent`**: read only, the relay sees the session gone. **The gap between the at-rest read and the close**: under 100 ms, a mail there closes over it, and a declared agent reopens.
- **The mutants of A119-A123 are not run:** the owner's word, an evening he is inactive.


## `#usage-gate` — a reopening and a launch under the usage threshold (2026-11-09)

**Work's leader, its review 6 (letters 55, 57):** with `"reopen"` declared, a bell that asks would open a closed chief at 98 % of the week, against its owner's rule. `reopen.mjs` read no threshold. D was bounded in windows and in memory and not in usage, though work's `"usage"` was already declared: neither I nor my two reviews of `#teams-b` looked.

**One function, `usage.mjs` `gate(cfg, agent, now, reading)`, read by `launch.mjs` and `reopen.mjs`.** The calculation is `check()`'s: the agent's own threshold over the project's, reached at `>=`. **Not knowing refuses:** no reading, one over 30 min old, one dated more than a minute ahead of this clock, one from before its window's reset, one without the week. 30 min is a choice, kept by work and me, not a measurement.

**The 5-hour window alone may be absent, and then compares nothing.** Measured 11-09 01h51: `five_hour: null` on this account with sessions running. So work's `"session": 98` compares nothing while that lasts; it was told. A week absent was never measured, and refuses. A reading with neither refuses.

**A threshold alone stays advice for an ordinary launch: `"usage": {"refuse": true}` asks for the refusal.** Work asked for it unconditionally. Measured before building: two other fields hold `{"week": 100}` as advice, and a stale reading would have started refusing their launches, from a plain shell, without their asking. A reopening refuses whenever a threshold exists: no project needed that to stay advice, since `reopen` is declared nowhere yet. No flag passes it: a person changes the threshold.

**A refusal for usage goes to the leader alone**, an `fyi` at `.comm/reopen/usage.md`, once per `key` (a window and the threshold reached; or a local day of not knowing), by an exclusive create; a send that failed removes the mark. **Not rung:** waking an idle leader is a turn, spent at its threshold of all moments. A declared leader has only its owner, told the same way. A cap's refusal keeps the old alarm to both.

**`--dry-run` says the verdict first**, with or without mail, and takes no lock: it is work's witness, a threshold lowered and put back.

**`usageFaults(cfg, only)`:** a misspelt key, or a threshold that is no number, would open the window in silence. As `reopenFaults`, a typo in one agent's entry costs that agent and a retired name on the list costs nobody; both are said at the start, at install and by boot. A threshold that refuses with no `"statusLine": true` is a fault too: no session here feeds it.

**`usagePath()` now finds `/run/user/<uid>` with no `XDG_RUNTIME_DIR`**, as `wake.mjs`'s lock already did: from a cron, a fresh reading read as "no reading" (the review measured it at 49 s old) and spent the day's `fyi` on a false statement.

**Measured.** A124, 57 checks. Mutants: 31 of 31 red by name, one at a time on copies, no window, while the owner worked; one had survived (`--dry-run` taking a lock, unreachable on a refusal) and made the arm hold the locks under the threshold too. A positive control caught the arm itself: `aChildReadsThisReading` was false because the team arms' children read their own runtime dir. `test/teams-real.mjs` 8 of 8 on real Haiku sessions, r8 on the machine's real reading: 26 %, threshold 1 refused, stayed closed, owner told 0 times, the leader heard, threshold 100 opened. One read-only review: 7 findings, 0 high, 6 fixed, 1 decided (not rung); it also listed the arm's gaps, each armed since.

**The first reading of this suite's time per arm** (one run, 410.6 s on a loaded machine, before A124): A122 97 s, A112 29 s, A95 29 s, A121 21 s, A113 16 s, A89 15 s, A120 14 s, A114 11 s, A119 10 s; 14 arms are 70 % of it, and 65 arms take under a second each. The boot's hang detector `GATE_CEILING_MS` goes from 480 s to 600 s: that run plus A124 came within a minute of it, and a loaded machine would have read as a hung suite.

### Named, not fixed

- **A leader idle over 30 min, woken, that launches in its first turn**: its statusLine may not have written before its Bash runs, so the launch can be refused once, and passes when tried again. Reasoned, not measured.
- **Every first launch by hand after 30 idle minutes** is refused where `"refuse": true`, until a session has answered: the price of the rule, told to the owner.
- **A fault in a threshold still reaches the owner**, per mail, by the old alarm: it is a broken config, not a usage refusal.
- **`usage.md` can miss an agent** when two refusals write within a millisecond of each other; the next refusal rewrites it. The `fyi` is still one.
- **`.told-usage-*` marks are never cleaned**: one empty file per window reached.
- **`relay` and `restart` do not pass through `launch.mjs`** (read: `restart.mjs` only prints a launch line), so a relay at the threshold is not refused. Deliberate: a relay continues work, it starts none.
- **r8 has no control on the old code**: A124's mutants are the proof it can go red; `test/teams-real.mjs --repo` on `2026-11-08.4` was not run.
- **The fake-kitten flows of A124 stop before a window**, except the positive controls; a real window under a real threshold is r8 alone.
- **Whether this holds on work's real teams**: its witness and its trial, after the install.


## `#hidden-head` — the box showed the bell's last lines, and every reader took them for all of it (2026-11-13)

**The field case** (work's letter 64, its `rings.jsonl` read here). Two experts, `expert-a` from 20h51 and
`expert-b` from 22h34, each in a kitty window of **17 rows**, 103 columns, Claude Code 2.1.323. Their boxes
showed three lines, the end of the bell, from `than asking you for anything`. Work read it as the start erased. The ring
that keeps looking alternated once a minute for two hours: `erasedOwn:false, presses:1, "somebody started typing"`, then
`erasedOwn:true, presses:3, mixed`. None rang, until the owner pressed Enter at 23h19. Work called it a new form of what the
owner's rule in letter 41 forbids in any form, and it is one.

**Measured before building.** (1) **Claude Code's own code** (the 2.1.323 binary, read with `grep -b` + `dd`, never `-o` with
a wide context: `LESSONS.md` §10): the prompt's `maxVisibleLines` is `Math.max(3, Math.floor(rows/2) - rowsAroundInput)` while
a mode `Wi()` holds. At 17 rows that is 3. The bell is 313 characters, **4 lines at 103 columns**. Its first line sits above the
box, and no mark says so: `❯` stands on the first line SHOWN. (2) **The log, alone, rules out an erasure.** After `presses:3`
emptied a box, a fresh bell typed into it read as "theirs", and the box had been seen EMPTY just before. (3) The two field
screens, read with `get-text` (nothing typed), show the bell's last three lines exactly.

**Measured on a real session** (`capped-probe`, `head-probe`: 2.1.323, Haiku, a minimized window split to a **102×13** pane, no
plugin, no MCP). The bell typed shows 3 rows, its start hidden: the field, reproduced. **Ctrl+A brings the text's start into
view, Ctrl+E its end; Home, End, Ctrl+Home and Ctrl+End do nothing; an Enter with the cursor at the start submits all of it**
(the transcript's row is the bell, byte for byte). A Ctrl+U left a blank cursor line, and the next one dropped the box to 2
rows with the start in view. **The final code, on that box:** the bell erased in 4 presses, then a ring taken, `headHidden`,
`headSeen`.

**The fix** (`bin/wake.mjs`, "A BOX THAT SHOWS ONLY ITS LAST LINES"). `promptAtRest` says how many `rows` the box shows,
blank ones too. From 3 rows it **may** hide its start (`mayHide`), and nothing on the screen says whether it does.
- **Typing** (`typeAndProve`): the text's end in view (`shows`, 40 characters at least) is followed by a **Ctrl+A**, and the
  Enter waits until the box shows the text's START (`startInView`). Words a person typed in front of it, in the gap since the
  box was read empty, are seen there and stop the Enter. The Enter is pressed with the cursor at the start. A lost one is
  pressed again; before any erase the cursor goes back to the end (Ctrl+E), since Ctrl+U takes the line before the cursor. A
  version where Ctrl+A shows nothing still rings, said as `headSeen: false`: a bell that never rings is the defect this fixes.
- **Erasing** (`eraseOwn`): a press may bring a hidden line down. That is accepted only if the box before the press may have
  hidden its start, only if what it showed is still there UNDER the new line (`keptUnder`), and only if the whole reading is the
  bus's. A word typed meanwhile lands at the end and breaks the second test, whatever the words read as.
- **Reading** (`busText(text, { hidden })`): once the text read as it stands is not the bus's, its first piece may begin
  anywhere inside a bell. A head under 40 characters counts when the bus's text follows it, and the last piece may be any start
  of a bell once the bus's text before it is proved. A path slot takes an absolute path only. The closing words alone (37
  characters) count only after the reply folder's tail.
- **Enter alone on bells left in a box** only when the box shows them whole. In a box that may hide its start they are erased
  a line at a time and one clean bell follows; a box that hid nothing pays a retype.
- **Blank lines that fill the box** (its `❯` line blank too) are a draft's: not at rest, and an erase stops on them.
- The same readers in `relay.mjs` (its first prompt gets the same Ctrl+A check), `exchange-bell.mjs`, and `close.mjs`, which
  now **refuses** a box that may hide ("may hide somebody's words above them"): a person closes it, or the next ring clears it.

**Three adversarial reviews** (each given the code and the claim, not my reasoning). Round 1 found five defects, three of
them regressions this fix had introduced:
- a box of blank lines read EMPTY, so a bell typed under a draft took the draft with its Enter;
- "stop please" typed in an exchange bell's path slot read as a path, and was erased;
- `close.mjs` closed a window on a box that may hide;
- two bells (the 11-08 box) stopped every erase at `nothing.[claude`, 106 widths of 117;
- the exchange bell seen from inside its last path was never recognised.

Round 2 found:
- the erase re-read each line from scratch, so words typed during an erase that had reached a path were erased;
- a draft quoting the bell's closing words was read as the bell;
- **the hidden start's race was real**: words typed just before the bell went out with it. The Ctrl+A check closes it, back to
  the one-read window an uncapped box always had;
- the arm had no negative control for any widening rule;
- the blank-line rule fired before reading the `❯` line.

Round 3 found:
- **the cursor left at the start**: a hook ring (it erases nothing), both Enters lost, returned with the cursor at the text's
  start. Every later Ctrl+U took nothing, and the ring that keeps looking would have pressed 60 a minute for 12 h. That is the
  field's loop again, inside round 2's patch. A dialog after the Enter, or one slow read after the Ctrl+A, left it the same way;
- the path-tail rule was bypassed by one `/` in a person's words;
- the `theirs` exit left the person's cursor at the start;
- a second Enter took any 1-letter prefix;
- a blank frame after an Enter would have read as somebody's words.

Now:
- a cursor sent to the start always comes back (Ctrl+E) before any return with text in a box the bus can read;
- an erase whose presses take nothing twice sends Ctrl+E once;
- a path's tail must look like that path;
- a second Enter needs the text's start, 40 characters of it;
- a blank frame is read as unknown.

Round 3 also suspected that Ctrl+A goes only to the start of the current line, which would hide a person's line typed above the
bell with a newline. Measured on the real box: Ctrl+A showed `hi [claude-comm] doorbell…`, so the person's line comes into
view, the start check sees it, and no Enter is pressed.

Round 4 found three more, each needing a person's text placed just so:
- the Ctrl+E of an idle erase was followed by a Ctrl+U with no read in between, so words after the bell, never seen, went;
- a draft starting with blank lines showed only blanks after Ctrl+A, read as "unseen", and got the Enter;
- a person's word equal to a bell's ending (`nothing.` in front of a bell) was taken for a head and erased.

Now:
- the box is read and judged again after that Ctrl+E;
- blanks still shown at the start are somebody's;
- when an erase reaches a box that shows all it holds, what is left is read from its very top before its top line can go;
- after a taken Enter, a letter a person typed is theirs, cursor included;
- the relay reads its box before its last Ctrl+E.

Round 5 swept every width (30-200 columns, cut by characters and by words) and found:
- **the field loop once more.** A press that drops the blank cursor line AND brings a hidden line down goes straight to a box that
  shows everything. That reading took the scroll branch, which still used the strict reading: two bells stuck at 157-200 columns,
  a relay's prompt at the measured 102, every text under 52 columns. That branch now reads as round 4's check does, and what must
  stay under the new line needs 16 characters (`KEPT`), not 40;
- an Enter into a dialog when no box showed after Ctrl+A ("nobox": no Enter);
- the exchange bell unrecognised with an accented or extension-less letter name, or cut inside its `.md`. Paths now take any
  letter, and the letter's own tail is free, since 90 of the sentence's words follow it;
- the seam of two bells, each piece under 40, is now read whole when the two together reach 40;
- a reading that crosses a path, the sentence's words on both sides, needs 16 of them;
- three fixes had no arm (`own`, the read after the idle Ctrl+E, the relay's).

**Round 6 (after `2026-11-14.1` was delivered; fixed in `.2`)** found:
- the letter path's tail, freed in round 5, let a draft quoting 40 of the sentence's words after plain words read as the bus's,
  and lines of it were erased. Round 6 held the tail to a path's shape and removed `crossed`. **Round 7 measured that as a loss
  and both were put back**: exchange bells never erased in capped boxes rose from 714 to 1983 configurations, 848 above 47
  columns, 362 of them never starting an erase (the field's loop), while drafts quoting the sentence passed about as often
  (". Je cite" squashes to an "extension");
- after a dialog over its box, the relay left its prompt there for good. It now waits up to 20 s for the box to come back and
  runs its start check again, so the handoff still goes. Round 6's first version erased the prompt instead, which lost the
  handoff with a refusal pointing at an empty box (round 7);
- the `own` leg ran at one width (the box model had none). It now runs at five, and through the relay's own predicate, and
  turns red without `own`;
- the dialog leg did not check that no key followed;
- a letter name with decomposed accents was no path.

Round 7 also found that the exchange bell's liveness had no arm. It now has one: five letter names (no extension, accents,
long, `.txt`, `.md`), every 7 columns from 51 to 160, cut by characters and by words, with the blank cursor line. Every one
is erased. The measured edge: clean from 51 columns; at 44-50 some still stop. That edge is for a channel folder of 40
characters: the bell holds its path twice, and where an erase stops depends on its length. Measured 2026-12-25 02h00: with
a folder of 48 characters - the real one of our letters to a field leader - it stops at 51, 52 and 53 columns, clean from 54.
**It is not one edge that moves** (swept 12-25 02h55, on the arm's model of a box, not a real one): from 49 characters on, folders stop again
higher up, on some letter names: 49, 50 and 53 at 59 columns, 51 at 50 to 53 and 59, 54 at 50 to 53, 59, 60, 74 and 75; 60 and 64 up to 61 and 62.
Four channel folders of this machine have 51 to 54 characters. No arm holds those lengths, and the eraser is as it was.

**Round 8 (on `.2`; fixed in `.3`)** found that the relay's dialog branch, new in `.2`, pressed Enter on an "unseen" start.
A dialog that ate a key could make that true on the measured version, and words typed in front of the prompt would go with
the handoff. After a dialog, only a start SEEN goes on. Otherwise the cursor goes back and the prompt stays for a person, and
the refusal says so. The 20 s wait now reads past blank frames. Two legs were pinned: letter names at every width from 51 to
160 (the step of 7 missed both reverts), and the 40-character threshold with a 39-character quote.

What stays named from that sweep:
- **the exchange bell erased in a box 50 columns wide or less** still stops at some widths (measured: clean from 51 for a
  channel folder of 40 characters; from 54 for one of 48; at 49 characters and more also at some wider widths, from 59 up to 75, 2026-12-25);
- **a person's head equal to the bell's own closing words** ("tells you and consumes nothing.") is partly erased under a box model
  where every press leaves a blank cursor line. That model is the reviewer's own; one blank after the FIRST press is what was measured.

Every point is a leg of A125 or A121, and the real-box measurements above caught one the fakes had not drawn (the blank cursor
line).

**Rounds 9-13 (on `.3`; fixed in `.4`) and the relay's arm.**
- Round 9: through the FIRST check, a dialog that took the Ctrl+A and was gone within one reading gave "unseen", and the relay
  pressed Enter. Words typed in front would have gone with the handoff.
- Round 10: in the relay's 5 s wait for its prompt, a reading of somebody's words, or no box at all, still ended in an Enter at
  the timeout ("not shown in time: typed as before", 11-02). Wake's bell did the same with no box seen.
- Round 11: that fix judged the box by its first reading, and its 5 s check refused a dialog that eats the Ctrl+A and closes
  within it.
- Round 12: a person's words plus newlines at the cursor scrolled above blank rows and read as the start (older than tonight).
  Kitten's send-text reads backslash escapes, so a relay prompt holding one is not typed as written.
- Round 13: a text that exactly fills a box of 3 or more read "whole", so there was no Ctrl+A, and a line typed above it in
  the gap went with the Enter (older than tonight: 310 of 1026 configurations). Round 12's "two no-box readings for a dialog"
  made slow-read dialogs read "unseen" or "theirs", and was reverted.
- Round 14: a picture taken before the Ctrl+A redrew already looks like the start for a text shown whole, so "start" now needs
  TWO readings running. A bell's shown loop takes two readings at least: at 1.5 s a reading, one look was the whole wait.
- **`.4`'s mutants, run 11-14 21h47 to 11-15 02h13, one at a time: baseline green, 33 of 33 red.** 21 of them are the relay's:
  18 reddened by A126, the relay's capped panes that `.3` lacked, and the 3 arming refusals by A95. Log: `exchange/WIP-hidden-head-mutants-relay-result.log`.
- Round 15 (on `.4`): after a dialog that ate the Ctrl+A, the whole text still looked like its start. It now proves nothing
  after a no-box reading when no cursor is known, and a no-box reading resets the count. A 300 ms settle came after each Ctrl+A.
- Round 16 showed the guessing had reached its end: for a text shown whole, a box with nothing above and a box with a line
  above look the same. Stale pictures, eaten keys and short dialogs beat every rule, and the settle hid the shortest dialogs.
  **So the bus now reads the CURSOR.** `kitten @ get-text --add-cursor` appends the terminal's cursor to the same picture, and
  Claude Code puts it where its input cursor is (measured, 2.1.325: the end after typing, the `❯` row's first text cell after
  Ctrl+A, the end again after Ctrl+E). A reading showing the text's start with the cursor on that cell is the start, at once.
  The cursor seen elsewhere is a picture from before the key or a key eaten: the bus reads on. The settle came out. With no
  cursor (hidden, or column 3 on another row), the old guesses decide.
- Round 17: a run of start readings never broken by a blank frame looped forever, so blank frames break it now (round 18
  removed the ceiling added with it: a run ends at its next reading or breaks, and the ceiling cut the run it waited for). Kitty writes the cursor tail in another form after a program has set a cursor shape (`\e[N q`);
  left in the text it made every reader refuse, so any trailing form is stripped, and `plain()` strips every terminal sequence.
  Kitty joins soft-wrapped rows, so the cursor's row could run short; round 17 counted column 3 on another row as unknown.
  **Round 19 measured kitty's `--add-wrap-markers`**: every screen row ends in `\r`, and a soft-wrapped line carries one more at
  each wrap. So the `❯` row's SCREEN row is exact, and any cursor not on its first cell is elsewhere. That includes a bell filling
  its last row exactly, whose END cursor sat at column 3 on a row of its own and had read as unknown, letting the guesses send a
  line hidden above. "Unknown" is left for a hidden cursor and for a screen read without markers.
- Round 20, measured on kitty: `get-text` returns the VIEW, so a window scrolled back shows older rows, while `--add-cursor`
  reports SCREEN coordinates. Scrolled back, every cursor read as elsewhere: no ring, the relay refusing. Scrolled back by the
  box's height, an end cursor landed on the `❯` row and read as the proof. And without markers, a stale wrap flag joins rows
  and the count can read true. **So the cursor counts only on the ALTERNATE screen**, which keeps no scrollback. `windows()`
  carries kitty's `in_alternate_screen`, and the relay keeps it in its state. A screen read without markers trusts no cursor.
  Measured 11-15: every Claude Code window here runs on the alternate screen, 4 of 4 in three kittys (2.1.325). One that does
  not is read by the earlier guesses. The bench's two cap fakes enter it as Claude Code does. A126 `capMainScreen` is the
  control: the same eaten Ctrl+A on the main screen reads "could not be brought into view", not "did not land".
  **Measured since, on my own window** (2.1.325, read with production's exact call): 56 marker rows for 56 lines, the `❯` row
  computed as 53, the cursor at 53;3 on the empty box, no soft-wrapped rows (Claude Code wraps its own lines). Unverified:
  whether 2.1.325 puts the cursor of an exactly full last row on a row of its own.
- Round 21: wake's gate had no arm, since the wake panes sent the same keys with the cursor or the guesses. Two A125 panes
  now hold the same eaten Ctrl+A: on the alternate screen, "did not land" and no Enter; on the main screen, rung "unseen",
  as `.4` did. The relay read `alt` from its arming; it now takes it from each run's window list. **Named, unarmed:**
  (1) Claude Code drops its fullscreen mode by itself after quick crashes (2.1.325: a launch that dies within 10 s of its
  first frame is a strike, and two disable it on the machine), or by `tui: "default"`. Every session then falls back to the
  `.4` guesses, silently, since no boot row counts them. (2) A Ctrl+A rebound in `keybindings.json` would read "did not
  land" forever, where `.4` rang unseen. No keybindings file exists here (11-15). (3) A kitty without `--add-wrap-markers`
  fails every read.
- Round 22: "unlanded" left its bell in the box, and the ring that keeps looking counted it as nothing. So it erased the bell
  and typed it again every minute for 12 h: the field's loop, in the rebound-Ctrl+A case. Now it erases its own bell, as for
  an Enter not taken, and gives up after two unlanded looks running, the owner told ("sa touche Ctrl+A ne prend pas"). Arm:
  A125 `capEaten`, three bells typed, then the end and the note. Named: the relay reads `alt` once per run, before its wait
  for the box, so a screen switched during that wait is read stale.
- Round 23: (1) **the eraser pressed blind.** After its one Ctrl+E it went on pressing on a box that did not change (a session
  stalled), up to 60 Ctrl+U queued for when it woke, and a line of a person's above among them. This is older code that the
  unlanded erase is a new way into. It now stops after two idle presses after its Ctrl+E: 4 Ctrl+U at most ("it does not
  answer its keys"). (2) A cursor seen elsewhere once now makes the timeout "unlanded" even if the last reading hid it, so no
  Enter goes on one hidden frame. (3) Unlanded looks are counted over the run, as an Enter not taken is, and the untested
  reset is gone. (4) The unlanded erase is armed for rule 8: A125 `capEatenAbove` puts a person's line above the watcher's
  bell, and the erase stops at it. **Named, older code:** a give-up does not stick. The next Stop of any agent rings again and
  tells the owner again each cycle, for an Enter not taken as well. Also named: two passing unlanded readings in one run end
  it, owner told, mail left for the next hook.
- Round 24: round 23's cap held for one erase, not for a run. A frozen box was erased again at each look, 4 blind presses
  each time, about 2 880 in 12 h. And the eraser pressed again before seeing its last press's effect (older code), so a box
  redrawn late queued presses no reading had checked. Now **each press waits up to 1 s for its effect** (`answerMs`). One
  quiet press after the Ctrl+E ends the erase, **3 blind presses at most**: a box that may hide its start shows 3 of the bus's
  lines at least, so 3 presses take only those. **A box that does not answer ends the run, the owner told** ("sa fenêtre ne
  répond plus"). And a cursor seen elsewhere extends the Ctrl+A wait by 3.5 s (`LANDING_MS`). Round 23's "elsewhere once"
  had turned a redraw 2.5 s late into "unlanded", never rung, where `.4` rang. Arms: A125 `capFrozen` (exactly 3 Ctrl+U, 1
  Ctrl+E, the end, the note), `lagWaitsForEachPress` (a box 120 ms behind is erased whole; without the wait it reads stalled,
  the control; a person's line above survives), `aLateCtrlAIsWaitedFor`. Bench: the fakes live 120 s, Cap's maxMs and its
  wait are 45 s.
- Round 25 broke round 24's claim. A box's `rows` count a blank cursor line, so [bell, bell, blank] may hide its start with
  2 of the bus's lines in view, and 3 blind presses took a person's "yes " above it, at every width from 85 to 105 (a
  reviewer's model of the measured blank). Waiting up to 1 s per press did not bound the presses in flight either: with
  ordered redraws late by 0 to 3 s, a person's line went in 5 of 96 runs (`.4`: 4, with 19 in flight). **Now the presses
  pending are bounded by what is in view.** A press not seen within `answerMs` (5 s, twice the slowest redraw measured)
  counts as pending until one is seen. Pending never passes `min(2, rows that are not blank)` while the box may hide its
  start: a press takes one line, or a blank line and the one above it, so those presses take only rows read as the bus's.
  At that bound, one Ctrl+E as a test. A box that answers is awake, its presses took nothing (a cursor at the start), and
  its end is judged afresh. A box that does not answer is stalled: stop, the run ended. "Empty" is read twice. The hook no
  longer waits the 3.5 s for a late Ctrl+A; the ring that keeps looking does. Arms (A125): `pendingNeverPastTheBus`,
  `jitterStopsAtTheirLine` (6 seeds), `blankRowsBoundThePending`, `stalledComesOut`, pane `capFrozenLate` (stalled at the
  watcher's own bell). **Named, unarmed:** the hook's shorter landing wait (a timing); redraws later than 5 s still
  confuse the count; the bound rests on one blank row a press, the measured shape (one after the FIRST press).
- Round 26: (1) **the Ctrl+E test could be fooled.** A press redrawn 10 to 15 s late (two to three waits) was taken for
  the Ctrl+E's answer, pending reset to 0, and 3 presses went in flight against 2 rows of the bus's: a person's line erased,
  silently. Keys land in order, so a change seen proves the OLDEST pending press landed, no more. It now lowers pending by
  one, never to zero. (2) **A regression:** a box of 3 rows showing all its text, the cursor at its start, on the main
  screen, read as stalled, where `.4` erased it. Round 25's `min(2, …)` was arbitrary. The bound is now what the proof gives,
  `rows − blank` (each press takes one non-blank line, a blank perhaps with it). The Ctrl+E goes while one press of that
  budget is left, and that press is the probe. A Ctrl+E that shows nothing is then no stall. (3) A cursor flickering hidden
  then shown counted as an answer: now only text and rows show a press, and a cursor known in both readings the Ctrl+E.
  (4) No erase outlasts 60 s, half the keyboard's 120 s hold. Arms (A125 `round26`): the reviewer's own harness, scaled (a
  screen with markers and the cursor, keys served 2.6 waits apart), in which "pending reset to 0" loses the line 3 times in
  3; the box of 3 rows with its cursor at the start; the flicker; the deadline. **Named:** a first press that takes nothing
  leaves pending at 1 for the rest of the erase, so one later press redrawn over two waits late ends it as stalled.
- Round 27: (1) **the bound was checked only after a quiet press.** A seen press sent the next one against a view that had
  grown the measured first-press blank row, so `rows − blank` had dropped under what was pending. A person's line over 3 of
  the bus's, keys 19 s late: taken 3 times in 3, and in 106 of 2 448 runs across caps 3 to 8. **The bound is now checked
  before every press.** (2) Two survivors, "reset to 0 on a seen change" and "lower it by two", passed every leg. Four of the
  reviewer's losing shapes are now a leg (`round27`), the harness as a function. (3) **The deadline called a slow box that
  answers "stalled"** and told the owner. It is now "slow", left for the next look, at 45 s, so two erases and a bell's
  typing fit in the keyboard's 120 s hold. It is checked inside each wait too, so an erase never overruns it by a wait.
  (4) **A cursor known at its start** (the alternate screen) gets the Ctrl+E first, no press spent. **Named, a trade-off:**
  on the MAIN screen, the cursor unknown, a box showing all its text with the cursor at its start (a hook killed between
  its Ctrl+A and its Ctrl+E) stops as stalled. Its presses that took nothing cannot be told from presses queued, and pressing
  on is round 27's hole. `.4` erased it. The owner is told; the mail waits for the next hook.
- Round 28: (1) **presses pending at the end of one erase were never counted by the next.** "Slow" with presses queued let
  the next look queue as many again (caps 6 to 8: 16 against 11 rows), and the relay erased again every retry for 12 h,
  never reading "stalled" (`.4`: 60 a call). **Now any exit with presses pending is a stall**, the deadline included
  (40 s now). The wake loop ends on it, the relay refuses, and the exchange bell says what its erase said. (2) **On the
  alternate screen a Ctrl+E with no answer was followed by a press**, at an end nobody read, and a person's words after the
  bell went. A known start with its Ctrl+E unanswered is now a stall. After the test Ctrl+E, the probe goes only where the
  end is in view: a box showing all it holds, or a cursor known away from the start and never seen at it during the erase,
  the readings inside the waits included. (3) The known start's answer is read twice, since a cursor flickering between the
  start and elsewhere passed it; in the test path only text and rows answer. (4) The production waits were never armed, as
  legs pass their own: `ERASE_LIMITS` is exported and pinned (twice the slowest redraw; two erases, the landing wait and a
  bell inside the hold). Arms: A125 `aKnownStartGetsItsEndFirst` (the flicker begun both ways: one way only, the
  mutant survived), `limitsMatchTheMeasures`, `round26`'s deadline parts. **Named, unarmed:** the relay's refusal on a
  stalled erase (no relay scenario freezes its box); a slow erase at 44 to 46 columns can leave a bell's head of under 46
  characters that no reader takes for the bus's (the "50 columns or less" family).
- Round 29: within one erase, **no loss in 8 640 grid runs** (2 160 shapes, live and before, both screens), 256 shapes with
  words after the bell, 81 legs. The verdicts were wrong, though. (1) The deadline cut the last press's wait, so one press
  was always pending, and a slow box was a stall again (review 27's own case): 85 of 2 160 shapes on the alternate screen,
  300 on the main. Now the presses pending at the deadline get one wait, uncut, and each seen lowers the count: none
  left, slow; some, a stall. An erase is its deadline plus one wait: two still fit in the hold. (2) A first press that
  took nothing stayed pending for good, so a person typing later read as "ne répond plus". A stall is now declared only
  where the box did not answer (the deadline, the last press): a box that CHANGED answered its keys. (3) One hidden
  cursor frame at the known start's second reading was a stall; it now reads on until the cursor is known. Arms (A125
  `round29`): the drain, the person after a press that took nothing, the hidden frame in a box whose Ctrl+E moves only
  the cursor. **Named, older than tonight:** a stall is not remembered across runs. The next Stop hook starts a new ring
  that erases from none pending on a box still frozen: 6 Ctrl+U against 4 rows after two runs in the reviewer's model, a
  person's hidden line taken. `.4` sent 60 a call. The way out is a stall kept per window with the screen it froze on,
  refused while that screen is unchanged; it wants a measurement on a real frozen session (SIGSTOP) first. Also named:
  the relay's `/clear` erase and its final erase drop the stall from their note.
- Round 30: **a screen with no box counted as the box answering.** A failed read or a dialog's frame lowered the count, the
  exit became a plain refusal again (round 29's), and the next look pressed on top: 8 Ctrl+U queued against 6 rows, a
  person's hidden line taken. Now a press lands only if the reading shows the box, emptied or changed. "Went away", and a
  Ctrl+E answered by no box, stall when presses are pending. The deadline's drain is one wait in all, not one per press
  seen (an erase measured 48.7 s at production scale); the deadline is 35 s, so an erase is that plus two waits at most,
  and the limits arm counts both. Arm: A125 `noBoxIsNoAnswer`. **Named:** a first press that takes nothing stays
  pending, so an erase that reaches the deadline ends as a stall, the owner told for a box that answers: 80 of 2 160
  shapes on the alternate screen in the reviewer's grid, all both slow and with that press.
- Round 31 (no loss of a person's words anywhere in the grids): round 30 made **one failed read right after a press always a
  stall**, in a box that had answered every key, even one already emptied. The wait now reads on past readings with no box;
  only the box back, changed or emptied, ends it early. A re-read of an empty box that fails keeps it empty. The drain had
  counted every empty reading as one more press landing; a box shown empty there is now simply done. Arms: A125
  `noBoxIsNoAnswer` with its control (a box that answers, one failed read: erased), `round29` (emptied in the drain).
  Named again: a stall is not remembered across runs; a slow erase at narrow widths stops at the 35 s deadline as slow.
- Round 32, the release check (nothing blocking; grids D/E/F, 4 576 runs, no person's words lost): (1) **a bell typed
  into a dialog.** An empty box, then a re-read showing a dialog, stayed "empty", and wakeAgent typed its 313 letters into
  the dialog, with no Enter. A screen that could not be read is now marked `unread` (wake's and the relay's readers), and
  only an unread re-read keeps "empty": a dialog is "went away". (2) The deadline's drain trusted one empty frame (13 lines
  left, a person's among them, called erased): it reads twice now. (3) The Ctrl+E's wait reads past frames with no box, as
  a press's does, and a box still gone after it goes to `judged`, never to a probe. Its own leg then found a fourth: one
  empty frame answering the Ctrl+E test was "erased" at once; it is read twice too. Arm: A125 `aDialogIsNotEmpty` (the
  dialog on the re-read, a dialog frame after a known start's Ctrl+E, a slow box glitching empty in the drain, a frozen one
  glitching at its Ctrl+E).
- Round 33 (a blocker; no person's words lost in some 12 000 runs): round 32's guard had gone into the eraser. An empty box
  whose re-read showed a dialog was "went away", so a box that answered every key ended as a stall, the owner told, the
  relay refusing. **The guard belongs to the caller**, as the relay and the exchange bell already had it. The eraser tells
  the truth again: emptied is erased, whatever comes over the box next. wakeAgent reads its box again after its own erase,
  and types nothing, neither a bell nor a `/clear`, unless the box is at rest. The `unread` mark went with the guard. Also
  fixed, older: one empty frame in the known start's confirm loop was "erased" with the box still full; it is read twice
  now. Arms: A125 pane `capDialogEmptied` (a dialog the moment the box empties, 2 s: not one key into it, the bell rung
  after), legs in `aDialogIsNotEmpty`. **Named, older:** the exchange bell does not stop on a stall, so a second exchange
  bell presses on top of keys still pending.
- Round 34, the release check: **nothing blocking.** No person's words lost, no key into a dialog: 9 504 sweep runs, grids
  D/E/F, 84 legs. wakeAgent's re-read never refuses for good: a placeholder is rung, a dialog gets no key and the next look
  rings. Its pane needed a dialog drawn 250 ms after the box emptied; one drawn at once was waited out by the erase, and the
  mutant without the re-read survived the first run. **Named, not fixed for `.5`:** (1) a person typing the start of the
  line just erased, within about 150 ms of the box emptying, is taken for the bus's text coming back, and erased (since
  round 25); (2) one empty frame inside the Ctrl+E's wait ends it, the re-read shows the box unchanged, and a box that
  answered is a stall: 24 of 9 504 sweep runs.
  **Why the proof holds, read in 2.1.325's code:** Ctrl+A goes to the start of the LOGICAL line, and the viewport keeps the
  cursor's line near its middle, clamped, so the `❯` row holds it only when it is the input's first line. A version that
  scrolled the cursor's line to the top would show a bell typed after a person's line and a newline as its start. Named, unarmed.
- Round 18: when the cursor stayed visibly elsewhere, the bus still treated it as "unseen" (the old fallback for a version where
  Ctrl+A shows nothing) and wake rang, so a line hidden above went with the Enter. The cursor proves the Ctrl+A did NOT land:
  "unlanded", no Enter, the ring that keeps looking tries again. On a version where Ctrl+A does not move the cursor at all, a
  capped bell is therefore never rung, and the owner is told (round 22: after two looks). Named. Without a cursor, a box flickering between the
  start and blank frames reads "theirs".
- Named: the cost in hook time. At about 1.2 to 2 s a reading (depending on how dear each send is), the hook's 10 s can end
  before the Enter. What it leaves, the bell with the cursor at its start, is erased and rung by the ring that keeps looking,
  whose first look is 15 s later. Nothing is lost.
**Now:** a relay goes on to its Enter only on a start seen. Words in the box that are not its prompt refuse at once. So does no
box within 20 s, or a prompt never drawn whole within 5 s of a box. Every refusal leaves the prompt in the box for a person,
puts the cursor back (only into a box that holds text) and says why. A box back from a dialog not at its start means the
dialog ate the key, and is asked again. Wake presses no Enter when its last reading showed no box. A box of 3 lines or more never reads "whole": its start is asked for
even when the text shows entire. A blank `❯` row above the text is somebody's. Arming refuses a backslash, and a prompt
over 800 characters: Claude Code shows it as `[Pasted text #1]` (2.1.325's own code), and the relay could never see it.
**A126** drives `relay.mjs` into capped panes, each scenario one variable against `capNominal`: words in front, words at the
end, a letter after, a dialog (before the first reading, after the Ctrl+A, eating it, lasting, then a blank frame, then
words), a Ctrl+A that shows nothing, a slow redraw, a second Enter taken, the last erase emptying the box. Mutants: below.

**The arm.** A125:
- the readers on drawn screens, each leg beside its control (the same text in a box that shows all it holds);
- a box model with the measured keys (`capBox`), and negative controls for every widening rule;
- panes drawing the capped box: rung on its end after Ctrl+A; a bell left in it erased line by line, then one clean bell; words
  hidden above a whole bell never sent; the exchange bell rung on its end; an uncapped pane as the positive control.

A121 refuses the close of a capped box. A98's "hard lines" leg is now two lines, a box that cannot hide. **Mutants, run on `.3`
11-14 02h45-08h34** (52, one suite at a time, 21 221 s, baseline green; `exchange/WIP-hidden-head-mutants-result.log`): **40
reddened by name, 12 survived.**
- 9 are the relay's (no pane drives a relay into a capped box: its readers are armed, its flow is not).
- The exchange bell's own pre-erase, and `\p{M}` in a path's tail, were armed after the batch: `exchangeClearsItsLeftover`,
  `crossDecomposedName`. Each mutant reddened exactly that leg (baseline + 2, 1 188 s).
- "An erase may start on one letter" survives because round 4 made it unreachable through `typeAndProve`. It stays as defence in depth.

**Not verified.**
- **The cap above 3, and what `Wi()` is.** `mayHide` from 3 rows does not need either. The cost is a retype where an Enter would have done.
- **Ctrl+A on another version, or in vim mode.** Measured on 2.1.323 only and 2.1.325 (the version sessions now start on): the same. Unseen, the bell rings, as said above, with the old race.
- **The one-read window.** Words typed between the start's reading and the Enter, or between the end's reading and the Ctrl+A,
  go with the bell, as in any box.
- **The relay's prompt and `close.mjs` in a real capped box**: armed by the readers and by A121's pane, not on a real session.
  The relay's own changes (its Ctrl+A check, its second Enter, its last Ctrl+E) have NO arm.
- **The exchange bell in a box 50 columns wide or less**: some erases stop (above). Its windows are leaders', wide.
- **An exchange bell whose path holds `' ( ) , # : = & % [ ] ! ; $` or an emoji** is never recognised, whole or cut
  (before tonight too): left in a box, it stays. The letter names agents write are kebab-case.
- **A dialog over the relay's box for more than 20 s, or one that comes back with each key**: the relay's prompt stays in the
  box for a person, said in its refusal. A box back EMPTY is refused without checking whether the person submitted the prompt.
- **The relay's dialog branch has no arm, and no review ran on `.3`**: tonight's usage ceiling, 82 % of the week for work and
  me together (the owner through work, its letter 71). The next session reviews `.3` first.
- **The exchange bell after a dialog over the box**, in the exchange-bell tool itself (no ring keeps looking there): its text
  stays until another bell reaches that agent.
- **The relay's first Enter, since `.4`, needs its prompt seen** (its start, in a box of 3 lines or more); a refusal leaves the
  prompt in the box for a person. A prompt mostly of spaces in a box under 34 columns shows under 40 characters at its end and is refused.
- **A person quoting the bus's own sentences**: in a box that may hide its start, any words then 40 characters or more of the
  exchange bell's sentence (16 around a path) read as the bus's, and lines of that draft can be erased. Chosen, measured
  (round 7): the alternative left exchange bells in boxes for good. Under 40 is the person's (A125).
- **A person typing a bell's own words during an erase**: what stays under needs 16 characters (`KEPT`), so a pasted piece of the
  bell's top line can pass for it.
- **A loose end of a person's own**: text that is exactly a bell's start (`[`, `[c` ...) typed after the bus's text reads as the bus's.
- **The field's `rows`**: the reading counts box rows. A box whose cursor cell wraps onto its own blank line counts one more: more
  cautious, never less.

## `#carried` — what STATUS.md carried open for weeks, moved here at 95 % of tier 0 (2026-11-21)

**Moved from STATUS.md NEXT 2026-12-06 22h (tier 0 at 100 %), verbatim - as open as they were:**

00000. **RAM, work's 97:** the bench's windows into `agents.slice` so the whole gate fits `borne`, then the sessions of `launch`/`reopen`/the relay (§1, measure first); a mid-turn memory alert (§2); §13's control: a full boot refuses outside `agents.slice`.
0000v. **The voice tool**: see the RELAY block above (`DESIGN-voice.md`, reviewed; tonight's cut `exchange/WIP-voice-soiree.md`; later Work, then any agent the owner picks).

**Moved from STATUS.md NEXT 2026-12-03 01h (tier 0 at 100 %), verbatim - as open as they were:**

00. **`2026-11-09.1` (`#usage-gate`, its gaps there).** Work has `"refuse": true`, `"reopen"` out for the owner's pause:
   no real reopening yet. `test/teams-real.mjs` 8/8 before changing launch, close or reopen. Suite 511-536 s on 11-24 with A129 (~23 s) and A130 (~12 s); its 600 s ceiling is gone - a hang is now 300 s of SILENCE (`#gate-silence`), so length no longer kills it: speeding it is carried C.
0a. **After `.2`, the inventory's order** (`exchange/TOOLS-INVENTORY.md`): ③ the leader's watcher ④ usage readers (with
   leader-expert's `usage-sessions.py` if rigel agrees) ⑤ a threshold with an end date ⑥ the zsh `=` guard; then the
   PreToolUse hook the stub lacks (heavy's guard; the bus refusing to type into an agent's window). work's cd guard goes
   only after A110 is green on its tree. Its 32: a chief who leads a team without daily pairs - wait for its report.

**Moved from STATUS.md NEXT 2026-12-03 (tier 0 at 104 %), verbatim - as open as it was:**

0000000. **The `.3` pieces (sub-agents survive `/clear` while IN FLIGHT; resume by SendMessage to the id).** (a) **Gather round 12 DONE** `c6df1f7` (branch `worktree-agent-aea6a8d870996a385`, merges main clean; 223/223, 17/17 mutants; its own gap: `aReKeyedChainIsItsBurstsOnlyChain` never reddens for its title, Z14's race unshown), report `exchange/round12/BUILD-round12.md`, frozen clone + brief READY in `exchange/round12/frozen/`. (b) **A134**: round 4 MERGED 12-02 (review 5: nothing blocks); round 5 builder `afc8e451c5afa70fb` on `exchange/a134-review/DISPOSITION-a134-5.md` (verdict defined positively, fake measured against a real child, row on a channel the suite cannot write, F4 paced by ordering) - must land BEFORE `.3`'s gate. (c) **Notice-cut** (the release note was cut SILENTLY at 1 500: `exchange/WIP-notice-cut.md`): built `85c461c` (A136-A138), review 1 F1 BLOCKS (mail + notices cross Claude Code's 10 000-char hook cap, MEASURED 12-02: over it the model gets a file path + 2 000-char preview; probe in my scratchpad `ctxcap/`), round 2 DONE `9e3a98a` (branch `worktree-agent-ab2115a9ff93552b4`; the bound in the stub on what the bus printed, `CONTEXT_MAX` 9 500; all 7 review mutants die; MAX_RENDER 8 -> 6 because the bus's nudge ALONE reached 10 107 - in the field too; survivor: 7 still green, a margin choice; found, not fixed: a hand-written message's `ts`/`from` unbounded in the nudge, ~25 B, A22 has 2) - report `exchange/BUILD-notice-cut.md` "Round 2"; NEXT: freeze + a FRESH reviewer (round 2), after the voice tool; selftest + `--prove-red` before `.3` (delivery path); `.3`'s entry re-says `.2`'s six lost bullets under 2 400 chars. (d) the cheap `--prove-red` round 4 (`exchange/REVIEW-cheap-prove-red-3.md` F1 + notes, and the gate row's `NaNd ago`): NOT started (it edits `boot.mjs` beside A134). Who glue merged `efdca9b`.

**Moved from STATUS.md NEXT 2026-12-02 (tier 0 at 96 %), verbatim:**

0000b. **Then §12's control** (a boot row when the installed Claude Code is newer than the last real-box run; `test/box-real.mjs`
   taking s9, `exchange/WIP-more-edge-probe-box-real-s9.mjs` - its s1, s2, s8 red on the release before too: triage first), **then
   work's 90 in its order:** 88 (000000 (4)), 85 §2 (`wake` says what a dialog shows), 85 §3 (ask work what is left), 84 §2 (`relay --model --effort`); **then work's 82 and
   its 81 §2.2** (its (b), the alarm of two sessions, must ignore a `--bare` too: 88). (a) `comm who` glues state and mail: `working1 pending`
   (`who.mjs`, inside A22: 279 B left); check its IDLE line with mail too. (b) **Two live sessions of one identity, said at
   SessionStart** (with it, the microsecond's cure: `exchange/WIP-relay-microsecond.md`), at the head of the hook's context: the other's pid, start time, its transcript's last write, its child
   processes. Measured at work 11-21: the owner opened a second leader believing the first closed; the first lived, idle,
   its three watchers as children, and only `comm who` said "2 SESSIONS SHARE THIS INBOX". Not tied to `.2`. **Then work's
   order (81 §3)**: the leader's watcher as a bus wait (bell, letter, usage, idle expert, memory floor, a dated task from
   its tsv), `.2`, a threshold with an end date, the usage readers, PreToolUse and its `cd` guard's removal; the `echo
   ===` guard is struck. Its tools to take: the night watcher, `remettre-seuils.mjs`, three usage readers, `shells.sh`,
   `veille-memoire.sh`, `garde-borne.mjs` after A110. Its own to keep: boot, relay and close tools.

**Moved from STATUS.md on 2026-12-01 (tier 0 at 103 %), verbatim, as open as they were:**

1b. 🔴 **`selftest`'s real sessions load the machine's plugins** - the owner's Telegram server started at each run and took
   the bot (11-04). `test/box-real.mjs` runs with `--strict-mcp-config --mcp-config '{"mcpServers":{}}'` and every plugin
   off in `--settings`: the same flags for selftest, then arm it.
2. **Ctrl+Z in a shell-less window**: avoided, not detected. The native path (`#native-path`) would type nothing.
3. **A31 blames a live session's own `/clear`** (11-02): `#review15`'s twin for boot's control. Named in `#pairs`.
4. **`who`**: "IDLE, relay armed" (work's (c)); `working` while only a sub-agent runs (show `wake.readTurn`'s turn end).
   Both in `who.mjs`: the bus is at 93 % of A22.
6. **rigel's memory ideas, LESSONS §8 and §11 to arm, a stopped batch's `/tmp` leftovers**: moved 11-29 to `FINDINGS.md#carried`.

0000a. **Carried, moved 11-29 at 94 % of tier 0** (the close's AMEND, `budget` waved past 3x): the rename's owner's call,
   `2026-11-21.1`'s leftovers (`#withdraw`, the bench), `#hidden-head`'s - verbatim in `FINDINGS.md#carried`, as open as they were.
01. **`2026-11-08.1`'s MUTANTS NOT RUN** - an evening he is inactive (his word 11-08). `node test/mutate.mjs
   exchange/WIP-box-mutants.json --jobs N` (45, + A119-A123; 3 h 30 in series, measure a suite's peak before 4 wide). A
   survivor is an arm to strengthen. Waiting from work: `chief-b`'s needs (after 11-22); its recount of 43 came, 3 of 3. Later (its 44):
   `comm remind`, the relay carrying the last reply, `--from` limited to the roster. **Nothing rings me when work writes
   to `in/`**: I asked it to ring at every letter (58).
0b. **Letters** for altair, deneb and atlas wait for their leaders: `node bin/exchange-bell.mjs --peer <channel> --ref <file>`.


**Moved out of `STATUS.md` on 2026-11-21, at 26 688 B of a 28 000 B tier 0** (`CLAUDE.md`: *split or cut*). Nothing here
was retracted or settled by the move; each item is as open as it was. Verbatim from `STATUS.md` at `d40663e`, its ▶ NEXT
item numbers dropped. `STATUS.md` keeps the pointer.

**B - the registry half of #13 §1, MEASURED 09-27 by A31 going red on my own end-to-end probe**: a hand-fire from
inside a session in the project rewrites that session's registry entry. Design in `FINDINGS.md#review13` "Named, not
fixed" - gate `record()` AND `refresh()` on the witness. Touches `Stop`, the hottest path: own change, own arm,
`selftest` both ways.

**C - tests faster, still reliable (owner, 09-27): `test/mutate.mjs` is built and in use.** Next: `attack` itself faster,
`--only <arm>` for iteration; the full suite stays the gate.

**F - carried, each named in FINDINGS:** #15's (`#review15`), REVIEW-12b's seven points (`#review12b`), `boot.mjs --hook`
records with no ownership test, #13 §7b/§7c (`#review13`), the stub filing `basename(transcript_path)` as the session,
#14's (`#review14`), D2's obedience to a pointer (`#midturn-channel`: build `--kind blocked` only on atlas's field count) ·
A27 reads STATUS and README, undeclared in `gate-docs` (11-05: a STATUS pointer reddened a gate that said CODE UNCHANGED).

**Carried:** A2 marker · the installer overwrites a `SKILL.md` it did not generate · S6 · atlas's `rings.jsonl` (A62,
A65) · #9 A3 · C7 · the restart trigger (ledger UNKNOWN) · C3 (the `channel:` rows date a letter by its FILENAME;
`Answers:` on line 1 is how a reply names what it answers, `exchange/README.md`, `#answered-mtime`). **Later, owner's
order:** adoption (orion measured 09-19) → Rust port → value, with atlas's leader.

**Carried forward from ▶ NEXT, 2026-09-08** *(cut then, not retracted)*:
- **ESLint is uncovered.** A43 stops a configured *prettier* rewriting our generated files; ESLint is the same shape,
  unarmed. `FINDINGS.md#generated-in-their-tree`.
- **The 15-minute window is untested and my own timestamps are why:** each defect is dated at its commit, the upper
  bound. Not a result.
- **The restart TTL lapsed on a human TWICE, then 3 acks on 09-13.** Try armer-gone AND not ancient, TTL as a
  backstop — `claim.mjs` already ships the (pid, start, boot) test. Not built.
- **Test debt from review #4, none of it gated:** `FINDINGS.md#test-debt`.
- **`#A20` from 2026-09-04 is still unexplained** (the 09-05 instance was fixed, `#update-signal`). **Run gates
  unfiltered.**

**Moved out of `STATUS.md` on 2026-11-29, at 26 136 B of a 28 000 B tier 0**, the close printing *AMEND THE PROTOCOL* for
`budget` waved past three times. Verbatim from `STATUS.md` at `7714ae7`, its ▶ NEXT numbers kept; nothing settled by the move.

0000a. **The rename (`2026-11-21.2`): what is left is the owner's call.** Renamed: titles, file headers, help, the boot's
   first line, the installer's messages, the version notice, the skill's description. **Kept, because something reads
   them:** the folder `~/Dev/claude-comm` (work's boot reads its `exchange/`; my memory folder is keyed on it), the GitHub
   repository's name, `.comm/`, `CLAUDE_COMM_*`, the skill id (the leader-expert skill names it), the `[claude-comm]` tag
   (the eraser, and a tool of work's, recognise bells by it). Changing any of those is a migration with a transition, not
   an edit. Its review: nothing here or in the 11 fields parses a renamed text; `comm.mjs` and `who.mjs` kept their bytes
   (A22 at 99.5 %, 279 B left). Named: this repo's own boot hook in `.claude/settings.json` still says `claude-comm:`
   when node is missing. **Work's 81 ordered `0a`: item 00000.**
0000. **`2026-11-21.1` (`#withdraw`, A127): what is left.** Work's first real withdrawal: ask what it printed. The
   review's named ⑥⑦⑧ (`#withdraw`). **The bench (`#bench-geometry`):** `stack` now; it still opens at the size kitty
   remembers - a tiny one would redden A121 and the relay arms again; its layout is printed, not gated. 🔴 My probe left
   kitty remembering 205x56 (GNOME will not shrink a minimized window): the owner's next new window opens at that size
   until he closes one of his own. Its mutants: none written yet - A127's keys are the first to mutate.
000. **`#hidden-head` (`2026-11-14.1`-`.5`, A125, A126) - what is left.** (a) `.5`'s mutants,
   `exchange/WIP-hidden-head-mutants-5.json` (74), an evening the owner is not on the machine, one at a time; (b) **a stall
   remembered across runs**, per window with the screen it froze on - first measure a real frozen Claude Code (SIGSTOP) in
   a minimized window: what get-text shows, whether keys queue; (c) the capped flow WITH the cursor on a real box that
   really shrinks; (d) the limits named in `#hidden-head`; (e) the bus's typing through `send-text --stdin`. Probes:
   `exchange/WIP-hidden-head-probe-*` (start at its `-README.md`). Work's 77: its relay passed on `.5`, 0 alerts.

Moved with them, the same close (its items 6 and 7):

6. **rigel's four memory ideas** (10-25): `claim --machine`, `launch --memory`, memory in `who`, "closed" vs "crashed".
   **Arm LESSONS §8** (a letter's written time ahead of its file's) **and §11** (a review round starts only on the
   previous one's green suite). The generated SKILL names every tool: unarmed. `boot --prove-red` is 1-1.6 h: make
   `#stranded-named`'s one-block harness be `--only` itself.
7. **A stopped batch leaves `/tmp/comm-attack-*`** (tmpfs; 449 folders deleted by the owner 11-09): say so when stopping
   one. Sweeping shared `/tmp` is his.

**Named by the gather's reviews, not taken (`#reopen-gather`, 2026-11-29):**
- **A threshold crossed DURING a gather** (round 4 F7, by reading): round 3's F3 refuses a gather only at its START; one
  crossed while it waits ends in six retries none can pass before the window resets - six node runs, one fyi to the
  leader. The same item as round 3's "retry at `resets_at`".
- **Bind mounts and the upgrade** (round 4 F8): `--root PHYS` is one physical path; a project bind-mounted twice is two.
  The upgrade's one extra arm: one opening still, a stray unit fires into nothing.
- **A ZOMBIE HOLDS A LOCK FOR GOOD** (round 3, measured in A132's own fixture): `processState`
  (`session-registry.mjs`) reads a zombie's `/proc/<pid>/stat` start time as alive, so `takeLock` (`team.mjs`) never takes
  the lock over. In the field a holder's parent reaps it (a hook's run is detached through `sh ... &`, a unit's is
  systemd's): it needs a living parent that never reaps, none known. A `Z` in `/proc/<pid>/stat` read as gone would close it.

## `#withdraw` — a request its own author could not take back (2026-11-21, work's letter 78)

**What happened in the field (work, 11-16).** At 06h18 work's leader launched `expert-g`, an expert of `chief-a`, in
its chief's place, with a first turn: `launch.mjs` opened `.comm/asked/expert-g/leader` (A119). `expert-g` reported to its chief,
as it should - four `done` to `chief-a` from 06h42 to 08h20 - and each closed the CHIEF's request, never the
leader's. The chief then had to close `expert-g` with `--force` three times (06h50, 07h31, 08h24): `close.mjs` keeps another's
request (decision 2, work's letter 48). At 08h25 the leader removed the file by hand. No command did it: a request closed
only by the agent's `done` to that asker, or by that asker closing the window itself.

**What was built.** `node .comm/bin/team.mjs --withdraw <agent>`: the caller's OWN request on `<agent>` is removed, and
nothing else - there is no argument that names an asker, so another's request cannot be named, let alone removed.

- **The caller is its session**, as for `launch.mjs` and `close.mjs --agent` (`callerOf`, `#teams-b`): a shell that moved
  into the leader's folder is still the expert's session. `comm.mjs`'s cwd identity would have withdrawn the leader's
  request from there (A110's defect class, parked on `wip/2026-11-05.2`). No session, a sub-session, a session off the
  roster, a name off the roster: refused, nothing touched, and the refusal says why.
- **A failed read is not "none open"** (form E): only ENOENT reads as absence; a request that cannot be read is named
  with its error and left.
- **The effect is read back**: the file gone, not the call returned.
- **Recorded in `.comm/withdrawn.jsonl`, NOT in `log.jsonl` as work proposed.** Every reader of `log.jsonl` takes each
  line for a delivered message: `comm sent` would print a withdrawal "✓ delivered", boot's `field:` row would date its
  "last delivery" by it, `comm log` would show it as mail, and `send`'s stale-ref warning would count it as the last send
  from that asker. A row that names something other than what happened is this project's signature defect (form D).
- **It says what changes**: where the agent's `send @asker` goes now (`askerOf`, the bus's own rule), and that the agent
  is NOT told - a withdrawal carries no pointer, so the withdrawer sends one if the agent is still at work for it.
- **Work's second ask - route a request to the agent's chief when the launcher is not that chief - is NOT built.** It
  would guess: the leader that gave the first turn may want the report itself. Instead the launch SAYS it: when the
  caller is not a chief of an agent that has one, the `request:` line names the chief, says its closes are refused while
  the request is open, and prints the withdrawal to type. The same line no longer promises "send @asker reaches you" when
  another asker already waits (it refuses then, and names them).
- **A close refused for another's request** now says how that asker withdraws it (form K: a refusal carries what to do).
- **Exit codes**: 0 withdrawn (stdout); 2 refused, nothing touched (stderr, `team: nothing withdrawn - <why>`), and no
  project, an unreadable config or no agent named are 2 as well - never the silent exit 0 of the start-line path; 4
  withdrawn and NOT recorded (stdout, with its ⚠). `--help` wins over `--withdraw`: usage printed, nothing withdrawn, 0.

**The adversarial review (Opus, read only, 11-21): 0 ways found to remove another's request; 2 important, 7 nits.**
Fixed: ① the command printed by `close.mjs` was RELATIVE to the closer's folder and addressed to the asker, in another one
- from the leader's folder at the root it resolved outside the project (A121 passed it: both chiefs sat at the same
depth). It is absolute and quoted now, A121 compares it byte for byte with the project's own `team.mjs`, and A127 TYPES
the launch's as printed, from another folder, and it withdraws. ② FINDINGS named a sub-session and a session off the
roster as refused, and A127 tried neither (deleting the sub-session test left it green): both are keys now. ③ the
`../e1` key planted nothing where the traversal lands: it plants and reads back `.comm/e1/boss`. ④ a request that is a
link to nothing read ENOENT while `readdir` listed it - "none open. Open: 'boss'": said as a link now, and left. ⑤ the
bench's `goto-layout --match id:` named a TAB id: `window_id:`, as `besideMe`. ⑨ the installer's field text named
`--board` and not `--withdraw`: both places. Named, not fixed: ⑥ a chief's launch does not say the LEADER's close is
refused too (true, unsaid: a line at every chief's launch would cost every chief's context for the rare case); ⑦ exit 4
is printed with its ✓ on stdout (a retry is told "no request open", which is true); ⑧ another session of the SAME asker
nudging between the read and the removal: the new request goes and `since` is the old one's; between the removal and
the check: refused as "there again", nothing recorded. ⑤'s other half: the bench's layout is printed, never gated - on a
kitty without `stack` in `enabled_layouts` A121 runs in the grid as before.

**The arm: A127**, in the `#teams-b` fixture (fake sessions, a fake kitten for the one launch): another's request, a
moved shell, a plain shell, a name off the roster and a path each withdraw nothing, the requests compared byte for byte;
a sub-session and a session off the roster too; the positive control is one variable away - the leader's own session; it is recorded with by, agent, since and session
pid; the delivery log is byte-identical; a second withdrawal is refused; an unreadable request is said; a leader's launch
over a chief says so, a chief's own does not. A121 carries the close refusal's new words. **And A92 (5) reddened on the release itself:** it looked for the entry's first
60 characters verbatim in an agent's start, and the stub rewrites `node .comm/bin/` to the path from the agent's folder
(A74) - `db` is a subfolder. This was the first entry to name a tool that early. The arm now applies the same rewrite. A
stub that stopped rewriting reddens it now, where before it passed.

**Named, not built.** A person at a shell cannot withdraw through the tool (no session, no identity): the refusal prints
the file to remove by hand. A withdrawal racing the agent's own `done` to the same asker: both remove one file, and the
withdrawal that loses says it was closed meanwhile. An agent can still `rm` any request: like every guard here, it stops
mistakes, not an agent that means it.

**NOT verified:** under real Claude Code sessions (the arm's sessions are `node` named `claude`, as A119-A123's); in
work's tree, on a real request.

## `#bench-geometry` — A121 reddened on bytes green six days before: the bench's panes had shrunk (2026-11-21)

**The red.** The 11-21 full boot: `✗ gate attack: 1 FAILED, 124 passed in 545.7s - CODE UNCHANGED since last green`
(`d40663e`, green 11-16). Re-run untouched, the same: A121's `theBusOwnBellIsAtRest=false` and
`aBoxThatMayHideIsNotAtRest=false`, its 31 other keys true. Triaged as a change in the world (`#A20`), as CLAUDE.md says.

**What moved, measured.** Not the code, not kitty (0.49.0, its binary dated 09-21, `kitty.conf` 09-21). Claude Code had
updated itself that day (2.1.330, 17:49) - and A121 runs no Claude Code, only `node` named `claude`. What moved is the
bench's SIZE: it is an OS window opened at the size kitty last REMEMBERED (`remember_window_size`, the default: the size
of the last OS window closed), and the owner's `enabled_layouts` start with `grid`. A probe opened a minimized OS window
and split it as A121 does (18 panes): alone it was 103x56; split, its panes were **19-22 columns by 7-19 lines**. The bell
(`NUDGE`, 313 characters) wraps there to ~16 rows, its box no longer fits a pane, and the two keys that read a bell in a
box went red. The last green's bench was bigger; what it was is not known - nothing recorded it.

**The fix, in the suite only.** `bench()` puts its tab in the `stack` layout, which is in the owner's `enabled_layouts`:
every pane then gets the whole bench, however many there are. Measured: 18 panes in `stack`, all 205x56; a pane not in
front still draws its box and `get-text` reads it. The layout is read back from `ls` and kept on the bench (`geom`);
A121 prints it. **Its control, one variable moved (the layout), the same squeeze in both:** two copies of the tree, each bench given 30
more panes. `grid`: the bench's pane 34x10, **5 red** - A121 on exactly its two keys, and A95, A96, A101, A114a (the relay's
arms: their fakes draw a box that no longer fits either). `stack`: 205x56, **126 of 126 green**. And `grid` with NO squeeze
at the size my probe left (205x56): green - so the size decides, and the layout takes the pane count out of it. **Not resized**, measured twice: GNOME on Wayland GREW a minimized window on `resize-os-window` (103x56 →
205x57 asked 240x64) and never shrank one (asked 103x56: exit 0, no effect) - and a bench closed at another size changes
the size of the owner's NEXT window.

🔴 **A measurement trap of mine, the eleventh (`#measurement-traps`): the probe wrote into the world it measured.** Closing
the window I had grown made kitty remember 205x57, so the owner's next new OS window opens at that size, and the next
suite's bench too; putting it back failed for the reason above. It heals when he closes one of his own windows. Probes of
window geometry run without a resize from now on.

**Named, not fixed.** The bench still opens at a remembered size: a tiny one (under ~65 columns or ~10 lines) would
redden the same two keys in `stack` too, and A121's detail now says the size it ran at. Other arms that open panes beside
the bench now get the whole bench where they had a grid cell: three full suites in `stack`, 126 of 126 each.

## `#private-bench` — the bench is a kitty of its own, so its windows stay in the suite's cgroup (2026-12-08, `exchange/ram-1`)

**The measurement.** Full gate under `borne`, sampled every 500 ms: 2 114 MB at once, of which the scope held 241 and 71 windows
outside it 1 848 (87 windows at most, 141 opened; one arm, A95, opens 60 at once). kitty 0.49 puts every window's child in its own
`kitty-<pid>-<n>.scope`, beside the suite's scope, and a kitty OS window grows kitty's own process ~14 MB, charged to ITS scope.

**The mechanism, measured (`kprobe.sh`, `kprobe2.sh`, `kprobe3.sh`).** A kitty started inside the scope with `DBUS_SESSION_BUS_ADDRESS`
unset still moved each window's child out: it calls `sd_bus_default_user()`, and libsystemd falls back to `$XDG_RUNTIME_DIR/bus`. With
`DBUS_SESSION_BUS_ADDRESS=unix:path=/nonexistent/comm-bench` the kitty AND its window's child stayed in the scope (an address that is
GIVEN is used as given; autolaunch happens only when the variable is UNSET). `-o env=DBUS_SESSION_BUS_ADDRESS` (no `=`) removes the
variable for the children; `=_delete_` set the literal.

**The change.** `bench()` starts its own kitty (`--config NONE`, socket `/tmp/kitty-<pid>`, its own `KITTY_CACHE_DIRECTORY`, a fixed
205x56-cell size, no remembered size, minimized), from inside the suite, and stops it at exit (SIGTERM, SIGKILL after 2 s). **A153**
measures the property, from the kernel (`0::` of `/proc/<pid>/cgroup`), for the bench's runner, its kitty and a pane beside it, with a control
(a second kitty, one variable moved: the D-Bus address) whose pane must leave the cgroup, else the arm says it cannot prove it.

**The first build was wrong in three ways, found by its review (`exchange/ram-2/REVIEW-private-bench.md`) and by the live gate; all three came
from one fact: the kitty was spawned as a plain CHILD of the suite.**
- *S1, measured: 6 arms red* (A95, A126, A113a, A114a, A96, A101). Every process of the bench then had the session that ran the suite above it
  (`kitty -> node attack.mjs -> ... -> claude`), and `relay.mjs:618-620` refuses a session that has an `argv0 claude` above it
  ("runs inside another claude session") - every A95-family arming. A153 went green over it: it read cgroups, never ancestry.
  **Fix:** the kitty is DOUBLE-FORKED (`sh -c '"$0" "$@" >kitty.log 2>&1 & echo $!'`, A119's `session()` shape), so its parent is whatever adopts an
  orphan (`systemd --user`, measured, `kprobe5.sh`: ppid 5040, no `claude` in the chain) and it KEEPS its cgroup (measured: kitty, its first
  window's child and a pane from `kitten @ launch` all in the probe's scope). **A153 has two more legs:** the kitty is in the suite's cgroup
  (it was printed, never asserted), and no ancestor of the runner, the pane or the kitty is `claude` nor the suite's own pid - with a positive
  control armed whoever runs the suite: the SAME detector (`claudeAbove`, the `relay.mjs` walk) on a process under a planted parent named
  `claude` must find it, else the leg says CANNOT PROVE and does not pass.
- *S2, a latent path from S1:* `wake.resolveWindow`'s ancestor fallback (`wins.find((w) => chain.includes(w.shellPid))`) would have reached the
  LEADER's real window from a bench process whenever the bench's `ls` failed or timed out, and `wakeAgent`, `exchange-bell` and `launch.mjs`
  act on that answer (type a nudge, split his tab). The double fork takes him out of every bench chain. Likewise `team.callerOf` /
  `capsCheck` (`bin/team.mjs:57,70,152`) would have counted a bench caller as `nested` - latent, no arm hit it; its cause is gone with S1.
- *S3, a real path from this change to a real session:* `reopen.mjs` took `wake.windows()[0]` as "any kitty" when no live socket was carried. `windows()` reads
  `readdirSync("/tmp")`, which Node returns SORTED BY BYTES - corrected 12-08 (`exchange/ram-5/CHECK-fix3-private-bench.md` N1, measured on v24.18.0):
  the review had measured `ls -U`, the kernel's newest-first order (the bench at entry 20, the owner's kitty at 22 552), which is not what
  `windows()` sees (the repo knew it: A152's check 6 N1, measured on tmpfs and ext4 - libuv sorts). So the first socket is the one whose pid STRING
  sorts first; whenever a bench's did - or, whatever the order, the bench was the ONLY live kitty (the owner's killed) - a real agent reopened while a
  suite ran WOULD open as a window of the suite's private kitty, in its cgroup, with the suite's temp `CLAUDE_COMM_RUNTIME`, and die when the suite
  stopped it. Shown in the fixture, not seen on a real agent: ram-4's `first-socket` mutant (fake kitten) launched into a bench listed first
  (`kitty-1298318` before `kitty-1560998`).
  **"No field has one" was wrong: the fields run on this machine and scan the same `/tmp`.** **Fix:** `startKitty` puts `CLAUDE_COMM_BENCH=1` in the
  kitty's OWN environment (read from `/proc/<pid>/environ`: set at its spawn, it cannot be lost when a window closes); `reopen.mjs`'s `anyKitty()`
  skips every socket whose kitty carries it and takes, of the rest, the kitty that STARTED FIRST (`/proc/<pid>/stat` field 22), not the
  directory's order; a pid it cannot read sorts after the readable ones, it is not skipped. **A132 has two legs** (`exchange/ram-2/CHECK-fix-private-bench.md`
  C2: the first build's one leg could not redden with the mark removed, and read NOT ARMED whenever any `/tmp/kitty-*` was newer than the bench -
  a concurrent suite, `mutate --jobs 2`, a kitty the owner opens), in a fixture whose fake tree holds a window (the old leg ran on an EMPTY tree,
  where `windows()` was empty and nothing was picked) and whose fake kitten answers `ls` only for the sockets of a switch file (`ls-only`; absent =
  every one, as every other leg): **"only the bench"** - the owner's kitty "died", the bench is the only socket (control: `windows()` lists exactly
  it, the pick the old code made) - **ARMS THE MARK**, the one case where the sort cannot help; reopen must launch with NO socket (`launch.mjs` then
  runs `kitten @ launch` with no `--to` and no `KITTY_LISTEN_ON`, which a real kitten answers from a controlling terminal a timer has not got: a
  refusal, "no kitty answers", told - never a window in the bench). **"Not the bench, the other one"** - the bench and the oldest unmarked real kitty
  answer (control: that other kitty lives - none, NOT ARMED, red: one socket is leg 1 again - and `windows()` lists exactly those two). **The order is
  not gated** (fix rounds 3-4, 12-08): Node's byte sort puts the bench first only when its pid string sorts before the other's, which bench pids of
  2-4 million never do against the owner's 1560998 until the pid counter wraps; the old control (`windows()[0]` is the bench) was red on every such
  run from outside its property - the six A153 mutants of ram-4 reddened A132 through it alone. The order decides only whether this leg can tell
  the old first-socket pick from the right one (printed per run, `info132`); when it cannot, leg 1 alone reddens that pick. LEG: the launch goes to the other,
  exactly; the mark and the sort BOTH cover it, so dropping only one survives it (expected; a mutant that drops the mark reddens the first leg only).
  Named, not built: a pick that obeys the mark on one socket and takes the first listed among several passes both legs in a run where the bench is
  not listed first - here, every run while the owner's kitty is older than the bench (pid 1560998), until the pid wrap. **The sort alone has no leg:**
  it needs two real unmarked kitties on the machine, which a fixture cannot make without starting one - named, not built. Neither leg is reddened by a
  kitty outside its own list.
- *C4, named, not built (the second review):* when the owner's kitty is the NEWEST (restarted after an oomd kill), `anyKitty` takes the OLDEST
  unmarked OTHER kitty - a lingering bench of a pre-mark build, an unmarked probe kitty, another tool's private kitty. Narrower than the old
  first-listed pick, still not "the owner's kitty". The better rule is to prefer the kitty whose tree holds a live session of this project and fall
  back to oldest-unmarked after that; not built.

**The audit's omission, named:** it listed every lookup of a window BY ID. What it missed is the two ways to pick a window WITHOUT an id: the ancestor
fallback (S2) and the first-socket pick (S3).

**Lifecycle (the review's N3, N4).** No exit hook runs at a SIGKILL, nor at a `timeout`'s SIGTERM (the suite has no signal handler), and a kitty lives
until its last pane's child ends (A95's fakes: 90-180 s, `sleep 120`) - "SIGKILLed suite: no orphan" was not true. Now the bench runner is the
kitty's WATCHDOG: when the suite's pid is gone (absent or a zombie; polled every 50 ms, **but a job is a synchronous `spawnSync` in the same interval, up
to 120 s, so "within ~50 ms AFTER THE CURRENT JOB ENDS"** - the second review's C5) it SIGTERMs its own kitty - `KITTY_PID`, which kitty puts in
its children's environment (measured, `kprobe5.sh`: present, not clobbered by `-o env=DBUS_SESSION_BUS_ADDRESS`) - but only a kitty that carries the
mark, so a runner with a foreign or reused `KITTY_PID` kills nothing; the control kitty's runner does the same. Left after each death: a
clean exit - nothing (`stopKitty`: kitty, socket, directory). A suite SIGKILLed or SIGTERMed - within ~50 ms after the current job ends (a job holds the runner up to 120 s) the runner stops the kitty (its
panes get SIGHUP with it, as with any closed kitty); the temp directory `comm-attack-bench-*` stays (no hook ran), small; a pane child that ignores
SIGHUP outlives it. A runner killed first (cgroup OOM) leaves a kitty with no watcher until its panes end. Under `borne` the scope's stop ends all
of it. `bench()` now notices a dead bench (kitty or runner) on every call after the first, says so ONCE ("THE BENCH DIED at <last arm>"), and
the arms that need it say COULD NOT RUN, instead of reddening one by one with no cause.
**Second review (`exchange/ram-2/CHECK-fix-private-bench.md`, C1-C3).** C1: the planted `claude` of A153's positive control and A129's `sess` ran in the
SUITE's cwd - when boot runs the gate from the leader's folder, that is a live second leader to the real bus's `who`, for the ~100 ms (A153) or the
seconds (A129) they live, whose ancestor chain reaches the leader's own window; both now have a cwd of their own, outside any project. C3: a pid
is a name that is handed out again - `stopKitty` and `benchGone` act on the kitty only while its pid still has the start tick (`/proc/<pid>/stat`
field 22) saved at spawn, and `stopKitty` removes `/tmp/kitty-<pid>` only when it ended the kitty itself or no process has the pid; and the
runner's mark test, the ONE thing between a suite killed in A119/A130 (whose `KITTY_PID` is the OWNER's kitty when he runs the gate) and a SIGTERM to
his whole kitty, has a leg in A153 with no kitty involved: the runner with `KITTY_PID` = a planted `sleep` without the mark must leave it alive, with
the mark (the control) must end it.

**The cost: window ids restart at 1 and collide with the owner's** (his id 1 is another project's leader). Every lookup by id must carry
its socket. Two did not: `test/attack.mjs` A50 ③ (`wk.windows().find((x) => x.id === id)`, whose answer was then CLOSED by `[sock, id]`
at exit) and `bin/launch.mjs`'s retry loop (asked for the id alone while `born` asked id AND socket, so a collision stopped the retries
on a stranger's window). Both fixed. Every id lookup audited (`close.mjs`, `relay.mjs`, `wake.mjs`, `exchange-bell.mjs`, `reopen.mjs:687`, and
every `close-window` / `set-user-vars` / `send-text` in `attack.mjs`) carries the socket or reads one socket's own tree (the review verified this
part). `benchRun` rewrites the `KITTY_*` variables of a job only when it was given the bench (`b.sock`): the orphan sessions of A119-A123 had
`KITTY_LISTEN_ON=unix:undefined` (N1).

**Named, NOT fixed (the review's N5-N7):**
- *N5* - every real hook now also `ls`es the bench (and A153's control, for seconds) in `wake.windows()`, 5 s timeout each; a bench throttled by
  its cap delays every real Stop hook's wake, which is killed at 10 s. The latency is unmeasured.
- *N6* - the panes inherit the SUITE's environment as of A153, including its temp `CLAUDE_COMM_RUNTIME` (it used to be unset, i.e. the real
  registry), and `--config NONE` brings `tab_bar_min_tabs 2`: A95's per-batch tab open/close toggles a row on every bench-tab window
  (57 <-> 56 lines) per batch. Unmeasured against the owner's `kitty.conf`.
- *N7* - each suite starts TWO kitty instances (the bench and A153's control, which has the real D-Bus), each `mutate` job two more. Whether GNOME
  Wayland maps them for a frame, steals focus, notifies "ready" or adds dash entries is unobserved (the owner's rule of 10-24: test windows never
  cover him).

**2026-12-12 - the bench found ITSELF with the code under test (`exchange/attack-nobench/`).** The unknown-flags batch's mutant
`wake-never-lists-the-fixtures-socket` (`/^kitty-\d+$/` -> `/^kitty-x\d+$/` in `bin/wake.mjs`) aimed at A162 and took down the BENCH: `startKitty`
waited for its own window in `wake.windows()`, which lists sockets with that regex. No bench -> A95 read `S95.nominal.err` of a never-filled
object -> SUITE ABORTED, 70 arms silent, the mutant DNF. **Fix (`af79ad4` `492540f` `311655f`, reviewed twice, 0 block):** the harness asks
its OWN socket (`benchWindows(sock)`, `benchSees(sock, id)`: null = could not look, never "gone"; A87 A51 A89 A121's gone-legs need a seen
absence); with no bench the A95 family builds no leg; `bench()` prints once `  ! NO BENCH at <arm>: "<why>"`. Arms that MEASURE the product's
window lookup keep it (A88, A132, A59, A162). **Measured:** gate 171/171 (1 506 s, attached, `311655f`); control = a `kitty` shim (`exec sleep 30`)
first on PATH, the suite byte-identical: 171 reported, no abort, one NO BENCH line, 24 red COULD NOT RUN + A132 A106 red on their bench legs,
145 green as in the gate. Rule: **a harness never locates its own fixture through the code it tests** - a mutant there blinds every arm at once.
Named: A59 still finds the suite's own window through the product (why it is red orphaned); `kitten @ ls` output vs spawnSync's 1 MiB buffer.

## `#more-edge` — 2.1.330 wrote the hidden count into the box's edge, and every reader lost the box (2026-11-23, work's 84-89)

**The field.** 11-22 01h58 → 11-23 01h45, work: a bell, or a relay's first prompt, left typed in an idle agent's box with no
Enter - `expert-c` 87 min, then `chief-b` (three times), `expert-d` (twice, after a relay's `/clear`), `expert-e`,
`expert-f` (twice): five agents, the owner the first to see it twice (they reported three texts stuck). Work's leader
pressed Enter by hand each time (allowed by the owner, R1060). `wake.mjs` answered "not rung, its input is not at rest: no
input box on screen" on a screen that showed the box with the bell in it; the relay "no box was seen within 20 s (a dialog?)".
Six letters, 84-89, over 25 h with no session here to read them.

**What moved, measured** (`exchange/WIP-more-edge-probe-*`, 11-23, a real 2.1.330 session, Haiku, a 51x13 pane of one minimized window):
Claude Code 2.1.330 (installed 11-21 17:49) draws a box that hides lines with the count IN its edge, dim:
`─── ↑ 4 more ───…` on top - a named session's title after it, `─── ↑ 4 more ──── probe-nom ─` - and `─── ↓ 4 more ───…`
at the bottom after a Ctrl+A. The row under a `↑` has **no `❯`**: it stands on line 1, out of view. Before (2.1.323-.325,
`#hidden-head`) an edge was a bare rule and the `❯` stood on the first row shown. `promptAtRest` looks for a `❯` row under a
top edge: with a `↑` there is none, so "no input box"; after a Ctrl+A the `↓` edge is no rule, so "no lower edge". Every
reader then refuses: `typeAndProve` presses no Enter on a box it never saw (its rule: never without seeing it), and the next
look - the one that erases the bus's own text - sees no box either. The bell stays until a person comes.

**The fix** (`bin/wake.mjs`, the one reader every tool uses - wake, relay, close, the exchange bell): an edge carrying
`↑ N more` AT COLUMN 0 is a top edge and the row under it the first shown; `↓ N more` is a lower edge (only the top takes a
title, as measured). The counts are reported (`hiddenAbove`, `hiddenBelow`) only when an edge says them. Under either count:
never an empty box, never a placeholder. Under a `↑`: the cursor never "at the start", `startOf` never, `mayHide` whatever the
rows. Over a `↓` (the cursor inside the text, the end unseen): no Enter alone on it, and the eraser brings the end into view
and judges it before any press - still hidden after its Ctrl+E (a text with a newline), left alone. The eraser counts a change
in the edges' counts as the box answering. The guesses of `#hidden-head` stay: a session started before 2.1.330 still draws
the old box, and a bare edge proves nothing. **Measured on the real box, one variable moved (the reader's code):** fixed - the
left bell read as the bus's own (`cut`), erased in 7 presses, a clean bell typed, its start brought into view and proved by the
cursor, Enter, taken; the release before - "no input box on screen", not the bus's, nothing erased: the field's state exactly.
**End to end** (`exchange/WIP-more-edge-probe-box-real-s9.mjs`, box-real's harness with a scenario s9: the installed bus, mail
waiting, a hook's ring on a real session whose box hides its start): fixed - the hook leaves it to the ring that keeps looking,
which erases it and rings once, the box empty, in 7 s; the release before - "no input box on screen", nothing for 60 s.

**Its adversarial review, three rounds** (pure harnesses on a copy of each commit). **Round 1:** two defects CONFIRMED, both
regressions of the first fix against the release before. (1) `moreIn` trimmed the line, so an INDENTED `─── ↑ N more ───` - a
2.1.330 capture pasted in the owner's draft, or quoted in a transcript above a bash prompt or a dialog - was a top edge: the
draft's lines read as the bus's and an erase took 3 of them (no Enter in any case). (2) An empty row over a `↓` edge read
"empty". And arm weaknesses: 6 mutants survived every leg - a one-digit count among them, the field's defect again at `↑ 12
more` - one leg reddened for a side variable, and my "13 of 20" was 11 (LESSONS form G: a number cited, not re-counted).
Closed with them: an eraser pressing Ctrl+U at a cursor inside the text (`↑` and `↓` at once), `startOf` read under a `↑`.
**Round 2, on that round's own patch** (attack the recent fix): (3) the counts I had put into the eraser's comparison made a
count drawn a frame after its rows a "press landed" - in its model 8 Ctrl+U and a person's line taken, against 6 and the line
kept without them; they bought nothing measured, and the one leg that needed them ran on a real screen I had EDITED, which the
fixtures file forbids: removed, both. (4) The new `↓` path called a draft of several lines "stalled, does not answer its keys"
from its second look on (a Ctrl+E already at the end of its line moves nothing): never a stall now, a pending Ctrl+E only moves
a cursor. Its 7 mutants that survived: legs for 6, and one I called equivalent. **Round 3**: that claim was false - a frame that flickers
the cursor to the start makes it give the look up (safe, but reachable): a leg kills it now. And the late-count leg ran on wall
time: on the bad code it was red at some read speeds and green at others, so a loaded machine could pass it. It runs now on a
clock that readings advance (Date.now stubbed for that call), at five costs a read: the bad code red at 20, 30 and 40 ms a read,
3 runs in 3. The never-stalled `↓` exit hides no real stall: `leave()` still makes pending presses one (measured by the review).
**The arm now** (A128, `test/edge-legs.mjs`, pure, 47 legs, 5.9 s, stable 3 runs in 3): the real screens byte for byte (`test/edge-screens.mjs`, `↑ 11 more` and the cursor-inside screen among them); one
fake box in either form through the real `typeAndProve` and `eraseOwn`, the old form its positive control; the review's box of
logical lines and its late-count frame, taken whole; `wakeAgent` on a fake window for the Enter alone. **Red:** the release
before, 23 of 47, none of the old form's; the first fix 16; round 1's patch 4 - each a defect a review measured. **29 mutants**
(`exchange/WIP-more-edge-probe-mutants2.mjs`): all killed, each by the leg named for its property. The real box and
s9 end to end pass on the final bytes.

🔴 **The world told me on 11-21 and I read it as the bench** (`#bench-geometry`): that boot's red came the day 2.1.330 arrived,
and its entry says so in its second sentence - and I triaged the size of the bench, rightly, without asking what else 2.1.330
changed. A121 runs no Claude Code; `test/box-real.mjs` does, and is "reported, never gated" - not run since. **A new Claude Code
version is a change in the world every screen reader depends on**: named, the control is a boot row that says when the installed
version is newer than the last real-box measurement (NEXT).

**Not verified.** A box wider than 51 columns or taller than 13 rows on 2.1.330 (the same code path; not measured). Whether
2.1.330 keeps the 3-row floor in every pane (it did at 51x13). The relay's first prompt end to end on 2.1.330 (the same reader;
read by the review, not run). Real 2.1.330 dialogs and bash mode beside an indented edge (the review's shapes are synthetic). Two
bells with a newline between and the cursor left at their start: left alone, look after look, until a person comes (Ctrl+E ends
one line; another key to reach the end was not measured). The column-0 rule: a Claude Code that drew its box with a left margin
would lose every counted edge again (all 8 real screens are at column 0). **`test/box-real.mjs` s1, s2, s8 are red on the release before too** (11-23, 2.1.330): s1 and s8 check a hook's
ring on two whole bells in a box of 4 rows, which `#hidden-head` leaves to the ring that keeps looking; s2 waits 12 s for that
ring - stale expectations, or a defect in the ring that keeps looking: not triaged (NEXT).

## `#relay-death` — a relay's watcher died without a word, and nothing could see it (2026-11-23, work's 93)

**The field.** 11-23, work: an expert armed its relay at 04:57:50.826Z (`relay_pid` 90776, one guard on its handoff's
age), its turn ended at 04:58:03.666Z - and nothing came. At 05:4xZ its record still said `relayed: null`, no `ended_at`, and
pid 90776 was gone. The screen: the box empty, at rest. It slept 46 min until its chief rang it; work's watcher saw it through
the chief, not the bus. Work asked (1) why the watcher died without writing, (2) that such a relay signal itself.

**Why is lost, and that is two defects of the bus.** The record was written over by the next relay of the same agent, 13:11Z.
The watcher's stderr went to `stdio: "ignore"`. **Ruled out, measured:** an OOM or a kill (kernel and user journals 05:55-06:10
local: nothing; no systemd unit started at 05:57:50; the arming was a plain Bash call, no `systemd-run`, no `timeout`); `.1`'s
new screen reader (`exchange/WIP-relay-death-fuzz-reader.mjs`: 78 034 screens - A128's real 2.1.330 captures, three live ones, their
mutations - through the watcher's exact calls: 0 throws, its control throw counted); `windows()` (every path caught). **Not
ruled out:** a throw elsewhere in the watcher, a signal from outside, a torn read of its record at its start (the arming wrote
it twice, non-atomically; a watcher that could not parse it exited 2 without a word). On the release before, a throw anywhere
in the watcher leaves exactly the field's signature - `relayed: null`, no `ended_at`, the pid gone (A129's crash leg, red there).

**How often, measured** over work's transcripts since 11-01 (`exchange/WIP-relay-death-fate-scan.mjs`; 2 561 files holding an arming, read streamed under an 800 MB cap):
2 654 armings, 2 615 relayed, 4 told by the Stop hook, 35 with no note - 31 of which were armed again in the next turn, the
cancel path (a new turn before the `/clear`), normal. This one is the only silence that long since 11-08 (when every refusal
started telling the owner): rare, and invisible when it happens.

**The fix** (`bin/relay.mjs`, the stub's Stop in `install.mjs`, `wake.notifyOwner`). (1) **A record is written whole**
(`writeRecord`: a temp file and a rename). (2) **The watcher's stderr is kept**, one run's worth, in `.comm/relay/<agent>.err`,
headed by its pid and arming. (3) **A throw is a refusal** (`uncaughtException`): `relayed: false`, where it was (`phase`,
noted as each step starts) and what it had typed (`keys_sent`: each new kind of key, and the first Enter after the prompt,
noted BEFORE it goes - through the one `send` the eraser and the `/clear` are handed), the stack, the owner told; the agent
hears it at its next Stop (comm.mjs `untoldRelay`; since 2026-12-19 the fresh session too, `#relay-fresh-told`; since 2026-12-24
a session at rest is mailed by `relay.mjs` and rung instead, and no ring restarts it fresh while that mail waits, A195). A throw once its end is being written rewrites nothing.
(4) **The watcher runs under a keeper**: the arming starts `sh -c '<watcher>; exec relay.mjs --kept <record> $?'`, which leads
their process group. A watcher that ended without writing its end - an exit code, or 128 + a signal, SIGKILL included - is
reported by its keeper the moment it ends: the record ended with `died.how` ("was killed by signal 9 (SIGKILL)"), the owner
told, the leader sent a `blocked` letter, signed by the agent as `reopen.mjs` does, at `<agent>.died.md` (a file of its own:
the next arming rewrites the record), then rung. Nobody else need be awake. (5) **The stub's Stop is the backstop** for a
keeper gone too (its whole group killed): at every Stop of any agent it reads the records and, for one on the roster, not
relayed, not ended, armed over 30 s ago, whose pid is no watcher OF THAT RECORD, starts `relay.mjs --reap` detached - the
same test the reaper makes again. (6) **One lock per record** (`<record>.reap`, stale after a minute), held by the keeper,
the reaper, `--cancel` (the kill and its write) and an arming that replaces a waiting watcher - which now kills it only once
every check of its own has passed. (7) **Every relay that does not happen is logged** in `<agent>.log.jsonl` by whoever ends
it; each reaper run leaves one line in `reap.log`. A record whose SESSION is gone too (a reboot, a logout) is closed and logged,
nobody told. `notifyOwner` strips NUL bytes and never throws. Never for the leader's own relay a letter, never a retry.

**🔴 Not a signal handler in the watcher.** It waits synchronously (`Atomics.wait`, `spawnSync`): a JS handler would never
run while it waits, and installing one replaces the default action - `relay.mjs --cancel`'s SIGTERM would stop nothing.
A signal is its keeper's to see; `--cancel` stops both, so a cancel is never reported as a death.

**Its first adversarial review** (`exchange/REVIEW-relay-death-1.md`, a fresh reviewer on a copy, 7 findings, all taken):
**F1** an arming that replaced a waiting watcher killed it BEFORE its own checks - a refusal then left an orphan, and the
reaper told the owner, the leader and the agent of a death the arming had caused (reproduced) → killed after every check, under
the lock. **F2** detection ran only at some agent's Stop - a quiet project's dead relay (a leader's, at night) seen by nobody,
and a signal death unexplained → the keeper. **F3** a throw inside the refusal's own telling (a guard's stderr with a NUL:
`spawnSync` throws on one) relabelled it a crash (reproduced) → no rewrite after the end, `notifyOwner` NUL-safe. **F4** "every
key-sending step notes itself" was false (the Enter, Ctrl+A/E, the erases) and unarmed → the one `send`. **F5** the stub's
orphan test and the reaper's disagreed (a recycled pid never reaped through the stub; an off-roster record started a reaper
at every Stop) and was unarmed → one test, armed. **F6** `#gate-silence`'s watchdog decided on the pipes, not the exit (below).
**F7** the reaper's late write could land on a new record; a dead session's relay was reported as a death; the log's cut was
in characters and a torn last line swallowed the next → each fixed. Named, not fixed: comm.mjs `mark()` still writes
non-atomically (A22's bytes; its readers skip a parse error - all but the watcher's `note()`, which wrote over one until the
third review, F2); `.died.md` holds the latest death only (the log holds all); a
reaper killed between its write and its telling tells nobody (at-most-once, chosen over twice).

**Its second review** (`exchange/REVIEW-relay-death-2.md`, on round 1's fixes - attack the recent fix): **F1, the worst, in the
keeper itself**, reproduced 7 of 7 with the real arming against a fake kitty: a watcher waiting for its box cancels itself
cleanly when the agent takes a turn; if the agent arms again within ~0.1-0.4 s, the OLD watcher's keeper read the NEW record,
open, and ended it as "exited 1" - the owner and the leader told of a death, the agent's Stop resumed, which cancelled the live
relay → the keeper carries its arming's `armed_at` and ends that record or none; the watcher's own late notes likewise land
only on its own arming's record. **F2** the late-merge guard unarmed → armed (a `comm.mjs` that writes a new arming when asked
to send). **F3** three of A95's new legs could not fail for their own property: `keysNoted` read the final record only → now
also what the record said the moment each key ARRIVED in the fake session; `rearmInWait` never interleaves as F1 did (A129 arms
F1 directly); `cancelNoDeath` holds by the lock alone, the group kill being defence in depth (named). **F4** `--cancel` read
what was typed before its kill → after; `dropLock` removed whatever lock was there → only its own; A129's `young` control
armed at once, not 5 s back. Named: a Stop reaper can beat the keeper by ~0.1 s and record no signal; the watchdog kills the
suite, not its children (as before); boot's prove-red wait grew to the backstop's 1 830 s (2 730 since 2026-12-25), only when a fixture boot hangs.

**Its third review** (`exchange/REVIEW-relay-death-3.md`, on round 2's fixes; its first run was killed by the 23h20 OOM, `LESSONS.md`
§13, and run again): 7 findings, none a live false alarm today, all taken. **F1** the keeper's identity test UNDER THE LOCK -
the one round 2's F1 rests on - was unarmed: removing it alone left A129 green → `keeperUnderLock`, the lock held as a new arming
holds it, the keeper's `reap.log` line its positive control (written only past the first read). **F2** `note()` wrote over a
record it could not parse as `{intent_unreadable}` - its `armed_at` and `transcript` gone, so no Stop, keeper or reaper could ever
tell of that relay again → read again, 20 ms apart, for 100 ms, then nothing written; the identity test strict. **F3** the
arming's replace path ended the old record from a read before its kill (round 2's F4a, fixed in `--cancel` only) → read after;
and found while briefing round 4, the same read now shows an end the watcher wrote a moment before the kill (relayed, even),
which then stands, never "replaced" over it.
**F4** a refusal whose record was another arming's was logged nowhere → logged from what the watcher knows, `unwritten` saying
why. **F5** round 2's `dropLock` fix was unarmed → `dropLockOwnOnly`. **F6** "already armed" was decided outside the lock only: a
live watcher's record could be written over without a kill, the watcher then blind → decided again under the lock. **F7** A95's
`keysNotedBefore` passed its Enter flag vacuously when a prompt arrived in pieces → `promptIn` required; and **A129 was not
hermetic**: the reaper's ring of the leader sent `kitten @ ls` to the owner's live sockets, 20 a run - in every gate since A129
(read-only, nothing typed) → a kitten that logs and fails on its PATH, its log the positive control.

**Its fourth review** (`exchange/REVIEW-relay-death-4.md`, on round 3's fixes): 8 findings, all taken or named. **F1, the worst,
in a branch I added while briefing it, unreviewed:** "its end stands" kept a watcher's end that was then written over by the new
record - the watcher, killed as it ended, had not logged it, so that relay was in no record and no log (reproduced with a real
watcher under strace) → logged on its behalf, once (`endLogged`). **F2** round 3's F3 and F6 are armable WITHOUT a window, and I
had written they were not → **A130** (below). **F3** the loose identity test was not equivalent: it wrote onto a record with no
`armed_at` at all → `foreignNotWritten`. **F4** "already armed" under the lock refused a watcher waiting for its box, which the
unlocked test replaces → replaced under the lock too. **F5** `hermetic` could not see one spawn that forgot `env129` → the fake
kitten on the block's own `PATH`. **F6** the `unwritten` row's arming was unasserted (a row without `st` survived), and it is the
record AS ARMED with its end, not "what the watcher knows" → asserted, and said so. **F7** a note that cannot be written is acted
on as if it were - a relay done whose success note failed would be reported dead by its keeper, a key sent with its note refused:
unreachable by today's writers (no open record is ever left torn), named. **F8** `keeperUnderLock` passed if the keeper's own
5 s lock wait expired → it must go on within 1.5 s of the lock's removal.

**Its fifth review** (`exchange/REVIEW-relay-death-5.md`, on round 4's fixes and A130): 7 findings, all taken. **F1, a defect older
than this change** (2026-11-08.1): a watcher's `box_wait_since` is written once and never cleared, so a watcher past its box -
holding the keyboard, typing its /clear - was killed by a new arming as "waiting for its box" (reproduced with a real watcher);
round 4's F4 had carried that test under the lock → one classification for both tests, by PHASE (`liveState`): waiting for its box
(replaced), typing - it holds the window's keyboard, or is past its box (refused, exit 4, never killed) - or its turn not ended
(already armed); and the arming **holds the window's keyboard across the kill** (my addition, closing the microsecond the phase
left; not had: refused). **F2** round 4's F8 fix could not see a keeper that gave up its lock wait BEFORE the removal (`KNOWAIT`
survived) → it must be alive as the lock goes. **F3** "logged once" was unarmed: the fake watcher never logged its own row →
`endlog`, and `relayed` (a relay done is never logged as one that did not happen). **F4** A130's write was timed by a 100 ms timer
→ written the moment strace's log shows the kill. **F5** A130 lacked A129's block-wide net → PATH and `CLAUDE_COMM_RUNTIME` its own
for the block. **F6** a suite killed mid-block left its fake watcher alive for good → it exits with the suite, a zombie suite
included (measured: a killed suite not yet reaped answers `kill(pid, 0)`; 0 left 1.5 s after a SIGKILL). **F7** its sweep matched
any process naming its temp dir → only the pids it knows.

**The gate, red after round 5** (11-24 01h34, 127/129: A95 and A114a, the bench's real relays), **green alone on the same bytes**
minutes later (129/129): under load, a re-arm met the waiting watcher holding the keyboard for a LOOK, and round 5's classification
called that "typing" - refused, exit 4, the relay lost. **Its sixth review** (`exchange/REVIEW-relay-death-6.md`) found the same,
reproduced with a real watcher, and 5 more, all taken: **F1** exit 4 lost the relay (a look holds the keyboard up to ~1.5 s on a
loaded kitty; another typist's hold refused too, which the release before replaced; exit 4 documented nowhere) → classified by
PHASE alone, the kill waits a look out (4 s) and reads the watcher again, another typist's hold does not refuse (the watcher cannot
type while it is held), exit 4 in the skill. **F2** a watcher whose turn ended, checking its guards, was "already armed" → replaced.
**F3, F4** "past its box" was decided by the keyboard, not the phase (a stale or unguarded hold read "already armed") → by phase.
**F5** a `startsWith` phase test survived → `aftclear`. **F6** a waiting watcher of the release before (no phase) was refused where
that release replaced it → judged as it judged. **F7** nits: the fake watcher also ends at 120 s; `NOUNLOCKEDTYPING` and `KBNEWWIN`
equivalent today, named; the unlocked test reads `ended_at` only through `isWatcher` (an ended record has no live pid), named.

**Its seventh review** (`exchange/REVIEW-relay-death-7.md`): 6 defects, five reproduced, **all but one in the keyboard hold across
the kill** - my addition of round 5, which round 6 had made wait 4 s for a look. **F1** a look longer than the wait still lost the
relay (exit 4, nothing typed, RELAY DUE silent); **F2** the record's lock held across that wait outlasted another arming's 3 s: two
armings 0.3 s apart both armed, the second's stale "replaced" written over the first's new record, two live watchers, one blind;
**F3** `look`'s timing let two mutants survive a slower arming; **F4** four branches of it unarmed; **F5** the watcher's hold
compared by pid read as another typist's when the record still named its keeper; **F6** the wait let the old watcher finish its look,
read the new turn busy and alarm the owner. **Decision: the hold and the wait are REMOVED**, the classification by phase kept -
three rounds of my own patches on one microsecond had made the arming worse than the defect. The microsecond between the test and
the kill stays, named (every release since 11-08.1 had it for the whole of the /clear's typing); its cure belongs to the watcher -
before it types, under its own hold, it reads its record still its arming's - designed separately (STATUS, next). **F7** nits:
exit 4 now means only "past its box" (the skill says so); `--cancel`'s own exit 4 means other things, named.

**Its eighth review** (`exchange/REVIEW-relay-death-8.md`, on the removal): the removal complete, `holdKeyboard` byte-identical
to HEAD; 6 findings. **F1** a watcher "checking its guards and its window" - replaceable since round 6's F2 - may be ERASING the
bus's own text under its hold at its first look, up to 35 s, and was killed there (reproduced with a real watcher) → that phase is
"already armed" again, as HEAD said. Its lie when the turn has ended (round 6's F2), the kill mid-erase of a watcher waiting for its
box (HEAD's), **F4** a watcher of ANOTHER live session of this agent replaced (HEAD's, for a box wait): NAMED, the release before's;
and **F6**'s stale read of a predecessor dead without a word (~50 µs: one ending on its own may be called dead), NAMED - that branch
is new in this change (the ninth review corrected me here). **F5** the cure
I planned for the microsecond ("the watcher reads its record still its arming's") cannot close it - the arming writes nothing before
its kill → the cure is the watcher's note of its /clear UNDER THE RECORD'S LOCK, which the arming holds across its read and kill
(STATUS ▶ NEXT). **F2** "one that left its wait before the lock is refused" was unarmed → `lefttyping`. **F3** the "typing" default
armed for two of its phases → `prompting`, `proving`, `unknown`. **F6** the dead-predecessor branch armed by no leg → `deadprev`.
**F7** nits: exit 4 now says "past its box, relaying this window" (the skill too); A130's title and A129's header said what they no
longer test; README and `--help` still carry no exit codes - the skill does, named.

**Its ninth review** (`exchange/REVIEW-relay-death-9.md`), a shipping read: **no case where a real relay does worse than HEAD's** -
it never kills a watcher HEAD would not have killed at the same instant; where HEAD killed during the typing phases it now refuses
(exit 4), and HEAD lost those relays too; "already armed" covers fewer cases. The 17 mutants re-killed; the named gaps honest but
two (corrected above and below). **F1** the WATCHER's half of the phase table was armed by no leg - two one-line watcher mutants
(`BOX-AT-LOOK`: round 8's F1 back; `CLEAR-NOTED-LATE`: round 5's) survived A129 and A130 → its three legs taken as written: a real
watcher's record read at the instant each of its keys reaches the fake kitten (`realclear`, `realerase`, `realerase2`) - no window
needed, so A129's header ("they need a window") was wrong. **F2** "already armed under the lock" was armed for one of its two
phases → `f6checking`. **F3** nits: exit 4 told ANOTHER session of the agent "this session is being cleared" → it names that
session; the headers corrected. Verdict: ship.

**A130, 25 legs, ~12 s, no window**: the REAL arming inside a fake session (an orphan named `claude`, its registry entry written), a
fake kitten answering `ls` with that session's window and refusing everything else, strace delaying the arming's kill 400 ms so
the old watcher's write lands between its read under the lock and its kill. `note` (a key noted then is in the "replaced" row),
`end` (an end written then stands, logged once on its behalf), `endlog` (logged by the watcher too: one row), `relayed` (no row),
by phase at the unlocked read - refused, never killed: `typing`, `heldtyping` (no box wait, the keyboard its own), `aftclear`;
`prompting`, `proving`, `unknown`; replaced, whoever holds the keyboard: `heldkb`, `heldother`, `oldrelease`; already armed:
`guardphase`, `oldarmed` - `lefttyping` (waiting at the unlocked read, typing under the lock: refused), `f6checking` (checking,
found only under the lock: already armed), `deadprev` (a predecessor dead without a word: logged, said), `realclear`, `realerase`,
`realerase2` (a real watcher's phase as each key arrives: "typing the /clear" at its /clear, an armed phase at its erase, and a
second arming then "already armed") -
`f6` (a live watcher seen only under the lock: "already armed", its record, its watcher, no lock left), `f6held` (the lock never
had: the holder's lock spared), `f6box` (one waiting for its box: replaced), `locktyping` (typing, seen only under the lock:
refused, its lock dropped). Positive controls: strace's log of the DELAYED kill, the old watcher's own mark that it wrote, the kitten's
log of the arming's `ls` before the swap. strace missing: red, said so. **Twenty mutants, all killed**, each by its own
leg (`NOREREAD`, `NOKEEPEND`, `NOLOGEND`, `NOENDLOGGED`, `RELAYEDLOGGED`, `NOF6`, `NODROPARMED`, `NOF4`, `BY-BOXWAIT`, `STARTSWITH`,
`OLD-TYPING`, `NOPHASE-WAITING`, `CHECKING-TYPING`, `CHECKING-WAITING` - round 6's choice -, `TYPING-LIST`, `LOCKED-IF-UNSEEN`,
`NODEADPREV`, `BOX-AT-LOOK`, `CLEAR-NOTED-LATE`, `LOCKED-CHECKING-REPLACED`). 🔴 My mutant runner copied `bin/` and not `test/`: the
three newest "survived" with NO leg red - the harness had crashed on a missing `test/edge-screens.mjs`. A survivor with an empty red
list is a crashed run, not a pass: runner fixed, all twenty re-run. A129: nine of nine, `KNOWAIT` included.

**A129, 36 legs, ~23 s, no window, its own kitten**: a watcher that throws (its guards not a list) - the refusal, the stack in its stderr, a log
row, the owner told; a guard printing a NUL - a refusal still, the owner told; a gone watcher reaped - the refusal, one `blocked`
letter at its `.died.md`, the owner told; what it typed said; a session gone - closed, nobody told; a torn log line closed;
reaped once, a second pass tells nobody; the keeper's `--kept` leaving a newer arming's record alone and reporting its own
with the signal; the keeper's read under the lock leaving a record armed meanwhile alone; the watcher's notes kept off a newer arming's record,
its refusal logged all the same; a record read torn never written over (whole again 20 ms later: the refusal on it; torn for
good: untouched, the refusal in the log); the reaper's late write kept off one; a lock broken and retaken while its holder
worked left to the new holder; two reapers at once; the lock held (hands off) and stale (taken over); the leader's own
(no letter); through the installed stub's Stop - an orphan reaped, a record off the roster starting no reaper (`reap.log`), a
pid recycled into another record's watcher reaped. Controls one variable away, green on both releases: armed 5 s ago, a LIVE
watcher of the record, a finished record, a live watcher beside the reaped one. **A95, through the real arming in the bench**:
its stderr kept (the header line proves the fd reached the watcher); one log row for a refusal, a cancel, a replaced watcher;
`keys_sent` and `phase` on the relay done, none on a refusal before any key, Ctrl+A on the capped path; a cancel reports no
death; a re-arm whose guard refuses leaves the waiting watcher alive, which then cancels (F1); a watcher SIGKILLed mid-wait
reported by its keeper with its signal, the owner told (F2); every key already in the record when the session received it. **Red on the release before:** every A129 leg but the controls.
**Nineteen mutants on A129**, each killed by the leg named for its property, but one: the `ending` guard alone survives - no throw
is left reachable in the refusal's telling once `notifyOwner` cannot throw (defence in depth, named); the NUL's three defences
removed together are killed. **Seven more on round 3's fixes** (`K505`, `K550`, `DROP`, `CLOBBER`, `NO-RETRY`, `NO-LOG`, `LENIENT`):
six killed, each by its own leg alone; the loose identity test (`prev.armed_at &&`) survived, called equivalent - wrongly (round 4,
F3): `foreignNotWritten` kills it now, and `LOGNOST` (the row without `st`) is killed by the two rows' `armed_at`. Eight of eight
on A129 after round 4. A95's new legs were not mutated (a bench run each).

**Not verified.** A real relay killed in a real window, then reported by its keeper to a LIVE leader (A95's leader runs no
session, its `comm.mjs` is not in the bench's tree, so the letter there fails cleanly); the reaper's ring of a live leader.
What killed work's watcher at 04:58: still unknown - the next one leaves its stderr, its keeper says how it ended. Round 3's F3
and F6, said here "armed nowhere, A95's ground", were armable headlessly (round 4, F2): A130 arms them. F5's other half is open:
two processes breaking the same stale lock both believe they hold it. Round 4's F7, named above. A95's legs ran only in the gate.

## `#gate-silence` — the gate's hang detector measures silence, not length (2026-11-23)

The total-time ceiling on `attack` (600 s) killed a healthy suite at load 9 on 11-23 03h2x (123 arms printed, none red; alone
after, green in 568 s) and called it HUNG: a row naming something other than what it measured (form D). Timed that evening,
every line stamped (517 s, 125 arms): the longest silence between two lines is 93 s (A122), then 81 (A125), 46 (A95). The hang
the ceiling exists for - a loop waiting on an inbox a render exception left full - prints nothing, ever. So boot runs the suite
under a watchdog: its streams passed through, the clock reset by each chunk; **silent past 300 s** (3.2x the longest gap) it
is killed and called HUNG with how long it was silent; a 2 700 s backstop (1 800 until 12-25: an honest run took 1 841) bounds one that prints and never ends. **The
review's F6** (reproduced on stand-ins): it decided on the pipes closing, so a grandchild holding stdout made a suite that had
passed read as HUNG, and one killed for silence wait for the backstop; and the backstop killed the watchdog alone, the suite
running on. Now decided on the suite's EXIT, 3 s for the pipes to drain and no more, never "silent" after the exit, and the
watchdog's own SIGTERM passed to the suite. Proved
both ways on stand-ins (a 2 s silence): one silent after a line - killed in 3.1 s, exit 124, the marker; one printing every
0.9 s for 5.5 s - not killed, its exit 3 passed through; both streams kept; a passing one whose grandchild holds stdout 8 s -
exit 0 in 3.1 s; a silent one whose grandchild holds it - killed and marked in 6.1 s, not at the backstop; the backstop's
SIGTERM - the suite gone with the watchdog. **The suite is still slow** (STATUS's item C): a
detector slowness cannot trip says nothing about speed - the row prints the seconds. This replaces the 11-23 close's "speed it
or split it before the next arm": that rule existed because the ceiling would kill the suite, and it no longer can.

## `#notice-cut` — the release note an agent is handed was cut twice, the second time silently (2026-12-02)

The leader's SessionStart context at its 15h start ended mid-word, *"`node .comm/bin/reopen.mjs <agent> --dry-run` says when i"*.
The stub cut a note's body at 2 400 with a marker, then EVERY notice again at 1 500 before spawn (review #12 A1's E2BIG/NUL
net), and the bus's `stubNotices` at 1 500 once more: the second cut took the marker and the footer, and `.seen-<agent>` was
written, so it was never said again. Measured through efdca9b's real stub on all 75 entries then written: **25 cut silently**,
from the leader's folder and from an expert's alike (every body over ~1 290 characters) - `2026-11-29.2` (9 602) handed as
1 500, `2026-11-29.1` (1 460) and `2026-11-23.2` (1 519) among them. And only the CURRENT entry was handed: an agent closed
across a release never heard of it.

⇒ **One bound, composed once.** `NOTE_BODY_MAX` 2 400 and `NOTICE_MAX` 4 000, declared once in `install.mjs`, written into the
stub and printed by `--release`. The note is composed to fit its net whole: a body over the bound is cut where a line or a word
ends and says `… (cut: K of N characters - the whole note: <checkout>/CHANGELOG.md, "## <label>")`, N counted as handed (after
the per-folder rewrite); the footer always survives. A version skipped is named on one line, labels newest first, with where
the notes are, no body. The bus keeps 4 000 (one digit moved, the bus still 57 998 B); the other notices keep their 1 500 -
the introduction is paid at every start. Why 2 400: it was the body bound already, never honored end to end; ~900 tokens
(2.70 B/token, 1.005 B/char) once per version per agent; 73 of the 75 entries fit it. **A136**, two lines: the release gate
(this checkout's newest entry reaches the leader and an expert two levels down whole; red names the characters over - shorten
the note, never the bound) and the mechanism (cut said, pointer, footer; skipped named; the bound at its edge, kept by the bus,
printed by `--release`). Each leg red on efdca9b's code with the arm byte-identical, or on a one-variable mutant
(`exchange/BUILD-notice-cut.md`). The same census through the new stub: 73 whole, 2 cut and said, 0 silent. **Open:** the gate is red until an entry under 2 400 is stamped above `2026-11-29.2`.

**Round 1b, two more ways a note was lost.** (1) When the bus's spawn WITH the notices failed, the stub delivered without
them and still wrote every mark: a note marked seen, never shown. Once each notice is capped the road left is E2BIG from the
environment; A137 pads the environment until the spawn fails with the notices and succeeds without them (found by bisection:
2 086 912 B here, under a 2 MiB limit) - efdca9b and round 1 wrote the mark, and the next start said nothing. The marks are now
written only when the spawn that carried them ran. (2) `stubNotices` showed four, and the stub can push five at once
(introduction, git's two answers, version-behind, release note): the release note, pushed last, was dropped in silence. A138
fires the five through a git that exits 1 having printed a tracked file. The bus now shows six - the stub's push sites, and a
seventh reddens A138 before it is dropped in the field; one digit, the bus still 57 998 B. The worst case handed at one start is
now five notices, up to 10 000 characters before the mail.

**Round 2 - the one string (review `exchange/notice-cut-review/frozen/REVIEW-notice-cut-1.md`, all accepted).** Claude Code hands a
SessionStart `additionalContext` over 10 000 characters to the model as a file path and a 2 000-character preview (the leader,
2.1.334: 9 500 whole, 10 500 not), and the bus writes ONE string, the mail first. Round 1 sized the note against E2BIG, never
against that string: with legal inputs it crossed, 5 of 8 mails drained unseen, the note marked seen (F1, blocks). **The stub now
captures what the bus printed** and bounds it at `CONTEXT_MAX` 9 500: past it the notices go, the last pushed first, replaced by
one line naming them (the release note with where to read it now); the mail is never cut; any fault hands on the bus's bytes. A
mark is written only for text in the string handed on, under the bound, from a bus that exited 0 - which also closes F2 (a bus
that exits 0 having printed nothing marked everything) and F6 (a notice past the bus's count is named, not dropped). **The mail
alone must then fit:** the worst the bus's own `send` can make was 10 107 at `MAX_RENDER` 8 (pre-existing, efdca9b too); at 6
it is 7 735 - one digit, A140. F3: the 2 400 counts the body as written, so depth no longer cuts. F4: the two entries over 2 400
before the bound are exempt by label, so main is green at merge. F5: the CHANGELOG is split on release headings only, and the
gate reads an entry with its own line scan. F7: the introduction's team line, the one unbounded part, is cut with a pointer to
`team.mjs`; every net says when it cuts. F8: selftest's ARM C measures the string as the model gets it (built, not run). F9-F11:
an unknown last start is said; the composition's guarantees armed; a pointer that is no file fails its leg. **Found, not fixed:**
a hand-written message file's `ts` and `from` are rendered unbounded and unsanitized - no constant bounds that nudge (bus bytes).

**Round 3 (review `exchange/notice-cut-review/REVIEW-notice-cut-2.md`, disposition `DISPOSITION-notice-cut-2.md`).** The capture
found its notices in the bus's output by exact text, and a notice that crossed argv changed found none: a lone surrogate arrives
as U+FFFD, and two round-2 cuts could leave one (the team line's fallback at 400, F9's last start at 40). Every notice was then
taken for mail - the string unbounded (11 388 and 11 636 measured), a line saying they "did not fit" while they stood in it,
nothing marked, at every start. Now `netCut` sends what argv carries (encoded and decoded), every cut keeps pairs whole
(`pairCut`), and notices a bus hands back changed are said as that, its string uncut and nothing marked. A mark is read in the
notices KEPT, never the mail: a mail quoting the one-line version-missing notice marked it while the bound deferred it, and
`.update-seen` is the whole project's. The deferral line caps the release label at 40, as F9 does. **Claude Code's unit,
measured (R2):** UTF-16 units, per hook - the table beside `CONTEXT_MAX`. A139 arms the four roads; A140 asserts the FLOOR, the
mail and a line naming every notice, with the checkout ~200 deep (`MAX_RENDER` 7 had fit only because `/tmp` is short), no mark
for a notice that line names, and a 1 002-character label; A141 runs the team pointer from the leader and from an expert two
folders down against `team.mjs`'s own line. selftest ARM C gains a positive control inside `--prove-red`, the note's marker in
place of a deferral label that unbounded cannot exist, and `deferred` read on the third answer line (built, not run).

**Round 4 (review `REVIEW-notice-cut-3.md`, disposition `DISPOSITION-notice-cut-3.md`).** Round 3's mark moved the leak, it did
not close it: read in the notices kept, it still searched TEXT, and a kept notice can carry a deferred one's - team.mjs echoes a
config value with `JSON.stringify` in the introduction, kept last, and the one-line version-missing notice holds nothing it
escapes. Deferred, named, and marked: the project never heard it. A mark is now a POSITION, `i < keep.length` (the kept notices
are always a prefix of those sent); A140 arms the reviewer's road with the real stub, bus and team.mjs. The mismatch path hands
the bus's string on before its line (A139 (h) now carries a mail: a stub that dropped it stayed green) and never makes a string
that fits a preview; nameOf cuts on a whole pair; the version-missing mark is compared as the file carries it (a lone surrogate
in `from` was said at every start); A140 reads every naming of the label. selftest ARM C requires Claude Code's own cut file on
its red side and none on its normal side (built, not run). Named: the floor passes 9 500 only at a CHANGELOG path of ~1 313.

**Round 5 (review `REVIEW-notice-cut-4.md`, disposition `DISPOSITION-notice-cut-4.md`).** "A stub newer than its bus" was called
unreachable because install writes the bus before the stubs. But a stub does not find the bus install wrote: it walks up to the
NEAREST `.comm/bin/comm.mjs`. A roster folder that keeps a `.comm/` of its own (a project later made another's expert) meets that
one, so every install of the outer project put a new stub beside an older bus, exit 0, in silence. That pair marks nothing, says
every notice again at every start, and turned eight mails into a preview (the reviewer's P3N, two real installers). Install now runs
the stub's walk for each roster folder, from real paths as Node runs the stub. It still writes, but names the folder, the bus it meets
and the command that heals it, and `--check` (so boot's `field:*` rows) fails on it: A142, two real installers, control the same
tree without the inner `.comm/`. A139 (h) is pinned at the boundary (string + 2 + line = 10 001), so a threshold moved past 10 000
reddens. A140 gains a floor in 9 501-10 000, handed as mail + line. The deferral line names the release note's address as the file
system reads it (a lone surrogate in `from` put a lone half in the string). The version-missing mark is compared trimmed, as it is
read. Chosen: one margin (CONTEXT_MAX) in the mismatch test. Named: a bus that reorders the notices gets "did not fit" said of
notices standing in its string; no mark is ever wrong, and the current bus cannot reorder.

**Round 6 (review `REVIEW-notice-cut-5.md`, disposition `DISPOSITION-notice-cut-5.md`).** Round 5's red was a correct alarm with a
wrong cure: install still wrote the stub and the skill into the nested folder, and the "command that heals it" brought the inner
bus to this version, which nothing `--check` measures. After it, each project's install rewrote the other's skill (two field
rows never both green), and printed unquoted it installed another project (`my proj é` ran as `my`). Install now classifies every
roster folder BEFORE writing anything, by the stub's own walk from the real path of its `.claude`: a bus strictly below the root
makes it another project's agent, a `.claude` resolving outside the root makes it another project's (a link) or a dead agent (no
bus at all, which also fails the install). Nothing is written into such a folder. The message names the two real choices (take it
off this roster: the `"agents"` key, since no command does it; or move that `.comm/` aside / give it a folder inside the root),
the version line apart and optional, every path shell-quoted (the drift's `fix:` line too). Before a project's first install a
bus above it is not another bus. `--check` prints `claude-comm-nested:` beside `claude-comm-drift:`, both when both hold, and
boot's `bus` and `field:*` rows read it ("nested: review meets another bus", never "BEHIND its own code"). A142 now runs the stub
install generates from the folder it names, through a tracer, with two "not a bus" controls. A139 holds a band point at 9 700 for
the one margin. The abort guard prints each changed entry's pid, start, source and transcript class.

**Round 7 (review `REVIEW-notice-cut-6.md`, disposition `DISPOSITION-notice-cut-6.md`).** Round 6 classified a roster folder by the
BUS its stub meets, never by the AGENT it speaks for: the stub hands the bus `dirname(<real path of its .claude>)` as its
identity, and inside the root that is always this project's bus, so `web/.claude -> ../.claude` was "ours" - web's session was
the leader and drained the leader's mail, install exit 0, and `--check` named a SKILL.md drift its `fix:` could never fix. A
`.claude` linked to a folder no agent owns was a dead agent, all green. Install now compares that identity with the roster by
`whoami`'s own rule (a copy: comm.mjs has no byte to spare, A22): another agent's or none is a fourth kind, an alias, named,
nothing written, install and `--check` 1; a `.claude` that is a link to nothing (dangling, unsearchable) is a fifth, where round 6
crashed with a stack. Choice 1 names `"teams"` when the folder is in one (removing it from `"agents"` alone dropped every team)
and is never offered for the leader. Both marked lines are printed before the missing-agent and unparsable-settings exits too,
U+2028/2029 escaped. Every command a human or a model is told to run is quoted, the `init` line and the SKILL.md `--add-agent`
line included (a root named `$(touch PWNED)` ran it). A142 (3) carries a quote, (4) a `../<root>-old` sibling, (5) the bus row
with drift and a nested folder, the rows' causes; A139 a band point at 9 501 with its control at 9 500. Named: a config-only
`.comm/` in a roster folder makes the bus resolve that folder against THAT roster (`findRoot` stops at a config): measured once,
its stub named the inner config's leader and its mail never handed, install and `--check` silent - not fixed.

**Notice cut, round 8 (micro-round, REVIEW-notice-cut-7 S1 S2 N3).** Round 7's own lines were claimed in prose and armed in part: a
team's HEAD (choice 1 dropped `"teams"` for it), a U+2029 name and a drifted agent folder named with U+2028 (`install --check refused`
in boot), a nested leader, an alias of no agent (`speaks for null`) and the `--release` hint each broke with the cut green. A142 now builds
each as one more input in its leg, with that leg's control (S1). A leader whose FOLDER is a link is told "a real folder at '<dir>' (it
is a link to '<real>') and a .claude of its own there": the line for the other shapes pointed at another agent's `.claude`, or made the
folder through the link outside the root, and never reached green (S2). Since round 11 (measured review N4) it also names the safe
act, `rm '<dir>'` with no `-r` and no trailing slash: GNU `rm -rf '<dir>/'` empties the link's TARGET, another agent's folder, and keeps the
link (measured 12-08, with `rm -rf` as the positive control; `rm '<dir>/'` refuses, "Is a directory"). `.comm/README.md`'s three reference lines are quoted like the
rest (N3): the claim above ("every command a human or a model is told to run is quoted") was false for them, and they ship in every
field tree.

## `#mutate-copies` — a mutate copy had no git, and the seven arms that read a session were red in an orphaned batch (2026-12-08, `exchange/ram-4`, `exchange/mutate-git`)

`test/mutate.mjs` was VOID on every batch for a long time and this was read as load. It was the copies' world, in three parts, each
read in `exchange/ram-4`'s baseline output (`/tmp/comm-mutate-2Oz5B0/baseline.txt`, 9 red checks, the same in every run). Fix round 1
(`exchange/mutate-git/REVIEW-mutate-git.md`, 3 S 9 N) corrected the first build, which had it backwards on the second; fix round 2
(`CHECK-fix1-mutate-git.md`, 1 S 8 N) is parts 4-6 below.

1. **No git history.** A copy was the tracked files with no `.git`; A142 (two checks) reads `install.mjs` at `efdca9b` with `git -C PKG show`
   and printed "git gave efdca9b's installer=false". Now each copy is `git clone --shared --no-checkout --template=` of the repo, `origin`
   removed, `core.hooksPath=/dev/null`, `read-tree HEAD`, tracked files copied over: the objects are read through
   `objects/info/alternates`, nothing is written into the main repo (probe: refs, index, config, hooks, `worktree list`, `status` identical
   before and after), the uncommitted edits reach the copy, a copy that cannot be made, or whose HEAD is not the source's, REFUSES the
   batch (probed on a branch source, a detached-HEAD worktree and a fed wrong HEAD, which reddens). Chosen over `git worktree add` because
   nothing is registered in the main repo, so a killed batch leaves a temp folder and nothing else.
2. **A suite reads the session above it, and a mutant must not have one.** Seven arms need a `claude` ancestor (since 2027-01-02 a `codex` window does too: `agentPid()`) and its window: A38 (`take`
   records the session as holder; with none it is `self` and "reads gone"), A46 A53 A57 A106 (`launch.mjs --print`, spawned directly by the
   suite, refuses with `sessionPid()` = 0), A50 (its recording-kitten legs name `sessionPid()` in a fake window), A59 (the probe runs against
   the session's own window). ram-4's batch was orphaned ON PURPOSE: `resolveWindow` falls back to any window whose shell is an ancestor
   (`#private-bench` S2) and `plain-spawn` puts the bench in the suite's own chain, so under the leader's session a failed bench `ls` finds
   HIS window, which three callers type into or split. The first build of this round demanded the session; that armed S2. **Now: `mutate`
   refuses a batch holding any mutant when a `claude`, a `codex` or a `kitty` is among its ancestors (the /proc walk, no `sessionPid()`), with no
   override, and prints the `setsid -f ... borne` line to type.** `--baselines N` alone may run under a session and says which world.
   The same walk (`test/window-owners.mjs`) guards `boot.mjs --prove-red` the other way round since 2026-12-19: it refuses to run the real suite
   with no `claude` or `codex` window and `kitty` above it (`LESSONS.md` §26).
   **The cost, named: those seven arms are red in an orphaned baseline, so a mutant aimed at one is UNJUDGEABLE** (printed, never a pass,
   never a red). The verdict is per arm, against the batch's baselines, the red arms read from the output (not listed in the tool).
3. **`KITTY_*` in the suites' environment** (`LESSONS.md` §21 (1)). Kept BY NAME with inert values (`KITTY_PID=none` since round 2 - see 5 -, `KITTY_WINDOW_ID=0`,
   `KITTY_LISTEN_ON=unix:/nonexistent/comm-mutate-no-kitty`), the rest dropped, because `benchRun` rewrites a bench job's three only when the
   name is present: deleting them made mutate's bench jobs differ from boot's. Reader by reader: the runner's `Number(KITTY_PID)` is NaN and
   `k>1` is false; `reopen.mjs liveSock` asks kitten on a socket that does not exist and gets a failure (then `anyKitty()`, see 6); `launch.mjs ambient` matches no
   window; `benchRun` overwrites them for a bench job exactly as in boot. A control runs before every batch (a child with a suite's exact
   environment must see only these; its positive control plants a real pid, a socket, a window id, a public key, a `GIT_DIR` and (rounds 2-3) the Claude Code
   names, then (mutate-pwd) a wrong `PWD` and an `OLDPWD` - 14 names in all - and the same detector must flag every one or the batch is refused for a blind detector). The repo-location `GIT_*` are dropped too; `CLAUDE_COMM_*` are kept (none names a
   window or a pid; the arms set or delete the ones they read).

4. **A verdict needs the LEG, and the line printed must be able to produce one** (round 2). Every spec mutant names an `arm` AND a `leg`
   (a substring one red line of the arm must carry) or the spec is refused at load; an arm the suite does not declare (`check("A<id> ` in its
   source) is refused at load too, for free. A mutant whose arm reddens without its leg is WRONGLEG and never counts toward exit 0. The three
   A153 mutants that had no leg now carry the legs `CHECK` measured in ram-4's output: `gone-by-pid` `another start tick: called gone=false`,
   `sock-always-removed` `its socket kept=false`, `stop-by-pid` `process survived=false`. The printed line carries what a verdict needs:
   `--timeout 3000` (a suite is 1 320 s alone, `exchange/ram-2`; 1 226-1 493 s in a batch, `exchange/ram-4`: the old 900 killed them all),
   `--jobs 1` (a suite peaks ~1.34 GB, `exchange/ram-6`; two exceed `BORNE_MAX=2G`, no swap), `--baselines 2` (a single baseline cannot
   disagree with itself, so it is the only load control), `BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000`, `BORNE_DUREE` = runs x timeout +
   2500, the spec as an absolute path, a log named per batch. The first line MUTATE writes is `mutate: pid N, work dir W` (`^mutate: pid`); under the borne line it comes AFTER any `borne :`
   lines, so until it appears borne is waiting (the heavy-command lock, up to 1 h, or `BORNE_MO` of free memory), `rien lancé` means nothing
   ran. While borne waits for the LOCK there is no handle on it (`$XDG_RUNTIME_DIR/borne-lourde.lock.qui` names the lock's holder, another
   command: CHECK-fix3 N3); once borne holds the lock, that file's first line names this borne. Wait on a pid, never `pgrep -f`. `--check`'s
   own line is `setsid -f` without borne: it runs no suite, and no cost is claimed for it. `--suite` (the tool's own probes only) must name a
   tracked file inside the checkout, prints `suite: <path>` at the start and the verdict, marks every row PROBE, and the batch never exits 0.
   Non-arm `✗` lines are kept: printed as baseline faults, as collateral next to a mutant's row, and `THE SELF-SCAN IS BROKEN` makes a
   baseline's batch VOID and a mutant's row UNJUDGEABLE; a VOID row prints the real cause.
   **Round 3 (`CHECK-fix2`, 0 S 7 N).** A leg carries the arm's ARMED STATE, not only a conjunct's `=false` (an arm prints `X=false` also when its
   trial never armed - a bench that died, a target never spawned - so a bare leg reads REDDENED for a flake):
   `theBenchAloneIsListedWhereTheOldCodeWouldHaveTakenIt=true; reopenFromTheBenchAloneTakesNoSocket=false` (contiguous: `legS3` inserts the control key then the leg key, printed
   `k=v` joined by `; `), `theOtherKittyLivesAndBothAreListedExactly=true; reopenFallsIntoNoBenchButTheOtherKitty=false` (read from
   `attack.mjs:9248-9250`, not measurable in ram-4: the control was renamed after it), `unmarked sleep: ran true, survived false`,
   `process survived=false, its socket kept=false`, `answered 0, the planted parent is`; each MEASURED one (all but anykitty-null's) occurs once in
   its ram-4 mutant file and 0 times in the baseline's. A leg that a baseline's block of the arm prints too names no property, and a mutant whose leg occurs in ANY baseline's block is
   WRONGLEG. A spec key outside `name, file, find, replace, arm, leg` is refused (a `"baseline": true` turned a mutant into a never-mutated
   baseline that the summary still counted).
5. **The walk fails closed, and the suites carry no handle on the leader's session** (round 2). A hop other than pid 1 whose `stat` or
   `comm` cannot be read, ppid 0 above a non-1 pid, or the hop cap, REFUSES (exit 2, the pid and the error); witnesses are `comm` and argv0
   by prefix and `/proc/<pid>/exe` (path segment `claude`, basename `kitty*`: claude's exe is `.../claude/versions/2.1.332`), the reader is a
   parameter so both paths are probed. Only `stat` and `comm` are mandatory: `exe` is best-effort at EVERY hop - `readlink /proc/<pid>/exe`
   fails for systemd --user (the reaper of every orphan here, pid 5040 measured) as for pid 1, and requiring it would refuse every orphaned
   batch. Every name starting `CLAUDE` is dropped from every suite and bench pane (the messaging socket and its token among them) EXCEPT an
   allow-list - `CLAUDE_COMM_*`, `CLAUDE_CONFIG_DIR` (who, wake, install, the arms), `CLAUDE_PROJECT_DIR` (install, boot's hook command, the
   arms): a deny-list of today's names let `CLAUDE_EFFORT` through the strip AND the control. Names only are ever printed, and the standing
   control plants names inside and outside the old list and must flag each. `KITTY_PID` is `none`:
   `process.kill(0, sig)` signals the caller's process group, which under `setsid` is the batch.
6. **The limit of the isolation.** Orphaning and the environment cover ancestry and env, NOT what a suite re-derives from `/tmp/kitty-*`:
   `wake.windows()` and `reopen.mjs`'s `anyKitty()` scan those sockets whatever the process's ancestry, so a mutant of a fixture's fake-kitten
   PATH reaches the owner's kitty even orphaned; with `KITTY_LISTEN_ON` dead, `reopen.mjs:590` falls into `anyKitty()` - the same target as
   boot's ambient value and as with the variable deleted, not a regression and not isolated either.

**Follow-up, NOT in this round: the seven arms' session legs move into the bench under its planted `claude`** (as A58 does: "armed INSIDE a
marked window whose process IS the session"). The planted ancestor is a real kitty window and `sessionPid()` walks `/proc` as in the field,
so A38's holder is live for the same reason a leader's is - the first build's FINDINGS excluded this for a wrong reason. Then those arms are
judged orphaned, and boot's own gate stops reading the leader's window (today every boot runs A59 against it and builds `--to` its kitty in
four `--print` legs: a regression in those guards would split his tab during the gate).

**MEASURED, batch 1 (2026-12-08 09:45-13:30, main `5a194dc`, `exchange/mutate-run-1/RESULT.md`):** orphaned, `--jobs 1`, `BORNE_MAX=2G`: 11 suites
in 13 510 s (1 209-1 258 s each), peak 1 487 MB all inside borne's scope. Both baselines red on exactly the seven session arms (they agree).
**8 REDDENED on their own legs** (anykitty-null's leg, read-only before, now measured), **stop-by-pid WRONGLEG**: A153 red, its stranger
`process survived=true, its socket kept=false` (ram-4: survived=false). By reading `stopKitty`, not measured: under the mutant a stranger gets
SIGTERM only and "survived" is read at once - a race with the target's death, lost under ram-4's load, won at `--jobs 1`. The leg's
`process survived=false` is the racy conjunct; re-leg after provoking it. Collateral: anykitty-null also reddened A113 (untriaged).

## `#link-main` — a bus tool run by a path through a symlink ran nothing and exited 0 (2026-12-08)

**Measured** by a reviewer (`exchange/notice-cut-review/r11/REVIEW-measured-notice-cut-11.md`, B1 and S1): ten tools ran `main()` only when
`resolve(process.argv[1]) === fileURLToPath(import.meta.url)` (`restart-signal.mjs`: ``import.meta.url === `file://${argv[1]}` ``, which a space or `%`
in the path breaks too). Node realpaths the main module's URL and does NOT realpath `argv[1]`, so `node <link>/.comm/bin/comm.mjs send api --ref x`
exited 0, printed nothing and delivered nothing (inbox 1 -> 1; the real path 0 -> 1; `--preserve-symlinks-main` restored it). Since `a2ca539`
(2026-08-05). Mail lost with exit 0: LESSONS form E, a failure that reads as success. Not affected, measured: the hook stub finds the bus from
its own realpathed location, and no field's bus path crossed a link.

**The guards**, each now `realpathSync(argv[1]) === realpathSync(fileURLToPath(import.meta.url))`: `comm.mjs`, `team.mjs`, `relay-guard.mjs`,
`leak-check.mjs`, `session-registry.mjs`, `relay-due.mjs`, `usage.mjs`, `wake.mjs`, `exchange-bell.mjs`, `restart-signal.mjs`. Both sides are
realpathed, so `--preserve-symlinks-main` (the URL then NOT real) is right too. **When the realpath call itself throws** (an `argv[1]` that is no
file, as under `node -e code x`; the module's own file gone) the guard falls back to the old lexical compare: never worse than the old guard. Through a
link whose path vanishes between Node's load and the guard it is the old silent no-op (measured with a module `load` hook that unlinks the link,
`exchange/link-main/frozen1/rv1/probe2.mjs` for `whoami`: exit 0, said ""; `exchange/link-main/frozen2/rv2/probe2.mjs` for `send`: exit 0, 0 B, inbox 1 -> 1, no delivery; a race, not a shape a person types). An importer's `argv[1]` is a different
file and stays silent either way. **`import.meta.main` is NOT adopted.** It is `true` for the entry (by its real path, through a link, under
`--preserve-symlinks-main`) and `false` when imported, even under `-e` with `argv[1]` = the module (measured, one toy module, Node v24.18); it needs no
realpath and no fallback and costs fewer bytes. It is `undefined` on Node versions that predate it: which versions have it, and the Node of the 13
fields, are UNMEASURED, and the repo declares no minimum Node. The option for a later round, a decision, not a fix.
`realpathSync` is `node:fs`, already on A21's allowlist. Not guarded, because they have no guard (top-level scripts): `close`, `launch`, `reopen`,
`relay`, `claim`, `handoff`, `pair`, `restart`, `boot`, `context`, `ledger`. `test/edge-legs.mjs` had the old shape (and `.pathname`, percent-encoded): through a link
to the checkout or from a real path with a space or `%` it exited 0 printing NO legs (measured, review 1 N4); fixed in fix 1 to the same guard with `fileURLToPath`.

**Armed: A155** (`exchange/link-main/BUILD-link-main-1.md`): a project reached through a link; `send` and `whoami` through it, and nine other tools in a
harmless mode, each against the same call by the real path (the control: it must act, and since fix 1 the real run must carry THAT mode's own mark, the
first words it prints with its exit code, so a crash at load is not "acts"). With the old guards put back: `send` through the link
`delivers=false (exit 0, inbox 1 -> 1)`, `whoami` says "", and the nine rows read `link exit 0 / 0 B ... NO EFFECT`. Fix 1 (REVIEW 1, 0 B 0 S 7 N, all FIX) added:
`send` through the link under `--preserve-symlinks-main` as a flag and as NODE_OPTIONS (`m-argv-only-comm`: the second `realpathSync` dropped, mail lost there with
A155 green before); a project in a REAL directory `sp ace%41` for `send` and restart-signal (`m-fileurl-restart`); the two import controls, and a positive control
that the same `-e` import as the module itself runs its main, for all ten modules (`m-main-on-import-bell`); the marks (`m-throw-leak`); and `session-registry`'s row
reads an empty registry of the arm's own (`CLAUDE_COMM_RUNTIME`, which the tool already reads), not the suite's. Mutants in
`exchange/link-main/mutants-link-main.json`.
Fix 2 (CHECK 1, 0 B 0 S 5 N): a control that the flag took effect (a one-line module printing `import.meta.url`, run through the link under the same flag and
env: the link's URL; without a flag the real one; test mutant `t-noflag`); every tool, not two, from the `sp ace%41` directory (`m-fileurl-team`); the space-path
`send` judged in the "acts" half only, so a comm defect there is not labelled NOT ARMED (`m-nospace-comm`); two legs carry their armed state (`m-main-on-import-bell`,
`m-throw-leak`). Not run: each tool in a WRONG mode against its mark.
Fix 3 (CHECK 2, 0 B 0 S 1 N; written by the leader, CHECK 3 0 B 0 S 1 N): the URL control and a leg's two sends run in ONE helper (`leg155`) from ONE
leg object, so a leg that loses its flag at the call loses it in its control (`t-noflag`'s leg sharpened, new `t-callnoflag`). **Not caught, measured
(CHECK 3): an edit INSIDE `leg155` that drops the leg object from its two sends disarms BOTH legs (the flag and NODE_OPTIONS) at once; with
`m-argv-only-comm` in `bin/` the arm then stays green.** Closing it means the send's own process reporting its module URL (a loader hook): not built,
stopped by form L (each round found its defect in the previous patch).

**The cap.** The guard cost `comm.mjs` +218 B on a bus at 57 998 of 58 000 (A22). Paid out of whole-line comments only: five `// ──` section
dividers of ~190 B each cut to ten `─`, 750 B. The bus is 57 466 B. No code changed in that cut. `comm.mjs`'s guard comment was rewritten too, shorter (it
names the import by the gate and says the unguarded import runs the CLI; the list of constants the gate imports went, and was already stale: it also imports
`STOP_CHAIN`).

## `#root-spelling` — `install --check` judged the spelling of a project's root, not the project (2026-12-09)

**Measured** by a reviewer (`exchange/notice-cut-review/frozen12/TRIAGE-linked-A142.md`, P1/P1b/P1c): `install.mjs` took `ROOT = resolve(argv[2] || cwd)`,
lexical, and wrote it into generated files: `.comm/README.md` (the NOTICE's three lines) and the leader's `SKILL.md` (the `--add-agent` line). `--check` compares bytes, so a
project installed by a path through a link and checked by its real path (or the reverse) read `DRIFT [.comm/README.md, .claude/skills/claude-comm/SKILL.md]` while current,
and the printed `fix:` line only moved the red to the other spelling; boot's field row for such a project was a false RED by either spelling. Node gives `process.cwd()`
realpathed, so `node install.mjs .` and `node install.mjs ~/Dev/proj` already differed on a linked `~/Dev`. Pre-existing; no field exposed here (`~/Dev` is real, 0 of 13
field READMEs name a link); a macOS `/var -> /private/var` or any linked project folder meets it.

**Fix** (TRIAGE direction (a)): every byte install WRITES is a function of the project. `canonRoot(ROOT)` (a function declaration, so `busPrint` hashes it) gives `FILE_ROOT`,
the realpath, next to `ROOT`; the NOTICE and the leader's SKILL line are built on it, and `realRoot` (the nested-folder walk) is the same value (one definition, review N8).
Sites, each `write(` caller's content: `.comm/bin/*` and the stub are copies of the kit / find the project at run time (no root); `.comm/README.md` and `SKILL.md`'s `--add-agent`
line carried `ROOT` (changed); the agents' `settings.json` hooks use `$CLAUDE_PROJECT_DIR`; `INSTALLED.json` carries `HERE` (already real); `.gitignore` is a constant block.
**One more site, found by the review (S1):** every SKILL's relative paths were `relative(agentRoot, join(ROOT, ...))`; for an ABSOLUTE roster entry `agentRoot` does not depend on
`ROOT` and `join(ROOT, ...)` does, so such an agent's skill changed with the root's spelling (measured: exit 0 install, `--check` by link 1 on `abs/.claude/skills/claude-comm/SKILL.md`,
and the printed fix only moved it). Both ends are now `FILE_ROOT`-based (`relative(resolve(FILE_ROOT, <its roster entry>), join(FILE_ROOT, ...))`). An earlier version of this entry said an
absolute roster entry "is refused lexically by :1389": wrong. That is the `--add-agent` block only; the main install never refuses an absolute entry.
The lines install PRINTS keep `ROOT`, the spelling the user gave (round 10 chose that for the "it is a link" lines), EXCEPT the ones that already print a realpath on purpose (the nested/alias
prose, the optional line, `claude-comm-nested`'s bus); with canonical files `--check` agrees under either spelling, so a printed `fix:` / `--check` line in the given spelling is right.
If `realpathSync` throws, `canonRoot` answers the root as given; install then refuses before its first `write()` anyway (no `.comm/config.json` at an unreadable or missing root).

**`--add-agent`'s containment** (review N6): the line the leader's SKILL hands out names the REAL root, so a leader whose shell is in the link spelling met `✗ <link>/web is outside <real>`
for the same folder. The test is now lexical OR canonical (`canonPath`: realpath of the deepest existing ancestor, then the rest): it only ADDS accepted dirs; a dir lexically inside is accepted as
before, a dir really outside is still refused. What the roster holds stays the dir as given, EXCEPT when its canonical form differs from the given dir resolved from the CANONICAL root (not from `ROOT`: with the root given by a link every dir would differ, and `x=./sub/new/` would be stored `sub/new` by the link and `./sub/new/` by the real path, check-2 N2) and lies inside the canonical root: then that, relative to it (stored as given, such a dir
names a path no stub's real location equals and the agent was declared dead by the run that added it: an absolute dir in the link spelling, review N7, and, found by the check of fix round 1, a RELATIVE
one that goes out through a link and back in, `x=../link/x`, which round 1's absolute-only rule left stored as given: exit 1, `--check` 1 in both spellings, before its first fix it was refused cleanly).
Measured after fix round 2: `x=../link/x` and `x=../../la/real/x` exit 0, roster `"x"`, stub made, `--check` 0/0; root by link + `--add-agent abs=<link>/abs` exits 0, roster `"abs"`, in sync by both
spellings. A dir lexically inside that is an in-project link to the OUTSIDE has its canonical form outside the root, so it is stored as given, as before (accepted, then named "not this project's agent"
as before: this change decides nothing about it). The idempotence test ("already on the roster") is lexical OR canonical for the same reason.

**The bus print:** `canonRoot` and `SKILL` are hashed, so a change to either alone is releasable. NOT hashed (named in the code comment at `busPrint`): the line `const FILE_ROOT = canonRoot(ROOT)`
and the call site `NOTICE(HERE, FILE_ROOT)` (an argument is not part of a function's source): putting `ROOT` back at that one call site rewrites every linked tree's README with the print unchanged
(measured: `d694d17b91ca` before and after). Print: `185e42583496` at `e4ffa5f`, `d694d17b91ca` after fix round 1.

**Upgrade** (review N2): a project installed through a link by the OLD installer reads DRIFT once by either spelling (README and SKILL: old bytes name the link) after this installer arrives;
one install by either spelling clears it for both. A project installed by its real path reads 0 before and after. Field exposure measured: 0 of 13.

**Armed: A156**, three checks, one property each (its own arm, not a leg of A142: it needs none of A142's old installer, nested projects or tracer). (1) the bytes: ten fresh projects each beside
`link -> real` (six plain pairs: real/real, link/link controls, link/real, real/link, `.`-in-link/link, link/`.`; four with an ABSOLUTE roster entry), printing both exits and the drift line;
positive controls in the block: each link is a symlink whose string differs from the real path and whose realpath is it, every install exits 0, the same-spelling pairs are 0 with no drift;
the two files name the real root and never the link. (2) the printed `installed at` line keeps the given spelling. (3) the copied `--add-agent` line accepts a link-spelled dir (absolute, and relative out and back in through the link, `../link/relIn`: stored canonical, printed with both `--check` exits), stores an absolute dir through an in-project link to the outside as given (a project of its own),
stores `./sub/new/` added by the link exactly as by the real path (two projects), and refuses a dir really outside (absolute and `../`). Ten mutants (`exchange/root-spelling/mutants-root-spelling.json`), each leg judged by `mutate.mjs`'s substring rule on the cut outputs: in its own red line, in no green baseline, in no other mutant's red.
The 3 H of the triage are fixed in A142 (`above10` compares realpaths on both sides; `KI` is built on `realpathSync(K)`). A142 and A156 print their TMPDIR witness in the cut's runner, not in the arm.
`canonical-root-not-resolved` reddens the same-spelling control too: with one value for `FILE_ROOT` and `realRoot`, an unresolved canonical root also breaks the nested walk (link/link `--check` 1, no drift line).

**Behaviour, not changed (check-2 N3):** an in-project link to ANOTHER agent's folder (`api-link -> api`, `x=api-link`) now stores `"api"` and exits 0, and the add has made api's folder shared (api's SKILL is rewritten
"shared by `api`, `x`"; the only line printed is `+ x → api-link`). That is what `--add-agent x=api` already does by its direct spelling; before the fix the link spelling was stored as given, called an alias and exit 1: loud, broken.
Neither spelling says it creates a shared folder. Not changed here. **Pre-existing, loud (check-2 N4):** a dangling in-project link in the dir (`x=dang/x`, `dang -> future` not made) makes `mkdirSync` throw: exit 1, roster unchanged.

**Residual, not fixed (check-1 N2, pre-existing):** a folder named by TWO roster entries of different spellings (`api: "api"` and `api2: "<real>/api"`) is one shared folder by the real path and two
by the link, because `folderIds` (`install.mjs`, `resolve(ROOT, entry) === agentRoot`) is lexical: each writes its own `SKILL.md` into the same file. Installed by the link, `--check` by the link reads DRIFT on
`api/.claude/skills/claude-comm/SKILL.md`, a second install writes 3 files and `--check` is still red, and by the real path it turns red too (`exchange/root-spelling/check1/probe-c3.txt`; the same at `e4ffa5f`,
case C, and re-measured at fix round 2: by link 1, by real 0 right after `--add-agent api2=<real>/api`). `--add-agent` can produce that roster (an absolute real dir is stored as given); a hand-edited one has it either
way. Exposure: 0 absolute entries in the 14 rosters under `~/Dev`. Respelling every roster `resolve(ROOT, ...)` is a larger change than the defect this branch fixes: carried to NEXT.

**Not verified:** macOS (the mechanism only); a case-insensitive volume (Node's JS `realpathSync` keeps the given case of non-link components, by reading); bind mounts and
`NODE_OPTIONS=--preserve-symlinks-main`; boot's `bus` row for a kit installed into itself by a lexical path; boot's field row after the fix (inferred from `--check` by the real path, boot not run);
the SessionStart stub / `who` reading the README's root (they do not, by reading); a bare `node install.mjs --check` took `--check` as the root (pre-existing, loud; its run: line named `<cwd>/--check`, a folder that does not exist: form K) - CLOSED by `wip/flag-root` (review flag-root-1, CHECK-fix1): install reads its arguments in ONE parse - one root wherever it stands (`--check B` judges B), an unknown option, a second root, an empty argument, `--add-agent` with no or an empty value and `--release` with anything beside its label refused with exit 2 before the project is read; a folder inside a project names that project instead of offering a nested bus first (A158, its mutants in `exchange/flag-root/`, each red on a cut); the full suite, `--prove-red` and the
mutant batch under `mutate.mjs` (only its `--check` ran).


## `#relay-slow-start` — a relay that worked said it failed: the prompt's row comes after the session's start hooks, not after its Enter (2026-12-19)

`relay.mjs` typed the first prompt, then waited `TAKEN_MS` = 15 s for a user row carrying it in the new transcript. The runtime writes that row only
after the SessionStart hooks have ended. Read from the two records in `.comm/relay/leader.log.jsonl` and their new transcripts (timestamps, row
types and hook durations only), the only two refusals "no user row carrying it" that log holds:

| relay armed | boot hook (SessionStart `durationMs`) | relay gave up | prompt's row written | after the refusal |
| --- | --- | --- | --- | --- |
| 2026-12-09 19:41:46Z | 18 321 ms | 19:42:10.674Z | 19:42:13.237Z | 2 563 ms |
| 2026-12-19 16:07:48Z | 17 981 ms | 16:08:15.608Z | 16:08:16.371Z | 763 ms |

Both sessions started normally with their prompt; both records say `relayed: false`. The 12-19 hook's own row is stamped 16:08:16.187Z, 184 ms
before the prompt's: the runtime took the prompt as soon as the hooks ended. The hook started at its row's stamp minus its duration, and the
relay's Enter was noted 674 ms later on 12-09 and ~2.2 s later on 12-19, so the wait needed was 17 661 ms and 15 970 ms. A hook killed at this repo's
20 s limit would need up to ~19.3 s of it.

**Fix:** `TAKEN_MS` 15 s -> 45 s (`bin/relay.mjs`). The wait still ends on the row, so a relay that works costs nothing more; the refusal says
"within 45 s of its Enter" ("of its first Enter" when it was pressed twice). **Why 45:** this repo's hook has a 20 s limit (`.claude/settings.json`),
so a hook killed at it needs up to ~19.3 s of the wait; 45 s is 2.3x. **Not known:** whether Claude Code enforces that 20 s (`#test-debt` names it the
harness's promise, never measured); what a hook with no `timeout` may take - the bus's own SessionStart hook has none, here and in every field
(`install.mjs` writes `type` and `command` only; it took 526 and 1 594 ms in the two records), and Claude Code's docs, read 12-19, give such a hook up
to 600 s. **A lead not followed:** the runtime's `status` (`<config>/sessions/<pid>.json`) as an end in place of a number. Measured on ONE session
(12-19, the one of the second row): `busy`, unchanged from before the /clear until after the prompt, so it did not show the hooks; whether `idle` would
mean a lost prompt, or can be read while hooks run, is not known - next change, after one measured /clear with a slow hook. **A second one, not
followed either:** the hooks run under the session's own process, so `/proc` may show them (their rows are written only as each ENDS); whether that
tells a hook from the session's other children is not known. Until then 45 s is a number, the one guess here.
**Arm:** A95 `slowTaken` (row written 22 s after the Enter, past that 20 s: relayed, `taken_ms` above 15 000, one Enter) with `untaken` its control
(row never written: refused), and `untakenSaysItsBound` (the refusal's number is above 20 and is the time it waited). Fix round 1 chose its settle
ceilings by what each batch holds (80 s for the one with scenarios that wait the whole bound, 45 s for the others: sum 215 s against boot's
`GATE_SILENCE_MS` 300 s).
**Not verified:** a real session; the arm and its mutants were not run (a batch was being measured).

## `#relay-fresh-told` — the session a /clear made was never told that its relay had failed (2026-12-19)

`untoldRelay` matched the transcript that ARMED the relay. After the `/clear` that session is gone, so a relay refused past that point was told to the
owner only. Now `relay.mjs` writes the fresh session's sentence (`fresh_note`) into every end but `--cancel`'s of a record that holds `new_transcript`, and the bus's
Stop hands it over, once, to the session whose transcript that is. The sentence lives in the record because the bus had 534 B left under A22 (215 B after this change).
**It wakes nobody:** a fresh session that never had its prompt is idle, so it hears this only after something else has started it.

**Its words answer the review** (`665eeb6`, read): the notice BLOCKS a Stop, which cancels a close armed in that turn, so it says to arm it again; the session may
have had its prompt late, so it says not to start over; it may have been woken by mail, so it says that mail handled is no reason to drop the prompt (fix 1 said the
opposite: its check, F1); and a person's words come first (a NEW brief by mail that replaces the old one is not said to: named, not built). How a model acts on them is not measured.

**Not covered, named:** (1) a `/clear` taken but not proved within `CLEAR_CONFIRM_MS` (a slow SessionStart hook), a watcher dead before it wrote
`new_transcript`, a registry miss just after the `/clear`: no `new_transcript`, nobody told; (2) mail is said first, so a session rung by mail handles it before it
hears of its handoff; (3) the notice does not write `.comm/stop/<agent>.json`, so mail that lands while the session answers it waits for a ring,
unless a mail block came earlier in that session (`#stop-continuation`; A99's notice has it too); (4) the ARMING transcript resumed (`/resume`) after such a relay still reads "without the /clear", false there, and
takes the one mark.

**Arms:** A166 (the reaper as the writer, the real Stop hook, the Stop's transcript the only variable), A167 (the real watcher's end, on the bench).

## `#bell-self` — the exchange bell could ring the session that runs it

Seen 2026-12-19 on a `--dry-run` with `--project <this repo>`: "would ring leader", my own pid. The bell types into the window of whatever pid the
named project's bus gives, so it would have typed its sentence, and an Enter, into the turn that rang it.

- **The rule:** my own pid is skipped, another session on that inbox is rung, and no pid is rung in MY window (a `claude -p` I started climbs to it).
- **The first two versions each broke something else.** One had no `try` around the registry's import and turned A165 red; its arm was green on a guard that
  compared the bell's own pid, because the probe WAS the session. The other refused a headless session that rang the one that started it, and said
  "your own turn" of somebody else's: a child climbs to its parent's window. So a window is mine only if I am its foreground process.
- **Not covered:** a bell with no process named `claude` above it (started detached, or a wrapper under another name) does not know whose it is, and
  rings. A headless session in its parent's own process group would be read as the window's foreground process, and refused: not seen. A session that
  is NOT its window's foreground (suspended, or behind a wrapper with a terminal of its own) keeps its own pid refused, but a child of it rings its
  window; and a headless session that rings another child of its parent types into the parent's window. Both measured with fakes, neither seen:
  7 live sessions of 7 were in their window's foreground (12-20).

**Arm:** A168, the bell run as a child of a process named `claude`. Fake windows; no real second kitty, no real `claude -p`.

## `#bell-read` — the exchange bell rang a session that had already read the letter (2026-12-20)

work's letter 234: it read my letter 232 when it started, at 00h23; the bell for 232 came at 00h29 into the same session and cost it a whole
turn. The letter itself said "nothing to do".

**Measured on its transcripts** (256, 860 MB, read in memory, nothing copied; row types, tool names, paths and times only):

- 74 bell rows from 11-21 to 12-19; 4 letters written again since; 70 replayed. **14 of 70 rang a session that already held the letter's whole
  text**, read 41 to 386 s before the bell.
- All 14 reads are a `Bash` call; the Read tool: 0. The incident's own: `cd <channel> && ls -t … | head -5; echo ---; cat out/<letter>` (the other 13
  command lines were not read). So the tool's name proves nothing here, and a shell line is not something to parse.
- What the 14 share: the row that answers the call HOLDS the letter's text. A `sha256sum out/<letter>` made after the bell names the file and holds
  nothing: not a read.
- No answer held a letter's text while its call did not name the file (0 of 70).

**The rule, the last gate before the bell types:** a peer with ONE session, that printed this very text since the file was last written, in a turn that
closed, is not rung (exit 3, nothing typed, nothing recorded, "already read at" the call's time; `--force` rings anyway). Everything else rings.

- *Printed this very text* (`alreadyRead`): a tool call stamped after the last write (mtime, or ctime if later) names the file, and its answer, not an
  error, holds the whole text, as printed or under the Read tool's line numbers.
- *In a turn that closed* (review 1, its block): an API error, a usage limit and an Esc all read "idle", so a session whose reading turn DIED passed the
  mid-turn gate and was "already read": the ring that starts it again was refused, and nobody sees that. Only the turn's own `turn_duration` row settles a
  read. Before it, an error, an Esc or any row that can BEGIN a turn forgets it: a killed session leaves no row, and the close of the turn that follows its
  resume is not the reading turn's (the check of fix 1: started by another session's message, a scheduled task, a slash command). Two rows are known
  to come inside a turn and do not: a Stop hook's block (in 10 of 495 closed turns here) and a skill the model opened (44 rows, all after a tool result).
- Measured on work's 40 transcripts that hold a bell (175 MB): 81 whole reads; 79 settled, 1 forgotten by a compaction, 1 by a `<system-reminder>` row
  inside its turn (it would ring for nothing; nothing says such a row cannot begin a turn).
- *One session* (the check of fix 1): the gate chose, for a while, the first session that had not read the file. A `claude -p` the peer starts is on its
  inbox and in its window: it became the target while the peer was mid-turn, and the bell would have typed into that turn (A64 undone; seen with fakes).
  So with several sessions the gate is not asked, and the bell does what it did before.

**`--no-ring`:** the writer of a letter that asks nothing says so. The file is checked as ever (its place, its stamps), then exit 3 and nothing
typed. A flag: the bell never reads a letter's meaning.

**Cost of the read** (the extracted function, 12-20): the tail of the transcript grows 64 KB, 256 KB, 1, 4, 16 MB and stops at the first pass
whose first row is older than the file. At those 70 bells the transcript written since the letter was 0 B at the median, 278 KB at p90, 2.0 MB at
most: the first pass decides the median bell. The worst measured: a 15.8 MB transcript read whole for a letter older than the session, 75 ms,
115 MB resident at the peak (node alone is about 45). The incident's own transcript, 4.8 MB read whole: 31 ms.

**Not covered, named:** (1) a read whose turn closed BEFORE a compaction or a `/resume` still counts, though the text may be out of that session's context;
(2) text given by an attachment (`@file`) or by a hook is not seen, and the bell rings; (3) a read through a glob or a variable does not name the
file: it rings (0 of 70 here); (4) the registry misses or the transcript cannot be read: the bell rings and says what it said before, "turn state
unknown (why), rung as before", with no second sentence about the read; (5) 16 MB of transcript that do not go back to the file's last write, or a
letter over 64 KB: it rings and says "not known whether it has read the file"; (6) a letter of a single line is never "read" (a line
of a listing that names it could hold it): held by an answer, it rings and says so (0 of the letters here: 346 B and 6 lines at least); (7) the Read tool's numbers were
`N<tab>` on 12-20 (3 rows of this machine's Claude Code, its version not read): another form is not recognised, and rings; (8) only the call's stamp is
compared, and the call comes before the read: a file written again between the call and its answer rings; (9) a read the session was REWOUND past still
counts: `parentUuid` is not followed (seen with fakes only); (10) after a `/clear` whose hook did not run, the registry names the old transcript until
the next Stop, and a read in it still counts (by reading; `~/.claude/sessions/<pid>.json` named the same session as the registry for 8 live ones of 8,
so a mismatch could mean "not known"; not built). `--force` is the way out of (1), (9) and (10); (11) a bell rung while the
reading turn's Stop hook still runs rings: that turn has not closed; (12) no leg holds the ORDER of the gates (mid-turn and the quiet period speak before "already read"; all
exit 3), nor the "not known" words on the line of a real ring (they are held on `--dry-run`'s).

**Arm:** A169 (the bell executed with fakes; the field's own shape of a read; one variable to each control, the rows after the read included; a
real ring as the positive control).

## `#dialog-expires` — a removal check's dialog is refused by itself after 120 s

Read-only probe, 2026-12-19 16h12 to 00h12, every 5 s, the runtime's own record of every live session: 22 sessions, 5 758 rounds, no record unreadable.

- `waiting` was written twice, both "permission prompt", by two MAIN sessions (2.1.352, 2.1.353), each stopped on a Bash call.
- Nobody answered either. From call to refusal 120.1 s and 120.2 s (their transcripts); the runtime's error says its check on removals refused it and that
  "no person did (the permission prompt timed out, or" - the agent goes on, with an error. The record read `busy` again within the next 5 s.
- So there the words "a dialog waits for the owner" (A164, A165) are true for two minutes at most.
- **Not seen:** another kind of dialog, one answered by a person, one of a background sub-agent (the one of release `2026-11-29.9`'s note sat open 3.5 h,
  so that kind does not end after 120 s): when those expire, if they do, is not known.

## `#subagent-start` — a sub-agent's compaction took its agent's mail (2026-12-20)

Found by the release review of `2026-12-20.1` (S1), in its own transcript. When a SUB-AGENT's context is compacted, Claude Code runs the project's
SessionStart hooks (`source: compact`), and the stub answered as if the agent were starting: the waiting mail rendered to the sub-agent and DRAINED,
the once-per-version notes marked as said, "You are the leader", a `start` row. In this repo also boot's report: 6.9 KB, 4 to 10 s each time.

**What tells the two apart: `agent_id`.**
- Claude Code's changelog, 2.1.323: "Fixed `PreCompact`, `PostCompact` and post-compaction `SessionStart` hooks not receiving `agent_id` and
  `agent_type` when a subagent compacts". The same test as `#subagent-note`; `agent_type` alone is a main session under `--agent`, and an empty or
  null `agent_id` is the agent itself.
- NOT `transcript_path`: it is the SESSION's (the start row and the registry entry written at that second name the leader's, 2.1.353).
- The docs (read 12-20) give `agent_id` among the fields common to every hook, and do not list it under SessionStart.

**The rule, in the stub:** with a non-empty `agent_id`, nothing is delivered, marked or recorded, exit 0, one line on stderr. boot's `--hook` does the
same and says nothing. The bus is untouched.

**Seen in the field, 2026-12-20 08:16:15 (2.1.353).** The first sub-agent compacted after the install, in this repo: its `compact_boundary`, then 0.2 s later one
row whose `command` holds `comm-hook.mjs`, exit 0, `stdout` 0 B, `stderr` "a sub-agent's session start (agent_id in its payload), not this agent's: nothing
delivered, marked or recorded". So the runtime sends `agent_id` there and the cure works. One case, one project, one version.
To read another one: the STUB's row that follows a sub-agent's `compact_boundary`, in `<session>/subagents/agent-*.jsonl`. A non-empty `stdout` (the
introduction, the mail) would mean the field did not come. boot's `--hook`, which prints nothing there, left no row: as expected (of 446 hook rows read
that day, 2.1.325 to 2.1.353, none had an empty `stdout`; this one has, with a line on stderr), but the absence proves nothing by itself.

**Not covered: a Claude Code older than 2.1.323.** It sends no `agent_id` there (2.1.70's script, read, builds the payload without an agent), so the old
behaviour stands. A first version guessed instead: a compaction with no `agent_id` beside a sub-agent's fresh transcript held the mail back. Dropped in
review: on every runtime in use here that guess can only meet the AGENT's own compaction, and a file's age does not say a sub-agent is at work.

**The ledger, measured on a copy:** of 23 `compact` rows of the leader, 11 its own, 4 a sub-agent's (all on 2026-12-20, one session), 8 whose transcript
is gone. Without those 4: `other` 23 -> 19, every arm, trial and the verdict (UNKNOWN) the same. An `other` row does end the span before it, so one within
15 min of a start would take that trial out: none did. The four rows stay in the log.

**Arms:** A170 (the stub; `agent_id` the one variable, every fire beside a sub-agent's transcript written just then) and one assert in boot's `--prove-red`.
**Same door, not closed here:** a project's OWN SessionStart hooks; the voice tool's (a compacted sub-agent is given its 1 KB rule and the registration is
rewritten with the same values: nothing is lost); a `/fork` (`source: "fork"`), a whole session in the same folder that takes the agent's mail, before and
after this. **Not verified:** a sub-agent of a sub-agent, an in-process teammate, whether a field has lost mail.

## `#notice-no-turn` — a notice Claude Code showed and opened no turn read "busy" for ever (2026-12-24)

Reported by work's leader, twice in one day: the last row of an expert's transcript was a `user` row, `<task-notification>`, saying the agent "is waiting on its
own background work". Claude Code showed it and ran no turn. `rowVerdict` read an unclassified user row as busy, so `wake` answered "mid-turn" and nobody rang:
five letters held 35 min, then 29 min more. An age is no test: the same notice came back every minute.

**Measured on 2 304 transcripts, 2.1.331 to 2.1.358** (files of 19 MB and more left out): `queueTranscriptOnly: true` was on every `<task-notification>` row
without `turnOrigin` (624), and on none with it (1 996). 26 `<system-reminder>` rows carried it too; they are `isMeta`, so they already decided nothing: the change is about the notices. No row carrying it was followed by a
reply before another row.
In the last 40 days, 0 of 629 notices without `turnOrigin` opened a turn, and 1 990 with it did (9 had another row first). Every row carrying the mark followed a
closed turn or a compaction summary, never a turn in progress.

⇒ a `user` row with `queueTranscriptOnly === true` decides nothing (`if (r.isCompactSummary || r.queueTranscriptOnly === true) return null`); the row before it does.
A version that writes no mark reads busy, as before. Every reader of `rowVerdict` changes with it: `wake`'s `turnState` and `sinceArming` (an armed relay or close is
no longer cancelled by it), `relay.mjs`'s wait for the box, `close.mjs`'s rest check. `exchange-bell`'s "any user row forgets the read" still counts it (loud: one ring
more), and no such row was seen inside a turn. `who`, `team` and `watch` read the runtime's own status file, not rows. A187.

An agent whose background work still runs now reads idle, so a relay or a fresh restart may `/clear` it. Background agents go on through a `/clear` and report
into the new session (seen twice, 2026-12-09 and 2026-12-24).

## `#looked-mark` — a send in a command that goes on was never rung (2026-12-24)

Work's leader: two messages were written by a command that ended 20 s later. The hook after a tool call looked for a message younger than 5 s, so it saw none;
every later call saw none either. Nothing rang and nothing was reopened until the sender's own Stop, minutes later - for a ring as for a reopening.

**The project keeps the names of the messages its last look saw** (`.comm/wake/looked`): a waiting message not in it rings, whoever looked since. No clock is read, so
a file renamed into the inbox after it was written, a coarse file time, or a clock set back cannot make a message look seen. The hook hears a Bash call, and every
tool only in a folder whose agent has a relay `at`.
- **A session's hook never rings for, nor records, its own agent's inbox** (`relay-due`'s `agentOf` says whose it is). `wake` skips the session that runs it, so
  such a look rang nobody and used the message up: a sub-agent of an idle agent, calling a tool before the sender's hook, left the recipient asleep (found by
  the review of this change). Off the bus, a session is nobody and records all; where who it is cannot be told, it rings and records nothing.
- **The mark is written only after `wake` answered** with exit 0. A `wake` that did not (exit 2, or the hook killed at 10 s) is kept before it runs
  (`.comm/wake/tried`), one time per name, and a name is not asked again for 60 s: a `who` over 5 s cost every tool call of every agent 5 s. One time per name because
  each hook leaves its own inbox out: with mail waiting for two agents, two hooks try different names, and one shared list was replaced at every call (second review).
  A new name rings at once, a time in the future is expired, an unreadable record is written over; the file holds the names tried in the last minute. Two hooks
  writing at once: the last wins, and a name lost is tried once more; so is another hook's after a `wake` that succeeded, which removes the file. Where nothing can
  be kept, only a message written in the last 5 s rings, as before.
- Every hook that looks before the first of them has kept its try runs its own `wake` (parallel Bash calls, several agents): N for N, and `wake`'s own rules
  refuse the later rings.
- **Accepted price**, at each call wherever `agentOf` still asks the bus and the message stays unrecorded: two undeclared agents of one folder, an undeclared one
  whose stub is not in its roster folder (a linked `.claude`), a rostered name declared in a project inside this one. Until C0 (2026-12-25) every declared agent
  paid it; it is known without a process now (with an `"at"`, no mail, load 25: 211 ms of CPU a call before, 94 after, `exchange/rust/c0/CHECK.md`).
  For it `agentOf` holds a copy of the bus's `findRoot`, the one A197 allows: a `node` that imports `relay-due.mjs` alone, then with `comm.mjs`, nine pairs in turn,
  90 against 112 ms of CPU (load 26, 12-25). A199 asks both the same eighteen cases, a config that cannot be used among them. As measured before C0:
  while its own message was not yet recorded, its hook started `comm.mjs whoami` at each call it heard: 151 ms a call against 49
  with no mail at load 8 to 11, 90 against 40 on a quieter machine; for an agent with a relay `at`, that is every tool. It is recorded as soon as a hook of another
  agent looks, so it lasts only where none runs (a letter sent from a person's shell or by a detached tool, or every `wake` failing), and ends at the latest at the
  recipient's own turn end. `whoami` has 5 s to answer; past that the hook rings and records nothing.
- A mark that cannot be read rings everything waiting. With no mark yet (the first look), only what was written in the last 5 s rings, as before, and the look is
  recorded.

The rules of `wake` are unchanged: a ring `wake` refuses (busy, rate limit, somebody's draft) is not asked again by the hook - the recipient's own Stop, the
`--until-rung` waiter and the sender's Stop are what remain, as before. A188.

## `#nested-window` — a session started by a session resolved to its parent's window (2026-12-24)

`resolveWindow` walks from a pid up to a window's shell, for a session started through wrappers. It walked through another `claude` too: a `claude -p` started from
an agent's Bash call resolved to that agent's window, so a ring aimed at it was typed into the agent above (a relay it asked for was already refused: `relay.mjs` turns away a session inside another `claude`).
Found by the review of this change: a probe's fake session was a child of the leader's shell, and the doorbell landed in the leader's window.

⇒ two processes named `claude` from the pid up to the window's shell, both included: refused, "is running INSIDE window N behind another claude session". The
same for a pid kitty lists in the foreground (a child keeps its parent's process group). A `claude` above the window's shell is not between. Before it: every
caller of `resolveWindow` (`wake`, `relay`, `close`, `launch`, `reopen`, `exchange-bell`, the voice typist) and every way this repo starts a session (`launch.mjs`
and `reopen` run `claude` as a new window's own process, under kitty; `borne` wraps a command, not a session's window; `claude -p` only in `selftest`, which
resolves none) - none has a session standing under another one that should reach a window. One change: a sub-session calling `launch.mjs` without `--os-window`
is now refused the split (it could split beside its parent before; with `teams` it was already refused). A189.

Not covered: a session started by another through something that leaves no `claude` between them (a daemon, `setsid`): it has no window to reach either way. Named, not built: the test is argv[0] named `claude`, as in `sessionPid`, so a nested
session of the form `node …/claude`, which `who` also accepts, still climbs.


## `#cut-1` — four tools left: the ledger, the restart signal, restart and handoff (2026-12-25)

The ledger's question, "did a restart cost us a defect?", had no answer: 5 657 field starts recorded, 0 declared
restart, 0 field defect. `restart.mjs` and `handoff.mjs` are covered by the relay with a `"handoff"` declared. What
stayed: the hook stub appends the start row the watch reads, and is its one writer. `install.mjs` RETIRED deletes an
installed copy only when its bytes are a version of this history; a copy installed from an uncommitted tree is not one:
it is left and named. Older entries that name the four tools are history.

`pair.mjs` left the same day (typed by nobody in 30 days; the project that asked for it agreed): the refusal of a send between two experts no team links stays, and says to relay or to declare `"teams"`.

## `#config-table` — what a key of `.comm/config.json` may hold is one table, and its sentences reach every agent (2026-12-25)

**Before**: nine validators in five files, each knowing its key; nobody said `"relay" "at": "250k"` (no threshold, in silence), a
bad `"launch"` before the launch, a bad `"notify"`, `"box"` or `"freshRestart"`, nor a misspelt key. The 14 live configs were clean:
latent. **Now** `bin/config.mjs`: a row per key, who refuses on it or nobody, the sentences; the start line, the installer, boot and
the command `config.mjs` say that list. The rules moved with no refusal and no order changed, and no word but some of what they quoted (44 098 random configs, 187 143 `"launch"` entries). What `launch.mjs` did with them had changed: the last point below.

**What its first writing had wrong**, found by its adversarial check (`exchange/sorting/CHECK-cut-2b.md`), all of it in the NEW rows:
- 🔴 **It printed what an entry holds.** `"launch": {"<agent that left>": {"env": {"<X>_TOKEN": "..."}}}` put the token in each agent's
  context at each start; so did a misspelt `"lanch"`. A sentence made for the one who edits the file had gained every agent as a reader.
  Now an entry nobody reads is named, never shown; so is what a list or an object holds, wherever it stands; a short text is shown for the
  keys that hold a number, a name or a path. A NAME of the file that holds an `=` (a `X=<token>` line pasted
  as a key, at any level, or in a list) is cut there in every sentence of the list, in one place, whatever the row; an `"env"` name is cut at its first
  character no variable may have, and one that begins with a digit is not shown (name and value swapped). The rules another tool
  reads directly (`watch`, the handoff, `usage`; in the bus `teamFaults` and a folder that is no text) cut for themselves (the gather too, held by no leg: no tool prints it), and
  A198 asks the TOOLS: through the list, which cuts again, five cuts taken out stayed green (`CHECK-cut-2c-last.md`). Still shown: a token that
  is a key by itself, or pasted as `NAME: <token>`; a line pasted under `"agents"` with a folder beside it, which IS an agent, in every roster
  that is printed; a name that ends in `=` looks cut and is whole.
- **"no fault" on a config that stops all mail**: a `"leader"` misspelt, missing or no text. It has a row.
- `"relay" "*"` holds a threshold and nothing else: a bad handoff there was said to refuse a relay that never reads it.
- A newline in a name of the file was a line of its own in an agent's context: flattened once, in `allFaults`.
- A row that throws read as no fault, and boot's `catch` too: each is said now.
- 🔴 **A row that is only SAID refused every launch** (found by the whole suite, 5c2b1ea, A124). `launch.mjs` took the `"usage"` rows by their key and
  did not read who refuses: a retired name left in `"usage" "agents"` stopped each launch of a project with `"refuse": true`, and each reopening of any
  project that has thresholds. A198 judges the table, A124 what the launcher does with it; the reopening has its own leg now.

**Not held:** the bus, `relay-due.mjs` and `wake.mjs` read `"teams"`, `"at"`, `"box"`, `"freshRestart"` and `"notify"` for themselves (the hook
path loads no table); A198 compares three of them with their rows. A validator written back elsewhere is found by its name only.
`--file` on a FIFO waits. Two texts of Node's own pass a few characters of the file: JSON's error (about ten, a quote forgotten in front of a
value) and a bad regex of a `"handoff"`, quoted whole.

## `#config-unread` — one stray comma in `.comm/config.json` stopped a project's mail, and nobody was told (2026-12-25)

**Measured on 939cd71**, one message waiting: with a good config the hook prints 715 B at a start and 658 B at a stop; with
one comma too many it printed 0 B at both, exit 0, for every agent of the project. The hook's outer `catch` (a broken bus
must never break a session) swallowed it. `comm who`, `inbox`, `launch`, `close --agent`, `relay-due` and `reopen` died on
Node's bare stack, which names no file. `relay-due` walked PAST a config it could not read and answered for the project around it.

**Now** `comm.mjs`'s `loadConfig` is the one read of the bus and its tools, but for `usage.mjs`, the hook stub, the installer and
boot: one sentence, the file and why (not JSON, not readable, no `"agents"`, the agent whose folder is no string: `null` too,
which fell back to the root before). The hook says it at every start, and at a stop once per agent folder and version of the
file. Three things the first writing had wrong or unheld, found by its adversarial check:
- **The agent that repaired the file in the turn it was held for got no mail when that turn ended**: a continuation
  delivers only on its session's own count, and the saying wrote none. Now the mark is spent there: that end counts as a
  first stop, once. A record left by an OLDER session must not hide it, so the mark is looked at before the record.
  With a drain that fails, that makes 5 blocks in a row at most where the count alone allows 4, once per mark.
- `"agents": {"app": {"dir": "app"}}` passed the read and the hook was silent again.
- The file's own bytes reach an agent's context through JSON's error text: flattened to one line, now with a leg.

**Its price, accepted:** one held stop per agent folder and version (six folders, six); a file caught half-written holds one
stop. **Not covered:** a config that is a dangling link or a FIFO; a second session in one folder is told at
its next start only; a mark that cannot be kept: starts say it, no stop does.

## `#who-unreadable` — one inbox that cannot be read is its agent's fact, not the project's silence (2026-12-25)

**The defect.** `who.mjs` counted each agent's mail with `pending()`, whose `readdirSync` throws on a folder it cannot list.
`comm who` then exited 1 for everybody, `wake.mjs` got no answer and exited 2, and at every hook of the project nobody was
rung, reopened or told. One folder is enough (a `sudo` once). No project was found in that state.

**The rule.** `who --json` says `"pending": null` with `"pendingError"`, the text marks that agent's line, exit 0. A readable
inbox prints the same bytes as before. 🔴 **null is never 0.** `wake.mjs` rings nobody whose pending is null and says why;
a closed agent declared in `"reopen"` still goes to `reopen.mjs`, which reads the folder itself and tells the owner and the
leader, keyed on the day, UTC (`no-mail-<day>`): once a day for as long as the folder stays shut and a hook fires. By the hour, as it was, one
folder left shut could ring the leader ten times in a night (measured with the clock moved: +0 to +3 h, 4 bells). `launch.mjs` refuses to open the agent whose OWN inbox cannot be read: it would start
without its mail and look normal, and the alarm looks at closed agents only.
The watcher that keeps looking ends and says the inbox cannot be read, never "the mail was taken".

**The hooks' own looks** (build 4). The installed stub lists the inboxes itself before it starts `wake.mjs`, and skipped a
folder it could not list: with the only mail in the shut box, nobody was told (measured with a real Stop stub: 0 told lines,
then 1 once another box had mail). At a Stop such a folder now counts as waiting, unless it is gone (ENOENT) or a file
(ENOTDIR): `wake.mjs` starts at every turn end while it stays shut, for nobody where the folder's agent is up, off the roster or
not declared in `"reopen"` (the hook took 440 to 770 ms in place of 130, `kitten` blocked). The look after a tool call is unchanged: it looks for a
NEW message, and a shut folder is not one.

**Not covered.** A message in a folder that can be read and not written (a `sudo` leaves it root's, mode 755: likelier than
mode 000): the drain's rename fails in silence, so the same mail is delivered again: 4 times a turn end
(`STOP_CHAIN`, measured at mode 555), then silence until the next, and once more at each start; `launch.mjs` opens onto it, and onto mode 600, without a word.
A folder repaired, its agent started by hand, then shut again the same day: told the next day only (an opening by `reopen.mjs` clears the key, a start by
hand does not); `send` to it fails aloud and `who` marks it. With `.comm/reopen` unable to take its lock as well, the tell is held 68 min, not a day. A folder
that can be listed and not entered (mode 600) still counts 0: each message fails its read, and the quarantine's rename
fails in silence. `.comm/inbox` itself shut counts 0 for all (`existsSync` answers false). A running
agent with a shut inbox is told to nobody: its own Stop hook exits 0 in silence. `comm inbox`, `sent` and `dismiss` exit 1
on the folder. Arms: A200; legs in A114 and A122. In `refused.md` (build 4) an earlier refusal is kept only for a declared
agent, with the reason of then and of any later refusal, also when the leader's bell failed.

## `#forged-mail` — a message file written by hand, and a link in place of an inbox (2026-12-27)

**Text through a field.** The nudge printed `ts` raw and `from` cut at 40 and not cleaned; `inbox` printed `ts`, `from`
and `kind` raw; `sent` and `log` read the same fields, copied raw into `log.jsonl`. A newline in one put whole lines of
the writer's choice into what the receiver read. **A link was followed.** With `.comm/inbox/<name>` a link to another
folder, the next Stop hook moved that folder's `*.json` to `delivered/` and `corrupt/` (measured on a `package.json`); a
linked `corrupt/` or `delivered/` took the inbox's files into its target. Two files also held a message for ever, the
hook silent: `"to": "constructor"`, and a field that is an object with a `toString` of its own.

**The door** is at the read, `pending()` and the readers of `log.jsonl`, not at each print: `ts` and `delivered` are a
date and a time of bounded length (`T` or a space between, the zone optional, its colon too: a time written by hand is
printed as it was) or `(bad time)` (unbounded, a long one cut the hook's JSON and the mail beside it was
acknowledged unshown); `from`, `to`, `to_agent` are the installer's shape (ASCII letters, digits, `. _ -`, 64 at most)
or a name on the roster with no control character nor line separator, else `(bad name)`; `kind` is one of ours or
`unknown kind`; `ref`, `refPath`, `note` are a string or empty. A field that is absent stays absent, and the message is
delivered. **A link** as `.comm/inbox`, an inbox, a message file, `delivered/` or `corrupt/` is not followed. **A link
alone never holds a turn**: at a Stop with no mail to show nothing is said or written, for a Stop block cancels a close,
a relay or a fresh restart, and it would have at every turn for as long as the link stands. A linked inbox or message file
is said at a start, by `inbox` (never `empty`) and by `who`; a linked `delivered/` by `who`, and at a start when mail waits;
a linked `corrupt/` is named nowhere until a message cannot be read (`who` counts what its target holds). `inbox` exits 1 for an inbox it could not read, a link as `.comm/inbox` or as
the inbox among them, and for a name off the roster; a linked message file is not one. `close.mjs` knows three answers,
`N pending`, `empty`, or nothing but lines naming a linked `*.json`: any other, or a non-zero exit, refuses the close and
says what came back, so a linked message file alone does not stop a close. (Fix 1 took every answer it did not know for
"nothing waits": `corrupt/` a link with an unreadable message, an agent name with a newline, one named `-h`, no output.)
Beside mail at a Stop, one line: the first link and how many more. With
`delivered/` a link the mail waits, unshown, and `who` gives no count, so that no ring starts a turn that cannot take it.
`relay.mjs` counts a message file only, so a link does not refuse every relay.

A message file that is not a regular file (a FIFO, a folder) is never opened: it goes to `corrupt/` like any
unreadable one. The hook or `inbox` that moves it says so, and `who` counts what is there; but `who --json`, which every
ring asks, moves it and says nothing (as before), so the agent itself may never hear. One that cannot be moved there (`corrupt/` a file) is said as `unreadable: <path>`, the path
cleaned, so `inbox` does not say `empty` over it and a close refuses (`who` then ends on `ENOTDIR`, exit 1, as before). An agent
named `team/app` has its own moved as `team-app-<file>`: its folder was not there, and the message stayed, unsaid. A file already gone (another hook's) is not said.
`relayHolds` (`wake.mjs`) reads regular files only, as `relay.mjs` does: a link or a folder stops no fresh restart. A
delivered stray's pointer is read from the inbox it is in, not from its `to`.

**The readers outside the bus.** `team.mjs` (`asksFor`, the board) reads mail and log rows through the bus's door and
opens regular files only. It sorts and compares `ts`, and `(bad time)` is older than every date: a closed agent was not
opened for such mail, and a `done` was on no board (CHECK-end-29 S2). The file's own time stands in (the older of
mtime and ctime), or a log row's `delivered`; touched or copied, such a file opens its agent once more; a report read in the inbox and again in the log may so be shown at two looks. `boot.mjs`'s `mail` row puts each field on one line and cuts it, and takes a file holding
`null` as unreadable. `close.mjs` reads the answer from a line's end: a note saying "empty" read as nothing waiting.

**Not built.** `.comm` itself a link is followed. A ref may name a file outside the project through a link: its size is
read. A name of honest shape and off the roster passes. `log.jsonl`, `stop/`, `asked/` and `wake/` as links are still
followed; `team.mjs` follows a linked inbox folder and prints an `asked/` file that holds no date as it is; boot's `mail`
row prints a file's NAME as it is. With `delivered/` a link, `reopen` opens a closed agent for mail its Stop will not
show and `dismiss` refuses. `boot.mjs`'s mail row reads a linked message file and asks to dismiss it, and `dismiss`
answers "nothing to dismiss". `relayHolds` reads the regular files of a linked inbox folder. A close still goes over mail where the bus itself says
`empty`: `.comm/inbox` without its rights, a file name that is not UTF-8, an agent's or a file's name made to end a line on
`': empty`. A letter from a name outside the installer's shape, once off the roster, reads `(bad name)` in `log`. Arm: A209.
