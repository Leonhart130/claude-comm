//! Which transcript a process is writing now (bin/session-registry.mjs): one file a pid, believed only while the pid, its
//! start tick and the boot id still match. A miss says why, and nothing falls back.

use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, host, paths, procs, time, v8sort, Fail, Out};
use std::os::unix::fs::MetadataExt;

/// `JSON.parse(readFileSync(p, "utf8"))`, None when either throws. The one place these tools parse a file.
pub fn parsed(bytes: &[u8]) -> Option<Value> {
    json::parse(bytes)
}

/// A file as JSON, None when it cannot be read or parsed.
pub fn read_json(p: &[u16]) -> Option<Value> {
    files::read(p).ok().and_then(|b| parsed(&b))
}

/// `String(v)` in a template; where JavaScript throws, its error.
pub fn string(v: Option<&Value>) -> Result<Js, Fail> {
    json::string_of(v).ok_or_else(|| Fail::said("Cannot convert object to primitive value"))
}

/// `Number(v)`
pub fn number(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(Value::Num(n)) => *n,
        Some(Value::Str(s)) => text::to_number(s),
        Some(v @ Value::Arr(_)) => json::string_of(Some(v)).map_or(f64::NAN, |s| text::to_number(&s)),
        Some(Value::Obj(_)) => f64::NAN,
    }
}

/// `a === b`
pub fn strict(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(Value::Null), Some(Value::Null)) => true,
        (Some(Value::Bool(x)), Some(Value::Bool(y))) => x == y,
        (Some(Value::Num(x)), Some(Value::Num(y))) => x == y,
        (Some(Value::Str(x)), Some(Value::Str(y))) => x == y,
        _ => false,
    }
}

/// An object from its pairs, in this order.
pub fn object(pairs: Vec<(&str, Value)>) -> Value {
    let mut o = Obj::new();
    for (k, v) in pairs {
        o.put(k, v);
    }
    Value::Obj(o)
}

pub fn yes(b: bool) -> Value {
    Value::Bool(b)
}

pub fn said(s: Js) -> Value {
    Value::Str(s)
}

/// A number as JSON has it: `null` for one that is no number.
pub fn num(n: f64) -> Value {
    Value::Num(n)
}

fn word(s: &str) -> Value {
    Value::Str(text::j(s))
}

/// Changes at every boot, and a start tick counts from the boot. Read once a process and kept, a failed read too, as
/// Node's module constant: read again, one failure says another boot, and a live holder is taken for gone.
pub fn boot_id() -> Option<Js> {
    static ID: std::sync::OnceLock<Option<Js>> = std::sync::OnceLock::new();
    ID.get_or_init(|| {
        let id = files::read_text(&text::j("/proc/sys/kernel/random/boot_id")).ok()?;
        Some(text::trim(&id).to_vec()).filter(|id| !id.is_empty())
    })
    .clone()
}

fn is_boot(v: Option<&Value>) -> bool {
    match boot_id() {
        Some(id) => v.and_then(Value::str) == Some(&id),
        None => matches!(v, Some(Value::Null)),
    }
}

/// Field 22 of /proc/<pid>/stat.
pub fn start_time_of(pid: f64) -> Option<f64> {
    start_time_at(&text::number(pid))
}

fn start_time_at(pid: &str) -> Option<f64> {
    let t = text::to_number(&text::j(&procs::start_tick(pid)?));
    (t.is_finite() && t >= 0.0).then_some(t)
}

/// `a === b` where `a` is a start tick or null.
fn same_start(st: Option<f64>, v: Option<&Value>) -> bool {
    match st {
        Some(t) => matches!(v, Some(Value::Num(n)) if *n == t),
        None => matches!(v, Some(Value::Null)),
    }
}

/// Is the process named by `{pid, start, boot}` still the one that wrote them: "alive", "gone", or "unknown" for a record
/// that does not say. A `null` record is JavaScript's TypeError; the callers never have one.
pub fn process_state(rec: Option<&Value>) -> &'static str {
    let field = |k: &str| rec.and_then(|r| r.at(k));
    let pid = number(field("pid"));
    if !pid.is_finite() || pid <= 0.0 {
        return "unknown";
    }
    let (Some(start), Some(boot)) = (field("start"), field("boot")) else { return "unknown" };
    if !is_boot(Some(boot)) {
        return "gone";
    }
    match start_time_of(pid) {
        Some(t) if same_start(Some(t), Some(start)) => "alive",
        _ => "gone",
    }
}

fn env(key: &str) -> Js {
    std::env::var_os(key).map(|v| files::name(&v)).unwrap_or_default()
}

/// The user ids of /proc/<pid>/status: real, effective, saved, of the files.
fn uids(pid: &str) -> Option<[u32; 4]> {
    let status = files::read_text(&text::j(&format!("/proc/{pid}/status"))).ok()?;
    let line = text::split(&status, '\n').find_map(|l| l.strip_prefix(text::j("Uid:").as_slice()))?;
    let mut ids = text::lossy(line).split_ascii_whitespace().filter_map(|n| n.parse().ok()).collect::<Vec<u32>>().into_iter();
    Some([ids.next()?, ids.next()?, ids.next()?, ids.next()?])
}

/// `process.getuid()`
pub fn uid() -> Option<u32> {
    uids("self").map(|[real, ..]| real)
}

pub fn registry_dir() -> Js {
    let mut base = env(crate::names::RUNTIME_VAR);
    if base.is_empty() {
        base = env("XDG_RUNTIME_DIR");
    }
    if !base.is_empty() {
        return paths::join(&[&base, &text::j(bus_name!()), &text::j("sessions")]);
    }
    let uid = uid().map_or_else(|| "nouid".to_string(), |u| u.to_string());
    text::j(&format!("/tmp/{}-{uid}/sessions", bus_name!()))
}

/// Which program `agent` runs, by the config's "program" (`"*"` for all, an agent's own over it): None for a value nobody
/// can read.
pub fn program_for(cfg: Option<&Value>, agent: &[u16]) -> Option<&'static str> {
    let Some(p) = cfg.filter(|c| c.truthy()).and_then(|c| c.at("program")) else { return Some(host::DEFAULT_PROGRAM) };
    let Value::Obj(p) = p else { return None };
    let v = match p.get(agent).or_else(|| p.at("*")) {
        None => return Some(host::DEFAULT_PROGRAM),
        Some(v) => v.str()?,
    };
    host::PROGRAMS.into_iter().find(|name| text::eq(v, name))
}

pub(crate) fn parent(pid: f64) -> f64 {
    let Ok(stat) = files::read_text(&text::j(&format!("/proc/{}/stat", text::number(pid)))) else { return 0.0 };
    let after = stat.iter().rposition(|&c| c == u16::from(b')')).map_or(1, |i| i + 2);
    let rest = stat.get(after..).unwrap_or_default();
    let n = text::split(rest, ' ').nth(1).map_or(f64::NAN, text::to_number);
    if n.is_nan() {
        0.0
    } else {
        n
    }
}

/// The nearest process at or above `from` that IS a session, by its `argv[0]`; 0 for none.
pub fn session_pid(from: f64) -> f64 {
    let mut pid = from;
    for _ in 0..32 {
        // NaN ends it too
        if pid.is_nan() || pid <= 1.0 {
            break;
        }
        let line = procs::cmdline(&text::number(pid)).unwrap_or_default();
        let argv0 = text::j(line.split('\0').next().unwrap_or_default());
        if host::is_session(&paths::basename(&argv0, "")) {
            return pid;
        }
        pid = parent(pid);
    }
    0.0
}

/// `session_pid()` of this process.
pub fn own_session() -> f64 {
    session_pid(f64::from(std::process::id()))
}

fn entry_path(dir: &[u16], pid: f64) -> Js {
    paths::join(&[dir, &text::j(&format!("{}.json", text::number(pid)))])
}

/// `^(\d+)\.json$`: the pid a file of the registry is named for.
fn entry_pid(name: &[u16]) -> Option<f64> {
    let digits = name.strip_suffix(text::j(".json").as_slice())?;
    (!digits.is_empty() && digits.iter().all(|&c| (0x30..=0x39).contains(&c))).then(|| text::to_number(digits))
}

/// `\.tmp-\d+$`
fn is_leftover(name: &[u16]) -> bool {
    let digits = name.iter().rev().take_while(|&&c| (0x30..=0x39).contains(&c)).count();
    digits > 0 && text::ends_with(name.get(..name.len() - digits).unwrap_or_default(), ".tmp-")
}

/// Drop the entries whose process is gone or was replaced, and the half-written files older than a minute.
fn prune(dir: &[u16]) {
    let Ok(names) = files::list(dir) else { return };
    for name in names {
        let p = paths::join(&[dir, &name]);
        let Some(pid) = entry_pid(&name) else {
            if is_leftover(&name) {
                if let Ok(m) = files::stat(&p) {
                    if time::now_ms() - time::mtime_ms(m.mtime(), m.mtime_nsec()) > 60_000.0 {
                        let _ = files::remove(&p);
                    }
                }
            }
            continue;
        };
        let held = read_json(&p).is_some_and(|r| {
            r.truthy() && matches!(r.at("pid"), Some(Value::Num(n)) if *n == pid) && is_boot(r.at("boot")) && same_start(start_time_of(pid), r.at("start"))
        });
        if !held {
            let _ = files::remove(&p);
        }
    }
}

fn refused(invalidated: Option<bool>, why: Js) -> Value {
    let mut pairs = vec![("ok", yes(false))];
    if let Some(v) = invalidated {
        pairs.push(("invalidated", yes(v)));
    }
    pairs.push(("why", said(why)));
    object(pairs)
}

/// What the caller of `record` hands over; None and a falsy value are the same to it.
#[derive(Default)]
pub struct Entry {
    pub pid: f64,
    pub transcript: Option<Value>,
    pub agent: Option<Value>,
    pub source: Option<Value>,
}

/// Record pid -> transcript. The old entry goes first, so a failure leaves none rather than a stale one.
pub fn record(e: Entry) -> Value {
    if e.pid == 0.0 || e.pid.is_nan() {
        return refused(None, text::j("no session pid could be resolved - nothing to key an entry on"));
    }
    let dir = registry_dir();
    let p = entry_path(&dir, e.pid);
    let gone = Some(files::remove(&p).is_ok());
    let Some(transcript) = e.transcript.filter(Value::truthy) else { return refused(gone, text::j("the hook payload carried no transcript_path")) };
    let Some(boot) = boot_id() else { return refused(gone, text::j("no /proc boot id - a stale entry could not be told from a live one")) };
    let Some(start) = start_time_of(e.pid) else {
        return refused(gone, cat!["/proc/", e.pid, "/stat is unreadable - the (pid, start) pair cannot be built"]);
    };
    let failed = |why: Js| refused(gone, cat![&dir, ": ", why]);
    if let Err(x) = files::mkdirs_mode(&dir, 0o700) {
        return failed(x.msg);
    }
    let or_null = |v: Option<Value>| v.filter(Value::truthy).unwrap_or(Value::Null);
    let mut rec = Obj::new();
    rec.put("v", num(1.0));
    rec.put("pid", num(e.pid));
    rec.put("start", num(start));
    rec.put("boot", said(boot));
    rec.put("transcript", transcript);
    rec.put("agent", or_null(e.agent));
    rec.put("source", or_null(e.source));
    rec.put("at", said(time::to_iso(time::now_ms())));
    let mut rec = Value::Obj(rec);
    let Some(line) = json::stringify(&rec, 0) else { return failed(text::j("Maximum call stack size exceeded")) };
    let tmp = cat![&p, ".tmp-", std::process::id().to_string()];
    if let Err(x) = files::write_mode(&tmp, &cat![line, "\n"], 0o600).and_then(|()| files::rename(&tmp, &p)) {
        return failed(x.msg);
    }
    prune(&dir);
    object(vec![("ok", yes(true)), ("path", said(p)), ("transcript", take(&mut rec, "transcript").unwrap_or(Value::Null))])
}

/// Take a key's value out of an object.
fn take(v: &mut Value, k: &str) -> Option<Value> {
    let Value::Obj(o) = v else { return None };
    o.get_mut(&text::j(k)).map(|slot| std::mem::replace(slot, Value::Null))
}

/// `{ok: true, transcript, agent, source, at}`, or `{ok: false, why}`.
pub fn lookup(pid: f64) -> Result<Value, Fail> {
    lookup_value(&Value::Num(pid))
}

/// `lookup` of a value as it was given: a text "42" reads the entry filed under 42, and is not the number 42 written in it.
pub fn lookup_value(given: &Value) -> Result<Value, Fail> {
    if !given.truthy() {
        return Ok(refused(None, text::j("no pid to look up")));
    }
    let pid = string(Some(given))?;
    let raw = read_json(&paths::join(&[&registry_dir(), &cat![&pid, ".json"]])).filter(Value::truthy);
    let Some(mut raw) = raw else {
        return Ok(object(vec![
            ("ok", yes(false)),
            ("why", said(cat!["pid ", &pid, " is not in the session registry"])),
            ("hint", word("the SessionStart hook never recorded it - a session older than the registry, or a hook that did not run")),
        ]));
    };
    if !strict(raw.at("pid"), Some(given)) {
        let other = string(raw.at("pid"))?;
        return Ok(refused(None, cat!["the registry entry filed under pid ", &pid, " names pid ", other]));
    }
    if !is_boot(raw.at("boot")) {
        return Ok(refused(None, cat!["the entry for pid ", &pid, " was written before the last reboot - that pid is not this process"]));
    }
    let Some(start) = start_time_at(&text::lossy(&pid)) else { return Ok(refused(None, cat!["pid ", &pid, " is not running"])) };
    if !same_start(Some(start), raw.at("start")) {
        let at = string(raw.at("start"))?;
        let why = cat!["pid ", &pid, " started at tick ", start, ", the registry entry at ", at, " - the pid was RECYCLED, so this is a miss and not an answer"];
        return Ok(refused(None, why));
    }
    if !json::truthy(raw.at("transcript")) {
        return Ok(refused(None, cat!["the registry entry for pid ", &pid, " carries no transcript"]));
    }
    let mut out = Obj::new();
    out.put("ok", yes(true));
    for k in ["transcript", "agent", "source", "at"] {
        if let Some(v) = take(&mut raw, k) {
            out.put(k, v);
        }
    }
    Ok(Value::Obj(out))
}

/// At a turn's end: writes only when the entry does not name this transcript.
pub fn refresh(e: Entry) -> Result<Value, Fail> {
    if e.pid == 0.0 || e.pid.is_nan() || !json::truthy(e.transcript.as_ref()) {
        return Ok(object(vec![("ok", yes(false)), ("unchanged", yes(false)), ("why", word("no pid or no transcript in the payload"))]));
    }
    let now = lookup(e.pid)?;
    if json::truthy(now.at("ok")) && strict(now.at("transcript"), e.transcript.as_ref()) {
        return Ok(object(vec![("ok", yes(true)), ("unchanged", yes(true))]));
    }
    let mut out = json::spread(record(e));
    out.put("unchanged", yes(false));
    Ok(Value::Obj(out))
}

/// `a < b` as JavaScript has it, for values out of a file.
fn below(a: Option<&Value>, b: Option<&Value>) -> bool {
    let primitive = |v: Option<&Value>| match v {
        Some(Value::Str(s)) => Ok(s.clone()),
        Some(v @ (Value::Arr(_) | Value::Obj(_))) => Ok(json::string_of(Some(v)).unwrap_or_default()),
        other => Err(number(other)),
    };
    match (primitive(a), primitive(b)) {
        (Ok(x), Ok(y)) => x < y,
        (x, y) => x.map_or_else(|n| n, |s| text::to_number(&s)) < y.map_or_else(|n| n, |s| text::to_number(&s)),
    }
}

/// Every live entry, newest first: `{pid, ok, transcript, agent, source, at}`.
pub fn entries() -> Result<Vec<Value>, Fail> {
    let Ok(names) = files::list(&registry_dir()) else { return Ok(Vec::new()) };
    let mut out = Vec::new();
    for pid in names.iter().filter_map(|n| entry_pid(n)) {
        let mut r = lookup(pid)?;
        if !json::truthy(r.at("ok")) {
            continue;
        }
        let mut e = Obj::new();
        e.put("pid", num(pid));
        for k in ["ok", "transcript", "agent", "source", "at"] {
            if let Some(v) = take(&mut r, k) {
                e.put(k, v);
            }
        }
        out.push(Value::Obj(e));
    }
    // two are compared, and JavaScript throws on an `at` it cannot turn into a text: before anything is said
    if out.len() > 1 {
        out.iter().filter_map(|e| e.at("at")).filter(|v| matches!(v, Value::Arr(_) | Value::Obj(_))).try_for_each(|v| string(Some(v)).map(drop))?;
    }
    // V8's own order: the comparator never says "equal"
    Ok(v8sort::sort(out, |a, b| !below(a.at("at"), b.at("at"))))
}

/// How Node names a value it did not want.
pub(crate) fn received(v: Option<&Value>) -> Result<Js, Fail> {
    Ok(match v {
        None => text::j("undefined"),
        Some(Value::Null) => text::j("null"),
        Some(v @ Value::Bool(_)) => cat!["type boolean (", string(Some(v))?, ")"],
        Some(v @ (Value::Num(_) | Value::Str(_))) => cat!["type number (", string(Some(v))?, ")"],
        Some(Value::Arr(_)) => text::j("an instance of Array"),
        Some(Value::Obj(_)) => text::j("an instance of Object"),
    })
}

/// `toolbox registry`: the list, whatever the arguments.
pub fn run(out: &mut Out) -> i32 {
    let listed = entries().and_then(|live| {
        out.line(&cat!["session registry: ", registry_dir()]);
        if live.is_empty() {
            out.line(&text::j("  (no live sessions recorded - it is written by the SessionStart hook)"));
        }
        for e in &live {
            let Some(transcript) = e.at("transcript").and_then(Value::str) else {
                // Node's own words for `basename` of what is no string, after the name of the error
                    return Err(Fail::new(cat!["TypeError [ERR_INVALID_ARG_TYPE]: The \"path\" argument must be of type string. Received ", received(e.at("transcript"))?]));
            };
            let or_unknown = |v: Option<&Value>| if json::truthy(v) { string(v) } else { Ok(text::j("?")) };
            out.line(&cat![
                "  pid ",
                text::pad_end(&text::j(&text::number(number(e.at("pid")))), 8),
                " ",
                paths::basename(transcript, ""),
                "  ",
                or_unknown(e.at("source"))?,
                "  ",
                or_unknown(e.at("agent"))?,
                "  ",
                string(e.at("at"))?
            ]);
        }
        Ok(())
    });
    match listed {
        Ok(()) => 0,
        Err(x) => {
            out.error(&x.uncaught());
            1
        }
    }
}

/// `!!cwd && !!root && (cwd === root || cwd.startsWith(root + "/"))`
fn inside(cwd: Option<&Value>, root: Option<&Value>) -> Result<bool, Fail> {
    if !json::truthy(cwd) || !json::truthy(root) {
        return Ok(false);
    }
    if strict(cwd, root) {
        return Ok(true);
    }
    match cwd {
        Some(Value::Str(s)) => Ok(s.starts_with(&cat![string(root)?, "/"])),
        _ => Err(Fail::said("cwd.startsWith is not a function")),
    }
}

/// `process.kill(pid, 0)`: whether the process is there (a thread's id and a dead child not yet collected are), and whether
/// this user may signal it. Read in /proc, there being no such call without `unsafe`.
fn signal_0(pid: f64) -> Result<(), &'static str> {
    if pid > f64::from(i32::MAX) {
        return Err("ESRCH");
    }
    let id = text::number(pid);
    if !files::exists(&text::j(&format!("/proc/{id}"))) {
        return Err("ESRCH");
    }
    let (Some(mine), Some(theirs)) = (uids("self"), uids(&id)) else { return Ok(()) };
    let [real, effective, ..] = mine;
    let [their_real, _, their_saved, _] = theirs;
    let may = effective == 0 || [real, effective].iter().any(|&u| u == their_real || u == their_saved);
    if may {
        Ok(())
    } else {
        Err("EPERM")
    }
}

/// Is the process a session file names still that one: None, or why not.
fn not_live(pid: f64, proc_start: Option<&Value>) -> Result<Option<Js>, Fail> {
    if !pid.is_finite() || pid.fract() != 0.0 || pid <= 0.0 {
        let shown = if pid.is_finite() { text::number(pid) } else { "null".to_string() };
        return Ok(Some(cat!["no usable pid (", shown, ")"]));
    }
    if let Err(code) = signal_0(pid) {
        return Ok(Some(match code {
            "EPERM" => cat!["pid ", pid, ", which belongs to ANOTHER user - not a session of this user's runtime"],
            _ => cat!["pid ", pid, ", which is not running"],
        }));
    }
    let Some(start) = start_time_of(pid) else { return Ok(None) };
    let Some(written) = proc_start.filter(|v| !matches!(v, Value::Null)) else { return Ok(None) };
    let text_written = string(Some(written))?;
    Ok((!text::eq(&text_written, &text::number(start)))
        .then(|| cat!["pid ", pid, ", which started at tick ", start, " while the file says ", text_written, " - the pid was RECYCLED"]))
}

fn witness(own: bool, by: &str, pid: f64, why: Js) -> Value {
    object(vec![("own", yes(own)), ("by", word(by)), ("pid", num(pid)), ("why", said(why))])
}

/// The second witness of a start: is `sid` a session of the project at `root`? `pid` is the session above the hook, 0 for
/// none. Answers `{own, by: "proc" | "runtime" | "none", pid, why}`.
pub fn witness_start(sid: Option<&Value>, root: Option<&Value>, pid: f64) -> Result<Value, Fail> {
    let program = host::words().command;
    let above = if pid > 0.0 { cat!["a '", program, "' ancestor (pid ", pid, ")"] } else { cat!["no '", program, "' ancestor"] };
    if pid > 0.0 {
        let Some(cwd) = procs::cwd(&text::number(pid)) else {
            let root = string(root)?;
            let why = cat!["the session I resolved (pid ", pid, ") has no readable cwd, so I cannot tell whether it runs inside ", root];
            return Ok(witness(false, "proc", pid, why));
        };
        let cwd = Value::Str(cwd);
        if !inside(Some(&cwd), root)? {
            let why = cat!["the session I resolved (pid ", pid, ") is running in ", string(Some(&cwd))?, ", not inside ", string(root)?];
            return Ok(witness(false, "proc", pid, why));
        }
    }
    if !json::truthy(sid) {
        return Ok(witness(false, "none", pid, cat![above, " and the payload carried no session_id, so nothing witnesses this start"]));
    }
    let home = env("HOME");
    let dir = if home.is_empty() { Js::new() } else { host::record_dir(&home) };
    let names = match files::list(&dir) {
        Ok(names) => names,
        Err(e) => {
            let at = if dir.is_empty() { text::j("no HOME") } else { dir };
            let what = e.code.map_or(e.msg, |c| text::j(&c));
            let why = cat![above, ", and this runtime's session registry could not be read (", at, ": ", what, "), so nothing witnesses this start"];
            return Ok(witness(false, "none", pid, why));
        }
    };
    let names: Vec<Js> = names.into_iter().filter(|f| text::ends_with(f, ".json")).collect();
    let mut parsed_files = 0;
    let (mut hits, mut unreadable) = (Vec::new(), Vec::new());
    for name in &names {
        let path = paths::join(&[&dir, name]);
        let read = || read_json(&path).filter(|c| !matches!(c, Value::Null));
        // one more try: the runtime rewrites the file in place, just when this runs
        let c = read().or_else(|| {
            std::thread::sleep(std::time::Duration::from_millis(30));
            read()
        });
        let Some(c) = c else {
            unreadable.push(name);
            continue;
        };
        parsed_files += 1;
        if c.truthy() && strict(c.at("sessionId"), sid) {
            hits.push(c);
        }
    }
    if hits.is_empty() && pid > 0.0 {
        let own_file = text::j(&format!("{}.json", text::number(pid)));
        if unreadable.iter().any(|n| **n == own_file) {
            let why = cat![
                "this session's own file (",
                pid,
                ".json) could not be parsed, twice - torn mid-rewrite or corrupt - so nothing witnesses this start; if it was a real start, it is LOST, not a probe"
            ];
            return Ok(witness(false, "runtime", pid, why));
        }
    }
    if hits.is_empty() {
        let sid = string(sid)?;
        let lead = cat![above, ", and no session of this runtime carries id ", sid, " (", names.len().to_string(), " session file(s) found, ", parsed_files.to_string(), " readable): "];
        let tail = if pid > 0.0 {
            "the stub was fired BY HAND from inside a session - a probe, a script - not by a session starting, so this is a PHANTOM start"
        } else {
            "there is no such session, so this is a PHANTOM start"
        };
        return Ok(witness(false, "none", pid, cat![lead, tail]));
    }
    let pid_of = |h: &Value| number(h.at("pid"));
    let or_0 = |n: f64| if n.is_nan() { 0.0 } else { n };
    let pids: Vec<Js> = hits.iter().map(|h| text::j(&text::number(or_0(pid_of(h))))).collect();
    let sid_said = string(sid)?;
    if pid > 0.0 {
        let Some(j) = hits.iter().find(|h| pid_of(h) == pid) else {
            let why = cat!["session ", sid_said, " is pid ", text::join(&pids, "/"), ", but this start was fired from under pid ", pid, ": a replay of another session's payload, not a start"];
            return Ok(witness(false, "runtime", pid, why));
        };
        if let Some(gone) = not_live(pid, j.at("procStart"))? {
            let why = cat!["the session file carrying ", sid_said, " names ", gone, ", so it witnesses nothing - a stale file, not a session"];
            return Ok(witness(false, "runtime", pid, why));
        }
        let why = cat!["pid ", pid, " is a session running inside ", string(root)?, ", and this runtime's own session file says it is session ", sid_said];
        return Ok(witness(true, "proc", pid, why));
    }
    let mut alive = Vec::new();
    let mut first_gone = None;
    for h in &hits {
        match not_live(or_0(pid_of(h)), h.at("procStart"))? {
            None => alive.push(h),
            Some(gone) => {
                first_gone.get_or_insert(gone);
            }
        }
    }
    let Some(&any) = alive.first() else {
        let gone = first_gone.unwrap_or_default();
        let why = cat!["the session file carrying ", sid_said, " names ", gone, ", so it witnesses nothing - a stale file, not a session"];
        return Ok(witness(false, "runtime", hits.first().map_or(0.0, |h| or_0(pid_of(h))), why));
    };
    let mut j = any;
    for &h in &alive {
        if inside(h.at("cwd"), root)? {
            j = h;
            break;
        }
    }
    let own = inside(j.at("cwd"), root)?;
    let cwd = string(j.at("cwd"))?;
    let why = if own {
        cat!["no '", program, "' ancestor, but this runtime's own session file witnesses session ", sid_said, " running in ", cwd]
    } else {
        cat!["session ", sid_said, " is a real session of this runtime, running in ", cwd, ", not inside ", string(root)?]
    };
    Ok(witness(own, "runtime", or_0(pid_of(j)), why))
}
