# STATUS — Claude Toolbox, 2026-12-27 (sessions 4–41)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 2026-12-27 21h03. FIRST: are `keep/eye.sh` and `keep/keep.sh` alive (`ps`), what says `keep/keep.log`; then (7c), (7d), (7e). 🔴 **The owner, 12-27 15h36: go on without a stop, ready soon**: light work while he is at the PC, the heavy runs when he is not. The owner's YES of 12-24, IN THIS ORDER: (A) work's fixes: DONE; (B) every rule of the code kept, merged or removed on evidence: cuts 1 and 2 are OUT (7b); (C) Rust, the hook path first, beside Node: STARTED (7d). Build Sonnet high, review Opus xhigh. Details: the end of `exchange/release-12-20/HANDOFF.md`.**

**Work's lock (letter 227): only `flock -x` is a timed measure - then reading and `node --check` only, no file over 20 MB; `flock -s` does not stop us. Test: `flock -s -n <lock> true` (0 = go), never kept.**
**Every heavy run** goes through `sh exchange/runs-12-20/when-free.sh <name> <s> <script> [max wait s]`, ATTACHED, in the background, <script> by its ABSOLUTE path (work finds my heavy runs by it, 268); one at a time, work's first. 🔴 Never `/clear` nor relay while a gate or a `--prove-red` runs (the registry entry changes under it); no tracked edit in main during a `--prove-red`. Memory left to the owner (278): 5 000 MB with him at the PC, else 3 500 (`floor.sh`).
🔴 **The owner, 12-25: "j'ai besoin que le PC rame moins"; 12-26 15h05: "garde un œil constant; quand la machine est libre, prends le relais".** So: ANY hour, once nobody has touched the PC for 10 min, in pieces of 15 min at most; a piece stops when he is back. **`exchange/runs-12-20/keep/`**: `keep.sh` (orphaned, `setsid -f`) plays `pieces.txt` one by one (`keep.log` = verdicts, `touch stop` = no more); **`eye.sh` ATTACHED in the background, ALWAYS: it wakes me on a letter, a red, a block of 45 min; start it again after each ring.** Work's FIRST queue is open to me at any hour, its second the night of 12-27, 22h00 to 07h00 (its 302; `nuit-oui`); `trial.sh` knows, `keep.sh` chooses. Small runs: ONLY `sh exchange/runs-12-20/small.sh <wait s> <s at most> <command>`.
**NEXT, in order:**
(7b) **`2026-12-25.3` (cuts 1 and 2, C0; print e80ad579bc2c) is OUT (12-27)**: `--prove-red` 100 of 100 on 0717334, pushed, installed here and in the 13 fields (work 09h30; no removed tool named there by the bus's files, its `config.mjs` "no fault", letter 301 sent, no answer asked).
(7c) **NEXT RELEASE = `2026-12-27.1`, on `wip/rel-27`** (main + `wip/who-unreadable` + its note, print 40730253ff55): a closed agent's mail that waited in silence. 39 cases of 39 as wanted, checked three times (`exchange/refused-md/`). It takes `wip/a132-cut` a72ce2f with it (A132 in four parts, checked, `exchange/a132-cut/CHECK-cut.md`): its four good are green, 7 cases left (the keeper).
   **TONIGHT, in order:** (a) the keeper ends (13 of 13 `a132-cut--*`); (b) the timer case, alone: `BORNE_VERROU=<queue> WF_BACK=1 NEED=1 PAR=1 INNER=run-par.sh sh exchange/bench-12-24/play.sh a132-cut-timer cases-a132-cut-timer.txt wip/a132-cut 780 880` under `setsid -f`, then `systemctl --user stop comm-reopen-p2-mutant.timer`; (c) `wip/a132-cut` into `wip/rel-27`, that into main, `node install.mjs .`, commit, NOT pushed; (d) `runs-12-20/prove-red-tonight.sh`, ATTACHED (refuses unless 53 of 53; starts between 22h00 and 05h00, else a letter to work). GREEN: push, a letter to work BEFORE its install (`exchange/installs/DRAFT-304-avant-install.md`: ONE install there, `.2` if green too), then `sh exchange/installs/all.sh <label>` (finds the fields: 14 now). RED: its rows first, nothing leaves.
   Cases not all as wanted by 01h00: the release goes without the cut (then `prove-red-tonight.sh` and `-2` ask for the wrong list: edit them). Later: the four parts side by side, timed (promised to work); A119, A120, A122 in blocks of their own.
   **Disk (the owner, 12-27, through work's 304: clean up `exchange/` too):** the old test clones are gone (13 206 MB, 16h04). 🔴 **`sh exchange/scratch-saved-12-27/exchange-copies/delete-git.sh --go` WAITS FOR HIS YES** (asked in every reply since 12-27 16h07, no answer: ASK AGAIN in your first reply): it removes only `.git` in 82 review copies inside `exchange/` (5.0 GB really freed, hard links counted; every report stays; 6 commits and 82 diffs saved). Then the MB to work. The rule (a copy without the history, `clone --shared`) is in both `exchange/RULES-*.md`; boot's row `disk` says when mine grow (reviewed, on `wip/rel-29`); left: `run-par*.sh` clones whole (after tonight). `~/.cache/claude-toolbox-voice` stays.
(7d) **THE RELEASE BEHIND IT = `2026-12-27.2`, Rust's first piece (C1)**, on `wip/rel-28` (rel-27 + the cut + `wip/c1`, no conflict; note written, print b0d7ea03a778; 12-27 15h41 `hook-agree` on the merge: 112 cases, 0 faulty, both controls red). **The SAME night, once (7c) is green and pushed**: `wip/rel-28` into main, `node hook/build.mjs`, `node install.mjs .`, commit, NOT pushed, then `runs-12-20/prove-red-tonight-2.sh` (starts by 05h00). It plays boot's two controls and the suite with the program BUILT. Then the cost on a calm PC: `python3 exchange/rust/hookcost/run.py <new folder> <tree>` (busy: 4 ms of CPU a call against 90; no figure in the note before that). The fields after a letter to work. Never `rustup`: shared.
   A red with "-122" or "EIO" = `/tmp`'s quota (294); never delete others' folders.
(7e) 🔴 **Codex** (the owner, 12-25): in January 2027 he moves to ChatGPT; ALL the tools must work under Codex too. **`exchange/codex/DESIGN.md`** version 3 (12-27: decision 6 fell at its check, `CHECK-6.md`; now our own MCP server per window), its trial `codex/trial/TRIAL.md` version 3. Before any second Rust piece. **`wip/rel-29` (2b22a34) = rel-28 + the reader (a) + the `"program"` key (b1) + forged mail + boot's row `disk` (A210, not shipped), note `2026-12-27.3`** (print 3193b0c97f0f); the release AFTER the night's two. **READY 12-27 19h55**: three looks, the last says YES (`codex/CHECK-end-29.md`); e06bb46 played: A209 good (78 legs), five mutants red on their own leg, six short arms green (`codex/plays-12-27/`). It waits for the night's two releases, then the suite and `--prove-red` with the program BUILT, A182-A186 under `borne` (over 1 000 MB). Arms left to me: the ends of `codex/BUILD-29-fix2.md` and `forged-mail/BUILD-fix2.md`. **`wip/fast-boot` cf922ea** (on rel-29: boot's `field:` rows three projects at a time) has its last look running -> the end of `fast-boot/REVIEW.md`; YES = rel-29 moves forward to it (HANDOFF 21h03, what to remove too). Its window arms: append `keep/pieces-29.txt` to `pieces.txt` once the two releases are out. **The trial is ready to type**: `trial/kit/steps.md`. 🔴 Nothing of Codex is run before his yes (work asks him 12-28, do not ask again): one yes, ONE login; his own Codex and `~/.codex` stay untouched.
(8) A letter from work: the watch says it (`"watch"` in this repo's config since 12-25; `node .comm/bin/watch.mjs` as a background command when there is nothing to do).
   Named, not built: `exchange/ouvert/NAMED-12-25.md`.
Worktrees: never remove form-d-guard (dirty) nor voice-*. If work asks for the slot: `systemctl --user stop <my borne-*.scope>` (never the `borne` pid alone), tell it, requeue once ITS command holds the lock.

e. A removal check's dialog expires ALONE after 120 s (`FINDINGS.md#dialog-expires`); it wants literal paths, never `"$x"`.
f. **The neutral names are published** (current version only, never the history; the owner's yes: `exchange/neutral-names/OWNER-YES.md`). Never quote a sentence of theirs word for word in a tracked file again.

🔴 **`setsid -f` is for mutant batches and sub-agents' runs ONLY; the gate and `--prove-red` run ATTACHED.** Named: `comm.mjs send`/`dismiss`'s guard reads only `-`-prefixed args.

🔴 **Agents:** a probe of the real wake/relay/close puts `exchange/arms-alone/nokitty` first on PATH (12-24: a reviewer's typed in my window; LESSONS form N, on the branch). One RUNNING at a `/clear` goes on and reports into the cleared session (12-09, 12-24); one FINISHED before it does not
resume (3 times); one finished in the same session does. Own scratch sub-folder each; "a command needing a prompt is skipped and named"
in every brief. A sub-agent's background command was SIGKILLed at 848 and 882 s twice (mine ran 24 min):
heavy runs of theirs go `setsid -f` (never a gate or a `--prove-red`). Ids: `exchange/agent-ids.tsv`.
**Named, not built** (moved VERBATIM 12-25): `exchange/ouvert/NAMED-12-25.md`, last part.
3. **Carried:** **mutate-pwd N7: boot spawns the gate with no env and no cwd (`bin/boot.mjs:2125-2126`): under boot, a suite's exposed spawns carry PWD = the LIVE repo (its own change, its own arm); N8 `CLAUDE_PROJECT_DIR` allow-listed with its value (inert today).** the 7 arms' session legs into the bench (REVIEW S2: A46's `--print`); A132's S3 legs NOT done (`exchange/ram-5/`); pin-settle's
   not-verified (the 1 s settle under saturation, N4 N5; `stopKitty` without its 2 s wait); mutate's (CHECK-fix3); `causeSig` (`#peer-state`); A113's
   1-in-11 of batch 1 unexplained (0 in 15 since). **New:** `mktree.mjs` copies FINDINGS.md (r11 N6).
4. 🔴 **selftest's ARM A is blind to the turn boundary** (since 08-05; `exchange/release-3/REVIEW-selftest-arm-a.md` S3): its mail is pending at launch, SessionStart delivers it, Stop never runs. Measure first whether `claude -p` continues on a Stop `block`; its FINDINGS entry then (a gate input: gate rerun). N5 there: user-level hooks reach its sessions (1b, `#carried`).
5. **Voice**: STOPPED 12-20 00h39, the owner does not use it now; start it only when he asks (`systemctl --user start claude-toolbox-voice.service`, the headset's output checked first). Round 2 is what it starts, from `.claude/worktrees/voice-pause-2` (`wip/voice-pause-2` 89339a7: 🔴 KEEP that worktree; go back with `exchange/voice-pause-2/unit-before.service`); debug mode OFF. NOT verified: no real phrase, dictation or switch went through it yet: read `exchange/pollux/in/`. Next: C3 C4 of `exchange/voice-pause-2/REVIEW.md` before a second voice agent; never `DICT_POST_MS` under 1 s; its merge into main, with r5's conflicts.
   `wip/voice-bench-kitty` (r5e + main): M1-M8 GREEN 12-12 (`exchange/voice-bench-kitty/MEASURED.md`). After the reset: review 9's measured half `rv9/run1.sh`; merge r5 -> main + docs + a word to work.
- `CHANGELOG.md` is the SHIPPED surface only.
- Boot rows to NAME at a close: `channel:work-leader` (receipts), `budget`, `gate` while the bytes after its green differ only by a release note. The user manager reads `degraded` from 2 FIELD services: not mine.

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (`BORNE_MAX=2G BORNE_MO=5500 BORNE_TACHES=2000`, windowed or not since 12-08: the windows are inside the scope), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE; once the duration cap lands, every heavy run of mine sets `BORNE_DUREE` itself (`--prove-red` ran 12 h 45 on 12-01; the default will be 3 h).

0000000. **Still open from `.3`'s queue** (the paragraph moved 12-03 VERBATIM to `FINDINGS.md#carried`): notice-cut's found-not-fixed (a hand-written message's `ts`/`from` unbounded in the nudge, ~25 B); (d) the cheap `--prove-red` round 4 (`exchange/REVIEW-cheap-prove-red-3.md` F1 + notes, the gate row's `NaNd ago`): NOT started. 🔴 A script gating `--prove-red` on "✓ gate" never runs it (gate on `attack N/N`); never `boot.mjs --prove-red` outside `borne` (LESSONS §17); wait on a PID, never `pgrep -f`.
00000, 0000v, 0000b, 00, 0a, 0000a-6. **Moved VERBATIM to `FINDINGS.md#carried`, each as open as it was:** RAM (work's 97) + the voice tool (12-06); §12's control, then work's 90 / 82 / 81 in their order (12-02; read it before the voice tool's Work step); `2026-11-09.1`'s usage gate (work's `"refuse"`, no real reopening yet) + the inventory's order after `.2` (③-⑥, the PreToolUse hook, work's 32) (12-03); `2026-11-08.1`'s mutants not run, letters for altair/deneb/atlas's leaders, selftest's plugins, Ctrl+Z, A31's own-`/clear` blame, `who`'s two states, rigel's ideas (11-29, 12-01).
0. 🔴 **RESUME `2026-11-05.2`: built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`** (next-bell, heavy,
   the CLI's caller from its session, the xvfb bench). **The procedure: `exchange/WIP-next-bell-RESUME.md`.** 🔴 Main is far
   past the branch: its `git restore --source=` would take that back - MERGE.

**Carried, each still open:** `FINDINGS.md#carried` - B (the registry half of #13 §1), C (tests faster), F (each
review's named points), the older carried list. Read it before claiming any is done. 🔴 **A33 red TWICE on unchanged bytes**, green on the next run (the 11-24 03h5x close 128/129, its rerun 129/129).
Likely: its control `naive.won > 1` needs a race to HAPPEN. Before the next close: print its detail, run its block alone. **Done:** every release in `CHANGELOG.md`.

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
