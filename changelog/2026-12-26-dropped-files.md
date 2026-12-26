# Dropped files no longer replace the window

- **Date:** 2026-12-26
- **Pull request:** [#10](https://github.com/incordex/chatten/pull/10)
- **Plan:** [sixty interface improvements](../plans/interface-improvements.md)
- **Works with older versions:** yes

## Fixed

- On Linux, a dropped file opened in place of the chat. Now the window stays, and a note points to the button with the picture.
- On Windows, chat windows did not take dropped files, because Tauri kept them. This follows the documentation of Tauri, and was not tried on Windows.

## Known limits

- The web view on Linux does not hand over dropped files. The button and pasting are the ways there.
