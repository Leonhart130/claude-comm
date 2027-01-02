// Loopback Responses stub for selftest-codex.mjs. Only the initial answer can be slow.
// Record the last user prompt before replying. Never run a tool or store request headers.
import { createServer } from "node:http"
import { writeFileSync, mkdirSync, renameSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { zstdDecompressSync } from "node:zlib"

const dir = process.argv[2]
if (!dir || !isAbsolute(dir)) throw Error("usage: node codex-model.mjs <absolute scratch directory>")
const log = join(dir,"log")
mkdirSync(log,{recursive:true,mode:0o700})

const context = /^\s*(<environment_context>|<user_instructions>|<turn_aborted>|<permissions|<skills_instructions>|<recommended_plugins>|<skill>|# AGENTS\.md)/
function answer(input) {
  let prompt = ""
  for (const item of input.toReversed()) {
    if (item?.role!=="user" || (item.type && item.type!=="message")) continue
    const t = typeof item.content==="string" ? item.content : item.content.map(c=>c.text??"").join("\n")
    if (context.test(t)) continue
    prompt = t.replace(/^\s*<hook_prompt[^>]*>([\s\S]*)<\/hook_prompt>\s*$/, "$1").trim()
    break
  }
  const initial = /^(Slow 15: )?answer ([0-9a-f]{20})$/.exec(prompt)
  return {prompt,delay:initial?.[1]?15:0,text:initial?.[2]??"ok"}
}
const usage = {input_tokens:1200,input_tokens_details:{cached_tokens:0},output_tokens:12,
  output_tokens_details:{reasoning_tokens:0},total_tokens:1212}
let count = 0
function serve(req,res) {
  if (req.method!=="POST" || req.url!=="/v1/responses") return res.writeHead(404).end()
  const chunks = []
  req.on("data",chunk=>chunks.push(chunk))
  req.on("end",()=>{
    let answered
    try {
      let raw = Buffer.concat(chunks)
      if (req.headers["content-encoding"]==="zstd") raw = zstdDecompressSync(raw)
      answered = answer(JSON.parse(raw.toString("utf8")).input)
    } catch { return res.writeHead(400).end() }
    const n = ++count, file = join(log,String(n).padStart(5,"0")+".json")
    writeFileSync(file+".tmp",JSON.stringify({answered}),{mode:0o600})
    renameSync(file+".tmp",file)
    function reply() {
      if (res.destroyed) return
      const id = "resp_"+n
      const item = {type:"message",role:"assistant",id:"msg_"+n,content:[{type:"output_text",text:answered.text}]}
      res.writeHead(200,{"content-type":"text/event-stream","cache-control":"no-cache"})
      const emit = e=>res.write("event: "+e.type+"\ndata: "+JSON.stringify(e)+"\n\n")
      emit({type:"response.created",response:{id}})
      emit({type:"response.output_item.done",item})
      emit({type:"response.completed",response:{id,usage}})
      res.end()
    }
    if (!answered.delay) return reply()
    const timer = setTimeout(reply,answered.delay*1000)
    res.on("close",()=>clearTimeout(timer))
  })
}

const server = createServer(serve)
server.listen(0,"127.0.0.1",()=>{
  const file = join(dir,"model-port")
  writeFileSync(file+".tmp",String(server.address().port)+"\n",{mode:0o600})
  renameSync(file+".tmp",file)
})
