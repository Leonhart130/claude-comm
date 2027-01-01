//! The judge's way into what no command line reaches (`<tool> probe <function>`, its build alone): each line of stdin is the
//! JSON list of one call's arguments; each line said is the JSON of what came back, `{"throws": ..}` for a JavaScript
//! error. test/port/probe.mjs says the same of Node's export.

use crate::json::{self, Obj, Value};
use crate::regex::Regex;
use crate::registry::{self, number, object, Entry};
use crate::text::{self, Js};
use crate::{Fail, Out};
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
            "regex" => regex_call(f, &args),
            "leak-check" => (f == "sha256").then(|| Ok(digest(&args))),
            "cd-guard" => (f == "bareCd").then(|| Ok(crate::cd_guard::probed(args.first().and_then(Value::str).map(Vec::as_slice).unwrap_or_default()))),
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
