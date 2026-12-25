# Changelog

## 0.3.0
Patches the app's developer-settings reader instead of writing developer_settings.json. The app reads that file before an extension's main code runs, and restoring it on quit was unreliable. Nothing is written any more, so disabling needs no cleanup.

## 0.2.0
No setting any more: enabling the extension turns DevTools on, and the file is put back when the app quits.

## 0.1.0
Ported from claude-desktop-extra: sets allowDevTools in developer_settings.json at start so Ctrl+Alt+I and Toggle Dev Tools work. Controlled by one option; the live Settings row of the fork is replaced by it.
