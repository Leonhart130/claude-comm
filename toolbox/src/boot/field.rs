//! The `field:` rows: the projects beside this one - drift, a stale bus, mail that never landed, claims. Three at a time.

use super::run::{self, Ran};
use super::stamps::{typed_entries, Kind};
use super::util::*;
use super::watch_look;
use super::{Boot, Row, OK, RED, WARN};
use crate::json::{Obj, Value};
use crate::text::{self, Js};
use crate::{config, files, host, names, rules, Fail};
use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

/// `install --check` is given this long: a hook waits for boot, and one silent project must not use that up.
pub const CHECK_MS: u64 = 5000;

#[derive(Clone)]
struct Project {
    path: Js,
    label: Js,
}

/// What every project's row reads and none changes.
struct Shared {
    root: Js,
    program: Js,
    dormant: Value,
    dormant_bad: Option<Js>,
    named: Value,
}

/// The folder a project keeps its settings in, as the host names it.
fn settings_folder() -> Js {
    crate::paths::dirname(&host::settings_file(&[]))
}

// ── what the installer says ──────────────────────────────────────────────────────────────────────────────────────────

/// The rest of the first line that starts with `mark`: `/^mark(.*)$/m`.
fn marked(said: &[u16], mark: &str) -> Option<Js> {
    let lead = text::j(mark);
    line_starts(said).find_map(|i| {
        let rest = said.get(i..)?.strip_prefix(lead.as_slice())?;
        let end = rest.iter().position(|&c| is_end(c)).unwrap_or(rest.len());
        Some(rest.get(..end).unwrap_or_default().to_vec())
    })
}

fn parsed_list(said: &[u16], mark: &str) -> Vec<Value> {
    let held = marked(said, mark).and_then(|m| crate::json::parse(text::lossy(&m).as_bytes()));
    match held {
        Some(Value::Arr(mut a)) => std::mem::take(&mut a.0),
        _ => Vec::new(),
    }
}

/// The roster folders that are not the project's agent: `{folder, kind, speaksFor, bus}`.
pub fn nested_of(said: &[u16]) -> Vec<Value> {
    parsed_list(said, names::NESTED_LINE).into_iter().filter(|x| x.at("folder").and_then(Value::str).is_some()).collect()
}

pub fn drift_of(said: &[u16]) -> Vec<Js> {
    parsed_list(said, names::DRIFT_LINE).iter().filter_map(|x| x.str().cloned()).collect()
}

/// The settings folder at the start of a path or after a `/`.
fn in_settings(f: &[u16]) -> bool {
    let lead = cat![settings_folder(), "/"];
    f.windows(lead.len()).enumerate().any(|(i, w)| w == lead.as_slice() && (i == 0 || is(f, i - 1, '/'))) // no panic: the window is not empty
}

/// Three names of what drifted, then a count and the command that gives them all.
fn drift_said(root: &[u16], files_: &[Js], dir: &[u16], stale: &[Js]) -> Js {
    let rank = |f: &Js| {
        if stale.contains(f) {
            2
        } else if in_settings(f) {
            1
        } else {
            0
        }
    };
    let mut named: Vec<&Js> = files_.iter().collect();
    named.sort_by_key(|f| rank(f));
    let first: Vec<Js> = named.iter().take(3).map(|f| (*f).clone()).collect();
    let mut at = crate::paths::relative(root, dir);
    if at.is_empty() {
        at = text::j(".");
    }
    let mut out = cat!["DRIFT: ", join_all(&first, ", ")];
    if files_.len() > 3 {
        let plain = at.iter().all(|&c| word(c) || c == u16::from(b'.') || c == u16::from(b'/') || c == u16::from(b'-'));
        let quoted = if plain && !at.is_empty() { at } else { cat!["'", shell_quoted(&at), "'"] };
        out = cat![out, " +", files_.len() - 3, " more (node install.mjs ", quoted, " --check)"];
    }
    out
}

/// `.replace(/'/g, "'\\''")`
pub fn shell_quoted(s: &[u16]) -> Js {
    let mut out = Js::new();
    for &c in s {
        if c == u16::from(b'\'') {
            out.extend(text::j("'\\''"));
        } else {
            out.push(c);
        }
    }
    out
}

pub fn nested_said(away: &[Value]) -> Js {
    let said: Vec<Js> = away
        .iter()
        .map(|x| {
            let kind = x.at("kind");
            let what = if kind.is_some_and(|k| k.is("alias")) {
                let who = x.at("speaksFor").and_then(Value::str).cloned().unwrap_or_else(|| text::j("no agent"));
                cat!["speaks for ", who]
            } else if kind.is_some_and(|k| k.is("broken")) {
                cat!["has a ", settings_folder(), " linked to nothing"]
            } else {
                cat!["meets ", if x.at("bus").is_some_and(Value::truthy) { "another bus" } else { "no bus" }]
            };
            cat![tpl(x.at("folder")), " ", what]
        })
        .collect();
    cat!["nested: ", join_all(&said, ", ")]
}

/// The list, or for a long one its length and a short hash of the DATA, never of an ack's words.
pub fn about(xs: &[Js]) -> Js {
    let l = join_all(&sorted(xs.to_vec()), ",");
    if l.len() > 60 {
        cat![xs.len(), "#", cause_sig(&l)]
    } else {
        l
    }
}

pub fn folders(away: &[Value]) -> Vec<Js> {
    away.iter().filter_map(|x| x.at("folder").and_then(Value::str).cloned()).collect()
}

/// The program the tool would have built for this tree, when it holds its build script.
fn built_program(root: &[u16]) -> Js {
    if !exists(&under(root, &["hook", "build.mjs"])) {
        return Js::new();
    }
    under(root, &["hook", "target", "x86_64-unknown-linux-gnu", "release", "comm-hook"])
}

fn repo_hash(sh: &Shared, f: &[u16]) -> Option<Js> {
    if text::eq(f, "comm-hook") {
        let built = if sh.program.is_empty() { under(&sh.root, &["hook", "target", "comm-hook"]) } else { sh.program.clone() };
        sha(&built)
    } else {
        sha(&join(&under(&sh.root, &["bin"]), f))
    }
}

/// `Date.parse` of a value, NaN for nothing.
fn date(v: Option<&Value>) -> f64 {
    parsed_date(v)
}

/// Whether `p` is a project: a `.comm` whose config is there, whatever it is.
fn is_project(d: &[u16]) -> bool {
    let c = under(d, &[".comm", "config.json"]);
    if exists(&c) {
        return true;
    }
    match std::fs::symlink_metadata(files::os(&c)) {
        Ok(_) => true,
        Err(e) => {
            let code = e.raw_os_error().map_or("", files::code_of);
            if code == "ENOENT" || code == "ENOTDIR" || e.raw_os_error().is_none() {
                return link_to_nothing(&under(d, &[".comm"]));
            }
            // no `.comm` seen, no project, whatever the code
            std::fs::symlink_metadata(files::os(&under(d, &[".comm"]))).is_ok()
        }
    }
}

/// `accessSync(d, X_OK)` of a folder: a path through it can be walked.
fn searchable(d: &[u16]) -> Result<(), Js> {
    let code = |e: std::io::Error| text::j(e.raw_os_error().map_or("UNKNOWN", files::code_of));
    let m = std::fs::metadata(files::os(d)).map_err(code)?;
    if !m.is_dir() {
        use std::os::unix::fs::MetadataExt;
        return if m.mode() & 0o111 == 0 { Err(text::j("EACCES")) } else { Ok(()) };
    }
    std::fs::metadata(files::os(&cat![d, "/."])).map(|_| ()).map_err(code)
}

impl Boot {
    // ── 5. the field ────────────────────────────────────────────────────────────────────────────────────────────────

    pub fn field(&mut self) {
        let mut bad: Vec<Js> = Vec::new();
        let mut bad_paths: Vec<Js> = Vec::new();
        let mut projects: Vec<Project> = Vec::new();
        let mut field_err: Option<Js> = None;
        let mut top = Vec::new();
        match searchable(&self.field) {
            Err(code) => field_err = Some(cat!["not searchable: ", code]),
            Ok(()) => match typed_entries(&self.field) {
                Ok(t) => top = t,
                Err(code) => field_err = Some(cat!["unreadable: ", code]),
            },
        }
        for (name, kind) in top {
            if kind != Kind::Dir {
                continue;
            }
            let a = join(&self.field, &name);
            if config::resolve(&[&a]) == self.root {
                continue;
            }
            if is_project(&a) {
                projects.push(Project { path: a, label: name });
                continue;
            }
            if text::starts_with(&name, ".") || text::eq(&name, "node_modules") {
                continue;
            }
            let mut refused = |call: &str, code: &[u16]| {
                bad.push(cat![&a, " (", call, ": ", code, ")"]);
                bad_paths.push(a.clone());
            };
            if let Err(code) = searchable(&a) {
                refused("not searchable", &code);
                continue;
            }
            let subs = match typed_entries(&a) {
                Ok(s) => s,
                Err(code) => {
                    refused("unreadable", &text::j(code));
                    continue;
                }
            };
            for (s, kind) in subs {
                if kind != Kind::Dir || text::starts_with(&s, ".") {
                    continue;
                }
                let b = join(&a, &s);
                if config::resolve(&[&b]) != self.root && is_project(&b) {
                    projects.push(Project { path: b, label: cat![&name, "/", &s] });
                }
            }
        }
        let blind = if let Some(err) = &field_err {
            Some(cat![&self.field, " could not be looked into (", err, ") - no field project could be seen, which is not the same as having none"])
        } else if !bad.is_empty() {
            let shown: Vec<Js> = bad.iter().take(3).cloned().collect();
            let more = if bad.len() > 3 { cat![", and ", bad.len() - 3, " more"] } else { Js::new() };
            let many = bad.len() > 1;
            Some(cat![
                bad.len(),
                " folder",
                if many { "s" } else { "" },
                " under ",
                &self.field,
                " could not be looked into (",
                join_all(&shown, ", "),
                more,
                ") - a project inside ",
                if many { "them" } else { "it" },
                " CANNOT BE SEEN"
            ])
        } else {
            None
        };
        // the causes of this row: "no project", "the field could not be read" and "these folders could not be" are three
        let causes: Vec<Js> = if field_err.is_some() {
            vec![text::j("field-unreadable")]
        } else {
            let mut out = Vec::new();
            if !bad.is_empty() {
                let all = join_all(&sorted(bad_paths), "\0");
                let hex = crate::hash::sha256_hex(&[text::lossy(&all).as_bytes()]);
                out.push(cat!["field-blind:", hex.get(..6).unwrap_or(&hex)]);
            }
            if projects.is_empty() {
                out.push(text::j("field-empty"));
            }
            out
        };
        if let Some(mut says) = blind {
            if field_err.is_none() && projects.is_empty() {
                says = cat![says, "; and no installed project was found in the rest"];
            }
            self.row_causes("field", WARN, says, causes);
        } else if projects.is_empty() {
            let says = cat!["no installed project under ", &self.field];
            self.row_causes("field", WARN, says, causes);
        }

        // dormant by the owner's word: FIELDS.json. A file that cannot be read makes nothing dormant, and every row says so.
        let mut dormant = Value::Obj(Obj::new());
        let mut dormant_bad = None;
        let fields_p = under(&self.root, &["FIELDS.json"]);
        if exists(&fields_p) {
            match dormant_of(&fields_p) {
                Ok(d) => dormant = d,
                Err(why) => dormant_bad = Some(why),
            }
        }
        let state = doc_json(&under(&self.root, &[".boot-state.json"]));
        let named = match state.and_then(|s| match s {
            Value::Obj(mut o) => o.get_mut(&text::j("namedLetters")).map(|v| std::mem::replace(v, Value::Null)),
            _ => None,
        }) {
            Some(v) if v.truthy() => v,
            _ => Value::Obj(Obj::new()),
        };
        let shared = Shared { root: self.root.clone(), program: built_program(&self.root), dormant, dormant_bad, named };

        // three projects at a time; a thread the machine refuses is done without
        let said: Vec<Mutex<Option<Row>>> = projects.iter().map(|_| Mutex::new(None)).collect();
        let next = AtomicUsize::new(0);
        let work = || loop {
            let i = next.fetch_add(1, Ordering::SeqCst);
            let Some(p) = projects.get(i) else { break };
            let row = field_row(&shared, p).unwrap_or_else(|e| {
                let why = text::replace_runs(&e.msg, text::is_space, " ");
                let says = cat!["this project could not be judged: ", cut(&why, 160)];
                Row::new(&cat!["field:", &p.label], RED, says, vec![text::j("row-threw")])
            });
            if let Some(slot) = said.get(i) {
                if let Ok(mut slot) = slot.lock() {
                    *slot = Some(row);
                }
            }
        };
        std::thread::scope(|scope| {
            for _ in 0..2 {
                let _ = std::thread::Builder::new().spawn_scoped(scope, work);
            }
            work();
        });
        for slot in said {
            if let Ok(Some(row)) = slot.into_inner() {
                self.push(row);
            }
        }
    }
}

/// `JSON.parse(readDoc(FIELDS.json)).dormant || {}`, each entry with a `by` and a `why`.
fn dormant_of(p: &[u16]) -> Result<Value, Js> {
    let bytes = read_doc(p).map_err(|e| e.msg)?;
    let all = parse(&bytes)?;
    if matches!(all, Value::Null) {
        return Err(text::j("Cannot read properties of null (reading 'dormant')"));
    }
    let d = match all {
        Value::Obj(mut o) => o.get_mut(&text::j("dormant")).map(|v| std::mem::replace(v, Value::Null)),
        _ => None,
    };
    let d = d.filter(Value::truthy).unwrap_or_else(|| Value::Obj(Obj::new()));
    for h in crate::js::entries(Some(&d)) {
        let v = crate::js::prop(Some(&d), &h.key);
        let filled = |k: &str| v.and_then(|v| v.at(k)).and_then(Value::str).is_some_and(|s| !s.is_empty());
        if !(crate::json::truthy(v) && filled("why") && filled("by")) {
            return Err(cat!["entry '", &h.key, "' lacks by/why"]);
        }
    }
    Ok(d)
}

/// One claim as `claim list --json` gives it.
struct Claim(Value);

impl Claim {
    fn state(&self) -> Option<&Value> {
        self.0.at("state")
    }
    fn is(&self, s: &str) -> bool {
        self.state().is_some_and(|v| v.is(s))
    }
    fn resource(&self) -> Js {
        tpl(self.0.at("resource"))
    }
    fn id(&self) -> Js {
        let at = self.0.at("rec").and_then(|r| r.at("at")).filter(|v| v.truthy()).map_or_else(|| text::j("?"), |v| tpl(Some(v)));
        cat!["claim:", self.resource(), "@", at]
    }
}

/// `JSON.parse(stdout).claims || []`; None where either throws. A list that is no list is the fault `.filter` would throw.
pub(super) fn claims_of(out: &Ran) -> Result<Option<Vec<Value>>, Fail> {
    let Some(v) = crate::json::parse(text::lossy(&out.stdout()).as_bytes()) else { return Ok(None) };
    if matches!(v, Value::Null) {
        return Ok(None);
    }
    let claims = match v {
        Value::Obj(mut o) => o.get_mut(&text::j("claims")).map(|v| std::mem::replace(v, Value::Null)),
        _ => None,
    };
    match claims.filter(Value::truthy) {
        None => Ok(Some(Vec::new())),
        Some(Value::Arr(mut a)) => Ok(Some(std::mem::take(&mut a.0))),
        Some(_) => Err(Fail::said("claims.filter is not a function")),
    }
}

/// The agents `who --json` names: `(name, what it says of it)`.
fn who_of(out: &Ran) -> Option<Vec<(Js, Value)>> {
    let v = crate::json::parse(text::lossy(&out.stdout()).as_bytes())?;
    if matches!(v, Value::Null) {
        return None;
    }
    let agents = match v {
        Value::Obj(mut o) => o.get_mut(&text::j("agents")).map(|v| std::mem::replace(v, Value::Null)),
        _ => None,
    };
    let agents = agents.filter(Value::truthy).unwrap_or_else(|| Value::Obj(Obj::new()));
    Some(crate::json::spread(agents).iter().map(|(k, v)| (k.clone(), v.clone())).collect())
}

/// `((v && v.pids) || []).length`
pub fn pids(v: &Value) -> f64 {
    length(v.at("pids"))
}

fn field_row(sh: &Shared, project: &Project) -> Result<Row, Fail> {
    let p = &project.path;
    let name = &project.label;
    let label = cat!["field:", name];
    let bin = under(p, &[".comm", "bin"]);
    // why `.comm/bin` could not be listed
    let mut bin_err: Option<Js> = None;
    let mut installed: Vec<Js> = match files::list(&bin) {
        Ok(l) => l.into_iter().filter(|f| text::ends_with(f, ".mjs") || text::eq(f, "comm-hook")).collect(),
        Err(e) => {
            if e.code.as_deref() != Some("ENOENT") {
                bin_err = Some(text::j(code(&e)));
            }
            Vec::new()
        }
    };
    installed.sort();
    let comm_gone = link_to_nothing(&under(p, &[".comm"]));
    if comm_gone {
        bin_err = Some(text::j("ENOENT"));
    }
    let hashed: Vec<(Js, Option<Js>)> = installed.iter().map(|f| (f.clone(), repo_hash(sh, f))).collect();
    let uncomparable: Vec<Js> = hashed.iter().filter(|(_, h)| h.is_none()).map(|(f, _)| f.clone()).collect();
    let stale: Vec<Js> = hashed.iter().filter(|(f, h)| h.is_some() && sha(&join(&bin, f)) != *h).map(|(f, _)| f.clone()).collect();
    // the bus is the file every hook runs: none installed is the loudest staleness; a program alone is no bus
    let no_bus = !installed.iter().any(|f| !text::eq(f, "comm-hook"));
    let bus_stale: Option<bool> = if no_bus {
        Some(true)
    } else if !uncomparable.is_empty() {
        None
    } else {
        Some(!stale.is_empty())
    };
    let bus_said = match bus_stale {
        None => cat!["UNCOMPARED (this repo has no ", join_all(&uncomparable, ", "), " to compare against)"],
        _ if no_bus => text::j("NOTHING INSTALLED in .comm/bin"),
        Some(true) => cat!["STALE vs repo: ", join_all(&stale, ", ")],
        Some(false) => cat![
            "bus current (",
            installed.len(),
            " files)",
            if installed.iter().any(|f| text::eq(f, "comm-hook")) { "" } else { ", no program" }
        ],
    };
    let mut bus_causes: Vec<Js> = Vec::new();
    if bus_stale == Some(true) {
        bus_causes.push(cat!["bus-stale:", if no_bus { text::j("empty") } else { about(&stale) }]);
    }
    if bus_stale.is_none() {
        bus_causes.push(text::j("bus-uncompared"));
    }

    // a project whose config is not a regular file is not asked: `install --check` and `who` read it, and on a FIFO wait
    let cfg_p = under(p, &[".comm", "config.json"]);
    let mut cfg_kind: &str = "";
    let mut cfg_reach: Option<Js> = None;
    match files::stat(&cfg_p) {
        Ok(m) => {
            if !m.is_file() {
                cfg_kind = if m.is_dir() { "a directory" } else { doc_kind(&m) };
            }
        }
        Err(e) => {
            let c = e.code.as_deref().unwrap_or("?");
            if c == "ENOENT" {
                if std::fs::symlink_metadata(files::os(&cfg_p)).is_ok() {
                    cfg_kind = "a link to nothing";
                }
            } else if c != "ENOTDIR" {
                cfg_reach = Some(text::j(c));
            }
        }
    }
    let stale_level = bus_stale != Some(false);
    if cfg_kind == "a link to nothing" || cfg_reach.is_some() || comm_gone {
        let blind = bin_err.is_some();
        let what = if comm_gone {
            text::j("`.comm` is a link to nothing, not a folder")
        } else {
            let how = cfg_reach.as_ref().map_or_else(|| text::j("is a link to nothing, not a file"), |c| cat!["cannot be reached (", c, ")"]);
            cat!["`.comm/config.json` ", how]
        };
        let bus = match &bin_err {
            Some(e) => cat![
                "the installed bus was not compared (",
                if comm_gone { text::j("`.comm` leads nowhere") } else { cat!["`.comm/bin` ", e] },
                ")"
            ],
            None => bus_said,
        };
        let mut causes = vec![text::j("config-unreachable")];
        if !blind {
            causes.extend(bus_causes);
        }
        let says = cat![what, " - nothing in ", name, " was asked (`install --check` and `comm who` read it): restore it - ", bus];
        return Ok(Row::new(&label, if !blind && stale_level { RED } else { WARN }, says, causes));
    }
    if !cfg_kind.is_empty() {
        let mut causes = vec![text::j("config-not-file")];
        causes.extend(bus_causes);
        let says = cat![
            "`.comm/config.json` is ",
            cfg_kind,
            ", not a file - nothing in ",
            name,
            " was asked (`install --check` and `comm who` read it",
            if cfg_kind == "a FIFO" { " and would wait" } else { "" },
            "): restore it - ",
            bus_said
        ];
        return Ok(Row::new(&label, if stale_level || cfg_kind != "a FIFO" { RED } else { WARN }, says, causes));
    }

    let install = under(&sh.root, &["install.mjs"]);
    let chk = run::run(run::tool(&install, &[p, &text::j("--check")], None), run::Opts { kill: run::Kill::Kill, ..run::limit(CHECK_MS) });
    let unanswered = chk.timed_out();
    let drift = chk.status != Some(0) && !unanswered;
    let out = chk.stdout();
    let away = nested_of(&out);
    // its settings, by config.mjs's table
    let config_wrong: Vec<Js> = match config::load(p) {
        Ok(c) => rules::all_faults(&c, None).into_iter().filter(|f| f.refuses != Some("watch")).map(|f| f.says).collect(),
        Err(_) => Vec::new(),
    };
    // read the installer's declared list, never its prose
    let drifted = drift_of(&out);

    let mut pending = 0u64;
    let mut oldest = 0.0f64;
    let mut per_dir: Vec<(Js, u64)> = Vec::new();
    let ibx = under(p, &[".comm", "inbox"]);
    let mut unannounced: HashMap<Js, Vec<Js>> = HashMap::new();
    let mut inbox_bad: Vec<(Js, Js)> = Vec::new();
    match files::list(&ibx) {
        Ok(agents) => {
            for a in agents {
                let dir = join(&ibx, &a);
                let listed = match files::list(&dir) {
                    Ok(l) => l,
                    Err(e) => {
                        let c = e.code.as_deref().unwrap_or("?");
                        let say = if c == "ENOENT" { link_to_nothing(&dir) } else { c != "ENOTDIR" };
                        if say {
                            let why = if c == "ENOENT" { "a link to nothing" } else { c };
                            inbox_bad.push((a.clone(), text::j(why)));
                        }
                        continue;
                    }
                };
                for f in listed.iter().filter(|f| text::ends_with(f, ".json")) {
                    let path = join(&dir, f);
                    let mt = match files::stat(&path) {
                        Ok(m) => mtime_of(&m),
                        Err(e) => {
                            let c = e.code.as_deref().unwrap_or("?");
                            if c == "ENOENT" {
                                continue;
                            }
                            inbox_bad.push((a.clone(), text::j(c)));
                            break;
                        }
                    };
                    pending += 1;
                    match per_dir.iter_mut().find(|(n, _)| *n == a) {
                        Some((_, n)) => *n += 1,
                        None => per_dir.push((a.clone(), 1)),
                    }
                    let told = doc_json(&path).is_some_and(|m| m.at("to_state").is_some_and(|s| s.is("not-running")));
                    if !told {
                        let id = cat![&a, "/", f.get(..f.len().saturating_sub(5)).unwrap_or_default()];
                        unannounced.entry(a.clone()).or_default().push(id);
                    }
                    if oldest == 0.0 || mt < oldest {
                        oldest = mt;
                    }
                }
            }
        }
        Err(e) => {
            let c = e.code.as_deref().unwrap_or("?");
            if c != "ENOENT" {
                inbox_bad.push((text::j(".comm/inbox"), text::j(c)));
            } else if link_to_nothing(&ibx) {
                inbox_bad.push((text::j(".comm/inbox"), text::j("a link to nothing")));
            }
        }
    }
    let last: Option<Value> = read_doc_text(&under(p, &[".comm", "log.jsonl"]))
        .ok()
        .and_then(|t| {
            let t = text::trim(&t);
            let line = lines(&t).last().unwrap_or_default().to_vec();
            crate::json::parse(text::lossy(&line).as_bytes())
        })
        .and_then(|v| v.at("delivered").cloned())
        .filter(Value::truthy);

    // two sessions on one inbox, mail nothing can deliver: asked of the bus, never re-derived
    let (mut shared, mut stranded, mut stranded_names, mut unaddressable, mut live_names) = (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let mut bus_answered = false;
    let who_script = under(p, &[".comm", "bin", "comm.mjs"]);
    let who = run::run(run::tool(&who_script, &[&text::j("who"), &text::j("--json")], Some(p)), run::limit(5000));
    if let Some(agents) = who_of(&who) {
        bus_answered = true;
        for (n, v) in &agents {
            if pids(v) > 0.0 {
                live_names.push(n.clone());
            }
        }
        for (dir, n) in &per_dir {
            if *n > 0 && !agents.iter().any(|(a, _)| a == dir) {
                unaddressable.push(cat![dir, " (", *n, ")"]);
            }
        }
        for (n, v) in &agents {
            if pids(v) > 1.0 {
                shared.push(cat![n, " (", length(v.at("pids")), ")"]);
            }
        }
        for (n, v) in &agents {
            let waiting = v.at("pending").and_then(Value::number).is_some_and(|x| x > 0.0);
            if waiting && !(pids(v) != 0.0 && !pids(v).is_nan()) {
                stranded.push(cat![n, " (", tpl(v.at("pending")), ")"]);
                stranded_names.push(n.clone());
            }
        }
    }
    let who_silent = !bus_answered && pending == 0;
    let who_why = if who.timed_out() {
        text::j("did not answer in 5 s")
    } else {
        cat!["gave no answer (exit ", who.status.map_or_else(|| text::j("none"), |s| cat![s]), ")"]
    };

    let mut claims: Vec<Claim> = Vec::new();
    let mut claim_dir_bad = false;
    let mut claim_files = 0usize;
    match files::list(&under(p, &[".comm", "claims"])) {
        Ok(l) => claim_files = l.iter().filter(|f| text::ends_with(f, ".json")).count(),
        Err(e) => claim_dir_bad = e.code.as_deref() != Some("ENOENT"),
    }
    if claim_files > 0 {
        let script = under(&sh.root, &["bin", "claim.mjs"]);
        let cl = run::run(run::tool(&script, &[&text::j("list"), &text::j("--json"), &text::j("--root"), p], None), run::limit(5000));
        match claims_of(&cl)? {
            Some(list) => claims = list.into_iter().map(Claim).collect(),
            None => claim_dir_bad = true,
        }
    }

    let asleep: Option<&Value> = crate::js::has_own(Some(&sh.dormant), name).then(|| crate::js::prop(Some(&sh.dormant), name)).flatten();
    let named_here = key(&sh.named, &label);
    let named_claim = |c: &Claim| if c.is("gone") { named_here.and_then(|n| key(n, &c.id())).filter(|v| v.truthy()) } else { None };
    let claims_bad = claim_dir_bad || claims.iter().any(|c| !c.is("held") && (asleep.is_none() || !c.is("gone")) && named_claim(c).is_none());
    // the tripwire: a dormant field with a live session, or a start after the decision, is awake
    let mut woke: Option<(f64, Js)> = None;
    if let Some(asleep) = asleep {
        woke = woke_at(p, date(asleep.at("since")));
    }
    let awake = asleep.is_some() && (!live_names.is_empty() || woke.is_some());
    // the untold letters of agents that are not running, split by whether a close has named them
    let field_named = named_here;
    let untold: Vec<Js> = stranded_names.iter().flat_map(|n: &Js| unannounced.get(n).cloned().unwrap_or_default()).collect();
    let is_named = |id: &Js| field_named.and_then(|n| key(n, id)).is_some_and(Value::truthy);
    let new_untold: Vec<Js> = if asleep.is_some() { Vec::new() } else { untold.iter().filter(|id| !is_named(id)).cloned().collect() };
    let named_untold: Vec<Js> = untold.iter().filter(|id| is_named(id)).cloned().collect();
    let first_named = named_untold.first().and_then(|id| field_named.and_then(|n| key(n, id)));
    let mut per_agent: Vec<(Js, u64)> = Vec::new();
    for id in &new_untold {
        let a = id.iter().position(|&c| c == u16::from(b'/')).map_or_else(|| id.clone(), |i| id.get(..i).unwrap_or_default().to_vec());
        match per_agent.iter_mut().find(|(n, _)| *n == a) {
            Some((_, k)) => *k += 1,
            None => per_agent.push((a, 1)),
        }
    }
    let unannounced_stranded: Vec<Js> = per_agent.iter().map(|(n, k)| cat![*k, " for ", n]).collect();
    let watch = watch_look::watch_said(p, false);

    let mut bits: Vec<Js> = Vec::new();
    bits.push(if unanswered {
        cat!["`install --check` did not answer in ", CHECK_MS / 1000, " s - hook drift NOT known (a file it reads may not be a regular file)"]
    } else if drift {
        let mut parts = Vec::new();
        if !drifted.is_empty() {
            let also: Vec<Js> = if bus_stale == Some(true) && !no_bus { stale.iter().map(|f| cat![".comm/bin/", f]).collect() } else { Vec::new() };
            parts.push(drift_said(&sh.root, &drifted, p, &also));
        }
        if !away.is_empty() {
            parts.push(nested_said(&away));
        }
        if parts.is_empty() {
            cat!["install --check refused (exit ", chk.status.map_or_else(|| text::j("null"), |s| cat![s]), ")"]
        } else {
            join_all(&parts, " - ")
        }
    } else {
        text::j("hooks in sync")
    });
    if let Some(first) = config_wrong.first() {
        let more = if config_wrong.len() > 1 { cat![" (and ", config_wrong.len() - 1, " more: `node .comm/bin/config.mjs` there)"] } else { Js::new() };
        bits.push(cat!["⚠ ", first, more]);
    }
    if let Some(w) = watch {
        bits.push(if text::starts_with(&w.text, "◦") { w.text } else { cat!["◦ watch: ", w.text] });
    }
    bits.push(bus_said);
    let oldest_age = || age(crate::time::now_ms() - oldest);
    let stranded_said = join_all(&stranded, ", ");
    bits.push(if pending == 0 {
        text::j("0 pending")
    } else if !unaddressable.is_empty() {
        cat!["⚠ ", join_all(&unaddressable, ", "), " has mail and IS ON NO ROSTER - nothing will ever deliver it: the bus does not know the name (oldest ", oldest_age(), ")"]
    } else if !stranded.is_empty() && !unannounced_stranded.is_empty() {
        let more = if named_untold.is_empty() { Js::new() } else { cat![" - ", named_untold.len(), " more already named at a close"] };
        cat![
            "⚠ ",
            stranded_said,
            " has mail and is NOT RUNNING, and ",
            join_all(&unannounced_stranded, ", "),
            " was sent while it ran or before sends were stamped - nobody was told it would wait for a relaunch (oldest ",
            oldest_age(),
            ")",
            more
        ]
    } else if !stranded.is_empty() && !named_untold.is_empty() && asleep.is_none() {
        let which = if named_untold.len() == 1 { text::j("that letter") } else { cat!["those ", named_untold.len(), " letters"] };
        let at = said_or_empty(first_named.and_then(|v| v.at("at")), 10);
        let why = said_or_empty(first_named.and_then(|v| v.at("why")), 80);
        cat!["◦ ", stranded_said, " has mail and is not running - its sender was not told, and a close NAMED ", which, " (", at, ": \"", why, "\"); only a newly stranded letter gates (oldest ", oldest_age(), ")"]
    } else if !stranded.is_empty() {
        cat!["◦ ", stranded_said, " has mail and is not running - its sender was told so at send; it lands at the relaunch (oldest ", oldest_age(), ")"]
    } else if bus_answered {
        cat![pending, " pending, in flight to a running agent (oldest ", oldest_age(), ")"]
    } else {
        cat![pending, " pending (oldest ", oldest_age(), ") - the bus could not be asked who is running"]
    });
    if !inbox_bad.is_empty() {
        let shown: Vec<Js> = inbox_bad.iter().take(3).map(|(n, c)| cat![n, ": ", c]).collect();
        let more = if inbox_bad.len() > 3 { cat![", and ", inbox_bad.len() - 3, " more"] } else { Js::new() };
        bits.push(cat!["⚠ ", inbox_bad.len(), " inbox", if inbox_bad.len() > 1 { "es" } else { "" }, " could not be read (", join_all(&shown, ", "), more, ") - mail waiting there is NOT counted above"]);
    }
    if who_silent {
        bits.push(cat!["⚠ `comm who` ", who_why, " - which agents are running, and whether two share an inbox, is NOT known"]);
    }
    bits.push(match &last {
        Some(at) => cat!["last delivery ", age(crate::time::now_ms() - date(Some(at))), " ago"],
        None => text::j("no delivery logged"),
    });
    if !shared.is_empty() {
        bits.push(cat!["⚠ ONE INBOX, TWO SESSIONS: ", join_all(&shared, ", "), " - mail goes to whichever ends a turn first, the others never see it, and the sender is told it was delivered"]);
    }
    if claim_dir_bad {
        bits.push(cat!["⚠ ", claim_files, " resource claim(s) are here and could not be read"]);
    }
    for c in claims.iter().filter(|c| !c.is("held") && crate::json::truthy(c.0.at("note"))) {
        let named = named_claim(c);
        let dim = (asleep.is_some() && c.is("gone")) || named.is_some();
        let mut says = cat![if dim { "◦" } else { "⚠" }, " CLAIM ", c.resource(), ": ", tpl(c.0.at("note"))];
        if let Some(n) = named {
            says = cat![says, " - a close NAMED it (", said_or_empty(n.at("at"), 10), ": \"", said_or_empty(n.at("why"), 80), "\"); a new claim gates"];
        }
        bits.push(says);
    }
    if let Some(a) = asleep {
        let since = a.at("since").filter(|v| v.truthy()).map_or_else(Js::new, |s| cat![", ", tpl(Some(s))]);
        bits.push(cat!["◦ DORMANT (", tpl(a.at("by")), since, "): ", cut(&tpl(a.at("why")), 160), " - only its tool's state gates"]);
    }
    if awake {
        let mut said = cat!["⚠ BUT IT IS AWAKE: "];
        if !live_names.is_empty() {
            said = cat![said, join_all(&live_names, ", "), " running"];
        }
        if let Some((at, agent)) = &woke {
            if !live_names.is_empty() {
                said = cat![said, ", "];
            }
            said = cat![said, "'", agent, "' started ", iso_head(*at, 16), "Z, after the decision"];
        }
        bits.push(cat![said, " - ask the owner, and edit FIELDS.json"]);
    }
    if let Some(bad) = &sh.dormant_bad {
        bits.push(cat!["⚠ FIELDS.json could not be read (", cut(bad, 80), ") - no field is treated as dormant"]);
    }
    let held: Vec<Js> = claims.iter().filter(|c| c.is("held")).map(|c| joined(c.0.at("resource"))).collect();
    if !held.is_empty() {
        bits.push(cat![held.len(), " resource(s) claimed: ", join_all(&held, ", ")]);
    }

    // pending alone no longer reddens: what does is mail nothing can deliver, or a bus that could not be asked
    let mail_stuck = pending > 0 && (!unaddressable.is_empty() || !bus_answered || !unannounced_stranded.is_empty());
    let mut causes: Vec<Js> = Vec::new();
    if unanswered {
        causes.push(text::j("check-unanswered"));
    }
    if drift && (!drifted.is_empty() || away.is_empty()) {
        causes.push(cat!["drift:", if drifted.is_empty() { text::j("refused") } else { about(&drifted) }]);
    }
    if !away.is_empty() {
        causes.push(cat!["nested:", about(&folders(&away))]);
    }
    causes.extend(bus_causes);
    if pending > 0 && !unaddressable.is_empty() {
        causes.push(cat!["unaddressable:", about(&unaddressable)]);
    }
    if pending > 0 && !bus_answered {
        causes.push(text::j("bus-unasked"));
    }
    if who_silent {
        causes.push(text::j("who-unanswered"));
    }
    if !inbox_bad.is_empty() {
        causes.push(cat!["inbox-unreadable:", about(&inbox_bad.iter().map(|(n, _)| n.clone()).collect::<Vec<_>>())]);
    }
    if !unannounced_stranded.is_empty() {
        causes.push(cat!["stranded-untold:", about(&new_untold)]);
    }
    if !shared.is_empty() {
        causes.push(cat!["shared-inbox:", about(&shared)]);
    }
    if claims_bad {
        let what = if claim_dir_bad {
            text::j("unreadable")
        } else {
            about(&claims.iter().filter(|c| !c.is("held") && named_claim(c).is_none()).map(|c| cat![c.resource(), "=", tpl(c.state())]).collect::<Vec<_>>())
        };
        causes.push(cat!["claim:", what]);
    }
    if sh.dormant_bad.is_some() {
        causes.push(text::j("fields-unreadable"));
    }
    if awake {
        causes.push(text::j("dormant-awake"));
    }
    if !config_wrong.is_empty() {
        causes.push(text::j("config-fault"));
    }
    let level = if drift || stale_level {
        RED
    } else if unanswered || mail_stuck || who_silent || !inbox_bad.is_empty() || claims_bad || !shared.is_empty() || sh.dormant_bad.is_some() || awake || !config_wrong.is_empty() {
        WARN
    } else {
        OK
    };
    let mut row = Row::new(&label, level, join_all(&bits, " - "), causes);
    row.letters = Some((bus_answered && asleep.is_none()).then(|| {
        let mut out = untold.clone();
        out.extend(claims.iter().filter(|c| c.is("gone")).map(Claim::id));
        out
    }));
    Ok(row)
}

/// `String(v || "").slice(0, n)`
fn said_or_empty(v: Option<&Value>, n: usize) -> Js {
    v.filter(|v| v.truthy()).map_or_else(Js::new, |v| cut(&tpl(Some(v)), n))
}

/// The latest start recorded after `since` in the handoff logs: (when, who). One that throws ends the reading.
fn woke_at(p: &[u16], since: f64) -> Option<(f64, Js)> {
    let dir = under(p, &[".comm", "handoff"]);
    let mut woke: Option<(f64, Js)> = None;
    let marker = text::j("\"event\":\"start\"");
    for f in files::list(&dir).unwrap_or_default().iter().filter(|f| text::ends_with(f, ".log")) {
        let Ok(t) = read_doc_text(&join(&dir, f)) else { break };
        for l in lines(&t) {
            if !has(l, &marker) {
                continue;
            }
            let Some(r) = crate::json::parse(text::lossy(l).as_bytes()) else { continue };
            if matches!(r, Value::Null) {
                return woke;
            }
            let at = date(r.at("at"));
            if since.is_finite() && at > since && woke.as_ref().is_none_or(|w| at > w.0) {
                woke = Some((at, tpl(r.at("agent"))));
            }
        }
    }
    woke
}
