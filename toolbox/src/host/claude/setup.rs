//! F10 for Claude Code: the files an agent's folder is given, their long texts (cut out of install.mjs by
//! toolbox/install-texts.mjs, which the judge holds to it), and the merge into settings.json that keeps a person's own.

use super::Claude;
use crate::host::{Host, Project, Setup, SkillAt, Wanted};
use crate::install::fill;
use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, paths, procs, registry, Fail};

const STUB: &str = include_str!("texts/stub.txt");
const STATUS: &str = include_str!("texts/cmd-statusline.txt");

pub fn project() -> Project {
    Project {
        notice: include_str!("texts/notice.txt"),
        print_stub: STUB,
        print_tail: include_str!("texts/print-tail.txt"),
        pin_stub: include_str!("texts/stub-pin.txt"),
    }
}

fn string(s: &str) -> Value {
    Value::Str(text::j(s))
}

/// `\.claude\/comm-hook\.mjs"? (stop|session-start|post-tool)\b`: our own hook commands, by their exact form, so that a
/// person's `my-telecomm-hook.sh` stays.
fn our_command(command: &[u16]) -> bool {
    let word = |c: u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b == b'_');
    let lead = text::j(".claude/comm-hook.mjs");
    let after_lead = |at: usize| {
        let rest = command.get(at + lead.len()..).unwrap_or_default();
        let rest = rest.strip_prefix(&[u16::from(b'"')]).unwrap_or(rest);
        let Some(rest) = rest.strip_prefix(&[u16::from(b' ')]) else { return false };
        ["stop", "session-start", "post-tool"].iter().any(|verb| {
            rest.strip_prefix(text::j(verb).as_slice()).is_some_and(|then| !then.first().is_some_and(|&c| word(c)))
        })
    };
    command.windows(lead.len()).enumerate().any(|(i, w)| w == lead.as_slice() && after_lead(i)) // no panic: the words looked for are written here, not empty
}

/// `ours(h)`: `String((h && h.command) || "")`, and what JavaScript throws for it.
fn ours(h: &Value) -> Result<bool, Fail> {
    let command = h.at("command").filter(|c| h.truthy() && c.truthy());
    let command = match command {
        Some(c) => registry::string(Some(c))?,
        None => Js::new(),
    };
    Ok(our_command(&command))
}

/// The hooks of one group, without ours; None: the group as it was.
fn without_ours(group: &Value) -> Result<Option<Vec<usize>>, Fail> {
    let Some(Value::Arr(hooks)) = group.at("hooks").filter(|_| group.truthy()) else { return Ok(None) };
    let mut theirs = Vec::new();
    let mut held = false;
    for (i, h) in hooks.0.iter().enumerate() {
        if ours(h)? {
            held = true;
        } else {
            theirs.push(i);
        }
    }
    Ok(held.then_some(theirs))
}

/// The groups of one event without our command; a group it empties leaves with it.
fn kept(list: Value) -> Result<Vec<Value>, Fail> {
    let Value::Arr(mut list) = list else { return Err(Fail::said("(s.hooks[event] || []).map is not a function")) };
    let mut out = Vec::new();
    for mut group in std::mem::take(&mut list.0) {
        if let Some(theirs) = without_ours(&group)? {
            if let Value::Obj(g) = &mut group {
                if let Some(Value::Arr(hooks)) = g.get_mut(&text::j("hooks")) {
                    let all = std::mem::take(&mut hooks.0);
                    hooks.0 = all.into_iter().enumerate().filter(|(i, _)| theirs.contains(i)).map(|(_, h)| h).collect();
                }
            }
        }
        if group.truthy() && matches!(group.at("hooks"), Some(Value::Arr(h)) if h.0.is_empty()) {
            continue;
        }
        out.push(group);
    }
    Ok(out)
}

/// Our hooks out of one event's list; a group that empties leaves with them. Whether any was there.
fn take_ours(list: &mut Vec<Value>) -> Result<bool, Fail> {
    let mut took = false;
    let mut out = Vec::new();
    for mut group in std::mem::take(list) {
        let Some(theirs) = without_ours(&group)? else {
            out.push(group);
            continue;
        };
        took = true;
        if theirs.is_empty() {
            continue;
        }
        if let Value::Obj(g) = &mut group {
            if let Some(Value::Arr(hooks)) = g.get_mut(&text::j("hooks")) {
                let all = std::mem::take(&mut hooks.0);
                hooks.0 = all.into_iter().enumerate().filter(|(i, _)| theirs.contains(i)).map(|(_, hook)| hook).collect();
            }
        }
        out.push(group);
    }
    *list = out;
    Ok(took)
}

/// `hookCommand(verb, up)`: after a tool, the program first when the folder is under the project.
fn hook_command(verb: &str, up: Option<&[u16]>) -> Js {
    match (verb, up) {
        ("post-tool", Some(up)) => fill(include_str!("texts/cmd-post-tool-program.txt"), |k| {
            (k == "up_slash").then(|| if up.is_empty() { Js::new() } else { cat![up, "/"] })
        }),
        ("post-tool", None) => text::j(include_str!("texts/cmd-post-tool.txt")),
        ("stop", _) => text::j(include_str!("texts/cmd-stop.txt")),
        _ => text::j(include_str!("texts/cmd-session-start.txt")),
    }
}

/// `/^(\.\.(\/\.\.)*)?$/`
fn only_up(p: &[u16]) -> bool {
    p.is_empty() || text::lossy(p).split('/').all(|part| part == "..")
}

fn object(pairs: Vec<(&str, Value)>) -> Value {
    let mut o = Obj::new();
    for (k, v) in pairs {
        o.put(k, v);
    }
    Value::Obj(o)
}

/// `withHooks`: our hooks put in, every other key and every other hook kept.
fn with_hooks(found: Value, every_tool: bool, up: Option<&[u16]>) -> Result<Obj, Fail> {
    let mut s = json::spread(found);
    let hooks = match s.get_mut(&text::j("hooks")) {
        Some(h) if h.truthy() => json::spread(std::mem::replace(h, Value::Null)),
        _ => Obj::new(),
    };
    let mut hooks = hooks;
    let tools = if every_tool { "*" } else { "Bash" };
    let events: [(&str, &str, Option<&str>); 4] = [
        ("Stop", "stop", None),
        ("SessionStart", "session-start", None),
        ("PostToolUse", "post-tool", Some(tools)),
        ("PostToolUseFailure", "post-tool", Some(tools)),
    ];
    for (event, verb, matcher) in events {
        let key = text::j(event);
        let list = match hooks.get_mut(&key) {
            Some(v) if v.truthy() => kept(std::mem::replace(v, Value::Null))?,
            _ => Vec::new(),
        };
        let hook = object(vec![("type", string("command")), ("command", Value::Str(hook_command(verb, up)))]);
        let mut group = Vec::new();
        if let Some(m) = matcher {
            group.push(("matcher", string(m)));
        }
        group.push(("hooks", Value::Arr(json::Arr(vec![hook]))));
        let mut list = list;
        list.push(object(group));
        hooks.set(key, Value::Arr(json::Arr(list)));
    }
    s.set(text::j("hooks"), Value::Obj(hooks));
    Ok(s)
}

/// The settings a person keeps at user level: `CLAUDE_CONFIG_DIR`, else `$HOME/.claude`.
fn user_settings() -> Js {
    let var = |k: &str| std::env::var_os(k).map(|v| files::name(&v)).filter(|v| !v.is_empty());
    let dir = var("CLAUDE_CONFIG_DIR").unwrap_or_else(|| paths::join(&[&var("HOME").unwrap_or_default(), &text::j(".claude")]));
    paths::join(&[&dir, &text::j("settings.json")])
}

/// `ids.map(...).join(", ")` with `mark` around each.
fn listed(ids: &[Js], mark: &str) -> Js {
    let each: Vec<Js> = ids.iter().map(|a| cat![mark, a, mark]).collect();
    text::join(&each, ", ")
}

impl Setup for Claude {
    fn folder(&self) -> &'static str {
        ".claude"
    }
    fn stub_file(&self) -> &'static [&'static str] {
        &["comm-hook.mjs"]
    }
    fn skill_file(&self) -> &'static [&'static str] {
        &["skills", "claude-comm", "SKILL.md"]
    }
    fn settings_file(&self) -> &'static [&'static str] {
        &["settings.json"]
    }
    fn stub(&self) -> &'static str {
        STUB
    }
    fn skill(&self, at: &SkillAt) -> Js {
        let shared = at.ids.len() > 1;
        let template = match (shared, at.has_leader, at.is_leader) {
            (true, true, _) => include_str!("texts/skill-shared.txt"),
            (true, false, _) => include_str!("texts/skill-shared-noleader.txt"),
            (false, _, true) => include_str!("texts/skill-leader.txt"),
            (false, _, false) => include_str!("texts/skill-expert.txt"),
        };
        let id = if shared { text::j("<you>") } else { at.ids.first().cloned().unwrap_or_default() };
        fill(template, |key| {
            Some(match key {
                "id" => id.clone(),
                "leader" => at.leader.to_vec(),
                "ids_quoted" => listed(at.ids, "'"),
                "ids_ticked" => listed(at.ids, "`"),
                "here" => at.here.to_vec(),
                "shq_install" => crate::install::shq(&cat![at.here, "/install.mjs"]),
                "shq_root" => crate::install::shq(at.root),
                _ => {
                    let below = key.strip_prefix("rel:")?;
                    let to = paths::join(&[at.root, &text::j(below)]);
                    let rel = paths::relative(at.home, &to);
                    if rel.is_empty() { text::j(".") } else { rel }
                }
            })
        })
    }
    fn settings(&self, found: Value, wanted: &Wanted) -> Result<Value, Fail> {
        let up = Some(wanted.to_root).filter(|t| only_up(t));
        let mut s = with_hooks(found, wanted.every_tool, up)?;
        let key = text::j("statusLine");
        let current = s.get(&key).filter(|v| v.truthy());
        if current.is_some() && !self.ours_status(current)? {
            return Ok(Value::Obj(s));
        }
        if wanted.status && !wanted.user_has_own {
            s.set(key, object(vec![("type", string("command")), ("command", string(STATUS))]));
        } else {
            s.remove("statusLine");
        }
        Ok(Value::Obj(s))
    }
    fn disarmed(&self, found: Value) -> Result<Option<Value>, Fail> {
        let Value::Obj(mut s) = found else { return Ok(None) };
        let mut took = false;
        if let Some(line) = s.get(&text::j("statusLine")).filter(|v| v.truthy()) {
            if self.ours_status(Some(line))? {
                s.remove("statusLine");
                took = true;
            }
        }
        // only what OUR removal empties goes: an event, then "hooks" itself
        let mut no_hook_left = false;
        if let Some(Value::Obj(hooks)) = s.get_mut(&text::j("hooks")) {
            let events: Vec<Js> = hooks.keys().cloned().collect();
            for event in events {
                let Some(Value::Arr(list)) = hooks.get_mut(&event) else { continue };
                if !take_ours(&mut list.0)? {
                    continue;
                }
                took = true;
                if list.0.is_empty() {
                    hooks.remove(&text::lossy(&event));
                    no_hook_left = hooks.is_empty();
                }
            }
        }
        if no_hook_left {
            s.remove("hooks");
        }
        Ok(took.then_some(Value::Obj(s)))
    }
    fn user_status(&self) -> bool {
        let Some(u) = registry::read_json(&user_settings()) else { return false };
        match u.at("statusLine").filter(|v| u.truthy() && v.truthy()) {
            Some(s) => self.ours_status(Some(s)).is_ok_and(|ours| !ours),
            None => false,
        }
    }
    fn ignored(&self) -> Vec<&'static str> {
        include_str!("texts/prettier.txt").split('\n').collect()
    }
    fn running_in(&self, dir: &[u16]) -> Vec<Js> {
        procs::pids()
            .into_iter()
            .filter(|p| {
                let Some(line) = procs::cmdline(p) else { return false };
                let args: Vec<&str> = line.split('\0').collect();
                let named = args.first().and_then(|a| a.rsplit('/').next()) == Some("claude");
                named && !args.contains(&"-p") && !args.contains(&"--print") && procs::cwd(p).as_deref() == Some(dir)
            })
            .map(|p| text::j(&p))
            .collect()
    }
    fn restart_by_hand(&self, dir: &[u16]) -> Js {
        cat!["/exit, then claude in ", dir]
    }
    fn own_status_places(&self) -> &'static str {
        "their .claude/settings.json or settings.local.json"
    }
}
