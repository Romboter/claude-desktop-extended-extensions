"use strict";
// Loads the forwarder (gateway.js) and the main-process half (core.js, which defines
// globalThis.__cdxCustomModels for the spliced hooks), and bridges its IPC handlers to the loader:
//   window.cdx.invoke("custom-models", "call", "cdb-cm:config-read")   (what a settings page would call)
// Providers, models and keys come from claude-desktop-extra.jsonc in the profile folder (see example.jsonc).
exports.start = (api) => {
  if (globalThis.__cdxCustomModels) return;
  const handlers = new Map();
  globalThis.__cdxCmLog = (line) => api.log(line);
  globalThis.__cdxCmDataDir = api.dataDir(); // keys, selection, aliases and log; the hand-written config stays in the profile folder
  globalThis.__cdxCmIpc = { handle: (channel, fn) => handlers.set(channel, fn) };
  require("./gateway.js");
  require("./core.js");
  api.handle("call", (ev, channel, ...args) => {
    const fn = handlers.get(channel);
    if (!fn) throw new Error("custom-models: no such channel " + channel);
    return fn(ev, ...args);
  });
};
