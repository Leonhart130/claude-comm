//! node:path, posix, on JavaScript strings: lexical, never the real path.

use crate::text::Js;

const SLASH: u16 = b'/' as u16;
const DOT: u16 = b'.' as u16;

/// The segments once "", "." and ".." are worked out. `above`: a ".." with nothing to take is kept.
fn segments(p: &[u16], above: bool) -> Vec<&[u16]> {
    let mut out: Vec<&[u16]> = Vec::new();
    for s in p.split(|&c| c == SLASH) {
        match s {
            [] | [DOT] => {}
            [DOT, DOT] => {
                if out.last().is_some_and(|l| *l != [DOT, DOT]) {
                    out.pop();
                } else if above {
                    out.push(s);
                }
            }
            _ => out.push(s),
        }
    }
    out
}

pub fn is_absolute(p: &[u16]) -> bool {
    p.first() == Some(&SLASH)
}

pub fn normalize(p: &[u16]) -> Js {
    if p.is_empty() {
        return vec![DOT];
    }
    let abs = is_absolute(p);
    let trailing = p.last() == Some(&SLASH);
    let mut body = segments(p, !abs).join(&SLASH);
    if body.is_empty() {
        return match (abs, trailing) {
            (true, _) => vec![SLASH],
            (false, true) => vec![DOT, SLASH],
            (false, false) => vec![DOT],
        };
    }
    if trailing {
        body.push(SLASH);
    }
    if abs {
        body.insert(0, SLASH);
    }
    body
}

pub fn join(parts: &[&[u16]]) -> Js {
    let mut all = Js::new();
    for p in parts.iter().filter(|p| !p.is_empty()) {
        if !all.is_empty() {
            all.push(SLASH);
        }
        all.extend_from_slice(p);
    }
    normalize(&all)
}

/// `path.resolve(cwd, ...parts)`: `cwd` is what `process.cwd()` says.
pub fn resolve(cwd: &[u16], parts: &[&[u16]]) -> Js {
    let mut all = Js::new();
    let mut abs = false;
    for p in parts.iter().rev().copied().chain(std::iter::once(cwd)) {
        if p.is_empty() {
            continue;
        }
        let mut next = p.to_vec();
        next.push(SLASH);
        next.extend_from_slice(&all);
        all = next;
        if is_absolute(p) {
            abs = true;
            break;
        }
    }
    let mut body = segments(&all, !abs).join(&SLASH);
    if abs {
        body.insert(0, SLASH);
    } else if body.is_empty() {
        body.push(DOT);
    }
    body
}

/// `path.relative(from, to)`, both already resolved (absolute, normalized).
pub fn relative(from: &[u16], to: &[u16]) -> Js {
    let a = segments(from, false);
    let b = segments(to, false);
    let same = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
    let up: &[u16] = &[DOT, DOT];
    let mut out: Vec<&[u16]> = vec![up; a.len() - same];
    out.extend(b.iter().skip(same));
    out.join(&SLASH)
}

pub fn dirname(p: &[u16]) -> Js {
    let Some(&first) = p.first() else { return vec![DOT] };
    let root = first == SLASH;
    // the last slash before the trailing ones and the last segment
    let mut seen = false;
    let mut end = None;
    for (i, &c) in p.iter().enumerate().skip(1).rev() {
        if c == SLASH {
            if seen {
                end = Some(i);
                break;
            }
        } else {
            seen = true;
        }
    }
    match end {
        None => vec![if root { SLASH } else { DOT }],
        Some(1) if root => vec![SLASH, SLASH],
        Some(e) => p.get(..e).unwrap_or_default().to_vec(),
    }
}

/// `path.basename(p, ext)`; an empty `ext` strips nothing.
pub fn basename(p: &[u16], ext: &str) -> Js {
    let ext: Js = ext.encode_utf16().collect();
    if !ext.is_empty() && p == ext.as_slice() {
        return Js::new();
    }
    let last = p.split(|&c| c == SLASH).rfind(|s| !s.is_empty()).unwrap_or_default();
    match last.strip_suffix(ext.as_slice()) {
        Some(cut) if !cut.is_empty() => cut.to_vec(),
        _ => last.to_vec(),
    }
}
