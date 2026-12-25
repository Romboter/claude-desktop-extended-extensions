"use strict";
// Run: node tests/diff-views-patches.test.js   (no framework; throws on failure)
// Every manifest patch must match its captured upstream snippet exactly `count` times, the spliced
// text must still compile, and the splices must call the hooks main.js defines with the right shape.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ext = path.join(__dirname, "..", "extensions", "diff-views");
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
const up = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "diff-views-host-upstream.json"), "utf8"));
const rx = (p) => new RegExp(p.find, "g");
const count = (p, t) => (t.match(rx(p)) || []).length;
const [SPAWN, TAG, STDIN] = manifest.patches;
const whole = up.spawn + "\n" + up.stdin;

for (const p of manifest.patches) assert.strictEqual(count(p, whole), p.count, "exactly once: " + p.find);
assert.strictEqual(count(SPAWN, up.stdin) + count(TAG, up.stdin) + count(STDIN, up.spawn), 0, "patches stay in their own snippet");

const spawn2 = up.spawn.replace(rx(SPAWN), SPAWN.replace).replace(rx(TAG), TAG.replace);
const stdin2 = up.stdin.replace(rx(STDIN), STDIN.replace);
assert(spawn2.includes("cwd:(globalThis.__cdxDvSpawn?.(this,f,l,u,d),d),"), spawn2.slice(0, 600));
assert(spawn2.includes("new pe(Object.assign(e=>this.post(e),{__cdxH:this}),"), "post is tagged with its host");
assert(stdin2.includes("(globalThis.__cdxDvStdin?.(this,e),this.post({type:\"stdin\",id:t,data:e}))"), stdin2);
assert(!/\\"/.test(SPAWN.replace + TAG.replace + STDIN.replace), "no stray backslash-quote in a replacement (it once broke the app)");

// the spliced text still parses (the snippets are class members / constructor statements: wrap them)
new Function("class H{" + spawn2 + "}");
new Function("class P{constructor(e,t,n){" + stdin2.replace(/,\s*$/, ";") + "}}");

// the hooks exist in main.js with the argument order the splices use
const main = fs.readFileSync(path.join(ext, "main.js"), "utf8");
assert(/__cdxDvSpawn = function \(host, id, cmd, args, cwd\)/.test(main));
assert(/__cdxDvStdin = function \(cli, chunk\)/.test(main));
console.log("diff-views patches: ok");
