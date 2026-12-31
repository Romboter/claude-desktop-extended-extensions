# Changelog

## 0.5.0

- Restarting the app no longer resets a session's poke count, hours limit or cost limit.
- New setting, Which sessions to warm: all of them (as before), only large ones, or only ones you switch on. A session's own switch still wins, and what you click stays.
- The sidebar says why a session is on or off, and how far a small one is from turning on. A switched-off bar is grey.
- A limit that the current choice doesn't use is dimmed, on app versions that support it.
- The token and hour settings show their value in a readable form, on app versions that support it.

## 0.4.1

- A keep-alive turn no longer moves its session to the top of the list, including when the app re-reads the transcript later.

## 0.4.0

- New setting, off by default: warn before sending into an expired cache when rebuilding it costs more than your limit. Cancel keeps the message in the box.
- The cost cap uses each model's current cache read price, so newer models get more pokes under the same cap.

## 0.3.0

- Keep-alive turns fold into one "cache keep-alive" line in the chat. Click it to see them.
- A cold cache shows how long ago it expired and roughly what rebuilding it will cost.
- The bar changes color as expiry nears.
- The row and switch show for a Code session before any cache has been seen.
- Setting changes apply without a restart, on app versions that support it.

## 0.2.1

- The switch has a name, a focus ring and a larger click target.
- Stop reasons read as words, not codes.
- The bar matches Usage status.
- The switched-off label is readable, and a long stop reason wraps instead of being cut.

## 0.2.0
A Cache warm row in the sidebar shows the time left and turns warming on or off for the open session. It sits inside the Usage block when Usage status is on.

## 0.1.0
Port of the fork's cache warmer. Sends one tiny turn to an idle Code session shortly before its prompt cache lapses, under an hours cap and a cost cap. Restart after changing a setting. Seeds from session transcripts after a restart. No per-session switch or sidebar pill yet.
