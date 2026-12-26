# Short gaps are quiet, and the windows tell the truth about the connection

- **Date:** 2026-12-26
- **Pull request:** [#16](https://github.com/incordex/chatten/pull/16)
- **Plan:** [staying connected](../plans/staying-connected.md), stage 5
- **Works with older versions:** yes. They still hear a door at every gap.

## Added

- A line in the buddy list says when there is no connection, counts down to the next attempt, and can try at once.
- Setup has a page "Connection": since when it exists, how many gaps there were, and the newest 20 with their reasons.
- A notification after 5 minutes without a connection. It comes once for each gap.

## Changed

- A buddy who vanishes is shown for 30 more seconds. Whoever is back by then causes no sound.
- The own gap causes no sounds at all. The buddy list keeps its last state and gets paler.

## Fixed

- "Last seen" was too old for buddies who left during an own gap.

## Known limits

- A buddy who signs off on purpose also stays in the list for 30 seconds. Servers without extra abilities do not tell the difference.
