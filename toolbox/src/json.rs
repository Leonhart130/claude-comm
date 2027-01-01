//! JSON as JavaScript has it: `JSON.parse`, `JSON.stringify`, the order of an object's keys, `String(value)`.
//! Nothing here recurses on the data: a file nested a million deep costs memory, never the stack.

use crate::text::{self, Js, Piece};
use std::collections::HashMap;

/// Deeper than this, Node's `JSON.stringify` (and `join`) ends in a RangeError (about 4 450 as the bus calls it, Node 24).
const STRINGIFY_DEPTH: usize = 4450;

#[derive(Debug)]
pub enum Value {
    Null,
    Bool(bool),
    Num(f64),
    Str(Js),
    Arr(Arr),
    Obj(Obj),
}

#[derive(Debug, Default)]
pub struct Arr(pub Vec<Value>);

/// An object: its keys in the order JavaScript lists them, whole-number keys first and ascending.
#[derive(Debug, Default)]
pub struct Obj(Vec<(Js, Value)>);

fn deeper(v: Value, out: &mut Vec<Value>) {
    match v {
        Value::Arr(mut a) => out.append(&mut a.0),
        Value::Obj(mut o) => out.extend(std::mem::take(&mut o.0).into_iter().map(|(_, v)| v)),
        _ => {}
    }
}
impl Drop for Arr {
    fn drop(&mut self) {
        let mut left = std::mem::take(&mut self.0);
        while let Some(v) = left.pop() {
            deeper(v, &mut left);
        }
    }
}
impl Drop for Obj {
    fn drop(&mut self) {
        let mut left: Vec<Value> = std::mem::take(&mut self.0).into_iter().map(|(_, v)| v).collect();
        while let Some(v) = left.pop() {
            deeper(v, &mut left);
        }
    }
}

/// The key as the number JavaScript sorts it by, if it is an array index.
fn index_of(k: &[u16]) -> Option<u32> {
    if k.is_empty() || k.len() > 10 || (k.len() > 1 && k.first() == Some(&0x30)) {
        return None;
    }
    let mut n: u64 = 0;
    for &c in k {
        if !(0x30..=0x39).contains(&c) {
            return None;
        }
        n = n * 10 + u64::from(c - 0x30);
    }
    u32::try_from(n).ok().filter(|&n| n != u32::MAX)
}

impl Obj {
    pub fn new() -> Obj {
        Obj(Vec::new())
    }

    /// As `JSON.parse` builds it: a key written twice keeps the last value at the first place.
    pub fn from_pairs(pairs: Vec<(Js, Value)>) -> Obj {
        let mut at: HashMap<Js, usize> = HashMap::with_capacity(pairs.len());
        let mut kept: Vec<(Js, Value)> = Vec::with_capacity(pairs.len());
        for (k, v) in pairs {
            match at.get(&k).and_then(|&i| kept.get_mut(i)) {
                Some(slot) => slot.1 = v,
                None => {
                    at.insert(k.clone(), kept.len());  // no panic: a map's insert takes a key, not a place
                    kept.push((k, v));
                }
            }
        }
        // a stable sort: the others stay as written, after the numbers
        kept.sort_by_key(|(k, _)| index_of(k).map_or((1, 0), |n| (0, n)));
        Obj(kept)
    }

    pub fn len(&self) -> usize {
        self.0.len()
    }
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
    pub fn iter(&self) -> impl Iterator<Item = (&Js, &Value)> {
        self.0.iter().map(|(k, v)| (k, v))
    }
    pub fn keys(&self) -> impl Iterator<Item = &Js> {
        self.0.iter().map(|(k, _)| k)
    }
    /// An own property.
    pub fn get(&self, k: &[u16]) -> Option<&Value> {
        self.0.iter().find(|(n, _)| n == k).map(|(_, v)| v)
    }
    pub fn at(&self, k: &str) -> Option<&Value> {
        self.0.iter().find(|(n, _)| text::eq(n, k)).map(|(_, v)| v)
    }
    pub fn has(&self, k: &[u16]) -> bool {
        self.get(k).is_some()
    }
    pub fn get_mut(&mut self, k: &[u16]) -> Option<&mut Value> {
        self.0.iter_mut().find(|(n, _)| n == k).map(|(_, v)| v)
    }
    /// `o[k] = v`
    pub fn set(&mut self, k: Js, v: Value) {
        if let Some(slot) = self.get_mut(&k) {
            *slot = v;
            return;
        }
        let place = match index_of(&k) {
            Some(n) => self.0.iter().position(|(other, _)| index_of(other).is_none_or(|m| m > n)),
            None => None,
        };
        match place {
            Some(i) if i <= self.0.len() => self.0.insert(i, (k, v)),  // no panic: the guard on this line holds i <= len
            _ => self.0.push((k, v)),
        }
    }
    pub fn remove(&mut self, k: &str) {
        self.0.retain(|(n, _)| !text::eq(n, k));
    }
    pub fn put(&mut self, k: &str, v: Value) {
        self.set(text::j(k), v);
    }
    /// A string value, when there is one.
    pub fn put_str(&mut self, k: &str, v: &[u16]) {
        self.put(k, Value::Str(v.to_vec()));
    }
}

/// `{ ...v }`: an object's own keys; a list's and a text's positions; nothing else has any.
pub fn spread(v: Value) -> Obj {
    match v {
        Value::Obj(o) => o,
        Value::Arr(mut a) => Obj(std::mem::take(&mut a.0).into_iter().enumerate().map(|(i, v)| (text::j(&i.to_string()), v)).collect()),
        Value::Str(s) => Obj(s.iter().enumerate().map(|(i, &c)| (text::j(&i.to_string()), Value::Str(vec![c]))).collect()),
        _ => Obj::new(),
    }
}

impl Value {
    /// `v?.k` on what a file held: an object's own key. A list or a text has none of the names the bus asks for.
    pub fn at(&self, k: &str) -> Option<&Value> {
        match self {
            Value::Obj(o) => o.at(k),
            _ => None,
        }
    }
    pub fn str(&self) -> Option<&Js> {
        match self {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }
    pub fn obj(&self) -> Option<&Obj> {
        match self {
            Value::Obj(o) => Some(o),
            _ => None,
        }
    }
    /// `!!v`
    pub fn truthy(&self) -> bool {
        match self {
            Value::Null => false,
            Value::Bool(b) => *b,
            Value::Num(n) => *n != 0.0 && !n.is_nan(),
            Value::Str(s) => !s.is_empty(),
            _ => true,
        }
    }
    pub fn is(&self, s: &str) -> bool {
        matches!(self, Value::Str(v) if text::eq(v, s))
    }
    /// `a === b` of two values read from different places: an object or a list is never another.
    pub fn same(&self, other: &Value) -> bool {
        match (self, other) {
            (Value::Null, Value::Null) => true,
            (Value::Bool(a), Value::Bool(b)) => a == b,
            (Value::Num(a), Value::Num(b)) => a == b,
            (Value::Str(a), Value::Str(b)) => a == b,
            _ => false,
        }
    }
    /// `Number(v)`; None where JavaScript throws.
    pub fn number(&self) -> Option<f64> {
        Some(match self {
            Value::Null => 0.0,
            Value::Bool(b) => f64::from(u8::from(*b)),
            Value::Num(n) => *n,
            Value::Str(s) => text::to_number(s),
            _ => text::to_number(&js_string(self)?),
        })
    }
}

pub fn truthy(v: Option<&Value>) -> bool {
    v.is_some_and(Value::truthy)
}

/// `String(v)`, `undefined` for nothing. None where JavaScript throws: an object with its own `toString` or a list too deep.
pub fn string_of(v: Option<&Value>) -> Option<Js> {
    match v {
        None => Some(text::j("undefined")),
        Some(v) => js_string(v),
    }
}

fn js_string(v: &Value) -> Option<Js> {
    enum Todo<'a> {
        Show(&'a Value),
        Comma,
    }
    let mut out = Js::new();
    let mut todo = vec![(Todo::Show(v), 0usize)];
    while let Some((t, depth)) = todo.pop() {
        match t {
            Todo::Comma => out.push(u16::from(b',')),
            Todo::Show(Value::Null) if depth > 0 => {}
            Todo::Show(Value::Null) => "null".put(&mut out),
            Todo::Show(Value::Bool(b)) => if *b { "true" } else { "false" }.put(&mut out),
            Todo::Show(Value::Num(n)) => n.put(&mut out),
            Todo::Show(Value::Str(s)) => s.put(&mut out),
            Todo::Show(Value::Obj(o)) => {
                if o.at("toString").is_some() {
                    return None;
                }
                "[object Object]".put(&mut out);
            }
            Todo::Show(Value::Arr(a)) => {
                if depth >= STRINGIFY_DEPTH {
                    return None;
                }
                for (i, x) in a.0.iter().enumerate().rev() {
                    todo.push((Todo::Show(x), depth + 1));
                    if i > 0 {
                        todo.push((Todo::Comma, depth));
                    }
                }
            }
        }
    }
    Some(out)
}

// ── parse ─────────────────────────────────────────────────────────────────────────────────────────────────────────

enum Open {
    Arr(Vec<Value>),
    Obj(Vec<(Js, Value)>, Js),
}

/// Where a text stops being JSON, counted as V8 counts: a line ends at \n, \r or the pair, a column in UTF-16 units.
#[derive(Debug, PartialEq, Eq)]
pub struct Place {
    pub line: usize,
    pub column: usize,
}

fn place(before: &str) -> Place {
    let (mut at, mut after_return) = (Place { line: 1, column: 1 }, false);
    for c in before.chars() {
        match c {
            '\n' if after_return => {}
            '\n' | '\r' => at = Place { line: at.line + 1, column: 1 },
            _ => at.column += c.len_utf16(),
        }
        after_return = c == '\r';
    }
    at
}

/// `JSON.parse` of the text a file or a pipe gave (bytes that are no UTF-8 are already U+FFFD, as Node reads them).
/// None: it throws.
pub fn parse(bytes: &[u8]) -> Option<Value> {
    parse_or_where(bytes).ok()
}

/// `parse`, and where it stopped: V8's position, the first byte no JSON can go on with, else the end.
pub fn parse_or_where(bytes: &[u8]) -> Result<Value, Place> {
    let s = String::from_utf8_lossy(bytes);
    let mut p = Reader { s: s.as_bytes(), i: 0 };
    let v = p.document();
    if v.is_some() {
        p.space();
    }
    match v {
        Some(v) if p.i == p.s.len() => Ok(v),
        _ => Err(place(s.get(..p.i).unwrap_or(&s))),
    }
}

struct Reader<'a> {
    s: &'a [u8],
    i: usize,
}

impl Reader<'_> {
    fn peek(&self) -> Option<u8> {
        self.s.get(self.i).copied()
    }
    fn space(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.i += 1;
        }
    }
    fn eat(&mut self, c: u8) -> bool {
        let yes = self.peek() == Some(c);
        if yes {
            self.i += 1;
        }
        yes
    }
    /// `"name":`
    fn key(&mut self) -> Option<Js> {
        self.space();
        if self.peek() != Some(b'"') {
            return None;
        }
        let k = self.string()?;
        self.space();
        self.eat(b':').then_some(k)
    }
    fn document(&mut self) -> Option<Value> {
        let mut open: Vec<Open> = Vec::new();
        loop {
            self.space();
            let mut v = match self.peek()? {
                b'{' => {
                    self.i += 1;
                    self.space();
                    if !self.eat(b'}') {
                        let k = self.key()?;
                        open.push(Open::Obj(Vec::new(), k));
                        continue;
                    }
                    Value::Obj(Obj::new())
                }
                b'[' => {
                    self.i += 1;
                    self.space();
                    if !self.eat(b']') {
                        open.push(Open::Arr(Vec::new()));
                        continue;
                    }
                    Value::Arr(Arr::default())
                }
                b'"' => Value::Str(self.string()?),
                b't' => self.word(b"true", Value::Bool(true))?,
                b'f' => self.word(b"false", Value::Bool(false))?,
                b'n' => self.word(b"null", Value::Null)?,
                _ => self.number()?,
            };
            // the value goes into what holds it, which may close in turn
            loop {
                let Some(mut holder) = open.pop() else { return Some(v) };
                self.space();
                let closed = match &mut holder {
                    Open::Arr(a) => {
                        a.push(v);
                        if self.eat(b']') {
                            true
                        } else if self.eat(b',') {
                            false
                        } else {
                            return None;
                        }
                    }
                    Open::Obj(o, k) => {
                        o.push((std::mem::take(k), v));
                        if self.eat(b'}') {
                            true
                        } else if self.eat(b',') {
                            *k = self.key()?;
                            false
                        } else {
                            return None;
                        }
                    }
                };
                if !closed {
                    open.push(holder);
                    break;
                }
                v = match holder {
                    Open::Arr(a) => Value::Arr(Arr(a)),
                    Open::Obj(o, _) => Value::Obj(Obj::from_pairs(o)),
                };
            }
        }
    }
    /// `true`, `false`, `null`: it stops at the first unit that differs.
    fn word(&mut self, w: &[u8], v: Value) -> Option<Value> {
        w.iter().all(|&c| self.eat(c)).then_some(v)
    }
    fn digits(&mut self) -> usize {
        let from = self.i;
        while matches!(self.peek(), Some(b'0'..=b'9')) {
            self.i += 1;
        }
        self.i - from
    }
    fn number(&mut self) -> Option<Value> {
        let from = self.i;
        self.eat(b'-');
        if !self.eat(b'0') && self.digits() == 0 {
            return None;
        }
        if self.eat(b'.') && self.digits() == 0 {
            return None;
        }
        if self.eat(b'e') || self.eat(b'E') {
            let _ = self.eat(b'+') || self.eat(b'-');
            if self.digits() == 0 {
                return None;
            }
        }
        let t = std::str::from_utf8(self.s.get(from..self.i)?).ok()?;
        Some(Value::Num(t.parse().ok()?))
    }
    /// The four digits of `\u`: it stops at the first that is none.
    fn hex4(&mut self) -> Option<u16> {
        let mut unit = 0u16;
        for _ in 0..4 {
            let digit = char::from(self.peek()?).to_digit(16)?;
            unit = unit * 16 + u16::try_from(digit).ok()?;
            self.i += 1;
        }
        Some(unit)
    }
    fn string(&mut self) -> Option<Js> {
        self.i += 1; // the quote
        let mut out = Js::new();
        let mut from = self.i;
        loop {
            let c = self.peek()?;
            if c == b'"' || c == b'\\' {
                // a run between two ASCII marks of a valid UTF-8 text is valid
                out.extend(std::str::from_utf8(self.s.get(from..self.i)?).ok()?.encode_utf16());
            }
            match c {
                b'"' => {
                    self.i += 1;
                    return Some(out);
                }
                b'\\' => {
                    self.i += 1;
                    let e = self.peek()?;
                    self.i += 1;
                    out.push(match e {
                        b'"' | b'\\' | b'/' => u16::from(e),
                        b'b' => 8,
                        b'f' => 12,
                        b'n' => 10,
                        b'r' => 13,
                        b't' => 9,
                        b'u' => self.hex4()?,
                        _ => {
                            // it stops at the unit that is no escape, not after it
                            self.i -= 1;
                            return None;
                        }
                    });
                    from = self.i;
                }
                0..=0x1f => return None,
                _ => self.i += 1,
            }
        }
    }
}

// ── stringify ─────────────────────────────────────────────────────────────────────────────────────────────────────

/// A string as `JSON.stringify` writes it: U+2028 as it is, half a pair as \udxxx.
pub fn quote(s: &[u16]) -> Js {
    let mut out = Js::with_capacity(s.len() + 2);
    write_string(s, &mut out);
    out
}

fn write_string(s: &[u16], out: &mut Js) {
    out.push(u16::from(b'"'));
    let mut units = s.iter().copied().peekable();
    while let Some(c) = units.next() {
        match c {
            8 => "\\b".put(out),
            9 => "\\t".put(out),
            10 => "\\n".put(out),
            12 => "\\f".put(out),
            13 => "\\r".put(out),
            0x22 => "\\\"".put(out),
            0x5c => "\\\\".put(out),
            0..=0x1f => format!("\\u{c:04x}").put(out),
            0xd800..=0xdbff => match units.next_if(|n| (0xdc00..=0xdfff).contains(n)) {
                Some(low) => out.extend([c, low]),
                None => format!("\\u{c:04x}").put(out),
            },
            0xdc00..=0xdfff => format!("\\u{c:04x}").put(out),
            _ => out.push(c),
        }
    }
    out.push(u16::from(b'"'));
}

fn newline(out: &mut Js, indent: usize, depth: usize) {
    if indent > 0 {
        out.push(10);
        out.resize(out.len() + indent * depth, 0x20);
    }
}

/// `JSON.stringify(v, null, indent)`. None: it throws (too deep).
pub fn stringify(v: &Value, indent: usize) -> Option<Js> {
    enum Step<'a> {
        Value(&'a Value),
        Key(&'a Js),
        Comma,
        Line(usize),
        Close(char),
    }
    let mut out = Js::new();
    let mut todo = vec![(Step::Value(v), 0usize)];
    while let Some((step, depth)) = todo.pop() {
        match step {
            Step::Comma => out.push(u16::from(b',')),
            Step::Line(d) => newline(&mut out, indent, d),
            Step::Close(c) => out.push(c as u16),
            Step::Key(k) => {
                write_string(k, &mut out);
                out.push(u16::from(b':'));
                if indent > 0 {
                    out.push(0x20);
                }
            }
            Step::Value(Value::Null) => "null".put(&mut out),
            Step::Value(Value::Bool(b)) => if *b { "true" } else { "false" }.put(&mut out),
            Step::Value(Value::Num(n)) => if n.is_finite() { text::number(*n) } else { "null".into() }.put(&mut out),
            Step::Value(Value::Str(s)) => write_string(s, &mut out),
            Step::Value(Value::Arr(a)) => {
                if a.0.is_empty() {
                    "[]".put(&mut out);
                    continue;
                }
                if depth >= STRINGIFY_DEPTH {
                    return None;
                }
                out.push(u16::from(b'['));
                // pushed last first
                todo.push((Step::Close(']'), depth));
                todo.push((Step::Line(depth), depth));
                for (i, x) in a.0.iter().enumerate().rev() {
                    todo.push((Step::Value(x), depth + 1));
                    todo.push((Step::Line(depth + 1), depth));
                    if i > 0 {
                        todo.push((Step::Comma, depth));
                    }
                }
            }
            Step::Value(Value::Obj(o)) => {
                if o.is_empty() {
                    "{}".put(&mut out);
                    continue;
                }
                if depth >= STRINGIFY_DEPTH {
                    return None;
                }
                out.push(u16::from(b'{'));
                todo.push((Step::Close('}'), depth));
                todo.push((Step::Line(depth), depth));
                for (i, (k, x)) in o.0.iter().enumerate().rev() {
                    todo.push((Step::Value(x), depth + 1));
                    todo.push((Step::Key(k), depth));
                    todo.push((Step::Line(depth + 1), depth));
                    if i > 0 {
                        todo.push((Step::Comma, depth));
                    }
                }
            }
        }
    }
    Some(out)
}

/// A copy, made without recursion as everything here is.
impl Clone for Value {
    fn clone(&self) -> Value {
        enum Todo<'a> {
            Copy(&'a Value),
            Arr(usize),
            Obj(Vec<Js>),
        }
        let mut todo = vec![Todo::Copy(self)];
        let mut made: Vec<Value> = Vec::new();
        while let Some(t) = todo.pop() {
            match t {
                Todo::Copy(Value::Null) => made.push(Value::Null),
                Todo::Copy(Value::Bool(b)) => made.push(Value::Bool(*b)),
                Todo::Copy(Value::Num(n)) => made.push(Value::Num(*n)),
                Todo::Copy(Value::Str(s)) => made.push(Value::Str(s.clone())),
                Todo::Copy(Value::Arr(a)) => {
                    todo.push(Todo::Arr(a.0.len()));
                    todo.extend(a.0.iter().rev().map(Todo::Copy));
                }
                Todo::Copy(Value::Obj(o)) => {
                    todo.push(Todo::Obj(o.0.iter().map(|(k, _)| k.clone()).collect()));
                    todo.extend(o.0.iter().rev().map(|(_, v)| Todo::Copy(v)));
                }
                Todo::Arr(n) => {
                    let mut items: Vec<Value> = std::iter::from_fn(|| made.pop()).take(n).collect();
                    items.reverse();
                    made.push(Value::Arr(Arr(items)));
                }
                Todo::Obj(keys) => {
                    let mut values: Vec<Value> = std::iter::from_fn(|| made.pop()).take(keys.len()).collect();
                    values.reverse();
                    made.push(Value::Obj(Obj(keys.into_iter().zip(values).collect())));
                }
            }
        }
        made.pop().unwrap_or(Value::Null)
    }
}
