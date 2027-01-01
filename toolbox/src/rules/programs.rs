//! `"programs"`: the programs a project declares with no code, checked key by key (host/declared.rs).

use super::*;
use crate::host::declared::{self, ENTRY_KEYS, OTHER_WIDENS};
use crate::paths;

/// The agents that run the program of this name.
fn runners<'a>(cfg: &'a Config, name: &[u16]) -> Vec<&'a Js> {
    cfg.agent_names().into_iter().filter(|a| caller::runs(cfg, a) == name).collect()
}

const SHAPE: &str = "{\"<name>\": {\"process\": \"<name of its process>\", \"start\": [\"<word>\", ...], \"instructions\": \"<file>\"}}";

/// `only`: a bad entry costs the agents that run it.
pub fn faults(cfg: &Config, only: Option<&[u16]>) -> Vec<Js> {
    let Some(p) = cfg.at(declared::CONFIG_KEY) else { return Vec::new() };
    let Value::Obj(p) = p else { return vec![cat!["\"programs\" is ", held(Some(p)), ", not ", SHAPE, ": no program is declared"]] };
    let mut out = Vec::new();
    let mut processes: Vec<(&Js, &Js)> = Vec::new();
    for (name, entry) in p.iter() {
        let at = cat!["\"programs\" ", json::quote(name)];
        if host::host_program(name).is_some() {
            out.push(cat![at, ": a name that is a host's already, so this entry is not read: give it another name"]);
            continue;
        }
        if only.is_some_and(|o| !runners(cfg, name).iter().any(|a| a.as_slice() == o)) {
            continue;
        }
        let Value::Obj(entry) = entry else {
            out.push(cat![at, " is ", kind(Some(entry)), ", not {\"process\", \"start\", \"instructions\"}"]);
            continue;
        };
        let extra: Vec<&Js> = entry.keys().filter(|k| !has_word(&ENTRY_KEYS, k)).collect();
        if !extra.is_empty() {
            out.push(cat![at, " has ", quoted_list(&extra), ": only \"process\", \"start\" and \"instructions\" are read"]);
        }
        match entry.at("process").and_then(Value::str) {
            None => out.push(cat![at, " \"process\" must be the bare name of its process, it is ", held(entry.at("process")), ": no session of it can be seen"]),
            Some(process) => match declared::process_fault(process) {
                Some(why) => out.push(cat![at, " \"process\" ", held(entry.at("process")), " ", why, ": no session of it can be seen"]),
                None => match processes.iter().find(|(_, p)| *p == process) {
                    Some((other, _)) => out.push(cat![at, " \"process\" is the one of ", json::quote(other), " already: one process cannot be two programs"]),
                    None => processes.push((name, process)),
                },
            },
        }
        start_faults(&at, entry.at("start"), &mut out);
        match entry.at("instructions").and_then(Value::str).filter(|f| !f.is_empty()) {
            None => out.push(cat![at, " \"instructions\" must name its instructions file, it is ", held(entry.at("instructions"))]),
            Some(file) if !inside_folder(file) => out.push(cat![at, " \"instructions\" ", held(entry.at("instructions")), " is not a file inside the agent's folder: write it from that folder, with no \"..\""]),
            Some(_) => {}
        }
    }
    out
}

/// By its words alone: a path from the agent's folder that does not leave it.
fn inside_folder(file: &[u16]) -> bool {
    let plain = paths::normalize(file);
    !paths::is_absolute(&plain) && !text::eq(&plain, ".") && !text::eq(&plain, "..") && !text::starts_with(&plain, "../")
}

/// What `"launch"` refuses in `"args"`, refused of `"start"`: and the other programs' own words that widen rights.
fn start_faults(at: &[u16], start: Option<&Value>, out: &mut Vec<Js>) {
    let list: Option<Vec<&Js>> = match start {
        Some(Value::Arr(a)) if !a.0.is_empty() => a.0.iter().map(|x| x.str().filter(|s| !s.is_empty())).collect(),
        _ => None,
    };
    let Some(words) = list else {
        out.push(cat![at, " \"start\" must be a list of non-empty strings, the words that start it; it is ", held(start)]);
        return;
    };
    // the option, never its value
    let named = |of: &[&str]| {
        let found: Vec<&[u16]> = words.iter().map(|x| text::split(x, '=').next().unwrap_or_default()).filter(|x| has_word(of, x)).collect();
        text::join(&found, ", ")
    };
    let own = named(&host::OWN_ARGS);
    if !own.is_empty() {
        out.push(cat![at, " \"start\" holds ", own, " — REFUSING: the model and the effort are chosen for each TASK, on the command line, and a launch is interactive."]);
    }
    let widens = [named(&host::WIDENS), named(OTHER_WIDENS)].into_iter().filter(|w| !w.is_empty()).collect::<Vec<_>>();
    if !widens.is_empty() {
        out.push(cat![at, " \"start\" holds ", text::join(&widens, ", "), " — REFUSING: a launcher an agent can run never widens permissions. They are set where the owner sets them."]);
    }
}

/// Only said: an entry no agent runs.
pub fn unread(cfg: &Config) -> Vec<Js> {
    let Some(p) = object(cfg.at(declared::CONFIG_KEY)) else { return Vec::new() };
    p.keys()
        .filter(|name| host::host_program(name).is_none() && runners(cfg, name).is_empty())
        .map(|name| cat!["\"programs\" ", json::quote(name), ": no agent runs it, so nothing comes of it (name it in \"program\")"])
        .collect()
}
