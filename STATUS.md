# STATUS — Claude Toolbox, 2026-12-24 (sessions 4–39)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 2026-12-25 03h16. The owner's YES of 12-24 to a plan, IN THIS ORDER: (A) work's fixes built, checked, installed; (B) every rule of the code kept, merged or removed on evidence (`exchange/sorting/`: cut 1 = `wip/cut-1` 6b04d64: built, corrected, checked: item (7)); (C) Rust, the hook path first, beside Node, same tests; installing Rust is part of the yes, at (C), not before. Out: `2026-12-20.3`. Models as usual (build Sonnet high, review Opus xhigh). Agreed with work: one heavy command at a time, 4 000 MB stay available while somebody is at the PC (`runs-12-20/floor.sh`), 2 500 otherwise; 4 000 whoever is there until the end of 12-26 (`floor.sh` holds the date). Details: the end of `exchange/release-12-20/HANDOFF.md`.**

**Work's lock (letter 227): only `flock -x` is a timed measure - then reading and `node --check` only, no file over 20 MB; `flock -s` does not stop us. Test: `flock -s -n <lock> true` (0 = go), never kept.**
**NEXT, in order** (1 to 4: CLOSED):
(3) In main since e7e9ef5, pushed: boot-greens + cd-guard (gate and `--prove-red` green 12-20; nothing of it ships). Every heavy run goes through `sh exchange/runs-12-20/when-free.sh <name> <s> <script>`, ATTACHED, in the background, <script> by its ABSOLUTE path (work finds my heavy runs by it, 268). 🔴 Never `/clear` nor relay while a gate or a `--prove-red` runs (the registry entry changes under it); no tracked edit in main during a `--prove-red`.
(5) **TO DO FIRST: ONE release, `2026-12-25.1`** (`2026-12-21.1` + work's letters; all files: `exchange/work-letters/`; ids: `agent-ids.tsv`). Branch `wip/release-12-24` = 2abdb05 (its worktree): builds, fixes 3a 3b 3b2, note stamped; every review closed, FINAL: no commit there before its gate has ended.
   (iii) 🔴 **START THIS FIRST, attached, in the background: `sh exchange/runs-12-20/chain-24d.sh > exchange/runs-12-20/chain-24d.log 2>&1`** (stopped for the relay at 03h15 after 33 min behind work's queue: it had not begun, nothing of mine is queued). 2abdb05 is checked, gate YES. It plays A195 before / after and A142 with their memory counted, then the gate (`gate-24b-full.out`, `gate-24b-mem.txt`); it wants ten arms green by name. gate-24's death at its own 2 GB (02h31, none red): HANDOFF 02h41.
   (iv) Gate green: merge into main (not pushed); `WF_EXTRA=2500 when-free.sh` with `prove-red-24.sh`; nothing tracked in main meanwhile. Work's runs go first. **The night's agreement (letters 265 to 269): no session more, two sub-agents at most, nothing heavy of mine 12-25 19h30-22h00 nor 12-26 from 09h00 until work writes its trial is over, so no `--prove-red` starts after 17h00 on 12-25 (about 105 min now, not 80: CHECK-a195 N9; give it `BORNE_DUREE` 9000).**
   Green: push; `node install.mjs .`; `sh exchange/release-12-20b/installs-3/all.sh`; a letter to work (draft: `exchange/work-letters/LETTER-installed-draft.md`, its number the next free one, 270 or more; it asks the question on filing letters too). Then a `"watch"` in THIS repo's `.comm/config.json` (form A).
   Filing answered letters: NOT done (19 are named by work's live files; HANDOFF 22:05), asked in the draft.
   Named, not built: the end of `exchange/watch/CHECK-part2-fix.md` (N3 N6) and `exchange/channel-newest/CHECK-2.md` (N1 N3 N4 N5); `work-letters/CHECK-2.md` N3 N4 N6 N7, `CHECK-fix-3a.md` N2 N3; the bell's erase on a long path (HANDOFF 12-25). (B): the ledger's start rows now have a reader, the watch (`sorting/NOTES.md`).
   **Small runs of mine outside `borne`: ONLY `sh exchange/runs-12-20/small.sh <wait s> <s at most> <command>`** (work's yes, 269: it enforces every term; I broke 266 at 02h51 for want of it). Work's letter "essai fini" -> `touch exchange/runs-12-20/essai-fini`. Work may have ONE drawing session open at any time, a second never during a heavy run of mine (268).
(7) **Cut 1, after the gate of (5):** `sh exchange/runs-12-20/when-free.sh owed-cut-1 3600 $PWD/exchange/runs-12-20/owed-cut-1.sh` (three boot controls green, three mutants red; the watcher's block, 15 green). Once `2026-12-25.1` is INSTALLED: merge (NEVER a squash: A196 needs 2cc184e in the history) and `node install.mjs .` in one go (CHECK-cut-1 S6), its whole suite, its release note (what replaces C10), the fields, two letters (PLAN-cut-1's last lines). All its small arms are green on 6b04d64, its mutants red. Named, not built: `sorting/CHECK-fix-cut-1.md`, last part, N1 to N4.
(6) The accident of 06h32 (`git init` in the owner's HOME; he is told): its guard is LIVE (`bin/cd-guard.mjs`).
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
