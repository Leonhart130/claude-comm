/**
 * Claude Toolbox PORT JUDGE, the scenarios of `cd-guard` (bin/cd-guard.mjs): the hook played whole on each kind of call, then
 * its function on commands mixed from the pieces its header names (--many, or the scenarios' own seeds). No `$D`, `$H`,
 * `$P0` in a command: the judge writes paths there, on both sides.
 */
import { spawnSync } from "node:child_process"
import { S, any, random } from "./core.mjs"

const call = (command, more = {}) => ({ args: [], stdin: { tool_name: "Bash", tool_input: { command }, ...more } })
const raw = (stdin, ...args) => ({ args, stdin })
const S1 = "d=$(mktemp -d)"

// each fixed entry with the decision it is there for: asserted on what Node's function says (`shows`), and the two
// programs are compared whole, by the function and by the hook
const decided = (title, refused, ...commands) => S(title, { steps: [{ probe: "bareCd", lines: commands.map((c) => [c]) }, ...commands.map((c) => call(c))], shows: [new RegExp(`^${(refused ? '\\{"name":[^\\n]*\\}\\n' : "null\\n").repeat(commands.length)}\\n`)] })

const SCENARIOS = [
	decided("refused, the plain form", true, "d=$(mktemp -d)\ncd $d\ngit init", "d=$(mktemp -d /tmp/x-XXXXXX); cd \"$d\" && git add .", "d=\"$(mktemp -d)\" && cd ${d}", "w=`mktemp -d`\ncd \"${w}\"", "export d=$(x); cd -- \"$d\"", "d=$(x);cd\t--\t$d;ls", "d=$(x)&cd $d&", "d=$(x)|cd $d|cat", "(d=$(x); cd $d)", "{ d=$(x); cd $d; }"),
	decided("allowed, tested or not a substitution", false, `${S1}\n[ -n "$d" ] && cd $d`, `${S1}\n[ -d $d ] || exit 1; cd $d`, `${S1}\n[[ -z "\${d}" ]] && exit; cd $d`, `${S1}\ntest -n "$d" && cd $d`, `${S1}\n[ ! -d "$d" ] && exit\ncd $d`, `${S1}\n: "\${d:?}"\ncd $d`, `${S1}\ncd "\${d:?}"`, "d=/tmp/x; cd $d", "d=$((1+2)); cd $d", "d=$(x); d=/tmp; cd $d", "d=/tmp; cd $d; d=$(x)", "cd /tmp", "ls", "", "d=$(x) d=\"$(y)\"; test ! -z ${d}; cd ${d}", "test=$(x); test -n \"$test\"; cd $test"),
	decided("refused: the tests it does not read", true, `${S1}\n[ "$d" ] && cd $d`, `${S1}\n[ -e "$d" ] && cd $d`, `${S1} || exit\ncd $d`, `set -e\n${S1}\ncd $d`, `${S1}\ncontest -n $d; cd $d`, `${S1}\n[ -n "$dd" ]; cd $d`, `${S1}\n[-n "$d"]; cd $d`, "d=$(x); test -n $d_; cd $d"),
	decided("refused: a test before the variable is set again does not count", true, "d=$(x)\n[ -n \"$d\" ]\nd=$(y)\ncd $d"),
	decided("allowed: the forms it does not cover", false, `${S1}\ncd $d/sub`, `${S1}\ncd -P $d`, `${S1}\nbuiltin cd $d`, `${S1}\ncommand cd $d`, `${S1}\n\\cd $d`, `${S1}\n! cd $d`, `${S1}\nif cd $d; then :; fi`, `${S1}\npushd $d`, `${S1}\ngit -C $d init`, "cd $(mktemp -d)", `${S1}\ne=$d; cd $e`, "read d; cd $d", `${S1}\nathen cd $d`, `${S1}\ncd$d`, `${S1}\ncd $dx`, `${S1}\ncd "$d`, `${S1}\ncd $d"`, `${S1}\ncd "\${d}x"`, `${S1}\ncd \${d}x`, "xd=$(x); cd $d", "d=$(x); cd $xd", "d=$(x) cd $d"),
	decided("refused: then, do and else start a command", true, `${S1}\nif true; then cd $d; fi`, `${S1}\nfor x in 1; do cd $d; done`, `${S1}\nif false; then :; else cd $d; fi`, `${S1}\nif true; then\tcd $d; fi`, `${S1}\nthen  cd $d`, "d=$(x); x then cd $d"),
	decided("allowed: a word that only ends like them starts none", false, `${S1}\n_then cd $d`, `${S1}\n9do cd $d`),
	decided("refused: what ends the variable", true, `${S1}\ncd $d\u00a0x`, `${S1}\ncd $d\u2028x`, `${S1}\ncd $d\ufeff`, `${S1}\ncd $d&&ls`, `${S1}\ncd $d)`),
	decided("allowed: what does not end it", false, `${S1}\ncd $d\u200bx`, `${S1}\ncd $d>log`, `${S1}\ncd $d#`, `${S1}\ncd $d.`),
	decided("allowed: a heredoc's body is not read", false, `cat <<EOF\n${S1}\ncd $d\nEOF`, `cat <<-EOF\n${S1}\ncd $d\n\tEOF`, `cat << 'EOF' >x\n${S1}\ncd $d\nEOF`, `cat <<"EOF"\n${S1}\ncd $d\nEOF`, `cat <<\\EOF\n${S1}\ncd $d\nEOF`, `cat <<EOF-1.x\n${S1}\ncd $d\nEOF-1.x`, `cat <<A <<B\n${S1}\ncd $d\nA\nB`),
	decided("refused: the command is read again after a heredoc closes", true, `cat <<EOF\nEOF\n${S1}\ncd $d`, `cat <<EOF\nbody\n  EOF\n${S1}\ncd $d`, `${S1}\ncat <<EOF\ncd $d\nEOF\ncd $d`),
	decided("refused: a heredoc that does not close as written", true, `cat <<EOF\n${S1}\ncd $d\nEOF `, `cat <<EOF\n${S1}\ncd $d`, `cat <<EOF\n${S1}\ncd $d\nE\n${S1}\ncd $d`, `cat <<'EOF'\n${S1}\ncd $d\nE`, `cat <<'EOF\n${S1}\ncd $d\nEOF`, `cat <<9\n${S1}\ncd $d\n9`, `cat <<\n${S1}\ncd $d`),
	decided("allowed: what still closes one (a start of an unquoted word, a return on the opening line, a shift read as one)", false, `cat <<EOF\n${S1}\ncd $d\nEOFX\nEO\n`, `cat <<EOF\rx\n${S1}\ncd $d\nEOF`, `echo $((1<<n))\n${S1}\ncd $d\nn`),
	decided("refused: a here-string opens no body", true, `grep x <<<abc\n${S1}\ncd $d\nabc`, `grep x <<< "$v"\n${S1}\ncd $d`, `cat <<<<x\n${S1}\ncd $d\nx`),
	decided("refused: only in a comment", true, "# d=$(x); cd $d"),
	decided("allowed: the name right after a quote is not seen", false, "echo 'd=$(x); cd $d'", "git commit -m \"d=$(x)\ncd $d\""),
	decided("refused: the sentence keeps what was typed", true, "T_1=$(x); cd   --  \"${T_1}\"", "_=$(x); cd \"$_\"", "é=1; d=$(x); echo é 😀; cd $d"),
	decided("refused: a long command with many heredocs", true, `${"cat <<A\nx\nA\n".repeat(3000)}${S1}\ncd $d`, `${"cat <<ZZ\n".repeat(2000)}${S1}\ncd $d`, `${"d=$(x); cd $d/x; ".repeat(4000)}cd $d`, `cat <<${"a".repeat(20000)}\n${"a".repeat(19999)}\n${S1}\ncd $d`),
	// many `cd` on a variable, each looking back for where it was set and whether it was tested: 100 000 characters of them
	decided("allowed: many `cd` on a variable never taken from $( ), and after two thousand `a=1;`", false, "cd $a;".repeat(17_000), `${"a=1;".repeat(2000)}${"cd $a;".repeat(15_000)}`, `a=$(x); ${"echo y;".repeat(3000)}[ -n $a ]; ${"cd $a;".repeat(12_000)}`),
	decided("refused: the one candidate after a few thousand that pass", true, `${Array.from({ length: 3000 }, (_, i) => `v${i}=$(x); test -n $v${i}; cd $v${i}; `).join("")}z=$(y); cd $z`, `${"d=$(x); [ -n $d ]; cd $d; d=/tmp; cd $d; ".repeat(2000)}z=\`y\`; cd $z`, `a=$(x); [ -n $a ]; ${"cd $a;".repeat(12_000)}b=$(y); cd $b`),
	S("calls that are not a shell command", { steps: [
		{ args: [], stdin: { tool_name: "Read", tool_input: { command: "d=$(x); cd $d" } } },
		{ args: [], stdin: { tool_name: "Bash" } },
		{ args: [], stdin: { tool_name: "Bash", tool_input: { command: 7 } } },
		{ args: [], stdin: { tool_name: "Bash", tool_input: "d=$(x); cd $d" } },
		{ args: [], stdin: { tool_name: ["Bash"], tool_input: { command: "d=$(x); cd $d" } } },
		{ args: [], stdin: { tool_input: { command: "d=$(x); cd $d" } } },
		raw("[1]"), raw("7"), raw("true"), raw("\"Bash\""), raw("{}"),
	] }),
	S("arguments are not read", { steps: [raw(JSON.stringify({ tool_name: "Bash", tool_input: { command: "d=$(x); cd $d" } }), "--prove-red", "x")] }),
	S("a key written twice keeps the last", { steps: [raw('{"tool_name":"Read","tool_input":{"command":"d=$(x); cd $d"},"tool_name":"Bash"}'), raw('{"tool_name":"Bash","tool_input":{"command":"d=$(x); cd $d"},"tool_input":{"command":"ls"}}')] }),
	S("what it cannot read is said and let run", { steps: [raw("null"), raw(" null \n"), raw(""), raw("  \n"), raw("{"), raw("d=$(x); cd $d"), raw("﻿{}"), raw('{"tool_name":"Bash",}'), raw(`${"[".repeat(100_000)}x`), raw(`${"[".repeat(100_000)}${"]".repeat(100_000)}`)] }),
]

// ── commands mixed from the pieces ──────────────────────────────────────────────────────────────────────────────────
const NAMES = ["d", "w", "x_1", "tmp", "T", "_", "d"]
const SETS = ["§=$(mktemp -d)", "§=\"$(mktemp -d /tmp/a-XXXXXX)\"", "§=`pwd`", "§=\"`pwd`\"", "§=$((1+2))", "§=/tmp/x", "§=\"$HOME_/x\"", "§=$(pwd)/sub", "export §=$(pwd)", "local §=$(x)", "§=", "§=\"", "§=$(", "§=$", "§='$(x)'", "x§=$(x)", "§x=$(x)", "§=$(x) m=1", "§+=$(x)", "§ =$(x)", "§=a$(x)"]
const TESTS = ["[ -n \"$§\" ]", "[ -d $§ ]", "[ -z \"${§}\" ]", "[[ -n $§ ]]", "test -n \"$§\"", "[ ! -d \"$§\" ]", "[ !-d $§ ]", ": \"${§:?}\"", "${§:?no}", "${§:-x}", "[ \"$§\" ]", "[ -e \"$§\" ]", "contest -n $§", "test-n $§", "[ -n \"$§§\" ]", "[ -n $§_ ]", "[-n \"$§\"]", "[ -nd $§ ]", "case $§ in x) ;; esac", "[ -n  ${§} ]", "[\t-n\t$§ ]", "test ! -z ${§}", "[ -n \"$§", "-n \"$§\"", "test -d ${§"]
const CDS = ["cd $§", "cd \"$§\"", "cd ${§}", "cd \"${§}\"", "cd -- \"$§\"", "cd --  $§", "cd \"${§:?}\"", "cd $§/sub", "cd -P $§", "builtin cd $§", "command cd $§", "\\cd $§", "! cd $§", "then cd $§", "do cd $§", "else cd $§", "if cd $§", "cd $(pwd)", "athen cd $§", "cd\t$§", "cd  $§", "cd $§)", "cd $§x", "cd \"$§", "cd $§\"", "cd$§", "cd ${§}x", "cd ${§", "cd --x $§", "cd $§\u00a0", "cd $§\u2028y", "cd $§>o", "cd \"$§\"x", "cd '$§'", "CD $§", "then\tcd $§", "cd $$§", "cd $1"]
const HEREDOCS = ["cat <<EOF", "cat <<-EOF", "cat << EOF", "cat <<'EOF'", "cat <<\"EOF\"", "cat <<\\EOF", "cat <<EOF >out", "<<<x", "<<<\"$§\"", "<<<EOF", "cat <<A <<B", "cat <<EOF-1.x", "cat <<9", "cat <<'EO F'", "cat <<'EOF", "x<<y", "echo $((1<<n))", "<<", "<<-", "cat <<- \t'A'", "<<\\\"A", "<<<<A", "cat <<EOF |", "cat <<EO"]
const CLOSE = ["EOF", "\tEOF", "  EOF", "EOF ", "EO", "E", "EOFX", "A", "B", "y", "n", "x", "EOF-1.x", "EOF-1", "9", "EO F", "EOF)", "\\EOF", "'EOF'"]
const TEXT = ["echo \"cd $§\"", "# cd $§", "git commit -m '§=$(x); cd $§'", "ls -la", "echo é 😀", "if true; then", "fi", "done", "{", "}", "(", ")", "exit 1", "set -e", "pushd $§", "git -C $§ init", "echo \\", "'", "\"", "`", "$", "{ :; }"]
const JOINS = ["\n", "\n", "\n", "; ", ";", " && ", " || ", " | ", " & ", " ", " then ", " do ", " else ", " (", " { ", "\t", "\r\n", ""]
const NOISE = [..."<>$(){}[]\"'` \t\n;&|-_=\\!:?.", "<<", "$(", "cd ", "then ", "EOF", "n"]

function command(rnd) {
	const name = any(rnd, NAMES), other = any(rnd, NAMES)
	const piece = () => {
		const roll = rnd()
		const list = roll < 0.22 ? SETS : roll < 0.36 ? TESTS : roll < 0.6 ? CDS : roll < 0.74 ? HEREDOCS : roll < 0.86 ? CLOSE : TEXT
		const m = rnd() < 0.85 ? name : other
		// `§` stands for the variable: no letter, so no operator and no word is changed with it
		return any(rnd, list).replaceAll("§", m)
	}
	let c = rnd() < 0.5 ? `${name}=$(mktemp -d)${any(rnd, JOINS)}` : ""
	for (let i = Math.floor(rnd() * 9); i >= 0; i--) c += piece() + (i ? any(rnd, JOINS) : "")
	for (let i = rnd() < 0.35 ? Math.floor(rnd() * 5) : 0; i > 0; i--) {
		const p = Math.floor(rnd() * (c.length + 1))
		c = rnd() < 0.5 ? c.slice(0, p) + any(rnd, NOISE) + c.slice(p) : c.slice(0, p) + c.slice(p + 1 + Math.floor(rnd() * 3))
	}
	// `$D`, `$H`, `$P0`, `$T0` and `$BOOT` are the judge's own
	return c.replace(/\$(?=[DH]|BOOT|[PT]\d)/g, "%")
}
const commands = (rnd, n) => ({ probe: "bareCd", lines: Array.from({ length: n }, () => [command(rnd)]) })

for (const seed of [1, 2, 3]) SCENARIOS.push(S(`mixed commands, seed ${seed}`, { steps: [commands(random(seed), 4000)] }))
const mixed = (rnd) => S("mix", { steps: [commands(rnd, 2000)] })

const CONTROLS = [
	{ name: "lets everything run", body: "cat >/dev/null; exit 0", scenario: "refused, the plain form", red: /stdout/ },
	{ name: "says one word otherwise", body: '"$REAL" "$@" | sed "s/nothing was run/nothing ran/"', scenario: "refused, the plain form", red: /stdout/ },
	{ name: "exits 1", body: '"$REAL" "$@"; exit 1', scenario: "allowed, tested or not a substitution", red: /exit/ },
]

const gizmo = (call, line) => ({ args: [], stdin: { gizmo: 1, call, line } })
const STANDIN = [
	{ name: "the other host's call is judged and refused in its own words", steps: [gizmo("shell", "d=$(x); cd $d"), gizmo("read", "d=$(x); cd $d"), gizmo("shell", "d=/tmp; cd $d"), call("d=$(x); cd $d", { gizmo: 1 })], says: [[/^DENY\ncd-guard: `cd \$d` refused, nothing was run\. \$d comes from /], [/^$/], [/^$/], [/^$/]] },
]

/** V8's sentence for a text that is no JSON is its own. */
const smooth = (t) => t.replace(/(could not read this call \()(?!Cannot read|Unexpected end of JSON input\))[\s\S]*?(\); nothing was checked)/g, "$1<why>$2")

// the answers of the walk back were right, only late: the hook has 5 s, and a guard that has not answered has refused nothing
const quick = {
	name: "100 KB of `cd $a;` is answered within 2 s",
	play(bin, { T }) {
		const input = JSON.stringify({ tool_name: "Bash", tool_input: { command: "a=1;".repeat(2000) + "cd $a;".repeat(17_000) } })
		const from = performance.now()
		const r = spawnSync(bin, ["cd-guard"], { cwd: T, input, env: { HOME: T, PATH: "/usr/bin:/bin" }, timeout: 15_000 })
		const ms = performance.now() - from
		return r.status === 0 && ms < 2000 ? [] : [`exit ${r.status ?? r.signal} after ${ms.toFixed(0)} ms`]
	},
	control: 'sleep 3; exec "$REAL" "$@"',
}

export const tool = { word: "cd-guard", script: "cd-guard.mjs", sources: ["cd-guard.mjs"], coverControl: "what it cannot read is said and let run", scenarios: SCENARIOS, controls: CONTROLS, checks: [quick], standin: STANDIN, mixed, smooth }
