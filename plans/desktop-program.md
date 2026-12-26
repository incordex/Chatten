# The desktop program

**State:** built for Linux and Windows, tried only on Linux

## Goal

A small native program, with as little Rust as possible.

## How it works

- Tauri opens the windows. Bun compiles the desk into one file that lies beside the program.
- Rust starts the desk, passes lines in both directions, and waits until the desk has saved everything at the end.
- New windows are painted in the color of the theme before they are shown.
- A second start only shows the window of the first.

## Files

- `packages/desktop/source-tauri`: the Rust side and its permissions
- `packages/desktop/tools/prepare-desktop.ts` and `compile-desk.ts`: bundle the windows and compile the desk
- `packages/desktop/tests/finished-program.test.ts`: starts the compiled desk in every check

## Steps

- [x] Start and stop the desk
- [x] Windows without a frame of the system
- [x] Build for Linux
- [x] Build for Windows from Linux
- [x] Only one program at a time

## Checked

The Linux program on a virtual screen: sign-on, chat, theme, closing and quitting. The Windows program only compiles.

## Open

- Run it on Windows and macOS.
- Sign it.
- Update it from inside Chatten.
