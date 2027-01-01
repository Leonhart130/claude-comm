//! The agent program the agents run in: the ONLY folder that knows a vendor. Everything else asks it and never names one.
//! Changing company is one file here. The questions are the ones of exchange/hosts/DESIGN.md: F1 the process, F3 the
//! session's own record, F11 the hooks; and the words the sentences need.

mod claude;
#[cfg(feature = "standin-host")]
mod standin;

use crate::text::{self, Js};
use crate::json::{Obj, Value};

/// A live session's TURN, as the host's own record says it. Every miss says why, never a guess.
#[derive(Debug, Default)]
pub struct Turn {
    /// "busy" or "idle"
    pub state: Option<&'static str>,
    pub waiting: bool,
    /// the record's word when it is neither
    pub status: Option<Js>,
    /// Some(None) is a record with no time in it
    pub at: Option<Option<f64>>,
    pub why: Option<Js>,
}

impl Turn {
    pub fn unknown(why: Js) -> Turn {
        Turn { why: Some(why), ..Turn::default() }
    }

    /// The keys `who --json` spreads into a session.
    pub fn put(&self, o: &mut Obj) {
        o.put("state", self.state.map_or(Value::Null, |s| Value::Str(text::j(s))));
        if self.waiting {
            o.put("waiting", Value::Bool(true));
        }
        if let Some(status) = &self.status {
            o.put_str("status", status);
        }
        if let Some(at) = self.at {
            o.put("at", at.map_or(Value::Null, Value::Num));
        }
        if let Some(why) = &self.why {
            o.put_str("why", why);
        }
    }
}

/// What the bus reads in what a hook receives.
#[derive(Debug, Clone, Copy)]
pub enum Field {
    /// the session's folder
    Folder,
    /// true on a turn that a hold made go on
    Continuing,
    /// what tells one conversation from another
    Transcript,
}

/// The words of this host in the bus's sentences.
#[derive(Debug)]
pub struct Words {
    /// what is typed to start a session
    pub command: &'static str,
    pub product: &'static str,
    /// its shell tool
    pub shell: &'static str,
    /// its command that empties a conversation
    pub fresh: &'static str,
}

pub trait Host: Sync {
    /// F1. A command line of this program, from its own name on; None for any other.
    fn session_line<'a>(&self, cmdline: &'a str) -> Option<&'a str>;
    /// F1. A session started without hooks: no mail, no agent.
    fn without_hooks(&self, line: &str, env: &[Js]) -> bool;
    /// F3. The state of the turn of the session in process `pid`.
    fn turn(&self, pid: &str, env: &[Js]) -> Turn;
    /// F11. The key of a field in what a hook receives (a JSON object on stdin).
    fn field(&self, field: Field) -> &'static str;
    /// F11. What the end-of-turn hook writes to hold the turn and be read. None: it cannot be written.
    fn hold(&self, reason: &[u16]) -> Option<Js>;
    /// F11. What the session-start hook writes to be read.
    fn tell(&self, said: &[u16]) -> Option<Js>;
    fn words(&self) -> &'static Words;
}

/// The host of this program. A released build holds one, and no config, argument or variable picks another: the stand-in
/// is not even compiled into it (`--features standin-host`, which test/port-agree.mjs builds and toolbox/build.mjs never).
pub fn current() -> &'static dyn Host {
    #[cfg(feature = "standin-host")]
    if std::env::var_os("TOOLBOX_HOST").is_some_and(|v| v == "standin") {
        return &standin::Standin;
    }
    &claude::Claude
}
