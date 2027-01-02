//! The foundation against what Node 24 printed for the same inputs (measured, not remembered).

use crate::json::{self, Value};
use crate::text::{self, j, lossy};
use crate::{paths, time};

fn round_trip(s: &str, indent: usize) -> Option<String> {
    json::parse(s.as_bytes()).and_then(|v| json::stringify(&v, indent)).map(|t| lossy(&t))
}

#[test]
fn json_orders_and_keeps_keys_as_javascript() {
    assert_eq!(round_trip(r#"{"b":1,"10":2,"2":3,"b":4,"__proto__":5,"01":6}"#, 0).as_deref(), Some(r#"{"2":3,"10":2,"b":4,"__proto__":5,"01":6}"#));
    assert_eq!(round_trip(r#"{"a":[],"b":{},"c":[1,{"d":null}]}"#, 2).as_deref(), Some("{\n  \"a\": [],\n  \"b\": {},\n  \"c\": [\n    1,\n    {\n      \"d\": null\n    }\n  ]\n}"));
    assert_eq!(round_trip("[1e21,1e-7,-0,85.0,1e400,0.000001,123.456,1.5e300]", 0).as_deref(), Some("[1e+21,1e-7,0,85,null,0.000001,123.456,1.5e+300]"));
    assert_eq!(round_trip("\"\\ud83d\\ude00 \\ud83d \u{2028}\\u001b\\/\"", 0).as_deref(), Some("\"\u{1F600} \\ud83d \u{2028}\\u001b/\""));
}

#[test]
fn json_refuses_what_json_parse_refuses() {
    for bad in ["", "\u{FEFF}{}", "{,}", "[1,]", "01", "1.", "{\"a\" 1}", "\"\t\"", "[]x", "tru", "{\"a\":1,}", "+1", "'a'"] {
        assert!(json::parse(bad.as_bytes()).is_none(), "{bad:?}");
    }
    assert!(json::parse(b" \r\n\t{\"a\":\"\xff\"} ").is_some());
}

#[test]
fn a_file_nested_a_million_deep_costs_no_stack() {
    let deep = format!("{}{}", "[".repeat(1_000_000), "]".repeat(1_000_000));
    let v = json::parse(deep.as_bytes());
    assert!(matches!(v, Some(Value::Arr(_))));
    assert!(v.as_ref().is_some_and(|v| json::stringify(v, 0).is_none() && json::string_of(Some(v)).is_none()));
    drop(v);
}

#[test]
fn text_counts_utf16_units() {
    let s = j("ab\u{1F600}cd");
    assert_eq!(text::head(&s, 3).len(), 3);
    assert_eq!(lossy(text::head(&s, 3)), "ab\u{FFFD}");
    assert_eq!(lossy(&text::trim(&j("\u{a0}\u{feff}\u{2028} x \u{3000}"))), "x");
    assert_eq!(lossy(&text::pad_end(&j("é"), 3)), "é  ");
}

#[test]
fn numbers_read_as_number_does() {
    for (s, want) in [(" 0x1F ", 31.0), ("\u{a0}5\u{feff}", 5.0), ("+.5e1", 5.0), ("010", 10.0), ("", 0.0), ("Infinity", f64::INFINITY), ("5.", 5.0)] {
        assert_eq!(text::to_number(&j(s)), want, "{s:?}");
    }
    for s in ["1_0", "-0x1", "inf", "nan", "e5", ".", "1e", "0x", "--1"] {
        assert!(text::to_number(&j(s)).is_nan(), "{s:?}");
    }
}

#[test]
fn paths_are_lexical_as_node_path() {
    let p = |s: &str| lossy(&paths::normalize(&j(s)));
    assert_eq!([p(""), p("a/b/../../.."), p("/a//b/./c/"), p("./"), p("/.."), p("a/")], [".", "..", "/a/b/c/", "./", "/", "a/"]);
    let r = |a: &str, b: &str| lossy(&paths::relative(&j(a), &j(b)));
    assert_eq!([r("/a/b", "/a/c/d"), r("/a", "/a"), r("/", "/x"), r("/a/b", "/")], ["../c/d", "", "x", "../.."]);
    let d = |s: &str| lossy(&paths::dirname(&j(s)));
    assert_eq!([d("/"), d("//a"), d("/a"), d("a"), d("/a/b/"), d("")], ["/", "//", "/", ".", "/a", "."]);
    let b = |s: &str| lossy(&paths::basename(&j(s), ".json"));
    assert_eq!([b("/x/.json"), b("/x/a.json"), b(".json"), b("x/.json/")], [".json", "a", "", ".json"]);
    assert_eq!(lossy(&paths::resolve(&j("/c"), &[&j("/p"), &j("s"), &j("../r.md")])), "/p/r.md");
}

#[test]
fn the_shape_of_a_time() {
    for yes in ["2027-01-01T10:00:00.000Z", "2027-01-01 10:00", "2027-13-40T10:00Z", "2027-01-01T10:00+0100", "2027-01-01 24:00:00"] {
        assert_eq!(time::is_time(&j(yes)), !yes.starts_with("2027-13"), "{yes:?}");
    }
    for no in ["2027-01-01", "2027-01-01T1:0", "2027-01-01T10:00:00.000z", "x2027-01-01T10:00Z", "2027-01-01T25:00"] {
        assert!(!time::is_time(&j(no)), "{no:?}");
    }
}

#[test]
fn a_repeated_hour_is_the_earlier_and_a_skipped_one_is_passed() {
    // no line of the bus prints which of the two it took: the later tools read the instant
    let zone = time::Zone::of_rule("EST5EDT,M3.2.0,M11.1.0").expect("a rule");
    // 2027-11-07 01:30 happens twice, at UTC-4 then UTC-5
    assert_eq!(zone.utc_of(1_825_551_000), 1_825_551_000 + 4 * 3600);
    // 2027-03-14 02:30 does not happen: read at the offset before the change
    assert_eq!(zone.utc_of(1_804_991_400), 1_804_991_400 + 5 * 3600);
}

/// A stream that takes three bytes, says "not now" twice, then goes on; `never` takes nothing at all.
struct Slow {
    got: Vec<u8>,
    turn: usize,
    never: bool,
}
impl std::io::Write for Slow {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
        self.turn += 1;
        if self.never || self.turn % 3 != 0 {
            return Err(std::io::ErrorKind::WouldBlock.into());
        }
        let n = b.len().min(3);
        self.got.extend_from_slice(&b[..n]);
        Ok(n)
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

#[test]
fn a_reader_that_says_not_now_is_waited_for_and_only_so_long() {
    let patience = std::time::Duration::from_millis(200);
    // 3 bytes every 15 ms or more: 150 bytes take far longer than the patience, no gap comes near it
    let all = [b'x'; 150];
    let mut slow = Slow { got: Vec::new(), turn: 0, never: false };
    let from = std::time::Instant::now();
    assert_eq!(crate::say(&mut slow, &all, patience), Ok(()));
    assert_eq!(slow.got, all);
    assert!(from.elapsed() > patience, "the slow reader was not slow");
    let mut never = Slow { got: Vec::new(), turn: 0, never: true };
    let from = std::time::Instant::now();
    assert_eq!(crate::say(&mut never, b"none", patience), Err(0));
    assert!(from.elapsed() >= patience);
}

#[test]
fn a_number_half_way_between_two_spellings_takes_the_even_one() {
    // what Node 24 printed for each: every one is exactly half way, and Rust's own shortest form takes the upper digit
    for (x, want) in [
        (-1227499499910581.25, "-1227499499910581.2"),
        (1442394314637312.25, "1442394314637312.2"),
        (-632941928906752.25, "-632941928906752.2"),
        (596794375405569.25, "596794375405569.2"),
        (2226969334775808.25, "2226969334775808.2"),
        (1780000060937.40625, "1780000060937.4062"),
        (-268805963650479.625, "-268805963650479.62"),
        (0.224292755126953125, "0.22429275512695312"),
        (0.00143146514892578125, "0.0014314651489257812"),
        (0.000061511993408203125, "0.00006151199340820312"),
        (2.9802322387695312e-8, "2.9802322387695312e-8"),
        // half way and already even, and not half way: as before
        (1442394314637312.75, "1442394314637312.8"),
        (0.1, "0.1"),
    ] {
        assert_eq!(text::number(x), want, "{x:e}");
    }
}

#[test]
fn a_text_that_is_no_json_is_placed_as_v8_places_it() {
    // what Node 24 said for each: line and column
    for (text, line, column) in [
        ("", 1, 1), ("{", 1, 2), ("{ not json", 1, 3), ("01", 1, 2), ("1.", 1, 3), ("-x", 1, 2), ("1e+x", 1, 4), ("\"abc", 1, 5),
        ("\"\\q\"", 1, 3), ("\"\\u12G4\"", 1, 6), ("\"\\u123", 1, 7), ("trux", 1, 4), ("[]x", 1, 3), ("{\"a\":}", 1, 6),
        ("{\r\n\"a\":1,\r\n}", 3, 1), ("{\n\r\"a\" 1}", 3, 5), ("{\"\u{2028}\u{1F600}\":1 2}", 1, 10), ("\u{FEFF}{}", 1, 1),
    ] {
        assert_eq!(json::parse_or_where(text.as_bytes()).err(), Some(json::Place { line, column }), "{text:?}");
    }
}

#[test]
fn a_fifth_part_of_a_time_is_no_date_as_for_v8() {
    // what Node 24 said of each
    for (s, date) in [
        ("2025-01-01 01:02:03:004:005:", false), ("2025-01-01 01:02:03:004:", true), ("2025-01-01 01:02:03:004.5", true),
        ("2025-01-01 01:02:03:004:5", false), ("2025-01-01 01:02:03:004::", false), ("2025-01-01 01:02:03.004.5", false),
    ] {
        assert_eq!(time::is_time(&text::j(s)), date, "{s}");
    }
}

/// The published vectors (FIPS 180), and a length that needs a second block for its padding.
#[test]
fn sha1_vectors() {
    use crate::sha1::sha1_hex;
    assert_eq!(sha1_hex(b""), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
    assert_eq!(sha1_hex(b"abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
    assert_eq!(sha1_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"), "84983e441c3bd26ebaae4aa1f95129e5e54670f1");
    assert_eq!(sha1_hex(&[b'a'; 1000]), "291e9a6c66994949b57ba5e650361e98fc36b1ba");
}

fn shell(script: &str, words: &[&str], limit_ms: u64) -> (crate::procs::Done, std::time::Duration) {
    let mut c = std::process::Command::new("/bin/sh");
    c.args(["-c", script, "sh"]).args(words);
    let from = std::time::Instant::now();
    let done = crate::procs::spawn_sync(c, crate::procs::Limits::read(std::time::Duration::from_millis(limit_ms)));
    (done, from.elapsed())
}

/// Past the limit a program ends on TERM; one that ignores TERM is killed after the grace.
#[test]
fn a_program_past_its_limit_is_ended() {
    let (done, took) = shell("exec sleep 6", &[], 100);
    assert_eq!((done.signal, done.error), (Some("SIGTERM"), Some("ETIMEDOUT")));
    assert!(took.as_millis() < 1500, "{took:?}");
    let (done, took) = shell("trap '' TERM; exec sleep 6", &[], 100);
    assert_eq!((done.signal, done.error), (Some("SIGKILL"), Some("ETIMEDOUT")));
    assert!((2000..4000).contains(&took.as_millis()), "{took:?}");
    assert!(!crate::procs::terminate(0_u32) && !crate::procs::terminate(-1_i64));
}

/// `maxBuffer` is of both streams together: one byte over it, and one byte less.
#[test]
fn the_output_cap_counts_both_streams() {
    let script = "head -c $1 /dev/zero; head -c $2 /dev/zero >&2";
    assert_eq!(shell(script, &["524289", "524288"], 5000).0.error, Some("ENOBUFS"));
    assert_eq!(shell(script, &["524288", "524288"], 5000).0.error, None);
}

/// An install replaces the program by rename while it runs: `own` then starts what is at the path. Without a replacement
/// (the control) it starts the program itself. The child is a copy of this test program, and replaces are symlinks to sh.
#[test]
fn own_finds_the_program_after_it_is_replaced() {
    use std::{fs, path::PathBuf};
    if let Some(dir) = std::env::var_os("TOOLBOX_ARM_OWN") {
        let dir = PathBuf::from(dir);
        for _ in 0..500 {
            if dir.join("go").exists() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        let said = crate::ours::own("zzznone").current_dir(&dir).output();
        println!("OWN:{}", said.map_or_else(|e| e.to_string(), |o| String::from_utf8_lossy(&o.stdout).replace('\n', " ")));
        return;
    }
    let me = std::env::current_exe().unwrap_or_default();
    let dir = me.with_file_name(format!("arm-own-{}", std::process::id()));
    let run = |replaced: bool| {
        let _ = fs::remove_dir_all(&dir);
        assert!(fs::create_dir_all(&dir).is_ok() && fs::write(dir.join("zzznone"), "echo new\n").is_ok());
        let program = dir.join("prog");
        assert!(fs::hard_link(&me, &program).or_else(|_| fs::copy(&me, &program).map(|_| ())).is_ok());
        let mut c = std::process::Command::new(&program);
        c.args(["--exact", "tests::own_finds_the_program_after_it_is_replaced", "--nocapture"]).env("TOOLBOX_ARM_OWN", &dir);
        let child = c.stdout(std::process::Stdio::piped()).spawn();
        if replaced {
            assert!(std::os::unix::fs::symlink("/bin/sh", dir.join("new")).is_ok() && fs::rename(dir.join("new"), &program).is_ok());
        }
        assert!(fs::write(dir.join("go"), "").is_ok());
        let out = child.and_then(|c| c.wait_with_output()).map(|o| String::from_utf8_lossy(&o.stdout).into_owned());
        out.unwrap_or_default()
    };
    let after = run(true);
    assert!(after.contains("OWN:new"), "{after}");
    let control = run(false);
    assert!(control.contains("OWN:") && control.contains("running 0 tests"), "{control}");
    let _ = fs::remove_dir_all(&dir);
}
