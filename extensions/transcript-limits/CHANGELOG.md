# Changelog

## 0.1.0
Ported from claude-desktop-extra: load large sessions in full. Raises the transcript load limits (main 256 MiB, subagents 192 MiB by default, both adjustable) and sizes the parse cache to match, in the main process and the heavy-work worker. Off, upstream's limits are untouched.
