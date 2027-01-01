//! `toolbox hook <event> <the agent's hook stub>`: what the generated stub does (the text `STUB` of install.mjs, the
//! specification until the switch), in one process. The bus is a function call; `wake` and `relay --reap` are still started.
//! What runs at every turn end and every tool call of every agent: it never breaks a session, never loses a letter, never
//! shows one twice, never says a false sentence. Every path exits 0.

use crate::comm::{self, Answer};
use crate::host::{self, Field, Host};
use crate::json::{self, Obj, Value};
use crate::js::{self, number};
use crate::registry::{self, Entry};
use crate::relay_due::{self, Ask};
use crate::text::{self, Js};
use crate::{config, files, ours, paths, procs, start, time, usage, Out};
use std::collections::HashSet;
use std::io::Read;
use std::os::unix::fs::MetadataExt;
use std::time::Duration;

/// What `wake` is given.
const WAKE_LIMIT: Duration = Duration::from_secs(10);

/// Who the stub is and where its bus is: its own place, never the session's folder, never an argument that names it.
pub struct Here {
    pub agent_root: Js,
    pub project_root: Js,
    /// `<project>/.comm/bin`
    pub bin: Js,
}

impl Here {
    /// From the stub's path, as Node takes its main module: made absolute, then links followed. Err: there is no such file.
    fn of(stub: &[u16]) -> std::io::Result<Option<Here>> {
        let real = std::fs::canonicalize(files::os(&config::resolve(&[stub])))?;
        let dir = paths::dirname(&files::name(real.as_os_str()));
        let agent_root = paths::dirname(&dir);
        let mut at = dir;
        loop {
            if files::exists(&config::comm_path(&at, &["bin", "comm.mjs"])) {
                return Ok(Some(Here { agent_root, bin: config::comm_path(&at, &["bin"]), project_root: at }));
            }
            let up = paths::dirname(&at);
            if up == at {
                return Ok(None);
            }
            at = up;
        }
    }

    pub fn tool(&self, name: &str) -> Js {
        paths::join(&[&self.bin, &text::j(name)])
    }

    /// Whether the stub could import this module of the bus: the file is there, and the one it imports itself.
    pub fn module(&self, name: &str) -> bool {
        let is_file = |n: &str| files::stat(&self.tool(n)).is_ok_and(|m| m.is_file());
        is_file(name) && is_file("session-registry.mjs")
    }

    pub fn config(&self) -> Option<Vec<u8>> {
        files::read(&config::comm_path(&self.project_root, &["config.json"])).ok()
    }

    /// `ownsSession`: the session a hook records is one running inside its project, never its caller's from elsewhere.
    pub fn owns(&self, pid: f64) -> bool {
        procs::cwd(&text::number(pid)).is_some_and(|cwd| cwd == self.project_root || cwd.starts_with(&cat![self.project_root, "/"]))
    }

    /// The arguments the bus is given after `comm`.
    pub fn bus_args(&self, event: &[Js], notices: &[Js]) -> Vec<Js> {
        let mut args = vec![text::j("hook")];
        args.extend_from_slice(event);
        args.extend([text::j("--agent-root"), self.agent_root.clone()]);
        for n in notices {
            args.extend([text::j("--notice"), n.clone()]);
        }
        args
    }
}

/// What stdin held; None: it could not be read.
fn stdin() -> Option<Vec<u8>> {
    let mut raw = Vec::new();
    std::io::stdin().read_to_end(&mut raw).is_ok().then_some(raw)
}

pub fn say(line: &[u16]) {
    let mut out = Out::default();
    out.write(line);
    out.flush();
}

/// A line on stderr, said at once.
pub fn complain(line: &[u16]) {
    let mut out = Out::default();
    out.error(line);
    out.flush();
}

/// `toolbox hook <event> <stub> [...]`: the exit code.
pub fn run(args: &[Js]) -> i32 {
    let (Some(event), Some(stub)) = (args.first(), args.get(1)) else {
        complain(&text::j("usage: toolbox hook <stop|session-start|post-tool|statusline> <the agent's hook stub>"));
        return 1;
    };
    // `process.argv.slice(2)`
    let mut words = vec![event.clone()];
    words.extend(args.iter().skip(2).cloned());
    let here = match Here::of(stub) {
        Ok(Some(here)) => here,
        // a missing bus never breaks a session
        Ok(None) => return 0,
        // Node cannot find its module either: it says so and exits 1, which blocks nothing
        Err(_) => {
            complain(&cat!["toolbox: no hook stub at ", stub]);
            return 1;
        }
    };
    if let Some((why, host_called)) = gate(&here) {
        nobody(event, &why, host_called);
        return 0;
    }
    if text::eq(event, "statusline") {
        statusline(&here);
    } else if text::eq(event, "post-tool") {
        post_tool(&here);
    } else if text::eq(event, "session-start") {
        start::session_start(&here, &words, stdin());
    } else {
        stop(&here, &words, stdin(), text::eq(event, "stop"));
    }
    0
}

/// A hook another program ran is nobody's: why, and whether the host whose answers we write is the one that ran it.
fn gate(here: &Here) -> Option<(Js, bool)> {
    let cfg = config::load(&here.project_root).ok()?;
    let me = config::whoami(&here.project_root, &cfg, &here.agent_root, config::declared_agent().as_deref())?;
    crate::caller::hook_refusal(&cfg, &me)
}

/// Nothing is delivered, recorded or rung. Said where it costs no turn: to the model at a session's start, else on stderr;
/// nothing at every tool call.
fn nobody(event: &[u16], why: &[u16], host_called: bool) {
    let said = cat![crate::names::TAG, " FROM THE BUS: ", why];
    if text::eq(event, "session-start") && host_called {
        let raw = stdin().unwrap_or_default();
        let host = json::parse(&raw).as_ref().map_or_else(host::first, host::caller);
        say(&Answer::Tell(said).written(host).unwrap_or_default());
    } else if text::eq(event, "session-start") || text::eq(event, "stop") {
        complain(&said);
    }
}

fn statusline(here: &Here) {
    let Some(raw) = stdin() else { return };
    if !here.module("usage.mjs") {
        return;
    }
    if let Ok(line) = usage::statusline(&raw, time::now_ms(), Some(&here.project_root)) {
        say(&line);
    }
}

/// `/"at"\s*:/`
fn has_at_key(conf: &[u16]) -> bool {
    let key = text::j("\"at\"");
    conf.windows(key.len()).enumerate().filter(|(_, w)| *w == key.as_slice()).any(|(i, _)| { // no panic: the key has four units
        conf.get(i + key.len()..).unwrap_or_default().iter().find(|&&c| !text::is_space(c)) == Some(&u16::from(b':'))
    })
}

/// Which relay reading: the hold at a turn's end, or the advice after a tool.
#[derive(Clone, Copy)]
enum Reading {
    Due,
    Notice,
}

/// The relay threshold's word, if the project declares one: `due`'s reason or `notice`'s text. Silent on every error.
fn relay_word(here: &Here, host: &dyn Host, payload: &Value, which: Reading) -> Option<Js> {
    let conf = here.config()?;
    if !has_at_key(&text::from_bytes(&conf)) || !here.module("relay-due.mjs") {
        return None;
    }
    let cfg = json::parse(&conf)?;
    let agent = relay_due::agent_of(&here.project_root, Some(&cfg), &here.agent_root).ok()??;
    if agent.is_empty() {
        return None;
    }
    let relay_bin = here.tool("relay.mjs");
    let ask = Ask { host, root: &here.project_root, cfg: Some(&cfg), agent: &agent, payload: Some(payload), relay_bin: &relay_bin, mark: true, now: time::now_ms() };
    let (answer, yes, word) = match which {
        Reading::Due => (relay_due::due(&ask), "hold", "reason"),
        Reading::Notice => (relay_due::notice(&ask), "say", "text"),
    };
    let answer = answer.ok()?;
    if !json::truthy(answer.at(yes)) {
        return None;
    }
    answer.at(word).and_then(Value::str).cloned()
}

// ── the turn's end ──────────────────────────────────────────────────────────────────────────────────────────────────

/// The turn's end: the bus's answer, else the relay's hold; then the registry, the doorbell, and the relay left alone.
fn stop(here: &Here, words: &[Js], raw: Option<Vec<u8>>, is_stop: bool) {
    // `stopRaw || "{}"`: nothing read is an empty object
    let bytes = raw.clone().unwrap_or_default();
    let payload = if bytes.is_empty() { Some(Value::Obj(Obj::new())) } else { json::parse(&bytes) };
    let host = payload.as_ref().map_or_else(host::first, host::caller);
    let mut said = Js::new();
    if is_stop {
        if let Ok((answer, caller)) = comm::hook_deliver(Some(&bytes), &here.bus_args(words, &[]), false) {
            said = answer.written(caller).unwrap_or_default();
        }
    }
    // mail first, always: a turn end is held for a relay only when the bus said nothing
    if is_stop && text::trim(&said).is_empty() {
        if let Some(reason) = payload.as_ref().and_then(|p| relay_word(here, host, p, Reading::Due)) {
            said = Answer::Hold(reason).written(host).unwrap_or_default();
        }
    }
    if !said.is_empty() {
        say(&said);
    }
    if let Some(p) = &payload {
        refresh(here, host, p);
    }
    doorbell(here);
    reap(here);
}

/// The second witness of the registry: the turn's end is handed the live transcript.
fn refresh(here: &Here, host: &dyn Host, payload: &Value) {
    if !files::exists(&here.tool("session-registry.mjs")) {
        return;
    }
    let Some(transcript) = payload.at(host.field(Field::Transcript)).and_then(Value::str).filter(|t| !t.is_empty()) else { return };
    let who = registry::own_session();
    if !here.owns(who) {
        return;
    }
    let entry = Entry { pid: who, transcript: Some(Value::Str(transcript.clone())), agent: None, source: Some(Value::Str(text::j("stop"))) };
    let Ok(r) = registry::refresh(entry) else { return };
    if !json::truthy(r.at("ok")) && !json::truthy(r.at("unchanged")) {
        let why = r.at("why").and_then(Value::str).cloned().unwrap_or_default();
        complain(&cat![bus_name!(), ": could not refresh the session registry (", why, ")."]);
    }
}

/// THE DOORBELL: mail that waits for somebody starts `wake`.
fn doorbell(here: &Here) {
    let inbox = config::comm_path(&here.project_root, &["inbox"]);
    let Ok(agents) = files::list(&inbox) else { return };
    // a folder that cannot be listed counts as waiting; gone, or a file: no folder
    let waiting = agents.iter().any(|a| match files::list(&paths::join(&[&inbox, a])) {
        Ok(names) => names.iter().any(|f| text::ends_with(f, ".json")),
        Err(e) => !matches!(e.code.as_deref(), Some("ENOENT" | "ENOTDIR")),
    });
    let wake = here.tool("wake.mjs");
    if waiting && files::exists(&wake) {
        ours::quiet(&wake, &[&text::j("--root"), &here.project_root], WAKE_LIMIT);
    }
}

/// A RELAY WHOSE WATCHER IS GONE is told by `relay.mjs --reap`, which checks it all again under a lock.
fn reap(here: &Here) {
    let folder = config::comm_path(&here.project_root, &["relay"]);
    let cfg = here.config().and_then(|b| json::parse(&b));
    let roster = cfg.as_ref().and_then(|c| c.at("agents"));
    let Ok(names) = files::list(&folder) else { return };
    let mut orphan = false;
    for name in &names {
        let Some(agent) = name.strip_suffix(text::j(".json").as_slice()) else { continue };
        if text::ends_with(name, ".due.json") || !js::has_own(roster, agent) {
            continue;
        }
        let path = paths::join(&[&folder, name]);
        let Some(r) = registry::read_json(&path).filter(Value::truthy) else { continue };
        if !matches!(r.at("relayed"), None | Some(Value::Null)) || json::truthy(r.at("ended_at")) {
            continue;
        }
        // an `armed_at` JavaScript cannot make a text of ends the whole look
        let Ok(armed) = js::shown(r.at("armed_at")) else { return };
        if !time::date_parse(&armed).is_some_and(|at| time::now_ms() - at > 30_000.0) {
            continue;
        }
        let line = js::shown(r.at("relay_pid")).ok().and_then(|pid| files::read_text(&cat!["/proc/", pid, "/cmdline"]).ok()).unwrap_or_default();
        if !(js::includes(&line, &text::j("--after-turn")) && js::includes(&line, &path)) {
            orphan = true;
            break;
        }
    }
    let relay = here.tool("relay.mjs");
    if orphan && files::exists(&relay) {
        ours::detached(&relay, &[&text::j("--reap"), &here.project_root]);
    }
}

// ── after a tool ────────────────────────────────────────────────────────────────────────────────────────────────────

/// After a tool call: the usage note and the relay's advice for the session's own calls, then the ring for a send.
fn post_tool(here: &Here) {
    let raw = stdin().unwrap_or_default();
    let payload = json::parse(&raw);
    let host = payload.as_ref().map_or_else(host::first, host::caller);
    // a sub-agent's call carries no note, and a payload that is no object cannot say whose it is
    let main = payload.as_ref().filter(|p| matches!(p, Value::Obj(_))).filter(|p| !p.at(host.field(Field::SubAgent)).and_then(Value::str).is_some_and(|a| !a.is_empty()));
    let mut used = Js::new();
    let mut soon = Js::new();
    if let Some(p) = main {
        // USAGE FIRST: its message to the leader is what the ring below then rings
        if here.module("usage.mjs") && here.config().is_some_and(|c| js::includes(&text::from_bytes(&c), &text::j("\"usage\""))) {
            let bus = here.tool("comm.mjs");
            used = usage::check(host, &here.project_root, &here.agent_root, Some(&bus), time::now_ms()).unwrap_or_default();
        }
        soon = relay_word(here, host, p, Reading::Notice).unwrap_or_default();
    }
    ring(here);
    if !used.is_empty() || !soon.is_empty() {
        let notes: Vec<Js> = [used, soon].into_iter().filter(|n| !n.is_empty()).collect();
        let event = payload.as_ref().and_then(|p| p.at(host.field(Field::EventName)));
        if let Some(written) = host.advise(event, &text::join(&notes, "\n\n")) {
            say(&written);
        }
    }
}

/// Who the ring must leave alone, and whether that is known: the session's own inbox is neither rung for nor recorded.
fn own_inbox(here: &Here) -> (Option<Js>, bool) {
    let Some(cfg) = here.config().and_then(|b| json::parse(&b)) else { return (None, false) };
    let declared = std::env::var_os(crate::names::AGENT_VAR).map(|v| files::name(&v)).unwrap_or_default();
    let declared = text::trim(&declared);
    if !here.module("relay-due.mjs") {
        return (None, false);
    }
    let Ok(own) = relay_due::agent_of(&here.project_root, Some(&cfg), &here.agent_root) else { return (None, false) };
    // `cfg.agents` of a `null` throws
    let known = own.is_some() || !declared.is_empty() && !matches!(cfg, Value::Null) && !js::has_own(cfg.at("agents"), &declared);
    (own, known)
}

/// AFTER A SEND, RING: a message nobody has looked at starts `wake`. No clock decides it but for the first look.
fn ring(here: &Here) {
    let wake = here.tool("wake.mjs");
    let inbox = config::comm_path(&here.project_root, &["inbox"]);
    let mark = config::comm_path(&here.project_root, &["wake", "looked"]);
    let Ok(agents) = files::list(&inbox) else { return };
    let mut waiting: Vec<Js> = Vec::new();
    for a in &agents {
        if let Ok(names) = files::list(&paths::join(&[&inbox, a])) {
            waiting.extend(names.iter().filter(|f| text::ends_with(f, ".json")).map(|f| cat![a, "/", f]));
        }
    }
    let mut seen: Option<HashSet<Js>> = None;
    let mut first = false;
    match files::read(&mark) {
        Ok(bytes) => {
            if let Some(Value::Arr(a)) = json::parse(&bytes) {
                seen = Some(a.0.iter().filter_map(|v| v.str().cloned()).collect());
            }
        }
        Err(e) => first = e.code.as_deref() == Some("ENOENT"),
    }
    let young = |n: &Js| {
        files::stat(&paths::join(&[&inbox, n])).is_ok_and(|m| time::mtime_ms(m.mtime(), m.mtime_nsec()) >= time::now_ms() - 5000.0)
    };
    let was_seen = |n: &Js| seen.as_ref().is_some_and(|s| s.contains(n));
    let mut fresh: Vec<&Js> = waiting.iter().filter(|n| if first { young(n) } else { !was_seen(n) }).collect();
    let (own, known) = if !fresh.is_empty() || first && !waiting.is_empty() { own_inbox(here) } else { (None, true) };
    let mine = |n: &Js| own.as_ref().is_some_and(|o| n.starts_with(&cat![o, "/"]));
    fresh.retain(|n| !mine(n));
    let ring = !fresh.is_empty();
    // a wake that did not answer is not asked again for a minute about the same names
    let tried = config::comm_path(&here.project_root, &["wake", "tried"]);
    let mut looked = !ring;
    if ring && files::exists(&wake) {
        let mut before = registry::read_json(&tried).filter(Value::truthy).map_or_else(Obj::new, json::spread);
        let now = time::now_ms();
        let held = |v: Option<&Value>| {
            let age = now - number(v);
            age >= 0.0 && age < 60_000.0
        };
        if !fresh.iter().all(|n| held(before.get(n))) {
            let names: Vec<Js> = before.keys().filter(|n| held(before.get(n))).cloned().collect();
            let mut keep: Vec<(Js, Value)> = Vec::new();
            for n in names {
                if let Some(slot) = before.get_mut(&n) {
                    keep.push((n, std::mem::replace(slot, Value::Null)));
                }
            }
            keep.extend(fresh.iter().map(|n| ((*n).clone(), Value::Num(now))));
            let kept = write_beside(&tried, &Value::Obj(Obj::from_pairs(keep)));
            if kept || fresh.iter().any(|n| young(n)) {
                looked = ours::quiet(&wake, &[&text::j("--root"), &here.project_root], WAKE_LIMIT);
            }
        }
    }
    // written when there is something new in it, or to make the first one
    if known && looked && (ring || first) {
        let names = waiting.iter().filter(|n| !mine(n) || was_seen(n)).map(|n| Value::Str(n.clone())).collect();
        if write_beside(&mark, &Value::Arr(json::Arr(names))) {
            let _ = files::remove(&tried);
        }
    }
}

/// A file written beside and renamed, its folder made.
fn write_beside(p: &[u16], v: &Value) -> bool {
    let Some(text) = json::stringify(v, 0) else { return false };
    let tmp = cat![p, ".", std::process::id()];
    files::mkdirs(&paths::dirname(p)).and_then(|()| files::write(&tmp, &text)).and_then(|()| files::rename(&tmp, p)).is_ok()
}
