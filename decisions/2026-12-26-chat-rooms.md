# A chat room has a secret, and no owner

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- A room is a random secret. Its keys and its name grow from it. Whoever gets the invitation can read everything in the room, also the past.
- Everybody writes into the own cabinet, and reads the cabinets of all others. So everybody pays for the own messages, once for all readers.
- While people are online, each of them gets every message in a box of their own over IRC.
- Everybody can invite others, and nobody can remove anybody.
- A room has at most twelve people.
- An invitation names the key cards of everybody. If the person knows a buddy already, the known card counts, whatever the invitation says.

## Why

Only the owner of a cabinet can write into it, and a box over IRC can only come from the person with the key. So nobody can write in the name of another member, although all of them share the key of the room. A room without an owner also works when the person who opened it is gone.

Everybody has to look into every cabinet after each block, and has to send each message to everybody over IRC, where about two lines pass in a second. Twelve people are about the most for which this stays quick.

## What else was possible

- Channels of the IRC server. The server would decide who is inside, and the messages could not be sealed for a changing group.
- A new secret after somebody leaves. It would keep people out who have left, but everybody must learn the new one, also people who are offline for weeks. It can be added later as a new incident.
- Sealing each message once for each reader. The writer would pay for every reader.
