//! What leak-check matches with: the rules of the private list (JavaScript's, flag `i`) over lines, the text of a file or a
//! blob as it is decoded, and the shortcuts that change no answer - one pass looks for the words each rule needs, and a
//! rule's matcher runs only on the lines that hold one (test/port/leak-check.mjs plays both ways by probe).

use crate::regex::{self, Regex};
use crate::text::{self, Js};

/// A search that passed the bound of steps: the rule's number from 1, and the line of the text from 1.
pub struct Runaway {
    pub rule: usize,
    pub line: usize,
}

pub struct Rule {
    re: Regex,
    /// the line as the list has it
    pub source: Js,
    /// applied in a binary too: four letters or more
    long: bool,
}

/// A rule's letters outside lookarounds, classes and escapes: an approximation, as Node counts it.
/// `source.replace(/\(\?<?[=!][^)]*\)/g, "").replace(/\[[^\]]*\]/g, "").replace(/\\./g, "").replace(/[^a-z]/gi, "").length`
fn letters(source: &[u16]) -> usize {
    let is = |s: &[u16], i: usize, c: u8| s.get(i) == Some(&u16::from(c));
    let until = |s: &[u16], from: usize, c: u8| (from..s.len()).find(|&i| is(s, i, c));
    let strip = |s: &[u16], open: &dyn Fn(&[u16], usize) -> Option<usize>, close: u8| {
        let mut out = Js::new();
        let mut i = 0;
        while i < s.len() {
            match open(s, i).and_then(|body| until(s, body, close)) {
                Some(end) => i = end + 1,
                None => {
                    out.extend(s.get(i));
                    i += 1;
                }
            }
        }
        out
    };
    let looks = |s: &[u16], i: usize| {
        if !(is(s, i, b'(') && is(s, i + 1, b'?')) {
            return None;
        }
        let at = if is(s, i + 2, b'<') { i + 3 } else { i + 2 };
        (is(s, at, b'=') || is(s, at, b'!')).then_some(at + 1)
    };
    let class = |s: &[u16], i: usize| is(s, i, b'[').then_some(i + 1);
    let s = strip(source, &looks, b')');
    let s = strip(&s, &class, b']');
    let mut count = 0;
    let mut i = 0;
    while let Some(&c) = s.get(i) {
        // `\\.`: any unit but a line end
        if c == u16::from(b'\\') && s.get(i + 1).is_some_and(|n| !matches!(n, 10 | 13 | 0x2028 | 0x2029)) {
            i += 2;
            continue;
        }
        count += usize::from(u8::try_from(c).is_ok_and(|b| b.is_ascii_alphabetic()));
        i += 1;
    }
    count
}

impl Rule {
    /// `new RegExp(t, "i")`; None: it throws.
    pub fn new(source: &[u16]) -> Option<Rule> {
        let re = Regex::with(source, false, true).ok()?;
        Some(Rule { re, source: source.to_vec(), long: letters(source) >= 4 })
    }
}

pub struct Rules {
    pub list: Vec<Rule>,
    /// every unit's canonical form
    canonical: Vec<u16>,
    /// whether a canonical form starts a needed word
    starts: Vec<bool>,
    /// (word, rule), sorted by the word's first unit
    words: Vec<(Js, usize)>,
}

fn first_of(w: &[u16]) -> u16 {
    w.first().copied().unwrap_or(0)
}

impl Rules {
    pub fn new(list: Vec<Rule>) -> Rules {
        let canonical: Vec<u16> = (0..=0xffffu16).map(regex::fold).collect();
        let mut words: Vec<(Js, usize)> = Vec::new();
        for (k, rule) in list.iter().enumerate() {
            words.extend(rule.re.need().into_iter().flatten().map(|w| (w.clone(), k)));
        }
        words.sort_by_key(|(w, _)| first_of(w));
        let mut starts = vec![false; 0x10000];
        for (w, _) in &words {
            if let Some(slot) = starts.get_mut(usize::from(first_of(w))) {
                *slot = true;
            }
        }
        Rules { list, canonical, starts, words }
    }

    fn form(&self, c: u16) -> u16 {
        self.canonical.get(usize::from(c)).copied().unwrap_or(c)
    }

    /// The rules a line may match by the words it holds.
    fn mark(&self, line: &[u16], held: &mut [bool]) {
        for (i, &c) in line.iter().enumerate() {
            let f = self.form(c);
            if self.starts.get(usize::from(f)) != Some(&true) {
                continue;
            }
            let from = self.words.partition_point(|(w, _)| first_of(w) < f);
            for (word, k) in self.words.get(from..).unwrap_or_default().iter().take_while(|(w, _)| first_of(w) == f) {
                let here = line.get(i..i + word.len()).is_some_and(|at| at.iter().zip(word).all(|(&c, &w)| self.form(c) == w));
                if here {
                    if let Some(slot) = held.get_mut(*k) {
                        *slot = true;
                    }
                }
            }
        }
    }

    /// The rules (numbers from 1) that match this line, of those `binary` lets apply, in their order. Err: the rule that
    /// passed the bound of steps on it.
    fn line(&self, line: &[u16], binary: bool, held: &mut [bool], out: &mut Vec<usize>) -> Result<(), usize> {
        held.fill(false);
        self.mark(line, held);
        for ((k, rule), &marked) in self.list.iter().enumerate().zip(held.iter()) {
            if (binary && !rule.long) || (rule.re.need().is_some() && !marked) {
                continue;
            }
            // one step a unit is what reading the line costs: the bound is for a pattern that runs away
            if rule.re.found(line, 8 * line.len() as u64).map_err(|_| k + 1)? {
                out.push(k + 1);
            }
        }
        Ok(())
    }

    /// `scan(text, rules)`: (line from 1, rule from 1).
    pub fn scan(&self, text: &[u16]) -> Result<Vec<(usize, usize)>, Runaway> {
        let mut held = vec![false; self.list.len()];
        let (mut out, mut of_line) = (Vec::new(), Vec::new());
        for (i, line) in text::split(text, '\n').enumerate() {
            self.line(line, false, &mut held, &mut of_line).map_err(|rule| Runaway { rule, line: i + 1 })?;
            out.extend(of_line.drain(..).map(|k| (i + 1, k)));
        }
        Ok(out)
    }

    /// `hitsOf(buf, rules)`: (where, rule). A binary's are one a rule, with no line. Err: the same of the rule that passed
    /// the bound of steps.
    pub fn hits(&self, buf: &[u8]) -> Result<Vec<(Js, usize)>, (Js, usize)> {
        let (le, be) = (buf.starts_with(&[0xff, 0xfe]), buf.starts_with(&[0xfe, 0xff]));
        let nul = buf.contains(&0);
        let rest = || buf.get(2..).unwrap_or_default();
        let whole = if le {
            Some(units(rest(), u16::from_le_bytes))
        } else if be {
            Some(units(rest(), u16::from_be_bytes))
        } else if !nul {
            Some(text::from_bytes(buf))
        } else {
            None
        };
        let numbered = |line: usize| text::j(&format!(":{line}"));
        if !nul {
            let found = self.scan(&whole.unwrap_or_default()).map_err(|r| (numbered(r.line), r.rule))?;
            return Ok(found.into_iter().map(|(line, k)| (numbered(line), k)).collect());
        }
        let at = text::j(" (binary, its printable runs)");
        let mut seen = Seen { rules: self, binary: !(le || be), held: vec![false; self.list.len()], found: Vec::new(), of_line: Vec::new() };
        match whole {
            // UTF-16 by its mark: its own text, every rule
            Some(t) => seen.lines(&t).map_err(|k| (at.clone(), k))?,
            None => seen.runs(buf).map_err(|k| (at.clone(), k))?,
        }
        Ok(seen.found.into_iter().map(|k| (at.clone(), k)).collect())
    }
}

/// `toString("utf16le")` of the pairs, an odd byte dropped; a lone surrogate stays.
fn units(buf: &[u8], join: fn([u8; 2]) -> u16) -> Js {
    buf.chunks_exact(2).map(|p| join([p.first().copied().unwrap_or(0), p.get(1).copied().unwrap_or(0)])).collect()
}

/// `[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]`
fn cut(c: u16) -> bool {
    matches!(c, 0..=8 | 11 | 12 | 14..=31 | 127 | 0xfffd)
}

/// The rules seen in a binary, each once, in the order of their first line.
struct Seen<'a> {
    rules: &'a Rules,
    binary: bool,
    held: Vec<bool>,
    found: Vec<usize>,
    of_line: Vec<usize>,
}

impl Seen<'_> {
    fn lines(&mut self, t: &[u16]) -> Result<(), usize> {
        for line in text::split(t, '\n') {
            self.rules.line(line, self.binary, &mut self.held, &mut self.of_line)?;
            for k in self.of_line.drain(..) {
                if !self.found.contains(&k) {
                    self.found.push(k);
                }
            }
        }
        Ok(())
    }

    /// A binary's printable runs of four or more, as it reads in six ways; one decoding is held at a time.
    fn runs(&mut self, buf: &[u8]) -> Result<(), usize> {
        let odd = buf.get(1..).unwrap_or_default();
        let mut any = false;
        for way in 0..6 {
            let t: Js = match way {
                0 => text::from_bytes(buf),
                1 => buf.iter().map(|&b| u16::from(b)).collect(),
                2 => units(buf, u16::from_le_bytes),
                3 => units(odd, u16::from_le_bytes),
                4 => units(buf, u16::from_be_bytes),
                _ => units(odd, u16::from_be_bytes),
            };
            for run in t.split(|&c| cut(c)) {
                let from = run.iter().position(|&c| !text::is_space(c));
                let to = run.iter().rposition(|&c| !text::is_space(c));
                if from.zip(to).is_some_and(|(a, b)| b + 1 - a >= 4) {
                    any = true;
                    self.lines(run)?;
                }
            }
        }
        // no run at all is the empty text, which a rule may match
        if !any {
            self.lines(&[])?;
        }
        Ok(())
    }
}
