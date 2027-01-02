//! Which sessions are alive, and what state each one is in. Every host tells its own (host/); here they are given to agents.

use crate::config::{self, Config};
use crate::host::{self, Found};
use crate::text::{self, Js};
use crate::{time, Fail};
pub use crate::host::Turn;

#[derive(Debug)]
pub struct Session {
    pub id: Js,
    /// None: a session with no process of its own
    pub pid: Option<u32>,
    /// its start, said as the bus says a time; "" when there is none
    pub since: Js,
    pub turn: Turn,
    /// what is typed to start one like it
    pub command: &'static str,
}

/// A session in this project's tree, whatever it is on the bus.
#[derive(Debug)]
pub struct Present {
    pub id: Js,
    pub pid: Option<u32>,
    pub cwd: Js,
    pub declared: Option<Js>,
    pub agent: Option<Js>,
    pub bare: bool,
}

/// A session in an agent's folder that declared itself off the bus: what it declared.
#[derive(Debug)]
pub struct Off {
    pub declared: Js,
}

/// `pid 12,14`, and `session s1` for those with no process of their own.
pub fn named<'a>(sessions: impl Iterator<Item = (Option<u32>, &'a Js)>, between: &str) -> Js {
    let (mut pids, mut ids) = (Vec::new(), Vec::new());
    for (pid, id) in sessions {
        match pid {
            Some(pid) => pids.push(cat![pid]),
            None => ids.push(id.clone()),
        }
    }
    let mut said = Vec::new();
    if !pids.is_empty() {
        said.push(cat!["pid ", text::join(&pids, between)]);
    }
    if !ids.is_empty() {
        said.push(cat!["session ", text::join(&ids, between)]);
    }
    text::join(&said, "; ")
}

/// Agent to sessions, in the order a JavaScript object lists its keys.
#[derive(Debug)]
pub struct ByAgent<T>(Vec<(Js, Vec<T>)>);

impl<T> ByAgent<T> {
    pub fn get(&self, agent: &[u16]) -> Option<&Vec<T>> {
        self.0.iter().find(|(a, _)| a == agent).map(|(_, v)| v)
    }
    pub fn iter(&self) -> impl Iterator<Item = (&Js, &Vec<T>)> {
        self.0.iter().map(|(a, v)| (a, v))
    }
    fn push(&mut self, agent: Js, item: T) {
        match self.0.iter_mut().find(|(a, _)| *a == agent) {
            Some((_, v)) => v.push(item),
            None => self.0.push((agent, vec![item])),
        }
    }
    fn order(&mut self) {
        let number = |a: &Js| text::lossy(a).parse::<u32>().ok().filter(|n| *n != u32::MAX && text::eq(a, &n.to_string()));
        self.0.sort_by_key(|(a, _)| number(a).map_or((1, 0), |n| (0, n)));
    }
}

#[derive(Debug)]
pub struct Live {
    pub running: ByAgent<Session>,
    pub off_bus: ByAgent<Off>,
    pub tree: Vec<Present>,
}

/// An agent named like what every JavaScript object answers to: the Node bus pushes into that answer and fails.
fn takes(agent: &[u16], map: &str) -> Result<(), Fail> {
    if config::inherited(agent).is_some() {
        return Err(Fail::new(text::j(&format!("{map}.push is not a function"))));
    }
    Ok(())
}

pub fn live_agents(root: &[u16], cfg: &Config) -> Result<Live, Fail> {
    let mut out = Live { running: ByAgent(Vec::new()), off_bus: ByAgent(Vec::new()), tree: Vec::new() };
    let here = config::resolve(&[root]);
    // every host is asked: they live side by side
    for host in host::all() {
        for Found { id, pid, folder, declared, mute, started, turn } in host.sessions() {
            let who = if mute { None } else { config::whoami(root, cfg, &folder, declared.as_deref()) };
            if config::find_root(&folder).is_some_and(|home| config::resolve(&[&home]) == here) {
                out.tree.push(Present { id: id.clone(), pid, cwd: folder.clone(), declared: declared.clone(), agent: who.clone(), bare: mute });
            }
            let Some(who) = who.filter(|w| !w.is_empty()) else {
                if let (Some(declared), false) = (declared, mute) {
                    if let Some(in_dir) = config::whoami(root, cfg, &folder, None).filter(|w| !w.is_empty()) {
                        takes(&in_dir, "offBus[inDir]")?;
                        out.off_bus.push(in_dir, Off { declared });
                    }
                }
                continue;
            };
            let since = started.map(|at| time::clock(Some(at), true)).unwrap_or_default();
            takes(&who, "out[who]")?;
            out.running.push(who, Session { id, pid, since, turn: turn(), command: host.words().command });
        }
    }
    out.running.order();
    Ok(out)
}
