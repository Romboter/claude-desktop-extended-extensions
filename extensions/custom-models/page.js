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
    function msg(e) { return String((e && e.message) || e); }
    function fail(why) {
      box.textContent = "";
      var w = el("div", "cmx"), b = el("button", "cdx-btn", "Try again");
      var t = el("div", "cdx-err", "Could not load the providers: " + why); t.setAttribute("role", "alert");
      b.addEventListener("click", load); w.appendChild(t); w.appendChild(b); box.appendChild(w);
    }
    function load() {
      return call("config-read").then(function (c) {
        if (!c || !c.providers) return fail((c && c.error) || "no answer");
        cfg = c; draw();
      }).catch(function (e) { fail(msg(e)); });
    }
    // One click, one request: the button shows what it is doing until the answer is in.
    function busy(b, label, work) {
      var idle = b.textContent;
      b.disabled = true; b.textContent = label;
      function done() { b.disabled = false; b.textContent = idle; }
      return work().then(done, function (e) { done(); note(msg(e), true); });
    }
    function onEnter(inputs, b) { inputs.forEach(function (i) { i.addEventListener("keydown", function (e) { if (e.key === "Enter") b.click(); }); }); }
    function addModels(p, ids) {
      var have = p.models.map(function (m) { return m.id; });
      // model-set on a listed model would reset what was edited for it
      var fresh = ids.filter(function (id) { return have.indexOf(id) < 0; });
      if (!fresh.length) { note("Every listed model is already added"); return Promise.resolve(); }
      var batch = fresh.slice(0, 50);
      return Promise.all(batch.map(function (id) { return call("model-set", p.id, { id: id }); })).then(function (rs) {
        var bad = rs.filter(function (r) { return r && r.ok === false; });
        var n = batch.length - bad.length;
        var more = fresh.length > batch.length ? " of " + fresh.length + ". Fetch again for the rest." : "";
        note("Added " + n + (n === 1 ? " model" : " models") + more + (bad.length ? ". Skipped " + bad.length + ": " + bad[0].error : ""), bad.length > 0);
        return load();
      });
    }
    function note(msg, bad) { ctx.toast(msg, !!bad); }
    function res(r, okMsg) { if (r && r.ok === false) { note(r.error || "failed", true); return false; } if (okMsg) note(okMsg); return true; }

    function providerCard(p) {
      var card = el("div", "cmx-card");
      var head = el("h3", "", p.id);
      if (p.locked) head.appendChild(el("span", "cdx-tag", "Read-only"));
      card.appendChild(head);
      if (p.locked) card.appendChild(el("div", "cdx-desc", "Set in claude-desktop-extra.jsonc. Edit that file to change it."));
      var url = input(p.baseUrl, "https://api.example.com/anthropic");
      var key = input("", p.noKey ? "Not needed" : p.keyOk ? "Saved. Type to replace it." : "Paste your API key", "password");
      var preset = el("select", "cdx-in");
      var none = el("option", "", "Custom"); none.value = ""; preset.appendChild(none);
      (cfg.presets || []).forEach(function (x) { var o = el("option", "", x.label || x.id); o.value = x.id; preset.appendChild(o); });
      preset.value = p.preset || "";
      preset.addEventListener("change", function () { var x = (cfg.presets || []).filter(function (q) { return q.id === preset.value; })[0]; if (x && x.baseUrl) url.value = x.baseUrl; });
      var nk = el("input"); nk.type = "checkbox"; nk.checked = p.noKey;
      var nkw = el("label", "cmx-chk"); nkw.appendChild(nk); nkw.appendChild(el("span", "", " This endpoint needs no key"));
      key.disabled = nk.checked;
      nk.addEventListener("change", function () { key.disabled = nk.checked; });
      if (p.locked) { url.readOnly = true; card.appendChild(field("Base URL", url)); }
      else { card.appendChild(field("Preset", preset)); card.appendChild(field("Base URL", url)); card.appendChild(field("API key", key)); card.appendChild(nkw); }

      var acts = el("div", "cmx-acts");
      function btn(t, fn, danger) { var b = el("button", "cdx-btn" + (danger ? " cdx-danger" : ""), t); b.type = "button"; b.addEventListener("click", function () { fn(b); }); acts.appendChild(b); return b; }
      var save = p.locked ? null : btn("Save", function (b) {
        busy(b, "Saving\u2026", function () {
          return call("provider-set", { id: p.id, baseUrl: url.value.trim(), apiKey: key.value.trim() || undefined, noKey: nk.checked, preset: preset.value || undefined })
            .then(function (r) {
              if (!res(r)) return;
              if (r && r.keyCleared) note("Saved. The key was removed because the address changed. Paste it again.", true);
              else note("Saved " + p.id);
              return load();
            });
        });
      });
      var test = btn("Test connection", function (b) {
        busy(b, "Testing\u2026", function () {
          return call("provider-test", p.id).then(function (r) { if (r && r.ok) note("Connection works"); else note((r && (r.error || ("HTTP " + r.status))) || "Connection failed", true); });
        });
      });
      var fetchBtn = btn("Fetch models", function (b) {
        busy(b, "Fetching\u2026", function () {
          return call("models-list", p.id).then(function (r) {
            if (!r || r.ok === false) return note((r && r.error) || "Could not fetch the models", true);
            var ids = (r.models || r.ids || []).map(function (m) { return typeof m === "string" ? m : m.id; });
            if (!ids.length) return note("The provider listed no models", true);
            return addModels(p, ids);
          });
        });
      });
      // both use what is saved, not what is typed
      function block(b, why) { b.disabled = !!why; b.title = why || ""; }
      var noKey = p.keyOk ? "" : "Save an API key first";
      block(test, noKey || (p.models.length ? "" : "Add a model first"));
      block(fetchBtn, noKey);
      if (save) [url, key, preset, nk].forEach(function (n) {
        n.addEventListener(n === preset || n === nk ? "change" : "input", function () { block(test, "Save your changes first"); block(fetchBtn, "Save your changes first"); });
      });
      if (!p.locked) {
        var armed = null;
        btn("Remove provider", function (b) {
          if (!armed) { b.textContent = "Click again to remove"; armed = setTimeout(function () { armed = null; b.textContent = "Remove provider"; }, 4000); return; }
          clearTimeout(armed); armed = null;
          busy(b, "Removing\u2026", function () { return call("provider-delete", p.id).then(function (r) { if (res(r, "Removed " + p.id)) return load(); }); });
        }, true);
      }
      card.appendChild(acts);
      // a disabled button's tooltip is easy to miss: say the reason in the card too
      if (noKey) card.appendChild(el("div", "cdx-desc", p.locked ? "No API key. Set it in claude-desktop-extra.jsonc." : "Paste an API key and save to test or fetch models."));

      card.appendChild(el("div", "cmx-sub", "Models"));
      if (!p.models.length) card.appendChild(el("div", "cdx-desc", "None yet. Add one below or use Fetch models."));
      p.models.forEach(function (m) {
        var r = el("div", "cmx-model");
        r.appendChild(el("span", "", m.name && m.name !== m.id ? m.name + "  (" + m.id + ")" : m.id));
        if (!p.locked) { var x = el("button", "cdx-link", "Remove"); x.setAttribute("aria-label", "Remove " + m.id); x.addEventListener("click", function () { busy(x, "Removing\u2026", function () { return call("model-delete", p.id, m.id).then(function (q) { if (res(q)) return load(); }); }); }); r.appendChild(x); }
        card.appendChild(r);
      });
      if (!p.locked) {
        var add = el("div", "cmx-add"), mi = input("", "Model ID, e.g. deepseek-chat"), mb = el("button", "cdx-btn", "Add model");
        mi.setAttribute("aria-label", "Model ID"); onEnter([mi], mb);
        mb.addEventListener("click", function () { if (!mi.value.trim()) return mi.focus(); busy(mb, "Adding\u2026", function () { return call("model-set", p.id, { id: mi.value.trim() }).then(function (q) { if (res(q)) return load(); }); }); });
        add.appendChild(mi); add.appendChild(mb); card.appendChild(add);
      }
      return card;
    }

    function draw() {
      box.textContent = "";
      var root = el("div", "cmx"); box.appendChild(root);
      root.appendChild(el("h2", "cdx-h2", "Providers"));
      if (!cfg.providers.length) root.appendChild(el("div", "cdx-desc", "No providers yet. Add one to list its models in the Code tab's model picker."));
      cfg.providers.forEach(function (p) { root.appendChild(providerCard(p)); });
      root.appendChild(el("h2", "cdx-h2", "Add a provider"));
      var add = el("div", "cmx-add"), id = input("", "Name, e.g. deepseek"), nu = input("", "Base URL, https://\u2026"), b = el("button", "cdx-btn", "Add provider");
      id.setAttribute("aria-label", "New provider name (letters, digits, - and _)"); nu.setAttribute("aria-label", "New provider base URL");
      onEnter([id, nu], b);
      b.addEventListener("click", function () {
        var v = id.value.trim(); if (!v) return id.focus();
        // provider-set also updates: an existing name would lose its address and key
        if (cfg.providers.some(function (p) { return p.id === v; })) return note("A provider named " + v + " already exists", true);
        busy(b, "Adding\u2026", function () { return call("provider-set", { id: v, baseUrl: nu.value.trim() }).then(function (r) { if (res(r)) return load(); }); });
      });
      add.appendChild(id); add.appendChild(nu); add.appendChild(b); root.appendChild(add);
      // the model list is filled in as the page loads it, so a change shows only after a reload
      var rl = el("button", "cdx-btn", "Reload the Code tab"); rl.title = "Reloads this page so the model picker lists the current models. Open sessions keep running."; rl.addEventListener("click", function () { location.reload(); }); root.appendChild(rl);
      root.appendChild(el("div", "cdx-desc", "Advanced options (headers, effort, agents) live in claude-desktop-extra.jsonc in the profile folder."));
    }
    box.textContent = "Loading providers\u2026";
    load();
  }

  var st = document.createElement("style");
  st.textContent = ".cmx .cdx-desc{padding:0}.cmx-acts .cdx-danger{margin-left:auto}.cmx .cdx-danger,.cmx .cdx-err{color:var(--cds-text-danger,#d33)}.cmx .cdx-err{margin-bottom:8px}.cmx>.cdx-btn{margin:8px 0}.cmx .cdx-btn:disabled,.cmx .cdx-in:disabled{opacity:.45;cursor:default}.cmx .cdx-link{flex:none}.cmx-card{border:1px solid var(--cds-border,rgba(128,128,128,.3));border-radius:10px;padding:14px;margin:10px 0}.cmx-card h3{display:flex;align-items:center;gap:8px;margin:0 0 4px;font-size:14px;font-weight:600;overflow-wrap:anywhere}.cmx-f{display:flex;flex-direction:column;gap:4px;margin:8px 0}.cmx-f span,.cmx-sub{font-size:12px;opacity:.7}.cmx-sub{margin:12px 0 4px}.cmx-acts,.cmx-add{display:flex;gap:8px;margin:10px 0;flex-wrap:wrap}.cmx-add .cdx-in{flex:1}.cmx-model{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:4px 0;overflow-wrap:anywhere}.cmx-chk{display:block;margin:6px 0}";
  document.head.appendChild(st);
  (window.__cdxSettingsPages = window.__cdxSettingsPages || {})[EXT] = render;
  window.dispatchEvent(new Event("cdx-settings-pages"));
})();
