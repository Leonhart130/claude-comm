//! Has the session that writes a transcript already read a file? The proof is the file's text in a tool's answer, in a turn
//! that closed.

use crate::json::{self, Value};
use crate::text::{self, Js};
use crate::{files, js, paths, time, Fail};
use std::io::{Read, Seek, SeekFrom};

const READ_MAX: u64 = 1 << 24;

pub enum Seen {
    /// The stamp of the call that read it.
    At(f64),
    /// Cannot say, and why.
    Unknown(Js),
}

/// The one reader of "this row ends a turn" or begins one, as wake's.
pub type Verdict<'a> = dyn Fn(&Value) -> Result<Option<&'static str>, Fail> + 'a;

fn code(e: &std::io::Error) -> &'static str {
    e.raw_os_error().map_or("UNKNOWN", files::code_of)
}

/// A tool result's text: the string, or its parts' `text` end to end.
fn text_of(c: Option<&Value>) -> Result<Js, Fail> {
    Ok(match c {
        Some(Value::Str(s)) => s.clone(),
        Some(Value::Arr(a)) => {
            let mut out = Js::new();
            for y in a.0.iter() {
                let t = y.at("text").filter(|t| y.truthy() && t.truthy());
                if let Some(t) = t {
                    out.extend(js::shown(Some(t))?);
                }
            }
            out
        }
        _ => Js::new(),
    })
}

/// `s.replace(/^\d+\t/gm, "")`
fn unnumbered(s: &[u16]) -> Js {
    let mut out = Js::with_capacity(s.len());
    let mut start = true;
    let mut i = 0;
    while let Some(&c) = s.get(i) {
        if start {
            let n = s.get(i..).unwrap_or_default().iter().take_while(|&&c| (u16::from(b'0')..=u16::from(b'9')).contains(&c)).count();
            if n > 0 && s.get(i + n) == Some(&u16::from(b'\t')) {
                i += n + 1;
                start = false;
                continue;
            }
        }
        start = matches!(c, 0x0a | 0x0d | 0x2028 | 0x2029);
        out.push(c);
        i += 1;
    }
    out
}

/// `/^\s*(Stop hook feedback:|Base directory for this skill)/`
fn inside(s: &[u16]) -> bool {
    let rest = s.get(s.iter().take_while(|&&c| text::is_space(c)).count()..).unwrap_or_default();
    text::starts_with(rest, "Stop hook feedback:") || text::starts_with(rest, "Base directory for this skill")
}

fn is_text(v: Option<&Value>, word: &str) -> bool {
    v.and_then(Value::str).is_some_and(|s| text::eq(s, word))
}

/// What one read of the transcript's end learned.
struct Pass {
    at: Option<f64>,
    first: Option<f64>,
}

fn scan(lines: &[Js], cut: bool, base: &[u16], written: f64, holds: &dyn Fn(&[u16]) -> bool, verdict: &Verdict) -> Result<Pass, Fail> {
    // the calls that name the file, by id, and their stamps
    let mut asked: Vec<(Js, f64)> = Vec::new();
    let mut first = (!cut).then_some(0.0);
    let (mut at, mut held) = (None, None);
    for l in lines {
        if first.is_some() && held.is_none() && !js::includes(l, base) && !asked.iter().any(|(id, _)| js::includes(l, id)) {
            continue;
        }
        let Some(r) = json::parse(text::lossy(l).as_bytes()) else {
            held = None;
            continue;
        };
        if !r.truthy() {
            continue;
        }
        let t = match r.at("timestamp") {
            Some(stamp) => time::date_parse(&js::shown(Some(stamp))?).unwrap_or(f64::NAN),
            None => f64::NAN,
        };
        let sidechain = r.at("isSidechain").is_some_and(Value::truthy);
        let c = if sidechain { None } else { r.at("message").filter(|m| m.truthy()).and_then(|m| m.at("content")) };
        let parts = match c {
            Some(Value::Arr(a)) => Some(&a.0),
            _ => None,
        };
        if first.is_none() && !t.is_nan() {
            first = Some(t);
        }
        if held.is_some() && !sidechain {
            let v = verdict(&r)?;
            let kind = r.at("type");
            let result = parts.is_some_and(|p| p.iter().any(|x| x.truthy() && is_text(x.at("type"), "tool_result")));
            let begins = if is_text(kind, "system") {
                v == Some("busy")
            } else {
                is_text(kind, "user") && !result && !(r.at("isMeta").is_some_and(Value::truthy) && inside(&text_of(c)?))
            };
            if v == Some("idle") && is_text(kind, "system") {
                at = held.take();
            } else if v == Some("idle") || begins {
                held = None;
            }
        }
        for x in parts.into_iter().flatten() {
            if !x.truthy() {
                continue;
            }
            let id = x.at("id").and_then(Value::str);
            if let (true, true, Some(id)) = (is_text(r.at("type"), "assistant"), is_text(x.at("type"), "tool_use"), id) {
                let names = js::entries(x.at("input")).iter().any(|e| e.text.as_deref().is_some_and(|v| js::includes(v, base)));
                if t > written && names {
                    asked.retain(|(k, _)| k != id);
                    asked.push((id.clone(), t));
                }
                continue;
            }
            if !(is_text(r.at("type"), "user") && is_text(x.at("type"), "tool_result")) {
                continue;
            }
            let Some(for_) = x.at("tool_use_id").and_then(Value::str) else { continue };
            if let Some(i) = asked.iter().position(|(k, _)| k == for_) {
                if !x.at("is_error").is_some_and(Value::truthy) && holds(&text_of(x.at("content"))?) {
                    held = asked.get(i).map(|(_, t)| *t);
                }
                asked.retain(|(k, _)| k != for_);
            }
        }
    }
    Ok(Pass { at, first })
}

/// None: not read. `transcript` is what the registry gave.
pub fn already_read(transcript: &[u16], file: &[u16], verdict: &Verdict) -> Option<Seen> {
    let cannot = |why: &str| Some(Seen::Unknown(cat!["the file cannot be read (", why, ")"]));
    let m = match std::fs::metadata(files::os(file)) {
        Ok(m) => m,
        Err(e) => return cannot(code(&e)),
    };
    if m.len() > 65_536 {
        return Some(Seen::Unknown(text::j("the file is over 64 KB")));
    }
    let want = match std::fs::read(files::os(file)) {
        Ok(bytes) => text::trim(&text::from_bytes(&bytes)),
        Err(e) => return cannot(code(&e)),
    };
    let written = {
        use std::os::unix::fs::MetadataExt;
        time::mtime_ms(m.mtime(), m.mtime_nsec()).max(time::mtime_ms(m.ctime(), m.ctime_nsec()))
    };
    // an empty file: every answer "holds" it
    if want.is_empty() {
        return None;
    }
    let lost = |why: &[u16]| Some(Seen::Unknown(cat!["its transcript cannot be read (", why, ")"]));
    let size = match std::fs::metadata(files::os(transcript)) {
        Ok(m) => m.len(),
        Err(e) if code(&e) == "ENOENT" => return None,
        Err(e) => return lost(&text::j(code(&e))),
    };
    let base = paths::basename(file, "");
    let holds = |s: &[u16]| js::includes(s, &want) || js::includes(&unnumbered(s), &want);
    let mut open = match std::fs::File::open(files::os(transcript)) {
        Ok(f) => f,
        Err(e) => return lost(&text::j(code(&e))),
    };
    let mut n = 1u64 << 16;
    loop {
        let len = n.min(size).min(READ_MAX);
        let mut buf = vec![0; usize::try_from(len).unwrap_or_default()];
        let got = open.seek(SeekFrom::Start(size - len)).and_then(|_| {
            let mut filled = 0;
            while let Some(rest) = buf.get_mut(filled..).filter(|r| !r.is_empty()) {
                match open.read(rest)? {
                    0 => break,
                    k => filled += k,
                }
            }
            Ok(())
        });
        if let Err(e) = got {
            return lost(&text::j(code(&e)));
        }
        let all = text::from_bytes(&buf);
        let mut lines: Vec<Js> = text::split(&all, '\n').map(<[u16]>::to_vec).collect();
        if len < size && !lines.is_empty() {
            lines.remove(0); // no panic: it is not empty
        }
        let pass = match scan(&lines, len < size, &base, written, &holds, verdict) {
            Ok(pass) => pass,
            Err(f) => return lost(f.code.as_deref().map(text::j).as_ref().unwrap_or(&f.msg)),
        };
        // one line of text may be held by a line of a listing that names the file
        if let Some(at) = pass.at {
            return Some(if want.contains(&10) { Seen::At(at) } else { Seen::Unknown(text::j("the file holds a single line, which a listing may hold too")) });
        }
        if pass.first.is_some_and(|first| first <= written) {
            return None;
        }
        if len == READ_MAX {
            return Some(Seen::Unknown(cat!["the last ", READ_MAX >> 20, " MB of its transcript do not go back to when the file was written"]));
        }
        n *= 4;
    }
}
