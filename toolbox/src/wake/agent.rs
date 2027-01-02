//! The doorbell for one session (`wakeAgent` of bin/wake.mjs): every refusal first, then one typist at the window, the box
//! read, and only then keys, proved. With it, what it leaves: the quiet period's record, the history of rings, the mark of a
//! program nobody reads, and the notice to the owner outside the window.

use super::bus::{bus_text, FRESH_NUDGE, NUDGE};
use super::lock;
use super::read::{clear_fresh, fresh_decision, read_turn, Fresh, TurnRead};
use super::reading::{cursor_counts, may_hide, owner_why, same_text, Reading};
use super::typing::{erase_own, failed, type_and_prove, Erasing, Typist, Typing, LANDING_MS, TAKEN_MS};
use crate::host::{self, Keys, Record, Rung};
use crate::json::{self, Arr, Obj, Value};
use crate::procs::{self, Limits};
use crate::terminal::{self, Sent, Window};
use crate::text::{self, Js};
use crate::{files, paths, registry, sha1, time, Fail};
use std::process::Command;
use std::time::Duration;

/// A doorbell rung twice a second is a fault.
const QUIET_MS: f64 = 120_000.0;
pub const FRESH_CONFIRM_MS: f64 = 4000.0;
const HISTORY_MAX: u64 = 1 << 20;
pub const NOTIFY_MS: u64 = 5000;

const UNREAD_OWNER: &str = "son \"program\" dans .comm/config.json est illisible (node .comm/bin/config.mjs dit pourquoi)";

pub fn sleep(ms: f64) {
    std::thread::sleep(Duration::from_secs_f64(ms.max(0.0) / 1000.0));
}

fn string(s: &str) -> Value {
    Value::Str(text::j(s))
}

fn yes() -> Value {
    Value::Bool(true)
}

fn no() -> Value {
    Value::Bool(false)
}

fn num(x: f64) -> Value {
    Value::Num(x)
}

pub fn iso(ms: f64) -> Value {
    Value::Str(time::to_iso(ms))
}

fn wake_dir(root: &[u16]) -> Js {
    paths::join(&[root, &text::j(".comm"), &text::j("wake")])
}

fn line_of(v: &Value) -> Option<Js> {
    json::stringify(v, 0).map(|s| cat![s, "\n"])
}

// ── the window ──────────────────────────────────────────────────────────────────────────────────────────────────────

/// The screen of a window, read now. A screen that cannot be read is NOT at rest.
pub fn screen_at_rest(win: &Window, host: &dyn Rung) -> Reading {
    match terminal::screen(win) {
        Ok(shown) => cursor_counts(host.at_rest(&shown), win.alt),
        Err(why) => Reading::none(cat!["its screen could not be read (", why, ")"]),
    }
}

/// A real window being typed in.
pub struct Live<'a> {
    pub win: &'a Window,
    pub host: &'static dyn Rung,
}

impl Typist for Live<'_> {
    fn read(&mut self) -> Reading {
        screen_at_rest(self.win, self.host)
    }
    fn send(&mut self, typed: &[u16]) -> Sent {
        terminal::send(self.win, typed)
    }
    fn now(&mut self) -> f64 {
        time::now_ms()
    }
    fn sleep(&mut self, ms: f64) {
        sleep(ms);
    }
    fn keys(&self) -> &'static Keys {
        self.host.keys()
    }
}

// ── which window ────────────────────────────────────────────────────────────────────────────────────────────────────

fn parent_of(pid: f64) -> f64 {
    let Ok(stat) = std::fs::read(format!("/proc/{}/stat", text::number(pid))) else { return 0.0 };
    let stat = String::from_utf8_lossy(&stat);
    let from = stat.rfind(')').map_or(1, |i| i + 2);
    let n = text::to_number(&text::j(stat.get(from..).unwrap_or_default().split(' ').nth(1).unwrap_or("")));
    if n.is_nan() {
        0.0
    } else {
        n
    }
}

#[derive(Debug)]
pub enum Resolved {
    Found { win: Window, how: &'static str },
    No { why: Js },
}

/// Which window is this pid running in? By the processes, never by a title; and a session a session started has none.
pub fn resolve_window(pid: f64, wins: &[Window]) -> Resolved {
    if pid == 0.0 || pid.is_nan() {
        return Resolved::No { why: text::j("no pid to resolve") };
    }
    let mut chain = Vec::new();
    let mut p = pid;
    while chain.len() < 32 && p > 1.0 {
        chain.push(p);
        p = parent_of(p);
    }
    let among = |v: &Value, list: &[f64]| matches!(v, Value::Num(n) if list.contains(n));
    let direct = wins.iter().find(|w| w.fg.iter().any(|v| among(v, &[pid])));
    let found = direct.or_else(|| wins.iter().find(|w| w.shell_pid.as_ref().is_some_and(|s| among(s, &chain))));
    let Some(win) = found else {
        let window = terminal::words().window;
        return Resolved::No { why: cat!["pid ", pid, " is in no ", window, " on any of ", wins.len(), " window(s) this user can see"] };
    };
    // from the pid up to the window's shell, both included; a shell not found above the pid leaves nothing to judge
    let upto = win.shell_pid.as_ref().and_then(|s| chain.iter().position(|&p| among(s, &[p]))).map_or(0, |i| i + 1);
    let sessions: Vec<f64> = chain.iter().take(upto).copied().filter(|&p| host::is_session(&host::name_of(&text::number(p)))).collect();
    if let Some(&behind) = sessions.get(1) {
        let command = host::words().command;
        let why = cat!["pid ", pid, " is running INSIDE window ", win.id_text(), " behind another ", command, " session (pid ", behind,
            "): a session a session started has no window of its own, and what is typed there reaches that other one"];
        return Resolved::No { why };
    }
    Resolved::Found { win: win.clone(), how: if direct.is_some() { "foreground process" } else { "ancestor of the window's shell" } }
}

// ── the runtime's record ────────────────────────────────────────────────────────────────────────────────────────────

/// Does the runtime keep a record of this session? None: it cannot say.
pub fn runtime_record(pid: f64) -> Option<bool> {
    let pid = text::number(pid);
    match host::rung_of(&pid).record(&pid) {
        Record::Unknown => None,
        Record::Absent => Some(false),
        Record::Found { mine, .. } => Some(mine),
    }
}

/// Is this session stopped on a dialog, by its own record? Never a guess.
pub fn runtime_waiting(pid: f64) -> bool {
    let pid = text::number(pid);
    matches!(host::rung_of(&pid).record(&pid), Record::Found { waiting: true, .. })
}

// ── the owner ───────────────────────────────────────────────────────────────────────────────────────────────────────

/// `x.replace(/\0/g, "")`
fn no_nul(s: &[u16]) -> Js {
    s.iter().copied().filter(|&c| c != 0).collect()
}

/// `JSON` value as `String(x)`.
fn shown(v: &Value) -> Js {
    json::string_of(Some(v)).unwrap_or_else(|| text::j("[object Object]"))
}

fn run_notice(argv: &[Value]) -> Value {
    let mut words = argv.iter().map(|a| no_nul(&shown(a)));
    let program = words.next().unwrap_or_default();
    if program.is_empty() {
        return string("threw: ERR_INVALID_ARG_VALUE");
    }
    let mut c = Command::new(files::os(&program));
    c.args(words.map(|a| files::os(&a)));
    let r = procs::spawn_sync(c, Limits { kill: true, ..Limits::ignored(Duration::from_millis(NOTIFY_MS)) });
    match r.error {
        Some(code) => string(code),
        None => r.status.map_or(Value::Null, |s| num(f64::from(s))),
    }
}

/// Tell the owner, outside the window: the project's `notify` command, else the desktop's. It carries the agent and the
/// reason, never what is in the box. `burst`: in the record, written before the command runs too.
pub fn notify_owner(root: &[u16], cfg: Option<&Value>, agent: &[u16], what: &[u16], burst: Option<&Value>) -> Value {
    let line = no_nul(&cat![paths::basename(root, ""), " / ", agent, " : ", what]);
    let custom = match cfg.and_then(|c| c.at("notify")) {
        Some(Value::Arr(a)) if !a.0.is_empty() => Some(a.0.clone()),
        _ => None,
    };
    let argv: Vec<Value> = match &custom {
        Some(own) => own.iter().cloned().chain([Value::Str(line)]).collect(),
        None => ["notify-send", "-u", "critical", "-a", bus_name!(), bus_name!()].into_iter().map(string).chain([Value::Str(line)]).collect(),
    };
    let command = argv.first().cloned().unwrap_or(Value::Null);
    let log = |at: Value, answered: Value, ended: Option<Value>| {
        let mut o = Obj::new();
        o.put("at", at);
        o.put_str("agent", agent);
        o.put_str("what", what);
        o.put("command", command.clone());
        o.put("answered", answered);
        if let Some(burst) = burst.filter(|b| b.truthy()) {
            o.put("burst", burst.clone());
        }
        if let Some(ended) = ended {
            o.put("ended", ended);
        }
        if files::mkdirs(&wake_dir(root)).is_ok() {
            if let Some(line) = line_of(&Value::Obj(o)) {
                let _ = files::append(&paths::join(&[&wake_dir(root), &text::j("notified.jsonl")]), &line);
            }
        }
    };
    let at = time::to_iso(time::now_ms());
    let burst_said = burst.is_some_and(Value::truthy);
    if burst_said {
        log(Value::Str(at.clone()), string("running"), None);
    }
    // a project under the temp folder is a test's: the default command never runs for it
    let tests = [lock::tmp_dir(), text::j("/tmp")].iter().any(|d| root.starts_with(&cat![d, "/"]));
    let answered = if custom.is_some() || !tests { run_notice(&argv) } else { string("not run: a test's project") };
    if burst_said {
        log(Value::Str(at), answered.clone(), Some(iso(time::now_ms())));
    } else {
        log(iso(time::now_ms()), answered.clone(), None);
    }
    answered
}

// ── a "program" nobody can read ─────────────────────────────────────────────────────────────────────────────────────

fn mark_of(root: &[u16], agent: &[u16]) -> Js {
    paths::join(&[&wake_dir(root), &text::j("program"), agent])
}

/// The owner is told once for each value written there.
fn tell_program(root: &[u16], cfg: Option<&Value>, agent: &[u16], watcher: bool) {
    let written = cfg.and_then(|c| c.at("program")).and_then(|p| json::stringify(p, 0)).unwrap_or_default();
    let digest = sha1::sha1_hex(text::lossy(&written).as_bytes());
    let mark = cat![mark_of(root, agent), ".", digest.get(..8).unwrap_or_default()];
    let made = files::mkdirs(&paths::dirname(&mark)).is_ok() && files::create_new(&mark).is_ok();
    // no mark can be made here: a hook's ring tells all the same, a watcher would tell at every one of its looks
    if !made && (files::exists(&mark) || watcher) {
        return;
    }
    let what = cat![UNREAD_OWNER, " : aucune cloche n'est tapée dans sa fenêtre, son courrier attend"];
    notify_owner(root, cfg, agent, &what, None);
}

fn forget_program(root: &[u16], agent: &[u16]) {
    let of = mark_of(root, agent);
    let folder = paths::dirname(&of);
    let mine = cat![paths::basename(&of, ""), "."];
    let Ok(names) = files::list(&folder) else { return };
    for f in names {
        let Some(digits) = f.strip_prefix(mine.as_slice()) else { continue };
        let hex = |&c: &u16| matches!(c, 0x30..=0x39 | 0x61..=0x66);
        if digits.len() == 8 && digits.iter().all(hex) && files::remove(&paths::join(&[&folder, &f])).is_err() {
            return;
        }
    }
}

// ── the records ─────────────────────────────────────────────────────────────────────────────────────────────────────

fn quiet_path(root: &[u16], agent: &[u16]) -> Js {
    paths::join(&[&wake_dir(root), &cat![agent, ".json"]])
}

/// The last ring typed for this agent, when a record holds one.
fn last_wake(root: &[u16], agent: &[u16]) -> Option<Value> {
    files::read(&quiet_path(root, agent)).ok().and_then(|b| json::parse(&b)).filter(Value::truthy)
}

fn note_wake(root: &[u16], agent: &[u16], rec: Value) {
    if files::mkdirs(&wake_dir(root)).is_ok() {
        if let Some(line) = line_of(&rec) {
            let _ = files::write(&quiet_path(root, agent), &line);
        }
    }
}

pub fn history_path(root: &[u16]) -> Js {
    paths::join(&[&wake_dir(root), &text::j("rings.jsonl")])
}

/// Who ran this: the parent's command line.
fn caller() -> Value {
    let pid = std::os::unix::process::parent_id();
    let Ok(line) = std::fs::read(format!("/proc/{pid}/cmdline")) else { return Value::Null };
    let line = text::from_bytes(&line);
    let words: Vec<&[u16]> = text::split(&line, '\0').filter(|w| !w.is_empty()).collect();
    let said = text::join(&words, " ");
    let said = text::head(&said, 160);
    if said.is_empty() {
        Value::Null
    } else {
        Value::Str(said.to_vec())
    }
}

/// THE RING HISTORY, append-only: every caller of a typed ring is in it. One generation kept past 1 MB.
pub fn note_ring(root: &[u16], mut rec: Obj) {
    let path = history_path(root);
    if files::mkdirs(&paths::dirname(&path)).is_err() {
        return;
    }
    if files::stat(&path).is_ok_and(|m| m.len() > HISTORY_MAX) {
        let _ = files::rename(&path, &paths::join(&[&paths::dirname(&path), &text::j("rings.1.jsonl")]));
    }
    rec.put("caller", caller());
    if let Some(line) = line_of(&Value::Obj(rec)) {
        let _ = files::append(&path, &line);
    }
}

// ── the doorbell ────────────────────────────────────────────────────────────────────────────────────────────────────

/// An object of `pairs`, in this order.
fn object(pairs: Vec<(&str, Value)>) -> Obj {
    let mut o = Obj::new();
    for (k, v) in pairs {
        o.put(k, v);
    }
    o
}

fn copy(o: &Obj) -> Obj {
    let mut out = Obj::new();
    for (k, v) in o.iter() {
        out.set(k.clone(), v.clone());
    }
    out
}

#[derive(Default)]
pub struct Ringing<'a> {
    pub dry_run: bool,
    pub turn: Option<TurnRead>,
    pub cfg: Option<&'a Value>,
    /// a `/clear` may still be typed by this run
    pub clear_allowed: bool,
    /// the ring that keeps looking: only it erases the bus's own text
    pub watcher: bool,
    pub age_ms: Option<f64>,
    pub min_context: Option<f64>,
    /// before the first key
    pub on_typing: Option<&'a mut dyn FnMut()>,
}

/// One result being made: `{agent, pid, sent, ..}`, then what the turn and rule 7 said.
struct Answer {
    agent: Js,
    pid: f64,
    seen: Obj,
    said: Obj,
}

impl Answer {
    fn start(&self, sent: bool) -> Obj {
        object(vec![("agent", Value::Str(self.agent.clone())), ("pid", num(self.pid)), ("sent", Value::Bool(sent))])
    }

    /// `{agent, pid, sent:false, ..more, ..seen, ..said}`
    fn with(&self, more: Vec<(&str, Value)>) -> Obj {
        let mut o = self.start(false);
        for (k, v) in more {
            o.put(k, v);
        }
        self.tail(&mut o);
        o
    }

    fn tail(&self, o: &mut Obj) {
        for (k, v) in self.seen.iter().chain(self.said.iter()) {
            o.set(k.clone(), v.clone());
        }
    }

    /// `{agent, pid, sent:false, ..more, ..seen, ..said, why}`
    fn refused(&self, more: Vec<(&str, Value)>, why: Js) -> Obj {
        let mut o = self.with(more);
        o.put("why", Value::Str(why));
        o
    }
}

struct Ring<'a> {
    root: &'a [u16],
    agent: &'a [u16],
    pid: f64,
    win: &'a Window,
    at: Js,
    record: Obj,
}

impl Ring<'_> {
    /// A ring attempted: the quiet period's record when `quiet`, and always a line of the history.
    fn done(&self, rang: bool, extra: Vec<(&str, Value)>, quiet: bool) {
        if quiet {
            let mut o = object(vec![("at", Value::Str(self.at.clone())), ("agent", Value::Str(self.agent.to_vec())), ("pid", num(self.pid))]);
            if let Some(id) = &self.win.id {
                o.put("window", id.clone());
            }
            note_wake(self.root, self.agent, Value::Obj(o));
        }
        let mut o = copy(&self.record);
        o.put("rang", Value::Bool(rang));
        for (k, v) in extra {
            o.put(k, v);
        }
        note_ring(self.root, o);
    }
}

fn window_of(o: &mut Obj, win: &Window, how: &str) {
    if let Some(id) = &win.id {
        o.put("window", id.clone());
    }
    o.put_str("socket", &win.sock);
    o.put("how", string(how));
}

fn why_of(r: &Reading) -> Js {
    r.why.clone().unwrap_or_else(|| text::j("undefined"))
}

fn since_parsed(at: Option<&Value>) -> f64 {
    json::string_of(at).and_then(|s| time::date_parse(&s)).unwrap_or(f64::NAN)
}

/// Ring one session, or say why not. The object it returns is what `wake --json` prints.
pub fn wake_agent(root: &[u16], agent: &[u16], pid: f64, wins: &[Window], mut o: Ringing) -> Result<Obj, Fail> {
    let cfg = o.cfg;
    let mut answer = Answer { agent: agent.to_vec(), pid, seen: Obj::new(), said: Obj::new() };
    // ITS PROGRAM: what is typed from here is for one program's box. Delivery at a turn's end is not this.
    let program = registry::program_for(cfg, agent);
    if program.is_some() && !o.dry_run {
        forget_program(root, agent);
    }
    if program != Some(host::DEFAULT_PROGRAM) {
        if program.is_none() && !o.dry_run {
            tell_program(root, cfg, agent, o.watcher);
        }
        let mut r = answer.start(false);
        r.put("program", string(program.unwrap_or("unreadable")));
        let why = match program {
            Some(_) => cat!["not rung: '", agent, "' runs on ", host::OTHER_PROGRAM,
                " (\"program\" in .comm/config.json), which is not supported yet, so nothing was typed into its window"],
            None => {
                r.put("ownerWhy", string(UNREAD_OWNER));
                cat!["not rung: '", agent, "' has a \"program\" in .comm/config.json that cannot be read (node .comm/bin/config.mjs says why), so nothing was typed into its window"]
            }
        };
        r.put("why", Value::Str(why));
        return Ok(r);
    }
    let prev = last_wake(root, agent);
    let pid_text = text::number(pid);
    if let Some(turn) = o.turn.as_ref().filter(|t| t.state == "busy") {
        let why = if runtime_waiting(pid) {
            cat!["mid-turn, not rung - a dialog waits for the owner to answer it (", turn.why, ")"]
        } else {
            cat!["mid-turn, not rung (", turn.why, ")"]
        };
        let mut r = answer.start(false);
        r.put("busy", yes());
        r.put("turn", string("busy"));
        r.put("why", Value::Str(why));
        return Ok(r);
    }
    // NEVER TYPE INTO A SESSION THAT HAS NOT STARTED: a startup dialog takes an Enter as its answer
    if let Some(turn) = o.turn.as_ref().filter(|t| t.state == "unknown" && t.unregistered) {
        if runtime_record(pid) == Some(false) {
            let mut r = answer.start(false);
            r.put("turn", string("unknown"));
            r.put_str("turnWhy", &turn.why);
            r.put("why", string("not started yet: no registry entry and no runtime record - a session at a startup dialog (trust, login) takes a typed Enter as its answer, and the trust dialog's default is 'No, exit'"));
            return Ok(r);
        }
    }
    // a recipient that took a turn AFTER the last ring and is idle again has consumed it
    let last_at = since_parsed(prev.as_ref().and_then(|p| p.at("at")));
    let answered = prev.is_some()
        && o.turn.as_ref().is_some_and(|t| matches!(t.state, "idle" | "ending") && matches!(&t.call, Some(Some(c)) if c.at > last_at));
    let now = time::now_ms();
    let quiet = (prev.is_some() && !answered && now - last_at < QUIET_MS).then(|| {
        let ago = text::round((now - last_at) / 1000.0);
        let mut r = answer.start(false);
        r.put("why", Value::Str(cat!["rung ", ago, "s ago and no turn taken since, quiet period is ", QUIET_MS / 1000.0, "s"]));
        r
    });
    let quiet = match quiet {
        Some(r) if !o.watcher => return Ok(r),
        q => q,
    };
    if let Some(turn) = &o.turn {
        answer.seen.put("turn", string(turn.state));
        answer.seen.put_str("turnWhy", &turn.why);
    }
    let fresh = |root| Fresh { now: None, age_ms: o.age_ms.unwrap_or(super::read::FRESH_AGE_MS), min_context: o.min_context.unwrap_or(super::read::FRESH_MIN_CONTEXT), root: Some(root) };
    // rule 7, decided on the same read rule 6 used
    let mut decision = fresh_decision(agent, cfg, o.turn.as_ref(), fresh(root));
    if decision.opted {
        answer.said.put_str("freshWhy", &decision.why);
    }
    let (win, how) = match resolve_window(pid, wins) {
        Resolved::Found { win, how } => (win, how),
        // rule 1: a refusal, never a hopeful match
        Resolved::No { why } => return Ok(answer.with(vec![("why", Value::Str(why))])),
    };
    if o.dry_run {
        let mut r = answer.start(false);
        r.put("dryRun", yes());
        window_of(&mut r, &win, how);
        r.put("wouldClear", Value::Bool(decision.clear));
        answer.tail(&mut r);
        return Ok(r);
    }
    // ONE TYPIST: everything from the screen read to the last key is inside this
    let what = cat!["a bell for ", agent];
    let _keyboard = match lock::hold_keyboard(&win.sock, &win.id_text(), &what) {
        Ok(held) => held,
        Err(holder) => return Ok(answer.with(vec![("ringing", yes()), ("why", Value::Str(cat!["not rung: ", holder, " is typing into its window right now"]))])),
    };
    // asked again inside the hold: a ring that typed and let go between the two reads has noted itself
    if let Some(in_hold) = last_wake(root, agent) {
        let same = |a: Option<&Value>, b: Option<&Value>| match (a, b) {
            (None, None) => true,
            (Some(a), Some(b)) => a.same(b),
            _ => false,
        };
        if prev.as_ref().is_none_or(|p| !same(in_hold.at("at"), p.at("at"))) {
            let ago = time::now_ms() - since_parsed(in_hold.at("at"));
            let ago = if ago.is_nan() { ago } else { ago.max(0.0) };
            return Ok(answer.with(vec![("ringing", yes()), ("why", Value::Str(cat!["not rung: another ring landed ", ago, " ms ago"]))]));
        }
    }
    let host = host::rung_of(&pid_text);
    let mut w = Live { win: &win, host };
    // NEVER TYPE INTO SOMEBODY'S WORDS. The sender is never told WHAT is typed there.
    let rest = w.read();
    let own = (!rest.ok && rest.typed).then(|| bus_text(rest.text.as_deref().unwrap_or_default(), may_hide(&rest))).flatten();
    // the Enter alone only on bells the box shows WHOLE
    let mut kept: Vec<Js> = Vec::new();
    if let Some(own) = own {
        let shown = rest.rows.unwrap_or(f64::NAN);
        if own.cut {
            let length = rest.text.as_ref().map_or(0, Vec::len);
            kept.push(cat!["cut (rows ", shown, ", ", own.bells, " whole bell(s), ", length, " chars)"]);
        }
        if may_hide(&rest) {
            kept.push(cat!["mayHide (rows ", shown, ", hiddenAbove ", rest.hidden_above.unwrap_or(0.0), ")"]);
        }
        if let Some(below) = rest.hidden_below.filter(|&n| n > 0.0) {
            kept.push(cat!["hiddenBelow ", below]);
        }
    }
    let own_unsent = own.is_some() && kept.is_empty();
    if own.is_none() {
        if let Some(q) = quiet {
            return Ok(q);
        }
    }
    if !rest.ok && own.is_none() {
        let mut more = vec![("notAtRest", yes())];
        if rest.dialog {
            more.push(("ownerWhy", owner_why(&rest).map_or(Value::Null, Value::Str)));
        }
        let what = if rest.typed { text::j("text is on its input line (a person typing, or a draft left there) - never typed into") } else { why_of(&rest) };
        return Ok(answer.refused(more, cat!["not rung, its input is not at rest: ", what]));
    }
    // ONE CLEAR PER RUN: a hook kills this at 10 s
    if decision.clear && !o.clear_allowed && own.is_none() {
        let why = cat!["a fresh restart is due (", decision.why, ") and this run already typed one - left for the next turn boundary, not rung cold"];
        return Ok(answer.with(vec![("deferred", yes()), ("why", Value::Str(why))]));
    }
    let at = time::to_iso(time::now_ms());
    let mut record = object(vec![("at", Value::Str(at.clone())), ("agent", Value::Str(agent.to_vec())), ("pid", num(pid))]);
    if let Some(id) = &win.id {
        record.put("window", id.clone());
    }
    record.put("turn", o.turn.as_ref().map_or(Value::Null, |t| string(t.state)));
    record.put("cleared", Value::Null);
    let mut ring = Ring { root, agent, pid, win: &win, at, record };
    // before the first key: a hook killed from here on leaves the ring that keeps looking behind it
    if let Some(on_typing) = o.on_typing.as_mut() {
        on_typing();
    }
    let keys = w.keys();
    // earlier bells are the WHOLE box: their Enter was lost, so the Enter alone goes
    let mut wiped = None;
    if own_unsent {
        let bells = own.map_or(0, |own| own.bells);
        let e = w.send(&text::j(keys.enter));
        if e.status != Some(0) {
            return Ok(answer.with(vec![("why", Value::Str(failed(&e)))]));
        }
        let t = w.now();
        let after = loop {
            let s = w.read();
            let after = if s.ok {
                "empty"
            } else if !s.typed {
                "unknown"
            } else if bus_text(s.text.as_deref().unwrap_or_default(), may_hide(&s)).is_some() {
                "stays"
            } else {
                "theirs"
            };
            if after == "empty" || after == "theirs" || w.now() - t >= TAKEN_MS {
                break after;
            }
            w.sleep(40.0);
        };
        if after == "theirs" {
            ring.done(false, vec![("text", string("enter")), ("mixed", yes())], false);
            return Ok(answer.with(vec![("notAtRest", yes()), ("mixed", yes()), ("why", string("not rung: somebody's words are in the box with the bell - both left alone"))]));
        }
        if after != "stays" {
            let mut extra = vec![("text", string("enter")), ("resubmitted", yes()), ("bells", num(bells as f64))];
            if after == "unknown" {
                extra.push(("unproved", yes()));
            }
            ring.done(true, extra, true);
            let mut r = answer.start(true);
            r.put("resubmitted", yes());
            if after == "unknown" {
                r.put("unproved", yes());
            }
            window_of(&mut r, &win, how);
            answer.tail(&mut r);
            return Ok(r);
        }
    }
    if let Some(own) = own {
        // a hook's 10 s could kill an erase half-way: only the ring that keeps looking erases
        if !o.watcher {
            let (key, value) = if own_unsent {
                ("enterStayed", cat!["the Enter was sent (send-text exit 0) and the bus's text still read ", TAKEN_MS, " ms later"])
            } else {
                ("kept", text::join(&kept, ", "))
            };
            let extra = vec![("stays", yes()), ("bells", num(own.bells as f64)), ("cut", Value::Bool(own.cut)), (key, Value::Str(value.clone()))];
            ring.done(false, extra, false);
            let why = string("not rung: the bus's own text is in its box and the ring that keeps looking clears it");
            return Ok(answer.with(vec![("notAtRest", yes()), ("stays", yes()), (key, Value::Str(value)), ("why", why)]));
        }
        let ours = |s: &Reading| bus_text(s.text.as_deref().unwrap_or_default(), may_hide(s)).is_some();
        let e = erase_own(&mut w, &ours, &Erasing::default());
        if !e.erased {
            let why = e.why.clone().unwrap_or_default();
            let mut extra = vec![("erasedOwn", no()), ("presses", num(e.presses as f64))];
            let mut more = vec![("notAtRest", yes())];
            if e.stalled {
                extra.push(("stalled", yes()));
                more.push(("stalled", yes()));
            }
            extra.push(("why", Value::Str(why.clone())));
            ring.done(false, extra, false);
            return Ok(answer.refused(more, cat!["not rung: the bus's own text is in its box and could not be erased (", why, ")"]));
        }
        let presses = num(e.presses as f64);
        // read again before anything is typed into it: emptied, then a dialog over it
        let again = w.read();
        if !again.ok {
            ring.done(false, vec![("erasedOwn", yes()), ("presses", presses), ("after", string("not at rest"))], false);
            let what = if again.typed { text::j("text in it") } else { why_of(&again) };
            let why = cat!["not rung: its box was cleared of the bus's own text, then it was not at rest (", what, ") - nothing typed"];
            return Ok(answer.refused(vec![("notAtRest", yes()), ("erasedOwn", yes())], why));
        }
        if decision.clear && !o.clear_allowed {
            ring.done(false, vec![("erasedOwn", yes()), ("presses", presses)], false);
            let why = cat!["its box was cleared of the bus's own text; a fresh restart is due (", decision.why, ") and this run already typed one - left for the next turn boundary"];
            return Ok(answer.with(vec![("deferred", yes()), ("erasedOwn", yes()), ("why", Value::Str(why))]));
        }
        wiped = Some(e.presses);
    }
    let mut said_text = NUDGE;
    let mut clear_typed = false;
    let mut cleared = Value::Null;
    let mut clear_why: Option<Js> = None;
    // asked again, last thing before the clear: a relay's letter may have landed since
    if decision.clear {
        decision = fresh_decision(agent, cfg, o.turn.as_ref(), fresh(root));
        answer.said.put_str("freshWhy", &decision.why);
    }
    if decision.clear {
        let c = clear_fresh(&mut w, &mut || registry::lookup(pid), FRESH_CONFIRM_MS)?;
        clear_typed = c.typed;
        cleared = Value::Bool(c.cleared);
        clear_why = Some(c.why.clone());
        ring.record.put("cleared", Value::Bool(c.cleared));
        ring.record.put_str("clearWhy", &c.why);
        // a decision to clear holds a call
        if let Some(Some(Some(call))) = o.turn.as_ref().map(|t| &t.call) {
            ring.record.put("context", call.context.clone());
            ring.record.put("lastCallAt", iso(call.at));
        }
        if c.cleared {
            said_text = FRESH_NUDGE;
        } else if c.typed {
            let again = read_turn(pid)?;
            if again.state == "busy" || again.state == "ending" {
                ring.done(false, vec![("after", string(again.state))], true);
                let why = cat![c.why, ", and the session now reads ", again.state, " (", again.why, "): the keystrokes started a turn, probably on a half-typed line, so no ring goes on top"];
                let mut r = answer.start(false);
                r.put("cleared", no());
                r.put("clearTyped", Value::Bool(clear_typed));
                r.put_str("clearWhy", &c.why);
                answer.tail(&mut r);
                r.put("why", Value::Str(why));
                return Ok(r);
            }
        }
        // its own word, typed under this hold, not taken: it does not stay
        if clear_typed && !c.cleared {
            let fresh_command = text::j(host.words().fresh);
            let ours = |s: &Reading| same_text(s.text.as_ref(), &fresh_command);
            erase_own(&mut w, &ours, &Erasing::default());
        }
        // rule 8 is asked again before the bell
        if clear_typed {
            let now = w.read();
            if !now.ok {
                ring.done(false, vec![("after", string("not at rest"))], true);
                let mut r = answer.start(false);
                r.put("notAtRest", yes());
                if now.dialog {
                    r.put("ownerWhy", owner_why(&now).map_or(Value::Null, Value::Str));
                }
                r.put("cleared", cleared);
                r.put("clearTyped", Value::Bool(clear_typed));
                if let Some(why) = &clear_why {
                    r.put_str("clearWhy", why);
                }
                answer.tail(&mut r);
                let what = if now.typed { text::j("text is on its input line") } else { why_of(&now) };
                r.put("why", Value::Str(cat!["not rung after the clear, its input is not at rest: ", what]));
                return Ok(r);
            }
        }
    }
    // the landing wait is the watcher's
    let how_typed = Typing { erase: o.watcher, land_ms: if o.watcher { LANDING_MS } else { 0.0 }, ..Typing::default() };
    let p = type_and_prove(&mut w, &text::j(said_text), how_typed);
    let clears = |r: &mut Obj| {
        r.put("cleared", cleared.clone());
        r.put("clearTyped", Value::Bool(clear_typed));
        if let Some(why) = &clear_why {
            r.put_str("clearWhy", why);
        }
    };
    if !p.typed {
        if clear_typed {
            ring.done(false, vec![("sendFailed", yes())], true);
        }
        let mut r = answer.start(false);
        clears(&mut r);
        r.put("why", p.why.map_or(Value::Null, Value::Str));
        answer.tail(&mut r);
        return Ok(r);
    }
    let mut what = vec![("text", string(if said_text == FRESH_NUDGE { "fresh" } else { "nudge" }))];
    if let Some(shown) = p.shown {
        what.push(("shownMs", shown.map_or(Value::Null, num)));
    }
    if p.again == Some(true) {
        what.push(("enterAgain", yes()));
    }
    if let Some(presses) = wiped {
        what.push(("erasedOwn", yes()));
        what.push(("presses", num(presses as f64)));
    }
    if p.unproved {
        what.push(("unproved", yes()));
    }
    if let Some(seen) = p.head_seen {
        what.push(("headHidden", yes()));
        what.push(("headSeen", Value::Bool(seen)));
    }
    let flags = [("stays", p.stays), ("mixed", p.mixed), ("unlanded", p.unlanded), ("stalled", p.stalled)];
    if !p.taken && !p.unproved {
        // not quiet: nothing was rung
        if p.stays {
            what.push(("stays", yes()));
        }
        if let Some(erased) = p.erased {
            what.push(("erased", Value::Bool(erased)));
        }
        for (k, on) in flags.iter().skip(1) {
            if *on {
                what.push((k, yes()));
            }
        }
        let why = p.why.clone().unwrap_or_else(|| text::j("undefined"));
        what.push(("why", Value::Str(why.clone())));
        ring.done(false, what, false);
        let mut r = answer.start(false);
        r.put("notAtRest", yes());
        if p.stays {
            r.put("stays", yes());
        }
        if p.erased == Some(true) {
            r.put("erased", yes());
        }
        for (k, on) in flags.iter().skip(1) {
            if *on {
                r.put(k, yes());
            }
        }
        clears(&mut r);
        r.put("why", Value::Str(cat!["not rung: ", why]));
        answer.tail(&mut r);
        return Ok(r);
    }
    ring.done(true, what, true);
    let mut r = answer.start(true);
    window_of(&mut r, &win, how);
    clears(&mut r);
    if wiped.is_some() {
        r.put("erasedOwn", yes());
    }
    if p.again == Some(true) {
        r.put("enterAgain", yes());
    }
    if p.unproved {
        r.put("unproved", yes());
        r.put("unprovedWhy", p.why.map_or(Value::Null, Value::Str));
    }
    if let Some(seen) = p.head_seen {
        r.put("headHidden", yes());
        r.put("headSeen", Value::Bool(seen));
    }
    answer.tail(&mut r);
    Ok(r)
}

/// `Arr` of the results, for `--json`.
pub fn list(results: Vec<Obj>) -> Value {
    Value::Arr(Arr(results.into_iter().map(Value::Obj).collect()))
}
