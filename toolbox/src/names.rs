//! Our own names, every one of them, in this one file: every project's texts, settings and scripts use them, so they stay.
//! The only place outside `host/` where one vendor's word is let stand (test/port-agree.mjs reads the source for it).

/// The bus.
macro_rules! bus_name {
    () => {
        "claude-comm"
    };
}
/// The tag its messages open with.
pub const TAG: &str = concat!("[", bus_name!(), "]");
/// How a session declares which agent it is.
pub const AGENT_VAR: &str = "CLAUDE_COMM_AGENT";
/// What the launcher's own variables start with.
pub const VAR_PREFIX: &str = "CLAUDE_COMM_";
/// Another folder for what lives with this boot (the session registry): the checks' own.
pub const RUNTIME_VAR: &str = "CLAUDE_COMM_RUNTIME";
/// Another folder of transcripts than the host's: the checks' own.
pub const PROJECTS_VAR: &str = "CLAUDE_COMM_PROJECTS";
/// leak-check's private list, and the content it holds at once.
pub const WORDS_VAR: &str = "CLAUDE_COMM_PRIVATE_WORDS";
pub const CHUNK_VAR: &str = "CLAUDE_COMM_LEAK_CHUNK_BYTES";
pub const WORDS_FILE: [&str; 3] = [".config", bus_name!(), "private-words"];
/// The first line of the help, before the name of the agent program.
pub const TITLE: &str = concat!(bus_name!(), " — hub-and-spoke message bus for ");
/// The toolbox's own name, in the sentences that say which version runs.
macro_rules! toolbox_name {
    () => {
        "Claude Toolbox"
    };
}

// ── install (P7b) ─────────────────────────────────────────────────────────────
/// The installer's: every path it writes is said on stderr when this is set.
pub const INSTALL_TRACE_VAR: &str = "CLAUDE_COMM_INSTALL_TRACE";
/// What the installer's marked lines open with (a reader finds them by these, never by the prose).
pub const WRITE_LINE: &str = concat!(bus_name!(), "-write: ");
pub const REMOVE_LINE: &str = concat!(bus_name!(), "-remove: ");
pub const NESTED_LINE: &str = concat!(bus_name!(), "-nested: ");
pub const DRIFT_LINE: &str = concat!(bus_name!(), "-drift: ");
/// The installer's refusal to merge into a settings file it cannot read.
pub const UNREAD_SETTINGS: &str = concat!("settings with only ", bus_name!(), "'s hooks. Fix the JSON, then re-run.");

// ── P4: reopen ──────────────────────────────────────────────────────────────────────────────────────────────────────
/// The mark a window opened for an agent carries: what may close it.
pub const LAUNCHED_VAR: &str = "CLAUDE_COMM_LAUNCHED";
/// A terminal server started for the checks: never taken for a real opening.
pub const BENCH_MARK: &str = "CLAUDE_COMM_BENCH=1";

// ── boot (P7c) ──
/// Where the toolbox keeps its throwaway copies, under the home folder.
pub const SCRATCH: &str = "claude-toolbox-scratch";
/// What boot's header calls the project.
pub const PROJECT: &str = toolbox_name!();
