// Starts claude-desktop-extended on a throwaway profile with every extension installed and switched on,
// and writes what each one reported in cdx.log.
//   node scripts/boot-check.js <app binary> <results.json> [app args...]      (run `npm run build` first)
// Exits 0 whenever results were written; the report job decides what they mean.
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const BUILT = path.join(__dirname, "..", "dist", "unpacked");

// -> { problems: { extension: [text] }, general: [text] }; general = nothing can be blamed on one extension
function parseLog(log, names) {
  const problems = {}, general = [];
  const add = (n, text) => { if (names.includes(n) && !(problems[n] ||= []).includes(text)) problems[n].push(text); };
  const ready = log.split("\n").filter((l) => l.includes(" ready; extensions: ")).pop();
  if (!ready) return { problems, general: ["the app did not start: no 'ready' line in cdx.log"] };
  const status = JSON.parse(ready.split(" ready; extensions: ")[1]);
  for (const n of names) {
    const s = status[n];
    if (!s) add(n, "did not load: not in the loader's status");
    else if (s.state !== "ok" && s.error !== "does not run on this operating system") add(n, s.state + ": " + (s.error || "no reason given"));
  }
  for (const line of log.split("\n")) {
    let m;
    if ((m = / (\S+) (page|css) failed: (.*)/.exec(line))) add(m[1], `${m[2]} failed: ${m[3]}`);
    else if ((m = / preload failed: (\S+) (.*)/.exec(line))) add(m[1], "preload failed: " + m[2]);
    else if ((m = / (\S+) skipped in (.*)/.exec(line))) add(m[1], "patch skipped in " + m[2]);
  }
  if (!log.includes(" settings-panel page ran: ")) general.push("no page loaded, so page scripts were not checked");
  return { problems, general };
}

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };

async function main([app, out, ...args]) {
  if (!app || !out) throw new Error("usage: boot-check.js <app binary> <results.json> [app args...]");
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "cdx-ext-"));
  const data = path.join(work, "userdata"), home = path.join(work, "home"), mine = path.join(data, "cdx-extensions");
  fs.mkdirSync(home);
  fs.cpSync(BUILT, mine, { recursive: true });
  const names = fs.readdirSync(mine).filter((n) => {
    const m = JSON.parse(fs.readFileSync(path.join(mine, n, "manifest.json"), "utf8"));
    return !m.platforms || m.platforms.includes(process.platform);
  });
  fs.writeFileSync(path.join(data, "cdx.json"), JSON.stringify({ enabled: names, trustUserFolder: true }));
  const env = { ...process.env };
  if (process.platform === "linux") {
    env.HOME = home;
    for (const k of ["XDG_CONFIG_HOME", "XDG_STATE_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME"]) delete env[k];
  }
  const child = cp.spawn(app, ["--user-data-dir=" + data, ...args], { env, detached: process.platform !== "win32", stdio: "ignore" });
  let exit = null;
  child.on("exit", (code, signal) => { exit = signal || code; });
  child.on("error", (e) => { exit = e.message; });
  const log = path.join(data, "cdx.log");
  try {
    const deadline = Date.now() + 120000;
    while (exit === null && Date.now() < deadline && !/ settings-panel page ran: /.test(read(log))) await sleep(3);
    if (exit === null) await sleep(20); // late page failures, and it has to survive
  } finally {
    if (exit === null) { // only the tree this script started
      try { process.platform === "win32" ? cp.execFileSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore" }) : process.kill(-child.pid, "SIGKILL"); } catch {}
    }
  }
  const result = { check: "boot", platform: process.platform, ...parseLog(read(log), names) };
  if (exit !== null) result.general.push("the app exited: " + exit);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log("--- cdx.log ---\n" + read(log) + "\n--- result ---\n" + JSON.stringify(result, null, 2));
  await sleep(2);
  try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
}

module.exports = { parseLog };
if (require.main === module) main(process.argv.slice(2)).catch((e) => { console.error(e); process.exit(2); });
