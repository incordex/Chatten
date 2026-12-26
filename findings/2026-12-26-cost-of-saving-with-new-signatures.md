# A saved message costs about 0.0002 coins

- **Date:** 2026-12-26
- **Found in:** [#18](https://github.com/incordex/chatten/pull/18)

## What was found

Measured on a development network with the prices of its start:

| What | Coins |
| --- | --- |
| First cabinet | 0.00019 |
| Change of the buddy list | 0.00018 |
| One message | 0.00018 |
| File of 100,000 bytes | 0.00098 |
| File of 1,000,000 bytes | 0.0084 |

- A signature has more than 5,000 bytes and a short message only a few hundred. So the signature is most of the price, and ten messages in one transaction cost little more than one.

## What follows

- One coin pays for about 5,000 single messages.
- Messages that wait should travel together. The postman does this already.
- This replaces [the older measurement](2026-12-26-cost-of-saving.md).
