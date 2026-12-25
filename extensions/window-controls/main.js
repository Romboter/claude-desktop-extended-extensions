"use strict";
// Rewrites the BrowserWindow options of Claude's own windows (the ones that ask for a titleBarOverlay).
// Native wins over bare, as in the original.
function apply(opts, o, platform) {
  if (!opts || typeof opts !== "object" || !("titleBarOverlay" in opts)) return opts;
  if (o.nativeTitlebar) {
    const r = { ...opts, frame: true, titleBarStyle: "default" };
    delete r.titleBarOverlay;
    return r;
  }
  if (o.noWindowControls) {
    const r = { ...opts, titleBarStyle: "hidden", titleBarOverlay: false };
    if (platform === "linux") r.frame = false;
    return r;
  }
  return opts;
}

exports.apply = apply;
exports.start = (api) => {
  const o = api.options;
  if (!o.nativeTitlebar && !o.noWindowControls) return;
  api.windowOptions((opts) => apply(opts, o, process.platform));
  api.log("mode:", o.nativeTitlebar ? "native titlebar" : "no window controls");
};
