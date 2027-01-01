//! /proc: what is alive. Processes come and go while it is read: every miss is just nothing.

use crate::files;
use crate::names::AGENT_VAR;
use crate::text::{self, Js};
use crate::time;
use std::fs;
use std::os::unix::fs::MetadataExt;
use std::process::{Command, Stdio};

/// `process.kill(pid, "SIGTERM")`: std sends SIGKILL alone, so a shell's own `kill` is asked (`-s`: dash takes `--` only
/// after it).
pub fn terminate(pid: u32) {
    let quiet = (Stdio::null(), Stdio::null(), Stdio::null());
    let _ = Command::new("/bin/sh").args(["-c", "kill -s TERM -- \"$1\"", "sh", &pid.to_string()]).stdin(quiet.0).stdout(quiet.1).stderr(quiet.2).status();
}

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
