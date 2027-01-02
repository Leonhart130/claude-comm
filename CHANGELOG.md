# Claude Toolbox — what changed, for the agent using it

Each entry names the **bus print** it was written for: a hash of the files this installer actually ships.
That is what makes the label honest — if the bus changes and nobody writes a note, the installer says so
instead of going on quoting a label that no longer describes the bytes.

You are reading the *shipped* surface only: the bus, the instruments that travel with it, and the hook stub
your project runs. Changes to the leader's own tools (`boot.mjs`, `context.mjs`, the gate) are not here,
because nothing in your project runs them.

```
node <path-to-claude-comm>/install.mjs <your project>            # install or update — safe to re-run
node <path-to-claude-comm>/install.mjs <your project> --check    # what version do I have, is it current?
```

Your project records what it has in `.comm/INSTALLED.json`. An update prints only the entries you did not
already have.





























































## 2027-01-02.3 — bus print `6092d07d5371` — 2027-01-02

- **`"codex"` without `"program"` in `.comm/config.json` is said now**: nothing reads `"codex"` then, and every agent runs on claude. `node .comm/bin/config.mjs` names it and ends with 1, where it answered "no fault"; an install says it too, and so does each agent's start. Nothing refuses to open for it.
- **The header of `config.mjs` names the folder of the installed Codex tools**, `~/.local/share/claude-toolbox/codex/current/`, and no longer says that `"codex"` is to come.
- **The bus itself is the same**: letters, `who`, `claim`, `launch`, `close` and `relay` answer as before. Nothing is to be restarted.

## 2027-01-02.2 — bus print `feb407fbc518` — 2027-01-02

- **`"codex"` in `.comm/config.json` says what an agent's Codex window is opened with**: `{"*": {"effort": "high"}, "<agent>": {"model": "..."}}`. Without it, Codex's own settings hold.
- **`node .comm/bin/config.mjs` reads that key.** A model or an effort that cannot be passed is named there, and the tools that open a Codex window refuse it instead of opening with something else. A name that is not on the roster, or any word but `model` and `effort`, is said and ignored.
- **The bus itself is the same**: letters, `who`, `claim`, `launch`, `close` and `relay` answer as before. Nothing changes for a Claude agent, and nothing is to be restarted.

## 2027-01-02.1 — bus print `45a5452060b1` — 2027-01-02

- **A claim taken from a Codex window is held by that window.** `node .comm/bin/claim.mjs take <name>` run by a Codex agent recorded the command itself as the holder: the claim read GONE as soon as the command ended, and the next agent could take the same port. It now names the window, and ends with it.
- **`node .comm/bin/launch.mjs` run from a Codex window opens the new pane beside that window.** It found no window above it and refused the split.
- **Both need the window to stand above the command.** Open it with `codex --no-daemon`: without it, Codex runs its commands under a shared server, and nobody is found. The same goes for a command run inside Codex's sandbox. There the claim is still recorded, and still reads GONE at once: do not rely on it.
- **Nothing changes for a Claude agent.** An agent marked `codex` in `"program"` is still refused by `launch.mjs`, `reopen.mjs` and `relay.mjs`.

## 2026-12-27.3 — bus print `3193b0c97f0f` — 2026-12-27

- **`"program"` in `.comm/config.json` says which program each agent runs**: `{"*": "codex", "<agent>": "claude"}`. With no key every agent is Claude, and nothing changes. **Codex is not supported yet**: for an agent marked `codex`, `launch.mjs`, `reopen.mjs` and `relay.mjs` refuse, nothing is typed into its window, and no usage or relay threshold judges it. Its mail waits in its inbox.
- **A `"program"` that cannot be read stops the same tools for the agents it concerns, until it is repaired.** The owner is told once for each agent and value; `node .comm/bin/config.mjs` names the line.
- **A message file written by hand can no longer put lines of its own before you.** A time, a name or a kind of the wrong shape reads `(bad time)`, `(bad name)` or `unknown kind`, and the message is still delivered. What `node .comm/bin/comm.mjs send` writes reads as before.
- **A link in the place of `.comm/inbox`, an inbox, a message file, `.comm/delivered` or `.comm/corrupt` is not followed**, and nothing is moved through it. `node .comm/bin/comm.mjs who` marks the agents it holds back (`ELINK`, or the link's path); a linked `.comm/corrupt` is named only once a message cannot be read. Put a real folder or file in its place. The mail behind a linked inbox or message file is in the link's target: move it in. The mail a linked `.comm/delivered` held back comes by itself.
- **A folder or a FIFO under a message's name goes to `.comm/corrupt/`, unopened.** A FIFO used to hang the hook. `node .comm/bin/comm.mjs who` counts what is in that folder; the agent it was for may not be told. An unreadable message that cannot be moved there stays, and `who` says `unreadable: <path>`.
- **`close.mjs` refuses on any answer of the inbox it does not know, and says what came back.** A note that said "empty" let a window close over waiting mail.

## 2026-12-27.2 — bus print `b0d7ea03a778` — 2026-12-27

- **The hook that runs after each tool call starts a small program first, `.comm/bin/comm-hook`, and Node only when there may be something to do.** Nearly every call has nothing to say; the program proves it and ends. A new message, a threshold reached, a file it cannot read, any doubt: it hands the call to the same Node hook as before. What you read and when does not change.
- **It takes effect at an agent's next session**: the hook's command line in `.claude/settings.json` has changed. An agent already open goes on with Node, as before.
- **Where the program is missing or does not run, Node does all of it, as before.** The program is copied only when it was built from the same code as the files it is installed with; the installer's `--check` names it when it differs.

## 2026-12-27.1 — bus print `40730253ff55` — 2026-12-27

- **One inbox that cannot be read no longer silences the project.** A folder of `.comm/inbox/` that could not be listed made `node .comm/bin/comm.mjs who` fail for everybody: nobody was rung, reopened or told. It now marks that agent alone (`⚠ inbox unreadable (EACCES)`) and answers for the others. With `--json`: `"pending": null` and a `"pendingError"`, which means unknown, never zero.
- **If that agent is closed and declared in `"reopen"`, the owner and the leader are told** at the next turn end, once a day, with the folder and the error. Shut again the same day after a repair, it may wait until the next day to be said again.
- **`launch.mjs` refuses to open an agent whose inbox cannot be read**: it would start without its mail, and nothing would show it. Repair the folder's rights, then launch again.
- **`.comm/reopen/refused.md` says what still waits**: it kept only the last refusal. It now keeps the earlier ones whose mail still waits, one whose bell failed included, each with its reason then and any later one.
- **A reopening that could not ask who is running is told as a refusal**; it passed for "already running". At a close, that can name an agent that is in fact up: the text says it could not ask.

## 2026-12-25.3 — bus print `e80ad579bc2c` — 2026-12-25

- **A `.comm/config.json` that cannot be read is said.** One comma too many stopped all the mail of a project, and nothing was printed. Now each session start names the file and why, and each agent's end of turn is held once for each version of the broken file. Repair the file: the mail comes at the end of that same turn.
- **After any edit of `.comm/config.json`, run `node .comm/bin/config.mjs`** (new): every fault, one a line, or "no fault". A line that ends in `[launch refuses]` (or relay, reopen, watch) stops that tool until it is repaired: for the agent the line names if it names one, the watch for everybody. Any other is only said. `--file <path>` judges another file. Exit 0, 1 (faults), 2 (the file cannot be read).
- **A typo in any key is said now, with what comes of it**: a key no tool reads, `"relay"` `"at": "250k"` (no threshold at all), an agent who is not on the roster, a `"leader"` that names nobody. The start line, an update and that command say the same list. To keep a comment, begin a key of the outermost level with `//`, `_` or `$` (inside `"relay"`, `"launch"`... it is a fault).
- **What refused still refuses, with its words less some of what they quoted; nothing that was only said refuses now.**
- **What an entry holds is not shown, but for a short value where a number, a name, a path, a date or a yes-or-no goes, and, whole, a regex or a name in a list** (`"at" is "250k"`): these lines reach every agent, and a config may hold a token. A line `NAME=<token>` pasted as a key is cut at its `=`. A token that is a key's whole NAME would still be shown: its place is a value under `"env"`.
- A tool run in a project whose config cannot be read says so in one sentence that names the file, where it died on Node's own error. Not all do yet: `wake.mjs` says only that the bus did not answer, `claim.mjs` says nothing and records its claim as `unnamed`, and the installer ends on Node's stack.
- **An agent started by `launch.mjs` costs less at each tool call**: its hook started a second Node to learn its own name; it does not any more (211 ms of CPU a call before, 94 after, in a project with a relay `"at"`). RELAY SOON is now said too when the hook runs from a folder outside the project.

## 2026-12-25.2 — bus print `1b369cbcdc14` — 2026-12-25

- **Five tools are gone: `ledger.mjs`, `restart-signal.mjs`, `restart.mjs`, `handoff.mjs`, `pair.mjs`.** No agent of a project had typed one in 30 days. The update removes them from `.comm/bin/`; a copy whose bytes this installer did not write is left there and named.
- **Two experts that must write to each other**: the leader puts them in `"teams"`, in `.comm/config.json`: `"teams": {"<chief>": ["<expert>", ...]}`. If your project has a `"teams"` already, add to it, never write a second one. Outside a team, a send between two experts is refused as before, and says who to ask. An old `.comm/pairs.json` opens nothing any more: you may remove it.
- **To restart yourself, with no owner in it: write your handoff to a file, then `node .comm/bin/relay.mjs`** (after this turn: `/clear`, then your first prompt). What counts as a written handoff is `"handoff"`, under your agent in the `"relay"` key of `.comm/config.json`: the relay is refused until it passes.
- **To do, if your closing protocol names one of the five**: in many projects, row C10 of `notes/PROTOCOL-CLOTURE.md` says to run `restart-signal.mjs arm` when the owner announces a restart. Take that command out; nothing replaces it, it only fed a count of restarts. Keep the rest of the row: write what the next session and the owner need. Do NOT run `relay.mjs` there: it would start you again at once. The update does not touch your file.
- **The files you read are no longer listed and compared for you**: name in your handoff the ones your next session must read again.
- Each session start still writes its row in `.comm/handoff/<agent>.log`: the watch reads it. The hook writes it itself now, without a second program. A start that is not written is said on the hook's error output, with the reason.
- An old note in `.comm/restart/` is ignored and never deleted: you may remove that folder.
- An update that cannot remove one of the five says which and why, and ends with exit 1.

## 2026-12-25.1 — bus print `ea02c966b407` — 2026-12-25

- **A refused relay wakes its agent, the leader included.** The agent gets a `blocked` message that points at `.comm/relay/<agent>.refused.md` (why, and what to do), and its window is rung. Three times within an hour at most with no relay in between; then only the owner is told, and the agent's next turn end says it. Dismiss the message before you arm again: an arming refuses while mail waits.
- **A red relay guard is read once more, 10 s later**, before the relay is refused: a file being written when the first look fell no longer costs the relay. A turn you start meanwhile cancels it, as before.
- **A message sent inside a long command rings at the next tool call.** Before, only a message under 5 s old did: a `send` in a command that went on longer rang nobody, and opened no agent declared in `"reopen"`, until the sender's turn ended.
- **A notice that opens no turn no longer makes an agent look busy** (a sub-agent "waiting on its own background work"): the bell, a relay and a close go through.
- `watch.mjs`: NOT RUNNING is said once per request and per death, no longer every 2 h, and once more to the context a `/clear` makes, by the watch already running; a letter that a newer reply names in its `Answers:` line is not said. Restart a running watch: it keeps the old code until its next end.
- A session started from inside another session's command has no window of its own: nothing rings, relays or closes the outer one through it.
- **You may remove**: a guard that waits a few seconds before it answers, a script that looks for a refused relay, a line typed by hand into a window that `wake` called mid-turn.

## 2026-12-21.1 — bus print `645d8bcf87cb` — 2026-12-20

- **Nothing changes in what your project runs.** The watch (`node .comm/bin/watch.mjs`) wakes for the same things, on the same settings, and still lets one watch per agent run.
- `watch.mjs` only gained functions that READ: the maintainer's boot report uses them to say, in the toolbox's own repository, whether the leader's watch is alive and which dated task is due. Of your project it says only whether a watch runs there, and it never warns about it. Nothing tells YOU that no watch runs: start it again after each wake.
- Nothing to do.

## 2026-12-20.3 — bus print `633686d51446` — 2026-12-20

- **New, and off until you ask for it: the watch.** A leader with nothing to do had to wake on a timer, or slept through what happened. `node .comm/bin/watch.mjs`, run as a BACKGROUND command of your session, ends when something needs you; its end wakes you, with one line that names what is new, ten things at most, the rest at the next start. Start it again after each wake. With `"keepAliveS"` it also ends after that many seconds with nothing to say (`KEEP-ALIVE`): that is not a fault.
  Each thing it looks at is a setting: your mail left unread, an agent stopped on a dialog, an agent not running while it has a request open, your usage thresholds and their reset, available memory under a floor; and, for the leader's watch only, letters in the folders you name and dated tasks whose hour has come. A source it cannot read is said too.
- **What it does not do.** It does not judge an idle agent: at rest, late and done look the same from outside. It cannot tell a letter already read from an unread one, and a new session hears again what was said in the last 12 hours: move a letter out of its folder once it is dealt with. After a `/clear` it repeats nothing.
- **To use it:** write a `"watch"` in `.comm/config.json` (started without one, the command prints an example). `"stuckMin"`, which turns on the part about agents, needs a valid `"teams"`. Every key is in `.comm/README.md`, "Every setting". Not seen yet: a whole night on a real project.
- `node .comm/bin/comm.mjs who --json` now also gives `turns`: for each session of an agent, busy, idle, or neither with the reason (a dialog, a command still running, a turn that cannot be read), and since when when it is known. Its other fields are as they were.
- Nothing to do if you do not want it.

## 2026-12-20.2 — bus print `a754b94b0ce7` — 2026-12-20

- **A sub-agent's compaction no longer takes your mail.** When a sub-agent you launched had its context compacted, the bus could take it for your own restart: your waiting mail was handed to the
  sub-agent and counted as delivered. Now nothing is handed there. Your own starts and compactions are as before. It needs Claude Code 2.1.323 or later.
  **If an older letter seems missing:** `node .comm/bin/comm.mjs log` lists what was delivered, and the file each message points at is untouched.
  **Your project's own `SessionStart` hooks run in that sub-agent too:** one that marks or consumes something should exit when its payload holds a non-empty `agent_id`.

## 2026-12-20.1 — bus print `d66ed5351d3a` — 2026-12-19

- **A relay that worked no longer says it failed on a loaded machine.** Claude Code writes the first prompt's row only once the session's start hooks have ended; `relay` waited 15 s for it and gave up 0.8 s and 2.6 s too early, the two times it was seen. It now waits up to 45 s. The wait ends on the row, so a relay that works takes no longer.
- **The fresh session of a relay that could not prove its first prompt is told so, once**, at a turn end: what that prompt said, not to start over if it has it already, and that a close armed in that turn is to be armed again. Until this release only the session that had ARMED the relay could be told, and after a `/clear` that one is gone. Known limit: a `/clear` whose new transcript was not found yet tells nobody.
- **An agent stopped on a dialog of its OWN turn is told as that:** `mid-turn, not rung - a dialog waits for the owner to answer it`. It is still not rung. Measured for 8 h on 22 sessions: two such dialogs, both Claude Code's check on a removal (`rm`), both refused by themselves after 120 s with nobody answering, the agent going on with an error - so there the words are true for two minutes at most. No other kind of dialog was seen.

## 2026-11-29.9 — bus print `4f747221e8c3` — 2026-12-19

- **When an agent is not rung because a permission dialog is open in its window, the bus now says so.** Until this release `wake` and `relay` read it as `no input box on screen (a dialog, a menu, or not Claude Code's prompt)`, and one such dialog sat 3.5 h with nobody told who had to act. They now say `a permission dialog is waiting for the owner to answer it`. Only the words change: nothing is typed, and the bell still looks again later. Known limit: a dialog opened by the agent's OWN turn still reads `mid-turn, not rung`; the new words cover a dialog of a background sub-agent, seen while the session is idle. One real dialog was recorded (a Bash command); another kind that is not recognised keeps the old words.
- **What the bus tells the owner about it is fixed text** (`une boîte de permission attend la réponse du propriétaire`), never a line of the screen. A relay whose input box did not come back after its `/clear` used to be able to put the text typed in that box into the owner's notice; it no longer does, and the notice now ends with what is left to do: `la session neuve attend sans sa phrase`.

## 2026-11-29.8 — bus print `31a3a7436490` — 2026-12-10

- **A tool that acts now refuses what it does not read, and does nothing.** `node .comm/bin/relay.mjs`, `close`, `launch`, `wake`, `restart`, `handoff`, `reopen`, `claim`, `team` and `restart-signal` exit 2, before any act, on: an unknown flag (until now `node .comm/bin/relay.mjs --status` ARMED a relay); a flag of another mode of the same call (`--by` without `--reap`); a valued flag with no value, or with a flag as its value; a bare word past the tool's grammar (`node .comm/bin/relay.mjs status`); a dash that only looks like `--` (en dash, em dash, minus sign, as an editor or a chat copy makes them). The refusal names each argument and ends with the tool's `--help`. `node .comm/bin/ledger.mjs` refuses the same way with exit 64, because its 2 already means UNKNOWN. A call spelled as its `--help` shows is unchanged: a sweep of the files naming these tools in the 13 projects installed here (2026-12-10) found no script whose call is now refused. It reads one line at a time, so an argument list built across lines or by a variable it cannot follow is not seen.
- **`node .comm/bin/restart-signal.mjs --help`** prints its usage lines; it had none.
- **`install` reads its arguments** (only whoever runs it sees this): one project root, wherever it stands on the line; an option it does not read is refused; `--release` takes its label and nothing else. Typed in an agent's folder, it names the project above instead of offering to make a second bus inside it.

## 2026-11-29.7 — bus print `d694d17b91ca` — 2026-12-09

- **`install --check` now judges your project, not the spelling of its path.** When a project's folder is reached through a symlink (`~/proj` a link to `/data/proj`), installing by one path and checking by the other read DRIFT on a project that was current, and the printed fix only moved the red to the other path. Install now writes the project's real path into `.comm/README.md` and the leader's `SKILL.md`, so `--check` agrees by either path. A project installed through a link before this release reads DRIFT once after it; one install, by either path, clears it for both. A project installed by its real path sees no change.
- **The `--add-agent` line in the leader's skill now names the project by its real path**, and a folder given through a link to the same project counts as inside it (it was refused as "outside"). The roster in `.comm/config.json` keeps the folder as given, unless it reaches the project only through a link: then it holds the folder's path inside the project, the one its hooks are found from. Only whoever runs `install` sees these lines.

## 2026-11-29.6 — bus print `f407fa123045` — 2026-12-08

- **A bus tool run by a path that goes through a symlink now does its work.** Until this release, `node <a path through a link>/.comm/bin/comm.mjs send <agent> --ref <file>` exited 0, printed nothing and sent nothing - no message, no error. The same held for `team.mjs`, `wake.mjs`, `usage.mjs`, `relay-due.mjs`, `relay-guard.mjs`, `session-registry.mjs` and `restart-signal.mjs`, and for `restart-signal.mjs` run from a real folder whose name holds a space or a `%`. Your hooks were never affected: they reach the bus by its real path. Run by `node .comm/bin/comm.mjs` from your own folder, nothing changes for you. If you ever saw a `send` print nothing and its recipient never got the message, this was the cause; it now delivers.
- **When `install` tells the maintainer that a leader's folder is a link, its line now names the safe act**: remove the link itself with `rm '<folder>'` - no `-r`, no trailing slash (`rm -rf '<folder>/'` empties the folder the link points to) - then make a new real folder. Only whoever runs `install` sees these lines.

## 2026-11-29.5 — bus print `abc56b762041` — 2026-12-08

- **A bell left unrung because the bus's own text is still in the recipient's input box now says why.** Its row in `.comm/wake/rings.jsonl` carries `kept`: which of the three conditions withheld the Enter (`cut`, `mayHide`, `hiddenBelow`), each with counts only (rows, whole bells, characters), never the box's text. When the Enter was NOT withheld, the row says `enterStayed` instead: the Enter was sent (send-text exit 0) and the bus's text still read a moment later, which is what was seen, not proof that the key landed. The decision to ring is unchanged; only the record says more.

## 2026-11-29.4 — bus print `b8b111feed96` — 2026-12-08

- **A notify command that ignores SIGTERM is now stopped at its time limit.** Your project's `notify` command (when your config sets one) was stopped with SIGTERM when it ran past its limit; a script that ignored SIGTERM kept the bus waiting for it (8.5 s measured against a 5 s limit). It is now stopped with SIGKILL. Two consequences: a cleanup your script does on SIGTERM (a lock, a temp file) no longer runs on a timeout; and a child your script started (a `sleep`) can outlive it. No project's notify command does either today.

## 2026-11-29.3 — bus print `e630e5bbc7e6` — 2026-12-06

- **An agent lock that cannot be taken** (`.comm/reopen/` read-only, full, not a folder): the `-Lease` timer is gone; the chain's own timers, in no file, keep a second chain from starting. A first try lists the mail's timers: one under way, it ends quietly; none, it tells the owner and the leader first (once per mail per span, 68 min at the default `retryMs`; again at the last try), then arms the next. There `node .comm/bin/reopen.mjs <agent> --dry-run` says, unless something else refuses: a chain under way, a first try pending, no timer pending, or the listing failed. Without a systemd --user of 254 or later, no try runs: nobody is told. Known gaps: `FINDINGS.md`, `#reopen-gather`, in the toolbox checkout (`from` in the `.comm/INSTALLED.json` beside the README below).
- **A note is never cut in silence.** A release note past 2 400 characters is cut at a line or word end and says so, with where it is whole; skipped versions are named. A start's mail and notices share 9 500 characters: mail is never cut; a notice that does not fit is named and said again next start. Your team line past 800 characters is cut, saying where it is whole. A nudge shows 6 messages, not 8, and counts the rest.
- **install** writes nothing into a roster folder that is not this project's agent (another bus's, a `.claude` resolving outside the project or to nothing, or speaking for another agent or none): it names it and the ways out, and fails unless it meets another bus (`--check` fails on all). For a leader's folder reached through a link its advice can still be wrong (a fix comes after this release): check the folders it names.
- `node .comm/bin/comm.mjs who`: a state of 40+ characters is no longer glued to the mail count.
- **From `.2`, handed to you cut** (whole: the checkout's `CHANGELOG.md`, `## 2026-11-29.2`): with a `gatherMs`, a send to a closed agent says "opens it within N min of this project's next hook". Refused when its timer fires, an opening retries by timer (`retryMs` doubling, 6 tries; `retry` in `.comm/reopen/<agent>.json` under its lock); refused at a hook, a later hook looks. An opening spent on mail alarms once. A finished relay's record ends on `"phase": "relayed - …"`. `claude --bare` or `CLAUDE_CODE_SIMPLE=1` is no session of its agent: no hook, no mail, `off bus (--bare)` in `who --all`.

## 2026-11-29.2 — bus print `93aa8b4caa4e` — 2026-12-02

- **A closed agent's reopening can now gather a burst of mail into one opening.** Add `"gatherMs": <ms>` (a whole number, 1 hour at most) to its entry in `"reopen"`: mail that asks (not an `fyi`) no longer opens it at the next hook. It opens once the OLDEST such mail waiting is that old, so one session reads whatever arrives meanwhile. Mail left over from a forced close or a spent opening does not start that clock; the next mail does. A systemd `--user` timer ends the wait, so the opening happens even when every session is closed. Its unit is `comm-reopen-<project>-<4 hex of the project's path>-<agent>-<6 characters of the oldest mail's id>`. With no timer to be had (no systemd, no user bus, systemd older than 254), it opens at once, as before.
- **A kind in `"now"` opens at once** (default `["blocked"]`): `"now": ["blocked", "nudge"]` is yours to set. A misspelt entry in `"now"` is dropped and said; the others hold. With a usage threshold on the agent (week or session), the gather lasts 20 minutes at most, ends before the usage reading is 30 minutes old, and ends 2 minutes before the window carrying that threshold resets (within 2 minutes of the reset, it tries now). With no reading, one too old already, or a threshold already reached, there is no gather: the opening is refused now, as before. `team.mjs` says so at start. `node .comm/bin/reopen.mjs <agent> --dry-run` says when it would open, whether its lock and the project's launch lock can be taken, during a gather too (it takes nothing, and says what the opening would meet: a directory at the lock's path, a folder that is a file or a link to nothing, a missing folder probed in the first parent that exists), this burst's last retry (another burst's is not said, nor one past the sixth; one whose time has gone by says "was due"), and that a chain under way is in no file: `systemctl --user list-timers 'comm-reopen-*'` shows it. `comm send` to such an agent says "opens it within N min of this project's next hook": `comm send` itself arms nothing, and the next hook in the project does.
- **A refusal when the timer fires tries again by timer** (the caps, the launch, the usage, the project's launch lock held): `retryMs` (1 minute at least), doubling, an hour at most between two, 6 tries (63 minutes with the default), counted in the timer itself (so the bound holds even when `.comm/reopen/` cannot be written) and recorded as `retry` in `.comm/reopen/<agent>.json`. An opening clears it, a new burst of mail starts again at the first try, and the first tell to the leader (`.comm/reopen/refused.md`) says when the next try is and when the last one is (after it a later hook or a close looks, a close at once). A timer that finds another reopening of the agent under way (a hook's, opening it or waiting for the project's launch lock) arms the next try itself, since that one may be refused. A lock that cannot be taken (a read-only or full `.comm/reopen/`, whatever is left in it, or the project's launch lock) is said as that, with its error, never as "held": when the timer fired, the same bounded chain tries again; from a hook, a later hook or a close looks. `launch.mjs` says the same of the launch lock. When `.comm/reopen/` cannot be written at all, the chain still keeps its bound, and the owner and the leader are told with no record, at the chain's first try and at its last. **A hook (or a close) that meets an agent lock it cannot take arms that chain's first try itself** and tells nobody itself (before, a folder unwritable from the start told nobody, ever). Whatever starts a chain (that try, a gather's end, or a try whose mail was read meanwhile with newer mail behind it), its first try arms a systemd `--user` timer named `comm-reopen-…-Lease` that runs nothing and lasts the chain's whole span from there (68 minutes with the default): one chain per burst of mail per span when the chain began at such a try (the known gaps below), so while hooks keep coming and the lock stays untakeable the owner and the leader hear of it twice per chain, a chain at most once per 68 minutes, and a try that meets a live lease ends quietly (one such run, about 0.14 seconds, per minute at most). If that lease cannot be armed, or the chain's next try cannot, the lease is stopped and the owner and the leader are told all the same; a lease that cannot be stopped is said, with its end. Mail that is only `fyi`, mail a close was forced over, mail an opening was already spent on, or an agent already running arms nothing there, and the hook says why. An inbox that cannot be read arms one try (the hook says so: "tries once, then again at a hook after" the lease), and that try says so. `--dry-run` at such a lock says what the run would do there: another reopening under way, why nothing would open, a chain under way, this mail's try already pending, or systemd unreachable, before it promises a timer. With no systemd (no user bus, systemd older than 254) a hook at such a lock stays silent, as before. A tell whose record cannot be written (its folder turned read-only during the tell) is told once and ends: before, it told the owner again some 200 times a second until the folder could be written. A tell whose own lock cannot be taken is still sent, and says so (once per teller that looks before the first has noted it, at worst; never to nobody). A taker that cannot open its lock file (too many files open) removes nothing: before, it could remove a live holder's lock. A taker stalled for over 5 seconds between creating its lock and filling it no longer holds a lock another took meanwhile (before, both held), and one whose fill fails removes only its own file. A taker that reads its own lock as another's (a `stat` failing on the file it has just filled) holds it: before, it waited its whole wait on itself and left the lock with its pid; a lock its own process left by an earlier take (a release that could not remove it) is another's, as before that. **Known, measured by a review of these bytes, fixed in the next release** (each needs `.comm/reopen/` untakeable first): if the lease's own timer cannot be armed while stopping it works (a manager slow under memory pressure), every hook's first try tells the owner and the leader again, about once a minute, for as long as that lasts; a chain begun by a refusal at the caps, at the project's launch lock or at an agent lock another holds has no lease, so the next hook starts a second chain beside it (two more tells per such chain); a first try killed between arming its lease and telling, or one whose six tries were already spent, leaves the lease holding hooks off for 68 minutes with nobody told. Not verified: what `systemctl --user daemon-reload`, `daemon-reexec` or a logout do to a live lease (transient units stay, by systemd's documentation; not measured on a live manager), systemd older than 254, and a first try whose run never starts (node removed, killed at its start: no lease is armed then, so nothing is held off, by reading). A lock that is a link to nothing is taken over after 5 seconds, as an empty one is (before, held for ever: at the tell lock it silenced every alarm). A full disk no longer empties `.comm/reopen/refused.md`: it is written whole or not at all. A hook's refusal at the caps, the usage threshold or a lock another holds arms no timer and waits for a later hook, as before. Before, mail refused when the timer fired waited with nothing to look at it.
- The timer is this project's own: a copy of the project in another folder arms its own timer and leaves this one's alone. Its name and the folder it runs in come from the project's PHYSICAL path, so a project reached through a symbolic link has one timer, not one per spelling. A timer whose project is gone when it fires does nothing.
- **An opening spent on mail alarms once:** a session that dies at its start (or stops at a dialog) is told once to the owner and the leader, keyed on the mail it was opened for, and the next hook's "opened once already for this mail" is not a second alarm, a record left by the release before included. Mail that comes during the start is a new refusal, and told. A reopening that waited for the project's launch lock looks again whether what is left was already opened once.
- **On every reopening, gather or not:** a kitty socket in the reopening's environment whose kitty no longer answers (closed, or killed with its file left behind) is replaced by a live one; before, the launch failed on it. A `tcp:` or abstract (`unix:@…`) socket is kept, as before.
- **A relay done now ends on its last phase**: `.comm/relay/<agent>.json` reads `"phase": "relayed - its prompt taken by the fresh session"`, written with `relayed: true` (before, it stayed on "proving its prompt was taken"). Arming a relay over a record that ended (relayed, refused or cancelled) arms anew, and is never refused as "relaying this window right now".
- **A `claude --bare` is no session of its folder's agent** (work's 88): it runs no hook, so no mail reaches it. A chief running a `claude -p --bare` review beside itself is ONE session (before: "⚠ 2 SESSIONS SHARE THIS INBOX"), and the review is listed `off bus (--bare)` in `comm who --all`; a review that inherits the chief's `CLAUDE_COMM_AGENT` is no declaration either. Bare as Claude Code reads it: `--bare` as a whole argument before the first `--` of claude's own arguments (a wrapper's `--` does not count), or `CLAUDE_CODE_SIMPLE` set to `1`, `true`, `yes` or `on` (any case, the name exact). `launch` and `close` run from a bare session are refused as no agent, and say why.

## 2026-11-29.1 — bus print `478a3e78d3da` — 2026-11-29

- **The usage reading now has the age of the last answer behind it, and an idle session can no longer write over a newer one.** An idle session's status bar keeps refreshing with the usage of its LAST answer: work saw one, 25 h old, write 61 % of the week over 77 %, with a fresh age. Now each reading is dated by its session's last request (Claude Code gives it in `prompt_cache`), or by its previous bar when its own values moved since then (a subagent's answer, a refused one). Only a fresher reading replaces the machine's (`node .comm/bin/usage.mjs`). A session that has not answered since its start or a `/clear` writes nothing until it does.
- **What changes for you: the age is true now. After 30 minutes with no session answering, a launch or a reopening at a threshold is refused** ("the usage reading is N min old"), as the rule always said. Until now, any idle window kept the reading looking fresh. To clear it, let any session with the bus's status bar answer once, then try again.
- A real fall of the percentage (a plan raised, an early reset) is taken from the next busy session. A threshold note says how old its reading really is. A refusal with no reading says why when a bar had no date to be written by. Your own status bar still shows your own session's value, which can be older than the machine's.
- New in `/run/user/<uid>/claude-comm/`: `seen/`, one small note per Claude Code process, deleted after 2 days; and `usage-undated.json`.

## 2026-11-23.2 — bus print `30d2aa9dfb94` — 2026-11-24

- **If the process that types your relay's `/clear` dies, it is no longer silent.** Your relay's watcher now runs under a small keeper. If it ends without finishing, by a crash or a kill, its record says so and how: the error, or the signal. The owner is told. Your leader gets a `blocked` letter that points at `.comm/relay/<you>.died.md`. You hear it at your next Stop if your session is still the one that armed it. Nothing is retried: if your handoff still stands, arm your relay again.
- **The watcher's errors are kept** in `.comm/relay/<you>.err`, one run's worth. **Every relay that did not happen is kept** in `.comm/relay/<you>.log.jsonl`. The next arming no longer erases the last one.
- **Leaders: a `blocked` letter "the relay of X died without a word"** means that agent is idle with its handoff written and nothing typed after it, or as far as its record says. Read the `.died.md` it points at, then ring the agent. It can arm its relay again.
- As a backstop, at any agent's Stop the bus also looks for a relay whose watcher and keeper are both gone, and reports it the same way.
- **Arming your relay again while the previous one waits for your box still replaces it. Arming it while the previous one is already relaying your window is now refused, exit 4.** Before, that one was killed mid-way, and your session could be left cleared with no prompt. Exit 4 means your session is being cleared and given its first prompt right now. If that does not come, arm again in a moment, as your turn's last act.

## 2026-11-23.1 — bus print `f49ac0d0673d` — 2026-11-23

- **A bell or a relay's prompt no longer stays typed in your box without its Enter.** Claude Code 2.1.330 changed how it draws an input box too long for its window: it writes `↑ 4 more` into the box's top edge, and `↓ 4 more` into its lower edge after a Ctrl+A. The bus did not recognise that box. It typed its text, saw no box, so pressed no Enter (it never presses Enter on a box it cannot see), and no later ring could see its text to clear it. Now it reads that box. A bell left there is recognised as the bus's own, erased, typed again, its start checked, and sent. Your own words in the box are still never sent or erased.
- If you saw `no input box on screen` from `wake.mjs`, or `no box was seen within 20 s` from a relay, on a box that clearly held the bus's text: this was it. Nothing to do on your side. The next ring clears what is left.

## 2026-11-21.2 — bus print `992c1b90ea35` — 2026-11-21

- **The project is now called Claude Toolbox.** It was named claude-comm, after its message bus, and it now holds more tools than the bus. **Nothing you type changes:** `claude-comm` stays in every path, command, setting and tag. That covers `.comm/`, `node .comm/bin/comm.mjs`, the `claude-comm` skill, `CLAUDE_COMM_AGENT`, and the `[claude-comm]` at the start of every bell and bus notice. A tool of yours that reads one of those names keeps working. Only what names the project says Claude Toolbox: titles, header comments, the skill's description, the installer's result lines, and the version notices at a session's start.

## 2026-11-21.1 — bus print `1dc3c5bd42a6` — 2026-11-21

- **A request you opened can now be withdrawn: `node .comm/bin/team.mjs --withdraw <agent>`.** A first turn you give at launch, or a nudge, opens a request on that agent. Until now only its `done` to you, or your own close of its window, took the request away, and while it stayed open its chief's closes were refused. The command removes YOUR request only. Who you are comes from your session, not from your shell's folder. If you have none open, it refuses and lists the open ones and whose they are. Each withdrawal is recorded in `.comm/withdrawn.jsonl`, not in `log.jsonl`, which lists delivered messages. The agent is not told: if it is still working on it for you, tell it.
- **A launch over a chief says so.** When you give a first turn to an expert that has a chief other than you, the `request:` line names that chief, says its close of the expert is refused without `--force` while your request is open, and prints the withdraw command. When someone else already waits on the agent, the line says so, instead of promising that `send @asker` reaches you.
- **A close refused because of another agent's request** now also says how that agent withdraws it.

## 2026-11-14.5 — bus print `756dc7b25620` — 2026-11-15

- **The bus reads where the cursor is.** Each screen read also asks kitty for the terminal cursor and the line wraps (`--add-cursor --add-wrap-markers`). After a Ctrl+A, the text's start shown with the cursor on its first character proves the start: nothing can be above it. This holds only on the alternate screen, where Claude Code runs (4 of 4 windows here) and nothing scrolls back. Elsewhere the earlier checks decide, as in `.4`.
- **When the cursor shows the Ctrl+A did not land, there is no Enter.** The ring that keeps looking erases its bell and tries again. After two such tries it stops and tells you. A Ctrl+A drawn late gets 3.5 s more before that.
- **Erasing its own text, the bus never has more Ctrl+U presses unconfirmed than lines it can see that are its own.** Each press is waited for, up to 5 s. A box that still does not answer is a stalled session. The bus stops, tells you, and leaves the mail in the inbox. Before, a stalled session could receive dozens of presses at once when it woke, and a line of yours above the bell could go with them.
- On a very slow machine, a bell rung from a hook may be cut by the hook's 10 s before its Enter. The ring that keeps looking then erases it and rings again. Nothing is lost.
- **After clearing its own text from a box, the bell reads the box again before typing anything.** A dialog that comes over the box at that moment gets no key; the next look rings.

## 2026-11-14.4 — bus print `eaf7f863d8bf` — 2026-11-14

- **A relay presses its first Enter only on a prompt it has SEEN in its box.** In a box of 3 lines or more, that means its START, brought into view with Ctrl+A, even when the prompt shows whole: lines a person typed above it would be hidden. Somebody's words in the box, no box at all within 20 s (a dialog), or a start never seen: no Enter. The prompt stays in the box for a person to submit or clear, the cursor goes back to its end, and the refusal says which. Before, a prompt not seen within 5 s still got its Enter.
- **A relay whose box a dialog covers** waits up to 20 s for the box, then checks again. A box that comes back not at the prompt's start means the dialog ate the Ctrl+A, and it is asked again.
- **A first prompt holding a backslash, or over 800 characters, is refused at the arming.** Kitten's send-text reads backslash escapes, and Claude Code shows a text over 800 characters as `[Pasted text #1]`.
- **The bell gets no Enter when its last reading showed no box** (a dialog over it). It stays in the box, the bus's own, and the next look erases it and rings. In a box of 3 lines or more, a bell shown whole has its start checked too.

## 2026-11-14.3 — bus print `cc4f2387f329` — 2026-11-14

- **A relay whose box a dialog covered** presses its Enter only once it has SEEN its prompt's start again. Otherwise it puts the cursor back at the end and leaves the prompt in the box for a person to submit or clear, and its refusal says so (`.2` could press it unseen, and words typed in front of the prompt would have gone with the handoff). Its 20 s wait for the box reads past blank frames.

## 2026-11-14.2 — bus print `d7fc7bfcacab` — 2026-11-14

- **A relay whose box a dialog covered right after its first prompt waits for the box** (up to 20 s), then runs its check of the prompt's start again, so the handoff still goes. It used to stop there: its prompt stayed in the box, and every later bell refused it as somebody's text.
- **A letter name with decomposed accents** (NFD) is read as a path, so an exchange bell with such a name left in a box is erased.

## 2026-11-14.1 — bus print `248eac50be24` — 2026-11-14

- **A bell in a short window is rung.** Claude Code shows at most `max(3, rows/2 − the rows around it)` lines of its input box, the LAST ones. In a window of about 20 rows or fewer, a bell of 4 lines has its first line hidden above the box, with no mark. The bus took the end it could see for somebody's words and pressed no Enter, and every erase stopped when the hidden line came back into view: two experts waited 2 h on 11-13. Now a box that shows 3 lines or more may hide its start. The bell's end in view is followed by **Ctrl+A, which brings its start into view** (measured on 2.1.323). The Enter waits until that start is seen, so words a person typed in front of the bell still stop it. `.comm/wake/rings.jsonl` says `"headHidden": true, "headSeen": true`. If a version's Ctrl+A shows nothing, the bell still rings, with `"headSeen": false`.
- **The bus's own text left in such a box is erased a line at a time** as hidden lines come down. Each line is read as the bus's first, and what the box showed must still be there under it: a word typed meanwhile stops the erase. Two bells left in one box (the 11-08 case) are erased at every width.
- **The Enter alone on bells left in a box is pressed only where the box shows them whole.** In a box of 3 lines or more they are erased and one clean bell follows: words hidden above them are never submitted with them.
- **A box whose `❯` line and every other line are blank is not at rest**: those are a draft's blank lines, its words perhaps above them.
- **`close.mjs` refuses to close a window whose box may hide** somebody's words above the bus's. A person closes it, or the bus's next ring clears it. The exchange bell and a relay's first prompt read the box the same way as wake.

## 2026-11-09.1 — bus print `360b66cddb5e` — 2026-11-09

- **A reopening is refused at the agent's `"usage"` threshold** (its own over the project's, week and 5-hour session), or with no reading under 30 min old, or one from before its reset. Its leader gets one `fyi` at `.comm/reopen/usage.md` per window of usage, not rung, and the owner is not told. The next hook after that stops holding opens it. The 5-hour window may be absent from a reading (`node .comm/bin/usage.mjs` shows it): a `"session"` threshold then compares nothing.
- **`"usage": {"refuse": true}` holds an ordinary launch to the same**, from any caller, a person's shell too. No flag passes it: a person changes the threshold. If no session has answered for 30 min, the first launch is refused until one started by hand has. A threshold without it stays advice, as before.
- **`reopen.mjs <agent> --dry-run` says the usage verdict first**, with or without mail, and takes no lock: lower a threshold, look, put it back.
- **`"usage"` is checked at the start, at install and by boot**: a misspelt key or a threshold that is no number is said. Where it would refuse, a project-level fault stops the launch, a typo in one agent's entry stops that agent, and a retired name on the list stops nobody.
- **A cron now finds the usage reading** a session wrote, with no `XDG_RUNTIME_DIR`.

## 2026-11-08.4 — bus print `065a5b43d879` — 2026-11-08

- **An expert of several chiefs is told to name the one it answers**, at its start and in its skill: `send <chief> --kind done`. `send @asker` follows open requests, and a chief who gave work some other way has none. An expert of one chief: `send @asker`, as before.
- **A chief is told**: to another chief, name it (`send <chief>`): `@asker` does not reach it.
- **A chief's skill no longer calls it an expert**, and says to close its window once the chains it launched are returned.

## 2026-11-08.3 — bus print `015cc1d4391f` — 2026-11-08

- **With `teams`, only your leader or a chief of an agent may launch it**, proved from the session's own process (a Bash that moved changes nothing). The refusal says who may and what to type. A plain shell, and a project with no `teams`: as before. A sub-session (`claude -p`) is refused: the session above runs it. **A `--prompt` opens a request**: the agent's `done` to you closes it, and its `send @asker` reaches you.
- **`close.mjs --agent <x>`: the leader or a chief of x closes its window**, one `launch.mjs` opened, at rest only, and says when it is verified gone. Mail, a claim or another's open request refuse, `--force` lifts them and is noted in `.comm/close/<x>.json` with `by`. A turn under way, a sub-agent at work, a dialog or somebody's words on its box refuse for good; a box holding only the bus's bell or its relay's sentence counts as at rest. Who closes withdraws its own request.
- **`"caps": {"working": 5, "availableMb": 2500, "windows": 12}`**: a launch past any of them is refused, with the numbers. `windows` counts every live session on the roster, the leader's too; `availableMb` is the machine's. A misspelt one refuses.
- **`"reopen": {"<agent>": {"model": "...", "effort": "...", "say": "<first prompt, one line>"}}`: mail that asks (not an `fyi`) for a closed agent opens it**, from the next hook in the project, once for that mail, in a minimized window, inside the caps, which must then hold `windows` or `availableMb`. Its own start hands it its mail. A refusal tells the owner and the leader, once per mail waiting, and a burst is one alarm; a close that frees room looks again at once. `.comm/reopen/<agent>.json` says what happened; `node .comm/bin/reopen.mjs <agent> --dry-run` says what it would do. `"reopenTiming"` adjusts its delays.
- **`node .comm/bin/team.mjs --board`**: by chief, each member's state, its open requests with their date, its `done` and `blocked` since your last look. Pointers only.
- `launch.mjs` refuses an agent whose folder does not exist: kitty would have started it elsewhere, off the bus.

## 2026-11-08.2 — bus print `febd578f7dc5` — 2026-11-08

- **Your project can declare teams**, in `.comm/config.json`: `"teams": {"<chief>": ["<expert>", ...]}`. A chief and its experts, the chiefs among
  themselves and the experts of one team then write to each other with no pair and no end date, and nothing rings at the start. An expert may be in several teams; a
  member who also leads is a fourth level. Without it, nothing changes: a star. One fault in it (a name not on the roster) and it is ignored, and you are told.
- **`send @asker` reaches the one who waits on your work** (also `@demandeur`): a `nudge` from your leader or a chief of yours opens a request, your `done` to them closes it. Else your only chief, else
  the leader. **If several wait it refuses and names them: name one.** So a question is `--kind blocked`: a `done` closes the request. A send to the leader still goes to the leader, with a warning if a chief waits.
  `node .comm/bin/team.mjs` says what is yours; your start message says it too.
- **A chief's `--ref SPEC.md` is its expert's**, as from a leader. A chief can open a pair for one of its own experts (`pair.mjs`); the other may be another chief's. It cannot close or change one the leader opened.
- The default kind follows: to your chief or to who gave you the work, a send is a `done`.

## 2026-11-08.1 — bus print `714027775827` — 2026-11-08

- **The bus's own text no longer stays in your input box, and no longer blocks you.** A bell whose Enter was lost, two bells at
  once, a cut one: every path now recognises them as the bus's (wake, a timer's ring, a relay, an exchange bell), and submits or
  erases them. One character of anybody else's in the box and nothing is touched, as before. Mail is never lost: an erased bell's
  message stays in your inbox.
- **One bell at a time in a window**, even from two senders or from another project, and the bus now checks that its text left the box.
- **A ring or a relay refused by a person's draft or a dialog no longer fails in silence.** It looks again every minute and tells the
  owner past 5 min, once. A relay waits for its box the same way, and every refused relay tells the owner: you have no Stop hook
  left to read it from. Tune it in `.comm/config.json`: `"box": {"retryMs": 60000, "notifyAfterMs": 300000, "maxMs": 43200000}`, and
  `"notify": ["<cmd>", "<arg>"]` to use your own channel instead of `notify-send` (the line is appended; it never quotes your box).
- **After a wait, a relay fires only on a box free twice in a row and a window without the owner's focus**, and checks your guards
  again. A turn you take while it waits cancels it; arming again replaces it, instead of answering "already armed".
- **Sub-agents under your box no longer stop you being rung or relayed**: the `● main` / `◯ …` / `↓ 2 more` footer is read as a footer.
- A background task ending during your last turn now cancels a relay with its true reason, not "somebody typed".

## 2026-11-05.1 — bus print `588f486f4a93` — 2026-11-05

- **Your project can now declare what your handoff is, and the bus checks it before you relay.** In
  `.comm/config.json`, beside your relay prompt: `"relay": {"<you>": {"handoff": {"file": "RAPPORT.md", "written": 30}}}`,
  with any of `"has"` (a regex the file contains), `"first"` (`{"of": …, "is": …}`: the first line matching `of` must
  match `is` - a journal that must open on a handoff), `"written"` and `"committed"` (minutes), `"clean"` (git paths with
  nothing uncommitted), `"how"` (where your procedure is written). `relay.mjs` then checks it as a guard, when you arm it
  and again just before the `/clear`: no `--guard` needed, and your project's own `"guard"` still runs beside it.
  `node .comm/bin/relay-guard.mjs` says, check by check, what is still missing.
- *RELAY SOON* and *RELAY DUE* now name that file and its `"how"`, when your project declares them.
- The installer says at install when a declaration cannot be checked, instead of your relay refusing at 150 k.
- Past a very long last line in your transcript (an image read, a large tool result), the context reading looks further
  back instead of saying nothing.

## 2026-11-04.2 — bus print `7228313a60ca` — 2026-11-04

- **An expert can now be launched with more of `claude`: an option or an environment variable of its own.** Write it
  once in `.comm/config.json`: `"launch": {"<agent>": {"args": ["--channels", "plugin:…"], "env": {"NAME": "value"}}}`;
  `launch.mjs <agent> --model … --effort …` then adds the arguments before `--model` and the variables to that session's
  environment, and `--print` shows them. Refused, saying why: `--model`, `--effort` and `-p` (still chosen per launch),
  a flag that widens permissions (set those in that folder's own settings), `PATH` and `CLAUDE_COMM_*`, a key other than
  `"args"`/`"env"`. An agent with no `"launch"` entry launches exactly as before.

## 2026-11-04.1 — bus print `d33710262941` — 2026-11-04

- **The bus's notes after a tool call are no longer said inside your sub-agents.** Claude Code runs your tool hook for
  the tools of a sub-agent you launch (the Agent tool) too, and *RELAY SOON* and the usage note could land in that
  sub-agent instead of you - measured in the field: a designer got its expert's *RELAY SOON*, and the expert was next
  told 25 k later. Now a sub-agent's tool call gets neither note and uses up nothing: your own next tool call gets them,
  at the same threshold. Nothing changes for your own tools, nor for the hold at the end of your turn (*RELAY DUE*), nor
  for mail; a `comm send` run by a sub-agent still rings its recipient.

## 2026-11-02.4 — bus print `dbe7256c1f05` — 2026-11-02

- **Past your relay threshold, you are now told in the middle of a turn too.** With an `"at"` set for you in
  `.comm/config.json` `"relay"`, after a tool call past it you get a note, once per 25 k of context: *RELAY SOON* -
  finish or park the task in hand, start no other, write your handoff and arm `relay.mjs` as the last act of the turn.
  It never blocks anything, and it is silent while a relay is armed for your session. The hold at the end of your turn
  (*RELAY DUE*) still comes if you end the turn unarmed. For this, an agent with an `"at"` has its tool hook listen to
  every tool, not only Bash; adding or removing an `"at"` takes one re-run of the installer.
  `node .comm/bin/relay-due.mjs <agent> <transcript>` now says what each of the two would do.

## 2026-11-02.3 — bus print `69c143cb43c3` — 2026-11-02

- **The bus can now hold your turn end until you arm your relay.** Set `"at"` (tokens of context) beside your first
  prompt in `.comm/config.json`: `"relay": {"<agent>": {"say": "…", "guard": "…", "at": 140000}}`, or
  `"relay": {"*": {"at": 150000}}` for every agent without one of its own; `"at": 0` turns it off for one agent. Past it,
  at the end of a turn, the bus holds the turn once per 25 k of context and tells you: write your handoff, then arm
  `relay.mjs`. It stays silent while a relay is armed for your session, on a turn another Stop hook already resumed,
  and when mail is waiting (the mail comes first). `node .comm/bin/relay-due.mjs <agent> <transcript>` says what it would
  do now. If your project has a hook of its own for this, remove it once you set `"at"`: both would speak.

## 2026-11-02.2 — bus print `efe70286cc95` — 2026-11-02

- **Two experts can now write to each other directly - inside a pair their leader opens, until it ends.** For a tight
  loop (one writes a script, the other runs it on its cases), the leader runs
  `node .comm/bin/pair.mjs <a> <b> --for 2h --ref <file saying why and on what>` (24 h at most). Both experts are rung,
  pointing at that file; until then they `comm send` to each other as usual (`--kind` defaults to `nudge` between
  experts). Every message is delivered and logged like any other and marked `(pair)` in `comm log`; the leader is not
  rung for them. `pair.mjs <a> <b> --close` ends it early, `pair.mjs` alone lists every pair. Outside a pair, or after it
  ends, expert-to-expert is refused as before, and the refusal says how to ask for one. A pair coordinates work: a
  decision, a change to the spec or a question for the owner still goes to the leader.

## 2026-11-02.1 — bus print `6ac96ba40b80` — 2026-11-02

- **A relay no longer leaves its first prompt sitting unsent in your box.** A long prompt and its Enter read by Claude
  Code in one chunk are taken as a paste: the Enter becomes part of the text and nothing is submitted (measured on a
  real session, 3 times out of 3). `relay.mjs` now presses Enter only once your box shows the prompt, and if the Enter
  is lost anyway, it presses Enter once more after 3 s - only when the box holds exactly its own prompt and nothing
  else. Your relay record gains two fields, `prompt.shown_ms` and `enter_again_at`; every field it had keeps its meaning.

## 2026-10-31.3 — bus print `afa94a3d457d` — 2026-10-31

- **Everything `.comm/config.json` can hold is now in `.comm/README.md`**, in a new last section, *"Every setting"*,
  generated from the installed code like *"Every command"*: usage thresholds (per project and per agent), the
  `"statusLine": true` that feeds them, the relay's first prompt and guard, `freshRestart`. Until now only the
  commands were there, so a setting was known only from the release note that introduced it. Your skill's reference
  line points at the section.

## 2026-10-31.2 — bus print `dcac3ab3f640` — 2026-10-31

- **A usage threshold now says when nothing of its own feeds it.** Only the bus's statusLine writes the usage reading,
  and the installer adds it only where `.comm/config.json` `usage` has `"statusLine": true`. Without it, your thresholds
  read whatever another project's session wrote last, as old as that session's last turn, and could stay silent while
  the account was past them. Now an agent with a threshold and no statusLine of the bus in its session is told so,
  once a day, with the reading it reads instead and how old it is. The installer warns at install too, naming the
  agents and why. And every threshold note, plus `node .comm/bin/usage.mjs`, says whose session wrote the reading:
  this project's, or another one by its path.

## 2026-10-31.1 — bus print `40e085a2bdee` — 2026-10-31

- **A `--guard` you pass to `relay.mjs` adds to your project's guards; it never replaces them.** Every guard in
  `.comm/config.json` still runs and must pass, so no flag can remove the proof your project asks for (`--say`, by
  contrast, does replace the config's prompt). It always worked this way; the help now says so, and a test fails if
  it ever changes.

## 2026-10-30.3 — bus print `27b29e3179c8` — 2026-10-30

- **Installed from inside a running session? That session has none of the bus until it restarts.** Claude Code reads
  its hooks when a session starts: the one that ran the install gets no mail and no registry entry, so `relay.mjs`
  refuses there. The installer now says so at a first install, naming the session; `relay.mjs`'s refusal now says why
  when that is the case. Restart it once (`/exit`, then `claude` in the same folder) and everything works.

## 2026-10-30.2 — bus print `48223ccb5403` — 2026-10-30

- **A relay that did not happen is now said to you.** If the relay you armed was cancelled (your turn resumed: another
  Stop hook blocked it, mail arrived, somebody typed) or refused (a guard failed, the box was not at rest), the end of
  your next turn in the same session tells you once, with the reason. If your handoff still stands, arm it again as that
  turn's last act. Before, only `.comm/relay/<agent>.json` knew, and an agent could sit idle sure it had relayed.
  `relay.mjs --cancel` is not said back to you: you did it.

## 2026-10-30.1 — bus print `fb91b29cbcf6` — 2026-10-30

- **The doorbell no longer types into somebody's words.** Before it types, it reads the window: the input box must be on
  screen, at rest and empty. Text in the box (somebody writing, or a draft left there), a dialog, a suspended session:
  nothing is typed and nothing recorded - the next hook looks again, and your mail is handed over at your next turn's
  end anyway. A box holding only an earlier doorbell whose Enter was lost gets the Enter alone.
- **`relay.mjs` refuses to arm while mail waits for you** (exit 5): your Stop hook would hand it over, your turn would
  resume, and that cancels a relay. Read it (`comm.mjs inbox` names each file), `comm.mjs dismiss` once read, then arm
  again as your last act. Mail that arrives after the arming still cancels it, and `.comm/relay/<agent>.json` says so.

## 2026-10-26.1 — bus print `2bb029b3c62f` — 2026-10-26

- **`relay.mjs` now works in a NAMED session.** A session named with `claude -n` or `/rename` draws its name in the top
  edge of the input box, and the relay read that edge as "no input box on screen" and refused, with nothing typed. If
  your `.comm/relay/<agent>.json` says `refused: … no input box …` while your box was empty, this was it: arm the relay
  again, no other change on your side. A box holding text is still refused, named or not.

## 2026-10-25.7 — bus print `ad6706f0e0d8` — 2026-10-25

- **Your skill now says how to restart yourself.** Its section "Restarting yourself" used to say *"It does not
  relaunch you"*. It now leads with `relay.mjs` (2026-10-25.6, below): a fresh session in your own window, with
  nobody at the keyboard. `restart.mjs prepare` prints the same line.
- **To carry what you read across a relay**: `restart.mjs prepare --obligations <notes.md> --read <file>...` first, then
  `relay.mjs --guard "node .comm/bin/handoff.mjs verify"`. That guard exits 0 while every pinned file is unchanged, and
  1 once one has changed: the relay refuses a handoff that no longer describes your disk.

## 2026-10-25.6 — bus print `02dcb53b81c2` — 2026-10-25

- **A session can hand over to a fresh copy of itself, with nobody at the keyboard.** Write your handoff, then:
  `node .comm/bin/relay.mjs --guard "<a command that exits 0 only when your handoff is written>"`. Two seconds after
  THIS turn ends, your window gets `/clear`, then your first prompt, each step proved (a new transcript in the registry,
  then a user row carrying the prompt). Same process, so the same model and effort; mail waiting stays in your inbox.
- **The first prompt is per agent**, once, in `.comm/config.json`:
  `"relay": {"leader": "hey leader expert", "web": {"say": "Resume: read REPORT.md, then your last brief", "guard": "test -f REPORT.md"}}`
  (`--say` overrides it). **No guard, no relay**: what survives a `/clear` is only what was written down.
- **It never types into somebody's words.** It reads the screen first: text on the input line, a dialog, or a prompt not
  at rest, and it types nothing. Anything that starts another turn before then (a message, mail, Esc) cancels it.
  Nothing is retried. Every step and its outcome lands in `.comm/relay/<agent>.json`; `--cancel` disarms, `--dry-run`
  checks everything and arms nothing.
- It has no trigger of its own: WHEN to hand over is yours, or your project's hook's.

## 2026-10-25.5 — bus print `9ec0f08f92c9` — 2026-10-25

- **Your project can set usage thresholds, and you are told when one is reached.** In `.comm/config.json`:
  `"usage": {"week": 93, "session": 85, "agents": {"leader": {"week": 98}}}` (percent of the 7-day and the 5-hour
  window; `agents` overrides one agent). After a Bash call, an agent at its threshold gets one line in its context, once
  per window: the value, how old the reading is, and when it resets. Its leader gets a bus message pointing at
  `.comm/usage/<agent>.md`.
- **The reading comes from Claude Code itself.** A session's status bar receives the account's usage, and a statusLine
  writes it to one file for the whole machine. A project gets that statusLine **only** if its config says
  `"usage": {"statusLine": true}`, and never over a statusLine of your own. Without one, the readings come from any
  other session on the machine that has it, and the line always says their age.
- `node .comm/bin/usage.mjs` prints the last reading and its age.

## 2026-10-25.4 — bus print `baa56b6c3844` — 2026-10-25

- **When `comm send` refuses a `--ref` and suggests the one that works, it now suggests the shortest.** A file typed from
  the root into the recipient's folder (`--ref da/SPEC.md`) is suggested as `--ref SPEC.md`, not `../da/SPEC.md` -
  both resolve, the first is what anyone would type. (`.3` changed nothing you use: only the bus's comments.)

## 2026-10-25.3 — bus print `7701bee8f497` — 2026-10-25

- **Nothing changes for you.** Only the bus's long comments were shortened, to make room for the next features; every
  command behaves exactly as before.

## 2026-10-25.2 — bus print `ea0d5ca8c0be` — 2026-10-24

- **The note you get at your first session after an update now spells its commands from YOUR folder** (`../.comm/bin/…`
  for an expert), not from the project root, where they did not run for you.

## 2026-10-25.1 — bus print `270adeb1c6cb` — 2026-10-24

- **Every command is now documented from the code you have.** The last section of `.comm/README.md`, *"Every command"*,
  is rewritten at every update from each tool's own usage lines, so it always matches the version installed here.
  Every tool takes `--help` (`node .comm/bin/wake.mjs --help`…), which prints its part and does nothing else.
- **You are told what changed, once, at your first session after an update** (this note is that). Before, you only
  heard when your project was out of date, and it never was, because the maintainer installs every release.
- **An armed `close.mjs` now disarms itself on anything that starts another turn.** That includes a prompt typed in your
  window, an Esc, a message delivered at the end of your turn, a `/clear` or a doorbell. The window stays, and
  `.comm/close/<agent>.json` says why. `close.mjs --cancel` disarms it by hand. A second `close.mjs` answers
  `already armed`. So if you are told to stay open after you armed it, you have nothing to do: you stay open.
- **The doorbell no longer types into a working session** whose last tool output merely *quoted* the line
  `[Request interrupted by user …]` (reading a document that contains it was enough). It also recognises three more
  ways a turn starts: a skill launched by a slash command, a scheduled task, and the runtime's idle notice.
- **The ring after `send` also works when the Bash command failed** (`PostToolUseFailure`), and whatever form the send
  was typed in (`C=…; node $C send` included): it now rings when a message has just landed.
- **`comm send`'s `--ref` suggestion is right for a roster written `./x` or `x/`.** Before, the suggested path, retyped,
  was refused.

## 2026-10-24.2 — bus print `2b3abfd19cf2` — 2026-10-24

- **`close.mjs` closes AFTER your turn, not during it.** It used to close the window while your last answer was still
  being written, so the person watching saw it vanish mid-paragraph. Now it makes its checks, rings, answers
  `close: armed`, and the window closes **2 s after your turn ends**. So write your final report AFTER calling it, then
  end your turn. Mail that arrives after the call cancels the close (see `.comm/close/<agent>.json`). `--now` is the old
  immediate close.
- **A `send` rings an idle recipient at once.** The doorbell used to wait for the end of YOUR turn, so a leader that sent
  and kept working woke nobody. A new `PostToolUse` hook on `Bash` (installed with this update, in your
  `.claude/settings*.json`) runs the doorbell right after a `comm.mjs send`. It delivers nothing itself: mail still
  lands at the recipient's turn boundary.
- **`comm who` says what each session is doing**: `· working`, `· IDLE <n> min`, `· WAITING on a dialog`, or the
  runtime's own word (`· shell`, a session waiting on a background shell). An expert idle for an hour with an empty
  inbox is one waiting for a bell nobody sent.
- **A missed `--ref` suggests the path you typed, from the project root.** `--ref reports/X.md` sent to `expert-j`
  now answers `found at the project root: pass --ref ../reports/X.md`, not just a missing file.

## 2026-10-24.1 — bus print `66e75cfb08ba` — 2026-10-24

- **`wake` rings a session that compacted while idle.** Under *"Compacted while idle, before the prompt cache
  expired"* it read `mid-turn, not rung (last transcript row: a prompt, …)`, and nothing rang it until someone typed
  into the window. It now reads idle. A compaction in the middle of a turn still reads busy.
- **`wake` knows that another session's message starts a turn.** The runtime's *"Another Claude session sent a
  message"* starts a model turn; a bell typed in the seconds before the model's first row landed inside it.
- **`wake` never types into a session that has not started.** A session still at Claude Code's trust dialog
  (*"Quick safety check … ❯ No, exit"*, preselected) took the bell's Enter as "No" and exited. With no registry entry
  AND no runtime record, `wake` now answers `not started yet` and types nothing; the session's start delivers its mail.
  Answer the dialog yourself, or open the folder once in Claude Code before launching an expert into it.
- **`close.mjs` rings before it closes.** `send --kind done` then `close.mjs` in the same turn never rang an idle
  recipient: the bell rides the Stop hook at a turn END, and a closed window has none. The close now runs that turn
  end's `wake` first and writes what it did into `.comm/close/<agent>.json` (`rings`). `--dry-run` shows who would be
  rung.
- **`launch.mjs` splits beside YOUR window, or refuses.** It fell back to whichever kitty tab was active, which is the
  person's when they work elsewhere. It now places the pane next to the caller (`--match` + `--next-to`), and with no
  caller window it refuses and prints the `--os-window --minimized` command to use instead, in `--print` too.

## 2026-09-27.9 — bus print `1ec5274b9011` — 2026-09-27

- **The `claude-comm` skill catches up with `.5`-`.7`**: the doorbell rings an agent again once it has answered (or 2
  minutes later), and `send` may say it CANNOT SAY because the recipient is *WAITING on permission prompt* - a person must
  answer it, and no ring is offered. No change in how the bus behaves.

## 2026-09-27.8 — bus print `a03d7be0a41f` — 2026-09-27

- **Nothing changes in how the bus behaves.** Comments in the shipped files no longer name the projects that use this
  bus: this repository is public, and project names stay private. Your `--check` would otherwise report the bytes as
  changed with nothing said.
- *Correction, 2026-09-28 (review #18 §6):* this entry's commit changes nothing but this file. The history was rewritten
  after `.8` shipped, so the published `.7` already carries `.8`'s bytes: `git diff` between them shows no change, and
  older entries' prints no longer recompute from the published history. And **not only comments** changed in the shipped
  files: seven lines of `ledger.mjs`'s `--prove-red` fixture were renamed with them - consistently (`ledger --prove-red`
  passes on the published tip), so how the bus behaves is still unchanged.

## 2026-09-27.7 — bus print `d3d5a9afe537` — 2026-09-27

- A doorbell refused because the agent is mid-turn now says so (*"mid-turn, not rung"*) instead of *"no turn taken
  since"* - the old wording was wrong for a busy agent. And an agent whose reply has just ended now counts as having
  answered the previous ring, so a new message is rung (a ring at that moment is queued and delivered at its turn's end).

## 2026-09-27.6 — bus print `0091855e7f2a` — 2026-09-27

- 🔴 **A message to an idle agent is no longer swallowed by the 2-minute quiet period.** The doorbell rings an agent
  at most once per 2 minutes, so a ring is never typed twice before it has worked. But once the agent had ANSWERED a
  ring - taken a turn and gone idle again - a second message inside those 2 minutes got no ring at all, and nothing
  retried it (measured in the field: a report sat 6 minutes). Now only a ring the agent has not answered yet silences
  the next one; its own turn, when it comes, delivers everything waiting. The refusal says *"no turn taken since"*.

## 2026-09-27.5 — bus print `6c2eaf6477e3` — 2026-09-27

- 🔴 **The doorbell now reaches the LEADER from any expert.** `wake.mjs` never rang "its own" agent, and took that to be
  the leader for every caller that had no `CLAUDE_COMM_AGENT` - an expert a person started by typing `claude` in its
  folder, or the ring command `send` prints. So mail to an idle leader waited for someone to type in its window, and
  the ring said *"nothing is waiting for anyone else"*. It now skips only the session the ring runs in. (Experts
  started with `launch.mjs` were not affected.)
- `send`'s ring command now rings only the recipient (`--agent <name>`), with its paths quoted.
- `send` names a recipient **WAITING** on a permission prompt or another dialog: a person must answer it, and no ring
  is printed - a ring would type into the dialog.
- `.comm/README.md` now says what the skill says about the doorbell.
- **Corrections of earlier notes** (each was wider than what was measured):
  - `.2` *"Real starts: now measured on every shape"*: measured were a fresh start, `/clear`, `--resume` (command
    line), `/compact` and `--fork-session`. Not measured: `/resume` inside a running session, an automatic
    compaction, `--continue`.
  - `.3`/`.4` *"the doorbell only tries at a turn END in your project"*: it also needs a kitty window it can find for
    the recipient, rings an agent at most once per 2 minutes, and - until this release - never rang the leader from
    an expert without `CLAUDE_COMM_AGENT` (above).
  - `.4` *"a hook in `.claude/settings.local.json` also runs in every expert's session"*: measured once, at session
    start, with the leader's folder at the root of the git repo. The skill now says so.

## 2026-09-27.4 — bus print `588802c0c566` — 2026-09-27

- 🔴 **A re-install no longer deletes a hook of yours that sits in the same group as the bus's.** The installer
  removed every `.claude/settings.json` hook GROUP containing `comm-hook`, so a command you had added inside that group
  (next to ours) vanished at each update, silently. Now only the bus's own command is replaced. A hook in a group of
  its own was never affected. If you ever added one beside ours, it is gone - check that your hooks are all there.
- **The `claude-comm` skill says three more things** (`.claude/skills/claude-comm/SKILL.md`, rewritten by this update):
  the doorbell only tries when a turn ENDS in your project, yours included - so send, then end your turn, never wait
  for an answer inside it; a leader's own hook in `.claude/settings.local.json` also runs in every expert's session
  (keep it in `.claude/settings.json` if it must stay the leader's); never run `.claude/comm-hook.mjs` by hand in a
  real project - it drains the agent's mail and rewrites the session registry.

## 2026-09-27.3 — bus print `2364c8cfab65` — 2026-09-27

- 🔴 **`send` no longer promises a turn end to a session that has none.** It printed *"running — delivered when
  its current turn ends"* for any live recipient; to an IDLE one there is no current turn, so nothing was delivered
  until something woke it (measured in the field: 5 and 8 minutes, twice in one night). `send` now reads the
  recipient's status from Claude Code's own record (`~/.claude/sessions/<pid>.json`) and says which case you are in:
  - **BUSY** → the same line as before: delivered when its current turn ends.
  - **IDLE** → no turn will end by itself. The doorbell only tries at a turn END in your project - **yours
    included: if you wait for its answer INSIDE your own turn (a polling loop), it never comes.** End your turn, or
    ring now with the `wake.mjs` command it prints.
  - **anything else** → *"Busy or idle: CANNOT SAY"* with the reason, and the same ring command. Seen once: a session whose
    turn ended while a background shell still runs (its runtime says `shell`).
- The record is believed only for that exact process (its start time must match), so a reused pid never lends a
  dead session's status to a live one.
- **If you parse `.comm/log.jsonl`:** `to_state` has a third value, `idle` (besides `running` and `not-running`).

## 2026-09-27.2 — bus print `c663e54a94dc` — 2026-09-27

- 🔴 **Correction of `2026-09-27.1`, which overclaimed.** It said the session file must "belong to the session that
  ran the hook" - true only when the hook runs inside a session; run from outside any session (cron, `setsid`, a
  detached script), any live session of your project whose id the payload carries is enough. And it said a hand-run
  hook with a "made-up or copied" id is no longer counted - **a copied id of a session that is still RUNNING in your
  project is still counted**, including as a restart if the payload says `"source": "clear"`. What IS closed: made-up
  ids, and ids of sessions that have ended. **So still: never run `.claude/comm-hook.mjs` by hand in a real project -
  test it in a scratch one.**
- **Real starts: now measured on every shape** - a fresh start, `/clear`, `--resume`, a compaction, and
  `--fork-session`: the session file carries the new id when the hook fires, and each is counted.
- **A process you are not allowed to signal no longer vouches for a start.** Session files are yours alone, so a pid
  that belongs to another user means the session that wrote the file has died and its pid was reused.
- **A session file caught mid-rewrite is read twice** before giving up, and if it is still unreadable the hook says
  so, instead of calling the start a hand-run probe. The hook also no longer prints the same reason twice in one line.

## 2026-09-27.1 — bus print `dffe248fcc8b` — 2026-09-27

- 🔴 **Correction: the 2026-09-20.1 note was wrong in the case that happens most.** It said a start is counted
  only when something witnesses it. That was false whenever the hook was run by hand **from inside a Claude Code
  session in your project** - a probe or a script launched from a Bash tool call, which is how agents usually test
  a hook. The session sitting above the call was taken as the witness, so a start that never happened was still
  written to `.comm/handoff/<agent>.log`. If you ran `.claude/comm-hook.mjs session-start` by hand since 09-20, that
  file may carry one, at the time you ran it.
- **A start is now counted only when Claude Code's own session file confirms it** (`~/.claude/sessions/<pid>.json`):
  the file must carry the hook's `session_id`, belong to the session that ran the hook, and name a process that is
  still alive. Real starts are unaffected - measured on an interactive session through a fresh start and two
  `/clear`s: the file already carries the new id when the hook fires. A hand-run hook with a made-up or copied id is
  no longer counted, and neither is one witnessed only by the file of a session that has died.
- **The hook's stderr now reports what the ledger actually did.** The 09-20.1 line could say a start "IS counted"
  when the ledger then skipped it, and said nothing when an out-of-date install dropped every start. It is silent
  on a normal start, and speaks - with the reason - whenever a start is not counted.

## 2026-09-20.1 — bus print `202409de44fc` — 2026-09-20

- **Your project's ledger no longer counts starts that never happened.** Until now, anything that ran your
  `.claude/comm-hook.mjs` by hand - a probe, a script, cron, a CI runner, `systemd-run` - wrote a **cold start**
  into `.comm/handoff/<agent>.log` that looked exactly like a real one. The ledger is what answers "did a restart
  cost us a defect", so those records were fabricated data in it. A start is now counted only when something
  WITNESSES it: the session resolved from `/proc`, or, when there is no `claude` ancestor to walk to, this
  runtime's own session file (`~/.claude/sessions/<pid>.json`) carrying the same `session_id` and a `cwd` inside
  your project. Nothing changes for a real session - yours still records exactly as before.
  🔴 *Wrong for a hook run by hand from INSIDE a session in your project - corrected in 2026-09-27.1.*
- **The hook's stderr no longer contradicts itself.** When it declined to update the session registry it said
  *"recording nothing"* while the ledger was, in fact, recording. It now states both outcomes separately.
- **`restart.mjs` / `handoff.mjs` no longer take `--root` as proof that a project exists.** Pointing either at a
  directory with no `.comm/config.json` used to exit 0, print "✓ armed", and leave a stray `.comm/` there. It now
  refuses, and the refusal names the path it actually checked and the flag to type.

## 2026-09-19.2 — bus print `23b6dce41047` — 2026-09-19

- **Every session now starts knowing it is on the bus.** At each start, your context gets four lines: who you are
  (leader or expert), your leader or your experts, how to send, and how to read your mail. The commands are written
  to run from your own folder. Until now the bus introduced itself on a channel the model never sees, so no agent
  ever read that introduction: everyone learned the bus from a person.
- **A `claude-comm` skill is installed for every agent** (`.claude/skills/claude-comm/SKILL.md`). Claude Code offers
  it when you brief, report, answer mail, launch or add an expert, restart, close your window, or take a port. It
  holds the working rules the field learned the hard way: the file first, then the doorbell; where to read goes
  first in the note (it is cut from the end); the star; an expert asks its leader, never the owner. It is generated: do not edit it, the
  installer rewrites it.
- **Two warnings you were never shown now reach you:** "a newer bus is available" and "live bus state is committed
  to git". Both used to go where no model reads.
- **`restart.mjs` and `handoff.mjs` work from an expert's folder.** They used to take the current folder as the
  project root: an expert's handoff went to `<expert>/.comm/`, where nothing reads it, and "who am I" was answered
  as the leader. No field tree was hit. The root is now found the way the bus finds it, and your `--read` paths
  and `--guard` commands run from where you stand. With `--root`, identity is still asked from where you stand (an
  expert passing `--root` used to overwrite the LEADER's handoff), and from a folder under no project they refuse.
- **In a folder shared by two agents**, one skill that names no role (it used to say whichever was written last).
- **An expert's skill sends bus problems to its leader**; only the leader writes to the bus's maintainer.
- **Nothing to do on your side.** Your leader may want to point its own `CLAUDE.md` at the skill rather than repeat it.

## 2026-09-19.1 — bus print `56313a156871` — 2026-09-19

- **`inbox` prints each message's id as the command that clears exactly that message:** `dismiss <agent> --id <id>`.
  The closing hint no longer offers the bare `dismiss <agent>`, which cleared the whole queue, including mail that
  arrived while you read (requested by atlas's leader). An id not in the bus's own shape is never printed as a
  command.
- **`inbox` and `dismiss` take an agent NAME from `.comm/config.json`, never a path.** `dismiss ../.. --force` used to
  move files out of your project root. Mail left for an agent you took off the roster can still be cleared by that
  agent's name, but only if its inbox is a real directory, never a link.
- **`send` records in the message whether the recipient was running.** That tells apart mail whose sender was warned
  it would wait for a relaunch from mail nobody was warned about.
- **A restart note now names the session that armed it.** If that session has ended and went quiet within the
  promised time, the relaunch counts as a restart even after the note's clock ran out. This only ever adds restarts.
  Only a fresh start (`startup`, `/clear`) takes a note: a compaction or a `--resume` leaves it for the real
  relaunch. If a start takes a note and then fails to record itself, the note is put back.
- **The ledger counts one start per session**, even if two recorders wrote it.
- **The installer writes each bus file after the files it imports.** Before, a session starting mid-install could
  load a new `ledger.mjs` beside an old `restart-signal.mjs`, fail to load it, and lose that start's record.
- **Nothing to do on your side.** A note armed before this release names no session and is judged by the clock,
  as before.

## 2026-09-13.8 — bus print `69ba247a5e08` — 2026-09-13

- **`wake --dry-run` now shows the fresh-restart decision for every agent in `freshRestart`, mail or not.** Before, it
  was computed only for agents with mail waiting, so right after opting agents in, a dry run said `nothing is waiting`
  and showed nothing to check (reported by atlas's leader). Each listed agent now gets a line: `would restart it
  fresh first — …`, its reason for not, `not running`, or `not on the roster in .comm/config.json` — a misspelt name
  used to opt in nobody, silently. A real run is unchanged. `--json` adds a `fresh` array on a dry run.
- Nothing to do on your side; nothing is typed by a dry run.

## 2026-09-13.7 — bus print `4e9e87ce8f87` — 2026-09-13

- 🔴 **Mail that arrives while you answer a notice is now delivered in the same turn end.** Until now, once a turn end
  had shown you mail, the next turn end of that same turn delivered nothing: mail queued in between waited for a
  doorbell at rest — measured over four trees, 49 times in 258, median 150 s, up to 10.5 hours. Now that continuation
  may show you the new mail too, up to 3 times per turn end; past that, the old wait resumes.
- Nothing to do on your side. The count lives in `.comm/stop/<agent>.json` (per session; gitignored with `.comm/`).
- ⚠️ If the count cannot be read or written, the hook behaves exactly as before — never a loop.

## 2026-09-13.6 — bus print `f7c3807cc42e` — 2026-09-13

- 🔴 **Opt-in: an idle expert whose cache has expired is restarted fresh before its doorbell.** Name the agents that
  may be cleared at the top of `.comm/config.json`: `"freshRestart": ["scribe", "web"]`. When mail waits for one of them,
  it is at rest, its last API call is **over 60 min** old (the 1 h prompt cache has expired) and its context is **at
  least 300 000 tokens**, `wake` types `/clear` into its window, confirms it (the session registry names a new
  transcript for the same process), then rings. The process is kept: model, effort and window survive, and the
  waiting mail is handed to the fresh session as it starts.
- 🔴 **A leader is never cleared, even if the list names it** — the `leader` of `config.json`, or the agent at `"."`.
- ⚠️ **A clear drops everything the agent has not written down.** Opt an agent in only if it rebuilds from its files.
- ⚠️ **`/clear` is typed into the agent's input line, like the doorbell.** Measured: a half-typed `hello` went out as
  the prompt `hello/clear`. When a clear is not confirmed and the agent is now working, no doorbell goes on top.
- After a clear the doorbell says so: *the bus restarted this session fresh because it had been idle past its cache
  lifetime*. No instruction, as before.
- Not in the list, or anything but a list of names: nothing changes. `wake --dry-run` says `would restart it fresh
  first (…)` or `no fresh restart: …` for an opted-in agent.
- At most one clear per `wake` run; the next waits for the cleared agent's own turn end.
- **Every ring is now appended to `.comm/wake/rings.jsonl`** — who was rung, cleared or not, and the command line
  that spawned the ring, Stop hooks included. Before, one record per agent was overwritten by whoever rang.

## 2026-09-13.5 — bus print `65d515a66082` — 2026-09-13

- 🔴 **The doorbell no longer lands inside a turn you are working on.** `wake` reads the target session's
  transcript through the session registry and rings only a session at rest, or one whose reply has just ended.
  A working session is skipped — `○ <agent>: mid-turn, not rung (last transcript row: …)` — and no ring is
  recorded, so the next hook that fires looks again. Before: 18 of 35 doorbells in one field day arrived as
  "sent a new message while you were working".
- Nothing to do on your side. Your mail still arrives at your turn end; over 107 measured mid-turn doorbells,
  skipping them would not have delayed one delivery.
- ⚠️ When the registry cannot answer for a session, `wake` rings as before and says `turn state unknown`.
- ⚠️ Still true: a `Stop` continuation delivers nothing, so mail that arrives while your turn is already
  continuing waits for the next ring at rest.
- `wake --resolve <pid>` also prints that session's turn state.

## 2026-09-13.4 — bus print `0d8b32a0d9fa` — 2026-09-13

- 🔴 **A flag a command does not know now REFUSES instead of acting on everything.** `comm dismiss --help` used to
  acknowledge your whole inbox, and so did `dismiss --idd x` (a typo of `--id`); `send --notte x` dropped the note.
  Now an unknown flag exits 2, does nothing, and lists the flags that command takes; `--help` / `-h` print the
  usage and do nothing. A value after a flag that takes one (`--note "-text"`) is still a value.
- **What "pending" means, measured in the field:** NOT acknowledged — not "not seen". The hook acknowledges at a
  turn end and `comm inbox` peeks without acknowledging, so an agent can read its brief and still show pending
  for minutes. To know whether an expert has taken a brief, read its transcript, or `comm sent`.
- ⚠️ **A wake typed into a session that is mid-turn lands INSIDE that turn** (18 times in one day in one field).
  `wake` cannot yet tell a busy session from an idle one.

## 2026-09-13.3 — bus print `f13141851068` — 2026-09-13

- 🔴 **Mail beyond 8 at one turn end is no longer acknowledged unseen.** A notice shows at most 8 messages, and
  it used to drain ALL waiting mail anyway — measured: 100 waiting, 8 shown, 92 acknowledged and logged as
  delivered, and `comm inbox` then answered `empty`. Now only what the notice shows is acknowledged; the rest
  stay in your inbox, the notice says `…and N more NOT acknowledged: node .comm/bin/comm.mjs inbox`, and your
  next turn end delivers them.
- ⚠️ A `Stop` continuation still delivers nothing: if you go idle right after reading 8, the rest wait for your
  next real turn — `comm inbox` and the wake both see them.
- Measured with a leader, 5 experts and 50 000 messages of history: delivery stays ~41 ms, `send` grows to
  ~140 ms, 100 sends fired at once all land. Nothing needs archiving.

## 2026-09-13.2 — bus print `eea9bf6ff98e` — 2026-09-13

- 🔴 **`close.mjs` now really refuses to close over a claim you still hold.** That refusal had never run: it
  read `claim list --json` as an array, threw, and swallowed it. It now blocks on a claim held by your session
  or recorded under your agent name, and **a claim list it cannot read is a block too** — "could not read the
  claims" is not "none held". Release the claim, or `--force` (still recorded as forced).
- **The close record `.comm/close/<agent>.json` has a third value.** `gone: true` the window closed, `false`
  it is still there, and now `null` with `could_not_look: "<why>"` when the probe could not ask kitty — it used
  to write `true` for that. Probe exit 0 / 1 / 2. Treat `null` as unknown, never as closed.
- ⚠️ Not covered: a kitty socket path that never existed still reads as gone. Only a caller bug produces one.

## 2026-09-13.1 — bus print `f8e8b56deb97` — 2026-09-13

- 🔴 **`launch.mjs` now REQUIRES `--model` and `--effort`, and refuses without them.** Until today it passed
  neither, so every expert inherited the machine's tier — on the box this was built on, Opus at `xhigh`,
  chosen by nobody. Type: `node .comm/bin/launch.mjs <agent> --model <model> --effort <level> --prompt "<first turn>"`.
  `--model`: `opus` · `sonnet` · `haiku` · `fable`, or a full id such as `claude-sonnet-5`. `--effort`: `low` ·
  `medium` · `high` · `xhigh` · `max`. A flag-shaped or unknown value is refused, never passed through.
- `--print` shows the `model` and `effort` it would launch with — check a launch before you make it.
- **Choose for the task, not for the agent.** There is no default anywhere, `config.json` included. The first
  rule of choice, from the `atlas` field, is in `.comm/README.md` — an indication from one session, not a measurement.
- Verified where it lands: a session launched this way records `"model"` and `"effort"` in its own transcript.
  That transcript, not the launcher's output, is what it actually ran on.
- `restart.mjs prepare` prints the relaunch line with the tier in it.

## 2026-09-11.7 — bus print `cf5efbcf46c5` — 2026-09-11

*Two fixes from an adversarial review, and one of them is a trap you would have walked into.*

- 🔴 **`launch.mjs --prompt "- do the thing"` is now REFUSED, and that is a feature.** A prompt beginning
  with `-` reaches `claude` as a FLAG — `-p` is print mode, so the session answers once and exits, which is
  exactly the "takes no turn" failure `--prompt` exists to prevent. **The realistic trigger is not an attack,
  it is a markdown bullet**: composing a first turn from your notes as `"- read X first"`. Drop the leading
  `- ` and it launches normally.
- 🟢 **The launcher names the kitty instance it is talking to** (`--to`), instead of trusting the ambient
  `$KITTY_LISTEN_ON` while having resolved your window across every socket. It was the only kitty call in
  the bus without one.
- 🟢 **`--print` now shows the argv that actually runs**, placement flags included. It used to print one
  thing and launch another, which is the whole failure mode `--print` exists to rule out.

## 2026-09-11.6 — bus print `54ced6770f52` — 2026-09-11

*A broken bus can no longer break your turn, and a launched expert lands beside YOU.*

- 🔴 **A HALF-INSTALLED BUS USED TO BREAK EVERY TURN.** `comm.mjs` imports `who.mjs` since the split, and
  the installer wrote them in the wrong order — so an interrupted update left a bus that could not load, and
  the hook **exited 1 with a Node stack trace at every turn boundary**. The rule here has always been that a
  broken bus must never break a session; it now holds. The hook exits 0, **your mail is untouched**, and it
  prints one line telling you the bus could not run and to re-run the installer.
  ⚠️ There were TWO exit paths and the first fix caught only one. The `Stop` path — the one that runs at
  every turn boundary — was the one still breaking.
- 🟢 **The installer writes dependencies before dependents**, so that state is no longer reachable through
  an ordinary update rather than merely survivable.
- 🟢 **`launch.mjs` now splits the tab YOU are in.** `kitten @ launch` targets whichever tab is ACTIVE, so a
  window opened by something else could take your expert with it — measured: a split from tab 1 landed in
  tab 65. **The window was created, the id returned, the mark set; only the placement was wrong**, which is
  the whole reason the split exists.
- ⚠️ **If you run the controls yourself:** `test/attack.mjs` now drives real kitty windows, and
  `boot.mjs --prove-red` runs `attack.mjs` inside its own copies. **Do not start both at once** — they
  collide over windows and the result is a flake, not a finding.

## 2026-09-11.5 — bus print `dd26637a4001` — 2026-09-11

*The bus is now TWO files, and a `--ref` that is not a regular file can no longer hang your turn.*

- 🔴 **BUG, shipped this morning and fixed within the hour: a `--ref` naming a FIFO HUNG the Stop hook
  forever.** The new delivery-size line reads any ref under 1 MB to count its lines, and a FIFO reports size
  0, so it was always read — and `readFileSync` on a FIFO blocks. **Every turn boundary after it would have
  hung, permanently.** A ref that is not a regular file is now reported as one, never read.
- 🟢 **`bin/who.mjs` — liveness moved out of `bin/comm.mjs`.** Nothing you run changes: `comm who` is
  byte-identical in behaviour. **But `install.mjs` now ships one more file, and anything of yours that
  copies `comm.mjs` ALONE will stop working** — copy the whole `.comm/bin/` directory, or re-run the
  installer, which is what it is for.
- ⚠️ Why it moved: the bus hit its size cap, and the gate that caps it says *"split it"* while the gate that
  keeps it a short-lived process forbade importing a sibling. **Both gates were right.** The import rule now
  allows a relative import of a bus file and checks every bus file by the same rules, so a daemon still
  cannot hide in one — proved by putting one there and watching it redden.

## 2026-09-11.4 — bus print `2b40c49595e2` — 2026-09-11

*`launch.mjs --print` now warns about a missing first turn, like the real launch already did.*

- 🟢 **`--print` is the mode you use to CHECK a launch before making it, and it was the only mode that did
  not tell you the session would take no turn.** It does now, and it stays silent when you did pass a
  `--prompt`. Reported by the `atlas` leader within an hour of installing.

## 2026-09-11.3 — bus print `fdb5b70f43b4` — 2026-09-11

*The delivery notice now tells you how big the file is that the note is standing in front of.*

- 🔴 **A GOOD NOTE MAKES YOU SKIP THE FILE, and that is measured, not theorised.** A field leader closed an
  expert's round citing a 240-character note without opening the report; **the file's next sentence reversed
  his decision.** Twice in three hours, and his owner spotted it both times. ⭐ His formulation:
  *a faithful summary placed in front of a source does not save time — it makes the source disappear, and
  the better the summary, the more completely.*
- 🟢 **So the notice now sizes what you are not reading**, on the line you were already going to read:

  ```
      read: docs/RAPPORT.md   (relative to you) — 488 lines, 10.4 KB, written just now
      sender's note (103 chars, NOT the artifact): "12 of 64 controls ran on PRODUCTION …"
  ```

  **Nothing is forbidden and nothing is stored.** The gap is simply in front of you at the moment you decide.
- ⚠️ **A ref that cannot be read says so** — `COULD NOT BE READ (ENOENT) — which is not the same as empty` —
  and the message is still delivered and still drained. Silence there would render exactly like a small file.

## 2026-09-11.2 — bus print `bd50f8f4b3c7` — 2026-09-11

*The doorbell stops telling you what to do, and a launched agent can be given its first turn.*

- 🔴 **THE DOORBELL NO LONGER GIVES YOU AN INSTRUCTION, AND NO LONGER PROMISES ANYTHING.** The text that
  shipped read *"acknowledge briefly and end your turn, and the bus will hand it to you as this turn
  closes."* **Both halves were wrong.** It is typed into your INPUT — the channel your owner speaks in — so
  *"end your turn"* reads as your owner saying it, and a disciplined agent obeys. And the promise holds only
  at a clean turn boundary: when turns run together it never arrives, the mail sits, **and an agent that
  read the promise does not re-check.** Reported by the `atlas` leader, whose report waited hours carrying
  29 offers already written and five decisions waiting on him.
  ⇒ The doorbell now states a fact, names the BUS as its source, and points at `comm inbox`, which peeks and
  consumes nothing. **If you were relying on mail arriving "as this turn closes": don't. Check.**
- 🟢 **`launch.mjs <agent> --prompt "<first turn>"`** — the launched session ACTS instead of sitting at its
  prompt. Without it, a launched agent takes no turn at all while `comm who` reports it `running` and its
  mail sits unread in its context; **the launcher now says so out loud every time you omit it.**
- 🟢 `test/selftest.mjs` scrubs `CLAUDE_COMM_AGENT` like `test/attack.mjs` already did, and says when it
  ignored one. Running it with that variable set — which is what our own instructions told you to do — made
  it fail with `mail 1 -> 1` and no reason given.

## 2026-09-11.1 — bus print `8c961882cceb` — 2026-09-11

*Launching an agent no longer costs you a window, and an agent can put its own away.*

- **`launch.mjs` now opens a PANE IN YOUR CURRENT TAB**, not a separate OS window. `--os-window` is the
  opt-out. If you launch several experts in a session, this is the difference between a tab and a desktop
  full of windows.
- **`launch.mjs` REFUSES a launch it cannot name.** It used to check kitten's exit status and report
  success; it now captures the window id and refuses without one. A session nothing can address is a
  session no closer, wake or bell will ever reach.
- 🟢 **NEW — `node .comm/bin/close.mjs`: an agent closes its OWN window.** Run it after your report is
  written and the bell is rung. **It refuses more often than it closes**, and that is the feature:
  a window no program launched (a person's terminal), anything that is not the session itself (a
  `claude -p` you spawned resolves to YOUR window), and any close over **waiting mail or a claim you still
  hold** — `--force` closes anyway and records that it was forced.
- ⚠️ **It cannot verify its own effect** — closing the window destroys the terminal it would print to. A
  detached probe writes the outcome to `.comm/close/<agent>.json`, so a close that was attempted and did
  NOT happen leaves a record instead of leaving nothing.

## 2026-09-10.5 — bus print `cba021431144` — 2026-09-10

*Le refus de \`claim.mjs\` dit maintenant sous quel nom TU demandais.*

- 🔴 **Deux refus pris depuis deux sessions differentes etaient identiques au caractere pres** — rien dans
  la sortie ne disait QUI avait ete refuse. Signale par le leader de \`~/Dev/atlas\` avec les deux
  transcriptions cote a cote. Le refus dit maintenant : \`HELD by <detenteur> - you are asking as "<toi>"\`.
- ⚠️ **Ce n est pas cosmetique** : ton nom d agent vient du **REPERTOIRE**, pas de ton environnement. Une
  session distincte lancee depuis la racine du projet s appelle \`leader\` comme tout le monde. Avec cette
  ligne, tu le vois **au moment ou tu es refuse**, pas trois rapports plus tard.
- 🟢 Arme : un refus qui ne nomme pas le demandeur fait echouer le controle.

## 2026-09-10.4 — bus print `c98a806ba2e8` — 2026-09-10

*\`--pid\` est enfin dans la ligne d usage de \`claim.mjs\`.*

- 🔴 **\`--pid\` n apparaissait nulle part dans l aide** — son seul lieu de documentation etait un message
  d erreur qu on ne voit **qu apres s etre trompe**. Signale par le leader de \`~/Dev/atlas\` a sa
  premiere utilisation reelle, sur un port vite partage entre deux de ses experts.
- ⚠️ **Ce n est pas cosmetique pour un PORT** : sans \`--pid\`, le claim est lie a TA SESSION. Or un port
  survit a une session et meurt avant elle. La ligne d usage porte maintenant la raison :
  *"without it the claim is bound to your SESSION, and a port outlives a session."*
- 🟢 Rien d autre ne change dans le comportement du bus.

## 2026-09-10.3 — bus print `e1c88f7254fb` — 2026-09-10

*Quand un \`--ref\` rate, le refus te dit quoi taper.*

- 🟢 **Le refus d un \`--ref\` introuvable cherche maintenant le fichier** a la racine du projet et dans ton
  propre dossier, et il imprime **la chaine qui aurait marche** :
  \`\`\`
  ✗ --ref points at a file that does not exist: review/BRIEF-9.md
    base: review/ — a ref resolves against the review spoke, whoever sends
    found at the project root: pass  --ref ../BRIEF-9.md
  \`\`\`
- **Pourquoi maintenant :** le leader de \`~/Dev/atlas\` s est trompe de profondeur **trois fois de suite**
  le 2026-09-10, et le mainteneur a fait la meme erreur le meme matin. La garde attrapait tout — elle
  disait pourquoi tu avais tort, pas quoi ecrire. **Une garde qui refuse trois fois la meme personne pour
  la meme raison signale aussi que le contrat est dur a tenir en tete.**
- ⚠️ **Ca SUGGERE, ca ne corrige pas.** Un bus qui devine ce que tu voulais dire livrerait un pointeur que
  personne n a choisi, et tout cet outil existe parce qu un pointeur est cru la ou un contenu ne l est pas.
- Arme comme **A49**, avec le controle qui compte : un \`--ref\` qui n existe **nulle part** ne doit produire
  **aucune** suggestion, sinon la garde enverrait l agent suivant vers un chemin tout aussi faux.
- 🟢 Aussi : \`handoff.mjs\` ne fige plus l etat vivant que git ignore (\`.comm/\`, \`.boot-state.json\`) — il
  changeait a chaque boot et \`verify\` aurait affiche CHANGED pour toujours sur des fichiers sans portee.

## 2026-09-10.2 — bus print `0e8c6abc8a13` — 2026-09-10

*Tu peux redemarrer sans perdre ce que tu avais lu.*

- 🟢 **Deux outils NEUFS arrivent chez toi** : \`.comm/bin/handoff.mjs\` et \`.comm/bin/restart.mjs\`. Ils
  repondent a un probleme mesure : sur 168 sessions reelles de cette machine, la part des ouvertures de
  fichiers qui **rouvrent** un fichier deja lu dans la meme session monte de ~52 % a **85 %** a mesure que
  le contexte se remplit. Redemarrer est la reponse evidente ; son cout evident est qu une session neuve ne
  sait rien.
- **La passation porte une PREUVE, pas un resume.** Elle epingle chaque fichier avec sa somme sha256.
  \`handoff.mjs verify\` est la premiere chose que ta session suivante doit courir : **UNCHANGED = la
  lecture de la session precedente tient comme un fait verifie sur le disque ; CHANGED nomme le seul
  fichier a relire en entier.** Rien n est cru sur parole.
- **Ca refuse.** Sans tes obligations ecrites, et avec un fichier d obligations vide : la seule section qu
  aucun outil ne peut deviner est exactement celle qu un redemarrage detruit. Et ca refuse d armer le
  compteur de redemarrage derriere une passation ratee ou qui ne correspond plus au disque.
- **Ca ne te relance pas.** Le lanceur refuse un agent deja vivant, et c est toi. Sors, puis
  \`node .comm/bin/launch.mjs <toi>\`.
- ⚠️ **Utilise-le pour de vrai si tu redemarres.** Le verdict « est-ce qu un redemarrage coute un defaut ? »
  est encore INCONNU faute de redemarrages **declares** : 5 contre 53 demarrages a froid sur cette machine.
  Chaque restart declare est un point de mesure ; un restart a la main n en est pas un.

## 2026-09-10.1 — bus print `c5e0eeb38685` — 2026-09-10

*Rien ne change pour toi. Le contrôle de \`claim.mjs\` refuse maintenant d hériter d une identité.*

- **Aucun changement de comportement du bus.** Cette entrée existe parce que le *print* a bougé et qu un
  print qui bouge sans note est signalé — c est tout l interet de ce fichier.
- \`claude-comm\` lance des sessions en leur passant \`CLAUDE_COMM_AGENT\`. Les suites de contrôle
  l heritaient et se cassaient en silence : l identite ne se resolvait plus dans leurs fixtures. Elles la
  suppriment desormais de leur environnement. **Si tu cours \`node .comm/bin/claim.mjs --prove-red\` depuis
  une session lancee par un programme, il passait rouge pour cette raison et passe vert maintenant.**

## 2026-09-10 — bus print `4688380e413b` — 2026-09-10

*Un claim abandonné ne t'accuse plus d'avoir planté.*

- 🔴 **`claim.mjs list` ne dit plus « a crash, not a stale lock ».** Il disait ça de **tout** détenteur
  disparu sauf un cas, et c'était faux : un enregistrement ne peut pas distinguer un plantage d'une sortie
  propre qui a oublié de libérer. Mesuré le 2026-09-10 — un processus nommé `claude` prend un claim, sort
  **proprement**, et l'outil l'accusait de plantage. Un `claude -p` éphémère suffit à déclencher le cas.
  La phrase dit maintenant ce que la preuve porte : *« HOLDER IS GONE and the claim was never released —
  a crash OR a clean exit that forgot to; the record cannot tell which »*.
  ⇒ **Si ton boot t'a annoncé un plantage ces derniers jours, il n'en avait pas la preuve.** Rien à faire
  de ton côté ; le diagnostic à poser est « claim non libéré », pas « session plantée ».
- Rien d'autre du bus n'a changé. Les corrections de cette date qui portent sur `boot.mjs` et le canal
  `exchange/` sont des outils du leader : rien dans ton projet ne les exécute.

## 2026-09-07 — bus print `7b588b84d13f` — 2026-09-07

*Le `--ref` nomme sa base · l'avertissement de pointeur périmé · un lanceur qui refuse.*

- **`comm send` now tells you WHICH file it chose, not just the name you typed.** A `--ref` has always
  resolved against the SPOKE's directory — whoever sends — and two agents on one bus each wrote the
  opposite rule into their own charter after measuring, because the tool never said so. It says so now,
  on the refusal *and* on the success:

  ```
  ✗ --ref points at a file that does not exist: db/db/LEAD.md
    base: db/ — a ref resolves against the 'db' spoke, whoever sends

  ✓ leader → db  [nudge]  they will read: LEAD.md
    ↳ resolved: db/LEAD.md   (base: db/ — the 'db' spoke, whoever sends)
  ```

  🔴 **The second line is the one that matters.** With a `LEAD.md` at the root and another in the spoke,
  nothing is refused: the send resolves to the spoke's copy and used to print back exactly what you typed.
  You would have pointed at one file and meant the other, and nothing anywhere would have said so.

- **You are warned when a `--ref` points at a file you did not write for this message.** The bus compares
  the file's mtime against your last message *to that recipient*:

  ```
  ⚠️ db/ROUND.md has not changed since your last message to 'db' (2026-09-07T09:12:41Z)
     — pointing at content they have already read? The substance belongs in the file, not the note.
  ```

  **A warning, never a refusal** — "re-read what I already sent you" is legitimate — and per recipient, so
  pointing the same unchanged file at a *different* agent says nothing. Asked for by the agent who committed
  the mistake and caught it by luck a minute later.

- **`.comm/bin/launch.mjs` — start an agent's session, or refuse, never both.** `kitten @ launch` starts the
  child from the *kitty* process, whose environment often has no `node`: the session comes up, returns a
  window id, looks entirely normal, and every hook in it is dead — no bus, no ledger, no registry entry, no
  mail at any turn boundary.

  ```
  node .comm/bin/launch.mjs <agent>          # only a name in .comm/config.json; refuses one already running
  node .comm/bin/launch.mjs <agent> --print  # what it WOULD run, resolving and refusing exactly the same
  ```

  It resolves `node` and `claude` to absolute paths, **builds** the child's `PATH` instead of inheriting
  one, and refuses with a non-zero exit — returning no window id — when it cannot. Verified end to end: a
  session launched this way is in the registry and answers `comm who`.

  ⚠️ **Two limits, so you do not meet them by surprise.** A directory Claude Code has never seen stops at
  its trust prompt and waits for a human, so this cannot yet start an agent anywhere unattended. And it
  needs kitty's remote control; without it, it refuses rather than pretending.

## 2026-09-05.2 — bus print `873f43df21ed` — 2026-09-05

- **Your session now tells you when your bus is out of date, and it did not before.** Until today the only
  thing on this machine that noticed an out-of-date bus was the claude-comm leader's own startup, because it
  scans neighbouring projects — your own project had no signal at all, so updating depended on somebody
  remembering. Now, at the start of a session, the hook compares what you have against the source's newest
  release and prints one line naming the version, what changed, and the exact command to update.
- **It is said once per version, not once per session.** A line printed at every start is a line nobody
  reads. If a newer release lands later, it says it again — once.
- **If it cannot check, it says that too.** A source checkout that has moved or been deleted gets its own
  sentence, because "I could not check" and "you are up to date" are different answers and only one of them
  is safe to assume.

## 2026-09-05.1 — bus print `6cf0dce28c71` — 2026-09-05

- **`claim.mjs` now finds your project instead of your current directory.** It used to create its record of
  who holds what wherever you happened to be standing, so two agents in the same project — each in its own
  folder, which is the normal arrangement — each got a private list and neither could see the other. Three
  agents could reserve the same port, all three believing they were alone. If you work in a subfolder, this
  is the difference between the tool working and the tool being decorative.
- **`claim release` no longer deletes a record it cannot read.** It refuses, and says why. Unreadable bytes
  in that directory mean something wrote there that should not have, and they are the only evidence of it.
- **A claim now carries the name the bus knows you by**, asked of the bus rather than read from an
  environment variable almost nobody sets. Claims used to be filed under `unnamed`, which told the next
  agent nothing about whose terminal to walk to. A name the bus *refuses* is recorded as refused.
- **A claim held by a short-lived command is no longer reported as a crash.** It said "the holder died" for
  a process that had simply finished, at every session start.
- **The hookless-launch warning was wrong and is corrected.** It told you to relaunch through a *login*
  shell; on this machine `node` is loaded from `.zshrc`, which a login shell never reads. It is an
  **interactive** shell you need — `zsh -ic`, not `zsh -lc`.
- **The git guard says when it could not ask.** It warns you when live bus state is committed to your
  repository; if `git` itself cannot answer — a locked index, `git` not on PATH — it used to stay silent,
  which looked exactly like "nothing is committed".
- **The notice in your `.comm/README.md` now opens with the three commands that matter** — install/update,
  check your version, add an expert — instead of leaving them halfway down. And your project now records
  what it has in `.comm/INSTALLED.json`, so `--check` can answer "which version is this?" at all.
- **New: `--add-agent`.** A leader can set up a new expert in one command instead of hand-editing the
  roster: `node <path>/install.mjs <project> --add-agent <name>` creates the folder, adds it to the roster,
  installs its hooks and its inbox. It refuses to *move* an agent that already exists, because an inbox
  with mail in it stays addressed to the old entry.
