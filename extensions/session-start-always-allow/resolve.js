"use strict";
// Upstream minifies export names every release. The names this extension needs are read from the
// broker chunk's own source, at the call sites upstream itself uses for the same checks.
const W = "[\\w$]+";
const rx = (s) => new RegExp(s, "g");
const one = (src, re, label) => {
  const m = [...src.matchAll(rx(re))];
  if (m.length !== 1) throw new Error("session-start: " + label + " must match once (" + m.length + ")");
  return m[0];
};

// brokerSrc: text of the chunk holding handleToolPermission. Returns { api, hostCli, hostPolicy, ownAsk, unattended, gate }.
function names(brokerSrc) {
  const hc = one(brokerSrc, `\\?\\.viaHostCliLauncher===!0\\|\\|(${W})\\.(${W})\\(`, "host CLI check");
  const hp = one(brokerSrc, `if\\(${W}!=="ordinary"\\)return (${W})\\.(${W})\\(${W}\\)\\?"org_requires_approval":`, "org policy check");
  const oa = one(brokerSrc, `\\?\\?=(${W})\\.(${W})\\(${W}\\?\\.query,${W}\\)\\.then\\(\\(${W}=>\\{[^{}]{0,100}"desktop_ccd_own_ask_rules_read",`, "own ask rules check");
  const un = one(brokerSrc, `\\}async firstUseSidePlace\\(${W},${W},${W}\\)\\{if\\(!\\([^{}]*?\\|\\|(${W})\\.(${W})\\(${W},\\(${W}=>this\\.config\\.getSession\\(${W}\\)\\)\\)\\)\\)try\\{`, "unattended check");
  const ga = one(brokerSrc, `function (${W})\\(${W},${W},${W},${W},${W},${W}\\)\\{if\\(!${W}(?:\\.${W})?\\.has\\(${W}\\)[^{}]*;return ${W}\\.${W}\\(${W}\\)\\|\\|${W}\\(${W},${W},${W}\\)\\|\\|(?:${W}\\.${W}\\(${W},${W}\\)\\|\\|)?${W}\\(${W},${W},${W}\\)(?:\\+${W}\\.${W}\\(${W},${W}\\)>10|>=10)\\}`, "start count gate");
  const api = hc[1];
  if (hp[1] !== api || oa[1] !== api || un[1] !== api) throw new Error("session-start: broker checks use different namespaces");
  return { api, hostCli: hc[2], hostPolicy: hp[2], ownAsk: oa[2], unattended: un[2], gate: ga[1] };
}

// The plain permission-rule matcher (not the MCP-instance-suffix sibling): the one whose prefix is `r===-1?"":t.slice(0,r)`.
const MATCHER = rx(`^function ${W}\\(${W},${W}\\)\\{let ${W}=${W}\\.trim\\(\\)\\.split\\("\\("\\)\\[0\\]\\.trim\\(\\),${W}=${W}\\.indexOf\\("__",5\\),${W}=${W}===-1\\?"":${W}\\.slice\\(0,${W}\\)(?!\\.replace)`);
function matcher(api) {
  const hits = [];
  for (const k of Object.keys(api)) {
    let f; try { f = api[k]; } catch { continue; }
    if (typeof f === "function" && new RegExp(MATCHER.source).test(Function.prototype.toString.call(f))) hits.push(f);
  }
  const uniq = [...new Set(hits)];
  if (uniq.length !== 1) throw new Error("session-start: rule matcher must match once (" + uniq.length + ")");
  return uniq[0];
}

module.exports = { names, matcher, MATCHER };
