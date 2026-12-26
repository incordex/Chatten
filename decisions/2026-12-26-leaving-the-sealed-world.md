# Links and files ask first

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- A click on a link shows the full address and asks. Only http and https can be opened.
- Pictures or previews of links are never loaded.
- A chat becomes a file only after a question, because the file is not sealed. It goes into the downloads.

## Why

- A link can say something else than where it leads, and letters of other alphabets can look the same. The full address shows both.
- Loading a preview would tell a foreign server who is reading, and when.
