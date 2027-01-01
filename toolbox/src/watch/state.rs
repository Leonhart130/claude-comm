//! What was said, the windows seen over, the letters' floors, what was seen unreadable, the last pass and the session
//! that heard: `.comm/watch/<agent>.state.json`, shared with the Node watch, both ways: same keys, same order.

use super::{Cause, Pace};
use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, paths, registry, Fail};

#[derive(Debug, Clone, Copy)]
pub struct Said {
    pub at: f64,
    pub pace: Pace,
    pub gone_since: Option<f64>,
}

#[derive(Debug, Clone)]
pub struct Unseen {
    pub what: Js,
    pub since: f64,
}

#[derive(Debug, Clone)]
pub struct Heard {
    pub pid: f64,
    pub start: Option<f64>,
    pub boot: Option<Js>,
    pub id: Option<Js>,
}

/// The maps keep their order as a JavaScript object does: a key deleted and set again goes last.
#[derive(Debug, Default)]
pub struct State {
    pub said: Vec<(Js, Said)>,
    over: Obj,
    floors: Vec<(Js, f64)>,
    unseen: Vec<(Js, Unseen)>,
    pub pass: Option<f64>,
    pub heard: Option<Heard>,
}

const GONE_MS: f64 = 10.0 * 60_000.0;

fn finite(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Num(n)) if n.is_finite() => Some(*n),
        _ => None,
    }
}

/// The entries of an object read from the file, but the key that JavaScript's assignment would not keep.
fn entries<'a>(v: Option<&'a Value>) -> impl Iterator<Item = (&'a Js, &'a Value)> {
    v.and_then(Value::obj).into_iter().flat_map(Obj::iter).filter(|(k, _)| !text::eq(k, "__proto__"))
}

fn path(root_watch: &[u16], agent: &[u16]) -> Js {
    paths::join(&[root_watch, &cat![agent, ".state.json"]])
}

/// The words a state file that cannot be used is said with.
fn unread(why: &str) {
    crate::complain(&format!("watch: its state file could not be read ({why}): read as empty"));
}

impl State {
    /// `readState`: a file that is not there is empty in silence, one that cannot be read is empty and said.
    pub fn read(dir: &[u16], agent: &[u16]) -> State {
        let bytes = match files::read(&path(dir, agent)) {
            Ok(b) => b,
            Err(e) => {
                if e.code.as_deref() != Some("ENOENT") {
                    unread(e.code.as_deref().unwrap_or("?"));
                }
                return State::default();
            }
        };
        let s = match json::parse_or_where(&bytes) {
            Ok(s) => s,
            Err(at) => {
                unread(&format!("it is not valid JSON at line {} column {}", at.line, at.column));
                return State::default();
            }
        };
        if matches!(s, Value::Null) {
            unread("Cannot read properties of null (reading 'said')");
            return State::default();
        }
        State::of(s)
    }

    fn of(mut s: Value) -> State {
        let mut st = State::default();
        for (k, v) in entries(s.at("said")) {
            let said = match v {
                Value::Num(n) if n.is_finite() => Some(Said { at: *n, pace: Pace::Repeat, gone_since: None }),
                Value::Obj(_) => finite(v.at("at")).map(|at| {
                    let once = matches!(v.at("once"), Some(Value::Bool(true)));
                    let pace = v.at("pace").and_then(Pace::of).unwrap_or(if once { Pace::Never } else { Pace::Repeat });
                    Said { at, pace, gone_since: finite(v.at("goneSince")) }
                }),
                _ => None,
            };
            if let Some(said) = said {
                st.said.push((k.clone(), said));
            }
        }
        st.floors = entries(s.at("floors")).filter_map(|(k, v)| finite(Some(v)).map(|v| (k.clone(), v))).collect();
        for (k, v) in entries(s.at("unseen")) {
            if let (Value::Obj(_), Some(what), Some(since)) = (v, v.at("what").and_then(Value::str), finite(v.at("since"))) {
                st.unseen.push((k.clone(), Unseen { what: what.clone(), since }));
            }
        }
        st.pass = finite(s.at("pass"));
        if let Some(h @ Value::Obj(_)) = s.at("heard") {
            if let (Some(pid), Some(start), Some(boot)) = (finite(h.at("pid")), finite(h.at("start")), h.at("boot").and_then(Value::str)) {
                st.heard = Some(Heard { pid, start: Some(start), boot: Some(boot.clone()), id: h.at("id").and_then(Value::str).cloned() });
            }
        }
        // `over` is kept as the file holds it, when it is an object
        if let Value::Obj(o) = &mut s {
            if let Some(Value::Obj(over)) = o.get_mut(&text::j("over")) {
                st.over = std::mem::take(over);
            }
        }
        st
    }

    pub fn over(&self, key: &str) -> Option<&Value> {
        self.over.at(key)
    }
    pub fn set_over(&mut self, key: &str, v: Value) {
        self.over.put(key, v);
    }
    pub fn delete_over(&mut self, key: &str) {
        self.over.remove(key); // no panic: a map's remove takes a key, not a place
    }
    pub fn said(&self, key: &[u16]) -> Option<&Said> {
        self.said.iter().find(|(k, _)| k == key).map(|(_, v)| v)
    }
    /// `said[k] = { at, pace }`
    pub fn say(&mut self, key: &[u16], said: Said) {
        match self.said.iter_mut().find(|(k, _)| k == key) {
            Some(slot) => slot.1 = said,
            None => self.said.push((key.to_vec(), said)),
        }
    }
    /// Deletes each record `gone` names.
    pub fn forget(&mut self, gone: impl Fn(&[u16], &Said) -> bool) {
        self.said.retain(|(k, e)| !gone(k, e));
    }
    pub fn floor(&self, dir: &[u16]) -> Option<f64> {
        self.floors.iter().find(|(k, _)| k == dir).map(|(_, v)| *v)
    }
    pub fn set_floor(&mut self, dir: &[u16], floor: f64) -> f64 {
        match self.floors.iter_mut().find(|(k, _)| k == dir) {
            Some(slot) => slot.1 = floor,
            None => self.floors.push((dir.to_vec(), floor)),
        }
        floor
    }
    pub fn unseen(&self, agent: &[u16]) -> Option<&Unseen> {
        self.unseen.iter().find(|(k, _)| k == agent).map(|(_, v)| v)
    }
    pub fn set_unseen(&mut self, next: Vec<(Js, Unseen)>) {
        self.unseen = next;
    }

    /// `JSON.stringify(st)`, or with `pass` replaced. None: too deep (what `over` holds).
    pub fn body(&self, pass: Option<f64>) -> Option<Js> {
        let num = |n: Option<f64>| n.map_or(Value::Null, Value::Num);
        let mut said = Obj::new();
        for (k, e) in &self.said {
            let mut o = Obj::new();
            o.put("at", Value::Num(e.at));
            o.put("pace", Value::Str(text::j(e.pace.word())));
            if let Some(gone) = e.gone_since {
                o.put("goneSince", Value::Num(gone));
            }
            said.set(k.clone(), Value::Obj(o));
        }
        let mut floors = Obj::new();
        for (k, v) in &self.floors {
            floors.set(k.clone(), Value::Num(*v));
        }
        let mut unseen = Obj::new();
        for (k, u) in &self.unseen {
            let mut o = Obj::new();
            o.put("what", Value::Str(u.what.clone()));
            o.put("since", Value::Num(u.since));
            unseen.set(k.clone(), Value::Obj(o));
        }
        let heard = self.heard.as_ref().map_or(Value::Null, |h| {
            let mut o = Obj::new();
            o.put("pid", Value::Num(h.pid));
            o.put("start", num(h.start));
            o.put("boot", h.boot.clone().map_or(Value::Null, Value::Str));
            if let Some(id) = &h.id {
                o.put("id", Value::Str(id.clone()));
            }
            Value::Obj(o)
        });
        // `over` is written where it stands, without a copy of it
        let head = json::stringify(&Value::Obj(said), 0)?;
        let over_text = stringify_obj(&self.over)?;
        let floors = json::stringify(&Value::Obj(floors), 0)?;
        let unseen = json::stringify(&Value::Obj(unseen), 0)?;
        let pass = json::stringify(&num(pass), 0)?;
        let heard = json::stringify(&heard, 0)?;
        Some(cat!["{\"said\":", head, ",\"over\":", over_text, ",\"floors\":", floors, ",\"unseen\":", unseen, ",\"pass\":", pass, ",\"heard\":", heard, "}"])
    }

    /// `writeState`: beside, then renamed.
    pub fn write(&self, dir: &[u16], agent: &[u16]) -> Result<(), Fail> {
        let p = path(dir, agent);
        let tmp = cat![p, ".tmp-", std::process::id()];
        files::mkdirs(dir)?;
        let body = self.body(self.pass).ok_or_else(|| Fail::said("Maximum call stack size exceeded"))?;
        files::write(&tmp, &cat![body, "\n"])?;
        files::rename(&tmp, &p)
    }

    /// At every pass: a record is dropped when it is in the future, or older than its pace; one of another pace whose
    /// source was read well and whose cause is not true gets `goneSince`, and is dropped 10 min later.
    pub fn tidy(&mut self, now: f64, repeat_ms: f64, live: &[Js], read: &[Js]) {
        self.said.retain_mut(|(k, e)| {
            if !(e.at <= now) || now - e.at >= e.pace.ms(repeat_ms) {
                return false;
            }
            // it ends by itself at repeatMin: the 10 min rule does not touch it
            if e.pace == Pace::Repeat {
                return true;
            }
            if live.contains(k) {
                e.gone_since = None;
            } else if source_of_key(k).is_some_and(|s| read.contains(&s)) {
                match e.gone_since.filter(|g| g.is_finite()) {
                    None => e.gone_since = Some(now),
                    Some(gone) if now - gone >= GONE_MS => return false,
                    Some(_) => {}
                }
            }
            true
        });
    }

    /// Said already, within its pace. A record in the future (a clock put back) is no record.
    pub fn is_said(&self, x: &Cause, now: f64, repeat_ms: f64) -> bool {
        x.keys().all(|k| self.said(k).is_some_and(|e| e.at <= now && now - e.at < x.pace.ms(repeat_ms)))
    }
}

/// `JSON.stringify` of an object held apart.
fn stringify_obj(o: &Obj) -> Option<Js> {
    let mut out = text::j("{");
    for (i, (k, v)) in o.iter().enumerate() {
        if i > 0 {
            out.push(u16::from(b','));
        }
        out.extend(json::quote(k));
        out.push(u16::from(b':'));
        out.extend(json::stringify(v, 0)?);
    }
    out.push(u16::from(b'}'));
    Some(out)
}

/// The source a state key belongs to: a record is forgotten only when its source was read well. The records of the
/// repeat pace are never asked.
fn source_of_key(k: &[u16]) -> Option<Js> {
    let mut parts = k.split(|&c| c == u16::from(b'|'));
    let head = parts.next().unwrap_or_default();
    let n = parts.next().unwrap_or_default();
    let is = |s: &str| text::eq(head, s);
    let source = if is("fault") {
        if text::starts_with(n, "turn:") || text::starts_with(n, "asked ") {
            text::j("who")
        } else if text::starts_with(n, "letter ") || text::starts_with(n, "letters ") {
            text::j("letters")
        } else {
            n.to_vec()
        }
    } else if is("letter") {
        text::j("letters")
    } else if is("dialog") || is("norun") {
        text::j("who")
    } else if is("usage") || is("usage-reset") {
        text::j("usage")
    } else {
        return None;
    };
    Some(source).filter(|s| !s.is_empty())
}

/// The pid of a record, said as JavaScript says it: for the processes it names.
pub fn process_of(h: &Heard) -> Value {
    registry::object(vec![("pid", Value::Num(h.pid)), ("start", h.start.map_or(Value::Null, Value::Num)), ("boot", h.boot.clone().map_or(Value::Null, Value::Str))])
}
