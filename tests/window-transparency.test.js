"use strict";
const assert = require("assert");
const wt = require("../extensions/window-transparency/main.js");
const css = require("../extensions/window-transparency/css.js");

const main = (extra) => ({ frame: false, titleBarStyle: "hidden", webPreferences: { preload: "C:\\app\\.vite\\build\\mainWindow.js" }, ...extra });
const r = wt.apply(main());
assert.strictEqual(r.transparent, true);
assert.strictEqual(r.backgroundColor, "#00000000");
assert.strictEqual(r.titleBarStyle, "hidden");
const other = { webPreferences: { preload: "/x/.vite/build/other.js" } };
assert.strictEqual(wt.apply(other), other, "non-main windows untouched");
const nat = main({ frame: true });
assert.strictEqual(wt.apply(nat), nat, "native frame untouched");
const dflt = main({ titleBarStyle: "default", frame: undefined });
assert.strictEqual(wt.apply(dflt), dflt, "default titlebar untouched");
assert.strictEqual(wt.apply(undefined), undefined);

assert.strictEqual(wt.clampLevel(2), 0.9);
assert.strictEqual(wt.clampLevel(-1), 0);
assert.strictEqual(wt.clampLevel("x"), 0.2);
for (const u of ["https://claude.ai/new", "https://a.claude.ai/x", "app://localhost/index.html", "https://claude.com"]) assert(wt.appOrigin(u), u);
for (const u of ["https://evilclaude.ai/", "https://claude.ai.evil.com/", "about:blank", "file:///x"]) assert(!wt.appOrigin(u), u);

const sheet = css.buildCss(0.8);
assert(sheet.includes("color-mix(in srgb,var(--cds-page-bg) 80%,transparent)"));
assert((sheet.match(/{/g) || []).length === (sheet.match(/}/g) || []).length, "balanced braces");
assert(css.SHELL_CSS.includes("boot-placeholder"));

// the fake electron path: start() wires the hook and styles only the main window
const Module = require("module");
const handlers = {};
const fake = { app: { on: (e, f) => (handlers[e] = f) }, BrowserWindow: { getAllWindows: () => [] }, nativeTheme: { shouldUseDarkColors: true } };
const load = Module._load;
Module._load = function (req, ...a) { return req === "electron" ? fake : load.call(this, req, ...a); };
// the loader's construction path: every hook in order, including ones appended meanwhile
const construct = (hooks, opts) => { for (const h of hooks) opts = h(opts) || opts; return opts; };
// stand-in for window-controls' hooks (native titlebar / no window controls)
const native = (o) => { const r = { ...o, frame: true, titleBarStyle: "default" }; delete r.titleBarOverlay; return r; };
const bare = (o) => ({ ...o, titleBarStyle: "hidden", titleBarOverlay: false });
const run = (order, other) => {
  globalThis.__cdx = { windowHooks: [] };
  const reg = (f) => globalThis.__cdx.windowHooks.push(f);
  const steps = { wt: () => wt.start({ options: { level: 0.5 }, log() {}, windowOptions: reg }), wc: () => reg(other) };
  order.forEach((k) => steps[k]());
  return construct(globalThis.__cdx.windowHooks, main({ titleBarOverlay: { height: 36 } }));
};
for (const order of [["wt", "wc"], ["wc", "wt"]]) {
  const n = run(order, native);
  assert.notStrictEqual(n.transparent, true, "native titlebar skips transparency: " + order);
  assert.strictEqual(n.frame, true);
  const b = run(order, bare);
  assert.strictEqual(b.transparent, true, "no-controls keeps transparency: " + order);
}
globalThis.__cdx = { windowHooks: [] };
wt.start({ options: { level: 0.5 }, log() {}, windowOptions: (f) => globalThis.__cdx.windowHooks.push(f) });
Module._load = load;
const o = construct(globalThis.__cdx.windowHooks, main());
assert.strictEqual(o.transparent, true);
let overlay;
const win = { setTitleBarOverlay: (x) => (overlay = x), setBackgroundColor() { throw new Error("must be a no-op"); }, isDestroyed: () => false };
handlers["browser-window-created"]({}, win);
win.setBackgroundColor("#fff");
win.setTitleBarOverlay({ color: "#fff", height: 40 });
assert.deepStrictEqual(overlay, { color: "#00000000", height: 40 });
const inserted = [];
const wcH = {};
handlers["web-contents-created"]({}, { on: (e, f) => (wcH[e] = f), getURL: () => "https://claude.ai/new", insertCSS: (c) => (inserted.push(c), Promise.resolve()) });
wcH["dom-ready"]();
assert.strictEqual(inserted.length, 1);
assert(inserted[0].includes("50%"));
console.log("window-transparency: ok");
