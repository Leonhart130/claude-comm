//! What a search may skip without changing an answer, read off the tree: what every match must hold, and what a match can
//! begin with. Both in canonical forms (fold), whatever the flags: a need of the text folded is a need of the text. The
//! tree is built children first, so one pass in its order reads it, with no recursion.

use super::{fold, Node, Set};
use crate::text::Js;

/// The longest run a repeat is unrolled to, and the most ways a need may have: a rule that is a list of some hundreds of
/// names keeps its words, and is tried only on the lines that hold one.
const LONGEST: usize = 64;
const MOST: usize = 512;

#[derive(Default)]
struct Read {
    /// it matches exactly these units (folded), every time
    exact: Option<Js>,
    /// some one of these is in every text it matches in
    need: Option<Vec<Js>>,
    /// the canonical forms of the units a match can begin with; None: any
    first: Option<Set>,
    /// it can match nothing
    empty: bool,
}

/// The better of two needs: the longer shortest word, then the fewer words.
fn better(a: Option<Vec<Js>>, b: Option<Vec<Js>>) -> Option<Vec<Js>> {
    let worth = |n: &[Js]| (n.iter().map(Vec::len).min().unwrap_or(0), MOST - n.len().min(MOST));
    match (a, b) {
        (Some(a), Some(b)) => Some(if worth(&b) > worth(&a) { b } else { a }),
        (a, b) => a.or(b),
    }
}

fn word(s: &Js) -> Option<Vec<Js>> {
    (!s.is_empty()).then(|| vec![s.clone()])
}

fn join(a: Option<Set>, b: &Option<Set>) -> Option<Set> {
    let (mut a, b) = (a?, b.as_ref()?);
    a.0.extend_from_slice(&b.0);
    Some(a.tidy())
}

/// The one unit a set holds.
fn single(s: &Set) -> Option<u16> {
    match s.0.as_slice() {
        [(from, to)] if from == to => Some(*from),
        _ => None,
    }
}

fn zero_width(need: Option<Vec<Js>>) -> Read {
    Read { exact: Some(Js::new()), need, first: Some(Set::default()), empty: true }
}

fn any(empty: bool) -> Read {
    Read { empty, ..Read::default() }
}

/// `c` is a canonical form already when `folded`; folding it again is not assumed to leave it.
fn unit(c: u16, folded: bool) -> Read {
    let c = if folded { c } else { fold(c) };
    Read { exact: Some(vec![c]), need: Some(vec![vec![c]]), first: Some(Set(vec![(c, c)])), empty: false }
}

fn sequence(read: &[Read], terms: &[usize]) -> Read {
    let mut exact = Some(Js::new());
    let (mut run, mut need) = (Js::new(), None);
    let (mut first, mut empty) = (Some(Set::default()), true);
    for t in terms.iter().filter_map(|&t| read.get(t)) {
        match &t.exact {
            Some(s) if run.len() + s.len() <= LONGEST * 4 => run.extend_from_slice(s),
            _ => {
                need = better(need, word(&run));
                run.clear();
            }
        }
        match (&mut exact, &t.exact) {
            (Some(all), Some(s)) if all.len() + s.len() <= LONGEST => all.extend_from_slice(s),
            _ => exact = None,
        }
        need = better(need, t.need.clone());
        if empty {
            first = join(first, &t.first);
            empty = t.empty;
        }
    }
    need = better(need, word(&run));
    Read { exact, need, first, empty }
}

fn alternatives(read: &[Read], all: &[usize]) -> Read {
    let mut need = Some(Vec::new());
    let (mut first, mut empty) = (Some(Set::default()), false);
    for a in all.iter().filter_map(|&a| read.get(a)) {
        need = match (need, &a.need) {
            (Some(mut n), Some(more)) if n.len() + more.len() <= MOST => {
                n.extend_from_slice(more);
                Some(n)
            }
            _ => None,
        };
        first = join(first, &a.first);
        empty |= a.empty;
    }
    Read { exact: None, need: need.filter(|n| !n.is_empty()), first, empty }
}

fn repeat(child: &Read, min: u32, max: u32) -> Read {
    if max == 0 {
        return zero_width(None);
    }
    if min == 0 {
        return Read { exact: None, need: None, first: child.first.clone(), empty: true };
    }
    let exact = match &child.exact {
        Some(s) if min == max && (min as usize).saturating_mul(s.len()) <= LONGEST => Some(s.repeat(min as usize)),
        _ => None,
    };
    let need = better(exact.as_ref().and_then(word), child.need.clone());
    Read { exact, need, first: child.first.clone(), empty: child.empty }
}

/// (what a match must hold, what it can begin with): each None when nothing can be said.
pub(super) fn of(nodes: &[Node], sets: &[Set], root: usize) -> (Option<Vec<Js>>, Option<Set>) {
    let mut read: Vec<Read> = Vec::with_capacity(nodes.len());
    let child = |read: &[Read], i: usize| read.get(i).map_or_else(|| any(true), |r| Read { exact: r.exact.clone(), need: r.need.clone(), first: r.first.clone(), empty: r.empty });
    for node in nodes {
        let said = match node {
            Node::Empty | Node::Start(_) | Node::End(_) | Node::Boundary(_) => zero_width(None),
            Node::Unit(c, f) => unit(*c, f.fold),
            Node::Set(s, f) => match sets.get(*s) {
                Some(set) => match single(set) {
                    Some(c) => unit(c, f.fold),
                    // case-blind, the set already holds canonical forms
                    None => Read { exact: None, need: None, first: Some(if f.fold { set.clone() } else { set.folded() }), empty: false },
                },
                None => any(true),
            },
            Node::Dot(_) => any(false),
            Node::Seq(terms) => sequence(&read, terms),
            Node::Alt(all) => alternatives(&read, all),
            Node::Capture(_, body) => child(&read, *body),
            Node::Repeat { child: c, min, max, .. } => repeat(&child(&read, *c), *min, *max),
            // what a look ahead or behind holds is in the text too; a negative one says nothing
            Node::Look { child: c, negative, .. } => zero_width(if *negative { None } else { child(&read, *c).need }),
            // what a group captured: anything, or nothing
            Node::Back(..) => any(true),
        };
        read.push(said);
    }
    let Some(whole) = read.get(root) else { return (None, None) };
    let first = if whole.empty { None } else { whole.first.clone() };
    (whole.need.clone(), first)
}
