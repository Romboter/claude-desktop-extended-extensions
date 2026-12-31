"use strict";
/*
 * cache-warm page: a "Cache warm" row for the open Code session (time left on its prompt cache, pokes so far,
 * an on/off switch), and the keep-alive turns in the transcript folded into one line. It stands on its own in the sidebar, right before the recents block. When Usage status is
 * on it docks inside that block instead, so the two read as one. With the warning setting on, a costly
 * send into a cold cache is held behind a dialog. Data comes from the main half:
 * cdx.invoke("cache-warm", "snapshot" | "setOff" | "cost" | "warnOff").
 */
import { fiberOf } from "../../shared/react-fiber.js";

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
  var compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
  function tok(n) { return compact.format(Math.round(n)).replace("K", "k"); } // as the settings page writes it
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
    if (dialog && dialog.dataset.session !== id) closeDialog(); // switched sessions: nothing is sent
    if (!row) build();
    if (!snap || !id) { row.remove(); return; } // not a Code session
    if (!mount()) return;
    var s = snap.sessions[id] || {};
    row.dataset.session = id;
    var byHand = snap.off.indexOf(id) !== -1 ? true : (snap.on || []).indexOf(id) !== -1 ? false : null;
    var isOff = s.off !== undefined ? s.off : byHand !== null ? byHand : (snap.warm || "all") !== "all", now = snap.now + (Date.now() - snapAt);
    var left = s.expiresAt ? s.expiresAt - now : null, ttl = TTL_MS[s.ttl] || 0, live = left > 0;
    parts.sw.setAttribute("aria-checked", String(!isOff));
    row.classList.toggle("cdx-cw-off", isOff);
    var bits = [], meta, waiting = isOff && byHand === null && snap.warm === "large";
    // why it is or isn't being warmed, when the switch alone does not say
    if (waiting) bits.push(s.context ? tok(s.context) + " of " + tok(snap.largeAbove) + " to turn on" : "turns on after a reply, if over " + tok(snap.largeAbove));
    else if (byHand !== null) bits.push((isOff ? "off" : "on") + " for this session");
    else if (isOff && snap.warm === "manual") bits.push("switch on to warm");
    if (left === null) meta = isOff ? "off" : "no cache seen";
    else if (live) meta = fmt(left);
    else {
      meta = "cold " + ago(-left);
      // what the next message costs to rebuild the cache: the context at the write rate of its tier.
      // Left out while waiting: a cost next to a size threshold reads as if it were already passed.
      var tokens = s.context * (s.ttl === "1h" ? 2 : 1.25);
      if (tokens > 0 && !waiting) bits.push("rewrite ~" + tok(tokens));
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

  // --- cold-send warning -------------------------------------------------------------------------
  // Enter or the Send button is held while the main half prices the send; then it goes on by clicking
  // Send, or waits behind the dialog. The message never leaves the box unless it is sent.
  // ponytail: only these two paths. Voice mode and other automatic sends are not held.
  var INPUT = '[data-testid="code-prompt-input"]', SEND = '[data-testid="code-prompt-send"]';
  var dialog = null, asking = false, replaying = false;

  function disabled(b) { return b.disabled || b.getAttribute("aria-disabled") === "true"; }
  // The composer around a node: the closest ancestor holding both the message box and a Send button.
  function composerOf(node) {
    for (var n = node; n && n.querySelector; n = n.parentElement) {
      var input = node.closest(INPUT) || n.querySelector(INPUT), send = n.querySelector(SEND);
      if (input && send) return { input: input, send: send, box: n };
    }
    return null;
  }
  // The app's "send with Ctrl+Enter" preference, read off the message box's React props.
  function plainEnterSends(node) {
    for (var f = fiberOf(node), i = 0; f && i < 30; f = f.return, i++) {
      var p = f.memoizedProps;
      if (p && typeof p.submitOnPlainEnter === "boolean") return p.submitOnPlainEnter;
    }
    return true;
  }
  function menuOpen(node) {
    return node.getAttribute("aria-expanded") === "true" || node.hasAttribute("aria-activedescendant") ||
      Array.prototype.some.call(document.querySelectorAll('[role="listbox"]'), visible);
  }

  function hold(e, c) {
    var id = openSessionId();
    if (replaying || !snap || !snap.warnCold || !id || disabled(c.send)) return;
    if (c.box.querySelector('[data-testid^="code-prompt-stop"]')) return; // a running turn keeps the cache
    if (c.input.textContent.trim() === "/clear") return;
    var s = snap.sessions[id];
    if (s && s.expiresAt > snap.now + (Date.now() - snapAt)) return; // known warm: no delay at all
    e.preventDefault();
    e.stopImmediatePropagation();
    if (asking || dialog) return;
    asking = true;
    var go = function () {
      if (openSessionId() !== id || !c.send.isConnected) return;
      replaying = true;
      try { c.send.click(); } finally { replaying = false; }
    };
    window.cdx.invoke("cache-warm", "cost", id).then(function (r) {
      asking = false;
      if (stopped || openSessionId() !== id) return;
      if (r && r.warn) ask(id, r, c, go); else go();
    }, function (err) { asking = false; warn("cost", String(err && err.message || err)); go(); });
  }
  function onKey(e) {
    if (e.key !== "Enter" || e.shiftKey || e.altKey || e.isComposing) return;
    var input = e.target && e.target.closest && e.target.closest(INPUT);
    if (!input || menuOpen(e.target)) return;
    if (!e.ctrlKey && !e.metaKey && !plainEnterSends(e.target)) return;
    var c = composerOf(e.target);
    if (c) hold(e, c);
  }
  function onClick(e) {
    var send = e.target && e.target.closest && e.target.closest(SEND);
    var c = send && composerOf(send);
    if (c) hold(e, c);
  }

  function span(ms) {
    var m = Math.floor(ms / 60000), h = Math.floor(m / 60);
    return h >= 48 ? Math.floor(h / 24) + " days" : (h ? h + " hr " : "") + (m % 60) + " min";
  }
  function closeDialog() { if (dialog) { dialog.remove(); dialog = null; } }
  function ask(id, r, c, go) {
    dialog = el("dialog", "cdx-cold");
    dialog.dataset.session = id;
    dialog.setAttribute("role", "alertdialog");
    var title = el("h2", null, "Send message?"), text = el("p", null,
      "Claude will re-read " + tok(r.context) + " of context, which costs about as much as " + tok(r.cost) + " input tokens. " +
      (r.coldMs === null ? "Cache status is unknown." : "The cache expired " + span(r.coldMs) + " ago."));
    title.id = "cdx-cold-title"; text.id = "cdx-cold-text";
    dialog.setAttribute("aria-labelledby", title.id);
    dialog.setAttribute("aria-describedby", text.id);
    var again = el("label", "cdx-cold-again"), box = el("input"), row2 = el("div", "cdx-cold-actions");
    box.type = "checkbox";
    again.append(box, el("span", null, "Don\u2019t ask again"));
    var cancel = el("button", "cdx-cold-cancel", "Cancel"), ok = el("button", "cdx-cold-ok", "Send anyway");
    cancel.type = ok.type = "button";
    cancel.autofocus = true;
    var done = function () { closeDialog(); c.input.focus(); };
    cancel.addEventListener("click", done);
    dialog.addEventListener("cancel", function (e) { e.preventDefault(); done(); }); // Esc
    dialog.addEventListener("keydown", function (e) { e.stopPropagation(); }); // the app's shortcuts stay out
    ok.addEventListener("click", function () {
      if (box.checked) {
        snap.warnCold = false;
        var fail = function (err) { warn("warnOff", String(err && err.message || err)); };
        window.cdx.invoke("cache-warm", "warnOff").catch(fail);
        window.cdx.setOption("cache-warm", "warnCold", false).catch(fail);
      }
      done();
      go();
    });
    row2.append(cancel, ok);
    dialog.append(title, text, again, row2);
    document.body.appendChild(dialog);
    dialog.showModal();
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
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("click", onClick, true);
  var folding = null;
  var observer = new MutationObserver(function () {
    folding = folding || setTimeout(function () { folding = null; collapsePokes(); }, 30);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true }); // a reply streams as text
  collapsePokes();
  window.__cdxCacheWarm = {
    stop: function () { stopped = true; clearInterval(pollTimer); clearInterval(tickTimer); observer.disconnect(); clearTimeout(folding); removePokes(); closeDialog(); window.removeEventListener("keydown", onKey, true); window.removeEventListener("click", onClick, true); if (row) row.remove(); },
    state: function () { return { id: openSessionId(), docked: !!(row && row.classList.contains("cdx-cw-docked")), mounted: !!(row && row.isConnected), snapshot: snap }; }
  };
})();
