//! `toolbox boot`: the port of bin/boot.mjs. One row per thing that may be wrong; a row is green only for what was
//! measured. The spec is the Node file, its comments included.

mod close;
mod disk;
mod field;
mod gate;
mod peers;
pub(crate) mod run;
mod stamps;
mod tree;
pub(crate) mod util;
pub mod watchdog;
mod watch_look;

use crate::json::{self, Arr, Obj, Value};
use crate::text::{self, Js};
use crate::{config, files, host, js, names, paths, registry, Fail, Out};
use util::*;

pub const OK: u8 = 0;
pub const UNKNOWN: u8 = 1;
pub const WARN: u8 = 2;
pub const RED: u8 = 3;
const MARK: [&str; 4] = ["✓", "?", "⚠", "✗"];
use gate::TOOL_CONTROLS;

pub struct Row {
    label: Js,
    level: u8,
    text: Js,
    causes: Option<Vec<Js>>,
    /// the names a close may record as named: absent, `null`, or a list
    letters: Option<Option<Vec<Js>>>,
    /// what an acknowledged gate row records
    accept: Option<Value>,
}

impl Row {
    fn new(label: &[u16], level: u8, text: Js, causes: Vec<Js>) -> Row {
        Row { label: label.to_vec(), level, text, causes: (level != OK && !causes.is_empty()).then_some(causes), letters: None, accept: None }
    }

    fn value(&self) -> Value {
        let mut o = Obj::new();
        o.put("label", Value::Str(self.label.clone()));
        o.put("level", Value::Num(f64::from(self.level)));
        o.put("text", Value::Str(self.text.clone()));
        if let Some(c) = &self.causes {
            o.put("causes", strings(c));
        }
        if let Some(l) = &self.letters {
            o.put("letters", l.as_deref().map_or(Value::Null, strings));
        }
        if let Some(a) = &self.accept {
            o.put("accept", a.clone());
        }
        Value::Obj(o)
    }
}

struct Boot {
    root: Js,
    field: Js,
    fast: bool,
    rows: Vec<Row>,
    worst: u8,
    status_text: Js,
    /// the error code when STATUS.md is there and cannot be read
    status_unreadable: Js,
    next_text: Js,
    /// the documents the gate suite declares it reads
    gate_docs: Vec<Js>,
    state_why: Option<Js>,
    close_failed: bool,
    close_report: Js,
}

/// Write the state: merged into the bytes on disk, through a file of its own renamed over it. False when it did not land,
/// `why` then saying it.
fn update_state_at(root: &[u16], why: &mut Option<Js>, mutate: impl FnOnce(Value) -> Result<Value, Js>) -> bool {
    *why = None;
    let sp = under(root, &[".boot-state.json"]);
    let disk = doc_json(&sp).filter(Value::truthy).unwrap_or_else(|| Value::Obj(Obj::new()));
    let next = match mutate(disk) {
        Ok(next) => next,
        Err(e) => {
            *why = Some(cat!["the close could not compute its new state: ", e]);
            return false;
        }
    };
    if !next.truthy() {
        return false;
    }
    let tmp = cat![&sp, ".tmp-", u64::from(std::process::id())];
    let line = js::stringify(&next, 2);
    let written = line.and_then(|line| files::write(&tmp, &cat![line, "\n"]).and_then(|()| files::rename(&tmp, &sp)));
    match written {
        Ok(()) => true,
        Err(e) => {
            let _ = files::remove(&tmp);
            *why = Some(cat![".boot-state.json could not be written: ", e.msg]);
            false
        }
    }
}

impl Boot {
    fn push(&mut self, row: Row) {
        self.worst = self.worst.max(row.level);
        self.rows.push(row);
    }

    fn row(&mut self, label: &str, level: u8, text: Js, causes: &[&str]) {
        let causes = causes.iter().map(|c| text::j(c)).collect();
        self.push(Row::new(&text::j(label), level, text, causes));
    }

    fn row_causes(&mut self, label: &str, level: u8, text: Js, causes: Vec<Js>) {
        self.push(Row::new(&text::j(label), level, text, causes));
    }

    fn update_state(&mut self, mutate: impl FnOnce(Value) -> Result<Value, Js>) -> bool {
        update_state_at(&self.root, &mut self.state_why, mutate)
    }

    // ── 1. who this session is ──────────────────────────────────────────────────────────────────────────────────────

    /// The bus's own answer to who a session in `pid`'s folder is.
    fn ask_bus(&self, pid: f64) -> Option<Js> {
        let link = std::fs::read_link(files::os(&cat!["/proc/", text::number(pid), "/cwd"]));
        let cwd = link.map_or_else(|_| self.root.clone(), |p| files::name(p.as_os_str()));
        let script = under(&self.root, &["bin", "comm.mjs"]);
        let args: [&[u16]; 3] = [&text::j("whoami"), &text::j("--agent-root"), &cwd];
        let r = run::run(run::tool(&script, &args, Some(&cwd)), run::limit(5000));
        let said = text::trim(&r.stdout());
        (r.error.is_none() && r.status == Some(0) && !said.is_empty()).then_some(said)
    }

    fn session(&mut self, pid: f64, payload: Option<&Value>) -> Js {
        let environ = (pid != 0.0).then(|| files::read_text(&cat!["/proc/", text::number(pid), "/environ"]).ok()).flatten();
        let env = |name: &str| {
            let lead = cat![name, "="];
            environ.as_ref().and_then(|e| e.split(|&c| c == 0).filter_map(|kv| kv.strip_prefix(lead.as_slice())).last()).map(<[u16]>::to_vec)
        };
        let declared = env(names::AGENT_VAR).map_or_else(Js::new, |v| text::trim(&v));
        let agent = self.ask_bus(pid).unwrap_or_else(|| text::j("unnamed"));
        let window = window_said(&env(LISTEN_VAR).unwrap_or_default()).unwrap_or_default();
        let place = if pid != 0.0 { cat!["/proc/", text::number(pid)] } else { cat!["no ", host::words().command, " ancestor"] };
        let source = payload.and_then(|p| p.at(host::caller(p).field(host::Field::Source))).filter(|v| v.truthy());
        let source = source.map_or_else(Js::new, |s| cat![" - started: ", tpl(Some(s))]);
        let on_bus = !text::eq(&agent, "unnamed");
        let refused = !declared.is_empty() && !on_bus;
        let deliberate = text::eq(&declared, "none");
        let how = if !declared.is_empty() {
            if on_bus && agent == declared {
                cat!["declared \"", &declared, "\" - honoured by the bus"]
            } else if on_bus {
                cat!["declared \"", &declared, "\" but the bus resolved \"", &agent, "\" - the record follows the bus"]
            } else if deliberate {
                text::j("declared \"none\" - deliberately OFF the bus (the documented recipe); it receives nothing and records as unnamed")
            } else {
                cat!["declared \"", &declared, "\" - REFUSED by the bus: no such agent on this roster, so this session is OFF the bus and records as unnamed"]
            }
        } else if on_bus {
            cat!["\"", &agent, "\" by directory - on the bus, no ", names::AGENT_VAR, " needed"]
        } else {
            text::j("not on any roster here - off the bus")
        };
        let ships = exists(&under(&self.root, &["install.mjs"])) && exists(&under(&self.root, &["bin", "comm.mjs"]));
        let exempt = ships && !exists(&under(&self.root, &[".comm", "config.json"]));
        let off = if exempt {
            cat![
                " - ⚠ THE ROOT AT ",
                &self.root,
                " SHIPS THE BUS AND IS NOT ON IT: no .comm/config.json there, so launch.mjs cannot start an agent in it. Run: node install.mjs . --add-agent <name>=<dir>"
            ]
        } else {
            Js::new()
        };
        let level = if (refused && !deliberate) || exempt { WARN } else { OK };
        self.row("session", level, cat![how, " (", place, ")", window, source, off], &[]);
        agent
    }

    // ── 1b. can bin/context.mjs resolve this session? ───────────────────────────────────────────────────────────────

    fn registry(&mut self, pid: f64, agent: &[u16], payload: Option<&Value>, hook: bool) {
        // a transcript promised less than two minutes ago is not yet written
        let just_promised = |e: &Value| {
            let t = parsed_date(e.at("at"));
            t.is_finite() && crate::time::now_ms() - t < 120_000.0
        };
        let wrote = hook.then(|| {
            let field = |f: host::Field| payload.and_then(|p| p.at(host::caller(p).field(f)));
            let transcript = field(host::Field::Transcript).and_then(Value::str).cloned().unwrap_or_default();
            registry::record(registry::Entry {
                pid,
                transcript: Some(Value::Str(transcript)),
                agent: Some(Value::Str(agent.to_vec())),
                source: field(host::Field::Source).cloned(),
            })
        });
        let back = registry::lookup(pid).unwrap_or_else(|e| registry::object(vec![("ok", Value::Bool(false)), ("why", Value::Str(e.msg))]));
        let found = json::truthy(back.at("ok"));
        let transcript = tpl(back.at("transcript"));
        let base = paths::basename(&transcript, "");
        let there = || exists(&transcript);
        let said_pid = text::number(pid);
        let source = back.at("source").filter(|v| v.truthy()).map_or_else(|| text::j("no source"), |v| tpl(Some(v)));
        if let Some(wrote) = wrote {
            let written = || cat!["pid ", &said_pid, " -> ", &base, " (", &source, ") - written and re-read - ", registry::registry_dir()];
            if !json::truthy(wrote.at("ok")) {
                let says = cat!["THIS SESSION WAS NOT RECORDED (", tpl(wrote.at("why")), ") - bin/context.mjs will REFUSE for it"];
                self.row("registry", WARN, says, &["not-recorded"]);
            } else if !found || !registry::strict(back.at("transcript"), wrote.at("transcript")) {
                let what = if found { cat!["it names ", &base] } else { tpl(back.at("why")) };
                self.row("registry", WARN, cat!["THE WRITE WAS NOT SEEN BY THE RE-READ (", what, ")"], &["write-unseen"]);
            } else if !there() && !just_promised(&back) {
                self.row("registry", WARN, cat!["recorded ", &base, " for pid ", &said_pid, ", and that file does not exist"], &["transcript-missing"]);
            } else {
                self.row("registry", OK, written(), &[]);
            }
        } else if pid == 0.0 {
            let says = cat!["no ", host::words().command, " ancestor - not a session, nothing to register"];
            self.row("registry", OK, says, &[]);
        } else if found && !there() && !just_promised(&back) {
            let says = cat!["pid ", &said_pid, " -> ", &base, ", and that file is GONE - bin/context.mjs will REFUSE"];
            self.row("registry", WARN, says, &["transcript-gone"]);
        } else if found {
            self.row("registry", OK, cat!["pid ", &said_pid, " -> ", &base, " (", &source, ") - bin/context.mjs can resolve this session"], &[]);
        } else {
            let says = cat![tpl(back.at("why")), " - bin/context.mjs will REFUSE for this session (--transcript still answers)"];
            self.row("registry", WARN, says, &["unresolved"]);
        }
    }

    // ── 1c. what is claimed on this machine by this tree ────────────────────────────────────────────────────────────

    fn claims(&mut self) -> Result<(), Fail> {
        let dir = under(&self.root, &[".comm", "claims"]);
        let held_files = match files::list(&dir) {
            Ok(l) => Some(l.iter().filter(|f| text::ends_with(f, ".json")).count()),
            Err(e) if e.code.as_deref() == Some("ENOENT") => Some(0),
            Err(_) => None,
        };
        let Some(n) = held_files else {
            self.row("claims", WARN, cat![&dir, " could not be read - a claim may be there"], &["unreadable"]);
            return Ok(());
        };
        if n == 0 {
            return Ok(());
        }
        let script = under(&self.root, &["bin", "claim.mjs"]);
        let args: [&[u16]; 4] = [&text::j("list"), &text::j("--json"), &text::j("--root"), &self.root];
        let r = run::run(run::tool(&script, &args, None), run::limit(5000));
        let Some(claims) = field::claims_of(&r)? else {
            self.row("claims", WARN, cat![n, " claim file(s) here and bin/claim.mjs could not be asked about them"], &["unasked"]);
            return Ok(());
        };
        let is_held = |c: &Value| c.at("state").is_some_and(|s| s.is("held"));
        let bad: Vec<&Value> = claims.iter().filter(|c| !is_held(c)).collect();
        let mut parts: Vec<Js> = bad
            .iter()
            .map(|c| {
                let note = c.at("note").filter(|v| v.truthy()).or_else(|| c.at("state"));
                cat!["⚠ CLAIM ", tpl(c.at("resource")), ": ", tpl(note)]
            })
            .collect();
        if claims.len() > bad.len() {
            let held: Vec<Js> = claims.iter().filter(|c| is_held(c)).map(|c| joined(c.at("resource"))).collect();
            parts.push(cat![claims.len() - bad.len(), " held: ", join_all(&held, ", ")]);
        }
        let causes = bad.iter().map(|c| cat![tpl(c.at("resource")), "=", tpl(c.at("state"))]).collect();
        self.row_causes("claims", if bad.is_empty() { OK } else { WARN }, join_all(&parts, " - "), causes);
        Ok(())
    }

    // ── 1d. is this repo running the bus it ships? ──────────────────────────────────────────────────────────────────

    fn bus(&mut self) {
        if !exists(&under(&self.root, &[".comm", "bin"])) {
            return;
        }
        let install = under(&self.root, &["install.mjs"]);
        let args: [&[u16]; 2] = [&self.root, &text::j("--check")];
        let chk = run::run(run::tool(&install, &args, None), run::Opts { kill: run::Kill::Kill, ..run::limit(field::CHECK_MS) });
        let out = chk.stdout();
        let behind = field::drift_of(&out);
        let away = field::nested_of(&out);
        let nested = || cat!["nested:", field::about(&field::folders(&away))];
        if chk.timed_out() {
            let says = cat![
                "`install.mjs --check` did not answer in ",
                field::CHECK_MS / 1000,
                " s - whether this repo's installed bus matches its own code is NOT known (it may be waiting on a file that is not a regular file)"
            ];
            self.row("bus", WARN, says, &["check-unanswered"]);
        } else if chk.status == Some(0) {
            let program = if exists(&under(&self.root, &[".comm", "bin", "comm-hook"])) { "" } else { " - no program (hook/)" };
            self.row("bus", OK, cat!["this repo's installed bus and hook stubs match its own code", program], &[]);
        } else if !away.is_empty() && behind.is_empty() {
            let says = cat![
                "this repo's roster has ",
                away.len(),
                " folder(s) that are not its agent: ",
                field::nested_said(&away),
                " - this project's mail to them is never handed over. `node install.mjs . --check` names the two choices"
            ];
            self.row_causes("bus", WARN, says, vec![nested()]);
        } else {
            let what = if behind.is_empty() {
                cat!["install --check refused (exit ", chk.status.map_or_else(|| text::j("null"), |s| cat![s]), ")"]
            } else {
                join_all(&behind, ", ")
            };
            let mut says = cat!["this repo runs an installed bus BEHIND its own code: ", what, " - the delivery reaching THIS session is not what bin/ says. `node install.mjs .`"];
            let mut causes = vec![cat!["behind:", if behind.is_empty() { text::j("refused") } else { field::about(&behind) }]];
            if !away.is_empty() {
                says = cat![says, "; and ", field::nested_said(&away)];
                causes.push(nested());
            }
            self.row_causes("bus", WARN, says, causes);
        }
    }

    // ── 1e. mail waiting in this tree's own inboxes ─────────────────────────────────────────────────────────────────

    fn mail(&mut self) {
        let ibx = under(&self.root, &[".comm", "inbox"]);
        let cfg = doc_json(&under(&self.root, &[".comm", "config.json"]));
        let held = |k: &str| cfg.as_ref().and_then(|c| c.at(k)).filter(|v| v.truthy());
        // a leader that is no string names no inbox
        let leader = held("leader").map_or_else(|| Some(text::j("leader")), |v| v.str().cloned());
        let leader_said = held("leader").map_or_else(|| text::j("leader"), |v| tpl(Some(v)));
        let roster = held("agents");
        let dirs = match files::list(&ibx) {
            Ok(d) => Some(d),
            Err(e) if e.code.as_deref() == Some("ENOENT") => Some(Vec::new()),
            Err(_) => None,
        };
        let mut boxes: Vec<(Js, Vec<Value>)> = Vec::new();
        let mut bad: Vec<Js> = Vec::new();
        for a in dirs.iter().flatten() {
            let dir = join(&ibx, a);
            let mut listed: Vec<Js> = match files::list(&dir) {
                Ok(l) => l.into_iter().filter(|f| text::ends_with(f, ".json")).collect(),
                Err(e) => {
                    if e.code.as_deref() != Some("ENOTDIR") {
                        bad.push(a.clone());
                    }
                    continue;
                }
            };
            listed.sort();
            let mut held = Vec::new();
            for f in listed {
                match doc_json(&join(&dir, &f)).filter(Value::truthy) {
                    Some(m) => held.push(m),
                    None => bad.push(cat![a, "/", f]),
                }
            }
            if !held.is_empty() {
                boxes.push((a.clone(), held));
            }
        }
        let said = |v: Option<&Value>, n: usize| {
            let s = v.and_then(Value::str).cloned().unwrap_or_else(|| text::j("?"));
            cut(&text::replace_runs(&s, |c| c <= 0x1f || (0x7f..=0x9f).contains(&c) || c == 0x2028 || c == 0x2029, " "), n)
        };
        let mine: &[Value] = boxes.iter().find(|(a, _)| leader.as_ref() == Some(a)).map_or(&[], |(_, m)| m);
        let others: Vec<&(Js, Vec<Value>)> = boxes.iter().filter(|(a, _)| leader.as_ref() != Some(a)).collect();
        if dirs.is_none() || !bad.is_empty() {
            let what = if dirs.is_none() { ibx.clone() } else { join_all(&bad, ", ") };
            self.row("mail", WARN, cat![what, " could not be read - mail for this tree may be there"], &["unreadable"]);
            return;
        }
        if mine.is_empty() && others.is_empty() {
            return;
        }
        let mut live: Option<Value> = None;
        if !others.is_empty() {
            let script = under(&self.root, &["bin", "comm.mjs"]);
            let args: [&[u16]; 2] = [&text::j("who"), &text::j("--json")];
            let r = run::run(run::tool(&script, &args, Some(&self.root)), run::limit(5000));
            live = json::parse(text::lossy(&r.stdout()).as_bytes()).and_then(|v| v.at("agents").cloned()).filter(Value::truthy);
        }
        let running = |a: &[u16]| live.as_ref().is_some_and(|l| length(js::prop(Some(l), a).and_then(|x| x.at("pids"))) > 0.0);
        let on_roster = |a: &[u16]| js::has_own(roster, a);
        let untold: Vec<Js> = if live.is_none() {
            Vec::new()
        } else {
            others
                .iter()
                .filter(|(a, ms)| (roster.is_none() || on_roster(a)) && !running(a) && ms.iter().any(|m| !m.at("to_state").is_some_and(|s| s.is("not-running"))))
                .map(|(a, _)| a.clone())
                .collect()
        };
        let mut parts: Vec<Js> = Vec::new();
        let mut causes: Vec<Js> = Vec::new();
        if !mine.is_empty() {
            let first: Vec<Js> = mine
                .iter()
                .take(2)
                .map(|m| {
                    let pointer = m.at("refPath").filter(|v| v.truthy()).or_else(|| m.at("ref"));
                    cat![said(m.at("from"), 64), " [", said(m.at("kind"), 16), "] ", said(m.at("ts"), 16), " ref: ", said(pointer, 400)]
                })
                .collect();
            let more = if mine.len() > 2 { "; …" } else { "" };
            parts.push(cat![
                "⚠ ",
                mine.len(),
                " for ",
                &leader_said,
                ", UNREAD: ",
                join_all(&first, "; "),
                more,
                " - read before closing: node .comm/bin/comm.mjs inbox, then comm dismiss ",
                &leader_said,
                " --id <id> for each one acted on"
            ]);
            causes.push(text::j("own-unread"));
        }
        if !others.is_empty() && live.is_none() {
            let all: Vec<Js> = others.iter().map(|(a, ms)| cat![a, " (", ms.len(), ")"]).collect();
            parts.push(cat!["mail for ", join_all(&all, ", "), " and the bus could not say who is running"]);
            causes.push(text::j("unasked"));
        }
        let lost: Vec<&&(Js, Vec<Value>)> = if roster.is_some() { others.iter().filter(|(a, _)| !on_roster(a)).collect() } else { Vec::new() };
        for (a, ms) in lost.iter().map(|x| (&x.0, &x.1)) {
            parts.push(cat!["⚠ ", a, " (", ms.len(), ") is on NO roster - nothing can ever deliver it"]);
        }
        if !lost.is_empty() {
            causes.push(cat!["unaddressable:", join_all(&lost.iter().map(|x| x.0.clone()).collect::<Vec<_>>(), ",")]);
        }
        for (a, ms) in others.iter().map(|x| (&x.0, &x.1)) {
            if live.is_none() || lost.iter().any(|x| &x.0 == a) {
                continue;
            }
            parts.push(if running(a) {
                cat![a, " (", ms.len(), ") waits for a running agent's next turn end"]
            } else if untold.contains(a) {
                cat!["⚠ ", a, " (", ms.len(), ") NOT RUNNING and its sender was not told it would wait for a relaunch"]
            } else {
                cat!["◦ ", a, " (", ms.len(), ") waits for a relaunch - its sender was told"]
            });
        }
        if !untold.is_empty() {
            causes.push(cat!["stranded-untold:", join_all(&untold, ",")]);
        }
        self.row_causes("mail", if causes.is_empty() { OK } else { WARN }, join_all(&parts, " - "), causes);
    }

    fn watch(&mut self) {
        if let Some(w) = watch_look::watch_said(&self.root, true) {
            self.row_causes("watch", if w.warn { WARN } else { OK }, w.text, w.causes);
        }
    }

    // ── 5c. did the previous session close? ─────────────────────────────────────────────────────────────────────────

    fn closed(&mut self) {
        let st = doc_json(&under(&self.root, &[".boot-state.json"])).filter(Value::truthy);
        let held = |k: &str| st.as_ref().and_then(|s| s.at(k)).filter(|v| v.truthy());
        let last = held("lastClose");
        let closed_at = last.map_or(f64::NAN, |c| parsed_date(c.at("at")));
        let started_at = held("lastStart").map_or(f64::NAN, |v| parsed_date(Some(v)));
        let now = crate::time::now_ms();
        if !(closed_at != 0.0 && !closed_at.is_nan()) {
            self.row("close", WARN, text::j("no session has ever closed here - the protocol is new or unused"), &[]);
        } else if started_at > closed_at {
            let says = cat![
                "the previous session did NOT close (started ",
                age(now - started_at),
                " ago, last close ",
                age(now - closed_at),
                " ago) - anything it held and did not write down is gone"
            ];
            self.row("close", WARN, says, &[]);
        } else {
            let head = last.and_then(|c| c.at("head")).filter(|v| v.truthy()).map_or_else(|| text::j("?"), |v| tpl(Some(v)));
            self.row("close", OK, cat!["last close ", age(now - closed_at), " ago at ", head], &[]);
        }
    }

    // ── the report ──────────────────────────────────────────────────────────────────────────────────────────────────

    fn report(&self) -> Js {
        let pad = self.rows.iter().map(|r| r.label.len()).max().unwrap_or(0);
        let rows: Vec<Js> = self
            .rows
            .iter()
            .map(|r| {
                let mark = if r.label.is_empty() { " " } else { MARK.get(usize::from(r.level)).copied().unwrap_or(" ") };
                cat!["  ", mark, " ", text::pad_end(&r.label, pad), "  ", &r.text]
            })
            .collect();
        let next = if self.next_text.is_empty() {
            Js::new()
        } else {
            let end = find(&self.next_text, "\n\n", 0).unwrap_or(self.next_text.len());
            let first = self.next_text.get(..end).unwrap_or_default();
            let said: Vec<Js> = text::split(first, '\n').map(|l| cat!["    ", without_stars(l)]).collect();
            cat!["  ▶ NEXT, from the last close:\n", join_all(&said, "\n"), "\n    (full section: STATUS.md ## NEXT)\n\n"]
        };
        let open = tree::sections(&self.status_text).into_iter().find(|s| find(text::head(s, 12), "OPEN", 0).is_some());
        let open = open.filter(|o| !o.is_empty()).map_or_else(Js::new, |o| cat!["\n  open (STATUS.md's claim - verify before acting):\n", join_all(&open_items(&o), "\n"), "\n"]);
        cat![
            "\n",
            names::PROJECT,
            " boot - ",
            iso_head(crate::time::now_ms(), 10),
            " - ",
            &self.root,
            "\n\n",
            next,
            join_all(&rows, "\n"),
            "\n",
            open,
            "\n  not run here: test/selftest.mjs - it spawns real `",
            host::words().command,
            " -p` sessions (minutes), and its\n  BEHAVIOUR half is reported, never gated. Run it before changing delivery.\n",
            &self.close_report
        ]
    }
}

/// `.replace(/\*\*/g, "")`
fn without_stars(l: &[u16]) -> Js {
    let mut out = Js::new();
    let mut i = 0;
    while i < l.len() {
        if is(l, i, '*') && is(l, i + 1, '*') {
            i += 2;
            continue;
        }
        out.extend(unit(l, i));
        i += 1;
    }
    out
}

/// `/^(\d+)\.\s+\*\*(.+?)\*\*/gm`, each as `    N. title`.
fn open_items(s: &[u16]) -> Vec<Js> {
    let mut out = Vec::new();
    let mut done = 0;
    for start in line_starts(s) {
        if start < done {
            continue;
        }
        let (n, after) = digits(s, start);
        if n.is_empty() || !is(s, after, '.') {
            continue;
        }
        let mut at = after + 1;
        while unit(s, at).is_some_and(text::is_space) {
            at += 1;
        }
        if at == after + 1 || !(is(s, at, '*') && is(s, at + 1, '*')) {
            continue;
        }
        let from = at + 2;
        let mut end = from + 1;
        while end < s.len() && !unit(s, end - 1).is_some_and(is_end) {
            if is(s, end, '*') && is(s, end + 1, '*') {
                let title: Js = s.get(from..end).unwrap_or_default().iter().copied().filter(|&c| c != u16::from(b'`')).collect();
                out.push(cat!["    ", n, ". ", cut(&title, 96)]);
                done = end + 2;
                break;
            }
            end += 1;
        }
    }
    out
}

// ── the command line ─────────────────────────────────────────────────────────────────────────────────────────────────

const KNOWN: [&str; 6] = ["--fast", "--json", "--stamps", "--prove-red", "--hook", "--close"];
const VALUED: [&str; 5] = ["--ack", "--amended", "--field", "--only", "--root"];

/// An unknown flag refuses and does nothing (A162): what the parse does not consume is refused, whatever it looks like.
fn refusal(args: &[Js]) -> Option<Js> {
    let has = |f: &str| args.iter().any(|a| text::eq(a, f));
    let is_one = |list: &[&str], a: &[u16]| list.iter().any(|f| text::eq(a, f));
    let allowed = |a: &[u16]| {
        let close_only = (text::eq(a, "--ack") || text::eq(a, "--amended")) && !has("--close");
        let red_only = text::eq(a, "--only") && !has("--prove-red");
        !close_only && !red_only
    };
    let mut why: Vec<Js> = Vec::new();
    for (i, a) in args.iter().enumerate() {
        let before = i.checked_sub(1).and_then(|p| args.get(p));
        if let Some(flag) = before.filter(|b| is_one(&VALUED, b)) {
            if text::starts_with(a, "-") {
                why.push(cat![flag, " needs a value, and ", a, " is a flag"]);
            }
            continue;
        }
        let first = a.first().copied().unwrap_or(0);
        if (0x2010..=0x2015).contains(&first) || first == 0x2212 {
            let what = match first {
                0x2013 => text::j("an en dash"),
                0x2014 => text::j("an em dash"),
                other => text::j(&format!("U+{other:x}")),
            };
            why.push(cat![a, " starts with ", what, ", not \"--\""]);
        } else if text::starts_with(a, "-") {
            if !is_one(&KNOWN, a) && !is_one(&VALUED, a) {
                why.push(cat!["unknown flag ", a]);
            } else if !allowed(a) {
                why.push(cat!["unknown flag ", a, " in this call (it belongs to another mode)"]);
            }
        } else {
            why.push(cat!["unexpected argument ", a, " (this tool takes no bare words)"]);
        }
        if is_one(&VALUED, a) && i + 1 == args.len() {
            why.push(cat![a, " needs a value"]);
        }
    }
    (!why.is_empty()).then(|| cat!["boot: ", join_all(&why, "; "), " - nothing was done. boot.mjs --help"])
}

/// The folder that holds `bin/`: the shim says where `bin/` is; else the nearest above this program that has it.
pub(crate) fn own_tree() -> Option<Js> {
    if let Some(bin) = std::env::var_os("TOOLBOX_BIN").filter(|v| !v.is_empty()) {
        return Some(paths::dirname(&config::placed(&[&files::name(&bin)])));
    }
    let me = std::env::current_exe().ok()?;
    me.ancestors().skip(1).map(|p| files::name(p.as_os_str())).find(|p| exists(&under(p, &["bin", "boot.mjs"])))
}

/// `--help`: the lines of the Node tool's own header that name a command.
pub(crate) fn help(tool: &[u16]) -> Vec<Js> {
    let space = |c: u16| text::is_space(c);
    lines(tool)
        .filter_map(|l| {
            let rest = l.strip_prefix(text::j(" *").as_slice())?;
            let n = rest.iter().take_while(|&&c| space(c)).count();
            let said = rest.get(n..).filter(|_| n >= 2)?;
            let word_ = said.strip_prefix(text::j("node ").as_slice())?;
            let run_ = word_.iter().take_while(|&&c| !space(c)).count();
            let named = (0..run_).any(|i| {
                let Some(file) = word_.get(i..).and_then(|w| w.strip_prefix(text::j("bin/").as_slice())) else { return false };
                let n = file.iter().take_while(|&&c| util::word(c) || c == u16::from(b'-')).count();
                n > 0 && file.get(n..).is_some_and(|f| text::starts_with(f, ".mjs"))
            });
            if !named {
                return None;
            }
            let mut out = said.to_vec();
            for lead in ["node .comm/bin/", "node bin/"] {
                if let Some(after) = said.strip_prefix(text::j(lead).as_slice()) {
                    out = cat!["node .comm/bin/", after];
                    break;
                }
            }
            Some(out)
        })
        .collect()
}

/// `--stamps`: every late stamp, the way the row reads them. Read only.
fn stamps_list(root: &[u16], out: &mut Out) {
    let mut r = stamps::scan(root);
    let mut head = cat!["files ", r.files, ", stamps ", r.stamps, ", late ", r.late.len()];
    if r.no_exchange {
        head = cat![head, ", no exchange/"];
    }
    if r.no_status {
        head = cat![head, ", no STATUS.md"];
    }
    if !r.unreadable.is_empty() {
        let all: Vec<Js> = r.unreadable.iter().map(|(p, why)| cat![p, " ", why]).collect();
        head = cat![head, ", UNREADABLE ", join_all(&all, "; ")];
    }
    if let Some(first) = r.commit_unread.first() {
        head = cat![head, ", COMMIT UNREAD (", first, ")"];
    }
    out.line(&head);
    r.late.sort_by(|a, b| a.ahead.total_cmp(&b.ahead));
    for x in &r.late {
        let minutes = text::number(text::round(x.ahead / 6e4));
        out.line(&cat![
            format!("{minutes:>5}"),
            " min  ",
            if x.gating { "GATES" } else { "older" },
            "  ",
            &x.file,
            ":",
            x.line,
            "  says ",
            &x.ymd,
            " ",
            &x.said,
            ", written ",
            ymd(x.mtime),
            " ",
            hhmmss(x.mtime),
            if x.bound { " (last commit)" } else { "" }
        ]);
    }
}

/// The hook's own part: refused outside its tree, silent for a sub-agent, and why the session started is counted.
fn hook_payload(root: &[u16], tree_: &[u16], why: &mut Option<Js>, out: &mut Out) -> Result<Option<Value>, i32> {
    use std::io::{IsTerminal, Read};
    let elsewhere = config::placed(&[root]) != config::placed(&[tree_]);
    if elsewhere && std::env::var_os(names::RUNTIME_VAR).is_none_or(|v| v.is_empty()) {
        let says = cat![
            "boot: --hook --root <other tree> writes the machine-global session registry, which --root does not govern:\n  the entry for THIS pid would name what a probe of ",
            root,
            " hands it.\n  Set ",
            names::RUNTIME_VAR,
            " to a throwaway directory first, or drop --root."
        ];
        out.line(&says);
        out.error(&says);
        return Err(2);
    }
    let mut stdin = std::io::stdin();
    if stdin.is_terminal() {
        out.error(&text::j("boot: --hook reads a hook payload on stdin; there is none at a terminal"));
        return Err(2);
    }
    let mut bytes = Vec::new();
    let payload = stdin.read_to_end(&mut bytes).ok().and_then(|_| json::parse(String::from_utf8_lossy(&bytes).as_bytes()));
    let Some(payload) = payload else { return Ok(None) };
    let host = host::caller(&payload);
    // a sub-agent's start is not this session's
    if payload.at(host.field(host::Field::SubAgent)).and_then(Value::str).is_some_and(|id| !id.is_empty()) {
        return Err(0);
    }
    if let Some(source) = payload.at(host.field(host::Field::Source)).filter(|v| v.truthy()) {
        let name = tpl(Some(source));
        update_state_at(root, why, |st| {
            let Value::Obj(mut st) = st else { return Err(text::j("Cannot create property 'sources'")) };
            let mut sources = st.at("sources").filter(|v| v.truthy()).map_or_else(Obj::new, |v| json::spread(v.clone()));
            let before = sources.get(&name).filter(|v| v.truthy()).cloned().unwrap_or(Value::Num(0.0));
            sources.set(name.clone(), plus_one(Some(&before)));
            st.put("sources", Value::Obj(sources));
            st.put("lastSource", source.clone());
            st.put("lastSourceAt", Value::Str(iso(crate::time::now_ms())));
            Ok(Value::Obj(st))
        });
    }
    Ok(Some(payload))
}

pub fn run(args: &[Js], out: &mut Out) -> i32 {
    let has = |f: &str| args.iter().any(|a| text::eq(a, f));
    let opt = |f: &str| args.iter().position(|a| text::eq(a, f)).and_then(|i| args.get(i + 1)).filter(|v| !v.is_empty());
    let tree_ = own_tree();
    if has("--help") {
        let tool = tree_.as_ref().map(|t| under(t, &["bin", "boot.mjs"]));
        let Some(Ok(text_)) = tool.map(|t| files::read_text(&t)) else {
            out.error(&text::j("boot: bin/boot.mjs, whose header is the help, cannot be read"));
            return 1;
        };
        out.line(&join_all(&help(&text_), "\n"));
        return 0;
    }
    if let Some(refused) = refusal(args) {
        out.error(&refused);
        return 2;
    }
    let Some(tree_) = tree_ else {
        out.error(&text::j("boot: the folder holding bin/ is not known: TOOLBOX_BIN names it"));
        return 2;
    };
    // a folder removed under the session, asked for by a relative path: Node throws as it loads
    let placed = config::resolve(&[opt("--root").unwrap_or(&tree_)]).and_then(|root| {
        let parent = paths::dirname(&root);
        config::resolve(&[opt("--field").unwrap_or(&parent)]).map(|field_| (root, field_))
    });
    let (root, field_) = match placed {
        Ok(both) => both,
        Err(f) => {
            out.error(&cat!["boot: ", f.msg]);
            return 1;
        }
    };
    let close = has("--close");
    if has("--stamps") && (has("--prove-red") || close) {
        out.error(&text::j("--stamps only lists the late stamps; it does not combine with --prove-red or --close (it would pre-empt them)"));
        return 2;
    }
    if has("--stamps") {
        stamps_list(&root, out);
        return 0;
    }
    if has("--prove-red") {
        // the negative control loads test/boot-red.mjs, which is the Node tool's: it stays there
        let says = if exists(&under(&tree_, &["test", "boot-red.mjs"])) {
            cat!["boot: --prove-red plays test/boot-red.mjs on the Node tool: node ", under(&tree_, &["bin", "boot.mjs"]), " --prove-red"]
        } else {
            text::j("✗ refused - --prove-red needs test/boot-red.mjs beside this bin/, and it is not there")
        };
        out.error(&says);
        return 2;
    }
    let mut why = None;
    let hook = has("--hook");
    let payload = if hook {
        match hook_payload(&root, &tree_, &mut why, out) {
            Ok(p) => p,
            Err(code) => return code,
        }
    } else {
        None
    };
    let mut boot = Boot {
        root,
        field: field_,
        fast: has("--fast") && !close,
        rows: Vec::new(),
        worst: OK,
        status_text: Js::new(),
        status_unreadable: Js::new(),
        next_text: Js::new(),
        gate_docs: Vec::new(),
        state_why: why,
        close_failed: false,
        close_report: Js::new(),
    };
    let pid = registry::own_session();
    let agent = boot.session(pid, payload.as_ref());
    boot.registry(pid, &agent, payload.as_ref(), hook);
    if let Err(e) = boot.claims() {
        out.error(&cat!["boot: ", e.msg]);
        return 1;
    }
    boot.bus();
    boot.mail();
    boot.watch();
    boot.leak();
    boot.tree();
    boot.archive();
    boot.budget();
    boot.status();
    boot.field();
    boot.channels();
    boot.briefs();
    boot.stamps_row();
    boot.disk_row(has("--root"));
    boot.closed();
    boot.gate();
    if close {
        boot.close(&close::Named::of(args));
    }
    if has("--json") {
        let mut o = Obj::new();
        o.put("worst", Value::Num(f64::from(boot.worst)));
        o.put("rows", Value::Arr(Arr(boot.rows.iter().map(Row::value).collect())));
        out.line(&json::stringify(&Value::Obj(o), 2).unwrap_or_default());
        return i32::from(boot.worst == RED);
    }
    let report = boot.report();
    out.write(&report);
    if boot.fast {
        let bytes = text::lossy(&report).len();
        boot.update_state(|d| {
            let mut o = json::spread(d);
            o.put("reportBytes", Value::Num(bytes as f64));
            Ok(Value::Obj(o))
        });
    }
    i32::from(boot.close_failed || boot.worst == RED)
}
