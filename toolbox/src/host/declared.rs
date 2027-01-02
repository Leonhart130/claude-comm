//! A program DECLARED in the config, with no code: level 0 (exchange/hosts/DESIGN.md). Its sessions are the processes of the
//! name its entry gives, by their folder. Nothing else of it can be read: every other question answers "cannot", with its
//! reason and the words "level 0". Never idle, never 0, never silence.
//!
//! `"programs": {"<name>": {"process": "<bare name>", "start": ["<word>", ...], "instructions": "<file>"}}`

use super::{Field, Found, Host, Plan, Turn, Words};
use crate::json::Value;
use crate::text::{self, Js};
use crate::{procs, Fail};

/// What a level-0 session is said to be doing.
pub const CANNOT_SAY: &str = "cannot say (level 0)";

/// The keys of the config's object, and of one entry of it.
pub const CONFIG_KEY: &str = "programs";
pub const ENTRY_KEYS: [&str; 3] = ["process", "start", "instructions"];

/// Programs known by the name of their process where no config declares them: (process, program). Read on paper, none run.
pub const KNOWN: &[(&str, &str)] = &[
    ("codex", "codex"),               // exchange/codex/FACTS-0.180.0.md §4: a native binary, its process is `codex`
    ("codex-linux-sandbox", "codex"), // its sandbox's launcher; not in the facts, not measured
    ("gemini", "gemini"),             // exchange/hosts/FACTS-market.md, Gemini 1: a node script, `ps` may well say `node`
    ("copilot", "copilot"),           // FACTS-market.md, Copilot 1
    ("grok", "grok"),                 // FACTS-market.md, Grok 1
    ("opencode", "opencode"),         // FACTS-market.md, OpenCode 1
    ("agy", "agy"),                   // FACTS-market.md, "Others": Antigravity CLI
    ("cursor-agent", "cursor-agent"), // FACTS-market.md, the old Cursor CLI
];

/// What a program leaves in the environment of the commands its agent runs, for a sandbox that hides its processes (a PID
/// namespace of its own): (variable, program). Asked only where no agent program is seen above.
pub const MARKS: &[(&str, &str)] = &[
    ("CODEX_THREAD_ID", "codex"), // FACTS-0.180.0.md §5 and §8
];

/// The words that widen an agent's rights in the other programs, as `WIDENS` has them for the first one.
/// FACTS-market.md row 5 of each; FACTS-0.180.0.md §2 and §6.
pub const OTHER_WIDENS: &[&str] = &[
    "--yolo", "--approval-mode", "--skip-trust", "--allow-all", "--allow-all-tools", "--no-ask-user", "--autopilot", "--always-approve", "--auto",
    "--dangerously-bypass-approvals-and-sandbox", "--dangerously-bypass-hook-trust", "-a", "--ask-for-approval", "--approve-for-me",
];

/// Names a process must not be declared by: every shell, every runtime and ourselves would pass for a session.
const NOT_A_PROGRAM: &[&str] = &["sh", "bash", "dash", "zsh", "fish", "env", "node", "nodejs", "bun", "deno", "python", "python3", "systemd", "toolbox"];

/// Why this cannot be the name of a program's process, or None.
pub fn process_fault(p: &[u16]) -> Option<&'static str> {
    if p.is_empty() || text::eq(p, ".") || text::eq(p, "..") || p.iter().any(|&c| c <= 0x1f || (0x7f..=0x9f).contains(&c)) {
        return Some("is no name of a process");
    }
    if p.contains(&u16::from(b'/')) {
        return Some("is a path: the bare name of the process is wanted");
    }
    if super::host_program(p).is_some() {
        return Some("is a host's already");
    }
    NOT_A_PROGRAM.iter().any(|n| text::eq(p, n)).then_some("is a shell or a runtime, every one of which would pass for a session of this program")
}

/// What lets a sandboxed command of the program whose process is `process` write the bus's folder.
pub fn sandbox_hint(process: &[u16], folder: &[u16]) -> Js {
    if text::eq(process, "codex") {
        cat!["start it with --add-dir ", folder]
    } else {
        cat!["it must be let write ", folder]
    }
}

/// One entry of "programs", as far as it can be read.
#[derive(Debug, Clone)]
pub struct Declared {
    pub name: Js,
    /// None: its sessions cannot be seen
    pub process: Option<Js>,
    /// said, not used: nothing starts it yet
    pub start: Vec<Js>,
    pub instructions: Option<Js>,
}

impl Declared {
    fn read(name: &[u16], v: &Value) -> Declared {
        let process = v.at("process").and_then(Value::str).filter(|p| process_fault(p).is_none()).cloned();
        let start = match v.at("start") {
            Some(Value::Arr(a)) => a.0.iter().filter_map(Value::str).cloned().collect(),
            _ => Vec::new(),
        };
        let instructions = v.at("instructions").and_then(Value::str).filter(|f| !f.is_empty()).cloned();
        Declared { name: name.to_vec(), process, start, instructions }
    }
}

/// Every program a config (the whole file's value) declares. A host's name declares nothing: that host stays itself.
pub fn all_of(config: &Value) -> Vec<Declared> {
    let Some(programs) = config.at(CONFIG_KEY).and_then(Value::obj) else { return Vec::new() };
    programs.iter().filter(|(name, _)| super::host_program(name).is_none()).map(|(name, v)| Declared::read(name, v)).collect()
}

/// The base name of a command line's `argv[0]`.
pub fn argv0_name(cmdline: &str) -> Js {
    text::j(cmdline.split('\0').next().unwrap_or("").rsplit('/').next().unwrap_or(""))
}

const WORDS: Words = Words {
    command: "",
    product: "a declared program",
    shell: "shell",
    fresh: "a fresh start (level 0: none can be given)",
    plan: "a declared program's",
    overflow: "level 0: nothing is handed to it at a start",
};

impl Host for Declared {
    /// F1: a matching process is evidence of presence. A helper can match too.
    fn sessions(&self) -> Vec<Found> {
        let Some(process) = &self.process else { return Vec::new() };
        procs::matching(|line| argv0_name(line) == *process)
            .into_iter()
            .map(|p| Found {
                id: text::j(&p.pid),
                pid: p.pid.parse().ok(),
                declared: procs::declared(&p.env),
                mute: false,
                started: procs::started(&p.pid),
                folder: p.cwd,
                env: p.env,
            })
            .collect()
    }
    // no hook of it is read or answered
    fn field(&self, _: Field) -> &'static str {
        ""
    }
    fn hold(&self, _: &[u16]) -> Option<Js> {
        None
    }
    fn tell(&self, _: &[u16]) -> Option<Js> {
        None
    }
    fn words(&self) -> &'static Words {
        &WORDS
    }
    fn advise(&self, _: Option<&Value>, _: &[u16]) -> Option<Js> {
        None
    }
    fn start_max(&self) -> usize {
        0
    }
    fn context(&self, _: &[u16], _: f64) -> Option<Value> {
        None
    }
    fn plan<'a>(&self, _: &'a Value) -> Option<Plan<'a>> {
        None
    }
    fn ours_status(&self, _: Option<&Value>) -> Result<bool, Fail> {
        Ok(false)
    }
    fn feeds(&self, _: &[u16]) -> Result<bool, Fail> {
        Ok(false)
    }
    fn unfed(&self, _: &[u16]) -> Js {
        cat![self.name, " is level 0: no session of it writes a reading of the plan"]
    }
    fn is_session(&self, name: &[u16]) -> bool {
        self.process.as_ref().is_some_and(|p| p == name)
    }
    fn turn(&self, _: &str, _: &[Js]) -> Turn {
        Turn::unknown(text::j(CANNOT_SAY))
    }
}
