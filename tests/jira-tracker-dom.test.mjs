#!/usr/bin/env node
// jira-tracker DOM test in headless Chrome: (1) the sidebar row script (page.js) against a sidebar shaped like
// claude.ai's, with a stub window.cdx; (2) the tracker page (page.html + tracker.js) with a stub preload bridge,
// through the not-set-up state and the Set up Jira form. The tracker page's CSP is dropped here so the stub can run.
// Usage: node tests/jira-tracker-dom.test.mjs [--chromium PATH]
import bundleTools from "../scripts/bundle.js";
const bundled = bundleTools.read;
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const X = (f) => readFileSync(join(ROOT, "extensions/jira-tracker", f), "utf8");
const argv = process.argv.slice(2);
const CHROME = argv.includes("--chromium") ? argv[argv.indexOf("--chromium") + 1]
  : ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => { try { readFileSync(p); return true; } catch { return false; } });
if (!CHROME) { console.error("no chrome found; pass --chromium PATH"); process.exit(2); }
const dir = mkdtempSync(join(tmpdir(), "cdx-jira-"));

function runChrome(name, html) {
  const file = join(dir, name + ".html");
  writeFileSync(file, html, "utf8");
  const dom = execFileSync(CHROME, ["--headless", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--window-size=1200,800",
    "--virtual-time-budget=8000", "--user-data-dir=" + join(dir, "profile-" + name), "--dump-dom", "file://" + file], { encoding: "utf8", maxBuffer: 1 << 26 });
  const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
  return m ? m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").split("\n").filter(Boolean) : [];
}
const harness = `
var lines = [];
window.onerror = function (m, s, l) { lines.push("FAIL uncaught: " + m + " @" + l); show(); };
function show() { document.getElementById("out").textContent = lines.join("\\n"); }
function ok(c, n) { lines.push((c ? "PASS " : "FAIL ") + n); }
function later(fn, ms) { setTimeout(fn, ms || 400); }`;

// ---- 1. sidebar row (claude.ai side)
const sidebar = `<!doctype html><html><meta charset="utf-8"><style>${X("page.css")}</style><body>
<div data-testid="sidebar" id="side" style="width:260px;height:600px">
  <ul>
    <li id="w-search"><button class="w-full shrink-0">Search</button></li>
    <li id="w-art"><a href="/artifacts"><svg viewBox="0 0 20 20"></svg><span>Artifacts</span></a></li>
    <li id="w-more" data-nav-item="more"><button class="w-full shrink-0">More</button></li>
  </ul>
</div>
<pre id="out"></pre>
<script>${harness}
var calls = [];
window.cdx = { invoke: function () { calls.push([].slice.call(arguments)); var ch = arguments[1]; return Promise.resolve(ch === "sidebar-read" ? { ok: true, pinned: true } : { ok: true }); } };
document.getElementById("side")["__reactFiber$test"] = { memoizedProps: { frameMode: "code" }, child: null, return: null };
var PAGE = ${JSON.stringify(bundled(join(ROOT, "extensions/jira-tracker/page.js")))};
function run(enabled) { return (0, eval)("var __CDX_OPTS=" + JSON.stringify({ enabled: enabled }) + ";\\n" + PAGE); }
run(true);
later(function () {
  var rows = document.querySelectorAll("[data-cdb-jira-row]");
  ok(rows.length === 1, "row: one Jira row inserted on the Code tab");
  ok(rows[0] && /Jira/.test(rows[0].textContent), "row: labelled Jira");
  ok(calls.some(function (c) { return c[0] === "jira-tracker" && c[1] === "sidebar-read"; }), "row: reads the pinned state through cdx.invoke('jira-tracker', ...)");
  var a = rows[0] && (rows[0].querySelector("a,button") || rows[0]);
  a.click();
  later(function () {
    var open = calls.filter(function (c) { return c[1] === "open"; })[0];
    ok(open && typeof open[2].width === "number" && open[2].width > 0, "row: click calls open with a rect");
    ok(document.documentElement.hasAttribute("data-cdb-jira-open"), "row: the page gets the open marker");
    run(false);
    later(function () {
      ok(document.querySelectorAll("[data-cdb-jira-row]").length === 1, "row: re-running with enabled=false does not duplicate or throw");
      document.getElementById("out").textContent = lines.join("\\n");
    }, 300);
  });
});
</script></body></html>`;

// ---- 2. tracker page
const require = createRequire(import.meta.url);
globalThis.__keep = 1;
require(join(ROOT, "extensions/jira-tracker/view.js"));
const trackerHtml = globalThis.__cdbJiraPageHtml({ html: X("page.html"), page: X("tracker.js"), adf: X("adf.js"), preload: "" }, require("node:crypto"))
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "");
const stub = `<script>${harness}
var saved = null, stateCalls = 0, configured = false;
var base = {
  state: function () { stateCalls++; return Promise.resolve({ ok: true, configured: configured, site: "", lastPreset: "assigned", project: "", sort: "updated", detailsOpen: true, queries: [], presets: [{ id: "assigned", label: "Assigned to me, not done" }] }); },
  projects: function () { return Promise.resolve({ ok: true, projects: [] }); },
  search: function () { return Promise.resolve({ ok: true, records: [], groups: "category" }); },
  prefRead: function () { return Promise.resolve({ ok: true, site: "", email: "", tokenSet: false, keyringOk: true, keyringBackend: "" }); },
  prefSet: function (f) { saved = f; configured = true; return Promise.resolve({ ok: true }); },
  prefTest: function () { return Promise.resolve({ ok: true, displayName: "Test User", token: "classic", checks: [{ feature: "Tickets", text: "OK" }] }); },
  onTheme: function () {}, onCover: function () {}, theme: function () { return Promise.resolve({ ok: false }); }, cover: function () { return Promise.resolve({ ok: true, full: true }); }
};
window.cdbJira = new Proxy(base, { get: function (t, k) { return k in t ? t[k] : function () { return Promise.resolve({ ok: false, error: "stub" }); }; } });
</script>`;
const driver = `<pre id="out"></pre><script>
later(function () {
  var res = document.getElementById("results");
  ok(/not set up/i.test(res.textContent), "page: shows the not-set-up message");
  var btn = [].slice.call(res.querySelectorAll("button")).filter(function (b) { return /Set up Jira/.test(b.textContent); })[0];
  ok(!!btn, "page: offers Set up Jira");
  btn.click();
  later(function () {
    var inputs = res.querySelectorAll("form input");
    ok(inputs.length === 3 && inputs[2].type === "password", "page: the form has site, email and a password-type token field");
    inputs[0].value = "https://team.atlassian.net"; inputs[1].value = "me@example.com"; inputs[2].value = "tok-12345678";
    var save = [].slice.call(res.querySelectorAll("form button")).filter(function (b) { return b.textContent === "Save"; })[0];
    save.click();
    later(function () {
      ok(saved && saved.site === "https://team.atlassian.net" && saved.email === "me@example.com" && saved.token === "tok-12345678", "page: Save sends site, email and token to main");
      ok(inputs[2].value === "", "page: the token field is cleared after saving");
      ok(stateCalls >= 2, "page: reloads the state after saving");
      document.getElementById("out").textContent = lines.join("\\n");
    });
  });
});
</script>`;
const tracker = trackerHtml.replace(/<body[^>]*>/, (m) => m + stub).replace("</body>", driver + "</body>");

let fail = false, total = 0;
for (const [name, html] of [["row", sidebar], ["tracker", tracker]]) {
  const lines = runChrome(name, html);
  if (!lines.length) { console.log("FAIL: no results from " + name); fail = true; }
  for (const l of lines) { console.log(l); total++; if (!l.startsWith("PASS ")) fail = true; }
}
console.log(total + " checks");
process.exit(fail ? 1 : 0);
