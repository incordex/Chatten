# Notes

What is true now. History is in `changelog/`, reasons are in `decisions/`, measurements are in `findings/`, and how things are built is in `plans/`. State of 26 December 2026.

## State

- Everything in `changelog/` is on `main`.
- Runs on Linux. The Windows program is built, but nobody has run it on Windows yet. macOS was never tried.
- There is no public Incordex network and no public IRC server for Chatten. Both have to run on your own computers.
- Nobody is signed off by a problem of the network or the server. A crash of the desk and a new language do not end the visit either. `bun run long-test 60 20 100` tries this for an hour. It has not run for a whole night yet, and a computer that really sleeps was never tried.
- Nobody has audited the encryption.
- Chats need two secrets, X25519 and ML-KEM-1024. Say "made to withstand quantum computers", and never "unbreakable".

## Good to know

- **Programs are not published.** They contain compiled code of Incordex, which is private.
- **The interface has no framework.** Every window is one page with plain elements. The address of the page says which window it is.
- **`ConnectionKeeper` holds a visit, `IrcSession` is one connection.** A session ends with a reason, and the reason decides when the keeper tries again. Before the first sign-on a refusal ends the visit, afterwards never.
- **The list shows a little less than the truth.** `Courier.isOnline` is exact and decides whether something can be sent. `Courier.isShownOnline` closes doors 30 seconds later, and is only for the windows.
- **Two connections can be open for a moment.** When the server does not answer, the keeper opens a second one, which takes over once it is signed on. Only the present session makes gaps.
- **A session can have another name for a moment.** `NameRecovery` then takes the own one back. The desk only hears about the session when the name is right. `isByHand` decides whether another own computer may keep it.
- **Every line after the sign-on goes through `LineQueue`.** The server sets the pace by answering `PING`. New kinds of whispers need an urgency in `chooseUrgency`.
- **The desk decides, the windows show.** Windows send commands and draw the state they get. They never talk to IRC or Incordex.
- **Small switches live in the web view** (theme, language, message layout, typing and read signs, notifications, quiet mode, sorting, folded groups, color, style, size, wallpapers, tabs, the look of the next message, emoji used last). Everything else is in the encrypted files of the desk.
- **Every text goes through `translate`.** Write it in English with names in braces, also in the desk, and add it to the three files in `interface/source/languages/`. `languages.test.ts` reads the code and names every text that is missing.
- **A page keeps its language until it loads again.** Texts are placed once, so `reloadWindows` loads every page after a change. The desk goes on, so the main window signs on by itself only when the first state says that nobody is signed on.
- **The desk can start again.** `desk_process.rs` starts a new one after a crash. Lines of the desk that start with `!` are only for the native part: they hold the `resume-visit` command for the next desk, with the password. Never show or log them.
- **Standard groups are kept in English.** Show names of groups with `showGroupName`, and read text fields with `readGroupName`.
- **Lists use `KeyedList`.** Never draw a whole list again, because marked text and the focus get lost.
- **Two formats for messages.** Plain words use whisper 1 and page version 1, which every version can read. Answers, reactions and everything else with special parts use whisper 8 and page version 2. The numbers of the kinds of messages are in `chat-message.ts` and are taken forever.
- **Files have their own lanes.** `file-keeper.ts` finds them, the postman brings one part with each transaction, and `waitingFiles` in the state remembers how far they are. A sealed copy lies in `files/` beside the state.
- **Facts about files come from other people.** Only `readFileFacts` may read them. It checks sizes and cleans names, and `isPromisedPhoto` checks the bytes before a window draws them.
- **A chat room is a contact with a `room`.** Its name starts with `room:`, grows from the secret, and never goes to the IRC server. `rooms.ts` knows the seats, `room-keeper.ts` opens and joins. Whoever loops over contacts has to ask whether they are people.
- **The seats of a room only grow.** Nobody can replace the key card of a member through a message, and `hasLeft` changes only through a message of the same person.
- **Facts about rooms come from other people.** Only `readInvitation` and `readRoomFacts` may read them, because names from there go to the server.
- **The desk watches everybody by itself.** `watchNewPeople` compares the contacts and the seats with those that the server watches already.
- **Reactions are messages too.** They are sealed, saved and paid like words. The newest reaction of a person counts, and an empty one takes it back.
- **Strangers learn nothing.** Before `isAccepted` is set, the desk sends no receipts, typing signs or pictures.
- **Old saved lists have fewer facts.** `diary.ts` fills in what is missing. Every new fact needs a value there.
- **Whispers must stay short.** One of up to about 190 bytes needs one line on IRC, and servers let only about two lines pass in a second.
- **Notifications come from `attention.rs`,** not from the plugin of Tauri, because Chatten needs the click.
- **Preferences reach the own window too.** A change sends a "storage" event by hand, because browsers tell only the other windows.
- **Problems are more than a text.** `createProblem` takes the text, what helps (`none`, `retry` or `servers`) and the details. Windows show all of them with the same box.
- **Passwords go to `passwords.rs`,** which uses the store of the system. The preview in the browser has none, so "Stay signed on" is hidden there.
- **`--in-the-tray` starts without a window.** The entry for starting with the computer uses it.
- **A chat opens through the desk when tabs are on** (`show-chat`), because only one window has the tabs. Names keep the spelling that was typed.
- **A key is made without a question only right after a new name was registered.** For a name that exists already, it would hide the old chats.
- **Links open through the desk,** and only addresses with http or https. The window asks first.
- **Commands carry the name of their window.** The desk sends problems back to it.
- **The number of a whisper is taken forever:** 1 message, 2 status, 3 warning, 4 typing, 5 picture name, 6 picture request, 7 picture, 8 message with special parts, 9 receipt, 11 request for the long key, 12 long key, 13 locked secret, 14 message in a chat room. Number 10 was an older kind of room message and stays unused. New work starts at 15.
- **`PairKeeper` agrees on the second secret,** once for each pair of people. Only greetings may use `deriveGreetingKeys`: see `isGreeting` in `courier.ts`. Everything else is refused when it comes with these weaker keys.
- **`pairSecret` belongs to `card`.** Whoever changes the card of a contact has to drop the secret.
- **The state knows its chain.** `chainIdentifier` is the first mined block. Another one makes `startOnNewChain` forget all page counts. New counts of pages belong there too.
- **A program without `ERGO_PATH` looks tested, but is not.** The most important tests are skipped then.

- **The desk program has a second job.** With the word `node` it is only the Lite Client. `NodeKeeper` in `packages/node-keeper` starts it, watches it and ends it by closing its input. The node belongs to the computer: `node-settings.json` and `node-people.json` are outside of the accounts.
- **`listNodePeople` decides whose data is held.** Only people with a group and a key card, never rooms, strangers or blocked people. The own node learns wallet addresses and no names.
- **The node is chosen once for each round of the postman.** While a transaction waits for its block, the node stays the same, because only that one knows about it. See `chooseNode` in `node-connection.ts`.
- **Say that the own node checks blocks,** and not that it checks everything. It does not check payments.
- **Held data wins only after a clear yes.** Every such win shows everybody one held piece forever. The yes lies in `node/earn-with-choices.txt`, belongs to the deposit and ends with it. Never switch it on by default, and keep the warning beside the switch.
- **The deposit has a wallet of its own,** which grows from the same 24 words (`nodeSecretKey`). `DepositKeeper` fills it from the postage, turns wins into postage, and empties it. Its key lies open in `node/deposit.key` for as long as there is a deposit, so it never holds more than that. One computer has one deposit, and `node-deposit-owner.txt` names its owner.
- **The cabinet may need a new compilation after moving the pin.** Incordex refuses contracts in an older format. `bun run compile-cabinet` writes the new one, and a test compares both.
- **The chain, the node and the desk learn about a deposit one after the other.** Move coins only when `isSettled` is true, see `findings/2027-01-01-wins-and-deposits-at-the-same-moment.md`.
- **Moving the pin can start a new chain.** `chain-folder.ts` compares the first block at every start of the node, and removes blocks and held data of the old chain. Otherwise the Lite Client would refuse to start forever. Add new files of the Lite Client to its list.
- **Saved addresses can be too old.** `node-people.json` keeps addresses as text, and `createChoiceLines` leaves out what Incordex does not understand. Everything else computes addresses from hashes and keys.
- **Never delete the folder of the node while it has a deposit.** `NodeKeeper` refuses it. The words of the person would still open the wallet.
- **`@types/node` stays at the version of Incordex,** otherwise its code does not pass the type check.
- **The compiler of contracts is left out of the finished program.** It looks for its files at the start and finds none there. `compile-desk.ts` puts a stand-in in its place, and `finished-program.test.ts` starts the result.
- **Incordex is pinned.** `tools/setup/setup.ts` names the commit. A newer one can bring a new chain, and then all addresses and saved chats of tests are gone. Run the whole check after moving it.
- **Incordex has two coins.** Fees need ICDx, so gifts and beacons are ICDx. Add both up for the balance, because the chain exchanges them.

## Waiting for an answer

- Should chats stay encrypted, or should everybody be able to read them on Incordex? They are encrypted now. See `decisions/2026-12-25-sealed-chats.md`.

## Next steps that would help

- Run the installer on Windows, and look at the tray and the notifications there.
- Use one name on two computers at the same time.
- Try the deposit on a chain with slow blocks and many deposits. So far only quick test chains have paid.
- Sign the programs, so that Windows does not warn people.
