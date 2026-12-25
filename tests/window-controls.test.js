// node tests/window-controls.test.js
const bundled = require("../scripts/bundle").read;
const assert = require("assert"), fs = require("fs"), vm = require("vm"), path = require("path");
const dir = path.join(__dirname, "..", "extensions", "window-controls");
const { apply } = require(path.join(dir, "main.js"));

const base = { width: 1, titleBarStyle: "hidden", titleBarOverlay: { color: "#000" } };
assert.deepStrictEqual(apply(base, {}, "win32"), base);
let r = apply(base, { nativeTitlebar: true, noWindowControls: true }, "win32");
assert.strictEqual(r.frame, true); assert.strictEqual(r.titleBarStyle, "default"); assert(!("titleBarOverlay" in r));
r = apply(base, { noWindowControls: true }, "linux");
assert.strictEqual(r.titleBarOverlay, false); assert.strictEqual(r.frame, false);
assert(!("frame" in apply(base, { noWindowControls: true }, "win32")));
const other = { width: 1 };
assert.strictEqual(apply(other, { nativeTitlebar: true }, "win32"), other); // not one of Claude's windows
assert.strictEqual(base.titleBarStyle, "hidden"); // input not mutated

function page(opts) {
  const win = {};
  vm.runInNewContext(bundled(path.join(dir, "page.js")), { window: win, document: { documentElement: null }, __CDX_OPTS: opts });
  return win.__cdxWcoInset;
}
assert.strictEqual(page({}), undefined); // inert when both options are off
const w = page({ noWindowControls: true });
assert.strictEqual(w.rewrite("padding-right: calc(16px + max(0px, 100% - env(titlebar-area-x, 120px) - env(titlebar-area-width, calc(100% - 120px))))"),
  "padding-right: calc(16px + max(0px, 100% - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100%)))");
assert.strictEqual(w.rewrite("color: red"), "color: red");
console.log("window-controls ok");
