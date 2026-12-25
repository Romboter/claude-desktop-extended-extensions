"use strict";
// The see-through stylesheets, ported unchanged from claude-desktop-extra. buildCss(alpha) is the app frame; SHELL_CSS the window shell page.
// ---- CSS -----------------------------------------------------------------
// Tokens are the CDS/claude.ai ones also used by add_feature_custom_themes:
// --bg-000/100/200 are "H S% L%" triplets, so hsl(var(--bg-N) / A) keeps the
// active theme's colour and only lowers its alpha. `html` is prepended to
// every selector to out-rank a custom theme's own !important rules.
function buildCss(a) {
  var A = String(Math.round(a * 1000) / 1000);
  var P = String(Math.round(a * 100)) + "%";
  var FADE = String(Math.round(a * 50) / 100);
  function mix(v) { return "color-mix(in srgb,var(" + v + ") " + P + ",transparent)"; }
  // Only ONE layer may carry the alpha at any point of the screen: stacked
  // translucent layers multiply (0.6 over 0.6 is 0.84). In the app frame
  // .dframe-root is that layer: the wrappers around it and the page-level
  // surfaces inside it (sidebar, bg-surface-1, the Code tab's panel cards) go
  // clear. Outside the frame bg-surface-0/1 take the alpha. bg-page (the page
  // colour that sticky headers and the composer dock use to hide
  // scrolled content - hiding is exactly what a translucent window cannot do,
  // so those fade instead of masking). Surfaces are re-derived from upstream's
  // own --cds-* tokens with color-mix, so a custom theme's colours are kept.
  // bg-surface-2/3 are the CARD level - menus, popovers, the prompt box - and
  // stay solid so they read against whatever is behind the window.
  return "" +
    "html,html body,html #root,html [id=root],html .dframe-content,html .dframe-main,html main.dframe-main{background:transparent!important}" +
    // In the app frame the alpha layer is .dframe-root itself, and nothing
    // above or inside it may add a second one. Above it sit body.bg-surface-1
    // and a full-window bg-surface-1 wrapper ([data-sim-native-ground]); with
    // both tinted, the page was 0.96 and the sidebar and the Code tab's side
    // panels, one layer more, ~0.99. Pages without the frame keep body.
    "html :is(body,.bg-surface-0,.bg-surface-1,.bg-surface-2,.bg-page):has(.dframe-root){background:transparent!important}" +
    "html .dframe-root{background-color:" + mix("--cds-page-bg") + "!important}" +
    // When an animated SVG backdrop is mounted inside .dframe-content, that
    // layer carries the window alpha instead of .dframe-root so the two never
    // stack.
    "html .dframe-root[data-engine-backdrop-on]{background-color:transparent!important}" +
    "html .dframe-root [data-engine-backdrop]{opacity:" + A + "!important}" +
    // Sidebar: two classes so a custom theme's "[data-darker] .dframe-sidebar"
    // (also !important) cannot put its solid colour back.
    "html .dframe-root .dframe-sidebar,html .dframe-root .dframe-sidebar:before{background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}" +
    // Sub-2x displays ([data-own-scroll-layers], @media (resolution <= 1.99x))
    // give .dframe-nav-scroll and in-app .own-scroll-layer scrollers an opaque
    // local background when [data-engine-glass] is absent (stock, Backdrop: Off,
    // or custom themes without a backdrop - issue #340), and live claude.ai's
    // hub chat scroller ([data-claude-chat-column], [data-testid=chat-column]
    // [data-autoscroll-container]) paints `background: var(--ground) local`
    // without .own-scroll-layer (plus .dframe-content-inner::before's 1px top
    // strip). :where() keeps this at (0,0,1) !important: beats upstream's
    // non-!important rules while losing to every solid dialog, menu, listbox,
    // popover and elevated-card rule here.
    "html :where(.dframe-root) :where(.dframe-nav-scroll,.own-scroll-layer,.own-scroll-layer-in-host,.epitaxy-own-scroll-layer,[data-claude-chat-column],[data-testid=chat-column] [data-autoscroll-container]){background:transparent!important}" +
    "html :where(.dframe-root) :where(.dframe-content-inner)::before{background:transparent!important}" +
    "html .bg-surface-0{background-color:" + mix("--cds-surface-0") + "!important}" +
    "html .bg-surface-1{background-color:" + mix("--cds-surface-1") + "!important}" +
    "html .bg-page,html [data-cds-dock-masked] .in-data-cds-dock-masked\\:bg-page{background-color:" + mix("--cds-page-bg") + "!important}" +
    // The composer dock. Once a conversation has messages, Chat's sticky input
    // container ([data-chat-input-container], bg-page), its card holder and
    // dock slot wrappers ([data-cds-dock-card], [data-cds-dock-item],
    // [data-composer-block-stack], in-data-cds-dock-masked:bg-page), the
    // square ChatComposer shell and its chin, and the transcript's bottom fade
    // with its bg-page side backings paint the page colour over the frame; in
    // the Code tab the composer column and the docked column's backing/edge do
    // the same with --epitaxy-transcript-surface (and the relative-color fade
    // strip turns 85% black once that variable goes transparent unless
    // background-image is cleared too). Placed right after bg-page so (0,1,1)
    // beats bg-page / bg-surface-1 while staying below the solid surface-2/3,
    // dialog, menu, listbox and card rules below, and :where() keeps the
    // ChatComposer shell below the opt-in Frosted message input rules
    // (transparentChatComposer); !important still beats upstream's own fills.
    "html .dframe-root :where([data-chat-input-container],[data-cds=ChatComposer],.rounded-composer:has([data-cds=ChatComposer]),[data-testid=transcript-bottom-fade],[data-testid=transcript-bottom-backing-start],[data-testid=transcript-bottom-backing-end],[data-testid=transcript-bottom-gap],[data-testid=chat-column] [data-disclaimer],[data-cds-dock-card],[data-cds-dock-item],[data-composer-block-stack]){background:transparent!important}" +
    "html .dframe-root [data-cds-dock-masked] .in-data-cds-dock-masked\\:bg-page,html .dframe-root [data-chat-input-container] [data-composer-card-holder]{background:transparent!important}" +
    "html .dframe-root [data-cds-dock-masked] .in-data-cds-dock-masked\\:bg-ground{background:transparent!important}" +
    "html .dframe-root :where([data-chat-input-container],[data-cds-dock-card],[data-cds-dock-item],[data-transcript-cards])::before,html .dframe-root :where([data-chat-input-container])::after,html .dframe-root :where([data-cds=ChatComposerChin]){background:transparent!important;box-shadow:none!important}" +
    "html .dframe-root :where([data-transcript-fade-strip],[data-scroll-fade],[data-docked-column-edge]){background-image:none!important;background-color:transparent!important}" +
    "html .dframe-root :where([data-code-composer-column],[data-docked-column-backing],[data-docked-column-edge]){--epitaxy-transcript-surface:transparent!important;background-color:transparent!important}" +
    // Two dock fills the rules above miss because neither is a plain utility
    // class: the Code transcript's sticky [data-transcript-cards] slot behind
    // question and permission cards (a bare bg-[var(--epitaxy-transcript-surface,
    // var(--cds-surface-1))] outside [data-code-composer-column], wider than
    // the card) and the dock variant dock:bg-surface-1. Kept in :where() at
    // (0,1,1) so solid surface-2/3, dialog, menu, listbox and elevated-card
    // rules below still win.
    "html .dframe-root :where([data-transcript-cards],[class~=\"bg-[var(--epitaxy-transcript-surface,var(--cds-surface-1))]\"],[class~=\"dock:bg-surface-1\"]){background-color:transparent!important}" +
    // 6.28899 moved that slot's backing onto its ::before
    // (before:bg-[var(--epitaxy-transcript-surface,var(--cds-surface-1))]),
    // which the class rule above cannot reach: the box behind question cards
    // came back. Cleared on the pseudo-element.
    "html .dframe-root [class~=\"before:bg-[var(--epitaxy-transcript-surface,var(--cds-surface-1))]\"]::before{background:transparent!important}" +
    // With those backings clear, Code transcript lines met the input with a
    // hard edge and could show behind the model/mode row when the scroller
    // extends under [data-code-composer-column] (--epitaxy-docked-column-height).
    // Mask the Code scrollport ([data-epitaxy-transcript-region]
    // [data-autoscroll-container]) - NOT .epitaxy-transcript-typography, which
    // also wraps the sticky prompt pill, overview feed and in-flow cards -
    // keeping the 16px scrollbar strip opaque, sizing to the composer's top
    // edge, and dropping the fade ramp (while keeping the clip) when an in-flow
    // permission or question card sits at the bottom.
    "html .dframe-root:not([data-engine-glass]) [data-epitaxy-transcript-region] [data-autoscroll-container]{-webkit-mask-image:linear-gradient(#000,#000),linear-gradient(to bottom,#000 calc(100% - 32px),transparent 100%)!important;mask-image:linear-gradient(#000,#000),linear-gradient(to bottom,#000 calc(100% - 32px),transparent 100%)!important;-webkit-mask-size:16px calc(100% - var(--epitaxy-docked-column-height,0px)),100% calc(100% - var(--epitaxy-docked-column-height,0px))!important;mask-size:16px calc(100% - var(--epitaxy-docked-column-height,0px)),100% calc(100% - var(--epitaxy-docked-column-height,0px))!important;-webkit-mask-position:100% 0,0 0!important;mask-position:100% 0,0 0!important;-webkit-mask-repeat:no-repeat!important;mask-repeat:no-repeat!important;-webkit-mask-origin:border-box!important;mask-origin:border-box!important;-webkit-mask-clip:border-box!important;mask-clip:border-box!important;-webkit-mask-composite:source-over!important;mask-composite:add!important}" +
    "html .dframe-root:not([data-engine-glass]) [data-epitaxy-transcript-region] [data-autoscroll-container]:dir(rtl){-webkit-mask-position:0 0,0 0!important;mask-position:0 0,0 0!important}" +
    "html .dframe-root:not([data-engine-glass]) [data-epitaxy-transcript-region] [data-autoscroll-container]:has([data-transcript-cards] :is(.epitaxy-tool-card-in-flow,.epitaxy-question-card)){-webkit-mask-image:linear-gradient(#000,#000),linear-gradient(#000,#000)!important;mask-image:linear-gradient(#000,#000),linear-gradient(#000,#000)!important}" +
    "html .bg-surface-2{background-color:var(--cds-surface-2)!important}" +
    // Claude Code's whole content area is ONE rounded-card on surface-2, whose
    // warm gray (#1a1a19) reads as a tint next to the neutral surface-1 the
    // rest of the app uses. It is a page-level panel, not a card to read on,
    // so it takes surface-1 at the window alpha like everything else.
    "html .bg-surface-2.rounded-card{background-color:" + mix("--cds-surface-1") + "!important}" +
    // ...but a design-system Dialog is a card too and has exactly those two
    // classes (the Settings modal is one). It must stay solid: whatever is
    // mounted on it directly - the Extra settings panel does that when upstream's
    // markup changes - would otherwise show the page behind the dialog. The
    // extra attribute makes this the more specific rule, whatever the order.
    "html [data-cds=Dialog].bg-surface-2{background-color:var(--cds-surface-2)!important}" +
    // Inside the frame, page-coloured surfaces and the Code tab's panel cards
    // (Terminal / Diff / File, data-surface=panel) sit on .dframe-root, so
    // they go clear instead of stacking a second alpha.
    "html .dframe-root .bg-surface-1,html .dframe-root .bg-surface-2.rounded-card:not([data-cds=Dialog]),html .dframe-root [data-surface=panel]{background:transparent!important}" +
    // The docked session rail and the other side panes sit on .cds-pane-ground
    // (bg-surface-2, no rounded-card, so the card rule above misses them): a
    // page-level pane on the frame's layer, so it goes clear like the other
    // in-flow surfaces. A floating one is an elevated card and is made solid
    // again by the rule after this one.
    "html .dframe-root .cds-pane-ground{background:transparent!important}" +
    // 6.28899's docked session rail (the Environment / Context pane) is a
    // [data-session-rail-flat] container with pane-ground + bg-surface-2, not
    // .cds-pane-ground, so the solid bg-surface-2 rule kept it opaque. Cleared
    // while flat (docked); a floating rail keeps its solid ground.
    "html .dframe-root [data-session-rail-flat].pane-ground.bg-surface-2{background:transparent!important}" +
    // Elevated cards - the floating session rail (shadow-panel-md), large
    // panels (shadow-panel-lg), popovers (shadow-popover) - lie over the page,
    // so they must hide it, whatever surface class they carry. shadow-panel-sm
    // is NOT in the list: it is on in-flow panes and chips. :not(#_) puts this
    // above every clear rule here, whatever its specificity.
    "html .dframe-root .bg-surface-1:is(.shadow-panel-md,.shadow-panel-lg,.shadow-popover):not(#_){background-color:var(--cds-surface-1)!important}" +
    "html .dframe-root .bg-surface-2:is(.shadow-panel-md,.shadow-panel-lg,.shadow-popover):not(#_){background-color:var(--cds-surface-2)!important}" +
    // Notice cards in the composer stack (usage limit and the like) sit over
    // the scrolling transcript: they keep a solid ground like the composer.
    "html .dframe-root .rounded-composer.bg-surface-1:not(#_){background-color:var(--cds-surface-1)!important}" +
    // The header ground of a toolbar or page header (z-index -1, behind the
    // title row) hides the transcript scrolling under it, so like the sticky
    // strips below it takes the page colour at the window alpha instead of
    // upstream's own fill (85%, or 100% with opaque toolbars) - it follows
    // the slider.
    "html .dframe-root [data-cds=Toolbar]>[data-cds-part=toolbar-ground],html .dframe-root [data-cds=Page] [data-cds-part=page-header-ground]{--_toolbar-ground-fill:" + P + "!important;background-color:" + mix("--cds-page-bg") + "!important}" +
    "html .dframe-root[data-engine-backdrop-on] [data-cds=Toolbar]>[data-cds-part=toolbar-ground],html .dframe-root[data-engine-backdrop-on] [data-cds=Page] [data-cds-part=page-header-ground]{background:transparent!important}" +
    // A page-header-ground inside the frame is hidden. On 5.11492 Customize,
    // Artifacts and Scheduled put it straight into a plain "sticky top-0"
    // header; on 6.28899 Customize wraps it in [data-cds=Page], where the rule
    // above paints the page colour at the window alpha and upstream adds its
    // own blur, so it read as a near-solid bar either way. Clearing its
    // background did not help (it still painted dark), so it is hidden; the
    // header becomes part of the see-through page. Dialogs keep theirs.
    "html .dframe-root [data-cds-part=page-header-ground]:not([data-cds=Dialog] *){display:none!important}" +
    // Docked side panes (Background tasks and the other panes in a .tiles-slot)
    // paint a [data-cds=Panel] and its .cds-root on top of the frame: a second
    // layer, so the pane read darker than the transcript next to it. :where()
    // keeps this at (0,1,1) below solid surface-3/popover/menu/dialog rules,
    // and overlay panes (.tiles-overlay-shell) plus free-standing panels inside
    // assistant messages keep their solid surface.
    "html .dframe-root :where(.tiles-slot:not(.tiles-overlay-shell),.tiles-slot:not(.tiles-overlay-shell) [data-cds=Panel]:not(.tiles-overlay-shell,.tiles-overlay-shell *,[data-cds=AssistantMessage] *),.tiles-slot:not(.tiles-overlay-shell) [data-cds=Panel]:not(.tiles-overlay-shell,.tiles-overlay-shell *,[data-cds=AssistantMessage] *)>.cds-root){background:transparent!important;background-image:none!important}" +
    // The Code tab's content columns are tiles: each .tiles-shell paints
    // --tile-shell-ground (a page colour upstream sets inline) behind the
    // transcript, composer and panes, so the whole Code view stayed solid
    // while the sidebar next to it showed the desktop. Like the page surfaces
    // above it sits on .dframe-root, which is its backing, so it goes clear;
    // the variable is cleared too, for the borders and corner strips that
    // paint with it. No custom theme styles this surface.
    // A tile being dragged (.is-moving) floats over the tiles beneath it, so it
    // must hide them: upstream restores its ground, and it takes the page
    // colour at the window alpha like the frame layer, to stay readable.
    "html .dframe-root .tiles-shell:not(.is-moving){--tile-shell-ground:transparent!important;background:transparent!important}" +
    "html .dframe-root .tiles-shell.is-moving{background-color:" + mix("--cds-page-bg") + "!important}" +
    // Panel contents with an inline opaque code-theme colour: the terminal
    // (wrapper + xterm's scroll element) and the diff CodeView. The diff's
    // sticky file headers keep a page-coloured strip so scrolled lines fade
    // under them instead of showing through at full strength.
    "html .dframe-root [class~=\"group/terminal\"],html .dframe-root .xterm-scrollable-element,html .dframe-root .xterm-viewport,html .dframe-root [data-surface=panel] [data-cds=CodeView]{background:transparent!important}" +
    // The File tab's viewer is CodeMirror, whose generated theme class paints
    // the editor and its gutters in the code-theme colour.
    "html .dframe-root [data-surface=panel] .cm-editor,html .dframe-root [data-surface=panel] .cm-gutters{background-color:transparent!important}" +
    "html .dframe-root [data-surface=panel] .epitaxy-panel-subheader[data-sticky]{background-color:" + mix("--cds-page-bg") + "!important}" +
    // Embedded documents - artifacts, MCP app views, previews, other sites -
    // paint nothing where their own page has no background, so in a
    // see-through window the desktop would show through behind their text.
    // They get an opaque backing in the page colour, as in an opaque window
    // (an iframe or webview that upstream gives a bg-* utility keeps it).
    // Separate views (the in-app browser, WebContentsView) are opaque white
    // by default and never get this stylesheet.
    "html iframe:not([class*=bg-]),html webview:not([class*=bg-]){background-color:var(--cds-surface-1,Canvas)!important}" +
    "html .bg-surface-3,html .bg-surface-popover{background-color:var(--cds-surface-3)!important}" +
    "html [role=menu],html [role=listbox]{background-color:var(--cds-surface-3)!important}" +
    "html [class*=approval-dock]{background:transparent!important}" +
    "html .sticky.bottom-0.pointer-events-none[class*=\"bg-[var(--epitaxy-transcript-surface\"]{background-color:" + mix("--cds-surface-1") + "!important}" +
    "html .dframe-root .sticky.bottom-0.pointer-events-none[class*=\"bg-[var(--epitaxy-transcript-surface\"]{background-color:transparent!important}" +
    "html .scroll-fade-strip-top,html .scroll-fade-strip-bottom,html .page-fade-t,html .page-fade-b{opacity:" + FADE + "!important}";
}
// The window's own shell page (title bar / boot placeholder / error UI).
// The shell page also paints a "boot placeholder" (sidebar row shapes) that
// an opaque claude.ai view normally covers; with a see-through view on top it
// shows through as ghost rectangles behind the sidebar, so hide it. The drag
// strip is left alone - it is the window's drag region.
var SHELL_CSS = "html,html body{background:transparent!important}" +
  "html #boot-placeholder-sidebar,html #boot-placeholder-sidebar-rows,html [class*=boot-placeholder-seam],html [class*=boot-placeholder-frame],html [class*=boot-placeholder-row]{display:none!important}";

exports.buildCss = buildCss;
exports.SHELL_CSS = SHELL_CSS;
