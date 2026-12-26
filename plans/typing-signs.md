# Typing signs

**State:** built

## Goal

A buddy sees "Mila is typing" while Mila types.

## How it works

- The window tells the desk when the text changes: at most every 4 seconds while somebody types, and once when the field is empty again or the window closes.
- The sign is a sealed whisper over IRC. It is never written to a file or to Incordex.
- The other side hides it after 7 seconds without a new sign, when a message arrives, and when the buddy leaves.
- "Show buddies when I type" in Setup turns it off for the own typing. Signs of buddies are still shown.

## Files

- `packages/interface/source/foundation/typing-notifier.ts`: when a sign is sent
- `packages/interface/source/windows/conversation-window.ts`: shows the sign
- `packages/desk/source/courier.ts`: carries it

## Steps

- [x] A new kind of whisper
- [x] Command and event
- [x] Show and hide the sign
- [x] Switch in Setup

## Checked

In the story of two buddies, and in the browser with a real server.

## Open

- Show it in the buddy list too.
