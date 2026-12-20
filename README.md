# claude-desktop-extended-extensions

The catalog behind Browse catalog in [claude-desktop-extended](https://github.com/Romboter/claude-desktop-extended) (Settings -> Extensions).

`index.json` lists the extensions. Each entry:

```json
{
  "name": "github-alerts",
  "version": "1.0.0",
  "description": "One line on what it does.",
  "author": "your-name",
  "url": "https://github.com/you/repo/releases/download/v1.0.0/github-alerts.zip",
  "sha256": "64 hex characters, the sha256 of that exact zip"
}
```

- `url` must be https and point at a zip with `manifest.json` at its top (or inside one top folder).
- The app refuses a download whose sha256 differs from the entry, so a new release is a new entry with a new hash.
- `name` is letters, digits, `-` and `_`, and must not clash with a bundled extension.

To submit, open a pull request that adds your entry.
