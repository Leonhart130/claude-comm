//! The agent programs the agents run in: the ONLY folder that knows a vendor. Everything else asks it and never names one.
//! Changing company is one file here. The questions are the ones of exchange/hosts/DESIGN.md: F1 the sessions that are
//! alive, F3 what each is doing, F11 the hooks; and the words the sentences need. Several hosts live side by side, in one
//! project and on one machine: a scan asks every one, and a hook asks the one that calls.

mod claude;
#[cfg(feature = "standin-host")]
mod standin;

use crate::text::{self, Js};
use crate::json::{Obj, Value};
use crate::Fail;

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

/// F5. What one line of a session's transcript says.
pub struct Line {
    /// a person's prompt: a turn starts
    pub prompt: bool,
    /// the context the call that wrote it was charged for, as its record gives it (JavaScript's `+` of what is there):
    /// None for a line with no call, or one that adds up to nothing
    pub tokens: Option<Value>,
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

/// A live session, as its host tells it. One process is not one session: it is named by an id of its host's.
pub struct Found {
    pub id: Js,
    /// its process, when it has one of its own
    pub pid: Option<u32>,
    pub folder: Js,
    /// the agent it declared itself to be
    pub declared: Option<Js>,
    /// started without hooks: no mail, no agent
    pub mute: bool,
    /// when it started, in ms
    pub started: Option<f64>,
    pub turn: Turn,
}

pub trait Host: Sync {
    /// F1 and F3. Every live session of this program, on the whole machine.
    fn sessions(&self) -> Vec<Found>;
    /// F11. The key of a field in what a hook receives (a JSON object on stdin).
    fn field(&self, field: Field) -> &'static str;
    /// F11. What the end-of-turn hook writes to hold the turn and be read. None: it cannot be written.
    fn hold(&self, reason: &[u16]) -> Option<Js>;
    /// F11. What the session-start hook writes to be read.
    fn tell(&self, said: &[u16]) -> Option<Js>;
    fn words(&self) -> &'static Words;
    /// F5. A line of a transcript of its own (its bytes, no line end): None when it is no record.
    fn transcript_line(&self, line: &[u8]) -> Option<Line>;
    /// F11. The command line a call is about to run in this host's shell, read in what the before-a-tool hook received:
    /// None for another tool's call. Err where JavaScript throws on that input.
    fn shell_call<'a>(&self, payload: &'a Value) -> Result<Option<&'a Js>, Fail>;
    /// F11. What the before-a-tool hook writes to refuse the call. None: it cannot be written.
    fn refuse(&self, reason: &[u16]) -> Option<Js>;
    /// whether a process is one of its sessions, by the base name of its `argv[0]`
    fn is_session(&self, name: &[u16]) -> bool;
}

/// Every host of this program. A released build holds one: the stand-in is not even compiled into it
/// (`--features standin-host`, which test/port-agree.mjs builds and toolbox/build.mjs never), and no config, argument or
/// variable adds it.
pub fn all() -> &'static [&'static dyn Host] {
    #[cfg(not(feature = "standin-host"))]
    const ALL: &[&dyn Host] = &[&claude::Claude];
    #[cfg(feature = "standin-host")]
    const ALL: &[&dyn Host] = &[&claude::Claude, &standin::Standin];
    ALL
}

/// The walk to the session above asks this: a session of any host.
pub fn is_session(name: &[u16]) -> bool {
    all().iter().any(|h| h.is_session(name))
}

/// The programs a config may name for an agent. A name is not a host: only the first has one behind it.
pub const PROGRAMS: [&str; 2] = ["claude", "codex"];
/// An agent's program when the config says none.
pub const DEFAULT_PROGRAM: &str = "claude";

/// Where the first host keeps its own record of each live session, under a home folder.
pub fn record_dir(home: &[u16]) -> Js {
    claude::record_dir(home)
}

/// The host of what no session and no hook decides.
pub fn first() -> &'static dyn Host {
    &claude::Claude
}

/// The folder of the first host's transcripts of the sessions started in `cwd`; `named` stands for the host's own when it
/// is not empty.
pub fn transcripts_of(home: &[u16], cwd: &[u16], named: &[u16]) -> Js {
    claude::transcripts_of(home, cwd, named)
}

/// Whether a file of that folder is a transcript, and the session's id in its name.
pub fn is_transcript(name: &[u16]) -> bool {
    claude::is_transcript(name)
}

pub fn transcript_id(base: &[u16]) -> Js {
    claude::transcript_id(base)
}

/// The id a session was launched with, in the target of a file its process holds open: its scratch folder.
pub fn launched_id(target: &[u16]) -> Option<Js> {
    claude::launched_id(target)
}

/// The host a hook is called by, told by what it received.
pub fn caller(payload: &Value) -> &'static dyn Host {
    #[cfg(feature = "standin-host")]
    if standin::calls(payload) {
        return &standin::Standin;
    }
    let _ = payload;
    &claude::Claude
}

/// The words of a sentence no session and no hook decides, until the config says which host an agent runs (F2): the first
/// host's.
pub fn words() -> &'static Words {
    claude::Claude.words()
}
