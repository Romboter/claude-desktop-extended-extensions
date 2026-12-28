# Changelog

## 0.1.3

- Waits for the Escape watcher to let go before Claude presses Escape itself, so the key is not lost.

## 0.1.2

Browse catalog now hides it on operating systems it does not run on.

## 0.1.1
Works with Claude Desktop 19.56994.1 on Linux, which added its own Wayland check before registering Escape.

## 0.1.0
Port of the fork's Escape-stops-Computer-Use feature (Linux only). While Computer Use holds the lock, a watcher process from the display server's bridge (x11-bridge, wlroots-bridge or kwin-portal-bridge) listens for Escape and stops Computer Use; without a usable bridge, upstream's own handling is left alone. Does nothing on Windows and macOS. Enabling the extension is the switch (restart to apply). The fork's guard against Escape keys the model itself injects is not ported: it needs the fork's Linux Computer Use executors.
