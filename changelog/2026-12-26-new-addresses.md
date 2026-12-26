# Chatten works with the newest Incordex and its new addresses

- **Date:** 2026-12-26
- **Pull request:** [#23](https://github.com/incordex/chatten/pull/23)
- **Plan:** [node settings](../plans/node-settings.md)
- **Works with older versions:** no, everybody and the node on Incordex have to use the new version, because the chain has started again

## Changed

- Wallet addresses have a new form. Chatten shows and uses it everywhere.
- The own node starts over by itself after a restart of the chain. Before, it stayed stopped with "The header store does not belong to the network", and with a deposit there was no way out.
- Old addresses of an account that has not signed on for a while do not stop the own node any more.

## Known limits

- Coins and deposits of the old chain are gone, because that chain has ended. Chats are saved again by themselves.
