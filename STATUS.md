# STATUS — Claude Toolbox, 2026-12-08 (sessions 4–36)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 12-08 09h5x (context ~160 k).** **The mutate round is MERGED** (`ee63ebd`, wording `5a194dc` unreviewed: wording only), pushed. **ITS FIRST MEASURED BATCH IS RUNNING**, started 09:45:11, est. ~274 min (to ~14h20), orphaned (`setsid -f sh exchange/mutate-run-1/batch.sh`), borne `BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000 BORNE_DUREE=35500`, `--jobs 1 --baselines 2 --timeout 3000`; mutate pid **3516446**, work dir `/tmp/comm-mutate-pGU0QL` (copies 47 MB on tmpfs, scope shmem 95 MB at start). Sampler + guard <2500 MB in `exchange/mutate-run-1/run.sh` (a background task of the 09h4x session: **after a relay nobody waits on it** - wait on pid 3516446, never `pgrep -f`). Announced to work: letter 200. 🔴 Caps: EVERY heavy run of mine `BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000` + `BORNE_DUREE` (12-02 rule). Usage protocol (179/180): builders Sonnet `high`, reviews Opus `xhigh`, counts Haiku, a line in `exchange/LANCEMENTS.tsv` BEFORE each launch. `/tmp` is tmpfs.

1. **FIRST - read the batch** (`exchange/mutate-run-1/`: `mutate-out.log` = mutate's verdict rows + `batch.sh: borne exit N`; `run.log`; `series.tsv` + `summary.json` = the sampler: the FIRST suite timed at 2G `--jobs 1`). Predicted (BUILD-fix3, from ram-4, unmeasured): all 9 REDDENED, first-socket with A126 as collateral, A38 A46 A50 A53 A57 A59 A106 UNJUDGEABLE orphaned (red in the baselines: their session legs), anykitty-null's leg READ not measured. **Then:** identify what is left in borne's scope after mutate exits (`agents.slice/borne-*.scope/cgroup.procs`: NEXT 2's orphans, free evidence), RESULT + a letter to work, FINDINGS #mutate-copies with the measured verdicts. Round history: `exchange/mutate-git/` (BRIEF-fix1..3 = my dispositions; REVIEW 3 S 9 N -> CHECK-fix1 1 S 8 N -> CHECK-fix2 0 S 7 N -> CHECK-fix3 0 S 3 N). **Follow-up round (named):** the 7 arms' session legs into the bench under its planted `claude` (as A58) - REVIEW S2: A46's `--print` leg is one removable line from a real Sonnet pane in my tab. **A132's S3 legs, what is NOT done** (`exchange/ram-5/CHECK-fix3..5-private-bench.md`, `RESULT.md`): the order is Node's byte sort (`readdirSync`), not the kernel's - the bench sorts after `kitty-1560998` until the pid wrap, so leg 2 never tells the first-socket pick apart here (N2, named in the code; `info132` prints it per run); S2 (the owner's kitty closing during leg 2 reddens the set control) named, improbable; the NOT ARMED path and a bench-first run never provoked; `affb2c3` and `5a194dc` (wording only) not reviewed; C1's leftovers (`attack.mjs:2817`, the `sh -c` claude fakes in the suite's cwd). Mutate's own not-verified (CHECK-fix3): two remote ways a leg could match with no mutant, reasoned only; Claude Code names outside the `CLAUDE` prefix pass the strip (none a handle, measured).
1b. **Then gather F3 + F4, MERGED `3ea9c36` and UNRUN** (`exchange/round12/`: BRIEF-gather-F3, REVIEW 0 S 4 N, CHECK-fix1 1 S 2 N, BUILD-fix2; fix 2 = a revert + wording, verified by MY diff - two hunks, `READ_CALL_TOKENS` untouched - not reviewed): `wake.mjs` notify `killSignal: "SIGKILL"`, A132 legs `f15c`/`f15a`/`f15` + `b15m`/`b15n` (30 s / 40 s). **After the batch:** the full gate under borne from the real root (the new legs must be GREEN; A22 still 57 998 B of 58 000), then its 6 mutants (`exchange/round12/mutants-gather-F3.json`, all predicted REDDENED by reading) in a mutate batch, then install `wake.mjs` in the 13 fields + a letter to work. **LESSONS §22 (form O):** fix 1 raised A22's budget by a global replace and nothing reddened - build the pin (A22's budget checked against a value held OUTSIDE `attack.mjs`), and every builder brief requires one-occurrence replaces + every off-target diff line listed.
2. Then `borne`'s orphans round (work's five proposals, `BORNE_GARDE=1`; its scope still held 7 processes after the gate, 2 after each selftest: identify them); notice-cut S1 + N1 N4 N5 N6 (`exchange/notice-cut-review/DISPOSITION-notice-cut-10.md`); `causeSig` (`FINDINGS.md#peer-state`).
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
