import { reportHealth } from "../../shared/health.js";
/*
 * system-info page: the System section (CPU, Memory, Disk) in the Code session side
 * panel. Ported from the claude-desktop-extra fork. Runs with __CDX_OPTS = { enabled,
 * unit: "F" | "C" }; a run with enabled:false removes everything an earlier run added.
 * Samples come from the main half through window.cdx.invoke("system-info", "sample", folder).
 *
 * The panel is remote claude.ai code. Anchors: the card wrappers [data-rail-card]
 * (environment, pullRequests = Changes, connectors), with the section titles as a
 * fallback, and the Environment folder row (span[aria-label] parent + span.truncate
 * name). A missed anchor logs one "[cdx-system-info] anchor:<key>" warning and leaves
 * the panel alone.
 */
(function () {
  "use strict";
  var OPTS = typeof __CDX_OPTS === "object" && __CDX_OPTS ? __CDX_OPTS : { enabled: false };
  var prev = window.__cdxSystemInfo;
  if (prev && typeof prev.stop === "function") { try { prev.stop(); } catch (e) {} }
  window.__cdxSystemInfo = null;
  if (OPTS.enabled !== true) return;

  var UNIT = OPTS.unit === "C" ? "C" : "F";
  var POLL_MS = 2000;
  var CARD = "cdx-system-info";
  var KEY_COLLAPSED = "cdx-system-info-collapsed";
  var KEY_MORE = "cdx-system-info-more";
  var KEY_POS = "cdx-system-info-pos";
  var DEG = "\u00b0", DOT = " \u00b7 ", DASH = "\u2014";
  var AMBER = "var(--cds-text-warning,#b7791f)";
  var NS = "http://www.w3.org/2000/svg";
  var ICONS = {
    cpu: "M8 2.5v3M12 2.5v3M8 14.5v3M12 14.5v3M2.5 8h3M2.5 12h3M14.5 8h3M14.5 12h3",
    mem: "M5.5 8.5v2M8.5 8.5v2M11.5 8.5v2M14.5 8.5v2M5 13v2M8.5 13v2M11.5 13v2M15 13v2",
    disk: "M2.5 11h15"
  };

  var warned = {};
  function warn(key, msg) {
    if (warned[key]) return;
    warned[key] = true;
    try { console.warn("[cdx-system-info] " + key + ": " + msg); } catch (e) {}
  }
  function store(key, val) {
    try { if (val === undefined) return window.localStorage.getItem(key) === "1"; window.localStorage.setItem(key, val ? "1" : "0"); } catch (e) {}
    return false;
  }

  // Saved place: how many visible cards come before ours (null = after Changes).
  function loadPos() {
    try { var v = window.localStorage.getItem(KEY_POS); return v === null || v === "" || isNaN(+v) ? null : Math.max(0, +v | 0); } catch (e) { return null; }
  }
  function savePos(n) { try { window.localStorage.setItem(KEY_POS, String(n)); } catch (e) {} }
  var pos = loadPos();
  var justDragged = false;
  var collapsed = store(KEY_COLLAPSED);
  var more = store(KEY_MORE);
  var data = null;
  var fails = 0; // consecutive failed polls
  var wrap = null, refs = null;
  var timer = null, inflight = 0, observer = null, pending = null, lastEnsure = 0, buildFailedAt = 0;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function routeOk() {
    var p = document.documentElement.getAttribute("data-cdx-test-path") || location.pathname || "";
    return /\/local_[A-Za-z0-9_-]+/.test(p);
  }

  function titledSection(title) {
    var spans = document.querySelectorAll("section[data-rail-section] button[aria-expanded] > span.shrink-0");
    for (var i = 0; i < spans.length; i++) {
      if ((spans[i].textContent || "").trim() === title) return spans[i].closest("section");
    }
    return null;
  }
  // By card id first (the same in every UI language), then by English title.
  function railSection(card, title) {
    return document.querySelector('[data-rail-card="' + card + '"] section[data-rail-section]') || titledSection(title);
  }
  function cardOf(section) {
    return section ? (section.closest("[data-rail-card]") || section.parentElement) : null;
  }

  // The card our section follows: Changes ("pullRequests"), else Environment
  // when upstream hides Changes (no repository) or it is gone.
  function anchor() {
    var env = railSection("environment", "Environment");
    if (!env) return null;
    var changes = document.querySelector('[data-rail-card="pullRequests"]') || cardOf(titledSection("Changes"));
    if (changes && getComputedStyle(changes).display !== "none") return changes;
    if (!changes) warn("anchor:changes", "no Changes card; the System section follows Environment");
    return cardOf(env);
  }

  function folder() {
    var env = railSection("environment", "Environment");
    var label = env && env.querySelector('button span[aria-label^="~"], button span[aria-label^="/"]');
    if (!label) { warn("anchor:folder", "no folder row in Environment; disk use is for the home folder"); return ""; }
    var btn = label.closest("button");
    var name = btn && btn.querySelector("span.truncate");
    var parent = label.getAttribute("aria-label") || "";
    var leaf = name ? (name.textContent || "").trim() : "";
    return leaf ? parent.replace(/\/+$/, "") + "/" + leaf : parent;
  }

  // --- formatting --------------------------------------------------------------
  function gib(bytes) {
    var g = bytes / 1073741824;
    return g >= 100 ? String(Math.round(g)) : g.toFixed(1);
  }
  function temp(c) {
    return UNIT === "C" ? Math.round(c) + DEG + "C" : Math.round(c * 9 / 5 + 32) + DEG + "F";
  }
  function model(s) {
    return String(s || "").replace(/\((R|TM|C)\)/gi, "").replace(/\bCPU\b/g, "").replace(/\s+/g, " ").trim();
  }
  function level(node, pct) {
    node.classList.toggle("text-danger", pct >= 95);
    node.style.color = pct >= 85 && pct < 95 ? AMBER : "";
  }
  function paint(fill, pct) {
    fill.style.width = Math.max(0, Math.min(100, pct)) + "%";
    level(fill, pct);
    fill.style.opacity = pct >= 85 ? "1" : ".75";
  }

  // --- building ------------------------------------------------------------------
  function icon(kind) {
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("width", "20"); svg.setAttribute("height", "20"); svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.4");
    svg.setAttribute("aria-hidden", "true");
    function add(tag, attrs) {
      var n = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      svg.appendChild(n);
    }
    if (kind === "cpu") { add("rect", { x: "5.5", y: "5.5", width: "9", height: "9", rx: "1.5" }); add("rect", { x: "8", y: "8", width: "4", height: "4", rx: "0.5" }); }
    if (kind === "mem") add("rect", { x: "2.5", y: "6", width: "15", height: "7", rx: "1" });
    if (kind === "disk") add("rect", { x: "2.5", y: "5", width: "15", height: "10", rx: "2" });
    add("path", { d: ICONS[kind] });
    var box = el("span", "flex size-5 shrink-0 items-center justify-center text-secondary");
    box.appendChild(svg);
    return box;
  }

  function bar(height) {
    var track = el("div", "text-secondary");
    track.style.cssText = "height:" + height + "px;border-radius:" + height / 2 + "px;overflow:hidden;" +
      "background:color-mix(in srgb, currentColor 12%, transparent)";
    var fill = el("div");
    fill.style.cssText = "height:100%;width:0;background:currentColor;opacity:.75";
    track.appendChild(fill);
    return { track: track, fill: fill };
  }

  function line(text) {
    var n = el("div", "text-footnote text-secondary tabular-nums", text);
    n.style.lineHeight = "18px";
    return n;
  }

  function metric(kind, name) {
    var row = el("div", "flex w-full min-w-0");
    row.setAttribute("data-cdx-system-metric", kind);
    row.style.cssText = "gap:10px;padding:6px 8px";
    row.appendChild(icon(kind));
    var col = el("div", "flex min-w-0 flex-col");
    col.style.cssText = "flex:1;gap:6px";
    var head = el("div", "flex text-body text-primary");
    head.style.cssText = "align-items:baseline;gap:8px;line-height:20px";
    head.style.whiteSpace = "nowrap";
    var label = el("span", "shrink-0", name); label.style.flex = "1 0 auto";
    var detail = el("span", "min-w-0 truncate text-footnote text-secondary tabular-nums", "");
    var pct = el("span", "tabular-nums", DASH);
    head.appendChild(label); head.appendChild(detail); head.appendChild(pct);
    var b = bar(4);
    var extra = el("div", "flex flex-col");
    extra.setAttribute("data-cdx-system-detail", kind);
    extra.style.cssText = "gap:4px;padding-top:4px";
    col.appendChild(head); col.appendChild(b.track); col.appendChild(extra);
    row.appendChild(col);
    return { row: row, detail: detail, pct: pct, fill: b.fill, extra: extra };
  }

  // A header cloned from an upstream section (Connectors, else Environment) so
  // it keeps upstream's type, chevron and summary styles. cloneNode copies no
  // React props, so upstream's handlers never see clicks on it.
  function header(template) {
    var top = template.firstElementChild.cloneNode(true);
    Array.prototype.forEach.call(top.querySelectorAll("[id], [aria-controls], [aria-describedby]"), function (n) {
      n.removeAttribute("id"); n.removeAttribute("aria-controls"); n.removeAttribute("aria-describedby");
    });
    top.removeAttribute("id");
    // Keep upstream's grip and hit area for the look; drop its dnd-kit wiring (our own drag below).
    var grip = top.querySelector("[data-rail-grip]");
    var grab = top.querySelector("[data-rail-grab]");
    if (grip) { grip.removeAttribute("aria-roledescription"); grip.setAttribute("aria-label", "Reorder System"); }
    var btn = top.querySelector("button[aria-expanded]");
    var title = btn && btn.querySelector("span.shrink-0");
    var chevron = btn && btn.querySelector('[data-cds="Icon"]');
    var summary = btn && btn.querySelector("span.ms-auto");
    if (!btn || !title || !summary) return null;
    title.textContent = "System";
    btn.removeAttribute("data-panel-open");
    var chevronBase = chevron ? chevron.className.replace(/(^|\s)(reveal-on-hover|-rotate-90|page-rtl:rotate-90|forced-colors:overflow-clip)(?=\s|$)/g, " ").replace(/\s+/g, " ").trim() : "";
    var summaryBase = summary.className.replace(/(^|\s)invisible(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
    return { node: top, grip: grip, grab: grab, btn: btn, chevron: chevron, chevronBase: chevronBase, summary: summary, summaryBase: summaryBase };
  }

  function build() {
    var templates = [railSection("connectors", "Connectors"), railSection("environment", "Environment")];
    var template = null, h = null;
    for (var t = 0; t < templates.length && !h; t++) {
      template = templates[t];
      h = template && template.firstElementChild ? header(template) : null;
    }
    if (!h) {
      warn("anchor:header", "no section header to copy; the System section is not shown");
      if (document.querySelector("section[data-rail-section]")) reportHealth("system-info", "broken", "no section header to copy, so the System section is not shown");
      return null;
    }
    reportHealth("system-info", "ok");
    var moreTemplate = null;
    var buttons = document.querySelectorAll("section[data-rail-section] button");
    for (var i = 0; i < buttons.length; i++) {
      var t = (buttons[i].textContent || "").trim();
      if (t === "Show more" || t === "Show less") { moreTemplate = buttons[i]; break; }
    }

    var cardClass = ((cardOf(template) && cardOf(template).className) || "relative flex-col contents").replace(/(^|\s)(hidden|bg-page|outline-fill-accent)(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
    var card = el("div", cardClass);
    card.setAttribute("data-rail-card", CARD);
    card.setAttribute("data-cdx-system-info", "");
    var section = el("section", template.className.replace(/(^|\s)pb-sm(?=\s|$)/g, " ").replace(/\s+/g, " ").trim());
    section.setAttribute("data-rail-section", "");
    section.setAttribute("aria-label", "System");
    var panel = el("div", "flex flex-col pt-1 px-sm");
    panel.setAttribute("data-cdx-system-panel", "");

    var cpu = metric("cpu", "CPU"), mem = metric("mem", "Memory"), disk = metric("disk", "Disk");
    var cores = el("div", "flex");
    cores.setAttribute("data-cdx-system-cores", "");
    cores.style.cssText = "align-items:flex-end;gap:3px;height:20px";
    cores.setAttribute("role", "img");
    var cpuModel = line(""), cpuLoad = line(""), cpuTemp = line("");
    cpuTemp.setAttribute("data-cdx-system-temp", "");
    cpu.extra.appendChild(cores); cpu.extra.appendChild(cpuModel); cpu.extra.appendChild(cpuLoad); cpu.extra.appendChild(cpuTemp);
    var memAvail = line("");
    var swapHead = line(""); swapHead.className += " flex"; swapHead.style.gap = "8px";
    var swapName = el("span", "", "Swap"); swapName.style.flex = "1";
    var swapVal = el("span", "", "");
    swapHead.appendChild(swapName); swapHead.appendChild(swapVal);
    var swapBar = bar(3);
    mem.extra.appendChild(memAvail); mem.extra.appendChild(swapHead); mem.extra.appendChild(swapBar.track);
    var diskSize = line("");
    disk.extra.appendChild(diskSize);
    var foot = line("Could not read system usage. Retrying.");
    foot.setAttribute("role", "status");
    foot.style.padding = "4px 8px 2px 38px";
    var moreBtn = el("button", moreTemplate ? moreTemplate.className : "flex min-h-list-row w-full min-w-0 items-center px-sm text-start text-secondary hover:text-primary rounded");
    moreBtn.type = "button";
    moreBtn.setAttribute("data-cdx-system-more", "");
    var moreLabel = el("span", "min-w-0 truncate", "Show more");
    moreBtn.appendChild(moreLabel);

    [cpu.row, mem.row, disk.row, foot, moreBtn].forEach(function (n) { panel.appendChild(n); });
    section.appendChild(h.node);
    section.appendChild(panel);
    card.appendChild(section);

    [h.grip, h.grab].forEach(function (n) { if (n) n.addEventListener("pointerdown", startDrag); });
    if (h.grip) h.grip.addEventListener("keydown", gripKey);
    h.btn.addEventListener("click", function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (justDragged) { justDragged = false; return; }
      collapsed = !collapsed; store(KEY_COLLAPSED, collapsed); render();
    });
    moreBtn.addEventListener("click", function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      more = !more; store(KEY_MORE, more); render(); if (more) tick();
    });

    refs = {
      section: section, base: section.className, h: h, panel: panel, cpu: cpu, mem: mem, disk: disk, cores: cores,
      cpuModel: cpuModel, cpuLoad: cpuLoad, cpuTemp: cpuTemp, memAvail: memAvail, swapHead: swapHead, swapVal: swapVal,
      swapBar: swapBar, diskSize: diskSize, foot: foot, moreBtn: moreBtn, moreLabel: moreLabel
    };
    return card;
  }

  // --- rendering -------------------------------------------------------------------
  // style.display, not the hidden attribute: upstream's .flex utility outranks [hidden].
  function show(n, on) { n.style.display = on ? "" : "none"; }

  function render() {
    if (!refs) return;
    var r = refs, d = data;
    r.section.className = r.base + (collapsed ? "" : " pb-sm");
    r.section.toggleAttribute("data-open", !collapsed);
    r.section.toggleAttribute("data-closed", collapsed);
    r.h.btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    if (r.h.chevron) r.h.chevron.className = r.h.chevronBase + (collapsed ? " -rotate-90 page-rtl:rotate-90 forced-colors:overflow-clip" : " reveal-on-hover");
    r.h.summary.className = r.h.summaryBase + (collapsed ? "" : " invisible");
    r.h.summary.setAttribute("aria-hidden", collapsed ? "false" : "true");
    show(r.panel, !collapsed);
    [r.cpu.extra, r.mem.extra, r.disk.extra].forEach(function (n) { show(n, more); });
    var failed = fails >= (d ? 3 : 1); // old numbers survive a missed poll or two
    show(r.foot, failed);
    r.moreBtn.setAttribute("aria-expanded", more ? "true" : "false");
    r.moreLabel.textContent = more ? "Show less" : "Show more";

    if (!d) { r.h.summary.textContent = failed ? "Not available" : ""; return; }
    var dk = d.disk; // null when the folder's file system did not answer in time
    r.h.summary.textContent = "CPU " + d.cpu.pct + "%" + DOT + "Mem " + Math.round(100 * d.mem.used / d.mem.total) + "%" + DOT + "Disk " + (dk ? dk.pct + "%" : DASH);

    var memPct = Math.round(100 * d.mem.used / d.mem.total);
    r.cpu.detail.textContent = d.cpu.load ? "load " + d.cpu.load[0].toFixed(2) : "";
    r.cpu.pct.textContent = d.cpu.pct + "%"; level(r.cpu.pct, d.cpu.pct); paint(r.cpu.fill, d.cpu.pct);
    r.mem.detail.textContent = gib(d.mem.used) + " / " + gib(d.mem.total) + " GiB";
    r.mem.pct.textContent = memPct + "%"; level(r.mem.pct, memPct); paint(r.mem.fill, memPct);
    r.mem.detail.title = r.mem.detail.textContent;
    r.disk.detail.textContent = dk ? gib(dk.free) + " GiB free" : "";
    r.disk.detail.title = r.disk.detail.textContent;
    r.disk.pct.textContent = dk ? dk.pct + "%" : DASH; level(r.disk.pct, dk ? dk.pct : 0); paint(r.disk.fill, dk ? dk.pct : 0);

    if (!more) return;
    var per = d.cpu.perCore || [];
    while (r.cores.childElementCount > per.length) r.cores.lastChild.remove();
    while (r.cores.childElementCount < per.length) {
      var t = bar(20).track;
      t.style.cssText += ";flex:1;max-width:6px;height:20px;border-radius:1px;display:flex;align-items:flex-end";
      t.firstChild.style.cssText = "width:100%;height:0;background:currentColor;opacity:.75";
      r.cores.appendChild(t);
    }
    r.cores.setAttribute("aria-label", "Use per thread: " + per.join("%, ") + "%");
    r.cores.title = r.cores.getAttribute("aria-label");
    per.forEach(function (p, i) {
      var f = r.cores.children[i].firstChild;
      f.style.height = Math.max(p, 5) + "%";
      level(f, p);
    });
    r.cpuModel.textContent = d.cpu.threads + " threads" + (model(d.cpu.model) ? DOT + model(d.cpu.model) : "");
    show(r.cpuLoad, !!d.cpu.load);
    r.cpuLoad.textContent = d.cpu.load ? "Load average " + d.cpu.load.map(function (v) { return v.toFixed(2); }).join(DOT) : "";
    show(r.cpuTemp, typeof d.cpu.tempC === "number");
    r.cpuTemp.textContent = typeof d.cpu.tempC === "number" ? "Temperature " + temp(d.cpu.tempC) : "";
    r.memAvail.textContent = "Available " + gib(d.mem.available) + " GiB" + (typeof d.mem.cache === "number" ? DOT + "Cache " + gib(d.mem.cache) + " GiB" : "");
    var hasSwap = d.mem.swapTotal > 0;
    show(r.swapHead, hasSwap); show(r.swapBar.track, hasSwap);
    if (hasSwap) {
      var swapPct = Math.round(100 * d.mem.swapUsed / d.mem.swapTotal);
      r.swapVal.textContent = gib(d.mem.swapUsed) + " / " + gib(d.mem.swapTotal) + " GiB" + DOT + swapPct + "%";
      paint(r.swapBar.fill, swapPct);
    }
    r.diskSize.textContent = dk ? gib(dk.used) + " GiB used" + DOT + gib(dk.total) + " GiB size" : "Disk did not answer in time";
  }

  // --- data ------------------------------------------------------------------------
  // inflight = start time of the poll still waiting; one that never answers
  // stops blocking new polls after 8 s.
  function tick() {
    if (!wrap || !wrap.isConnected || document.visibilityState !== "visible") return;
    if (inflight && Date.now() - inflight < 8000) return;
    if (inflight) warn("stalled", "a poll did not answer in 8 s");
    var api = window.cdx;
    if (!api || typeof api.invoke !== "function") { warn("bridge", "window.cdx.invoke is missing"); return; }
    var mine = inflight = Date.now();
    var p;
    try { p = api.invoke("system-info", "sample", folder()); } catch (e) { inflight = 0; return; }
    Promise.resolve(p).then(function (res) {
      if (inflight === mine) inflight = 0;
      if (!res || res.ok !== true) { if (!res || res.error !== "window hidden") { warn("sample", (res && res.error) || "no answer"); fails++; render(); } return; }
      fails = 0;
      data = res;
      render();
    }, function (err) {
      if (inflight === mine) inflight = 0;
      warn("sample", String((err && err.message) || err));
      fails++; render();
    });
  }

  // --- placement -------------------------------------------------------------------
  function remove() {
    if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
  }

  // The other cards that are on screen (upstream leaves empty data-rail-slot-off placeholders).
  function cards() {
    var all = document.querySelectorAll("[data-rail-card]"), out = [];
    for (var i = 0; i < all.length; i++) {
      var c = all[i];
      if (c === wrap || c.hasAttribute("data-rail-slot-off") || getComputedStyle(c).display === "none") continue;
      out.push(c);
    }
    return out;
  }

  // Where our card goes: {parent, ref} to insertBefore, or null.
  function slot() {
    var list = pos === null ? [] : cards();
    var a = list.length ? null : anchor();
    if (!list.length && !a) return null;
    var ref = list.length ? (pos >= list.length ? list[list.length - 1].nextSibling : list[pos]) : a.nextSibling;
    var parent = list.length ? (pos >= list.length ? list[list.length - 1] : list[pos]).parentNode : a.parentNode;
    while (ref && ref === wrap) ref = ref.nextSibling;
    return { parent: parent, ref: ref };
  }

  function setPos(n) {
    pos = Math.max(0, n); savePos(pos);
    ensure();
  }

  function startDrag(ev) {
    if (ev.button !== 0 || !wrap) return;
    var handle = ev.currentTarget, y0 = ev.clientY, moving = false, to = 0, line = null;
    try { handle.setPointerCapture(ev.pointerId); } catch (e) {}
    function target(y) {
      var list = cards(), n = 0;
      for (var i = 0; i < list.length; i++) { var r = list[i].getBoundingClientRect(); if (y > r.top + r.height / 2) n = i + 1; }
      return { n: n, list: list };
    }
    function move(e) {
      if (!moving && Math.abs(e.clientY - y0) < 4) return;
      if (!moving) { moving = true; line = el("div"); line.style.cssText = "position:fixed;height:2px;border-radius:1px;background:var(--cds-text-primary,#d97757);pointer-events:none;z-index:9999"; document.body.appendChild(line); document.body.style.userSelect = "none"; }
      var t = target(e.clientY); to = t.n;
      if (!t.list.length) { line.style.display = "none"; return; }
      var ref = t.list[Math.min(to, t.list.length - 1)].getBoundingClientRect();
      line.style.display = "";
      line.style.left = ref.left + "px"; line.style.width = ref.width + "px";
      line.style.top = (to >= t.list.length ? ref.bottom : ref.top) - 1 + "px";
    }
    function end(e, cancel) {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", cancelUp);
      try { handle.releasePointerCapture(ev.pointerId); } catch (x) {}
      document.body.style.userSelect = "";
      if (line) line.remove();
      if (moving) { justDragged = true; setTimeout(function () { justDragged = false; }, 0); if (!cancel) setPos(to); }
    }
    function up(e) { end(e, false); }
    function cancelUp(e) { end(e, true); }
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", cancelUp);
  }

  // Keyboard: Up and Down on the grip move the card one place.
  function gripKey(ev) {
    if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
    ev.preventDefault();
    var list = cards(), cur = 0;
    for (var i = 0; i < list.length; i++) if (list[i].compareDocumentPosition(wrap) & 4) cur = i + 1;
    setPos(cur + (ev.key === "ArrowDown" ? 1 : -1));
  }

  function ensure() {
    lastEnsure = Date.now();
    if (!routeOk()) { remove(); return; }
    var sl = slot();
    if (!sl || !sl.parent) { remove(); return; }
    if (wrap && wrap.isConnected && wrap.parentNode === sl.parent && wrap.nextSibling === sl.ref) return;
    if (!wrap) {
      // A failed build (no header to copy) is retried at most every 5 s.
      if (Date.now() - buildFailedAt < 5000) return;
      wrap = build();
      if (!wrap) { buildFailedAt = Date.now(); return; }
      render();
    }
    sl = slot();
    if (sl && sl.parent) sl.parent.insertBefore(wrap, sl.ref);
    tick();
  }

  function schedule() {
    if (pending) return;
    var delay = Math.max(0, 250 - (Date.now() - lastEnsure));
    pending = setTimeout(function () { pending = null; ensure(); }, delay);
  }

  function onVisibility() { if (document.visibilityState === "visible") tick(); }

  observer = new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      if (!wrap || !wrap.contains(records[i].target)) { schedule(); return; }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("visibilitychange", onVisibility);
  timer = setInterval(tick, POLL_MS);
  ensure();

  window.__cdxSystemInfo = {
    stop: function () {
      clearInterval(timer);
      if (pending) clearTimeout(pending);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      remove();
      wrap = null; refs = null;
    },
    tick: tick,
    ensure: ensure
  };
})();
