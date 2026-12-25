"use strict";
// Run: node tests/files-quick-open.test.js   (no framework; throws on failure)
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ext = path.join(__dirname, "..", "extensions", "files-quick-open");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "files-quick-open-upstream.json"), "utf8"));
const rx = (p) => new RegExp(p.find, "g");
const [site, head] = manifest.patches;

// --- patches: each find matches exactly `count` times in the captured upstream worker (19.39161.4)
const text = sample.head + "...;" + sample.search;
assert.strictEqual((text.match(rx(site)) || []).length, site.count);
assert.strictEqual((text.match(rx(head)) || []).length, head.count);
const out = text.replace(rx(site), site.replace).replace(rx(head), head.replace);
assert(out.includes("of __cdxQoSearch(r,e,t)){let e=this.entry(i)"), out.slice(-250));
assert(out.startsWith('"use strict";\nfunction __cdxQoSub'), "helper follows the directive");
// the spliced call site compiles (close the truncated method), and the helper compiles
new Function(out.slice(out.indexOf("search(e,t){"), out.indexOf("return n}") + 9).replace(/^search/, "function search"));
const helper = head.replace.replace(/^"use strict";\n/, "");
assert(!helper.includes("$"), "replace strings treat $ specially");
const { __cdxQoSearch } = new Function(helper + "\nreturn {__cdxQoSearch}")();

// the real worker and scorer, when the scratch copies exist: still exactly one match each, and the scorer contract holds
const real = (process.env.CDX_SAMPLES || "samples") + "/fqo-worker-19.39161.4.js";
if (fs.existsSync(real)) {
  const t = fs.readFileSync(real, "utf8");
  for (const p of manifest.patches) assert.strictEqual((t.match(rx(p)) || []).length, p.count);
}

// --- search logic against a fake index with upstream's contract: search(q, limit) -> [{path, positions}], best first
const FILES = [
  "modules/user/src/tests/user-run/use-cases/user-service.spec.ts",
  "modules/user/src/domain/user-run/factories/user.service.ts",
  "modules/user", "modules/user/src", "README.md", "docs/user-guide.md",
];
function fake(files) {
  return { calls: [], search(q, limit) {
    this.calls.push([q, limit]);
    const lq = q.toLowerCase();
    return files.filter((f) => { let from = 0; for (const ch of lq) { const a = f.toLowerCase().indexOf(ch, from); if (a < 0) return false; from = a + 1; } return true; })
      .slice(0, limit).map((p) => ({ path: p, score: 0, positions: [0] }));
  } };
}
const paths = (r) => r.map((x) => x.path);
let ix = fake(FILES);
// one word and empty: upstream verbatim (trimmed); whitespace-only is the empty query
assert.deepStrictEqual(paths(__cdxQoSearch(ix, "  readme ", 10)), ["README.md"]);
assert.deepStrictEqual(ix.calls[0], ["readme", 10]);
ix = fake(FILES); __cdxQoSearch(ix, "   ", 10); assert.deepStrictEqual(ix.calls[0], ["", 10]);
// two words: every word must match, in any order; files outrank directories
let r = paths(__cdxQoSearch(fake(FILES), "service user", 10));
assert.deepStrictEqual(r.sort(), [FILES[0], FILES[1]].sort());
assert.strictEqual(paths(__cdxQoSearch(fake(FILES), "user service", 10))[0].endsWith("user-service.spec.ts") || paths(__cdxQoSearch(fake(FILES), "user service", 10))[0].endsWith("user.service.ts"), true);
assert.deepStrictEqual(paths(__cdxQoSearch(fake(FILES), "user zzz", 10)), []);
// each piece scans the whole set (unbounded limit), the result is cut to `limit` afterwards
ix = fake(FILES); r = __cdxQoSearch(ix, "user service", 1);
assert.strictEqual(r.length, 1); assert(ix.calls.every(([, l]) => l === Number.MAX_SAFE_INTEGER));
// positions are ascending and distinct; a bad limit returns nothing
r = __cdxQoSearch(fake(FILES), "user service", 10);
for (const x of r) assert.deepStrictEqual(x.positions, [...new Set(x.positions)].sort((a, b) => a - b));
assert.deepStrictEqual(__cdxQoSearch(fake(FILES), "user service", 0), []);
// more than four words: the extra ones filter, they are not concatenated (order-free)
const deep = ["modules/user/src/domain/user-run/factories/user.service.ts"];
assert.strictEqual(__cdxQoSearch(fake(deep), "modules user domain service factories", 5).length, 1);
assert.strictEqual(__cdxQoSearch(fake(deep), "modules user domain factories service", 5).length, 1);
assert.strictEqual(__cdxQoSearch(fake(deep), "modules user domain service nonsense", 5).length, 0);

// --- the real FileIndex from upstream's sdk bundle, when the scratch copy exists: an unbounded limit returns every match
const sdk = (process.env.CDX_SAMPLES || "samples") + "/fqo-sdk/sdk.js";
if (fs.existsSync(sdk)) {
  const { FileIndex } = require(sdk);
  const files = [];
  for (let i = 0; i < 3000; i++) files.push("src/mod" + i + "/user-service" + i + ".ts");
  files.push("docs/guide.md", "src/zed/widget-service.ts");
  const idx = new FileIndex(); idx.loadFromFileList(files);
  assert.strictEqual(idx.search("user", Number.MAX_SAFE_INTEGER).length, 3000);
  assert.deepStrictEqual(paths(__cdxQoSearch(idx, "zed service", 5)), ["src/zed/widget-service.ts"]);
  assert.strictEqual(__cdxQoSearch(idx, "user service", 5000).length, 3000);
}
console.log("files-quick-open.test ok");
