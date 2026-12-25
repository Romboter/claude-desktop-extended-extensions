"use strict";
// Translucent main window. transparent:true is a constructor option, so a change needs a restart.
// Ported from claude-desktop-extra; the pop-out windows and the live slider are not ported (see CHANGELOG).
const { buildCss, SHELL_CSS } = require("./css.js");

const CLEAR = "#00000000";
const isMain = (o) => !!(o && o.webPreferences && /[\\/]mainWindow\.js$/.test(String(o.webPreferences.preload || "")));
// Transparency needs a frameless window: a native titlebar (frame:true or the default style) cannot be see-through.
const frameless = (o) => o.frame !== true && o.titleBarStyle !== "default";
const clampLevel = (n) => (typeof n === "number" && isFinite(n) ? Math.round(Math.min(0.9, Math.max(0, n)) * 1000) / 1000 : 0.2);
const appOrigin = (u) => /^(?:https:\/\/(?:[\w-]+\.)*claude\.(?:ai|com)(?:[/:?#]|$)|app:\/\/localhost(?:[/:?#]|$))/.test(String(u));
const shellPage = (u) => /^(?:file:\/\/.*\/renderer|claude-ui:\/\/bundle)\/main_window\//.test(String(u));

function apply(opts) {
  if (!isMain(opts) || !frameless(opts)) return opts;
  return { ...opts, transparent: true, backgroundColor: CLEAR };
}

// Upstream repaints with opaque colours on every theme change; keep the window clear.
function guardPaint(win, electron) {
  win.setBackgroundColor = function () {};
  const orig = win.setTitleBarOverlay;
  if (typeof orig !== "function") return;
  win.setTitleBarOverlay = function (o) {
    if (o && typeof o === "object") o = { ...o, color: CLEAR };
    return orig.call(win, o);
  };
  try {
    orig.call(win, { color: CLEAR, symbolColor: electron.nativeTheme.shouldUseDarkColors ? "#fff" : "#000", height: 36 });
  } catch {} // no overlay on this window
}

function owns(view, wc) {
  if (!view) return false;
  if (view.webContents === wc) return true;
  return (view.children || []).some((k) => owns(k, wc));
}

exports.apply = apply;
exports.clampLevel = clampLevel;
exports.appOrigin = appOrigin;
exports.start = (api) => {
  const electron = require("electron");
  const level = clampLevel(api.options.level);
  const css = buildCss(Math.round((1 - level) * 1000) / 1000);
  let pending = false, main = null;
  // Decide from the FINAL options: other extensions (window-controls) may rewrite frame/titleBarStyle, so the
  // deciding hook must run last. `probe` runs wherever the loader put us and makes sure `last` is at the end.
  const last = (opts) => {
    const r = apply(opts);
    if (r !== opts && !main) pending = true;
    return r;
  };
  const hooks = globalThis.__cdx && globalThis.__cdx.windowHooks;
  const probe = (opts) => {
    if (hooks && hooks[hooks.length - 1] !== last) hooks.push(last); // for-of in the loader also visits appended hooks
    return hooks ? opts : last(opts);
  };
  api.windowOptions(probe);
  electron.app.on("browser-window-created", (_e, win) => {
    if (!pending) return;
    pending = false;
    main = win;
    guardPaint(win, electron);
    api.log("main window built transparent, level", level);
  });
  electron.app.on("web-contents-created", (_e, wc) => {
    wc.on("dom-ready", () => {
      if (!main || main.isDestroyed()) return;
      const url = wc.getURL() || "";
      if (appOrigin(url)) {
        // Code and Design windows keep their own opaque look: skip views another window owns.
        const other = electron.BrowserWindow.getAllWindows().some((w) => w !== main && !w.isDestroyed() && (w.webContents === wc || owns(w.contentView, wc)));
        if (!other) wc.insertCSS(css).catch(() => {});
      } else if (shellPage(url)) wc.insertCSS(SHELL_CSS).catch(() => {});
    });
  });
  api.log("installed, level", level);
};
