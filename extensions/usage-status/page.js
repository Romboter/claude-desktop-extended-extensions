import { sidebarMenu } from "../../shared/sidebar-menu.js";
import { sessionState } from "../../shared/session-state.js";
/*
 * usage_status_page.js - page half of "Usage status" (Windows
 * build), injected by the cdx loader into claude.ai pages.
 *
 * Ported from UI+ for Claude (MIT, (c) Lukas van Uden,
 * https://github.com/LukasvanUden/ui-plus-for-claude, Extension/widget.js):
 * plan usage with pace in the sidebar and Claude's usage popover, and the
 * open session's context. State badges and colors are in session-status.
 *
 * Reads var __CDX_OPTS = { enabled } (prepended by the loader).
 * Idempotent: every run first calls window.__cdxUsageStatusTeardown() of the
 * previous run; with enabled false it stops there, leaving nothing behind.
 */
(function () {
  const WIDGET_ID = 'usage-pace';
  const HOUR_MS = 3_600_000;
  const WINDOW_MS = { session: 5 * HOUR_MS, weekly_all: 7 * 24 * HOUR_MS, weekly_scoped: 7 * 24 * HOUR_MS };
  const ON_PACE_POINTS = 3;
  const POLL_MS = 60_000;
  // Until there is usage to show (signing in, switching accounts), ask sooner.
  const RETRY_MS = 5_000;
  // A request that hangs, as one can while Claude switches accounts, must not
  // stop the polling.
  const FETCH_TIMEOUT_MS = 15_000;
  const ACCOUNT_CHECK_MS = 2_000;
  const ROW_STATE = ['data-testid', 'data-nav-item', 'data-state', 'data-active', 'data-selected', 'data-highlighted', 'data-row-lit', 'data-disabled'];
  const GAUGE_PATHS = ['M3.8 14.2a6.8 6.8 0 1 1 12.4 0', 'M10 11.2l3.2-3.4'];

  const STRINGS = {
    en: {
      title: 'Usage',
      fiveHour: 'Session limit',
      weekly: (name) => 'Weekly \u00b7 ' + name,
      allModels: 'all models',
      hoursMinutes: (h, m) => (h > 0 ? h + ' hr ' : '') + m + ' min',
      over: (d) => d + '% over pace',
      under: (d) => d + '% under pace',
      onPace: 'On pace',
      context: 'Context',
      used: (percent) => percent + ' used',
      compact: 'Compact session',
      showRail: 'Show session rail',
    },
    de: {
      title: 'Nutzung',
      fiveHour: 'Sitzungslimit',
      weekly: (name) => 'W\u00f6chentlich \u00b7 ' + name,
      allModels: 'alle Modelle',
      hoursMinutes: (h, m) => (h > 0 ? h + ' Std. ' : '') + m + ' Min.',
      over: (d) => d + ' % \u00fcber Plan',
      under: (d) => d + ' % unter Plan',
      onPace: 'Im Plan',
      context: 'Kontext',
      used: (percent) => percent + ' genutzt',
      compact: 'Sitzung komprimieren',
      showRail: 'Sitzungsleiste anzeigen',
    },
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function formatReset(resetAt, kind, now, strings, locale) {
    if (resetAt === null) return null;
    if (kind === 'session') {
      const minutes = Math.max(1, Math.ceil((resetAt - now) / 60_000));
      return strings.hoursMinutes(Math.floor(minutes / 60), minutes % 60);
    }
    return new Intl.DateTimeFormat(locale, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
      .format(new Date(resetAt));
  }

  // Same rows as Claude's own usage popover, which reads the `limits` list;
  // older responses only have the five_hour and seven_day windows.
  function limitsOf(usage) {
    if (Array.isArray(usage?.limits)) return usage.limits;
    return [
      { kind: 'session', percent: usage?.five_hour?.utilization, resets_at: usage?.five_hour?.resets_at },
      { kind: 'weekly_all', percent: usage?.seven_day?.utilization, resets_at: usage?.seven_day?.resets_at },
    ];
  }

  function buildView(usage, now, lang, locale) {
    if (!usage) return null;
    const strings = STRINGS[lang] ?? STRINGS.en;
    let pace = null;
    const rows = limitsOf(usage).flatMap((limit) => {
      const windowMs = WINDOW_MS[limit?.kind];
      const model = String(limit?.scope?.model?.display_name ?? '').trim();
      if (!windowMs || !Number.isFinite(limit.percent) || (limit.kind === 'weekly_scoped' && !model)) return [];

      const label = limit.kind === 'session'
        ? strings.fiveHour
        : strings.weekly(limit.kind === 'weekly_all' ? strings.allModels : model);
      const used = clamp(Math.floor(limit.percent), 0, 100);
      const parsedReset = Date.parse(limit.resets_at ?? '');
      const resetAt = Number.isFinite(parsedReset) ? parsedReset : null;
      const elapsed = resetAt === null ? null : clamp(100 - ((resetAt - now) / windowMs) * 100, 0, 100);

      if (limit.kind === 'weekly_all' && elapsed !== null) {
        const delta = Math.round(used - elapsed);
        pace = Math.abs(delta) <= ON_PACE_POINTS ? strings.onPace : delta > 0 ? strings.over(delta) : strings.under(-delta);
      }
      const time = elapsed === null
        ? null
        : { shared: Math.min(used, elapsed), end: Math.max(used, elapsed), over: used > elapsed };
      const reset = formatReset(resetAt, limit.kind, now, strings, locale);
      return [{ kind: limit.kind, model, label, used, time, meta: used + '%' + (reset ? ' \u00b7 ' + reset : '') }];
    });
    return { rows, pace };
  }

  // tests only. Not `module.exports`: the bundler would hand this file a fake `module` and it would draw nothing.
  if (typeof __cdxTest === 'object') __cdxTest.buildView = buildView;
  if (typeof document === 'undefined') return;

  // Teardown of an earlier run, then stop when the switch is off.
  if (typeof window.__cdxUsageStatusTeardown === 'function') {
    try { window.__cdxUsageStatusTeardown(); } catch {}
  }
  window.__cdxUsageStatusTeardown = null;
  const opts = typeof __CDX_OPTS === 'object' && __CDX_OPTS ? __CDX_OPTS : {};
  if (opts.enabled !== true) return;

  const SECTION_HEADERS = /^(Projects|Projekte|Pinned|Angeheftet|Recents|Zuletzt verwendet|Ungrouped|Nicht gruppiert)$/i;
  const MORE = /^(More|Mehr)$/i;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Preferences live in claude.ai's localStorage, under the add-on's first
  // name, Usage Pace; everything defaults to on.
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

  let collapsed = stored('collapsed') === '1';
  // Everything a run starts is stopped through these on teardown.
  const stop = new AbortController();
  const observers = [];
  let stopped = false;
  let accountTimer = null;
  let usage = null;
  let view = null;
  let version = 0;
  let widget = null;
  let header = null;
  let headerLabel = null;
  let headerPace = null;
  let rows = null;
  let before = null;
  let scheduled = null;
  let timer = null;

  function strings() {
    return STRINGS[language()] ?? STRINGS.en;
  }

  function language() {
    return (document.documentElement.lang || navigator.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
  }

  function visible(element) {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function findLabel(pattern) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('#' + WIDGET_ID)) continue;
      if (pattern.test(node.nodeValue.trim()) && visible(parent)) return parent;
    }
    return null;
  }

  // Grey up to where usage and time agree; the colored segment below it
  // spans to whichever of the two is further along.
  function timeLine(time, className) {
    const line = element('div', 'up-time ' + className);
    line.dataset.version = String(version);
    if (time) {
      const difference = element('div', 'up-segment ' + (time.over ? 'up-segment-over' : 'up-segment-buffer'));
      difference.style.width = time.end + '%';
      const shared = element('div', 'up-segment up-segment-elapsed');
      shared.style.width = time.shared + '%';
      line.append(difference, shared);
    }
    return line;
  }

  // Sidebar -----------------------------------------------------------------

  // The widget goes right before the sidebar's recents/projects block. Claude's
  // layout classes work in every language; the block keeps the lists of the
  // other modes (chat, cowork, code) mounted but hidden, so the first label
  // that shows belongs to the current one. The English and German labels are
  // the fallback: the lowest container holding "More" and the first section
  // header, right before the block with that header. The More row can show
  // the page last opened from its menu instead, and a "More" elsewhere would
  // make that container the whole window: it has to be a narrow column.
  function findSlot() {
    const label = [...document.querySelectorAll('.dframe-nav-scroll .dframe-recents-by-mode .df-label-inset span')].find(visible);
    const recents = label?.closest('.dframe-recents-by-mode');
    if (recents) return { parent: recents.parentElement, before: recents, header: label };

    const more = findLabel(MORE);
    const sectionHeader = more && findLabel(SECTION_HEADERS);
    if (!sectionHeader) return null;
    let parent = more.parentElement;
    while (parent && !parent.contains(sectionHeader)) parent = parent.parentElement;
    if (!parent || parent.getBoundingClientRect().width > window.innerWidth / 2) return null;
    let block = sectionHeader;
    while (block.parentElement !== parent) block = block.parentElement;
    return { parent, before: block, header: sectionHeader };
  }

  function setCollapsed(value) {
    collapsed = value;
    store('collapsed', value);
    widget.classList.toggle('up-collapsed', value);
    header?.setAttribute('aria-expanded', String(!value));
  }

  function gaugeIcon() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('width', '1em');
    svg.setAttribute('height', '1em');
    svg.setAttribute('fill', 'none');
    svg.append(...GAUGE_PATHS.map((d) => {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      return path;
    }));
    return svg;
  }

  // "Usage" is a copy of the sidebar's last row ("More"), so it looks and
  // hovers like its neighbours. React ignores the copy, so clicks stay ours.
  // Text size, icon size and the space between them, measured on the row the header copies: that row may
  // get them from its container, which the copy is not inside. The stylesheet covers a hidden row.
  function matchRow(row, header, gauge) {
    const icon = row.querySelector('[data-cds="Icon"], svg');
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    let text = walker.nextNode();
    while (text && !text.nodeValue.replace(/\p{Co}/gu, '').trim()) text = walker.nextNode();
    const box = icon?.getBoundingClientRect();
    if (!box?.width || !text) return;
    const label = text.parentElement;
    const style = getComputedStyle(label);
    header.style.fontSize = style.fontSize;
    header.style.fontWeight = style.fontWeight;
    header.style.lineHeight = style.lineHeight;
    header.style.paddingLeft = getComputedStyle(row).paddingLeft;
    header.style.borderLeftWidth = getComputedStyle(row).borderLeftWidth;
    gauge.style.width = gauge.style.height = box.width + 'px';
    gauge.style.marginRight = '0';
    header.style.columnGap = Math.max(0, label.getBoundingClientRect().left - box.right) + 'px';
  }

  function buildHeader(group) {
    const template = [...(group?.querySelectorAll('button') ?? [])].pop();
    const button = template ? template.cloneNode(true) : element('button');
    // Claude draws icons with an icon font: the gauge replaces the glyph and
    // takes its size from the icon's font size.
    const icon = button.querySelector('[data-cds="Icon"], svg');
    const gauge = gaugeIcon();
    if (icon instanceof SVGElement) icon.replaceWith(gauge);
    else if (icon) icon.replaceChildren(gauge);
    else button.prepend(gauge);
    // Drop what marks the copied row's own state or identity. Other data- attributes stay: they style it.
    for (const node of [button, ...button.querySelectorAll('*')]) {
      for (const { name } of [...node.attributes]) {
        if (name === 'id' || name.startsWith('aria-') || ROW_STATE.includes(name)) node.removeAttribute(name);
      }
    }
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    const texts = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (/\p{Co}/u.test(node.nodeValue)) node.nodeValue = node.nodeValue.replace(/\p{Co}/gu, ''); // icon-font glyphs
      if (node.nodeValue.trim() && !gauge.contains(node)) texts.push(node);
    }
    texts.slice(1).forEach((node) => node.remove());
    // Keep only the gauge and the label: dots, badges, hints and other icons on the copied row go.
    for (const node of button.querySelectorAll('*')) {
      if (!gauge.contains(node) && !node.contains(gauge) && !node.textContent.trim()) node.remove();
    }
    headerLabel = texts[0]?.parentElement ?? button.appendChild(element('span'));
    headerPace = element('span', 'up-pace');
    button.append(headerPace);
    button.type = 'button';
    button.classList.add('up-header');
    if (template) matchRow(template, button, gauge);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      setCollapsed(!collapsed);
    });
    return button;
  }

  function renderSidebar() {
    if (!widget) {
      widget = element('div');
      widget.id = WIDGET_ID;
      rows = element('div', 'up-rows');
      widget.append(rows);
    }
    rows.replaceChildren(...view.rows.map((row) => {
      const top = element('div', 'up-top');
      top.append(element('span', 'up-label', row.label), element('span', 'up-meta', row.meta));
      const track = element('div', 'up-track');
      const fill = element('div', row.used >= 80 ? 'up-fill up-ctx-full' : 'up-fill'); // same warning point as Context
      fill.style.width = row.used + '%';
      track.append(fill);
      const container = element('div', 'up-row');
      container.append(top, timeLine(row.time, 'up-in-sidebar'), track);
      return container;
    }));
    if (header) {
      headerLabel.textContent = strings().title;
      headerPace.textContent = view.pace ?? '';
    }
    syncSidebarContext();
  }

  // The open conversation's context as a last bar under the limits. It reads
  // the rail's Context card (see railContext) while that is mounted, and
  // otherwise asks Claude's own bridge for the same summary, so the bar also
  // works with the rail hidden. Updated in place, never rebuilt, so it cannot
  // loop.
  function syncSidebarContext() {
    syncContextRow();
  }

  function syncContextRow() {
    if (!rows) return;
    let row = rows.querySelector(':scope > .up-ctx-row');
    const apiPct = ctxApi.id !== null && ctxApi.id === openSessionId() ? ctxApi.pct : null;
    const pct = railContext()?.pct ?? apiPct;
    if (pct === null) {
      row?.remove();
      return;
    }
    if (!row) {
      row = element('div', 'up-row up-ctx-row');
      const top = element('div', 'up-top');
      top.append(element('span', 'up-label'), element('span', 'up-meta'));
      const track = element('div', 'up-track');
      track.append(element('div', 'up-fill'));
      row.append(top, element('div', 'up-time up-in-sidebar up-spacer'), track);
      rows.append(row);
    }
    const used = Math.round(pct) + '%';
    // "Context 40%" on the left, "394K / 1M" on the right when the bridge gave
    // token counts for this session.
    setText(row.querySelector('.up-label'), strings().context);
    const tokens = ctxApi.id !== null && ctxApi.id === openSessionId() && ctxApi.used !== null && ctxApi.max !== null
      ? formatTokens(ctxApi.used) + ' / ' + formatTokens(ctxApi.max)
      : '';
    setText(row.querySelector('.up-meta'), tokens ? used + ' \u00b7 ' + tokens : used);
    const fill = row.querySelector('.up-fill');
    if (fill.style.width !== used) fill.style.width = used;
    fill.classList.toggle('up-ctx-full', pct >= 80);
  }

  // Context from Claude's preload bridge (window['claude.web'].LocalSessions):
  // the summary the rail itself asks for, by the open session's id, which is
  // the sidebar row's key without its "code:" prefix. Local sessions only.
  let ctxApi = { id: null, pct: null, used: null, max: null };
  let ctxFetching = false;

  // 394636 -> "395K", 1000000 -> "1M", 1250000 -> "1.3M".
  function formatTokens(count) {
    const trim = (value) => String(Math.round(value * 10) / 10);
    if (count >= 1_000_000) return trim(count / 1_000_000) + 'M';
    if (count >= 1_000) return Math.round(count / 1_000) + 'K';
    return String(Math.round(count));
  }

  function openSessionId() {
    const main = document.querySelector('.dframe-nav-scroll [data-row-main-button][aria-current="page"], .dframe-nav-scroll [data-row-main-button][data-selected="focused"]');
    const key = main?.closest('[data-row-key]')?.dataset.rowKey ?? '';
    return key.startsWith('code:') ? key.slice(5) : null;
  }

  // A session that is still loading answers nothing; ask again a few times.
  const CONTEXT_RETRY_MS = [1500, 4000, 10_000, 30_000];
  let retryCount = 0;
  let retryId = null;
  let retryTimer = null;

  // { pct, used, max } from a summary; used and max are null without counts.
  function readContext(result) {
    const max = result?.rawMaxTokens > 0 ? result.rawMaxTokens : null;
    const used = Number.isFinite(result?.totalTokens) ? result.totalTokens : null;
    let pct = Number.isFinite(result?.percentage) ? result.percentage : null;
    if (pct === null && max !== null && used !== null) pct = (used / max) * 100;
    return pct === null ? null : { pct, used: max === null ? null : used, max };
  }

  async function refreshContext() {
    if (stopped || ctxFetching) return;
    const id = openSessionId();
    const api = window['claude.web']?.LocalSessions;
    if (!id || typeof api?.getContextUsageSummary !== 'function') {
      if (ctxApi.id !== id || ctxApi.pct !== null) {
        ctxApi = { id, pct: null, used: null, max: null };
        if (view) syncSidebarContext();
      }
      return;
    }
    if (retryId !== id) {
      retryId = id;
      retryCount = 0;
      clearTimeout(retryTimer);
    }
    ctxFetching = true;
    try {
      let got = readContext(await api.getContextUsageSummary(id));
      if (got === null && typeof api.getContextUsage === 'function') got = readContext(await api.getContextUsage(id));
      if (!stopped && id === openSessionId()) {
        // A turn in progress answers nothing: keep what this session showed.
        ctxApi = got === null
          ? (ctxApi.id === id ? ctxApi : { id, pct: null, used: null, max: null })
          : { id, pct: clamp(got.pct, 0, 100), used: got.used, max: got.max };
        if (view) syncSidebarContext();
        clearTimeout(retryTimer);
        if (got !== null) retryCount = 0;
        else if (retryCount < CONTEXT_RETRY_MS.length) retryTimer = setTimeout(refreshContext, CONTEXT_RETRY_MS[retryCount++]);
      }
    } catch {} finally {
      ctxFetching = false;
    }
  }

  // The summary is asked for when a session opens, when the open session's
  // turn ends, and every 15 seconds while its turn runs. Nothing runs while
  // it is idle.
  let lastOpenId = null;
  let lastOpenState = null;
  let midTurnTimer = null;
  const MID_TURN_MS = 15_000;

  function scheduleMidTurn() {
    midTurnTimer = setTimeout(() => {
      refreshContext();
      scheduleMidTurn();
    }, MID_TURN_MS);
  }

  function noteOpenState(id, state) {
    const was = lastOpenId === id ? lastOpenState : null;
    lastOpenId = id;
    lastOpenState = state;
    if (was === state) return;
    clearTimeout(midTurnTimer);
    if (state === 'running') {
      scheduleMidTurn();
    } else if (was === 'running') {
      refreshContext();
    }
  }

  // Like Claude's own sidebar entries: "Edit sidebar" hides Usage, and the More menu then offers it back.
  let pinned = opts.pinned !== false;
  function togglePinned() {
    pinned = !pinned;
    window.cdx?.setOption?.('usage-status', 'pinned', pinned)?.catch(() => {});
    menu.repaint();
    place();
  }
  const menu = sidebarMenu({
    id: 'usage', label: strings().title, icon: gaugeIcon, row: '#' + WIDGET_ID, after: 'end',
    isPinned: () => pinned, toggle: togglePinned, activate: () => { if (!pinned) togglePinned(); },
  });

  function place() {
    if (!widget) return;
    if (!view || !pinned || menu.isInlineEditOpen()) {
      widget.remove();
      return;
    }
    if (widget.isConnected && before?.isConnected && widget.nextElementSibling === before) return;
    const slot = findSlot();
    if (!slot) {
      widget.remove();
      return;
    }
    before = slot.before;
    if (!header) {
      // Skip our own rows: Cache warm mounts here too, and copying its switch squashes the header.
      let group = before.previousElementSibling;
      while (group && (group === widget || group.id.startsWith('cdx-'))) group = group.previousElementSibling;
      header = buildHeader(group);
      widget.prepend(header);
      setCollapsed(collapsed);
      renderSidebar();
    }
    const inset = slot.header.getBoundingClientRect().left - slot.parent.getBoundingClientRect().left;
    rows.style.padding = '0 ' + Math.max(8, Math.round(inset)) + 'px';
    header.style.paddingRight = Math.max(8, Math.round(inset)) + 'px'; // the pace text ends where the rows' right edge does
    slot.parent.insertBefore(widget, before);
  }

  // Popover -----------------------------------------------------------------

  // Claude's usage popover: its header links to /settings/usage, the limits
  // follow right after it, and each limit is a meter (a progressbar in older
  // versions) labelled by its row title. The link sits directly in the header
  // or in a group of icon buttons at its end.
  function usageSection() {
    const root = document.getElementById('portal-root') ?? document.body;
    const link = root.querySelector('[data-cds="Popover"] a[href="/settings/usage"]');
    let headerRow = link?.parentElement;
    while (headerRow && !headerRow.nextElementSibling && headerRow.parentElement?.closest('[data-cds="Popover"]')) {
      headerRow = headerRow.parentElement;
    }
    const list = headerRow?.nextElementSibling;
    if (!list) return null;
    const end = [...headerRow.children].find((child) => child.contains(link));
    return { end, headerRow, list };
  }

  const BAR = '[role="meter"], [role="progressbar"]';

  // The time line goes right above the bar: above Claude's meter element, or
  // above the progressbar itself.
  function barBlock(bar) {
    return bar.closest('[data-cds="Meter"]') ?? bar;
  }

  // Claude's popover titles the weekly limit for all models just "Weekly".
  const POPOVER_TITLES = {
    session: /^(Session limit|Sitzungslimit|5-Stunden-Limit)$/i,
    weekly_all: /^(Weekly|W\u00f6chentlich)( \u00b7 (all models|alle Modelle))?$/i,
  };

  function rowTitled(title) {
    if (!title) return null;
    return view.rows.find((row) => row.label === title)
      ?? view.rows.find((row) => POPOVER_TITLES[row.kind]?.test(title))
      ?? view.rows.find((row) => row.kind === 'weekly_scoped' && title.includes(row.model))
      ?? null;
  }

  function titleOf(bar) {
    const ids = (bar.getAttribute('aria-labelledby') || barBlock(bar).getAttribute('aria-labelledby') || '').split(/\s+/);
    for (const id of ids) {
      const text = id && document.getElementById(id)?.textContent.trim();
      if (text) return text;
    }
    return null;
  }

  // Runs on every DOM change, so it only touches what is missing or outdated
  // and never triggers itself again.
  function enhancePopover() {
    const section = usageSection();
    if (!section) return;
    const { end, headerRow, list } = section;
    const bars = [...list.querySelectorAll(BAR)];
    // Claude groups the limit rows in one inset block; blocks below it, such
    // as cloud session credits, have meters of their own. Older popovers list
    // the rows directly, each with its bar as a direct child.
    const rowsBlock = bars.length > 0 ? [...list.children].find((child) => child.contains(bars[0])) : null;
    const limits = rowsBlock && !rowsBlock.querySelector(':scope > :is(' + BAR + ', [data-cds="Meter"])') ? rowsBlock : list;

    // Only one context block, first in the limits block: an earlier render
    // may have placed one elsewhere before the popover finished loading.
    for (const block of list.querySelectorAll('.up-context')) {
      if (block.parentElement !== limits) block.remove();
    }
    syncContext(limits);

    let pace = headerRow.querySelector(':scope > .up-popover-pace');
    if (!view) {
      pace?.remove();
      bars.forEach((bar) => {
        const previous = barBlock(bar).previousElementSibling;
        if (previous?.classList.contains('up-time')) previous.remove();
      });
      return;
    }

    if (!pace) {
      pace = element('span', 'up-popover-pace');
      headerRow.insertBefore(pace, end ?? null);
    }
    if (pace.textContent !== (view.pace ?? '')) pace.textContent = view.pace ?? '';

    // Time lines only for the limits, not for meters such as credits.
    const limitBars = bars.filter((bar) => limits.contains(bar));
    limitBars.forEach((bar, index) => {
      const block = barBlock(bar);
      const row = rowTitled(titleOf(bar)) ?? (limitBars.length === view.rows.length ? view.rows[index] : null);
      const current = block.previousElementSibling?.classList.contains('up-time') ? block.previousElementSibling : null;
      if (!row?.time) {
        current?.remove();
        return;
      }
      let line = current;
      if (current?.dataset.version !== String(version)) {
        line = timeLine(row.time, 'up-in-popover');
        if (current) current.replaceWith(line);
        else block.before(line);
      }
      // Near the limit Claude paints its bar in a warning color instead of
      // the accent; the "over" segment then turns red to stay distinct.
      // Claude's meter names its color; for a plain progressbar, .up-time
      // carries the accent as its invisible outline color to compare with.
      const fill = bar.querySelector('[data-usage-bar-fill]') ?? bar.firstElementChild;
      const variant = block.dataset.variant;
      const warning = variant
        ? variant !== 'accent'
        : Boolean(fill) && getComputedStyle(fill).backgroundColor !== getComputedStyle(line).outlineColor;
      line.classList.toggle('up-on-warning', warning);
    });
  }

  // Context -----------------------------------------------------------------

  // Claude moved the session's context usage and "Compact session" out of
  // this popover into the Context card of the session rail, right of the
  // conversation. The card stays mounted while collapsed and marks its
  // headline with data-rail-context-summary and data-rail-context-pct, so the
  // popover mirrors it above the limits, with a button that presses the
  // card's own, and a copy of the card's bar colored by what fills the
  // context (messages, tools, skills...). With the rail hidden, the button
  // shows the rail instead.
  const COMPACT = /^(Compact session|Sitzung komprimieren)$/i;
  const SHOW_RAIL = 'button[aria-label="Show session rail"], button[aria-label="Sitzungsleiste anzeigen"]';

  function railContext() {
    const summary = document.querySelector('section [data-rail-context-summary]');
    if (!summary) return null;
    const pct = Number(summary.getAttribute('data-rail-context-pct') ?? NaN);
    const section = summary.closest('section');
    const compact = [...section.querySelectorAll('button')].find((button) => COMPACT.test(button.textContent.trim())) ?? null;
    const bar = section.querySelector('[data-cds="StackedMeter"]');
    return { text: summary.textContent.trim(), pct: Number.isFinite(pct) ? clamp(pct, 0, 100) : null, compact, bar };
  }

  function linkButton(className, text, onClick) {
    const button = element('button', 'up-link ' + className, text);
    button.type = 'button';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      onClick();
    });
    return button;
  }

  // Same markup and classes as the rows of Claude's popover; only the bar is
  // drawn by widget.css.
  function buildContext() {
    const block = element('div', 'up-context flex flex-col gap-xs');
    const head = element('div', 'flex items-baseline justify-between gap-sm text-body');
    head.append(
      element('span', 'up-context-title min-w-0 font-medium text-primary'),
      element('span', 'up-context-value shrink-0 whitespace-nowrap text-footnote tabular-nums text-muted-as-secondary'),
    );
    const track = element('div', 'up-context-track');
    track.append(element('div', 'up-context-fill'));
    const stacked = element('div', 'up-context-stacked');
    const foot = element('div', 'up-context-foot text-footnote text-muted-as-secondary');
    foot.append(
      element('span', 'up-context-caption'),
      linkButton('up-context-action', '', () => {
        const context = railContext();
        (context ? context.compact : document.querySelector(SHOW_RAIL))?.click();
      }),
    );
    block.append(head, track, stacked, foot);
    return block;
  }

  // What each popover's bar copy was made from, to copy again on changes.
  const barSources = new WeakMap();

  // A copy that keeps the look but nothing to focus, hover or point to.
  function quietCopy(node) {
    const copy = node.cloneNode(true);
    for (const element of [copy, ...copy.querySelectorAll('*')]) {
      for (const { name } of [...element.attributes]) {
        if (name === 'id' || name === 'tabindex' || name === 'role' || name.startsWith('aria-')) element.removeAttribute(name);
      }
    }
    copy.setAttribute('aria-hidden', 'true');
    return copy;
  }

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function setHidden(node, hidden) {
    if (node.hidden !== hidden) node.hidden = hidden;
  }

  function syncContext(host) {
    let block = host.querySelector(':scope > .up-context');
    const context = railContext();
    const showRail = context ? null : document.querySelector(SHOW_RAIL);
    if (!context && !showRail) {
      block?.remove();
      return;
    }
    if (!block) block = buildContext();
    if (host.firstElementChild !== block) host.prepend(block);

    const text = strings();
    const pct = context?.pct ?? null;
    const percent = pct === null
      ? ''
      : new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'percent', maximumFractionDigits: 0 }).format(pct / 100);
    setText(block.querySelector('.up-context-title'), text.context);
    setText(block.querySelector('.up-context-value'), pct === null ? (context?.text ?? '') : text.used(percent));
    setText(block.querySelector('.up-context-caption'), pct === null ? '' : context.text);
    // Claude's colored bar where the card has one, else a plain bar.
    const stacked = block.querySelector('.up-context-stacked');
    const source = context?.bar?.outerHTML ?? '';
    if ((barSources.get(stacked) ?? '') !== source) {
      barSources.set(stacked, source);
      stacked.replaceChildren(...(context?.bar ? [quietCopy(context.bar)] : []));
    }
    setHidden(stacked, !source);
    const track = block.querySelector('.up-context-track');
    setHidden(track, pct === null || Boolean(source));
    const fill = track.firstElementChild;
    const width = (pct ?? 0) + '%';
    if (fill.style.width !== width) fill.style.width = width;
    if (fill.classList.contains('up-context-full') !== pct >= 80) fill.classList.toggle('up-context-full');

    const action = block.querySelector('.up-context-action');
    setText(action, context ? (context.compact?.textContent.trim() || text.compact) : text.showRail);
    setHidden(action, Boolean(context) && !context.compact);
    const disabled = Boolean(context?.compact?.disabled);
    if (action.disabled !== disabled) action.disabled = disabled;
  }

  // Open session --------------------------------------------------------------

  // The context is asked for again when the open session changes or its turn ends.
  function noteOpenSession() {
    const id = openSessionId();
    if (!id) return;
    const main = document.querySelector('.dframe-nav-scroll [data-row-key="code:' + CSS.escape(id) + '"] [data-row-main-button]');
    if (main) noteOpenState(id, sessionState(main.closest('[data-row]') ?? main) ?? 'idle');
  }

  let marking = null;

  function scheduleOpenSession() {
    marking ??= requestAnimationFrame(() => {
      marking = null;
      if (stopped) return;
      noteOpenSession();
      if (ctxApi.id !== openSessionId()) refreshContext();
    });
  }

  // Data --------------------------------------------------------------------

  // Without usage (signed out, or an account without plan limits) both
  // places drop what they showed.
  function render() {
    if (stopped) return;
    view = buildView(usage, Date.now(), language(), document.documentElement.lang || undefined);
    version += 1;
    if (view) renderSidebar();
    place();
    enhancePopover();
    noteOpenSession();
    if (ctxApi.id !== openSessionId()) refreshContext();
  }

  async function fetchJson(path) {
    const response = await fetch(path, { credentials: 'include', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    return response.ok ? response.json() : null;
  }

  let organization = null;

  async function usageOf(id) {
    const response = await fetchJson('/api/organizations/' + encodeURIComponent(id) + '/usage');
    return Array.isArray(response?.limits) || response?.five_hour || response?.seven_day ? response : null;
  }

  // The lastActiveOrg cookie names the organization Claude shows, but right
  // after switching accounts it can still name the previous account's, whose
  // usage this account may not read. Then the organization that answered
  // last, and otherwise the first of this account's organizations with plan
  // limits (an API-only organization has none), stands in. Resolves to null
  // when none of them has usage; a network error rejects instead, so the
  // last numbers stay up.
  async function fetchUsage() {
    const tried = new Set();
    for (const id of [cookieOrganization(), organization]) {
      if (!id || tried.has(id)) continue;
      tried.add(id);
      const result = await usageOf(id);
      if (result) {
        organization = id;
        return result;
      }
    }
    const organizations = await fetchJson('/api/organizations');
    for (const { uuid } of Array.isArray(organizations) ? organizations : []) {
      if (!uuid || tried.has(uuid)) continue;
      const result = await usageOf(uuid);
      if (result) {
        organization = uuid;
        return result;
      }
    }
    organization = null;
    return null;
  }

  function cookieOrganization() {
    const value = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/)?.[1];
    return value ? decodeURIComponent(value) : null;
  }

  // One request at a time; a refresh asked for meanwhile runs right after.
  let refreshing = false;
  let refreshAgain = false;

  async function refresh() {
    if (stopped) return;
    if (refreshing) {
      refreshAgain = true;
      return;
    }
    refreshing = true;
    clearTimeout(timer);
    try {
      if (!document.hidden) {
        try {
          usage = await fetchUsage();
        } catch {}
        render();
      }
    } finally {
      refreshing = false;
      if (!stopped) timer = setTimeout(refresh, usage ? POLL_MS : RETRY_MS);
      if (refreshAgain) {
        refreshAgain = false;
        refresh();
      }
    }
  }

  function observe(callback, target, options) {
    const observer = new MutationObserver(callback);
    observer.observe(target, options);
    observers.push(observer);
  }

  // React re-renders the sidebar and mounts the popover on demand. The
  // popover is enhanced before it paints; the sidebar is re-placed shortly after.
  observe(() => {
    enhancePopover();
    if (view) syncSidebarContext();
    scheduleOpenSession();
    if (scheduled) return;
    scheduled = setTimeout(() => {
      scheduled = null;
      if (!stopped) {
        menu.sync();
        place();
      }
    }, 250);
  }, document.body, { childList: true, subtree: true });
  // The rail's context headline and its Compact button change in place.
  observe(() => {
    enhancePopover();
    if (view) syncSidebarContext();
  }, document.body, { subtree: true, characterData: true, attributeFilter: ['data-rail-context-pct', 'disabled'] });
  // A row's state changes in place too.
  observe(scheduleOpenSession, document.body, { subtree: true, attributeFilter: ['data-kind', 'data-attention', 'aria-label', 'aria-current', 'data-selected'] });

  // Follow Claude's language setting right away.
  observe(render, document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  document.addEventListener('visibilitychange', () => document.hidden || refresh(), { signal: stop.signal });
  // Switching accounts changes the lastActiveOrg cookie, often without
  // reloading the page.
  let accountCookie = cookieOrganization();
  accountTimer = setInterval(() => {
    const current = cookieOrganization();
    if (current === accountCookie) return;
    accountCookie = current;
    refresh();
  }, ACCOUNT_CHECK_MS);

  // Removes everything this run added to the page and stops its work.
  window.__cdxUsageStatusTeardown = function () {
    stopped = true;
    clearTimeout(midTurnTimer);
    clearTimeout(retryTimer);
    stop.abort();
    observers.forEach((observer) => observer.disconnect());
    clearTimeout(timer);
    clearTimeout(scheduled);
    clearInterval(accountTimer);
    if (marking !== null) cancelAnimationFrame(marking);
    widget?.remove();
    menu.remove();
    document.querySelectorAll('.up-context, .up-popover-pace, .up-time').forEach((node) => node.remove());
    window.__cdxUsageStatusTeardown = null;
  };
  refresh();
})();
