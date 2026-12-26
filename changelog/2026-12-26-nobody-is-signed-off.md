# A problem of the network no longer signs anybody off

- **Date:** 2026-12-26
- **Pull request:** [#12](https://github.com/incordex/chatten/pull/12)
- **Plan:** [staying connected](../plans/staying-connected.md), stage 1
- **Works with older versions:** yes

## Changed

- After the first good sign-on, only "Sign Off" and "Quit" end a visit. A name that is still taken, a password service that is away, or a server that wants fewer connections are waited for.
- The first attempt after a cut comes at once instead of after 10 seconds. Later ones wait longer, so that servers do not shut anybody out.
- The first sign-on waits for the network, also without "Stay signed on". The window says why it takes so long, with "Try Again" and "Open Setup". A corrected address is tried at once.
- A gap in the connection does not disturb somebody who makes a key or types recovery words.
- A new address in Setup counts from the next sign-on, as the text always said, and not from the next gap.
- A new name also works when its confirmation gets lost.
- New pictures in the README.

## For developers

- `BreakableNetwork` and `startStubbornServer` in the test world make trouble on purpose.

## Known limits

- A connection that dies without a word is still noticed only after up to 2 minutes.
- When a server keeps an old connection, the name comes back only after the server has dropped it.
