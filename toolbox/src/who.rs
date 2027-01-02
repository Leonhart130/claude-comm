//! The `who` command (bin/who.mjs, `renderWho`).

use crate::caller;
use crate::config::{self, Config};
use crate::json::{self, Arr, Obj, Value};
use crate::host;
use crate::live::{self, Live, Session};
use crate::names::AGENT_VAR;
use crate::text::{self, Js};
use crate::{files, mail, time, Fail, Out};

struct Count {
    pending: Option<usize>,
    link: Option<Js>,
    error: Option<Option<String>>,
}

/// One unreadable inbox is ITS agent's fact: never 0, never everybody's failure.
fn count(root: &[u16], id: &[u16]) -> Count {
    let taken = || {
        // delivered/ a link: no count, so no ring for mail a Stop will not take
        if files::is_link(&config::comm_path(root, &["delivered"])) {
            return Err(Fail::coded(Js::new(), "ELINK delivered/"));
        }
        mail::pending(root, id, None)
    };
    match taken() {
        Ok(r) => Count { pending: Some(r.msgs.len()), link: r.held.into_iter().next(), error: None },
        Err(e) => Count { pending: None, link: None, error: Some(e.code) },
    }
}

fn fails(said: &str) -> Fail {
    Fail::said(said)
}

fn as_json(out: &mut Out, root: &[u16], cfg: &Config, me: Option<&[u16]>, live: &Live) -> Result<(), Fail> {
    let mut agents = Obj::new();
    for id in cfg.agent_names() {
        if config::inherited(id).is_some() {
            return Err(fails("(live[id] || []).map is not a function"));
        }
        let none = Vec::new();
        let l: &Vec<Session> = live.running.get(id).unwrap_or(&none);
        let mut a = Obj::new();
        a.put("pids", Value::Arr(Arr(l.iter().filter_map(|x| x.pid).map(|p| Value::Num(f64::from(p))).collect())));
        let c = count(root, id);
        a.put("pending", c.pending.map_or(Value::Null, |n| Value::Num(n as f64)));
        if let Some(link) = c.link {
            a.put_str("link", &link);
        }
        if let Some(Some(code)) = c.error {
            a.put_str("pendingError", &text::j(&code));
        }
        let turns = l.iter().map(|x| {
            let mut t = Obj::new();
            t.put("pid", x.pid.map_or(Value::Null, |p| Value::Num(f64::from(p))));
            if x.pid.is_none() {
                t.put_str("id", &x.id);
            }
            x.turn.put(&mut t);
            Value::Obj(t)
        });
        a.put("turns", Value::Arr(Arr(turns.collect())));
        if let Some(d) = caller::level0(cfg, id) {
            a.put("level", Value::Num(0.0));
            a.put_str("program", &config::name_said(&d.name));
        }
        agents.set(id.clone(), Value::Obj(a));
    }
    // the keys in the Node order: root, leader, you, agents
    let mut o = Obj::new();
    o.put_str("root", root);
    let leader = cfg.leader().map(|l| json::stringify(l, 0));
    o.put("you", me.filter(|m| !m.is_empty()).map_or(Value::Null, |m| Value::Str(m.to_vec())));
    if caller::hidden(cfg, me) {
        // an empty list of pids says nothing here
        o.put("hidden", Value::Bool(true));
    }
    o.put("agents", Value::Obj(agents));
    let all = json::stringify(&Value::Obj(o), 0).ok_or_else(|| fails("Maximum call stack size exceeded"))?;
    // `leader` is written as the file holds it, between `root` and `you`
    let line = match leader {
        Some(Some(l)) => {
            let head = cat!["{\"root\":", json::quote(root), ","];
            let tail = all.strip_prefix(head.as_slice()).unwrap_or_default();
            cat![head, "\"leader\":", l, ",", tail]
        }
        Some(None) => return Err(fails("Maximum call stack size exceeded")),
        None => all,
    };
    out.line(&line);
    Ok(())
}

pub fn render(out: &mut Out, root: &[u16], cfg: &Config, me: Option<&[u16]>, rest: &[Js]) -> Result<(), Fail> {
    let live = live::live_agents(root, cfg)?;
    let flag = |f: &str| rest.iter().any(|a| text::eq(a, f));
    if flag("--json") {
        return as_json(out, root, cfg, me, &live);
    }
    let hidden = caller::hidden(cfg, me);
    let nobody = text::j("(not inside a known agent directory)");
    // somebody in an agent's folder who is not that agent is said so, not "outside"
    let other = match me {
        Some(_) => None,
        None => config::cwd()
            .and_then(|here| config::whoami(root, cfg, &here, config::declared_agent().as_deref()))
            .filter(|name| caller::refusal(cfg, name).is_some())
            .map(|name| cat!["nobody (another program than the one '", config::name_said(&name), "' runs: `whoami` says which)"]),
    };
    let you = me.filter(|m| !m.is_empty()).or(other.as_deref()).unwrap_or(&nobody);
    out.line(&cat!["project: ", root, "\nleader:  ", cfg.leader_text(), "\nyou:     ", you, "\n"]);
    for id in cfg.agent_names() {
        let proto = config::inherited(id);
        let l = live.running.get(id);
        let c = count(root, id);
        if let Some((len, _)) = proto {
            // what a JavaScript object answers to for such a name is no list of sessions
            return Err(fails(if len == Some(1) { "Cannot read properties of undefined (reading 'turn')" } else { "off.map is not a function" }));
        }
        let off = live.off_bus.get(id);
        let level0 = caller::level0(cfg, id).is_some();
        let mut state = match (hidden, level0) {
            (true, true) => cat![caller::HIDDEN, " · level 0"],
            (true, false) => text::j(caller::HIDDEN),
            (false, true) => text::j("not running · level 0"),
            (false, false) => text::j("not running"),
        };
        if let Some(l) = l {
            let who = live::named(l.iter().map(|x| (x.pid, &x.id)), ",");
            let since = match l.first() {
                Some(x) if !x.since.is_empty() => cat![" since ", x.since],
                _ => Js::new(),
            };
            let turn = match (l.len(), l.first()) {
                (1, Some(x)) if x.level0 => cat![" · ", host::declared::CANNOT_SAY],
                (1, Some(x)) => turn_said(&x.turn),
                _ if level0 => text::j(" · level 0"),
                _ => Js::new(),
            };
            state = cat!["running (", who, ")", since, turn];
        }
        let mut names: Vec<&Js> = Vec::new();
        for s in off.into_iter().flatten() {
            if !names.contains(&&s.declared) {
                names.push(&s.declared);
            }
        }
        let many = match (l, off) {
            (Some(l), _) if l.len() > 1 && level0 => cat!["  ", l.len(), " processes"],
            (Some(l), _) if l.len() > 1 => cat!["  ⚠ ", l.len(), " SESSIONS SHARE THIS INBOX"],
            (None, Some(off)) => {
                let said: Vec<Js> = names.iter().map(|n| (*n).clone()).collect();
                let unit = match (off.iter().any(|s| s.level0), off.len()) { (true, 1) => " process", (true, _) => " processes", _ => " session(s)" };
                cat!["  ⚠ ", off.len(), unit, " here declared OFF-BUS (", AGENT_VAR, "=", text::join(&said, ", "), ")"]
            }
            _ => Js::new(),
        };
        let waiting = match (c.pending, c.error) {
            (Some(0), _) => Js::new(),
            (Some(n), _) => cat![n, " pending"],
            (None, code) => cat!["⚠ inbox unreadable (", code.flatten().unwrap_or_else(|| "undefined".into()), ")"],
        };
        let link = c.link.map_or_else(Js::new, |l| cat!["  ⚠ ", l]);
        let dot = if l.is_some() { "●" } else if hidden { "?" } else { "○" };
        out.line(&cat!["  ", dot, " ", text::pad_end(id, 18), " ", text::pad_end(&state, 39), " ", waiting, link, many]);
    }
    // who receives mail is not who holds this directory
    let others: Vec<&live::Present> = live.tree.iter().filter(|s| s.agent.as_ref().is_none_or(Vec::is_empty)).collect();
    if !others.is_empty() {
        if flag("--all") {
            for s in &others {
                let tag = if s.bare {
                    text::j("off bus (--bare)")
                } else {
                    s.declared.as_ref().map_or_else(|| text::j("off bus"), |d| cat!["off bus (", d, ")"])
                };
                let pid = cat!["running (", live::named(std::iter::once((s.pid, &s.id)), ","), ")"];
                out.line(&cat!["  ○ ", text::pad_end(&tag, 18), " ", text::pad_end(&pid, 40), s.cwd]);
            }
        } else {
            let unit = match (others.iter().any(|s| s.level0), others.len()) { (true, 1) => "process", (true, _) => "processes", _ => "session(s)" };
            out.line(&cat!["\n  ⚠ ", others.len(), " other live ", unit, " in this tree receive no mail — but they are"]);
            out.line(&text::j("    WRITING somewhere in it. Run 'who --all' to see where."));
        }
    }
    // the condition that loses mail in silence
    let shared: Vec<Js> = live.running.iter().filter(|(_, v)| v.len() > 1 && !v.iter().any(|s| s.level0)).map(|(id, v)| cat!["'", id, "' has ", v.len(), " live sessions"]).collect();
    if !shared.is_empty() {
        out.line(&cat!["\n  ⚠ ", text::join(&shared, "; "), "."]);
        out.line(&text::j("    Mail is drained by whichever ends a turn FIRST — the others never see it,"));
        out.line(&text::j("    and the sender is still told it was delivered."));
        let pad = match cfg.leader() {
            None => return Err(fails("Cannot read properties of undefined (reading 'length')")),
            Some(Value::Null) => return Err(fails("Cannot read properties of null (reading 'length')")),
            Some(Value::Str(s)) => s.len().max(4),
            Some(Value::Arr(a)) => a.0.len().max(4),
            Some(_) => 0,
        };
        let leader = cfg.leader_text();
        out.line(&text::j("    Fix, and the first one needs nothing typed at launch:"));
        out.line(&text::j("      give the second session its OWN directory and add it to .comm/config.json,"));
        out.line(&cat!["      then start it there — it keeps its own inbox and can still write to '", leader, "'."]);
        out.line(&text::j("    Or declare identity per session, which is the only way when the directory is shared:"));
        // the command of the program whose sessions share an inbox
        let command = live.running.iter().find(|(_, v)| v.len() > 1 && !v.iter().any(|s| s.level0)).and_then(|(_, v)| v.first()).map_or_else(|| text::j(host::words().command), |s| s.command.clone());
        out.line(&cat!["      ", AGENT_VAR, "=", text::pad_end(&leader, pad), " ", command, "   # the one that should get the mail"]);
        out.line(&cat!["      ", AGENT_VAR, "=", text::pad_end(&text::j("none"), pad), " ", command, "   # off the bus: receives nothing AND cannot send"]);
    }
    let corrupt = config::comm_path(root, &["corrupt"]);
    let n = if files::exists(&corrupt) { files::list(&corrupt)?.len() } else { 0 };
    if n > 0 {
        out.line(&cat!["\n  ⚠ ", n, " corrupt message file(s) in .comm/corrupt/"]);
    }
    if hidden {
        out.line(&text::j("\n  ● running   ? visibility limited (mail waits in the inbox)"));
        out.line(&text::j("  ⚠ this command runs in a sandbox that hides other processes: who is running cannot be said from here. A message sent now waits in its inbox."));
    } else {
        out.line(&text::j("\n  ● running   ○ not running (mail waits for it)"));
    }
    Ok(())
}

fn turn_said(t: &live::Turn) -> Js {
    match t.state {
        Some("busy") => text::j(" · working"),
        Some(_) => {
            let age = t.at.flatten().map(|at| text::round((time::now_ms() - at) / 60000.0).max(0.0));
            age.map_or_else(|| text::j(" · IDLE"), |m| cat![" · IDLE ", m, " min"])
        }
        None if t.waiting => text::j(" · WAITING on a dialog"),
        None => match t.status.as_ref().filter(|s| !s.is_empty()) {
            Some(s) => cat![" · ", s, " (its runtime's word)"],
            None => text::j(" · turn ?"),
        },
    }
}
