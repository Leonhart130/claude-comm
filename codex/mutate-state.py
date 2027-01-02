#!/usr/bin/env python3
"""python3 -I mutate-state.py [words of a title...]      undoes each condition of state.mjs alone: test-state.sh, or else test-state-bridge.py, must redden
each time; LANES (4) at once; HALF=0 or 1: one mutant in two. Exit 0 when all do, and the file as it is stays green on both."""
import os,subprocess,sys,tempfile
from concurrent.futures import ThreadPoolExecutor
H=os.path.dirname(os.path.abspath(__file__)); S=open(f"{H}/state.mjs",encoding="utf8").read()
M=[('shell is rest','|| x.status === "shell"',''),('busy claude','if (some((x) => x.state === "busy"))','if (false)'),('dialog','if (some((x) => x.waiting))','if (false)'),('no session','if (!t.length) return hidden()','if (false) return hidden()'),('a Claude in the sandbox','return hidden() ? ["inconnu", BLIND] : ["ferme"]','return ["ferme"]'),
('a dialog beside one at rest','if (t.every(rests))','if (t.some(rests))'),("the caller's own name",'delete env.CLAUDE_COMM_AGENT;',''),('the bus that says nothing','if (!w || !Array.isArray(w.turns)) return ["inconnu"','if (!w || !Array.isArray(w.turns)) return ["ferme"'),
('two at rest: said','t.length > 1 ? `${t.length} fenêtres ouvertes sous ce nom : une seule lira` : ""','""'),("the runtime's own words",'pids, String(t.find((x) => !rests(x)).why || "")]','pids]'),('not a window','|| (!server && argv.slice(1).some((w) => NOT_A_WINDOW.has(w)))',''),
('the deepest folder','y[1].length - x[1].length','x[1].length - y[1].length'),('the root holds itself alone','p === ROOT ? d === ROOT : ',''),('a folder below',' || String(d).startsWith(p + sep)))',' || false))'),('a project of its own','return busOf(w.cwd) !== ROOT ?','return false ?'),
('another name','w.as && w.as !== a ? `elle','false ? `elle'),('no name where one is known',': !w.as && named ?',': false ?'),('the one that says its name','if (says.length) best = says',''),('the unnamed window beside the shared server','best = best.filter((w) => !servers.has(w.pid))','{}'),
('two windows','if (best.length > 1)','if (false)'),("a team takes no other window's",'if (TEAM && !servers.has(c.pid) && !stands(c.pid)) r = 0',''),('a Claude leads: no twins','\tif (TEAM) {   // the window','\tif (true) {   // the window'),('the last written','y.m - x.m)[0],','x.m - y.m)[0],'),
('the best rank','w.rank === top), twins','w.rank), twins'),("the leader's folder, a second choice",'o === cfg.leader && !TEAM ? 1 : 0','false ? 1 : 0'),("the leader's folder, in a team",'o === cfg.leader && !TEAM ? 1 : 0','o === cfg.leader ? 1 : 0'),("the shared server: another window's",'&& standing((d) => rank(d) === top)) continue',') {}'),
('as many windows as conversations','.length && standing((d) => rank(d) === top)) continue','.length * 0 && standing((d) => rank(d) === top)) continue'),('one still stands where ours are',' && standing((d) => rank(d) === top)) continue',') continue'),('a window with a lock explains none','!seen.some((c) => c.pid === w.pid) && ',''),
('closed in a team','if (!(TEAM ? open : project.length) ||','if ('),("its window, another's conversation",'|| (!TEAM && T.top === 2)',''),('a closed window','|| (!t && !open))',')'),('no window','return ["ferme", near.length','return ["inconnu", near.length'),
('a window beside that is not its own','near.length ? `une fenêtre','false ? `une fenêtre'),('a folder that cannot be read','if (hidden() || T.wins.some((w) => !w.cwd))','if (hidden())'),('a Codex in the sandbox','if (hidden() || T.wins','if (T.wins'),('its bridge','if (lockedBy(join(ROOT, ".comm", "bridge", `${a}.lock`)) === undefined)','if (false)'),
('several conversations: why',': T.moving ?',': false ?'),('no file yet: why',': T.fresh ?',': false ?'),('born elsewhere: why',': T.elsewhere ?',': false ?'),('a home of its own: why',': T.mine.length && T.mine.every',': false && T.mine.every'),('begun by codex exec','(c.head?.tui ? rank(c.head.cwd) : 0)','(c.head ? rank(c.head.cwd) : 0)'),
('a sub-agent','.filter((c) => !c.head?.sub)',''),('the newest file','m > best.get(id).m','m < best.get(id).m'),('whose lock','.filter((l) => l.pid !== undefined)',''),('no turn','if (!last) return not(FIRST)','if (!last) return ["repos"]'),('a turn runs','if (last.type === "task_started") return ["occupe", "", pids]',''),
('Esc','if (last.type === "turn_aborted")','if (false)'),('a failed turn','failed = !unread ? b.failed : end.done.why &&','failed = !unread ? b.failed : false &&'),('a failure the bridge keeps','!unread ? b.failed :','!unread ? null :'),('a good turn since','const unread = end && end.done.at > Math.max(b.failed?.at || 0, b.goodAt || 0)','const unread = end && !b.failed'),
('its wait is over','failed.next > now && ',''),('a clock gone back',' && failed.next - now < 8 * 86400_000',''),("the limit's own end",'next: resetOf(end) || ','next: '),("the limit's end has passed",'return at > now ? at : null','return at'),('the window that is full','(full.length ? full : ws.slice(0, 1))','ws'),
('rollback is no error','name === "thread_rollback_failed" || ',''),('not steerable is no error',' || name === "active_turn_not_steerable"',''),("an error's name as an object",'info && Object.keys(info)[0]','null'),('refused','if (letters.some((o) => !o.queuedAt && o.tries > 0))','if (false)'),
('seen','.filter((o) => o && !o.seenAt)','.filter((o) => o)'),('words in a text','type = o.type === "event_msg" && o.payload?.type','type = o.payload?.type'),('read to the beginning','if (at > 0 && first < 0) continue','if (at > 0 && first < 0) break'),('a throw','r = ["inconnu", "je n\'ai pas pu tout lire"','r = ["repos", "je n\'ai pas pu tout lire"'),
('a hidden /proc','} catch { return true } }\n\nfunction state','} catch { return false } }\n\nfunction state'),('a name of every object','!own(cfg.agents, agent)','!(agent in cfg.agents)'),('a word too many','|| more !== undefined ',''),('the program nobody can read','["inconnu", `son « program »','["ferme", `son « program »'),
("its own window on the root's conversation",' || T.mine.some((w) => w.pid === t.pid) ? ""',' ? ""'),('its window open, the root reads','T.mine.length ? "ouverte','false ? "ouverte'),('the code','process.exitCode = CODE[s.state]',''),('launched from elsewhere','if (shown) return','if (false) return'),
("what another's window shows",' && !near.includes(w)',''),('a folder that is a link','if (under !== home && ','if (false && '),('just given','if (letters.some((o) => here(o) && (age(o.queuedAt) <= 120_000 || age(last.at) <= 60_000)))','if (false)'),('just given, by its age','age(o.queuedAt) <= 120_000 || ',''),
('its turn has just ended',' || age(last.at) <= 60_000',''),('given to another, closed since','&& o.gave?.some((g) => T.held.has(g.id))',''),('given, never seen','if (letters.some((o) => here(o) && age(o.queuedAt) < UNSEEN))','if (false)'),('given up after an hour',' && age(o.queuedAt) < UNSEEN',''),
('a count in the future','.filter((x) => age(x) >= 0)',''),('when the next go','l[l.length - max] + ms','l[l.length - max]'),('taken by the bridge','(Array.isArray(b.taking) ? b.taking : [])','[]'),('taken, and still in the box','.filter((n) => !names?.includes(n))',''),
("the coming bridge's files",'Array.isArray(o.about) ?','false ?'),("4.2's files",'/^ *read: ','/^ *nothing: '),('no file said','files.length ? files : [null]','files'),('a box nobody can read','e.code === "ENOENT" ? [] : null','[]'),('a letter nobody can read','existsSync(f) ? [{ t: statSync(f).mtimeMs, file: null }] : []','[]'),
('it reads in its place: said','return ["repos", rankOf(','return ["repos", true || rankOf('),("the day's limit",', full(86400_000, lead ? 240 : 80))',')'),("the hour's limit",'Math.max(full(3600_000, lead ? 40 : 20), ','Math.max('),("a leader's hour",'lead ? 40 : 20','20'),
('the day before','gave.filter((x) => age(x) < ms)','gave.slice()'),('no agent named','|| everyone === (agent !== undefined)) ','|| (everyone && agent !== undefined)) '),('the roster and an agent','|| everyone === (agent !== undefined)) ','|| (!everyone && agent === undefined)) '),
('the letters in its box','names = readdirSync(box).filter((n) => n.endsWith(".json"))','names = []'),('half a letter','names = readdirSync(box).filter((n) => n.endsWith(".json"))','names = readdirSync(box)'),('the letters given, not seen','for (const o of openLetters(b)) {','for (const o of []) {'),
# Codex's reviewer (`guardians`, bridge.mjs's text)
('guardian: the rule undone','const reviewers = guardians(','const reviewers = new Set() || guardians('),('guardian: no limit',' && g.born - c.born <= GUARDIAN_MS',''),
("guardian: another process's",'c.pid === g.pid && ',''),('guardian: not one each',' && !had.has(c)',''),('guardian: a guardian explains one',' && !c.head?.guardian && !out.has(c)',''),
('guardian: in the shared server too','guardians(each.filter((c) => !processes().some((p) => p.server && p.pid === c.pid)))','guardians(each)'),('guardian: with its file, takes none','!(g.none || g.head?.guardian)','!g.none'),
('guardian: no birth time is one','const out = new Set(), had = new Set()','for (const l of locks) l.born ||= 1; const out = new Set(), had = new Set()'),
('guardian: born before','c.born <= g.born && g.born - c.born <= GUARDIAN_MS','Math.abs(g.born - c.born) <= GUARDIAN_MS'),("guardian: a sub-agent's explains none",'!c.head?.guardian && ','!c.head?.sub && ')]
def one(cmd,f,**k): r=subprocess.run(cmd,env={**os.environ,"STATE":f,"LANES":"2",**k},capture_output=True,text=True,timeout=240); return r.returncode,r.stdout
def play(src,**k):
    with tempfile.NamedTemporaryFile("w",suffix=".mjs",delete=False,encoding="utf8") as f: f.write(src)
    try:
        if subprocess.run(["node","--check",f.name],capture_output=True).returncode: return -1,"✗ it does not parse"
        c,o=one(["bash",f"{H}/test-state.sh"],f.name,**k); return (c,o) if c else one(["python3","-I",f"{H}/test-state-bridge.py"],f.name,**k)
    finally: os.unlink(f.name)
def judge(m):
    t,a,b=m
    if S.count(a)!=1: return False,f"✗ {t}: found {S.count(a)} times"
    c,o=play(S.replace(a,b),FAST="1"); L=[l for l in o.splitlines() if l.startswith("✗")]
    return c>0 and bool(L),("red  " if c>0 and L else "✗ NOT PLAYED " if c else "✗ UNSEEN ")+t+(": "+L[0][2:110] if L else "")
c,o=play(S); print("as it is:",o.strip().splitlines()[-1],flush=True); J=[m for m in M if not sys.argv[1:] or any(w in m[0] for w in sys.argv[1:])]
if os.environ.get("HALF"): J=J[int(os.environ["HALF"])::2]
bad=c!=0
with ThreadPoolExecutor(int(os.environ.get("LANES","4"))) as X:
    for g,l in X.map(judge,J): print(l,flush=True); bad+=not g
print(f"mutants of state: {len(J)}, {bad} not as wanted"); sys.exit(bad!=0 or not J)
