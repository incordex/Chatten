# Sealed messages

**State:** built

## Goal

Only two buddies can read their chat, and a message arrives at once.

## How it works

- Both sides derive the same keys from their own secret and the key card of the other side.
- A message is filled up to a step of 256 bytes and sealed, so its size says little.
- A sealed whisper is cut into lines that every IRC server accepts, and joined again on the other side.
- Each whisper starts with a number for its kind. Unknown numbers are ignored, so that old and new versions can talk.
- A buddy who comes back gets everything that is not on Incordex yet. Messages that arrive twice are recognized.

## Files

- `packages/sealing`: keys of a chat, and sealed boxes
- `packages/whisper`: kinds of whispers, lines, and joining them
- `packages/messages`: the format of messages
- `packages/desk/source/courier.ts`: who gets what, and when

## Steps

- [x] Derive the keys of a chat
- [x] Seal and open messages
- [x] Cut and join lines
- [x] Status, away messages and warnings
- [x] Greet buddies who come back

## Checked

Unit tests with lines in the wrong order, mixed senders and broken bytes. A long message with umlauts in the test of the whole program.

## Open

- Forward secrecy: a stolen seed opens all old chats.
- More than two people in one chat.
