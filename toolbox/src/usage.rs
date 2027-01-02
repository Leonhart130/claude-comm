//! The account's use of its plan (bin/usage.mjs): the status bar writes the reading, one file for the whole machine; after a
//! tool call an agent at its project's threshold is told once a window; and the command for a person.

use crate::host::{self, Host};
use crate::json::{self, Value};
use crate::js::{self, number};
use crate::registry::{self, num, object, said, yes};
use crate::text::{self, Js};
use crate::{comm, config, files, ours, paths, time, Fail, Out};
use std::time::Duration;

/// The two windows: our name for each, and its key in the reading.
const WINDOWS: [(&str, &str); 2] = [("session", "five_hour"), ("week", "seven_day")];
/// A reading older than this says nothing.
pub const MAX_AGE_MS: f64 = 30.0 * 60_000.0;
const SKEW_MS: f64 = 60_000.0;
const SEEN_MS: f64 = 15_000.0;
/// What `check` waits for its send.
const SEND_LIMIT: Duration = Duration::from_secs(10);

/// The same file from a session and from a cron with no XDG_RUNTIME_DIR.
pub fn usage_path() -> Js {
    let var = |k: &str| std::env::var_os(k).map(|v| files::name(&v)).filter(|v| !v.is_empty());
    let uid = registry::uid().map_or_else(|| "nouid".to_string(), |u| u.to_string());
    let base = var(crate::names::RUNTIME_VAR).or_else(|| var("XDG_RUNTIME_DIR")).or_else(|| {
        let own = text::j(&format!("/run/user/{uid}"));
        files::exists(&own).then_some(own)
    });
    match base {
        Some(base) => paths::join(&[&base, &text::j(bus_name!()), &text::j("usage.json")]),
        None => text::j(&format!("/tmp/{}-{uid}/usage.json", bus_name!())),
    }
}

fn beside(name: &str) -> Js {
    config::resolve(&[&usage_path(), &text::j(".."), &text::j(name)])
}

pub fn undated_path() -> Js {
    beside("usage-undated.json")
}

fn pct(n: f64) -> Js {
    cat![text::round(n), " %"]
}

fn ago(ms: f64) -> Js {
    let s = text::round(ms / 1000.0).max(0.0);
    if s < 90.0 {
        cat![s, " s"]
    } else if s < 5400.0 {
        cat![text::round(s / 60.0), " min"]
    } else {
        cat![text::round(s / 3600.0), " h"]
    }
}

/// `new Date(ms)` in local time; None for an Invalid Date.
fn local(ms: f64) -> Option<time::Fields> {
    (ms.abs() <= 8.64e15).then(|| time::Zone::here().fields_at(ms.trunc()))
}

/// `new Date(ms).toTimeString().slice(0, n)`, n being 5 or 8.
fn clock(ms: f64, seconds: bool) -> Js {
    let Some(t) = local(ms) else { return text::j(if seconds { "Invalid " } else { "Inval" }) };
    let mut s = format!("{:02}:{:02}", t.hour, t.minute);
    if seconds {
        s.push_str(&format!(":{:02}", t.second));
    }
    text::j(&s)
}

/// The LOCAL date, as `ymd` of the Node file writes it.
fn ymd(ms: f64) -> Js {
    match local(ms) {
        Some(t) => text::j(&format!("{}-{:02}-{:02}", t.year, t.month, t.day)),
        None => text::j("NaN-NaN-NaN"),
    }
}

/// When a window empties: the time, with the date when it is not today.
fn when(epoch: Option<&Value>) -> Js {
    let ms = number(epoch) * 1000.0;
    let today = local(time::now_ms()).map(|t| (t.year, t.month, t.day));
    let hm = clock(ms, false);
    if local(ms).map(|t| (t.year, t.month, t.day)) == today {
        hm
    } else {
        cat![ymd(ms), " ", hm]
    }
}

/// The thresholds that apply to `me`: its own entry over the project's, window by window.
pub fn thresholds_for(u: Option<&Value>, me: &[u16]) -> [Option<f64>; 2] {
    let Some(u) = u.filter(|u| matches!(u, Value::Obj(_) | Value::Arr(_))) else { return [None, None] };
    let agents = u.at("agents").filter(|a| matches!(a, Value::Obj(_) | Value::Arr(_)));
    let own = js::prop(agents, me).filter(|v| v.truthy());
    WINDOWS.map(|(key, _)| js::finite(own.and_then(|o| o.at(key))).or_else(|| js::finite(u.at(key))))
}

/// `resolve(a) === resolve(b)` of a value a file holds and a path; Err where `resolve` refuses what is no text.
fn same_place(a: Option<&Value>, b: &[u16]) -> Result<bool, Fail> {
    match a {
        Some(Value::Str(s)) => Ok(config::resolve(&[s]) == config::resolve(&[b])),
        _ => Err(Fail::said("The \"paths[0]\" argument must be of type string")),
    }
}

/// `basename` of a value a file holds.
fn name_of(v: Option<&Value>) -> Result<Js, Fail> {
    match v {
        Some(Value::Str(s)) => Ok(paths::basename(s, "")),
        _ => Err(Fail::said("The \"path\" argument must be of type string")),
    }
}

/// Whose session wrote reading `r`, said from the project `root` that reads it.
fn whose(r: &Value, root: &[u16]) -> Result<Js, Fail> {
    let project = r.at("project");
    Ok(if !json::truthy(project) {
        text::j("whose project was not recorded (a bus older than 2026-10-31.2)")
    } else if same_place(project, root)? {
        text::j("of this project")
    } else {
        cat!["of ANOTHER project, ", js::shown(project)?]
    })
}

fn sess(r: &Value) -> Js {
    match r.at("session") {
        Some(Value::Str(s)) => cat![" (session ", text::head(s, 8), ")"],
        _ => Js::new(),
    }
}

/// The reading, when the file holds one.
pub fn read() -> Option<Value> {
    let r = registry::read_json(&usage_path())?;
    (matches!(r.at("v"), Some(Value::Num(v)) if *v == 1.0) && js::finite(r.at("at")).is_some()).then_some(r)
}

/// What `gate` and the command add to "no reading": sessions DID answer, and theirs could not be dated.
pub fn undated_note(now: f64) -> Js {
    let note = || {
        let u = registry::read_json(&undated_path()).filter(|u| !matches!(u, Value::Null))?;
        let at = number(u.at("at"));
        if !(now - at < MAX_AGE_MS && at <= now) {
            return None;
        }
        let project = u.at("project");
        let inside = if json::truthy(project) { cat![" in ", name_of(project).ok()?] } else { Js::new() };
        Some(cat!["a bar ", ago(now - at), " ago", sess(&u), inside, " had no date to be written by: ", js::shown(u.at("why")).ok()?])
    };
    note().unwrap_or_default()
}

/// A program with no host behind it: its agent is not judged on these figures.
fn unsupported(program: Option<&str>) -> bool {
    program == Some(host::OTHER_PROGRAM)
}

/// May this agent be opened now? `{ok, line}` or `{ok: false, why, key, next}`. `reading` is the file's when None.
pub fn gate(cfg: Option<&Value>, agent: &[u16], now: f64, reading: Option<Value>) -> Result<Value, Fail> {
    let words = host::words();
    let ts = thresholds_for(cfg.and_then(|c| c.at("usage")), agent);
    let line = |line: Js| object(vec![("ok", yes(true)), ("line", said(line))]);
    if ts.iter().all(Option::is_none) {
        return Ok(line(Js::new()));
    }
    if let Some(d) = cfg.and_then(|c| crate::caller::level0_in(c, agent)) {
        return Ok(line(cat!["'", agent, "' runs ", config::name_said(&d.name), " (\"program\" in .comm/config.json), level 0: its plan's use cannot be said, so it was neither refused nor warned"]));
    }
    if unsupported(registry::program_for(cfg, agent)) {
        return Ok(line(cat!["'", agent, "' runs on ", host::OTHER_PROGRAM, " (\"program\" in .comm/config.json), which is not supported yet, so it was not judged on ", words.plan, "'s usage figures: neither refused nor warned"]));
    }
    let next_unknown = cat!["Not knowing is not room. A reading is as old as the last answer of a session with the bus's statusLine: let one answer once (if none is running, start one by hand in this project: ", words.command, "), then try again. To look: node .comm/bin/usage.mjs"];
    let refused = |why: Js, key: Js, next: Js| object(vec![("ok", yes(false)), ("why", said(why)), ("key", said(key)), ("next", said(next))]);
    let unknown = |why: Js| {
        let u = undated_note(now);
        let why = if u.is_empty() { why } else { cat![why, " - ", u] };
        refused(why, cat!["unknown-", ymd(now)], next_unknown.clone())
    };
    let Some(r) = reading.or_else(read).filter(Value::truthy) else { return Ok(unknown(text::j("there is no usage reading on this machine"))) };
    let age = now - number(r.at("at"));
    if age < -SKEW_MS {
        return Ok(unknown(cat!["the usage reading is dated ", ago(-age), " ahead of this clock"]));
    }
    if age > MAX_AGE_MS {
        return Ok(unknown(cat!["the usage reading is ", ago(age), " old, and one over ", MAX_AGE_MS / 60_000.0, " min says nothing"]));
    }
    let (mut seen, mut late, mut absent) = (Vec::new(), Vec::new(), Vec::new());
    for ((key, w), t) in WINDOWS.into_iter().zip(ts) {
        let Some(t) = t else { continue };
        let x = r.at(w).filter(|x| x.truthy());
        let Some((x, p)) = x.and_then(|x| Some((x, js::finite(x.at("pct"))?))) else {
            absent.push(text::j(key));
            continue;
        };
        let resets = x.at("resets_at").filter(|v| v.truthy());
        if resets.is_some() && number(resets) * 1000.0 <= now {
            late.push(cat![key, ": ", when(resets)]);
            continue;
        }
        if p >= t {
            let window = if key == "week" { "week" } else { "5-hour session" };
            let why = cat!["the ", window, " is at ", pct(p), " and the threshold for '", agent, "' is ", pct(t)];
            let lead = if resets.is_some() { cat!["It resets at ", when(resets), ". "] } else { Js::new() };
            let next = cat![lead, "No flag passes this: a person changes the threshold in .comm/config.json \"usage\"."];
            // its keys in this order, which is not the other refusal's
            let key = cat![w, "-", js::shown(x.at("resets_at"))?, "-", t];
            return Ok(object(vec![("ok", yes(false)), ("key", said(key)), ("why", said(why)), ("next", said(next))]));
        }
        seen.push(cat![key, " ", pct(p), " (threshold ", pct(t), ")"]);
    }
    if !late.is_empty() {
        return Ok(unknown(cat!["the usage reading is from before its reset (", text::join(&late, ", "), ")"]));
    }
    if seen.is_empty() || absent.iter().any(|a| text::eq(a, "week")) {
        return Ok(unknown(cat!["the usage reading does not hold ", text::join(&absent, " or "), ", and '", agent, "' has a threshold there"]));
    }
    let unkeyed = if json::truthy(r.at("unkeyed")) { cat![" (dated by its requests only: no ", words.command, " process above its bar)"] } else { Js::new() };
    Ok(line(cat![text::join(&seen, ", "), ", read ", ago(age), " ago", unkeyed]))
}

/// The key a session's bar keeps its last values under: its id, the process of the session above `from`, and its start.
pub fn seen_key(sid: Option<&Value>, from: f64) -> Option<Js> {
    let sid = sid.and_then(Value::str).filter(|s| !s.is_empty())?;
    let pid = registry::session_pid(from);
    let start = if pid != 0.0 { registry::start_time_of(pid) } else { None }?;
    let safe: Js = sid.iter().map(|&c| if u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') { c } else { u16::from(b'_') }).collect();
    Some(cat![safe, ".", pid, ".", start])
}

/// The notes of the sessions not seen for two days go, looked at once an hour.
fn prune(dir: &[u16], now: f64) {
    let mark = paths::join(&[dir, &text::j(".pruned")]);
    let last = registry::read_json(&mark).filter(|m| !matches!(m, Value::Null)).map(|m| number(m.at("at")));
    if last.is_some_and(|at| now - at < 3_600_000.0) {
        return;
    }
    if write_json(&mark, vec![("at", num(now))]).is_err() {
        return;
    }
    let Ok(names) = files::list(dir) else { return };
    for name in names.iter().filter(|n| text::ends_with(n, ".json")) {
        let p = paths::join(&[dir, name]);
        let Some(m) = registry::read_json(&p).filter(|m| !matches!(m, Value::Null)) else { continue };
        if !(now - number(m.at("seen")) < 2.0 * 86_400_000.0) {
            let _ = files::remove(&p);
        }
    }
}

fn write_json(p: &[u16], pairs: Vec<(&str, Value)>) -> Result<(), Fail> {
    files::write(p, &js::stringify(&object(pairs), 0)?)
}

fn text_or_null(s: Option<&[u16]>) -> Value {
    s.map_or(Value::Null, |s| Value::Str(s.to_vec()))
}

/// The status bar's call: the reading, dated by the last response behind it, written when it is fresher than the file's;
/// what it returns is the line the bar shows. Err where the Node function throws: the bar then shows nothing.
pub fn statusline(raw: &[u8], now: f64, project: Option<&[u16]>) -> Result<Js, Fail> {
    let Some(j) = json::parse(raw) else { return Ok(Js::new()) };
    let host: &dyn Host = host::caller(&j);
    let Some(plan) = host.plan(&j) else { return Ok(Js::new()) };
    let cur: [Option<(f64, Option<f64>)>; 2] = plan.windows.map(|w| w.map(|w| (w.pct, w.resets_at)));
    let as_value = |w: Option<(f64, Option<f64>)>| match w {
        Some((p, resets)) => object(vec![("pct", num(p)), ("resets_at", resets.map_or(Value::Null, num))]),
        None => Value::Null,
    };
    let shown: Vec<Js> = cur.iter().zip(["5h ", "7d "]).filter_map(|(w, label)| w.map(|(p, _)| cat![label, pct(p)])).collect();
    let line = text::join(&shown, " \u{b7} ");
    // (1) the main conversation's last request
    let (mut at, mut why) = plan.asked;
    if let Some(a) = at {
        if a > now + SKEW_MS {
            why = Some(cat!["its last request dated ", ago(a - now), " ahead of this clock"]);
            at = None;
        }
    }
    // (2) its own values moved since its previous bar
    let mut note = None;
    let key = seen_key(plan.session, f64::from(std::process::id()));
    if let Some(key) = &key {
        let file = paths::join(&[&beside("seen"), &cat![key, ".json"]]);
        let m = registry::read_json(&file).filter(Value::truthy);
        let v = m.as_ref().and_then(|m| m.at("v")).filter(|v| matches!(v, Value::Obj(_) | Value::Arr(_)));
        let seen = m.as_ref().and_then(|m| js::finite(m.at("seen"))).filter(|&s| s <= now);
        let sound = v.zip(seen);
        let mut moved = Some(false);
        if let Some((v, _)) = sound {
            for ((_, w), mine) in WINDOWS.into_iter().zip(cur) {
                if mine.is_none() || moved != Some(false) {
                    continue;
                }
                let held = v.at(w).filter(|x| x.truthy()).map_or_else(|| Some(text::j("null")), |x| json::stringify(x, 0));
                moved = held.map(|held| Some(&held) != json::stringify(&as_value(mine), 0).as_ref());
            }
        }
        // what cannot be written as JSON throws: evidence (1) still holds, and no note is kept
        if let Some(moved) = moved {
            if let Some((_, seen)) = sound {
                if moved && at.is_none_or(|a| seen > a) {
                    at = Some(seen);
                    why = None;
                }
            }
            if sound.is_none_or(|(_, seen)| moved || now - seen >= SEEN_MS) {
                note = Some((file, m.is_none()));
            }
        }
    }
    let [five, seven] = cur;
    let cur_pairs = || vec![("five_hour", as_value(five)), ("seven_day", as_value(seven))];
    let save_note = || {
        if let Some((file, first)) = &note {
            let dir = beside("seen");
            let written = files::mkdirs(&dir).and_then(|()| write_json(file, vec![("seen", num(now)), ("v", object(cur_pairs()))]));
            if written.is_ok() && *first {
                prune(&dir, now);
            }
        }
    };
    let session = plan.session.and_then(Value::str).map(Vec::as_slice);
    let Some(at) = at else {
        save_note();
        let file = undated_path();
        let last = registry::read_json(&file).filter(|u| !matches!(u, Value::Null)).map(|u| number(u.at("at")));
        if last.is_some_and(|u| now - u < SKEW_MS && u <= now) {
            return Ok(line);
        }
        let _ = write_json(&file, vec![("at", num(now)), ("why", why.map_or(Value::Null, Value::Str)), ("session", text_or_null(session)), ("project", text_or_null(project))]);
        return Ok(line);
    };
    // `Math.min` answers NaN for a NaN
    let at = if at.is_nan() { at } else { at.min(now) };
    let mut pairs = vec![("v", num(1.0)), ("at", num(at))];
    pairs.extend(cur_pairs());
    pairs.extend([("session", text_or_null(session)), ("project", text_or_null(project))]);
    if key.is_none() {
        pairs.push(("unkeyed", yes(true)));
    }
    let r = object(pairs);
    let prev = read().filter(|p| !(number(p.at("at")) > now + SKEW_MS));
    let fresher = match &prev {
        None => true,
        Some(prev) => {
            let was = number(prev.at("at"));
            let differs = || WINDOWS.iter().any(|(_, w)| prev.at(w).and_then(|v| json::stringify(v, 0)) != r.at(w).and_then(|v| json::stringify(v, 0)));
            // a change of writer alone is not a change
            at > was && (at - was >= 60_000.0 || differs())
        }
    };
    if !fresher {
        save_note();
        return Ok(line);
    }
    let p = usage_path();
    let tmp = cat![p, ".", std::process::id(), ".tmp"];
    let written = files::mkdirs(&config::resolve(&[&p, &text::j("..")]))
        .and_then(|()| files::write(&tmp, &cat![js::stringify(&r, 0)?, "\n"]))
        .and_then(|()| files::rename(&tmp, &p));
    match written {
        Ok(()) => save_note(),
        // the bar still shows the value; only the other sessions miss it, and its note keeps the evidence
        Err(_) => {
            let _ = files::remove(&tmp);
        }
    }
    Ok(line)
}

/// `writeFileSync(p, "", { flag: "wx" })` after its folder is made: how a thing is said once.
fn once(dir: &[u16], name: &[u16]) -> bool {
    files::mkdirs(dir).is_ok() && std::fs::OpenOptions::new().write(true).create_new(true).open(files::os(&paths::join(&[dir, name]))).is_ok()
}

/// `comm send` as `check` runs it: in the agent's folder, within its time, its words thrown away. True when it went.
fn send(agent_root: &[u16], args: Vec<Js>) -> Result<bool, Fail> {
    if args.iter().any(|a| a.contains(&0)) {
        return Err(Fail::said("The argument 'args' must be a string without null bytes"));
    }
    // as argv carries them: a half pair becomes U+FFFD
    let args: Vec<Js> = args.iter().map(|a| text::j(&text::lossy(a))).collect();
    let back = config::cwd();
    if std::env::set_current_dir(files::os(agent_root)).is_err() {
        return Ok(false);
    }
    let sent = ours::limited(SEND_LIMIT, move || comm::run(&args, &mut Out::default()) == 0);
    if let Some(back) = back {
        let _ = std::env::set_current_dir(files::os(&back));
    }
    Ok(sent == Some(true))
}

struct Hit<'a> {
    key: &'static str,
    t: f64,
    x: &'a Value,
}

/// After a tool call: what an agent at its project's threshold is told, once a window, its leader getting a message.
pub fn check(host: &dyn Host, project_root: &[u16], agent_root: &[u16], bus: Option<&[u16]>, now: f64) -> Result<Js, Fail> {
    let Some(cfg) = registry::read_json(&config::comm_path(project_root, &["config.json"])) else { return Ok(Js::new()) };
    let Some(u) = cfg.at("usage").filter(|u| matches!(u, Value::Obj(_) | Value::Arr(_))) else { return Ok(Js::new()) };
    let mut me = None;
    for a in js::entries(cfg.at("agents")) {
        // `resolve(root, cfg.agents[a] || ".")`
        let folder = match a.text {
            Some(t) if a.truthy => t,
            _ if !a.truthy => text::j("."),
            _ => return Err(Fail::said("The \"paths[1]\" argument must be of type string")),
        };
        if config::resolve(&[project_root, &folder]) == config::resolve(&[agent_root]) {
            me = Some(a.key);
            break;
        }
    }
    let Some(me) = me.filter(|m| !m.is_empty()) else { return Ok(Js::new()) };
    let ts = thresholds_for(Some(u), &me);
    // silent for the other program: said here it would be said at every tool call
    if ts.iter().all(Option::is_none) || unsupported(registry::program_for(Some(&cfg), &me)) || crate::caller::level0_in(&cfg, &me).is_some() {
        return Ok(Js::new());
    }
    let r = read();
    let dir = paths::join(&[project_root, &text::j(".comm"), &text::j("usage")]);
    // NO READING OF ITS OWN: once a local day an agent
    let mut unfed = Js::new();
    if !host.feeds(agent_root)? && once(&dir, &cat![".told-", me, "-unfed-", ymd(now)]) {
        let fed = host.unfed(agent_root);
        let reading = match &r {
            Some(r) => whose(r, project_root).ok().map(|from| {
                cat!["The reading it checks was written ", ago(now - number(r.at("at"))), " ago by a session ", from, sess(r), ", and is only as fresh as that session's last turn"]
            }),
            None => Some(text::j("There is no reading on this machine at all")),
        };
        if let Some(reading) = reading {
            unfed = cat![
                "[", bus_name!(), "] usage: '", me, "' has a threshold, and its session writes NO usage reading: ", fed, ". ", reading,
                " - so a threshold can stay silent while the account is past it. To feed it: \"statusLine\": true in .comm/config.json \"usage\", then re-run install.mjs (it never replaces a person's own statusLine; that change is the owner's to make). Told once a day.",
            ];
        }
    }
    let Some(r) = r else { return Ok(unfed) };
    let mut hits = Vec::new();
    for ((key, w), t) in WINDOWS.into_iter().zip(ts) {
        let (Some(t), Some(x)) = (t, r.at(w).filter(|x| x.truthy())) else { continue };
        let p = match x.at("pct") {
            Some(v) => v.number().ok_or_else(|| Fail::said("Cannot convert object to primitive value"))?,
            None => f64::NAN,
        };
        if !(p >= t) {
            continue;
        }
        // ONCE a window, by an exclusive create: two tool calls ending together must not both tell
        // the folder first: a name that has no text leaves it there all the same
        if files::mkdirs(&dir).is_err() {
            continue;
        }
        let Ok(resets) = js::shown(x.at("resets_at")) else { continue };
        if once(&dir, &cat![".told-", me, "-", w, "-", resets]) {
            hits.push(Hit { key, t, x });
        }
    }
    if hits.is_empty() {
        return Ok(unfed);
    }
    let (age, from) = (ago(now - number(r.at("at"))), whose(&r, project_root)?);
    let mut lines = Vec::new();
    for h in &hits {
        let window = if h.key == "week" { "the week (7-day window)" } else { "the session (5-hour window)" };
        let resets = h.x.at("resets_at").filter(|v| v.truthy());
        let reset = if resets.is_some() { cat!["; it resets at ", when(resets)] } else { Js::new() };
        lines.push(cat![window, " is at ", pct(number(h.x.at("pct"))), " - the threshold set for '", me, "' is ", pct(h.t), reset]);
    }
    let rec = paths::join(&[&dir, &cat![me, ".md"]]);
    let listed: Vec<Js> = lines.iter().map(|l| cat!["- ", l]).collect();
    let _ = files::write(
        &rec,
        &cat![
            "# usage: '", me, "' reached its threshold\n\n", text::join(&listed, "\n"), "\n- the reading is ", age, " old (", clock(number(r.at("at")), true),
            "), written by the statusLine of a session ", from, sess(&r), "; told at ", clock(now, true), "\n- the thresholds are this project's: `.comm/config.json` \"usage\"\n",
        ],
    );
    let leads = matches!(cfg.at("leader"), Some(Value::Str(l)) if *l == me);
    let relative = |p: &[u16]| paths::relative(&config::resolve(&[agent_root]), &config::resolve(&[p]));
    let mut told = false;
    if let Some(bus) = bus {
        if !leads && files::exists(&rec) && !bus.is_empty() {
            let project = r.at("project");
            let by = if !json::truthy(project) {
                Js::new()
            } else if same_place(project, project_root)? {
                text::j(", by this project")
            } else {
                cat![", by ", name_of(project)?]
            };
            let over: Vec<Js> = hits.iter().map(|h| cat![h.key, " ", pct(number(h.x.at("pct"))), " >= ", pct(h.t)]).collect();
            let note = cat!["usage: ", text::join(&over, ", "), " for '", me, "' (read ", age, " before", by, ")"];
            let leader = js::shown(cfg.at("leader"))?;
            let args = [text::j("send"), leader, text::j("--ref"), relative(&rec), text::j("--kind"), text::j("fyi"), text::j("--note"), note];
            told = send(agent_root, args.into())?;
        }
    }
    let lead_in = if unfed.is_empty() { Js::new() } else { cat![unfed, "\n"] };
    let after = if leads {
        text::j("You are the leader: nobody else was told.")
    } else if told {
        cat!["Your leader '", js::shown(cfg.at("leader"))?, "' has been told."]
    } else {
        cat!["Telling your leader '", js::shown(cfg.at("leader"))?, "' FAILED - tell them."]
    };
    Ok(cat![
        lead_in, "[", bus_name!(), "] usage: ", text::join(&lines, "; and "), ". The reading is ", age, " old, from a session ", from, ". ", after,
        " Act on your project's rule for this threshold (.comm/config.json \"usage\"; the record: ", relative(&rec), ").",
    ])
}

const HELP: &str = "node .comm/bin/usage.mjs              the last reading on this machine: session and week, their age and reset
node .comm/bin/usage.mjs --json       the same, as the JSON the hooks read";

fn pad_start(s: &[u16], n: usize) -> Js {
    let mut out = vec![0x20; n.saturating_sub(s.len())];
    out.extend_from_slice(s);
    out
}

/// `toolbox usage [--json]`: the last reading, for a person.
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    let has = |flag: &str| args.iter().any(|a| text::eq(a, flag));
    if has("--help") {
        out.line(&text::j(HELP));
        return 0;
    }
    match said_of_reading(has("--json"), out) {
        Ok(code) => code,
        // Node dies with its stack
        Err(e) => {
            out.error(&e.msg);
            1
        }
    }
}

fn requested_level0() -> Option<Js> {
    let cwd = config::cwd()?;
    let cfg = config::load(&config::find_root(&cwd)?).ok()?;
    let programs = crate::caller::declared_in(&cfg);
    if programs.is_empty() {
        return None;
    }
    let calling = crate::caller::caller(&programs)?;
    programs.into_iter().find(|d| calling.names.contains(&d.name)).map(|d| d.name)
}

fn said_of_reading(json_wanted: bool, out: &mut Out) -> Result<i32, Fail> {
    if let Some(program) = requested_level0() {
        out.error(&cat!["usage: the machine reading is for ", host::DEFAULT_PROGRAM, ". ", config::name_said(&program), " is level 0: its plan usage is unknown."]);
        if json_wanted {
            out.line(&text::j("null"));
        }
        return Ok(1);
    }
    let r = read();
    if json_wanted {
        let said = match &r {
            Some(r) => js::stringify(r, 0)?,
            None => text::j("null"),
        };
        out.line(&said);
        return Ok(i32::from(r.is_none()));
    }
    let Some(r) = r else {
        let u = undated_note(time::now_ms());
        let more = if u.is_empty() { Js::new() } else { cat!["\n", u] };
        out.line(&cat![
            "no usage reading on this machine (", usage_path(), "): a session's statusLine writes it - a project opts in with\n\"usage\": {\"statusLine\": true} in .comm/config.json, then re-runs install.mjs", more,
        ]);
        return Ok(1);
    };
    let age = ago(time::now_ms() - number(r.at("at")));
    for (key, w) in WINDOWS {
        let Some(x) = r.at(w).filter(|x| x.truthy()) else { continue };
        let resets = x.at("resets_at").filter(|v| v.truthy());
        let reset = if resets.is_some() { cat!["   resets ", when(resets)] } else { Js::new() };
        out.line(&cat![text::pad_end(&text::j(key), 8), " ", pad_start(&pct(number(x.at("pct"))), 5), reset]);
    }
    let project = r.at("project");
    let by = if json::truthy(project) { cat!["in ", js::shown(project)?] } else { text::j("whose project was not recorded (a bus older than 2026-10-31.2)") };
    out.line(&cat!["read ", age, " ago by the statusLine of a session ", by, sess(&r), " - its age is its last answer's"]);
    if json::truthy(r.at("unkeyed")) {
        out.line(&cat!["dated by its requests only: no ", host::words().command, " process was found above its bar, so a subagent's or a refused answer is not seen"]);
    }
    if time::now_ms() - number(r.at("at")) > MAX_AGE_MS {
        let u = undated_note(time::now_ms());
        if !u.is_empty() {
            out.line(&u);
        }
    }
    Ok(0)
}
