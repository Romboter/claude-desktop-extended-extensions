"use strict";
// Run: node tests/code-session-instructions.test.js   (no framework; throws on failure)
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ext = path.join(__dirname, "..", "extensions", "code-session-instructions");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const { site } = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "code-session-instructions-upstream.json"), "utf8"));
const main = require(path.join(ext, "main.js"));

// --- patch: find matches exactly `count` times in the captured upstream (19.39161.4), as the loader counts and splices
const [P] = manifest.patches;
const rx = new RegExp(P.find, "g");
assert.strictEqual((site.match(rx) || []).length, P.count);
const out = site.replace(new RegExp(P.find, "g"), P.replace);
assert(out.includes('snapshot:at},globalThis.__cdxCsi?.(Z),Pr.yt('), out);
assert.strictEqual(out.replace(",globalThis.__cdxCsi?.(Z)", ""), site, "the patch only adds the call");
// the spliced statement still parses: from the assignment to its `;`
const i = out.indexOf("Z.systemPrompt="), stmt = out.slice(i, out.indexOf(";", i) + 1);
new Function("ee,Rs,at,Z,Pr,Xr,t,i,B,X,A,eL,Die,x,wo,Mo,vo", stmt);
// the real chunk, when the scratch copy exists: still exactly one match
const real = (process.env.CDX_SAMPLES || "samples") + "/cdx-ci-sample/index.chunk-f4900zld.js";
if (fs.existsSync(real)) assert.strictEqual((fs.readFileSync(real, "utf8").match(rx) || []).length, P.count);

// --- append: same shapes as upstream's organization append
const run = (sp, text = "T") => { const o = { systemPrompt: sp }; if (sp === undefined) delete o.systemPrompt; main.append(o, text); return JSON.parse(JSON.stringify(o.systemPrompt)); };
assert.deepStrictEqual(run({ type: "preset", preset: "claude_code", append: "APP", snapshot: true }), { type: "preset", preset: "claude_code", append: "APP\n\nT", snapshot: false });
assert.deepStrictEqual(run({ type: "preset", preset: "claude_code", snapshot: true }).append, "T");
assert.deepStrictEqual(run({ type: "custom", prompt: "P", snapshot: false }).prompt, ["P", "T"]);
assert.deepStrictEqual(run({ type: "custom", prompt: ["P", "Q"] }).prompt, ["P", "Q", "T"]);
assert.deepStrictEqual(run("S").prompt, ["S", "T"]);
assert.deepStrictEqual(run(undefined), { type: "preset", preset: "claude_code", append: "T", snapshot: false });

assert.strictEqual(manifest.settings.find((s) => s.key === "text").type, "textarea");

// --- pick: trim, \n, limits
assert.deepStrictEqual(main.pick({ text: "  a\\nb  " }), { text: "a\nb" });
assert.deepStrictEqual(main.pick({ text: "a\nb" }), { text: "a\nb" }, "real newlines pass through");
assert.strictEqual(main.pick({ text: "" }).text, "");
assert.strictEqual(main.pick({}).why, "");
assert.match(main.pick({ text: 5 }).why, /string/);
assert.match(main.pick({ text: "z".repeat(1001), maxChars: 1000 }).why, /longer than 1000/);
assert.strictEqual(main.pick({ text: "z".repeat(1000), maxChars: 1000 }).text.length, 1000);
assert.match(main.pick({ text: "z".repeat(50001), maxChars: 5 }).why, /50000/, "bad limit falls back to 50000");

// --- start: reads cdx.json per call, falls back to start options; no text leaves options untouched
const os = require("os");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "csi-"));
const Module = require("module"), orig = Module._load;
Module._load = function (r, ...a) { return r === "electron" ? { app: { getPath: () => dir } } : orig.call(this, r, ...a); };
const logs = [];
main.start({ name: "code-session-instructions", options: { text: "", maxChars: 50000 }, log: (l) => logs.push(l) });
const call = () => { const o = { systemPrompt: { type: "preset", preset: "claude_code", append: "APP", snapshot: true } }; globalThis.__cdxCsi(o); return o.systemPrompt; };
assert.strictEqual(call().snapshot, true, "no text: untouched");
fs.writeFileSync(path.join(dir, "cdx.json"), JSON.stringify({ "code-session-instructions": { text: "Hi" } }));
assert.strictEqual(call().append, "APP\n\nHi", "saved change applies to the next session");
fs.writeFileSync(path.join(dir, "cdx.json"), "{bad");
assert.strictEqual(call().snapshot, true, "unreadable cdx.json: start options");
globalThis.__cdxCsi(null); globalThis.__cdxCsi("x");
Module._load = orig;
fs.rmSync(dir, { recursive: true });
console.log("ok");
