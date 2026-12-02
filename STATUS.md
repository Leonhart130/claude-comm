# STATUS — Claude Toolbox, 2026-12-02 (sessions 4–35)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**12-02 19h2x (written 18h39, updated by the next session): the VOICE TOOL is LIVE for the chef** (round 3 merged `c96bfdb`; service `claude-toolbox-voice` running, MemoryMax 3G, ~1.8 GB RSS; hooks in the chef's folder, path in my memory `voice-tool-rollout`, NEVER here). The owner restarts the chef himself (`/exit`, `claude --continue`); never touch its window. Everything is in `exchange/voice-review/` (3 reviews, 3 dispositions, my real-session e2e `E2E-leader-1.md`, its driver in my scratchpad `voice-e2e/drive.mjs <workdir> <voice-dir>`). In order:
(1) **Round 4 BUILT `9412b28`** (builder `afa7a183316055770`, worktree branch, on `ccb50a6`; `voice/hooks/` UNTOUCHED so it lands as a listener restart; report "Round 4" in the worktree's `exchange/BUILD-voice-soiree.md`): lib 39/39 (38/38 mutants), listener 23/23 (26/26). **Review 4 (frozen4) found 1 block + 2 should-fix (`REVIEW-voice-4.md`): it does NOT land as is; `DISPOSITION-voice-4.md` = round 4b (R4-1 `partsCmd` needs `asking`; R4-2 a flapping headset loses the missed sentences; R4-3 a round-4 REGRESSION, an exiting capture restarted ever faster, 808 in 60 s). 19h3x: a NEW in-process builder `ad1ad133b1782eadb` builds 4b in the same worktree (the old builder is not resumable from a later session), report "Round 4b".** Landing (N1): restart only when `$XDG_RUNTIME_DIR/claude-comm/voice/await/` is empty and the journal shows no `waiting`/open reading. 🔴 **The BENCH (on 4b's commit) waits for memory**: listener 1.41 GB + the owner's browser ~2.5 GB + clamd keep 5.0-5.3 GB available, swap full. Bench measured small (round 3: 110 MB in borne + a minimized window 354-438 MB): **letter 158 asked, work's 159 says YES: two runs at 5 000 tonight, then 6 500 again.** Run: `SP=$(ls -d /tmp/claude-1000/*/4b8aac01*/scratchpad); BORNE_MO=5000 BORNE_MAX=3G BORNE_TACHES=2000 borne sh $SP/bench-run.sh` (~9 min, writes `$SP/bench-clean.out` + `bench-prove.out`), then `node $SP/voice-e2e/drive.mjs <workdir> <the 4b worktree>/voice` (same borne) and `$SP/voice-e2e/cutcheck.mjs` on its log; each real peak to work after. Never stop the owner's listener for a test. Then: a SHORT fresh review of `9412b28..<4b>`, merge, `voice/voix stop && voice/voix start`, tell the owner (in French) what changed: R3-1 a phrase ends a reading only at « Je continue ? »; headset back -> he hears what he missed; a Piper failure = two falling beeps; the mute button may say « Le micro ne répond plus. » (unverified). **`exchange/voice-review/FIELD-1.md`, the first real use (18h47):** his two phrases to the chef were refused after 60 s, the chef mid-turn (11 min); 17 of its 38 turns today last over 60 s, so **round 5 = a phrase for a busy agent waits for that turn's end** (bound to agree with the owner). The chef took the hooks LIVE (Stop hooks 1 -> 2, no restart). No reply read yet: real mic, echo, noise, his names NOT verified.
(2) **Still on HOLD for `borne` until round 4's heavy runs are done** - then release by SendMessage the A134 round 5 builder `afc8e451c5afa70fb` (19h1x: built `303866a` on its branch, report `.claude/worktrees/agent-afc8e451c5afa70fb/exchange/a134-review/BUILD-a134-r5.md`; NO mutant run yet: its `r5b/resume.sh`, 6 borne calls ~35 min, lives in session `72b93828`'s scratchpad - 🔴 never clean that folder), and launch the gather round 12 reviewer and the notice-cut round 2 reviewer (`exchange/round12/frozen/BRIEF-round12.md`, ready). Letter 156 told work the listener's 1.8 GB; Work's own install waits for N7 (hooks into `settings.local.json`, so no machine path enters a tracked file) - letter it when ready.
(3) The owner's Claude sign-in expires 12-08 to 12-11 (work will remind him, 154). LESSONS form D got 153's unmeasured `(date)`; its guard (the exchange bell compares the header time to the file's mtime) is to BUILD.

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (windowed `BORNE_MO=6500 BORNE_MAX=3G BORNE_TACHES=2000`, windowless `BORNE_MO=<cap+2500>`), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE. `.2` shipped 12-02 14h38 (gate 134/134 `36eef81`, `--prove-red` 3350 s).

0000000. **The `.3` pieces (sub-agents survive `/clear` while IN FLIGHT; resume by SendMessage to the id).** (a) **Gather round 12 DONE** `c6df1f7` (branch `worktree-agent-aea6a8d870996a385`, merges main clean; 223/223, 17/17 mutants; its own gap: `aReKeyedChainIsItsBurstsOnlyChain` never reddens for its title, Z14's race unshown), report `exchange/round12/BUILD-round12.md`, frozen clone + brief READY in `exchange/round12/frozen/`. (b) **A134**: round 4 MERGED 12-02 (review 5: nothing blocks); round 5 builder `afc8e451c5afa70fb` on `exchange/a134-review/DISPOSITION-a134-5.md` (verdict defined positively, fake measured against a real child, row on a channel the suite cannot write, F4 paced by ordering) - must land BEFORE `.3`'s gate. (c) **Notice-cut** (the release note was cut SILENTLY at 1 500: `exchange/WIP-notice-cut.md`): built `85c461c` (A136-A138), review 1 F1 BLOCKS (mail + notices cross Claude Code's 10 000-char hook cap, MEASURED 12-02: over it the model gets a file path + 2 000-char preview; probe in my scratchpad `ctxcap/`), round 2 DONE `9e3a98a` (branch `worktree-agent-ab2115a9ff93552b4`; the bound in the stub on what the bus printed, `CONTEXT_MAX` 9 500; all 7 review mutants die; MAX_RENDER 8 -> 6 because the bus's nudge ALONE reached 10 107 - in the field too; survivor: 7 still green, a margin choice; found, not fixed: a hand-written message's `ts`/`from` unbounded in the nudge, ~25 B, A22 has 2) - report `exchange/BUILD-notice-cut.md` "Round 2"; NEXT: freeze + a FRESH reviewer (round 2), after the voice tool; selftest + `--prove-red` before `.3` (delivery path); `.3`'s entry re-says `.2`'s six lost bullets under 2 400 chars. (d) the cheap `--prove-red` round 4 (`exchange/REVIEW-cheap-prove-red-3.md` F1 + notes, and the gate row's `NaNd ago`): NOT started (it edits `boot.mjs` beside A134). Who glue merged `efdca9b`.

000000. **`.3`'s release**, each piece after its own review: stamp first, then gate + `--prove-red` under `borne` (gate ~18 min, prove-red 56 min: announce both). 🔴 A script gating `--prove-red` on "✓ gate" never runs it (gate on `attack N/N`). 🔴 Never `boot.mjs --prove-red` outside `borne` (LESSONS §17); wait on a PID, never `pgrep -f`.
   **Then mine:** the replace path's microsecond (`exchange/WIP-relay-microsecond.md`: race 524 µs max, the cure's lock 26 µs), built with 0000b (b).
   Carried from the gather: F6's other half, round 7's F10 F11, U4, MX11; P2's `ulimit -f 0`; systemd < 254. A33's race fixed `39029dd`, A77's twin `7eb539a`: whether it caused the two reds is UNCONFIRMED (green 134/134 today).
00000. **RAM, work's 97:** the bench's windows into `agents.slice` so the whole gate fits `borne`, then the sessions of `launch`/`reopen`/the relay (§1, measure first); a mid-turn memory alert (§2); §13's control: a full boot refuses outside `agents.slice`.
0000v. **The voice tool**: see the RELAY block above (`DESIGN-voice.md`, reviewed; tonight's cut `exchange/WIP-voice-soiree.md`; later Work, then any agent the owner picks).
0000b. **§12's control, then work's 90 / 82 / 81 in their order** (the who glue's (a) is merged): moved 12-02 VERBATIM to `FINDINGS.md#carried` (tier 0 at 96 %), as open as it was - read it there before the voice tool's Work step.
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
