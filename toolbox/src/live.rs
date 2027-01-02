//! Which sessions are alive, and what state each one is in. Every host tells its own (host/); here they are given to agents.

use crate::caller;
use crate::config::{self, Config};
use crate::host::{self, Found, Host};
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
    pub command: Js,
    /// of a program the config declares
    pub level0: bool,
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
    pub level0: bool,
}

/// A session in an agent's folder that declared itself off the bus: what it declared.
#[derive(Debug)]
pub struct Off {
    pub level0: bool,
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
    // every host is asked: they live side by side. Each with the names a config may give its program (None: it has none, and
    // its sessions are whoever their folder says), and with its entry when the config declares it
    let programs = caller::declared_in(cfg);
    let mut hosts: Vec<(&dyn Host, Option<Vec<Js>>, Option<&host::declared::Declared>)> = Vec::new();
    for host in host::all() {
        let name = host::host_program(&text::j(host.words().command));
        hosts.push((*host, name.map(|n| vec![text::j(n)]), None));
    }
    let mut processes: Vec<&Js> = Vec::new();
    for d in &programs {
        // one look at a process name, however many entries give it
        if let Some(p) = d.process.as_ref().filter(|p| !processes.contains(p)) {
            processes.push(p);
            hosts.push((d, Some(caller::names_of(p, &programs)), Some(d)));
        }
    }
    for (host, names, entry) in hosts {
        for found in host.sessions() {
            let Found { id, pid, folder, declared, mute, started, env: _ } = &found;
            let (pid, mute, started) = (*pid, *mute, *started);
            let named = if mute { None } else { config::whoami(root, cfg, folder, declared.as_deref()) };
            // a session of another program than the agent's is not that agent: it is nobody, here as on the command line
            let other = cfg.at(host::declared::CONFIG_KEY).is_some() && named.as_ref().is_some_and(|w| names.as_ref().is_some_and(|n| !n.contains(&caller::runs(cfg, w))));
            let who = if other { None } else { named };
            if config::find_root(folder).is_some_and(|home| config::resolve(&[&home]) == here) {
                out.tree.push(Present { id: id.clone(), pid, cwd: folder.clone(), declared: declared.clone(), agent: who.clone(), bare: mute, level0: entry.is_some() });
            }
            let Some(who) = who.filter(|w| !w.is_empty()) else {
                if let (Some(declared), false, false) = (declared, mute, other) {
                    if let Some(in_dir) = config::whoami(root, cfg, folder, None).filter(|w| !w.is_empty()) {
                        takes(&in_dir, "offBus[inDir]")?;
                        out.off_bus.push(in_dir, Off { declared: declared.clone(), level0: entry.is_some() });
                    }
                }
                continue;
            };
            let since = started.map(|at| time::clock(Some(at), true)).unwrap_or_default();
            takes(&who, "out[who]")?;
            let command = match entry {
                Some(d) if !d.start.is_empty() => text::join(&d.start, " "),
                Some(d) => d.process.clone().unwrap_or_default(),
                None => text::j(host.words().command),
            };
            // last, as Node asks it: only for a session that has an agent
            let turn = host.turn_of(&found);
            out.running.push(who, Session { id: id.clone(), pid, since, turn, command, level0: entry.is_some() });
        }
    }
    out.running.order();
    Ok(out)
}
