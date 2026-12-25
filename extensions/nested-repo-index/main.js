"use strict";
// Hands the "skip" option to the file-index worker. The worker reads CDX_NRI_SKIP from its
// environment, or else the temp file written here (in case upstream forks it with its own env).
// Option changes apply after a restart.
exports.start = function (api) {
  var skip = typeof api.options.skip === "string" ? api.options.skip : "scratch";
  try { process.env.CDX_NRI_SKIP = skip; } catch (e) {}
  try { require("fs").writeFileSync(require("path").join(require("os").tmpdir(), "cdx-nri-skip.txt"), skip); } catch (e) {}
};
