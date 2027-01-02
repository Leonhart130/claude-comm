//! What `launch`, `close` and `relay` share: the records under .comm/, the processes those name, the scripts a sentence
//! points at, and a program left to live whose pid is known.

use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{comm, config, files, paths, registry, time, Fail};
use std::fs::File;
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};

/// `JSON.parse(readFileSync(p, "utf8"))`, None when either throws.
pub fn read(p: &[u16]) -> Option<Value> {
    registry::read_json(p)
}

/// `JSON.stringify(v, null, 1) + "\n"`
pub fn pretty(v: &Value) -> Js {
    cat![json::stringify(v, 1).unwrap_or_default(), "\n"]
}

/// `writeFileSync(p, ..)`: in place.
pub fn write_plain(p: &[u16], v: &Value) -> Result<(), Fail> {
    files::write(p, &pretty(v))
}

/// Written whole: a temporary beside it, then renamed over. A reader never sees a cut record.
pub fn write_whole(p: &[u16], v: &Value) -> Result<(), Fail> {
    let temporary = cat![p, ".", std::process::id(), ".tmp"];
    files::write(&temporary, &pretty(v))?;
    files::rename(&temporary, p)
}

/// A copy of an object, its keys where they were.
pub fn copy(o: &Obj) -> Obj {
    Obj::from_pairs(o.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
}

/// `{ ...prev, ...more }`: a key that was there keeps its place.
pub fn merged(prev: Option<Value>, more: Vec<(&str, Value)>) -> Value {
    let mut o = json::spread(prev.unwrap_or(Value::Null));
    for (k, v) in more {
        o.put(k, v);
    }
    Value::Obj(o)
}

/// `new Date().toISOString()`
pub fn now() -> Js {
    time::to_iso(time::now_ms())
}

pub fn string(s: &str) -> Value {
    Value::Str(text::j(s))
}

/// `Number(pid)` of a value that `Number.isInteger` and is above 0.
pub fn whole_pid(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Num(n)) if n.is_finite() && n.fract() == 0.0 && *n > 0.0 => Some(*n),
        _ => None,
    }
}

/// `readFileSync("/proc/<pid>/cmdline", "utf8")`
pub fn command_line(pid: &[u16]) -> Option<Js> {
    files::read(&cat!["/proc/", pid, "/cmdline"]).ok().map(|b| text::from_bytes(&b))
}

/// `basename(argv[0])` of a process, "" when it cannot be read.
pub fn argv0(pid: f64) -> Js {
    let line = command_line(&text::j(&text::number(pid))).unwrap_or_default();
    let first = text::split(&line, '\0').next().map(<[u16]>::to_vec);
    paths::basename(&first.unwrap_or_default(), "")
}

pub fn parent_of(pid: f64) -> f64 {
    registry::parent(pid)
}

/// IS THIS PROCESS A RELAY, by its command line: Node's, whose words name relay.mjs, or this program's. One answer for
/// everybody who asks (relay-due, relay, the hooks). Ours carry that word too, as long as a Node tool may read them. The
/// word alone also takes a process that merely has the file open, as Node does.
pub fn is_relay_line(line: &[u16]) -> bool {
    let word = text::j("relay.mjs");
    let ours = || {
        let words: Vec<&[u16]> = text::split(line, '\0').collect();
        words.iter().zip(words.iter().skip(1)).any(|(a, b)| text::eq(a, "relay") && text::eq(b, "--after-turn"))
    };
    crate::js::includes(line, &word) || ours()
}

/// Is `pid` this record's watcher, or its keeper, alive? Its command line says so: a pid used again by another process, or
/// another record's watcher, is not one.
pub fn is_watcher(pid: Option<&Value>, record: &[u16]) -> bool {
    let Some(pid) = whole_pid(pid) else { return false };
    let Some(line) = command_line(&text::j(&text::number(pid))) else { return false };
    crate::js::includes(&line, &text::j("--after-turn")) && crate::js::includes(&line, record)
}

/// The folder of the scripts as a module's own URL gives it (its real path), and `name` in it.
pub fn script(root: &[u16], name: &str) -> Js {
    let dir = config::resolve(&[&comm::bin_dir(root)]);
    let dir = std::fs::canonicalize(files::os(&dir)).map_or(dir, |p| files::name(p.as_os_str()));
    paths::join(&[&dir, &text::j(name)])
}

/// `new URL(..).pathname` of a file at this path: what a URL escapes in a path, escaped (measured on Node 24).
pub fn url_path(p: &[u16]) -> Js {
    let mut out = String::new();
    for &b in text::lossy(p).as_bytes() {
        if b.is_ascii_alphanumeric() || b"-._/!$&'()*+,;=:@".contains(&b) {
            out.push(char::from(b));
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    text::j(&out)
}

/// `spawn(program, args, { detached: true })` when the pid is wanted: by `setsid`, which keeps the pid, in a session of its
/// own; where `setsid` is not, in a process group of its own. `stderr` is kept in the given file.
pub fn detach(c: &Command, stderr: Option<File>) -> Option<u32> {
    let build = |first: &std::ffi::OsStr, wrapped: bool| {
        let mut to = Command::new(first);
        if wrapped {
            to.arg(c.get_program());
        }
        to.args(c.get_args());
        if let Some(cwd) = c.get_current_dir() {
            to.current_dir(cwd);
        }
        let errors = stderr.as_ref().and_then(|f| f.try_clone().ok()).map_or_else(Stdio::null, Stdio::from);
        to.stdin(Stdio::null()).stdout(Stdio::null()).stderr(errors);
        to
    };
    match build(std::ffi::OsStr::new("setsid"), true).spawn() {
        Ok(child) => Some(child.id()),
        Err(_) => build(c.get_program(), false).process_group(0).spawn().ok().map(|child| child.id()),
    }
}
