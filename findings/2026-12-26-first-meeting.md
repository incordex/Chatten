# The first meeting takes up to ten seconds right after signing on

- **Date:** 2026-12-26

## What was found

- A long key and its answer have 1,568 bytes each, which are eight lines each.
- Ergo reads five lines at once, and then about two in a second. Right after signing on, the five are used up already.
- With both people just signed on, the key took 5 seconds and the answer 4 seconds. The first message followed one second later.
- Asking again after 5 seconds made it worse, because the key was sent twice and both copies waited in the same queue.

## What follows

- The question is repeated after 30 seconds at the earliest.
- It happens once for each pair of people. Later meetings are as quick as before.
- The window says that keys are being agreed on, so that nobody thinks the message is lost.
