//! A message and its inbox: the door every hand-written field goes through, reading, moving, logging.

use crate::config::{self, Config};
use crate::json::{self, Obj, Value};
use crate::text::{self, Js, Piece};
use crate::{files, paths, time, Fail};

pub const KINDS: &[(&str, &str)] = &[
    ("nudge", "a correction or brief landed"),
    ("done", "round finished, ready for review"),
    ("blocked", "blocked, needs a ruling"),
    ("fyi", "for information"),
];
/// characters kept from a --note
pub const MAX_NOTE: usize = 240;
/// messages rendered into one nudge; the rest are counted
pub const MAX_RENDER: usize = 6;
/// blocks a Stop CONTINUATION may add
pub const STOP_CHAIN: u32 = 3;
/// characters allowed in a --ref
pub const MAX_REF: usize = 400;

/// `KINDS[k]` for a kind of the table.
pub fn kind_said(k: &[u16]) -> Option<&'static str> {
    KINDS.iter().find(|(n, _)| text::eq(k, n)).map(|&(_, said)| said)
}

fn is_control(c: u16) -> bool {
    c <= 0x1f || (0x7f..=0x9f).contains(&c)
}

/// THE security boundary: a note is the only free text reaching another agent's context.
pub fn sanitize(s: &[u16]) -> Js {
    let flat = text::replace_runs(s, is_control, " ");
    let flat = text::trim(&text::replace_runs(&flat, text::is_space, " "));
    if flat.len() > MAX_NOTE {
        cat![text::head(&flat, MAX_NOTE), " […truncated]"]
    } else {
        flat
    }
}

/// `String(s ?? "")`
pub fn said_or_empty(s: Option<&Value>) -> Js {
    match s {
        None | Some(Value::Null) => Js::new(),
        v => json::string_of(v).unwrap_or_else(|| text::j("[object Object]")),
    }
}

fn is_ref_control(c: u16) -> bool {
    is_control(c) || c == 0x2028 || c == 0x2029
}

/// A ref as it is said: a message file can be hand-written.
pub fn safe_ref(s: &[u16]) -> Js {
    text::head(&text::replace_runs(s, is_ref_control, " "), MAX_REF).to_vec()
}

fn plain_name(v: &[u16]) -> bool {
    (1..=64).contains(&v.len()) && v.iter().all(|&c| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b)))
}

/// THE DOOR: a hand-written field passes, else it reads as our word.
pub fn door(m: &mut Value, roster: Option<&Obj>) {
    let Value::Obj(o) = m else { return };
    type Ok = fn(&[u16], Option<&Obj>) -> bool;
    let doors: [(Ok, &str, &[&str]); 4] = [
        (|v, _| time::is_time(v), "(bad time)", &["ts", "delivered"]),
        (|v, on| plain_name(v) || on.is_some_and(|on| on.has(v)) && !v.iter().any(|&c| is_ref_control(c)), "(bad name)", &["from", "to", "to_agent"]),
        (|v, _| kind_said(v).is_some(), "unknown kind", &["kind"]),
        (|_, _| true, "", &["ref", "refPath", "note"]),
    ];
    for (ok, word, keys) in doors {
        for k in keys {
            let k = text::j(k);
            if let Some(v) = o.get_mut(&k) {
                if !v.str().is_some_and(|s| ok(s, roster)) {
                    *v = Value::Str(text::j(word));
                }
            }
        }
    }
}

/// An id is read from a file: as a file name or a command to paste, only `send`'s own shape.
pub fn id_ok(id: &[u16]) -> bool {
    let alnum = |c: u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric());
    (1..=64).contains(&id.len()) && id.first().is_some_and(|&c| alnum(c)) && id.iter().all(|&c| alnum(c) || c == u16::from(b'-'))
}

pub fn inbox_root(root: &[u16]) -> Js {
    config::comm_path(root, &["inbox"])
}

pub fn inbox_dir(root: &[u16], agent: &[u16]) -> Js {
    paths::join(&[root, &text::j(".comm"), &text::j("inbox"), agent])
}

pub fn link_said(p: &[u16]) -> Js {
    cat![json::quote(&safe_ref(p)), " is a link: not followed, nothing moved. Remove it, or put a real one there."]
}

pub fn refuse_link(ps: &[&[u16]]) -> Result<(), Fail> {
    match ps.iter().find(|p| files::is_link(p)) {
        Some(p) => Err(Fail::coded(link_said(p), "ELINK")),
        None => Ok(()),
    }
}

/// A pending message: what the file held (through the door, `to` set), and the file.
#[derive(Debug)]
pub struct Message {
    pub fields: Obj,
    pub file: Js,
}

#[derive(Debug, Default)]
pub struct Pending {
    pub msgs: Vec<Message>,
    pub quarantined: usize,
    /// What could not be moved, said once each.
    pub held: Vec<Js>,
}

impl Pending {
    pub fn hold(&mut self, said: Js) {
        if !self.held.contains(&said) {
            self.held.push(said);
        }
    }
}

/// An inbox. An unreadable file is QUARANTINED, never skipped.
pub fn pending(root: &[u16], agent: &[u16], roster: Option<&Obj>) -> Result<Pending, Fail> {
    let dir = inbox_dir(root, agent);
    refuse_link(&[&inbox_root(root), &dir])?;
    let mut out = Pending::default();
    if !files::exists(&dir) {
        return Ok(out);
    }
    let mut names: Vec<Js> = files::list(&dir)?.into_iter().filter(|f| text::ends_with(f, ".json")).collect();
    names.sort();
    for f in names {
        let path = paths::join(&[&dir, &f]);
        if files::is_link(&path) {
            out.hold(link_said(&path));
            continue;
        }
        let read = files::is_plain_file(&path).then(|| files::read(&path).ok()).flatten();
        if let Some(mut value) = read.and_then(|b| json::parse(&b)) {
            door(&mut value, roster);
            let mut fields = json::spread(value);
            fields.put_str("to", agent);
            fields.put_str("_file", &path);
            out.msgs.push(Message { fields, file: path });
            continue;
        }
        let q = config::comm_path(root, &["corrupt"]);
        if files::is_link(&q) {
            out.hold(link_said(&q));
            continue;
        }
        let moved = files::mkdirs(&q).and_then(|()| {
            let flat: Js = agent.iter().map(|&c| if c == u16::from(b'/') { u16::from(b'-') } else { c }).collect();
            files::rename(&path, &paths::join(&[&q, &cat![flat, "-", f]]))
        });
        match moved {
            Ok(()) => out.quarantined += 1,
            Err(e) if e.code.as_deref() == Some("ENOENT") => {}
            Err(_) => out.hold(cat!["unreadable: ", safe_ref(&path)]),
        }
    }
    Ok(out)
}

/// Move mail out of the inbox and log it. `via`: delivered or dismissed; `id_src`: where the name came from.
pub fn drain(root: &[u16], agent: &[u16], msgs: Vec<Message>, via: &str, id_src: &str) -> Result<(), Fail> {
    let done = config::comm_path(root, &["delivered"]);
    if files::is_link(&done) {
        return if msgs.is_empty() { Ok(()) } else { refuse_link(&[&done]) };
    }
    files::mkdirs(&done)?;
    for m in &msgs {
        // the destination comes from the file only in the bus's own shape
        let base = match m.fields.at("id") {
            Some(Value::Str(id)) if id_ok(id) => id.clone(),
            _ => paths::basename(&m.file, ".json")
                .into_iter()
                .map(|c| if plain_name(&[c]) { c } else { u16::from(b'_') })
                .collect(),
        };
        let mut dest = paths::join(&[&done, &cat![base, ".json"]]);
        let mut k = 1u32;
        while files::exists(&dest) && k < 1000 {
            dest = paths::join(&[&done, &cat![base, ".", k, ".json"]]);
            k += 1;
        }
        let _ = files::rename(&m.file, &dest);
    }
    let lines: Option<Vec<Js>> = msgs
        .into_iter()
        .map(|m| {
            let mut o = m.fields;
            o.remove("_file");
            o.put_str("delivered", &time::to_iso(time::now_ms()));
            o.put_str("via", &text::j(via));
            o.put_str("to_agent", agent);
            o.put_str("id_src", &text::j(id_src));
            json::stringify(&Value::Obj(o), 0)
        })
        .collect();
    if let Some(lines) = lines {
        let mut all = text::join(&lines, "\n");
        "\n".put(&mut all);
        let _ = files::append(&config::comm_path(root, &["log.jsonl"]), &all);
    }
    Ok(())
}

/// A root-relative ref as a path the RECIPIENT can open from its own folder.
pub fn ref_for_recipient(root: &[u16], cfg: &Config, msg: &Obj) -> Option<Js> {
    let plain = || msg.at("ref").and_then(Value::str).cloned();
    // a message queued before `refPath` existed
    let Some(ref_path) = msg.at("refPath").and_then(Value::str).filter(|p| !p.is_empty()) else { return plain() };
    let to = msg.at("to").and_then(Value::str);
    let dot = text::j(".");
    let recv = to.and_then(|to| cfg.dir_of(to)).unwrap_or(&dot);
    let rel = paths::relative(&config::resolve(&[root, recv]), &config::resolve(&[root, ref_path]));
    Some(if rel.is_empty() { ref_path.clone() } else { rel })
}
