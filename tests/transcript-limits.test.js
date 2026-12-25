"use strict";
// node --test tests/transcript-limits.test.js Applies each manifest patch the way loader/source.js does (global regex, String.replace) to
// excerpts captured from pristine upstream 19.39.161.1 (tests/fixtures/transcript-limits), and, when a full pristine
// build is on disk (CDX_UPSTREAM_BUILD or samples/cde-pc/pristine/.vite/build), to the whole bundle.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const os = require("os");
const { execFileSync } = require("child_process");
// `node --check` on the file; false when it does not parse. Some upstream chunks use syntax this node cannot parse
// even unpatched, so a patched file is only required to parse when its original does.
const parsesFile = (name, src) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cdx-tl-"));
  try { fs.writeFileSync(path.join(d, path.basename(name)), src); execFileSync(process.execPath, ["--check", path.join(d, path.basename(name))], { stdio: "ignore" }); return true; }
  catch { return false; } finally { fs.rmSync(d, { recursive: true }); }
};

const ext = path.join(__dirname, "..", "extensions", "transcript-limits");
const m = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const fx = (f) => fs.readFileSync(path.join(__dirname, "fixtures", "transcript-limits", f), "utf8");
const rx = (p) => new RegExp(p.find, "g");
const parses = (code) => new vm.Script("(" + code + ")");

// which fixture(s) each patch must hit, in manifest order
const sites = [["ctor-session.js", "ctor-reader.js"], ["read-ctor.js"], ["read-predict.js"], ["read-search.js"], ["worker-limits.js"]];

test("manifest", () => {
  assert.strictEqual(m.version, "0.1.0");
  assert.strictEqual(m.patches.length, sites.length);
});

m.patches.forEach((p, i) => {
  test("patch " + i + " matches exactly " + p.count + " time(s) and still parses", () => {
    let total = 0;
    for (const f of sites[i]) {
      const src = fx(f);
      const hits = src.match(rx(p)) || [];
      assert.strictEqual(hits.length, 1, f + ": one match");
      total += hits.length;
      const out = src.replace(rx(p), p.replace);
      const frag = hits[0].replace(rx(p), p.replace); // the rewritten match alone
      if (p.replace === "$&") assert.strictEqual(out, src);
      else if (i === 0) {
        assert.ok(out.includes("loadLimits:globalThis.__cdxTranscriptLimits?.(),"));
        parses(frag + "e=>{}})");
      } else parses(frag); // worker: the wrapped literal is a complete expression
    }
    assert.strictEqual(total, p.count);
  });
});

test("ctor patch keeps leading properties after loadLimits", () => {
  const out = fx("ctor-session.js").replace(rx(m.patches[0]), m.patches[0].replace);
  assert.match(out, /new Li\.M\(\{loadLimits:globalThis\.__cdxTranscriptLimits\?\.\(\),hidesRewoundRows:t\.htt,.*,\.\.\.t\.Knt,isCopied:ut\.r,.*onTranscriptTruncatedChanged:/);
});

test("worker wrap: stock object when env unset or malformed, ours when four positive numbers", () => {
  const frag = fx("worker-limits.js").match(rx(m.patches[4]))[0].replace(rx(m.patches[4]), m.patches[4].replace);
  const run = (env) => {
    const ctx = { process: { env }, VI: 1, ice: 2, HI: 3, oce: 4, WI: 5, lce: 6, uce: 7, uT: 8, dce: 9 };
    return vm.runInNewContext("(" + frag + ")", ctx);
  };
  assert.strictEqual(run({}).mainBytes, 1);
  assert.strictEqual(run({ CDX_TRANSCRIPT_LIMITS: "1,2,3" }).mainBytes, 1);
  assert.strictEqual(run({ CDX_TRANSCRIPT_LIMITS: "1,2,3,-4" }).mainBytes, 1);
  const o = run({ CDX_TRANSCRIPT_LIMITS: "10,20,30,40" });
  assert.deepStrictEqual([o.mainBytes, o.subagentBytes, o.cachedEntryBytes, o.cachedTotalBytes, o.historyWindowBytes], [10, 20, 30, 40, 5]);
});

test("main: derived cache sizes", () => {
  const { derive } = require(path.join(ext, "main.js"));
  const MIB = 1048576;
  const d = derive(256, 192, null);
  assert.deepStrictEqual([d.mainBytes / MIB, d.subagentBytes / MIB, d.cachedEntryBytes / MIB, d.cachedTotalBytes / MIB], [256, 192, 560, 1120]);
  assert.strictEqual(derive(256, 192, 1024 * MIB).cachedTotalBytes / MIB, 560); // small heap: total shrinks, never below one session
});

const full = process.env.CDX_UPSTREAM_BUILD || (process.env.CDX_SAMPLES || "samples") + "/cde-pc/pristine/.vite/build";
test("full pristine bundle: counts and parse", { skip: !fs.existsSync(path.join(full, "heavy-work-worker")) && "no full upstream build on disk" }, () => {
  const files = fs.readdirSync(full).filter((f) => /^index\.chunk-.*\.js$/.test(f));
  m.patches.forEach((p) => {
    const names = p.target.includes("*") ? files : [p.target];
    let total = 0;
    for (const f of names) {
      const src = fs.readFileSync(path.join(full, f), "utf8");
      const c = (src.match(rx(p)) || []).length;
      total += c;
      if (c && p.replace !== "$&" && parsesFile(f, src)) assert.ok(parsesFile(f, src.replace(rx(p), p.replace)), f + " no longer parses");
    }
    assert.strictEqual(total, p.count, p.target + " " + p.find.slice(0, 40));
  });
});
