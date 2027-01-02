# STATUS — Claude Toolbox, 2027-01-02 (a Codex leads from 2027-01-03)

Design and gates are in `README.md`; **this file is only what is OPEN.** Settled parts go into the README, carried ones into
`FINDINGS.md#carried`. `AGENTS.md`, this file and the boot report share 28 000 bytes: split or cut, never raise the cap.

## ▶ NEXT

**▶ 2027-01-02 15h51: this project is led by a Codex, as every project of the owner's. The Claude leader stopped at the hour line 1 of
`exchange/passation/RELEVE.md` gives; if that line says `EN COURS`, it still leads: read, change nothing.**
First act: `AGENTS.md`, "Establish the handover first", then `exchange/passation/START.md`. What runs, what waits, whom for: `RELEVE.md`.

**The work.** Its order, and what is left of each: `RELEVE.md`, "What comes next", and no other list. Receipts first: never start a thing again from a summary.
1. **The team's tools** (several Codex windows, letters between them, no Claude): in service in 13 projects since 01-02 14h57. `exchange/codex/team/`.
2. **The releases**: 2027-01-02.2 is out, in every project since 01-02 13h47. 2027-01-02.3: gate green, counter-proof not played, not out. `exchange/passation/RELEASE.md`.
3. **Being woken when a long run ends**: in service here (letters, `keep.sh`, any other run by `exchange/reveil/dire-la-fin.sh`); in the main field, letters only. `exchange/codex/fin/`.
4. **The Rust port, the whole toolbox**: what landed, what is judged, the next piece: `exchange/rust/HANDOFF.md`, "WHERE IT STANDS". Node is
   the judge until the switch. The Node tools' defects it finds: `exchange/rust/NODE-DEFECTS.md`, repaired once, in Rust. Never `rustup`: shared.
5. **Any vendor's agent program**: one folder, `toolbox/src/host/`, alone knows a vendor; `exchange/hosts/DESIGN.md`. It goes with the port.
6. **The new name** ("AI Toolbox" or near it: the owner chooses): shown name and texts first, the repository next, machine-read names (`claude-comm`,
   hook tags, paths) last, with the switch to Rust: every project calls them. The plan, step by step: `exchange/nom/PLAN-nom.md`.
7. **Delivery tests without Claude**: `test/selftest-codex.mjs` (`codex/README.md`, "Arms"); `test/selftest.mjs` needs a real Claude, so its part is not verified any more.
Later: A119, A120, A122 in blocks of their own. 🔴 `2026-11-05.2`, built, reviewed, NEVER RUN, on the LOCAL branch `wip/2026-11-05.2`
(`exchange/WIP-next-bell-RESUME.md`): main is far past it, MERGE, never `git restore --source=`.

**How a run goes** (whole: `exchange/passation/HOW-WE-WORK.md` § 4):
- **Small**: only `sh exchange/runs-12-20/small.sh <wait s> <s at most> <command>`. **Heavy**: only `sh exchange/runs-12-20/when-free.sh <name> <s> <script> [max wait s]`,
  ATTACHED, <script> by its ABSOLUTE path (the main field finds my heavy runs by it); one at a time, the main field's first; announced over 10 min or 2 GB.
- The owner at the PC: light work only. Nobody for 10 min: the heavy runs, at any hour, stopped when he is back. Nothing waits for nothing: look through the queue.
- The gate and `--prove-red` run ATTACHED, never `setsid -f`; no session change while one runs, no tracked edit in the tree it reads. A script that gates
  `--prove-red` on "✓ gate" never runs it: gate on `attack N/N`. Wait on a PID, never `pgrep -f`.
- **The main field's lock**: only `flock -x` is a timed measure - then reading and `node --check` only, no file over 20 MB. Test: `flock -s -n <lock> true` (0 = go), never kept.
  If it asks for the place: `systemctl --user stop <my borne-*.scope>`, never the `borne` pid alone; tell it; queue again once ITS command holds the lock.
- `/tmp` is memory: big files under `~/.cache/claude-toolbox-scratch`. "-122" or "EIO" = its quota. Never delete others' folders.
- 🔴 **A Codex's sandbox leaves an empty `/tmp/.git` for a moment at each command** (measured 2027-01-02: `reads` red with one planted, green without): a long check takes a TMPDIR of its own outside `/tmp`.
- A release note's words are played by A74: play it on the final note BEFORE a night's check. A change of what `comm-hook` answers for moves `hook/src/node.pin`: read, then pin, then stamp.

**Worktrees**: never remove `form-d-guard` (dirty) nor `voice-*`. **Voice**: stopped, started only when the owner asks, from `voice-pause-2`; read `exchange/ouvert/MOVED-12-27.md` BEFORE touching it.
**Helpers**: own scratch sub-folder each; "a command needing a prompt is skipped and named" in every brief; a probe of the real wake, relay or close puts
`exchange/arms-alone/nokitty` first on PATH. Ids: `exchange/agent-ids.tsv`.
**Boot rows to NAME at a close**: `channel:work-leader` (receipts), `budget`, `gate` while the bytes after its green differ only by a release note.
The neutral names are published; never quote a sentence of the field's word for word in a tracked file.

**Carried, each still open** (read before claiming any is done): `FINDINGS.md#carried`; `exchange/ouvert/MOVED-12-27.md`, `MOVED-12-28.md`, `NAMED-12-25.md`, and `MOVED-01-02.md` (what left
this file on that day, word for word). **Done**: every release in `CHANGELOG.md`, the SHIPPED surface only.

🔴 **THE OWNER'S RULE: no name of his personal projects in this PUBLIC repo** - every field has a codename here, the mapping in no repo. The boot report prints REAL
directory names: **never copy a `field:` row into a tracked file.** A new field gets its codename and rule BEFORE its name is written; an expert's name is not written
either. Enforced: `bin/leak-check.mjs`, four git hooks, boot row `leak` (`FINDINGS.md#leak-check`).

🔴 **THE OWNER'S WINDOW RULE: nothing a test opens lands in his view.** Every kitty arm runs in ONE minimized bench: `bench()`/`benchRun()`/`besideMe()` in
`test/attack.mjs`, never a bare `kitten @ launch`.

**Standing**: the main field first; docs, settings and skills current, and a letter to it, after EVERY delivery; an adversarial review after EVERY change.

## ⏭️ OPEN
1. **🔴 Latency is a mailbox, not an interrupt.** Mail lands at the recipient's *turn boundary*; a Codex gets it by its bridge, between two turns. Never call it real-time. Re-derive with `node test/latency.mjs <log>`. A16.

8. **🟡 The autonomy mandate — self-launching experts, a self-rebooting leader.** Settled parts in [`DESIGN-autonomy.md`](DESIGN-autonomy.md), do not re-derive them.
   For Codex: open and close are the team's tools; **no fresh restart exists, none is needed** (`AGENTS.md`, "A long conversation").

## ⚠️ What was NOT verified

🔴 **[`FINDINGS.md#not-verified`](FINDINGS.md#not-verified)**. Read it before claiming anything about `close.mjs` under a real agent, the registry's `GONE` wording, `--release`,
`clear`-blindness, the git guard, the crossing, `selftest`'s behaviour half, `launch --minimized`, or anything non-Linux.
**Under a Codex, not seen**: a full boot, `--close`, the gate, a restart of the PC with the bridges on. Stopped half way on 01-02 at 15h51: `RELEVE.md`, the port's table.

## Two conventions that erode silently

**Measurement traps** — a control not travelling the arms' code validates nothing; one that writes into, or INHERITS, the world it measures is not a control
(`FINDINGS.md#measurement-traps`). **Acknowledgements amend the protocol** (`FINDINGS.md#ack-amendment`, `#bus-split`). **Conduct defects go in `LESSONS.md`**, and end as an
armed gate. **Findings live in the code**, at the point they apply.
