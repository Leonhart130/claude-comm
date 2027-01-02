//! The agents of the project as the one watch of `me` sees them (bin/watch.mjs `agentCauses`): stopped on a dialog;
//! unreadable or not running for 3 min with a request open. An idle agent, or one in `shell`, is not judged.

use super::sources::{self, flat, minutes, mtime, safe};
use super::{Cause, Ledger, Pace, State, Unseen};
use crate::config::{self, Config};
use crate::json::{self, Value};
use crate::text::{self, Js};
use crate::{files, paths, time, Fail};
use std::io::{Read, Seek, SeekFrom};

/// An agent seen unreadable or not running this long, with a request open, is a cause.
const UNSEEN_MS: f64 = 3.0 * 60_000.0;
/// An agent with no `start` row at all: its NOT RUNNING is said again after this long.
const UNRECORDED_MS: f64 = 12.0 * 3_600_000.0;

/// One session of an agent, as `who --json` gives it.
#[derive(Debug, Clone)]
pub struct Turn {
    pub busy: bool,
    /// `state` or else the dialog, or else the host's word; None for a record that is no good
    pub status: Option<Js>,
    pub since: Option<f64>,
    /// why it could not be read, when it is neither busy nor idle
    pub why: Option<Js>,
}

impl Turn {
    pub fn of(t: &Value) -> Turn {
        let state = t.at("state").and_then(Value::str).filter(|s| text::eq(s, "busy") || text::eq(s, "idle"));
        let busy = state.is_some_and(|s| text::eq(s, "busy"));
        let status = state.cloned().or_else(|| {
            if t.at("waiting").is_some_and(Value::truthy) {
                Some(text::j("waiting"))
            } else {
                t.at("status").and_then(Value::str).cloned()
            }
        });
        let since = match t.at("at") {
            Some(Value::Num(n)) if n.is_finite() && *n != 0.0 => Some(*n),
            _ => None,
        };
        let why = state.is_none().then(|| t.at("why").and_then(Value::str).cloned().unwrap_or_else(|| text::j("its turn could not be read")));
        Turn { busy, status, since, why }
    }

    fn known(&self) -> bool {
        self.status.as_ref().is_some_and(|s| self.why.is_none() || text::eq(s, "waiting") || text::eq(s, "shell"))
    }
}

enum Class {
    Off,
    Busy,
    Quiet,
    Unreadable(Js),
    Dialog(Option<f64>),
}

fn classify(turns: &[Turn]) -> Class {
    if turns.is_empty() {
        return Class::Off;
    }
    if turns.iter().any(|t| t.busy) {
        return Class::Busy;
    }
    if let Some(odd) = turns.iter().find(|t| !t.known()) {
        return Class::Unreadable(odd.why.clone().filter(|w| !w.is_empty()).unwrap_or_else(|| text::j("its runtime says nothing of its turn")));
    }
    let waiting: Vec<&Turn> = turns.iter().filter(|t| t.status.as_ref().is_some_and(|s| text::eq(s, "waiting"))).collect();
    if waiting.is_empty() {
        return Class::Quiet;
    }
    Class::Dialog(waiting.iter().filter_map(|t| t.since).reduce(f64::min))
}

struct Request {
    asker: Js,
    at: f64,
}

/// The open requests on `a`: a file of `.comm/asked/<a>/` whose asker is on the roster, with its time.
fn requests_on(root: &[u16], cfg: &Config, a: &[u16]) -> Result<Vec<Request>, Fail> {
    let dir = config::asked(root, a);
    let mut out = Vec::new();
    for e in sources::list_dir(&dir)? {
        if !e.is_file() || !cfg.has_agent(&e.name) {
            continue;
        }
        let p = paths::join(&[&dir, &e.name]);
        let mut at = files::read_text(&p).ok().and_then(|t| time::date_parse(&text::trim(&t)));
        if at.is_none() {
            match files::stat(&p) {
                Ok(m) => at = Some(mtime(&m)),
                Err(err) if err.code.as_deref() == Some("ENOENT") => continue,
                Err(err) => return Err(err),
            }
        }
        out.push(Request { asker: e.name, at: at.unwrap_or_default() });
    }
    Ok(out)
}

/// When `a` last started a session: the `at` of the last `start` row of .comm/handoff/<a>.log, in its last 16 KB.
fn last_start(root: &[u16], a: &[u16], now: f64) -> Option<f64> {
    let path = paths::join(&[root, &text::j(".comm"), &text::j("handoff"), &cat![a, ".log"]]);
    let mut f = std::fs::File::open(files::os(&path)).ok()?;
    let size = f.metadata().ok()?.len();
    let want = size.min(16_384);
    let mut bytes = Vec::new();
    f.seek(SeekFrom::Start(size - want)).ok()?;
    f.take(want).read_to_end(&mut bytes).ok()?;
    let rows = text::from_bytes(&bytes);
    rows.split(|&c| c == 10).rev().find_map(|line| {
        // an empty line, and the cut first one, are no JSON
        let r = json::parse(text::lossy(line).as_bytes())?;
        let at = time::date_parse(&json::string_of(r.at("at"))?)?;
        (r.at("event").is_some_and(|e| e.is("start")) && at <= now).then_some(at)
    })
}

/// What the pass knows of who is running.
pub struct Who {
    /// agent to its sessions' turns, in the order the answer lists them
    pub agents: Vec<(Js, Vec<Turn>)>,
}

/// "a, b": who asked, once each, sorted as JavaScript sorts texts.
fn askers(rq: &[Request]) -> Js {
    let mut names: Vec<&Js> = rq.iter().map(|r| &r.asker).collect();
    names.sort();
    names.dedup();
    let names: Vec<Js> = names.into_iter().map(|n| safe(n)).collect();
    text::join(&names, ", ")
}

pub struct Seen<'a> {
    pub root: &'a [u16],
    pub cfg: &'a Config,
    pub me: &'a [u16],
    pub leave: Option<&'a Value>,
    pub stuck_ms: f64,
    pub now: f64,
}

/// The causes of the agents; `still` is given the keys of what is true but not a cause yet.
pub fn agents(s: &Seen, who: &Who, st: &mut State, ledger: &mut Ledger, still: &mut Vec<Js>) -> Result<Vec<Cause>, Fail> {
    let mut out = Vec::new();
    let mut next: Vec<(Js, Unseen)> = Vec::new();
    let teams_faults = crate::rules::team_faults(s.cfg).map_err(Fail::new)?;
    let mine: Vec<&Js> = match config::teams(s.cfg).filter(|_| teams_faults.is_empty()).and_then(|t| t.get(s.me)) {
        Some(Value::Arr(a)) => a.0.iter().filter_map(Value::str).collect(),
        _ => Vec::new(),
    };
    let is_leader = s.cfg.is_leader(Some(s.me));
    let today = super::ymd(s.now);
    for (a, turns) in &who.agents {
        let left = s.leave.and_then(|l| l.obj()).and_then(|l| l.get(a)).is_some_and(|d| d.str().is_some_and(|d| today < *d));
        if a == s.me || left {
            continue;
        }
        let source = cat!["asked ", a];
        let mut got = ledger.item("who", &source, |_| {
            let class = classify(turns);
            let norun = cat!["norun|", a, "|"];
            // seen running: what was said of its death is over, a second death is said again
            if !matches!(class, Class::Off) {
                st.forget(|k, _| k.starts_with(&norun));
            }
            let mut rq = requests_on(s.root, s.cfg, a)?;
            if !is_leader {
                rq.retain(|r| r.asker == s.me);
            }
            let asked_by = askers(&rq);
            let oldest = rq.iter().map(|r| r.at).reduce(f64::min);
            let short = Some(safe(a));
            // `born`: a start after the first sighting means it ran in between: the count begins again
            let mut seen = |what: &str, born: Option<f64>| {
                let since = match st.unseen(a) {
                    // `born > u.since` of a null `born` is `0 > u.since` to JavaScript
                    Some(u) if text::eq(&u.what, what) && u.since <= s.now && !(born.unwrap_or(0.0) > u.since) => u.since,
                    _ => s.now,
                };
                next.push((a.clone(), Unseen { what: text::j(what), since }));
                since
            };
            Ok(match class {
                Class::Off => {
                    let Some(oldest) = oldest else { return Ok(Vec::new()) };
                    // once per request and per death: one key per open request
                    let born = last_start(s.root, a, s.now);
                    let keys: Vec<Js> = rq.iter().map(|r| cat![norun, r.at]).collect();
                    let since = seen("norun", born);
                    // a death no watch saw alive is a new one: what was said before its last start is over
                    st.forget(|k, e| k.starts_with(&norun) && born.map_or(s.now - e.at >= UNRECORDED_MS, |b| b > e.at));
                    still.extend(keys.iter().cloned());
                    if s.now - since < UNSEEN_MS {
                        return Ok(Vec::new());
                    }
                    let thing = cat!["'", safe(a), "' has been seen not running since ", super::hm(since), ", and a request from ", asked_by, " has been open since ", super::hm(oldest)];
                    vec![Cause { kind: "NOT RUNNING", pace: Pace::Never, key: Some(cat![norun, oldest]), keys: Some(keys), short, thing, ..Cause::default() }]
                }
                Class::Unreadable(why) => {
                    if rq.is_empty() {
                        return Ok(Vec::new());
                    }
                    let since = seen("turn", None);
                    if s.now - since < UNSEEN_MS {
                        return Ok(Vec::new());
                    }
                    let source = cat!["turn of '", safe(a), "'"];
                    let thing = cat!["turn of '", safe(a), "': it could not be read for ", minutes(s.now - since), " min, with a request open from ", asked_by, " (", flat(&why, 160), ")"];
                    vec![Cause {
                        kind: "UNREADABLE",
                        pace: Pace::Slow,
                        fault: Some((source, text::j("ETURN"))),
                        key: Some(cat!["fault|turn:", a, "|ETURN"]),
                        short: Some(cat!["turn of ", safe(a)]),
                        thing,
                        since: Some(since),
                        ..Cause::default()
                    }]
                }
                Class::Dialog(at) => {
                    if rq.is_empty() && !(is_leader || mine.contains(&a)) {
                        return Ok(Vec::new());
                    }
                    let since = match at {
                        Some(at) => at,
                        None => seen("dialog", None),
                    };
                    if s.now - since < s.stuck_ms {
                        return Ok(Vec::new());
                    }
                    let open = if rq.is_empty() { Js::new() } else { cat![", a request from ", asked_by, " is open"] };
                    let thing = cat!["'", safe(a), "' has waited on a dialog for ", minutes(s.now - since), " min: a person must answer it", open];
                    vec![Cause { kind: "DIALOG", pace: Pace::Slow, key: Some(cat!["dialog|", a, "|", since]), short, thing, since: Some(since), ..Cause::default() }]
                }
                Class::Busy | Class::Quiet => Vec::new(),
            })
        });
        out.append(&mut got);
    }
    st.set_unseen(next);
    Ok(out)
}
