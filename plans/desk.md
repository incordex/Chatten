# The desk

**State:** built

## Goal

All thinking happens in one place, so that windows stay simple.

## How it works

- The desk is a program of its own. It gets commands and answers with events, each as one line of JSON.
- It knows five phases: signed off, signing on, choosing a key, online, reconnecting.
- Changes are collected for a moment and sent as one state. Messages and pictures have events of their own, because they are large.
- The state of an account is never changed in place, and it is written encrypted shortly after each change.

## Files

- `packages/desk-protocol`: commands and events
- `packages/desk/source/desk.ts`: phases, commands and updates
- `packages/desk/source/open-account.ts`: everything of one signed-on person
- `packages/desk/source/contact-book.ts`: buddies and messages
- `packages/desk-application`: the program, and the server for the browser

## Steps

- [x] Phases and commands
- [x] Contact book and saving
- [x] Views for the windows
- [x] Connect again after a lost connection

## Checked

The test of the whole program plays two people against the desk, exactly as the windows do.

## Open

- Load very long chats in parts. A window shows the last 500 messages.
