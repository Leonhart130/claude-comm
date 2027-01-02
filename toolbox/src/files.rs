//! Files as node:fs has them: a path is a JavaScript string (UTF-8 at the system call, as Node sends it), names come back
//! sorted as libuv sorts them, and an error reads in Node's words.

use crate::text::{self, Js};
use crate::{Fail};
use std::ffi::OsStr;
use std::fs::{self, Metadata, OpenOptions};
use std::io::{self, Read, Write};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::PathBuf;

const ENOTDIR: i32 = 20;

pub fn os(p: &[u16]) -> PathBuf {
    PathBuf::from(text::lossy(p))
}

/// A name the system gave, as Node reads it.
pub fn name(n: &OsStr) -> Js {
    text::from_bytes(n.as_bytes())
}

fn words(errno: i32) -> (&'static str, &'static str) {
    match errno {
        1 => ("EPERM", "operation not permitted"),
        2 => ("ENOENT", "no such file or directory"),
        5 => ("EIO", "i/o error"),
        6 => ("ENXIO", "no such device or address"),
        9 => ("EBADF", "bad file descriptor"),
        11 => ("EAGAIN", "resource temporarily unavailable"),
        12 => ("ENOMEM", "not enough memory"),
        13 => ("EACCES", "permission denied"),
        16 => ("EBUSY", "resource busy or locked"),
        7 => ("E2BIG", "argument list too long"),
        17 => ("EEXIST", "file already exists"),
        18 => ("EXDEV", "cross-device link not permitted"),
        19 => ("ENODEV", "no such device"),
        20 => ("ENOTDIR", "not a directory"),
        21 => ("EISDIR", "illegal operation on a directory"),
        22 => ("EINVAL", "invalid argument"),
        23 => ("ENFILE", "file table overflow"),
        24 => ("EMFILE", "too many open files"),
        26 => ("ETXTBSY", "text file is busy"),
        27 => ("EFBIG", "file too large"),
        28 => ("ENOSPC", "no space left on device"),
        30 => ("EROFS", "read-only file system"),
        31 => ("EMLINK", "too many links"),
        32 => ("EPIPE", "broken pipe"),
        36 => ("ENAMETOOLONG", "name too long"),
        39 => ("ENOTEMPTY", "directory not empty"),
        40 => ("ELOOP", "too many symbolic links encountered"),
        _ => ("UNKNOWN", "unknown error"),
    }
}

/// The `code` of a system error.
pub fn code(e: &io::Error) -> &'static str {
    e.raw_os_error().map_or("ERR_INVALID_ARG_VALUE", code_of)
}

/// The code Node gives a system error.
pub fn code_of(errno: i32) -> &'static str {
    words(errno).0
}

/// Node's words for a system error: `ENOENT: no such file or directory, open '/p'`.
pub(crate) fn failed(e: &io::Error, call: &str, path: Option<&[u16]>, dest: Option<&[u16]>) -> Fail {
    let Some(errno) = e.raw_os_error() else {
        // a NUL in the path: Node refuses before any system call
        return Fail::coded(text::j("The argument 'path' must be a string without null bytes"), "ERR_INVALID_ARG_VALUE");
    };
    let (code, said) = words(errno);
    let mut msg = cat![code, ": ", said, ", ", call];
    if let Some(p) = path {
        msg.extend(cat![" '", p, "'"]);
    }
    if let Some(p) = dest {
        msg.extend(cat![" -> '", p, "'"]);
    }
    Fail::coded(msg, code)
}

/// `existsSync`: a link is followed.
pub fn exists(p: &[u16]) -> bool {
    fs::metadata(os(p)).is_ok()
}

pub fn lstat(p: &[u16]) -> Option<Metadata> {
    fs::symlink_metadata(os(p)).ok()
}

pub fn is_link(p: &[u16]) -> bool {
    lstat(p).is_some_and(|m| m.file_type().is_symlink())
}

/// A regular file itself, not a link to one.
pub fn is_plain_file(p: &[u16]) -> bool {
    lstat(p).is_some_and(|m| m.is_file())
}

pub fn stat(p: &[u16]) -> Result<Metadata, Fail> {
    fs::metadata(os(p)).map_err(|e| failed(&e, "stat", Some(p), None))
}

/// `Buffer.alloc(len)` filled by ONE `readSync(fd, buf, 0, len, pos)`: what was not read - a file that shrank since its
/// size was taken - stays zero, and the whole buffer is handed back, as Node decodes it whole. Never a read to the end,
/// never two reads (rust/COMMON.md, "A tail is read in ONE read").
pub fn tail_at(file: &fs::File, pos: u64, len: u64) -> io::Result<Vec<u8>> {
    let len = usize::try_from(len).map_err(|_| io::ErrorKind::OutOfMemory)?;
    let mut out = Vec::new();
    out.try_reserve_exact(len).map_err(|_| io::ErrorKind::OutOfMemory)?;
    out.resize(len, 0);
    if len > 0 {
        std::os::unix::fs::FileExt::read_at(file, &mut out, pos)?;
    }
    Ok(out)
}

/// `readFileSync(p)`
pub fn read(p: &[u16]) -> Result<Vec<u8>, Fail> {
    let mut f = fs::File::open(os(p)).map_err(|e| failed(&e, "open", Some(p), None))?;
    let mut out = Vec::new();
    f.read_to_end(&mut out).map_err(|e| failed(&e, "read", None, None))?;
    Ok(out)
}

/// `readFileSync(p, "utf8")`
pub fn read_text(p: &[u16]) -> Result<Js, Fail> {
    read(p).map(|b| text::from_bytes(&b))
}

fn put(p: &[u16], data: &[u16], how: &mut OpenOptions) -> Result<(), Fail> {
    let mut f = how.open(os(p)).map_err(|e| failed(&e, "open", Some(p), None))?;
    f.write_all(text::lossy(data).as_bytes()).map_err(|e| failed(&e, "write", None, None))
}

/// `openSync(p, "wx")`: made by this call, or nothing is.
pub fn create_new(p: &[u16]) -> Result<fs::File, Fail> {
    OpenOptions::new().write(true).create_new(true).open(os(p)).map_err(|e| failed(&e, "open", Some(p), None))
}

/// `writeFileSync(p, text)`
pub fn write(p: &[u16], data: &[u16]) -> Result<(), Fail> {
    put(p, data, OpenOptions::new().write(true).create(true).truncate(true))
}

/// `writeFileSync(p, text, { mode })`: the mode is a new file's, under the umask.
pub fn write_mode(p: &[u16], data: &[u16], mode: u32) -> Result<(), Fail> {
    put(p, data, OpenOptions::new().write(true).create(true).truncate(true).mode(mode))
}

/// `appendFileSync(p, text)`
pub fn append(p: &[u16], data: &[u16]) -> Result<(), Fail> {
    put(p, data, OpenOptions::new().append(true).create(true))
}

pub fn rename(from: &[u16], to: &[u16]) -> Result<(), Fail> {
    fs::rename(os(from), os(to)).map_err(|e| failed(&e, "rename", Some(from), Some(to)))
}

/// `rmSync(p)`: a file or a link, never a folder.
pub fn remove(p: &[u16]) -> Result<(), Fail> {
    fs::remove_file(os(p)).map_err(|e| failed(&e, "unlink", Some(p), None))
}

/// `mkdirSync(p, { recursive: true })`: every error names the whole path.
pub fn mkdirs(p: &[u16]) -> Result<(), Fail> {
    mkdirs_mode(p, 0o777)
}

/// The same with `mode`, which every folder it makes gets, under the umask.
pub fn mkdirs_mode(p: &[u16], mode: u32) -> Result<(), Fail> {
    let whole = os(p);
    let fail = |e: io::Error| failed(&e, "mkdir", Some(p), None);
    let mut todo: Vec<PathBuf> = vec![whole];
    while let Some(next) = todo.pop() {
        match fs::DirBuilder::new().mode(mode).create(&next) {
            Ok(()) => {}
            Err(e) if matches!(e.raw_os_error(), Some(1 | 13 | 20 | 28)) || e.raw_os_error().is_none() => return Err(fail(e)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => match next.parent().filter(|d| !d.as_os_str().is_empty()) {
                Some(up) => {
                    let up = up.to_path_buf();
                    todo.push(next);
                    todo.push(up);
                }
                None => return Err(fail(e)),
            },
            Err(e) => match fs::metadata(&next) {
                Ok(m) if m.is_dir() => {}
                Ok(_) if !todo.is_empty() && e.raw_os_error() == Some(17) => return Err(fail(io::Error::from_raw_os_error(ENOTDIR))),
                Ok(_) => return Err(fail(io::Error::from_raw_os_error(17))),
                Err(other) => return Err(fail(other)),
            },
        }
    }
    Ok(())
}

/// The names in a folder with "is it a folder itself", in byte order, as libuv lists them.
pub fn entries(p: &[u16]) -> Result<Vec<(Js, bool)>, Fail> {
    let fail = |e: io::Error| failed(&e, "scandir", Some(p), None);
    let mut found = Vec::new();
    for e in fs::read_dir(os(p)).map_err(fail)? {
        let e = e.map_err(fail)?;
        let dir = e.file_type().is_ok_and(|t| t.is_dir());
        found.push((e.file_name(), dir));
    }
    found.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()));
    Ok(found.into_iter().map(|(n, d)| (name(&n), d)).collect())
}

/// `readdirSync(p)`
pub fn list(p: &[u16]) -> Result<Vec<Js>, Fail> {
    Ok(entries(p)?.into_iter().map(|(n, _)| n).collect())
}
