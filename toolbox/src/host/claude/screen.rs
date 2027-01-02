//! F7. How Claude Code's input box reads off a screen (`promptAtRest` of bin/wake.mjs, which says how each shape was
//! measured): the screen as its program wrote it, colours, cursor and wrap marks included. Every unknown shape reads as NOT
//! at rest: a wrong "busy" costs one ring, a wrong "at rest" types into somebody's words.

use crate::text::{self, Js};
use crate::wake::Reading;

/// From how many lines shown on, the box may hide its first ones.
const HIDES_FROM: f64 = 3.0;

const ESC: u16 = 0x1b;
const RULE: u16 = 0x2500; // ─
const MARK: u16 = 0x276f; // ❯
const NBSP: u16 = 0xa0;
const CR: u16 = 0x0d;

fn is(c: u16, b: u8) -> bool {
    c == u16::from(b)
}

fn digit(c: u16) -> bool {
    (0x30..=0x39).contains(&c)
}

fn letter(c: u16) -> bool {
    u8::try_from(c).is_ok_and(|b| b.is_ascii_alphabetic())
}

fn space(c: u16) -> bool {
    text::is_space(c)
}

/// What `.` does not match.
fn terminator(c: u16) -> bool {
    matches!(c, 0x0a | 0x0d | 0x2028 | 0x2029)
}

fn run(s: &[u16], from: usize, of: impl Fn(u16) -> bool) -> usize {
    s.get(from..).map_or(0, |rest| rest.iter().position(|&c| !of(c)).unwrap_or(rest.len()))
}

fn at(s: &[u16], i: usize) -> u16 {
    s.get(i).copied().unwrap_or(0)
}

/// `\x1b\[[class]*[ ]?[A-Za-z]` at `i`: its length.
fn csi(s: &[u16], i: usize, class: &[u8]) -> Option<usize> {
    if at(s, i) != ESC || !is(at(s, i + 1), b'[') {
        return None;
    }
    let mut j = i + 2;
    j += run(s, j, |c| u8::try_from(c).is_ok_and(|b| class.contains(&b)));
    if is(at(s, j), b' ') {
        j += 1;
    }
    letter(at(s, j)).then(|| j + 1 - i)
}

/// `plain(l)`: every CSI sequence out.
fn plain(l: &[u16]) -> Js {
    let mut out = Js::with_capacity(l.len());
    let mut i = 0;
    while let Some(&c) = l.get(i) {
        match csi(l, i, b"0123456789;:?") {
            Some(n) => i += n,
            None => {
                out.push(c);
                i += 1;
            }
        }
    }
    out
}

fn blank(l: &[u16]) -> bool {
    plain(l).iter().all(|&c| space(c))
}

fn rule_of(t: &[u16]) -> bool {
    t.len() >= 10 && t.iter().all(|&c| c == RULE)
}

fn is_rule(l: &[u16]) -> bool {
    rule_of(&text::trim(&plain(l)))
}

/// `^.*\S ─+$` of `t` from `from`: a run of rules at the end, a space before it, before the space something that is none,
/// and no line end between `from` and there.
fn titled_end(t: &[u16], from: usize) -> bool {
    let end = t.iter().rposition(|&c| c != RULE).map_or(0, |i| i + 1);
    if end == t.len() || end < from + 2 || !is(at(t, end - 1), b' ') {
        return false;
    }
    !space(at(t, end - 2)) && !t.get(from..end - 2).unwrap_or_default().iter().any(|&c| terminator(c))
}

/// An edge with a named session's name drawn in it: `──…── name ─`.
fn is_top_rule(l: &[u16]) -> bool {
    let t = text::trim(&plain(l));
    let lead = run(&t, 0, |c| c == RULE);
    is_rule(l) || (lead >= 10 && is(at(&t, lead), b' ') && titled_end(&t, lead + 1))
}

/// The count an edge says it hides: `─── ↑ 4 more ───`, on top with a name after it perhaps. 0: it says none.
fn more_in(l: &[u16], arrow: u16) -> f64 {
    let shown = plain(l);
    let end = shown.iter().rposition(|&c| !space(c)).map_or(0, |i| i + 1);
    let t = shown.get(..end).unwrap_or_default();
    let lead = run(t, 0, |c| c == RULE);
    let mut i = lead;
    if lead < 2 || !is(at(t, i), b' ') || at(t, i + 1) != arrow || !is(at(t, i + 2), b' ') {
        return 0.0;
    }
    i += 3;
    let digits = run(t, i, digit);
    let count = t.get(i..i + digits).unwrap_or_default();
    i += digits;
    let word = text::j(" more ");
    if digits == 0 || !t.get(i..).unwrap_or_default().starts_with(&word) {
        return 0.0;
    }
    i += word.len();
    let tail = run(t, i, |c| c == RULE);
    i += tail;
    let named = arrow == 0x2191 && is(at(t, i), b' ') && titled_end(t, i + 1);
    if tail < 2 || !(i == t.len() || named) {
        return 0.0;
    }
    text::to_number(count)
}

// ── a permission dialog ─────────────────────────────────────────────────────────────────────────────────────────────

/// `^\s*(?:❯\s*)?\d+\.\s+\S`: what follows the leading blanks and the mark, and whether the mark was there.
fn option(l: &[u16]) -> Option<(bool, &[u16])> {
    let mut i = run(l, 0, space);
    let marked = at(l, i) == MARK;
    if marked {
        i += 1;
        i += run(l, i, space);
    }
    let from = i;
    let digits = run(l, i, digit);
    i += digits;
    if digits == 0 || !is(at(l, i), b'.') {
        return None;
    }
    i += 1;
    let gap = run(l, i, space);
    i += gap;
    (gap > 0 && i < l.len()).then(|| (marked, l.get(from..).unwrap_or_default()))
}

/// `\b` after what ends at `i`.
fn word_ends(l: &[u16], i: usize) -> bool {
    l.get(i).is_none_or(|&c| !u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b == b'_'))
}

/// A permission dialog, read by its own lines at the BOTTOM of a screen with no input box, never by a word of it.
fn permission_dialog(lines: &[Js]) -> bool {
    let p: Vec<Js> = lines.iter().map(|l| plain(l)).filter(|l| !l.iter().all(|&c| space(c))).collect();
    let line = |i: usize| p.get(i).map(Vec::as_slice).unwrap_or_default();
    if p.len() < 3 {
        return false;
    }
    let last = line(p.len() - 1);
    let lead = run(last, 0, space);
    let esc = text::j("Esc to cancel");
    if !last.get(lead..).unwrap_or_default().starts_with(&esc) || !word_ends(last, lead + esc.len()) {
        return false;
    }
    let (mut left, mut n, mut first) = (p.len() - 1, 0, None);
    while left > 0 {
        let Some(found) = option(line(left - 1)) else { break };
        n += 1;
        first = Some(found);
        left -= 1;
    }
    // `\s*❯\s*1\.\s+Yes\b`
    let yes = first.is_some_and(|(marked, said)| {
        let Some(rest) = said.strip_prefix(text::j("1.").as_slice()) else { return false };
        let gap = run(rest, 0, space);
        let word = text::j("Yes");
        marked && gap > 0 && rest.get(gap..).unwrap_or_default().starts_with(&word) && word_ends(rest, gap + word.len())
    });
    if n < 2 || left == 0 || !yes {
        return false;
    }
    line(left - 1).iter().rfind(|&&c| !space(c)) == Some(&u16::from(b'?'))
}

// ── the cursor ──────────────────────────────────────────────────────────────────────────────────────────────────────

struct Cursor {
    /// where its sequence starts in the screen
    from: usize,
    visible: bool,
    row: f64,
    col: f64,
}

/// `\x1b\[\?25([hl])\x1b\[(\d+);(\d+)H(?:CSI)*\s*$` at `i`.
fn cursor_at(s: &[u16], i: usize) -> Option<Cursor> {
    let word = |from: usize, w: &str| s.get(from..).is_some_and(|rest| rest.starts_with(&text::j(w)));
    if !word(i, "\u{1b}[?25") {
        return None;
    }
    let mut j = i + 5;
    let visible = match at(s, j) {
        c if is(c, b'h') => true,
        c if is(c, b'l') => false,
        _ => return None,
    };
    j += 1;
    if !word(j, "\u{1b}[") {
        return None;
    }
    j += 2;
    let mut number = |end: u8| {
        let n = run(s, j, digit);
        let value = text::to_number(s.get(j..j + n).unwrap_or_default());
        j += n;
        let ok = n > 0 && is(at(s, j), end);
        j += 1;
        ok.then_some(value)
    };
    let row = number(b';')?;
    let col = number(b'H')?;
    while let Some(n) = csi(s, j, b"0123456789;?") {
        j += n;
    }
    (j + run(s, j, space) == s.len()).then_some(Cursor { from: i, visible, row, col })
}

/// The first place the cursor's sequence ends the screen from.
fn cursor_of(s: &[u16]) -> Option<Cursor> {
    s.iter().enumerate().filter(|(_, &c)| c == ESC).find_map(|(i, _)| cursor_at(s, i))
}

// ── the box ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/// `^❯[  ]` or the mark alone.
fn prompt_line(l: &[u16]) -> bool {
    let p = plain(l);
    at(&p, 0) == MARK && (p.len() == 1 || at(&p, 1) == NBSP || is(at(&p, 1), b' '))
}

/// `.replace(/^(\x1b\[[0-9;:]*m)*❯[  ]?/, "")`
fn after_mark(l: &[u16]) -> &[u16] {
    let mut i = 0;
    while at(l, i) == ESC && is(at(l, i + 1), b'[') {
        let n = run(l, i + 2, |c| digit(c) || is(c, b';') || is(c, b':'));
        if !is(at(l, i + 2 + n), b'm') {
            break;
        }
        i += n + 3;
    }
    if at(l, i) != MARK {
        return l;
    }
    i += 1;
    if at(l, i) == NBSP || is(at(l, i), b' ') {
        i += 1;
    }
    l.get(i..).unwrap_or_default()
}

/// A placeholder: it starts with a colour whose parameters hold a 2, DIM.
fn dim(rest: &[u16]) -> bool {
    if at(rest, 0) != ESC || !is(at(rest, 1), b'[') {
        return false;
    }
    let n = run(rest, 2, |c| digit(c) || is(c, b';') || is(c, b':'));
    is(at(rest, 2 + n), b'm') && text::split(rest.get(2..2 + n).unwrap_or_default(), ';').any(|p| p == [u16::from(b'2')])
}

/// `/^\s*(◯\s+\S|[↑↓]\s+\d+\s+more\s*$)/`: a line of the footer that lists the agents.
fn footer_line(l: &[u16]) -> bool {
    let p = plain(l);
    let i = run(&p, 0, space);
    let head = at(&p, i);
    let gap = run(&p, i + 1, space);
    let mut j = i + 1 + gap;
    if gap == 0 {
        return false;
    }
    if head == 0x25ef {
        return j < p.len();
    }
    if !matches!(head, 0x2191 | 0x2193) {
        return false;
    }
    let digits = run(&p, j, digit);
    j += digits;
    let gap = run(&p, j, space);
    j += gap;
    let word = text::j("more");
    digits > 0 && gap > 0 && p.get(j..).unwrap_or_default().starts_with(&word) && {
        let end = j + word.len();
        end + run(&p, end, space) == p.len()
    }
}

/// `^\s*●\s+main\s*$`
fn footer_main(l: &[u16]) -> bool {
    let t = text::trim(&plain(l));
    at(&t, 0) == 0x25cf && {
        let gap = run(&t, 1, space);
        gap > 0 && t.get(1 + gap..).is_some_and(|rest| text::eq(rest, "main"))
    }
}

/// `promptAtRest`: ok when the screen shows the input box at the bottom, empty; else why not.
pub fn at_rest(screen: &[u16]) -> Reading {
    let cursor = cursor_of(screen);
    let raw = match &cursor {
        Some(c) => screen.get(..c.from).unwrap_or(screen),
        None => screen,
    };
    // a wrap marker ends every row of the screen with \r: a line's rows are its count
    let marked = raw.contains(&CR);
    let mut rows_of = Vec::new();
    let mut lines: Vec<Js> = Vec::new();
    for l in text::split(raw, '\n') {
        rows_of.push(if marked { l.iter().filter(|&&c| c == CR).count().max(1) } else { 1 });
        lines.push(l.iter().copied().filter(|&c| c != CR).collect());
    }
    while lines.last().is_some_and(|l| blank(l)) {
        lines.pop();
    }
    let line = |i: usize| lines.get(i).map(Vec::as_slice).unwrap_or_default();

    let (mut top, mut above) = (None, 0.0);
    for i in (1..lines.len()).rev() {
        if prompt_line(line(i)) && is_top_rule(line(i - 1)) {
            top = Some(i);
            break;
        }
        above = more_in(line(i - 1), 0x2191);
        if above != 0.0 {
            top = Some(i);
            break;
        }
    }
    let Some(top) = top else {
        return if permission_dialog(&lines) {
            Reading { dialog: true, ..Reading::none(text::j("no input box on screen: a permission dialog is waiting for the owner to answer it")) }
        } else {
            Reading::none(text::j("no input box on screen (a dialog, a menu, or not Claude Code's prompt)"))
        };
    };
    let (mut bottom, mut below_hidden) = (None, 0.0);
    for j in top + 1..lines.len() {
        if is_rule(line(j)) {
            bottom = Some(j);
            break;
        }
        below_hidden = more_in(line(j), 0x2193);
        if below_hidden != 0.0 {
            bottom = Some(j);
            break;
        }
    }
    let Some(bottom) = bottom else { return Reading::none(text::j("the input box has no lower edge on screen")) };
    let hidden = |n: f64| (n != 0.0).then_some(n);

    // the agents' footer is not a dialog: only that exact run, at the very end
    let mut below = lines.len() - 1 - bottom;
    let mut k = lines.len();
    while k > bottom + 1 && footer_line(line(k - 1)) {
        k -= 1;
    }
    if k < lines.len() && k > bottom + 2 && footer_main(line(k - 1)) && blank(line(k - 2)) {
        k -= 1;
        while k > bottom + 1 && blank(line(k - 1)) {
            k -= 1;
        }
        below = k - 1 - bottom;
    }
    if below > 6 {
        return Reading::none(cat!["the input box is not at the bottom of the screen (", below, " lines below it): something is drawn under it"]);
    }

    let rest = after_mark(line(top));
    let inside = || std::iter::once(rest).chain(lines.get(top + 1..bottom).unwrap_or_default().iter().map(Vec::as_slice));
    let shown: Vec<Js> = inside().map(|l| text::trim(&plain(l))).filter(|l| !l.is_empty()).collect();
    let said = text::join(&shown, " ");
    let rows = (bottom - top) as f64;
    let first_blank = blank(rest);
    let top_row = 1 + rows_of.iter().take(top).sum::<usize>();
    let cursor_at_start = match &cursor {
        Some(c) if marked && c.visible => Some(above == 0.0 && c.row == top_row as f64 && c.col == 3.0),
        _ => None,
    };
    let blanks = inside().filter(|l| blank(l)).count() as f64;
    let mut typed = Reading {
        typed: true,
        text: Some(said),
        rows: Some(rows),
        blank: Some(blanks),
        cursor_at_start,
        hidden_above: hidden(above),
        hidden_below: hidden(below_hidden),
        hides_from: HIDES_FROM,
        ..Reading::default()
    };
    if lines.get(top + 1..bottom).unwrap_or_default().iter().any(|l| !blank(l)) {
        typed.first_blank = Some(first_blank);
        typed.why = Some(text::j("the input holds more than one line of text"));
        return typed;
    }
    // an empty box is ONE line: blank lines that fill it are a draft's
    if (rows > 1.0 || above != 0.0 || below_hidden != 0.0) && first_blank {
        let why = text::j("the input box shows only blank lines: a draft's, whose words may be above them");
        return Reading { text: Some(Js::new()), blank: None, cursor_at_start: None, why: Some(why), ..typed };
    }
    let empty = Reading { ok: true, hides_from: HIDES_FROM, ..Reading::default() };
    if first_blank {
        return empty;
    }
    if above == 0.0 && below_hidden == 0.0 && dim(rest) {
        return Reading { placeholder: Some(text::head(&text::trim(&plain(rest)), 60).to_vec()), ..empty };
    }
    let start = text::trim(&plain(rest));
    typed.why = Some(cat!["somebody's text is on the input line: \"", text::head(&start, 40), "\""]);
    typed
}
