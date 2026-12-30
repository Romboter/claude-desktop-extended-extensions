# claude-desktop-extended-extensions

Add-ons for Claude Desktop. Install them in [claude-desktop-extended](https://github.com/Romboter/claude-desktop-extended): **Settings -> Extensions -> Browse catalog**.

The catalog is private until launch, so Browse catalog does not work yet.

## Extensions

### Code tab

| Extension | What you get | Limits |
|---|---|---|
| [files-quick-open](extensions/files-quick-open) | Ctrl+P to open any file | |
| [files-activity](extensions/files-activity) | Files tab follows what Claude reads and edits | Git marks: Windows |
| [nested-repo-index](extensions/nested-repo-index) | Search files in nested git clones | |
| [diff-views](extensions/diff-views) | Diff by working tree, branch or latest turn | Deprecated: use the built-in diff panel |
| [panel-tabs](extensions/panel-tabs) | Tabbed side panel | Deprecated: built into Claude |
| [system-info](extensions/system-info) | CPU, memory and disk in the side panel | Temperature: Linux |
| [jira-tracker](extensions/jira-tracker) | Your tickets, and a session from any of them | Jira Cloud |
| [code-session-instructions](extensions/code-session-instructions) | Your own instructions in every new session | |

### Sessions and usage

| Extension | What you get | Limits |
|---|---|---|
| [sidebar-sessions](extensions/sidebar-sessions) | All sessions, one click from the sidebar | Deprecated: built into Claude (Your library, Code tab) |
| [usage-status](extensions/usage-status) | Plan usage and session context | |
| [session-status](extensions/session-status) | Session states and colors | |
| [cache-warm](extensions/cache-warm) | Prompt cache kept warm while you're away | Uses some usage |
| [transcript-limits](extensions/transcript-limits) | Very large sessions load in full | Uses more memory |
| [auto-archive-grace](extensions/auto-archive-grace) | A delay before auto-archive | |
| [autofix-extras](extensions/autofix-extras) | More triggers and trusted authors for Auto-fix | |
| [session-start-always-allow](extensions/session-start-always-allow) | "Allow always" when Claude starts a session | |

### Models

| Extension | What you get | Limits |
|---|---|---|
| [custom-models](extensions/custom-models) | Other providers' models next to Claude | Windows, Linux; local sessions |
| [allow-non-anthropic-models](extensions/allow-non-anthropic-models) | Your gateway's non-Anthropic models | Third-party inference mode |

### Look, keys and tools

| Extension | What you get | Limits |
|---|---|---|
| [github-alerts](extensions/github-alerts) | Colored note and warning callouts | |
| [window-transparency](extensions/window-transparency) | See-through main window | |
| [window-controls](extensions/window-controls) | System title bar, or no window buttons | |
| [custom-shortcuts](extensions/custom-shortcuts) | Shortcuts for voice, queued messages and Computer Use | |
| [cu-escape-abort](extensions/cu-escape-abort) | Escape stops Computer Use | Linux |
| [dev-tools-toggle](extensions/dev-tools-toggle) | Developer Tools | |

## Submit an extension

Open a pull request that adds an entry to `index.json`:

```json
{
  "name": "github-alerts",
  "version": "1.0.0",
  "description": "What you get, in 90 characters or fewer.",
  "author": "your-name",
  "tags": ["Appearance"],
  "url": "https://github.com/you/repo/releases/download/v1.0.0/github-alerts.zip",
  "sha256": "64 hex characters, the sha256 of that exact zip"
}
```

| Field | Rule |
|---|---|
| `name` | Letters, digits, `-` and `_`. Must not clash with a bundled extension. |
| `description` | 90 characters or fewer: the app cuts it to one line. Put platform limits first. |
| `details` | Optional longer text. Taken from the manifest, like `title`. |
| `deprecated` | Optional. Why the extension is no longer needed. Taken from the manifest. |
| `url` | https, pointing at a zip with `manifest.json` at its top (or inside one top folder). |
| `sha256` | The app refuses a zip that does not match, so each release needs a new hash. |
| `tags` | Optional, up to 6 short words for the app's tag filter. Taken from the manifest. |

## For maintainers

Sources live in `extensions/<name>/`; the folder name equals the manifest `name`.

| To | Do |
|---|---|
| Set up once | `npm install` |
| Build copies for your `cdx-extensions` folder | `npm run build` |
| Publish | `node scripts/build.js https://github.com/Romboter/claude-desktop-extended-extensions/releases/download/<tag>` |

Publishing writes deterministic zips and `dist/index.json`. Upload `dist/*.zip` to the release `<tag>`, then copy `dist/index.json` over `index.json`.

### New app releases

The `upstream` workflow looks hourly for a new Claude Desktop. It checks every extension's patches and boots the app with all of them on, on Windows and Linux.

| Label | Meaning |
|---|---|
| `upstream-break` | One issue per broken extension; it closes itself when the extension passes again |
| `upstream-version` | A closed record of each tested version pair; delete one to test it again |

CI is not signed in, so a pass does not prove that a page script still finds its buttons and panels. Check those by hand.

### Deprecating an extension

Deprecate one when the app has the feature built in, or it is no longer maintained. A deprecated extension stays installable.

1. In its `manifest.json`, add `"deprecated"` under `"version"`: one sentence saying why, and where the feature is now.
2. Bump the patch version.
3. In its `CHANGELOG.md`, add the new version: `Marked as deprecated: <the same sentence>`
4. In the tables above, put `Deprecated: <short reason>` in its Limits column.
5. Run the tests, then commit as `Deprecate <name>: <short reason>`.
6. Publish (see the table above). The catalog shows nothing until then; never edit `index.json` by hand.

**Shared code** goes in `shared/`:

```js
import { fiberOf } from "../../shared/react-fiber.js";
```

A `page.js` with imports only runs after the build. Only `page.js` is bundled.

**Themes** (not started) will get their own app page and catalog repo, with the same hash-pinned `index.json`.
