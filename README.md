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
| [diff-views](extensions/diff-views) | Diff by working tree, branch or latest turn | |
| [panel-tabs](extensions/panel-tabs) | Tabbed side panel | |
| [system-info](extensions/system-info) | CPU, memory and disk in the side panel | Temperature: Linux |
| [jira-tracker](extensions/jira-tracker) | Your tickets, and a session from any of them | Jira Cloud |
| [code-session-instructions](extensions/code-session-instructions) | Your own instructions in every new session | |

### Sessions and usage

| Extension | What you get | Limits |
|---|---|---|
| [sidebar-sessions](extensions/sidebar-sessions) | All sessions, one click from the sidebar | Deprecated: built into Claude (Your library, Code tab) |
| [usage-status](extensions/usage-status) | Plan usage, session states and colors | |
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
| [custom-shortcuts](extensions/custom-shortcuts) | Shortcuts for voice and queued messages | |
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

**Shared code** goes in `shared/`:

```js
import { fiberOf } from "../../shared/react-fiber.js";
```

A `page.js` with imports only runs after the build. Only `page.js` is bundled.

**Themes** (not started) will get their own app page and catalog repo, with the same hash-pinned `index.json`.
