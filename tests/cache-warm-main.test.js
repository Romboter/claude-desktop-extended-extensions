"use strict";
// cache-warm main: the page-facing handlers (snapshot, setOff) with a fake electron and api.
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), Module = require("module");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-"));
const load = Module._load;
Module._load = function (req, ...a) { return req === "electron" ? { app: { getPath: () => dir } } : load.call(this, req, ...a); };
const main = require("../extensions/cache-warm/main.js");
const handlers = {}, logs = [];
main.start({ dataDir: () => dir, options: { hours: 3, rewrites: 1 }, log: (...a) => logs.push(a.join(" ")), handle: (c, f) => { handlers[c] = f; } });

assert.deepStrictEqual(handlers.snapshot().sessions, {}, "no warmer yet: empty snapshot");
assert.strictEqual(handlers.setOff({}, "s1", true).ok, true);
assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, "off.json"), "utf8")), ["s1"], "off list saved");
assert.deepStrictEqual(handlers.snapshot().off, ["s1"]);
assert.strictEqual(handlers.setOff({}, "", true).ok, false, "bad id refused");
handlers.setOff({}, "s1", false);
assert.deepStrictEqual(handlers.snapshot().off, [], "switched back on");

// a second start reads the saved list
handlers.setOff({}, "s2", true);
const h2 = {}; main.start({ dataDir: () => dir, options: {}, log() {}, handle: (c, f) => { h2[c] = f; } });
assert.deepStrictEqual(h2.snapshot().off, ["s2"], "off list survives a restart");
fs.rmSync(dir, { recursive: true, force: true });
console.log("cache-warm-main.test ok");
