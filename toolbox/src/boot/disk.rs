//! The row `disk`: what the leader's own files take, in blocks, a hard-linked file once. It removes nothing.

use super::util::*;
use super::{OK, WARN};
use crate::text::{self, Js};
use crate::{files, names};
use std::collections::HashSet;
use std::os::unix::fs::MetadataExt;
use std::time::Instant;

const MB: u64 = 1_048_576;
const LIMIT: u64 = 4000;
const MS: u128 = 5000;

pub struct Said {
    pub level: u8,
    pub text: Js,
    pub causes: Vec<Js>,
}

struct Folder {
    path: Js,
    bytes: u64,
}

fn gone(code: Option<&str>) -> bool {
    matches!(code, Some("ENOENT" | "ENOTDIR"))
}

/// `os.homedir()`: HOME, else the line of this user in /etc/passwd.
fn home() -> Js {
    if let Some(h) = std::env::var_os("HOME") {
        return files::name(&h);
    }
    let uid = crate::registry::uid();
    let passwd = files::read_text(&text::j("/etc/passwd")).unwrap_or_default();
    let found = lines(&passwd).find_map(|l| {
        let f: Vec<&[u16]> = text::split(l, ':').collect();
        let id = f.get(2).map(|v| text::to_number(v))?;
        (uid.map(f64::from) == Some(id)).then(|| f.get(5).map(|v| v.to_vec())).flatten()
    });
    found.unwrap_or_default()
}

/// A path as it can be typed: exact, or in single quotes with its odd characters as `?`.
fn typed(path: &[u16], home: &[u16]) -> Js {
    let within = !home.is_empty() && path.starts_with(&cat![home, "/"]);
    let p = if within { cat!["~", path.get(home.len()..).unwrap_or_default()] } else { path.to_vec() };
    let plain = |c: char| c.is_ascii_alphanumeric() || "_~./+@%:,=-".contains(c);
    let s = text::lossy(&p);
    if (1..=75).contains(&p.len()) && s.chars().all(plain) {
        return p;
    }
    let mut c: Vec<char> = s.chars().map(|c| if c.is_alphabetic() || c.is_numeric() || "~./+@%:,=_ -".contains(c) { c } else { '?' }).collect();
    let n = c.len();
    while c.iter().map(|c| c.len_utf8()).sum::<usize>() > 70 {
        c.pop();
    }
    let dots = if c.len() < n { "…" } else { "" };
    cat!["'", c.iter().collect::<String>(), dots, "'"]
}

struct Walk {
    started: Instant,
    linked: HashSet<(u64, u64)>,
    folders: Vec<Folder>,
    unread: Option<(Js, Js)>,
    late: bool,
    present: bool,
}

impl Walk {
    fn failed(&mut self, why: &str, path: &[u16]) {
        if self.unread.is_none() {
            self.unread = Some((text::j(why), path.to_vec()));
        }
    }

    fn room(&mut self, m: &std::fs::Metadata) -> u64 {
        if m.nlink() > 1 && !m.is_dir() && !self.linked.insert((m.dev(), m.ino())) { // no panic: a set's insert
            return 0;
        }
        m.blocks() * 512
    }

    fn size(&mut self, path: &[u16]) -> u64 {
        // stat: a place that is a link is read through
        let top = match files::stat(path) {
            Ok(top) => top,
            Err(e) => {
                if !gone(e.code.as_deref()) {
                    self.present = true;
                    let why = e.code.clone().unwrap_or_else(|| text::lossy(&e.msg));
                    self.failed(&why, path);
                }
                return 0;
            }
        };
        self.present = true;
        let mut total = self.room(&top);
        let mut todo: Vec<(Js, Option<usize>)> = Vec::new();
        if top.is_dir() {
            todo.push((path.to_vec(), None));
        }
        while !todo.is_empty() {
            if self.started.elapsed().as_millis() > MS {
                self.late = true;
                break;
            }
            let Some((dir, first)) = todo.pop() else { break };
            let listed = match files::list(&dir) {
                Ok(n) => n,
                Err(e) => {
                    if !gone(e.code.as_deref()) {
                        let why = e.code.clone().unwrap_or_else(|| text::lossy(&e.msg));
                        self.failed(&why, &dir);
                    }
                    Vec::new()
                }
            };
            for name in listed {
                if self.started.elapsed().as_millis() > MS {
                    self.late = true;
                    break;
                }
                let p = cat![&dir, "/", &name];
                let m = match std::fs::symlink_metadata(files::os(&p)) {
                    Ok(m) => m,
                    Err(e) => {
                        let why = e.raw_os_error().map_or("UNKNOWN", files::code_of);
                        if !gone(Some(why)) || p.contains(&0xfffd) {
                            self.failed(why, &p);
                        }
                        continue;
                    }
                };
                let bytes = self.room(&m);
                let mut folder = first;
                if m.is_dir() {
                    if folder.is_none() {
                        self.folders.push(Folder { path: p.clone(), bytes: 0 });
                        folder = Some(self.folders.len() - 1);
                    }
                    todo.push((p, folder));
                }
                total += bytes;
                if let Some(f) = folder.and_then(|i| self.folders.get_mut(i)) {
                    f.bytes += bytes;
                }
            }
        }
        total
    }
}

/// None for no row: neither place is there.
pub fn said(root: &[u16], with_scratch: bool) -> Option<Said> {
    said_within(root, with_scratch, LIMIT, Instant::now())
}

/// `limit` in MB, and when the walk began: the unit tests move them, nothing else does.
fn said_within(root: &[u16], with_scratch: bool, limit: u64, started: Instant) -> Option<Said> {
    let home = home();
    let mut places: Vec<(&str, Js)> = vec![("exchange", under(root, &["exchange"]))];
    if with_scratch {
        places.push(("scratch", under(&home, &[".cache", names::SCRATCH])));
    }
    let mut walk = Walk { started, linked: HashSet::new(), folders: Vec::new(), unread: None, late: false, present: false };
    let sizes: Vec<u64> = places.iter().map(|(_, p)| walk.size(p)).collect();
    if !walk.present {
        return None;
    }
    let mb = |bytes: u64| bytes.div_ceil(MB);
    let all: u64 = sizes.iter().sum();
    let over = all > limit * MB;
    let parts = join_all(&places.iter().zip(&sizes).map(|((name, _), &s)| cat![*name, " ", mb(s)]).collect::<Vec<_>>(), ", ");
    let bad = if walk.late {
        Some(text::j(&format!("time limit {} s met", MS / 1000)))
    } else {
        walk.unread.as_ref().map(|(why, path)| cat![why, " on ", typed(path, &home)])
    };
    if bad.is_none() && !over {
        return Some(Said { level: OK, text: cat![mb(all), " MB of ", limit, " (", parts, ")"], causes: Vec::new() });
    }
    let mut most: Option<&Folder> = None;
    for f in &walk.folders {
        if most.is_none_or(|m| f.bytes > m.bytes) {
            most = Some(f);
        }
    }
    let head = match &bad {
        Some(bad) => cat!["NOT measured (", bad, "): ", if over { "at least" } else { "saw" }, " ", mb(all), " MB, limit ", limit],
        None => cat![mb(all), " MB, over ", limit],
    };
    let mut said = cat![head, ": ", parts];
    if let Some(m) = most.filter(|_| over) {
        said = cat![said, " - most: ", typed(&m.path, &home), " (", mb(m.bytes), " MB)"];
    }
    let mut causes = Vec::new();
    if bad.is_some() {
        causes.push(text::j("disk:unmeasured"));
    }
    if over {
        causes.push(text::j("disk:over"));
    }
    Some(Said { level: WARN, text: said, causes })
}

/// What no scenario can hold: 4 000 MB of real blocks, and a clock.
#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn the_limit_is_the_last_size_allowed_and_a_late_walk_says_so() {
        let dir = std::env::temp_dir().join(format!("toolbox-disk-{}", std::process::id()));
        let heavy = dir.join("exchange").join("heavy");
        assert!(std::fs::create_dir_all(&heavy).is_ok()); // no panic: a unit test
        assert!(std::fs::write(heavy.join("f"), vec![1u8; 2 * MB as usize + 1]).is_ok()); // no panic: a unit test
        let root = files::name(dir.as_os_str());
        let ask = |limit, started| said_within(&root, false, limit, started).map(|d| (d.level, text::lossy(&d.text), d.causes.len()));
        // a byte over 2 MB, so that the sum is the same where a folder takes no block (a memory filesystem)
        assert_eq!(ask(3, Instant::now()), Some((OK, "3 MB of 3 (exchange 3)".to_string(), 0))); // no panic: a unit test
        let most = format!("3 MB, over 2: exchange 3 - most: {} (3 MB)", heavy.display());
        assert_eq!(ask(2, Instant::now()), Some((WARN, most, 1))); // no panic: a unit test
        let past = Instant::now().checked_sub(Duration::from_millis(MS as u64 + 1000));
        let late = past.and_then(|at| ask(3, at));
        assert!(late.as_ref().is_some_and(|(l, t, c)| *l == WARN && *c == 1 && t.starts_with("NOT measured (time limit 5 s met): saw ")), "{late:?}"); // no panic: a unit test
        assert!(std::fs::remove_dir_all(&dir).is_ok()); // no panic: a unit test
    }
}

impl super::Boot {
    /// `given_root`: a tree named by `--root` has no scratch of its own.
    pub fn disk_row(&mut self, given_root: bool) {
        if let Some(d) = said(&self.root, !given_root) {
            self.row_causes("disk", d.level, d.text, d.causes);
        }
    }
}
