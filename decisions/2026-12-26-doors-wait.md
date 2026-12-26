# A door closes 30 seconds after somebody has vanished

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- The buddy list keeps showing somebody for 30 seconds. Sending does not wait: a message in that time is kept and sent later, as for everybody who is offline.
- After an own gap, doors are quiet for the same time.

## Why

Nearly all short gaps are over in this time, and two sounds for each of them made people think that their friends were coming and going.

## Other options

- Tell buddies about a gap with a whisper. Whoever has no connection cannot send one.
- Wait for minutes. Then the list would be wrong too often.
