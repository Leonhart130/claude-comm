# STATUS — Claude Toolbox, 2026-12-02 (sessions 4–35)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**12-03 01h5x (relay at 251 k, session `5247f673`): FIVE sub-agents in flight, in-process (they survive `/clear`; resume by SendMessage to the id in each bullet). "Waiting on its own background work" = NOT done (form J): gather r13's batch runs past its builder's turn (`r13/runs/batch.log`: Y3 and the full cut left at 01h13). Never clean the scratchpads of `5247f673`, `7d2e70d7`, `1b83af23`, `a11c3f70`, `72b93828`, `4b8aac01`. Memory 01h54: 5.7 GB, swap full: all under `borne`.**
- **166 ANSWERED without a ring: 167 (01h55) yes for 5+5b's bench + e2e at 5 000; 168 (02h00) a chef of work's starts tonight, the yes holds with MY condition: ≥ 5 000 Mo available at launch.** Nothing owed. A sub-agent DOES resume itself when its own background job ends (seen 02h03). **Drafts left in `5247f673`'s scratchpad** (fill `<COMMIT>`/`<BUILD-REPORT>`, copy into the frozen dir): `BRIEF-a134-r7.draft.md`, `BRIEF-round13.draft.md`; `.3`'s changelog block re-saying `.2`'s lost points `CHANGELOG-3-lost-bullets.draft.md` (~900 of the 2 400 chars; bullet 3 is re-said by `.3`'s gather item).
- **Voice round 5b** BUILT `4d65307` on `wip/voice-r5b` (`.claude/worktrees/voice-r5b`). Review 6 (`exchange/voice-review/REVIEW-voice-6.md`): 0 blocks, 3 should-fix (R6-1 NEW in 5b: an in-time « oui » typed to the chef, his phrase replaced), 15 notes; disposed `DISPOSITION-voice-6.md`: round **5c** on the same branch, builder `a572cbb3c4afa8b60` -> freeze + a FRESH review 7 -> MY bench (re-shape `queue.both-read` first, A-3) + e2e at 5 000 on 5c's bytes -> merge 5 + 5b + 5c together, the listener restart rule below. Round 6 waits for that merge.
- **Voice round 5** `bff9c43` (`.claude/worktrees/agent-a499392ed3bfbfb5f`, report there `exchange/voice-review/BUILD-voice-soiree.md` "Round 5"; bench + real e2e: `exchange/voice-review/BENCH-voice-5.md`) merges WITH 5b. At the merge: restart the listener ONLY when `$XDG_RUNTIME_DIR/claude-comm/voice/await/` AND `pending/` are empty and no reading is open, tell the owner in French, letter to work. The chef's hooks: NEVER here (memory `voice-tool-rollout`).
- **Form D's guard**: review 3 on `ea8535d` = 0 blocks, 3 should-fix all in the ARM; disposed `exchange/form-d-review/DISPOSITION-form-d-3.md` (5 legs + N1 ported from `frozen3/rv3/a146-fix3.mjs`, bell code unchanged). Round 4 builder `a43fd2a4b7e60bccd` (`.claude/worktrees/leader-formd`, `wip/form-d-guard`) writes `BUILD-form-d-4.md` -> freeze + a FRESH narrow review 4 -> merge.
- **Voice round 6, a SPOKEN PAUSE: the owner asked 12-02 21h3x (« oui fais le »).** Brief READY `exchange/voice-review/BRIEF-voice-build-6.md` + `WIP-voice-pause.md`: launch once round 5 is merged (set `<BASE>`). Today « Chef, arrête d'écouter » is TYPED to the chef (lib.mjs:120-161).
- **A134 round 6** BUILT `18cdb64` on `wip/a134-r6` (`.claude/worktrees/a134-r6`; D1 holds: the shipped watchdog green, every review world red for its title, 13.2 s vs round 5 14.4 s; report `.claude/worktrees/a134-r6/exchange/a134-review/BUILD-a134-r6.md`). Frozen `exchange/a134-review/r7/frozen/`; FRESH reviewer `a71656a12aace3858` writes `REVIEW-a134-7.md` there -> dispose, merge BEFORE `.3`'s gate (and before notice-cut, which also edits `bin/boot.mjs`).
- **Notice-cut**: round 5 and its review in the gather bullet below. Selftest ARM C is MINE before `.3`: normal and `--prove-red` in ONE sitting, `claude --version` beside each.
- **Gather round 13** BUILT `de20abd` on `wip/gather-r13` (`.claude/worktrees/gather-r13`; whole A132 cut 242/242 at 145 MB, 13 mutants killed alone; report copied to `exchange/round12/BUILD-round13.md`). Frozen `exchange/round12/frozen13/`; FRESH reviewer `ac02325d6599275bb` writes `frozen13/REVIEW-reopen-gather-13.md` -> dispose, merge. **Notice-cut**: review 5 on `8f8eee5` = 0 blocks, 3 should-fix (the printed heal heals nothing, unquoted it installed ANOTHER project); disposed `exchange/notice-cut-review/DISPOSITION-notice-cut-5.md`; round 6 by the same builder `ae079f9adeb1ae099` (same worktree/branch; item 2 touches `bin/boot.mjs`: merge AFTER A134) -> freeze + a FRESH review 6 -> merge. Shared builder rules: `exchange/BUILD-COMMON-RULES.md`.
- 🔴 **`borne` has no limit on its HOLDER**: 12-03 02h41-04h30 a builder's `mkcut.sh` defined a shell function `cut` that called itself (~400 `sh`, 0 CPU) and held the lock 1 h 48; 4 agents queued, one timed out. Found by gather's reviewer; I killed its process group (STOP then KILL: `pstree` and a PID snapshot both missed the forks). Guard to build: a wall-clock cap on the holder, and the waiter naming the holder's age + CPU.
- Then `.3` (000000 below). Boot rows to NAME at the close: `bus` + `field:*` (the who glue's one space, ships with `.3`), `channel:work-leader` (156, 157 are receipts asking nothing; 159 answered by 160), `budget`. Letters to work through 165: nothing owed (163 said yes to 162, done, peaks in 164; 165 asks nothing). **166 (01h54, ring it FIRST, see above) asks the NEW yes for 5 + 5b's bench: wait for it.** The owner's sign-in expires 12-08 to 12-11 (work reminds him).

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (windowed `BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000`, windowless `BORNE_MO=<cap+2500>`), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE. `.2` shipped 12-02 14h38 (gate 134/134 `36eef81`, `--prove-red` 3350 s).

0000000. **The `.3` pieces still open beyond the bullets above** (the paragraph moved 12-03 VERBATIM to `FINDINGS.md#carried`, tier 0 at 104 %): selftest + `--prove-red` before `.3` (delivery path); `.3`'s entry re-says `.2`'s six lost bullets under 2 400 chars; notice-cut's found-not-fixed (a hand-written message's `ts`/`from` unbounded in the nudge, ~25 B); (d) the cheap `--prove-red` round 4 (`exchange/REVIEW-cheap-prove-red-3.md` F1 + notes, the gate row's `NaNd ago`): NOT started (it edits `boot.mjs` beside A134).

000000. **`.3`'s release**, each piece after its own review: stamp first, then gate + `--prove-red` under `borne` (gate ~18 min, prove-red 56 min: announce both). 🔴 A script gating `--prove-red` on "✓ gate" never runs it (gate on `attack N/N`). 🔴 Never `boot.mjs --prove-red` outside `borne` (LESSONS §17); wait on a PID, never `pgrep -f`.
   **Then mine:** the replace path's microsecond (`exchange/WIP-relay-microsecond.md`: race 524 µs max, the cure's lock 26 µs), built with 0000b (b).
   Carried from the gather: F6's other half, round 7's F10 F11, U4, MX11; P2's `ulimit -f 0`; systemd < 254. A33's race fixed `39029dd`, A77's twin `7eb539a`: whether it caused the two reds is UNCONFIRMED (green 134/134 today).
00000. **RAM, work's 97:** the bench's windows into `agents.slice` so the whole gate fits `borne`, then the sessions of `launch`/`reopen`/the relay (§1, measure first); a mid-turn memory alert (§2); §13's control: a full boot refuses outside `agents.slice`.
0000v. **The voice tool**: see the RELAY block above (`DESIGN-voice.md`, reviewed; tonight's cut `exchange/WIP-voice-soiree.md`; later Work, then any agent the owner picks).
0000b. **§12's control, then work's 90 / 82 / 81 in their order** (the who glue's (a) is merged): moved 12-02 VERBATIM to `FINDINGS.md#carried` (tier 0 at 96 %), as open as it was - read it there before the voice tool's Work step.
00, 0a. **`2026-11-09.1`'s usage gate (work's `"refuse"`, no real reopening yet) and the inventory's order after `.2` (③-⑥, the PreToolUse hook, work's 32)**: moved 12-03 VERBATIM to `FINDINGS.md#carried` (tier 0 at 100 %), as open as they were.
0. 🔴 **RESUME `2026-11-05.2`: built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`** (next-bell, heavy,
   the CLI's caller from its session, the xvfb bench). **The procedure: `exchange/WIP-next-bell-RESUME.md`.** 🔴 Main is 26
   commits past the branch (11 bin files, +2004 lines): its `git restore --source=` would take them back - MERGE.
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
