# Changelog

## 0.1.2
Hovering the per-thread bars shows their values. Narrow side panels no longer wrap the rows, and a failed reading says so instead of showing dashes forever. Warning colour follows the theme. The "Updates every 2 s." line is gone.

## 0.1.1
Windows: load and cache are left out instead of shown as zero, and `~\` folders are expanded. The System section can be dragged to another place in the side panel.

## 0.1.0
Ported from the claude-desktop-extra fork. A System section after Changes in a local Code session's side panel: CPU, memory and disk use as bars, and under Show more use per thread, load average, CPU temperature, swap and disk size. Switching the extension on or off needs a restart. Changed from the fork: the on/off switch is the extension's own, the temperature unit is an extension setting, and it is no longer Linux-only (CPU, memory and disk work on Windows; temperature and swap need Linux).
