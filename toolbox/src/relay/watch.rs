//! The watcher: detached, it outlives the turn that armed it, types the clear and the first prompt, proves each, and writes
//! everything it does. It runs under a keeper (`relay.rs`), which tells of the ends it cannot write itself.

use super::ends::{self, reached, GUARD_AGAIN_PHASE};
use super::{at_rest, run_guards, Seen, GRACE_MS};
use crate::config::{self, Config};
use crate::json::{self, Arr, Value};
use crate::records::{self, string, whole_pid};
use crate::terminal::{self, Sent, Window};
use crate::text::{self, Js};
use crate::wake::agent::{notify_owner, resolve_window, Live, Resolved};
use crate::wake::bus::bus_text;
use crate::wake::lock::{hold_keyboard, Held};
use crate::wake::read::{await_turn_end, clear_fresh, read_turn, Await, AwaitEnd};
use crate::wake::reading::{may_hide, owner_why, piece_of, same_text, shows, start_of, Reading};
use crate::wake::run::{box_rules, window_has_focus};
use crate::wake::typing::{erase_own, start_in_view, Erasing, Typist, Viewing};
use crate::{files, host, js, paths, registry, time, Fail};
use std::io::Write;
use std::time::Duration;

const AFTER_TURN_MAX_MS: f64 = 30.0 * 60_000.0;
// THE PROMPT'S ROW COMES AFTER THE SESSION'S START HOOKS HAVE ENDED, not after its Enter (bin/relay.mjs)
const CLEAR_CONFIRM_MS: f64 = 10_000.0;
const READY_MS: f64 = 15_000.0;
const TAKEN_MS: f64 = 45_000.0;
const SHOWN_MS: f64 = 5000.0;
const ENTER_LOST_MS: f64 = 3000.0;
const BOX_BACK_MS: f64 = 20_000.0;
const GUARD_AGAIN_MS: f64 = 10_000.0;

fn nap(ms: f64) {
    std::thread::sleep(Duration::from_secs_f64(ms.max(0.0) / 1000.0));
}

fn now() -> Value {
    Value::Str(records::now())
}

/// A line of the watcher's stderr, written at once: `<agent>.err`.
fn log(line: &[u16]) {
    let _ = std::io::stderr().write_all(text::lossy(&cat![line, "\n"]).as_bytes());
}

/// How the watcher's run stops before a relay: the exit, or a fault nobody caught.
enum End {
    Exit(i32),
    Threw(Fail),
}

impl From<Fail> for End {
    fn from(e: Fail) -> End {
        End::Threw(e)
    }
}

/// What a relay that did not happen says.
#[derive(Default)]
struct Stopped {
    /// the record's keys, in their order
    record: Vec<(&'static str, Value)>,
    /// what the owner may read when `refused` quotes the box
    tell: Option<Js>,
    tell_owner: Option<Js>,
    /// cancelled for a turn taken during a wait
    turned: bool,
}

impl Stopped {
    fn refused(why: Js) -> Stopped {
        Stopped { record: vec![("refused", Value::Str(why))], ..Stopped::default() }
    }
    fn cancelled(why: Js) -> Stopped {
        Stopped { record: vec![("cancelled", Value::Str(why))], ..Stopped::default() }
    }
}

struct Notes {
    path: Js,
    pid: u32,
    armed_at: Option<Value>,
    /// why the last end is not in the record
    unwritten: Option<&'static str>,
}

impl Notes {
    /// ONLY ONTO ITS OWN ARMING'S RECORD, and never over one it cannot read.
    fn add(&mut self, more: Vec<(&str, Value)>) -> Option<Value> {
        let mut prev = None;
        for i in 0..6 {
            match files::read_text(&self.path) {
                Ok(t) => match json::parse(text::lossy(&t).as_bytes()) {
                    Some(v) => {
                        prev = Some(v);
                        break;
                    }
                    None if i < 5 => log(&cat!["relay watcher ", self.pid, ": its record cannot be read (SyntaxError) - again in 20 ms"]),
                    None => {}
                },
                Err(e) if i < 5 => log(&cat!["relay watcher ", self.pid, ": its record cannot be read (", text::j(e.code.as_deref().unwrap_or("Error")), ") - again in 20 ms"]),
                Err(_) => {}
            }
            if i < 5 {
                nap(20.0);
            }
        }
        let Some(prev) = prev.filter(|p| matches!(p, Value::Obj(_) | Value::Arr(_))) else {
            self.unwritten = Some("its record could not be read");
            return None;
        };
        if !registry::strict(prev.at("armed_at"), self.armed_at.as_ref()) {
            self.unwritten = Some("its record is another arming's now");
            return None;
        }
        let next = records::merged(Some(prev), more);
        let _ = records::write_whole(&self.path, &next);
        Some(next)
    }

    /// WHERE IT IS, noted as each step starts: what a death leaves to read.
    fn phase(&mut self, what: &str, more: Vec<(&str, Value)>) {
        let mut all = vec![("phase", string(what)), ("phase_at", now())];
        all.extend(more);
        self.add(all);
    }
}

/// The window, as the relay types into it: EVERY KEY IS NOTED BEFORE IT GOES - each new kind, and the first Enter after the
/// prompt.
struct Desk<'a> {
    live: Live<'a>,
    notes: Notes,
    say: Js,
    kinds: Vec<Js>,
    enter_after_prompt: bool,
    /// the last lines of the last screen read
    tail: Option<Vec<Js>>,
}

impl Desk<'_> {
    fn look(&mut self) -> Seen {
        let seen = at_rest(self.live.win, self.live.host, self.live.win.alt);
        self.tail = seen.tail.clone();
        seen
    }

    fn put(&mut self, keys: &str) -> Sent {
        self.send(&text::j(keys))
    }
}

impl Typist for Desk<'_> {
    fn read(&mut self) -> Reading {
        self.look().reading
    }
    fn send(&mut self, typed: &[u16]) -> Sent {
        let kind = match typed {
            [0x0d] => text::j("Enter"),
            [0x01] => text::j("Ctrl+A"),
            [0x05] => text::j("Ctrl+E"),
            [0x15] => text::j("Ctrl+U"),
            t if text::eq(t, host::words().fresh) => t.to_vec(),
            t if t == self.say.as_slice() => text::j("prompt"),
            _ => text::j("text"),
        };
        let mut fresh = false;
        if !self.kinds.contains(&kind) {
            self.kinds.push(kind.clone());
            fresh = true;
        }
        if text::eq(&kind, "Enter") && self.kinds.iter().any(|k| text::eq(k, "prompt")) && !self.enter_after_prompt {
            self.enter_after_prompt = true;
            fresh = true;
        }
        if fresh {
            let mut sent = crate::json::Obj::new();
            sent.put("kinds", Value::Arr(Arr(self.kinds.iter().map(|k| Value::Str(k.clone())).collect())));
            sent.put("enter_after_prompt", Value::Bool(self.enter_after_prompt));
            self.notes.add(vec![("keys_sent", Value::Obj(sent))]);
        }
        self.live.send(typed)
    }
    fn now(&mut self) -> f64 {
        time::now_ms()
    }
    fn sleep(&mut self, ms: f64) {
        nap(ms);
    }
    fn keys(&self) -> &'static crate::host::Keys {
        self.live.keys()
    }
}

/// The watcher's whole run, and what an end of it needs.
struct Watcher {
    st: Value,
    root: Js,
    cfg: Option<Config>,
    agent: Js,
    /// the new transcript, once the clear is proved
    fresh: Option<Js>,
    /// its end is being written: a fault from here on is not a crash of the relay
    ending: bool,
    me: f64,
}

impl Watcher {
    /// A relay that did not happen: its record, its log, the owner, its agent.
    fn stop(&mut self, notes: &mut Notes, held: &mut Option<Held>, what: Stopped, code: i32) -> End {
        self.ending = true;
        let refused = what.record.iter().find(|(k, _)| *k == "refused").map(|(_, v)| js::shown(Some(v)).unwrap_or_default()).filter(|r| !r.is_empty());
        let cancelled = what.record.iter().find(|(k, _)| *k == "cancelled").map(|(_, v)| js::shown(Some(v)).unwrap_or_default());
        let mut more = what.record;
        if let Some(t) = &self.fresh {
            more.push(("new_transcript", Value::Str(t.clone())));
            more.push(("fresh_note", Value::Str(ends::fresh_note(&self.st, &self.agent))));
        }
        more.extend([("relayed", Value::Bool(false)), ("relay_pid", Value::Null), ("ended_at", now())]);
        let ended = notes.add(more.clone());
        // LOGGED EVEN WHEN NOT WRITTEN: every relay that does not happen is logged
        let logged = ended.clone().unwrap_or_else(|| {
            let mut all = more;
            if let Some(why) = notes.unwritten {
                all.push(("unwritten", string(why)));
            }
            records::merged(Some(self.st.clone()), all)
        });
        ends::log_end(&notes.path, &logged);
        let tell = what.tell.filter(|t| !t.is_empty());
        let line = match &refused {
            Some(r) => Some(cat!["son relais n'a pas eu lieu : ", tell.clone().unwrap_or_else(|| r.clone())]),
            None => what.tell_owner.filter(|t| !t.is_empty()),
        };
        if let Some(line) = line {
            let told = notify_owner(&self.root, self.cfg.as_ref().map(Config::value), &self.agent, &line, None);
            notes.add(vec![("owner_told", told)]);
        }
        // AND ITS AGENT IS WOKEN, on a refusal, and on a cancel for a turn taken during a wait
        if let (true, Some(ended)) = (refused.is_some() || what.turned, &ended) {
            *held = None; // the ring types into this window: its keyboard must be free
            let reason = tell.or(refused).or(cancelled).unwrap_or_else(|| text::j("undefined"));
            if let Ok(Some(did)) = ends::wake_refused(&self.root, self.cfg.as_ref(), &self.agent, &notes.path, ended, &reason) {
                notes.add(vec![("woke_agent", Value::Str(did))]);
            }
        }
        End::Exit(code)
    }

    fn guards(&self) -> Vec<Js> {
        match self.st.at("guards") {
            Some(Value::Arr(a)) => a.0.iter().map(|g| js::shown(Some(g)).unwrap_or_default()).collect(),
            _ => Vec::new(),
        }
    }

    fn said(&self, key: &str) -> Js {
        js::shown(self.st.at(key)).unwrap_or_default()
    }

    /// Has the transcript gained, past `from`, a row that says a turn ran?
    fn grew_busy(&self, from: usize) -> Result<bool, Fail> {
        let Ok(all) = files::read(&self.said("transcript")) else { return Ok(false) };
        let rung = host::rung_of(&text::lossy(&text::j(&text::number(self.me))));
        for l in text::lossy(&text::from_bytes(all.get(from..).unwrap_or_default())).split('\n').filter(|l| !l.is_empty()) {
            let Some(row) = json::parse(l.as_bytes()) else { continue };
            if rung.row_verdict(&row)? == Some("busy") {
                return Ok(true);
            }
        }
        Ok(false)
    }

    /// A wait is only worth it for the session it was armed in. `during` and `pendant`: what it was waiting for.
    fn still_the_same(&mut self, notes: &mut Notes, held: &mut Option<Held>, size: usize, during: &str, pendant: &str) -> Result<(), End> {
        if self.grew_busy(size)? {
            let why = cat!["the session took a turn while the relay ", text::j(during), " - nothing was typed; arm it again as the last act of a turn"];
            let owner = cat!["son relais est annulé : la session a repris pendant qu'il ", text::j(pendant)];
            let what = Stopped { tell_owner: Some(owner), turned: true, ..Stopped::cancelled(why) };
            return Err(self.stop(notes, held, what, 1));
        }
        let h = registry::lookup(self.me)?;
        if json::truthy(h.at("ok")) && !registry::strict(h.at("transcript"), self.st.at("transcript")) {
            let why = cat!["the session moved to a new transcript (a ", host::words().fresh, ") while the relay ", text::j(during), " - nothing was typed"];
            let what = Stopped { tell_owner: Some(text::j("son relais est annulé : la session a été vidée pendant qu'il attendait")), ..Stopped::cancelled(why) };
            return Err(self.stop(notes, held, what, 1));
        }
        if !files::exists(&cat!["/proc/", text::j(&text::number(self.me))]) {
            let why = cat!["the session exited while the relay ", text::j(during), " - nothing was typed"];
            return Err(self.stop(notes, held, Stopped::cancelled(why), 1));
        }
        Ok(())
    }

    /// THE GUARDS, a red one read once more. Its own phase while it waits: a new arming replaces this watcher then.
    fn proved_guards(&mut self, notes: &mut Notes, held: &mut Option<Held>, size: usize, after: &str) -> Result<Vec<Js>, End> {
        let cwd = self.said("cwd");
        let first = run_guards(&self.guards(), &cwd);
        if first.is_empty() {
            return Ok(first);
        }
        let mut again_of = crate::json::Obj::new();
        again_of.put("at", now());
        again_of.put("failed", Value::Arr(Arr(first.iter().map(|f| Value::Str(f.clone())).collect())));
        notes.phase(GUARD_AGAIN_PHASE, vec![("guard_read_again", Value::Obj(again_of))]);
        nap(GUARD_AGAIN_MS);
        let again = run_guards(&self.guards(), &cwd);
        self.still_the_same(notes, held, size, "waited to read its guard again", "attendait de relire sa garde")?;
        notes.phase(after, vec![]);
        Ok(again)
    }

    fn run(&mut self, mut notes: Notes, held: &mut Option<Held>) -> Result<(), (Notes, End)> {
        macro_rules! stop {
            ($what:expr) => {{
                let end = self.stop(&mut notes, held, $what, 1);
                return Err((notes, end));
            }};
        }
        macro_rules! tried {
            ($e:expr) => {
                match $e {
                    Ok(v) => v,
                    Err(e) => return Err((notes, End::from(e))),
                }
            };
        }
        notes.phase("waiting for the turn that armed it to end", vec![("relay_pid", Value::Num(f64::from(notes.pid)))]);
        // the turn that asked, and nothing after it
        let transcript = self.said("transcript");
        let offset = self.st.at("armed_offset").and_then(Value::number).unwrap_or(f64::NAN);
        let offset = if offset.is_nan() { 0 } else { offset.max(0.0) as u64 };
        let w = tried!(await_turn_end(&Await { pid: self.me, transcript: &transcript, offset, grace_ms: GRACE_MS, max_ms: AFTER_TURN_MAX_MS, what: "relay" }));
        match w {
            AwaitEnd::Cancel { why, .. } => stop!(Stopped::cancelled(cat![why, " - nothing was typed; arm it again at the end of the turn that is running now"])),
            AwaitEnd::Gone => stop!(Stopped::cancelled(text::j("the session exited before its turn ended - nothing was typed"))),
            AwaitEnd::Abandoned => stop!(Stopped::cancelled(cat!["the turn did not end within ", AFTER_TURN_MAX_MS / 60_000.0, " min - nothing was typed into a working session"])),
            AwaitEnd::Ended { .. } => {}
        }
        notes.phase("checking its guards and its window", vec![("turn_ended", string("the turn that asked for the relay ended")), ("turn_ended_at", now())]);
        let size = files::stat(&transcript).map_or(0, |m| m.len() as usize);
        // the handoff, proved again
        let failed = match self.proved_guards(&mut notes, held, size, "checking its guards and its window") {
            Ok(f) => f,
            Err(end) => return Err((notes, end)),
        };
        if !failed.is_empty() {
            stop!(Stopped::refused(cat!["a guard failed at the moment of the relay, so the handoff is not proved: ", text::join(&failed, "; "), " - nothing was typed"]));
        }
        // the window: still this session's, as its foreground process
        let windows = tried!(terminal::windows());
        let (window, sock) = (self.st.at("window").cloned(), self.st.at("sock").cloned());
        let win: Window = match resolve_window(self.me, &windows) {
            Resolved::Found { win, how } if how == "foreground process" && registry::strict(win.id.as_ref(), window.as_ref()) && sock.as_ref().and_then(Value::str) == Some(&win.sock) => win,
            found => {
                let what = match found {
                    Resolved::Found { win, how } => cat![how, ", window ", win.id_text()],
                    Resolved::No { why } => why,
                };
                stop!(Stopped::refused(cat!["window ", self.said("window"), " no longer runs this session as its foreground process (", what, ") - nothing was typed"]));
            }
        };
        let pid = text::lossy(&text::j(&text::number(self.me)));
        let say = self.said("say");
        let mut desk = Desk { live: Live { win: &win, host: host::rung_of(&pid) }, notes, say: say.clone(), kinds: Vec::new(), enter_after_prompt: false, tail: None };
        let done = self.typing(&mut desk, held, size, &say);
        match done {
            Ok(()) => Ok(()),
            Err(end) => Err((desk.notes, end)),
        }
    }

    /// From the box's first look to the prompt's proof.
    fn typing(&mut self, desk: &mut Desk, held: &mut Option<Held>, size: usize, say: &[u16]) -> Result<(), End> {
        let (me, fresh_word) = (self.me, host::words().fresh);
        macro_rules! stop {
            ($what:expr) => {
                return Err(self.stop(&mut desk.notes, held, $what, 1))
            };
        }
        let rules = box_rules(self.cfg.as_ref().map(Config::value));
        let wait_from = time::now_ms();
        #[derive(PartialEq)]
        enum Waited {
            No,
            Yes,
            Free,
        }
        let (mut told, mut waited, mut box_wait) = (false, Waited::No, false);
        // nobody has typed, no dialog is open, and the transcript agrees the session rests
        loop {
            let scr: Reading;
            match hold_keyboard(&self.st.at("sock").and_then(Value::str).cloned().unwrap_or_default(), &self.said("window"), &cat!["the relay of ", self.agent]) {
                Ok(hold) => {
                    *held = Some(hold);
                    let mut seen = desk.look().reading;
                    let own = (!seen.ok && seen.typed).then(|| bus_text(seen.text.as_deref().unwrap_or_default(), may_hide(&seen))).flatten();
                    if let Some(own) = own {
                        let e = erase_own(desk, &|s: &Reading| bus_text(s.text.as_deref().unwrap_or_default(), may_hide(s)).is_some(), &Erasing::default());
                        let mut o = crate::json::Obj::new();
                        o.put("at", now());
                        o.put("bells", Value::Num(own.bells as f64));
                        o.put("cut", Value::Bool(own.cut));
                        o.put("erased", Value::Bool(e.erased));
                        o.put("presses", Value::Num(e.presses as f64));
                        if let Some(why) = e.why.as_ref().filter(|w| !w.is_empty()) {
                            o.put_str("why", why);
                        }
                        desk.notes.add(vec![("erased_own", Value::Obj(o))]);
                        // presses still pending: never another erase on top of them
                        if e.stalled {
                            stop!(Stopped::refused(cat!["its box does not answer its keys (", e.why.unwrap_or_default(), ") - nothing more typed"]));
                        }
                        seen = desk.look().reading;
                    }
                    // AFTER A WAIT the clear must not land on somebody: free twice in a row, and no focus on it
                    if seen.ok && waited != Waited::No && focused(&self.st) {
                        seen = Reading::none(cat!["its window has the focus: somebody may be reading it, and what comes next is a ", fresh_word]);
                        desk.tail = None;
                        waited = Waited::Yes;
                    }
                    if seen.ok && waited != Waited::Yes {
                        break;
                    }
                    waited = if seen.ok { Waited::Free } else { Waited::Yes };
                    scr = seen;
                }
                Err(holder) => {
                    scr = Reading::none(cat![holder, " is typing into this window right now"]);
                    desk.tail = None;
                    waited = Waited::Yes;
                }
            }
            *held = None;
            if !box_wait {
                box_wait = true;
                desk.notes.phase("waiting for its box", vec![("box_wait_since", now())]);
            }
            // the handoff, proved again after a wait, outside the hold and before the look that lets the clear go
            if waited == Waited::Free {
                let stale = self.proved_guards(&mut desk.notes, held, size, "waiting for its box")?;
                if !stale.is_empty() {
                    stop!(Stopped::refused(cat!["a guard failed after the wait for the box, so the handoff is not proved: ", text::join(&stale, "; "), " - nothing was typed"]));
                }
            }
            let spent = time::now_ms() - wait_from;
            let safe = owner_why(&scr).unwrap_or_else(|| text::j("undefined"));
            if !scr.ok && spent >= rules.max_ms {
                let looked = if spent >= 60_000.0 { cat![" (looked for ", (spent / 60_000.0).round(), " min)"] } else { Js::new() };
                let why = cat!["the prompt is not at rest: ", scr.why.clone().unwrap_or_else(|| text::j("undefined")), " - nothing was typed", looked];
                let mut what = Stopped { tell: owner_why(&scr), ..Stopped::refused(why) };
                if let Some(tail) = &desk.tail {
                    what.record.push(("screen", Value::Arr(Arr(tail.iter().map(|l| Value::Str(l.clone())).collect()))));
                }
                stop!(what);
            }
            if !told && !scr.ok && spent >= rules.notify_after_ms {
                told = true;
                let line = cat!["son relais attend depuis ", (spent / 60_000.0).round(), " min : ", safe];
                let answered = notify_owner(&self.root, self.cfg.as_ref().map(Config::value), &self.agent, &line, None);
                let mut more = Vec::new();
                if let Some(w) = owner_why(&scr) {
                    more.push(("waiting_for_the_box", Value::Str(w)));
                }
                more.push(("owner_told", answered));
                desk.notes.add(more);
            }
            nap(rules.retry_ms.min((rules.max_ms - spent).max(50.0)));
            self.still_the_same(&mut desk.notes, held, size, "waited for its box", "attendait sa ligne de saisie")?;
        }
        let turn = read_turn(me)?;
        if turn.state != "idle" {
            stop!(Stopped::refused(cat!["the session reads ", turn.state, " (", turn.why, ") - nothing was typed"]));
        }
        // ITS PROGRAM, ONCE MORE: the key may have been written while this waited, and the clear is one program's alone
        let last = config::load(&self.root).ok();
        let last = last.as_ref().or(self.cfg.as_ref());
        let program = registry::program_for(last.map(Config::value), &self.agent);
        if program != Some(host::DEFAULT_PROGRAM) {
            let how = if program.is_none() { " (node .comm/bin/config.mjs says why)" } else { "" };
            stop!(Stopped::refused(cat!["\"program\" in .comm/config.json no longer says '", self.agent, "' runs on ", host::words().command, " - nothing was typed", text::j(how)]));
        }
        // the clear, proved by the registry
        desk.notes.phase(&format!("typing the {fresh_word}"), vec![]);
        let c = clear_fresh(desk, &mut || registry::lookup(me), CLEAR_CONFIRM_MS)?;
        let mut o = crate::json::Obj::new();
        o.put("at", now());
        o.put("typed", Value::Bool(c.typed));
        o.put("cleared", Value::Bool(c.cleared));
        o.put_str("why", &c.why);
        desk.notes.add(vec![("clear", Value::Obj(o))]);
        if !c.cleared {
            // ITS OWN WORD, typed seconds ago under the keyboard: left there, it blocks every later bell
            let e = c.typed.then(|| erase_own(desk, &|s: &Reading| same_text(s.text.as_ref(), &text::j(fresh_word)), &Erasing::default()));
            let mut what = Stopped::refused(cat![c.why, " - the first prompt was NOT typed"]);
            let typed = if c.typed { vec![string(fresh_word)] } else { Vec::new() };
            what.record.push(("typed", Value::Arr(Arr(typed))));
            if let Some(e) = e.filter(|e| e.presses > 0) {
                what.record.push(("erased_own", erased(e.erased, e.presses)));
            }
            stop!(what);
        }
        let fresh = registry::lookup(me)?;
        let found = json::truthy(fresh.at("ok"));
        self.fresh = found.then(|| fresh.at("transcript").and_then(Value::str)).flatten().filter(|t| !t.is_empty()).cloned();
        let named = if found { fresh.at("transcript").cloned() } else { Some(Value::Null) };
        desk.notes.phase(&format!("waiting for its box after the {fresh_word}"), named.map(|n| ("new_transcript", n)).into_iter().collect());
        // the prompt box back and empty, then the first prompt, proved by the new transcript
        let mut ready: Option<Reading> = None;
        let until = time::now_ms() + READY_MS;
        while time::now_ms() < until {
            let r = desk.read();
            let ok = r.ok;
            ready = Some(r);
            if ok {
                break;
            }
            nap(250.0);
        }
        if !ready.as_ref().is_some_and(|r| r.ok) {
            let why = ready.as_ref().map_or_else(|| text::j("never read"), |r| r.why.clone().unwrap_or_else(|| text::j("undefined")));
            let mut what = Stopped::refused(cat!["cleared, but the prompt did not come back at rest within ", READY_MS / 1000.0, " s (", why, ") - the first prompt was NOT typed; the session is fresh and waits"]);
            if let Some(r) = &ready {
                if let Some(tail) = &desk.tail {
                    what.record.push(("screen", Value::Arr(Arr(tail.iter().map(|l| Value::Str(l.clone())).collect()))));
                }
                let safe = owner_why(r).unwrap_or_else(|| text::j("undefined"));
                what.tell = Some(cat!["la saisie n'est pas revenue après le ", fresh_word, " : ", safe, " ; la session neuve attend sans sa phrase"]);
            }
            stop!(what);
        }
        desk.notes.phase("typing the first prompt", vec![]);
        let a = desk.send(say);
        if a.status != Some(0) {
            let status = a.status.map_or_else(|| text::j("null"), |s| cat![s]);
            stop!(Stopped::refused(cat!["cleared, but the first prompt could not be typed (send-text exit ", status, ") - the session is fresh and waits"]));
        }
        // THE ENTER WAITS UNTIL THE BOX SHOWS THE PROMPT, and NEVER AN ENTER ON A PROMPT NOT SEEN (bin/relay.mjs)
        let (mut shown, mut capped, mut theirs, mut no_box) = (None, false, false, false);
        let t = time::now_ms();
        let mut until = t + SHOWN_MS;
        while time::now_ms() < until {
            let s = desk.read();
            if shows(&s, say) {
                shown = Some(time::now_ms() - t);
                capped = !same_text(s.text.as_ref(), say) || may_hide(&s);
                break;
            }
            no_box = !s.ok && !s.typed;
            if no_box {
                until = until.max((t + BOX_BACK_MS).min(time::now_ms() + SHOWN_MS));
            }
            if s.typed && s.text.as_ref().is_some_and(|x| !text::trim(x).is_empty()) && !piece_of(&s, say) {
                theirs = true;
                break;
            }
            nap(40.0);
        }
        let both = || vec![string(fresh_word), string("prompt")];
        let Some(shown) = shown else {
            let what = if theirs {
                text::j("somebody's words are in the box with it")
            } else if !no_box {
                cat!["the box never showed it whole within ", SHOWN_MS / 1000.0, " s"]
            } else {
                cat!["no box was seen within ", BOX_BACK_MS / 1000.0, " s (a dialog?)"]
            };
            let why = cat!["cleared and the first prompt typed, but ", what, " - no Enter pressed; the prompt stays in the box, a person submits or clears it; look at window ", self.said("window")];
            let mut stopped = Stopped::refused(why);
            stopped.record.push(("typed", Value::Arr(Arr(both()))));
            stop!(stopped);
        };
        // A BOX THAT HIDES ITS START: Ctrl+A brings it into view, and words typed in front of it stop the Enter
        let mut at_start = false;
        if capped {
            desk.put("\u{1}");
            at_start = true;
            let mut h = start_in_view(desk, say, Viewing { ms: SHOWN_MS, ..Viewing::default() });
            // NO BOX after the Ctrl+A (a dialog): no key into it
            if h == "nobox" {
                let mut back: Option<Reading> = None;
                let until = time::now_ms() + BOX_BACK_MS;
                while time::now_ms() < until {
                    let s = desk.read();
                    if s.ok || (s.typed && s.text.as_ref().is_some_and(|x| !x.is_empty())) {
                        back = Some(s);
                        break;
                    }
                    nap(500.0);
                }
                match &back {
                    Some(b) if start_of(b, say) || shows(b, say) => {
                        desk.put("\u{1}");
                        h = start_in_view(desk, say, Viewing { ms: SHOWN_MS, ..Viewing::default() });
                    }
                    Some(b) if b.ok => h = "gone",
                    Some(b) if b.typed => h = "theirs",
                    _ => {}
                }
                let mut o = crate::json::Obj::new();
                o.put("at", now());
                o.put("back", Value::Bool(back.is_some()));
                o.put("check", string(h));
                desk.notes.add(vec![("prompt_box_back", Value::Obj(o))]);
            }
            // ONLY A START SEEN GOES ON
            if h != "start" {
                let b = desk.read();
                if b.typed && b.text.as_ref().is_some_and(|x| !text::trim(x).is_empty()) {
                    desk.put("\u{5}");
                }
                let what = match h {
                    "theirs" => "somebody's words are in front of it",
                    "unlanded" => "its Ctrl+A did not land (the cursor stayed elsewhere)",
                    "gone" => "it left the box when its start was asked for",
                    "nobox" => "the box went away when its start was asked for (a dialog?)",
                    _ => "its start could not be brought into view (Ctrl+A showed nothing)",
                };
                let stays = if h == "gone" { "" } else { " the prompt stays in the box, a person submits or clears it;" };
                let why = cat!["cleared and the first prompt typed, but its box hides its start and ", text::j(what), " - no Enter pressed;", text::j(stays), " look at window ", self.said("window")];
                let mut stopped = Stopped::refused(why);
                stopped.record.push(("typed", Value::Arr(Arr(both()))));
                stop!(stopped);
            }
            let mut o = crate::json::Obj::new();
            o.put("at", now());
            o.put("seen", Value::Bool(true));
            desk.notes.add(vec![("prompt_start", Value::Obj(o))]);
        }
        desk.put("\r");
        let mut o = crate::json::Obj::new();
        o.put("at", now());
        o.put("shown_ms", Value::Num(shown));
        desk.notes.phase("proving its prompt was taken", vec![("prompt", Value::Obj(o))]);
        let t0 = time::now_ms();
        let mut again: Option<Js> = None;
        while time::now_ms() - t0 < TAKEN_MS {
            let h = registry::lookup(me)?;
            let transcript = h.at("transcript").and_then(Value::str).filter(|_| json::truthy(h.at("ok")));
            if let Some(transcript) = transcript {
                let raw = files::read_text(transcript).unwrap_or_default();
                if host::prompt_taken(&text::lossy(&raw), say)? {
                    // ITS LAST PHASE, in the same write as its end
                    let at = records::now();
                    desk.notes.add(vec![
                        ("relayed", Value::Bool(true)),
                        ("relay_pid", Value::Null),
                        ("phase", string(ends::DONE)),
                        ("phase_at", Value::Str(at.clone())),
                        ("said_at", Value::Str(at)),
                        ("taken_ms", Value::Num(time::now_ms() - t0)),
                        ("transcript_now", Value::Str(transcript.clone())),
                    ]);
                    return Err(End::Exit(0));
                }
            }
            // AND WHEN IT IS LOST ANYWAY: its own prompt, whole and alone, still in the box - the Enter alone, ONCE
            if again.is_none() && time::now_ms() - t0 >= ENTER_LOST_MS {
                let s = desk.read();
                if shows(&s, say) || (at_start && start_of(&s, say)) {
                    desk.put("\r");
                    let at = records::now();
                    desk.notes.add(vec![("enter_again_at", Value::Str(at.clone()))]);
                    again = Some(at);
                }
            }
            nap(250.0);
        }
        // whatever it was, the prompt does not stay in the box
        if at_start && start_of(&desk.read(), say) {
            desk.put("\u{5}");
            nap(300.0);
        }
        let ours = |s: &Reading| shows(s, say) || (may_hide(s) && piece_of(s, say));
        let left = erase_own(desk, &ours, &Erasing { own: say, ..Erasing::default() });
        if left.presses > 0 {
            desk.notes.add(vec![("erased_own", erased(left.erased, left.presses))]);
        }
        let pressed = again.as_ref().map_or_else(|| text::j(","), |at| cat![", its Enter pressed again at ", at, " on the prompt left whole in the box,"]);
        let first = if again.is_some() { "first " } else { "" };
        stop!(Stopped::refused(cat![
            "cleared and the first prompt typed", pressed, " but no user row carrying it reached the new transcript within ", TAKEN_MS / 1000.0, " s of its ", text::j(first), "Enter - look at window ",
            self.said("window")
        ]));
    }
}

fn erased(done: bool, presses: usize) -> Value {
    let mut o = crate::json::Obj::new();
    o.put("erased", Value::Bool(done));
    o.put("presses", Value::Num(presses as f64));
    Value::Obj(o)
}

/// Has the owner's focus the armed window? Not knowing is yes.
fn focused(st: &Value) -> bool {
    let sock = st.at("sock").and_then(Value::str).cloned().unwrap_or_default();
    let listed = terminal::list(&sock);
    match (json::parse(&listed.stdout), st.at("window")) {
        (Some(tree), Some(id)) => window_has_focus(&tree, id),
        _ => true,
    }
}

/// `toolbox relay --after-turn <record>`
pub fn after_turn(args: &[Js]) -> i32 {
    let path = args.get(1).cloned().unwrap_or_else(|| text::j("undefined"));
    let pid = std::process::id();
    let st = match files::read_text(&path) {
        Ok(t) => json::parse(text::lossy(&t).as_bytes()).ok_or_else(|| text::j("Unexpected token in JSON")),
        Err(e) => Err(e.code.map_or(e.msg, |c| text::j(&c))),
    };
    let st = match st {
        Ok(st) => st,
        Err(why) => {
            log(&cat!["relay watcher ", pid, ": its record ", path, " cannot be read (", why, ") - nothing done"]);
            return 2;
        }
    };
    let said = |k: &str| js::shown(st.at(k)).unwrap_or_default();
    log(&cat!["relay watcher ", pid, " for '", said("agent"), "', armed ", said("armed_at"), ", started ", records::now()]);
    let root = paths::dirname(&paths::dirname(&paths::dirname(&path)));
    let mut w = Watcher {
        agent: said("agent"),
        me: whole_pid(st.at("session")).unwrap_or(0.0),
        cfg: config::load(&root).ok(),
        root,
        fresh: None,
        ending: false,
        st: st.clone(),
    };
    let notes = Notes { path: path.clone(), pid, armed_at: st.at("armed_at").cloned(), unwritten: None };
    let mut held = None;
    let (mut notes, fault) = match w.run(notes, &mut held) {
        Ok(()) => return 0,
        Err((_, End::Exit(code))) => return code,
        Err((notes, End::Threw(e))) => (notes, e),
    };
    // A FAULT ANYWHERE IS A REFUSAL, said like one: the record, the owner, the agent's next Stop
    // the two faults a transcript row can cause are JavaScript's TypeError; there is no stack to give
    let js_type = ["Cannot read properties of", "Cannot convert"].iter().any(|p| text::starts_with(&fault.msg, p));
    let stack = cat![if js_type { "TypeError: " } else { "Error: " }, fault.msg];
    let already = if w.ending { " (its end already written)" } else { "" };
    log(&cat!["relay watcher ", pid, " CRASHED at ", records::now(), text::j(already), ":\n", stack]);
    if w.ending {
        return 70;
    }
    let rec = records::read(&path).unwrap_or_else(|| w.st.clone());
    let got = reached(&rec);
    let first = text::split(&stack, '\n').next().map(|l| text::head(l, 200).to_vec()).unwrap_or_default();
    let why = cat!["its watcher crashed ", got.where_, " (", first, ") - ", got.en, "; its stack: .comm/relay/", paths::basename(&ends::err_path(&path), "")];
    let mut crashed = crate::json::Obj::new();
    crashed.put("at", now());
    crashed.put_str("error", text::head(&stack, 2000));
    let mut what = Stopped::refused(why);
    what.record.push(("crashed", Value::Obj(crashed)));
    what.tell = Some(cat!["son veilleur a planté (", got.fr, ")"]);
    let _ = w.stop(&mut notes, &mut held, what, 70);
    70
}
