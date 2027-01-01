//! `toolbox boot-watchdog <suite file> <silence ms> [tag]`: the gate's watchdog (boot.mjs holds it as a `node -e` text).
//!
//! It runs the suite, passes its output on, and ends it when it has said nothing for the limit. THE SUITE NEVER OUTLIVES
//! IT: it is started under `setpriv --pdeathsig KILL`, so the kernel kills it when this program ends by any means - a
//! TERM, a KILL, a crash. That is the text's TERM handler, with no signal handled here.

use crate::text::{self, Js};
use crate::procs::terminate;
use crate::{files, json};
use std::io::{Read, Write};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

pub const NAMES: [&str; 31] = [
    "SIGHUP", "SIGINT", "SIGQUIT", "SIGILL", "SIGTRAP", "SIGABRT", "SIGBUS", "SIGFPE", "SIGKILL", "SIGUSR1", "SIGSEGV", "SIGUSR2", "SIGPIPE", "SIGALRM", "SIGTERM",
    "SIGSTKFLT", "SIGCHLD", "SIGCONT", "SIGSTOP", "SIGTSTP", "SIGTTIN", "SIGTTOU", "SIGURG", "SIGXCPU", "SIGXFSZ", "SIGVTALRM", "SIGPROF", "SIGWINCH", "SIGIO",
    "SIGPWR", "SIGSYS",
];

fn say(to: &mut dyn Write, bytes: &[u8]) {
    let _ = to.write_all(bytes).and_then(|()| to.flush());
}

fn pass(mut from: impl Read + Send + 'static, err: bool, started: Instant, last: Arc<AtomicU64>) -> Option<std::thread::JoinHandle<()>> {
    let run = move || {
        let mut buf = vec![0u8; 1 << 16];
        loop {
            match from.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    last.store(started.elapsed().as_millis() as u64, Ordering::SeqCst);
                    let chunk = buf.get(..n).unwrap_or_default();
                    if err {
                        say(&mut std::io::stderr(), chunk);
                    } else {
                        say(&mut std::io::stdout(), chunk);
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
                Err(_) => break,
            }
        }
    };
    std::thread::Builder::new().spawn(run).ok()
}

fn suite(file: &[u16]) -> std::io::Result<Child> {
    let piped = |mut c: Command| {
        c.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()
    };
    let mut held = Command::new("setpriv");
    held.args(["--pdeathsig", "KILL", "node"]).arg(files::os(file));
    match piped(held) {
        // no setpriv on this machine: the suite is then left running if this program is killed
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let mut plain = Command::new("node");
            plain.arg(files::os(file));
            piped(plain)
        }
        other => other,
    }
}

/// `x === null ? 1 : x` and the signal's name; a signal Node cannot name reaches it as an exit 0.
fn ended(status: ExitStatus) -> (i32, Option<&'static str>) {
    use std::os::unix::process::ExitStatusExt;
    match status.signal() {
        None => (status.code().unwrap_or(1), None),
        Some(n) => match usize::try_from(n - 1).ok().and_then(|i| NAMES.get(i)) {
            Some(name) => (1, Some(name)),
            None => (0, None),
        },
    }
}

/// Never returns by the caller's own road: its exit code is the suite's.
pub fn run(args: &[Js]) -> i32 {
    let file = args.first().filter(|f| !f.is_empty());
    let ms = args.get(1);
    let mark = match args.get(2).filter(|t| !t.is_empty()) {
        Some(tag) => cat!["GATE-WATCHDOG ", tag, " "],
        None => text::j("GATE-WATCHDOG "),
    };
    // /^[1-9][0-9]*$/
    let whole = ms.is_some_and(|m| m.first().is_some_and(|&c| (0x31..=0x39).contains(&c)) && m.iter().all(|&c| (0x30..=0x39).contains(&c)));
    let (Some(file), true) = (file, whole) else {
        let got = join_quoted(args);
        say(&mut std::io::stderr(), text::lossy(&cat![&mark, "usage: <suite file> <silence ms, a whole number> [its tag] - got ", got, "\n"]).as_bytes());
        return 2;
    };
    let limit = text::to_number(ms.map(Vec::as_slice).unwrap_or_default());
    let mut child = match suite(file) {
        Ok(c) => c,
        Err(e) => {
            say(&mut std::io::stderr(), format!("Error: the suite could not be started: {e}\n").as_bytes());
            return 1;
        }
    };
    let started = Instant::now();
    let last = Arc::new(AtomicU64::new(0));
    let mut readers = Vec::new();
    if let Some(p) = child.stdout.take() {
        readers.extend(pass(p, false, started, last.clone()));
    }
    if let Some(p) = child.stderr.take() {
        readers.extend(pass(p, true, started, last.clone()));
    }
    let mut silent = 0u64;
    let mut killed_at: Option<Instant> = None;
    let mut tick = Instant::now() + Duration::from_secs(1);
    let (code, signal) = loop {
        match child.try_wait() {
            Ok(Some(status)) => break ended(status),
            Ok(None) => {}
            Err(_) => break (1, None),
        }
        let now = Instant::now();
        if now >= tick {
            tick += Duration::from_secs(1);
            let q = (started.elapsed().as_millis() as u64).saturating_sub(last.load(Ordering::SeqCst));
            if silent == 0 && q as f64 > limit {
                silent = q;
                terminate(child.id());
                killed_at = Some(now);
            }
        }
        if killed_at.is_some_and(|at| now.duration_since(at) >= Duration::from_secs(5)) {
            let _ = child.kill();
            killed_at = None;
        }
        std::thread::sleep(Duration::from_millis(20));
    };
    if let (Some(signal), 0) = (signal, silent) {
        say(&mut std::io::stdout(), text::lossy(&cat!["\n", &mark, "suite killed by ", signal, "\n"]).as_bytes());
    }
    // the pipes may be held by a process the suite left: 3 s, then done
    let until = Instant::now() + Duration::from_secs(3);
    while readers.iter().any(|r| !r.is_finished()) && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(5));
    }
    if silent > 0 {
        let secs = text::round(silent as f64 / 1000.0);
        say(&mut std::io::stdout(), text::lossy(&cat!["\n", &mark, "silent ", secs, " s\n"]).as_bytes());
        return 124;
    }
    code
}

/// `JSON.stringify(args)`
fn join_quoted(args: &[Js]) -> Js {
    json::stringify(&json::Value::Arr(json::Arr(args.iter().map(|a| json::Value::Str(a.clone())).collect())), 0).unwrap_or_default()
}
