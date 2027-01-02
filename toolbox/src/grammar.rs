//! What the tools that act refuse on their command line (A162): an unknown flag, a lookalike of "--", a bare word past the
//! tool's grammar, and (where `eaten`) a valued flag with no value or whose value is a flag. Nothing is done then.

use crate::text::{self, Js};

pub struct Grammar {
    pub tool: &'static str,
    pub known: &'static [&'static str],
    pub valued: &'static [&'static str],
    /// how many bare words it takes
    pub words: usize,
    pub eaten: bool,
}

fn among(a: &[u16], list: &[&str]) -> bool {
    list.iter().any(|f| text::eq(a, f))
}

/// The whole sentence, with its line end, or None.
pub fn refusal(args: &[Js], g: &Grammar) -> Option<Js> {
    let mut why: Vec<Js> = Vec::new();
    let mut bare = 0;
    let mut before: Option<&Js> = None;
    for (i, a) in args.iter().enumerate() {
        let valued = before.filter(|b| among(b, g.valued));
        before = Some(a);
        if let Some(flag) = valued {
            if g.eaten && a.first() == Some(&0x2d) {
                why.push(cat![flag, " needs a value, and ", a, " is a flag"]);
            }
            continue;
        }
        match a.first() {
            Some(&c @ (0x2010..=0x2015 | 0x2212)) => {
                let what = match c {
                    0x2013 => text::j("an en dash"),
                    0x2014 => text::j("an em dash"),
                    _ => text::j(&format!("U+{c:x}")),
                };
                why.push(cat![a, " starts with ", what, ", not \"--\""]);
            }
            Some(0x2d) => {
                if !among(a, g.known) && !among(a, g.valued) {
                    why.push(cat!["unknown flag ", a]);
                }
            }
            _ => {
                bare += 1;
                if bare > g.words {
                    let most = if g.words > 0 { cat!["at most ", g.words] } else { text::j("no") };
                    let s = if g.words == 1 { "" } else { "s" };
                    why.push(cat!["unexpected argument ", a, " (this tool takes ", most, " bare word", s, ")"]);
                }
            }
        }
        if g.eaten && among(a, g.valued) && i + 1 == args.len() {
            why.push(cat![a, " needs a value"]);
        }
    }
    (!why.is_empty()).then(|| cat![g.tool, ": ", text::join(&why, "; "), " - nothing was done. ", g.tool, ".mjs --help\n"])
}
