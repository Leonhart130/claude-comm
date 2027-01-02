// Run separately with node test/proof-parts.mjs. No boot, build, registry or external command.
// Cut the four jobs down to callbacks. Exercise the production inventory, adapter, keys and disk receipts.
import * as fs from "node:fs"
import { join, isAbsolute } from "node:path"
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
	const dir = fs.mkdtempSync(join(base, "run-"))
	const state = { head: "a".repeat(40), binary: "A", dirty: false, calls: [], safe: true }
	const process = { execPath: "/tools/node", getuid: () => globalThis.process.getuid(), env: {} }
	const inputs = { join, isAbsolute, createHash, randomUUID, process,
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
			if (path.startsWith(dir + "/")) return fs.readFileSync(path, ...args)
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
	const end = code.lastIndexOf("boot row(s) could NOT be reddened")
	const verdict = code.slice(code.lastIndexOf("console.log(",end),code.indexOf("console.log(",end))
	assert(verdict.includes("could NOT be reddened"))
	const cut = Function("tool","real","checkpoint","code","stub","state","measure","globalThis",`
		let console=globalThis.console, pendingOnly=false, fastAfter, realControl, failed=0, accumulated=0, ran=0, observe, history, proofAt
		const first=measure(), startedAt=new Date().toISOString(), OK=0, WARN=2, registryVerdict=()=>[state.safe,"changed 827.json"]
		const LV=["OK","","RED"], nothingRan=false, skipped=0
		${code.slice(code.indexOf("const verdictOf = (r)"),code.indexOf("let realControl = null"))}
		function enter(part) {
			state.calls.push(part)
			if (part===state.change) state.binary+="!"
			if (part===state.manual) failed++
			if (part===state.print) console.log("  ✗ by hand")
			if (part===state.stderr) console.error("  ✗ from stderr")
			if (part===state.crash) throw new TypeError("broken "+part)
		}
		function playStub() {
			enter("stub")
			for(const name of stub) observe(name,true)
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
		return {failed,history,proofAt,ran}
	`)
	const run = () => {
		state.calls = []; state.output=[]
		return cut({parts:{...parts,runParts:opts=>parts.runParts({...opts,log:()=>{}})}},real,dir,code,stub,state,measure,{console:{
			log(line) {
				if (state.cut && line.includes("✗ by hand")) {
					state.visible = reds(dir).map(readRed)
					throw Error("cut")
				}
				state.output.push(line)
			}, error(){}
		}})
	}
	const file = part => join(dir,part+".json")
	const has = part => fs.existsSync(file(part))
	const green = expected => {
		const result=run()
		assert.equal(result.failed,0,result.history)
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
		assert(run().failed)
		const [path]=reds(dir)
		state.manual=null
		state.comment="// edited"
		const later=run()
		assert.deepEqual(state.calls,plan)
		assert(later.failed && later.history.includes(path+".why"))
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
	["atomic red", ({state,dir,run,has})=>{
		state.manual="stub"
		state.full=true
		assert.throws(run,/disk full/)
		assert(!has("stub"))
		assert.deepEqual(fs.readdirSync(dir),[])
		state.full=false
		assert(run().failed)
		assert.equal(reds(dir).length,1)
		assert(reds(dir)[0].includes("red-"+state.head+"-"))
	}],
	["torn red", ({state,dir,run,green})=>{
		state.manual="anchor"
		assert(run().failed)
		state.manual=null
		const [path]=reds(dir)
		for (const raw of ["","{","{}"]) {
			fs.writeFileSync(path,raw)
			const r=run()
			assert(r.failed && r.history.includes("unreadable red") && r.history.includes(path+".why"))
			explain(path)
			green([])
			fs.unlinkSync(path+".why")
		}
	}],
	["legacy red", ({state,dir,run,green})=>{
		state.manual="control"
		assert(run().failed)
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
		assert(run().failed)
		state.manual=null
		const [path]=reds(dir)
		fs.writeFileSync(path+".answer","cause")
		fs.symlinkSync(path+".answer",path+".why")
		const r=run()
		assert(r.failed && r.history.includes(path+".why"))
	}],
	["stderr", 'error: capture("error")', 'error: globalThis.console.error', ({state,dir,run})=>{
		state.stderr="anchor"
		assert(run().failed)
		assert.equal(reds(dir).length,1)
		assert.equal(readRed(reds(dir)[0]).line,"  ✗ from stderr")
	}],
	["restore console", "\n\t\tconsole = globalThis.console\n\t\thistory", "\n\t\thistory", ({state,dir,run})=>{
		state.manual="stub"
		assert(run().failed)
		state.manual=null
		assert(run().failed)
		assert.equal(reds(dir).length,1)
	}],
	["witness detail", 'record("real control", line)', 'record("real control", "✗ control failed")', ({state,dir,run})=>{
		state.bad=true
		assert(run().failed)
		assert.equal(reds(dir).length,1)
		assert.equal(readRed(reds(dir)[0]).line,'real control RED ["failed:A99"]; its output KEPT in /fixture/control.out')
	}],
]


const checks = [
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
		assert(run().failed && !has("stub"))
	}],
	["M6",'const line = "real control "','realControl.level = OK; const line = "real control "',({state,run,has})=>{
		state.bad=true
		assert(run().failed && !has("control"))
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
				for(let n=0;n<2;n++) { assert(run().failed); assert(!has(part)); assert(state.calls.includes(part)) }
			}]
	}),
]
try {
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
	assert(run().failed)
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
		assert(r.failed && r.history.includes(path+".why") && r.history.includes("by hand"))
		assert.match(state.output.at(-1),/explanation/)
		assert.doesNotMatch(state.output.at(-1),/could NOT be reddened/)
	}
	fs.writeFileSync(path+".why","root cause\nnot printed")
	const result=run()
	assert(!result.failed && result.history.includes("root cause") && !result.history.includes("not printed"))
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
