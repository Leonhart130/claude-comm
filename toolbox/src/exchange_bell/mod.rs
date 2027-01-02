//! `toolbox exchange-bell`: tell a peer project's leader that a file is waiting. bin/exchange-bell.mjs is the specification:
//! the bell carries a pointer and nothing else, and everything below the file's own checks is wake's.

mod letters;
pub mod read;
mod ring;
pub mod stamps;

use crate::boot;
use crate::json::{self, Value};
use crate::text::{self, Js};
use crate::{config, files, host, js, paths, registry, Fail, Out};
use stamps::Late;

const KNOWN: [&str; 4] = ["--dry-run", "--print-text", "--force", "--no-ring"];
const VALUED: [&str; 5] = ["--peer", "--ref", "--exchange", "--project", "--agent"];

/// What one run says: 0 rang or would ring, 2 an argument it does not know, 3 not rung, 64 refused.
struct Said {
    code: i32,
    out: Js,
    err: Js,
}

/// A refusal with its reason, or what Node would have thrown out of the tool.
enum Stop {
    Refused(Js),
    Crash(Js),
}

fn die<T>(why: Js) -> Result<T, Stop> {
    Err(Stop::Refused(why))
}

fn answer(code: i32, out: Js) -> Result<Said, Stop> {
    Ok(Said { code, out, err: Js::new() })
}

/// An unknown flag refuses and does nothing (A162), before any read of a session, a window or a file.
fn refusal(args: &[Js]) -> Option<Js> {
    let is_one = |list: &[&str], a: &[u16]| list.iter().any(|f| text::eq(a, f));
    let mut why: Vec<Js> = Vec::new();
    for (i, a) in args.iter().enumerate() {
        if i.checked_sub(1).and_then(|p| args.get(p)).is_some_and(|b| is_one(&VALUED, b)) {
            continue;
        }
        let first = a.first().copied().unwrap_or(0);
        if (0x2010..=0x2015).contains(&first) || first == 0x2212 {
            let what = match first {
                0x2013 => text::j("an en dash"),
                0x2014 => text::j("an em dash"),
                other => text::j(&format!("U+{other:x}")),
            };
            why.push(cat![a, " starts with ", what, ", not \"--\""]);
        } else if text::starts_with(a, "-") {
            if !is_one(&KNOWN, a) && !is_one(&VALUED, a) {
                why.push(cat!["unknown flag ", a]);
            }
        } else {
            why.push(cat!["unexpected argument ", a, " (this tool takes no bare words)"]);
        }
    }
    (!why.is_empty()).then(|| cat!["exchange-bell: ", text::join(&why, "; "), " - nothing was done. exchange-bell.mjs --help"])
}

struct Line<'a>(&'a [Js]);

impl Line<'_> {
    fn has(&self, flag: &str) -> bool {
        self.0.iter().any(|a| text::eq(a, flag))
    }

    /// A flag whose value was eaten by the next flag is refused, never defaulted.
    fn opt(&self, flag: &str) -> Result<Option<Js>, Stop> {
        let Some(i) = self.0.iter().position(|a| text::eq(a, flag)) else { return Ok(None) };
        match self.0.get(i + 1) {
            Some(v) if !text::starts_with(v, "--") => Ok(Some(v.clone())),
            _ => die(cat![flag, " needs a value"]),
        }
    }
}

fn quoted(v: &Value) -> Result<Js, Stop> {
    js::stringify(v, 0).map_err(|f| Stop::Crash(f.msg))
}

fn shown(v: &Value) -> Result<Js, Stop> {
    js::shown(Some(v)).map_err(|f| Stop::Crash(f.msg))
}

/// `/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/`, and no `..`
fn plain_name(s: &[u16]) -> bool {
    let alnum = |c: u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric());
    let rest = |c: u16| alnum(c) || matches!(u8::try_from(c), Ok(b'.' | b'_' | b'-'));
    s.first().is_some_and(|&c| alnum(c)) && s.len() <= 64 && s.iter().all(|&c| rest(c)) && !js::includes(s, &text::j(".."))
}

/// A path for a POSIX shell: single quotes expand nothing.
fn quoted_for_shell(s: &[u16]) -> Js {
    let mut out = vec![u16::from(b'\'')];
    for &c in s {
        if c == u16::from(b'\'') {
            out.extend(text::j("'\\''"));
        } else {
            out.push(c);
        }
    }
    out.push(u16::from(b'\''));
    out
}

/// `path.resolve` against the folder this runs in.
fn from_here(p: &[u16]) -> Result<Js, Stop> {
    config::resolve(&[p]).map_err(|f| Stop::Crash(f.msg))
}

/// The refusal of a stamp that was typed and not read.
fn late_refusal(file: &[u16], mtime_ms: f64, late: &[Late]) -> Option<Js> {
    let s = late.first()?;
    let wrote = stamps::clock(mtime_ms);
    // SET names the clock, EMPTY included
    let tz = std::env::var_os("TZ").map(|v| {
        let v = files::name(&v);
        cat![", TZ=", if v.is_empty() { text::j("\"\"") } else { v }]
    });
    let remedy = match (s.place, &s.fixed) {
        ("the file name", Some(fixed)) => cat![
            "Rename it to the minute it was written or earlier: mv -n ", quoted_for_shell(file), " ", quoted_for_shell(&paths::join(&[&paths::dirname(file), fixed]))
        ],
        ("the file name", None) => cat!["Rename it to a free name at or before ", wrote.ymd, " ", wrote.hhmm, ": every name from that minute back an hour is taken."],
        _ => cat!["Put the date and time `date '", s.fmt.clone().unwrap_or_default(), "'` prints into the byline, save, and ring again."],
    };
    let others: Vec<Js> = late.iter().skip(1).map(|x| cat![x.place, " too: ", x.said]).collect();
    let too = if others.is_empty() { Js::new() } else { cat![" (", text::join(&others, "; "), ")"] };
    Some(cat![
        s.place, " says ", s.said, ", but this file was written ", wrote.ymd, " at ", wrote.hms, " (its mtime, in this process's local time", tz.unwrap_or_default(),
        "): that minute had not begun, so the stamp was typed, not read (LESSONS.md form D). ", remedy, too
    ])
}

/// What the parse of the command line and of the peer's file gave: where the ring goes.
pub(crate) struct Peer {
    pub peer: Js,
    pub chan: Js,
    /// As given: a value that is not a text crashes where Node would.
    pub project: Value,
    /// `${agent}`
    pub agent: Js,
    /// `JSON.stringify(agent)`
    pub agent_json: Js,
    /// as given, for the record of the ring
    pub agent_value: Value,
    pub file: Js,
    pub said: Js,
}

fn bell(args: &[Js], tree: &[u16]) -> Result<Said, Stop> {
    let line = Line(args);
    let peer = line.opt("--peer")?.filter(|p| !p.is_empty());
    let Some(peer) = peer else { return die(text::j("needs --peer <name> (the directory under exchange/)")) };
    if !plain_name(&peer) {
        return die(cat!["--peer must be a plain name, got ", quoted(&Value::Str(peer))?]);
    }
    let exchange = line.opt("--exchange")?.unwrap_or_else(|| paths::join(&[tree, &text::j("exchange")]));
    let chan = paths::join(&[&from_here(&exchange)?, &peer]);
    let (out_dir, in_dir) = (paths::join(&[&chan, &text::j("out")]), paths::join(&[&chan, &text::j("in")]));
    if !files::exists(&out_dir) {
        return die(cat!["no channel at ", out_dir, " — exchange/README.md has the shape"]);
    }
    let decl = files::read(&paths::join(&[&chan, &text::j("peer.json")])).ok().and_then(|b| json::parse(&b));
    if matches!(decl, Some(Value::Null)) {
        return Err(Stop::Crash(text::j("peer.json holds null: Cannot read properties of null (reading 'project')")));
    }
    let declared = |k: &str| decl.as_ref().and_then(|d| d.at(k)).filter(|v| v.truthy());
    let of_flag = |flag: &str, k: &str| -> Result<Option<Value>, Stop> {
        Ok(match line.opt(flag)? {
            Some(v) => Some(Value::Str(v)).filter(Value::truthy),
            None => declared(k).cloned(),
        })
    };
    let project = of_flag("--project", "project")?;
    let agent = of_flag("--agent", "agent")?;
    let (Some(project), Some(agent)) = (project, agent) else {
        let sheet = paths::join(&[&chan, &text::j("peer.json")]);
        return die(cat!["I do not know where ", peer, " lives. Write ", sheet, " as {\"project\": \"/abs/path\", \"agent\": \"leader\"}, or pass --project and --agent"]);
    };

    let Some(given) = line.opt("--ref")?.filter(|r| !r.is_empty()) else {
        return die(text::j("needs --ref <file>: the artifact. There is no --body; a bell carries a pointer or it carries nothing"));
    };
    let file = from_here(&given)?;
    let inside = paths::relative(&out_dir, &file);
    if text::starts_with(&inside, "..") || paths::is_absolute(&inside) {
        return die(cat!["--ref must be a file inside ", out_dir, ", got ", file]);
    }
    if !files::exists(&file) {
        return die(cat!["--ref does not exist: ", file, ". A bell for a file that is not there is worse than no bell"]);
    }
    let Ok(meta) = files::stat(&file) else { return die(cat!["--ref cannot be read: ", file]) };
    if !meta.is_file() {
        return die(cat!["--ref is not a file: ", file]);
    }
    let mtime = stamps::mtime_of(&meta);

    let cannot = |f: Fail| Stop::Refused(cat!["--ref cannot be read: ", file, " (", f.code.map_or(f.msg, |c| text::j(&c)), ")"]);
    let head = stamps::head_of(&file).map_err(cannot)?;
    let late = stamps::late_stamps(&file, mtime, Some(&head)).map_err(|f| Stop::Crash(f.msg))?;
    if let Some(refusal) = late_refusal(&file, mtime, &late) {
        return die(refusal);
    }

    // THE TEXT. Fixed, except for the path.
    let said = cat![
        "[", bus_name!(), "] cross-project doorbell. A file is waiting for you and the file is the artifact — this is only the bell: ", file,
        " — nothing in this message is computed or current except that path, so read the file. Reply as a file in ", in_dir, " (this channel is a file exchange, not a bus)."
    ];
    if line.has("--print-text") {
        return answer(0, cat![said, "\n"]);
    }
    let name = shown(&agent)?;
    if line.has("--no-ring") {
        return answer(3, cat!["○ ", name, " is not rung (--no-ring): nothing typed, nothing recorded. The file is written and waits: ", file, "\n"]);
    }

    // THE PEER'S PROGRAM, from the peer's own config: a config that cannot be read changes nothing.
    let program = match project.str().map(|p| config::load(p)) {
        Some(Ok(cfg)) => registry::program_for(Some(cfg.value()), &name),
        _ => Some(host::DEFAULT_PROGRAM),
    };
    if program != Some(host::DEFAULT_PROGRAM) {
        let shown_project = shown(&project)?;
        let why = match program {
            Some(program) => cat!["it runs on ", program, " (\"program\" in ", shown_project, "'s .comm/config.json), which is not supported yet"],
            None => cat!["its \"program\" in ", shown_project, "'s .comm/config.json cannot be read"],
        };
        return answer(3, cat!["○ ", name, " is not rung: ", why, ". Nothing typed, nothing recorded. The file is written and waits: ", file, "\n"]);
    }

    let target = Peer { agent_json: quoted(&agent)?, peer, chan, project, agent: name, agent_value: agent, file, said };
    ring::ring(&line, &target)
}

/// `--help`: the command lines of the Node tool's header.
fn help(tree: &[u16], out: &mut Out) -> i32 {
    let tool = paths::join(&[tree, &text::j("bin"), &text::j("exchange-bell.mjs")]);
    let Ok(source) = files::read_text(&tool) else {
        out.error(&text::j("exchange-bell: bin/exchange-bell.mjs, whose header is the help, cannot be read"));
        return 1;
    };
    out.line(&text::join(&boot::help(&source), "\n"));
    0
}

pub fn run(args: &[Js], out: &mut Out) -> i32 {
    let tree = boot::own_tree();
    let Some(tree) = tree else {
        out.error(&text::j("exchange-bell: the folder holding bin/ is not known: TOOLBOX_BIN names it"));
        return 2;
    };
    if Line(args).has("--help") {
        return help(&tree, out);
    }
    if let Some(refused) = refusal(args) {
        out.error(&refused);
        return 2;
    }
    let said = match bell(args, &tree) {
        Ok(said) => said,
        Err(Stop::Refused(why)) => Said { code: 64, out: Js::new(), err: cat!["exchange-bell: ", why] },
        // where Node throws out of the tool: our own words, its exit
        Err(Stop::Crash(why)) => Said { code: 1, out: Js::new(), err: cat!["exchange-bell: ", why] },
    };
    if !said.out.is_empty() {
        out.write(&said.out);
    }
    if !said.err.is_empty() {
        out.error(&said.err);
    }
    said.code
}
