//! comm-hook: the tool-call hook's "nothing to do", in Rust. It says nothing and writes nothing of the bus: unless it is SURE that
//! the Node hook (install.mjs STUB, its post-tool branch) would print nothing, change nothing under .comm/ and start no wake, it
//! hands the call to that hook, payload and all. Every `Doubt(..)` is one such place; `Ok` out of `silent` is the only silence.
//! Exit: 97 (`DONE`) nothing to do, or handed over to a Node that ran · 1 the shell could not run node · 2 a verb it does not
//! know, stdin unread · `--print` and `--why` 0. The hook's line starts Node after anything but 97.
//! A change in STUB's post-tool, usage.mjs or relay-due.mjs is a change to make here: test/hook-agree.mjs plays both.
//! The reads keep the Node hook's order: config.json, the usage reading, the two settings files, the transcript, the inbox
//! before the mark, then config.json again, since the stub reads it again after the reading: other bytes by then are a doubt. So a
//! silence comes from a set of reads the Node hook could have made itself. No clock is read: neither `check` nor `notice` judges
//! by one when silent.

#![forbid(unsafe_code)]

mod json;

use json::Value;
use std::collections::HashSet;
use std::ffi::{OsStr, OsString};
use std::fs;
use std::io::{ErrorKind, Read, Seek, SeekFrom, Write};
use std::process::{Command, Stdio};

/// Put in by hook/build.mjs: what the installer compares with the source it ships.
const PRINT: &str = match option_env!("COMM_HOOK_PRINT") {
    Some(p) => p,
    None => "unknown",
};
/// What the hook's line reads as "done": this number and no other. Exit 0 is what any file ends with - an empty one with the
/// executable bit (`sh` runs it as an empty script), a script, a cut copy - and a line that believed 0 never reached Node then.
const DONE: i32 = 97;
const TAIL_MAX: u64 = 16 << 20; // of a transcript: a call further back hands over

struct Doubt(&'static str); // the line of the design it stands on, for `--why`
type Sure<T> = Result<T, Doubt>;

fn main() {
    let args: Vec<OsString> = std::env::args_os().skip(1).collect();
    let words: Vec<&str> = args.iter().map(|a| a.to_str().unwrap_or("")).collect();
    let (why, stub) = match (words.as_slice(), args.as_slice()) {
        (["--print"], _) => return say(PRINT),
        (["--why", _, "post-tool"], [_, stub, _]) => (true, stub),
        ([_, "post-tool"], [stub, _]) => (false, stub),
        // nothing read: the line goes on to Node, which still has the whole payload
        _ => std::process::exit(2),
    };
    let mut raw = Vec::new();
    let whole = std::io::stdin().read_to_end(&mut raw).is_ok();
    let verdict = if whole { silent(stub, &raw) } else { Err(Doubt("1 stdin not read")) };
    match verdict {
        _ if why => say(verdict.err().map_or("silent", |d| d.0)),
        Ok(()) => std::process::exit(DONE),
        Err(_) => hand_over(stub, &raw),
    }
}

fn say(line: &str) {
    let _ = writeln!(std::io::stdout(), "{line}");
}

/// What the shell is asked: `node` found and run as today's hook line has it, a script without `#!` included.
const HANDOVER: [&str; 3] = ["-c", "exec node \"$1\" post-tool", "sh"];

/// The one way out of a doubt: today's hook, through the shell, the same bytes on its stdin, its answer passed through. There is
/// no second way. Exit 1 when the shell could not start, or says it could not run `node` (126, 127): the line can still go on.
/// Anything else is `DONE`, whatever Node answers: it ran, and must not run twice.
fn hand_over(stub: &OsStr, raw: &[u8]) -> ! {
    let Ok(mut node) = Command::new("/bin/sh").args(HANDOVER).arg(stub).stdin(Stdio::piped()).spawn() else { std::process::exit(1) };
    if let Some(mut pipe) = node.stdin.take() {
        let _ = pipe.write_all(raw); // a node that ends without reading closes the pipe: not our fault to report
    }
    let code = node.wait().ok().and_then(|s| s.code());
    std::process::exit(if matches!(code, Some(126 | 127)) { 1 } else { DONE })
}

fn silent(stub: &OsStr, raw: &[u8]) -> Sure<()> {
    // WHO: the stub's own location, never the cwd (STUB `agentRoot`, `projectRoot`)
    let stub = stub.to_str().ok_or(Doubt("id: stub path"))?;
    let cwd = std::env::current_dir().ok().and_then(|d| d.into_os_string().into_string().ok()).ok_or(Doubt("id: cwd"))?;
    // Told to keep links, Node does not take the real path, and the stub is somebody else's: neither spelling is followed here
    let options = std::env::var_os("NODE_OPTIONS").unwrap_or_default().to_string_lossy().replace('_', "-");
    if options.contains("preserve-symlinks") || std::env::var_os("NODE_PRESERVE_SYMLINKS_MAIN").is_some() {
        return Err(Doubt("id: links kept"));
    }
    // as Node takes its main module: path.resolve first (lexical), then the real path
    let real = fs::canonicalize(resolve(&cwd, stub)).ok().and_then(|p| p.into_os_string().into_string().ok()).ok_or(Doubt("id: no stub"))?;
    let claude_dir = parent(&real);
    let agent_root = parent(claude_dir);
    let mut root = claude_dir;
    while !present(&format!("{root}/.comm/bin/comm.mjs"))? {
        if root == "/" {
            return Err(Doubt("id: no bus"));
        }
        root = parent(root);
    }

    // line 1 and 4 (STUB `sub`): a sub-agent's call reads neither note; the ring below still runs
    let payload = json::parse(raw).filter(|p| matches!(p, Value::Obj(_))).ok_or(Doubt("1 stdin"))?;
    let sub = payload.get("agent_id").and_then(Value::str).is_some_and(|s| !s.is_empty());

    // line 2 (usage.mjs `check`, relay-due.mjs `agentOf`)
    let conf = format!("{root}/.comm/config.json");
    let bytes = fs::read(&conf).ok().ok_or(Doubt("2 no config"))?;
    let cfg = json::parse(&bytes).ok_or(Doubt("2 config"))?;
    let me = agent(&cfg, root, agent_root)?;

    if !sub {
        usage(&cfg, root, agent_root, me)?;
        relay(&cfg, &payload, me)?;
    }
    mail(root)?;
    // the stub reads config.json again for the relay, after the usage reading: an "at" may have come meanwhile
    if fs::read(&conf).ok().as_ref() != Some(&bytes) {
        return Err(Doubt("2 config changed"));
    }
    Ok(())
}

/// Line 5: one agent only has this folder, and no other name is declared (`check` goes by the folder, `agentOf` by the name).
fn agent<'a>(cfg: &'a Value, root: &str, agent_root: &str) -> Sure<&'a str> {
    let Some(Value::Obj(agents)) = cfg.get("agents") else { return Err(Doubt("2 agents")) };
    let mut here = Vec::new();
    for (i, (name, folder)) in agents.iter().enumerate() {
        let folder = folder.str().filter(|f| !f.is_empty()).ok_or(Doubt("2 agents"))?;
        let again = agents.iter().skip(i + 1).any(|(n, _)| n == name); // written twice: the last is the one
        if !again && resolve(root, folder) == agent_root {
            here.push(name.as_str());
        }
    }
    let [me] = here[..] else { return Err(Doubt("5 folder")) };
    if let Some(said) = std::env::var_os("CLAUDE_COMM_AGENT").filter(|v| !v.is_empty()) {
        // a name JavaScript's `trim` and ours cannot read two ways
        let plain = me.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b));
        if !plain || said.to_str() != Some(me) {
            return Err(Doubt("5 declared"));
        }
        // `agentOf` may ask `whoami` here (a nearer config.json): with a declared name it answers that name or nobody, so
        // the folder's thresholds are the only ones it can act on
    }
    Ok(me)
}

/// Line 6 (usage.mjs `check`): no threshold applies; or this session writes a reading, and each window is under it or told.
fn usage(cfg: &Value, root: &str, agent_root: &str, me: &str) -> Sure<()> {
    let Some(u @ Value::Obj(_)) = cfg.get("usage") else { return Ok(()) };
    // `thresholdsFor`: the agent's own over the project's, window by window
    let own = match u.get("agents") {
        Some(Value::Arr(_)) => return Err(Doubt("6 usage.agents")),
        all => all.and_then(|a| a.get(me)),
    };
    let finite = |v: Option<&Value>| v.and_then(Value::num).filter(|n| n.is_finite());
    let pick = |k: &str| finite(own.and_then(|o| o.get(k))).or_else(|| finite(u.get(k)));
    let windows = [(pick("session"), "five_hour"), (pick("week"), "seven_day")];
    if windows.iter().all(|w| w.0.is_none()) {
        return Ok(());
    }

    // `usagePath`: without either variable Node looks for /run/user/<uid>, left to it
    let var = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty());
    let base = var("CLAUDE_COMM_RUNTIME").or_else(|| var("XDG_RUNTIME_DIR")).ok_or(Doubt("6 runtime"))?;
    let base = base.to_str().filter(|b| b.starts_with('/') && !b.split('/').any(|c| c == "..")).ok_or(Doubt("6 runtime"))?;
    let file = format!("{base}/claude-comm/usage.json");
    // the reading BEFORE the settings, as `check` reads them: the other order can pair an old setting with a newer reading
    let reading = object(&file)?;
    fed(agent_root)?;
    // `read`: no file, or one that is no reading, is silence
    let Some(r) = reading else { return Ok(()) };
    if !matches!(r, Value::Obj(_)) {
        return Err(Doubt("6 reading"));
    }
    if finite(r.get("v")) != Some(1.0) || finite(r.get("at")).is_none() {
        return Ok(());
    }
    for (threshold, w) in windows {
        let (Some(t), Some(x)) = (threshold, r.get(w)) else { continue };
        if !x.truthy() {
            continue;
        }
        // a number only: JavaScript compares "90" and null with a threshold too
        let pct = x.get("pct").and_then(Value::num).ok_or(Doubt("6 pct"))?;
        if pct < t {
            continue;
        }
        // told: the marker `check` creates, exclusively. Its name holds resets_at as JavaScript prints it
        let at = match x.get("resets_at") {
            Some(Value::Num(n)) if plain_integer(n) => n,
            _ => return Err(Doubt("6 resets_at")),
        };
        if me.contains(['/', '\0']) || fs::symlink_metadata(format!("{root}/.comm/usage/.told-{me}-{w}-{at}")).is_err() {
            return Err(Doubt("6 past a threshold"));
        }
    }
    Ok(())
}

/// `feeds`: the session writes a reading of its own. Unfed, `check` says so once a day.
fn fed(agent_root: &str) -> Sure<()> {
    if let Some(local) = object(&format!("{agent_root}/.claude/settings.local.json"))? {
        if !matches!(local, Value::Obj(_)) || local.get("statusLine").is_some() {
            return Err(Doubt("6 settings.local"));
        }
    }
    let settings = object(&format!("{agent_root}/.claude/settings.json"))?.ok_or(Doubt("6 not fed"))?;
    let command = settings.get("statusLine").and_then(|s| s.get("command")).and_then(Value::str);
    if command.is_some_and(ours_status) {
        Ok(())
    } else {
        Err(Doubt("6 not fed"))
    }
}

fn plain_integer(n: &str) -> bool {
    n.len() <= 15 && n.bytes().all(|b| b.is_ascii_digit()) && (n == "0" || !n.starts_with('0'))
}

/// usage.mjs `oursStatus`: /\.claude\/comm-hook\.mjs"? statusline\b/
fn ours_status(command: &str) -> bool {
    const STUB: &str = ".claude/comm-hook.mjs";
    command.match_indices(STUB).any(|(i, _)| {
        let rest = command.get(i + STUB.len()..).unwrap_or("");
        let after = rest.strip_prefix('"').unwrap_or(rest).strip_prefix(" statusline");
        after.is_some_and(|a| !a.bytes().next().is_some_and(|b| b.is_ascii_alphanumeric() || b == b'_'))
    })
}

/// Line 7 (relay-due.mjs `thresholdOf`, `reading`): no "at" for this agent, or its last call is under it. Past it, Node decides.
fn relay(cfg: &Value, payload: &Value, me: &str) -> Sure<()> {
    let r = match cfg.get("relay") {
        Some(Value::Arr(_)) => return Err(Doubt("7 relay")),
        Some(r) => r,
        None => return Ok(()),
    };
    let at = match r.get(me) {
        Some(Value::Arr(_)) => return Err(Doubt("7 relay")),
        Some(own) if own.get("at").is_some() => own.get("at"),
        _ => match r.get("*") {
            Some(Value::Arr(_)) => return Err(Doubt("7 relay")),
            all => all.and_then(|a| a.get("at")),
        },
    };
    let Some(at) = at.and_then(Value::num).filter(|a| a.is_finite() && *a > 0.0) else { return Ok(()) };
    let t = payload.get("transcript_path").and_then(Value::str).filter(|t| !t.is_empty()).ok_or(Doubt("7 no transcript"))?;
    match last_context(t)? {
        None => Ok(()),
        // JavaScript's `ctx < at`, not `ctx >= at`: tokens that sum to no number are not under it
        Some(context) if context < at => Ok(()),
        Some(_) => Err(Doubt("7 past at")),
    }
}

/// relay-due.mjs `lastContext`: the main thread's last call, from a tail that doubles. None: no call in the whole file.
/// A line it would skip because JSON.parse refuses it (half written) hands over here.
fn last_context(path: &str) -> Sure<Option<f64>> {
    const UNREAD: Doubt = Doubt("7 transcript");
    const NEEDLE: &[u8] = b"\"assistant\"";
    let mut file = fs::File::open(path).map_err(|_| UNREAD)?;
    let meta = file.metadata().map_err(|_| UNREAD)?;
    if !meta.is_file() {
        return Err(UNREAD);
    }
    let size = meta.len();
    let mut want: u64 = 1 << 20;
    loop {
        let n = size.min(want);
        if n > TAIL_MAX {
            return Err(Doubt("7 tail too long"));
        }
        let mut tail = vec![0; n as usize];
        file.seek(SeekFrom::Start(size - n)).map_err(|_| UNREAD)?;
        file.read_exact(&mut tail).map_err(|_| UNREAD)?;
        let mut lines = tail.split(|b| *b == b'\n');
        if n < size {
            lines.next(); // the first line of a cut tail is partial
        }
        for line in lines.rev() {
            if !line.windows(NEEDLE.len()).any(|w| w == NEEDLE) {
                continue;
            }
            let r = json::parse(line).ok_or(Doubt("7 unreadable line"))?;
            if r.get("type").and_then(Value::str) != Some("assistant") || r.get("isSidechain").is_some_and(Value::truthy) {
                continue;
            }
            let Some(u) = r.get("message").and_then(|m| m.get("usage")).filter(|u| u.truthy()) else { continue };
            if !matches!(u, Value::Obj(_)) {
                return Err(Doubt("7 usage"));
            }
            let mut sum = 0.0;
            for k in ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"] {
                match u.get(k) {
                    Some(v @ Value::Num(_)) => sum += v.num().ok_or(Doubt("7 usage"))?,
                    Some(v) if v.truthy() => return Err(Doubt("7 usage")), // "200000" + 0 is text in JavaScript
                    _ => {}
                }
            }
            return Ok(Some(sum));
        }
        if n >= size {
            return Ok(None);
        }
        want *= 2;
    }
}

/// Line 3 (STUB, the ring; FINDINGS.md#looked-mark): every waiting `<folder>/<file>.json` is in .comm/wake/looked.
fn mail(root: &str) -> Sure<()> {
    const INBOX: Doubt = Doubt("3 inbox");
    let gone = |e: &std::io::Error| matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory);
    let mut waiting = Vec::new();
    for folder in fs::read_dir(format!("{root}/.comm/inbox")).map_err(|_| INBOX)? {
        let folder = folder.map_err(|_| INBOX)?;
        let files = match fs::read_dir(folder.path()) {
            Ok(files) => files,
            Err(e) if gone(&e) => continue, // a file, or gone since
            Err(_) => return Err(INBOX),
        };
        for file in files {
            let name = file.map_err(|_| INBOX)?.file_name();
            if name.as_encoded_bytes().ends_with(b".json") {
                let folder = folder.file_name().into_string().map_err(|_| INBOX)?;
                waiting.push(format!("{folder}/{}", name.to_str().ok_or(INBOX)?));
            }
        }
    }
    let Some(Value::Arr(looked)) = object(&format!("{root}/.comm/wake/looked"))? else { return Err(Doubt("3 no mark")) };
    let looked: HashSet<&str> = looked.iter().filter_map(Value::str).collect();
    if waiting.iter().all(|n| looked.contains(n.as_str())) {
        Ok(())
    } else {
        Err(Doubt("3 mail not looked at"))
    }
}

/// A JSON file: None when there is none; one that cannot be read, or parsed, is a doubt.
fn object(path: &str) -> Sure<Option<Value>> {
    match fs::read(path) {
        Ok(bytes) => json::parse(&bytes).map(Some).ok_or(Doubt("a file does not parse")),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(Doubt("a file cannot be read")),
    }
}

/// `existsSync`, except that an error other than "not there" is a doubt.
fn present(path: &str) -> Sure<bool> {
    match fs::metadata(path) {
        Ok(_) => Ok(true),
        Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => Ok(false),
        Err(_) => Err(Doubt("id: cannot look")),
    }
}

/// Node's `path.resolve(base, p)`, `base` absolute.
fn resolve(base: &str, p: &str) -> String {
    let joined = if p.starts_with('/') { p.to_string() } else { format!("{base}/{p}") };
    let mut out: Vec<&str> = Vec::new();
    for part in joined.split('/') {
        match part {
            "" | "." => {}
            ".." => drop(out.pop()),
            part => out.push(part),
        }
    }
    format!("/{}", out.join("/"))
}

fn parent(path: &str) -> &str {
    match path.rfind('/') {
        Some(0) | None => "/",
        Some(i) => path.get(..i).unwrap_or("/"),
    }
}
