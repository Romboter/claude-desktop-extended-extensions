#!/usr/bin/env node
// sidebar-sessions DOM test: runs extensions/sidebar-sessions/page.js in headless Chrome against a
// sidebar shaped like claude.ai's (fixtures from claude-desktop-extra's test, v18.35363.2).
// Usage: node tests/sidebar-sessions-dom.test.mjs [--chromium PATH]
import bundleTools from "../scripts/bundle.js";
const bundled = bundleTools.read;
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE_JS = bundled(join(ROOT, "extensions/sidebar-sessions/page.js"));
const PAGE_CSS = readFileSync(join(ROOT, "extensions/sidebar-sessions/page.css"), "utf8");
const argv = process.argv.slice(2);
const CHROME = argv.includes("--chromium") ? argv[argv.indexOf("--chromium") + 1]
  : ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => { try { readFileSync(p); return true; } catch { return false; } });
if (!CHROME) { console.error("no chrome found; pass --chromium PATH"); process.exit(2); }

const html = `<!doctype html>
<html data-cdb-test-path="/epitaxy/local_abc">
<meta charset="utf-8">
<style>${PAGE_CSS}</style>
<body>
<div data-testid="sidebar" id="side">
  <div id="nav">
    <div class="group hit-row" id="w-new"><button class="w-full shrink-0 border-none"><svg class="ico" viewBox="0 0 20 20"></svg>New<kbd>Ctrl+N</kbd></button></div>
    <div class="group hit-row" id="w-search"><button class="w-full shrink-0 border-none" aria-keyshortcuts="Control+Shift+K"><svg class="ico" viewBox="0 0 20 20"></svg>Search<span data-cds="Shortcut"><kbd>Ctrl</kbd>+<kbd>K</kbd></span></button></div>
    <div class="group hit-row" id="w-projects"><button class="w-full shrink-0 border-none"><svg class="ico" viewBox="0 0 20 20"></svg>Projects<span data-cds="Badge">Beta</span></button></div>
    <div class="group hit-row" id="w-artifacts" data-nav-item="epitaxy-apps"><button class="w-full shrink-0 border-none" id="art"><svg class="ico" viewBox="0 0 20 20"></svg>Artifacts</button><button aria-label="New from a template" class="ctl"><svg viewBox="0 0 20 20"></svg></button></div>
    <div class="group hit-row" id="w-plugins"><button class="w-full shrink-0 border-none" aria-current="page"><svg class="ico" viewBox="0 0 20 20"></svg>Plugins</button></div>
    <div class="group hit-row" id="w-more" data-nav-item="more"><button class="w-full shrink-0 border-none"><svg class="ico" viewBox="0 0 20 20"></svg>More</button></div>
  </div>
</div>
<div role="dialog" id="edit-dlg">
  <h2>Edit sidebar</h2>
  <div role="group" aria-label="Choose which items appear in your sidebar.">
    <div id="er-projects"><span role="checkbox" aria-checked="true" data-checked=""></span><span class="lbl"><svg viewBox="0 0 20 20"></svg>Projects</span></div>
    <div id="er-plugins"><span role="checkbox" aria-checked="true" data-checked=""></span><span class="lbl"><svg viewBox="0 0 20 20"></svg>Plugins</span></div>
  </div>
</div>
<div role="menu" id="more-menu">
  <div role="menuitem" id="mm-plugins"><svg viewBox="0 0 20 20"></svg>Plugins</div>
  <div role="separator"></div>
  <div role="menuitem" id="mm-edit"><svg viewBox="0 0 20 20"></svg>Edit sidebar</div>
</div>
<pre id="out"></pre>
<script>
var lines = [];
window.onerror = function (m, src, line) { lines.push("FAIL uncaught: " + m + " @" + line); document.getElementById("out").textContent = lines.join("\\n"); };
function ok(c, n) { lines.push((c ? "PASS " : "FAIL ") + n); }
var navs = [], pinnedCalls = [];
window.cdx = {
  setOption: function (name, key, v) { ok(name === "sidebar-sessions" && key === "pinned", "setOption targets sidebar-sessions/pinned"); pinnedCalls.push(v); return Promise.resolve({ ok: true }); }
};
var router = { navigate: function (o) { navs.push(o); return Promise.resolve(); }, buildLocation: function () {}, history: { push: function () {} } };
var sideFiber = { memoizedProps: { frameMode: "code" }, child: null, return: { memoizedProps: { children: 1 }, return: { memoizedProps: { router: router }, return: null } } };
document.getElementById("side")["__reactFiber$test"] = sideFiber;
var warns = [];
var origWarn = console.warn;
console.warn = function (m) { warns.push(String(m)); };
var PAGE = ${JSON.stringify(PAGE_JS)};
function run(enabled) { (0, eval)("var __CDX_OPTS=" + JSON.stringify({ enabled: enabled }) + ";\\n" + PAGE); }
function rowEl() { return document.querySelectorAll("[data-cdb-sessions-row]"); }
function later(fn) { setTimeout(fn, 300); }

run(true);
later(function step1() {
  var rs = rowEl(), r = rs[0];
  ok(rs.length === 1, "D1: one Sessions row inserted on the Code tab");
  ok(r && r.previousElementSibling && r.previousElementSibling.id === "w-search", "D1: the row sits right after Search's wrapper");
  var b = r && r.querySelector("button");
  ok(b && b.textContent.trim() === "Sessions" && b.getAttribute("aria-label") === "Sessions", "D1: label and aria-label are Sessions");
  ok(r && r.querySelectorAll("button").length === 1, "D1: the model's nested control button is removed");
  ok(r && !r.querySelector("kbd,[data-cds=Badge],[data-cds=Shortcut],[id],[aria-current],[data-nav-item]"), "D1: no kbd, badge, id, aria-current or data-nav-item carried over");
  ok(r && r.querySelectorAll("svg").length === 1 && r.querySelector("svg").getAttribute("class") === "ico", "D1: one icon, with the model icon's class");
  ok(document.getElementById("art").textContent === "Artifacts", "D1: the model row itself is untouched");
  ok(!b.classList.contains("cdb-sessions-row-active") && !b.hasAttribute("aria-current"), "D1: inactive off the sessions page");

  b.click();
  ok(navs.length === 1 && navs[0].to === "/epitaxy/sessions", "D2: click navigates via the router to /epitaxy/sessions");

  document.documentElement.setAttribute("data-cdb-test-path", "/epitaxy/sessions");
  document.getElementById("nav").appendChild(document.createElement("i"));
  later(step3);
});
function step3() {
  var r = rowEl()[0], b = r.querySelector("button");
  ok(b.getAttribute("aria-current") === "page" && b.classList.contains("cdb-sessions-row-active"), "D3: active on /epitaxy/sessions");
  ok(getComputedStyle(b).backgroundColor !== "rgba(0, 0, 0, 0)", "D3: the stylesheet paints the active row");

  document.documentElement.setAttribute("data-cdb-test-path", "/code/sessions");
  b.click();
  ok(navs.length === 2 && navs[1].to === "/code/sessions", "D4: on /code routes the click goes to /code/sessions");

  // React re-render: Search's wrapper is replaced, our row moves to the end.
  var nav = document.getElementById("nav");
  var ws = document.getElementById("w-search"), fresh = ws.cloneNode(true);
  nav.replaceChild(fresh, ws);
  nav.appendChild(r);
  later(step5);
}
function step5() {
  var rs = rowEl();
  ok(rs.length === 1 && rs[0].previousElementSibling && rs[0].previousElementSibling.id === "w-search", "D5: after a re-render the row is moved back after Search, not duplicated");

  rs[0].remove();
  later(function () {
    ok(rowEl().length === 1, "D6: a removed row is re-inserted");
    sideFiber.memoizedProps.frameMode = "chat";
    document.documentElement.setAttribute("data-cdb-test-path", "/new");
    document.getElementById("nav").appendChild(document.createElement("i"));
    later(step7);
  });
}
function step7() {
  ok(rowEl().length === 1, "D7: row stays present on the Chat tab");
  rowEl()[0].querySelector("button").click();
  ok(navs.length === 3 && navs[2].to === "/recents", "D7: clicking on Chat tab navigates to /recents");
  document.documentElement.setAttribute("data-cdb-test-path", "/recents");
  document.getElementById("nav").appendChild(document.createElement("i"));
  later(function () {
    var cb = rowEl()[0] && rowEl()[0].querySelector("button");
    ok(cb && cb.getAttribute("aria-current") === "page" && cb.classList.contains("cdb-sessions-row-active"), "D7: active on /recents");
    document.documentElement.setAttribute("data-cdb-test-path", "/code/artifact/abc");
    document.getElementById("nav").appendChild(document.createElement("i"));
    later(function () {
      ok(rowEl().length === 0, "D7: hidden on /code/artifact views");
      sideFiber.memoizedProps.frameMode = "code";
      document.documentElement.setAttribute("data-cdb-test-path", "/code/sessions");
      document.getElementById("nav").appendChild(document.createElement("i"));
      later(function () {
        ok(rowEl().length === 1, "D7: back on the Code tab the row returns");
        run(true);
        later(step8);
      });
    });
  });
}
function step8() {
  ok(rowEl().length === 1, "D8: a second enabled run does not duplicate the row");
  var search = document.querySelector("#w-search");
  search.parentNode.removeChild(search);
  later(function () {
    var r = rowEl()[0];
    ok(r && r.nextElementSibling && r.nextElementSibling.id === "w-more", "D8: without Search the row goes before More");
    ok(warns.some(function (w) { return w.indexOf("[cdb-sidebar-sessions] anchor:search") === 0; }), "D8: the missing Search anchor is logged");

    // Edit sidebar & More menu: unchecking hides the sidebar row and adds a More menu item.
    var editRow = document.querySelector("[data-cdb-sessions-edit-row]");
    ok(!!editRow && editRow.querySelector('[role="checkbox"]').getAttribute("aria-checked") === "true", "D8b: Edit sidebar gets checked Sessions row");
    ok(!document.querySelector("[data-cdb-sessions-more-item]"), "D8b: no More item while pinned");
    editRow.click();
    ok(pinnedCalls.length === 1 && pinnedCalls[0] === false, "D8b: unchecking persists pinned=false");
    ok(rowEl().length === 0 && editRow.querySelector('[role="checkbox"]').getAttribute("aria-checked") === "false", "D8b: unchecking removes sidebar row and updates checkbox");
    var moreItem = document.querySelector("[data-cdb-sessions-more-item]");
    ok(!!moreItem && moreItem.textContent.trim() === "Sessions" && moreItem.nextElementSibling && moreItem.nextElementSibling.getAttribute("role") === "separator", "D8b: More menu gets Sessions item before separator");
    moreItem.click();
    ok(navs.length === 4 && navs[3].to === "/code/sessions", "D8b: clicking More item navigates to /code/sessions");
    editRow.click();
    ok(pinnedCalls.length === 2 && pinnedCalls[1] === true && rowEl().length === 1 && !document.querySelector("[data-cdb-sessions-more-item]"), "D8b: re-checking restores sidebar row and removes More item");
    editRow.click();
    ok(!!document.querySelector("[data-cdb-sessions-more-item]"), "D8b: uncheck again before teardown");

    run(false);
    ok(rowEl().length === 0 && !document.querySelector("[data-cdb-sessions-edit-row]") && !document.querySelector("[data-cdb-sessions-more-item]") && !window.__cdbSidebarSessions, "D9: enabled:false removes the row, edit row, more item, and the instance");
    document.getElementById("nav").appendChild(document.createElement("i"));
    later(step10);
  });
}
function step10() {
  ok(rowEl().length === 0, "D9: nothing comes back after teardown");
  run(false);
  ok(rowEl().length === 0 && !window.__cdbSidebarSessions, "D9: a disabled run on a clean page installs nothing");
  // No router reachable from the sidebar: the history fallback is used and logged.
  sideFiber.return = null;
  run(true);
  later(function () {
    var b = rowEl()[0] && rowEl()[0].querySelector("button");
    var threw = false;
    try { b.click(); } catch (e) { threw = true; }
    ok(!threw && warns.some(function (w) { return w.indexOf("[cdb-sidebar-sessions] anchor:router") === 0; }), "D10: no router: fallback runs without throwing and logs anchor:router");
    step11();
  });
}
function step11() {
  var nav = document.getElementById("nav");
  sideFiber.memoizedProps.frameMode = "chat";
  document.documentElement.setAttribute("data-cdb-test-path", "/recents");
  rowEl().forEach(function (n) { n.remove(); });
  nav.innerHTML =
    '<div id="w-search"><button data-action="search">Search</button></div>' +
    '<div data-row class="hit-row">' +
      '<span class="df-leading-slot"><span data-cds="Icon">&#xE017;</span></span>' +
      '<a href="/artifacts"><span>Artifacts</span></a>' +
      '<div data-row-controls><button type="button">+</button></div>' +
    '</div>';
  later(function () {
    var r = rowEl()[0];
    ok(!!r && r.querySelectorAll("svg").length === 1, "D11 shape1: exactly one svg in Chat-tab sibling-slot row");
    ok(!!r && r.querySelector(".df-leading-slot svg") === r.querySelector("svg"), "D11 shape1: svg sits inside .df-leading-slot");
    ok(!!r && r.querySelectorAll('[data-cds="Icon"]').length === 0 && !/\\p{Co}/u.test(r.textContent), "D11 shape1: no leftover [data-cds=Icon] or PUA glyph");
    ok(!!r && r.textContent.trim() === "Sessions", "D11 shape1: textContent is Sessions");
    ok(!!r && getComputedStyle(r).backgroundColor !== "rgba(0, 0, 0, 0)", "D11 shape1: data-row wrapper paints active background on /recents");

    rowEl().forEach(function (n) { n.remove(); });
    nav.innerHTML =
      '<div id="w-search"><button data-action="search">Search</button></div>' +
      '<a data-row href="/artifacts">' +
        '<span class="df-leading-slot"><span data-cds="Icon">&#xE017;</span></span>' +
        '<span>Artifacts</span>' +
        '<svg class="extra"></svg>' +
      '</a>';
    later(function () {
      var r2 = rowEl()[0];
      ok(!!r2 && r2.querySelectorAll("svg").length === 1, "D11 shape2: exactly one svg when trailing svg existed");
      ok(!!r2 && r2.querySelector(".df-leading-slot svg") === r2.querySelector("svg"), "D11 shape2: svg sits inside .df-leading-slot");
      ok(!!r2 && r2.querySelectorAll('[data-cds="Icon"]').length === 0 && !/\\p{Co}/u.test(r2.textContent), "D11 shape2: no leftover [data-cds=Icon] or PUA glyph");
      ok(!!r2 && r2.textContent.trim() === "Sessions", "D11 shape2: textContent is Sessions");
      ok(!!r2 && getComputedStyle(r2).backgroundColor !== "rgba(0, 0, 0, 0)", "D11 shape2: data-row anchor paints active background on /recents");
      step12();
    });
  });
}
function step12() {
  var nav = document.getElementById("nav");
  sideFiber.memoizedProps.frameMode = "chat";
  document.documentElement.setAttribute("data-cdb-test-path", "/recents");
  nav.innerHTML =
    '<div id="w-search"><button data-action="search">Search</button></div>' +
    '<div data-row="" data-testid="sidebar-edit-header"><h2>Edit sidebar</h2><button type="button">Done</button></div>' +
    '<div data-testid="sidebar-edit-rows">' +
      '<div data-edit-room="shown"></div>' +
      '<div data-row="" data-edit-box="projects">' +
        '<span class="df-leading-slot"><span data-cds="Icon">&#xE017;</span></span>' +
        '<span class="min-w-0 flex-1"><span>Projects</span></span>' +
        '<button type="button" data-edit-item="projects" aria-label="Hide Projects"><svg class="grip"></svg></button>' +
      '</div>' +
      '<div data-row="" data-edit-box="line" data-edit-line=""><div data-edit-slot=""><span>Drag here to hide</span></div></div>' +
      '<div data-edit-room="more"></div>' +
      '<div><button type="button">Reset</button></div>' +
    '</div>';
  later(function () {
    ok(rowEl().length === 0, "D12: normal Sessions nav row is hidden while inline Edit sidebar is open");
    var container = document.querySelector('[data-testid="sidebar-edit-rows"]');
    var inlineRow = container && container.querySelector('[data-cdb-sessions-inline-edit]');
    var line = container && container.querySelector('[data-edit-line]');
    ok(!!inlineRow && !inlineRow.hasAttribute("data-in-more"), "D12: inline Edit row inserted as shown (no data-in-more)");
    ok(!!inlineRow && !!line && (inlineRow.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, "D12: inline Edit row sits before [data-edit-line]");
    ok(!!inlineRow && inlineRow.textContent.trim() === "Sessions", "D12: inline Edit row label is Sessions");
    ok(!!inlineRow && !!inlineRow.querySelector(".df-leading-slot svg") && !!inlineRow.querySelector("button svg.grip") && inlineRow.querySelectorAll("svg").length === 2 && inlineRow.querySelectorAll('[data-cds="Icon"]').length === 0, "D12: inline Edit row replaces leading icon and preserves grip svg");

    var beforePinned = pinnedCalls.length;
    inlineRow.click();
    ok(pinnedCalls.length === beforePinned + 1 && pinnedCalls[pinnedCalls.length - 1] === false, "D12: clicking inline Edit row persists pinned=false");
    ok(inlineRow.hasAttribute("data-in-more") && (line.compareDocumentPosition(inlineRow) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, "D12: unpinned inline Edit row moves after [data-edit-line] with data-in-more");
    ok(inlineRow.querySelector("button").getAttribute("aria-label") === "Show Sessions", "D12: grip aria-label updates to Show Sessions");

    var resetBtn = Array.prototype.filter.call(container.querySelectorAll("button"), function (b) { return b.textContent.trim() === "Reset"; })[0];
    resetBtn.click();
    ok(pinnedCalls.length === beforePinned + 2 && pinnedCalls[pinnedCalls.length - 1] === true, "D12: clicking Reset restores pinned=true");
    ok(!inlineRow.hasAttribute("data-in-more") && (inlineRow.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, "D12: Reset moves inline Edit row back before [data-edit-line]");

    nav.innerHTML =
      '<div id="w-search"><button data-action="search">Search</button></div>' +
      '<div data-row class="hit-row"><span class="df-leading-slot"><span data-cds="Icon">&#xE017;</span></span><a href="/artifacts"><span>Artifacts</span></a></div>';
    later(function () {
      ok(rowEl().length === 1 && !document.querySelector('[data-cdb-sessions-inline-edit]'), "D12: closing inline Edit sidebar restores normal Sessions row");
      console.warn = origWarn;
      document.getElementById("out").textContent = lines.join("\\n");
    });
  });
}
</script>
</body>
</html>`;
const dir = mkdtempSync(join(tmpdir(), "cdx-sbs-"));
const file = join(dir, "sidebar.html");
writeFileSync(file, html, "utf8");
const dom = execFileSync(CHROME, ["--headless", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
  "--virtual-time-budget=8000", "--user-data-dir=" + join(dir, "profile"), "--dump-dom", "file://" + file],
  { encoding: "utf8", maxBuffer: 1 << 26 });
const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
const lines = m ? m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").split("\n").filter(Boolean) : [];
let fail = lines.length === 0;
for (const l of lines) { console.log(l); if (!l.startsWith("PASS ")) fail = true; }
console.log(lines.length ? `${lines.length} checks` : "FAIL: no results in #out");
process.exit(fail ? 1 : 0);
