// Sidebar row helpers, shared by the extensions that add a row to the sidebar.
import { fiberOf } from "./react-fiber.js";

export function removeAll(attr) {
  document.querySelectorAll("[" + attr + "]").forEach(function (n) { n.remove(); });
}
export function textNodes(node) {
  var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), out = [], t;
  while ((t = walker.nextNode())) out.push(t);
  return out;
}
export function setClass(node, name, on) {
  var list = (node.getAttribute("class") || "").split(/\s+/).filter(function (c) { return c && c !== name; });
  if (on) list.push(name);
  node.setAttribute("class", list.join(" "));
}
export function stripAttrs(root, list) {
  [root].concat(Array.prototype.slice.call(root.querySelectorAll("*"))).forEach(function (n) {
    list.forEach(function (k) { n.removeAttribute(k); });
  });
}
export function hasClass(node, name) {
  return (node.getAttribute("class") || "").split(/\s+/).indexOf(name) >= 0;
}
export function isDisabledRow(row) {
  if (row.hasAttribute("disabled") || row.hasAttribute("data-disabled") || row.getAttribute("aria-disabled") === "true") return true;
  return !!row.querySelector('[disabled],[data-disabled],[aria-disabled="true"]');
}
export function isCheckedRow(row) {
  if (row.hasAttribute("data-checked") || row.getAttribute("aria-checked") === "true") return true;
  if (row.querySelector('[data-checked],[aria-checked="true"]')) return true;
  var inp = row.matches('input[type="checkbox"]') ? row : row.querySelector('input[type="checkbox"]');
  return !!(inp && (inp.checked || inp.hasAttribute("checked")));
}
export function fiberFrameMode(side) {
  var f = fiberOf(side);
  if (!f) return "";
  for (var cur = f, i = 0; cur && i < 12; cur = cur.return, i++) {
    var p = cur.memoizedProps;
    if (p && typeof p.frameMode === "string") return p.frameMode;
  }
  for (var c = f.child, j = 0; c && j < 16; c = c.sibling, j++) {
    var cp = c.memoizedProps;
    if (cp && typeof cp.frameMode === "string") return cp.frameMode;
  }
  return "";
}
export function norm(s) {
  return String(s || "").normalize("NFKC").replace(/[\p{Co}\p{Cf}\p{Cc}]/gu, "").replace(/\s+/g, " ").trim();
}
// The two searches that depend on the extension's own anchors and label reader.
export function rowFinders(ANCHORS, ownLabel) {
  function findEditGroup() {
    var g = document.querySelector(ANCHORS.editGroup);
    if (g) return g;
    var dialogs = document.querySelectorAll('[role="dialog"]');
    for (var i = 0; i < dialogs.length; i++) {
      var headings = dialogs[i].querySelectorAll('h1,h2,h3,[role="heading"]');
      var matched = false;
      for (var h = 0; h < headings.length; h++) {
        if (norm(headings[h].textContent) === ANCHORS.editDialogTitle) { matched = true; break; }
      }
      if (!matched) continue;
      var groups = dialogs[i].querySelectorAll('[role="group"]');
      for (var j = 0; j < groups.length; j++) {
        if (groups[j].querySelector('[role="checkbox"],input[type="checkbox"]')) return groups[j];
      }
    }
    return null;
  }
  function findMoreMenu() {
    var menus = document.querySelectorAll('[role="menu"]');
    for (var i = 0; i < menus.length; i++) {
      var items = menus[i].querySelectorAll('[role="menuitem"]');
      for (var j = 0; j < items.length; j++) {
        if (norm(ownLabel(items[j])).replace(/[\u2026.]+$/, "") === ANCHORS.moreMenuEditLabel) {
          return { menu: menus[i], items: items, editItem: items[j] };
        }
      }
    }
    return null;
  }
  return { findEditGroup: findEditGroup, findMoreMenu: findMoreMenu };
}
