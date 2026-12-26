# After the first good sign-on, no refusal is final

- **Date:** 2026-12-26
- **Decided by:** the owner wants people to stay on the IRC server for as long as they are online in Chatten. How it is done was decided by Claude, not reviewed by the owner.

## Decision

- A refused password, a taken name or a missing ability ends a visit only before the first good sign-on.
- Afterwards the same answers count as a problem of the server. Chatten tries again after 1, 2 and 5 minutes, and then every 5.
- A server sees at most 3 connections in 60 seconds and 15 in 10 minutes.

## Why

Servers give the same answers for lasting and for passing problems. While its services restart, InspIRCd says "wrong password" to everybody. A password that worked a minute ago is far more often right than wrong.

## Other options

- Give up after a certain number of refusals. Then a long night of the server would sign everybody off.
- Ask the person for the password again after a refusal. Nobody is at the computer at night.
