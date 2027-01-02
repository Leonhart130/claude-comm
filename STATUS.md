# STATUS — Claude Toolbox, 2027-01-02 (sessions 4–42)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 2027-01-02 15h13: from January 3rd Codex maintains, develops and LEADS every project, this one too, with no Claude beside it. Until the evening of the 2nd that handover outranks all the rest, the Rust port too** (the owner's words, 7 to 18 of `exchange/rust/HANDOFF.md`, private, where they stay). 🔴🔴 **The owner TYPED the line at 14h57: the Codex team and the page reader are in service, 13 projects; ChatGPT's window here is open since 15h00; the old `curl` rule is out since 15h11, by me, on their word. They have one thing left, the name (no answer = AI Toolbox): do not ask again.** **FIRST ACT: read `exchange/rust/HANDOFF.md`, whole, its point 0 before all.** The two watches if gone (`sh exchange/runs-12-20/keep/eye.sh`, `node .comm/bin/watch.mjs`), the queue (`python3 -I exchange/runs-12-20/queue.py`). In order: (1) 2027-01-02.2 is OUT, in every project. 🔴🔴 (2) **2027-01-02.3 = 19b47be: its gate is GREEN (212 of 212, 14h20, said to work); its counter-proof waits for the PC to be free and starts by itself** (about 2 h with nobody there); until its end `main` moves by this file only and nobody writes in `codex-77`'s worktree; green = `RELEASE.md` from its step 7 (HANDOFF, 0, 3), a letter to work first (425); its step 11 is SKIPPED, decided. (3) The real `rendre.sh --go` is NOT done: it would stop that launcher too (0, 2). (4) **The Codex team is IN SERVICE**; work read 421 and answered (423): its switch is for the last evening; no letter due. A Codex can push, in a window opened by `leader`. THE OWNER'S NEED: an agent at rest, its window open, wakes when a message reaches it, Claude or Codex; window closed = they are told in the application. (5) ChatGPT: 86 to 127 are in; **it has 128 (P5's five last points; files are landing in `construction-128/`: when its `BUILD.md` is there, lay them on `port-p5`, commit, play), then 129 (P3: a wrong hour shown for some typed dates)**; its 127 is on `wip/port-p3arms` (5b13072), played by itself after the joined judge (`real59-p3arms.out`: `P3ARMS ALL GOOD`). Never leave it idle; this evening, a short second reading of the filled pages. (6) The Rust: what runs lands and is judged, no new piece starts: P4 is in `wip/port-next`; **P2 + P3 + P6 = 78c8171 on `wip/port-j236`, review YES, if its whole judge is green (on since 15h12, one tool at a time: memory; `real59-j236.out`: `J236 ALL GOOD`), then its 43 mutants red (`real59-j236-mut.out`: `J236-MUT ALL RED`)**; level 0: a917fc1, its mutants are being played (`l0/chain-115b.out`); P3's review is ended, YES (15h07); P7c's builder goes on, its ring's run is queued; the order after: HANDOFF, 0, 6. (7) The coming leader's pages are true at 15h13 (HANDOFF, 0, 7). (8) In the evening of the 2nd, the switch: HANDOFF, 6 and 0, 8, `exchange/passation/for-the-leader/lay-pages.sh`. Nothing is closed after that. A review gates a merge. A real Codex is open beside my window, on this bus as `chatgpt`. 🔴 The owner, 01-02: nothing waits for nothing: look through the queue, end what is stuck, tell its agent why. 🔴 The owner, 12-27: go on without a stop: light work while they are at the PC, the heavy runs when they are not. Build Sonnet high, review Opus xhigh. Slow commands: split, side by side in one call. Every hour written comes from `date`.

**Work's lock (letter 227): only `flock -x` is a timed measure - then reading and `node --check` only, no file over 20 MB; `flock -s` does not stop us. Test: `flock -s -n <lock> true` (0 = go), never kept.**
**Every heavy run** goes through `sh exchange/runs-12-20/when-free.sh <name> <s> <script> [max wait s]`, ATTACHED, in the background, <script> by its ABSOLUTE path (work finds my heavy runs by it, 268); one at a time, work's first. A relay may go while a gate runs (A31 knows a live session's own `/clear`, read 01-02; A31 alone red = replay it alone); no tracked edit in main during a `--prove-red`. Memory left to the owner (278): 5 000 MB with him at the PC, else 3 500 (`floor.sh`).
🔴 **The owner, 12-25 and 12-26: the PC must lag less; watch it, and take over as soon as it is free.** So: ANY hour, once nobody has touched the PC for 10 min, in pieces of 15 min at most; a piece stops when he is back. **`exchange/runs-12-20/keep/`**: `keep.sh` (orphaned, `setsid -f`) plays `pieces.txt` one by one (`keep.log` = verdicts, `touch stop` = no more); **`eye.sh` ATTACHED in the background, ALWAYS: it wakes me on a letter, a red, a block of 45 min; start it again after each ring.** Work's FIRST queue is open to me at any hour, its second only on its word (12-28's night is over: ask); `trial.sh` knows, `keep.sh` chooses. Small runs: ONLY `sh exchange/runs-12-20/small.sh <wait s> <s at most> <command>`. Its second place is open with him at the PC too since 01-01 22h25, his word, while the PC breathes.
**NEXT, in order:**
(7c) Later: A119, A120, A122 in blocks of their own; `run-par*.sh` clones whole. A release note's words are played by A74: play it on the final note BEFORE a night's check (12-29: a night's first pass lost to one).
   Cleanups done: HANDOFF, "Cleaned". `~/.cache/claude-toolbox-voice` stays.
(7d) 🔴 **RUST, THE WHOLE TOOLBOX.** Out since 12-29: C1, the tool-call hook (`2026-12-27.2`), in the 15 projects (checked 01-01). C2 as planned is DROPPED: 69 % of turn ends have mail waiting (`exchange/rust/c2/share-stop.py`), it would hand nearly all to Node. Instead one program, `toolbox`, each tool whole, Node as the judge until the switch. **P1 (foundation + the bus) is BUILT and REVIEWED** (01-01: 0 BLOCK, 7 SHOULD; the judge's green hid 14 of 16 mutants), its fixes are in (712cac6), replayed good by me, being checked. Every other piece has its builder; that of `launch`/`close`/`relay` (22h00) waits for `wake`'s hash: send it the minute P4 gives it. All of it, the ids, and what comes next: `exchange/rust/HANDOFF.md`; the Node tools' defects it finds: `exchange/rust/NODE-DEFECTS.md`, repaired once, in Rust. The whole suite on a copy with the shims: when he is not at the PC. Never `rustup`: shared.
   A red with "-122" or "EIO" = `/tmp`'s quota (294); never delete others' folders.
(7e) 🔴 **ANY COMPANY'S AGENT PROGRAM** (the owner, 01-01: mine to manage): one folder, `toolbox/src/host/`, alone knows Claude Code; `exchange/hosts/DESIGN.md` (three levels; level 0 = a few lines of config, no code), facts on the others: `hosts/FACTS-market.md`. It goes WITH the Rust, piece by piece. **Codex: a bridge carries mail both ways since 01-01 20h01** (one runs in work's folder, in his window: never typed in; one here, opened by me), and the trial on a stand-in model is FINISHED (`exchange/codex/trial/RESULT.md`, `RESULT2.md`): what it taught is `exchange/codex/DESIGN.md`, version 10; its first piece in Rust has its yes.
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
review's named points), the older carried list. Read it before claiming any is done.
**Done:** every release in `CHANGELOG.md`.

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
