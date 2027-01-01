//! The judge's way into what no command line reaches (`<tool> probe <function>`, its build alone): each line of stdin is the
//! JSON list of one call's arguments; each line said is the JSON of what came back, `{"throws": ..}` for a JavaScript
//! error. test/port/probe.mjs says the same of Node's export.

use crate::json::{self, Obj, Value};
use crate::registry::{self, number, object, Entry};
use crate::text::{self, Js};
use crate::{host, relay_due, time, usage, Fail, Out};
use std::io::Read;

/// A key taken out of an argument.
fn take(v: &mut Value, k: &str) -> Option<Value> {
    let Value::Obj(o) = v else { return None };
    o.get_mut(&text::j(k)).map(|slot| std::mem::replace(slot, Value::Null))
}

fn entry(mut v: Value) -> Entry {
    Entry { pid: v.at("pid").map_or(0.0, |p| number(Some(p))), transcript: take(&mut v, "transcript"), agent: take(&mut v, "agent"), source: take(&mut v, "source") }
}

fn text_or_null(s: Option<Js>) -> Value {
    s.map_or(Value::Null, Value::Str)
}

fn word(s: &str) -> Value {
    Value::Str(text::j(s))
}

/// None: no such function.
fn registry_call(f: &str, mut args: Vec<Value>) -> Option<Result<Value, Fail>> {
    let mut next = {
        let mut rest = std::mem::take(&mut args).into_iter();
        move || rest.next()
    };
    let first = next();
    let second = next();
    let a = first.as_ref();
    Some(Ok(match f {
        "processState" => word(registry::process_state(a)),
        "startTimeOf" => registry::start_time_of(number(a)).map_or(Value::Null, Value::Num),
        "bootId" => text_or_null(registry::boot_id()),
        "registryDir" => Value::Str(registry::registry_dir()),
        "sessionPid" => Value::Num(a.map_or_else(registry::own_session, |p| registry::session_pid(number(Some(p))))),
        "record" => registry::record(entry(first?)),
        "refresh" => return Some(registry::refresh(entry(first?))),
        "lookup" => return Some(registry::lookup(number(a))),
        "entries" => return Some(registry::entries().map(|l| Value::Arr(json::Arr(l)))),
        "witnessStart" => {
            let pid = a.and_then(|o| o.at("pid")).map_or_else(registry::own_session, |p| number(Some(p)));
            return Some(registry::witness_start(a.and_then(|o| o.at("sid")), a.and_then(|o| o.at("root")), pid));
        }
        "programFor" => {
            let agent = registry::string(second.as_ref()).unwrap_or_default();
            registry::program_for(a, &agent).map_or(Value::Null, word)
        }
        "sort" => return Some(Ok(sorted(first, second))),
        "PROGRAMS" => Value::Arr(json::Arr(crate::host::PROGRAMS.into_iter().map(word).collect())),
        _ => return None,
    }))
}

fn s_of(v: Option<&Value>) -> Js {
    v.and_then(Value::str).cloned().unwrap_or_default()
}

/// A JavaScript default: the clock, when the argument is not given.
fn now_of(v: Option<&Value>) -> f64 {
    v.map_or_else(time::now_ms, |v| number(Some(v)))
}

fn string(s: Js) -> Value {
    Value::Str(s)
}

fn usage_call(f: &str, mut args: Vec<Value>) -> Option<Result<Value, Fail>> {
    let first = args.first();
    Some(Ok(match f {
        "thresholdsFor" => {
            let ts = usage::thresholds_for(first, &s_of(args.get(1)));
            object(["session", "week"].into_iter().zip(ts).filter_map(|(k, t)| t.map(|t| (k, Value::Num(t)))).collect())
        }
        "usagePath" => string(usage::usage_path()),
        "undatedPath" => string(usage::undated_path()),
        "read" => usage::read().unwrap_or(Value::Null),
        "undatedNote" => string(usage::undated_note(now_of(first))),
        "feeds" => return Some(host::first().feeds(&s_of(first)).map(Value::Bool)),
        "oursStatus" => return Some(host::first().ours_status(first).map(Value::Bool)),
        "seenKey" => text_or_null(usage::seen_key(first, args.get(1).map_or_else(|| f64::from(std::process::id()), |p| number(Some(p))))),
        "gate" => {
            let now = now_of(args.get(2));
            let reading = (args.len() > 3).then(|| args.remove(3)); // no panic: the length was read
            return Some(usage::gate(args.first(), &s_of(args.get(1)), now, reading));
        }
        "check" => {
            let o = first?;
            let bus = o.at("bus").and_then(Value::str);
            return Some(usage::check(host::first(), &s_of(o.at("projectRoot")), &s_of(o.at("agentRoot")), bus.map(Vec::as_slice), now_of(o.at("now"))).map(string));
        }
        "statusline" => {
            let raw = text::lossy(&s_of(first));
            let project = args.get(2).and_then(|o| o.at("project")).and_then(Value::str);
            return Some(usage::statusline(raw.as_bytes(), now_of(args.get(1)), project.map(Vec::as_slice)).map(string));
        }
        _ => return None,
    }))
}

fn relay_due_call(f: &str, args: Vec<Value>) -> Option<Result<Value, Fail>> {
    let first = args.first();
    let host = host::first();
    Some(Ok(match f {
        "lastContext" => host.context(&s_of(first), args.get(1).map_or(relay_due::TAIL, |n| number(Some(n)))).unwrap_or(Value::Null),
        "thresholdOf" => relay_due::threshold_of(first, &s_of(args.get(1))).map_or(Value::Null, Value::Num),
        "armedFor" => return Some(relay_due::armed_for(first, &s_of(args.get(1)), now_of(args.get(2))).map(Value::Bool)),
        "agentOf" => {
            let o = first?;
            return Some(relay_due::agent_of(&s_of(o.at("root")), o.at("cfg"), &s_of(o.at("agentRoot"))).map(text_or_null));
        }
        "due" | "notice" => {
            let o = first?;
            let (root, agent, relay_bin) = (s_of(o.at("root")), s_of(o.at("agent")), s_of(o.at("relayBin")));
            let ask = relay_due::Ask {
                host,
                root: &root,
                cfg: o.at("cfg"),
                agent: &agent,
                payload: o.at("payload"),
                relay_bin: &relay_bin,
                mark: o.at("mark").is_none_or(Value::truthy),
                now: now_of(o.at("now")),
            };
            return Some(if f == "due" { relay_due::due(&ask) } else { relay_due::notice(&ask) });
        }
        _ => return None,
    }))
}

/// The places of `list` in the order `sort(cmp)` leaves them, `cmp` one of the two the tools give V8: v8sort against Node.
fn sorted(list: Option<Value>, mode: Option<Value>) -> Value {
    let Some(Value::Arr(mut list)) = list else { return Value::Null };
    let desc = mode.as_ref().and_then(Value::str).is_some_and(|m| text::eq(m, "desc"));
    let pairs: Vec<(usize, f64)> = std::mem::take(&mut list.0).iter().map(|v| number(Some(v))).enumerate().collect();
    let sorted = crate::v8sort::sort(pairs, |a, b| if desc { a.1.partial_cmp(&b.1) != Some(std::cmp::Ordering::Less) } else { a.1 < b.1 });
    Value::Arr(json::Arr(sorted.into_iter().map(|(i, _)| Value::Num(i as f64)).collect()))
}

pub fn run(tool: &str, f: &str) -> i32 {
    let mut input = Vec::new();
    if std::io::stdin().read_to_end(&mut input).is_err() {
        return 2;
    }
    let mut out = Out::default();
    let mut code = 0;
    for line in input.split(|&b| b == b'\n').filter(|l| !l.is_empty()) {
        let Some(Value::Arr(mut args)) = registry::parsed(line) else {
            out.error(&text::j("probe: a line is no JSON list"));
            code = 2;
            break;
        };
        let args = std::mem::take(&mut args.0);
        let answer = match tool {
            "registry" => registry_call(f, args),
            "usage" => usage_call(f, args),
            "relay-due" => relay_due_call(f, args),
            _ => None,
        };
        let Some(answer) = answer else {
            out.error(&cat!["probe: no function ", text::j(f), " of ", text::j(tool)]);
            code = 2;
            break;
        };
        let value = answer.unwrap_or_else(|e| {
            let mut o = Obj::new();
            o.put_str("throws", &e.msg);
            Value::Obj(o)
        });
        match json::stringify(&value, 0) {
            Some(s) => out.line(&s),
            None => out.line(&json::stringify(&object(vec![("throws", word("Maximum call stack size exceeded"))]), 0).unwrap_or_default()),
        }
    }
    out.flush();
    code
}
