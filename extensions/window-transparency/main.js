"use strict";
// Translucent main window and its pop-outs. transparent:true is a constructor option, so turning it on needs a
// restart; the level applies live. Ported from claude-desktop-extra.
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
function guardPaint(win, electron, popup) {
  win.setBackgroundColor = function () {};
  const orig = win.setTitleBarOverlay;
  if (typeof orig !== "function") return;
  win.setTitleBarOverlay = function (o) {
    if (o && typeof o === "object") o = { ...o, color: CLEAR };
    return orig.call(win, o);
  };
  try {
    if (!popup) orig.call(win, { color: CLEAR, symbolColor: electron.nativeTheme.shouldUseDarkColors ? "#fff" : "#000", height: 36 });
    else if (popup.titleBarOverlay) orig.call(win, { ...popup.titleBarOverlay, color: CLEAR });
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
  const cssNow = () => buildCss(Math.round((1 - clampLevel(api.options.level)) * 1000) / 1000);
  let css = cssNow(), pending = false, main = null;
  const popouts = new WeakSet(); // webContents of the see-through pop-outs
  const styled = new Map(); // webContents -> promise of its stylesheet's key
  const insert = (wc) => wc.insertCSS(css).catch(() => null);
  const style = (wc) => {
    if (!styled.has(wc) && wc.once) wc.once("destroyed", () => styled.delete(wc));
    styled.set(wc, insert(wc));
  };
  // ponytail: the loader has no "setting changed" event, so look at the level a few times a second
  setInterval(() => {
    const next = cssNow();
    if (next === css) return;
    css = next;
    // the new sheet goes in before the old one comes out, so there is no opaque flash
    for (const [wc, prev] of styled) {
      styled.set(wc, prev.then(async (old) => {
        const key = await insert(wc);
        if (old) await wc.removeInsertedCSS(old).catch(() => {});
        return key;
      }));
    }
  }, 200).unref();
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
    api.log("main window built transparent, level", api.options.level);
  });
  // Pop-outs are window.open("about:blank") children that the app's own open handler configures, so wrap
  // that handler rather than patching the app.
  const popoutOptions = (opener, details, res) => {
    const o = res && res.action === "allow" && res.overrideBrowserWindowOptions;
    if (!o || o.show !== false || details.url !== "about:blank") return res;
    if (!main || main.isDestroyed() || !owns(main.contentView, opener) || !appOrigin(opener.getURL())) return res;
    return { ...res, overrideBrowserWindowOptions: { ...o, transparent: true, backgroundColor: CLEAR } };
  };
  electron.app.on("web-contents-created", (_e, wc) => {
    const setHandler = wc.setWindowOpenHandler;
    if (typeof setHandler === "function") {
      wc.setWindowOpenHandler = (handler) => setHandler.call(wc, (details) => popoutOptions(wc, details, handler(details)));
    }
    wc.on("did-create-window", (win, d) => {
      const o = d && d.options;
      if (!o || o.transparent !== true || d.url !== "about:blank" || !owns(main && main.contentView, wc)) return;
      guardPaint(win, electron, o);
      popouts.add(win.webContents);
    });
    wc.on("dom-ready", () => {
      styled.delete(wc); // a new document: the old sheet is gone
      if (!main || main.isDestroyed()) return;
      const url = wc.getURL() || "";
      if (url === "about:blank" && popouts.has(wc)) style(wc);
      else if (appOrigin(url)) {
        // Code and Design windows keep their own opaque look: skip views another window owns.
        const other = electron.BrowserWindow.getAllWindows().some((w) => w !== main && !w.isDestroyed() && (w.webContents === wc || owns(w.contentView, wc)));
        if (!other) style(wc);
      } else if (shellPage(url)) wc.insertCSS(SHELL_CSS).catch(() => {});
    });
  });
  api.log("installed, level", api.options.level);
};
