//! `toolbox reopen` (bin/reopen.mjs): mail for a closed agent its project declared: open it, once, inside the caps, minimized.
//! What can go wrong is a machine full of windows, and each rule of the Node tool is kept here in its order.

mod chain;
mod tell;

use crate::config::{self, Config};
use crate::grammar::{self, Grammar};
use crate::{host, ours};
use crate::json::{self, Obj, Value};
use crate::procs::{self, Done, Limits};
use crate::team::{self, Lock, Taken};
use crate::terminal;
use crate::text::{self, Js};
use crate::wake::agent::{self, Resolved};
use crate::{files, names, paths, registry, rules, sha1, time, usage, Fail, Out};
use std::process::Command;
use std::time::Duration;

const HELP: &str = concat!(
    "node .comm/bin/reopen.mjs <agent> [--root <dir>]             what wake.mjs runs, detached, from the sender's hook\n",
    "node .comm/bin/reopen.mjs <agent> [--root <dir>] --now       without waiting out a recent refusal: what a close runs, room having just been freed\n",
    "node .comm/bin/reopen.mjs <agent> [--root <dir>] --dry-run   what it would do and why, and WHEN: nothing opened, nobody told, no timer armed"
);
const GRAMMAR: Grammar = Grammar { tool: "reopen", known: &["--now", "--dry-run"], valued: &["--root"], words: 1, eaten: false };

const KITTEN_MS: u64 = 3000;
const SYSTEMD_MS: u64 = 10_000;
const RETRIES: i64 = 6;
const LAUNCH_PRINT: Duration = Duration::from_secs(30);
const LAUNCH: Duration = Duration::from_secs(60);
const SEND: Duration = Duration::from_secs(5);
const WAKE: Duration = Duration::from_secs(10);

/// The run ends here, with this exit or this fault: what it holds is let go on the way out.
enum Stop {
    Exit(i32),
    Fault(Fail),
}

impl From<Fail> for Stop {
    fn from(f: Fail) -> Stop {
        Stop::Fault(f)
    }
}

type Step<T = ()> = Result<T, Stop>;

fn done<T>() -> Step<T> {
    Err(Stop::Exit(0))
}

/// `a > b` as JavaScript compares two values: as texts when both are, else as numbers.
fn gt(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (Some(Value::Str(x)), Some(Value::Str(y))) => x > y,
        _ => crate::js::number(a) > crate::js::number(b),
    }
}

/// `a >= b`
fn ge(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (Some(Value::Str(x)), Some(Value::Str(y))) => x >= y,
        _ => crate::js::number(a) >= crate::js::number(b),
    }
}

/// `a === b`
fn same(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(a), Some(b)) => a.same(b),
        _ => false,
    }
}

fn truthy<'a>(v: Option<&'a Value>) -> Option<&'a Value> {
    v.filter(|v| v.truthy())
}

/// `m.id || m.ts`
fn key_of(m: &Value) -> Option<&Value> {
    truthy(m.at("id")).or_else(|| m.at("ts"))
}

/// `${v}`
fn word(v: Option<&Value>) -> Js {
    crate::js::shown(v).unwrap_or_default()
}

fn date_str(s: &[u16]) -> f64 {
    time::date_parse(s).unwrap_or(f64::NAN)
}

/// `Date.parse(v)`
fn date_of(v: Option<&Value>) -> f64 {
    v.map_or(f64::NAN, |v| date_str(&word(Some(v))))
}

fn string(s: &str) -> Value {
    Value::Str(text::j(s))
}

fn said(s: &[u16]) -> Value {
    Value::Str(s.to_vec())
}

fn object(pairs: Vec<(&str, Value)>) -> Value {
    let mut o = Obj::new();
    for (k, v) in pairs {
        o.put(k, v);
    }
    Value::Obj(o)
}

fn iso(ms: f64) -> Value {
    Value::Str(time::to_iso(ms))
}

fn now() -> f64 {
    time::now_ms()
}

/// The local hour and minute.
fn hhmm(ms: f64) -> Js {
    if !(ms.abs() <= 8.64e15) {
        return text::j("NaN:NaN");
    }
    let t = time::Zone::here().fields_at(ms.trunc());
    text::j(&format!("{:02}:{:02}", t.hour, t.minute))
}

struct Times {
    start: f64,
    settle: f64,
    retry: f64,
    tell: f64,
    lock: f64,
}

struct Reopen<'a> {
    out: &'a mut Out,
    agent: Js,
    root: Js,
    cfg: Config,
    /// the timer's unit this run is, "" for none
    unit: Js,
    /// its place in a chain of retries: the burst's 12 hex, and n
    attempt: Option<(Js, i64)>,
    dry: bool,
    at_once: bool,
    phys: Js,
    unit_base: Js,
    dir: Js,
    /// where the tools still in Node are
    bin: Js,
    times: Times,
    agent_lock: Option<Lock>,
    launch_lock: Option<Lock>,
    chain_n: Option<i64>,
}

impl Reopen<'_> {
    fn say(&mut self, what: &[u16]) {
        let line = cat!["reopen ", self.agent, ": ", what];
        self.out.line(&line);
        self.out.flush();
    }

    fn in_dir(&self, name: &[u16]) -> Js {
        paths::join(&[&self.dir, name])
    }

    fn rec_of(&self, a: &[u16]) -> Js {
        self.in_dir(&cat![a, ".json"])
    }

    /// A project deleted under this: nothing to say, and nowhere to say it.
    fn gone(&self) -> bool {
        !files::exists(&config::comm_path(&self.root, &["config.json"]))
    }

    fn read_rec(&self, a: &[u16]) -> Value {
        truthy(registry::read_json(&self.rec_of(a)).as_ref()).cloned().unwrap_or_else(|| object(Vec::new()))
    }

    fn rec(&self) -> Value {
        self.read_rec(&self.agent)
    }

    /// The record of `a` with these keys over it, whole or not at all.
    fn note_of(&self, a: &[u16], more: Vec<(&str, Value)>) -> Step {
        if self.gone() {
            return done();
        }
        let mut o = crate::json::spread(self.read_rec(a));
        o.put_str("agent", a);
        for (k, v) in more {
            o.put(k, v);
        }
        let tmp = cat![self.rec_of(a), ".t", std::process::id()];
        if files::mkdirs(&self.dir).is_ok() {
            let text = cat![crate::js::stringify(&Value::Obj(o), 1)?, "\n"];
            if files::write(&tmp, &text).is_ok() {
                let _ = files::rename(&tmp, &self.rec_of(a));
            }
        }
        Ok(())
    }

    fn note(&self, more: Vec<(&str, Value)>) -> Step {
        self.note_of(&self.agent.clone(), more)
    }

    fn write_whole(&self, f: &[u16], data: &[u16]) -> Result<(), Fail> {
        let tmp = cat![f, ".t", std::process::id()];
        let r = files::write(&tmp, data).and_then(|()| files::rename(&tmp, f));
        if r.is_err() {
            let _ = files::remove(&tmp);
        }
        r
    }

    fn asks(&self, a: &[u16]) -> Option<Vec<Value>> {
        team::asks_for(&self.root, a)
    }

    fn pids(&self) -> Option<Vec<f64>> {
        let state = team::live_state(&self.root)?;
        let list = state.at("agents").and_then(Value::obj).and_then(|a| a.get(&self.agent)).and_then(|a| a.at("pids"));
        Some(match list {
            Some(Value::Arr(a)) => a.0.iter().filter_map(Value::number).collect(),
            _ => Vec::new(),
        })
    }

    fn running(&self) -> bool {
        self.pids().is_some_and(|p| !p.is_empty())
    }

    fn closed_of(&self) -> Option<Value> {
        registry::read_json(&config::comm_path(&self.root, &["close", &text::lossy(&cat![self.agent, ".json"])]))
    }

    /// The burst is the oldest mail that asks ANEW: newer than a close forced over mail, and than the mail an opening was
    /// spent on.
    fn oldest_anew<'m>(&self, asks: &'m [Value]) -> Option<&'m Value> {
        let closed = self.closed_of();
        let forced = closed.as_ref().filter(|c| truthy(c.at("forced")).is_some()).map(|c| word(c.at("at"))).unwrap_or_default();
        let rec = self.rec();
        let tried = truthy(rec.at("tried")).map(|t| word(Some(t))).unwrap_or_default();
        let since = Value::Str(forced.max(tried));
        asks.iter().find(|m| gt(m.at("ts"), Some(&since))).or_else(|| asks.first())
    }

    /// Is this mail one that opens anything? "" if it would, else why not: the checks below the lock, read only.
    fn wont_open(&self, asks: Option<&[Value]>) -> Step<Js> {
        let Some(a) = asks else { return Ok(Js::new()) };
        let Some(newest) = a.last().map(|m| m.at("ts")) else { return Ok(text::j("nothing waiting for it asks anything (an fyi asks nothing)")) };
        if let Some(c) = self.closed_of().filter(|c| truthy(c.at("forced")).is_some() && ge(c.at("at"), newest)) {
            let by = truthy(c.at("by")).map(|b| cat![" by ", word(Some(b))]).unwrap_or_default();
            return Ok(cat!["a close was forced over this mail at ", word(c.at("at")), by, ": it stands until newer mail"]);
        }
        let r = self.rec();
        if truthy(r.at("tried")).is_some() && ge(r.at("tried"), newest) {
            return Ok(cat!["it was opened at ", word(r.at("opened_at")), " for this very mail and is closed again with the mail unread: not again"]);
        }
        Ok(if self.running() { text::j("already running") } else { Js::new() })
    }

    /// The agent's lock: one of these per agent, whichever hook came first. False: a dry run, which takes nothing.
    fn take_agent(&mut self) -> Step {
        if self.dry {
            return Ok(());
        }
        let wait = if self.unit.is_empty() { 0 } else { KITTEN_MS + 2 * SYSTEMD_MS + 5000 };
        let path = self.in_dir(&cat![self.agent, ".lock"]);
        match team::take_lock(&path, wait as f64) {
            Taken::Held(lock) => self.agent_lock = Some(lock),
            Taken::Lent => {}
            Taken::Cannot(why) => return self.cannot_lock(&why),
            Taken::Refused(_) => {
                let more = if self.unit.is_empty() { Js::new() } else { self.retry_later(false, None, false)? };
                self.say(&cat!["another reopening of it is under way.", more]);
                return done();
            }
        }
        Ok(())
    }

    fn run_dry(&mut self) -> Step {
        // at a lock it cannot take, what the run would do there, in its order and written nowhere
        let lock = self.in_dir(&cat![self.agent, ".lock"]);
        let fault = team::lock_fault(&lock);
        if fault.is_some() && team::held_by(&lock).is_some() {
            self.say(&text::j("would be refused: another reopening of it is under way"));
            return done();
        }
        if let Some(f) = fault {
            let a = self.asks(&self.agent);
            let no = self.wont_open(a.as_deref())?;
            let head = cat!["would be refused: its lock cannot be taken (", f, ")"];
            if !no.is_empty() {
                self.say(&cat![head, ", and nothing would open: ", no]);
                return done();
            }
            let inbox = object(vec![("id", string("inbox"))]);
            let o = match &a {
                Some(a) => self.oldest_anew(a).cloned().unwrap_or_else(|| object(Vec::new())),
                None => inbox,
            };
            let c = self.chain_of(&o);
            let n = text::round(self.step_ms(0) / 60_000.0);
            let at = now() + self.step_ms(0);
            let t = self.told_of(&o).filter(|t| date_str(t) + self.span_ms() > at);
            let told = t.as_ref().map(|t| date_str(t));
            let tail = match c {
                Err(why) => {
                    let then = match told {
                        Some(t) => cat!["tells nobody (told at ", hhmm(t), ", not again before ", hhmm(t + self.span_ms()), ")"],
                        None => text::j("tells the owner and the leader"),
                    };
                    cat!["nothing opens it until it can, and no timer can try (", why, "): a later hook looks; if systemd-run arms the hook's try all the same, that try arms nothing and ", then]
                }
                Ok(c) if !c.unit.is_empty() => {
                    let more = if c.base.is_empty() { "; a hook arms one try more, which finds it and ends" } else { "" };
                    cat!["a chain of tries for this mail is under way (", c.unit, "): that chain tells, not this", more]
                }
                Ok(c) if !c.base.is_empty() => {
                    let words = self.told_words(&o, now());
                    cat!["a timer of this mail's is pending (", c.base, "): its run tries, and ", words]
                }
                Ok(_) => {
                    let over = text::round((self.span_ms() - 300_000.0) / 60_000.0);
                    let when = match told {
                        Some(t) => cat!["the last (they were told of this mail at ", hhmm(t), ")"],
                        None => text::j("the first and the last"),
                    };
                    cat!["nothing opens it until it can; a timer tries in ", n, " min, then ", RETRIES as f64, " times more over ", over, " min, telling the owner and the leader at ", when, ", then a later hook"]
                }
            };
            self.say(&cat![head, ": ", tail]);
            return done();
        }
        // what the record says of a chain, as what it is
        let rec = self.rec();
        let asks = self.asks(&self.agent).unwrap_or_default();
        let oldest = self.oldest_anew(&asks).cloned();
        if let (Some(r), Some(o)) = (truthy(rec.at("retry")), &oldest) {
            let n = r.at("n").and_then(Value::number).filter(|n| n.fract() == 0.0 && *n >= 0.0 && *n < RETRIES as f64);
            let at = date_of(r.at("at"));
            if let Some(n) = n.filter(|_| same(r.at("for"), key_of(o)) && at.is_finite()) {
                let unit = truthy(r.at("unit")).map_or_else(|| text::j("its unit unrecorded"), |u| word(Some(u)));
                let due = if at < now() { "was due" } else { "due" };
                self.say(&cat!["the record's last retry: try ", n + 1.0, " of ", RETRIES as f64, ", ", unit, ", ", due, " ", hhmm(at), "; a chain under way writes no file - systemctl --user list-timers 'comm-reopen-*' shows it"]);
            }
        }
        if let Some((_, n)) = &self.attempt {
            let n = *n as f64 + 1.0;
            self.say(&cat!["this run is try ", n, " of ", RETRIES as f64, " of a chain (COMM_REOPEN_TRY)"]);
        }
        Ok(())
    }

    /// The agent's lock cannot be written: no holder, and nothing opens it until it can be.
    fn cannot_lock(&mut self, why: &[u16]) -> Step {
        let a = self.asks(&self.agent);
        let no = self.wont_open(a.as_deref())?;
        let head = cat!["its lock cannot be taken (", why, ")"];
        if !no.is_empty() {
            self.say(&cat![head, ", and nothing would open: ", no]);
            return done();
        }
        if self.unit.is_empty() {
            let armed = self.arm_chain(a.as_deref())?;
            self.say(&cat![head, ": nothing opens it until it can; ", armed]);
            return done();
        }
        // an inbox that cannot be read keys its chain on "inbox"
        let o = match &a {
            Some(a) => self.oldest_anew(a).cloned().unwrap_or_else(|| object(Vec::new())),
            None => object(vec![("id", string("inbox"))]),
        };
        let unread = a.is_none();
        let line = cat!["son verrou ne peut pas être pris (", why, ")", if unread { ", et sa boîte ne peut pas être lue" } else { "" }];
        let detail = cat!["Its lock .comm/reopen/", self.agent, ".lock cannot be taken (", why, ")", if unread { ", and its inbox cannot be read" } else { "" }, ": nothing opens it until it can."];
        let mine = self.attempt.as_ref().is_some_and(|(h, _)| *h == chain::key_hash(&o));
        let u0 = self.unit_of(&o);
        let own_name = self.unit == u0 || (self.unit.starts_with(&u0) && chain::rearmed(self.unit.get(u0.len()..).unwrap_or_default()));
        if (self.attempt.is_some() && !mine) || (self.unit.starts_with(&self.unit_base) && !own_name) {
            let b = self.arm(self.step_ms(0), &o, false, None);
            let at = now() + self.step_ms(0);
            if let Ok(b) = b {
                let what = if b.armed {
                    let words = self.told_words(&o, at);
                    cat!["this mail's first try is armed at ", hhmm(at), " (", b.unit, "); its run ", words]
                } else {
                    cat!["a timer of this mail's is pending (", b.unit, "): its run is the first try"]
                };
                self.say(&cat![head, ": this try was for an earlier burst: ", what]);
                return done();
            }
        }
        if !mine {
            // a first try: it lists its burst's units before it begins a chain
            let c = match self.chain_of(&o) {
                Ok(c) => c,
                Err(listing) => {
                    let t = self.told_of(&o);
                    if t.is_none() {
                        let detail = cat![detail, " Whether a chain of tries for it is under way cannot be read (", listing, "): no timer tries again; a later hook looks."];
                        self.alarm_unrecorded(&line, &detail, &o)?;
                    }
                    let told = match t.map(|t| date_str(&t)) {
                        Some(t) => cat!["the owner and the leader were told of this mail at ", hhmm(t), " (.comm/wake/notified.jsonl): not again before ", hhmm(t + self.span_ms())],
                        None => text::j("the owner and the leader told"),
                    };
                    self.say(&cat![head, ": cannot tell whether a chain of tries for this mail is under way (", listing, "): no timer armed, a later hook looks; ", told]);
                    return done();
                }
            };
            if !c.unit.is_empty() {
                self.say(&cat![head, ": a chain of tries for this mail is under way (", c.unit, "): that chain tells, not this"]);
                return done();
            }
            let t = self.told_of(&o);
            if t.is_none() {
                let detail = cat![detail, self.plan_of(0)];
                self.alarm_unrecorded(&line, &detail, &o)?;
            }
            let more = self.retry_later(false, Some(&o), true)?;
            let told = match t.map(|t| date_str(&t)) {
                Some(t) => cat![" The owner and the leader were told of this mail at ", hhmm(t), " (.comm/wake/notified.jsonl): not again before ", hhmm(t + self.span_ms()), "."],
                None => Js::new(),
            };
            self.say(&cat![head, ": nothing opens it until it can.", told, more]);
            return done();
        }
        // a retry of its chain: on, silent - and at its spent try it always tells
        let more = self.retry_later(false, Some(&o), false)?;
        if self.chain_n.is_some_and(|n| n >= RETRIES) {
            let detail = cat![detail, more];
            self.alarm_unrecorded(&line, &detail, &o)?;
        }
        self.say(&cat![head, ": nothing opens it until it can.", more]);
        done()
    }

    fn live_server(&self, value: &[u16], program: &[u16]) -> Option<Js> {
        let server = terminal::address(value);
        (!server.is_empty() && terminal::answers(&server, program)).then_some(server)
    }

    /// The server to open in when none is around this run: never one of the checks', else the one whose process started first.
    fn any_server(&self) -> Step<Option<Js>> {
        let mut socks: Vec<Js> = Vec::new();
        for w in terminal::windows()? {
            if !socks.contains(&w.sock) {
                socks.push(w.sock);
            }
        }
        let mut facts: Vec<(f64, usize, Js)> = Vec::new();
        for (i, s) in socks.into_iter().enumerate() {
            let pid = terminal::server_pid(&s).map(|p| p.to_string());
            let environ = pid.as_deref().and_then(procs::environ);
            if environ.is_some_and(|e| e.iter().any(|v| text::eq(v, names::BENCH_MARK))) {
                continue;
            }
            let start = pid.as_deref().and_then(procs::start_tick).and_then(|t| t.parse::<f64>().ok()).filter(|&t| t != 0.0 && !t.is_nan()).unwrap_or(f64::INFINITY);
            facts.push((start, i, s));
        }
        facts.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
        Ok(facts.into_iter().next().map(|f| f.2))
    }

    /// `node <bin>/<script> ...` with the server this run opens in, in the project's folder.
    fn launch(&self, args: &[Js], server: Option<&Js>, limit: Duration) -> Done {
        let script = args.first().map(Vec::as_slice).unwrap_or_default();
        let rest: Vec<&[u16]> = args.iter().skip(1).map(Vec::as_slice).collect();
        let mut c = ours::tool(script, &rest);
        c.current_dir(files::os(&self.root));
        let var = terminal::words().server_var;
        match server {
            Some(s) => c.env(var, files::os(s)),
            None => c.env_remove(var),
        };
        procs::spawn_sync(c, Limits::read(limit))
    }

    /// Open it: every refusal first, then the project's lock, held past the launch until the session has taken its share.
    fn open(&mut self, asks: Vec<Value>) -> Step {
        let newest = asks.last().map(|m| word(m.at("ts"))).unwrap_or_default();
        let d = self.cfg.at("reopen").and_then(|r| crate::js::prop(Some(r), &self.agent)).filter(|d| d.truthy()).cloned().unwrap_or_else(|| object(Vec::new()));
        let mut argv = vec![paths::join(&[&self.bin, &text::j("launch.mjs")]), self.agent.clone(), text::j("--reopen")];
        for (flag, key) in [("--model", "model"), ("--effort", "effort"), ("--prompt", "say")] {
            argv.push(text::j(flag));
            argv.push(crate::js::shown(d.at(key))?);
        }
        argv.push(text::j("--os-window"));
        argv.push(text::j("--minimized"));
        // a timer's run has no server around it: any of this user's will do, the window is minimized
        let var = terminal::words().server_var;
        let around = std::env::var_os(var).map(|v| files::name(&v)).unwrap_or_default();
        let server = match self.live_server(&around, &[]) {
            Some(s) => Some(s),
            None => self.any_server()?.map(|s| terminal::address_of(&s)),
        };

        let program = registry::program_for(Some(self.cfg.value()), &self.agent);
        if program != Some(host::DEFAULT_PROGRAM) {
            let why = match program {
                Some(_) => cat!["'", self.agent, "' was not reopened: it runs on ", host::OTHER_PROGRAM, " (\"program\" in .comm/config.json), which is not supported yet, and its mail waits in its inbox."],
                None => cat!["'", self.agent, "' was not reopened: its \"program\" in .comm/config.json cannot be read (node .comm/bin/config.mjs says why), and its mail waits in its inbox."],
            };
            if self.dry {
                self.say(&cat!["would be refused: ", why]);
                return done();
            }
            return self.refuse(&why);
        }
        if !self.dry {
            let u = self.usage_now()?;
            if !json_true(&u, "ok") {
                return self.refuse_usage(&u);
            }
        }
        let mut print = argv.clone();
        print.push(text::j("--print"));
        let checked = self.launch(&print, server.as_ref(), LAUNCH_PRINT);
        let launch_lock = config::comm_path(&self.root, &["launch.lock"]);
        if self.dry {
            let fault = (checked.status == Some(0)).then(|| team::lock_fault(&launch_lock)).flatten();
            let what = if checked.status != Some(0) {
                cat!["would be refused: ", chain::clean(&checked)]
            } else if let Some(f) = fault {
                cat!["would be refused: the project's launch lock cannot be taken (", f, "): a later hook looks again"]
            } else {
                cat!["would open it now, for ", asks.len(), " message(s), the newest ", newest]
            };
            self.say(&what);
            return done();
        }
        if checked.status != Some(0) {
            let why = chain::clean(&checked);
            if self.is_up(&why) {
                self.say(&text::j("already running"));
                return done();
            }
            return self.refuse(&why);
        }

        // the project's lock, past the launch (launch.mjs borrows it)
        match team::take_lock(&launch_lock, self.times.lock) {
            Taken::Held(lock) => self.launch_lock = Some(lock),
            Taken::Lent => {}
            Taken::Cannot(why) => {
                let more = self.retry_later(true, None, false)?;
                let line = cat!["le verrou de lancement du projet ne peut pas être pris (", why, ")"];
                let detail = cat!["The project's launch lock cannot be taken (", why, "): no launch here can read its caps as one step until it can. A later hook looks again.", more];
                self.tell(&line, &detail, None)?;
                self.say(&cat!["the project's launch lock cannot be taken (", why, "): a later hook looks again.", more]);
                return done();
            }
            Taken::Refused(holder) => {
                let by = if holder.truthy() { cat![" (pid ", word(holder.at("pid")), ")"] } else { Js::new() };
                let mins = text::round(self.times.lock / 60_000.0);
                let more = self.retry_later(true, None, false)?;
                let line = cat!["le verrou de lancement du projet reste pris depuis ", mins, " min", by];
                let detail = cat!["The project's launch lock has been held for ", mins, " min", by, ": every launch here waits behind it. A later hook looks again.", more];
                self.tell(&line, &detail, None)?;
                self.say(&cat!["the project's launch lock stayed held: a later hook looks again.", more]);
                return done();
            }
        }
        // read again under it: the wait may have been long
        if self.running() {
            self.say(&text::j("already running"));
            return done();
        }
        let waiting = self.asks(&self.agent).unwrap_or_default();
        let Some(covers) = waiting.last().map(|m| m.at("ts").cloned().unwrap_or(Value::Null)) else {
            self.say(&text::j("its mail has gone meanwhile"));
            return done();
        };
        let opened_for = self.oldest_anew(&waiting).and_then(key_of).cloned().unwrap_or(Value::Null);
        let tried = self.rec();
        let tried = truthy(tried.at("tried")).cloned().unwrap_or_else(|| string(""));
        if ge(Some(&tried), Some(&covers)) {
            self.say(&text::j("its newer mail has gone meanwhile, and it was opened once already for the rest: not again"));
            return done();
        }

        let r = self.launch(&argv, server.as_ref(), LAUNCH);
        let why = chain::clean(&r);
        // the window cannot be found, or no id came back: a session went out and is perhaps not there - an opening spent
        let went_out = ["no such window is there", "returned no window id", "ETIMEDOUT"].iter().any(|w| crate::js::includes(&why, &text::j(w)));
        if r.status != Some(0) && !went_out {
            if self.is_up(&why) {
                self.say(&text::j("already running"));
                return done();
            }
            return self.refuse(&why);
        }
        let shown = cat![text::from_bytes(&r.stdout), text::from_bytes(&r.stderr)];
        let window = chain::window_in(&shown).map_or(Value::Null, Value::Num);
        let window_said = word(Some(&window));
        self.note(vec![
            ("tried", covers.clone()), ("opened_for", opened_for.clone()), ("opened_at", iso(now())), ("window", window),
            ("refused", Value::Null), ("refused_at", Value::Null), ("usage_refused", Value::Bool(false)), ("told_for", Value::Null),
            ("owner_for", Value::Null), ("leader_for", Value::Null), ("told_at", Value::Null), ("told", Value::Null),
            ("pending_tell", Value::Null), ("started", Value::Null), ("gathering", Value::Null), ("retry", Value::Null),
        ])?;

        // the effect: its own start ran, or its mail has left the box
        let t0 = now();
        let (mut pid, mut started) = (0.0, false);
        while now() - t0 < self.times.start && !started {
            if self.gone() {
                return done();
            }
            let pids = self.pids();
            pid = pids.as_ref().and_then(|p| p.first()).copied().unwrap_or(0.0);
            if pids.is_some() && pid == 0.0 && now() - t0 > 3000.0 {
                break;
            }
            // the FIELD `ok`: `lookup` answers for a pid that never registered too, and says so there
            started = pid != 0.0 && (json::truthy(registry::lookup(pid)?.at("ok")) || self.asks(&self.agent).is_some_and(|left| !left.iter().any(|m| same(m.at("ts"), Some(&covers)))));
            agent::sleep(200.0);
        }
        if !started {
            let secs = self.times.start / 1000.0;
            let line = if pid != 0.0 {
                cat!["fenêtre ", window_said, " ouverte, sa session n'a pas démarré en ", text::round(secs), " s (un dialogue ?)"]
            } else {
                cat!["fenêtre ", window_said, " ouverte, et sa session est morte à l'instant"]
            };
            self.note(vec![("started", Value::Bool(false)), ("gave_up_at", iso(now()))])?;
            self.launch_lock = None;
            let detail = if pid != 0.0 {
                cat!["Window ", window_said, " was opened and pid ", pid, " is alive, but its SessionStart never ran in ", secs, " s and its mail is still there: a dialog at its start, probably."]
            } else {
                cat!["Window ", window_said, " was opened and no session of it is alive any more. It is not opened again for this mail."]
            };
            self.tell(&line, &detail, Some(&opened_for))?;
            self.say(&line);
            return Err(Stop::Exit(1));
        }
        self.note(vec![("started", Value::Bool(true)), ("started_after_ms", Value::Num(now() - t0))])?;
        let t = now();
        while now() - t < self.times.settle && team::turn_now(pid).state != Some("busy") {
            agent::sleep(200.0);
        }
        agent::sleep(self.times.settle.min(1000.0));
        self.launch_lock = None;
        self.mark(pid, &window_said, &opened_for, server.as_ref())?;
        self.say(&cat!["opened in window ", window_said, ", for ", waiting.len(), " message(s)"]);
        done()
    }

    /// A session nothing can close holds its place under the caps until a person comes: marked here if that is all it lacks,
    /// said if not.
    fn mark(&mut self, pid: f64, window: &[u16], opened_for: &Value, server: Option<&Js>) -> Step {
        let marked = |w: &Resolved, agent: &[u16]| match w {
            Resolved::Found { win, .. } => win.vars.obj().and_then(|v| v.get(&text::j(names::LAUNCHED_VAR))).and_then(Value::str).is_some_and(|v| v == agent),
            Resolved::No { .. } => false,
        };
        let look = || -> Step<Resolved> { Ok(agent::resolve_window(pid, &terminal::windows()?)) };
        let mut found = look()?;
        for _ in 0..2 {
            if marked(&found, &self.agent) {
                break;
            }
            agent::sleep(250.0);
            found = look()?;
        }
        if !marked(&found, &self.agent) {
            if let Resolved::Found { win, .. } = &found {
                if win.shell_pid.as_ref().and_then(Value::number) == Some(pid) {
                    terminal::mark(win, names::LAUNCHED_VAR, &self.agent, server.map(Vec::as_slice));
                    found = look()?;
                }
            }
        }
        if !marked(&found, &self.agent) && self.pids().is_some_and(|p| p.contains(&pid)) {
            self.note(vec![("marked", Value::Bool(false))])?;
            let what = match &found {
                Resolved::Found { win, .. } => cat!["window ", word(win.id.as_ref())],
                Resolved::No { why } => why.clone(),
            };
            let line = cat!["fenêtre ", window, " ouverte sans sa marque : seule une personne peut la fermer"];
            let detail = cat!["Pid ", pid, " is up and working, but its window carries no ", names::LAUNCHED_VAR, " mark (", what, "), so neither it nor close.mjs --agent can close it: a person must, when it is done."];
            self.tell(&line, &detail, Some(opened_for))?;
        }
        Ok(())
    }

    /// Everything after the agent's lock.
    fn body(&mut self) -> Step {
        if self.dry {
            self.run_dry()?;
        }
        self.take_agent()?;
        // its own end: an arm below writes it again
        if !self.unit.is_empty() && !self.dry {
            let rec = self.rec();
            let mine = rec.at("gathering").filter(|g| g.truthy()).and_then(|g| g.at("unit")).and_then(Value::str) == Some(&self.unit);
            if mine {
                self.note(vec![("gathering", Value::Null)])?;
            }
        }
        let Some(asks) = self.asks(&self.agent) else {
            let code = match files::list(&config::comm_path(&self.root, &["inbox", &text::lossy(&self.agent)])) {
                Ok(_) => text::j("it reads again now"),
                Err(e) => text::j(&e.code.unwrap_or_default()),
            };
            let detail = cat!["Its inbox .comm/inbox/", self.agent, " could not be read (", code, "), so nobody can say whether mail waits. Nothing is delivered from it until it can be read again."];
            self.tell(&text::j("sa boîte de réception n'a pas pu être lue"), &detail, None)?;
            self.say(&text::j("its inbox could not be read"));
            return done();
        };
        let Some(newest) = asks.last().map(|m| m.at("ts").cloned().unwrap_or(Value::Null)) else {
            self.say(&text::j("nothing waiting for it asks anything (an fyi asks nothing)"));
            return done();
        };
        // a close forced over this mail stands: only what came after asks anew
        if let Some(c) = self.closed_of().filter(|c| truthy(c.at("forced")).is_some() && ge(c.at("at"), Some(&newest))) {
            let by = truthy(c.at("by")).map(|b| cat![" by ", word(Some(b))]).unwrap_or_default();
            self.say(&cat!["a close was forced over this mail at ", word(c.at("at")), by, ": it stands until newer mail"]);
            return done();
        }
        // once
        let rec = self.rec();
        if truthy(rec.at("tried")).is_some() && ge(rec.at("tried"), Some(&newest)) {
            let why = cat!["it was opened at ", word(rec.at("opened_at")), " for this very mail and is closed again with the mail unread"];
            let covered = truthy(rec.at("opened_for")).or_else(|| truthy(rec.at("told_for"))).cloned();
            let detail = cat![why, ". It is not opened again for this mail: a session that dies at its start would otherwise take a boot at every hook. Newer mail opens it again, or a person does."];
            self.tell(&text::j("rouvert une fois pour ce courrier, et de nouveau fermé sans l'avoir lu"), &detail, covered.as_ref())?;
            self.say(&cat![why, ": not again"]);
            return done();
        }
        let refused_at = truthy(rec.at("refused_at"));
        if !self.dry && !self.at_once && self.unit.is_empty() && refused_at.is_some_and(|r| now() - date_of(Some(r)) < self.times.retry) {
            let ago = text::round((now() - date_of(refused_at)) / 1000.0);
            self.say(&cat!["refused ", ago, " s ago: the next try is a later hook's"]);
            return done();
        }
        if self.running() {
            self.say(&text::j("already running"));
            return done();
        }
        self.gather(&asks, &rec)?;
        self.open(asks)
    }
}

fn json_true(v: &Value, key: &str) -> bool {
    crate::json::truthy(v.at(key))
}

fn usage_line(v: &Value) -> Js {
    truthy(v.at("line")).map(|l| word(Some(l))).unwrap_or_default()
}

fn start(args: &[Js], out: &mut Out) -> Step {
    if args.iter().any(|a| text::eq(a, "--help")) {
        out.line(&text::j(HELP));
        return done();
    }
    if let Some(refused) = grammar::refusal(args, &GRAMMAR) {
        out.error(refused.get(..refused.len().saturating_sub(1)).unwrap_or_default());
        return Err(Stop::Exit(2));
    }
    let opt = |flag: &str| args.iter().position(|a| text::eq(a, flag)).and_then(|i| args.get(i + 1)).cloned();
    let has = |flag: &str| args.iter().any(|a| text::eq(a, flag));
    let dry = has("--dry-run");
    let var = |name: &str| std::env::var_os(name).map(|v| files::name(&v)).unwrap_or_default();
    let unit = var("COMM_REOPEN_UNIT");
    let attempt = chain::attempt(&var("COMM_REOPEN_TRY"));
    let agent = args.first().cloned().unwrap_or_default();
    if agent.is_empty() || text::starts_with(&agent, "--") {
        out.error(&text::j("usage: reopen.mjs <agent> [--root <dir>] [--now] [--dry-run]"));
        return Err(Stop::Exit(2));
    }
    let cwd = config::cwd().ok_or_else(|| Fail { msg: text::j("reopen: no working folder"), code: None })?;
    let said_root = opt("--root").filter(|r| !r.is_empty()).unwrap_or_else(|| cwd.clone());
    let mut root = config::resolve(&[&cwd, &said_root])?;
    // a unit's root is exact: armed with its project's physical path
    if !unit.is_empty() && !files::exists(&config::comm_path(&root, &["config.json"])) {
        out.line(&cat!["reopen ", agent, ": its project at ", root, " is gone: nothing to do"]);
        return done();
    }
    let Some(found) = config::find_root(&root) else {
        out.error(&text::j("reopen: no .comm/ found"));
        return Err(Stop::Exit(2));
    };
    root = found;
    let cfg = match config::load(&root) {
        Ok(cfg) => cfg,
        Err(e) => {
            out.error(&cat!["reopen: ", e.msg]);
            return Err(Stop::Exit(2));
        }
    };
    let declared = crate::js::has_own(cfg.at("reopen"), &agent);
    if !cfg.has_agent(&agent) || !declared {
        out.line(&cat!["reopen ", agent, ": not declared in \"reopen\": nothing to do"]);
        return done();
    }
    let phys = std::fs::canonicalize(files::os(&root)).map_or_else(|_| root.clone(), |p| files::name(p.as_os_str()));
    let digest = sha1::sha1_hex(&text::lossy(&phys).into_bytes());
    let unit_base = cat!["comm-reopen-", chain::part(&paths::basename(&phys, "")), "-", digest.get(..4).unwrap_or_default(), "-", chain::part(&agent), "-"];
    let num = |key: &str, d: f64| {
        let v = cfg.at("reopenTiming").and_then(|t| t.at(key)).and_then(|v| crate::js::finite(Some(v)));
        v.filter(|&v| v >= 0.0).unwrap_or(d)
    };
    let times = Times { start: num("startMs", 60_000.0), settle: num("settleMs", 8000.0), retry: num("retryMs", 60_000.0), tell: num("tellMs", 5000.0), lock: num("lockMs", 600_000.0) };
    let bin = std::env::var_os("TOOLBOX_BIN").filter(|v| !v.is_empty()).map_or_else(|| config::comm_path(&root, &["bin"]), |v| files::name(&v));
    let dir = config::comm_path(&root, &["reopen"]);
    let mut run = Reopen { out, agent, root, cfg, unit, attempt, dry, at_once: has("--now"), phys, unit_base, dir, bin, times, agent_lock: None, launch_lock: None, chain_n: None };
    // said whatever else is true: a project lowers a threshold, looks, and has its witness
    if dry {
        let mine = registry::program_for(Some(run.cfg.value()), &run.agent) == Some(host::DEFAULT_PROGRAM);
        let faults = if mine { rules::usage_faults(&run.cfg, Some(&run.agent)) } else { Vec::new() };
        let u = run.usage_now()?;
        if !faults.is_empty() || !json_true(&u, "ok") {
            let why = if faults.is_empty() { word(u.at("why")) } else { text::join(&faults, "; ") };
            run.say(&cat!["would be refused: ", why]);
            return done();
        }
        let line = usage_line(&u);
        if !line.is_empty() {
            run.say(&cat!["usage: ", line]);
        }
    }
    run.body()
}

pub fn run(args: &[Js], out: &mut Out) -> i32 {
    match start(args, out) {
        Ok(()) => 0,
        Err(Stop::Exit(code)) => code,
        Err(Stop::Fault(f)) => {
            out.error(&f.msg);
            1
        }
    }
}
