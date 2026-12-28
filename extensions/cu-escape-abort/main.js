"use strict";
// Exposes the Escape watcher to the two spliced hooks (see manifest patches) as globalThis.__cdxCuEsc.
// Linux only: elsewhere nothing is defined and both hooks are no-ops, so upstream behaves exactly as before.
exports.start = (api) => {
  if (process.platform !== "linux") return api.log("not Linux; nothing to do");
  globalThis.__cdxCuEscDiag = (m) => api.log(m);
  const watch = require("./watch.js");
  globalThis.__cdxCuEsc = {
    // true = our watcher holds Escape (drop upstream's grab); false/throw = upstream registers its own
    arm: (handler, holder, reg) => { try { return watch.arm(handler, holder, reg); } catch (e) { api.log("arm failed: " + e); return false; } },
    // resolves once a released watcher has exited, so it cannot swallow the Escape Claude is about to press
    settled: () => watch.settled(),
    disarm: (why) => { try { watch.disarm(why); } catch (e) { api.log("disarm failed: " + e); } },
  };
  api.log("ready");
};
