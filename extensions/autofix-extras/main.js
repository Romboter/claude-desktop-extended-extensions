"use strict";
// Backs the spliced hooks (see manifest patches); every hook is `globalThis.__cdxAf?.x(...)` in a try/catch, so
// without this module they are no-ops and upstream behaves as shipped.
//   author(login, host)   true only for a listed host/login pair; the PR-author checks then also accept that author
//   mergeReady()          the switch for both notices (read at call time)
//   check / sweep         run after the engine's own checkSession / sweep, inside try/catch
//   completed / dropped   delivery receipts for the notices' messages
const createMergeReady = require("./merge-ready");
const createPostMerge = require("./post-merge");

// "host/login" entries split on commas or whitespace. Exact pairs only, no URLs or wildcards (fork's rules).
function parseAuthors(text, log) {
  const out = new Set();
  for (const raw of String(text || "").split(/[\s,]+/).filter(Boolean)) {
    const p = raw.toLowerCase().split("/");
    const [host, login] = p;
    if (p.length !== 2 || !host || host.length > 253 || !host.split(".").every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l)) ||
        !login || login.length > 100 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\[bot\])?$/.test(login)) {
      log("ignored author entry (use host/login, e.g. github.com/my-app[bot]): " + raw.slice(0, 80));
      continue;
    }
    out.add(host + "/" + login);
  }
  return out;
}
exports.parseAuthors = parseAuthors;

exports.start = (api) => {
  const authors = parseAuthors(api.options.authors, (m) => api.log(m)); // ponytail: read once at start, restart to change
  const on = api.options.mergeReady === true;
  globalThis.__cdxAfLog = (m) => api.log(String(m));
  const mr = (e) => (e.__cdxMergeReady ??= createMergeReady(e, { userData: api.dataDir() }));
  const pm = (e) => (e.__cdxPostMerge ??= createPostMerge(e));
  globalThis.__cdxAf = {
    author: (login, host) => typeof login === "string" && typeof host === "string" && authors.has(host.toLowerCase() + "/" + login.toLowerCase()),
    mergeReady: () => on,
    check: async (e, s, p) => { if (on) await mr(e).check(s, p); },
    sweep: async (e) => { if (on) await pm(e).sweep(); },
    completed: (e, s, m) => { e.__cdxMergeReady?.completed(s, m); e.__cdxPostMerge?.completed(s, m); },
    dropped: (e, s, m, r) => { e.__cdxMergeReady?.dropped(s, m, r); e.__cdxPostMerge?.dropped(s, m, r); },
  };
};
