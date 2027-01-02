// Run separately with node test/proof-parts.mjs. No boot, build, registry or external command.
// Cut the four jobs down to callbacks. Exercise the production inventory, adapter, keys and disk receipts.
import * as fs from "node:fs"
import { join, dirname, isAbsolute } from "node:path"
import { tmpdir } from "node:os"
import { createHash, randomUUID } from "node:crypto"
import assert from "node:assert/strict"
import { format } from "node:util"

const source = fs.readFileSync(new URL("boot-red.mjs", import.meta.url), "utf8")
const boot = fs.readFileSync(new URL("../bin/boot.mjs", import.meta.url), "utf8")
const real = JSON.parse(boot.match(/const PROVE_RED_REAL_ARMS = (.*)/)[1])
const plan = ["stub", "control", "note", "anchor"]
const base = fs.mkdtempSync(join(tmpdir(), "proof-parts-"))
function engine(code) {
	const root = fs.mkdtempSync(join(base, "run-"))
	const dir = join(root, ".parts-v1")
	fs.mkdirSync(dir, {mode:0o700})
	const state = { head: "a".repeat(40), binary: "A", dirty: false, calls: [], safe: true }
	const process = { execPath: "/tools/node", getuid: () => globalThis.process.getuid(), env: {} }
	const inputs = { join, dirname, isAbsolute, createHash, randomUUID, process,
		...Object.fromEntries(Object.entries(fs).filter(([k]) => k.endsWith("Sync"))),
		execFileSync(bin, args) {
			if (bin === "/bin/sh") return "/tools/" + args.at(-1)
			assert.equal(bin, "git")
			if (args.includes("status")) return state.dirty ? " M changed" : ""
			assert(args.includes("rev-parse"))
			return state.head
		},
		realpathSync: path => path,
		writeFileSync(path, text, opts) {
			if (state.full) {
				fs.writeFileSync(path, "", opts)
				throw Error("disk full")
			}
			fs.writeFileSync(path, text, opts)
		},
		readFileSync(path, ...args) {
			if (path.startsWith(root + "/")) return fs.readFileSync(path, ...args)
			if (path.endsWith("/tmp-room.sh")) return path+(state.comment||"")
			if (path === "/tools/built") return state.binary
			assert(!/\/(when-free|guarded)\.sh$/.test(path))
			return path
		},
	}
	const factory = code.slice(code.indexOf("export function proofParts()")).replace("export ", "")
	const parts = Function(...Object.keys(inputs), factory + "\nreturn proofParts()")(...Object.values(inputs))
	const measure = () => {
		process.env.REL_HEAD = state.head
		return parts.identity("/tree", "/tools/built", "/drivers", "/queue")
	}
	const names = parts.inventory(code, real)
	const stub = names.filter(n => !real.includes(n))
	const adapter = code.slice(code.indexOf("if (!tool.parts) playStub()"), code.indexOf("// A RUN THAT ASSERTED NOTHING"))
	const initial = code.match(/let failed = 0, observe = .*pendingOnly = (?:true|false)/)[0]
	const verdict = code.slice(code.indexOf("const nothingRan = ONLY"),code.indexOf("\n}",code.indexOf("const nothingRan = ONLY")))
	assert(verdict.includes("could NOT be reddened"))
	const cut = Function("tool","real","checkpoint","code","stub","state","measure","globalThis","join",`
		let console=globalThis.console, fastAfter, realControl, ran=0, status, record
		const first=measure(), startedAt=new Date().toISOString(), OK=0, WARN=2, registryVerdict=()=>[state.safe,"changed 827.json"]
		const LV=["OK","","RED"], ONLY=state.only, skipped=0, T0=Date.now(), age=()=>"", SELF="/tree", PROVE_RED_FILE="proof"
		const provenHead=first.head, provenRelease="v1", provenDetector="same", provenDirty=false
		const process={exit:n=>status=n}, writeProveRed=(_,r)=>record=r
		${initial}
		${code.slice(code.indexOf("const verdictOf = (r)"),code.indexOf("let realControl = null"))}
		function enter(part) {
			state.calls.push(part)
			if (part===state.change) state.binary+="!"
			if (part===state.manual) failed++
			if (part===state.print) console.log("  ✗ by hand")
			if (part===state.stderr) console.error("  ✗ from stderr")
			if (part===state.throwAt) throw state.value
			if (part===state.crash) throw new TypeError("broken "+part)
		}
		function playStub() {
			enter("stub")
			for(const name of stub) { ran++; if(observe) observe(name,true) }
			fastAfter=state.blind?OK:WARN
		}
		function playReal(p) {
			enter(p)
			if (p==="control") realControl=state.bad?{level:2,causes:["failed:A99"],kept:"; its output KEPT in /fixture/control.out"}:{level:OK}
			if (p==="note") observe(real[0],true)
		}
		const judgeAnchor=after=>observe(real[1],after===WARN && realControl.level===OK)
		${adapter.replace('readFileSync(fileURLToPath(import.meta.url), "utf8")',"code")}
		${verdict}
		return {status,failed,history,proofAt,ran,record}
	`)
	const run = () => {
		state.calls = []; state.output=[]
		return cut(state.ordinary?{}:{parts:{...parts,runParts:opts=>parts.runParts({...opts,log:()=>{}})}},real,state.label||dir,code,stub,state,measure,{console:{
			log(line) {
				if (state.cut && line.includes("✗ by hand")) {
					state.visible = reds(dir).map(readRed)
					throw Error("cut")
				}
				state.output.push(line)
			}, error(){}
		}},join)
	}
	const file = part => join(dir,part+".json")
	const has = part => fs.existsSync(file(part))
	const green = expected => {
		const result=run()
		assert.equal(result.status,0,result.history)
		assert.equal(result.ran,names.length)
		assert.deepEqual(state.calls,expected)
	}
	return {parts,dir,state,run,green,file,has,names,measure}
}

const reds = dir => fs.readdirSync(dir).filter(f => /^red-.*\.json$/.test(f)).map(f=>join(dir,f))
const readRed = path => JSON.parse(fs.readFileSync(path,"utf8")).data
const explain = path => fs.writeFileSync(path+".why","diagnosis\n")
// Drive the actual exception printer without exiting the test process.
function refusal(run) {
	const outer = source.slice(source.indexOf("export function proveRed(tool)"),source.indexOf("function runProof(tool)"))
	const print = Function("runProof","console","process",outer.replace("export ","")+"\nproveRed({parts:true})")
	const lines=[]
	print(run,{error: value=>lines.push(format(value))},{exit: status=>assert.equal(status,1)})
	return lines
}
const historyChecks = [
	["same commit, different launcher", ({state,dir,run,green})=>{
		state.manual="note"
		assert(run().status)
		const [path]=reds(dir)
		state.manual=null
		state.comment="// edited"
		const later=run()
		assert.deepEqual(state.calls,plan)
		assert(later.status && later.history.includes(path+".why"))
		explain(path)
		green([])
		state.head="d".repeat(40)
		green(plan)
		assert(!run().history.includes("diagnosis"))
	}],
	["exception", ({state,dir,run,green,has})=>{
		state.crash="control"
		const lines=refusal(run)
		assert.match(lines.at(-1),/^proof parts: .*broken control/)
		assert.match(lines[0],/TypeError: broken control\n\s+at enter/)
		assert(!has("control"))
		const [path]=reds(dir)
		assert(path)
		const red=readRed(path)
		assert.equal(red.part,"control")
		assert(lines.at(-1).endsWith(path+".why"))
		assert.match(red.line,/TypeError: broken control\n\s+at enter/)
		state.crash=null
		assert(run().history.includes(path+".why"))
		assert.deepEqual(state.calls,plan.slice(1))
		explain(path)
		green([])
	}],
	...["stub","final"].map(part=>["registry "+part, ({state,dir,run,green,has})=>{
		if (part==="final") green(plan)
		state.safe=false
		assert.throws(run,/registry changed/)
		const [path]=reds(dir)
		assert(path)
		assert.equal(readRed(path).part,part)
		assert.match(readRed(path).line,/827\.json/)
		assert.equal(has("stub"),part==="final")
		state.safe=true
		assert(run().history.includes(path+".why"))
		explain(path)
		green([])
	}]),
	["interrupted write", ({state,dir,run,green,has})=>{
		state.print="stub"
		state.full=true
		const lines=refusal(run)
		assert(!has("stub"))
		state.full=false
		state.print=null
		const later=run()
		assert.equal(later.status,1,later.history)
		assert.match(lines.at(-1),/stub \/ by hand could not be kept \(disk full\):\s+✗ by hand/)
		const paths=reds(dir)
		assert.equal(paths.length,1)
		assert.equal(fs.statSync(paths[0]).size,0)
		assert(later.history.includes(paths[0]+".why"))
		explain(paths[0])
		green([])
	}],
	["next label", ({state,dir,run,green})=>{
		state.manual="stub"
		assert.equal(run().status,1)
		const [path]=reds(dir)
		state.manual=null
		state.label=join(dirname(dir),".parts-v2")
		const later=run()
		assert.deepEqual(state.calls,plan)
		assert.equal(later.status,1,later.history)
		assert(later.history.includes(path+".why"))
		explain(path)
		green([])
		assert(run().history.includes(path))
		state.head="d".repeat(40)
		green(plan)
		assert(!run().history.includes(path))
	}],
	["neighbours", ({state,dir,run,green})=>{
		const up=dirname(dir)
		const cutRed=(folder,name)=>{
			fs.mkdirSync(join(up,folder),{mode:0o700})
			const path=join(up,folder,"red-"+state.head+"-"+name+".json")
			fs.writeFileSync(path,"")
			return path
		}
		fs.writeFileSync(join(up,".parts-file"),"")
		fs.mkdirSync(join(up,".parts-v0"))
		const cuts=[cutRed(".parts-v2","1"),cutRed(".parts-v3","2")]
		const r=run()
		assert.equal(r.status,1)
		for (const path of cuts) {
			assert(r.history.includes("unreadable red "+path))
			explain(path)
		}
		const closed=join(up,".parts-v2")
		fs.chmodSync(closed,0)
		try { assert.throws(run,/EACCES/) } finally { fs.chmodSync(closed,0o700) }
		green([])
	}],
	["torn red", ({state,dir,run,green})=>{
		state.manual="anchor"
		assert(run().status)
		state.manual=null
		const [path]=reds(dir)
		for (const raw of ["","{","{}"]) {
			fs.writeFileSync(path,raw)
			const r=run()
			assert(r.status && r.history.includes("unreadable red") && r.history.includes(path+".why"))
			explain(path)
			green([])
			fs.unlinkSync(path+".why")
		}
	}],
	["legacy red", ({state,dir,run,green})=>{
		state.manual="control"
		assert(run().status)
		const [path]=reds(dir), {key}=readRed(path)
		const id=createHash("sha256").update(JSON.stringify(key)).digest("hex")
		const legacy=join(dir,"red-"+id+"-"+randomUUID()+".json")
		fs.renameSync(path,legacy)
		state.manual=null
		state.binary="B"
		assert(run().history.includes(legacy+".why"))
		explain(legacy)
		green([])
		state.head="e".repeat(40)
		assert(!run().history.includes("diagnosis"))
	}],
]

const review = [
	["link explanation", "st?.isFile()", "st && (st.isFile() || st.isSymbolicLink())", ({state,dir,run})=>{
		state.manual="note"
		assert(run().status)
		state.manual=null
		const [path]=reds(dir)
		fs.writeFileSync(path+".answer","cause")
		fs.symlinkSync(path+".answer",path+".why")
		const r=run()
		assert(r.status && r.history.includes(path+".why"))
	}],
	["stderr", 'error: capture("error")', 'error: globalThis.console.error', ({state,dir,run})=>{
		state.stderr="anchor"
		assert(run().status)
		assert.equal(reds(dir).length,1)
		assert.equal(readRed(reds(dir)[0]).line,"  ✗ from stderr")
	}],
	["restore console", "\n\t\tconsole = globalThis.console\n\t\thistory", "\n\t\thistory", ({state,dir,run})=>{
		state.manual="stub"
		assert(run().status)
		state.manual=null
		assert(run().status)
		assert.equal(reds(dir).length,1)
	}],
	["witness detail", 'record("real control", line)', 'record("real control", "✗ control failed")', ({state,dir,run})=>{
		state.bad=true
		assert(run().status)
		assert.equal(reds(dir).length,1)
		assert.equal(readRed(reds(dir)[0]).line,'real control RED ["failed:A99"]; its output KEPT in /fixture/control.out')
	}],
]


// Use the real snapshots with an in-memory session directory and pid table.
function registryChecks() {
	const snapshot=source.slice(source.indexOf("const snapReal = ()"),source.indexOf("// 🔴 THE IDENTITY VARIABLE"))
	const judge=source.slice(source.indexOf("function registryVerdict()"),source.indexOf("if (!tool.parts) playStub()"))
	const make=Function("readdirSync","readFileSync","createHash","join","existsSync","homedir","REAL_REG","tmp",
		snapshot+judge+"\nreturn registryVerdict")
	const own="/fake/.claude/projects/x/", entry=t=>JSON.stringify({transcript:t})
	for (const [label,next,alive,pass,extra] of [
		["clear then close",own+"b",false,true],
		["clear while alive",own+"b",true,true],
		["unchanged",own+"a",true,true],
		["pruned",undefined,false,true],
		["vanished",undefined,true,false],
		["foreign transcript","/elsewhere/b",true,false],
		["fixture","/fixture/b",false,false],
		["missing transcript",null,false,false],
		["new session",own+"a",true,true,own+"new"],
		["leaked fixture",own+"a",true,false,"/fixture/new"],
	]) {
		const files={"827.json":entry(own+"a")}
		const verdict=make(()=>Object.keys(files),p=>files[p.slice(5)],createHash,join,
			p=>alive && p==="/proc/827",()=>"/fake","/reg","/fixture")
		if (next===undefined) delete files["827.json"]
		else files["827.json"]=entry(next)
		if (extra) files["828.json"]=entry(extra)
		const [ok,detail]=verdict()
		assert.equal(ok,pass,label+" "+detail)
		if (!pass) assert(detail.includes(extra?"828.json":"827.json"))
	}
}

function bootNote(record) {
	const code=boot.slice(boot.indexOf("function proveRedNote(root)"),boot.indexOf("let worst = OK"))
	return Function("join","readDoc",`
		const WARN=2, OK=0, PROVE_RED_FILE="proof", pendingStart=()=>null, age=()=>"now"
		const detectorPrint=()=>"same", newestRelease=()=>({label:"v1"})
		${code}
		return proveRedNote("/tree")
	`)(join,()=>JSON.stringify(record))
}

const more = [
	["head in name", "if (data.head !== key.head && !f.startsWith(prefix)) continue","if (data.head !== key.head) continue", ({state,dir,run})=>{
		state.head="b".repeat(40)
		state.manual="note"
		assert.equal(run().status,1)
		state.manual=null
		state.head="a".repeat(40)
		const [old]=reds(dir), path=join(dir,"red-"+state.head+"-x.json")
		fs.renameSync(old,path)
		const r=run()
		assert.equal(r.status,1)
		assert(r.history.includes("unreadable red "+path))
	}],
	["link and directory","if (lstatSync(path).isFile()) {","if (!lstatSync(path).isFile()) continue; {",({state,dir,run})=>{
		const folder=join(dir,"red-"+state.head+"-folder.json"), link=folder+"-link.json"
		fs.mkdirSync(folder)
		fs.symlinkSync(folder,link)
		const r=run()
		assert.equal(r.status,1)
		for (const p of [link,folder]) assert(r.history.includes("unreadable red "+p))
	}],
	["bad check","if (data && check === digest(data) && data.head","if (data && data.head",({state,dir,run})=>{
		state.manual="note"
		assert.equal(run().status,1)
		state.manual=null
		const [path]=reds(dir)
		fs.writeFileSync(path,JSON.stringify({data:readRed(path),check:"wrong"}))
		assert(run().history.includes("unreadable red "+path))
	}],
	["throw string","e?.stack || String(e)","e.stack",({state,dir,run})=>{
		state.throwAt="stub"
		state.value="short failure"
		assert.throws(run,/short failure/)
		assert.equal(readRed(reds(dir)[0]).line,state.value)
	}],
	["red part","pendingOnly: passed && !clear","pendingOnly: !clear",({state,run})=>{
		state.manual="anchor"
		const r=run()
		assert.equal(r.status,1)
		assert.doesNotMatch(state.output.join("\n"),/all parts passed/)
		assert.equal(r.record.verdict,"red")
		assert.equal(r.record.failed,1)
	}],
	["ordinary","history = \"\", pendingOnly = false","history = \"\", pendingOnly = true",({state,run})=>{
		state.ordinary=true
		for (const only of [null,"stub"]) for (const red of [false,true]) {
			state.only=only
			state.manual=red?"stub":null
			const r=run()
			assert.doesNotMatch(state.output.join("\n"),/all parts passed/)
			assert.equal(r.status,Number(red))
			if (only) assert.equal(r.record,undefined)
			else {
				assert.equal(r.record.verdict,red?"red":"green")
				assert.equal(bootNote(r.record).level,red?2:0)
			}
		}
	}],
]

const checks = [
	...more,
	...review,
	["M1", "digest(data.key) !== id || ", "", ({state,green})=>{
		green(plan); state.head="b".repeat(40); green(plan)
	}],
	["M2", "data.parent !== parent || ", "", ({green,file})=>{
		green(plan); fs.unlinkSync(file("control")); green(plan.slice(1))
	}],
	["M3", 'fixed()\n\t\t\t\t\tdata = { v: 2', 'data = { v: 2', ({state,run,has})=>{
		state.change="control"
		assert.throws(run,/inputs changed/)
		assert(!has("control"))
	}],
	["M4","passed !== true || red.length || seen.size","passed !== true || seen.size",({parts,dir,names,measure,has})=>{
		const result=parts.runParts({dir,names,real,measure,safe:()=>true,log:()=>{},play(part,report){
			if(part==="stub") for (const n of names.filter(n=>!real.includes(n))) report(n,n!==names[0])
			if(part==="note") report(real[0],true)
			if(part==="anchor") report(real[1],true)
			return true
		}})
		assert(!result.ok && !has("stub"))
	}],
	["M5","if (fastAfter !== WARN)","fastAfter = WARN; if (fastAfter !== WARN)",({state,run,has})=>{
		state.blind=true
		assert(run().status && !has("stub"))
	}],
	["M6",'const line = "real control "','realControl.level = OK; const line = "real control "',({state,run,has})=>{
		state.bad=true
		assert(run().status && !has("control"))
	}],
	["M7","[process.execPath, binary, ...","[process.execPath, ...",({state,green})=>{
		green(plan); state.binary="B"; green(plan)
	}],
	["M8",'need(!git(root, "status", "--porcelain", "--untracked-files=all"), "tree changed")',"",({state,run,has})=>{
		state.dirty=true
		assert.throws(run,/tree changed/); assert(!has("stub"))
	}],
	...plan.map(part=>{
		const condition=part==="stub"?"fastAfter === WARN":part==="control"?"realControl.level === OK":""
		return ["B-1 "+part,condition?"return "+condition+" && !failed":"if (part === \"anchor\") judgeAnchor(WARN)\n\t\t\t\treturn !failed",
			condition?"return "+condition:"if (part === \"anchor\") judgeAnchor(WARN)\n\t\t\t\treturn true",({state,run,has})=>{
				state.manual=part
				for(let n=0;n<2;n++) { assert(run().status); assert(!has(part)); assert(state.calls.includes(part)) }
			}]
	}),
]
try {
	registryChecks()
	console.log("✓ registry, 10 cases")
	for (const [name,check] of historyChecks) {
		check(engine(source))
		console.log("✓ "+name)
	}
	for (const [name,find,replacement,check] of checks) {
		assert.equal(source.split(find).length,2,name+" target")
		check(engine(source))
		const mutant=engine(source.replace(find,()=>replacement))
		assert.throws(()=>check(mutant),assert.AssertionError,name+" survived")
		console.log("✓ "+name)
	}
	const cut=engine(source)
	cut.state.cut=true
	cut.state.print="note"
	assert.throws(cut.run,/cut/)
	assert(!cut.has("note"))
	assert.deepEqual(cut.state.visible.map(x=>x.line),["  ✗ by hand"])
	const {dir,state,run,green,file,has,names}=engine(source)
	state.print="note"
	assert(run().status)
	assert(!has("note"))
	const path=join(dir,fs.readdirSync(dir).find(n=>n.startsWith("red-")))
	const {data}=JSON.parse(fs.readFileSync(path))
	assert.equal(data.part,"note")
	assert.equal(data.line,"  ✗ by hand")
	assert.equal(data.head,state.head)
	assert.equal(data.key.head,state.head)
	assert(Number.isFinite(Date.parse(data.at)))
	state.print=null
	for (const why of [null,"","  \n"]) {
		if (why!==null) fs.writeFileSync(path+".why",why)
		const r=run()
		assert(r.status && r.history.includes(path+".why") && r.history.includes("by hand"))
		assert.equal(r.failed,0)
		assert.equal(r.record.failed,0)
		assert.equal(r.record.verdict,"pending")
		const note=bootNote(r.record)
		assert.equal(note.level,2)
		assert.deepEqual(note.causes,["prove-red:pending"])
		assert.match(note.text,/pending/)
		assert.match(state.output[0],/explanation/)
		assert.doesNotMatch(state.output[0],/could NOT be reddened/)
	}
	fs.writeFileSync(path+".why","root cause\nnot printed")
	const result=run()
	assert(!result.status && result.history.includes("root cause") && !result.history.includes("not printed"))
	assert.equal(result.proofAt,new Date(Math.min(...plan.map(p=>JSON.parse(fs.readFileSync(file(p))).data.start))).toISOString())
	fs.unlinkSync(path+".why")
	state.head="c".repeat(40)
	green(plan)
	assert(fs.existsSync(path) && !run().history.includes("by hand"))
	state.safe=false
	fs.unlinkSync(file("note"))
	assert.throws(run,/registry changed/)
	assert(!has("note"))
	console.log("✓ interrupted red, explanations, key, start time, registry, "+names.length+" names")
} finally { fs.rmSync(base,{recursive:true,force:true}) }
