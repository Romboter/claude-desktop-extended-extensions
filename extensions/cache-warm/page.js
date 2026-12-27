"use strict";
/*
 * cache-warm page: a "Cache warm" row for the open Code session (time left on its prompt cache, pokes so far,
 * an on/off switch), and the keep-alive turns in the transcript folded into one line. It stands on its own in the sidebar, right before the recents block. When Usage status is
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

  function ago(ms) {
    var m = Math.floor(ms / 60000);
    if (m < 1) return "just now";
    return (m >= 60 ? Math.floor(m / 60) + " hr " : "") + (m % 60) + " min ago";
  }
  function setText(n, t) { if (n.textContent !== t) n.textContent = t; } // an unchanged write still counts as a mutation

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
    var id = openSessionId();
    if (!row) build();
    if (!snap || !id) { row.remove(); return; } // not a Code session
    if (!mount()) return;
    var s = snap.sessions[id] || {};
    row.dataset.session = id;
    var isOff = snap.off.indexOf(id) !== -1, now = snap.now + (Date.now() - snapAt);
    var left = s.expiresAt ? s.expiresAt - now : null, ttl = TTL_MS[s.ttl] || 0, live = left > 0;
    parts.sw.setAttribute("aria-checked", String(!isOff));
    row.classList.toggle("cdx-cw-off", isOff);
    var bits = [], meta;
    if (left === null) meta = isOff ? "off" : "no cache seen";
    else if (live) meta = fmt(left) + (isOff ? " \u00b7 not warming" : "");
    else {
      meta = "cold " + ago(-left);
      // what the next message costs to rebuild the cache: the context at the write rate of its tier
      var tokens = s.context * (s.ttl === "1h" ? 2 : 1.25);
      if (tokens > 0) bits.push("rewrite ~" + (tokens >= 1000 ? Math.round(tokens / 1000) + "k" : Math.round(tokens)));
    }
    if (!isOff && s.pokes) bits.push(s.pokes + (s.pokes === 1 ? " poke" : " pokes"));
    if (!isOff && s.note) bits.push("stopped: " + (WHY[s.note] || "could not send"));
    setText(parts.meta, meta);
    parts.meta.title = left === null ? "" : !live ? "The prompt cache has expired" : "Time left on the prompt cache" +
      (s.armed ? ". Next poke in " + fmt(Math.max(0, left - (s.ttl === "1h" ? 300000 : 60000))) : "");
    parts.fill.style.width = live && ttl ? Math.min(100, (left / ttl) * 100) + "%" : "0%";
    // accent while plenty is left, warning below 40% of the lifetime, danger once a poke is due
    var stage = !live || isOff ? "" : left <= (s.ttl === "1h" ? 300000 : 60000) ? "low" : ttl && left / ttl <= 0.4 ? "warn" : "";
    parts.fill.dataset.stage = stage;
    setText(parts.note, bits.join(" \u00b7 "));
    parts.note.title = parts.note.textContent;
  }

  // The keep-alive turn and its "ok" reply collapse to one "cache keep-alive >" line; a click shows both.
  // Matched by the poke's own text (the same as POKE in main.js).
  var POKE_TEXT = "(cache keep-alive: reply with the single word ok)";
  function squash(t) { return t.replace(/\s+/g, " ").trim(); }
  function removePokes() {
    document.querySelectorAll(".cdx-poke-card").forEach(function (n) { n.remove(); });
    document.querySelectorAll("[data-cdx-poke]").forEach(function (n) { n.removeAttribute("data-cdx-poke"); });
  }
  // What the reply row says, without its screen-reader copy of the answer.
  function answerOf(reply) {
    var copy = reply.cloneNode(true);
    copy.querySelectorAll(".sr-only, [data-find-omitted]").forEach(function (n) { n.remove(); });
    return squash(copy.textContent).replace(/^[^:]{1,40}:\s*/, "").toLowerCase();
  }
  function collapsePokes() {
    // A run of back-to-back pokes folds into the first one's card, which counts them.
    var lead = null, prev = null, sent = 0, replied = 0;
    function show() {
      if (!lead) return;
      var card = lead.querySelector(".cdx-poke-card"), x = sent > 1 ? " \u00d7" + sent : "";
      setText(card.querySelector(".cdx-poke-label"), "cache keep-alive" + x);
      setText(card.querySelector(".cdx-poke-sent"), "Sent" + x + ": " + POKE_TEXT);
      var r = card.querySelector(".cdx-poke-replied");
      r.hidden = replied === 0;
      if (replied) setText(r, "Claude replied" + (replied > 1 ? " \u00d7" + replied : "") + ": ok");
    }
    document.querySelectorAll('[data-testid="transcript-row"][data-perf-row="human"]').forEach(function (turn) {
      var bubble = turn.querySelector('[data-testid="user-message"]');
      if (!bubble || squash(bubble.textContent) !== POKE_TEXT) {
        if (turn.hasAttribute("data-cdx-poke")) {
          turn.removeAttribute("data-cdx-poke");
          turn.querySelectorAll(".cdx-poke-card").forEach(function (n) { n.remove(); });
        }
        return;
      }
      // Only an answer that is exactly "ok" goes with it (or one still arriving); anything else stays visible.
      var reply = turn.nextElementSibling;
      var answer = reply && reply.getAttribute("data-perf-row") === "assistant" ? answerOf(reply) : null;
      var goes = answer !== null && /^(ok)*o?$/.test(answer);
      var follow = goes && lead !== null && prev !== null && turn.previousElementSibling === prev;
      if (!follow) { show(); lead = turn; sent = 0; replied = 0; }
      sent++;
      if (follow) {
        turn.setAttribute("data-cdx-poke", "follow");
        turn.querySelectorAll(".cdx-poke-card").forEach(function (n) { n.remove(); });
      } else {
        turn.setAttribute("data-cdx-poke", "ask");
        var host = turn.querySelector("[data-epitaxy-entry]") || turn;
        if (!host.querySelector(":scope > .cdx-poke-card")) {
          var card = el("div", "cdx-poke-card"), head = el("button", "cdx-poke-head"), body = el("div", "cdx-poke-body");
          head.type = "button";
          head.setAttribute("aria-expanded", "false");
          head.append(el("span", "cdx-poke-label"), el("span", "cdx-poke-chev"));
          head.addEventListener("click", function (e) {
            e.stopPropagation();
            var h = e.currentTarget;
            h.setAttribute("aria-expanded", String(h.parentElement.toggleAttribute("data-open")));
          });
          body.append(el("div", "cdx-poke-line cdx-poke-sent"), el("div", "cdx-poke-line cdx-poke-replied"));
          card.append(head, body);
          host.append(card);
        }
      }
      if (reply && goes) reply.setAttribute("data-cdx-poke", "reply");
      else if (reply) reply.removeAttribute("data-cdx-poke");
      if (goes && answer !== "" && answer !== "o") replied++;
      prev = goes ? reply : turn;
    });
    show();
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
  var folding = null;
  var observer = new MutationObserver(function () {
    folding = folding || setTimeout(function () { folding = null; collapsePokes(); }, 30);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true }); // a reply streams as text
  collapsePokes();
  window.__cdxCacheWarm = {
    stop: function () { stopped = true; clearInterval(pollTimer); clearInterval(tickTimer); observer.disconnect(); clearTimeout(folding); removePokes(); if (row) row.remove(); },
    state: function () { return { id: openSessionId(), docked: !!(row && row.classList.contains("cdx-cw-docked")), mounted: !!(row && row.isConnected), snapshot: snap }; }
  };
})();
