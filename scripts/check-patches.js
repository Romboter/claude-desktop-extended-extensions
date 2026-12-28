const fs = require("fs"), path = require("path"), vm = require("vm");
// Usage: node scripts/check-patches.js <extracted app>/.vite/build   (the app's app.asar, extracted)
// Needs the core repo next to this one (or CDX_LOADER=<path to loader/source.js>).
// --strict also fails when a file cannot be syntax-checked (use Node 24 or newer).
// --json <file> writes the problems per extension there and exits 0, for scripts/report-issues.js.
// Extensions whose "platforms" exclude this machine are skipped.
const src = require(process.env.CDX_LOADER || path.join(__dirname, "..", "..", "claude-desktop-extended", "loader", "source.js"));
const BUILD = process.argv[2], STRICT = process.argv.includes("--strict"); if (!BUILD) { console.log("usage: node scripts/check-patches.js <.vite/build dir>"); process.exit(2); }
const JSON_AT = process.argv.indexOf("--json"), OUT = JSON_AT > 0 ? process.argv[JSON_AT + 1] : null;
const problems = {}, general = [];
const blame = (names, text) => { bad++; if (!names.length) general.push(text); for (const n of names) (problems[n] ||= []).push(text); };
const EXT = path.join(__dirname, "..", "extensions");
const glob = (t) => { if (!t.includes("*")) return [t]; const d = path.dirname(t), rx = new RegExp("^" + path.basename(t).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"); try { return fs.readdirSync(path.join(BUILD, d)).filter((f) => rx.test(f)).map((f) => (d === "." ? f : d + "/" + f)); } catch { return []; } };
const byFile = {}; let bad = 0;
for (const name of fs.readdirSync(EXT).sort()) {
  let m; try { m = JSON.parse(fs.readFileSync(path.join(EXT, name, "manifest.json"), "utf8")); } catch (e) { console.log("BAD MANIFEST", name); blame([name], "bad manifest"); continue; }
  if (m.platforms && !m.platforms.includes(process.platform)) continue;
  (m.patches || []).forEach((p, i) => {
    const files = glob(p.target); let total = 0; const hit = [];
    for (const f of files) { let c = 0; try { c = src.count(p.find, fs.readFileSync(path.join(BUILD, f), "utf8")); } catch {} if (c) { total += c; hit.push(f); (byFile[f] = byFile[f] || []).push({ ext: name, find: p.find, replace: p.replace, count: c }); } }
    const want = p.count == null ? 1 : p.count;
    const ok = total === want;
    if (!ok) blame([name], "patch " + i + " (" + p.target + "): " + total + " matches, wants " + want);
    console.log((ok ? "ok  " : "FAIL") + " " + name + "#" + i + " " + p.target + " matches=" + total + " want=" + want + (hit.length ? " in " + hit.join(",") : ""));
    if (/\\"/.test(p.replace || "")) { console.log("WARN stray backslash-quote in replace: " + name + "#" + i); blame([name], "stray backslash-quote in patch " + i); }
  });
  if ((m.assets || []).length) console.log("note " + name + " has " + m.assets.length + " asset rule(s) (not checked here)");
}
for (const [f, list] of Object.entries(byFile)) {
  const text = fs.readFileSync(path.join(BUILD, f), "utf8");
  const out = src.apply(text, list, (msg) => { if (/ skipped /.test(msg)) { console.log("CLASH " + msg + " (another patch changed its match)"); blame([msg.split(" ")[0]], "patch clash: " + msg); } }, f);
  const cp = require("child_process"), os = require("os");
  const compile = (t) => { const tmp = path.join(os.tmpdir(), "pc-" + process.pid + ".js"); fs.writeFileSync(tmp, t); try { cp.execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" }); } catch (e) { throw new Error(String(e.stderr || e.message).split("\n").filter((l) => /Error/.test(l))[0] || "syntax error"); } finally { fs.rmSync(tmp, { force: true }); } };
  try { compile(text); } catch (e) { console.log((STRICT ? "FAIL" : "NOTE") + " not syntax-checked, this Node cannot parse the original: " + f); if (STRICT) blame([], "this Node cannot parse " + f); continue; }
  try { compile(out); console.log("compiles " + f + " with " + list.length + " splice(s) from " + [...new Set(list.map((l) => l.ext))].join(",")); }
  catch (e) { console.log("COMPILE ERROR " + f + ": " + e.message); blame([...new Set(list.map((l) => l.ext))], "compile error in " + f + " after patching: " + e.message); }
}
console.log(bad ? "PROBLEMS: " + bad : "ALL OK");
if (OUT) fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ check: "patches", platform: process.platform, problems, general }, null, 2));
process.exit(bad && !OUT ? 1 : 0);
