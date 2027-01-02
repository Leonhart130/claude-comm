//! The command (`main` of bin/wake.mjs): who has mail, who is rung, what is said; and the ring that keeps looking
//! (`--until-rung`).

use super::agent::{list, note_ring, notify_owner, resolve_window, sleep, wake_agent, Resolved, Ringing};
use super::lock;
use super::read::{fresh_decision, fresh_list, read_turn, Fresh, FRESH_NOT_A_LIST};
use crate::grammar::{self, Grammar};
use crate::json::{self, Arr, Obj, Value};
use crate::procs;
use crate::terminal;
use crate::text::{self, Js};
use crate::{config, files, host, ours, paths, registry, team, time, Fail, Out};
use std::time::Duration;

const HELP: &str = "node .comm/bin/wake.mjs --root <project>        wake every agent that has mail waiting
node .comm/bin/wake.mjs --resolve <pid>         diagnostic: which window is that session in?
node .comm/bin/wake.mjs --root <p> --dry-run    resolve and rate-limit, send nothing
node .comm/bin/wake.mjs --root <p> --agent <a>  that agent only - the line `send` prints as \"ring now\"
node .comm/bin/wake.mjs --root <p> --json       the same answer as JSON (what close.mjs reads)
node .comm/bin/wake.mjs --root <p> --agent <a> --until-rung   look again every minute until it can be rung (a refused ring starts this)";

const GRAMMAR: Grammar = Grammar { tool: "wake", known: &["--dry-run", "--json", "--until-rung"], valued: &["--root", "--agent", "--resolve"], words: 0, eaten: true };

const WHO_LIMIT: Duration = Duration::from_millis(5000);

// ── how a blocked box is retried ────────────────────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy)]
pub struct BoxRules {
    pub retry_ms: f64,
    pub notify_after_ms: f64,
    pub max_ms: f64,
}

/// The project's `box` over the defaults.
pub fn box_rules(cfg: Option<&Value>) -> BoxRules {
    let given = cfg.and_then(|c| c.at("box")).filter(|b| b.truthy());
    let n = |k: &str, default: f64| crate::js::finite(given.and_then(|b| b.at(k))).filter(|&n| n >= 0.0).unwrap_or(default);
    BoxRules { retry_ms: n("retryMs", 60_000.0).max(50.0), notify_after_ms: n("notifyAfterMs", 5.0 * 60_000.0), max_ms: n("maxMs", 12.0 * 3_600_000.0) }
}

/// Has this window the owner's focus right now? The terminal's own field in its listing.
pub fn window_has_focus(tree: &Value, id: &Value) -> bool {
    let list = |v: Option<&Value>| -> Vec<Value> {
        match v {
            Some(Value::Arr(a)) => a.0.clone(),
            _ => Vec::new(),
        }
    };
    for os in list(Some(tree)) {
        for tab in list(os.at("tabs")) {
            for w in list(tab.at("windows")) {
                if w.at("id").is_some_and(|other| other.same(id)) {
                    return matches!(w.at("is_focused"), Some(Value::Bool(true)));
                }
            }
        }
    }
    false
}

// ── who has mail ────────────────────────────────────────────────────────────────────────────────────────────────────

/// `comm who --json` of the project, None when it did not answer in time.
fn who(root: &[u16]) -> Option<Value> {
    let root = root.to_vec();
    ours::limited(WHO_LIMIT, move || team::live_state(&root)).flatten()
}

fn agents(state: &Value) -> Vec<(Js, Value)> {
    state.at("agents").and_then(Value::obj).map(|o| o.iter().map(|(k, v)| (k.clone(), v.clone())).collect()).unwrap_or_default()
}

fn pids(a: &Value) -> Vec<f64> {
    match a.at("pids") {
        Some(Value::Arr(a)) => a.0.iter().filter_map(Value::number).collect(),
        _ => Vec::new(),
    }
}

fn unread_inbox(a: &Value) -> Js {
    let error = json::string_of(a.at("pendingError")).unwrap_or_default();
    cat!["its inbox cannot be read (", error, "): not rung"]
}

/// Start `toolbox wake .. --until-rung` for one agent, detached: nobody else looks again if everyone is asleep.
fn keep_looking(root: &[u16], agent: &[u16]) {
    let me = ours::program();
    let root = files::os(root);
    let agent = files::os(agent);
    let args: [&std::ffi::OsStr; 6] = ["wake".as_ref(), "--root".as_ref(), root.as_os_str(), "--agent".as_ref(), agent.as_os_str(), "--until-rung".as_ref()];
    procs::detach(me.as_os_str(), &args);
}

/// A closed agent its project declared: opened from the sender's hook, detached.
fn reopen(root: &[u16], agent: &[u16]) {
    let me = ours::program();
    let root = files::os(root);
    let agent = files::os(agent);
    let args: [&std::ffi::OsStr; 4] = ["reopen".as_ref(), agent.as_os_str(), "--root".as_ref(), root.as_os_str()];
    procs::detach(me.as_os_str(), &args);
}

// ── the ring that keeps looking ─────────────────────────────────────────────────────────────────────────────────────

struct Watch<'a> {
    root: &'a [u16],
    agent: &'a [u16],
    cfg: Value,
    blocked_at: Option<f64>,
    told: bool,
}

impl Watch<'_> {
    fn end(&self, how: &[u16]) {
        let Some(blocked_at) = self.blocked_at else { return };
        let mut o = Obj::new();
        o.put_str("at", &time::to_iso(time::now_ms()));
        o.put_str("agent", self.agent);
        o.put("blocked", Value::Bool(false));
        o.put_str("ended", how);
        o.put("afterMs", Value::Num(time::now_ms() - blocked_at));
        o.put("told", Value::Bool(self.told));
        note_ring(self.root, o);
    }

    fn tell(&mut self, what: &[u16]) {
        self.told = true;
        notify_owner(self.root, Some(&self.cfg), self.agent, what, None);
    }

    fn ended(&self, how: &str) {
        self.end(&text::j(how));
    }
}

fn flag(r: &Obj, k: &str) -> bool {
    json::truthy(r.at(k))
}

fn word(r: &Obj, k: &str) -> Js {
    json::string_of(r.at(k)).unwrap_or_default()
}

/// RULE 10: look again, by all the same rules, until the mail is taken, a turn runs, or a ring is proved.
fn keep_trying(root: &[u16], agent: &[u16]) -> Result<(), Fail> {
    let bus = paths::join(&[root, &text::j(".comm"), &text::j("bin"), &text::j("comm.mjs")]);
    let Ok(cfg) = config::load(root) else { return Ok(()) };
    let cfg = cfg.value().clone();
    let rules = box_rules(Some(&cfg));
    let t0 = time::now_ms();
    let trying = paths::join(&[root, &text::j(".comm"), &text::j("wake"), &text::j("trying")]);
    let _ = files::mkdirs(&trying);
    let what = cat!["until-rung ", agent];
    let Ok(_claim) = lock::claim_file(&paths::join(&[&trying, &cat![agent, ".json"]]), &what, rules.max_ms + rules.retry_ms + 60_000.0) else {
        return Ok(());
    };
    let mut w = Watch { root, agent, cfg, blocked_at: None, told: false };
    let (mut last, mut last_owner) = (text::j("refused"), text::j("refused"));
    let (mut erased_times, mut unlanded_times, mut who_failed) = (0, 0, 0);
    let mut wait = rules.retry_ms.min(15_000.0);
    loop {
        // in slices: a project deleted meanwhile leaves no process asleep for a minute
        let until = time::now_ms() + wait;
        while time::now_ms() < until {
            sleep((until - time::now_ms()).min(5000.0).max(1.0));
            if !files::exists(&bus) {
                return Ok(());
            }
        }
        if !files::exists(&bus) {
            return Ok(());
        }
        wait = rules.retry_ms;
        let Some(state) = who(root) else {
            who_failed += 1;
            if who_failed < 5 {
                continue;
            }
            if !w.told {
                w.tell(&text::j("le bus ne répond plus à la surveillance de sa sonnette"));
            }
            w.ended("the bus did not answer, five times");
            return Ok(());
        };
        who_failed = 0;
        // the key may have been written since this started: read again, that key alone
        if let Ok(now) = config::load(root) {
            let mut o = Obj::new();
            if let Value::Obj(old) = &w.cfg {
                for (k, v) in old.iter() {
                    o.set(k.clone(), v.clone());
                }
            }
            match now.at("program") {
                Some(p) => o.put("program", p.clone()),
                None => o.remove("program"),
            }
            w.cfg = Value::Obj(o);
        }
        let mine = state.at("agents").and_then(|a| crate::js::prop(Some(a), agent)).filter(|a| a.truthy());
        let Some(a) = mine.filter(|a| json::truthy(a.at("pending"))) else {
            match mine.filter(|a| matches!(a.at("pending"), Some(Value::Null))) {
                Some(a) => w.end(&unread_inbox(a)),
                None => w.ended("the mail was taken"),
            }
            return Ok(());
        };
        let pids = pids(a);
        if pids.is_empty() {
            w.ended("the session is gone: its mail waits for its next start");
            return Ok(());
        }
        let wins = terminal::windows()?;
        let (mut blocked, mut stalled) = (false, false);
        for pid in pids {
            let ringing = Ringing { turn: Some(read_turn(pid)?), cfg: Some(&w.cfg), clear_allowed: true, watcher: true, ..Ringing::default() };
            let r = wake_agent(root, agent, pid, &wins, ringing)?;
            // another program ends the looking; a value nobody can read does not
            if r.at("program").is_some_and(|p| p.is(host::OTHER_PROGRAM)) {
                w.end(&word(&r, "why"));
                return Ok(());
            }
            if flag(&r, "sent") && !flag(&r, "unproved") {
                w.ended("rung");
                return Ok(());
            }
            if flag(&r, "busy") {
                w.ended("it took a turn: its Stop delivers");
                return Ok(());
            }
            blocked |= flag(&r, "notAtRest");
            if flag(&r, "erased") && !flag(&r, "unlanded") {
                erased_times += 1;
            }
            if flag(&r, "unlanded") {
                unlanded_times += 1;
            }
            stalled |= flag(&r, "stalled");
            if flag(&r, "why") {
                last = word(&r, "why");
                last_owner = if flag(&r, "ownerWhy") { word(&r, "ownerWhy") } else { last.clone() };
            }
        }
        if blocked && w.blocked_at.is_none() {
            let at = time::now_ms();
            w.blocked_at = Some(at);
            let mut o = Obj::new();
            o.put_str("at", &time::to_iso(at));
            o.put_str("agent", agent);
            o.put("blocked", Value::Bool(true));
            note_ring(root, o);
        }
        // twice, then a person is told; a box that answers no key, once
        let give_up = if stalled {
            Some(("sa fenêtre ne répond plus à ses touches : la cloche n'est pas envoyée, le courrier reste dans sa boîte", "gave up: its box does not answer its keys"))
        } else if erased_times >= 2 {
            Some(("sa touche Entrée ne prend pas : deux cloches effacées, le courrier reste dans sa boîte", "gave up: its Enter is not taken"))
        } else if unlanded_times >= 2 {
            Some(("sa touche Ctrl+A ne prend pas dans une case qui cache son début : la cloche n'est pas envoyée, le courrier reste dans sa boîte", "gave up: its Ctrl+A does not land"))
        } else {
            None
        };
        if let Some((tell, how)) = give_up {
            w.tell(&text::j(tell));
            w.ended(how);
            return Ok(());
        }
        let minutes = |ms: f64| text::round(ms / 60_000.0);
        if let Some(at) = w.blocked_at.filter(|at| !w.told && blocked && time::now_ms() - at >= rules.notify_after_ms) {
            let ago = minutes(time::now_ms() - at);
            w.tell(&cat!["du courrier l'attend et sa fenêtre refuse la cloche depuis ", ago, " min : ", last_owner]);
        }
        if time::now_ms() - t0 >= rules.max_ms {
            let ran = minutes(time::now_ms() - t0);
            w.tell(&cat!["la surveillance de sa sonnette s'arrête après ", ran, " min, le courrier attend toujours : ", last_owner]);
            w.end(&cat!["gave up after ", minutes(time::now_ms() - t0), " min: ", last]);
            return Ok(());
        }
    }
}

// ── --dry-run: rule 7 for every agent it names ──────────────────────────────────────────────────────────────────────

/// `freshReport`: the decision for EVERY agent `freshRestart` names, mail or not.
pub fn fresh_report(cfg: Option<&Value>, agents: Option<&Value>, turn_of: &mut dyn FnMut(f64) -> Result<super::read::TurnRead, Fail>, f: Fresh) -> Result<Vec<Obj>, Fail> {
    let named = match fresh_list(cfg) {
        None => return Ok(Vec::new()),
        Some(Err(())) => {
            let mut o = Obj::new();
            o.put("agent", Value::Null);
            o.put("clear", Value::Bool(false));
            o.put_str("why", &text::j(FRESH_NOT_A_LIST));
            return Ok(vec![o]);
        }
        Some(Ok(named)) => named,
    };
    let mut out = Vec::new();
    for agent in named {
        let refused = |why: &str| {
            let mut o = Obj::new();
            o.put_str("agent", &agent);
            o.put("clear", Value::Bool(false));
            o.put_str("why", &text::j(why));
            o
        };
        let Some(a) = agents.and_then(|a| crate::js::prop(Some(a), &agent)).filter(|a| a.truthy()) else {
            out.push(refused("not on the roster in .comm/config.json"));
            continue;
        };
        let pids = pids(a);
        if pids.is_empty() {
            out.push(refused("not running"));
            continue;
        }
        for pid in pids {
            let turn = turn_of(pid)?;
            let decision = fresh_decision(&agent, cfg, Some(&turn), f);
            let mut o = Obj::new();
            o.put_str("agent", &agent);
            o.put("pid", Value::Num(pid));
            decision.put(&mut o);
            out.push(o);
        }
    }
    Ok(out)
}

// ── the command ─────────────────────────────────────────────────────────────────────────────────────────────────────

fn printed(r: &Obj) -> Js {
    let note = if r.at("turn").is_some_and(|t| t.is("unknown")) {
        cat![" · turn state unknown (", word(r, "turnWhy"), "), rings as before"]
    } else if r.at("turn").is_some_and(|t| t.is("ending")) {
        text::j(" · its reply had just ended")
    } else {
        Js::new()
    };
    let fresh = match r.at("cleared") {
        Some(Value::Bool(true)) => cat![" · ", word(r, "clearWhy")],
        Some(Value::Bool(false)) => cat![" · ⚠ ", word(r, "clearWhy")],
        _ if flag(r, "wouldClear") => cat![" · would restart it fresh first (", word(r, "freshWhy"), ")"],
        _ if flag(r, "freshWhy") => cat![" · no fresh restart: ", word(r, "freshWhy")],
        _ => Js::new(),
    };
    let on = |k: &str, said: &str| if flag(r, k) { text::j(said) } else { Js::new() };
    if flag(r, "sent") {
        let head = if flag(r, "headHidden") {
            let seen = if flag(r, "headSeen") { "brought into view and seen" } else { "NOT seen" };
            cat![" · its box showed only the bell's last lines, its start ", seen, " (FINDINGS.md#hidden-head)"]
        } else {
            Js::new()
        };
        return cat!["  ● woke ", word(r, "agent"), " (pid ", word(r, "pid"), ") in window ", word(r, "window"), " — ", word(r, "how"), note, fresh,
            on("resubmitted", " · Enter only: an earlier bell sat unsent in its box"), on("erasedOwn", " · the bus's own text was erased from its box first"),
            on("enterAgain", " · its first Enter was lost, pressed again"), on("unproved", " · NOT PROVED, it looks again"), head];
    }
    let said = if flag(r, "dryRun") { cat!["would wake in window ", word(r, "window"), " (", word(r, "how"), ")", note, fresh] } else { word(r, "why") };
    cat!["  ○ ", word(r, "agent"), ": ", said, on("notAtRest", " · it looks again every minute, and tells the owner if this lasts")]
}

fn print_json(out: &mut Out, v: &Value, indent: usize) -> Result<(), Fail> {
    out.line(&crate::js::stringify(v, indent)?);
    Ok(())
}

fn resolve(said: &[u16], out: &mut Out) -> Result<i32, Fail> {
    let pid = text::to_number(said);
    let wins = terminal::windows()?;
    let r = resolve_window(pid, &wins);
    let turn = read_turn(pid)?;
    let mut o = Obj::new();
    o.put("pid", Value::Num(pid));
    let code = match r {
        Resolved::Found { win, how } => {
            win.put(&mut o);
            o.put("how", Value::Str(text::j(how)));
            0
        }
        Resolved::No { why } => {
            o.put_str("refused", &why);
            2
        }
    };
    o.put("turn", turn.value());
    print_json(out, &Value::Obj(o), 2)?;
    Ok(code)
}

fn main(args: &[Js], out: &mut Out) -> Result<i32, Fail> {
    let has = |f: &str| args.iter().any(|a| text::eq(a, f));
    let opt = |f: &str| args.iter().position(|a| text::eq(a, f)).and_then(|i| args.get(i + 1));
    if has("--resolve") {
        return resolve(opt("--resolve").map(Vec::as_slice).unwrap_or(&[0x30]), out);
    }
    // Node evaluates the default argument of opt("--root", process.cwd()) even for an absolute root.
    let cwd = config::cwd().ok_or_else(|| Fail::said(config::GONE))?;
    let root = opt("--root").cloned().unwrap_or(cwd);
    let bus = paths::join(&[&root, &text::j(".comm"), &text::j("bin"), &text::j("comm.mjs")]);
    if !files::exists(&bus) {
        out.error(&cat!["wake: no bus at ", bus]);
        return Ok(2);
    }
    let only = opt("--agent").filter(|a| !a.is_empty());
    if has("--until-rung") {
        let Some(agent) = only else {
            out.error(&text::j("wake: --until-rung needs --agent <name>"));
            return Ok(2);
        };
        keep_trying(&root, agent)?;
        return Ok(0);
    }
    let Some(state) = who(&root) else {
        out.error(&text::j("wake: the bus did not answer `who --json`"));
        return Ok(2);
    };
    // unreadable means nobody is opted in
    let cfg = config::load(&root).ok().map(|c| c.value().clone());
    let cfg = cfg.as_ref().filter(|c| c.truthy());
    // NEVER RING YOUR OWN SESSION: the calling process's, found by its ancestry
    let own = registry::own_session();
    let wins = terminal::windows()?;
    let dry_run = has("--dry-run");
    let mut results: Vec<Obj> = Vec::new();
    let mut clears_left = 1;
    // a hook kills this at 10 s: past this the rest is the next ring's
    let budget_ends = time::now_ms() + 6000.0;
    for (agent, a) in agents(&state) {
        if only.is_some_and(|o| *o != agent) || matches!(a.at("pending"), Some(Value::Num(n)) if *n == 0.0) {
            continue;
        }
        let declared = cfg.is_some_and(|c| crate::js::has_own(c.at("reopen"), &agent));
        let pids = pids(&a);
        let said = |sent_why: Js| {
            let mut o = Obj::new();
            o.put_str("agent", &agent);
            o.put("sent", Value::Bool(false));
            o.put_str("why", &sent_why);
            o
        };
        // null is NOT 0: an inbox that cannot be read is not rung
        if matches!(a.at("pending"), Some(Value::Null)) && (!pids.is_empty() || !declared) {
            results.push(said(unread_inbox(&a)));
            continue;
        }
        if pids.is_empty() {
            if declared && !dry_run {
                reopen(&root, &agent);
            }
            results.push(said(if declared {
                cat!["not running, and declared in \"reopen\": reopen.mjs takes it from here, .comm/reopen/", agent, ".json says what it did"]
            } else {
                text::j("not running — its mail waits for its next start, which is correct")
            }));
            continue;
        }
        for pid in pids {
            if pid == own {
                continue;
            }
            if !dry_run && time::now_ms() > budget_ends {
                keep_looking(&root, &agent);
                let mut o = Obj::new();
                o.put_str("agent", &agent);
                o.put("pid", Value::Num(pid));
                o.put("sent", Value::Bool(false));
                o.put("looking", Value::Bool(true));
                o.put_str("why", &text::j("left for the ring that keeps looking: this run's time went on an earlier ring"));
                results.push(o);
                continue;
            }
            let mut looking = false;
            let mut on_typing = || {
                looking = true;
                keep_looking(&root, &agent);
            };
            let turn = read_turn(pid)?;
            let ringing = Ringing { dry_run, turn: Some(turn), cfg, clear_allowed: clears_left > 0, on_typing: Some(&mut on_typing), ..Ringing::default() };
            let mut r = wake_agent(&root, &agent, pid, &wins, ringing)?;
            if flag(&r, "clearTyped") {
                clears_left -= 1;
            }
            let refused = flag(&r, "notAtRest") || flag(&r, "ringing") || r.at("program").is_some_and(|p| p.is("unreadable"));
            if refused && !looking && !dry_run {
                looking = true;
                keep_looking(&root, &agent);
            }
            if looking {
                r.put("looking", Value::Bool(true));
            }
            results.push(r);
        }
    }
    // a dry run reports rule 7 for every listed agent, mail or not
    let report = if dry_run {
        let fresh = Fresh { root: Some(&root), ..Fresh::default() };
        fresh_report(cfg, state.at("agents"), &mut |pid| read_turn(pid), fresh)?
    } else {
        Vec::new()
    };
    if has("--json") {
        let mut o = Obj::new();
        o.put_str("root", &root);
        o.put("results", list(results));
        if dry_run {
            o.put("fresh", Value::Arr(Arr(report.into_iter().map(Value::Obj).collect())));
        }
        print_json(out, &Value::Obj(o), 0)?;
        return Ok(0);
    }
    if results.is_empty() {
        out.line(&text::j("wake: nothing is waiting for anyone else"));
    }
    for r in &results {
        out.line(&printed(r));
    }
    if !report.is_empty() {
        let line = |f: &Obj| {
            let dot = if flag(f, "clear") { "●" } else { "○" };
            let name = if flag(f, "agent") { word(f, "agent") } else { text::j("freshRestart") };
            let pid = if flag(f, "pid") { cat![" (pid ", word(f, "pid"), ")"] } else { Js::new() };
            let lead = if flag(f, "clear") { "would restart it fresh first — " } else { "" };
            cat!["    ", dot, " ", name, pid, ": ", lead, word(f, "why")]
        };
        let lines: Vec<Js> = report.iter().map(line).collect();
        out.line(&cat!["  fresh restart, for every agent in freshRestart (dry run — nothing typed):\n", text::join(&lines, "\n")]);
    }
    Ok(0)
}

/// `node bin/wake.mjs <args>`
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    if args.iter().any(|a| text::eq(a, "--help")) {
        out.line(&text::j(HELP));
        return 0;
    }
    if let Some(refused) = grammar::refusal(args, &GRAMMAR) {
        out.error(refused.strip_suffix(&[u16::from(b'\n')]).unwrap_or(&refused));
        return 2;
    }
    match main(args, out) {
        Ok(code) => code,
        Err(e) => {
            out.error(&e.msg);
            1
        }
    }
}
