//! What the hooks ask of a value read from a file, as JavaScript answers it whatever the value is: a config is what a person
//! typed.

use crate::json::{self, Value};
use crate::text::{self, Js};
use crate::{registry, Fail};

/// The place a key names in a list: "0", "1", .., never "01".
fn place(key: &[u16], len: usize) -> Option<usize> {
    let n = text::to_number(key);
    (n >= 0.0 && n < len as f64 && text::eq(key, &text::number(n))).then_some(n as usize)
}

/// `v[key]` of an object or a list; None is `undefined`.
pub fn prop<'a>(v: Option<&'a Value>, key: &[u16]) -> Option<&'a Value> {
    match v? {
        Value::Obj(o) => o.get(key),
        Value::Arr(a) => a.0.get(place(key, a.0.len())?),
        _ => None,
    }
}

/// `Object.prototype.hasOwnProperty.call(v || {}, key)`: a list and a text answer for their places and their `length`.
pub fn has_own(v: Option<&Value>, key: &[u16]) -> bool {
    let sized = |len: usize| place(key, len).is_some() || text::eq(key, "length");
    match v.filter(|v| v.truthy()) {
        Some(Value::Obj(o)) => o.has(key),
        Some(Value::Arr(a)) => sized(a.0.len()),
        Some(Value::Str(s)) => sized(s.len()),
        _ => false,
    }
}

/// One value of `Object.keys(v)`: its text when it is one, and whether it is truthy.
pub struct Held {
    pub key: Js,
    pub text: Option<Js>,
    pub truthy: bool,
    pub null: bool,
}

/// `Object.keys(v || {})` with what each holds.
pub fn entries(v: Option<&Value>) -> Vec<Held> {
    let held = |key: Js, v: &Value| Held { key, text: v.str().cloned(), truthy: v.truthy(), null: matches!(v, Value::Null) };
    match v.filter(|v| v.truthy()) {
        Some(Value::Obj(o)) => o.iter().map(|(k, v)| held(k.clone(), v)).collect(),
        Some(Value::Arr(a)) => a.0.iter().enumerate().map(|(i, v)| held(text::j(&i.to_string()), v)).collect(),
        Some(Value::Str(s)) => s.iter().enumerate().map(|(i, &c)| Held { key: text::j(&i.to_string()), text: Some(vec![c]), truthy: true, null: false }).collect(),
        _ => Vec::new(),
    }
}

/// `${v}`, or what JavaScript throws.
pub fn shown(v: Option<&Value>) -> Result<Js, Fail> {
    registry::string(v)
}

/// `Number(v)`, NaN for nothing.
pub fn number(v: Option<&Value>) -> f64 {
    registry::number(v)
}

/// `Number(v)` where what JavaScript throws decides what is done: an object with a `toString` of its own, alone or in a
/// list, gives no number at all.
pub fn number_or_thrown(v: Option<&Value>) -> Result<f64, Fail> {
    match v {
        Some(Value::Arr(_) | Value::Obj(_)) => shown(v).map(|s| text::to_number(&s)),
        _ => Ok(number(v)),
    }
}

/// `Number.isFinite(v)`: the number itself, when it is one.
pub fn finite(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Num(n)) if n.is_finite() => Some(*n),
        _ => None,
    }
}

/// `s.includes(what)`
pub fn includes(s: &[u16], what: &[u16]) -> bool {
    what.is_empty() || s.windows(what.len()).any(|w| w == what) // no panic: an empty one is answered before
}

/// What Node prints of an error nobody catches: the error's own line, with the kind JavaScript gives these two.
pub fn uncaught(msg: &[u16]) -> Js {
    let kind = match text::lossy(msg).as_str() {
        "Maximum call stack size exceeded" => "RangeError: ",
        "Cannot convert object to primitive value" => "TypeError: ",
        _ => "",
    };
    cat![kind, msg]
}

/// `JSON.stringify(v)`, or what JavaScript throws.
pub fn stringify(v: &Value, indent: usize) -> Result<Js, Fail> {
    json::stringify(v, indent).ok_or_else(|| Fail::said("Maximum call stack size exceeded"))
}
