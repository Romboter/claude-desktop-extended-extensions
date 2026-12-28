"use strict";
/*
 * custom-shortcuts main: key bindings for Voice mode, New voice chat, Read aloud,
 * Send now, Cancel Quick write and Stop Computer Use. `claude-desktop --trigger-shortcut <action>` runs one too. Ported from the claude-desktop-extra fork. Bindings come from the extension
 * options (Settings -> Extensions -> Custom Shortcuts); an empty accelerator leaves that
 * action unbound. Option changes apply after a restart.
 *
 * In-app keys are matched in webContents "before-input-event" (layout aware); a "global"
 * scope also registers an Electron globalShortcut. The page half (page.js) clicks the
 * actual buttons through window.__cdxCustomShortcuts.trigger().
 */
var ACTIONS = [
  { id: "voiceMode", title: "Voice mode in current chat", focusWindow: true },
  { id: "newVoiceChat", title: "New voice chat", focusWindow: true },
  { id: "readAloud", title: "Read aloud latest reply", focusWindow: false },
  { id: "sendNow", title: "Send queued message now", focusWindow: false },
  // these two run here, never in the page, while another app has the focus: the key is always global
  { id: "cancelQuickWrite", title: "Cancel Quick write", focusWindow: false, globalOnly: true },
  // Claude works in other apps then
  { id: "stopComputerUse", title: "Stop Computer Use", focusWindow: false, globalOnly: true }
];
var ALLOWED_ORIGINS = ["https://claude.ai", "https://preview.claude.ai", "https://claude.com", "https://preview.claude.com", "app://localhost"];

function isEligibleUrl(raw) {
  var s = String(raw || "");
  try {
    var u = new URL(s);
    var o = u.origin;
    if (!o || o === "null") o = u.protocol + "//" + u.host;
    if (ALLOWED_ORIGINS.indexOf(o) < 0) return false;
  } catch (e) { return false; }
  if (/^app:\/\/localhost\/setup-desktop-3p(?:[\/?#]|$)/i.test(s)) return false;
  if (/quick_window\/quick-window\.html(?:[?#]|$)/i.test(s)) return false;
  return true;
}

// --- Accelerator normalization and validation ----------------------------

var MOD_ALIASES = {
  ctrl: "Ctrl",
  control: "Ctrl",
  commandorcontrol: "Ctrl",
  cmdorctrl: "Ctrl",
  alt: "Alt",
  option: "Alt",
  shift: "Shift",
  super: "Super",
  meta: "Super",
  command: "Super",
  cmd: "Super"
};

var NAMED_KEY_ALIASES = {
  space: "Space",
  tab: "Tab",
  backspace: "Backspace",
  delete: "Delete",
  del: "Delete",
  insert: "Insert",
  enter: "Return",
  return: "Return",
  up: "Up",
  arrowup: "Up",
  down: "Down",
  arrowdown: "Down",
  left: "Left",
  arrowleft: "Left",
  right: "Right",
  arrowright: "Right",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  plus: "Plus",
  minus: "-",
  equal: "=",
  comma: ",",
  period: ".",
  slash: "/",
  backslash: "\\",
  semicolon: ";",
  quote: "'",
  backquote: "`",
  bracketleft: "[",
  bracketright: "]",
  numdec: "numdec",
  numadd: "numadd",
  numsub: "numsub",
  nummult: "nummult",
  numdiv: "numdiv"
};

var PUNCT_CODE = {
  "-": "Minus",
  "=": "Equal",
  ",": "Comma",
  ".": "Period",
  "/": "Slash",
  "\\": "Backslash",
  ";": "Semicolon",
  "'": "Quote",
  "`": "Backquote",
  "[": "BracketLeft",
  "]": "BracketRight"
};

var NAMED_PUNCT = new Set(["-", "=", ",", ".", "/", "\\", ";", "'", "`", "[", "]"]);

var RESERVED_CHORDS = new Set([
  "Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+A", "Ctrl+Z", "Ctrl+Y",
  "Ctrl+W", "Ctrl+Q", "Ctrl+N", "Ctrl+T", "Ctrl+R", "Ctrl+F",
  "Ctrl+P", "Ctrl+D", "Ctrl+,", "Ctrl+Tab", "Ctrl+Shift+Tab",
  "Ctrl+Shift+I", "Ctrl+Alt+I", "Ctrl+Shift+T", "Ctrl+Shift+J",
  "Ctrl+Alt+Space", "Ctrl+Shift+P", "Ctrl+Shift+R",
  "Alt+F4", "F5", "F11", "F12"
]);

function splitShortcutTokens(raw) {
  var str = String(raw || "").trim();
  if (!str) return [];
  // Handle a trailing "+" such as "Ctrl++" by converting "++" -> "+Plus" before split.
  if (str.slice(-2) === "++") str = str.slice(0, -1) + "Plus";
  return str.split("+").map(function (p) { return p.trim(); }).filter(function (p) { return p.length > 0; });
}

function parseAccelerator(raw) {
  var trimmed = String(raw || "").trim();
  if (!trimmed) return { ok: true, empty: true, canonical: "", electron: "" };
  if (trimmed.length > 80) return { ok: false, error: "Shortcut string is too long" };

  var parts = splitShortcutTokens(trimmed);
  if (!parts.length) return { ok: false, error: "Invalid shortcut format" };

  var mods = { ctrl: false, alt: false, shift: false, super: false };
  var key = null;

  for (var i = 0; i < parts.length; i++) {
    var tok = parts[i];
    var low = tok.toLowerCase();
    if (low === "altgr" || low === "altgraph") {
      return { ok: false, error: "AltGr cannot be used in a custom shortcut" };
    }
    if (Object.prototype.hasOwnProperty.call(MOD_ALIASES, low)) {
      var mName = MOD_ALIASES[low];
      if (mName === "Ctrl") mods.ctrl = true;
      else if (mName === "Alt") mods.alt = true;
      else if (mName === "Shift") mods.shift = true;
      else if (mName === "Super") mods.super = true;
      continue;
    }
    if (key !== null) {
      return { ok: false, error: "Only one non-modifier key is allowed per shortcut" };
    }
    if (/^[a-zA-Z]$/.test(tok)) {
      key = tok.toUpperCase();
    } else if (/^[0-9]$/.test(tok)) {
      key = tok;
    } else if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(tok)) {
      key = "F" + tok.slice(1);
    } else if (/^num[0-9]$/i.test(tok)) {
      key = "num" + tok.slice(3);
    } else if (Object.prototype.hasOwnProperty.call(NAMED_KEY_ALIASES, low)) {
      key = NAMED_KEY_ALIASES[low];
    } else if (NAMED_PUNCT.has(tok)) {
      key = tok;
    } else {
      return { ok: false, error: "Unsupported key \"" + tok + "\"" };
    }
  }

  if (!key) {
    return { ok: false, error: "Press a non-modifier key together with a modifier" };
  }
  if (key === "Esc" || key === "Escape") {
    return { ok: false, error: "Escape cannot be used as a shortcut key" };
  }

  var isFnKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(key);
  var hasPrimaryMod = mods.ctrl || mods.alt || mods.super;
  if (!hasPrimaryMod && !isFnKey) {
    return {
      ok: false,
      error: mods.shift
        ? "Add Ctrl, Alt, or Super (Shift alone interferes with typing)"
        : "Add a modifier key like Ctrl or Alt (or use a function key)"
    };
  }

  var modList = [];
  var electronModList = [];
  if (mods.ctrl) { modList.push("Ctrl"); electronModList.push("Control"); }
  if (mods.alt) { modList.push("Alt"); electronModList.push("Alt"); }
  if (mods.shift) { modList.push("Shift"); electronModList.push("Shift"); }
  if (mods.super) { modList.push("Super"); electronModList.push("Super"); }

  var canonical = modList.concat([key]).join("+");
  var electronAccel = electronModList.concat([key]).join("+");

  if (RESERVED_CHORDS.has(canonical)) {
    return {
      ok: false,
      error: "\"" + canonical + "\" is reserved for standard app or editing shortcuts"
    };
  }

  return {
    ok: true,
    empty: false,
    canonical: canonical,
    electron: electronAccel,
    ctrl: mods.ctrl,
    alt: mods.alt,
    shift: mods.shift,
    super: mods.super,
    key: key
  };
}

function matchesInput(parsed, input) {
  if (!parsed || !input || input.type !== "keyDown" || input.isAutoRepeat) return false;
  if (input.isComposing) return false;
  if (input.key === "AltGraph") return false;
  if (Array.isArray(input.modifiers) && input.modifiers.indexOf("altgr") >= 0) return false;

  if (!!input.control !== !!parsed.ctrl) return false;
  if (!!input.alt !== !!parsed.alt) return false;
  if (!!input.shift !== !!parsed.shift) return false;
  if (!!input.meta !== !!parsed.super) return false;

  var target = parsed.key;
  var key = typeof input.key === "string" ? input.key : "";
  var code = typeof input.code === "string" ? input.code : "";

  if (/^[A-Z]$/.test(target)) {
    // Latin letters match by produced character (QWERTZ 'Z', AZERTY 'A');
    // non-Latin active XKB groups (Cyrillic, Greek, ...) fall back to keycode.
    if (/^[a-zA-Z]$/.test(key)) return key.toUpperCase() === target;
    return code === "Key" + target;
  }
  if (/^[0-9]$/.test(target)) {
    return code === "Digit" + target || (key === target && code.indexOf("Numpad") !== 0);
  }
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(target)) {
    return key.toUpperCase() === target || code.toUpperCase() === target;
  }
  if (/^num([0-9]|dec|add|sub|mult|div)$/.test(target)) {
    var numMap = {
      numdec: "NumpadDecimal",
      numadd: "NumpadAdd",
      numsub: "NumpadSubtract",
      nummult: "NumpadMultiply",
      numdiv: "NumpadDivide"
    };
    var expectedCode = numMap[target] || ("Numpad" + target.slice(3));
    return code === expectedCode;
  }
  if (target === "Space") return code === "Space" || key === " ";
  if (target === "Tab") return key === "Tab" || code === "Tab";
  if (target === "Backspace") return key === "Backspace" || code === "Backspace";
  if (target === "Delete") return key === "Delete" || code === "Delete";
  if (target === "Insert") return key === "Insert" || code === "Insert";
  if (target === "Return") return key === "Enter" || code === "Enter" || code === "NumpadEnter";
  if (target === "Up" || target === "Down" || target === "Left" || target === "Right") {
    return key === "Arrow" + target || code === "Arrow" + target || key === target;
  }
  if (target === "Home" || target === "End" || target === "PageUp" || target === "PageDown") {
    return key === target || code === target;
  }
  if (target === "Plus") {
    return key === "+" && code !== "NumpadAdd";
  }
  if (Object.prototype.hasOwnProperty.call(PUNCT_CODE, target)) {
    if (key === target) return true;
    // Only fall back to physical punctuation keycode for shifted ASCII variants
    // (e.g. Ctrl+Shift+- producing '_') or non-Latin keyboard layouts, never
    // when another distinct named punctuation char (e.g. QWERTZ '-' on Slash)
    // was produced.
    var shiftedVariant = !!input.shift && !NAMED_PUNCT.has(key) && !/^[a-zA-Z0-9+]$/.test(key);
    var nonLatin = key.length > 0 && key.charCodeAt(0) > 127;
    return (shiftedVariant || nonLatin) && code === PUNCT_CODE[target];
  }
  return false;
}

// Drops a running Quick write in every state, so nothing is typed. `c` is upstream's own controller, kept by the
// manifest patch. Returns the state it was in, or "" when there was nothing to cancel.
function cancelQuickWrite(c) {
  var was = c.state.kind;
  if (was !== "idle") c.cancelQuietly("escape");
  // Key still held: upstream may not have started on this hold yet. A stray key makes it ignore the rest of the hold.
  if (c.hold.from > 0 && c.hold.until === null && !c.hold.strayed) {
    if (c.hold.latched) { c.hold.strayed = true; c.unlatch(); } // double-tapped: stray keys are ignored then
    else c.nativeEvent({ kind: "stray" });
    if (was === "idle") was = "starting";
  }
  return was === "idle" ? "" : was;
}

// "--trigger-shortcut stop-computer-use" (or "=...") in a second launch's arguments -> the action id, or null.
function cliAction(argv) {
  var flag = "--trigger-shortcut";
  for (var i = 0; i < (argv || []).length; i++) {
    var arg = String(argv[i]);
    var slug = arg === flag ? String(argv[i + 1] || "") : arg.indexOf(flag + "=") === 0 ? arg.slice(flag.length + 1) : null;
    if (slug === null) continue;
    var hit = ACTIONS.filter(function (a) { return a.id.replace(/[A-Z]/g, function (c) { return "-" + c.toLowerCase(); }) === slug; })[0];
    return hit ? hit.id : null;
  }
  return null;
}

// Native Wayland apps get no global keys unless the desktop portal serves them.
function checkPortal(api) {
  var env = process.env;
  if (process.platform !== "linux" || !(env.XDG_SESSION_TYPE === "wayland" || env.WAYLAND_DISPLAY) || env.CLAUDE_USE_XWAYLAND === "1") return;
  require("node:child_process").execFile("busctl", ["--user", "--timeout=2", "get-property", "org.freedesktop.portal.Desktop",
    "/org/freedesktop/portal/desktop", "org.freedesktop.portal.GlobalShortcuts", "version"], { timeout: 3500 }, function (err, out) {
    if (!err && /\bu\s+[1-9]/.test(String(out))) return;
    api.health("degraded", "This desktop gives apps no global keys. Bind a key to: claude-desktop --trigger-shortcut <action>");
  });
}

// Turn the options object into { actionId: { parsed, scope, accelerator } }, dropping
// invalid or duplicate chords (reported through warn).
function readBindings(opts, warn) {
  var out = {}, seen = {};
  ACTIONS.forEach(function (a) {
    var raw = typeof opts[a.id] === "string" ? opts[a.id] : "";
    var p = parseAccelerator(raw);
    if (!p.ok) { warn(a.title + ": " + p.error); return; }
    if (p.empty) return;
    if (seen[p.canonical]) { warn(a.title + ": \"" + p.canonical + "\" is already used by " + seen[p.canonical]); return; }
    seen[p.canonical] = a.title;
    out[a.id] = { parsed: p, accelerator: p.canonical, scope: a.globalOnly || opts[a.id + "Scope"] === "global" ? "global" : "app" };
  });
  return out;
}

exports.start = function (api) {
  var electron = require("electron");
  var app = electron.app, bw = electron.BrowserWindow, wcs = electron.webContents, gs = electron.globalShortcut;
  var bindings = readBindings(api.options, function (m) { api.log("ignored binding -", m); });

  var recordingUntil = 0, recordingTimer = null;
  var isRecording = function () { return recordingUntil > Date.now(); };
  var globals = {}; // actionId -> accelerator we registered

  function syncGlobals() {
    Object.keys(globals).forEach(function (id) { try { gs.unregister(globals[id]); } catch (e) {} });
    globals = {};
    if (isRecording()) return;
    ACTIONS.forEach(function (a) {
      var b = bindings[a.id];
      if (!b || b.scope !== "global") return;
      try {
        if (gs.isRegistered(b.parsed.electron)) { api.log("global shortcut in use elsewhere:", b.accelerator); return; }
        if (gs.register(b.parsed.electron, function () { if (!isRecording()) trigger(a.id, "global", null); })) globals[a.id] = b.parsed.electron;
        else api.log("could not register global shortcut", b.accelerator);
      } catch (e) { api.log("global shortcut error", b.accelerator, String(e)); }
    });
  }

  function findChatWc() {
    var eligible = [];
    try { wcs.getAllWebContents().forEach(function (w) { try { if (!w.isDestroyed() && isEligibleUrl(w.getURL())) eligible.push(w); } catch (e) {} }); } catch (e) { return null; }
    for (var i = 0; i < eligible.length; i++) {
      try { var win = bw.fromWebContents(eligible[i]); if (win && !win.isDestroyed() && win.isFocused()) return eligible[i]; } catch (e) {}
    }
    return eligible[0] || null;
  }

  function focusWindow(wc) {
    try {
      var win = bw.fromWebContents(wc);
      if (!win || win.isDestroyed()) return;
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.show();
      win.focus(); wc.focus();
    } catch (e) {}
  }

  function trigger(id, source, target) {
    var act = ACTIONS.filter(function (a) { return a.id === id; })[0];
    if (!act) return Promise.resolve({ ok: false, error: "unknown action" });
    if (id === "cancelQuickWrite") {
      var qw = globalThis.__cdxQuickWrite;
      try {
        var was = qw ? cancelQuickWrite(qw) : "";
        api.log("Cancel Quick write: " + (was ? "cancelled (" + was + ")" : "nothing running") + ", " + source);
        return Promise.resolve({ ok: true, cancelled: !!was });
      } catch (e) { api.log("Cancel Quick write failed: " + String(e)); return Promise.resolve({ ok: false }); }
    }
    if (id === "stopComputerUse") {
      // upstream's own "stop every session using the computer", kept by the manifest patch
      var stopAll = globalThis.__cdxCuStopAll;
      if (!stopAll) { api.log("Stop Computer Use: this app version does not expose it"); return Promise.resolve({ ok: false }); }
      var n = stopAll("[custom-shortcuts] Stop Computer Use").length;
      api.log("Stop Computer Use: " + n + " session(s), " + source);
      return Promise.resolve({ ok: true, stopped: n > 0 });
    }
    var wc = (target && !target.isDestroyed() && isEligibleUrl(target.getURL())) ? target : findChatWc();
    if (!wc) { api.log("trigger", id, "failed: no chat window"); return Promise.resolve({ ok: false, error: "no active Claude window" }); }
    if (source === "global" && act.focusWindow) focusWindow(wc);
    api.log("trigger", id, source);
    var expr = "(function(){var h=window.__cdxCustomShortcuts;return h&&typeof h.trigger==='function'?h.trigger(" + JSON.stringify(id) + ",{}):{ok:false,reason:'page-helper-missing'};})()";
    return wc.executeJavaScript(expr).catch(function (err) {
      api.log("trigger", id, "failed:", (err && err.message) || String(err));
      return { ok: false, error: String(err) };
    });
  }

  api.handle("recording", function (sender, active) {
    if (recordingTimer) { clearTimeout(recordingTimer); recordingTimer = null; }
    recordingUntil = active === true ? Date.now() + 60000 : 0;
    if (active === true) { recordingTimer = setTimeout(syncGlobals, 60050); if (recordingTimer.unref) recordingTimer.unref(); }
    syncGlobals();
    return { ok: true };
  });

  app.on("web-contents-created", function (_ev, wc) {
    wc.on("before-input-event", function (ev, input) {
      try {
        if (isRecording() || wc.isDestroyed() || !isEligibleUrl(wc.getURL())) return;
        for (var i = 0; i < ACTIONS.length; i++) {
          var b = bindings[ACTIONS[i].id];
          if (b && !ACTIONS[i].globalOnly && matchesInput(b.parsed, input)) { ev.preventDefault(); trigger(ACTIONS[i].id, "in-app", wc); return; }
        }
      } catch (e) {}
    });
  });
  app.on("second-instance", function (_ev, argv) {
    var id = cliAction(argv);
    if (id) trigger(id, "global", null);
  });
  if (Object.keys(bindings).some(function (k) { return bindings[k].scope === "global"; })) checkPortal(api);
  app.on("will-quit", function () { if (recordingTimer) clearTimeout(recordingTimer); try { gs.unregisterAll(); } catch (e) {} });
  app.whenReady().then(syncGlobals, function () {});
  api.log("custom shortcuts active:", Object.keys(bindings).map(function (k) { return k + "=" + bindings[k].accelerator + "(" + bindings[k].scope + ")"; }).join(", "));
};

exports._cliAction = cliAction;
exports._cancelQuickWrite = cancelQuickWrite;
exports._parseAccelerator = parseAccelerator;
exports._matchesInput = matchesInput;
exports._readBindings = readBindings;
