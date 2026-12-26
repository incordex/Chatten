# The screen name comes back at once

- **Date:** 2026-12-26
- **Pull request:** [#15](https://github.com/incordex/chatten/pull/15)
- **Plan:** [staying connected](../plans/staying-connected.md), stage 4
- **Works with older versions:** yes. An older version does not answer the question, and loses its name.

## Added

- When a server still believes in an old connection, Chatten signs on under another name for a moment, and asks `NickServ` for its own one. Nobody sees the other name.
- Two computers of one person no longer fight about the name. Whoever sits at the keyboard wins.

## Changed

- Another service that takes the name away ends the connection, and the next one gets it back.

## Known limits

- A computer that starts together with Chatten while another one is in use does not open its account, so messages do not arrive there.
