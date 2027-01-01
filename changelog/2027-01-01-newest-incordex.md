# Chatten is ready for the next chain of Incordex

- **Date:** 2027-01-01
- **Pull request:** [#25](https://github.com/incordex/chatten/pull/25)
- **Plan:** [chats on Incordex](../plans/chats-on-incordex.md), [node settings](../plans/node-settings.md)
- **Works with older versions:** no, everybody and the node on Incordex have to use the new version, because the chain has new rules

## Changed

- The cabinet contract says for each method who may call it and whether it changes something, and how long its texts can be. Incordex checks this now.
- A larger deposit could get stuck with "2 of 5 coins", when wins became postage at the same moment. This does not happen any more, and coins that are missing for a deposit are sent again by themselves.
- Chatten uses the newest Incordex.

## Known limits

- Cabinets of the old chain are not used any more. Everybody gets a new one, and the chats are saved again by themselves.
