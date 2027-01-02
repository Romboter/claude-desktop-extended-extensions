#!/usr/bin/env node
// usage-status test: manifest checks, buildView (pure) in node, then page.js in headless Chrome against a
// sidebar shaped like claude.ai's, with fetch mocked. No upstream patches, so there is no find/count check.
// Usage: node tests/usage-status.test.mjs [--chromium PATH]
import bundleTools from "../scripts/bundle.js";
const bundled = bundleTools.read;
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(ROOT, "extensions/usage-status");
const PAGE_JS = bundled(join(EXT, "page.js"));
const PAGE_CSS = readFileSync(join(EXT, "page.css"), "utf8");
const bad = [];
const check = (c, n) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) bad.push(n); };

const man = JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8"));
check(man.name === "usage-status" && man.version === "0.2.1" && man.live === true && !man.main && !man.patches, "manifest: page/css-only, live, 0.2.1");
check(/^## 0\.1\.0$/m.test(readFileSync(join(EXT, "CHANGELOG.md"), "utf8")), "changelog has ## 0.1.0");
check(!/[^\x00-\x7f]/.test(PAGE_JS) && !/[^\x00-\x7f]/.test(PAGE_CSS), "page and css are ASCII");

const exposed = {};
new Function('__cdxTest', PAGE_JS)(exposed); // no document here, so it stops after handing over buildView
const { buildView } = exposed;
const now = Date.parse("2026-01-07T12:00:00Z");
const usage = { limits: [
  { kind: "session", percent: 40.7, resets_at: new Date(now + 2.5 * 3600e3).toISOString() },
  { kind: "weekly_all", percent: 70, resets_at: new Date(now + 3.5 * 86400e3).toISOString() },
  { kind: "weekly_scoped", percent: 5, resets_at: new Date(now + 86400e3).toISOString(), scope: { model: { display_name: "Opus" } } },
  { kind: "weekly_scoped", percent: 5 },
] };
const v = buildView(usage, now, "en", "en-US");
check(v.rows.length === 3 && v.rows[0].label === "Session limit" && v.rows[0].used === 40 && v.rows[0].meta.startsWith("40%") && v.rows[0].meta.endsWith("2 hr 30 min"), "buildView: session row");
check(v.rows[1].label.startsWith("Weekly") && v.pace === "20% over pace", "buildView: weekly pace 20% over");
check(v.rows[2].label.endsWith("Opus"), "buildView: scoped row, nameless one dropped");
check(buildView({ five_hour: { utilization: 10, resets_at: null }, seven_day: { utilization: 10 } }, now, "en").rows.length === 2, "buildView: old response shape");
check(buildView(null, now, "en") === null, "buildView: null usage");

const argv = process.argv.slice(2);
const CHROME = argv.includes("--chromium") ? argv[argv.indexOf("--chromium") + 1]
  : ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => { try { readFileSync(p); return true; } catch { return false; } });
if (!CHROME) { console.error("no chrome found; pass --chromium PATH"); process.exit(2); }
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><style>${PAGE_CSS}
#more button{display:flex;gap:10px;font-size:15px;line-height:20px;border:0;padding:0}#more svg{width:20px;height:20px}#more{color:#fff}</style><body>
<div class="dframe-nav-scroll"><div id="col" style="width:240px">
  <div id="more"><button data-nav-item="more" data-cds="Button" data-state="open"><svg data-cds="Icon"><path></path></svg><span>More</span><span class="dot"></span><span data-row-decoration><svg></svg></span><kbd>K</kbd></button></div>
  <div id="cdx-cache-warm"><button class="cdx-cw-sw" role="switch"></button></div>
  <div class="dframe-recents-by-mode" id="recents"><div class="df-label-inset"><span>Recents</span></div><a href="/chat/1">One</a></div>
</div></div>
<pre id="out"></pre>
<script>
var lines = [];
function ok(c, n) { lines.push((c ? "PASS " : "FAIL ") + n); }
window.onerror = function (m) { lines.push("FAIL uncaught: " + m); document.getElementById("out").textContent = lines.join("\\n"); };
var soon = new Date(Date.now() + 2.5 * 3600e3).toISOString(), week = new Date(Date.now() + 3.5 * 86400e3).toISOString();
window.fetch = function (u) {
  var body = u === "/api/organizations" ? [{ uuid: "org1" }]
    : /\\/usage$/.test(u) ? { limits: [{ kind: "session", percent: 40, resets_at: soon }, { kind: "weekly_all", percent: 70, resets_at: week }] } : null;
  return Promise.resolve({ ok: body !== null, json: function () { return Promise.resolve(body); } });
};
var SRC = ${JSON.stringify(PAGE_JS)};
window.requestAnimationFrame = function (f) { return setTimeout(f, 16); }; // headless virtual time skips frames
window.cancelAnimationFrame = clearTimeout;
setTimeout(function () {
  (0, eval)("var __CDX_OPTS={enabled:true};\\n" + SRC);
  setTimeout(function () {
    var w = document.getElementById("usage-pace");
    ok(!!w, "widget mounted");
    ok(!!w && !!(w.compareDocumentPosition(document.getElementById("recents")) & 4), "widget sits before the recents block");
    var t = w ? w.textContent.replace(/\\s+/g, " ") : "";
    ok(/Session limit/.test(t) && /Weekly/.test(t), "rows: " + t);
    ok(!!w && /over pace|under pace|On pace/.test(w.querySelector(".up-pace").textContent), "pace shown");
    var h = w && w.querySelector(".up-header");
    ok(!!h && !h.classList.contains("cdx-cw-sw"), "header: copies the More row, not Cache warm's switch");
    ok(!!h && !h.querySelector(".dot, kbd, [data-row-decoration]") && h.querySelectorAll("svg").length === 1, "header: only the gauge and the label");
    ok(!!h && h.getAttribute("data-cds") === "Button" && !h.hasAttribute("data-nav-item") && !h.hasAttribute("data-state"), "header: styling marker kept, state dropped");
    var m = document.querySelector("#more button"), size = function (b) {
      var i = b.querySelector("svg").getBoundingClientRect(), s = [].filter.call(b.querySelectorAll("span"), function (x) { return x.textContent.trim(); })[0];
      return [getComputedStyle(s).fontSize, i.width, Math.round(s.getBoundingClientRect().left - b.getBoundingClientRect().left)].join(" ");
    };
    ok(!!h && size(h) === size(m), "header: same text size, icon size and label position (" + (h && size(h)) + " vs " + size(m) + ")");
    ok(typeof window.__cdxUsageStatusTeardown === "function", "teardown registered");
    var menuEl = document.createElement("div"); menuEl.setAttribute("role", "menu");
    menuEl.innerHTML = '<div role="menuitem"><span>Artifacts</span></div><div role="menuitem"><span>Edit sidebar</span></div>';
    var dlg = document.createElement("div"); dlg.innerHTML = '<div role="group" aria-label="Choose which items appear in your sidebar."><span role="checkbox" aria-checked="true" data-checked><span><span data-cds="Icon">&#xE001;</span></span><span><span><span data-cds="Icon">&#xE017;</span>Artifacts</span></span></span></div>';
    document.body.append(menuEl, dlg);
    setTimeout(function () {
      var row = dlg.querySelector("[data-cdb-usage-edit-row]");
      ok(!!row && /Usage/.test(row.textContent) && row.getAttribute("aria-checked") === "true", "Edit sidebar: a checked Usage row");
      ok(!!row && !!row.querySelector("svg") && row.querySelectorAll('[data-cds="Icon"]').length === 1, "Edit sidebar: own icon replaces the copied one, tick kept");
      ok(!!row && row === dlg.querySelector("[role=group]").lastElementChild, "Edit sidebar: Usage goes last, like its place in the sidebar");
      ok(!menuEl.querySelector("[data-cdb-usage-more-item]"), "More: nothing while shown");
      row && row.click();
      var item = menuEl.querySelector("[data-cdb-usage-more-item]");
      ok(!document.getElementById("usage-pace") && !!item && /Usage/.test(item.textContent), "unchecked: widget hidden, More offers Usage");
      item && item.click();
      ok(!!document.getElementById("usage-pace") && !menuEl.querySelector("[data-cdb-usage-more-item]"), "More item shows Usage again");
      menuEl.remove(); dlg.remove();
      turnEnds();
    }, 600);
  }, 500);
  function turnEnds() {
    var asked = 0;
    window["claude.web"] = { LocalSessions: { getContextUsageSummary: function () { asked++; return Promise.resolve({ percentage: 20 }); } } };
    var row = document.createElement("div"); row.setAttribute("data-row", ""); row.setAttribute("data-row-key", "code:s1");
    row.innerHTML = '<a data-row-main-button aria-current="page"><span class="status-dot" data-kind="running"></span></a>';
    document.querySelector(".dframe-nav-scroll").append(row);
    setTimeout(function () {
      var before = asked;
      row.querySelector(".status-dot").remove();
      setTimeout(function () { ok(before > 0 && asked > before, "turn end asks for the context again (" + before + " -> " + asked + ")"); finish(); }, 300);
    }, 300);
  }
  function finish() {
    var w = document.getElementById("usage-pace");
    (0, eval)("var __CDX_OPTS={enabled:false};\\n" + SRC);
    ok(!document.getElementById("usage-pace") && window.__cdxUsageStatusTeardown === null, "enabled:false removes widget");
    document.getElementById("out").textContent = lines.join("\\n");
  }
}, 300);
</script></body></html>`;
const dir = mkdtempSync(join(tmpdir(), "cdx-us-"));
const file = join(dir, "t.html");
writeFileSync(file, html, "utf8");
const dom = execFileSync(CHROME, ["--headless", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--virtual-time-budget=8000",
  "--user-data-dir=" + join(dir, "profile"), "--dump-dom", "file://" + file], { encoding: "utf8", maxBuffer: 1 << 26 });
const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
const lines = m ? m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").split("\n").filter(Boolean) : [];
if (!lines.length) bad.push("no DOM results");
for (const l of lines) { console.log(l); if (!l.startsWith("PASS ")) bad.push(l); }
console.log(bad.length ? `${bad.length} FAILED` : "all passed");
process.exit(bad.length ? 1 : 0);
