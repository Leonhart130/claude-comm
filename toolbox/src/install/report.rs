//! The run itself: the program in front of the hook, the bus, the README, each agent's files, git's rule, and what is said
//! at the end. Every write in install.mjs's order: a run that stops half way leaves what Node's would.

use super::{moved, nested};
use super::{join, kit, random_hex, read_json, real, shq, trace, trace_set, Cfg, Ended, Kit, Run, Say};
use crate::config;
use crate::host::{self, Setup, SkillAt, Wanted};
use crate::json::{self, Obj, Value};
use crate::names::{REMOVE_LINE, WRITE_LINE};
use crate::text::{self, Js};
use crate::{files, ours, paths, registry, relay_due, time, usage, Fail};
use std::os::unix::fs::PermissionsExt;
use std::time::Duration;

/// `String(v)` in a template, `undefined` and all.
fn shown(v: Option<&Value>) -> Result<Js, Fail> {
    registry::string(v)
}

/// `--release <label>`: a CHANGELOG entry stamped with the print of the bytes, and read back.
pub fn release(kit: &Kit, say: &mut Say, label: Option<&[u16]>) -> Ended {
    let Some(label) = label.filter(|l| !l.is_empty()) else {
        say.err(&text::j("\u{2717} --release needs a label, e.g. --release 2026-09-06.1"));
        return Ok(2);
    };
    let file = kit.changelog();
    let rs = kit.releases();
    if rs.iter().any(|r| r.label == label) {
        say.err(&cat!["\u{2717} ", label, " is already in ", file]);
        return Ok(2);
    }
    let print = kit.bus_print()?;
    if let Some(top) = rs.first().filter(|r| r.print == print) {
        say.err(&cat!["\u{2717} the bus has not changed since ", top.label, " (print ", print, ") \u{2014} a release note for identical bytes says nothing"]);
        return Ok(2);
    }
    let mut before = Js::new();
    match files::stat(&file) {
        Ok(m) if !m.is_file() => {
            say.err(&cat!["\u{2717} ", file, " is not a regular file - nothing was written"]);
            return Ok(2);
        }
        Ok(_) => match files::read_text(&file) {
            Ok(t) => before = t,
            Err(e) if e.code.as_deref() == Some("ENOENT") => {}
            Err(e) => {
                let code = e.code.map_or_else(|| e.msg.clone(), |c| text::j(&c));
                say.err(&cat!["\u{2717} ", file, " could not be read (", code, ") - nothing was written"]);
                return Ok(2);
            }
        },
        Err(e) if e.code.as_deref() == Some("ENOENT") => {}
        Err(e) => {
            let code = e.code.map_or_else(|| e.msg.clone(), |c| text::j(&c));
            say.err(&cat!["\u{2717} ", file, " could not be read (", code, ") - nothing was written"]);
            return Ok(2);
        }
    }
    let lead = text::j("\n## ");
    let head = before.windows(lead.len()).position(|w| w == lead.as_slice()); // no panic: the lead is written here, not empty
    let (preamble, rest) = match head {
        Some(at) => (before.get(..at + 1).unwrap_or_default().to_vec(), before.get(at + 1..).unwrap_or_default().to_vec()),
        None => {
            let trimmed = before.iter().rposition(|&c| !text::is_space(c)).map_or(0, |i| i + 1);
            (cat![before.get(..trimmed).unwrap_or_default(), "\n"], Js::new())
        }
    };
    let today = time::to_iso(time::now_ms());
    let entry = cat!["## ", label, " \u{2014} bus print `", print, "` \u{2014} ", today.get(..10).unwrap_or_default(), "\n\n- WRITE WHAT CHANGED FOR THE AGENT READING THIS, not what changed in the code.\n\n"];
    files::write(&file, &cat![preamble, "\n", entry, rest])?;
    let back = kit.releases().into_iter().next();
    if !back.is_some_and(|b| b.label == label && b.print == print) {
        files::write(&file, &before)?;
        say.err(&cat!["\u{2717} '", label, "' was written and could NOT be read back \u{2014} ", file, " left unchanged."]);
        say.err(&text::j("  A release label must be ONE token: no spaces, no dashes of its own (e.g. 2026-09-07.1)."));
        say.err(&text::j("  Put the description in the body underneath, where a field agent actually reads it."));
        return Ok(2);
    }
    say.log(&cat!["\u{2713} ", label, " stamped with print ", print, " in ", file, "\n  Now replace its placeholder line with what changed for a field agent.\n  Spell every command `node .comm/bin/<tool>.mjs`: the only form the hook rewrites to each agent's folder.\n  Each agent is handed the body whole up to ", kit::NOTE_BODY_MAX, " characters as you write them (the per-folder rewrite is not counted); over it, it is cut with a pointer to this file, and the gate (A136) reddens."]);
    Ok(0)
}

/// What `\s{n,}` eats from `at`, when at least `n`: where it ends.
fn spaces(line: &[u16], at: usize, n: usize) -> Option<usize> {
    let run = line.get(at..)?.iter().take_while(|&&c| text::is_space(c)).count();
    (run >= n).then_some(at + run)
}

/// `^ \*\s{n,}` of a header's line: where what follows starts.
fn star(line: &[u16], n: usize) -> Option<usize> {
    if !line.starts_with(&text::j(" *")) {
        return None;
    }
    spaces(line, 2, n)
}

/// `\S*bin\/[\w-]+\.mjs` from `at`.
fn tool_path(line: &[u16], at: usize) -> bool {
    let word = |c: u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let run = line.get(at..).unwrap_or_default();
    let end = run.iter().position(|&c| text::is_space(c)).unwrap_or(run.len());
    let run = run.get(..end).unwrap_or_default();
    let bin = text::j("bin/");
    run.windows(bin.len()).enumerate().filter(|(_, w)| *w == bin.as_slice()).any(|(i, _)| { // no panic: the word is written here
        let rest = line.get(at + i + bin.len()..).unwrap_or_default();
        let name = rest.iter().take_while(|&&c| word(c)).count();
        name > 0 && rest.get(name..).is_some_and(|r| r.starts_with(&text::j(".mjs")))
    })
}

/// A tool's usage lines, as its `--help` prints them.
fn usage_lines(src: &[u16]) -> Vec<Js> {
    let node = text::j("node ");
    text::split(src, '\n')
        .filter(|l| star(l, 2).is_some_and(|at| l.get(at..).is_some_and(|r| r.starts_with(&node)) && tool_path(l, at + node.len())))
        .map(|l| {
            let at = star(l, 1).unwrap_or(0);
            let rest = l.get(at..).unwrap_or_default();
            let after = |p: &str| rest.strip_prefix(text::j(p).as_slice());
            match after("node .comm/bin/").or_else(|| after("node bin/")) {
                Some(more) => cat!["node .comm/bin/", more],
                None => rest.to_vec(),
            }
        })
        .collect()
}

/// A tool's `.comm/config.json` lines, each with its continuation.
fn setting_lines(src: &[u16]) -> Vec<Js> {
    let ls: Vec<&[u16]> = text::split(src, '\n').collect();
    let key = text::j(".comm/config.json");
    let head = |l: &[u16]| {
        star(l, 2).is_some_and(|at| l.get(at..).and_then(|r| r.strip_prefix(key.as_slice())).is_some_and(|r| r.first().is_some_and(|&c| text::is_space(c))))
    };
    let more = |l: &[u16]| {
        let deep = star(l, 20).is_some_and(|at| at < l.len());
        let other = star(l, 1).is_some_and(|at| {
            let rest = l.get(at..).unwrap_or_default();
            rest.starts_with(&text::j("node ")) || rest.starts_with(&text::j(".comm/"))
        });
        deep && !other
    };
    let mut out = Vec::new();
    for (i, l) in ls.iter().enumerate() {
        if !head(l) {
            continue;
        }
        out.push(l.get(star(l, 1).unwrap_or(0)..).unwrap_or_default().to_vec());
        for next in ls.iter().skip(i + 1).take_while(|l| more(l)) {
            out.push(next.strip_prefix(text::j(" *  ").as_slice()).unwrap_or(next).to_vec());
        }
    }
    out
}

/// `REFERENCE(here)`: every command and setting, from the tools being installed.
fn reference(kit: &Kit) -> Result<Js, Fail> {
    let comm = kit.path(&["bin", "comm.mjs"]);
    let help = ours::answer(&comm, &[&text::j("help")], &kit.here, Duration::from_secs(600));
    let help: Vec<Js> = match help {
        Some(said) => text::split(&text::trim(&said), '\n')
            .map(|l| {
                let at = spaces(l, 0, 0).unwrap_or(0);
                let rest = l.get(at..).unwrap_or_default();
                match rest.strip_prefix(text::j("comm ").as_slice()).filter(|r| r.first().is_some_and(|&c| (u16::from(b'a')..=u16::from(b'z')).contains(&c))) {
                    Some(after) => cat![l.get(..at).unwrap_or_default(), "node .comm/bin/comm.mjs ", after],
                    None => l.to_vec(),
                }
            })
            .collect(),
        None => vec![text::j("(comm help could not be read)")],
    };
    let mut lines: Vec<Js> = Vec::new();
    for l in include_str!("texts/reference-head.txt").split('\n') {
        if l == "{{help}}" {
            lines.extend(help.iter().cloned());
        } else {
            lines.push(text::j(l));
        }
    }
    let read = |t: &str| files::read_text(&kit.path(&["bin", &format!("{t}.mjs")]));
    let block = |t: &str, found: Vec<Js>, lines: &mut Vec<Js>| {
        lines.push(cat!["**", t, "**"]);
        lines.push(Js::new());
        lines.push(text::j("```"));
        lines.extend(found);
        lines.push(text::j("```"));
        lines.push(Js::new());
    };
    for t in kit::CLI_TOOLS.split('\n') {
        let found = usage_lines(&read(t)?);
        block(t, found, &mut lines);
    }
    lines.extend(include_str!("texts/reference-settings.txt").split('\n').map(text::j));
    for t in kit::CLI_TOOLS.split('\n') {
        let found = setting_lines(&read(t)?);
        if !found.is_empty() {
            block(t, found, &mut lines);
        }
    }
    Ok(text::join(&lines, "\n"))
}

/// The README of `.comm/`: what every project is told, its paths filled in.
fn notice(kit: &Kit, file_root: &[u16]) -> Js {
    let here = &kit.here;
    super::fill(host::project().notice, |key| match key {
        "here" => Some(here.clone()),
        "shq_install" => Some(shq(&cat![here, "/install.mjs"])),
        "shq_root" => Some(shq(file_root)),
        _ => None,
    })
}

/// A line of `.gitignore` that already keeps `.comm` out: `^\.comm\/?$`, multiline.
fn ignores_comm(gi: &[u16]) -> bool {
    gi.split(|&c| matches!(c, 0x0a | 0x0d | 0x2028 | 0x2029)).any(|l| text::eq(l, ".comm") || text::eq(l, ".comm/"))
}

/// `s.replace(/\n*$/, "\n")`
fn one_newline(s: &[u16]) -> Js {
    let end = s.iter().rposition(|&c| c != u16::from(b'\n')).map_or(0, |i| i + 1);
    cat![s.get(..end).unwrap_or_default(), "\n"]
}

/// `gi ? gi.replace(/\n*$/, "\n") + "\n" : ""`
fn before_block(s: &[u16]) -> Js {
    if s.is_empty() {
        Js::new()
    } else {
        cat![one_newline(s), "\n"]
    }
}

/// Written as every file is, mode 755; one kept is left as it is.
fn write_program(run: &mut Run, program: &[u16], bytes: &[u8]) -> Result<(), Fail> {
    // a plain file first: a FIFO there is never read, and a link is not what this writes
    let same = files::lstat(program).is_some_and(|m| m.is_file() && m.permissions().mode() & 0o777 == 0o755) && files::read(program).is_ok_and(|b| b == bytes);
    if same {
        run.results.ok.push(program.to_vec());
        return Ok(());
    }
    if run.check {
        run.results.drift.push(program.to_vec());
        return Ok(());
    }
    trace(WRITE_LINE, program);
    let tmp = cat![program, ".tmp-", random_hex()];
    let done = write_bytes(&tmp, bytes)
        .and_then(|()| std::fs::set_permissions(files::os(&tmp), std::fs::Permissions::from_mode(0o755)).map_err(|e| files::failed(&e, "chmod", Some(&tmp), None)))
        .and_then(|()| files::rename(&tmp, program));
    if let Err(e) = done {
        let _ = files::remove(&tmp);
        return Err(e);
    }
    run.results.wrote.push(program.to_vec());
    Ok(())
}

fn write_bytes(p: &[u16], bytes: &[u8]) -> Result<(), Fail> {
    std::fs::write(files::os(p), bytes).map_err(|e| files::failed(&e, "open", Some(p), None))
}

/// `removed`, `retired but not ours`, `stuck`: the tools no longer shipped.
fn retire(run: &mut Run, comm_dir: &[u16]) -> usize {
    let (mut kept, mut gone, mut stuck): (Vec<Js>, Vec<Js>, Vec<Js>) = (Vec::new(), Vec::new(), Vec::new());
    for line in kit::RETIRED.split('\n') {
        let mut words = line.split(' ');
        let Some(file) = words.next() else { continue };
        let theirs: Vec<&str> = words.collect();
        let p = join(comm_dir, &["bin", file]);
        let done = (|| -> Result<(), Fail> {
            let m = std::fs::symlink_metadata(files::os(&p)).map_err(|e| files::failed(&e, "lstat", Some(&p), None))?;
            let ours = m.is_file() && theirs.contains(&super::short(&files::read(&p)?, 16).as_str());
            if !ours {
                kept.push(p.clone());
            } else if run.check {
                run.results.drift.push(p.clone());
            } else {
                files::remove(&p)?; // a second install at the same moment took it first
                gone.push(p.clone());
            }
            Ok(())
        })();
        if let Err(e) = done {
            if e.code.as_deref() != Some("ENOENT") {
                let why = e.code.map_or_else(|| e.msg.clone(), |c| text::j(&c));
                stuck.push(cat![run.short(&p), " (", why, ")"]);
            }
        }
    }
    let listed = |run: &Run, list: &[Js]| text::join(&list.iter().map(|p| run.short(p)).collect::<Vec<_>>(), ", ");
    if !gone.is_empty() {
        let said = cat!["  removed: ", listed(run, &gone), " - no longer shipped"];
        run.say.log(&said);
    }
    if !kept.is_empty() {
        let said = cat!["  \u{26a0} no longer shipped, and LEFT: not bytes this installer wrote: ", listed(run, &kept)];
        run.say.err(&said);
    }
    if !stuck.is_empty() {
        run.say.err(&cat!["  \u{26a0} no longer shipped, and STILL THERE: could not be read or removed: ", text::join(&stuck, ", ")]);
    }
    stuck.len()
}

/// `git ls-files -- .comm`, asked when the project is inside a repository.
fn git_notice(run: &mut Run) {
    let mut d = run.root.clone();
    let mut inside_git = false;
    loop {
        if files::exists(&join(&d, &[".git"])) {
            inside_git = true;
            break;
        }
        let up = paths::dirname(&d);
        if up == d {
            break;
        }
        d = up;
    }
    if !inside_git {
        return;
    }
    let g = ours::git(&["ls-files", "--", ".comm"], &run.root, Duration::from_secs(5));
    if g.status != Some(0) || g.error.is_some() {
        let why = match &g.error {
            Some(e) => text::j(e),
            None => cat!["git ls-files exited ", g.status.map_or_else(|| text::j("null"), |s| text::j(&s.to_string()))],
        };
        run.say.err(&cat!["\n\u{26a0} ", toolbox_name!(), ": git could not be asked whether .comm/ is committed here (", why, ")."]);
        run.say.err(&text::j("  That is NOT the same answer as \"nothing is committed\" - this question is unanswered."));
    }
    let said = text::from_bytes(&g.stdout);
    let tracked: Vec<&[u16]> = text::split(&said, '\n').filter(|l| !l.is_empty()).collect();
    if !tracked.is_empty() {
        run.say.err(&cat!["\n\u{26a0} ", toolbox_name!(), ": ", tracked.len(), " file(s) of LIVE BUS STATE are committed to this project's git:"]);
        for t in tracked.iter().take(6) {
            run.say.err(&cat!["    ", *t]);
        }
        if tracked.len() > 6 {
            run.say.err(&cat!["    \u{2026} and ", tracked.len() - 6, " more"]);
        }
        run.say.err(&text::j("  .comm/ changes every turn and is per-machine. Fix, keeping every file on disk:"));
        run.say.err(&text::j("    git rm -r --cached .comm/   &&   echo '.comm/' >> .gitignore"));
    }
}

/// The agents of a folder that one program's files are for, in the roster's order.
fn folder_ids(entries: &[(Js, Js)], cfg: &Cfg, root: &[u16], agent_root: &[u16], folder: &str) -> Vec<Js> {
    entries
        .iter()
        .filter(|(a, rel)| config::resolve(&[root, rel]) == agent_root && host::setup_of(registry::program_for(Some(&cfg.value), a)).folder() == folder)
        .map(|(a, _)| a.clone())
        .collect()
}

fn below(agent_root: &[u16], setup: &dyn Setup, file: &[&str]) -> Js {
    let mut parts = vec![setup.folder()];
    parts.extend_from_slice(file);
    join(agent_root, &parts)
}

/// One agent's settings: read, merged, written. Err: this agent is skipped, and said.
#[allow(clippy::too_many_arguments)]
fn settings(run: &mut Run, cfg: &Cfg, setup: &dyn Setup, ids: &[Js], agent_root: &[u16], status_path: &[u16], user_has_own: bool) -> Result<(), Fail> {
    // from the folder as it really is to the project as it really is: a shell's `..` is the filesystem's
    let there = real(agent_root).map_err(|code| Fail::coded(cat![code, ": cannot be resolved, realpath '", agent_root, "'"], code))?;
    let to_root = paths::relative(&there, &run.file_root);
    // a "program" nobody can read narrows nothing
    let every_tool = ids.iter().any(|a| {
        let value = Some(&cfg.value);
        match registry::program_for(value, a) {
            None => relay_due::at_only(value.and_then(|c| c.at("relay")), a).is_some(),
            Some(_) => relay_due::threshold_of(value, a).is_some(),
        }
    });
    let found = read_json(status_path)?.unwrap_or_else(|| Value::Obj(Obj::new()));
    let usage = cfg.value.at("usage").filter(|u| u.truthy());
    let status = matches!(usage.and_then(|u| u.at("statusLine")), Some(Value::Bool(true)));
    let merged = setup.settings(found, &Wanted { every_tool, to_root: &to_root, status, user_has_own })?;
    let mut said = json::stringify(&merged, 2).ok_or_else(|| Fail::said("Maximum call stack size exceeded"))?;
    said.push(u16::from(b'\n'));
    run.write(status_path, &said)
}

/// `visit(f)`: what a file imports first, then the file.
fn visit(kit: &Kit, names: &[&str], f: &str, stack: &mut Vec<String>, order: &mut Vec<String>) -> Result<(), Fail> {
    if order.iter().any(|o| o == f) || stack.iter().any(|o| o == f) {
        return Ok(());
    }
    let src = text::lossy(&files::read_text(&kit.path(&["bin", f]))?);
    for d in kit::local_imports(&src).into_iter().filter(|d| names.contains(&d.as_str())) {
        stack.push(f.to_string());
        visit(kit, names, &d, stack, order)?;
        stack.pop();
    }
    order.push(f.to_string());
    Ok(())
}

/// Keep the project's formatter off the files we generate, where one is configured.
fn prettier(run: &mut Run, setup: &dyn Setup, agent_root: &[u16]) -> Result<(), Fail> {
    let there = ["prettier.config.js", "prettier.config.mjs", ".prettierrc", ".prettierrc.json", ".prettierrc.js"]
        .iter()
        .any(|f| files::exists(&join(agent_root, &[f])))
        || files::exists(&join(agent_root, &[".prettierignore"]));
    if !there {
        return Ok(());
    }
    let pi_path = join(agent_root, &[".prettierignore"]);
    let pi = if files::exists(&pi_path) { files::read_text(&pi_path)? } else { Js::new() };
    let lines: Vec<Js> = text::split(&pi, '\n').map(text::trim).collect();
    let wanted: Vec<&str> = setup.ignored().into_iter().filter(|l| !lines.iter().any(|x| text::eq(x, l))).collect();
    if wanted.is_empty() {
        run.results.ok.push(pi_path);
    } else if run.check {
        run.results.drift.push(pi_path);
    } else {
        let wanted: Vec<Js> = wanted.iter().map(|l| text::j(l)).collect();
        let said = cat![before_block(&pi), concat!("# ", bus_name!(), " writes these; formatting them makes them drift and fails `prettier --check`\n"), text::join(&wanted, "\n"), "\n"];
        files::write(&pi_path, &said)?;
        run.results.wrote.push(pi_path);
    }
    Ok(())
}

/// What `--check` says and what an install says, after section 2.
pub fn install(kit: &Kit, run: &mut Run, cfg: &mut Cfg, comm_dir: &[u16], cfg_path: &[u16]) -> Ended {
    let program = join(comm_dir, &["bin", "comm-hook"]);
    let has_hook = kit.has_hook();
    let built_at = has_hook.then(|| kit.built_program());
    let mut late: Vec<Js> = Vec::new();
    let mut program_print = |p: &[u16]| {
        let (print, was_late) = kit.program_print(p);
        if was_late {
            late.push(p.to_vec());
        }
        print
    };
    let built_print = built_at.as_deref().and_then(&mut program_print);
    let built_bytes = match (&built_print, &built_at) {
        (Some(_), Some(at)) => files::read(at)?, // read beside its answer: a build can end while this run goes on
        _ => Vec::new(),
    };
    let program_there = files::lstat(&program).is_some();
    let kept_print = if program_there { program_print(&program) } else { None };
    let why_not = |p: &[u16]| text::j(if late.iter().any(|l| l == p) { "gave no answer in 2 s" } else { "does not answer for the code installed here" });
    if program_there && kept_print.is_none() {
        // BEFORE any Node file is written: an old program in front of new Node code is the silent fault
        if run.check {
            if built_print.is_none() {
                run.results.drift.push(program.clone());
            }
        } else {
            let mut mine = true;
            match files::remove(&program) {
                Ok(()) => {
                    if trace_set() {
                        trace(REMOVE_LINE, &program);
                    }
                }
                Err(e) => {
                    mine = false;
                    if e.code.as_deref() != Some("ENOENT") {
                        let code = e.code.map_or_else(|| e.msg.clone(), |c| text::j(&c));
                        run.say.err(&cat!["\u{2717} ", toolbox_name!(), ": ", program, " ", why_not(&program), " and cannot be removed (", code, "): no file of the bus was written. Remove it, then re-run."]);
                        return Ok(1);
                    }
                }
            }
            if mine && built_print.is_none() {
                run.say.log(&cat!["  removed: .comm/bin/comm-hook - it ", why_not(&program), "; the tool-call hook goes on without it"]);
            }
        }
    }
    if let Some(at) = built_at.as_ref().filter(|at| !run.check && built_print.is_none() && kept_print.is_none() && files::exists(at)) {
        run.say.log(&cat!["  \u{26a0} not taken: the comm-hook built in hook/target - it ", why_not(at), ". Build it again (node hook/build.mjs), then re-run; the tool-call hook goes on without it"]);
    }

    if !run.check {
        files::mkdirs(&join(comm_dir, &["bin"]))?;
    }
    // EVERY FILE AFTER THE SIBLINGS IT IMPORTS, derived from the imports, and comm.mjs last when none imports it
    let names: Vec<&str> = kit::bus_files().collect();
    let mut order: Vec<String> = Vec::new();
    for f in names.iter().filter(|f| **f != "comm.mjs") {
        visit(kit, &names, f, &mut Vec::new(), &mut order)?;
    }
    if !order.iter().any(|f| f == "comm.mjs") {
        order.push("comm.mjs".to_string());
    }
    for f in &order {
        let content = files::read_text(&kit.path(&["bin", f]))?;
        run.write(&join(comm_dir, &["bin", f]), &content)?;
    }

    // THE NOTICE and the reference, and the channel it points at
    let readme = cat![notice(kit, &run.file_root), "\n\n", reference(kit)?, "\n"];
    run.write(&join(comm_dir, &["README.md"]), &readme)?;
    if !run.check && files::mkdirs(&kit.path(&["exchange", "field", "in"])).is_ok() {
        let _ = files::mkdirs(&kit.path(&["exchange", "field", "out"]));
    }

    let nested = nested::find(run, cfg)?;
    let not_ours: Vec<Js> = nested.iter().map(|n| n.id.clone()).collect();
    let dead = nested::dead(&nested);

    // section 2: per-agent stub, skill and settings
    let entries: Vec<(Js, Js)> = cfg.entries()?.into_iter().map(|(id, f)| f.path().cloned().map(|t| (id, t))).collect::<Result<_, _>>()?;
    let mut first_here: Vec<(Js, Js, &'static dyn Setup)> = Vec::new();
    let mut left: Vec<Js> = Vec::new();
    let user_has_own = host::setup_of(None).user_status();
    for (id, rel) in &entries {
        let agent_root = config::resolve(&[&run.root, rel]);
        if !files::exists(&agent_root) {
            run.results.missing.push(cat![id, " \u{2192} ", agent_root]);
            continue;
        }
        // NOT THIS PROJECT'S AGENT: nothing is written there
        if not_ours.contains(id) {
            continue;
        }
        let setup = host::setup_of(registry::program_for(Some(&cfg.value), id));
        let stub = below(&agent_root, setup, setup.stub_file());
        if !files::exists(&stub) {
            first_here.push((id.clone(), agent_root.clone(), setup));
        }
        run.write(&stub, &text::j(setup.stub()))?;
        let ids = folder_ids(&entries, cfg, &run.root, &agent_root, setup.folder());
        if ids.first() == Some(id) {
            let leader = shown(cfg.value.at("leader"))?;
            let said = cfg.value.at("leader").and_then(Value::str);
            let shared = ids.len() > 1;
            let folder = entries.iter().find(|(a, _)| Some(a) == ids.first()).map(|(_, rel)| rel.clone()).unwrap_or_default();
            let folder = if folder.is_empty() { text::j(".") } else { folder };
            let home = config::resolve(&[&run.file_root, &folder]);
            let skill = setup.skill(&SkillAt {
                ids: &ids,
                leader: &leader,
                is_leader: !shared && said.is_some_and(|l| ids.first() == Some(l)),
                has_leader: said.is_some_and(|l| ids.contains(l)),
                home: &home,
                root: &run.file_root,
                here: &kit.here,
            });
            run.write(&below(&agent_root, setup, setup.skill_file()), &skill)?;
        }
        // one unreadable agent must not abort the others, nor be reported as installed
        let status_path = below(&agent_root, setup, setup.settings_file());
        if let Err(e) = settings(run, cfg, setup, &ids, &agent_root, &status_path, user_has_own) {
            run.say.err(&cat!["  \u{2717} ", id, ": ", e.msg]);
            run.results.failed.push(status_path);
            continue;
        }
        prettier(run, setup, &agent_root)?;
        // only once the new program's files stand: a move that failed half way leaves the old arming
        moved::leave(run, cfg, &entries, id, &agent_root, &mut left);
        if !run.check {
            files::mkdirs(&join(comm_dir, &["inbox", &text::lossy(id)]))?;
        }
    }

    // section 3: keep live state out of git
    let gi_path = join(&run.root, &[".gitignore"]);
    let gi = if files::exists(&gi_path) { files::read_text(&gi_path)? } else { Js::new() };
    if ignores_comm(&gi) {
        run.results.ok.push(gi_path);
    } else if run.check {
        run.results.drift.push(gi_path);
    } else {
        files::write(&gi_path, &cat![before_block(&gi), kit::GITIGNORE])?;
        run.results.wrote.push(gi_path);
    }

    // the program after every stub: asked again, since a build or a merge can end while this run goes on
    let print_now = built_print.clone().or_else(|| kept_print.clone());
    if !run.check && print_now.is_some() {
        let moved = kit.pin_fault().unwrap_or(true) || kit.hook_print().ok() != print_now;
        if moved {
            let left = match files::remove(&program) {
                Ok(()) => text::j("is left out"),
                Err(e) if e.code.as_deref() == Some("ENOENT") => text::j("is left out"),
                Err(e) => {
                    let code = e.code.map_or_else(|| e.msg.clone(), |c| text::j(&c));
                    cat!["is STILL THERE (", code, "): remove it"]
                }
            };
            run.say.err(&cat!["\u{2717} ", toolbox_name!(), ": the code to install changed while this install ran; .comm/bin/comm-hook ", left, ". Re-run."]);
            return Ok(1);
        }
    }
    if built_print.is_some() {
        write_program(run, &program, &built_bytes)?;
    } else if kept_print.is_some() {
        run.results.ok.push(program.clone());
    }

    // REMOVAL after every stub, skill and settings file
    let stuck = retire(run, comm_dir);

    // the report
    let here = kit.here.clone();
    let sections = |run: &mut Run, cfg: &Cfg| -> Result<(), Fail> {
        nested::say(run, cfg, &nested, cfg_path, &here)?;
        nested::marks(run, &nested)
    };
    if !run.results.missing.is_empty() {
        run.say.err(&cat!["\n\u{2717} ", toolbox_name!(), ": ", run.results.missing.len(), " roster agent(s) have NO directory \u{2014} nothing was installed for them:"]);
        for m in run.results.missing.clone() {
            run.say.err(&cat!["    ", m]);
        }
        run.say.err(&text::j("  Fix .comm/config.json (or create the directory) and re-run. Mail addressed to them would queue forever."));
        sections(run, cfg)?;
        return Ok(1);
    }
    if !run.results.failed.is_empty() {
        let settings_name = host::setup_of(None).settings_file().join("/");
        run.say.err(&cat!["\n\u{2717} ", toolbox_name!(), ": ", run.results.failed.len(), " agent(s) SKIPPED \u{2014} their ", settings_name, " could not be parsed and were left untouched:"]);
        for p in run.results.failed.clone() {
            let said = cat!["    ", run.short(&p)];
            run.say.err(&said);
        }
        run.say.err(&text::j("  Every other agent was installed. Fix the JSON above and re-run."));
        sections(run, cfg)?;
        return Ok(1);
    }
    if stuck > 0 {
        let what = if run.check { "checked" } else { "written, but .comm/INSTALLED.json, which still names the version before" };
        run.say.err(&cat!["\n\u{2717} ", toolbox_name!(), ": ", stuck, " file(s) it no longer ships could not be read or removed (named above); everything else is ", what, "."]);
        run.say.err(&text::j("  Give this user the right to write in .comm/bin/ and to read what is in it, and re-run."));
        sections(run, cfg)?;
        return Ok(1);
    }
    git_notice(run);

    let installed = join(comm_dir, &["INSTALLED.json"]);
    let installer = cat!["node ", shq(&kit.path(&["install.mjs"]))];
    if run.check {
        sections(run, cfg)?;
        if !run.results.drift.is_empty() {
            run.say.err(&cat!["\u{2717} ", toolbox_name!(), ": ", run.results.drift.len(), " file(s) out of date:"]);
            for p in run.results.drift.clone() {
                let said = cat!["    ", run.short(&p)];
                run.say.err(&said);
            }
            run.say.err(&cat!["\n  fix:  ", installer, " ", shq(&run.root)]);
            return Ok(1);
        }
        if !nested.is_empty() {
            run.say.err(&cat!["\u{2717} ", toolbox_name!(), ": every file is in sync, but ", nested.len(), " roster folder(s) are not this project's agent (above)."]);
            return Ok(1);
        }
        let agents = cfg.entries()?.len();
        run.say.log(&cat!["\u{2713} ", toolbox_name!(), ": ", run.results.ok.len(), " file(s) in sync across ", agents, " agents"]);
        if kit.changelog_unreadable() {
            run.say.err(&cat!["  \u{26a0} ", kit.changelog(), " exists but no entry could be parsed - version reporting is BLIND, not quiet"]);
        }
        let rs = kit.releases();
        let print = kit.bus_print()?;
        let inst = read_json(&installed)?.filter(Value::truthy);
        let version = match &inst {
            Some(i) => cat![shown(i.at("label"))?, " (print ", shown(i.at("print"))?, ")"],
            None => text::j("unrecorded - install once to stamp it"),
        };
        let source = match rs.first() {
            Some(top) => cat![" \u{b7} source is ", top.label, " (print ", print, ")"],
            None => Js::new(),
        };
        run.say.log(&cat!["  version: ", version, source]);
        return Ok(0);
    }

    let before = read_json(&installed)?.filter(Value::truthy);
    if kit.changelog_unreadable() {
        run.say.err(&cat!["  \u{26a0} ", kit.changelog(), " exists but no entry could be parsed - this install records NO version, and that is a defect here, not an absence of history"]);
    }
    let rs = kit.releases();
    let print = kit.bus_print()?;
    // A PRINT NO RELEASE NAMES IS NOT THAT RELEASE
    let matched = rs.iter().position(|r| r.print == print);
    let current = matched.or(if rs.is_empty() { None } else { Some(0) }).and_then(|i| rs.get(i).map(|r| (i, r)));
    let label = current.map(|(_, r)| if matched.is_some() { r.label.clone() } else { cat![r.label, "+unreleased"] });
    if let Some(label) = &label {
        let mut o = Obj::new();
        o.put_str("label", label);
        o.put_str("print", &print);
        if let Some(p) = &print_now {
            o.put_str("program", p);
        }
        o.put_str("at", &time::to_iso(time::now_ms()));
        o.put_str("from", &kit.here);
        let mut said = json::stringify(&Value::Obj(o), 2).unwrap_or_default();
        said.push(u16::from(b'\n'));
        run.write(&installed, &said)?;
    }

    run.say.log(&cat!["\u{2713} ", toolbox_name!(), " installed at ", run.root]);
    let agents: Vec<Js> = cfg.entries()?.into_iter().map(|(id, _)| id).collect();
    run.say.log(&cat!["  agents:  ", text::join(&agents, ", ")]);
    let already = if run.results.ok.is_empty() { Js::new() } else { cat!["  (", run.results.ok.len(), " already current)"] };
    run.say.log(&cat!["  wrote:   ", run.results.wrote.len(), " file(s)", already]);
    if let Some(label) = &label {
        run.say.log(&cat!["  version: ", label, "  (print ", print, ")"]);
    }
    for f in cfg.faults()? {
        run.say.log(&cat!["  \u{26a0} .comm/config.json: ", f.says]);
    }

    // THE PATCH NOTES: every entry newer than what this project had
    if let Some((_, current)) = current {
        let now_at = rs.iter().position(|r| r.label == current.label).unwrap_or(0);
        let had = match &before {
            Some(b) => Some(shown(b.at("label"))?),
            None => None,
        };
        let was_at = had.as_ref().and_then(|h| {
            let h = h.strip_suffix(text::j("+unreleased").as_slice()).unwrap_or(h);
            rs.iter().position(|r| r.label == h)
        });
        let gained: &[kit::Release] = match was_at {
            None => {
                if before.is_some() {
                    rs.get(now_at..now_at + 1).unwrap_or_default()
                } else {
                    &[]
                }
            }
            Some(was) => rs.get(now_at..was).unwrap_or_default(),
        };
        if !gained.is_empty() {
            let since = had.clone().unwrap_or_else(|| text::j("your last install"));
            run.say.log(&cat!["\n  what changed since ", since, ":"]);
            for r in gained {
                run.say.log(&cat!["    ", r.label]);
                for line in text::split(&r.body, '\n').map(text::trim).filter(|l| !l.is_empty()) {
                    run.say.log(&cat!["      ", line]);
                }
            }
        }
    }
    // a bus that changed with nothing said about it
    if let Some(top) = rs.first().filter(|r| r.print != print) {
        run.say.log(&cat!["\n  \u{26a0} the bus has CHANGED since the last note (", top.label, ", print ", top.print, ") \u{2014} it now prints ", print, "."]);
        run.say.log(&cat!["    Nothing anywhere says what changed. Write it:  ", installer, " --release <label>"]);
    }
    run.say.log(&text::j("\n  settings.json + hook stubs take effect in each agent's NEXT session \u{2014}"));
    run.say.log(&text::j("  a running one has already loaded its settings."));
    run.say.log(&text::j("  .comm/bin/comm.mjs is NOT deferred: the stub re-executes it on every hook"));
    run.say.log(&text::j("  fire, so a running agent that STARTED WITH the hooks picks up this bus at its next turn end."));
    // A FIRST INSTALL UNDER A RUNNING SESSION gives it nothing until it restarts
    for (id, dir, setup) in &first_here {
        let pids = setup.running_in(dir);
        if !pids.is_empty() {
            run.say.log(&cat!["\n  \u{26a0} FIRST install for '", id, "', and a session already runs there (pid ", text::join(&pids, ", "), "): it started with\n    none of the bus's hooks - no mail is handed to it and the registry does not know it, so relay.mjs\n    refuses there - until it restarts once: ", setup.restart_by_hand(dir)]);
        }
    }
    // THRESHOLDS THAT NO SESSION OF THEIRS FEEDS
    let value = &cfg.value;
    let usage_cfg = value.at("usage");
    let reader = host::first();
    let mut unfed: Vec<Js> = Vec::new();
    for (id, rel) in &entries {
        let thresholds = usage::thresholds_for(usage_cfg, id);
        let root = config::resolve(&[&run.root, rel]);
        if thresholds.iter().any(Option::is_some) && registry::program_for(Some(value), id) != Some(host::OTHER_PROGRAM) && files::exists(&root) && !reader.feeds(&root)? {
            unfed.push(cat!["'", id, "'"]);
        }
    }
    if !unfed.is_empty() {
        let opt_in = matches!(usage_cfg.filter(|u| u.truthy()).and_then(|u| u.at("statusLine")), Some(Value::Bool(true)));
        let setup = host::setup_of(None);
        let why = if !opt_in {
            text::j("no \"statusLine\": true in .comm/config.json \"usage\"")
        } else if user_has_own {
            text::j("a person's own statusLine at user level, which a project one would hide, so none was installed")
        } else {
            cat!["a person's own statusLine in ", setup.own_status_places(), ", kept"]
        };
        let how = if !opt_in {
            cat!["    To feed them: add \"statusLine\": true to \"usage\" in ", cfg_path, ", then: ", installer, " ", shq(&run.root)]
        } else {
            text::j("    That statusLine is a person's own: only they can change it.")
        };
        run.say.log(&cat![
            "\n  \u{26a0} usage thresholds that no session of their own feeds: ", text::join(&unfed, ", "), " - ", why, ".\n",
            "    Their checks read the last reading ANY session on this machine wrote, only as fresh as that session's last turn:\n",
            "    a threshold can stay silent while the account is past it (FINDINGS.md#usage-statusline).\n", how
        ]);
    }
    // LAST, where the operator reads: the folders this install wrote nothing into
    nested::say(run, cfg, &nested, cfg_path, &kit.here)?;
    Ok(if dead { 1 } else { 0 })
}
