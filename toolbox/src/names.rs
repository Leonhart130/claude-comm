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

// ── P4: reopen ──────────────────────────────────────────────────────────────────────────────────────────────────────
/// The mark a window opened for an agent carries: what may close it.
pub const LAUNCHED_VAR: &str = "CLAUDE_COMM_LAUNCHED";
/// A terminal server started for the checks: never taken for a real opening.
pub const BENCH_MARK: &str = "CLAUDE_COMM_BENCH=1";

// ── P5: launch, close, relay ──
/// The installer, as a sentence names it.
pub const INSTALLER: &str = concat!("node <", bus_name!(), ">/install.mjs");
