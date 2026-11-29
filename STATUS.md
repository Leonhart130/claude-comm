# STATUS — Claude Toolbox, 2026-11-29 (sessions 4–34)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

*(2026-11-29 close: `2026-11-29.1` - work's 113: a usage reading is as old as the last answer behind it (`prompt_cache.expires_at - ttl`, or the process's previous bar when its own values moved), only a fresher one written; an idle session's never wins (`#usage-stale`, A131 27 legs + 10 controls, 53/54 mutants). Four adversarial reviews broke two designs and two versions of the third (`LESSONS.md` §15: my arm was true to my design, not to the field). Installed in 12 trees, letter 119; work's 115 BUILT on `wip/2026-11-29.2-gather`, not yet gated nor reviewed (item 000000 (2): resume there). **WORK IS THE MAIN FIELD**; usage up to 100 %. 🔴 The owner's rules: after EVERY delivery docs, settings and skills current (measured in work's tree) and a letter to work (11-02); tests never wide while he works (11-05); an adversarial review after EVERY implementation or fix; anything over 1 GB only through `borne`, arranged with work (11-13) - the gate at ≥ 5 000 MB available, announced in one line.)*

000000. **FIRST, WORK'S REQUESTS (the owner, 11-29: theirs first, then mine, then the voice tool).** (1) **its 113: DONE,
   `2026-11-29.1`** (`#usage-stale`; its reviews `exchange/REVIEW-usage-stale-1..4.md`). (2) **its 115: BUILT, NOT GATED, on branch `wip/2026-11-29.2-gather`** (`b6ed01f`, pushed; main is
   clean at `bdcee89`). `FINDINGS.md#reopen-gather` (on the branch) has it all. **The witness (work's condition) was RED as
   designed**: a systemd unit has systemd's PATH, no `kitten` - a real timer refused `kitten @ launch failed (ENOENT)`; given
   the hook's PATH by `--setenv`, a real minimized window opened, its session started in 889 ms (`exchange/WIP-reopen-gather-
   timer-witness.mjs`). A fired unit cannot re-arm its own name (measured), so the unit is `comm-reopen-<project>-<agent>-<6
   chars of the oldest mail's id>` - **tell work, it agreed to the name without the tag**. A132, 19 legs: green. **RESUME, in
   order:** (a) `git merge wip/2026-11-29.2-gather` into main. (b) The suite through `borne` (≥ 5 000 MB): run 2 had 5 reds,
   A46 A50 A53 A57 A106, `ERR_MODULE_NOT_FOUND` - MY import of `usage.mjs` into `team.mjs` (those arms copy the bus file by
   file); reverted on the branch, so expect green, VERIFY. A114a red in run 1, green in run 2, same bytes for it: load
   (`#relay-death` saw it). (c) The adversarial review: a sub-agent was reviewing a frozen copy (WITH that import) when I
   relayed - its report, if it finished, is at `ls /tmp/claude-1000/*/dd809f9d-557c-460f-a122-8128a260643e/scratchpad/frozen-gather-1/REVIEW-reopen-gather-1.md` (quote the glob in zsh);
   if absent, relaunch it on a fresh frozen copy (`cp -a` the tree to your scratchpad) with `exchange/WIP-reopen-gather-review-brief.md`,
   Opus xhigh, background. Save it as `exchange/REVIEW-reopen-gather-1.md`, fix, re-gate. (d) `node install.mjs --release
   2026-11-29.2` (or the day's label), write its entry for the agent; install in the 12 trees; docs/settings/skills
   current in work's tree; **letter 125 to work**: shipped, the timer's name with its tag, their thresholds cap `gatherMs` at
   20 min (`team.mjs` says so at start), `"now": ["blocked", "nudge"]` is theirs to set, a refusal at the timer's run =
   today's path (no re-arm on a refusal for room: not done, say so), and its 124's §3 point 4 ("a file written for an agent
   after its stop, no mail since") taken as a later bus option. My resume read measured 86 k (`context.mjs`), so 250 k holds.
   (3) **its 111 §3**: a final
   relay phase saying it relayed - NOT small: the arming's replace path reads `phase` to choose replace or refuse (exit 4,
   A129/A130, `#relay-death`), so a new final phase must read as FINISHED there, never "relaying your window": read
   `relay.mjs`'s phase writes and every `phase` reader first, arm a finished record re-armed. **Then mine**: the replace path's
   microsecond (`#relay-death`, round 8 F5; §14 first). Work's 115 answer may land first: build it, then 111 §3.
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
5. **`channel:` prints "arrived 22h ago" for a letter 1 min old**: the NAME's date (`stampOfName`) - show the mtime.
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
