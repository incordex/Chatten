# Buddies have pictures, typing is visible, and Chatten stays in the tray

- **Date:** 2026-12-26
- **Pull request:** [#2](https://github.com/incordex/chatten/pull/2)
- **Plans:** [typing signs](../plans/typing-signs.md), [tray and notifications](../plans/tray-and-notifications.md), [help with postage](../plans/help-with-postage.md), [buddy pictures](../plans/buddy-pictures.md)
- **Works with older versions:** yes. Older versions ignore typing signs and pictures.

## Changed

- Closing the buddy list keeps Chatten running in the tray. A notification tells about new messages.
- A second start shows the running program instead of starting another one.
- Chat windows that open by themselves do not take the keyboard away.
- A window explains postage to new people, shows what is left to do, and asks a buddy for a coin.
- "Mila is typing" in the chat window, with a switch in Setup.
- Round pictures for buddies, with a colored letter for everybody without one.
- A changelog, decisions, findings, notes and plans, and the rule to keep them up to date.

## Known limits

- The tray and the notifications were not tried on Windows. Notifications there need the installer.
- A click on a notification does not open the chat.
- Some Linux desktops show no tray icons. Starting Chatten again brings the window back there.
- A picture takes about 10 seconds to reach a buddy.
