// Closes the gap claude.ai leaves where the window controls overlay used to be: it reserves room through
// env(titlebar-area-*) fallbacks (120px/140px). Without the overlay (native or hidden controls) the fallback wins,
// so rewrite the fallbacks to "no caption buttons". A fallback only applies when the env var is undefined, so this
// cannot change a window that still has the overlay (e.g. option saved but not restarted yet).
(function () {
  "use strict";
  if (typeof __CDX_OPTS === "undefined" || !(__CDX_OPTS.nativeTitlebar || __CDX_OPTS.noWindowControls)) return;
  if (window.__cdxWcoInset) return;

  var NEEDLE = "titlebar-area";
  var X_RE = /env\(\s*titlebar-area-x\s*,\s*[\d.]+px\s*\)/g;
  var W_RE = /env\(\s*titlebar-area-width\s*,\s*calc\(\s*([^()]+?)\s+-\s+[\d.]+px\s*\)\s*\)/g;

  function rewrite(s) {
    if (typeof s !== "string" || s.indexOf(NEEDLE) < 0) return s;
    return s
      .replace(X_RE, "env(titlebar-area-x, 0px)")
      .replace(W_RE, function (_m, base) { return "env(titlebar-area-width, " + base + ")"; });
  }

  function fixElement(el) {
    if (!el || el.nodeType !== 1) return;
    var s = el.getAttribute("style");
    if (!s || s.indexOf(NEEDLE) < 0) return;
    var n = rewrite(s);
    if (n !== s) el.setAttribute("style", n);
  }

  // React builds subtrees detached and sets their styles before insertion, so
  // an inserted node produces a childList record but no attribute record.
  function fixTree(node) {
    if (!node || node.nodeType !== 1) return;
    fixElement(node);
    var list = node.querySelectorAll('[style*="' + NEEDLE + '"]');
    for (var i = 0; i < list.length; i++) fixElement(list[i]);
  }

  window.__cdxWcoInset = { rewrite: rewrite, fixElement: fixElement };

  var root = document.documentElement;
  if (!root) return;
  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.type === "attributes") {
        fixElement(r.target);
      } else {
        for (var j = 0; j < r.addedNodes.length; j++) fixTree(r.addedNodes[j]);
      }
    }
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
  fixTree(root);
})();
