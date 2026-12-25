#!/usr/bin/env node
// panel-tabs DOM test: runs extensions/panel-tabs/page.js in headless Chrome against fake React fibers
// carrying a side-pane store (shape from the fork's PANEL_TABS_ANCHORS notes; not a live capture).
// Usage: node tests/panel-tabs-dom.test.mjs [--chromium PATH]
import bundleTools from "../scripts/bundle.js";
const bundled = bundleTools.read;
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE_JS = bundled(join(ROOT, "extensions/panel-tabs/page.js"));
const argv = process.argv.slice(2);
const CHROME = argv.includes("--chromium") ? argv[argv.indexOf("--chromium") + 1]
  : ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => { try { readFileSync(p); return true; } catch { return false; } });
if (!CHROME) { console.error("no chrome found; pass --chromium PATH"); process.exit(2); }

const html = `<!doctype html>
<meta charset="utf-8">
<body>
<div data-pane-root id="a"></div>
<div data-pane-root id="b"></div>
<div data-pane-root id="c"></div>
<pre id="out"></pre>
<script>
var lines = [];
window.onerror = function (m, s, l) { lines.push("FAIL uncaught: " + m + " @" + l); document.getElementById("out").textContent = lines.join("\\n"); };
function ok(c, n) { lines.push((c ? "PASS " : "FAIL ") + n); }
function mkStore(init) {
  var st = init;
  return { getState: function () { return st; }, setState: function (p) { for (var k in p) st[k] = p[k]; } };
}
// a: store sits in a provider's props, three hops above the node; b: no side panes (popout); c: already tabbed.
var A = mkStore({ sidePanelTabbed: false, sidePanelServed: false, tileLayout: {}, hasSidePanes: true });
var B = mkStore({ sidePanelTabbed: false, tileLayout: {}, hasSidePanes: false });
var C = mkStore({ sidePanelTabbed: true, sidePanelServed: true, tileLayout: {} });
function fiber(store) { return { memoizedProps: {}, return: { memoizedProps: { children: 1 }, return: { memoizedProps: { value: { paneStore: store } }, return: null } } }; }
document.getElementById("a")["__reactFiber$t"] = fiber(A);
document.getElementById("b")["__reactFiber$t"] = fiber(B);
document.getElementById("c")["__reactFiber$t"] = fiber(C);
console.warn = function () {};
var PAGE = ${JSON.stringify(PAGE_JS)};
function run(enabled) { (0, eval)("var __CDX_OPTS=" + JSON.stringify({ enabled: enabled }) + ";\\n" + PAGE); }

run(true);
ok(A.getState().sidePanelTabbed === true && A.getState().sidePanelServed === true, "T1: store found through fibers and switched to tabbed");
ok(B.getState().sidePanelTabbed === false, "T2: hasSidePanes:false store is left alone");
ok(C.getState().sidePanelTabbed === true, "T3: already-tabbed store untouched");
ok(window.__cdbPanelTabs.state().flipped === 1, "T4: only one store counted as flipped");
// a store mounted later is picked up by the sweep timer / observer
var D = mkStore({ sidePanelTabbed: false, sidePanelServed: false, tileLayout: {} });
var d = document.createElement("div"); d.setAttribute("data-pane-root", ""); d["__reactFiber$t"] = fiber(D); document.body.appendChild(d);
setTimeout(function () {
  ok(D.getState().sidePanelTabbed === true, "T5: a pane mounted later is switched");
  run(false);
  ok(A.getState().sidePanelTabbed === false && A.getState().sidePanelServed === false, "T6: disabling restores the previous values");
  ok(C.getState().sidePanelTabbed === true, "T7: disabling leaves natively tabbed stores alone");
  ok(window.__cdbPanelTabs.state().enabled === false, "T8: disabled state reported");
  var e = document.createElement("div"); e.setAttribute("data-pane-root", ""); var E = mkStore({ sidePanelTabbed: false, tileLayout: {} }); e["__reactFiber$t"] = fiber(E); document.body.appendChild(e);
  setTimeout(function () {
    ok(E.getState().sidePanelTabbed === false, "T9: nothing is switched while disabled");
    run(true);
    ok(A.getState().sidePanelTabbed === true && E.getState().sidePanelTabbed === true, "T10: re-enabling switches again");
    document.getElementById("out").textContent = lines.join("\\n");
  }, 2000);
}, 2200);
</script>
</body>`;
const dir = mkdtempSync(join(tmpdir(), "cdx-pt-"));
const file = join(dir, "t.html");
writeFileSync(file, html, "utf8");
const dom = execFileSync(CHROME, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=10000",
  "--user-data-dir=" + join(dir, "profile"), "--dump-dom", "file://" + file], { encoding: "utf8", maxBuffer: 1 << 26 });
const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
const lines = m ? m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").split("\n").filter(Boolean) : [];
let fail = lines.length === 0;
for (const l of lines) { console.log(l); if (!l.startsWith("PASS ")) fail = true; }
console.log(lines.length ? `${lines.length} checks` : "FAIL: no results in #out");
process.exit(fail ? 1 : 0);
