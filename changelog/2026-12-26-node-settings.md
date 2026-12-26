# An own node keeps the data of buddies

- **Date:** 2026-12-26
- **Pull request:** [#20](https://github.com/incordex/chatten/pull/20)
- **Plan:** [node settings](../plans/node-settings.md)
- **Works with older versions:** yes

## Changed

- An icon at the bottom of the buddy list opens the new page "Node" in Setup. Its dot is gray for off, yellow for catching up, green for ready, and red when something needs help.
- One switch there runs the Lite Client of Incordex in the background. It checks every block, and keeps everything that the own person and the buddies have saved.
- New buddies are added by themselves. The data of people who leave the list, or who are blocked, is deleted.
- The page shows how much is held for whom. The space (250 MB to 20 GB), sharing with others and the addresses can be changed, and held data can be deleted while the node is off.
- While the own node knows all blocks, Chatten asks it. Otherwise it asks the node from "Servers", as before.
- The node starts and ends together with Chatten, and starts again by itself after an accident.
- Chatten uses a newer Incordex, which contains the Lite Client.

## Known limits

- There are no rewards yet, because Incordex does not pay for checking blocks. The page says so, and has a place for them.
- The own node needs a full node that serves light clients, and learns everything new from there. Without it, the page says "No full node answers", and Chatten goes on with the node from "Servers".
- The full node can see whose data is fetched.
- It was tried on Linux, also as a finished program. Nobody has tried it on Windows yet.
