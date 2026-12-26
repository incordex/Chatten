# Windows and look

**State:** built

## Goal

The places of the late nineties with soft edges, clear letters, flat icons, and a dark theme.

## How it works

- Each window is the same page with another address. Elements are created in TypeScript, without a framework, and words of other people are only ever inserted as text.
- All colors are variables in one style sheet. The dark theme only replaces colors. It follows the system until somebody chooses.
- Icons are drawings in the code, flat and made from a few colors. The logo is a kitten made of a speech bubble.
- The same windows run in a browser, on a small desktop made of frames.

## Files

- `packages/interface/source/windows`: the windows
- `packages/interface/source/components`: frame, menus, controls, icons, portraits
- `packages/interface/source/foundation`: theme, switches, sounds, and the way to the desk
- `packages/interface/source/styles/chatten.css`: everything about the look

## Steps

- [x] Sign-on, buddy list, instant message and dialogs
- [x] Smileys, text colors and sounds
- [x] Modern finish
- [x] Flat icons
- [x] Dark theme and new logo
- [x] Round pictures and a line for the own name

## Checked

Pictures of every window in both themes, in the browser and in the Linux program.

## Open

- Bigger letters for people who need them.
- Open the windows with the keyboard alone, and check them with a screen reader.
