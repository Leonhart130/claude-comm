// Preloaded into Node's side of the judge (NODE_OPTIONS): /tmp lists only the sockets the scenario names, so that no run of
// a Node tool meets a real terminal server. The program's side has the same door in its stand-in build (JUDGE_SOCKETS).
const fs = require("fs")
const real = fs.readdirSync
fs.readdirSync = function (path, ...rest) {
	if (path === "/tmp" && process.env.JUDGE_SOCKETS !== undefined) return process.env.JUDGE_SOCKETS.split(" ").filter(Boolean)
	return real.call(this, path, ...rest)
}
require("module").syncBuiltinESMExports()
