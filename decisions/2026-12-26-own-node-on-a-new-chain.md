# The own node forgets the old chain without a question

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner
- **Belongs to:** [#23](https://github.com/incordex/chatten/pull/23)

## Decision

- When the first block of Incordex differs from the one in the folder of the own node, blocks and held data are removed, and the node begins again.
- The key and the size of a deposit stay.

## Why

- The Lite Client refuses to start with another chain. The person would only see an error and have to find the button that deletes everything, and this button is blocked while there is a deposit.
- The new version cannot read or check the old data, and the new chain does not know it. The own chats are in the encrypted files of the desk, and are saved again on the new chain.

## Other options

- Keeping the old data in another folder needs up to 20 GB for something that nobody can open.
- Asking first makes sense only when there is something to choose.
