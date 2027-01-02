//! What one look at a session's input box says (`promptAtRest`'s object in bin/wake.mjs), and what the bus asks of it:
//! pure functions, and the ones that decide. The host says how its screen reads (`Host::at_rest`); nothing here does.

use crate::json::{Obj, Value};
use crate::text::{self, Js};

/// A cut piece must be long enough to prove itself.
pub const CUT_MIN: usize = 40;

#[derive(Debug, Clone, Default)]
pub struct Reading {
    pub ok: bool,
    /// `typed: true`: text, or blank lines of a draft, are in the box
    pub typed: bool,
    pub dialog: bool,
    pub text: Option<Js>,
    /// how many lines the box shows between its edges
    pub rows: Option<f64>,
    /// how many of them are blank
    pub blank: Option<f64>,
    pub first_blank: Option<bool>,
    /// the cursor on the box's first text cell; None when it is hidden or not known
    pub cursor_at_start: Option<bool>,
    /// lines an edge says are hidden
    pub hidden_above: Option<f64>,
    pub hidden_below: Option<f64>,
    pub why: Option<Js>,
    pub placeholder: Option<Js>,
    /// from how many lines shown on, this host's box may hide its first ones
    pub hides_from: f64,
}

impl Reading {
    pub fn none(why: Js) -> Reading {
        Reading { why: Some(why), ..Reading::default() }
    }

    /// The object `promptAtRest` returns, its keys in its order.
    pub fn value(&self) -> Value {
        let mut o = Obj::new();
        o.put("ok", Value::Bool(self.ok));
        if self.typed {
            o.put("typed", Value::Bool(true));
        }
        if self.dialog {
            o.put("dialog", Value::Str(text::j("permission")));
        }
        if let Some(t) = &self.text {
            o.put_str("text", t);
        }
        let mut number = |k: &str, v: Option<f64>| {
            if let Some(v) = v {
                o.put(k, Value::Num(v));
            }
        };
        number("rows", self.rows);
        number("blank", self.blank);
        if let Some(b) = self.first_blank {
            o.put("firstBlank", Value::Bool(b));
        }
        if let Some(b) = self.cursor_at_start {
            o.put("cursorAtStart", Value::Bool(b));
        }
        if let Some(n) = self.hidden_above {
            o.put("hiddenAbove", Value::Num(n));
        }
        if let Some(n) = self.hidden_below {
            o.put("hiddenBelow", Value::Num(n));
        }
        if let Some(w) = &self.why {
            o.put_str("why", w);
        }
        if let Some(p) = &self.placeholder {
            o.put_str("placeholder", p);
        }
        Value::Obj(o)
    }

    /// `rows`, `undefined` read as NaN.
    pub fn rows_number(&self) -> f64 {
        self.rows.unwrap_or(f64::NAN)
    }
}

/// `s.replace(/\s+/g, "")`
pub fn squash(s: &[u16]) -> Js {
    s.iter().copied().filter(|&c| !text::is_space(c)).collect()
}

fn squashed(s: &Reading) -> Js {
    // a typed reading always holds its text; without one JavaScript squashes "undefined"
    s.text.as_ref().map_or_else(|| text::j("undefined"), |t| squash(t))
}

/// Is the box's text exactly `want`, however the host wrapped it?
pub fn same_text(t: Option<&Js>, want: &[u16]) -> bool {
    t.is_some_and(|t| squash(t) == squash(want))
}

/// May this reading be the last lines of a longer text?
pub fn may_hide(s: &Reading) -> bool {
    s.typed && (s.rows.is_some_and(|r| r >= s.hides_from) || s.hidden_above.is_some_and(|n| n > 0.0))
}

/// Does the reading show all of `want` - or, in a box that may hide its start, its end, `CUT_MIN` characters or more?
pub fn shows(s: &Reading, want: &[u16]) -> bool {
    if !s.typed {
        return false;
    }
    same_text(s.text.as_ref(), want) || (may_hide(s) && squashed(s).len() >= CUT_MIN && squash(want).ends_with(&squashed(s)))
}

/// Does the reading show the START of `want` - `CUT_MIN` of it, or all of a shorter one?
pub fn start_of(s: &Reading, want: &[u16]) -> bool {
    if !s.typed || s.first_blank == Some(true) || s.hidden_above.is_some_and(|n| n > 0.0) {
        return false;
    }
    let (q, t) = (squashed(s), squash(want));
    !q.is_empty() && t.starts_with(&q) && q.len() >= CUT_MIN.min(t.len())
}

/// Is all the reading shows a piece of `want`: its start, or - in a box that may hide its start - any slice of `CUT_MIN`?
pub fn piece_of(s: &Reading, want: &[u16]) -> bool {
    if !s.typed {
        return false;
    }
    let (q, t) = (squashed(s), squash(want));
    !q.is_empty() && (t.starts_with(&q) || (may_hide(s) && q.len() >= CUT_MIN && crate::js::includes(&t, &q)))
}

/// What the OWNER is told of a screen that is not at rest.
pub fn owner_why(s: &Reading) -> Option<Js> {
    if s.typed {
        Some(text::j("du texte est sur sa ligne de saisie"))
    } else if s.dialog {
        Some(text::j("une boîte de permission attend la réponse du propriétaire"))
    } else {
        s.why.clone()
    }
}

/// The cursor counts only on the alternate screen, where nothing scrolls.
pub fn cursor_counts(mut r: Reading, alt: bool) -> Reading {
    if !alt {
        r.cursor_at_start = None;
    }
    r
}
