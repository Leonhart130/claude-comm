//! How full a session is (bin/context.mjs), the sensor an agent decides on. It never measures the file's size, never
//! estimates from characters, says UNKNOWN and never 0 when nothing says, and never guesses a session a process cannot be
//! tied to. The lines of a transcript are read by the host (host::Line); the rest is here.

use crate::json::{self, Value};
use crate::registry::{self, number, object};
use crate::text::{self, Js};
use crate::{files, host, paths, procs, time, Fail, Out};
use std::io::{BufRead, IsTerminal, Read, Seek, SeekFrom};
use std::os::unix::fs::MetadataExt;

/// Where the useful work stops rather than where the wall is.
const HIGH: f64 = 0.60;
const LOW: f64 = 0.35;
/// What is read of a transcript first, from its end.
const TAIL: u64 = 512 * 1024;
const BUDGET: f64 = 1_000_000.0;

/// An exit code ends the command from anywhere.
type Step<T> = Result<T, i32>;

struct Args<'a>(&'a [Js]);

impl Args<'_> {
    fn has(&self, flag: &str) -> bool {
        self.0.iter().any(|a| text::eq(a, flag))
    }

    fn place(&self, flag: &str) -> Option<usize> {
        self.0.iter().position(|a| text::eq(a, flag))
    }

    /// The word after the flag, when there is one that is not empty.
    fn opt(&self, flag: &str) -> Option<&Js> {
        self.place(flag).and_then(|i| self.0.get(i + 1)).filter(|v| !v.is_empty())
    }
}

/// A failure nobody catches: Node prints its stack, the program the error's own line.
fn dies(out: &mut Out, why: &[u16]) -> i32 {
    out.error(why);
    1
}

fn word(s: &str) -> Value {
    Value::Str(text::j(s))
}

/// A key's value taken out: a value of a file is never copied.
fn take(v: &mut Value, key: &str) -> Option<Value> {
    let Value::Obj(o) = v else { return None };
    o.get_mut(&text::j(key)).map(|slot| std::mem::replace(slot, Value::Null))
}

fn print_json(out: &mut Out, pairs: Vec<(&str, Value)>) -> Step<()> {
    match json::stringify(&object(pairs), 0) {
        Some(s) => {
            out.line(&s);
            Ok(())
        }
        None => Err(dies(out, &text::j("Maximum call stack size exceeded"))),
    }
}

/// `x.toFixed(1)`: a half that is one in binary goes up, where Rust's would take the even digit.
fn fixed1(x: f64) -> f64 {
    if !x.is_finite() || x.abs() >= 1e21 {
        return x;
    }
    let quarters = x.abs() * 4.0;
    let tie = quarters.fract() == 0.0 && (quarters / 2.0).fract() != 0.0; // no panic: a number written here
    let shown = if tie { format!("{:.1}", ((x.abs() * 10.0).floor() + 1.0) / 10.0) } else { format!("{:.1}", x.abs()) }; // no panic: a number written here
    let v: f64 = shown.parse().unwrap_or(x);
    v.copysign(x)
}

/// `n.toLocaleString("en-US")`: thousands by commas, three decimals at most, a half going up.
fn locale_number(x: f64) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    let sign = if x.is_sign_negative() { "-" } else { "" };
    if x.is_infinite() {
        return format!("{sign}∞");
    }
    // the shortest digits that read back, and the power of ten
    let sci = format!("{:e}", x.abs());
    let (mantissa, exp) = sci.split_once('e').unwrap_or((sci.as_str(), "0"));
    let mut digits: Vec<u8> = mantissa.bytes().filter(u8::is_ascii_digit).map(|b| b - b'0').collect();
    let mut point = exp.parse::<i64>().unwrap_or(0) + 1;
    while point < 1 {
        digits.insert(0, 0);
        point += 1;
    }
    let keep = usize::try_from(point + 3).unwrap_or(0);
    if digits.len() > keep {
        let up = digits.get(keep).is_some_and(|&d| d >= 5);
        digits.truncate(keep);
        if up {
            let mut carry = true;
            for d in digits.iter_mut().rev() {
                if carry {
                    carry = *d == 9;
                    *d = if carry { 0 } else { *d + 1 };
                }
            }
            if carry {
                digits.insert(0, 1);
                point += 1;
            }
        }
    }
    let point = usize::try_from(point).unwrap_or(0);
    digits.resize(digits.len().max(point), 0);
    let mut shown = String::from(sign);
    for (i, d) in digits.iter().enumerate() {
        if i == point {
            break;
        }
        if i > 0 && (point - i) % 3 == 0 {
            shown.push(',');
        }
        shown.push(char::from(b'0' + d));
    }
    let mut tail: Vec<u8> = digits.get(point..).unwrap_or_default().to_vec();
    while tail.last() == Some(&0) {
        tail.pop();
    }
    if !tail.is_empty() {
        shown.push('.');
        shown.extend(tail.iter().map(|d| char::from(b'0' + d)));
    }
    shown
}

/// `v.toLocaleString("en-US")`: a text ignores the argument.
fn locale(v: &Value) -> Js {
    match v {
        Value::Str(s) => s.clone(),
        v => text::j(&locale_number(number(Some(v)))),
    }
}

/// `41s`, `7m`, `2.5h`
fn age(seconds: f64) -> String {
    if seconds < 90.0 {
        format!("{}s", text::number(seconds))
    } else if seconds < 5400.0 {
        format!("{}m", text::number(text::round(seconds / 60.0)))
    } else {
        let hours = fixed1(seconds / 3600.0);
        let shown = if hours.fract() == 0.0 { format!("{}.0", text::number(hours)) } else { text::number(hours) }; // no panic: a number written here
        format!("{shown}h")
    }
}

// ── the reading ─────────────────────────────────────────────────────────────────────────────────────────────────────

/// What one pass over lines of a transcript found.
#[derive(Default)]
struct Scan {
    last: Option<Value>,
    turns: u64,
    /// the context as it stood before each prompt, and at the end: how many, and the last three
    marks: u64,
    recent: [f64; 3],
}

impl Scan {
    fn mark(&mut self) {
        let Some(last) = &self.last else { return };
        let [_, b, c] = self.recent;
        self.recent = [b, c, number(Some(last))];
        self.marks += 1;
    }

    /// Err where Node's own reading of the line throws: no figure comes out of this file, an earlier one neither.
    fn line(&mut self, reads: &dyn host::Host, line: &[u8]) -> Result<(), Fail> {
        let Some(l) = reads.transcript_line(line) else { return Ok(()) };
        if l.throws {
            return Err(Fail::said("TypeError: Cannot convert object to primitive value"));
        }
        if l.prompt {
            self.turns += 1;
            self.mark();
        }
        if l.tokens.is_some() {
            self.last = l.tokens;
        }
        Ok(())
    }
}

struct Usage {
    tokens: Option<Value>,
    via: &'static str,
    turns: u64,
    per_turn: Option<f64>,
    scope: &'static str,
}

/// Growth a turn over the last two whole turns: the number of turns it is taken over, and the figure.
fn rate(s: &Scan) -> (u64, Option<f64>) {
    // three boundaries, two whole intervals, at the least
    if s.marks < 3 {
        return (s.turns, None);
    }
    let [first, _, last] = s.recent;
    let growth = last - first;
    if growth <= 0.0 {
        return (2, None);
    }
    (2, Some(text::round(growth / 2.0)))
}

fn usage(via: &'static str, scan: Scan, scope: &'static str) -> Usage {
    let (turns, per_turn) = rate(&scan);
    Usage { tokens: scan.last, via, turns, per_turn, scope }
}

/// The last usage of a file, without reading all of it when its end says enough.
fn last_usage(path: &[u16], reads: &dyn host::Host) -> Result<Usage, Fail> {
    let size = files::stat(path)?.len();
    let said = |e: std::io::Error| files::failed(&e, "read", None, None);
    let mut file = std::fs::File::open(files::os(path)).map_err(|e| files::failed(&e, "open", Some(path), None))?;
    let mut why = "full";
    if size > TAIL {
        let mut bytes = Vec::new();
        file.seek(SeekFrom::Start(size - TAIL)).map_err(said)?;
        (&mut file).take(TAIL).read_to_end(&mut bytes).map_err(said)?;
        // the first line of the window is partial; a window of one line is read whole, as Node does
        let from = bytes.iter().position(|&b| b == b'\n').map_or(0, |i| i + 1);
        let mut scan = Scan::default();
        for line in bytes.get(from..).unwrap_or_default().split(|&b| b == b'\n') {
            scan.line(reads, line)?;
        }
        scan.mark();
        let held = scan.last.is_some();
        if held && rate(&scan).1.is_some() {
            return Ok(usage("tail", scan, "recent"));
        }
        why = if held { "full (tail held fewer than two whole turns)" } else { "full (tail held no usage)" };
        file.seek(SeekFrom::Start(0)).map_err(said)?;
    }
    // line by line: a transcript of hundreds of MB is not held whole
    let mut lines = std::io::BufReader::with_capacity(1 << 16, file);
    let mut scan = Scan::default();
    let mut line = Vec::new();
    loop {
        line.clear();
        if lines.read_until(b'\n', &mut line).map_err(said)? == 0 {
            break;
        }
        scan.line(reads, line.strip_suffix(b"\n").unwrap_or(&line))?;
    }
    scan.mark();
    Ok(usage(why, scan, "session"))
}

// ── which transcript ────────────────────────────────────────────────────────────────────────────────────────────────

/// `basename(v)`, where anything but a text is JavaScript's TypeError.
fn base(v: Option<&Value>) -> Result<Js, Fail> {
    match v {
        Some(Value::Str(s)) => Ok(paths::basename(s, "")),
        v => Err(Fail::new(cat!["TypeError [ERR_INVALID_ARG_TYPE]: The \"path\" argument must be of type string. Received ", registry::received(v)?])),
    }
}

fn argv0_of(pid: f64) -> Js {
    let line = procs::cmdline(&text::number(pid)).unwrap_or_default();
    paths::basename(&text::j(line.split('\0').next().unwrap_or_default()), "")
}

/// A session with no session above it: a child of one holds its parent's open files, and says nothing of itself.
fn top_level(pid: f64) -> bool {
    if !host::is_session(&argv0_of(pid)) {
        return false;
    }
    let mut cur = pid;
    for _ in 0..40 {
        let Ok(status) = files::read_text(&text::j(&format!("/proc/{}/status", text::number(cur)))) else { return false };
        let lead = text::j("PPid:");
        let parent = text::split(&status, '\n').find_map(|l| l.strip_prefix(lead.as_slice())).map_or(0.0, |v| {
            let v = text::trim(v);
            let digits: Js = v.iter().copied().take_while(|c| (0x30..=0x39).contains(c)).collect();
            text::to_number(&digits)
        });
        if parent == 0.0 || parent == 1.0 {
            return true;
        }
        if host::is_session(&argv0_of(parent)) {
            return false;
        }
        cur = parent;
    }
    false
}

/// The id in the scratch folder a process holds open: evidence, never authority.
fn launched_as(pid: f64) -> Option<Js> {
    let folder = format!("/proc/{}/fd", text::number(pid));
    files::list(&text::j(&folder)).ok()?.into_iter().find_map(|fd| {
        let target = std::fs::read_link(format!("{folder}/{}", text::lossy(&fd))).ok()?;
        host::launched_id(&files::name(target.as_os_str()))
    })
}

#[derive(Default)]
struct Found {
    /// the transcript, as its record holds it
    path: Option<Value>,
    why: Js,
    note: Js,
}

fn missed(why: Js) -> Found {
    Found { why, ..Found::default() }
}

/// `existsSync` of what a record or a hook names: only a text can name a file.
fn there(path: Option<&Value>) -> bool {
    matches!(path, Some(Value::Str(s)) if !s.is_empty() && files::exists(s))
}

/// The transcript a session is writing now, from the registry and from nothing else: a miss refuses.
fn of_pid(pid: f64) -> Result<Found, Fail> {
    let mut r = registry::lookup(pid)?;
    if !json::truthy(r.at("ok")) {
        let why = registry::string(r.at("why"))?;
        return Ok(missed(match r.at("hint").filter(|h| h.truthy()) {
            Some(hint) => cat![why, " (", registry::string(Some(hint))?, ")"],
            None => why,
        }));
    }
    let transcript = r.at("transcript");
    let pid_said = text::number(pid);
    if !there(transcript) {
        let since = entry_age(&r)?;
        let since = since.map_or_else(String::new, |s| format!(" since it registered {s} ago"));
        let why = cat![
            "the registry names ",
            base(transcript)?,
            " for pid ",
            pid_said,
            " and no such file exists - this session has produced no transcript",
            since,
            " (a session that has taken no turn yet looks exactly like one whose file was removed)"
        ];
        return Ok(missed(why));
    }
    let launched = if top_level(pid) { launched_as(pid) } else { None };
    let live = host::transcript_id(&base(transcript)?);
    let mut note = Js::new();
    if let Some(launched) = launched.filter(|l| *l != live) {
        // an id another live session writes is not one this process was launched as: it came by an inherited file
        let mut held = false;
        for e in registry::entries()? {
            if matches!(e.at("pid"), Some(Value::Num(n)) if *n == pid) {
                continue;
            }
            let theirs = match e.at("transcript").filter(|t| t.truthy()) {
                Some(t) => base(Some(t))?,
                None => Js::new(),
            };
            if host::transcript_id(&theirs) == launched {
                held = true;
                break;
            }
        }
        if !held {
            let fresh = host::first().words().fresh;
            note = cat![" - re-registered after a ", fresh, " (launched as ", text::head(&launched, 8), "), so this is the CURRENT transcript"];
        }
    }
    Ok(Found { path: take(&mut r, "transcript"), why: Js::new(), note })
}

/// How long ago the session was recorded: the age of its silence.
fn entry_age(record: &Value) -> Result<Option<String>, Fail> {
    let at = match record.at("at").filter(|v| v.truthy()) {
        Some(v) => registry::string(Some(v))?,
        None => Js::new(),
    };
    Ok(time::instant(&at).map(|t| age(text::round((time::now_ms() - t) / 1000.0).max(0.0))))
}

struct Resolved {
    path: Option<Value>,
    how: Js,
    reads: &'static dyn host::Host,
}

fn resolved(path: Option<Value>, how: Js) -> Resolved {
    Resolved { path, how, reads: host::first() }
}

/// Which transcript is measured, by order of authority, and it always says which: a path given, a hook's payload, a pid
/// asked for, this session's own, and only then the newest file of the folder, which stays labelled as a guess.
fn resolve(a: &Args, out: &mut Out) -> Step<Resolved> {
    let fail = |out: &mut Out, e: Fail| dies(out, &e.msg);
    if let Some(explicit) = a.opt("--transcript") {
        return Ok(resolved(Some(Value::Str(explicit.clone())), text::j("given")));
    }
    if a.has("--hook") {
        if std::io::stdin().is_terminal() {
            out.error(&text::j("context: --hook reads a hook payload on stdin; there is none at a terminal"));
            return Err(2);
        }
        let mut raw = Vec::new();
        if std::io::stdin().read_to_end(&mut raw).is_err() {
            raw.clear();
        }
        if let Some(mut payload) = json::parse(&raw) {
            let reads = host::caller(&payload);
            if let Some(p) = take(&mut payload, reads.field(host::Field::Transcript)).filter(Value::truthy) {
                return Ok(Resolved { path: Some(p), how: text::j("hook payload"), reads });
            }
        }
        return Ok(resolved(None, text::j("hook payload carried no transcript_path")));
    }
    let asked = match a.place("--pid") {
        None => None,
        Some(i) => {
            let v = a.0.get(i + 1);
            let digits = v.is_some_and(|v| v.first().is_some_and(|c| (0x31..=0x39).contains(c)) && v.iter().all(|c| (0x30..=0x39).contains(c)));
            if !digits {
                let shown = v.map_or_else(|| text::j("no value at all"), |v| json::quote(v));
                out.error(&cat!["context: --pid must be a positive integer, got ", shown]);
                return Err(2);
            }
            v.map(|v| text::to_number(v))
        }
    };
    if let Some(pid) = asked.filter(|&p| p != 0.0) {
        let r = of_pid(pid).map_err(|e| fail(out, e))?;
        return Ok(match r.path {
            Some(path) => resolved(Some(path), cat!["registry: pid ", text::number(pid), r.note]),
            None => resolved(None, r.why),
        });
    }
    let own = registry::own_session();
    if own != 0.0 {
        let r = of_pid(own).map_err(|e| fail(out, e))?;
        return Ok(match r.path {
            Some(path) => resolved(Some(path), cat!["registry: pid ", text::number(own), " (own session)", r.note]),
            // refused: this process IS a session, and the newest file here could be a sibling's
            None => resolved(None, cat![r.why, "; pass --transcript <path> if you know which file is live"]),
        });
    }
    let Ok(cwd) = std::env::current_dir() else { return Err(dies(out, &text::j("ENOENT: no such file or directory, uv_cwd"))) };
    let cwd = files::name(cwd.as_os_str());
    let named = std::env::var_os(crate::names::PROJECTS_VAR).map(|v| files::name(&v)).unwrap_or_default();
    let home = std::env::home_dir().map(|h| files::name(h.as_os_str())).unwrap_or_default();
    let dir = host::transcripts_of(&home, &cwd, &named);
    let none = cat!["no transcripts for ", &cwd];
    if !files::exists(&dir) {
        return Ok(resolved(None, none));
    }
    let names = files::list(&dir).map_err(|e| fail(out, e))?;
    let mut dated = Vec::new();
    for name in names.iter().filter(|n| host::is_transcript(n)) {
        let path = paths::join(&[&dir, name]);
        let m = files::stat(&path).map_err(|e| fail(out, e))?;
        dated.push((path, time::mtime_ms(m.mtime(), m.mtime_nsec())));
    }
    // stable: of two written at the same instant, the first by name
    dated.sort_by(|a, b| b.1.total_cmp(&a.1));
    let count = dated.len();
    let Some((newest, _)) = dated.into_iter().next() else { return Ok(resolved(None, none)) };
    let how = if count > 1 {
        cat!["GUESSED (newest of ", count.to_string(), " sharing this dir)"]
    } else {
        text::j("GUESSED (the only transcript here, and nothing tied it to this process)")
    };
    Ok(resolved(Some(Value::Str(newest)), how))
}

// ── --sessions ──────────────────────────────────────────────────────────────────────────────────────────────────────

struct Row {
    pid: Value,
    agent: Value,
    source: Value,
    /// Some: the transcript's age in seconds, when it could be read
    quiet: Option<Option<f64>>,
    transcript: Js,
    note: Js,
    registered: Value,
    why: Js,
}

/// `e.k || null`
fn or_null(e: &mut Value, k: &str) -> Value {
    take(e, k).filter(Value::truthy).unwrap_or(Value::Null)
}

fn row(mut e: Value) -> Result<Row, Fail> {
    let pid = number(e.at("pid"));
    let r = of_pid(pid)?;
    let mut row = Row {
        pid: Value::Num(pid),
        agent: or_null(&mut e, "agent"),
        source: or_null(&mut e, "source"),
        quiet: None,
        transcript: Js::new(),
        note: Js::new(),
        registered: Value::Null,
        why: Js::new(),
    };
    let Some(Value::Str(path)) = &r.path else {
        row.registered = or_null(&mut e, "at");
        row.why = r.why;
        return Ok(row);
    };
    let quiet = files::stat(path).ok().map(|m| text::round((time::now_ms() - time::mtime_ms(m.mtime(), m.mtime_nsec())) / 1000.0).max(0.0));
    row.quiet = Some(quiet);
    row.transcript = paths::basename(path, "");
    row.note = text::trim(&r.note);
    Ok(row)
}

fn sessions(a: &Args, out: &mut Out) -> Step<i32> {
    let rows = registry::entries().and_then(|live| live.into_iter().map(row).collect::<Result<Vec<Row>, Fail>>());
    let rows = rows.map_err(|e| dies(out, &e.msg))?;
    if a.has("--json") {
        let list = rows.into_iter().map(|r| {
            let mut pairs = vec![("pid", r.pid), ("agent", r.agent), ("source", r.source)];
            match r.quiet {
                Some(quiet) => pairs.extend([
                    ("state", word("quiet")),
                    ("quiet_s", quiet.map_or(Value::Null, Value::Num)),
                    ("transcript", Value::Str(r.transcript)),
                    ("note", if r.note.is_empty() { Value::Null } else { Value::Str(r.note) }),
                ]),
                None => pairs.extend([("state", word("no-transcript")), ("quiet_s", Value::Null), ("registered", r.registered), ("why", Value::Str(r.why))]),
            }
            object(pairs)
        });
        let list = Value::Arr(json::Arr(list.collect()));
        print_json(out, vec![("registry", Value::Str(registry::registry_dir())), ("sessions", list)])?;
        return Ok(0);
    }
    out.line(&cat!["session registry: ", registry::registry_dir()]);
    if rows.is_empty() {
        out.line(&text::j("  (no live session recorded - the SessionStart hook writes it, so this is empty"));
        out.line(&text::j("   either because nothing is running or because the hook is not installed)"));
        return Ok(0);
    }
    for r in &rows {
        let what = match r.quiet {
            Some(Some(seconds)) => format!("quiet {}", age(seconds)),
            Some(None) => "quiet ?".to_string(),
            None => "no transcript yet - no turn since it registered".to_string(),
        };
        let agent = if r.agent.truthy() { registry::string(Some(&r.agent)) } else { Ok(text::j("?")) };
        // `String(r.agent)` is the one that can throw: the pid is a number
        let agent = agent.map_err(|e| dies(out, &cat!["TypeError: ", &e.msg]))?;
        let pid = registry::string(Some(&r.pid)).map_err(|e| dies(out, &e.msg))?;
        let note = if r.note.is_empty() { Js::new() } else { cat!["  ", &r.note] };
        out.line(&cat!["  ", text::pad_end(&agent, 18), " pid ", text::pad_end(&pid, 8), " ", what, note]);
    }
    out.line(&text::j("\n  'quiet' is the age of the transcript's last write. It is a MEASUREMENT, not a claim"));
    out.line(&text::j("  about the session: one long tool call is quiet too. What it rules out is the opposite -"));
    out.line(&text::j("  a session that wrote 3s ago is not sitting at its prompt."));
    Ok(0)
}

// ── the report ──────────────────────────────────────────────────────────────────────────────────────────────────────

fn unknown(a: &Args, out: &mut Out, why: Js, path: Option<Value>, said: Js) -> Step<i32> {
    if a.has("--json") {
        let mut pairs = vec![("tokens", Value::Null), ("state", word("unknown")), ("why", Value::Str(why))];
        if let Some(p) = path {
            pairs.push(("path", p));
        }
        print_json(out, pairs)?;
    } else {
        out.line(&cat!["context: UNKNOWN - ", said]);
    }
    Err(2)
}

fn report(a: &Args, out: &mut Out, budget: f64) -> Step<i32> {
    let Resolved { path, how, reads } = resolve(a, out)?;
    if !there(path.as_ref()) {
        return unknown(a, out, how.clone(), None, how);
    }
    let Some(Value::Str(path)) = path else { return Err(2) };
    let u = last_usage(&path, reads).map_err(|e| dies(out, &e.msg))?;
    let Some(tokens) = u.tokens else {
        let said = cat!["the transcript carries no usage entry (", paths::basename(&path, ""), ")"];
        return unknown(a, out, text::j("no usage entry in transcript"), Some(Value::Str(path)), said);
    };
    // a guess gives no verdict to whoever did not ask for one
    let guessed = text::starts_with(&how, "GUESSED");
    if guessed && !a.has("--allow-guess") {
        let hint = "pass --pid <session pid>, --transcript <path>, or --allow-guess to accept the risk";
        if a.has("--json") {
            let pairs = vec![("tokens", tokens), ("guessed", Value::Bool(true)), ("state", word("guessed")), ("why", Value::Str(how)), ("path", Value::Str(path)), ("hint", word(hint))];
            print_json(out, pairs)?;
        } else {
            out.line(&cat!["context: ", locale(&tokens), " tokens but the SESSION IS AMBIGUOUS - ", how, "\n  ", hint]);
        }
        return Err(3);
    }
    let used = number(Some(&tokens));
    let part = used / budget; // no panic: a float's division
    let state = if part >= HIGH { "close" } else if part >= LOW { "watch" } else { "ok" };
    let pct = fixed1(part * 100.0);
    let per_turn = u.per_turn.filter(|&p| p != 0.0 && !p.is_nan());
    let left = per_turn.map(|p| ((budget * HIGH - used) / p).floor().max(0.0)); // no panic: a float's division
    if a.has("--json") {
        let num = |v: Option<f64>| v.map_or(Value::Null, Value::Num);
        print_json(
            out,
            vec![
                ("tokens", tokens),
                ("budget", Value::Num(budget)),
                ("pct", Value::Num(pct)),
                ("state", word(state)),
                ("guessed", Value::Bool(guessed)),
                ("turns", Value::Num(u.turns as f64)),
                ("perTurn", num(u.per_turn)),
                ("scope", word(u.scope)),
                ("roundsLeft", num(left)),
                ("via", word(u.via)),
                ("how", Value::Str(how)),
                ("path", Value::Str(path)),
            ],
        )?;
    } else {
        let shown = state.to_ascii_uppercase();
        let head = cat!["context: ", locale(&tokens), " / ", locale_number(budget), " tokens (", text::number(pct), "%) - ", shown];
        let pace = match (per_turn, left) {
            (Some(p), Some(left)) => cat!["\n  ", u.scope, " rate: ~", locale_number(p), "/turn over ", u.turns.to_string(), " turn(s) -> ~", text::number(left), " rounds before close"],
            _ => Js::new(),
        };
        out.line(&cat![head, pace, "\n  source: ", how, " - read ", u.via]);
    }
    Ok(if state == "close" { 1 } else { 0 })
}

/// `--prove-red` is the Node tool's own: it plays test/context-red.mjs beside the bin/ it came with.
fn prove_red(out: &mut Out) -> i32 {
    let bin = std::env::var_os("TOOLBOX_BIN").filter(|v| !v.is_empty()).map(|v| files::name(&v));
    match bin.filter(|bin| files::exists(&paths::join(&[bin, &text::j("../test/context-red.mjs")]))) {
        None => out.error(&text::j("context: --prove-red needs test/context-red.mjs beside this bin/, and it is not there")),
        Some(bin) => out.error(&cat!["context: --prove-red plays test/context-red.mjs on the Node tool: node ", paths::join(&[&bin, &text::j("context.mjs")]), " --prove-red"]),
    }
    2
}

pub fn run(args: &[Js], out: &mut Out) -> i32 {
    let a = Args(args);
    let budget = match a.opt("--budget") {
        None => BUDGET,
        Some(raw) => {
            let n = text::to_number(raw);
            if !n.is_finite() || n <= 0.0 {
                out.error(&cat!["context: --budget must be a positive number, got ", json::quote(raw)]);
                return 2;
            }
            n
        }
    };
    if a.has("--prove-red") {
        return prove_red(out);
    }
    let done = if a.has("--sessions") { sessions(&a, out) } else { report(&a, out, budget) };
    done.unwrap_or_else(|code| code)
}
