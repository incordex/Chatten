# Notifications have limits

- **Date:** 2026-12-26
- **Later:** Chatten no longer uses the plugin, so clicks can be reported. See `decisions/2026-12-26-own-notifications.md`.

## What was found

- On Linux, the tray, the notification and a second start work as planned. This was tried on a virtual screen.
- The plugin of Tauri does not report clicks on notifications on computers. This comes from its documentation.
- Windows shows notifications only for installed programs. This also comes from the documentation.

## What follows

- The notification only tells who wrote. The chat window opens by itself.
- Windows needs the installer, not a folder with files.
