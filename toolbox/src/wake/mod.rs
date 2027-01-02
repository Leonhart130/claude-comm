//! `wake`: make an idle agent take a turn by typing the doorbell in its window, and never anything else (bin/wake.mjs, its
//! header holds the ten rules). The only tool that types where a person may be writing. The screen, the transcript and the
//! runtime's record are the host's (`host::Rung`); the windows are the terminal's (`terminal`).

pub mod agent;
pub mod bus;
pub mod lock;
mod pathchars;
pub mod read;
pub mod reading;
pub mod run;
pub mod typing;

pub use reading::Reading;
pub use run::run;
