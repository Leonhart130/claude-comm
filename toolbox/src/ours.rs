//! The programs the hooks start: a tool of ours that is still in Node, and `git`. And a function call that keeps the time
//! limit the process it replaces had.

use crate::{files, procs};
use std::io::{ErrorKind, Read};
use std::os::unix::process::CommandExt;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

/// HOW A TOOL OF OURS IS STARTED, in this one place: P4 and P5 (wake, relay) and P3 (team) change this and nothing else.
fn tool(script: &[u16], args: &[&[u16]]) -> Command {
    let mut c = Command::new("node");
    c.arg(files::os(script));
    c.args(args.iter().map(|a| files::os(a)));
    c
}

/// Wait for a child until `until`; past it, TERM and wait for it to end, as `spawnSync` does with its `timeout`. Its
/// status, when it could be had, and whether the limit passed.
fn wait_until(child: &mut Child, until: Instant) -> (Option<std::process::ExitStatus>, bool) {
    let mut step = Duration::from_micros(200);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return (Some(status), false),
            Ok(None) if Instant::now() < until => {
                std::thread::sleep(step);
                step = (step * 2).min(Duration::from_millis(5));
            }
            _ => {
                procs::terminate(child.id());
                return (child.wait().ok(), true);
            }
        }
    }
}

/// `spawnSync(node, [script, ...args], { timeout, stdio: "ignore" }).status === 0`: a tool that ends well when asked to
/// ended well, limit or not.
pub fn quiet(script: &[u16], args: &[&[u16]], limit: Duration) -> bool {
    let mut c = tool(script, args);
    c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    let Ok(mut child) = c.spawn() else { return false };
    wait_until(&mut child, Instant::now() + limit).0.is_some_and(|s| s.success())
}

/// `spawn(node, [script, ...args], { detached: true, stdio: "ignore" }).unref()`: it outlives the hook, in a session of
/// its own, through `setsid` (the pid is the same). Where that is not there: its own process group.
pub fn detached(script: &[u16], args: &[&[u16]]) {
    let node = tool(script, args);
    let mut apart = Command::new("setsid");
    apart.arg(node.get_program()).args(node.get_args()).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    if apart.spawn().is_err() {
        let mut grouped = tool(script, args);
        let _ = grouped.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).process_group(0).spawn();
    }
}

/// What a command that was waited for gave: `spawnSync`'s `status`, `error` and `stdout`.
pub struct Ran {
    pub status: Option<i32>,
    /// `error.message`
    pub error: Option<String>,
    pub stdout: Vec<u8>,
}

/// `maxBuffer` when none is given.
const MAX_BUFFER: usize = 1 << 20;

/// `spawnSync(program, args, { cwd, encoding, timeout })`: its output is read while it runs, and it is never left behind.
fn run(mut c: Command, program: &str, cwd: &[u16], limit: Duration) -> Ran {
    let failed = |code: &str| Some(format!("spawnSync {program} {code}"));
    c.current_dir(files::os(cwd)).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    let mut child = match c.spawn() {
        Ok(child) => child,
        Err(e) => return Ran { status: None, error: failed(e.raw_os_error().map_or("UNKNOWN", files::code_of)), stdout: Vec::new() },
    };
    let until = Instant::now() + limit;
    let (to, from) = mpsc::channel::<Vec<u8>>();
    if let Some(mut pipe) = child.stdout.take() {
        std::thread::spawn(move || {
            let mut buf = [0u8; 1 << 16];
            loop {
                match pipe.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        if to.send(buf.get(..n).unwrap_or_default().to_vec()).is_err() {
                            break;
                        }
                    }
                    Err(e) if e.kind() == ErrorKind::Interrupted => {}
                    Err(_) => break,
                }
            }
        });
    }
    let mut stdout = Vec::new();
    let mut error = None;
    // until the pipe closes: a process the command left behind can hold it
    loop {
        match from.recv_timeout(until.saturating_duration_since(Instant::now())) {
            Ok(chunk) => {
                stdout.extend(chunk);
                if stdout.len() > MAX_BUFFER {
                    error = failed("ENOBUFS");
                    break;
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                error = failed("ETIMEDOUT");
                break;
            }
        }
    }
    if error.is_some() {
        procs::terminate(child.id());
    }
    let (status, late) = wait_until(&mut child, until);
    if late && error.is_none() {
        error = failed("ETIMEDOUT");
    }
    Ran { status: status.and_then(|s| s.code()).filter(|_| error.is_none()), error, stdout }
}

/// `spawnSync("git", args, { cwd, timeout })`
pub fn git(args: &[&str], cwd: &[u16], limit: Duration) -> Ran {
    let mut c = Command::new("git");
    c.args(args);
    run(c, "git", cwd, limit)
}

/// A call that was a process with a time limit: on its own thread, waited for that long. None: no answer in time, and the
/// hook goes on as Node did once it had killed the child (the thread ends with the process).
pub fn limited<T: Send + 'static>(limit: Duration, call: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    let (to, from) = mpsc::channel();
    std::thread::Builder::new().spawn(move || {
        let _ = to.send(call());
    }).ok()?;
    from.recv_timeout(limit).ok()
}
