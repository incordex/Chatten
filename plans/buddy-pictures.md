# Buddy pictures

**State:** built

## Goal

Everybody has a small round picture, in the list and in chats.

## How it works

- Somebody without a picture gets the first letter on a color. The color comes from the name, so it is the same everywhere.
- The window cuts out the middle of a photo and writes it as a JPEG file with 96 x 96 pixels and at most 3,072 bytes.
- Buddies only hear the name of a picture, which is its hash, and ask for it when it is new.
- The lines of a picture leave one at a time, whenever nothing else is on its way, so that messages can overtake them.
- A picture is checked before it is shown. A tiny file that claims a gigantic size is refused.
- The own picture is saved on Incordex once, sealed for the owner alone, in a lane of its own. Buddies keep a copy in their encrypted files.
- The state names pictures, and a separate event carries them. Otherwise every change would send all pictures again.

## Files

- `packages/messages/source/buddy-picture.ts`: size, limits and the check
- `packages/interface/source/foundation/picture-file.ts`: makes photos small
- `packages/interface/source/components/portrait.ts`: draws people
- `packages/interface/source/windows/picture-window.ts`: the window
- `packages/desk/source/courier.ts`: names, requests and pictures
- `packages/desk/source/postman.ts`: the page on Incordex

## Steps

- [x] Check pictures
- [x] Three new kinds of whispers
- [x] Save the own picture on Incordex
- [x] Show portraits everywhere
- [x] Choose and remove a picture

## Checked

Unit tests with broken, large and dangerous files. In the story of two buddies: show, change, remove, and restore from the words.

## Open

- Choose the part of the photo by hand.
