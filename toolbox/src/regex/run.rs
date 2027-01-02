//! The matcher: a program, a place in the text, and a stack of what to undo and where to go back to.

use super::{fold, Op, Regex, Set, INFINITE};

/// Instructions one search may run: V8 has no bound.
const STEPS: u64 = 50_000_000;
/// Entries the way back may hold.
const DEPTH: usize = 4_000_000;
const UNSET: usize = usize::MAX;

/// The search took more than it may.
#[derive(Debug, PartialEq)]
pub struct TooLong;

/// The whole match, then each group: its ends in units, None when it took no part.
pub type Captures = Vec<Option<(usize, usize)>>;

enum Back {
    /// go on there
    Choice { pc: usize, at: usize },
    /// a register held this
    Undo { register: usize, old: usize },
    /// a lookaround began here
    Barrier { at: usize, negative: bool, end: usize },
}

struct Machine<'a> {
    re: &'a Regex,
    text: &'a [u16],
    /// two for each capture (the whole match first), then each loop's count, then where its iteration began
    registers: Vec<usize>,
    stack: Vec<Back>,
    /// where in the stack each open lookaround's barrier is
    barriers: Vec<usize>,
    steps: u64,
    limit: u64,
}

fn line_end(c: Option<u16>) -> bool {
    matches!(c, Some(10 | 13 | 0x2028 | 0x2029))
}

fn word(c: Option<u16>) -> bool {
    c.is_some_and(|c| c < 128 && ((c as u8).is_ascii_alphanumeric() || c == u16::from(b'_')))
}

impl Machine<'_> {
    fn get(&self, register: usize) -> usize {
        self.registers.get(register).copied().unwrap_or(UNSET)
    }

    fn put(&mut self, register: usize, value: usize) {
        if let Some(slot) = self.registers.get_mut(register) {
            let old = std::mem::replace(slot, value);
            if old != value {
                self.stack.push(Back::Undo { register, old });
            }
        }
    }

    fn count_of(&self, loop_id: usize) -> usize {
        2 * (self.re.groups + 1) + loop_id
    }

    fn start_of(&self, loop_id: usize) -> usize {
        2 * (self.re.groups + 1) + self.re.loops + loop_id
    }

    /// The unit the next step would take, and the place after it.
    fn next(&self, at: usize, back: bool) -> Option<(u16, usize)> {
        let i = if back { at.checked_sub(1)? } else { at };
        let c = *self.text.get(i)?;
        Some((c, if back { i } else { i + 1 }))
    }

    /// The way back: to the latest choice. False: there is none.
    fn retreat(&mut self, pc: &mut usize, at: &mut usize) -> bool {
        while let Some(entry) = self.stack.pop() {
            match entry {
                Back::Choice { pc: p, at: a } => {
                    (*pc, *at) = (p, a);
                    return true;
                }
                Back::Undo { register, old } => {
                    if let Some(slot) = self.registers.get_mut(register) {
                        *slot = old;
                    }
                }
                Back::Barrier { at: a, negative, end } => {
                    self.barriers.pop();
                    // nothing inside matched: that is what a negative one asks
                    if negative {
                        (*pc, *at) = (end, a);
                        return true;
                    }
                }
            }
        }
        false
    }

    /// A lookaround's body matched. Its choices go; a positive one keeps what it captured, a negative one keeps nothing.
    fn close(&mut self, pc: &mut usize, at: &mut usize) -> bool {
        let Some(barrier) = self.barriers.pop() else { return false };
        let mut kept = Vec::new();
        while self.stack.len() > barrier + 1 {
            if let Some(Back::Undo { register, old }) = self.stack.pop() {
                kept.push((register, old));
            }
        }
        let Some(Back::Barrier { at: a, negative, end }) = self.stack.pop() else { return false };
        if negative {
            // latest first, as they were popped
            for (register, old) in kept {
                if let Some(slot) = self.registers.get_mut(register) {
                    *slot = old;
                }
            }
            return false;
        }
        self.stack.extend(kept.into_iter().rev().map(|(register, old)| Back::Undo { register, old }));
        (*pc, *at) = (end, a);
        true
    }

    /// A reference back. A name several groups share is each of them in turn, the latest first, as V8 has it; one that
    /// took no part is nothing.
    fn again(&mut self, groups: usize, folded: bool, back: bool, at: &mut usize) -> bool {
        let re = self.re;
        let Some(list) = re.refs.get(groups) else { return false };
        list.iter().rev().all(|&g| self.once(g, folded, back, at))
    }

    /// The units group `g` captured, again before or after `at`.
    fn once(&mut self, g: usize, folded: bool, back: bool, at: &mut usize) -> bool {
        let (start, end) = (self.get(2 * g), self.get(2 * g + 1));
        if start == UNSET || end == UNSET {
            return true;
        }
        let length = end.saturating_sub(start);
        let from = if back { at.checked_sub(length) } else { Some(*at) };
        let Some(from) = from else { return false };
        let (Some(a), Some(b)) = (self.text.get(start..start + length), self.text.get(from..from + length)) else { return false };
        self.steps += length as u64;
        let same = if folded { a.iter().zip(b).all(|(&x, &y)| fold(x) == fold(y)) } else { a == b };
        if same {
            *at = if back { from } else { from + length };
        }
        same
    }

    /// From `start`: the end of the first match the program finds.
    fn run(&mut self, start: usize) -> Result<Option<usize>, TooLong> {
        let re = self.re;
        let (mut pc, mut at) = (0, start);
        loop {
            self.steps += 1;
            if self.steps > self.limit || self.stack.len() > DEPTH {
                return Err(TooLong);
            }
            let Some(op) = re.ops.get(pc) else { return Ok(None) };
            pc += 1;
            let ok = match *op {
                Op::Unit(c, back) => self.next(at, back).filter(|&(u, _)| u == c).map(|(_, to)| at = to).is_some(),
                Op::Folded(c, back) => self.next(at, back).filter(|&(u, _)| fold(u) == c).map(|(_, to)| at = to).is_some(),
                Op::Set(set, folded, back) => self
                    .next(at, back)
                    .filter(|&(u, _)| re.sets.get(set).is_some_and(|s| s.has(if folded { fold(u) } else { u })))
                    .map(|(_, to)| at = to)
                    .is_some(),
                Op::Dot(all, back) => self.next(at, back).filter(|&(u, _)| all || !line_end(Some(u))).map(|(_, to)| at = to).is_some(),
                Op::Start(multiline) => at == 0 || (multiline && line_end(at.checked_sub(1).and_then(|i| self.text.get(i)).copied())),
                Op::End(multiline) => at == self.text.len() || (multiline && line_end(self.text.get(at).copied())),
                Op::Boundary(not) => {
                    let before = word(at.checked_sub(1).and_then(|i| self.text.get(i)).copied());
                    (before != word(self.text.get(at).copied())) != not
                }
                Op::Save(register) => {
                    self.put(register, at);
                    true
                }
                Op::Jump(to) => {
                    pc = to;
                    true
                }
                Op::Split(other) => {
                    self.stack.push(Back::Choice { pc: other, at });
                    true
                }
                Op::LoopInit(loop_id) => {
                    self.put(self.count_of(loop_id), 0);
                    true
                }
                Op::LoopHead { loop_id, min, max, greedy, exit } => {
                    let done = self.get(self.count_of(loop_id));
                    if max != INFINITE && done >= max as usize {
                        pc = exit;
                    } else if done >= min as usize {
                        if greedy {
                            self.stack.push(Back::Choice { pc: exit, at });
                        } else {
                            self.stack.push(Back::Choice { pc, at });
                            pc = exit;
                        }
                    }
                    true
                }
                Op::LoopIterate { loop_id, first, count } => {
                    self.put(self.start_of(loop_id), at);
                    for register in 2 * first..2 * (first + count) {
                        self.put(register, UNSET);
                    }
                    true
                }
                Op::LoopEnd { loop_id, min, head } => {
                    let done = self.get(self.count_of(loop_id));
                    // an iteration past the least that took nothing is no iteration
                    if done >= min as usize && at == self.get(self.start_of(loop_id)) {
                        false
                    } else {
                        self.put(self.count_of(loop_id), done + 1);
                        pc = head;
                        true
                    }
                }
                Op::Look { negative, end } => {
                    self.barriers.push(self.stack.len());
                    self.stack.push(Back::Barrier { at, negative, end });
                    true
                }
                Op::LookEnd => self.close(&mut pc, &mut at),
                Op::Back(groups, folded, back) => self.again(groups, folded, back, &mut at),
                Op::Match => return Ok(Some(at)),
            };
            if !ok && !self.retreat(&mut pc, &mut at) {
                return Ok(None);
            }
        }
    }
}

pub(super) fn search(re: &Regex, text: &[u16]) -> Result<Option<Captures>, TooLong> {
    starting(re, text, None, 0)
}

/// `first`: the canonical forms a match can begin with, when every match takes a unit.
pub(super) fn starting(re: &Regex, text: &[u16], first: Option<&Set>, more: u64) -> Result<Option<Captures>, TooLong> {
    let registers = 2 * (re.groups + 1) + 2 * re.loops;
    let mut m = Machine { re, text, registers: Vec::new(), stack: Vec::new(), barriers: Vec::new(), steps: 0, limit: STEPS.saturating_add(more) };
    for start in 0..=text.len() {
        if let Some(first) = first {
            if !text.get(start).is_some_and(|&c| first.has(fold(c))) {
                continue;
            }
        }
        m.registers.clear();
        m.registers.resize(registers, UNSET);
        m.stack.clear();
        m.barriers.clear();
        // preparing a start costs what its registers do
        m.steps += registers as u64 / 16;
        if let Some(end) = m.run(start)? {
            let mut out = vec![Some((start, end))];
            out.extend((1..=re.groups).map(|g| Some((m.get(2 * g), m.get(2 * g + 1))).filter(|&(s, e)| s != UNSET && e != UNSET)));
            return Ok(Some(out));
        }
    }
    Ok(None)
}
