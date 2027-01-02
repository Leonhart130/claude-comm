//! What is typed and proved: erase the bus's own text, bring a box's start into view, type a bell and see it leave. They take
//! the window as a `Typist`: a read, a send, a clock and a wait (`eraseOwn`, `startInView`, `typeAndProve` of bin/wake.mjs,
//! which says which loss each line is there for).

use super::bus::{kept_under, start_own};
use super::reading::{may_hide, piece_of, same_text, shows, squash, start_of, Reading, CUT_MIN};
use crate::host::Keys;
use crate::json::{Obj, Value};
use crate::terminal::Sent;
use crate::text::{self, Js};

/// A window being typed in.
pub trait Typist {
    fn read(&mut self) -> Reading;
    fn send(&mut self, typed: &[u16]) -> Sent;
    /// `Date.now()`
    fn now(&mut self) -> f64;
    fn sleep(&mut self, ms: f64);
    fn keys(&self) -> &'static Keys;
}

pub const ANSWER_MS: f64 = 5000.0;
pub const LANDING_MS: f64 = 3500.0;
pub const ERASE_MAX_MS: f64 = 35_000.0;
pub const SHOWN_MS: f64 = 1500.0;
pub const TAKEN_MS: f64 = 1500.0;

/// `send-text failed: ..`
pub fn failed(a: &Sent) -> Js {
    let said = text::trim(&a.stderr);
    cat!["send-text failed: ", text::head(&said, 80)]
}

fn key<T: Typist>(w: &mut T, k: &str) -> Sent {
    w.send(&text::j(k))
}

fn text_of(s: &Reading) -> &[u16] {
    s.text.as_deref().unwrap_or_default()
}

// ── erase ───────────────────────────────────────────────────────────────────────────────────────────────────────────

#[derive(Debug)]
pub struct Erasing<'a> {
    pub press_ms: f64,
    pub presses: usize,
    /// the text the caller typed: its start is the bus's too
    pub own: &'a [u16],
    pub answer_ms: f64,
    pub max_ms: f64,
}

impl Default for Erasing<'_> {
    fn default() -> Self {
        Erasing { press_ms: 150.0, presses: 60, own: &[], answer_ms: ANSWER_MS, max_ms: ERASE_MAX_MS }
    }
}

#[derive(Debug, Default)]
pub struct Erased {
    pub erased: bool,
    pub presses: usize,
    pub why: Option<Js>,
    /// the box does not answer its keys
    pub stalled: bool,
    pub pending: Option<usize>,
    pub slow: bool,
}

impl Erased {
    pub fn value(&self) -> Value {
        let mut o = Obj::new();
        o.put("erased", Value::Bool(self.erased));
        o.put("presses", Value::Num(self.presses as f64));
        if self.stalled {
            o.put("stalled", Value::Bool(true));
        }
        if let Some(p) = self.pending {
            o.put("pending", Value::Num(p as f64));
        }
        if self.slow {
            o.put("slow", Value::Bool(true));
        }
        if let Some(why) = &self.why {
            o.put_str("why", why);
        }
        Value::Obj(o)
    }
}

/// `ok|typed|rows|text`: what a press is seen to change.
fn sig(s: &Reading) -> (bool, bool, Option<u64>, Option<&Js>) {
    (s.ok, s.typed, s.rows.map(f64::to_bits), s.text.as_ref())
}

/// A press landed only if the reading shows the box, emptied or changed.
fn landed(s: &Reading, from: &Reading) -> bool {
    (s.ok && !from.ok) || (s.typed && sig(s) != sig(from))
}

fn moved(a: &Reading, b: &Reading) -> bool {
    sig(a) != sig(b) || matches!((a.cursor_at_start, b.cursor_at_start), (Some(x), Some(y)) if x != y)
}

/// Every row in view that is not blank: what presses may take.
fn allow_of(v: &Reading) -> f64 {
    let lines = v.rows_number() - v.blank.unwrap_or(0.0);
    let least = if may_hide(v) { 1.0 } else { 2.0 };
    if lines.is_nan() {
        f64::NAN
    } else {
        lines.max(least)
    }
}

struct Eraser<'a, T: Typist> {
    w: &'a mut T,
    o: &'a Erasing<'a>,
    ours: &'a dyn Fn(&Reading) -> bool,
    t0: f64,
    /// a cursor ever seen at the start
    ever_start: bool,
    n: usize,
    /// presses not yet seen to land
    pending: usize,
}

impl<T: Typist> Eraser<'_, T> {
    fn look(&mut self) -> Reading {
        let s = self.w.read();
        if s.cursor_at_start == Some(true) {
            self.ever_start = true;
        }
        s
    }

    /// Read until `changed`, at most `answer_ms` (and not past the erase's own deadline).
    fn answer(&mut self, changed: &dyn Fn(&Reading) -> bool) -> Reading {
        let mut s = self.look();
        let t = self.w.now();
        while !changed(&s) && self.w.now() - t < self.o.answer_ms && self.w.now() - self.t0 < self.o.max_ms {
            self.w.sleep(40.0);
            s = self.look();
        }
        s
    }

    fn not_erased(&self, why: Js) -> Erased {
        Erased { presses: self.n, why: Some(why), ..Erased::default() }
    }

    /// An erase that ends its presses unseen is a stall.
    fn leave(&self, mut r: Erased) -> Erased {
        if self.pending > 0 && !r.erased {
            r.stalled = true;
            r.pending = Some(self.pending);
        }
        r
    }

    fn done(&self) -> Erased {
        Erased { erased: true, presses: self.n, ..Erased::default() }
    }

    fn judged(&self, e: &Reading) -> Option<Erased> {
        if e.ok {
            Some(self.done())
        } else if !e.typed {
            let why = e.why.clone().unwrap_or_else(|| text::j("undefined"));
            Some(self.leave(self.not_erased(cat!["the box went away when its end was asked for: ", why])))
        } else if squash(text_of(e)).is_empty() || !(self.ours)(e) {
            Some(self.not_erased(text::j("the box's end, brought into view, is not the bus's own text - left alone")))
        } else {
            None
        }
    }

    /// One Ctrl+E: the end brought into view and read. None when nothing moved.
    fn to_end(&mut self, from: &Reading, by_cursor: bool) -> Option<Reading> {
        let end = self.w.keys().end;
        key(self.w, end);
        self.w.sleep(self.o.press_ms);
        let ok = |s: &Reading| (s.typed || s.ok) && if by_cursor { moved(s, from) } else { sig(s) != sig(from) };
        let mut e = self.answer(&ok);
        if e.ok {
            self.w.sleep(self.o.press_ms);
            let again = self.look();
            if again.typed {
                e = again;
            }
        }
        if !e.typed && !e.ok {
            return Some(e);
        }
        if !ok(&e) {
            return None;
        }
        if !by_cursor || sig(&e) != sig(from) {
            return Some(e);
        }
        // read again until the cursor is KNOWN
        let t = self.w.now();
        loop {
            let again = self.look();
            if again.ok {
                self.w.sleep(self.o.press_ms);
                if !self.look().typed {
                    return Some(again);
                }
                if self.w.now() - t >= self.o.answer_ms {
                    return None;
                }
            } else if !again.typed {
                if self.w.now() - t >= self.o.answer_ms {
                    return Some(again);
                }
            } else if again.cursor_at_start == Some(true) {
                return None;
            } else if again.cursor_at_start == Some(false) || sig(&again) != sig(from) {
                return Some(again);
            } else if self.w.now() - t >= self.o.answer_ms {
                return None;
            }
            self.w.sleep(40.0);
        }
    }

    /// Past the deadline: the presses still pending get their wait, once.
    fn out_of_time(&mut self, mut prev: Reading) -> Erased {
        let until = self.w.now() + self.o.answer_ms;
        while self.pending > 0 && self.w.now() < until {
            let s = self.look();
            if s.ok {
                self.w.sleep(self.o.press_ms);
                if !self.look().typed {
                    return self.done();
                }
            } else if landed(&s, &prev) {
                self.pending -= 1;
                prev = s;
            }
            self.w.sleep(40.0);
        }
        let why = cat!["erasing took over ", self.o.max_ms / 1000.0, " s - what is left waits for the next look"];
        self.leave(Erased { slow: true, ..self.not_erased(why) })
    }

    fn silent(&self, why: Js) -> Erased {
        Erased { stalled: true, ..self.not_erased(why) }
    }

    fn run(&mut self, first: Reading) -> Erased {
        let answer_ms = self.o.answer_ms;
        let mut before = squash(text_of(&first));
        let mut prev = first;
        let (mut nudged, mut last_quiet) = (false, false);
        while self.n < self.o.presses {
            if self.w.now() - self.t0 > self.o.max_ms {
                return self.out_of_time(prev);
            }
            // the cursor known at its start, or lines hidden below: the end first, no press spent
            if prev.cursor_at_start == Some(true) || prev.hidden_below.is_some_and(|n| n > 0.0) {
                let for_end = prev.cursor_at_start != Some(true);
                let Some(e) = self.to_end(&prev, !for_end) else {
                    if for_end {
                        return self.leave(self.not_erased(text::j("its end is hidden below the cursor and a Ctrl+E did not bring it into view: a text of several lines - left alone")));
                    }
                    let why = cat!["the box did not answer a Ctrl+E within ", answer_ms, " ms: it does not answer its keys - left alone"];
                    return Erased { pending: Some(self.pending + 1), ..self.silent(why) };
                };
                if let Some(j) = self.judged(&e) {
                    return j;
                }
                if e.hidden_below.is_some_and(|n| n > 0.0) {
                    return self.leave(self.not_erased(text::j("lines are still hidden below the cursor after a Ctrl+E: a text of several lines, somebody's - left alone")));
                }
                before = squash(text_of(&e));
                prev = e;
                continue;
            }
            // after a quiet press, as many pending as it may take but one: one Ctrl+E, the test
            if last_quiet && !nudged && self.pending as f64 >= allow_of(&prev) - 1.0 {
                nudged = true;
                if let Some(e) = self.to_end(&prev, false) {
                    if e.typed || e.ok {
                        self.pending = self.pending.saturating_sub(1);
                    }
                    if let Some(j) = self.judged(&e) {
                        return j;
                    }
                    before = squash(text_of(&e));
                    prev = e;
                    last_quiet = false;
                    continue;
                }
                if may_hide(&prev) && (prev.cursor_at_start != Some(false) || self.ever_start) {
                    let why = cat!["the box did not answer its presses nor a Ctrl+E within ", answer_ms, " ms: it does not answer its keys - left alone"];
                    return Erased { pending: Some(self.pending + 1), ..self.silent(why) };
                }
            }
            // the bound before every press, against the view now
            if (self.pending + 1) as f64 > allow_of(&prev) {
                return self.silent(cat!["the box did not answer for ", answer_ms, " ms, ", self.pending, " press(es) pending: it does not answer its keys - left alone"]);
            }
            let kill = self.w.keys().kill;
            key(self.w, kill);
            self.n += 1;
            self.pending += 1;
            self.w.sleep(self.o.press_ms);
            let mut now = self.answer(&|s| landed(s, &prev));
            // "empty" read twice
            if now.ok {
                self.w.sleep(self.o.press_ms);
                let again = self.look();
                if again.typed {
                    now = again;
                }
            }
            let quiet = !landed(&now, &prev);
            if !quiet {
                self.pending = self.pending.saturating_sub(1);
            }
            last_quiet = quiet;
            if now.ok {
                return self.done();
            }
            if !now.typed {
                let why = now.why.clone().unwrap_or_else(|| text::j("undefined"));
                return self.leave(self.not_erased(cat!["the box went away while it was being erased: ", why]));
            }
            let after = squash(text_of(&now));
            if after.is_empty() {
                return self.not_erased(text::j("the box shows only blank lines: a draft's, left alone"));
            }
            if after == before {
                prev = now;
                continue;
            }
            let ours_now = (self.ours)(&now) || (!may_hide(&now) && start_own(&after, self.o.own));
            if !before.starts_with(&after) && !(may_hide(&prev) && kept_under(&before, &after) && ours_now) {
                return self.not_erased(text::j("somebody started typing while it was being erased - their words were left alone"));
            }
            if may_hide(&prev) && !may_hide(&now) && !ours_now {
                return self.not_erased(text::j("what is left in the box, all of it in view, is not the bus's own text - left alone"));
            }
            before = after;
            prev = now;
        }
        self.leave(self.not_erased(cat!["still text in the box after ", self.n, " presses"]))
    }
}

/// Erase text the bus has established as its own, a visual line at a time, each reading judged before the next press.
pub fn erase_own<T: Typist>(w: &mut T, ours: &dyn Fn(&Reading) -> bool, o: &Erasing) -> Erased {
    let first = w.read();
    if first.ok {
        return Erased { erased: true, ..Erased::default() };
    }
    if !first.typed || !ours(&first) {
        return Erased { why: Some(text::j("the box does not hold the bus's own text")), ..Erased::default() };
    }
    let ever_start = first.cursor_at_start == Some(true);
    let t0 = w.now();
    Eraser { w, o, ours, t0, ever_start, n: 0, pending: 0 }.run(first)
}

// ── type and prove ──────────────────────────────────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Against {
    Empty,
    Whole,
    /// whole as far as a box that hides its start can show
    Tail,
    Partial,
    Theirs,
    Unknown,
}

fn box_against(s: &Reading, said: &[u16]) -> Against {
    if s.ok {
        Against::Empty
    } else if !s.typed || squash(text_of(s)).is_empty() {
        Against::Unknown
    } else if same_text(s.text.as_ref(), said) {
        if may_hide(s) {
            Against::Tail
        } else {
            Against::Whole
        }
    } else if shows(s, said) {
        Against::Tail
    } else if piece_of(s, said) {
        Against::Partial
    } else {
        Against::Theirs
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Viewing {
    pub ms: f64,
    pub nap: f64,
    pub land_ms: f64,
}

impl Default for Viewing {
    fn default() -> Self {
        Viewing { ms: SHOWN_MS, nap: 40.0, land_ms: LANDING_MS }
    }
}

/// After Ctrl+A in a box that hides its start: "start", "theirs", "gone", "nobox", "unlanded" or "unseen".
pub fn start_in_view<T: Typist>(w: &mut T, said: &[u16], o: Viewing) -> &'static str {
    let (mut no_boxes, mut starts, mut elsewhere) = (0, 0, false);
    let mut n = 1;
    let t = w.now();
    loop {
        let s = w.read();
        if s.ok {
            return "gone";
        }
        let no_box = !s.typed;
        let blank = s.typed && squash(text_of(&s)).is_empty();
        if no_box || blank {
            starts = 0;
        }
        if no_box {
            no_boxes += 1;
        }
        let saw_no_box = no_boxes >= 1;
        if s.typed && !blank {
            if s.first_blank == Some(true) {
                return "theirs";
            }
            if start_of(&s, said) {
                match s.cursor_at_start {
                    Some(true) => return "start",
                    Some(false) => {
                        starts = 0;
                        elsewhere = true;
                        if saw_no_box {
                            return "nobox";
                        }
                    }
                    None => {
                        if saw_no_box && same_text(s.text.as_ref(), said) {
                            return "nobox";
                        }
                        starts += 1;
                        if starts >= 2 {
                            return "start";
                        }
                    }
                }
            } else {
                starts = 0;
                if s.cursor_at_start == Some(false) {
                    elsewhere = true;
                }
                if !piece_of(&s, said) {
                    return "theirs";
                }
                if saw_no_box {
                    return "nobox";
                }
            }
        }
        if n >= 2 && w.now() - t >= o.ms + if elsewhere { o.land_ms } else { 0.0 } && starts == 0 {
            return match (blank, no_box) {
                (true, _) if saw_no_box => "nobox",
                (true, _) => "theirs",
                (_, true) => "nobox",
                _ if elsewhere => "unlanded",
                _ => "unseen",
            };
        }
        n += 1;
        w.sleep(o.nap);
    }
}

/// Read the box until it is empty or theirs, or `taken_ms` have passed.
fn until_it_leaves<T: Typist>(w: &mut T, said: &[u16], taken_ms: f64, nap: f64) -> (Against, Reading) {
    let t = w.now();
    loop {
        let s = w.read();
        let st = box_against(&s, said);
        if matches!(st, Against::Empty | Against::Theirs) || w.now() - t >= taken_ms {
            return (st, s);
        }
        w.sleep(nap);
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Typing {
    pub shown_ms: f64,
    pub taken_ms: f64,
    pub nap: f64,
    pub erase: bool,
    pub land_ms: f64,
    pub answer_ms: f64,
}

impl Default for Typing {
    fn default() -> Self {
        Typing { shown_ms: SHOWN_MS, taken_ms: TAKEN_MS, nap: 40.0, erase: true, land_ms: LANDING_MS, answer_ms: ANSWER_MS }
    }
}

/// What a typed text came to.
#[derive(Debug, Default)]
pub struct Typed {
    pub typed: bool,
    pub taken: bool,
    pub mixed: bool,
    pub unproved: bool,
    pub stays: bool,
    pub unlanded: bool,
    pub stalled: bool,
    pub again: Option<bool>,
    /// Some(None) is `null`: the box was never seen to hold it
    pub shown: Option<Option<f64>>,
    /// the box showed only its end: whether its start was then seen
    pub head_seen: Option<bool>,
    pub erased: Option<bool>,
    pub presses: Option<usize>,
    pub why: Option<Js>,
}

impl Typed {
    pub fn value(&self) -> Value {
        let mut o = Obj::new();
        o.put("typed", Value::Bool(self.typed));
        o.put("taken", Value::Bool(self.taken));
        let mut flag = |k: &str, v: bool| {
            if v {
                o.put(k, Value::Bool(true));
            }
        };
        flag("mixed", self.mixed);
        flag("unproved", self.unproved);
        flag("stays", self.stays);
        flag("unlanded", self.unlanded);
        flag("stalled", self.stalled);
        if let Some(v) = self.again {
            o.put("again", Value::Bool(v));
        }
        if let Some(v) = self.shown {
            o.put("shownMs", v.map_or(Value::Null, Value::Num));
        }
        if let Some(v) = self.head_seen {
            o.put("headHidden", Value::Bool(true));
            o.put("headSeen", Value::Bool(v));
        }
        if let Some(v) = self.erased {
            o.put("erased", Value::Bool(v));
        }
        if let Some(v) = self.presses {
            o.put("presses", Value::Num(v as f64));
        }
        if let Some(why) = &self.why {
            o.put_str("why", why);
        }
        Value::Obj(o)
    }
}

struct Bell<'a, T: Typist> {
    w: &'a mut T,
    said: &'a [u16],
    o: Typing,
    /// the cursor was sent to the start: it goes back before this returns with text in the box
    at_start: bool,
}

impl<T: Typist> Bell<'_, T> {
    fn back(&mut self) {
        if self.at_start {
            let end = self.w.keys().end;
            key(self.w, end);
            self.at_start = false;
            self.w.sleep(150.0);
        }
    }

    fn mixed(&mut self, again: bool) -> Typed {
        self.back();
        let why = text::j("somebody's words are in the box with the bell: both left alone, and no Enter pressed on them");
        Typed { typed: true, mixed: true, again: Some(again), why: Some(why), ..Typed::default() }
    }

    /// Erase the bell this typed: its own text, `CUT_MIN` of it at least.
    fn erase(&mut self) -> Erased {
        let said = self.said;
        let enough = CUT_MIN.min(squash(said).len());
        let ours = |s: &Reading| piece_of(s, said) && squash(text_of(s)).len() >= enough;
        erase_own(self.w, &ours, &Erasing { own: said, answer_ms: self.o.answer_ms, ..Erasing::default() })
    }

    fn run(&mut self) -> Typed {
        let (said, o) = (self.said, self.o);
        let a = self.w.send(said);
        if a.status != Some(0) {
            return Typed { why: Some(failed(&a)), ..Typed::default() };
        }
        let mut shown = None;
        let mut head_seen = None;
        let mut last_box = false;
        let mut n = 1;
        let t = self.w.now();
        while n <= 2 || self.w.now() - t < o.shown_ms {
            let s = self.w.read();
            let st = box_against(&s, said);
            last_box = st != Against::Unknown;
            if st == Against::Theirs {
                return self.mixed(false);
            }
            if st == Against::Whole {
                shown = Some(self.w.now() - t);
                break;
            }
            if st == Against::Tail {
                shown = Some(self.w.now() - t);
                let start = self.w.keys().start;
                key(self.w, start);
                self.at_start = true;
                let h = start_in_view(self.w, said, Viewing { ms: o.shown_ms, nap: o.nap, land_ms: o.land_ms });
                head_seen = Some(h == "start");
                let seen = Typed { typed: true, shown: Some(shown), head_seen, ..Typed::default() };
                if h == "theirs" {
                    return Typed { shown: Some(shown), head_seen, ..self.mixed(false) };
                }
                if h == "gone" {
                    self.at_start = false;
                    return Typed { why: Some(text::j("the text left the box when its start was asked for - not rung by this ring")), ..seen };
                }
                if h == "unlanded" {
                    self.back();
                    let why = text::j("its Ctrl+A did not land (the cursor stayed elsewhere) - no Enter pressed");
                    let seen = Typed { unlanded: true, ..seen };
                    if !o.erase {
                        return Typed { stays: true, why: Some(cat![why, "; the ring that keeps looking clears it"]), ..seen };
                    }
                    let e = self.erase();
                    let why = if e.erased {
                        cat![why, "; its text erased"]
                    } else {
                        cat![why, ", and it could not be erased: ", e.why.clone().unwrap_or_else(|| text::j("undefined"))]
                    };
                    return Typed { erased: Some(e.erased), presses: Some(e.presses), stalled: e.stalled, why: Some(why), ..seen };
                }
                if h == "nobox" {
                    let b = self.w.read();
                    if b.typed && !squash(text_of(&b)).is_empty() {
                        self.back();
                    }
                    return Typed { why: Some(text::j("its box went away when its start was asked for (a dialog?) - no Enter pressed")), ..seen };
                }
                break;
            }
            n += 1;
            self.w.sleep(o.nap);
        }
        // no box in the last reading and the text never seen: an Enter would go to the dialog
        if shown.is_none() && !last_box {
            let why = text::j("its box was never seen after the bell was typed (a dialog?) - no Enter pressed");
            return Typed { typed: true, why: Some(why), ..Typed::default() };
        }
        let enter = self.w.keys().enter;
        key(self.w, enter);
        let mut last = until_it_leaves(self.w, said, o.taken_ms, o.nap);
        let mut again = false;
        let still = |at_start: bool, (st, s): &(Against, Reading)| matches!(st, Against::Whole | Against::Tail) || (at_start && start_of(s, said));
        if still(self.at_start, &last) {
            again = true;
            key(self.w, enter);
            last = until_it_leaves(self.w, said, o.taken_ms, o.nap);
        }
        let state = last.0;
        let not_ours = state == Against::Partial && !still(self.at_start, &last);
        if not_ours {
            self.at_start = false;
        }
        if state == Against::Theirs || not_ours {
            return Typed { shown: Some(shown), head_seen, ..self.mixed(again) };
        }
        let seen = Typed { typed: true, shown: Some(shown), again: Some(again), head_seen, ..Typed::default() };
        if state == Against::Empty && shown.is_some() {
            return Typed { taken: true, ..seen };
        }
        if state == Against::Empty || state == Against::Unknown {
            let why = if state == Against::Empty {
                "typed and Enter pressed, but the box was never seen to hold it"
            } else {
                "typed and Enter pressed, and the box could not be read afterwards"
            };
            return Typed { unproved: true, why: Some(text::j(why)), ..seen };
        }
        self.back();
        if !o.erase {
            let why = text::j("its Enter was not taken, twice: the text is still in the box, and the ring that keeps looking clears it");
            return Typed { stays: true, why: Some(why), ..seen };
        }
        let e = self.erase();
        let why = if e.erased {
            text::j("its Enter was not taken, twice: the text was erased and the mail stays in the inbox")
        } else {
            cat!["its Enter was not taken, twice, and it could not be erased: ", e.why.clone().unwrap_or_else(|| text::j("undefined"))]
        };
        Typed { erased: Some(e.erased), presses: Some(e.presses), stalled: e.stalled, why: Some(why), ..seen }
    }
}

/// Type `said` and press Enter, and PROVE it left the box.
pub fn type_and_prove<T: Typist>(w: &mut T, said: &[u16], o: Typing) -> Typed {
    Bell { w, said, o, at_start: false }.run()
}
