//! Claude Code: how its sessions are found (one process each), its session record, how its hooks are read and answered.

use super::{Field, Found, Host, Line, Plan, Turn, Window, Words};
use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, paths, procs, registry, Fail};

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
    // opened only if it is a plain file: a pipe would be waited on for ever
    if files::stat(&file).is_ok_and(|m| !m.is_file()) {
        return unreadable();
    }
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

const WORDS: Words = Words {
    command: "claude",
    product: "Claude Code",
    shell: "Bash",
    fresh: "/clear",
    plan: "Claude",
    overflow: "Claude Code hands a start's context over 10 000 characters to the model as a preview",
};

/// Measured (install.mjs, CONTEXT_MAX): 9 500 units are handed over whole, 10 500 are not.
const START_MAX: usize = 9500;

// ── F5: the transcript ──────────────────────────────────────────────────────────────────────────────────────────────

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
        (x, y) => Value::Num(registry::number(Some(&x)) + registry::number(Some(&y))),
    })
}

/// `u.k || 0`
fn part(u: &mut Value, k: &str) -> Value {
    let found = match u {
        Value::Obj(o) => o.get_mut(&text::j(k)).map(|slot| std::mem::replace(slot, Value::Null)),
        _ => None,
    };
    found.filter(Value::truthy).unwrap_or(Value::Num(0.0))
}

/// The usage of one line, when it is a call of the model's own: never a sub-agent's (`isSidechain`).
fn call_of(line: &str) -> Option<Value> {
    if !line.contains("\"assistant\"") {
        return None;
    }
    let mut r = json::parse(line.as_bytes())?;
    if !r.at("type").is_some_and(|t| t.is("assistant")) || json::truthy(r.at("isSidechain")) {
        return None;
    }
    let Value::Obj(r) = &mut r else { return None };
    let Value::Obj(message) = r.get_mut(&text::j("message"))? else { return None };
    let usage = std::mem::replace(message.get_mut(&text::j("usage"))?, Value::Null);
    usage.truthy().then_some(usage)
}

/// `lastContext` of bin/relay-due.mjs: a tail with no call in it is read again twice as far back, up to the whole file.
fn last_context(transcript: &[u16], tail: f64) -> Option<Value> {
    let f = std::fs::File::open(files::os(transcript)).ok()?;
    let size = f.metadata().ok()?.len();
    let mut want = tail;
    loop {
        // `Buffer.alloc` takes a count: a tail that is no number of bytes ends in nothing
        let asked = if want.is_nan() { f64::NAN } else { want.min(size as f64) };
        if !(asked >= 0.0) {
            return None;
        }
        let n = asked as u64;
        let bytes = files::tail_at(&f, size - n, n).ok()?;
        let text = String::from_utf8_lossy(&bytes);
        // the first line of a cut tail is partial
        let body = if n < size { text.split_once('\n').map_or("", |(_, rest)| rest) } else { &*text };
        for line in body.rsplit('\n') {
            if let Some(mut u) = call_of(line) {
                let sum = plus(part(&mut u, "input_tokens"), part(&mut u, "cache_read_input_tokens"))?;
                return plus(sum, part(&mut u, "cache_creation_input_tokens"));
            }
        }
        // a tail of nothing would double to nothing, for ever
        if n >= size || want <= 0.0 {
            return None;
        }
        want *= 2.0;
    }
}

/// A key's value taken out: a value of a file is never copied.
fn taken(v: &mut Value, key: &str) -> Option<Value> {
    let Value::Obj(o) = v else { return None };
    o.get_mut(&text::j(key)).map(|slot| std::mem::replace(slot, Value::Null))
}

/// `usageOf` of bin/context.mjs: any record with a `message.usage`, a sub-agent's too, and only a sum above zero.
/// relay-due's `lastContext` (above) takes the model's own calls alone, and any sum: each as its Node tool has it.
/// None: JavaScript throws on these figures, which is not the Some(None) of a line with no figure.
fn charged(record: &mut Value) -> Option<Option<Value>> {
    let Some(mut usage) = taken(record, "message").and_then(|mut m| taken(&mut m, "usage")).filter(Value::truthy) else { return Some(None) };
    let sum = plus(plus(part(&mut usage, "input_tokens"), part(&mut usage, "cache_read_input_tokens"))?, part(&mut usage, "cache_creation_input_tokens"))?;
    Some(Some(sum).filter(|s| registry::number(Some(s)) > 0.0))
}

// ── F6: what a status bar receives ──────────────────────────────────────────────────────────────────────────────────

fn window(x: Option<&Value>) -> Option<Window> {
    let x = x.filter(|x| x.truthy())?;
    let Some(Value::Num(pct)) = x.at("used_percentage") else { return None };
    let resets = registry::number(x.at("resets_at"));
    pct.is_finite().then(|| Window { pct: *pct, resets_at: Some(resets).filter(|&r| r != 0.0 && !r.is_nan()) })
}

/// The seconds a cached request is kept for, by the name of its kind: `TTL_S[pc.ttl]`, which also answers to the names
/// every object has, with no number in them (NaN).
fn ttl_of(kind: Option<&Value>) -> Option<f64> {
    let kind = json::string_of(kind)?;
    match text::lossy(&kind).as_str() {
        "5m" => Some(300.0),
        "1h" => Some(3600.0),
        _ => crate::config::inherited(&kind).map(|_| f64::NAN),
    }
}

/// The main conversation's last request, from its cache's expiry: (at, why not).
fn asked(cache: Option<&Value>) -> Option<(Option<f64>, Option<Js>)> {
    let cache = cache.filter(|c| matches!(c, Value::Obj(_) | Value::Arr(_)));
    let Some(cache) = cache else { return Some((None, Some(text::j("no prompt_cache in its input")))) };
    let ttl = ttl_of(cache.at("ttl"));
    if let (Some(ttl), Some(Value::Num(expires))) = (ttl, cache.at("expires_at")) {
        if expires.is_finite() {
            return Some((Some((expires - ttl) * 1000.0), None));
        }
    }
    let why = match ttl {
        // `JSON.stringify(undefined)` is no text: the template says `undefined`
        None => {
            let said = match cache.at("ttl") {
                Some(v) => json::stringify(v, 0)?,
                None => text::j("undefined"),
            };
            cat!["a prompt_cache TTL it does not know (", said, ")"]
        }
        Some(_) => text::j("prompt_cache.expires_at not a number"),
    };
    Some((None, Some(why)))
}

// ── F10: the settings a session of an agent reads ───────────────────────────────────────────────────────────────────

const SETTINGS_DIR: &str = ".claude";

fn settings(agent_root: &[u16], file: &str) -> Js {
    paths::join(&[agent_root, &text::j(SETTINGS_DIR), &text::j(file)])
}

/// `/\.claude\/comm-hook\.mjs"? statusline\b/`: the bus's own status command, as the installer writes it.
fn bus_status(command: &[u16]) -> bool {
    let word = |c: u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b == b'_');
    let lead = text::j(".claude/comm-hook.mjs");
    command.windows(lead.len()).enumerate().filter(|(_, w)| *w == lead.as_slice()).any(|(i, _)| { // no panic: the words searched for are written here, not empty
        let rest = command.get(i + lead.len()..).unwrap_or_default();
        let rest = rest.strip_prefix(&[u16::from(b'"')]).unwrap_or(rest);
        rest.strip_prefix(text::j(" statusline").as_slice()).is_some_and(|after| !after.first().is_some_and(|&c| word(c)))
    })
}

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
                turn: { let (pid, env) = (p.pid, p.env); Box::new(move || turn_of(&pid, &env)) },
                folder: p.cwd,
            })
            .collect()
    }
    fn field(&self, field: Field) -> &'static str {
        match field {
            Field::Folder => "cwd",
            Field::Continuing => "stop_hook_active",
            Field::Transcript => "transcript_path",
            Field::SubAgent => "agent_id",
            Field::SessionId => "session_id",
            Field::Source => "source",
            Field::EventName => "hook_event_name",
        }
    }
    fn advise(&self, event: Option<&Value>, said: &[u16]) -> Option<Js> {
        let name = match event.filter(|e| e.truthy()) {
            Some(e) => json::stringify(e, 0)?,
            None => json::quote(&text::j("PostToolUse")),
        };
        Some(cat!["{\"hookSpecificOutput\":{\"hookEventName\":", name, ",\"additionalContext\":", json::quote(said), "}}"])
    }
    fn start_max(&self) -> usize {
        START_MAX
    }
    fn context(&self, transcript: &[u16], tail: f64) -> Option<Value> {
        last_context(transcript, tail)
    }
    fn plan<'a>(&self, input: &'a Value) -> Option<Plan<'a>> {
        let rates = input.at("rate_limits").filter(|r| matches!(r, Value::Obj(_) | Value::Arr(_)))?;
        let windows = [window(rates.at("five_hour")), window(rates.at("seven_day"))];
        if windows.iter().all(Option::is_none) {
            return None;
        }
        Some(Plan { windows, session: input.at("session_id"), asked: asked(input.at("prompt_cache"))? })
    }
    fn ours_status(&self, setting: Option<&Value>) -> Result<bool, Fail> {
        let command = setting.filter(|s| s.truthy()).and_then(|s| s.at("command")).filter(|c| c.truthy());
        let command = command.map_or_else(|| Ok(Js::new()), |c| registry::string(Some(c)))?;
        Ok(bus_status(&command))
    }
    /// `settings.local.json` outranks the file the installer writes, so a status command of a person's own there hides ours.
    fn feeds(&self, agent_root: &[u16]) -> Result<bool, Fail> {
        let of = |file: &str| {
            let mut v = registry::read_json(&settings(agent_root, file))?;
            let Value::Obj(o) = &mut v else { return None };
            o.get_mut(&text::j("statusLine")).map(|slot| std::mem::replace(slot, Value::Null))
        };
        match of("settings.local.json").filter(Value::truthy) {
            Some(local) => self.ours_status(Some(&local)),
            None => self.ours_status(of("settings.json").as_ref()),
        }
    }
    fn unfed(&self, agent_root: &[u16]) -> Js {
        let file = paths::relative(&crate::config::placed(&[agent_root]), &crate::config::placed(&[&settings(agent_root, "settings.json")]));
        cat!["no statusLine of the bus in ", file, " (or a person's own in settings.local.json hides it)"]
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
        let charged = charged(&mut record);
        Some(Line { prompt, throws: charged.is_none(), tokens: charged.flatten() })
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
    fn turn(&self, pid: &str, env: &[Js]) -> Turn {
        turn_of(pid, env)
    }
}

// ── install (P7b) ─────────────────────────────────────────────────────────────
mod setup;
pub use setup::project;

// ── P4: wake ────────────────────────────────────────────────────────────────────────────────────────────────────────

mod screen;
mod transcript;

use super::{Call, Keys, Record, Rung, Since, Turning};
use crate::wake::Reading;

/// The record of one process, read as bin/wake.mjs's `runtimeRead`: a relative config dir is the SESSION's, resolved from its cwd.
fn record_of(pid: &str) -> Record {
    let Some(env) = files::read(&text::j(&format!("/proc/{pid}/environ"))).ok() else { return Record::Unknown };
    let env: Vec<Js> = env.split(|&b| b == 0).map(text::from_bytes).collect();
    let value = |k: &str| procs::var(&env, k).to_vec();
    let mut dir = value("CLAUDE_CONFIG_DIR");
    if dir.is_empty() {
        let home = value("HOME");
        if !home.is_empty() {
            dir = paths::join(&[&home, &text::j(".claude")]);
        }
    }
    if dir.is_empty() {
        return Record::Unknown;
    }
    if !paths::is_absolute(&dir) {
        let Some(cwd) = procs::cwd(pid) else { return Record::Unknown };
        dir = paths::join(&[&cwd, &dir]);
    }
    let file = paths::join(&[&dir, &text::j("sessions"), &text::j(&format!("{pid}.json"))]);
    let rec = match files::read(&file) {
        Ok(bytes) => json::parse(&bytes),
        Err(e) if e.code.as_deref() == Some("ENOENT") => return Record::Absent,
        Err(_) => None,
    };
    let Some(rec) = rec else { return Record::Unknown };
    let tick = procs::start_tick(pid).filter(|t| !t.is_empty());
    let start = match &rec {
        Value::Null => None,
        r => r.at("procStart"),
    };
    let same = tick.as_ref().map(|t| start.is_some_and(|s| json::string_of(Some(s)).is_some_and(|s| text::eq(&s, t))));
    let mine = !(rec.truthy() && start.is_some() && same == Some(false));
    let waiting = rec.truthy() && same == Some(true) && rec.at("status").is_some_and(|s| s.is("waiting"));
    Record::Found { mine, waiting }
}

const KEYS: Keys = Keys { enter: "\r", start: "\u{1}", end: "\u{5}", kill: "\u{15}" };

impl Rung for Claude {
    fn record(&self, pid: &str) -> Record {
        record_of(pid)
    }
    fn row_verdict(&self, row: &Value) -> Result<Option<&'static str>, Fail> {
        transcript::row_verdict(row)
    }
    fn turn_state(&self, rows: &[Value]) -> Result<Turning, Fail> {
        transcript::turn_state(rows)
    }
    fn last_call(&self, rows: &[Value]) -> Result<Option<Call>, Fail> {
        transcript::last_call(rows)
    }
    fn describe(&self, state: &str, row: Option<&Value>, now: f64) -> Result<Js, Fail> {
        transcript::describe(state, row, now)
    }
    fn since_arming(&self, rows: &[Value]) -> Result<Since, Fail> {
        transcript::since_arming(rows)
    }
    fn at_rest(&self, shown: &[u16]) -> Reading {
        screen::at_rest(shown)
    }
    fn keys(&self) -> &'static Keys {
        &KEYS
    }
}

// ── watch ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/// The `sessionId` of `<config>/sessions/<pid>.json`, believed only when its `procStart` is the start given.
pub(super) fn running_id(pid: f64, start: Option<f64>) -> Option<Js> {
    let var = |k: &str| std::env::var_os(k).map(|v| crate::files::name(&v));
    let dir = match var("CLAUDE_CONFIG_DIR").filter(|d| !d.is_empty()) {
        Some(dir) => dir,
        None => crate::paths::join(&[&var("HOME")?, &crate::text::j(".claude")]),
    };
    let file = crate::paths::join(&[&dir, &crate::text::j("sessions"), &cat![pid, ".json"]]);
    let record = crate::json::parse(&crate::files::read(&file).ok()?)?;
    let start = start.map_or_else(|| crate::text::j("null"), |s| cat![s]);
    if crate::json::string_of(record.at("procStart"))? != start {
        return None;
    }
    record.at("sessionId").and_then(crate::json::Value::str).cloned()
}
