"use strict";
// Run: node tests/custom-models-page.test.js. The provider editor in headless Chrome (skipped if absent).
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const page = require("../scripts/bundle").read(path.join(__dirname, "..", "extensions", "custom-models", "page.js"));
const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => fs.existsSync(p));
if (!chrome) { console.log("custom-models page: SKIP no Chrome found"); process.exit(0); }

const html = `<!doctype html><meta charset="utf-8"><body><div id="s"></div><pre id="out"></pre><script>
var calls = [], toasts = [], fail = true;
var CFG = { ok: true, presets: [], providers: [{ id: "a", baseUrl: "https://a.example", keyOk: true, noKey: false, locked: false, models: [{ id: "m1", name: "m1" }] }] };
window.cdx = { invoke: function (e, c, ch, a) {
  calls.push([ch, a, arguments[4]]);
  if (ch === "cdb-cm:config-read") return fail ? Promise.reject(new Error("nope")) : Promise.resolve(CFG);
  if (ch === "cdb-cm:models-list") return Promise.resolve({ ok: true, models: [{ id: "m1" }, { id: "m2" }, { id: "m3" }] });
  if (ch === "cdb-cm:model-set") return Promise.resolve(arguments[4].id === "m3" ? { ok: false, error: "clash" } : CFG);
  return Promise.resolve(CFG);
} };
</script><script>${page.replace(/<\/script/g, "<\\/script")}</script><script>
var box = document.getElementById("s"), out = [];
function ok(c, n) { out.push((c ? "PASS " : "FAIL ") + n); }
function button(t) { return Array.prototype.filter.call(box.querySelectorAll("button"), function (b) { return b.textContent === t; })[0]; }
function later(f) { setTimeout(f, 100); }
window.__cdxSettingsPages["custom-models"](box, { toast: function (m) { toasts.push(m); } });
ok(box.textContent === "Loading providers\\u2026", "shows loading");
later(function () {
  ok(/Could not load the providers: nope/.test(box.textContent) && button("Try again"), "load failure offers a retry");
  fail = false; button("Try again").click();
  later(function () {
    button("Fetch models").click();
    later(function () {
      var set = calls.filter(function (c) { return c[0] === "cdb-cm:model-set"; }).map(function (c) { return c[2].id; });
      ok(set.join() === "m2,m3", "fetch leaves listed models alone");
      ok(toasts[0] === "Added 1 model. Skipped 1: clash", "fetch counts only what was added");
      var add = box.querySelectorAll(".cmx-add"), f = add[add.length - 1];
      f.querySelector("input").value = "a"; f.querySelector("button").click();
      ok(!calls.some(function (c) { return c[0] === "cdb-cm:provider-set"; }) && /already exists/.test(toasts[1]), "a taken provider name is refused");
      button("Remove provider").click();
      ok(!calls.some(function (c) { return c[0] === "cdb-cm:provider-delete"; }) && button("Click again to remove"), "remove asks first");
      document.getElementById("out").textContent = out.join("\\n");
    });
  });
});
</script>`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cdx-cm-dom-"));
const f = path.join(tmp, "t.html");
fs.writeFileSync(f, html);
const r = cp.spawnSync(chrome, ["--headless=new", "--disable-gpu", "--no-sandbox", "--user-data-dir=" + path.join(tmp, "ud"), "--virtual-time-budget=5000", "--dump-dom", "file:///" + f.replace(/\\/g, "/")], { encoding: "utf8", timeout: 60000 });
fs.rmSync(tmp, { recursive: true, force: true });
const lines = ((/<pre id="out">([\s\S]*?)<\/pre>/.exec(r.stdout || "") || [])[1] || "").trim().split("\n");
console.log(lines.join("\n"));
assert(lines.length === 6 && lines.every((l) => l.startsWith("PASS ")), "custom-models page suite");
console.log("custom-models page ok");
