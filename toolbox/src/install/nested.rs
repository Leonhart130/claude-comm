//! Section 1b of install.mjs: a folder of the roster that is not this project's agent - another project's bus, a folder
//! outside, a link to nothing, another agent's identity. NOTHING is written there; it is named with the real choices.

use super::{inside, join, real, shq, Cfg, Folder, Run};
use crate::host;
use crate::json::{self, Obj, Value};
use crate::names::{DRIFT_LINE, NESTED_LINE};
use crate::text::{self, Js};
use crate::{config, files, paths, registry, Fail};

pub enum Kind {
    Nested,
    Outside,
    Alias,
    Broken,
}

pub struct Found {
    pub id: Js,
    pub dir: Js,
    pub kind: Kind,
    /// the folder whose bus its walk meets, when that is another's
    pub met: Option<Js>,
    /// where its host folder resolves (broken: the link's text)
    pub at: Js,
    /// alias: the agent it speaks for; broken: why the link cannot be followed
    pub why: Option<Js>,
    /// the host folder of this agent ("its .x")
    pub folder: &'static str,
}

/// The project's folder walked up from `d` for a bus, `stop` the last looked at.
fn bus_from(d: &[u16], stop: Option<&[u16]>) -> Option<Js> {
    let mut d = d.to_vec();
    loop {
        if files::exists(&join(&d, &[".comm", "bin", "comm.mjs"])) {
            return Some(d);
        }
        if stop == Some(d.as_slice()) {
            return None;
        }
        let up = paths::dirname(&d);
        if up == d {
            return None;
        }
        d = up;
    }
}

/// `resolve(realRoot, p || ".")`
fn under(real_root: &[u16], p: &Folder) -> Result<Js, Fail> {
    let dot = text::j(".");
    let folder: &[u16] = if p.truthy { p.path()? } else { &dot };
    Ok(config::resolve(&[real_root, folder]))
}

/// Who a stub speaks for, by the bus's own rule: the longest folder first, an agent at the root owning the root alone.
fn speaks_for(real_root: &[u16], cfg: &Cfg, abs: &[u16]) -> Result<Option<Js>, Fail> {
    let mut entries: Vec<(Js, Js)> = Vec::new();
    for (id, p) in cfg.entries()? {
        entries.push((id, under(real_root, &p)?));
    }
    entries.sort_by_key(|(_, dir)| std::cmp::Reverse(dir.len()));
    Ok(entries.into_iter().find(|(_, dir)| if dir == real_root { abs == real_root } else { inside(abs, dir) }).map(|(id, _)| id))
}

fn folder_of<'a>(entries: &'a [(Js, Folder)], id: &[u16]) -> Option<&'a Folder> {
    entries.iter().find(|(a, _)| a == id).map(|(_, f)| f)
}

pub fn find(run: &Run, cfg: &Cfg) -> Result<Vec<Found>, Fail> {
    let real_root = &run.file_root;
    let entries = cfg.entries()?;
    let mut out = Vec::new();
    for (id, rel) in &entries {
        let agent_root = config::resolve(&[&run.root, rel.path()?]);
        let setup = host::setup_of(registry::program_for(Some(&cfg.value), id));
        let folder = setup.folder();
        let Ok(there) = real(&agent_root) else { continue }; // no folder: section 2 says so
        let mut claimed = join(&there, &[folder]);
        let link = if files::is_link(&claimed) {
            std::fs::read_link(files::os(&claimed)).ok().map(|p| files::name(p.as_os_str()))
        } else {
            None
        };
        match real(&claimed) {
            Ok(r) => claimed = r,
            Err(code) => {
                // no folder of the host's yet: the folder's own - unless it is a link to nothing
                if let Some(link) = link {
                    let why = text::j(if code.is_empty() || code == "UNKNOWN" { "unresolved" } else { code });
                    out.push(Found { id: id.clone(), dir: agent_root, kind: Kind::Broken, met: None, at: link, why: Some(why), folder });
                    continue;
                }
            }
        }
        if inside(&claimed, real_root) {
            let met = bus_from(&claimed, Some(real_root));
            if let Some(met) = met.filter(|m| m != real_root) {
                out.push(Found { id: id.clone(), dir: agent_root, kind: Kind::Nested, met: Some(met), at: claimed, why: None, folder });
            } else {
                let who = speaks_for(real_root, cfg, &paths::dirname(&claimed))?;
                let other = match &who {
                    None => true,
                    Some(who) => {
                        let theirs = folder_of(&entries, who);
                        let theirs = match theirs {
                            Some(f) => under(real_root, f)?,
                            None => config::resolve(&[real_root, &text::j(".")]),
                        };
                        theirs != config::resolve(&[real_root, rel.path()?])
                    }
                };
                if other {
                    out.push(Found { id: id.clone(), dir: agent_root, kind: Kind::Alias, met: None, at: claimed, why: who, folder });
                }
            }
        } else {
            let met = bus_from(&claimed, None);
            out.push(Found { id: id.clone(), dir: agent_root, kind: Kind::Outside, met, at: claimed, why: None, folder });
        }
    }
    Ok(out)
}

/// Every folder with no stub of its own that can speak for it: each fails the install.
pub fn dead(nested: &[Found]) -> bool {
    nested.iter().any(|n| n.met.is_none())
}

fn teams_of(cfg: &Cfg, id: &[u16]) -> Option<Js> {
    let Some(Value::Obj(t)) = cfg.value.at("teams") else { return None };
    let leads = t.has(id);
    let holds = |v: &Value| matches!(v, Value::Arr(a) if a.0.iter().any(|x| x.str().is_some_and(|s| s == id)));
    let in_teams: Vec<Js> = t.iter().filter(|(_, v)| holds(v)).map(|(h, _)| json::quote(h)).collect();
    let mut said = Vec::new();
    if leads {
        said.push(text::j("it leads a team"));
    }
    if !in_teams.is_empty() {
        said.push(cat!["it is in the team of ", text::join(&in_teams, ", ")]);
    }
    (!said.is_empty()).then(|| text::join(&said, " and "))
}

/// `sayNested()`: what each folder is, and what heals it.
pub fn say(run: &mut Run, cfg: &Cfg, nested: &[Found], cfg_path: &[u16], here: &[u16]) -> Result<(), Fail> {
    if nested.is_empty() {
        return Ok(());
    }
    let entries = cfg.entries()?;
    let real_root = run.file_root.clone();
    let root = run.root.clone();
    let installer = join(here, &["install.mjs"]);
    let cmd = |r: &[u16]| cat!["           node ", shq(&installer), " ", shq(r)];
    run.say.err(&cat!["\n\u{26a0} ", toolbox_name!(), ": ", nested.len(), " roster folder(s) are not this project's agent, and this install wrote NOTHING there:"]);
    for n in nested {
        let (id, dir, folder) = (&n.id, &n.dir, n.folder);
        let dead = "a dead agent: no mail, no introduction, ever.";
        let met_bus = n.met.as_ref().map(|m| shq(&join(m, &[".comm"])));
        let what = match n.kind {
            Kind::Nested => cat!["meets ", met_bus.clone().unwrap_or_default(), ", another project's bus: this project's mail to it is never handed over."],
            Kind::Outside => {
                let meets = match &met_bus {
                    Some(bus) => cat![bus, ", another project's bus: this project's mail to it is never handed over."],
                    None => cat!["no bus at all - ", dead],
                };
                cat!["resolves outside this project (", shq(&n.at), "): its hook meets ", meets]
            }
            Kind::Alias => {
                let speaks = match &n.why {
                    Some(who) => cat![shq(who), ", another agent of this roster - it takes that agent's mail, and ", shq(id), " gets none."],
                    None => cat!["no agent of this roster - ", dead],
                };
                cat!["has its ", folder, " at ", shq(&n.at), ": its hook speaks for ", speaks]
            }
            Kind::Broken => {
                let why = n.why.clone().unwrap_or_default();
                cat!["has a ", folder, " that is a link to nothing (", shq(&n.at), ": ", why, "): no hook can run there - ", dead]
            }
        };
        run.say.err(&cat!["    ", shq(id), " (", shq(dir), ") ", what]);
        let team = teams_of(cfg, id);
        let real_dir = real(dir).ok();
        let dir_is_link = files::is_link(dir);
        let own = match folder_of(&entries, id) {
            Some(f) => under(&real_root, f)?,
            None => real_root.clone(),
        };
        let via_link = real_dir.as_ref().is_some_and(|r| !dir_is_link && *r != own);
        let real_rel = real_dir.as_ref().filter(|r| inside(r, &real_root)).map(|r| {
            let rel = paths::relative(&real_root, r);
            if rel.is_empty() { text::j(".") } else { rel }
        });
        let is_leader = cfg.value.at("leader").and_then(Value::str) == Some(id);
        // whose folder it is, asked of the ROSTER, by the bus's lexical rule
        let mut owner: Option<Js> = None;
        if is_leader && via_link {
            if let Some(real_dir) = &real_dir {
                for (other, f) in &entries {
                    if other != id && under(&real_root, f)? == *real_dir {
                        owner = Some(other.clone());
                        break;
                    }
                }
            }
        }
        if is_leader {
            let own_folder = join(dir, &[folder]);
            let how = if let (true, Some(real_dir), false) = (dir_is_link, &real_dir, *dir == root) {
                cat!["give it a real folder at ", shq(dir), " (it is a link to ", shq(real_dir), "): remove the link itself with rm ", shq(dir), " (no -r, no trailing slash), make the real folder, and a ", folder, " of its own there"]
            } else if let Kind::Nested = n.kind {
                cat!["move ", met_bus.clone().unwrap_or_default(), " aside (it holds that project's mail)"]
            } else if let (Some(owner), Some(real_dir)) = (&owner, &real_dir) {
                cat!["its folder ", shq(dir), " is reached through a link and is really ", shq(real_dir), ", the folder of ", shq(owner), ", another agent of this roster: it cannot be the leader's too, so make a NEW folder for the leader inside ", shq(&root), ", leave ", shq(dir), " as it is, and name the new folder under \"agents\" in ", shq(cfg_path)]
            } else if let (true, Some(real_dir), Some(real_rel)) = (via_link, &real_dir, &real_rel) {
                let from = folder_of(&entries, id).and_then(|f| f.text.clone()).unwrap_or_default();
                cat!["its folder ", shq(dir), " is reached through a link and is really ", shq(real_dir), ": in ", shq(cfg_path), " change ", json::quote(id), " under \"agents\" from ", json::quote(&from), " to ", json::quote(real_rel), ", and give it a ", folder, " of its own there"]
            } else if let (true, Some(real_dir)) = (via_link, &real_dir) {
                cat!["its folder ", shq(dir), " is reached through a link and is really ", shq(real_dir), ", outside ", shq(&root), ": no edit inside this project makes that folder its own, so make a NEW folder for the leader inside ", shq(&root), ", leave ", shq(dir), " as it is, and name the new folder under \"agents\" in ", shq(cfg_path)]
            } else {
                cat!["give it a ", folder, " of its own: a real folder at ", shq(&own_folder), ", not a link"]
            };
            run.say.err(&cat!["      it is this project's leader (\"leader\" in ", shq(cfg_path), "): it cannot be taken off the roster - ", how, ", then install again:"]);
        } else {
            let from_teams = match &team {
                Some(t) => cat![" and from \"teams\", where ", t, " (a team left with no member goes too)"],
                None => Js::new(),
            };
            run.say.err(&cat!["      1. take it off THIS roster - no command does that: remove ", json::quote(id), " from \"agents\"", from_teams, " in ", shq(cfg_path)]);
            let second = match n.kind {
                Kind::Nested => cat!["      2. or move ", met_bus.clone().unwrap_or_default(), " aside (it holds that project's mail), then install again:"],
                Kind::Outside => cat!["      2. or give it a real folder inside ", shq(&root), " (not a link, not a path outside it), then install again:"],
                _ => cat!["      2. or give it a real folder inside ", shq(&root), " and a ", folder, " of its own there (neither a link), then install again:"],
            };
            run.say.err(&second);
        }
        run.say.err(&cmd(&root));
    }
    let mut others: Vec<&Js> = Vec::new();
    for met in nested.iter().filter_map(|n| n.met.as_ref()) {
        if !others.contains(&met) {
            others.push(met);
        }
    }
    if !others.is_empty() {
        let whose = if others.len() > 1 { "those projects'" } else { "that project's" };
        run.say.err(&cat!["  Optional, apart from this: bring ", whose, " own bus to this version:"]);
        for met in others {
            run.say.err(&cmd(met));
        }
    }
    let more = if dead(nested) && !run.check { " A folder whose hook speaks for no agent of its own - a dead agent, an alias, a link to nothing - fails this install too." } else { "" };
    run.say.err(&cat!["  --check fails while any of them stands.", more]);
    Ok(())
}

/// `JSON.stringify` with U+2028 and U+2029 escaped: a reader's `/m` regex stops its `.` there.
fn line_safe(v: &Value) -> Result<Js, Fail> {
    let said = json::stringify(v, 0).ok_or_else(|| Fail::said("RangeError: Maximum call stack size exceeded"))?;
    Ok(said.into_iter().flat_map(|c| if c == 0x2028 || c == 0x2029 { text::j(&format!("\\u{c:x}")) } else { vec![c] }).collect())
}

/// The marked lines of `--check`, which boot's rows read: before every exit of it.
pub fn marks(run: &mut Run, nested: &[Found]) -> Result<(), Fail> {
    if !run.check {
        return Ok(());
    }
    if !nested.is_empty() {
        let mut list = Vec::new();
        for n in nested {
            let mut o = Obj::new();
            let folder = paths::relative(&run.root, &n.dir);
            o.put_str("agent", &n.id);
            o.put_str("folder", &if folder.is_empty() { text::j(".") } else { folder });
            o.put_str("kind", &text::j(match n.kind {
                Kind::Nested => "nested",
                Kind::Outside => "outside",
                Kind::Alias => "alias",
                Kind::Broken => "broken",
            }));
            o.put("bus", n.met.as_ref().map_or(Value::Null, |m| Value::Str(join(m, &[".comm"]))));
            if let Kind::Alias = n.kind {
                o.put("speaksFor", n.why.as_ref().map_or(Value::Null, |w| Value::Str(w.clone())));
            }
            list.push(Value::Obj(o));
        }
        let line = line_safe(&Value::Arr(json::Arr(list)))?;
        run.say.log(&cat![NESTED_LINE, line]);
    }
    if !run.results.drift.is_empty() {
        let short: Vec<Value> = run.results.drift.iter().map(|p| Value::Str(run.short(p))).collect();
        let line = line_safe(&Value::Arr(json::Arr(short)))?;
        run.say.log(&cat![DRIFT_LINE, line]);
    }
    Ok(())
}
