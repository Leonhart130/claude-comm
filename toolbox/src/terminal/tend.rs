//! What `launch`, `close` and `relay` ask of the terminal beyond reading a screen and typing: open a window, mark one and
//! hear the answer, close one, list one server.

use super::Window;
use crate::json::Value;
use crate::procs::{self, Done, Limits};
use crate::text::{self, Js};
use crate::files;
use std::process::Command;
use std::time::Duration;

const LIMIT: Duration = Duration::from_millis(5000);
/// A terminal that hangs must not hold every other launch of the project behind it.
const OPENING_LIMIT: Duration = Duration::from_millis(15_000);

/// The calls, as a sentence names them.
pub const OPENING: &str = "kitten @ launch";
pub const LISTING: &str = "kitten @ ls";
pub const CLOSING: &str = "kitten @ close-window";
pub const MARKING: &str = "set-user-vars";
/// What a person closes a window with.
pub const OWN_KEYS: &str = "kitty's own keys";
pub const SERVER: &str = "kitty";

fn run(words: &[Js], limit: Duration) -> Done {
    let mut c = Command::new("kitten");
    c.args(words.iter().map(|a| files::os(a)));
    procs::spawn_sync(c, Limits::read(limit))
}

fn to(sock: &[u16]) -> Vec<Js> {
    vec![text::j("@"), text::j("--to"), cat!["unix:", sock]]
}

pub struct Opening<'a> {
    pub os_window: bool,
    pub minimized: bool,
    pub cwd: &'a [u16],
    /// `NAME=value`, each
    pub env: &'a [Js],
    /// the program and its words
    pub command: &'a [Js],
    /// the caller's window: its server is the one asked, and a pane goes beside it
    pub near: Option<&'a Window>,
}

/// The words of an opening, as they are printed and as they are given.
pub fn opening(o: &Opening) -> Vec<Js> {
    let mut words = vec![text::j("@")];
    if let Some(near) = o.near {
        words.extend([text::j("--to"), cat!["unix:", near.sock]]);
    }
    words.push(text::j("launch"));
    // `--match` picks the TAB and `--next-to` the window inside it: without both, the split goes beside the tab's active one
    if let Some(near) = o.near.filter(|_| !o.os_window) {
        words.extend([text::j("--match"), cat!["window_id:", near.id_text()], text::j("--next-to"), cat!["id:", near.id_text()]]);
    }
    words.push(text::j(if o.os_window { "--type=os-window" } else { "--type=window" }));
    if o.minimized {
        words.push(text::j("--os-window-state=minimized"));
    }
    words.push(text::j("--keep-focus"));
    words.push(cat!["--cwd=", o.cwd]);
    words.extend(o.env.iter().map(|e| cat!["--env=", e]));
    words.extend(o.command.iter().cloned());
    words
}

pub fn open(words: &[Js]) -> Done {
    run(words, OPENING_LIMIT)
}

/// Set the mark `name=value` on a window, and hear what the terminal said.
pub fn set_mark(sock: &[u16], id: &[u16], name: &str, value: &[u16]) -> Done {
    let mut words = to(sock);
    words.extend([text::j("set-user-vars"), text::j("--match"), cat!["id:", id], cat![name, "=", value]]);
    run(&words, LIMIT)
}

pub fn close(sock: &[u16], id: &[u16]) -> Done {
    let mut words = to(sock);
    words.extend([text::j("close-window"), text::j("--match"), cat!["id:", id]]);
    run(&words, LIMIT)
}

/// One server's listing, as it answered it.
pub fn list(sock: &[u16]) -> Done {
    let mut words = to(sock);
    words.push(text::j("ls"));
    run(&words, LIMIT)
}

/// The server this session's environment names, as a window's `sock` has it.
pub fn ambient() -> Option<Js> {
    let said = files::name(&std::env::var_os("KITTY_LISTEN_ON")?);
    let bare = said.strip_prefix(text::j("unix:").as_slice()).map_or_else(|| said.clone(), <[u16]>::to_vec);
    Some(bare).filter(|s| !s.is_empty())
}

/// Is the window `id` in this listing? `String(w.id) === String(id)`. Err where JavaScript throws.
pub fn lists(tree: &Value, id: &[u16]) -> Result<bool, ()> {
    let items = |v: Option<&Value>| -> Result<Vec<Value>, ()> {
        match v {
            Some(Value::Arr(a)) => Ok(a.0.clone()),
            Some(Value::Str(s)) => Ok(s.iter().map(|&c| Value::Str(vec![c])).collect()),
            v if !crate::json::truthy(v) => Ok(Vec::new()),
            _ => Err(()),
        }
    };
    let field = |v: &Value, k: &str| if matches!(v, Value::Null) { Err(()) } else { Ok(v.at(k).cloned()) };
    if !matches!(tree, Value::Arr(_) | Value::Str(_)) {
        return Err(());
    }
    for os_window in items(Some(tree))? {
        for tab in items(field(&os_window, "tabs")?.as_ref())? {
            for window in items(field(&tab, "windows")?.as_ref())? {
                let said = field(&window, "id")?;
                let said = match &said {
                    None => text::j("undefined"),
                    Some(v) => crate::json::string_of(Some(v)).ok_or(())?,
                };
                if said == id {
                    return Ok(true);
                }
            }
        }
    }
    Ok(false)
}
