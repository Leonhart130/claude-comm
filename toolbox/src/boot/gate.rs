//! The row `gate`: run the suite under its watchdog, or with `--fast` say what the last green covered; and beside it what
//! the last negative control recorded.

use super::run::{self, Kill, Opts, Ran};
use super::stamps::{typed_entries, Kind};
use super::util::*;
use super::{Boot, Row, OK, RED, UNKNOWN, WARN};
use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, host, registry, time};
use std::time::{Duration, Instant};

const SILENCE_MS: u64 = 300_000;
const BACKSTOP_MS: u64 = 2_700_000;
/// In test/: this tool's and context's negative controls, no part of the gate suite.
pub const TOOL_CONTROLS: [&str; 2] = ["boot-red.mjs", "context-red.mjs"];
const NOT_GATE_INPUTS: [&str; 2] = ["boot.mjs", "context.mjs"];
const NOT_GATE_TESTS: [&str; 7] = ["box-real.mjs", "kitty-resolve.mjs", "latency.mjs", "mutate.mjs", "teams-real.mjs", "turn-corpus.mjs", "window-owners.mjs"];
const CLOSING: &str = "✓ all adversarial checks passed";

struct Note {
    level: u8,
    text: Js,
    causes: Vec<Js>,
}

fn warn(text: Js, causes: &[&str]) -> Note {
    Note { level: WARN, text, causes: causes.iter().map(|c| text::j(c)).collect() }
}

/// Eight bytes no suite can guess, in hex: the watchdog's own lines are told from the suite's by them.
fn tag() -> Js {
    use std::io::Read;
    let mut b = [0u8; 8];
    let read = std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b));
    if read.is_err() {
        // a tag of this run all the same
        b = (time::now_ms() as u64 ^ u64::from(std::process::id()) << 32).to_le_bytes();
    }
    text::j(&b.iter().map(|x| format!("{x:02x}")).collect::<String>())
}

/// What the watchdog wrote after its mark and this run's tag, on a line of `s`.
fn wd(s: &[u16], tag: &[u16], accept: impl Fn(&[u16]) -> Option<Js>) -> Option<Js> {
    let lead = cat!["GATE-WATCHDOG ", tag, " "];
    lines(s).find_map(|l| l.strip_prefix(lead.as_slice()).and_then(&accept))
}

/// `^silent (\d+) s$`
fn silent_said(rest: &[u16]) -> Option<Js> {
    let n = rest.strip_prefix(text::j("silent ").as_slice())?.strip_suffix(text::j(" s").as_slice())?;
    (!n.is_empty() && n.iter().all(|&c| digit(c))).then(|| n.to_vec())
}

/// `^suite killed by (SIG[A-Z0-9]+)$`
fn killed_said(rest: &[u16]) -> Option<Js> {
    let name = rest.strip_prefix(text::j("suite killed by ").as_slice())?;
    let shape = name.len() > 3 && text::starts_with(name, "SIG") && name.iter().all(|&c| (0x41..=0x5a).contains(&c) || digit(c));
    shape.then(|| name.to_vec())
}

/// `^usage: (.*)$`
fn usage_said(rest: &[u16]) -> Option<Js> {
    let r = rest.strip_prefix(text::j("usage: ").as_slice())?;
    (!r.iter().any(|&c| is_end(c))).then(|| r.to_vec())
}

fn exit_of(r: &Ran) -> Js {
    match (r.error, r.status, r.signal) {
        (Some(code), ..) => text::j(code),
        (None, Some(s), _) => cat![s],
        (None, None, Some(s)) => text::j(run::signal_name(s)),
        _ => text::j("?"),
    }
}

/// `^[^\S\n]+✓`: a mark after white space that is not a line break. The rest of the line after it.
fn passed(line: &[u16]) -> Option<&[u16]> {
    let rest = trim_start(line);
    (rest.len() < line.len()).then(|| rest.strip_prefix(text::j("✓").as_slice())).flatten()
}

/// `^\s+✗`
fn failed(line: &[u16]) -> Option<&[u16]> {
    let rest = trim_start(line);
    (rest.len() < line.len()).then(|| rest.strip_prefix(text::j("✗").as_slice())).flatten()
}

/// `\s+(A\d+)\b` after the mark.
fn arm_of(after: &[u16]) -> Option<Js> {
    let rest = trim_start(after);
    if rest.len() == after.len() {
        return None;
    }
    let (d, end) = rest.strip_prefix(&[u16::from(b'A')]).map(|r| digits(r, 0))?;
    let bound = !rest.get(1 + end..).and_then(|r| r.first()).is_some_and(|&c| word(c));
    (!d.is_empty() && bound).then(|| cat!["A", d])
}

/// `failed:<arm>` of a ✗ line: the first `✗\s+(A\d+)` in it, else its first words.
fn fail_code(f: &[u16]) -> Js {
    let mut from = 0;
    while let Some(i) = find(f, "✗", from) {
        from = i + 1;
        let after = f.get(i + 1..).unwrap_or_default();
        let rest = trim_start(after);
        if rest.len() < after.len() {
            if let Some(r) = rest.strip_prefix(&[u16::from(b'A')]) {
                let (d, _) = digits(r, 0);
                if !d.is_empty() {
                    return cat!["failed:A", d];
                }
            }
        }
    }
    let t = trim_start(f);
    let t = t.strip_prefix(text::j("✗").as_slice()).map_or(f, trim_start);
    cat!["failed:", text::trim(&cut(t, 32))]
}

fn one_space(s: &[u16]) -> Js {
    text::replace_runs(s, text::is_space, " ")
}

/// `/^[A-Za-z_.]*(Error|Exception)\b/`
fn is_error(l: &[u16]) -> bool {
    let head = l.iter().take_while(|&&c| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphabetic() || b == b'_' || b == b'.')).count();
    (0..=head).any(|i| {
        let rest = l.get(i..).unwrap_or_default();
        ["Error", "Exception"].iter().any(|w| text::starts_with(rest, w) && !rest.get(w.len()).is_some_and(|&c| word(c)))
    })
}

/// Node's own trailer and its tip, which are no cause.
fn trailer(l: &[u16]) -> bool {
    let version = text::starts_with(l, "Node.js v") && l.get(9).is_some_and(|&c| digit(c));
    version || find(l, "--trace-warnings", 0).is_some()
}

impl Boot {
    // ── the fingerprint of every input the gate reads ───────────────────────────────────────────────────────────────

    /// (the print, what could not be read)
    fn fingerprint(&self) -> (Js, Vec<Js>) {
        let mut blind: Vec<Js> = Vec::new();
        let mut code_: Vec<Js> = Vec::new();
        match files::list(&under(&self.root, &["bin"])) {
            Ok(l) => {
                code_ = l.into_iter().filter(|f| text::ends_with(f, ".mjs") && !NOT_GATE_INPUTS.iter().any(|n| text::eq(f, n))).collect();
                code_.sort();
                code_ = code_.into_iter().map(|f| cat!["bin/", f]).collect();
            }
            Err(e) => blind.push(cat!["bin/ could not be listed (", code(&e), ")"]),
        }
        let mut tests = vec![text::j("test/attack.mjs")];
        match files::list(&under(&self.root, &["test"])) {
            Ok(l) => {
                let out = |f: &Js| TOOL_CONTROLS.iter().chain(NOT_GATE_TESTS.iter()).any(|n| text::eq(f, n));
                for f in l.into_iter().filter(|f| text::ends_with(f, ".mjs") && !out(f)) {
                    let rel = cat!["test/", f];
                    if !tests.contains(&rel) {
                        tests.push(rel);
                    }
                }
                tests.sort();
            }
            // no test/ at all: attack.mjs, hashed as missing, says it
            Err(e) if e.code.as_deref() == Some("ENOENT") => {}
            Err(e) => blind.push(cat!["test/ could not be listed (", code(&e), ")"]),
        }
        let mut parts: Vec<Vec<u8>> = Vec::new();
        if !blind.is_empty() {
            parts.push(text::lossy(&cat!["\0BLIND:", join_all(&blind, "|"), "\0"]).into_bytes());
        }
        // hook/ too: its sources and build.mjs, never target/
        let mut hook: Vec<Js> = Vec::new();
        if let Err(e) = walk_hook(&self.root, &text::j("hook"), &mut hook) {
            if e != "ENOENT" {
                blind.push(cat!["hook/ could not be listed (", e, ")"]);
            }
        }
        if blind.iter().any(|b| text::starts_with(b, "hook/")) {
            parts.push(b"\0BLIND:hook\0".to_vec());
        }
        hook.sort();
        let mut inputs = code_;
        inputs.push(text::j("install.mjs"));
        inputs.extend(tests);
        inputs.push(host::settings_file(&[]));
        inputs.extend(self.gate_docs.iter().cloned());
        inputs.extend(hook);
        for rel in inputs {
            match read_doc(&crate::paths::join(&[&self.root, &rel])) {
                Ok(b) => parts.push(b),
                Err(e) => {
                    let c = e.code.clone().unwrap_or_else(|| "ERR".to_string());
                    parts.push(text::lossy(&cat!["\0UNREAD:", &rel, ":", &c, "\0"]).into_bytes());
                    // a gate input that is gone is a different fact from one that is there and shut
                    if c != "ENOENT" {
                        blind.push(cat![rel, " (", c, ")"]);
                    }
                }
            }
        }
        let parts: Vec<&[u8]> = parts.iter().map(Vec::as_slice).collect();
        (print12(&parts), blind)
    }

    // ── 6. the gate ─────────────────────────────────────────────────────────────────────────────────────────────────

    pub fn gate(&mut self) {
        let (print, blind) = self.fingerprint();
        let prev = doc_json(&under(&self.root, &[".boot-state.json"])).filter(Value::truthy);
        if self.fast {
            self.gate_fast(&print, &blind, prev.as_ref());
        } else {
            self.gate_full(&print, &blind, prev.as_ref());
        }
        self.prove_red_on_gate();
    }

    fn gate_fast(&mut self, print: &[u16], blind: &[Js], prev: Option<&Value>) {
        // never OK: a gate not run is at best unknown
        let same = prev.is_some_and(|p| p.at("print").and_then(Value::str).is_some_and(|s| s == print));
        let at = prev.map_or(f64::NAN, |p| parsed_date(p.at("at")));
        let fresh = time::now_ms() - at < 864e5;
        let level = if !blind.is_empty() || prev.is_none() || !same || !fresh { WARN } else { UNKNOWN };
        let says = match prev {
            None => text::j("never recorded green - run `node bin/boot.mjs` before touching the bus"),
            Some(_) => {
                let tail = if !blind.is_empty() {
                    cat![" - THE FINGERPRINT IS BLIND to ", join_all(blind, ", "), ", so \"these bytes\" names less than it sounds like"]
                } else if same {
                    text::j(" on these bytes")
                } else {
                    text::j(" on DIFFERENT bytes")
                };
                cat!["NOT RUN (--fast) - last green ", age(time::now_ms() - at), " ago", tail]
            }
        };
        self.row("gate", level, says, &[]);
    }

    fn gate_full(&mut self, print: &[u16], blind: &[Js], prev: Option<&Value>) {
        let t0 = Instant::now();
        let tag = tag();
        let suite = under(&self.root, &["test", "attack.mjs"]);
        let me = std::env::current_exe().unwrap_or_else(|_| "toolbox".into());
        let mut c = std::process::Command::new(me);
        c.arg("boot-watchdog").arg(files::os(&suite)).arg(SILENCE_MS.to_string()).arg(files::os(&tag));
        let g = run::run(c, Opts { limit: Duration::from_millis(BACKSTOP_MS), kill: Kill::Term, max: 64 << 20, stderr: true });
        let (stdout, stderr) = (g.stdout(), g.stderr());
        let out = cat![&stdout, &stderr];
        if let Some(keep) = std::env::var_os("PROVE_RED_SUITE_OUT").filter(|v| !v.is_empty()) {
            let text = cat![&out, "\n[boot: the suite exited ", exit_of(&g), "]\n"];
            let _ = files::write(&files::name(&keep), &text);
        }
        let silent = wd(&stdout, &tag, silent_said);
        let hung = (g.status == Some(124) && silent.is_some()) || g.timed_out();
        let closed = lines(&stdout).filter(|l| !text::trim(l).is_empty()).last().is_some_and(|l| text::eq(l, CLOSING));
        let pass = lines(&out).filter(|l| passed(l).is_some()).count();
        let fails: Vec<&[u16]> = lines(&out).filter(|l| failed(l).is_some()).collect();
        let secs = seconds(t0.elapsed().as_millis() as u64);
        if hung {
            let how = match &silent {
                Some(s) => cat!["silent for ", s, " s (past ", SILENCE_MS / 1000, "), killed"],
                None => cat!["still running at the ", BACKSTOP_MS / 1000, " s backstop, killed"],
            };
            let says = cat![
                "attack HUNG — ",
                how,
                " after ",
                &secs,
                "s. The ",
                pass,
                " arm(s) that ran are not a verdict on the ones that never did. A render exception leaves the inbox undrained BY DESIGN, and a loop waiting for it to empty then never ends. FINDINGS.md#suite-abort-reads-clean"
            ];
            self.row("gate", RED, says, &["hung"]);
        } else if g.status == Some(0) && pass > 0 && closed {
            self.green(print, blind, prev, &out, pass, &secs);
        } else {
            self.red(print, prev, &g, &tag, &fails, pass, closed, &secs);
        }
    }

    fn green(&mut self, print: &[u16], blind: &[Js], prev: Option<&Value>, out: &[u16], pass: usize, secs: &str) {
        let mut arms: Vec<Js> = Vec::new();
        for a in lines(out).filter_map(|l| passed(l).and_then(arm_of)) {
            if !arms.contains(&a) {
                arms.push(a);
            }
        }
        arms.sort_by(|a, b| text::to_number(a.get(1..).unwrap_or_default()).total_cmp(&text::to_number(b.get(1..).unwrap_or_default())));
        let prev_arms: &[Value] = items(prev.and_then(|p| p.at("arms")));
        let has_list = matches!(prev.and_then(|p| p.at("arms")), Some(Value::Arr(_)));
        // an id that is not a string is in no run's list
        let gone: Vec<Js> = prev_arms.iter().filter(|v| !v.str().is_some_and(|s| arms.contains(s))).map(|v| tpl(Some(v))).collect();
        let prev_pass = prev.and_then(|p| p.at("pass"));
        let before = crate::js::number(prev_pass);
        let fewer = if prev.is_some() && !has_list && before > pass as f64 { before - pass as f64 } else { 0.0 };
        let head = || prev.map_or_else(|| text::j("undefined"), |p| tpl(p.at("head")));
        let fraction = cat![pass, "/", pass, " in ", secs, "s"];
        if !blind.is_empty() {
            let says = cat!["attack ", fraction, " - but the fingerprint is BLIND to ", join_all(blind, ", "), "; this green is NOT being recorded"];
            self.row_causes("gate", WARN, says, vec![cat!["blind:", join_all(blind, ",")]]);
        } else if !gone.is_empty() || fewer != 0.0 {
            let what = if !gone.is_empty() {
                let one = gone.len() == 1;
                cat![join_all(&gone, ", "), " ", if one { "is" } else { "are" }, " GONE - the last green (", head(), ") ran ", if one { "it" } else { "them" }]
            } else {
                cat![fewer, " arm(s) FEWER than the last green (", tpl(prev_pass), ", ", head(), ")"]
            };
            let says = cat!["attack ", fraction, " - but ", what, ", and an arm that no longer exists reddens nothing (LESSONS.md §7). Restore it, or name the removal at a close (--ack gate=), which records this green"];
            let cause = if gone.is_empty() {
                cat!["arms-gone:", tpl(prev_pass), "->", pass]
            } else {
                let list = join_all(&gone, ",");
                if list.len() > 60 {
                    cat!["arms-gone:", gone.len(), "#", cause_sig(&list)]
                } else {
                    cat!["arms-gone:", list]
                }
            };
            let mut accept = Obj::new();
            accept.put("print", Value::Str(print.to_vec()));
            accept.put("head", self.git(&["rev-parse", "--short", "HEAD"]).map_or(Value::Null, Value::Str));
            accept.put("pass", Value::Num(pass as f64));
            accept.put("arms", strings(&arms));
            let mut row = Row::new(&text::j("gate"), WARN, says, vec![cause]);
            row.accept = Some(Value::Obj(accept));
            self.push(row);
        } else {
            self.row("gate", OK, cat!["attack ", fraction], &[]);
        }
        if blind.is_empty() && gone.is_empty() && fewer == 0.0 {
            let (root, print, arms) = (self.root.clone(), print.to_vec(), strings(&arms));
            let mut arms = Some(arms);
            let git_head = || super::tree::git_in(&root, &["rev-parse", "--short", "HEAD"]);
            self.update_state(|d| {
                let mut o = json::spread(d);
                o.put("print", Value::Str(print.clone()));
                o.put("at", Value::Str(iso(time::now_ms())));
                o.put("head", git_head().map_or(Value::Null, Value::Str));
                o.put("pass", Value::Num(pass as f64));
                if let Some(arms) = arms.take() {
                    o.put("arms", arms);
                }
                Ok(Value::Obj(o))
            });
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn red(&mut self, print: &[u16], prev: Option<&Value>, g: &Ran, tag: &[u16], fails: &[&[u16]], pass: usize, closed: bool, secs: &str) {
        // the one inference drawn, and it never suppresses a run
        let unchanged = prev.is_some_and(|p| p.at("print").and_then(Value::str).is_some_and(|s| s == print));
        let (stdout, stderr) = (g.stdout(), g.stderr());
        let trimmed = |s: &[u16]| lines(s).map(text::trim).filter(|l| !l.is_empty()).collect::<Vec<Js>>();
        let (err_lines, mut out_lines) = (trimmed(&stderr), trimmed(&stdout));
        let kill = wd(&stdout, tag, killed_said);
        let usage = wd(&stderr, tag, usage_said);
        let watchdog_said = match (&kill, &usage) {
            (Some(s), _) => Some(cat!["GATE-WATCHDOG suite killed by ", s]),
            (None, Some(u)) => Some(cat!["GATE-WATCHDOG usage: ", u]),
            _ => None,
        };
        let unclosed = g.status == Some(0) && !closed;
        let mut causes: Vec<Js> = fails.iter().map(|f| fail_code(f)).collect();
        causes.sort();
        match &kill {
            Some(signal) => causes.push(cat!["signal:", signal]),
            None if unclosed => causes.push(text::j("exit:0-unclosed")),
            None if fails.is_empty() => causes.push(cat!["exit:", exit_of(g)]),
            None => {}
        }
        let world = if unchanged { " - CODE UNCHANGED since last green: the world moved, not the test (FINDINGS.md#A20)" } else { "" };
        let says = cat!["attack: ", fails.len(), " FAILED, ", pass, " passed in ", secs, "s", world];
        self.row_causes("gate", RED, says, causes);
        for f in fails.iter().take(4) {
            self.row("", RED, cut(&one_space(&text::trim(f)), 150), &[]);
        }
        // a red with no ✗ line says why
        if let Some(said) = watchdog_said {
            self.row("", RED, cat!["exit ", exit_of(g), ": ", cut(&one_space(&said), 150)], &[]);
        } else if unclosed {
            let last = out_lines.pop().unwrap_or_else(|| text::j("none"));
            let says = cat![
                "exit 0: the suite never printed its closing line (\"",
                CLOSING,
                "\") - a death Node reports as exit 0 (a signal it cannot name, 34-64) or an exit before its end; its last line: ",
                cut(&one_space(&last), 60)
            ];
            self.row("", RED, says, &[]);
        } else if fails.is_empty() {
            let why = err_lines
                .iter()
                .find(|l| is_error(l))
                .or_else(|| out_lines.iter().find(|l| is_error(l)))
                .or_else(|| out_lines.iter().chain(err_lines.iter()).filter(|l| !trailer(l)).last())
                .cloned()
                .unwrap_or_else(|| text::j("no output at all"));
            self.row("", RED, cat!["exit ", exit_of(g), ": ", cut(&one_space(&why), 150)], &[]);
        }
    }

    // ── the last negative control, on the same row, full and --fast ─────────────────────────────────────────────────

    fn prove_red_on_gate(&mut self) {
        let note = prove_red_note(&self.root);
        if let Some(r) = self.rows.iter_mut().find(|r| text::eq(&r.label, "gate")) {
            r.text = cat![&r.text, " · ", note.text];
            r.level = r.level.max(note.level);
            if !note.causes.is_empty() {
                let mut all = r.causes.take().unwrap_or_default();
                all.extend(note.causes);
                r.causes = Some(all);
            }
            let level = r.level;
            self.worst = self.worst.max(level);
        }
    }
}

fn walk_hook(root: &[u16], dir: &[u16], into: &mut Vec<Js>) -> Result<(), &'static str> {
    for (name, kind) in typed_entries(&crate::paths::join(&[root, dir]))? {
        let rel = cat![dir, "/", name];
        if text::eq(&rel, "hook/target") {
            continue;
        }
        if kind == Kind::Dir {
            walk_hook(root, &rel, into)?;
        } else {
            into.push(rel);
        }
    }
    Ok(())
}

/// The `started` of a run newer than the record's own run: running, or crashed.
fn pending_start(rec: &Value) -> Option<&Value> {
    let st = rec.at("started")?;
    let at = st.at("at").and_then(Value::str)?;
    let done = rec.at("at").and_then(Value::str).is_some_and(|a| a >= at);
    (!done).then_some(st)
}

/// The newest release of CHANGELOG.md: (label, its day), or why it cannot be said.
fn newest_release(root: &[u16]) -> Result<(Js, Js), Js> {
    let text_ = read_doc_text(&under(root, &["CHANGELOG.md"])).map_err(|e| cat!["CHANGELOG.md unreadable (", e.code.clone().unwrap_or_else(|| "?".to_string()), ")"])?;
    for part in super::tree::sections(&text_).into_iter().skip(1) {
        // /^(\S+) — bus print `[0-9a-f]{12}`(?: — (\d{4}-\d{2}-\d{2}))?/
        let n = part.iter().position(|&c| text::is_space(c)).unwrap_or(part.len());
        let (label, rest) = part.split_at_checked(n).unwrap_or_default();
        if label.is_empty() {
            continue;
        }
        let Some(rest) = rest.strip_prefix(text::j(" — bus print `").as_slice()) else { continue };
        let hex = rest.iter().take(12).filter(|&&c| digit(c) || (0x61..=0x66).contains(&c)).count();
        if hex != 12 || !is(rest, 12, '`') {
            continue;
        }
        let day = rest.get(13..).and_then(|r| r.strip_prefix(text::j(" — ").as_slice())).and_then(|d| d.get(..10)).filter(|d| {
            d.iter().enumerate().all(|(k, &c)| if k == 4 || k == 7 { c == u16::from(b'-') } else { digit(c) })
        });
        return match day {
            Some(day) => Ok((label.to_vec(), day.to_vec())),
            None => Err(cat!["release ", label, " carries no date"]),
        };
    }
    Err(text::j("CHANGELOG.md yields no release"))
}

/// Kept short: the --fast report is tier 0.
fn prove_red_note(root: &[u16]) -> Note {
    let bytes = match read_doc(&under(root, &[".boot-prove-red.json"])) {
        Ok(b) => b,
        // a failed read is not an absent record
        Err(e) if e.code.as_deref() == Some("ENOENT") => return warn(text::j("NO prove-red recorded: run `node bin/boot.mjs --prove-red`"), &["prove-red:none"]),
        Err(e) => {
            let why = e.code.clone().unwrap_or_else(|| "not JSON".to_string());
            return warn(cat!["the prove-red record is unreadable (", why, ")"], &["prove-red:unreadable"]);
        }
    };
    let Some(rec) = json::parse(&bytes) else { return warn(text::j("the prove-red record is unreadable (not JSON)"), &["prove-red:unreadable"]) };
    if !matches!(rec, Value::Obj(_) | Value::Arr(_)) {
        return warn(text::j("the prove-red record is unreadable (not its shape)"), &["prove-red:unreadable"]);
    }
    let mut causes: Vec<&str> = Vec::new();
    // a run started after the recorded one, and not finished
    let mut run = Js::new();
    if let Some(st) = pending_start(&rec) {
        let at = cut(st.at("at").and_then(Value::str).map(Vec::as_slice).unwrap_or_default(), 16);
        if registry::process_state(Some(st)) == "alive" {
            run = cat![" · one RUNNING since ", at, "Z (pid ", tpl(st.at("pid")), ")"];
        } else {
            run = cat![" · one started ", at, "Z and NEVER FINISHED: crashed or killed"];
            causes.push("prove-red:unfinished");
        }
    }
    let at = rec.at("at").and_then(Value::str);
    let at_ms = parsed_date(rec.at("at"));
    // /^\d{4}-\d{2}-\d{2}T/ and a date to Date.parse
    let dated = at.is_some_and(|a| {
        a.len() >= 11 && a.iter().take(11).enumerate().all(|(k, &c)| match k {
            4 | 7 => c == u16::from(b'-'),
            10 => c == u16::from(b'T'),
            _ => digit(c),
        })
    }) && !at_ms.is_nan();
    let secs = crate::js::finite(rec.at("secs"));
    let verdict = rec.at("verdict").and_then(Value::str).filter(|v| text::eq(v, "green") || text::eq(v, "red"));
    let release = rec.at("release").filter(|v| matches!(v, Value::Str(_) | Value::Null));
    let detector = rec.at("detector").and_then(Value::str);
    let dirty = rec.at("dirty").filter(|v| matches!(v, Value::Bool(_) | Value::Null));
    let (Some(at), Some(secs), Some(verdict), Some(release), Some(detector), Some(dirty), true) = (at, secs, verdict, release, detector, dirty, dated) else {
        // a first run in flight (or crashed) has a `started` and nothing else yet: not a corrupt record
        if rec.at("at").is_none() && !run.is_empty() {
            if causes.is_empty() {
                causes.push("prove-red:none");
            }
            return warn(cat!["NO prove-red finished yet", run], &causes);
        }
        causes.insert(0, "prove-red:unreadable");
        return warn(cat!["the prove-red record is unreadable (not its shape)", run], &causes);
    };
    let day = cut(at, 10);
    let green = text::eq(verdict, "green");
    let mut said = cat![
        "prove-red ",
        &day,
        " (",
        age(time::now_ms() - at_ms),
        " ago): ",
        age(secs * 1000.0),
        ", ",
        if green { text::j("green") } else { cat!["RED (", tpl(rec.at("failed")), " row(s))"] }
    ];
    if !green {
        causes.push("prove-red:red");
    }
    if matches!(dirty, Value::Bool(true)) {
        said = cat![said, " on a DIRTY tree"];
        causes.push("prove-red:dirty");
    } else if matches!(dirty, Value::Null) {
        // `null` is a `git status` that gave no answer: said, and it warns
        said = cat![said, " on a tree whose state was NOT read (git status gave no answer)"];
        causes.push("prove-red:dirty-unknown");
    }
    // the detector is two files, the tool then its arms: one print over both, a NUL between
    let det = match (read_doc(&under(root, &["bin", "boot.mjs"])), read_doc(&under(root, &["test", "boot-red.mjs"]))) {
        (Ok(a), Ok(b)) => Some(print12(&[&a, b"\0", &b])),
        _ => None,
    };
    if det.as_ref() != Some(detector) {
        said = cat![said, " - test/boot-red.mjs or bin/boot.mjs ", if det.is_none() { "UNREADABLE, cannot compare" } else { "CHANGED since" }];
        causes.push("prove-red:detector");
    }
    match newest_release(root) {
        Err(why) => {
            said = cat![said, " - CANNOT SAY if it predates the newest release: ", why];
            causes.push("prove-red:no-release");
        }
        Ok((label, released)) => {
            let same = release.str().is_some_and(|r| *r == label);
            if !same && (!matches!(release, Value::Null) || released > day) {
                said = cat![said, " - OLDER than release ", label];
                causes.push("prove-red:stale");
            }
        }
    }
    let level = if causes.is_empty() { OK } else { WARN };
    Note { level, text: cat![said, run], causes: causes.iter().map(|c| text::j(c)).collect() }
}
