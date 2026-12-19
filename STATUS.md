# STATUS — Claude Toolbox, 2026-12-19 (sessions 4–38)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 2026-12-19 17h07. The owner, 15h56: plenty of weekly usage left, use it on anything useful; settle the RAM with work; no crash, leave them a margin (they are on
the PC). Agreed with work: one heavy command at a time, its agents first; no new window under 2 500 MB; voice's measurement only after Sunday 12-20 05h00 (weekly reset). Usage 50 % at 17h07: no secondary agent from 75 % (`node bin/usage.mjs`), `borne` runs (no usage) after. NOTHING of today is merged into main or shipped.**

**RUNNING, each reports into this session by itself, also after a /clear:** b.'s CHECK-fix3 (checker aebf355d0a6938496) · the evening alarm (pid 492015, its time in a.) · e.'s probe. **Until that alarm: reading and small probes only, work is taking a TIMED measure.**
**NEXT, in order:** (1) CHECK-fix3 comes back: write its `DISPOSITION-check-fix3.md`. Ready -> (2). A BLOCK -> no fourth fix tonight: `boot-reads-why` waits, skip to (3) with two branches. SHOULDs: fix them only if small, then the same checker.
(2) At the alarm, read work's messages first, then `reads.json` (c., ~45 min). (3) Merge (d.), the gate, `--prove-red`. (4) Both green -> the release. (5) a. (~75 min). If work asks for the slot: `systemctl --user stop <my borne-*.scope>` (never the `borne` pid alone), tell it, requeue once ITS command holds the lock.

a. **The mutant rerun (A162) was STOPPED at 16h38 by me, for work's agent (agreed): no verdict yet.** Its first baseline finished: A162 green, 7 red = the known detached ones (`FINDINGS.md#mutate-copies`). Restart AFTER 18h45, once the gate and `--prove-red` are done (~75 min, all from zero):
   `setsid -f env BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000 BORNE_DUREE=11500 borne node test/mutate.mjs $PWD/exchange/attack-nobench/mutant.json --jobs 1 --baselines 2 --timeout 3000 < /dev/null > <log> 2>&1`. Want REDDENED. Wait on the pid (`tail --pid`).
   **The heavy slot, work's answer of 17h07: NOTHING heavy of mine before the evening alarm** (chef-technique runs 246 tests, 3 browsers and a TIMED measure outside `borne`, under its own lock `~/.cache/chef-technique-r1851/mesure.lock`: look at it too; direction-artistique one `borne` run). Work writes if it ends earlier, or runs over.
b. **Three branches, each reviewed by reading (briefs, BUILD, REVIEW, DISPOSITION in `exchange/<dir>/`; rules: `exchange/RULES-builder.md`, `RULES-reviewer.md`):**
   - `wip/permission-why` 13a5108 (`exchange/permission-dialog/`): wake/relay say "a permission dialog waits for the owner"; arm A163. READY for the gate, which is A163's FIRST run in the real suite (its legs ran on an extract; M11 and M13, the relay leg, run by me 12-19: control true, 4 of 4 mutants false).
   - `wip/prove-red-orphan` 6111e3a: `boot --prove-red` refuses a launch with no claude + kitty above (LESSONS §26). Its arms' FIRST real run 16h44: all three as declared (attached ✓ ✓, orphaned COULD NOT RUN; `exchange/arms-12-19/runs/orphan-1/*.out`); the mutants are c.
   - `wip/boot-reads-why` 3a292b7 = fix 3 (`BUILD.md ## Fix 3`): closes CHECK-fix2's BLOCK (a gitlink's path is scanned), a 5 s limit on `git()` and on `install --check`, a project whose `config.json` is not a file is not asked. **CHECK-fix3 RUNNING**
     (`CHECK-BRIEF-fix3.md` -> `REVIEW.md ## CHECK-fix3`; after a /clear, a fresh checker, opus xhigh). Ready -> `reads.json`: its baseline is the first real run of `cfgFifo`, `setFifo`, `statusFifo`, `multiFifo`. Another BLOCK -> this branch waits, the other two ship without it.
   - `wip/merge-12-19` (worktree `merge-12-19`) = main + the first two, clean, syntax read; the third merges clean on it (`git merge-tree`); LESSONS §26's remedy and `FINDINGS.md#mutate-copies` are written there (`bb9cb4b`). NOT gated.
c. ✅ **The 14 mutants of `orphan.json`: 14 of 14 REDDENED on the leg they name**, baselines as declared, no tree left dirty (`exchange/arms-12-19/runs/orphan-2/`, 12-19 17h06). Next `reads.json` (34, from Fix 3's table; X3 not in it, it may survive by design), then `status.json` (16), both `--check`ed on 3a292b7:
   `BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000 BORNE_DUREE=5400 borne node exchange/arms-12-19/batch.mjs exchange/arms-12-19/reads.json exchange/arms-12-19/runs/reads-1 --jobs 3`, ATTACHED (background Bash of the session), ~45 min; never before the evening alarm. If bytes move: `mk-*.mjs <ref>`, then `--check`.
d. Merge the three (two touch `bin/boot.mjs`), one gate ATTACHED (~25 min, 1.4 GB), `--prove-red` ATTACHED (~72 min), `status.json` again on the merged arm only if the merge moved its bytes. Then a release (wake + relay ship): CHANGELOG (`exchange/release-12-19/CHANGELOG-draft.md`, its quotes checked against the code; before the gate), 13 fields, docs,
   a letter to work (`LETTER-draft.md` there). 2ba740c and 8bf8531 are signed Opus but Sonnet wrote them: right it at the merge.
e. **Next change, measure first:** a MAIN session's dialog still reads "mid-turn, not rung" (wake answers before it reads the screen), and nobody tells the OWNER. The runtime writes `status: "waiting"` (`bin/who.mjs:82`).
   Probe running until ~00h12 (pid 185598, read-only): `exchange/waiting-status/states.jsonl`. Also: `untoldRelay` (`comm.mjs` ~478) misses a relay that stopped after its /clear.
f. **Work's letter 224 (16h47), after Sunday 05h00, not urgent:** neutral names for its folder and agents, a paraphrase for the owner's quoted sentences, current version only. 🔴 **Prepare on a LOCAL branch, push NOTHING of it: the owner has not said yet;
   work asks them.** Before, at `a495850`: the folder 55 hits in 13 files (1 in code: a line `install.mjs` prints, ~990), 12 of its agent names, 21 hits in 5 files (word match: some may be plain words). Answer = a letter in `out/` with `git grep` before and after, and the names kept because a test or a path needs them.

🔴 **`setsid -f` is for mutant batches and sub-agents' runs ONLY; the gate and `--prove-red` run ATTACHED.** Named: `comm.mjs send`/`dismiss`'s guard reads only `-`-prefixed args. unknown-flags' collateral A122 A132 = 1 run of 61: load, unconfirmed.

🔴 **Agents:** one RUNNING at a `/clear` goes on and reports into the cleared session (12-09, build 1); one FINISHED before it does not
resume (3 times); one finished in the same session does. Own scratch sub-folder each; "a command needing a prompt is skipped and named"
in every brief (a dialog sat 3.5 h, 12-09). A sub-agent's background command was SIGKILLed at 848 and 882 s twice (mine ran 24 min):
heavy runs of theirs go `setsid -f` (never a gate or a `--prove-red`). Ids: `exchange/agent-ids.tsv`.
**Named, not built:** flag-root's `--help` exits 2 and CN6 (the stub's unquoted `update:` line: a release); leak-stream's binary-blob term
(~40x the blob in `textOf`; boot's row runs it uncapped); root-spelling's N2 (`folderIds` lexical, `x=../real/x`), N4; `--add-agent`'s code
outside busPrint; boot `--fast`'s memory per row; unknown-flags CHECK N1 (claim/restart-signal/exchange-bell refuse with 2, usage code 64),
N3 (fullwidth hyphens), review N3 (`--kept`/`--after-turn` skip the filter); status-unreadable N5 (lock dir as a field WARN), **N6 + review-1
N1 (FIFO) + N3 (leak-check skips an unreadable file) + CHECK-fix4 N1-N3 (labels): one change "boot's reads say why", its own arm.** gate-in-session review N1 (A162's `world=` comes from the code under test:
print an independent witness beside it), N3 (an in-session mutant no catalogue carries), N6 (an A130 cut needs ~2 000 tasks and >900 s);
boot's DRIFT rows print the same file list twice (form D, the budget).
3. **Carried:** **mutate-pwd N7: boot spawns the gate with no env and no cwd (`bin/boot.mjs:2125-2126`): under boot, a suite's exposed spawns carry PWD = the LIVE repo (its own change, its own arm); N8 `CLAUDE_PROJECT_DIR` allow-listed with its value (inert today).** the 7 arms' session legs into the bench (REVIEW S2: A46's `--print`); A132's S3 legs NOT done (`exchange/ram-5/`); pin-settle's
   not-verified (the 1 s settle under saturation, N4 N5; `stopKitty` without its 2 s wait); mutate's (CHECK-fix3); `causeSig` (`#peer-state`); A113's
   1-in-11 of batch 1 unexplained (0 in 15 since). **New:** a permission dialog read as "no input box on screen (a dialog, a menu…)" for 3.5 h (12-09): measure its shape (`boxprobe/screens.jsonl` 17:42Z: "Bash command · from the general-purpose agent") and say "a permission dialog waits for the owner" in relay/wake's why; run the `--fast` field checks in parallel (3.8 s); `mktree.mjs` copies FINDINGS.md (r11 N6).
4. 🔴 **selftest's ARM A is blind to the turn boundary** (since 08-05; `exchange/release-3/REVIEW-selftest-arm-a.md` S3): its mail is pending at launch, SessionStart delivers it, Stop never runs. Measure first whether `claude -p` continues on a Stop `block`; its FINDINGS entry then (a gate input: gate rerun). N5 there: user-level hooks reach its sessions (1b, `#carried`).
5. **Voice**: `wip/voice-bench-kitty` (worktree `.claude/worktrees/voice-bench-kitty`; r5e + main
   merged): the private bench kitty ported to `voice/test/bench.test.mjs`. ✅ **M1-M8 GREEN 12-12** (`exchange/voice-bench-kitty/MEASURED.md`;
   attached = orphaned; peak 320 MiB; 31/31 armed). Next (after Sunday 12-20 05h00): review 9's measured half `rv9/run1.sh`; merge r5 -> main + docs + a word to work; only then
   round 6 (pause by voice). Listener STOPPED.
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
