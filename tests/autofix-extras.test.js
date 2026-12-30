"use strict";
// Run: node tests/autofix-extras.test.js   (no framework; throws on failure)
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ext = path.join(__dirname, "..", "extensions", "autofix-extras");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const { units } = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "autofix-extras-upstream.json"), "utf8"));
const rx = (p) => new RegExp(p.find, "g");
const P = manifest.patches;
assert.strictEqual(P.length, 10);

// which unit each patch targets, and how a unit is wrapped so it parses on its own
const target = ["guard", "model", "byNum", "branch", "sha", "sweep", "check", "completed", "dropped", "emit"];
const wrap = {
  guard: (s) => s, emit: (s) => `function f(s,r,e,o,g,i){${s};}`,
};
const parse = (k, s) => new vm.Script((wrap[k] || ((x) => `class A{${x}}`))(s));

// 1. each find matches exactly `count` times in its unit, and in no other unit
P.forEach((p, i) => {
  Object.entries(units).forEach(([k, s]) => {
    const n = (s.match(rx(p)) || []).length;
    assert.strictEqual(n, k === target[i] ? p.count : 0, `${i} (${target[i]}) vs ${k}: ${n}`);
  });
});

// 2. the spliced unit parses, and carries the hook
const patched = {};
P.forEach((p, i) => {
  const k = target[i];
  parse(k, units[k]); // fixture itself parses
  patched[k] = units[k].replace(rx(p), p.replace);
  parse(k, patched[k]);
});
for (const k of ["guard", "model", "byNum", "branch", "sha"]) assert(patched[k].includes("globalThis.__cdxAf?.author("), k);
assert.strictEqual((patched.branch.match(/__cdxAf\?\.author\(/g) || []).length, 2);
assert.strictEqual((patched.sha.match(/__cdxAf\?\.author\(/g) || []).length, 2);
assert(patched.sweep.includes("async __cdxOrigSweep(){if(!this.sweeping){"));
assert(patched.check.includes("async __cdxOrigCheck(t,n){let{sessionId:i}=t"));
assert(patched.completed.startsWith("handleTurnCompleted(t,n){try{globalThis.__cdxAf?.completed(this,t,n)}catch(__cdxE){}try{let e=this.unconfirmedWakes"));
assert(patched.dropped.startsWith("handleSendsDroppedUnsent(t,n,r){try{globalThis.__cdxAf?.dropped(this,t,n,r)}catch(__cdxE){}try{"));
assert(patched.emit.includes('this.deps.emit("turnCompleted",i,o.userMessageUuid))'));

// app 20.10192 minifies the arrow without its extra parentheses
const bare = "async byNumber(t,pr){return{ownCreate:await this.getGhLogin(t).then(v=>v===null?void 0:mine(pr,v))}}";
assert.strictEqual((bare.match(rx(P[2])) || []).length, 1, "bare arrow");
parse("byNum", bare.replace(rx(P[2]), P[2].replace));

// 3. the real chunks, when the scratch copy exists: one match per patch, a patched chunk still compiles when the original does
const real = (process.env.CDX_SAMPLES || "samples") + "/app19/app.asar.contents/.vite/build";
if (fs.existsSync(real)) {
  const files = fs.readdirSync(real).filter((f) => /^index\.chunk-.*\.js$/.test(f)).map((f) => [f, fs.readFileSync(path.join(real, f), "utf8")]);
  for (const p of P) assert.strictEqual(files.reduce((n, [, t]) => n + (t.match(rx(p)) || []).length, 0), p.count, p.find.slice(0, 50));
  for (const [f, t] of files) {
    let out = t;
    for (const p of P) if ((out.match(rx(p)) || []).length === p.count) out = out.replace(rx(p), p.replace);
    // ponytail: vm cannot compile index.chunk-DWwGbk1c.js even unpatched (a chunk-level quirk), so only a chunk that parses before must parse after
    const compile = (x) => { try { vm.compileFunction(x, ["exports", "require", "module", "__filename", "__dirname"]); return true; } catch (e) { return String(e).slice(0, 80); } };
    if (out !== t && compile(t) === true) assert.strictEqual(compile(out), true, f);
  }
}

// 4. runtime: authors allowlist, switch, hooks
const { parseAuthors, start } = require(path.join(ext, "main.js"));
const logs = [];
assert.deepStrictEqual([...parseAuthors("GitHub.com/My-App[bot], ghe.corp/Bob  nonsense http://x/y a/b/c", (m) => logs.push(m))], ["github.com/my-app[bot]", "ghe.corp/bob"]);
assert.strictEqual(logs.length, 3);
start({ dataDir: () => require("os").tmpdir(), options: { authors: "github.com/my-app[bot]", mergeReady: false }, log: () => {} });
const af = globalThis.__cdxAf;
assert.strictEqual(af.author("My-App[bot]", "github.com"), true);
assert.strictEqual(af.author("my-app[bot]", "ghe.corp"), false, "host is part of the pair");
assert.strictEqual(af.author(undefined, "github.com"), false);
assert.strictEqual(af.mergeReady(), false);
(async () => {
  const engine = {};
  await af.check(engine, {}, {}); await af.sweep(engine); // off: nothing is built
  assert.strictEqual(engine.__cdxMergeReady, undefined);
  af.completed(engine, "s", "m"); af.dropped(engine, "s", ["m"], "cancelled"); // no instances yet: no-ops
  start({ dataDir: () => require("os").tmpdir(), options: { authors: "", mergeReady: true }, log: () => {} });
  assert.strictEqual(globalThis.__cdxAf.mergeReady(), true);
  assert.strictEqual(globalThis.__cdxAf.author("x", "github.com"), false, "empty list trusts nobody");
  console.log("autofix-extras ok");
})();
