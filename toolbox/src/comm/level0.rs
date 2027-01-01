//! What the bus says differently of an agent at level 0 (a program the config declares, no hook of it), and to a hook no
//! program of that agent ran. A project without "programs" reaches none of the first.

use super::Answer;
use crate::caller;
use crate::config::{self, Config};
use crate::host::declared::{Declared, CANNOT_SAY};
use crate::json::{Obj, Value};
use crate::mail::Message;
use crate::names::TAG;
use crate::text::{self, Js};
use crate::{files, Fail, Out};

/// `whoami` of a named folder: refused when who calls is not that agent.
pub(super) fn unless_nobody(cfg: &Config, name: Option<Js>) -> Result<Option<Js>, Fail> {
    match name.as_deref().and_then(|n| caller::refusal(cfg, n)) {
        Some(why) => Err(Fail::new(why)),
        None => Ok(name),
    }
}

/// A hook another program ran: nothing is read, drained or marked. Its refusal is told where it costs no turn.
pub(super) fn hook_of_nobody(cfg: &Config, me: &[u16], session_start: bool) -> Option<Answer> {
    let (why, host_called) = caller::hook_refusal(cfg, me)?;
    let said = cat![TAG, " FROM THE BUS: ", why];
    if session_start && host_called {
        return Some(Answer::Tell(said));
    }
    if !host_called {
        crate::hook::complain(&said);
    }
    Some(Answer::Nothing)
}

/// `send`'s status line: how the mail will be read, never "at its turn boundary". `running`: None when no session is.
pub(super) fn sent_to(out: &mut Out, root: &[u16], cfg: &Config, to: &[u16], program: &Declared, running: Option<&Js>) {
    let read = reads(root, cfg, to, program);
    let name = config::name_said(&program.name);
    match running {
        None => out.line(&cat!["  '", to, "' is NOT running — held in inbox. Level 0 (", name, "), no hook there: ", read, "."]),
        Some(run) => out.line(&cat!["  ", run, " — level 0 (", name, "), no hook there: ", read, ". Busy or idle: ", CANNOT_SAY, "."]),
    }
}

/// By its instructions file, from its own folder.
fn reads(root: &[u16], cfg: &Config, to: &[u16], program: &Declared) -> Js {
    let Some(file) = &program.instructions else {
        return text::j("it is read by `inbox`, typed by the agent itself, and \"programs\" names no file that would tell it to");
    };
    let dot = text::j(".");
    let there = files::exists(&config::resolve(&[root, cfg.dir_of(to).unwrap_or(&dot), file]));
    let missing = if there { "" } else { ", which is not there yet" };
    cat!["it is read by `inbox`, typed by the agent itself, as its instructions (", config::name_said(file), missing, ") have it: at its start and at its end of work"]
}

/// The command `inbox` proposes. An agent with no hook reads from its own folder, where `.comm/bin` is not: the program
/// that was called is named.
pub(super) fn call(root: &[u16], cfg: &Config, who: &[u16]) -> Js {
    if caller::level0(cfg, who).is_none() {
        return text::j("node .comm/bin/comm.mjs");
    }
    let word = |p: Js| {
        let plain = p.iter().all(|&c| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b"/._-+".contains(&b)));
        if plain {
            p
        } else {
            let parts: Vec<&[u16]> = text::split(&p, '\'').collect();
            cat!["'", text::join(&parts, "'\\''"), "'"]
        }
    };
    match std::env::current_exe() {
        Ok(program) => cat![word(files::name(program.as_os_str())), " comm"],
        Err(_) => cat!["node ", word(config::comm_path(root, &["bin", "comm.mjs"]))],
    }
}

/// Said in the log of a level-0 agent alone: one message, by its id, by the agent it was for.
pub(super) fn mark(cfg: &Config, who: &[u16], msgs: &mut [Message]) {
    if caller::level0(cfg, who).is_some() {
        for m in msgs {
            m.fields.put_str("dismissed_by", who);
        }
    }
}

/// It read it by `inbox` and dismissed it by its id, as it was told to.
pub(super) fn dismissed_by_itself(cfg: &Config, m: &Obj, to: &[u16]) -> bool {
    m.at("dismissed_by").and_then(Value::str).is_some_and(|by| by == to) && caller::level0(cfg, to).is_some()
}

/// Nobody knows it was not read.
pub(super) fn dismissed(when: &[u16], to: &[u16]) -> Js {
    cat!["? ", when, " dismissed by hand by ", to, ", whether it was read is not known"]
}

/// A pending message of a level-0 agent: no relaunch and no turn end delivers it.
pub(super) fn pending(cfg: &Config, to: &[u16]) -> Option<Js> {
    caller::level0(cfg, to).is_some().then(|| cat!["⧗ pending — '", to, "' is level 0, no hook there: it lands when it reads its inbox"])
}
