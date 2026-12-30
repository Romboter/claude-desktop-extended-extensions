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

  // Per-session "off" switch, kept across restarts in <userData>/cdx-cache-warm-off.json.
  const offFile = () => path.join(api.dataDir(), "off.json");
  const off = new Set();
  try { for (const id of JSON.parse(fs.readFileSync(offFile(), "utf8"))) if (validId(id)) off.add(id); } catch {}
  const saveOff = () => { try { fs.writeFileSync(offFile() + ".tmp", JSON.stringify([...off])); fs.renameSync(offFile() + ".tmp", offFile()); } catch (e) { api.log("cannot save the off list", String(e)); } };
  api.handle("snapshot", () => {
    const snap = warm ? warm.snapshot() : {};
    for (const id of Object.keys(snap)) snap[id].off = off.has(id);
    return { ok: true, now: Date.now(), sessions: snap, off: [...off], warnCold: o.warnCold === true };
  });
  api.handle("setOff", (_ctx, id, isOff) => {
    if (!validId(id)) return { ok: false, error: "invalid session id" };
    if (isOff === true) off.add(id); else off.delete(id);
    saveOff();
    warm?.setOff(id, isOff === true);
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

  globalThis.__cdxCw = {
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
        isOff: (id) => off.has(id),
        newUuid: () => crypto.randomUUID(),
        log: (l) => api.log(l),
        sendPoke: async (id, uuid) => {
          const s = await manager.getSession(id);
          if (!s || s.isArchived) return { delivered: false, reason: "gone" };
          if (s.isRunning || s.turnRunning) return { delivered: false, reason: "busy" };
          return await manager.sendMessage(id, POKE, undefined, { origin: { kind: "auto-continuation" }, initiator: "cache-warm", messageUuid: uuid });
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
    turnEnded: (id, usage, uuid) => warm?.turnEnded(id, usage, uuid),
  };
};
