//! cd-guard (bin/cd-guard.mjs), a hook before every shell command: it refuses one form, `cd` on a variable the same command
//! took from `$( )` and never tested. It exits 0 always, and says nothing unless it refuses.
//!
//! Its expressions are written by hand on UTF-16 units, not through `regex`: that matcher stops past a bound of steps, which
//! Node has not, and the one for heredocs is lazy inside a global replace - on a long command this hook would then answer
//! "nothing was checked" where Node answers. The same verdicts on generated and real commands: test/port/cd-guard.mjs.

use crate::json::{self, Value};
use crate::text::{self, Js};
use crate::{host, Out};
use std::collections::HashMap;
use std::io::Read;

fn at(c: &[u16], i: usize) -> u16 {
    c.get(i).copied().unwrap_or(0)
}

fn is(c: &[u16], i: usize, want: u8) -> bool {
    c.get(i) == Some(&u16::from(want))
}

fn one_of(u: u16, set: &[u8]) -> bool {
    u8::try_from(u).is_ok_and(|b| set.contains(&b))
}

/// `\w`
fn word(u: u16) -> bool {
    u8::try_from(u).is_ok_and(|b| b.is_ascii_alphanumeric() || b == b'_')
}

/// `[A-Za-z_]`
fn head_of_name(u: u16) -> bool {
    u8::try_from(u).is_ok_and(|b| b.is_ascii_alphabetic() || b == b'_')
}

fn blank(u: u16) -> bool {
    one_of(u, b" \t")
}

/// The first place from `i` that is no blank.
fn past_blanks(c: &[u16], mut i: usize) -> usize {
    while c.get(i).is_some_and(|&u| blank(u)) {
        i += 1;
    }
    i
}

/// `[ \t]+`: None when there is none.
fn blanks(c: &[u16], i: usize) -> Option<usize> {
    Some(past_blanks(c, i)).filter(|&j| j > i)
}

fn starts(c: &[u16], i: usize, what: &str) -> bool {
    what.bytes().enumerate().all(|(k, b)| is(c, i + k, b))
}

fn line_end(c: &[u16], from: usize) -> Option<usize> {
    c.get(from..)?.iter().position(|&u| u == u16::from(b'\n')).map(|k| from + k)
}

/// The heredoc whose `<<` is at `i`: (the end of its opening line, the end of its closing line).
/// `<<-?[ \t]*(?:\\|(["']))?([A-Za-z_][\w.-]*)\2[^\n]*(?=\n)[\s\S]*?\n[ \t]*\3(?=\n|$)`
fn heredoc(c: &[u16], i: usize) -> Option<(usize, usize)> {
    let mut j = i + 2;
    if is(c, j, b'-') {
        j += 1;
    }
    j = past_blanks(c, j);
    let mut quote = None;
    if is(c, j, b'\\') {
        j += 1;
    } else if one_of(at(c, j), b"\"'") {
        quote = c.get(j).copied();
        j += 1;
    }
    if !c.get(j).is_some_and(|&u| head_of_name(u)) {
        return None;
    }
    let mut k = j + 1;
    while c.get(k).is_some_and(|&u| word(u) || one_of(u, b".-")) {
        k += 1;
    }
    let delimiter = c.get(j..k)?;
    if quote.is_some() && c.get(k).copied() != quote {
        return None;
    }
    let opening = line_end(c, k)?;
    // with no quote the expression gives the word back unit by unit: a closing line that is only its start closes it, the
    // longest such start first, then the nearest line
    let mut best: Option<(usize, usize)> = None;
    let mut newline = opening;
    loop {
        let from = past_blanks(c, newline + 1);
        let end = line_end(c, newline + 1);
        let stop = end.unwrap_or(c.len());
        let said = c.get(from..stop).unwrap_or_default();
        let closes = !said.is_empty() && delimiter.starts_with(said) && (quote.is_none() || said.len() == delimiter.len());
        if closes && best.is_none_or(|(len, _)| said.len() > len) {
            best = Some((said.len(), stop));
            if said.len() == delimiter.len() {
                break;
            }
        }
        match end {
            Some(next) => newline = next,
            None => break,
        }
    }
    best.map(|(_, stop)| (opening, stop))
}

/// The command without the bodies of its heredocs: the opening line stays.
fn no_heredocs(c: &[u16]) -> Js {
    let mut out = Js::new();
    let (mut kept, mut i) = (0, 0);
    while i < c.len() {
        // `(?<!<)`: a here-string opens no body
        if is(c, i, b'<') && is(c, i + 1, b'<') && (i == 0 || !is(c, i - 1, b'<')) {
            if let Some((opening, end)) = heredoc(c, i) {
                out.extend_from_slice(c.get(kept..opening).unwrap_or_default());
                kept = end;
                i = end;
                continue;
            }
        }
        i += 1;
    }
    out.extend_from_slice(c.get(kept..).unwrap_or_default());
    out
}

/// `(?<=^|[;&|({\n]|\b(?:then|do|else)[ \t])`
fn command_starts(c: &[u16], i: usize) -> bool {
    if i == 0 {
        return true;
    }
    let before = at(c, i - 1);
    if one_of(before, b";&|({\n") {
        return true;
    }
    blank(before)
        && ["then", "do", "else"].iter().any(|kw| {
            (i - 1).checked_sub(kw.len()).is_some_and(|from| starts(c, from, kw) && (from == 0 || !word(at(c, from - 1))))
        })
}

/// Where the name that starts at `i` ends: `[A-Za-z_]\w*`.
fn name_end(c: &[u16], i: usize) -> Option<usize> {
    if !c.get(i).is_some_and(|&u| head_of_name(u)) {
        return None;
    }
    let mut k = i + 1;
    while c.get(k).is_some_and(|&u| word(u)) {
        k += 1;
    }
    Some(k)
}

/// `[ \t]*(cd[ \t]+(?:--[ \t]+)?("?)\$(?:\{name\}|name)\2)(?=$|[\s;&|)])` from `i`: (the name, where `cd` starts, the end).
fn cd_at(c: &[u16], i: usize) -> Option<(Js, usize, usize)> {
    let cd = past_blanks(c, i);
    if !starts(c, cd, "cd") {
        return None;
    }
    let mut p = blanks(c, cd + 2)?;
    if starts(c, p, "--") {
        if let Some(q) = blanks(c, p + 2) {
            p = q;
        }
    }
    let quoted = is(c, p, b'"');
    p += usize::from(quoted);
    if !is(c, p, b'$') {
        return None;
    }
    p += 1;
    let braced = is(c, p, b'{');
    p += usize::from(braced);
    let end = name_end(c, p)?;
    let name = c.get(p..end)?.to_vec();
    p = end;
    if braced {
        if !is(c, p, b'}') {
            return None;
        }
        p += 1;
    }
    if quoted {
        if !is(c, p, b'"') {
            return None;
        }
        p += 1;
    }
    let ends = c.get(p).is_none_or(|&u| text::is_space(u) || one_of(u, b";&|)"));
    ends.then_some((name, cd, p))
}

/// The maximal run of `\w` from `i`, when it starts as a name does.
fn name_at(c: &[u16], i: usize) -> Option<&[u16]> {
    c.get(i..name_end(c, i)?)
}

/// `[ \t]+(?:![ \t]+)?-[ndz][ \t]+"?\$\{?name\b` from `r`: (the name tested, where it ends).
fn tests_from(c: &[u16], r: usize) -> Option<(&[u16], usize)> {
    let mut p = blanks(c, r)?;
    if is(c, p, b'!') {
        if let Some(q) = blanks(c, p + 1) {
            p = q;
        }
    }
    if !is(c, p, b'-') || !c.get(p + 1).is_some_and(|&u| one_of(u, b"ndz")) {
        return None;
    }
    let mut p = blanks(c, p + 2)?;
    p += usize::from(is(c, p, b'"'));
    if !is(c, p, b'$') {
        return None;
    }
    p += 1;
    p += usize::from(is(c, p, b'{'));
    let name = name_at(c, p)?;
    Some((name, p + name.len()))
}

/// `(?:\[\[?|\btest)<a test of name>|\$\{name:\?` starting at `q`: (the name, where the test ends).
fn test_at(c: &[u16], q: usize) -> Option<(&[u16], usize)> {
    if is(c, q, b'[') {
        return tests_from(c, q + 1);
    }
    if starts(c, q, "test") && (q == 0 || !word(at(c, q - 1))) {
        return tests_from(c, q + 4);
    }
    if !starts(c, q, "${") {
        return None;
    }
    let name = name_at(c, q + 2)?;
    starts(c, q + 2 + name.len(), ":?").then_some((name, q + 4 + name.len()))
}

/// Where each name is set and where each is tested, listed once going forward: a command with many `cd $x` looks them up
/// and reads none of itself again.
struct Places<'a> {
    /// `(?<=^|[\s;&|({])name=`: the places of each name, in order
    sets: HashMap<&'a [u16], Vec<usize>>,
    /// the tests of each name: (where one starts, where it ends), in order
    tests: HashMap<&'a [u16], Vec<(usize, usize)>>,
}

impl<'a> Places<'a> {
    fn of(c: &'a [u16]) -> Places<'a> {
        let opens = |s: usize| s == 0 || c.get(s - 1).is_some_and(|&u| text::is_space(u) || one_of(u, b";&|({"));
        let mut places = Places { sets: HashMap::new(), tests: HashMap::new() };
        for s in 0..c.len() {
            if opens(s) {
                if let Some(name) = name_at(c, s).filter(|name| is(c, s + name.len(), b'=')) {
                    places.sets.entry(name).or_default().push(s);
                }
            }
            if let Some((name, end)) = test_at(c, s) {
                places.tests.entry(name).or_default().push((s, end));
            }
        }
        places
    }

    /// The last place before `i` that sets `name`, and whether it takes it from a substitution: `("?)(\$\((?!\()|`)?`
    fn last_set(&self, c: &[u16], i: usize, name: &[u16]) -> Option<(usize, bool)> {
        let all = self.sets.get(name)?;
        // its `=` is before `i`
        let n = all.partition_point(|&s| s + name.len() < i);
        let s = *all.get(n.checked_sub(1)?)?;
        let before = c.get(..i)?;
        let mut p = s + name.len() + 1;
        p += usize::from(is(before, p, b'"'));
        let substitution = (starts(before, p, "$(") && !is(before, p + 2, b'(')) || is(before, p, b'`');
        Some((s, substitution))
    }

    /// Some test of `name` starts at `s` or after it and ends before `i`.
    fn tested(&self, name: &[u16], s: usize, i: usize) -> bool {
        let Some(all) = self.tests.get(name) else { return false };
        let from = all.partition_point(|&(q, _)| q < s);
        all.get(from..).unwrap_or_default().iter().take_while(|&&(q, _)| q < i).any(|&(_, end)| end <= i)
    }
}

/// The first `cd` refused in this command: (the name of its variable, what was typed).
pub fn bare_cd(command: &[u16]) -> Option<(Js, Js)> {
    let c = no_heredocs(command);
    // made at the first `cd` on a variable
    let mut places = None;
    let mut i = 0;
    while i < c.len() {
        let found = command_starts(&c, i).then(|| cd_at(&c, i)).flatten();
        let Some((name, cd, end)) = found else {
            i += 1;
            continue;
        };
        let places = places.get_or_insert_with(|| Places::of(&c));
        // set elsewhere, or to something that is not a substitution: nothing to refuse
        if let Some((s, true)) = places.last_set(&c, i, &name) {
            if !places.tested(&name, s, i) {
                return Some((name, c.get(cd..end).unwrap_or_default().to_vec()));
            }
        }
        i = end;
    }
    None
}

fn reason(name: &[u16], typed: &[u16]) -> Js {
    cat![
        "cd-guard: `",
        typed,
        "` refused, nothing was run. $",
        name,
        " comes from $( ): when that fails it is empty, cd goes to HOME (or stays where it was, if quoted) and the rest of the command runs there. No test of $",
        name,
        " was seen before it (a check by `|| exit`, `&&` or `set -e` is not read). Type: cd \"${",
        name,
        ":?}\" - it stops the command instead. If this is only text, write it with the Write tool."
    ]
}

/// What the hook answers, None to let the command run; or why it could not read the call, in the words of JavaScript where
/// they are its own.
fn judged(input: &[u8]) -> Result<Option<Js>, Js> {
    let Some(payload) = json::parse(input) else {
        // V8's sentence for an empty text; for any other it is its own, and said in ours
        let empty = text::trim(&text::from_bytes(input)).is_empty();
        return Err(text::j(if empty { "Unexpected end of JSON input" } else { "it is not valid JSON" }));
    };
    let calls = host::caller(&payload);
    let command = calls.shell_call(&payload).map_err(|e| e.msg)?;
    let Some((name, typed)) = command.and_then(|c| bare_cd(c)) else { return Ok(None) };
    Ok(calls.refuse(&reason(&name, &typed)))
}

pub fn run(out: &mut Out) -> i32 {
    let mut input = Vec::new();
    let read = std::io::stdin().read_to_end(&mut input).map_err(|e| text::j(&e.to_string()));
    match read.and_then(|_| judged(&input)) {
        Ok(Some(answer)) => out.line(&answer),
        Ok(None) => {}
        Err(why) => out.error(&cat!["cd-guard: could not read this call (", text::head(&why, 120), "); nothing was checked"]),
    }
    0
}

/// The judge's `probe bareCd`: `{name, typed}` or null.
pub fn probed(command: &[u16]) -> Value {
    bare_cd(command).map_or(Value::Null, |(name, typed)| crate::registry::object(vec![("name", Value::Str(name)), ("typed", Value::Str(typed))]))
}
