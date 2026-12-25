#!/usr/bin/env node
// files-activity main half: stubs electron, makes a session folder with a nested git repo (one modified,
// one untracked file), lets the poll run and checks what reaches the page's setGit(). Needs git and Windows.
// Usage: node tests/files-activity-main.test.mjs
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Module from "node:module";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (process.platform !== "win32") { console.log("skip: Windows only"); process.exit(0); }
const handlers = {};
const stub = { app: { on: (ev, f) => { handlers[ev] = f; } } };
const load = Module._load;
Module._load = function (req, ...r) { return req === "electron" ? stub : load.call(this, req, ...r); };
const require = createRequire(import.meta.url);
const ext = require(join(ROOT, "extensions/files-activity/main.js"));
const logs = [];
ext.start({ log: (...a) => logs.push(a.join(" ")) });

const cwd = realpathSync(mkdtempSync(join(tmpdir(), "cdx-fa-")));
const repo = join(cwd, "app");
mkdirSync(repo);
const git = (...a) => execFileSync("git", ["-C", repo, "-c", "user.email=t@t", "-c", "user.name=t", ...a], { stdio: "ignore" });
git("init", "-q");
writeFileSync(join(repo, "a.md"), "1");
git("add", "."); git("commit", "-qm", "init");
writeFileSync(join(repo, "a.md"), "2");
writeFileSync(join(repo, "new.txt"), "x");

const calls = [], dom = {};
const wc = {
  getURL: () => "https://claude.ai/code",
  isDestroyed: () => false,
  on: (ev, f) => { dom[ev] = f; },
  once: () => {},
  executeJavaScript: async (src) => {
    calls.push(src);
    if (src.includes(".wanted")) return { cwd, dirs: [cwd, repo], focused: true };
    return undefined;
  },
};
let fail = 0;
const ok = (c, n) => { console.log((c ? "  ok   " : "  FAIL ") + n); if (!c) fail++; };
handlers["web-contents-created"]({}, wc);
dom["dom-ready"]();
await new Promise((r) => setTimeout(r, 4500));
const set = calls.filter((c) => c.includes("setGit(JSON.parse("));
ok(set.length >= 1, "setGit was called with a status result");
const json = set.length ? JSON.parse(JSON.parse(/JSON\.parse\((".*")\)\)$/.exec(set[0])[1])) : [];
ok(json.length === 1 && json[0].root === repo, "one nested repo reported, rooted at the repo folder");
ok(json[0] && json[0].files["a.md"] === "M", "modified file is M");
ok(json[0] && json[0].files["new.txt"] === "U", "untracked file is U");
ok(logs.some((l) => l.includes("git marks installed")), "installed log line");
process.exit(fail ? 1 : 0);
