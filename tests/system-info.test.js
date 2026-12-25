"use strict";
// Run: node tests/system-info.test.js
// A: main sampler (shape, folder fallback, hung mount, parsers). B: page DOM suite in headless Chrome (skipped if absent).
const bundled = require("../scripts/bundle").read;
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const dir = path.join(__dirname, "..", "extensions", "system-info");
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log("  ok   " + n); } else { fail++; console.log("  FAIL " + n); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const man = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  ok(man.name === "system-info" && man.version === "0.1.1" && !man.live && !man.patches, "manifest: main+page, not live, no patches");
  ok(/^## 0\.1\.1$/m.test(fs.readFileSync(path.join(dir, "CHANGELOG.md"), "utf8")), "changelog has a 0.1.1 section");

  console.log("\nA. Main sampler");
  const m = require(path.join(dir, "main.js"));
  const logs = [], chans = {};
  m.start({ log: (x) => logs.push(x), handle: (c, f) => { chans[c] = f; } });
  ok(typeof chans.sample === "function", "registers the sample channel");
  const s = await chans.sample({ url: "https://claude.ai/" }, "~/cdx-no-such-dir/x");
  ok(s && s.ok === true, "sample answers ok:true");
  ok(s.disk && !("path" in s.disk) && !("dir" in s.disk), "the answer names no directory");
  ok((await m.diskDir("~/cdx-no-such-dir/x")) === os.homedir(), "a missing folder falls back to home");
  ok(s.cpu.perCore.length === os.cpus().length && s.cpu.threads === os.cpus().length, "one value per thread");
  ok(Number.isInteger(s.cpu.pct) && s.cpu.pct >= 0 && s.cpu.pct <= 100, "CPU % is an integer 0..100");
  ok(process.platform === "win32" ? s.cpu.load === null && s.mem.cache === null : s.cpu.load.length === 3, "load averages (none on Windows)");
  ok(Math.abs(s.mem.used - (os.totalmem() - os.freemem())) < 64 * 1048576, "memory used = total - freemem");
  ok(s.disk.total > 0 && s.disk.used + s.disk.free <= s.disk.total && s.disk.pct >= 0 && s.disk.pct <= 100, "disk numbers are consistent");
  ok(s.cpu.tempC === null || (s.cpu.tempC > 0 && s.cpu.tempC < 150), "temperature is null or plausible");
  const sub = fs.mkdtempSync(path.join(os.tmpdir(), "cdx-sys-"));
  ok((await m.diskDir(sub)) === sub, "an existing folder is used as given");
  ok((await m.diskDir("../etc")) === os.homedir() && (await m.diskDir("/tmp\0/x")) === os.homedir() && (await m.diskDir(42)) === os.homedir(), "relative, NUL and non-string paths fall back to home");
  fs.rmSync(sub, { recursive: true, force: true });

  const pick = m.parseTemp;
  ok(pick([{ name: "nvme", label: "Composite", input: "/n" }, { name: "thermal", label: "x86_pkg_temp", input: "/z" }, { name: "coretemp", label: "Package id 0", input: "/pkg" }]) === "/pkg", "coretemp Package id 0 wins");
  ok(pick([{ name: "k10temp", label: "Tctl", input: "/k" }, { name: "thermal", label: "cpu-thermal", input: "/z" }]) === "/k", "k10temp before a thermal zone");
  ok(pick([{ name: "nvme", label: "Composite", input: "/n" }]) === null, "no CPU sensor: null");
  const st = m.parseStat("cpu  1 1 1 1 1 1 1 1\ncpu0 100 0 50 1000 0 5 5 0 0 0\ncpu1 100 0 50 1000 500 5 5 0\nintr 1\n");
  ok(st.length === 2 && st[0].times.idle === 1000 && st[0].times.irq === 10 && st[1].times.idle === 1500, "parseStat: skips aggregate, idle includes iowait");
  ok(m.parseStat("").length === 0 && m.parseStat(null).length === 0, "parseStat: empty input");

  console.log("\nB. Page DOM suite (headless Chrome)");
  const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => fs.existsSync(p));
  if (!chrome) console.log("  SKIP no Chrome found");
  else {
    const page = bundled(path.join(dir, "page.js"));
    const head = (t, sum) => `<div class="top"><div class="title"><button type="button" aria-expanded="true" data-panel-open="" aria-controls="p-${t}" class="cds-reset"><span class="shrink-0">${t}</span><span data-cds="Icon" class="reveal-on-hover" aria-hidden="true">v</span><span class="ms-auto min-w-0 truncate invisible" aria-hidden="true">${sum}</span><span data-rail-grab=""></span></button></div><div role="button" data-rail-grip="" aria-label="Reorder"></div></div>`;
    const SEC = "group/railcard flex shrink-0 flex-col py-md relative pb-sm";
    const html = `<!doctype html><html data-cdx-test-path="/epitaxy/local_abc"><meta charset="utf-8"><style>.invisible{visibility:hidden}.flex{display:flex}.hidden{display:none}</style><body>
<div id="rail">
<div data-rail-card="environment" class="relative flex-col contents"><section data-rail-section="" class="${SEC}">${head("Environment", "x")}<div><div class="flex flex-col pt-1 px-sm"><button type="button"><span class="truncate">proj</span><span aria-label="~/Documents"></span></button></div></div></section></div>
<div data-rail-card="pullRequests" id="changes-card" class="relative flex-col"><section data-rail-section="" class="${SEC}">${head("Changes", "")}</section></div>
<div data-rail-card="connectors" class="relative flex-col contents"><section data-rail-section="" class="${SEC}">${head("Connectors", "1")}<div><button class="flex min-h-list-row" id="up-more"><span class="truncate">Show more</span></button></div></section></div>
</div><pre id="out"></pre>
<script>
var lines = [], calls = [];
function ok(c, n) { lines.push((c ? "PASS " : "FAIL ") + n); }
window.onerror = function (m) { lines.push("FAIL uncaught: " + m); document.getElementById("out").textContent = lines.join("\\n"); };
var S = { ok: true, cpu: { pct: 3, perCore: [7, 6, 10, 9], load: [1.06, 1.65, 2.74], model: "Intel(R) Core(TM) Ultra 7", threads: 4, tempC: 58 },
  mem: { total: 32506540032, used: 17057828864, available: 15448711168, cache: 8375186227, swapTotal: 0, swapUsed: 0 },
  disk: { total: 791521746944, used: 607049875456, free: 144189775872, pct: 81 } };
window.cdx = { invoke: function (e, c, f) { calls.push([e, c, f]); return Promise.resolve(JSON.parse(JSON.stringify(S))); } };
var PAGE = ${JSON.stringify(page)};
function run(o) { (0, eval)("var __CDX_OPTS=" + JSON.stringify(o) + ";\\n" + PAGE); }
function q(s) { return document.querySelector(s); }
function later(f) { setTimeout(f, 300); }
run({ enabled: true, unit: "F" });
later(function () {
  var w = document.querySelectorAll("[data-cdx-system-info]");
  ok(w.length === 1 && w[0].previousElementSibling.id === "changes-card", "section inserted after Changes");
  ok(w[0].querySelector("button[aria-expanded] > span.shrink-0").textContent === "System" && !w[0].querySelector("[id],[aria-controls]"), "System title, no ids copied");
  ok(calls[0] && calls[0][0] === "system-info" && calls[0][1] === "sample" && calls[0][2] === "~/Documents/proj", "invokes the main sampler with the Environment folder");
  ok(/CPU/.test(q('[data-cdx-system-metric="cpu"]').textContent) && /81%/.test(q('[data-cdx-system-metric="disk"]').textContent), "CPU and disk rows rendered");
  q("[data-cdx-system-more]").click();
  later(function () {
    ok(/Temperature 136\\u00b0F/.test(q('[data-cdx-system-detail="cpu"]').textContent), "Show more: temperature in F");
    run({ enabled: true, unit: "C" });
    later(function () {
      ok(document.querySelectorAll("[data-cdx-system-info]").length === 1 && /58\\u00b0C/.test(q('[data-cdx-system-detail="cpu"]').textContent), "rerun replaces the section; unit C");
      run({ enabled: false });
      ok(!q("[data-cdx-system-info]") && !window.__cdxSystemInfo, "enabled:false removes the section");
      document.getElementById("out").textContent = lines.join("\\n");
    });
  });
});
</script></body></html>`;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cdx-sys-dom-"));
    const f = path.join(tmp, "rail.html");
    fs.writeFileSync(f, html);
    const r = cp.spawnSync(chrome, ["--headless=new", "--disable-gpu", "--no-sandbox", "--user-data-dir=" + path.join(tmp, "ud"), "--virtual-time-budget=10000", "--dump-dom", "file:///" + f.replace(/\\/g, "/")], { encoding: "utf8", timeout: 60000 });
    const mm = /<pre id="out">([\s\S]*?)<\/pre>/.exec(r.stdout || "");
    const out = mm ? mm[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim().split("\n") : [];
    if (!out.length || !out[0]) ok(false, "DOM suite wrote results");
    else out.forEach((l) => ok(l.startsWith("PASS "), l.replace(/^(PASS|FAIL) /, "")));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})();
