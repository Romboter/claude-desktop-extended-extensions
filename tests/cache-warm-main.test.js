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
// the cold-send check: context from the live record, else the transcript, however old
(async () => {
  const cfg = path.join(dir, "cfg"); process.env.CLAUDE_CONFIG_DIR = cfg;
  const opts = { warnCold: true, warnAbove: 100000 }, h = {};
  main.start({ dataDir: () => dir, options: opts, log() {}, handle: (c, f) => { h[c] = f; } });
  let running = false;
  globalThis.__cdxCw.install({ getSession: async () => ({ isRunning: running }) });
  const old = (id, context, ago, split) => { // a session on disk whose last reply was `ago` ms back
    const sess = path.join(dir, "claude-code-sessions", "a", "b"), proj = path.join(cfg, "projects", "C--w");
    fs.mkdirSync(sess, { recursive: true }); fs.mkdirSync(proj, { recursive: true });
    fs.writeFileSync(path.join(sess, id + ".json"), JSON.stringify({ sessionId: id, cliSessionId: "cli-" + id, cwd: "C:\\w" }));
    const file = path.join(proj, "cli-" + id + ".jsonl"), at = new Date(Date.now() - ago);
    fs.writeFileSync(file, JSON.stringify({ type: "assistant", timestamp: at.toISOString(), message: { usage: Object.assign({ cache_read_input_tokens: context }, split) } }) + "\n");
    fs.utimesSync(file, at, at);
  };
  const week = 7 * 24 * 3600000, h1 = { cache_creation: { ephemeral_1h_input_tokens: 1 } }, m5 = { cache_creation: { ephemeral_5m_input_tokens: 1 } };
  old("local_old", 60000, week, h1);
  let r = await h.cost({}, "local_old");
  assert.deepStrictEqual([r.warn, r.cost, r.context, r.coldMs > week - 3600000 - 60000], [true, 120000, 60000, true], "idle for a week: cost counts, not context");
  old("local_small", 40000, week, h1);
  assert.strictEqual((await h.cost({}, "local_small")).warn, false, "80k is under the limit");
  old("local_5m", 70000, week, m5);
  assert.strictEqual((await h.cost({}, "local_5m")).warn, false, "87.5k at the 5 minute rate");
  old("local_unknown", 60000, week, {});
  r = await h.cost({}, "local_unknown");
  assert.deepStrictEqual([r.warn, r.cost, r.coldMs], [true, 120000, null], "unknown cache length: the higher rate, state unknown");
  old("local_fresh", 90000, 60000, h1);
  assert.strictEqual((await h.cost({}, "local_fresh")).warn, false, "still warm");
  globalThis.__cdxCw.turnEnded("local_live", { cache_read_input_tokens: 90000, cache_creation: { ephemeral_1h_input_tokens: 1 } }, "u");
  assert.strictEqual((await h.cost({}, "local_live")).warn, false, "live record, warm");
  assert.strictEqual((await h.cost({}, "local_none")).warn, false, "nothing to measure");
  running = true; assert.strictEqual((await h.cost({}, "local_old")).warn, false, "a running turn keeps the cache"); running = false;
  assert.strictEqual(h.snapshot().warnCold, true);
  assert.strictEqual(h.warnOff().ok, true);
  assert.deepStrictEqual([opts.warnCold, (await h.cost({}, "local_old")).warn], [false, false], "don't ask again");
  // a keep-alive turn leaves the session where it was in the list
  const timers = [], real = global.setTimeout;
  global.setTimeout = (f, ms) => { timers.push({ f, ms }); return { unref() {} }; };
  const run = async (test) => { const i = timers.findIndex((t) => test(t.ms)); assert(i >= 0, "timer armed"); timers.splice(i, 1)[0].f(); for (let n = 0; n < 10; n++) await null; };
  const s = { lastActivityAt: 100, lastTurnEdgeAt: 100 }, bump = (t) => { s.lastActivityAt = t; s.lastTurnEdgeAt = t; };
  const both = () => [s.lastActivityAt, s.lastTurnEdgeAt];
  let sent, uuid;
  globalThis.__cdxCw.install({ sessions: new Map([["local_p", s]]), getSession: async () => ({}),
    sendMessage: async (id, text, a, o) => { uuid = o.messageUuid; bump(200); return { delivered: sent }; } });
  const usage = { cache_read_input_tokens: 90000, cache_creation: { ephemeral_5m_input_tokens: 1 } };
  const poke = async () => { timers.length = 0; globalThis.__cdxCw.turnEnded("local_p", usage, "real"); await run((ms) => ms > 200000); };
  sent = true; await poke();
  assert.deepStrictEqual(both(), [100, 100], "sending the keep-alive moves nothing");
  globalThis.__cdxCw.turnEnded("local_p", usage, uuid); bump(300);
  assert.deepStrictEqual(both(), [100, 100], "nor does the end of its turn");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(s)), { lastActivityAt: 100, lastTurnEdgeAt: 100 }, "still saved");
  await run((ms) => ms === 5000); bump(400);
  assert.deepStrictEqual(both(), [400, 400], "released afterwards");
  await poke(); globalThis.__cdxCw.turnEnded("local_p", usage, "mine"); bump(500);
  assert.deepStrictEqual(both(), [500, 500], "a real turn releases at once");
  sent = false; await poke(); bump(600);
  assert.deepStrictEqual(both(), [600, 600], "an undelivered keep-alive holds nothing");
  // the app re-reads transcripts any time later and would call the keep-alive's reply "worked elsewhere"
  sent = true; await poke(); globalThis.__cdxCw.turnEnded("local_p", usage, uuid);
  const now = Date.now();
  assert.strictEqual(globalThis.__cdxCw.isPoke("local_p", now + 1000), true);
  assert.strictEqual(globalThis.__cdxCw.isPoke("local_p", now + 3600000), false, "later work elsewhere still counts");
  assert.strictEqual(globalThis.__cdxCw.isPoke("local_p", now - 3600000), false);
  assert.strictEqual(globalThis.__cdxCw.isPoke("local_other", now), false);
  main.start({ dataDir: () => dir, options: {}, log() {}, handle() {} });
  assert.strictEqual(globalThis.__cdxCw.isPoke("local_p", now + 1000), true, "remembered across restarts");
  global.setTimeout = real;
  fs.rmSync(dir, { recursive: true, force: true });
  console.log("cache-warm-main.test ok");
})().catch((e) => { console.error(e); process.exit(1); });
