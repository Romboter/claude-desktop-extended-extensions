"use strict";
// Main-process half of transcript-limits. Hands the session managers larger load limits (the source patches in
// manifest.json read globalThis.__cdxTranscriptLimits) and passes the same numbers to the heavy-work worker
// through CDX_TRANSCRIPT_LIMITS. Enabled = on; with the extension off nothing is passed and upstream's numbers stand.
const MIB = 1048576;
const clamp = (v, d) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(1024, Math.max(8, n))) : d; };

// Per-session cache = 1.25x (main + subagents) so one session's whole load fits; total = 2x that, capped at 40% of
// the V8 heap (never below one session) so a small machine caches fewer sessions instead of running out of memory.
function derive(mainMiB, subMiB, heapBytes) {
  const entry = Math.ceil((mainMiB + subMiB) * 1.25);
  let total = entry * 2;
  if (heapBytes) total = Math.max(entry, Math.min(total, Math.floor(heapBytes * 0.4 / MIB)));
  return { mainBytes: mainMiB * MIB, subagentBytes: subMiB * MIB, cachedEntryBytes: entry * MIB, cachedTotalBytes: total * MIB };
}

exports.derive = derive;
exports.start = (api) => {
  const o = api.options;
  let heap = null;
  try { heap = require("v8").getHeapStatistics().heap_size_limit; } catch {}
  const mainMiB = clamp(o.mainMiB, 256), subMiB = clamp(o.subagentMiB, 192);
  const limits = derive(mainMiB, subMiB, heap);
  globalThis.__cdxTranscriptLimits = () => Object.assign({}, limits);
  const env = [limits.mainBytes, limits.subagentBytes, limits.cachedEntryBytes, limits.cachedTotalBytes].join(",");
  // utilityProcess.fork() without `env` gives the child the INITIAL environment, so add ours to the fork options.
  const up = require("electron").utilityProcess;
  const fork = up.fork;
  up.fork = function (m, args, opts) {
    if (String(m).includes("heavy-work-worker")) {
      opts = Object.assign({}, opts);
      opts.env = Object.assign({}, opts.env || process.env, { CDX_TRANSCRIPT_LIMITS: env });
    }
    return fork.call(this, m, args, opts);
  };
  api.log("on: main " + mainMiB + " MiB, subagents " + subMiB + " MiB, cache " + limits.cachedEntryBytes / MIB + " MiB per session / " + limits.cachedTotalBytes / MIB + " MiB total");
  if (heap && limits.mainBytes + limits.subagentBytes > heap * 0.4) api.log("WARNING: main + subagents is over 40% of this process's V8 heap; a session that large may exhaust memory");
};
