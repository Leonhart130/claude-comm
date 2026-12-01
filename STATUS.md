# STATUS — Claude Toolbox, 2026-11-29 (sessions 4–34)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

*(2026-12-01 07h, after my 11-30 OOM (LESSONS §18): `2026-11-29.1` shipped; on main, NOT released: work's 115 (round 8 `f7afbfa`), 111 §3, 88; **gate GREEN 12-01 on `08f1f88`** (the HUNG was A132's silence: 0000000 (a)). **WORK IS THE MAIN FIELD**; usage up to 100 %. 🔴 Owner's rules: docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while he works; adversarial review after EVERY fix; **memory, agreed with work (letters 136-140): heavy/unmeasured ONLY as `BORNE_MO=6500 BORNE_MAX=<m> BORNE_TACHES=<≥40> borne <cmd>`, announced if >10 min or >2 GB, work's agents first, WAIT when short.**)*

0000000. **THIS SESSION'S TAIL (12-01 05h-07h), the 11-30 HUNG SOLVED; RELEASE `.2` NEXT.** (a) **"attack HUNG" was A132, not a hang**: one check of ~185 legs, 300-430 s, silent till its end, past the gate's 300 s silence ceiling (both HUNGs after 100 arms; stamped runs `exchange/gate-1201/suite{,2}.out`). Fixed `f14a4c4` (a neutral `· A132 <leg>` line per leg; reviewed, nothing blocks; max suite gap now 79.5 s). Behind it, two reds hidden since work's 88 merge: A47 (`da2799d`, a bare `comm who` in the shipped notice) and A92 (`08f1f88`, claude's `--bare` FOREIGN to team); their review: nothing blocks (note: a bare `who` is coreutils' too; the next line already said `who --all`). **Gate on `08f1f88`: GREEN, attack 133/133 in 957.5 s** (memory: peak 2.1 GB, lowest free 4.6 GB, `exchange/gate-1201/mem.out`). (b) **The release, in this order**: `--prove-red` once under borne (`BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000 borne node bin/boot.mjs --prove-red`, never outside borne, §17); `node install.mjs --release 2026-11-29.2` with `exchange/WIP-changelog-2026-11-29.2.md` (round 10's gaps already named in it); the 12 trees; docs/settings/skills in work's tree; **letter 142** (141 announced the gate): shipped, what changed, `Answers:` 124 126 128 129 131 133 (see its rows), §236 exactly as 000000 says; the gate's memory figures. (c) **A killed suite leaks 11 `wake.mjs --until-rung` for up to 12 h** (box `maxMs`), ~52 MB each: 22 killed by PID 12-01. Fix: the box fixtures' config a small `maxMs`, or `atExit` kills them. (d) **The HUNG row names no arm** (form K): name the last ✓ and the arm running. (e) **Gather round 10 DISPOSED, the lease DELETED** (`exchange/WIP-DISPOSITION-reopen-gather-10.md`); round 11 BUILT by a sub-agent in `.claude/worktrees/agent-aea6a8d870996a385` (branch `worktree-agent-aea6a8d870996a385`, `exchange/round11/BUILD-round11.md`): review it (frozen clone), then merge for `.3`. **A134 round 4 DISPOSED** (`exchange/a134-review/DISPOSITION-a134-4.md`), BUILT `9d3bdb1` + `8da7459` on branch `worktree-agent-a78b4e8c652838d71` (`exchange/a134-review/BUILD-a134-r4.md`: every proof point as wanted, cost 8.9-12.6 s; note 6 amended on measurement: the fence probe also needs a child refused; Worker recorded, the fake emits `spawn`; R4 still a false red; never run inside the full suite): ITS REVIEW (round 5, frozen clone), then merge before `.3`'s gate. If either builder's report is missing, its BUILD file says how far it got. (f) `/tmp`: 1.4 GB dead sessions, the owner's OK asked 12-01, unanswered.

000000. **FIRST, WORK'S REQUESTS (the owner, 11-29: theirs first, then mine, then the voice tool).**
   **(2) its 115, the gather.** Round 8 `f7afbfa`; round 9 built, round 10 to dispose: 0000000 (b). Cut tooling
   `exchange/round8/r9/` (freeze: `git ls-files -z | xargs -0 cp --parents -t <tree>`).
   Carried: F6's other half, round 7's F10 F11, U4, MX11; P2's `ulimit -f 0`; systemd < 254.
   🔴 Never `boot.mjs --prove-red` outside `borne` (LESSONS §17). 🔴 Wait on a PID, never `pgrep -f`.
   **A33's race fixed `39029dd`, A77's twin `7eb539a`** (reviewed: `exchange/REVIEW-a33-race-1.md`, nothing blocks) - whether it caused the two
   reds is UNCONFIRMED. **The who glue: branch `wip/who-glue` `37c6673`**, reviewed
   (`exchange/REVIEW-who-glue-1.md`, nothing blocks, F1 built) - merge AFTER `.2`, not in it.
   **Then the release.** Work's **128** (05h03): its weekly collection runs step by step, each under `borne`, the end 06h-08h estimated; My gate: the agreement. `borne node bin/boot.mjs`
   WITH `exchange/WIP-gate-mem.mjs --out <tsv> --pid <boot's>` beside it; `install.mjs --release 2026-11-29.2`
   (`exchange/WIP-changelog-2026-11-29.2.md`: round 5, 111 §3, 88 (its line written), rounds 6 and 7 IN; round 8's if it changes anything), the 12 trees, docs/settings/skills in work's tree;
   **the delivery letter** (next number 141, shared with work): shipped, what changed (the gather, the relay's last phase, 88), answers 124, 126, 128; its §236 (a sub-agent dies at `/clear`): an earlier session's NEXT line says measured 11-30 on 2.1.332 an IDLE sub-agent stays listed after one, with no file behind it; an IN-FLIGHT one only my earlier note ("twice") - say exactly that. 124 §3.4 already recorded (`exchange/TOOLS-INVENTORY.md`).
   (3) **its 111 §3, on main** (a relay ends on phase "relayed - its prompt taken by the fresh session"; A130 31 legs, Ma-Md red;
   `exchange/REVIEW-relayed-phase-1.md` F1-F3 fixed): ships in `.2`.
   (4) **its 88 (`who` counts a `claude --bare`): MERGED into main (`6d49394`)** after three reviews (`exchange/WIP-DISPOSITION-88-bare-{1,2,3}.md`;
   A133 27 legs, green on the merge; 27 mutants, K3 K4 K7 near-equivalent, N5 equivalent). Ships in `.2` (its changelog line to write).
   **Then mine**: the replace path's microsecond: §14's measure DONE (`exchange/WIP-relay-microsecond.md`: race 524 µs max, the cure's lock 26 µs) - built with 0000b (b), not in `.2`.
00000. **RAM, work's 97:** the bench's windows into `agents.slice` so the whole gate fits `borne`, then the sessions of `launch`/`reopen`/the relay (§1, measure first); a mid-turn memory alert (§2); §13's control: a full boot refuses outside `agents.slice`.
0000v. **The voice tool: PAUSED until all above is done** (owner, 11-29). `DESIGN-voice.md`, reviewed (`exchange/REVIEW-voice-design-1.md`). Open: the 20 s follow-up for the chef only (recommended), its permissions limited; its session to restart (owner).
0000b. **Then §12's control** (a boot row when the installed Claude Code is newer than the last real-box run; `test/box-real.mjs`
   taking s9, `exchange/WIP-more-edge-probe-box-real-s9.mjs` - its s1, s2, s8 red on the release before too: triage first), **then
   work's 90 in its order:** 88 (000000 (4)), 85 §2 (`wake` says what a dialog shows), 85 §3 (ask work what is left), 84 §2 (`relay --model --effort`); **then work's 82 and
   its 81 §2.2** (its (b), the alarm of two sessions, must ignore a `--bare` too: 88). (a) `comm who` glues state and mail: `working1 pending`
   (`who.mjs`, inside A22: 279 B left); check its IDLE line with mail too. (b) **Two live sessions of one identity, said at
   SessionStart** (with it, the microsecond's cure: `exchange/WIP-relay-microsecond.md`), at the head of the hook's context: the other's pid, start time, its transcript's last write, its child
   processes. Measured at work 11-21: the owner opened a second leader believing the first closed; the first lived, idle,
   its three watchers as children, and only `comm who` said "2 SESSIONS SHARE THIS INBOX". Not tied to `.2`. **Then work's
   order (81 §3)**: the leader's watcher as a bus wait (bell, letter, usage, idle expert, memory floor, a dated task from
   its tsv), `.2`, a threshold with an end date, the usage readers, PreToolUse and its `cd` guard's removal; the `echo
   ===` guard is struck. Its tools to take: the night watcher, `remettre-seuils.mjs`, three usage readers, `shells.sh`,
   `veille-memoire.sh`, `garde-borne.mjs` after A110. Its own to keep: boot, relay and close tools.
0000a. **Carried, moved 11-29 at 94 % of tier 0** (the close's AMEND, `budget` waved past 3x): the rename's owner's call,
   `2026-11-21.1`'s leftovers (`#withdraw`, the bench), `#hidden-head`'s - verbatim in `FINDINGS.md#carried`, as open as they were.
00. **`2026-11-09.1` (`#usage-gate`, its gaps there).** Work has `"refuse": true`, `"reopen"` out for the owner's pause:
   no real reopening yet. `test/teams-real.mjs` 8/8 before changing launch, close or reopen. Suite 511-536 s on 11-24 with A129 (~23 s) and A130 (~12 s); its 600 s ceiling is gone - a hang is now 300 s of SILENCE (`#gate-silence`), so length no longer kills it: speeding it is carried C.
01. **`2026-11-08.1`'s MUTANTS NOT RUN** - an evening he is inactive (his word 11-08). `node test/mutate.mjs
   exchange/WIP-box-mutants.json --jobs N` (45, + A119-A123; 3 h 30 in series, measure a suite's peak before 4 wide). A
   survivor is an arm to strengthen. Waiting from work: `chef-ventes`'s needs (after 11-22); its recount of 43 came, 3 of 3. Later (its 44):
   `comm remind`, the relay carrying the last reply, `--from` limited to the roster. **Nothing rings me when work writes
   to `in/`**: I asked it to ring at every letter (58).
0. 🔴 **RESUME `2026-11-05.2`: built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`** (next-bell, heavy,
   the CLI's caller from its session, the xvfb bench). **The procedure: `exchange/WIP-next-bell-RESUME.md`.** 🔴 Main is 26
   commits past the branch (11 bin files, +2004 lines): its `git restore --source=` would take them back - MERGE.
0a. **After `.2`, the inventory's order** (`exchange/TOOLS-INVENTORY.md`): ③ the leader's watcher ④ usage readers (with
   leader-expert's `usage-sessions.py` if rigel agrees) ⑤ a threshold with an end date ⑥ the zsh `=` guard; then the
   PreToolUse hook the stub lacks (heavy's guard; the bus refusing to type into an agent's window). work's cd guard goes
   only after A110 is green on its tree. Its 32: a chief who leads a team without daily pairs - wait for its report.
0b. **Letters** for altair, deneb and atlas wait for their leaders: `node bin/exchange-bell.mjs --peer <channel> --ref <file>`.
1b. 🔴 **`selftest`'s real sessions load the machine's plugins** - the owner's Telegram server started at each run and took
   the bot (11-04). `test/box-real.mjs` runs with `--strict-mcp-config --mcp-config '{"mcpServers":{}}'` and every plugin
   off in `--settings`: the same flags for selftest, then arm it.
2. **Ctrl+Z in a shell-less window**: avoided, not detected. The native path (`#native-path`) would type nothing.
3. **A31 blames a live session's own `/clear`** (11-02): `#review15`'s twin for boot's control. Named in `#pairs`.
4. **`who`**: "IDLE, relay armed" (work's (c)); `working` while only a sub-agent runs (show `wake.readTurn`'s turn end).
   Both in `who.mjs`: the bus is at 93 % of A22.
6. **rigel's memory ideas, LESSONS §8 and §11 to arm, a stopped batch's `/tmp` leftovers**: moved 11-29 to `FINDINGS.md#carried`.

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
