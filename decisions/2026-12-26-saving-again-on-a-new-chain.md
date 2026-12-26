# On a new chain, everything is saved again without a question

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- Chatten remembers the first mined block. When the node shows another one, all pages are read and written from the start.

## Why

- "All chats are saved on Incordex" is the promise. Without this, old messages would show a filled square, although they are nowhere.
- It costs about 0.0002 coins for each message.

## Other options

- Ask first. Most people could not say what a chain is.
- Save only new messages. Then the promise is broken for all old ones.
