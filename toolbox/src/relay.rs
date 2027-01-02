//! `toolbox relay`: a session hands over to a fresh copy of ITSELF, in its own window, with nobody at the keyboard
//! (bin/relay.mjs, whose header holds the steps and what each proof is for). This file: the command line, the arming,
//! --cancel, the keeper's and the reaper's calls. `relay/watch.rs` types; `relay/ends.rs` holds the record.
//!
//! NAMED, where this differs from the Node tool: the declared guard is run by a call here, with no 30 s limit of its own (its
//! git calls keep theirs); a fault is said as "Error: <message>" with no stack; a watcher that panics is reported by its
//! keeper as killed by signal 6; a watcher that cannot be stopped is said with ESRCH, whatever refused it; a name every
//! JavaScript object answers to is not on a roster here.

mod ends;
mod watch;

use crate::config::{self, Config};
use crate::json::{self, Arr, Obj, Value};
use crate::procs::{self, Limits};
use crate::records::{self, is_watcher, string, whole_pid};
use crate::terminal::{self, Window};
use crate::text::{self, Js};
use crate::wake::agent::{resolve_window, Resolved};
use crate::wake::reading::{cursor_counts, Reading};
use crate::{files, guard, host, js, ours, paths, registry, rules, time, Fail, Out};
use ends::{end_logged, ended, log_end, log_path, reached, set, sq, there, How, Reap, RecordLock, GUARD_AGAIN_PHASE, NOTHING};
use std::process::Command;
use std::time::Duration;

const HELP: &str = "node .comm/bin/relay.mjs --guard \"<cmd>\"                     after THIS turn: /clear, then the agent's first prompt\nnode .comm/bin/relay.mjs --guard \"<cmd>\" --say \"<prompt>\"    the first prompt given here, not by .comm/config.json\nnode .comm/bin/relay.mjs --guard \"<a>\" --guard \"<b>\"         all of them AND the config's must pass: a flag adds\nnode .comm/bin/relay.mjs --dry-run [--guard \"<cmd>\"]...      every check, the screen read now; nothing armed\nnode .comm/bin/relay.mjs --cancel                            disarm a relay armed in this session\nnode .comm/bin/relay.mjs --reap <root> [--by <who>]          a watcher gone without a word: its record says so; owner, leader and its agent told";

const KNOWN: [&str; 2] = ["--dry-run", "--cancel"];
const VALUED: [&str; 4] = ["--guard", "--say", "--reap", "--by"];

const GRACE_MS: f64 = 2000.0;
const GUARD_LIMIT: Duration = Duration::from_millis(30_000);
/// THE KEEPER: the watcher's parent, which alone knows how it ended. Both command lines hold `--after-turn`, the record's
/// path and the word a Node tool looks for.
const KEEPER: &str = "\"$0\" relay --after-turn \"$1\" relay.mjs; rc=$?; exec \"$0\" relay --kept \"$1\" \"$rc\" \"$2\"";

enum Stop {
    /// `relay: <why>` on stderr, and the exit
    Refused(Js, i32),
    Threw(Fail),
}

impl From<Fail> for Stop {
    fn from(e: Fail) -> Stop {
        Stop::Threw(e)
    }
}

fn die<T>(why: Js) -> Result<T, Stop> {
    Err(Stop::Refused(why, 2))
}

fn die_with<T>(why: Js, code: i32) -> Result<T, Stop> {
    Err(Stop::Refused(why, code))
}

/// The screen's verdict, and its last lines.
pub struct Seen {
    pub reading: Reading,
    pub tail: Option<Vec<Js>>,
}

/// `s.replace(/\x1b\[[0-9;:?]*[ ]?[A-Za-z]/g, "")`
fn bare(s: &[u16]) -> Js {
    let mut out = Js::new();
    let mut rest = s;
    while let Some((&c, after)) = rest.split_first() {
        let sequence = (c == 0x1b && after.first() == Some(&0x5b)).then(|| {
            let mut i = 1;
            while after.get(i).is_some_and(|&c| (0x30..=0x39).contains(&c) || c == 0x3b || c == 0x3a || c == 0x3f) {
                i += 1;
            }
            if after.get(i) == Some(&0x20) {
                i += 1;
            }
            after.get(i).is_some_and(|&c| (0x41..=0x5a).contains(&c) || (0x61..=0x7a).contains(&c)).then_some(i + 1)
        });
        match sequence.flatten() {
            Some(n) => rest = after.get(n..).unwrap_or_default(),
            None => {
                out.push(c);
                rest = after;
            }
        }
    }
    out
}

/// The screen's verdict, or why it could not be read: NOT KNOWING IS NOT "AT REST".
fn at_rest(win: &Window, reader: &dyn crate::host::Rung, alt: bool) -> Seen {
    match terminal::screen(win) {
        Err(why) => Seen { reading: Reading::none(cat!["the screen could not be read (", why, ")"]), tail: None },
        Ok(shown) => {
            let plain: Js = bare(&shown).into_iter().filter(|&c| c != 0x0d).collect();
            let lines: Vec<&[u16]> = text::split(&plain, '\n').filter(|l| !text::trim(l).is_empty()).collect();
            let tail = lines.iter().skip(lines.len().saturating_sub(6)).map(|l| l.to_vec()).collect();
            Seen { reading: cursor_counts(reader.at_rest(&shown), alt), tail: Some(tail) }
        }
    }
}

/// The declared handoff as a guard: the command a person could run, which here is a call.
fn declared_guard(agent: &[u16]) -> Js {
    let program = ours::own("relay-guard").get_program().to_os_string();
    cat![sq(&files::name(&program)), " relay-guard --agent ", sq(agent)]
}

fn first_line(stderr: &[u16]) -> Option<Js> {
    let said = text::trim(stderr);
    let first = text::split(&said, '\n').next().filter(|l| !l.is_empty())?;
    Some(text::head(first, 160).to_vec())
}

/// `relay-guard --agent <x>` from `cwd`: its exit and its stderr.
fn call_guard(agent: &[u16], cwd: &[u16]) -> Option<(i32, Js)> {
    let back = std::env::current_dir().ok()?;
    std::env::set_current_dir(files::os(cwd)).ok()?;
    let mut said = Out::default();
    let code = guard::run(&[text::j("--agent"), agent.to_vec()], &mut said);
    let _ = std::env::set_current_dir(back);
    Some((code, said.errors()))
}

/// Each guard run in the agent's folder: empty when all passed, else what failed.
fn run_guards(guards: &[Js], cwd: &[u16]) -> Vec<Js> {
    let mut failed = Vec::new();
    for g in guards {
        // the bus's own declared guard, by the words this program writes it in
        let declared = g.strip_suffix(text::j("'").as_slice()).and_then(|rest| {
            let at = rest.windows(9).position(|w| text::eq(w, " --agent "))?;
            let agent = rest.get(at + 10..)?.to_vec();
            (g == &declared_guard(&agent)).then_some(agent)
        });
        let (status, how, stderr) = match declared.and_then(|agent| call_guard(&agent, cwd)) {
            Some((code, stderr)) => (Some(code), None, stderr),
            None => {
                let mut c = Command::new("sh");
                c.args(["-c".into(), files::os(g).into_os_string()]).current_dir(files::os(cwd));
                let r = procs::spawn_sync(c, Limits::read(GUARD_LIMIT));
                (r.status, r.error, text::from_bytes(&r.stderr))
            }
        };
        if status != Some(0) {
            let what = match how {
                Some(code) => cat!["did not finish (", text::j(code), ")"],
                None => cat!["exit ", status.map_or_else(|| text::j("null"), |s| cat![s])],
            };
            let tail = first_line(&stderr).map_or_else(Js::new, |l| cat![": ", l]);
            failed.push(cat!["`", g, "` ", what, tail]);
        }
    }
    failed
}

// ── the command line ────────────────────────────────────────────────────────────────────────────────────────────────

fn position(args: &[Js], flag: &str) -> Option<usize> {
    args.iter().position(|a| text::eq(a, flag))
}

fn option(args: &[Js], flag: &str) -> Option<Js> {
    position(args, flag).and_then(|i| args.get(i + 1)).cloned()
}

fn every(args: &[Js], flag: &str) -> Vec<Js> {
    args.iter().zip(args.iter().skip(1)).filter(|(a, _)| text::eq(a, flag)).map(|(_, v)| v.clone()).collect()
}

/// `grammar::refusal` with a mode: a flag of another mode of this call is refused too (the shared one has no such rule).
fn refusal(args: &[Js], allowed: &[&str]) -> Option<Js> {
    let among = |a: &[u16], list: &[&str]| list.iter().any(|f| text::eq(a, f));
    let mut why: Vec<Js> = Vec::new();
    let mut before: Option<&Js> = None;
    for (i, a) in args.iter().enumerate() {
        let valued = before.filter(|b| among(b, &VALUED));
        before = Some(a);
        if let Some(flag) = valued {
            if a.first() == Some(&0x2d) {
                why.push(cat![flag, " needs a value, and ", a, " is a flag"]);
            }
            continue;
        }
        match a.first() {
            Some(&c @ (0x2010..=0x2015 | 0x2212)) => {
                let what = match c {
                    0x2013 => text::j("an en dash"),
                    0x2014 => text::j("an em dash"),
                    _ => text::j(&format!("U+{c:x}")),
                };
                why.push(cat![a, " starts with ", what, ", not \"--\""]);
            }
            Some(0x2d) => {
                if !among(a, &KNOWN) && !among(a, &VALUED) {
                    why.push(cat!["unknown flag ", a]);
                } else if !among(a, allowed) {
                    why.push(cat!["unknown flag ", a, " in this call (it belongs to another mode)"]);
                }
            }
            _ => why.push(cat!["unexpected argument ", a, " (this tool takes no bare words)"]),
        }
        if among(a, &VALUED) && i + 1 == args.len() {
            why.push(cat![a, " needs a value"]);
        }
    }
    (!why.is_empty()).then(|| cat!["relay: ", text::join(&why, "; "), " - nothing was done. relay.mjs --help"])
}

/// `toolbox relay ...`
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    if position(args, "--help").is_some() {
        out.line(&text::j(HELP));
        return 0;
    }
    let first = args.first().map(Vec::as_slice).unwrap_or_default();
    if text::eq(first, "--after-turn") {
        return watch::after_turn(args);
    }
    if text::eq(first, "--kept") {
        return kept(args);
    }
    let allowed: &[&str] = if text::eq(first, "--reap") {
        &["--reap", "--by"]
    } else if position(args, "--cancel").is_some() {
        &["--cancel"]
    } else {
        &["--dry-run", "--guard", "--say"]
    };
    if let Some(why) = refusal(args, allowed) {
        out.error(&why);
        return 2;
    }
    if text::eq(first, "--reap") {
        return reap(args, out);
    }
    match arm(args, out) {
        Ok(()) => 0,
        Err(Stop::Refused(why, code)) => {
            out.error(&cat!["relay: ", why]);
            code
        }
        Err(Stop::Threw(e)) => {
            out.error(&e.msg);
            1
        }
    }
}

fn signal_name(n: i64) -> Option<&'static str> {
    const NAMES: [&str; 31] = [
        "SIGHUP", "SIGINT", "SIGQUIT", "SIGILL", "SIGTRAP", "SIGIOT", "SIGBUS", "SIGFPE", "SIGKILL", "SIGUSR1", "SIGSEGV", "SIGUSR2", "SIGPIPE", "SIGALRM", "SIGTERM", "SIGSTKFLT", "SIGCHLD", "SIGCONT", "SIGSTOP", "SIGTSTP",
        "SIGTTIN", "SIGTTOU", "SIGURG", "SIGXCPU", "SIGXFSZ", "SIGVTALRM", "SIGPROF", "SIGWINCH", "SIGPOLL", "SIGPWR", "SIGSYS",
    ];
    usize::try_from(n - 1).ok().and_then(|i| NAMES.get(i)).copied()
}

/// `toolbox relay --kept <record> <rc> <armed_at>`: the keeper saw its watcher end.
fn kept(args: &[Js]) -> i32 {
    let at = |i: usize| args.get(i).cloned().unwrap_or_default();
    let (record, armed) = (at(1), at(3));
    let rc = args.get(2).map_or(f64::NAN, |a| text::to_number(a));
    let Some(rec) = records::read(&record) else { return 0 };
    // it wrote its end - the common case - or the record is another arming's now
    if !rec.truthy() || there(&rec, "relayed") || set(&rec, "ended_at") || rec.at("armed_at").and_then(Value::str) != Some(&armed) {
        return 0;
    }
    let root = paths::dirname(&paths::dirname(&paths::dirname(&record)));
    let cfg = config::load(&root).ok();
    let agent = paths::basename(&record, ".json");
    let how = if rc > 128.0 {
        let n = rc - 128.0;
        let name = signal_name(n as i64).filter(|_| n.fract() == 0.0).map_or_else(String::new, |s| format!(" ({s})"));
        let tail = cat![n, text::j(&name)];
        How { en: cat!["was killed by signal ", tail], fr: cat!["tué par le signal ", tail] }
    } else {
        let code = if rc.is_finite() { cat![rc] } else { text::j("?") };
        How { en: cat!["exited ", code, " without writing its end"], fr: cat!["sorti en ", code] }
    };
    let mut done = false;
    if let Some(cfg) = cfg.as_ref().filter(|c| c.has_agent(&agent)) {
        let r = Reap { root: &root, cfg, agent: &agent, record: &record, by: text::j("its keeper, the moment it ended") };
        done = matches!(ends::reap_one(&r, Some((&how, &armed))), Ok(Some(_)));
    }
    let rc = if rc.is_finite() { Value::Num(rc) } else { Value::Null };
    ends::reap_log(&root, vec![("by", string("keeper")), ("agent", Value::Str(agent)), ("rc", rc), ("did", string(if done { "ended it" } else { "nothing" }))]);
    0
}

/// `toolbox relay --reap <root> [--by <who>]`
fn reap(args: &[Js], out: &mut Out) -> i32 {
    let given = args.get(1).cloned().unwrap_or_default();
    let Ok(root) = std::fs::canonicalize(files::os(&config::resolve(&[&given]))) else { return 0 };
    let root = files::name(root.as_os_str());
    let Ok(cfg) = config::load(&root) else { return 0 };
    let dir = paths::join(&[&root, &text::j(".comm"), &text::j("relay")]);
    let Ok(names) = files::list(&dir) else { return 0 };
    let by = option(args, "--by").unwrap_or_else(|| text::j("a Stop hook"));
    let mut did: Vec<Js> = Vec::new();
    for f in names.iter().filter(|f| text::ends_with(f, ".json") && !text::ends_with(f, ".due.json")) {
        let agent = f.get(..f.len() - 5).unwrap_or_default();
        if !cfg.has_agent(agent) {
            continue;
        }
        let record = paths::join(&[&dir, f]);
        let r = Reap { root: &root, cfg: &cfg, agent, record: &record, by: by.clone() };
        if let Ok(Some(ended)) = ends::reap_one(&r, None) {
            did.push(agent.to_vec());
            let gone = ended.at("died").and_then(|d| d.at("session_gone")).is_some_and(Value::truthy);
            let who = if gone { " (its session is gone too: nobody told)" } else { ", the owner and the leader are told" };
            out.line(&cat!["relay: ", agent, "'s relay armed at ", ends::said(&ended, "armed_at"), " died without a word - its record says so now", text::j(who)]);
        }
    }
    // one line a run, whatever it did
    let did = if did.is_empty() { string("nothing") } else { Value::Arr(Arr(did.into_iter().map(Value::Str).collect())) };
    ends::reap_log(&root, vec![("by", string("reaper")), ("did", did)]);
    0
}

// ── the arming, inside the agent's own turn ─────────────────────────────────────────────────────────────────────────

/// Stop a live watcher WITH its keeper - their process group, which the keeper leads.
fn kill_watcher(pid: f64, record: &[u16]) -> bool {
    let group = files::read_text(&cat!["/proc/", pid, "/stat"]).ok().and_then(|s| {
        let after = s.iter().rposition(|&c| c == 0x29).and_then(|i| s.get(i + 2..))?;
        let field = text::split(after, ' ').nth(2)?;
        Some(text::to_number(field))
    });
    match group.filter(|g| *g > 1.0 && *g != f64::from(std::process::id()) && is_watcher(Some(&Value::Num(*g)), record)) {
        Some(g) => procs::terminate(-(g as i64)),
        None => procs::terminate(pid as i64),
    }
}

/// The watcher of this record that is alive, if any.
fn live_watcher(record: &[u16]) -> Option<f64> {
    let rec = records::read(record)?;
    let pid = rec.at("relay_pid");
    is_watcher(pid, record).then(|| whole_pid(pid)).flatten()
}

/// What a live watcher is doing, by its record's phase.
#[derive(PartialEq)]
enum Doing {
    Finished,
    Armed,
    Waiting,
    Typing,
}

fn doing(rec: &Value) -> Doing {
    if ended(rec) {
        return Doing::Finished;
    }
    match rec.at("phase") {
        None | Some(Value::Null) if set(rec, "box_wait_since") => Doing::Waiting,
        None | Some(Value::Null) => Doing::Armed,
        Some(p) if p.is("waiting for the turn that armed it to end") || p.is("checking its guards and its window") => Doing::Armed,
        Some(p) if p.is("waiting for its box") || p.is(GUARD_AGAIN_PHASE) => Doing::Waiting,
        _ => Doing::Typing,
    }
}

fn typing_now(rec: &Value, agent: &[u16], me: f64) -> Js {
    let phase = if set(rec, "phase") { ends::said(rec, "phase") } else { text::j("?") };
    if there(rec, "session") && rec.at("session").and_then(Value::number) != Some(me) {
        cat!["the relay armed before by ANOTHER session of '", agent, "' (pid ", ends::said(rec, "session"), ") is past its box, relaying its window right now (", phase, ") - nothing armed: two sessions share this agent's name; close one"]
    } else {
        cat!["the relay armed before is past its box, relaying this window right now (", phase, ") - nothing armed: this session is being cleared and given its first prompt; if that does not come, arm again in a moment"]
    }
}

fn hm(ms: f64) -> Js {
    let f = time::Zone::here().fields_at(ms);
    text::j(&format!("{:02}:{:02}:{:02}", f.hour, f.minute, f.second))
}

/// Why the registry does not know it, when the disk can say: a session started before the bus's hooks were written.
fn before_hooks(me: f64) -> Js {
    let look = || -> Option<Js> {
        let stat = files::read_text(&cat!["/proc/", me, "/stat"]).ok()?;
        let after = stat.iter().rposition(|&c| c == 0x29).and_then(|i| stat.get(i + 2..))?;
        let ticks = text::to_number(text::split(after, ' ').nth(19)?);
        let boot = files::read_text(&text::j("/proc/stat")).ok()?;
        let btime = text::split(&boot, '\n').find_map(|l| l.strip_prefix(text::j("btime ").as_slice()))?;
        let started = (text::to_number(btime) + ticks / 100.0) * 1000.0;
        let cwd = procs::cwd(&text::lossy(&cat![me]))?;
        let m = files::stat(&host::hook_stub(&cwd)).ok()?;
        use std::os::unix::fs::MetadataExt;
        let stub = time::mtime_ms(m.mtime(), m.mtime_nsec());
        (stub > started).then(|| {
            cat![
                "\n  This session started at ", hm(started), "; the bus's hook stub here was written at ", hm(stub), ", after it. ",
                host::words().product, " reads its hooks when a session starts, so this one has none of the bus's: no SessionStart (no registry ",
                "entry), no Stop (no mail handed over). Restart it once - /exit, then ", host::words().command, " in the same folder - and the relay works."
            ]
        })
    };
    look().unwrap_or_default()
}

struct Plan {
    me: f64,
    agent: Js,
    cwd: Js,
    root: Js,
    cfg: Config,
    record: Js,
    hit: Value,
}

/// Who asks: this session, as the registry knows it.
fn who_asks() -> Result<Plan, Stop> {
    let command = host::words().command;
    let me = registry::own_session();
    if me == 0.0 {
        return die(cat!["this is not running inside a ", command, " session (no '", command, "' ancestor of pid ", std::process::id(), ") - there is no session here to relay"]);
    }
    // A SESSION RELAYS ITSELF, NEVER THE ONE THAT SPAWNED IT
    let (mut p, mut i) = (records::parent_of(me), 0);
    while p > 1.0 && i < 32 {
        if host::is_session(&records::argv0(p)) {
            return die(cat!["REFUSING: session ", me, " runs inside another ", command, " session (pid ", p, ") - a subprocess relays nobody; only the session the window runs may relay itself"]);
        }
        p = records::parent_of(p);
        i += 1;
    }
    let line = records::command_line(&cat![me]).unwrap_or_default();
    let words: Vec<Js> = text::split(&line, '\0').map(<[u16]>::to_vec).collect();
    if host::print_run(&words) {
        return die(cat!["REFUSING: session ", me, " is a '", command, " -p' run - it has no prompt to type into"]);
    }
    let hit = registry::lookup(me)?;
    if !json::truthy(hit.at("ok")) {
        return die(cat!["the session registry cannot name this session's transcript (", js::shown(hit.at("why"))?, "), so neither the end of this turn nor the ", host::words().fresh, " could be proved - nothing armed", before_hooks(me)]);
    }
    let Some(agent) = hit.at("agent").filter(|a| a.truthy()) else { return die(cat!["the registry entry for session ", me, " names no agent - nothing armed"]) };
    let agent = js::shown(Some(agent))?;
    let cwd = procs::cwd(&text::lossy(&cat![me]));
    let root = cwd.as_ref().and_then(|c| config::find_root(c));
    let (Some(cwd), Some(root)) = (cwd.clone(), root) else {
        return die(cat!["no project above this session's folder (", cwd.unwrap_or_else(|| text::j("null")), "): no .comm/config.json - nothing armed"]);
    };
    let cfg = match config::load(&root) {
        Ok(cfg) => cfg,
        Err(e) => return die(cat![e.msg, " - nothing armed"]),
    };
    if !cfg.has_agent(&agent) {
        let file = paths::join(&[&root, &text::j(".comm"), &text::j("config.json")]);
        return die(cat!["'", agent, "' is not on the roster in ", file, " - nothing armed"]);
    }
    let record = paths::join(&[&root, &text::j(".comm"), &text::j("relay"), &cat![agent, ".json"]]);
    Ok(Plan { me, agent, cwd, root, cfg, record, hit })
}

fn cancel(p: &Plan, out: &mut Out) -> Result<(), Stop> {
    let (agent, record) = (&p.agent, &p.record);
    if live_watcher(record).is_none() {
        return die_with(cat!["nothing is armed for '", agent, "' - no live relay in ", record], 1);
    }
    // UNDER THE RECORD'S LOCK, the kill and the write
    let Some(_lock) = RecordLock::take(record, 3000.0) else { return die_with(cat!["the relay of '", agent, "' is being ended by somebody else right now - read ", record], 4) };
    let pid = live_watcher(record);
    let mut rec = records::read(record).unwrap_or_else(|| Value::Obj(Obj::new()));
    let ended_why = |r: &Value| {
        let how = if set(r, "relayed") {
            text::j("relayed")
        } else if set(r, "refused") {
            ends::said(r, "refused")
        } else if set(r, "cancelled") {
            ends::said(r, "cancelled")
        } else {
            text::j("see its record")
        };
        cat!["it ended on its own a moment ago: ", how]
    };
    let Some(pid) = pid.filter(|_| !ended(&rec)) else { return die_with(ended_why(&rec), 4) };
    if !kill_watcher(pid, record) {
        return die_with(cat!["the armed relay (pid ", pid, ") could not be stopped: ESRCH"], 4);
    }
    // what it typed, read AFTER the kill
    let armed = rec.at("armed_at").cloned();
    if let Some(now) = records::read(record) {
        rec = now;
    }
    // AND IF IT ENDED ON ITS OWN BETWEEN THE FIRST READ AND THE KILL, its end stands
    if registry::strict(rec.at("armed_at"), armed.as_ref()) && ended(&rec) {
        if matches!(rec.at("relayed"), Some(Value::Bool(false))) && !end_logged(record, &rec) {
            log_end(record, &records::merged(Some(rec.clone()), vec![("logged_by", string("the --cancel that killed it as it ended"))]));
        }
        return die_with(ended_why(&rec), 4);
    }
    let got = reached(&rec);
    // told_at: the agent cancelled it itself, so its Stop hook has nothing to tell it
    let at = || Value::Str(records::now());
    let cancelled = Value::Str(cat!["relay.mjs --cancel - ", got.en]);
    let end = records::merged(Some(rec), vec![("relay_pid", Value::Null), ("relayed", Value::Bool(false)), ("cancelled", cancelled), ("ended_at", at()), ("told_at", at())]);
    if records::write_whole(record, &end).is_ok() {
        log_end(record, &end);
    }
    let typed = if text::eq(&got.en, NOTHING) { text::j("nothing was typed") } else { got.en };
    out.line(&cat!["relay: cancelled - the relay of '", agent, "' (pid ", pid, ") was stopped; ", typed]);
    Ok(())
}

fn arm(args: &[Js], out: &mut Out) -> Result<(), Stop> {
    let has = |f: &str| position(args, f).is_some();
    let p = who_asks()?;
    let (me, agent, record) = (p.me, p.agent.clone(), p.record.clone());
    if has("--cancel") {
        return cancel(&p, out);
    }
    // a relay types one program's clear into the window: not into another's. --cancel, above, stays
    let program = registry::program_for(Some(p.cfg.value()), &agent);
    if program == Some(host::OTHER_PROGRAM) {
        return die(cat!["REFUSING to relay '", agent, "': it runs on ", host::OTHER_PROGRAM, " (\"program\" in .comm/config.json), which is not supported yet, so nothing was armed or typed."]);
    }
    if program != Some(host::DEFAULT_PROGRAM) {
        return die(cat!["REFUSING to relay '", agent, "': its \"program\" in .comm/config.json cannot be read, so nothing was armed or typed. Fix that line first: node .comm/bin/config.mjs names it."]);
    }
    let armed_already = |out: &mut Out| out.line(&cat!["relay: already armed for '", agent, "' - it runs after this turn; `relay.mjs --cancel` disarms it"]);
    let mut replacing = None;
    if !has("--dry-run") && live_watcher(&record).is_some() {
        let live = records::read(&record);
        match live.as_ref().map_or(Doing::Armed, doing) {
            Doing::Typing => return die_with(typing_now(live.as_ref().unwrap_or(&Value::Null), &agent, me), 4),
            Doing::Armed => {
                armed_already(out);
                return Ok(());
            }
            // it was waiting for its box, and this is a new turn: replaced, once every check below has passed
            Doing::Waiting | Doing::Finished => replacing = live_watcher(&record),
        }
    }

    // the first prompt and the guards: the flags, then the project's word for this agent. A --guard only ADDS
    let conf = js::prop(p.cfg.at("relay"), &agent).filter(|c| c.truthy());
    let say = match option(args, "--say") {
        Some(s) => Some(s),
        None => conf.and_then(|c| c.str().or_else(|| c.at("say").and_then(Value::str))).cloned(),
    };
    let conf_guards: Vec<Js> = match conf.filter(|c| matches!(c, Value::Obj(_))).and_then(|c| c.at("guard")) {
        Some(Value::Str(g)) => vec![g.clone()],
        Some(Value::Arr(a)) => a.0.iter().filter_map(|g| g.str().cloned()).collect(),
        _ => Vec::new(),
    };
    // A DECLARED HANDOFF IS A GUARD: checked here and again before the clear
    let declared = conf.and_then(|c| c.at("handoff")).map(|_| declared_guard(&agent));
    let mut guards = every(args, "--guard");
    guards.extend(conf_guards);
    guards.extend(declared);
    let cfg_file = paths::join(&[&p.root, &text::j(".comm"), &text::j("config.json")]);
    let Some(say) = say.filter(|s| !text::trim(s).is_empty()) else {
        let lead = p.cfg.at("leader").filter(|l| l.truthy()).map_or_else(|| text::j("leader"), |l| js::shown(Some(l)).unwrap_or_default());
        let example = if agent == lead { "hey leader expert" } else { "<the sentence that resumes this agent's work>" };
        return die(cat!["no first prompt for '", agent, "': pass --say \"<what the fresh session is told first>\", or add it once to ", cfg_file, ":\n    \"relay\": {\"", agent, "\": \"", text::j(example), "\"}"]);
    };
    if let Some(bad) = rules::say_fault(&say) {
        return die(bad);
    }
    if guards.is_empty() {
        return die(cat![
            "no guard: pass --guard \"<a command that exits 0 only when your handoff is written>\" (repeatable), or add\n",
            "    \"relay\": {\"", agent, "\": {\"say\": ", json::quote(&say), ", \"guard\": \"<cmd>\"}}  to ", cfg_file, "\n",
            "  - or declare the handoff itself there, and the bus checks it: \"handoff\": {\"file\": \"<it>\", \"written\": 30} (relay-guard.mjs --help).\n",
            "  A relay with nothing proving the handoff is a ", host::words().fresh, " on faith: what survives it is only what was written down."
        ]);
    }
    // MAIL ALREADY WAITING CANCELS IT, ALWAYS: refused here, while the agent can still act on it
    let inbox = paths::join(&[&p.root, &text::j(".comm"), &text::j("inbox"), &agent]);
    let link = |d: &[u16]| files::lstat(d).map(|m| m.file_type().is_symlink());
    let waiting = if link(&inbox) == Some(false) && link(&paths::dirname(&inbox)) == Some(false) {
        let names = files::list(&inbox).unwrap_or_default();
        names.iter().filter(|n| text::ends_with(n, ".json") && files::lstat(&paths::join(&[&inbox, n])).is_some_and(|m| m.is_file())).count()
    } else {
        0
    };
    if waiting > 0 {
        return die_with(cat![
            waiting, " message(s) wait for '", agent, "' - this turn's Stop hook would hand them over, the turn would resume, and that ",
            "cancels a relay: nothing armed.\n  Read them (node .comm/bin/comm.mjs inbox names each file), dismiss them once read ",
            "(node .comm/bin/comm.mjs dismiss), then arm again as this turn's last act."
        ], 5);
    }
    let failed = run_guards(&guards, &p.cwd);
    if !failed.is_empty() {
        return die_with(cat!["a guard failed, so the handoff is not proved - nothing armed:\n  · ", text::join(&failed, "\n  · ")], 3);
    }

    let windows = terminal::windows()?;
    let (win, how) = match resolve_window(me, &windows) {
        Resolved::Found { win, how } => (win, how),
        Resolved::No { why } => return die(cat!["session ", me, " is in no ", terminal::words().window, " this user can see: ", why]),
    };
    if how != "foreground process" {
        return die(cat!["REFUSING: session ", me, " reaches window ", win.id_text(), " only as \"", how, "\", not as its foreground process - that is what a subprocess of the real session looks like"]);
    }
    let transcript = p.hit.at("transcript").and_then(Value::str).cloned().unwrap_or_default();
    let offset = match files::stat(&transcript) {
        Ok(m) => m.len(),
        Err(e) => return die(cat!["this session's transcript cannot be read (", text::j(e.code.as_deref().unwrap_or("undefined")), ") - nothing armed"]),
    };
    let armed_at = records::now();
    let mut state = Obj::new();
    state.put_str("agent", &agent);
    state.put("session", Value::Num(me));
    state.put_str("cwd", &p.cwd);
    if let Some(id) = &win.id {
        state.put("window", id.clone());
    }
    state.put_str("sock", &win.sock);
    state.put_str("transcript", &transcript);
    state.put("armed_offset", Value::Num(offset as f64));
    state.put_str("say", &say);
    state.put("guards", Value::Arr(Arr(guards.iter().map(|g| Value::Str(g.clone())).collect())));
    state.put_str("armed_at", &armed_at);
    state.put("relay_pid", Value::Null);
    state.put("relayed", Value::Null);

    if has("--dry-run") {
        let pid = text::lossy(&cat![me]);
        let seen = at_rest(&win, host::rung_of(&pid), win.alt).reading;
        let mut all = records::copy(&state);
        all.put("would_arm", Value::Bool(true));
        all.put("screen_now", if seen.ok { string("at rest, empty") } else { seen.why.map_or(Value::Null, Value::Str) });
        out.line(&js::stringify(&Value::Obj(all), 1)?);
        return Ok(());
    }
    files::mkdirs(&paths::dirname(&record))?;
    // THE RECORD'S LOCK from here to the new record. Not had within 3 s: armed all the same
    let locked = RecordLock::take(&record, 3000.0);
    // THE RECORD THIS ONE REPLACES
    let mut before = records::read(&record).filter(Value::truthy);
    let mut previously = Js::new();
    // "ALREADY ARMED", DECIDED AGAIN UNDER THE LOCK
    if let Some(b) = before.as_ref().filter(|b| !ended(b) && is_watcher(b.at("relay_pid"), &record)) {
        match doing(b) {
            Doing::Waiting => replacing = whole_pid(b.at("relay_pid")),
            Doing::Typing => return die_with(typing_now(b, &agent, me), 4),
            _ => {
                armed_already(out);
                return Ok(());
            }
        }
    }
    if let Some(b) = before.clone().filter(|b| !ended(b)) {
        let alive = |pid: f64| is_watcher(Some(&Value::Num(pid)), &record);
        if let Some(pid) = replacing.filter(|&pid| alive(pid)) {
            kill_watcher(pid, &record);
            // what it typed, read AFTER the kill
            let mut b = b;
            if let Some(n) = records::read(&record).filter(|n| registry::strict(n.at("armed_at"), b.at("armed_at"))) {
                before = Some(n.clone());
                b = n;
            }
            if !ended(&b) {
                let waited = if b.at("phase").is_some_and(|x| x.is(GUARD_AGAIN_PHASE)) { "waited to read its guard again" } else { "waited for its box" };
                let why = cat!["replaced by a new arming while it ", text::j(waited), " - ", reached(&b).en];
                let at = || Value::Str(records::now());
                let end = records::merged(Some(b), vec![("relayed", Value::Bool(false)), ("relay_pid", Value::Null), ("ended_at", at()), ("cancelled", Value::Str(why)), ("told_at", at())]);
                records::write_whole(&record, &end)?;
                log_end(&record, &end);
            } else if matches!(b.at("relayed"), Some(Value::Bool(false))) && !end_logged(&record, &b) {
                log_end(&record, &records::merged(Some(b), vec![("logged_by", string("the arming that replaced it - its watcher was killed as it ended"))]));
            }
        } else if !is_watcher(b.at("relay_pid"), &record) {
            let err = ends::err_tail(&record);
            let got = reached(&b);
            let pid = if there(&b, "relay_pid") { ends::said(&b, "relay_pid") } else { text::j("none") };
            let at = || Value::Str(records::now());
            let mut died = Obj::new();
            died.put("seen_at", at());
            died.put("by", string("its own next arming"));
            died.put("pid", b.at("relay_pid").cloned().unwrap_or(Value::Null));
            if !err.is_empty() {
                died.put_str("stderr", &err);
            }
            let refused = cat!["its watcher (pid ", pid, ") is gone and wrote nothing about why, ", got.where_, " - ", got.en];
            previously = cat!["\n  ⚠ Your previous relay (armed ", ends::said(&b, "armed_at"), ") died without a word, ", got.where_, " - ", got.en, ". Logged: ", log_path(&record)];
            let end = records::merged(Some(b), vec![("relayed", Value::Bool(false)), ("relay_pid", Value::Null), ("ended_at", at()), ("refused", Value::Str(refused)), ("died", Value::Obj(died))]);
            log_end(&record, &end);
        }
    }
    // the wakes of the refusals before this arming, kept until a relay happens
    if let Some(b) = before.as_ref().filter(|b| !matches!(b.at("relayed"), Some(Value::Bool(true)))) {
        let woken = ends::woken_lately(b);
        if !woken.is_empty() {
            state.put("woken", Value::Arr(Arr(woken)));
        }
    }
    // ITS STDERR IS KEPT, one run's worth
    let errors = std::fs::File::create(files::os(&ends::err_path(&record))).ok();
    let mut full = Value::Obj(state);
    records::write_whole(&record, &full)?;
    let mut keeper = Command::new("sh");
    let program = ours::own("relay").get_program().to_os_string();
    keeper.arg("-c").arg(KEEPER).arg(program).arg(files::os(&record)).arg(files::os(&armed_at));
    let watcher = records::detach(&keeper, errors);
    full = records::merged(Some(full), vec![("relay_pid", watcher.map_or(Value::Null, |p| Value::Num(f64::from(p))))]);
    records::write_whole(&record, &full)?;
    drop(locked);
    out.line(&cat![
        "relay: armed - ", GRACE_MS / 1000.0, " s after THIS turn ends, window ", win.id_text(), " gets ", host::words().fresh, ", then: ", say, "\n",
        "  Guards checked now and again just before: ", guards.len(), ". Write your last answer, then end your turn.\n",
        "  Anything that starts another turn first cancels it (`relay.mjs --cancel` does too). Every step lands in ", record, ".", previously
    ]);
    Ok(())
}
