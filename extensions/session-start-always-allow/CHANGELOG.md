# Changelog

## 0.2.1

- Fits app 20.3155.1.

## 0.2.0
"Allow always" is always offered; the "Offer Allow always" setting is gone (turn the extension off for upstream's card). New "Forget approvals" button in the extension's settings deletes the remembered approvals.

## 0.1.1
Fix: the dialog never appeared because the app's main window is a BaseWindow, which BrowserWindow.getAllWindows() does not list, so the extension saw no visible window and kept upstream's card.

## 0.1.0
Port of the fork's native dialog for Claude starting other sessions. When Claude calls start_session and upstream would show its in-chat card, a native dialog offers Deny, Allow once or Allow always. Always is remembered per asking project and default destination (or per project and one explicit folder), never across other places. Anything unusual (policy, hooks, plan mode, remote or unattended sessions, hidden window) keeps upstream's card. Restart after changing the setting. Changes from the fork: it also runs on Windows and macOS, the dialog's parent is the first visible app window, and approvals live in cdx-session-start-grants.json in the user-data folder, with no "forget" button (turn the setting off and restart).
