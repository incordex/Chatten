# Playground and tests

**State:** built

## Goal

Everything can be tried and checked on one computer, without any public server.

## How it works

- The test world starts a real Ergo server and a real node with quick blocks.
- The playground adds two desks and opens both in the browser.
- Lint rules check the coding rules.

## Files

- `packages/test-world`: servers, the playground, and pictures for tests
- `packages/desk/tests/desk.test.ts`: the story of two buddies

## Steps

- [x] Start both servers in tests
- [x] The story of two buddies from the first sign-on to the lost computer
- [x] The playground
- [x] Typing signs and pictures in the story

## Checked

`bun run check` with `ERGO_PATH`.

## Open

- Run the checks on GitHub. That needs access to the private code of Incordex from a public repository, which has to be thought through first.
