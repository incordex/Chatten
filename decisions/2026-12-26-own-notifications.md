# Chatten shows notifications with its own command

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- A small command in Rust shows notifications and reports clicks. The plugin of Tauri is gone.
- The same part asks the system how long nobody has touched the computer.
- Automatic away exists only where the system answers that question: Windows and Linux with X11.

## Why

The plugin does not report clicks on computers, and a notification that leads nowhere is annoying.

## What else was possible

- Watching only the windows of Chatten for a pause. Then everybody who works in another program would be away.
