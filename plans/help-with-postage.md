# Help with postage

**State:** built

## Goal

Somebody new understands in a minute why saving costs coins, and how to get the first ones.

## How it works

- After the recovery words, a window opens for everybody without coins. A yellow line in the buddy list and the status line open it again.
- It shows three steps that tick themselves off: get coins, open the cabinet, save the messages.
- "Ask a buddy" sends an ordinary message that explains where to click. "Earn your own" shows the address for a node.
- When everything is saved, the window says so, and the yellow line disappears.

## Files

- `packages/interface/source/windows/saving-window.ts`: the window
- `packages/interface/source/windows/buddy-list-view.ts`: the yellow line

## Steps

- [x] Explain and show the steps
- [x] Ask a buddy
- [x] Open the window after the recovery words
- [x] Yellow line in the buddy list

## Checked

In the browser from the first sign-on to the saved message, with a buddy who sends a coin.

## Open

- A button for the buddy that sends the coin directly from the request.
