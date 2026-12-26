# Sixty interface improvements

**State:** in progress. Rounds 1 to 3 are built.

## Goal

The owner asked for every improvement that the interface needs, and chose to build all of them. They come in five rounds, and each round is a pull request.

| Round | Numbers | Part | State |
| --- | --- | --- | --- |
| 1 | 1 to 13 | Faults in the first windows | built |
| 2 | 14 to 27 | Chat window | built |
| 3 | 28 to 45 | Buddy list, sounds, notifications, status | built |
| 4 | 46 to 57 | Sign-on, windows, look, keyboard | next |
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

## Round 2

| No. | Improvement | How it works |
| --- | --- | --- |
| 14 | Links | A box shows the full address before the desk opens it. Only http and https |
| 15 | New messages | The desk keeps which messages are unread. A line stands above the first one until the person answers |
| 16 | Back to the newest message | A button with the number of new messages |
| 17 | Groups | Messages within five minutes share a name and a picture. Setup has the classic lines |
| 18 | Times | The format of the system, without seconds. "Today" and "Yesterday" |
| 19 | Search | Words, a day, and the whole past, which the desk sends when it is needed |
| 20 | Delivered and read | A receipt names the newest message. It is sent again when two buddies meet |
| 21, 22 | Answers and reactions | Messages with a reference, in whisper 8 and page version 2 |
| 23 | Emoji | The list "emojibase" with a search, and the ones used last |
| 24 | Colors | Eight fields with names. The look is remembered |
| 25, 26 | Calm status line | It speaks only when something waits, and says why and what helps |
| 27 | Save and print | Text or page, written by the desk into the downloads. Printing always uses light colors |

## Round 3

| Part | How it works |
| --- | --- |
| Facts about buddies | Nickname, note, favorite, sounds, waiting and last seen are fields of the contact. All but the momentary ones are in the sealed list on Incordex |
| Groups | The names and their order are saved, also for empty groups. Deleting a group moves its buddies to the first one |
| Strangers | `isAccepted` in the contact. Before it is set, the desk sends them no receipts, typing signs or pictures |
| Search, sorting, empty list | Only in the window. The order and the density are preferences |
| Status menu and away messages | The own messages are part of the sealed list |
| Quiet mode, volume, door sounds | Preferences of the web view |
| Automatic away | The window asks the system how long nobody touched the computer |
| Notifications and the number at the icon | `attention.rs` shows them and reports the click, `badge.ts` draws the icon |

## Files


- `packages/interface/source/foundation/keyed-list.ts`, `window-places.ts`, `language.ts`
- `packages/interface/source/components/boxes.ts`, `context-menu.ts`, `menu-list.ts`
- `packages/interface/source/windows/setup-window.ts`, `recovery-words-window.ts`, `register-view.ts`
- `packages/messages/source/long-text.ts`
- Round 2: `transcript.ts`, `message-text.ts`, `emoji-picker.ts`, `search-bar.ts`, `saving-status.ts`, `popover.ts` and `text-style.ts` in `components`, `times.ts` in `foundation`, `browser.ts` and `chat-file.ts` in the desk

- Round 3: `buddy-list-view.ts`, `buddy-groups.ts` and `buddy-line.ts`, `preferences.ts`, `buddy-names.ts`, `idleness.ts` and `badge.ts` in the interface, `groups.ts` in the desk, `attention.rs` in the desktop program

## Checked

Tests for long texts, places, names, servers, drafts, words and notices. All windows in the browser with two people and a real server.

Round 2: tests for both formats, receipts, reactions, unread messages, files, links, days and the emoji search. The whole story with two people in the browser, light and dark. The links and the printing were not tried in the real program yet.

Round 3: tests for groups, strangers, old saved lists, nicknames and sorting. The story of a stranger who becomes a buddy in the browser, light and dark, with dragging. The native part compiles for Linux and Windows, and was not tried in the real program yet.

## Open

- Rounds 4 and 5.
