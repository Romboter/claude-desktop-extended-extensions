# Changelog

## 0.1.6

- Fits app 20.10192.0.

## 0.1.5

- Fixed: a patch no longer matched Claude Desktop 19.39161 on Windows.

## 0.1.4

Browse catalog now hides it on operating systems it does not run on.

## 0.1.3
Remove sits apart from the other buttons, adding a provider has its own heading, a missing key is stated in the card, and red text is readable in dark mode. Provider editor: shows loading and a retry on failure, shows progress on each button, and asks twice before removing a provider. Fetch models no longer resets models you already added, and reports how many were really added. Adding a provider with a taken name is refused. Saving says when the key was removed because the address changed.

## 0.1.2

- Fits app 20.3155.1.

## 0.1.1
The editor has a "Reload the Code tab" button, so a changed model list shows without restarting the app.

## 0.1.0
Port of the fork's custom models: the picker entries (CDP rewrite of the bootstrap response), the local forwarder that routes a session's requests to the provider, sub-agent types, Remote Control handling and the SSH/WSL guard. The fork injected the two modules into index.js; here `main.js` loads them and thirteen spliced hooks (the fork's sub-patches A to L) and six assertion-only patches that pin the shapes they rely on call `globalThis.__cdxCustomModels`. Extension enabled means the feature is on (the fork defaulted to off until a switch). Not ported: the Settings editor (providers, models, keys, test, effort probe); edit `claude-desktop-extra.jsonc` instead. Its IPC handlers are reachable as `cdx.invoke("custom-models", "call", "cdb-cm:<name>", ...)`. Restart after enabling; reload the Code tab to see the models.
