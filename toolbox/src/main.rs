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
        _ => {
            out.error(&text::j("usage: toolbox comm <verb> [arguments] | toolbox --print"));
            2
        }
    };
    // an answer cut short is no success; a hook has said its own and exits 0 whatever happens
    let cut = !out.flush() && code == 0 && word(1) != "hook";
    std::process::exit(if cut { 1 } else { code });
}
