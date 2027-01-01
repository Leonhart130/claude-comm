//! The programs the hooks start: a tool of ours that is still in Node, and `git`. And a function call that keeps the time
//! limit the process it replaces had.

use crate::procs::{self, Limits};
use crate::text::Js;
use crate::files;
use std::ffi::OsStr;
use std::os::unix::ffi::OsStrExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::mpsc;
use std::time::Duration;

/// HOW A TOOL OF OURS IS STARTED, in this one place: P4 and P5 (wake, relay) and P3 (team) change this and nothing else.
pub fn tool(script: &[u16], args: &[&[u16]]) -> Command {
    let mut c = Command::new("node");
    c.arg(files::os(script));
    c.args(args.iter().map(|a| files::os(a)));
    c
}

/// `spawnSync(node, [script, ...args], { timeout, stdio: "ignore" }).status === 0`
pub fn quiet(script: &[u16], args: &[&[u16]], limit: Duration) -> bool {
    procs::spawn_sync(tool(script, args), Limits::ignored(limit)).status == Some(0)
}

/// `spawn(node, [script, ...args], { detached: true, stdio: "ignore" }).unref()`: it outlives the hook, in its own session.
pub fn detached(script: &[u16], args: &[&[u16]]) {
    let c = tool(script, args);
    let words: Vec<&OsStr> = c.get_args().collect();
    procs::detach(c.get_program(), &words);
}

/// This program's file as it is now: once an install has replaced it while it runs, `current_exe` says "<path> (deleted)"
/// and nothing starts from that. The new one at the path is meant then, as Node read its script again.
pub fn program() -> PathBuf {
    let Ok(exe) = std::env::current_exe() else { return "toolbox".into() };
    match exe.as_os_str().as_bytes().strip_suffix(b" (deleted)") {
        Some(there) if !exe.exists() => PathBuf::from(OsStr::from_bytes(there)),
        _ => exe,
    }
}

/// This program, run as another of its tools: what a tool of ours that started another one of ours starts now.
pub fn own(tool: &str) -> Command {
    let mut c = Command::new(program());
    c.arg(tool);
    c
}

/// What a command that was waited for gave: `spawnSync`'s `status`, `error` and `stdout`.
pub struct Ran {
    pub status: Option<i32>,
    /// `error.message`
    pub error: Option<String>,
    pub stdout: Vec<u8>,
}

/// `spawnSync(program, args, { cwd, encoding, timeout })`: its output is read while it runs, and it is never left behind.
fn run(mut c: Command, program: &str, cwd: &[u16], limit: Duration) -> Ran {
    c.current_dir(files::os(cwd));
    let done = procs::spawn_sync(c, Limits::read(limit));
    let error = done.error.map(|code| format!("spawnSync {program} {code}"));
    Ran { status: done.status.filter(|_| error.is_none()), error, stdout: done.stdout }
}

/// `spawnSync("git", args, { cwd, timeout })`
pub fn git(args: &[&str], cwd: &[u16], limit: Duration) -> Ran {
    let mut c = Command::new("git");
    c.args(args);
    run(c, "git", cwd, limit)
}

/// A tool of ours whose answer is read: `spawnSync(node, [script, ...args], { cwd, encoding, timeout })`, its stdout when it
/// ended well.
pub fn answer(script: &[u16], args: &[&[u16]], cwd: &[u16], limit: Duration) -> Option<Js> {
    let r = run(tool(script, args), "node", cwd, limit);
    (r.status == Some(0)).then(|| crate::text::from_bytes(&r.stdout))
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
