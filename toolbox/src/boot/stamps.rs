//! The stamps scanner (the row `stamps`, `--stamps`): a stamp typed in a minute that had not begun when its file was
//! written. The Node tool's expressions are written by hand, on UTF-16 units.

use super::run::{self, Opts};
use super::util::*;
use crate::text::{self, Js};
use crate::{files, paths};
use std::time::Duration;

pub struct Late {
    pub file: Js,
    pub line: usize,
    pub said: Js,
    pub ymd: Js,
    /// the form of the date the line itself carries before the stamp
    pub kind: Option<&'static str>,
    pub mtime: f64,
    pub bound: bool,
    pub ahead: f64,
    pub gating: bool,
}

#[derive(Default)]
pub struct Scan {
    pub files: usize,
    pub stamps: usize,
    pub late: Vec<Late>,
    /// (path, why)
    pub unreadable: Vec<(Js, Js)>,
    pub commit_unread: Vec<Js>,
    pub no_exchange: bool,
    pub no_status: bool,
}

/// The day this guard came: an exchange file written before it never gates.
pub fn since() -> f64 {
    local_ms(2026, 11, 9, 0, 0)
}

pub fn since_md() -> Js {
    let f = fields(since());
    text::j(&format!("{:02}-{:02}", f.month, f.day))
}

#[derive(Clone, Copy)]
struct Date {
    at: usize,
    y: i64,
    mo: i64,
    d: i64,
    kind: &'static str,
}

/// `[\w:./]`
fn before_at(c: u16) -> bool {
    word(c) || c == u16::from(b':') || c == u16::from(b'.') || c == u16::from(b'/')
}

/// `[\w:.\-/]`
fn before_date(c: u16) -> bool {
    before_at(c) || c == u16::from(b'-')
}

fn free_before(s: &[u16], i: usize, class: fn(u16) -> bool) -> bool {
    i == 0 || !s.get(i - 1).is_some_and(|&c| class(c))
}

/// `new Date(y, mo - 1, d)` reads back as written.
fn valid_day(y: i64, mo: i64, d: i64) -> bool {
    if y < 100 || !(1..=12).contains(&mo) || d < 1 {
        return false;
    }
    let days = match mo {
        4 | 6 | 9 | 11 => 30,
        2 if (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 => 29,
        2 => 28,
        _ => 31,
    };
    d <= days
}

fn quoted(s: &[u16]) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    let mut i = 0;
    while let Some(&c) = s.get(i) {
        if c == u16::from(b'`') || c == u16::from(b'"') {
            if let Some(n) = s.get(i + 1..).unwrap_or_default().iter().position(|&x| x == c) {
                out.push((i, i + n + 2));
                i += n + 2;
                continue;
            }
        }
        i += 1;
    }
    out
}

/// `\d{n}` at `i`: the value and the place after.
fn exactly(s: &[u16], i: usize, n: usize) -> Option<(i64, usize)> {
    let part = s.get(i..i + n)?;
    part.iter().all(|&c| digit(c)).then(|| (number_of(part), i + n))
}

/// `STAMP_FULL`: (year, month, day, end)
fn full_at(s: &[u16], i: usize) -> Option<(i64, i64, i64, usize)> {
    if !free_before(s, i, before_date) {
        return None;
    }
    let (y, i) = exactly(s, i, 4)?;
    let (mo, i) = exactly(s, is(s, i, '-').then(|| i + 1)?, 2)?;
    let (d, i) = exactly(s, is(s, i, '-').then(|| i + 1)?, 2)?;
    (!s.get(i).is_some_and(|&c| before_date(c))).then_some((y, mo, d, i))
}

/// `STAMP_DMY`: `\d{1,2}/\d{1,2}/\d{4}`: (day, month, year, end)
fn dmy_at(s: &[u16], i: usize) -> Option<(i64, i64, i64, usize)> {
    if !free_before(s, i, before_date) {
        return None;
    }
    let one_or_two = |i: usize| exactly(s, i, 2).filter(|&(_, e)| is(s, e, '/')).or_else(|| exactly(s, i, 1).filter(|&(_, e)| is(s, e, '/')));
    let (d, i) = one_or_two(i)?;
    let (mo, i) = one_or_two(i + 1)?;
    let (y, i) = exactly(s, i + 1, 4)?;
    (!s.get(i).is_some_and(|&c| before_date(c))).then_some((d, mo, y, i))
}

/// `STAMP_SHORT`: `\d{2}-\d{2}`, not followed by `[\w:/]`, `-\d` or `.\d`: (month, day, end)
fn short_at(s: &[u16], i: usize) -> Option<(i64, i64, usize)> {
    if !free_before(s, i, before_date) {
        return None;
    }
    let (mo, i) = exactly(s, i, 2)?;
    let (d, i) = exactly(s, is(s, i, '-').then(|| i + 1)?, 2)?;
    let next_digit = s.get(i + 1).is_some_and(|&c| digit(c));
    let follows = s.get(i).is_some_and(|&c| word(c) || c == u16::from(b':') || c == u16::from(b'/'));
    let more = (is(s, i, '-') || is(s, i, '.')) && next_digit;
    (!follows && !more).then_some((mo, d, i))
}

/// `STAMP_AT`: (hour, the two characters of the minute, said, end)
fn stamp_at(s: &[u16], i: usize) -> Option<(i64, i64, Js, usize)> {
    if !free_before(s, i, before_at) {
        return None;
    }
    let hour = |n: usize| exactly(s, i, n).filter(|&(_, e)| is(s, e, 'h'));
    let (h, e) = hour(2).or_else(|| hour(1))?;
    let m = e + 1;
    let tens = s.get(m).copied().filter(|&c| (0x30..=0x35).contains(&c))?;
    let ones = s.get(m + 1).copied().filter(|&c| digit(c) || c == u16::from(b'x'))?;
    let end = m + 2;
    if s.get(end).is_some_and(|&c| word(c)) {
        return None;
    }
    let tens = i64::from(tens - 0x30);
    let minute = if ones == u16::from(b'x') { tens * 10 } else { tens * 10 + i64::from(ones - 0x30) };
    Some((h, minute, s.get(i..end).unwrap_or_default().to_vec(), end))
}

/// `matchAll` with one of the hand-written matchers: each match's place and what it read.
fn all<T>(s: &[u16], at: impl Fn(&[u16], usize) -> Option<(T, usize)>) -> Vec<(usize, T)> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < s.len() {
        match at(s, i) {
            Some((found, end)) => {
                out.push((i, found));
                i = end.max(i + 1);
            }
            None => i += 1,
        }
    }
    out
}

/// `STAMP_LINE`: a heading, a bold lead or an italic byline.
fn read_line(l: &[u16]) -> bool {
    let hashes = l.iter().take_while(|&&c| c == u16::from(b'#')).count();
    if (1..=6).contains(&hashes) && is(l, hashes, ' ') {
        return true;
    }
    if !is(l, 0, '*') {
        return false;
    }
    match l.get(1) {
        Some(&c) if c == u16::from(b'*') => true,
        Some(&c) => !text::is_space(c),
        None => false,
    }
}

struct Stamp {
    said: Js,
    instant: f64,
    kind: Option<&'static str>,
}

fn stamps_of_line(line: &[u16], at: f64, carry: &mut Option<Date>) -> Vec<Stamp> {
    let m = fields(at);
    let q = quoted(line);
    let in_q = |i: usize| q.iter().any(|&(a, b)| i >= a && i < b);
    let mut dates: Vec<Date> = Vec::new();
    for (i, (y, mo, d)) in all(line, |s, i| full_at(s, i).map(|(y, mo, d, e)| ((y, mo, d), e))) {
        if !in_q(i) && valid_day(y, mo, d) {
            dates.push(Date { at: i, y, mo, d, kind: "full" });
        }
    }
    for (i, (d, mo, y)) in all(line, |s, i| dmy_at(s, i).map(|(d, mo, y, e)| ((d, mo, y), e))) {
        if !in_q(i) && valid_day(y, mo, d) {
            dates.push(Date { at: i, y, mo, d, kind: "dmy" });
        }
    }
    for (i, (mo, d)) in all(line, |s, i| short_at(s, i).map(|(mo, d, e)| ((mo, d), e))) {
        // a real month and day, a leap day read as one
        if in_q(i) || (!valid_day(2024, mo, d) && !(mo == 2 && d == 29)) {
            continue;
        }
        let mut y = m.year;
        let t = local_ms(y, mo - 1, d, 0, 0);
        if t > at + 180.0 * 864e5 {
            y -= 1;
        } else if t < at - 180.0 * 864e5 {
            y += 1;
        }
        dates.push(Date { at: i, y, mo, d, kind: "short" });
    }
    dates.sort_by_key(|d| d.at);
    let mut out = Vec::new();
    for (i, (h, mm, said)) in all(line, |s, i| stamp_at(s, i).map(|(h, mm, said, e)| ((h, mm, said), e))) {
        if h > 23 || mm > 59 || in_q(i) {
            continue;
        }
        let before = dates.iter().filter(|d| d.at < i).next_back().copied();
        let dt = before.or(*carry);
        let mut instant = match dt {
            Some(d) => local_ms(d.y, d.mo - 1, d.d, h, mm),
            None => local_ms(m.year, m.month - 1, m.day, h, mm),
        };
        if dt.is_none() && instant > at + 12.0 * 36e5 {
            instant = local_ms(m.year, m.month - 1, m.day - 1, h, mm);
        }
        out.push(Stamp { said, instant, kind: before.map(|d| d.kind) });
    }
    if let Some(l) = dates.last() {
        *carry = Some(*l);
    }
    out
}

/// Is there a `.git` in `d` or above it? A folder that cannot be looked into is not "there is none".
fn dot_git_from(d: &[u16]) -> bool {
    let mut d = d.to_vec();
    loop {
        match std::fs::symlink_metadata(files::os(&join(&d, &text::j(".git")))) {
            Ok(_) => return true,
            Err(e) => {
                let code = e.raw_os_error().map_or("", files::code_of);
                if code != "ENOENT" && code != "ENOTDIR" {
                    return true;
                }
            }
        }
        let up = paths::dirname(&d);
        if up == d {
            return false;
        }
        d = up;
    }
}

/// `parseInt(s, 10)`
fn parse_int(s: &[u16]) -> f64 {
    let s = s.iter().position(|&c| !text::is_space(c)).and_then(|i| s.get(i..)).unwrap_or_default();
    let (sign, s) = match s.first() {
        Some(&c) if c == u16::from(b'-') => (-1.0, s.get(1..).unwrap_or_default()),
        Some(&c) if c == u16::from(b'+') => (1.0, s.get(1..).unwrap_or_default()),
        _ => (1.0, s),
    };
    let (d, _) = digits(s, 0);
    if d.is_empty() {
        f64::NAN
    } else {
        sign * text::to_number(d)
    }
}

/// STATUS.md's last commit time when the working copy IS that commit and it is older than the mtime.
fn commit_bound(root: &[u16], mtime: f64, unread: &mut Vec<Js>) -> Option<f64> {
    let git = |args: &[&str]| {
        let mut c = std::process::Command::new("git");
        c.args(args).current_dir(files::os(root)).env("LC_ALL", "C");
        run::run(c, Opts { limit: Duration::from_millis(3000), kill: run::Kill::Term, max: run::MAX, stderr: true })
    };
    let log = git(&["log", "-1", "--format=%ct", "--", "STATUS.md"]);
    let said = text::lossy(&log.stderr()).to_ascii_lowercase();
    let nothing = said.contains("does not have any commits yet") || (said.contains("not a git repository") && !dot_git_from(root));
    // `status` is None for a call with no answer
    let status = log.status.filter(|_| log.error.is_none() || log.status.is_some());
    if status != Some(0) && (status.is_none() || !nothing) {
        unread.push(match status {
            None => cat!["git log did not answer", log.error.map_or_else(String::new, |c| format!(" ({c})"))],
            Some(n) => cat!["git log exit ", n],
        });
    }
    let t = if status == Some(0) { parse_int(&log.stdout()) * 1000.0 } else { f64::NAN };
    if !(t > 0.0) || t >= mtime {
        return None;
    }
    let d = git(&["-c", "diff.autoRefreshIndex=false", "diff", "--quiet", "HEAD", "--", "STATUS.md"]);
    if d.status != Some(0) && d.status != Some(1) {
        unread.push(match d.status {
            None => text::j("git diff did not answer"),
            Some(n) => cat!["git diff exit ", n],
        });
    }
    (d.status == Some(0)).then_some(t)
}

/// `/^(?:frozen.*|trees|\.git|node_modules|in|out)$/`
fn skipped(name: &[u16]) -> bool {
    let frozen = text::starts_with(name, "frozen") && !name.iter().any(|&c| is_end(c));
    frozen || ["trees", ".git", "node_modules", "in", "out"].iter().any(|n| text::eq(name, n))
}

/// `/^(?:DISPOSITION|BRIEF|RESULT).*\.md$/`
fn read_name(name: &[u16]) -> bool {
    ["DISPOSITION", "BRIEF", "RESULT"].iter().any(|p| text::starts_with(name, p) && name.len() >= p.len() + 3) && text::ends_with(name, ".md") && !name.iter().any(|&c| is_end(c))
}

/// Walk exchange/ and read STATUS.md. Never throws: what could not be read is listed.
pub fn scan(root: &[u16]) -> Scan {
    let mut res = Scan::default();
    let mut found: Vec<(Js, bool)> = Vec::new();
    let exchange = under(root, &["exchange"]);
    let note = |res: &mut Scan, p: &[u16], why: Js| {
        let short = below(p, root);
        res.unreadable.push((if short.is_empty() { p.to_vec() } else { short }, why));
    };
    // depth first, each folder's entries in their order
    let mut todo: Vec<(Js, usize, bool)> = vec![(exchange.clone(), 0, true)];
    while let Some((p, depth, dir)) = todo.pop() {
        if !dir {
            found.push((p, false));
            continue;
        }
        if depth > 12 {
            note(&mut res, &p, text::j("deeper than 12 levels"));
            continue;
        }
        let listed = match typed_entries(&p) {
            Ok(l) => l,
            Err(e) => {
                if p == exchange && e == "ENOENT" {
                    res.no_exchange = true;
                } else {
                    note(&mut res, &p, text::j(e));
                }
                continue;
            }
        };
        for (name, kind) in listed.into_iter().rev() {
            let q = join(&p, &name);
            if kind == Kind::Dir {
                if !skipped(&name) {
                    todo.push((q, depth + 1, true));
                }
            } else if kind == Kind::File && read_name(&name) {
                todo.push((q, depth, false));
            }
        }
    }
    found.push((under(root, &["STATUS.md"]), true));
    let gate_from = since();
    for (p, always) in found {
        let read = files::stat(&p).and_then(|st| read_doc(&p).map(|t| (st, text::from_bytes(&t))));
        let (st, txt) = match read {
            Ok(x) => x,
            Err(e) => {
                if always && e.code.as_deref() == Some("ENOENT") {
                    res.no_status = true;
                } else {
                    note(&mut res, &p, text::j(code(&e)));
                }
                continue;
            }
        };
        res.files += 1;
        let mtime = mtime_of(&st);
        let bound = if always { commit_bound(root, mtime, &mut res.commit_unread) } else { None };
        let at = bound.unwrap_or(mtime);
        let mut carry = None;
        for (i, l) in lines(&txt).enumerate() {
            if !read_line(l) {
                continue;
            }
            for s in stamps_of_line(l, at, &mut carry) {
                res.stamps += 1;
                if s.instant > at {
                    res.late.push(Late {
                        file: below(&p, root),
                        line: i + 1,
                        said: s.said,
                        ymd: ymd(s.instant),
                        kind: s.kind,
                        mtime: at,
                        bound: bound.is_some(),
                        ahead: s.instant - at,
                        gating: always || mtime >= gate_from,
                    });
                }
            }
        }
    }
    res
}

#[derive(Clone, Copy, PartialEq)]
pub enum Kind {
    Dir,
    File,
    Link,
    Other,
}

/// `readdirSync(d, { withFileTypes: true })`: names in byte order, each with its own kind (a link is a link).
pub fn typed_entries(p: &[u16]) -> Result<Vec<(Js, Kind)>, &'static str> {
    let code = |e: std::io::Error| e.raw_os_error().map_or("UNKNOWN", files::code_of);
    let mut found = Vec::new();
    for e in std::fs::read_dir(files::os(p)).map_err(code)? {
        let e = e.map_err(code)?;
        let kind = match e.file_type() {
            Ok(t) if t.is_dir() => Kind::Dir,
            Ok(t) if t.is_file() => Kind::File,
            Ok(t) if t.is_symlink() => Kind::Link,
            _ => Kind::Other,
        };
        found.push((e.file_name(), kind));
    }
    found.sort_by(|a, b| std::os::unix::ffi::OsStrExt::as_bytes(a.0.as_os_str()).cmp(std::os::unix::ffi::OsStrExt::as_bytes(b.0.as_os_str())));
    Ok(found.into_iter().map(|(n, k)| (files::name(&n), k)).collect())
}

impl super::Boot {
    // ── 5b''. stamps typed ahead of the minute they were written in ─────────────────────────────────────────────────

    pub fn stamps_row(&mut self) {
        let r = scan(&self.root);
        let mut gate: Vec<&Late> = r.late.iter().filter(|x| x.gating).collect();
        // the latest file first, then the names
        let first = |a: &&Late, b: &&Late| b.mtime.total_cmp(&a.mtime).then_with(|| a.file.cmp(&b.file));
        gate.sort_by(first);
        let old = r.late.len() - gate.len();
        let mut says = Js::new();
        let mut causes: Vec<&str> = Vec::new();
        let hhmm = |ms: f64| {
            let f = fields(ms);
            text::j(&format!("{:02}h{:02}", f.hour, f.minute))
        };
        if let Some(x) = gate.first() {
            // the correction in the SAME form as the stamp's own date
            let day = ymd(x.mtime);
            let (form, fix) = match x.kind {
                Some("full") => ("%F %Hh%M", cat![&day, " ", hhmm(x.mtime)]),
                Some("short") => ("%m-%d %Hh%M", cat![day.get(5..).unwrap_or_default(), " ", hhmm(x.mtime)]),
                Some("dmy") => {
                    let parts: Vec<&[u16]> = text::split(&day, '-').collect();
                    let turned: Vec<Js> = parts.iter().rev().map(|p| p.to_vec()).collect();
                    ("%d/%m/%Y %Hh%M", cat![join_all(&turned, "/"), " ", hhmm(x.mtime)])
                }
                _ => ("%Hh%M", hhmm(x.mtime)),
            };
            let zone = std::env::var_os("TZ").map_or_else(Js::new, |tz| {
                let tz = files::name(&tz);
                cat![", TZ=", if tz.is_empty() { text::j("\"\"") } else { tz }]
            });
            says = cat![
                &x.file,
                ":",
                x.line,
                " says ",
                &x.ymd,
                " ",
                &x.said,
                ", the file was written ",
                &day,
                " ",
                hhmmss(x.mtime),
                " (",
                if x.bound { "its last commit's time" } else { "its mtime" },
                ", local time",
                zone,
                "): that minute had not begun - type a stamp from $(date '+",
                form,
                "') in the command that writes the file; correct this one to ",
                fix,
                " and say it was corrected, quoting the old stamp in backquotes"
            ];
            if gate.len() > 1 {
                let mut names: Vec<Js> = Vec::new();
                for y in gate.iter().skip(1) {
                    if !names.contains(&y.file) {
                        names.push(y.file.clone());
                    }
                }
                names.truncate(3);
                says = cat![says, " (+", gate.len() - 1, " more: ", join_all(&names, ", "), ")"];
            }
            causes.push("stamps:late");
        }
        let sep = |says: &Js| if says.is_empty() { "" } else { "; " };
        if let Some((path, why)) = r.unreadable.first() {
            says = cat![&says, sep(&says), r.unreadable.len(), " path(s) could not be read (", path, ": ", why, ") - a stamp there CANNOT BE SEEN"];
            causes.push("stamps:unreadable");
        }
        // the commit's side of STATUS.md was not read: a stamp ahead of its time, but not of the mtime, would be green
        if let Some(first) = r.commit_unread.first() {
            let what = if text::starts_with(first, "git log") { "STATUS.md's last commit time" } else { "whether STATUS.md IS its last commit" };
            says = cat![&says, sep(&says), what, " was NOT read (", first, ") - a stamp ahead of its last commit's time but not of the file's mtime CANNOT BE SEEN"];
            causes.push("stamps:commit-unread");
        }
        if says.is_empty() {
            says = cat![
                if r.no_exchange { "no exchange/ here - " } else { "" },
                if r.no_status { "no STATUS.md - " } else { "" },
                "read ",
                r.files,
                " file(s), ",
                r.stamps,
                " stamp(s), none ",
                if old > 0 { "gating" } else { "ahead" }
            ];
        }
        if old > 0 {
            says = cat![says, " (", old, " older than ", since_md(), " not gating)"];
        }
        let level = if causes.is_empty() { super::OK } else { super::WARN };
        self.row("stamps", level, says, &causes);
    }
}
