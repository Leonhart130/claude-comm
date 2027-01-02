//! The sources of bin/watch.mjs, each a function that gives its causes or fails with a code: my mail, the letters, the
//! tasks file, the memory. The agents are in agents.rs, the plan's use in usage.rs.

use super::{Apply, Cause, Ledger, Pace, State};
use crate::json::{self, Value};
use crate::registry;
use crate::text::{self, Js};
use crate::{config, files, paths, team, time, Fail};
use std::collections::HashMap;
use std::io::Read;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::MetadataExt;

pub const DAY_MS: f64 = 86_400_000.0;

/// `flat(s, n)`: one line of at most `n` UTF-16 units.
pub fn flat(s: &[u16], n: usize) -> Js {
    let one = text::replace_runs(s, |c| c <= 0x1f || c == 0x7f, " ");
    let one = text::trim(&text::replace_runs(&one, text::is_space, " "));
    text::head(&one, n).to_vec()
}

/// `s.replace(/[^\w.@:/-]/g, "_")`, unit by unit.
pub fn safe(s: &[u16]) -> Js {
    let plain = |c: u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b"_.@:/-".contains(&b));
    s.iter().map(|&c| if plain(c) { c } else { u16::from(b'_') }).collect()
}

/// `Math.max(0, Math.round(ms / 60000))`
pub fn minutes(ms: f64) -> f64 {
    text::round(ms / 60_000.0).max(0.0)
}

/// A stat's `mtimeMs`.
pub fn mtime(m: &std::fs::Metadata) -> f64 {
    time::mtime_ms(m.mtime(), m.mtime_nsec())
}

/// The first part of `d` that is a link leading to nothing.
pub fn dead_link(d: &[u16]) -> Option<Js> {
    let mut p = if paths::is_absolute(d) { text::j("/") } else { Js::new() };
    for part in text::split(d, '/').filter(|s| !s.is_empty()) {
        p = paths::join(&[&p, part]);
        let l = files::lstat(&p)?;
        if l.file_type().is_symlink() && files::stat(&p).is_err_and(|e| e.code.as_deref() == Some("ENOENT")) {
            return Some(p);
        }
    }
    None
}

/// An entry of a folder: its name as text, and what the listing itself says it is.
pub struct Entry {
    pub name: Js,
    pub kind: Option<std::fs::FileType>,
}

impl Entry {
    pub fn is_file(&self) -> bool {
        self.kind.is_some_and(|k| k.is_file())
    }
}

/// `readdirSync(d, { withFileTypes: true })`, names in byte order.
pub fn read_dir(d: &[u16]) -> Result<Vec<Entry>, Fail> {
    let fail = |e: std::io::Error| files::failed(&e, "scandir", Some(d), None);
    let mut found = Vec::new();
    for e in std::fs::read_dir(files::os(d)).map_err(fail)? {
        let e = e.map_err(fail)?;
        found.push((e.file_name(), e.file_type().ok()));
    }
    found.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()));
    Ok(found.into_iter().map(|(n, kind)| Entry { name: files::name(&n), kind }).collect())
}

/// A folder's entries. A folder that is not there is empty; a link that leads to nothing is unreadable, not empty.
pub fn list_dir(d: &[u16]) -> Result<Vec<Entry>, Fail> {
    match read_dir(d) {
        Err(e) if e.code.as_deref() == Some("ENOENT") => match dead_link(d) {
            Some(link) => Err(Fail::coded(cat![link, " is a link that leads to nothing"], "ELINK")),
            None => Ok(Vec::new()),
        },
        other => other,
    }
}

/// Oldest first, the ties as they came.
fn by_since(mut list: Vec<Cause>) -> Vec<Cause> {
    list.sort_by(|a, b| a.since.unwrap_or(0.0).total_cmp(&b.since.unwrap_or(0.0)));
    list
}

/// `Date.parse(ts)` of what a message holds there, else the file's own time.
fn age_of(path: &[u16], ts: Option<&Value>) -> Result<f64, Fail> {
    if let Some(ts) = ts {
        let said = registry::string(Some(ts))?;
        if let Some(t) = time::date_parse(&said) {
            return Ok(t);
        }
    }
    files::stat(path).map(|m| mtime(&m))
}

/// Mail of mine, in my inbox, unread for `unreadMin`: one cause per mail.
pub fn mail(root: &[u16], me: &[u16], unread_min: f64, now: f64) -> Result<Vec<Cause>, Fail> {
    let dir = paths::join(&[root, &text::j(".comm"), &text::j("inbox"), me]);
    let mut out = Vec::new();
    for e in list_dir(&dir)? {
        if !e.is_file() || !text::ends_with(&e.name, ".json") {
            continue;
        }
        let path = paths::join(&[&dir, &e.name]);
        let m = match files::read(&path) {
            Ok(bytes) => json::parse(&bytes),
            // delivered in the meantime
            Err(err) if err.code.as_deref() == Some("ENOENT") => continue,
            // a file that cannot be read still waits
            Err(_) => None,
        };
        // `m && m.ts`: a message that is no object is its own time when it is `0`, `""` or `false`
        let ts = match &m {
            Some(v) if v.truthy() => v.at("ts"),
            other => other.as_ref(),
        };
        let at = match age_of(&path, ts) {
            Ok(at) => at,
            Err(err) if err.code.as_deref() == Some("ENOENT") => continue,
            Err(err) => return Err(err),
        };
        if now - at >= unread_min * 60_000.0 {
            let from = m.as_ref().and_then(|m| m.at("from")).and_then(Value::str).map_or_else(|| text::j("?"), |f| safe(f));
            out.push(Cause {
                kind: "MAIL",
                key: Some(cat!["mail|", e.name]),
                short: Some(cat!["from ", from]),
                thing: cat!["mail from ", from, " unread ", minutes(now - at), " min: .comm/inbox/", me, "/", safe(&e.name)],
                since: Some(at),
                ..Cause::default()
            });
        }
    }
    Ok(by_since(out))
}

// ── letters ───────────────────────────────────────────────────────────────────────────────────────────────────────

const HEADER_BYTES: u64 = 4096;
const REPLIES_READ: usize = 200;

/// `/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/`: the header between the two fences.
fn front_matter(s: &[u16]) -> Option<&[u16]> {
    let (dashes, cr, lf) = (u16::from(b'-'), 13u16, 10u16);
    let fence = |at: usize| s.get(at..at + 3).is_some_and(|f| f.iter().all(|&c| c == dashes));
    let newline = |at: usize| match (s.get(at), s.get(at + 1)) {
        (Some(&c), Some(&d)) if c == cr && d == lf => Some(at + 2),
        (Some(&c), _) if c == lf => Some(at + 1),
        _ => None,
    };
    if !fence(0) {
        return None;
    }
    let from = newline(3)?;
    let closes = |at: usize| newline(at).is_some_and(|next| fence(next) && (next + 3 == s.len() || newline(next + 3).is_some()));
    let to = (from..s.len()).find(|&at| closes(at))?;
    s.get(from..to)
}

fn blank(c: u16) -> bool {
    c == 0x20 || c == 9
}

/// The names its `Answers:` lines give.
pub fn answers_of(text_of_file: &[u16]) -> Vec<Js> {
    let mut out = Vec::new();
    let Some(header) = front_matter(text_of_file) else { return out };
    let stars = text::j("**");
    let key = text::j("Answers:");
    for line in header.split(|&c| matches!(c, 10 | 13 | 0x2028 | 0x2029)) {
        let line = line.strip_prefix(stars.as_slice()).unwrap_or(line);
        let Some(rest) = line.strip_prefix(key.as_slice()) else { continue };
        let rest = match rest.strip_prefix(stars.as_slice()) {
            Some(after) if !after.is_empty() => after,
            _ => rest,
        };
        let from = rest.iter().position(|&c| !blank(c)).unwrap_or(rest.len());
        let to = rest.iter().rposition(|&c| !blank(c)).map_or(from, |i| i + 1);
        let said = rest.get(from..to).unwrap_or_default();
        for name in said.split(|&c| c == u16::from(b',') || text::is_space(c)).filter(|n| !n.is_empty()) {
            let tick = u16::from(b'`');
            let name = name.strip_prefix(&[tick]).unwrap_or(name);
            out.push(name.strip_suffix(&[tick]).unwrap_or(name).to_vec());
        }
    }
    out
}

fn named_in_header(path: &[u16]) -> Vec<Js> {
    let mut bytes = Vec::new();
    let read = std::fs::File::open(files::os(path)).and_then(|f| f.take(HEADER_BYTES).read_to_end(&mut bytes));
    match read {
        Ok(_) => answers_of(&text::from_bytes(&bytes)),
        Err(_) => Vec::new(),
    }
}

struct Reply {
    path: Js,
    at: f64,
    names: Option<Vec<Js>>,
}

/// The files of the other direction beside `dir` ("in" and "out"), oldest first.
fn replies_to(dir: &[u16]) -> Vec<Reply> {
    let here = paths::basename(dir, "");
    let other = if text::eq(&here, "in") {
        "out"
    } else if text::eq(&here, "out") {
        "in"
    } else {
        return Vec::new();
    };
    let beside = paths::join(&[&paths::dirname(dir), &text::j(other)]);
    let mut out = Vec::new();
    for n in files::list(&beside).unwrap_or_default() {
        if n.first() == Some(&u16::from(b'.')) {
            continue;
        }
        let path = paths::join(&[&beside, &n]);
        if let Ok(m) = files::stat(&path) {
            if m.is_file() {
                out.push(Reply { path, at: mtime(&m), names: None });
            }
        }
    }
    out.sort_by(|a, b| a.at.total_cmp(&b.at));
    out
}

fn answered(replies: &mut [Reply], name: &[u16], since: f64) -> bool {
    replies.iter_mut().filter(|r| r.at > since).take(REPLIES_READ).any(|r| {
        let path = &r.path;
        r.names.get_or_insert_with(|| named_in_header(path)).iter().any(|n| n == name)
    })
}

/// `isAbsolute(f) ? f : resolve(root, f)`
fn folder_of(root: &[u16], f: &[u16]) -> Js {
    if paths::is_absolute(f) {
        f.to_vec()
    } else {
        config::placed(&[root, f])
    }
}

/// The letters of the leader: each file older than `unreadMin`, said never again.
pub fn letters(root: &[u16], folders: &[&Js], unread_min: f64, st: &mut State, now: f64, ledger: &mut Ledger) -> Vec<Cause> {
    let mut out = Vec::new();
    for f in folders {
        let dir = folder_of(root, f);
        let source = cat!["letters ", *f];
        let got = ledger.item("letters", &source, |ledger| {
            // a folder that is not there is unreadable here, not empty
            let entries = read_dir(&dir)?;
            let floor = match st.floor(&dir) {
                Some(floor) if floor <= now => floor,
                _ => st.set_floor(&dir, now - DAY_MS),
            };
            let mut replies: Option<Vec<Reply>> = None;
            let mut got = Vec::new();
            for e in &entries {
                if e.name.first() == Some(&u16::from(b'.')) {
                    continue;
                }
                let p = paths::join(&[&dir, &e.name]);
                let item = cat!["letter ", p];
                let mut one = ledger.item("letters", &item, |_| {
                    let s = match std::fs::metadata(files::os(&p)) {
                        Ok(s) => s,
                        Err(err) => {
                            let fail = files::failed(&err, "stat", Some(&p), None);
                            if fail.code.as_deref() != Some("ENOENT") {
                                return Err(fail);
                            }
                            if e.kind.is_some_and(|k| k.is_symlink()) {
                                return Err(Fail::coded(cat![p, " is a link that leads to nothing"], "ELINK"));
                            }
                            return Ok(Vec::new());
                        }
                    };
                    let at = mtime(&s);
                    if !s.is_file() || at < floor || now - at < unread_min * 60_000.0 {
                        return Ok(Vec::new());
                    }
                    let key = cat!["letter|", p, "|", at.floor()];
                    if st.said(&key).is_none() && answered(replies.get_or_insert_with(|| replies_to(&dir)), &e.name, at) {
                        return Ok(Vec::new());
                    }
                    let thing = cat!["letter ", safe(&e.name), " unread ", minutes(now - at), " min: ", safe(f), "/", safe(&e.name)];
                    Ok(vec![Cause { kind: "LETTER", pace: Pace::Never, key: Some(key), short: Some(safe(&e.name)), thing, since: Some(at), ..Cause::default() }])
                });
                got.append(&mut one);
            }
            Ok(got)
        });
        out.extend(got);
    }
    by_since(out)
}

// ── the tasks file ────────────────────────────────────────────────────────────────────────────────────────────────

/// `\d{4}-\d{2}-\d{2} \d{2}:\d{2}` at the start of `s`.
fn stamp_at(s: &[u16]) -> bool {
    let shape = b"dddd-dd-dd dd:dd";
    s.len() >= shape.len() && s.iter().zip(shape).all(|(&c, &f)| if f == b'd' { (0x30..=0x39).contains(&c) } else { c == u16::from(f) })
}

/// How many such stamps a line holds, none sharing a unit with another.
fn stamps(line: &[u16]) -> usize {
    let (mut at, mut count) = (0, 0);
    while let Some(rest) = line.get(at..).filter(|r| !r.is_empty()) {
        if stamp_at(rest) {
            count += 1;
            at += 16;
        } else {
            at += 1;
        }
    }
    count
}

fn num(s: &[u16], from: usize, to: usize) -> i64 {
    s.get(from..to).unwrap_or_default().iter().fold(0, |n, &c| n * 10 + i64::from(c.saturating_sub(0x30)))
}

/// `new Date(y, m - 1, d, H, M)` when it is the date it was written as, its instant in ms.
fn local_instant(s: &[u16]) -> Option<f64> {
    let (year, month, day) = (num(s, 0, 4), num(s, 5, 7), num(s, 8, 10));
    let (hour, minute) = (num(s, 11, 13), num(s, 14, 16));
    // years under 100 mean 1900 and more to `Date`, so they are never the year written
    if year < 100 || !(1..=12).contains(&month) || !(1..=31).contains(&day) || hour > 23 || minute > 59 {
        return None;
    }
    let zone = time::Zone::here();
    let utc = zone.utc_of(time::days_from_civil(year, month, day) * 86_400 + hour * 3600 + minute * 60);
    let back = zone.fields_at(utc as f64 * 1000.0);
    ((back.year, back.month, back.day, back.hour, back.minute) == (year, month, day, hour, minute)).then_some(utc as f64 * 1000.0)
}

struct Due {
    at: f64,
    stamp: Js,
    task: Js,
    source: Js,
    n: usize,
}

/// The dated tasks file. A row of another form is named by its line.
pub fn tasks(root: &[u16], file: &[u16], now: f64) -> Result<Vec<Cause>, Fail> {
    let content = files::read_text(&config::resolve(&[root, file])?)?;
    let (mut due, mut bad) = (Vec::new(), Vec::new());
    for (i, raw) in text::split(&content, '\n').enumerate() {
        let line = raw.strip_suffix(&[13]).unwrap_or(raw);
        let n = i + 1;
        let trimmed = text::trim(line);
        if trimmed.is_empty() || trimmed.first() == Some(&u16::from(b'#')) {
            continue;
        }
        let f: Vec<&[u16]> = text::split(line, '\t').collect();
        // a good row may name another date: stuck only past three fields
        if stamps(line) > 1 && f.len() > 3 {
            bad.push((n, line.to_vec(), text::j("two tasks stuck on one line")));
            continue;
        }
        let stamp = f.first().copied().unwrap_or_default();
        if stamp.len() != 16 || !stamp_at(stamp) {
            bad.push((n, line.to_vec(), text::j("it does not start with YYYY-MM-DD HH:MM<tab>")));
            continue;
        }
        let Some(at) = local_instant(stamp) else {
            bad.push((n, line.to_vec(), cat![stamp, " is not a real date and hour"]));
            continue;
        };
        let (Some(task), Some(source), 3) = (f.get(1), f.get(2), f.len()) else {
            bad.push((n, line.to_vec(), text::j("it is not date<tab>task<tab>source")));
            continue;
        };
        if text::trim(task).is_empty() {
            bad.push((n, line.to_vec(), text::j("it is not date<tab>task<tab>source")));
            continue;
        }
        if at <= now {
            due.push(Due { at, stamp: stamp.to_vec(), task: task.to_vec(), source: source.to_vec(), n });
        }
    }
    due.sort_by(|a, b| a.at.total_cmp(&b.at));
    let mut out: Vec<Cause> = due
        .into_iter()
        .map(|d| {
            let from = flat(&d.source, 100);
            let from = if from.is_empty() { text::j("no source") } else { from };
            Cause {
                kind: "TASK",
                key: Some(cat!["task|", d.stamp, "|", d.task]),
                short: Some(flat(&d.task, 40)),
                thing: cat![flat(&d.task, 200), " (", from, "), line ", d.n, " of ", file],
                since: Some(d.at),
                ..Cause::default()
            }
        })
        .collect();
    out.extend(bad.into_iter().map(|(n, line, why)| Cause {
        kind: "TASKS FILE",
        key: Some(cat!["badrow|", n, "|", line]),
        short: Some(cat!["line ", n]),
        thing: cat![file, " line ", n, ": ", why, ": ", json::quote(&flat(&line, 80))],
        ..Cause::default()
    }));
    Ok(out)
}

// ── memory ────────────────────────────────────────────────────────────────────────────────────────────────────────

pub fn memory(floor: f64) -> Result<Vec<Cause>, Fail> {
    let Some(mb) = team::available_mb() else {
        let code = files::read(&text::j("/proc/meminfo")).err().and_then(|e| e.code).unwrap_or_else(|| "EMEMINFO".into());
        return Err(Fail::coded(text::j("/proc/meminfo gives no MemAvailable"), &code));
    };
    if mb >= floor {
        return Ok(Vec::new());
    }
    let thing = cat![mb, " MB available on this machine, the floor is ", floor, " MB"];
    Ok(vec![Cause { kind: "MEMORY", key: Some(text::j("memory")), short: Some(text::j("memory")), thing, apply: Apply::Nothing, ..Cause::default() }])
}

/// The keys of the sources that failed lately enough that this launch counts them as failed once.
pub fn failed_lately(st: &State, t0: f64, repeat_ms: f64) -> HashMap<Js, u32> {
    let mut fails = HashMap::new();
    for (k, e) in &st.said {
        let mut parts = k.split(|&c| c == u16::from(b'|'));
        let (first, name, more) = (parts.next(), parts.next(), parts.next());
        let fault = first.is_some_and(|f| text::eq(f, "fault")) && more.is_some();
        if let (true, Some(name)) = (fault && e.at <= t0 && t0 - e.at < repeat_ms, name.filter(|n| !n.is_empty())) {
            fails.insert(name.to_vec(), 1); // no panic: a map's insert takes a key, not a place
        }
    }
    fails
}
