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
        "install" => {
            std::process::exit(toolbox::install::run(args.get(1..).unwrap_or_default(), &mut out));
        }
        "claim" => toolbox::claim::run(args.get(1..).unwrap_or_default(), &mut out),
        "config" => toolbox::rules::run(args.get(1..).unwrap_or_default(), &mut out),
        "hook" => {
            // as above; a hook says what it says as it goes, and ends here
            std::panic::set_hook(Box::new(|_| std::process::exit(0)));
            std::process::exit(toolbox::hook::run(args.get(1..).unwrap_or_default()));
        }
        "usage" => toolbox::usage::run(args.get(1..).unwrap_or_default(), &mut out),
        "relay-due" => toolbox::relay_due::run(args.get(1..).unwrap_or_default(), &mut out),
        "registry" => toolbox::registry::run(&mut out),
        "context" => toolbox::context::run(args.get(1..).unwrap_or_default(), &mut out),
        "leak-check" => {
            // a scan that stops says so and is no clean answer
            std::panic::set_hook(Box::new(|_| {
                let _ = writeln!(std::io::stderr(), "✗ leak-check FAILED: the program stopped - nothing was checked");
                std::process::exit(2)
            }));
            toolbox::leak::run(args.get(1..).unwrap_or_default(), &mut out)
        }
        "cd-guard" => {
            // a guard that breaks must not break a session
            std::panic::set_hook(Box::new(|_| std::process::exit(0)));
            toolbox::cd_guard::run(&mut out)
        }
        "relay-guard" => toolbox::guard::run(args.get(1..).unwrap_or_default(), &mut out),
        "team" => toolbox::team::run(args.get(1..).unwrap_or_default(), &mut out),
        "wake" => toolbox::wake::run(args.get(1..).unwrap_or_default(), &mut out),
        "reopen" => toolbox::reopen::run(args.get(1..).unwrap_or_default(), &mut out),
        "watch" => {
            // what nobody caught: Node's watch would end with 1
            std::panic::set_hook(Box::new(|_| std::process::exit(1)));
            toolbox::watch::run(args.get(1..).unwrap_or_default(), &mut out)
        }
        "boot" => toolbox::boot::run(args.get(1..).unwrap_or_default(), &mut out),
        "exchange-bell" => toolbox::exchange_bell::run(args.get(1..).unwrap_or_default(), &mut out),
        // the gate's watchdog, which boot starts: it says what it says as it goes
        "boot-watchdog" => std::process::exit(toolbox::boot::watchdog::run(args.get(1..).unwrap_or_default())),
        _ => {
            out.error(&text::j("usage: toolbox comm <verb> [arguments] | toolbox hook <event> <stub> | toolbox claim take|list|release ... | toolbox usage [--json] | toolbox relay-due <agent> <transcript> | toolbox config [--file <path>] | toolbox registry | toolbox relay-guard [--agent <name>] | toolbox install [<root>] [--check | --add-agent <name>[=<dir>] | --release <label>] | toolbox team [--board | --withdraw <agent>] | toolbox context [--sessions | --hook | --transcript <path> | --pid <pid>] | toolbox cd-guard | toolbox leak-check <mode> | toolbox wake [--root <dir>] [--agent <name>] [--dry-run] [--json] | toolbox reopen <agent> [--root <dir>] | toolbox watch [--every <s>] | toolbox boot [--fast|--json|--stamps|--hook|--close] | toolbox exchange-bell --peer <name> --ref <file> | toolbox --print"));
            2
        }
    };
    // an answer cut short is no success; a hook has said its own and exits 0 whatever happens
    let cut = !out.flush() && code == 0 && word(1) != "hook" && word(0) != "cd-guard";
    std::process::exit(if cut { 1 } else { code });
}
