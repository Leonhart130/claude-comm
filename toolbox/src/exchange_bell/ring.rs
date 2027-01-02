//! Everything after the file's own checks: who the peer is, which of its sessions is rung, and the ring, by wake's rules.

use super::read::{already_read, Seen};
use super::{answer, die, stamps, Line, Peer, Said, Stop};
use crate::boot::run as starter;
use crate::json::{self, Obj, Value};
use crate::terminal::{self, Window};
use crate::text::{self, Js};
use crate::wake::agent::{self, Live, Resolved};
use crate::wake::typing::{self, Erasing, Typist, Typing};
use crate::wake::{bus, lock, read, reading};
use crate::{files, host, js, paths, registry, time, Fail};

/// A doorbell rung twice a second is a fault: wake's own figure, for the record this tool keeps of its last ring.
const QUIET_MS: f64 = 120_000.0;

/// The pids the peer's bus gives the agent, without this session's.
struct Found {
    others: Vec<Value>,
    /// how many it gave
    all: usize,
    mine: f64,
}

fn crash(f: Fail) -> Stop {
    Stop::Crash(f.msg)
}

/// `a.join(", ")`: nothing for `null`.
fn listed<'a>(values: impl Iterator<Item = &'a Value>) -> Result<Js, Stop> {
    let mut out = Vec::new();
    for v in values {
        out.push(if matches!(v, Value::Null) { Js::new() } else { js::shown(Some(v)).map_err(crash)? });
    }
    Ok(text::join(&out, ", "))
}

/// The peer's pid comes from THEIR bus, asked rather than reimplemented. Err(Ok(..)): an answer is already there.
fn found(target: &Peer) -> Result<Result<Found, Said>, Stop> {
    let Some(project) = target.project.str() else {
        return Err(Stop::Crash(text::j("the \"path\" argument must be of type string")));
    };
    let bus = paths::join(&[project, &text::j(".comm"), &text::j("bin"), &text::j("comm.mjs")]);
    if !files::exists(&bus) {
        return die(cat!["no bus at ", bus, " — is ", project, " installed?"]);
    }
    let asked = starter::run(starter::tool(&bus, &[&text::j("who"), &text::j("--json")], Some(project)), starter::limit(5000));
    let state = json::parse(&asked.out);
    let agents = state.as_ref().and_then(|s| s.at("agents")).filter(|a| a.truthy());
    let row = agents.and_then(|a| crate::js::prop(Some(a), &target.agent)).filter(|r| r.truthy());
    let Some(row) = row else { return die(cat![project, "'s bus does not know an agent called ", target.agent_json]) };
    let pids: Vec<&Value> = match row.at("pids").filter(|p| p.truthy()) {
        None => Vec::new(),
        Some(Value::Arr(a)) => a.0.iter().collect(),
        Some(Value::Str(s)) if !s.is_empty() => return Err(Stop::Crash(text::j("pids.filter is not a function"))),
        Some(_) => Vec::new(),
    };
    if pids.is_empty() {
        // not an error, and not a silent success either: the file is already written and is the artifact
        return answer(3, cat![target.agent, " is not running in ", project, " — nothing rung. The file is written and waits: ", target.file, "\n"]).map(Err);
    }
    // NEVER MYSELF (A168)
    let mine = registry::own_session();
    let others: Vec<Value> = pids.iter().filter(|p| !matches!(p, Value::Num(n) if *n == mine)).map(|p| (*p).clone()).collect();
    if others.is_empty() {
        let sheet = paths::join(&[&target.chan, &text::j("peer.json")]);
        return die(cat![
            target.agent, " of ", project, " is THIS session (pid ", mine, "): a bell to yourself would type into your own turn. Name the peer's project (--project, or ",
            sheet, "); an agent of your own project is written to with comm.mjs send"
        ]);
    }
    Ok(Ok(Found { others, all: pids.len(), mine }))
}

/// The session that is rung: its pid as the bus gave it, and its window.
struct Chosen {
    pid: Value,
    win: Window,
    how: &'static str,
}

/// Which of the peer's sessions has a window that is not this one's; a refusal says why there is none.
fn placed(target: &Peer, found: &Found, wins: &[Window]) -> Result<Chosen, Stop> {
    let mine = agent::resolve_window(found.mine, wins);
    // mine only if I am its foreground process
    let in_mine = |w: &Window| match &mine {
        Resolved::Found { win, how } if *how == "foreground process" => {
            w.sock == win.sock && match (&w.id, &win.id) {
                (None, None) => true,
                (Some(a), Some(b)) => a.same(b),
                _ => false,
            }
        }
        _ => false,
    };
    let mut there: Vec<Chosen> = Vec::new();
    let mut whys: Vec<Js> = Vec::new();
    for pid in &found.others {
        match agent::resolve_window(registry::number(Some(pid)), wins) {
            Resolved::Found { win, how } => there.push(Chosen { pid: pid.clone(), win, how }),
            Resolved::No { why } => whys.push(why),
        }
    }
    if let Some(i) = there.iter().position(|x| !in_mine(&x.win)) {
        return Ok(there.swap_remove(i)); // no panic: a position just found
    }
    let project = js::shown(Some(&target.project)).map_err(crash)?;
    let window = terminal::words().window;
    if !there.is_empty() {
        let outside = if there.len() < found.others.len() {
            let none = listed(found.others.iter().filter(|p| !there.iter().any(|x| x.pid.same(p))))?;
            cat![", and pid ", none, " is in no ", window]
        } else {
            Js::new()
        };
        let pids = listed(there.iter().map(|x| &x.pid))?;
        return die(cat![
            target.agent, " of ", project, " (pid ", pids, ") is in THIS session's own window: the bell would type into your own turn", outside,
            ". Nothing else to ring; if you started it, hand it the path yourself. The file is written and waits: ", target.file
        ]);
    }
    let pids = listed(found.others.iter())?;
    let too = if found.others.len() < found.all { cat!["; this session (pid ", found.mine, ") is on that inbox too and is never rung"] } else { Js::new() };
    die(cat!["could not resolve a ", window, " for ", target.agent, " (pid ", pids, "): ", text::join(&whys, "; "), too])
}

/// `seen` of alreadyRead: the stamp of the read, or why it cannot be said.
fn seen(pid: f64, target: &Peer) -> Result<Option<Seen>, Stop> {
    let hit = registry::lookup(pid).map_err(crash)?;
    if !json::truthy(hit.at("ok")) {
        return Ok(Some(Seen::Unknown(js::shown(hit.at("why")).map_err(crash)?)));
    }
    let Some(transcript) = hit.at("transcript").and_then(Value::str) else {
        return Ok(Some(Seen::Unknown(text::j("its transcript cannot be read (ERR_INVALID_ARG_TYPE)"))));
    };
    let host = host::rung_of(&text::number(pid));
    Ok(already_read(transcript, &target.file, &|row| host.row_verdict(row)))
}

/// The record of a ring, consulted by the next run. One that cannot be written changes nothing.
fn note(quiet: &[u16], target: &Peer, pid: &Value) {
    let mut o = Obj::new();
    o.put("at", Value::Str(time::to_iso(time::now_ms())));
    o.put("peer", Value::Str(target.peer.clone()));
    o.put("agent", target.agent_value.clone());
    o.put("pid", pid.clone());
    o.put_str("ref", &target.file);
    if let Some(line) = json::stringify(&Value::Obj(o), 0) {
        let _ = files::write(quiet, &cat![line, "\n"]);
    }
}

pub(super) fn ring(line: &Line, target: &Peer) -> Result<Said, Stop> {
    let found = match found(target)? {
        Ok(found) => found,
        Err(said) => return Ok(said),
    };
    let wins = terminal::windows().map_err(crash)?;
    let rung = placed(target, &found, &wins)?;
    let pid = registry::number(Some(&rung.pid));
    let pid_said = js::shown(Some(&rung.pid)).map_err(crash)?;
    let (name, file) = (&target.agent, &target.file);
    let not = |why: Js| answer(3, cat!["○ ", name, " (pid ", pid_said, "): ", why, ". The file is written and waits: ", file, "\n"]);

    // RULE 6, wake's: never into a running turn. Busy is neither rung nor recorded, so the next run looks again.
    let turn = read::read_turn(pid).map_err(crash)?;
    if turn.state == "busy" {
        let dialog = if agent::runtime_waiting(pid) { ", and a dialog waits for the owner to answer it" } else { "" };
        return answer(3, cat!["○ ", name, " (pid ", pid_said, ") is mid-turn — not rung", dialog, " (", turn.why, "). The file is written and waits: ", file, "\n"]);
    }
    let turn_note = match turn.state {
        "unknown" => cat![" · turn state unknown (", turn.why, "), rung as before"],
        "ending" => text::j(" · its reply had just ended"),
        _ => Js::new(),
    };

    let quiet = paths::join(&[&target.chan, &text::j(".last-bell.json")]);
    let prev = files::read(&quiet).ok().and_then(|b| json::parse(&b)).filter(Value::truthy);
    let since = match &prev {
        Some(prev) => time::now_ms() - time::date_parse(&js::shown(prev.at("at")).map_err(crash)?).unwrap_or(f64::NAN),
        None => f64::INFINITY,
    };
    if since < QUIET_MS && !line.has("--force") {
        return answer(3, cat!["rung ", text::round(since / 1000.0), "s ago (quiet period ", QUIET_MS / 1000.0, "s) — not ringing. --force overrides.\n"]);
    }

    // ALREADY READ, NOT RUNG (A169): the last gate before anything is typed.
    let mut read_note = Js::new();
    if found.others.len() == 1 && turn.state != "unknown" && !line.has("--force") {
        match seen(pid, target)? {
            Some(Seen::At(at)) => {
                let c = stamps::clock(at);
                return answer(3, cat![
                    "○ ", name, " (pid ", pid_said, "): not rung, already read at ", c.ymd, " ", c.hms, " - a tool call of that session, made after the file was last ",
                    "written, was answered with its whole text (its transcript). A file written again rings; --force rings anyway. The file is written and was read: ", file, "\n"
                ]);
            }
            Some(Seen::Unknown(why)) => read_note = cat![" · not known whether it has read the file (", why, "), rung as before"],
            None => {}
        }
    }

    let window = rung.win.id_text();
    if line.has("--dry-run") {
        return answer(0, cat!["would ring ", name, " (pid ", pid_said, ") in window ", window, " on ", rung.win.sock, " — ", rung.how, turn_note, read_note, "\n  ", target.said, "\n"]);
    }
    // RULE 9: one typist at a window, whichever project's bell it is. Held to the end of this function.
    let _held = match lock::hold_keyboard(&rung.win.sock, &window, &cat!["the exchange bell of ", target.peer]) {
        Ok(held) => held,
        Err(holder) => return not(cat!["not rung, ", holder, " is typing into its window right now"]),
    };
    // RULE 8: never into somebody's words. The screen, read now; not recorded, so the next run looks again.
    let mut w = Live { win: &rung.win, host: host::rung_of(&text::number(pid)) };
    let mut rest = w.read();
    let own = |s: &reading::Reading| bus::bus_text(s.text.as_deref().unwrap_or_default(), reading::may_hide(s)).is_some();
    let mut wiped = None;
    if !rest.ok && rest.typed && own(&rest) {
        wiped = Some(typing::erase_own(&mut w, &own, &Erasing::default()));
        rest = w.read();
    }
    let said_why = |why: &Option<Js>| why.clone().unwrap_or_else(|| text::j("undefined"));
    // what its own erase said, not "a person typing"
    if let Some(wiped) = wiped.filter(|e| !e.erased && !rest.ok) {
        return not(cat!["not rung - the bus's own text is in its box and could not be erased (", said_why(&wiped.why), ")"]);
    }
    if !rest.ok {
        let what = if rest.typed { text::j("text is on its input line (a person typing, or a draft left there)") } else { said_why(&rest.why) };
        return not(cat!["not rung, its input is not at rest - ", what]);
    }
    let p = typing::type_and_prove(&mut w, &target.said, Typing::default());
    if !p.typed {
        return die(said_why(&p.why));
    }
    if !p.taken && !p.unproved {
        return not(cat!["not rung - ", said_why(&p.why)]);
    }
    note(&quiet, target, &rung.pid);
    let unproved = if p.unproved { cat![" · NOT PROVED: ", said_why(&p.why)] } else { Js::new() };
    answer(0, cat!["● rang ", name, " (pid ", pid_said, ") in window ", window, " — ", rung.how, turn_note, read_note, unproved, "\n  ref: ", file, "\n"])
}
