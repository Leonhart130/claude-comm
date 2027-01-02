//! `toolbox close`: an agent closes its OWN window; the leader or a chief may close an expert's at rest; nothing else
//! (bin/close.mjs, whose header holds the two conditions and why). The close destroys the terminal this prints to, so a
//! detached probe that outlives the window writes the outcome to .comm/close/<agent>.json.
//!
//! NAMED, where this differs from the Node tool: what waits between two looks sleeps where Node started a `node` to do it;
//! the closer and the probe are this program's; a closer that cannot be stopped is said with ESRCH, whatever refused it.

use crate::config::{self, Config};
use crate::grammar::{self, Grammar};
use crate::json::{self, Arr, Obj, Value};
use crate::names::{AGENT_VAR, LAUNCHED_VAR};
use crate::procs::{self, Limits};
use crate::records::string;
use crate::regex::Regex;
use crate::text::{self, Js};
use crate::wake::agent::{resolve_window, screen_at_rest, Resolved};
use crate::wake::bus::bus_text;
use crate::wake::read::{await_turn_end, read_turn, Await, AwaitEnd};
use crate::wake::reading::{may_hide, same_text};
use crate::{files, host, js, ours, paths, records, registry, team, terminal, time, Fail, Out};
use std::time::Duration;

const HELP: &str = "node .comm/bin/close.mjs                 close the window this session is running in\nnode .comm/bin/close.mjs --dry-run       resolve and check everything, close nothing\nnode .comm/bin/close.mjs --force         close over waiting mail / held claims\nnode .comm/bin/close.mjs --now           close at once, inside this turn (the old default)\nnode .comm/bin/close.mjs --cancel        disarm a close armed in this window: it stays open\nnode .comm/bin/close.mjs --agent <x> [--dry-run] [--force]   the leader or a chief of <x> closes its window, at rest only: FINDINGS.md#teams-b";

const GRAMMAR: Grammar = Grammar { tool: "close", known: &["--dry-run", "--force", "--now", "--cancel"], valued: &["--agent"], words: 0, eaten: false };

const GRACE_MS: f64 = 2000.0;
const AFTER_TURN_MAX_MS: f64 = 30.0 * 60_000.0;

enum Stop {
    /// `close: <why>` on stderr, and the exit
    Refused(Js, i32),
    Threw(Fail),
}

impl From<Fail> for Stop {
    fn from(e: Fail) -> Stop {
        Stop::Threw(e)
    }
}

fn die<T>(why: Js) -> Result<T, Stop> {
    Err(Stop::Refused(why, 2))
}

fn die_with<T>(why: Js, code: i32) -> Result<T, Stop> {
    Err(Stop::Refused(why, code))
}

fn nap(ms: u64) {
    std::thread::sleep(Duration::from_millis(ms));
}

fn position(args: &[Js], flag: &str) -> Option<usize> {
    args.iter().position(|a| text::eq(a, flag))
}

fn number_or_null(s: Option<u32>) -> Value {
    s.map_or(Value::Null, |p| Value::Num(f64::from(p)))
}

fn status_said(done: &procs::Done) -> Js {
    done.status.map_or_else(|| text::j("null"), |s| cat![s])
}

fn complaint(done: &procs::Done) -> Js {
    text::trim(&text::from_bytes(&done.stderr))
}

/// `toolbox close ...`
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    if position(args, "--help").is_some() {
        out.line(&text::j(HELP));
        return 0;
    }
    let mode = args.first().map(Vec::as_slice).unwrap_or_default();
    let (probe, closer) = (text::eq(mode, "--verify"), text::eq(mode, "--after-turn"));
    if !probe && !closer {
        if let Some(why) = grammar::refusal(args, &GRAMMAR) {
            out.error(why.strip_suffix(&[10]).unwrap_or(&why));
            return 2;
        }
    }
    let done = if probe {
        verify(args)
    } else if closer {
        after_turn(args)
    } else if position(args, "--agent").is_some() {
        another(args, out)
    } else {
        own_window(args, out)
    };
    match done {
        Ok(code) => code,
        Err(Stop::Refused(why, code)) => {
            out.error(&cat!["close: ", why]);
            code
        }
        Err(Stop::Threw(e)) => {
            out.error(&e.msg);
            1
        }
    }
}

// ── the detached probe: the only part that can see the window go ────────────────────────────────────────────────────

#[derive(Clone, Copy, PartialEq)]
enum Look {
    Gone,
    There,
    Blind,
}

// In the judge, the same private directory answers the listing and the probe.
// A direct --verify on a fixture file still sees that file come and go.
fn socket_present(sock: &[u16]) -> bool {
    #[cfg(feature = "standin-host")]
    if terminal::server_pid(sock).is_some() {
        if let Some(names) = std::env::var_os("JUDGE_SOCKETS") {
            let names = files::name(&names);
            return text::split(&names, ' ').any(|name| cat!["/tmp/", name].as_slice() == sock);
        }
    }
    files::exists(sock)
}

/// `toolbox close --verify <sock> <id> <record>`. THREE STATES, NOT TWO: "I could not look" is never "it worked".
fn verify(args: &[Js]) -> Result<i32, Stop> {
    let at = |i: usize| args.get(i).cloned().unwrap_or_default();
    let (sock, id, record) = (at(1), args.get(2).cloned().unwrap_or_else(|| text::j("undefined")), at(3));
    let mut why = Js::new();
    let mut look = || -> Result<Look, Stop> {
        // the terminal unlinks a socket when its server ends: the window went with it
        if args.get(1).is_none() || !socket_present(&sock) {
            return Ok(Look::Gone);
        }
        let r = terminal::list(&sock);
        if r.error.is_some() || r.status != Some(0) || r.stdout.is_empty() {
            why = r.error.map_or_else(|| cat![terminal::LISTING, " exit ", status_said(&r)], text::j);
            return Ok(Look::Blind);
        }
        let Some(tree) = json::parse(&r.stdout) else {
            why = cat![terminal::LISTING, " answered no JSON"];
            return Ok(Look::Blind);
        };
        match terminal::lists(&tree, &id) {
            Ok(true) => Ok(Look::There),
            Ok(false) => Ok(Look::Gone),
            Err(()) => Err(Stop::Threw(Fail::said("the listing is not a tree of windows"))),
        }
    };
    let deadline = time::now_ms() + 8000.0;
    let (mut seen, mut blind) = (Look::Blind, 0.0);
    while time::now_ms() < deadline {
        let s = look()?;
        match s {
            Look::Gone => {
                seen = s;
                break;
            }
            Look::There => seen = s,
            Look::Blind => blind += 1.0,
        }
        nap(250);
    }
    let gone = match seen {
        Look::Gone => Some(true),
        Look::There => Some(false),
        Look::Blind => None,
    };
    // an intent record that cannot be read is written over rather than skipped: the outcome is the part that matters
    let prev = records::read(&record).unwrap_or_else(|| registry::object(vec![("intent_unreadable", Value::Bool(true))]));
    let mut more = vec![("verified_at", Value::Str(records::now())), ("gone", gone.map_or(Value::Null, Value::Bool))];
    if gone.is_none() {
        more.push(("could_not_look", Value::Str(why.clone())));
    }
    more.push(("blind_looks", Value::Num(blind)));
    let session = prev.at("session").filter(|s| s.truthy()).and_then(|s| json::string_of(Some(s)));
    let _ = records::write_plain(&record, &records::merged(Some(prev), more));
    // ROOM WAS JUST FREED: nothing else would look
    if gone == Some(true) {
        let root = paths::dirname(&paths::dirname(&paths::dirname(&record)));
        if let Ok(cfg) = config::load(&root) {
            freed(&cfg, &root, session);
        }
    }
    Ok(match gone {
        Some(true) => 0,
        Some(false) => 1,
        None => 2,
    })
}

/// A look at what the close freed: who is declared to reopen and has mail. It must never change what the close says.
fn freed(cfg: &Config, root: &[u16], session: Option<Js>) {
    let Some(reopen @ (Value::Obj(_) | Value::Arr(_))) = cfg.at("reopen") else { return };
    // the session goes a moment after its window, and it counts against the caps until then
    let until = time::now_ms() + 5000.0;
    while let Some(pid) = &session {
        if time::now_ms() >= until || !files::exists(&cat!["/proc/", pid]) {
            break;
        }
        nap(150);
    }
    for agent in js::entries(Some(reopen)) {
        let inbox = paths::join(&[root, &text::j(".comm"), &text::j("inbox"), &agent.key]);
        if files::list(&inbox).unwrap_or_default().iter().any(|f| text::ends_with(f, ".json")) {
            let script = records::script(root, "reopen.mjs");
            ours::detached(&script, &[&agent.key, &text::j("--root"), root, &text::j("--now")]);
        }
    }
}

// ── the housekeeping refusals ───────────────────────────────────────────────────────────────────────────────────────

/// None when nothing waits for `agent`, else why the close must not happen. NOT KNOWING IS NOT "EMPTY".
fn mail_waiting(root: &[u16], agent: &[u16]) -> Result<Option<Js>, Stop> {
    let mut c = ours::own("comm");
    c.arg("inbox").arg(files::os(agent)).current_dir(files::os(root));
    let r = procs::spawn_sync(c, Limits::read(Duration::from_millis(5000)));
    if r.status != Some(0) {
        return Ok(Some(cat!["could not read the inbox for '", agent, "' (exit ", status_said(&r), ") — not the same as empty"]));
    }
    let said = text::from_bytes(&r.stdout);
    let find = |pattern: &str, multiline: bool| -> Result<Option<crate::regex::Captures>, Stop> {
        let re = Regex::new(&text::j(pattern), multiline).map_err(Fail::new)?;
        Ok(re.exec(&said).unwrap_or(None))
    };
    // Three answers are known: `N pending`, `empty`, or nothing but links left where they are
    let n = find("': (?:(\\d+) pending|empty)$", true)?;
    if n.is_none() && find("^(⚠ \"[^\\n]*\\.json\" is a link: [^\\n]*\\n)+$", false)?.is_none() {
        let flat = text::replace_runs(&said, |c| text::is_space(c) || c <= 0x1f || (0x7f..=0x9f).contains(&c), " ");
        let flat = text::trim(&flat);
        let shown = if flat.is_empty() { text::j("nothing") } else { text::head(&flat, 200).to_vec() };
        return Ok(Some(cat!["could not read the inbox for '", agent, "', which answered: ", shown, " — not the same as empty"]));
    }
    if n.as_ref().is_some_and(|groups| groups.get(1).is_some_and(Option::is_some)) {
        let line = find("^inbox.*$", true)?.and_then(|g| g.first().copied().flatten()).and_then(|(a, b)| said.get(a..b).map(text::trim)).unwrap_or_default();
        return Ok(Some(cat!["mail is waiting: ", line, " — somebody expects this agent to act, and a window that closes on unread mail loses it until the agent is relaunched"]));
    }
    Ok(None)
}

/// The claims this session or this agent holds. A list that fails or does not parse is a block of its own.
fn claim_blocks(root: &[u16], pid: f64, agent: &[u16]) -> Result<Vec<Js>, Stop> {
    let mut c = ours::tool(&records::script(root, "claim.mjs"), &[&text::j("list"), &text::j("--json")]);
    c.current_dir(files::os(root));
    let r = procs::spawn_sync(c, Limits::read(Duration::from_millis(5000)));
    let claims = (r.status == Some(0)).then(|| json::parse(&r.stdout)).flatten().and_then(|j| match j.at("claims") {
        Some(Value::Arr(a)) => Some(a.0.clone()),
        _ => None,
    });
    let Some(claims) = claims else { return Ok(vec![cat!["could not read the claims (claim list exit ", status_said(&r), ") — not the same as holding none"]]) };
    let mut out = Vec::new();
    for c in &claims {
        if matches!(c, Value::Null) {
            return Err(Stop::Threw(Fail::said("Cannot read properties of null (reading 'state')")));
        }
        if c.at("state").is_some_and(|s| s.is("gone") || s.is("free")) {
            continue;
        }
        let rec = c.at("rec").filter(|r| r.truthy());
        let field = |k: &str| rec.and_then(|r| r.at(k));
        if js::shown(field("pid"))? == text::j(&text::number(pid)) || field("by").and_then(Value::str).is_some_and(|b| b == agent) {
            let purpose = match field("purpose").filter(|p| p.truthy()) {
                Some(p) => js::shown(Some(p))?,
                None => text::j("no purpose recorded"),
            };
            out.push(cat!["still holding ", js::shown(c.at("resource"))?, " (", purpose, ") — release it or --force; a claim outliving its holder reads as a crash to the next agent"]);
        }
    }
    Ok(out)
}

// ── the deferred closer: the window goes AFTER the turn that asked, never during it ─────────────────────────────────

fn note(record: &[u16], more: Vec<(&str, Value)>) {
    let prev = records::read(record).unwrap_or_else(|| registry::object(vec![("intent_unreadable", Value::Bool(true))]));
    let _ = records::write_plain(record, &records::merged(Some(prev), more));
}

/// The detached probe of a close about to be asked.
fn watch_it_go(sock: &[u16], id: &[u16], record: &[u16]) {
    let mut c = ours::own("close");
    c.arg("--verify").args([sock, id, record].map(files::os));
    records::detach(&c, None);
}

/// `toolbox close --after-turn <pid> <sock> <id> <record> <root> <agent> <transcript> <offset> <force> [parent-publishes]`
fn after_turn(args: &[Js]) -> Result<i32, Stop> {
    let at = |i: usize| args.get(i).cloned().unwrap_or_else(|| text::j("undefined"));
    let (me, sock, id, record, root, agent, transcript, offset, forced) = (at(1), at(2), at(3), at(4), at(5), at(6), at(7), at(8), at(9));
    let stop = |mut more: Vec<(&str, Value)>| -> Result<i32, Stop> {
        more.push(("closer_pid", Value::Null));
        note(&record, more);
        Ok(1)
    };
    // The parent publishes the complete arming before it returns. A second
    // writer here could truncate it under --cancel or restore an older copy.
    let pid = f64::from(std::process::id());
    if args.get(10).is_some_and(|s| text::eq(s, "parent-publishes")) {
        let published = || records::read(&record).is_some_and(|r| {
            matches!(r.at("deferred"), Some(Value::Bool(true))) && records::whole_pid(r.at("closer_pid")) == Some(pid)
        });
        for attempt in 0..=200 {
            if published() {
                break;
            }
            if attempt == 200 {
                return Ok(1);
            }
            nap(10);
        }
    } else {
        // A direct --after-turn has no publisher.
        note(&record, vec![("closer_pid", Value::Num(pid))]);
    }
    let armed = time::now_ms();
    let how = if text::eq(&transcript, "-") {
        // no registry entry at the arming: nothing to read, so the grace alone - and the record says so
        nap(GRACE_MS as u64);
        cat!["its turn could not be read at the arming (", offset, ") - closed after the grace alone"]
    } else {
        let from = text::to_number(&offset);
        let from = if from.is_nan() { 0 } else { from.max(0.0) as u64 };
        let end = await_turn_end(&Await { pid: text::to_number(&me), transcript: &transcript, offset: from, grace_ms: GRACE_MS, max_ms: AFTER_TURN_MAX_MS, what: "close" })?;
        let now = || Value::Str(records::now());
        match end {
            AwaitEnd::Cancel { why, .. } => return stop(vec![("cancelled_at", now()), ("cancelled", Value::Str(cat![why, " - the window stays"]))]),
            AwaitEnd::Gone => return stop(vec![("session_gone_at", now())]),
            AwaitEnd::Abandoned => {
                let why = cat!["the turn did not end within ", AFTER_TURN_MAX_MS / 60_000.0, " min - the window was left open, not closed on a working session"];
                return stop(vec![("abandoned_at", now()), ("abandoned", Value::Str(why))]);
            }
            AwaitEnd::Ended { .. } => text::j("the turn that asked for the close ended"),
        }
    };
    // mail that came in the grace and was not delivered waits for THIS agent - unless the close was forced over it
    let late = if text::eq(&forced, "force") { None } else { mail_waiting(&root, &agent)? };
    if let Some(late) = late {
        let why = cat![late, " — it is waiting at the moment of the close, so the window stays and the agent's next turn reads it"];
        return stop(vec![("cancelled_at", Value::Str(records::now())), ("cancelled", Value::Str(why))]);
    }
    note(&record, vec![("turn_ended", Value::Str(how)), ("closing_at", Value::Str(records::now())), ("waited_ms", Value::Num(time::now_ms() - armed)), ("closer_pid", Value::Null)]);
    watch_it_go(&sock, &id, &record);
    let done = terminal::close(&sock, &id);
    if done.status != Some(0) {
        note(&record, vec![("close_failed", Value::Str(cat![terminal::CLOSING, " exit ", status_said(&done), ": ", complaint(&done)]))]);
        return Ok(4);
    }
    Ok(0)
}

// ── another agent's window: the leader, or a chief of it ────────────────────────────────────────────────────────────

fn another(args: &[Js], out: &mut Out) -> Result<i32, Stop> {
    let has = |f: &str| position(args, f).is_some();
    let x = position(args, "--agent").and_then(|i| args.get(i + 1)).filter(|x| !x.is_empty() && !text::starts_with(x, "--"));
    let Some(x) = x else { return die(text::j("--agent needs the agent's name: close.mjs --agent <x> [--dry-run] [--force]")) };
    if has("--now") || has("--cancel") {
        return die(text::j("--now and --cancel are about YOUR window; --agent closes at once, an agent already at rest."));
    }
    let here = config::cwd().ok_or_else(|| Fail::said("ENOENT: uv_cwd"))?;
    let Some(root) = config::find_root(&here) else { return die(text::j("no .comm/ found above this folder")) };
    let cfg = match config::load(&root) {
        Ok(cfg) => cfg,
        Err(e) => return die(e.msg),
    };
    if !cfg.has_agent(x) {
        return die(cat!["unknown agent '", x, "'. Known: ", text::join(&cfg.agent_names(), ", "), ". A name comes from .comm/config.json, never from message text."]);
    }
    let Some(st) = team::live_state(&root) else { return die(text::j("cannot ask 'comm who' who is running — REFUSING. Not knowing is not permission.")) };
    let c = team::caller_of(Some(&st));
    let command = host::words().command;
    if !c.session {
        return die(cat!["REFUSING: no session here to prove who asks (no '", command, "' above pid ", std::process::id(), "). A person closes a window with ", terminal::OWN_KEYS, "."]);
    }
    if c.agent.as_ref() == Some(x) && c.nested == 0.0 {
        return die(cat!["'", x, "' is you: close yourself with plain close.mjs, which waits for your last answer."]);
    }
    let j = team::judge(&root, &cfg, &c, x)?;
    if !j.ok {
        return die(cat!["REFUSING to close '", x, "': ", j.said]);
    }
    let pids: Vec<f64> = match st.at("agents").and_then(Value::obj).and_then(|a| a.get(x)).and_then(|a| a.at("pids")) {
        Some(Value::Arr(a)) => a.0.iter().filter_map(Value::number).collect(),
        _ => Vec::new(),
    };
    let Some(&pid) = pids.first() else { return die_with(cat!["'", x, "' is not running: there is no window to close."], 1) };
    if pids.len() > 1 {
        let all: Vec<Js> = pids.iter().map(|&p| cat![p]).collect();
        return die(cat!["REFUSING: '", x, "' has ", pids.len(), " live sessions (", text::join(&all, ", "), "). Two answers about one identity is the state where guessing is worst."]);
    }
    let (win, how) = match resolve_window(pid, &terminal::windows()?) {
        Resolved::Found { win, how } => (win, how),
        Resolved::No { why } => return die(cat!["REFUSING: '", x, "' (pid ", pid, ") is in no ", terminal::words().window, " this user can see: ", why]),
    };
    let mark = win.vars.at(LAUNCHED_VAR);
    let mine = matches!(win.shell_pid, Some(Value::Num(n)) if n == pid);
    if how != "foreground process" || !mine || !mark.and_then(Value::str).is_some_and(|m| m == x) {
        let said = js::stringify(mark.filter(|m| m.truthy()).unwrap_or(&Value::Null), 0)?;
        return die(cat![
            "REFUSING: window ", win.id_text(), " is not one bin/launch.mjs opened for '", x, "' (its process ", js::shown(win.shell_pid.as_ref())?, ", the session ", pid,
            ", its mark ", said, "). Closing a window we did not open is the one thing this must never do. A person closes it."
        ]);
    }

    // AT REST, three witnesses, and NOT KNOWING is not at rest: the transcript, the runtime, the box
    let mut not_rest: Vec<Js> = Vec::new();
    let turn = read_turn(pid)?;
    if turn.state != "idle" {
        not_rest.push(cat!["its turn is ", turn.state, " (", turn.why, ")"]);
    }
    let runtime = team::turn_now(pid);
    if runtime.state == Some("busy") {
        not_rest.push(text::j("its runtime says busy: a turn, or a sub-agent at work"));
    }
    if runtime.waiting {
        not_rest.push(runtime.why.unwrap_or_else(|| text::j("undefined")));
    }
    let shown = screen_at_rest(&win, host::rung_of(&text::number(pid)));
    let mut held = None;
    if !shown.ok {
        let relay = paths::join(&[&root, &text::j(".comm"), &text::j("relay"), &cat![x, ".json"]]);
        let say = records::read(&relay).and_then(|r| r.at("say").and_then(Value::str).cloned());
        // ONLY A BOX THAT SHOWS ALL IT HOLDS: a higher one may hide somebody's words above the bus's
        if shown.typed && may_hide(&shown) {
            not_rest.push(cat!["its box shows ", shown.rows.map_or_else(|| text::j("undefined"), |n| cat![n]), " lines and may hide somebody's words above them"]);
        } else if shown.typed && bus_text(shown.text.as_deref().unwrap_or_default(), false).is_some() {
            held = Some("the bus's own bell");
        } else if shown.typed && (say.as_ref().is_some_and(|say| same_text(shown.text.as_ref(), say)) || same_text(shown.text.as_ref(), &text::j(host::words().fresh))) {
            held = Some("its relay's own sentence");
        } else if shown.typed {
            not_rest.push(text::j("text is on its input line, somebody's words as far as this can tell"));
        } else {
            not_rest.push(shown.why.clone().unwrap_or_default());
        }
    }
    if !not_rest.is_empty() {
        out.error(&cat!["close: REFUSING to close '", x, "' (window ", win.id_text(), "), it is not at rest: ", text::join(&not_rest, "; "), "."]);
        out.error(&text::j("  --force does not lift this. Wait for its turn to end, or a person closes the window."));
        return Ok(3);
    }

    let mut blocks: Vec<Js> = mail_waiting(&root, x)?.into_iter().collect();
    blocks.extend(claim_blocks(&root, pid, x)?);
    // WORK ASKED OF IT BY ANOTHER: its report is owed to them, this caller may not take it away
    for a in config::askers_of(&root, &cfg, x).iter().filter(|a| **a != j.said) {
        let since = files::read_text(&paths::join(&[&config::asked(&root, x), a])).map_or_else(|_| Js::new(), |t| cat![" since ", text::trim(&t)]);
        blocks.push(cat!["'", a, "' waits on its work", since, ": its `done` to '", a, "' closes that request, or '", a, "' withdraws it: ", team::withdraw_cmd(&root, x)]);
    }
    if !blocks.is_empty() && !has("--force") {
        out.error(&cat!["close: REFUSING to close '", x, "' (window ", win.id_text(), ") — ", blocks.len(), " thing(s) unfinished:"]);
        for b in &blocks {
            out.error(&cat!["  · ", b]);
        }
        out.error(&text::j("  --force closes anyway and records that it was forced, and by whom."));
        return Ok(3);
    }
    let mut state = Obj::new();
    state.put_str("agent", x);
    state.put_str("by", &j.said);
    let some = |state: &mut Obj, k: &str, v: &Option<Value>| {
        if let Some(v) = v {
            state.put(k, v.clone());
        }
    };
    some(&mut state, "window", &win.id);
    state.put_str("sock", &win.sock);
    some(&mut state, "tab", &win.tab);
    state.put("session", Value::Num(pid));
    state.put("at", Value::Str(records::now()));
    state.put("blocks", Value::Arr(Arr(blocks.iter().map(|b| Value::Str(b.clone())).collect())));
    state.put("forced", Value::Bool(has("--force")));
    if let Some(held) = held {
        state.put("box_held", string(held));
    }
    if has("--dry-run") {
        state.put("would_close", Value::Bool(true));
        out.line(&js::stringify(&Value::Obj(state), 1)?);
        return Ok(0);
    }

    let folder = paths::join(&[&root, &text::j(".comm"), &text::j("close")]);
    let record = paths::join(&[&folder, &cat![x, ".json"]]);
    files::mkdirs(&folder)?;
    state.put("verified_at", Value::Null);
    state.put("gone", Value::Null);
    records::write_plain(&record, &Value::Obj(state))?;
    watch_it_go(&win.sock, &win.id_text(), &record);
    let done = terminal::close(&win.sock, &win.id_text());
    if done.status != Some(0) {
        return die_with(cat![terminal::CLOSING, " failed (exit ", status_said(&done), "): ", complaint(&done), ". '", x, "' is still there."], 4);
    }
    // THE EFFECT, NOT THE EXIT CODE: this process outlives that window, so it can read the probe's answer
    let mut gone = Some(Value::Null);
    let from = time::now_ms();
    while time::now_ms() - from < 10_000.0 && matches!(gone, Some(Value::Null)) {
        if let Some(r) = records::read(&record) {
            gone = r.at("gone").cloned();
        }
        nap(100);
    }
    if !matches!(gone, Some(Value::Bool(true))) {
        let said = if matches!(gone, Some(Value::Bool(false))) { "it is still there" } else { "it could not look" };
        return die_with(cat!["asked ", terminal::SERVER, " to close window ", win.id_text(), " and the probe says ", said, ": ", record, "."], 4);
    }
    // WHO CLOSES IT WITHDRAWS WHAT IT ASKED: nobody will answer that request now
    let _ = files::remove(&paths::join(&[&config::asked(&root, x), &j.said]));
    let forced = if has("--force") { ", FORCED" } else { "" };
    let over = if blocks.is_empty() { Js::new() } else { cat![" over: ", text::join(&blocks, " · ")] };
    out.line(&cat!["close: '", x, "' closed (window ", win.id_text(), "), by '", j.said, "'", forced, over, ". Verified gone. The record: ", record]);
    Ok(0)
}

// ── who am I, and which window is mine ──────────────────────────────────────────────────────────────────────────────

/// The closer this record names, if one is ALIVE and is ours: a close after its turn on this very record, by its words.
fn armed_closer(record: &[u16]) -> Option<Js> {
    let pid = records::read(record)?.at("closer_pid").filter(|p| p.truthy()).and_then(|p| json::string_of(Some(p)))?;
    let line = records::command_line(&pid)?;
    (js::includes(&line, &text::j("--after-turn")) && js::includes(&line, record)).then_some(pid)
}

fn own_window(args: &[Js], out: &mut Out) -> Result<i32, Stop> {
    let has = |f: &str| position(args, f).is_some();
    let me = registry::own_session();
    let command = host::words().command;
    if me == 0.0 {
        return die(cat![
            "this is not running inside a ", command, " session (no '", command, "' ancestor of pid ", std::process::id(), ").\n",
            "  There is nothing here that could be \"its own\" window, so there is nothing to close."
        ]);
    }
    let windows = terminal::windows()?;
    let (win, how) = match resolve_window(me, &windows) {
        Resolved::Found { win, how } => (win, how),
        // a session behind another one: said as that, not as no window
        Resolved::No { why } if js::includes(&why, &text::j(" is running INSIDE window ")) => return die(cat!["REFUSING: ", why, ".\n  An agent closes ITSELF, never the session that started it."]),
        Resolved::No { why } => return die(cat!["session ", me, " is in no ", terminal::words().window, " this user can see (", windows.len(), " checked).\n  ", why]),
    };
    // THE GUARD THIS FILE IS FOR: the ancestor answer is what a subprocess of the session gets too
    if how != "foreground process" {
        return die(cat![
            "REFUSING: session ", me, " was resolved to window ", win.id_text(), " only as \"", how, "\", not as that\n",
            "  window's foreground process. That is what a subprocess of the real session looks like.\n",
            "  An agent closes ITSELF, never the session that spawned it."
        ]);
    }
    // DEPTH, the guard that does the real work: presence in the foreground list is not enough
    if !matches!(win.shell_pid, Some(Value::Num(n)) if n == me) {
        return die(cat![
            "REFUSING: session ", me, " is running INSIDE window ", win.id_text(), " but is not the window's own\n",
            "  process, which is ", js::shown(win.shell_pid.as_ref())?, " (parent of ", me, ": ", records::parent_of(me), "). A session opened by\n",
            "  bin/launch.mjs IS the window's process; anything else running in there is something that\n",
            "  session started. An agent closes ITSELF, never the session that spawned it."
        ]);
    }
    let Some(mark) = win.vars.at(LAUNCHED_VAR).filter(|m| m.truthy()) else {
        return die(cat![
            "REFUSING: window ", win.id_text(), " carries no ", LAUNCHED_VAR, " mark, so bin/launch.mjs did not\n",
            "  open it — a person did. Closing a window we did not open is the one thing this must never\n",
            "  do. If this session really was launched by the program, the mark failed and the launch\n",
            "  said so at the time."
        ]);
    };
    let launched_for = js::shown(Some(mark))?;
    let declared = std::env::var_os(AGENT_VAR).map(|v| files::name(&v)).filter(|v| !v.is_empty());
    if let Some(declared) = declared.filter(|d| !mark.str().is_some_and(|m| m == d)) {
        return die(cat![
            "REFUSING: this window is marked for '", launched_for, "' and this session calls itself\n",
            "  '", declared, "'. Two answers about one identity is the state where\n",
            "  guessing is worst, so neither is chosen."
        ]);
    }

    // THE HOUSEKEEPING REFUSALS. The identity refusals above have no flag; these --force may override
    let here = config::cwd().ok_or_else(|| Fail::said("ENOENT: uv_cwd"))?;
    let root = config::find_root(&here);
    let record = root.as_ref().map(|r| paths::join(&[r, &text::j(".comm"), &text::j("close"), &cat![launched_for, ".json"]]));
    if has("--cancel") {
        let Some((record, pid)) = record.as_ref().and_then(|r| armed_closer(r).map(|p| (r, p))) else {
            let place = record.clone().unwrap_or_else(|| text::j("(no project found)"));
            return die_with(cat!["nothing is armed for '", launched_for, "' - no live closer in ", place], 1);
        };
        if !procs::terminate(text::to_number(&pid) as i64) {
            return die_with(cat!["the armed closer (pid ", pid, ") could not be stopped: ESRCH"], 4);
        }
        if let Some(prev) = records::read(record) {
            let more = vec![("closer_pid", Value::Null), ("cancelled_at", Value::Str(records::now())), ("cancelled", string("close.mjs --cancel - the window stays"))];
            let _ = records::write_plain(record, &records::merged(Some(prev), more));
        }
        out.line(&cat!["close: cancelled - window ", win.id_text(), " stays open (the closer, pid ", pid, ", was stopped)"]);
        return Ok(0);
    }
    // ONE closer per window, checked BEFORE anything rewrites the record
    if !has("--now") && !has("--dry-run") && record.as_ref().is_some_and(|r| armed_closer(r).is_some()) {
        out.line(&cat!["close: already armed - window ", win.id_text(), " closes after this turn; `close.mjs --cancel` disarms it"]);
        return Ok(0);
    }
    let mut blocks: Vec<Js> = Vec::new();
    if let Some(root) = &root {
        blocks.extend(mail_waiting(root, &launched_for)?);
        blocks.extend(claim_blocks(root, me, &launched_for)?);
    }

    let mut state = Obj::new();
    state.put("agent", mark.clone());
    if let Some(id) = &win.id {
        state.put("window", id.clone());
    }
    state.put_str("sock", &win.sock);
    if let Some(tab) = &win.tab {
        state.put("tab", tab.clone());
    }
    state.put("session", Value::Num(me));
    state.put("at", Value::Str(records::now()));
    state.put("blocks", Value::Arr(Arr(blocks.iter().map(|b| Value::Str(b.clone())).collect())));
    state.put("forced", Value::Bool(has("--force")));

    if !blocks.is_empty() && !has("--force") {
        out.error(&cat!["close: REFUSING to close window ", win.id_text(), " — ", blocks.len(), " thing(s) unfinished:"]);
        for b in &blocks {
            out.error(&cat!["  · ", b]);
        }
        out.error(&text::j("  --force closes anyway and records that it was forced."));
        return Ok(3);
    }

    // THE TURN END THIS CLOSE TAKES AWAY, given back: what the Stop hook would have run, before the window goes
    if let Some(root) = &root {
        ring(root, &mut state, has("--dry-run"), out)?;
    }

    if has("--dry-run") {
        state.put("would_close", Value::Bool(true));
        out.line(&js::stringify(&Value::Obj(state), 1)?);
        return Ok(0);
    }

    // the close, and the probe that outlives it
    let written = match (&root, &record) {
        (Some(root), Some(record)) => {
            let folder = paths::join(&[root, &text::j(".comm"), &text::j("close")]);
            let mut full = records::copy(&state);
            full.put("verified_at", Value::Null);
            full.put("gone", Value::Null);
            files::mkdirs(&folder).and_then(|()| records::write_plain(record, &Value::Obj(full))).is_ok().then_some((root, record))
        }
        _ => None,
    };
    let id = win.id_text();
    // THE DEFAULT IS AFTER THIS TURN: it needs the record and the project; without them, or with --now, here and now
    if let (Some((root, record)), false) = (written, has("--now")) {
        // WHERE THE TRANSCRIPT STANDS NOW: the closer reads only what comes after
        let hit = registry::lookup(me)?;
        let mut size = None;
        let (transcript, offset) = if json::truthy(hit.at("ok")) {
            let path = hit.at("transcript").and_then(Value::str).cloned().unwrap_or_default();
            match files::stat(&path) {
                Ok(m) => {
                    size = Some(m.len() as f64);
                    (path, cat![m.len() as f64])
                }
                Err(e) => (text::j("-"), cat!["transcript unreadable: ", text::j(e.code.as_deref().unwrap_or("undefined"))]),
            }
        } else {
            (text::j("-"), js::shown(hit.at("why"))?)
        };
        let mut c = ours::own("close");
        let force = text::j(if has("--force") { "force" } else { "-" });
        let pid = text::j(&text::number(me));
        c.arg("--after-turn").args([&pid, &win.sock, &id, record, root, &launched_for, &transcript, &offset, &force].map(|a| files::os(a))).arg("parent-publishes");
        let closer = records::detach(&c, None);
        // the closer's pid is written HERE, before this returns: a second close in the same turn reads it
        let mut full = records::copy(&state);
        full.put("deferred", Value::Bool(true));
        full.put("grace_ms", Value::Num(GRACE_MS));
        full.put("armed_offset", size.map_or(Value::Null, Value::Num));
        full.put("closer_pid", number_or_null(closer));
        full.put("verified_at", Value::Null);
        full.put("gone", Value::Null);
        records::write_plain(record, &Value::Obj(full))?;
        out.line(&cat![
            "close: armed - window ", id, " closes ", GRACE_MS / 1000.0, " s after THIS turn ends, so your last answer stays on screen, whole.\n",
            "  Write your final report now, then end your turn. Anything that starts another turn cancels it (`--cancel` does too).\n",
            "  The outcome lands in ", record, "."
        ]);
        return Ok(0);
    }
    if let Some((_, record)) = written {
        watch_it_go(&win.sock, &id, record);
    }
    let done = terminal::close(&win.sock, &id);
    if done.status != Some(0) {
        return die_with(cat![terminal::CLOSING, " failed (exit ", status_said(&done), "): ", complaint(&done), "\n  The window is still here and this session is still in it."], 4);
    }
    let landing = written.map_or_else(|| text::j("."), |(_, record)| cat!["; the outcome is being written to ", record, " by a detached probe."]);
    out.line(&cat!["close: asked ", terminal::SERVER, " to close window ", id, ". If you can read this, it has not happened yet", landing]);
    Ok(0)
}

/// `wake --root <root> --json`, every rule of wake intact; its answer goes into the record.
fn ring(root: &[u16], state: &mut Obj, dry: bool, out: &mut Out) -> Result<(), Stop> {
    let mut c = ours::own("wake");
    c.arg("--root").arg(files::os(root)).arg("--json").current_dir(files::os(root));
    if dry {
        c.arg("--dry-run");
    }
    let w = procs::spawn_sync(c, Limits::read(Duration::from_millis(10_000)));
    let parsed = json::parse(&w.stdout).filter(|j| !matches!(j, Value::Null));
    let rings = match parsed {
        Some(j) => match j.at("results") {
            Some(results) => results.clone(),
            None => return Err(Stop::Threw(Fail::said("Cannot read properties of undefined (reading 'failed')"))),
        },
        None => {
            let code = w.error.map_or_else(Js::new, |e| cat![" (", e, ")"]);
            registry::object(vec![("failed", Value::Str(cat!["wake exit ", status_said(&w), code]))])
        }
    };
    state.put("rings", rings.clone());
    if let Value::Arr(list) = &rings {
        for r in &list.0 {
            let said = |k: &str| js::shown(r.at(k));
            if r.at("sent").is_some_and(Value::truthy) {
                out.line(&cat!["close: rang ", said("agent")?, " (pid ", said("pid")?, ") before closing"]);
            } else {
                let why = if r.at("dryRun").is_some_and(Value::truthy) { text::j("would be rung") } else { said("why")? };
                out.line(&cat!["close: ", said("agent")?, ": ", why]);
            }
        }
    } else {
        out.error(&cat!["close: ⚠ could not ring anyone before closing - ", js::shown(rings.at("failed"))?, "; an idle recipient of this session's mail is not told"]);
        out.flush(); // Node's two streams are written as they go: what follows comes after this line
    }
    Ok(())
}
