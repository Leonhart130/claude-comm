//! Linux. Exercise the real detach in a separate copy of this test so the harness never shares its fds.
#![forbid(unsafe_code)]

use std::ffi::OsStr;
use std::fs;
use std::io::Read;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[test]
fn detached_watcher() {
    if std::env::var_os("DETACH_TEST_CHILD").is_some() {
        assert!(fs::read_link("/proc/self/fd/3").unwrap().to_string_lossy().starts_with("pipe:["));
        assert_eq!(fs::read_link("/proc/self/fd/9").unwrap(), std::env::current_dir().unwrap().join("lock"));
        let watcher = r#"
            [ "$1" = 'two words * $x' ] || exit 1
            printf %s "$$" > actual
            : > ready
            n=0
            while [ ! -f release ] && [ "$n" -lt 500 ]; do /bin/sleep 0.01; n=$((n+1)); done
            : > done
        "#;
        toolbox::procs::detach(OsStr::new("/bin/sh"), &["-c", watcher, "watcher", "two words * $x"].map(OsStr::new));
        return;
    }
    for path in ["/usr/bin:/bin", "/no-such-path"] {
        let tmp = Command::new("mktemp").arg("-d").output().unwrap();
        assert!(tmp.status.success());
        let dir = fs::canonicalize(String::from_utf8(tmp.stdout).unwrap().trim_end()).unwrap();
        let until = |name: &str| {
            let deadline = Instant::now() + Duration::from_secs(3);
            while !dir.join(name).exists() {
                assert!(Instant::now() < deadline, "no {name} with PATH={path}");
                std::thread::sleep(Duration::from_millis(10));
            }
        };
        let mut caller = Command::new("/bin/sh")
            .args([
                "-ec",
                r#"
                exec 3>&1 9>lock
                flock -n 9
                PATH="$2" exec "$1" --exact detached_watcher >/dev/null
            "#,
                "sh",
            ])
            .arg(std::env::current_exe().unwrap())
            .arg(path)
            .current_dir(&dir)
            .env("DETACH_TEST_CHILD", "1")
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut pipe = caller.stdout.take().unwrap();
        assert!(caller.wait().unwrap().success());
        until("ready");
        // The caller has exited. Read the live process itself, not the shell that spawned it.
        let pid = fs::read_to_string(dir.join("actual")).unwrap().parse::<u32>().unwrap();
        let stat = fs::read_to_string(format!("/proc/{pid}/stat")).unwrap();
        // Everything after comm (which can contain spaces or parentheses): state, ppid, pgrp, session.
        let mut fields = stat.rsplit_once(") ").unwrap().1.split_whitespace().skip(2);
        let group = fields.next().unwrap().parse::<u32>().unwrap();
        let session = fields.next().unwrap().parse::<u32>().unwrap();
        let (send, recv) = std::sync::mpsc::channel();
        let reader = std::thread::spawn(move || send.send(pipe.read(&mut [0])).unwrap());
        let free = Command::new("flock")
            .args(["-n", "lock", "true"])
            .current_dir(&dir)
            .status()
            .unwrap()
            .success();
        let eof = matches!(recv.recv_timeout(Duration::from_secs(1)), Ok(Ok(0)));
        let alive = !dir.join("done").exists();
        fs::write(dir.join("release"), "").unwrap();
        until("done");
        reader.join().unwrap();
        fs::remove_dir_all(dir).unwrap();
        if path == "/usr/bin:/bin" {
            assert_eq!(session, pid, "setsid must start a new session");
        } else {
            assert_ne!(session, pid, "fallback must exercise the group-only path");
        }
        assert_eq!(group, pid, "the detached child must lead its process group");
        assert!(
            alive && free && eof,
            "PATH={path}, still waiting={alive}, lock 9 free={free}, pipe 3 EOF={eof}"
        );
    }
}
