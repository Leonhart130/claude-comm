//! What a key of `.comm/config.json` may hold, written in one place (bin/config.mjs): what launch, reopen, relay and watch
//! refuse, and what is said at the start. Here what they share and the rules of who opens whom; `rules/more.rs` the rest,
//! the table and the command `toolbox config`.
//! These sentences reach every agent's context, and a config holds tokens: `held` shows the value of a key that has no room
//! for one, `kind` says only what it is, and an entry nobody reads is named, its content never (FINDINGS.md#config-table).

mod more;
mod programs;

pub use more::{all_faults, handoff_faults, run, say_fault, sources_on, watch_faults, Fault, NO_SOURCE};

use crate::caller;
use crate::config::{self, Config};
use crate::host::{self, DEFAULT_PROGRAM, PROGRAMS};
use crate::json::{self, Obj, Value};
use crate::registry::program_for;
use crate::text::{self, Js};
use std::collections::HashSet;

// ── JavaScript's view of what the file holds ──────────────────────────────────────────────────────────────────────────

/// `isObj(v)`, then the object.
fn object(v: Option<&Value>) -> Option<&Obj> {
    v.and_then(Value::obj)
}

/// `k` as the place of a list it names.
fn place(k: &[u16]) -> Option<usize> {
    let s = text::lossy(k);
    (s == "0" || !s.starts_with('0')).then_some(()).filter(|_| s.bytes().all(|b| b.is_ascii_digit()))?;
    s.parse().ok()
}

fn finite(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Num(n)) if n.is_finite() => Some(*n),
        _ => None,
    }
}

fn kind(v: Option<&Value>) -> Js {
    match v {
        Some(Value::Arr(_)) => text::j("a list"),
        Some(Value::Obj(_)) => text::j("an object"),
        Some(Value::Str(_)) => text::j("text"),
        _ => json::string_of(v).unwrap_or_default(),
    }
}

/// `s.replace(/=[^]+/, "=…")`
fn hidden(s: &[u16]) -> Js {
    match s.iter().position(|&c| c == u16::from(b'=')) {
        Some(i) if i + 1 < s.len() => cat![s.get(..=i).unwrap_or_default(), "…"],
        _ => s.to_vec(),
    }
}

fn held(v: Option<&Value>) -> Js {
    let Some(Value::Str(s)) = v else { return kind(v) };
    let s = hidden(s);
    json::quote(&if s.len() >= 61 { cat![text::head(&s, 59), "…"] } else { s })
}

fn quoted_list<T: AsRef<[u16]>>(list: &[T]) -> Js {
    text::join(&list.iter().map(|k| json::quote(k.as_ref())).collect::<Vec<_>>(), ", ")
}

fn list_of(words: &[&str]) -> Js {
    text::j(&words.join(", "))
}

fn has_word(words: &[&str], k: &[u16]) -> bool {
    words.iter().any(|w| text::eq(k, w))
}

// ── the names a sentence may quote ───────────────────────────────────────────────────────────────────────────────────

fn control(c: u16) -> bool {
    c <= 0x1f || (0x7f..=0x9f).contains(&c) || c == 0x2028 || c == 0x2029
}

/// `/=./s`: an `=` with something after it.
fn secret(s: &[u16]) -> bool {
    s.iter().position(|&c| c == u16::from(b'=')).is_some_and(|i| i + 1 < s.len())
}

/// `s.replaceAll(n, cut)`, `n` not empty.
fn replace_all(s: &[u16], n: &[u16], cut: &[u16]) -> Js {
    let mut out = Js::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.windows(n.len().max(1)).position(|w| w == n) { // no panic: a window of one at least
        out.extend_from_slice(rest.get(..i).unwrap_or_default());
        out.extend_from_slice(cut);
        rest = rest.get(i + n.len()..).unwrap_or_default();
    }
    out.extend_from_slice(rest);
    out
}

/// The sentences `said`, with nothing in them that `src` may hold in secret or that is not one line. A NAME of the file may be
/// a token's line pasted as a key or as an item of a list: each one that holds an `=` is cut there wherever a sentence quotes
/// it, as it is or as JSON writes it, the longest first.
pub fn cut_names(src: &Value, said: Vec<Js>) -> Vec<Js> {
    let mut names: Vec<&Js> = Vec::new();
    let mut seen: HashSet<&Js> = HashSet::new();
    let mut todo: Vec<&Value> = if said.is_empty() { Vec::new() } else { vec![src] };
    // a key of an object, or an item of a list
    while let Some(v) = todo.pop() {
        let mut found: Vec<&Js> = Vec::new();
        match v {
            Value::Obj(o) => {
                for (k, x) in o.iter() {
                    found.push(k);
                    todo.push(x);
                }
            }
            Value::Arr(a) => {
                for x in &a.0 {
                    found.extend(x.str());
                    todo.push(x);
                }
            }
            _ => {}
        }
        names.extend(found.into_iter().filter(|n| secret(n) && seen.insert(n))); // no panic: a set's insert
    }
    names.sort_by_key(|n| std::cmp::Reverse(n.len()));
    let cuts: Vec<(Js, Js)> = names
        .iter()
        .flat_map(|n| {
            let upto = n.iter().position(|&c| c == u16::from(b'=')).unwrap_or(0);
            let cut = cat![n.get(..upto).unwrap_or_default(), "=…"];
            let written = json::quote(n);
            let inner = written.get(1..written.len().saturating_sub(1)).unwrap_or_default().to_vec();
            [((*n).clone(), cut.clone()), (inner, cut)]
        })
        .collect();
    said.into_iter()
        .map(|f| {
            let f = cuts.iter().fold(f, |t, (n, cut)| replace_all(&t, n, cut));
            text::replace_runs(&f, control, " ")
        })
        .collect()
}

// ── "program" (what every tool that acts asks) ───────────────────────────────────────────────────────────────────────

/// The program that is not the default.
fn other() -> &'static str {
    let [_, other] = PROGRAMS;
    other
}

fn known_program(cfg: &Config, v: Option<&Value>) -> bool {
    v.and_then(Value::str).is_some_and(|v| has_word(&PROGRAMS, v) || caller::declared_in(cfg).iter().any(|d| d.name == *v))
}

/// A program that is not the default one: the other name, or a declared one.
fn not_default(cfg: &Config, v: &Value) -> bool {
    !v.is(DEFAULT_PROGRAM) && known_program(cfg, Some(v))
}

/// A name off the roster may be a typo of an agent with no entry of its own, which is then taken for "*"'s program or the
/// default. It stops only such an agent, and only where the default could be opened for another's program.
fn stray_stops(cfg: &Config, p: &Obj, a: &[u16], v: &Value, only: Option<&[u16]>) -> bool {
    let bare = match only {
        Some(x) => !p.has(x),
        None => cfg.agents().keys().any(|x| !p.has(x)),
    };
    !text::eq(a, "*") && !cfg.has_agent(a) && !v.is(DEFAULT_PROGRAM) && !p.at("*").is_some_and(|s| not_default(cfg, s)) && bare
}

/// `only`: a bad value costs the agents it is read for, "*" those with no entry of their own.
fn program_rules(cfg: &Config, only: Option<&[u16]>) -> Vec<Js> {
    let Some(p) = cfg.at("program") else { return Vec::new() };
    let Value::Obj(p) = p else {
        return vec![cat!["\"program\" is ", held(Some(p)), ", not {\"*\": \"", other(), "\", \"<agent>\": \"", DEFAULT_PROGRAM, "\"}: nobody's program can be told"]];
    };
    let neither = if caller::declared_in(cfg).is_empty() {
        cat!["\"", DEFAULT_PROGRAM, "\" or \"", other(), "\""]
    } else {
        cat!["\"", DEFAULT_PROGRAM, "\", \"", other(), "\" or a name of \"programs\""]
    };
    let mut out = Vec::new();
    for (a, v) in p.iter() {
        let at = cat!["\"program\" ", json::quote(a)];
        let star = text::eq(a, "*");
        if !star && !cfg.has_agent(a) {
            if stray_stops(cfg, p, a, v, only) {
                let bad_star = p.at("*").is_some() && !known_program(cfg, p.at("*"));
                let would = if bad_star { cat!["would be read from \"*\", which is not ", neither] } else { cat!["would be taken for ", DEFAULT_PROGRAM] };
                out.push(cat![at, ": not on the roster, so an agent with no entry of its own, if it is the one meant, ", would, " (an agent's name, or \"*\"; if that agent has left, remove this line)"]);
            }
            continue;
        }
        let read = match only {
            _ if !star => only.is_none_or(|o| o == a),
            Some(x) => !p.has(x),
            None => cfg.agents().keys().any(|x| !p.has(x)),
        };
        if !known_program(cfg, Some(v)) && read {
            out.push(cat![at, " is ", held(Some(v)), ", not ", neither]);
        }
    }
    out
}

/// The other names off the roster, and a "*" nobody can read that no agent is read from: only said.
fn program_unread(cfg: &Config, only: Option<&[u16]>) -> Vec<Js> {
    let Some(p) = object(cfg.at("program")) else { return Vec::new() };
    let mut out = Vec::new();
    if let Some(star) = p.at("*") {
        if !known_program(cfg, Some(star)) && cfg.agents().keys().all(|x| p.has(x)) {
            out.push(cat!["\"program\" \"*\" is ", held(Some(star)), ", not \"", DEFAULT_PROGRAM, "\" or \"", other(), "\": every agent on the roster has an entry of its own, so nothing reads it"]);
        }
    }
    for (a, v) in p.iter() {
        if !text::eq(a, "*") && !cfg.has_agent(a) && !stray_stops(cfg, p, a, v, only) {
            out.push(cat!["\"program\" ", json::quote(a), ": not on the roster, so nothing reads it (if that agent has left, remove this line)"]);
        }
    }
    out
}

// ── "caps" ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const CAP_KEYS: [&str; 3] = ["working", "availableMb", "windows"];

fn cap_faults(cfg: &Config) -> Vec<Js> {
    let Some(c) = cfg.at("caps") else { return Vec::new() };
    let Value::Obj(c) = c else { return vec![text::j("\"caps\" is not an object")] };
    let mut out: Vec<Js> = c
        .keys()
        .filter(|k| !has_word(&CAP_KEYS, k))
        .map(|k| cat!["\"caps\" has ", json::quote(k), ": only ", list_of(&CAP_KEYS), " are read, and a misspelt one would launch without it"])
        .collect();
    for k in CAP_KEYS {
        if let Some(v) = c.at(k) {
            if finite(Some(v)).is_none_or(|n| n <= 0.0) {
                out.push(cat!["\"caps\" \"", k, "\" must be a number above 0, it is ", held(Some(v))]);
            }
        }
    }
    out
}

// ── "reopen", "reopenTiming" ─────────────────────────────────────────────────────────────────────────────────────────

const REOPEN_TIMES: [&str; 5] = ["startMs", "settleMs", "retryMs", "tellMs", "lockMs"];

/// A typo in the timing changes a delay, not who opens: its default holds, so it is said and refuses nobody.
fn timing_faults(cfg: &Config) -> Vec<Js> {
    let Some(tm) = cfg.at("reopenTiming") else { return Vec::new() };
    let Value::Obj(tm) = tm else { return vec![text::j("\"reopenTiming\" is not an object")] };
    tm.iter()
        .filter(|(k, v)| !has_word(&REOPEN_TIMES, k) || finite(Some(v)).is_none_or(|n| n < 0.0))
        .map(|(k, _)| cat!["\"reopenTiming\" \"", k, "\": only ", list_of(&REOPEN_TIMES), " are read, each a number of ms"])
        .collect()
}

/// Why this declaration cannot open `agent`, or nothing.
pub fn reopen_faults(cfg: &Config, only: Option<&[u16]>) -> Vec<Js> {
    cut_names(cfg.value(), reopen_rules(cfg, only))
}

fn reopen_rules(cfg: &Config, only: Option<&[u16]>) -> Vec<Js> {
    let Some(r) = cfg.at("reopen") else { return Vec::new() };
    let Value::Obj(r) = r else { return vec![text::j("\"reopen\" is not an object")] };
    let mut out = Vec::new();
    // no bound, no reopening: one night's mail could open every chief at once
    if !object(cfg.at("caps")).is_some_and(|c| c.at("windows").is_some() || c.at("availableMb").is_some()) {
        out.push(text::j("\"reopen\" needs \"caps\" with \"windows\" or \"availableMb\": without a bound, one night's mail could fill the machine"));
    }
    for (a, d) in r.iter().filter(|(k, _)| only.is_none_or(|o| o == *k)) {
        let at = cat!["\"reopen\" \"", a, "\""];
        if !cfg.has_agent(a) {
            out.push(cat![at, ": not on the roster"]);
            continue;
        }
        if let Some(program) = caller::level0(cfg, a) {
            out.push(cat![at, ": '", config::name_said(a), "' runs ", config::name_said(&program.name), ", level 0: it cannot be reopened"]);
            continue;
        }
        let Value::Obj(d) = d else {
            out.push(cat![at, " is not {\"model\", \"effort\", \"say\"}"]);
            continue;
        };
        let extra: Vec<&Js> = d.keys().filter(|k| !has_word(&["model", "effort", "say", "gatherMs", "now"], k)).collect();
        if !extra.is_empty() {
            out.push(cat![at, " has ", quoted_list(&extra), ": only \"model\", \"effort\", \"say\", \"gatherMs\" and \"now\" are read"]);
        }
        if !d.at("model").and_then(Value::str).is_some_and(|m| host::is_model(m)) {
            out.push(cat![at, " \"model\" is not a model name: ", held(d.at("model"))]);
        }
        if !d.at("effort").and_then(Value::str).is_some_and(|e| has_word(&host::EFFORTS, e)) {
            out.push(cat![at, " \"effort\" is not ", text::j(&host::EFFORTS.join(" | ")), ": ", held(d.at("effort"))]);
        }
        let one_line = |s: &Js| !text::trim(s).is_empty() && s.first() != Some(&u16::from(b'-')) && !s.iter().any(|&c| c <= 0x1f);
        if !d.at("say").and_then(Value::str).is_some_and(one_line) {
            out.push(cat![at, " \"say\" must be one line of text not beginning with \"-\" (", host::words().command, " would read it as a flag)"]);
        }
    }
    out
}

// THE GATHER (FINDINGS.md#reopen-gather): "gatherMs" holds a reopening until the oldest mail that asks has that age; a kind
// in "now" opens at once and takes the rest with it. Under a usage threshold a reopening needs a reading under 30 min old, so
// 20 min at most there; an hour at most otherwise, in whole ms.
const ASKING: [&str; 3] = ["nudge", "done", "blocked"];
const GATHER_MAX_UNDER_USAGE: f64 = 20.0 * 60_000.0;
const GATHER_MAX: f64 = 60.0 * 60_000.0;

/// Whether the agent has a usage threshold: the figures are the default program's, so one that runs the other has none.
fn thresholded(cfg: &Config, a: &[u16]) -> bool {
    let u = match cfg.at("usage") {
        Some(u @ (Value::Obj(_) | Value::Arr(_))) => u,
        _ => return false,
    };
    if program_for(Some(cfg.value()), a) == Some(other()) || caller::level0(cfg, a).is_some() {
        return false;
    }
    let mine = match u.at("agents") {
        Some(Value::Obj(o)) => o.get(a),
        Some(Value::Arr(l)) => place(a).and_then(|i| l.0.get(i)),
        _ => None,
    };
    ["week", "session"].iter().any(|k| finite(mine.and_then(|m| m.at(k))).is_some() || finite(u.at(k)).is_some())
}

#[derive(Debug)]
pub struct Gather {
    pub ms: f64,
    pub now: Vec<Js>,
    pub said: Vec<Js>,
    pub usage: bool,
}

pub fn gather_of(cfg: &Config, agent: &[u16]) -> Gather {
    let d = object(match cfg.at("reopen") {
        Some(Value::Obj(r)) => r.get(agent),
        Some(Value::Arr(r)) => place(agent).and_then(|i| r.0.get(i)),
        _ => None,
    });
    let at = cat!["\"reopen\" \"", agent, "\""];
    let (mut ms, mut now, mut said) = (0.0, vec![text::j("blocked")], Vec::new());
    if let Some(v) = d.and_then(|d| d.at("gatherMs")) {
        match finite(Some(v)).filter(|&n| n.fract() == 0.0 && (0.0..=GATHER_MAX).contains(&n)) {
            Some(n) => ms = n,
            None => said.push(cat![at, " \"gatherMs\" must be a whole number of ms up to ", GATHER_MAX, " (1 h), it is ", held(Some(v)), ": it opens at once"]),
        }
    }
    // a bad entry drops itself, not the good ones beside it
    if let Some(v) = d.and_then(|d| d.at("now")) {
        let asking = || quoted_list(&ASKING.map(text::j));
        let asks = |k: &Value| k.str().is_some_and(|k| has_word(&ASKING, k));
        match v {
            Value::Arr(list) => {
                let bad: Vec<Js> = list.0.iter().filter(|k| !asks(k)).map(|k| held(Some(k))).collect();
                let good: Vec<Js> = list.0.iter().filter(|k| asks(k)).filter_map(|k| k.str().cloned()).collect();
                // and a list a typo EMPTIED is the default's, not none; [] stays []
                let emptied = !bad.is_empty() && good.is_empty();
                if !bad.is_empty() {
                    let are = if bad.len() > 1 { "are" } else { "is" };
                    let holds = if emptied { "and with none left [\"blocked\"] holds" } else { "the rest holds" };
                    said.push(cat![at, " \"now\" holds ", text::join(&bad, ", "), ", which ", are, " not ", asking(), ": dropped, ", holds]);
                }
                if !emptied {
                    now = good;
                }
            }
            _ => said.push(cat![at, " \"now\" must be a list of ", asking(), ", it is ", held(Some(v)), ": [\"blocked\"] holds"]),
        }
    }
    let usage = thresholded(cfg, agent);
    if ms > GATHER_MAX_UNDER_USAGE && usage {
        said.push(cat![at, " \"gatherMs\" is ", text::round(ms / 60_000.0), " min and '", agent, "' has a usage threshold: a reopening needs a reading under 30 min old, so it gathers ", GATHER_MAX_UNDER_USAGE / 60_000.0, " min at most, and ends before the reading is that old"]);
        ms = GATHER_MAX_UNDER_USAGE;
    }
    Gather { ms, now, said: cut_names(cfg.value(), said), usage }
}

pub fn gather_faults(cfg: &Config, only: Option<&[u16]>) -> Vec<Js> {
    let Some(r) = object(cfg.at("reopen")) else { return Vec::new() };
    r.keys().filter(|a| only.is_none_or(|o| o == *a)).flat_map(|a| gather_of(cfg, a).said).collect()
}

// ── "usage" ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/// Whether a plain launch of this project reads its thresholds; a reopening always does.
pub fn usage_refuses(cfg: &Config) -> bool {
    cfg.at("usage").is_some_and(|u| u.truthy() && u.at("refuse").is_some_and(|r| !matches!(r, Value::Bool(false))))
}

const USAGE_KEYS: [&str; 5] = ["week", "session", "agents", "statusLine", "refuse"];
const USAGE_WINDOWS: [&str; 2] = ["week", "session"];

/// A threshold that refuses and cannot be read would open the window in silence. `only`: what stops THIS agent.
pub fn usage_faults(cfg: &Config, only: Option<&[u16]>) -> Vec<Js> {
    cut_names(cfg.value(), usage_rules(cfg, only))
}

fn usage_rules(cfg: &Config, only: Option<&[u16]>) -> Vec<Js> {
    let Some(u) = cfg.at("usage") else { return Vec::new() };
    let Value::Obj(u) = u else { return vec![text::j("\"usage\" is not an object")] };
    let mut out: Vec<Js> = u.keys().filter(|k| !has_word(&USAGE_KEYS, k)).map(|k| cat!["\"usage\" has ", json::quote(k), ": only ", list_of(&USAGE_KEYS), " are read"]).collect();
    let mut any = false;
    let mut windows = |out: &mut Vec<Js>, at: &[u16], o: &Obj, mine: bool| {
        for k in USAGE_WINDOWS {
            if let Some(v) = o.at(k) {
                if finite(Some(v)).is_some() {
                    any = true;
                } else if mine {
                    out.push(cat![at, " \"", k, "\" must be a number, it is ", held(Some(v))]);
                }
            }
        }
    };
    windows(&mut out, &text::j("\"usage\""), u, true);
    if let Some(agents) = u.at("agents") {
        match agents {
            Value::Obj(agents) => {
                // one off the roster costs nobody: `usage_names` says it
                for (a, o) in agents.iter().filter(|(a, _)| cfg.has_agent(a)) {
                    let mine = only.is_none_or(|x| x == a);
                    let at = cat!["\"usage\" \"agents\" \"", a, "\""];
                    let Value::Obj(o) = o else {
                        if mine {
                            out.push(cat![at, " is not an object"]);
                        }
                        continue;
                    };
                    if mine {
                        out.extend(o.keys().filter(|k| !has_word(&USAGE_WINDOWS, k)).map(|k| cat![at, " has ", json::quote(k), ": only ", list_of(&USAGE_WINDOWS), " are read"]));
                    }
                    windows(&mut out, &at, o, mine);
                }
            }
            _ => out.push(text::j("\"usage\" \"agents\" is not an object")),
        }
    }
    let refuse = u.at("refuse");
    if let Some(v) = refuse {
        if !matches!(v, Value::Bool(_)) {
            out.push(cat!["\"usage\" \"refuse\" must be true or false, it is ", held(Some(v))]);
        }
    }
    let refuses = matches!(refuse, Some(Value::Bool(true)));
    if refuses && !any {
        out.push(text::j("\"usage\" \"refuse\" with no threshold refuses nothing"));
    }
    if any && !matches!(u.at("statusLine"), Some(Value::Bool(true))) && (refuses || json::truthy(cfg.at("reopen"))) {
        out.push(text::j("\"usage\" has thresholds that refuse and no \"statusLine\": true: no session here writes a reading, so they refuse for want of one"));
    }
    out
}

fn usage_names(cfg: &Config) -> Vec<Js> {
    let Some(agents) = object(cfg.at("usage").and_then(|u| u.at("agents"))) else { return Vec::new() };
    agents.keys().filter(|a| !cfg.has_agent(a)).map(|a| cat!["\"usage\" \"agents\" names '", a, "', who is not on this project's roster"]).collect()
}

/// `teamFaults(cfg)`, which throws on a member that cannot be made a string.
pub(crate) fn team_faults(cfg: &Config) -> Result<Vec<Js>, Js> {
    let lists = object(cfg.at("teams")).into_iter().flat_map(|t| t.iter());
    for (_, m) in lists {
        let Value::Arr(m) = m else { continue };
        for a in &m.0 {
            if json::string_of(Some(a)).is_none() {
                let deep = matches!(a, Value::Arr(_));
                return Err(text::j(if deep { "Maximum call stack size exceeded" } else { "Cannot convert object to primitive value" }));
            }
        }
    }
    Ok(config::team_faults(cfg))
}
