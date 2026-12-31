# Changelog

## 0.2.1

- The setting shows its value in a readable form, on app versions that support it.

## 0.2.0

- Takes long instructions, up to the limit you set (500,000 characters at most), on app versions that support it. It stopped at 20,000 before.
- Saving no longer asks for a restart.

## Unreleased
The instructions field is now a multi-line `textarea` (needs the loader with that setting type; up to 20000 characters). A literal `\n` in already-saved text still becomes a line break.

## 0.1.0
Port of the fork's Code session instructions. Appends your text to the system prompt of every new Code session through the session options, so Anthropic's prompt is untouched and organization instructions still come last. Empty text changes nothing. A change applies to the next session without a restart; turning the extension on needs one. The text field is one line (`\n` makes a line break); the fork had a multi-line editor and a settings-file limit override, here the limit is a setting.
