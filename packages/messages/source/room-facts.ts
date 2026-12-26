/**
 * What messages say about chat rooms: invitations, and what happens inside of a room.
 *
 * The facts come from other people, so every one of them is checked before anybody uses it.
 */

// Names and optional values.
import { isScreenName } from "@chatten/foundation";
import { base64 } from "@scure/base";
import { ABSENT, convertBytesToHexadecimal, createPresent, type Optional } from "@incordex/primitives";
import type { ChatMessage } from "./chat-message.ts";
import { readDetails, summarizeMessage } from "./file-facts.ts";

/** The most people in one room, including the person who opened it. Everybody has to look into the cabinets of all others. */
export const MAXIMUM_ROOM_MEMBER_COUNT = 12;

/** The longest title of a room. */
export const MAXIMUM_ROOM_TITLE_LENGTH = 60;

/** The number of random bytes in the secret of a room. */
const SECRET_BYTE_LENGTH = 32;

/** A secret has exactly this form. */
const SECRET_PATTERN = /^[0-9a-f]{64}$/u;

/** A key card has three keys of 32 bytes, which need exactly so many letters. */
const CARD_PATTERN = /^[A-Za-z0-9+/]{128}$/u;

/** Signs that would break a line or turn the direction of a text. */
const UNSAFE_TITLE_SIGNS = /[\p{C}\p{Zl}\p{Zp}]/gu;

/** The start of a text. */
const FIRST_POSITION = 0;

/** The number of elements in an empty list. */
const NOTHING = 0;

/** The title of a room without a usable title. */
const STANDARD_TITLE = "Chat Room";

/** What can happen in a room. */
export type RoomIncident = "opened" | "invited" | "joined" | "left";

/** Every incident that this version knows. */
const KNOWN_INCIDENTS: ReadonlySet<string> = new Set<RoomIncident>(["opened", "invited", "joined", "left"]);

/** Somebody in a room. */
export interface RoomMember {

  /** The screen name. */
  readonly screenName: string;

  /** The key card in the base64 alphabet, because every line on IRC takes time. */
  readonly cardText: string;
}

/** What an invitation says. Whoever has it can read the room. */
export interface InvitationFacts {

  /** The title. */
  readonly title: string;

  /** The secret from which the keys of the room grow, as hexadecimal digits. */
  readonly secret: string;

  /** Everybody in the room. */
  readonly members: readonly RoomMember[];
}

/** What a message inside of a room says about the room itself. */
export interface RoomFacts {

  /** What has happened. */
  readonly incident: RoomIncident;

  /** The people who are new. The list is empty when somebody joined or left. */
  readonly members: readonly RoomMember[];
}

/**
 * Writes a key card as text.
 *
 * @param cardBytes The bytes of the card.
 * @returns The text, which is a third shorter than hexadecimal digits.
 */
export function encodeCardText(cardBytes: Uint8Array): string {

  // The length needs no filling at the end.
  return base64.encode(cardBytes);
}

/**
 * Reads a key card from a text.
 *
 * @param cardText The text. Its form was checked before.
 * @returns The bytes of the card.
 */
export function decodeCardText(cardText: string): Uint8Array {

  // Every text with the right letters and the right length can be read.
  return base64.decode(cardText);
}

/**
 * Makes the title of a room safe.
 *
 * @param title The title from somebody.
 * @returns A short title in one line.
 */
export function cleanRoomTitle(title: string): string {

  // Nobody needs special signs in a title.
  const cleanTitle = title.replaceAll(UNSAFE_TITLE_SIGNS, " ").trim().slice(FIRST_POSITION, MAXIMUM_ROOM_TITLE_LENGTH);

  // Every room has a title.
  return cleanTitle === "" ? STANDARD_TITLE : cleanTitle;
}

/**
 * Creates the secret of a new room.
 *
 * @returns Random hexadecimal digits.
 */
export function createRoomSecret(): string {

  // The system has the best random numbers.
  return convertBytesToHexadecimal(crypto.getRandomValues(new Uint8Array(SECRET_BYTE_LENGTH)));
}

/**
 * Reads one member.
 *
 * @param value Something from another person.
 * @returns The member in a list, or an empty list when it makes no sense.
 */
function readMember(value: unknown): readonly RoomMember[] {

  // Anything can stand in the list.
  const { screenName, cardText } = { ...(value as Readonly<Record<string, unknown>>) };

  // The name goes to the server later, so it must not contain a command.
  return typeof screenName === "string" && isScreenName(screenName) && typeof cardText === "string" && CARD_PATTERN.test(cardText) ? [{ screenName, cardText }] : [];
}

/**
 * Reads all members.
 *
 * @param values The list from another person.
 * @returns The members that make sense.
 */
function readMembers(values: readonly unknown[]): readonly RoomMember[] {

  // Everybody is checked alone.
  return values.flatMap(readMember);
}

/**
 * Reads the members from details.
 *
 * @param value Something from another person.
 * @returns The members. The list is empty when there is no list.
 */
function readMemberList(value: unknown): readonly RoomMember[] {

  // A gigantic list would keep the program busy.
  return Array.isArray(value) && value.length <= MAXIMUM_ROOM_MEMBER_COUNT ? readMembers(value) : [];
}

/**
 * Writes an invitation.
 *
 * @param facts The room.
 * @returns The details for the message.
 */
export function encodeInvitation(facts: InvitationFacts): string {

  // Later versions can add facts, because unknown ones are ignored.
  return JSON.stringify(facts);
}

/**
 * Reads an invitation.
 *
 * @param message The message.
 * @returns The room, or an absent value when the message is something else or makes no sense.
 */
export function readInvitation(message: Pick<ChatMessage, "kind" | "details">): Optional<InvitationFacts> {

  // Take the facts apart.
  const { title, secret, members } = readDetails(message.details);

  // Find everybody who makes sense.
  const goodMembers = readMemberList(members);

  // Without a secret and people, there is no room.
  return message.kind === "invitation" && typeof title === "string" && typeof secret === "string" && SECRET_PATTERN.test(secret) && goodMembers.length > NOTHING
    ? createPresent({ title: cleanRoomTitle(title), secret, members: goodMembers })
    : ABSENT;
}

/**
 * Writes what has happened in a room.
 *
 * @param facts What has happened.
 * @returns The details for the message.
 */
export function encodeRoomFacts(facts: RoomFacts): string {

  // Later versions can add facts, because unknown ones are ignored.
  return JSON.stringify(facts);
}

/**
 * Tells whether this version knows an incident.
 *
 * @param value Something from another person.
 * @returns True for the known ones.
 */
function isRoomIncident(value: unknown): value is RoomIncident {

  // Newer versions can have more.
  return typeof value === "string" && KNOWN_INCIDENTS.has(value);
}

/**
 * Reads what has happened in a room.
 *
 * @param message The message.
 * @returns What has happened, or an absent value when the message is something else or makes no sense.
 */
export function readRoomFacts(message: Pick<ChatMessage, "kind" | "details">): Optional<RoomFacts> {

  // Take the facts apart.
  const { incident, members } = readDetails(message.details);

  // Only known incidents have a consequence.
  return message.kind === "room" && isRoomIncident(incident) ? createPresent({ incident, members: readMemberList(members) }) : ABSENT;
}

/**
 * Lists the names of members.
 *
 * @param members The members.
 * @returns The names in order.
 */
export function listMemberNames(members: readonly RoomMember[]): readonly string[] {

  // The keys are not for people.
  return members.map((member) => member.screenName);
}

/**
 * Describes any message in one line, for quotes and saved chats.
 *
 * @param message The message.
 * @returns The words, the name of the file, or what has happened.
 */
export function describeMessage(message: ChatMessage): string {

  // Look for an invitation.
  const invitation = readInvitation(message);

  // Look for an incident.
  const roomFacts = readRoomFacts(message);

  // Name the room.
  if (invitation.isPresent) {

    // The secret does not belong into a saved chat.
    return `[${invitation.value.title}]`;
  }

  // Name what has happened together with the new people.
  return roomFacts.isPresent ? [`[${roomFacts.value.incident}]`, listMemberNames(roomFacts.value.members).join(", ")].join(" ").trim() : summarizeMessage(message);
}
