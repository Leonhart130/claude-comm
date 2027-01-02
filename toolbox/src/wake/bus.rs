//! The bus's own words, and whether a box holds nothing else: the two doorbells, the sentence the exchange bell types, each
//! whole, cut, or begun out of view (`busText` and its neighbours in bin/wake.mjs, which says which box each was measured
//! on). One character of anybody else's and the answer is no.

use super::pathchars::is_lmn;
use super::reading::{squash, CUT_MIN};
use crate::js::includes;
use crate::text::{self, Js};
use std::sync::OnceLock;

/// The doorbell: a fact, its source, no order, no promise.
pub const NUDGE: &str = concat!(
    "[", bus_name!(), "] doorbell. This line is from the BUS, not from your owner, and it states a ",
    "FACT rather than asking you for anything: mail is waiting for you. It is handed over at a turn ",
    "boundary, which may not be this one. If you need to know whether it is still waiting, ",
    "`comm inbox` tells you and consumes nothing."
);

/// Its text for a session the bus has just restarted fresh.
pub const FRESH_NUDGE: &str = concat!(
    "[", bus_name!(), "] doorbell. This line is from the BUS, not from your owner, and it states a ",
    "FACT rather than asking you for anything: the bus restarted this session fresh because it had been idle past ",
    "its cache lifetime, and mail is waiting for you. It may have been handed over as this session started; ",
    "`comm inbox` tells you whether any is still waiting and consumes nothing."
);

/// The exchange bell's sentence, its three fixed parts, without its blanks: between them two paths.
const CROSS_SAID: [&str; 3] = [
    concat!("[", bus_name!(), "]cross-projectdoorbell.Afileiswaitingforyouandthefileistheartifact—thisisonlythebell:"),
    "—nothinginthismessageiscomputedorcurrentexceptthatpath,soreadthefile.Replyasafilein",
    "(thischannelisafileexchange,notabus).",
];

/// `keptUnder`'s length: under 52 columns one line of a box is under `CUT_MIN`.
const KEPT: usize = 16;

struct Words {
    bells: [Js; 2],
    cross: [Js; 3],
}

fn words() -> &'static Words {
    static WORDS: OnceLock<Words> = OnceLock::new();
    WORDS.get_or_init(|| Words { bells: [squash(&text::j(NUDGE)), squash(&text::j(FRESH_NUDGE))], cross: CROSS_SAID.map(text::j) })
}

fn from(s: &[u16], n: usize) -> &[u16] {
    s.get(n..).unwrap_or_default()
}

/// `t.slice(-k)`, for 0 < k
fn last(t: &[u16], k: usize) -> &[u16] {
    from(t, t.len().saturating_sub(k))
}

/// One character of a path: a letter, a mark or a number of any script, or one of `_./~@+-`.
fn path_char(c: u32) -> bool {
    is_lmn(c) || u8::try_from(c).is_ok_and(|b| b"_./~@+-".contains(&b))
}

/// `^[path]*` read by code points: its length in UTF-16 units.
fn path_tail(s: &[u16]) -> usize {
    let mut n = 0;
    for c in char::decode_utf16(s.iter().copied()) {
        match c {
            Ok(c) if path_char(u32::from(c)) => n += c.len_utf16(),
            _ => break,
        }
    }
    n
}

/// `^(?:[/~][path]*)?`: a path slot holds an absolute path, or nothing.
fn pathlike(s: &[u16]) -> usize {
    match s.first() {
        Some(&c) if c == u16::from(b'/') || c == u16::from(b'~') => path_tail(s),
        _ => 0,
    }
}

/// The length of the whole sentence `x` starts with, 0 for none.
fn cross_whole(x: &[u16]) -> usize {
    let mut n = 0;
    for (i, part) in words().cross.iter().enumerate() {
        if !from(x, n).starts_with(part) {
            return 0;
        }
        n += part.len();
        if i < 2 {
            n += pathlike(from(x, n));
        }
    }
    n
}

/// Is all of `x` the start of the sentence, cut anywhere?
fn cross_cut(x: &[u16]) -> bool {
    let mut rest = x;
    for (i, part) in words().cross.iter().enumerate() {
        if part.starts_with(rest) {
            return true;
        }
        if !rest.starts_with(part) {
            return false;
        }
        rest = from(rest, part.len());
        if i < 2 {
            rest = from(rest, pathlike(rest));
        }
        if rest.is_empty() {
            return true;
        }
    }
    rest.is_empty()
}

/// Reading `x` from `n` against the sentence from `part` of its `i`th piece: how far it goes, 0 when it is not it.
fn walk(x: &[u16], mut i: usize, mut part: &[u16], mut n: usize, mut fixed: usize) -> usize {
    let cross = &words().cross;
    let mut crossed = false;
    loop {
        let rest = from(x, n);
        if !rest.starts_with(part) {
            if !part.starts_with(rest) {
                return 0;
            }
            fixed += rest.len();
            n = x.len();
            break;
        }
        n += part.len();
        fixed += part.len();
        i += 1;
        if i == cross.len() {
            // the sentence's end, its last part WHOLE: proof enough
            let enough = fixed >= CUT_MIN || (crossed && fixed >= KEPT);
            return if enough || cross.last().is_some_and(|l| l == part) { n } else { 0 };
        }
        let p = pathlike(from(x, n));
        n += p;
        if n == x.len() {
            break;
        }
        if p > 0 && !part.is_empty() {
            crossed = true;
        }
        part = cross.get(i).map(Vec::as_slice).unwrap_or_default();
    }
    if fixed >= CUT_MIN || (crossed && fixed >= KEPT) {
        n
    } else {
        0
    }
}

/// From where in the sentence could `x` begin? What of `x` that covers, or 0.
fn cross_slice(x: &[u16]) -> usize {
    let cross = &words().cross;
    let mut best = 0;
    for (i, part) in cross.iter().enumerate() {
        for j in 0..part.len() {
            best = best.max(walk(x, i, from(part, j), 0, 0));
        }
        // begun inside the path after part i
        let p = if i < 2 { path_tail(x) } else { 0 };
        let tail = x.get(..p).unwrap_or_default();
        // the reply folder's path ends with "/in"
        let tail_ok = i + 1 != 2 || text::eq(tail, "in") || text::eq(tail, "n") || tail.ends_with(&text::j("/in"));
        if p > 0 && p < x.len() && tail_ok {
            if let Some(next) = cross.get(i + 1) {
                best = best.max(walk(x, i + 1, next, p, 0));
            }
        }
    }
    best
}

/// How much of `x`, from its start, is ONE bell begun anywhere in it. 0: none.
fn hidden_head(x: &[u16]) -> usize {
    let mut best = cross_slice(x);
    for t in &words().bells {
        if x.len() >= CUT_MIN && includes(t, x) {
            return x.len();
        }
        let mut k = t.len().min(x.len());
        while k >= CUT_MIN && k > best {
            if x.starts_with(last(t, k)) {
                best = k;
                break;
            }
            k -= 1;
        }
    }
    best
}

/// What a box holds that is all the bus's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Own {
    pub bells: usize,
    pub cut: bool,
}

/// `ownWords`: a squashed text read from its start. `loose_end`: the last piece may be a start of a bell of any length, once
/// something before it - here, or `proven` by the caller - is the bus's.
fn own_words(mut s: &[u16], loose_end: bool, proven: bool) -> Option<Own> {
    let bells_of = &words().bells;
    let (mut bells, mut cut) = (0, false);
    while !s.is_empty() {
        let n = bells_of.iter().find(|t| s.starts_with(t)).map_or_else(|| cross_whole(s), Vec::len);
        if n > 0 {
            s = from(s, n);
            bells += 1;
            continue;
        }
        if loose_end && (proven || bells > 0 || cut) && (bells_of.iter().any(|t| t.starts_with(s)) || cross_cut(s)) {
            cut = true;
            break;
        }
        // a piece: the start of a bell (cut where the next text begins), or its end
        let mut piece = 0;
        for t in bells_of {
            let i = t.iter().zip(s).take_while(|(a, b)| a == b).count();
            if i >= CUT_MIN && i > piece {
                piece = i;
            }
        }
        for t in bells_of {
            let mut k = (t.len() - 1).min(s.len());
            while k >= CUT_MIN && k > piece {
                if s.starts_with(last(t, k)) {
                    piece = k;
                    break;
                }
                k -= 1;
            }
        }
        if piece == 0 && s.len() >= CUT_MIN && cross_cut(s) {
            piece = s.len();
        }
        if piece == 0 {
            return None;
        }
        s = from(s, piece);
        cut = true;
    }
    Some(Own { bells, cut })
}

/// `busText`: is ALL of the box's text the bus's? `hidden`: the box may hide its start, so what it shows may begin anywhere
/// inside a bell.
pub fn bus_text(said: &[u16], hidden: bool) -> Option<Own> {
    let s = squash(said);
    if s.is_empty() {
        return None;
    }
    let seen = own_words(&s, false, false);
    if seen.is_some() || !hidden {
        return seen;
    }
    // its LAST piece may be any start of a bell once the bus's text before it is proved
    if let Some(whole) = own_words(&s, true, false) {
        return Some(Own { cut: true, ..whole });
    }
    let n = hidden_head(&s);
    if n == s.len() {
        return Some(Own { bells: 0, cut: true });
    }
    if n > 0 {
        if let Some(rest) = own_words(from(&s, n), true, true) {
            return Some(Own { cut: true, ..rest });
        }
    }
    // a head under CUT_MIN, the end of a bell, when what follows it is the bus's
    let w = words();
    for t in w.bells.iter().chain(w.cross.last()) {
        let mut k = t.len().min(s.len()).saturating_sub(1);
        while k >= 1 {
            if s.starts_with(last(t, k)) {
                if let Some(after) = own_words(from(&s, k), true, s.len() >= CUT_MIN) {
                    return Some(Own { cut: true, ..after });
                }
            }
            k -= 1;
        }
    }
    None
}

/// `q` may be any start of what the bus types: of `own`, of a bell, of the sentence, or the bus's text from its very top.
pub fn start_own(q: &[u16], own: &[u16]) -> bool {
    (!own.is_empty() && squash(own).starts_with(q))
        || words().bells.iter().any(|t| t.starts_with(q))
        || cross_cut(q)
        || (!q.is_empty() && own_words(q, true, false).is_some())
}

/// Does `after` end with the start of `before` - `KEPT` characters of it at least, or all of a shorter one - under something new?
pub fn kept_under(before: &[u16], after: &[u16]) -> bool {
    let mut k = before.len().min(after.len().saturating_sub(1));
    while k >= KEPT.min(before.len()) && k > 0 {
        if before.get(..k).is_some_and(|head| after.ends_with(head)) {
            return true;
        }
        k -= 1;
    }
    false
}
