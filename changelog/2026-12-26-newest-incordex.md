# Chatten builds on the newest Incordex

- **Date:** 2026-12-26
- **Pull request:** [#18](https://github.com/incordex/chatten/pull/18)
- **Plan:** [chats on Incordex](../plans/chats-on-incordex.md)
- **Works with older versions:** no. Every address on Incordex is new, and so is the chain. Chats that older test programs have saved there are gone. The 24 words, the screen names and the files on the computer stay.

## Changed

- The wallet signs with two signatures at once. One of them is made for a time with quantum computers.
- Postage is paid with ICDx. If somebody has only ICD, the chain exchanges it in the same transaction.
- One coin has nine digits behind the point.
- The price of a file includes the signature of each transaction, which is much larger than before.
- `bun run setup` fetches the new state of Incordex.

## Known limits

- The keys of the chats themselves are still made without protection against quantum computers.
- Buddies who saw an older test program get a warning, because the key card contains the addresses.
