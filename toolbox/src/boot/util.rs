//! What boot asks of JavaScript: a value said in a sentence, a file read that cannot hang, the ages and the dates.

use crate::json::{self, Value};
use crate::text::{self, Js};
use crate::{files, hash, paths, time, Fail};
use std::fs;
use std::os::unix::fs::FileTypeExt;

/// `${v}`
pub fn tpl(v: Option<&Value>) -> Js {
    json::string_of(v).unwrap_or_else(|| text::j("[object Object]"))
}

/// What `join` writes for one item: nothing for `null` and `undefined`.
pub fn joined(v: Option<&Value>) -> Js {
    match v {
        None | Some(Value::Null) => Js::new(),
        other => tpl(other),
    }
}

/// A list's items, none for what is no list.
pub fn items(v: Option<&Value>) -> &[Value] {
    match v {
        Some(Value::Arr(a)) => &a.0,
        _ => &[],
    }
}

/// `v.length`: a list and a text have one; an object only the one its file gave it.
pub fn length(v: Option<&Value>) -> f64 {
    match v.filter(|v| v.truthy()) {
        Some(Value::Arr(a)) => a.0.len() as f64,
        Some(Value::Str(s)) => s.len() as f64,
        Some(Value::Obj(o)) => o.at("length").and_then(Value::number).unwrap_or(f64::NAN),
        _ => 0.0,
    }
}

/// `v + 1`
pub fn plus_one(v: Option<&Value>) -> Value {
    match v {
        None => Value::Num(f64::NAN),
        Some(Value::Null) => Value::Num(1.0),
        Some(Value::Bool(b)) => Value::Num(f64::from(u8::from(*b)) + 1.0),
        Some(Value::Num(n)) => Value::Num(n + 1.0),
        other => Value::Str(cat![tpl(other), "1"]),
    }
}

/// `Date.parse(v || "")`; NaN for none.
pub fn parsed_date(v: Option<&Value>) -> f64 {
    match v.filter(|v| v.truthy()) {
        Some(v) => time::date_parse(&tpl(Some(v))).unwrap_or(f64::NAN),
        None => f64::NAN,
    }
}

/// `JSON.parse` of bytes, as the Node tool says a failure: V8's words quote a piece of the file, ours say the place.
pub fn parse(bytes: &[u8]) -> Result<Value, Js> {
    json::parse_or_where(bytes).map_err(|at| cat!["it is not valid JSON at line ", at.line, " column ", at.column])
}

// ── a document read that cannot hang ─────────────────────────────────────────────────────────────────────────────────

/// What a path is when it is neither a file nor a folder.
pub fn doc_kind(m: &fs::Metadata) -> &'static str {
    let t = m.file_type();
    if t.is_fifo() {
        "a FIFO"
    } else if t.is_socket() {
        "a socket"
    } else if t.is_char_device() {
        "a character device"
    } else if t.is_block_device() {
        "a block device"
    } else {
        "not a regular file"
    }
}

/// `readDoc`: the type is asked first, so a FIFO is never waited on.
pub fn read_doc(p: &[u16]) -> Result<Vec<u8>, Fail> {
    let m = files::stat(p)?;
    if !m.is_file() && !m.is_dir() {
        let said = cat![paths::basename(p, ""), " is ", doc_kind(&m), ", not a file"];
        return Err(Fail::coded(said, "ENOTREG"));
    }
    files::read(p)
}

pub fn read_doc_text(p: &[u16]) -> Result<Js, Fail> {
    read_doc(p).map(|b| text::from_bytes(&b))
}

/// `JSON.parse(readDoc(p, "utf8"))`, None when either throws.
pub fn doc_json(p: &[u16]) -> Option<Value> {
    read_doc(p).ok().and_then(|b| json::parse(&b))
}

/// `e.code`, "?" when there is none.
pub fn code(e: &Fail) -> &str {
    e.code.as_deref().unwrap_or("?")
}

/// `existsSync`
pub fn exists(p: &[u16]) -> bool {
    files::exists(p)
}

/// `join(a, b, ..)`
pub fn under(root: &[u16], parts: &[&str]) -> Js {
    let mut all: Vec<Js> = vec![root.to_vec()];
    all.extend(parts.iter().map(|p| text::j(p)));
    let refs: Vec<&[u16]> = all.iter().map(Js::as_slice).collect();
    paths::join(&refs)
}

pub fn join(a: &[u16], b: &[u16]) -> Js {
    paths::join(&[a, b])
}

/// `p.slice(root.length + 1)`
pub fn below(p: &[u16], root: &[u16]) -> Js {
    p.get(root.len() + 1..).unwrap_or_default().to_vec()
}

/// A mtime in ms, as `stat().mtimeMs`.
pub fn mtime_of(m: &fs::Metadata) -> f64 {
    use std::os::unix::fs::MetadataExt;
    time::mtime_ms(m.mtime(), m.mtime_nsec())
}

pub fn mtime(p: &[u16]) -> Option<f64> {
    files::stat(p).ok().map(|m| mtime_of(&m))
}

/// A link whose target is not there. A link loop included: False.
pub fn link_to_nothing(p: &[u16]) -> bool {
    files::is_link(p) && files::stat(p).err().is_some_and(|e| e.code.as_deref() == Some("ENOENT"))
}

// ── the hashes ───────────────────────────────────────────────────────────────────────────────────────────────────────

/// The first 12 hex digits of SHA-256 of the parts.
pub fn print12(parts: &[&[u8]]) -> Js {
    let all = hash::sha256_hex(parts);
    text::j(all.get(..12).unwrap_or(&all))
}

/// `sha(p)` of the Node tool: None for what cannot be read.
pub fn sha(p: &[u16]) -> Option<Js> {
    read_doc(p).ok().map(|b| print12(&[&b]))
}

/// A short code for a long one: djb2 over the words, flattened.
pub fn cause_sig(why: &[u16]) -> Js {
    let flat = text::lossy(why).to_lowercase();
    let flat = text::trim(&text::replace_runs(&text::j(&flat), text::is_space, " "));
    let mut h: u32 = 5381;
    for c in flat {
        h = h.wrapping_mul(33) ^ u32::from(c);
    }
    let all = format!("{h:08x}");
    text::j(all.get(..6).unwrap_or(&all))
}

// ── what a sentence says of time ─────────────────────────────────────────────────────────────────────────────────────

/// `Math.round(x)` written in a sentence.
pub fn rounded(x: f64) -> String {
    text::number(text::round(x))
}

/// "5s", "12m", "3h", "2d"
pub fn age(ms: f64) -> Js {
    let s = text::round(ms / 1000.0).max(0.0);
    // Math.max(0, NaN) is NaN, where f64::max would drop it
    let s = if ms.is_nan() { f64::NAN } else { s };
    let said = if s < 90.0 {
        format!("{}s", text::number(s))
    } else if s < 5400.0 {
        format!("{}m", rounded(s / 60.0))
    } else if s < 172_800.0 {
        format!("{}h", rounded(s / 3600.0))
    } else {
        format!("{}d", rounded(s / 86400.0))
    };
    text::j(&said)
}

/// `toFixed(1)` of a length of `ms` milliseconds in seconds: a tie that the double holds exactly goes up.
pub fn seconds(ms: u64) -> String {
    let v = ms as f64 / 1000.0;
    if ms % 500 == 250 {
        format!("{}.{}", (ms + 50) / 1000, (ms + 50) % 1000 / 100)
    } else {
        format!("{v:.1}")
    }
}

/// `new Date(y, month0, day, hour, minute).getTime()`, local time; the day may overflow its month.
pub fn local_ms(y: i64, month0: i64, day: i64, hour: i64, minute: i64) -> f64 {
    // `new Date(y, ...)`: a year under 100 is in the last century
    let y = if (0..=99).contains(&y) { y + 1900 } else { y };
    let (y, month0) = (y + month0.div_euclid(12), month0.rem_euclid(12));
    let local = time::days_from_civil(y, month0 + 1, day) * 86_400 + hour * 3600 + minute * 60;
    time::Zone::here().utc_of(local) as f64 * 1000.0
}

/// The local fields of an instant.
pub fn fields(ms: f64) -> time::Fields {
    time::Zone::here().fields_at(ms)
}

/// `YYYY-MM-DD`, local.
pub fn ymd(ms: f64) -> Js {
    let f = fields(ms);
    text::j(&format!("{}-{:02}-{:02}", f.year, f.month, f.day))
}

pub fn hhmmss(ms: f64) -> Js {
    let f = fields(ms);
    text::j(&format!("{:02}:{:02}:{:02}", f.hour, f.minute, f.second))
}

/// `new Date(ms).toISOString()`
pub fn iso(ms: f64) -> Js {
    time::to_iso(ms)
}

/// The first `n` units of `toISOString()`.
pub fn iso_head(ms: f64, n: usize) -> Js {
    text::head(&time::to_iso(ms), n).to_vec()
}

// ── text the expressions of the Node tool read ───────────────────────────────────────────────────────────────────────

/// JavaScript's four line ends.
pub fn is_end(c: u16) -> bool {
    matches!(c, 10 | 13 | 0x2028 | 0x2029)
}

/// The places `^` matches under the flag `m`.
pub fn line_starts(s: &[u16]) -> impl Iterator<Item = usize> + '_ {
    (0..=s.len()).filter(|&i| i == 0 || s.get(i.wrapping_sub(1)).is_some_and(|&c| is_end(c)))
}

/// Where `what` stands in `s` from `from` on.
pub fn find(s: &[u16], what: &str, from: usize) -> Option<usize> {
    let what = text::j(what);
    if what.is_empty() {
        return Some(from);
    }
    (from..=s.len().checked_sub(what.len())?).find(|&i| s.get(i..i + what.len()) == Some(what.as_slice()))
}

pub fn has(s: &[u16], what: &[u16]) -> bool {
    what.is_empty() || (what.len() <= s.len() && s.windows(what.len()).any(|w| w == what)) // no panic: the window is not empty
}

pub fn word(c: u16) -> bool {
    u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b == b'_')
}

pub fn digit(c: u16) -> bool {
    (0x30..=0x39).contains(&c)
}

pub fn unit(s: &[u16], i: usize) -> Option<u16> {
    s.get(i).copied()
}

pub fn is(s: &[u16], i: usize, c: char) -> bool {
    s.get(i).is_some_and(|&u| u32::from(u) == u32::from(c))
}

/// The digits from `i` on, and the place after them.
pub fn digits(s: &[u16], i: usize) -> (&[u16], usize) {
    let n = s.get(i..).unwrap_or_default().iter().take_while(|&&c| digit(c)).count();
    (s.get(i..i + n).unwrap_or_default(), i + n)
}

pub fn number_of(s: &[u16]) -> i64 {
    s.iter().fold(0i64, |v, &c| v.saturating_mul(10).saturating_add(i64::from(c.saturating_sub(0x30))))
}

/// `s.split("\n")`
pub fn lines(s: &[u16]) -> impl Iterator<Item = &[u16]> {
    text::split(s, '\n')
}

/// `s.split("\n")[0]`
pub fn first_line(s: &[u16]) -> &[u16] {
    lines(s).next().unwrap_or_default()
}

/// `s.slice(0, n)`
pub fn cut(s: &[u16], n: usize) -> Js {
    text::head(s, n).to_vec()
}

/// `names.join(sep)` for a list of texts.
pub fn join_all(parts: &[Js], sep: &str) -> Js {
    text::join(parts, sep)
}

/// `Array.prototype.sort()` of texts: by UTF-16 units.
pub fn sorted(mut v: Vec<Js>) -> Vec<Js> {
    v.sort();
    v
}

/// `/^\s*/` taken off.
pub fn trim_start(s: &[u16]) -> &[u16] {
    let n = s.iter().take_while(|&&c| text::is_space(c)).count();
    s.get(n..).unwrap_or_default()
}

/// The variable the window program of the session puts in its environment. Both go to `terminal/` once P4's is joined.
pub const LISTEN_VAR: &str = "KITTY_LISTEN_ON";

/// ` - kitty win N`, from the address the session listens on.
pub fn window_said(listen: &[u16]) -> Option<Js> {
    let mut from = 0;
    while let Some(i) = find(listen, "kitty-", from) {
        from = i + 1;
        let (d, _) = digits(listen, i + 6);
        if !d.is_empty() {
            return Some(cat![" - kitty win ", d]);
        }
    }
    None
}

/// `v[k]` of an object a file held.
pub fn key<'a>(v: &'a Value, k: &[u16]) -> Option<&'a Value> {
    v.obj().and_then(|o| o.get(k))
}

/// A list of texts as a value.
pub fn strings(v: &[Js]) -> Value {
    Value::Arr(json::Arr(v.iter().cloned().map(Value::Str).collect()))
}

/// `v[k] || {}`, as an object of its own.
pub fn object_at(v: &Value, k: &[u16]) -> json::Obj {
    key(v, k).filter(|v| v.truthy()).map_or_else(json::Obj::new, |v| json::spread(v.clone()))
}
