//! JSON as `JSON.parse` takes it, or less: whatever it cannot read for certain is `None`, and the caller hands over.
//! Stricter is always safe (one Node for nothing); looser is not: a text JSON.parse refuses, read here, could end in silence.
//! Less than JSON.parse on purpose: bytes that are no UTF-8 (Node replaces them), a lone surrogate, a depth over 512.

pub enum Value {
    Null,
    Bool(bool),
    Num(String), // as written: `resets_at` is part of a file name
    Str(String),
    Arr(Vec<Value>),
    Obj(Vec<(String, Value)>),
}

impl Value {
    /// `o.k`: a key written twice keeps the last, as JSON.parse does. Not an object: no key.
    pub fn get(&self, k: &str) -> Option<&Value> {
        match self {
            Value::Obj(o) => o.iter().rev().find(|(n, _)| n == k).map(|(_, v)| v),
            _ => None,
        }
    }
    pub fn num(&self) -> Option<f64> {
        match self {
            Value::Num(n) => n.parse().ok(), // 1e400 is Infinity, as in JavaScript
            _ => None,
        }
    }
    pub fn str(&self) -> Option<&str> {
        match self {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }
    /// JavaScript's `!!v`
    pub fn truthy(&self) -> bool {
        match self {
            Value::Null => false,
            Value::Bool(b) => *b,
            Value::Num(_) => self.num() != Some(0.0),
            Value::Str(s) => !s.is_empty(),
            _ => true,
        }
    }
}

const DEPTH: u32 = 512; // a deeper one hands over: never a stack overflow

pub fn parse(bytes: &[u8]) -> Option<Value> {
    let s = std::str::from_utf8(bytes).ok()?;
    let mut p = Reader { s, i: 0, depth: 0 };
    let v = p.value()?;
    p.space();
    (p.i == s.len()).then_some(v)
}

struct Reader<'a> {
    s: &'a str,
    i: usize,
    depth: u32,
}

impl Reader<'_> {
    fn peek(&self) -> Option<u8> {
        self.s.as_bytes().get(self.i).copied()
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
    fn value(&mut self) -> Option<Value> {
        self.space();
        match self.peek()? {
            b'{' => self.nested(Reader::object),
            b'[' => self.nested(Reader::array),
            b'"' => self.string().map(Value::Str),
            b't' => self.word("true", Value::Bool(true)),
            b'f' => self.word("false", Value::Bool(false)),
            b'n' => self.word("null", Value::Null),
            _ => self.number(),
        }
    }
    fn nested(&mut self, f: fn(&mut Self) -> Option<Value>) -> Option<Value> {
        if self.depth == DEPTH {
            return None;
        }
        self.depth += 1;
        self.i += 1;
        let v = f(self);
        self.depth -= 1;
        v
    }
    fn object(&mut self) -> Option<Value> {
        let mut o = Vec::new();
        self.space();
        if self.eat(b'}') {
            return Some(Value::Obj(o));
        }
        loop {
            self.space();
            if self.peek() != Some(b'"') {
                return None;
            }
            let k = self.string()?;
            self.space();
            if !self.eat(b':') {
                return None;
            }
            o.push((k, self.value()?));
            self.space();
            if self.eat(b'}') {
                return Some(Value::Obj(o));
            }
            if !self.eat(b',') {
                return None;
            }
        }
    }
    fn array(&mut self) -> Option<Value> {
        let mut a = Vec::new();
        self.space();
        if self.eat(b']') {
            return Some(Value::Arr(a));
        }
        loop {
            a.push(self.value()?);
            self.space();
            if self.eat(b']') {
                return Some(Value::Arr(a));
            }
            if !self.eat(b',') {
                return None;
            }
        }
    }
    fn word(&mut self, w: &str, v: Value) -> Option<Value> {
        if !self.s.get(self.i..)?.starts_with(w) {
            return None;
        }
        self.i += w.len();
        Some(v)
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
        Some(Value::Num(self.s.get(from..self.i)?.to_string()))
    }
    fn hex4(&mut self) -> Option<u32> {
        let h = self.s.get(self.i..self.i + 4)?;
        if !h.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None; // from_str_radix would take a "+"
        }
        self.i += 4;
        u32::from_str_radix(h, 16).ok()
    }
    fn string(&mut self) -> Option<String> {
        self.i += 1; // the quote
        let mut out = String::new();
        let mut from = self.i;
        loop {
            match self.peek()? {
                b'"' => {
                    out.push_str(self.s.get(from..self.i)?);
                    self.i += 1;
                    return Some(out);
                }
                b'\\' => {
                    out.push_str(self.s.get(from..self.i)?);
                    self.i += 2;
                    out.push(match *self.s.as_bytes().get(self.i - 1)? {
                        c @ (b'"' | b'\\' | b'/') => c as char,
                        b'b' => '\u{8}',
                        b'f' => '\u{c}',
                        b'n' => '\n',
                        b'r' => '\r',
                        b't' => '\t',
                        b'u' => {
                            let mut c = self.hex4()?;
                            if (0xD800..0xDC00).contains(&c) {
                                if !(self.eat(b'\\') && self.eat(b'u')) {
                                    return None;
                                }
                                let low = self.hex4()?;
                                if !(0xDC00..0xE000).contains(&low) {
                                    return None;
                                }
                                c = 0x10000 + ((c - 0xD800) << 10) + (low - 0xDC00);
                            }
                            char::from_u32(c)? // a lone low surrogate is no char
                        }
                        _ => return None,
                    });
                    from = self.i;
                }
                0..=0x1f => return None,
                _ => self.i += 1,
            }
        }
    }
}
