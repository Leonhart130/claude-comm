//! The toolbox in Rust. `bin/*.mjs` is the specification until the switch: test/port-agree.mjs plays both.
//! No `unwrap`, no index, no slice that can fail outside tests: a panic aborts, and a hook must never break a session.

#![forbid(unsafe_code)]

#[macro_use]
pub mod text;
#[macro_use]
pub mod names;
pub mod host;
pub mod config;
pub mod js;
pub mod files;
pub mod guard;
pub mod json;
pub mod live;
pub mod mail;
pub mod paths;
pub mod procs;
pub mod regex;
pub mod registry;
pub mod rules;
pub mod team;
pub mod v8sort;
pub mod time;

pub mod comm;
pub mod who;
mod ours;
pub mod hook;
mod start;
pub mod relay_due;
pub mod usage;

/// The judge's way into what no command line reaches. Never in a released build.
#[cfg(feature = "standin-host")]
pub mod probe;

#[cfg(test)]
mod tests;

use std::fs::File;
use std::io::{ErrorKind, Write};
use std::os::fd::AsFd;
use std::time::{Duration, Instant};
use text::Js;

/// What a JavaScript `Error` is to the bus: its message, and the `code` that decides in places.
#[derive(Debug, Clone)]
pub struct Fail {
    pub msg: Js,
    pub code: Option<String>,
}

impl Fail {
    pub fn new(msg: Js) -> Fail {
        Fail { msg, code: None }
    }
    pub fn said(msg: &str) -> Fail {
        Fail::new(text::j(msg))
    }
    pub fn coded(msg: Js, code: &str) -> Fail {
        Fail { msg, code: Some(code.to_string()) }
    }
}

/// What the command says, kept until it ends: a hook that fails says nothing.
#[derive(Default)]
pub struct Out {
    said: Vec<u8>,
    complained: Vec<u8>,
    done: Option<&'static str>,
}

impl Out {
    /// `process.stdout.write`
    pub fn write(&mut self, s: &[u16]) {
        self.said.extend_from_slice(text::lossy(s).as_bytes());
    }
    /// `console.log`
    pub fn line(&mut self, s: &[u16]) {
        self.write(s);
        self.said.push(b'\n');
    }
    /// `console.error`
    pub fn error(&mut self, s: &[u16]) {
        self.complained.extend_from_slice(text::lossy(s).as_bytes());
        self.complained.push(b'\n');
    }
    /// The work asked for is done: an answer cut after this says so, or its caller asks again.
    pub fn done(&mut self, what: &'static str) {
        self.done = Some(what);
    }
    /// What was said so far, written now, where Node writes before it moves a file. What is not taken at once stays, for
    /// `flush` to wait on.
    pub fn now(&mut self) {
        let taken = send_to(std::io::stdout(), &self.said, Duration::ZERO).map_or_else(|written| written, |()| self.said.len());
        self.said = self.said.get(taken..).unwrap_or_default().to_vec();
    }
    /// A reader that went away is not an error, as for `console`. One that says "not now" (a descriptor another program
    /// left non-blocking) is waited for, `PATIENCE` since the last byte it took: false when it ran out, said on stderr,
    /// which then gets one try and no wait.
    pub fn flush(&mut self) -> bool {
        let mut patience = PATIENCE;
        let mut whole = true;
        if let Err(written) = send_to(std::io::stdout(), &self.said, patience) {
            whole = false;
            patience = Duration::ZERO;
            let done = self.done.map(|d| format!("; {d}")).unwrap_or_default();
            let cut = format!("toolbox: no byte of this answer was taken for {} s: {written} of its {} bytes were written, the rest is lost{done}", PATIENCE.as_secs(), self.said.len());
            self.error(&text::j(&cut));
        }
        whole &= send_to(std::io::stderr(), &self.complained, patience).is_ok();
        self.said.clear();
        self.complained.clear();
        whole
    }
}

/// How long a reader that says "not now" may take nothing: a hook whose reader never comes must end, well before its
/// host's own limit. A reader that keeps taking is served to the end, as Node does.
pub const PATIENCE: Duration = Duration::from_secs(10);

/// `say` on the descriptor itself: std's stdout keeps what it could not write and says not how much. Where it cannot be
/// duplicated, as std writes.
fn send_to(mut stream: impl Write + AsFd, bytes: &[u8], patience: Duration) -> Result<(), usize> {
    match stream.as_fd().try_clone_to_owned() {
        Ok(own) => say(&mut File::from(own), bytes, patience),
        Err(_) => {
            let _ = stream.write_all(bytes).and_then(|()| stream.flush());
            Ok(())
        }
    }
}

/// All of `bytes`, a few ms at a time while the stream says "not now". Err: how many were written when `patience` passed
/// with none taken. Any other failure (a reader gone, a full disk) ends it in silence.
fn say(to: &mut dyn Write, bytes: &[u8], patience: Duration) -> Result<(), usize> {
    let mut written = 0;
    let mut until = Instant::now() + patience;
    while let Some(rest) = bytes.get(written..).filter(|r| !r.is_empty()) {
        match to.write(rest) {
            Ok(0) => break,
            Ok(n) => {
                written += n;
                until = Instant::now() + patience;
            }
            Err(e) if e.kind() == ErrorKind::WouldBlock => {
                if Instant::now() >= until {
                    return Err(written);
                }
                std::thread::sleep(Duration::from_millis(5));
            }
            Err(e) if e.kind() == ErrorKind::Interrupted => {}
            Err(_) => break,
        }
    }
    Ok(())
}
