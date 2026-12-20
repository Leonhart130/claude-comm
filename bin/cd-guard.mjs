#!/usr/bin/env node
// cd-guard - a PreToolUse hook on Bash (this repo's .claude/settings.json; not part of the installed bus). It refuses ONE form: `cd` on a variable the same command took from
// `$( )` and never tested. When the substitution fails the variable is empty: an unquoted `cd $d` goes to HOME, a quoted one stays where it was (measured 2026-12-20 in zsh, bash
// and sh), and the rest of the command runs there. `cd "${d:?}"` stops the command in all three. 2026-12-20 06h32: a probe's `mktemp` failed, and its `git init` + `git add .` ran in
// the owner's home folder (LESSONS.md, section 27).
// Why only this form: of 14 467 real commands of 14 days, 414 have a `cd` on a variable the same command set to something else than a `$( )` (nearly always a literal path), and 2 have the form refused here: the accident, and one that went well.
// NOT covered, on purpose: the body of a heredoc (a script or a document being written), a variable set by an earlier command or by a function's argument, `pushd`, `git -C $d`, a
// path built on the variable (`cd $d/sub`), `cd $(...)` typed directly, `builtin cd`, `cd -P`, `! cd`, a copy of the variable (`e=$d; cd $e`), `read d`, and other spellings (`command cd`, `\cd`, `if cd $d`, `bash -c '...'`): none was in the real commands. Nor the `review/` expert: its own settings.json has no such hook.
// REFUSED THOUGH RIGHT: a check by exit status (`|| exit`, `&&`, `set -e`), another spelling of the test (`[ "$d" ]`, `[ -e ... ]`, `case`), `d=$(...)/sub` (never empty, so the cure stops nothing there: test the folder), a command that only QUOTES the form (an echo, a
// commit message): type the cure, or write the text with the Write tool. 165 real commands follow a `$( )` with `||` or `&&`; none of them is refused. A test of the variable (`[ -n "$d" ]`, `[ -d ... ]`, `[ -z ... ]`, `test`, `${d:?}`) between the two is believed, whatever it does with the answer.
// It reads the hook's JSON on stdin and takes no argument. It answers only to refuse, and exits 0 always: a guard that breaks must not break a session, so it says it on stderr (the debug log: the agent does not see it).
import { readFileSync } from "node:fs"

// A here-string (`<<<x`) opens no body, and a body may be empty: else what follows, the accident included, is taken for a document. The closing word may be written \EOF or hold `-` and `.`: else a document is read as commands, and refused.
const noHeredocs = (c) => c.replace(/((?<!<)<<-?[ \t]*(?:\\|(["']))?([A-Za-z_][\w.-]*)\2[^\n]*)(?=\n)[\s\S]*?\n[ \t]*\3(?=\n|$)/g, "$1")
/** The first `cd` refused in this command, as { name, typed }, or null. */
function bareCd(command) {
	const c = noHeredocs(command)
	for (const m of c.matchAll(/(?<=^|[;&|({\n]|\b(?:then|do|else)[ \t])[ \t]*(cd[ \t]+(?:--[ \t]+)?("?)\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))\2)(?=$|[\s;&|)])/g)) {
		const name = m[3] || m[4], before = c.slice(0, m.index)
		const set = [...before.matchAll(new RegExp(`(?<=^|[\\s;&|({])${name}=("?)(\\$\\((?!\\()|\`)?`, "g"))].pop()
		if (!set || !set[2]) continue   // set elsewhere, or to something that is not a substitution
		if (new RegExp(`(?:\\[\\[?|\\btest)[ \\t]+(?:![ \\t]+)?-[ndz][ \\t]+"?\\$\\{?${name}\\b|\\$\\{${name}:\\?`).test(before.slice(set.index))) continue
		return { name, typed: m[1] }
	}
	return null
}

try {
	const p = JSON.parse(readFileSync(0, "utf8")), hit = p.tool_name === "Bash" && typeof p.tool_input?.command === "string" ? bareCd(p.tool_input.command) : null
	if (hit) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason:
		`cd-guard: \`${hit.typed}\` refused, nothing was run. $${hit.name} comes from $( ): when that fails it is empty, cd goes to HOME (or stays where it was, if quoted) and the rest of the command runs there. No test of $${hit.name} was seen before it (a check by \`|| exit\`, \`&&\` or \`set -e\` is not read). Type: cd "\${${hit.name}:?}" - it stops the command instead. If this is only text, write it with the Write tool.` } }))
} catch (e) { console.error(`cd-guard: could not read this call (${String((e && e.message) || e).slice(0, 120)}); nothing was checked`) }
