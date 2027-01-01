//! Which sessions are alive, and what state each one is in. /proc says what is alive; the runtime's own record what its turn is.

use crate::config::{self, Config};
use crate::host;
use crate::names::AGENT_VAR;
use crate::text::{self, Js};
use crate::{procs, time, Fail};
pub use crate::host::Turn;
use std::os::unix::fs::MetadataExt;

#[derive(Debug)]
pub struct Session {
    pub pid: u32,
    /// its start, said as the bus says a time; "" when /proc gave none
    pub since: Js,
    pub turn: Turn,
}

/// A session in this project's tree, whatever it is on the bus.
#[derive(Debug)]
pub struct Present {
    pub pid: u32,
    pub cwd: Js,
    pub declared: Option<Js>,
    pub agent: Option<Js>,
    pub bare: bool,
}

/// A session in an agent's folder that declared itself off the bus: its pid as text, what it declared.
#[derive(Debug)]
pub struct Off {
    pub pid: String,
    pub declared: Js,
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
        return Err(Fail::new(text::j(&format!("({map} ||= []).push is not a function"))));
    }
    Ok(())
}

pub fn live_agents(root: &[u16], cfg: &Config) -> Result<Live, Fail> {
    let mut out = Live { running: ByAgent(Vec::new()), off_bus: ByAgent(Vec::new()), tree: Vec::new() };
    let here = config::resolve(&[root]);
    let host = host::current();
    for pid in procs::pids() {
        let Some(line) = procs::cmdline(&pid) else { continue };
        let Some(cmd) = host.session_line(&line) else { continue };
        let Some(cwd) = procs::cwd(&pid) else { continue };
        let number: u32 = pid.parse().unwrap_or(0);
        // each process's OWN declaration
        let env = procs::environ(&pid).unwrap_or_default();
        let key = text::j(&format!("{AGENT_VAR}="));
        let declared = env.iter().find_map(|e| e.strip_prefix(key.as_slice())).map(text::trim).filter(|d| !d.is_empty());
        let bare = host.without_hooks(cmd, &env);
        let who = if bare { None } else { config::whoami(root, cfg, &cwd, declared.as_deref()) };
        if config::find_root(&cwd).is_some_and(|home| config::resolve(&[&home]) == here) {
            out.tree.push(Present { pid: number, cwd: cwd.clone(), declared: declared.clone(), agent: who.clone(), bare });
        }
        let Some(who) = who.filter(|w| !w.is_empty()) else {
            if let (Some(declared), false) = (declared, bare) {
                if let Some(in_dir) = config::whoami(root, cfg, &cwd, None).filter(|w| !w.is_empty()) {
                    takes(&in_dir, "offBus[inDir]")?;
                    out.off_bus.push(in_dir, Off { pid: pid.clone(), declared });
                }
            }
            continue;
        };
        let since = std::fs::metadata(format!("/proc/{pid}"))
            .ok()
            .map(|m| time::clock(Some(time::date_of_mtime(time::mtime_ms(m.mtime(), m.mtime_nsec()))), true))
            .unwrap_or_default();
        takes(&who, "out[who]")?;
        let turn = host.turn(&pid, &env);
        out.running.push(who, Session { pid: number, since, turn });
    }
    out.running.order();
    Ok(out)
}
