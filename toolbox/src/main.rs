//! `toolbox <tool> ...`: the first word is the tool. `toolbox --print` is the source's print (toolbox/build.mjs).

#![forbid(unsafe_code)]

use std::io::Write;
use toolbox::text::{self, Js};
use toolbox::Out;

/// Put in by toolbox/build.mjs: what the installer compares with the source it ships.
const PRINT: &str = match option_env!("TOOLBOX_PRINT") {
    Some(p) => p,
    None => "unknown",
};

fn main() {
    let args: Vec<Js> = std::env::args_os().skip(1).map(|a| toolbox::files::name(&a)).collect();
    let word = |i: usize| args.get(i).map(|a| text::lossy(a)).unwrap_or_default();
    let mut out = Out::default();
    // the judge's build alone: `<tool> probe <function>` calls one function with values read on stdin
    #[cfg(feature = "standin-host")]
    if word(1) == "probe" {
        std::process::exit(toolbox::probe::run(&word(0), &word(2)));
    }
    let code = match word(0).as_str() {
        "--print" if args.len() == 1 => {
            // a build holding the judge's stand-in never passes for a released one
            let standin = if cfg!(feature = "standin-host") { "+standin" } else { "" };
            let _ = writeln!(std::io::stdout(), "{PRINT}{standin}");
            0
        }
        "comm" => {
            if word(1) == "hook" {
                // `panic = "abort"` cannot be caught, but this runs first: a broken bus never breaks a session
                std::panic::set_hook(Box::new(|_| std::process::exit(0)));
            }
            toolbox::comm::run(args.get(1..).unwrap_or_default(), &mut out)
        }
        "config" => toolbox::rules::run(args.get(1..).unwrap_or_default(), &mut out),
        "hook" => {
            // as above; a hook says what it says as it goes, and ends here
            std::panic::set_hook(Box::new(|_| std::process::exit(0)));
            std::process::exit(toolbox::hook::run(args.get(1..).unwrap_or_default()));
        }
        "usage" => toolbox::usage::run(args.get(1..).unwrap_or_default(), &mut out),
        "relay-due" => toolbox::relay_due::run(args.get(1..).unwrap_or_default(), &mut out),
        "registry" => toolbox::registry::run(&mut out),
        "relay-guard" => toolbox::guard::run(args.get(1..).unwrap_or_default(), &mut out),
        "team" => toolbox::team::run(args.get(1..).unwrap_or_default(), &mut out),
        "wake" => toolbox::wake::run(args.get(1..).unwrap_or_default(), &mut out),
        "reopen" => toolbox::reopen::run(args.get(1..).unwrap_or_default(), &mut out),
        "launch" => toolbox::launch::run(args.get(1..).unwrap_or_default(), &mut out),
        "close" => toolbox::close::run(args.get(1..).unwrap_or_default(), &mut out),
        "relay" => toolbox::relay::run(args.get(1..).unwrap_or_default(), &mut out),
        _ => {
            out.error(&text::j("usage: toolbox comm <verb> [arguments] | toolbox hook <event> <stub> | toolbox usage [--json] | toolbox relay-due <agent> <transcript> | toolbox config [--file <path>] | toolbox registry | toolbox relay-guard [--agent <name>] | toolbox team [--board | --withdraw <agent>] | toolbox wake [--root <dir>] [--agent <name>] [--dry-run] [--json] | toolbox reopen <agent> [--root <dir>] | toolbox launch <agent> ... | toolbox close [--agent <x>] | toolbox relay [--guard <cmd>] | toolbox --print"));
            2
        }
    };
    // an answer cut short is no success; a hook has said its own and exits 0 whatever happens
    let cut = !out.flush() && code == 0 && word(1) != "hook";
    std::process::exit(if cut { 1 } else { code });
}
