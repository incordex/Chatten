# A crash behind the windows or a new language no longer ends the visit

- **Date:** 2026-12-26
- **Pull request:** [#17](https://github.com/incordex/chatten/pull/17)
- **Plan:** [staying connected](../plans/staying-connected.md), stage 6
- **Works with older versions:** yes

## Added

- Setup, General: "Keep this computer awake while I am signed on". It is off until somebody turns it on. The screen can still turn off.
- Whoever turns on "Stay signed on" while signing on gets the offer to start Chatten together with the computer.
- Setup, Connection says when the server shows somebody as online even after signing off. Only servers such as Ergo tell it.

## Changed

- When the desk stops by accident, the program starts a new one, up to three times in ten minutes. The new desk signs on again with the same away message. The windows stay open. After that, a message asks to start Chatten again.
- Another language counts at once. Only the pages load again, and the connection stays.
- Without a tray, closing the buddy list minimizes it instead of ending the program.

## Fixed

- A line of the server that breaks something is skipped. It could end the desk before.

## Known limits

- In the Linux program, the desk was killed four times, and the language was changed. Windows was only compiled.
- Keeping awake was only switched on and off. No computer here can fall asleep.
- Linux does not always tell that a tray is missing. Then the buddy list hides, and starting Chatten once more brings it back.
