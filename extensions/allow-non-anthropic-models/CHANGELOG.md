# Changelog

## 0.2.0
The patches apply unconditionally. The app validates the configured model names before an extension's main code runs, so 0.1.0 still dropped them at startup. The setting, `main.js` and the Setup window `--desktop-features` patch are gone; turn the extension off to get the app's own checks back.

## 0.1.0
Port of the fork's "allow non-Anthropic models", one extension for the Linux and Windows variants (the fork's two Windows patches differ only in skipped self-checks). Relaxes the gateway model-name checks in third-party inference mode: the validator and the `[custom-3p]` tier-pin check in `managedConfigSchemas.js`, plus the Configure Third-Party Inference window's own copy in ion-dist. The on/off switch is now the extension's own toggle plus an "Accept non-Anthropic model names" setting; both need a restart. The 3P mode uses its own profile folder, so enable the extension there too.
