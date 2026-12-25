# claude-desktop-extended-extensions

The catalog behind Browse catalog in [claude-desktop-extended](https://github.com/Romboter/claude-desktop-extended) (Settings -> Extensions).

`index.json` lists the extensions. Each entry:

```json
{
  "name": "github-alerts",
  "version": "1.0.0",
  "description": "One line on what it does.",
  "author": "your-name",
  "tags": ["Appearance"],
  "url": "https://github.com/you/repo/releases/download/v1.0.0/github-alerts.zip",
  "sha256": "64 hex characters, the sha256 of that exact zip"
}
```

- `url` must be https and point at a zip with `manifest.json` at its top (or inside one top folder).
- The app refuses a download whose sha256 differs from the entry, so a new release is a new entry with a new hash.
- `tags` (optional, up to 6 short words) feed the app's tag filter; they come from the manifest's `tags`.
- `name` is letters, digits, `-` and `_`, and must not clash with a bundled extension.

To submit, open a pull request that adds your entry.

## Maintaining the catalog

Extension sources live in `extensions/<name>/` (folder name equals the manifest `name`). To publish:

```
node scripts/build.js https://github.com/Romboter/claude-desktop-extended-extensions/releases/download/<tag>
```

That writes deterministic zips and `dist/index.json` (with each zip's sha256). Upload `dist/*.zip` to the release `<tag>`, then copy `dist/index.json` over `index.json`.

## Later: themes

Themes will get their own page in the app and their own catalog repo, with the same shape (index.json of hash-pinned zips built by CI). Not started.

## Shared code

Put code that several extensions use in `shared/` and import it:

```js
import { fiberOf } from "../../shared/react-fiber.js";
```

| To | Run |
|---|---|
| set up once | `npm install` |
| build extensions you can copy into `cdx-extensions` | `npm run build` |

A `page.js` with imports only runs after the build. Only `page.js` is bundled.
