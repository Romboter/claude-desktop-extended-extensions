"use strict";
// Run: node tests/jira-tracker.test.js   (no framework; throws on failure)
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const Module = require("module");
const ext = path.join(__dirname, "..", "extensions", "jira-tracker");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "jira-tracker-upstream.json"), "utf8"));
assert.strictEqual(sample.version, "19.39161.4");

// --- manifest
assert.strictEqual(manifest.version, "0.1.4");
assert(manifest.author && manifest.tags.length);
assert(/^## 0\.1\.0$/m.test(fs.readFileSync(path.join(ext, "CHANGELOG.md"), "utf8")));
for (const f of [manifest.main, manifest.page, manifest.css]) assert(fs.existsSync(path.join(ext, f)), f);
assert(!/token|secret/i.test(JSON.stringify(manifest.options)), "no credentials in options");

// --- patches: each find matches exactly `count` times in its captured upstream snippet and not in the others
const [B, C, D] = manifest.patches;
const rx = (p) => new RegExp(p.find, "g");
const snippets = [sample.sessions, sample.attach, sample.navigation];
[B, C, D].forEach((p, i) => {
  snippets.forEach((s, j) => assert.strictEqual((s.match(rx(p)) || []).length, i === j ? p.count : 0, "patch " + i + " on snippet " + j));
  assert.strictEqual(p.target, "index.chunk-*.js");
});
const b2 = sample.sessions.replace(rx(B), B.replace);
const c2 = sample.attach.replace(rx(C), C.replace);
const d2 = sample.navigation.replace(rx(D), D.replace);
assert(b2.includes("globalThis.__cdxJiraSessions=FZ;async function FZ(){"), b2);
assert(c2.includes("function KRn(e){return GRn.add(e),()=>{GRn.delete(e)}}globalThis.__cdxJiraOnNativeViewAttached=KRn;function qRn"), c2);
assert(d2.startsWith("Wu=globalThis.__cdxJiraNavigation=So(Uu,"), d2);
// the spliced text still parses and publishes the right handles
const gl = {};
new Function("globalThis", "const OVs={peek(){}},kVs=()=>{},bVs=()=>{},TVs=0,EVs=0;" + b2.slice(b2.indexOf("globalThis"), b2.length) + ";")(gl);
assert.strictEqual(typeof gl.__cdxJiraSessions, "function");
new Function("globalThis", "const R={warn(){}};" + c2 + ";")(gl);
assert.strictEqual(typeof gl.__cdxJiraOnNativeViewAttached, "function");
const nav = {};
new Function("globalThis", "So=()=>nav,Uu=0,Qu=0,z=0,V=()=>0,B=0;var nav={dispatch:1},Wu;" + "Wu=" + d2.slice(3) + ";")(gl);
assert.strictEqual(gl.__cdxJiraNavigation && gl.__cdxJiraNavigation.dispatch, 1);

// the real chunks, when the scratch copy exists: still exactly one match each
const real = (process.env.CDX_SAMPLES || "samples") + "/cw-sample";
if (fs.existsSync(real)) {
  const files = fs.readdirSync(real).filter((f) => /^index\.chunk-.*\.js$/.test(f)).map((f) => fs.readFileSync(path.join(real, f), "utf8"));
  for (const p of manifest.patches) assert.strictEqual(files.reduce((n, t) => n + (t.match(rx(p)) || []).length, 0), p.count);
}

// --- every script parses; main.js starts against a stub electron and registers its channels
for (const f of fs.readdirSync(ext).filter((n) => n.endsWith(".js"))) new Function(require("../scripts/bundle").read(path.join(ext, f)).replace(/^"use strict";/, ""));
const handlers = {}, ipc = {};
const wc = { on() {}, isDestroyed: () => false };
const electron = {
  app: { getPath: () => path.join(require("os").tmpdir(), "cdx-jira-test"), on() {}, whenReady: () => new Promise(() => {}) },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => String(b) },
  ipcMain: { removeHandler() {}, handle: (ch, fn) => { ipc[ch] = fn; } },
  webContents: { getAllWebContents: () => [] }, BrowserWindow: { getAllWindows: () => [] },
  session: { fromPartition: () => ({ setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, on() {} }) },
  nativeTheme: { on() {} }, dialog: {}, shell: {}, Notification: { isSupported: () => false },
};
const load = Module._load;
Module._load = function (req, ...a) { return req === "electron" ? electron : load.call(this, req, ...a); };
const logs = [];
require(path.join(ext, "main.js")).start({ dataDir: () => require("os").tmpdir(), options: { template: "" }, log: (...a) => logs.push(a.join(" ")), handle: (c, fn) => { handlers[c] = fn; } });
Module._load = load;
for (const c of ["open", "close", "bounds", "sidebar-read", "sidebar-set", "diag"]) assert.strictEqual(typeof handlers[c], "function", c);
for (const c of ["cdb-jira:state", "cdb-jira:search", "cdb-jira:send", "cdb-jira-pref:read", "cdb-jira-pref:set", "cdb-jira-pref:test"]) assert.strictEqual(typeof ipc[c], "function", c);
(async () => {
  // a page that is not a claude origin is refused; a claude origin passes
  assert.strictEqual((await handlers["sidebar-read"]({ url: "https://evil.example/" })).ok, false);
  assert.strictEqual((await handlers["sidebar-read"]({ url: "https://claude.ai/code" })).ok, true);
  // open needs a main view; with none it is refused rather than throwing
  assert.strictEqual((await handlers.open({ url: "https://claude.ai/code" }, { x: 0, y: 0, width: 10, height: 10 })).ok, false);
  // a call that carries a sender which is not a main view is refused, not guessed at
  assert.strictEqual((await handlers.open({ url: "https://claude.ai/code", sender: wc }, { x: 0, y: 0, width: 10, height: 10 })).ok, false);
  // tracker channels only accept the tracker's own sender
  assert.strictEqual((await ipc["cdb-jira:state"]({ sender: wc })).ok, false);
  // the setup channels also reject a sender that is not the tracker page
  const view = await ipc["cdb-jira-pref:read"]({ sender: wc });
  assert.strictEqual(view.ok, false);
  console.log("jira-tracker: ok");
})().catch((e) => { console.error(e); process.exit(1); });

{
  const fs = require("fs"), path = require("path"), d = path.join(__dirname, "..", "extensions", "jira-tracker");
  const read = (f) => fs.readFileSync(path.join(d, f), "utf8"), pre = read("preload-tracker.js");
  const missing = [...new Set([...read("tracker.js").matchAll(/\bapi\.(\w+)/g)].map((m) => m[1]))].filter((n) => !new RegExp("^  " + n + ":", "m").test(pre));
  require("assert").deepStrictEqual(missing, [], "tracker.js calls missing from the preload");
  console.log("preload covers the page's calls");
}
