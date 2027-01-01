//! An agent that moved to another program stays armed by the one it left: what is ours leaves the files of every other
//! program this build holds, in that agent's folder, and nothing else of those files moves. `--check` names them as drift
//! until then. Node has one program and nothing of this.

use super::{join, read_json, real, trace, Cfg, Run};
use crate::host::{self, Setup};
use crate::json;
use crate::names::REMOVE_LINE;
use crate::text::{self, Js};
use crate::{config, files, registry, Fail};

/// Is a part of the file, below the agent's folder, a link? Then the file may be another's.
fn through_link(agent_root: &[u16], parts: &[&str]) -> bool {
    (1..=parts.len()).any(|n| files::is_link(&join(agent_root, parts.get(..n).unwrap_or_default())))
}

fn linked(run: &mut Run, path: Js) {
    run.say.err(&cat!["  \u{26a0} ", path, " is reached through a link, which may lead to another agent's: what is ours there was LEFT. Take it out by hand."]);
    if run.check {
        run.results.drift.push(path);
    }
}

/// What one program left in this folder, out. `gone`: what was changed or removed.
fn out_of(run: &mut Run, setup: &dyn Setup, agent_root: &[u16], gone: &mut Vec<Js>) -> Result<(), Fail> {
    let mut parts = vec![setup.folder()];
    parts.extend_from_slice(setup.settings_file());
    let settings = join(agent_root, &parts);
    if let Some(without) = read_json(&settings)?.map(|found| setup.disarmed(found)).transpose()?.flatten() {
        if through_link(agent_root, &parts) {
            linked(run, settings);
        } else {
            let mut said = json::stringify(&without, 2).ok_or_else(|| Fail::said("RangeError: Maximum call stack size exceeded"))?;
            said.push(u16::from(b'\n'));
            run.write(&settings, &said)?;
            gone.push(settings);
        }
    }

    let mut parts = vec![setup.folder()];
    parts.extend_from_slice(setup.skill_file());
    let skill = join(agent_root, &parts);
    if files::lstat(&skill).is_none() {
        return Ok(());
    }
    if through_link(agent_root, &parts) {
        linked(run, skill);
    } else if run.check {
        run.results.drift.push(skill);
    } else {
        trace(REMOVE_LINE, &skill);
        files::remove(&skill)?;
        // the skill's own folder, when nothing else is in it; never the program's folder
        if parts.len() > 2 {
            let _ = std::fs::remove_dir(files::os(&join(agent_root, parts.get(..parts.len() - 1).unwrap_or_default())));
        }
        gone.push(skill);
    }
    Ok(())
}

/// The folder of one agent, once however many share it: every program that NO agent of that folder runs.
pub fn leave(run: &mut Run, cfg: &Cfg, entries: &[(Js, Js)], id: &[u16], agent_root: &[u16], done: &mut Vec<Js>) {
    let Ok(there) = real(agent_root) else { return };
    if done.contains(&there) {
        return;
    }
    done.push(there.clone());
    let wanted: Vec<&str> = entries
        .iter()
        .filter(|(_, rel)| real(&config::resolve(&[&run.root, rel])).is_ok_and(|r| r == there))
        .map(|(a, _)| host::setup_of(registry::program_for(Some(&cfg.value), a)).folder())
        .collect();
    for setup in host::setups().into_iter().filter(|s| !wanted.contains(&s.folder())) {
        let mut gone: Vec<Js> = Vec::new();
        let went = out_of(run, setup, agent_root, &mut gone);
        if !gone.is_empty() && !run.check {
            let listed: Vec<Js> = gone.iter().map(|p| run.short(p)).collect();
            run.say.log(&cat!["  taken out of ", text::join(&listed, ", "), ": what was ours there - no agent of that folder runs that program now"]);
        }
        if let Err(e) = went {
            run.say.err(&cat!["  \u{2717} ", id, ": ", e.msg]);
            let mut parts = vec![setup.folder()];
            parts.extend_from_slice(setup.settings_file());
            run.results.failed.push(join(agent_root, &parts));
        }
    }
}
