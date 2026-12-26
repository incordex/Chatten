# Sixty interface improvements

**State:** in progress. Rounds 1 to 3 are built.

## Goal

The owner asked for every improvement that the interface needs, and chose to build all of them. They come in five rounds, and each round is a pull request.

| Round | Numbers | Part | State |
| --- | --- | --- | --- |
| 1 | 1 to 13 | Faults in the first windows | built |
| 2 | 14 to 27 | Chat window | built |
| 3 | 28 to 45 | Buddy list, sounds, notifications, status | built |
| 4 | 46 to 57 | Sign-on, windows, look, keyboard | built |
| 5 | 58 to 60 | Languages, photos and files, chat rooms | built |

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

## Round 4

| Part | How it works |
| --- | --- |
| Colors and styles | One accent color in the style sheet, mixed into all others. Styles change the grays of the light theme |
| Sizes | The zoom of the web view. Windows grow with it, but never beyond the screen |
| Tabs | The window `chats` holds one page for each chat. `open-chats.ts` keeps which ones are open |
| Staying signed on | `passwords.rs` keeps the password in the store of the system. After a lost server, the desk tries again, see [staying connected](staying-connected.md) |
| Start with the computer | The autostart plugin of Tauri, with `--in-the-tray` |
| Problems | `Problem` in `foundation` has a text, what helps, and details |
| First start | Servers with a test of both, then name and password. The key is made without a question |
| Setup | General, Look, Notifications, Privacy, Servers. Only the servers need "Save" |

## Round 5

| Part | How it works |
| --- | --- |
| Photos and files | A message of the kind `file` with name, size and a random secret. The parts lie in the cabinet of the writer under slots that grow out of the secret |
| Price before sending | The desk asks the node for the price of the bytes, and simulates one drawer for the price of the work |
| Chat rooms | A contact with a room: title, secret and seats. Messages of the kind `room` tell who was invited, who came and who left. Whisper 10 carries live copies |
| Languages | English texts are the keys of three JSON files. The system decides, or the choice in Setup, and a change starts the program again |
| Invitations | A message of the kind `invitation` in the chat of two, with the secret and all key cards |

## Files


- `packages/interface/source/foundation/keyed-list.ts`, `window-places.ts`, `language.ts`
- `packages/interface/source/components/boxes.ts`, `context-menu.ts`, `menu-list.ts`
- `packages/interface/source/windows/setup-window.ts`, `recovery-words-window.ts`, `register-view.ts`
- `packages/messages/source/long-text.ts`
- Round 2: `transcript.ts`, `message-text.ts`, `emoji-picker.ts`, `search-bar.ts`, `saving-status.ts`, `popover.ts` and `text-style.ts` in `components`, `times.ts` in `foundation`, `browser.ts` and `chat-file.ts` in the desk

- Round 3: `buddy-list-view.ts`, `buddy-groups.ts` and `buddy-line.ts`, `preferences.ts`, `buddy-names.ts`, `idleness.ts` and `badge.ts` in the interface, `groups.ts` in the desk, `attention.rs` in the desktop program
- Round 4: `chats-window.ts`, `welcome-view.ts`, `problem-box.ts`, `server-form.ts`, `wallpaper-fields.ts`, `look.ts`, `open-chats.ts` and `staying-on.ts` in the interface, `server-test.ts` and `node-test.ts` in the desk packages, `passwords.rs` in the desktop program
- Round 5: `file-facts.ts` in the messages, `file-keeper.ts` in the desk, `file-reader.ts`, `file-offer.ts` and `file-message.ts` in the interface
- Round 5, rooms: `room-facts.ts` in the messages, `rooms.ts` and `room-keeper.ts` in the desk, `room-message.ts` and `room-window.ts` in the interface
- Round 5, languages: `german.json`, `spanish.json` and `french.json` in `languages`, `language.ts` and `group-names.ts` in the interface

## Checked

Tests for long texts, places, names, servers, drafts, words and notices. All windows in the browser with two people and a real server.

Round 2: tests for both formats, receipts, reactions, unread messages, files, links, days and the emoji search. The whole story with two people in the browser, light and dark. The links and the printing were not tried in the real program yet.

Round 3: tests for groups, strangers, old saved lists, nicknames and sorting. The story of a stranger who becomes a buddy in the browser, light and dark, with dragging. The native part compiles for Linux and Windows, and was not tried in the real program yet.

Round 4: tests for places, sizes and the server test. The first start, tabs, colors, styles, sizes and the keyboard in the browser, light and dark. In the real Linux program: first start, a taken name, staying signed on with a secret service, start in the tray, tabs, sizes, sticking to the edge. Colors for high contrast were only read, not seen.

Round 5, photos: tests for hostile facts, and a photo and a file with two parts that travel between two people with a real server and a real node. The windows in the browser with choosing, dropping, showing and saving.

Round 5, rooms: tests for hostile invitations, and three people with a real server and a real node who talk, invite, react and leave, followed by a new computer that gets the room back. The windows in the browser with three people, light and dark.

Round 5, languages: a test that reads all texts out of the code, and three people in the browser with three languages. A search through their windows found no English words that have a translation. In the real Linux program: a German system, and the change to French with a new start.

The whole program on Linux, with two people in the browser: a chat with a stranger, a photo from the file dialog, a link, the print dialog, a room with an invitation, coins from a buddy, the number in the tray, a notification and its click, and a dropped file. Nobody has run the program on Windows.

## Open

- People who grew up with Spanish or French should read the translations.
