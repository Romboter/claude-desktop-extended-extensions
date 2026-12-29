const assert = require("assert");
const { parseLog } = require("../scripts/boot-check");
const { plan } = require("../scripts/report-issues");

const ready = (s) => `T ready; extensions: ${JSON.stringify(s)}\n`;
const ran = "T settings-panel page ran: object claude.ai\n";

// boot log -> problems per extension
let r = parseLog(ready({ a: { state: "ok" }, b: { state: "failed", error: "patch 0: found 0 matches" }, c: { state: "incompatible", error: "does not run on this operating system" } }) + ran +
  "T a page failed: TypeError: x\nT d skipped in index.js: match count changed\n", ["a", "b", "c", "d", "e"]);
assert.deepStrictEqual(Object.keys(r.problems).sort(), ["a", "b", "d", "e"]);
assert.deepStrictEqual(r.general, []);
r = parseLog("T started\n", ["a"]);
assert.deepStrictEqual(r.problems, {}, "an app that never started blames no extension");
assert.ok(r.general.length);

// results -> issue actions
const all = (problems = {}, general = []) => ["win32", "linux"].flatMap((platform) => ["patches", "boot"].map((check) => ({ platform, check, problems: {}, general: [] })))
  .map((x, i) => (i ? x : { ...x, problems, general }));
const open = (name, number, text = "") => ({ number, title: "Broken by upstream: " + name, body: text, comments: [] });
const kinds = (a) => a.map((x) => [x.kind, x.number || x.title]);

assert.deepStrictEqual(kinds(plan(all({ a: ["no match"] }), [], "v2")), [["create", "Broken by upstream: a"], ["record", "Tested v2"]]);
assert.deepStrictEqual(kinds(plan(all({ a: ["no match"] }), [open("a", 7, "<!-- v1 -->")], "v2")), [["comment", 7], ["record", "Tested v2"]]);
assert.deepStrictEqual(kinds(plan(all({ a: ["no match"] }), [open("a", 7, "<!-- v2 -->")], "v2")), [["record", "Tested v2"]], "same versions: no second comment");
assert.deepStrictEqual(kinds(plan(all(), [open("a", 7)], "v2")), [["close", 7], ["record", "Tested v2"]]);
assert.deepStrictEqual(kinds(plan(all().slice(1), [open("a", 7)], "v2")), [], "a missing result closes nothing and is retried");
assert.deepStrictEqual(kinds(plan(all({}, ["the app did not start"]), [open("a", 7)], "v2")), [["create", "Broken by upstream: whole app"], ["record", "Tested v2"]]);
assert.deepStrictEqual(kinds(plan(all(), [open("a", 7)], "v2", "", ["Tested v2"])), [["close", 7]], "a rerun records nothing twice");
console.log("ok upstream");
