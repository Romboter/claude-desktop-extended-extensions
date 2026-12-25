import { fiberOf } from "../../shared/react-fiber.js";
import { reportHealth } from "../../shared/health.js";
/*
 * panel-tabs page.js - ported from claude-desktop-extra (js/panel_tabs_upstream.js).
 *
 * Upstream ships a tabbed side panel behind a server gate; its consumers read
 * sidePanelTabbed / sidePanelServed from the live side-pane store, so setting them
 * switches the mode. The store is found through React fibers of the page.
 *
 * Differences from the fork: no pref file or bridge (the extension being enabled IS
 * the opt-in; the loader calls this with __CDX_OPTS.enabled), and switching off
 * restores each store's previous values instead of asking for a reload.
 *
 * The loader prepends  var __CDX_OPTS = {"enabled":true};  ES5, no dependencies.
 */
;(function () {
  "use strict";
  if (typeof window === "undefined" || !window.document) return;
  if (window.__cdbPanelTabs && window.__cdbPanelTabs.version === 1) {
    try { window.__cdbPanelTabs.apply(__CDX_OPTS); } catch (e) {}
    return;
  }

  var ANCHORS = "[data-pane-root],[data-route-scope],textarea,[contenteditable=\"true\"]";
  var MAX_HOPS = 300;
  var SWEEP_MS = 1500;
  var flipped = []; // { store, tabbed, served }: values to restore
  var enabled = false;
  var timer = null, observer = null, pending = null;
  var warned = {};

  function warnOnce(key, msg) {
    if (warned[key]) return;
    warned[key] = true;
    try { console.warn("[panel-tabs] " + key + ": " + msg); } catch (e) {}
  }


  function isPaneStore(v) {
    if (!v || typeof v.getState !== "function" || typeof v.setState !== "function") return false;
    try {
      var s = v.getState();
      return !!s && typeof s === "object" && "sidePanelTabbed" in s && "tileLayout" in s;
    } catch (e) { return false; }
  }

  function storeFromFiber(f) {
    for (var i = 0; f && i < MAX_HOPS; i++, f = f["return"]) {
      var p = f.memoizedProps;
      if (!p || typeof p !== "object") continue;
      var sources = [p, p.value, p.store, p.sidePaneStore];
      for (var j = 0; j < sources.length; j++) {
        var src = sources[j];
        if (!src || typeof src !== "object") continue;
        if (isPaneStore(src)) return src;
        for (var key in src) {
          var v;
          try { v = src[key]; } catch (e) { continue; }
          if (isPaneStore(v)) return v;
        }
      }
    }
    return null;
  }

  function findStores() {
    var out = [];
    var nodes = document.querySelectorAll(ANCHORS);
    for (var i = 0; i < nodes.length; i++) {
      var f = fiberOf(nodes[i]);
      var s = f && storeFromFiber(f);
      if (s && out.indexOf(s) < 0) out.push(s);
    }
    return out;
  }

  function wasFlipped(store) {
    for (var i = 0; i < flipped.length; i++) if (flipped[i].store === store) return true;
    return false;
  }

  function flip(store) {
    var st = store.getState();
    // Popout, simulator and project-thread stores set hasSidePanes:false on purpose.
    if (st.hasSidePanes === false) return false;
    if (st.sidePanelTabbed === true) {
      if (!wasFlipped(store)) warnOnce("native", "upstream already runs tabbed mode here; nothing to do");
      return false;
    }
    flipped.push({ store: store, tabbed: st.sidePanelTabbed, served: st.sidePanelServed });
    store.setState({ sidePanelTabbed: true, sidePanelServed: true });
    warnOnce("flipped", "switched the side panel to upstream's tabbed mode");
    return true;
  }

  var storeMisses = 0;
  function sweep() {
    if (!enabled) return 0;
    var stores = findStores();
    if (!stores.length) {
      if (document.querySelector("[data-pane-root]")) {
        warnOnce("store-missing", "a side pane is mounted but no side-pane store was found in its React tree; upstream moved the store and the panel stays tiled");
        if (++storeMisses >= 10) reportHealth("panel-tabs", "broken", "no side-pane store found, so the panel stays tiled");
      }
      return 0;
    }
    storeMisses = 0;
    reportHealth("panel-tabs", "ok");
    var n = 0;
    for (var i = 0; i < stores.length; i++) if (!wasFlipped(stores[i]) && flip(stores[i])) n++;
    return n;
  }

  function restore() {
    while (flipped.length) {
      var f = flipped.pop();
      try { f.store.setState({ sidePanelTabbed: f.tabbed === true, sidePanelServed: f.served }); } catch (e) {}
    }
  }

  function setEnabled(next) {
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      timer = setInterval(sweep, SWEEP_MS);
      if (typeof MutationObserver === "function" && document.body) {
        observer = new MutationObserver(function () {
          if (pending) return;
          pending = setTimeout(function () { pending = null; sweep(); }, 250);
        });
        observer.observe(document.body, { childList: true, subtree: true });
      }
      sweep();
    } else {
      clearInterval(timer); timer = null;
      clearTimeout(pending); pending = null;
      if (observer) { observer.disconnect(); observer = null; }
      restore();
    }
  }

  window.__cdbPanelTabs = {
    version: 1,
    apply: function (o) { setEnabled(!(o && o.enabled === false)); },
    sweep: sweep,
    state: function () { return { enabled: enabled, flipped: flipped.length }; }
  };
  window.__cdbPanelTabs.apply(__CDX_OPTS);
})();
