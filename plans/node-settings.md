# Node settings with the Lite Client

**State:** built

## Goal

An icon in the lower part of the buddy list opens the node settings. One switch there lets Chatten run the Lite Client of Incordex in the background. It keeps the saved chats and pictures of the people on the buddy list on this computer, and wins new coins with a deposit.

- **Selected data only.** The Lite Client follows the headers of all blocks and keeps the data of the own person and of buddies. Nothing else.
- **One switch.** Nobody has to know a command, a port or an address of a contract.
- **Fewer questions to strangers.** While the own node knows all blocks, Chatten asks it and not a node of somebody else.
- **Off at first.** It needs space, traffic and some work of the processor, so people decide.

## What the person sees

- **The icon** stands at the right end of the bottom bar, next to the line about postage. A small dot shows the state: gray for off, yellow while it catches up, green when everything is here, red when something needs help.
- **Setup, Node** is a new page. The icon opens it directly.

| Part of the page | Content |
| --- | --- |
| Switch | "Run my own node" on or off, with a few sentences on what it does |
| State | "Everything is here", "Catching up: block 1200 of 5000", "No full node answers", and "Stopped" with the reason |
| Held data | One line for each person: name, size, and how much is still missing. The own data comes first |
| Space | 250 MB, 1 GB, 5 GB or 20 GB, with a bar. New data is left out when it is full, and old data is never deleted |
| Sharing | "Let others fetch data here", off at first, with a warning about what others can find out |
| Rewards | The deposit, what it has won and wins on an average day, and for how many recent blocks it can answer. A field and two buttons change it or take it back |
| Addresses | The full node for light clients, and the own port for sharing. There is no test, because the state shows at once whether it answers |
| Delete | Only while the node is off and data is left |

- Words such as "header", "blob" and "contract" do not appear. What the Lite Client itself says about a problem stands below the state.

## How it works

### One program, two jobs

- The desk is one file of about 160 MB, because it contains Bun. A second file for the Lite Client would double that. So **the same file starts a second time** with the word `node`, and then runs only the Lite Client.
- It has to be a process of its own. Checking the work of a block takes up to 65 ms and would make typing and the IRC connection stutter.
- The desk starts and stops it. When the desk ends, the input of the child closes, and the child ends too. When the child ends by accident, the desk starts it again after 1 second, 10 seconds, 1 minute, and then every 5 minutes. It never gives up. After 5 healthy minutes, the pauses begin again.
- Every change of a choice starts it again, because all choices are words of its command. Only the people are in a file, which it reads every few seconds.
- After a restart of the chain, the kept blocks and data belong to nothing any more. The node notices this at its start, removes them and begins again. The key of a deposit stays.
- It runs with low priority, so that the computer stays quick.
- It lives as long as Chatten does, also in the tray. It does not need its own entry for starting with the computer.

### What is held

- Everybody pays for the own pages with the own wallet, and the key card names this wallet. So the choice `author <wallet address>` holds all data of one person: chats, pictures, files and the buddy list.
- The desk writes the choices. It adds a buddy as soon as the key card is known, and takes the choice back when the buddy is removed or blocked. The Lite Client then deletes the data.
- Not only the chats with oneself are held, but everything that a buddy has saved. The rest is sealed for others, and nobody can read it here. This is what makes it useful for the buddy: their data has more copies.
- Strangers and people who are blocked are never held. Members of a chat room who are no buddies are not held either, because the owner asked for the buddy list.

### Reading through the Lite Client

- The Lite Client answers the same questions as a full node. It takes a free port on this computer and tells it to the desk.
- At the start of each round, the postman chooses. The own node is used when it is connected and misses at most the newest block. Otherwise the node from "Servers" is asked, as before, so turning it on never takes anything away.
- When one of them does not answer, the next round tries the other one.
- While a transaction waits for its block, nothing is changed, because only the asked node knows about it.
- Questions that the held data cannot answer go on to the full node. So new pages of others need a connection.

### Validating

- The Lite Client checks the work of every block and the proof for every list of transactions and every piece of data. It does not check payments and contracts. The page says "checks every block" and not more.

### Rewards

- Incordex pays deposits for checking blocks, and also for held data.
- **Held data is a switch of its own.** Every win with held data shows everybody, forever, one held piece and the address that wins. Over time this shows whose data somebody holds, and so who the buddies are. The switch is off at first, stands below the deposit with this warning, and asks once more. The answer belongs to the deposit: the next owner has to agree again.
- **A wallet of its own.** The Lite Client needs an open key to answer for the deposit. The postage wallet also names the person on Incordex, so its key stays in the vault. The deposit gets another key, which grows from the same 24 words. It lies in `node/deposit.key`, readable only for this account of the computer, and only while there is a deposit.
- **Paying in.** The person names the total, at least one coin, and confirms it. `DepositKeeper` asks the chain how much the wallet has already, adds a hundredth of a coin for fees, counts coins that are still on their way, and sends only the difference. The Lite Client does the rest. When it cannot go on, `DepositKeeper` sends what is missing.
- **Wins become postage.** When at least 0.05 coins have come together, they are moved to the postage wallet, but never while a change of the deposit is under way. This happens while the person is signed on.
- **Taking back.** The wanted total becomes zero. When the deposit is back, all coins go to the postage wallet, and then the key is deleted. The node has to run for this.
- **One deposit for each computer.** It belongs to the screen name that made it. Others see whose it is, and cannot change it.
- **A lost computer loses nothing.** After the sign-on, Chatten asks the chain once. The page then shows a deposit from another computer and offers to look after it here. Coins that an interrupted end has left behind come back by themselves.

## Privacy

| Who | Learns | What helps |
| --- | --- | --- |
| The full node that is asked | Which pieces are downloaded, and so whose data matters to this address | An own full node solves it completely. The page says so |
| Others who fetch shared data | Whose data is held here, if they ask for the right pieces | Sharing is off at first, and the text beside the switch explains it |
| The chain | Without a deposit nothing. With one, its size, and that it was paid from this postage wallet | Choices are never published as a list. The page works without a deposit |
| The chain, after switching on wins with held data | One held piece with each such win, forever | The switch is off at first, and the page names the price |
| Somebody at this computer | The list of wallets in the folder of the Lite Client | The folder is readable only for this account of the computer. Wallets have no names there |

- All held data stays sealed. The Lite Client gets no key that opens it, and only the key of the deposit.

## Files

- `packages/node-keeper`: starts, watches and stops the child, writes the choices, reads the state
- `packages/node-keeper/source/chain-folder.ts`: notices a new chain
- `packages/desk-application/source/main.ts` and `second-job.ts`: run the Lite Client when the first word is `node`
- `packages/desk/source/node-people.ts`: chooses the people
- `packages/desk/source/deposit-keeper.ts`: pays the deposit in and out, and collects wins
- `packages/desk/source/desk.ts`: holds the keeper and passes the commands on
- `packages/archive/source/node-connection.ts` (`chooseNode`) and `packages/desk/source/postman.ts`: read through the own node
- `packages/desk-protocol/source/node-view.ts`: the state, and the commands `change-node-settings`, `change-deposit`, `change-held-data-earning` and `delete-node-data`
- `packages/account-store/source/node-files.ts`: `node-settings.json`, `node-people.json` and `node-deposit-owner.txt`. They belong to the computer and not to a screen name
- `packages/interface/source/windows/node-page.ts`, `components/reward-box.ts` and `components/node-status.ts`: the page, the words and the color of the dot
- `packages/interface/source/windows/buddy-list-view.ts`: the icon with its dot

Two screen names on one computer share one Lite Client. Each open account adds its people, and people of other accounts stay until their own account removes them.

## Steps

- [x] **1. The Lite Client runs.** Second job of the desk program, starting, watching, stopping, and the state for the windows.
- [x] **2. Buddies become choices.** Buddies, removed buddies, several accounts.
- [x] **3. Icon and page.** In four languages, light and dark.
- [x] **4. Reading through it.** The postman chooses the better node.
- [x] **5. Rewards.** Deposit, wins that become postage, taking back.
- [x] **6. Winning with held data.** A switch with a warning, off at first.

## Checked

| Check | Result |
| --- | --- |
| Two people chat, one of them holds data | the data of both arrives, and pages are saved through the own node (`desk.test.ts`) |
| Buddy added and removed | data arrives, and is deleted (`desk.test.ts`) |
| Switched off, held data deleted | nothing is left (`desk.test.ts`) |
| Deposit made, won, raised and taken back on a real chain | the coins return as postage except for the fees, and the key is gone (`desk.test.ts`) |
| Wins with held data | off without a yes, pieces take part after it, and the yes ends with the deposit (`desk.test.ts`, `node-keeper.test.ts`) |
| The key of the deposit | only the owner of the files may read it, and held data cannot be deleted before the deposit is back (`node-keeper.test.ts`) |
| Blocks and addresses from before a new chain | they are left out, and the node runs (`node-keeper.test.ts`, and by hand with a real old folder) |
| The child fails again and again | it starts again each time, and the last line of its error is shown (`node-keeper.test.ts`) |
| Chatten starts again, choices change, two accounts | the node follows (`node-keeper.test.ts`) |
| One node does not answer, or is behind | the other one is asked (`node-connection.test.ts`) |
| Chatten is ended from outside | no Lite Client is left |
| Finished program on Linux | the same file does both jobs |

**Not checked:** Windows, a full space in the whole program, a chain with many thousand blocks, and sharing with another computer.

## Not planned

- A full node inside of Chatten. The desktop program of Incordex does that.
- Holding the data of people who are not on the buddy list.
- Mining.

## Open

- There is no public Incordex network yet, so somebody has to run a full node that answers light clients.
- What a normal person can earn is decided in Incordex.
