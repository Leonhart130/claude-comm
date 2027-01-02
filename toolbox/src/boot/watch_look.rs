//! What boot says about a project's watch: `watchSaid` of boot.mjs. What it reads (the lock, the faults, the due tasks)
//! is the watch's own `watch_look`, as boot.mjs asks watch.mjs.

use super::util::*;
use crate::json::{self, Value};
use crate::text::{self, Js};
use crate::watch::lock;
use crate::config;

pub struct Said {
    pub text: Js,
    pub warn: bool,
    pub causes: Vec<Js>,
}

fn said(text: Js, warn: bool, causes: &[&str]) -> Option<Said> {
    Some(Said { text, warn, causes: causes.iter().map(|c| text::j(c)).collect() })
}

/// `t` cut at a word after `n` code points, its last `tail` kept.
fn cut_at_word(t: &[u16], n: usize, tail: usize) -> Js {
    let points: Vec<char> = char::decode_utf16(t.iter().copied()).map(|c| c.unwrap_or('\u{fffd}')).collect();
    if points.len() <= n + tail {
        return t.to_vec();
    }
    let c = text::j(&points.iter().take(n).collect::<String>());
    let i = c.iter().rposition(|&u| u == 32);
    let mut head: &[u16] = match i {
        Some(i) if i as f64 > n as f64 / 2.0 => c.get(..i).unwrap_or_default(),
        _ => &c,
    };
    while head.last().is_some_and(|&u| [32, u16::from(b','), u16::from(b';'), u16::from(b':'), u16::from(b'-')].contains(&u)) {
        head = head.get(..head.len() - 1).unwrap_or_default();
    }
    let mut out = cat![head, "..."];
    if tail > 0 {
        let last = text::j(&points.iter().skip(points.len() - tail).collect::<String>());
        out = cat![out, " ", last];
    }
    out
}

/// `watchSaid(root, { tree })`: None for a project whose config has no "watch".
pub fn watch_said(root: &[u16], tree: bool) -> Option<Said> {
    let p = under(root, &[".comm", "config.json"]);
    let lead = if tree { "⚠ " } else { "" };
    let unreadable = |why: &[u16]| {
        let says = cat![
            lead,
            ".comm/config.json could not be read (",
            why,
            ") - whether a watch is wanted here is NOT known",
            if tree { ": repair that file" } else { "" }
        ];
        let causes: &[&str] = if tree { &["watch-unreadable:config"] } else { &[] };
        said(says, tree, causes)
    };
    let value = match read_doc(&p) {
        Ok(b) => match json::parse(&b) {
            Some(v) => v,
            None => return unreadable(&text::j("not JSON")),
        },
        Err(e) if matches!(e.code.as_deref(), Some("ENOENT" | "ENOTDIR")) => return None,
        Err(e) => return unreadable(&text::j(e.code.as_deref().unwrap_or("not JSON"))),
    };
    if !matches!(&value, Value::Obj(o) if o.at("watch").is_some()) {
        return None;
    }
    let cfg = config::Config::of(value);
    // the one reader of the watch's files is the watch's own
    let found = match lock::watch_look(root, &cfg, tree) {
        Ok(found) => found?,
        Err(why) => {
            let says = cat![
                lead,
                "it could not be looked at (",
                why,
                ") - whether a watch runs is NOT known",
                if tree { ": repair .comm/config.json or bin/watch.mjs" } else { "" }
            ];
            let causes: &[&str] = if tree { &["watch-unreadable:look"] } else { &[] };
            return said(says, tree, causes);
        }
    };
    let bad: Vec<Js> = match found.at("faults") {
        Some(Value::Arr(a)) => a.0.iter().filter_map(|f| f.str().cloned()).collect(),
        _ => Vec::new(),
    };
    let more = if bad.len() > 1 { cat![" (+", bad.len() - 1, " more)"] } else { Js::new() };
    let invalid = cat!["its \"watch\" cannot start: ", cut_at_word(bad.first().map(Vec::as_slice).unwrap_or_default(), 110, 0), more];
    let leader = cfg.leader().map_or_else(|| text::j("undefined"), |v| tpl(Some(v)));
    let lock = found.at("lock");
    let state = lock.and_then(|l| l.at("state"));
    let unread = state.is_some_and(|s| s.is("unreadable")).then(|| tpl(lock.and_then(|l| l.at("code"))));
    let live = state.is_some_and(|s| s.is("live")).then(|| {
        let rec = lock.and_then(|l| l.at("rec")).cloned().unwrap_or(Value::Null);
        cat!["watch live: pid ", tpl(rec.at("pid")), ", since ", since_said(&rec), "Z"]
    });
    if !tree {
        if !bad.is_empty() {
            return said(cat!["◦ ", invalid], false, &[]);
        }
        return match (unread, live) {
            (Some(code), _) => said(cat!["◦ the watch's lock could not be read (", code, ")"], false, &[]),
            (_, Some(live)) => said(cat!["◦ ", live], false, &[]),
            _ => said(text::j("◦ no watch running"), false, &[]),
        };
    }
    if !bad.is_empty() {
        return said(cat!["⚠ ", invalid], true, &["watch-invalid"]);
    }
    let start = "node bin/watch.mjs, as a background command of the leader's session (from the root of this tree)";
    if let Some(code) = unread {
        let cure = if text::eq(&code, "EJSON") || text::eq(&code, "ESHAPE") {
            cat!["start one: ", start, ". It replaces this file (if an old watch still lives, both will wake you)"]
        } else {
            text::j("repair or remove that file; if .comm/watch itself is at fault, repair the folder")
        };
        return said(cat!["⚠ its lock .comm/watch/", leader, ".json could not be read (", code, ") - whether a watch runs is NOT known; ", cure], true, &["watch-unreadable:lock"]);
    }
    if let Some(live) = live {
        return said(live, false, &[]);
    }
    let file = cfg.at("watch").and_then(|w| w.at("tasks"));
    let how = cat!["when you have nothing to do: ", start];
    let tasks = found.at("tasks");
    let rows = match tasks {
        Some(Value::Arr(a)) => Some(&a.0),
        _ => None,
    };
    if let Some(code) = tasks.filter(|_| rows.is_none()).map(|t| tpl(t.at("code"))) {
        let says = cat![
            "⚠ no watch running, and its tasks file ",
            cut_at_word(&tpl(file), 60, 60),
            " could not be read (",
            code,
            ") - what is due is NOT known: repair or write it, or correct \"tasks\" in .comm/config.json"
        ];
        return said(says, true, &["watch-unreadable:tasks"]);
    }
    // the due ones come first, the oldest at the head
    if let Some((rows, f)) = rows.and_then(|r| r.first().map(|f| (r, f))) {
        let kind = tpl(f.at("kind"));
        let due = if text::eq(&kind, "TASK") {
            let since = f.at("since").and_then(Value::number).unwrap_or(f64::NAN);
            cat![", due ", age(crate::time::now_ms() - since), " ago - do it, then take its row out"]
        } else {
            text::j(" - correct that row")
        };
        let says = cat!["⚠ no watch running, and ", rows.len(), " task row(s) are due or cannot be read - first: ", kind, " ", cut_at_word(&tpl(f.at("thing")), 120, 60), due, "; ", how];
        return said(says, true, &["watch-task"]);
    }
    said(cat!["◦ no watch running - ", how], false, &[])
}

/// `String(rec.at || "?").slice(0, 16)`
fn since_said(rec: &Value) -> Js {
    let at = rec.at("at").filter(|v| v.truthy()).map_or_else(|| text::j("?"), |v| tpl(Some(v)));
    cut(&at, 16)
}
