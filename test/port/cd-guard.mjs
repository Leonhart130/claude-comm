/**
 * Claude Toolbox PORT JUDGE, the scenarios of `cd-guard` (bin/cd-guard.mjs): the hook played whole on each kind of call, then
 * its function on commands mixed from the pieces its header names (--many, or the scenarios' own seeds). No `$D`, `$H`,
 * `$P0` in a command: the judge writes paths there, on both sides.
 */
import { S, any, random } from "./core.mjs"

const call = (command, more = {}) => ({ args: [], stdin: { tool_name: "Bash", tool_input: { command }, ...more } })
const raw = (stdin, ...args) => ({ args, stdin })
const each = (...commands) => ({ steps: commands.map((c) => call(c)) })
const S1 = "d=$(mktemp -d)"

const SCENARIOS = [
	S("refused, the plain form", each("d=$(mktemp -d)\ncd $d\ngit init", "d=$(mktemp -d /tmp/x-XXXXXX); cd \"$d\" && git add .", "d=\"$(mktemp -d)\" && cd ${d}", "w=`mktemp -d`\ncd \"${w}\"", "export d=$(x); cd -- \"$d\"", "d=$(x);cd\t--\t$d;ls", "d=$(x) cd $d", "d=$(x)&cd $d&", "d=$(x)|cd $d|cat", "(d=$(x); cd $d)", "{ d=$(x); cd $d; }")),
	S("allowed, tested or not a substitution", each(`${S1}\n[ -n "$d" ] && cd $d`, `${S1}\n[ -d $d ] || exit 1; cd $d`, `${S1}\n[[ -z "\${d}" ]] && exit; cd $d`, `${S1}\ntest -n "$d" && cd $d`, `${S1}\n[ ! -d "$d" ] && exit\ncd $d`, `${S1}\n: "\${d:?}"\ncd $d`, `${S1}\ncd "\${d:?}"`, "d=/tmp/x; cd $d", "d=$((1+2)); cd $d", "d=$(x); d=/tmp; cd $d", "d=/tmp; cd $d; d=$(x)", "cd /tmp", "ls", "")),
	S("the tests it does not read", each(`${S1}\n[ "$d" ] && cd $d`, `${S1}\n[ -e "$d" ] && cd $d`, `${S1} || exit\ncd $d`, `set -e\n${S1}\ncd $d`, `${S1}\ncontest -n $d; cd $d`, `${S1}\n[ -n "$dd" ]; cd $d`, `${S1}\n[-n "$d"]; cd $d`, "d=$(x)\n[ -n \"$d\" ]\nd=$(y)\ncd $d", "d=$(x) d=\"$(y)\"; test ! -z ${d}; cd ${d}", "test=$(x); test -n \"$test\"; cd $test", "d=$(x); test -n $d_; cd $d")),
	S("the forms it does not cover", each(`${S1}\ncd $d/sub`, `${S1}\ncd -P $d`, `${S1}\nbuiltin cd $d`, `${S1}\ncommand cd $d`, `${S1}\n\\cd $d`, `${S1}\n! cd $d`, `${S1}\nif cd $d; then :; fi`, `${S1}\npushd $d`, `${S1}\ngit -C $d init`, "cd $(mktemp -d)", `${S1}\ne=$d; cd $e`, "read d; cd $d", `${S1}\nathen cd $d`, `${S1}\ncd$d`, `${S1}\ncd $dx`, `${S1}\ncd "$d`, `${S1}\ncd $d"`, `${S1}\ncd "\${d}x"`, `${S1}\ncd \${d}x`, "xd=$(x); cd $d", "d=$(x); cd $xd")),
	S("then, do and else start a command", each(`${S1}\nif true; then cd $d; fi`, `${S1}\nfor x in 1; do cd $d; done`, `${S1}\nif false; then :; else cd $d; fi`, `${S1}\nif true; then\tcd $d; fi`, `${S1}\nthen  cd $d`, `${S1}\n_then cd $d`, `${S1}\n9do cd $d`, "d=$(x); x then cd $d")),
	S("what ends the variable", each(`${S1}\ncd $d\u00a0x`, `${S1}\ncd $d\u2028x`, `${S1}\ncd $d\ufeff`, `${S1}\ncd $d\u200bx`, `${S1}\ncd $d>log`, `${S1}\ncd $d#`, `${S1}\ncd $d.`, `${S1}\ncd $d&&ls`, `${S1}\ncd $d)`)),
	S("a heredoc's body is not read", each(`cat <<EOF\n${S1}\ncd $d\nEOF`, `cat <<-EOF\n${S1}\ncd $d\n\tEOF`, `cat << 'EOF' >x\n${S1}\ncd $d\nEOF`, `cat <<"EOF"\n${S1}\ncd $d\nEOF`, `cat <<\\EOF\n${S1}\ncd $d\nEOF`, `cat <<EOF-1.x\n${S1}\ncd $d\nEOF-1.x`, `cat <<A <<B\n${S1}\ncd $d\nA\nB`, `cat <<EOF\nEOF\n${S1}\ncd $d`, `cat <<EOF\nbody\n  EOF\n${S1}\ncd $d`, `${S1}\ncat <<EOF\ncd $d\nEOF\ncd $d`)),
	S("a heredoc that does not close as written", each(`cat <<EOF\n${S1}\ncd $d\nEOF `, `cat <<EOF\n${S1}\ncd $d`, `cat <<EOF\n${S1}\ncd $d\nE\n${S1}\ncd $d`, `cat <<EOF\n${S1}\ncd $d\nEOFX\nEO\n`, `cat <<'EOF'\n${S1}\ncd $d\nE`, `cat <<'EOF\n${S1}\ncd $d\nEOF`, `cat <<9\n${S1}\ncd $d\n9`, `cat <<EOF\rx\n${S1}\ncd $d\nEOF`, `echo $((1<<n))\n${S1}\ncd $d\nn`, `cat <<\n${S1}\ncd $d`)),
	S("a here-string opens no body", each(`grep x <<<abc\n${S1}\ncd $d\nabc`, `grep x <<< "$v"\n${S1}\ncd $d`, `cat <<<<x\n${S1}\ncd $d\nx`)),
	S("only quoted, and still refused", each("echo 'd=$(x); cd $d'", "git commit -m \"d=$(x)\ncd $d\"", "# d=$(x); cd $d")),
	S("the sentence keeps what was typed", each("T_1=$(x); cd   --  \"${T_1}\"", "_=$(x); cd \"$_\"", "é=1; d=$(x); echo é 😀; cd $d")),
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
	S("a long command with many heredocs", each(`${"cat <<A\nx\nA\n".repeat(3000)}${S1}\ncd $d`, `${"cat <<ZZ\n".repeat(2000)}${S1}\ncd $d`, `${"d=$(x); cd $d/x; ".repeat(4000)}cd $d`, `cat <<${"a".repeat(20000)}\n${"a".repeat(19999)}\n${S1}\ncd $d`)),
]

// ── commands mixed from the pieces ──────────────────────────────────────────────────────────────────────────────────
const NAMES = ["d", "w", "x_1", "tmp", "T", "_", "d"]
const SETS = ["n=$(mktemp -d)", "n=\"$(mktemp -d /tmp/a-XXXXXX)\"", "n=`pwd`", "n=\"`pwd`\"", "n=$((1+2))", "n=/tmp/x", "n=\"$HOME_/x\"", "n=$(pwd)/sub", "export n=$(pwd)", "local n=$(x)", "n=", "n=\"", "n=$(", "n=$", "n='$(x)'", "xn=$(x)", "nx=$(x)", "n=$(x) m=1", "n+=$(x)", "n =$(x)", "n=a$(x)"]
const TESTS = ["[ -n \"$n\" ]", "[ -d $n ]", "[ -z \"${n}\" ]", "[[ -n $n ]]", "test -n \"$n\"", "[ ! -d \"$n\" ]", "[ !-d $n ]", ": \"${n:?}\"", "${n:?no}", "${n:-x}", "[ \"$n\" ]", "[ -e \"$n\" ]", "contest -n $n", "test-n $n", "[ -n \"$nn\" ]", "[ -n $n_ ]", "[-n \"$n\"]", "[ -nd $n ]", "case $n in x) ;; esac", "[ -n  ${n} ]", "[\t-n\t$n ]", "test ! -z ${n}", "[ -n \"$n", "-n \"$n\"", "test -d ${n"]
const CDS = ["cd $n", "cd \"$n\"", "cd ${n}", "cd \"${n}\"", "cd -- \"$n\"", "cd --  $n", "cd \"${n:?}\"", "cd $n/sub", "cd -P $n", "builtin cd $n", "command cd $n", "\\cd $n", "! cd $n", "then cd $n", "do cd $n", "else cd $n", "if cd $n", "cd $(pwd)", "athen cd $n", "cd\t$n", "cd  $n", "cd $n)", "cd $nx", "cd \"$n", "cd $n\"", "cd$n", "cd ${n}x", "cd ${n", "cd --x $n", "cd $n\u00a0", "cd $n\u2028y", "cd $n>o", "cd \"$n\"x", "cd '$n'", "CD $n", "then\tcd $n", "cd $$n", "cd $1"]
const HEREDOCS = ["cat <<EOF", "cat <<-EOF", "cat << EOF", "cat <<'EOF'", "cat <<\"EOF\"", "cat <<\\EOF", "cat <<EOF >out", "<<<x", "<<<\"$n\"", "<<<EOF", "cat <<A <<B", "cat <<EOF-1.x", "cat <<9", "cat <<'EO F'", "cat <<'EOF", "x<<y", "echo $((1<<n))", "<<", "<<-", "cat <<- \t'A'", "<<\\\"A", "<<<<A", "cat <<EOF |", "cat <<EO"]
const CLOSE = ["EOF", "\tEOF", "  EOF", "EOF ", "EO", "E", "EOFX", "A", "B", "y", "n", "x", "EOF-1.x", "EOF-1", "9", "EO F", "EOF)", "\\EOF", "'EOF'"]
const TEXT = ["echo \"cd $n\"", "# cd $n", "git commit -m 'n=$(x); cd $n'", "ls -la", "echo é 😀", "if true; then", "fi", "done", "{", "}", "(", ")", "exit 1", "set -e", "pushd $n", "git -C $n init", "echo \\", "'", "\"", "`", "$", "{ :; }"]
const JOINS = ["\n", "\n", "\n", "; ", ";", " && ", " || ", " | ", " & ", " ", " then ", " do ", " else ", " (", " { ", "\t", "\r\n", ""]
const NOISE = [..."<>$(){}[]\"'` \t\n;&|-_=\\!:?.", "<<", "$(", "cd ", "then ", "EOF", "n"]

function command(rnd) {
	const name = any(rnd, NAMES), other = any(rnd, NAMES)
	const piece = () => {
		const roll = rnd()
		const list = roll < 0.22 ? SETS : roll < 0.36 ? TESTS : roll < 0.6 ? CDS : roll < 0.74 ? HEREDOCS : roll < 0.86 ? CLOSE : TEXT
		const m = rnd() < 0.85 ? name : other
		// `n` stands for the variable in the pieces that hold one
		return list === CLOSE ? any(rnd, list) : any(rnd, list).replace(/(?<![A-Za-z])n(?![a-z])|(?<=\$|\{|x)n|n(?==|x=|\+=| =)/g, m)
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

export const tool = { word: "cd-guard", script: "cd-guard.mjs", sources: ["cd-guard.mjs"], coverControl: "what it cannot read is said and let run", scenarios: SCENARIOS, controls: CONTROLS, standin: STANDIN, mixed, smooth }
