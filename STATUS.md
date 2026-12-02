# STATUS — Claude Toolbox, 2026-11-29 (sessions 4–34)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

*(2026-12-01 20h4x, relay: `2026-11-29.1` shipped; on main, NOT released: work's 115 (round 8 `f7afbfa`), 111 §3, 88; gate GREEN on `08f1f88`, `--prove-red` RED (0000000). **WORK IS THE MAIN FIELD**; usage up to 100 %. 🔴 Owner's rules: docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while he works; adversarial review after EVERY fix; **memory, agreed with work (letters 136-140): heavy/unmeasured ONLY as `BORNE_MO=6500 BORNE_MAX=<m> BORNE_TACHES=<≥40> borne <cmd>`, announced if >10 min or >2 GB, work's agents first, WAIT when short.**)*

0000000. **12-01 20h4x RELAY. THE RELEASE STOPPED: `--prove-red` RED on 2 rows, and it held `borne` 12 h 45** (07h06-19h50; announced "11-15 min" in letter 143: LESSONS §19; corrected in **144**; work's **145**: none of its `borne` waited; my **146**: the 18h09 low was my suite's windows, not its agent). Gate GREEN on `08f1f88` (133/133). 🔴 **IN FLIGHT 12-02 ~10h30 (sub-agents survive `/clear`)**: two adversarial reviews, frozen clones -> `exchange/REVIEW-a126-fixture-1.md` (branch `wip/a126-fixture` `a15f9bd` `ca7d2f3`: the fake no longer draws the prompt before its dialog; the leg requires the probe's `drawn === 0`, red on the old fake) and `exchange/REVIEW-cheap-prove-red-1.md` (branch `worktree-agent-a1420b3c1cd18e6db` `5b00927` `815d061` `e038264`: 3 real suite runs, not 47; cuts 22/22, 81/81, 26 mutants red, 89 MB; F2 a handshake; a mismatched real run keeps its output). BUILD files beside each branch. A126's 12-01 red: a fixture race, the relay right (likely, unproven); its fix 2 (relay retries an unreadable reading) after `.2`. Round 11's builder: queued. Then merge both, gate + `--prove-red` on main ONCE (6500, announced: ~50 min est.), `.2`. Seen: `--fast` says `last green NaNd ago` if `.boot-state.json` lacks `at` (~L1825, `18efb21`). **`borne` floors, work's 148**: windowless (BORNE_MAX+TACHES set, kitty off PATH) = cap + 2500, else 6500; one at a time (the lock). Its next letter wants each run's peak: cuts 90 MB; A126 55 MB in scope + ~1.7 GB of windows outside. (a) **`bus` red: FIXED** `4cfd207` `88a890b` `044f37d` `af66921` `fb24eed` - comm.mjs written once; **new arm A135** (`install --check` names each drifted file once: every file the install leaves, 3 controls; cut and run: green here, red on 33edb00 and 6 mutants). Reviewed 4 rounds, none blocks (`exchange/REVIEW-install-once-1.md`); NAMED for `.3`: F3 (a SHARED folder writes stub+settings twice), R4-2 (the walk follows a dir symlink). A135 never ran INSIDE the suite yet. (b) **`gate` arms-gone red**: its suite run had A126 red once in ~45 runs, under load - (1)'s verdict decides. (c) **Never rerun `--prove-red` whole** before (2) lands and is reviewed: ~45 full suites, ~1 000 s each. No run recorded 11-08 -> 12-01. (d) **Then**: the gate on main ONCE under `borne` (announced to work: ~17 min, 2.1 GB peak, measured 05h25); `install.mjs --release 2026-11-29.2` (`exchange/WIP-changelog-2026-11-29.2.md`), the 12 trees, **the delivery letter, 148+** (work took 145; draft `exchange/WIP-letter-145-delivery.md`: fill the control's figures; answers 124-133, §236 measured). (e) Killed suites leak `wake.mjs --until-rung` (0 live 12-01); the HUNG row names no arm (form K); `/tmp` 1.4 GB, the owner's OK unanswered.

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
   **the delivery letter** (145: 0000000 (c)): shipped, what changed (the gather, the relay's last phase, 88), answers 124, 126, 128; its §236 (a sub-agent dies at `/clear`): an earlier session's NEXT line says measured 11-30 on 2.1.332 an IDLE sub-agent stays listed after one, with no file behind it; an IN-FLIGHT one only my earlier note ("twice") - say exactly that. 124 §3.4 already recorded (`exchange/TOOLS-INVENTORY.md`).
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
