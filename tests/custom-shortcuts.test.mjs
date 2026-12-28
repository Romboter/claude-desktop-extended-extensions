// custom-shortcuts: accelerator parsing, key matching and option handling (node), then the
// page half against a small DOM fixture in headless Chrome (skipped when Chrome is missing).
// Usage: node tests/custom-shortcuts.test.mjs [--chromium PATH]
import bundleTools from "../scripts/bundle.js";
const bundled = bundleTools.read;
import assert from "node:assert";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(ROOT, "extensions/custom-shortcuts");
const m = createRequire(import.meta.url)(join(EXT, "main.js"));

// --- manifest ---
const man = JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8"));
assert(man.main && !man.live && man.patches.length === 2, "main-process extension: not live, two patches");
assert(/^## 0\.1\.0/m.test(readFileSync(join(EXT, "CHANGELOG.md"), "utf8")));
for (const id of ["voiceMode", "newVoiceChat", "readAloud", "sendNow"]) {
  assert(man.settings.some((s) => s.key === id), id);
  assert(man.settings.some((s) => s.key === id + "Scope" && s.choices.some((c) => c.value === "global")), id + "Scope");
}

// --- parseAccelerator ---
const P = m._parseAccelerator;
assert.strictEqual(P("ctrl+alt+v").canonical, "Ctrl+Alt+V");
assert.strictEqual(P("CmdOrCtrl+Shift+f5").canonical, "Ctrl+Shift+F5");
assert.strictEqual(P("ctrl+alt+v").electron, "Control+Alt+V");
assert.strictEqual(P("Ctrl++").key, "Plus");
assert(P("").empty && P("   ").ok);
assert(P("F9").ok, "bare function key is allowed");
assert(!P("V").ok && !P("Shift+V").ok, "needs a primary modifier");
assert(!P("Ctrl+C").ok && !P("Alt+F4").ok, "reserved chords refused");
assert(!P("Ctrl+Escape").ok && !P("Ctrl+AltGr+V").ok && !P("Ctrl+A+B").ok && !P("Ctrl+Foo").ok);
assert(!P("Ctrl+" + "x".repeat(80)).ok);

// --- matchesInput ---
const M = m._matchesInput;
const down = (o) => Object.assign({ type: "keyDown", control: false, alt: false, shift: false, meta: false, key: "", code: "" }, o);
const cav = P("Ctrl+Alt+V");
assert(M(cav, down({ control: true, alt: true, key: "v", code: "KeyV" })));
assert(M(cav, down({ control: true, alt: true, key: "V", code: "KeyV" })));
assert(!M(cav, down({ control: true, key: "v", code: "KeyV" })), "alt missing");
assert(!M(cav, down({ control: true, alt: true, shift: true, key: "v" })), "extra shift");
assert(!M(cav, down({ type: "keyUp", control: true, alt: true, key: "v" })));
assert(!M(cav, down({ control: true, alt: true, key: "v", isAutoRepeat: true })));
assert(!M(cav, down({ control: true, alt: true, key: "v", isComposing: true })));
assert(M(P("Ctrl+Alt+Z"), down({ control: true, alt: true, key: "z", code: "KeyY" })), "QWERTZ: produced character wins");
assert(M(cav, down({ control: true, alt: true, key: "м", code: "KeyV" })), "non-Latin layout falls back to keycode");
assert(M(P("F9"), down({ key: "F9", code: "F9" })));
assert(M(P("Ctrl+1"), down({ control: true, key: "!", code: "Digit1" })));
assert(M(P("Alt+Return"), down({ alt: true, key: "Enter", code: "Enter" })));
assert(M(P("Super+K"), down({ meta: true, key: "k", code: "KeyK" })));

// --- readBindings ---
const warns = [];
const b = m._readBindings({ voiceMode: "Ctrl+Alt+V", voiceModeScope: "global", newVoiceChat: "ctrl+alt+v", readAloud: "Ctrl+C", sendNow: "Alt+Return" }, (w) => warns.push(w));
assert.deepStrictEqual(Object.keys(b), ["voiceMode", "sendNow"]);
assert.strictEqual(b.voiceMode.scope, "global");
assert.strictEqual(b.sendNow.scope, "app");
assert.strictEqual(warns.length, 2, warns.join(" | "));
assert.deepStrictEqual(m._readBindings({}, () => {}), {});
// Stop Computer Use is always a global key; a second launch can run any action by name
assert.equal(m._readBindings({ stopComputerUse: "Ctrl+Alt+J" }, () => {}).stopComputerUse.scope, "global");
assert.equal(m._cliAction(["claude", "--trigger-shortcut", "stop-computer-use"]), "stopComputerUse");
assert.equal(m._cliAction(["claude", "--trigger-shortcut=send-now"]), "sendNow");
assert.equal(m._cliAction(["claude", "--trigger-shortcut", "nope"]), null);
assert.equal(m._cliAction(["claude"]), null);
// Cancel Quick write: an idle controller is left alone, a held key is strayed
const qw = (kind, hold) => ({ state: { kind }, hold, calls: [], cancelQuietly() { this.calls.push("cancel"); }, unlatch() { this.calls.push("unlatch"); }, nativeEvent() { this.calls.push("stray"); } });
let q = qw("idle", { from: 0, until: null });
assert.equal(m._cancelQuickWrite(q), ""); assert.deepEqual(q.calls, []);
q = qw("listening", { from: 1, until: null });
assert.equal(m._cancelQuickWrite(q), "listening"); assert.deepEqual(q.calls, ["cancel", "stray"]);
q = qw("idle", { from: 1, until: null, latched: true });
assert.equal(m._cancelQuickWrite(q), "starting"); assert.deepEqual(q.calls, ["unlatch"]);
const [quick, stop] = JSON.parse((await import("node:fs")).readFileSync(new URL("../extensions/custom-shortcuts/manifest.json", import.meta.url), "utf8")).patches;
assert.equal('class{constructor(e,t){this.native=e,this.platform=t,this.config={enabled:!1,holdTalk:"off"}'.replace(new RegExp(quick.find), quick.replace),
  'class{constructor(e,t){globalThis.__cdxQuickWrite=this;this.native=e,this.platform=t,this.config={enabled:!1,holdTalk:"off"}');
assert.equal('function R(){D&&z(D,"[cu-esc] escape pressed")}'.replace(new RegExp(stop.find), stop.replace),
  'function R(){D&&z(D,"[cu-esc] escape pressed")}globalThis.__cdxCuStopAll=(e)=>D?z(D,e):[];');
console.log("custom-shortcuts node tests ok");

// --- page half in headless Chrome ---
const argv = process.argv.slice(2);
const CHROME = argv.includes("--chromium") ? argv[argv.indexOf("--chromium") + 1]
  : ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => { try { readFileSync(p); return true; } catch { return false; } });
if (!CHROME) { console.log("no Chrome found: page test skipped"); process.exit(0); }

const html = `<!doctype html><body>
<div data-testid="assistant-message" data-turn-key="t1" data-is-streaming="false"><div data-testid="message-actions"><button data-testid="action-bar-read-aloud" data-state="idle" onclick="window.log.push('read')">Read aloud</button></div></div>
<div id="q"><button data-testid="awaiting-turn-send-now" onclick="window.log.push('send')">Send now</button></div>
<button aria-label="Use voice mode" onclick="window.log.push('voice')">Voice</button>
<script>
window.log = []; window.calls = [];
window.cdx = { invoke: (...a) => { window.calls.push(a); return Promise.resolve({ ok: true }); } };
var __CDX_OPTS = { enabled: true };
</script>
<script>${bundled(join(EXT, "page.js"))}</script>
<script>
(async () => {
  const h = window.__cdxCustomShortcuts, out = {};
  const vis = () => { for (const b of document.querySelectorAll("button")) { b.getBoundingClientRect(); } };
  out.read = (await h.trigger("readAloud", {})).ok;
  out.send = (await h.trigger("sendNow", {})).ok;
  out.voice = (await h.trigger("voiceMode", {})).ok;
  out.unknown = (await h.trigger("nope", {})).reason;
  const inp = document.createElement("input"); inp.setAttribute("data-keyboard-shortcut-input", ""); document.body.appendChild(inp);
  inp.focus(); await new Promise((r) => setTimeout(r, 20));
  out.recording = h.isRecordingShortcut();
  inp.blur(); await new Promise((r) => setTimeout(r, 20));
  out.log = window.log; out.calls = window.calls;
  document.title = "RESULT" + JSON.stringify(out);
})();
</script></body>`;
const dir = mkdtempSync(join(tmpdir(), "cs-test-"));
try {
  const f = join(dir, "t.html");
  writeFileSync(f, html);
  const dom = execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--no-sandbox", "--user-data-dir=" + join(dir, "p"), "--virtual-time-budget=5000", "--dump-dom", "file:///" + f.replace(/\\/g, "/")], { encoding: "utf8", timeout: 60000 });
  const r = JSON.parse(/<title>RESULT(.*?)<\/title>/s.exec(dom)[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
  assert.deepStrictEqual(r.log, ["read", "send", "voice"], JSON.stringify(r));
  assert(r.read && r.send && r.voice);
  assert.strictEqual(r.unknown, "unknown-action");
  assert.strictEqual(r.recording, true);
  assert.deepStrictEqual(r.calls.map((c) => c.slice(0, 3)), [["custom-shortcuts", "recording", true], ["custom-shortcuts", "recording", false]]);
  console.log("custom-shortcuts page tests ok");
} finally { rmSync(dir, { recursive: true, force: true }); }
