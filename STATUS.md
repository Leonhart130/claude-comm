# STATUS — Claude Toolbox, 2026-12-09 (sessions 4–37)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 19h37 (`date`): mutate-pwd (2c) MERGED `6f18a57`** (review 1 + CHECK-fix1..3, fix 1 the builder's, fixes 2-4 mine; `--check` on main
green, 13 leak-stream mutants applicable). Not yet gated. Building: status-unreadable fix 2, unknown-flags fix 1.

**▶ 19h23 (`date`): three fix rounds BUILDING, nothing else running.** status-unreadable CHECK-fix1 = 0 B 3 S 5 N -> fix 2 (resumed builder,
`DISPOSITION-check-fix1.md`). unknown-flags review 1 = 0 B 4 S 6 N -> main merged INTO the branch by me (`3d3e225`, append-append, both kept)
-> fix 1 (fresh builder, `BRIEF-build-fix1.md`; S1: bare words and en/em dashes still reach the default act). mutate-pwd review 1 = 0 B 1 S
7 N -> fix 1 (resumed builder; S1: the control proved `suiteEnvIn`, not the spawn). Each then CHECKed by its own reviewer (resumable).
🔴 Agents share the scratchpad's root: one cleaned with a glob. Every brief now gives each agent its own sub-folder.

**▶ 19h19 (`date`): leak-stream MERGED `521917a`** (fix 4 `d25292d` = N1 N2; CHECK-fix4 0 B 0 S; fix 5 `4f6fab2` comment only, mine: 23 904 B
measured). Not yet gated. Dry-run: status-unreadable and mutate-pwd merge clean on it. 19h09: leak-stream CHECK-fix3 = 0 B 0 S 2 N -> fix 4;
status-unreadable fix 1 **BUILT `92cd35e`** -> **CHECK-fix1 RUNNING** (fresh, `frozen2`, `BRIEF-check-fix1.md`); mutate-pwd (2c) **BUILT `c55224a`**
-> **review 1 RUNNING** (`frozen1`); unknown-flags review 1 still RUNNING. 🔴 **A finished agent from BEFORE a `/clear` does not resume**
("No transcript found", measured twice); one that finished in THIS session resumes (CHECK-fix4, 19h1x). Report missing = launch fresh. Live ids: tail of `exchange/agent-ids.tsv`.

**▶ 2026-12-09 19h03 (`date`), relay at 258 k. flag-root MERGED `73a5e20` (not yet gated). NEXT: merge each other branch as its check lands clean (item 1), then the GATE under borne (2b).** Earlier, 18h44: **Root-spelling's batch ENDED 18:36: 11/11 REDDENED** own arm and leg, batch 3's WRONGLEG now red by the runner
(`exchange/batch-rs/VERDICT.md`); letter **220** to work. Work's **219**: `relay.mjs --status --agent x` ARMED a relay - unknown flags are ignored and
the default action runs (`#unknown-flag-acts-on-all`'s class, fixed 09-13 in comm and pair only) -> NEW branch **`wip/unknown-flags`**, a Sonnet
builder on `exchange/unknown-flags/BRIEF-build-1.md` (every acting tool refuses, arm A162; its runs ORPHANED: a bare relay.mjs from a sub-agent's
shell arms MY relay). 🔴 **Found: a sub-agent's PERMISSION DIALOG sat ~3.5 h in my window** (15h06-18h43): the status-unreadable reviewer's Bash
call waited for the owner, and my relay read "no input box on screen" all along (notify-send once at 5 min, its why generic). Reviewer stopped and
resumed without that probe; every agent told: a command needing a prompt is skipped and named. Read-only probe: scratchpad `boxprobe/screens.jsonl`.
Agent ids to resume: `exchange/agent-ids.tsv`.

1. **RUNNING (each reports into whichever session is live; resume a finished one by its id):**
   - **flag-root MERGED `73a5e20`** (fixes 1-11; 9-11 comment only; CHECK-fix10 0 B 0 S, its CN1-10 two words fixed by me in `297824d` after reading
     the code). Dry-run vs the new main: leak-stream and status-unreadable merge clean; **unknown-flags CONFLICTS** (resolve at its merge).
   - **leak-stream: CHECK-fix2 = 0 B 0 S 2 N -> CLEAN FOR MERGE at `42c353f`** (`DISPOSITION-check-fix2.md`). **Fix 3** by the fix-2 builder (resumed):
     N2 an exact-count conjunct (the chunk SIZE was armed only by an incidental empty tree) + mutant, N1 the 33 x 1 MiB+1 fixture (154 MB/child, not
     220) measured inside A159 -> **fix 3 BUILT `affb60a`** (13/13 own legs; children 157/150 MB, scope 142) -> CHECK-fix3
     RUNNING on `frozen4`. 🔴 A159's cut peaks 221 MB
     (was 63): a new term inside the gate. Never delete `frozen1`/`frozen2`/`frozen3` while a process may read them.
   - **status-unreadable `51e7eca`**: review 1 = **0 B 3 S 5 N** (S1 `existsSync` calls EACCES-through-a-dir "absent", S2 the arm checks the close's words
     not its refusal, S3 `chmod u+r` for EISDIR) -> `DISPOSITION-review-1.md` -> **fix 1 by a Sonnet builder** (`BRIEF-build-fix1.md`, 6 mutants, prove-red
     under borne) -> `BUILD-fix1-status-unreadable.md` -> CHECK-fix1 by the same reviewer. N1 (a FIFO hangs boot) and N3 (leak-check skips an
     unreadable file in silence) carried. Its arm's 4 runs
     JUDGED: green ✓, each mutant ✗ on its own conjunct, peak 108 MB (`exchange/status-unreadable/ARM-RUNS.md`).
   - **unknown-flags: BUILT `63af187` + `a6e0e63`** (`BUILD-unknown-flags-1.md`): 13 tools refuse an unknown flag (relay close wake launch reopen restart
     handoff exchange-bell claim team ledger restart-signal boot; leak-check after `--install-hooks`), A162 14 legs, 14 mutants own legs, callers 0
     unknown (static: 64 files, 13 field trees (review 1 N5: 13, not 14)). Its gap: controls stop at "no session", so "before any action" is UNARMED. **Review 1 RUNNING**
     (fresh Opus, `BRIEF-review-1.md`, `frozen1`) -> `REVIEW-unknown-flags-1.md` -> a disposition. Ships to the 13 fields at install: a letter to work.
   - A report missing at boot, its agent not resumable: launch fresh from the same brief.
2b. **Then, each clean (batch done 18:36):** merge flag-root, then leak-stream, then status-unreadable (then unknown-flags when clean); run the gate under borne (`exchange/gate-12-09/run.sh` as the
   model); install here (kit tools: no release note); a letter to work. FINDINGS's N10 line and STATUS's N10 then say closed. Each branch's
   mutant batch under borne (flag-root's 22: `exchange/flag-root/fix5/mutants-flag-root-fix5.json`).
   - Named, not built: flag-root's `--help` exits 2, and its CN6 (the stub's unquoted `update:` line, shipped: a release); leak-stream's
     binary-blob term (about 40 times the blob in `textOf`: a ~37 MB blob anywhere in history puts a cold scan past 1.5 GB, and boot's row runs it uncapped).
   - Named, not built: root-spelling's N2 (`folderIds` lexical) and `x=../real/x`, N4 (dangling in-project link); `--add-agent`'s code outside busPrint; boot `--fast`'s memory per row.
2c. 🔴 **NEXT FREE SLOT, brief READY `exchange/mutate-pwd/BRIEF-build-1.md` (a Sonnet builder; log it first): `test/mutate.mjs:340`'s `suiteEnv` keeps `PWD`/`OLDPWD`** (flag-root CHECK-fix5 CS1-5):
   any arm spawning an install without its own env lets a mutant reading PWD write the tree mutate was launched from. Set PWD to the suite's
   cwd, drop OLDPWD, then sweep the gate's install spawns for an inherited env. Its own branch, review, arm.
3. **Carried:** **mutate-pwd N7: boot spawns the gate with no env and no cwd (`bin/boot.mjs:2125-2126`): under boot, a suite's exposed spawns carry PWD = the LIVE repo (its own change, its own arm); N8 `CLAUDE_PROJECT_DIR` allow-listed with its value (inert today).** the 7 arms' session legs into the bench (REVIEW S2: A46's `--print`); A132's S3 legs NOT done (`exchange/ram-5/`); pin-settle's
   not-verified (the 1 s settle under saturation, N4 N5; `stopKitty` without its 2 s wait); mutate's (CHECK-fix3); `causeSig` (`#peer-state`); A113's
   1-in-11 of batch 1 unexplained (0 in 15 since). **New:** a permission dialog read as "no input box on screen (a dialog, a menu…)" for 3.5 h (12-09): measure its shape (`boxprobe/screens.jsonl` 17:42Z: "Bash command · from the general-purpose agent") and say "a permission dialog waits for the owner" in relay/wake's why; run the `--fast` field checks in parallel (3.8 s); `mktree.mjs` copies FINDINGS.md (r11 N6).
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
