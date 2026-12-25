# Changelog

## 0.2.1

- The switch has a name, a focus ring and a larger click target.
- Stop reasons read as words, not codes.
- The bar matches Usage status.
- The switched-off label is readable, and a long stop reason wraps instead of being cut.

## 0.2.0
A Cache warm row in the sidebar shows the time left and turns warming on or off for the open session. It sits inside the Usage block when Usage status is on.

## 0.1.0
Port of the fork's cache warmer. Sends one tiny turn to an idle Code session shortly before its prompt cache lapses, under an hours cap and a cost cap. Restart after changing a setting. Seeds from session transcripts after a restart. No per-session switch or sidebar pill yet.
