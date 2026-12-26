# The Windows program can be built on Linux

- **Date:** 2026-12-25

## What was found

- The target `x86_64-pc-windows-gnu` works. Nobody has run the result on Windows.
- Commands that Tauri runs before a build start in `packages/desktop`, not in the root.

## What follows

- `chatten.exe`, `chatten-desk.exe` and `WebView2Loader.dll` have to stay together.
- That package has its own script for the preparation.
