# Changelog

## 0.2.1
The Usage row no longer shows squashed and out of line when Cache warm loads first.

## 0.2.0
Session state badges and session colors moved to their own extension, Session status. Install it to keep them; saved colors carry over.

## 0.1.2
Sidebar rows that show a shortcut hint (such as Search, Ctrl+K) are read by their label alone.

## 0.1.1
Limit bars turn the warning color from 80%, like the Context bar; state badges are easier to read on light; color swatches show hover and keyboard focus; in a narrow sidebar the numbers wrap under the limit name instead of cutting it off.

## 0.1.0
- "Edit sidebar" can hide Usage; while hidden it is offered in the More menu.
Ported from claude-desktop-extra (itself a port of UI+ for Claude, MIT, Lukas van Uden): plan usage with pace in the sidebar and the usage popover, state badges on sessions, the open session's context, and per-session colors. The fork's cache-warm row and keep-alive folding are not included; they need a hook from the cache-warm extension.
