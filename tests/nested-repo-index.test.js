"use strict";
// Run: node tests/nested-repo-index.test.js   (no framework; throws on failure)
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");
const ext = path.join(__dirname, "..", "extensions", "nested-repo-index");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "nested-repo-index-upstream.json"), "utf8"));
const worker = fs.readFileSync(path.join(ext, "worker.js"), "utf8");
const rx = (p) => new RegExp(p.find, "g");
const [H, S] = manifest.patches;

assert.strictEqual(manifest.patches.length, 2);
assert.strictEqual(H.replace, "$&\n/*__CDX_NRI__*/\n" + worker, "manifest helper equals worker.js");
assert(!worker.includes("$"), "helper must not contain $ (replace-string syntax)");
// each find matches exactly `count` times in the captured upstream (app 19.39161.4)
assert.strictEqual((sample.head.match(rx(H)) || []).length, H.count);
assert.strictEqual((sample.stage.match(rx(S)) || []).length, S.count);
const head2 = sample.head.replace(rx(H), H.replace);
const stage2 = sample.stage.replace(rx(S), S.replace);
assert(stage2.includes("async stageGitListing(e,t,n,r,i,a=[],o=!1,s=null){t=await __cdxNriExpand(e,t,r);let c=await Oo(t,r,i,o)"), stage2);
assert(head2.startsWith('"use strict";\n/*__CDX_NRI__*/'));
// the spliced text parses
new Function(worker + "\nreturn __cdxNriExpand;");
new Function(stage2.slice(0, stage2.indexOf("async loadForList")) + "}");
// the real worker, when a scratch copy exists: still exactly one match each, and the whole file parses
const real = (process.env.CDX_SAMPLES || "samples") + "/cde-pc/pristine/.vite/build/file-index-worker/fileIndexWorker.js";
if (fs.existsSync(real)) {
  const t = fs.readFileSync(real, "utf8");
  for (const p of manifest.patches) assert.strictEqual((t.match(rx(p)) || []).length, p.count);
  const out = t.replace(rx(H), H.replace).replace(rx(S), S.replace);
  new Function("require", "exports", "module", out);
}

// behaviour of the helper against a throwaway git root with ignored nested clones
const git = (cwd, ...a) => cp.execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, stdio: "pipe" });
const root = fs.mkdtempSync(path.join(os.tmpdir(), "nri-"));
try {
  git(root, "init", "-q");
  fs.writeFileSync(path.join(root, ".gitignore"), "repos/\nscratch/\nnode_modules/\n");
  for (const r of ["repos/a", "repos/b", "scratch/c", "node_modules/d"]) { fs.mkdirSync(path.join(root, r), { recursive: true }); git(path.join(root, r), "init", "-q"); }
  fs.mkdirSync(path.join(root, "repos", "plain"), { recursive: true });
  fs.mkdirSync(path.join(root, "repos", "wt"), { recursive: true });
  fs.writeFileSync(path.join(root, "repos", "wt", ".git"), "gitdir: x"); // linked worktree: skipped
  const expand = new Function("require", "process", worker + "\nreturn __cdxNriExpand;");
  const run = async (skipEnv, repos) => {
    const proc = { env: Object.assign({}, process.env), };
    if (skipEnv === undefined) delete proc.env.CDX_NRI_SKIP; else proc.env.CDX_NRI_SKIP = skipEnv;
    const tmp = path.join(os.tmpdir(), "cdx-nri-skip.txt"); fs.rmSync(tmp, { force: true });
    return (await expand(require, proc)(root, repos, "git")).map((r) => r.prefix).sort();
  };
  (async () => {
    const base = [{ prefix: "", dir: root }];
    assert.deepStrictEqual(await run(undefined, base), ["", "repos/a", "repos/b"], "default skips scratch, node_modules, worktrees");
    assert.deepStrictEqual(await run("", base), ["", "repos/a", "repos/b", "scratch/c"], "empty skip list skips nothing extra");
    assert.deepStrictEqual(await run("b", base), ["", "repos/a", "scratch/c"], "custom skip replaces the default list");
    const sub = [{ prefix: "x", dir: root }];
    assert.strictEqual(await expand(require, process)(root, sub, "git"), sub, "no root entry: untouched");
    assert.strictEqual(await expand(require, process)(root, "bad", "git"), "bad", "bad input returned unchanged");
    console.log("nested-repo-index tests passed");
  })().catch((e) => { console.error(e); process.exit(1); }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
} catch (e) { fs.rmSync(root, { recursive: true, force: true }); throw e; }
