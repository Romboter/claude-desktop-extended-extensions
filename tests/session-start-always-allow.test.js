"use strict";
// Run: node tests/session-start-always-allow.test.js   (no framework; throws on failure)
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ext = path.join(__dirname, "..", "extensions", "session-start-always-allow");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "session-start-upstream.json"), "utf8"));
const { names, matcher, MATCHER } = require(path.join(ext, "resolve.js"));
const { inScope, projectKey } = require(path.join(ext, "dialog.js"));
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;

// --- patches: each find matches exactly `count` times in the captured upstream, as the loader counts and splices
const rx = (p) => new RegExp(p.find, "g");
const [SINK, WIRE] = manifest.patches;
assert.strictEqual((fx.sink.match(rx(SINK)) || []).length, SINK.count);
assert.strictEqual((fx.wire.match(rx(WIRE)) || []).length, WIRE.count);
assert.strictEqual((fx.wire.match(rx(SINK)) || []).length + (fx.sink.match(rx(WIRE)) || []).length, 0);
const sink2 = fx.sink.replace(rx(SINK), SINK.replace), wire2 = fx.wire.replace(rx(WIRE), WIRE.replace);
assert(sink2.includes("let __cdxSsR=await globalThis.__cdxSs.ask(this,y,r,a,(__cdxSsX)=>eval(__cdxSsX),__filename);if(__cdxSsR!==void 0)return __cdxSsR}let k=this.cardOfAsk(y,r,b,S);return this.raiseCard(y,k,{signal:a,"), sink2);
assert(wire2.includes("this.prompter=new Aw(e,this.lookups,this.fences,this.ledger,this.approvals,this.forceAsk,this.pending),this.prompter.__cdxSsDeps={starts:this.starts,"), wire2);
// the spliced text still parses: the sink's tail is a whole statement run inside an async method
const tail = sink2.slice(sink2.indexOf("let D=nu("), sink2.indexOf("offersOfAsk(") );
new AsyncFn(tail.slice(0, tail.lastIndexOf("}")) + "");
new Function("return[" + wire2.slice(wire2.indexOf("this.prompter"), wire2.indexOf(",this.questions")).replace(/this\./g, "this_").replace(/this_prompter=new Aw/, "new Aw").replace(/,this_prompter\.__cdxSsDeps=/, ",") + "]");

// --- name resolution from the broker source
const n = names(fx.names.join("\n"));
assert.deepStrictEqual(n, { api: "t", hostCli: "pUt", hostPolicy: "Kzt", ownAsk: "SRt", unattended: "eb", gate: "$d" });
assert.throws(() => names(""), /must match once/);
const mf = "function Q(e,t){let n=e.trim().split(\"(\")[0].trim(),r=n.indexOf(\"__\",5),i=r===-1?\"\":n.slice(0,r);return i}";
const other = "function R(e,t){let n=e.trim().split(\"(\")[0].trim(),r=n.indexOf(\"__\",5),i=r===-1?\"\":n.slice(0,r).replace(/(_\\d+)+$/,\"\");return i}";
assert.strictEqual(matcher({ a: eval("(" + mf + ")"), b: eval("(" + other + ")"), c: 5 }).name, "Q");

// --- scope rules
const sess = { originCwd: process.platform === "win32" ? "C:\\proj\\a\\" : "/proj/a/", permissionMode: "acceptEdits" };
assert.strictEqual(projectKey(sess), path.normalize(sess.originCwd).replace(/[\\/]$/, ""));
assert.strictEqual(projectKey({ cwd: "relative" }), undefined);
assert.strictEqual(projectKey({ cwd: sess.originCwd, sshConfig: {} }), undefined);
assert(inScope({ prompt: "x" }, sess));
assert(inScope({ permission_mode: "default" }, sess));
assert(!inScope({ permission_mode: "auto" }, sess), "higher mode");
assert(!inScope({ permission_mode: "dontAsk" }, sess), "dontAsk only from dontAsk");
assert(!inScope({ permission_mode: "bogus" }, sess));
assert(!inScope({ host: "box" }, sess) && !inScope({ repository: "o/r" }, sess) && !inScope({ target: "cloud" }, sess));
assert(inScope({ target: "local" }, sess));

// the real chunks, when the scratch copy exists: exactly one match each; names resolve
const real = (process.env.CDX_SAMPLES || "samples") + "/ssaa-sample/chunks";
if (fs.existsSync(real)) {
  const files = fs.readdirSync(real).filter((f) => /^index\.chunk-.*\.js$/.test(f)).map((f) => [f, fs.readFileSync(path.join(real, f), "utf8")]);
  for (const p of manifest.patches) assert.strictEqual(files.reduce((c, [, t]) => c + (t.match(rx(p)) || []).length, 0), p.count);
  const broker = files.find(([, t]) => t.includes("async handleToolPermission("));
  assert.strictEqual(names(broker[1]).gate, "$d");
  // the matcher is found in the namespace by its source text: exactly one function in the api chunk
  const apiSrc = files.find(([, t]) => t.includes("MAIN_WINDOW"))[1];
  const m = new RegExp(MATCHER.source.slice(1).replace(/^function/, "function"), "g");
  assert.strictEqual((apiSrc.match(m) || []).length, 1);
}
console.log("session-start-always-allow.test ok");
