//! `toolbox launch`: start an agent's session, or REFUSE. Never both (bin/launch.mjs, whose header says why).
//! It depends on no shell profile: it finds the program and the `node` its hooks run, and gives the child a PATH built
//! from them.
//!
//! NAMED, where this differs from the Node tool: the `node` of the child's hooks is the one found on this PATH (then the
//! known places), by its real path, and none found refuses the launch (Node had its own); whether a program may be run is
//! read from its mode bits (no access(2), so no ACL); a name every JavaScript object answers to is unknown here.

use crate::config::{self, Config};
use crate::grammar::{self, Grammar};
use crate::json::{self, Arr, Obj, Value};
use crate::names::{AGENT_VAR, INSTALLER, LAUNCHED_VAR};
use crate::procs::{self, Limits};
use crate::regex::Regex;
use crate::text::{self, Js};
use crate::wake::agent::{resolve_window, Resolved};
use crate::{files, host, js, ours, paths, records, registry, rules, team, terminal, time, usage, Fail, Out};
use std::os::unix::fs::MetadataExt;
use std::time::Duration;

const HELP: &str = "node .comm/bin/launch.mjs <agent> --model <m> --effort <e> [--prompt \"<first turn>\"]     a pane beside YOUR window; refused if none\nnode .comm/bin/launch.mjs <agent> --model <m> --effort <e> ... --print                   the launch it would make; nothing launched\nnode .comm/bin/launch.mjs <agent> --model <m> --effort <e> ... --os-window [--minimized]  a separate OS window (minimized: out of view)\nnode .comm/bin/launch.mjs <agent> --reopen --model <m> --effort <e> --prompt \"<say>\" --os-window --minimized   what reopen.mjs runs: exactly a \"reopen\" entry, for mail that asks";

const GRAMMAR: Grammar = Grammar {
    tool: "launch",
    known: &["--print", "--os-window", "--minimized", "--reopen"],
    valued: &["--model", "--effort", "--prompt"],
    words: 1,
    eaten: false,
};

/// Said by a real launch and by `--print` alike: a session with no first turn looks like any other.
const NO_PROMPT_WARNING: &str = "  ⚠ NO --prompt: this session will sit at its prompt and take NO TURN. 'comm who' will still say\n    'running', and mail delivered at its start will sit in its context unread. Give it a first\n    turn with --prompt, or type into the window yourself.";

/// How a launch ends without one: what stderr gets, and the exit.
enum Stop {
    Refused(Js),
    Threw(Fail),
}

impl From<Fail> for Stop {
    fn from(e: Fail) -> Stop {
        Stop::Threw(e)
    }
}

fn die<T>(why: Js) -> Result<T, Stop> {
    Err(Stop::Refused(why))
}

// ── the programs, found rather than hoped for ───────────────────────────────────────────────────────────────────────

/// `accessSync(p, X_OK)`, by the mode bits.
fn may_run(p: &[u16]) -> bool {
    let Ok(m) = files::stat(p) else { return false };
    let uid = registry::uid().unwrap_or(u32::MAX);
    if uid == 0 {
        return m.is_dir() || m.mode() & 0o111 != 0;
    }
    if m.uid() == uid {
        return m.mode() & 0o100 != 0;
    }
    let status = files::read_text(&text::j("/proc/self/status")).unwrap_or_default();
    let status = text::lossy(&status);
    let mine = status.lines().filter_map(|l| l.strip_prefix("Gid:").or_else(|| l.strip_prefix("Groups:"))).any(|l| l.split_ascii_whitespace().any(|g| g.parse() == Ok(m.gid())));
    m.mode() & if mine { 0o010 } else { 0o001 } != 0
}

fn env_text(name: &str) -> Js {
    std::env::var_os(name).map(|v| files::name(&v)).unwrap_or_default()
}

fn path_entries() -> Vec<Js> {
    text::split(&env_text("PATH"), ':').filter(|d| !d.is_empty()).map(<[u16]>::to_vec).collect()
}

fn home() -> Js {
    #[allow(deprecated)]
    let found = std::env::var_os("HOME").map(std::path::PathBuf::from).or_else(std::env::home_dir);
    found.map(|p| files::name(p.as_os_str())).unwrap_or_default()
}

/// The path of `name` on PATH, then in the known places. Never a bare name: that is what the launched process would have
/// had to resolve itself.
fn find(name: &str) -> Option<Js> {
    let known = host::program_places(&home());
    path_entries().iter().chain(known.iter()).map(|dir| paths::join(&[dir, &text::j(name)])).find(|p| files::exists(p) && may_run(p))
}

/// The `node` the child's hooks will run, by its real path.
fn find_node() -> Option<Js> {
    let found = find("node")?;
    std::fs::canonicalize(files::os(&found)).ok().map(|p| files::name(p.as_os_str()))
}

// ── the command line ────────────────────────────────────────────────────────────────────────────────────────────────

fn position(args: &[Js], flag: &str) -> Option<usize> {
    args.iter().position(|a| text::eq(a, flag))
}

/// `/^[\w@%+=:,./-]+$/`, else quoted for a shell.
fn quoted(s: &[u16]) -> Js {
    let plain = |&c: &u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b"_@%+=:,./-".contains(&b));
    if !s.is_empty() && s.iter().all(plain) {
        return s.to_vec();
    }
    let mut out = text::j("'");
    for &c in s {
        match c {
            0x27 => out.extend(text::j("'\\''")),
            c => out.push(c),
        }
    }
    out.push(0x27);
    out
}

fn relative_here(to: &[u16]) -> Result<Js, Stop> {
    let here = config::cwd().ok_or_else(|| Fail::said("ENOENT: uv_cwd"))?;
    Ok(paths::relative(&here, to))
}

fn strings(list: &[Js]) -> Value {
    Value::Arr(Arr(list.iter().map(|s| Value::Str(s.clone())).collect()))
}

/// `toolbox launch <agent> ...`
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    if args.iter().any(|a| text::eq(a, "--help")) {
        out.line(&text::j(HELP));
        return 0;
    }
    if let Some(why) = grammar::refusal(args, &GRAMMAR) {
        out.error(why.strip_suffix(&[10]).unwrap_or(&why));
        return 2;
    }
    if position(args, "--minimized").is_some() && position(args, "--os-window").is_none() {
        out.error(&text::j("launch: --minimized applies to --os-window only - a pane in your tab has no window state of its own"));
        return 2;
    }
    match launch(args, out) {
        Ok(()) => 0,
        Err(Stop::Refused(why)) => {
            out.error(&cat!["✗ ", why]);
            1
        }
        Err(Stop::Threw(e)) => {
            out.error(&e.msg);
            1
        }
    }
}

struct Tier {
    model: Js,
    effort: Js,
}

/// THE TIER, chosen by the caller on every launch: both required, both validated, never passed through.
fn tier(args: &[Js], root: &[u16], agent: &[u16]) -> Result<Tier, Stop> {
    let value = |flag: &str| position(args, flag).map(|i| args.get(i + 1).cloned().unwrap_or_default());
    let (model, effort) = (value("--model"), value("--effort"));
    let help = host::tier_help();
    let command = host::words().command;
    let (Some(model), Some(effort)) = (model.clone(), effort.clone()) else {
        let missing: Vec<Js> = [(model.is_none(), "--model"), (effort.is_none(), "--effort")].iter().filter(|(gone, _)| *gone).map(|(_, f)| text::j(f)).collect();
        let tool = relative_here(&records::url_path(&records::script(root, "launch.mjs")))?;
        return die(cat![
            "no ", text::join(&missing, " and no "), ": this launch would inherit the machine's\n  default tier from ", host::MACHINE_SETTINGS,
            " — which is how every expert came to run on the most\n  expensive one without anyone choosing it. REFUSING. Type:\n    node ", tool, " ", agent,
            " --model <model> --effort <level> <the rest of your arguments, unchanged>\n", help
        ]);
    };
    let flag_shaped = |v: &[u16]| if v.first() == Some(&0x2d) { cat![" A value beginning with \"-\" would reach ", command, " as a FLAG."] } else { Js::new() };
    if !host::is_model(&model) {
        return die(cat!["--model ", json::quote(&model), " is not a model name — REFUSING.", flag_shaped(&model), "\n", help]);
    }
    if !host::EFFORTS.iter().any(|e| text::eq(&effort, e)) {
        return die(cat!["--effort ", json::quote(&effort), " is not an effort level — REFUSING.", flag_shaped(&effort), "\n", help]);
    }
    Ok(Tier { model, effort })
}

/// `--reopen`: THE DECLARATION IS THE AUTHORITY, not the caller.
fn declared_only(cfg: &Config, root: &[u16], agent: &[u16], faults: &[Js], t: &Tier, prompt: Option<&Js>, windowed: bool) -> Result<(), Stop> {
    let d = cfg.at("reopen").filter(|r| r.truthy()).filter(|r| js::has_own(Some(r), agent)).and_then(|r| js::prop(Some(r), agent)).filter(|d| d.truthy());
    let Some(d) = d else { return die(cat!["REFUSING --reopen: '", agent, "' is not declared in \"reopen\" of .comm/config.json."]) };
    if !faults.is_empty() {
        return die(cat!["REFUSING --reopen: ", text::join(faults, "; ")]);
    }
    let same = |key: &str, ours: Option<&Js>| match (ours, d.at(key)) {
        (Some(ours), Some(Value::Str(theirs))) => ours == theirs,
        (None, Some(Value::Null)) => true,
        _ => false,
    };
    if !same("model", Some(&t.model)) || !same("effort", Some(&t.effort)) || !same("say", prompt) || !windowed {
        return die(text::j("REFUSING --reopen: it opens exactly the \"reopen\" entry, in a minimized OS window. Without --reopen, this is an ordinary launch."));
    }
    match team::asks_for(root, agent) {
        None => die(cat!["REFUSING --reopen: the inbox of '", agent, "' could not be read. Not knowing is not mail."]),
        Some(asks) if asks.is_empty() => die(cat!["REFUSING --reopen: nothing waiting for '", agent, "' asks for anything (an fyi asks nothing)."]),
        Some(_) => Ok(()),
    }
}

/// REFUSE TO LAUNCH WHAT IS ALREADY ALIVE (A17): `comm who`, asked in the project. A `who` that does not answer refuses:
/// it never means "not running".
fn not_running(root: &[u16], agent: &[u16]) -> Result<(), Stop> {
    let bus = records::script(root, "comm.mjs");
    let said_as = records::url_path(&bus);
    // Node gives `node` the URL's own path: a folder a URL escapes is not found there, and the launch is refused
    let done = if said_as == bus {
        let mut c = ours::own("comm");
        c.arg("who").current_dir(files::os(root));
        procs::spawn_sync(c, Limits::read(Duration::from_secs(86_400)))
    } else {
        procs::Done { status: Some(1), ..procs::Done::default() }
    };
    if done.status != Some(0) {
        let how = done.status.map_or_else(|| text::j("null"), |s| cat![s]);
        return die(cat![
            "cannot ask 'comm who' whether '", agent, "' is already running (exit ", how, ") — REFUSING.\n",
            "  Not knowing is not the same as knowing it is down: launching now risks two sessions\n",
            "  under one identity (A17). Tried: ", said_as
        ]);
    }
    let running = Regex::new(&cat!["^\\s*●\\s+", agent, "\\s"], true).map_err(|e| Fail::new(cat!["SyntaxError: ", e]))?;
    match running.test(&text::from_bytes(&done.stdout)) {
        Ok(false) => Ok(()),
        Ok(true) => die(cat!["'", agent, "' is already running — refusing to give one identity two sessions (A17)."]),
        Err(_) => die(cat!["whether '", agent, "' is already running could not be searched in `comm who` — REFUSING. Not knowing is not down."]),
    }
}

/// ITS OWN INBOX CANNOT BE READ: the session would start deaf and look normal.
fn inbox_readable(root: &[u16], agent: &[u16]) -> Result<(), Stop> {
    let folder = paths::join(&[root, &text::j(".comm"), &text::j("inbox"), agent]);
    match files::list(&folder) {
        Ok(_) => Ok(()),
        Err(e) if e.code.as_deref() == Some("ENOENT") => Ok(()),
        Err(e) => die(cat![
            "REFUSING to launch '", agent, "': its inbox .comm/inbox/", agent, " cannot be read (", text::j(e.code.as_deref().unwrap_or("undefined")),
            "), so it would start without its mail and look normal.\n  Nothing was opened. Make it a folder of yours that can be read again (ls -ld ", folder, "), then launch."
        ]),
    }
}

/// `w.vars.<mark>` when it is the text asked for.
fn marked(w: &terminal::Window, agent: &[u16]) -> bool {
    w.vars.at(LAUNCHED_VAR).and_then(Value::str).is_some_and(|v| v == agent)
}

fn trimmed_or(done: &procs::Done) -> Js {
    let said = text::trim(&text::from_bytes(&done.stderr));
    if said.is_empty() {
        cat!["exit ", done.status.map_or_else(|| text::j("null"), |s| cat![s])]
    } else {
        said
    }
}

/// After the opening: the id or a refusal, the window seen, its mark set and read back.
struct Born {
    id: f64,
    window: terminal::Window,
    /// None: marked; Some: why not
    unmarked: Option<Js>,
}

fn open_and_mark(words: &[Js], agent: &[u16], want: Option<&Js>) -> Result<Born, Stop> {
    // A TIMEOUT, under the project's lock: a terminal that hangs must not hold every other launch behind it
    let r = terminal::open(words);
    if r.status != Some(0) {
        let how = r.error.map_or_else(|| cat!["exit ", r.status.map_or_else(|| text::j("null"), |s| cat![s])], text::j);
        let late = if r.error == Some("ETIMEDOUT") { " The window may open all the same, with no mark: look at 'comm who' before trying again." } else { "" };
        return die(cat![terminal::OPENING, " failed (", how, "): ", text::trim(&text::from_bytes(&r.stderr)), late]);
    }
    let said = text::trim(&text::from_bytes(&r.stdout));
    let id = text::to_number(&said);
    if !(id.is_finite() && id.fract() == 0.0 && id > 0.0) {
        return die(cat![
            terminal::OPENING, " returned no window id (stdout: ", json::quote(&said), ").\n",
            "  The child may be running, but nothing can address it: no user variable can be set on\n",
            "  it, so it will never be able to close itself. REFUSING to report this as a launch."
        ]);
    }
    // THE EFFECT, NOT THE EXIT CODE: read the tree again, more than once, and find the id on the server asked
    let is_born = |w: &&terminal::Window| matches!(w.id, Some(Value::Num(n)) if n == id) && want.is_none_or(|s| &w.sock == s);
    let mut after = terminal::windows()?;
    for _ in 0..6 {
        if after.iter().any(|w| is_born(&w)) {
            break;
        }
        std::thread::sleep(Duration::from_millis(300));
        after = terminal::windows()?;
    }
    let Some(window) = after.iter().find(is_born).cloned() else {
        return die(cat![
            terminal::OPENING, " said window ", id, ", and no such window is there.\n",
            "  Reported, not assumed: this was re-read from '", terminal::LISTING, "' after the launch."
        ]);
    };
    // THE MARK, on the window, never in the environment: inherited by nothing. A failure is not fatal, it is said.
    let number = text::j(&text::number(id));
    let mark = terminal::set_mark(&window.sock, &number, LAUNCHED_VAR, agent);
    let unmarked = if mark.status != Some(0) {
        Some(trimmed_or(&mark))
    } else {
        let now = terminal::windows()?;
        let there = now.iter().find(|x| matches!(x.id, Some(Value::Num(n)) if n == id) && x.sock == window.sock);
        (!there.is_some_and(|w| marked(w, agent))).then(|| cat![terminal::MARKING, " exited 0 and the variable is not on the window"])
    };
    Ok(Born { id, window, unmarked })
}

fn launch(args: &[Js], out: &mut Out) -> Result<(), Stop> {
    let agent = args.first().cloned();
    let has = |flag: &str| position(args, flag).is_some();
    let (print_only, os_window, minimized) = (has("--print"), has("--os-window"), has("--minimized"));
    let command = host::words().command;
    let prompt = match position(args, "--prompt") {
        Some(i) => {
            let value = args.get(i + 1);
            if value.is_none_or(|v| v.first() == Some(&0x2d)) {
                let how = if value.is_none() {
                    text::j("A bare --prompt")
                } else {
                    cat!["A prompt starting with \"-\" is read by ", command, " as a FLAG (`-p` is print mode), so it"]
                };
                return die(cat![
                    "--prompt needs TEXT after it, and text that does not begin with \"-\".\n  ", how, "\n",
                    "  would launch a session that takes no turn — the exact failure this flag exists to remove.\n",
                    "  If you meant a bullet, drop the leading \"- \" or start with the word."
                ]);
            }
            value.cloned()
        }
        None => None,
    };
    let Some(agent) = agent.filter(|a| !a.is_empty() && !text::starts_with(a, "--")) else {
        return die(text::j(concat!(
            "usage: launch.mjs <agent> --model <model> --effort <level> [--prompt \"<first turn>\"] [--print] [--os-window [--minimized]]\n",
            "  --model and --effort are REQUIRED: the tier is chosen for each task, never inherited.\n",
            "  default: a pane beside YOUR window, refused if none is found. --os-window opens a separate OS window.\n",
            "  --prompt is what makes the new session TAKE A TURN. Without it, it sits at its prompt\n",
            "  and does nothing, while 'comm who' reports it as running."
        )));
    };

    // the roster is the only source of a launchable name
    let here = config::cwd().ok_or_else(|| Fail::said("ENOENT: uv_cwd"))?;
    let Some(root) = config::find_root(&here) else { return die(text::j("no .comm/ found above cwd — this is not a bus project")) };
    let cfg = match config::load(&root) {
        Ok(cfg) => cfg,
        Err(e) => return die(e.msg),
    };
    if cfg.dir_of(&agent).is_none_or(|d| d.is_empty()) {
        return die(cat![
            "unknown agent '", agent, "'. Known: ", text::join(&cfg.agent_names(), ", "), "\n",
            "  A launchable name comes from .comm/config.json, never from message text."
        ]);
    }
    // ITS PROGRAM: this launcher opens one. An agent that runs another gets no window, never one under its name
    if registry::program_for(Some(cfg.value()), &agent) == Some(host::OTHER_PROGRAM) {
        return die(cat!["REFUSING to launch '", agent, "': it runs on ", host::OTHER_PROGRAM, " (\"program\" in .comm/config.json), which is not supported yet, so no window was opened."]);
    }

    // WHO MAY LAUNCH: with "teams", the leader or a chief of this agent
    let reopening = has("--reopen");
    let mut caller: Option<Js> = None;
    if cfg.at("teams").is_some_and(Value::truthy) {
        let faults = rules::team_faults(&cfg).map_err(Fail::new)?;
        let teams = cfg.at("teams").and_then(Value::obj).is_some() && faults.is_empty();
        if !teams {
            out.error(&cat!["  ⚠ \"teams\" is IGNORED, so anyone may launch: ", faults.first().cloned().unwrap_or_else(|| text::j("undefined"))]);
            out.flush();
        }
        if !reopening && teams {
            let c = team::caller_of(team::live_state(&root).as_ref());
            if c.session {
                let j = team::judge(&root, &cfg, &c, &agent)?;
                if !j.ok {
                    return die(cat!["REFUSING to launch '", agent, "': ", j.said]);
                }
                caller = Some(j.said);
            }
        }
    }

    let t = tier(args, &root, &agent)?;

    // WHAT THE CONFIG'S TABLE REFUSES A LAUNCH ON. `agent`: a typo in another's entry costs that agent alone
    let table = rules::all_faults(&cfg, Some(&agent));
    let stops = |who: &str, pick: &dyn Fn(&[u16]) -> bool| -> Vec<Js> { table.iter().filter(|f| f.refuses == Some(who) && pick(&f.key)).map(|f| f.says.clone()).collect() };
    let program_bad = stops("launch", &|k| text::eq(k, "program"));
    if !program_bad.is_empty() {
        return die(cat!["REFUSING to launch '", agent, "': ", text::join(&program_bad, "; "), ".\n  Fix \"program\" in .comm/config.json."]);
    }
    // THE AGENT'S OWN LAUNCH: more arguments and environment, from config.json alone
    if let Some(first) = stops("launch", &|k| text::eq(k, "launch")).first() {
        return die(cat![".comm/config.json ", first]);
    }
    let extra = js::prop(cfg.at("launch"), &agent).filter(|e| !matches!(e, Value::Null));
    let extra_args: Vec<Js> = match extra.and_then(|e| e.at("args")) {
        Some(Value::Arr(a)) => a.0.iter().filter_map(|x| x.str().cloned()).collect(),
        _ => Vec::new(),
    };
    let extra_env = extra.and_then(|e| e.at("env")).filter(|e| !matches!(e, Value::Null));
    let mut env: Vec<Js> = Vec::new();
    for held in js::entries(extra_env) {
        let value = js::shown(js::prop(extra_env, &held.key))?;
        env.push(cat![held.key, "=", value]);
    }

    if reopening {
        let faults = stops("reopen", &|k| text::eq(k, "reopen"));
        declared_only(&cfg, &root, &agent, &faults, &t, prompt.as_ref(), os_window && minimized)?;
    }

    // ONE LAUNCH AT A TIME, under caps: what they count and the window they refuse are one step
    let cap_bad = stops("launch", &|k| !text::eq(k, "launch") && !text::eq(k, "usage") && !text::eq(k, "program"));
    if !cap_bad.is_empty() {
        return die(cat!["REFUSING to launch '", agent, "': ", text::join(&cap_bad, "; "), ".\n  Fix .comm/config.json: a cap that cannot be read is no cap, and silence would open the window."]);
    }
    let set = |k: &str| cfg.at(k).is_some_and(Value::truthy);
    // held until this function ends, however it ends
    let mut _lock = None;
    if (set("caps") || set("reopen")) && !print_only {
        let lent = match team::take_lock(&paths::join(&[&root, &text::j(".comm"), &text::j("launch.lock")]), 30_000.0) {
            team::Taken::Held(lock) => {
                _lock = Some(lock);
                false
            }
            team::Taken::Lent => true,
            team::Taken::Cannot(why) => return die(cat!["this project's launch lock cannot be taken (", why, "), so the caps cannot be read as one step. Nothing was opened."]),
            team::Taken::Refused(holder) => {
                let pid = match Some(&holder).filter(|h| h.truthy()) {
                    Some(h) => cat![" (pid ", js::shown(h.at("pid"))?, ")"],
                    None => Js::new(),
                };
                return die(cat!["another launch has held this project's lock for 30 s", pid, ", so the caps cannot be read as one step. Nothing was opened: try again."]);
            }
        };
        if reopening && !lent {
            let tool = relative_here(&records::script(&root, "reopen.mjs"))?;
            return die(cat!["REFUSING --reopen: it is reopen.mjs's own step, under its lock, and that is where \"once\" and \"a forced close stands\" are kept. Run: node ", tool, " ", agent]);
        }
    }

    not_running(&root, &agent)?;
    inbox_readable(&root, &agent)?;

    // THE CAPS: before the placement refusals and --print's exit, so a check refuses exactly as the launch does
    let mut caps_line = Js::new();
    if set("caps") {
        let Some(state) = team::live_state(&root) else { return die(text::j("cannot ask 'comm who' who is running, so the caps cannot be read — REFUSING. Not knowing is not room.")) };
        let c = team::caps_check(&cfg, &state)?;
        if !c.over.is_empty() {
            let tool = relative_here(&records::script(&root, "close.mjs"))?;
            return die(cat!["REFUSING to launch '", agent, "', past this project's \"caps\": ", text::join(&c.over, "; "), ".\n  Nothing was opened. Close a window that has finished (node ", tool, " --agent <x>), or wait."]);
        }
        caps_line = c.line;
    }
    // THE THRESHOLD: a reopening always, an ordinary launch where the project says so. No flag passes it
    let mut usage_line = Js::new();
    if reopening || rules::usage_refuses(&cfg) {
        let faults: Vec<Js> = table.iter().filter(|f| text::eq(&f.key, "usage") && f.refuses.is_some()).map(|f| f.says.clone()).collect();
        if !faults.is_empty() {
            return die(cat!["REFUSING to launch '", agent, "': ", text::join(&faults, "; "), ".\n  Fix .comm/config.json: a threshold that cannot be read is no threshold, and silence would open the window."]);
        }
        let u = usage::gate(Some(cfg.value()), &agent, time::now_ms(), None)?;
        if !json::truthy(u.at("ok")) {
            return die(cat!["REFUSING to launch '", agent, "': ", js::shown(u.at("why"))?, ".\n  Nothing was opened. ", js::shown(u.at("next"))?]);
        }
        usage_line = js::shown(u.at("line"))?;
    }

    let Some(program) = find(command) else {
        return die(cat![
            "cannot resolve '", command, "' to an absolute path — REFUSING to launch.\n",
            "  A launcher that cannot find the runtime must not return a window id: the session\n",
            "  would start, look normal, and have no bus and no registry entry.\n",
            "  FINDINGS.md#hookless-launch"
        ]);
    };
    let Some(node) = find_node() else {
        return die(cat![
            "cannot resolve 'node' to an absolute path — REFUSING to launch.\n",
            "  The session's hooks run it: without one the session would start, look normal, and have no bus.\n",
            "  FINDINGS.md#hookless-launch"
        ]);
    };

    // THE CHILD'S PATH IS BUILT, not inherited: node's own folder first, so the session's hooks find it
    let mut folders: Vec<Js> = Vec::new();
    for d in [paths::dirname(&node), paths::dirname(&program)].into_iter().chain(path_entries()) {
        if !folders.contains(&d) {
            folders.push(d);
        }
    }
    let child_path = text::join(&folders, ":");
    let folder = cfg.dir_of(&agent).cloned().unwrap_or_else(|| text::j("."));
    let cwd = paths::join(&[&root, &folder]);
    // NO FOLDER, NO WINDOW: a window whose folder is not there opens somewhere else, outside the project, with no bus
    if !files::exists(&cwd) {
        return die(cat!["the folder of '", agent, "' does not exist: ", cwd, " — REFUSING. Fix \"agents\" in .comm/config.json, or: ", INSTALLER, " ", root, " --add-agent ", agent]);
    }
    env.push(cat!["PATH=", child_path]);
    env.push(cat![AGENT_VAR, "=", agent]);
    let first = prompt.as_deref().filter(|p| !p.is_empty());
    let words = host::launch_words(&program, &extra_args, &t.model, &t.effort, first);

    let before = terminal::windows()?;
    // EITHER resolution names the caller's window: for PLACEMENT both are right
    let (mine, why) = match resolve_window(registry::own_session(), &before) {
        Resolved::Found { win, .. } => (Some(win), Js::new()),
        Resolved::No { why } => (None, why),
    };
    // NO CALLER WINDOW, NO SPLIT: a pane in whichever tab is active is an intrusion in the owner's
    if !os_window && mine.is_none() {
        let mut retry = vec![node.clone(), records::url_path(&records::script(&root, "launch.mjs"))];
        retry.extend(args.iter().cloned());
        retry.extend([text::j("--os-window"), text::j("--minimized")]);
        let retry: Vec<Js> = retry.iter().map(|w| quoted(w)).collect();
        return die(cat![
            "REFUSING to split: no kitty window of this session was found to put the pane beside (", why, ").\n",
            "  Without one, kitty splits whichever tab is ACTIVE - the owner's, when he is working in it.\n",
            "  To open it in a separate, minimized OS window instead:\n",
            "    ", text::join(&retry, " ")
        ]);
    }
    let argv = terminal::opening(&terminal::Opening { os_window, minimized, cwd: &cwd, env: &env, command: &words, near: mine.as_ref() });

    if print_only {
        let mut o = Obj::new();
        o.put_str("agent", &agent);
        o.put_str("cwd", &cwd);
        o.put_str("node", &node);
        o.put_str(command, &program);
        o.put_str("path", &child_path);
        o.put("argv", strings(&argv));
        o.put("type", records::string(if os_window { "os-window" } else { "window" }));
        o.put_str("model", &t.model);
        o.put_str("effort", &t.effort);
        o.put("prompt", prompt.clone().map_or(Value::Null, Value::Str));
        let launch = extra.filter(|e| e.truthy()).map_or(Value::Null, |_| {
            let mut l = Obj::new();
            l.put("args", strings(&extra_args));
            l.put("env", extra_env.cloned().unwrap_or_else(|| Value::Obj(Obj::new())));
            Value::Obj(l)
        });
        o.put("launch", launch);
        out.line(&js::stringify(&Value::Obj(o), 2)?);
        if first.is_none() {
            out.error(&text::j(NO_PROMPT_WARNING));
            out.flush();
        }
        return Ok(());
    }

    // WHICH SERVER: ids are per server. The caller's when there is one, else the one this environment names
    let want = mine.as_ref().map(|w| w.sock.clone()).or_else(terminal::ambient);
    let born = open_and_mark(&argv, &agent, want.as_ref())?;
    let (id, tab) = (born.id, born.window.tab.clone());
    out.line(&cat!["✓ launched '", agent, "' in ", cwd]);
    out.line(&cat!["  node:   ", node]);
    out.line(&cat!["  ", command, ": ", program]);
    out.line(&text::j("  the child's PATH was BUILT, not inherited — its hooks can find node."));
    let unconfirmed = if want.is_some() { Js::new() } else { cat![" ⚠ instance unconfirmed: no caller window and no ", terminal::words().server_var] };
    let place = if os_window {
        Js::new()
    } else {
        let shown = js::shown(tab.as_ref())?;
        match mine.as_ref() {
            Some(m) if born.window.sock == m.sock && registry::strict(tab.as_ref(), m.tab.as_ref()) => cat![" in this tab (", shown, ") — verified after the fact, not assumed"],
            Some(m) => cat![" ⚠ in tab ", shown, ", NOT the caller's tab ", js::shown(m.tab.as_ref())?],
            None => cat![" in tab ", shown, " — no caller window to compare against, so \"current tab\" is unverified here"],
        }
    };
    let split = if os_window { "os-window" } else { "split" };
    out.line(&cat!["  window: ", id, " (", split, ")", unconfirmed, place]);
    out.line(&match &born.unmarked {
        None => cat!["  marked ", LAUNCHED_VAR, "=", agent, " on the window — this is what lets it close ITSELF (bin/close.mjs)"],
        Some(why) => cat!["  ⚠ NOT marked (", why, ") — the session is up and fine, but it will REFUSE to close itself"],
    });
    out.line(&cat!["  tier:   --model ", t.model, " --effort ", t.effort, " — the caller's choice; the child's transcript records what it actually ran on"]);
    if !caps_line.is_empty() {
        out.line(&cat!["  caps:   ", caps_line, ", before this one"]);
    }
    if !usage_line.is_empty() {
        out.line(&cat!["  usage:  ", usage_line]);
    }
    // A FIRST TURN IS WORK ASKED FOR: after the window exists, a refused launch asked nobody
    if let (Some(_), Some(caller)) = (first, caller.as_ref()) {
        if team::open_request(&root, &cfg, &agent, caller)? {
            let mut others: Vec<Js> = config::askers_of(&root, &cfg, &agent).into_iter().filter(|a| a != caller).collect();
            others.sort();
            let heads: Vec<Js> = config::heads_of(&cfg, &agent).into_iter().filter(|h| h != caller).collect();
            let quote = |list: &[Js]| -> Vec<Js> { list.iter().map(|a| cat!["'", a, "'"]).collect() };
            let tail = if others.is_empty() {
                text::j("send @asker reaches you")
            } else {
                let waits = if others.len() > 1 { "wait" } else { "waits" };
                cat![text::join(&quote(&others), ", "), " ", waits, " on it too: its send @asker will ask it to name one"]
            };
            out.line(&cat!["  request: '", agent, "' now owes '", caller, "' its `done` (", tail, ")"]);
            if !heads.is_empty() {
                let (lead, them) = if heads.len() > 1 { ("lead", "them") } else { ("leads", "it") };
                out.line(&cat!["           ", text::join(&quote(&heads), " and "), " ", lead, " it, and a close by ", them, " is refused without --force while this is open: once you no longer wait, ", team::withdraw_cmd(&root, &agent)]);
            }
        }
    }
    // SAY THE CONSEQUENCE, EVERY TIME
    match first {
        Some(p) => {
            let shown = if p.len() > 60 { cat![text::head(p, 57), "..."] } else { p.to_vec() };
            out.line(&cat!["  first turn: ", json::quote(&shown), " — it will act on this immediately"]);
        }
        None => out.line(&text::j(NO_PROMPT_WARNING)),
    }
    Ok(())
}
