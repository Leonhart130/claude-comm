//! leak-check (bin/leak-check.mjs): no private word reaches a public commit. Exit codes: 0 clean, 1 a word found, 2 the
//! scan failed and nothing was checked, 3 / 4 not armed, 5 nothing matched but a file could not be read. A hit says where
//! and the rule's number, never the text. git is started with the arguments and in the order Node starts it, its own words
//! held and never shown.

use crate::names::{CHUNK_VAR, WORDS_FILE, WORDS_VAR};
use crate::scan::{Rule, Rules};
use crate::text::{self, Js};
use crate::{files, paths, Out};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::os::unix::ffi::{OsStrExt, OsStringExt};
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::process::{Command, Stdio};

/// The most git may answer, as Node's `maxBuffer`.
const MOST: u64 = 512 * 1024 * 1024;
const CHUNK: f64 = 32.0 * 1024.0 * 1024.0;

/// Why a scan stopped before its answer.
enum Stop {
    /// our own refusal, whose words may be printed
    Ours(Js),
    /// files that could not be read, and nothing matched in the rest
    Unread(Js),
    /// git ran and said no
    Status(i32),
    /// an error's `code`, or "error"
    Code(&'static str),
}

/// The bound of steps: which rule, and where as a hit says it - never the text.
fn runaway(rule: usize, place: &[u16]) -> Stop {
    Stop::Ours(cat!["rule ", rule.to_string(), " passes the bound of steps at ", place, " - nothing was checked"])
}

fn ours(why: &str) -> Stop {
    Stop::Ours(text::j(why))
}

// ── git ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/// A git call of the hooks' modes, which Node does not catch: its error's own message, git's words in it.
fn git_uncaught(args: &[&str]) -> Result<Js, Js> {
    let said = Command::new("git").args(args).env("GIT_NO_REPLACE_OBJECTS", "1").stdin(Stdio::null()).output();
    let said = said.map_err(|e| text::j(&format!("spawnSync git {}", files::code(&e))))?;
    if said.status.success() {
        return Ok(text::from_bytes(&said.stdout));
    }
    let mut why = text::j(&format!("Command failed: git {}", args.join(" ")));
    if !said.stderr.is_empty() {
        why = cat![why, "\n", text::from_bytes(&said.stderr)];
    }
    Err(why)
}

/// `execFileSync("git", args, { cwd, input })`: its output, its stderr held and never shown, its replace refs not followed.
fn git_buf(args: &[&[u16]], cwd: Option<&[u16]>, input: Option<&[u8]>) -> Result<Vec<u8>, Stop> {
    let mut command = Command::new("git");
    command.args(args.iter().map(|a| files::os(a))).env("GIT_NO_REPLACE_OBJECTS", "1");
    if let Some(cwd) = cwd {
        command.current_dir(files::os(cwd));
    }
    let failed = |e: std::io::Error| Stop::Code(files::code(&e));
    let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(failed)?;
    let (asked, answers) = (child.stdin.take(), child.stdout.take());
    let mut said = Vec::new();
    // written while it is read: git answers before it has all it was asked
    let read = std::thread::scope(|scope| {
        let writer = std::thread::Builder::new().spawn_scoped(scope, move || {
            if let (Some(mut to), Some(input)) = (asked, input) {
                // a git that stops reading says so by its status
                let _ = to.write_all(input);
            }
        });
        if writer.is_err() {
            return Err(Stop::Code("EAGAIN"));
        }
        let Some(mut from) = answers else { return Err(Stop::Code("error")) };
        let read = (&mut from).take(MOST + 1).read_to_end(&mut said).map_err(failed);
        if said.len() as u64 > MOST {
            let _ = child.kill();
        }
        read
    });
    let status = child.wait().map_err(failed)?;
    read?;
    if said.len() as u64 > MOST {
        return Err(Stop::Code("ENOBUFS"));
    }
    match status.code() {
        Some(0) => Ok(said),
        Some(n) => Err(Stop::Status(n)),
        None => Err(Stop::Code("error")),
    }
}

/// The same with words written here.
fn git_words(args: &[&str], cwd: Option<&[u16]>, input: Option<&[u8]>) -> Result<Vec<u8>, Stop> {
    let args: Vec<Js> = args.iter().map(|a| text::j(a)).collect();
    let args: Vec<&[u16]> = args.iter().map(Vec::as_slice).collect();
    git_buf(&args, cwd, input)
}

fn git(args: &[&str], cwd: Option<&[u16]>) -> Result<Js, Stop> {
    git_words(args, cwd, None).map(|b| text::from_bytes(&b))
}

fn git_of(args: &[Js], cwd: Option<&[u16]>) -> Result<Js, Stop> {
    let args: Vec<&[u16]> = args.iter().map(Vec::as_slice).collect();
    git_buf(&args, cwd, None).map(|b| text::from_bytes(&b))
}

// ── paths in a report ───────────────────────────────────────────────────────────────────────────────────────────────

/// A path as it may be printed: itself, unless it matches a rule - then masked, with the blob that carries it.
fn shown(path: &[u16], rules: &Rules, blob: &[u16]) -> Result<Js, Stop> {
    let blob = if blob.is_empty() { Js::new() } else { cat![", blob ", text::head(blob, 7)] };
    // a path the search gives up on may match: masked as one that does
    let hits = rules.scan(path).map_err(|r| runaway(r.rule, &cat!["a path", &blob]))?;
    let Some(&(_, k)) = hits.first() else { return Ok(path.to_vec()) };
    Ok(cat!["<a path matching rule ", k.to_string(), blob, ">"])
}

fn path_hits(path: &[u16], p: &[u16], rules: &Rules, out: &mut Vec<Js>) -> Result<(), Stop> {
    for (_, k) in rules.scan(path).map_err(|r| runaway(r.rule, &cat![p, " - the PATH itself"]))? {
        out.push(cat![p, " - the PATH itself (rule ", k.to_string(), ")"]);
    }
    Ok(())
}

fn content_hits(buf: &[u8], p: &[u16], rules: &Rules, out: &mut Vec<Js>) -> Result<(), Stop> {
    for (at, k) in rules.hits(buf).map_err(|(at, k)| runaway(k, &cat![p, &at]))? {
        out.push(cat![p, at, " (rule ", k.to_string(), ")"]);
    }
    Ok(())
}

// ── files that were not read ────────────────────────────────────────────────────────────────────────────────────────

struct Unread {
    path: Js,
    code: Js,
    id: Js,
}

fn codes(un: &[Unread]) -> Js {
    let mut seen: Vec<&Js> = Vec::new();
    for u in un {
        if !seen.contains(&&u.code) {
            seen.push(&u.code);
        }
    }
    text::join(&seen, ", ")
}

fn first_path(un: &[Unread]) -> Js {
    un.first().map(|u| u.path.clone()).unwrap_or_default()
}

/// The scan's hits, with the files it could not read and what they were.
struct Found {
    hits: Vec<Js>,
    unread: Vec<Unread>,
    what: &'static str,
}

fn clean(hits: Vec<Js>) -> Found {
    Found { hits, unread: Vec::new(), what: "" }
}

/// No hit and files unread is no clean scan.
fn finish(hits: Vec<Js>, unread: Vec<Unread>, what: &'static str) -> Result<Found, Stop> {
    if hits.is_empty() && !unread.is_empty() {
        let see = if what == "staged" {
            let id = unread.first().map(|u| u.id.clone()).filter(|id| !id.is_empty()).unwrap_or_else(|| text::j("<blob id>"));
            cat![". This commit is REFUSED: a check that did not look cannot say it is clean. See what git holds: git cat-file -p ", id]
        } else {
            text::j(". See the file: ls -ld -- <path>")
        };
        return Err(Stop::Unread(cat![unread.len().to_string(), " ", what, " file(s) could not be read (", codes(&unread), ") and were NOT checked, the first: ", first_path(&unread), " - nothing matched in the rest", see]));
    }
    Ok(Found { hits, unread, what })
}

// ── objects ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/// The chunk's variable (names.rs): a positive integer, or nothing is checked.
fn chunk_bytes() -> Result<f64, Stop> {
    let Some(v) = std::env::var_os(CHUNK_VAR) else { return Ok(CHUNK) };
    let v = v.as_bytes();
    let whole = (1..=15).contains(&v.len()) && v.first() != Some(&b'0') && v.iter().all(u8::is_ascii_digit);
    if !whole {
        return Err(ours(&format!("{CHUNK_VAR} is set and is not a positive integer - nothing was checked")));
    }
    Ok(text::to_number(&text::from_bytes(v)))
}

struct Object {
    sha: Js,
    kind: &'static str,
    size: f64,
}

const TYPES: [&str; 4] = ["blob", "tree", "commit", "tag"];

fn lines_of(shas: &[&Js]) -> Vec<u8> {
    let mut out = Vec::new();
    for sha in shas {
        out.extend_from_slice(text::lossy(sha).as_bytes());
        out.push(b'\n');
    }
    out
}

/// The objects of `shas`, each given to `each` with its kind and content, read by chunks of at most `bound` bytes of
/// content (a larger object is a chunk alone). `soft`: an object git does not hold is given first, as ("missing", none).
fn read_objects(shas: &[Js], cwd: Option<&[u16]>, bound: f64, soft: bool, mut each: impl FnMut(&Js, &str, &[u8]) -> Result<(), Stop>) -> Result<(), Stop> {
    let mut seen = HashSet::new();
    let uniq: Vec<&Js> = shas.iter().filter(|s| seen.insert(*s)).collect(); // no panic: into a set
    if uniq.is_empty() {
        return Ok(());
    }
    let sizes = git_words(&["cat-file", "--batch-check"], cwd, Some(&lines_of(&uniq)))?;
    let sizes = text::from_bytes(&sizes);
    let mut sizes: Vec<&[u16]> = text::split(&sizes, '\n').collect();
    if sizes.pop().is_none_or(|last| !last.is_empty()) || sizes.len() != uniq.len() {
        return Err(ours("git could not size every object - nothing was read"));
    }
    let (mut want, mut absent) = (Vec::new(), Vec::new());
    for (line, asked) in sizes.iter().zip(&uniq) {
        let mut words = text::split(line, ' ');
        let (sha, kind, size) = (words.next().unwrap_or_default(), words.next().unwrap_or_default(), words.next().unwrap_or_default());
        if sha != asked.as_slice() {
            return Err(ours("git answered for another object - nothing after it was read"));
        }
        if text::eq(kind, "missing") {
            if soft {
                absent.push(sha.to_vec());
                continue;
            }
            return Err(ours("git could not find an object that rev-list listed - nothing after it was read"));
        }
        let kind = TYPES.into_iter().find(|t| text::eq(kind, t));
        let digits = !size.is_empty() && size.iter().all(|c| (0x30..=0x39).contains(c));
        let Some(kind) = kind.filter(|_| digits) else { return Err(ours("git could not read an object - nothing after it was read")) };
        want.push(Object { sha: sha.to_vec(), kind, size: text::to_number(size) });
    }
    for sha in &absent {
        each(sha, "missing", &[])?;
    }
    let mut from = 0;
    while from < want.len() {
        let (mut to, mut total) = (from, 0.0);
        while let Some(o) = want.get(to).filter(|o| to == from || total + o.size <= bound) {
            total += o.size;
            to += 1;
        }
        let chunk = want.get(from..to).unwrap_or_default();
        from = to;
        let asked: Vec<&Js> = chunk.iter().map(|o| &o.sha).collect();
        let buf = git_words(&["cat-file", "--batch"], cwd, Some(&lines_of(&asked)))?;
        let mut at = 0;
        for o in chunk {
            let rest = buf.get(at..).unwrap_or_default();
            let header = text::lossy(&cat![&o.sha, " ", o.kind, " ", text::number(o.size)]);
            let nl = rest.iter().position(|&b| b == b'\n');
            if nl.is_none_or(|nl| String::from_utf8_lossy(rest.get(..nl).unwrap_or_default()) != header) {
                return Err(ours("an object changed or could not be read between sizing and reading - nothing after it was read"));
            }
            let start = at + nl.unwrap_or_default() + 1;
            let size = if o.size <= MOST as f64 { o.size as usize } else { usize::MAX };
            let end = start.saturating_add(size);
            let content = buf.get(start..end).filter(|_| buf.get(end) == Some(&b'\n'));
            let Some(content) = content else { return Err(ours("an object was cut short - nothing after it was read")) };
            each(&o.sha, o.kind, content)?;
            at = end + 1;
        }
        if at != buf.len() {
            return Err(ours("git sent more than was asked - nothing after it was read"));
        }
    }
    Ok(())
}

// ── the tracked files on disk ───────────────────────────────────────────────────────────────────────────────────────

struct Tracked {
    /// its name as bytes
    name: Vec<u8>,
    gitlink: bool,
}

fn records(args: &[&str], cwd: &[u16]) -> Result<Vec<Vec<u8>>, Stop> {
    Ok(git_words(args, Some(cwd), None)?.split(|&b| b == 0).map(<[u8]>::to_vec).collect())
}

/// Its bytes, None when git says it is not there, or the code of why it was not read.
fn read_tracked(top: &[u16], file: &Tracked, gone: &mut Option<HashSet<Vec<u8>>>) -> Result<Option<Vec<u8>>, Js> {
    if file.gitlink {
        return Ok(None);
    }
    let mut path = text::lossy(top).into_bytes();
    path.push(b'/');
    path.extend_from_slice(&file.name);
    let path = std::path::PathBuf::from(std::ffi::OsString::from_vec(path));
    let code = |e: std::io::Error| text::j(files::code(&e));
    let meta = match std::fs::symlink_metadata(&path) {
        Ok(m) => m,
        Err(e) => {
            if matches!(files::code(&e), "ENOENT" | "ENOTDIR") {
                if gone.is_none() {
                    match records(&["ls-files", "-d", "-z"], top) {
                        Ok(r) => *gone = Some(r.into_iter().collect()),
                        Err(Stop::Status(n)) => return Err(text::j(&format!("git exited {n}"))),
                        Err(Stop::Code(c)) => return Err(text::j(c)),
                        Err(_) => return Err(text::j("error")),
                    }
                }
                if gone.as_ref().is_some_and(|g| g.contains(&file.name)) {
                    return Ok(None);
                }
            }
            return Err(code(e));
        }
    };
    // a link is scanned by its own text, what git publishes, and never followed
    if meta.is_symlink() {
        return std::fs::read_link(&path).map(|t| Some(t.as_os_str().as_bytes().to_vec())).map_err(code);
    }
    if meta.is_dir() {
        return Err(text::j("EISDIR"));
    }
    if !meta.is_file() {
        return Err(text::j("ENOTREG"));
    }
    std::fs::read(&path).map(Some).map_err(code)
}

/// The tracked files as they are on disk now, listed from the top, by bytes.
fn tree_on_disk(rules: &Rules) -> Result<(Vec<Js>, Vec<Unread>), Stop> {
    let top = text::trim(&git(&["rev-parse", "--show-toplevel"], None)?);
    let (mut seen, mut listed) = (HashSet::new(), Vec::new());
    for rec in records(&["ls-files", "-s", "-z"], &top)? {
        let tab = rec.iter().position(|&b| b == b'\t');
        let name = rec.get(tab.map_or(0, |t| t + 1)..).unwrap_or_default().to_vec();
        // an unmerged path has one entry per stage
        if rec.is_empty() || tab.is_none() || !seen.insert(name.clone()) { // no panic: into a set
            continue;
        }
        let gitlink = rec.split(|&b| b == b' ').next() == Some(b"160000");
        listed.push(Tracked { name, gitlink });
    }
    let (mut hits, mut unread, mut gone) = (Vec::new(), Vec::new(), None);
    for file in &listed {
        let path = text::from_bytes(&file.name);
        let p = shown(&path, rules, &[])?;
        path_hits(&path, &p, rules, &mut hits)?;
        match read_tracked(&top, file, &mut gone) {
            Ok(Some(buf)) => content_hits(&buf, &p, rules, &mut hits)?,
            Ok(None) => {}
            Err(code) => unread.push(Unread { path: p, code, id: Js::new() }),
        }
    }
    Ok((hits, unread))
}

// ── the modes ───────────────────────────────────────────────────────────────────────────────────────────────────────

fn staged(rules: &Rules) -> Result<Found, Stop> {
    let diff = git(&["diff", "--cached", "--raw", "-z", "--no-abbrev", "--no-renames", "--no-relative", "--diff-filter=ACMT"], None)?;
    let tokens: Vec<&[u16]> = text::split(&diff, '\0').collect();
    let (mut hits, mut unread) = (Vec::new(), Vec::new());
    // blobs by id, in the order first listed
    let mut ids: Vec<Js> = Vec::new();
    let mut by_id: HashMap<Js, Vec<Js>> = HashMap::new();
    for pair in tokens.chunks(2) {
        let [meta, path] = pair else { continue };
        let meta = meta.strip_prefix(&[u16::from(b':')]).unwrap_or(meta);
        let fields: Vec<&[u16]> = text::split(meta, ' ').collect();
        let &[_, mode, _, sha, _] = fields.as_slice() else { return Err(ours("git diff --cached --raw gave a line this scan cannot read - nothing was checked")) };
        let p = shown(path, rules, sha)?;
        path_hits(path, &p, rules, &mut hits)?;
        // a gitlink's path is scanned like any other, its content is another repository's
        if text::eq(mode, "160000") {
            continue;
        }
        if !sha.is_empty() && sha.iter().all(|&c| c == u16::from(b'0')) {
            unread.push(Unread { path: p, code: text::j("all-zero blob id"), id: sha.to_vec() });
            continue;
        }
        let of = by_id.entry(sha.to_vec()).or_insert_with(|| {
            ids.push(sha.to_vec());
            Vec::new()
        });
        of.push(path.to_vec());
    }
    let bound = chunk_bytes()?;
    read_objects(&ids, None, bound, true, |sha, kind, buf| {
        for path in by_id.get(sha).into_iter().flatten() {
            let p = shown(path, rules, sha)?;
            if kind == "missing" {
                unread.push(Unread { path: p, code: text::j("no such blob"), id: sha.clone() });
                continue;
            }
            content_hits(buf, &p, rules, &mut hits)?;
        }
        Ok(())
    })?;
    finish(hits, unread, "staged")
}

/// `arg.split(/\s+/)`
fn words_of(arg: &[u16]) -> Vec<Js> {
    let mut out = vec![Js::new()];
    let mut between = false;
    for &c in arg {
        if text::is_space(c) {
            if !between {
                out.push(Js::new());
            }
            between = true;
        } else {
            if let Some(last) = out.last_mut() {
                last.push(c);
            }
            between = false;
        }
    }
    out
}

/// The names of a tree object, each scanned: `rev-list` prints one path an object, and the tree holds all of them.
fn tree_names(sha: &[u16], buf: &[u8], rules: &Rules, out: &mut Vec<Js>) -> Result<(), Stop> {
    let mut at = 0;
    while at < buf.len() {
        let space = buf.get(at..).and_then(|r| r.iter().position(|&b| b == b' ')).map(|i| at + i);
        let nul = space.and_then(|sp| buf.get(sp..).and_then(|r| r.iter().position(|&b| b == 0)).map(|i| sp + i));
        // 20 bytes of an entry's own id in a SHA-1 repo, 32 in a SHA-256 one: half the id's characters
        let next = nul.map(|n| (n + 1) * 2 + sha.len());
        let (Some(space), Some(nul), Some(next)) = (space, nul, next.filter(|&n| n <= buf.len() * 2)) else { return Err(ours("a tree object is corrupt - nothing after it was read")) };
        let name = text::from_bytes(buf.get(space + 1..nul).unwrap_or_default());
        // a name the search gives up on may match: never said
        for (_, k) in rules.scan(&name).map_err(|r| runaway(r.rule, &cat!["a name in tree ", text::head(sha, 7)]))? {
            let k = k.to_string();
            out.push(cat!["<a name matching rule ", &k, ", in tree ", text::head(sha, 7), "> - the PATH itself (rule ", &k, ")"]);
        }
        at = next / 2; // no panic: by two
    }
    Ok(())
}

/// THE OBJECTS, NOT THE COMMITS: commits, trees with their paths, blobs, every tag of a chain.
fn objects(spec: &[Js], rules: &Rules) -> Result<Vec<Js>, Stop> {
    let mut args = vec![text::j("rev-list"), text::j("--objects")];
    args.extend_from_slice(spec);
    let listed = git_of(&args, None)?;
    let lines: Vec<&[u16]> = text::split(&listed, '\n').filter(|l| !l.is_empty()).collect();
    let bounded = |x: &Js| x.windows(2).any(|w| text::eq(w, "..")) || x.first() == Some(&u16::from(b'^'));
    if lines.is_empty() && !spec.iter().any(bounded) {
        return Err(ours("the range names no object - nothing was read"));
    }
    let (mut out, mut shas) = (Vec::new(), Vec::new());
    let mut path_of: HashMap<Js, Js> = HashMap::new();
    for line in lines {
        let space = line.iter().position(|&c| c == u16::from(b' '));
        let sha = line.get(..space.unwrap_or(line.len())).unwrap_or_default().to_vec();
        let path = space.and_then(|i| line.get(i + 1..)).unwrap_or_default().to_vec();
        if !path.is_empty() {
            let p = shown(&path, rules, &sha)?;
            path_hits(&path, &p, rules, &mut out)?;
            path_of.entry(sha.clone()).or_insert(path);
        }
        shas.push(sha);
    }
    let bound = chunk_bytes()?;
    read_objects(&shas, None, bound, false, |sha, kind, buf| {
        if kind == "tree" {
            return tree_names(sha, buf, rules, &mut out);
        }
        let short = text::head(sha, 7);
        let place = if kind == "blob" {
            let path = path_of.get(sha).cloned().unwrap_or_else(|| cat!["blob ", short]);
            shown(&path, rules, sha)?
        } else {
            cat![short, " ", kind, " object"]
        };
        content_hits(buf, &place, rules, &mut out)
    })?;
    Ok(out)
}

/// This program's own bytes: a mark written by a weaker scanner is not believed by a stronger one.
fn own_bytes() -> Result<Vec<u8>, Stop> {
    std::fs::read("/proc/self/exe").map_err(|e| Stop::Code(files::code(&e)))
}

fn all_cached(rules: &Rules, note: &mut Js) -> Result<Found, Stop> {
    let cwd = here()?;
    let top = text::trim(&git(&["rev-parse", "--show-toplevel"], None)?);
    let mark = paths::resolve(&cwd, &[&top, &text::trim(&git(&["rev-parse", "--git-path", "leak-check-clean"], None)?)]);
    let sources: Vec<&Js> = rules.list.iter().map(|r| &r.source).collect();
    let sources = text::lossy(&text::join(&sources, "\n"));
    let digest = crate::hash::sha256_hex(&[sources.as_bytes(), b"\0", &own_bytes()?]);
    let key = text::j(digest.get(..16).unwrap_or(&digest));
    let head = text::trim(&git(&["rev-parse", "HEAD"], None)?);
    let mut since = Js::new();
    if let Ok(said) = files::read_text(&mark) {
        let said = text::trim(&said);
        let mut words = text::split(&said, ' ');
        let (h, k) = (words.next().unwrap_or_default(), words.next());
        if k == Some(key.as_slice()) {
            let args = [text::j("merge-base"), text::j("--is-ancestor"), h.to_vec(), head.clone()];
            let args: Vec<&[u16]> = args.iter().map(Vec::as_slice).collect();
            if git_buf(&args, None, None).is_ok() {
                since = h.to_vec();
            }
        }
    }
    let (mut hits, unread) = tree_on_disk(rules)?;
    let past = if since == head {
        Vec::new()
    } else {
        let range = if since.is_empty() { head.clone() } else { cat![&since, "..", &head] };
        objects(&words_of(&range), rules)?
    };
    // the mark speaks of the history: written when that is clean, whatever the tree said
    if past.is_empty() {
        if let Err(e) = files::write(&mark, &cat![&head, " ", &key, "\n"]) {
            let code = e.code.map_or(e.msg, |c| text::j(&c));
            *note = cat!["⚠ leak-check: the clean mark could not be written (", code, ") - the next start re-reads the whole history"];
        }
    }
    hits.extend(past);
    finish(hits, unread, "tracked")
}

fn here() -> Result<Js, Stop> {
    std::env::current_dir().map(|d| files::name(d.as_os_str())).map_err(|e| Stop::Code(files::code(&e)))
}

fn check(mode: &str, arg: Option<&Js>, rules: &Rules, stdin: &Js, note: &mut Js) -> Result<Found, Stop> {
    // a message is read from whatever file is named, the empty name too
    if mode == "--message" {
        let said = match arg {
            Some(a) if text::eq(a, "-") => stdin.clone(),
            Some(a) => files::read_text(a).map_err(|e| Stop::Code(code_of(e.code.as_deref())))?,
            None => return Err(Stop::Code("ERR_INVALID_ARG_TYPE")),
        };
        let found = rules.scan(&said).map_err(|r| runaway(r.rule, &cat!["message:", r.line.to_string()]))?;
        return Ok(clean(found.into_iter().map(|(line, k)| cat!["message:", line.to_string(), " (rule ", k.to_string(), ")"]).collect()));
    }
    let arg = arg.filter(|a| !a.is_empty());
    match mode {
        "--ref" => {
            let found = rules.scan(arg.map(Vec::as_slice).unwrap_or_default()).map_err(|r| runaway(r.rule, &text::j("a ref name")))?;
            Ok(clean(found.into_iter().map(|(_, k)| cat!["a ref name (rule ", k.to_string(), ")"]).collect()))
        }
        "--staged" => staged(rules),
        "--tree" if arg.is_none() => {
            let (hits, unread) = tree_on_disk(rules)?;
            finish(hits, unread, "tracked")
        }
        "--tree" => {
            let tree = cat![arg.map(Vec::as_slice).unwrap_or_default(), "^{tree}"];
            Ok(clean(objects(&[tree], rules)?))
        }
        "--commits" | "--history" => {
            let spec = arg.map_or_else(|| vec![text::j("HEAD")], |a| words_of(a));
            Ok(clean(objects(&spec, rules)?))
        }
        _ => all_cached(rules, note),
    }
}

/// The codes `readFileSync` of a message can give.
fn code_of(code: Option<&str>) -> &'static str {
    ["ENOENT", "EACCES", "EISDIR", "ENOTDIR", "ELOOP", "ENAMETOOLONG", "ENXIO", "EIO", "ERR_INVALID_ARG_VALUE"].into_iter().find(|&c| code == Some(c)).unwrap_or("error")
}

// ── the list ────────────────────────────────────────────────────────────────────────────────────────────────────────

struct NotArmed {
    why: Js,
    invalid: bool,
}

fn not_armed(why: Js) -> NotArmed {
    NotArmed { why, invalid: false }
}

fn load_rules() -> Result<Rules, NotArmed> {
    let mut path = std::env::var_os(WORDS_VAR).map(|v| files::name(&v)).unwrap_or_default();
    if path.is_empty() {
        let home = std::env::var_os("HOME").map(|v| files::name(&v)).unwrap_or_default();
        let [a, b, c] = WORDS_FILE.map(text::j);
        path = paths::join(&[&home, &a, &b, &c]);
    }
    let Ok(meta) = std::fs::metadata(files::os(&path)) else { return Err(not_armed(cat!["no private word list at ", path])) };
    // a FIFO where the list should be would make the read wait
    if !meta.is_file() && !meta.is_dir() {
        return Err(not_armed(cat![path, " is not a regular file"]));
    }
    let said = match files::read_text(&path) {
        Ok(said) => said,
        Err(e) => {
            let code = e.code.map_or(e.msg, |c| text::j(&c));
            return Err(not_armed(cat![path, " is here and cannot be read (", code, ")"]));
        }
    };
    let (mut rules, mut bad, mut k) = (Vec::new(), Vec::new(), 0usize);
    for line in text::split(&said, '\n') {
        let line = text::trim(line);
        if line.is_empty() || line.first() == Some(&u16::from(b'#')) {
            continue;
        }
        k += 1;
        match Rule::new(&line) {
            Some(rule) => rules.push(rule),
            None => bad.push(text::j(&k.to_string())),
        }
    }
    if !bad.is_empty() {
        return Err(NotArmed { why: cat!["rule(s) ", text::join(&bad, ", "), " of ", path, " are not valid regular expressions"], invalid: true });
    }
    if rules.is_empty() {
        return Err(not_armed(cat![path, " holds no rule (only blanks or comments)"]));
    }
    Ok(Rules::new(rules))
}

// ── the hooks ───────────────────────────────────────────────────────────────────────────────────────────────────────

/// `custom.replace(/^~(?=\/)/, home)`: the replacement's own `$` patterns count.
fn home_in(custom: &[u16], home: &[u16]) -> Js {
    if !text::starts_with(custom, "~/") {
        return custom.to_vec();
    }
    let rest = custom.get(1..).unwrap_or_default();
    let mut out = Js::new();
    let mut i = 0;
    while let Some(&c) = home.get(i) {
        let next = home.get(i + 1).and_then(|&n| u8::try_from(n).ok());
        i += 2;
        match (c == u16::from(b'$'), next) {
            (true, Some(b'$')) => out.push(c),
            (true, Some(b'&')) => out.push(u16::from(b'~')),
            (true, Some(b'`')) => {}
            (true, Some(b'\'')) => out.extend_from_slice(rest),
            _ => {
                out.push(c);
                i -= 1;
            }
        }
    }
    out.extend_from_slice(rest);
    out
}

fn hooks_dir() -> Result<Js, Js> {
    let cwd = std::env::current_dir().map(|d| files::name(d.as_os_str())).map_err(|e| text::j(files::code(&e)))?;
    let top = text::trim(&git_uncaught(&["rev-parse", "--show-toplevel"])?);
    let custom = git(&["config", "core.hooksPath"], None).map(|c| text::trim(&c)).unwrap_or_default();
    if !custom.is_empty() {
        let mut home = std::env::var_os("HOME").map(|v| files::name(&v)).unwrap_or_default();
        if home.is_empty() {
            home = text::j("~");
        }
        return Ok(paths::resolve(&cwd, &[&top, &home_in(&custom, &home)]));
    }
    let common = text::trim(&git_uncaught(&["rev-parse", "--git-common-dir"])?);
    Ok(paths::resolve(&cwd, &[&top, &common, &text::j("hooks")]))
}

/// The path of the Node tool the hooks start: the shim says its folder (TOOLBOX_BIN).
fn script() -> Option<Js> {
    let bin = std::env::var_os("TOOLBOX_BIN").filter(|v| !v.is_empty())?;
    let path = std::path::Path::new(&bin).join("leak-check.mjs");
    let real = std::fs::canonicalize(&path).unwrap_or(path);
    Some(files::name(real.as_os_str()))
}

/// The four hooks, exactly as installed.
fn hook_bodies(me: &[u16]) -> [(&'static str, Js); 4] {
    let h = |body: Js| cat!["#!/bin/sh\n# written by bin/leak-check.mjs --install-hooks\n", body, "\n"];
    let staged = || cat!["exec node \"", me, "\" --staged"];
    let push = cat![
        "z=0000000000000000000000000000000000000000\nwhile read lref lsha rref rsha; do\n  [ \"$lsha\" = \"$z\" ] && continue\n  node \"",
        me,
        "\" --ref \"$rref\" || exit 1\n  if [ \"$rsha\" = \"$z\" ] || ! git cat-file -e \"$rsha\" 2>/dev/null; then range=\"$lsha\"; else range=\"$rsha..$lsha\"; fi\n  node \"",
        me,
        "\" --commits \"$range\" || exit 1\ndone"
    ];
    [("pre-commit", h(staged())), ("pre-merge-commit", h(staged())), ("commit-msg", h(cat!["exec node \"", me, "\" --message \"$1\""])), ("pre-push", h(push))]
}

/// `accessSync(p, X_OK)`, read off the mode bits: there is no `access` without `unsafe`.
fn runs(path: &[u16]) -> bool {
    let Ok(m) = std::fs::metadata(files::os(path)) else { return false };
    let mode = m.permissions().mode();
    let status = std::fs::read_to_string("/proc/self/status").unwrap_or_default();
    let ids = |key: &str| -> Vec<u32> { status.lines().find_map(|l| l.strip_prefix(key)).map(|l| l.split_whitespace().filter_map(|n| n.parse().ok()).collect()).unwrap_or_default() };
    // real ids, as `access` asks
    let (uid, gid) = (ids("Uid:").first().copied(), ids("Gid:").first().copied());
    if uid == Some(0) {
        return mode & 0o111 != 0 || m.is_dir();
    }
    let bit = if uid == Some(m.uid()) {
        0o100
    } else if gid == Some(m.gid()) || ids("Groups:").contains(&m.gid()) {
        0o010
    } else {
        0o001
    };
    mode & bit != 0
}

fn install(dir: &[u16], me: &[u16]) -> Result<(), Js> {
    files::mkdirs(dir).map_err(|e| e.msg)?;
    for (name, body) in hook_bodies(me) {
        let path = paths::join(&[dir, &text::j(name)]);
        files::write(&path, &body).map_err(|e| e.msg)?;
        std::fs::set_permissions(files::os(&path), std::fs::Permissions::from_mode(0o755)).map_err(|e| files::failed(&e, "chmod", Some(&path), None).msg)?;
    }
    Ok(())
}

/// A failure nobody catches: Node prints its stack, the program the error's own message.
fn dies(out: &mut Out, why: &[u16]) -> i32 {
    out.error(why);
    1
}

fn hooks(mode: &str, out: &mut Out) -> i32 {
    let dir = match hooks_dir() {
        Ok(dir) => dir,
        Err(why) => return dies(out, &why),
    };
    if mode == "--hooks-dir" {
        out.line(&dir);
        return 0;
    }
    let Some(me) = script() else {
        out.error(&text::j("✗ leak-check: the program does not know where bin/leak-check.mjs is (TOOLBOX_BIN), which its hooks start - nothing was done"));
        return 2;
    };
    if mode == "--install-hooks" {
        return match install(&dir, &me) {
            Ok(()) => {
                out.line(&cat!["✓ pre-commit, pre-merge-commit, commit-msg, pre-push written to ", dir]);
                0
            }
            Err(why) => dies(out, &why),
        };
    }
    let bad: Vec<Js> = hook_bodies(&me)
        .into_iter()
        .filter(|(name, body)| {
            let path = paths::join(&[&dir, &text::j(name)]);
            !runs(&path) || files::read_text(&path).map_or(true, |said| said != *body)
        })
        .map(|(name, _)| text::j(name))
        .collect();
    if !bad.is_empty() {
        out.error(&cat!["✗ leak-check: ", text::join(&bad, ", "), " missing, not executable, or not as --install-hooks writes them, in ", dir]);
        return 1;
    }
    out.line(&cat!["✓ leak-check: the four hooks are current in ", dir]);
    0
}

// ── the command ─────────────────────────────────────────────────────────────────────────────────────────────────────

const MODES: [&str; 7] = ["--tree", "--staged", "--message", "--commits", "--history", "--ref", "--all-cached"];
const NOARG: [&str; 5] = ["--install-hooks", "--hooks-dir", "--hooks-check", "--staged", "--all-cached"];

pub fn run(args: &[Js], out: &mut Out) -> i32 {
    let mode = args.first().cloned().unwrap_or_default();
    let arg = args.get(1);
    if mode.first().is_some_and(|&c| (0x2010..=0x2015).contains(&c) || c == 0x2212) {
        out.error(&cat!["✗ leak-check: ", mode, " starts with a dash-like character, not \"--\" - nothing was done"]);
        return 2;
    }
    let room = if NOARG.iter().any(|m| text::eq(&mode, m)) { 1 } else { 2 };
    if args.len() > room {
        let takes = if room == 1 { "no argument" } else { "one argument at most" };
        out.error(&cat!["✗ leak-check: unexpected argument ", text::join(args.get(room..).unwrap_or_default(), " "), " - nothing was done. ", mode, " takes ", takes]);
        return 2;
    }
    if let Some(m) = ["--install-hooks", "--hooks-dir", "--hooks-check"].into_iter().find(|m| text::eq(&mode, m)) {
        return hooks(m, out);
    }
    let Some(mode_name) = MODES.into_iter().find(|m| text::eq(&mode, m)) else {
        let said = if mode.is_empty() { text::j("no mode given") } else { cat!["no mode ", mode] };
        out.error(&cat![
            "✗ leak-check: ",
            said,
            " - nothing was checked. One of: ",
            MODES.join(" "),
            ", or --install-hooks --hooks-dir --hooks-check (this file's header says what each reads)"
        ]);
        return 2;
    };
    if let Err(Stop::Ours(why)) = chunk_bytes() {
        out.error(&cat!["✗ leak-check: ", why]);
        return 2;
    }
    let rules = match load_rules() {
        Ok(rules) => rules,
        Err(no) => {
            out.error(&cat!["✗ leak-check NOT ARMED: ", no.why, ". Nothing was checked."]);
            return if no.invalid { 4 } else { 3 };
        }
    };
    let mut stdin = Js::new();
    if arg.is_some_and(|a| text::eq(a, "-")) {
        let mut raw = Vec::new();
        if std::io::stdin().read_to_end(&mut raw).is_err() {
            out.error(&text::j("✗ leak-check: stdin cannot be read - nothing was checked"));
            return 1;
        }
        stdin = text::from_bytes(&raw);
    }
    let mut note = Js::new();
    let failed = |out: &mut Out, why: Js| {
        out.error(&cat!["✗ leak-check FAILED (", mode_name, "): ", why]);
        2
    };
    let found = match check(mode_name, arg, &rules, &stdin, &mut note) {
        Ok(found) => found,
        Err(Stop::Unread(why)) => {
            out.error(&cat!["✗ leak-check UNREAD (", mode_name, "): ", why]);
            if !note.is_empty() {
                out.error(&note);
            }
            return 5;
        }
        Err(Stop::Ours(why)) => return failed(out, why),
        Err(Stop::Status(n)) => return failed(out, text::j(&format!("git exited {n}"))),
        Err(Stop::Code(c)) => return failed(out, text::j(c)),
    };
    if !found.hits.is_empty() {
        let listed = text::join(found.hits.get(..40).unwrap_or(&found.hits), "\n  ");
        let more = if found.hits.len() > 40 { cat!["\n  … ", (found.hits.len() - 40).to_string(), " more"] } else { Js::new() };
        let partly = if found.unread.is_empty() {
            Js::new()
        } else {
            cat!["\n  and ", found.unread.len().to_string(), " ", found.what, " file(s) were NOT read (", codes(&found.unread), "), the first: ", first_path(&found.unread), " - this list is not complete"]
        };
        out.error(&cat!["✗ leak-check: ", found.hits.len().to_string(), " private word(s) - this must not reach the public repo:\n  ", listed, more, partly]);
        if !note.is_empty() {
            out.error(&note);
        }
        return 1;
    }
    out.line(&cat!["✓ leak-check ", mode_name, ": ", rules.list.len().to_string(), " rule(s), nothing matched"]);
    if !note.is_empty() {
        out.line(&note);
    }
    0
}
