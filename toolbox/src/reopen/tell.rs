//! Who is told, and how often: once per piece of mail, one alarm for a burst of refusals, and the usage refusal apart.

use super::*;

/// The launcher's refusal for a person: its marked line, else the first.
fn reason(why: &[u16]) -> Js {
    let mark = text::j("✗ ");
    let lines: Vec<&[u16]> = why.split(|&c| c == u16::from(b'\n')).collect();
    let line = lines.iter().find(|l| l.starts_with(&mark)).or_else(|| lines.first()).copied().unwrap_or_default();
    line.strip_prefix(mark.as_slice()).unwrap_or(line).to_vec()
}

/// `String.prototype.slice(0, n)`
fn cut(s: &[u16], n: usize) -> Js {
    s.get(..n).unwrap_or(s).to_vec()
}

impl Reopen<'_> {
    /// It is up: the launcher's own sentence and no other.
    pub(super) fn is_up(&self, why: &[u16]) -> bool {
        let head = cat!["'", self.agent, "' is already running"];
        let mark = text::j("✗ ");
        why.split(|&c| c == u16::from(b'\n')).any(|l| l.strip_prefix(mark.as_slice()).unwrap_or(l).starts_with(&head))
    }

    pub(super) fn usage_now(&self) -> Result<Value, Fail> {
        let mine = registry::program_for(Some(self.cfg.value()), &self.agent) == Some(host::DEFAULT_PROGRAM);
        if mine && self.cfg.at("usage").is_some_and(Value::truthy) {
            return usage::gate(Some(self.cfg.value()), &self.agent, now(), None);
        }
        Ok(object(vec![("ok", Value::Bool(true)), ("line", string(""))]))
    }

    /// A message from `from` to the leader, pointing at `file`. True when the bus took it.
    fn send(&self, from: &[u16], kind: &str, file: &[u16], note: &[u16]) -> bool {
        let leader = self.cfg.leader_text();
        let dir = self.cfg.dir_of(from).cloned().unwrap_or_else(|| text::j("."));
        let at = paths::relative(&paths::join(&[&self.root, &dir]), file);
        let mut c = ours::own("comm");
        for a in [&text::j("send"), &leader, &text::j("--from"), &from.to_vec(), &text::j("--kind"), &text::j(kind), &text::j("--ref"), &at, &text::j("--note"), &cut(note, 200)] {
            c.arg(files::os(a));
        }
        c.current_dir(files::os(&self.root)).env(names::AGENT_VAR, files::os(&leader));
        procs::spawn_sync(c, Limits::read(SEND)).status == Some(0)
    }

    fn ring_leader(&self) {
        let mut c = ours::own("wake");
        c.arg("--root").arg(files::os(&self.root)).arg("--agent").arg(files::os(&self.cfg.leader_text())).current_dir(files::os(&self.root));
        procs::spawn_sync(c, Limits::ignored(WAKE));
    }

    fn records(&self) -> Vec<Js> {
        let names = files::list(&self.dir).unwrap_or_default();
        names.into_iter().filter(|f| text::ends_with(f, ".json")).map(|f| f.get(..f.len().saturating_sub(5)).unwrap_or_default().to_vec()).collect()
    }

    /// The refusals that still stand: declared, no tell pending, and the mail of the tell still waits.
    fn standing(&self, told_now: &[Js]) -> Vec<Js> {
        let mut out = Vec::new();
        for name in self.records() {
            let r = self.read_rec(&name);
            let owner = r.at("leader_told").is_some_and(|v| v.same(&Value::Bool(false))).then(|| r.at("owner_for")).flatten();
            let k = truthy(r.at("told_for")).or_else(|| truthy(owner));
            let agent = word(r.at("agent"));
            let named = r.at("agent").and_then(Value::str).is_some_and(|a| told_now.contains(a));
            let declared = self.cfg.has_agent(&agent) && crate::js::has_own(self.cfg.at("reopen"), &agent);
            let Some(k) = k else { continue };
            if truthy(r.at("pending_tell")).is_some() || named || !declared {
                continue;
            }
            let a = self.asks(&agent);
            if a.as_ref().is_some_and(|a| !a.iter().any(|m| same(key_of(m), Some(k)))) {
                continue;
            }
            let leader_bell = truthy(r.at("told_for")).is_none();
            let then = if leader_bell { cat!["The leader's own bell for this one failed, at ", word(r.at("told_at"))] } else { cat!["Told earlier, at ", word(r.at("told_at"))] };
            let mail = if a.is_some() { "its mail still waits" } else { "its inbox cannot be read now, so nobody can say whether its mail waits" };
            let since = if truthy(r.at("refused")).is_some() && gt(r.at("refused_at"), r.at("told_at")) {
                cat!["\nRefused again since, at ", word(r.at("refused_at")), ": ", reason(&word(r.at("refused")))]
            } else {
                Js::new()
            };
            let told = if leader_bell { "Said" } else { "Told" };
            out.push(cat!["## ", agent, "\n\n", then, "; ", mail, ". ", told, " then: ", word(r.at("told")), since, "\n\nRecord: .comm/reopen/", agent, ".json"]);
        }
        out
    }

    /// Told with nothing written: the record is where the lock could not be, so the owner and the leader hear at once.
    pub(super) fn alarm_unrecorded(&mut self, line: &[u16], detail: &[u16], o: &Value) -> Step {
        let burst = Value::Str(word(key_of(o)));
        agent::notify_owner(&self.root, Some(self.cfg.value()), &self.agent, &cat!["réouverture : ", line], Some(&burst));
        if self.cfg.is_leader(Some(&self.agent)) {
            return Ok(());
        }
        let bell = cat!["reopen of ", self.agent, ": ", line];
        let mut file = self.in_dir(&text::j("refused.md"));
        let others: Vec<Js> = self.standing(std::slice::from_ref(&self.agent)).into_iter().map(|s| cat!["\n", s, "\n"]).collect();
        let page = cat![
            "# Not reopened (", time::to_iso(now()), ")\n\n## ", self.agent, "\n\n", detail,
            "\n\nNothing could be recorded: this is said at a chain's first try, once per ", text::round(self.span_ms() / 60_000.0),
            " min for this mail (.comm/wake/notified.jsonl), and at its spent try; one chain of tries for this mail at a time.\n", text::join(&others, "")
        ];
        if self.write_whole(&file, &page).is_err() {
            let spare = [self.rec_of(&self.agent), config::comm_path(&self.root, &["config.json"])];
            file = spare.into_iter().find(|f| files::exists(f)).unwrap_or(file);
        }
        if self.send(&self.agent, "blocked", &file, &bell) {
            self.ring_leader();
        }
        Ok(())
    }

    fn pending(&self) -> Vec<Value> {
        self.records().iter().map(|n| self.read_rec(n)).filter(|r| truthy(r.at("pending_tell")).is_some()).collect()
    }

    /// What a pending tell is, as one: its agent, its mail and when it was noted.
    fn tell_of(r: &Value) -> Js {
        let p = r.at("pending_tell");
        cat![word(r.at("agent")), " ", word(p.and_then(|p| p.at("for"))), " ", word(p.and_then(|p| p.at("at")))]
    }

    /// One line to the owner and one bell to the leader for what is pending, once no more comes. What it sent.
    fn send_pending(&mut self) -> Step<Vec<Js>> {
        let pending_at = |r: &Value| date_of(r.at("pending_tell").and_then(|p| p.at("at")));
        let t0 = now();
        while now() - t0 < 60_000.0 {
            let last = self.pending().iter().map(pending_at).fold(0.0, |a: f64, b| if a.is_nan() || b.is_nan() { f64::NAN } else { a.max(b) });
            if now() - last >= self.times.tell {
                break;
            }
            agent::sleep(100.0);
        }
        let recs = self.pending();
        if recs.is_empty() || self.gone() {
            return Ok(Vec::new());
        }
        let field = |r: &Value, k: &str| r.at("pending_tell").and_then(|p| p.at(k)).cloned();
        let names: Vec<Js> = recs.iter().map(|r| word(r.at("agent"))).collect();
        let head = word(recs.first().and_then(|r| field(r, "line")).as_ref());
        let fresh: Vec<&Value> = recs.iter().filter(|r| !same(r.at("owner_for"), field(r, "for").as_ref())).collect();
        if let Some(first) = fresh.first() {
            let who: Vec<Js> = fresh.iter().map(|r| word(r.at("agent"))).collect();
            let line = cat!["réouverture : ", word(field(first, "line").as_ref())];
            agent::notify_owner(&self.root, Some(self.cfg.value()), &text::join(&who, ", "), &line, None);
        }
        let file = self.in_dir(&text::j("refused.md"));
        let from = names.iter().find(|a| !self.cfg.is_leader(Some(a))).cloned();
        let mut leader_told = from.is_none();
        let mut blocks: Vec<Js> = recs.iter().map(|r| cat!["## ", word(r.at("agent")), "\n\n", word(field(r, "detail").as_ref()), "\n\nRecord: .comm/reopen/", word(r.at("agent")), ".json"]).collect();
        blocks.extend(self.standing(&names));
        let page = cat![
            "# Not reopened (", time::to_iso(now()), ")\n\n", text::join(&blocks, "\n\n"),
            "\n\nA closed agent takes its waiting mail at its next start, one that is up at the end of its turn. Later hooks try again unless the record says it was opened once already for this mail.\n"
        ];
        if self.write_whole(&file, &page).is_ok() {
            if let Some(from) = from {
                let note = cat!["reopen of ", text::join(&names, ", "), ": ", head];
                leader_told = self.send(&from, "blocked", &file, &note);
                if leader_told {
                    self.ring_leader();
                }
            }
        }
        for r in &recs {
            let k = field(r, "for").unwrap_or(Value::Null);
            let to_leader = if leader_told { k.clone() } else { Value::Null };
            let line = field(r, "line").unwrap_or(Value::Null);
            self.note_of(&word(r.at("agent")), vec![
                ("owner_for", k), ("leader_for", to_leader.clone()), ("told_for", to_leader), ("told_at", iso(now())), ("told", line),
                ("leader_told", Value::Bool(leader_told)), ("pending_tell", Value::Null),
            ])?;
        }
        Ok(recs.iter().map(Self::tell_of).collect())
    }

    pub(super) fn tell(&mut self, line: &[u16], detail: &[u16], covered: Option<&Value>) -> Step {
        if self.dry {
            return Ok(());
        }
        // this process has done what it came for: a close that frees room while this gathers must find the agent free
        self.agent_lock = None;
        let asks = self.asks(&self.agent).unwrap_or_default();
        let first = self.oldest_anew(&asks).and_then(key_of).cloned();
        let key = truthy(covered).cloned().or(first.filter(Value::truthy)).unwrap_or_else(|| Value::Str(cat!["no-mail-", (now() / 86_400_000.0).floor()]));
        if same(self.rec().at("told_for"), Some(&key)) {
            return Ok(());
        }
        let pending = object(vec![("line", said(line)), ("detail", said(detail)), ("for", key), ("at", iso(now()))]);
        self.note(vec![("pending_tell", pending)])?;
        loop {
            let lock = match team::take_lock(&self.in_dir(&text::j("tell.lock")), 0.0) {
                Taken::Held(lock) => Some(lock),
                Taken::Lent => None,
                // a tell lock that cannot be taken is no other teller: told without it, never by nobody
                Taken::Cannot(why) => {
                    self.say(&cat!["its tell lock cannot be taken (", why, "): told without it"]);
                    self.send_pending()?;
                    return Ok(());
                }
                Taken::Refused(_) => return Ok(()),
            };
            let sent = self.send_pending()?;
            drop(lock);
            let left = self.pending();
            if left.is_empty() || self.gone() {
                return Ok(());
            }
            // its own bound: nothing pending but what it just sent, their records unwritable
            if left.iter().all(|r| sent.contains(&Self::tell_of(r))) {
                self.say(&text::j("its record cannot be written: told once"));
                return Ok(());
            }
        }
    }

    /// At its threshold, or no reading to say: the leader's box alone, an fyi at a file, once per window of usage.
    pub(super) fn refuse_usage(&mut self, u: &Value) -> Step {
        self.launch_lock = None;
        let why = word(u.at("why"));
        self.note(vec![("refused", said(&why)), ("refused_at", iso(now())), ("usage_refused", Value::Bool(true))])?;
        let more = self.retry_later(true, None, false)?;
        self.say(&cat!["refused: ", why, more]);
        self.agent_lock = None;
        let file = self.in_dir(&text::j("usage.md"));
        let told = self.in_dir(&cat![".told-usage-", word(u.at("key"))]);
        let mut rows = Vec::new();
        for name in self.records() {
            let r = self.read_rec(&name);
            let agent = word(r.at("agent"));
            if truthy(r.at("usage_refused")).is_some() && self.asks(&agent).is_some_and(|a| !a.is_empty()) {
                rows.push(cat!["- **", agent, "**: ", word(r.at("refused")), " (", word(r.at("refused_at")), ")"]);
            }
        }
        let page = cat![
            "# Not reopened: usage (", time::to_iso(now()), ")\n\n", text::join(&rows, "\n"), "\n\n", word(u.at("next")),
            "\n\nThe mail waits in each inbox. Later hooks try again, and open it once this no longer holds.", more, "\n"
        ];
        if files::write(&file, &page).is_ok() && files::create_new(&told).is_ok() {
            if self.cfg.is_leader(Some(&self.agent)) {
                agent::notify_owner(&self.root, Some(self.cfg.value()), &self.agent, &cat!["réouverture : ", why], None);
            } else if !self.send(&self.agent, "fyi", &file, &cat!["reopen of ", self.agent, ": ", why]) {
                let _ = files::remove(&told);
            }
        }
        Err(Stop::Exit(1))
    }

    pub(super) fn refuse(&mut self, why: &[u16]) -> Step {
        let u = self.usage_now()?;
        if !json_true(&u, "ok") {
            // the launcher read it after the look here, and it had moved
            return self.refuse_usage(&u);
        }
        self.launch_lock = None;
        self.note(vec![("refused", said(why)), ("refused_at", iso(now())), ("usage_refused", Value::Bool(false))])?;
        let more = self.retry_later(true, None, false)?;
        let line = cut(&reason(why), 300);
        self.tell(&line, &cat![why, more], None)?;
        self.say(&cat!["refused: ", why, more]);
        Err(Stop::Exit(1))
    }
}
