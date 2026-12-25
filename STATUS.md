# STATUS — Claude Toolbox, 2026-12-25 (sessions 4–40)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 2026-12-25 09h27 (relay, context over 250 k). The owner's YES of 12-24 to a plan, IN THIS ORDER: (A) work's fixes: DONE, `2026-12-25.1` is out: gate 179 of 179, `--prove-red` 114 of 114 on fda61bd, pushed, installed here and in the 13 fields, letter 271; (B) every rule of the code kept, merged or removed on evidence: cut 1 = `wip/cut-1` (item (7)), then cut 2 (`exchange/sorting/PLAN-cut-2.md`, a draft); (C) Rust, the hook path first, beside Node, same tests; installing Rust is part of the yes, at (C), not before. Models as usual (build Sonnet high, review Opus xhigh). Details: the end of `exchange/release-12-20/HANDOFF.md`.**

**Work's lock (letter 227): only `flock -x` is a timed measure - then reading and `node --check` only, no file over 20 MB; `flock -s` does not stop us. Test: `flock -s -n <lock> true` (0 = go), never kept.**
**Every heavy run** goes through `sh exchange/runs-12-20/when-free.sh <name> <s> <script> [max wait s]`, ATTACHED, in the background, <script> by its ABSOLUTE path (work finds my heavy runs by it, 268); one at a time, work's first. 🔴 Never `/clear` nor relay while a gate or a `--prove-red` runs (the registry entry changes under it); no tracked edit in main during a `--prove-red`. Memory left to the owner: 4 000 MB until the end of 12-26, then 4 000 while somebody is at the PC and 2 500 otherwise (`runs-12-20/floor.sh`).
**The night's agreement (letters 265 to 269): no session more, two sub-agents at most, nothing heavy of mine 12-25 19h30-22h00 nor 12-26 from 09h00 until work writes its trial is over; so no `--prove-red` (about 105 min; `BORNE_DUREE` 9000, `WF_EXTRA=2500`) starts after 17h00 on 12-25.** Small runs outside `borne`: ONLY `sh exchange/runs-12-20/small.sh <wait s> <s at most> <command>`. Work's letter "essai fini" -> `touch exchange/runs-12-20/essai-fini`. Work may have ONE drawing session open at any time, a second never during a heavy run of mine (268).
**NEXT, in order:**
(7) **Cut 1 = release `2026-12-25.2`** (`wip/cut-1` = 99ab25a, its worktree; NEVER a squash: A196 needs 2cc184e in the history). Five tools leave (`pair.mjs` too: work's yes, 272); its note is stamped (print 1b369cbcdc14); every small arm green, every mutant red.
   (i) **The check of its last two commits** (1387f0c, 99ab25a) runs since 09h28, by the reviewer that found B1 (a30d4156f45149aef): it reports into this session, and in `exchange/sorting/CHECK-pair.md`, last part. No last part by 10h15 = launch a fresh one (Opus xhigh, `sorting/BRIEF-check-pair.md` + those two commits). A code change after it = stamp the note again.
   (ii) **Nothing of mine is queued. START AT ONCE, without waiting for (i)** (work's commands follow each other, a slot is rare): `sh exchange/runs-12-20/when-free.sh slot-cut-1 10800 $PWD/exchange/runs-12-20/slot-cut-1.sh 30000 > exchange/runs-12-20/slot-cut-1-chain.log 2>&1`, attached, in the background. One slot: what cut 1 owes (three boot controls green, three mutants red, the watcher's block 15 green), then its whole suite (`gate-cut-1-full.out`; it plays the worktree's tip: no commit there while it runs; before it starts, a fix of (i) may still go in). It must not START after 17h30 (work's hours: 19h30).
   (iii) (i) YES and (ii) green: merge main into it if main moved, then merge into main and `node install.mjs .` in ONE go (CHECK-cut-1 S6: between the two this repo writes no start row); its `--prove-red` on main (copy `runs-12-20/prove-red-24.sh`; starts by 17h00 on 12-25, else after work's trial); push; the fields (`exchange/release-12-20b/installs-3/all.sh`). 🔴 **NOTHING in work's tree before its letter "essai fini", and a letter first** (its 272; `one.sh` refuses it until `runs-12-20/essai-fini` exists; never `node install.mjs` there by hand). Two letters: work, the same day it is installed there (two lines of its chiefs' skill and three files still name `pair.mjs`: they wait for that word), and the maintainer of the `leader-expert` skill (draft: `sorting/LETTER-skill-draft.md`; row C10: the command goes, NOTHING replaces it, never `relay.mjs`).
   Named, not built: `sorting/CHECK-fix-cut-1.md`, last part, N1 to N4; `CHECK-pair.md` N3 N5.
(8) A letter from work: the watch says it (`"watch"` in this repo's config since 12-25; `node .comm/bin/watch.mjs` as a background command when there is nothing to do). The letters of `out` stay where they are (work's answer, 272).
   Named, not built, by `2026-12-25.1`'s checks: the end of `exchange/watch/CHECK-part2-fix.md` (N3 N6) and `exchange/channel-newest/CHECK-2.md` (N1 N3 N4 N5); `work-letters/CHECK-2.md` N3 N4 N6 N7, `CHECK-fix-3a.md` N2 N3; the bell's erase on a long path (HANDOFF 12-25). Not verified in the field: a real refused relay, a real ring over a waiting sub-agent, a real watch across a real `/clear`.
(6) `bin/cd-guard.mjs` is LIVE (the accident of 12-20 06h32, `git init` in the owner's HOME; he is told).
Worktrees: never remove form-d-guard (dirty) nor voice-*. If work asks for the slot: `systemctl --user stop <my borne-*.scope>` (never the `borne` pid alone), tell it, requeue once ITS command holds the lock.

e. A removal check's dialog expires ALONE after 120 s (`FINDINGS.md#dialog-expires`); it wants literal paths, never `"$x"`.
f. **The neutral names are published** (current version only, never the history; the owner's yes: `exchange/neutral-names/OWNER-YES.md`). Never quote a sentence of theirs word for word in a tracked file again.

🔴 **`setsid -f` is for mutant batches and sub-agents' runs ONLY; the gate and `--prove-red` run ATTACHED.** Named: `comm.mjs send`/`dismiss`'s guard reads only `-`-prefixed args.

🔴 **Agents:** a probe of the real wake/relay/close puts `exchange/arms-alone/nokitty` first on PATH (12-24: a reviewer's typed in my window; LESSONS form N, on the branch). One RUNNING at a `/clear` goes on and reports into the cleared session (12-09, 12-24); one FINISHED before it does not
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
