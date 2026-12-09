# STATUS — Claude Toolbox, 2026-12-09 (sessions 4–37)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 2026-12-09 14h59.** After the 14h28 relay: **flag-root** CHECK-fix3 (0 B 1 S 3 N; CS1-3 in MY patch a fifth time: `--release=x` still on PKG)
-> `DISPOSITION-check-fix3.md` -> **fix 4 `7d9f781`** (one runner `inst158` that throws on a release-shaped arg for PKG, unknown options on a kit
copy, CN1-3's two survivors armed; 19 mutants) -> CHECK-fix4 (0 B 1 S 2 N: CS1-4, PKG's install writes the tree through the ROOT) -> **fix 5
`f83ed6a`: the class REMOVED, A158 never runs PKG's install.mjs** (kit copies only, `inst158` throws by real path; 22 mutants own legs; own-bus world 0
changes vs 29 on fix 4's arm, `fix5/`) -> CHECK-fix5 (0 B 1 S 1 N: CS1-5, the children's inherited PWD) -> **fix 6 `3cf3ab9`**
(allowlisted env PATH/HOME/PWD, guard on the file's real path; `pwd-root` own-bus 0 vs 29 on fix 5, `fix6/`) -> its CHECK running. **leak-stream** CHECK-fix1 (1 S 6 N: the default bound unarmed) -> `DISPOSITION-check-fix1.md`
-> fix 2 by a fresh Sonnet builder (`BRIEF-build-fix2.md`) running. **status-unreadable** (STATUS 3's
"boot exits 1 on an unreadable STATUS.md") BUILT `51e7eca` on `wip/status-unreadable` (RED row + the close names the read + an arm), review 1
running, its arm's 4 prove-red runs QUEUED behind the batch (`exchange/status-unreadable/queue.sh`). Before the relay: **letter 218** to work (the `.7` delivery letter that 217 promised; work's
`--check` 0 re-measured). **flag-root:** CHECK-fix1 (0 B 3 S 6 N) -> fix 2 `1f84fc0` -> CHECK-fix2 (0 B 3 S 4 N; CS1-2 was in MY patch again,
a release control running `--release` on the tree under test) -> **fix 3 `308a28a` + `8f631e7`**: ONE parse, the only reader of argv; every
`--release` of A158 on a kit COPY; the ancestor walk lexical and real; **16 mutants, each red on its own leg, `mutate --check` 16**
(`exchange/flag-root/fix3/`). **leak-stream:** review 1 (1 B 3 S 6 N, all on the ARMS: the old scanner passes A157) -> `DISPOSITION-review-1.md`
-> **fix 1 `2d6881c`** (Sonnet builder): a count arm, a damage arm, a bad-bound arm, the last-chunk fixture, 11 mutants (`BUILD-fix1-leak-stream.md`).

1. **RUNNING: root-spelling's mutant batch**, 11 mutants (`exchange/batch-rs/mutants-batch-rs.json`), 13 suites from 13h36, **ends ~19h00**, mutate pid
   **3565826** (borne, `BORNE_DUREE=41500`), log `exchange/batch-rs/run.log`. Alive: `kill -0 3565826`; wait with `tail --pid`. **No tracked edit in
   main until it ends** (worktrees and `exchange/` are fine). Judge mutate's own verdict lines; a WRONGLEG or SURVIVED is a finding; write
   `exchange/batch-rs/VERDICT.md`, then a word to work.
2. **RUNNING; each reports into whichever session is live** (background agents survive a `/clear`: the leak-stream reviewer's hand-back
   reached this session after the 13h51 one). `ListAgents` finds them to resume:
   - **flag-root: CHECK-fix6 = 0 B 0 S 3 N -> CLEAN FOR MERGE at `3cf3ab9`.** First, while the batch runs: fix 7 for its 3 N (env control child,
     decoy PWD + `pwd-root` back in the spec, CN3-6's comment or a PKG snapshot), per `exchange/flag-root/DISPOSITION-check-fix6.md`, then CHECK-fix7, then its CHECK by the same reviewer. Five rounds have each found
     the worst defect in my previous patch (LESSONS form L): at every fix, REMOVE before you add.
   - **leak-stream fix 2 BUILT `42c353f`** (15h00; `BUILD-fix2-leak-stream.md`: S1's default-bound conjunct in A159, 12 mutants own legs, N1 armed,
     N4 wording). 🔴 Its A159 cut now peaks **221 MB (was 63)**: a new term inside the gate, measure it there. NEXT: its CHECK by the
     review-1 reviewer (resume it; a fresh one from `BRIEF-review-1.md` if gone) on a NEW frozen3. Arms A159-A161 (flag-root owns A158: MERGE
     FLAG-ROOT FIRST). Never delete `frozen1`/`frozen2` while a process may read them.
   - **status-unreadable review 1** (fresh Opus) -> `exchange/status-unreadable/REVIEW-1-status-unreadable.md`. Its arm: `queue.sh` waits on the batch's
     pid, then `run.sh` under borne (green + `read-bare` `close-no-branch` `row-warn`, ~10 min) -> `exchange/status-unreadable/*.out`, `run.log`. `queue.sh` is pid **8711** (a background job of the
     14h28 session): if `kill -0 8711` fails while `run.log` is absent, relaunch `sh exchange/status-unreadable/queue.sh` in the background. Never
     touch `frozen1` there before it ran. Judge: green's arm ✓, each mutant's arm ✗. Merge it with the others in 2b.
   - A report missing at boot, with its agent absent from `ListAgents`: it died. Launch fresh from the same brief.
2b. **Then, both clean AND the batch done:** merge flag-root, then leak-stream; run the gate under borne (`exchange/gate-12-09/run.sh` as the
   model); install here (kit tools: no release note); a letter to work. FINDINGS's N10 line and STATUS's N10 then say closed. Each branch's
   mutant batch under borne (flag-root's 22: `exchange/flag-root/fix5/mutants-flag-root-fix5.json`).
   - Named, not built: flag-root's `--help` exits 2, and its CN6 (the stub's unquoted `update:` line, shipped: a release); leak-stream's
     binary-blob term (about 40 times the blob in `textOf`: a ~37 MB blob anywhere in history puts a cold scan past 1.5 GB, and boot's row runs it uncapped).
   - Named, not built: root-spelling's N2 (`folderIds` lexical) and `x=../real/x`, N4 (dangling in-project link); `--add-agent`'s code outside busPrint; boot `--fast`'s memory per row.
2c. 🔴 **NEW, after the batch (mutate is running it): `test/mutate.mjs:340`'s `suiteEnv` keeps `PWD`/`OLDPWD`** (flag-root CHECK-fix5 CS1-5):
   any arm spawning an install without its own env lets a mutant reading PWD write the tree mutate was launched from. Set PWD to the suite's
   cwd, drop OLDPWD, then sweep the gate's install spawns for an inherited env. Its own branch, review, arm.
3. **Carried:** the 7 arms' session legs into the bench (REVIEW S2: A46's `--print`); A132's S3 legs NOT done (`exchange/ram-5/`); pin-settle's
   not-verified (the 1 s settle under saturation, N4 N5; `stopKitty` without its 2 s wait); mutate's (CHECK-fix3); `causeSig` (`#peer-state`); A113's
   1-in-11 of batch 1 unexplained (0 in 15 since). **New:** run the `--fast` field checks in parallel (3.8 s); `mktree.mjs` copies FINDINGS.md (r11 N6).
4. 🔴 **selftest's ARM A is blind to the turn boundary** (since 08-05; `exchange/release-3/REVIEW-selftest-arm-a.md` S3): its mail is pending at launch, SessionStart delivers it, Stop never runs. Measure first whether `claude -p` continues on a Stop `block`; its FINDINGS entry then (a gate input: gate rerun). N5 there: user-level hooks reach its sessions (1b, `#carried`).
5. **Voice review 9**: its measured half unrun (`exchange/voice-review/frozen9/REVIEW-voice-9.md`, `rv9/run1.sh` with `BORNE_ATTENTE=600`), then merge `wip/voice-r5e` -> `wip/voice-r5b` -> main, docs, a word to work. Listener STOPPED.
- Never clean the scratchpads of `5247f673`, `e22f3498`, `fd3b9a60`, `7d2e70d7`, `1b83af23`, `a11c3f70`, `72b93828`, `4b8aac01`, `46d9b31c`, `732276bc`, `ec69ab5a`, `139d4ae9` (`rv9w`, `rosters.mjs`), `a437b03f` (`pipe1` `pipe2` `fix7`: the SIGPIPE strace and probes). `CHANGELOG.md` is the SHIPPED surface only. My Opus share on 12-13.
- Boot rows to NAME at a close: `channel:work-leader` (receipts), `budget`, `gate` while the bytes after its green differ only by a release note (CHANGELOG.md is a gate input: the 12-09 gate ran on `5334cb7`, `5d7898c` added the note). The user manager reads `degraded` from 2 FIELD services: not mine. The owner's sign-in expires 12-08 to 12-11.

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
