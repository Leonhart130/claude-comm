//! The stamps of a letter against the minute its file was written: the name's and the byline's.

use super::letters::letter_or_mark;
use crate::boot::util::{fields, local_ms};
use crate::text::{self, Js};
use crate::{files, paths, time, Fail};
use std::io::Read;

fn digit(c: u16) -> bool {
    (u16::from(b'0')..=u16::from(b'9')).contains(&c)
}

/// `\b`'s word unit.
fn word(c: u16) -> bool {
    digit(c) || c == u16::from(b'_') || (u16::from(b'a')..=u16::from(b'z')).contains(&(c | 0x20)) && c < 128
}

fn is(s: &[u16], i: usize, c: char) -> bool {
    s.get(i).is_some_and(|&u| u32::from(u) == u32::from(c))
}

/// `n` digits at `i`.
fn digits(s: &[u16], i: usize, n: usize) -> Option<&[u16]> {
    s.get(i..i + n).filter(|d| d.iter().all(|&c| digit(c)))
}

fn value(d: &[u16]) -> i64 {
    d.iter().fold(0, |n, &c| n * 10 + i64::from(c.saturating_sub(u16::from(b'0'))))
}

/// `^(\d{4})-(\d{2})-(\d{2})-(\d{1,2})h(\d{2})(?=-|\.|$)`
struct Name {
    y: Js,
    mo: Js,
    d: Js,
    h: Js,
    mi: Js,
    len: usize,
}

fn name_of(s: &[u16]) -> Option<Name> {
    let y = digits(s, 0, 4)?;
    let mo = digits(s, 5, 2).filter(|_| is(s, 4, '-'))?;
    let d = digits(s, 8, 2).filter(|_| is(s, 7, '-') && is(s, 10, '-'))?;
    let h = [2, 1].into_iter().find_map(|n| digits(s, 11, n).filter(|_| is(s, 11 + n, 'h')))?;
    let at = 11 + h.len() + 1;
    let mi = digits(s, at, 2)?;
    let len = at + 2;
    (len == s.len() || is(s, len, '-') || is(s, len, '.')).then(|| Name { y: y.to_vec(), mo: mo.to_vec(), d: d.to_vec(), h: h.to_vec(), mi: mi.to_vec(), len })
}

fn at(y: &[u16], mo: &[u16], d: &[u16], h: &[u16], mi: &[u16]) -> f64 {
    local_ms(value(y), value(mo) - 1, value(d), value(h), value(mi))
}

/// The byline's date as written, and where it ends.
struct Date<'a> {
    y: &'a [u16],
    mo: &'a [u16],
    d: &'a [u16],
    slashed: bool,
    end: usize,
}

fn date_at(s: &[u16], p: usize) -> Option<Date<'_>> {
    let slashed = || {
        let d = [2, 1].into_iter().find_map(|n| digits(s, p, n).filter(|_| is(s, p + n, '/')))?;
        let q = p + d.len() + 1;
        let mo = [2, 1].into_iter().find_map(|n| digits(s, q, n).filter(|_| is(s, q + n, '/')))?;
        let r = q + mo.len() + 1;
        Some(Date { y: digits(s, r, 4)?, mo, d, slashed: true, end: r + 4 })
    };
    let dashed = || {
        let y = digits(s, p, 4).filter(|_| is(s, p + 4, '-'))?;
        let mo = digits(s, p + 5, 2).filter(|_| is(s, p + 7, '-'))?;
        Some(Date { y, mo, d: digits(s, p + 8, 2)?, slashed: false, end: p + 10 })
    };
    slashed().or_else(dashed).filter(|date| !s.get(date.end).is_some_and(|&c| word(c)))
}

/// `\b(\d{1,2})([h:])(\d{2})\b` at `q`.
fn time_at(s: &[u16], q: usize) -> Option<(&[u16], u16, &[u16])> {
    if q.checked_sub(1).and_then(|i| s.get(i)).is_some_and(|&c| word(c)) {
        return None;
    }
    [2, 1].into_iter().find_map(|n| {
        let h = digits(s, q, n)?;
        let sep = *s.get(q + n).filter(|_| is(s, q + n, 'h') || is(s, q + n, ':'))?;
        let mi = digits(s, q + n + 1, 2)?;
        (!s.get(q + n + 3).is_some_and(|&c| word(c))).then_some((h, sep, mi))
    })
}

/// The code point that ends before `i`.
fn point_before(s: &[u16], i: usize) -> Option<u32> {
    let last = *s.get(i.checked_sub(1)?)?;
    if (0xdc00..=0xdfff).contains(&last) {
        if let Some(&high) = i.checked_sub(2).and_then(|j| s.get(j)).filter(|h| (0xd800..=0xdbff).contains(*h)) {
            return Some(0x1_0000 + (u32::from(high - 0xd800) << 10) + u32::from(last - 0xdc00));
        }
    }
    Some(u32::from(last))
}

/// The first byline: "le", a date, then the first time on the same line.
fn byline(s: &[u16]) -> Option<(Date<'_>, &[u16], u16, &[u16])> {
    (0..s.len()).find_map(|i| {
        if !(is(s, i, 'l') && is(s, i + 1, 'e') && is(s, i + 2, ' ')) || point_before(s, i).is_some_and(letter_or_mark) {
            return None;
        }
        let date = date_at(s, i + 3)?;
        let mut q = date.end;
        loop {
            if let Some((h, sep, mi)) = time_at(s, q) {
                return Some((date, h, sep, mi));
            }
            if s.get(q).is_none_or(|&c| c == u16::from(b'\n')) {
                return None;
            }
            q += 1;
        }
    })
}

/// Local wall-clock parts of an instant: the clock a byline is written in.
pub struct Clock {
    pub ymd: Js,
    pub hms: Js,
    pub hhmm: Js,
}

pub fn clock(ms: f64) -> Clock {
    let f = fields(ms);
    Clock {
        ymd: text::j(&format!("{}-{:02}-{:02}", f.year, f.month, f.day)),
        hms: text::j(&format!("{:02}:{:02}:{:02}", f.hour, f.minute, f.second)),
        hhmm: text::j(&format!("{:02}h{:02}", f.hour, f.minute)),
    }
}

/// The first 15 lines of a letter, from its first 64 KB.
pub fn head_of(path: &[u16]) -> Result<Js, Fail> {
    let failed = |e: std::io::Error| {
        let code = e.raw_os_error().map_or("UNKNOWN", files::code_of);
        Fail::coded(text::j(&e.to_string()), code)
    };
    let mut file = std::fs::File::open(files::os(path)).map_err(failed)?;
    let mut buf = vec![0; 65_536];
    let n = file.read(&mut buf).map_err(failed)?;
    let all = text::from_bytes(buf.get(..n).unwrap_or_default());
    Ok(text::join(&text::split(&all, '\n').take(15).collect::<Vec<_>>(), "\n"))
}

/// One stamp whose minute had not begun when the file was written.
pub struct Late {
    /// "the file name" or "the byline"
    pub place: &'static str,
    pub said: Js,
    /// The name's: a free name at or before the file's minute, if there is one.
    pub fixed: Option<Js>,
    /// The byline's: what to ask `date`.
    pub fmt: Option<Js>,
}

pub fn late_stamps(path: &[u16], mtime_ms: f64, head: Option<&[u16]>) -> Result<Vec<Late>, Fail> {
    let mut late = Vec::new();
    let base = paths::basename(path, "");
    if let Some(n) = name_of(&base).filter(|n| at(&n.y, &n.mo, &n.d, &n.h, &n.mi) > mtime_ms) {
        let rest = base.get(n.len..).unwrap_or_default();
        let minute = (mtime_ms / 60_000.0).floor() * 60_000.0;
        let folder = paths::dirname(path);
        let fixed = (0..=60).find_map(|k| {
            let c = clock(minute - f64::from(k) * 60_000.0);
            let name = cat![c.ymd, "-", c.hhmm, rest];
            (!files::exists(&paths::join(&[&folder, &name]))).then_some(name)
        });
        late.push(Late { place: "the file name", said: cat![n.y, "-", n.mo, "-", n.d, " ", n.h, "h", n.mi], fixed, fmt: None });
    }
    let read;
    let head = match head {
        Some(head) => head,
        None => {
            read = head_of(path)?;
            &read
        }
    };
    if let Some((date, h, sep, mi)) = byline(head) {
        if at(date.y, date.mo, date.d, h, mi) > mtime_ms {
            let said_date = if date.slashed { cat![date.d, "/", date.mo, "/", date.y] } else { cat![date.y, "-", date.mo, "-", date.d] };
            let fmt = cat!["+", if date.slashed { "%d/%m/%Y" } else { "%Y-%m-%d" }, " ", if sep == u16::from(b':') { "%H:%M" } else { "%Hh%M" }];
            late.push(Late { place: "the byline", said: cat![said_date, " ", h, vec![sep], mi], fixed: None, fmt: Some(fmt) });
        }
    }
    Ok(late)
}

/// The instant a file was last written, `stat().mtimeMs`.
pub fn mtime_of(m: &std::fs::Metadata) -> f64 {
    use std::os::unix::fs::MetadataExt;
    time::mtime_ms(m.mtime(), m.mtime_nsec())
}
