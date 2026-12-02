# STATUS — Claude Toolbox, 2026-12-02 (sessions 4–35)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**12-02 20h5x (relay): the VOICE TOOL runs round 4b** (merged `875b777`; listener restarted 20h47, ready in 3.9 s; the chef's hooks untouched, path in my memory `voice-tool-rollout`, NEVER here; never touch the chef's window; the owner does not use it tonight and left me to manage). All in `exchange/voice-review/` (reviews + dispositions 1-4b, `E2E-leader-1.md`, `FIELD-1.md`; e2e driver `voice-e2e/drive.mjs <workdir> <voice-dir>` + `cutcheck.mjs` in `$(ls -d /tmp/claude-1000/*/4b8aac01*/scratchpad)`). Letters 158-161 to work: done, nothing owed. In order:
**21h (session `a11c3f70`): (1) is LAUNCHED - builder `a499392ed3bfbfb5f` (worktree `.claude/worktrees/agent-a499392ed3bfbfb5f`, brief `exchange/voice-review/BRIEF-voice-build-5.md`, report in its worktree's `exchange/voice-review/BUILD-voice-soiree.md` "Round 5"); the poll MEASURED first (WIP's last section: typist ~90 ms CPU + 52 MB per attempt, in-process read 0.31 ms -> the listener pre-reads). Notice-cut round 2 reviewer LAUNCHED `afa890d874f263bd7` (writes `exchange/notice-cut-review/REVIEW-notice-cut-2.md`). Next on (1): its bench is MINE (windowed, needs 6 500 or work's yes to 5 000), then freeze + fresh review.**
**21h3x: both reviews IN and DISPOSED** (`exchange/notice-cut-review/DISPOSITION-notice-cut-2.md`, `exchange/round12/DISPOSITION-reopen-gather-12.md`: 0 blocks each; gather F1 is a regression vs `.2`). **R2 MEASURED (Claude Code 2.1.334): the 10 000 cap counts UTF-16 units, PER HOOK** (`ctxunit/` probe, table in the disposition). Builders LAUNCHED in worktrees I made: notice-cut round 3 `a11e2ff245164be3f` (`.claude/worktrees/notice-cut-r3`, `wip/notice-cut-r3`), gather round 13 `ae583ba783ef9f07e` (`.claude/worktrees/gather-r13`, `wip/gather-r13`); shared rules `exchange/BUILD-COMMON-RULES.md`. **Form D's guard BUILT** `5d530cb` on `wip/form-d-guard` (`.claude/worktrees/leader-formd`; A146 cut green, 6/6 mutants each on its own leg; sweep: 19 of my 168 letters late); its reviewer `a90e1342ab8552963` on `exchange/form-d-review/frozen/` writes `REVIEW-form-d-1.md`. A134 r5 builder still on its own runs.
(1) **Voice round 5**: build `exchange/voice-review/WIP-voice-round5.md` (a phrase for a BUSY agent waits up to 15 min for the turn's end; measure the typist's 1 Hz poll cost FIRST) + `DISPOSITION-voice-4b.md`'s list (4b-1 `checkDevices()` before `heard()`; 4b-2 a reading word counts only if `seg.wallEnd > askedAt`; a bare reading word heard before the question: dropped and said; three arm notes). A fresh in-process builder in a NEW worktree from main (the old ones are not resumable from a later session), arms red for their titles, lib + listener under borne windowless (`env -u KITTY_LISTEN_ON BORNE_MO=3100 BORNE_MAX=600M BORNE_TACHES=400`), the bench windowed (`BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000`; measured 110 MB + a 480 MB window: ask work for 5 000 again if memory is short), freeze + a fresh review, merge, restart the listener ONLY when `$XDG_RUNTIME_DIR/claude-comm/voice/await/` is empty and the journal shows no `waiting`/open reading, tell the owner in French.
(2) **In flight, in-process (their results reach the next session; resume by SendMessage to the id):** A134 round 5 builder `afc8e451c5afa70fb`, released 20h4x, runs `r5b/resume.sh` (6 windowless borne calls ~35 min) from session `72b93828`'s scratchpad - 🔴 never clean that folder; report `.claude/worktrees/agent-afc8e451c5afa70fb/exchange/a134-review/BUILD-a134-r5.md`. Gather round 12 reviewer `a952a9508efcd02b4` (launched 20h4x, writes `exchange/round12/frozen/REVIEW-reopen-gather-12.md`). **NOT launched: the notice-cut round 2 reviewer, frozen + briefed** (`exchange/notice-cut-review/frozen2/BRIEF-notice-cut-2.md`, at `9e3a98a`, writes `REVIEW-notice-cut-2.md`): launch it. Then their dispositions, then `.3` (000000 below). Work's own voice install waits for N7 (hooks into `settings.local.json`).
(3) The owner's Claude sign-in expires 12-08 to 12-11 (work will remind him, 154). LESSONS form D got 153's unmeasured `(date)`; its guard (the exchange bell compares the header time to the file's mtime) is to BUILD.

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (windowed `BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000`, windowless `BORNE_MO=<cap+2500>`), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE. `.2` shipped 12-02 14h38 (gate 134/134 `36eef81`, `--prove-red` 3350 s).

0000000. **The `.3` pieces (sub-agents survive `/clear` while IN FLIGHT; resume by SendMessage to the id).** (a) **Gather round 12 DONE** `c6df1f7` (branch `worktree-agent-aea6a8d870996a385`, merges main clean; 223/223, 17/17 mutants; its own gap: `aReKeyedChainIsItsBurstsOnlyChain` never reddens for its title, Z14's race unshown), report `exchange/round12/BUILD-round12.md`, frozen clone + brief READY in `exchange/round12/frozen/`. (b) **A134**: round 4 MERGED 12-02 (review 5: nothing blocks); round 5 builder `afc8e451c5afa70fb` on `exchange/a134-review/DISPOSITION-a134-5.md` (verdict defined positively, fake measured against a real child, row on a channel the suite cannot write, F4 paced by ordering) - must land BEFORE `.3`'s gate. (c) **Notice-cut** (the release note was cut SILENTLY at 1 500: `exchange/WIP-notice-cut.md`): built `85c461c` (A136-A138), review 1 F1 BLOCKS (mail + notices cross Claude Code's 10 000-char hook cap, MEASURED 12-02: over it the model gets a file path + 2 000-char preview; probe in my scratchpad `ctxcap/`), round 2 DONE `9e3a98a` (branch `worktree-agent-ab2115a9ff93552b4`; the bound in the stub on what the bus printed, `CONTEXT_MAX` 9 500; all 7 review mutants die; MAX_RENDER 8 -> 6 because the bus's nudge ALONE reached 10 107 - in the field too; survivor: 7 still green, a margin choice; found, not fixed: a hand-written message's `ts`/`from` unbounded in the nudge, ~25 B, A22 has 2) - report `exchange/BUILD-notice-cut.md` "Round 2"; NEXT: freeze + a FRESH reviewer (round 2), after the voice tool; selftest + `--prove-red` before `.3` (delivery path); `.3`'s entry re-says `.2`'s six lost bullets under 2 400 chars. (d) the cheap `--prove-red` round 4 (`exchange/REVIEW-cheap-prove-red-3.md` F1 + notes, and the gate row's `NaNd ago`): NOT started (it edits `boot.mjs` beside A134). Who glue merged `efdca9b`.

000000. **`.3`'s release**, each piece after its own review: stamp first, then gate + `--prove-red` under `borne` (gate ~18 min, prove-red 56 min: announce both). 🔴 A script gating `--prove-red` on "✓ gate" never runs it (gate on `attack N/N`). 🔴 Never `boot.mjs --prove-red` outside `borne` (LESSONS §17); wait on a PID, never `pgrep -f`.
   **Then mine:** the replace path's microsecond (`exchange/WIP-relay-microsecond.md`: race 524 µs max, the cure's lock 26 µs), built with 0000b (b).
   Carried from the gather: F6's other half, round 7's F10 F11, U4, MX11; P2's `ulimit -f 0`; systemd < 254. A33's race fixed `39029dd`, A77's twin `7eb539a`: whether it caused the two reds is UNCONFIRMED (green 134/134 today).
00000. **RAM, work's 97:** the bench's windows into `agents.slice` so the whole gate fits `borne`, then the sessions of `launch`/`reopen`/the relay (§1, measure first); a mid-turn memory alert (§2); §13's control: a full boot refuses outside `agents.slice`.
0000v. **The voice tool**: see the RELAY block above (`DESIGN-voice.md`, reviewed; tonight's cut `exchange/WIP-voice-soiree.md`; later Work, then any agent the owner picks).
0000b. **§12's control, then work's 90 / 82 / 81 in their order** (the who glue's (a) is merged): moved 12-02 VERBATIM to `FINDINGS.md#carried` (tier 0 at 96 %), as open as it was - read it there before the voice tool's Work step.
00. **`2026-11-09.1` (`#usage-gate`, its gaps there).** Work has `"refuse": true`, `"reopen"` out for the owner's pause:
   no real reopening yet. `test/teams-real.mjs` 8/8 before changing launch, close or reopen. Suite 511-536 s on 11-24 with A129 (~23 s) and A130 (~12 s); its 600 s ceiling is gone - a hang is now 300 s of SILENCE (`#gate-silence`), so length no longer kills it: speeding it is carried C.
0. 🔴 **RESUME `2026-11-05.2`: built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`** (next-bell, heavy,
   the CLI's caller from its session, the xvfb bench). **The procedure: `exchange/WIP-next-bell-RESUME.md`.** 🔴 Main is 26
   commits past the branch (11 bin files, +2004 lines): its `git restore --source=` would take them back - MERGE.
0a. **After `.2`, the inventory's order** (`exchange/TOOLS-INVENTORY.md`): ③ the leader's watcher ④ usage readers (with
   leader-expert's `usage-sessions.py` if rigel agrees) ⑤ a threshold with an end date ⑥ the zsh `=` guard; then the
   PreToolUse hook the stub lacks (heavy's guard; the bus refusing to type into an agent's window). work's cd guard goes
   only after A110 is green on its tree. Its 32: a chief who leads a team without daily pairs - wait for its report.
0000a-6. **The carried (moved 11-29 and 12-01, tier 0 at 94 then 103 %): `2026-11-08.1`'s mutants not run, letters waiting for altair/deneb/atlas's leaders, selftest's plugins, Ctrl+Z, A31's own-`/clear` blame, `who`'s two states, rigel's ideas**: moved 12-01 (tier 0 at 103 %) to `FINDINGS.md#carried`, verbatim, as open as they were.

**Carried, each still open:** `FINDINGS.md#carried` - B (the registry half of #13 §1), C (tests faster), F (each
review's named points), the older carried list. Read it before claiming any is done. 🔴 **A33 red TWICE on unchanged bytes**, green on the next run (the 11-24 03h5x close 128/129, its rerun 129/129).
Likely variable, unconfirmed (boot cuts its detail at 150 chars): its control `naive.won > 1` needs a race to HAPPEN.
Triage before the next close: print its detail, run its block alone. **Done:** every release in `CHANGELOG.md`.

🔴 **THE OWNER'S RULE (09-27): no name of his personal projects in this PUBLIC repo** - every field has a codename here,
the mapping in no repo. The boot report prints REAL directory names: **never copy a `field:` row into a tracked file.** A
new field gets its codename and rule BEFORE its name is written; an expert's name is not written either. Enforced:
`bin/leak-check.mjs`, four git hooks, boot row `leak` (`FINDINGS.md#leak-check`).

🔴 **THE OWNER'S WINDOW RULE (09-19, 10-24): nothing a test opens lands in his view.** Every kitty arm runs in ONE
minimized bench: `bench()`/`benchRun()`/`besideMe()` in `test/attack.mjs`, never a bare `kitten @ launch`.

**The push is the leader's call** (2026-09-05), with installing into field trees - do not ask again.

## ⏭️ OPEN
1. **🔴 Latency is a mailbox, not an interrupt.** Re-derive with `node test/latency.mjs <log>`; never transcribe the
   table. Mail lands at the recipient's *turn boundary*; since 10-24 an IDLE recipient is rung at once by the sender's
   `PostToolUse` (213 ms, A90), a BUSY one waits for its turn end. Never call it real-time. A16.

8. **🟡 The autonomy mandate — self-launching experts, a self-rebooting leader.** Settled parts in
   [`DESIGN-autonomy.md`](DESIGN-autonomy.md), do not re-derive them. The consumer's defects are BOOT defects, not
   crowding defects. Built: launch, self-close (A46, A51), the self-relay (`#relay`, A95). The trigger stays the agent's,
   or its project's hook.

## ⚠️ What was NOT verified

🔴 **[`FINDINGS.md#not-verified`](FINDINGS.md#not-verified)** - moved for tier 0's byte cap, nothing retracted. Read it
before claiming anything about `close.mjs` under a real agent, the registry's `GONE` wording, `--release`,
`clear`-blindness, the git guard, the crossing, `selftest`'s behaviour half, `launch --minimized`, or anything non-Linux.

## Two conventions that erode silently

**Measurement traps** — a control not travelling the arms' code validates nothing; one that writes into, or INHERITS,
the world it measures is not a control (`FINDINGS.md#measurement-traps`). **Acknowledgements amend the protocol**
(`FINDINGS.md#ack-amendment`, `#bus-split`). **Conduct defects go in `LESSONS.md`**, and end as an armed gate.
**Findings live in the code**, at the point they apply.
