//! `toolbox watch` (bin/watch.mjs, the specification): a leader with nothing to do runs this as a background command of
//! its session; it ends at its first wake, and its exit, with one line, is what wakes that session. Where the Node watch
//! starts `comm who --json`, this is a call in the same program: after it has blocked its signals, it starts nothing.

pub mod agents;
pub mod lock;
pub mod signals;
pub mod sources;
pub mod state;
pub mod usage;

pub use state::{Heard, Said, State, Unseen};

use crate::config::{self, Config};
use crate::json::{self, Arr, Value};
use crate::registry::{self, object};
use crate::text::{self, Js};
use crate::{files, grammar, host, paths, rules, team, time, who, Fail, Out};
use signals::Signal;
use sources::flat;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

const DEFAULT_REPEAT_MIN: f64 = 30.0;
const LOG_LINES: usize = 500;
/// A line names at most this many causes; only the named are marked as said.
const NAMED_MAX: usize = 10;
/// The slow pace: a dialog, an agent not running and a fault of one item are said again only this often.
const SLOW_MS: f64 = 2.0 * 3_600_000.0;
/// Records this young, said to a session that is gone since, are said again.
const HEARD_MS: f64 = 12.0 * 3_600_000.0;
/// A state whose last pass is older than this forgets what it had seen unreadable or not running.
const PASS_GAP_MS: f64 = 5.0 * 60_000.0;
/// What `who` is waited for.
const WHO_LIMIT: Duration = Duration::from_secs(8);
/// The longest answer `who` may give: what Node's `spawnSync` takes.
const WHO_MAX: usize = 1 << 20;
/// A `Date` holds no instant further than this from 1970.
const DATE_MAX: f64 = 8.64e15;

const HELP: &str = "node .comm/bin/watch.mjs [--every <s>]    one pass every <s> seconds (30; fractions allowed, the arms use them); who it is comes from its session";
const WRITE_THIS: &str = "{\"watch\": {\"stuckMin\": 20, \"unreadMin\": 10, \"memoryMb\": 2500, \"keepAliveS\": 3300}}   (a key you leave out is that source off; \"stuckMin\" needs \"teams\"; after \"keepAliveS\" seconds with nothing to say it ends too)";
const GONE_CWD: &str = "ENOENT: process.cwd failed with error no such file or directory, the current working directory was likely removed without changing the working directory, uv_cwd";

// ── a cause ───────────────────────────────────────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub enum Pace {
    /// again after `repeatMin`
    #[default]
    Repeat,
    /// again after 2 h
    Slow,
    /// not while it stays true
    Never,
}

impl Pace {
    pub fn word(self) -> &'static str {
        match self {
            Pace::Repeat => "repeat",
            Pace::Slow => "slow",
            Pace::Never => "never",
        }
    }
    pub fn of(v: &Value) -> Option<Pace> {
        [Pace::Repeat, Pace::Slow, Pace::Never].into_iter().find(|p| v.is(p.word()))
    }
    pub fn ms(self, repeat_ms: f64) -> f64 {
        match self {
            Pace::Repeat => repeat_ms,
            Pace::Slow => SLOW_MS,
            Pace::Never => f64::INFINITY,
        }
    }
}

/// What to keep in the state when a cause is said.
#[derive(Debug, Default)]
pub enum Apply {
    #[default]
    Nothing,
    DeleteOver(&'static str),
    SetOver(&'static str, f64, f64, f64),
}

#[derive(Debug, Default)]
pub struct Cause {
    pub kind: &'static str,
    pub key: Option<Js>,
    /// when it stands for several things: said once all are
    pub keys: Option<Vec<Js>>,
    pub short: Option<Js>,
    pub thing: Js,
    /// None: nothing says since when
    pub since: Option<f64>,
    pub pace: Pace,
    /// a source that cannot be read, and its code: exit 4
    pub fault: Option<(Js, Js)>,
    pub apply: Apply,
}

impl Cause {
    fn keys(&self) -> impl Iterator<Item = &Js> {
        let own = if self.keys.is_some() { None } else { self.key.as_ref() };
        self.keys.iter().flatten().chain(own)
    }

    /// As a probe says it: what the Node export returns of a row of the tasks file.
    pub fn value(&self) -> Value {
        let said = |v: &Option<Js>| v.clone().map_or(Value::Null, Value::Str);
        object(vec![
            ("kind", Value::Str(text::j(self.kind))),
            ("key", said(&self.key)),
            ("short", said(&self.short)),
            ("thing", Value::Str(self.thing.clone())),
            ("since", self.since.map_or(Value::Null, Value::Num)),
        ])
    }

    fn alone(kind: &'static str, thing: Js, since: Option<f64>) -> Cause {
        Cause { kind, thing, since, ..Cause::default() }
    }
}

// ── the sources, counted ──────────────────────────────────────────────────────────────────────────────────────────

/// What the sources of a pass gave, and how often each has failed in a row.
#[derive(Default)]
pub struct Ledger {
    fails: HashMap<Js, u32>,
    causes: Vec<Cause>,
    partial: Vec<Js>,
    read: Vec<Js>,
}

fn fault(name: &[u16], e: &Fail, item: bool) -> Cause {
    let code = e.code.as_deref().map_or_else(|| flat(&e.msg, 40), text::j);
    let bare: Js = name.iter().map(|&c| if c == u16::from(b'|') { u16::from(b'_') } else { c }).collect();
    Cause {
        kind: "UNREADABLE",
        key: Some(cat!["fault|", bare, "|", code]),
        short: Some(name.to_vec()),
        thing: cat![name, ": could not be read on two passes in a row (", code, ") ", flat(&e.msg, 160)],
        pace: if item { Pace::Slow } else { Pace::Repeat },
        fault: Some((name.to_vec(), code)),
        ..Cause::default()
    }
}

impl Ledger {
    fn count(&mut self, name: &[u16], e: &Fail, source: &str) {
        let n = self.fails.entry(name.to_vec()).or_insert(0);
        *n = n.saturating_add(1);
        let twice = *n >= 2;
        self.partial.push(text::j(source));
        if twice {
            self.causes.push(fault(name, e, !text::eq(name, source)));
        }
    }

    fn clear(&mut self, name: &[u16]) {
        if let Some(n) = self.fails.get_mut(name) {
            *n = 0;
        }
    }

    /// A source: its causes, and `failed` for one that was read and failed.
    fn source(&mut self, name: &str, result: Result<(Vec<Cause>, Option<Fail>), Fail>) {
        let named = text::j(name);
        let (mut causes, failed) = match result {
            Ok((causes, failed)) => (causes, failed),
            Err(e) => (Vec::new(), Some(e)),
        };
        match failed {
            Some(e) => self.count(&named, &e, name),
            None => {
                self.clear(&named);
                self.read.push(named);
            }
        }
        self.causes.append(&mut causes);
    }

    /// An item of a source (a letters folder, a link, one agent's requests): a fault is the item's, the others go on.
    pub fn item(&mut self, source: &str, name: &[u16], f: impl FnOnce(&mut Ledger) -> Result<Vec<Cause>, Fail>) -> Vec<Cause> {
        let name: Js = name.iter().map(|&c| if c == u16::from(b'|') { u16::from(b'_') } else { c }).collect();
        match f(self) {
            Ok(r) => {
                self.clear(&name);
                r
            }
            Err(e) => {
                self.count(&name, &e, source);
                Vec::new()
            }
        }
    }
}

// ── times, said ───────────────────────────────────────────────────────────────────────────────────────────────────

/// Local date and time of `ms`; None for an instant no `Date` holds.
fn local(ms: f64) -> Option<time::Fields> {
    (ms.abs() <= DATE_MAX).then(|| time::Zone::here().fields_at(ms.trunc()))
}

fn day_of(f: Option<time::Fields>) -> Js {
    match f {
        Some(f) => text::j(&format!("{}-{:02}-{:02}", f.year, f.month, f.day)),
        None => text::j("NaN-NaN-NaN"),
    }
}

/// `ymd(new Date(ms))`
pub fn ymd(ms: f64) -> Js {
    day_of(local(ms))
}

/// Local time, with the date when not today.
pub fn hm(ms: f64) -> Js {
    let f = local(ms);
    let h = match f {
        Some(f) => text::j(&format!("{:02}:{:02}", f.hour, f.minute)),
        None => text::j("NaN:NaN"),
    };
    let day = day_of(f);
    if f.is_some() && day == ymd(time::now_ms()) {
        h
    } else {
        cat![day, " ", h]
    }
}

/// `new Date(ms).toISOString()`; None where it throws.
fn iso(ms: f64) -> Option<Js> {
    if !(ms.abs() <= DATE_MAX) {
        return None;
    }
    let ms = ms.trunc();
    let utc = time::Zone::of_rule("UTC0")?.fields_at(ms);
    if (0..=9999).contains(&utc.year) {
        return Some(time::to_iso(ms));
    }
    let sign = if utc.year < 0 { '-' } else { '+' };
    let millis = (ms as i64).rem_euclid(1000);
    Some(text::j(&format!("{sign}{:06}-{:02}-{:02}T{:02}:{:02}:{:02}.{millis:03}Z", utc.year.unsigned_abs(), utc.month, utc.day, utc.hour, utc.minute, utc.second)))
}

fn hms(ms: f64) -> Js {
    let f = time::Zone::here().fields_at(ms);
    text::j(&format!("{:02}:{:02}:{:02}", f.hour, f.minute, f.second))
}

// ── who is running ────────────────────────────────────────────────────────────────────────────────────────────────

/// `comm who --json` of the project, as a call: its answer, or how the command would have failed.
fn who_json(root: &[u16]) -> Result<Value, Fail> {
    let exited = |said: Js| Fail::coded(cat!["comm who --json exited 1: ", flat(&said, 120)], "EXIT1");
    // the Node watch starts it in the root, whose folder is then the real one
    let Ok(real) = std::fs::canonicalize(files::os(root)) else { return Err(Fail::coded(text::j("comm who --json did not run: spawnSync node ENOENT"), "ENOENT")) };
    let real = files::name(real.as_os_str());
    let Some(root) = config::find_root(&real) else { return Err(exited(text::j("no .comm/ found above cwd. Run `comm init` at your project root."))) };
    let cfg = config::load(&root).map_err(|e| exited(cat!["✗ ", e.msg]))?;
    let me = config::whoami(&root, &cfg, &real, config::declared_agent().as_deref());
    let mut answer = Out::default();
    who::render(&mut answer, &root, &cfg, me.as_deref(), &[text::j("--json")]).map_err(|e| exited(cat!["✗ ", e.msg]))?;
    if answer.said.len() > WHO_MAX {
        return Err(Fail::coded(text::j("comm who --json did not run: spawnSync node ENOBUFS"), "ENOBUFS"));
    }
    registry::parsed(&answer.said).ok_or_else(|| Fail::coded(text::j("comm who --json did not answer JSON"), "EJSON"))
}

/// `who` on a thread of its own, so that an answer that never comes does not hold the watch. One at a time.
struct Asker {
    ask: Sender<()>,
    answers: Receiver<Result<Value, Fail>>,
    late: bool,
}

impl Asker {
    fn new(root: &[u16]) -> Asker {
        let (ask, asked) = mpsc::channel::<()>();
        let (answer, answers) = mpsc::channel();
        let root = root.to_vec();
        // a thread that cannot be started leaves the channels closed, which is said as a `who` that did not run
        let _ = std::thread::Builder::new().spawn(move || {
            while asked.recv().is_ok() {
                if answer.send(who_json(&root)).is_err() {
                    return;
                }
            }
        });
        Asker { ask, answers, late: false }
    }

    fn ask(&mut self) -> Result<Value, Fail> {
        let timed_out = || Fail::coded(text::j("comm who --json did not run: spawnSync node ETIMEDOUT"), "ETIMEDOUT");
        let gone = || Fail::coded(text::j("comm who --json did not run: spawnSync node EAGAIN"), "EAGAIN");
        if self.late {
            match self.answers.recv_timeout(WHO_LIMIT) {
                Ok(_) => self.late = false,
                Err(RecvTimeoutError::Timeout) => return Err(timed_out()),
                Err(RecvTimeoutError::Disconnected) => return Err(gone()),
            }
        }
        self.ask.send(()).map_err(|_| gone())?;
        match self.answers.recv_timeout(WHO_LIMIT) {
            Ok(r) => r,
            Err(RecvTimeoutError::Timeout) => {
                self.late = true;
                Err(timed_out())
            }
            Err(RecvTimeoutError::Disconnected) => Err(gone()),
        }
    }
}

fn who_of(answer: &Value) -> agents::Who {
    let list = answer.at("agents").and_then(Value::obj);
    let agents = list.into_iter().flat_map(|o| o.iter()).map(|(a, s)| {
        let turns = match s.at("turns") {
            Some(Value::Arr(t)) => t.0.iter().map(agents::Turn::of).collect(),
            _ => Vec::new(),
        };
        (a.clone(), turns)
    });
    agents::Who { agents: agents.collect() }
}

// ── the line ──────────────────────────────────────────────────────────────────────────────────────────────────────

struct Built {
    line: Js,
    rec: Value,
    code: i32,
    named: usize,
}

struct Me {
    root: Js,
    agent: Js,
}

/// One wake: the first cause in full, then the others by name, then the note, then the tails. At most 10 are named, and
/// only those are marked as said.
fn build(me: &Me, note: &[u16], code: Option<i32>, list: &[Cause], tails: &[Js], extra: Vec<(&str, Value)>) -> Built {
    let stand_in = Cause::alone("WAKE", Js::new(), None);
    let first = list.first().unwrap_or(&stand_in);
    let now = time::now_ms();
    let at = iso(now).unwrap_or_default();
    let word = |s: &str| Value::Str(text::j(s));
    let pid = Value::Num(f64::from(std::process::id()));
    let shown = list.get(..NAMED_MAX).unwrap_or(list);
    let later = list.len() - shown.len();
    // `toISOString` of an instant no `Date` holds throws: a plain line then names the first cause alone
    if shown.iter().any(|c| c.since.is_some_and(|s| s.is_finite() && iso(s).is_none())) {
        let c = code.unwrap_or(if first.fault.is_some() { 4 } else { 0 });
        let line = cat![hms(now), " ", text::j(first.kind), " - ", flat(&first.thing, 400), " (the line could not be built: Invalid time value; the others are said at the next start)"];
        let mut cause = vec![("kind", word(first.kind))];
        cause.push(("key", first.key.clone().map_or(Value::Null, Value::Str)));
        let rec = object(vec![
            ("at", Value::Str(at)),
            ("agent", Value::Str(me.agent.clone())),
            ("pid", pid),
            ("exit", Value::Num(f64::from(c))),
            ("cause", word(first.kind)),
            ("thing", Value::Str(flat(&first.thing, 400))),
            ("fallback", Value::Bool(true)),
            ("causes", Value::Arr(Arr(vec![object(cause)]))),
            ("later", Value::Num(list.len().saturating_sub(1) as f64)),
        ]);
        return Built { line, rec, code: c, named: list.len().min(1) };
    }
    let mut items: Vec<Js> = shown.iter().skip(1).map(|r| cat![text::j(r.kind), " ", flat(&r.short.clone().or_else(|| r.key.clone()).unwrap_or_default(), 50)]).collect();
    if later > 0 {
        items.push(cat![later, " more at the next start"]);
    }
    let more = if items.is_empty() {
        Js::new()
    } else {
        let counted = if shown.len() > 1 { cat!["+", shown.len() - 1, " more: "] } else { Js::new() };
        cat![" (", counted, text::join(&items, ", "), ")"]
    };
    let since = first.since.filter(|s| s.is_finite()).map_or_else(Js::new, |s| cat![" - since ", hm(s)]);
    let noted = if note.is_empty() { Js::new() } else { cat![" - ", note] };
    let mut line = cat![hms(now), " ", text::j(first.kind), " - ", flat(&first.thing, 400), since, more, noted];
    for t in tails {
        line = cat![line, " ", t];
    }
    let code = code.unwrap_or(if shown.iter().any(|x| x.fault.is_some()) { 4 } else { 0 });
    let stamp = |s: Option<f64>| s.filter(|s| s.is_finite()).and_then(iso).map_or(Value::Null, Value::Str);
    let causes = shown.iter().map(|x| {
        object(vec![("kind", word(x.kind)), ("key", x.key.clone().map_or(Value::Null, Value::Str)), ("thing", Value::Str(flat(&x.thing, 400))), ("since", stamp(x.since))])
    });
    let mut pairs = vec![
        ("at", Value::Str(at)),
        ("agent", Value::Str(me.agent.clone())),
        ("pid", pid),
        ("exit", Value::Num(f64::from(code))),
        ("cause", word(first.kind)),
        ("thing", Value::Str(flat(&first.thing, 400))),
        ("since", stamp(first.since)),
    ];
    if !note.is_empty() {
        pairs.push(("note", Value::Str(note.to_vec())));
    }
    if let Some((source, error)) = &first.fault {
        pairs.push(("source", Value::Str(source.clone())));
        pairs.push(("error", Value::Str(error.clone())));
    }
    pairs.push(("causes", Value::Arr(Arr(causes.collect()))));
    if later > 0 {
        pairs.push(("later", Value::Num(later as f64)));
    }
    if !tails.is_empty() {
        pairs.push(("tails", Value::Arr(Arr(tails.iter().cloned().map(Value::Str).collect()))));
    }
    pairs.extend(extra);
    Built { line, rec: object(pairs), code, named: shown.len() }
}

// ── what survives an exit ─────────────────────────────────────────────────────────────────────────────────────────

fn append_log(root: &[u16], rec: &[u16]) -> Result<(), Fail> {
    let dir = lock::watch_dir(root)?;
    let p = paths::join(&[&dir, &text::j("log.jsonl")]);
    files::mkdirs(&dir)?;
    files::append(&p, &cat![rec, "\n"])?;
    let all = files::read_text(&p)?;
    let lines: Vec<&[u16]> = text::split(&all, '\n').filter(|l| !l.is_empty()).collect();
    if let Some(cut) = lines.len().checked_sub(LOG_LINES).filter(|&c| c > 0) {
        let tmp = cat![p, ".tmp-", std::process::id()];
        let kept = lines.get(cut..).unwrap_or_default();
        files::write(&tmp, &cat![text::join(kept, "\n"), "\n"])?;
        files::rename(&tmp, &p)?;
    }
    Ok(())
}

/// Held while a wake is marked and said: one line only, whoever says it.
static COMMIT: Mutex<()> = Mutex::new(());
static ENDED: AtomicBool = AtomicBool::new(false);

fn commit() -> MutexGuard<'static, ()> {
    COMMIT.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// The line on stdout, then the log, then the lock released. The exit code. Only under `commit()`.
fn emit(me: &Me, b: &Built) -> i32 {
    ENDED.store(true, Ordering::SeqCst);
    let mut out = Out::default();
    out.line(&b.line);
    out.flush();
    let rec = json::stringify(&b.rec, 0).unwrap_or_default();
    if let Err(e) = append_log(&me.root, &rec) {
        let why = e.code.as_deref().map_or_else(|| e.msg.clone(), text::j);
        crate::complain(&format!("watch: its log could not be written ({}): {}", text::lossy(&why), text::lossy(&rec)));
    }
    lock::release(&me.root, &me.agent);
    b.code
}

/// What a stop needs, when the pass is held: filled once the lock is taken.
struct Held {
    root: Js,
    agent: Js,
    since: f64,
    note: Js,
}

fn stopped(signal: Signal, since: f64) -> (Vec<Cause>, Vec<(&'static str, Value)>) {
    let cause = Cause::alone("STOPPED", cat!["a signal, ", text::j(signal.name)], Some(since));
    (vec![cause], vec![("signal", Value::Str(text::j(signal.name)))])
}

fn note_of(cfg: &Value) -> Js {
    cfg.at("watch").and_then(|w| w.at("note")).and_then(Value::str).map_or_else(Js::new, |n| flat(n, 300))
}

// ── the pass ──────────────────────────────────────────────────────────────────────────────────────────────────────

struct Watch {
    me: Me,
    /// the config the watch started with, and the last good one
    first: Config,
    good: Option<Config>,
    session: Value,
    session_pid: f64,
    session_start: Option<f64>,
    boot: Option<Js>,
    t0: f64,
    st: State,
    ledger: Ledger,
    asker: Asker,
    held: Arc<Mutex<Option<Held>>>,
    last_saved: Option<Js>,
    pass_saved: f64,
    warned: bool,
}

impl Watch {
    fn note(&self) -> Js {
        match config::load(&self.me.root) {
            Ok(cfg) => note_of(cfg.value()),
            Err(_) => note_of(self.first.value()),
        }
    }

    fn say(&self, code: Option<i32>, list: &[Cause], tails: &[Js], extra: Vec<(&str, Value)>) -> Built {
        build(&self.me, &self.note(), code, list, tails, extra)
    }

    fn finish(&self, code: i32, cause: Cause, tails: &[Js], extra: Vec<(&str, Value)>) -> i32 {
        let _held = commit();
        let b = self.say(Some(code), &[cause], tails, extra);
        emit(&self.me, &b)
    }

    fn gone(&self) -> i32 {
        let thing = cat!["the session above this watch (pid ", self.session_pid, ") is gone: nobody is left to wake, and nothing was marked as said"];
        self.finish(5, Cause::alone("SESSION GONE", thing, None), &[], Vec::new())
    }

    fn stop(&self, signal: Signal) -> i32 {
        let _held = commit();
        let (list, extra) = stopped(signal, self.t0);
        let b = self.say(Some(128 + signal.number), &list, &[], extra);
        emit(&self.me, &b)
    }

    /// Alive = the same process (pid, start, boot) and no zombie.
    fn session_alive(&self) -> bool {
        registry::process_state(Some(&self.session)) == "alive" && !lock::is_zombie(self.session.at("pid"))
    }

    /// Who would hear a wake now. What was said to a session that is gone since is said again; the same process under
    /// another session id (a /clear) has not been told who is not running.
    fn hear(&mut self, now: f64) {
        let id = host::running_id(self.session_pid, self.session_start).filter(|i| !i.is_empty());
        let heard = self.st.heard.clone();
        let same = heard.as_ref().is_some_and(|h| h.pid == self.session_pid && h.start.is_some() && h.start == self.session_start);
        let heard_gone = heard.as_ref().is_some_and(|h| {
            let p = state::process_of(h);
            registry::process_state(Some(&p)) == "gone" || lock::is_zombie(p.at("pid"))
        });
        let before = heard.and_then(|h| h.id).filter(|i| same && !i.is_empty());
        let cleared = before.as_ref().is_some_and(|b| id.as_ref().is_some_and(|i| i != b));
        let norun = text::j("norun|");
        self.st.forget(|k, e| now - e.at < HEARD_MS && (heard_gone || (cleared && k.starts_with(&norun))));
        self.st.heard = Some(Heard { pid: self.session_pid, start: self.session_start, boot: self.boot.clone(), id: id.or(before) });
    }

    /// Written only when it changed (the time of the last pass at most once a minute).
    fn save(&mut self) -> bool {
        let body = self.st.body(Some(0.0));
        if body.is_some() && body == self.last_saved && time::now_ms() - self.pass_saved < 60_000.0 {
            return true;
        }
        let written = lock::watch_dir(&self.me.root).and_then(|dir| self.st.write(&dir, &self.me.agent));
        match written {
            Ok(()) => {
                self.last_saved = body;
                self.pass_saved = time::now_ms();
                true
            }
            Err(e) => {
                if !self.warned {
                    self.warned = true;
                    let why = e.code.as_deref().map_or_else(|| e.msg.clone(), text::j);
                    crate::complain(&format!("watch: its state could not be written ({}); this is said once", text::lossy(&why)));
                }
                false
            }
        }
    }

    /// One pass over the sources: Some(exit code) when the watch ends. Err: what Node would not catch.
    fn pass(&mut self) -> Result<Option<i32>, Js> {
        let now = time::now_ms();
        // first, before any source: a watch whose session is gone wakes nobody
        if !self.session_alive() {
            return Ok(Some(self.gone()));
        }
        // before the causes are judged: what a /clear dropped is said by this same pass
        self.hear(now);
        let mut still = Vec::new();
        let mut usage_old = None;
        self.ledger.causes.clear();
        self.ledger.partial.clear();
        self.ledger.read.clear();
        // the settings, again at every pass: a file that cannot be read is a source like the others (the last good one
        // is used meanwhile); one gone bad ends the watch
        let config_name = text::j("config");
        match config::load(&self.me.root) {
            Ok(cfg) => {
                self.ledger.clear(&config_name);
                self.ledger.read.push(config_name.clone());
                let bad = rules::watch_faults(&cfg)?;
                let setting = || vec![("source", Value::Str(text::j("config"))), ("error", Value::Str(text::j("setting")))];
                if !bad.is_empty() {
                    let cause = Cause::alone("BAD SETTING", text::join(&bad, "; "), None);
                    return Ok(Some(self.finish(4, cause, &[], setting())));
                }
                if rules::sources_on(&cfg, &self.me.agent).is_empty() {
                    let cause = Cause::alone("BAD SETTING", text::j("every source is off now: the watch would never end"), None);
                    return Ok(Some(self.finish(4, cause, &[], setting())));
                }
                if let Ok(mut held) = self.held.lock() {
                    if let Some(held) = held.as_mut() {
                        held.note = note_of(cfg.value());
                    }
                }
                self.good = Some(cfg);
            }
            Err(e) => {
                let n = self.ledger.fails.entry(config_name.clone()).or_insert(0);
                *n = n.saturating_add(1);
                if *n >= 2 {
                    let c = fault(&config_name, &e, false);
                    self.ledger.causes.push(c);
                }
            }
        }
        let good = self.good.take();
        let c = good.as_ref().unwrap_or(&self.first);
        let (repeat_ms, keep_alive) = read_sources(&self.me, &mut self.st, &mut self.ledger, &mut self.asker, c, now, &mut still, &mut usage_old);
        self.good = good;
        let partial = std::mem::take(&mut self.ledger.partial);
        self.ledger.read.retain(|r| !partial.contains(r));
        let mut ordered = std::mem::take(&mut self.ledger.causes);
        // the faults first, each part as it came
        ordered.sort_by_key(|c| c.fault.is_none());
        let live: Vec<Js> = ordered.iter().flat_map(Cause::keys).cloned().chain(still).collect();
        let (held, fresh): (Vec<Cause>, Vec<Cause>) = {
            let (mut held, mut fresh) = (Vec::new(), Vec::new());
            for c in ordered {
                if self.st.is_said(&c, now, repeat_ms) {
                    held.push(c);
                } else {
                    fresh.push(c);
                }
            }
            (held, fresh)
        };
        let mut tails: Vec<Js> = Vec::new();
        let unread: Vec<Js> = held.iter().filter_map(|c| c.fault.as_ref()).map(|(source, code)| cat![source, " (", code, ")"]).collect();
        if !unread.is_empty() {
            tails.push(cat!["[not read: ", text::join(&unread, ", "), "]"]);
        }
        if let Some(min) = usage_old {
            tails.push(cat!["[usage reading ", min, " min old]"]);
        }
        self.st.pass = Some(now);
        let read = std::mem::take(&mut self.ledger.read);
        if !fresh.is_empty() {
            // looked at again just before anything is marked as said
            if !self.session_alive() {
                return Ok(Some(self.gone()));
            }
            let held_line = commit();
            // a watch told to stop marks nothing: a signal is read only every 200 ms, so it is asked for again here
            if let Some(signal) = signals::waiting() {
                // Keep the first floor of each letters folder, before any cause is marked as said.
                self.save();
                drop(held_line);
                return Ok(Some(self.stop(signal)));
            }
            let mut b = self.say(None, &fresh, &tails, Vec::new());
            // only what the line names is marked
            for x in fresh.iter().take(b.named) {
                match &x.apply {
                    Apply::Nothing => {}
                    Apply::DeleteOver(key) => self.st.delete_over(key),
                    Apply::SetOver(key, resets_at, pct, t) => self.st.set_over(key, usage::over_value(*resets_at, *pct, *t)),
                }
                for k in x.keys() {
                    self.st.say(k, Said { at: now, pace: x.pace, gone_since: None });
                }
            }
            self.st.tidy(now, repeat_ms, &live, &read);
            if !self.save() {
                tails.push(text::j("[its state could not be written: this will be said again]"));
                b = self.say(None, &fresh, &tails, Vec::new());
            }
            return Ok(Some(emit(&self.me, &b)));
        }
        self.st.tidy(now, repeat_ms, &live, &read);
        {
            let _held = commit();
            self.save();
        }
        if let Some(s) = keep_alive {
            if now - self.t0 >= s * 1000.0 {
                let cause = Cause::alone("KEEP-ALIVE", cat![s, " s passed with nothing to say"], Some(self.t0));
                return Ok(Some(self.finish(3, cause, &tails, Vec::new())));
            }
        }
        Ok(None)
    }
}

/// (a) mail, letters (b) tasks (c) the agents (d) the plan's use (e) memory: the order of the line when several are
/// true. Tasks and letters are the leader's. Returns the pace of repeating and the keep-alive.
fn read_sources(me: &Me, st: &mut State, ledger: &mut Ledger, asker: &mut Asker, c: &Config, now: f64, still: &mut Vec<Js>, usage_old: &mut Option<f64>) -> (f64, Option<f64>) {
    let empty = Value::Null;
    let w = c.at("watch").unwrap_or(&empty);
    let num = |k: &str| w.at(k).and_then(Value::number);
    let leader = c.is_leader(Some(&me.agent));
    let mut who_now: Option<Value> = None;
    let mut get_who = move |asker: &mut Asker| -> Result<agents::Who, Fail> {
        if who_now.is_none() {
            who_now = Some(asker.ask()?);
        }
        Ok(who_now.as_ref().map_or_else(|| agents::Who { agents: Vec::new() }, who_of))
    };
    if let Some(unread) = num("unreadMin") {
        let r = sources::mail(&me.root, &me.agent, unread, now);
        ledger.source("inbox", r.map(|c| (c, None)));
        if leader {
            if let Some(Value::Arr(list)) = w.at("letters") {
                let folders: Vec<&Js> = list.0.iter().filter_map(Value::str).collect();
                let r = sources::letters(&me.root, &folders, unread, st, now, ledger);
                ledger.source("letters", Ok((r, None)));
            }
        }
    }
    if let (true, Some(file)) = (leader, w.at("tasks").and_then(Value::str)) {
        let r = sources::tasks(&me.root, file, now);
        ledger.source("tasks", r.map(|c| (c, None)));
    }
    if let Some(stuck) = num("stuckMin") {
        let r = get_who(asker).and_then(|who| {
            let seen = agents::Seen { root: &me.root, cfg: c, me: &me.agent, leave: w.at("leave"), stuck_ms: stuck * 60_000.0, now };
            agents::agents(&seen, &who, st, ledger, still)
        });
        ledger.source("who", r.map(|c| (c, None)));
    }
    let thresholds = crate::usage::thresholds_for(c.at("usage"), &me.agent);
    let other = |agent: &[u16]| registry::program_for(Some(c.value()), agent) == Some(host::OTHER_PROGRAM);
    if thresholds.iter().any(Option::is_some) && !other(&me.agent) {
        let busy = || match get_who(asker) {
            Ok(who) => who.agents.into_iter().filter(|(a, turns)| !other(a) && turns.iter().any(|t| t.busy)).map(|(a, _)| a).collect(),
            Err(_) => Vec::new(),
        };
        let r = usage::causes(thresholds, st, now, usage_old, busy);
        ledger.source("usage", r);
        // an old reading judges no threshold: its records are kept
        if usage_old.is_some() {
            let usage = text::j("usage");
            ledger.read.retain(|r| *r != usage);
        }
    }
    if let Some(floor) = num("memoryMb") {
        let r = sources::memory(floor);
        ledger.source("memory", r.map(|c| (c, None)));
    }
    (num("repeatMin").unwrap_or(DEFAULT_REPEAT_MIN) * 60_000.0, num("keepAliveS"))
}

// ── the command ───────────────────────────────────────────────────────────────────────────────────────────────────

/// An unknown flag refuses and does nothing, before any read of a session or a file.
const GRAMMAR: grammar::Grammar = grammar::Grammar { tool: "watch", known: &[], valued: &["--every"], words: 0, eaten: true };

fn die(out: &mut Out, why: Js, code: i32) -> i32 {
    out.error(&cat!["watch: ", why]);
    code
}

/// `setTimeout`'s delay: under 1 ms, or over what 32 bits hold, is 1 ms.
fn delay(every_s: f64) -> Duration {
    let ms = every_s * 1000.0;
    let ms = if (1.0..=2_147_483_647.0).contains(&ms) { ms } else { 1.0 };
    Duration::from_secs_f64(ms / 1000.0) // no panic: a number written here, not zero, and `ms` is held in a range
}

/// `toolbox watch [--every <s>]`
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    if args.iter().any(|a| text::eq(a, "--help")) {
        out.line(&text::j(HELP));
        return 0;
    }
    if let Some(refused) = grammar::refusal(args, &GRAMMAR) {
        // the sentence has its line end, as `error` adds one
        out.error(refused.strip_suffix(&[10]).unwrap_or(&refused));
        return 2;
    }
    let mut every_s = 30.0;
    if let Some(i) = args.iter().position(|a| text::eq(a, "--every")) {
        let said = args.get(i + 1);
        every_s = said.map_or(f64::NAN, |s| text::to_number(s));
        if !(every_s.is_finite() && every_s > 0.0) {
            let said = said.map_or_else(|| text::j("undefined"), |s| json::quote(s));
            return die(out, cat!["--every needs a number of seconds above 0, it is ", said, " - nothing was done"], 2);
        }
    }
    if !signals::block() {
        crate::complain("watch: `env` cannot block signals here: a stop ends this watch with no line and leaves its lock to the next one");
    }
    let held: Arc<Mutex<Option<Held>>> = Arc::default();
    let (told, signals) = mpsc::channel();
    let for_stop = Arc::clone(&held);
    signals::look(told, move |signal| {
        let _held = commit();
        if ENDED.load(Ordering::SeqCst) {
            return;
        }
        let held = for_stop.lock().ok().and_then(|mut h| h.take());
        if let Some(h) = held {
            let (list, extra) = stopped(signal, h.since);
            let me = Me { root: h.root, agent: h.agent };
            let b = build(&me, &h.note, Some(128 + signal.number), &list, &[], extra);
            emit(&me, &b);
        }
        std::process::exit(128 + signal.number);
    });

    let Some(here) = config::cwd() else {
        out.error(&text::j(GONE_CWD));
        return 1;
    };
    let Some(root) = config::find_root(&here) else { return die(out, cat!["no .comm/config.json in ", here, " or above it - nothing was done"], 2) };
    let cfg = match config::load(&root) {
        Ok(cfg) => cfg,
        Err(e) => return die(out, cat![e.msg, " - nothing was done"], 2),
    };
    if cfg.at("watch").is_none() {
        return die(out, cat![".comm/config.json has no \"watch\", so nothing is watched. Write one, for instance:\n  ", text::j(WRITE_THIS), "\nnothing was done"], 2);
    }
    match rules::watch_faults(&cfg) {
        Ok(f) if !f.is_empty() => return die(out, cat![".comm/config.json: ", text::join(&f, "; "), " - nothing was done"], 2),
        Ok(_) => {}
        Err(e) => {
            out.error(&cat!["TypeError: ", e]);
            return 1;
        }
    }
    // WHO IT IS comes from the session above it, never from an argument
    if registry::own_session() == 0.0 {
        let why = cat!["it runs as a command of a session (a `", text::j(host::words().command), "` above this process), and none is: no one to wake - nothing was done"];
        return die(out, why, 2);
    }
    let mut asker = Asker::new(&root);
    let who0 = match asker.ask() {
        Ok(who) => who,
        Err(e) => return die(out, cat!["who is asking could not be read: ", e.msg, " - nothing was done"], 2),
    };
    let caller = team::caller_of(Some(&who0));
    let spid = caller.pid;
    let Some(agent) = caller.agent.clone().filter(|a| !a.is_empty()) else {
        let why = cat!["this session (pid ", spid, ") is no agent of this project: its folder is not on the roster, it declares itself off the bus, or it runs in bare mode - nothing was done"];
        return die(out, why, 2);
    };
    if caller.nested != 0.0 {
        let why = cat!["this session (pid ", spid, ") was started by another session (pid ", caller.nested, "), and a sub-session acts for nobody: its watch would wake the wrong one. Run it from the session above - nothing was done"];
        return die(out, why, 2);
    }
    if rules::sources_on(&cfg, &agent).is_empty() {
        let why = cat!["every source is off for '", agent, "' (no stuckMin, unreadMin, memoryMb, keepAliveS, nor a \"usage\" threshold; \"tasks\" and \"letters\" are the leader's): the watch would never end - nothing was done"];
        return die(out, why, 2);
    }
    let session_start = registry::start_time_of(spid);
    let boot = registry::boot_id();
    let session = object(vec![("pid", Value::Num(spid)), ("start", session_start.map_or(Value::Null, Value::Num)), ("boot", boot.clone().map_or(Value::Null, Value::Str))]);
    let copy = object(vec![("pid", Value::Num(spid)), ("start", session_start.map_or(Value::Null, Value::Num)), ("boot", boot.clone().map_or(Value::Null, Value::Str))]);
    // a stop that came before the lock: nothing is said, as when the system ends a program
    if let Ok(signal) = signals.try_recv() {
        return 128 + signal.number;
    }
    let could_not = |out: &mut Out, e: &Fail| {
        let why = e.code.as_deref().map_or_else(|| e.msg.clone(), text::j);
        die(out, cat!["its lock .comm/watch/", agent, ".json could not be taken (", why, ") - nothing was done"], 4)
    };
    match lock::take_lock(&root, Some(&Value::Str(agent.clone())), Some(copy)) {
        Ok(lock::Take::Ok(_)) => {}
        Ok(lock::Take::Held(other)) => {
            let said = |k: &str| json::string_of(other.at(k)).unwrap_or_else(|| text::j("[object Object]"));
            let own = other.at("session").and_then(|s| s.at("pid")).is_some_and(|p| p.same(&Value::Num(spid)));
            let own = if own { "it is this session's own: its exit will wake you - " } else { "" };
            let why = cat!["'", agent, "' already has a watch: pid ", said("pid"), " (since ", said("at"), ") - ", text::j(own), "one per agent, nothing was done"];
            return die(out, why, 2);
        }
        Ok(lock::Take::Error(e)) | Err(e) => return could_not(out, &e),
    }

    let t0 = time::now_ms();
    if let Ok(mut h) = held.lock() {
        *h = Some(Held { root: root.clone(), agent: agent.clone(), since: t0, note: note_of(cfg.value()) });
    }
    let me = Me { root, agent };
    let st = match lock::watch_dir(&me.root) {
        Ok(dir) => State::read(&dir, &me.agent),
        Err(_) => State::default(),
    };
    let repeat_ms = cfg.at("watch").and_then(|w| w.at("repeatMin")).and_then(Value::number).unwrap_or(DEFAULT_REPEAT_MIN) * 60_000.0;
    // a source whose failure was said lately enough and is still held has been failing for sure
    let ledger = Ledger { fails: sources::failed_lately(&st, t0, repeat_ms), ..Ledger::default() };
    let on_disk = st.body(Some(0.0));
    let pass_on_disk = st.pass;
    let mut watch = Watch { me, first: cfg, good: None, session, session_pid: spid, session_start, boot, t0, st, ledger, asker, held, last_saved: on_disk, pass_saved: pass_on_disk.unwrap_or(0.0), warned: false };
    // what was seen unreadable or not running by an earlier watch, a while ago, is not a first sighting for this one
    if !watch.st.pass.is_some_and(|p| p <= t0 && t0 - p <= PASS_GAP_MS) {
        watch.st.set_unseen(Vec::new());
    }
    watch.hear(t0);
    let pause = delay(every_s);
    loop {
        match watch.pass() {
            Ok(Some(code)) => return code,
            Ok(None) => {}
            Err(why) => {
                // as Node names what it threw: the only two the settings can make
                let kind = if text::starts_with(&why, "Maximum") { "RangeError" } else { "TypeError" };
                crate::complain(&format!("watch: internal error: {kind}: {}", text::lossy(&why)));
                let cause = Cause::alone("INTERNAL ERROR", flat(&why, 200), None);
                return watch.finish(1, cause, &[], vec![("error", Value::Str(text::j("EINTERNAL")))]);
            }
        }
        match signals.recv_timeout(pause) {
            Ok(signal) => return watch.stop(signal),
            Err(RecvTimeoutError::Timeout) => {}
            // no thread reads the signals: they are read here, between two passes
            Err(RecvTimeoutError::Disconnected) => {
                std::thread::sleep(pause);
                if let Some(signal) = signals::waiting() {
                    return watch.stop(signal);
                }
            }
        }
    }
}
