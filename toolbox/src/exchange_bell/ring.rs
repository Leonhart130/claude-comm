//! Everything after the file's own checks: who the peer is, which of its sessions is rung, and the ring, by wake's rules.

use super::{answer, die, Line, Peer, Said, Stop};
use crate::boot::run as starter;
use crate::json::{self, Value};
use crate::text;
use crate::{files, paths, registry};

/// The pids the peer's bus gives `agent`, without this session's. The second: how many it gave, and this session's.
struct Found {
    others: Vec<f64>,
    all: usize,
    mine: f64,
}

/// The peer's pid comes from THEIR bus, asked rather than reimplemented. Err(Ok(..)): an answer is already there.
fn found(target: &Peer) -> Result<Result<Found, Said>, Stop> {
    let Some(project) = target.project.str() else {
        return Err(Stop::Crash(text::j("the \"path\" argument must be of type string")));
    };
    let bus = paths::join(&[project, &text::j(".comm"), &text::j("bin"), &text::j("comm.mjs")]);
    if !files::exists(&bus) {
        return die(cat!["no bus at ", bus, " — is ", project, " installed?"]);
    }
    let asked = starter::run(starter::tool(&bus, &[&text::j("who"), &text::j("--json")], Some(project)), starter::limit(5000));
    let state = json::parse(&asked.out);
    let agents = state.as_ref().and_then(|s| s.at("agents")).filter(|a| a.truthy());
    let row = agents.and_then(|a| crate::js::prop(Some(a), &target.agent)).filter(|r| r.truthy());
    let Some(row) = row else { return die(cat![project, "'s bus does not know an agent called ", target.agent_json]) };
    let pids: Vec<&Value> = match row.at("pids").filter(|p| p.truthy()) {
        None => Vec::new(),
        Some(Value::Arr(a)) => a.0.iter().collect(),
        Some(Value::Str(s)) if !s.is_empty() => return Err(Stop::Crash(text::j("pids.filter is not a function"))),
        Some(_) => Vec::new(),
    };
    if pids.is_empty() {
        // not an error, and not a silent success either: the file is already written and is the artifact
        return answer(3, cat![target.agent, " is not running in ", project, " — nothing rung. The file is written and waits: ", target.file, "\n"]).map(Err);
    }
    // NEVER MYSELF (A168)
    let mine = registry::own_session();
    let others: Vec<f64> = pids.iter().filter(|p| !matches!(p, Value::Num(n) if *n == mine)).map(|p| registry::number(Some(p))).collect();
    if others.is_empty() {
        let sheet = paths::join(&[&target.chan, &text::j("peer.json")]);
        return die(cat![
            target.agent, " of ", project, " is THIS session (pid ", mine, "): a bell to yourself would type into your own turn. Name the peer's project (--project, or ",
            sheet, "); an agent of your own project is written to with comm.mjs send"
        ]);
    }
    Ok(Ok(Found { others, all: pids.len(), mine }))
}

pub(super) fn ring(line: &Line, target: &Peer) -> Result<Said, Stop> {
    let found = match found(target)? {
        Ok(found) => found,
        Err(said) => return Ok(said),
    };
    // UNTIL P4's wake is joined: nothing below this is ported, and nothing is typed
    let _ = (line.has("--dry-run"), found.others.len(), found.all, found.mine, &target.peer, &target.said);
    Err(Stop::Crash(text::j("the ring itself is not ported yet: wake is not joined")))
}
