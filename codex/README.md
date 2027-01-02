# A team of Codex on the bus

A leader at the root of a project, chiefs and experts in their own folders, each a Codex window, writing to each other through
the project's bus (`.comm/`). Written for Codex 0.180.0 on Linux, windows in kitty; needs `bwrap` (bubblewrap). Messages on screen are
in French.

## Install

```sh
node codex/rules.mjs <project> [<project>...]
rm -f ~/.local/bin/leader
printf '%s\n' '#!/bin/sh' 'exec sh ~/.local/share/claude-toolbox/codex/current/leader.sh "$@"' > ~/.local/bin/leader && chmod 755 ~/.local/bin/leader
```

A project is a name under `~/Dev`, or a path; the list replaces the last one: give them all. `leader` is a small file of its own; what
stood there goes first, since a link of an older install would be written through.

The first command copies the programs where no window can write (`~/.local/share/claude-toolbox/codex/<print>/`, `current`
pointing at it; the copy is the one `start.sh` makes) and writes `~/.codex/rules/toolbox.rules`. Run it again after an
update of these programs (`leader` says so when the rules do not know the copy a letter will name); `--check` says what differs.
The windows never ask to update Codex. To update it on purpose: close them all, `codex update`, then `leader` again; all of this
was checked on 0.180.0 only.
In `.comm/config.json`: `"program": {"*": "codex"}`; optionally `"codex": {"*": {"model": "...", "effort": "..."}, "<agent>": {...}}`
(without it, Codex's own defaults).

Codex asks you once, in each folder, whether you trust it: the project's, and each agent's folder that is not inside a trusted
git repository. Nobody answers for you; `open.sh` refuses and gives the command.

## The four gestures

| who | types | what happens |
| --- | --- | --- |
| you | `leader` · `leader <name>` · `leader .` | the Codex that leads, in this terminal; the bridges start. `leader --reprendre`: the same conversation again |
| leader, chief | `sh <current>/open.sh <project> <agent> ["first words"]` | the agent's window, minimized, never taking the keyboard |
| leader, or who opened | `sh <current>/close.sh <project> <agent>` | closed, if at rest and no letter waits |
| a Codex that would lead | `sh <current>/leader-window.sh <project>` | one line: `AUCUNE`, `OUVERTE : conversation …, depuis …`, or `INCONNU` (never read it as "nobody") |
| any agent | `sh <current>/bus.sh send <agent> --ref <file> --note "..."` | a letter (`inbox`, `sent`, `log`, `who`, `whoami` too; `claim take\|release\|list`) |

`<current>` is the full path `/home/<you>/.local/share/claude-toolbox/codex/current`, `<project>` the project's full path. A
rule matches a command as it is written: type the full path, one command alone, no pipe, no `>`, no `$` or backquote. A `--ref` is
an absolute path, or relative to your own folder.

**Every agent's page (its `AGENTS.md`) must say two lines**: *termine ton tour ; ton courrier arrive entre deux tours : n'attends jamais dedans*, and who is
above it: *ton supérieur est `<agent>` : tu lui réponds par lettre*. Without the second, a real Codex wrote its answer and did not send it, twice of two.

Only those commands run outside the sandbox without being judged. A commit, a push, an install and anything else go to Codex's
reviewer, which reads what you allowed in the project's `AGENTS.md`. The leader's window can write that file: known and
accepted, every change of it is a commit that is seen.

The reviewer and the effort reach a window by a profile, `~/.codex/claude-comm-[<effort>-]review.config.toml`, made when
absent. A model or effort chosen with `/model` in such a window is saved there; if `leader` or `open.sh` then refuses the
file, delete it: it is made again.

Limits of `open.sh`: six agent windows on the machine (the leaders' not counted), 1 500 MB free, never the leader's.
`close.sh` cannot see what is being typed in a window: a draft is lost. It refuses a window you opened by hand (`/quit` there),
one that moved to another conversation (`/new`, `/clear`, `/resume`), one that still runs something started since its opening
(a build, a long test: it is named; `/stop` there ends it), and whatever it cannot prove.

## Where a window writes

In its folder and in `.tmp` there. Its `.tmp`, and in the window of whoever is above the `.tmp` of each agent below, is held:
while a command or a job of that window runs, neither it nor a folder on the way to it can be moved, removed or turned into a
link. The folders below are otherwise as they were: their repository, `.codex`, `.agents` and `.aws` are writable from above.
What is left:

- A window holds the folders the roster listed when it opened. After `add` or a change of folder, close the windows above
  (the leader's: `/quit`) and open them again.
- Only a window holds. A program outside every sandbox, or a Codex opened by hand, can still swap a folder: a `.tmp` swapped
  so makes every command of that window fail, a whole folder swapped so is written through.
- A job left running with an emptied environment, started before the opening was over, is not seen by `close.sh`.
- A folder of the roster that is a link is refused, and so is every window above it, the leader's too: take the link out of
  the roster.
- An agent's folder removed from outside while a window above stands cannot be made again from that window: open it again.
- A `.tmp` below turned into a link from outside stops every command of the windows above too.
- A plain window on a project that another program leads writes in the whole root and holds nothing.

## When a letter does not arrive

1. Is the agent's window open? A letter waits in the inbox until it is (`node .comm/bin/comm.mjs inbox <agent>`, from the project).
2. Is its turn over? A letter enters between two turns; after an Esc, at the end of the next one.
3. Does its bridge run? `sh <current>/start.sh <project> --list`, and its log: `<project>/.comm/bridge/<agent>.log`.
4. Is the project's consent given and `"program"` right? `node <project>/.comm/bin/config.mjs --file <project>/.comm/config.json`.
5. Start over: `/quit` in the window (or `close.sh`), then open it again. The letter is not lost.

## Take it all away

```sh
rm ~/.codex/rules/toolbox.rules ~/.local/bin/leader ~/.codex/claude-comm-*review.config.toml
sh ~/.local/share/claude-toolbox/codex/current/start.sh <project> --all --stop
rm -r ~/.local/share/claude-toolbox/codex ~/.local/state/claude-toolbox
```

The second line is typed once for each project, before the programs are removed. In a project, once every window is closed, what was made for the windows can be removed: the empty folders `.agents .aws .codex
.claude .tmp` and `.mcp.json`, at the root and in each agent's folder; in each agent's folder the empty `.comm` too (**never the
root's**, which is the bus); and the lines added to `.git/info/exclude` (`.tmp/` and each `/…/.mcp.json`).

## What each rule lets its arguments do

- `bus.sh`: the project and the name are those the window was opened with (`TOOLBOX_ROOT`, `CLAUDE_COMM_AGENT`), never the folder
  it runs the command in; a window opened otherwise is refused. The bus then runs behind a wall: everything is read-only but that
  project's `.comm`, so whatever a window has laid there (a link, a file) nothing outside it is written, renamed or deleted. It
  signs with its own name (`--from` is the leader's only). `inbox` can move an unreadable letter aside; `claim release --force`
  takes another's claim; `--root` is refused. `comm.mjs` and `claim.mjs` themselves stay inside the sandbox.
  The bus knows whether a Claude runs, not a Codex: after a letter to a Codex, and on its lines of `who`, the word is
  `state.mjs`'s, run outside the wall from the installed copy's own code (`--bus`), never from the project's `.comm`.
  In `sent`, a letter that waits for a Codex is only « pas encore lue ».
- `open.sh`, `close.sh`: the project is fixed in the rule; the program judges the rest. `leader-window.sh`: reads only.
- `sh` is pinned to its real paths: a file of that name written by a window stays in the sandbox.

Rules of your own in `~/.codex/rules/` add to these. One that allows a program without its full path also allows any file of
that name, and one that allows a tool able to write or run anything opens the sandbox by itself: read yours.

## Arms

From the repository, set `TMPDIR=/var/tmp/<yours>` outside every project, with no bus above it, for the gate and these checks.
For a private folder, run `export TMPDIR=$(mktemp -d /var/tmp/claude-toolbox-XXXXXXXX)` in a shell outside the sandbox: inside it, `/var/tmp` is read-only. Use the same precaution for `BENCH_BASE` if set.

Run `sh codex/test-bridge.sh` for the bridge and `bash codex/test-state.sh` for the state command.
Then run `python3 -I codex/test-state-bridge.py` to compare the state with what the bridge delivers.

Run `node test/selftest-codex.mjs --local` first (about half a second). Run it again without flags, then with `--prove-red`.
Both longer trials need a real `codex` on `PATH` and use a stand-in model. They check that each letter reaches the Codex conversation and the model exactly once.
The plain trial sends another letter after 13 seconds of rest. With `--prove-red`, mail must stay pending without the bridge and arrive when it starts.
The plain trial took 75 s and `--prove-red` took 99 s on the test machine.
Each successful trial prints its elapsed time in milliseconds.
`sh codex/test-windows.sh` (false `codex` and `kitten`, no window); sections `open profile guards close window leader bus rules`, and `held`
and `bench`, which need a real 0.180.0 and a stand-in model (their header); without them `held` says it was not played.
