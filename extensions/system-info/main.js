"use strict";
/*
 * system-info main: the sampler the page polls. Ported from the claude-desktop-extra
 * fork. CPU use from per-core times (/proc/stat on Linux, os.cpus() elsewhere), memory
 * from os.freemem() plus /proc/meminfo (Linux), disk from fs.promises.statfs() of the
 * session folder, CPU temperature from /sys/class/hwmon (Linux). Disk and sensor reads
 * are asynchronous, one at a time and time-limited, so a hung network mount never
 * blocks the main process.
 */
var _fs = require("fs");
var _fsp = _fs.promises;
var _os = require("os");
var _path = require("path");

var log = function () {};

  // --- sampler ---------------------------------------------------------------

  // entries: [{ name, label, input }], hwmon chips first, then thermal zones as
  // { name: "thermal", label: <zone type> }. Answers the input path of the best
  // CPU package sensor, or null.
  function parseTemp(entries) {
    var rules = [
      function (e) { return e.name === "coretemp" && /^Package id 0$/.test(e.label); },
      function (e) { return (e.name === "k10temp" || e.name === "zenpower") && /^(Tctl|Tdie)$/.test(e.label); },
      function (e) { return e.name === "thermal" && /^(x86_pkg_temp|cpu[-_]thermal|soc[-_]thermal)$/.test(e.label); }
    ];
    for (var r = 0; r < rules.length; r++) {
      for (var i = 0; i < entries.length; i++) if (rules[r](entries[i])) return entries[i].input;
    }
    return null;
  }

  function readText(p) {
    try { return _fs.readFileSync(p, "utf8").trim(); } catch (e) { return ""; }
  }
  function list(dir) {
    try { return _fs.readdirSync(dir); } catch (e) { return []; }
  }

  function scanTemp() {
    var out = [];
    if (WIN) return out;
    list("/sys/class/hwmon").forEach(function (h) {
      var dir = "/sys/class/hwmon/" + h, name = readText(dir + "/name");
      list(dir).forEach(function (f) {
        var m = /^temp(\d+)_input$/.exec(f);
        if (m) out.push({ name: name, label: readText(dir + "/temp" + m[1] + "_label"), input: dir + "/" + f });
      });
    });
    list("/sys/class/thermal").forEach(function (z) {
      if (!/^thermal_zone\d+$/.test(z)) return;
      var dir = "/sys/class/thermal/" + z;
      out.push({ name: "thermal", label: readText(dir + "/type"), input: dir + "/temp" });
    });
    return out;
  }

  // A stuck syscall keeps its libuv worker until it returns, and the pool has
  // four. So every probe below runs once at a time (callers share its promise)
  // and is waited for only up to a limit.
  var TIMEOUT = {};
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function limited(promise, ms) {
    var timer;
    var cut = new Promise(function (r) { timer = setTimeout(function () { r(TIMEOUT); }, ms); });
    return Promise.race([promise, cut]).then(function (v) { clearTimeout(timer); return v; });
  }

  var tempPath; // undefined = not scanned yet, null = no sensor
  var tempRun = null, tempValue = null;
  function readTempC() {
    if (tempPath === undefined) {
      tempPath = parseTemp(scanTemp());
      log("temperature sensor: " + (tempPath || "none"));
    }
    if (!tempPath) return Promise.resolve(null);
    if (!tempRun) {
      tempRun = _fsp.readFile(tempPath, "utf8").then(function (raw) {
        var milli = parseInt(raw, 10);
        tempValue = isFinite(milli) ? Math.round(milli / 100) / 10 : null;
      }, function () { tempValue = null; }).then(function () { tempRun = null; });
    }
    return limited(tempRun, 2000).then(function (v) { return v === TIMEOUT ? null : tempValue; });
  }

  // Windows has no /proc/meminfo, load average or CPU sensor Node can read: the
  // sample leaves cache, swap, load and temperature out and the page hides them.
  var WIN = process.platform === "win32";
  function meminfo() {
    if (WIN) return Promise.resolve({});
    return _fsp.readFile("/proc/meminfo", "utf8").then(function (raw) {
      var out = {};
      raw.split("\n").forEach(function (line) {
        var m = /^(\w+):\s+(\d+)\s*kB/.exec(line);
        if (m) out[m[1]] = Number(m[2]) * 1024;
      });
      return out;
    }, function () { return {}; });
  }

  // The panel's folder text ("~/Documents/briohr") is remote input: anything
  // that is not a valid absolute path means the home folder.
  function startPath(raw) {
    var home = _os.homedir();
    var p = typeof raw === "string" && raw.length <= 4096 && raw.indexOf("\0") < 0 ? raw.trim() : "";
    if (p === "~" || p.indexOf("~/") === 0 || p.indexOf("~\\") === 0) p = home + p.slice(1);
    if (!p || !_path.isAbsolute(p)) p = home;
    return _path.resolve(p);
  }

  // statfs of the nearest existing parent (at most 64 levels up), else of home.
  function statfsUp(dir, depth) {
    return _fsp.statfs(dir).then(function (s) { return { s: s, dir: dir }; }, function () {
      var parent = _path.dirname(dir), home = _os.homedir();
      if (parent !== dir && depth < 64) return statfsUp(parent, depth + 1);
      return dir === home ? Promise.reject(new Error("no file system")) : statfsUp(home, 64);
    });
  }

  var diskRuns = {}; // start path -> the probe still running for it
  var diskBlocked = {}; // start path -> time until which it is skipped after a timeout
  var capLogged = false;
  function disk(folder) {
    var p = startPath(folder);
    if (diskBlocked[p] > Date.now()) return Promise.resolve(null);
    if (!diskRuns[p]) {
      // At most two probes in flight, whatever paths a page sends. Two probes
      // stuck on dead mounts leave every folder without disk use until they
      // return (or the app restarts); that is the price of keeping the pool.
      if (Object.keys(diskRuns).length >= 2) {
        if (!capLogged) { capLogged = true; log("two disk probes are still waiting on their file systems; disk use is not shown until they return"); }
        return Promise.resolve(null);
      }
      diskRuns[p] = statfsUp(p, 0).then(function (r) {
        var s = r.s, total = s.blocks * s.bsize, used = (s.blocks - s.bfree) * s.bsize, free = s.bavail * s.bsize;
        return { total: total, used: used, free: free, pct: used + free > 0 ? Math.round(100 * used / (used + free)) : 0, dir: r.dir };
      }, function () { return null; }).then(function (v) {
        // A slow mount that does answer is probed again at once.
        delete diskRuns[p];
        delete diskBlocked[p];
        capLogged = false;
        return v;
      });
    }
    return limited(diskRuns[p], 3000).then(function (v) {
      if (v === TIMEOUT) {
        if (!(diskBlocked[p] > Date.now())) {
          if (Object.keys(diskBlocked).length > 50) diskBlocked = {};
          diskBlocked[p] = Date.now() + 300000;
          log("disk probe did not answer in 3 s; that folder is skipped for 5 minutes");
        }
        return null;
      }
      return v;
    });
  }

  function busy(t) { return t.user + t.nice + t.sys + t.irq; }
  function pct(a, b) {
    var idle = b.idle - a.idle, work = busy(b) - busy(a), all = idle + work;
    return all > 0 ? Math.max(0, Math.min(100, Math.round(100 * work / all))) : 0;
  }

  // One CPU measurement at a time, shared by every caller; reused for 300 ms.
  // A baseline older than 5 s (window hidden, suspend) is replaced by a fresh
  // 250 ms one, so the bar never shows the average of a long gap.
  var lastCpus = null, lastAt = 0, lastCpu = null, cpuAt = 0, cpuRun = null;
  function cpuPart() {
    if (lastCpu && Date.now() - cpuAt < 300) return Promise.resolve(lastCpu);
    if (!cpuRun) {
      cpuRun = measureCpu().then(function (v) { cpuRun = null; return v; }, function (e) { cpuRun = null; throw e; });
    }
    return cpuRun;
  }
  // Per-CPU times. libuv's os.cpus() leaves out iowait, and some kernels count
  // the idle time of idle cores as iowait, so those cores read 100% busy.
  // /proc/stat gives idle + iowait as idle, like top and htop. Cores are keyed
  // by their number (offline CPUs leave gaps). Fallback: os.cpus() times.
  function parseStat(text) {
    var out = [];
    String(text || "").split("\n").forEach(function (line) {
      var m = /^cpu(\d+)\s+(.*)$/.exec(line);
      if (!m) return;
      var f = m[2].trim().split(/\s+/).map(function (v) { return Number(v) || 0; });
      out.push({
        n: Number(m[1]),
        times: { user: f[0] || 0, nice: f[1] || 0, sys: f[2] || 0, irq: (f[5] || 0) + (f[6] || 0) + (f[7] || 0), idle: (f[3] || 0) + (f[4] || 0) }
      });
    });
    out.sort(function (a, b) { return a.n - b.n; });
    return out;
  }
  function readTimes(cpus) {
    if (process.platform === "linux") {
      try {
        var r = parseStat(_fs.readFileSync("/proc/stat", "utf8"));
        if (r.length) return r;
      } catch (e) { /* fall back */ }
    }
    return cpus.map(function (c, i) { return { n: i, times: c.times }; });
  }
  // threads comes from os.cpus().length, model from os.cpus()[0].
  function snapshot() { var c = _os.cpus(); return { cpus: c, times: readTimes(c) }; }

  function measureCpu() {
    var base;
    if (!lastCpus || Date.now() - lastAt > 5000) {
      var c = snapshot();
      base = wait(250).then(function () { return c; });
    } else {
      base = Promise.resolve(lastCpus);
    }
    return base.then(function (prev) {
      var cur = snapshot();
      var before = {};
      prev.times.forEach(function (e) { before[e.n] = e.times; });
      var per = cur.times.map(function (e) { return before[e.n] ? pct(before[e.n], e.times) : 0; });
      var tot = { user: 0, nice: 0, sys: 0, irq: 0, idle: 0 }, ptot = { user: 0, nice: 0, sys: 0, irq: 0, idle: 0 };
      cur.times.forEach(function (e) {
        Object.keys(tot).forEach(function (k) { tot[k] += e.times[k]; if (before[e.n]) ptot[k] += before[e.n][k]; });
      });
      lastCpus = cur;
      lastAt = Date.now();
      return readTempC().then(function (tempC) {
        lastCpu = {
          pct: pct(ptot, tot),
          perCore: per,
          load: WIN ? null : _os.loadavg().map(function (v) { return Math.round(v * 100) / 100; }),
          model: String((cur.cpus[0] && cur.cpus[0].model) || "").trim(),
          threads: cur.cpus.length,
          tempC: tempC
        };
        cpuAt = Date.now();
        return lastCpu;
      });
    });
  }

  function sample(folder) {
    return Promise.all([cpuPart(), disk(folder), meminfo()]).then(function (parts) {
      var cpu = parts[0], d = parts[1], mi = parts[2];
      var total = _os.totalmem(), available = _os.freemem();
      var swapTotal = mi.SwapTotal || 0;
      return {
        ok: true,
        cpu: cpu,
        mem: {
          total: total, used: total - available, available: available,
          cache: WIN ? null : (mi.Buffers || 0) + (mi.Cached || 0) + (mi.SReclaimable || 0),
          swapTotal: swapTotal, swapUsed: swapTotal - (mi.SwapFree || 0)
        },
          // No path in the answer: the page never needs it, and it would tell a
        // page which directories exist.
        disk: d ? { total: d.total, used: d.used, free: d.free, pct: d.pct } : null
      };
    });
  }

function start(api) {
  log = function (m) { api.log(m); };
  api.handle("sample", function (_ctx, folder) {
    try {
      return sample(folder).catch(function (e) { return { ok: false, error: String((e && e.message) || e) }; });
    } catch (e) {
      return Promise.resolve({ ok: false, error: String((e && e.message) || e) });
    }
  });
  log("installed");
}

// Test hooks (tests/system-info.test.js).
module.exports = {
  start: start, sample: sample, parseTemp: parseTemp, parseStat: parseStat,
  diskDir: function (folder) { return disk(folder).then(function (d) { return d && d.dir; }); },
  setLog: function (fn) { log = fn; }
};
