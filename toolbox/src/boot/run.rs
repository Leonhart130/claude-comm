//! `spawnSync` as boot calls it: the options of each call in Node's words, run by `procs::spawn_sync`.

use crate::files;
use crate::procs::{self, Limits};
use crate::text::Js;
use std::process::Command;
use std::time::Duration;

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
    /// the signal that ended it, by its name
    pub signal: Option<&'static str>,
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

pub fn run(c: Command, how: Opts) -> Ran {
    let limits = Limits { time: how.limit, kill: how.kill == Kill::Kill, read: true, max: how.max, errs: how.stderr };
    let done = procs::spawn_sync(c, limits);
    Ran { status: done.status, signal: done.signal, error: done.error, out: done.stdout, err: done.stderr }
}

/// A tool of ours still in Node, started as `ours.rs` says, in `cwd` when one is given.
pub fn tool(script: &[u16], args: &[&[u16]], cwd: Option<&[u16]>) -> Command {
    let mut c = crate::ours::tool(script, args);
    if let Some(cwd) = cwd {
        c.current_dir(files::os(cwd));
    }
    c
}
