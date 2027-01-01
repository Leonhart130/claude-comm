//! `spawnSync`, as boot calls it: a limit, the signal sent past it, the pipes read while the program runs, and what Node
//! says when one of these happens.

use crate::text::Js;
use crate::files;
use std::io::{ErrorKind, Read};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

#[derive(Clone, Copy, PartialEq)]
pub enum Kill {
    Term,
    Kill,
}

pub struct Opts {
    pub limit: Duration,
    pub kill: Kill,
    pub max: usize,
    pub stderr: bool,
}

/// `maxBuffer` when none is given.
pub const MAX: usize = 1 << 20;

pub fn limit(ms: u64) -> Opts {
    Opts { limit: Duration::from_millis(ms), kill: Kill::Term, max: MAX, stderr: true }
}

#[derive(Default)]
pub struct Ran {
    /// the exit code of a program that ended by itself
    pub status: Option<i32>,
    /// the signal that ended it
    pub signal: Option<i32>,
    /// `error.code`
    pub error: Option<&'static str>,
    pub out: Vec<u8>,
    pub err: Vec<u8>,
}

impl Ran {
    pub fn timed_out(&self) -> bool {
        self.error == Some("ETIMEDOUT")
    }
    pub fn stdout(&self) -> Js {
        crate::text::from_bytes(&self.out)
    }
    pub fn stderr(&self) -> Js {
        crate::text::from_bytes(&self.err)
    }
}

fn reader(mut pipe: impl Read + Send + 'static, which: usize, to: mpsc::Sender<(usize, Vec<u8>)>) {
    let read = move || {
        let mut buf = vec![0u8; 1 << 16];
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
    // a thread the machine refuses leaves its pipe unread: the limit ends the call
    let _ = std::thread::Builder::new().spawn(read);
}

fn signal_of(status: ExitStatus) -> Option<i32> {
    use std::os::unix::process::ExitStatusExt;
    status.signal()
}

fn send(child: &mut Child, how: Kill) {
    match how {
        Kill::Term => {
            crate::procs::terminate(child.id());
        }
        Kill::Kill => {
            let _ = child.kill();
        }
    }
}

/// Wait until `until`, then without end: `spawnSync` returns when the program has ended, whatever the signal did.
fn wait(child: &mut Child, until: Instant) -> Result<ExitStatus, bool> {
    let mut step = Duration::from_micros(200);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) if Instant::now() < until => {}
            Ok(None) => return Err(true),
            Err(_) => return Err(false),
        }
        std::thread::sleep(step);
        step = (step * 2).min(Duration::from_millis(5));
    }
}

/// The name of a signal a program died of.
pub fn signal_name(n: i32) -> &'static str {
    usize::try_from(n - 1).ok().and_then(|i| super::watchdog::NAMES.get(i)).copied().unwrap_or("?")
}

pub fn run(mut c: Command, how: Opts) -> Ran {
    let mut ran = Ran::default();
    c.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(if how.stderr { Stdio::piped() } else { Stdio::null() });
    let mut child = match c.spawn() {
        Ok(child) => child,
        Err(e) => {
            ran.error = Some(e.raw_os_error().map_or("UNKNOWN", files::code_of));
            return ran;
        }
    };
    let until = Instant::now() + how.limit;
    let (to, from) = mpsc::channel();
    if let Some(pipe) = child.stdout.take() {
        reader(pipe, 0, to.clone());
    }
    if let Some(pipe) = child.stderr.take() {
        reader(pipe, 1, to.clone());
    }
    drop(to);
    // until the pipes close: a process the program left behind can hold them
    loop {
        match from.recv_timeout(until.saturating_duration_since(Instant::now())) {
            Ok((which, chunk)) => {
                let into = if which == 0 { &mut ran.out } else { &mut ran.err };
                into.extend(chunk);
                if into.len() > how.max {
                    ran.error = Some("ENOBUFS");
                    break;
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                ran.error = Some("ETIMEDOUT");
                break;
            }
        }
    }
    let mut ended = None;
    if ran.error.is_none() {
        match wait(&mut child, until) {
            Ok(status) => ended = Some(status),
            Err(_) => ran.error = Some("ETIMEDOUT"),
        }
    }
    if ran.error.is_some() && ended.is_none() {
        // one that ended while its pipes were held is not signalled: its pid is not ours any more
        if let Ok(Some(status)) = child.try_wait() {
            ended = Some(status);
        } else {
            send(&mut child, how.kill);
            ended = child.wait().ok();
        }
    }
    if let Some(status) = ended {
        ran.signal = signal_of(status);
        ran.status = status.code();
    }
    ran
}

/// A tool of ours still in Node, started as `ours.rs` says, in `cwd` when one is given.
pub fn tool(script: &[u16], args: &[&[u16]], cwd: Option<&[u16]>) -> Command {
    let mut c = crate::ours::tool(script, args);
    if let Some(cwd) = cwd {
        c.current_dir(files::os(cwd));
    }
    c
}
