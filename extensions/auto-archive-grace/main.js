"use strict";
// Wires the grace ledger into upstream's AutoArchiveEngine. The spliced hooks (see manifest patches) call
// globalThis.__cdxAag.create(engine, defaultEnabled) once and then the returned api; if this module did not
// load, every hook is an optional-chained no-op. The page script reads status / keeps a session over IPC.
const fs = require("node:fs");
const path = require("node:path");
const createGrace = require("./grace");

const validId = (id) => typeof id === "string" && id.length >= 1 && id.length <= 256;

exports.start = (api) => {
  const minutes = () => {
    const m = Number(api.options.minutes);
    return Number.isFinite(m) ? m : 0; // unset = 0 = immediate = upstream
  };
  let grace = null;
  globalThis.__cdxAag = {
    create(engine, defaultEnabled) {
      const file = path.join(api.dataDir(), "grace.json");
      grace = createGrace({ engine, defaultEnabled, file, minutes, log: (m) => api.log(m), fs, path });
      api.log("installed, delay " + minutes() + " min");
      return grace;
    },
  };
  api.handle("status", (_ctx, id) => {
    if (!validId(id)) return { ok: false, error: "invalid session id" };
    if (minutes() === 0) return { ok: true, active: false };
    return grace ? grace.status(id) : { ok: true, active: true, ready: false };
  });
  api.handle("keep", (_ctx, id) => {
    if (!validId(id)) return { ok: false, error: "invalid session id" };
    if (minutes() === 0) return { ok: false, error: "the PR archive delay is off" };
    if (!grace) return { ok: false, error: "the archive engine has not swept yet" };
    return grace.keep(id).then((r) => (r && r.ok === true ? { ok: true } : { ok: false, error: (r && r.error) || "not kept" }), (e) => ({ ok: false, error: (e && e.message) || String(e) }));
  });
};
