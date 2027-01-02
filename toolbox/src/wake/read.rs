//! What is read before anything is typed: the transcript's tail (rule 6), the wait for a turn to end, whether a cold big
//! agent is restarted fresh first (rule 7), and the clear that is proved (`readTurn`, `awaitTurnEnd`, `freshDecision`,
//! `clearFresh` of bin/wake.mjs).

use super::typing::Typist;
use crate::host::{self, Call, Since};
use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, paths, registry, time, Fail};
use std::io::{Read, Seek, SeekFrom};

/// V8's longest text: a tail past it is not read.
const STRING_MAX: u64 = 536_870_888;

/// The state of the session a pid runs. `unknown` when it cannot say, and the caller then rings and says so.
#[derive(Debug)]
pub struct TurnRead {
    /// "idle", "ending", "busy" or "unknown"
    pub state: &'static str,
    pub why: Js,
    /// the registry does not know it
    pub unregistered: bool,
    /// Some when the transcript was read: its last real call
    pub call: Option<Option<Call>>,
}

impl TurnRead {
    fn new(state: &'static str, why: Js) -> TurnRead {
        TurnRead { state, why, unregistered: false, call: None }
    }

    pub fn value(&self) -> Value {
        let mut o = Obj::new();
        o.put("state", Value::Str(text::j(self.state)));
        o.put_str("why", &self.why);
        if self.unregistered {
            o.put("unregistered", Value::Bool(true));
        }
        if let Some(call) = &self.call {
            o.put("call", call.as_ref().map_or(Value::Null, |c| {
                let mut o = Obj::new();
                o.put("at", Value::Num(c.at));
                o.put("context", c.context.clone());
                Value::Obj(o)
            }));
        }
        Value::Obj(o)
    }
}

/// The lines of `text` that are JSON.
fn rows_of(text: &str) -> Vec<Value> {
    text.split('\n').filter(|l| !l.is_empty()).filter_map(|l| json::parse(l.as_bytes())).collect()
}

fn unreadable(code: &str) -> TurnRead {
    TurnRead::new("unknown", cat!["transcript unreadable (", code, ")"])
}

fn tail(pid: &str, path: &[u16], size: u64) -> Result<TurnRead, Js> {
    let host = host::rung_of(pid);
    let coded = |e: std::io::Error| text::j(e.raw_os_error().map_or("UNKNOWN", files::code_of));
    let mut f = std::fs::File::open(files::os(path)).map_err(coded)?;
    let mut n: u64 = 1 << 16;
    loop {
        let len = n.min(size);
        if len > STRING_MAX {
            return Err(text::j("ERR_STRING_TOO_LONG"));
        }
        f.seek(SeekFrom::Start(size - len)).map_err(coded)?;
        let mut bytes = Vec::new();
        (&mut f).take(len).read_to_end(&mut bytes).map_err(coded)?;
        let all = String::from_utf8_lossy(&bytes);
        let body = if len < size { all.split_once('\n').map_or("", |(_, rest)| rest) } else { &*all };
        let rows = rows_of(body);
        let said = |e: Fail| e.msg;
        let turning = host.turn_state(&rows).map_err(said)?;
        let call = host.last_call(&rows).map_err(said)?;
        if (turning.row.is_some() && call.is_some()) || len == size {
            let row = turning.row.and_then(|i| rows.get(i));
            let why = host.describe(turning.state, row, time::now_ms()).map_err(said)?;
            return Ok(TurnRead { state: turning.state, why, unregistered: false, call: Some(call) });
        }
        n *= 4;
    }
}

/// `readTurn`: the registry says which transcript the pid writes, and its tail says what the session is doing.
pub fn read_turn(pid: f64) -> Result<TurnRead, Fail> {
    let hit = registry::lookup(pid)?;
    if !json::truthy(hit.at("ok")) {
        let why = json::string_of(hit.at("why")).unwrap_or_default();
        return Ok(TurnRead { unregistered: true, ..TurnRead::new("unknown", why) });
    }
    let Some(path) = hit.at("transcript").and_then(Value::str) else { return Ok(unreadable("ERR_INVALID_ARG_TYPE")) };
    let size = match std::fs::metadata(files::os(path)) {
        Ok(m) => m.len(),
        Err(e) => {
            let code = e.raw_os_error().map_or("UNKNOWN", files::code_of);
            return Ok(if code == "ENOENT" { TurnRead::new("idle", text::j("no transcript yet - the session has taken no turn")) } else { unreadable(code) });
        }
    };
    let pid = text::number(pid);
    Ok(tail(&pid, path, size).unwrap_or_else(|why| TurnRead::new("unknown", cat!["transcript unreadable (", why, ")"])))
}

// ── after the turn that asked: close's wait, and relay's ────────────────────────────────────────────────────────────

#[derive(Debug)]
pub enum AwaitEnd {
    Ended { waited_ms: f64 },
    Cancel { why: Js, moved: bool },
    Gone,
    Abandoned,
}

#[derive(Debug)]
pub struct Await<'a> {
    pub pid: f64,
    pub transcript: &'a [u16],
    pub offset: u64,
    pub grace_ms: f64,
    pub max_ms: f64,
    /// what was armed, in the words of a cancel
    pub what: &'a str,
}

struct Gained {
    rows: Vec<Value>,
    pos: u64,
}

impl Gained {
    /// What the transcript gained since: a row still being written is read on the next look.
    fn pull(&mut self, transcript: &[u16]) {
        let Ok(meta) = std::fs::metadata(files::os(transcript)) else { return };
        let size = meta.len();
        if size <= self.pos {
            return;
        }
        let Ok(mut f) = std::fs::File::open(files::os(transcript)) else { return };
        let mut bytes = Vec::new();
        if f.seek(SeekFrom::Start(self.pos)).is_err() || (&mut f).take(size - self.pos).read_to_end(&mut bytes).is_err() {
            return;
        }
        let all = String::from_utf8_lossy(&bytes);
        let Some(cut) = all.rfind('\n') else { return };
        let head = all.get(..cut).unwrap_or_default();
        self.rows.extend(rows_of(head));
        self.pos += head.len() as u64 + 1;
    }
}

/// Block until the turn that armed a deferred action has ENDED and `grace_ms` passed with nothing after it.
pub fn await_turn_end(a: &Await) -> Result<AwaitEnd, Fail> {
    let pid = text::number(a.pid);
    let host = host::rung_of(&pid);
    let armed = time::now_ms();
    let mut gained = Gained { rows: Vec::new(), pos: a.offset };
    let mut last_look = 0.0;
    let said = |why: &[u16]| {
        let lead = text::j("the action was");
        match why.windows(lead.len()).position(|w| w == lead) { // no panic: the words are written here, not empty
            Some(i) => cat![why.get(..i).unwrap_or_default(), "the ", a.what, " was", why.get(i + lead.len()..).unwrap_or_default()],
            None => why.to_vec(),
        }
    };
    let sleep = |ms: f64| std::thread::sleep(std::time::Duration::from_secs_f64(ms.max(0.0) / 1000.0));
    loop {
        gained.pull(a.transcript);
        match host.since_arming(&gained.rows)? {
            Since::Cancel(why) => return Ok(AwaitEnd::Cancel { why: said(&why), moved: false }),
            Since::Ended(true) => {
                sleep(a.grace_ms);
                gained.pull(a.transcript);
                if let Since::Cancel(why) = host.since_arming(&gained.rows)? {
                    return Ok(AwaitEnd::Cancel { why: cat![said(&why), " (in the grace)"], moved: false });
                }
                return Ok(AwaitEnd::Ended { waited_ms: time::now_ms() - armed });
            }
            Since::Ended(false) => {}
        }
        // a clear moves the session to a NEW transcript: the person is working in it
        if time::now_ms() - last_look > 2000.0 {
            last_look = time::now_ms();
            let h = registry::lookup(a.pid)?;
            if json::truthy(h.at("ok")) && h.at("transcript").and_then(Value::str).is_none_or(|t| t != a.transcript) {
                let why = cat!["the session moved to a new transcript (a ", host.words().fresh, ") after the ", a.what, " was asked"];
                return Ok(AwaitEnd::Cancel { why, moved: true });
            }
        }
        if !files::exists(&text::j(&format!("/proc/{pid}"))) {
            return Ok(AwaitEnd::Gone);
        }
        if time::now_ms() - armed > a.max_ms {
            return Ok(AwaitEnd::Abandoned);
        }
        sleep(300.0);
    }
}

// ── rule 7 ──────────────────────────────────────────────────────────────────────────────────────────────────────────

pub const FRESH_AGE_MS: f64 = 60.0 * 60_000.0;
pub const FRESH_MIN_CONTEXT: f64 = 300_000.0;

#[derive(Debug, Clone, Copy)]
pub struct Fresh<'a> {
    pub now: Option<f64>,
    pub age_ms: f64,
    pub min_context: f64,
    /// whose inbox is asked, last
    pub root: Option<&'a [u16]>,
}

impl Default for Fresh<'_> {
    fn default() -> Self {
        Fresh { now: None, age_ms: FRESH_AGE_MS, min_context: FRESH_MIN_CONTEXT, root: None }
    }
}

#[derive(Debug, Clone)]
pub struct Decision {
    pub clear: bool,
    pub opted: bool,
    pub why: Js,
}

impl Decision {
    pub fn put(&self, o: &mut Obj) {
        o.put("clear", Value::Bool(self.clear));
        o.put("opted", Value::Bool(self.opted));
        o.put_str("why", &self.why);
    }
}

fn code(e: &Fail) -> Js {
    text::j(e.code.as_deref().unwrap_or("undefined"))
}

/// Why no clear while the inbox says so: a letter from relay says this agent's relay did NOT happen.
fn relay_holds(root: &[u16], agent: &[u16]) -> Option<Js> {
    let dir = paths::join(&[root, &text::j(".comm"), &text::j("inbox"), agent]);
    let names = match files::list(&dir) {
        Ok(n) => n,
        Err(e) if e.code.as_deref() == Some("ENOENT") => return None,
        Err(e) => return Some(cat!["its inbox cannot be read (", code(&e), "), so a letter from relay.mjs may wait there"]),
    };
    let cannot = |what: &[u16]| Some(cat!["a message of its inbox cannot be read (", what, "), so it may be a letter from relay.mjs"]);
    for f in names {
        if !text::ends_with(&f, ".json") {
            continue;
        }
        let p = paths::join(&[&dir, &f]);
        // a regular file only: a link or a folder is not a letter
        match std::fs::symlink_metadata(files::os(&p)) {
            Ok(m) if !m.is_file() => continue,
            Ok(_) => {}
            Err(e) => match e.raw_os_error().map_or("UNKNOWN", files::code_of) {
                "ENOENT" => continue,
                other => return cannot(&text::j(other)),
            },
        }
        let bytes = match files::read(&p) {
            Ok(b) => b,
            Err(e) if e.code.as_deref() == Some("ENOENT") => continue,
            Err(e) => return cannot(&code(&e)),
        };
        match json::parse(&bytes) {
            None => return cannot(&text::j("SyntaxError")),
            Some(Value::Null) => return cannot(&text::j("TypeError")),
            Some(v) if v.at("from").is_some_and(|f| f.is("relay.mjs")) => {
                return Some(text::j("a letter from relay.mjs waits in its inbox: its relay did not happen, so its handoff is not proved"))
            }
            Some(_) => {}
        }
    }
    None
}

/// `x.toLocaleString("en-US")` of a context as its file gives it.
fn counted(context: &Value) -> Js {
    match context {
        Value::Str(s) => s.clone(),
        Value::Bool(b) => text::j(if *b { "true" } else { "false" }),
        v => text::j(&text::en_us(registry::number(Some(v)))),
    }
}

/// The names `freshRestart` holds: None when unset, Err when it is no list of names.
pub(super) fn fresh_list(cfg: Option<&Value>) -> Option<Result<Vec<Js>, ()>> {
    let list = cfg.filter(|c| c.truthy()).and_then(|c| c.at("freshRestart"))?;
    let Value::Arr(a) = list else { return Some(Err(())) };
    Some(a.0.iter().map(|x| x.str().cloned().ok_or(())).collect())
}

pub(super) const FRESH_NOT_A_LIST: &str = "freshRestart in .comm/config.json is not a list of agent names, so nobody is opted in";

/// Rule 7's decision. `turn` is `read_turn`'s answer, its call included.
pub fn fresh_decision(agent: &[u16], cfg: Option<&Value>, turn: Option<&TurnRead>, f: Fresh) -> Decision {
    let out = |why: &str| Decision { clear: false, opted: false, why: text::j(why) };
    let list = match fresh_list(cfg) {
        None => return out("not opted in"),
        Some(Err(())) => return out(FRESH_NOT_A_LIST),
        Some(Ok(list)) => list,
    };
    if !list.iter().any(|a| a == agent) {
        return out("not opted in");
    }
    let no = |why: Js| Decision { clear: false, opted: true, why };
    let words = host::words();
    match registry::program_for(cfg, agent) {
        Some(p) if p == host::DEFAULT_PROGRAM => {}
        Some(_) => return no(cat!["it runs on ", host::OTHER_PROGRAM, ", and a fresh restart is a ", words.fresh, " typed into ", words.product]),
        None => return no(text::j("its \"program\" in .comm/config.json cannot be read")),
    }
    // `cfg.leader || "leader"`, compared with `===`
    let is_leader = match cfg.and_then(|c| c.at("leader")).filter(|l| l.truthy()) {
        Some(leader) => leader.str().is_some_and(|l| l.as_slice() == agent),
        None => text::eq(agent, "leader"),
    };
    let at_root = crate::js::prop(cfg.and_then(|c| c.at("agents")).filter(|a| a.truthy()), agent).is_some_and(|p| p.is("."));
    if is_leader || at_root {
        return no(text::j("a leader is never restarted fresh, whatever freshRestart says"));
    }
    let Some(turn) = turn.filter(|t| t.state == "idle") else {
        return no(cat!["its turn reads ", turn.map_or("unread", |t| t.state), ", and only an idle session is restarted"]);
    };
    let Some(Some(c)) = &turn.call else { return no(text::j("no API call in its transcript yet")) };
    let now = f.now.unwrap_or_else(time::now_ms);
    let min = ((now - c.at) / 60_000.0).floor();
    if now - c.at <= f.age_ms {
        return no(cat!["last call ", min, " min ago, its cache is still warm"]);
    }
    if registry::number(Some(&c.context)) < f.min_context {
        let floor = text::j(&text::en_us(f.min_context));
        return no(cat!["context ", counted(&c.context), ", under the ", floor, " a fresh start pays back"]);
    }
    if let Some(held) = f.root.and_then(|root| relay_holds(root, agent)) {
        return no(held);
    }
    Decision { clear: true, opted: true, why: cat!["context ", counted(&c.context), ", last call ", min, " min ago"] }
}

// ── the clear, proved ───────────────────────────────────────────────────────────────────────────────────────────────

#[derive(Debug, Default)]
pub struct Cleared {
    pub cleared: bool,
    pub typed: bool,
    pub why: Js,
}

impl Cleared {
    pub fn value(&self) -> Value {
        let mut o = Obj::new();
        o.put("cleared", Value::Bool(self.cleared));
        o.put("typed", Value::Bool(self.typed));
        o.put_str("why", &self.why);
        Value::Obj(o)
    }
}

/// Type the host's clear and PROVE it: a new transcript for this pid in the registry, or nothing is claimed. `lookup` is the
/// registry's; `w` only sends, waits and tells the time.
pub fn clear_fresh<T: Typist>(w: &mut T, lookup: &mut dyn FnMut() -> Result<Value, Fail>, confirm_ms: f64) -> Result<Cleared, Fail> {
    let before = lookup()?;
    if !json::truthy(before.at("ok")) {
        let why = json::string_of(before.at("why")).unwrap_or_default();
        return Ok(Cleared { why: cat!["not restarted fresh: the registry cannot name its transcript (", why, "), so a clear could not be proved and none was typed"], ..Cleared::default() });
    }
    let fresh = text::j(host::words().fresh);
    let a = w.send(&fresh);
    if a.status != Some(0) {
        let said = text::trim(&a.stderr);
        return Ok(Cleared { why: cat!["not restarted fresh: send-text failed (", text::head(&said, 80), ")"], ..Cleared::default() });
    }
    let enter = text::j(w.keys().enter);
    w.send(&enter);
    let t0 = w.now();
    loop {
        // a miss here is a session start between two entries: keep looking
        let h = lookup()?;
        let same = match (h.at("transcript"), before.at("transcript")) {
            (None, None) => true,
            (Some(a), Some(b)) => a.same(b),
            _ => false,
        };
        if json::truthy(h.at("ok")) && !same {
            let why = cat!["restarted fresh first, confirmed: the registry names a new transcript ", w.now() - t0, " ms later"];
            return Ok(Cleared { cleared: true, typed: true, why });
        }
        if w.now() - t0 >= confirm_ms {
            return Ok(Cleared { cleared: false, typed: true, why: cat!["clear not confirmed: the registry still names the same transcript ", confirm_ms, " ms later"] });
        }
        w.sleep(100.0);
    }
}
