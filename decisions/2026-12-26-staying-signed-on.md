# The system keeps the password, and signing off forgets it

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- "Stay signed on" is off until somebody turns it on.
- The password goes into the store of the system: Credential Manager on Windows, Keychain on macOS, the secret service on Linux. Chatten never writes it into a file of its own.
- "Sign Off" forgets the password. "Quit" does not.

## Why

The password opens the vault with the key of all chats. A file beside the vault would make the vault worthless. The store of the system is as safe as the account of the computer, and people expect that.

## What else was possible

- Keeping an open key instead of the password. Then IRC would still ask for the password.
