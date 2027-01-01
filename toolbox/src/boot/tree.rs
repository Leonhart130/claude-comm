//! The rows `leak`, `tree`, `archive`, `budget` and `status`: what this tree holds, as git and the files say it.

use super::run::{self, Kill, Opts};
use super::util::*;
use super::{Boot, OK, RED, UNKNOWN, WARN};
use crate::text::{self, Js};
use crate::{files, host};
use std::collections::HashSet;
use std::time::Duration;

/// `execFileSync("git", a, { cwd: root, timeout: 5000 })`, trimmed; None when it gave no answer.
pub fn git_in(root: &[u16], args: &[&str]) -> Option<Js> {
    let mut c = std::process::Command::new("git");
    c.args(args).current_dir(files::os(root));
    let r = run::run(c, Opts { limit: Duration::from_millis(5000), kill: Kill::Term, max: run::MAX, stderr: false });
    (r.error.is_none() && r.status == Some(0)).then(|| text::trim(&r.stdout()))
}

impl Boot {
    pub fn git(&self, args: &[&str]) -> Option<Js> {
        git_in(&self.root, args)
    }

    // ── 1f. a private word in what this repo would publish ──────────────────────────────────────────────────────────

    pub fn leak(&mut self) {
        let lc = under(&self.root, &["bin", "leak-check.mjs"]);
        let repo = exists(&under(&self.root, &[".git"]));
        if repo && !exists(&lc) {
            self.row("leak", WARN, text::j("bin/leak-check.mjs is MISSING - nothing checks what this repo publishes"), &["missing"]);
            return;
        }
        if !exists(&lc) {
            return;
        }
        let call = |flag: &str, ms: u64, root: &[u16]| run::run(run::tool(&lc, &[&text::j(flag)], Some(root)), run::limit(ms));
        let r = call("--all-cached", 30_000, &self.root);
        let said = r.stderr();
        let n = private_words(&said);
        // byte for byte against what `--install-hooks` writes now
        let hc = call("--hooks-check", 5000, &self.root);
        let hooks_bad = if hc.status != Some(0) {
            let err = hc.stderr();
            let rest = err.strip_prefix(text::j("✗ leak-check: ").as_slice()).unwrap_or(&err);
            let line = first_line(rest).to_vec();
            if line.is_empty() {
                cat!["--hooks-check exit ", status_said(hc.status)]
            } else {
                line
            }
        } else {
            Js::new()
        };
        if matches!(r.status, Some(3 | 4)) {
            let line = first_line(&said);
            let line = line.strip_prefix(text::j("✗ leak-check NOT ARMED: ").as_slice()).unwrap_or(line);
            self.row("leak", WARN, cat!["NOT ARMED - ", line], &["unarmed"]);
        } else if r.status == Some(1) {
            let mut says = cat![n, " private word(s) in the tracked tree or the history on HEAD - NOT publishable: node bin/leak-check.mjs --all-cached lists them (never the words)"];
            if let Some((k, why)) = unread_files(&said) {
                says = cat![says, "; and ", k, " tracked file(s) were NOT read (", why, "), so that list may be incomplete"];
            }
            self.row("leak", WARN, says, &["found"]);
        } else if r.status == Some(5) {
            // the scan read what it could, found nothing, and some tracked file could not be read
            let line = unread_lead(first_line(&said));
            self.row("leak", WARN, cat![cut(line, 200), " - fix the file, then boot again"], &["unread"]);
        } else if r.status != Some(0) {
            let error = r.error.map_or_else(Js::new, |c| cat![", ", c]);
            let says = cat!["the scan FAILED (exit ", status_said(r.status), error, ") - nothing was checked: ", cut(first_line(&said), 120)];
            self.row("leak", WARN, says, &["failed"]);
        } else if !hooks_bad.is_empty() {
            self.row("leak", WARN, cat!["clean, but ", hooks_bad, " - nothing stops the next one: node bin/leak-check.mjs --install-hooks"], &["no-hooks"]);
        } else {
            self.row("leak", OK, text::j("no private word in the tracked tree or any commit on HEAD; the four git hooks are in place"), &[]);
        }
    }

    // ── 2. the tree: what git says ──────────────────────────────────────────────────────────────────────────────────

    pub fn tree(&mut self) {
        let head = self.git(&["log", "-1", "--format=%h %ct %s"]);
        let Some(head) = head.filter(|h| !h.is_empty()) else {
            self.row("tree", WARN, text::j("not a git repository"), &["no-git"]);
            return;
        };
        let parts: Vec<&[u16]> = text::split(&head, ' ').collect();
        let h = parts.first().copied().unwrap_or_default();
        let ct = parts.get(1).map_or(f64::NAN, |c| text::to_number(c));
        let subject = join_all(&parts.iter().skip(2).map(|p| p.to_vec()).collect::<Vec<_>>(), " ");
        // None: no answer is not "clean"; `--no-optional-locks`: a status only read takes no lock
        let status = self.git(&["--no-optional-locks", "status", "--porcelain"]);
        let dirty = status.as_deref().map_or(0, |s| lines(s).filter(|l| !l.is_empty()).count());
        let ahead_raw = self.git(&["rev-list", "--count", "@{u}..HEAD"]);
        let ahead = ahead_raw.map_or(-1.0, |a| text::to_number(&a));
        let mut bits = vec![
            cat![h, " ", age(crate::time::now_ms() - ct * 1000.0), " ago"],
            match (&status, dirty) {
                (None, _) => text::j("uncommitted count NOT known (git status gave no answer)"),
                (Some(_), 0) => text::j("clean"),
                (Some(_), n) => cat![n, " uncommitted"],
            },
        ];
        if ahead > 0.0 {
            bits.push(cat![ahead, " unpushed"]);
        } else if ahead < 0.0 {
            bits.push(text::j("no upstream"));
        }
        let level = if dirty > 0 || ahead != 0.0 || status.is_none() { WARN } else { OK };
        let says = cat![join_all(&bits, " - "), " - \"", cut(&subject, 44), "\""];
        let mut causes = Vec::new();
        if dirty > 0 {
            causes.push("uncommitted");
        }
        if status.is_none() {
            causes.push("status-unanswered");
        }
        if ahead > 0.0 {
            causes.push("unpushed");
        }
        if ahead < 0.0 {
            causes.push("no-upstream");
        }
        self.row("tree", level, says, &causes);
    }

    // ── 3. the archive the gates and this protocol READ: is it in git? ──────────────────────────────────────────────

    pub fn archive(&mut self) {
        let ls = self.git(&["ls-files"]);
        let tracked: HashSet<Js> = ls.as_deref().map_or_else(HashSet::new, |l| lines(l).filter(|l| !l.is_empty()).map(<[u16]>::to_vec).collect());
        let mut prose = Js::new();
        let mut stripped: Vec<Js> = Vec::new();
        let test = under(&self.root, &["test"]);
        if let Ok(listed) = files::list(&test) {
            for f in listed {
                // not the two tools' own controls: the text an arm of theirs PLANTS to redden this row
                if !text::ends_with(&f, ".mjs") || super::TOOL_CONTROLS.iter().any(|c| text::eq(&f, c)) {
                    continue;
                }
                let Ok(t) = read_doc_text(&join(&test, &f)) else { break };
                prose.extend_from_slice(&t);
                // stripped per file, never over the concatenation
                stripped.push(without_comments(&t));
            }
        }
        let decl = gate_docs_line(&prose);
        let mut needed: Vec<Js> = Vec::new();
        for n in decl.as_deref().map(|d| separated(&text::trim(d))).unwrap_or_default() {
            if !needed.contains(&n) {
                needed.push(n);
            }
        }
        self.gate_docs = needed.clone();
        let read_first = [host::PROJECT_FILE, "README.md", "STATUS.md", "FINDINGS.md", "HISTORY.md", "DESIGN-autonomy.md", "CHANGELOG.md"];
        let mut every: Vec<Js> = read_first.iter().map(|f| text::j(f)).collect();
        for n in &needed {
            if !every.contains(n) {
                every.push(n.clone());
            }
        }
        // (file, a gate reads it, why, the cause's code)
        let mut bad: Vec<(Js, bool, Js, Js)> = Vec::new();
        let mut undeclared: Vec<Js> = Vec::new();
        for f in every {
            let gated = needed.contains(&f);
            let named = |t: &Js| lines(t).any(|l| has(l, &f) && holds_word(l, "PKG"));
            if !gated && stripped.iter().any(named) {
                undeclared.push(f.clone());
            }
            match files::stat(&join(&self.root, &f)) {
                Err(e) => {
                    let gone = e.code.clone().unwrap_or_else(|| text::lossy(&e.msg));
                    if gone == "ENOENT" {
                        bad.push((f, gated, text::j("missing"), text::j("missing")));
                    } else {
                        bad.push((f, gated, cat!["unreadable (", gone, ")"], text::j("unreadable")));
                    }
                }
                Ok(_) if ls.is_some() && !tracked.contains(&f) => bad.push((f, gated, text::j("untracked"), text::j("untracked"))),
                Ok(_) => {}
            }
        }
        if decl.is_none() {
            self.row("archive", WARN, text::j("test/attack.mjs carries no `// gate-docs:` marker - gate dependencies undeclared"), &["no-marker"]);
        } else if !undeclared.is_empty() {
            let names = sorted(undeclared.clone());
            let says = cat!["the gate suite names ", join_all(&undeclared, ", "), " but does not declare reading it"];
            self.row_causes("archive", WARN, says, vec![cat!["undeclared:", join_all(&names, ",")]]);
        } else if ls.is_none() {
            self.row("archive", UNKNOWN, text::j("git could not be read - tracking NOT checked"), &[]);
        } else if bad.is_empty() {
            let says = cat![read_first.len(), " core documents present and tracked, ", needed.len(), " declared as gate inputs"];
            self.row("archive", OK, says, &[]);
        } else {
            let gated_bad = bad.iter().any(|b| b.1);
            let untracked = text::j("untracked");
            let level = if gated_bad || bad.iter().any(|b| b.2 != untracked) { RED } else { WARN };
            let said: Vec<Js> = bad
                .iter()
                .map(|(f, gated, why, _)| {
                    let mut s = cat![f, " ", why, if *gated { " (a GATE reads it)" } else { "" }];
                    if *why == untracked {
                        s = cat![s, " - lives in this working tree only", if *gated { ": green here, red on any clone" } else { "" }];
                    }
                    s
                })
                .collect();
            let causes = sorted(bad.iter().map(|(f, _, _, code)| cat![code, ":", f]).collect());
            self.row_causes("archive", level, join_all(&said, " - "), causes);
        }
    }

    // ── 3b. the orientation budget: what every boot pays ────────────────────────────────────────────────────────────

    pub fn budget(&mut self) {
        const TIER0: f64 = 28_000.0;
        const BYTES_PER_TOKEN: f64 = 2.70;
        let mut named: Vec<Js> = Vec::new();
        let mut why = None;
        match read_doc_text(&under(&self.root, &[host::PROJECT_FILE])) {
            Ok(t) => {
                if let Some(m) = tier0_marker(&t) {
                    named = lines_words(&m);
                }
            }
            Err(e) => why = Some(e.code.clone().unwrap_or_else(|| text::lossy(&e.msg))),
        }
        let file = host::PROJECT_FILE;
        if named.is_empty() {
            let says = match why.as_deref() {
                Some("ENOENT") => cat![file, " is missing - the boot read set is ungoverned"],
                Some(w) => cat![file, " is here and cannot be read (", w, if w == "ENOTREG" { ": not a regular file" } else { "" }, ") - the boot read set is ungoverned"],
                None => cat![file, " carries no boot-tier0 marker - the boot read set is ungoverned"],
            };
            self.row("budget", WARN, says, &[]);
            return;
        }
        let (mut total, mut missing, mut unreadable) = (0.0f64, Vec::new(), Vec::new());
        for n in &named {
            match files::stat(&join(&self.root, n)) {
                Ok(m) => total += m.len() as f64,
                Err(e) if e.code.as_deref() == Some("ENOENT") => missing.push(n.clone()),
                Err(e) => unreadable.push(cat![n, " (", e.code.clone().unwrap_or_else(|| text::lossy(&e.msg)), ")"]),
            }
        }
        // the --fast report is injected into every session, so it is tier 0: the previous run's size, labelled
        let state = doc_json(&under(&self.root, &[".boot-state.json"]));
        let reported = state.as_ref().and_then(|s| s.at("reportBytes")).filter(|v| v.truthy()).and_then(crate::json::Value::number).filter(|n| !n.is_nan()).unwrap_or(0.0);
        total += reported;
        let pct = text::round(total / TIER0 * 100.0); // no panic: a float division
        let gone = !missing.is_empty() || !unreadable.is_empty();
        let level = if gone || total > TIER0 {
            RED
        } else if total > TIER0 * 0.85 {
            WARN
        } else {
            OK
        };
        let says = if gone {
            let mut parts = Vec::new();
            if !missing.is_empty() {
                parts.push(cat!["tier 0 names ", join_all(&missing, ", "), ", which do not exist"]);
            }
            if !unreadable.is_empty() {
                parts.push(cat!["tier 0 names ", join_all(&unreadable, ", "), ", which are here and cannot be read"]);
            }
            join_all(&parts, " - ")
        } else {
            cat![
                "tier 0 is ",
                total,
                " B of 28000 (",
                pct,
                "%, ~",
                text::round(total / BYTES_PER_TOKEN), // no panic: a float division
                " tokens) across ",
                join_all(&named, " + "),
                if reported != 0.0 { cat![" + ", reported, " B of injected report"] } else { text::j(" (report size not yet recorded)") },
                if total > TIER0 { " - split it or cut it; raising the cap is not a fix" } else { "" }
            ]
        };
        self.row("budget", level, says, &[]);
    }

    // ── 4. does STATUS.md still describe the code, or does it predate it? ───────────────────────────────────────────

    pub fn status(&mut self) {
        let p = under(&self.root, &["STATUS.md"]);
        // absent only on ENOENT, by the read itself
        let mut gone = false;
        match read_doc_text(&p) {
            Ok(t) => self.status_text = t,
            Err(e) => {
                let code = e.code.clone().unwrap_or_else(|| text::lossy(&e.msg));
                if code == "ENOENT" {
                    gone = true;
                } else {
                    self.status_unreadable = text::j(&code);
                }
            }
        }
        if gone {
            self.row("status", WARN, text::j("STATUS.md absent - nothing states what is OPEN"), &[]);
            return;
        }
        if !self.status_unreadable.is_empty() {
            let says = cat![
                "STATUS.md is here and UNREADABLE (",
                &self.status_unreadable,
                ") - nothing can read what is OPEN, nor the NEXT the last close handed on; ",
                remedy(&text::lossy(&self.status_unreadable), &p),
                " before acting on anything"
            ];
            self.row("status", RED, says, &[]);
            return;
        }
        let stamp = headed(&self.status_text).unwrap_or_else(|| text::j("undated"));
        let doc = mtime(&p).unwrap_or(f64::NAN);
        let (mut newest, mut newest_file, mut oldest) = (0.0f64, "", f64::INFINITY);
        // deliberately not bin/boot.mjs: it is not the bus
        for rel in ["bin/comm.mjs", "install.mjs", "test/attack.mjs", "test/selftest.mjs"] {
            let Some(mt) = mtime(&join(&self.root, &text::j(rel))) else { continue };
            if mt > newest {
                newest = mt;
                newest_file = rel;
            }
            if mt < oldest {
                oldest = mt;
            }
        }
        // a fresh checkout is not a stale STATUS: when all were written within the same two seconds mtimes say nothing
        const CHECKOUT_MS: f64 = 2000.0;
        let uniform = oldest.is_finite() && newest - oldest < CHECKOUT_MS && (doc - newest).abs() < CHECKOUT_MS;
        let stale = !uniform && newest > doc + CHECKOUT_MS;
        let next = sections(&self.status_text).into_iter().find(|s| next_heading(s));
        self.next_text = next.map_or_else(Js::new, |s| {
            let from = s.iter().position(|&c| c == 10).map_or(0, |i| i + 1);
            text::trim(s.get(from..).unwrap_or_default())
        });
        let tail = if stale {
            cat![" - but ", newest_file, " is newer by ", age(newest - doc), ": read it as a claim"]
        } else if uniform {
            text::j(" - every file here was written within the same 2 s: this is a fresh checkout and mtimes say nothing")
        } else {
            text::j(" - newer than the code it describes")
        };
        self.row("status", if stale { WARN } else { OK }, cat!["headed ", stamp, tail], &[]);
    }
}

/// `chmod u+r` only when it can work; else what names the part at fault.
pub fn remedy(code: &str, p: &[u16]) -> Js {
    if code == "ENOTREG" {
        let kind = files::stat(p).map_or("not a regular file", |m| doc_kind(&m));
        return cat!["it is ", kind, ", not a file (ls -l STATUS.md shows its type): remove it and restore the file (git restore STATUS.md)"];
    }
    if let Ok(m) = files::stat(p) {
        use std::os::unix::fs::MetadataExt;
        if code == "EACCES" && Some(m.uid()) == crate::registry::uid() && m.mode() & 0o400 == 0 {
            return text::j("restore its read bit (chmod u+r STATUS.md)");
        }
    }
    text::j("find what blocks it (namei -l STATUS.md: each path component, its type, mode and owner)")
}

fn status_said(status: Option<i32>) -> Js {
    status.map_or_else(|| text::j("null"), |s| cat![s])
}

/// `/(\d+) private word/`, as a number, 0 for none.
fn private_words(said: &[u16]) -> f64 {
    let mut from = 0;
    while let Some(i) = find(said, " private word", from) {
        let head = said.get(..i).unwrap_or_default();
        let n = head.iter().rev().take_while(|&&c| digit(c)).count();
        if n > 0 {
            return text::to_number(head.get(head.len() - n..).unwrap_or_default());
        }
        from = i + 1;
    }
    0.0
}

/// `/and (\d+) (?:tracked|staged) file\(s\) were NOT read \(([^)]*)\)/`
fn unread_files(said: &[u16]) -> Option<(Js, Js)> {
    let mut from = 0;
    while let Some(i) = find(said, "and ", from) {
        from = i + 1;
        let (n, after) = digits(said, i + 4);
        if n.is_empty() {
            continue;
        }
        let rest = said.get(after..).unwrap_or_default();
        let lead = [" tracked file(s) were NOT read (", " staged file(s) were NOT read ("].iter().find(|w| text::starts_with(rest, w));
        let Some(lead) = lead else { continue };
        let why = rest.get(text::j(lead).len()..).unwrap_or_default();
        if let Some(end) = why.iter().position(|&c| c == u16::from(b')')) {
            return Some((n.to_vec(), why.get(..end).unwrap_or_default().to_vec()));
        }
    }
    None
}

/// `.replace(/^✗ leak-check UNREAD \([^)]*\): /, "")`
fn unread_lead(line: &[u16]) -> &[u16] {
    let lead = text::j("✗ leak-check UNREAD (");
    let Some(rest) = line.strip_prefix(lead.as_slice()) else { return line };
    let Some(end) = rest.iter().position(|&c| c == u16::from(b')')) else { return line };
    rest.get(end + 1..).and_then(|r| r.strip_prefix(text::j(": ").as_slice())).unwrap_or(line)
}

/// `.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")`, as far as a line that holds code is concerned.
fn without_comments(t: &[u16]) -> Js {
    let mut plain = Js::with_capacity(t.len());
    let mut i = 0;
    while i < t.len() {
        if is(t, i, '/') && is(t, i + 1, '*') {
            if let Some(end) = find(t, "*/", i + 2) {
                i = end + 2;
                continue;
            }
        }
        plain.extend(unit(t, i));
        i += 1;
    }
    let mut out = Js::with_capacity(plain.len());
    let mut from = 0;
    while from <= plain.len() {
        let len = plain.get(from..).unwrap_or_default().iter().position(|&c| is_end(c));
        let line = plain.get(from..from + len.unwrap_or(plain.len() - from)).unwrap_or_default();
        let start = line.iter().position(|&c| !text::is_space(c)).unwrap_or(line.len());
        if !(is(line, start, '/') && is(line, start + 1, '/')) {
            out.extend_from_slice(line);
        }
        match len {
            Some(n) => {
                out.extend(unit(&plain, from + n));
                from += n + 1;
            }
            None => break,
        }
    }
    out
}

/// `/\/\/\s*gate-docs:([^\n]*)/`
fn gate_docs_line(t: &[u16]) -> Option<Js> {
    let mut from = 0;
    while let Some(i) = find(t, "//", from) {
        from = i + 1;
        let rest = t.get(i + 2..).unwrap_or_default();
        let spaces = rest.iter().take_while(|&&c| text::is_space(c)).count();
        if let Some(held) = rest.get(spaces..).and_then(|r| r.strip_prefix(text::j("gate-docs:").as_slice())) {
            return Some(first_line(held).to_vec());
        }
    }
    None
}

/// `.split(/[\s,]+/).filter(Boolean)`
fn separated(s: &[u16]) -> Vec<Js> {
    s.split(|&c| text::is_space(c) || c == u16::from(b',')).filter(|p| !p.is_empty()).map(<[u16]>::to_vec).collect()
}

/// `.split(/\s+/).filter(Boolean)`
fn lines_words(s: &[u16]) -> Vec<Js> {
    s.split(|&c| text::is_space(c)).filter(|p| !p.is_empty()).map(<[u16]>::to_vec).collect()
}

/// `\bWORD\b`
fn holds_word(line: &[u16], w: &str) -> bool {
    let len = text::j(w).len();
    let mut from = 0;
    while let Some(i) = find(line, w, from) {
        let before = i.checked_sub(1).and_then(|b| unit(line, b)).is_some_and(word);
        if !before && !unit(line, i + len).is_some_and(word) {
            return true;
        }
        from = i + 1;
    }
    false
}

/// `/<!--\s*boot-tier0:([^>]*?)-->/`: what it captured, trimmed.
fn tier0_marker(t: &[u16]) -> Option<Js> {
    let mut from = 0;
    while let Some(i) = find(t, "<!--", from) {
        from = i + 1;
        let mut at = i + 4;
        while unit(t, at).is_some_and(text::is_space) {
            at += 1;
        }
        let Some(rest) = t.get(at..).and_then(|r| r.strip_prefix(text::j("boot-tier0:").as_slice())) else { continue };
        let Some(end) = find(rest, "-->", 0) else { continue };
        let held = rest.get(..end).unwrap_or_default();
        if !held.contains(&u16::from(b'>')) {
            return Some(text::trim(held));
        }
    }
    None
}

/// `/^#\s*STATUS.*?(\d{4}-\d{2}-\d{2})/m`
fn headed(t: &[u16]) -> Option<Js> {
    for start in line_starts(t) {
        if !is(t, start, '#') {
            continue;
        }
        let mut at = start + 1;
        while unit(t, at).is_some_and(text::is_space) {
            at += 1;
        }
        if !t.get(at..).is_some_and(|r| text::starts_with(r, "STATUS")) {
            continue;
        }
        let mut i = at + 6;
        while i < t.len() && !is_end(unit(t, i).unwrap_or(0)) {
            if let Some(d) = date_text(t, i) {
                return Some(d);
            }
            i += 1;
        }
    }
    None
}

/// `\d{4}-\d{2}-\d{2}` at `i`.
fn date_text(t: &[u16], i: usize) -> Option<Js> {
    let part = t.get(i..i + 10)?;
    let ok = part.iter().enumerate().all(|(k, &c)| if k == 4 || k == 7 { c == u16::from(b'-') } else { digit(c) });
    ok.then(|| part.to_vec())
}

/// `s.split(/^## /m)`
pub fn sections(t: &[u16]) -> Vec<Js> {
    let mut out = Vec::new();
    let mut from = 0;
    for start in line_starts(t) {
        if start >= from && t.get(start..).is_some_and(|r| text::starts_with(r, "## ")) {
            out.push(t.get(from..start).unwrap_or_default().to_vec());
            from = start + 3;
        }
    }
    out.push(t.get(from..).unwrap_or_default().to_vec());
    out
}

/// `/^\s*▶\s*NEXT\b/`
fn next_heading(s: &[u16]) -> bool {
    let rest = trim_start(s);
    let Some(rest) = rest.strip_prefix(text::j("▶").as_slice()) else { return false };
    let rest = trim_start(rest);
    rest.strip_prefix(text::j("NEXT").as_slice()).is_some_and(|after| !after.first().is_some_and(|&c| word(c)))
}
