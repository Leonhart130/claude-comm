//! TERM, INT and HUP with `std` alone: the program runs itself again through `env --block-signal`, which leaves the three
//! blocked, and reads in /proc which of them is waiting. A child inherits the block, so this is for a program that starts
//! nothing after it: the watch, and no other.

use crate::procs::{self, Limits};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::process::CommandExt;
use std::process::Command;
use std::sync::mpsc::Sender;
use std::time::Duration;

const FLAG: &str = "--block-signal=TERM,INT,HUP";
/// HUP, INT, TERM as bits of /proc/<pid>/status, lowest number first: the order the system hands them over.
const ASKED: [(u64, &str, i32); 3] = [(1, "SIGHUP", 1), (2, "SIGINT", 2), (1 << 14, "SIGTERM", 15)];
const ALL: u64 = 1 | 2 | (1 << 14);
/// How often the waiting signals are read.
const LOOK: Duration = Duration::from_millis(200);

#[derive(Debug, Clone, Copy)]
pub struct Signal {
    pub name: &'static str,
    pub number: i32,
}

/// One mask of /proc/self/status.
fn mask(status: &str, key: &str) -> u64 {
    status.lines().find_map(|l| l.strip_prefix(key)).and_then(|v| u64::from_str_radix(v.trim(), 16).ok()).unwrap_or(0)
}

fn status() -> String {
    std::fs::read_to_string("/proc/self/status").unwrap_or_default()
}

fn blocked() -> bool {
    mask(&status(), "SigBlk:") & ALL == ALL
}

pub fn waiting() -> Option<Signal> {
    let status = status();
    let pending = mask(&status, "ShdPnd:") | mask(&status, "SigPnd:");
    ASKED.iter().find(|(bit, ..)| pending & bit != 0).map(|&(_, name, number)| Signal { name, number })
}

/// Comes back only when the three are blocked, or cannot be: false then, and a stop ends the watch as the system does it.
/// The same process goes on: same pid, same parent.
pub fn block() -> bool {
    if blocked() {
        return true;
    }
    let Ok(me) = std::env::current_exe() else { return false };
    // `env` would take such a path for a variable, and run the machine's own `watch`
    if me.as_os_str().as_bytes().contains(&b'=') {
        return false;
    }
    // the trial answers with its own mask: an `env` that ends well and blocks nothing would be asked again after the exec,
    // and for ever
    let mut asked = Command::new("env");
    asked.args([FLAG, "cat", "/proc/self/status"]);
    let done = procs::spawn_sync(asked, Limits { time: Duration::from_secs(5), kill: true, read: true });
    if done.status != Some(0) || mask(&String::from_utf8_lossy(&done.stdout), "SigBlk:") & ALL != ALL {
        return false;
    }
    let _ = Command::new("env").arg(FLAG).arg(me).args(std::env::args_os().skip(1)).exec();
    false
}

/// Tells `to` of the first signal that waits, then gives the program a moment to end by itself: a pass that is held (a
/// `who` that does not answer, a file that is a FIFO) does not hold a stop, and `held` then ends it.
pub fn look(to: Sender<Signal>, held: impl FnOnce(Signal) + std::marker::Send + 'static) -> bool {
    std::thread::Builder::new()
        .spawn(move || loop {
            std::thread::sleep(LOOK);
            if let Some(signal) = waiting() {
                let _ = to.send(signal);
                std::thread::sleep(Duration::from_millis(700));
                held(signal);
                return;
            }
        })
        .is_ok()
}
