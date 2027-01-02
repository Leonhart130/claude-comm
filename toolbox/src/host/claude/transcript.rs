//! F4. What the rows of Claude Code's transcript say of a turn, and of the last call (`rowVerdict` and its neighbours in
//! bin/wake.mjs, which says how each was measured).

use super::{part, plus};
use crate::host::{Call, Since, Turning};
use crate::json::{self, Value};
use crate::text::{self, Js};
use crate::{time, Fail};

/// `x.k` of an element: reading a key of null throws.
fn of<'a>(x: &'a Value, k: &str) -> Result<Option<&'a Value>, Fail> {
    match x {
        Value::Null => Err(Fail::new(cat!["Cannot read properties of null (reading '", k, "')"])),
        _ => Ok(x.at(k)),
    }
}

fn typed(x: &Value, what: &str) -> Result<bool, Fail> {
    Ok(of(x, "type")?.is_some_and(|t| t.is(what)))
}

/// One element of `join("")`: nothing for null and undefined.
fn joined(v: Option<&Value>, out: &mut Js) -> Result<(), Fail> {
    match v {
        None | Some(Value::Null) => Ok(()),
        Some(v) => {
            out.extend(json::string_of(Some(v)).ok_or_else(|| Fail::said("Cannot convert object to primitive value"))?);
            Ok(())
        }
    }
}

/// `textOf(c)`: the text a content holds.
fn text_of(c: Option<&Value>) -> Result<Js, Fail> {
    match c {
        Some(Value::Str(s)) => Ok(s.clone()),
        Some(Value::Arr(a)) => {
            let mut out = Js::new();
            for x in &a.0 {
                if typed(x, "text")? {
                    joined(x.at("text"), &mut out)?;
                } else if typed(x, "tool_result")? {
                    of_result(x, &mut out)?;
                }
            }
            Ok(out)
        }
        _ => Ok(Js::new()),
    }
}

/// The text of a tool result's `content`.
fn of_result(x: &Value, out: &mut Js) -> Result<(), Fail> {
    match x.at("content") {
        Some(Value::Str(s)) => out.extend_from_slice(s),
        Some(Value::Arr(a)) => {
            for y in &a.0 {
                joined(of(y, "text")?.filter(|t| t.truthy()), out)?;
            }
        }
        _ => {}
    }
    Ok(())
}

/// `Array.isArray(c) && c.some((x) => x.type === "tool_result" && also(x))`
fn some_result(c: Option<&Value>, mut also: impl FnMut(&Value) -> Result<bool, Fail>) -> Result<bool, Fail> {
    if let Some(Value::Arr(a)) = c {
        for x in &a.0 {
            if typed(x, "tool_result")? && also(x)? {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

fn has_result(c: Option<&Value>) -> Result<bool, Fail> {
    some_result(c, |_| Ok(true))
}

/// `t.replace(/^\s*/, "")`
fn lead(t: &[u16]) -> &[u16] {
    let from = t.iter().position(|&c| !text::is_space(c)).unwrap_or(t.len());
    t.get(from..).unwrap_or_default()
}

fn begins(t: &[u16], any: &[&str]) -> bool {
    let t = lead(t);
    any.iter().any(|a| text::starts_with(t, a))
}

/// `^\s*\[Request interrupted by user[^\]]*\]\s*$`
fn whole_marker(t: &[u16]) -> bool {
    let Some(rest) = lead(t).strip_prefix(text::j("[Request interrupted by user").as_slice()) else { return false };
    let Some(close) = rest.iter().position(|&c| c == u16::from(b']')) else { return false };
    rest.get(close + 1..).unwrap_or_default().iter().all(|&c| text::is_space(c))
}

/// An interruption is a row that IS the marker.
fn interrupted(c: Option<&Value>, t: &[u16]) -> Result<bool, Fail> {
    if begins(t, &["[Request interrupted"]) && !has_result(c)? {
        return Ok(true);
    }
    some_result(c, |x| {
        let mut said = Js::new();
        of_result(x, &mut said)?;
        Ok(whole_marker(&said))
    })
}

fn content(r: &Value) -> Option<&Value> {
    r.at("message").and_then(|m| m.at("content"))
}

fn synthetic(r: &Value) -> bool {
    r.at("message").and_then(|m| m.at("model")).is_some_and(|m| m.is("<synthetic>"))
}

fn says(r: &Value, k: &str, what: &str) -> bool {
    r.at(k).is_some_and(|v| v.is(what))
}

/// `rowVerdict`: "idle", "busy", or nothing when the row decides nothing.
pub fn row_verdict(r: &Value) -> Result<Option<&'static str>, Fail> {
    if !r.truthy() || json::truthy(r.at("isSidechain")) {
        return Ok(None);
    }
    if says(r, "type", "system") {
        return Ok(if says(r, "subtype", "turn_duration") {
            Some("idle")
        } else {
            says(r, "subtype", "scheduled_task_fire").then_some("busy")
        });
    }
    if says(r, "type", "assistant") {
        return Ok(Some(if json::truthy(r.at("isApiErrorMessage")) || synthetic(r) { "idle" } else { "busy" }));
    }
    if !says(r, "type", "user") {
        return Ok(None);
    }
    if json::truthy(r.at("isCompactSummary")) || matches!(r.at("queueTranscriptOnly"), Some(Value::Bool(true))) {
        return Ok(None);
    }
    let c = content(r);
    let t = text_of(c)?;
    if interrupted(c, &t)? {
        return Ok(Some("idle"));
    }
    if json::truthy(r.at("isMeta")) {
        let resumed = ["Stop hook feedback:", "You can continue now", "Your claude.ai usage limit has reset", "Another Claude session sent a message",
            "Base directory for this skill", "[Cross-session idle notice]"];
        return Ok(begins(&t, &resumed).then_some("busy"));
    }
    if !has_result(c)? && begins(&t, &["<command-name>", "<command-message>", "<local-command-"]) {
        return Ok(None);
    }
    Ok(Some("busy"))
}

/// `turnState`: the state of a transcript, rows oldest first, and the row that decided.
pub fn turn_state(rows: &[Value]) -> Result<Turning, Fail> {
    let mut stop_reported = false;
    for (i, r) in rows.iter().enumerate().rev() {
        if says(r, "type", "system") && says(r, "subtype", "stop_hook_summary") {
            stop_reported = true;
        }
        let Some(v) = row_verdict(r)? else { continue };
        let ended = r.at("message").and_then(|m| m.at("stop_reason")).is_some_and(|s| s.is("end_turn"));
        if v == "busy" && says(r, "type", "assistant") && ended {
            return Ok(Turning { state: if stop_reported { "busy" } else { "ending" }, row: Some(i) });
        }
        return Ok(Turning { state: v, row: Some(i) });
    }
    Ok(Turning { state: "idle", row: None })
}

fn stamp(r: &Value) -> Option<f64> {
    json::string_of(r.at("timestamp")).and_then(|t| time::date_parse(&t))
}

/// `lastCall`: when the last real call of the session's own was made, and the context it carried.
pub fn last_call(rows: &[Value]) -> Result<Option<Call>, Fail> {
    for r in rows.iter().rev() {
        if !r.truthy() || !says(r, "type", "assistant") || json::truthy(r.at("isSidechain")) || json::truthy(r.at("isApiErrorMessage")) || synthetic(r) {
            continue;
        }
        let usage = r.at("message").and_then(|m| m.at("usage")).filter(|u| u.truthy());
        let (Some(usage), Some(at)) = (usage, stamp(r)) else { continue };
        // the sums take the values out of a copy: `+` of what is there
        let mut copy = match usage {
            Value::Obj(o) => {
                let mut c = json::Obj::new();
                for k in ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"] {
                    if let Some(v) = o.at(k) {
                        c.put(k, v.clone());
                    }
                }
                Value::Obj(c)
            }
            _ => Value::Null,
        };
        let sum = plus(part(&mut copy, "input_tokens"), part(&mut copy, "cache_read_input_tokens"))
            .and_then(|s| plus(s, part(&mut copy, "cache_creation_input_tokens")));
        return match sum {
            Some(context) => Ok(Some(Call { at, context })),
            None => Err(Fail::said("Cannot convert object to primitive value")),
        };
    }
    Ok(None)
}

/// `describe`: which row decided, in words, and how old it is.
pub fn describe(state: &str, row: Option<&Value>, now: f64) -> Result<Js, Fail> {
    let Some(row) = row else { return Ok(text::j("no turn in the transcript yet")) };
    let c = content(row);
    let t = text_of(c)?;
    let what = if says(row, "type", "system") {
        "the turn closed"
    } else if says(row, "type", "assistant") {
        if json::truthy(row.at("isApiErrorMessage")) || synthetic(row) {
            "the turn ended on an error"
        } else if !row.at("message").and_then(|m| m.at("stop_reason")).is_some_and(|s| s.is("end_turn")) {
            "a tool call"
        } else if state == "busy" {
            "a Stop hook blocked and the model is answering it"
        } else {
            "a reply ended, its Stop hook still running"
        }
    } else if interrupted(c, &t)? {
        "interrupted by the user"
    } else if has_result(c)? {
        "a tool result"
    } else if json::truthy(row.at("isMeta")) {
        "a Stop hook block or a resumed turn"
    } else if begins(&t, &["<bash-"]) {
        "a ! shell command"
    } else {
        "a prompt"
    };
    let ago = match stamp(row) {
        // `Math.round` goes up on a half
        Some(at) => cat![", ", text::number(text::round((now - at) / 1000.0).max(0.0)), "s ago"],
        None => Js::new(),
    };
    Ok(cat!["last transcript row: ", what, ago])
}

/// `sinceArming`: what the rows written since a deferred action was armed say.
pub fn since_arming(rows: &[Value]) -> Result<Since, Fail> {
    let mut ended = false;
    for r in rows {
        if !r.truthy() || json::truthy(r.at("isSidechain")) {
            continue;
        }
        if says(r, "type", "system") && says(r, "subtype", "turn_duration") {
            if ended {
                return Ok(Since::Cancel(text::j("a second turn ran after the one that asked")));
            }
            ended = true;
            continue;
        }
        let attached = r.at("attachment");
        if says(r, "type", "attachment") && attached.and_then(|a| a.at("type")).is_some_and(|t| t.is("queued_command")) {
            let prompt = match attached.and_then(|a| a.at("prompt")).filter(|p| p.truthy()) {
                Some(p) => json::string_of(Some(p)).ok_or_else(|| Fail::said("Cannot convert object to primitive value"))?,
                None => Js::new(),
            };
            return Ok(Since::Cancel(text::j(if begins(&prompt, &["<task-notification>"]) {
                "a background task ended during the last turn and its notice resumed it"
            } else {
                "somebody typed into the session while its last turn ran"
            })));
        }
        let Some(v) = row_verdict(r)? else { continue };
        let tool = has_result(content(r))?;
        // the asking turn's own remainder: the arming call's tool result, the final answer
        if !ended && v == "busy" && (says(r, "type", "assistant") || (says(r, "type", "user") && tool)) {
            continue;
        }
        let why = if v == "idle" {
            "the turn was interrupted, or ended on an error - that is not a finished report"
        } else if says(r, "type", "user") && json::truthy(r.at("isMeta")) {
            "mail was delivered into the session after the action was asked (its Stop hook blocked), or a turn resumed"
        } else if ended {
            "a new turn began after the one that asked"
        } else {
            "a new prompt reached the session before its turn ended"
        };
        return Ok(Since::Cancel(text::j(why)));
    }
    Ok(Since::Ended(ended))
}
