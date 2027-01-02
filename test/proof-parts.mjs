// Run separately with node test/proof-parts.mjs. No boot, build, registry or external command.
// Cut the four jobs down to callbacks. Exercise the production inventory, adapter, keys and disk receipts.
import * as fs from "node:fs"
import { join, isAbsolute } from "node:path"
import { tmpdir } from "node:os"
import { createHash, randomUUID } from "node:crypto"
import assert from "node:assert/strict"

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
		readFileSync(path, ...args) {
			if (path.startsWith(dir + "/")) return fs.readFileSync(path, ...args)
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
	const cut = Function("tool","real","checkpoint","code","stub","state","measure","globalThis",`
		let console=globalThis.console, fastAfter, realControl, failed=0, accumulated=0, ran=0, observe, history, proofAt
		const first=measure(), startedAt=new Date().toISOString(), OK=0, WARN=2, registryVerdict=()=>[state.safe], verdictOf=r=>r.level
		function enter(part) {
			state.calls.push(part)
			if (part===state.change) state.binary+="!"
			if (part===state.manual) failed++
			if (part===state.print) {console.log("  ✗ by hand"); throw Error("cut")}
		}
		function playStub() {
			enter("stub")
			for(const name of stub) observe(name,true)
			fastAfter=state.blind?OK:WARN
		}
		function playReal(p) {
			enter(p)
			if (p==="control") realControl={level:state.bad?WARN:OK}
			if (p==="note") observe(real[0],true)
		}
		const judgeAnchor=after=>observe(real[1],after===WARN && realControl.level===OK)
		${adapter.replace('readFileSync(fileURLToPath(import.meta.url), "utf8")',"code")}
		return {failed,history,proofAt,ran}
	`)
	const run = () => {
		state.calls = []
		return cut({parts:{...parts,runParts:opts=>parts.runParts({...opts,log:()=>{}})}},real,dir,code,stub,state,measure,{console:{log(){}}})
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

const checks = [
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
	for (const [name,find,replacement,check] of checks) {
		assert.equal(source.split(find).length,2,name+" target")
		check(engine(source))
		const mutant=engine(source.replace(find,()=>replacement))
		assert.throws(()=>check(mutant),assert.AssertionError,name+" survived")
		console.log("✓ "+name)
	}
	const {dir,state,run,green,file,has,names}=engine(source)
	state.print="note"
	assert.throws(run,/cut/)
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
