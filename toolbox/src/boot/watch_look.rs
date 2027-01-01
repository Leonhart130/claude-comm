//! What boot says about a project's watch: `watchSaid` of boot.mjs, and `watchLook`, `readWatch` and `tasksCauses` of
//! watch.mjs, which boot asks it through. The tool `watch` is ported beside (P6): when it is joined, these three are one.

use super::util::*;
use crate::json::{self, Value};
use crate::rules::{self, NO_SOURCE};
use crate::text::{self, Js};
use crate::{config, files, paths, registry, Fail};

pub struct Said {
    pub text: Js,
    pub warn: bool,
    pub causes: Vec<Js>,
}

fn said(text: Js, warn: bool, causes: &[&str]) -> Option<Said> {
    Some(Said { text, warn, causes: causes.iter().map(|c| text::j(c)).collect() })
}

struct Row {
    task: bool,
    thing: Js,
    since: f64,
}

enum Lock {
    Live(Value),
    None,
    Unreadable(Js),
}

struct Look {
    faults: Vec<Js>,
    lock: Lock,
    tasks: Option<Result<Vec<Row>, Js>>,
}

/// The first part of `d` that is a link leading to nothing.
fn dead_link(d: &[u16]) -> Option<Js> {
    let mut p = if paths::is_absolute(d) { text::j("/") } else { Js::new() };
    for part in text::split(d, '/').filter(|p| !p.is_empty()) {
        p = join(&p, part);
        let m = files::lstat(&p)?;
        if m.file_type().is_symlink() && files::stat(&p).err().is_some_and(|e| e.code.as_deref() == Some("ENOENT")) {
            return Some(p);
        }
    }
    None
}

/// `/^[\w.-]+$/`
fn usable(agent: &[u16]) -> bool {
    !agent.is_empty() && agent.iter().all(|&c| word(c) || c == u16::from(b'.') || c == u16::from(b'-'))
}

fn zombie(pid: &Js) -> bool {
    let p = cat!["/proc/", pid, "/stat"];
    match files::read_text(&p) {
        Ok(t) => {
            let from = t.iter().rposition(|&c| c == u16::from(b')')).map_or(1, |i| i + 2);
            t.get(from).is_some_and(|&c| c == u16::from(b'Z') || c == u16::from(b'X'))
        }
        Err(_) => true,
    }
}

fn is_obj(v: Option<&Value>) -> bool {
    matches!(v, Some(Value::Obj(_)))
}

fn alive(rec: &Value) -> bool {
    if registry::process_state(Some(rec)) != "alive" || zombie(&tpl(rec.at("pid"))) {
        return false;
    }
    let session = rec.at("session");
    !(is_obj(session) && (registry::process_state(session) == "gone" || zombie(&tpl(session.and_then(|s| s.at("pid"))))))
}

fn read_watch(root: &[u16], agent: &[u16]) -> Lock {
    let p = cat![under(root, &[".comm", "watch"]), "/", agent, ".json"];
    let m = match files::stat(&p) {
        Ok(m) => m,
        Err(e) if e.code.as_deref() != Some("ENOENT") => return Lock::Unreadable(text::j(code(&e))),
        Err(_) => return if dead_link(&p).is_some() { Lock::Unreadable(text::j("ELINK")) } else { Lock::None },
    };
    if !m.is_file() {
        return Lock::Unreadable(text::j("ENOTREG"));
    }
    let bytes = match files::read(&p) {
        Ok(b) => b,
        Err(e) if e.code.as_deref() == Some("ENOENT") => return Lock::None,
        Err(e) => return Lock::Unreadable(text::j(e.code.as_deref().unwrap_or("EJSON"))),
    };
    let Some(rec) = json::parse(&bytes) else { return Lock::Unreadable(text::j("EJSON")) };
    if !matches!(rec, Value::Obj(_)) || registry::process_state(Some(&rec)) == "unknown" {
        return Lock::Unreadable(text::j("ESHAPE"));
    }
    if alive(&rec) {
        Lock::Live(rec)
    } else {
        Lock::None
    }
}

/// `String(s).replace(controls, " ").replace(/\s+/g, " ").trim().slice(0, n)`
fn flat(s: &[u16], n: usize) -> Js {
    let s = text::replace_runs(s, |c| c <= 0x1f || c == 0x7f, " ");
    cut(&text::trim(&text::replace_runs(&s, text::is_space, " ")), n)
}

/// `^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$`, or anywhere in `s` from `at` on when `whole` is not asked.
fn stamp_at(s: &[u16], at: usize) -> Option<([i64; 5], usize)> {
    let mut i = at;
    let mut out = [0i64; 5];
    for (k, (n, after)) in [(4usize, Some('-')), (2, Some('-')), (2, Some(' ')), (2, Some(':')), (2, None)].into_iter().enumerate() {
        let part = s.get(i..i + n)?;
        if !part.iter().all(|&c| digit(c)) {
            return None;
        }
        *out.get_mut(k)? = number_of(part);
        i += n;
        if let Some(c) = after {
            if !is(s, i, c) {
                return None;
            }
            i += 1;
        }
    }
    Some((out, i))
}

/// How many stamps the line holds, as `match` with the flag `g` counts them.
fn stamps_in(line: &[u16]) -> usize {
    let (mut i, mut n) = (0, 0);
    while i < line.len() {
        match stamp_at(line, i) {
            Some((_, end)) => {
                n += 1;
                i = end;
            }
            None => i += 1,
        }
    }
    n
}

/// Whether the local fields of `t` are the ones written.
fn real_instant(y: i64, mo: i64, d: i64, h: i64, mi: i64) -> Option<f64> {
    // a year under 100 is 1900 and more to `new Date(y, ..)`, so it never reads back
    if y < 100 {
        return None;
    }
    let t = local_ms(y, mo - 1, d, h, mi);
    let f = fields(t);
    ((f.year, f.month, f.day, f.hour, f.minute) == (y, mo, d, h, mi)).then_some(t)
}

fn tasks_causes(root: &[u16], tasks: &[u16], now: f64) -> Result<Vec<Row>, Fail> {
    let cwd = config::cwd().unwrap_or_else(|| text::j("/"));
    let path = paths::resolve(&cwd, &[root, tasks]);
    let text_ = files::read_text(&path)?;
    let (mut due, mut bad): (Vec<(f64, Js, Js, Js, usize)>, Vec<(usize, Js, Js)>) = (Vec::new(), Vec::new());
    for (i, raw) in lines(&text_).enumerate() {
        let line = raw.strip_suffix(&[13u16]).unwrap_or(raw);
        let n = i + 1;
        let trimmed = text::trim(line);
        let start = line.iter().position(|&c| !text::is_space(c)).and_then(|p| unit(line, p));
        if trimmed.is_empty() || start == Some(u16::from(b'#')) {
            continue;
        }
        let f: Vec<&[u16]> = text::split(line, '\t').collect();
        if stamps_in(line) > 1 && f.len() > 3 {
            bad.push((n, line.to_vec(), text::j("two tasks stuck on one line")));
            continue;
        }
        let first = f.first().copied().unwrap_or_default();
        let Some(([y, mo, d, h, mi], _)) = stamp_at(first, 0).filter(|&(_, end)| end == first.len()) else {
            bad.push((n, line.to_vec(), text::j("it does not start with YYYY-MM-DD HH:MM<tab>")));
            continue;
        };
        let Some(t) = real_instant(y, mo, d, h, mi) else {
            bad.push((n, line.to_vec(), cat![first, " is not a real date and hour"]));
            continue;
        };
        let task = f.get(1).copied().unwrap_or_default();
        if f.len() != 3 || text::trim(task).is_empty() {
            bad.push((n, line.to_vec(), text::j("it is not date<tab>task<tab>source")));
            continue;
        }
        if t <= now {
            due.push((t, first.to_vec(), task.to_vec(), f.get(2).copied().unwrap_or_default().to_vec(), n));
        }
    }
    due.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut out: Vec<Row> = due
        .into_iter()
        .map(|(at, _, task, source, n)| {
            let source = flat(&source, 100);
            let source = if source.is_empty() { text::j("no source") } else { source };
            Row { task: true, thing: cat![flat(&task, 200), " (", source, "), line ", n, " of ", tasks], since: at }
        })
        .collect();
    for (n, line, why) in bad {
        out.push(Row { task: false, thing: cat![tasks, " line ", n, ": ", why, ": ", json::quote(&flat(&line, 80))], since: f64::NAN });
    }
    Ok(out)
}

/// `watchLook`: what the watch of this project would refuse, its lock, and what is due while no watch lives.
fn look(root: &[u16], cfg: &config::Config, with_tasks: bool) -> Result<Look, Js> {
    let mut faults = rules::watch_faults(cfg)?;
    if !matches!(cfg.at("agents"), Some(Value::Obj(_))) {
        faults.insert(0, text::j("the config has no \"agents\""));
        return Ok(Look { faults, lock: Lock::None, tasks: None });
    }
    let leader = cfg.leader();
    let named = Value::Arr(crate::json::Arr(vec![leader.map_or(Value::Null, Value::clone), cfg.value().clone()]));
    let mut first = |say: Js| {
        let mut said = rules::cut_names(&named, vec![say]);
        said.extend(std::mem::take(&mut faults));
        faults = said;
    };
    let name = leader.and_then(Value::str).filter(|l| usable(l));
    let Some(name) = name else {
        let shown = match leader {
            Some(v) if matches!(v, Value::Obj(_) | Value::Arr(_)) => text::j("an object or a list"),
            Some(v) => json::stringify(v, 0).unwrap_or_default(),
            None => text::j("undefined"),
        };
        first(cat!["\"leader\": no usable agent name (", shown, ")"]);
        return Ok(Look { faults, lock: Lock::None, tasks: None });
    };
    if !cfg.has_agent(name) {
        first(cat!["\"leader\": '", name, "' is not on the roster (", join_all(&cfg.agent_names().into_iter().cloned().collect::<Vec<_>>(), ", "), ")"]);
        return Ok(Look { faults, lock: Lock::None, tasks: None });
    }
    let lock = read_watch(root, name);
    if faults.is_empty() && rules::sources_on(cfg, name).is_empty() {
        faults.push(text::j(NO_SOURCE));
    }
    let mut tasks = None;
    let file = cfg.at("watch").and_then(|w| w.obj()).and_then(|w| w.at("tasks"));
    if with_tasks && matches!(lock, Lock::None) && faults.is_empty() {
        if let Some(v) = file {
            let read = || -> Result<Vec<Row>, Js> {
                let Some(file) = v.str() else { return Err(text::j("ERR_INVALID_ARG_TYPE")) };
                let cwd = config::cwd().unwrap_or_else(|| text::j("/"));
                let tp = paths::resolve(&cwd, &[root, file]);
                let m = files::stat(&tp).map_err(|e| text::j(code(&e)))?;
                if !m.is_file() {
                    return Err(text::j("ENOTREG"));
                }
                tasks_causes(root, file, crate::time::now_ms()).map_err(|e| text::j(code(&e)))
            };
            tasks = Some(read());
        }
    }
    Ok(Look { faults, lock, tasks })
}

/// `t` cut at a word after `n` code points, its last `tail` kept.
fn cut_at_word(t: &[u16], n: usize, tail: usize) -> Js {
    let points: Vec<char> = char::decode_utf16(t.iter().copied()).map(|c| c.unwrap_or('\u{fffd}')).collect();
    if points.len() <= n + tail {
        return t.to_vec();
    }
    let c = text::j(&points.iter().take(n).collect::<String>());
    let i = c.iter().rposition(|&u| u == 32);
    let mut head: &[u16] = match i {
        Some(i) if i as f64 > n as f64 / 2.0 => c.get(..i).unwrap_or_default(),
        _ => &c,
    };
    while head.last().is_some_and(|&u| [32, u16::from(b','), u16::from(b';'), u16::from(b':'), u16::from(b'-')].contains(&u)) {
        head = head.get(..head.len() - 1).unwrap_or_default();
    }
    let mut out = cat![head, "..."];
    if tail > 0 {
        let last = text::j(&points.iter().skip(points.len() - tail).collect::<String>());
        out = cat![out, " ", last];
    }
    out
}

/// `watchSaid(root, { tree })`: None for a project whose config has no "watch".
pub fn watch_said(root: &[u16], tree: bool) -> Option<Said> {
    let p = under(root, &[".comm", "config.json"]);
    let lead = if tree { "⚠ " } else { "" };
    let unreadable = |why: &[u16]| {
        let says = cat![
            lead,
            ".comm/config.json could not be read (",
            why,
            ") - whether a watch is wanted here is NOT known",
            if tree { ": repair that file" } else { "" }
        ];
        let causes: &[&str] = if tree { &["watch-unreadable:config"] } else { &[] };
        said(says, tree, causes)
    };
    let value = match read_doc(&p) {
        Ok(b) => match json::parse(&b) {
            Some(v) => v,
            None => return unreadable(&text::j("not JSON")),
        },
        Err(e) if matches!(e.code.as_deref(), Some("ENOENT" | "ENOTDIR")) => return None,
        Err(e) => return unreadable(&text::j(e.code.as_deref().unwrap_or("not JSON"))),
    };
    if !matches!(&value, Value::Obj(o) if o.at("watch").is_some()) {
        return None;
    }
    let cfg = config::Config::of(value);
    let found = match look(root, &cfg, tree) {
        Ok(found) => found,
        Err(why) => {
            let says = cat![
                lead,
                "it could not be looked at (",
                why,
                ") - whether a watch runs is NOT known",
                if tree { ": repair .comm/config.json or bin/watch.mjs" } else { "" }
            ];
            let causes: &[&str] = if tree { &["watch-unreadable:look"] } else { &[] };
            return said(says, tree, causes);
        }
    };
    let bad = &found.faults;
    let more = if bad.len() > 1 { cat![" (+", bad.len() - 1, " more)"] } else { Js::new() };
    let invalid = cat!["its \"watch\" cannot start: ", cut_at_word(bad.first().map(Vec::as_slice).unwrap_or_default(), 110, 0), more];
    let leader = cfg.leader().map_or_else(|| text::j("undefined"), |v| tpl(Some(v)));
    if !tree {
        if !bad.is_empty() {
            return said(cat!["◦ ", invalid], false, &[]);
        }
        return match &found.lock {
            Lock::Unreadable(code) => said(cat!["◦ the watch's lock could not be read (", code, ")"], false, &[]),
            Lock::Live(rec) => said(cat!["◦ watch live: pid ", tpl(rec.at("pid")), ", since ", since_said(rec), "Z"], false, &[]),
            Lock::None => said(text::j("◦ no watch running"), false, &[]),
        };
    }
    if !bad.is_empty() {
        return said(cat!["⚠ ", invalid], true, &["watch-invalid"]);
    }
    let start = "node bin/watch.mjs, as a background command of the leader's session (from the root of this tree)";
    match &found.lock {
        Lock::Unreadable(code) => {
            let cure = if text::eq(code, "EJSON") || text::eq(code, "ESHAPE") {
                cat!["start one: ", start, ". It replaces this file (if an old watch still lives, both will wake you)"]
            } else {
                text::j("repair or remove that file; if .comm/watch itself is at fault, repair the folder")
            };
            return said(cat!["⚠ its lock .comm/watch/", leader, ".json could not be read (", code, ") - whether a watch runs is NOT known; ", cure], true, &["watch-unreadable:lock"]);
        }
        Lock::Live(rec) => return said(cat!["watch live: pid ", tpl(rec.at("pid")), ", since ", since_said(rec), "Z"], false, &[]),
        Lock::None => {}
    }
    let file = cfg.at("watch").and_then(|w| w.at("tasks"));
    let how = cat!["when you have nothing to do: ", start];
    if let Some(Err(code)) = &found.tasks {
        let says = cat![
            "⚠ no watch running, and its tasks file ",
            cut_at_word(&tpl(file), 60, 60),
            " could not be read (",
            code,
            ") - what is due is NOT known: repair or write it, or correct \"tasks\" in .comm/config.json"
        ];
        return said(says, true, &["watch-unreadable:tasks"]);
    }
    if let Some(Ok(rows)) = &found.tasks {
        if let Some(f) = rows.first() {
            let due = if f.task {
                cat![", due ", age(crate::time::now_ms() - f.since), " ago - do it, then take its row out"]
            } else {
                text::j(" - correct that row")
            };
            let kind = if f.task { "TASK" } else { "TASKS FILE" };
            let says = cat!["⚠ no watch running, and ", rows.len(), " task row(s) are due or cannot be read - first: ", kind, " ", cut_at_word(&f.thing, 120, 60), due, "; ", how];
            return said(says, true, &["watch-task"]);
        }
    }
    said(cat!["◦ no watch running - ", how], false, &[])
}

/// `String(rec.at || "?").slice(0, 16)`
fn since_said(rec: &Value) -> Js {
    let at = rec.at("at").filter(|v| v.truthy()).map_or_else(|| text::j("?"), |v| tpl(Some(v)));
    cut(&at, 16)
}
