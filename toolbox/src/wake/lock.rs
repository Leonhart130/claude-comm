//! ONE TYPIST AT A WINDOW: a file per window in the user's runtime folder, published whole by `link` or not at all, the same
//! path and text as the Node's, so that a ring of either excludes a ring of the other (`holdKeyboard`, `claimFile`).

use crate::json::{self, Obj, Value};
use crate::text::{self, Js};
use crate::{files, paths, procs, registry, time};

/// Longer than any typist can be.
pub const HOLD_MAX_MS: f64 = 120_000.0;

/// A claimed file: removed when this goes, if it still holds what was written.
#[derive(Debug)]
pub struct Held {
    file: Option<(Js, Js)>,
}

impl Held {
    fn unguarded() -> Held {
        Held { file: None }
    }
}

impl Drop for Held {
    fn drop(&mut self) {
        if let Some((file, body)) = &self.file {
            if files::read_text(file).is_ok_and(|now| now == *body) {
                let _ = files::remove(file);
            }
        }
    }
}

/// `holder`: what the one who has it said it was doing.
pub type Claim = Result<Held, Js>;

fn alive(h: &Value, max_ms: f64) -> bool {
    let Some(pid) = h.at("pid").filter(|p| p.truthy()) else { return false };
    if time::now_ms() - registry::number(h.at("at")) >= max_ms {
        return false;
    }
    let tick = json::string_of(Some(pid)).and_then(|p| procs::start_tick(&text::lossy(&p)));
    tick.is_some_and(|t| h.at("tick").is_some_and(|said| said.is(&t)))
}

fn link(from: &[u16], to: &[u16]) -> Result<(), std::io::ErrorKind> {
    std::fs::hard_link(files::os(from), files::os(to)).map_err(|e| e.kind())
}

/// Claim `file`, or say who has it.
pub fn claim_file(file: &[u16], what: &[u16], max_ms: f64) -> Claim {
    let pid = std::process::id();
    let mut o = Obj::new();
    o.put("pid", Value::Num(f64::from(pid)));
    o.put("tick", procs::start_tick(&pid.to_string()).map_or(Value::Null, |t| Value::Str(text::j(&t))));
    o.put("at", Value::Num(time::now_ms()));
    o.put_str("what", what);
    let Some(body) = json::stringify(&Value::Obj(o), 0) else { return Ok(Held::unguarded()) };
    let tmp = cat![file, ".", pid, ".tmp"];
    if files::write(&tmp, &body).is_err() {
        return Ok(Held::unguarded());
    }
    let claimed = (|| {
        for _ in 0..3 {
            match link(&tmp, file) {
                Ok(()) => return Ok(Held { file: Some((file.to_vec(), body.clone())) }),
                Err(std::io::ErrorKind::AlreadyExists) => {}
                Err(_) => return Ok(Held::unguarded()),
            }
            let holder = files::read(file).ok().and_then(|b| json::parse(&b));
            if let Some(h) = holder.filter(|h| alive(h, max_ms)) {
                return Err(json::string_of(h.at("what")).unwrap_or_default());
            }
            let _ = files::remove(file);
        }
        Err(text::j("another typist"))
    })();
    let _ = files::remove(&tmp);
    claimed
}

fn var(name: &str) -> Js {
    std::env::var_os(name).map(|v| files::name(&v)).unwrap_or_default()
}

/// `os.tmpdir()`
pub fn tmp_dir() -> Js {
    let mut dir = ["TMPDIR", "TMP", "TEMP"].iter().map(|v| var(v)).find(|v| !v.is_empty()).unwrap_or_else(|| text::j("/tmp"));
    if dir.len() > 1 && dir.last() == Some(&u16::from(b'/')) {
        dir.pop();
    }
    dir
}

/// The window's keyboard: held, or who is typing there. A folder that cannot be made does not silence the bell.
pub fn hold_keyboard(sock: &[u16], id: &[u16], what: &[u16]) -> Claim {
    let uid = registry::uid().map_or_else(|| text::j("x"), |u| text::j(&u.to_string()));
    let mut base = var(crate::names::RUNTIME_VAR);
    if base.is_empty() {
        base = var("XDG_RUNTIME_DIR");
    }
    if base.is_empty() {
        let user = cat!["/run/user/", uid];
        base = if files::exists(&user) { user } else { tmp_dir() };
    }
    let dir = paths::join(&[&base, &text::j(bus_name!()), &text::j("typing")]);
    if files::mkdirs(&dir).is_err() {
        return Ok(Held::unguarded());
    }
    let name = cat![paths::basename(sock, ""), "-", id, ".json"];
    claim_file(&paths::join(&[&dir, &name]), what, HOLD_MAX_MS)
}
