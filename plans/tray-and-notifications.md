# Tray and notifications

**State:** built, tried only on Linux

## Goal

Messages reach people whose buddy list is closed.

## How it works

- While somebody is online, closing the buddy list hides it. The first time, a message explains that. Before the sign-on, closing ends the program.
- The tray icon opens the list again, and its menu can quit. "Quit Chatten" is also in the first menu.
- If the tray cannot be created, closing ends the program as before, so that nobody loses the window.
- A notification appears for a new message when no window of Chatten has the keyboard. It names the sender, not the words. Setup turns it off.
- A chat window that opens by itself does not take the keyboard away.

## Files

- `packages/interface/source/foundation/program-host.ts`: tray, notifications and quitting
- `packages/interface/source/windows/main-window.ts`: decides what closing means
- `packages/desktop/source-tauri/source/main.rs`: only one program at a time

## Steps

- [x] Tray with menu
- [x] Hide instead of close
- [x] Notifications
- [x] Quiet windows
- [x] Only one program at a time

## Checked

On Linux with a real tray and a real notification service: hide, open by menu and by a second start, notification while hidden, quit.

## Open

- Try it on Windows. Notifications there need the installer.
- A click on a notification does not open the chat, because the plugin of Tauri does not report clicks on computers.
- Show the number of unread messages at the icon.
