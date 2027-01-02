//! /proc: what is alive. Processes come and go while it is read: every miss is just nothing. And the programs we start,
//! as node:child_process starts them: waited for with a limit (`spawn_sync`), or left to live on their own (`detach`).

use crate::files;
use crate::names::AGENT_VAR;
use crate::text::{self, Js};
use crate::time;
use std::ffi::OsStr;
use std::fs;
use std::io::{ErrorKind, Read};
use std::os::unix::fs::MetadataExt;
use std::os::unix::process::{CommandExt, ExitStatusExt};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

/// What a host reads of a process it takes for a session of its own.
#[derive(Debug)]
pub struct Proc {
    pub pid: String,
    pub line: String,
    pub cwd: Js,
    /// each process's OWN declaration; empty when it is not ours to read
    pub env: Vec<Js>,
}

/// The walk every host of processes makes: those whose command line `named` takes and whose folder can be read.
pub fn matching(named: impl Fn(&str) -> bool) -> Vec<Proc> {
    let read = |pid: String| {
        let line = cmdline(&pid).filter(|l| named(l))?;
        let cwd = cwd(&pid)?;
        let env = environ(&pid).unwrap_or_default();
        Some(Proc { pid, line, cwd, env })
    };
    pids().into_iter().filter_map(read).collect()
}

/// The agent an environment declares, trimmed; None for none.
pub fn declared(env: &[Js]) -> Option<Js> {
    let key = text::j(&format!("{AGENT_VAR}="));
    env.iter().find_map(|e| e.strip_prefix(key.as_slice())).map(|v| text::trim(v).to_vec()).filter(|d| !d.is_empty())
}

/// When a process started, in ms.
pub fn started(pid: &str) -> Option<f64> {
    fs::metadata(format!("/proc/{pid}")).ok().map(|m| time::date_of_mtime(time::mtime_ms(m.mtime(), m.mtime_nsec())))
}

/// Every pid, as `readdirSync("/proc")` lists them: as text, in byte order.
pub fn pids() -> Vec<String> {
    let Ok(dir) = fs::read_dir("/proc") else { return Vec::new() };
    let mut out: Vec<String> = dir
        .filter_map(|e| e.ok()?.file_name().into_string().ok())
        .filter(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
        .collect();
    out.sort();
    out
}

pub fn cmdline(pid: &str) -> Option<String> {
    let b = fs::read(format!("/proc/{pid}/cmdline")).ok()?;
    Some(String::from_utf8_lossy(&b).into_owned())
}

pub fn cwd(pid: &str) -> Option<Js> {
    fs::read_link(format!("/proc/{pid}/cwd")).ok().map(|p| files::name(p.as_os_str()))
}

/// The environment, split at the NULs (an empty one gives one empty text, as JavaScript's split does); None: not ours to read.
pub fn environ(pid: &str) -> Option<Vec<Js>> {
    let b = fs::read(format!("/proc/{pid}/environ")).ok()?;
    Some(text::split(&text::from_bytes(&b), '\0').map(<[u16]>::to_vec).collect())
}

/// The start time in ticks, field 22 of stat, as text.
pub fn start_tick(pid: &str) -> Option<String> {
    let b = fs::read(format!("/proc/{pid}/stat")).ok()?;
    let s = String::from_utf8_lossy(&b);
    let from = s.rfind(") ").map_or(1, |i| i + 2);
    s.get(from..)?.split(' ').nth(19).map(str::to_string)
}

/// `env`'s value of `key`, "" when it is not there.
pub fn var<'a>(env: &'a [Js], key: &str) -> &'a [u16] {
    let lead = text::j(&format!("{key}="));
    env.iter().find_map(|e| e.strip_prefix(lead.as_slice())).unwrap_or_default()
}

// ── the programs we start ───────────────────────────────────────────────────────────────────────────────────────────

/// `maxBuffer` of `spawnSync` when none is given.
const MAX_BUFFER: usize = 1 << 20;
/// What a program past its limit has after TERM, and the shell that sends it.
const GRACE: Duration = Duration::from_secs(2);

/// `process.kill(pid, "SIGTERM")`, `-pgid` for a group: std sends only KILL, and only to a child, so the shell's builtin does.
/// `-s TERM`: this machine's `/bin/sh` refuses `kill -TERM -- pid` ("Illegal number"). True: it says the signal was sent.
/// 0, 1 and -1 are refused: `kill -s TERM -- -1` is every program of the user's.
pub fn terminate(pid: impl Into<i64>) -> bool {
    let pid: i64 = pid.into();
    if (-1..=1).contains(&pid) {
        return false;
    }
    let mut c = Command::new("/bin/sh");
    c.args(["-c", "kill -s TERM -- \"$1\"", "sh", &pid.to_string()]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    let Ok(mut shell) = c.spawn() else { return false };
    let status = exit_by(&mut shell, Instant::now() + GRACE);
    if status.is_none() {
        let _ = shell.kill();
        let _ = shell.wait();
    }
    status.is_some_and(|s| s.success())
}

/// What `spawnSync` gave: `status`, `signal`, `error.code` and both streams.
#[derive(Debug, Default)]
pub struct Done {
    pub status: Option<i32>,
    pub signal: Option<&'static str>,
    pub error: Option<&'static str>,
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
}

#[derive(Debug, Clone, Copy)]
pub struct Limits {
    pub time: Duration,
    /// `killSignal: "SIGKILL"`, else TERM
    pub kill: bool,
    /// its stdout and stderr are read; else `stdio: "ignore"`
    pub read: bool,
    // ── P7c (boot) ──
    /// `maxBuffer`, both streams counted together
    pub max: usize,
    /// stderr is read too; false: `stdio: ["ignore", "pipe", "ignore"]` (only with `read`)
    pub errs: bool,
}

impl Limits {
    pub fn read(time: Duration) -> Limits {
        Limits { time, kill: false, read: true, max: MAX_BUFFER, errs: true }
    }
    pub fn ignored(time: Duration) -> Limits {
        Limits { time, kill: false, read: false, max: MAX_BUFFER, errs: true }
    }
}

fn signal_name(n: i32) -> &'static str {
    match n {
        1 => "SIGHUP",
        2 => "SIGINT",
        3 => "SIGQUIT",
        4 => "SIGILL",
        6 => "SIGABRT",
        7 => "SIGBUS",
        8 => "SIGFPE",
        9 => "SIGKILL",
        10 => "SIGUSR1",
        11 => "SIGSEGV",
        12 => "SIGUSR2",
        13 => "SIGPIPE",
        14 => "SIGALRM",
        15 => "SIGTERM",
        26 => "SIGVTALRM",
        27 => "SIGPROF",
        // P7c: the rest of what Node names; boot's gate row says the signal that ended its watchdog
        5 => "SIGTRAP",
        16 => "SIGSTKFLT",
        17 => "SIGCHLD",
        18 => "SIGCONT",
        19 => "SIGSTOP",
        20 => "SIGTSTP",
        21 => "SIGTTIN",
        22 => "SIGTTOU",
        23 => "SIGURG",
        24 => "SIGXCPU",
        25 => "SIGXFSZ",
        28 => "SIGWINCH",
        29 => "SIGIO",
        30 => "SIGPWR",
        _ => "SIGSYS",
    }
}

/// The exit of a child, waited for until `until`. None: still running then. One seen up to 5 ms past it counts as in time.
fn exit_by(child: &mut Child, until: Instant) -> Option<ExitStatus> {
    let mut step = Duration::from_micros(200);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Some(status),
            Ok(None) if Instant::now() < until => {
                std::thread::sleep(step);
                step = (step * 2).min(Duration::from_millis(5));
            }
            _ => return None,
        }
    }
}

/// False: no thread could be made for it (`thread::spawn` panics then, and a hook would end in silence).
fn reader(mut pipe: impl Read + Send + 'static, which: usize, to: mpsc::Sender<(usize, Vec<u8>)>) -> bool {
    let read = move || {
        let mut buf = [0u8; 1 << 16];
        loop {
            match pipe.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if to.send((which, buf.get(..n).unwrap_or_default().to_vec())).is_err() {
                        break;
                    }
                }
                Err(e) if e.kind() == ErrorKind::Interrupted => {}
                Err(_) => break,
            }
        }
    };
    std::thread::Builder::new().spawn(read).is_ok()
}

/// `spawnSync(program, args, { timeout, killSignal, stdio })`: the streams are read while it runs, a process it left behind
/// that holds them is waited for until the limit, and it is never left behind itself: past the limit the signal, then the wait.
/// NAMED difference: Node waits without a limit for a program that ignores TERM; here it has 2 s, then it is killed.
pub fn spawn_sync(mut c: Command, limits: Limits) -> Done {
    let failed = |code: &'static str| Done { error: Some(code), ..Done::default() };
    c.stdin(Stdio::null());
    if limits.read {
        c.stdout(Stdio::piped()).stderr(if limits.errs { Stdio::piped() } else { Stdio::null() });
    } else {
        c.stdout(Stdio::null()).stderr(Stdio::null());
    }
    let mut child = match c.spawn() {
        Ok(child) => child,
        Err(e) => return failed(e.raw_os_error().map_or("UNKNOWN", files::code_of)),
    };
    let until = Instant::now() + limits.time;
    let (to, from) = mpsc::channel();
    let mut readable = child.stdout.take().is_none_or(|pipe| reader(pipe, 0, to.clone()));
    readable &= child.stderr.take().is_none_or(|pipe| reader(pipe, 1, to.clone()));
    drop(to);
    if !readable {
        let _ = child.kill();
        let _ = child.wait();
        return failed("EAGAIN");
    }
    let mut done = Done::default();
    // until both pipes close: a process the command left behind can hold them
    loop {
        match from.recv_timeout(until.saturating_duration_since(Instant::now())) {
            Ok((which, chunk)) => {
                let into = if which == 0 { &mut done.stdout } else { &mut done.stderr };
                into.extend(chunk);
                // `maxBuffer` counts both streams together
                if done.stdout.len() + done.stderr.len() > limits.max {
                    done.error = Some("ENOBUFS");
                    break;
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                done.error = Some("ETIMEDOUT");
                break;
            }
        }
    }
    drop(from);
    let mut status = if done.error == Some("ENOBUFS") { None } else { exit_by(&mut child, until) };
    if status.is_none() {
        done.error = done.error.or(Some("ETIMEDOUT"));
        if !limits.kill && terminate(child.id()) {
            status = exit_by(&mut child, Instant::now() + GRACE);
        }
        if status.is_none() {
            let _ = child.kill();
            status = child.wait().ok();
        }
    }
    done.status = status.and_then(|s| s.code());
    done.signal = status.and_then(|s| s.signal()).map(signal_name);
    done
}

/// `spawn(program, args, { detached: true, stdio: "ignore" }).unref()`: in a session of its own, by `setsid` (the pid stays
/// the same), which it outlives its caller with; where `setsid` is not, in a process group of its own. It says NOTHING of
/// whether the program started: `setsid` starts and then exits 127 on one that is not there.
/// The shell closes the caller's low descriptors before exec (a lock or a pipe can otherwise live for hours).
/// Named difference from Node: dash accepts only single-digit redirections. Inheritable fds >= 10 can remain open.
pub fn detach(program: &OsStr, args: &[&OsStr]) {
    let launch = |c: &mut Command| {
        c.args(["-c", r#"exec "$@" 3>&- 4>&- 5>&- 6>&- 7>&- 8>&- 9>&-"#, "sh"]).arg(program).args(args);
        c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        c.spawn().is_ok()
    };
    if !launch(Command::new("setsid").arg("/bin/sh")) {
        launch(Command::new("/bin/sh").process_group(0));
    }
}
