# The real program draws some things differently than a browser

- **Date:** 2026-12-26

## What was found

- The web view of Linux measures `fieldset` in flexible columns wrongly. Buttons were cut off, although the browser showed them.
- New windows were white for a moment in the dark theme.
- Lists to choose from (`select`) keep the height and the letters of the system on Linux, so their words were cut.
- The web view on Linux hides dropped files. It announces an address, but the address is empty and there is no file. If nobody stops it, the file opens in place of the window.
- `dragDropEnabled` has to be off for each window, not only for the first one. Otherwise pages on Windows never hear about dropped files.
- `instanceof` is false for objects from another frame, so the browser preview ignored its own windows.
- A window that opens another one and closes itself at once takes the new window with it. This was only visible in the real program.

## What follows

- Group boxes are sections with a heading.
- `select` has `appearance: none` and an arrow of its own.
- `prepareDrops` stops the web view in every window, and the chat points to the button when a file stays hidden.
- Windows are painted before they are shown.
- Frames are compared, not their types.
- `replaceWindow` waits until the new window exists.
- Every changed window has to be looked at in the real program.
