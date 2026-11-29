# STATUS — Claude Toolbox, 2026-11-29 (sessions 4–34)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

*(2026-11-29 relay, 23h20: `2026-11-29.1` shipped (work's 113). On main, NOT released: work's 115 (the gather) and its 111 §3 (a relay's last phase), gate 131/131 at `c9c57cb`, 111 §3's review fixed since (`c8f3ea0`). **WORK IS THE MAIN FIELD**; usage up to 100 %. 🔴 The owner's rules: after EVERY delivery docs, settings and skills current (measured in work's tree) and a letter to work (11-02); tests never wide while he works (11-05); an adversarial review after EVERY implementation or fix; anything over 1 GB only through `borne`, arranged with work (11-13) - the gate at ≥ 5 000 MB available, announced in one line.)*

000000. **FIRST, WORK'S REQUESTS (the owner, 11-29: theirs first, then mine, then the voice tool).** (1) its 113: DONE, `2026-11-29.1`.
   (2) **its 115, the gather: round 4 DISPOSED AND FIXED (`d491c2b`, `b1e2998`), its cut and mutants RUNNING.** Round 4
   (`exchange/REVIEW-reopen-gather-4.md`) disposed F1-F12 in `exchange/WIP-DISPOSITION-reopen-gather-4.md`: **F1(b) REVISED** - the
   retry count rides in the unit (`COMM_REOPEN_TRY=<12 hex of the key>:<n>`), no write needed, which also closes F5 (the run without
   the agent lock writes nothing); F1(a) a lock error is no holder; F2 `opened_for`; F6; F8 `--root PHYS` and a unit never walks up;
   F12 ONCE under the launch lock; F9 boot's top-letters filter (measured on the reviewer's fixture: the link warns, `1234-56-78`
   silent, 11 others unchanged; its prove-red legs NOT run); F10 the lock guard. F7, bind mounts: named, for FINDINGS#carried. A132:
   +16 legs. **Measured:** the cut at `d491c2b` GREEN 93/93 (266 s, 70 MB). **RUNNING** (started 23h1x, ~2.6 h, ONE process):
   `S=$(ls -d /tmp/claude-1000/*/8f94c186-*/scratchpad/r4)`, `$S/chain.sh` (pid 3422890):
   the cut at `b1e2998` on the fix (`$S/base-fix2.out`), on ae788b9 (`$S/base-old.out`: must be red for EXACTLY the new legs), then
   the 33 mutants (`exchange/WIP-reopen-gather-cut/mutants-r4.mjs`, verdicts `$S/cut/mutants.log`; done when `$S/mutants.out` ends
   "chain done"). Wait on the PID in ONE background job (`while kill -0 3422890; do sleep 60; done`), never `pgrep -f`; gone without "chain done" (my relay killed it?): run `$S/chain.sh` again, in the background. **Then:** copy the three outputs and the log into `exchange/` (copies, not
   links); a survivor is a leg to write; round 5 on a NEW frozen clone at the fix's last commit - brief written,
   `exchange/WIP-reopen-gather-review-brief-5.md` (fill in FROZEN and the commit; lay out `exchange/round{1..4}/` and `exchange/cut/`
   in the clone as round 4's brief did); update `FINDINGS.md#reopen-gather` (its "Not verified" still says "no retry timer" - stale
   since round 2; A132's leg count; rounds 2-4). Cut recipe:
   `exchange/WIP-reopen-gather-cut/build.mjs` from a frozen clone's `test/attack.mjs`, `run.mjs <dir> <pkg>`; ~4.5 min and 70 MB a run.
   🔴 Never `boot.mjs --prove-red` outside `borne`, even `--only` (LESSONS §17). 🔴 A "runner alive" check by `pgrep -f <pattern>` matches
   its own waiter's shell: wait on a PID. 🔴 In a fixture, a lock holder SIGKILLed is a zombie that holds for good (`processState`):
   A132's `dropLock`; the bus's own case named in the round-3 disposition, for FINDINGS#carried.
   Then rewrite letter 125 (one line: the gate through `borne`, >= 5 000 MB) and RING it; `borne node bin/boot.mjs`; `install.mjs --release
   2026-11-29.2` (text `exchange/WIP-changelog-2026-11-29.2.md`, current to `b1e2998`), the 12 trees, docs/settings/skills in
   work's tree, **letter 126**: shipped; the timer's NEW name (path tag, now from the PHYSICAL path); 20 min at most and ended while the reading is
   fresh; a threshold reached refuses at the hook (no gather); `"now"` theirs, bad entries dropped; D3b fixed by a retry timer, the first tell
   naming the last try; its 124 §3 point 4 a later bus option; its 111 §3 answered; **a sub-agent survived my `/clear`, against its §236: the
   condition - the same process, `/clear`ed not killed, once, 2.1.331.** Its 124 asks nothing else (its §2: measure my own resume, `context.mjs`
   right after it).
   **Also in the gate:** boot's channel age (old NEXT 5) DONE, `ba69ef5`..`5bf9313`, two reviews (`exchange/REVIEW-boot-age{,-2}.md`); its
   15-read arm runs only in `--prove-red`, never yet.
   (3) **its 111 §3: built and fixed on main** - a relay done ends on phase "relayed - its prompt taken by the fresh session"; one
   `ended()` for both arming reads and `--cancel`, which never writes over an end (`exchange/REVIEW-relayed-phase-1.md`, F1-F3 fixed,
   A130 31 legs, mutants Ma-Md red; A95 and the suite not run since: the gate above covers them). Ships in `.2`.
   **Then mine**: the replace path's microsecond (`#relay-death`, round 8 F5; §14 first).
00000. **RAM, work's 97:** the bench's windows through `systemd-run --slice=agents.slice` so the whole gate fits `borne` (then its
   floor back to 2 500 MB), then the sessions of `launch`/`reopen`/the relay there too (§1, measure first); a memory alert mid-turn
   (§2: `PostToolUse` reads `MemAvailable`). And §13's control: a full `boot.mjs` refuses outside `agents.slice` or under 5 000 MB.
0000v. **The voice tool: PAUSED until everything above is done** (the owner, 11-29). `DESIGN-voice.md`, reviewed
   (`exchange/REVIEW-voice-design-1.md`, its 13 changes in the design). Open: the 20 s follow-up window for every agent or the
   chef only (I recommend the chef only), the chef's permissions limited (recommended); its session to restart (owner).
0000b. **Then §12's control** (a boot row when the installed Claude Code is newer than the last real-box run; `test/box-real.mjs`
   taking s9, `exchange/WIP-more-edge-probe-box-real-s9.mjs` - its s1, s2, s8 red on the release before too: triage first), **then
   work's 90 in its order:** 88 (`who` counts a `claude -p --bare`: `liveAgents`, `who.mjs`, keep it in `tree`; A22 has 279 B),
   85 §2 (`wake` says what a dialog shows), 85 §3 (ask work what is left), 84 §2 (`relay --model --effort`); **then work's 82 and
   its 81 §2.2** (its (b), the alarm of two sessions, must ignore a `--bare` too: 88). (a) `comm who` glues state and mail: `working1 pending`
   (`who.mjs`, inside A22: 279 B left); check its IDLE line with mail too. (b) **Two live sessions of one identity, said at
   SessionStart**, at the head of the hook's context: the other's pid, start time, its transcript's last write, its child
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
