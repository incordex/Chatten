# The buddy list knows nicknames, favorites and strangers, and messages arrive faster

- **Date:** 2026-12-26
- **Pull request:** [#5](https://github.com/incordex/chatten/pull/5)
- **Plan:** [sixty interface improvements](../plans/interface-improvements.md), round 3
- **Works with older versions:** yes, also with their files and their saved lists

## Added

- A field above the list finds buddies, and writes to a new name. An empty list says what to do first.
- Nicknames, notes, favorites, "No Sounds", "Tell Me When Online" and "last seen" for every buddy.
- People who are not on the list appear under "Want to Talk". They can be accepted or blocked, and learn nothing until then.
- Groups can be created, renamed, moved and deleted. Buddies and groups can be dragged.
- A menu below the own name changes the status. Own away messages can be kept.
- "Do Not Disturb", a volume, sounds for doors, and automatic away after a pause.
- The number of unread messages at the icon, and a click on a notification that opens the chat.

## Changed

- The list can be sorted by presence, by name or by the newest chat, and has a compact form.
- A short message needs one line on IRC instead of two, so quick conversations are about twice as fast.
- Short messages about what just happened appear at the top of a window, where they cover no buttons.

## Known limits

- Automatic away works on Windows and on Linux with X11, not on Wayland or macOS.
- The click on a notification, the number at the icon and automatic away were not tried in the real program yet.
