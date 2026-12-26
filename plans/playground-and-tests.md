# Playground and tests

**State:** built

## Goal

Everything can be tried and checked on one computer, without any public server.

## How it works

- The test world starts a real Ergo server and a real node with quick blocks.
- The playground adds two desks and opens both in the browser.
- The node of the test world also answers light clients, so the own node of Chatten can be tried in the playground.
- The long test lets two desks write to each other for hours while their networks break.
- Lint rules check the coding rules.

## Files

- `packages/test-world`: servers, the playground, and pictures for tests
- `packages/desk/tests/desk.test.ts`: the story of two buddies
- `packages/desk/tools/long-test.ts`: the long test

## Steps

- [x] Start both servers in tests
- [x] The story of two buddies from the first sign-on to the lost computer
- [x] The playground
- [x] Typing signs and pictures in the story
- [x] The own node, and the long test

## Checked

`bun run check` with `ERGO_PATH`.

## Open

- Run the checks on GitHub. That needs access to the private code of Incordex from a public repository, which has to be thought through first.
