//! Node's clock, `toISOString`, `Date.parse` for bus stamps and dates typed by hand, and local time read from the
//! zone files (no crate, no `extern`). Node asks ICU, which carries its own copy of the zones: they agree on any date of the bus.

use crate::text::{self, Js};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

const DAY: i64 = 86_400;

/// `Date.now()`
pub fn now_ms() -> f64 {
    let since = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    since.as_millis() as f64
}

/// `stat().mtimeMs`: seconds and nanoseconds as one double.
pub fn mtime_ms(secs: i64, nanos: i64) -> f64 {
    secs as f64 * 1e3 + nanos as f64 / 1e6
}

/// `stat().mtime`: the Date Node makes of `mtimeMs`.
pub fn date_of_mtime(ms: f64) -> f64 {
    (ms + 0.5).trunc()
}

/// Days since 1970-01-01 of a proleptic Gregorian date; `day` may overflow its month, as `MakeDay` lets it.
pub(crate) fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468 + day - 1
}

fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(month <= 2), month, day)
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Fields {
    pub year: i64,
    pub month: i64,
    pub day: i64,
    pub hour: i64,
    pub minute: i64,
    pub second: i64,
}

fn fields(seconds: i64) -> Fields {
    let (year, month, day) = civil_from_days(seconds.div_euclid(DAY));
    let s = seconds.rem_euclid(DAY);
    Fields { year, month, day, hour: s / 3600, minute: s / 60 % 60, second: s % 60 }
}

/// `new Date(ms).toISOString()`, for years 0000 to 9999.
pub fn to_iso(ms: f64) -> Js {
    let ms = ms as i64;
    let f = fields(ms.div_euclid(1000));
    text::j(&format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z", f.year, f.month, f.day, f.hour, f.minute, f.second, ms.rem_euclid(1000)))
}

// ── zones ─────────────────────────────────────────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy)]
enum When {
    /// `Jn`: 1 to 365, February 29 never counted
    Julian(i64),
    /// `n`: 0 to 365
    Day(i64),
    /// `Mm.w.d`
    Month(i64, i64, i64),
}

#[derive(Debug, Clone, Copy)]
struct Dst {
    offset: i64,
    start: (When, i64),
    end: (When, i64),
}

/// The footer of a zone file, or a POSIX `TZ`.
#[derive(Debug, Clone, Copy)]
struct Rule {
    offset: i64,
    dst: Option<Dst>,
}

fn leap(y: i64) -> bool {
    y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)
}

/// The day a rule names in a year, as days since 1970.
fn day_of(when: When, year: i64) -> i64 {
    let first = days_from_civil(year, 1, 1);
    match when {
        When::Julian(n) => first + n - 1 + i64::from(leap(year) && n >= 60),
        When::Day(n) => first + n,
        When::Month(month, week, weekday) => {
            let start = days_from_civil(year, month, 1);
            let next = if month == 12 { days_from_civil(year + 1, 1, 1) } else { days_from_civil(year, month + 1, 1) };
            let mut d = start + (weekday - (start + 4).rem_euclid(7)).rem_euclid(7) + (week - 1) * 7;
            while d >= next {
                d -= 7;
            }
            d
        }
    }
}

impl Rule {
    fn offset_at(&self, t: i64) -> i64 {
        let Some(d) = self.dst else { return self.offset };
        let year = fields(t + self.offset).year;
        let start = day_of(d.start.0, year) * DAY + d.start.1 - self.offset;
        let end = day_of(d.end.0, year) * DAY + d.end.1 - d.offset;
        let summer = if start < end { start <= t && t < end } else { t >= start || t < end };
        if summer {
            d.offset
        } else {
            self.offset
        }
    }
}

struct Text<'a>(&'a str);

impl Text<'_> {
    fn eat(&mut self, c: char) -> bool {
        match self.0.strip_prefix(c) {
            Some(rest) => {
                self.0 = rest;
                true
            }
            None => false,
        }
    }
    fn name(&mut self) -> Option<()> {
        if self.eat('<') {
            let (_, rest) = self.0.split_once('>')?;
            self.0 = rest;
            return Some(());
        }
        let rest = self.0.trim_start_matches(|c: char| c.is_ascii_alphabetic());
        if self.0.len() - rest.len() < 3 {
            return None;
        }
        self.0 = rest;
        Some(())
    }
    fn digits(&mut self) -> Option<i64> {
        let rest = self.0.trim_start_matches(|c: char| c.is_ascii_digit());
        let n = self.0.get(..self.0.len() - rest.len())?.parse().ok()?;
        self.0 = rest;
        Some(n)
    }
    /// `[+-]hh[:mm[:ss]]` in seconds
    fn clock(&mut self) -> Option<i64> {
        let sign = if self.eat('-') {
            -1
        } else {
            self.eat('+');
            1
        };
        let hours = self.digits()?;
        if hours > 167 {
            return None;
        }
        let mut s = hours * 3600;
        for unit in [60, 1] {
            if !self.eat(':') {
                break;
            }
            s += self.digits()?.min(59) * unit;
        }
        Some(sign * s)
    }
    fn when(&mut self) -> Option<(When, i64)> {
        let when = if self.eat('J') {
            When::Julian(self.digits()?.clamp(1, 365))
        } else if self.eat('M') {
            let m = self.digits()?.clamp(1, 12);
            if !self.eat('.') {
                return None;
            }
            let w = self.digits()?.clamp(1, 5);
            if !self.eat('.') {
                return None;
            }
            When::Month(m, w, self.digits()?.clamp(0, 6))
        } else {
            When::Day(self.digits()?.clamp(0, 365))
        };
        let at = if self.eat('/') { self.clock()? } else { 7200 };
        Some((when, at))
    }
}

fn rule(s: &str) -> Option<Rule> {
    let mut t = Text(s);
    t.name()?;
    let offset = -t.clock()?;
    if t.0.is_empty() {
        return Some(Rule { offset, dst: None });
    }
    t.name()?;
    let dst_offset = if t.0.is_empty() || t.0.starts_with(',') { offset + 3600 } else { -t.clock()? };
    let (start, end) = if t.eat(',') {
        let start = t.when()?;
        if !t.eat(',') {
            return None;
        }
        (start, t.when()?)
    } else {
        ((When::Month(3, 2, 0), 7200), (When::Month(11, 1, 0), 7200))
    };
    t.0.is_empty().then_some(Rule { offset, dst: Some(Dst { offset: dst_offset, start, end }) })
}

pub struct Zone {
    /// (from when, the offset in seconds), ascending
    changes: Vec<(i64, i64)>,
    first: i64,
    after: Option<Rule>,
}

fn be(b: &[u8]) -> i64 {
    let mut v: i64 = if b.first().is_some_and(|&x| x >= 0x80) { -1 } else { 0 };
    for &x in b {
        v = (v << 8) | i64::from(x);
    }
    v
}

fn tzif(data: &[u8]) -> Option<Zone> {
    let header = |at: usize| -> Option<[usize; 6]> {
        if data.get(at..at + 4)? != b"TZif" {
            return None;
        }
        let mut n = [0usize; 6];
        for (i, slot) in n.iter_mut().enumerate() {
            let from = at + 20 + i * 4;
            *slot = usize::try_from(be(data.get(from..from + 4)?)).ok().filter(|&v| v < 100_000)?;
        }
        Some(n)
    };
    // [isut, isstd, leap, time, type, char]
    let size = |n: &[usize; 6], wide: usize| {
        let [isut, isstd, leaps, times, types, chars] = *n;
        times * (wide + 1) + types * 6 + chars + leaps * (wide + 4) + isstd + isut
    };
    let mut n = header(0)?;
    let mut at = 44;
    let mut wide = 4;
    let version = *data.get(4)?;
    if version >= b'2' {
        at += size(&n, 4);
        n = header(at)?;
        at += 44;
        wide = 8;
    }
    let [_, _, _, times, types, _] = n;
    let mut offsets = Vec::with_capacity(types);
    for i in 0..types {
        let from = at + times * (wide + 1) + i * 6;
        offsets.push(be(data.get(from..from + 4)?));
    }
    let mut changes = Vec::with_capacity(times);
    for i in 0..times {
        let t = be(data.get(at + i * wide..at + (i + 1) * wide)?);
        let kind = usize::from(*data.get(at + times * wide + i)?);
        changes.push((t, *offsets.get(kind)?));
    }
    let after = if wide == 8 {
        let footer = data.get(at + size(&n, 8)..)?;
        std::str::from_utf8(footer).ok().and_then(|f| rule(f.trim_matches('\n')))
    } else {
        None
    };
    Some(Zone { changes, first: *offsets.first()?, after })
}

impl Zone {
    fn fixed(r: Option<Rule>) -> Zone {
        Zone { changes: Vec::new(), first: 0, after: r }
    }

    /// The zone a POSIX rule describes, whatever `TZ` is.
    pub fn of_rule(said: &str) -> Option<Zone> {
        rule(said).map(|r| Zone::fixed(Some(r)))
    }

    /// The zone of this process: `TZ`, else /etc/localtime. A `TZ` nobody knows is UTC.
    fn load() -> Zone {
        let read = |p: &str| std::fs::read(p).ok().and_then(|d| tzif(&d));
        let Some(tz) = std::env::var_os("TZ") else { return read("/etc/localtime").unwrap_or_else(|| Zone::fixed(None)) };
        let tz = tz.to_string_lossy();
        let name = tz.strip_prefix(':').unwrap_or(&tz);
        if name.is_empty() {
            return Zone::fixed(None);
        }
        let path = if name.starts_with('/') { name.to_string() } else { format!("/usr/share/zoneinfo/{name}") };
        // names ICU knows and a system may ship no file for
        let also = match name {
            "EST5EDT" => "America/New_York",
            "CST6CDT" => "America/Chicago",
            "MST7MDT" => "America/Denver",
            "PST8PDT" => "America/Los_Angeles",
            other => other,
        };
        read(&path).or_else(|| read(&format!("/usr/share/zoneinfo/{also}"))).unwrap_or_else(|| Zone::fixed(rule(name)))
    }

    pub fn here() -> &'static Zone {
        static ZONE: OnceLock<Zone> = OnceLock::new();
        ZONE.get_or_init(Zone::load)
    }

    /// Seconds east of Greenwich at an instant.
    pub fn offset_at(&self, t: i64) -> i64 {
        let past_the_table = self.changes.last().is_none_or(|&(last, _)| t >= last);
        if let (true, Some(r)) = (past_the_table, self.after.as_ref()) {
            return r.offset_at(t);
        }
        let before = self.changes.partition_point(|&(from, _)| from <= t);
        before.checked_sub(1).and_then(|i| self.changes.get(i)).map_or(self.first, |&(_, o)| o)
    }

    /// A local instant as UTC. Twice on the clock: the earlier one; not on it at all: read with the offset before the change.
    /// A local time in seconds to UTC: the earlier of a repeated hour, and past a skipped one.
    pub fn utc_of(&self, local: i64) -> i64 {
        let before = self.offset_at(local - DAY);
        let after = self.offset_at(local + DAY);
        let holds = |o: i64| (self.offset_at(local - o) == o).then_some(local - o);
        match (holds(before), holds(after)) {
            (Some(a), Some(b)) => a.min(b),
            (Some(a), None) => a,
            (None, Some(b)) => b,
            (None, None) => local - before,
        }
    }

    pub fn fields_at(&self, ms: f64) -> Fields {
        let t = (ms as i64).div_euclid(1000);
        fields(t + self.offset_at(t))
    }
}

// ── Date.parse ────────────────────────────────────────────────────────────────────────────────────────────────────
// V8's two readers (src/date/dateparser*). Only bus stamps go through `shaped` first. Files can hold any text.

#[derive(Debug, Clone, Copy, PartialEq)]
enum Token {
    Number(i64, usize),
    Symbol(u8),
    TimeMark,
    Zulu,
    Month(i64),
    Meridiem(i64),
    West(i64),
    Word,
    Space,
    Unknown,
    End,
}

fn word(w: &[u8]) -> Token {
    match w {
        b"t" => Token::TimeMark,
        b"z" => Token::Zulu,
        b"am" => Token::Meridiem(0),
        b"pm" => Token::Meridiem(12),
        b"ut" | b"utc" | b"gmt" => Token::West(0),
        b"edt" => Token::West(4),
        b"est" | b"cdt" => Token::West(5),
        b"cst" | b"mdt" => Token::West(6),
        b"mst" | b"pdt" => Token::West(7),
        b"pst" => Token::West(8),
        _ => b"janfebmaraprmayjunjulaugsepoctnovdec".chunks_exact(3)
            .position(|m| w.starts_with(m)).map_or(Token::Word, |i| Token::Month(i as i64 + 1)),
    }
}

struct Scan {
    tokens: Vec<Token>,
    at: usize,
}

impl Scan {
    fn new(s: &[u16]) -> Scan {
        let mut tokens = Vec::new();
        let mut units = s.iter().take_while(|&&c| c != 0)
            .map(|&c| if text::is_space(c) { b' ' } else { u8::try_from(c).unwrap_or(0xff) }).peekable();
        while let Some(c) = units.next() {
            tokens.push(match c {
                b'0'..=b'9' => {
                    let (mut n, mut len, mut significant) = (0i64, 1usize, 0);
                    let mut next = Some(c);
                    while let Some(d) = next {
                        // leading zeros are skipped, then nine digits count
                        if (significant > 0 || d != b'0') && significant < 9 {
                            n = n * 10 + i64::from(d - b'0');
                            significant += 1;
                        }
                        next = units.next_if(u8::is_ascii_digit);
                        len += usize::from(next.is_some());
                    }
                    Token::Number(n, len)
                }
                b':' | b'-' | b'+' | b'.' | b')' => Token::Symbol(c),
                b'(' => {
                    let mut depth = 1usize;
                    for b in units.by_ref() {
                        if b == b'(' { depth += 1; }
                        if b == b')' { depth -= 1; }
                        if depth == 0 { break; }
                    }
                    Token::Unknown
                }
                b'A'.. => {
                    // Only months match by prefix. A fourth letter disqualifies every other keyword.
                    let mut w = [c.to_ascii_lowercase(), b' ', b' ', b' '];
                    let mut rest = w.iter_mut().skip(1);
                    while let Some(b) = units.next_if(|&b| b >= b'A') {
                        if let Some(slot) = rest.next() { *slot = b.to_ascii_lowercase(); }
                    }
                    word(w.trim_ascii_end())
                }
                b' ' => Token::Space,
                _ => Token::Unknown,
            });
        }
        Scan { tokens, at: 0 }
    }
    fn peek(&self) -> Token {
        self.tokens.get(self.at).copied().unwrap_or(Token::End)
    }
    fn next(&mut self) -> Token {
        let t = self.peek();
        self.at += 1;
        t
    }
    fn skip(&mut self, c: u8) -> bool {
        let yes = self.peek() == Token::Symbol(c);
        self.at += usize::from(yes);
        yes
    }
    /// The number here, if it is written with exactly `len` digits.
    fn fixed(&self, len: usize) -> Option<i64> {
        match self.peek() {
            Token::Number(n, l) if l == len => Some(n),
            _ => None,
        }
    }
    fn sign(&self) -> Option<i64> {
        match self.peek() {
            Token::Symbol(b'+') => Some(1),
            Token::Symbol(b'-') => Some(-1),
            _ => None,
        }
    }
}

#[derive(Default)]
struct Composed {
    day: Vec<i64>,
    month: Option<i64>,
    meridiem: Option<i64>,
    iso: bool,
    time: Vec<i64>,
    sign: Option<i64>,
    hour: Option<i64>,
    minute: Option<i64>,
}

impl Composed {
    fn add_day(&mut self, n: i64) -> bool {
        let room = self.day.len() < 3;
        if room {
            self.day.push(n);
        }
        room
    }
    /// false: the four places are taken.
    fn add_time(&mut self, n: i64) -> bool {
        let room = self.time.len() < 4;
        if room {
            self.time.push(n);
        }
        room
    }
    fn add_final(&mut self, n: i64) {
        // V8 drops in silence the one part too many after a `.` (measured: 01:02:03:004.5 is a date)
        self.add_time(n);
        self.time.resize(4, 0);
    }
    fn expects_time(&self, n: i64) -> bool {
        match self.time.len() {
            1 | 2 => (0..60).contains(&n),
            3 => (0..1000).contains(&n),
            _ => false,
        }
    }
    fn utc(&mut self) {
        (self.sign, self.hour, self.minute) = (Some(1), Some(0), Some(0));
    }
}

fn millis(n: i64, len: usize) -> i64 {
    match len {
        1 => n * 100,
        2 => n * 10,
        3 => n,
        _ => n / 10i64.pow(u32::try_from(len.min(9) - 3).unwrap_or(0)),  // no panic: a power of ten is never zero
    }
}

/// `Between` of the ES5 part: Some(None) is its end (success), Some(Some(t)) the first token left to the legacy reader.
fn es5(s: &mut Scan, c: &mut Composed) -> Option<Option<Token>> {
    if let Some(sign) = s.sign() {
        let token = s.next();
        let Some(year) = s.fixed(6) else { return Some(Some(token)) };
        s.next();
        if sign < 0 && year == 0 {
            return Some(Some(token));
        }
        c.add_day(sign * year);
    } else if let Some(year) = s.fixed(4) {
        s.next();
        c.add_day(year);
    } else {
        return Some(Some(s.next()));
    }
    if s.skip(b'-') {
        let Some(month) = s.fixed(2).filter(|m| (1..=12).contains(m)) else { return Some(Some(s.next())) };
        s.next();
        c.add_day(month);
        if s.skip(b'-') {
            let Some(day) = s.fixed(2).filter(|d| (1..=31).contains(d)) else { return Some(Some(s.next())) };
            s.next();
            c.add_day(day);
        }
    }
    if s.peek() != Token::TimeMark {
        if s.peek() != Token::End {
            return Some(Some(s.next()));
        }
    } else {
        // from here a miss is no date at all
        s.next();
        let hour = s.fixed(2).filter(|h| (0..=24).contains(h))?;
        s.next();
        let midnight = hour == 24;
        c.add_time(hour);
        if !s.skip(b':') {
            return None;
        }
        let minute = s.fixed(2).filter(|&m| (0..60).contains(&m) && !(midnight && m > 0))?;
        s.next();
        c.add_time(minute);
        if s.skip(b':') {
            let second = s.fixed(2).filter(|&x| (0..60).contains(&x) && !(midnight && x > 0))?;
            s.next();
            c.add_time(second);
            if s.skip(b'.') {
                let Token::Number(n, len) = s.peek() else { return None };
                if midnight && n > 0 {
                    return None;
                }
                s.next();
                c.add_time(millis(n, len));
            }
        }
        if s.peek() == Token::Zulu {
            s.next();
            c.utc();
        } else if let Some(sign) = s.sign() {
            s.next();
            c.sign = Some(sign);
            if let Some(hhmm) = s.fixed(4) {
                s.next();
                let (h, m) = (hhmm / 100, hhmm % 100);
                if !(0..24).contains(&h) || !(0..60).contains(&m) {
                    return None;
                }
                (c.hour, c.minute) = (Some(h), Some(m));
            } else {
                c.hour = Some(s.fixed(2).filter(|h| (0..24).contains(h))?);
                s.next();
                if !s.skip(b':') {
                    return None;
                }
                c.minute = Some(s.fixed(2).filter(|m| (0..60).contains(m))?);
                s.next();
            }
        }
        if s.peek() != Token::End {
            return None;
        }
    }
    if c.time.is_empty() {
        c.utc();
    }
    c.iso = true;
    Some(None)
}

fn legacy(s: &mut Scan, c: &mut Composed, mut token: Token) -> Option<()> {
    let mut number_read = !c.day.is_empty();
    while token != Token::End {
        match token {
            Token::Number(n, _) => {
                number_read = true;
                if s.skip(b':') {
                    if s.skip(b':') {
                        if !c.time.is_empty() {
                            return None;
                        }
                        c.add_time(n);
                        c.add_time(0);
                    } else {
                        // V8 refuses a fifth part written `n:`
                        if !c.add_time(n) {
                            return None;
                        }
                        s.skip(b'.');
                    }
                } else if s.peek() == Token::Symbol(b'.') && c.expects_time(n) {
                    s.next();
                    c.add_time(n);
                    let Token::Number(ms, len) = s.next() else { return None };
                    c.add_final(millis(ms, len));
                } else if c.hour.is_some() && c.minute.is_none() && (0..60).contains(&n) {
                    c.minute = Some(n);
                } else if c.expects_time(n) {
                    c.add_final(n);
                    if !matches!(s.peek(), Token::End | Token::Space | Token::Zulu | Token::Symbol(b'+' | b'-')) {
                        return None;
                    }
                } else {
                    if !c.add_day(n) {
                        return None;
                    }
                    s.skip(b'-');
                }
            }
            Token::Zulu if number_read => c.utc(),
            Token::Month(m) => { c.month = Some(m); s.skip(b'-'); }
            Token::Meridiem(offset) if !c.time.is_empty() => c.meridiem = Some(offset),
            Token::West(h) if number_read => (c.sign, c.hour, c.minute) = (Some(-1), Some(h), Some(0)),
            Token::Word | Token::TimeMark | Token::Zulu | Token::Meridiem(_) | Token::West(_)
                if number_read || matches!(s.peek(), Token::Number(..)) => return None,
            Token::Symbol(sign @ (b'+' | b'-')) if (c.hour == Some(0) && c.minute == Some(0)) || !c.time.is_empty() => {
                c.sign = Some(if sign == b'+' { 1 } else { -1 });
                let (mut n, mut len) = (0, 0);
                if let Token::Number(v, l) = s.peek() {
                    s.next();
                    (n, len) = (v, l);
                }
                number_read = true;
                if s.peek() == Token::Symbol(b':') {
                    (c.hour, c.minute) = (Some(n), None);
                } else if len == 1 || len == 2 {
                    (c.hour, c.minute) = (Some(n), Some(0));
                } else if len == 3 || len == 4 {
                    (c.hour, c.minute) = (Some(n / 100), Some(n % 100));
                } else {
                    return None;
                }
            }
            Token::Symbol(b'+' | b'-' | b')') if number_read => return None,
            _ => {}
        }
        token = s.next();
    }
    Some(())
}

/// `Date.parse(s)` in milliseconds, None for NaN.
fn parse_date(s: &[u16], zone: &Zone) -> Option<f64> {
    let mut scan = Scan::new(s);
    let mut c = Composed::default();
    if let Some(token) = es5(&mut scan, &mut c)? {
        legacy(&mut scan, &mut c, token)?;
    }
    if c.day.is_empty() {
        return None;
    }
    c.day.resize(3, 1);
    let &[a, b, d] = c.day.as_slice() else { return None };
    let year_first = c.iso || !(1..=31).contains(&a);
    let (mut year, month, day) = if let Some(m) = c.month {
        if year_first { (a, m, b) } else { (b, m, a) }
    } else if year_first { (a, b, d) } else { (d, a, b) };
    if !c.iso {
        if (0..=49).contains(&year) {
            year += 2000;
        } else if (50..=99).contains(&year) {
            year += 1900;
        }
    }
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    c.time.resize(4, 0);
    let &[mut hour, minute, second, ms] = c.time.as_slice() else { return None };
    if let Some(offset) = c.meridiem {
        if hour > 12 { return None; }
        hour = hour % 12 + offset;
    }
    let in_range = (0..24).contains(&hour) && (0..60).contains(&minute) && (0..60).contains(&second) && (0..1000).contains(&ms);
    if !in_range && (hour != 24 || minute != 0 || second != 0 || ms != 0) {
        return None;
    }
    // years past this are out of a Date's range, and would not fit the arithmetic
    if year.abs() > 300_000 {
        return None;
    }
    let local = days_from_civil(year, month, day) * DAY + hour * 3600 + minute * 60 + second;
    let utc = match c.sign {
        Some(sign) => {
            let offset = c.hour.unwrap_or(0) * 3600 + c.minute.unwrap_or(0) * 60;
            if offset > i64::from(i32::MAX) / 2 {
                return None;
            }
            local - sign * offset
        }
        None => zone.utc_of(local),
    };
    let t = utc * 1000 + ms;
    (t.abs() <= 8_640_000_000_000_000).then_some(t as f64)
}

/// `/^\d{4}-\d\d-\d\d[T ][\d:.]{5,18}(Z|[+-]\d\d:?\d\d)?$/`
fn shaped(s: &[u16]) -> bool {
    let digit = |c: u16| (0x30..=0x39).contains(&c);
    let Some((date, rest)) = s.split_at_checked(11) else { return false };
    let form = date.iter().zip("dddd-dd-ddS".bytes()).all(|(&c, f)| match f {
        b'd' => digit(c),
        b'-' => c == u16::from(b'-'),
        _ => c == u16::from(b'T') || c == 0x20,
    });
    let body = rest.iter().take_while(|&&c| digit(c) || c == u16::from(b':') || c == u16::from(b'.')).count();
    let zone = rest.get(body..).unwrap_or_default();
    let offset = match zone {
        [] => true,
        [z] => *z == u16::from(b'Z'),
        [sign, a, b, tail @ ..] if (*sign == u16::from(b'+') || *sign == u16::from(b'-')) && digit(*a) && digit(*b) => {
            let tail = match tail {
                [c, t @ ..] if *c == u16::from(b':') => t,
                t => t,
            };
            matches!(tail, [c, d] if digit(*c) && digit(*d))
        }
        _ => false,
    };
    form && (5..=18).contains(&body) && offset
}

/// `Date.parse(s)` of whatever a file holds, including dates with words.
pub fn date_parse(s: &[u16]) -> Option<f64> {
    parse_date(s, Zone::here())
}

/// The instant of a time the bus accepts (`isTime`), in milliseconds.
pub fn instant(s: &[u16]) -> Option<f64> {
    if shaped(s) {
        parse_date(s, Zone::here())
    } else {
        None
    }
}

pub fn is_time(s: &[u16]) -> bool {
    instant(s).is_some()
}

/// The bus's `clock`: local time, with the date when it is not today. `None` is "??:??".
pub fn clock(ms: Option<f64>, secs: bool) -> Js {
    let Some(ms) = ms else { return text::j("??:??") };
    let zone = Zone::here();
    let t = zone.fields_at(ms);
    let today = zone.fields_at(now_ms());
    let mut hm = format!("{:02}:{:02}", t.hour, t.minute);
    if secs {
        hm = format!("{hm}:{:02}", t.second);
    }
    if (t.year, t.month, t.day) == (today.year, today.month, today.day) {
        return text::j(&hm);
    }
    text::j(&format!("{}-{:02}-{:02} {hm}", t.year, t.month, t.day))
}
