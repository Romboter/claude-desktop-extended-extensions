"use strict";
// Wires the warmer into the app. Two spliced hooks (see manifest patches) call globalThis.__cdxCw:
//   install(manager)  when the Code session manager is registered
//   turnEnded(id, usage, userMessageUuid)  when a healthy turn closes
// Nothing is spliced-in logic: if this module did not load, both hooks are no-ops.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const createCacheWarm = require("./warm");
const createSeeds = require("./seed");

const POKE = "(cache keep-alive: reply with the single word ok)";
const validId = (id) => typeof id === "string" && id.length >= 1 && id.length <= 256;

exports.start = (api) => {
  // read on every use: the loader updates api.options in place when a setting changes (manifest "liveOptions")
  const o = api.options;
  const config = () => ({ enabled: true, hours: Number(o.hours) || 3, rewrites: Number(o.rewrites) >= 0 ? Number(o.rewrites) : 1, ttlEnv: process.env.CLAUDE_CODE_PROMPT_CACHE_TTL });
  const unref = (t) => { t.unref?.(); return t; };
  let warm, manager;

  // Which sessions are warmed: the "warm" setting, unless the session was switched by hand. Hand
  // choices are kept across restarts in off.json and on.json in the extension's data folder.
  const list = (name) => {
    const file = () => path.join(api.dataDir(), name), ids = new Set();
    try { for (const id of JSON.parse(fs.readFileSync(file(), "utf8"))) if (validId(id)) ids.add(id); } catch {}
    ids.save = () => { try { fs.writeFileSync(file() + ".tmp", JSON.stringify([...ids])); fs.renameSync(file() + ".tmp", file()); } catch (e) { api.log("cannot save " + name, String(e)); } };
    return ids;
  };
  const off = list("off.json"), on = list("on.json");
  const mode = () => (o.warm === "large" || o.warm === "manual" ? o.warm : "all");
  const largeAbove = () => (Number(o.largeAbove) >= 0 ? Number(o.largeAbove) : 100000);
  const bySetting = (context) => mode() === "all" || (mode() === "large" && context > largeAbove());
  const isOff = (id, context) => off.has(id) || (!on.has(id) && !bySetting(context));
  api.handle("snapshot", () => {
    warm?.refresh(); // the page polls this, so a changed setting takes hold within seconds
    const snap = warm ? warm.snapshot() : {};
    for (const id of Object.keys(snap)) snap[id].off = isOff(id, snap[id].context);
    return { ok: true, now: Date.now(), sessions: snap, off: [...off], on: [...on], warm: mode(), largeAbove: largeAbove(), warnCold: o.warnCold === true };
  });
  api.handle("setOff", (_ctx, id, wantOff) => {
    if (!validId(id)) return { ok: false, error: "invalid session id" };
    off.delete(id); on.delete(id);
    // every click is a hand choice, so "off" sticks even while the setting agrees
    (wantOff === true ? off : on).add(id);
    off.save(); on.save();
    warm?.setOff(id, wantOff === true);
    return { ok: true };
  });

  const seeds = createSeeds({
    fs, path, now: Date.now,
    get userData() { return require("electron").app.getPath("userData"); },
    get configDir() { return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"); },
  });

  // Asked by the page before a message goes out: silent only when the cache is known to be warm or the
  // send is under the limit. The cost is in input-token equivalents: a cache write is 1.25x (5m) or
  // 2x (1h, and assumed when the length is unknown).
  const TTL = { "5m": 300000, "1h": 3600000 };
  api.handle("cost", async (_ctx, id) => {
    const no = { ok: true, warn: false };
    if (o.warnCold !== true || !validId(id)) return no;
    const s = await manager?.getSession(id);
    if (s?.isRunning || s?.turnRunning) return no; // a running turn keeps the cache alive
    const rec = warm?.snapshot()[id];
    let context = rec?.context, ttl = rec?.ttl, expiresAt = rec?.expiresAt;
    if (!context) { // never seen by the warmer: the transcript, however old
      const call = seeds.last(id), u = call?.usage || {}, split = u.cache_creation || {};
      context = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
      ttl = split.ephemeral_1h_input_tokens > 0 ? "1h" : split.ephemeral_5m_input_tokens > 0 ? "5m" : undefined;
      if (TTL[ttl]) expiresAt = call.at + TTL[ttl];
    }
    const now = Date.now();
    if (!context || expiresAt > now) return no;
    const cost = context * (ttl === "5m" ? 1.25 : 2);
    const limit = Number(o.warnAbove) >= 0 ? Number(o.warnAbove) : 100000;
    return { ok: true, warn: cost > limit, cost, context, coldMs: expiresAt ? now - expiresAt : null };
  });
  // "Don't ask again": the page saves the setting, this stops the check right away.
  api.handle("warnOff", () => { o.warnCold = false; return { ok: true }; });

  // A keep-alive turn must not move the session in the list, which sorts by when a turn last started
  // or ended. Those two times ignore the app's writes while the poke runs; serialising still reads them.
  const held = new Map(); // session id -> { uuid, release, timer }
  // The app also re-reads transcripts later and takes a reply newer than the session's activity for work
  // done elsewhere. When each session's last poke ran is kept on disk, so that check can skip its reply.
  const pokesFile = () => path.join(api.dataDir(), "pokes.json");
  let pokes = {};
  try { pokes = JSON.parse(fs.readFileSync(pokesFile(), "utf8")) || {}; } catch {}
  const note = (id, from, to) => {
    pokes[id] = { from, to };
    try { fs.writeFileSync(pokesFile() + ".tmp", JSON.stringify(pokes)); fs.renameSync(pokesFile() + ".tmp", pokesFile()); } catch (e) { api.log("cannot save the poke times", String(e)); }
  };
  const letGo = (id) => { const h = held.get(id); if (h) { held.delete(id); clearTimeout(h.timer); h.release(); } };
  const letGoIn = (id, ms) => { const h = held.get(id); if (h) { clearTimeout(h.timer); h.timer = unref(setTimeout(() => letGo(id), ms)); } };
  const hold = (id, uuid) => {
    letGo(id);
    note(id, Date.now() - 1000, Date.now() + 120000);
    const s = manager.sessions?.get(id);
    if (!s) return;
    const undo = ["lastActivityAt", "lastTurnEdgeAt"].map((key) => {
      const was = s[key], put = (d) => Object.defineProperty(s, key, Object.assign({ configurable: true, enumerable: true }, d));
      put({ get: () => was, set() {} });
      return () => put({ value: was, writable: true });
    });
    held.set(id, { uuid, release: () => undo.forEach((f) => f()) });
    letGoIn(id, 120000); // a turn that ends badly never reports: give the times back anyway
  };

  // Each session's tally (pokes and cost since your last message), so a restart does not reset the limits.
  const tallyFile = () => path.join(api.dataDir(), "tally.json");
  let tally = {};
  try { tally = JSON.parse(fs.readFileSync(tallyFile(), "utf8")) || {}; } catch {}
  const saveTally = (id, v) => {
    tally[id] = v;
    for (const k of Object.keys(tally)) if (!(Date.now() - tally[k].at < 48 * 3600000)) delete tally[k]; // 48: the longest hours setting
    try { fs.writeFileSync(tallyFile() + ".tmp", JSON.stringify(tally)); fs.renameSync(tallyFile() + ".tmp", tallyFile()); } catch (e) { api.log("cannot save the tally", String(e)); }
  };

  globalThis.__cdxCw = {
    isPoke: (id, at) => at >= pokes[id]?.from && at <= pokes[id]?.to,
    install(m) {
      manager = m;
      warm?.stopAll();
      warm = createCacheWarm({
        now: Date.now,
        setTimer: (f, ms) => unref(setTimeout(f, ms)),
        clearTimer: (t) => clearTimeout(t),
        // a moment after a live turn, correct the expiry to the request's start (read from the transcript)
        refine: (id) => unref(setTimeout(() => {
          try { const c = seeds.one(id); if (c) warm.refine(id, c.usage, c.at, c.model); } catch (e) { api.log("refine failed", String(e)); }
        }, 3000)),
        config,
        isOff,
        save: saveTally,
        load: (id) => tally[id],
        newUuid: () => crypto.randomUUID(),
        log: (l) => api.log(l),
        sendPoke: async (id, uuid) => {
          const s = await manager.getSession(id);
          if (!s || s.isArchived) return { delivered: false, reason: "gone" };
          if (s.isRunning || s.turnRunning) return { delivered: false, reason: "busy" };
          hold(id, uuid);
          try {
            const r = await manager.sendMessage(id, POKE, undefined, { origin: { kind: "auto-continuation" }, initiator: "cache-warm", messageUuid: uuid });
            if (!r?.delivered) letGo(id);
            return r;
          } catch (e) { letGo(id); throw e; }
        },
      });
      api.log("installed");
      // after a restart: seed from the transcripts of sessions active in the last two hours
      unref(setTimeout(() => {
        try {
          const L = seeds.load();
          for (const x of L) warm.seed(x.id, x.usage, x.at, x.model);
          api.log("seeded " + L.length);
        } catch (e) { api.log("seed failed", String(e)); }
      }, 5000));
    },
    turnEnded(id, usage, uuid) {
      // the app writes the times after this hook, so a poke's are held a little longer; a real turn's go through
      const h = held.get(id);
      if (h) { if (h.uuid === uuid) letGoIn(id, 5000); else letGo(id); }
      if (pokes[id] && h?.uuid === uuid) note(id, pokes[id].from, Date.now() + 10000);
      warm?.turnEnded(id, usage, uuid);
    },
  };
};
