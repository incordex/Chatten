/**
 * Chat rooms: who sits in them, and how messages change that.
 *
 * A room has no owner and no server. Everybody writes into the own cabinet, and everybody reads the cabinets of all others.
 */

// The state, the cards and the facts of messages.
import type { RoomRecord, RoomSeat, StoredContact, StoredMessage } from "@chatten/account-store";
import { areKeyCardsEqual, decodeKeyCard, encodeKeyCard, type KeyCard } from "@chatten/identity";
import { normalizeScreenName } from "@chatten/irc-client";
import { decodeCardText, encodeCardText, MAXIMUM_ROOM_MEMBER_COUNT, readRoomFacts, type RoomMember } from "@chatten/messages";
import { ABSENT, createPresent, findFirst, type Optional } from "@incordex/primitives";

/** One person. */
const OWN_PLACE = 1;

/** The person at this computer takes one place, but has no seat in the own list. */
const MAXIMUM_SEAT_COUNT = MAXIMUM_ROOM_MEMBER_COUNT - OWN_PLACE;

/** The start of a list, and the first page of a lane. */
const FIRST_POSITION = 0;

/**
 * Describes somebody for a message.
 *
 * @param screenName The screen name.
 * @param card The key card.
 * @returns The member.
 */
export function createMember(screenName: string, card: KeyCard): RoomMember {

  // Messages carry cards as text.
  return { screenName, cardText: encodeCardText(encodeKeyCard(card)) };
}

/**
 * Describes everybody who sits in a room.
 *
 * @param seats The seats.
 * @returns The members, without people who have left.
 */
export function listMembers(seats: readonly RoomSeat[]): readonly RoomMember[] {

  // People who have left do not come back by themselves.
  return seats.flatMap((seat) => (seat.hasLeft ? [] : [createMember(seat.screenName, seat.card)]));
}

/**
 * Creates the seats of members.
 *
 * @param members The members.
 * @returns Seats whose pages are not read yet.
 */
export function createSeats(members: readonly RoomMember[]): readonly RoomSeat[] {

  // Read the card of everybody. Its form was checked before.
  return members.map((member) => ({ screenName: member.screenName, card: decodeKeyCard(decodeCardText(member.cardText)), hasLeft: false, pageCount: FIRST_POSITION }));
}

/**
 * Finds the seat of somebody.
 *
 * @param seats The seats.
 * @param screenName The screen name in any spelling.
 * @returns The seat, or an absent value.
 */
export function findSeat(seats: readonly RoomSeat[], screenName: string): Optional<RoomSeat> {

  // Capital letters make no difference.
  return findFirst(seats, (seat) => normalizeScreenName(seat.screenName) === normalizeScreenName(screenName));
}

/**
 * Tells whether a new seat would take the name or the key of somebody.
 *
 * @param seats The seats.
 * @param newSeat The new seat.
 * @returns True when somebody sits there already.
 */
function isSeatTaken(seats: readonly RoomSeat[], newSeat: RoomSeat): boolean {

  // Nobody can replace the key of a member, not even another member.
  return seats.some((seat) => normalizeScreenName(seat.screenName) === normalizeScreenName(newSeat.screenName) || seat.card.agreementKey === newSeat.card.agreementKey);
}

/**
 * Adds seats that a room does not have yet.
 *
 * @param seats The seats.
 * @param newSeats The new ones.
 * @returns All seats, up to the limit.
 */
export function addSeats(seats: readonly RoomSeat[], newSeats: readonly RoomSeat[]): readonly RoomSeat[] {

  // Everybody who sits already keeps the seat. The new ones are compared with each other too.
  return newSeats.reduce((allSeats, newSeat) => (isSeatTaken(allSeats, newSeat) ? allSeats : [...allSeats, newSeat]), seats).slice(FIRST_POSITION, MAXIMUM_SEAT_COUNT);
}

/**
 * Leaves out the seat of the person at this computer.
 *
 * @param seats The seats.
 * @param ownCard The own card.
 * @returns Everybody else.
 */
export function leaveOutOwnSeat(seats: readonly RoomSeat[], ownCard: KeyCard): readonly RoomSeat[] {

  // The key decides, because a name can be written in another way.
  return seats.filter((seat) => seat.card.agreementKey !== ownCard.agreementKey);
}

/**
 * Changes the seat of one person.
 *
 * @param room The room.
 * @param screenName The person.
 * @param change The changed parts.
 * @returns The changed room.
 */
export function changeSeat(room: RoomRecord, screenName: string, change: Partial<RoomSeat>): RoomRecord {

  // All others keep theirs.
  return { ...room, seats: room.seats.map((seat) => (normalizeScreenName(seat.screenName) === normalizeScreenName(screenName) ? { ...seat, ...change } : seat)) };
}

/**
 * Changes the room of a contact.
 *
 * @param contact The contact.
 * @param change Changes the room.
 * @returns The changed contact. A buddy stays the same.
 */
export function changeRoom(contact: StoredContact, change: (room: RoomRecord) => RoomRecord): StoredContact {

  // Most contacts are no rooms.
  return contact.room.isPresent ? { ...contact, room: createPresent(change(contact.room.value)) } : contact;
}

/**
 * Notes that somebody has left a room or has come back.
 *
 * @param room The room.
 * @param storedMessage The message that says so.
 * @param hasLeft Whether the writer has left.
 * @returns The changed room.
 */
function noteLeaving(room: RoomRecord, storedMessage: StoredMessage, hasLeft: boolean): RoomRecord {

  // Everybody can speak only for themselves.
  return storedMessage.isOwn ? { ...room, hasLeft } : changeSeat(room, storedMessage.writerName, { hasLeft });
}

/**
 * Applies one message to a room.
 *
 * @param room The room.
 * @param storedMessage The message.
 * @param ownCard The own card.
 * @returns The room after the message.
 */
function applyRoomMessage(room: RoomRecord, storedMessage: StoredMessage, ownCard: KeyCard): RoomRecord {

  // Most messages are words.
  const facts = readRoomFacts(storedMessage.message);

  // Words change nothing.
  if (!facts.isPresent) {

    // Keep the room.
    return room;
  }

  // Each incident has its own consequence.
  switch (facts.value.incident) {
    case "opened":
    case "invited":
      return { ...room, seats: addSeats(room.seats, leaveOutOwnSeat(createSeats(facts.value.members), ownCard)) };
    case "joined":
      return noteLeaving(room, storedMessage, false);
    case "left":
      return noteLeaving(room, storedMessage, true);
  }
}

/**
 * Applies messages to a room.
 *
 * @param room The room.
 * @param storedMessages The messages in order.
 * @param ownCard The own card.
 * @returns The room after all messages.
 */
export function applyRoomMessages(room: RoomRecord, storedMessages: readonly StoredMessage[], ownCard: KeyCard): RoomRecord {

  // Each message continues where the last one ended.
  return storedMessages.reduce((changedRoom, storedMessage) => applyRoomMessage(changedRoom, storedMessage, ownCard), room);
}

/**
 * Tells whether messages change a room.
 *
 * @param storedMessages The messages.
 * @returns True when one of them does.
 */
export function containRoomFacts(storedMessages: readonly StoredMessage[]): boolean {

  // Words and photos do not.
  return storedMessages.some((storedMessage) => storedMessage.message.kind === "room");
}

/**
 * Finds the name of a chat for people to read.
 *
 * @param contact The buddy or the room.
 * @returns The nickname, the title of the room, or the screen name.
 */
export function nameContact(contact: StoredContact): string {

  // The random name of a room is not for people.
  const givenName = contact.room.isPresent ? contact.room.value.title : contact.screenName;

  // The person can give another name to everything.
  return contact.nickname === "" ? givenName : contact.nickname;
}

/**
 * Selects the rooms among the contacts.
 *
 * @param contacts The contacts.
 * @returns The rooms, also those that the person has left.
 */
export function selectRooms(contacts: readonly StoredContact[]): readonly StoredContact[] {

  // Everybody else is a person.
  return contacts.filter((contact) => contact.room.isPresent);
}

/**
 * Lists everybody who sits in the rooms where the person sits too.
 *
 * @param contacts The contacts.
 * @returns The seats. Somebody in two rooms has two of them.
 */
export function listNeighbours(contacts: readonly StoredContact[]): readonly RoomSeat[] {

  // Whoever has left is no neighbour any more.
  return contacts.flatMap((contact) => (contact.room.isPresent && !contact.room.value.hasLeft ? contact.room.value.seats : []));
}

/**
 * Finds the seat with a certain key.
 *
 * @param contact The room.
 * @param card The key card.
 * @returns The seat, or an absent value for somebody who was never invited.
 */
export function findSeatByCard(contact: StoredContact, card: KeyCard): Optional<RoomSeat> {

  // A name alone proves nothing.
  return contact.room.isPresent ? findFirst(contact.room.value.seats, (seat) => areKeyCardsEqual(seat.card, card)) : ABSENT;
}

/**
 * Combines a room of this computer with the same room from the diary.
 *
 * @param knownRoom The room on this computer, or an absent value.
 * @param diaryRoom The room from the diary, or an absent value.
 * @returns The room. What was read already stays read.
 */
export function mergeRooms(knownRoom: Optional<RoomRecord>, diaryRoom: Optional<RoomRecord>): Optional<RoomRecord> {

  // Only one of them may exist.
  return knownRoom.isPresent && diaryRoom.isPresent ? createPresent({ ...diaryRoom.value, seats: addSeats(knownRoom.value.seats, diaryRoom.value.seats) }) : knownRoom.isPresent ? knownRoom : diaryRoom;
}

/**
 * Forgets how much of a room was read, because another computer has to read everything again.
 *
 * @param room The room, or an absent value.
 * @returns The room for the diary.
 */
export function forgetReading(room: Optional<RoomRecord>): Optional<RoomRecord> {

  // Everybody starts at the first page.
  return room.isPresent ? createPresent({ ...room.value, seats: room.value.seats.map((seat) => ({ ...seat, pageCount: FIRST_POSITION })) }) : ABSENT;
}
