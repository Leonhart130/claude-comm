// Preloaded in the judge's Node runs of wake and reopen (NODE_OPTIONS=--require): the socket names of /tmp are JUDGE_SOCKETS, so that no run of the
// judge meets a real terminal. The program's side reads the same variable, in its test build alone (toolbox/src/terminal/kitty.rs).
const fs = require("node:fs")
const real = fs.readdirSync
fs.readdirSync = (path, ...rest) => path === "/tmp" && process.env.JUDGE_SOCKETS !== undefined ? process.env.JUDGE_SOCKETS.split(" ").filter(Boolean).sort() : real(path, ...rest)
require("node:module").syncBuiltinESMExports()
