//! One watch per agent: `takeLock`, `watchAlive`, `readWatch` and `watchLook` of bin/watch.mjs. The last two are what a
//! boot says of a project.

use super::sources::{self, dead_link};
use super::Cause;
use crate::config::Config;
use crate::json::{self, Arr, Value};
use crate::registry::{self, object};
use crate::text::{self, Js};
use crate::{files, paths, rules, time, Fail};
use std::time::Duration;

/// A path is never built from a name that can be empty, nor under a folder that is not absolute.
pub fn watch_dir(root: &[u16]) -> Result<Js, Fail> {
    if text::trim(root).is_empty() || !paths::is_absolute(root) {
        return Err(Fail::coded(cat!["no absolute project root (", json::quote(root), ")"], "EROOT"));
    }
    Ok(paths::join(&[root, &text::j(".comm"), &text::j("watch")]))
}

/// `/^[\w.-]+$/`, of what the config or a caller gave.
pub fn named(agent: Option<&Value>) -> Result<Js, Fail> {
    let plain = |c: &u16| u8::try_from(*c).is_ok_and(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b));
    if let Some(Value::Str(s)) = agent {
        if !s.is_empty() && s.iter().all(plain) {
            return Ok(s.clone());
        }
    }
    let said = match agent {
        Some(Value::Obj(_) | Value::Arr(_)) => text::j("an object or a list"),
        Some(v) => json::stringify(v, 0).unwrap_or_default(),
        None => text::j("undefined"),
    };
    Err(Fail::coded(cat!["no usable agent name (", said, ")"], "EAGENT"))
}

fn lock_path(root: &[u16], agent: Option<&Value>) -> Result<Js, Fail> {
    let dir = watch_dir(root)?;
    let name = named(agent)?;
    Ok(paths::join(&[&dir, &cat![name, ".json"]]))
}

/// A process killed a moment ago stays in /proc, a zombie, until its parent reaps it: it is gone.
pub fn is_zombie(pid: Option<&Value>) -> bool {
    let pid = json::string_of(pid).unwrap_or_else(|| text::j("[object Object]"));
    let Ok(stat) = files::read_text(&cat!["/proc/", pid, "/stat"]) else { return true };
    let after = stat.iter().rposition(|&c| c == u16::from(b')')).map_or(1, |i| i + 2);
    matches!(stat.get(after), Some(&c) if c == u16::from(b'Z') || c == u16::from(b'X'))
}

/// THE RULE "is a watch alive": the record's own process is the same one, no zombie, and the session it names is not gone.
pub fn watch_alive(rec: &Value) -> bool {
    rec.truthy()
        && registry::process_state(Some(rec)) == "alive"
        && !is_zombie(rec.at("pid"))
        && !matches!(rec.at("session"), Some(s @ Value::Obj(_)) if registry::process_state(Some(s)) == "gone" || is_zombie(s.at("pid")))
}

#[derive(Debug)]
pub enum Take {
    Ok(Js),
    Held(Value),
    Error(Fail),
}

fn own_pid() -> Value {
    Value::Num(f64::from(std::process::id()))
}

/// The file is taken under a mutex folder, replaced by a rename: no gap, no two winners. Err where Node throws.
pub fn take_lock(root: &[u16], agent: Option<&Value>, session: Option<Value>) -> Result<Take, Fail> {
    let dir = watch_dir(root)?;
    let path = paths::join(&[&dir, &cat![named(agent)?, ".json"]]);
    let mutex = cat![path, ".taking"];
    let start = registry::start_time_of(f64::from(std::process::id())).map_or(Value::Null, Value::Num);
    let mut pairs = vec![("pid", own_pid()), ("start", start), ("boot", registry::boot_id().map_or(Value::Null, Value::Str)), ("at", Value::Str(time::to_iso(time::now_ms())))];
    if let Some(session) = session.filter(Value::truthy) {
        pairs.push(("session", session));
    }
    let mine = json::stringify(&object(pairs), 0).unwrap_or_default();
    if let Err(e) = files::mkdirs(&dir) {
        return Ok(Take::Error(e));
    }
    let mut got = false;
    for _ in 0..100 {
        match std::fs::create_dir(files::os(&mutex)) {
            Ok(()) => {
                got = true;
                break;
            }
            Err(e) if e.kind() != std::io::ErrorKind::AlreadyExists => return Ok(Take::Error(files::failed(&e, "mkdir", Some(&mutex), None))),
            Err(_) => {
                // a taker killed inside its microseconds
                let old = files::stat(&mutex).is_ok_and(|m| {
                    use std::os::unix::fs::MetadataExt;
                    time::now_ms() - time::mtime_ms(m.mtime(), m.mtime_nsec()) > 10_000.0
                });
                if old {
                    let _ = std::fs::remove_dir(files::os(&mutex));
                }
                std::thread::sleep(Duration::from_millis(20));
            }
        }
    }
    if !got {
        return Ok(Take::Error(Fail::coded(cat![mutex, " stayed taken"], "ELOCK")));
    }
    let taken = (|| {
        let other = registry::read_json(&path);
        if let Some(other) = other {
            if other.truthy() && !other.at("pid").is_some_and(|p| p.same(&own_pid())) && watch_alive(&other) {
                return Take::Held(other);
            }
        }
        let tmp = cat![path, ".tmp-", std::process::id()];
        match files::write(&tmp, &cat![mine, "\n"]).and_then(|()| files::rename(&tmp, &path)) {
            Ok(()) => Take::Ok(path.clone()),
            Err(e) => Take::Error(e),
        }
    })();
    let _ = std::fs::remove_dir(files::os(&mutex));
    Ok(taken)
}

/// Its own file only: a watch taken over must not remove the one that took it.
pub fn release(root: &[u16], agent: &[u16]) {
    let Ok(path) = lock_path(root, Some(&Value::Str(agent.to_vec()))) else { return };
    if registry::read_json(&path).is_some_and(|r| r.at("pid").is_some_and(|p| p.same(&own_pid()))) {
        let _ = files::remove(&path);
    }
}

/// The lock file of `agent`, read as data: "live" with its record, "none", or "unreadable" with why. Never "none" for a
/// file that cannot be read.
pub fn read_watch(root: &[u16], agent: Option<&Value>) -> Value {
    let word = |s: &str| Value::Str(text::j(s));
    let unreadable = |code: &str| object(vec![("state", word("unreadable")), ("code", word(code))]);
    let none = || object(vec![("state", word("none"))]);
    let path = match lock_path(root, agent) {
        Ok(p) => p,
        Err(e) => return unreadable(e.code.as_deref().unwrap_or("EARG")),
    };
    let meta = match std::fs::metadata(files::os(&path)) {
        Ok(m) => m,
        Err(e) => {
            let code = e.raw_os_error().map_or("?", files::code_of);
            if code != "ENOENT" {
                return unreadable(code);
            }
            return if dead_link(&path).is_some() { unreadable("ELINK") } else { none() };
        }
    };
    if !meta.is_file() {
        return unreadable("ENOTREG");
    }
    let rec = match files::read(&path) {
        Ok(bytes) => registry::parsed(&bytes),
        Err(e) if e.code.as_deref() == Some("ENOENT") => return none(),
        Err(e) => return unreadable(e.code.as_deref().unwrap_or("EJSON")),
    };
    let Some(rec) = rec else { return unreadable("EJSON") };
    if !matches!(rec, Value::Obj(_)) || registry::process_state(Some(&rec)) == "unknown" {
        return unreadable("ESHAPE");
    }
    if watch_alive(&rec) {
        object(vec![("state", word("live")), ("rec", rec)])
    } else {
        none()
    }
}

/// `[cfg.leader, cfg]`: where the names a sentence may not quote are looked for.
fn source_of_names(cfg: &Config) -> Value {
    let copy = |v: &Value| json::stringify(v, 0).and_then(|s| registry::parsed(text::lossy(&s).as_bytes()));
    let list = [cfg.leader(), Some(cfg.value())].into_iter().flatten().filter_map(copy).collect();
    Value::Arr(Arr(list))
}

/// Everything a boot says of a project's watch. None when the config has no "watch".
pub fn watch_look(root: &[u16], cfg: &Config, with_tasks: bool) -> Result<Option<Value>, Js> {
    if !matches!(cfg.value(), Value::Obj(_)) || cfg.at("watch").is_none() {
        return Ok(None);
    }
    let mut faults = rules::watch_faults(cfg)?;
    let mut lock = Value::Null;
    let mut tasks = None;
    let leader = cfg.leader();
    let words = |list: Vec<Js>| Value::Arr(Arr(list.into_iter().map(Value::Str).collect()));
    let out = |faults: Vec<Js>, lock: Value, tasks: Option<Value>| {
        let mut pairs = Vec::new();
        let copy = leader.and_then(|l| json::stringify(l, 0)).and_then(|s| registry::parsed(text::lossy(&s).as_bytes()));
        if let Some(agent) = copy {
            pairs.push(("agent", agent));
        }
        pairs.push(("faults", words(faults)));
        pairs.push(("lock", lock));
        if let Some(tasks) = tasks {
            pairs.push(("tasks", tasks));
        }
        Ok(Some(object(pairs)))
    };
    if !matches!(cfg.at("agents"), Some(Value::Obj(_))) {
        faults.insert(0, text::j("the config has no \"agents\"")); // no panic: at the start
        return out(faults, lock, tasks);
    }
    let name = match named(leader) {
        Ok(name) => name,
        Err(e) => {
            let mut all = rules::cut_names(&source_of_names(cfg), vec![cat!["\"leader\": ", e.msg]]);
            all.append(&mut faults);
            return out(all, lock, tasks);
        }
    };
    if !cfg.has_agent(&name) {
        let said = cat!["\"leader\": '", name, "' is not on the roster (", text::join(&cfg.agent_names(), ", "), ")"];
        let mut all = rules::cut_names(&source_of_names(cfg), vec![said]);
        all.append(&mut faults);
        return out(all, lock, tasks);
    }
    lock = read_watch(root, leader);
    if faults.is_empty() && rules::sources_on(cfg, &name).is_empty() {
        faults.push(text::j(rules::NO_SOURCE));
    }
    let watch = cfg.at("watch");
    if with_tasks && lock.at("state").is_some_and(|s| s.is("none")) && faults.is_empty() && watch.is_some_and(|w| w.at("tasks").is_some()) {
        let said = watch.and_then(|w| w.at("tasks")).and_then(Value::str).cloned().unwrap_or_default();
        let read = crate::config::resolve(&[root, &said]).and_then(|path| files::stat(&path)).and_then(|m| {
            if m.is_file() {
                sources::tasks(root, &said, time::now_ms())
            } else {
                Err(Fail::coded(cat![said, " is not a file"], "ENOTREG"))
            }
        });
        tasks = Some(match read {
            Ok(causes) => Value::Arr(Arr(causes.iter().map(Cause::value).collect())),
            Err(e) => object(vec![("code", Value::Str(text::j(e.code.as_deref().unwrap_or("?"))))]),
        });
    }
    out(faults, lock, tasks)
}
