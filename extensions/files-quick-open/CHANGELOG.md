# Changelog

## 0.1.3

- Long result lists scroll, and the arrow keys keep the selection in view.
- A failed search says so instead of "No matching files".
- The box follows the app's popover look in both themes and fits narrow windows.
- Screen readers hear the selected result, Tab stays in the box, and hovering a row shows its full path.

## 0.1.2

- No longer locked to app 19.

## 0.1.1
Windows: backslash paths work for opening results, recent files and the other-folder hint.
Ctrl+P opens the Files panel again when it is closed (the app replaced the buttons this used with a side panel).

## 0.1.0
- Ported from claude-desktop-extra. Ctrl+P on the Code tab opens a quick-open box over the Files panel: fuzzy search, arrow keys and Enter, `path:42` to jump to a line, recent files when the box is empty.
- The file search splits the query on spaces and requires every word to match, ranking by file name first, so "user service" finds user-service.spec.ts.
- Changes from the fork: no separate on/off setting (enabling the extension is the switch, applied after a restart); no preload bridge, main-process half or env passthrough, since the worker patch only exists while the extension is on.
