/* custom-models provider editor: registers its page in Extensions -> custom-models. */
(function () {
  "use strict";
  var EXT = "custom-models";
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function call(ch) { return window.cdx.invoke.apply(window.cdx, [EXT, "call", "cdb-cm:" + ch].concat([].slice.call(arguments, 1))); }
  function field(label, node) { var w = el("label", "cmx-f"); w.appendChild(el("span", "", label)); w.appendChild(node); return w; }
  function input(v, ph, type) { var i = el("input", "cdx-in"); i.value = v || ""; i.placeholder = ph || ""; if (type) i.type = type; return i; }

  function render(box, ctx) {
    var cfg = null;
    function load() { return call("config-read").then(function (c) { cfg = c; draw(); }, function (e) { box.textContent = String((e && e.message) || e); }); }
    function note(msg, bad) { ctx.toast(msg, !!bad); }
    function res(r, okMsg) { if (r && r.ok === false) { note(r.error || "failed", true); return false; } if (okMsg) note(okMsg); return true; }

    function providerCard(p) {
      var card = el("div", "cmx-card");
      card.appendChild(el("h3", "", p.id + (p.locked ? "  (set in claude-desktop-extra.jsonc, read-only)" : "")));
      var url = input(p.baseUrl, "https://api.example.com/anthropic");
      var key = input("", p.noKey ? "needs no key" : p.keyOk ? "key saved - type to replace" : "API key", "password");
      var preset = el("select", "cdx-in");
      var none = el("option", "", "Custom"); none.value = ""; preset.appendChild(none);
      (cfg.presets || []).forEach(function (x) { var o = el("option", "", x.label || x.id); o.value = x.id; preset.appendChild(o); });
      preset.value = p.preset || "";
      preset.addEventListener("change", function () { var x = (cfg.presets || []).filter(function (q) { return q.id === preset.value; })[0]; if (x && x.baseUrl) url.value = x.baseUrl; });
      var nk = el("input"); nk.type = "checkbox"; nk.checked = p.noKey;
      [url, key, preset, nk].forEach(function (n) { n.disabled = p.locked; });
      card.appendChild(field("Preset", preset)); card.appendChild(field("Base URL", url)); card.appendChild(field("API key", key));
      var nkw = el("label", "cmx-chk"); nkw.appendChild(nk); nkw.appendChild(el("span", "", " This endpoint needs no key")); card.appendChild(nkw);

      var acts = el("div", "cmx-acts");
      function btn(t, fn, danger) { var b = el("button", "cdx-btn" + (danger ? " cdx-danger" : ""), t); b.addEventListener("click", fn); acts.appendChild(b); return b; }
      if (!p.locked) {
        btn("Save", function () {
          call("provider-set", { id: p.id, baseUrl: url.value.trim(), apiKey: key.value.trim() || undefined, noKey: nk.checked, preset: preset.value || undefined })
            .then(function (r) { if (res(r, "Saved " + p.id)) load(); });
        });
      }
      btn("Test connection", function () {
        call("provider-test", p.id).then(function (r) { if (r && r.ok) note("Connection works"); else note((r && (r.error || ("HTTP " + r.status))) || "failed", true); });
      });
      btn("Fetch models", function () {
        call("models-list", p.id).then(function (r) {
          if (!r || r.ok === false) return note((r && r.error) || "failed", true);
          var ids = (r.models || r.ids || []).map(function (m) { return typeof m === "string" ? m : m.id; });
          if (!ids.length) return note("The provider listed no models", true);
          Promise.all(ids.slice(0, 50).map(function (id) { return call("model-set", p.id, { id: id }); })).then(function () { note("Added " + ids.length + " model(s)"); load(); });
        });
      });
      if (!p.locked) btn("Remove provider", function () {
        if (!confirm("Remove provider " + p.id + "?")) return;
        call("provider-delete", p.id).then(function (r) { if (res(r, "Removed")) load(); });
      }, true);
      card.appendChild(acts);

      card.appendChild(el("div", "cmx-sub", "Models"));
      if (!p.models.length) card.appendChild(el("div", "cdx-desc", "None yet. Add one below or use Fetch models."));
      p.models.forEach(function (m) {
        var r = el("div", "cmx-model");
        r.appendChild(el("span", "", m.name && m.name !== m.id ? m.name + "  (" + m.id + ")" : m.id));
        if (!p.locked) { var x = el("button", "cdx-link", "Remove"); x.addEventListener("click", function () { call("model-delete", p.id, m.id).then(function (q) { if (res(q)) load(); }); }); r.appendChild(x); }
        card.appendChild(r);
      });
      if (!p.locked) {
        var add = el("div", "cmx-add"), mi = input("", "model id, e.g. deepseek-chat"), mb = el("button", "cdx-btn", "Add model");
        mb.addEventListener("click", function () { if (!mi.value.trim()) return; call("model-set", p.id, { id: mi.value.trim() }).then(function (q) { if (res(q)) load(); }); });
        add.appendChild(mi); add.appendChild(mb); card.appendChild(add);
      }
      return card;
    }

    function draw() {
      box.textContent = "";
      box.appendChild(el("h2", "cdx-h2", "Providers"));
      if (!cfg.providers.length) box.appendChild(el("div", "cdx-desc", "No providers yet. Add one to list its models in the Code tab's model picker."));
      cfg.providers.forEach(function (p) { box.appendChild(providerCard(p)); });
      var add = el("div", "cmx-add"), id = input("", "new provider id (letters, digits, - _)"), nu = input("", "base URL, https://..."), b = el("button", "cdx-btn", "Add provider");
      b.addEventListener("click", function () {
        var v = id.value.trim(); if (!v) return;
        call("provider-set", { id: v, baseUrl: nu.value.trim() }).then(function (r) { if (res(r)) load(); });
      });
      add.appendChild(id); add.appendChild(nu); add.appendChild(b); box.appendChild(add);
      // the model list is filled in as the page loads it, so a change shows only after a reload
      var rl = el("button", "cdx-btn", "Reload the Code tab"); rl.title = "Reloads this page so the model picker lists the current models. Open sessions keep running."; rl.addEventListener("click", function () { location.reload(); }); box.appendChild(rl);
      box.appendChild(el("div", "cdx-desc", "Advanced options (headers, effort, agents) live in claude-desktop-extra.jsonc in the profile folder."));
    }
    load();
  }

  var st = document.createElement("style");
  st.textContent = ".cmx-card{border:1px solid var(--border-300,rgba(128,128,128,.3));border-radius:10px;padding:14px;margin:10px 0}.cmx-card h3{margin:0 0 8px;font-size:14px}.cmx-f{display:flex;flex-direction:column;gap:4px;margin:8px 0}.cmx-f span,.cmx-sub{font-size:12px;opacity:.7}.cmx-sub{margin:12px 0 4px}.cmx-acts,.cmx-add{display:flex;gap:8px;margin:10px 0;flex-wrap:wrap}.cmx-add .cdx-in{flex:1}.cmx-model{display:flex;justify-content:space-between;padding:4px 0}.cmx-chk{display:block;margin:6px 0}";
  document.head.appendChild(st);
  (window.__cdxSettingsPages = window.__cdxSettingsPages || {})[EXT] = render;
  window.dispatchEvent(new Event("cdx-settings-pages"));
})();
