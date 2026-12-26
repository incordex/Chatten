# Drawing a list again loses more than time

- **Date:** 2026-12-26

## What we found

- The chat and the buddy list were drawn completely at every update, and an update happens at least once for every block. Marked text and the focus disappeared each time.
- Moving an element inside of the page also loses its marked text. A line may only be moved when it is really in the wrong place.
- Messages change their state several times. The state must not be part of what makes a line different, or the line is drawn again anyway.

## What follows

- Use `KeyedList` for every list that can change while somebody looks at it, and change small signs in `refreshLine`.
