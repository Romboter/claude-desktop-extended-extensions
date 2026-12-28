"use strict";
// Run: node tests/cu-escape-abort.test.js   (no framework; throws on failure)
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ext = path.join(__dirname, "..", "extensions", "cu-escape-abort");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "cu-escape-abort-upstream.json"), "utf8")).escape;
const rx = (p) => new RegExp(p.find, "g");
const [A, B, C] = manifest.patches;
assert.strictEqual((sample.match(rx(A)) || []).length, A.count);
assert.strictEqual((sample.match(rx(B)) || []).length, B.count);
const out = sample.replace(rx(A), A.replace).replace(rx(B), B.replace);
assert(out.includes('function pAi(){if(globalThis.__cdxCuEsc?.arm(uAi,zx.currentHolder,pAi)===true){if(SI){u.globalShortcut.unregister("Escape");SI=!1;aAi=0}return}if(!SI){aAi=0;try{if(!u.globalShortcut.register("Escape",uAi))'), out);
assert(out.includes('function mAi(){globalThis.__cdxCuEsc?.disarm();SI&&(u.globalShortcut.unregister("Escape")'), out);
new Function("var zx,SI,aAi,CI,xI,u,R;" + out + ";return gAi"); // still parses
// Claude's own Escape waits for our watcher to have let go
assert.strictEqual((sample.match(rx(C)) || []).length, C.count);
assert(sample.replace(rx(C), C.replace).includes("await P().then(async(__cdxR)=>{await globalThis.__cdxCuEsc?.settled();return __cdxR}):()=>void 0;"));
// newer Linux builds add a Wayland check to the condition: matched, and kept
const way = sample.replace("if(!SI){", "if(!(SI||X_())){");
assert.strictEqual((way.match(rx(A)) || []).length, A.count);
assert(way.replace(rx(A), A.replace).includes('return}if(!(SI||X_())){aAi=0;try{'));
// the real chunk, when the scratch copy exists
const real = (process.env.CDX_SAMPLES || "samples") + "/cw-sample";
if (fs.existsSync(real)) {
  const t = fs.readdirSync(real).filter((f) => /^index\.chunk-.*\.js$/.test(f)).map((f) => fs.readFileSync(path.join(real, f), "utf8"));
  for (const p of manifest.patches) assert.strictEqual(t.reduce((n, x) => n + (x.match(rx(p)) || []).length, 0), p.count);
}
// hooks: the watcher answers false off-Linux-bridge, never throws
const watch = require(path.join(ext, "watch.js"));
assert.strictEqual(watch.select({ XDG_SESSION_TYPE: "x11", DISPLAY: ":0" }).bridge, "x11-bridge");
assert.strictEqual(watch.select({ XDG_SESSION_TYPE: "wayland", XDG_CURRENT_DESKTOP: "GNOME" }).bridge, null);
console.log("ok");
