#!/bin/sh
# Installs the programs where no sandbox writes, then one user service for each Codex agent: back after a reboot, restarted if it falls.
#   sh start.sh <project> <agent>                  that agent's bridge (the leader too, when it runs on codex)
#   sh start.sh <project> --all                    every agent of the roster whose "program" is codex; takes away the services of who left it
#   sh start.sh <project> <agent>|--all --stop     stops and takes the service away (its state and log stay in <project>/.comm/bridge)
#   sh start.sh <project> --list                   which bridges run, since when, from which copy
#   sh start.sh --install                          only installs the copy, and prints its folder
# THE COPY: ~/.local/share/claude-toolbox/codex/<12 first of its print>/, these programs and the bus's files in bus/. Written beside, then
# renamed; an older copy is left; one whose print is no more its name (a file lost) is put aside. NOT in agents.slice. The locks: one start.sh at a
# time; one bridge an agent, whoever starts it.
H=$(cd "$(dirname -- "$0")" && pwd); BASE=$HOME/.local/share/claude-toolbox/codex; D=$HOME/.config/systemd/user

# N2: one at a time: two at once wrote the same .tmp files
[ "$2" = --list ] || { mkdir -p "$BASE" && exec 9> "$BASE/.lock" && flock -w 60 9 || { echo "✗ $BASE/.lock cannot be taken: another start.sh?" >&2; exit 1; }; }

print_of() { (cd "$1" && find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-12); }
# the bus's files: those of the copy we stand in, else those the installer names in this repository
install_copy() {
	# N3: from a copy that lost a file, no new and smaller one
	# by the real folder: rules.mjs makes `current` a link to a copy
	h=$(cd "$H" && pwd -P); case "$h" in "$(cd "$BASE" 2> /dev/null && pwd -P)"/????????????) [ "$(print_of "$h")" = "${h##*/}" ] || { echo "✗ this copy lost or changed a file ($h): install from the repository" >&2; return 1; };; esac
	if [ -f "$H/bus/comm.mjs" ]; then bus=$H/bus; names=$(cd "$bus" && ls)
	else bus=$H/../bin; names=$(sed -n 's/^const BUS_FILES = \[\(.*\)\]$/\1/p' "$H/../install.mjs" | tr -d '",'); fi
	[ -n "$names" ] || { echo "✗ the list of the bus's files cannot be read" >&2; return 1; }
	mkdir -p "$BASE" && t=$(mktemp -d "$BASE/.new-XXXXXX") && [ -n "$t" ] && mkdir "$t/bus" || return 1
	for f in "$H"/*.mjs "$H"/*.sh "$H"/README.md; do case "${f##*/}" in test-*|mutate-*|'*'.*) continue;; esac; cp "$f" "$t/" || return 1; done
	for f in $names; do cp "$bus/$f" "$t/bus/" || return 1; done
	print=$(print_of "$t") && [ -n "$print" ] || return 1
	# N3: a copy already there is good only if its print is still its name
	if [ -d "$BASE/$print" ] && [ "$(print_of "$BASE/$print")" != "$print" ]; then
		aside=$(mktemp -d "$BASE/.bad-XXXXXX") && [ -n "$aside" ] && mv -T "$BASE/$print" "$aside/$print" || return 1
		echo "copy $print had lost or changed a file: put aside in $aside" >&2
	fi
	[ -d "$BASE/$print" ] || mv -T "$t" "$BASE/$print" 2> /dev/null
	[ ! -d "$t" ] || rm -rf "${t:?}"
	[ -f "$BASE/$print/bridge.mjs" ] || return 1
	COPY=$BASE/$print
}
if [ "$1" = --install ]; then install_copy && echo "$COPY"; exit; fi

P=$(readlink -f "${1:?}") && WHAT=${2:?} || exit 2
PN=$(basename "$P" | tr -c 'A-Za-z0-9\n' -)
unit() { U=codex-bridge-$PN-$1.service; DEAD=codex-bridge-$PN-$1-dead.service; }
ours() { for f in "$D/codex-bridge-$PN"-*.service; do [ -f "$f" ] && grep -qxF "WorkingDirectory=$P" "$f" || continue; f=${f##*/codex-bridge-$PN-}; echo "${f%.service}"; done; }
drop() { unit "$1"; systemctl --user disable --now "$U"; rm -f "${D:?}/$U" "${D:?}/$DEAD"; }
# the roster, by the bus's own reading of "program": first word the leader, then "name:program" for each agent
roster() {
	b=$H/bus; [ -f "$b/session-registry.mjs" ] || b=$H/../bin
	# the registry is the SECOND argument: as the first, it takes itself for the program run and prints its sessions
	node --input-type=module -e 'import { readFileSync } from "node:fs"; import { pathToFileURL } from "node:url"
const { programFor } = await import(pathToFileURL(process.argv[2])); const c = JSON.parse(readFileSync(process.argv[1], "utf8"))
console.log([c.leader, ...Object.keys(c.agents).map((a) => `${a}:${programFor(c, a)}`)].join(" "))' "$P/.comm/config.json" "$b/session-registry.mjs"
}

if [ "$WHAT" = --list ]; then
	have=$(ours)
	for A in $have; do unit "$A"
		echo "$A: $(systemctl --user show -p ActiveState --value "$U") since $(systemctl --user show -p ActiveEnterTimestamp --value "$U"), copy $(sed -n "s|^ExecStart=.* $BASE/\([0-9a-f]*\)/bridge.mjs .*|\1|p" "$D/$U")"; done
	R=$(roster) || exit 1
	for x in ${R#* }; do A=${x%:*}; [ "${x##*:}" = codex ] || continue; echo "$have" | grep -qxF "$A" || echo "$A: NO bridge: its mail waits"; done
	exit 0
fi

if [ "$3" = --stop ]; then
	if [ "$WHAT" = --all ]; then list=$(ours); else list=$WHAT; fi
	bad=0
	for A in $list; do
		case "$A" in *[!A-Za-z0-9_-]*) echo "✗ not a plain name: $A"; exit 2;; esac
		unit "$A"
		[ ! -f "$D/$U" ] || grep -qxF "WorkingDirectory=$P" "$D/$U" || { echo "✗ $U serves another project whose folder has the same name, and is left: $(sed -n 's/^WorkingDirectory=//p' "$D/$U")"; bad=1; continue; }
		drop "$A"; echo "$U: stopped"
	done
	systemctl --user daemon-reload || exit 1; exit $bad
fi

R=$(roster) || { echo "✗ the roster of $P cannot be read"; exit 2; }
LEADER=${R%% *}
if [ "$WHAT" = --all ]; then
	list=; for x in ${R#* }; do [ "${x##*:}" = codex ] && list="$list ${x%:*}"; done
	for A in $(ours); do case " ${R#* } " in *" $A:"*) ;; *) drop "$A"; systemctl --user daemon-reload; echo "$U: its agent left the roster, taken away";; esac; done
	[ -n "$list" ] || { echo "no agent of $P runs on codex: nothing to start"; exit 0; }
else
	list=$WHAT
	case " ${R#* } " in *" $WHAT:"*) ;; *) echo "✗ '$WHAT' is not on the roster of $P"; exit 2;; esac
	case "$WHAT $R " in "$LEADER "*" $WHAT:codex "*) ;; "$LEADER "*) echo "✗ '$WHAT' leads and does not run on codex: its mail is its own session's"; exit 2;; esac
fi
N=$(command -v node) && C=$(command -v codex) || { echo "✗ node or codex is not on PATH"; exit 2; }
W=$(dirname "$N"):$(dirname "$C"):$HOME/.local/bin:$HOME/.local/kitty.app/bin:/usr/local/bin:/usr/bin:/bin   # not this session's own PATH
install_copy || { echo "✗ the copy could not be installed under $BASE"; exit 1; }
case "$P$COPY$N$C$W" in *[\ \"%\$\\]*) echo "✗ a path holds a character a unit file would read otherwise"; exit 2;; esac
mkdir -p "$P/.comm/bridge" "$D" || exit 1

bad=0; started=; new=
for A in $list; do
	case "$A" in *[!A-Za-z0-9_-]*) echo "✗ not a plain name: $A"; bad=1; continue;; owner|*-dead) echo "✗ '$A' can have no bridge: 'owner' and '*-dead' are names the bridge's own files use"; bad=1; continue;; esac
	unit "$A"
	if [ -f "$D/$U" ] && ! grep -qxF "WorkingDirectory=$P" "$D/$U"; then echo "✗ $U serves another project whose folder has the same name: $(sed -n 's/^WorkingDirectory=//p' "$D/$U")"; bad=1; continue; fi
	cat > "$D/$DEAD.tmp" <<X && mv "$D/$DEAD.tmp" "$D/$DEAD" || exit 1
# Written by start.sh: what $U starts when it fails.
[Unit]
Description=Claude Toolbox: tells the owner that a bridge stopped ($A, $(basename "$P"))
[Service]
Type=oneshot
Environment=PATH=$W
ExecStart=/bin/sh -c "\"\$\$1\" \"\$\$2/bridge.mjs\" --dead --root \"\$\$3\" --agent \"\$\$4\" && exit 0; f=\"\$\$6/claude-toolbox-dead-\$\$5-\$\$4\"; [ \"\$\$(cat \"\$\$f\" 2>/dev/null)\" = \"\$\$(date +%%F)\" ] && exit 0; notify-send -u critical -a 'Claude Toolbox' -- \"Codex · \$\$5\" \"Le programme qui porte les messages de « \$\$4 » s'est arrêté et ne peut plus se relancer : ce qu'il lui faut n'est plus là. Demandez à Codex, dans une fenêtre du projet, de réinstaller le transport du courrier.\" && date +%%F > \"\$\$f\"" sh $N $COPY $P $A $PN %t
X
	cat > "$D/$U.tmp" <<X || exit 1
# Written by start.sh. To take it away: sh $COPY/start.sh $P $A --stop
[Unit]
Description=Claude Toolbox: carries mail between the bus and Codex ($A, $(basename "$P"))
ConditionPathExists=$P/.comm/config.json
StartLimitIntervalSec=0
OnFailure=$DEAD
[Service]
WorkingDirectory=$P
Environment=PATH=$W
ExecStart=/usr/bin/flock -n $P/.comm/bridge/$A.lock $N $COPY/bridge.mjs --root $P --agent $A --bus $COPY/bus --codex $C
Restart=on-failure
RestartSec=30
SuccessExitStatus=75
RestartForceExitStatus=75
MemoryMax=800M
Nice=10
[Install]
WantedBy=default.target
X
	if cmp -s "$D/$U.tmp" "$D/$U" && systemctl --user is-active --quiet "$U"; then rm -f "${D:?}/$U.tmp"; echo "$U: already runs"; continue; fi
	mv "$D/$U.tmp" "$D/$U" || exit 1
	new="$new $U"
done
systemctl --user daemon-reload || exit 1
for U in $new; do systemctl --user enable --quiet "$U" && systemctl --user restart "$U" && started="$started $U" || { echo "✗ $U not started"; bad=1; }; done
[ -z "$started" ] || sleep 1.5
for U in $started; do printf '%s: ' "$U"; systemctl --user is-active "$U" || bad=1; done
echo "copy: $COPY"
exit $bad
