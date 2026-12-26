# A short whisper needed two lines, and one is enough

- **Date:** 2026-12-26

## What was found

- Boxes grew in steps of 256 bytes. With the nonce and the seal that is 396 characters, and a line carries 320.
- Ergo delays everybody who sends more than two lines in a second, so every message, sign and receipt counted twice.
- Five messages without a pause, each sent when the one before had arrived, took 3.4, 2.3, 1.8, 1.8 and 3.3 seconds with two lines. With one line they took 0.9, 1.3, 0.8, 0.8 and 1.8 seconds.
- With 3.5 seconds between messages, one line took about 0.1 seconds. Two lines were not measured that way.

## What follows

- Whispers grow in steps of 192 bytes. Old versions open them, because the length is inside the box.
- Pages on Incordex keep the steps of 256 bytes.
