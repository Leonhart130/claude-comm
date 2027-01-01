//! `--close`: the close has no criteria of its own. Every row that is not green is fixed or NAMED, each ack is counted
//! by its cause, and the next boot is told what was handed on.

use super::util::*;
use super::{Boot, Row, OK};
use crate::json::{self, Arr, Obj, Value};
use crate::text::{self, Js};
use crate::{files, time};

/// A cause acknowledged this many times for the same reason asks for the protocol to be amended.
const EROSION: f64 = 3.0;

/// `--ack` and `--amended`, each in the order a row was first named.
#[derive(Default)]
pub struct Named {
    pub acks: Vec<(Js, Js)>,
    /// (row, what changed, the cause's signature)
    pub amended: Vec<(Js, Js, Option<Js>)>,
}

impl Named {
    pub fn of(args: &[Js]) -> Named {
        let mut named = Named::default();
        let eq = u16::from(b'=');
        for pair in args.windows(2) {
            let [flag, value] = pair else { continue };
            let Some(i) = value.iter().position(|&c| c == eq).filter(|&i| i > 0) else { continue };
            let (head, why) = (value.get(..i).unwrap_or_default(), value.get(i + 1..).unwrap_or_default().to_vec());
            if text::eq(flag, "--ack") {
                match named.acks.iter_mut().find(|(l, _)| l == head) {
                    Some(slot) => slot.1 = why,
                    None => named.acks.push((head.to_vec(), why)),
                }
            } else if text::eq(flag, "--amended") {
                let at = head.iter().position(|&c| c == u16::from(b'@')).filter(|&a| a > 0);
                let label = at.map_or(head, |a| head.get(..a).unwrap_or_default()).to_vec();
                let sig = at.and_then(|a| head.get(a + 1..)).filter(|s| !s.is_empty()).map(<[u16]>::to_vec);
                match named.amended.iter_mut().find(|(l, ..)| *l == label) {
                    Some(slot) => (slot.1, slot.2) = (why, sig),
                    None => named.amended.push((label, why, sig)),
                }
            }
        }
        named
    }

    fn ack(&self, label: &[u16]) -> Option<&Js> {
        self.acks.iter().find(|(l, _)| l == label).map(|(_, w)| w)
    }
}

/// What an ack of a row waves past: the causes it declares, or, declaring none, its level.
fn causes_of(r: &Row) -> Vec<Js> {
    match &r.causes {
        Some(c) if !c.is_empty() => c.clone(),
        _ => vec![text::j(["ok", "unknown", "warn", "red"].get(usize::from(r.level)).copied().unwrap_or("open"))],
    }
}

fn number(v: Option<&Value>) -> f64 {
    crate::js::number(v)
}

/// What the state's change left behind, for the lines that follow it.
#[derive(Default)]
struct Written {
    counts: Obj,
    causes: Obj,
}

impl Boot {
    /// The lines of the close; `close_failed` when it did not close.
    pub fn close(&mut self, named: &Named) {
        let state = under(&self.root, &[".boot-state.json"]);
        let st = doc_json(&state).filter(Value::truthy).unwrap_or_else(|| Value::Obj(Obj::new()));
        let status = under(&self.root, &["STATUS.md"]);
        let closed = st.at("lastClose").filter(|v| v.truthy()).map_or(f64::NAN, |c| parsed_date(c.at("at")));
        let touched = files::stat(&status).is_ok_and(|m| !(closed != 0.0 && !closed.is_nan()) || mtime_of(&m) > closed);
        if !self.status_unreadable.is_empty() {
            self.close_failed = true;
            let code = text::lossy(&self.status_unreadable);
            self.close_report = cat![
                "\n  ✗ NOT CLOSED - STATUS.md cannot be read (",
                &self.status_unreadable,
                "), so its `## ▶ NEXT` section cannot be checked.\n    To fix: ",
                super::tree::remedy(&code, &status),
                ", then close again.\n"
            ];
        } else if self.next_text.is_empty() {
            self.close_failed = true;
            self.close_report = text::j(concat!(
                "\n  ✗ NOT CLOSED - STATUS.md carries no `## ▶ NEXT` section.\n",
                "    Write what the next session must do FIRST, in enough detail that a session with no\n",
                "    memory of this one can act on it without re-deriving anything.\n"
            ));
        } else if !touched {
            self.close_failed = true;
            self.close_report = text::j(concat!(
                "\n  ✗ NOT CLOSED - STATUS.md has not been touched since the last close.\n",
                "    Either this session changed nothing, or the record does not reflect what it changed.\n"
            ));
        }

        let open: Vec<usize> = self.rows.iter().enumerate().filter(|(_, r)| !r.label.is_empty() && !text::eq(&r.label, "close") && r.level != OK).map(|(i, _)| i).collect();
        let mut lines: Vec<Js> = Vec::new();
        let unacked: Vec<usize> = open.iter().copied().filter(|&i| self.rows.get(i).is_some_and(|r| named.ack(&r.label).is_none())).collect();
        if self.close_failed {
            // the NEXT check already failed the close
        } else if !unacked.is_empty() {
            self.close_failed = true;
            lines.push(text::j("  ✗ NOT CLOSED - these rows are neither fixed nor named:"));
            let rows: Vec<&Row> = unacked.iter().filter_map(|&i| self.rows.get(i)).collect();
            for r in &rows {
                lines.push(cat!["      ", &r.label, "  ", cut(&r.text, 96)]);
            }
            lines.push(Js::new());
            lines.push(text::j("    Fix them, or name each one:  node bin/boot.mjs --close \\"));
            let flags: Vec<Js> = rows.iter().map(|r| cat!["--ack ", &r.label, "=\"why this is acceptable\""]).collect();
            lines.push(cat!["      ", join_all(&flags, " \\\n      ")]);
        } else {
            self.record(named, &open, &mut lines);
        }
        if self.close_report.is_empty() {
            self.close_report = cat!["\n", join_all(&lines, "\n"), "\n"];
        }
    }

    fn record(&mut self, named: &Named, open: &[usize], lines: &mut Vec<Js>) {
        for &i in open {
            if let Some(r) = self.rows.get(i) {
                lines.push(cat!["  · acknowledged  ", &r.label, ": ", named.ack(&r.label).cloned().unwrap_or_default()]);
            }
        }
        let head = self.git(&["rev-parse", "--short", "HEAD"]);
        let head_said = head.clone().unwrap_or_else(|| text::j("null"));
        let at = iso(time::now_ms());
        self.refuse_amendments(named, lines);

        let mut written = Written::default();
        let recorded = if self.close_failed {
            false
        } else {
            let rows: Vec<&Row> = self.rows.iter().collect();
            let done = mutation(named, &rows, open, head.as_deref(), &at);
            let (root, out) = (self.root.clone(), &mut written);
            super::update_state_at(&root, &mut self.state_why, |d| done(d, out))
        };
        if !recorded && !self.close_failed {
            self.close_failed = true;
            lines.clear();
            let why = self.state_why.clone().unwrap_or_else(|| text::j(".boot-state.json could not be written."));
            lines.push(cat!["  ✗ NOT CLOSED - ", why]);
            lines.push(text::j("    The acknowledgements and the close timestamp did not land, so the next boot would"));
            lines.push(text::j("    inherit no record of this close at all. Fix the file, then close again."));
            return;
        }
        for (label, why, sig) in &named.amended {
            let sig = sig.as_ref().map_or_else(Js::new, |s| cat!["@", s]);
            lines.push(cat!["  ⟳ amended       ", label, sig, ": ", why, " - THAT CAUSE's count is cleared, any other cause on the row still stands, and the amendment is recorded"]);
        }
        let rows: Vec<&Row> = open.iter().filter_map(|&i| self.rows.get(i)).collect();
        let waved: Vec<&Js> = rows.iter().map(|r| &r.label).collect();
        let waved_causes: Vec<Js> = rows.iter().filter(|r| named.ack(&r.label).is_some()).flat_map(|r| causes_of(r).into_iter().map(|sig| cat![&r.label, "@", sig])).collect();
        let over = |v: &Value| number(v.at("n")) >= EROSION;
        let mut eroding: Vec<(&Js, &Js, &Value)> = Vec::new();
        for (label, by_cause) in written.causes.iter() {
            if !waved.contains(&label) {
                continue;
            }
            for (sig, v) in by_cause.obj().into_iter().flat_map(Obj::iter) {
                if over(v) && waved_causes.contains(&cat![label, "@", sig]) {
                    eroding.push((label, sig, v));
                }
            }
        }
        let mut stale: Vec<Js> = written.counts.iter().filter(|(label, v)| !waved.contains(label) && number(Some(v)) >= EROSION).map(|(label, _)| label.clone()).collect();
        for (label, by_cause) in written.causes.iter().filter(|(label, _)| waved.contains(label)) {
            for (sig, v) in by_cause.obj().into_iter().flat_map(Obj::iter) {
                let full = cat![label, "@", sig];
                if over(v) && !waved_causes.contains(&full) {
                    stale.push(full);
                }
            }
        }
        if !eroding.is_empty() {
            lines.push(Js::new());
            lines.push(text::j("  🔴 AMEND THE PROTOCOL - these CAUSES are being waved past, not acted on:"));
            for (label, sig, v) in eroding {
                lines.push(cat!["      ", label, " @", sig, " acknowledged ", tpl(v.at("n")), "x for the same reason: \"", tpl(v.at("why")), "\""]);
                lines.push(text::j("      A row defensible every time it is bypassed is already failing. Change what it"));
                lines.push(text::j("      measures, or delete it. Raising nothing is not a fix."));
                lines.push(cat!["      When you have: node bin/boot.mjs --close --amended ", label, "@", sig, "=\"what it measures now\""]);
            }
        }
        if !stale.is_empty() {
            lines.push(cat![
                "  · ",
                stale.len(),
                " count(s) held as history for row(s) or cause(s) this close did not wave past (",
                join_all(&stale, ", "),
                ") - a row that is green, or a cause gone, is not eroding"
            ]);
        }
        lines.push(Js::new());
        lines.push(cat!["  ✓ CLOSED at ", head_said, " - the next boot inherits a tree whose every row is green or named."]);
    }

    /// An `--amended` for a cause nobody raised, or one that does not say which of several.
    fn refuse_amendments(&mut self, named: &Named, lines: &mut Vec<Js>) {
        let disk = doc_json(&under(&self.root, &[".boot-state.json"])).filter(Value::truthy).unwrap_or_else(|| Value::Obj(Obj::new()));
        let known = object_at(&disk, &text::j("ackCauses"));
        for (label, _, sig) in &named.amended {
            let row_causes = known.get(label).filter(|v| v.truthy()).map_or_else(Obj::new, |v| json::spread(v.clone()));
            let sigs: Vec<&Js> = row_causes.keys().collect();
            let said = |sig: &[u16], k: &str| tpl(row_causes.get(sig).and_then(|v| v.at(k)));
            if let Some(sig) = sig.as_ref().filter(|s| !json::truthy(row_causes.get(s))) {
                self.close_failed = true;
                lines.clear();
                lines.push(cat!["  ✗ NOT CLOSED - --amended ", label, "@", sig, " names a cause that was never acknowledged."]);
                lines.push(if sigs.is_empty() {
                    cat!["    Nothing has been acknowledged for ", label, " at all."]
                } else {
                    let all: Vec<Js> = sigs.iter().map(|x| cat!["@", *x, " \"", said(x, "why"), "\""]).collect();
                    cat!["    The causes counted for ", label, " are: ", join_all(&all, " · ")]
                });
                lines.push(text::j("    An amendment for a cause nobody raised discharges an imaginary debt."));
                return;
            }
            if sig.is_none() && sigs.len() > 1 {
                self.close_failed = true;
                lines.clear();
                lines.push(cat!["  ✗ NOT CLOSED - ", label, " carries ", sigs.len(), " acknowledged causes and --amended named none of them."]);
                for x in &sigs {
                    lines.push(cat!["      @", *x, "  ", said(x, "n"), "x  \"", said(x, "why"), "\""]);
                }
                lines.push(text::j("    Amending one must not discharge the others - that is the defect this refusal exists for."));
                lines.push(cat!["    Name it:  node bin/boot.mjs --close --amended ", label, "@<sig>=\"what it measures now\""]);
                return;
            }
        }
    }
}

/// The change a close makes to the state: counts by row and by cause, amendments, named letters, the marker.
fn mutation<'a>(named: &'a Named, rows: &'a [&'a Row], open: &'a [usize], head: Option<&'a [u16]>, at: &'a [u16]) -> impl Fn(Value, &mut Written) -> Result<Value, Js> + 'a {
    move |d, out| {
        let head_value = || head.map_or(Value::Null, |h| Value::Str(h.to_vec()));
        let at_value = || Value::Str(at.to_vec());
        let open_rows: Vec<&&Row> = open.iter().filter_map(|&i| rows.get(i)).collect();
        let mut counts = object_at(&d, &text::j("ackCounts"));
        for r in &open_rows {
            let before = counts.get(&r.label).filter(|v| v.truthy()).cloned().unwrap_or(Value::Num(0.0));
            counts.set(r.label.clone(), plus_one(Some(&before)));
        }
        let mut causes = object_at(&d, &text::j("ackCauses"));
        for r in &open_rows {
            let Some(why) = named.ack(&r.label) else { continue };
            let mut of_row = causes.get(&r.label).filter(|v| v.truthy()).map_or_else(Obj::new, |v| json::spread(v.clone()));
            for sig in causes_of(r) {
                let prev = of_row.get(&sig).filter(|v| v.truthy());
                let n = match prev {
                    Some(p) => plus_one(p.at("n")),
                    None => Value::Num(1.0),
                };
                let why = prev.map_or_else(|| Some(Value::Str(why.clone())), |p| p.at("why").cloned());
                let mut entry = Obj::new();
                entry.put("n", n);
                if let Some(why) = why {
                    entry.put("why", why);
                }
                of_row.set(sig, Value::Obj(entry));
            }
            causes.set(r.label.clone(), Value::Obj(of_row));
        }
        let mut hist: Vec<Value> = items(d.at("amendments")).iter().cloned().collect();
        for (label, why, sig) in &named.amended {
            let mut of_row = causes.get(label).filter(|v| v.truthy()).map_or_else(Obj::new, |v| json::spread(v.clone()));
            let target: Option<Js> = sig.clone().or_else(|| of_row.keys().next().cloned()).filter(|t| !t.is_empty());
            let found = target.as_ref().and_then(|t| of_row.get(t)).filter(|v| v.truthy());
            let from = match found {
                Some(f) => f.at("n").cloned(),
                None => Some(counts.get(label).filter(|v| v.truthy()).map_or(Value::Num(0.0), Value::clone)),
            };
            let cause_why = match found {
                Some(f) => f.at("why").cloned(),
                None => Some(Value::Null),
            };
            let hit = found.is_some();
            let mut entry = Obj::new();
            entry.put("row", Value::Str(label.clone()));
            entry.put("why", Value::Str(why.clone()));
            entry.put("at", at_value());
            entry.put("head", head_value());
            if let Some(from) = from {
                entry.put("from", from);
            }
            entry.put("cause", target.clone().map_or(Value::Null, Value::Str));
            if let Some(w) = cause_why {
                entry.put("causeWhy", w);
            }
            hist.push(Value::Obj(entry));
            if let (true, Some(target)) = (hit, &target) {
                of_row = Obj::from_pairs(of_row.iter().filter(|(k, _)| *k != target).map(|(k, v)| (k.clone(), v.clone())).collect());
                if of_row.is_empty() {
                    causes = without(&causes, label);
                    counts = without(&counts, label);
                } else {
                    let total: f64 = of_row.iter().map(|(_, v)| number(v.at("n"))).sum();
                    counts.set(label.clone(), Value::Num(total));
                    causes.set(label.clone(), Value::Obj(of_row));
                }
            } else {
                counts = without(&counts, label);
            }
        }
        let mut named_all = object_at(&d, &text::j("namedLetters"));
        for r in rows {
            let Some(Some(letters)) = &r.letters else { continue };
            let prev = named_all.get(&r.label).filter(|v| v.truthy()).map_or_else(Obj::new, |v| json::spread(v.clone()));
            let mut next = Obj::new();
            for id in letters {
                if let Some(p) = prev.get(id).filter(|v| v.truthy()) {
                    next.set(id.clone(), p.clone());
                } else if let (true, Some(why)) = (r.level != OK, named.ack(&r.label)) {
                    let mut entry = Obj::new();
                    entry.put("at", at_value());
                    entry.put("head", head_value());
                    entry.put("why", Value::Str(why.clone()));
                    next.set(id.clone(), Value::Obj(entry));
                }
            }
            if next.is_empty() {
                named_all = without(&named_all, &r.label);
            } else {
                named_all.set(r.label.clone(), Value::Obj(next));
            }
        }
        // `d.namedLetters = ..` of a value that is no object throws, and a list drops what is set on it
        let mut o = match d {
            Value::Obj(o) => o,
            Value::Arr(a) => {
                (out.counts, out.causes) = (counts, causes);
                return Ok(Value::Arr(a));
            }
            other => {
                let kind = match other {
                    Value::Bool(_) => "boolean",
                    Value::Num(_) => "number",
                    _ => "string",
                };
                return Err(cat!["Cannot create property 'namedLetters' on ", kind, " '", tpl(Some(&other)), "'"]);
            }
        };
        o.put("namedLetters", Value::Obj(named_all));
        let gate = rows.iter().find(|r| text::eq(&r.label, "gate") && r.accept.is_some());
        if let Some(gate) = gate.filter(|g| g.level != OK && named.ack(&g.label).is_some()) {
            if let Some(Value::Obj(accept)) = &gate.accept {
                for (k, v) in accept.iter() {
                    o.set(k.clone(), v.clone());
                }
                o.put("at", at_value());
            }
        }
        out.counts = copy(&counts);
        out.causes = copy(&causes);
        o.put("ackCounts", Value::Obj(counts));
        o.put("ackCauses", Value::Obj(causes));
        if !hist.is_empty() {
            o.put("amendments", Value::Arr(Arr(hist)));
        }
        let mut marker = Obj::new();
        marker.put("at", at_value());
        marker.put("head", head_value());
        marker.put("acked", strings(&named.acks.iter().map(|(l, _)| l.clone()).collect::<Vec<_>>()));
        marker.put("amended", strings(&named.amended.iter().map(|(l, ..)| l.clone()).collect::<Vec<_>>()));
        o.put("lastClose", Value::Obj(marker));
        Ok(Value::Obj(o))
    }
}

fn copy(o: &Obj) -> Obj {
    Obj::from_pairs(o.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
}

/// `delete o[k]`
fn without(o: &Obj, k: &[u16]) -> Obj {
    Obj::from_pairs(o.iter().filter(|(n, _)| n.as_slice() != k).map(|(n, v)| (n.clone(), v.clone())).collect())
}
