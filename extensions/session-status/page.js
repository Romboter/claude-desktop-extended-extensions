import { fiberOf } from "../../shared/react-fiber.js";
import { sessionState } from "../../shared/session-state.js";
/*
 * Session state badges and per-session colors, split out of usage-status.
 * Ported from UI+ for Claude (MIT, (c) Lukas van Uden,
 * https://github.com/LukasvanUden/ui-plus-for-claude, Extension/widget.js).
 *
 * Reads var __CDX_OPTS = { enabled } (prepended by the loader).
 * Idempotent: every run first calls window.__cdxSessionStatusTeardown() of the
 * previous run; with enabled false it stops there, leaving nothing behind.
 */
(function () {
  if (typeof window.__cdxSessionStatusTeardown === 'function') {
    try { window.__cdxSessionStatusTeardown(); } catch {}
  }
  window.__cdxSessionStatusTeardown = null;
  const opts = typeof __CDX_OPTS === 'object' && __CDX_OPTS ? __CDX_OPTS : {};
  if (opts.enabled !== true) return;

  const STRINGS = {
    en: { badges: { awaiting: 'Waiting', ready: 'Ready', error: 'Error' }, color: 'Color', noColor: 'No color',
      names: { red: 'Red', orange: 'Orange', brown: 'Brown', yellow: 'Yellow', green: 'Green', teal: 'Teal', blue: 'Blue', purple: 'Purple', pink: 'Pink', gray: 'Gray' } },
    de: { badges: { awaiting: 'Wartet', ready: 'Fertig', error: 'Fehler' }, color: 'Farbe', noColor: 'Keine Farbe',
      names: { red: 'Rot', orange: 'Orange', brown: 'Braun', yellow: 'Gelb', green: 'Gr\u00fcn', teal: 'Petrol', blue: 'Blau', purple: 'Lila', pink: 'Pink', gray: 'Grau' } },
  };

  function strings() {
    return STRINGS[(document.documentElement.lang || navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en'];
  }

  // The 'usage-pace:' prefix is from when this was part of usage-status; kept so saved colors stay.
  function stored(key) {
    try {
      return localStorage.getItem('usage-pace:' + key);
    } catch {
      return null;
    }
  }

  function store(key, value) {
    try {
      localStorage.setItem('usage-pace:' + key, typeof value === 'string' ? value : value ? '1' : '0');
    } catch {}
  }

  const stop = new AbortController();
  let stopped = false;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Sessions ----------------------------------------------------------------

  // Claude shows a session's state in its sidebar row in one of several
  // ways, depending on the version: a .status-dot named by data-kind (in the
  // icon's corner or at the end of the row), data-attention on the title, or
  // a status icon for errors and browsing. Each session row gets
  // data-up-session with that state; page.css puts a gear in place of the
  // icon of active rows, turning while Claude works, and hides the icon of
  // the others. Rows without an icon, such as side sessions nested under the
  // session that started them, get the gear before their title.
  // data-up-badge names what an active row needs.

  // Some Claude versions (Claude for Windows 4.4212, for one) show when a
  // session works but never mark a finished one as unread. When a session
  // goes from working to idle while it isn't the open one, UI+ marks it
  // Ready itself, until it is opened. Kept in sessionStorage, so it survives
  // reloads but not a Claude restart.
  const READY_KEY = 'usage-pace:inferred-ready';
  const lastState = new Map();
  let inferred;
  try { inferred = new Set(JSON.parse(sessionStorage.getItem(READY_KEY) || '[]')); } catch { inferred = new Set(); }
  function saveInferred() {
    try { sessionStorage.setItem(READY_KEY, JSON.stringify([...inferred])); } catch {}
  }

  function inferReady(main, state) {
    const key = main.closest('[data-row-key]')?.dataset.rowKey;
    if (!key) return state;
    const open = main.getAttribute('aria-current') === 'page' || main.dataset.selected === 'focused';
    const before = lastState.get(key);
    lastState.set(key, state);
    let changed = false;
    if (state || open) {
      // Claude marks it itself, or it's in front of you: nothing to infer.
      changed = inferred.delete(key);
    } else if (before === 'running') {
      inferred.add(key);
      changed = true;
    }
    if (changed) saveInferred();
    return state ?? (inferred.has(key) ? 'ready' : null);
  }

  function setAttribute(node, name, value) {
    if (value === null) node.removeAttribute(name);
    else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }

  function markSessions() {
    const scope = document.querySelector('.dframe-nav-scroll');
    for (const row of document.querySelectorAll('[data-up-session]')) {
      if (!scope?.contains(row)) {
        row.removeAttribute('data-up-session');
        for (const node of [row, ...row.querySelectorAll('[data-up-badge]')]) node.removeAttribute('data-up-badge');
      }
    }
    if (!scope) return;
    const badges = strings().badges;
    // Session rows: rows of the sidebar other than its navigation, with an
    // icon or a title in its place.
    for (const main of scope.querySelectorAll('[data-row-main-button]:not([data-row-nav])')) {
      if (!main.querySelector(':is(.df-leading-slot, [data-row-label="iconless"])')) continue;
      const state = inferReady(main, sessionState(main.closest('[data-row]') ?? main));
      setAttribute(main, 'data-up-session', state ?? 'idle');
      // Newer rows stack the link's children, so the badge goes in the title line.
      setAttribute(main.querySelector('.sb-row-title') ?? main, 'data-up-badge', badges[state] ?? null);
    }
  }

  // Session colors ----------------------------------------------------------

  // Right-click a session (or its "..." button) and pick a color in Claude's
  // own menu; it shows as a stripe and tint on the row. Saved per session title.
  // Saved as slot numbers, so a color keeps its place when the palette changes.
  const COLORS = ['1', '2', '3', '4', '5'];
  const PALETTES = ['default', 'soft', 'vivid', 'colorblind', 'theme'];
  document.documentElement.setAttribute('data-up-palette', PALETTES.includes(opts.palette) ? opts.palette : 'default');
  document.documentElement.toggleAttribute('data-up-fill', opts.fillRow === true);
  let sessionColors = {};
  try {
    sessionColors = JSON.parse(stored('colors') || '{}');
  } catch {}
  // Colors used to be saved by name; drop any unknown one.
  const OLD_NAMES = { pink: '1', purple: '2', red: '3', orange: '4', yellow: '4', teal: '5' };
  for (const [id, saved] of Object.entries(sessionColors)) {
    const color = Object.hasOwn(OLD_NAMES, saved) ? OLD_NAMES[saved] : saved;
    if (COLORS.includes(color)) sessionColors[id] = color;
    else delete sessionColors[id];
  }

  // A color's spoken name comes from what is on screen, which depends on the palette and the theme.
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function colorName(css) {
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = css;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data].map((v) => v / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b), l = max - d / 2;
    if (d < 0.08 || d / (1 - Math.abs(2 * l - 1)) < 0.15) return 'gray';
    const hue = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    if (hue >= 15 && hue < 40 && l < 0.38) return 'brown';
    if (hue >= 345 || hue < 15) return 'red';
    return [[40, 'orange'], [65, 'yellow'], [160, 'green'], [200, 'teal'], [255, 'blue'], [290, 'purple'], [345, 'pink']].find(([end]) => hue < end)[1];
  }

  // Two swatches with one name are numbered: "Blue 1", "Blue 2".
  function nameSwatches(swatches) {
    const names = swatches.map((swatch) => strings().names[colorName(getComputedStyle(swatch).backgroundColor)]);
    swatches.forEach((swatch, i) => {
      const same = names.filter((name) => name === names[i]).length;
      swatch.setAttribute('aria-label', same > 1 ? names[i] + ' ' + names.slice(0, i + 1).filter((name) => name === names[i]).length : names[i]);
    });
  }
  let menuFor = null;

  // The session id, read from the row's React fiber (this script runs in the
  // page's own world). Without it the title stands in: renaming then drops the
  // color, and two sessions with one title share one.
  const rowTitle = (row) => row.querySelector('[data-row-label]')?.textContent.trim() || null;
  function fiberId(row) {
    for (let fiber = fiberOf(row), depth = 0; fiber && depth < 8; fiber = fiber.return, depth++) {
      const id = fiber.memoizedProps?.conversationUuid;
      if (id) return String(id);
    }
    return null;
  }
  const sessionId = (row) => fiberId(row) || rowTitle(row);

  function applyColors() {
    const scope = document.querySelector('.dframe-nav-scroll');
    if (!scope) return;
    for (const row of scope.querySelectorAll('[data-row]')) {
      const color = sessionColors[sessionId(row)] ?? sessionColors[rowTitle(row)];
      setAttribute(row, 'data-up-color', COLORS.includes(color) ? color : null);
    }
  }

  function setSessionColor(id, color) {
    if (color) sessionColors[id] = color;
    else delete sessionColors[id];
    store('colors', JSON.stringify(sessionColors));
    applyColors();
  }

  // Remember which row a menu is about to open for.
  function noteRow(event) {
    const row = event.target.closest?.('.dframe-nav-scroll [data-row]');
    const id = row && sessionId(row);
    menuFor = id ? { id, at: Date.now() } : null;
  }
  const listen = { capture: true, signal: stop.signal };
  document.addEventListener('contextmenu', noteRow, listen);
  document.addEventListener('pointerdown', (event) => event.target.closest?.('[data-row-action]') && noteRow(event), listen);

  function enhanceMenu() {
    if (!menuFor || Date.now() - menuFor.at > 1500) return;
    // The session menu is the one with a Rename item; its items sit in a scroll container.
    const scroll = document.querySelector('[data-testid="rename-session-trigger"]')?.closest('[data-cds-sheet-scroll]');
    if (!scroll || scroll.hasAttribute('data-up-menu')) return;
    const menu = scroll.closest('[role="menu"]') ?? scroll;
    scroll.setAttribute('data-up-menu', '');
    const { id } = menuFor;
    const current = sessionColors[id];
    const box = element('div', 'up-swatches');
    box.append(element('span', 'up-swatches-label', strings().color));
    const pick = (color) => {
      setSessionColor(id, color);
      for (const target of [document.activeElement, menu]) target?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    };
    for (const name of ['', ...COLORS]) {
      const swatch = element('button', 'up-swatch' + (name === (current ?? '') ? ' up-swatch-on' : ''));
      swatch.type = 'button';
      // No tooltip: the dot shows the color.
      swatch.setAttribute('aria-pressed', String(name === (current ?? '')));
      if (!name) swatch.setAttribute('aria-label', strings().noColor);
      if (name) swatch.setAttribute('data-up-color', name);
      else swatch.classList.add('up-swatch-none');
      swatch.addEventListener('click', (event) => {
        event.stopPropagation();
        pick(name || null);
      });
      box.append(swatch);
    }
    // Before the last separator, which sets Archive and Delete apart.
    const separators = scroll.querySelectorAll(':scope > [role="separator"]');
    const last = separators[separators.length - 1];
    if (last) last.before(last.cloneNode(true), box);
    else scroll.append(box);
    nameSwatches([...box.querySelectorAll('.up-swatch[data-up-color]')]); // needs them in the page
  }

  let marking = null;

  function update() {
    marking ??= requestAnimationFrame(() => {
      marking = null;
      if (stopped) return;
      markSessions();
      applyColors();
      enhanceMenu();
    });
  }

  // React re-renders the sidebar, and a row's state also changes in place.
  const observer = new MutationObserver(update);
  observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ['data-kind', 'data-attention', 'aria-label', 'aria-current', 'data-selected'] });
  // Follow Claude's language setting right away.
  const langObserver = new MutationObserver(update);
  langObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  // Removes everything this run added to the page and stops its work.
  window.__cdxSessionStatusTeardown = function () {
    stopped = true;
    stop.abort();
    observer.disconnect();
    langObserver.disconnect();
    if (marking !== null) cancelAnimationFrame(marking);
    document.documentElement.removeAttribute('data-up-palette');
    document.documentElement.removeAttribute('data-up-fill');
    document.querySelectorAll('.up-swatches').forEach((node) => node.remove());
    document.querySelectorAll('[data-up-menu]').forEach((node) => node.removeAttribute('data-up-menu'));
    for (const name of ['data-up-session', 'data-up-badge', 'data-up-color']) {
      document.querySelectorAll('[' + name + ']').forEach((node) => node.removeAttribute(name));
    }
    window.__cdxSessionStatusTeardown = null;
  };
  update();
})();
