//! Who is calling. An agent's identity is its folder, or the variable: so a command typed by ANOTHER agent program at a
//! project's root was taken for the leader, and one started by an agent of ours inherited its name (2027-01-01). The nearest
//! agent program above the caller is asked: if the agent found does not run it, it is NOBODY. No agent program above (a
//! person, a service, a script): nothing is asked.

use crate::config::{self, Config};
use crate::host::declared::{self, Declared};
use crate::host::{self, Host};
use crate::json::{self, Value};
use crate::names::AGENT_VAR;
use crate::text::{self, Js};
use crate::{procs, registry};

#[derive(Debug)]
pub struct Program {
    /// every name a config can give it; the first is the one said
    pub names: Vec<Js>,
    pub pid: Option<u32>,
    /// the variable that told of it, where no process did
    pub mark: Option<&'static str>,
    /// the host whose hooks are read and answered
    pub host: bool,
}

impl Program {
    pub fn name(&self) -> Js {
        self.names.first().cloned().unwrap_or_default()
    }
}

/// The names a process of this base name answers to; empty for one that is no agent program.
pub fn names_of(process: &[u16], declared: &[Declared]) -> Vec<Js> {
    let mut names: Vec<Js> = host::host_program(process).map(text::j).into_iter().collect();
    names.extend(declared.iter().filter(|d| d.is_session(process)).map(|d| d.name.clone()));
    names.extend(declared::KNOWN.iter().filter(|(p, _)| text::eq(process, p)).map(|(_, n)| text::j(n)));
    names
}

/// The nearest agent program at or above `from`, by its `argv[0]`.
pub fn program_from(from: f64, declared: &[Declared]) -> Option<Program> {
    let mut pid = from;
    for _ in 0..32 {
        // NaN ends it too
        if pid.is_nan() || pid <= 1.0 {
            break;
        }
        let line = procs::cmdline(&text::number(pid)).unwrap_or_default();
        let process = declared::argv0_name(&line);
        let names = names_of(&process, declared);
        if !names.is_empty() {
            return Some(Program { names, pid: Some(pid as u32), mark: None, host: host::host_program(&process).is_some() });
        }
        pid = registry::parent(pid);
    }
    None
}

/// The program a sandbox hides left a mark: its commands see no process of its own.
fn marked(declared: &[Declared]) -> Option<Program> {
    let (mark, program) = declared::MARKS.iter().find(|(v, _)| std::env::var_os(v).is_some_and(|x| !x.is_empty()))?;
    let mut names = vec![text::j(program)];
    names.extend(declared.iter().filter(|d| d.is_session(&text::j(program))).map(|d| d.name.clone()));
    Some(Program { names, pid: None, mark: Some(mark), host: false })
}

/// The agent program that ran this command, if one did.
pub fn caller(declared: &[Declared]) -> Option<Program> {
    program_from(f64::from(std::os::unix::process::parent_id()), declared).or_else(|| marked(declared))
}

/// What is said of a running agent from a sandbox: never "not running", which nobody there can know.
pub const HIDDEN: &str = "cannot say from this sandbox";

/// Whether this command sees only the processes of a sandbox of its own: there pid 2 is not the kernel's `kthreadd`.
pub fn blind() -> bool {
    crate::files::read(&text::j("/proc/2/comm")).map_or(true, |c| !c.starts_with(b"kthreadd"))
}

/// `agent` is level 0, whose commands run in its program's sandbox, and this one cannot see who runs.
pub fn hidden(cfg: &Config, agent: Option<&[u16]>) -> bool {
    let foreign = match agent {
        Some(a) => level0(cfg, a).is_some(),
        None => {
            // A rejected caller may still be looking out of the same sandbox.
            let programs = declared_in(cfg);
            !programs.is_empty() && caller(&programs).is_some_and(|p| !p.host)
        }
    };
    foreign && blind()
}

pub fn declared_in(cfg: &Config) -> Vec<Declared> {
    declared::all_of(cfg.value())
}

/// The name of the program `agent` runs: what "program" says of it, when that names a program somebody knows; else the
/// default (a value nobody can read is `toolbox config`'s to say, and costs nobody the bus).
pub fn runs(cfg: &Config, agent: &[u16]) -> Js {
    runs_in(cfg.value(), agent)
}

/// `runs`, of the whole file's value.
pub fn runs_in(cfg: &Value, agent: &[u16]) -> Js {
    let said = cfg.at("program").and_then(Value::obj).and_then(|p| p.get(agent).or_else(|| p.at("*"))).and_then(Value::str);
    said.filter(|s| configured(cfg, s)).cloned().unwrap_or_else(|| text::j(host::DEFAULT_PROGRAM))
}

/// Recognizing an ancestor by process name does not make it a valid config entry.
pub fn configured(cfg: &Value, name: &[u16]) -> bool {
    host::PROGRAMS.iter().any(|p| text::eq(name, p)) || declared::all_of(cfg).iter().any(|d| d.name.as_slice() == name)
}

/// The declared program `agent` runs: it is at level 0.
pub fn level0(cfg: &Config, agent: &[u16]) -> Option<Declared> {
    level0_in(cfg.value(), agent)
}

pub fn level0_in(cfg: &Value, agent: &[u16]) -> Option<Declared> {
    let runs = runs_in(cfg, agent);
    declared::all_of(cfg).into_iter().find(|d| d.name == runs)
}

/// The line of the config that would make `program` the agent's own.
fn line_to_add(agent: &[u16], program: &[u16], whole_entry: bool) -> Js {
    let (a, p) = (json::quote(agent), json::quote(program));
    let named = cat!["\"program\": {", a, ": ", p, "}"];
    if !whole_entry {
        return named;
    }
    cat!["\"programs\": {", p, ": {\"process\": ", p, ", \"start\": [", p, "], \"instructions\": \"AGENTS.md\"}}, ", named]
}

/// Why this command is not `agent`'s, when the program that ran it is not the one that agent runs.
fn refused(cfg: &Config, agent: &[u16], caller: &Program, declared: &[Declared]) -> Option<Js> {
    let runs = runs(cfg, agent);
    if caller.names.contains(&runs) {
        return None;
    }
    let program = caller.name();
    let how = match (caller.mark, caller.pid) {
        (Some(mark), _) => cat!["by ", mark, " in its environment"],
        (None, pid) => cat!["process ", pid.unwrap_or_default(), " above this command"],
    };
    let by = if config::declared_agent().is_some_and(|d| d == agent) { cat!["by ", AGENT_VAR] } else { text::j("by its folder") };
    let known = caller.host || declared.iter().any(|d| d.name == program);
    let line = line_to_add(agent, &program, !known);
    // another agent of the same folder may be the one that runs it
    let folder = |a: &[u16]| cfg.dir_of(a).map(|d| config::resolve(&[d]));
    let twin = cfg.agent_names().into_iter().find(|a| a.as_slice() != agent && folder(a) == folder(agent) && caller.names.contains(&self::runs(cfg, a)));
    let other = match twin {
        Some(twin) => cat![" Here '", config::name_said(twin), "' runs ", program, ": set ", AGENT_VAR, "=", config::name_said(twin), "."],
        None => cat![" If it is another agent, it needs a folder of its own, or ", AGENT_VAR, "=<its name>."],
    };
    Some(cat![
        "this command was run by ", program, " (", how, "), and was taken for '", config::name_said(agent), "' (", by, "), which runs ", runs,
        ": it is nobody on this bus. If ", program, " is that agent's program, add to .comm/config.json: ", line, ".", other,
    ])
}

/// Why whoever calls is not `agent`: None when it is, or when no agent program called.
pub fn refusal(cfg: &Config, agent: &[u16]) -> Option<Js> {
    let declared = declared_in(cfg);
    refused(cfg, agent, &caller(&declared)?, &declared)
}

/// What a hook does not serve `agent` for: (why, whether the host whose answers we can write is the one that called).
pub fn hook_refusal(cfg: &Config, agent: &[u16]) -> Option<(Js, bool)> {
    let declared = declared_in(cfg);
    let caller = caller(&declared)?;
    if let Some(why) = refused(cfg, agent, &caller, &declared) {
        return Some((why, caller.host));
    }
    if caller.host {
        return None;
    }
    let program = level0(cfg, agent)?.name;
    Some((cat!["'", config::name_said(agent), "' runs ", program, ", level 0: no hook of the bus serves it, and its mail waits to be read by `inbox`, typed by the agent itself"], false))
}
