//! The kit: the folder the installer stands in (the one holding `bin/`). What is read of it: the bus's files, the release
//! notes, the program in front of the tool-call hook (hook/), and the two prints. The long texts are in the program itself
//! (src/host/, toolbox/install-texts.mjs), so the print hashes what this binary writes.

use crate::hash::sha256_hex;
use crate::text::{self, Js};
use crate::{config, files, host, paths, Fail};
use std::io::Read;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

pub const BUS_FILES: &str = include_str!("texts/bus-files.txt");
pub const CLI_TOOLS: &str = include_str!("texts/cli-tools.txt");
pub const RETIRED: &str = include_str!("texts/retired.txt");
pub const GITIGNORE: &str = include_str!("texts/gitignore.txt");
pub const NOTE_BODY_MAX: &str = include_str!("texts/note-body-max.txt");

pub fn bus_files() -> impl Iterator<Item = &'static str> {
    BUS_FILES.split('\n')
}

fn digits(data: &[u8], n: usize) -> String {
    let mut hex = sha256_hex(&[data]);
    hex.truncate(n);
    hex
}

/// One release of the CHANGELOG: `## <label> — bus print `<12 hex>`` and its body.
pub struct Release {
    pub label: Js,
    pub print: Js,
    pub body: Js,
}

pub struct Kit {
    pub here: Js,
}

/// `\S+` of a text, from `at`: where the run ends.
fn run_end(s: &[u16], at: usize) -> usize {
    at + s.get(at..).unwrap_or_default().iter().take_while(|&&c| !text::is_space(c)).count()
}

/// `^(\S+) — bus print `([0-9a-f]{12})`` at `at`: the label's end and the print.
fn heading(s: &[u16], at: usize) -> Option<(usize, Js)> {
    let end = run_end(s, at);
    if end == at {
        return None;
    }
    let rest = s.get(end..)?.strip_prefix(text::j(" \u{2014} bus print `").as_slice())?;
    let print = rest.get(..12)?;
    let hex = print.iter().all(|&c| matches!(c, 0x30..=0x39 | 0x61..=0x66));
    (hex && rest.get(12) == Some(&u16::from(b'`'))).then(|| (end, print.to_vec()))
}

/// The places `^` of a multiline expression matches.
fn line_starts(s: &[u16]) -> impl Iterator<Item = usize> + '_ {
    let after = s.iter().enumerate().filter(|(_, &c)| matches!(c, 0x0a | 0x0d | 0x2028 | 0x2029)).map(|(i, _)| i + 1);
    std::iter::once(0).chain(after)
}

/// `text.split(/^## (?=<heading>)/m).slice(1)`, each part read as the heading and what follows it.
fn releases_of(s: &[u16]) -> Vec<Release> {
    let lead = text::j("## ");
    let heads: Vec<usize> = line_starts(s).filter(|&p| s.get(p..).is_some_and(|r| r.starts_with(&lead)) && heading(s, p + lead.len()).is_some()).collect();
    let mut out = Vec::new();
    for (i, &p) in heads.iter().enumerate() {
        let from = p + lead.len();
        let to = heads.get(i + 1).copied().unwrap_or(s.len());
        let Some(part) = s.get(from..to) else { continue };
        let Some((end, print)) = heading(part, 0) else { continue };
        let body = part.iter().position(|&c| c == u16::from(b'\n')).and_then(|n| part.get(n + 1..)).map(text::trim).unwrap_or_default();
        out.push(Release { label: part.get(..end).unwrap_or_default().to_vec(), print, body });
    }
    out
}

/// Where a run of `[A-Za-z0-9._-]` ends, as a name ending in `.mjs` followed by a quote.
fn module_name(s: &[char], at: usize) -> Option<(String, usize)> {
    let named = |c: &char| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-');
    let end = at + s.get(at..)?.iter().take_while(|c| named(c)).count();
    let name: String = s.get(at..end)?.iter().collect();
    let quoted = matches!(s.get(end), Some('"' | '\''));
    (name.len() > 4 && name.ends_with(".mjs") && quoted).then_some((name, end + 1))
}

/// JavaScript's `\s*`
fn spaces(s: &[char], mut at: usize) -> usize {
    while s.get(at).is_some_and(|&c| u16::try_from(u32::from(c)).is_ok_and(text::is_space)) {
        at += 1;
    }
    at
}

fn starts_at(s: &[char], at: usize, word: &str) -> Option<usize> {
    let mut i = at;
    for c in word.chars() {
        if s.get(i) != Some(&c) {
            return None;
        }
        i += 1;
    }
    Some(i)
}

fn quote_at(s: &[char], at: usize) -> Option<usize> {
    matches!(s.get(at), Some('"' | '\'')).then_some(at + 1)
}

/// `from\s+["']\.\/(name)["']|import\(\s*new URL\(\s*["'](?:\.\/)?(name)["']`, every match.
pub fn local_imports(src: &str) -> Vec<String> {
    let s: Vec<char> = src.chars().collect();
    let from = |at: usize| {
        let after = starts_at(&s, at, "from")?;
        let next = spaces(&s, after);
        if next == after {
            return None;
        }
        module_name(&s, starts_at(&s, quote_at(&s, next)?, "./")?)
    };
    let import = |at: usize| {
        let after = starts_at(&s, at, "import(")?;
        let after = starts_at(&s, spaces(&s, after), "new URL(")?;
        let at = quote_at(&s, spaces(&s, after))?;
        starts_at(&s, at, "./").and_then(|p| module_name(&s, p)).or_else(|| module_name(&s, at))
    };
    let mut out = Vec::new();
    let mut at = 0;
    while at < s.len() {
        match from(at).or_else(|| import(at)) {
            Some((name, end)) => {
                out.push(name);
                at = end;
            }
            None => at += 1,
        }
    }
    out
}

/// `^(?:import|export)\b[^;'"]*?["']\.\/([\w.-]+\.mjs)["']`, multiline: the imports the pin follows.
fn pinned_imports(src: &str) -> Vec<String> {
    let s: Vec<char> = src.chars().collect();
    let starts = std::iter::once(0).chain(s.iter().enumerate().filter(|(_, &c)| matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}')).map(|(i, _)| i + 1));
    let mut out = Vec::new();
    let mut done = 0;
    for at in starts.collect::<Vec<_>>() {
        if at < done {
            continue;
        }
        let Some(after) = starts_at(&s, at, "import").or_else(|| starts_at(&s, at, "export")) else { continue };
        if s.get(after).is_some_and(|&c| c.is_ascii_alphanumeric() || c == '_') {
            continue;
        }
        let stop = s.iter().enumerate().skip(after).find(|(_, &c)| matches!(c, ';' | '\'' | '"')).map(|(i, _)| i);
        let found = stop.and_then(|i| starts_at(&s, quote_at(&s, i)?, "./")).and_then(|p| module_name(&s, p));
        if let Some((name, end)) = found {
            out.push(name);
            done = end;
        }
    }
    out
}

/// What `--print` gave: its stdout when it ended with 0 in time, and whether it did not in time.
struct Asked {
    said: Option<Vec<u8>>,
    late: bool,
}

/// `spawnSync(p, ["--print"], { encoding: "utf8", timeout, killSignal: "SIGKILL" })`. Until P4's `procs::spawn_sync` is
/// shared.
fn asked_print(p: &[u16], limit: Duration) -> Asked {
    let none = Asked { said: None, late: false };
    let Ok(mut child) = Command::new(files::os(p)).arg("--print").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn() else { return none };
    let until = Instant::now() + limit;
    let (to, from) = std::sync::mpsc::channel::<Vec<u8>>();
    if let Some(mut pipe) = child.stdout.take() {
        std::thread::spawn(move || {
            let mut all = Vec::new();
            let _ = (&mut pipe).take(1 << 20).read_to_end(&mut all);
            let _ = to.send(all);
        });
    }
    // until the pipe closes: a process it left behind can hold it
    let out = from.recv_timeout(until.saturating_duration_since(Instant::now())).ok();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return match out {
                Some(out) => Asked { said: status.success().then_some(out), late: false },
                None => Asked { said: None, late: true },
            },
            Ok(None) if Instant::now() < until => std::thread::sleep(Duration::from_millis(2)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Asked { said: None, late: true };
            }
        }
    }
}

impl Kit {
    /// The folder holding `bin/`: where `TOOLBOX_BIN` says the Node tools are, else the one this program was built in.
    pub fn find() -> Option<Kit> {
        if let Some(bin) = std::env::var_os("TOOLBOX_BIN").filter(|v| !v.is_empty()) {
            return Some(Kit { here: paths::dirname(&config::resolve(&[&files::name(&bin)])) });
        }
        let exe = std::env::current_exe().ok()?;
        let mut dir = files::name(exe.as_os_str());
        loop {
            let up = paths::dirname(&dir);
            if up == dir {
                return None;
            }
            dir = up;
            if files::exists(&paths::join(&[&dir, &text::j("bin"), &text::j("comm.mjs")])) && files::exists(&paths::join(&[&dir, &text::j("install.mjs")])) {
                return Some(Kit { here: dir });
            }
        }
    }

    pub fn path(&self, parts: &[&str]) -> Js {
        let parts: Vec<Js> = parts.iter().map(|p| text::j(p)).collect();
        let mut all: Vec<&[u16]> = vec![&self.here];
        all.extend(parts.iter().map(Vec::as_slice));
        paths::join(&all)
    }

    pub fn changelog(&self) -> Js {
        self.path(&["CHANGELOG.md"])
    }

    /// Every release entry, newest first; none of a CHANGELOG that is no regular file or cannot be read.
    pub fn releases(&self) -> Vec<Release> {
        let file = self.changelog();
        if !files::stat(&file).is_ok_and(|m| m.is_file()) {
            return Vec::new();
        }
        files::read_text(&file).map(|t| releases_of(&t)).unwrap_or_default()
    }

    /// A changelog that exists and yields nothing is a broken parser, not a quiet history.
    pub fn changelog_unreadable(&self) -> bool {
        files::exists(&self.changelog()) && self.releases().is_empty()
    }

    pub fn has_hook(&self) -> bool {
        files::exists(&self.path(&["hook", "build.mjs"]))
    }

    /// `printOf()` of hook/build.mjs: the crate's files, in one order.
    pub fn hook_print(&self) -> Result<Js, Fail> {
        let dir = self.path(&["hook"]);
        let src = paths::join(&[&dir, &text::j("src")]);
        let mut names = vec![text::j("Cargo.lock"), text::j("Cargo.toml")];
        let mut todo = vec![(src, text::j("src"))];
        while let Some((at, below)) = todo.pop() {
            for (name, folder) in files::entries(&at)? {
                let path = paths::join(&[&at, &name]);
                let rel = cat![below, "/", name];
                if folder {
                    todo.push((path, rel));
                } else if files::is_plain_file(&path) {
                    names.push(rel);
                }
            }
        }
        names.sort();
        let mut all = Vec::new();
        for f in names {
            let b = files::read(&paths::join(&[&dir, &f]))?;
            all.extend_from_slice(text::lossy(&f).as_bytes());
            all.extend_from_slice(format!("\0{}\0", b.len()).as_bytes());
            all.extend(b);
        }
        Ok(text::j(&digits(&all, 16)))
    }

    /// `pinFault()` of hook/build.mjs: whether the Node code the program answers for is not the pinned one. The stub's part is
    /// the one this binary writes; the files are the kit's.
    pub fn pin_fault(&self) -> Result<bool, Fail> {
        let mut seen: Vec<String> = Vec::new();
        let mut todo = vec!["usage.mjs".to_string(), "relay-due.mjs".to_string()];
        todo.reverse();
        let mut texts = Vec::new();
        while let Some(f) = todo.pop() {
            if seen.contains(&f) {
                continue;
            }
            let body = text::lossy(&files::read_text(&self.path(&["bin", &f]))?);
            todo.extend(pinned_imports(&body).into_iter().rev());
            seen.push(f.clone());
            texts.push((f, body));
        }
        texts.sort_by_key(|(f, _)| text::j(f));
        let mut all = String::new();
        let mut add = |name: &str, body: &str| all.push_str(&format!("{name}\0{}\0{body}", body.len()));
        add("the stub", host::project().pin_stub);
        for (f, body) in &texts {
            add(&format!("bin/{f}"), body);
        }
        let now = digits(all.as_bytes(), 16);
        let pinned = files::read_text(&self.path(&["hook", "src", "node.pin"])).map(|t| text::trim(&t)).unwrap_or_default();
        Ok(!text::eq(&pinned, &now))
    }

    /// Where a build of the program leaves it.
    pub fn built_program(&self) -> Js {
        self.path(&["hook", "target", "x86_64-unknown-linux-gnu", "release", "comm-hook"])
    }

    /// `programPrint(p)`: the print of the source, when `p` is a program that answers with it. `late`: it did not in 2 s.
    pub fn program_print(&self, p: &[u16]) -> (Option<Js>, bool) {
        let ask = || -> Option<(Js, Asked)> {
            if !self.has_hook() || !files::is_plain_file(p) || self.pin_fault().ok()? {
                return None;
            }
            let want = self.hook_print().ok()?;
            Some((want, asked_print(p, Duration::from_secs(2))))
        };
        let Some((want, ran)) = ask() else { return (None, false) };
        let said = ran.said.map(|b| text::trim(&text::from_bytes(&b)));
        ((said.as_ref() == Some(&want)).then_some(want), ran.late)
    }

    /// `busPrint()`: the code this installer ships, in 12 digits.
    pub fn bus_print(&self) -> Result<Js, Fail> {
        let mut all = Vec::new();
        for f in bus_files() {
            all.extend(files::read(&self.path(&["bin", f]))?);
        }
        let project = host::project();
        all.extend_from_slice(project.print_stub.as_bytes());
        all.extend_from_slice(project.print_tail.as_bytes());
        if self.has_hook() {
            all.extend_from_slice(text::lossy(&self.hook_print()?).as_bytes());
        }
        Ok(text::j(&digits(&all, 12)))
    }
}
