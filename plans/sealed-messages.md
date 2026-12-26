# Sealed messages

**State:** built

## Goal

Only two buddies can read their chat, and a message arrives at once.

## How it works

- Both sides derive the same keys from two secrets. The first one follows from the own secret and the key card of the other side (X25519). The second one is locked by one side and opened by the other (ML-KEM-1024).
- The card names the long key by its hash. When two people meet for the first time, one shows the long key, and the other one checks it, locks a secret and sends it back. Both keep it in the sealed buddy list.
- Until then, only greetings are exchanged: cards, long keys, and the status. Messages wait.
- A message in a chat room is sealed with the key of the room as well, because two members may never have met.
- A message is filled up to a step of 256 bytes and sealed, so its size says little.
- A sealed whisper is cut into lines that every IRC server accepts, and joined again on the other side.
- Each whisper starts with a number for its kind. Unknown numbers are ignored, so that old and new versions can talk.
- A buddy who comes back gets everything that is not on Incordex yet. Messages that arrive twice are recognized.

## Files

- `packages/sealing`: keys of a chat, and sealed boxes
- `packages/whisper`: kinds of whispers, lines, and joining them
- `packages/messages`: the format of messages
- `packages/desk/source/pair-keeper.ts`: the second secret
- `packages/desk/source/courier.ts`: who gets what, and when

## Steps

- [x] Derive the keys of a chat
- [x] Seal and open messages
- [x] Cut and join lines
- [x] Status, away messages and warnings
- [x] Greet buddies who come back
- [x] Second secret for the time of quantum computers

## Checked

Unit tests with lines in the wrong order, mixed senders and broken bytes. A long message with umlauts in the test of the whole program. Two people who meet for the first time over a real Ergo server, with a wrong long key in the unit tests.

## Open

- Forward secrecy: a stolen seed opens all old chats.
- The status for strangers is sealed with X25519 alone.
- Nobody outside has checked how the two secrets are combined.
