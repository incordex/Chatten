/**
 * Draws one buddy of the list: picture, name, a second line, and how many messages are new.
 */

// The state, the drawings and the names.
import type { BuddyView, RoomMemberView } from "@chatten/desk-protocol";
import { nameBuddy } from "../foundation/buddy-names.ts";
import { createDrawing, createElement } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { describeLastSeen } from "../foundation/times.ts";
import { AWAY_DRAWING, ROOM_DRAWING } from "./drawings.ts";
import { createPortrait } from "./portrait.ts";

/** Buddies are the second level of the tree. */
const BUDDY_LEVEL = "2";

/** Nothing to say. */
const NO_TEXT = "";

/** The number of messages when there is nothing new, and the time of somebody who was never seen. */
const NOTHING = 0;

/** Larger numbers would not fit into the small sign. */
const LARGEST_COUNT = 99;

/**
 * Selects the members who can be reached.
 *
 * @param members The members of a room.
 * @returns Everybody who is here now.
 */
function selectPresent(members: readonly RoomMemberView[]): readonly RoomMemberView[] {

  // Somebody who has left can be online too.
  return members.filter((member) => !member.hasLeft && member.presence !== "offline");
}

/**
 * Selects the members who have not left.
 *
 * @param members The members of a room.
 * @returns Everybody who still belongs to the room.
 */
export function selectSitting(members: readonly RoomMemberView[]): readonly RoomMemberView[] {

  // Their messages stay, but they do not come back by themselves.
  return members.filter((member) => !member.hasLeft);
}

/**
 * Lists the names of members.
 *
 * @param members The members.
 * @returns The names in one text.
 */
function joinNames(members: readonly RoomMemberView[]): string {

  // Nicknames are easier to recognize.
  return members.map((member) => member.shownName).join(", ");
}

/**
 * Describes who is in a chat room.
 *
 * @param room The room.
 * @returns How many are online, and all names.
 */
export function describeRoom(room: BuddyView): string {

  // Count only people who still belong to the room.
  const members = selectSitting(room.members);

  // The names say more than the numbers.
  return room.hasLeftRoom ? translate("You have left this room") : translate("{online} of {all} online: {names}", { online: String(selectPresent(members).length), all: String(members.length), names: joinNames(members) });
}

/**
 * Draws the picture of a buddy or of a chat room.
 *
 * @param buddy The buddy or the room.
 * @param className The class with the size.
 * @returns The picture.
 */
export function createBuddyPortrait(buddy: BuddyView, className: string): HTMLElement {

  // A room has many faces.
  return buddy.isRoom ? createElement("span", { className: `portrait room-portrait ${className}`, attributes: { "aria-hidden": "true" } }, [createDrawing(ROOM_DRAWING, "room-picture")]) : createPortrait(buddy.screenName, buddy.pictureName, className);
}

/**
 * Describes whether a buddy can be reached.
 *
 * @param buddy The buddy.
 * @returns The words.
 */
export function describePresence(buddy: Pick<BuddyView, "presence" | "isBlocked">): string {

  // Blocked buddies always look offline.
  if (buddy.isBlocked) {

    // Say why.
    return translate("Blocked");
  }

  // Each state has its own word.
  switch (buddy.presence) {
    case "online":
      return translate("Online");
    case "away":
      return translate("Away");
    case "offline":
      return translate("Offline");
  }
}

/**
 * Finds the words for the second line.
 *
 * @param buddy The buddy.
 * @returns The words, or an empty text when the picture says everything.
 */
export function describeSecondLine(buddy: BuddyView): string {

  // Strangers wait for an answer.
  if (buddy.isRequest) {

    // They are not on the list yet.
    return translate("Wants to talk to you");
  }

  // A room is what its people are.
  if (buddy.isRoom) {

    // Name them.
    return describeRoom(buddy);
  }

  // Each kind of presence has something else to say.
  switch (buddy.presence) {
    case "online":
      return NO_TEXT;
    case "away":
      return buddy.awayText;
    case "offline":
      return buddy.isBlocked ? translate("Blocked") : buddy.isAwaited ? translate("I tell you when they are online") : buddy.lastSeenAt > NOTHING ? describeLastSeen(buddy.lastSeenAt) : NO_TEXT;
  }
}

/**
 * Explains a buddy in one text.
 *
 * @param buddy The buddy.
 * @returns The lines under the mouse.
 */
function explainBuddy(buddy: BuddyView): string {

  // The random name of a room says nothing.
  if (buddy.isRoom) {

    // The line can be too short for all names.
    return [nameBuddy(buddy), describeRoom(buddy), buddy.note].join("\n").trim();
  }

  // The screen name matters when there is a nickname.
  const lines = [buddy.screenName, describePresence(buddy), translate("Warning level: {level}%", { level: String(buddy.warningLevel) }), buddy.awayText, buddy.note];

  // Leave out missing texts at the end.
  return lines.join("\n").trim();
}

/**
 * Joins facts to one sentence.
 *
 * @param facts The facts. Some can be empty.
 * @returns The sentence.
 */
function joinFacts(facts: readonly string[]): string {

  // Empty facts say nothing.
  return facts.filter((fact) => fact !== NO_TEXT).join(", ");
}

/**
 * Describes a buddy for people who listen to the list.
 *
 * @param buddy The buddy.
 * @returns The most important facts in one sentence.
 */
function listenToBuddy(buddy: BuddyView): string {

  // The colors and the pictures say nothing to them.
  const facts = [nameBuddy(buddy), describePresence(buddy), describeSecondLine(buddy), buddy.unreadCount === NOTHING ? NO_TEXT : translate("{count} new messages", { count: String(buddy.unreadCount) })];

  // Leave out what does not apply.
  return joinFacts(facts);
}

/**
 * Draws the sign for the presence of a buddy.
 *
 * @param buddy The buddy.
 * @returns A list with the sign. It is empty for people who are offline.
 */
function createPresenceSign(buddy: BuddyView): readonly HTMLElement[] {

  // Each kind of presence has its own sign.
  switch (buddy.presence) {
    case "online":
      return [createElement("span", { className: "online-sign" })];
    case "away":
      return [createDrawing(AWAY_DRAWING, "away-sign")];
    case "offline":
      return [];
  }
}

/**
 * Draws the number of new messages.
 *
 * @param unreadCount The number.
 * @returns A list with the sign, or an empty list.
 */
function createUnreadSign(unreadCount: number): readonly HTMLElement[] {

  // Most of the time, nothing is new.
  return unreadCount === NOTHING ? [] : [createElement("span", { className: "unread-sign", text: unreadCount > LARGEST_COUNT ? `${LARGEST_COUNT}+` : String(unreadCount), attributes: { "aria-label": translate("{count} new messages", { count: String(unreadCount) }) } })];
}

/**
 * Draws a buddy.
 *
 * @param buddy The buddy.
 * @param isRoomy Whether there is a second line.
 * @returns The line without any actions.
 */
export function createBuddyLine(buddy: BuddyView, isRoomy: boolean): HTMLElement {

  // The sign sits on the edge of the picture.
  const portrait = createElement("span", { className: "buddy-portrait-place" }, [createBuddyPortrait(buddy, "buddy-portrait"), ...createPresenceSign(buddy)]);

  // Not everybody has a second line.
  const secondLine = isRoomy ? describeSecondLine(buddy) : NO_TEXT;

  // The name can carry small marks.
  const nameElement = createElement("span", { className: "buddy-line-name", text: nameBuddy(buddy) }, [
    ...(buddy.isFavorite ? [createElement("span", { className: "buddy-mark favorite-mark", text: "★", hint: translate("Favorite") })] : []),
    ...(buddy.isMuted ? [createElement("span", { className: "buddy-mark", text: translate("quiet"), hint: translate("Messages arrive without a sound") })] : []),
  ]);

  // The whole line can be selected.
  return createElement(
    "div",
    {
      className: `buddy buddy-${buddy.presence}${buddy.unreadCount > NOTHING ? " has-news" : NO_TEXT}`,
      hint: explainBuddy(buddy),
      attributes: { "aria-label": listenToBuddy(buddy), role: "treeitem", tabindex: "0", draggable: String(!buddy.isRoom), "aria-level": BUDDY_LEVEL, "data-screen-name": buddy.screenName },
    },
    [
      portrait,
      createElement("span", { className: "buddy-words" }, [nameElement, ...(secondLine === NO_TEXT ? [] : [createElement("span", { className: "buddy-second-line", text: secondLine })])]),
      ...createUnreadSign(buddy.unreadCount),
    ],
  );
}
