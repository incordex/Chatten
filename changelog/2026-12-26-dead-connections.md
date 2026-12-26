# Dead connections are noticed quickly

- **Date:** 2026-12-26
- **Pull request:** [#14](https://github.com/incordex/chatten/pull/14)
- **Plan:** [staying connected](../plans/staying-connected.md), stage 3
- **Works with older versions:** yes

## Changed

- When the server does not answer for 20 seconds, Chatten opens a second connection next to the first one. If that one is ready first, it takes over without a gap. If the first one answers after all, it stays.
- After sleep, or with another network, Chatten asks at once and waits only 5 seconds.
- A new network ends the pause of a gap, so nobody waits for the next planned attempt.

## Fixed

- A connection that died without a word was noticed after about 110 seconds. Now it takes 50 seconds at most, or about 10 after sleep.
- What was written into a dead connection, in both directions, arrives after the takeover, even without Incordex.

## Known limits

- On servers other than Ergo, the old connection still has the name, so the second one is refused. The person comes back when the server lets go. Stage 4 changes that.
