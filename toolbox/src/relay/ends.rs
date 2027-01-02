//! A relay's record: how it is written, what it says it got to, and how it ends when its watcher does not write that end
//! (the reaper, the keeper). And the telling of its own agent.

use crate::config::{self, Config};
use crate::json::{self, Arr, Obj, Value};
use crate::names::AGENT_VAR;
use crate::procs::{self, Limits};
use crate::records::{self, is_watcher, string, whole_pid};
use crate::text::{self, Js};
use crate::wake::agent::notify_owner;
use crate::wake::read::read_turn;
use crate::{files, host, js, ours, paths, registry, time, Fail};
use std::io::{Read, Write};
use std::time::Duration;

/// A watcher's death is looked for this long after its arming at least.
const REAP_AFTER_MS: f64 = 30_000.0;
const LOG_MAX: usize = 512 * 1024;
const REAP_LOG_MAX: usize = 256 * 1024;
/// A refusal wakes its agent at most this often in an hour, with no relay between.
const WAKES_AN_HOUR: usize = 3;
/// The last phase of a relay that happened.
pub const DONE: &str = "relayed - its prompt taken by the fresh session";
pub const GUARD_AGAIN_PHASE: &str = "waiting to read its guard again";
pub const NOTHING: &str = "nothing was typed";

/// `p` with its `.json` end swapped.
fn beside(p: &[u16], ext: &str) -> Js {
    match p.strip_suffix(text::j(".json").as_slice()) {
        Some(stem) => cat![stem, ext],
        None => p.to_vec(),
    }
}

pub fn log_path(p: &[u16]) -> Js {
    beside(p, ".log.jsonl")
}

pub fn err_path(p: &[u16]) -> Js {
    beside(p, ".err")
}

pub fn lock_path(p: &[u16]) -> Js {
    cat![p, ".reap"]
}

/// `!!rec[k]`
pub fn set(rec: &Value, k: &str) -> bool {
    rec.at(k).is_some_and(Value::truthy)
}

/// `rec[k] != null`
pub fn there(rec: &Value, k: &str) -> bool {
    !matches!(rec.at(k), None | Some(Value::Null))
}

pub fn said(rec: &Value, k: &str) -> Js {
    js::shown(rec.at(k)).unwrap_or_default()
}

/// `rec[k] ?? "?"`
fn or_else(rec: &Value, k: &str, other: &str) -> Js {
    if there(rec, k) {
        said(rec, k)
    } else {
        text::j(other)
    }
}

/// A record that says it ENDED: relayed, refused or cancelled.
pub fn ended(rec: &Value) -> bool {
    rec.truthy() && (there(rec, "relayed") || set(rec, "ended_at"))
}

/// One line appended, after the file is cut to its newer half (in bytes, on a line) past `max`; a torn last line is closed.
fn append_bounded(p: &[u16], line: &[u16], max: usize) {
    let mut line = text::lossy(line).into_bytes();
    if let Ok(b) = files::read(p) {
        if b.len() > max {
            let from = b.len() - max / 2;
            let cut = b.get(from..).and_then(|t| t.iter().position(|&c| c == b'\n'));
            let kept = cut.and_then(|at| b.get(from + at + 1..)).unwrap_or_default();
            let _ = std::fs::write(files::os(p), kept);
        } else if b.last().is_some_and(|&c| c != b'\n') {
            line.insert(0, b'\n'); // no panic: at the start
        }
    }
    let _ = std::fs::OpenOptions::new().append(true).create(true).open(files::os(p)).and_then(|mut f| f.write_all(&line));
}

fn one_line(v: &Value) -> Js {
    cat![json::stringify(v, 0).unwrap_or_default(), "\n"]
}

pub fn log_end(record: &[u16], rec: &Value) {
    let line = one_line(&records::merged(Some(rec.clone()), vec![("logged_at", Value::Str(records::now()))]));
    append_bounded(&log_path(record), &line, LOG_MAX);
}

/// Does the log already hold this end, by its arming's `armed_at` and its `ended_at`?
pub fn end_logged(record: &[u16], rec: &Value) -> bool {
    let Ok(log) = files::read_text(&log_path(record)) else { return false };
    let mut rows = text::split(&log, '\n').filter(|l| !l.is_empty());
    let found = rows.any(|l| {
        json::parse(text::lossy(l).as_bytes()).is_some_and(|o| !matches!(o, Value::Null) && registry::strict(o.at("armed_at"), rec.at("armed_at")) && registry::strict(o.at("ended_at"), rec.at("ended_at")))
    });
    found
}

/// The record's one lock, stale past a minute. Dropped when this goes, and only when it is still ours.
pub struct RecordLock(Js);

impl RecordLock {
    /// `wait_ms`: how long to wait for a live holder.
    pub fn take(record: &[u16], wait_ms: f64) -> Option<RecordLock> {
        let lock = lock_path(record);
        let until = time::now_ms() + wait_ms;
        for _ in 0..2000 {
            match std::fs::OpenOptions::new().write(true).create_new(true).open(files::os(&lock)) {
                Ok(mut f) => {
                    let _ = write!(f, "{}", std::process::id());
                    return Some(RecordLock(lock));
                }
                Err(e) if e.kind() != std::io::ErrorKind::AlreadyExists => return None,
                Err(_) => {}
            }
            if let Ok(m) = files::stat(&lock) {
                let age = m.modified().ok().and_then(|t| t.elapsed().ok());
                if age.is_some_and(|a| a >= Duration::from_secs(60)) && files::remove(&lock).is_ok() {
                    continue;
                }
            }
            if time::now_ms() >= until {
                return None;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        None
    }
}

impl Drop for RecordLock {
    fn drop(&mut self) {
        let mine = std::process::id().to_string();
        if files::read_text(&self.0).is_ok_and(|now| text::eq(&now, &mine)) {
            let _ = files::remove(&self.0);
        }
    }
}

/// A record nobody will ever end: not relayed, not ended, armed long enough ago, and no watcher of it alive.
fn orphaned(rec: &Value, record: &[u16]) -> bool {
    let Some(armed) = rec.at("armed_at").and_then(Value::str) else { return false };
    rec.truthy()
        && !there(rec, "relayed")
        && !set(rec, "ended_at")
        && time::date_parse(armed).is_some_and(|t| time::now_ms() - t > REAP_AFTER_MS)
        && !is_watcher(rec.at("relay_pid"), record)
}

/// Does the session that armed it still run?
pub fn session_lives(pid: Option<&Value>) -> bool {
    whole_pid(pid).is_some_and(|p| host::is_session(&records::argv0(p)))
}

pub struct Reached {
    pub where_: Js,
    pub en: Js,
    pub fr: Js,
}

/// How far a record says it got, and what was typed.
pub fn reached(rec: &Value) -> Reached {
    let fresh = host::words().fresh;
    let at = |k: &str| if set(rec, k) { cat![" (", said(rec, k), ")"] } else { Js::new() };
    let where_ = if set(rec, "phase") {
        cat!["while ", said(rec, "phase"), at("phase_at")]
    } else if set(rec, "prompt") {
        text::j("after the first prompt's Enter")
    } else if set(rec, "clear") {
        cat!["after the ", fresh]
    } else if set(rec, "box_wait_since") {
        cat!["while it waited for the box", at("box_wait_since")]
    } else if set(rec, "turn_ended_at") {
        cat!["after the turn that armed it ended", at("turn_ended_at")]
    } else {
        text::j("before the turn that armed it ended")
    };
    let keys = rec.at("keys_sent").filter(|k| k.truthy());
    let kinds: Option<&Arr> = keys.and_then(|k| match k.at("kinds") {
        Some(Value::Arr(a)) => Some(a),
        _ => None,
    });
    let clear = rec.at("clear").filter(|c| c.truthy());
    let pair = |en: Js, fr: Js| (en, fr);
    let nothing = || pair(text::j(NOTHING), text::j("rien n'a été tapé"));
    let sent_and_entered = || pair(cat![fresh, " and the first prompt were typed and an Enter pressed after it: the fresh session may be at work"], cat!["le ", fresh, " et sa phrase sont partis, la session neuve travaille peut-être"]);
    let taken = || pair(cat![fresh, " was typed and taken: a fresh session waits, its first prompt never typed"], cat!["le ", fresh, " est parti, la session neuve attend sans sa phrase"]);
    let unproved = || pair(cat![fresh, " was typed, not proved taken"], cat!["le ", fresh, " a été tapé, sans preuve qu'il est parti"]);
    let (en, fr) = if let Some(kinds) = kinds {
        let has = |k: &str| kinds.0.iter().any(|v| v.is(k));
        if kinds.0.is_empty() {
            nothing()
        } else if has("prompt") {
            if keys.and_then(|k| k.at("enter_after_prompt")).is_some_and(Value::truthy) {
                sent_and_entered()
            } else {
                pair(cat![fresh, " was typed, then the first prompt with no Enter after it: it may sit in the box"], cat!["le ", fresh, " est parti, sa phrase est peut-être restée dans la saisie"])
            }
        } else if has(fresh) {
            if clear.and_then(|c| c.at("cleared")).is_some_and(Value::truthy) {
                taken()
            } else {
                unproved()
            }
        } else {
            let list: Vec<Js> = kinds.0.iter().map(|v| if matches!(v, Value::Null) { Js::new() } else { js::shown(Some(v)).unwrap_or_default() }).collect();
            pair(cat!["nothing of its own was typed; keys were sent to erase the bus's text from the box (", text::join(&list, ", "), ")"], text::j("rien de lui n'a été tapé ; des touches ont effacé un texte du bus"))
        }
    } else if set(rec, "prompt") {
        pair(cat![fresh, " and the first prompt were typed and its Enter pressed: the fresh session may be at work"], cat!["le ", fresh, " et sa phrase sont partis, la session neuve travaille peut-être"])
    } else if clear.and_then(|c| c.at("typed")).is_some_and(Value::truthy) {
        if clear.and_then(|c| c.at("cleared")).is_some_and(Value::truthy) {
            taken()
        } else {
            unproved()
        }
    } else if set(rec, "box_wait_since") {
        pair(text::j("nothing was typed, as far as its record says (it waited for its box)"), text::j("rien n'a été tapé, d'après son enregistrement"))
    } else {
        nothing()
    };
    Reached { where_, en, fr }
}

/// `{ fresh_note }`: what the fresh session is told when its relay ended after the clear without proving its prompt.
pub fn fresh_note(rec: &Value, agent: &[u16]) -> Js {
    let fresh = host::words().fresh;
    let raw = if there(rec, "say") { said(rec, "say") } else { Js::new() };
    let spaced: Js = raw.iter().map(|&c| if c <= 0x1f || (0x7f..=0x9f).contains(&c) { 0x20 } else { c }).collect();
    let say = text::trim(&spaced);
    let quoted = if say.len() > 400 {
        let mut cut = text::head(&say, 400).to_vec();
        if cut.last().is_some_and(|c| (0xd800..=0xdbff).contains(c)) {
            cut.pop();
        }
        cat!["\"", cut, "...\" (cut: the whole is \"say\" in its record)"]
    } else {
        cat!["\"", say, "\""]
    };
    cat![
        "A RELAY OF YOURS CLEARED THIS SESSION AND DID NOT PROVE ITS FIRST PROMPT. The relay armed at ", said(rec, "armed_at"), " typed its ", fresh, ": ",
        "this is the fresh session. It ended before it could prove that its first prompt reached you: that prompt may be lost, late, or still in your ",
        "box. It said: ", quoted, ". If you have had it or already have that work in hand, do not start it over. If not, it is yours to do, mail handled or ",
        "not; if a person has given you something else, that comes first, and tell them this one waits. If you armed a close in this turn, this ",
        "notice cancelled it: arm it again. Its record, from the project's root: .comm/relay/", agent, ".json"
    ]
}

/// The wakes of the refusals of the last hour.
pub fn woken_lately(rec: &Value) -> Vec<Value> {
    match rec.at("woken") {
        Some(Value::Arr(a)) => a.0.iter().filter(|t| time::date_parse(&js::shown(Some(t)).unwrap_or_default()).is_some_and(|at| time::now_ms() - at < 3_600_000.0)).cloned().collect(),
        _ => Vec::new(),
    }
}

/// Onto the record only when it is still this arming's and this end's.
fn onto_its_end(record: &[u16], armed: Option<&Value>, ended_at: Option<&Value>, more: Vec<(&str, Value)>) {
    let Some(now) = records::read(record) else { return };
    if registry::strict(now.at("armed_at"), armed) && registry::strict(now.at("ended_at"), ended_at) {
        let _ = records::write_whole(record, &records::merged(Some(now), more));
    }
}

fn six_hex() -> Js {
    let mut bytes = [0u8; 3];
    if std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut bytes)).is_err() {
        let [a, b, c, _] = std::process::id().to_le_bytes();
        bytes = [a, b, c];
    }
    text::j(&bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())
}

/// A word of a command line, quoted when it is not plain.
fn shell_word(w: &[u16]) -> Js {
    let plain = |&c: &u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b"_./-".contains(&b));
    if !w.is_empty() && w.iter().all(plain) {
        return w.to_vec();
    }
    sq(w)
}

/// `'...'` for a shell, whatever it holds.
pub fn sq(w: &[u16]) -> Js {
    let mut out = text::j("'");
    for &c in w {
        match c {
            0x27 => out.extend(text::j("'\\''")),
            c => out.push(c),
        }
    }
    out.push(0x27);
    out
}

fn own_wake(root: &[u16], agent: &[u16]) -> std::process::Command {
    let mut c = ours::own("wake");
    c.arg("--root").arg(files::os(root)).arg("--agent").arg(files::os(agent)).current_dir(files::os(root));
    c
}

/// The agent's own mail and ring: None when nobody is there to wake, else what was done, for the record. Its inbox file is
/// written here, not by `comm send`: the bus refuses a sender that is its own recipient.
pub fn wake_refused(root: &[u16], cfg: Option<&Config>, agent: &[u16], record: &[u16], rec: &Value, reason: &[u16]) -> Result<Option<Js>, Fail> {
    let Some(cfg) = cfg.filter(|c| c.has_agent(agent)) else { return Ok(None) };
    if !session_lives(rec.at("session")) {
        return Ok(None);
    }
    if read_turn(whole_pid(rec.at("session")).unwrap_or(0.0))?.state == "busy" {
        return Ok(Some(text::j("not sent: mid-turn, its Stop says it")));
    }
    // the turn that has just closed may have read this record already, ended, while the owner was being told
    if records::read(record).is_some_and(|n| registry::strict(n.at("armed_at"), rec.at("armed_at")) && set(&n, "told_at")) {
        return Ok(Some(text::j("not sent: its Stop has said it")));
    }
    let woken = woken_lately(rec);
    if woken.len() >= WAKES_AN_HOUR {
        return Ok(Some(cat!["not sent: woken ", woken.len(), " times within the hour"]));
    }
    let at = records::now();
    let r = reached(rec);
    let ended_as = if set(rec, "refused") { "refused" } else { "cancelled" };
    let file = beside(record, ".refused.md");
    let dir = paths::join(&[root, &text::j(".comm"), &text::j("inbox"), agent]);
    let stamp: Js = at.iter().map(|&c| if c == 0x3a || c == 0x2e { 0x2d } else { c }).collect();
    let id = cat![stamp, "-", six_hex()];
    // the command FROM THE AGENT'S OWN FOLDER, on this one message: a bare `dismiss` also took a brief that had landed since
    let folder = cfg.dir_of(agent).cloned().unwrap_or_else(|| text::j("."));
    let home = config::resolve(&[root, &folder]);
    let bus = paths::relative(&home, &config::resolve(&[root, &text::j(".comm"), &text::j("bin"), &text::j("comm.mjs")]));
    let dismiss = cat!["node ", shell_word(&bus), " dismiss --id ", id];
    let note = if set(rec, "fresh_note") {
        cat![said(rec, "fresh_note"), "\n"]
    } else {
        cat![
            "If your session began after that (a new window, a ", host::words().fresh, " by hand), this was the relay of the session before you: clear this mail, nothing else to do.\n\n",
            "If your handoff still stands: put right what stopped it, clear this mail (an arming is refused while mail waits; from ",
            "your folder: ", dismiss, "), and arm it again as the last act of a turn. If you mean to stay, say so and end.\n"
        ]
    };
    let last = if woken.len() == WAKES_AN_HOUR - 1 {
        text::j("\nThis is the last such letter within the hour: if your relay is refused again in that time, with no relay between, nothing is mailed or rung - your owner is told, and you read it at the end of your next turn.\n")
    } else {
        Js::new()
    };
    let letter = cat![
        "# Your relay was ", ended_as, "\n\nThe relay you armed at ", said(rec, "armed_at"), " (window ", or_else(rec, "window", "?"), ") ended at ", said(rec, "ended_at"), ", ", r.where_, ": ", reason, "\n\n",
        "- **What it typed**: ", r.en, ".\n\n", note, last,
        "\nIts record, from the project's root: .comm/relay/", agent, ".json\n"
    ];
    let mail = || -> Result<(), Fail> {
        files::write(&file, &letter)?;
        files::mkdirs(&dir)?;
        let temporary = paths::join(&[&dir, &cat![".", id, ".tmp"]]);
        let mut m = Obj::new();
        m.put_str("id", &id);
        m.put("from", string("relay.mjs"));
        m.put_str("to", agent);
        m.put("kind", string("fyi"));
        m.put_str("ref", &paths::relative(&home, &file));
        m.put_str("refPath", &paths::relative(root, &file));
        m.put_str("note", text::head(&cat!["your relay was ", ended_as, ": ", r.en], 200));
        m.put_str("ts", &at);
        m.put("to_state", Value::Null);
        files::write(&temporary, &json::stringify(&Value::Obj(m), 2).unwrap_or_default())?;
        files::rename(&temporary, &paths::join(&[&dir, &cat![id, ".json"]]))
    };
    if let Err(e) = mail() {
        return Ok(Some(cat!["not sent: ", e.msg]));
    }
    // ONE TELLING: `told_at` BEFORE the ring - the turn it starts must not hear this again from its Stop hook
    let write = |more: Vec<(&str, Value)>| onto_its_end(record, rec.at("armed_at"), rec.at("ended_at"), more);
    let mut wakes = woken.clone();
    wakes.push(Value::Str(at.clone()));
    write(vec![("told_at", Value::Str(at.clone())), ("woken", Value::Arr(Arr(wakes)))]);
    // THE RING'S RESULT IS READ: anything but a ring, or one already left looking, starts one `--until-rung`
    let mut first = own_wake(root, agent);
    first.arg("--json");
    let w = procs::spawn_sync(first, Limits::read(Duration::from_millis(10_000)));
    let mine: Vec<Value> = match json::parse(&w.stdout).as_ref().and_then(|j| j.at("results")) {
        Some(Value::Arr(a)) => a.0.iter().filter(|x| x.at("agent").and_then(Value::str).is_some_and(|a| a == agent)).cloned().collect(),
        _ => Vec::new(),
    };
    let has = |x: &Value, k: &str| x.at(k).is_some_and(Value::truthy);
    let mut ring = if mine.iter().any(|x| has(x, "sent") && !has(x, "unproved")) {
        Some(text::j("rung"))
    } else if mine.iter().any(|x| has(x, "looking")) {
        Some(text::j("looked for: its ring left one looking"))
    } else {
        None
    };
    if ring.is_none() {
        let mut again = own_wake(root, agent);
        again.arg("--until-rung");
        if records::detach(&again, None).is_some() {
            let why = match mine.first().and_then(|x| x.at("why")).filter(|w| w.truthy()) {
                Some(w) => js::shown(Some(w))?,
                None => text::j("wake.mjs gave no answer for it"),
            };
            ring = Some(cat!["looked for: not rung (", why, "), one started here"]);
        }
    }
    // `woken` counts a ring that happened or is being looked for, never one that is neither
    write(match ring {
        Some(ring) => vec![("ring", Value::Str(ring))],
        None => vec![("ring", string("not rung, and nobody could be started to look")), ("woken", Value::Arr(Arr(woken)))],
    });
    Ok(Some(text::j("sent")))
}

// ── a watcher gone without writing its end ──────────────────────────────────────────────────────────────────────────

pub fn reap_log(root: &[u16], more: Vec<(&str, Value)>) {
    let mut all = vec![("at", Value::Str(records::now())), ("pid", Value::Num(f64::from(std::process::id())))];
    all.extend(more);
    append_bounded(&paths::join(&[root, &text::j(".comm"), &text::j("relay"), &text::j("reap.log")]), &one_line(&records::merged(None, all)), REAP_LOG_MAX);
}

/// The last lines of a watcher's stderr.
pub fn err_tail(record: &[u16]) -> Js {
    let all = files::read_text(&err_path(record)).unwrap_or_default();
    let lines: Vec<&[u16]> = text::split(&all, '\n').filter(|l| !text::trim(l).is_empty()).collect();
    let last: Vec<Js> = lines.iter().skip(lines.len().saturating_sub(8)).map(|l| l.to_vec()).collect();
    let joined = text::join(&last, "\n");
    joined.get(joined.len().saturating_sub(1500)..).unwrap_or_default().to_vec()
}

/// How a keeper saw its watcher end: in English, and for the owner.
pub struct How {
    pub en: Js,
    pub fr: Js,
}

pub struct Reap<'a> {
    pub root: &'a [u16],
    pub cfg: &'a Config,
    pub agent: &'a [u16],
    pub record: &'a [u16],
    pub by: Js,
}

/// End a record whose watcher ended without doing it. `keeper`: how it ended, and the arming the keeper was started for.
pub fn reap_one(r: &Reap, keeper: Option<(&How, &[u16])>) -> Result<Option<Value>, Fail> {
    let Some(_lock) = RecordLock::take(r.record, if keeper.is_some() { 5000.0 } else { 0.0 }) else { return Ok(None) };
    let Some(rec) = records::read(r.record) else { return Ok(None) };
    let orphan = match keeper {
        // the KEEPER's own arming's record, never the next one's
        Some((_, armed)) => {
            rec.truthy() && !there(&rec, "relayed") && !set(&rec, "ended_at") && !armed.is_empty() && rec.at("armed_at").and_then(Value::str).is_some_and(|a| a == armed)
        }
        None => orphaned(&rec, r.record),
    };
    if !orphan {
        return Ok(None);
    }
    let err = err_tail(r.record);
    let got = reached(&rec);
    let seen = records::now();
    let gone = !session_lives(rec.at("session"));
    let mut more: Vec<(&str, Value)> = Vec::new();
    if let Some(t) = rec.at("new_transcript").and_then(Value::str).filter(|t| !t.is_empty()) {
        more.push(("new_transcript", Value::Str(t.clone())));
        more.push(("fresh_note", Value::Str(fresh_note(&rec, r.agent))));
    }
    let refused = if gone {
        cat!["its session (pid ", or_else(&rec, "session", "?"), ") is gone, and its watcher with it - nobody waits on this relay"]
    } else {
        let how = keeper.map_or_else(|| text::j("is gone"), |(h, _)| h.en.clone());
        cat!["its watcher (pid ", or_else(&rec, "relay_pid", "none"), ") ", how, " and wrote nothing about why, ", got.where_, " - ", got.en, ". Nothing was retried"]
    };
    let mut died = Obj::new();
    died.put("seen_at", Value::Str(seen.clone()));
    died.put_str("by", &r.by);
    died.put("pid", rec.at("relay_pid").cloned().unwrap_or(Value::Null));
    if let Some((h, _)) = keeper {
        died.put_str("how", &h.en);
    }
    if !err.is_empty() {
        died.put_str("stderr", &err);
    }
    if gone {
        died.put("session_gone", Value::Bool(true));
    }
    more.extend([("relayed", Value::Bool(false)), ("relay_pid", Value::Null), ("ended_at", Value::Str(seen.clone())), ("refused", Value::Str(refused)), ("died", Value::Obj(records::copy(&died)))]);
    let out = records::merged(Some(rec.clone()), more);
    records::write_whole(r.record, &out)?;
    log_end(r.record, &out);
    if gone {
        return Ok(Some(out));
    }
    let how_fr = keeper.map_or_else(Js::new, |(h, _)| cat![", ", h.fr]);
    let line = cat!["son relais est mort sans un mot", how_fr, " (", got.fr, ") - fenêtre ", or_else(&rec, "window", "?")];
    let mut told = Obj::new();
    told.put("owner", notify_owner(r.root, Some(r.cfg.value()), r.agent, &line, None));
    // THE LEADER: a file of its own, a `blocked` letter signed by the agent (sent as the leader), and a ring
    let leader = r.cfg.at("leader").and_then(Value::str).filter(|l| !l.is_empty() && r.agent != l.as_slice() && r.cfg.has_agent(l));
    if let Some(leader) = leader {
        told.put("leader", Value::Str(tell_leader(r, leader, &rec, keeper.map(|k| k.0), &seen, &got, &err)));
    }
    // AND ITS AGENT, the leader's own included: nobody else would wake it
    let refused = said(&out, "refused");
    let agent_told = match wake_refused(r.root, Some(r.cfg), r.agent, r.record, &out, &refused) {
        Ok(Some(did)) => Value::Str(did),
        Ok(None) => Value::Null,
        Err(e) => Value::Str(cat!["not sent: ", e.msg]),
    };
    told.put("agent", agent_told);
    died.put("told", Value::Obj(told));
    onto_its_end(r.record, out.at("armed_at"), out.at("ended_at"), vec![("died", Value::Obj(died))]);
    Ok(Some(out))
}

fn tell_leader(r: &Reap, leader: &[u16], rec: &Value, how: Option<&How>, seen: &[u16], got: &Reached, err: &[u16]) -> Js {
    let agent = r.agent;
    let file = beside(r.record, ".died.md");
    let fence = text::j("```");
    let quoted = if err.is_empty() {
        text::j("nothing.\n")
    } else {
        let mut safe = Js::new();
        let mut rest = err;
        while !rest.is_empty() {
            match rest.strip_prefix(fence.as_slice()) {
                Some(after) => {
                    safe.extend(text::j("'''"));
                    rest = after;
                }
                None => {
                    safe.extend(rest.first().copied());
                    rest = rest.get(1..).unwrap_or_default();
                }
            }
        }
        cat!["\n\n", fence, "\n", safe, "\n", fence, "\n"]
    };
    let how_en = how.map_or_else(|| text::j("is gone"), |h| h.en.clone());
    let letter = cat![
        "# The relay of ", agent, " died without a word\n\n",
        "Armed at ", said(rec, "armed_at"), ", window ", or_else(rec, "window", "?"), ", session pid ", or_else(rec, "session", "?"), ". Its watcher, pid ", or_else(rec, "relay_pid", "none"), ", ",
        how_en, " and wrote nothing about why. Seen at ", seen, " (", r.by, ").\n\n",
        "- **How far it got**, from its record: ", got.where_, ".\n- **What that left in its window**: ", got.en, ".\n",
        "- **Its stderr**, last lines: ", quoted, "\n",
        "Nothing was retried. If its session is there and not mid-turn, it is mailed and rung itself (.comm/relay/", agent, ".refused.md, at most ",
        WAKES_AN_HOUR, " times in an hour); else it hears this at its next Stop. The one that armed it can arm its relay again. Its record: `.comm/relay/", agent, ".json`; every ",
        "relay of it that did not happen, this one included: `.comm/relay/", agent, ".log.jsonl` (this file holds the latest death only).\n"
    ];
    if let Err(e) = files::write(&file, &letter) {
        return cat!["not sent: ", e.msg];
    }
    let folder = r.cfg.dir_of(agent).cloned().unwrap_or_else(|| text::j("."));
    let from = config::resolve(&[r.root, &folder]);
    let note = text::head(&cat!["the relay of ", agent, " died without a word, ", got.where_, ": ", got.en], 200).to_vec();
    let mut c = ours::own("comm");
    c.args(["send".into(), files::os(leader), "--from".into(), files::os(agent), "--kind".into(), "blocked".into(), "--ref".into(), files::os(&paths::relative(&from, &file)), "--note".into(), files::os(&note)]);
    c.current_dir(files::os(r.root)).env(AGENT_VAR, files::os(leader));
    let s = procs::spawn_sync(c, Limits::read(Duration::from_millis(5000)));
    if s.status != Some(0) {
        let stderr = text::from_bytes(&s.stderr);
        let first = text::split(&text::trim(&stderr), '\n').next().map(|l| text::head(l, 160).to_vec()).unwrap_or_default();
        let status = s.status.map_or_else(|| text::j("null"), |n| cat![n]);
        return cat!["send exit ", status, ": ", first];
    }
    procs::spawn_sync(own_wake(r.root, leader), Limits::ignored(Duration::from_millis(10_000)));
    text::j("sent")
}
