//! `toolbox team`: what "teams" in the config means (bin/team.mjs): for one agent, for who may act on whom, and on one
//! page. Only `--board` and `--withdraw` write. Where the Node tool starts `comm who` and `comm whoami`, these are calls
//! in this one program.

mod lock;

pub use lock::{held_by, lock_fault, take_lock, Lock, Taken};

use crate::caller;
use crate::config::{self, Config};
use crate::json::{self, Obj, Value};
use crate::host::declared::Declared;
use crate::host::Host;
use crate::registry::{self, object};
use crate::text::{self, Js};
use crate::{comm, files, host, mail, paths, rules, time, who, Fail, Out};
use std::os::unix::fs::MetadataExt;

/// `teams(cfg)`: the teams when the config declares them without a fault. Err where Node throws on one.
fn teams_of(cfg: &Config) -> Result<Option<&Obj>, Fail> {
    let Some(t) = cfg.at("teams").filter(|t| t.truthy()) else { return Ok(None) };
    let faults = rules::team_faults(cfg).map_err(Fail::new)?;
    Ok(t.obj().filter(|_| faults.is_empty()))
}

/// The members of a team: a list of names, once the teams have no fault.
fn members<'a>(t: &'a Obj, head: &[u16]) -> Vec<&'a Js> {
    match t.get(head) {
        Some(Value::Arr(a)) => a.0.iter().filter_map(Value::str).collect(),
        _ => Vec::new(),
    }
}

fn or(list: Js, none: &str) -> Js {
    if list.is_empty() {
        text::j(none)
    } else {
        list
    }
}

/// The sentences for agent `a`: empty when none applies.
pub fn role_of(cfg: &Config, a: &[u16]) -> Result<Js, Fail> {
    let Some(t) = teams_of(cfg)? else { return Ok(Js::new()) };
    if cfg.is_leader(Some(a)) {
        let all: Vec<Js> = t.keys().map(|h| cat![h, " (", text::join(&members(t, h), ", "), ")"]).collect();
        return Ok(cat!["This project has teams: ", text::join(&all, "; "), ". A chief writes to its experts and to the other chiefs without you: carry an order to its chief, and read their reports."]);
    }
    let heads = config::heads_of(cfg, a);
    let lead = t.has(a);
    let mut bits: Vec<Js> = Vec::new();
    if lead {
        let others: Vec<&Js> = t.keys().filter(|h| h.as_slice() != a).collect();
        bits.push(cat!["You LEAD a team: ", text::join(&members(t, a), ", "), ". Write to them, and to the other chiefs (", or(text::join(&others, ", "), "none"), "), directly; you may launch your experts and close their windows (close.mjs --agent <x>)."]);
    }
    if !heads.is_empty() {
        let quoted: Vec<Js> = heads.iter().map(|h| cat!["'", h, "'"]).collect();
        let mut seen: Vec<&Js> = Vec::new();
        for x in heads.iter().flat_map(|h| members(t, h)) {
            if !seen.contains(&x) {
                seen.push(x);
            }
        }
        seen.retain(|x| x.as_slice() != a);
        bits.push(cat!["You work for ", text::join(&quoted, " and "), ": write directly to them and to your team (", or(text::join(&seen, ", "), "nobody else"), ")."]);
    }
    if lead {
        bits.push(text::j("To another chief, name it: `send <chief>`."));
    }
    if heads.len() > 1 {
        bits.push(text::j("You have several chiefs: name the one whose task you answer, `send <chief> --kind done`. A question is `--kind blocked`: a `done` closes the request."));
    } else if lead || !heads.is_empty() {
        bits.push(text::j("Report with `send @asker --kind done`: it reaches the one who waits on your work, else your chief, else the leader; if several wait it says so, and you name one. A question is `--kind blocked`: a `done` closes the request."));
    }
    Ok(text::join(&bits, " "))
}

// ── who is asking ─────────────────────────────────────────────────────────────────────────────────────────────────────

/// `comm who --json`, or None: not knowing is not "nobody is running".
pub fn live_state(root: &[u16]) -> Option<Value> {
    // the Node tool starts it in the root, whose folder is then the real one
    let root = files::name(std::fs::canonicalize(files::os(root)).ok()?.as_os_str());
    let cfg = config::load(&root).ok()?;
    let me = config::whoami(&root, &cfg, &root, config::declared_agent().as_deref());
    let mut answer = Out::default();
    who::render(&mut answer, &root, &cfg, me.as_deref(), &[text::j("--json")]).ok()?;
    registry::parsed(&answer.said)
}

/// `state.agents`
fn agents_of(state: &Value) -> impl Iterator<Item = (&Js, &Value)> {
    state.at("agents").and_then(Value::obj).into_iter().flat_map(Obj::iter)
}

fn pids(session_list: Option<&Value>) -> Vec<f64> {
    match session_list.and_then(|s| s.at("pids")) {
        Some(Value::Arr(a)) => a.0.iter().filter_map(Value::number).collect(),
        _ => Vec::new(),
    }
}

/// The session above this one, 0 for none: one a session started is told apart by that.
fn session_above(pid: f64) -> f64 {
    let parent = registry::parent(pid);
    if parent > 1.0 {
        registry::session_pid(parent)
    } else {
        0.0
    }
}

#[derive(Debug, Default)]
pub struct Caller {
    /// false in a plain shell
    pub session: bool,
    pub pid: f64,
    /// why who it is could not be read
    pub unknown: Option<Js>,
    pub agent: Option<Js>,
    /// the session above it, or 0
    pub nested: f64,
}

pub fn caller_of(state: Option<&Value>) -> Caller {
    caller_in(&[], state)
}

/// The agent program above `pid`, other than itself: a program that starts itself again is one session. 0 for none.
fn program_above(pid: f64, mine: &[Js], declared: &[Declared]) -> f64 {
    let mut at = pid;
    for _ in 0..32 {
        let parent = registry::parent(at);
        let Some(above) = caller::program_from(parent, declared) else { break };
        let Some(next) = above.pid.map(f64::from) else { break };
        if above.names != mine {
            return next;
        }
        at = next;
    }
    0.0
}

/// `caller_of` in a project whose config declares programs.
pub fn caller_in(declared: &[Declared], state: Option<&Value>) -> Caller {
    let nearest = caller::program_from(f64::from(std::process::id()), declared);
    let (pid, nested) = match &nearest {
        // another program than the host is the nearest one: a session of its own when the config declares it, a sub-session
        // under another's, and else as a person's shell, as it was before
        Some(p) if !p.host => {
            let pid = p.pid.map_or(0.0, f64::from);
            let above = program_above(pid, &p.names, declared);
            if above == 0.0 && !declared.iter().any(|d| p.names.contains(&d.name)) {
                return Caller::default();
            }
            (pid, above)
        }
        _ => {
            let pid = registry::own_session();
            if pid == 0.0 {
                return Caller::default();
            }
            let mine = nearest.map(|p| p.names).unwrap_or_default();
            let above = program_above(pid, &mine, declared);
            (pid, if above == 0.0 { session_above(pid) } else { above })
        }
    };
    let Some(state) = state else { return Caller { session: true, pid, unknown: Some(text::j("`comm who` did not answer")), ..Caller::default() } };
    let agent = agents_of(state).find(|(_, s)| pids(Some(s)).contains(&pid)).map(|(a, _)| a.clone()).filter(|a| !a.is_empty());
    Caller { session: true, pid, unknown: None, agent, nested }
}

/// The folder of the scripts, as a sentence names them: a module's path is its real one.
fn scripts(root: &[u16]) -> Js {
    let dir = config::resolve(&[&comm::bin_dir(root)]);
    std::fs::canonicalize(files::os(&dir)).map_or(dir, |p| files::name(p.as_os_str()))
}

#[derive(Debug)]
pub struct Judged {
    pub ok: bool,
    /// who may, when `ok`; else why not, and what to do
    pub said: Js,
}

/// May this caller launch or close `agent`? The leader, or a chief of it.
pub fn judge(root: &[u16], cfg: &Config, c: &Caller, agent: &[u16]) -> Result<Judged, Fail> {
    let no = |why: Js| Ok(Judged { ok: false, said: why });
    if let Some(unknown) = c.unknown.as_ref().filter(|u| !u.is_empty()) {
        return no(cat!["who is asking could not be read: ", unknown, ". Not knowing is not permission."]);
    }
    if c.nested != 0.0 {
        return no(cat!["this session (pid ", c.pid, ") was started by another session (pid ", c.nested, "), and a sub-session acts for nobody. Run it from the session above."]);
    }
    let Some(me) = c.agent.as_ref().filter(|a| !a.is_empty()) else {
        // a plain shell has no pid to say
        let pid = if c.session { cat![c.pid] } else { text::j("undefined") };
        return no(cat!["this session (pid ", pid, ") is no agent of this project: its folder is not on the roster, it declares itself off the bus, or it runs '--bare' (no hook, so no mail). Run it from the leader or a chief."]);
    };
    if cfg.is_leader(Some(me)) {
        return Ok(Judged { ok: true, said: me.clone() });
    }
    teams_of(cfg)?;
    if config::leads(cfg, me, agent) {
        return Ok(Judged { ok: true, said: me.clone() });
    }
    let mut may = vec![cat!["'", cfg.leader_text(), "'"]];
    may.extend(config::heads_of(cfg, agent).iter().map(|h| cat!["'", h, "'"]));
    let here = config::cwd().ok_or_else(|| Fail::said("ENOENT: uv_cwd"))?;
    let bus = paths::relative(&here, &paths::join(&[&scripts(root), &text::j("comm.mjs")]));
    no(cat!["'", me, "' is neither the leader nor a chief of '", agent, "': only ", text::join(&may, " or "), " may. Ask them: node ", bus, " send @asker --kind blocked --ref <a file saying why>"])
}

/// A launch with a first turn is a request, as a nudge is: the agent's `done` to this caller closes it.
pub fn open_request(root: &[u16], cfg: &Config, agent: &[u16], asker: &[u16]) -> Result<bool, Fail> {
    if teams_of(cfg)?.is_none() || !(cfg.is_leader(Some(asker)) || config::leads(cfg, asker, agent)) {
        return Ok(false);
    }
    let folder = config::asked(root, agent);
    let file = paths::join(&[&folder, asker]);
    Ok(files::mkdirs(&folder).and_then(|()| files::write(&file, &time::to_iso(time::now_ms()))).is_ok())
}

// ── a request withdrawn by who opened it ──────────────────────────────────────────────────────────────────────────────

/// The command to type, absolute: it is printed for another session, in another folder.
pub fn withdraw_cmd(root: &[u16], agent: &[u16]) -> Js {
    let tool = paths::join(&[&scripts(root), &text::j("team.mjs")]);
    cat!["node ", json::quote(&tool), " --withdraw ", agent]
}

/// `MM-DD HH:MM` here, of a time in the bus's shape; anything else as it is.
fn when(iso: &[u16]) -> Js {
    let Some(ms) = time::instant(iso) else { return iso.to_vec() };
    let f = time::Zone::here().fields_at(ms);
    text::j(&format!("{:02}-{:02} {:02}:{:02}", f.month, f.day, f.hour, f.minute))
}

#[derive(Debug)]
pub struct Withdrawn {
    pub ok: bool,
    /// 0 withdrawn; 2 refused, nothing touched; 4 withdrawn and not recorded
    pub code: i32,
    pub line: Js,
}

fn sorted(mut list: Vec<Js>) -> Vec<Js> {
    list.sort();
    list
}

/// The caller's own request on `agent` goes, and nothing else: no argument names an asker.
pub fn withdraw(root: &[u16], cfg: &Config, c: &Caller, agent: &[u16], now: f64) -> Withdrawn {
    let no = |why: Js| Withdrawn { ok: false, code: 2, line: cat!["team: nothing withdrawn - ", why] };
    if !cfg.has_agent(agent) {
        return no(cat!["'", agent, "' is not on this project's roster: ", text::join(&cfg.agent_names(), ", ")]);
    }
    let folder = config::asked(root, agent);
    if !c.session {
        return no(cat!["this is no session, and a request is withdrawn by the session that opened it. A person removes one by hand: ", paths::join(&[&folder, &text::j("<asker>")])]);
    }
    if let Some(unknown) = c.unknown.as_ref().filter(|u| !u.is_empty()) {
        return no(cat!["who is asking could not be read: ", unknown, ". Not knowing is not permission."]);
    }
    if c.nested != 0.0 {
        return no(cat!["this session (pid ", c.pid, ") was started by another session (pid ", c.nested, "), and a sub-session acts for nobody. Run it from the session above."]);
    }
    let Some(me) = c.agent.as_ref().filter(|a| !a.is_empty()) else { return no(cat!["this session (pid ", c.pid, ") is no agent of this project, so it opened no request here."]) };
    let file = paths::join(&[&folder, me]);
    let since = match files::read_text(&file) {
        Ok(t) => text::trim(&t),
        Err(e) => {
            // a failed read is not "none open": only ENOENT is absence
            let code = e.code.unwrap_or_default();
            if code != "ENOENT" {
                return no(cat!["'", me, "''s request on '", agent, "' could not be read (", code, "): ", file]);
            }
            if files::lstat(&file).is_some() {
                return no(cat!["'", me, "''s request on '", agent, "' is a link to nothing: ", file, ". The bus writes no links; remove it by hand"]);
            }
            let open: Vec<Js> = sorted(config::askers_of(root, cfg, agent)).iter().map(|a| cat!["'", a, "'"]).collect();
            let rest = if open.is_empty() { text::j(": none is") } else { cat![". Open: ", text::join(&open, ", "), " - each is withdrawn by its own asker, or closed by the agent's `done` to it"] };
            return no(cat!["'", me, "' has no request open on '", agent, "'", rest]);
        }
    };
    if let Err(e) = files::remove(&file) {
        let code = e.code.unwrap_or_default();
        return no(if code == "ENOENT" { cat!["'", me, "''s request on '", agent, "' was closed meanwhile (its `done`?)"] } else { cat![file, " could not be removed (", code, ")"] });
    }
    // the effect, not the call: a nudge of the caller's may have opened it anew in between
    if files::exists(&file) {
        return Withdrawn { ok: false, code: 2, line: cat!["team: removed, then there again - a new request of yours opened meanwhile? It stays, and nothing is recorded: ", file] };
    }
    let row = object(vec![
        ("at", Value::Str(time::to_iso(now))),
        ("by", Value::Str(me.clone())),
        ("agent", Value::Str(agent.to_vec())),
        ("since", if since.is_empty() { Value::Null } else { Value::Str(since.clone()) }),
        ("session", Value::Num(c.pid)),
    ]);
    let row = cat![json::stringify(&row, 0).unwrap_or_default(), "\n"];
    let recorded = files::append(&config::comm_path(root, &["withdrawn.jsonl"]), &row).is_ok();
    let now_to = match config::asker_of(root, cfg, agent).filter(|a| !a.is_empty()) {
        Some(to) => cat!["it reaches '", to, "'"],
        None => cat!["several still wait (", text::join(&sorted(config::askers_of(root, cfg, agent)), ", "), "): it will be asked to name one"],
    };
    let open_since = if since.is_empty() { Js::new() } else { cat![" (open since ", when(&since), ")"] };
    let record = if recorded { "  Recorded: .comm/withdrawn.jsonl" } else { "  ⚠ NOT recorded: .comm/withdrawn.jsonl could not be written" };
    let line = cat!["✓ '", me, "' withdrew its request on '", agent, "'", open_since, ". Its `send @asker` now: ", now_to, ".\n  '", agent, "' is not told: if it is still working on it for you, say so (comm send ", agent, " --ref <file>).\n", record];
    Withdrawn { ok: true, code: if recorded { 0 } else { 4 }, line }
}

// ── what a session is doing, and the caps ─────────────────────────────────────────────────────────────────────────────

pub fn turn_now(pid: f64) -> host::Turn {
    host::turn_of_pid(&text::number(pid))
}

/// `turn_now`, a declared program's session saying that it cannot say.
pub fn turn_in(declared: &[Declared], pid: f64) -> host::Turn {
    let line = crate::procs::cmdline(&text::number(pid)).unwrap_or_default();
    let name = host::declared::argv0_name(&line);
    if declared.iter().any(|d| d.is_session(&name)) {
        return host::Turn::unknown(text::j(host::declared::CANNOT_SAY));
    }
    turn_now(pid)
}

/// MemAvailable, the machine's. None when it cannot be read.
pub fn available_mb() -> Option<f64> {
    let info = files::read_text(&text::j("/proc/meminfo")).ok()?;
    let info = text::lossy(&info);
    let kb = info.lines().find_map(|l| {
        let rest = l.strip_prefix("MemAvailable:")?;
        let number = rest.trim_start();
        let digits: String = number.chars().take_while(char::is_ascii_digit).collect();
        let after = number.get(digits.len()..)?;
        (number.len() < rest.len() && !digits.is_empty() && after.starts_with(" kB")).then_some(digits)
    })?;
    Some((kb.parse::<f64>().ok()? / 1024.0).floor())
}

#[derive(Debug)]
pub struct Caps {
    /// what is past its cap
    pub over: Vec<Js>,
    /// the numbers
    pub line: Js,
}

/// For one more session in this project.
pub fn caps_check(cfg: &Config, state: &Value) -> Result<Caps, Fail> {
    let cap = |k: &str| cfg.at("caps").and_then(Value::obj).and_then(|c| c.at(k));
    let thrown = || Fail::said("Cannot convert object to primitive value");
    // `n >= cap`, and the cap as a template prints it
    let read = |v: &Value| -> Result<(f64, Js), Fail> { Ok((v.number().ok_or_else(thrown)?, json::string_of(Some(v)).ok_or_else(thrown)?)) };
    let (mut over, mut line) = (Vec::new(), Vec::new());
    let declared = caller::declared_in(cfg);
    let live: Vec<(&Js, f64)> = agents_of(state).flat_map(|(a, s)| pids(Some(s)).into_iter().map(move |pid| (a, pid))).filter(|&(_, pid)| session_above(pid) == 0.0).collect();
    let names = |list: &[(&Js, f64)]| text::join(&list.iter().map(|(a, _)| *a).collect::<Vec<_>>(), ", ");
    if let Some(v) = cap("working") {
        // busy, or no record yet: a session starting and about to work
        let working: Vec<(&Js, f64)> = live
            .iter()
            .copied()
            .filter(|&(_, pid)| {
                let t = turn_in(&declared, pid);
                // "cannot say" is never idle
                let unrecorded = t.why.as_ref().is_some_and(|w| text::lossy(w).contains("keeps no record") || text::eq(w, host::declared::CANNOT_SAY));
                t.state == Some("busy") || unrecorded
            })
            .collect();
        let (most, said) = read(v)?;
        line.push(cat!["working ", working.len(), "/", said]);
        if working.len() as f64 >= most {
            if working.iter().any(|(a, _)| caller::level0(cfg, a).is_some()) {
                let phrase = if working.len() == 1 { " process counts" } else { " processes count" };
                over.push(cat![working.len(), phrase, " towards working (", names(&working), ") and the cap is ", said]);
            } else {
                over.push(cat![working.len(), " sessions are working (", names(&working), ") and the cap is ", said]);
            }
        }
    }
    if let Some(v) = cap("windows") {
        let (most, said) = read(v)?;
        line.push(cat!["windows ", live.len(), "/", said]);
        if live.len() as f64 >= most {
            over.push(cat![live.len(), " windows are live in this project (", names(&live), ") and the cap is ", said]);
        }
    }
    if let Some(v) = cap("availableMb") {
        let mb = available_mb();
        let (floor, said) = read(v)?;
        line.push(cat!["available ", mb.map_or_else(|| text::j("?"), |mb| cat![mb]), " MB (floor ", said, ")"]);
        match mb {
            None => over.push(cat!["/proc/meminfo could not be read, and the floor is ", said, " MB: not knowing is not room"]),
            Some(mb) if mb < floor => over.push(cat![mb, " MB are available on this machine and the floor is ", said, " MB"]),
            Some(_) => {}
        }
    }
    Ok(Caps { over, line: text::join(&line, ", ") })
}

// ── the mail, read for a board or for a reopening ─────────────────────────────────────────────────────────────────────

/// `ts` is sorted and compared: "(bad time)" would be older than every date, so another time stands in.
fn timed(mut m: Value, at: Option<Js>) -> Value {
    let bad = m.at("ts").is_some_and(|t| t.is("(bad time)"));
    if let (true, Some(at), Value::Obj(o)) = (bad, at, &mut m) {
        o.put_str("ts", &at);
    }
    m
}

/// One message file, through the bus's door; only a regular file is opened.
fn mail_of(path: &[u16], roster: Option<&Obj>) -> Option<Value> {
    let st = files::lstat(path).filter(std::fs::Metadata::is_file)?;
    let mut m = registry::parsed(&files::read(path).ok()?)?;
    mail::door(&mut m, roster);
    let written = time::mtime_ms(st.mtime(), st.mtime_nsec()).min(time::mtime_ms(st.ctime(), st.ctime_nsec()));
    Some(timed(m, Some(time::to_iso(written))))
}

fn ts(m: &Value) -> Option<&Js> {
    m.at("ts").and_then(Value::str)
}

fn oldest_first(list: Vec<Value>) -> Vec<Value> {
    crate::v8sort::sort(list, |a, b| matches!((ts(a), ts(b)), (Some(a), Some(b)) if a < b))
}

/// Every message waiting for `agent` that asks something, oldest first. None when the box cannot be read.
pub fn asks_for(root: &[u16], agent: &[u16]) -> Option<Vec<Value>> {
    let folder = mail::inbox_dir(root, agent);
    let names = match files::list(&folder) {
        Ok(names) => names,
        Err(e) => return (e.code.as_deref() == Some("ENOENT")).then(Vec::new),
    };
    let cfg = config::load(root).ok();
    let roster = cfg.as_ref().map(Config::agents);
    let asks = |m: &Value| !m.at("kind").is_some_and(|k| k.is("fyi")) && json::truthy(m.at("ts"));
    let found = names.iter().filter(|n| text::ends_with(n, ".json")).filter_map(|n| mail_of(&paths::join(&[&folder, n]), roster)).filter(asks).collect();
    Some(oldest_first(found))
}

/// Every `done` and `blocked` newer than `since`, from the log and the inboxes. A failed read is said, never an empty board.
fn reports(root: &[u16], since: &[u16], roster: &Obj) -> (Vec<Value>, Vec<Js>) {
    let (mut all, mut faults) = (Vec::new(), Vec::new());
    let mut unread = |what: &str, e: Fail| {
        let code = e.code.unwrap_or_default();
        if code != "ENOENT" {
            faults.push(cat![".comm/", what, " could not be read (", code, ")"]);
        }
    };
    match files::read(&config::comm_path(root, &["log.jsonl"])) {
        Ok(log) => {
            for line in log.split(|&b| b == b'\n').filter(|l| !l.is_empty()) {
                let Some(mut m) = registry::parsed(line) else { continue };
                mail::door(&mut m, Some(roster));
                let delivered = m.at("delivered").and_then(Value::str).cloned();
                all.push(timed(m, delivered));
            }
        }
        Err(e) => unread("log.jsonl", e),
    }
    let inboxes = mail::inbox_root(root);
    // one folder that cannot be listed ends the walk, what was read before it kept
    let mut walked = Vec::new();
    let walk = (|| -> Result<(), Fail> {
        for a in files::list(&inboxes)? {
            let folder = paths::join(&[&inboxes, &a]);
            for f in files::list(&folder)?.iter().filter(|n| text::ends_with(n, ".json")) {
                walked.extend(mail_of(&paths::join(&[&folder, f]), Some(roster)));
            }
        }
        Ok(())
    })();
    if let Err(e) = walk {
        unread("inbox", e);
    }
    all.append(&mut walked);
    let mut seen: Vec<Option<Value>> = Vec::new();
    let mut rows = Vec::new();
    for m in all {
        let reported = m.at("kind").is_some_and(|k| k.is("done") || k.is("blocked"));
        if !reported || !ts(&m).is_some_and(|t| t.as_slice() > since) {
            continue;
        }
        // `Set.has(m.id)`: an object or a list is never another
        let known = seen.iter().any(|s| match (s, m.at("id")) {
            (Some(a), Some(b)) => a.same(b),
            (a, b) => a.is_none() && b.is_none(),
        });
        if !known {
            let id = match m.at("id") {
                Some(Value::Str(s)) => Some(Value::Str(s.clone())),
                Some(Value::Num(n)) => Some(Value::Num(*n)),
                Some(Value::Bool(b)) => Some(Value::Bool(*b)),
                Some(Value::Null) => Some(Value::Null),
                Some(_) => None,
                None => None,
            };
            if id.is_some() || m.at("id").is_none() {
                seen.push(id);
            }
            rows.push(m);
        }
    }
    (oldest_first(rows), faults)
}

// ── the board ─────────────────────────────────────────────────────────────────────────────────────────────────────────

fn state_word(state: Option<&Value>, a: &[u16], declared: &[Declared], hidden: bool) -> Js {
    let Some(state) = state else { return text::j("state ?") };
    let running = pids(state.at("agents").and_then(Value::obj).and_then(|o| o.get(a)));
    match running.as_slice() {
        [] if hidden => text::j(caller::HIDDEN),
        [] => text::j("not running"),
        [pid] => {
            let t = turn_in(declared, *pid);
            if t.why.as_ref().is_some_and(|w| text::eq(w, host::declared::CANNOT_SAY)) {
                text::j(host::declared::CANNOT_SAY)
            } else if t.state == Some("busy") {
                text::j("working")
            } else if t.state == Some("idle") {
                let idle = t.at.flatten().filter(|&at| at != 0.0).map_or_else(Js::new, |at| cat![" ", text::round((time::now_ms() - at) / 60_000.0).max(0.0), " min"]);
                cat!["IDLE", idle]
            } else if t.waiting {
                text::j("WAITING on a dialog")
            } else {
                t.status.filter(|s| !s.is_empty()).map_or_else(|| text::j("turn ?"), |s| cat![s, " (its runtime's word)"])
            }
        }
        several if state.at("agents").and_then(Value::obj).and_then(|o| o.get(a)).is_some_and(|v| v.at("level").is_some()) => {
            cat![several.len(), " processes · ", host::declared::CANNOT_SAY]
        }
        several => cat![several.len(), " sessions"],
    }
}

fn said(v: Option<&Value>) -> Js {
    json::string_of(v).unwrap_or_else(|| text::j("[object Object]"))
}

/// By chief: each member's state, its open requests, its `done` and `blocked` since the reader's last look.
pub fn board(root: &[u16], cfg: &Config, reader: &[u16], now: f64) -> Result<Js, Fail> {
    let hidden = caller::hidden(cfg, Some(reader));
    let t = teams_of(cfg)?;
    let plain = |&c: &u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b));
    let name: Js = reader.iter().map(|c| if plain(c) { *c } else { u16::from(b'_') }).collect();
    let mark = paths::join(&[root, &text::j(".comm"), &text::j("board"), &name]);
    let since = files::read_text(&mark).ok().map(|s| text::trim(&s)).filter(|s| !s.is_empty());
    let from = since.clone().unwrap_or_else(|| time::to_iso(now - 24.0 * 3_600_000.0));
    let state = live_state(root);
    let (rows, faults) = reports(root, &from, cfg.agents());
    let look = since.as_ref().map_or_else(|| text::j("your first look: the last 24 h"), |s| cat!["since your last look, ", when(s)]);
    let mut lines: Vec<Js> = vec![cat!["board for '", reader, "' - ", look]];
    if state.is_none() {
        lines.push(text::j("⚠ `comm who` did not answer: the states below cannot be read"));
    }
    for f in &faults {
        lines.push(cat!["⚠ ", f, ": reports may be missing below"]);
    }
    if json::truthy(cfg.at("teams")) && t.is_none() {
        let first = rules::team_faults(cfg).map_err(Fail::new)?.into_iter().next().unwrap_or_else(|| text::j("undefined"));
        lines.push(cat!["⚠ \"teams\" is IGNORED, so a star: ", first]);
    }
    let member = |lines: &mut Vec<Js>, a: &[u16], indent: &str| {
        lines.push(cat![indent, a, " · ", state_word(state.as_ref(), a, &caller::declared_in(cfg), hidden)]);
        for asker in config::askers_of(root, cfg, a) {
            let at = files::read_text(&paths::join(&[&config::asked(root, a), &asker])).map_or_else(|_| Js::new(), |s| when(&text::trim(&s)));
            let at = if at.is_empty() { at } else { cat![" since ", at] };
            lines.push(cat![indent, "   asked by ", asker, at]);
        }
        for m in rows.iter().filter(|m| m.at("from").and_then(Value::str).is_some_and(|f| f == a)) {
            let reference = m.at("refPath").filter(|v| v.truthy()).or_else(|| m.at("ref"));
            let reference = mail::safe_ref(&mail::said_or_empty(reference));
            lines.push(cat![indent, "   ", said(m.at("kind")), " ", when(&ts(m).cloned().unwrap_or_default()), " → ", said(m.at("to")), ": ", reference]);
        }
    };
    let chiefs: Vec<&Js> = t.map_or_else(Vec::new, |t| t.keys().collect());
    let own_team = t.is_some_and(|t| t.has(reader));
    let mine: Vec<&[u16]> = if own_team { vec![reader] } else { chiefs.iter().map(|h| h.as_slice()).collect() };
    for h in mine {
        member(&mut lines, h, "");
        for a in t.map_or_else(Vec::new, |t| members(t, h)) {
            member(&mut lines, a, "  ");
        }
    }
    if !own_team {
        let placed = |a: &[u16]| cfg.is_leader(Some(a)) || chiefs.iter().any(|h| h.as_slice() == a) || t.is_some_and(|t| chiefs.iter().any(|h| members(t, h).iter().any(|m| m.as_slice() == a)));
        let rest: Vec<&Js> = cfg.agents().keys().filter(|a| !placed(a)).collect();
        if !rest.is_empty() {
            if t.is_some() {
                lines.push(text::j("(no chief)"));
            }
            for a in rest {
                member(&mut lines, a, if t.is_some() { "  " } else { "" });
            }
        }
    }
    // a look that could not read everything is no look
    if !faults.is_empty() {
        lines.push(text::j("⚠ your last look was not moved: the next look reads from the same point"));
        return Ok(text::join(&lines, "\n"));
    }
    let written = files::mkdirs(&paths::dirname(&mark)).and_then(|()| files::write(&mark, &time::to_iso(now)));
    if written.is_err() {
        lines.push(cat!["⚠ your last look could not be written (", mark, "): the next look shows these again"]);
    }
    Ok(text::join(&lines, "\n"))
}

// ── the command ───────────────────────────────────────────────────────────────────────────────────────────────────────

const HELP: &str = "node .comm/bin/team.mjs                      what is yours: who you lead, who you work for, who you write to directly\nnode .comm/bin/team.mjs --agent-root <dir>   the same for the agent whose stub is there (what the start message prints)\nnode .comm/bin/team.mjs --board              by chief: each member's state, its open requests, its `done` and `blocked` since your last look; pointers only\nnode .comm/bin/team.mjs --withdraw <agent>   the request YOU opened on <agent> (a first turn, a nudge) is withdrawn: yours only, your session decides who you are; recorded in .comm/withdrawn.jsonl";

const KNOWN: &str = "--board";
const VALUED: [&str; 2] = ["--agent-root", "--withdraw"];

/// An unknown flag, a lookalike of "--" or a bare word refuses the whole call: nothing is read nor done.
fn refusal(args: &[Js]) -> Option<Js> {
    let mut why: Vec<Js> = Vec::new();
    let mut before: Option<&Js> = None;
    for a in args {
        let valued = before.is_some_and(|b| VALUED.iter().any(|v| text::eq(b, v)));
        before = Some(a);
        if valued {
            continue;
        }
        match a.first() {
            Some(&c @ (0x2010..=0x2015 | 0x2212)) => {
                let what = match c {
                    0x2013 => text::j("an en dash"),
                    0x2014 => text::j("an em dash"),
                    _ => text::j(&format!("U+{c:x}")),
                };
                why.push(cat![a, " starts with ", what, ", not \"--\""]);
            }
            Some(0x2d) => {
                if !text::eq(a, KNOWN) && !VALUED.iter().any(|v| text::eq(a, v)) {
                    why.push(cat!["unknown flag ", a]);
                }
            }
            _ => why.push(cat!["unexpected argument ", a, " (this tool takes no bare words)"]),
        }
    }
    (!why.is_empty()).then(|| cat!["team: ", text::join(&why, "; "), " - nothing was done. team.mjs --help"])
}

/// `toolbox team [--agent-root <dir>] [--board | --withdraw <agent>]`
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    if args.iter().any(|a| text::eq(a, "--help")) {
        out.line(&text::j(HELP));
        return 0;
    }
    if let Some(refused) = refusal(args) {
        out.error(&refused);
        return 2;
    }
    match command(args, out) {
        Ok(code) => code,
        // where Node dies on what nobody catches: the error's own line, and a name no text can be made of is a TypeError
        Err(e) => {
            let kind = if text::eq(&e.msg, "Cannot convert object to primitive value") { "TypeError: " } else { "" };
            out.error(&cat![kind, e.msg]);
            1
        }
    }
}

fn command(args: &[Js], out: &mut Out) -> Result<i32, Fail> {
    let place = |flag: &str| args.iter().position(|a| text::eq(a, flag));
    let after = |i: usize| args.get(i + 1).filter(|a| !a.is_empty());
    let at = match place("--agent-root").and_then(after) {
        Some(dir) => config::resolve(&[dir]),
        None => config::cwd().ok_or_else(|| Fail::said("ENOENT: uv_cwd"))?,
    };
    let withdrawing = place("--withdraw");
    let boarding = place("--board").is_some();
    // `--withdraw` and `--board` are asked for by a caller who waits for an answer: no project, or a config unread, is said
    let quiet = |out: &mut Out, why: Js| {
        if withdrawing.is_none() && !boarding {
            return Ok(0);
        }
        out.error(&cat!["team: ", if boarding { "no board" } else { "nothing withdrawn" }, " - ", why]);
        Ok(2)
    };
    let Some(root) = config::find_root(&at) else { return quiet(out, cat!["no .comm/config.json in ", at, " or above it"]) };
    let cfg = match config::load(&root) {
        Ok(cfg) => cfg,
        Err(e) => return quiet(out, e.msg),
    };
    // what speaks for an agent refuses nobody: the one asked about, and the one standing here
    for place in [Some(at.clone()), config::cwd()].into_iter().flatten() {
        let named = config::whoami(&root, &cfg, &place, config::declared_agent().as_deref());
        if let Some(why) = named.and_then(|n| caller::refusal(&cfg, &n)) {
            out.error(&cat!["team: ", why]);
            return Ok(2);
        }
    }
    let declared = caller::declared_in(&cfg);
    // a level-0 command in a sandbox: it has no session it can see, and it is no person either
    let here = config::cwd().and_then(|c| config::whoami(&root, &cfg, &c, config::declared_agent().as_deref()));
    let hidden = here.clone().filter(|a| caller::hidden(&cfg, Some(a)));
    if let Some(w) = withdrawing {
        let Some(agent) = after(w).filter(|a| !text::starts_with(a, "--")) else {
            out.error(&text::j("usage: node .comm/bin/team.mjs --withdraw <agent>   the request you opened on <agent>, yours only"));
            return Ok(2);
        };
        let caller = caller_in(&declared, live_state(&root).as_ref());
        if let Some(me) = hidden.as_ref().filter(|_| !caller.session) {
            let folder = config::asked(&root, agent);
            out.error(&cat!["team: nothing withdrawn - '", me, "' runs in a sandbox that hides its own session, and a request is withdrawn by the session that opened it. A person removes one by hand: ", paths::join(&[&folder, me])]);
            return Ok(2);
        }
        let r = withdraw(&root, &cfg, &caller, agent, time::now_ms());
        if r.ok {
            out.line(&r.line);
        } else {
            out.error(&r.line);
        }
        return Ok(r.code);
    }
    if boarding {
        // the session's own name when there is one: this shell may have moved. No session is a person, whatever folder
        let c = caller_in(&declared, live_state(&root).as_ref());
        let reader = if let Some(me) = hidden.clone().filter(|_| !c.session) {
            me
        } else if !c.session {
            text::j("a person at a shell")
        } else if c.nested != 0.0 {
            text::j("a sub-session")
        } else {
            c.agent.unwrap_or_else(|| text::j("a session off the roster"))
        };
        let page = board(&root, &cfg, &reader, time::now_ms())?;
        out.line(&page);
        return Ok(0);
    }
    // `comm whoami --agent-root <at>`, which does not start where `at` is no folder
    let folder = files::stat(&at).is_ok_and(|m| m.is_dir());
    let me = folder.then(|| config::whoami(&root, &cfg, &at, config::declared_agent().as_deref())).flatten();
    let me = me.map_or_else(Js::new, |n| text::trim(&text::j(&text::lossy(&n))));
    let line = role_of(&cfg, &me)?;
    if !line.is_empty() {
        out.line(&line);
    }
    let bad: Vec<Js> = rules::all_faults(&cfg, None).into_iter().map(|f| f.says).collect();
    if !bad.is_empty() {
        out.line(&cat!["⚠ .comm/config.json: ", text::join(&bad, "; ")]);
    }
    Ok(0)
}
