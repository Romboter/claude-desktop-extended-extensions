"use strict";
// Run: node tests/auto-archive-grace.test.js   (no framework; throws on failure)
// Fixture: upstream's index chunk holding AutoArchiveEngine, captured from the pristine 19.39161.4 app
const bundled = require("../scripts/bundle").read;
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const ext = path.join(__dirname, "..", "extensions", "auto-archive-grace");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const upstream = fs.readFileSync(path.join(__dirname, "fixtures", "auto-archive-grace-upstream.js"), "utf8");
const createGrace = require(path.join(ext, "grace.js"));

// --- patches: each find matches exactly `count` times, as the loader counts and splices
const rx = (p) => new RegExp(p.find, "g");
assert.strictEqual(manifest.patches.length, 7);
let out = upstream;
for (const p of manifest.patches) {
  assert.strictEqual((upstream.match(rx(p)) || []).length, p.count, p.find);
  out = out.replace(rx(p), p.replace);
}
new vm.Script(out); // the spliced chunk still parses
const has = (s) => assert(out.includes(s), "missing: " + s);
has('__cdxGrace(){return this.__cdxG??=globalThis.__cdxAag?.create(this,()=>e.rfn("ccAutoArchiveOnPrClose")===!0)}async checkAndArchive(a,o,c,l){');
has("async sweep(t=!1){let __cdxO=!this.sweeping;__cdxO&&this.__cdxGrace()?.begin();");
has("async __cdxOrigSweep(t=!1){if(this.sweeping)");
has("!n.u(m)){await this.__cdxGrace()?.wait(a,m);return}let r=this.holdReason(a,u);");
has('return;if(!_&&(m==="merged"||m==="closed")&&await this.__cdxGrace()?.wait(a,m))return;if(!h){if(!this.takesShare(');
has("return}if(this.terminalVerdict(a.sessionId,d,o).terminal&&this.__cdxGrace()?.pending(a))return;if(m=d.length>0");
has("u.length>0)return this.__cdxGrace()?.cancel(t.sessionId),this.answered(t.sessionId,");
has("this.noPrAnswer.delete(a.sessionId)}}if(!c&&_&&await this.__cdxGrace()?.wait(a,m))return;let v=await i.n(");
// a second application finds nothing to match for the anchors that include text we removed (no silent double splice of B)
assert.strictEqual((out.match(/async sweep\(/g) || []).length, 1);
// hooks are no-ops without the module: no unguarded reference to the helper
assert(!/this\.__cdxGrace\(\)\.[a-z]/.test(out));

// --- page script parses and is a closed IIFE
new vm.Script(bundled(path.join(ext, "page.js")));
assert(!/cdbExtra/.test(bundled(path.join(ext, "page.js"))));

// --- grace ledger: fake engine, fake clock
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aag-"));
  let delay = 30, now = 1e12;
  const realNow = Date.now; Date.now = () => now;
  const session = { sessionId: "s1", prs: [{ repo: "o/r", prNumber: 7, state: "MERGED" }], autoArchiveOnPrClose: true };
  const engine = {
    sessionManager: { getSession: async () => session, getAllSessions: async () => [session], setSessionAutoArchiveOnPrClose(id, v) { session.autoArchiveOnPrClose = v; } },
    ownPrBindings: (p) => p,
    terminalVerdict: () => ({ terminal: true }),
  };
  const logs = [];
  const mk = () => createGrace({ engine, defaultEnabled: () => true, file: path.join(dir, "g.json"), minutes: () => delay, log: (l) => logs.push(l), fs, path });
  try {
    let g = mk(); g.begin();
    assert.strictEqual(await g.wait(session, "merged"), true, "holds inside the delay");
    assert.strictEqual(g.pending(session), true);
    now += 29 * 60000; assert.strictEqual(await g.wait(session, "merged"), true);
    assert.strictEqual((await g.status("s1")).deadline, 1e12 + 30 * 60000);
    // survives a restart (new instance, same file)
    g = mk(); g.begin(); assert.strictEqual(await g.wait(session, "merged"), true);
    now += 2 * 60000; assert.strictEqual(await g.wait(session, "merged"), false, "expired: upstream archives");
    // a reopen cancels; an open answer cancels; unknown answers do not
    g.cancel("s1"); assert.strictEqual(g.pending(session), false);
    assert.strictEqual(await g.wait(session, "merged"), true, "new grace starts");
    assert.strictEqual(await g.wait(session, "unconfirmed_close"), false); assert.strictEqual(g.pending(session), true);
    assert.strictEqual(await g.wait(session, "open"), false); assert.strictEqual(g.pending(session), false);
    // keep turns the session's own rule off
    assert.deepStrictEqual(await g.keep("s1"), { ok: true }); assert.strictEqual(session.autoArchiveOnPrClose, false);
    session.autoArchiveOnPrClose = true;
    // delay 0 is upstream behavior: never holds
    delay = 0; g.begin(); assert.strictEqual(await g.wait(session, "merged"), false);
    assert.deepStrictEqual(await g.status("s1"), { ok: true, active: false });
  } finally { Date.now = realNow; fs.rmSync(dir, { recursive: true, force: true }); }

  // --- main.js wiring: handlers validate ids and follow the option
  const handlers = {};
  const o = { minutes: 0 };
  require(path.join(ext, "main.js")).start({ dataDir: () => require("os").tmpdir(), options: o, log() {}, handle: (c, f) => (handlers[c] = f) });
  assert.strictEqual(typeof globalThis.__cdxAag.create, "function");
  assert.strictEqual((await handlers.status({}, 5)).ok, false);
  assert.deepStrictEqual(await handlers.status({}, "x"), { ok: true, active: false });
  assert.strictEqual((await handlers.keep({}, "x")).ok, false);
  o.minutes = 5;
  assert.strictEqual((await handlers.keep({}, "x")).error, "the archive engine has not swept yet");
  console.log("auto-archive-grace tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
