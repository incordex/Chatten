# The native part keeps the password in memory for a new desk

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- As soon as a password has worked, the desk gives the native part one command that starts the visit again. It contains the password, the servers and the away message.
- The command stays in memory. It is never written to the disk, never sent to a window and never written to a log. Signing off removes it.
- After three crashes in ten minutes, nobody starts the desk again.

## Why

- Without the password, a new desk could not sign on, and the person would be gone until they notice it.
- A desk that crashes at once would otherwise start and stop for ever.

## Other options

- Use the safe store of the system. Only people who chose "Stay signed on" have a password there.
- Let the window keep the password. Then every page could read it.
