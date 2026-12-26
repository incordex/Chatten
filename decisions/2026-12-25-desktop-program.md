# Tauri 2, and a desk in a process of its own

- **Date:** 2026-12-25
- **Decided by:** Claude, not reviewed by the owner

## Decision

- Tauri 2.13, because version 3 was only an alpha.
- The logic is a program that Bun compiles. Rust only opens windows and passes lines on.

## Why

The owner asked for the latest Tauri, TypeScript and Bun. A messenger should not depend on an unfinished version.

## Other options

- Logic in Rust would be smaller, but not TypeScript.
