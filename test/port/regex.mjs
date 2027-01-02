/**
 * Claude Toolbox PORT JUDGE, the scenarios of toolbox/src/regex.rs against V8's own RegExp (no flag, or `m`): the sentence of
 * each pattern it refuses, and for the others where it matches and where each group does. Lists measured on Node 24, then
 * patterns and texts mixed from pieces (--many, the seed printed).
 */
import { S, any, random } from "./core.mjs"

const probe = (fn, lines) => ({ probe: fn, lines })
const both = (patterns, texts) => patterns.flatMap((p) => ["", "m"].flatMap((f) => texts.map((t) => [p, f, t])))
const U = String.fromCharCode

// two groups of one name: where V8 takes them and where not (measured; looser than the specification)
const DUPLICATES = ["(?:a|(?<n>x))(?:b|(?<n>y))", "(?<n>x)(?:a|(?<n>y))", "(?:a|(?<n>y))(?<n>x)", "(?:(?<n>x)|a)(?<n>y)", "(?:a|b)(?<n>x)(?<n>y)", "(?<n>x)|(?<n>y)(?<n>z)", "((?<n>x)|a)|(?<n>y)", "(?:(?<n>x)|a)(?:(?<n>y)|b)", "(?:(?<n>x)|a)(?:b|(?<n>y))",
	"((?<n>x)|b)((?<n>y)|c)", "a|(?<n>x)(?:b|(?<n>y))", "(?<n>x)(?:a|b)(?<n>y)", "(?<n>x)(?:a|(?:c|d)(?<n>y))", "(?<n>x)((?:a|b)(?<n>y))", "(?<n>x)(?:a|)(?:(?<n>y))", "(?<m>w)(?<n>x)(?:a|(?<m>y))(?<n>z)", "(?<m>w)(?:a|(?<n>x))(?:b|(?<m>y))",
	"(?<m>w)(?:a|b)(?:c|(?<m>y))", "(?<m>w)z(?:b|(?<m>y))", "(?<m>w)(a)(?:b|(?<m>y))", "(?<m>w)(?:|(a)(?<m>z))", "(?<m>w)(?:|(a))(?<m>z)", "(?<m>w)(?:(a)|(?<m>z))", "(?<m>((w)))(?:a|(?<m>y))", "((?<m>w)())(?:b|(?<m>y))", "(?<m>w)((?:a|(?<m>y)))", "((?<m>w)(?:a|(?<m>y)))",
	"(?<m>w(?:a|(?<m>y)))", "(((?<m>w)))(?:b|(?<m>y))", "(?<m>w)(?=(?:b|(?<m>y)))", "(?<m>w)(?<=a|(?<m>y))", "(?<m>w)(a|(?<m>y))", "(?<m>w)(?i:a|(?<m>y))", "(?<m>w)|(?<m>y)|z|(?<m>z)", "(?<m>w)(?:b|(?<m>y)(?<m>z))", "(?<a>1)(?:x|(?<a>3))(?:y|(?<a>5))", "(?:x|(?<b>3))(?<a>1)(?:y|(?<a>5))",
	"(?<x>(?<x>a))*+", "(?<x>(?<x>a)*+", "(?<x>(?<x>a)|b)", "(?<x>a(?<x>b)|c)", "(?<x>c|(?<x>b))", "(?<x>c(?<x>b)*+", "((?<x>a)(?<x>b)*+", "(?<n>x)(?<n>y)(", "(?<x>(?<x>", "(?<x>(?<x>$)\\s|\\D)", "(?<x>a|(?<y>b(?<x>c)))"]

// ── refused, or accepted under the old web rules ─────────────────────────────────────────────────────────────────────
const SYNTAX = ["(", "(?:", "(?<a>", "(?=", "(?<=", "(?<!a", "(?!", "(?i:", ")", "a)", "(?", "(?a", "(?x:a)", "(?i", "(?i)", "(?i-x:a)", "(?ix:a)", "(?i=a)", "(?#x)", "(?P<a>x)",
	"(?<", "(?<a", "(?<1>x)", "(?<a-b>x)", "(?<>)", "(?< a>x)", "(?<a >x)", "(?<\\u0030>a)", "(?<a\\x41>)", "(?<a>x)\\k<a", "(?<a>x)\\k<",
	"(?<a>x)(?<a>y)", "(?<a>(?<a>x))", "((?<a>x)|(?<a>y))(?<a>z)", "(?:(?<a>x)|y)(?<a>z)", "(?:(?<n>x)|(?<n>y)){2}(?<n>w)", "(?<a>x)|(?<a>y)", "(?:(?<a>x)|(?<a>y))\\k<a>", "(?:a|(?<n>x))(?:b|(?<n>y))", "(?<n>x)|(?:(?<n>y)|(?<n>z))",
	"\\", "a\\", "[\\", "*", "+", "?", "a**", "{1}", "{1,}", "x{1}{1}", "a{1}{1}", "^*", "$+", "\\b*", "\\B+", "^{1}", "\\b{1}", "a|{1}", "a|*", "(*)", "x{2}??", "x*?+",
	"a{2,1}", "(?=a){2,1}", "a{2,1}?", "a{99999999999999999999,1}", "(?<=a)*", "(?<!a)+", "(?<=a){1}", "(?<=a)?",
	"[", "[a", "[a\\]", "[z-a]", "[z-\\x41]", "[\\x41-\\x40]", "[\\101-\\100]", "[\\u0041-\\u0040]", "[\\cB-\\cA]",
	"(?<a>x)\\k", "(?<a>x)\\k<b>", "(?<a>x)[\\k]", "(?<\\u{110000}>)", "(?ii:a)", "(?i-i:a)", "(?-ii:a)", "(?-:a)", "(?--i:a)", "(?i-m-s:a)", "(?-)", "(?-", "(?-x", "(?--", "(?i-)", "(?ii", "(?i--", "(?-i", "(?i:a)|(?-:b)", "(?s-:)",
	"{", "}", "a{", "a{1", "a{1,", "a{1,2", "{,1}", "a{,1}", "x{ 1}", "{{1}", "a{1}{", "a{1}{1", "a{1,2}{", "(?:){}", "(){1}", "(?=a)*", "(?!a){2}", "(?<=a){", "(?<=a){,}", "(?=a){",
	"]", "[]", "[^]", "[[]", "[]]", "[^^]", "[-]", "[a-]", "[-a]", "[a-b-c]", "[\\w-a]", "[a-\\w]", "[a-\\d]", "[\\d-a]", "[\\c]", "[\\c*]", "[\\c_]", "[\\c1]", "\\c", "\\c_", "\\c1", "\\c*", "[\\b]", "[\\B]", "[\\k]", "[\\1]", "[\\8]", "(?<a>x)[\\1]",
	"\\1", "(a)\\2", "\\k", "\\k<a>", "\\k<a>(?<a>x)", "(?<a>\\k<a>)", "\\2(a)(b)", "\\10(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)", "\\18", "\\19(a)", "\\00", "\\08", "\\8", "(a)\\8", "a{2147483648}", "a{1,2147483647}", "a{99999999999999999999}", "x{2}?", "x??", "|", "a||b", "()", "()*",
	"(?<ƒ>)", "(?<𝒜>)", "(?<𝒜>x)\\k<𝒜>", "(?<é>x)", "(?<\\u0061>x)\\k<a>", "(?<\\u{61}>x)", "(?<a\\u0062>)", "(?<\\ud835\\udc9c>)", "(?<$>x)", "(?<_>x)", "\\u{3}", "\\x", "\\xg", "\\u12", "\\p{L}", "\\P{", "\\-", "\\/", "\\q", "[--0]", "(?i:a)", "(?-i:a)", "(?ms-i:a)", "(?i-:a)", "(?:-:a)", "(?<a>x){2}", "/", ...DUPLICATES, "a\nb(", "é😀(",
	"(".repeat(32768), "()".repeat(32768), "()".repeat(100), `${"(?:".repeat(20000)}a${")".repeat(20000)}`, `${"(".repeat(3000)}a${")".repeat(3000)}`]
const SOME_TEXTS = ["", "a{1}", "axby x\n]-}\\c1kqLuxx3p{L}\u0001\u0008 a1/"]

// ── matching ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const CASES = [
	["(a)|b\\1", "b"], ["(?<=\\1(a))x", "aax"], ["(?<=(a)\\1)x", "aax"], ["(?:(a)|b)*", "ab"], ["(a*)*", "b"], ["(a*)b\\1+", "baaaac"], ["(?<=(\\d+)(\\d+))$", "1053"], ["(?=(a+?))(\\1ab)", "aaaba"], ["(?!(a)\\1)\\w+", "aab"], ["(?:(x)|(y)){2,}?z", "xyxz"],
	["(z)((a+)?(b+)?(c))*", "zaacbbbcac"], ["(a*?)(a*)", "aaaa"], ["(a|ab)(c|bcd)(d*)", "abcd"], ["a[a-z]{2,4}", "abcdefghi"], ["a[a-z]{2,4}?", "abcdefghi"], ["(aa|aabaac|ba|b|c)*", "aabaac"], ["(?=(a+))a*b\\1", "baaabac"],
	["(a{0,3}){0,}x", "aaaaaax"], ["(?:a*)*b", "aaab"], ["(?:a|())*?b", "aab"], ["((a)|b)*?c", "abac"], ["(?<y>a)|(?<y>b)", "b"], ["(?:(?<n>x)|(?<n>y))\\k<n>", "yy"], ["(?:(?<n>x)|(?<n>y))+\\k<n>", "xyy"], ["(?<n>.)\\k<n>(?<m>.)?", "abbcd"],
	["(?i:a)b", "Ab"], ["(?i:a(?-i:b)c)", "AbC"], ["(?i:a(?-i:b)c)", "ABC"], ["(?i:(a)\\1)", "aA"], ["(a)(?i:\\1)", "aA"], ["(?i:é[^a-z])", "É1"], ["(?i:\\u212a)", "k"], ["(?i:k)", "\u212a"], ["(?i:s)", "\u017f"], ["(?i:ß)", "\u1e9e"], ["(?i:σ)", "ς"], ["(?i:[α-ω]+)", "ΑΒΓΔ"],
	["(?s:a.b)", "a\nb"], ["a.b", "a\u2028b\na b"], ["(?m:^b$)", "a\nb\nc"], ["^b$", "a\rb\u2028c"], ["a$", "a\n"], ["(?-m:^b)", "a\nb"], ["\\bfoo\\b", "a foo_ foo."], ["\\Boo\\B", "boom"], [".", "😀"], ["..", "😀"], ["[😀]", "\ude00"], ["😀+", "😀\ude00"],
	["[^a]", "a"], ["[]", "a"], ["[^]", "\n"], ["\\s+", " \t\ufeff\u00a0\u3000x"], ["\\cJ\\x41\\u0042\\101\\0", "\nABA\u0000"], ["[\\cj\\b]+", "\n\u0008"], ["\\c", "\\c"], ["[\\c]+", "c\\"], ["x{,2}", "x{,2}"], ["\\9", "9"], ["(?<=^|a)b", "ab"],
	["(?<!a)b", "abcb"], ["(?<=(?:a|b)+)c", "abbac"], ["(?<=(a.)+)x", "a1a2x"], ["(?<=\\b\\w+)\\d", "ab1 2"], ["(?<!(a)x)\\1b", "b"], ["(?=(?<v>a+))", "aaa"], ["((?=a)b|a)+", "aab"], ["(?!a|b)\\w", "abc"],
	// V8 takes two groups of one name where the specification does not: a reference is then each of them, the latest first
	...["xyyx", "xyx", "xyy", "xyxy", "xa", "xy"].map((s) => ["(?<n>x)(?:a|(?<n>y))\\k<n>", s]), ["(?<n>x)(?:a|(?<n>))\\k<n>", "xxx"], ["^(?<n>x)(?:a|(?<n>y)(?:b|(?<n>z)))\\k<n>$", "xyzzyx"], ["(?<=^\\k<n>(?<n>x)(?:a|(?<n>y)))$", "xyxy"], ["(?<=^\\k<n>,(?<n>x)(?:a|(?<n>y)))$", "xy,xy"], ["^(?<n>x)(?:a|(?<n>y))(?i:\\k<n>)$", "xyYX"], ["^(?:(?<n>x)(?:a|(?<n>y))\\k<n>)+$", "xyyxxyyx"],
	["(?:a|b)*c", "ab".repeat(20000) + "c"], ["(a|b)+?c$", "ab".repeat(5000) + "c"], ["^(?:[^\\n]*\\n)*?## Next", "x\n".repeat(3000) + "## Next\n"], ["## ▶ NEXT", "a\n## ▶ NEXT\n- do"], ["^- \\[ \\]", "a\n- [ ] x"], [`${"(?:".repeat(5000)}a${")+".repeat(5000)}`, "aaa"],
]

/** A pattern grown as a tree, so that most are accepted; `soup` strings the same pieces with no sense. */
const CHARS = ["a", "b", "c", "A", "B", "é", "É", " ", "0", "1", "_", "-", "😀", "k", "s", "\u212a", "\u017f"]
const ATOMS = ["a", "b", "c", "A", ".", "\\d", "\\D", "\\w", "\\W", "\\s", "\\S", "é", "😀", "\\n", "\\1", "\\2", "\\k<x>", "\\0", "\\8", "\\q", "\\c", "\\cA", "\\x41", "\\u0061", "{", "}", "]", "-", "\\."]
const CLASS = ["a", "b", "c", "-", "^", "\\d", "\\w", "\\s", "\\W", "z", "A", "Z", "0", "9", "é", "😀", "\\b", "\\-", "\\]", "[", "\\c1", "\\1"]
const PIECES = [...ATOMS, "^", "$", "\\b", "\\B", "(", "(?:", "(?<x>", "(?<y>", "(?=", "(?!", "(?<=", "(?<!", ")", "|", "*", "+", "?", "{2}", "{1,3}", "{,2}", "{2,}", "[", "[^", "(?i:", "(?-i:", "(?m:", "(?s:", "0", "1", "9", ",", "<", ">", "=", ":", "!", "k", "\\"]
function grown(rnd, depth) {
	const some = (n) => Array.from({ length: 1 + Math.floor(rnd() * n) }, () => 0)
	const atom = () => {
		const roll = rnd()
		if (depth < 3 && roll < 0.28) return `${any(rnd, ["(", "(", "(?:", "(?<x>", "(?<x>", "(?<y>", "(?=", "(?!", "(?<=", "(?<!", "(?i:", "(?-i:", "(?m:", "(?s:"])}${grown(rnd, depth + 1)})`
		if (roll < 0.4) return `[${rnd() < 0.3 ? "^" : ""}${some(4).map(() => any(rnd, CLASS) + (rnd() < 0.25 ? `-${any(rnd, CLASS)}` : "")).join("")}]`
		if (roll < 0.48) return any(rnd, ["^", "$", "\\b", "\\B"])
		return any(rnd, ATOMS)
	}
	const term = () => atom() + (rnd() < 0.3 ? any(rnd, ["*", "+", "?", "{2}", "{0,2}", "{1,}", "{2,3}"]) + (rnd() < 0.35 ? "?" : "") : "")
	return some(4).map(term).join("") + (rnd() < 0.18 ? `|${some(3).map(term).join("")}` : "")
}
const soup = (rnd) => Array.from({ length: 1 + Math.floor(rnd() * 10) }, () => any(rnd, PIECES)).join("")
function textOf(rnd, pattern) {
	const own = [...pattern].filter((c) => !"()[]{}*+?|\\^$.<>=!:,".includes(c))
	return Array.from({ length: Math.floor(rnd() * 11) }, () => rnd() < 0.5 && own.length ? any(rnd, own) : rnd() < 0.1 ? any(rnd, ["\n", "\r", "\u2028", "\ud83d", "\ude00"]) : any(rnd, CHARS)).join("")
}
function lines(rnd, n) {
	return Array.from({ length: n }, () => {
		const pattern = rnd() < 0.75 ? grown(rnd, 0) : soup(rnd)
		return [pattern, any(rnd, ["", "", "m", "i", "im"]), textOf(rnd, pattern)]
	})
}

// ── with `i`, and the shortcuts of `found` (leak-check's `test`): no start is skipped and no needed word is missed ──────
const FOUND = [...CASES,
	["abc", "xxABC"], ["a(?:bc|de)f", "ADEF abcf"], ["a(?:bc|)f", "AF"], ["(?:abc)?def", "def"], ["(?:ab){3}c", "ABABABC"], ["(?:ab){2,}c", "ababababc"], ["a{0}bc", "BC"], ["x(?=yz)yz", "XYZ"], ["(?<=ab)cd", "ABCD"], ["(?<!ab)cd", "abcd ecd"], ["ab(?!cd)", "ABCE"], ["(ab)\\1", "abAB"], ["(?=a)\\w+", "Abc"],
	["[a]b[c]", "ABC"], ["[ab]cd", "BCD"], ["\\u017f", "s S ſ"], ["s", "ſ"], ["\\u212a", "k K"], ["k", "\u212a"], ["ς", "Σ σ"], ["ǅ", "Ǆǅǆ"], ["ß", "ẞ ß SS"], ["straße", "STRASSE STRAẞE STRAßE"], ["(?-i:ABC)d", "ABCD abcd"], ["(?-i:abc)", "ABC"], ["(?i:abc)", "AbC"], ["\\bfoo", "xfoo FOO"],
	["^abc$", "ABC"], ["a.c", "AXC"], ["a\\.c", "axc a.C"], ["a+b", "AAAB"], ["(?:)abc", "abc"], ["", ""], ["^$", ""], ["x*", ""], ["q\\d{2}z", "Q12Z"], ["é{2}", "ÉÉ"], ["a|bb|ccc", "CCC"], ["(?:one|two)three", "TWOTHREE"], ["pre(?:fix)+end", "PREFIXFIXEND"], [`${"ab".repeat(50)}c`, `${"AB".repeat(50)}C`], [`(?:${"x".repeat(40)}){3}y`, `${"X".repeat(120)}Y`], ["😀x", "😀X"],
]
const foundLines = (rnd, n) => lines(rnd, n).map(([p, , t]) => {
	const plain = rnd() < 0.5 ? p : Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => any(rnd, ["a", "b", "k", "s", "é", "(?:ab)", "(c|d)", "x?", "y+", "[z]", "(?=a)", "(?<=b)", "{2}", "|", "\\b"])).join("")
	const held = rnd() < 0.5 ? textOf(rnd, plain) : [...plain.replace(/\\b|\(\?<?[=:!]|[()|?+{}[\]]/g, "")].map((c) => (rnd() < 0.5 ? c.toUpperCase() : c)).join("")
	return [plain, rnd() < 0.8 ? "i" : any(rnd, ["", "m", "im"]), textOf(rnd, plain) + held + textOf(rnd, plain)]
})

// V8 13.6 reads the class of a later alternative under a modifier with the flags from outside it (regex.rs, header)
const NAMED_CLASS = { ...probe("regex", [["(?i:zo|[bc])orb", "", "Corb"]]), apart: { node: [0, /^null\n$/], port: [0, /^\{"spans":\[\[0,4\]\]/] } }

const SCENARIOS = [
	S("a failed branch undoes the capture of its lookahead", {
		steps: [probe("regex", [["^(?:(?=(a))b|a)\\1$", "", "a"]])], exit0: true, shows: [/"spans":\[\[0,1\],null\]/] }),
	S("octal 40 leaves its third digit literal", {
		steps: [probe("regex", [["^\\400$", "", " 0"]])], exit0: true, shows: [/"spans":\[\[0,2\]\]/] }),
	S("NAMED: a class in a later alternative under (?i: takes the group's flags (V8 takes those outside)", { steps: [NAMED_CLASS, probe("regex", [["(?i:zo|c)orb", "", "Corb"], ["(?i:[bc]orb)", "", "Corb"], ["(?-i:[bc]orb)", "i", "Borb"], ["(?-i:[bc]orb)", "i", "borb"]])] }),
	S("with `i`: refused or accepted, and where it matches", { steps: [probe("regex", [...SYNTAX.filter((p) => p.length < 1000).map((p) => [p, "i", SOME_TEXTS[2]]), ...CASES.flatMap(([p, t]) => [[p, "i", t], [p, "im", t], [p, "i", t.toUpperCase()]])])] }),
	S("the shortcuts of `found` change nothing", { steps: [probe("found", FOUND.flatMap(([p, t]) => [[p, "", t], [p, "i", t], [p, "i", t.toUpperCase()], [p, "im", `\n${t}\n`]]))] }),
	...[1, 2, 3].map((k) => S(`the shortcuts on mixed patterns, seed ${k}`, { steps: [probe("found", foundLines(random(k), 3000))] })),
	S("refused or accepted, the sentence", { steps: [probe("regex", both(SYNTAX, SOME_TEXTS))] }),
	S("where it matches, and its groups", { steps: [probe("regex", CASES.flatMap(([p, t]) => [[p, "", t], [p, "m", t]]))] }),
	S("every unit, its classes and its case", { steps: [probe("units", [[]])] }),
	S("mixed patterns, one seed", { steps: [probe("regex", lines(random(1), 1500))] }),
]

// what V8 has no word for: a search past the bound fails and says so
const STANDIN = [
	{ name: "a search past the bound says so", steps: [probe("regex", [["(a*)*b", "", "a".repeat(64)], ["(a|a)*$", "", `${"a".repeat(40)}!`], ["(?:a|b)*", "", "ab".repeat(3_000_000)]])], says: [[/^\{"tooLong":true\}\n\{"tooLong":true\}\n\{"tooLong":true\}\n$/]] },
]

const CONTROLS = [
	{ name: "answers one match wrong", body: '"$REAL" "$@" | sed "s/\\[0,1\\]/[0,2]/"', scenario: "where it matches, and its groups", red: /stdout/ },
	{ name: "says another sentence", body: '"$REAL" "$@" | sed "s/Unterminated group/Unterminated thing/"', scenario: "refused or accepted, the sentence", red: /stdout/ },
]

const mixed = (rnd) => S("mix", { steps: [probe("regex", lines(rnd, 400))] })

export const tool = { word: "regex", script: "-", sources: [], scenarios: SCENARIOS, controls: CONTROLS, standin: STANDIN, mixed }
