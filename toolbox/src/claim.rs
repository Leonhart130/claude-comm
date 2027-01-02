//! `toolbox claim`, bin/claim.mjs: what an agent is holding, one file a resource in .comm/claims/. It advises, it
//! enforces nothing; bytes it cannot read are set aside, never dropped.

use crate::grammar::{self, Grammar};
use crate::json::{self, Obj, Value};
use crate::registry::{self, num, object, said};
use crate::text::{self, Js};
use crate::{config, files, paths, time, Fail, Out};

const HELP: &str = "node .comm/bin/claim.mjs take <resource> --purpose \"what for\" [--pid <holder>] [--agent <name>] [--force] [--quiet]\nnode .comm/bin/claim.mjs list [--json]\nnode .comm/bin/claim.mjs release <resource> [--force] [--quiet]\nnode .comm/bin/claim.mjs ... --root <project>    another project's claims, not the one above your cwd";
const EX_USAGE: i32 = 64;
const EX_HELD: i32 = 3;
const EX_IO: i32 = 65;
const NAME_SOURCE: &str = "/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/";

/// A resource name becomes a file name: `^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$` and no `..`.
pub fn safe_resource(r: &[u16]) -> bool {
    plain(r, b"._:-") && !r.windows(2).any(|w| w == [0x2e, 0x2e])
}

/// 1 to 64 letters and digits of ASCII, with `also` after the first.
fn plain(r: &[u16], also: &[u8]) -> bool {
    let unit = |c: u16, more: &[u8]| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || more.contains(&b));
    r.len() <= 64 && r.split_first().is_some_and(|(&first, rest)| unit(first, &[]) && rest.iter().all(|&c| unit(c, also)))
}

pub fn claims_dir(root: &[u16]) -> Js {
    // `root` is resolved by whoever hands it over, so joining is resolving it
    paths::join(&[root, &text::j(".comm"), &text::j("claims")])
}

pub fn claim_path(root: &[u16], resource: &[u16]) -> Option<Js> {
    safe_resource(resource).then(|| paths::join(&[&claims_dir(root), &cat![resource, ".json"]]))
}

/// "held", "gone" or "unknown": is the process a record names still the one that wrote it?
pub fn holder_state(rec: Option<&Value>) -> &'static str {
    match registry::process_state(rec) {
        "alive" => "held",
        other => other,
    }
}

/// One claim as read. `state` is derived here and never stored.
pub struct Claim {
    pub state: &'static str,
    pub rec: Option<Value>,
    pub path: Option<Js>,
    pub set_aside: Option<Js>,
    pub why: Option<Js>,
}

impl Claim {
    fn new(state: &'static str, path: Option<Js>) -> Claim {
        Claim { state, rec: None, path, set_aside: None, why: None }
    }
    fn field(&self, k: &str) -> Option<&Value> {
        self.rec.as_ref().and_then(|r| r.at(k))
    }
    fn truthy(&self, k: &str) -> Option<&Value> {
        self.field(k).filter(|v| v.truthy())
    }
}

/// `may_move`: a verb that must take the path sets unreadable bytes aside; a reader reports them where they are.
pub fn read(root: &[u16], resource: &[u16], may_move: bool) -> Claim {
    let Some(p) = claim_path(root, resource) else { return Claim::new("invalid", None) };
    let bytes = match files::read(&p) {
        Ok(b) => b,
        Err(e) if e.code.as_deref() == Some("ENOENT") => return Claim::new("free", Some(p)),
        Err(e) => return Claim { why: Some(e.msg), ..Claim::new("unreadable", Some(p)) },
    };
    let rec = json::parse(&bytes).filter(|r| matches!(r.at("v"), Some(Value::Num(v)) if *v == 1.0));
    let Some(rec) = rec else {
        let aside = may_move.then(|| {
            let aside = cat![p, ".corrupt.", text::j(&text::number(time::now_ms()))];
            files::rename(&p, &aside).ok().map(|()| aside)
        });
        return Claim { set_aside: aside.flatten(), why: Some(text::j("not a claim this version can read")), ..Claim::new("corrupt", Some(p)) };
    };
    Claim { state: holder_state(Some(&rec)), rec: Some(rec), ..Claim::new("", Some(p)) }
}

/// The mark and the note of a claim: the one renderer, read through `list --json` by the boot report.
pub fn verdict(c: &Claim) -> (&'static str, Js) {
    let (mark, note) = match c.state {
        "held" => ("●", ""),
        "gone" if c.field("holder").and_then(Value::str).is_some_and(|h| text::eq(h, "self")) => ("✗", "the COMMAND that took this has exited - no session ever held it and nothing crashed; --pid names the process that does"),
        "gone" => ("✗", "HOLDER IS GONE and the claim was never released - a crash OR a clean exit that forgot to; the record cannot tell which. Not a lock that merely expired"),
        "corrupt" => {
            return ("?", match &c.set_aside {
                Some(aside) => cat!["bytes this version cannot read, SET ASIDE at ", aside, " - something wrote here that should not have"],
                None => cat!["BYTES THIS VERSION CANNOT READ, still at ", c.path.clone().unwrap_or_default(), " - something wrote here that should not have"],
            });
        }
        "unreadable" => {
            let why = c.why.clone().unwrap_or_default();
            return ("?", cat!["COULD NOT BE READ (", why, ") - it may be live, and nothing here has touched it"]);
        }
        "unknown" => ("?", "holder CANNOT BE JUDGED (no start time, or written before this machine rebooted)"),
        "free" => ("·", "not claimed"),
        other => ("?", other),
    };
    (mark, text::j(note))
}

/// `who (pid n) for "why" since when`, from the record.
fn describe(c: &Claim) -> Result<Js, Fail> {
    let src = match c.truthy("by_source").filter(|v| !v.str().is_some_and(|s| text::eq(s, "bus"))) {
        Some(v) => cat![" [name ", registry::string(Some(v))?, ", unconfirmed]"],
        None => Js::new(),
    };
    let who = match &c.rec {
        Some(_) => {
            let by = match c.truthy("by") {
                Some(v) => registry::string(Some(v))?,
                None => text::j("someone"),
            };
            let pid = match c.field("pid") {
                Some(v) => registry::string(Some(v))?,
                None => text::j("undefined"),
            };
            cat![by, src, " (pid ", pid, ")"]
        }
        None => text::j("an unreadable record"),
    };
    let what = c.truthy("purpose").map_or_else(Js::new, |v| cat![" for ", json::stringify(v, 0).unwrap_or_default()]);
    let when = match c.truthy("at") {
        Some(v) => cat![" since ", registry::string(Some(v))?],
        None => Js::new(),
    };
    Ok(cat![who, what, when])
}

/// A command that stops here: what it says on stderr (with its newline) and its exit.
struct Die(Js, i32);

fn die(m: Js) -> Die {
    Die(cat!["claim: ", m], EX_USAGE)
}
fn dies(m: Js, code: i32) -> Die {
    Die(cat!["claim: ", m], code)
}
impl From<Fail> for Die {
    /// where Node dies on what nobody catches
    fn from(e: Fail) -> Die {
        Die(e.uncaught(), 1)
    }
}

/// `toolbox claim take|list|release ...`
pub fn run(argv: &[Js], out: &mut Out) -> i32 {
    if argv.iter().any(|a| text::eq(a, "--help")) {
        out.line(&text::j(HELP));
        return 0;
    }
    const GRAMMAR: Grammar = Grammar {
        tool: "claim",
        known: &["--force", "--json", "--quiet"],
        valued: &["--purpose", "--pid", "--agent", "--root"],
        words: 2,
        eaten: false,
    };
    if let Some(refused) = grammar::refusal(argv, &GRAMMAR) {
        out.error(refused.strip_suffix(&[0x0a]).unwrap_or(&refused));
        return 2;
    }
    match command(argv, out) {
        Ok(code) => code,
        Err(Die(said, code)) => {
            out.error(&said);
            code
        }
    }
}

struct Call<'a> {
    argv: &'a [Js],
}

impl Call<'_> {
    fn has(&self, flag: &str) -> bool {
        self.argv.iter().any(|a| text::eq(a, flag))
    }
    /// A flag's value; a flag whose value is missing or is a flag refuses.
    fn opt(&self, flag: &str) -> Result<Option<&Js>, Die> {
        let Some(i) = self.argv.iter().position(|a| text::eq(a, flag)) else { return Ok(None) };
        match self.argv.get(i + 1).filter(|v| !text::starts_with(v, "--")) {
            Some(v) => Ok(Some(v)),
            None => Err(die(cat![flag, " needs a value"])),
        }
    }
    /// The words that are no flag and no flag's value.
    fn positional(&self, n: usize) -> Option<&Js> {
        let mut found = Vec::new();
        let mut skip = false;
        for a in self.argv {
            if std::mem::take(&mut skip) {
                continue;
            }
            if text::starts_with(a, "--") {
                skip = !["--force", "--json", "--quiet"].iter().any(|f| text::eq(a, f));
                continue;
            }
            found.push(a);
        }
        found.get(n).copied()
    }
}

fn here() -> Result<Js, Die> {
    config::cwd().ok_or_else(|| Die(text::j(config::GONE), 1))
}

fn command(argv: &[Js], out: &mut Out) -> Result<i32, Die> {
    let call = Call { argv };
    // the project is the one above `--root` or above this folder, never the folder itself
    let flag = call.opt("--root")?.filter(|v| !v.is_empty());
    let start = match flag {
        Some(f) => config::resolve(&[f]).map_err(|e| Die(e.msg, 1))?,
        None => here()?,
    };
    let root = config::find_root(&start).or_else(|| flag.map(|_| start.clone()));
    let verb = call.positional(0).cloned().unwrap_or_default();
    let required = || match &root {
        Some(r) => Ok(r.clone()),
        None => Err(die(cat!["no project at or above ", here()?, " carries .comm/config.json.\n  A claims directory created here would be invisible to every other agent — which is the one\n  thing this tool exists to prevent. cd into the project, or pass --root <project>."])),
    };
    if text::eq(&verb, "take") {
        take(&call, &required()?, out)
    } else if text::eq(&verb, "list") {
        list(&call, &required()?, out)
    } else if text::eq(&verb, "release") {
        release(&call, &required()?, out)
    } else {
        Err(die(text::j("usage: claim.mjs take <resource> --purpose <why> [--pid <the process that HOLDS it>]\n                 | list | release <resource> [--force]   [--root <dir>]\n  --pid matters: without it the claim is bound to your SESSION, and a port outlives a session.")))
    }
}

fn own_pid() -> f64 {
    f64::from(std::process::id())
}

/// Is this claim held by this SESSION, not this command? `===`: a pid written as a text or a list is nobody's.
fn is_mine(c: &Claim) -> bool {
    let Some(&Value::Num(pid)) = c.field("pid") else { return false };
    let session = registry::own_session();
    pid == own_pid() || (session != 0.0 && pid == session)
}

/// The name the bus gives this folder: `comm whoami`, asked once. None where it would not answer a name; where the folder
/// is gone, the tool stops here, as Node does on `process.cwd()`.
fn bus_name() -> Result<Option<Js>, Die> {
    Ok(name_of(&here()?))
}

fn name_of(at: &[u16]) -> Option<Js> {
    let root = config::find_root(at)?;
    let cfg = config::load(&root).ok()?;
    let name = config::whoami(&root, &cfg, at, config::declared_agent().as_deref())?;
    let name = text::trim(&text::j(&text::lossy(&name)));
    plain(&name, b"._-").then_some(name)
}

fn resource_of<'a>(call: &'a Call, none: &str) -> Result<&'a Js, Die> {
    call.positional(1).filter(|r| !r.is_empty()).ok_or_else(|| die(text::j(none)))
}

fn take(call: &Call, root: &[u16], out: &mut Out) -> Result<i32, Die> {
    let resource = resource_of(call, "take needs a resource name, e.g. `take port:4173 --purpose \"vite dev server\"`")?;
    let Some(p) = claim_path(root, resource) else {
        return Err(die(cat!["a resource name must match ", NAME_SOURCE, " and contain no \"..\", got ", json::quote(resource)]));
    };
    let purpose = call.opt("--purpose")?.filter(|v| !v.is_empty());
    let Some(purpose) = purpose else {
        return Err(die(text::j("take needs --purpose: a claim nobody can read the reason for is a lock, and this does not lock anything")));
    };
    let cur = read(root, resource, true);
    let at = cur.path.clone().unwrap_or_default();
    if cur.state == "unreadable" {
        return Err(dies(cat![at, " could not be read (", cur.why.unwrap_or_default(), ") — refusing rather than overwriting a claim that may be live"], EX_IO));
    }
    if cur.state == "corrupt" {
        let aside = cur.set_aside.clone().unwrap_or_else(|| text::j("null"));
        out.error(&cat!["claim: the record at ", at, " was not readable and was set aside at ", aside, " — taking the resource"]);
    }
    let force = call.has("--force");
    if cur.state == "held" && !is_mine(&cur) && !force {
        // the refusal names who was refused, not only who holds it
        let asker = bus_name()?.unwrap_or_else(|| text::j("unnamed"));
        out.line(&cat!["HELD by ", describe(&cur)?, " - you are asking as \"", asker, "\"\n  nothing has been changed. This is advice, not a lock: --force takes it over and says so."]);
        return Ok(EX_HELD);
    }
    if cur.state == "gone" {
        out.error(&cat!["claim: ", resource, " was claimed by ", describe(&cur)?, " — ", verdict(&cur).1, ". Taking it."]);
    }
    if cur.state == "unknown" {
        out.error(&cat!["claim: ", resource, " carries a record whose holder cannot be judged (no start time or written before a reboot). Taking it, and saying so rather than guessing either way."]);
    }
    if cur.state == "held" && force && !is_mine(&cur) {
        out.error(&cat!["claim: FORCING ", resource, " away from ", describe(&cur)?, " — that process is alive and does not know."]);
    }
    // whoever will still be alive while the resource is held: `--pid`, else the session, else this command, said as such
    let quiet = call.has("--quiet");
    let (holder, kind) = match call.opt("--pid")? {
        Some(given) => {
            let pid = text::to_number(given);
            if !pid.is_finite() || pid <= 0.0 {
                return Err(die(cat!["--pid must be a positive number, got ", json::quote(given)]));
            }
            if registry::start_time_of(pid).is_none() {
                return Err(die(cat!["--pid ", text::j(&text::number(pid)), " is not running — a claim for a dead holder is the state this tool reports, not one it writes"]));
            }
            (pid, "explicit")
        }
        None => {
            let session = registry::own_session();
            if session != 0.0 && registry::start_time_of(session).is_some() {
                (session, "session")
            } else {
                (own_pid(), "self")
            }
        }
    };
    if kind == "self" && !quiet {
        out.error(&cat!["claim: no agent session could be resolved, so this claim is held by the pid of this command (", text::j(&text::number(holder)), ") and will read as GONE as soon as it exits. Pass --pid <n> for the process that actually holds ", resource, "."]);
    }
    let declared = call.opt("--agent")?.filter(|v| !v.is_empty()).cloned();
    let from_env = config::declared_agent();
    let asked = bus_name()?;
    if let (Some(d), Some(a)) = (&declared, &asked) {
        if d != a {
            return Err(die(cat!["--agent ", json::quote(d), ", but the bus says this directory is ", json::quote(a), " — a claim's name is asked, never typed"]));
        }
    }
    // a name the bus was asked about and refused is not one nobody could check
    let bus_is_here = files::exists(&config::comm_path(root, &["config.json"]));
    let typed = declared.clone().or_else(|| from_env.clone());
    let by = asked.clone().or_else(|| typed.clone()).unwrap_or_else(|| text::j("unnamed"));
    let by_source = if asked.is_some() {
        "bus"
    } else if typed.is_none() {
        "none"
    } else if bus_is_here {
        "refused-by-bus"
    } else if declared.is_some() {
        "flag"
    } else {
        "env"
    };
    if by_source == "refused-by-bus" && !quiet {
        out.error(&cat!["claim: the bus in ", root, " does not know ", json::quote(&by), ", so this claim records a name it REFUSED rather than one it confirmed. The next reader is told."]);
    }
    let or_null = |v: Option<Value>| v.unwrap_or(Value::Null);
    let rec = object(vec![
        ("v", num(1.0)),
        ("at", said(time::to_iso(time::now_ms()))),
        ("resource", said(resource.clone())),
        ("by", said(by)),
        ("by_source", said(text::j(by_source))),
        ("pid", num(holder)),
        ("start", or_null(registry::start_time_of(holder).map(num))),
        ("boot", or_null(registry::boot_id().map(said))),
        ("holder", said(text::j(kind))),
        ("purpose", said(purpose.clone())),
    ]);
    let line = json::stringify(&rec, 0).unwrap_or_default();
    let tmp = cat![p, ".tmp.", text::j(&text::number(own_pid()))];
    files::mkdirs(&paths::dirname(&p))
        .and_then(|()| files::write(&tmp, &cat![line, "\n"]))
        .and_then(|()| files::rename(&tmp, &p))
        .map_err(|e| dies(cat!["cannot write ", p, ": ", e.code.map_or(e.msg, |c| text::j(&c))], EX_IO))?;
    if !quiet {
        out.line(&cat!["claimed ", resource, " -> ", p, "\n  ", line]);
    }
    Ok(0)
}

/// Every claim of a project, in the order of the names, nothing moved.
fn all_claims(root: &[u16]) -> Vec<(Js, Claim)> {
    let mut names = files::list(&claims_dir(root)).unwrap_or_default();
    names.retain(|f| text::ends_with(f, ".json"));
    names.sort();
    names
        .into_iter()
        .map(|f| {
            let resource = f.get(..f.len().saturating_sub(5)).unwrap_or_default().to_vec();
            let claim = read(root, &resource, false);
            (resource, claim)
        })
        .collect()
}

fn list(call: &Call, root: &[u16], out: &mut Out) -> Result<i32, Die> {
    let mut rows = Vec::new();
    for (resource, c) in all_claims(root) {
        let (mark, note) = verdict(&c);
        let who = describe(&c)?;
        rows.push((resource, c, mark, note, who));
    }
    if call.has("--json") {
        let claims = rows.into_iter().map(|(resource, c, mark, note, who)| {
            let mut o = Obj::new();
            o.put("resource", said(resource));
            o.put("state", said(text::j(c.state)));
            if let Some(rec) = c.rec {
                o.put("rec", rec);
            }
            o.put("path", c.path.map_or(Value::Null, said));
            if c.state == "corrupt" {
                o.put("setAside", c.set_aside.map_or(Value::Null, said));
            }
            if let Some(why) = c.why {
                o.put("why", said(why));
            }
            o.put("mark", said(text::j(mark)));
            o.put("note", said(note));
            o.put("who", said(who));
            Value::Obj(o)
        });
        let all = object(vec![("root", said(root.to_vec())), ("claims", Value::Arr(json::Arr(claims.collect())))]);
        out.line(&json::stringify(&all, 0).unwrap_or_default());
    } else if rows.is_empty() {
        out.line(&cat!["no claims in ", claims_dir(root)]);
    } else {
        for (resource, _, mark, note, who) in rows {
            let tail = if note.is_empty() { Js::new() } else { cat!["  <- ", note] };
            out.line(&cat!["  ", mark, " ", text::pad_end(&resource, 20), " ", who, tail]);
        }
    }
    Ok(0)
}

fn release(call: &Call, root: &[u16], out: &mut Out) -> Result<i32, Die> {
    let resource = resource_of(call, "release needs a resource name")?;
    if !safe_resource(resource) {
        return Err(die(cat!["a resource name must match ", NAME_SOURCE, ", got ", json::quote(resource)]));
    }
    let cur = read(root, resource, true);
    let at = cur.path.clone().unwrap_or_default();
    if cur.state == "free" {
        out.line(&cat![resource, " was not claimed"]);
        return Ok(0);
    }
    if cur.state == "unreadable" {
        return Err(dies(cat![at, " could not be read (", cur.why.unwrap_or_default(), ") — refusing to delete a claim that may be live. Move it aside by hand if you mean to."], EX_IO));
    }
    if cur.state == "corrupt" {
        let aside = cur.set_aside.unwrap_or_else(|| text::j("null"));
        out.line(&cat![resource, " carried bytes this version cannot read; they were SET ASIDE at ", aside, " and the resource is now free"]);
        return Ok(0);
    }
    let force = call.has("--force");
    if cur.state == "unknown" && !force {
        return Err(dies(cat![resource, " carries a record whose holder cannot be judged (no start time, or written before this machine rebooted) — it may be live, and deleting it destroys the only evidence of who wrote it. --force if you mean it."], EX_HELD));
    }
    if cur.state == "held" && !is_mine(&cur) && !force {
        return Err(dies(cat![resource, " is held by ", describe(&cur)?, " and that process is alive — --force if you mean it"], EX_HELD));
    }
    files::remove(&at).map_err(|e| dies(cat!["cannot remove ", at, ": ", e.code.map_or(e.msg, |c| text::j(&c))], EX_IO))?;
    if !call.has("--quiet") {
        out.line(&cat!["released ", resource]);
    }
    Ok(0)
}
