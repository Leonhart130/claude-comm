//! The refusal every tool of the Node sources writes inline: an unknown flag, a lookalike of "--" or a bare word past the
//! tool's grammar refuses the whole call, and nothing is read nor done.

use crate::text::{self, Js};

/// What to say, or None for a call that may go on. The value of a valued flag is never read as a flag.
pub fn refusal(tool: &str, argv: &[Js], known: &[&str], valued: &[&str], words: usize) -> Option<Js> {
    let among = |list: &[&str], a: &[u16]| list.iter().any(|v| text::eq(a, v));
    let mut why: Vec<Js> = Vec::new();
    let mut before: Option<&Js> = None;
    let mut bare = 0;
    for a in argv {
        let value = before.is_some_and(|b| among(valued, b));
        before = Some(a);
        if value {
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
                if !among(known, a) && !among(valued, a) {
                    why.push(cat!["unknown flag ", a]);
                }
            }
            _ => {
                bare += 1;
                if bare > words {
                    let most = if words == 0 { text::j("no") } else { text::j(&format!("at most {words}")) };
                    let many = if words == 1 { "" } else { "s" };
                    why.push(cat!["unexpected argument ", a, " (this tool takes ", most, " bare word", many, ")"]);
                }
            }
        }
    }
    (!why.is_empty()).then(|| cat![tool, ": ", text::join(&why, "; "), " - nothing was done. ", tool, ".mjs --help"])
}
