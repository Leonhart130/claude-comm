//! The plan's use as the watch judges it (bin/watch.mjs `usageCauses`): the thresholds of `me` passed on a fresh
//! reading, or a window seen over that has since reset.

use super::sources::minutes;
use super::{Apply, Cause, Pace, State};
use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::usage::{self, MAX_AGE_MS};
use crate::{files, registry, Fail};

/// A usage window is a new one only when its `resets_at` moved by more than this.
const RESET_MOVE_MS: f64 = 5.0 * 60_000.0;
/// A reading this old while an agent works is a blind source.
const STALE_USAGE_MS: f64 = 2.0 * 3_600_000.0;
/// usage.mjs's windows: our name, and the reading's key.
const WINDOWS: [(&str, &str); 2] = [("session", "five_hour"), ("week", "seven_day")];

fn finite(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Num(n)) if n.is_finite() => Some(*n),
        _ => None,
    }
}

/// `String(v)`, or what JavaScript throws.
fn shown(v: Option<&Value>) -> Result<Js, Fail> {
    registry::string(v)
}

/// `Math.round`, whose `-0` prints as `0`.
fn round(v: Option<&Value>) -> f64 {
    text::round(registry::number(v))
}

/// The causes, and `failed` for a source that was read and does not feed: counted beside what the clock said. `old_min`
/// is given the age, in minutes, of a reading too old to judge a threshold.
pub fn causes(thresholds: [Option<f64>; 2], st: &State, now: f64, old_min: &mut Option<f64>, busy_now: impl FnOnce() -> Vec<Js>) -> Result<(Vec<Cause>, Option<Fail>), Fail> {
    let mut out = Vec::new();
    let mut stale = None;
    let path = usage::usage_path();
    let bytes = files::read(&path)?;
    let Some(r) = json::parse(&bytes) else { return Err(Fail::coded(cat![path, " is not JSON"], "EPARSE")) };
    let at = finite(r.at("at"));
    let (true, Some(at)) = (matches!(r.at("v"), Some(Value::Num(v)) if *v == 1.0), at) else {
        return Err(Fail::coded(cat![path, " is not a usage reading"], "ESHAPE"));
    };
    let age = now - at;
    if age < -60_000.0 {
        return Err(Fail::coded(cat![path, " is dated in the future (", minutes(-age), " min)"], "EFUTURE"));
    }
    // a reading older than 30 min is no cause, and every line says so; a reset is judged by the clock, first
    let fresh = age <= MAX_AGE_MS;
    if !fresh {
        *old_min = Some(minutes(age));
    }
    for ((key, window), threshold) in WINDOWS.into_iter().zip(thresholds) {
        let x = r.at(window);
        let seen = st.over(key).filter(|o| matches!(o, Value::Obj(_)) && finite(o.at("resets_at")).is_some());
        let moved = |was: f64| x.and_then(|x| finite(x.at("resets_at"))).is_some_and(|r| (r - was).abs() * 1000.0 > RESET_MOVE_MS);
        let was = seen.and_then(|s| finite(s.at("resets_at")));
        if let (Some(seen), Some(was)) = (seen, was.filter(|&was| now >= was * 1000.0 || moved(was))) {
            let thing = cat!["the ", text::j(key), " window reset (it was at ", round(seen.at("pct")), " %, threshold ", shown(seen.at("T"))?, " %)"];
            out.push(Cause {
                kind: "USAGE RESET",
                pace: Pace::Never,
                key: Some(cat!["usage-reset|", text::j(key), "|", was]),
                short: Some(text::j(key)),
                thing,
                since: Some(was * 1000.0),
                apply: Apply::DeleteOver(key),
                ..Cause::default()
            });
            continue;
        }
        let Some(x) = x else { continue };
        let (Some(threshold), Some(pct)) = (threshold.filter(|_| fresh), finite(x.at("pct"))) else { continue };
        let resets = x.at("resets_at");
        let truthy = json::truthy(resets);
        if pct < threshold || (truthy && registry::number(resets) * 1000.0 <= now) {
            continue;
        }
        // the same window: a `resets_at` that wobbles by seconds keeps the key it had
        let kept = was.filter(|_| finite(resets).is_some()).map(Value::Num);
        let copy = |v: &Value| json::stringify(v, 0).and_then(|s| registry::parsed(text::lossy(&s).as_bytes()));
        let rs = match kept {
            Some(rs) => rs,
            None => resets.filter(|v| !matches!(v, Value::Null)).and_then(copy).unwrap_or(Value::Null),
        };
        let mut thing = cat!["the ", text::j(key), " is at ", text::round(pct), " % and the threshold is ", threshold, " %"];
        if truthy {
            thing = cat![thing, ", it resets at ", super::hm(registry::number(resets) * 1000.0)];
        }
        let apply = match finite(Some(&rs)) {
            Some(rs) if rs != 0.0 => Apply::SetOver(key, rs, pct, threshold),
            _ => Apply::Nothing,
        };
        out.push(Cause {
            kind: "USAGE",
            pace: Pace::Never,
            key: Some(cat!["usage|", text::j(key), "|", shown(Some(&rs))?, "|", threshold]),
            short: Some(text::j(key)),
            thing,
            since: Some(at),
            apply,
            ..Cause::default()
        });
    }
    // then a reading too old while an agent works is a blind source
    if !fresh && age > STALE_USAGE_MS {
        let busy = busy_now();
        if !busy.is_empty() {
            let quoted: Vec<Js> = busy.iter().map(|a| cat!["'", a, "'"]).collect();
            let why = cat!["the usage reading is ", minutes(age), " min old while ", text::join(&quoted, ", "), " works: a source that no longer feeds"];
            stale = Some(Fail::coded(why, "ESTALE"));
        }
    }
    Ok((out, stale))
}

/// `s.over[key] = { resets_at, pct, T }`
pub fn over_value(resets_at: f64, pct: f64, threshold: f64) -> Value {
    let mut o = Obj::new();
    o.put("resets_at", Value::Num(resets_at));
    o.put("pct", Value::Num(pct));
    o.put("T", Value::Num(threshold));
    Value::Obj(o)
}
