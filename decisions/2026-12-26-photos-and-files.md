# Photos travel only over Incordex, with a key in the message

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- The bytes lie in the cabinet of the writer, in parts of 512 KB, sealed with a random key for each file. The message carries the key.
- IRC carries only the message. Without postage, a photo cannot be sent.
- Photos become at most 1600 dots wide or high, and are written again as JPEG. Files have at most 4 MB.
- Photos of strangers stay hidden until a click. Files are never opened, only saved, and Chatten asks before that.

## Why

IRC servers let about two short lines pass in a second, so a photo of 300 KB would block a chat for a quarter of an hour. A key for each file means that the same file could later be shown to more people without sealing it again. Writing a photo again removes the place where it was taken, which nobody could ever delete from Incordex.

## What else was possible

- A server for files. That would be a third server, and files on it can get lost.
- Larger files. Every part needs a block of its own, and everybody who runs a node keeps them forever.
