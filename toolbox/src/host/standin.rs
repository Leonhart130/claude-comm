//! A host that is no vendor's, for the judge only: another process name, another record, another hook answer. It shares
//! nothing with the real one, so that what passes on both asks this folder and assumes nothing.
//! Compiled only with `--features standin-host`; test/port-agree.mjs writes its expected answers by hand.

use super::{Field, Host, Turn, Words};
use crate::text::{self, Js};
use crate::{files, paths, procs};

pub struct Standin;

const NAME: &str = "gizmo-agent";
const WORDS: Words = Words { command: "gizmo", product: "Gizmo", shell: "Shell", fresh: "/reset" };

impl Host for Standin {
    /// argv[0] exactly; the line from it on.
    fn session_line<'a>(&self, cmdline: &'a str) -> Option<&'a str> {
        (cmdline.split('\0').next() == Some(NAME)).then_some(cmdline)
    }
    fn without_hooks(&self, line: &str, env: &[Js]) -> bool {
        line.split('\0').any(|a| a == "--mute") || !procs::var(env, "GIZMO_MUTE").is_empty()
    }
    /// `$GIZMO_HOME/turns/<pid>`, lines of `key value`: born (the start tick), doing (work, rest, ask), since (ms).
    fn turn(&self, pid: &str, env: &[Js]) -> Turn {
        let home = procs::var(env, "GIZMO_HOME");
        if home.is_empty() {
            return Turn::unknown(text::j("no GIZMO_HOME in its environment"));
        }
        let file = paths::join(&[home, &text::j("turns"), &text::j(pid)]);
        let Ok(record) = files::read_text(&file) else { return Turn::unknown(text::j("no turn file")) };
        let value = |key: &str| {
            let lead = cat![key, " "];
            text::split(&record, '\n').find_map(|l| l.strip_prefix(lead.as_slice())).unwrap_or_default()
        };
        let born = value("born");
        if procs::start_tick(pid).is_none_or(|t| !text::eq(born, &t)) {
            return Turn::unknown(text::j("the turn file is another process's"));
        }
        let at = Some(text::to_number(value("since"))).filter(|&n| n != 0.0 && !n.is_nan());
        match text::lossy(value("doing")).as_str() {
            "work" => Turn { state: Some("busy"), at: Some(at), ..Turn::default() },
            "rest" => Turn { state: Some("idle"), at: Some(at), ..Turn::default() },
            "ask" => Turn { waiting: true, at: Some(at), why: Some(text::j("it asks a person")), ..Turn::default() },
            other => Turn::unknown(cat!["it does '", text::j(other), "'"]),
        }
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
}
