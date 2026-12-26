# Sixty interface improvements

**State:** in progress. Round 1 is built.

## Goal

The owner asked for every improvement that the interface needs, and chose to build all of them. They come in five rounds, and each round is a pull request.

| Round | Numbers | Part | State |
| --- | --- | --- | --- |
| 1 | 1 to 13 | Faults in the first windows | built |
| 2 | 14 to 27 | Chat window | next |
| 3 | 28 to 45 | Buddy list, sounds, notifications, status | open |
| 4 | 46 to 57 | Sign-on, windows, look, keyboard | open |
| 5 | 58 to 60 | Languages, photos and files, chat rooms | open |

## Round 1

| No. | Improvement | How it works |
| --- | --- | --- |
| 1, 2 | Marked text and the keyboard keep their place | `KeyedList` changes only the lines that are different. The sign of a message changes in place |
| 3 | Unfinished messages stay | The window sends the words after half a second, and the desk keeps them in its sealed file |
| 4 | Windows remember their place | Places are kept for each window name. A window opens there only when a screen still shows its title |
| 5 | Problems appear where they happened | Every command carries the name of its window, and the notice comes back to it |
| 6 | Block and Delete have "Undo", Warn asks first | A line at the bottom of the window, and a box |
| 7 | Setup has one rule | Switches count at once. Servers are checked and saved with their own button |
| 8 | Recovery words are protected | The desk compares the password. New words stay visible until three of them are repeated |
| 9 | "Copied" | The button says so for a moment |
| 10 | A form for new names | Password twice, "Show the password", and clear problems. The server tells whether the name is free when the form is sent |
| 11 | Long texts | They become several messages, cut after a word. A line shows how many |
| 12 | Menus under the right mouse button | For buddies and messages. Text fields keep the menu of the system |
| 13 | Readable colors | Red, orange and grey are darker on white |

## Files

- `packages/interface/source/foundation/keyed-list.ts`, `window-places.ts`, `language.ts`
- `packages/interface/source/components/boxes.ts`, `context-menu.ts`, `menu-list.ts`
- `packages/interface/source/windows/setup-window.ts`, `recovery-words-window.ts`, `register-view.ts`
- `packages/messages/source/long-text.ts`

## Checked

Tests for long texts, places, names, servers, drafts, words and notices. All windows in the browser with two people and a real server.

## Open

- Rounds 2 to 5.
