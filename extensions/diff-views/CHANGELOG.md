# Changelog

## 0.2.7
Marked as deprecated: Claude's built-in diff panel is the better choice now.

## 0.2.6

- The scope dropdown follows the app's theme (it was dark in light mode).
- A switch that fails puts the dropdown back on the scope still showing.
- "Latest turn" says "(none yet)" while it is unavailable.
- The scope dropdown is borderless, like a toolbar button.

## 0.2.5

- No longer locked to app 19.

## 0.2.4
Windows: git.exe is looked up on PATH only, so one planted in a session folder is never run, and repo hooks and fsmonitor are off for these git calls.

## 0.2.0
- Works on 19.39161: the dropdown mounts next to the diff-scope menu button; the old close-control row and the Expand/Collapse all half are gone (the app has Expand/Collapse all files now).
- Three manifest patches (one match each) see the CLI through the app's cli-spawn-host worker: the session's folder, the spare CLI's `claim_session` folder, and each user turn. Without them Branch changes never armed and Latest turn had no data. A CLI is identified by its object, not by the host's numeric id (three hosts each count from 1).
- A repo under a folder a session started in counts as observed, once the app's own trust check has passed for it. Drive roots, `/`, the home folder and spare folders are never session roots.
- A repo is only remembered as "shown" after the app accepted it; turns from a session in a home folder also snapshot the shown repos below it. A fan-out never marks a repo observed.
- "Not a repo" answers expire after 15 s, so a folder Claude runs `git init` in starts working.
- The dropdown follows the applied mode when the panel moves to another repo or session.
- New test applies the manifest patches to a captured upstream snippet and compiles the result.

## Unreleased
- The panel refresh nudge also goes to the calling WebContents (`ctx.sender`, needs the loader's loader-gaps change); the WebContents seen at registration remains the fallback.

## 0.1.0
- Ported from the claude-desktop-extra fork: Working tree / Branch changes / Latest turn scope for the Code tab diff panel, smart base-branch detection, and Expand all / Collapse all.
- Runs without patches: it wraps child-process spawn and the app's own git-diff IPC at runtime. Enabling the extension replaces the fork's opt-in preference; restart to apply.
