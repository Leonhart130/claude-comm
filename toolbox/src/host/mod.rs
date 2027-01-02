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

/// One window of the plan's use: how much, in percent, and when it empties (seconds), when that is said.
#[derive(Debug, Clone, Copy)]
pub struct Window {
    pub pct: f64,
    pub resets_at: Option<f64>,
}

/// F6. What a status bar's input says of the plan's use.
pub struct Plan<'a> {
    /// the short window, the long one
    pub windows: [Option<Window>; 2],
    /// the id of the session it is about, whatever the input holds there
    pub session: Option<&'a Value>,
    /// when the last request behind the figures was made, in ms, and when that is not known why
    pub asked: (Option<f64>, Option<Js>),
}

/// What the hooks and the bus read in what a hook receives.
#[derive(Debug, Clone, Copy)]
pub enum Field {
    /// the session's folder
    Folder,
    /// true on a turn that a hold made go on
    Continuing,
    /// what tells one conversation from another
    Transcript,
    /// set when the call is a sub-agent's, not the session's own
    SubAgent,
    SessionId,
    /// why a session started
    Source,
    /// the event's own name, said back in an answer
    EventName,
}

/// F5. What one line of a session's transcript says.
pub struct Line {
    /// a person's prompt: a turn starts
    pub prompt: bool,
    /// the context the call that wrote it was charged for, as its record gives it (JavaScript's `+` of what is there):
    /// None for a line with no call, or one that adds up to nothing
    pub tokens: Option<Value>,
    /// that `+` throws on what is there: Node stops at this line, and gives no figure
    pub throws: bool,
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
    /// whose plan the usage figures are
    pub plan: &'static str,
    /// what it does with a start's answer that is too long
    pub overflow: &'static str,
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
    /// its turn, read when asked: for a session of the project alone, never for every process of the machine
    pub turn: Box<dyn FnOnce() -> Turn>,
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
    /// F11. What the after-a-tool hook writes to be read: `event` is what the input called itself. None: it cannot be written.
    fn advise(&self, event: Option<&Value>, said: &[u16]) -> Option<Js>;
    /// F11. The longest answer a start may give, in UTF-16 units, before its host hands the model a piece of it.
    fn start_max(&self) -> usize;
    /// F5. How full the session of this transcript is: the figure of the model's last call, read from the tail of the file.
    /// A value as its file gives it (JavaScript's `+` of what is there); None when no call says.
    fn context(&self, transcript: &[u16], tail: f64) -> Option<Value>;
    /// F6. The plan's use in a status bar's input; None when it says none.
    fn plan<'a>(&self, input: &'a Value) -> Option<Plan<'a>>;
    /// F10. Whether a status command, as the host's settings hold one, is ours. Err where JavaScript throws.
    fn ours_status(&self, setting: Option<&Value>) -> Result<bool, Fail>;
    /// F10. Whether the agent at this folder has a session that writes a reading of the plan.
    fn feeds(&self, agent_root: &[u16]) -> Result<bool, Fail>;
    /// F10. Why it has none, in words.
    fn unfed(&self, agent_root: &[u16]) -> Js;
    /// whether a process is one of its sessions, by the base name of its `argv[0]`
    fn is_session(&self, name: &[u16]) -> bool;
    /// F3. What the session of this process is doing, by the record its environment points to.
    fn turn(&self, pid: &str, env: &[Js]) -> Turn;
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

/// What the session of one process is doing, asked of the host whose it is (the first when no name says).
pub fn turn_of_pid(pid: &str) -> Turn {
    let env = crate::procs::environ(pid).unwrap_or_default();
    let line = crate::procs::cmdline(pid).unwrap_or_default();
    let name = text::j(line.split('\0').next().unwrap_or("").rsplit('/').next().unwrap_or(""));
    let host = all().iter().copied().find(|h| h.is_session(&name)).unwrap_or(&claude::Claude);
    host.turn(pid, &env)
}

/// The host the words of a sentence are, when no session and no hook says: the first.
pub fn first() -> &'static dyn Host {
    &claude::Claude
}

/// An agent's program when the config says none.
pub const DEFAULT_PROGRAM: &str = "claude";
/// The other one a config may name: no host is behind it yet.
pub const OTHER_PROGRAM: &str = "codex";
/// The programs a config may name for an agent. A name is not a host: only the first has one behind it.
pub const PROGRAMS: [&str; 2] = [DEFAULT_PROGRAM, OTHER_PROGRAM];

/// The words of a launch, which only the first host has: nothing opens another's session yet.
pub use claude::{is_model, settings_file, EFFORTS, OWN_ARGS, PROJECT_FILE, WIDENS};

/// Where the first host keeps its own record of each live session, under a home folder.
pub fn record_dir(home: &[u16]) -> Js {
    claude::record_dir(home)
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

// ── install (P7b) ─────────────────────────────────────────────────────────────
/// F10. What the skill's file of an agent's folder says is decided by who stands there.
pub struct SkillAt<'a> {
    /// the agents of the folder, in the roster's order
    pub ids: &'a [Js],
    /// `String(cfg.leader)`
    pub leader: &'a [u16],
    pub is_leader: bool,
    pub has_leader: bool,
    /// the folder and the project as they really are
    pub home: &'a [u16],
    pub root: &'a [u16],
    /// the kit's folder
    pub here: &'a [u16],
}

/// F10. What the installer wants of an agent's settings.
pub struct Wanted<'a> {
    /// a relay threshold here: the hook after a tool hears every tool, not only the shell
    pub every_tool: bool,
    /// from the agent's folder to the project, both as they really are
    pub to_root: &'a [u16],
    /// the project asked for a status line
    pub status: bool,
    /// the person has one of their own at user level, which a project's would hide
    pub user_has_own: bool,
}

/// F10. What one agent program is given in an agent's folder, by the installer: which files, what they hold, and what of a
/// person's it leaves.
pub trait Setup: Sync {
    /// the folder it keeps in an agent's folder
    fn folder(&self) -> &'static str;
    /// below `folder()`: what runs its hooks, how to work on the bus, its settings
    fn stub_file(&self) -> &'static [&'static str];
    fn skill_file(&self) -> &'static [&'static str];
    fn settings_file(&self) -> &'static [&'static str];
    fn stub(&self) -> &'static str;
    fn skill(&self, at: &SkillAt) -> Js;
    /// the settings found, merged with ours: every key of a person's stays. Err where JavaScript throws.
    fn settings(&self, found: Value, wanted: &Wanted) -> Result<Value, Fail>;
    /// the settings found without what is ours in them, every other key where it was. None: nothing of ours there.
    fn disarmed(&self, found: Value) -> Result<Option<Value>, Fail>;
    /// whether the person has a status line of their own at user level
    fn user_status(&self) -> bool;
    /// the lines a formatter must not touch
    fn ignored(&self) -> Vec<&'static str>;
    /// the sessions of this program whose folder is `dir`, by pid, as `/proc` lists them
    fn running_in(&self, dir: &[u16]) -> Vec<Js>;
    /// how a person restarts one, in a sentence
    fn restart_by_hand(&self, dir: &[u16]) -> Js;
    /// where a person's own status line would stand
    fn own_status_places(&self) -> &'static str;
}

/// What a project is told, whatever its agents run: the README's text with `{{..}}` to fill, what the print of a release
/// hashes besides the bus's files, and the stub's part the program in front of the hook answers for.
pub struct Project {
    pub notice: &'static str,
    pub print_stub: &'static str,
    pub print_tail: &'static str,
    pub pin_stub: &'static str,
}

/// The installer's answers of the first host: what every project is told.
pub fn project() -> Project {
    claude::project()
}

/// Who writes an agent's files, by its "program" in the config. A name with no host behind it gets the first one's (a
/// released build holds one).
pub fn setup_of(program: Option<&str>) -> &'static dyn Setup {
    #[cfg(feature = "standin-host")]
    if program == Some(OTHER_PROGRAM) {
        return &standin::Standin;
    }
    let _ = program;
    &claude::Claude
}

/// Every host this build holds: what an agent that moved to another is taken out of.
pub fn setups() -> Vec<&'static dyn Setup> {
    #[allow(unused_mut)] // the test build adds its own
    let mut all: Vec<&'static dyn Setup> = vec![&claude::Claude];
    #[cfg(feature = "standin-host")]
    all.push(&standin::Standin);
    all
}

// ── P4: wake ────────────────────────────────────────────────────────────────────────────────────────────────────────

use crate::wake::Reading;

/// F4/F5. The last real call of a session: when it was made (ms) and the context it carried, as its file gives it.
#[derive(Debug)]
pub struct Call {
    pub at: f64,
    pub context: Value,
}

/// F4. The state of a transcript: "idle", "ending" or "busy", and the row that decided, if one did.
#[derive(Debug, Clone, Copy)]
pub struct Turning {
    pub state: &'static str,
    pub row: Option<usize>,
}

/// F4. What the rows written since a deferred action was armed say.
#[derive(Debug)]
pub enum Since {
    /// true once the turn that asked has closed
    Ended(bool),
    Cancel(Js),
}

/// F7. The keys of its input box, as characters typed.
#[derive(Debug)]
pub struct Keys {
    pub enter: &'static str,
    /// to the start, to the end of the line the cursor is on
    pub start: &'static str,
    pub end: &'static str,
    /// empties one visual line, from the end
    pub kill: &'static str,
}

/// F3. The runtime's own record of a process.
#[derive(Debug)]
pub enum Record {
    /// it cannot say
    Unknown,
    /// a positive absence
    Absent,
    /// `mine` false when it is another process's; `waiting` only when its start tick says it is this one's and it is on a dialog
    Found { mine: bool, waiting: bool },
}

/// What ringing a session asks of its host, beyond what every tool asks of it.
pub trait Rung: Host {
    /// F3. The runtime's record of this process, asked when no registry has it.
    fn record(&self, pid: &str) -> Record;
    /// F4. "idle", "busy", or nothing for a row that decides nothing. Err where JavaScript throws.
    fn row_verdict(&self, row: &Value) -> Result<Option<&'static str>, Fail>;
    /// F4. The state of a transcript, rows oldest first.
    fn turn_state(&self, rows: &[Value]) -> Result<Turning, Fail>;
    /// F4. The last real call among the rows.
    fn last_call(&self, rows: &[Value]) -> Result<Option<Call>, Fail>;
    /// F4. Which row decided, in words, as of `now`.
    fn describe(&self, state: &str, row: Option<&Value>, now: f64) -> Result<Js, Fail>;
    /// F4. What the rows written since a deferred action was armed say.
    fn since_arming(&self, rows: &[Value]) -> Result<Since, Fail>;
    /// F7. Its input box on a screen.
    fn at_rest(&self, screen: &[u16]) -> Reading;
    /// F7.
    fn keys(&self) -> &'static Keys;
}

/// Every host, as one that can be rung: the list of `all`, in its order.
fn rung() -> &'static [&'static dyn Rung] {
    #[cfg(not(feature = "standin-host"))]
    const ALL: &[&dyn Rung] = &[&claude::Claude];
    #[cfg(feature = "standin-host")]
    const ALL: &[&dyn Rung] = &[&claude::Claude, &standin::Standin];
    ALL
}

/// `basename(argv[0])` of a process, "" when it cannot be read.
pub fn name_of(pid: &str) -> Js {
    let line = crate::procs::cmdline(pid).unwrap_or_default();
    crate::paths::basename(&text::j(line.split('\0').next().unwrap_or("")), "")
}

/// The host a process is a session of, by its name: the first when no name says.
pub fn rung_of(pid: &str) -> &'static dyn Rung {
    let name = name_of(pid);
    rung().iter().copied().find(|h| h.is_session(&name)).unwrap_or(&claude::Claude)
}

// ── watch ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/// F3. The id of the conversation the process `pid`, started at `start`, holds now: by the record its host keeps of it,
/// found with OUR environment. None when no record says, or one of another process.
pub fn running_id(pid: f64, start: Option<f64>) -> Option<Js> {
    let line = crate::procs::cmdline(&text::number(pid)).unwrap_or_default();
    let name = text::j(line.split('\0').next().unwrap_or("").rsplit('/').next().unwrap_or(""));
    #[cfg(feature = "standin-host")]
    if standin::Standin.is_session(&name) {
        return standin::running_id(pid, start);
    }
    let _ = name;
    claude::running_id(pid, start)
}
