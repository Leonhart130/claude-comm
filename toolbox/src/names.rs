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
/// The first line of the help, before the name of the agent program.
pub const TITLE: &str = concat!(bus_name!(), " — hub-and-spoke message bus for ");
/// The toolbox's own name, in the sentences that say which version runs.
macro_rules! toolbox_name {
    () => {
        "Claude Toolbox"
    };
}

// ── boot (P7c) ──
/// The installer's marked lines, read by name and never scraped (P7b names them the same).
pub const DRIFT_LINE: &str = concat!(bus_name!(), "-drift: ");
pub const NESTED_LINE: &str = concat!(bus_name!(), "-nested: ");
/// Where the toolbox keeps its throwaway copies, under the home folder.
pub const SCRATCH: &str = "claude-toolbox-scratch";
/// What boot's header calls the project.
pub const PROJECT: &str = toolbox_name!();
