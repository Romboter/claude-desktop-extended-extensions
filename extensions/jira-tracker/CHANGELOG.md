# Changelog

## 0.1.7

- Fits app 20.10192.0.

## 0.1.6
Sidebar rows that show a shortcut hint (such as Search, Ctrl+K) are read by their label alone.

## 0.1.5
A tidier setup form with a link to create the token; ticket titles stay readable in narrow windows and beside an open ticket; a clearer sidebar icon; the gear button uses a drawn icon; greyed-out menu items say why; Set up Jira stands out; easier-to-hit status buttons and links, and a more readable In Progress status in dark mode.

## 0.1.4
The Jira entry in "Edit sidebar" and More uses the same code as the other sidebar extensions, shows its own icon and follows the sidebar's order.

## 0.1.3
Send to agent accepts Windows folder paths (0.1.2 refused them as "bad folder" and did not remember them).

## 0.1.2
The Jira row opens the page on Windows: the lookup for the window holding the claude page also covers windows that are not BrowserWindows, the window's own page and nested views. A failed or rejected open is now logged.

## 0.1.1
The setup form works: the Jira page's preload now exposes the calls it uses (0.1.0 could not save credentials). Added from the fork's form: Forget token, the site-changed warning and the token scopes. A gear button reopens setup. The prompt setting is multi-line.

## Unreleased
Open and Bounds use the calling window from `ctx.sender` instead of guessing the focused view. Needs a loader that passes `ctx` (branch loader-gaps); older loaders fall back to the focused view.

## 0.1.0
First port from the fork's jira_tracker. A Jira row in the Code sidebar (or Ctrl+Shift+J) opens a page over the content area with your tickets as a list or board, the ticket detail with attachments, status changes, drag to move between board and backlog, and Send to agent, which starts a session on the ticket. Jira Cloud only. Enter site, email and API token on the page (Set up Jira); the token is stored encrypted with the system keyring and never leaves the main process. Setting: the Send to agent prompt.
