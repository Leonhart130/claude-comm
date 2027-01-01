//! Claude Code: how its sessions are found (one process each), its session record, how its hooks are read and answered.

use super::{Field, Found, Host, Turn, Words};
use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, paths, procs};

pub struct Claude;

/// `(^|\/|\0)claude(\0[^]*)?$`: the command line from its `claude` on.
fn command_line(cmdline: &str) -> Option<&str> {
    let named = |at: usize| {
        let after = cmdline.as_bytes().get(at + 6);
        after.is_none() || after == Some(&0)
    };
    cmdline.match_indices("claude").find_map(|(i, _)| {
        let from = match i.checked_sub(1) {
            None => 0,
            Some(before) if matches!(cmdline.as_bytes().get(before), Some(b'/' | 0)) => before,
            Some(_) => return None,
        };
        named(i).then(|| cmdline.get(from..)).flatten()
    })
}

/// `--bare` before the first `--`.
fn bare_flag(line: &str) -> bool {
    let own = line.split("\0--\0").next().unwrap_or("");
    own.match_indices("\0--bare").any(|(i, m)| matches!(own.as_bytes().get(i + m.len()), None | Some(0)))
}

/// `CLAUDE_CODE_SIMPLE` set to a yes: the same as `--bare`.
fn simple_mode(env: &[Js]) -> bool {
    let key = text::j("CLAUDE_CODE_SIMPLE=");
    env.iter().filter_map(|e| e.strip_prefix(key.as_slice())).any(|v| {
        let v = text::lossy(&text::trim(v)).to_ascii_lowercase();
        matches!(v.as_str(), "1" | "true" | "yes" | "on")
    })
}

fn said(v: Option<&Value>) -> Js {
    json::string_of(v).unwrap_or_else(|| text::j("[object Object]"))
}

/// `<config>/sessions/<pid>.json`, believed only when its `procStart` is THIS process's start tick: a reused pid reads a
/// dead session.
fn turn_of(pid: &str, env: &[Js]) -> Turn {
    let mut dir = procs::var(env, "CLAUDE_CONFIG_DIR").to_vec();
    if dir.is_empty() {
        let home = procs::var(env, "HOME");
        if !home.is_empty() {
            dir = paths::join(&[home, &text::j(".claude")]);
        }
    }
    if dir.is_empty() {
        return Turn::unknown(text::j(if env.is_empty() { "its environment could not be read" } else { "no HOME in its environment" }));
    }
    let file = paths::join(&[&dir, &text::j("sessions"), &text::j(&format!("{pid}.json"))]);
    let unreadable = || Turn::unknown(text::j("its runtime record is unreadable"));
    let bytes = match files::read(&file) {
        Ok(b) => b,
        Err(e) if e.code.as_deref() == Some("ENOENT") => return Turn::unknown(text::j("its runtime keeps no record of it")),
        Err(_) => return unreadable(),
    };
    let Some(rec) = json::parse(&bytes) else { return unreadable() };
    let tick = procs::start_tick(pid);
    let start = said(rec.at("procStart"));
    if !tick.as_ref().is_some_and(|t| !t.is_empty() && text::eq(&start, t)) {
        let tick = tick.map_or_else(|| text::j("undefined"), |t| text::j(&t));
        return Turn::unknown(cat!["its runtime record is for process start ", start, ", not ", tick]);
    }
    let at = rec.at("statusUpdatedAt").and_then(Value::number).filter(|&n| n != 0.0 && !n.is_nan());
    let status = rec.at("status");
    // `waiting` = a dialog is open: a person must answer it, and a ring would type into it
    if status.is_some_and(|s| s.is("waiting")) {
        let on = rec.at("waitingFor").filter(|v| v.truthy()).map_or_else(|| text::j("a dialog"), |v| said(Some(v)));
        let why = cat!["it is WAITING on ", on, " - a person must answer it"];
        return Turn { waiting: true, at: Some(at), why: Some(why), ..Turn::default() };
    }
    let state = match status {
        Some(s) if s.is("busy") => "busy",
        Some(s) if s.is("idle") => "idle",
        other => {
            let word = said(other);
            let why = cat!["its runtime says '", word, "'"];
            return Turn { status: Some(word), at: Some(at), why: Some(why), ..Turn::default() };
        }
    };
    Turn { state: Some(state), at: Some(at), ..Turn::default() }
}

fn object(pairs: Vec<(&str, Value)>) -> Value {
    let mut o = Obj::new();
    for (k, v) in pairs {
        o.put(k, v);
    }
    Value::Obj(o)
}

fn string(s: &str) -> Value {
    Value::Str(text::j(s))
}

/// `<home>/.claude/sessions`
pub fn record_dir(home: &[u16]) -> Js {
    paths::join(&[home, &text::j(".claude"), &text::j("sessions")])
}

// THE TIER a project names for a task (`claude --help`, 2026-09-13)
pub const EFFORTS: [&str; 5] = ["low", "medium", "high", "xhigh", "max"];

/// `^(opus|sonnet|haiku|fable|claude-[a-z0-9][a-z0-9.-]*)(\[1m\])?$`
pub fn is_model(name: &[u16]) -> bool {
    let long = text::j("[1m]");
    let name = name.strip_suffix(long.as_slice()).unwrap_or(name);
    let plain = |c: &u16| matches!(*c, 0x61..=0x7a | 0x30..=0x39);
    let named = || {
        let rest = name.strip_prefix(text::j("claude-").as_slice())?;
        let (first, rest) = rest.split_first()?;
        Some(plain(first) && rest.iter().all(|c| plain(c) || *c == u16::from(b'.') || *c == u16::from(b'-')))
    };
    ["opus", "sonnet", "haiku", "fable"].iter().any(|m| text::eq(name, m)) || named() == Some(true)
}

/// What a project's own launch arguments may not hold: what the launcher sets itself, and what widens permissions.
pub const OWN_ARGS: [&str; 4] = ["--model", "--effort", "-p", "--print"];
pub const WIDENS: [&str; 3] = ["--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "--permission-mode"];

/// Where permissions are set for the sessions of a folder.
pub fn settings_file(folder: &[u16]) -> Js {
    paths::join(&[folder, &text::j(".claude"), &text::j("settings.json")])
}

/// The file of standing instructions a project keeps for its sessions.
pub const PROJECT_FILE: &str = "CLAUDE.md";

const WORDS: Words = Words { command: "claude", product: "Claude Code", shell: "Bash", fresh: "/clear" };

impl Host for Claude {
    /// One process, one session: every process of /proc whose command line is this program's, in the order of the pids as text.
    fn sessions(&self) -> Vec<Found> {
        procs::matching(|line| command_line(line).is_some())
            .into_iter()
            .map(|p| Found {
                id: text::j(&p.pid),
                pid: p.pid.parse().ok(),
                declared: procs::declared(&p.env),
                mute: command_line(&p.line).is_some_and(bare_flag) || simple_mode(&p.env),
                started: procs::started(&p.pid),
                turn: turn_of(&p.pid, &p.env),
                folder: p.cwd,
            })
            .collect()
    }
    fn field(&self, field: Field) -> &'static str {
        match field {
            Field::Folder => "cwd",
            Field::Continuing => "stop_hook_active",
            Field::Transcript => "transcript_path",
        }
    }
    fn hold(&self, reason: &[u16]) -> Option<Js> {
        json::stringify(&object(vec![("decision", string("block")), ("reason", Value::Str(reason.to_vec()))]), 0)
    }
    fn tell(&self, said: &[u16]) -> Option<Js> {
        let inner = object(vec![("hookEventName", string("SessionStart")), ("additionalContext", Value::Str(said.to_vec()))]);
        json::stringify(&object(vec![("hookSpecificOutput", inner)]), 0)
    }
    fn words(&self) -> &'static Words {
        &WORDS
    }
    fn is_session(&self, name: &[u16]) -> bool {
        text::eq(name, WORDS.command)
    }
    fn turn(&self, pid: &str, env: &[Js]) -> Turn {
        turn_of(pid, env)
    }
}
