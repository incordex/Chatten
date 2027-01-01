# Three parts know the deposit at different times

- **Date:** 2027-01-01
- **Found in:** [#25](https://github.com/incordex/chatten/pull/25)

## What was found

- The test of the deposit failed in 2 of 4 runs at the same time, and had passed alone each time before.
- The chain, the node and the desk learn about a change one after the other. Twice this moved coins in the wrong direction:
  - The node still told about the old wish of 2 coins. The desk took the coins for the new wish of 5 coins for wins, and made them postage again.
  - Wins were leaving the wallet while the desk counted them for the larger deposit. Afterwards, a few hundredths of a coin were missing.
- In both cases the deposit waited for coins that nobody sent.

## What follows

- Wins are collected only when the deposit, the wish that the node knows, and the newest wish are the same.
- While wins may be leaving, only the reserve for fees counts.
- When the node cannot go on, the desk sends what is missing. This also helps when a payment gets lost for another reason.
- `deposit-keeper.test.ts` tests each of these moments without a chain. The test with a chain then passed in 6 of 6 runs at the same time.
