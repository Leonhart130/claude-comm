//! The terminal the sessions' windows are in: how windows are listed, read, typed in, marked. The second folder that knows
//! a product, as host/ does for the agent programs: nothing else names it. A host without windows of its own, or another
//! terminal, is one file here.

mod kitty;

use crate::json::{Obj, Value};
use crate::text::Js;
use crate::Fail;

/// One window, as the terminal lists it. What it does not say is None (`undefined`).
#[derive(Debug, Clone)]
pub struct Window {
    /// the server it belongs to: a socket's path
    pub sock: Js,
    pub os_window: Option<Value>,
    pub tab: Option<Value>,
    pub id: Option<Value>,
    pub shell_pid: Option<Value>,
    /// on the screen that scrolls nothing back: the only one whose cursor is believed
    pub alt: bool,
    /// the marks set on it
    pub vars: Value,
    /// the processes in its foreground
    pub fg: Vec<Value>,
}

impl Window {
    /// The keys `wake --resolve` spreads.
    pub fn put(&self, o: &mut Obj) {
        o.put_str("sock", &self.sock);
        let mut some = |k: &str, v: &Option<Value>| {
            if let Some(v) = v {
                o.put(k, v.clone());
            }
        };
        some("osWindow", &self.os_window);
        some("tab", &self.tab);
        some("id", &self.id);
        some("shellPid", &self.shell_pid);
        o.put("alt", Value::Bool(self.alt));
        o.put("vars", self.vars.clone());
        o.put("fg", Value::Arr(crate::json::Arr(self.fg.clone())));
    }

    /// `${w.id}`
    pub fn id_text(&self) -> Js {
        crate::json::string_of(self.id.as_ref()).unwrap_or_default()
    }
}

/// What a send gave: its exit, None when it was not started or did not end; `error.code`, which can stand beside a status 0
/// (`ETIMEDOUT`: a process it left holds its streams), and Node's send looks at the status alone; and what it complained.
#[derive(Debug, Default)]
pub struct Sent {
    pub status: Option<i32>,
    pub error: Option<&'static str>,
    pub stderr: Js,
}

/// What its sentences say.
#[derive(Debug)]
pub struct Words {
    /// a window of it, named in a sentence
    pub window: &'static str,
    /// what reads a window's screen
    pub reader: &'static str,
    /// that its program was found nowhere
    pub not_found: &'static str,
    /// the variable that names the server a session sits in
    pub server_var: &'static str,
}

/// Every window this user can reach, from every server.
pub fn windows() -> Result<Vec<Window>, Fail> {
    kitty::windows()
}

/// The screen of a window as its own output, colours, cursor and wrap marks included. Err: why it could not be read.
pub fn screen(win: &Window) -> Result<Js, Js> {
    kitty::screen(win)
}

/// Type `text` in a window: its characters, as if a person typed them.
pub fn send(win: &Window, text: &[u16]) -> Sent {
    kitty::send(win, text)
}

/// Set the mark `name=value` on a window.
pub fn mark(win: &Window, name: &str, value: &[u16]) {
    kitty::mark(win, name, value);
}

/// Does a server answer at this address? `program`: the folder its program was found in, "" for PATH's.
pub fn answers(server: &[u16], program: &[u16]) -> bool {
    kitty::answers(server, program)
}

/// The value `server_var` takes for a server's own value: a bare path is a socket's.
pub fn address(value: &[u16]) -> Js {
    kitty::address(value)
}

/// The address of the server a window's `sock` names.
pub fn address_of(sock: &[u16]) -> Js {
    kitty::address_of(sock)
}

/// The process of the server a socket belongs to, when its name says one.
pub fn server_pid(sock: &[u16]) -> Option<u32> {
    kitty::server_pid(sock)
}

/// The folder among `paths` (then its own usual places) that holds its program.
pub fn program_dir(paths: &[Js], home: &[u16]) -> Option<Js> {
    kitty::program_dir(paths, home)
}

pub fn words() -> &'static Words {
    &kitty::WORDS
}

// ── P5: launch, close, relay ────────────────────────────────────────────────────────────────────────────────────────
mod tend;
pub use tend::{ambient, close, list, lists, open, opening, set_mark, Opening, CLOSING, LISTING, MARKING, OPENING, OWN_KEYS, SERVER};
