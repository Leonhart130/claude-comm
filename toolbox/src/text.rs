//! Text as JavaScript has it: a string is UTF-16 units, half a pair included. It becomes UTF-8 only at an edge (a path, an
//! argument, stdout), a lone half then reading U+FFFD, as Node writes it.

/// A JavaScript string.
pub type Js = Vec<u16>;

/// A Rust text as a JavaScript one.
pub fn j(s: &str) -> Js {
    s.encode_utf16().collect()
}

/// UTF-8 for an edge: a lone surrogate becomes U+FFFD.
pub fn lossy(s: &[u16]) -> String {
    String::from_utf16_lossy(s)
}

/// Bytes read as Node reads them with "utf8": an invalid sequence is U+FFFD, never an error.
pub fn from_bytes(b: &[u8]) -> Js {
    String::from_utf8_lossy(b).encode_utf16().collect()
}

/// What `cat!` can put end to end.
pub trait Piece {
    fn put(&self, out: &mut Js);
}
impl Piece for str {
    fn put(&self, out: &mut Js) {
        out.extend(self.encode_utf16());
    }
}
impl Piece for String {
    fn put(&self, out: &mut Js) {
        out.extend(self.encode_utf16());
    }
}
impl Piece for [u16] {
    fn put(&self, out: &mut Js) {
        out.extend_from_slice(self);
    }
}
impl Piece for Js {
    fn put(&self, out: &mut Js) {
        out.extend_from_slice(self);
    }
}
impl<T: Piece + ?Sized> Piece for &T {
    fn put(&self, out: &mut Js) {
        (**self).put(out);
    }
}
macro_rules! whole {
    ($($t:ty)*) => { $(impl Piece for $t {
        fn put(&self, out: &mut Js) { out.extend(self.to_string().encode_utf16()); }
    })* };
}
whole!(i32 i64 u32 u64 usize);
impl Piece for f64 {
    fn put(&self, out: &mut Js) {
        out.extend(number(*self).encode_utf16());
    }
}

/// A template literal: the pieces end to end.
#[macro_export]
macro_rules! cat {
    ($($x:expr),* $(,)?) => {{
        let mut out: $crate::text::Js = Vec::new();
        $( $crate::text::Piece::put(&$x, &mut out); )*
        out
    }};
}

/// `parts.join(sep)`
pub fn join<T: AsRef<[u16]>>(parts: &[T], sep: &str) -> Js {
    let mut out = Js::new();
    for (i, p) in parts.iter().enumerate() {
        if i > 0 {
            sep.put(&mut out);
        }
        out.extend_from_slice(p.as_ref());
    }
    out
}

/// JavaScript's `\s`, which is also what `trim` takes off.
pub fn is_space(c: u16) -> bool {
    matches!(c, 0x09..=0x0d | 0x20 | 0xa0 | 0x1680 | 0x2000..=0x200a | 0x2028 | 0x2029 | 0x202f | 0x205f | 0x3000 | 0xfeff)
}

pub fn trim(s: &[u16]) -> Js {
    let from = s.iter().position(|&c| !is_space(c)).unwrap_or(s.len());
    let to = s.iter().rposition(|&c| !is_space(c)).map_or(from, |i| i + 1);
    s.get(from..to).unwrap_or_default().to_vec()
}

/// `s.replace(/[set]+/g, with)`
pub fn replace_runs(s: &[u16], set: impl Fn(u16) -> bool, with: &str) -> Js {
    let mut out = Js::with_capacity(s.len());
    let mut in_run = false;
    for &c in s {
        if set(c) {
            if !in_run {
                with.put(&mut out);
            }
            in_run = true;
        } else {
            out.push(c);
            in_run = false;
        }
    }
    out
}

/// `s.slice(0, n)`, counted in UTF-16 units: it can leave half a pair.
pub fn head(s: &[u16], n: usize) -> &[u16] {
    s.get(..n).unwrap_or(s)
}

/// `s.padEnd(n)`
pub fn pad_end(s: &[u16], n: usize) -> Js {
    let mut out = s.to_vec();
    if out.len() < n {
        out.resize(n, 0x20);
    }
    out
}

pub fn starts_with(s: &[u16], p: &str) -> bool {
    let p = j(p);
    s.starts_with(&p)
}

pub fn ends_with(s: &[u16], p: &str) -> bool {
    let p = j(p);
    s.ends_with(&p)
}

pub fn eq(s: &[u16], t: &str) -> bool {
    s.iter().copied().eq(t.encode_utf16())
}

pub fn contains_unit(s: &[u16], c: char) -> bool {
    s.contains(&(c as u16))
}

/// `s.split(c)`
pub fn split(s: &[u16], c: char) -> impl Iterator<Item = &[u16]> {
    s.split(move |&u| u == c as u16)
}

/// The number as `String(x)` prints it.
pub fn number(x: f64) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    if x == 0.0 {
        return "0".into();
    }
    if x < 0.0 {
        return format!("-{}", number(-x));
    }
    if x.is_infinite() {
        return "Infinity".into();
    }
    // the shortest digits that read back, and the power of ten, from Rust's exponent form
    let sci = format!("{x:e}");
    let (mantissa, exp) = sci.split_once('e').unwrap_or((sci.as_str(), "0"));
    let mut digits: String = mantissa.chars().filter(char::is_ascii_digit).collect();
    if let Some(even) = even_of_a_tie(x, &digits, exp) {
        digits = even;
    }
    let k = digits.len() as i32;
    let n = exp.parse::<i32>().unwrap_or(0) + 1;
    let zeros = |c: i32| "0".repeat(c.max(0) as usize);
    let (before, after) = digits.split_at_checked(n.clamp(0, k) as usize).unwrap_or((digits.as_str(), ""));  // no panic: 0 <= k, a count of digits
    if k <= n && n <= 21 {
        format!("{digits}{}", zeros(n - k))
    } else if 0 < n && n <= 21 {
        format!("{before}.{after}")
    } else if -6 < n && n <= 0 {
        format!("0.{}{digits}", zeros(-n))
    } else {
        let (first, rest) = digits.split_at_checked(1).unwrap_or((digits.as_str(), ""));
        let point = if rest.is_empty() { "" } else { "." };
        let sign = if n > 0 { "+" } else { "" };
        format!("{first}{point}{rest}e{sign}{}", n - 1)
    }
}

/// The even one of two shortest spellings, when `x` is exactly half way between them: V8 takes it, Rust the upper one.
/// None: no tie, or `digits` is already it.
fn even_of_a_tie(x: f64, digits: &str, exp: &str) -> Option<String> {
    // 800 digits hold every double exactly (767 at most)
    let exact = format!("{x:.800e}");
    let (mantissa, exact_exp) = exact.split_once('e')?;
    let all: Vec<u8> = mantissa.bytes().filter(u8::is_ascii_digit).collect();
    let (lower, rest) = all.split_at_checked(digits.len())?;
    let half = rest.first() == Some(&b'5') && rest.iter().skip(1).all(|&d| d == b'0');
    if !half || exact_exp != exp {
        return None;
    }
    let mut even = lower.to_vec();
    if even.last().is_some_and(|d| d % 2 == 1) {
        // the upper one: a 9 that carries would have made a shorter spelling, which is then `digits` itself
        let last = even.last_mut()?;
        if *last == b'9' {
            return None;
        }
        *last += 1;
    }
    let even = String::from_utf8(even).ok()?;
    let point = format!("{}e{}", even, exp.parse::<i32>().ok()? + 1 - even.len() as i32);
    (even != digits && point.parse::<f64>() == Ok(x)).then_some(even)
}

/// `Number(s)` of a string: trimmed, "" is 0, 0x 0o 0b, Infinity, else a decimal literal or NaN.
pub fn to_number(s: &[u16]) -> f64 {
    let t = lossy(&trim(s));
    if t.is_empty() {
        return 0.0;
    }
    let radix = match t.get(..2) {
        Some("0x" | "0X") => 16,
        Some("0o" | "0O") => 8,
        Some("0b" | "0B") => 2,
        _ => 10,
    };
    if radix != 10 {
        let digits = t.get(2..).unwrap_or("");
        let mut v = 0.0;
        for c in digits.chars() {
            match c.to_digit(radix) {
                Some(d) => v = v * f64::from(radix) + f64::from(d),
                None => return f64::NAN,
            }
        }
        return if digits.is_empty() { f64::NAN } else { v };
    }
    let (sign, body) = match t.as_bytes().first() {
        Some(b'-') => (-1.0, t.get(1..).unwrap_or("")),
        Some(b'+') => (1.0, t.get(1..).unwrap_or("")),
        _ => (1.0, t.as_str()),
    };
    if body == "Infinity" {
        return sign * f64::INFINITY;
    }
    // Rust also reads "inf" and "nan": only digits, one point and an exponent pass to it
    let decimal = body.bytes().all(|b| b.is_ascii_digit() || matches!(b, b'.' | b'e' | b'E' | b'+' | b'-'))
        && body.bytes().next().is_some_and(|b| b.is_ascii_digit() || b == b'.');
    if !decimal {
        return f64::NAN;
    }
    body.parse::<f64>().map_or(f64::NAN, |v| sign * v)
}

/// `Math.round`: halves go up.
pub fn round(x: f64) -> f64 {
    let f = x.floor();
    if x - f >= 0.5 {
        f + 1.0
    } else {
        f
    }
}

/// `encodeURIComponent`; None where it throws (a lone surrogate).
pub fn encode_uri_component(s: &[u16]) -> Option<Js> {
    let t = String::from_utf16(s).ok()?;
    let mut out = String::new();
    for b in t.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
            out.push(char::from(b));
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    Some(j(&out))
}

/// `a.localeCompare(b)` in the root collation, for the characters a stamp of this bus can hold (digits, `- : . + ( )`, space,
/// ASCII letters): first the base characters, then, all equal, lowercase before uppercase. Others go after, by code.
pub fn locale_compare(a: &[u16], b: &[u16]) -> std::cmp::Ordering {
    let primary = |&c: &u16| -> u32 {
        let c32 = u32::from(c);
        match char::from_u32(c32) {
            Some(' ') => 1,
            Some('_') => 2,
            Some('-') => 3,
            Some(':') => 4,
            Some('.') => 5,
            Some('(') => 6,
            Some(')') => 7,
            Some('+') => 8,
            Some(d @ '0'..='9') => 100 + u32::from(d),
            Some(l) if l.is_ascii_alphabetic() => 1000 + u32::from(l.to_ascii_lowercase()),
            _ => 100_000 + c32,
        }
    };
    let upper = |&c: &u16| (0x41..=0x5a).contains(&c);
    a.iter().map(primary).cmp(b.iter().map(primary)).then_with(|| a.iter().map(upper).cmp(b.iter().map(upper)))
}

/// `x.toLocaleString("en-US")` of a number: thousands apart by commas, three decimals at most, a half going up.
pub fn en_us(x: f64) -> String {
    if x.is_nan() {
        return "NaN".to_string();
    }
    if x.is_infinite() {
        return if x > 0.0 { "∞" } else { "-∞" }.to_string();
    }
    let shortest = format!("{}", x.abs());
    let (whole, decimals) = shortest.split_once('.').unwrap_or((shortest.as_str(), ""));
    let mut digits: Vec<u8> = whole.bytes().chain(decimals.bytes().chain(std::iter::repeat(b'0')).take(3)).collect();
    if decimals.as_bytes().get(3).is_some_and(|&d| d >= b'5') {
        let mut carried = true;
        for d in digits.iter_mut().rev() {
            if *d == b'9' {
                *d = b'0';
            } else {
                *d += 1;
                carried = false;
                break;
            }
        }
        if carried {
            digits.insert(0, b'1'); // no panic: at the start
        }
    }
    let cut = digits.len().saturating_sub(3);
    let mut out = String::new();
    if x.is_sign_negative() {
        out.push('-');
    }
    for (i, &d) in digits.iter().enumerate().take(cut) {
        if i > 0 && (cut - i) % 3 == 0 {
            out.push(',');
        }
        out.push(char::from(d));
    }
    let tail: String = digits.iter().skip(cut).map(|&d| char::from(d)).collect();
    let tail = tail.trim_end_matches('0');
    if !tail.is_empty() {
        out.push('.');
        out.push_str(tail);
    }
    out
}
