# Answers and reactions are messages in a second format

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- A message can have a kind, a reference to another message and further facts. Such messages use a second format on IRC and on Incordex. Plain words stay in the first format.
- A reaction is a message of its own. Nothing on Incordex is changed or removed.
- Receipts name only the newest message that has arrived and the newest one that was read. They go over IRC and are never saved. They are sent again whenever two buddies meet.
- Receipts for reading are on at first, and Setup can turn them off. Receipts for the delivery are always sent.

## Why

- Pages on Incordex are permanent, so every version must be able to read old ones. Older versions can still read everything that is only words.
- One receipt for many messages needs few lines on IRC, where speed is limited.
- Whether somebody has read something matters for a moment, and nobody should pay to keep it forever.

## What else was possible

- Reactions only over IRC would be free, but they would be lost on a new computer.
