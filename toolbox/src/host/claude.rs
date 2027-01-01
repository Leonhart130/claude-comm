//! Claude Code: how its sessions are found (one process each), its session record, how its hooks are read and answered.

use super::{Field, Found, Host, Line, Turn, Words};
use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, paths, procs, Fail};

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

/// `CLAUDE_COMM_PROJECTS || <home>/.claude/projects`, then the folder's path with each `/` and `.` as `-`.
pub fn transcripts_of(home: &[u16], cwd: &[u16], named: &[u16]) -> Js {
    let projects = if named.is_empty() { paths::join(&[home, &text::j(".claude"), &text::j("projects")]) } else { named.to_vec() };
    let slug: Js = cwd.iter().map(|&c| if c == u16::from(b'/') || c == u16::from(b'.') { u16::from(b'-') } else { c }).collect();
    paths::join(&[&projects, &slug])
}

pub fn is_transcript(name: &[u16]) -> bool {
    text::ends_with(name, ".jsonl")
}

pub fn transcript_id(base: &[u16]) -> Js {
    base.strip_suffix(text::j(".jsonl").as_slice()).unwrap_or(base).to_vec()
}

/// `^/tmp/claude-\d+/[^/]+/([0-9a-f-]{36})/`
pub fn launched_id(target: &[u16]) -> Option<Js> {
    let rest = target.strip_prefix(text::j("/tmp/claude-").as_slice())?;
    let mut parts = text::split(rest, '/');
    let user = parts.next().filter(|u| !u.is_empty() && u.iter().all(|c| (0x30..=0x39).contains(c)))?;
    let folder = parts.next().filter(|f| !f.is_empty())?;
    let id = parts.next().filter(|id| id.len() == 36)?;
    let hex = |&c: &u16| (0x30..=0x39).contains(&c) || (0x61..=0x66).contains(&c) || c == u16::from(b'-');
    // and a slash behind it
    (id.iter().all(hex) && rest.len() > user.len() + folder.len() + id.len() + 2).then(|| id.to_vec())
}

/// A value as `+` takes it: a list or an object becomes its text. None: it cannot be made (JavaScript throws).
fn primitive(v: Value) -> Option<Value> {
    match v {
        Value::Arr(_) | Value::Obj(_) => json::string_of(Some(&v)).map(Value::Str),
        _ => Some(v),
    }
}

/// `a + b`
fn plus(a: Value, b: Value) -> Option<Value> {
    Some(match (primitive(a)?, primitive(b)?) {
        (x @ Value::Str(_), y) | (x, y @ Value::Str(_)) => Value::Str(cat![json::string_of(Some(&x))?, json::string_of(Some(&y))?]),
        (x, y) => Value::Num(crate::registry::number(Some(&x)) + crate::registry::number(Some(&y))),
    })
}

/// A key's value taken out: a value of a file is never copied.
fn taken(v: &mut Value, key: &str) -> Option<Value> {
    let Value::Obj(o) = v else { return None };
    o.get_mut(&text::j(key)).map(|slot| std::mem::replace(slot, Value::Null))
}

/// `usageOf` of bin/context.mjs: any record with a `message.usage`, a sub-agent's too.
fn charged(record: &mut Value) -> Option<Value> {
    let mut usage = taken(record, "message").and_then(|mut m| taken(&mut m, "usage")).filter(Value::truthy)?;
    let mut part = |k: &str| taken(&mut usage, k).filter(Value::truthy).unwrap_or(Value::Num(0.0));
    let sum = plus(plus(part("input_tokens"), part("cache_read_input_tokens"))?, part("cache_creation_input_tokens"))?;
    (crate::registry::number(Some(&sum)) > 0.0).then_some(sum)
}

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
    fn transcript_line(&self, line: &[u8]) -> Option<Line> {
        if line.first() != Some(&b'{') {
            return None;
        }
        let mut record = json::parse(line)?;
        // `typeof (d.message && d.message.content) === "string"`: an empty text as `message` is one too
        let said = record.at("message").and_then(|m| if m.truthy() { m.at("content") } else { Some(m) });
        let prompt = record.at("type").is_some_and(|t| t.is("user")) && matches!(said, Some(Value::Str(_)));
        Some(Line { prompt, tokens: charged(&mut record) })
    }
    fn shell_call<'a>(&self, payload: &'a Value) -> Result<Option<&'a Js>, Fail> {
        if matches!(payload, Value::Null) {
            return Err(Fail::said("Cannot read properties of null (reading 'tool_name')"));
        }
        let shell = payload.at("tool_name").is_some_and(|t| t.is(WORDS.shell));
        Ok(payload.at("tool_input").filter(|_| shell).and_then(|i| i.at("command")).and_then(Value::str))
    }
    fn refuse(&self, reason: &[u16]) -> Option<Js> {
        let inner = object(vec![("hookEventName", string("PreToolUse")), ("permissionDecision", string("deny")), ("permissionDecisionReason", Value::Str(reason.to_vec()))]);
        json::stringify(&object(vec![("hookSpecificOutput", inner)]), 0)
    }
    fn is_session(&self, name: &[u16]) -> bool {
        text::eq(name, WORDS.command)
    }
}
