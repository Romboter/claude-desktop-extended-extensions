#!/usr/bin/env node
// session-status test: manifest checks, then page.js in headless Chrome against sidebar rows shaped like claude.ai's.
// Usage: node tests/session-status.test.mjs [--chromium PATH]
import bundleTools from "../scripts/bundle.js";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const EXT = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "extensions/session-status");
const PAGE_JS = bundleTools.read(join(EXT, "page.js"));
const PAGE_CSS = readFileSync(join(EXT, "page.css"), "utf8");
const bad = [];
const check = (c, n) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) bad.push(n); };

const man = JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8"));
check(man.settings[0].choices.length === 5 && man.options.palette === "default", "manifest: five palettes");
check(man.name === "session-status" && man.live === true && !man.main && !man.patches, "manifest: page/css-only, live");
check(!/[^\x00-\x7f]/.test(PAGE_JS) && !/[^\x00-\x7f]/.test(PAGE_CSS), "page and css are ASCII");

const argv = process.argv.slice(2);
const CHROME = argv.includes("--chromium") ? argv[argv.indexOf("--chromium") + 1]
  : ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => { try { readFileSync(p); return true; } catch { return false; } });
if (!CHROME) { console.error("no chrome found; pass --chromium PATH"); process.exit(2); }
const row = (key, status) => `<div data-row data-row-key="code:${key}"><a data-row-main-button><span class="df-leading-slot"><span></span></span><span data-row-label>${key}</span>${status}</a></div>`;
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><style>${PAGE_CSS}</style><body>
<div class="dframe-nav-scroll">${row("one", '<span class="status-dot" data-kind="awaiting"></span>')}${row("two", '<span class="status-dot" data-kind="running"></span>')}${row("three", "")}<ul><li data-row class="lines" data-row-key="code:new"><span data-row-main-button style="display:flex;flex-direction:column"><span class="sb-row-title" style="display:flex"><span data-row-label="iconless" style="flex:1">new</span></span></span><div data-row-decoration><span class="status-dot" data-kind="awaiting"></span></div></li></ul></div>
<pre id="out"></pre>
<script>
var lines = [];
function ok(c, n) { lines.push((c ? "PASS " : "FAIL ") + n); document.getElementById("out").textContent = lines.join("\\n"); }
window.onerror = function (m) { ok(false, "uncaught: " + m); };
var SRC = ${JSON.stringify(PAGE_JS)};
window.requestAnimationFrame = function (f) { return setTimeout(f, 16); }; // headless virtual time skips frames
window.cancelAnimationFrame = clearTimeout;
localStorage.setItem("usage-pace:colors", '{"one":"teal"}');
var icon = function (k) { return getComputedStyle(main(k).querySelector(".df-leading-slot > *")).visibility; };
var menu = function () {
  var box = document.createElement("div"); box.setAttribute("data-cds-sheet-scroll", "");
  box.innerHTML = '<div data-testid="rename-session-trigger">Rename</div>'; document.body.append(box); return box;
};
var run = function (on) { (0, eval)("var __CDX_OPTS={enabled:" + on + "};\\n" + SRC); };
var main = function (k) { return document.querySelector('[data-row-key="code:' + k + '"] a'); };
run(true);
setTimeout(function () {
  ok(main("one").getAttribute("data-up-badge") === "Waiting", "awaiting row: Waiting badge");
  ok(main("two").getAttribute("data-up-session") === "running", "running row marked");
  var li = document.querySelector(".lines"), title = li.querySelector(".sb-row-title");
  ok(title.getAttribute("data-up-badge") === "Waiting" && title.offsetHeight < 30 && getComputedStyle(li.querySelector("[data-row-decoration]")).display === "none", "stacked row: badge in the title line, Claude's dot hidden");
  ok(main("one").parentElement.getAttribute("data-up-color") === "5", "color saved by name becomes its slot");
  ok(icon("one") === "hidden" && icon("three") === "visible", "idle row keeps its icon, active row swaps it");
  main("one").parentElement.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  var box = menu();
  main("two").querySelector(".status-dot").remove();
  setTimeout(function () {
    ok(main("two").getAttribute("data-up-badge") === "Ready", "finished row: inferred Ready");
    var swatches = [].slice.call(box.querySelectorAll(".up-swatch[data-up-color]"));
    var names = swatches.map(function (s) { return s.getAttribute("aria-label"); }).join();
    ok(names === "Pink,Purple,Blue,Green,Teal", "default palette names: " + names);
    ok(swatches[4].getAttribute("aria-pressed") === "true" && swatches[0].getAttribute("aria-pressed") === "false" && swatches[0].offsetWidth === 24, "selected swatch is announced, 24px");
    box.remove();
    document.documentElement.style.cssText = "--accent-brand:220 80% 50%;--accent-pro-100:222 80% 50%;--danger-100:0 70% 50%;--warning-100:30 90% 50%;--success-100:120 60% 35%";
    run("true,palette:'theme'");
    setTimeout(function () {
      main("one").parentElement.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
      var themed = menu();
      setTimeout(function () {
        var names = [].map.call(themed.querySelectorAll(".up-swatch[data-up-color]"), function (s) { return s.getAttribute("aria-label"); }).join();
        ok(names === "Blue 1,Blue 2,Red,Orange,Green", "theme palette names follow the theme: " + names);
        themed.remove();
        var bg = function () { return getComputedStyle(main("one").parentElement).backgroundImage.split("linear-gradient").length - 1; };
        var plain = bg();
        run("true,fillRow:true");
        setTimeout(function () {
        ok(plain === 1 && bg() === 2, "fillRow adds the row tint to the stripe (" + plain + " -> " + bg() + ")");
        run(false);
    ok(!document.querySelector("[data-up-session], [data-up-badge], [data-up-color]") && window.__cdxSessionStatusTeardown === null, "enabled:false removes everything");
        }, 300);
      }, 300);
    }, 300);
  }, 300);
}, 300);
</script></body></html>`;
const dir = mkdtempSync(join(tmpdir(), "cdx-ss-"));
const file = join(dir, "t.html");
writeFileSync(file, html, "utf8");
const dom = execFileSync(CHROME, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=8000",
  "--user-data-dir=" + join(dir, "profile"), "--dump-dom", "file://" + file], { encoding: "utf8", maxBuffer: 1 << 26 });
const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
const lines = m ? m[1].split("\n").filter(Boolean) : [];
if (lines.length !== 11) bad.push("expected 11 DOM results, got " + lines.length);
for (const l of lines) { console.log(l); if (!l.startsWith("PASS ")) bad.push(l); }
console.log(bad.length ? `${bad.length} FAILED` : "all passed");
process.exit(bad.length ? 1 : 0);
