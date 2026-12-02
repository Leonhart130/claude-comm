# STATUS — Claude Toolbox, 2026-12-02 (sessions 4–35)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**12-03 00h1x (relay at 240 k from session `7d2e70d7`; its header said "00h3x", written ~00h11: form D): FIVE sub-agents in flight, in-process (they survive `/clear`; resume one by SendMessage to its id): A134 r6 builder `aeae886e1b28126a3`, voice r5b builder `ae03b9b7c1bde3bbb`, form D r3 builder `a9e89fd3faeb3318d`, notice-cut r4 reviewer `a792a90a0bebcf48c`, gather r13 builder `ae583ba783ef9f07e`: its turn ENDED but its batch `r13/tools/all13.sh` runs on (00h20: N9 of N1-N11, Y1-Y3, then the full cut; `r13/runs/batch.log`), so it is NOT done - absence of a report is not death (form J). Never clean the scratchpads of `5247f673`, `7d2e70d7`, `1b83af23`, `a11c3f70`, `72b93828`, `4b8aac01`. Memory 00h: ~5 GB, swap full: all under `borne`.**
- **Drafts ready in `5247f673`'s scratchpad** (fill `<COMMIT>`/`<BUILD-REPORT>`, copy into the frozen dir): reviewer briefs `BRIEF-a134-r7.draft.md`, `BRIEF-voice-5-5b.draft.md`, `BRIEF-form-d-review-3.draft.md`, `BRIEF-round13.draft.md`; `.3`'s changelog block re-saying `.2`'s lost points `CHANGELOG-3-lost-bullets.draft.md` (~900 chars of the 2 400; bullet 3 is re-said by `.3`'s gather item, since `.3` deletes the lease it describes).
- **Voice round 5b** builder `ae03b9b7c1bde3bbb` launched 00h1x on `wip/voice-r5b` (`.claude/worktrees/voice-r5b`, from `bff9c43`): review 5 (`REVIEW-voice-5.md`: 0 blocks, R5-1..4 should-fix, 13 notes) + my E1 disposed in `exchange/voice-review/DISPOSITION-voice-5.md` - round 5 does NOT merge alone (15 min of silence R5-4, a lost phrase unsaid R5-3); 5 + 5b merge together after a FRESH review, then my bench + e2e on the final bytes (a 5 000 floor needs work's yes again), then the listener restart rule below. Round 6 (the spoken pause) waits for that merge.
- **Voice round 5** `bff9c43` (`.claude/worktrees/agent-a499392ed3bfbfb5f`, report there `exchange/voice-review/BUILD-voice-soiree.md` "Round 5"; bench + real e2e: `exchange/voice-review/BENCH-voice-5.md`) merges WITH 5b. At the merge: restart the listener ONLY when `$XDG_RUNTIME_DIR/claude-comm/voice/await/` AND `pending/` are empty and no reading is open, tell the owner in French, letter to work. The chef's hooks: NEVER here (memory `voice-tool-rollout`).
- **Form D's guard** round 3 BUILT `ea8535d` on `wip/form-d-guard` (`.claude/worktrees/leader-formd`; A146 cut green 60 MB, 38 mutants: 33 killed on their leg, 5 survive named; report `exchange/form-d-review/BUILD-form-d-3.md`). Frozen `exchange/form-d-review/frozen3/` + `author-r3/`; FRESH reviewer `a48acda75ac7ed2bd` (brief `BRIEF-form-d-review-3.md`) writes `REVIEW-form-d-3.md` -> dispose, merge.
- **Voice round 6, a SPOKEN PAUSE: the owner asked 12-02 21h3x (« oui fais le »).** Brief READY `exchange/voice-review/BRIEF-voice-build-6.md` + `WIP-voice-pause.md`: launch once round 5 is merged (set `<BASE>`). Today « Chef, arrête d'écouter » is TYPED to the chef (lib.mjs:120-161).
- **A134 round 6** builder `aeae886e1b28126a3` launched 23h3x on `wip/a134-r6` (`.claude/worktrees/a134-r6`, from round 5 `ee66793`). Review 6 (`r6/frozen/REVIEW-a134-6.md`: 0 blocks, F1-F4 should-fix, F5-F9 notes) disposed in `exchange/a134-review/DISPOSITION-a134-6.md`: ALL taken; D1 = the call rule is the shipped `spawn(process.execPath, [file], {stdio})` byte for byte, the option table DELETED (F1 F4 F5 die with it, F3 by refusing fork/execFile). Then freeze + a FRESH reviewer (round 7), merge BEFORE `.3`'s gate.
- **Notice-cut round 5** builder `ae079f9adeb1ae099` on `wip/notice-cut-r3` (`.claude/worktrees/notice-cut-r3`, from round 4 `985acb5`; brief `exchange/notice-cut-review/BRIEF-notice-cut-build-5.md`). Review 4 (0 blocks, F1 F2 should-fix) disposed in `DISPOSITION-notice-cut-4.md`: F1 = install and `--check` name a stub whose walk meets another bus (0 nested `.comm/` in the field, measured), F2-F4 taken, F5 the one margin kept. Then freeze + a FRESH review 5 (say "every run, probes included": review 4 ran probes outside `borne`), merge. Selftest ARM C is MINE before `.3`: normal and `--prove-red` in ONE sitting, `claude --version` beside each (F7). Claude Code's hook cap: UTF-16 units, PER HOOK (`DISPOSITION-notice-cut-2.md`).
- **Gather round 13** builder `ae583ba783ef9f07e` (`.claude/worktrees/gather-r13`, `wip/gather-r13` from `c6df1f7`; disposition `exchange/round12/DISPOSITION-reopen-gather-12.md`: F1 is a regression vs `.2`). Both builders: then freeze + a FRESH reviewer each. Shared builder rules: `exchange/BUILD-COMMON-RULES.md`.
- Then `.3` (000000 below). Boot rows to NAME at the close: `bus` + `field:*` (the who glue's one space, ships with `.3`), `channel:work-leader` (156, 157 are receipts asking nothing; 159 answered by 160), `budget`. Letters to work through 164: nothing owed (work's 163 said yes to 162, those runs done, peaks in 164; 165 answers 164, asks nothing). **5 + 5b's final bench at 5 000 needs a NEW yes.** The owner's sign-in expires 12-08 to 12-11 (work reminds him).

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (windowed `BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000`, windowless `BORNE_MO=<cap+2500>`), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE. `.2` shipped 12-02 14h38 (gate 134/134 `36eef81`, `--prove-red` 3350 s).

0000000. **The `.3` pieces still open beyond the bullets above** (the paragraph moved 12-03 VERBATIM to `FINDINGS.md#carried`, tier 0 at 104 %): selftest + `--prove-red` before `.3` (delivery path); `.3`'s entry re-says `.2`'s six lost bullets under 2 400 chars; notice-cut's found-not-fixed (a hand-written message's `ts`/`from` unbounded in the nudge, ~25 B); (d) the cheap `--prove-red` round 4 (`exchange/REVIEW-cheap-prove-red-3.md` F1 + notes, the gate row's `NaNd ago`): NOT started (it edits `boot.mjs` beside A134).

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
