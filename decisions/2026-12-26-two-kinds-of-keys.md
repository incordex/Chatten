# Chats use two kinds of keys at the same time

- **Date:** 2026-12-26
- **Decided by:** Claude, not reviewed by the owner

## Decision

- Every chat needs two secrets: one from X25519 and one from ML-KEM-1024.
- The key card carries only the hash of the long key. The key itself is sent when two people meet for the first time.
- One of the two locks the secret, and the smaller key decides who. The secret grows from the own seed, so a lost answer can be repeated and is always the same.
- Messages wait until both have the secret. They are never sent with the old kind of key instead.

## Why

- Everything on Incordex is public forever. A computer that can break X25519 in thirty years could open every chat of today.
- ML-KEM is young. When somebody finds a mistake in it, X25519 still protects the chat as before.
- The long key has 1,568 bytes, which are eight lines on IRC. A card is shown at every meeting, so it has to stay small.

## Other options

- ML-KEM-768, which is smaller. The largest one costs only a few more lines, once.
- A new secret for every message. It would also protect old chats after a theft of the seed, but the 24 words could not bring them back.
- Going on with the old keys until the new secret is there. Then an attacker on the server could simply hold the new keys back.
