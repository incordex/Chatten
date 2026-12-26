/**
 * Tests what messages say about chat rooms.
 */

// The test runner and the facts.
import { expect, test } from "bun:test";
import { cleanRoomTitle, createRoomSecret, encodeCardText, encodeInvitation, encodeRoomFacts, MAXIMUM_DETAILS_LENGTH, MAXIMUM_ROOM_MEMBER_COUNT, MAXIMUM_ROOM_TITLE_LENGTH, readInvitation, readRoomFacts, type RoomMember } from "@chatten/messages";
import { createNumberRange } from "@incordex/primitives";

/** The number of bytes in a key card. */
const CARD_BYTE_LENGTH = 128;

/** The longest screen name has sixteen characters. */
const LONGEST_NAME = "Abcdefghijklmnop";

/** A key card that belongs to nobody. */
const CARD_TEXT = encodeCardText(new Uint8Array(CARD_BYTE_LENGTH));

/** Somebody in a room. */
const MEMBER: RoomMember = { screenName: LONGEST_NAME, cardText: CARD_TEXT };

/**
 * Fills a room.
 *
 * @param memberCount The number of people.
 * @returns The same member several times, which is enough to measure the length.
 */
function fillRoom(memberCount: number): readonly RoomMember[] {

  // Everybody has the longest name.
  return createNumberRange(memberCount).map(() => MEMBER);
}

// The details of a message have a limit.
test("the largest invitation fits into one message", () => {

  // Nothing can be longer than this.
  const details = encodeInvitation({ title: "ä".repeat(MAXIMUM_ROOM_TITLE_LENGTH), secret: createRoomSecret(), members: fillRoom(MAXIMUM_ROOM_MEMBER_COUNT) });

  // Other computers refuse longer details.
  expect(details.length).toBeLessThan(MAXIMUM_DETAILS_LENGTH);

  // Everybody arrives.
  expect(readInvitation({ kind: "invitation", details })).toMatchObject({ isPresent: true, value: { members: { length: MAXIMUM_ROOM_MEMBER_COUNT } } });
});

// Names go to the server later.
test("people who make no sense are left out", () => {

  // A name with a line break would be a command.
  const details = encodeRoomFacts({ incident: "invited", members: [{ screenName: "Mila\r\nQUIT", cardText: CARD_TEXT }, { screenName: "Emil", cardText: "short" }, MEMBER] });

  // Only one of them is left.
  expect(readRoomFacts({ kind: "room", details })).toEqual({ isPresent: true, value: { incident: "invited", members: [MEMBER] } });
});

// Anybody can send anything.
test("invitations that make no sense are refused", () => {

  // A secret has a fixed length.
  expect(readInvitation({ kind: "invitation", details: JSON.stringify({ title: "Room", secret: "abc", members: [MEMBER] }) }).isPresent).toBe(false);

  // An empty room does not exist.
  expect(readInvitation({ kind: "invitation", details: encodeInvitation({ title: "Room", secret: createRoomSecret(), members: [] }) }).isPresent).toBe(false);

  // Words are no invitation.
  expect(readInvitation({ kind: "text", details: encodeInvitation({ title: "Room", secret: createRoomSecret(), members: [MEMBER] }) }).isPresent).toBe(false);

  // A later version can know more incidents.
  expect(readRoomFacts({ kind: "room", details: '{"incident":"painted"}' }).isPresent).toBe(false);
});

// Titles stand in one line of the buddy list.
test("titles become safe", () => {

  // Line breaks are gone.
  expect(cleanRoomTitle("  Movie\nNight ")).toBe("Movie Night");

  // Every room has a title.
  expect(cleanRoomTitle(" \u202e ")).toBe("Chat Room");
});
