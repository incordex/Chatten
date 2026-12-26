# The interface is improved in five rounds, on a few shared parts

- **Date:** 2026-12-26
- **Decided by:** the owner chose all sixty improvements. The rest is by Claude, not reviewed by the owner

## Decision

- Five pull requests instead of one, each merged when its checks pass.
- Unfinished messages are kept by the desk, not by the web view.
- Block and Remove happen at once and have "Undo". Only Warn asks first.
- Every text in the code is written in English and goes through `translate`, with names in braces.

## Why

- Sixty changes in one pull request would be hard to check and hard to take back.
- The files of the desk are sealed. The storage of a web view is not.
- A question before every click teaches people to click without reading. A warning cannot be taken back, so it is different.
- Other languages follow in round 5, and nobody has to touch the windows again.
