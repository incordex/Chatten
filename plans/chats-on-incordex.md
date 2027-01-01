# Chats on Incordex

**State:** built

## Goal

Every chat is kept forever, and outsiders cannot tell who talks to whom.

## How it works

- Everybody has a small contract on Incordex, the cabinet. Only its owner can fill drawers, and a full drawer never changes.
- The cabinet says for each method who may call it and whether it changes something, and its texts have at most 64 bytes. Incordex checks these marks, and refuses contracts without them.
- The state remembers the first mined block. On another chain, everything is read and saved from the start.
- Several messages share a page. The page is sealed and lies in a drawer whose number only the two buddies can compute.
- The one who writes pays the postage. Coins can be sent to buddies.
- The postman works in rounds: first read, then send at most one transaction. A message counts as saved only after it was read back from a block with another block on top.
- The buddy list has a lane of its own, the diary. The own picture has another one.

## Files

- `packages/archive`: the contract, and everything that talks to a node
- `packages/desk/source/postman.ts`: the rounds
- `packages/desk/source/diary.ts`: the buddy list on Incordex

## Steps

- [x] Write and compile the cabinet
- [x] Find, create and fill cabinets
- [x] Read the lanes of both sides
- [x] Show the place of each message with a small square
- [x] Send postage to buddies
- [x] Bring everything back from recovery words

## Checked

Tests with a real node: messages for somebody offline, a lost computer, missing coins and gifts.

## Open

- Replace the own node connection with the client library of Incordex. The library sends one contract call with each transaction, and the postman needs several, so it does not fit yet.
