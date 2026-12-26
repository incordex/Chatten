# Chats are encrypted

- **Date:** 2026-12-25
- **Decided by:** Claude, not reviewed by the owner

## Decision

- Only the two people of a chat can read it. The IRC server and Incordex see sealed boxes.
- The owner was asked whether chats should be encrypted or public. There is no answer yet.

## Why

Everybody can read what lies on Incordex, and nothing there can be deleted. A public chat could never be taken back.

## Other options

- Public chats would be simpler and could be searched by anybody. Replacing `packages/sealing` would be enough.
