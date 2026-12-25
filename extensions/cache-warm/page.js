"use strict";
/*
 * cache-warm page: a "Cache warm" row for the open Code session (time left on its prompt cache, pokes so far,
 * an on/off switch). It stands on its own in the sidebar, right before the recents block. When Usage status is
 * on it docks inside that block instead, so the two read as one. Data comes from the main half:
 * cdx.invoke("cache-warm", "snapshot" | "setOff").
 */
(function () {
  if (window.__cdxCacheWarm && window.__cdxCacheWarm.stop) window.__cdxCacheWarm.stop();
  var ROW_ID = "cdx-cache-warm", POLL_MS = 5000, TICK_MS = 1000;
  var TTL_MS = { "5m": 300000, "1h": 3600000 };
  // Why warming stopped, by the main half's reason code.
  var WHY = { cold: "cache expired", late: "too close to expiry", "time-cap": "hours cap reached", "cost-cap": "cost cap reached",
    "no-tier": "cache length unknown", busy: "session was busy" };
  var snap = null, snapAt = 0, row = null, parts = null, stopped = false, busy = false, warned = {};

  function warn(key, msg) { if (warned[key]) return; warned[key] = true; try { console.warn("[cache-warm] " + key + ": " + msg); } catch (e) {} }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function visible(n) { var r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; }

  // The open session: the sidebar row's key without its "code:" prefix (the same anchor Usage status uses).
  function openSessionId() {
    var main = document.querySelector('.dframe-nav-scroll [data-row-main-button][aria-current="page"], .dframe-nav-scroll [data-row-main-button][data-selected="focused"]');
    var key = (main && main.closest("[data-row-key]") && main.closest("[data-row-key]").dataset.rowKey) || "";
    return key.indexOf("code:") === 0 ? key.slice(5) : null;
  }

  function fmt(ms) {
    var s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    var two = function (n) { return (n < 10 ? "0" : "") + n; };
    return h > 0 ? h + ":" + two(m) + ":" + two(x) : two(m) + ":" + two(x);
  }

  function build() {
    row = el("div", "cdx-cw");
    row.id = ROW_ID;
    var top = el("div", "cdx-cw-top");
    var sw = el("button", "cdx-cw-sw"); sw.type = "button"; sw.setAttribute("role", "switch");
    sw.title = "Keep this session's cache warm";
    sw.setAttribute("aria-label", sw.title);
    sw.appendChild(el("span", "cdx-cw-knob"));
    var label = el("span", "cdx-cw-label", "Cache warm");
    var meta = el("span", "cdx-cw-meta");
    top.append(sw, label, meta);
    var track = el("div", "cdx-cw-track"), fill = el("div", "cdx-cw-fill");
    track.appendChild(fill);
    var note = el("div", "cdx-cw-note");
    row.append(top, el("div", "cdx-cw-space"), track, note);
    parts = { sw: sw, meta: meta, fill: fill, note: note, track: track };
    sw.addEventListener("click", function (e) {
      e.stopPropagation();
      var id = row.dataset.session;
      if (!id || !window.cdx) return;
      var turnOff = sw.getAttribute("aria-checked") === "true";
      window.cdx.invoke("cache-warm", "setOff", id, turnOff).then(poll, function (err) { warn("setOff", String(err && err.message || err)); });
    });
  }

  // Where it lives: inside Usage status's block when that is mounted, else right before the recents block.
  function mount() {
    var host = document.getElementById("usage-pace");
    if (host) {
      if (row.parentElement !== host) host.appendChild(row);
      var ur = host.querySelector(".up-rows");
      row.style.padding = (ur && ur.style.padding) || "0 12px";
      row.classList.add("cdx-cw-docked");
      return true;
    }
    row.classList.remove("cdx-cw-docked");
    var label = Array.prototype.slice.call(document.querySelectorAll(".dframe-nav-scroll .dframe-recents-by-mode .df-label-inset span")).filter(visible)[0];
    var recents = label && label.closest(".dframe-recents-by-mode");
    if (!recents) { row.remove(); return false; }
    var inset = label.getBoundingClientRect().left - recents.parentElement.getBoundingClientRect().left;
    row.style.padding = "0 " + Math.max(8, Math.round(inset)) + "px";
    if (row.nextElementSibling !== recents || row.parentElement !== recents.parentElement) recents.parentElement.insertBefore(row, recents);
    return true;
  }

  function render() {
    if (stopped) return;
    var id = openSessionId(), s = snap && id && snap.sessions[id];
    if (!row) build();
    if (!s) { row.remove(); return; } // nothing to warm for this view
    if (!mount()) return;
    row.dataset.session = id;
    var isOff = s.off === true, now = snap.now + (Date.now() - snapAt), left = s.expiresAt - now;
    parts.sw.setAttribute("aria-checked", String(!isOff));
    row.classList.toggle("cdx-cw-off", isOff);
    var ttl = TTL_MS[s.ttl] || 0;
    if (isOff) { parts.meta.textContent = "off"; parts.meta.title = ""; parts.fill.style.width = "0%"; parts.note.textContent = parts.note.title = ""; return; }
    if (left <= 0) { parts.meta.textContent = "cold"; parts.fill.style.width = "0%"; }
    else { parts.meta.textContent = fmt(left); parts.fill.style.width = ttl ? Math.min(100, (left / ttl) * 100) + "%" : "0%"; }
    var bits = [];
    if (s.pokes) bits.push(s.pokes + (s.pokes === 1 ? " poke" : " pokes"));
    if (s.note) bits.push("stopped: " + (WHY[s.note] || "could not send"));
    parts.meta.title = left <= 0 ? "The prompt cache has expired" : "Time left on the prompt cache" +
      (s.armed ? ". Next poke in " + fmt(Math.max(0, left - (s.ttl === "1h" ? 300000 : 60000))) : "");
    parts.note.textContent = parts.note.title = bits.join(" · ");
  }

  function poll() {
    if (stopped || busy || !window.cdx || typeof window.cdx.invoke !== "function") return Promise.resolve();
    busy = true;
    return window.cdx.invoke("cache-warm", "snapshot").then(function (r) {
      busy = false;
      if (r && r.ok) { snap = r; snapAt = Date.now(); render(); }
    }, function (err) { busy = false; warn("snapshot", String(err && err.message || err)); });
  }

  var pollTimer = setInterval(poll, POLL_MS), tickTimer = setInterval(render, TICK_MS);
  poll();
  window.__cdxCacheWarm = {
    stop: function () { stopped = true; clearInterval(pollTimer); clearInterval(tickTimer); if (row) row.remove(); },
    state: function () { return { id: openSessionId(), docked: !!(row && row.classList.contains("cdx-cw-docked")), mounted: !!(row && row.isConnected), snapshot: snap }; }
  };
})();
