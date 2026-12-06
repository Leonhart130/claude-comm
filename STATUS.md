# STATUS — Claude Toolbox, 2026-12-02 (sessions 4–35)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ RELAYED 12-06 15h4x at 251 k (3rd today).** Work's frame (178, 183): LIGHT runs, one at a time under `borne`, the cap INSIDE (`borne timeout -k 10 <s> sh <file>`); stop if `free -m` available < 2 500 (start a watcher: my `bpffu6o2g` dies with this session); gate + `--prove-red` need another letter + its yes. 🔴 **Work's usage protocol (179/180): builders Sonnet `high`, fresh reviews Opus `xhigh`, counts Haiku; a line in `exchange/LANCEMENTS.tsv` BEFORE each launch.** No deliberate memcg kill (180). **Merged + pushed 12-06 afternoon:** A134 r8 `2d72718` (review 9: 0/0/7, the LAST; `exchange/a134-review/DISPOSITION-a134-9.md`), DESIGN-voice's rename example `9c58268` (the owner's ruling: replace from now on, history kept; NOT in the private-word list: the leak row scans every commit). **In flight: four fresh reviews (Opus xhigh), each reports by hand-back (if one dies: SendMessage its id, else a fresh one from its brief):**

1. **Voice, MINE - everything measured, only review 9 left.** `BENCH-voice-5d.md` (exchange/voice-review) holds it all: bench on `d76612d` 32/32 + 25/26; **round 5e** `f4ed3f3` (`wip/voice-r5e`, worktree `voice-r5e`; `BUILD-voice-5e.md`: the bench's `queue.both-read` ARMED, 32/32 + 26/26; deviation to judge: it edited `fake-chef.cjs`, a `stopMs` entry); **e2e: 20/21 re-judged** (`p5` never exercised, as always): e2e1's two reds and e2e2's one were MY driver's rules (E1's 6 s window predates them; « oui » timed from the question's text fell in `ECHO_MARGIN_MS` 800; a last unanswered part counted as a cut), each corrected with round 2's 3 real cuts still caught; corrected driver `3c4d4daa`'s scratchpad `e2e5d/drive5d.mjs`. README R8-6 done `cd01df6` on `wip/voice-r5b`. **Review 9** `af519ba4a06e3d46d` (`exchange/voice-review/frozen9`, scoped to 5e) -> disposition -> merge `wip/voice-r5e` into `wip/voice-r5b`, then `wip/voice-r5b` (5+5b+5c+5d+5e+README) into main, docs current, a word to work (bench, e2e, peaks: bench 96-125 MB). Residue: `DISPOSITION-voice-8.md` (R8-2). Listener STOPPED: restart only on the owner's word or my need.
2. **notice-cut: r8 MERGED `cbee936`; micro-round 9 BUILT `7a83c3c`** (`wip/notice-cut-r9`, worktree `notice-cut-r9`; cut 30/30 (2 red on `cbee936`), regression 66/66, 12/12 mutants; S1 lstat + the roster edit with the real path, outside-the-root says it cannot; N2 `function shq` hashed; N4 archive row level 0) -> **fresh review 9 RUNNING** `a7938a2f16c3cf708` (Opus xhigh, `exchange/notice-cut-review/frozen9` at `7a83c3c`, -> `REVIEW-notice-cut-9.md`; lead given: `lstat` of a roster path with a trailing `/` follows the link, measured) -> disposition -> merge `wip/notice-cut-r9` before `.3`. N3 = `.3`'s `--release` note + the letter's DRIFT line.
   **16:45 I stopped voice review 9's run1** (borne pid 2323462, ran nothing): it held borne's lock 47 min waiting for `BORNE_MO=6500` at ~5 300 MB, and the 3 runs queued behind would all have hit `flock -w 3600` -> exit 75. Reviewer told to relaunch unchanged when >= 6 500, else hand back NOT RUN. Measured write-up: scratchpad `ec69ab5a` `FIELD-borne-lock-starvation-2026-12-06.md` -> `exchange/borne-review/` + `borne`'s round-3 letter (a round-4 question for work, not a fix in passing).
3. **gather review 14** `a7159d9b17994e329` (`exchange/round12/frozen14` at `fc5fa73`, the last unless it blocks) -> disposition, merge `wip/gather-r13` (base `de20abd` NOT on main).
4. **`borne`: review 3 DONE (0/4/8; S1 a REGRESSION for default callers: no `--collect` -> failed `borne-*` units stay loaded, manager `degraded`) -> round 4 BUILDING** `a750f26b136f3c98a` (Sonnet high, `exchange/borne-review/`, brief = `DISPOSITION-borne-duree-3.md`: S1-S4, N1 R01 via a fake `systemctl`, N2, N3, N7 X03, N8 (c) `.qui` says "waiting for memory"; round 3 saved `borne.r3.sh`) -> fresh review 4 (Opus xhigh, the last unless it blocks) -> both files + diff vs `borne.orig.sh` into `exchange/work-leader/out/` + the delivery letter (add A134's merge). The one-kill witness `r3/memkill-temoin.sh` stays NOT run (notifies the owner: ask him first). **Letter 184 (16h58) answered by work's 185 (17h01):** (b) `BORNE_ATTENTE` 1200 s default + validated (added to round 4 as item 10, builder told), 3 h default kept, 124 accepted - review 4 must check work's site-security witness script (its path: `exchange/borne-review/DISPOSITION-borne-duree-3.md` item 11) (reads 124 as "deadlock") cannot confuse borne's 124 (disposition item 11). My 8 leftover `run-p*` units (round 3's harness, 10:56) RESET by name; manager still `degraded` from 2 FIELD services (not mine).

**Work awaits (its 182) the `.3` letter (gate + prove-red: yes or no) and `borne` round 3's; my Opus share on 12-13.** 🔴 **pollux has NO `field:` row** (`bin/boot.mjs:1146` scans one level, pollux sits two deep, form E): fix after the micro-rounds merge, with an arm red on a two-deep field. castor + pollux: bus installed 12-06 01h (castor's letter unread). Never clean the scratchpads of `5247f673`, `e22f3498`, `fd3b9a60`, `7d2e70d7`, `1b83af23`, `a11c3f70`, `72b93828`, `4b8aac01`, `46d9b31c`, `732276bc`. Night's streams: `exchange/NIGHT-2026-12-03.md`.
- `.3`'s changelog block re-saying `.2`'s lost points: `5247f673`'s scratchpad `CHANGELOG-3-lost-bullets.draft.md` (~900 of the 2 400 chars).
- Then `.3` (000000 below). Boot rows to NAME at the close: `bus` + `field:*` (the who glue's one space, ships with `.3`), `channel:work-leader` (receipts), `budget`. The owner's sign-in expires 12-08 to 12-11 (work reminds him).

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
