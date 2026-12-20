# STATUS — Claude Toolbox, 2026-12-20 (sessions 4–38)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 2026-12-20 08h14. Release `2026-12-20.2` is OUT (13 fields + here; gate 179/179, `--prove-red` green). The owner, that night: do everything there is to do; the USUAL models and efforts (build Sonnet high, review Opus xhigh); the voice tool is STOPPED (5). Agreed with work: one heavy command at a time; no new window under 2 500 MB. Details: the end of `exchange/release-12-20/HANDOFF.md`, `exchange/agent-ids.tsv`.**

**Work's lock (letter 227): only `flock -x` is a timed measure - then reading and `node --check` only, no file over 20 MB; `flock -s` does not stop us. Test: `flock -s -n <lock> true` (0 = go), never kept.**
**NEXT, in order:** (1) 🔴 **The proof in the field** (`FINDINGS.md#subagent-start`: three cases): a background task waits for the first compacted sub-agent of any project (`python3 -I exchange/subagent-start/watch-compact.py "2026-12-20 06:05"`; proven on 13 known ones; launch it again if it died). Until it is seen a missing letter is still a file. Then tell work (its 244).
(2) `ouvert.py`: CLOSED, work installed it itself (its 247, 06h44).
(3) **boot's greens that were not read**: `wip/boot-greens` deb33f9, CHECKED: gate YES. Its 55 mutants RUN since 08h02 (a background task, limit 7200 s: `exchange/runs-12-20/greens.out`, `greens-batch.out`). 🔴 **One SURVIVED: `status/N1-lock-in-the-field-renamed`** - the arm's `fieldClear` (`bin/boot.mjs:4181`) stays true with a SECOND `field` row in the report (2 rows, a clean run has 1), whose words are not known: print them first, then cure (the end of HANDOFF.md). Let the batch end, look for other survivors, one commit for all, a short check, rerun ONLY the group `status` (3 mutants and baselines, ~10 min). Then merge, gate, `--prove-red`, a release. 🔴 `borne` waits ONE HOUR for its slot, then exits 75 with nothing run: queue nothing long before its turn.
(4) e. (5) **The night watch** (letter 234): part 1 = `wip/watch`; fix 1 (d95eb5f) CHECKED: 2 B 9 S 10 N, gate NO; both BLOCKs were the LEADER's rules. FIX 2 RUNS (one rule replaces two: `exchange/watch/BRIEF-fix2.md`; state: top of `exchange/watch/BUILD.md`), its mutants and three played nights by the builder; then a check by the same reviewer (`exchange/agent-ids.tsv`). 🔴 A BLOCK in the new rule again: cut the tool down, do not patch (LESSONS form L). Part 2 (boot's row "no watch runs") AFTER (3) is merged.
(6) **The accident of 06h32** (a probe's `git init` + `git add .` in the owner's HOME; nothing lost; he is told): `wip/cd-guard` 62de802, REVIEWED, CHECKED: gate YES, closed until the merge. Then one release: (3) + (5) part 1 + (6), merged in that order: `exchange/release-12-20b/NOTE-draft.md` (to rewrite: the watch's causes changed). An agent runs in the worktree `watch`: never remove it.
Worktrees: never remove form-d-guard (dirty) nor voice-*. If work asks for the slot: `systemctl --user stop <my borne-*.scope>` (never the `borne` pid alone), tell it, requeue once ITS command holds the lock.

a. **The mutant rerun (A162): CLOSED, GREEN** 12-20 08h02 (`exchange/runs-12-20/a162.out`: reddened on its leg, baseline red on the 7 known detached ones).
e. **Shipped in `2026-12-20.1`, mutants never run:** 14 (`exchange/relay-bench/mutants.json`). Their runner is built, reviewed (no harm found) and fixed, NEVER run for real. CHECKED (`CHECK-fix1.md`; its S1 is in: a kill must say its own reason): good-1 alone, then the batch, after (3)'s: the two lines are in `BUILD.md` « ## Fix 1 ». A builder's try of the real mode was refused by the permission check; if yours is too, stop and tell the owner. Seen in 8 h: two dialogs, both a removal check, both expired ALONE after 120 s (`FINDINGS.md#dialog-expires`).
f. **The neutral names are published** (current version only, never the history; the owner's yes: `exchange/neutral-names/OWNER-YES.md`). Never quote a sentence of theirs word for word in a tracked file again.

🔴 **`setsid -f` is for mutant batches and sub-agents' runs ONLY; the gate and `--prove-red` run ATTACHED.** Named: `comm.mjs send`/`dismiss`'s guard reads only `-`-prefixed args.

🔴 **Agents:** one RUNNING at a `/clear` goes on and reports into the cleared session (12-09, build 1); one FINISHED before it does not
resume (3 times); one finished in the same session does. Own scratch sub-folder each; "a command needing a prompt is skipped and named"
in every brief. A sub-agent's background command was SIGKILLed at 848 and 882 s twice (mine ran 24 min):
heavy runs of theirs go `setsid -f` (never a gate or a `--prove-red`). Ids: `exchange/agent-ids.tsv`.
**Named, not built:** does a Stop hook run after a dialog's "No"?; flag-root's `--help` exits 2 and CN6 (the stub's unquoted `update:` line: a release); leak-stream's binary-blob term
(~40x the blob in `textOf`; boot's row runs it uncapped); root-spelling's N2 (`folderIds` lexical, `x=../real/x`), N4; `--add-agent`'s code
outside busPrint; boot `--fast`'s memory per row; unknown-flags CHECK N1 (claim/restart-signal/exchange-bell refuse with 2, usage code 64),
N3 (fullwidth hyphens), review N3 (`--kept`/`--after-turn` skip the filter); status-unreadable N5 (lock dir as a field WARN), **N6 + review-1
N1 (FIFO) + N3 (leak-check skips an unreadable file) + CHECK-fix4 N1-N3 (labels): one change "boot's reads say why", its own arm.** gate-in-session review N1 (A162's `world=` comes from the code under test:
print an independent witness beside it), N3 (an in-session mutant no catalogue carries), N6 (an A130 cut needs ~2 000 tasks and >900 s);
boot's DRIFT rows print the same file list twice (form D, the budget).
3. **Carried:** **mutate-pwd N7: boot spawns the gate with no env and no cwd (`bin/boot.mjs:2125-2126`): under boot, a suite's exposed spawns carry PWD = the LIVE repo (its own change, its own arm); N8 `CLAUDE_PROJECT_DIR` allow-listed with its value (inert today).** the 7 arms' session legs into the bench (REVIEW S2: A46's `--print`); A132's S3 legs NOT done (`exchange/ram-5/`); pin-settle's
   not-verified (the 1 s settle under saturation, N4 N5; `stopKitty` without its 2 s wait); mutate's (CHECK-fix3); `causeSig` (`#peer-state`); A113's
   1-in-11 of batch 1 unexplained (0 in 15 since). **New:** run the `--fast` field checks in parallel (3.8 s); `mktree.mjs` copies FINDINGS.md (r11 N6).
4. 🔴 **selftest's ARM A is blind to the turn boundary** (since 08-05; `exchange/release-3/REVIEW-selftest-arm-a.md` S3): its mail is pending at launch, SessionStart delivers it, Stop never runs. Measure first whether `claude -p` continues on a Stop `block`; its FINDINGS entry then (a gate input: gate rerun). N5 there: user-level hooks reach its sessions (1b, `#carried`).
5. **Voice**: STOPPED 12-20 00h39, the owner does not use it now; start it only when he asks (`systemctl --user start claude-toolbox-voice.service`, the headset's output checked first). Round 2 is what it starts, from `.claude/worktrees/voice-pause-2` (`wip/voice-pause-2` 89339a7: 🔴 KEEP that worktree; go back with `exchange/voice-pause-2/unit-before.service`); debug mode OFF. NOT verified: no real phrase, dictation or switch went through it yet: read `exchange/pollux/in/`. Next: C3 C4 of `exchange/voice-pause-2/REVIEW.md` before a second voice agent; never `DICT_POST_MS` under 1 s; its merge into main, with r5's conflicts.
   `wip/voice-bench-kitty` (r5e + main): M1-M8 GREEN 12-12 (`exchange/voice-bench-kitty/MEASURED.md`). After the reset: review 9's measured half `rv9/run1.sh`; merge r5 -> main + docs + a word to work.
- The scratchpads this file protected went with the reboot of 12-19 13h09 (/tmp is RAM). 12-19's are on disk: `~/.cache/claude-toolbox-scratch/2026-12-19/`. `CHANGELOG.md` is the SHIPPED surface only.
- Boot rows to NAME at a close: `channel:work-leader` (receipts), `budget`, `gate` while the bytes after its green differ only by a release note (CHANGELOG.md is a gate input: the 12-09 gate ran on `5334cb7`, `5d7898c` added the note). The user manager reads `degraded` from 2 FIELD services: not mine. The owner's sign-in expires 12-08 to 12-11.

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (`BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000`, windowed or not since 12-08: the windows are inside the scope), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE; once the duration cap lands, every heavy run of mine sets `BORNE_DUREE` itself (`--prove-red` ran 12 h 45 on 12-01; the default will be 3 h).

0000000. **Still open from `.3`'s queue** (the paragraph moved 12-03 VERBATIM to `FINDINGS.md#carried`): notice-cut's found-not-fixed (a hand-written message's `ts`/`from` unbounded in the nudge, ~25 B); (d) the cheap `--prove-red` round 4 (`exchange/REVIEW-cheap-prove-red-3.md` F1 + notes, the gate row's `NaNd ago`): NOT started. 🔴 A script gating `--prove-red` on "✓ gate" never runs it (gate on `attack N/N`); never `boot.mjs --prove-red` outside `borne` (LESSONS §17); wait on a PID, never `pgrep -f`.
   **Then mine:** the replace path's microsecond (`exchange/WIP-relay-microsecond.md`: race 524 µs max, the cure's lock 26 µs), built with 0000b (b).
   Carried from the gather: F6's other half, round 7's F10 F11, U4, MX11; P2's `ulimit -f 0`; systemd < 254. A33's race fixed `39029dd`, A77's twin `7eb539a`: whether it caused the two reds is UNCONFIRMED.
00000, 0000v, 0000b, 00, 0a, 0000a-6. **Moved VERBATIM to `FINDINGS.md#carried`, each as open as it was:** RAM (work's 97) + the voice tool (12-06); §12's control, then work's 90 / 82 / 81 in their order (12-02; read it before the voice tool's Work step); `2026-11-09.1`'s usage gate (work's `"refuse"`, no real reopening yet) + the inventory's order after `.2` (③-⑥, the PreToolUse hook, work's 32) (12-03); `2026-11-08.1`'s mutants not run, letters for altair/deneb/atlas's leaders, selftest's plugins, Ctrl+Z, A31's own-`/clear` blame, `who`'s two states, rigel's ideas (11-29, 12-01).
0. 🔴 **RESUME `2026-11-05.2`: built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`** (next-bell, heavy,
   the CLI's caller from its session, the xvfb bench). **The procedure: `exchange/WIP-next-bell-RESUME.md`.** 🔴 Main is 26
   commits past the branch (11 bin files, +2004 lines): its `git restore --source=` would take them back - MERGE.

**Carried, each still open:** `FINDINGS.md#carried` - B (the registry half of #13 §1), C (tests faster), F (each
review's named points), the older carried list. Read it before claiming any is done. 🔴 **A33 red TWICE on unchanged bytes**, green on the next run (the 11-24 03h5x close 128/129, its rerun 129/129).
Likely, unconfirmed: its control `naive.won > 1` needs a race to HAPPEN.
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
