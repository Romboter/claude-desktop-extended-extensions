// A sidebar entry the user can hide, like Claude's own: a checkbox in "Edit sidebar" (dialog or inline) and,
// while hidden, an item in the More menu. Used by the extensions that add something to the sidebar.
// cfg = { id, label, icon() -> svg, isPinned(), toggle(), activate(), row, after }
// row = selector of the extension's own sidebar entry: its "Edit sidebar" row goes where that entry is.
// after = where it goes while hidden: labels to follow (first found wins), or "end"; none means the top.
import { removeAll, textNodes, stripAttrs, hasClass, isDisabledRow, isCheckedRow, norm, rowFinders } from "./sidebar-row.js";

const EDIT_ANCHORS = {
  editGroup: '[role="group"][aria-label="Choose which items appear in your sidebar."]',
  editDialogTitle: "Edit sidebar",
  moreMenuEditLabel: "Edit sidebar",
  inlineEditRows: '[data-testid="sidebar-edit-rows"]',
  inlineEditHeader: '[data-testid="sidebar-edit-header"]'
};

export function sidebarMenu(cfg) {
  var MORE_ATTR = "data-cdb-" + cfg.id + "-more-item";
  var EDIT_ATTR = "data-cdb-" + cfg.id + "-edit-row";
  var INLINE_EDIT_ATTR = "data-cdb-" + cfg.id + "-inline-edit";
  var CHECKED_ATTR = "data-cdb-" + cfg.id + "-checked";
  var INTERACTIVE = "a,button,[role=button],[role=link]";
  var MODEL_STATE = ["id", "aria-current", "aria-pressed", "aria-selected", "data-state", "data-active",
    "data-nav-item", "data-selected", "data-row-lit", "data-highlighted", "aria-describedby", "aria-disabled", "data-disabled",
    "aria-expanded", "aria-haspopup", "aria-keyshortcuts", "aria-label", "title", "disabled"];
  var EDIT_STRIP = ["id", "for", "aria-labelledby", "aria-describedby", "disabled", "data-disabled", "aria-disabled", "name"];
  var finders = rowFinders(EDIT_ANCHORS, ownLabel), findEditGroup = finders.findEditGroup, findMoreMenu = finders.findMoreMenu;
  // another extension's entry is never the one to copy
  function isOurs(el) {
    return Array.prototype.some.call(el.attributes, function (a) { return /^data-cd[bx]-.+-(more-item|edit-row)$/.test(a.name); });
  }
  function ownLabel(node) {
    var out = "";
    for (var i = 0; i < node.childNodes.length; i++) {
      var c = node.childNodes[i];
      if (c.nodeType === 3) out += c.nodeValue;
      else if (c.nodeType === 1 && c.tagName !== "KBD" && !c.matches(INTERACTIVE) &&
        !c.matches('[data-cds="Badge"],[data-cds="Shortcut"]')) out += ownLabel(c);
    }
    return out;
  }
  function copyIconSizing(from, to) {
    if (!from) return;
    var cls = from.getAttribute("class");
    if (cls) to.setAttribute("class", cls);
    if (from.style && from.style.fontSize) to.style.fontSize = from.style.fontSize;
    if (from.tagName && from.tagName.toLowerCase() === "svg") {
      var w = from.getAttribute("width"), h = from.getAttribute("height");
      if (w) to.setAttribute("width", w);
      if (h) to.setAttribute("height", h);
    }
  }
  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }
  function stripOtherIcons(scope, keep, exclude) {
    scope.querySelectorAll('svg, [data-cds="Icon"]').forEach(function (n) {
      if (exclude && (n === exclude || exclude.contains(n))) return;
      if (n !== keep && !n.contains(keep) && !keep.contains(n)) n.remove();
    });
    textNodes(scope).forEach(function (n) {
      if (exclude && exclude.contains(n)) return;
      if (/\p{Co}/u.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/\p{Co}/gu, "");
    });
  }
  function placeIcon(scope, fallbackTarget, exclude) {
    var next = cfg.icon();
    var slot = scope.querySelector(".df-leading-slot, [data-leading-slot]");
    if (slot) {
      copyIconSizing(slot.querySelector('svg, [data-cds="Icon"]'), next);
      clearNode(slot);
      slot.appendChild(next);
      stripOtherIcons(scope, next, exclude);
      return;
    }
    var cdsIcon = scope.querySelector('[data-cds="Icon"]');
    if (cdsIcon) {
      copyIconSizing(cdsIcon, next);
      cdsIcon.replaceWith(next);
      stripOtherIcons(scope, next, exclude);
      return;
    }
    var old = scope.querySelector("svg");
    if (old) {
      copyIconSizing(old, next);
      old.replaceWith(next);
      stripOtherIcons(scope, next, exclude);
      return;
    }
    var glyphs = textNodes(scope).filter(function (n) {
      return !(exclude && exclude.contains(n)) && /\p{Co}/u.test(n.nodeValue);
    });
    if (glyphs.length) {
      var g = glyphs[0], box = g.parentNode;
      if (box !== scope && box !== fallbackTarget && norm(box.textContent) === "") {
        clearNode(box);
        box.appendChild(next);
      } else {
        box.insertBefore(next, g);
      }
      stripOtherIcons(scope, next, exclude);
      return;
    }
    var dst = fallbackTarget || scope;
    dst.insertBefore(next, dst.firstChild);
  }
  function relabel(node) {
    var done = false;
    textNodes(node).forEach(function (t) {
      if (!norm(t.nodeValue)) return;
      if (!done) { t.nodeValue = cfg.label; done = true; } else t.nodeValue = "";
    });
    if (!done) node.appendChild(document.createTextNode(cfg.label));
  }
  function buildMoreItem(model, menu) {
    var item = model.cloneNode(true);
    item.setAttribute(MORE_ATTR, "1");
    item.querySelectorAll(INTERACTIVE).forEach(function (n) { n.remove(); });
    item.querySelectorAll('[data-cds="Badge"],[data-cds="Shortcut"]').forEach(function (n) { n.remove(); });
    stripAttrs(item, MODEL_STATE);
    placeIcon(item, item);
    relabel(item);
    item.setAttribute("aria-label", cfg.label);
    function activate(ev) {
      ev.preventDefault();
      ev.stopPropagation();
      try {
        if (typeof KeyboardEvent === "function" && typeof menu.dispatchEvent === "function") {
          menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        }
      } catch (e) {}
      cfg.activate();
    }
    item.addEventListener("click", activate);
    item.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") activate(ev);
    });
    return item;
  }
  function syncMoreMenu() {
    if (cfg.isPinned()) { removeAll(MORE_ATTR); return; }
    var found = findMoreMenu();
    if (!found || found.menu.querySelector("[" + MORE_ATTR + "]")) return;
    var model = null;
    for (var i = 0; i < found.items.length; i++) {
      var it = found.items[i];
      if (it !== found.editItem && !isOurs(it)) {
        model = it; break;
      }
    }
    if (!model) model = found.editItem;
    var parent = found.editItem.parentNode, sep = null;
    for (var c = 0; c < parent.childNodes.length; c++) {
      var ch = parent.childNodes[c];
      if (ch.nodeType === 1 && (ch.matches('[role="separator"]') || ch.querySelector('[role="separator"]'))) { sep = ch; break; }
    }
    parent.insertBefore(buildMoreItem(model, found.menu), sep || found.editItem);
  }
  function paintEditRow(row) {
    if (!row) return;
    if (cfg.isPinned()) row.setAttribute(CHECKED_ATTR, "");
    else row.removeAttribute(CHECKED_ATTR);
    [row].concat(Array.prototype.slice.call(row.querySelectorAll("*"))).forEach(function (n) {
      if (n.hasAttribute("data-checked") || n.hasAttribute("data-unchecked") || n.getAttribute("role") === "checkbox" || hasClass(n, "group/cb")) {
        if (cfg.isPinned()) { n.setAttribute("data-checked", ""); n.removeAttribute("data-unchecked"); }
        else { n.removeAttribute("data-checked"); n.setAttribute("data-unchecked", ""); }
      }
      if (n.getAttribute("role") === "checkbox") n.setAttribute("aria-checked", cfg.isPinned() ? "true" : "false");
      if (n.tagName === "INPUT" && n.getAttribute("type") === "checkbox") {
        n.checked = cfg.isPinned();
        if (cfg.isPinned()) n.setAttribute("checked", "");
        else n.removeAttribute("checked");
      }
    });
  }
  function buildEditRow(model) {
    var row = model.cloneNode(true);
    row.setAttribute(EDIT_ATTR, "1");
    stripAttrs(row, EDIT_STRIP);
    var cb = row.matches('[role="checkbox"],input[type="checkbox"]') ? row : row.querySelector('[role="checkbox"],input[type="checkbox"]');
    // Claude's row can itself be the checkbox, so find the icon by the label text, not by avoiding the checkbox
    var text = textNodes(row).filter(function (n) { return /\p{L}/u.test(n.nodeValue); })[0];
    var box = text ? text.parentNode : row;
    while (box !== row && box.parentNode !== row && !box.querySelector('svg, [data-cds="Icon"]') &&
      !(cb && cb !== row && box.parentNode.contains(cb))) box = box.parentNode;
    placeIcon(box, box);
    relabel(box);
    if (cb) {
      cb.setAttribute("aria-label", cfg.label);
      if (cb.tagName !== "INPUT" && !cb.hasAttribute("tabindex")) cb.setAttribute("tabindex", "0");
    }
    paintEditRow(row);
    function onToggle(ev) { ev.preventDefault(); ev.stopPropagation(); cfg.toggle(); }
    row.addEventListener("click", onToggle);
    row.addEventListener("keydown", function (ev) {
      if (ev.key === " " || ev.key === "Enter") onToggle(ev);
    });
    return row;
  }
  // the dialog row below which ours belongs, so the dialog reads in the sidebar's order
  function anchorFor(rows) {
    var mine = document.querySelector(cfg.row);
    function named(labels) { return rows.filter(function (r) { return labels.indexOf(norm(r.textContent)) >= 0; }); }
    if (mine) {
      var above = Array.prototype.filter.call(document.querySelectorAll('[data-testid="sidebar"] button, [data-testid="sidebar"] a'),
        function (b) { return !b.contains(mine) && !!(mine.compareDocumentPosition(b) & 2); }); // 2 = b comes before
      var hit = named(above.map(function (b) { return norm(ownLabel(b)); })).pop();
      if (hit) return hit;
    }
    if (cfg.after === "end") return rows[rows.length - 1];
    var after = cfg.after || [];
    for (var i = 0; i < after.length; i++) if (named([after[i]]).length) return named([after[i]])[0];
  }
  function syncEditDialog() {
    var group = findEditGroup();
    if (!group) return;
    var existingRow = group.querySelector("[" + EDIT_ATTR + "]");
    if (existingRow) { paintEditRow(existingRow); return; }
    var editRows = [];
    for (var i = 0; i < group.childNodes.length; i++) {
      var ch = group.childNodes[i];
      // Claude keeps a hidden input beside each checkbox row; it is not a row
      if (ch.nodeType === 1 && ch.tagName !== "INPUT" && !isOurs(ch) &&
          (ch.matches('[role="checkbox"],input[type="checkbox"]') || ch.querySelector('[role="checkbox"],input[type="checkbox"]'))) {
        editRows.push(ch);
      }
    }
    if (!editRows.length) return;
    var model = editRows.filter(function (r) { return !isDisabledRow(r) && isCheckedRow(r); })[0]
      || editRows.filter(function (r) { return !isDisabledRow(r); })[0]
      || editRows[0];
    var anchor = anchorFor(editRows);
    group.insertBefore(buildEditRow(model), (anchor ? editRows[editRows.indexOf(anchor) + 1] : editRows[0]) || null);
  }
  function isInlineEditOpen() {
    return !!document.querySelector(EDIT_ANCHORS.inlineEditRows + ", " + EDIT_ANCHORS.inlineEditHeader);
  }
  function paintInlineEditRow(row, container) {
    if (!row || !container) return;
    if (cfg.isPinned()) row.removeAttribute("data-in-more");
    else row.setAttribute("data-in-more", "");
    var grip = row.querySelector("button");
    if (grip) grip.setAttribute("aria-label", (cfg.isPinned() ? "Hide " : "Show ") + cfg.label);
    var anchor = null, ref = null;
    if (cfg.isPinned()) {
      anchor = container.querySelector('[data-edit-room="shown"]');
      if (anchor) {
        ref = anchor.nextSibling;
      } else {
        ref = container.querySelector('[data-edit-box]:not([' + INLINE_EDIT_ATTR + '])');
      }
    } else {
      anchor = container.querySelector('[data-edit-line]');
      ref = anchor ? anchor.nextSibling : null;
    }
    if (anchor) {
      if (row.parentNode !== container || row.previousSibling !== anchor) {
        container.insertBefore(row, ref);
      }
    } else if (ref) {
      if (row.parentNode !== container || row.nextSibling !== ref) {
        container.insertBefore(row, ref);
      }
    } else if (row.parentNode !== container) {
      container.appendChild(row);
    }
  }
  function buildInlineEditRow(model, container) {
    var row = model.cloneNode(true);
    row.setAttribute(INLINE_EDIT_ATTR, "1");
    row.removeAttribute("id");
    row.removeAttribute("data-edit-box");
    row.removeAttribute("data-in-more");
    row.removeAttribute("style");
    row.querySelectorAll("[aria-describedby],[data-edit-item]").forEach(function (n) {
      n.removeAttribute("aria-describedby");
      n.removeAttribute("data-edit-item");
    });
    var grip = row.querySelector("button");
    var slot = row.querySelector(".df-leading-slot, [data-leading-slot]");
    placeIcon(slot || row, slot || row, grip);
    var labelEl = slot && slot.nextElementSibling && slot.nextElementSibling !== grip ? slot.nextElementSibling : null;
    if (labelEl) {
      relabel(labelEl);
    } else {
      var done = false;
      textNodes(row).forEach(function (t) {
        if (grip && grip.contains(t)) return;
        if (!norm(t.nodeValue)) return;
        if (!done) { t.nodeValue = cfg.label; done = true; } else t.nodeValue = "";
      });
      if (!done) row.insertBefore(document.createTextNode(cfg.label), grip || null);
    }
    var suppressClick = false;
    row.addEventListener("pointerdown", function (ev) {
      if (ev.button !== 0) return;
      var startY = ev.clientY, dragged = false, lineMidY = null;
      var line = container.querySelector("[data-edit-line]");
      if (line) {
        var r = line.getBoundingClientRect();
        lineMidY = r.top + r.height / 2;
      }
      function onMove(mv) {
        var dy = mv.clientY - startY;
        if (!dragged && Math.abs(dy) > 4) dragged = true;
        if (!dragged) return;
        row.style.transform = "translateY(" + dy + "px)";
        row.style.zIndex = "10";
        if (lineMidY !== null) {
          if (mv.clientY >= lineMidY) row.setAttribute("data-in-more", "");
          else row.removeAttribute("data-in-more");
        }
      }
      function onUp(up) {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        row.style.transform = "";
        row.style.zIndex = "";
        if (!dragged) return;
        suppressClick = true;
        setTimeout(function () { suppressClick = false; }, 0);
        var wantPinned = lineMidY !== null ? (up.clientY < lineMidY) : !cfg.isPinned();
        if (wantPinned !== cfg.isPinned()) cfg.toggle();
        else paintInlineEditRow(row, container);
      }
      function onCancel() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        row.style.transform = "";
        row.style.zIndex = "";
        paintInlineEditRow(row, container);
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
    row.addEventListener("click", function (ev) {
      if (suppressClick) { ev.preventDefault(); ev.stopPropagation(); return; }
      ev.preventDefault();
      ev.stopPropagation();
      cfg.toggle();
    });
    row.addEventListener("keydown", function (ev) {
      if (ev.key === " " || ev.key === "Enter") {
        ev.preventDefault();
        ev.stopPropagation();
        cfg.toggle();
      }
    });
    return row;
  }
  function syncInlineEdit() {
    var container = document.querySelector(EDIT_ANCHORS.inlineEditRows);
    if (!container) return;
    if (!container["__cdb" + cfg.id + "ResetHook"]) {
      container["__cdb" + cfg.id + "ResetHook"] = true;
      container.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button") : null;
        if (!btn || btn.closest("[data-edit-box],[" + INLINE_EDIT_ATTR + "]")) return;
        if (norm(btn.textContent) === "Reset" && !cfg.isPinned()) cfg.toggle();
      });
    }
    var existingRow = container.querySelector("[" + INLINE_EDIT_ATTR + "]");
    if (existingRow) { paintInlineEditRow(existingRow, container); return; }
    var model = container.querySelector('[data-edit-box]:not([data-edit-line]):not([' + INLINE_EDIT_ATTR + '])');
    if (!model) return;
    var row = buildInlineEditRow(model, container);
    paintInlineEditRow(row, container);
  }
  return {
    ownLabel: ownLabel, placeIcon: placeIcon, relabel: relabel, isInlineEditOpen: isInlineEditOpen,
    sync: function () { syncEditDialog(); syncInlineEdit(); syncMoreMenu(); },
    repaint: function () {
      document.querySelectorAll("[" + EDIT_ATTR + "]").forEach(paintEditRow);
      syncInlineEdit();
      syncMoreMenu();
    },
    remove: function () { removeAll(EDIT_ATTR); removeAll(INLINE_EDIT_ATTR); removeAll(MORE_ATTR); }
  };
}
