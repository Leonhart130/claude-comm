# STATUS — Claude Toolbox, 2026-12-30 (sessions 4–41)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 2026-12-30 19h11, CLOSED at the owner's word. FIRST: start the two watches, each ATTACHED in the background: `sh exchange/runs-12-20/keep/eye.sh` and `node .comm/bin/watch.mjs`; the keeper has ended (its pieces are all played). Then: did the owner say yes to Codex (7e)? YES = the trial, `exchange/codex/trial/kit/steps.md`. NO ANSWER = the light work of (7c), in a worktree. Nothing is in flight: no release waits, no run is owed. 🔴 **The owner, 12-27 15h36: go on without a stop, ready soon**: light work while he is at the PC, the heavy runs when he is not. The owner's YES of 12-24, IN THIS ORDER: (A) work's fixes: DONE; (B) every rule of the code kept, merged or removed on evidence: cuts 1 and 2 are OUT; (C) Rust, the hook path first, beside Node: STARTED (7d). Build Sonnet high, review Opus xhigh. Details: the end of `exchange/release-12-20/HANDOFF.md`.**

**Work's lock (letter 227): only `flock -x` is a timed measure - then reading and `node --check` only, no file over 20 MB; `flock -s` does not stop us. Test: `flock -s -n <lock> true` (0 = go), never kept.**
**Every heavy run** goes through `sh exchange/runs-12-20/when-free.sh <name> <s> <script> [max wait s]`, ATTACHED, in the background, <script> by its ABSOLUTE path (work finds my heavy runs by it, 268); one at a time, work's first. 🔴 Never `/clear` nor relay while a gate or a `--prove-red` runs (the registry entry changes under it); no tracked edit in main during a `--prove-red`. Memory left to the owner (278): 5 000 MB with him at the PC, else 3 500 (`floor.sh`).
🔴 **The owner, 12-25: "j'ai besoin que le PC rame moins"; 12-26 15h05: "garde un œil constant; quand la machine est libre, prends le relais".** So: ANY hour, once nobody has touched the PC for 10 min, in pieces of 15 min at most; a piece stops when he is back. **`exchange/runs-12-20/keep/`**: `keep.sh` (orphaned, `setsid -f`) plays `pieces.txt` one by one (`keep.log` = verdicts, `touch stop` = no more); **`eye.sh` ATTACHED in the background, ALWAYS: it wakes me on a letter, a red, a block of 45 min; start it again after each ring.** Work's FIRST queue is open to me at any hour, its second only on its word (12-28's night is over: ask); `trial.sh` knows, `keep.sh` chooses. Small runs: ONLY `sh exchange/runs-12-20/small.sh <wait s> <s at most> <command>`.
**NEXT, in order:**
(7c) Later: A119, A120, A122 in blocks of their own; `run-par*.sh` clones whole. A release note's words are played by A74: play it on the final note BEFORE a night's check (12-29: a night's first pass lost to one).
   The two cleanups are DONE (12-30, the owner's yes): 82 `.git` of the review copies inside `exchange/` (4.8 GB; their 853 commits are all in this repo, every report stays), and the reviewer's folder. `~/.cache/claude-toolbox-voice` stays.
(7d) **`2026-12-27.2` (Rust's first piece, C1) AND `2026-12-27.3` ARE OUT** (12-29): 102 of 102 and 103 of 103, pushed, installed here and in the 14 fields (05h27, 05h29), work told (letters 309, 310; no bell, at its word). Seen in the field 12-30: 12 agents started on the `.3`, no error of the new hook found in the 62 sessions begun since (a text search of their transcripts). C1's cost: `exchange/rust/hookcost/calm-12-28.txt` (a call that HAS something to say is not measured). Never `rustup`: shared.
   A red with "-122" or "EIO" = `/tmp`'s quota (294); never delete others' folders.
(7e) 🔴 **Codex** (the owner, 12-25): in January 2027 he moves to ChatGPT; ALL the tools must work under Codex too. **`exchange/codex/DESIGN.md`** version 3 (our own MCP server per window). Before any second Rust piece. The reader (a) and the `"program"` key (b1) are out with the `.3`. **The trial is ready to type**: `trial/kit/steps.md`. 🔴 Nothing of Codex is run before his yes (work asks him 12-28, do not ask again): one yes, ONE login; his own Codex and `~/.codex` stay untouched.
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
3. **Carried** (VERBATIM: `exchange/ouvert/MOVED-12-27.md`): mutate-pwd N7 and N8, sessions' legs, not-verified lists, `causeSig`, A113.
4. 🔴 **selftest's ARM A is blind to the turn boundary** (since 08-05): what to measure first, `exchange/ouvert/MOVED-12-28.md`.
5. **Voice**: STOPPED 12-20, started only when the owner asks. 🔴 KEEP `.claude/worktrees/voice-pause-2` (it runs from there). The rest: `exchange/ouvert/MOVED-12-27.md`, read BEFORE touching it.
- `CHANGELOG.md` is the SHIPPED surface only.
- Boot rows to NAME at a close: `channel:work-leader` (receipts), `budget`, `gate` while the bytes after its green differ only by a release note. The user manager reads `degraded` from 2 FIELD services: not mine.

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (`BORNE_MAX=2G BORNE_MO=5500 BORNE_TACHES=2000`, windowed or not since 12-08: the windows are inside the scope), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE; once the duration cap lands, every heavy run of mine sets `BORNE_DUREE` itself (`--prove-red` ran 12 h 45 on 12-01; the default will be 3 h).

0000000. **Still open from `.3`'s queue** (VERBATIM: `exchange/ouvert/MOVED-12-28.md`): two items, NOT started. 🔴 A script gating `--prove-red` on "✓ gate" never runs it (gate on `attack N/N`); never `boot.mjs --prove-red` outside `borne` (LESSONS §17); wait on a PID, never `pgrep -f`.
00000, 0000v, 0000b, 00, 0a, 0000a-6. **In `FINDINGS.md#carried` VERBATIM, each as open as it was** (what they hold: `exchange/ouvert/MOVED-12-27.md`; read it before the voice tool's Work step, the usage gate, the PreToolUse hook).
0. 🔴 **RESUME `2026-11-05.2`: built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`** (next-bell, heavy,
   the CLI's caller from its session, the xvfb bench). **The procedure: `exchange/WIP-next-bell-RESUME.md`.** 🔴 Main is far
   past the branch: its `git restore --source=` would take that back - MERGE.

**Carried, each still open:** `FINDINGS.md#carried` - B (the registry half of #13 §1), C (tests faster), F (each
review's named points), the older carried list. Read it before claiming any is done. 🔴 **A33 red TWICE on unchanged bytes**, green on the next run (the 11-24 03h5x close 128/129, its rerun 129/129).
Its cause: `exchange/ouvert/MOVED-12-27.md`. **Done:** every release in `CHANGELOG.md`.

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
