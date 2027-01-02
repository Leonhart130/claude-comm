#!/usr/bin/env python3
"""python3 -I test-state-bridge.py [words of a title...]      does state.mjs say what the REAL bridge does? Each case: a false window, what
state.mjs says, then one letter put to bridge.mjs (--once, a stub bus, a false codex that only notes the conversation it is given). `repos` or
`occupe` = the bridge gave it; `attend` or `ferme` = it did not. A title with a reason (`but`) may part from it: the reason says why. No real
codex, nothing rung. STATE=<file> judges another copy; OLD=<file> asks that older bridge too, where a Claude leads; LANES (4) at once; FAST=1 stops at the
first red. Last line = the verdict."""
import json, os, shutil, subprocess, sys, tempfile, time, datetime
from concurrent.futures import ThreadPoolExecutor
H=os.path.dirname(os.path.abspath(__file__))
# tempfile.gettempdir() probes by writing a file. Pick and check the parent first, then pin it.
parent=os.path.realpath(os.environ.get("TMPDIR") or os.environ.get("TEMP") or os.environ.get("TMP") or "/tmp")
if subprocess.call(["sh",f"{H}/test-scratch.sh",parent,"TMPDIR"]): sys.exit(2)
D=tempfile.mkdtemp(prefix="state-bridge-",dir=parent)
os.mkdir(f"{D}/bus"); shutil.copy(f"{H}/../bin/session-registry.mjs",f"{D}/bus/"); os.mkdir(f"{D}/nokitty")
for k in ("kitty","kitten"): open(f"{D}/nokitty/{k}","w").write("#!/bin/sh\nexit 1\n"); os.chmod(f"{D}/nokitty/{k}",0o755)
open(f"{D}/bus/wake.mjs","w").write("process.exit(0)\n")
open(f"{D}/bus/comm.mjs","w").write(r'''// stub bus: `hook stop` drains the inbox of CLAUDE_COMM_AGENT; `send` is logged
import { readdirSync, renameSync, mkdirSync, appendFileSync } from "node:fs"
import { join } from "node:path"
const a = process.argv.slice(2), me = process.env.CLAUDE_COMM_AGENT, R = process.cwd()
if (a[0] === "hook") { const d = join(R, ".comm/inbox", me), l = readdirSync(d); mkdirSync(join(R, ".comm/delivered"), { recursive: true }); for (const n of l) renameSync(join(d, n), join(R, ".comm/delivered", n)); if (l.length) console.log(JSON.stringify({ reason: `[claude-comm] ${l.length} message\n  • from 'boss' (x)\n    read: a.md   (relative to you) — x` })) }
if (a[0] === "send") appendFileSync(join(R, "sent.log"), a.join(" ").slice(0, 400) + "\n")
''')
open(f"{D}/fakecodex","w").write(r'''#!/bin/sh
[ -n "$FAKE_REFUSE" ] && { echo refused >&2; exit 1; }
echo "$3" >> "$FAKE_LOG"
'''); os.chmod(f"{D}/fakecodex",0o755)
B={"new":f"{H}/bridge.mjs",**({"old":os.environ["OLD"]} if os.environ.get("OLD") else {})}
STATE=os.environ.get("STATE",f"{H}/state.mjs")
BASE={**os.environ,"PATH":f"{D}/nokitty:{os.environ['PATH']}"}
for k in ("CLAUDE_COMM_AGENT","CLAUDE_PROJECT_DIR","CODEX_HOME"): BASE.pop(k,None)
# a false window opens its reviewer beside each conversation, as the real one (a lock with no file, its id with an f in front, 0.3 s after);
# -<id>: not for that one; @<s>: waits; NOG: none (the shared server's)
PERL=r'''use Fcntl qw(:flock); my ($ready,$home,$ids)=@ARGV; my @h;
sub take { my $f="$home/thread-writer-locks/$_[0].lock"; open my $l,'>',$f or die; flock $l,LOCK_EX; push @h,$l }
for (split /,/,$ids){ if (/^@(.*)/){ select undef,undef,undef,$1; next }
  my $bare=s/^-//; take($_); if (!$bare && !$ENV{NOG}){ select undef,undef,undef,0.3; take("f".substr($_,1)) } }
open my $r,'>',$ready; close $r; sleep 60;'''
open(f"{D}/fake.pl","w").write(PERL)
iso=lambda ago: datetime.datetime.fromtimestamp(time.time()-ago,datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
idn=lambda n:f"{n:08d}-0000-4000-8000-000000000000"
ms=lambda ago:int((time.time()-ago)*1000)
def ev(t,ago=60,**k): return {"timestamp":iso(ago),"type":"event_msg","payload":{"type":t,**k}}
class W:
    def __init__(s,team,k):   # a folder and a home of its own: the cases are played side by side
        s.D=f"{D}/{k}"; s.P=f"{s.D}/proj"; s.H=f"{s.D}/home/.codex"; s.base={**BASE,"HOME":f"{s.D}/home"}
        for d in (f"{s.P}/.comm/bin",f"{s.P}/.comm/bridge",f"{s.P}/.comm/inbox/one",f"{s.P}/one/deep",f"{s.P}/two",f"{s.P}/misc",f"{s.D}/elsewhere"): os.makedirs(d)
        s.mkhome(s.H); shutil.copy(f"{D}/bus/session-registry.mjs",f"{s.P}/.comm/bin/")
        s.conf({"leader":"boss","agents":{"boss":".","one":"one","two":"two"},"program":{"*":"codex"} if team else {"one":"codex","two":"codex"}})
        s.kids=[]; s.n=0; s.st=None; s.args=[]; s.env={}; s.log=f"{s.D}/given"
    def conf(s,c): json.dump(c,open(f"{s.P}/.comm/config.json","w"))
    def mkhome(s,h): os.makedirs(f"{h}/thread-writer-locks"); os.makedirs(f"{h}/sessions/2027/01/02")
    def talk(s,i,cwd,*evs,originator="codex-tui",source="cli",home=None):
        sid=i if isinstance(i,str) else idn(i)
        f=f"{home or s.H}/sessions/2027/01/02/rollout-2027-01-02T00-00-00-{sid}.jsonl"
        open(f,"w").write("".join(json.dumps(x,separators=(",",":"))+"\n" for x in [{"timestamp":iso(9000),"type":"session_meta","payload":{"id":sid,"cwd":cwd,"originator":originator,"source":source}},*evs]))
    def win(s,cwd,*ids,home=None,word=None,**env):
        s.n+=1; r=f"{s.D}/ready{s.n}"; h=home or s.H
        e={**s.base,**env}
        if home: e["CODEX_HOME"]=home
        if word=="app-server": e["NOG"]="1"
        k=subprocess.Popen(["/x/bin/codex",f"{D}/fake.pl",r,h,",".join(idn(i) if isinstance(i,int) else "-"+idn(-int(i)) if i[0]=="-" else i for i in ids)]+([word] if word else []),executable="/usr/bin/perl",cwd=cwd,env=e); s.kids.append(k)
        for _ in range(600):
            if os.path.exists(r): return
            time.sleep(.02)
        raise SystemExit("a false window did not start")
    def state(s):
        r=subprocess.run(["node",STATE,s.P,"one","--json"],capture_output=True,text=True,env=s.base,cwd="/")
        try: o=json.loads(r.stdout); return o["state"],r.returncode,o["why"]
        except Exception: return "?",r.returncode,(r.stdout+r.stderr)[:200]
    def bridge(s,v):
        for f in os.listdir(f"{s.P}/.comm/bridge"):
            if not f.endswith(".lock"): os.unlink(f"{s.P}/.comm/bridge/{f}")
        if s.st is not None: json.dump({"sent":{},"out":[],"hours":{"toClaude":[],"toCodex":[]},"told":{},**s.st},open(f"{s.P}/.comm/bridge/one.json","w"))
        json.dump({"from":"boss","to":"one","ref":"a.md","note":"x"},open(f"{s.P}/.comm/inbox/one/m.json","w"))
        if os.path.exists(s.log): os.unlink(s.log)
        r=subprocess.run(["node",B[v],"--root",s.P,"--agent","one","--home",s.H,"--codex",f"{D}/fakecodex","--bus",f"{D}/bus","--once",*s.args],capture_output=True,text=True,env={**s.base,"FAKE_LOG":s.log,**s.env},cwd="/",timeout=30)
        g=open(s.log).read().split() if os.path.exists(s.log) else []
        L=[l[20:] for l in open(f"{s.P}/.comm/bridge/one.log").read().splitlines()] if os.path.exists(f"{s.P}/.comm/bridge/one.log") else [r.stderr[:150]]
        last=[l for l in L if "bridge " not in l[:8]]
        if not (r.returncode==2 and r.stderr.startswith("✗ bridge: ")) and (r.returncode or not any(l.startswith("bridge ") and " starts: " in l for l in L)): return "DIED",f"exit {r.returncode} {r.stderr[-120:]}"
        return (f"GIVES to {[x[:8] for x in g]}" if g else "gives NOTHING" if any("⏸" in l for l in L) else "SAYS nothing"), (last[-1][:130] if last else "")
    def end(s):
        for k in s.kids: k.kill(); k.wait()
S=[]; CODE={"repos":0,"occupe":10,"attend":11,"ferme":12,"inconnu":13}
def sc(title,want,teams=(False,True),but="",mute=False):   # want: its state where a Claude leads, then in a team (one word: the same). mute: the bridge holds it without a word
    def d(f): S.append((title,f,teams,but,mute,want.split())); return f
    return d
OK=lambda ago=60:(ev("task_started",ago+30),ev("task_complete",ago))
ERR=lambda ago,**k:(ev("task_started",ago+30),ev("task_complete",ago,error={"message":"You've hit your usage limit","codex_error_info":"usage_limit_exceeded"}))
@sc("control: at rest","repos")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1)
@sc("conversation BORN ELSEWHERE, resumed in its window","attend")
def _(w): w.talk(1,f"{w.D}/elsewhere",*OK()); w.win(f"{w.P}/one",1,CLAUDE_COMM_AGENT="one")
@sc("conversation begun by `codex exec`, resumed in its window","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK(),originator="codex_exec",source="exec"); w.win(f"{w.P}/one",1,CLAUDE_COMM_AGENT="one")
@sc("its window has a CODEX_HOME of its own","attend")
def _(w): h=f"{w.D}/h2"; w.mkhome(h); w.talk(1,f"{w.P}/one",*OK(),home=h); w.win(f"{w.P}/one",1,home=h,CLAUDE_COMM_AGENT="one")
@sc("20 messages given within the hour","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1); w.st={"hours":{"toClaude":[],"toCodex":[ms(600)]*20}}
@sc("a letter given 10 min ago, never seen, a turn ended since","attend",mute=True)
def _(w): w.talk(1,f"{w.P}/one",*OK(300)); w.win(f"{w.P}/one",1); w.st={"out":[{"mark":"pont-00000000","at":iso(600),"text":"x","queuedAt":ms(600),"tries":1,"triedAt":ms(600),"gave":[{"id":idn(1),"f":f"{w.H}/sessions/2027/01/02/rollout-2027-01-02T00-00-00-{idn(1)}.jsonl","pos":0,"pid":1}]}]}
@sc("Codex refuses the letter (`codex queue` exits 1)","repos",but="the first refusal cannot be foreseen; `mail` says it a minute later")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1); w.env={"FAKE_REFUSE":"1"}
@sc("held by a failure of ANOTHER conversation (limit, 5 min ago), an older one resumed","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK(7200)); w.win(f"{w.P}/one",1); w.st={"failed":{"at":ms(300),"why":"limit","next":ms(-1500)}}
@sc("its last turn failed 5 min ago","attend")
def _(w): w.talk(1,f"{w.P}/one",*ERR(300)); w.win(f"{w.P}/one",1)
@sc("its last turn failed 2 h ago, the hold is over","repos")
def _(w): w.talk(1,f"{w.P}/one",*ERR(7200)); w.win(f"{w.P}/one",1)
@sc("after Codex refused it once (tries 1, not queued)","attend",mute=True)
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1); w.env={"FAKE_REFUSE":"1"}; w.st={"out":[{"mark":"pont-00000000","at":iso(600),"text":"x","tries":1,"triedAt":ms(5)}]}
@sc("failed 31 min ago, written in the bridge's state, its hold just over","repos")
def _(w): w.talk(1,f"{w.P}/one",*ERR(1860)); w.win(f"{w.P}/one",1); w.st={"failed":{"at":ms(1860),"why":"limit","next":ms(60)}}
@sc("a letter just given, 5 s ago, its turn not begun","occupe",but="one at a time: the next goes once this one is read, seconds later")
def _(w): w.talk(1,f"{w.P}/one",*OK(300)); w.win(f"{w.P}/one",1); w.st={"out":[{"mark":"pont-00000000","at":iso(6),"text":"x","queuedAt":ms(5),"tries":1,"triedAt":ms(5),"gave":[{"id":idn(1),"f":f"{w.H}/sessions/2027/01/02/rollout-2027-01-02T00-00-00-{idn(1)}.jsonl","pos":0,"pid":1}]}]}
@sc("Esc","attend",but="given into the queue, which Codex serves only after the next turn")
def _(w): w.talk(1,f"{w.P}/one",ev("task_started"),ev("turn_aborted",50)); w.win(f"{w.P}/one",1)
@sc("two windows in its folder, both at rest","repos attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1); w.talk(2,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",2)
@sc("two windows, one DECLARES it and rests; the other, written last, was stopped by Esc","attend repos",but="where a Claude leads, given to the last written, into its queue: as after any Esc")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1,CLAUDE_COMM_AGENT="one"); time.sleep(.05); w.talk(2,f"{w.P}/one",ev("task_started"),ev("turn_aborted",50)); w.win(f"{w.P}/one",2)
@sc("window launched at the ROOT, its conversation born in the agent's folder","repos attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(w.P,1)
@sc("window in its folder that declares another name","repos ferme")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1,CLAUDE_COMM_AGENT="two")
@sc("its folder below is a project of its own","repos ferme")
def _(w): os.makedirs(f"{w.P}/one/deep/.comm"); open(f"{w.P}/one/deep/.comm/config.json","w").write("{}"); w.talk(1,f"{w.P}/one/deep",*OK()); w.win(f"{w.P}/one/deep",1)
@sc("no window of its own, a Codex at the root (the leader's folder)","repos ferme")
def _(w): w.talk(1,w.P,*OK()); w.win(w.P,1)
@sc("no window of its own, a Codex in a folder of nobody (<root>/misc)","ferme",but="old: version 4.2 took nobody's folder for the leader's")
def _(w): w.talk(1,f"{w.P}/misc",*OK()); w.win(f"{w.P}/misc",1)
@sc("shared server: its conversation, and one of a folder whose window closed","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.talk(2,f"{w.D}/elsewhere",*OK()); w.win(f"{w.D}/elsewhere",1,2,word="app-server"); w.win(f"{w.P}/one",CLAUDE_COMM_AGENT="one")
@sc("shared server: its conversation, and a window elsewhere with no turn yet","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.D}/elsewhere",1,2,word="app-server"); w.win(f"{w.P}/one",CLAUDE_COMM_AGENT="one"); w.win(f"{w.D}/elsewhere")
@sc("its folder is a link","attend")
def _(w): shutil.rmtree(f"{w.P}/one"); os.makedirs(f"{w.D}/real"); os.symlink(f"{w.D}/real",f"{w.P}/one"); w.talk(1,f"{w.D}/real",*OK()); w.win(f"{w.D}/real",1,CLAUDE_COMM_AGENT="one")
@sc("a turn left open 2 days ago (killed), window resumed since","occupe")
def _(w): w.talk(1,f"{w.P}/one",*OK(200000),ev("task_started",172800)); w.win(f"{w.P}/one",1)
@sc("a turn that sleeps by its own tool for 3 h","occupe")
def _(w): w.talk(1,f"{w.P}/one",ev("task_started"),{"timestamp":iso(50),"type":"response_item","payload":{"type":"function_call","name":"sleep","arguments":"{\"duration_ms\":10800000}","call_id":"c1"}}); w.win(f"{w.P}/one",1)
@sc("codex execpolicy has no window","ferme",but="old: version 4.2 counted execpolicy as a window")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1,word="execpolicy")
@sc("window with a profile named `review` (codex -p review)","ferme")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1,word="review")
@sc("another agent's value in the roster is no path","inconnu",mute=True)
def _(w): w.conf({"leader":"boss","agents":{"boss":".","one":"one","two":7},"program":{"one":"codex"}}); w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1)
@sc("shared server: its conversation alone","repos")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.D}/elsewhere",1,word="app-server"); w.win(f"{w.P}/one",CLAUDE_COMM_AGENT="one")
@sc("shared server: its conversation, its window closed","ferme")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.D}/elsewhere",1,word="app-server")
@sc("shared server: its conversation, and another folder's whose window stands","repos")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.talk(2,f"{w.P}/two",*OK()); w.win(f"{w.D}/elsewhere",1,2,word="app-server"); w.win(f"{w.P}/one",CLAUDE_COMM_AGENT="one"); w.win(f"{w.P}/two",CLAUDE_COMM_AGENT="two")
@sc("shared server: its conversation; a window that says its name, and one that says nothing","attend",teams=(True,))
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.D}/elsewhere",1,word="app-server"); w.win(f"{w.P}/one",CLAUDE_COMM_AGENT="one"); w.win(f"{w.P}/one"); w.st={"named":True}
@sc("shared server: its conversation, and another folder's whose only window shows one of its own","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.talk(2,f"{w.D}/elsewhere",*OK()); w.talk(3,f"{w.D}/elsewhere",*OK()); w.win(f"{w.D}/elsewhere",1,2,word="app-server"); w.win(f"{w.P}/one",CLAUDE_COMM_AGENT="one"); w.win(f"{w.D}/elsewhere",3)
@sc("its window stands, its conversation is shown by the one at the root","repos attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(w.P,1); w.win(f"{w.P}/one",CLAUDE_COMM_AGENT="one")
@sc("its window shows a conversation born at the root","repos attend")
def _(w): w.talk(1,w.P,*OK()); w.win(f"{w.P}/one",1,CLAUDE_COMM_AGENT="one")
@sc("two windows, the last written rests, the other has had no turn","repos attend")
def _(w): w.talk(1,f"{w.P}/one"); w.win(f"{w.P}/one",1); time.sleep(.05); w.talk(2,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",2)
@sc("launched from another folder on its conversation","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.D}/elsewhere",1)
@sc("shared server: its conversation, its window launched from another folder","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.D}/elsewhere",1,word="app-server"); w.win(f"{w.D}/elsewhere")
@sc("launched from another folder on its conversation, a turn runs","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK(300),ev("task_started",20)); w.win(f"{w.D}/elsewhere",1)
@sc("launched from another folder on its conversation, another's window in its folder","repos attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.D}/elsewhere",1); w.win(f"{w.P}/one",CLAUDE_COMM_AGENT="two")
@sc("its folder is a link to another folder of the project","attend",but="old: version 4.2 follows the link and gives; the coming one refuses a folder that is a link")
def _(w): shutil.rmtree(f"{w.P}/one"); os.symlink(f"{w.P}/misc",f"{w.P}/one"); w.talk(1,f"{w.P}/misc",*OK()); w.win(f"{w.P}/misc",1,CLAUDE_COMM_AGENT="one")
@sc("its failed turn's wait is over, the one try was given 5 s ago","occupe",but="one at a time: that one is about to be read")
def _(w): w.talk(1,f"{w.P}/one",*ERR(1860)); w.win(f"{w.P}/one",1); w.st={"failed":{"at":ms(1860),"why":"limit","next":ms(-1500)},"out":[{"mark":"pont-00000000","at":iso(6),"text":"x","queuedAt":ms(5),"tries":1,"triedAt":ms(5),"gave":[{"id":idn(1),"f":f"{w.H}/sessions/2027/01/02/rollout-2027-01-02T00-00-00-{idn(1)}.jsonl","pos":0,"pid":1}]}]}
@sc("no window at all","ferme")
def _(w): pass
@sc("another agent's window alone","ferme")
def _(w): w.talk(2,f"{w.P}/two",*OK()); w.win(f"{w.P}/two",2)
@sc("a window with no conversation yet","attend")
def _(w): w.win(f"{w.P}/one")
@sc("a conversation with no file yet","attend")
def _(w): w.win(f"{w.P}/one",1)
@sc("two conversations in one window","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.talk(2,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1,2)
@sc("a sub-agent's conversation beside its own","repos")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.talk(2,f"{w.P}/one",*OK(),source={"subagent":"x"}); w.win(f"{w.P}/one",1,2)
@sc("a turn runs","occupe")
def _(w): w.talk(1,f"{w.P}/one",*OK(300),ev("task_started",20)); w.win(f"{w.P}/one",1)
@sc("its own window has had no turn, a Codex at rest stands at the root","attend")
def _(w): w.win(f"{w.P}/one",1); w.talk(2,w.P,*OK()); w.win(w.P,2)
@sc("19 messages within the hour, 79 in the day","repos")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1); w.st={"hours":{"toClaude":[],"toCodex":[ms(7200)]*60+[ms(600)]*19}}
@sc("80 messages in the day","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1); w.st={"hours":{"toClaude":[],"toCodex":[ms(7200)]*80}}
@sc("a letter given 2 h ago, never seen, no turn since: given up, the next pass","repos")
def _(w): w.talk(1,f"{w.P}/one",*OK(9000)); w.win(f"{w.P}/one",1); w.st={"out":[{"mark":"pont-00000000","at":iso(7200),"text":"x","queuedAt":ms(7200),"tries":1,"triedAt":ms(7200),"gave":[{"id":idn(1),"f":f"{w.H}/sessions/2027/01/02/rollout-2027-01-02T00-00-00-{idn(1)}.jsonl","pos":0,"pid":1}]}]}
@sc("a failure the bridge keeps, and a good turn since","repos")
def _(w): w.talk(1,f"{w.P}/one",*OK(60)); w.win(f"{w.P}/one",1); w.st={"failed":{"at":ms(300),"why":"limit","next":ms(-1500)}}
@sc("two errors that leave a turn good: active_turn_not_steerable","repos")
def _(w): w.talk(1,f"{w.P}/one",ev("task_started",90),ev("task_complete",60,error={"message":"x","codex_error_info":{"active_turn_not_steerable":{}}})); w.win(f"{w.P}/one",1)
@sc("one window declares a name, a second declares nothing","repos")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1,CLAUDE_COMM_AGENT="one"); w.talk(2,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",2)
@sc("a window that declares nothing, where the agent's has a name","ferme",teams=(True,))
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1); w.st={"named":True}
@sc("a usage limit 2 h ago, its end still to come in the file","attend")
def _(w): w.talk(1,f"{w.P}/one",ev("task_started",7230),ev("token_count",7210,rate_limits={"primary":{"used_percent":100,"resets_at":int(time.time())+5400},"secondary":{"used_percent":20,"resets_at":int(time.time())+400000}}),ERR(7200)[1]); w.win(f"{w.P}/one",1)
@sc("a usage limit 10 min ago, its end passed","attend")
def _(w): w.talk(1,f"{w.P}/one",ev("task_started",7230),ev("token_count",630,rate_limits={"primary":{"used_percent":100,"resets_at":int(time.time())-60}}),ERR(600)[1]); w.win(f"{w.P}/one",1)
@sc("a usage limit 40 min ago, its end passed; the week's window, far from full, ends in days","repos")
def _(w): w.talk(1,f"{w.P}/one",ev("task_started",2430),ev("token_count",2410,rate_limits={"primary":{"used_percent":100,"resets_at":int(time.time())-60},"secondary":{"used_percent":20,"resets_at":int(time.time())+400000}}),ERR(2400)[1]); w.win(f"{w.P}/one",1)
# the reviewer Codex opens beside each conversation: every window above holds one. "-1": conversation 1 without its own; "@5.3": waits
GUARD={"subagent":{"other":"guardian"}}
@sc("guardian: a fresh window and its reviewer: no turn yet","attend")
def _(w): w.win(f"{w.P}/one",1)
@sc("guardian: at rest, and a lock born just after the reviewer","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one",1,"-5")
@sc("guardian: at rest, its reviewer with its file, a lock born just after","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.talk("f0000001-0000-4000-8000-000000000000",f"{w.P}/one",*OK(),source=GUARD); w.win(f"{w.P}/one",1,"-5")
@sc("guardian: a lock born more than 5 s after","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one","-1","@5.3","-5")
@sc("guardian: a lock born before the conversation's","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one","-5","-1")
@sc("guardian: another window's lock born just after","repos attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.P}/one","-1"); w.win(f"{w.P}/one","-5")
@sc("guardian: shared server, a lock born just after its conversation","attend")
def _(w): w.talk(1,f"{w.P}/one",*OK()); w.win(f"{w.D}/elsewhere","-1","-5",word="app-server"); w.win(f"{w.P}/one",CLAUDE_COMM_AGENT="one")
def play(k,title,f,team,but,mute,want):
    L=[]; w=W(team,k); w.kids.append(subprocess.Popen(["flock","--no-fork","-n",f"{w.P}/.comm/bridge/one.lock","sh","-c","echo; exec sleep 60"],stdout=subprocess.PIPE)); w.kids[-1].stdout.readline()   # the lock is held, however loaded the PC is
    try:
        f(w)
        if w.st is not None: json.dump({"sent":{},"out":[],"hours":{"toClaude":[],"toCodex":[]},"told":{},**w.st},open(f"{w.P}/.comm/bridge/one.json","w"))
        s=w.state(); who="a team" if team else "a Claude leads"
        for v in B:
            if team and v=="old": continue
            g,l=w.bridge(v); agree=(s[0] in ("repos","occupe"))==g.startswith("GIVES") and s[0] in CODE and s[1]==CODE[s[0]] and (not g.startswith("SAYS") or mute); meant=but and (v=="old" or not but.startswith("old:"))
            as_told=s[0]==want and s[1]==CODE.get(s[0])   # the state by its name: `given or not` alone takes `ferme` for `attend`
            if g=="DIED": agree=meant=False   # it measured nothing: no reason excuses that
            L.append((as_told and (agree or bool(meant)),f"{'✗     ' if not as_told else 'ok    ' if agree else 'parts ' if meant else '✗     '} {title} | {who}, {v}: {s[0]} {s[1]} « {s[2][:120]} » ; the bridge {g}"+("" if as_told else f" | wanted {want}")+("" if agree else f" | {l} {'| '+but if meant else ''}")))
    except BaseException as e: L.append((False,f"✗      {title}: not played: {e}"))
    finally: w.end()
    return L
only=sys.argv[1:]; J=[(title,f,team,but,mute,want[-1] if team else want[0]) for title,f,teams,but,mute,want in S if not only or any(o in title for o in only) for team in teams]
with ThreadPoolExecutor(int(os.environ.get("LANES","4"))) as X:
    R=[]
    for l in X.map(lambda a:play(a[0],*a[1]),enumerate(J)):
        R+=l
        if os.environ.get("FAST") and not all(g for g,_ in l): X.shutdown(wait=True,cancel_futures=True); break
for _,l in R: print(l)
shutil.rmtree(D,ignore_errors=True); bad=sum(not g for g,_ in R)
print(f"state against the bridge: {len(R)} asked, {bad} not as the bridge"); sys.exit(bad!=0 or not R)
