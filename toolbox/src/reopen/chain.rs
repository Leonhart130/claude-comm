//! The timers that try again, and what keeps one chain per piece of mail: the units' names, arming them, listing them, and the
//! record of what the owner was told.

use super::*;

/// The chain's wait before its try i (from 0) never grows past this.
const STEP_MAX: f64 = 3_600_000.0;

/// `^([0-9a-f]{12}):(\d{1,3})$`: this run's place in a chain.
pub(super) fn attempt(v: &[u16]) -> Option<(Js, i64)> {
    let at = v.iter().position(|&c| c == u16::from(b':'))?;
    let (hash, n) = (v.get(..at)?, v.get(at + 1..)?);
    let hex = |c: &u16| u8::try_from(*c).is_ok_and(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    let digit = |c: &u16| u8::try_from(*c).is_ok_and(|b| b.is_ascii_digit());
    if hash.len() != 12 || !hash.iter().all(hex) || n.is_empty() || n.len() > 3 || !n.iter().all(digit) {
        return None;
    }
    Some((hash.to_vec(), text::lossy(n).parse().ok()?))
}

/// A name as a unit can hold it.
pub(super) fn part(s: &[u16]) -> Js {
    let kept = |c: u16| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'.' || b == b'-');
    s.iter().take(48).map(|&c| if kept(c) { c } else { u16::from(b'_') }).collect()
}

/// `^-[0-9a-z]{5}$`: what a second arm of a name adds.
pub(super) fn rearmed(rest: &[u16]) -> bool {
    let low = |c: &u16| u8::try_from(*c).is_ok_and(|b| b.is_ascii_digit() || b.is_ascii_lowercase());
    rest.len() == 6 && rest.first() == Some(&u16::from(b'-')) && rest.iter().skip(1).all(low)
}

/// A burst's key, as the chain counts it in its unit.
pub(super) fn key_hash(o: &Value) -> Js {
    let digest = sha1::sha1_hex(&text::lossy(&word(key_of(o))).into_bytes());
    text::j(digest.get(..12).unwrap_or_default())
}

/// What the launcher refused with: its complaint without the mark, else the fault, else its exit.
pub(super) fn clean(r: &Done) -> Js {
    let err = text::from_bytes(&r.stderr);
    let mark = text::j("✗ ");
    let err = err.strip_prefix(mark.as_slice()).unwrap_or(&err);
    let err = text::trim(err);
    if !err.is_empty() {
        return err.to_vec();
    }
    match (r.error, r.status) {
        (Some(code), _) => text::j(code),
        (None, Some(s)) => cat!["launch.mjs exit ", f64::from(s)],
        (None, None) => text::j("launch.mjs exit null"),
    }
}

/// `/window:? (\d+)/`, 0 counting as none.
pub(super) fn window_in(said: &[u16]) -> Option<f64> {
    let head = text::j("window");
    let digit = |c: &u16| u8::try_from(*c).is_ok_and(|b| b.is_ascii_digit());
    for i in 0..said.len() {
        let Some(rest) = said.get(i..).and_then(|s| s.strip_prefix(head.as_slice())) else { continue };
        let rest = rest.strip_prefix([u16::from(b':')].as_slice()).unwrap_or(rest);
        let Some(rest) = rest.strip_prefix([u16::from(b' ')].as_slice()) else { continue };
        let digits: Js = rest.iter().copied().take_while(digit).collect();
        if !digits.is_empty() {
            return text::lossy(&digits).parse::<f64>().ok().filter(|&n| n != 0.0);
        }
    }
    None
}

/// `n.toString(36)`, its last five.
fn last_of_36(mut n: u64) -> String {
    let mut out = Vec::new();
    for _ in 0..5 {
        out.push(char::from_digit((n % 36) as u32, 36).unwrap_or('0'));
        n /= 36; // no panic: by a number written here
        if n == 0 {
            break;
        }
    }
    out.iter().rev().collect()
}

pub(super) struct Armed {
    pub unit: Js,
    /// false: the name is live already
    pub armed: bool,
    /// the terminal's program was found for the unit's path
    pub program: bool,
}

pub(super) struct Chain {
    /// a retry of the burst that is live, "" for none
    pub unit: Js,
    /// its first try's, "" for none
    pub base: Js,
}

fn failed_why(tool: &str, r: &Done) -> Js {
    let err = text::from_bytes(&r.stderr);
    let err = text::trim(&err);
    let how = match (r.error, r.signal, r.status) {
        (Some(code), _, _) => text::j(code),
        (None, Some(signal), _) => cat!["ended by ", signal],
        (None, None, Some(s)) => cat!["exit ", f64::from(s)],
        (None, None, None) => text::j("exit null"),
    };
    let first = err.split(|&c| c == u16::from(b'\n')).next().unwrap_or_default();
    let tail = if err.is_empty() { Js::new() } else { cat![": ", first.get(..160).unwrap_or(first)] };
    cat![tool, " ", how, tail]
}

/// The folder of the `node` a unit's path must find first: the one on this PATH, its links resolved.
fn node_dir(path: &[Js]) -> Option<Js> {
    let found = path.iter().map(|d| paths::join(&[d, &text::j("node")])).find(|p| files::exists(p))?;
    let real = std::fs::canonicalize(files::os(&found)).ok()?;
    Some(paths::dirname(&files::name(real.as_os_str())))
}

impl Reopen<'_> {
    pub(super) fn step_ms(&self, i: i64) -> f64 {
        (self.times.retry.max(60_000.0) * 2f64.powi(i.clamp(0, 64) as i32)).min(STEP_MAX)
    }

    /// A chain's span from its first try: its six waits, and 5 min.
    pub(super) fn span_ms(&self) -> f64 {
        (0..RETRIES).fold(300_000.0, |s, i| s + self.step_ms(i))
    }

    /// What a retry n armed now promises.
    pub(super) fn plan_of(&self, n: i64) -> Js {
        let last = (n..RETRIES).fold(now(), |t, i| t + self.step_ms(i));
        cat![" A timer tries again at ", hhmm(now() + self.step_ms(n)), " (", n as f64 + 1.0, " of ", RETRIES as f64, "; the last about ", hhmm(last), ", then a later hook or a close looks)."]
    }

    /// Named by the oldest mail, not only the agent.
    pub(super) fn unit_of(&self, oldest: &Value) -> Js {
        let key: Js = word(key_of(oldest)).into_iter().filter(|&c| u8::try_from(c).is_ok_and(|b| b.is_ascii_alphanumeric())).collect();
        cat![self.unit_base, key.get(key.len().saturating_sub(6)..).unwrap_or_default()]
    }

    /// A `systemd --user` timer that runs this again. Err: why there is none.
    pub(super) fn arm(&self, ms: f64, oldest: &Value, again: bool, tag: Option<&[u16]>) -> Result<Armed, Js> {
        let mut unit = self.unit_of(oldest);
        if again || self.unit == unit {
            unit = cat![unit, "-", last_of_36(now() as u64).as_str()];
        }
        let around = std::env::var_os("PATH").map(|v| files::name(&v)).unwrap_or_default();
        let around: Vec<Js> = around.split(|&c| c == u16::from(b':')).filter(|p| !p.is_empty()).map(<[u16]>::to_vec).collect();
        let home = std::env::var_os("HOME").map(|v| files::name(&v)).unwrap_or_default();
        let program = terminal::program_dir(&around, &home);
        let mut all: Vec<Js> = Vec::new();
        for p in node_dir(&around).into_iter().chain(program.clone()).chain(around.iter().cloned()) {
            if !all.contains(&p) {
                all.push(p);
            }
        }
        let var = terminal::words().server_var;
        let ambient = std::env::var_os(var).map(|v| files::name(&v)).unwrap_or_default();
        let server = self.live_server(&ambient, program.as_deref().unwrap_or_default());
        let mut c = Command::new("systemd-run");
        let mut arg = |a: Js| {
            c.arg(files::os(&a));
        };
        arg(text::j("--user"));
        arg(cat!["--unit=", unit]);
        arg(cat!["--on-active=", ms.ceil().max(1000.0), "ms"]);
        for a in ["--timer-property=AccuracySec=1s", "--collect", "--quiet", "--expand-environment=no"] {
            arg(text::j(a));
        }
        arg(cat!["--setenv=PATH=", text::join(&all, ":")]);
        arg(cat!["--setenv=COMM_REOPEN_UNIT=", unit]);
        if let Some(tag) = tag {
            arg(cat!["--setenv=COMM_REOPEN_TRY=", tag]);
        }
        if let Some(server) = server {
            arg(cat!["--setenv=", var, "=", server]);
        }
        let exe = files::name(crate::ours::program().as_os_str());
        arg(exe);
        arg(text::j("reopen"));
        arg(self.agent.clone());
        arg(text::j("--root"));
        arg(self.phys.clone());
        let r = procs::spawn_sync(c, Limits::read(Duration::from_millis(SYSTEMD_MS)));
        let program = program.is_some();
        if r.status == Some(0) {
            return Ok(Armed { unit, armed: true, program });
        }
        let err = text::from_bytes(&r.stderr);
        if ["already loaded", "already exists"].iter().any(|w| crate::js::includes(&err, &text::j(w))) {
            return Ok(Armed { unit, armed: false, program });
        }
        Err(failed_why("systemd-run", &r))
    }

    /// The burst's units, listed and nothing written. Err: why they cannot be.
    pub(super) fn chain_of(&self, o: &Value) -> Result<Chain, Js> {
        let u = self.unit_of(o);
        let mut c = Command::new("systemctl");
        c.args(["--user", "list-units", "--all", "--plain", "--no-legend"]).arg(files::os(&cat![u, "*"])).env("SYSTEMD_COLORS", "0");
        let s = procs::spawn_sync(c, Limits::read(Duration::from_millis(SYSTEMD_MS)));
        if s.status != Some(0) {
            return Err(failed_why("systemctl", &s));
        }
        let (mut unit, mut base) = (Js::new(), Js::new());
        for l in text::from_bytes(&s.stdout).split(|&c| c == u16::from(b'\n')) {
            let line = text::trim(l);
            let words: Vec<&[u16]> = line.split(|&c| text::is_space(c)).filter(|w| !w.is_empty()).collect();
            let field = |i: usize| words.get(i).copied().unwrap_or_default();
            let n = field(0);
            let (name, timer) = match (n.strip_suffix(text::j(".timer").as_slice()), n.strip_suffix(text::j(".service").as_slice())) {
                (Some(name), _) => (name, true),
                (None, Some(name)) => (name, false),
                (None, None) => continue,
            };
            let (act, sub) = (field(2), field(3));
            let live = if timer { text::eq(act, "active") && (text::eq(sub, "waiting") || text::eq(sub, "running")) } else { text::eq(act, "active") || text::eq(act, "activating") };
            if name.is_empty() || name == self.unit || !live {
                continue;
            }
            if name == u {
                base.clone_from(&u);
            } else if unit.is_empty() && name.starts_with(&u) && rearmed(name.get(u.len()..).unwrap_or_default()) {
                unit = name.to_vec();
            }
        }
        Ok(Chain { unit, base })
    }

    /// When the owner was told of this burst within a chain's span: the tell's own record, in another folder than the locks'.
    pub(super) fn told_of(&self, o: &Value) -> Option<Js> {
        let k = word(key_of(o));
        let running = agent::NOTIFY_MS as f64 + 30_000.0;
        let all = files::read_text(&config::comm_path(&self.root, &["wake", "notified.jsonl"])).ok()?;
        let mut t = None;
        for l in all.split(|&c| c == u16::from(b'\n')) {
            let Some(r) = registry::parsed(&text::lossy(l).into_bytes()) else { continue };
            let is = |key: &str, v: &[u16]| r.at(key).and_then(Value::str).is_some_and(|s| s == v);
            let age = now() - date_of(r.at("at"));
            let holds = if r.at("answered").is_some_and(|a| a.is("running")) { age.abs() < running } else { age < self.span_ms() };
            if is("agent", &self.agent) && is("burst", &k) && holds {
                t = Some(word(r.at("at")));
            }
        }
        t.filter(|t| !t.is_empty())
    }

    /// What a first try's run will say to the owner and the leader, as its own dedup will read it at `when`.
    pub(super) fn told_words(&self, o: &Value, when: f64) -> Js {
        let t = self.told_of(o).map(|t| date_str(&t));
        match t {
            Some(t) if t + self.span_ms() > when => cat!["tells nobody (told at ", hhmm(t), ", not again before ", hhmm(t + self.span_ms()), ")"],
            _ => text::j("tells the owner and the leader unless a chain for this mail is under way or another first try has already told them of it"),
        }
    }

    /// A hook at a lock it cannot take arms the chain's first try under the base name, and nothing else.
    pub(super) fn arm_chain(&self, asks: Option<&[Value]>) -> Step<Js> {
        let o = match asks {
            Some(a) => self.oldest_anew(a).cloned().unwrap_or_else(|| object(Vec::new())),
            None => object(vec![("id", string("inbox"))]),
        };
        let at = now() + self.step_ms(0);
        Ok(match self.arm(self.step_ms(0), &o, false, None) {
            Err(why) => cat!["and no timer can try (", why, "): a later hook looks"],
            Ok(t) if !t.armed => {
                let words = self.told_words(&o, now());
                cat!["a timer of this mail's is pending (", t.unit, "): its run tries, and ", words]
            }
            Ok(t) => {
                let words = self.told_words(&o, at);
                cat!["a timer tries at ", hhmm(at), " (", t.unit, "); its run ", words]
            }
        })
    }

    /// A timer's run refused tries again by timer: doubling, an hour at most between two, six tries. The count rides in the
    /// unit; the record's, written only under the agent's lock, can only raise it.
    pub(super) fn retry_later(&mut self, locked: bool, o0: Option<&Value>, fresh: bool) -> Step<Js> {
        if self.unit.is_empty() || self.dry {
            return Ok(Js::new());
        }
        let o = match o0 {
            Some(o) => Some(o.clone()),
            None => {
                let a = self.asks(&self.agent).unwrap_or_default();
                self.oldest_anew(&a).cloned()
            }
        };
        let Some(o) = o else { return Ok(Js::new()) };
        let key = key_of(&o).cloned();
        let h = key_hash(&o);
        let rec = self.rec();
        let r0 = rec.at("retry").filter(|r| r.truthy());
        let was = |v: Option<&Value>| v.and_then(Value::number).filter(|n| n.fract() == 0.0 && *n >= 0.0).map_or(-1, |n| n as i64);
        let recorded = r0.filter(|r| same(r.at("for"), key.as_ref())).map_or(-1, |r| was(r.at("n")));
        let carried = self.attempt.as_ref().filter(|(th, _)| *th == h).map_or(-1, |(_, n)| *n);
        let n = if fresh { 0 } else { recorded.max(carried).saturating_add(1) };
        self.chain_n = Some(n);
        if n >= RETRIES {
            return Ok(cat![" No timer tries again: ", RETRIES as f64, " tries spent; a later hook or a close looks."]);
        }
        let ms = self.step_ms(n);
        let t = match self.arm(ms, &o, true, Some(&cat![h, ":", n as f64])) {
            Ok(t) => t,
            Err(why) => return Ok(cat![" No timer to try again (", why, "): a later hook or a close looks."]),
        };
        if locked {
            let mut retry = Obj::new();
            if let Some(key) = key {
                retry.put("for", key);
            }
            retry.put("n", Value::Num(n as f64));
            retry.put("unit", said(&t.unit));
            retry.put("at", iso(now() + ms));
            self.note(vec![("retry", Value::Obj(retry))])?;
        }
        Ok(self.plan_of(n))
    }

    /// Until its oldest asking mail is `gatherMs` old nothing opens, and the end is a timer's. Ok(()): it opens now.
    pub(super) fn gather(&mut self, asks: &[Value], rec: &Value) -> Step {
        let g = rules::gather_of(&self.cfg, &self.agent);
        let urgent = asks.iter().find(|m| g.now.iter().any(|k| m.at("kind").and_then(Value::str) == Some(k)));
        // a threshold that refuses already: no gather, the refusal now, while hooks still come
        let gate = if g.ms > 0.0 && urgent.is_none() && g.usage { Some(self.usage_now()?) } else { None };
        let open = gate.as_ref().is_none_or(|u| json_true(u, "ok"));
        if let Some(u) = gate.as_ref().filter(|_| !open) {
            let why = word(u.at("why"));
            self.say(&cat!["no gather: ", why, ": it tries now"]);
        }
        if let Some(u) = urgent.filter(|_| g.ms > 0.0) {
            self.say(&cat!["no gather: a ", word(u.at("kind")), " from ", word(u.at("from")), " waits, and \"now\" opens it at once with the rest"]);
        }
        let program = registry::program_for(Some(self.cfg.value()), &self.agent);
        if !(g.ms > 0.0 && urgent.is_none() && open && program == Some(host::DEFAULT_PROGRAM)) {
            return Ok(());
        }
        // the clock is the oldest mail that asks anew
        let Some(oldest) = self.oldest_anew(asks).cloned() else { return Ok(()) };
        let from = date_of(oldest.at("ts"));
        let age = now() - from;
        // under a threshold it ends while the reading holds: fresh, and from before no reset of a window with a threshold
        let reading = if g.usage { usage::read().filter(Value::truthy) } else { None };
        let (mut fresh, mut holds) = (0.0, f64::INFINITY);
        let least = |a: f64, b: f64| if a.is_nan() || b.is_nan() { f64::NAN } else { a.min(b) };
        if g.usage {
            if let Some(r) = &reading {
                fresh = crate::js::number(r.at("at")) + usage::MAX_AGE_MS - 120_000.0;
            }
            holds = fresh;
            if let Some(r) = &reading {
                let thresholds = usage::thresholds_for(self.cfg.at("usage"), &self.agent);
                for (window, t) in ["five_hour", "seven_day"].into_iter().zip(thresholds) {
                    let resets = t.and_then(|_| r.at(window)).and_then(|w| crate::js::finite(w.at("resets_at")));
                    if let Some(at) = resets.filter(|&at| at > 0.0) {
                        holds = least(holds, at * 1000.0 - 120_000.0);
                    }
                }
            }
        }
        let end = least(from + g.ms, holds);
        let left = end - now();
        if age < g.ms && !(left > 0.0) {
            let why = match &reading {
                None => text::j("is missing"),
                Some(_) if holds == fresh => cat!["would be over ", usage::MAX_AGE_MS / 60_000.0, " min old by its end"],
                Some(_) => cat!["is from before its window's reset at ", hhmm(holds + 120_000.0)],
            };
            self.say(&cat!["no gather: the usage reading ", why, ", and a reopening needs one that holds: it tries now"]);
        }
        // an undatable mail is no reason to wait
        if !(left > 0.0) {
            return Ok(());
        }
        let span = |ms: f64| if ms < 120_000.0 { cat![text::round(ms / 1000.0), " s"] } else { cat![text::round(ms / 60_000.0), " min"] };
        let bounded = if end < from + g.ms { ", ended while the usage reading holds" } else { "" };
        let urgent_too = if g.now.is_empty() { Js::new() } else { cat!["; a ", text::join(&g.now, " or "), " opens it at once"] };
        let why = cat!["the oldest asking mail (", word(oldest.at("kind")), ", from ", word(oldest.at("from")), ") is ", span(age.max(0.0)), " old, gatherMs ", span(g.ms), bounded, ", ", asks.len(), " waiting", urgent_too];
        if self.dry {
            let fault = team::lock_fault(&config::comm_path(&self.root, &["launch.lock"]));
            let then = fault.map(|f| cat!["; and it would then be refused: the project's launch lock cannot be taken (", f, "): a timer tries again, ", RETRIES as f64, " times, then a later hook"]).unwrap_or_default();
            self.say(&cat!["would open it at ", hhmm(end), ", a systemd --user timer ending the gather (none to be had, it opens now): ", why, then]);
            return done();
        }
        // this tree's own timer only: a copied tree carries the record
        let key = key_of(&oldest).cloned();
        let gat = rec.at("gathering").filter(|g| g.truthy()).filter(|g| same(g.at("for"), key.as_ref()) && word(g.at("unit")).starts_with(&self.unit_base));
        let until = gat.map_or(f64::NAN, |g| date_of(g.at("until")));
        let gat_unit = gat.map(|g| word(g.at("unit"))).unwrap_or_default();
        if self.unit.is_empty() && until > now() && until <= end + 1000.0 {
            self.say(&cat!["gathering until ", hhmm(until), " (", why, "): timer ", gat_unit, " already armed"]);
            return done();
        }
        // one ending later than this end: stopped, and armed again under another name
        let later = until > end + 1000.0;
        if later {
            let mut c = Command::new("systemctl");
            c.args(["--user", "stop"]).arg(files::os(&cat![gat_unit, ".timer"]));
            procs::spawn_sync(c, Limits::ignored(Duration::from_millis(SYSTEMD_MS)));
        }
        match self.arm(left, &oldest, later, None) {
            Ok(t) => {
                let mut gathering = Obj::new();
                if let Some(key) = key {
                    gathering.put("for", key);
                }
                gathering.put("until", iso(end));
                gathering.put("unit", said(&t.unit));
                self.note(vec![("gathering", Value::Obj(gathering)), ("gather_skipped", Value::Null)])?;
                let armed = if t.armed { "armed" } else { "already armed" };
                let stopped = if later { cat![", the one ending at ", hhmm(until), " stopped"] } else { Js::new() };
                let missing = if t.program { Js::new() } else { cat![" - and ", terminal::words().not_found, ": its opening will fail, and say so"] };
                self.say(&cat!["gathering until ", hhmm(end), " (", why, "): timer ", t.unit, " ", armed, stopped, missing]);
                done()
            }
            Err(fault) => {
                let skipped = cat![fault, " at ", time::to_iso(now())];
                self.note(vec![("gathering", Value::Null), ("gather_skipped", said(&skipped))])?;
                self.say(&cat!["no timer to end the gather (", fault, "): it opens now"]);
                Ok(())
            }
        }
    }
}
