#!/usr/bin/env node
// Linux, Node 24, util-linux script. No desktop, login, installed bus or paid model.
// Run directly, then with --prove-red. --local exercises the judge without Codex or the bridge.
// TOOLBOX_TREE selects the source tree (default: the parent of this test directory).
// Run --local on an unchanged tree only. It checks each edit in the mutant table before the trials.
// Source delivery only. Also require test/attack.mjs, codex/test-bridge.sh and codex/test-windows.sh for release.
// test-windows.sh judges the launcher. Here we only compare the text of a few lines.
// One expert. At rest send again after a 13 s watch. In --prove-red send twice on each restored bridge.
// No return path, window choice, authority wording, sender note, leader inbox, service or live service restart.
// The model cannot open files. Watch for duplicates for 13 seconds at rest.
// Each letter sent with the bridge up must reach the queue in under 30 s. Allow 45 s for delivery and the turn.
// Killing only this process with SIGKILL can leave the model and bridge running. Use a disposable process scope.
// CODEX_BENCH selects an executable named codex or a directory containing bin/codex.
// BENCH_BASE sets the scratch parent (default: user cache). Scratch under /tmp is refused.
// For each selftest-codex.mutants.json entry use a fresh TOOLBOX_TREE. Replace find once, then each edit in also once.
// Run this test with the entry's args (default none). Require exit 1 and one literal per expect group across both streams.
import * as fs from "node:fs"
import { join, dirname, resolve, basename } from "node:path"
import { homedir } from "node:os"
import { fileURLToPath } from "node:url"
import { randomBytes } from "node:crypto"
import { spawn, spawnSync } from "node:child_process"
import { setTimeout as sleep } from "node:timers/promises"
import { isDeepStrictEqual as equal } from "node:util"
import assert from "node:assert/strict"

const here = dirname(fileURLToPath(import.meta.url))
const tree = resolve(process.env.TOOLBOX_TREE || join(here,".."))
const bus = join(tree,"bin"), bridge = join(tree,"codex/bridge.mjs")
const kit = join(here,"codex-model.mjs")
const cache = join(process.env.XDG_CACHE_HOME || join(homedir(),".cache"),"claude-toolbox-scratch")
let codex
const mode = process.argv[2], red = mode === "--prove-red"
const dir = p => fs.mkdirSync(p,{recursive:true,mode:0o700})
const read = p => fs.readFileSync(p,"utf8")
const json = p => JSON.parse(read(p))
const write = (p,s) => fs.writeFileSync(p,s,{mode:0o600})
const files = p => fs.existsSync(p) ? fs.readdirSync(p).filter(f=>f.endsWith(".json")).sort().map(f=>join(p,f)) : []
const unique = () => randomBytes(10).toString("hex")
const requireThat = (ok,msg) => { if (!ok) throw Error(msg) }
const head = "[Message porté par un programme, pont-"
const app = "app"
let stage = "startup", interrupted, scratch
const step = text => { stage=text; console.log("  "+text) }
// Match the expert launcher without importing or executing the window manager.
const FLAGS = ["--no-daemon", "-s", "workspace-write", "-a", "on-request"]
const TEAM_FLAGS = [...FLAGS, "-c", "sandbox_workspace_write.exclude_slash_tmp=true", "-c", 'project_root_markers=[".comm/config.json"]']
const reviewer = "auto_review"
function checkWindow(source) {
  const literals = s => [...s.matchAll(/^(?:const (?:TEAM_)?FLAGS = \[.*\])(?=\s*(?:\/\/.*)?$)/gm)].map(m=>m[0])
  const expected = literals(read(fileURLToPath(import.meta.url)))
  requireThat(expected.length===2 && equal(literals(source),expected) &&
    source.includes("bin, ...TEAM_FLAGS, ...held_roots(dir, subs)") &&
    source.includes("const want = { approvals_reviewer: "+JSON.stringify(reviewer)+","),
    "the TEXT of these lines changed in windows.mjs: compare FLAGS, TEAM_FLAGS, the launch with held_roots and "+
    "want.approvals_reviewer. Copy the reviewed flags and reviewer to selftest-codex.mjs and update checkWindow's launch and want text.")
}
function checkMutants(table=json(join(here,"selftest-codex.mutants.json"))) {
  requireThat(Array.isArray(table) && table.length>0,"empty mutant table")
  const ids=new Set()
  for (const m of table) {
    requireThat(m.id && !ids.has(m.id) && m.why?.trim(),"missing reason or duplicate mutant: "+m.id)
    ids.add(m.id)
    requireThat(["bin/comm.mjs","codex/bridge.mjs"].includes(m.file),"unknown mutant file: "+m.file)
    let source=read(join(tree,m.file))
    for (const edit of [m,...(m.also??[])]) {
      requireThat(typeof edit.find==="string" && edit.find && typeof edit.replace==="string" &&
        edit.find!==edit.replace,m.id+" invalid edit")
      const n=source.split(edit.find).length-1
      requireThat(n===1,m.id+" in "+m.file+": expected one match, found "+n)
      source=source.replace(edit.find,()=>edit.replace)
    }
  }
  console.log("  checked literal targets for "+ids.size+" mutants")
}
function findCodex() {
  const bench=process.env.CODEX_BENCH
  if (bench) {
    const file=fs.statSync(bench).isDirectory()?resolve(bench,"bin/codex"):resolve(bench)
    requireThat(basename(file)==="codex" && fs.statSync(file).isFile(),"CODEX_BENCH must select a file named codex")
    fs.accessSync(file,fs.constants.X_OK)
    return file
  }
  for (const d of (process.env.PATH||"").split(":")) {
    const p=resolve(d,"codex")
    try {
      fs.accessSync(p,fs.constants.X_OK)
      if (fs.statSync(p).isFile()) return p
    } catch (e) { if (!["ENOENT","EACCES","ENOTDIR"].includes(e.code)) throw e }
  }
  throw Error("codex missing from PATH")
}
function lines(file) {
  if (!fs.existsSync(file)) return []
  const data = read(file)
  return data.slice(0,data.lastIndexOf("\n")+1).split("\n").filter(Boolean).map(s=>JSON.parse(s))
}
function observe(rows) {
  const starts=[], ends=[], users=[]
  for (const [i,{type,payload:p,timestamp}] of rows.entries()) {
    if (type==="event_msg") {
      requireThat(p.type!=="turn_aborted" && !(p.type==="task_complete" && p.error),"turn aborted or failed")
      const event={i,ms:Date.parse(timestamp),id:p.turn_id}
      if (p.type==="task_started") starts.push(event)
      if (p.type==="task_complete") ends.push(event)
    }
    if (type!=="response_item") continue
    if (p.type==="message" && p.role==="user")
      users.push({i,text:typeof p.content==="string" ? p.content : p.content.map(c=>c.text??"").join("\n")})
  }
  return {starts,ends,users}
}
const isLetter = (s,t) => t.includes(head) || t.includes(s.ref) || (s.first && t.includes(s.first.ref))
const letters = s => s.users.filter(u=>isLetter(s,u.text))
const requests = s => s.prompts.filter(t=>isLetter(s,t))
function baseline(s,finished) {
  requireThat(s.starts.length===1 && s.ends.length===Number(finished),"expected only the initial turn")
  requireThat(s.users.filter(u=>u.text.includes(s.prompt)).length===1 && s.prompts.includes(s.prompt),
    "initial prompt absent from the thread or model")
  if (finished) checkTurn(s,0)
  requireThat(!letters(s).length && !requests(s).length,"unexpected letter before delivery")
}
function checkTurn(s,n) {
  const a=s.starts[n], b=s.ends[n]
  requireThat(a && b && a.i<b.i && (!a.id || !b.id || a.id===b.id),"mismatched turn boundaries")
}
function sent(s,previous=0) {
  const m=s.mail
  requireThat(m?.id && m.from==="leader" && m.to===app && m.kind==="nudge" &&
    m.ref===s.ref && m.refPath===app+"/"+s.ref && Number.isFinite(Date.parse(m.ts)),"wrong send receipt")
  const when=Date.parse(m.ts)
  requireThat(s.starts[previous]?.ms<=when && (s.busy ? !s.ends.length || when<s.ends[0].ms : s.ends[previous].ms<=when),
    "send outside the requested phase")
}
function unread(s,finished) {
  baseline(s,finished)
  sent(s)
  requireThat(equal(s.inbox,[s.mail]) && !s.archive.length && !s.log.length && !s.out.length,
    "expected intact pending mail, no archive, log or bridge record")
}
// Check the queue timestamp on the first poll that sees it, even without a new turn.
// The first send in --prove-red deliberately waits for a missing bridge.
function queueTime(s,rescue=false) {
  const i=s.first?1:0, queued=s.out[i]?.queuedAt
  if (queued==null || (!i && rescue)) return
  const sent=Date.parse(s.mail.ts), wait=queued-sent
  const key=i?"sent2, queued2, start3":"sent, queued, start2"
  requireThat(wait<30000,(i?"second":"first")+" letter waited at least 30 s for the queue ("+wait+" ms)"+
    " ["+key+"] "+JSON.stringify([sent,queued,s.starts[i+1]?.ms]))
}
function delivered(s,rescue=false) {
  single(s)
  const sequence=s.first ? [s.first,s] : [s], n=sequence.length
  const seen=letters(s), asked=requests(s)
  requireThat(!s.inbox.length && s.archive.length===n,"missing or duplicate archived receipt")
  requireThat(s.starts.length<=n+1 && s.ends.length<=n+1,"extra turn after delivery")
  requireThat(s.starts.length===n+1 && s.ends.length===n+1,"expected one completed turn per letter")
  requireThat(seen.length<=n && asked.length<=n &&
    [...seen.map(u=>u.text),...asked].every(t=>t.split(head).length<=2),
    "repeated letter in thread or model request")
  if (s.first) {
    requireThat(s.first.mail.id!==s.mail.id && s.first.ref!==s.ref && s.out[0]?.mark!==s.out[1]?.mark,
      "second letter reused the first id, reference or mark")
    requireThat(Date.parse(s.mail.ts)>=s.first.out[0].seenAt && s.out[1]?.queuedAt>=Date.parse(s.mail.ts),
      "second letter was not queued after the first delivery")
    requireThat(equal(s.first.out[0],s.out[0]) && equal(s.first.log[0],s.log[0]) &&
      equal(letters(s.first)[0],seen[0]) && requests(s.first)[0]===asked[0],"first delivery changed")
  }
  queueTime(s,rescue)
  checkTurn(s,0)
  for (const [i,{mail,ref}] of sequence.entries()) {
    sent({...s,mail,ref,busy:i===0 && s.busy},i)
    requireThat(s.archive.some(m=>equal(m,mail)),"missing or duplicate archived receipt")
    const r=s.log[i], o=s.out[i]
    requireThat(s.log.length===n && r.via==="hook" && r.id_src==="declared" && r.to_agent===app &&
      Number.isFinite(Date.parse(r.delivered)) && Object.keys(mail).every(k=>equal(mail[k],r[k])),
      "delivery log does not match the sent id, agent and reference")
    requireThat(s.out.length===n && /^pont-[a-f0-9]{8}$/.test(o.mark) && o.queuedAt && o.seenAt &&
      o.gave?.length===1 && o.gave[0].id===s.thread && o.gave[0].f===s.file,
      "bridge did not see a single delivery in this thread")
    checkTurn(s,i+1)
    requireThat(s.ends[i].i<s.starts[i+1].i,"overlapping turns")
    if (!i && s.busy && !rescue)
      requireThat(o.queuedAt>=Date.parse(mail.ts) && o.queuedAt<s.ends[0].ms,"not queued during the long turn")
    const u=seen[i]
    requireThat(u && s.starts[i+1].i<u.i && u.i<s.ends[i+1].i,"missing, early or repeated user message")
    const matches = t => t && t.split(head).length===2 && t.includes("[Message porté par un programme, "+o.mark+",") &&
      (!i || ![s.first.ref,basename(s.first.ref),s.first.out[0].mark].some(x=>t.includes(x))) &&
      t.includes("from 'leader'") && t.split('    read: "').length===2 &&
      t.includes('\n    read: "' + ref + '"') && t.includes("partent de "+s.cwd+".")
    requireThat(matches(u.text) && matches(asked[i]),"wrong mark or pointer in thread or model request")
  }
}

function fixture(base,busy) {
  const work=join(base,busy?"busy":"idle"), root=join(work,"project")
  const cwd=join(root,app), comm=join(root,".comm"), home=join(work,"codex"), model=join(work,"model")
  const ref="docs/letter-"+unique()+".md"
  const prompt=(busy?"Slow 15: ":"")+"answer "+unique()
  const env={
    HOME:join(work,"user"), CODEX_HOME:home, CLAUDE_COMM_RUNTIME:join(work,"registry"),
    XDG_RUNTIME_DIR:join(work,"run"), XDG_CONFIG_HOME:join(work,"config"), XDG_STATE_HOME:join(work,"state"),
    XDG_CACHE_HOME:join(work,"cache"), TMPDIR:join(work,"tmp"), SHELL:"/bin/sh",
    LANG:"C.UTF-8", TERM:"xterm-256color", PATH:[join(work,"bin"),dirname(process.execPath),"/usr/bin","/bin"].join(":")
  }
  for (const p of [cwd,comm,home,model,join(work,"bin"),...Object.values(env).filter(v=>v.startsWith(work+"/") && !v.includes(":"))]) dir(p)
  // Never notify the real desktop, including on a broken run.
  const notify=join(work,"bin/notify-send")
  write(notify,"#!/bin/sh\nexit 1\n"); fs.chmodSync(notify,0o700)
  write(join(comm,"config.json"),JSON.stringify({leader:"leader",agents:{leader:".",app,web:"web"},program:{"*":"codex"}}))
  dir(join(root,"web"))
  dir(join(cwd,"docs"))
  write(join(cwd,ref),"# Test letter\n")
  return {work,root,cwd,comm,home,model,env,busy,prompt,ref,children:[]}
}
function configure(f,port) {
  requireThat(Number.isInteger(port) && port>0 && port<65536,"invalid local port")
  write(join(f.home,"config.toml"),[
    "check_for_update_on_startup = false", 'model = "gpt-6-luna"', 'model_provider = "trial"',
    "analytics.enabled = false","feedback.enabled = false",'otel.exporter = "none"',
    'otel.trace_exporter = "none"','otel.metrics_exporter = "none"',
    "approvals_reviewer = "+JSON.stringify(reviewer),
    "[features]","plugins = false","remote_plugin = false","apps = false",
    "[model_providers.trial]",'name = "trial"','wire_api = "responses"',
    'base_url = "http://127.0.0.1:'+port+'/v1"', "requires_openai_auth = false",
    "supports_websockets = false","request_max_retries = 0","stream_max_retries = 0",
    ...[f.root,f.cwd].flatMap(p=>["[projects."+JSON.stringify(p)+"]",'trust_level = "trusted"']),""
  ].join("\n"))
}
function commandResult(f,cwd,command,args) {
  // Use files even for short diagnostics. The CLI may exit before a pipe flushes.
  const out=join(f.work,"command.out"), err=join(f.work,"command.err")
  const stdout=fs.openSync(out,"w"), stderr=fs.openSync(err,"w")
  let r
  try {
    r=spawnSync(command,args,{cwd,env:f.env,stdio:["ignore",stdout,stderr],timeout:10000,killSignal:"SIGKILL"})
  } finally { fs.closeSync(stdout); fs.closeSync(stderr) }
  if (r.error) throw r.error
  return {status:r.status,stdout:read(out).trim(),stderr:read(err).trim()}
}
function run(f,command,args) {
  const r=commandResult(f,f.root,command,args)
  requireThat(r.status===0,command+" failed: "+(r.stderr || r.status))
  return r.stdout
}
const sendArgs = f => ["--permission","--allow-fs-read="+bus,"--allow-fs-read="+f.work,
  "--allow-fs-write="+f.work,join(bus,"comm.mjs"),"send",app,"--kind","nudge","--ref",f.ref]
function hub() {
  step("hub / web cannot send directly to app")
  const f=fixture(join(scratch,"hub"),false)
  // Peer references resolve from the sender. A missing file must not mask a missing hub check.
  dir(join(f.root,"web","docs"))
  write(join(f.root,"web",f.ref),"# Peer letter\n")
  const r=commandResult(f,join(f.root,"web"),process.execPath,sendArgs(f))
  requireThat(r.status!==0,"hub allowed a direct send from web to app")
  requireThat(r.status>0 && r.stderr.includes("hub-enforced: 'web' may not message 'app' directly."),
    "wrong reason for peer refusal: "+r.status+" "+r.stdout+r.stderr)
  requireThat(!files(join(f.comm,"inbox",app)).length && !files(join(f.comm,"delivered")).length &&
    !lines(join(f.comm,"log.jsonl")).length,"refused send left mail or a delivery record")
}
// The bridge may archive the receipt between listing the inbox and opening the file.
function receipt(f) {
  const pending=files(join(f.comm,"inbox",app))
  requireThat(pending.length<=1,"duplicate pending mail")
  if (pending.length) {
    try { return [pending[0],json(pending[0])] } catch (e) { if (e.code!=="ENOENT") throw e }
  }
  const previous=f.first?.mail.id
  const done=files(join(f.comm,"delivered")).filter(p=>!previous || basename(p)!==previous+".json")
  requireThat(done.length===1,"send left no unique receipt")
  return [done[0],json(done[0])]
}
function send(f) {
  run(f,process.execPath,sendArgs(f))
  const [file,mail]=receipt(f)
  requireThat(file===join(dirname(file),mail.id+".json"),"id differs from receipt filename")
  f.mail=mail
  console.log("  sent "+mail.id+" leader -> app "+f.ref)
}
function nextLetter(f,first) {
  f.first=first
  f.ref="docs/letter-"+unique()+".md"
  write(join(f.cwd,f.ref),"# Second test letter\n")
  send(f)
}
function bridgeOut(file) {
  if (!fs.existsSync(file)) return []
  const state=json(file)
  requireThat(Array.isArray(state?.out),"bridge state has no out array: check the state format")
  return state.out
}
function snapshot(f) {
  const sessions=join(f.home,"sessions"), threads=[]
  for (const name of fs.existsSync(sessions)?fs.readdirSync(sessions,{recursive:true}):[]) {
    if (!name.endsWith(".jsonl")) continue
    const file=join(sessions,name), rows=lines(file), p=rows[0]?.payload
    if (p?.originator==="codex-tui" && p.cwd===f.cwd && typeof p.source!=="object")
      threads.push({file,thread:p.id,...observe(rows)})
  }
  requireThat(threads.length<=1,"multiple primary conversations")
  const state=bridgeState(f)
  const archive=files(join(f.comm,"delivered")).map(path=>{
    const mail=json(path)
    requireThat(path===join(dirname(path),mail.id+".json"),"archive filename mismatch")
    return mail
  })
  const answers=files(join(f.model,"log")).map(file=>json(file).answered).filter(Boolean)
  return {...f,...(threads[0]||observe([])),inbox:files(join(f.comm,"inbox",app)).map(json),
    archive,log:lines(join(f.comm,"log.jsonl")),
    out:bridgeOut(state),
    prompts:answers.filter(a=>!a.prompt.startsWith("Generate a concise, single-line task title")).map(a=>a.prompt),
    delayed:answers.some(a=>a.prompt===f.prompt && a.delay===15)}
}

function launch(f,name,command,args,tty=false) {
  const fd=fs.openSync(join(f.work,name+".log"),"w",0o600)
  const env=tty ? {...f.env,CLAUDE_COMM_AGENT:app,TOOLBOX_ROOT:f.root,PROGRAM:command,
    FIRST:f.prompt, PIDFILE:join(f.work,"tty.pid")} : f.env
  // util-linux script owns a private PTY. Only the initial prompt and terminal replies enter it.
  const flags=TEAM_FLAGS.map(s=>"'"+s.replaceAll("'","'\\''")+"'").join(" ")
  const cmd='stty rows 40 cols 120 && echo $$ > "$PIDFILE" && exec "$PROGRAM" '+flags+' -- "$FIRST"'
  let child
  try {
    child=spawn(tty?"/usr/bin/script":command,tty?["-qefc",cmd,"/dev/null"]:args,
      {env,cwd:tty?f.cwd:f.root,detached:true,stdio:tty?["pipe","pipe",fd]:["ignore",fd,fd]})
    const job={name,child,tty}
    f.children.push(job)
    child.on("error",e=>{job.error=e})
    if (tty) {
      child.stdin.on("error",e=>{job.error=e})
      child.stdout.on("error",e=>{job.error=e})
      // Same four replies as the hidden terminal in test-windows.sh, even across chunks.
      let tail=""
      const queries=[["\x1b[6n","\x1b[1;1R"],["\x1b[c","\x1b[?62c"],
        ["\x1b]10;?","\x1b]10;rgb:ffff/ffff/ffff\x1b\\"],["\x1b]11;?","\x1b]11;rgb:0000/0000/0000\x1b\\"]]
      child.stdout.on("data",b=>{
        try { fs.appendFileSync(join(f.work,name+".log"),b) } catch (e) { job.error=e; return }
        const str=tail+b.toString("latin1")
        for (const [q,a] of queries) if (str.indexOf(q,Math.max(0,tail.length-q.length+1))>=0) child.stdin.write(a)
        tail=str.slice(-8)
      })
    }
    return job
  } finally { fs.closeSync(fd) }
}
function live(f) {
  if (interrupted) throw Error(interrupted)
  for (const {name,child,error} of f.children)
    requireThat(!error && child.exitCode===null && !child.signalCode,
      name+" stopped: "+(error?.message || child.signalCode || child.exitCode)+" (see "+name+".log)")
}
const bridgeLog = f => join(f.comm,"bridge",app+".log")
const bridgeState = f => join(f.comm,"bridge",app+".json")
function progress(s) {
  const missing=[]
  const n=s.first?2:1
  if (!s.out[n-1]?.seenAt) missing.push("bridge sighting")
  if (s.ends.length<n+1) missing.push(n===2?"third completed turn":"second completed turn")
  if (s.log.length<n) missing.push("delivery log row")
  return "missing: "+(missing.join(", ")||"none")+"; pending="+s.inbox.length+" archived="+s.archive.length
}
function lastLine(f) {
  try { return read(bridgeLog(f)).trimEnd().split("\n").at(-1)||"(empty)" }
  catch (e) { return "("+e.code+")" }
}
async function until(f,label,test,ms=35000,diagnose=()=>progress(snapshot(f))) {
  step(label)
  const end=performance.now()+ms
  do {
    live(f)
    const value=test()
    if (value) return value
    await sleep(100)
  } while (performance.now()<end)
  let status
  try { status=diagnose() } catch (e) { status="cannot read progress: "+e.message }
  throw Error("timeout after "+ms+" ms waiting for "+label+"; "+status)
}
function beginBridge(f) {
  return launch(f,"bridge",process.execPath,[bridge,"--bus",bus,"--root",f.root,"--home",f.home,
    "--agent",app,"--codex",codex,"--every-ms","350","--retry-ms","1500",...(red?[]:["--watch-ms","2000"])])
}
function ready(f,pid) {
  return fs.existsSync(bridgeLog(f)) && read(bridgeLog(f)).includes(`bridge ${pid} starts: ${app} (`) &&
    fs.existsSync(bridgeState(f)) && !Object.hasOwn(json(bridgeState(f)),"closed")
}
function emptyProblem(f,pid) {
  if (!fs.existsSync(bridgeState(f))) return "missing bridge state file"
  bridgeOut(bridgeState(f))
  if (Object.hasOwn(json(bridgeState(f)),"closed"))
    return "the planted 'closed' was not cleared: the bridge does not look, or its state format changed"
  return "no startup log for bridge "+pid
}
async function startEmpty(f,name) {
  requireThat(!fs.existsSync(bridgeState(f)) && !files(join(f.comm,"inbox",app)).length,
    "expected a new bridge and an empty inbox")
  if (f.busy) {
    // Only an empty pass can clear the wait for a closed window before we send.
    dir(dirname(bridgeState(f)))
    write(bridgeState(f),JSON.stringify({sent:{},out:[],closed:Date.now()}))
  }
  const {child}=beginBridge(f)
  const phase=f.busy?"first empty bridge pass":"new bridge log and state"
  await until(f,name+" / "+phase,()=>ready(f,child.pid),10000,()=>emptyProblem(f,child.pid))
  if (!f.busy) {
    // On the first day both the log and the state can precede the first inbox scan.
    step(name+" / leave the new inbox empty for 3 s")
    await sleep(3000)
    live(f)
  }
}
function single(s) {
  requireThat(!s.out.some(o=>o.gave?.length>1),"bridge repeated the delivery")
}
function duringTurn(s) {
  requireThat(s.starts.length===1 && !letters(s).length && !requests(s).length && !s.out[0]?.seenAt,
    "mail visible in the middle of a turn")
}

// Target only groups created by this test. script's child is a separate session leader.
const alive = child => child.pid && child.exitCode===null && !child.signalCode
function signalGroup(id,signal) {
  if (!Number.isSafeInteger(id) || id<=1) return false
  try { process.kill(-id,signal); return true }
  catch (e) { if (e.code!=="ESRCH") throw e; return false }
}
async function shutdown(f) {
  const errors=[]
  for (const {child,tty,name} of f.children.reverse()) {
    if (!child.pid) continue
    try {
      const group=child.pid, pidfile=join(f.work,"tty.pid")
      // script creates its child with setsid, outside the group containing script.
      const session=tty && fs.existsSync(pidfile)?Number(read(pidfile).trim()):0
      if (tty && alive(child) && !interrupted && mode!=="--local") {
        child.stdin.write("/quit")
        await sleep(300)
        if (alive(child)) child.stdin.write("\r")
        for(let i=0;i<30 && alive(child);i++) await sleep(100)
      }
      for (const pid of [session,group]) {
        if (!signalGroup(pid,"SIGTERM")) continue
        for (let i=0;i<20 && signalGroup(pid,0);i++) await sleep(50)
        if (signalGroup(pid,"SIGKILL")) {
          for (let i=0;i<20 && signalGroup(pid,0);i++) await sleep(50)
          if (signalGroup(pid,0)) errors.push(name+" group still present")
        }
      }
      for (let i=0;i<20 && alive(child);i++) await sleep(50)
      if (alive(child)) errors.push(name+" still running")
    } catch (e) { errors.push(name+" cleanup: "+e.message) }
  }
  requireThat(!errors.length,errors.join(", "))
}
async function quiet(f,seconds,verify) {
  const end=performance.now()+seconds*1000
  do {
    live(f)
    verify(snapshot(f))
    await sleep(200)
  } while (performance.now()<end)
  live(f)
  verify(snapshot(f))
}
async function arm(busy) {
  const name=busy?"busy":"idle"
  step(name+" / private home")
  const f=fixture(scratch,busy)
  try {
    const version=run(f,codex,["--version"])
    console.log("  Codex version: "+version)
    if (!/(?:^|\s)0\.180\.0(?:\s|$)/.test(version))
      console.warn("WARNING: last verified Codex version is 0.180.0. Continuing with "+version)
    launch(f,"model",process.execPath,[kit,f.model])
    const port=await until(f,name+" / loopback model",()=>{
      const p=join(f.model,"model-port")
      return fs.existsSync(p) && Number(read(p))
    },10000)
    configure(f,port)
    launch(f,"terminal",codex,[],true)
    const initial=await until(f,name+" / "+(busy?"model holds the first request":"first turn complete"),()=>{
      const s=snapshot(f)
      if (!s.thread || !s.prompts.includes(f.prompt) || !s.starts.length) return
      // The server can log its request before Codex flushes the matching user row.
      if (!s.users.some(u=>u.text.includes(f.prompt))) return
      if (busy ? !s.delayed : !s.ends.length) return
      baseline(s,!busy)
      requireThat(!s.inbox.length && !s.archive.length && !s.log.length && !s.out.length,"mailbox not empty")
      return s
    })
    if (!red) await startEmpty(f,name)
    step(name+" / publish and check the original")
    send(f)
    const same=s=>{
      requireThat(s.thread===initial.thread && s.file===initial.file,"conversation changed")
      return s
    }
    if (red) unread(same(snapshot(f)),!busy)
    // During handover the hook can move a pending file between readdir and read.
    const poll=()=>{
      let s
      try { s=same(snapshot(f)) } catch (e) { if (e.code==="ENOENT") return; throw e }
      queueTime(s,red)
      return s
    }
    if (busy) {
      await until(f,name+" / first turn still active at queue",()=>{
        const s=poll()
        if (!s) return
        requireThat(!s.ends.length,"first turn ended before the queue was observed")
        if (red) { unread(s,false); return true }
        duringTurn(s)
        if (!s.out[0]?.queuedAt) return
        console.log("  queued during turn 1, no injected user text yet")
        return true
      })
    }
    if (red) {
      await until(f,name+" / original turn succeeds without bridge",()=>{
        const s=same(snapshot(f))
        unread(s,!!s.ends.length)
        return s.ends.length
      })
      step(name+" / prove non-delivery for 12 s at rest")
      await quiet(f,12,s=>unread(same(s),true))
      console.log("  NO BRIDGE: "+f.mail.id+" pending 1 -> 1, no row, no second turn")
      step(name+" / restore only the bridge for a positive control")
      // Restart at rest. For mail sent mid-turn, start for the first time after the turn ends.
      if (!busy) {
        dir(dirname(bridgeState(f)))
        write(bridgeState(f),JSON.stringify({sent:{},out:[]}))
      }
      beginBridge(f)
    }
    const first=await until(f,name+" / next turn, receipt and model input",()=>{
      const s=poll()
      if (!s) return
      single(s)
      // The model log can advance after we read the thread. Compare rows from the same read.
      if (busy && !red && !s.ends.length) requireThat(!letters(s).length,"mail visible in the middle of a turn")
      if (!s.out[0]?.seenAt || s.ends.length<2 || !s.log.length) return
      delivered(s,red)
      return s
    },45000)
    if (!red && !busy) {
      step(name+" / watch 13 s at rest before the second letter")
      await quiet(f,13,s=>delivered(same(s)))
    }
    if (red || !busy) {
      step(name+" / send another letter on the same bridge")
      nextLetter(f,first)
      await until(f,name+" / second letter on the same bridge",()=>{
        const s=poll()
        if (!s) return
        single(s)
        if (!s.out[1]?.seenAt || s.ends.length<3 || s.log.length<2) return
        console.log("  ms [sent2, queued2, start3] "+JSON.stringify([Date.parse(s.mail.ts),s.out[1].queuedAt,s.starts[2]?.ms]))
        delivered(s,red)
        return true
      },45000)
    }
    step(name+" / watch 13 s for duplicates")
    await quiet(f,13,s=>delivered(same(s),red))
    const s=same(snapshot(f))
    delivered(s,red)
    const times=[s.starts[0].ms,Date.parse(first.mail.ts),s.out[0].queuedAt,s.ends[0].ms,s.starts[1].ms]
    console.log("  ms [start1, sent, queued, end1, start2] "+JSON.stringify(times))
    console.log("  "+(red?"CONTROL":"PASS")+" "+name+" "+s.thread+" "+s.out.map(o=>o.mark).join(" ")+
      " one hook row, one archive and one new turn per letter")
  } catch (e) {
    console.error("  last .comm/bridge/app.log: "+lastLine(f))
    throw e
  } finally { await shutdown(f) }
}

async function local() {
  const sample=json(join(here,"selftest-codex.mutants.json"))[0]
  assert.throws(()=>checkMutants([{...sample,find:"not a target\0"}]),/expected one match, found 0/)
  assert.throws(()=>checkMutants([{...sample,find:"\n"}]),/expected one match, found (?:[2-9]|\d{2,})$/)
  step("offline / isolated send by the source CLI")
  const f=fixture(scratch,true)
  send(f)
  const m=f.mail, at=Date.parse(m.ts), thread=unique(), file=join(f.home,"sessions/rollout-local.jsonl")
  const mark="pont-1234abcd", text=head+"1234abcd, test]\n  • from 'leader'\n    read: "+JSON.stringify(f.ref)+"\nLes chemins « read: » partent de "+f.cwd+"."
  const task=(type,t,id)=>({type:"event_msg",timestamp:new Date(at+t).toISOString(),payload:{type,turn_id:id}})
  const user=text=>({type:"response_item",payload:{type:"message",role:"user",content:[{text}]}})
  const rows=[task("task_started",-50,"a"),user(f.prompt),task("task_complete",100,"a"),
    task("task_started",103,"b"),user(text),task("task_complete",112,"b")]
  dir(dirname(file))
  function rollout(n) {
    const meta={type:"session_meta",payload:{originator:"codex-tui",id:thread,cwd:f.cwd,source:"cli"}}
    write(file,[meta,...rows.slice(0,n)].map(x=>JSON.stringify(x)).join("\n")+"\n")
  }
  const ask=(prompt,i)=>write(join(f.model,"log",i+".json"),JSON.stringify({answered:{prompt}}))
  dir(join(f.model,"log"))
  ask(f.prompt,1)
  rollout(2); unread(snapshot(f),false)
  rollout(3)
  const pending=snapshot(f)
  unread(pending,true)
  step("offline / synthetic receipts, rollout and requests")
  const done=join(f.comm,"delivered"), state=join(f.comm,"bridge")
  dir(done); dir(state)
  write(bridgeState(f),JSON.stringify({sent:{},out:[],closed:at}))
  write(bridgeLog(f),"test bridge 42 starts: app (test)\n")
  assert.equal(ready(f,42),false)
  assert.match(emptyProblem(f,42),/planted 'closed' was not cleared/)
  write(bridgeState(f),JSON.stringify({sent:{}}))
  assert.throws(()=>snapshot(f),/bridge state has no out array/)
  write(bridgeState(f),JSON.stringify({sent:{},out:[]}))
  assert.equal(ready(f,42),true)
  assert.equal(ready(f,41),false)
  assert.equal(progress(pending),"missing: bridge sighting, second completed turn, delivery log row; pending=1 archived=0")
  const name=m.id+".json"
  fs.renameSync(join(f.comm,"inbox",app,name),join(done,name))
  const row={...m,via:"hook",to_agent:app,id_src:"declared",delivered:m.ts}
  write(join(f.comm,"log.jsonl"),JSON.stringify(row)+"\n")
  write(join(state,app+".json"),JSON.stringify({out:[{mark,queuedAt:at+10,seenAt:at+110,gave:[{id:thread,f:file}]}]}))
  ask(text,2); rollout(6)
  const good=snapshot(f)
  delivered(good)
  assert.deepEqual(receipt(f),[join(done,name),m])
  const idle={...good,busy:false,ends:[{...good.ends[0],ms:at-1},good.ends[1]]}
  delivered(idle)
  const restored={...good,out:[{...good.out[0],queuedAt:at+101}]}
  delivered(restored,true)
  const reject=(fn,why)=>assert.throws(fn,why)
  const late={...idle,out:[{...idle.out[0],queuedAt:at+30000}]}
  reject(()=>delivered(late),/first letter waited at least 30 s/)
  queueTime(late,true)
  queueTime({...late,out:[{queuedAt:at+29999}]})
  reject(()=>queueTime({...late,out:[{queuedAt:at+30000}],starts:[]}),/first letter waited/)
  assert.equal(progress(good),"missing: none; pending=0 archived=1")
  assert.equal(progress({...good,log:[]}),"missing: delivery log row; pending=0 archived=1")
  reject(()=>delivered({...good,out:[{...good.out[0],gave:[...good.out[0].gave,...good.out[0].gave]}]}),/bridge repeated/)
  reject(()=>duringTurn({...pending,users:good.users}),/mail visible/)
  const short=text.replace("docs/","")
  reject(()=>delivered({...good,users:[good.users[0],{...good.users[1],text:short}],prompts:[f.prompt,short]}),/pointer/)
  const wrongBase=text.replace("partent de "+f.cwd+".","partent de "+f.root+".")
  reject(()=>delivered({...good,prompts:[f.prompt,wrongBase]}),/wrong mark or pointer/)
  reject(()=>delivered({...good,users:[good.users[0],{...good.users[1],text:wrongBase}]}),/wrong mark or pointer/)
  reject(()=>delivered(restored),/not queued during/)
  reject(()=>delivered({...good,archive:[]}),/archived/)
  reject(()=>delivered({...good,inbox:[m]}),/archived/)
  reject(()=>delivered({...good,out:[...good.out,...good.out]}),/bridge did not see/)
  reject(()=>delivered({...good,starts:[good.starts[0],{...good.starts[1],i:good.ends[0].i}]}),/overlapping/)
  reject(()=>delivered({...good,ends:[good.ends[0],{...good.ends[1],id:"wrong"}]}),/mismatched/)
  reject(()=>delivered({...idle,ends:[{...idle.ends[0],ms:at+1},idle.ends[1]]}),/send outside/)
  reject(()=>delivered({...good,prompts:[f.prompt,text.replace(mark,"pont-00000000")]}),/wrong mark/)
  reject(()=>delivered({...good,log:[row,row]}),/delivery log/)
  reject(()=>delivered({...good,log:[{...row,id:"other"}]}),/delivery log/)
  reject(()=>delivered({...good,log:[{...row,ref:"other"}]}),/delivery log/)
  reject(()=>delivered({...good,log:[{...row,via:"dismiss"}]}),/delivery log/)
  reject(()=>delivered({...good,thread:"other"}),/bridge/)
  reject(()=>delivered({...good,users:good.users.slice(0,1)}),/user message/)
  reject(()=>delivered({...good,users:[...good.users,good.users[1]]}),/repeated letter/)
  reject(()=>delivered({...good,users:[good.users[0],{i:1,text}]}),/user message/)
  reject(()=>delivered({...good,users:[good.users[0],{...good.users[1],text:text+"\n"+text}]}),/repeated letter/)
  reject(()=>delivered({...good,prompts:[f.prompt]}),/pointer/)
  reject(()=>delivered({...good,starts:[...good.starts,good.starts[1]]}),/extra turn/)
  reject(()=>unread({...pending,inbox:[]},true),/intact/)
  reject(()=>unread({...pending,inbox:[{...m,id:"other"}]},true),/intact/)
  reject(()=>unread({...pending,log:[row]},true),/intact/)
  reject(()=>unread({...pending,starts:[]},true),/initial turn/)
  reject(()=>unread({...pending,prompts:[]},true),/initial prompt/)
  reject(()=>observe([task("turn_aborted",3,"a")]),/aborted/)
  step("offline / another letter after the first delivery")
  // The completed turn above has a synthetic end. Send only after that timestamp.
  await sleep(Math.max(0,at+113-Date.now()))
  nextLetter(f,restored)
  const second=f.mail, secondAt=Date.parse(second.ts), nextName=second.id+".json"
  const nextText=text.replace(mark,"pont-87654321").replace(m.ref,f.ref)
  const nextRow={...second,via:"hook",to_agent:app,id_src:"declared",delivered:second.ts}
  const nextOut={mark:"pont-87654321",queuedAt:secondAt+1,seenAt:secondAt+10,gave:[{id:thread,f:file}]}
  write(bridgeState(f),JSON.stringify({out:restored.out}))
  assert.equal(progress(snapshot(f)),"missing: bridge sighting, third completed turn, delivery log row; pending=1 archived=1")
  fs.renameSync(join(f.comm,"inbox",app,nextName),join(done,nextName))
  assert.deepEqual(receipt(f),[join(done,nextName),second])
  fs.appendFileSync(join(f.comm,"log.jsonl"),JSON.stringify(nextRow)+"\n")
  write(bridgeState(f),JSON.stringify({out:[...restored.out,nextOut]}))
  rows.push(task("task_started",secondAt-at+2,"c"),user(nextText),task("task_complete",secondAt-at+12,"c"))
  ask(nextText,3); rollout(9)
  const pair=snapshot(f)
  delivered(pair,true)
  assert.equal(progress(pair),"missing: none; pending=0 archived=2")
  const rejectPair=(edits,why)=>reject(()=>delivered({...pair,...edits},true),why)
  rejectPair({mail:{...second,id:m.id}},/reused/)
  rejectPair({ref:m.ref},/reused/)
  rejectPair({mail:{...second,ts:new Date(at+109).toISOString()}},/not queued after/)
  rejectPair({out:[restored.out[0],{...nextOut,queuedAt:secondAt+30000}]},/waited at least 30 s/)
  rejectPair({out:[{...restored.out[0],seenAt:at+111},nextOut]},/first delivery changed/)
  rejectPair({log:[{...row,delivered:second.ts},nextRow]},/first delivery changed/)
  rejectPair({users:pair.users.map(u=>u.text===text?{...u,text:text+" "}:u)},/first delivery changed/)
  rejectPair({prompts:[f.prompt,text,text,nextText]},/repeated letter/)
  rejectPair({prompts:[f.prompt,text,nextText,m.ref]},/repeated letter/)
  for (const mention of [m.ref,basename(m.ref),mark]) {
    const prose=nextText+" Please read "+mention+" again."
    rejectPair({prompts:[f.prompt,text,prose]},/wrong mark or pointer/)
    rejectPair({users:[...pair.users.slice(0,-1),{...pair.users.at(-1),text:prose}]},/wrong mark or pointer/)
  }
  reject(()=>queueTime({...pair,out:[pair.out[0],{queuedAt:secondAt+30000}],starts:[]},true),/second letter waited .*\(30000 ms\) \[sent2, queued2, start3\]/)
  const extra=nextText+'\n    read: "'+f.ref+'"'
  rejectPair({prompts:[f.prompt,text,extra]},/wrong mark or pointer/)
  rejectPair({users:[...pair.users.slice(0,-1),{...pair.users.at(-1),text:extra}]},/wrong mark or pointer/)
  rejectPair({prompts:[f.prompt,text,nextText.replace(f.ref,m.ref)]},/wrong mark or pointer/)
  rejectPair({archive:[second,second]},/archived/)
  rejectPair({archive:[m,second,second]},/archived/)
  const renamed=join(done,"renamed.json")
  fs.renameSync(join(done,name),renamed)
  try { reject(()=>snapshot(f),/archive filename mismatch/) }
  finally { fs.renameSync(renamed,join(done,name)) }
  reject(()=>delivered({...pair,out:[...restored.out,{...nextOut,queuedAt:at}]},true),/not queued after/)
  reject(()=>delivered({...pair,archive:[m,m]},true),/archived/)
  reject(()=>delivered({...pair,log:[row,row]},true),/delivery log/)
  reject(()=>delivered({...pair,out:[...restored.out,{...nextOut,mark}]},true),/reused/)
  reject(()=>delivered({...pair,out:[...restored.out,{...nextOut,gave:[...nextOut.gave,...nextOut.gave]}]},true),/bridge repeated/)
  reject(()=>delivered({...pair,ends:pair.ends.slice(0,2)},true),/completed turn/)
  reject(()=>delivered({...pair,users:[...pair.users,pair.users.at(-1)]},true),/repeated letter/)
  reject(()=>delivered({...pair,prompts:[...pair.prompts,nextText]},true),/repeated letter/)
  reject(()=>delivered({...pair,prompts:[f.prompt,text,text]},true),/wrong mark or pointer/)
  reject(()=>delivered({...pair,prompts:[f.prompt,wrongBase,nextText]},true),/first delivery changed/)
  reject(()=>delivered({...pair,users:[...pair.users.slice(0,-1),{...pair.users.at(-1),i:4}]},true),/user message/)
  step("offline / hidden terminal with a dummy program")
  const dummy=join(f.work,"dummy")
  configure(f,12345)
  assert.ok(read(join(f.home,"config.toml")).split("\n").includes("approvals_reviewer = "+JSON.stringify(reviewer)))
  write(dummy,"#!/bin/sh\nprintf '%s\\n' \"$@\" > args\nstty raw -echo\nprintf '\\033[6n'\ndd bs=1 count=6 of=reply 2>/dev/null\nexec sleep 15\n")
  fs.chmodSync(dummy,0o700)
  try {
    launch(f,"terminal",dummy,[],true)
    const reply=join(f.cwd,"reply")
    await until(f,"offline / cursor response",()=>fs.existsSync(reply) && read(reply)==="\x1b[1;1R",2000)
    assert.deepEqual(read(join(f.cwd,"args")).trimEnd().split("\n"),[...TEAM_FLAGS,"--",f.prompt])
  } finally { await shutdown(f) }
  console.log("LOCAL PASS: fixture and judge only. No Codex, bridge or model launched.")
}

async function main() {
  requireThat(process.argv.length<=3 && [undefined,"--local","--prove-red"].includes(mode),
    "usage: node selftest-codex.mjs [--prove-red | --local]")
  process.umask(0o077)
  const started=performance.now()
  const base=resolve(process.env.BENCH_BASE||cache)
  let ancestor=base
  while (!fs.existsSync(ancestor)) ancestor=dirname(ancestor)
  const outsideTmp=p=>requireThat(p!=="/tmp" && !p.startsWith("/tmp/"),"scratch must be outside /tmp")
  outsideTmp(fs.realpathSync(ancestor))
  dir(base)
  const parent=fs.realpathSync(base)
  outsideTmp(parent)
  scratch=fs.mkdtempSync(join(parent,"delivery-"))
  console.log("scratch "+scratch)
  console.log("Clean child environment. Caller identity, account and registry are not inherited.")
  step("compare expert flags and reviewer with codex/windows.mjs")
  checkWindow(read(join(tree,"codex/windows.mjs")))
  if (mode==="--local") { step("offline / check mutant targets"); checkMutants() }
  hub()
  if (mode==="--local") await local()
  else {
    step("find Codex and check the bench files")
    codex=findCodex()
    for (const p of [bridge,join(bus,"comm.mjs"),kit,codex,"/usr/bin/script"]) fs.accessSync(p)
    console.log("bridge "+bridge+"\nbus "+bus+"\nCodex "+codex)
    await arm(false)
    if (!interrupted) await arm(true)
  }
  requireThat(!interrupted,interrupted)
  step("cleanup")
  fs.rmSync(scratch,{recursive:true,force:true})
  console.log("elapsed "+(mode||"plain")+" "+Math.round(performance.now()-started)+" ms")
  if (mode!=="--local") console.log(red?"PASS --prove-red: at rest and after the long turn, the pending letter and a new one each arrived once on the restored bridge.":
    "PASS: delivered once at rest, again after 13 s of rest, and once after a 15 s turn. Now run with --prove-red.")
}
for (const sig of ["SIGINT","SIGTERM","SIGHUP"]) process.on(sig,()=>{interrupted=sig})
main().catch(e=>{
  console.error("FAIL during "+stage+": "+e.message)
  if (scratch) console.error("Kept for diagnosis: "+scratch)
  process.exitCode=1
})
