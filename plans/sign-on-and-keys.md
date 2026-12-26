# Sign-on and keys

**State:** built

## Goal

A screen name and a password are enough to sign on, and 24 words bring everything back on a new computer.

## How it works

- An IRC server checks the password (SASL) and creates new names (`draft/account-registration`).
- It marks each line with the account of its sender (`account-tag`) and reports who is online (`MONITOR`).
- The first sign-on creates a random seed. All keys grow out of it. The seed is also written as 24 recovery words.
- A visit lasts from signing on to signing off, whatever happens to the connection. See [staying connected](staying-connected.md).
- The seed lies on the disk in a vault that opens only with the password.
- Buddies exchange key cards, which contain only public keys. The first card is trusted. A different one later stops sending until the person has compared the safety number.

## Files

- `packages/irc-client`: the connection and the sign-on
- `packages/identity`: seed, keys, words, vault, cards and safety numbers
- `packages/account-store`: the encrypted files

## Steps

- [x] Sign on, register and report the presence of buddies
- [x] Create, lock and restore the key
- [x] Exchange key cards and notice a changed one
- [x] Keep the spelling of names

## Checked

Unit tests for keys, words and lines. The test of the whole program signs on with a real Ergo server, with wrong passwords and taken names too.

## Open

- Two computers with the same name at the same time.
- Change the password inside Chatten.
