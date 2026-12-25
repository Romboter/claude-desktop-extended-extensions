const fs = require("fs"), path = require("path"), vm = require("vm");
// Usage: node scripts/check-patches.js <extracted app>/.vite/build   (the app's app.asar, extracted)
// Needs the core repo next to this one (or CDX_LOADER=<path to loader/source.js>).
// --strict also fails when a file cannot be syntax-checked (use Node 24 or newer).
const src = require(process.env.CDX_LOADER || path.join(__dirname, "..", "..", "claude-desktop-extended", "loader", "source.js"));
const BUILD = process.argv[2], STRICT = process.argv.includes("--strict"); if (!BUILD) { console.log("usage: node scripts/check-patches.js <.vite/build dir>"); process.exit(2); }
const EXT = path.join(__dirname, "..", "extensions");
const glob = (t) => { if (!t.includes("*")) return [t]; const d = path.dirname(t), rx = new RegExp("^" + path.basename(t).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"); try { return fs.readdirSync(path.join(BUILD, d)).filter((f) => rx.test(f)).map((f) => (d === "." ? f : d + "/" + f)); } catch { return []; } };
const byFile = {}; let bad = 0;
for (const name of fs.readdirSync(EXT).sort()) {
  let m; try { m = JSON.parse(fs.readFileSync(path.join(EXT, name, "manifest.json"), "utf8")); } catch (e) { console.log("BAD MANIFEST", name); bad++; continue; }
  (m.patches || []).forEach((p, i) => {
    const files = glob(p.target); let total = 0; const hit = [];
    for (const f of files) { let c = 0; try { c = src.count(p.find, fs.readFileSync(path.join(BUILD, f), "utf8")); } catch {} if (c) { total += c; hit.push(f); (byFile[f] = byFile[f] || []).push({ ext: name, find: p.find, replace: p.replace, count: c }); } }
    const want = p.count == null ? 1 : p.count;
    const ok = total === want;
    if (!ok) bad++;
    console.log((ok ? "ok  " : "FAIL") + " " + name + "#" + i + " " + p.target + " matches=" + total + " want=" + want + (hit.length ? " in " + hit.join(",") : ""));
    if (/\\"/.test(p.replace || "")) { console.log("WARN stray backslash-quote in replace: " + name + "#" + i); bad++; }
  });
  if ((m.assets || []).length) console.log("note " + name + " has " + m.assets.length + " asset rule(s) (not checked here)");
}
for (const [f, list] of Object.entries(byFile)) {
  const text = fs.readFileSync(path.join(BUILD, f), "utf8");
  const out = src.apply(text, list, (msg) => { if (/ skipped /.test(msg)) { console.log("CLASH " + msg + " (another patch changed its match)"); bad++; } }, f);
  const cp = require("child_process"), os = require("os");
  const compile = (t) => { const tmp = path.join(os.tmpdir(), "pc-" + process.pid + ".js"); fs.writeFileSync(tmp, t); try { cp.execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" }); } catch (e) { throw new Error(String(e.stderr || e.message).split("\n").filter((l) => /Error/.test(l))[0] || "syntax error"); } finally { fs.rmSync(tmp, { force: true }); } };
  try { compile(text); } catch (e) { console.log((STRICT ? "FAIL" : "NOTE") + " not syntax-checked, this Node cannot parse the original: " + f); if (STRICT) bad++; continue; }
  try { compile(out); console.log("compiles " + f + " with " + list.length + " splice(s) from " + [...new Set(list.map((l) => l.ext))].join(",")); }
  catch (e) { console.log("COMPILE ERROR " + f + ": " + e.message); bad++; }
}
console.log(bad ? "PROBLEMS: " + bad : "ALL OK");
process.exit(bad ? 1 : 0);
