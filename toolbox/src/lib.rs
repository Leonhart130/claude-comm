//! The toolbox in Rust. `bin/*.mjs` is the specification until the switch: test/port-agree.mjs plays both.
//! No `unwrap`, no index, no slice that can fail outside tests: a panic aborts, and a hook must never break a session.

#![forbid(unsafe_code)]

#[macro_use]
pub mod text;
#[macro_use]
pub mod names;
pub mod host;
pub mod config;
pub mod files;
pub mod hash;
pub mod json;
pub mod leak;
pub mod scan;
pub mod live;
pub mod mail;
pub mod paths;
pub mod procs;
pub mod regex;
pub mod registry;
pub mod v8sort;
pub mod time;

pub mod cd_guard;
pub mod comm;
pub mod context;
pub mod who;

/// The judge's way into what no command line reaches. Never in a released build.
#[cfg(feature = "standin-host")]
pub mod probe;

#[cfg(test)]
mod tests;

use std::io::Write;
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
    /// A reader that went away is not an error, as for `console`.
    pub fn flush(&mut self) {
        let mut out = std::io::stdout();
        let _ = out.write_all(&self.said).and_then(|()| out.flush());
        let _ = std::io::stderr().write_all(&self.complained);
        self.said.clear();
        self.complained.clear();
    }
}
