#!/usr/bin/env python3
"""python3 -I mutate-state.py      undoes each condition of state.mjs alone: test-state.sh must redden each time. Exit 0 when all do, and the file as it is stays green."""
import os,subprocess,sys,tempfile
H=os.path.dirname(os.path.abspath(__file__)); S=open(f"{H}/state.mjs").read()
M=[("shell is rest",'|| x.status === "shell"',''),("busy claude",'if (some((x) => x.state === "busy"))','if (false)'),("dialog",'if (some((x) => x.waiting))','if (false)'),("no session",'if (!t.length) return','if (false) return'),
("the bus that says nothing",'if (!w || !Array.isArray(w.turns)) return ["inconnu"','if (!w || !Array.isArray(w.turns)) return ["ferme"'),("two at rest: said",'t.length > 1 ? `${t.length} fenêtres ouvertes sous ce nom : une seule lira` : ""','""'),
("not a window",'if (!server && argv.slice(1).some((w) => NOT_A_WINDOW.has(w))) continue',''),("the deepest folder",'y[1].length - x[1].length','x[1].length - y[1].length'),("the root holds itself alone",'p === ROOT ? d === ROOT : ',''),
("a folder below",' || d.startsWith(p + sep)',''),("a project of its own",' && busOf(w.cwd) === ROOT',''),("another name",'w.as === a || (!w.as && !named)','true'),("no name where one is known",'(!w.as && !named)','!w.as'),("the one that says its name",'if (mine.some((w) => w.as === a)) mine = mine.filter((w) => w.as === a)',''),
("no window",': ["ferme", "", pids]',': ["inconnu", "", pids]'),("two windows",'if (mine.length > 1)','if (false)'),("its bridge",'if (lockedBy(join(bridge, `${a}.lock`)) === undefined)','if (false)'),
("the shared server",'if (!held.length) held = all.filter','if (false) held = all.filter'),("the shared server, whose",'.filter((c) => c.cwd === w.cwd)',''),("no conversation",'if (!held.length) return ["inconnu"','if (!held.length) return ["repos"'),("two conversations",'if (held.length > 1)','if (false)'),
("whose lock",'lockedBy(join(d, n)) === pid','lockedBy(join(d, n))'),("a sub-agent",'typeof p.source === "object" ? [] : ',''),("no turn",'if (!t) return ["attend"','if (!t) return ["repos"'),("a turn runs",'if (t.type === "task_started") return ["occupe", "", pids]',''),("Esc",'if (t.type === "turn_aborted")','if (false)'),
("a failed turn",'if (t.error && name','if (false && name'),("an error that is none",' && name !== "thread_rollback_failed"',''),("words in a text",'if (o.type === "event_msg" && ["task_started"','if (["task_started"'),("read to the beginning",'if (at > 0 && first < 0) continue','if (at > 0 && first < 0) return null'),
("its own home",'val("CODEX_HOME") || ',''),("a name of every object",'!own(cfg.agents, agent)','!(agent in cfg.agents)'),("a word too many",'|| more ',''),("an option",'|| [project, agent].some((a) => a?.startsWith("-"))',''),("the program nobody can read",'["inconnu", `son "program"','["ferme", `son "program"'),("the code",'process.exitCode = CODE[s.state]','')]
def play(src):
    with tempfile.NamedTemporaryFile("w",suffix=".mjs",delete=False) as f: f.write(src)
    try: r=subprocess.run(["bash",f"{H}/test-state.sh"],env={**os.environ,"STATE":f.name},capture_output=True,text=True,timeout=120); return r.returncode,r.stdout
    finally: os.unlink(f.name)
bad=0
c,o=play(S); print("as it is:",o.strip().splitlines()[-1]); bad+=c!=0
for t,a,b in M:
    if S.count(a)!=1: print(f"✗ {t}: found {S.count(a)} times"); bad+=1; continue
    c,o=play(S.replace(a,b)); L=[l for l in o.splitlines() if l.startswith("✗")]
    print(("red  " if c else "✗ UNSEEN ")+t+(": "+L[0][2:90] if L else "")); bad+=c==0
print(f"mutants of state: {len(M)}, {bad} not as wanted"); sys.exit(bad!=0)
