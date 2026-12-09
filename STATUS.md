# STATUS — Claude Toolbox, 2026-12-09 (sessions 4–37)

Design and gates are in `README.md`; **this file is only what is OPEN.** Keep it short — when it grows,
fold the settled parts into the README, the carried ones into `FINDINGS.md#carried`.

## ▶ NEXT

**▶ 2026-12-09 20h41 (`date`), relay at 251 k. MAIN = 4 of 5 branches merged, NOT GATED. NEXT, in order:**

a. **status-unreadable fix 3 is BUILDING** (resumed builder; `exchange/status-unreadable/DISPOSITION-check-fix2.md`: S1 the arm names
   `read-bare` again, S2 archive's suffix, N3 comments, N4 `err` shown) -> its report `BUILD-fix3-status-unreadable.md` lands in whichever
   session is live. Then **CHECK-fix3**: its reviewer finished BEFORE this relay, so it CANNOT be resumed ("No transcript found"): launch a
   FRESH Opus xhigh reviewer on a new `frozen4` at the fix-3 commit, brief = `BRIEF-check-fix1.md`'s shape + `CHECK-fix2-status-unreadable.md`
   + the fix-3 disposition; short. Report missing at boot and builder gone = launch a fresh builder from `DISPOSITION-check-fix2.md`.
b. **Merge status-unreadable** when clean (dry-run on `9396ab5`: not yet done; it merged clean on `521917a`).
c. **THE GATE under borne:** `exchange/gate-12-09b/run.sh` (READY: borne + a guard stopping its scope under 2 500 MB; logs in that folder).
   ~7-10 min; log its LANCEMENTS line; judge `suite-out.txt` (`attack N/N`, never the exit code). Expect the bench arms (A95 family, A98's,
   A50, A153, A129, A130) to be the risk: unknown-flags' check saw them red only in a 200-task fence. Then each branch's mutant batch under
   borne, one at a time (flag-root's 22 `exchange/flag-root/fix5/mutants-flag-root-fix5.json`; leak-stream's 13
   `exchange/leak-stream/mutants-leak-stream.json`; unknown-flags' 59 `exchange/unknown-flags/mutants-unknown-flags.json`; status-unreadable's 12).
d. **Install here + the 13 fields** (kit tools: no release note), docs current, then **letter 221 to work**: flag-root (install reads its
   args), leak-stream (chunked cold scan), unknown-flags (every acting tool refuses unknown/per-mode flags, eaten values, bare words, dash
   lookalikes: `relay.mjs status` now REFUSES; 0 of their callers refused, measured), mutate-pwd, status-unreadable. Answers their 219.

**Merged today (each: review + CHECKs clean, its `exchange/<branch>/`):** flag-root `73a5e20`; leak-stream `521917a` (+ fix 5 mine);
mutate-pwd `6f18a57` (fixes 2-4 mine); **A27 was RED on main** since leak-stream (`### #leak-stream`; fixed `157af72`, cut green);
unknown-flags `9396ab5` (main merged into it first, `3d3e225`, append-append conflict, both kept).
🔴 **Agents:** a finished agent from BEFORE a `/clear` does not resume (measured 3 times); one finished in the same session does.
Each agent gets its own scratchpad sub-folder (two shared the root, one cleaned by glob). A sub-agent's permission dialog sat 3.5 h in
my window earlier (15h06-18h43): every brief says "a command needing a prompt is skipped and named". Ids: `exchange/agent-ids.tsv`.
**Named, not built:** flag-root's `--help` exits 2 and CN6 (the stub's unquoted `update:` line: a release); leak-stream's binary-blob term
(~40x the blob in `textOf`; boot's row runs it uncapped); root-spelling's N2 (`folderIds` lexical, `x=../real/x`), N4; `--add-agent`'s code
outside busPrint; boot `--fast`'s memory per row; unknown-flags CHECK N1 (claim/restart-signal/exchange-bell refuse with 2, usage code 64),
N3 (fullwidth hyphens), review N3 (`--kept`/`--after-turn` skip the filter); status-unreadable N5 (lock dir as a field WARN), **N6 + review-1
N1 (FIFO) + N3 (leak-check skips an unreadable file): one change "boot's reads say why", its own arm.**
3. **Carried:** **mutate-pwd N7: boot spawns the gate with no env and no cwd (`bin/boot.mjs:2125-2126`): under boot, a suite's exposed spawns carry PWD = the LIVE repo (its own change, its own arm); N8 `CLAUDE_PROJECT_DIR` allow-listed with its value (inert today).** the 7 arms' session legs into the bench (REVIEW S2: A46's `--print`); A132's S3 legs NOT done (`exchange/ram-5/`); pin-settle's
   not-verified (the 1 s settle under saturation, N4 N5; `stopKitty` without its 2 s wait); mutate's (CHECK-fix3); `causeSig` (`#peer-state`); A113's
   1-in-11 of batch 1 unexplained (0 in 15 since). **New:** a permission dialog read as "no input box on screen (a dialog, a menu…)" for 3.5 h (12-09): measure its shape (`boxprobe/screens.jsonl` 17:42Z: "Bash command · from the general-purpose agent") and say "a permission dialog waits for the owner" in relay/wake's why; run the `--fast` field checks in parallel (3.8 s); `mktree.mjs` copies FINDINGS.md (r11 N6).
4. 🔴 **selftest's ARM A is blind to the turn boundary** (since 08-05; `exchange/release-3/REVIEW-selftest-arm-a.md` S3): its mail is pending at launch, SessionStart delivers it, Stop never runs. Measure first whether `claude -p` continues on a Stop `block`; its FINDINGS entry then (a gate input: gate rerun). N5 there: user-level hooks reach its sessions (1b, `#carried`).
5. **Voice review 9**: its measured half unrun (`exchange/voice-review/frozen9/REVIEW-voice-9.md`, `rv9/run1.sh` with `BORNE_ATTENTE=600`), then merge `wip/voice-r5e` -> `wip/voice-r5b` -> main, docs, a word to work. Listener STOPPED.
- Never clean the scratchpads of `5247f673`, `e22f3498`, `fd3b9a60`, `7d2e70d7`, `1b83af23`, `a11c3f70`, `72b93828`, `4b8aac01`, `46d9b31c`, `732276bc`, `ec69ab5a`, `139d4ae9` (`rv9w`, `rosters.mjs`), `a437b03f` (`pipe1` `pipe2` `fix7`: the SIGPIPE strace and probes). `CHANGELOG.md` is the SHIPPED surface only. My Opus share on 12-13.
- Boot rows to NAME at a close: `channel:work-leader` (receipts), `budget`, `gate` while the bytes after its green differ only by a release note (CHANGELOG.md is a gate input: the 12-09 gate ran on `5334cb7`, `5d7898c` added the note). The user manager reads `degraded` from 2 FIELD services: not mine. The owner's sign-in expires 12-08 to 12-11.

🔴 **Standing rules:** WORK IS THE MAIN FIELD; usage up to 100 %; docs/settings/skills current + a letter to work after EVERY delivery; tests never wide while the owner works; adversarial review after EVERY fix; heavy/unmeasured ONLY under `borne` (`BORNE_MAX=2G BORNE_MO=4500 BORNE_TACHES=2000`, windowed or not since 12-08: the windows are inside the scope), one at a time, announce >10 min or >2 GB, work's agents first; `borne` EXPANDS `${...}`: pass code through a FILE; once the duration cap lands, every heavy run of mine sets `BORNE_DUREE` itself (`--prove-red` ran 12 h 45 on 12-01; the default will be 3 h). `.2` shipped 12-02 14h38 (gate 134/134 `36eef81`, `--prove-red` 3350 s).

0000000. **Still open from `.3`'s queue** (the paragraph moved 12-03 VERBATIM to `FINDINGS.md#carried`): notice-cut's found-not-fixed (a hand-written message's `ts`/`from` unbounded in the nudge, ~25 B); (d) the cheap `--prove-red` round 4 (`exchange/REVIEW-cheap-prove-red-3.md` F1 + notes, the gate row's `NaNd ago`): NOT started. 🔴 A script gating `--prove-red` on "✓ gate" never runs it (gate on `attack N/N`); never `boot.mjs --prove-red` outside `borne` (LESSONS §17); wait on a PID, never `pgrep -f`.
   **Then mine:** the replace path's microsecond (`exchange/WIP-relay-microsecond.md`: race 524 µs max, the cure's lock 26 µs), built with 0000b (b).
   Carried from the gather: F6's other half, round 7's F10 F11, U4, MX11; P2's `ulimit -f 0`; systemd < 254. A33's race fixed `39029dd`, A77's twin `7eb539a`: whether it caused the two reds is UNCONFIRMED.
00000, 0000v, 0000b, 00, 0a, 0000a-6. **Moved VERBATIM to `FINDINGS.md#carried`, each as open as it was:** RAM (work's 97) + the voice tool (12-06); §12's control, then work's 90 / 82 / 81 in their order (12-02; read it before the voice tool's Work step); `2026-11-09.1`'s usage gate (work's `"refuse"`, no real reopening yet) + the inventory's order after `.2` (③-⑥, the PreToolUse hook, work's 32) (12-03); `2026-11-08.1`'s mutants not run, letters for altair/deneb/atlas's leaders, selftest's plugins, Ctrl+Z, A31's own-`/clear` blame, `who`'s two states, rigel's ideas (11-29, 12-01).
0. 🔴 **RESUME `2026-11-05.2`: built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`** (next-bell, heavy,
   the CLI's caller from its session, the xvfb bench). **The procedure: `exchange/WIP-next-bell-RESUME.md`.** 🔴 Main is 26
   commits past the branch (11 bin files, +2004 lines): its `git restore --source=` would take them back - MERGE.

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
