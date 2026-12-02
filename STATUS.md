# STATUS — Claude Toolbox, 2026-12-02 (sessions 4–35)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

*(2026-12-02 14h45, relay at 252 k: **`2026-11-29.2` SHIPPED at 14h38 into the 12 trees** (work's 115 gather on round 9's bytes, 111 §3, 88); gate GREEN 134/134 on `36eef81`; `--prove-red` GREEN, 3350 s, recorded in `.boot-prove-red.json` (release `.2`, detector `fa6c28afa901`). Letters 149-151 sent (151 = the delivery). **WORK IS THE MAIN FIELD**; usage up to 100 %. 🔴 Owner's rules: docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while he works; adversarial review after EVERY fix; **memory (work's 136-148): heavy/unmeasured ONLY under `borne`: windowed `BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000`, windowless (kitty off PATH, `KITTY_LISTEN_ON` unset) `BORNE_MO=<cap+2500>`; one at a time (its lock does it); announce >10 min or >2 GB; work's agents first.** `borne` EXPANDS `${...}` in its arguments (systemd 259, measured 12-02, letter 149 asks work for `--expand-environment=no`): pass code through a FILE.)*

0000000. **IN FLIGHT (12-02 ~15h30), three sub-agents; an in-flight one survives `/clear` and resumes by SendMessage to its id (measured 12-02), an idle one does NOT.** (1) **Gather round 12 DONE** (`c6df1f7`, branch `worktree-agent-aea6a8d870996a385`, base `36eef81`, merges main clean): A132 whole cut 223/223, A120 39/39, 13 new legs red on 6f90758, 17/17 mutants killed, F3's list corrected (7 red for their property on cd774c3). Its own gap: `aReKeyedChainIsItsBurstsOnlyChain` never reddens for its TITLE (rename or arm the race), no leg races two first tries (Z14). Report `exchange/round12/BUILD-round12.md`. **Frozen clone + brief READY: `exchange/round12/frozen/BRIEF-round12.md` - launch its FRESH reviewer AFTER the voice tool is installed** (borne lock: tonight's voice build first). (2) **A134: round 4 MERGED into main 12-02** (review round 5 `exchange/a134-review/r5/frozen/REVIEW-a134-5.md`: nothing blocks, F1-F4 should fix, F5-F7 notes). **Round 5 builder `afc8e451c5afa70fb`** (worktree), spec `exchange/a134-review/DISPOSITION-a134-5.md` (the verdict defined POSITIVELY, the fake measured against a real child, F3's row reads a channel the suite cannot write, F4 paced by ordering), report `exchange/a134-review/BUILD-a134-r5.md`; then a fresh reviewer. Must land BEFORE `.3`'s gate (F4 flakes it). (3) **NEW defect, `.3`: the release note is cut SILENTLY** (`exchange/WIP-notice-cut.md`: `.2`'s note 9 602 chars, agents handed 1 500, 2 of 8 bullets, no marker; a skipped version never said; no arm). Built (branch `worktree-agent-ab2115a9ff93552b4` `85c461c`: A136 the bound + gate, A137 no seen mark without the note shown, A138 the bus shows 6 notices, never drops the release note; bus still 57 998 B), report `exchange/BUILD-notice-cut.md`; folds in (d) below. Review 1 (`exchange/notice-cut-review/frozen/REVIEW-notice-cut-1.md`): F1 BLOCKS (mail + notices cross 10 000 on 85c461c with legal inputs: 3 of 8 mails seen, 5 drained, note marked), F2-F6 should fix, F7-F11 notes; all accepted, `exchange/DISPOSITION-notice-cut-1.md` (the bound in the STUB on what the bus printed, `CONTEXT_MAX` 9 500, mail never cut; selftest gains a SessionStart case). **Round 2: same builder `ab2115a9ff93552b4`**, then a fresh reviewer. 🔴 Delivery path (comm.mjs caps): `test/selftest.mjs` + `--prove-red` BEFORE `.3` ships. A136's gate is RED by design until `.3`'s entry is under 2 400 chars as handed. 🔴 **MEASURED 12-02 (CC 2.1.334, real `claude -p`, scratchpad `ctxcap/`): a hook's additionalContext over 10 000 chars reaches the model as a FILE PATH + a 2 000-char preview** (9 500 whole, 10 500 head only). The bus's SessionStart string is mail + notices in ONE string: the notice-cut round 2 must bound the WHOLE string and mark `.seen` only for what the model got; check efdca9b's worst case too (8 msgs + 4×1 500 ≈ 11 k). Sent to its reviewer. 🔴 `.3`'s entry must re-say `.2`'s six lost bullets, SHORT, under the new bound. **Merged 12-02: the who glue (`efdca9b`).** Work's 137, 150-152 ask nothing (ack them at close; my 140 answered 137 in its title).

000000. **`.3`, each piece after its own adversarial review, then gate + `--prove-red` under `borne` (gate ~18 min, prove-red 56 min: announce both):** (a) gather round 12 (above). (b) **A134 round 4**: built, branch `worktree-agent-a78b4e8c652838d71` `8da7459`, NOT reviewed (dropped out of NEXT on 12-02 morning; restored). (c) **cheap `--prove-red` round 4**: `exchange/REVIEW-cheap-prove-red-3.md` F1 should fix (the refusal's own copy of the liveness check, its start-time half unarmed: one shared `liveRun(rec)`), F2-F5 notes (the race window is the two git calls: compute after the start write; a zombie reads alive; the ONE arm kills only the leader: a detached group; exit 2 = refused, document it in boot's usage); plus the gate row's `last green NaNd ago` when `.boot-state.json` lacks `at` (~l.1875). (d) `install.mjs --release`'s prompt: spell commands `node .comm/bin/<tool>.mjs` (A74 caught `node <bus>/` 12-02). 🔴 **A script gating `--prove-red` on "✓ gate" never runs it**: the row is ⚠ until a `--prove-red` is recorded; gate on `attack N/N` (12-02, cost one extra turn). 🔴 Never `boot.mjs --prove-red` outside `borne` (LESSONS §17); wait on a PID, never `pgrep -f`.
   **Then mine:** the replace path's microsecond (`exchange/WIP-relay-microsecond.md`: race 524 µs max, the cure's lock 26 µs), built with 0000b (b).
   Carried from the gather: F6's other half, round 7's F10 F11, U4, MX11; P2's `ulimit -f 0`; systemd < 254. A33's race fixed `39029dd`, A77's twin `7eb539a`: whether it caused the two reds is UNCONFIRMED (green 134/134 today).
00000. **RAM, work's 97:** the bench's windows into `agents.slice` so the whole gate fits `borne`, then the sessions of `launch`/`reopen`/the relay (§1, measure first); a mid-turn memory alert (§2); §13's control: a full boot refuses outside `agents.slice`.
0000v. **The voice tool: UNPAUSED by the owner 12-02 ~16h - he needs it TONIGHT to talk to the chef.** Tonight's cut `exchange/WIP-voice-soiree.md` (chef only, follow-up 20 s chef only, chef's permissions limited: both the RECOMMENDED choices, the owner may overrule); builder `afa7a183316055770` (worktree, `voice/`), report `exchange/BUILD-voice-soiree.md`; then a short adversarial review, my end-to-end check, install into the chef's folder (its own `.claude/settings.json` hooks, no bus release), and the OWNER restarts the chef's session (`/exit` then `claude --continue`) so it loads them. Was: PAUSED (owner, 11-29). `DESIGN-voice.md`, reviewed (`exchange/REVIEW-voice-design-1.md`). Open: the 20 s follow-up for the chef only (recommended), its permissions limited; its session to restart (owner).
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
00. **`2026-11-09.1` (`#usage-gate`, its gaps there).** Work has `"refuse": true`, `"reopen"` out for the owner's pause:
   no real reopening yet. `test/teams-real.mjs` 8/8 before changing launch, close or reopen. Suite 511-536 s on 11-24 with A129 (~23 s) and A130 (~12 s); its 600 s ceiling is gone - a hang is now 300 s of SILENCE (`#gate-silence`), so length no longer kills it: speeding it is carried C.
0. 🔴 **RESUME `2026-11-05.2`: built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`** (next-bell, heavy,
   the CLI's caller from its session, the xvfb bench). **The procedure: `exchange/WIP-next-bell-RESUME.md`.** 🔴 Main is 26
   commits past the branch (11 bin files, +2004 lines): its `git restore --source=` would take them back - MERGE.
0a. **After `.2`, the inventory's order** (`exchange/TOOLS-INVENTORY.md`): ③ the leader's watcher ④ usage readers (with
   leader-expert's `usage-sessions.py` if rigel agrees) ⑤ a threshold with an end date ⑥ the zsh `=` guard; then the
   PreToolUse hook the stub lacks (heavy's guard; the bus refusing to type into an agent's window). work's cd guard goes
   only after A110 is green on its tree. Its 32: a chief who leads a team without daily pairs - wait for its report.
0000a-6. **The carried (moved 11-29 and 12-01, tier 0 at 94 then 103 %): `2026-11-08.1`'s mutants not run, letters waiting for altair/deneb/atlas's leaders, selftest's plugins, Ctrl+Z, A31's own-`/clear` blame, `who`'s two states, rigel's ideas**: moved 12-01 (tier 0 at 103 %) to `FINDINGS.md#carried`, verbatim, as open as they were.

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
