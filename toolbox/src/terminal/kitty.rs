//! kitty, by its `kitten @` remote control: one server for each socket `/tmp/kitty-<pid>`.

use super::{Sent, Window, Words};
use crate::json::{self, Value};
use crate::procs::{self, Limits};
use crate::text::{self, Js};
use crate::{files, paths, Fail};
use std::process::Command;
use std::time::Duration;

pub const WORDS: Words = Words {
    window: "kitty window",
    reader: "kitten @ get-text",
    not_found: "no kitten found on PATH or in ~/.local/kitty.app/bin",
    server_var: "KITTY_LISTEN_ON",
};

const LIMIT: Duration = Duration::from_millis(5000);
const ALIVE_LIMIT: Duration = Duration::from_millis(3000);

/// The names in /tmp a server's socket has. The judge's build reads them from `JUDGE_SOCKETS` instead, so that no run of
/// it meets a real server; the released build has no such door.
fn socket_names() -> Vec<Js> {
    #[cfg(feature = "standin-host")]
    if let Some(said) = std::env::var_os("JUDGE_SOCKETS") {
        let mut names: Vec<Js> = text::split(&files::name(&said), ' ').map(<[u16]>::to_vec).collect();
        names.sort();
        return names.into_iter().filter(|n| pid_part(n, "kitty-").is_some()).collect();
    }
    files::list(&text::j("/tmp")).unwrap_or_default().into_iter().filter(|n| pid_part(n, "kitty-").is_some()).collect()
}

/// The digits of `<lead>(\d+)`, the whole text.
fn pid_part<'a>(s: &'a [u16], lead: &str) -> Option<&'a [u16]> {
    let rest = s.strip_prefix(text::j(lead).as_slice())?;
    (!rest.is_empty() && rest.iter().all(|&c| (0x30..=0x39).contains(&c))).then_some(rest)
}

fn kitten(args: &[&[u16]]) -> Command {
    let mut c = Command::new("kitten");
    c.args(args.iter().map(|a| files::os(a)));
    c
}

fn to(sock: &[u16]) -> Js {
    cat!["unix:", sock]
}

/// `v.k` of a value that is not null: None for `undefined`.
fn key(v: &Value, k: &str) -> Result<Option<Value>, Fail> {
    if matches!(v, Value::Null) {
        return Err(Fail::new(cat!["Cannot read properties of null (reading '", k, "')"]));
    }
    Ok(v.at(k).cloned())
}

/// `for (const x of v || [])`: a list's values; a text's characters, which have none of the keys read.
fn each(v: Option<Value>, what: &str) -> Result<Vec<Value>, Fail> {
    match v.filter(Value::truthy) {
        None => Ok(Vec::new()),
        Some(Value::Arr(mut a)) => Ok(std::mem::take(&mut a.0)),
        Some(Value::Str(s)) => Ok(s.iter().map(|&c| Value::Str(vec![c])).collect()),
        Some(_) => Err(Fail::new(cat![what, " is not iterable"])),
    }
}

fn listed(sock: &[u16], tree: Value, out: &mut Vec<Window>) -> Result<(), Fail> {
    let outer = match tree {
        Value::Null => return Err(Fail::said("tree is not iterable")),
        Value::Arr(mut a) => std::mem::take(&mut a.0),
        Value::Str(s) => s.iter().map(|&c| Value::Str(vec![c])).collect(),
        _ => return Err(Fail::said("tree is not iterable")),
    };
    for osw in outer {
        for tab in each(key(&osw, "tabs")?, "osw.tabs")? {
            for w in each(key(&tab, "windows")?, "tab.windows")? {
                let os_window = key(&osw, "id")?;
                let tab_id = key(&tab, "id")?;
                let id = key(&w, "id")?;
                let shell_pid = key(&w, "pid")?;
                let alt = w.at("in_alternate_screen").is_some_and(|v| matches!(v, Value::Bool(true)));
                let vars = w.at("user_vars").cloned().filter(Value::truthy).unwrap_or_else(|| Value::Obj(json::Obj::new()));
                // `(w.foreground_processes || []).map(..)`: only a list has a map
                let fg = match w.at("foreground_processes").filter(|v| v.truthy()) {
                    None => Vec::new(),
                    Some(Value::Arr(a)) => a.0.clone(),
                    Some(_) => return Err(Fail::new(text::j("(w.foreground_processes || []).map is not a function"))),
                };
                let fg = fg.iter().map(|p| key(p, "pid").map(|v| v.unwrap_or(Value::Null))).collect::<Result<Vec<_>, _>>()?;
                out.push(Window { sock: sock.to_vec(), os_window, tab: tab_id, id, shell_pid, alt, vars, fg });
            }
        }
    }
    Ok(())
}

pub fn windows() -> Result<Vec<Window>, Fail> {
    let mut out = Vec::new();
    for name in socket_names() {
        let sock = cat!["/tmp/", name];
        let r = procs::spawn_sync(kitten(&[&text::j("@"), &text::j("--to"), &to(&sock), &text::j("ls")]), Limits::read(LIMIT));
        if r.status != Some(0) || r.stdout.is_empty() {
            continue;
        }
        let Some(tree) = json::parse(&r.stdout) else { continue };
        listed(&sock, tree, &mut out)?;
    }
    Ok(out)
}

fn matched(win: &Window) -> Js {
    cat!["id:", win.id_text()]
}

pub fn screen(win: &Window) -> Result<Js, Js> {
    let mut args = ["@", "--to"].map(text::j).to_vec();
    args.push(to(&win.sock));
    args.extend(["get-text", "--ansi", "--add-cursor", "--add-wrap-markers", "--match"].map(text::j));
    args.push(matched(win));
    let args: Vec<&[u16]> = args.iter().map(Vec::as_slice).collect();
    let r = procs::spawn_sync(kitten(&args), Limits::read(LIMIT));
    if r.status != Some(0) || r.error.is_some() {
        let how = match r.error {
            Some(code) => text::j(code),
            None => cat!["exit ", r.status.map_or_else(|| text::j("null"), |s| cat![s])],
        };
        return Err(cat![WORDS.reader, " ", how]);
    }
    Ok(text::from_bytes(&r.stdout))
}

pub fn send(win: &Window, text: &[u16]) -> Sent {
    let args = [text::j("@"), text::j("--to"), to(&win.sock), text::j("send-text"), text::j("--match"), matched(win), text.to_vec()];
    let args: Vec<&[u16]> = args.iter().map(Vec::as_slice).collect();
    let r = procs::spawn_sync(kitten(&args), Limits::read(LIMIT));
    Sent { status: r.status, error: r.error, stderr: text::from_bytes(&r.stderr) }
}

/// `server`: what the server's variable is for this call, as for the launch that opened the window; None: unset.
pub fn mark(win: &Window, name: &str, value: &[u16], server: Option<&[u16]>) {
    let args = [text::j("@"), text::j("--to"), to(&win.sock), text::j("set-user-vars"), text::j("--match"), matched(win), cat![name, "=", value]];
    let args: Vec<&[u16]> = args.iter().map(Vec::as_slice).collect();
    let mut c = kitten(&args);
    match server {
        Some(s) => c.env(WORDS.server_var, files::os(s)),
        None => c.env_remove(WORDS.server_var),
    };
    procs::spawn_sync(c, Limits::read(LIMIT));
}

pub fn answers(server: &[u16], program: &[u16]) -> bool {
    let binary = paths::join(&[program, &text::j("kitten")]);
    let mut c = Command::new(files::os(&binary));
    c.args(["@", "--to"]).arg(files::os(server)).arg("ls");
    procs::spawn_sync(c, Limits::ignored(ALIVE_LIMIT)).status == Some(0)
}

/// `.replace(/^\//, "unix:/")`
pub fn address(value: &[u16]) -> Js {
    if value.first() == Some(&0x2f) {
        cat!["unix:", value]
    } else {
        value.to_vec()
    }
}

pub fn address_of(sock: &[u16]) -> Js {
    to(sock)
}

/// `^/tmp/kitty-(\d+)$`
pub fn server_pid(sock: &[u16]) -> Option<u32> {
    let digits = pid_part(sock, "/tmp/kitty-")?;
    text::lossy(digits).parse().ok()
}

pub fn program_dir(paths_of: &[Js], home: &[u16]) -> Option<Js> {
    let usual = [paths::join(&[home, &text::j(".local"), &text::j("kitty.app"), &text::j("bin")]), text::j("/usr/local/bin"), text::j("/usr/bin")];
    paths_of.iter().chain(usual.iter()).find(|p| files::exists(&paths::join(&[p, &text::j("kitten")]))).cloned()
}
