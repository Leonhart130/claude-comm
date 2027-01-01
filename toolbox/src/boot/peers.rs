//! The rows `channel:` and `briefs`: is a peer waiting on us, in `exchange/<peer>/` or at the root?

use super::stamps::{typed_entries, Kind};
use super::util::*;
use super::{Boot, Row, OK, WARN};
use crate::json::Value;
use crate::text::{self, Js};
use crate::{files, time};

/// The day the "Answers:" convention came: a letter older than it is answered by any later reply.
fn convention_day() -> f64 {
    time::days_from_civil(2026, 9, 8) as f64 * 864e5
}

/// `\d{4}-\d{2}-\d{2}` first in the name: (year, month, day, the place after it)
fn date_in(f: &[u16]) -> Option<(i64, i64, i64, usize)> {
    (0..f.len()).find_map(|i| {
        let part = f.get(i..i + 10)?;
        let ok = part.iter().enumerate().all(|(k, &c)| if k == 4 || k == 7 { c == u16::from(b'-') } else { digit(c) });
        ok.then(|| {
            let n = |a: usize, b: usize| number_of(part.get(a..b).unwrap_or_default());
            (n(0, 4), n(5, 7), n(8, 10), i + 10)
        })
    })
}

/// `Date.parse("YYYY-MM-DDT00:00:00Z")` of that date, None where it is no date to it.
fn name_date(f: &[u16]) -> Option<f64> {
    let (y, mo, d, _) = date_in(f)?;
    ((1..=12).contains(&mo) && (1..=31).contains(&d)).then(|| time::days_from_civil(y, mo, d) as f64 * 864e5)
}

struct Day {
    text: Js,
    /// local midnight of that day and of the next, when it is a real day
    span: Option<(f64, f64)>,
    at: Option<f64>,
}

/// What a name says of its own time: `YYYY-MM-DD[-HHhMM]`.
fn day_of(name: &[u16]) -> Option<Day> {
    name_date(name)?;
    let (y, mo, d, after) = date_in(name)?;
    let two = |i: usize| {
        let p = name.get(i..i + 2)?;
        p.iter().all(|&c| digit(c)).then(|| number_of(p))
    };
    let clock = (is(name, after, '-') && is(name, after + 3, 'h')).then(|| Some((two(after + 1)?, two(after + 4)?))).flatten();
    let d0 = local_ms(y, mo - 1, d, 0, 0);
    let f = fields(d0);
    let real = y >= 100 && (f.year, f.month, f.day) == (y, mo, d);
    let mut at = None;
    if let (true, Some((h, mi))) = (real, clock) {
        let t = local_ms(y, mo - 1, d, h, mi);
        let f = fields(t);
        if f.day == d && f.hour == h && f.minute == mi && t <= time::now_ms() + 120_000.0 {
            at = Some(t);
        }
    }
    let text = name.get(after - 10..after).unwrap_or_default().to_vec();
    Some(Day { text, span: real.then(|| (d0, local_ms(y, mo - 1, d + 1, 0, 0))), at })
}

fn shown_at(name: &[u16], mtime: f64) -> Option<f64> {
    match day_of(name) {
        None => (mtime > 0.0).then_some(mtime),
        Some(Day { at: Some(t), .. }) => Some(t),
        Some(n) => n.span.filter(|&(d0, d1)| mtime >= d0 && mtime < d1).map(|_| mtime),
    }
}

fn since(name: &[u16], mtime: f64) -> Js {
    match (shown_at(name, mtime), day_of(name)) {
        (Some(t), _) => cat![age(time::now_ms() - t), " ago"],
        (None, Some(n)) => cat!["on ", n.text],
        (None, None) => text::j("at a time nothing says"),
    }
}

fn tie_of(name: &[u16], mtime: f64, at: f64) -> f64 {
    shown_at(name, mtime).or_else(|| day_of(name).and_then(|n| n.span.map(|s| s.0))).unwrap_or(at)
}

/// `/\d{2}h\d{2}-(\d{1,4})-/`
fn number_in(n: &[u16]) -> Option<Js> {
    (0..n.len()).find_map(|i| {
        let head = n.get(i..i + 6)?;
        let shape = head.iter().enumerate().all(|(k, &c)| match k {
            2 => c == u16::from(b'h'),
            5 => c == u16::from(b'-'),
            _ => digit(c),
        });
        if !shape {
            return None;
        }
        let (d, end) = digits(n, i + 6);
        ((1..=4).contains(&d.len()) && is(n, end, '-')).then(|| d.to_vec())
    })
}

struct Letter {
    name: Js,
    at: f64,
    mt: f64,
}

struct Claimed {
    w: Js,
    f: Js,
    tie: f64,
}

/// One leading and one trailing backquote taken off.
fn unquoted(s: &[u16]) -> &[u16] {
    let q = u16::from(b'`');
    let s = s.strip_prefix(&[q]).unwrap_or(s);
    s.strip_suffix(&[q]).unwrap_or(s)
}

/// `/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/`: the lines between.
fn front_matter(t: &[u16]) -> Option<&[u16]> {
    let dashes = text::j("---");
    let rest = t.strip_prefix(dashes.as_slice())?;
    let rest = rest.strip_prefix(&[13u16]).unwrap_or(rest);
    let body = rest.strip_prefix(&[10u16])?;
    (0..body.len()).find_map(|i| {
        let at = body.get(i..)?;
        let at = at.strip_prefix(&[13u16]).unwrap_or(at);
        let after = at.strip_prefix(&[10u16])?.strip_prefix(dashes.as_slice())?;
        let closed = after.is_empty() || after.first() == Some(&10) || after.starts_with(&[13, 10]);
        closed.then(|| body.get(..i).unwrap_or_default())
    })
}

/// What `/^(?:\*\*)?Answers:(?:\*\*)?[ \t]*(.+?)[ \t]*$/gm` captures, line by line.
fn answers(body: &[u16]) -> Vec<Js> {
    let stars = text::j("**");
    let blank = |c: u16| c == 32 || c == 9;
    body.split(|&c| is_end(c))
        .filter_map(|line| {
            let line = line.strip_prefix(stars.as_slice()).unwrap_or(line);
            let rest = line.strip_prefix(text::j("Answers:").as_slice())?;
            let rest = rest.strip_prefix(stars.as_slice()).filter(|r| !r.is_empty()).unwrap_or(rest);
            let from = rest.iter().position(|&c| !blank(c))?;
            let to = rest.iter().rposition(|&c| !blank(c))? + 1;
            rest.get(from..to).map(<[u16]>::to_vec)
        })
        .collect()
}

/// `^(\d{1,4}|\S+\.md)$`
fn claim_word(w: &[u16]) -> bool {
    let number = (1..=4).contains(&w.len()) && w.iter().all(|&c| digit(c));
    let file = w.len() > 3 && text::ends_with(w, ".md") && !w.iter().any(|&c| text::is_space(c));
    number || file
}

/// The newest thing in a channel folder: its time, or why it could not be read.
fn newest(dir: &[u16]) -> (f64, Option<Js>) {
    let mut best = 0.0f64;
    let listed = match files::list(dir) {
        Ok(l) => l,
        Err(e) => return (0.0, Some(text::j(code(&e)))),
    };
    for f in listed.iter().filter(|f| !text::starts_with(f, ".")) {
        match files::stat(&join(dir, f)) {
            Ok(m) => best = best.max(mtime_of(&m)),
            Err(e) => return (0.0, Some(text::j(code(&e)))),
        }
    }
    (best, None)
}

impl Boot {
    // ── 5b. cross-project channels ──────────────────────────────────────────────────────────────────────────────────

    pub fn channels(&mut self) {
        let root = under(&self.root, &["exchange"]);
        let mut peers: Vec<Js> = Vec::new();
        match typed_entries(&root) {
            Ok(l) => peers = l.into_iter().filter(|(_, k)| *k == Kind::Dir).map(|(n, _)| n).collect(),
            Err("ENOENT") => {
                let says = cat!["no exchange/ directory at ", &root, " - this project has no channels"];
                self.row("channel", OK, says, &[]);
            }
            Err(e) => {
                let says = cat!["exchange/ could not be read (", e, ") - this project's channels CANNOT BE SEEN, which is not the same as having none"];
                self.row("channel", WARN, says, &[]);
            }
        }
        let state = doc_json(&under(&self.root, &[".boot-state.json"]));
        let named = state.as_ref().and_then(|s| s.at("namedLetters")).filter(|v| v.truthy());
        for peer in peers {
            self.channel(&root, &peer, named);
        }
    }

    fn channel(&mut self, root: &[u16], peer: &[u16], named: Option<&Value>) {
        let label = cat!["channel:", peer];
        let folder = join(root, peer);
        let (in_dir, out_dir) = (join(&folder, &text::j("in")), join(&folder, &text::j("out")));
        let (inb, inb_err) = newest(&in_dir);
        let (outb, outb_err) = newest(&out_dir);
        let absent = |e: &Option<Js>| e.as_ref().is_some_and(|e| text::eq(e, "ENOENT"));
        if absent(&inb_err) && absent(&outb_err) {
            // letters at the top and neither in/ nor out/: said, never skipped as no channel
            let mut letters: Vec<Js> = match typed_entries(&folder) {
                Ok(l) => l
                    .into_iter()
                    .filter(|(n, k)| {
                        let file = *k == Kind::File || (*k == Kind::Link && files::stat(&join(&folder, n)).is_ok_and(|m| m.is_file()));
                        file && name_date(n).is_some() && (text::ends_with(n, ".md") || text::ends_with(n, ".txt"))
                    })
                    .map(|(n, _)| n)
                    .collect(),
                Err(e) => vec![cat!["(", e, ")"]],
            };
            if !letters.is_empty() {
                letters.sort();
                let says = cat![
                    letters.len(),
                    " letter(s) at the top of exchange/",
                    peer,
                    "/ and neither in/ nor out/ - read as no channel, so nobody can say whether they are answered (newest name: ",
                    letters.last().cloned().unwrap_or_default(),
                    ")"
                ];
                self.push(Row::new(&label, WARN, says, Vec::new()));
            }
            return;
        }
        if let (Some(why), Some(_)) = (&inb_err, &outb_err) {
            let says = cat!["CANNOT SAY whether mail here is answered - the channel directory could not be read (", why, ") - this is NOT the same as having no mail"];
            self.push(Row::new(&label, WARN, says, vec![text::j("unreadable")]));
            return;
        }
        if inb == 0.0 && outb == 0.0 {
            return;
        }
        let stamp_of = |name: &[u16], mtime: f64| name_date(name).unwrap_or(mtime);
        let mut answered: Vec<Js> = Vec::new();
        let mut claims: Vec<Claimed> = Vec::new();
        let mut out_max = 0.0f64;
        // (name, mtime, tie)
        let mut out_last: Option<(Js, f64, f64)> = None;
        let mut unread = 0i64;
        match files::list(&out_dir) {
            Ok(listed) => {
                for f in listed.into_iter().filter(|f| !text::starts_with(f, ".")) {
                    let path = join(&out_dir, &f);
                    let Ok(txt) = read_doc_text(&path) else {
                        unread += 1;
                        continue;
                    };
                    let omt = mtime(&path).unwrap_or(0.0);
                    let st = stamp_of(&f, omt);
                    let tie = tie_of(&f, omt, st);
                    if st > out_max || (st > 0.0 && st == out_max && out_last.as_ref().is_some_and(|l| tie > l.2)) {
                        out_max = st;
                        out_last = Some((f.clone(), omt, tie));
                    }
                    // what the reply says it answers
                    for said in front_matter(&txt).map(answers).unwrap_or_default() {
                        for n in said.split(|&c| text::is_space(c) || c == u16::from(b',')).filter(|n| !n.is_empty()) {
                            answered.push(unquoted(n).to_vec());
                        }
                        for part in text::split(&said, ',') {
                            let trimmed = text::trim(part);
                            let words: Vec<&[u16]> = trimmed.split(|&c| text::is_space(c)).filter(|w| !w.is_empty()).map(unquoted).collect();
                            if !words.is_empty() && words.iter().all(|w| claim_word(w)) {
                                for w in words.iter().filter(|w| !text::ends_with(w, ".md")) {
                                    claims.push(Claimed { w: w.to_vec(), f: f.clone(), tie });
                                }
                            }
                        }
                    }
                }
            }
            Err(_) => unread = -1,
        }
        let mut open: Vec<Letter> = Vec::new();
        let mut legacy: Vec<Letter> = Vec::new();
        let mut newest_letter: Option<(Js, f64)> = None;
        let mut blind = None;
        match files::list(&in_dir) {
            Ok(listed) => {
                for f in listed.into_iter().filter(|f| !text::starts_with(f, ".")) {
                    let mt = mtime(&join(&in_dir, &f)).unwrap_or(0.0);
                    let at = stamp_of(&f, mt);
                    if newest_letter.as_ref().is_none_or(|n| at > n.1) {
                        newest_letter = Some((f.clone(), at));
                    }
                    if at < convention_day() {
                        if at > out_max {
                            legacy.push(Letter { name: f, at, mt });
                        }
                        continue;
                    }
                    if !answered.contains(&f) {
                        open.push(Letter { name: f, at, mt });
                    }
                }
            }
            Err(e) => blind = Some(cat!["in/ could not be read (", code(&e), ")"]),
        }
        // the one waiting LONGEST first
        let by_wait = |a: &Letter, b: &Letter| a.at.total_cmp(&b.at).then_with(|| tie_of(&a.name, a.mt, a.at).total_cmp(&tie_of(&b.name, b.mt, b.at)));
        open.sort_by(by_wait);
        legacy.sort_by(by_wait);
        let dated = " (by date: this predates the Answers: convention)";

        let named_here = named.and_then(|n| key(n, &label));
        let named_of = |n: &[u16]| named_here.and_then(|h| key(h, n)).filter(|v| v.truthy());
        let open_new: Vec<&Letter> = open.iter().filter(|o| named_of(&o.name).is_none()).collect();
        let open_named: Vec<&Letter> = open.iter().filter(|o| named_of(&o.name).is_some()).collect();
        let named_note = open_named.first().and_then(|o| Some((o, named_of(&o.name)?))).map(|(o, first)| {
            let which = if open_named.len() == 1 { o.name.clone() } else { cat![open_named.len(), " letters"] };
            let say = |k: &str, n: usize| first.at(k).filter(|v| v.truthy()).map_or_else(Js::new, |v| cut(&tpl(Some(v)), n));
            cat![which, " NAMED at a close (", say("at", 10), ": \"", say("why", 80), "\")"]
        });
        let letters: Vec<Js> = open.iter().map(|o| o.name.clone()).collect();

        let mut row = if blind.is_some() || unread != 0 {
            let why = blind.unwrap_or_else(|| {
                if unread < 0 {
                    text::j("out/ could not be listed")
                } else {
                    cat![unread, " repl(y/ies) could not be read"]
                }
            });
            Row::new(&label, WARN, cat!["CANNOT SAY whether mail here is answered - ", why], vec![text::j("unreadable")])
        } else if let Some(first) = open_new.first() {
            let when = |o: &Letter| tie_of(&o.name, o.mt, o.at);
            let now = time::now_ms();
            let mut past: Vec<&&Letter> = open_new.iter().filter(|o| when(o) <= now + 120_000.0).collect();
            past.sort_by(|a, b| when(b).total_cmp(&when(a)));
            let newest = match past.first() {
                Some(last) if !std::ptr::eq(**last, *first) => cat![", the newest ", &last.name, ", ", since(&last.name, last.mt)],
                _ => Js::new(),
            };
            // a reply gave a letter's number where its file name is asked
            let mut meant: Vec<(&Claimed, &Letter)> = claims
                .iter()
                .filter_map(|c| {
                    let letter = open_new.iter().find(|o| number_in(&o.name).as_ref() == Some(&c.w) && when(o) <= c.tie)?;
                    Some((c, *letter))
                })
                .collect();
            meant.sort_by(|a, b| b.0.tie.total_cmp(&a.0.tie));
            let meant_note = meant.first().map_or_else(Js::new, |(c, letter)| {
                let more = if meant.len() > 1 { cat![" (+", meant.len() - 1, " more)"] } else { Js::new() };
                cat![" - ◦ \"Answers: ", &c.w, "\" in out/", &c.f, ": if that is ", &letter.name, ", write its file name there", more]
            });
            let more = if open_new.len() > 1 { cat![" (+", open_new.len() - 1, " more unnamed by any reply", newest, ")"] } else { Js::new() };
            let named = named_note.as_ref().map_or_else(Js::new, |n| cat![" - ◦ ", n]);
            let says = cat!["UNANSWERED - ", &first.name, " arrived ", since(&first.name, first.mt), more, meant_note, named];
            let mut row = Row::new(&label, WARN, says, vec![cat!["unanswered:", &first.name]]);
            row.letters = Some(Some(letters));
            row
        } else if let Some(first) = legacy.first() {
            let more = if legacy.len() > 1 { cat![" (+", legacy.len() - 1, " more on the old rule)"] } else { Js::new() };
            let says = cat!["UNANSWERED - ", &first.name, " arrived ", since(&first.name, first.mt), dated, more];
            let mut row = Row::new(&label, WARN, says, vec![cat!["unanswered:", &first.name]]);
            row.letters = Some(Some(letters));
            row
        } else if !open_named.is_empty() {
            let mut row = Row::new(&label, OK, cat!["◦ unanswered, and ", named_note.unwrap_or_default(), " - only a new letter gates"], Vec::new());
            row.letters = Some(Some(letters));
            row
        } else {
            let last = match &out_last {
                Some((name, mt, _)) => since(name, *mt),
                None => cat![age(time::now_ms() - outb), " ago"],
            };
            let to = newest_letter.map_or_else(Js::new, |(name, at)| {
                let how = if answered.contains(&name) { " (it says so)" } else if at < convention_day() { dated } else { "" };
                cat![", to ", name, how]
            });
            Row::new(&label, OK, cat!["answered - last reply ", last, to], Vec::new())
        };
        row.label = label;
        self.push(row);
    }

    // ── 5b'. briefs left at the root ────────────────────────────────────────────────────────────────────────────────

    pub fn briefs(&mut self) {
        let mut why = None;
        let lead = text::j("BRIEF-from-");
        let names: Vec<Js> = match files::list(&self.root) {
            Ok(l) => l
                .into_iter()
                .filter(|f| f.starts_with(&lead) && text::ends_with(f, ".md") && f.len() > lead.len() + 3 && !f.iter().any(|&c| is_end(c)))
                .collect(),
            Err(e) => {
                why = Some(text::j(code(&e)));
                Vec::new()
            }
        };
        let reply = |f: &[u16]| cat!["REPLY-to-", f.get(lead.len()..).unwrap_or_default()];
        let at = |f: &[u16]| mtime(&join(&self.root, f)).unwrap_or_else(time::now_ms);
        // answered: a reply at least as new as the brief
        let mut open: Vec<Js> = names.iter().filter(|f| !exists(&join(&self.root, &reply(f))) || at(&reply(f)) < at(f)).cloned().collect();
        open.sort_by(|x, y| at(x).total_cmp(&at(y)));
        if let Some(why) = why {
            self.row("briefs", WARN, cat!["the repo root could not be listed (", why, ") - a brief left there CANNOT BE SEEN"], &[]);
        } else if let Some(first) = open.first() {
            let more = if open.len() > 1 { cat![" (+", open.len() - 1, " more)"] } else { Js::new() };
            let says = cat!["UNANSWERED - ", first, " left at the root ", age(time::now_ms() - at(first)), " ago", more, " - its writer reads ", reply(first)];
            let causes = open.iter().map(|f| cat!["unanswered:", f]).collect();
            self.row_causes("briefs", WARN, says, causes);
        } else if !names.is_empty() {
            self.row("briefs", OK, cat![names.len(), " brief(s) at the root, each answered beside it"], &[]);
        } else {
            self.row("briefs", OK, text::j("no brief left at the root"), &[]);
        }
    }
}
