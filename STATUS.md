# STATUS — Claude Toolbox, 2026-12-02 (sessions 4–35)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ RELAYED 12-06 20h1x at 248 k (5th today).** Work's frame (178, 183): LIGHT runs, one at a time under `borne`, the cap INSIDE (`borne timeout -k 10 <s> sh <file>`); stop if `free -m` available < 2 500 - **start a memory watcher first** (Monitor, 30 min, re-arm; the owner's browser dips it to ~2 750 today). Gate + `--prove-red` need another letter + work's yes. 🔴 **Usage protocol (179/180): builders Sonnet `high`, fresh reviews Opus `xhigh`, counts Haiku; a line in `exchange/LANCEMENTS.tsv` BEFORE each launch.** No deliberate memcg kill. **Merged 12-06 evening:** notice-cut r8 `cbee936`, gather r12-14 `0bbc789`, notice-cut r9 `239d76b`. 🔴 `/tmp` is tmpfs: scratchpads hold ~3 GB of RAM, ~550 MB of mine clearable after a read (`exchange/WIP-tmpfs-scratchpads.md`). **Two agents in flight (item 3's review 5, field-depth's review 1 below); each hands back to THIS session (hand-backs survived the last /clear); if one dies, SendMessage its id, else a fresh one from its brief:**

1. **Voice review 9 DONE: 0/0/4, its bench run NOT RUN** (`exchange/voice-review/frozen9/REVIEW-voice-9.md`; memory never reached the windowed floor 6 500 in 2 h 10; R9-1: on 7 real e2e turns the Stop came 8-23 ms BEFORE idle, the fake's late Stop is unobserved, still the ordered arm). 🔴 **Not disposed yet:** its measured half (B1 red for its title, 4 mutants, the 3 000 ms grace, repeats) is unrun. Run `rv9/run1.sh` (11 mutant trees built, 47 runs + full bench, its borne line in the review's "NOT check") when available >= 6 500 (evening, the owner's browser closed), WITH `BORNE_ATTENTE=600` (`rv9/relaunch.sh`) so it never holds the lock an hour; then dispose -> merge `wip/voice-r5e` into `wip/voice-r5b`, then into main, docs, a word to work. All measurements: `exchange/voice-review/BENCH-voice-5d.md`. Listener STOPPED. The 16:45 stall: `exchange/borne-review/FIELD-borne-lock-starvation-2026-12-06.md`.
2. **notice-cut DONE for `.3`: r10 MERGED `16bd063`** (review 10: 0/1/6, `exchange/notice-cut-review/DISPOSITION-notice-cut-10.md`; regression cut on its code 66/0, 50/50 arms). S1 (the edit still offered in UO/UB, "the folder of 'api'" false in P10/CL) + N1 N4 N5 N6: ONE round AFTER `.3`, fix measured (`m10_fix_owner`); 0 of 14 rosters reach it (20h3x). 🔴 `.3`'s changelog must NOT repeat `2acda1c`'s title as an absolute. `archive` row green for N6's blind reason: name it, do not trust it.
3. **`borne` review 4 DONE: 0/2/9** (`review4/REVIEW-borne-duree-4.md`; item 11: NO confusion in work's witness script). Disposition `exchange/borne-review/DISPOSITION-borne-duree-4.md`: no full round, but a SMALL round 5 (S1 S2 words, N1's F1, N2's witness case, N5 words, N6 comment). **Round 5 BUILT** (`BUILD-borne-duree-5.md`: witness 40/0, 13/14 mutants, Z4 survives; item 5 deviates on purpose). **Fresh review 5 in flight** `a35887a8f7a9b4223` (Opus xhigh, 20h59, `review5/`) scoped to `diff borne.r4.sh borne.sh` (Opus xhigh, the last unless it blocks) -> both files + diff vs `borne.orig.sh` into `exchange/work-leader/out/` + the letter (its points: the disposition's last section). `r3/memkill-temoin.sh` stays NOT run (ask the owner first).

**Then:** gather's F3 (`killSignal: "SIGKILL"` + arm R1), first after `.3`. 🔴 **pollux has NO `field:` row** (boot scans one level, it sits two deep, form E; boot is the ONLY field enumerator, so `.3`'s install list would miss it too): **Review 1: 0/3/7** (`exchange/field-depth/DISPOSITION-field-depth-1.md`; S1 my brief's error: a hidden depth-1 project lost its row). **Round 2 BUILT `678861a`** (A152 7 legs, 23/23 mutants, artifacts in the worktree's `exchange/fd2/`). **Fresh review 2 in flight** `a9f99a3cd2c621c74` (Opus xhigh, 21h10, `frozen2/`), the last unless it blocks -> merge BEFORE `.3`. Work awaits the `.3` letter (gate + prove-red: yes or no); my Opus share on 12-13. Never clean the scratchpads of `5247f673`, `e22f3498`, `fd3b9a60`, `7d2e70d7`, `1b83af23`, `a11c3f70`, `72b93828`, `4b8aac01`, `46d9b31c`, `732276bc`, `ec69ab5a`.
- `.3`'s changelog block re-saying `.2`'s lost points: `5247f673`'s scratchpad `CHANGELOG-3-lost-bullets.draft.md`; gather's draft `.claude/worktrees/gather-r13/exchange/round12/WIP-changelog-gather-round14.md` (untracked, F1-corrected).
- Then `.3` (000000 below). Boot rows to NAME at the close: `bus` + `field:*` (DRIFT until `.3`'s install, `.comm/README.md` too), `channel:work-leader` (receipts), `budget`, `archive` (level 0 once notice-cut r9 merges). The user manager reads `degraded` from 2 FIELD services (one of work's, one of another field's): not mine. The owner's sign-in expires 12-08 to 12-11.

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (windowed `BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000`, windowless `BORNE_MO=<cap+2500>`), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE; once the duration cap lands, every heavy run of mine sets `BORNE_DUREE` itself (`--prove-red` ran 12 h 45 on 12-01; the default will be 3 h). `.2` shipped 12-02 14h38 (gate 134/134 `36eef81`, `--prove-red` 3350 s).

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
