"use strict";
// Run: node tests/models.test.js   (no framework; throws on failure)
// custom-models and allow-non-anthropic-models: every patch/asset `find` matches exactly `count` times in captured
// upstream windows (app 19.39161.4, tests/fixtures/models-upstream.json, regenerate with tests/capture-models.js),
// the spliced result still compiles, and both extensions' main modules load and answer their hooks.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Module = require("module");
const exts = ["custom-models", "allow-non-anthropic-models"];
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "models-upstream.json"), "utf8"));
const wrappers = [(s) => "return (async function(){" + s + "\n})", (s) => "return (class X{" + s + "\n})", (s) => "return (" + s + "\n)"];
const compiles = (src) => wrappers.some((w) => { try { new Function(w(src)); return true; } catch { return false; } });
const manifest = (ext) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "extensions", ext, "manifest.json"), "utf8"));

for (const ext of exts) {
  const dir = path.join(__dirname, "..", "extensions", ext);
  const m = manifest(ext);
  // manifest and changelog shape the build and the catalog need
  assert.strictEqual(m.name, ext);
  assert(new RegExp("^## " + m.version.replace(/\./g, "\\.") + "$", "m").test(fs.readFileSync(path.join(dir, "CHANGELOG.md"), "utf8")), ext + " changelog has " + m.version);
  assert(m.author && m.description && Array.isArray(m.tags) && m.tags.length <= 6, ext);
  assert(/^## 0\.1\.0$/m.test(fs.readFileSync(path.join(dir, "CHANGELOG.md"), "utf8")), ext + " changelog");
  if (m.main) assert(fs.existsSync(path.join(dir, m.main)));

  const jobs = [...(m.patches || []).map((p, i) => [ext + "#" + i, p]), ...(m.assets || []).map((p, i) => [ext + "@" + i, p])];
  assert(jobs.length > 0);
  for (const [key, p] of jobs) {
    const wins = fx.entries[key];
    assert(wins, "no fixture for " + key);
    assert.strictEqual(wins.length, p.count, key + ": windows vs count");
    const rx = () => new RegExp(p.find, "g");
    for (const w of wins) {
      assert.strictEqual((w.text.match(rx()) || []).length, 1, key + ": find matches once in its window");
      const out = w.text.replace(rx(), p.replace);
      if (p.replace === "$&") { assert.strictEqual(out, w.text); continue; } // assertion-only patch
      assert.notStrictEqual(out, w.text, key + ": replace changed nothing");
      if (w.region) {
        const [a, b] = w.region;
        const after = out.slice(a, b + out.length - w.text.length);
        assert(compiles(w.text.slice(a, b)), key + ": upstream region compiles");
        assert(compiles(after), key + ": spliced region compiles\n" + after.slice(0, 400));
      }
    }
  }
  // a replacement never names a group the find does not have
  for (const p of m.patches || []) {
    const groups = new RegExp(p.find + "|").exec("").length - 1;
    for (const g of p.replace.matchAll(/\$(\d+)/g)) assert(+g[1] <= groups, "group " + g[0] + " in " + p.find.slice(0, 40));
  }
}

// the real build, when the scratch copy exists: exactly `count` matches across the glob
const real = process.env.CDX_APP_SAMPLE || ""; // an unpacked app: <dir>/build/*.js
if (real && fs.existsSync(real + "/build")) {
  for (const ext of exts) {
    for (const p of manifest(ext).patches || []) {
      const g = new RegExp("^" + path.basename(p.target).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
      let n = 0;
      for (const f of fs.readdirSync(real + "/build")) if (g.test(f)) n += (fs.readFileSync(real + "/build/" + f, "utf8").match(new RegExp(p.find, "g")) || []).length;
      assert.strictEqual(n, p.count, ext + " " + p.find.slice(0, 50));
    }
  }
}

// ---- main modules, with electron stubbed
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cdx-models-"));
const handlers = new Map();
const electron = {
  app: { getPath: () => tmp, on() {}, whenReady: () => Promise.resolve() },
  ipcMain: { handle: (c, f) => handlers.set(c, f) },
  webContents: { getAllWebContents: () => [] },
};
const load = Module._load;
Module._load = function (req, ...r) { return req === "electron" ? electron : load.call(this, req, ...r); };
const channels = {};
const apiFor = (name, options) => ({ name, dataDir: () => require("path").join(require("os").tmpdir(), "cdx-test-" + name), options, log() {}, handle: (c, f) => (channels[name + "/" + c] = f) });


// custom-models: nothing configured -> every hook is a pass-through
require("../extensions/custom-models/main.js").start(apiFor("custom-models", {}));
const cm = globalThis.__cdxCustomModels;
for (const k of ["cliEnv", "spawnEnv", "agents", "appendSystemPrompt", "remoteSpawn", "modelGuard", "spawnStart", "sessionHost", "rcGate", "turnEnded", "turnResult", "rcCommand"]) assert.strictEqual(typeof cm[k], "function", k);
const theirs = [{ x: 1 }];
assert.strictEqual(cm.agents(theirs, {}), theirs);
assert.strictEqual(cm.appendSystemPrompt("p", {}), "p");
assert.deepStrictEqual(cm.spawnEnv({ A: "1" }, {}), { A: "1" });
(async () => {
  assert.deepStrictEqual(await cm.cliEnv({}, "s1", true), {});
  // the bridged IPC answers through api.handle, and the config reader sees a config file
  const call = channels["custom-models/call"];
  assert.strictEqual(typeof call, "function");
  assert.strictEqual((await call({}, "cdb-cm:pref-read")).enabled, false);
  fs.writeFileSync(path.join(tmp, "claude-desktop-extra.jsonc"), '// comment\n{ "customModels": { "providers": [ { "id": "ds", "baseUrl": "https://api.example.com/anthropic", "apiKey": "sk-test-12345678", "models": [ { "id": "ds-chat" } ] } ] } }\n');
  const st = await call({}, "cdb-cm:pref-read");
  assert.strictEqual(st.configured, true);
  assert.strictEqual(st.enabled, true, "extension on = feature on");
  assert.strictEqual(st.models, 1);
  const cfg = await call({}, "cdb-cm:config-read");
  assert(!JSON.stringify(cfg).includes("sk-test-12345678"), "the key never leaves main");
  assert.strictEqual(cfg.providers[0].models[0].id, "ds-chat");
  assert.throws(() => call({}, "nope"), /no such channel/);
  cm.stopGateway();
  console.log("models tests passed");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
