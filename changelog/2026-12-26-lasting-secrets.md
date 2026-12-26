# Chats stay closed for quantum computers, and are saved again on a new chain

- **Date:** 2026-12-26
- **Pull request:** [#19](https://github.com/incordex/chatten/pull/19)
- **Plan:** [sealed messages](../plans/sealed-messages.md)
- **Works with older versions:** no. Key cards have one more key. An older Chatten ignores the cards of this one, and the other way round, so both people need this version. The 24 words, the screen names, the buddy list and the chats on the computer stay.

## Changed

- Two people now agree on two secrets: one with X25519 as before, and one with ML-KEM-1024, which is made to withstand quantum computers. Whoever wants to read a chat needs both.
- They agree once, the first time that both are online together with this version. Until then, messages wait on the computer. The window says so.
- The new secret is part of the sealed buddy list on Incordex, so the 24 words still bring everything back.
- Messages in a chat room are sealed with the key of the room on IRC too, and not only on Incordex.
- The safety number covers the new key, so it is different from before.
- When the chain of Incordex has started again, Chatten notices it and saves all chats, the buddy list and the picture once more. Before, it believed that everything was still there.

## Known limits

- Keys of buddies are trusted anew once, because the old cards do not have the new key. A chat room from before loses its members, so open it again.
- The status and the away message for somebody who is not on the own list still travel with the old kind of key alone.
- Saving again costs postage again. Files that were already completely saved on the old chain are not on the computer any more, so they are not saved again.
- Right after signing on, the first meeting takes up to ten seconds, because the server reads the long keys slowly.
