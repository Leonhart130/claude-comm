//! The rest of the rules (a relay's handoff, a launch, the watch, the keys that are only said), the table, and the command.

use super::*;
use crate::config::Config;
use crate::regex::Regex;
use crate::text::{self, Js};
use crate::{names, Out};

// ── "relay" "<agent>" "handoff" (relay-guard) ────────────────────────────────────────────────────────────────────────

const HANDOFF_KEYS: [&str; 7] = ["file", "has", "first", "written", "committed", "clean", "how"];

/// The faults of a declaration, none when it can be checked.
pub fn handoff_faults(d: &Value) -> Vec<Js> {
    cut_names(d, handoff_rules(d))
}

fn regex_rule(f: &mut Vec<Js>, k: &str, v: Option<&Value>) {
    match v.and_then(Value::str).filter(|v| !v.is_empty()) {
        None => f.push(cat!["\"", k, "\" must be a non-empty regex string"]),
        Some(v) => {
            if let Err(why) = Regex::new(v, true) {
                f.push(cat!["\"", k, "\" is not a regex: ", why]);
            }
        }
    }
}

fn filled(v: &Value) -> bool {
    v.str().is_some_and(|s| !text::trim(s).is_empty())
}

fn handoff_rules(d: &Value) -> Vec<Js> {
    let Value::Obj(d) = d else { return vec![text::j("\"handoff\" must be an object such as {\"file\": \"notes/BOARD.md\"}")] };
    let mut f: Vec<Js> = d.keys().filter(|k| !has_word(&HANDOFF_KEYS, k)).map(|k| cat!["unknown key \"", k, "\" (known: ", list_of(&HANDOFF_KEYS), ")"]).collect();
    if !d.at("file").is_some_and(filled) {
        f.push(text::j("\"file\" is required: the handoff's path, from the agent's folder"));
    }
    if let Some(v) = d.at("has") {
        regex_rule(&mut f, "has", Some(v));
    }
    if let Some(first) = d.at("first") {
        match first {
            Value::Obj(first) => {
                f.extend(first.keys().filter(|k| !has_word(&["of", "is"], k)).map(|k| cat!["unknown key \"first.", k, "\" (known: of, is)"]));
                regex_rule(&mut f, "first.of", first.at("of"));
                regex_rule(&mut f, "first.is", first.at("is"));
            }
            _ => f.push(text::j("\"first\" must be {\"of\": \"<regex>\", \"is\": \"<regex>\"}")),
        }
    }
    for k in ["written", "committed"] {
        if d.at(k).is_some_and(|v| finite(Some(v)).is_none_or(|n| n <= 0.0)) {
            f.push(cat!["\"", k, "\" must be a number of minutes above 0"]);
        }
    }
    if d.at("clean").is_some_and(|c| !matches!(c, Value::Arr(l) if !l.0.is_empty() && l.0.iter().all(filled))) {
        f.push(cat!["\"clean\" must be a list of git paths, such as [\"notes\", \"", host::PROJECT_FILE, "\"]"]);
    }
    let one_line = |v: &Value| v.str().is_some_and(|s| !text::trim(s).is_empty() && !s.iter().any(|&c| c == 10 || c == 13) && s.len() <= 200);
    if d.at("how").is_some_and(|v| !one_line(v)) {
        f.push(text::j("\"how\" must be one line of at most 200 characters"));
    }
    f
}

// ── "launch" ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/// `cfg.launch?.[agent] ?? null`, an inherited name included.
enum Extra<'a> {
    None,
    Empty,
    Other,
    Entry(&'a Obj),
}

fn extra_of<'a>(cfg: &'a Config, agent: &[u16]) -> Extra<'a> {
    // the names a list answers to, over those every object does
    const OF_LISTS: [&str; 39] = ["length", "constructor", "at", "concat", "copyWithin", "fill", "find", "findIndex", "findLast", "findLastIndex", "lastIndexOf", "pop", "push", "reverse", "shift", "unshift", "slice", "sort", "splice", "includes", "indexOf", "join", "keys", "entries", "values", "forEach", "filter", "flat", "flatMap", "map", "every", "some", "reduce", "reduceRight", "toReversed", "toSorted", "toSpliced", "with", "toString"];
    let (found, list) = match cfg.at("launch") {
        Some(Value::Obj(l)) => (l.get(agent), false),
        Some(Value::Arr(l)) => (place(agent).and_then(|i| l.0.get(i)), true),
        _ => return Extra::None,
    };
    match found {
        Some(Value::Null) => Extra::None,
        Some(Value::Obj(o)) => Extra::Entry(o),
        Some(_) => Extra::Other,
        None if list && has_word(&OF_LISTS, agent) => Extra::Other,
        None => match config::inherited(agent) {
            // an object's prototype is an object with no key of its own; a list's is a list
            Some((_, "__proto__")) if !list => Extra::Empty,
            Some(_) => Extra::Other,
            None => Extra::None,
        },
    }
}

/// Why `agent`'s "launch" entry cannot be used, in the launcher's order (it says the first), or nothing.
fn launch_faults(cfg: &Config, agent: &[u16], out: &mut Vec<Js>) -> Result<(), Js> {
    let place = cat!["\"launch\" \"", agent, "\""];
    let extra = match extra_of(cfg, agent) {
        Extra::None | Extra::Empty => return Ok(()),
        Extra::Other => {
            out.push(cat![place, " is not an object — REFUSING. Write: \"", agent, "\": {\"args\": [...], \"env\": {...}}"]);
            return Ok(());
        }
        Extra::Entry(o) => o,
    };
    let unknown: Vec<&Js> = extra.keys().filter(|k| !has_word(&["args", "env"], k)).collect();
    if !unknown.is_empty() {
        out.push(cat![place, " has ", quoted_list(&unknown), " — REFUSING: only \"args\" and \"env\" are read, and a misspelt key would launch without it."]);
    }
    let args = extra.at("args").filter(|a| !matches!(a, Value::Null));
    let list: Option<Vec<&Js>> = match args {
        None => Some(Vec::new()),
        Some(Value::Arr(a)) => a.0.iter().map(|x| x.str().filter(|s| !s.is_empty())).collect(),
        Some(_) => None,
    };
    match list {
        None => {
            let is = match args {
                Some(Value::Arr(_)) => text::j("a list with an item that is not one"),
                other => kind(other),
            };
            out.push(cat![place, " \"args\" must be a list of non-empty strings — REFUSING. It is ", is, "."]);
        }
        Some(a) => {
            // the option, never its value
            let named = |words: &[&str]| {
                let found: Vec<&[u16]> = a.iter().map(|x| text::split(x, '=').next().unwrap_or_default()).filter(|x| has_word(words, x)).collect();
                text::join(&found, ", ")
            };
            let own_args = named(&host::OWN_ARGS);
            if !own_args.is_empty() {
                out.push(cat![place, " \"args\" holds ", own_args, " — REFUSING: the model and the effort are chosen for each TASK, on the command line, and a launch is interactive."]);
            }
            let widens = named(&host::WIDENS);
            if !widens.is_empty() {
                let Some(folder) = cfg.dir_of(agent) else { return Err(text::j("The \"path\" argument must be of type string. Received undefined")) };
                out.push(cat![place, " \"args\" holds ", widens, " — REFUSING: a launcher an agent can run never widens permissions. They are set where the owner sets them: ", host::settings_file(folder), "."]);
            }
        }
    }
    let env = match extra.at("env") {
        None | Some(Value::Null) => return Ok(()),
        Some(Value::Obj(e)) => e,
        Some(_) => {
            out.push(cat![place, " \"env\" must be an object of names to strings — REFUSING."]);
            return Ok(());
        }
    };
    let word = |c: &u16| matches!(*c, 0x30..=0x39 | 0x41..=0x5a | 0x61..=0x7a | 0x5f);
    let digit = |c: Option<&u16>| c.is_some_and(|c| matches!(*c, 0x30..=0x39));
    for (k, v) in env.iter() {
        if k.is_empty() || digit(k.first()) || !k.iter().all(word) {
            let said = match k.iter().position(|c| !word(c)) {
                _ if digit(k.first()) => text::j("…"),
                Some(i) => cat![k.get(..i).unwrap_or_default(), "…"],
                None => k.clone(),
            };
            out.push(cat![place, " \"env\" name ", json::quote(&said), " is not a variable name — REFUSING."]);
        } else if text::eq(k, "PATH") || text::starts_with(k, names::VAR_PREFIX) {
            out.push(cat![place, " \"env\" sets ", k, " — REFUSING: this launcher builds it (PATH is how the child's hooks find node, ", names::AGENT_VAR, " is its name)."]);
        } else if !v.str().is_some_and(|v| !v.iter().any(|&c| c == 0 || c == 10 || c == 13)) {
            out.push(cat![place, " \"env\" ", k, " must be a string on one line — REFUSING."]);
        }
    }
    Ok(())
}

// ── "watch" ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const WATCH_KEYS: [&str; 9] = ["tasks", "stuckMin", "leave", "memoryMb", "unreadMin", "letters", "repeatMin", "keepAliveS", "note"];
const WATCH_NUMS: [&str; 5] = ["stuckMin", "memoryMb", "unreadMin", "repeatMin", "keepAliveS"];

/// `YYYY-MM-DD` that `new Date(y, m - 1, d)` gives back: a year under 100 is 1900 and more there.
fn is_day(s: &[u16]) -> bool {
    let shape = s.len() == 10 && s.iter().enumerate().all(|(i, &c)| if i == 4 || i == 7 { c == u16::from(b'-') } else { matches!(c, 0x30..=0x39) });
    if !shape {
        return false;
    }
    let part = |a: usize, b: usize| s.get(a..b).map_or(0, |p| text::to_number(p) as i64);
    let (y, m, d) = (part(0, 4), part(5, 7), part(8, 10));
    if y < 100 || !(1..=12).contains(&m) || d == 0 {
        return false;
    }
    let zone = crate::time::Zone::here();
    let midnight = zone.utc_of(crate::time::days_from_civil(y, m, d) * 86_400);
    let back = zone.fields_at(midnight as f64 * 1000.0);
    (back.year, back.month, back.day) == (y, m, d)
}

/// The faults of `watch`, each one sentence; none when it can be run.
pub fn watch_faults(cfg: &Config) -> Result<Vec<Js>, Js> {
    Ok(cut_names(cfg.value(), watch_rules(cfg)?))
}

fn watch_rules(cfg: &Config) -> Result<Vec<Js>, Js> {
    let Some(w) = cfg.at("watch") else { return Ok(vec![text::j(".comm/config.json has no \"watch\"")]) };
    let Value::Obj(w) = w else { return Ok(vec![text::j("\"watch\" is not an object")]) };
    let mut out: Vec<Js> = w
        .keys()
        .filter(|k| !has_word(&WATCH_KEYS, k))
        .map(|k| cat!["\"watch\" has ", json::quote(k), ": only ", list_of(&WATCH_KEYS), " are read, and a misspelt one would watch without it"])
        .collect();
    for k in WATCH_NUMS {
        if let Some(v) = w.at(k) {
            if finite(Some(v)).is_none_or(|n| n <= 0.0) {
                out.push(cat!["\"watch\" \"", k, "\" must be a number above 0, it is ", held(Some(v))]);
            }
        }
    }
    if let Some(v) = w.at("tasks").filter(|v| !filled(v)) {
        out.push(cat!["\"watch\" \"tasks\" must be a path, it is ", held(Some(v))]);
    }
    if let Some(v) = w.at("note").filter(|v| v.str().is_none()) {
        out.push(cat!["\"watch\" \"note\" must be text, it is ", held(Some(v))]);
    }
    // a request is recorded only in a project with "teams"
    if w.at("stuckMin").is_some() && !(json::truthy(cfg.at("teams")) && team_faults(cfg)?.is_empty()) {
        out.push(text::j("\"watch\" \"stuckMin\" needs a valid \"teams\": an open request is recorded only in a project with teams, and a faulty \"teams\" is no teams, so a request could never be seen"));
    }
    if let Some(v) = w.at("letters") {
        if !matches!(v, Value::Arr(l) if !l.0.is_empty() && l.0.iter().all(filled)) {
            out.push(cat!["\"watch\" \"letters\" must be a list of folders (from the project root, or absolute), it is ", held(Some(v))]);
        } else if w.at("unreadMin").is_none() {
            out.push(text::j("\"watch\" \"letters\" needs \"unreadMin\": a letter is said once it is older than that"));
        }
    }
    if let Some(leave) = w.at("leave") {
        match leave {
            Value::Obj(leave) => {
                for (a, d) in leave.iter() {
                    if !cfg.has_agent(a) {
                        out.push(cat!["\"watch\" \"leave\" names '", a, "', who is not on the roster (", text::join(&cfg.agent_names(), ", "), ")"]);
                    }
                    if !d.str().is_some_and(|d| is_day(d)) {
                        out.push(cat!["\"watch\" \"leave\" '", a, "': ", held(Some(d)), " is not a day YYYY-MM-DD"]);
                    }
                }
            }
            _ => out.push(text::j("\"watch\" \"leave\" must be an object {\"<agent>\": \"YYYY-MM-DD\"}")),
        }
    }
    Ok(out)
}

/// Which sources of the watch are on for `me`; none = the process would never end.
pub fn sources_on(cfg: &Config, me: &[u16]) -> Vec<&'static str> {
    let w = object(cfg.at("watch"));
    let has = |k: &str| w.is_some_and(|w| w.at(k).is_some());
    let leads = cfg.is_leader(Some(me));
    let on = [
        (has("tasks") && leads, "tasks"),
        (has("letters") && leads, "letters"),
        (has("stuckMin"), "agents"),
        (has("unreadMin"), "mail"),
        (has("memoryMb"), "memory"),
        (has("keepAliveS"), "keep-alive"),
        (thresholded(cfg, me), "usage"),
    ];
    on.into_iter().filter_map(|(yes, name)| yes.then_some(name)).collect()
}

pub const NO_SOURCE: &str = "every source is off, so it would never end: add \"tasks\", \"unreadMin\", \"stuckMin\", \"memoryMb\" or \"keepAliveS\"";

/// What the watch would refuse whoever starts it; a project with no "watch" is no fault.
fn watch_refusals(cfg: &Config) -> Result<Vec<Js>, Js> {
    if cfg.at("watch").is_none() {
        return Ok(Vec::new());
    }
    let mut out = watch_faults(cfg)?;
    if out.is_empty() && !cfg.agents().keys().any(|a| !sources_on(cfg, a).is_empty()) {
        out.push(cat!["\"watch\": ", NO_SOURCE]);
    }
    Ok(out)
}

// ── the rows that are only said: each names the key, what it holds, and what happens because of it ─────────────────────

/// The bus compares each sender and each receiver with it, by `===`.
fn leader_faults(cfg: &Config) -> Vec<Js> {
    let l = cfg.leader();
    if l.and_then(Value::str).is_some_and(|l| cfg.has_agent(l)) {
        return Vec::new();
    }
    let what = match l {
        None => text::j("there is no \"leader\""),
        Some(l) => cat!["\"leader\" is ", held(Some(l)), ", who is not on the roster"],
    };
    vec![cat![what, " (roster: ", text::join(&cfg.agent_names(), ", "), "): nobody is the leader, so the bus refuses every message but those \"teams\" allow"]]
}

fn teams_row(cfg: &Config) -> Result<Vec<Js>, Js> {
    let f = team_faults(cfg)?;
    Ok(if f.is_empty() { f } else { vec![cat!["\"teams\" is IGNORED, so this project is a star: ", text::join(&f, "; ")]] })
}

/// Why a relay cannot type `say`, a first prompt that holds something, or None.
pub fn say_fault(say: &[u16]) -> Option<Js> {
    if say.iter().any(|&c| c == 10 || c == 13) {
        return Some(text::j("the first prompt must be ONE line: a newline typed into the prompt submits it half-way"));
    }
    // the terminal's send-text reads its text for backslash escapes
    if say.contains(&u16::from(b'\\')) {
        return Some(text::j("the first prompt holds a backslash: kitten's send-text reads it as an escape, so the prompt typed would not be the prompt written - write it without one"));
    }
    // a long text typed at once is shown as a paste, and the relay could never see its prompt
    (say.len() > 800).then(|| cat!["the first prompt is ", say.len(), " characters: over 800, ", host::words().product, " collapses it into \"[Pasted text]\" and the relay cannot see it to press its Enter - write the details in a file and name the file in a short prompt"])
}

/// What a relay refuses to arm on: a declared handoff that cannot be checked, a prompt it cannot type.
fn relay_refusals(cfg: &Config) -> Vec<Js> {
    let mut out = Vec::new();
    let Some(r) = object(cfg.at("relay")) else { return out };
    for (a, c) in r.iter().filter(|(a, _)| cfg.has_agent(a)) {
        let entry = c.obj();
        let f = entry.and_then(|c| c.at("handoff")).map_or_else(Vec::new, handoff_faults);
        if !f.is_empty() {
            out.push(cat!["\"relay\" \"", a, "\" \"handoff\" cannot be checked, so that agent's relay will refuse: ", text::join(&f, "; ")]);
        }
        let say = match entry {
            Some(c) => c.at("say"),
            None => c.str().map(|_| c),
        };
        let bad = match say {
            None => None,
            Some(Value::Str(s)) if !text::trim(s).is_empty() => say_fault(s),
            Some(Value::Str(_)) => Some(text::j("it is empty")),
            Some(other) => Some(cat!["it is ", kind(Some(other)), ", not text"]),
        };
        if let Some(bad) = bad {
            let key = if entry.is_some() { " \"say\"" } else { "" };
            out.push(cat!["\"relay\" \"", a, "\"", key, " is no first prompt, so that agent's relay will refuse (unless --say gives one): ", bad]);
        }
    }
    out
}

const RELAY_KEYS: [&str; 4] = ["at", "say", "guard", "handoff"];

fn relay_faults(cfg: &Config) -> Vec<Js> {
    let Some(r) = cfg.at("relay") else { return Vec::new() };
    let Value::Obj(r) = r else { return vec![cat!["\"relay\" is ", kind(Some(r)), ", not an object: no agent gets a threshold, a first prompt or a guard from it"]] };
    let mut out = Vec::new();
    for (a, c) in r.iter() {
        let at = cat!["\"relay\" ", json::quote(a)];
        let all = text::eq(a, "*");
        match c {
            _ if !all && !cfg.has_agent(a) => out.push(cat![at, ": not on the roster, so nothing reads it (an agent's name, or \"*\")"]),
            Value::Obj(c) => {
                // under "*" a threshold only: no tool looks for another key there
                let (keys, read): (&[&str], &str) = if all { (&["at"], "\"at\" is read there") } else { (&RELAY_KEYS, "\"at\", \"say\", \"guard\" and \"handoff\" are read") };
                out.extend(c.keys().filter(|k| !has_word(keys, k)).map(|k| cat![at, " has ", json::quote(k), ": only ", read, ", so nothing comes of it"]));
                if let Some(v) = c.at("at").filter(|v| finite(Some(v)).is_none_or(|n| n < 0.0)) {
                    let whose = if all { text::j("an agent with no \"at\" of its own has no threshold") } else { cat!["'", a, "' has no threshold"] };
                    out.push(cat![at, " \"at\" is ", held(Some(v)), ", not a number of tokens: ", whose, ", so no turn is held for a relay (0 says none on purpose)"]);
                }
                if let Some(guard) = c.at("guard").filter(|_| !all) {
                    let commands = match guard {
                        Value::Arr(g) => g.0.iter().all(filled),
                        one => filled(one),
                    };
                    if !commands {
                        out.push(cat![at, " \"guard\" is ", kind(Some(guard)), ", not a command or a list of commands: what is no command there proves nothing to a relay"]);
                    }
                }
            }
            _ if all => out.push(cat![at, " is ", kind(Some(c)), ", not {\"at\": <tokens>}: no agent gets a default threshold from it"]),
            Value::Str(_) => {}
            _ => out.push(cat![at, " is ", kind(Some(c)), ", neither a first prompt nor an object: relay.mjs takes no prompt and no guard from it"]),
        }
    }
    out
}

/// The launcher reads its agent's entry alone: each of the roster's is judged, `only` one of them.
fn launch_refusals(cfg: &Config, only: Option<&[u16]>) -> Result<Vec<Js>, Js> {
    let mut out = Vec::new();
    match only {
        Some(a) => launch_faults(cfg, a, &mut out)?,
        None => {
            for a in cfg.agents().keys() {
                launch_faults(cfg, a, &mut out)?;
            }
        }
    }
    Ok(out)
}

fn launch_unread(cfg: &Config) -> Vec<Js> {
    match cfg.at("launch") {
        None => Vec::new(),
        Some(Value::Obj(l)) => l.keys().filter(|a| !cfg.has_agent(a)).map(|a| cat!["\"launch\" ", json::quote(a), ": not on the roster, so nothing reads it"]).collect(),
        Some(l) => vec![cat!["\"launch\" is ", kind(Some(l)), ", not {\"<agent>\": {\"args\": [...], \"env\": {...}}}: every agent is launched with no argument and no variable of its own"]],
    }
}

fn fresh_faults(cfg: &Config) -> Vec<Js> {
    let Some(l) = cfg.at("freshRestart") else { return Vec::new() };
    let names: Option<Vec<&Js>> = match l {
        Value::Arr(a) => a.0.iter().map(Value::str).collect(),
        _ => None,
    };
    let Some(names) = names else { return vec![cat!["\"freshRestart\" is ", held(Some(l)), ", not a list of agent names: nobody is restarted fresh"]] };
    names
        .into_iter()
        .filter_map(|a| match cfg.dir_of(a) {
            None => Some(cat!["\"freshRestart\" names ", json::quote(a), ", who is not on the roster: nobody is restarted fresh under that name"]),
            Some(dir) if cfg.is_leader(Some(a)) || text::eq(dir, ".") => Some(cat!["\"freshRestart\" names ", json::quote(a), ", a leader, who is never restarted fresh"]),
            Some(_) => None,
        })
        .collect()
}

fn notify_faults(cfg: &Config) -> Vec<Js> {
    let Some(n) = cfg.at("notify") else { return Vec::new() };
    match n {
        Value::Arr(a) if !a.0.is_empty() => a
            .0
            .iter()
            .find(|x| x.str().is_none())
            .map(|x| cat!["\"notify\" holds ", kind(Some(x)), ", which is not text: the command is run with it turned into text"])
            .into_iter()
            .collect(),
        _ => {
            let is = match n {
                Value::Arr(_) => text::j("an empty list, not one"),
                other => cat![kind(Some(other)), ", not a list"],
            };
            vec![cat!["\"notify\" is ", is, " such as [\"<cmd>\", \"<arg>\"]: nothing is run, the owner is told by notify-send"]]
        }
    }
}

const BOX_KEYS: [&str; 3] = ["retryMs", "notifyAfterMs", "maxMs"];

fn box_faults(cfg: &Config) -> Vec<Js> {
    let Some(b) = cfg.at("box") else { return Vec::new() };
    let Value::Obj(b) = b else { return vec![cat!["\"box\" is ", kind(Some(b)), ", not an object: the three defaults hold"]] };
    b.iter()
        .filter_map(|(k, v)| {
            if !has_word(&BOX_KEYS, k) {
                Some(cat!["\"box\" has ", json::quote(k), ": only \"retryMs\", \"notifyAfterMs\" and \"maxMs\" are read, so the default holds for what it meant"])
            } else if finite(Some(v)).is_some_and(|n| n >= 0.0) {
                None
            } else {
                Some(cat!["\"box\" \"", k, "\" is ", held(Some(v)), ", not a number of ms from 0: its default holds"])
            }
        })
        .collect()
}

// ── THE TABLE: a row is a key, who refuses on it (None: only said), its sentences. A key in no row, and not "agents", no tool
// reads. ──

type Row = (&'static str, Option<&'static str>, Result<Vec<Js>, Js>);

const KEYS: [&str; 13] = ["leader", "teams", "program", "caps", "reopen", "reopenTiming", "usage", "relay", "launch", "watch", "freshRestart", "notify", "box"];

#[derive(Debug)]
pub struct Fault {
    pub key: Js,
    pub says: Js,
    pub refuses: Option<&'static str>,
}

/// Every fault of a config `load` took, each one line. `only`: a typo in another agent's entry is not this one's.
pub fn all_faults(cfg: &Config, only: Option<&[u16]>) -> Vec<Fault> {
    let usage = if usage_refuses(cfg) { Some("launch") } else { Some("reopen").filter(|_| json::truthy(cfg.at("reopen"))) };
    let rows: [Row; 20] = [
        ("leader", None, Ok(leader_faults(cfg))),
        ("teams", None, teams_row(cfg)),
        ("program", Some("launch"), Ok(program_rules(cfg, only))),
        ("program", None, Ok(program_unread(cfg, only))),
        ("programs", Some("launch"), Ok(programs::faults(cfg, only))),
        ("programs", None, Ok(programs::unread(cfg))),
        ("caps", Some("launch"), Ok(cap_faults(cfg))),
        ("reopen", Some("reopen"), Ok(reopen_faults(cfg, only))),
        ("reopenTiming", None, Ok(timing_faults(cfg))),
        ("reopen", None, Ok(gather_faults(cfg, only))),
        ("usage", usage, Ok(usage_faults(cfg, only))),
        ("usage", None, Ok(usage_names(cfg))),
        ("relay", Some("relay"), Ok(relay_refusals(cfg))),
        ("relay", None, Ok(relay_faults(cfg))),
        ("launch", Some("launch"), launch_refusals(cfg, only)),
        ("launch", None, Ok(launch_unread(cfg))),
        ("watch", Some("watch"), watch_refusals(cfg)),
        ("freshRestart", None, Ok(fresh_faults(cfg))),
        ("notify", None, Ok(notify_faults(cfg))),
        ("box", None, Ok(box_faults(cfg))),
    ];
    let mut out = Vec::new();
    for (key, refuses, says) in rows {
        // a row that throws is a fault, refused as its others: read as none, a broken detector is green
        let says = says.unwrap_or_else(|why| vec![cat!["\"", key, "\" could not be judged (", why, ")"]]);
        out.extend(says.into_iter().map(|says| Fault { key: text::j(key), says, refuses }));
    }
    // a key nobody knows is said, never refused. "//", "_" or "$" first: a comment, on purpose
    if let Some(top) = cfg.value().obj() {
        for k in top.keys() {
            if !has_word(&KEYS, k) && !text::eq(k, "agents") && !text::eq(k, host::declared::CONFIG_KEY) && !["//", "_", "$"].iter().any(|c| text::starts_with(k, c)) {
                let more = if cfg.at(host::declared::CONFIG_KEY).is_some() { ", programs" } else { "" };
                let says = cat![json::quote(k), ": no tool reads this key, so nothing comes of it (read: agents, ", list_of(&KEYS), more, ")"];
                out.push(Fault { key: k.clone(), says, refuses: None });
            }
        }
    }
    let said = cut_names(cfg.value(), out.iter_mut().map(|f| std::mem::take(&mut f.says)).collect());
    for (f, says) in out.iter_mut().zip(said) {
        f.says = says;
    }
    out
}

// ── the command ──────────────────────────────────────────────────────────────────────────────────────────────────────

const HELP: &str = "node .comm/bin/config.mjs                   every fault of this project's config, one a line, then their number\nnode .comm/bin/config.mjs --file <path>     the same for that file";

/// `toolbox config [--file <path>]`
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    if args.iter().any(|a| text::eq(a, "--help")) {
        out.line(&text::j(HELP));
        return 0;
    }
    let mut die = |m: Js| {
        out.error(&cat!["config: ", m]);
        2
    };
    let file = match args {
        [] => None,
        [flag, path] if text::eq(flag, "--file") => Some(path),
        _ => return die(text::j("usage: node .comm/bin/config.mjs [--file <path>]")),
    };
    let loaded = match file {
        Some(f) => config::load_file(&config::resolve(&[f])),
        None => {
            let Some(here) = config::cwd() else { return die(text::j("ENOENT: uv_cwd")) };
            let Some(root) = config::find_root(&here) else { return die(cat!["no .comm/config.json at or above ", here]) };
            config::load(&root)
        }
    };
    let cfg = match loaded {
        Ok(cfg) => cfg,
        Err(e) => return die(e.msg),
    };
    let faults = all_faults(&cfg, None);
    for f in &faults {
        match f.refuses {
            Some(tool) => out.line(&cat![f.says, " [", tool, " refuses]"]),
            None => out.line(&f.says),
        }
    }
    if faults.is_empty() {
        out.line(&text::j("config.json: no fault"));
        return 0;
    }
    out.line(&cat![faults.len(), " fault(s)"]);
    1
}
