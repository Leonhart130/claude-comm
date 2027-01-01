//! A host that is no vendor's, for the judge only: another process name, another record, another hook answer, and sessions
//! that are no process, as a server's are. It shares nothing with the real one, so that what passes on both asks this
//! folder and assumes nothing. Compiled only with `--features standin-host`; test/port-agree.mjs writes its expected
//! answers by hand.

use super::{Field, Found, Host, Line, Turn, Words};
use crate::json::Value;
use crate::text::{self, Js};
use crate::{files, paths, procs, Fail};

pub struct Standin;

const NAME: &str = "gizmo-agent";
const WORDS: Words = Words { command: "gizmo", product: "Gizmo", shell: "Shell", fresh: "/reset" };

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
        }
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
    /// Lines of words: `ask` starts a turn, `spent <n>` is a call.
    fn transcript_line(&self, line: &[u8]) -> Option<Line> {
        let line = String::from_utf8_lossy(line);
        if line == "ask" {
            return Some(Line { prompt: true, tokens: None });
        }
        let spent = line.strip_prefix("spent ")?;
        Some(Line { prompt: false, tokens: Some(Value::Num(text::to_number(&text::j(spent)))) })
    }
    fn shell_call<'a>(&self, payload: &'a Value) -> Result<Option<&'a Js>, Fail> {
        let shell = payload.at("call").is_some_and(|c| c.is("shell"));
        Ok(payload.at("line").filter(|_| shell).and_then(Value::str))
    }
    fn refuse(&self, reason: &[u16]) -> Option<Js> {
        Some(cat!["DENY\n", reason, "\n"])
    }
    fn is_session(&self, name: &[u16]) -> bool {
        text::eq(name, NAME)
    }
}
