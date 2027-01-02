# Claude Toolbox

The tools that let a hub-and-spoke team of Claude Code agents run themselves, first of all its message bus,
**claude-comm** - the project's name until 2026-11-21, kept in every path, command, setting and tag.
Everything follows from one rule: **the file is the artifact, the message is only a doorbell** — and a
reboot obeys it too, since what survives a restart is what was written down.

## Boot — read in tiers, never everything

<!-- boot-tier0: AGENTS.md STATUS.md -->

| tier | what | when |
| --- | --- | --- |
| **0 — always** | `AGENTS.md` (given by Codex at the start) · **`STATUS.md`** · `node bin/boot.mjs --fast` (the leader runs it once it holds the place: nothing injects it) | every start, ~10 k tokens |
| **1 — on topic** | `README.md` (the design) · `FINDINGS.md` (**before touching any guard**) | only when the work touches them |
| **2 — on demand** | `HISTORY.md` (how a decision was reached) · `BRIEF-*` / `REVIEW-*` | when re-opening something settled |
| **L — before acting** | 🔴 **`LESSONS.md`'s FORM table** — my repeated errors, priced. Not the sections: the table | its forms are how the next one arrives |

```bash
node bin/boot.mjs          # state + the adversarial gate: heavy, under `borne` (attack alone 957 s, 12-01) (it prints the count; do not restate it here)
node bin/boot.mjs --fast   # ~2.9 s (12-27: 14 field checks, three projects at a time) · state only, when you are not touching the bus
node bin/context.mjs       # how full this session is, resolved from /proc - exact, not guessed
```

**"hey leader expert" here means the handover check and the readings of `AGENTS.md`, then THIS boot.** The user-level `leader-expert` skill (a sibling repo, 2026-09-19) is
the method for field projects: its kickstart and `notes/PROTOCOL.md` do not apply to this repo — never run it here.

Keep the proof that startup ran: read the boot report; if a row is `⚠` or `✗`, resolve or name it before anything else. Then verify the identity and the bridge's receipt (`AGENTS.md`, handover and delivery). **Never paraphrase
`STATUS.md` in place of running boot** — this project shipped a bus 4 commits stale in the field while its
status file read green.

🔴 **Tier 0 is capped in BYTES — 2.70 B/token measured on this corpus, so 28 000 B is ~10 400 tokens;
converting with `/4` is low by a third (`FINDINGS.md#tier0-calibration`) — and boot gates it.** When the `budget` row goes red the fix is to **split or cut**;
raising the cap is not a fix. The cost of a boot is paid on every session, forever — measured 2026-09-04,
a leader agent in the owner's live project pays ~100 k tokens per boot and up to 170 k. That is what
made the tiering above non-negotiable here.

## Close — `node bin/boot.mjs --close`

**"on ferme" means this close.** `--close` must succeed, with every deviation resolved or named; otherwise the
session stays open, and is said to be open. A full boot is not yet proved under Codex (branch `wip/codex-above`):
until it is, record the session as open.

**The close has no criteria of its own: a session is closed when a full boot reports nothing that is not
either fixed or NAMED.** Giving it its own checklist would give it its own criteria, and they would drift
from what the boot measures. It refuses unless `STATUS.md` carries a `## ▶ NEXT` section — written by you,
never by the tool — saying what the next session must do first, in enough detail that a session with no
memory of this one can act without re-deriving anything.

A non-green row is resolved or acknowledged by name: `--ack <row>="why"`. There is no flag that waves
everything through, and **acknowledgements are counted** — a row waved past three times prints an
instruction to amend the protocol, because a guard defensible every time it is bypassed is already failing
and the rate is the signal. **That count is how both protocols improve: an amendment needs evidence, not an
opinion, and it lands as a gated change with an arm, never as prose.**

Before changing delivery: `node test/selftest.mjs`, then with `--prove-red` — minutes, real sessions; for Codex,
`test/selftest-codex.mjs` with `--local`, then the same two, and `codex/test-bridge.sh`. Boot deliberately does not run them.

## The standard this repo is held to

- **No claim without a measurement.** If you cannot state what would have made a check fail, you have not
  checked anything.
- **Every gate proves it can go red** — one variable moved, the detector byte-identical:
  `bin/boot.mjs --prove-red` · `bin/context.mjs --prove-red` · `test/attack.mjs` ·
  `test/selftest.mjs --prove-red` · `test/selftest-codex.mjs --prove-red`.
- 🔴 **And that a gate CAN redden is not yet proof it reddens for the property in its own title.** Amended
  2026-09-04 on evidence: five of seven findings in one review pass were about the arms, not the code — an
  arm that asserted a refusal and measured a registry miss, a snapshot that compared filenames while the
  damage was an overwrite, a guard that never ran when the suite aborted. Each *could* go red, each did so
  for a different variable than the one it named. **Arm the failure the arm forbids, and carry a positive
  control proving it is armed.**
- **Report what was NOT verified.** Its absence is a defect in the report, not a clean bill.
- **Attack the recent fix.** Three consecutive sessions found their worst defect inside the previous
  session's patch. Two defects on 2026-09-04 were found by writing the adversarial brief, not by re-reading.
- **A gate that reddens with no code change is reporting a change in the world** (`FINDINGS.md#A20`).
  Triage it as evidence before suspecting the test.
- **Every change gets an adversarial reviewer who has not written it.** The leader launches it itself (the
  owner's word, 2026-09-11): a fresh sub-agent, or an expert in its own folder.

## Shape, and what may not be simplified away

- `bin/comm.mjs` is the bus: no dependencies, short-lived, the WHOLE bus gated to one Read call of the reviewing
  model (58 KB, A22) and to an import allowlist
  (A21). `bin/boot.mjs` and `bin/context.mjs` are **not** the bus — they spawn, and are outside both gates
  by design.
- A message carries a **pointer**, never content: `--ref` is required, there is no `--body`. The same rule
  governs process control — an agent name comes from `.comm/config.json`, never from message text.
- A Claude session's identity comes from its hook stub's location, never the session's cwd. A Codex window runs no
  hook of ours: the bus says who it is (the name its opener declared, else its folder), and that is checked against
  its bridge: same project, same agent, its recorded conversation. A missing proof or a mismatch REFUSES; delivery
  is proven by the bridge's receipt, never by a log tail.
- A Claude session resolves its own transcript through the registry the `SessionStart` hook writes
  (`bin/session-registry.mjs`, keyed on pid + start time), and **a miss REFUSES**. Not newest-mtime — wrong
  by 68 % the first time it met the field. Not the process's scratch directory — it names the session the
  process was *launched* as, so after a `/clear` it answers for a dead one (`FINDINGS.md#clear-blind`).
- Every hook path exits 0 on internal error: a broken bus must never break a session.
