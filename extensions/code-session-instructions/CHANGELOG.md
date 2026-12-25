# Changelog

## Unreleased
The instructions field is now a multi-line `textarea` (needs the loader with that setting type; up to 20000 characters). A literal `\n` in already-saved text still becomes a line break.

## 0.1.0
Port of the fork's Code session instructions. Appends your text to the system prompt of every new Code session through the session options, so Anthropic's prompt is untouched and organization instructions still come last. Empty text changes nothing. A change applies to the next session without a restart; turning the extension on needs one. The text field is one line (`\n` makes a line break); the fork had a multi-line editor and a settings-file limit override, here the limit is a setting.
