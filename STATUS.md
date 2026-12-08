# STATUS — Claude Toolbox, 2026-12-08 (sessions 4–36)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 12-08 15h1x.** **`pin-settle` MERGED (`481bfcc`), gate `attack 160/160` 1 290 s, peak 1 521 MB in the scope (`exchange/ram-8/`).** A22's budget is pinned to
FINDINGS `#bus-read-in-one-call` (exactly one heading + one sentence; the control moves each value and arms the count rule): LESSONS §22's form O is a
gate now. A153's `identity()` runs three trials: the stranger read after a 1 s settle (the stop-by-pid race PROVOKED, 50/50 alive at once on ONE core,
0/50 unpinned: `exchange/pin-settle/PROBE-race153.md`), `own` read at once, a TERM-deaf `own` for the SIGKILL step. REVIEW 1 S (MINE, LESSONS §23) 7 N;
CHECK-fix1..3 0 S. **Batch 2 RUNNING since 15:18:32, mutate pid 1614466, copies in `/tmp/comm-mutate-pKdCmE`** (`exchange/mutate-run-2/`: `run.sh` setsid-orphaned with the sampler + the <2 500 MB guard, its log `run-sh.log`; wait on the PID, the harness does not track it; 13 mutants = gather F3's 6 + pin-settle's 7, 15 suites, `--jobs 1`, ~5-6 h, announced
in letter 204: "fin vers 21h-21h30, je t'écris à la fin"). 🔴 Caps: EVERY heavy run of mine `BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000` + `BORNE_DUREE`
(12-02 rule). Usage protocol (179/180): builders Sonnet `high`, reviews Opus `xhigh`, counts Haiku, a line in `exchange/LANCEMENTS.tsv` BEFORE each launch;
every builder brief requires one-occurrence replaces and every off-target diff line listed (LESSONS §22). `/tmp` is tmpfs. Wait on a PID, never `pgrep -f`.

1. **FIRST - is batch 2 alive?** `kill -0 1614466` (never `pgrep -f`); when it is gone, read `run-sh.log`'s tail. **Then its verdicts:** `exchange/mutate-run-2/mutate-out.log` (+ `run-sh.log`, sampler) -> `RESULT.md` as run-1's, FINDINGS `#mutate-copies`;
   the A22/A153 detail of a BASELINE (`/tmp/comm-mutate-*/baseline-1.txt`: boot never prints an arm's keys) is the only run evidence of the new text.
   CHECK-fix1 N4: `own-no-sigkill` drops SIGKILL from the bench kitty's stop too - after the batch, read borne's scope line and look for a kitty with
   `CLAUDE_COMM_BENCH=1` left. Then letter 205 to work (the end announced in 204).
   **Batch 1's threads (`exchange/mutate-run-1/TRIAGE.md`):** (a) closed by `pin-settle`. (b) **A113 red 1 suite in 11**, NOT the mutant's (by reading):
   its 4 legs rang with no Enter (`ownUnsent` false: `own.cut` / `mayHide` / `hiddenBelow`, which one NOT printed) - count it over batch 2's 15
   suites (`grep '✗ A113' /tmp/comm-mutate-*/*.txt`), then make its detail print the condition. (c) **the scope's leftovers = A112's box waiters**
   (`wake.mjs --until-rung`, 7 at ram-7, 9 at ram-8, all gone by +5 s): alive from A112 to the suite's end because the box is removed in `atExit`
   (`test/attack.mjs:6748`); remove `rb`/`rc` at the block's end (NEXT 2), cost not measured.
   **Follow-up round (named):** the 7 arms' session legs into the bench under its planted `claude` (as A58) - REVIEW S2: A46's `--print` leg is one
   removable line from a real Sonnet pane in my tab. **A132's S3 legs, NOT done** (`exchange/ram-5/CHECK-fix3..5-private-bench.md`, `RESULT.md`): Node's
   byte sort (`readdirSync`) keeps the bench after `kitty-1560998` until the pid wrap, so leg 2 never tells the first-socket pick apart here (N2); S2
   named, improbable; the NOT ARMED path and a bench-first run never provoked; `affb2c3` and `5a194dc` (wording only) not reviewed; C1's leftovers
   (`attack.mjs:2817`, the `sh -c` claude fakes in the suite's cwd). Mutate's not-verified (CHECK-fix3): two remote ways a leg could match with no
   mutant, reasoned. pin-settle's not-verified: the 1 s settle under real saturation (N4), a stranger dying of another cause within it (N5), `stopKitty`
   without its 2 s wait is uncovered on an idle host (CHECK-fix1 N3: 0/30 unpinned), the deaf trial on another `sh`/`sleep`.
2. Then `borne`'s orphans round (work's five proposals, `BORNE_GARDE=1`; the gate's leftovers are A112's box waiters, NEXT 1 (c); 2 after each selftest: identify them); notice-cut S1 + N1 N4 N5 N6 (`exchange/notice-cut-review/DISPOSITION-notice-cut-10.md`); `causeSig` (`FINDINGS.md#peer-state`).
3. 🔴 **selftest's ARM A is blind to the turn boundary** (since 08-05; `exchange/release-3/REVIEW-selftest-arm-a.md` S3): its mail is pending at launch, SessionStart delivers it, Stop never runs. Measure first whether `claude -p` continues on a Stop `block`; its FINDINGS entry then (a gate input: gate rerun). N5 there: user-level hooks reach its sessions (1b, `#carried`).
4. **Voice review 9**: its measured half unrun (`exchange/voice-review/frozen9/REVIEW-voice-9.md`, `rv9/run1.sh` with `BORNE_ATTENTE=600`), then merge `wip/voice-r5e` -> `wip/voice-r5b` -> main, docs, a word to work. Listener STOPPED.
- Never clean the scratchpads of `5247f673`, `e22f3498`, `fd3b9a60`, `7d2e70d7`, `1b83af23`, `a11c3f70`, `72b93828`, `4b8aac01`, `46d9b31c`, `732276bc`, `ec69ab5a`, `139d4ae9` (`rv9w`, `rosters.mjs`). `CHANGELOG.md` is the SHIPPED surface only. My Opus share on 12-13.
- Boot rows to NAME at a close: `channel:work-leader` (receipts), `budget`, `gate` while `bin/boot.mjs` differs from the 12-07 prove-red only by its comment at :2908 (round 5). The user manager reads `degraded` from 2 FIELD services: not mine. The owner's sign-in expires 12-08 to 12-11.

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (`BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000`, windowed or not since 12-08: the windows are inside the scope), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE; once the duration cap lands, every heavy run of mine sets `BORNE_DUREE` itself (`--prove-red` ran 12 h 45 on 12-01; the default will be 3 h). `.2` shipped 12-02 14h38 (gate 134/134 `36eef81`, `--prove-red` 3350 s).

0000000. **Still open from `.3`'s queue** (the paragraph moved 12-03 VERBATIM to `FINDINGS.md#carried`): notice-cut's found-not-fixed (a hand-written message's `ts`/`from` unbounded in the nudge, ~25 B); (d) the cheap `--prove-red` round 4 (`exchange/REVIEW-cheap-prove-red-3.md` F1 + notes, the gate row's `NaNd ago`): NOT started. 🔴 A script gating `--prove-red` on "✓ gate" never runs it (gate on `attack N/N`); never `boot.mjs --prove-red` outside `borne` (LESSONS §17); wait on a PID, never `pgrep -f`.
   **Then mine:** the replace path's microsecond (`exchange/WIP-relay-microsecond.md`: race 524 µs max, the cure's lock 26 µs), built with 0000b (b).
   Carried from the gather: F6's other half, round 7's F10 F11, U4, MX11; P2's `ulimit -f 0`; systemd < 254. A33's race fixed `39029dd`, A77's twin `7eb539a`: whether it caused the two reds is UNCONFIRMED.
00000, 0000v, 0000b, 00, 0a, 0000a-6. **Moved VERBATIM to `FINDINGS.md#carried`, each as open as it was:** RAM (work's 97) + the voice tool (12-06); §12's control, then work's 90 / 82 / 81 in their order (12-02; read it before the voice tool's Work step); `2026-11-09.1`'s usage gate (work's `"refuse"`, no real reopening yet) + the inventory's order after `.2` (③-⑥, the PreToolUse hook, work's 32) (12-03); `2026-11-08.1`'s mutants not run, letters for altair/deneb/atlas's leaders, selftest's plugins, Ctrl+Z, A31's own-`/clear` blame, `who`'s two states, rigel's ideas (11-29, 12-01).
0. 🔴 **RESUME `2026-11-05.2`: built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`** (next-bell, heavy,
   the CLI's caller from its session, the xvfb bench). **The procedure: `exchange/WIP-next-bell-RESUME.md`.** 🔴 Main is 26
   commits past the branch (11 bin files, +2004 lines): its `git restore --source=` would take them back - MERGE.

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
