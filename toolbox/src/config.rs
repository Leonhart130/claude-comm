//! `.comm/config.json`: where the bus is, who is who (`findRoot`, `loadConfig`, `whoami`), the teams and who waits on whom.

use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, mail, paths, Fail};

/// `process.cwd()`, None when the folder is gone.
pub fn cwd() -> Option<Js> {
    std::env::current_dir().ok().map(|p| files::name(p.as_os_str()))
}

/// What is true of every call that needs the folder when it was removed under the session: Node's own words. Never "no bus
/// here", which followed would make a second one, and never "/" in the folder's place.
pub const GONE: &str = "ENOENT: process.cwd failed with error no such file or directory, the current working directory was likely removed without changing the working directory, uv_cwd";

/// `path.resolve(p...)` from this process's folder, which is asked only when no part is absolute, as Node does. Err(GONE)
/// when it is asked and was removed.
pub fn resolve(parts: &[&[u16]]) -> Result<Js, Fail> {
    if parts.iter().any(|p| paths::is_absolute(p)) {
        return Ok(paths::resolve(&[], parts));
    }
    let here = cwd().ok_or_else(|| Fail::said(GONE))?;
    Ok(paths::resolve(&here, parts))
}

/// `resolve` for a caller with nothing to answer in its place: one of its parts is absolute, so nothing is asked of the
/// folder. Where none is and the folder is gone, the parts stay relative, and what opens them fails: never from "/".
pub fn placed(parts: &[&[u16]]) -> Js {
    resolve(parts).unwrap_or_else(|_| paths::join(parts))
}

pub fn comm_path(root: &[u16], parts: &[&str]) -> Js {
    let mut all = vec![root.to_vec(), text::j(".comm")];
    all.extend(parts.iter().map(|p| text::j(p)));
    let all: Vec<&[u16]> = all.iter().map(Vec::as_slice).collect();
    paths::join(&all)
}

/// Up from `start` to the folder holding `.comm/config.json`.
pub fn find_root(start: &[u16]) -> Option<Js> {
    // a caller whose folder may be gone has resolved `start` itself and said so
    let mut dir = resolve(&[start]).ok()?;
    loop {
        if files::exists(&comm_path(&dir, &["config.json"])) {
            return Some(dir);
        }
        let up = paths::dirname(&dir);
        if up == dir {
            return None;
        }
        dir = up;
    }
}

/// The names every JavaScript object answers to, with the `length` of what it answers with.
pub fn inherited(name: &[u16]) -> Option<(Option<u32>, &'static str)> {
    const NAMES: &[(&str, Option<u32>)] = &[
        ("constructor", Some(1)), ("__defineGetter__", Some(2)), ("__defineSetter__", Some(2)), ("hasOwnProperty", Some(1)),
        ("__lookupGetter__", Some(1)), ("__lookupSetter__", Some(1)), ("isPrototypeOf", Some(1)), ("propertyIsEnumerable", Some(1)),
        ("toString", Some(0)), ("valueOf", Some(0)), ("__proto__", None), ("toLocaleString", Some(0)),
    ];
    NAMES.iter().find(|(n, _)| text::eq(name, n)).map(|&(n, len)| (len, n))
}

#[derive(Debug)]
pub struct Config {
    value: Value,
    none: Obj,
}

impl Config {
    /// The object itself.
    pub fn value(&self) -> &Value {
        &self.value
    }
    /// A config given as a value, for the judge's probe and for `boot`, which looks at a watch's file as it is: no check.
    pub fn of(value: Value) -> Config {
        Config { value, none: Obj::new() }
    }
    /// The whole file's object.
    pub fn at(&self, k: &str) -> Option<&Value> {
        self.value.at(k)
    }
    /// `agents`: name to folder, every folder a string.
    pub fn agents(&self) -> &Obj {
        self.value.at("agents").and_then(Value::obj).unwrap_or(&self.none)
    }
    pub fn has_agent(&self, name: &[u16]) -> bool {
        self.agents().has(name)
    }
    /// An agent's own folder.
    pub fn dir_of(&self, name: &[u16]) -> Option<&Js> {
        self.agents().get(name).and_then(Value::str)
    }
    /// `cfg.leader`, whatever the file holds there.
    pub fn leader(&self) -> Option<&Value> {
        self.value.at("leader")
    }
    /// `name === cfg.leader`, `None` being `null`.
    pub fn is_leader(&self, name: Option<&[u16]>) -> bool {
        match (name, self.leader()) {
            (Some(n), Some(Value::Str(l))) => l == n,
            (None, Some(Value::Null)) => true,
            _ => false,
        }
    }
    /// `String(cfg.leader)`
    pub fn leader_text(&self) -> Js {
        json::string_of(self.leader()).unwrap_or_else(|| text::j("[object Object]"))
    }
    pub fn agent_names(&self) -> Vec<&Js> {
        self.agents().keys().collect()
    }
}

/// The folder a config's `agents` may not be read from: one sentence naming the file and why.
pub fn load(root: &[u16]) -> Result<Config, Fail> {
    load_file(&comm_path(root, &["config.json"]))
}

pub fn load_file(f: &[u16]) -> Result<Config, Fail> {
    let cannot = |why: &[u16], code: &str| {
        Fail::coded(cat![f, " cannot be used: ", mail::sanitize(why)], code)
    };
    let bytes = files::read(f).map_err(|e| cannot(&e.msg, e.code.as_deref().unwrap_or("ESHAPE")))?;
    // V8's words quote a piece of the file, maybe a secret: ours say the place, and no byte of it
    let value = json::parse_or_where(&bytes).map_err(|at| cannot(&cat!["it is not valid JSON at line ", at.line, " column ", at.column], "EPARSE"))?;
    let Some(agents) = value.at("agents").and_then(Value::obj) else { return Err(cannot(&text::j("it has no \"agents\" object"), "ESHAPE")) };
    if let Some((bad, _)) = agents.iter().find(|(_, v)| v.str().is_none()) {
        return Err(cannot(&cat!["in \"agents\", the folder of '", name_said(bad), "' is not a string"], "ESHAPE"));
    }
    Ok(Config { value, none: Obj::new() })
}

/// A config's NAME, said: maybe a pasted NAME=<token>.
pub fn name_said(x: &[u16]) -> Js {
    let cut = match x.iter().position(|&c| c == u16::from(b'=')) {
        Some(i) if i + 1 < x.len() => cat![x.get(..=i).unwrap_or_default(), "…"],
        _ => x.to_vec(),
    };
    text::replace_runs(&cut, |c| c <= 0x1f || (0x7f..=0x9f).contains(&c) || c == 0x2028 || c == 0x2029, " ")
}

/// What the session declares itself to be.
pub fn declared_agent() -> Option<Js> {
    let d = std::env::var_os(crate::names::AGENT_VAR)?;
    let d = text::trim(&files::name(&d));
    (!d.is_empty()).then_some(d)
}

/// A declared name wins, inside its own project only; else the folder, against the config's paths. `declared` is a parameter:
/// `who` resolves OTHER processes.
pub fn whoami(root: &[u16], cfg: &Config, cwd: &[u16], declared: Option<&[u16]>) -> Option<Js> {
    if let Some(d) = declared {
        if !cfg.has_agent(d) {
            return None;
        }
        let home = find_root(cwd)?;
        return (resolve(&[&home]).ok()? == resolve(&[root]).ok()?).then(|| d.to_vec());
    }
    let abs = resolve(&[cwd]).ok()?;
    let base = resolve(&[root]).ok()?;
    let mut entries: Vec<(&Js, Js)> = cfg
        .agents()
        .iter()
        .map(|(id, p)| {
            let p = p.str().filter(|p| !p.is_empty()).cloned().unwrap_or_else(|| text::j("."));
            (id, paths::resolve(&base, &[&p]))
        })
        .collect();
    // stable: two agents on one folder keep the file's order
    entries.sort_by_key(|(_, dir)| std::cmp::Reverse(dir.len()));
    entries.into_iter().find_map(|(id, dir)| {
        // an agent AT the root owns the root itself only
        let mine = if dir == base { abs == base } else { abs == dir || abs.starts_with(&cat![dir, "/"]) };
        mine.then(|| id.clone())
    })
}

// ── teams: declared in the config, a link only where declared; one fault and it is no team ─────────────────────────────

pub fn team_faults(cfg: &Config) -> Vec<Js> {
    let mut out = Vec::new();
    let Some(t) = cfg.at("teams") else { return out };
    let Value::Obj(t) = t else { return vec![text::j("\"teams\" is not an object")] };
    let said = |v: &Value| name_said(&json::string_of(Some(v)).unwrap_or_else(|| text::j("[object Object]")));
    for (h, m) in t.iter() {
        let leads = cfg.is_leader(Some(h));
        if !cfg.has_agent(h) || leads {
            let why = if leads { "the leader already writes to everyone" } else { "not on the roster" };
            out.push(cat!["'", name_said(h), "' cannot lead a team: ", why]);
        }
        let list = match m {
            Value::Arr(a) if !a.0.is_empty() => &a.0,
            _ => {
                out.push(cat!["the team of '", name_said(h), "' is not a list of agents"]);
                continue;
            }
        };
        for a in list {
            let fine = a.str().is_some_and(|a| cfg.has_agent(a) && !cfg.is_leader(Some(a)) && a != h);
            if !fine {
                out.push(cat!["'", said(a), "' cannot be in the team of '", name_said(h), "'"]);
            }
        }
    }
    out
}

pub fn teams(cfg: &Config) -> Option<&Obj> {
    match cfg.at("teams") {
        Some(Value::Obj(t)) if team_faults(cfg).is_empty() => Some(t),
        _ => None,
    }
}

fn includes(list: &Value, a: &[u16]) -> bool {
    matches!(list, Value::Arr(m) if m.0.iter().any(|v| v.str().is_some_and(|s| s == a)))
}

pub fn heads_of(cfg: &Config, a: &[u16]) -> Vec<Js> {
    teams(cfg).map_or_else(Vec::new, |t| t.iter().filter(|(_, m)| includes(m, a)).map(|(h, _)| h.clone()).collect())
}

pub fn leads(cfg: &Config, h: &[u16], a: &[u16]) -> bool {
    teams(cfg).and_then(|t| t.get(h)).is_some_and(|m| includes(m, a))
}

/// A chief and its expert, two chiefs, two experts of one team.
pub fn linked(cfg: &Config, a: &[u16], b: &[u16]) -> bool {
    let Some(t) = teams(cfg) else { return false };
    leads(cfg, a, b) || leads(cfg, b, a) || (t.has(a) && t.has(b)) || heads_of(cfg, a).iter().any(|h| t.get(h).is_some_and(|m| includes(m, b)))
}

/// `.comm/asked/<agent>`
pub fn asked(root: &[u16], a: &[u16]) -> Js {
    paths::join(&[root, &text::j(".comm"), &text::j("asked"), a])
}

/// Who waits on this agent's work: its leader or a chief of it, not yet answered by a `done`.
pub fn askers_of(root: &[u16], cfg: &Config, a: &[u16]) -> Vec<Js> {
    let n = files::list(&asked(root, a)).unwrap_or_default();
    n.into_iter().filter(|f| cfg.is_leader(Some(f)) || leads(cfg, f, a)).collect()
}

/// `send @asker`: the one who waits, else its only chief, else the leader. None when several wait, or when there is no one.
pub fn asker_of(root: &[u16], cfg: &Config, a: &[u16]) -> Option<Js> {
    let w = askers_of(root, cfg, a);
    if w.len() > 1 {
        return None;
    }
    if let Some(first) = w.into_iter().next().filter(|f| !f.is_empty()) {
        return Some(first);
    }
    let h = heads_of(cfg, a);
    if let [only] = h.as_slice() {
        return Some(only.clone());
    }
    cfg.leader().filter(|l| l.truthy()).map(|_| cfg.leader_text())
}

// ── install (P7b) ───────────────────────────────────────────────────────────────────────────────────────────────────
impl Config {
    /// The installer's: the value it read, no check. `into_value` gives it back.
    pub fn held(value: Value) -> Config {
        Config { value, none: Obj::new() }
    }
    pub fn into_value(self) -> Value {
        self.value
    }
}
