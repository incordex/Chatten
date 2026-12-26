# Chat rooms for up to twelve people

- **Date:** 2026-12-26
- **Pull request:** [#8](https://github.com/incordex/chatten/pull/8)
- **Plan:** [sixty interface improvements](../plans/interface-improvements.md), round 5
- **Works with older versions:** they show that an invitation needs a newer version. Everything else goes on as before.

## Added

- "Room" in the buddy list opens a chat room with a name and up to eleven buddies.
- An invitation arrives in the chat of two, and "Join" opens the room.
- Everything from chats of two works in rooms: photos, answers, reactions, search, wallpapers, tabs, saving, unread messages.
- Everybody in a room can invite others, who can also read what was written before.
- A room shows who is there, who has come and who has left. After leaving, the messages stay readable.
- The same emoji from several people appears once, with a number.

## Fixed

- Buddies who came back with the recovery words looked offline until the next start.

## Known limits

- Leaving does not change the key of the room. Somebody who has left cannot be kept from reading with another program.
- There is no way to remove somebody else. Open a new room without them.
- Rooms have no typing signs and no "Read" below messages.
