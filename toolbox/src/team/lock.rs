//! One launch at a time: the lock of bin/team.mjs (`takeLock`, `lockFault`, `heldBy`), for the tools that open sessions.
//! Files are made by an exclusive create and filled after; a lock whose holder is gone is no lock.
//!
//! NAMED DIFFERENCE, the close: Node asks `closeSync` for its result, and an error there (EIO) refuses and removes the file.
//! std gives no result for a close, and this crate takes no `unsafe` and no `extern`: the lock is held and the tool goes on.
//! It could matter only where a write's failure is first told at the close (a network or FUSE folder): a lock file left
//! short is no holder after 5 s, and a second launch could then take it while the first still works.

use crate::json::{self, Value};
use crate::registry::{self, object};
use crate::text::{self, Js};
use crate::{files, paths, time, Fail};
use std::io::{Read, Write};
use std::os::unix::fs::MetadataExt;
use std::time::Duration;

/// `n` characters of base 36, as `Math.random().toString(36)` gives: a name nobody else makes.
fn random(n: usize) -> Js {
    let mut bytes = vec![0u8; n];
    let read = std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut bytes));
    let seed = if read.is_err() { time::now_ms() as u8 } else { 0 };
    bytes.iter().map(|&b| u16::from(*b"0123456789abcdefghijklmnopqrstuvwxyz".get(usize::from(b ^ seed) % 36).unwrap_or(&b'0'))).collect()
}

fn code(e: &Fail) -> Js {
    e.code.as_deref().map_or_else(|| e.msg.clone(), text::j)
}

/// The component that is not a folder, walking up.
fn not_a_folder(d: &[u16]) -> Js {
    let mut x = d.to_vec();
    loop {
        if let Ok(s) = files::stat(&x) {
            return cat!["not a folder: ", if s.is_dir() { d } else { &x }];
        }
        let up = paths::dirname(&x);
        if up == x {
            return cat!["not a folder: ", d];
        }
        x = up;
    }
}

/// Open, then fill: Ok when `p` was created, filled, and is still that file. A failed open made nothing and removes nothing.
fn create_filled(p: &[u16], data: &[u16]) -> Result<(), Fail> {
    let mut file = files::create_new(p)?;
    let mut id = None;
    let mut filled = || -> Result<(), Fail> {
        let a = file.metadata().map_err(|e| Fail::coded(text::j("fstat"), &format!("{:?}", e.kind())))?;
        id = Some((a.dev(), a.ino()));
        file.write_all(text::lossy(data).as_bytes()).map_err(|e| files::failed(&e, "write", None, None))
    };
    let result = filled();
    let ours = files::stat(p).ok().is_some_and(|s| id == Some((s.dev(), s.ino())));
    match result {
        Ok(()) if !ours => Err(Fail::coded(cat!["EEXIST: ", p, " became another's while this one filled it"], "EEXIST")),
        Err(e) => {
            if ours {
                let _ = files::remove(p);
            }
            Err(e)
        }
        Ok(()) => Ok(()),
    }
}

/// What taking the lock at `path` would meet, with nothing taken: None when it can be written.
pub fn lock_fault(path: &[u16]) -> Option<Js> {
    if files::lstat(path).is_some_and(|m| m.is_dir()) {
        return Some(text::j("EISDIR"));
    }
    let mut d = paths::dirname(path);
    loop {
        match files::stat(&d) {
            Ok(s) if s.is_dir() => break,
            Ok(_) => return Some(not_a_folder(&d)),
            Err(e) if e.code.as_deref() == Some("ENOTDIR") => return Some(not_a_folder(&d)),
            Err(e) if e.code.as_deref() != Some("ENOENT") => return Some(code(&e)),
            Err(_) => {}
        }
        if files::lstat(&d).is_some() {
            return Some(text::j("ENOENT"));
        }
        let up = paths::dirname(&d);
        if up == d {
            return Some(text::j("ENOENT"));
        }
        d = up;
    }
    let probe = paths::join(&[&d, &cat![".lockprobe-", std::process::id(), "-", random(8)]]);
    match create_filled(&probe, &text::j("x")) {
        Ok(()) => {
            let _ = files::remove(&probe);
            None
        }
        Err(e) if e.code.as_deref() == Some("ENOTDIR") => Some(not_a_folder(&d)),
        Err(e) => Some(code(&e)),
    }
}

fn read(path: &[u16]) -> Option<Value> {
    registry::parsed(&files::read(path).ok()?)
}

/// Its age, a link's own: None when there is nothing.
fn age(path: &[u16]) -> Result<f64, Fail> {
    let m = std::fs::symlink_metadata(files::os(path)).map_err(|e| files::failed(&e, "lstat", Some(path), None))?;
    Ok(time::now_ms() - time::mtime_ms(m.mtime(), m.mtime_nsec()))
}

fn gone(h: &Value) -> bool {
    registry::process_state(Some(h)) == "gone"
}

/// The holder a take at `path` would wait on, nothing written.
pub fn held_by(path: &[u16]) -> Option<Value> {
    files::lstat(path)?;
    match read(path).filter(Value::truthy) {
        Some(h) => Some(h).filter(|h| !gone(h)),
        None => match age(path) {
            Ok(age) if age <= 5000.0 => Some(object(Vec::new())),
            _ => None,
        },
    }
}

#[derive(Debug)]
struct Me {
    pid: f64,
    start: Option<f64>,
    boot: Option<Js>,
    take: Js,
}

impl Me {
    fn value(&self) -> Value {
        let start = self.start.map_or(Value::Null, Value::Num);
        let boot = self.boot.clone().map_or(Value::Null, Value::Str);
        object(vec![("pid", Value::Num(self.pid)), ("start", start), ("boot", boot), ("take", Value::Str(self.take.clone()))])
    }
    /// `h.pid === me.pid && h.start === me.start`
    fn owns(&self, h: &Value) -> bool {
        h.at("pid").is_some_and(|v| v.same(&Value::Num(self.pid))) && h.at("start").is_some_and(|v| v.same(&self.start.map_or(Value::Null, Value::Num)))
    }
    /// A holder that is this very call.
    fn is(&self, h: &Value) -> bool {
        let boot = self.boot.clone().map_or(Value::Null, Value::Str);
        self.start.is_some() && self.owns(h) && h.at("boot").is_some_and(|v| v.same(&boot)) && h.at("take").and_then(Value::str) == Some(&self.take)
    }
}

/// A lock this process holds: released when it is dropped, if it is still this process's.
#[derive(Debug)]
#[must_use = "dropped at once, the lock is let go before the work"]
pub struct Lock {
    path: Js,
    me: Me,
}

impl Drop for Lock {
    fn drop(&mut self) {
        if read(&self.path).is_some_and(|h| self.me.owns(&h)) {
            let _ = files::remove(&self.path);
        }
    }
}

#[derive(Debug)]
#[must_use = "dropped at once, the lock is let go before the work"]
pub enum Taken {
    Held(Lock),
    /// the parent holds it and lends it
    Lent,
    /// another holds it, past the wait
    Refused(Value),
    /// its folder cannot take it
    Cannot(Js),
}

/// Taken, or who holds it, or why it cannot be. A holder whose process is gone is no holder; taking over is under its own
/// lock, so that only one taker at a time removes what is stale.
pub fn take_lock(path: &[u16], wait_ms: f64) -> Taken {
    let own = std::process::id();
    let me = Me { pid: f64::from(own), start: registry::start_time_of(f64::from(own)), boot: registry::boot_id(), take: random(10) };
    let stale = |h: Option<&Value>| match h.filter(|h| h.truthy()) {
        Some(h) => gone(h),
        None => age(path).is_ok_and(|a| a > 5000.0),
    };
    let dir = paths::dirname(path);
    let cannot = |e: &Fail| Taken::Cannot(match e.code.as_deref() {
        Some("EEXIST" | "ENOTDIR") => not_a_folder(&dir),
        _ => code(e),
    });
    let mine = json::stringify(&me.value(), 0).unwrap_or_default();
    let from = time::now_ms();
    loop {
        if let Err(e) = files::mkdirs(&dir) {
            return cannot(&e);
        }
        match create_filled(path, &mine) {
            Ok(()) => return Taken::Held(Lock { path: path.to_vec(), me }),
            Err(e) if e.code.as_deref() != Some("EEXIST") => return cannot(&e),
            Err(_) => {}
        }
        let holder = read(path);
        if let Some(h) = holder.as_ref().filter(|h| h.truthy()) {
            if me.is(h) {
                return Taken::Held(Lock { path: path.to_vec(), me });
            }
            if h.at("pid").is_some_and(|p| p.same(&Value::Num(f64::from(std::os::unix::process::parent_id())))) {
                return Taken::Lent;
            }
        }
        if stale(holder.as_ref()) {
            let steal = cat![path, ".steal"];
            match create_filled(&steal, &cat![own]) {
                Ok(()) => {
                    let mut stolen = false;
                    let mut failure = None;
                    if stale(read(path).as_ref()) {
                        match files::remove(path) {
                            Ok(()) => stolen = true,
                            Err(e) if e.code.as_deref() != Some("ENOENT") => failure = Some(e),
                            Err(_) => {}
                        }
                    }
                    let _ = files::remove(&steal);
                    if let Some(e) = failure {
                        return cannot(&e);
                    }
                    if stolen {
                        std::thread::sleep(Duration::from_millis(50));
                        continue;
                    }
                }
                Err(e) if e.code.as_deref() != Some("EEXIST") => return cannot(&e),
                // another taker's, or one that died there: old, it goes
                Err(_) => {
                    let old = age(&steal).and_then(|a| if a > 5000.0 { files::remove(&steal) } else { Ok(()) });
                    if let Err(e) = old {
                        if e.code.as_deref() != Some("ENOENT") {
                            return cannot(&e);
                        }
                    }
                }
            }
        }
        if time::now_ms() - from >= wait_ms {
            return Taken::Refused(holder.unwrap_or(Value::Null));
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}
