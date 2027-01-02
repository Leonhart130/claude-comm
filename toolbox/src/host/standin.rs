//! A host that is no vendor's, for the judge only: another process name, another record, another hook answer, and sessions
//! that are no process, as a server's are. It shares nothing with the real one, so that what passes on both asks this
//! folder and assumes nothing. Compiled only with `--features standin-host`; test/port-agree.mjs writes its expected
//! answers by hand.

use super::{Field, Found, Host, Plan, Turn, Window, Words};
use crate::json::Value;
use crate::text::{self, Js};
use crate::{files, paths, procs, Fail};

pub struct Standin;

const NAME: &str = "gizmo-agent";
const WORDS: Words = Words {
    command: "gizmo",
    product: "Gizmo",
    shell: "Shell",
    fresh: "/reset",
    plan: "Gizmo",
    overflow: "Gizmo reads the first 3 000 characters of a start",
};

/// `<agent>/.gizmo/bar`: its status bar is ours.
fn bar(agent_root: &[u16]) -> Js {
    paths::join(&[agent_root, &text::j(".gizmo"), &text::j("bar")])
}

/// `{"spent":{"five":[pct, resets_at], "week":[pct, resets_at]}}`
fn window(v: Option<&Value>) -> Option<Window> {
    let Some(Value::Arr(a)) = v else { return None };
    let number = |i: usize| a.0.get(i).and_then(Value::number);
    Some(Window { pct: number(0)?, resets_at: number(1) })
}

/// Its hooks say who they are: a `gizmo` key in what they hand over.
pub fn calls(payload: &Value) -> bool {
    payload.at("gizmo").is_some()
}

/// Lines of `key value`.
fn value<'a>(record: &'a [u16], key: &str) -> &'a [u16] {
    let lead = cat![key, " "];
    text::split(record, '\n').find_map(|l| l.strip_prefix(lead.as_slice())).unwrap_or_default()
}

fn since(record: &[u16]) -> Option<f64> {
    Some(text::to_number(value(record, "since"))).filter(|&n| n != 0.0 && !n.is_nan())
}

/// `doing`: work, rest, ask; and `since`, in ms.
fn doing(record: &[u16]) -> Turn {
    let at = Some(since(record));
    match text::lossy(value(record, "doing")).as_str() {
        "work" => Turn { state: Some("busy"), at, ..Turn::default() },
        "rest" => Turn { state: Some("idle"), at, ..Turn::default() },
        "ask" => Turn { waiting: true, at, why: Some(text::j("it asks a person")), ..Turn::default() },
        other => Turn::unknown(cat!["it does '", text::j(other), "'"]),
    }
}

/// `$GIZMO_HOME/turns/<pid>` of a process: born (its start tick), then what it does.
fn turn(pid: &str, env: &[Js]) -> Turn {
    let home = procs::var(env, "GIZMO_HOME");
    if home.is_empty() {
        return Turn::unknown(text::j("no GIZMO_HOME in its environment"));
    }
    let file = paths::join(&[home, &text::j("turns"), &text::j(pid)]);
    let Ok(record) = files::read_text(&file) else { return Turn::unknown(text::j("no turn file")) };
    if procs::start_tick(pid).is_none_or(|t| !text::eq(value(&record, "born"), &t)) {
        return Turn::unknown(text::j("the turn file is another process's"));
    }
    doing(&record)
}

/// The sessions of its server: `$GIZMO_HOME/served/<id>` of the one who asks, with `in <folder>`, `as <agent>` if it
/// declared one, and what it does. No process of their own.
fn served() -> Vec<Found> {
    let Some(home) = std::env::var_os("GIZMO_HOME") else { return Vec::new() };
    let folder = paths::join(&[&files::name(&home), &text::j("served")]);
    let mut names = files::list(&folder).unwrap_or_default();
    names.sort();
    let read = |id: Js| {
        let record = files::read_text(&paths::join(&[&folder, &id])).ok()?;
        Some(Found {
            pid: None,
            folder: value(&record, "in").to_vec(),
            declared: Some(value(&record, "as").to_vec()).filter(|d| !d.is_empty()),
            mute: false,
            started: None,
            turn: doing(&record),
            id,
        })
    };
    names.into_iter().filter_map(read).collect()
}

impl Host for Standin {
    /// Its processes (argv[0] exactly), then the sessions of its server.
    fn sessions(&self) -> Vec<Found> {
        let mut out: Vec<Found> = procs::matching(|line| line.split('\0').next() == Some(NAME))
            .into_iter()
            .map(|p| Found {
                id: text::j(&p.pid),
                pid: p.pid.parse().ok(),
                declared: procs::declared(&p.env),
                mute: p.line.split('\0').any(|a| a == "--mute") || !procs::var(&p.env, "GIZMO_MUTE").is_empty(),
                started: procs::started(&p.pid),
                turn: turn(&p.pid, &p.env),
                folder: p.cwd,
            })
            .collect();
        out.extend(served());
        out
    }
    fn field(&self, field: Field) -> &'static str {
        match field {
            Field::Folder => "dir",
            Field::Continuing => "again",
            Field::Transcript => "thread",
            Field::SubAgent => "helper",
            Field::SessionId => "sid",
            Field::Source => "cause",
            Field::EventName => "event",
        }
    }
    fn advise(&self, event: Option<&Value>, said: &[u16]) -> Option<Js> {
        let name = event.and_then(Value::str).cloned().unwrap_or_else(|| text::j("tool"));
        Some(cat!["NOTE ", name, "\n", said, "\n"])
    }
    fn start_max(&self) -> usize {
        3000
    }
    /// Lines of `ctx <n>`: the last one.
    fn context(&self, transcript: &[u16], _tail: f64) -> Option<Value> {
        let all = files::read_text(transcript).ok()?;
        let last = text::split(&all, '\n').filter_map(|l| l.strip_prefix(text::j("ctx ").as_slice())).last()?;
        Some(Value::Num(text::to_number(last)))
    }
    fn plan<'a>(&self, input: &'a Value) -> Option<Plan<'a>> {
        let spent = input.at("spent")?;
        let windows = [window(spent.at("five")), window(spent.at("week"))];
        if windows.iter().all(Option::is_none) {
            return None;
        }
        let asked = input.at("asked_at").and_then(Value::number);
        let why = asked.is_none().then(|| text::j("no asked_at in its input"));
        Some(Plan { windows, session: input.at("sid"), asked: (asked, why) })
    }
    fn ours_status(&self, setting: Option<&Value>) -> Result<bool, Fail> {
        Ok(setting.is_some_and(Value::truthy))
    }
    fn feeds(&self, agent_root: &[u16]) -> Result<bool, Fail> {
        Ok(files::exists(&bar(agent_root)))
    }
    fn unfed(&self, agent_root: &[u16]) -> Js {
        cat!["no bar of Gizmo's in ", bar(agent_root)]
    }
    fn hold(&self, reason: &[u16]) -> Option<Js> {
        Some(cat!["HOLD\n", reason, "\n"])
    }
    fn tell(&self, said: &[u16]) -> Option<Js> {
        Some(cat!["TELL\n", said, "\n"])
    }
    fn words(&self) -> &'static Words {
        &WORDS
    }
    fn is_session(&self, name: &[u16]) -> bool {
        text::eq(name, NAME)
    }
    fn turn(&self, pid: &str, env: &[Js]) -> Turn {
        turn(pid, env)
    }
}

// ── P4: wake ────────────────────────────────────────────────────────────────────────────────────────────────────────

use super::{Call, Keys, Record, Rung, Since, Turning};
use crate::wake::Reading;

const KEYS: Keys = Keys { enter: "\r", start: "\u{2}", end: "\u{6}", kill: "\u{b}" };

/// A transcript of JSON rows `{"g": "work"|"rest"}`, and `{"g": "call", "at": ms, "n": tokens}`.
fn verdict(row: &Value) -> Option<&'static str> {
    match row.at("g") {
        Some(g) if g.is("work") => Some("busy"),
        Some(g) if g.is("rest") => Some("idle"),
        _ => None,
    }
}

impl Rung for Standin {
    fn record(&self, pid: &str) -> Record {
        let env = procs::environ(pid).unwrap_or_default();
        let home = procs::var(&env, "GIZMO_HOME");
        if home.is_empty() {
            return Record::Unknown;
        }
        match files::read_text(&paths::join(&[home, &text::j("turns"), &text::j(pid)])) {
            Ok(record) => {
                let mine = procs::start_tick(pid).is_some_and(|t| text::eq(value(&record, "born"), &t));
                Record::Found { mine, waiting: mine && text::eq(value(&record, "doing"), "ask") }
            }
            Err(e) if e.code.as_deref() == Some("ENOENT") => Record::Absent,
            Err(_) => Record::Unknown,
        }
    }
    fn row_verdict(&self, row: &Value) -> Result<Option<&'static str>, Fail> {
        Ok(verdict(row))
    }
    fn turn_state(&self, rows: &[Value]) -> Result<Turning, Fail> {
        let found = rows.iter().enumerate().rev().find_map(|(i, r)| verdict(r).map(|v| Turning { state: v, row: Some(i) }));
        Ok(found.unwrap_or(Turning { state: "idle", row: None }))
    }
    fn last_call(&self, rows: &[Value]) -> Result<Option<Call>, Fail> {
        let call = |r: &Value| {
            r.at("g").is_some_and(|g| g.is("call")).then_some(())?;
            Some(Call { at: r.at("at")?.number()?, context: r.at("n")?.clone() })
        };
        Ok(rows.iter().rev().find_map(call))
    }
    fn describe(&self, state: &str, row: Option<&Value>, _now: f64) -> Result<Js, Fail> {
        Ok(match row {
            Some(_) => cat!["Gizmo says ", state],
            None => text::j("Gizmo has said nothing"),
        })
    }
    fn since_arming(&self, rows: &[Value]) -> Result<Since, Fail> {
        Ok(Since::Ended(rows.iter().any(|r| verdict(r) == Some("idle"))))
    }
    /// `====`, then `> ` and what is typed, then `====`, at the bottom.
    fn at_rest(&self, shown: &[u16]) -> Reading {
        let lines: Vec<&[u16]> = text::split(shown, '\n').collect();
        let edge = |l: &&[u16]| text::eq(l, "====");
        let mut edges = lines.iter().enumerate().rev().filter(|(_, l)| edge(l)).map(|(i, _)| i);
        let (Some(bottom), Some(top)) = (edges.next(), edges.next()) else { return Reading::none(text::j("no box of Gizmo's on its screen")) };
        let inside = lines.get(top + 1..bottom).unwrap_or_default();
        let said: Vec<Js> = inside.iter().map(|l| text::trim(l.strip_prefix(text::j(">").as_slice()).unwrap_or(l))).filter(|l| !l.is_empty()).collect();
        if said.is_empty() {
            return Reading { ok: true, ..Reading::default() };
        }
        Reading {
            typed: true,
            text: Some(text::join(&said, " ")),
            rows: Some(inside.len() as f64),
            blank: Some((inside.len() - said.len()) as f64),
            why: Some(text::j("somebody's text is in Gizmo's box")),
            hides_from: 99.0,
            ..Reading::default()
        }
    }
    fn keys(&self) -> &'static Keys {
        &KEYS
    }
}
