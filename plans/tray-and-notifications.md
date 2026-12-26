# Tray and notifications

**State:** built, tried only on Linux

## Goal

Messages reach people whose buddy list is closed.

## How it works

- While somebody is online, closing the buddy list hides it. The first time, a message explains that. Before the sign-on, closing ends the program.
- The tray icon opens the list again, and its menu can quit. "Quit Chatten" is also in the first menu.
- If the tray cannot be created, closing ends the program as before, so that nobody loses the window.
- A notification appears for a new message when no window of Chatten has the keyboard. It names the sender, not the words. Setup turns it off, and "Do Not Disturb" silences it. A click opens the chat.
- A chat window that opens by itself does not take the keyboard away.

## Files

- `packages/interface/source/foundation/program-host.ts`: tray, notifications and quitting
- `packages/interface/source/windows/main-window.ts`: decides what closing means
- `packages/desktop/source-tauri/source/main.rs`: only one program at a time
- `packages/desktop/source-tauri/source/attention.rs`: shows notifications, reports clicks and tells how long the computer was left alone
- `packages/interface/source/foundation/badge.ts`: draws the number of unread messages on the icon

## Steps

- [x] Tray with menu
- [x] Hide instead of close
- [x] Notifications
- [x] Quiet windows
- [x] Only one program at a time
- [x] A click opens the chat
- [x] The number of unread messages at the icon

## Checked

On Linux with a real tray and a real notification service: hide, open by menu and by a second start, notification while hidden, quit.

## Open

- Try it on Windows. Notifications there need the installer.
- Try the click and the number at the icon in the real program.
