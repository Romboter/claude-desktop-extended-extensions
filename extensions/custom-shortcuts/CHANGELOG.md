# Changelog

## 0.2.1

- Fixed: Stop Computer Use no longer matched Claude Desktop 19.39161 on Windows.

## 0.2.0

- New actions: Cancel Quick write and Stop Computer Use.
- `claude-desktop --trigger-shortcut <action>` runs an action from a command, for desktops without global keys.
- On Wayland without global keys, the extension says so.

## 0.1.3
Each shortcut and where it works share one row.

## 0.1.2
Notices stay up long enough to read. The scope choices read "Only in Claude" and "In any app", and the settings no longer suggest the same example key for every action.

## 0.1.1
Record a key binding by pressing it instead of typing it. Voice mode finds the app's renamed voice button and is no longer limited to Chat.

## 0.1.0
Ported from the claude-desktop-extra fork. Bind keys for Voice mode, New voice chat, Read aloud and Send now in the extension settings; each can be app-only or global. Changes apply after a restart. Dropped from the fork: the Linux-only gate, the recorder UI, the Wayland portal probe and the --trigger-shortcut CLI.
