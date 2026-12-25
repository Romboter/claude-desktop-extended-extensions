"use strict";
// Run: node tests/windows-parity.test.js
// The fork's Windows changes (scripts/windows/overlay) must stay in the ports.
const bundled = require("../scripts/bundle").read;
const fs = require("fs"), path = require("path"), assert = require("assert");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", "extensions", f), "utf8");
const grab = (src, name) => {
  const m = new RegExp("^([ \\t]*)function " + name + "\\([^\\n]*?(\\}$|$[\\s\\S]*?^\\1\\}$)", "m").exec(src.replace(/\r/g, ""));
  assert(m, "function " + name + " is missing");
  return m[0];
};
const load = (src, name) => new Function("process", "return (" + grab(src, name) + ")");
const win = { platform: "win32" }, linux = { platform: "linux" };

const absDir = load(read("jira-tracker/store.js"), "absDir");
assert(absDir(win)("C:\\code\\repo") && absDir(win)("D:/x") && !absDir(win)("repo"), "jira: Windows folders");
assert(absDir(linux)("/home/x") && !absDir(linux)("C:\\x"), "jira: Linux folders");

const quick = bundled(path.join(__dirname, "..", "extensions", "files-quick-open", "page.js"));
const joinRel = load(quick, "joinRel")(win), underRoot = load(quick, "underRoot")(win);
assert.strictEqual(joinRel("C:\\r\\", "a/b.js"), "C:\\r\\a\\b.js");
assert.strictEqual(joinRel("/r/", "a/b.js"), "/r/a/b.js");
assert(underRoot("c:\\R\\a.js", "C:\\r\\") && !underRoot("C:\\other\\a.js", "C:\\r\\"), "quick open: root check");

const diff = read("diff-views/main.js");
assert(/bin = win \? gitBin\(\) : gitCmd\(\)/.test(diff) && diff.includes('"core.hooksPath=/dev/null"'), "diff-views: safe git on Windows");

console.log("windows-parity.test ok");
