// Preloaded into Node's side of the judge (NODE_OPTIONS): /tmp lists only the sockets the scenario names, so that no run of
// a Node tool meets a real terminal server. The program's side has the same door in its stand-in build (JUDGE_SOCKETS).
const fs = require("fs")
const real = fs.readdirSync
const exists = fs.existsSync
const sockets = () => process.env.JUDGE_SOCKETS?.split(" ").filter(Boolean)
fs.readdirSync = function (path, ...rest) {
	if (path === "/tmp" && process.env.JUDGE_SOCKETS !== undefined) return sockets()
	return real.call(this, path, ...rest)
}
// A detached close probe checks the path before asking for the windows.
// The same private server must answer both questions. Direct probes use their own files.
fs.existsSync = function (path) {
	if (typeof path === "string" && /^\/tmp\/kitty-\d+$/.test(path) && process.env.JUDGE_SOCKETS !== undefined)
		return sockets().includes(path.slice(5))
	return exists.call(this, path)
}
require("module").syncBuiltinESMExports()
