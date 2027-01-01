//! `toolbox relay-guard`: is this agent's handoff written? Checked from what its project declares ("relay" "<agent>"
//! "handoff": bin/relay-guard.mjs). It writes nothing. git stays a process, 10 s each at most.

use crate::config::{self, Config};
use crate::json::Value;
use crate::regex::{Regex, TooLong};
use crate::text::{self, Js};
use crate::{files, paths, procs, rules, time, Fail, Out};
use std::io::Read;
use std::os::unix::fs::MetadataExt;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

/// The declaration for `agent`, when there is one.
pub fn declared<'a>(cfg: &'a Config, agent: &[u16]) -> Option<&'a Value> {
    let entry = match cfg.at("relay") {
        Some(Value::Obj(r)) => r.get(agent),
        Some(Value::Arr(r)) => text::lossy(agent).parse::<usize>().ok().filter(|i| text::eq(agent, &i.to_string())).and_then(|i| r.0.get(i)),
        _ => None,
    };
    entry.and_then(|c| c.at("handoff"))
}

// ── git ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const LIMIT: Duration = Duration::from_secs(10);
const OUTPUT_LIMIT: usize = 1 << 20;

struct Ran {
    /// the exit status, None for a signal or a failure to run
    status: Option<i32>,
    out: Js,
    err: Js,
    /// `String(g.error)`
    error: Option<Js>,
}

/// None: no thread could be made to read it (`std::thread::spawn` panics there, and a panic ends a hook without a word).
fn reading(from: Option<impl Read + Send + 'static>) -> Option<mpsc::Receiver<Vec<u8>>> {
    let (to, done) = mpsc::channel();
    let read = move || {
        let mut all = Vec::new();
        if let Some(from) = from {
            let _ = from.take(OUTPUT_LIMIT as u64 + 1).read_to_end(&mut all);
        }
        let _ = to.send(all);
    };
    std::thread::Builder::new().spawn(read).ok()?;
    Some(done)
}

fn ended(child: &mut Child, by: Instant) -> Option<std::process::ExitStatus> {
    let mut nap = Duration::from_micros(200);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Some(status),
            Ok(None) if Instant::now() < by => std::thread::sleep(nap),
            _ => return None,
        }
        nap = (nap * 2).min(Duration::from_millis(10));
    }
}

/// Past its limit: asked to end (git then removes its lock files), killed if it does not, and waited for either way.
fn stop(child: &mut Child) {
    procs::terminate(child.id());
    if ended(child, Instant::now() + Duration::from_secs(2)).is_none() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

/// `git -C <cwd> <args>`. Err where Node throws before it runs (a NUL in an argument).
fn git(cwd: &[u16], args: &[&[u16]]) -> Result<Ran, Fail> {
    if cwd.contains(&0) || args.iter().any(|a| a.contains(&0)) {
        return Err(Fail::said("an argument for git holds a NUL byte"));
    }
    let failed = |code: &str| text::j(&format!("Error: spawnSync git {code}"));
    let mut command = Command::new("git");
    command.arg("-C").arg(files::os(cwd)).args(args.iter().map(|a| files::os(a))).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(e) => {
            let code = match e.kind() {
                std::io::ErrorKind::NotFound => "ENOENT",
                std::io::ErrorKind::PermissionDenied => "EACCES",
                _ => "EAGAIN",
            };
            return Ok(Ran { status: None, out: Js::new(), err: Js::new(), error: Some(failed(code)) });
        }
    };
    let by = Instant::now() + LIMIT;
    let (Some(out), Some(err)) = (reading(child.stdout.take()), reading(child.stderr.take())) else {
        // what Node says when it cannot read
        stop(&mut child);
        return Ok(Ran { status: None, out: Js::new(), err: Js::new(), error: Some(failed("EAGAIN")) });
    };
    let (mut status, mut error) = (None, None);
    match ended(&mut child, by) {
        Some(s) => status = s.code(),
        None => {
            stop(&mut child);
            error = Some(failed("ETIMEDOUT"));
        }
    }
    let wait = |pipe: mpsc::Receiver<Vec<u8>>| pipe.recv_timeout(by.saturating_duration_since(Instant::now()).max(Duration::from_secs(1))).unwrap_or_default();
    let (out, err) = (wait(out), wait(err));
    if out.len() > OUTPUT_LIMIT || err.len() > OUTPUT_LIMIT {
        (status, error) = (None, Some(failed("ENOBUFS")));
    }
    Ok(Ran { status, out: text::from_bytes(&out), err: text::from_bytes(&err), error })
}

// ── the checks ────────────────────────────────────────────────────────────────────────────────────────────────────────

#[derive(Debug)]
pub struct Check {
    pub check: &'static str,
    pub ok: bool,
    pub says: Js,
}

fn ago(ms: f64) -> Js {
    cat![text::round(ms / 60_000.0).max(0.0), " min ago"]
}

fn cut(s: &[u16], n: usize) -> Js {
    if s.len() > n {
        cat![text::head(s, n - 1), "…"]
    } else {
        s.to_vec()
    }
}

/// The first line of what git complained of.
fn complaint(g: &Ran) -> Js {
    let said = if g.err.is_empty() { g.error.clone().unwrap_or_default() } else { g.err.clone() };
    let said = text::trim(&said);
    let first = text::split(&said, '\n').next().unwrap_or_default();
    cut(first, 60)
}

/// Every check of the declaration, in order. `dir` is the agent's folder; `d` is one `handoff_faults` passed.
pub fn checks(d: &Value, dir: &[u16], now: f64) -> Result<Vec<Check>, Fail> {
    let mut out = Vec::new();
    let mut at = |check: &'static str, ok: bool, says: Js| out.push(Check { check, ok, says });
    let named = d.at("file").and_then(Value::str).cloned().unwrap_or_default();
    let path = config::resolve(&[dir, &named]);
    let stat = files::stat(&path).ok().filter(std::fs::Metadata::is_file);
    let text = stat.as_ref().and_then(|_| files::read_text(&path).ok());
    let there = match &text {
        Some(_) => cat![named, " is there"],
        None => cat![named, " does not exist (from ", dir, ")"],
    };
    at("file", text.is_some(), there);
    // the step bound is ours (V8 has none): past it the check fails and says so
    let unsearched = |pattern: &[u16]| cat!["/", cut(pattern, 40), "/ takes more steps in ", named, " than a search may: not checked"];
    let string = |v: Option<&Value>| v.and_then(Value::str).cloned().unwrap_or_default();
    let compiled = |v: &[u16], multiline| Regex::new(v, multiline).map_err(Fail::new);
    if let (Some(text), Some(has)) = (&text, d.at("has").and_then(Value::str)) {
        match compiled(has, true)?.test(text) {
            Ok(ok) => {
                let verb = if ok { " contains /" } else { " does not contain /" };
                at("has", ok, cat![named, verb, cut(has, 40), "/"]);
            }
            Err(TooLong) => at("has", false, unsearched(has)),
        }
    }
    if let (Some(text), Some(first)) = (&text, d.at("first")) {
        let (of, is) = (string(first.at("of")), string(first.at("is")));
        let (a, b) = (compiled(&of, false)?, compiled(&is, false)?);
        let mut line = Ok(None);
        for l in text::split(text, '\n') {
            match a.test(l) {
                Ok(false) => continue,
                Ok(true) => line = Ok(Some(l)),
                Err(TooLong) => line = Err(of.clone()),
            }
            break;
        }
        match line.and_then(|l| l.map(|l| b.test(l).map(|ok| (l, ok)).map_err(|_| is.clone())).transpose()) {
            Err(pattern) => at("first", false, unsearched(&pattern)),
            Ok(None) => at("first", false, cat!["no line of ", named, " matches /", cut(&of, 40), "/"]),
            Ok(Some((l, true))) => at("first", true, cat![named, " opens on \"", cut(&text::trim(l), 60), "\""]),
            Ok(Some((l, false))) => at("first", false, cat![named, " opens on \"", cut(&text::trim(l), 50), "\", which is not /", cut(&is, 30), "/"]),
        }
    }
    let minutes = |k: &str| d.at(k).and_then(Value::number).filter(|&n| n != 0.0);
    if let (Some(_), Some(allowed)) = (&text, minutes("written")) {
        let m = files::stat(&path)?;
        let m = time::mtime_ms(m.mtime(), m.mtime_nsec());
        at("written", now - m <= allowed * 60_000.0, cat![named, " written ", ago(now - m), " (", allowed, " allowed)"]);
    }
    if let (Some(_), Some(allowed)) = (&text, minutes("committed")) {
        let g = git(&paths::dirname(&path), &[&text::j("log"), &text::j("-1"), &text::j("--format=%ct"), &text::j("--"), &path])?;
        let t = text::to_number(&text::trim(&g.out)) * 1000.0;
        let ran = g.status == Some(0);
        let says = if !ran {
            cat!["git log failed: ", complaint(&g)]
        } else if t > 0.0 {
            cat![named, " committed ", ago(now - t), " (", allowed, " allowed)"]
        } else {
            cat![named, " was never committed"]
        };
        at("committed", ran && t > 0.0 && now - t <= allowed * 60_000.0, says);
    }
    if let Some(Value::Arr(clean)) = d.at("clean") {
        let clean: Vec<Js> = clean.0.iter().filter_map(|p| p.str().cloned()).collect();
        let mut args = vec![text::j("status"), text::j("--porcelain"), text::j("-uno"), text::j("--")];
        args.extend(clean.iter().cloned());
        let s = git(dir, &args.iter().map(Vec::as_slice).collect::<Vec<_>>())?;
        let dirty: Vec<Js> = text::split(&s.out, '\n').map(text::trim).filter(|l| !l.is_empty()).collect();
        let ran = s.status == Some(0);
        let says = if !ran {
            cat!["git status failed in ", dir, ": ", complaint(&s)]
        } else if dirty.is_empty() {
            cat![text::join(&clean, " "), ": nothing uncommitted"]
        } else {
            let shown = text::join(dirty.get(..3).unwrap_or(&dirty), ", ");
            let more = if dirty.len() > 3 { cat![" (+", dirty.len() - 3, ")"] } else { Js::new() };
            cat!["uncommitted: ", cut(&shown, 80), more]
        };
        at("clean", ran && dirty.is_empty(), says);
    }
    Ok(out)
}

// ── the command ───────────────────────────────────────────────────────────────────────────────────────────────────────

const HELP: &str = "node .comm/bin/relay-guard.mjs                    this session's agent: each check, exit 0 only if all pass\nnode .comm/bin/relay-guard.mjs --agent <name>     that agent's (relay.mjs names it; a leader may check an expert's)";

/// `comm whoami`, trimmed; "" when this session is no agent here.
pub fn who_am_i(root: &[u16], cfg: &Config) -> Js {
    let here = config::cwd();
    let name = here.and_then(|c| config::whoami(root, cfg, &c, config::declared_agent().as_deref()));
    name.map(|n| text::trim(&text::j(&text::lossy(&n)))).unwrap_or_default()
}

/// `toolbox relay-guard [--agent <name>]`
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    if args.iter().any(|a| text::eq(a, "--help")) {
        out.line(&text::j(HELP));
        return 0;
    }
    match guard(args, out) {
        Ok(code) => code,
        Err(Stop::Said(m)) => {
            out.error(&cat!["relay-guard: ", m]);
            2
        }
        // where Node dies on what nobody catches
        Err(Stop::Threw(e)) => {
            out.error(&e.msg);
            1
        }
    }
}

enum Stop {
    Said(Js),
    Threw(Fail),
}

fn guard(args: &[Js], out: &mut Out) -> Result<i32, Stop> {
    let die = |m: Js| Err(Stop::Said(m));
    for a in args {
        if text::starts_with(a, "--") && !text::eq(a, "--agent") {
            return die(cat!["unknown option ", a, " (known: --agent <name>, --help)"]);
        }
    }
    let mut agent = None;
    if let Some(i) = args.iter().position(|a| text::eq(a, "--agent")) {
        match args.get(i + 1).filter(|n| !n.is_empty() && !text::starts_with(n, "--")) {
            Some(n) => agent = Some(n.clone()),
            None => return die(text::j("--agent needs a name")),
        }
    }
    let Some(here) = config::cwd() else { return Err(Stop::Threw(Fail::said("ENOENT: uv_cwd"))) };
    let Some(root) = config::find_root(&here) else { return die(cat!["no .comm/config.json above ", here]) };
    let cfg = match config::load(&root) {
        Ok(cfg) => cfg,
        Err(e) => return die(e.msg),
    };
    let agent = match agent {
        Some(agent) => agent,
        None => who_am_i(&root, &cfg),
    };
    if agent.is_empty() {
        return die(text::j("this session is no agent of the bus here - name one: --agent <name>"));
    }
    if !cfg.has_agent(&agent) {
        return die(cat!["'", agent, "' is not on the roster in ", config::comm_path(&root, &["config.json"])]);
    }
    let Some(d) = declared(&cfg, &agent) else {
        return die(cat!["no \"handoff\" for '", agent, "' in .comm/config.json \"relay\" - declare one, such as\n    \"relay\": {\"", agent, "\": {\"handoff\": {\"file\": \"notes/BOARD.md\", \"committed\": 30}}}"]);
    };
    let faults = rules::handoff_faults(d);
    if !faults.is_empty() {
        return die(cat!["the \"handoff\" of '", agent, "' cannot be checked:\n  · ", text::join(&faults, "\n  · ")]);
    }
    let folder = cfg.dir_of(&agent).filter(|f| !f.is_empty()).cloned().unwrap_or_else(|| text::j("."));
    let res = checks(d, &config::resolve(&[&root, &folder]), time::now_ms()).map_err(Stop::Threw)?;
    let bad: Vec<&Check> = res.iter().filter(|r| !r.ok).collect();
    if let Some(first) = bad.first() {
        let more = if bad.len() > 1 { cat![" (+", bad.len() - 1, " more)"] } else { Js::new() };
        out.error(&cat!["handoff not written: ", first.check, " - ", first.says, more]);
    }
    let named = d.at("file").and_then(Value::str).cloned().unwrap_or_default();
    let how = d.at("how").and_then(Value::str).map_or_else(Js::new, |h| cat![" (how: ", h, ")"]);
    let rows: Vec<Js> = res.iter().map(|r| cat!["  ", if r.ok { "✓" } else { "✗" }, " ", text::pad_end(&text::j(r.check), 7), " ", r.says]).collect();
    let end = if bad.is_empty() { text::j("written") } else { cat!["NOT WRITTEN - ", bad.len(), " check(s) failed"] };
    out.line(&cat!["relay-guard: '", agent, "' - handoff ", named, how, "\n", text::join(&rows, "\n"), "\nrelay-guard: ", end]);
    Ok(i32::from(!bad.is_empty()))
}
