//! `toolbox install`: what `node install.mjs` does today, byte for byte. The bus and the stub it installs are still the
//! Node ones, out of the kit (kit.rs); what a host is given in an agent's folder is the host's (src/host/). Comments of
//! install.mjs hold the reason of each rule; here only what differs from a plain translation.

mod kit;
mod moved;
mod nested;
mod report;

use crate::json::{self, Obj, Value};
use crate::config::Config;
use crate::rules::{all_faults, Fault};
use crate::names::{INSTALL_TRACE_VAR, UNREAD_SETTINGS, WRITE_LINE};
use crate::text::{self, Js, Piece};
use crate::{config, files, paths, Fail, Out};
use kit::Kit;
use std::io::Read;
use std::os::unix::fs::PermissionsExt;

/// `shq(s)`: quoted for a POSIX shell.
pub fn shq(s: &[u16]) -> Js {
    let mut out = text::j("'");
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

/// The first `n` digits of a digest.
pub fn short(data: &[u8], n: usize) -> String {
    let mut hex = crate::hash::sha256_hex(&[data]);
    hex.truncate(n);
    hex
}

/// `{{key}}` of a text filled in, in one pass: what is put in is never read again. A `{{` no key answers stays.
pub fn fill(template: &str, look: impl Fn(&str) -> Option<Js>) -> Js {
    let mut out = Js::new();
    let mut rest = template;
    while let Some((before, after)) = rest.split_once("{{") {
        before.put(&mut out);
        let found = after.split_once("}}").and_then(|(key, then)| look(key).map(|v| (v, then)));
        match found {
            Some((v, then)) => {
                out.extend(v);
                rest = then;
            }
            None => {
                "{{".put(&mut out);
                rest = after;
            }
        }
    }
    rest.put(&mut out);
    out
}

const USAGE: &str = "  install takes one project root (the current folder when none is given) and these options: --check, --add-agent <name>[=<dir>] (any number), or --release <label> on its own. A root that starts with '-' is written ./-x";

/// What the command line holds. `release`: Some(None) is `--release` with no label.
#[derive(Default)]
struct Args {
    root: Option<Js>,
    check: bool,
    add: Vec<Js>,
    release: Option<Option<Js>>,
}

/// The one reader of the arguments; Err: what is refused, and why.
fn arguments(a: &[Js]) -> Result<Args, Js> {
    let mut got = Args::default();
    let mut roots: Vec<Js> = Vec::new();
    let mut i = 0;
    while let Some(x) = a.get(i) {
        if text::eq(x, "--check") {
            got.check = true;
        } else if text::eq(x, "--release") {
            if got.release.is_some() {
                return Err(text::j("--release given twice"));
            }
            let v = a.get(i + 1).filter(|v| !text::starts_with(v, "-"));
            if v.is_some() {
                i += 1;
            }
            got.release = Some(v.cloned());
        } else if text::eq(x, "--add-agent") {
            let v = a.get(i + 1);
            match v.filter(|v| !v.is_empty() && !text::starts_with(v, "-")) {
                Some(v) => got.add.push(v.clone()),
                None => {
                    let after = match v {
                        None => Js::new(),
                        Some(v) if v.is_empty() => text::j(", not an empty argument"),
                        Some(v) => cat![", not the option ", shq(v)],
                    };
                    return Err(cat!["--add-agent needs <name>[=<dir>] after it", after]);
                }
            }
            i += 1;
        } else if x.is_empty() {
            return Err(text::j("an empty argument where the project's root goes: give the root, or nothing for the current folder"));
        } else if text::starts_with(x, "-") {
            return Err(cat![shq(x), " is not an option install knows"]);
        } else {
            roots.push(x.clone());
        }
        i += 1;
    }
    if got.release.is_some() && (!roots.is_empty() || got.check || !got.add.is_empty()) {
        let mut beside: Vec<Js> = roots.iter().map(|r| shq(r)).collect();
        if got.check {
            beside.push(text::j("--check"));
        }
        beside.extend(got.add.iter().map(|v| cat!["--add-agent ", shq(v)]));
        return Err(cat!["--release takes its label and nothing else (it stamps the kit's own CHANGELOG, no project): ", text::join(&beside, ", "), " given beside it"]);
    }
    if roots.len() > 1 {
        let all: Vec<Js> = roots.iter().map(|r| shq(r)).collect();
        return Err(cat![roots.len(), " roots given (", text::join(&all, ", "), "): install works on ONE project"]);
    }
    got.root = roots.pop();
    Ok(got)
}

/// Said at once, in the order of the Node tool's `console.log` and `console.error`.
pub struct Say<'a>(&'a mut Out);

impl Say<'_> {
    pub fn log(&mut self, s: &[u16]) {
        self.0.line(s);
        self.0.flush();
    }
    pub fn err(&mut self, s: &[u16]) {
        self.0.error(s);
        self.0.flush();
    }
}

/// `die`: the exit code of a run that ends here.
pub type Ended = Result<i32, Fail>;

/// `realpathSync`; None where it throws, and its code then.
pub fn real(p: &[u16]) -> Result<Js, &'static str> {
    std::fs::canonicalize(files::os(p))
        .map(|r| files::name(r.as_os_str()))
        .map_err(|e| files::code_of(e.raw_os_error().unwrap_or(0)))
}

/// `canonPath`: the real path of the deepest folder that is there, then the rest as given.
fn canon_path(p: &[u16]) -> Js {
    let mut rest: Vec<Js> = Vec::new();
    let mut d = p.to_vec();
    loop {
        if let Ok(r) = real(&d) {
            let mut all: Vec<&[u16]> = vec![&r];
            all.extend(rest.iter().rev().map(Vec::as_slice));
            return paths::join(&all);
        }
        let up = paths::dirname(&d);
        if up == d {
            return p.to_vec();
        }
        rest.push(paths::basename(&d, ""));
        d = up;
    }
}

/// `p === root || p.startsWith(root + sep)`
pub fn inside(p: &[u16], root: &[u16]) -> bool {
    p == root || p.starts_with(&cat![root, "/"])
}

/// The words a JavaScript `resolve` refuses a value that is no text with: `util.inspect` of it.
fn received(v: &Value) -> Js {
    match v {
        Value::Null => text::j("null"),
        Value::Bool(b) => text::j(if *b { "type boolean (true)" } else { "type boolean (false)" }),
        Value::Num(n) => {
            let said = if *n == 0.0 && n.is_sign_negative() { "-0".to_string() } else { text::number(*n) };
            cat!["type number (", said, ")"]
        }
        Value::Arr(_) => text::j("an instance of Array"),
        Value::Obj(_) => text::j("an instance of Object"),
        Value::Str(_) => text::j("type string"),
    }
}

/// What `faults` sets aside while the rules read the config.
enum Held {
    Agents(Option<Value>),
    List(json::Arr),
}

/// A folder of the roster, as the config holds it.
pub struct Folder {
    pub text: Option<Js>,
    pub truthy: bool,
    got: Js,
}

impl Folder {
    fn of(v: &Value) -> Folder {
        Folder { text: v.str().cloned(), truthy: v.truthy(), got: received(v) }
    }

    /// The text `resolve` takes, or what it throws for another value.
    pub fn path(&self) -> Result<&Js, Fail> {
        self.text.as_ref().ok_or_else(|| {
            Fail::new(cat!["TypeError [ERR_INVALID_ARG_TYPE]: The \"paths[1]\" argument must be of type string. Received ", self.got])
        })
    }
}

/// `cfg`: the file's value, and what a JavaScript object holds beside it that no JSON writes (a key set on a list).
pub struct Cfg {
    pub value: Value,
    /// `cfg.agents` of a config that is a list
    listed: Option<Value>,
    /// the names set on a list of agents
    extra: Obj,
    /// the places of a list of agents that a name set further on left empty: no entry, and `null` when written
    holes: Vec<usize>,
}

fn type_error(said: Js) -> Fail {
    Fail::new(cat!["TypeError: ", said])
}

impl Cfg {
    fn new(value: Value) -> Cfg {
        Cfg { value, listed: None, extra: Obj::new(), holes: Vec::new() }
    }

    fn object(&self) -> Result<&Value, Fail> {
        match self.value {
            Value::Null => Err(type_error(text::j("Cannot read properties of null (reading 'agents')"))),
            _ => Ok(&self.value),
        }
    }

    /// `cfg.agents`
    pub fn agents(&self) -> Result<Option<&Value>, Fail> {
        Ok(self.object()?.at("agents").or(self.listed.as_ref()))
    }

    /// `Object.entries(cfg.agents)`
    pub fn entries(&self) -> Result<Vec<(Js, Folder)>, Fail> {
        let places = |n: usize| text::j(&n.to_string());
        Ok(match self.agents()? {
            None | Some(Value::Null) => return Err(type_error(text::j("Cannot convert undefined or null to object"))),
            Some(Value::Obj(o)) => o.iter().map(|(k, v)| (k.clone(), Folder::of(v))).collect(),
            Some(Value::Arr(a)) => {
                let listed = a.0.iter().enumerate().filter(|(i, _)| !self.holes.contains(i)).map(|(i, v)| (places(i), Folder::of(v)));
                listed.chain(self.extra.iter().map(|(k, v)| (k.clone(), Folder::of(v)))).collect()
            }
            Some(Value::Str(s)) => s.iter().enumerate().map(|(i, &c)| (places(i), Folder::of(&Value::Str(vec![c])))).collect(),
            Some(_) => Vec::new(),
        })
    }

    /// `cfg.agents = cfg.agents || {}`
    fn make_agents(&mut self) -> Result<(), Fail> {
        if self.agents()?.is_some_and(Value::truthy) {
            return Ok(());
        }
        let on = |kind: &str, v: Js| Err(type_error(cat!["Cannot create property 'agents' on ", kind, " '", v, "'"]));
        match &mut self.value {
            Value::Obj(o) => o.put("agents", Value::Obj(Obj::new())),
            Value::Arr(_) => self.listed = Some(Value::Obj(Obj::new())),
            Value::Str(s) => return on("string", s.clone()),
            Value::Num(n) => return on("number", text::j(&text::number(*n))),
            Value::Bool(b) => return on("boolean", text::j(if *b { "true" } else { "false" })),
            Value::Null => {}
        }
        Ok(())
    }

    /// `cfg.agents[id]`: nothing, a value of the file, or a function every object of its kind has.
    fn lookup(&self, id: &[u16]) -> Result<Option<Result<Value, Js>>, Fail> {
        let inherited = || config::inherited(id).map(|(_, name)| {
            Err(text::j(&format!("function {}", if name == "constructor" { "Object" } else { name })))
        });
        let own = |v: &Value| match v {
            Value::Str(s) => Value::Str(s.clone()),
            Value::Num(n) => Value::Num(*n),
            Value::Bool(b) => Value::Bool(*b),
            Value::Null => Value::Null,
            Value::Arr(_) => Value::Arr(json::Arr::default()),
            Value::Obj(_) => Value::Obj(Obj::new()),
        };
        let place = |len: usize| {
            let n = text::to_number(id);
            (n >= 0.0 && n < len as f64 && text::eq(id, &text::number(n))).then_some(n as usize)
        };
        let agents = self.agents()?;
        Ok(match agents {
            Some(Value::Obj(o)) => o.get(id).map(|v| Ok(own(v))).or_else(inherited),
            Some(Value::Arr(a)) => {
                if text::eq(id, "length") {
                    Some(Ok(Value::Num(a.0.len() as f64)))
                } else {
                    place(a.0.len()).filter(|i| !self.holes.contains(i)).and_then(|i| a.0.get(i)).or_else(|| self.extra.get(id)).map(|v| Ok(own(v))).or_else(inherited)
                }
            }
            Some(Value::Str(s)) => {
                if text::eq(id, "length") {
                    Some(Ok(Value::Num(s.len() as f64)))
                } else {
                    place(s.len()).and_then(|i| s.get(i)).map(|&c| Ok(Value::Str(vec![c]))).or_else(inherited)
                }
            }
            _ => inherited(),
        })
    }

    /// `cfg.agents[id] = dir`
    fn set(&mut self, id: &[u16], dir: Js) -> Result<(), Fail> {
        let refused = |kind: &str, v: Js| type_error(cat!["Cannot create property '", id, "' on ", kind, " '", v, "'"]);
        let agents = match &mut self.value {
            Value::Obj(o) => o.get_mut(&text::j("agents")),
            _ => self.listed.as_mut(),
        };
        match agents {
            Some(Value::Obj(o)) => o.set(id.to_vec(), Value::Str(dir)),
            Some(Value::Arr(a)) => {
                let n = text::to_number(id);
                if n >= 0.0 && n < 100_000.0 && text::eq(id, &text::number(n)) {
                    let n = n as usize;
                    while a.0.len() < n {
                        self.holes.push(a.0.len());
                        a.0.push(Value::Null);
                    }
                    if a.0.len() == n {
                        a.0.push(Value::Null);
                    }
                    self.holes.retain(|&i| i != n);
                    if let Some(slot) = a.0.get_mut(n) {
                        *slot = Value::Str(dir);
                    }
                } else {
                    self.extra.set(id.to_vec(), Value::Str(dir));
                }
            }
            Some(Value::Str(s)) => return Err(refused("string", s.clone())),
            Some(Value::Num(n)) => return Err(refused("number", text::j(&text::number(*n)))),
            Some(Value::Bool(b)) => return Err(refused("boolean", text::j(if *b { "true" } else { "false" }))),
            _ => {}
        }
        Ok(())
    }

    /// `allFaults(cfg)`. It reads a roster by its keys (`Object.keys`, `Object.hasOwn`), which a text and a list have too:
    /// they are handed over as an object of them, and the config is put back as it was.
    pub fn faults(&mut self) -> Result<Vec<Fault>, Fail> {
        let roster = match self.agents()? {
            Some(Value::Str(_) | Value::Arr(_)) => {
                let mut o = Obj::new();
                for (id, folder) in self.entries()? {
                    o.set(id, folder.text.map_or(Value::Null, Value::Str));
                }
                Some(Value::Obj(o))
            }
            _ => None,
        };
        let (mut seen, held) = match std::mem::replace(&mut self.value, Value::Null) {
            Value::Obj(mut o) => {
                let held = roster.and_then(|r| o.get_mut(&text::j("agents")).map(|a| std::mem::replace(a, r)));
                (Value::Obj(o), Held::Agents(held))
            }
            // a list's only name is the `agents` set on it
            Value::Arr(list) => {
                let mut o = Obj::new();
                if let Some(agents) = roster {
                    o.put("agents", agents);
                } else if let Some(agents) = self.listed.take() {
                    o.put("agents", agents);
                }
                (Value::Obj(o), Held::List(list))
            }
            other => (other, Held::Agents(None)),
        };
        let config = Config::held(std::mem::replace(&mut seen, Value::Null));
        let faults = all_faults(&config, None);
        let mut value = config.into_value();
        self.value = match held {
            Held::List(list) => Value::Arr(list),
            Held::Agents(agents) => {
                if let (Value::Obj(o), Some(agents)) = (&mut value, agents) {
                    if let Some(slot) = o.get_mut(&text::j("agents")) {
                        *slot = agents;
                    }
                }
                value
            }
        };
        Ok(faults)
    }

    /// `JSON.stringify(cfg, null, 2)`
    fn written(&self) -> Result<Js, Fail> {
        json::stringify(&self.value, 2).ok_or_else(|| Fail::said("RangeError: Maximum call stack size exceeded"))
    }
}

/// What a run writes, and finds.
#[derive(Default)]
pub struct Results {
    pub wrote: Vec<Js>,
    pub ok: Vec<Js>,
    pub drift: Vec<Js>,
    pub failed: Vec<Js>,
    pub missing: Vec<Js>,
}

fn trace_set() -> bool {
    std::env::var_os(INSTALL_TRACE_VAR).is_some_and(|v| !v.is_empty())
}

fn trace(line: &str, path: &[u16]) {
    if trace_set() {
        use std::io::Write;
        let said = cat![line, path, "\n"];
        let _ = std::io::stderr().write_all(text::lossy(&said).as_bytes());
    }
}

/// `randomBytes(4).toString("hex")`
fn random_hex() -> Js {
    let mut bytes = [0u8; 4];
    let read = std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut bytes));
    if read.is_err() {
        bytes = std::process::id().to_le_bytes();
    }
    bytes.iter().flat_map(|b| format!("{b:02x}").encode_utf16().collect::<Js>()).collect()
}

struct Run<'a> {
    check: bool,
    root: Js,
    file_root: Js,
    say: Say<'a>,
    results: Results,
}

impl Run<'_> {
    /// `write(path, content)`: beside, then renamed; what is already there is left, dates and all.
    fn write(&mut self, path: &[u16], content: &[u16]) -> Result<(), Fail> {
        let cur = if files::exists(path) { Some(files::read_text(path)?) } else { None };
        if cur.as_deref() == Some(content) {
            self.results.ok.push(path.to_vec());
            return Ok(());
        }
        if self.check {
            self.results.drift.push(path.to_vec());
            return Ok(());
        }
        files::mkdirs(&paths::dirname(path))?;
        trace(WRITE_LINE, path);
        let tmp = cat![path, ".tmp-", random_hex()];
        if let Err(e) = files::write(&tmp, content).and_then(|()| files::rename(&tmp, path)) {
            let _ = files::remove(&tmp);
            return Err(e);
        }
        self.results.wrote.push(path.to_vec());
        Ok(())
    }

    /// `p.replace(ROOT + "/", "")`
    fn short(&self, p: &[u16]) -> Js {
        let lead = cat![self.root, "/"];
        match p.windows(lead.len().max(1)).position(|w| w == lead.as_slice()) { // no panic: at least one
            Some(i) => cat![p.get(..i).unwrap_or_default(), p.get(i + lead.len()..).unwrap_or_default()],
            None => p.to_vec(),
        }
    }
}

/// `readJson(p, fallback)`: a file that cannot be read as JSON is a file not to be overwritten.
fn read_json(p: &[u16]) -> Result<Option<Value>, Fail> {
    if !files::exists(p) {
        return Ok(None);
    }
    let raw = files::read(p)?;
    // `readFileSync(p, "utf8")` and then `JSON.parse`
    let raw = text::from_bytes(&raw);
    match json::parse_or_where(text::lossy(&raw).as_bytes()) {
        Ok(v) => Ok(Some(v)),
        Err(at) => Err(Fail::new(cat![
            p, " exists but is not valid JSON (line ", at.line, " column ", at.column, ").\n  Refusing to touch it: merging into a fallback would have silently replaced your\n  ",
            UNREAD_SETTINGS
        ])),
    }
}

fn join(a: &[u16], more: &[&str]) -> Js {
    let more: Vec<Js> = more.iter().map(|m| text::j(m)).collect();
    let mut all: Vec<&[u16]> = vec![a];
    all.extend(more.iter().map(Vec::as_slice));
    paths::join(&all)
}

/// Is `node` there to start? The README's commands come from the kit's own bus, which is Node's.
fn node_there() -> bool {
    let path = std::env::var_os("PATH").map(|p| files::name(&p)).unwrap_or_default();
    let found = text::split(&path, ':').any(|d| {
        let dir = if d.is_empty() { text::j(".") } else { d.to_vec() };
        std::fs::metadata(files::os(&join(&dir, &["node"]))).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
    });
    found
}

pub fn run(args: &[Js], out: &mut Out) -> i32 {
    match whole(args, out) {
        Ok(code) => code,
        Err(f) => {
            out.error(&f.msg);
            out.flush();
            1
        }
    }
}

fn whole(args: &[Js], out: &mut Out) -> Ended {
    let mut say = Say(out);
    let got = match arguments(args) {
        Ok(got) => got,
        Err(why) => {
            say.err(&cat!["\u{2717} ", why, "\n", USAGE]);
            return Ok(2);
        }
    };
    // which kit, and is it the one this program was built from: before any project is looked at
    let kit = match Kit::find() {
        Ok(kit) => kit,
        Err(why) => {
            say.err(&why);
            return Ok(1);
        }
    };
    if let Some(why) = kit.other_source() {
        say.err(&why);
        return Ok(1);
    }
    // An absolute project needs no cwd. A missing cwd must never turn a relative project into one under /.
    let root = config::resolve(&[got.root.as_deref().unwrap_or_default()])?;
    let file_root = real(&root).unwrap_or_else(|_| root.clone());
    let add: Vec<(Js, Js)> = got.add.iter().map(|spec| match spec.iter().position(|&c| c == u16::from(b'=')) {
        Some(eq) if eq > 0 => (spec.get(..eq).unwrap_or_default().to_vec(), spec.get(eq + 1..).unwrap_or_default().to_vec()),
        _ => (spec.clone(), spec.clone()),
    }).collect();
    if let Some(label) = &got.release {
        return report::release(&kit, &mut say, label.as_deref());
    }

    let comm_dir = join(&root, &[".comm"]);
    let cfg_path = join(&comm_dir, &["config.json"]);
    if !files::exists(&cfg_path) {
        return Ok(no_project(&kit, &mut say, &root, &file_root, got.check, &add));
    }
    if !node_there() {
        say.err(&text::j(concat!("\u{2717} ", toolbox_name!(), ": node is not on PATH, and what this installs is the Node bus: nothing was written")));
        return Ok(1);
    }
    let mut cfg = Cfg::new(read_json(&cfg_path)?.unwrap_or(Value::Null));
    let mut run = Run { check: got.check, root, file_root, say, results: Results::default() };

    if !add.is_empty() {
        if run.check {
            run.say.err(&text::j("\u{2717} --add-agent changes the roster; --check is read-only. Run them separately."));
            return Ok(2);
        }
        if let Some(code) = add_agents(&mut run, &mut cfg, &cfg_path, &add)? {
            return Ok(code);
        }
    }
    report::install(&kit, &mut run, &mut cfg, &comm_dir, &cfg_path)
}

/// No `.comm/config.json` at the root: which project it is inside, or how to make one.
fn no_project(kit: &Kit, say: &mut Say, root: &[u16], file_root: &[u16], check: bool, add: &[(Js, Js)]) -> i32 {
    let init = cat!["cd ", shq(root), " && node ", shq(&kit.path(&["bin", "comm.mjs"])), " init"];
    let owner = config::find_root(&paths::dirname(root)).or_else(|| if file_root != root { config::find_root(&paths::dirname(file_root)) } else { None });
    if let Some(owner) = owner {
        let gone = !files::exists(root);
        let there = if gone { cat!["it does not exist, and would be inside the project at ", owner] } else { cat!["it is inside the project at ", owner] };
        let how = if !add.is_empty() {
            cat!["  give ", shq(&owner), " as the root (an --add-agent <dir> is read from the root)"]
        } else {
            cat!["  run:  node ", shq(&kit.path(&["install.mjs"])), " ", shq(&owner), if check { " --check" } else { "" }]
        };
        let second = if gone { Js::new() } else { cat!["\n  (only to make this folder a SECOND project, its own bus nested inside that one: ", init, ")"] };
        say.err(&cat!["\u{2717} no .comm/config.json at ", root, ": ", there, ", and install works on a project's root\n", how, second]);
        return 1;
    }
    say.err(&cat!["\u{2717} no .comm/config.json at ", root, "\n  run:  ", init]);
    1
}

/// `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$` and no `..`: a name that becomes an inbox folder.
fn name_ok(id: &[u16]) -> bool {
    let plain = |c: u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric());
    let shape = id.first().is_some_and(|&c| plain(c))
        && id.len() <= 64
        && id.iter().skip(1).all(|&c| plain(c) || c == u16::from(b'.') || c == u16::from(b'_') || c == u16::from(b'-'));
    shape && !id.windows(2).any(|w| w == [u16::from(b'.'); 2]) // no panic: two
}

/// `--add-agent`: Some is the exit of a refusal.
fn add_agents(run: &mut Run, cfg: &mut Cfg, cfg_path: &[u16], add: &[(Js, Js)]) -> Result<Option<i32>, Fail> {
    cfg.make_agents()?;
    let mut added: Vec<(Js, Js)> = Vec::new();
    for (id, dir) in add {
        if !name_ok(id) {
            run.say.err(&cat!["\u{2717} \"", id, "\" is not a usable agent name (letters, digits, . _ - ; it becomes an inbox directory)"]);
            return Ok(Some(2));
        }
        let abs = config::placed(&[&run.root, dir]);
        let cabs = canon_path(&abs);
        if abs != run.root && !abs.starts_with(&cat![run.root, "/"]) && !inside(&cabs, &run.file_root) {
            run.say.err(&cat!["\u{2717} ", abs, " is outside ", run.root, " \u{2014} an agent's directory must live inside the project"]);
            return Ok(Some(2));
        }
        if let Some(existing) = cfg.lookup(id)? {
            let folder = match &existing {
                Ok(v) => Folder::of(v),
                Err(function) => Folder { text: None, truthy: true, got: function.clone() },
            };
            let there = config::placed(&[&run.root, folder.path()?]);
            let existing = folder.path()?.clone();
            if there != abs && canon_path(&there) != cabs {
                run.say.err(&cat!["\u{2717} \"", id, "\" is already on the roster at ", json::quote(&existing), ".\n  Moving an agent that may have mail waiting is not what this command does \u{2014} its inbox\n  would stay addressed to the old entry. Edit .comm/config.json deliberately if you mean it."]);
                return Ok(Some(2));
            }
            run.say.log(&cat!["  \u{b7} ", id, " is already on the roster at ", existing]);
            continue;
        }
        let from_real = config::placed(&[&run.file_root, dir]);
        let stored = if text::eq(dir, ".") {
            text::j(".")
        } else if cabs != from_real && inside(&cabs, &run.file_root) {
            let rel = paths::relative(&run.file_root, &cabs);
            if rel.is_empty() { text::j(".") } else { rel }
        } else {
            dir.clone()
        };
        cfg.set(id, stored)?;
        files::mkdirs(&abs)?;
        added.push((id.clone(), dir.clone()));
    }
    if !added.is_empty() {
        let tmp = cat![cfg_path, ".tmp-", random_hex()];
        let mut said = cfg.written()?;
        said.push(u16::from(b'\n'));
        files::write(&tmp, &said)?;
        files::rename(&tmp, cfg_path)?;
        for (id, dir) in added {
            run.say.log(&cat!["  + ", id, " \u{2192} ", dir]);
        }
    }
    Ok(None)
}
