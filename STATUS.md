# STATUS — Claude Toolbox, 2026-12-08 (sessions 4–36)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 12-08 07h1x RELAY (context 252 k).** `.3` is shipped and installed everywhere (pushed `f842a74`). Tonight's work is the RAM round on branch `wip/private-bench`, NOT merged. 🔴 Usage protocol (179/180): builders Sonnet `high`, reviews Opus `xhigh`, counts Haiku, a line in `exchange/LANCEMENTS.tsv` BEFORE each launch. Heavy = `borne`, cap inside (`borne timeout -k 10 <s> sh <file>`); a background guard stops my scope under 2 500 MB available. `/tmp` is tmpfs. **No agent and no run in flight.** Letters 194-197 to work (the runs, S3's risk 03h47-04h09, the peak).

1. **FIRST - finish the RAM round: fix round 3, then merge.** Branch `wip/private-bench` (worktree `.claude/worktrees/agent-a4ab60541aefdf4a8`, HEAD `2c32124`): the bench is a PRIVATE kitty (dead D-Bus, double-forked: an orphan goes to `systemd --user` and keeps its cgroup), A95 in 3 batches, `reopen.mjs` `anyKitty()` (skips a kitty whose environ has `CLAUDE_COMM_BENCH=1`, oldest first), start-tick identity before any signal, A153 + A132 legs. Reviews (`exchange/ram-2/REVIEW-`, `CHECK-fix-`, `CHECK-fix2-`, Opus xhigh): S1-S3 and C1-C5 taken (C1 partly: `attack.mjs:2817` and the `sh -c` claude fakes still start in the suite's cwd, no leg). **Measured** (`exchange/ram-3/RESULT.md`, on `5487835`): `attack 160/160`, **1 214 MB at once, 1 212 inside the scope** (was 2 114, 1 848 outside). **Mutants** (`exchange/ram-4/RESULT.md`): mutate said VOID (its copies have no `.git`: A38 A46 A50 A53 A57 A59 A106 A142 red in EVERY run, the tool's defect), but against that baseline A132 and A153 are green and **all 9 mutants redden their own leg** (table there). **Fix round 3 (small, Sonnet high, then an Opus check):** the A132 "other one" leg's control must not redden on readdir order (measured: tmpfs listed the owner's socket BEFORE the bench in one run) - make it informational, the arming is carried by "only the bench" + the mutants; optionally C1's leftovers. **Then:** merge to main, full `node bin/boot.mjs` gate from the REAL root under borne (C1's exposure; windowed `BORNE_MO=6500 BORNE_MAX=3G`), caps down after it (`BORNE_MAX=2G`, `BORNE_MO` ~4 000, windowed and windowless alike: the windows are inside now), docs (README, CHANGELOG at release), install (`launch.mjs`, `reopen.mjs` are product) + `--check` in the 13 fields, delivery letter to work, `git worktree remove` both gate-wt (`<scratchpad 1824776f>/gate-wt`, `<scratchpad d3018465>/gate-wt`). **Then the mutate round** (`exchange/ram-4/RESULT.md`): copies with git, the launch arms' cause, and `KITTY_*` stripped from every copy's env - 🔴 caught by check 2 before it ran: under `runner-unmarked-kill` an A119/A130 runner inherits `KITTY_PID` = the OWNER's kitty and would SIGTERM it (`exchange/ram-2/LEADER-mutants-plan.md`, a LESSONS entry to write: before a mutant, take what its guard protects out of its world).
2. Then `borne`'s orphans round (work's five proposals, `BORNE_GARDE=1`; its scope still held 7 processes after the gate, 2 after each selftest: identify them); gather's F3 (`killSignal: "SIGKILL"` + arm R1); notice-cut S1 + N1 N4 N5 N6 (`exchange/notice-cut-review/DISPOSITION-notice-cut-10.md`); `causeSig` (`FINDINGS.md#peer-state`).
3. 🔴 **selftest's ARM A is blind to the turn boundary** (since 08-05; `exchange/release-3/REVIEW-selftest-arm-a.md` S3): its mail is pending at launch, SessionStart delivers it, Stop never runs. Measure first whether `claude -p` continues on a Stop `block`; its FINDINGS entry then (a gate input: gate rerun). N5 there: user-level hooks reach its sessions (1b, `#carried`).
4. **Voice review 9**: its measured half unrun (`exchange/voice-review/frozen9/REVIEW-voice-9.md`, `rv9/run1.sh` with `BORNE_ATTENTE=600`), then merge `wip/voice-r5e` -> `wip/voice-r5b` -> main, docs, a word to work. Listener STOPPED.
- Never clean the scratchpads of `5247f673`, `e22f3498`, `fd3b9a60`, `7d2e70d7`, `1b83af23`, `a11c3f70`, `72b93828`, `4b8aac01`, `46d9b31c`, `732276bc`, `ec69ab5a`, `139d4ae9` (`rv9w`, `rosters.mjs`). `CHANGELOG.md` is the SHIPPED surface only. My Opus share on 12-13.
- Boot rows to NAME at a close: `channel:work-leader` (receipts), `budget`. The user manager reads `degraded` from 2 FIELD services: not mine. The owner's sign-in expires 12-08 to 12-11.

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (windowed `BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000`, windowless `BORNE_MO=<cap+2500>`), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE; once the duration cap lands, every heavy run of mine sets `BORNE_DUREE` itself (`--prove-red` ran 12 h 45 on 12-01; the default will be 3 h). `.2` shipped 12-02 14h38 (gate 134/134 `36eef81`, `--prove-red` 3350 s).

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
