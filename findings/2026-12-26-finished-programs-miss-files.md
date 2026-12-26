# Code that looks for its own files stops the finished program

- **Date:** 2026-12-26
- **Found in:** [#22](https://github.com/incordex/chatten/pull/22)

## What was found

- With a newer Incordex, all tests passed, and the preview worked. The finished program did not even start: "Cannot find module".
- The node now shares files with the wallet of Incordex. The wallet can compile contracts, and the compiler looks for its files as soon as it is loaded. In one compiled file, there are none.
- Chatten needs no compiler while it runs. A stand-in for it also saves nine megabytes of source text.

## What follows

- `finished-program.test.ts` compiles the desk and starts it as the desk and as the node. This takes less than a second, so it belongs to every check.
- After moving the pinned commit of Incordex, this test is the first to look at.
