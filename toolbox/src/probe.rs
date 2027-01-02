//! The judge's way into what no command line reaches (`<tool> probe <function>`, its build alone): each line of stdin is the
//! JSON list of one call's arguments; each line said is the JSON of what came back, `{"throws": ..}` for a JavaScript
//! error. test/port/probe.mjs says the same of Node's export.

use crate::config::Config;
use crate::json::{self, Obj, Value};
use crate::regex::Regex;
use crate::registry::{self, number, object, Entry};
use crate::text::{self, Js};
use crate::{host, relay_due, rules, time, usage, Fail, Out};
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
            return Some(usage::check(host::first(), &s_of(o.at("projectRoot")), &s_of(o.at("agentRoot")), None, bus.map(Vec::as_slice), now_of(o.at("now"))).map(string));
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

/// `new RegExp(p, flags).exec(text)`, its places and its named groups' places; `{error}` for a pattern it refuses.
fn matched(pattern: &[u16], flags: &[u16], text: &[u16]) -> Value {
    let has = |f: char| text::contains_unit(flags, f);
    let re = match Regex::with(pattern, has('m'), has('i')) {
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

/// `test` by the search with its shortcuts, and whether the text holds a word the pattern needs (true when it needs none):
/// what the scanner of leak-check does. Node's side: the same pattern's `test`, and true.
fn found(pattern: &[u16], flags: &[u16], text: &[u16]) -> Value {
    let has = |f: char| text::contains_unit(flags, f);
    let re = match Regex::with(pattern, has('m'), has('i')) {
        Ok(re) => re,
        Err(why) => return object(vec![("error", Value::Str(why))]),
    };
    let Ok(matches) = re.found(text, 0) else { return object(vec![("tooLong", Value::Bool(true))]) };
    let folded: Js = text.iter().map(|&c| crate::regex::fold(c)).collect();
    let needed = re.need().is_none_or(|words| words.iter().any(|w| !w.is_empty() && folded.windows(w.len()).any(|at| at == w.as_slice()))); // no panic: a word that is not empty
    object(vec![("found", Value::Bool(matches)), ("held", Value::Bool(!matches || needed))])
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
        "found" => found(&text_of(0), &text_of(1), &text_of(2)),
        "units" => units(),
        _ => return None,
    }))
}

/// SHA-256 of the strings one after the other, as their UTF-8.
fn digest(parts: &[Value]) -> Value {
    let parts: Vec<String> = parts.iter().map(|v| text::lossy(v.str().map(Vec::as_slice).unwrap_or_default())).collect();
    let parts: Vec<&[u8]> = parts.iter().map(String::as_bytes).collect();
    Value::Str(text::j(&crate::hash::sha256_hex(&parts)))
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

/// The exports of the watch a boot reads: `takeLock`, `watchAlive`, `readWatch`, `watchLook`.
fn watch_call(f: &str, args: Vec<Value>) -> Option<Result<Value, Fail>> {
    use crate::watch::lock;
    let mut args = args.into_iter();
    let first = args.next().unwrap_or(Value::Null);
    let text_of = |v: &Value| v.str().cloned().unwrap_or_default();
    Some(Ok(match f {
        "takeLock" => {
            let agent = args.next();
            let session = args.next();
            let said = |pairs| Ok(object(pairs));
            return Some(match lock::take_lock(&text_of(&first), agent.as_ref(), session) {
                Ok(lock::Take::Ok(path)) => said(vec![("ok", Value::Bool(true)), ("path", Value::Str(path))]),
                Ok(lock::Take::Held(other)) => said(vec![("held", other)]),
                Ok(lock::Take::Error(e)) => said(vec![("error", object(e.code.as_deref().map(|c| ("code", word(c))).into_iter().collect()))]),
                Err(e) => Err(e),
            });
        }
        "watchAlive" => Value::Bool(lock::watch_alive(&first)),
        "readWatch" => lock::read_watch(&text_of(&first), args.next().as_ref()),
        "watchLook" => {
            let cfg = Config::of(args.next().unwrap_or(Value::Null));
            let tasks = args.next().is_some_and(|v| v.truthy());
            return Some(lock::watch_look(&text_of(&first), &cfg, tasks).map(|v| v.unwrap_or(Value::Null)).map_err(Fail::new));
        }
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
            "leak-check" => (f == "sha256").then(|| Ok(digest(&args))),
            "cd-guard" => (f == "bareCd").then(|| Ok(crate::cd_guard::probed(args.first().and_then(Value::str).map(Vec::as_slice).unwrap_or_default()))),
            "config" => config_call(f, args),
            "relay-guard" => guard_call(f, args),
            "team" => team_call(f, args, &mut held),
            "watch" => watch_call(f, args),
            "usage" => usage_call(f, args),
            "relay-due" => relay_due_call(f, args),
            "exchange-bell" => bell_call(f, &args),
            "wake" => wake_call(f, args),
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

// ── P4: wake ────────────────────────────────────────────────────────────────────────────────────────────────────────

/// Keys in order, as test/port/probe.mjs says a made object.
fn canon(v: Value) -> Value {
    match v {
        Value::Obj(o) => {
            let mut pairs: Vec<(Js, Value)> = o.iter().map(|(k, v)| (k.clone(), canon(v.clone()))).collect();
            pairs.sort_by(|a, b| a.0.cmp(&b.0));
            let mut out = Obj::new();
            for (k, v) in pairs {
                out.set(k, v);
            }
            Value::Obj(out)
        }
        Value::Arr(a) => list_of(a.0.iter().cloned().map(canon).collect()),
        v => v,
    }
}

fn list_of(v: Vec<Value>) -> Value {
    Value::Arr(json::Arr(v))
}

fn items(v: Option<&Value>) -> Vec<Value> {
    match v {
        Some(Value::Arr(a)) => a.0.clone(),
        _ => Vec::new(),
    }
}

fn threw(r: Result<Value, Fail>) -> Value {
    r.unwrap_or_else(|e| object(vec![("throws", Value::Str(e.msg))]))
}

fn yes(b: bool) -> Value {
    Value::Bool(b)
}

/// A window of scripted screens: what follows the nth send, read in order, the last one again and again; a clock of its own.
struct Script {
    phases: Vec<Vec<(Js, f64)>>,
    phase: usize,
    index: usize,
    clock: f64,
    trace: Vec<Value>,
    sends: Vec<Value>,
    sent: usize,
}

impl crate::wake::typing::Typist for Script {
    fn read(&mut self) -> crate::wake::Reading {
        let list = self.phases.get(self.phase).or_else(|| self.phases.last());
        let (screen, cost) = list.and_then(|l| l.get(self.index).or_else(|| l.last())).cloned().unwrap_or_default();
        self.index += 1;
        self.clock += cost;
        self.trace.push(list_of(vec![word("r"), Value::Num(self.clock)]));
        crate::wake::reading::cursor_counts(host::rung_of("0").at_rest(&screen), true)
    }
    fn send(&mut self, typed: &[u16]) -> crate::terminal::Sent {
        self.trace.push(list_of(vec![word("s"), Value::Str(typed.to_vec()), Value::Num(self.clock)]));
        self.phase += 1;
        self.index = 0;
        self.clock += 1.0;
        // `status` is what the script says: anything but a number is no 0
        let status = self.sends.get(self.sent).map_or(Some(0), |s| match s {
            Value::Num(n) => Some(*n as i32),
            _ => None,
        });
        self.sent += 1;
        crate::terminal::Sent { status, error: None, stderr: text::j("boom\n") }
    }
    fn now(&mut self) -> f64 {
        self.clock
    }
    fn sleep(&mut self, ms: f64) {
        self.clock += ms.max(0.0);
    }
    fn keys(&self) -> &'static host::Keys {
        host::rung_of("0").keys()
    }
}

fn typing(case: &Value) -> Result<Value, Fail> {
    use crate::wake::{bus, reading, typing};
    let phase = |p: &Value| items(Some(p)).iter().map(|s| (items(Some(s)).first().and_then(Value::str).cloned().unwrap_or_default(), items(Some(s)).get(1).and_then(Value::number).unwrap_or(1.0))).collect();
    let mut w = Script { phases: items(case.at("phases")).iter().map(phase).collect(), phase: 0, index: 0, clock: 1000.0, trace: Vec::new(), sends: items(case.at("sends")), sent: 0 };
    let said = case.at("text").and_then(Value::str).cloned().unwrap_or_default();
    let opts = case.at("opts");
    let n = |k: &str, d: f64| opts.and_then(|o| o.at(k)).and_then(Value::number).unwrap_or(d);
    let ours_kind = case.at("ours").and_then(Value::str).cloned().unwrap_or_else(|| text::j("bus"));
    let result = match case.at("fn").and_then(Value::str).map(|f| text::lossy(f)).as_deref() {
        Some("eraseOwn") => {
            let clear = text::j("/clear");
            let enough = reading::CUT_MIN.min(reading::squash(&said).len());
            let ours = |s: &reading::Reading| {
                let shown = s.text.as_deref().unwrap_or_default();
                if text::eq(&ours_kind, "clear") {
                    reading::same_text(s.text.as_ref(), &clear)
                } else if text::eq(&ours_kind, "piece") {
                    reading::piece_of(s, &said) && reading::squash(shown).len() >= enough
                } else {
                    bus::bus_text(shown, reading::may_hide(s)).is_some()
                }
            };
            let own = opts.and_then(|o| o.at("own")).and_then(Value::str).cloned().unwrap_or_default();
            let d = typing::Erasing::default();
            let o = typing::Erasing { press_ms: n("pressMs", d.press_ms), presses: n("presses", 60.0) as usize, own: &own, answer_ms: n("answerMs", d.answer_ms), max_ms: n("maxMs", d.max_ms) };
            typing::erase_own(&mut w, &ours, &o).value()
        }
        Some("typeAndProve") => {
            let d = typing::Typing::default();
            let o = typing::Typing {
                shown_ms: n("shownMs", d.shown_ms),
                taken_ms: n("takenMs", d.taken_ms),
                nap: n("nap", d.nap),
                erase: opts.and_then(|o| o.at("erase")).is_none_or(Value::truthy),
                land_ms: n("landMs", d.land_ms),
                answer_ms: n("answerMs", d.answer_ms),
            };
            typing::type_and_prove(&mut w, &said, o).value()
        }
        Some("startInView") => {
            let d = typing::Viewing::default();
            word(typing::start_in_view(&mut w, &said, typing::Viewing { ms: n("ms", d.ms), nap: n("nap", d.nap), land_ms: n("landMs", d.land_ms) }))
        }
        Some("clearFresh") => {
            let looks = items(case.at("looks"));
            let mut looked = 0;
            let mut lookup = || {
                let at = looks.get(looked).or_else(|| looks.last()).cloned().unwrap_or(Value::Null);
                looked += 1;
                Ok(at)
            };
            crate::wake::read::clear_fresh(&mut w, &mut lookup, n("confirmMs", 4000.0))?.value()
        }
        _ => Value::Null,
    };
    Ok(canon(object(vec![("result", result), ("trace", list_of(std::mem::take(&mut w.trace)))])))
}

fn screen_ask(screen: &[u16], want: &[u16]) -> Value {
    use crate::wake::{bus, reading};
    let s = host::rung_of("0").at_rest(screen);
    let hidden = reading::may_hide(&s);
    let own = |o: Option<bus::Own>| o.map_or(Value::Null, |o| object(vec![("bells", Value::Num(o.bells as f64)), ("cut", yes(o.cut))]));
    canon(object(vec![
        ("s", s.value()),
        ("hidden", yes(hidden)),
        ("shows", yes(reading::shows(&s, want))),
        ("startOf", yes(reading::start_of(&s, want))),
        ("pieceOf", yes(reading::piece_of(&s, want))),
        ("why", reading::owner_why(&s).map_or(Value::Null, Value::Str)),
        ("bus", own(s.text.as_ref().and_then(|t| bus::bus_text(t, hidden)))),
        ("whole", own(s.text.as_ref().and_then(|t| bus::bus_text(t, false)))),
    ]))
}

fn rows_ask(rows: &[Value]) -> Value {
    use crate::host::Since;
    let h = host::rung_of("0");
    let verdicts = rows.iter().map(|r| threw(h.row_verdict(r).map(|v| v.map_or(Value::Null, word)))).collect();
    let state = h.turn_state(rows).map(|t| object(vec![("state", word(t.state)), ("row", t.row.map_or(Value::Null, |i| Value::Num(i as f64)))]));
    let call = h.last_call(rows).map(|c| c.map_or(Value::Null, |c| object(vec![("at", Value::Num(c.at)), ("context", c.context)])));
    let since = h.since_arming(rows).map(|s| match s {
        Since::Ended(ended) => object(vec![("ended", yes(ended))]),
        Since::Cancel(why) => object(vec![("cancel", Value::Str(why))]),
    });
    canon(object(vec![("verdicts", list_of(verdicts)), ("state", threw(state)), ("call", threw(call)), ("since", threw(since))]))
}

fn wake_call(f: &str, args: Vec<Value>) -> Option<Result<Value, Fail>> {
    use crate::wake::{bus, lock, read, run};
    let at = |i: usize| args.get(i);
    let said = |i: usize| at(i).and_then(Value::str).cloned().unwrap_or_default();
    let num = |i: usize| at(i).and_then(Value::number).unwrap_or_default();
    Some(Ok(match f {
        "screenAsk" => screen_ask(&said(0), &said(1)),
        "typing" => return Some(typing(at(0)?)),
        "rows" => rows_ask(&items(at(0))),
        "busText" => canon(bus::bus_text(&said(0), at(1).is_some_and(Value::truthy)).map_or(Value::Null, |o| object(vec![("bells", Value::Num(o.bells as f64)), ("cut", yes(o.cut))]))),
        "fresh" => {
            let turn = at(2).filter(|t| t.truthy()).map(|t| {
                let call = t.at("call").filter(|c| c.truthy());
                let call = call.map(|c| host::Call { at: c.at("at").and_then(Value::number).unwrap_or_default(), context: c.at("context").cloned().unwrap_or(Value::Null) });
                let state = ["idle", "busy", "ending", "unknown"].into_iter().find(|s| t.at("state").is_some_and(|v| v.is(s))).unwrap_or("unknown");
                read::TurnRead { state, why: Js::new(), unregistered: false, call: Some(call) }
            });
            let o = at(3);
            let n = |k: &str| o.and_then(|o| o.at(k)).and_then(Value::number);
            let root = o.and_then(|o| o.at("root")).and_then(Value::str).cloned();
            let fresh = read::Fresh { now: n("now"), age_ms: n("ageMs").unwrap_or(read::FRESH_AGE_MS), min_context: n("minContext").unwrap_or(read::FRESH_MIN_CONTEXT), root: root.as_deref() };
            let d = read::fresh_decision(&said(0), at(1).filter(|c| c.truthy()), turn.as_ref(), fresh);
            canon(object(vec![("clear", yes(d.clear)), ("opted", yes(d.opted)), ("why", Value::Str(d.why))]))
        }
        "box" => {
            let b = run::box_rules(at(0));
            canon(object(vec![("retryMs", Value::Num(b.retry_ms)), ("notifyAfterMs", Value::Num(b.notify_after_ms)), ("maxMs", Value::Num(b.max_ms))]))
        }
        "focus" => yes(run::window_has_focus(at(0)?, at(1)?)),
        // the tail read at a size the judge says: the file may hold less by the time it is read
        "tail" => {
            let t = read::tail("0", &said(0), num(1) as u64).unwrap_or_else(|why| read::TurnRead { state: "unknown", why, unregistered: false, call: None });
            canon(object(vec![("state", word(t.state)), ("why", Value::Str(t.why))]))
        }
        "hold" => {
            let held = lock::hold_keyboard(&said(0), &said(1), &said(2));
            std::thread::sleep(std::time::Duration::from_millis(num(3) as u64));
            match held {
                Ok(_) => object(vec![("ok", yes(true))]),
                Err(holder) => object(vec![("ok", yes(false)), ("holder", Value::Str(holder))]),
            }
        }
        _ => return None,
    }))
}

// ── exchange-bell (P7c) ──

fn bell_call(f: &str, args: &[Value]) -> Option<Result<Value, Fail>> {
    use crate::exchange_bell::stamps;
    let text_of = |i: usize| args.get(i).and_then(Value::str).cloned();
    match f {
        "lateStamps" => {
            let mtime = args.get(1).and_then(Value::number).unwrap_or(f64::NAN);
            let head = text_of(2);
            Some(stamps::late_stamps(&text_of(0).unwrap_or_default(), mtime, head.as_deref()).map(|late| {
                let one = |x: stamps::Late| {
                    let more = if x.place == "the file name" { ("fixed", text_or_null(x.fixed)) } else { ("fmt", text_or_null(x.fmt)) };
                    object(vec![("where", word(x.place)), ("said", Value::Str(x.said)), more])
                };
                Value::Arr(json::Arr(late.into_iter().map(one).collect()))
            }))
        }
        _ => None,
    }
}
