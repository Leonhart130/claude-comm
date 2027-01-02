//! Past its project's context threshold, an agent is told to hand over (bin/relay-due.mjs): after a tool call as advice, at
//! its turn's end by a hold until it has armed its relay. Each once per 25 k.

use crate::config;
use crate::host::{self, Field, Host};
use crate::json::{self, Obj, Value};
use crate::js::{self, number};
use crate::registry::{self, num, object, said, yes};
use crate::text::{self, Js};
use crate::{files, paths, time, Fail, Out};

pub const STEP: f64 = 25_000.0;
const ARMED_FRESH_MS: f64 = 5.0 * 60_000.0;
/// How much of a transcript's tail is read first.
pub const TAIL: f64 = (1u32 << 20) as f64;

/// The threshold a config's "relay" gives `agent`: its own "at", else "*"'s. None: none, 0, or no number.
fn at_of(relay: Option<&Value>, agent: &[u16]) -> Option<f64> {
    let relay = relay.filter(|r| r.truthy());
    let own = js::prop(relay, agent);
    let all = js::prop(relay, &text::j("*"));
    let at = match own {
        Some(Value::Obj(o)) if o.at("at").is_some() => o.at("at"),
        // `"at" in []` is true, and a list's `at` is no number
        Some(Value::Arr(_)) => None,
        _ => all.and_then(|a| a.at("at")),
    };
    js::finite(at).filter(|&at| at > 0.0)
}

/// This agent's threshold. None for an agent on another program, or whose "program" nobody can read.
pub fn threshold_of(cfg: Option<&Value>, agent: &[u16]) -> Option<f64> {
    if registry::program_for(cfg, agent) != Some(host::DEFAULT_PROGRAM) {
        return None;
    }
    at_of(cfg.and_then(|c| c.at("relay")), agent)
}

/// Is a relay armed for THIS session, and not finished?
pub fn armed_for(record: Option<&Value>, transcript: &[u16], now: f64) -> Result<bool, Fail> {
    let Some(r) = record.filter(|r| r.truthy()) else { return Ok(false) };
    if r.at("transcript").and_then(Value::str).is_none_or(|t| t != transcript) || !matches!(r.at("relayed"), Some(Value::Null)) || json::truthy(r.at("ended_at")) {
        return Ok(false);
    }
    let pid = r.at("relay_pid").filter(|p| p.truthy());
    let alive = pid.and_then(|p| json::string_of(Some(p))).is_some_and(|pid| {
        files::read_text(&cat!["/proc/", pid, "/cmdline"]).is_ok_and(|line| js::includes(&line, &text::j("relay.mjs")))
    });
    if alive {
        return Ok(true);
    }
    Ok(time::date_parse(&js::shown(r.at("armed_at"))?).is_some_and(|armed| now - armed < ARMED_FRESH_MS))
}

/// Who the stub of this folder speaks for; None: nobody, or the bus did not say. Err where the Node function throws.
pub fn agent_of(root: &[u16], cfg: Option<&Value>, agent_root: &[u16]) -> Result<Option<Js>, Fail> {
    let agents = cfg.and_then(|c| c.at("agents"));
    let mut here = Vec::new();
    for a in js::entries(agents) {
        let Some(folder) = a.text else { return Err(Fail::said("The \"paths[1]\" argument must be of type string")) };
        if config::resolve(&[root, &folder])? == agent_root {
            here.push(a.key);
        }
    }
    let declared = std::env::var_os(crate::names::AGENT_VAR).map(|v| files::name(&v)).unwrap_or_default();
    let declared = text::trim(&declared);
    if declared.is_empty() && here.len() == 1 {
        return Ok(here.pop());
    }
    if !declared.is_empty() && js::has_own(agents, &declared) {
        let mut d = config::resolve(&[agent_root])?;
        while !files::exists(&config::comm_path(&d, &["config.json"])) && paths::dirname(&d) != d {
            d = paths::dirname(&d);
        }
        if d == config::resolve(&[root])? {
            return Ok(Some(declared));
        }
    }
    Ok(bus_says(agent_root))
}

/// `comm whoami --agent-root <dir>`, run in that folder: its answer, trimmed.
pub fn bus_says(agent_root: &[u16]) -> Option<Js> {
    // a folder that cannot be entered starts no process
    if !files::stat(agent_root).is_ok_and(|m| m.is_dir()) {
        return None;
    }
    let root = config::find_root(agent_root)?;
    let cfg = config::load(&root).ok()?;
    let name = config::whoami(&root, &cfg, agent_root, config::declared_agent().as_deref())?;
    Some(text::trim(&text::j(&text::lossy(&name)))).filter(|n| !n.is_empty())
}

/// What both hooks add when the agent's handoff is declared.
fn handoff_line(cfg: Option<&Value>, agent: &[u16], relay_bin: &[u16]) -> Js {
    let entry = js::prop(cfg.and_then(|c| c.at("relay")), agent).filter(|c| c.truthy());
    let Some(d) = entry.and_then(|c| c.at("handoff")).filter(|d| d.truthy()) else { return Js::new() };
    let Some(file) = d.at("file").and_then(Value::str).map(|f| text::trim(f)).filter(|f| !f.is_empty()) else { return Js::new() };
    let how = d.at("how").and_then(Value::str).filter(|h| !h.contains(&10) && !h.contains(&13)).map(|h| text::trim(h));
    let how = how.filter(|h| !h.is_empty()).map_or_else(Js::new, |h| cat![" - how: ", text::head(&h, 200)]);
    let guard = paths::join(&[&paths::dirname(relay_bin), &text::j("relay-guard.mjs")]);
    cat![" Your handoff, as your project declares it: ", file, how, "; node ", guard, " says what is still missing."]
}

/// Past the threshold and not armed: what both hooks then have in hand.
struct Reading {
    t: Js,
    at: f64,
    ctx: Value,
    step: f64,
    dir: Js,
    due_file: Js,
    told: Option<Value>,
}

fn k(n: f64) -> Js {
    cat![text::round(n / 1000.0), " k"]
}

/// What every hook is asked with.
pub struct Ask<'a> {
    pub host: &'a dyn Host,
    pub root: &'a [u16],
    pub cfg: Option<&'a Value>,
    pub agent: &'a [u16],
    pub payload: Option<&'a Value>,
    pub relay_bin: &'a [u16],
    /// false: nothing is written
    pub mark: bool,
    pub now: f64,
}

impl Ask<'_> {
    fn field(&self, field: Field) -> Option<&Value> {
        self.payload.and_then(|p| p.at(self.host.field(field)))
    }

    /// The shared reading of both hooks: Ok(Err(why)) when there is nothing to say.
    fn reading(&self) -> Result<Result<Reading, Js>, Fail> {
        let (cfg, agent) = (self.cfg, self.agent);
        let Some(at) = threshold_of(cfg, agent) else {
            // the program is the reason only where there is an "at" it sets aside
            let program = match at_of(cfg.and_then(|c| c.at("relay")), agent) {
                Some(_) => registry::program_for(cfg, agent),
                None => Some(host::DEFAULT_PROGRAM),
            };
            return Ok(Err(match program {
                Some(host::DEFAULT_PROGRAM) => cat!["no \"at\" for '", agent, "' (nor \"*\") in .comm/config.json \"relay\""],
                Some(other) => cat!["'", agent, "' runs on ", other, " (\"program\" in .comm/config.json), which is not supported yet, so its relay \"at\" is not read"],
                None => cat!["'", agent, "' has a \"program\" in .comm/config.json that cannot be read, so its relay \"at\" is not read (node .comm/bin/config.mjs says why)"],
            }));
        };
        let Some(t) = self.field(Field::Transcript).and_then(Value::str).filter(|t| !t.is_empty()) else { return Ok(Err(text::j("the hook gave no transcript"))) };
        let Some(ctx) = self.host.context(t, TAIL) else { return Ok(Err(text::j("no call of the model with usage in the transcript's tail"))) };
        let filled = number(Some(&ctx));
        if filled < at {
            return Ok(Err(cat!["context ", k(filled), ", under ", k(at)]));
        }
        let dir = paths::join(&[self.root, &text::j(".comm"), &text::j("relay")]);
        let record = registry::read_json(&paths::join(&[&dir, &cat![agent, ".json"]]));
        if armed_for(record.as_ref(), t, self.now)? {
            let armed = js::shown(record.as_ref().and_then(|r| r.at("armed_at")))?;
            return Ok(Err(cat!["a relay is armed for this session (at ", armed, ") and not finished"]));
        }
        let due_file = paths::join(&[&dir, &cat![agent, ".due.json"]]);
        let told = registry::read_json(&due_file).filter(Value::truthy).filter(|d| d.at("transcript").and_then(Value::str) == Some(t));
        let step = at + ((filled - at) / STEP).floor() * STEP; // no panic: STEP is a number written above, not zero
        Ok(Ok(Reading { t: t.clone(), at, ctx, step, dir, due_file, told }))
    }
}

/// Writes this step under `key`, keeping the other hook's; true only if it reads back.
fn mark_step(r: Reading, key: &str, now: f64) -> bool {
    let stamp = time::to_iso(now);
    let mut record: Obj = r.told.map_or_else(Obj::new, json::spread);
    record.put_str("transcript", &r.t);
    record.put(key, num(r.step));
    record.put("context", r.ctx);
    record.put_str("at", &stamp);
    let written = files::mkdirs(&r.dir).and_then(|()| files::write(&r.due_file, &cat![js::stringify(&Value::Obj(record), 0)?, "\n"]));
    written.is_ok() && registry::read_json(&r.due_file).is_some_and(|v| v.at("at").and_then(Value::str) == Some(&stamp))
}

fn held(why: Js) -> Value {
    object(vec![("hold", yes(false)), ("why", said(why))])
}

fn quiet(why: Js) -> Value {
    object(vec![("say", yes(false)), ("why", said(why))])
}

/// What a Stop should do: `{hold: true, reason}` or `{hold: false, why}`.
pub fn due(ask: &Ask) -> Result<Value, Fail> {
    if json::truthy(ask.field(Field::Continuing)) {
        return Ok(held(text::j("a Stop hook already resumed this turn: never held twice")));
    }
    let r = match ask.reading()? {
        Ok(r) => r,
        Err(why) => return Ok(held(why)),
    };
    if let Some(told) = &r.told {
        let step = told.at("step");
        if js::number_or_thrown(step)? >= r.step {
            return Ok(held(cat!["already held at ", k(number(step)), " for this session; next at ", k(r.step + STEP)]));
        }
    }
    let (filled, at) = (number(Some(&r.ctx)), r.at);
    if ask.mark && !mark_step(r, "step", ask.now) {
        return Ok(held(text::j("the step told could not be written")));
    }
    let reason = cat![
        "[", bus_name!(), "] RELAY DUE. This is from the BUS, not your owner. This session's context is ", k(filled), ", past '", ask.agent, "''s relay threshold (",
        k(at), ", .comm/config.json \"relay\"). Finish or park what is in hand, write your handoff, then arm the relay as the LAST act of this turn: node ", ask.relay_bin,
        " (your first prompt and guard come from .comm/config.json; --dry-run checks them without arming).", handoff_line(ask.cfg, ask.agent, ask.relay_bin),
        " Said once per ", STEP / 1000.0, " k; silent while a relay is armed for this session.",
    ];
    Ok(object(vec![("hold", yes(true)), ("reason", said(reason))]))
}

/// After a tool call, past the threshold: advice, never a block. `{say: true, text}` or `{say: false, why}`.
pub fn notice(ask: &Ask) -> Result<Value, Fail> {
    let r = match ask.reading()? {
        Ok(r) => r,
        Err(why) => return Ok(quiet(why)),
    };
    if let Some(told) = &r.told {
        let or_0 = |key: &str| if json::truthy(told.at(key)) { js::number_or_thrown(told.at(key)) } else { Ok(0.0) };
        let (step, notice) = (or_0("step")?, or_0("notice")?);
        // `Math.max` of a NaN is NaN
        let most = if step.is_nan() || notice.is_nan() { f64::NAN } else { step.max(notice) };
        if most >= r.step {
            return Ok(quiet(cat!["already said at ", k(most), " for this session"]));
        }
    }
    let (filled, at) = (number(Some(&r.ctx)), r.at);
    if ask.mark && !mark_step(r, "notice", ask.now) {
        return Ok(quiet(text::j("the step told could not be written")));
    }
    let advice = cat![
        "[", bus_name!(), "] RELAY SOON. This is from the BUS, not your owner. This session's context is ", k(filled), ", past '", ask.agent, "''s relay threshold (",
        k(at), "). Finish or park the task in hand - start no other - then write your handoff and arm the relay as the LAST act of this turn: node ", ask.relay_bin, ".",
        handoff_line(ask.cfg, ask.agent, ask.relay_bin), " Until it is armed, this turn's end will be held. Said once per ", STEP / 1000.0, " k.",
    ];
    Ok(object(vec![("say", yes(true)), ("text", said(advice))]))
}

const HELP: &str = "node .comm/bin/relay-due.mjs <agent> <transcript.jsonl>    what each hook would say now, and why (it writes nothing)";

/// `toolbox relay-due <agent> <transcript.jsonl>`: what each hook would say now.
pub fn run(args: &[Js], out: &mut Out) -> i32 {
    if args.iter().any(|a| text::eq(a, "--help")) {
        out.line(&text::j(HELP));
        return 0;
    }
    let die = |out: &mut Out, why: &[u16]| {
        out.error(&cat!["relay-due: ", why]);
        2
    };
    let (Some(agent), Some(transcript)) = (args.first().filter(|a| !a.is_empty()), args.get(1).filter(|a| !a.is_empty())) else {
        return die(out, &text::j("usage: relay-due.mjs <agent> <transcript.jsonl>"));
    };
    let Some(cwd) = config::cwd() else {
        out.error(&text::j(config::GONE));
        return 1;
    };
    let Some(root) = config::find_root(&cwd) else { return die(out, &text::j("no .comm/config.json at or above this folder")) };
    let cfg = match config::load(&root) {
        Ok(cfg) => cfg,
        Err(e) => return die(out, &e.msg),
    };
    let beside = std::env::var_os("TOOLBOX_BIN").filter(|v| !v.is_empty()).map_or_else(|| config::comm_path(&root, &["bin"]), |v| files::name(&v));
    let relay_bin = paths::join(&[&beside, &text::j("relay.mjs")]);
    let host = host::first();
    let mut payload = Obj::new();
    payload.put_str(host.field(Field::Transcript), transcript);
    let payload = Value::Obj(payload);
    let ask = Ask { host, root: &root, cfg: Some(cfg.value()), agent, payload: Some(&payload), relay_bin: &relay_bin, mark: false, now: time::now_ms() };
    let answered = due(&ask).and_then(|r| notice(&ask).map(|n| (r, n)));
    let (r, n) = match answered {
        Ok(both) => both,
        // Node dies with its stack
        Err(e) => {
            out.error(&js::uncaught(&e.msg));
            return 1;
        }
    };
    let word = |v: &Value, key: &str| v.at(key).and_then(Value::str).cloned().unwrap_or_default();
    let end = if json::truthy(r.at("hold")) { cat!["would HOLD it:\n  ", word(&r, "reason")] } else { cat!["would not hold: ", word(&r, "why")] };
    let after = if json::truthy(n.at("say")) { cat!["would SAY:\n  ", word(&n, "text")] } else { cat!["would say nothing: ", word(&n, "why")] };
    out.line(&cat!["at the turn's end: ", end, "\nafter a tool call: ", after]);
    0
}

// ── install (P7b) ───────────────────────────────────────────────────────────────────────────────────────────────────
/// The "at" of an agent whose "program" nobody can read: a typo there narrows nothing of what the installer writes.
pub fn at_only(relay: Option<&Value>, agent: &[u16]) -> Option<f64> {
    at_of(relay, agent)
}
