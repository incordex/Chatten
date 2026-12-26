# The real program draws some things differently than a browser

- **Date:** 2026-12-26

## What was found

- The web view of Linux measures `fieldset` in flexible columns wrongly. Buttons were cut off, although the browser showed them.
- New windows were white for a moment in the dark theme.
- `instanceof` is false for objects from another frame, so the browser preview ignored its own windows.
- A window that opens another one and closes itself at once takes the new window with it. This was only visible in the real program.

## What follows

- Group boxes are sections with a heading.
- Windows are painted before they are shown.
- Frames are compared, not their types.
- `replaceWindow` waits until the new window exists.
- Every changed window has to be looked at in the real program.
