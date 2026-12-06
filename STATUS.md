# STATUS — Claude Toolbox, 2026-12-02 (sessions 4–35)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ RESUMED 12-06 05h2x on the owner's word** (« tu démarres d'accord avec work… tu lui donnes priorité… vous vous managez »). **Work's yes (178): LIGHT only, all day** - sub-agents + small runs one at a time under `borne` (`BORNE_MO=3100 BORNE_MAX=600M`, `timeout`); **I stop on my own if `free -m` available < 2 500** (a watcher runs); the gate and `--prove-red` need ANOTHER letter + its yes. **In flight since 05h33** (ids for SendMessage if one dies): A134: review 7 DONE (0 blocks, 6 should-fix, 5 notes), disposed `exchange/a134-review/DISPOSITION-a134-7.md` (all taken; review 8 is the LAST round unless it blocks), round 7 builder `afa8c9bcdd6e97e02` · gather: review 13 DONE (0 blocks, 2 should-fix: F1 a tell killed inside its command recorded as told, made BY round 13), disposed `exchange/round12/DISPOSITION-reopen-gather-13.md`, round 14 builder `abe0934073f1830bd` · voice 5c: report DONE (`.claude/worktrees/voice-r5b/exchange/voice-review/BUILD-voice-5c.md`, 9/9 items with evidence), frozen `voice-review/frozen7/` + `BRIEF-voice-7.md`, FRESH review 7 `a24ba2bda72242766` · form D round 5 resume `a947e19c0408a3d2b` · notice-cut review 6 FRESH `adec59c7d63ed311e` · `borne` cap: review 1 (0 blocks, 4 should-fix) fixed in round 2 (`46d9b31c`'s scratchpad `borne/borne.sh` + `borne-temoin.sh` ⑦-⑪: 18/18 green, 7 red on round 1, 10 red on the original), review 2 `aebd6939d9460b98d`, THEN the letter to work. 12-06 01h: the bus installed for `castor` and `pollux` (re-checked 05h30: 23/23 each, `install --check`); castor's session has not read its letter, pollux has none. 🔴 **pollux has NO `field:` row**: boot's scan (`bin/boot.mjs:1146`) reads ONE level under the field root, pollux sits two deep (form E). Fix AFTER A134 + notice-cut merge (both edit `boot.mjs`), with an arm that reddens on a two-deep field. **The voice listener is STOPPED** (+1.2 GB): restart only on the owner's word or my need (`systemctl --user start claude-toolbox-voice.service`). 🔴 To show the owner (asked 12-06 01h12, unanswered): `DESIGN-voice.md:52` names pollux's REAL agent name in the PUBLIC history since 11-28 (rule 21 covers the path only): his call. API refusal 12-03 07:18Z (`oauth_org_not_allowed`) killed every sub-agent: if it recurs, the streams are in the files. Never clean the scratchpads of `5247f673`, `e22f3498`, `fd3b9a60`, `7d2e70d7`, `1b83af23`, `a11c3f70`, `72b93828`, `4b8aac01`, `46d9b31c`. Night's streams: `exchange/NIGHT-2026-12-03.md`.**
- **Each stream where it stopped (dead sub-agents may resume by SendMessage to their id; if not, a fresh one from the files):** gather review 13 `ac02325d6599275bb`: every run done (queue log `# done 08:18:37`), `frozen13/REVIEW-reopen-gather-13.md` half-written (2 `@@` left) -> finish, dispose · A134 review 7 `a71656a12aace3858`: `r7/frozen/REVIEW-a134-7.md` half-written (2 `@@`) -> finish, dispose, merge BEFORE `.3`'s gate and before notice-cut · voice 5c BUILT `20d3558` (clean), its builder `a572cbb3c4afa8b60` ran smoke/full1/full2 exit 0 (peaks 107/121/130 MB, `rv5c/runs.log`) and died before its report -> report, freeze `frozen7`, FRESH review 7 · form D: review 4 disposed `DISPOSITION-form-d-4.md`; round 5 builder `afa530a08dc6ddabc` died MID-EDIT: `leader-formd` holds an UNCOMMITTED `test/attack.mjs` + untracked cuts - never reset it; resume or diff it first · notice-cut round 6 BUILT `71c5cea`, frozen `notice-cut-review/frozen6/` + `BRIEF-notice-cut-6.md`; its review 6 STOPPED by me (no report) -> relaunch FRESH on the same brief -> dispose -> merge AFTER A134. Round 6 reddens NO current field (measured read-only, positive control speaks).
- **`borne`'s holder cap: work said YES (171: no 75 on its side; "écris-le")** - I write the patch + its témoin in `~/Dev/work/outils/borne-temoin.sh` form, my adversarial review, work applies. NOT urgent (172): after the reset.
- A stale waiter of session `7afff2d1` (pid 1329038, `until grep ... a120-final.log; sleep 10`) loops under this session since 12-01; my `kill` was refused by the classifier - the owner's call, it costs no usage.
- **Work: 167 yes for the voice bench + e2e at 5 000, 168 a chef of work's runs, the yes holds at ≥ 5 000 Mo available at launch. Nothing owed.** **Drafts left in `5247f673`'s scratchpad** (fill `<COMMIT>`/`<BUILD-REPORT>`, copy into the frozen dir): `BRIEF-a134-r7.draft.md`, `BRIEF-round13.draft.md`; `.3`'s changelog block re-saying `.2`'s lost points `CHANGELOG-3-lost-bullets.draft.md` (~900 of the 2 400 chars; bullet 3 is re-said by `.3`'s gather item).
- 🔴 **`borne` has no limit on its HOLDER**: 12-03 02h41-04h30 a builder's self-calling shell function `cut` (~400 `sh`, 0 CPU) held the lock 1 h 48; I killed its process GROUP (STOP then KILL). **12-03 06h07 (session `fd3b9a60`): `borne` is WORK's (`~/Dev/work/outils/borne.sh`), so the guard went as a measured proposal, letter 170 (`RuntimeMaxSec` on the scope: 3.08 s on a 3 s cap, a TERM-ignoring tree SIGKILLed at cap + stop, 0 left; the waiter reads the holder's `cpu.stat`). Answered by 171 (above). Measured: `timeout` AROUND `borne` leaves a TERM-ignoring tree alive and frees the lock - interim rule added to `exchange/BUILD-COMMON-RULES.md`.**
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
