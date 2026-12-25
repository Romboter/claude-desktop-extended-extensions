"use strict";
// Regenerates tests/fixtures/models-upstream.json from an unpacked upstream build.
//   node tests/capture-models.js [<dir holding build/*.js and ion/*.js>]   (default samples/models-sample, or under CDX_SAMPLES)
// Per patch (and ion asset) of custom-models and allow-non-anthropic-models: one window around each match, just
// big enough for the find to still match once, plus the smallest enclosing region that parses, so the test can
// check the spliced result still compiles.
const fs = require("fs");
const path = require("path");
const root = process.argv[2] || (process.env.CDX_SAMPLES || "samples") + "/models-sample";
const exts = ["custom-models", "allow-non-anthropic-models"];
const globRx = (g) => new RegExp("^" + g.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");

let MAXREGION = 12000;
const compiles = (src) => { try { new Function(src); return true; } catch { return false; } };
// statements, a class member (a method), or an expression
const wrappers = [(s) => "return (async function(){" + s + "\n})", (s) => "return (class X{" + s + "\n})", (s) => "return (" + s + "\n)"];
// Walk forward from `from` (string/template aware) and report where bracket depth, counted from `from`, first returns
// to 0 at or after `min`, and where it first goes below 0.
function walk(t, from, min) {
  let depth = 0, zero = -1;
  const stop = Math.min(t.length, from + MAXREGION);
  for (let i = from; i < stop; i++) {
    const c = t[i];
    if (c === '"' || c === "'") { for (i++; i < stop && t[i] !== c; i++) if (t[i] === "\\") i++; continue; }
    if (c === "`") { for (i++; i < stop && t[i] !== "`"; i++) { if (t[i] === "\\") i++; else if (t[i] === "$" && t[i + 1] === "{") { const sub = walk(t, i + 1, 0); if (sub.zero < 0) return { zero, neg: -1 }; i = sub.zero - 1; } } continue; }
    if (c === "{" || c === "(" || c === "[") depth++;
    else if (c === "}" || c === ")" || c === "]") { depth--; if (depth < 0) return { zero, neg: i }; if (depth === 0 && i + 1 >= min && zero < 0) zero = i + 1; }
  }
  return { zero, neg: -1 };
}
function region(t, a, b) { // the smallest [s,e) holding the match [a,b) that compiles in one of the wrappers
  const starts = [a];
  for (let i = a - 1; i >= Math.max(0, a - 4000) && starts.length < 60; i--) if (t[i] === "{") starts.push(i);
  let best = null;
  for (const s of starts) {
    const w = walk(t, s, b);
    const ends = [];
    if (w.zero >= b) ends.push(w.zero);
    if (s === a && w.neg >= b) ends.push(w.neg);
    for (const e of ends) {
      if (e - s > MAXREGION || (best && e - s >= best[1] - best[0])) continue;
      const src = t.slice(s, e);
      if (wrappers.some((x) => compiles(x(src)))) best = [s, e];
    }
  }
  return best;
}

const out = { app: null, entries: {} };
try { out.app = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version; } catch {}
out.app = out.app || "19.39161.4";
for (const ext of exts) {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "extensions", ext, "manifest.json"), "utf8"));
  const jobs = [
    ...(m.patches || []).map((p, i) => ({ key: ext + "#" + i, p, dir: "build", files: fs.readdirSync(path.join(root, "build")).filter((f) => globRx(path.basename(p.target)).test(f)) })),
    ...(m.assets || []).map((p, i) => ({ key: ext + "@" + i, p, dir: "ion", files: fs.readdirSync(path.join(root, "ion")).filter((f) => new RegExp(p.match).test("/assets/v1/" + f)) })),
  ];
  for (const { key, p, dir, files } of jobs) {
    const rx = new RegExp(p.find, "g");
    const wins = [];
    for (const f of files) {
      const t = fs.readFileSync(path.join(root, dir, f), "utf8");
      for (const hit of t.matchAll(rx)) {
        const a = hit.index, b = a + hit[0].length;
        let r = null;
        for (MAXREGION of [12000, 60000]) if ((r = region(t, a, b))) break;
        if (!r) console.log("no parseable region for", key);
        let w = null;
        for (const after of [0, 200, 1000, 3000, 9000, 14000, 31000]) {
          const lo = Math.max(0, Math.min(a - 60, r ? r[0] - 10 : a)), hi = Math.min(t.length, Math.max(b + after + 100, r ? r[1] + 10 : 0));
          const text = t.slice(lo, hi);
          const mm = [...text.matchAll(new RegExp(p.find, "g"))];
          if (mm.length === 1 && mm[0].index === a - lo) { w = { text, at: a - lo, len: hit[0].length }; if (r) w.region = [r[0] - lo, r[1] - lo]; break; }
        }
        if (!w) throw new Error(key + ": no stable window in " + f);
        wins.push(w);
      }
    }
    if (wins.length !== (p.count == null ? 1 : p.count)) throw new Error(key + ": " + wins.length + " matches, want " + p.count);
    out.entries[key] = wins;
    console.log(key, wins.map((w) => w.text.length + (w.region ? "/" + (w.region[1] - w.region[0]) : "/-")).join(" "));
  }
}
fs.writeFileSync(path.join(__dirname, "fixtures", "models-upstream.json"), JSON.stringify(out), { encoding: "utf8" });
