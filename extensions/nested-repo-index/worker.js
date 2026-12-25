var __cdxNriSkipDefault = { "node_modules": 1, ".git": 1, ".venv": 1, "venv": 1, "__pycache__": 1, "dist": 1, "build": 1, "out": 1, "target": 1 };
function __cdxNriSkipList() {
  var raw;
  try { raw = process.env.CDX_NRI_SKIP; } catch (e) {}
  if (typeof raw !== "string") { try { raw = require("fs").readFileSync(require("path").join(require("os").tmpdir(), "cdx-nri-skip.txt"), "utf8"); } catch (e) {} }
  return (typeof raw === "string" ? raw : "scratch").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
}
function __cdxNriIgnoredDirs(cwd, git) {
  return new Promise(function (resolve) {
    try {
      require("child_process").execFile(
        typeof git === "string" && git.length > 0 ? git : "git",
        ["-c", "core.quotepath=false", "ls-files", "-o", "-i", "--exclude-standard", "--directory"],
        { cwd: cwd, timeout: 10000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
        function (err, out) {
          if (err || typeof out !== "string") return resolve([]);
          resolve(out.split(/\r?\n/).filter(function (l) { return l.length > 1 && l.charAt(l.length - 1) === "/"; })
            .map(function (l) { return l.slice(0, -1); }));
        });
    } catch (e) { resolve([]); }
  });
}
async function __cdxNriExpand(cwd, repos, git) {
  try {
    if (!Array.isArray(repos) || typeof cwd !== "string") return repos;
    if (!repos.some(function (r) { return r && r.prefix === ""; })) return repos;
    var fs = require("fs"), path = require("path");
    var extraSkip = __cdxNriSkipList();
    var skipped = function (rel) { return rel.split("/").some(function (seg) { return __cdxNriSkipDefault[seg] === 1 || extraSkip.indexOf(seg) >= 0; }); };
    var have = {};
    repos.forEach(function (r) { if (r && typeof r.prefix === "string") have[r.prefix] = 1; });
    var extra = [];
    var isRepo = function (rel) { try { return fs.statSync(path.join(cwd, rel, ".git")).isDirectory(); } catch (e) { return false; } };
    var add = function (rel) { if (!have[rel] && extra.length < 100) { have[rel] = 1; extra.push({ prefix: rel, dir: path.join(cwd, rel) }); } };
    var dirs = await __cdxNriIgnoredDirs(cwd, git);
    for (var i = 0; i < dirs.length && extra.length < 100; i++) {
      var rel = dirs[i];
      if (skipped(rel)) continue;
      if (isRepo(rel)) { add(rel); continue; }
      var kids = [];
      try { kids = fs.readdirSync(path.join(cwd, rel), { withFileTypes: true }); } catch (e) { continue; }
      for (var k = 0; k < kids.length; k++) {
        if (kids[k].isDirectory() && !skipped(kids[k].name) && isRepo(rel + "/" + kids[k].name)) add(rel + "/" + kids[k].name);
      }
    }
    return extra.length === 0 ? repos : repos.concat(extra);
  } catch (e) { return repos; }
}
