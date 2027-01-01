//! The session's start (the last part of `STUB`): what the agent must be told goes to the bus as notices, the one string the
//! model reads is kept under its host's bound, and the start is recorded.

use crate::comm::{self, Answer};
use crate::hook::{complain, say, Here};
use crate::host::{self, Field, Host};
use crate::json::{self, Value};
use crate::js;
use crate::registry::{self, object, said, Entry};
use crate::relay_due;
use crate::text::{self, Js};
use crate::{config, files, ours, paths, time, Fail};
use std::time::Duration;

/// What `whoami`'s neighbour, `team`, is waited for.
const TEAM_LIMIT: Duration = Duration::from_secs(5);
const GIT_LIMIT: Duration = Duration::from_secs(5);
// ONE BOUND FOR WHAT A RELEASE NOTE HANDS AN AGENT, and one for every other notice (install.mjs). The one string the model
// is handed has its host's own.
const NOTE_BODY_MAX: usize = 2400;
const NOTICE_MAX: usize = 4000;
const OTHER_MAX: usize = 2500;
const TEAM_LINE_MAX: usize = 800;

/// A mark that says a notice was given: written only once the string that shows it has been said.
struct Mark {
    file: Js,
    text: Js,
    /// the notice it stands for
    notice: usize,
}

#[derive(Default)]
struct Notices {
    said: Vec<Js>,
    marks: Vec<Mark>,
    /// the release note's place, and the words that name it when it is put off
    news: Option<(usize, Js)>,
}

fn units(s: &str) -> Js {
    text::j(s)
}

/// `s.indexOf(what, from)`
fn find(s: &[u16], what: &[u16], from: usize) -> Option<usize> {
    let rest = s.get(from..)?;
    if what.is_empty() {
        return Some(from);
    }
    rest.windows(what.len()).position(|w| w == what).map(|i| i + from) // no panic: an empty one is answered above
}

/// `s.lastIndexOf(what, from)`
fn find_last(s: &[u16], what: &[u16], from: usize) -> Option<usize> {
    let last = s.len().checked_sub(what.len())?.min(from);
    (0..=last).rev().find(|&i| s.get(i..i + what.len()) == Some(what))
}

fn high_surrogate(c: Option<&u16>) -> bool {
    c.is_some_and(|&c| (0xd800..=0xdbff).contains(&c))
}

/// The first `n` units of `s`, a surrogate pair never split.
fn pair_cut(s: &[u16], n: usize) -> &[u16] {
    let split = n > 0 && high_surrogate(s.get(n - 1));
    text::head(s, if split { n - 1 } else { n })
}

/// A text as argv and a file carry it: a lone surrogate becomes U+FFFD.
fn via_argv(s: &[u16]) -> Js {
    text::j(&text::lossy(s))
}

/// A number with a space every three figures.
fn thousands(n: usize) -> Js {
    let digits = n.to_string();
    let mut out = String::new();
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            out.push(' ');
        }
        out.push(c);
    }
    units(&out)
}

/// `x.join(a)`, `relative` as `path.relative` has it from this process's folder.
fn relative(from: &[u16], to: &[u16]) -> Js {
    paths::relative(&config::resolve(&[from]), &config::resolve(&[to]))
}

fn under(root: &[u16], parts: &[&str]) -> Js {
    config::comm_path(root, parts)
}

// ── the introduction ────────────────────────────────────────────────────────────────────────────────────────────────

/// What `team` says of the teams, this agent's place in them and the config's faults.
///
/// P3: THIS BECOMES A FUNCTION CALL (`team` of P3's library, not there yet at this commit): until then `team.mjs` is started,
/// as the stub starts it.
fn team_line(here: &Here) -> Js {
    let args = [units("--agent-root"), here.agent_root.clone()];
    let args: Vec<&[u16]> = args.iter().map(Vec::as_slice).collect();
    ours::answer(&here.tool("team.mjs"), &args, &here.agent_root, TEAM_LIMIT).map_or_else(Js::new, |said| text::trim(&said))
}

/// THE BUS INTRODUCES ITSELF at every start. None where the stub's block throws: no introduction.
fn introduction(here: &Here, who: &[u16], mut team: Js, in_team: bool) -> Option<Js> {
    let cfg = json::parse(&here.config()?)?;
    let agents = cfg.at("agents").filter(|a| a.truthy());
    let lead = if cfg.truthy() { cfg.at("leader") } else { Some(&cfg) };
    if who.is_empty() || !js::has_own(agents, who) {
        return None;
    }
    let comm = under(&here.project_root, &["bin", "comm.mjs"]);
    let cmd = cat!["node ", relative(&here.agent_root, &comm)];
    let is = |name: &[u16]| matches!(lead, Some(Value::Str(l)) if l == name);
    let others: Vec<Js> = js::entries(agents).into_iter().map(|a| a.key).filter(|a| a != who && !is(a)).collect();
    let more = if others.len() > 12 { cat![", +", others.len() - 12] } else { Js::new() };
    let names = cat![text::join(others.get(..12).unwrap_or(&others), ", "), more];
    let chiefs = js::includes(&team, &units("You have several chiefs"));
    // the team line alone has no bound: cut where a name ends, and said where it is whole
    if team.len() > TEAM_LINE_MAX {
        let tool = relative(&here.agent_root, &under(&here.project_root, &["bin", "team.mjs"]));
        let ends = [find_last(&team, &units(", "), TEAM_LINE_MAX), find_last(&team, &units(" "), TEAM_LINE_MAX)];
        let k = ends.into_iter().flatten().fold(TEAM_LINE_MAX / 2, usize::max);
        let kept = pair_cut(&team, k);
        team = cat![kept, " … (cut: ", kept.len(), " of ", team.len(), " characters - all of it: node ", tool, " --agent-root .)"];
    }
    let leads = is(who);
    let lead_name = || js::shown(lead).ok();
    let role = if leads {
        let roster = if others.is_empty() { units("no expert on the roster yet") } else { cat!["experts: ", names] };
        let last = if in_team { ". You are the one who answers the owner." } else { ". Experts write only to you - you are the bridge between them, and the one who answers the owner." };
        cat!["the LEADER of this project's message bus - ", roster, last]
    } else {
        let last = if in_team { "." } else { ": you write to it, never to another expert." };
        cat!["an EXPERT on this project's message bus. Your leader is '", lead_name()?, "'", last]
    };
    let to = if leads {
        units("<agent>")
    } else if chiefs {
        units("<chief>")
    } else if in_team {
        units("@asker")
    } else {
        lead_name()?
    };
    let mut lines = vec![cat!["[", bus_name!(), "] You are '", who, "', ", role]];
    if !team.is_empty() {
        lines.push(team);
    }
    lines.push(cat![
        "A message is a doorbell that points at a FILE: ", cmd, " send ", to, " --ref <file> --note \"<where to read, then what is decided>\". It reaches the other session at its turn boundary.",
    ]);
    let readme = relative(&here.agent_root, &under(&here.project_root, &["README.md"]));
    lines.push(cat!["How to work with it - replying, launching an expert, restarting, the rules: the ", bus_name!(), " skill, or ", readme, "."]);
    lines.push(cat!["Your mail: ", cmd, " inbox"]);
    Some(text::join(&lines, "\n"))
}

// ── is the live bus state in git ────────────────────────────────────────────────────────────────────────────────────

/// Tracked or not is asked of git, and only under a folder that has a repository at or above it.
fn committed(here: &Here, notices: &mut Notices) {
    let mut at = here.project_root.clone();
    while !files::exists(&paths::join(&[&at, &units(".git")])) {
        let up = paths::dirname(&at);
        if up == at {
            return;
        }
        at = up;
    }
    let git = ours::git(&["ls-files", "--", ".comm"], &here.project_root, GIT_LIMIT);
    if git.status != Some(0) || git.error.is_some() {
        let how = match (&git.error, git.status) {
            (Some(e), _) => units(e),
            (None, Some(code)) => cat!["git ls-files exited ", code],
            (None, None) => units("git ls-files exited null"),
        };
        notices.said.push(cat![
            bus_name!(), ": git could not be asked whether .comm/ is committed here (", how, "). This is NOT the same as \"nothing is committed\" - the question is unanswered.",
        ]);
    }
    let out = text::from_bytes(&git.stdout);
    let tracked: Vec<&[u16]> = text::split(&out, '\n').filter(|l| !l.is_empty()).collect();
    if tracked.is_empty() {
        return;
    }
    let first = text::join(tracked.get(..3).unwrap_or(&tracked), ", ");
    let more = if tracked.len() > 3 { ", …" } else { "" };
    notices.said.push(cat![
        bus_name!(), ": ", tracked.len(), " file(s) of LIVE BUS STATE are committed to this project's git (", first, more,
        ").\n  .comm/ is inboxes, a delivery log and a start log - it changes every turn, it is per-machine, and committing it puts another agent's mail in your history.\n  Fix:  git rm -r --cached .comm/   then add a line '.comm/' to .gitignore\n  Why:  ",
        under(&here.project_root, &["README.md"]),
    ]);
}

// ── the versions ────────────────────────────────────────────────────────────────────────────────────────────────────

/// A release heading after its `## `: `(\S+) — bus print `([0-9a-f]{12})``. The label.
fn heading(s: &[u16]) -> Option<&[u16]> {
    let label = s.iter().position(|&c| text::is_space(c)).unwrap_or(s.len());
    let rest = s.get(label..)?.strip_prefix(units(" \u{2014} bus print `").as_slice())?;
    let print = rest.get(..12)?;
    let hex = print.iter().all(|&c| u8::try_from(c).is_ok_and(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)));
    (label > 0 && hex && rest.get(12) == Some(&u16::from(b'`'))).then(|| s.get(..label)).flatten()
}

/// `text.split(/^## (?=<a release heading>)/m)`
fn releases(text: &[u16]) -> Vec<&[u16]> {
    let lead = units("## ");
    let line_end = |c: Option<&u16>| matches!(c, Some(10 | 13 | 0x2028 | 0x2029));
    let mut parts = Vec::new();
    let mut from = 0;
    for i in 0..text.len() {
        let starts = i == 0 || line_end(text.get(i - 1));
        if starts && text.get(i..).is_some_and(|t| t.starts_with(&lead)) && text.get(i + 3..).is_some_and(|t| heading(t).is_some()) {
            parts.push(text.get(from..i).unwrap_or_default());
            from = i + 3;
        }
    }
    parts.push(text.get(from..).unwrap_or_default());
    parts
}

/// `JSON.parse` of `.comm/INSTALLED.json`, when it can be read.
fn installed(here: &Here) -> Option<Value> {
    registry::read_json(&under(&here.project_root, &["INSTALLED.json"])).filter(Value::truthy)
}

/// `join(mine.from, "CHANGELOG.md")`, which refuses what is no text.
fn changelog(from: Option<&Value>) -> Option<Js> {
    from.and_then(Value::str).map(|from| paths::join(&[from, &units("CHANGELOG.md")]))
}

/// A label without its `+unreleased`.
fn released(label: &[u16]) -> &[u16] {
    label.strip_suffix(units("+unreleased").as_slice()).unwrap_or(label)
}

/// IS THIS BUS OUT OF DATE, AND DOES ANYONE HERE KNOW? Said once a version.
fn out_of_date(here: &Here, notices: &mut Notices) -> Option<()> {
    let mine = installed(here)?;
    let from = mine.at("from").filter(|f| f.truthy());
    from?;
    let clog = changelog(from)?;
    let mark = under(&here.project_root, &[".update-seen"]);
    let head = files::read_text(&clog).ok().and_then(|all| releases(&all).get(1).and_then(|first| heading(first).map(<[u16]>::to_vec)));
    let seen = files::read_text(&mark).map(|s| text::trim(&s)).unwrap_or_default();
    let label = js::shown(mine.at("label")).ok()?;
    let Some(head) = head else {
        let missing = via_argv(&cat!["missing:", js::shown(from).ok()?]);
        if seen != text::trim(&missing) {
            notices.said.push(cat![
                toolbox_name!(), ": this bus is ", label, ", and I could NOT check whether it is current — ", clog, " is unreadable or gone. That is not the same as being up to date.",
            ]);
            notices.marks.push(Mark { file: mark, text: cat![missing, "\n"], notice: notices.said.len() - 1 });
        }
        return Some(());
    };
    // keyed on the label, not the print
    if head != released(&label) && seen != head {
        let installer = paths::join(&[from.and_then(Value::str)?, &units("install.mjs")]);
        notices.said.push(cat![
            toolbox_name!(), ": this project's bus is ", label, " and ", head, " is available.\n  what changed: ", clog, "\n  update:       node ", installer, " ", here.project_root,
            "\n  said once for this version, not again.",
        ]);
        notices.marks.push(Mark { file: mark, text: cat![head, "\n"], notice: notices.said.len() - 1 });
    }
    Some(())
}

/// WHAT CHANGED, TOLD TO EACH AGENT ONCE: the changelog's entry of the version installed.
fn release_note(here: &Here, notices: &mut Notices) -> Option<()> {
    let inst = installed(here)?;
    if !json::truthy(inst.at("from")) {
        return None;
    }
    let label = inst.at("label").filter(|l| l.truthy()).map_or_else(|| Some(Js::new()), |l| js::shown(Some(l)).ok())?;
    let label = released(&label).to_vec();
    let of = relative(&here.project_root, &here.agent_root);
    let of = if of.is_empty() { units("root") } else { of };
    let safe: Js = of.iter().map(|&c| if u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b)) { c } else { u16::from(b'_') }).collect();
    let seen_file = under(&here.project_root, &[]);
    let seen_file = paths::join(&[&seen_file, &cat![".seen-", safe]]);
    let seen = files::read_text(&seen_file).map(|s| text::trim(&s)).unwrap_or_default();
    if label.is_empty() || seen == label {
        return None;
    }
    let clog = changelog(inst.at("from"))?;
    let all = files::read_text(&clog).ok()?;
    let parts = releases(&all);
    let lead = cat![label, " "];
    let entry = parts.iter().find(|e| e.starts_with(&lead))?;
    // the entry is written from the project root; an expert runs from its own folder
    let bin = relative(&here.agent_root, &under(&here.project_root, &["bin"]));
    let bin = if bin.is_empty() { units(".comm/bin") } else { bin };
    let from = find(entry, &units("\n"), 0).map_or(0, |i| i + 1);
    let body = text::trim(entry.get(from..).unwrap_or_default());
    let told = |s: &[u16]| {
        let written = units("node .comm/bin/");
        let instead = cat!["node ", bin, "/"];
        let mut out = Js::new();
        let mut at = 0;
        while let Some(i) = find(s, &written, at) {
            out.extend_from_slice(s.get(at..i).unwrap_or_default());
            out.extend_from_slice(&instead);
            at = i + written.len();
        }
        out.extend_from_slice(s.get(at..).unwrap_or_default());
        out
    };
    let head = cat![toolbox_name!(), " is now ", label, " in this project - what changed for you, said once per version:\n"];
    let foot = cat!["\n  Every command, generated from the installed code: ", under(&here.project_root, &["README.md"]), " - or any tool's --help."];
    // a version the agent skipped is named
    let heads: Vec<&[u16]> = parts.iter().filter_map(|e| heading(e)).collect();
    let place = |name: &[u16]| heads.iter().position(|&h| h == name);
    let at = place(&label);
    let was = if seen.is_empty() { None } else { place(&seen) };
    let skipped: &[&[u16]] = match (at, was) {
        (Some(at), Some(was)) if was > at + 1 => heads.get(at + 1..was).unwrap_or_default(),
        _ => &[],
    };
    let skip = if !skipped.is_empty() {
        let more = if skipped.len() > 12 { cat![", +", skipped.len() - 12, " more"] } else { Js::new() };
        cat![
            "\n  Versions you skipped since your last start on ", seen, ", newest first: ", text::join(skipped.get(..12).unwrap_or(skipped), ", "), more,
            " - not repeated here; each one's note: ", clog, ", under \"## <label>\".",
        ]
    } else if !seen.is_empty() && was.is_none() {
        let one_line = text::replace_runs(&seen, text::is_space, " ");
        cat!["\n  Your last start was on ", pair_cut(&one_line, 40), ", which ", clog, " does not list: the versions since cannot be named - every note is there."]
    } else {
        Js::new()
    };
    let cut_said = |kept: usize| cat!["\n… (cut: ", thousands(kept), " of ", thousands(body.len()), " characters - the whole note: ", clog, ", \"## ", label, "\")"];
    // the rewrite's growth over the first NOTE_BODY_MAX characters bounds any kept part's
    let grow = told(text::head(&body, NOTE_BODY_MAX)).len() as f64 - body.len().min(NOTE_BODY_MAX) as f64;
    let around = head.len() as f64 + grow + skip.len() as f64 + foot.len() as f64;
    let text_kept = if body.len() > NOTE_BODY_MAX || around + body.len() as f64 > NOTICE_MAX as f64 {
        let room = NOTICE_MAX as f64 - around - cut_said(body.len()).len() as f64;
        let k = room.min(NOTE_BODY_MAX as f64).max(0.0) as usize;
        let line = find_last(&body, &units("\n"), k).filter(|&i| i as f64 > k as f64 * 0.6);
        let space = find_last(&body, &units(" "), k).filter(|&i| i as f64 > k as f64 * 0.8);
        let mut k = line.or(space).unwrap_or(k);
        if k > 0 && high_surrogate(body.get(k - 1)) {
            k -= 1;
        }
        let mut kept = text::head(&body, k);
        while kept.last().is_some_and(|&c| text::is_space(c)) {
            kept = kept.get(..kept.len() - 1).unwrap_or_default();
        }
        cat![told(kept), cut_said(kept.len())]
    } else {
        told(&body)
    };
    notices.said.push(cat![head, text_kept, skip, foot]);
    let place = notices.said.len() - 1;
    let named = if label.len() > 40 { cat![pair_cut(&label, 40), "…"] } else { label.clone() };
    notices.news = Some((place, cat!["the release note of ", named, " (read it now: ", via_argv(&clog), ", \"## ", named, "\")"]));
    notices.marks.push(Mark { file: seen_file, text: cat![label, "\n"], notice: place });
    Some(())
}

// ── the one string ──────────────────────────────────────────────────────────────────────────────────────────────────

/// A NET, NOT A BOUND: what argv would carry, its control characters out, and said when it cuts.
fn net_cut(s: &[u16], cap: usize) -> Js {
    let s: Js = via_argv(s).into_iter().filter(|&c| !(c <= 8 || (0x0b..=0x1f).contains(&c) || c == 0x7f)).collect();
    if s.len() <= cap {
        return s;
    }
    let cut_said = |k: usize| cat!["\n… (this notice cut: ", k, " of ", s.len(), " characters)"];
    let mut k = cap.saturating_sub(cut_said(cap).len());
    if k > 0 && high_surrogate(s.get(k - 1)) {
        k -= 1;
    }
    cat![text::head(&s, k), cut_said(k)]
}

/// The one string handed to the model, and how many of the notices it holds: over its host's bound the notices go, the last
/// first, replaced by a line naming them; the mail is never touched.
fn bounded(host: &dyn Host, context: &[u16], sent: &[Js], news: Option<&(usize, Js)>) -> (Js, usize) {
    let max = host.start_max();
    let tail = |k: usize| text::join(sent.get(..k).unwrap_or(sent), "\n\n");
    let ends_with_tail = |k: usize| {
        let tail = tail(k);
        context == tail || context.ends_with(&cat!["\n\n", tail])
    };
    let mut k = sent.len();
    while k > 0 && !ends_with_tail(k) {
        k -= 1;
    }
    // no notice found as it was sent: where the mail ends is unknown
    let odd = k == 0 && !sent.is_empty();
    let mail: Js = if k > 0 {
        context.get(..context.len() - tail(k).len()).unwrap_or_default().to_vec()
    } else if context.is_empty() {
        Js::new()
    } else {
        cat![context, "\n\n"]
    };
    let mut keep: Vec<&Js> = sent.iter().take(k).collect();
    let mut gone: Vec<usize> = (k..sent.len()).collect();
    let name_of = |i: usize| match news {
        Some((place, name)) if *place == i => name.clone(),
        _ => {
            let first = sent.get(i).and_then(|n| text::split(n, '\n').next()).unwrap_or_default();
            json::quote(&cat![pair_cut(first, 60), "…"])
        }
    };
    let build = |keep: &[&Js], gone: &[usize]| {
        let mut parts: Vec<Js> = keep.iter().map(|k| (*k).clone()).collect();
        if !gone.is_empty() {
            let many = if gone.len() > 1 { "s" } else { "" };
            let why = if odd {
                units("came back from the bus changed, cut or not at all, so this start cannot tell its mail from them and marks none as shown - ")
            } else {
                cat!["did not fit this start (", host.words().overflow, ", and the mail comes first) - "]
            };
            let names: Vec<Js> = gone.iter().map(|&i| name_of(i)).collect();
            parts.push(cat!["[", bus_name!(), "] ", gone.len(), " notice", many, " ", why, "said again at your next start: ", text::join(&names, "; "), "."]);
        }
        cat![mail, text::join(&parts, "\n\n")]
    };
    let mut out = if gone.is_empty() { context.to_vec() } else { build(&keep, &gone) };
    while out.len() > max && !keep.is_empty() {
        keep.pop();
        gone.insert(0, keep.len()); // no panic: 0 is always a place
        out = build(&keep, &gone);
    }
    // a mismatch never turns a string that fits into a preview
    if odd && out.len() > max {
        out = context.to_vec();
    }
    (out, keep.len())
}

// ── the start ───────────────────────────────────────────────────────────────────────────────────────────────────────

/// The registry and the start log: an instrument, which never changes a byte of what the model reads.
fn record(here: &Here, host: &dyn Host, raw: &[u8], who: &[u16]) {
    // `p` is `{}` when nothing parses; reading a key of `null` throws, and the block says nothing
    let mut p = json::parse(raw);
    if matches!(p, Some(Value::Null)) {
        return;
    }
    // what `record` takes and what the row needs of one value: read twice, a `Value` having one owner
    let source = p.as_mut().and_then(|p| match p {
        Value::Obj(o) => o.get_mut(&units(host.field(Field::Source))).map(|slot| std::mem::replace(slot, Value::Null)),
        _ => None,
    });
    let text_of = |p: &Option<Value>, field: Field| p.as_ref().and_then(|p| p.at(host.field(field))).and_then(Value::str).cloned().unwrap_or_default();
    let transcript = text_of(&p, Field::Transcript);
    let agent = if who.is_empty() { units("unnamed") } else { who.to_vec() };
    let source_text = source.as_ref().filter(|s| s.truthy()).map(|s| json::stringify(s, 0));
    let mut own_start = false;
    let mut registry_line: Option<Js> = None;
    let mut witness_why: Option<Js> = None;
    let mut start_why = units("the session registry could not be loaded, so no witness answered");
    if files::exists(&here.tool("session-registry.mjs")) {
        let sid = text_of(&p, Field::SessionId);
        let pid = registry::own_session();
        let root = Value::Str(here.project_root.clone());
        match registry::witness_start(Some(&Value::Str(sid)), Some(&root), pid) {
            Ok(w) => {
                own_start = json::truthy(w.at("own"));
                start_why = w.at("why").and_then(Value::str).cloned().unwrap_or_default();
                witness_why = Some(start_why.clone());
                if here.owns(pid) {
                    let entry = Entry { pid, transcript: Some(Value::Str(transcript.clone())), agent: Some(Value::Str(agent.clone())), source };
                    let r = registry::record(entry);
                    if !json::truthy(r.at("ok")) {
                        let why = r.at("why").and_then(Value::str).cloned().unwrap_or_default();
                        let stands = if json::truthy(r.at("invalidated")) { "" } else { ", and a previous entry may still stand" };
                        complain(&cat![bus_name!(), ": this session is NOT in the session registry (", why, "). A context reading by pid will refuse for it", stands, "."]);
                    }
                } else {
                    registry_line = Some(cat!["the session registry was NOT updated - ", start_why]);
                }
            }
            Err(e) => failed(&e),
        }
    } else {
        start_why = units("session-registry.mjs is not installed beside the bus, so no witness answered");
        complain(&cat![
            bus_name!(), ": session-registry.mjs is not installed beside the bus, so this session could not be recorded AND ANY PREVIOUS ENTRY FOR THIS PID STILL STANDS - a context reading by pid may answer for a session that has ended.",
        ]);
    }
    let mut logged = false;
    if own_start {
        match source_text {
            None => start_why = units("the payload carried no source"),
            Some(_) if transcript.is_empty() => start_why = units("the payload carried no transcript_path"),
            Some(_) if !file_name(&agent) => start_why = units("its agent name cannot be a file name"),
            Some(source) => match start_row(here, &agent, &transcript, source) {
                Ok(()) => logged = true,
                Err(e) => start_why = cat!["its row could not be written (", e.code.map_or(e.msg, |c| units(&c)), ")"],
            },
        }
    }
    // silent on the common path: else ONE line with both outcomes
    if registry_line.is_some() || !logged {
        let lead = match &registry_line {
            Some(line) => cat![line, ". This start"],
            None => units("this start"),
        };
        let outcome = if logged {
            units("IS in the start log")
        } else if registry_line.is_some() && witness_why.as_ref() == Some(&start_why) {
            units("is NOT in the start log either")
        } else {
            cat!["is NOT in the start log - ", start_why]
        };
        complain(&cat![bus_name!(), ": ", lead, " ", outcome, "."]);
    }
}

fn failed(e: &Fail) {
    complain(&cat![
        bus_name!(), ": the session registry could not be loaded (", e.msg, "), so this session could not be recorded AND ANY PREVIOUS ENTRY FOR THIS PID STILL STANDS - a context reading by pid may answer for a session that has ended.",
    ]);
}

/// `/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/` and no `..`: nothing that could leave the folder.
fn file_name(agent: &[u16]) -> bool {
    let alnum = |c: u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric());
    (1..=64).contains(&agent.len())
        && agent.first().is_some_and(|&c| alnum(c))
        && agent.iter().all(|&c| alnum(c) || u8::try_from(c).is_ok_and(|b| b"._-".contains(&b)))
        && !agent.windows(2).any(|w| text::eq(w, ".."))
}

/// THE START ROW: one line a real start, in `.comm/handoff/<agent>.log`. `source` is its value as JSON (None: too deep).
fn start_row(here: &Here, agent: &[u16], transcript: &[u16], source: Option<Js>) -> Result<(), Fail> {
    let dir = under(&here.project_root, &["handoff"]);
    files::mkdirs(&dir)?;
    let source = source.ok_or_else(|| Fail::said("Maximum call stack size exceeded"))?;
    let session = paths::basename(transcript, "");
    let session = session.strip_suffix(units(".jsonl").as_slice()).unwrap_or(&session).to_vec();
    let row = object(vec![
        ("v", Value::Num(1.0)),
        ("at", said(time::to_iso(time::now_ms()))),
        ("event", said(units("start"))),
        ("agent", said(agent.to_vec())),
        ("session", said(session)),
    ]);
    let mut row = js::stringify(&row, 0)?;
    row.pop();
    let row = cat![row, ",\"source\":", source, "}\n"];
    files::append(&paths::join(&[&dir, &cat![agent, ".log"]]), &row)
}

/// `event`: the stub's `process.argv.slice(2)`.
pub fn session_start(here: &Here, event: &[Js], raw: Option<Vec<u8>>) {
    let raw = raw.unwrap_or_default();
    let payload = json::parse(&raw);
    let host = payload.as_ref().map_or_else(host::first, host::caller);
    // a sub-agent's compaction is not this agent's start: nothing delivered, marked or recorded
    let field = host.field(Field::SubAgent);
    if payload.as_ref().and_then(|p| p.at(field)).and_then(Value::str).is_some_and(|s| !s.is_empty()) {
        complain(&cat![bus_name!(), ": a sub-agent's session start (", field, " in its payload), not this agent's: nothing delivered, marked or recorded."]);
        return;
    }
    let who = relay_due::bus_says(&here.agent_root).unwrap_or_default();
    let team = team_line(here);
    let in_team = !team.is_empty() && !text::starts_with(&team, "\"teams\" is IGNORED") && !text::starts_with(&team, "⚠");
    let mut notices = Notices::default();
    if let Some(intro) = introduction(here, &who, team, in_team) {
        notices.said.push(intro);
    }
    committed(here, &mut notices);
    // each is silent and harmless where its block throws
    let _ = out_of_date(here, &mut notices);
    let _ = release_note(here, &mut notices);
    let news = notices.news.take();
    let sent: Vec<Js> = notices.said.iter().enumerate().map(|(i, n)| net_cut(n, if news.as_ref().is_some_and(|(p, _)| *p == i) { NOTICE_MAX } else { OTHER_MAX })).collect();
    // DELIVERY: the bus, and the one string it answers with the mail first, bounded here
    let mut handed = Js::new();
    let mut shown = None;
    if let Ok((answer, caller)) = comm::hook_deliver(Some(&raw), &here.bus_args(event, &sent), true) {
        match &answer {
            Answer::Tell(context) => {
                let (out, kept) = bounded(caller, context, &sent, news.as_ref());
                shown = (out.len() <= caller.start_max()).then_some(kept);
                handed = Answer::Tell(out).written(caller).unwrap_or_default();
            }
            other => handed = other.written(caller).unwrap_or_default(),
        }
    }
    say(&handed);
    // A MARK SAYS "SHOWN": only for a notice kept in the string handed on, that string under the bound
    if let Some(kept) = shown {
        for mark in notices.marks.iter().filter(|m| m.notice < kept) {
            let _ = files::write(&mark.file, &mark.text);
        }
    }
    record(here, host, &raw, &who);
}
