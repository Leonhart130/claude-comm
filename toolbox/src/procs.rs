//! /proc: what is alive. Processes come and go while it is read: every miss is just nothing.

use crate::files;
use crate::text::{self, Js};
use std::fs;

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
