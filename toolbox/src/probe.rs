//! The judge's way into what no command line reaches (`<tool> probe <function>`, its build alone): each line of stdin is the
//! JSON list of one call's arguments; each line said is the JSON of what came back, `{"throws": ..}` for a JavaScript
//! error. test/port/probe.mjs says the same of Node's export.

use crate::config::Config;
use crate::json::{self, Obj, Value};
use crate::regex::Regex;
use crate::registry::{self, number, object, Entry};
use crate::text::{self, Js};
use crate::{rules, Fail, Out};
use std::io::BufRead;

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
        // the value as it was given, for the type is part of the question
        "lookup" => return Some(registry::lookup_value(a.unwrap_or(&Value::Null))),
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

/// The places of `list` in the order `sort(cmp)` leaves them, `cmp` one of the two the tools give V8: v8sort against Node.
fn sorted(list: Option<Value>, mode: Option<Value>) -> Value {
    let Some(Value::Arr(mut list)) = list else { return Value::Null };
    let desc = mode.as_ref().and_then(Value::str).is_some_and(|m| text::eq(m, "desc"));
    let pairs: Vec<(usize, f64)> = std::mem::take(&mut list.0).iter().map(|v| number(Some(v))).enumerate().collect();
    let sorted = crate::v8sort::sort(pairs, |a, b| if desc { a.1.partial_cmp(&b.1) != Some(std::cmp::Ordering::Less) } else { a.1 < b.1 });
    Value::Arr(json::Arr(sorted.into_iter().map(|(i, _)| Value::Num(i as f64)).collect()))
}

/// `new RegExp(p, flags).exec(text)`, its places and its named groups' places; `{error}` for a pattern it refuses.
fn matched(pattern: &[u16], flags: &[u16], text: &[u16]) -> Value {
    let re = match Regex::new(pattern, text::eq(flags, "m")) {
        Ok(re) => re,
        Err(why) => return object(vec![("error", Value::Str(why))]),
    };
    let span = |s: &Option<(usize, usize)>| s.map_or(Value::Null, |(a, b)| Value::Arr(json::Arr(vec![Value::Num(a as f64), Value::Num(b as f64)])));
    let found = match re.exec(text) {
        Ok(Some(found)) => found,
        Ok(None) => return Value::Null,
        Err(_) => return object(vec![("tooLong", Value::Bool(true))]),
    };
    let mut named = Obj::new();
    for (name, groups) in &re.names {
        // of several that took part, the last
        if let Some(s) = groups.iter().rev().filter_map(|&g| found.get(g)).find(|s| s.is_some()) {
            named.set(name.clone(), span(s));
        }
    }
    object(vec![("spans", Value::Arr(json::Arr(found.iter().map(span).collect()))), ("named", Value::Obj(named))])
}

/// What a class and a case-blind match say of every unit.
fn units() -> Value {
    let list = |v: Vec<Value>| Value::Arr(json::Arr(v));
    let mut out = vec![list((0..=0xffffu16).map(|c| Value::Num(f64::from(crate::regex::fold(c)))).collect())];
    for class in ["\\s", "\\w", "\\d", ".", "(?i:[^a-z])", "(?i:\\W)", "(?i:[\\u0080-\\uffff])", "(?i:[^\\u0000-\\u007f])"] {
        let re = Regex::new(&text::j(class), false).ok();
        let members = (0..=0xffffu16).filter(|&c| re.as_ref().is_some_and(|re| re.test(&[c]) == Ok(true)));
        out.push(list(members.map(|c| Value::Num(f64::from(c))).collect()));
    }
    list(out)
}

fn regex_call(f: &str, args: &[Value]) -> Option<Result<Value, Fail>> {
    let text_of = |i: usize| args.get(i).and_then(Value::str).cloned().unwrap_or_default();
    Some(Ok(match f {
        "regex" => matched(&text_of(0), &text_of(1), &text_of(2)),
        "units" => units(),
        _ => return None,
    }))
}

fn words(list: Vec<Js>) -> Value {
    Value::Arr(json::Arr(list.into_iter().map(Value::Str).collect()))
}

fn thrown(list: Result<Vec<Js>, Js>) -> Result<Value, Fail> {
    list.map(words).map_err(Fail::new)
}

/// The library of `toolbox config`, called as Node's exports are: the config first, then the agent.
fn config_call(f: &str, args: Vec<Value>) -> Option<Result<Value, Fail>> {
    let mut args = args.into_iter();
    let first = args.next().unwrap_or(Value::Null);
    let second = args.next();
    let name = second.as_ref().and_then(Value::str).cloned();
    let only = name.as_deref();
    let agent = only.unwrap_or_default();
    let yes = |b: bool| Value::Bool(b);
    Some(Ok(match f {
        "handoffFaults" => words(rules::handoff_faults(&first)),
        "sayFault" => first.str().and_then(|s| rules::say_fault(s)).map_or(Value::Null, Value::Str),
        "cutNames" => {
            let said = match second {
                Some(Value::Arr(mut a)) => std::mem::take(&mut a.0).into_iter().filter_map(|v| v.str().cloned()).collect(),
                _ => Vec::new(),
            };
            words(rules::cut_names(&first, said))
        }
        "EFFORTS" => Value::Arr(json::Arr(crate::host::EFFORTS.into_iter().map(word).collect())),
        "NO_SOURCE" => word(rules::NO_SOURCE),
        _ => {
            let cfg = Config::of(first);
            match f {
                "allFaults" => {
                    let one = |x: rules::Fault| object(vec![("key", Value::Str(x.key)), ("says", Value::Str(x.says)), ("refuses", x.refuses.map_or(Value::Null, word))]);
                    Value::Arr(json::Arr(rules::all_faults(&cfg, only).into_iter().map(one).collect()))
                }
                "gatherOf" => {
                    let g = rules::gather_of(&cfg, agent);
                    object(vec![("ms", Value::Num(g.ms)), ("now", words(g.now)), ("said", words(g.said)), ("usage", yes(g.usage))])
                }
                "sourcesOn" => Value::Arr(json::Arr(rules::sources_on(&cfg, agent).into_iter().map(word).collect())),
                "reopenFaults" => words(rules::reopen_faults(&cfg, only)),
                "usageFaults" => words(rules::usage_faults(&cfg, only)),
                "usageRefuses" => yes(rules::usage_refuses(&cfg)),
                "watchFaults" => return Some(thrown(rules::watch_faults(&cfg))),
                _ => return None,
            }
        }
    }))
}

fn guard_call(f: &str, args: Vec<Value>) -> Option<Result<Value, Fail>> {
    let mut args = args.into_iter();
    let first = args.next().unwrap_or(Value::Null);
    let second = args.next().and_then(|v| v.str().cloned()).unwrap_or_default();
    let now = args.next().and_then(|v| v.number()).unwrap_or_default();
    Some(match f {
        "declared" => {
            let cfg = Config::of(first);
            let d = crate::guard::declared(&cfg, &second).and_then(|d| json::stringify(d, 0)).and_then(|s| registry::parsed(text::lossy(&s).as_bytes()));
            Ok(d.unwrap_or(Value::Null))
        }
        "checks" => crate::guard::checks(&first, &second, now).map(|list| {
            let one = |c: crate::guard::Check| object(vec![("check", word(c.check)), ("ok", Value::Bool(c.ok)), ("says", Value::Str(c.says))]);
            Value::Arr(json::Arr(list.into_iter().map(one).collect()))
        }),
        _ => return None,
    })
}

/// A caller as `callerOf` gives it.
fn caller(v: &Value) -> crate::team::Caller {
    let said = |k: &str| v.at(k).and_then(Value::str).cloned();
    let num = |k: &str| v.at(k).and_then(Value::number).unwrap_or_default();
    crate::team::Caller { session: v.at("session").is_some_and(Value::truthy), pid: num("pid"), unknown: said("unknown"), agent: said("agent"), nested: num("nested") }
}

fn caller_value(c: crate::team::Caller) -> Value {
    if !c.session {
        return object(vec![("session", Value::Bool(false))]);
    }
    let mut pairs = vec![("session", Value::Bool(true)), ("pid", Value::Num(c.pid))];
    match c.unknown {
        Some(why) => pairs.push(("unknown", Value::Str(why))),
        None => pairs.extend([("agent", text_or_null(c.agent)), ("nested", Value::Num(c.nested))]),
    }
    object(pairs)
}

/// The library of `toolbox team`, called as Node's exports are. `held` keeps the locks taken until the probe ends, as
/// Node releases them at its exit.
fn team_call(f: &str, args: Vec<Value>, held: &mut Vec<crate::team::Lock>) -> Option<Result<Value, Fail>> {
    use crate::team;
    let mut args = args.into_iter();
    let mut next = move || args.next().unwrap_or(Value::Null);
    let first = next();
    let text_of = |v: &Value| v.str().cloned().unwrap_or_default();
    Some(Ok(match f {
        "roleOf" => return Some(team::role_of(&Config::of(first), &text_of(&next())).map(Value::Str)),
        "callerOf" => caller_value(team::caller_of(Some(&first).filter(|s| s.truthy()))),
        "judge" => {
            let (c, agent) = (caller(&next()), text_of(&next()));
            let root = crate::config::cwd().and_then(|c| crate::config::find_root(&c)).unwrap_or_default();
            return Some(team::judge(&root, &Config::of(first), &c, &agent).map(|j| object(vec![("ok", Value::Bool(j.ok)), (if j.ok { "by" } else { "why" }, Value::Str(j.said))])));
        }
        "openRequest" => {
            let (cfg, agent, asker) = (Config::of(next()), text_of(&next()), text_of(&next()));
            return Some(team::open_request(&text_of(&first), &cfg, &agent, &asker).map(Value::Bool));
        }
        "withdraw" => {
            let (cfg, c, agent) = (Config::of(next()), caller(&next()), text_of(&next()));
            let now = next().at("now").and_then(Value::number).unwrap_or_default();
            let r = team::withdraw(&text_of(&first), &cfg, &c, &agent, now);
            object(vec![("ok", Value::Bool(r.ok)), ("code", Value::Num(f64::from(r.code))), ("line", Value::Str(r.line))])
        }
        "withdrawCmd" => {
            let root = crate::config::cwd().and_then(|c| crate::config::find_root(&c)).unwrap_or_default();
            Value::Str(team::withdraw_cmd(&root, &text_of(&first)))
        }
        "turnNow" => {
            let mut o = Obj::new();
            team::turn_now(first.number().unwrap_or_default()).put(&mut o);
            Value::Obj(o)
        }
        "capsCheck" => return Some(team::caps_check(&Config::of(first), &next()).map(|c| object(vec![("over", words(c.over)), ("line", Value::Str(c.line))]))),
        "asksFor" => team::asks_for(&text_of(&first), &text_of(&next())).map_or(Value::Null, |l| Value::Arr(json::Arr(l))),
        "board" => {
            let (cfg, reader) = (Config::of(next()), text_of(&next()));
            let now = next().at("now").and_then(Value::number).unwrap_or_default();
            return Some(team::board(&text_of(&first), &cfg, &reader, now).map(Value::Str));
        }
        "takeLock" => {
            let wait = next().at("waitMs").and_then(Value::number).unwrap_or(30_000.0);
            let mut pairs = vec![("ok", Value::Bool(true))];
            match team::take_lock(&text_of(&first), wait) {
                team::Taken::Held(lock) => held.push(lock),
                team::Taken::Lent => pairs.push(("lent", Value::Bool(true))),
                team::Taken::Refused(holder) => pairs = vec![("ok", Value::Bool(false)), ("holder", holder)],
                team::Taken::Cannot(why) => pairs = vec![("ok", Value::Bool(false)), ("why", Value::Str(why))],
            }
            object(pairs)
        }
        "lockFault" => text_or_null(team::lock_fault(&text_of(&first))),
        "heldBy" => team::held_by(&text_of(&first)).unwrap_or(Value::Null),
        _ => return None,
    }))
}

pub fn run(tool: &str, f: &str) -> i32 {
    // a line is answered as it comes: a caller may hold what a call took while another asks
    let mut out = Out::default();
    let mut code = 0;
    let mut held = Vec::new();
    for line in std::io::stdin().lock().split(b'\n') {
        let Ok(line) = line else { return 2 };
        if line.is_empty() {
            continue;
        }
        let Some(Value::Arr(mut args)) = registry::parsed(&line) else {
            out.error(&text::j("probe: a line is no JSON list"));
            code = 2;
            break;
        };
        let args = std::mem::take(&mut args.0);
        let answer = match tool {
            "registry" => registry_call(f, args),
            "regex" => regex_call(f, &args),
            "config" => config_call(f, args),
            "relay-guard" => guard_call(f, args),
            "team" => team_call(f, args, &mut held),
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
        out.flush();
    }
    out.flush();
    code
}
