# The finished program can start itself as a node

- **Date:** 2026-12-26
- **Found in:** [#20](https://github.com/incordex/chatten/pull/20)

## What was found

- A program compiled by Bun tells its own path with `process.execPath`, and passes further words on. During development, `process.execPath` is Bun itself, so the file has to be named too. `Bun.main` begins with `/$bunfs/` only in the compiled program.
- A child notices the end of its parent on every system when its input ends. This also works after a crash, but only when the child reads its input, even if nothing ever comes.
- `exit` can come before the last words of the error text. `close` comes after them.
- On a Linux machine in the cloud with four processor cores, the Lite Client was connected 0.2 seconds after its start, answered in 0.4 to 6 ms, and needed about 70 MB of memory with a chain of a few hundred blocks.
- The types of Node 26 do not fit the code of Incordex, which is written for Node 22.

## What follows

- `second-job.ts` chooses the words, and `NodeKeeper` only closes the input to end the node. It uses force after ten seconds.
- `package.json` pins `@types/node` to version 22, as Incordex does.
- The memory with a long chain is not known yet.
