"use strict";
// Run: node tests/cache-warm.test.js   (no framework; throws on failure)
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ext = path.join(__dirname, "..", "extensions", "cache-warm");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "cache-warm-upstream.json"), "utf8"));
const createCacheWarm = require(path.join(ext, "warm.js"));

// --- patches: each find matches exactly `count` times in the stand-in, as the loader counts and splices
const rx = (p) => new RegExp(p.find, "g");
const [A, B] = manifest.patches;
const a = sample.register, b = sample.cycle;
assert.strictEqual((a.match(rx(A)) || []).length, A.count);
assert.strictEqual((b.match(rx(B)) || []).length, B.count);
assert.strictEqual((b.match(rx(A)) || []).length + (a.match(rx(B)) || []).length, 0, "patches stay in their own chunk");
const a2 = a.replace(rx(A), A.replace), b2 = b.replace(rx(B), B.replace);
assert(a2.includes("function EVs(e){try{globalThis.__cdxCw?.install(e)}catch(__cdxE){}xVs(),"), a2);
assert(b2.includes('if(b&&n==="healthy"&&t.pendingCycle)try{globalThis.__cdxCw?.turnEnded(t.sessionId,_,t.pendingCycle?.userMessageUuid)}catch(__cdxE){}let C=t.pendingCycle'), b2);
// the spliced text still parses: close the truncated functions and compile
new Function(a2.slice(a2.indexOf("function EVs"), a2.indexOf("var DVs")));
new Function(b2.slice(b2.indexOf("function W("), b2.indexOf("let C=t.pendingCycle;") + 21) + "}");
// the real chunks, when the scratch copy exists: still exactly one match each
const real = (process.env.CDX_SAMPLES || "samples") + "/cw-sample";
if (fs.existsSync(real)) {
  const files = fs.readdirSync(real).filter((f) => /^index\.chunk-.*\.js$/.test(f)).map((f) => fs.readFileSync(path.join(real, f), "utf8"));
  for (const p of manifest.patches) assert.strictEqual(files.reduce((n, t) => n + (t.match(rx(p)) || []).length, 0), p.count);
}

// the "worked elsewhere" check skips a keep-alive's reply (a stand-in for the app's line)
{
  const p = manifest.patches[2], line = "a||(e.workedElsewhereAt=s,this.deps.saveSession(e),this.deps.emitSessionUpdated(e))";
  assert.strictEqual((line.match(rx(p)) || []).length, p.count);
  const run = new Function("a", "e", "s", line.replace(rx(p), p.replace));
  const ran = (isPoke) => {
    const e = { sessionId: "x" };
    globalThis.__cdxCw = isPoke === undefined ? undefined : { isPoke: () => isPoke };
    run.call({ deps: { saveSession() {}, emitSessionUpdated() {} } }, false, e, 5);
    return e.workedElsewhereAt;
  };
  assert.deepStrictEqual([ran(true), ran(false), ran(undefined)], [undefined, 5, 5]);
  delete globalThis.__cdxCw;
}

// --- policy: fake clock, fake timers
const MIN = 60000, HOUR = 3600000;
function rig(cfg = {}, extra = {}) {
  let t = 1e9; const timers = new Map(); let id = 0; const pokes = [], logs = [];
  const w = createCacheWarm({
    now: () => t, setTimer: (f, ms) => { timers.set(++id, { f, at: t + ms }); return id; }, clearTimer: (h) => timers.delete(h),
    config: () => Object.assign({ enabled: true, hours: 3, rewrites: 1 }, cfg), newUuid: () => "u" + pokes.length, log: (l) => logs.push(l),
    sendPoke: async (s, u) => { pokes.push([s, u]); return { delivered: true }; },
    ...extra,
  });
  const advance = async (ms) => { // run due timers in order
    const end = t + ms;
    for (;;) {
      const due = [...timers].filter(([, x]) => x.at <= end).sort((p, q) => p[1].at - q[1].at)[0];
      if (!due) break;
      timers.delete(due[0]); t = Math.max(t, due[1].at); due[1].f(); await Promise.resolve(); await Promise.resolve();
    }
    t = end;
  };
  return { w, advance, pokes, logs, timers, now: () => t };
}
const usage1h = { input_tokens: 5, cache_read_input_tokens: 90000, cache_creation_input_tokens: 1000, cache_creation: { ephemeral_1h_input_tokens: 1000 } };
const usage5m = { input_tokens: 5, cache_read_input_tokens: 90000, cache_creation_input_tokens: 1000, cache_creation: { ephemeral_5m_input_tokens: 1000 } };

(async () => {
  // 1h tier: poke at TTL minus 5 min margin, not before
  let r = rig();
  r.w.turnEnded("s", usage1h, "real");
  await r.advance(54 * MIN); assert.strictEqual(r.pokes.length, 0);
  await r.advance(2 * MIN); assert.strictEqual(r.pokes.length, 1);
  // 5m tier: margin 1 min
  r = rig(); r.w.turnEnded("s", usage5m, "real");
  await r.advance(3 * MIN); assert.strictEqual(r.pokes.length, 0);
  await r.advance(2 * MIN); assert.strictEqual(r.pokes.length, 1);
  // a poke's own turn end re-arms; a real turn resets the budget
  r.w.turnEnded("s", usage5m, r.pokes[0][1]);
  assert.strictEqual(r.w.snapshot().s.armed, true);
  // cost cap: rewrites=1, 5m: limit 91005*1.25 ~ 113k; poke costs ~9.1k -> about 12 pokes, then skip(cost-cap)
  let seen = false;
  for (let i = 0; i < 20 && !seen; i++) { await r.advance(5 * MIN); if (r.pokes.length > i + 1) r.w.turnEnded("s", usage5m, r.pokes[r.pokes.length - 1][1]); seen = r.logs.some((l) => l.includes("skip(cost-cap)")); }
  assert(seen, "cost cap reached");
  // the cache read rate follows the session's model (learned from the transcript): cheaper reads, more pokes under one cap
  const pokesFor = async (model) => {
    const g = rig(); g.w.turnEnded("s", usage5m, "real"); g.w.refine("s", usage5m, g.now(), model);
    for (let i = 0; i < 60; i++) { const n = g.pokes.length; await g.advance(4 * MIN); if (g.pokes.length === n) break; g.w.turnEnded("s", usage5m, g.pokes[n][1]); }
    return g.pokes.length;
  };
  assert.deepStrictEqual([await pokesFor(undefined), await pokesFor("claude-opus-5-6"), await pokesFor("claude-fable-5-2")], [11, 19, 32]);
  // time cap: hours=1 on a 1h session stops the second poke
  r = rig({ hours: 1 }); r.w.turnEnded("s", usage1h, "real");
  await r.advance(56 * MIN); assert.strictEqual(r.pokes.length, 1);
  r.w.turnEnded("s", usage1h, r.pokes[0][1]);
  await r.advance(56 * MIN); assert.strictEqual(r.pokes.length, 1);
  assert(r.logs.some((l) => l.includes("skip(time-cap)")));
  // a cold turn (nothing read, nothing written) never arms; no tier and no env: skip(no-tier)
  r = rig(); r.w.turnEnded("s", { input_tokens: 5 }, "real"); assert.strictEqual(r.timers.size, 0);
  r.w.turnEnded("t", { input_tokens: 5, cache_read_input_tokens: 10 }, "real"); assert(r.logs.some((l) => l.includes("skip(no-tier)")));
  // env tier is the fallback; observed tier wins
  r = rig({ ttlEnv: "5m" }); r.w.turnEnded("t", { input_tokens: 5, cache_read_input_tokens: 10 }, "real"); assert.strictEqual(r.w.snapshot().t.ttl, "5m");
  // disabled: nothing recorded
  r = rig({ enabled: false }); r.w.turnEnded("s", usage1h, "real"); assert.strictEqual(r.w.size(), 0);
  // a refused poke (session busy) is logged as a skip and ends the chain
  r = rig(); r.w.turnEnded("s", usage5m, "real");
  const busy = createCacheWarm({ now: r.now, setTimer: (f, ms) => { setTimeout(f, 0); return 1; }, clearTimer() {}, config: () => ({ enabled: true, hours: 3, rewrites: 1 }), newUuid: () => "u", log: (l) => r.logs.push(l), sendPoke: async () => ({ delivered: false, reason: "busy" }) });
  busy.turnEnded("s", usage5m, "real");
  await new Promise((res) => setTimeout(res, 20));
  assert(r.logs.some((l) => l.includes("skip(busy)")));
  // a restart keeps the tally: a seeded keep-alive is not taken for your message
  const disk = {}, store = { save: (s, v) => { disk[s] = v; }, load: (s) => disk[s] };
  r = rig({}, store);
  r.w.turnEnded("s", usage1h, "real");
  const mine = r.now();
  await r.advance(56 * MIN); r.w.turnEnded("s", usage1h, r.pokes[0][1]);
  const poked = r.now(), before = disk.s;
  assert.deepStrictEqual([before.lastRealAt, before.pokes, before.spent > 0], [mine, 1, true]);
  let again = rig({}, store);
  again.w.seed("s", usage1h, poked - 1000);
  assert.strictEqual(again.w.snapshot().s.pokes, 1, "count restored");
  again.w.turnEnded("s", usage1h, "real");
  assert.deepStrictEqual([disk.s.pokes, disk.s.spent], [0, 0], "your own message starts over");
  disk.s = before;
  again = rig({}, store);
  again.w.seed("s", usage1h, poked + 5 * MIN);
  assert.strictEqual(again.w.snapshot().s.pokes, 0, "a call newer than the tally is new work");
  console.log("cache-warm.test ok");
})();
