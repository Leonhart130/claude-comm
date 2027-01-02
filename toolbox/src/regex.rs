//! JavaScript's `RegExp` with no flag or with `m`, on UTF-16 units, for the patterns a project writes in its config. The
//! specification's matcher with the old web rules (Annex B), the group modifiers and V8's sentence for each syntax error.
//! Nothing recurses on the pattern or the text. V8 has no bound and hangs; here a search past `STEPS` or `DEPTH` fails.
//!
//! NAMED difference, found by review: V8 13.6 reads a class in the second or a later alternative of a group with a
//! modifier with the flags from OUTSIDE the group. `(?-i:a|[bc])zorb` with flag `i` matches `Bzorb` there, and
//! `(?i:zo|[bc])orb` with no flag does not match `Corb`. Here the group's flags hold for all its alternatives, as the
//! specification says. test/port/leak-check.mjs and regex.mjs hold both answers: the day V8's changes, they redden.
//!
//! NAMED difference: a group name's characters past ASCII are judged by std's `is_alphabetic` and `is_alphanumeric`, not by
//! `ID_Start` and `ID_Continue`: about 14 000 code points in some 290 ranges differ each way round (Unicode 17, Node 24),
//! too many for a table here. Some names are taken that JavaScript refuses, and some refused that it takes.

mod literal;
mod run;

use crate::text::{self, Js};
pub use run::{Captures, TooLong};

/// V8 refuses more capture groups than this.
const MAX_GROUPS: usize = 32_767;
const INFINITE: u32 = u32::MAX;

#[derive(Debug, Clone, Copy, Default)]
struct Flags {
    fold: bool,
    multiline: bool,
    dot_all: bool,
}

/// Sorted ranges of units, ends included, none touching another.
#[derive(Debug, Clone, Default)]
struct Set(Vec<(u16, u16)>);

impl Set {
    fn add(&mut self, from: u16, to: u16) {
        self.0.push((from, to));
    }

    fn tidy(mut self) -> Set {
        self.0.sort_unstable();
        let mut out: Vec<(u16, u16)> = Vec::new();
        for (from, to) in self.0 {
            match out.last_mut() {
                Some(last) if u32::from(from) <= u32::from(last.1) + 1 => last.1 = last.1.max(to),
                _ => out.push((from, to)),
            }
        }
        Set(out)
    }

    fn has(&self, c: u16) -> bool {
        let after = self.0.partition_point(|&(from, _)| from <= c);
        after.checked_sub(1).and_then(|i| self.0.get(i)).is_some_and(|&(_, to)| c <= to)
    }

    fn complement(&self) -> Set {
        let mut out = Set::default();
        let mut next = 0u32;
        for &(from, to) in &self.0 {
            if u32::from(from) > next {
                out.add(next as u16, from - 1);
            }
            next = u32::from(to) + 1;
        }
        if next <= 0xffff {
            out.add(next as u16, 0xffff);
        }
        out
    }

    /// Every member's canonical form: what a case-blind match compares.
    fn folded(&self) -> Set {
        let mut out = Set::default();
        for &(from, to) in &self.0 {
            for c in from..=to {
                let k = fold(c);
                out.add(k, k);
            }
            if out.0.len() > 4096 {
                out = out.tidy();
            }
        }
        out.tidy()
    }
}

/// `Canonicalize` of a case-blind match with no `u` flag: the upper case when it is one unit, and never from outside
/// ASCII into it.
pub(crate) fn fold(c: u16) -> u16 {
    if c < 128 {
        return u16::from((c as u8).to_ascii_uppercase());
    }
    // case pairs Rust's tables have and Node 24's (Unicode 17) do not
    if matches!(c, 0x277 | 0x27c | 0xab4b | 0xab4c) {
        return c;
    }
    let Some(ch) = char::from_u32(u32::from(c)) else { return c };
    let mut up = ch.to_uppercase();
    match (up.next(), up.next()) {
        (Some(u), None) if (u as u32) <= 0xffff && !(c >= 128 && (u as u32) < 128) => u as u16,
        _ => c,
    }
}

fn digits() -> Set {
    Set(vec![(0x30, 0x39)])
}

fn word() -> Set {
    Set(vec![(0x30, 0x39), (0x41, 0x5a), (0x5f, 0x5f), (0x61, 0x7a)])
}

fn spaces() -> Set {
    let mut s = Set::default();
    for c in 0..=0xffffu16 {
        if text::is_space(c) {
            s.add(c, c);
        }
    }
    s.tidy()
}

#[derive(Debug)]
enum Node {
    Empty,
    Unit(u16, Flags),
    Set(usize, Flags),
    Dot(Flags),
    Start(Flags),
    End(Flags),
    /// `\b`, or `\B` when true
    Boundary(bool),
    Seq(Vec<usize>),
    Alt(Vec<usize>),
    Capture(usize, usize),
    Repeat { child: usize, min: u32, max: u32, greedy: bool, first: usize, count: usize },
    Look { child: usize, behind: bool, negative: bool },
    /// the groups it may mean: several share a name
    Back(Vec<usize>, Flags),
}

#[derive(Debug)]
enum Op {
    Unit(u16, bool),
    /// a unit whose canonical form is this one
    Folded(u16, bool),
    Set(usize, bool, bool),
    Dot(bool, bool),
    Start(bool),
    End(bool),
    Boundary(bool),
    Save(usize),
    Jump(usize),
    /// go on; the other way is at the label
    Split(usize),
    LoopInit(usize),
    LoopHead { loop_id: usize, min: u32, max: u32, greedy: bool, exit: usize },
    LoopIterate { loop_id: usize, first: usize, count: usize },
    LoopEnd { loop_id: usize, min: u32, head: usize },
    Look { negative: bool, end: usize },
    LookEnd,
    Back(usize, bool, bool),
    Match,
}

#[derive(Debug)]
pub struct Regex {
    ops: Vec<Op>,
    sets: Vec<Set>,
    refs: Vec<Vec<usize>>,
    /// capture groups, the whole match not counted
    pub groups: usize,
    /// each name once, in the order they appear, with its groups
    pub names: Vec<(Js, Vec<usize>)>,
    loops: usize,
    /// what a search may skip (literal.rs)
    need: Option<Vec<Js>>,
    first: Option<Set>,
}

// ── parse ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/// A group being read, or the whole pattern.
struct Frame {
    alternatives: Vec<usize>,
    terms: Vec<usize>,
    kind: Kind,
    flags: Flags,
    /// groups opened before this one: what a quantifier after it resets starts there
    first: usize,
    /// groups opened once its `(` is read, itself among them
    opened: usize,
    /// of a named group
    name: Option<Js>,
    /// what tells this disjunction from another
    id: usize,
}

#[derive(Clone, Copy)]
enum Kind {
    Whole,
    Plain,
    Capture(usize),
    Look { behind: bool, negative: bool },
}

/// A `\k<name>` waiting for the end of the pattern.
struct Reference {
    node: usize,
    name: Js,
}

struct Parser<'a> {
    p: &'a [u16],
    at: usize,
    nodes: Vec<Node>,
    sets: Vec<Set>,
    stack: Vec<Frame>,
    /// capture groups in the whole pattern, and whether one has a name: read before parsing
    total: usize,
    named: bool,
    opened: usize,
    disjunctions: usize,
    /// for each named group: its name, its number, the (disjunction, alternative) it is under
    names: Vec<(Js, usize, Vec<(usize, usize)>)>,
    references: Vec<Reference>,
}

type Parse<T> = Result<T, &'static str>;

const UNTERMINATED_CLASS: &str = "Unterminated character class";
const NAME: &str = "Invalid capture group name";
const NAME_BEYOND: &str = "Invalid capture group name (past ASCII this program goes by std's letters, which are not JavaScript's ID_Start and ID_Continue)";
const NOTHING: &str = "Nothing to repeat";

fn is(c: Option<u16>, want: char) -> bool {
    c == Some(want as u16)
}

fn ascii(c: Option<u16>) -> Option<char> {
    c.filter(|&c| c < 128).map(|c| c as u8 as char)
}

fn hex(c: Option<u16>) -> Option<u32> {
    ascii(c)?.to_digit(16)
}

/// The number of capture groups and whether one is named: classes and escapes skipped.
fn survey(p: &[u16]) -> (usize, bool) {
    let (mut total, mut named, mut class) = (0, false, false);
    let mut i = 0;
    while let Some(&c) = p.get(i) {
        match ascii(Some(c)) {
            Some('\\') => i += 1,
            Some('[') => class = true,
            Some(']') => class = false,
            Some('(') if !class => {
                if !is(p.get(i + 1).copied(), '?') {
                    total += 1;
                } else if is(p.get(i + 2).copied(), '<') && !matches!(ascii(p.get(i + 3).copied()), Some('=' | '!')) {
                    total += 1;
                    named = true;
                }
            }
            _ => {}
        }
        i += 1;
    }
    (total, named)
}

impl Parser<'_> {
    fn peek(&self, ahead: usize) -> Option<u16> {
        self.p.get(self.at + ahead).copied()
    }

    fn eat(&mut self, c: char) -> bool {
        let yes = is(self.peek(0), c);
        if yes {
            self.at += 1;
        }
        yes
    }

    fn node(&mut self, n: Node) -> usize {
        self.nodes.push(n);
        self.nodes.len() - 1
    }

    fn set(&mut self, s: Set, negated: bool, flags: Flags) -> usize {
        let s = s.tidy();
        // case-blind, the set holds canonical forms, and its inverse every unit whose canonical form is outside them
        let s = if flags.fold { s.folded() } else { s };
        let s = if negated { s.complement() } else { s };
        self.sets.push(s);
        let i = self.sets.len() - 1;
        self.node(Node::Set(i, flags))
    }

    fn flags(&self) -> Flags {
        self.stack.last().map(|f| f.flags).unwrap_or_default()
    }

    fn open(&mut self, kind: Kind, flags: Flags) {
        self.disjunctions += 1;
        let opened = self.opened;
        self.stack.push(Frame { alternatives: Vec::new(), terms: Vec::new(), kind, flags, first: opened, opened, name: None, id: self.disjunctions });
    }

    fn push_term(&mut self, n: usize) {
        if let Some(f) = self.stack.last_mut() {
            f.terms.push(n);
        }
    }

    /// The disjunction of a frame as one node.
    fn close(&mut self, frame: &mut Frame) -> usize {
        let terms = std::mem::take(&mut frame.terms);
        let last = self.node(Node::Seq(terms));
        if frame.alternatives.is_empty() {
            return last;
        }
        let mut all = std::mem::take(&mut frame.alternatives);
        all.push(last);
        self.node(Node::Alt(all))
    }

    /// `{n}`, `{n,}`, `{n,m}` at the cursor: taken only when it is one. A number too large is the largest.
    fn braces(&mut self) -> Option<(u32, u32)> {
        let start = self.at;
        let number = |p: &mut Parser| -> Option<u32> {
            let mut n: u32 = 0;
            let from = p.at;
            while let Some(d) = ascii(p.peek(0)).and_then(|c| c.to_digit(10)) {
                n = n.saturating_mul(10).saturating_add(d).min(i32::MAX as u32);
                p.at += 1;
            }
            (p.at > from).then_some(n)
        };
        let read = |p: &mut Parser| -> Option<(u32, u32)> {
            if !p.eat('{') {
                return None;
            }
            let min = number(p)?;
            let max = if p.eat(',') {
                if is(p.peek(0), '}') {
                    INFINITE
                } else {
                    number(p)?
                }
            } else {
                min
            };
            p.eat('}').then_some((min, max))
        };
        let got = read(self);
        if got.is_none() {
            self.at = start;
        }
        got
    }

    /// The quantifier after a term, applied to it. `quantifiable`: a lookbehind is not.
    fn quantify(&mut self, term: usize, first: usize, quantifiable: bool) -> Parse<usize> {
        let (min, max) = match ascii(self.peek(0)) {
            Some('*') => (0, INFINITE),
            Some('+') => (1, INFINITE),
            Some('?') => (0, 1),
            Some('{') => match self.braces() {
                Some((min, max)) => {
                    // the braces are taken already
                    self.at -= 1;
                    if min > max {
                        return Err("numbers out of order in {} quantifier");
                    }
                    (min, max)
                }
                None => return Ok(term),
            },
            _ => return Ok(term),
        };
        self.at += 1;
        if !quantifiable {
            return Err("Invalid quantifier");
        }
        let greedy = !self.eat('?');
        let count = self.opened - first;
        Ok(self.node(Node::Repeat { child: term, min, max, greedy, first: first + 1, count }))
    }

    fn atom(&mut self, n: usize) -> Parse<()> {
        let term = self.quantify(n, self.opened, true)?;
        self.push_term(term);
        Ok(())
    }

    fn unit(&mut self, c: u16) -> Parse<()> {
        let flags = self.flags();
        let n = self.node(Node::Unit(if flags.fold { fold(c) } else { c }, flags));
        self.atom(n)
    }

    fn four_hex(&self, ahead: usize) -> Option<u32> {
        (ahead..ahead + 4).try_fold(0, |n, i| Some(n * 16 + hex(self.peek(i))?))
    }

    /// `\u....`, `\u{...}` or a surrogate pair, inside a group's name; the cursor is past the `u`.
    fn name_escape(&mut self) -> Option<u32> {
        if self.eat('{') {
            let mut n: u32 = 0;
            let from = self.at;
            while let Some(d) = hex(self.peek(0)) {
                n = n.saturating_mul(16).saturating_add(d);
                self.at += 1;
                if n > 0x10_ffff {
                    return None;
                }
            }
            return (self.at > from && self.eat('}')).then_some(n);
        }
        let mut n = self.four_hex(0)?;
        self.at += 4;
        if (0xd800..0xdc00).contains(&n) && is(self.peek(0), '\\') && is(self.peek(1), 'u') {
            if let Some(low) = self.four_hex(2).filter(|l| (0xdc00..0xe000).contains(l)) {
                n = 0x10000 + ((n - 0xd800) << 10) + (low - 0xdc00);
                self.at += 6;
            }
        }
        Some(n)
    }

    /// A group's name and its `>`; the cursor is past the `<`.
    fn name(&mut self) -> Parse<Js> {
        let mut name = Js::new();
        loop {
            let Some(c) = self.peek(0) else { return Err(NAME) };
            self.at += 1;
            if c == u16::from(b'>') {
                return if name.is_empty() { Err(NAME) } else { Ok(name) };
            }
            let mut point = u32::from(c);
            if c == u16::from(b'\\') {
                if !self.eat('u') {
                    return Err(NAME);
                }
                let before = self.at;
                point = match self.name_escape() {
                    Some(n) => n,
                    None if is(self.p.get(before).copied(), '{') => return Err("Invalid Unicode escape"),
                    None => return Err(NAME),
                };
            } else if (0xd800..0xdc00).contains(&point) {
                if let Some(low) = self.peek(0).map(u32::from).filter(|l| (0xdc00..0xe000).contains(l)) {
                    point = 0x10000 + ((point - 0xd800) << 10) + (low - 0xdc00);
                    self.at += 1;
                }
            }
            let Some(ch) = char::from_u32(point) else { return Err(NAME) };
            let ok = ch == '$' || ch == '_' || ch.is_alphabetic() || (!name.is_empty() && (ch.is_alphanumeric() || ch == '\u{200c}' || ch == '\u{200d}'));
            if !ok {
                return Err(if ch.is_ascii() { NAME } else { NAME_BEYOND });
            }
            let mut buf = [0u16; 2];
            name.extend_from_slice(ch.encode_utf16(&mut buf));
        }
    }

    /// After `(`.
    fn group(&mut self) -> Parse<()> {
        let mut flags = self.flags();
        if !self.eat('?') {
            return self.capture(None);
        }
        let look = |behind, negative| Kind::Look { behind, negative };
        match ascii(self.peek(0)) {
            Some(':') => {
                self.at += 1;
                self.open(Kind::Plain, flags);
            }
            Some(c @ ('=' | '!')) => {
                self.at += 1;
                self.open(look(false, c == '!'), flags);
            }
            Some('<') => {
                self.at += 1;
                match ascii(self.peek(0)) {
                    Some(c @ ('=' | '!')) => {
                        self.at += 1;
                        self.open(look(true, c == '!'), flags);
                    }
                    _ => {
                        let name = self.name()?;
                        return self.capture(Some(name));
                    }
                }
            }
            Some('-' | 'i' | 'm' | 's') => {
                let (mut seen, mut off) = (Vec::new(), false);
                loop {
                    let c = ascii(self.peek(0));
                    self.at += 1;
                    match c {
                        Some('-') if off => return Err("Multiple dashes in flag group"),
                        Some('-') => off = true,
                        Some(f @ ('i' | 'm' | 's')) => {
                            if seen.contains(&f) {
                                return Err("Repeated flag in flag group");
                            }
                            seen.push(f);
                            let slot = match f {
                                'i' => &mut flags.fold,
                                'm' => &mut flags.multiline,
                                _ => &mut flags.dot_all,
                            };
                            *slot = !off;
                        }
                        Some(':') => break,
                        _ => return Err("Invalid group"),
                    }
                }
                if seen.is_empty() {
                    return Err("Invalid flag group");
                }
                self.open(Kind::Plain, flags);
            }
            _ => return Err("Invalid group"),
        }
        Ok(())
    }

    /// May group `j`, under `other`, share its name with the one closing? V8 13.6's rule, looser than the specification's:
    /// some disjunction still being read (the closing group's own among them), past its first alternative, either holds `j`
    /// in an earlier one, or was opened right after `j`.
    fn apart(&self, j: usize, other: &[(usize, usize)]) -> bool {
        let earlier = |f: &Frame| other.iter().any(|&(id, alternative)| id == f.id && alternative != f.alternatives.len());
        self.stack.iter().any(|f| !f.alternatives.is_empty() && (j == f.opened || earlier(f)))
    }

    /// A named group that closed: V8 looks for another of its name only now.
    fn register(&mut self, name: Js, number: usize) -> Parse<()> {
        if self.names.iter().any(|(n, j, other)| *n == name && !self.apart(*j, other)) {
            return Err("Duplicate capture group name");
        }
        let path = self.stack.iter().map(|f| (f.id, f.alternatives.len())).collect();
        self.names.push((name, number, path));
        Ok(())
    }

    fn capture(&mut self, name: Option<Js>) -> Parse<()> {
        if self.opened >= MAX_GROUPS {
            return Err("Too many captures");
        }
        self.opened += 1;
        let number = self.opened;
        let flags = self.flags();
        self.open(Kind::Capture(number), flags);
        if let Some(f) = self.stack.last_mut() {
            f.first = number - 1;
            f.name = name;
        }
        Ok(())
    }

    /// At `)`.
    fn end_group(&mut self) -> Parse<()> {
        if self.stack.len() < 2 {
            return Err("Unmatched ')'");
        }
        // while its frame is still there: the group's own alternatives count too
        if let Some((Some(name), Kind::Capture(number))) = self.stack.last_mut().map(|f| (f.name.take(), f.kind)) {
            self.register(name, number)?;
        }
        let Some(mut frame) = self.stack.pop() else { return Err("Unmatched ')'") };
        let body = self.close(&mut frame);
        let (node, quantifiable) = match frame.kind {
            Kind::Capture(i) => (self.node(Node::Capture(i, body)), true),
            Kind::Look { behind, negative } => (self.node(Node::Look { child: body, behind, negative }), !behind),
            _ => (body, true),
        };
        let term = self.quantify(node, frame.first, quantifiable)?;
        self.push_term(term);
        Ok(())
    }

    fn octal(&mut self) -> u16 {
        let mut n = 0u16;
        let digit = |p: &mut Parser, n: &mut u16| match ascii(p.peek(0)).and_then(|c| c.to_digit(8)) {
            Some(d) => {
                *n = *n * 8 + d as u16;
                p.at += 1;
                true
            }
            None => false,
        };
        if digit(self, &mut n) && digit(self, &mut n) && n < 32 {
            digit(self, &mut n);
        }
        n
    }

    /// An escape both a class and a term read; the cursor is past the `\` and `c` is not yet taken.
    fn character_escape(&mut self, class: bool) -> Parse<u16> {
        let Some(c) = self.peek(0) else { return Err("\\ at end of pattern") };
        self.at += 1;
        Ok(match ascii(Some(c)) {
            Some('f') => 12,
            Some('n') => 10,
            Some('r') => 13,
            Some('t') => 9,
            Some('v') => 11,
            Some('c') => match ascii(self.peek(0)) {
                Some(l) if l.is_ascii_alphabetic() || (class && (l.is_ascii_digit() || l == '_')) => {
                    self.at += 1;
                    l as u16 % 32
                }
                // the backslash is itself, and the `c` is read again
                _ => {
                    self.at -= 1;
                    u16::from(b'\\')
                }
            },
            Some('x') => match hex(self.peek(0)).zip(hex(self.peek(1))) {
                Some((a, b)) => {
                    self.at += 2;
                    (a * 16 + b) as u16
                }
                None => c,
            },
            Some('u') => match self.four_hex(0) {
                Some(n) => {
                    self.at += 4;
                    n as u16
                }
                None => c,
            },
            Some('0'..='7') => {
                self.at -= 1;
                self.octal()
            }
            _ => c,
        })
    }

    fn class_escape(c: Option<char>) -> Option<Set> {
        Some(match c? {
            'd' => digits(),
            'D' => digits().complement(),
            's' => spaces(),
            'S' => spaces().complement(),
            'w' => word(),
            'W' => word().complement(),
            _ => return None,
        })
    }

    /// One atom of a class: a unit, or a class escape's set.
    fn class_atom(&mut self) -> Parse<Result<u16, Set>> {
        let Some(c) = self.peek(0) else { return Err(UNTERMINATED_CLASS) };
        self.at += 1;
        if c != u16::from(b'\\') {
            return Ok(Ok(c));
        }
        let next = ascii(self.peek(0));
        if let Some(set) = Self::class_escape(next) {
            self.at += 1;
            return Ok(Err(set));
        }
        match next {
            Some('b') => {
                self.at += 1;
                Ok(Ok(8))
            }
            Some('k') if self.named => Err("Invalid escape"),
            _ => self.character_escape(true).map(Ok),
        }
    }

    /// After `[`.
    fn class(&mut self) -> Parse<()> {
        let negated = self.eat('^');
        let mut set = Set::default();
        let add = |set: &mut Set, a: Result<u16, Set>| match a {
            Ok(c) => set.add(c, c),
            Err(s) => set.0.extend(s.0),
        };
        loop {
            if self.peek(0).is_none() {
                return Err(UNTERMINATED_CLASS);
            }
            if self.eat(']') {
                break;
            }
            let from = self.class_atom()?;
            if !self.eat('-') {
                add(&mut set, from);
                continue;
            }
            match self.peek(0) {
                None => return Err(UNTERMINATED_CLASS),
                Some(c) if c == u16::from(b']') => {
                    add(&mut set, from);
                    set.add(u16::from(b'-'), u16::from(b'-'));
                }
                Some(_) => {
                    let to = self.class_atom()?;
                    match (from, to) {
                        (Ok(a), Ok(b)) if a > b => return Err("Range out of order in character class"),
                        (Ok(a), Ok(b)) => set.add(a, b),
                        (a, b) => {
                            add(&mut set, a);
                            set.add(u16::from(b'-'), u16::from(b'-'));
                            add(&mut set, b);
                        }
                    }
                }
            }
        }
        let flags = self.flags();
        let n = self.set(set, negated, flags);
        self.atom(n)
    }

    /// After `\`, outside a class.
    fn escape(&mut self) -> Parse<()> {
        let next = ascii(self.peek(0));
        let flags = self.flags();
        if let Some(set) = Self::class_escape(next) {
            self.at += 1;
            let n = self.set(set, false, flags);
            return self.atom(n);
        }
        match next {
            Some(c @ ('b' | 'B')) => {
                self.at += 1;
                let n = self.node(Node::Boundary(c == 'B'));
                self.push_term(n);
                Ok(())
            }
            Some('1'..='9') => {
                let from = self.at;
                let mut n = 0usize;
                while let Some(d) = ascii(self.peek(0)).and_then(|c| c.to_digit(10)) {
                    n = n.saturating_mul(10).saturating_add(d as usize);
                    self.at += 1;
                }
                if n <= self.total {
                    let r = self.node(Node::Back(vec![n], flags));
                    return self.atom(r);
                }
                self.at = from;
                let c = self.character_escape(false)?;
                self.unit(c)
            }
            Some('k') if self.named => {
                self.at += 1;
                if !self.eat('<') {
                    return Err("Invalid named reference");
                }
                let name = self.name()?;
                let r = self.node(Node::Back(Vec::new(), flags));
                self.references.push(Reference { node: r, name });
                self.atom(r)
            }
            _ => {
                let c = self.character_escape(false)?;
                self.unit(c)
            }
        }
    }

    fn pattern(&mut self) -> Parse<usize> {
        while let Some(c) = self.peek(0) {
            self.at += 1;
            let flags = self.flags();
            match ascii(Some(c)) {
                Some('|') => {
                    if let Some(mut f) = self.stack.pop() {
                        let terms = std::mem::take(&mut f.terms);
                        let n = self.node(Node::Seq(terms));
                        f.alternatives.push(n);
                        self.stack.push(f);
                    }
                }
                Some('(') => self.group()?,
                Some(')') => self.end_group()?,
                Some('[') => self.class()?,
                Some('.') => {
                    let n = self.node(Node::Dot(flags));
                    self.atom(n)?;
                }
                Some(a @ ('^' | '$')) => {
                    let n = self.node(if a == '^' { Node::Start(flags) } else { Node::End(flags) });
                    self.push_term(n);
                }
                Some('\\') => self.escape()?,
                Some('*' | '+' | '?') => return Err(NOTHING),
                Some('{') => {
                    self.at -= 1;
                    if self.braces().is_some() {
                        return Err(NOTHING);
                    }
                    self.at += 1;
                    self.unit(c)?;
                }
                _ => self.unit(c)?,
            }
        }
        if self.stack.len() > 1 {
            return Err("Unterminated group");
        }
        let Some(mut whole) = self.stack.pop().filter(|f| matches!(f.kind, Kind::Whole)) else { return Err("Unterminated group") };
        let root = self.close(&mut whole);
        for r in std::mem::take(&mut self.references) {
            let mut groups: Vec<usize> = self.names.iter().filter(|(n, ..)| *n == r.name).map(|(_, i, _)| *i).collect();
            groups.sort_unstable();
            if groups.is_empty() {
                return Err("Invalid named capture referenced");
            }
            if let Some(Node::Back(g, _)) = self.nodes.get_mut(r.node) {
                *g = groups;
            }
        }
        Ok(root)
    }
}

// ── compile ──────────────────────────────────────────────────────────────────────────────────────────────────────────
enum Task {
    Node(usize, bool),
    Op(Op),
    Label(usize),
}

/// The tree as a program. Targets are labels first, places at the end.
fn compile(nodes: &[Node], root: usize) -> (Vec<Op>, Vec<Vec<usize>>, usize) {
    let (mut ops, mut refs, mut labels, mut loops) = (Vec::new(), Vec::new(), Vec::new(), 0);
    let label = |labels: &mut Vec<usize>| {
        labels.push(0);
        labels.len() - 1
    };
    let mut todo = vec![Task::Op(Op::Match), Task::Node(root, false)];
    while let Some(task) = todo.pop() {
        let (n, back) = match task {
            Task::Op(op) => {
                ops.push(op);
                continue;
            }
            Task::Label(l) => {
                if let Some(slot) = labels.get_mut(l) {
                    *slot = ops.len();
                }
                continue;
            }
            Task::Node(n, back) => (n, back),
        };
        // pushed in order, then turned round: the stack gives them back as written
        let mut next: Vec<Task> = Vec::new();
        match nodes.get(n) {
            None | Some(Node::Empty) => {}
            Some(&Node::Unit(c, f)) => next.push(Task::Op(if f.fold { Op::Folded(c, back) } else { Op::Unit(c, back) })),
            Some(&Node::Set(s, f)) => next.push(Task::Op(Op::Set(s, f.fold, back))),
            Some(&Node::Dot(f)) => next.push(Task::Op(Op::Dot(f.dot_all, back))),
            Some(&Node::Start(f)) => next.push(Task::Op(Op::Start(f.multiline))),
            Some(&Node::End(f)) => next.push(Task::Op(Op::End(f.multiline))),
            Some(&Node::Boundary(not)) => next.push(Task::Op(Op::Boundary(not))),
            Some(Node::Seq(terms)) => {
                next.extend(terms.iter().map(|&t| Task::Node(t, back)));
                // behind, the last term is matched first
                if back {
                    next.reverse();
                }
            }
            Some(Node::Alt(all)) => {
                let end = label(&mut labels);
                for (i, &a) in all.iter().enumerate() {
                    if i + 1 < all.len() {
                        let other = label(&mut labels);
                        next.extend([Task::Op(Op::Split(other)), Task::Node(a, back), Task::Op(Op::Jump(end)), Task::Label(other)]);
                    } else {
                        next.push(Task::Node(a, back));
                    }
                }
                next.push(Task::Label(end));
            }
            Some(&Node::Capture(i, body)) => {
                let (from, to) = if back { (2 * i + 1, 2 * i) } else { (2 * i, 2 * i + 1) };
                next.extend([Task::Op(Op::Save(from)), Task::Node(body, back), Task::Op(Op::Save(to))]);
            }
            Some(&Node::Repeat { child, min, max, greedy, first, count }) => {
                let (head, exit) = (label(&mut labels), label(&mut labels));
                let loop_id = loops;
                loops += 1;
                next.extend([
                    Task::Op(Op::LoopInit(loop_id)),
                    Task::Label(head),
                    Task::Op(Op::LoopHead { loop_id, min, max, greedy, exit }),
                    Task::Op(Op::LoopIterate { loop_id, first, count }),
                    Task::Node(child, back),
                    Task::Op(Op::LoopEnd { loop_id, min, head }),
                    Task::Label(exit),
                ]);
            }
            Some(&Node::Look { child, behind, negative }) => {
                let end = label(&mut labels);
                next.extend([Task::Op(Op::Look { negative, end }), Task::Node(child, behind), Task::Op(Op::LookEnd), Task::Label(end)]);
            }
            Some(Node::Back(groups, f)) => {
                refs.push(groups.clone());
                next.push(Task::Op(Op::Back(refs.len() - 1, f.fold, back)));
            }
        }
        todo.extend(next.into_iter().rev());
    }
    let place = |l: &mut usize| *l = labels.get(*l).copied().unwrap_or(0);
    for op in &mut ops {
        match op {
            Op::Jump(l) | Op::Split(l) | Op::LoopHead { exit: l, .. } | Op::LoopEnd { head: l, .. } | Op::Look { end: l, .. } => place(l),
            _ => {}
        }
    }
    (ops, refs, loops)
}

impl Regex {
    /// `new RegExp(pattern, multiline ? "m" : "")`; the error is its message.
    pub fn new(pattern: &[u16], multiline: bool) -> Result<Regex, Js> {
        Regex::with(pattern, multiline, false)
    }

    /// The same with the flag `i` too.
    pub fn with(pattern: &[u16], multiline: bool, ignore_case: bool) -> Result<Regex, Js> {
        let (total, named) = survey(pattern);
        let mut p = Parser { p: pattern, at: 0, nodes: vec![Node::Empty], sets: Vec::new(), stack: Vec::new(), total, named, opened: 0, disjunctions: 0, names: Vec::new(), references: Vec::new() };
        p.open(Kind::Whole, Flags { multiline, fold: ignore_case, ..Flags::default() });
        let root = p.pattern().map_err(|why| {
            // V8 writes the flags in its own order
            let flags = match (ignore_case, multiline) {
                (true, true) => "im",
                (true, false) => "i",
                (false, true) => "m",
                (false, false) => "",
            };
            cat!["Invalid regular expression: /", pattern, "/", flags, ": ", why]
        })?;
        let (ops, refs, loops) = compile(&p.nodes, root);
        let mut names: Vec<(Js, Vec<usize>)> = Vec::new();
        p.names.sort_by_key(|n| n.1);
        for (name, group, _) in std::mem::take(&mut p.names) {
            match names.iter_mut().find(|(n, _)| *n == name) {
                Some((_, groups)) => groups.push(group),
                None => names.push((name, vec![group])),
            }
        }
        let (need, first) = literal::of(&p.nodes, &p.sets, root);
        Ok(Regex { ops, sets: p.sets, refs, groups: p.opened, names, loops, need, first })
    }

    /// `exec`, with no `g` or `y`: the first place from the start where it matches.
    pub fn exec(&self, text: &[u16]) -> Result<Option<Captures>, TooLong> {
        run::search(self, text)
    }

    /// Some one of these words is in every text it matches in, in canonical forms; None: nothing can be said.
    pub fn need(&self) -> Option<&[Js]> {
        self.need.as_deref()
    }

    /// `test`, starting only where a match can begin, with `more` steps than a search has: one for each unit of a long line
    /// costs what reading it does.
    pub fn found(&self, text: &[u16], more: u64) -> Result<bool, TooLong> {
        run::starting(self, text, self.first.as_ref(), more).map(|m| m.is_some())
    }

    pub fn test(&self, text: &[u16]) -> Result<bool, TooLong> {
        self.exec(text).map(|m| m.is_some())
    }
}
