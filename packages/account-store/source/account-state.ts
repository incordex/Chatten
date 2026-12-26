/**
 * The state of one screen name.
 */

// The state holds cards and messages.
import type { KeyCard } from "@chatten/identity";
import { type ChatMessage, NO_PICTURE, ORDINARY_PARTS } from "@chatten/messages";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";

/** Nobody else wrote a message. */
export const NO_WRITER = "";

/** What messages of older versions do not have. They knew only chats of two. */
const EARLIER_MESSAGE_PARTS: Partial<StoredMessage> = { writerName: NO_WRITER };

/** The first position of a lane. */
const FIRST_PAGE = 0;

/** The time of something that has not happened yet. */
export const NEVER = 0;

/** The height that stands for "not on Incordex yet". */
export const NO_BLOCK = 0;

/** The group of people who are not on the buddy list. */
export const NO_GROUP = "";

/** The groups of a new person, which are the same as in the original messenger. */
export const STANDARD_GROUP_NAMES: readonly string[] = ["Buddies", "Family", "Co-Workers"];

/** A message together with its place. */
export interface StoredMessage {

  /** The message. */
  readonly message: ChatMessage;

  /** Whether the person at this computer wrote it. */
  readonly isOwn: boolean;

  /** The block with the message, or zero. */
  readonly blockHeight: number;

  /** Who wrote it in a chat room. The text is empty for own messages and in chats of two. */
  readonly writerName: string;
}

/** Everybody else in a chat room has a seat. */
export interface RoomSeat {

  /** The screen name. */
  readonly screenName: string;

  /** The key card, which leads to the cabinet with the messages. */
  readonly card: KeyCard;

  /** Whether the person has left the room. */
  readonly hasLeft: boolean;

  /** How many pages of the person are read from Incordex. */
  readonly pageCount: number;
}

/** What makes a chat a chat room. */
export interface RoomRecord {

  /** The title. */
  readonly title: string;

  /** The secret from which the keys of the room grow, as hexadecimal digits. */
  readonly secret: string;

  /** Whether the person at this computer has left the room. */
  readonly hasLeft: boolean;

  /** Everybody else. */
  readonly seats: readonly RoomSeat[];
}

/** Somebody the person knows, or a chat room. */
export interface StoredContact {

  /** The screen name as it was typed. */
  readonly screenName: string;

  /** The group, or an empty text for somebody who is not on the buddy list. */
  readonly groupName: string;

  /** The room, when this is a chat room. All other parts of the contact mean the same as for a buddy. */
  readonly room: Optional<RoomRecord>;

  /** Whether messages are dropped. */
  readonly isBlocked: boolean;

  /** The trusted key card. */
  readonly card: Optional<KeyCard>;

  /** The second secret with the owner of the trusted card, as hexadecimal digits. It is absent until both were online together. */
  readonly pairSecret: Optional<string>;

  /** A different key card that the buddy showed later. */
  readonly offeredCard: Optional<KeyCard>;

  /** The messages in order. */
  readonly messages: readonly StoredMessage[];

  /** A message to the buddy that is not finished yet. */
  readonly draft: string;

  /** The messages of the buddy that the person has not seen yet. */
  readonly unreadIdentifiers: readonly string[];

  /** The newest message of the buddy that the person has read and told the buddy about, or an empty text. */
  readonly reportedIdentifier: string;

  /** The newest own message that has reached the buddy, or an empty text. */
  readonly deliveredIdentifier: string;

  /** The newest own message that the buddy has read and told about, or an empty text. */
  readonly readIdentifier: string;

  /** What the person calls the buddy, or an empty text. The buddy never learns it. */
  readonly nickname: string;

  /** What the person wants to remember about the buddy, or an empty text. */
  readonly note: string;

  /** Whether the buddy stands at the top of the list. */
  readonly isFavorite: boolean;

  /** Whether messages of the buddy arrive without a sound, a window and a notification. */
  readonly isMuted: boolean;

  /** Whether the person wants to know when the buddy comes online the next time. */
  readonly isAwaited: boolean;

  /** Whether the person wants to talk to the buddy. It is false only for strangers who wrote first. */
  readonly isAccepted: boolean;

  /** When the buddy was online most recently, in milliseconds since 1970, or zero. */
  readonly lastSeenAt: number;

  /** The picture that the buddy showed most recently, or an empty text. */
  readonly picture: string;

  /** How many own pages of this chat are read from Incordex. */
  readonly ownPageCount: number;

  /** How many pages of the buddy are read from Incordex. */
  readonly buddyPageCount: number;
}

/** A file on its way to Incordex. Its bytes lie sealed in a file of their own. */
export interface WaitingFile {

  /** The identifier of the message with the file. */
  readonly identifier: string;

  /** The secret of the file, as hexadecimal digits. */
  readonly secret: string;

  /** The number of parts. */
  readonly partCount: number;

  /** The number of parts that lie in the cabinet. */
  readonly keptPartCount: number;
}

/** The state of one screen name. */
export interface AccountState {

  /** The first mined block of the chain that everything below was read from. The text is empty before the first contact. */
  readonly chainIdentifier: string;

  /** The own files that are not completely on Incordex yet, the oldest first. */
  readonly waitingFiles: readonly WaitingFile[];

  /** Everybody the person knows. */
  readonly contacts: readonly StoredContact[];

  /** What buddies can read about the person. */
  readonly profileText: string;

  /** The groups in the order of the person. */
  readonly groupNames: readonly string[];

  /** The away messages that the person has written. */
  readonly awayMessages: readonly string[];

  /** How many pages of the diary are read from Incordex. */
  readonly diaryPageCount: number;

  /** Whether the buddy list has changes that are not on Incordex yet. */
  readonly isDiaryOutdated: boolean;

  /** Whether the person has shown that the recovery words are written down. Accounts from older versions count as confirmed. */
  readonly areWordsConfirmed: boolean;

  /** The own picture, or an empty text. */
  readonly picture: string;

  /** How many pages with own pictures are read from Incordex. */
  readonly picturePageCount: number;

  /** Whether the own picture is not on Incordex yet. */
  readonly isPictureOutdated: boolean;
}

/** The state of a new person. */
export const EMPTY_ACCOUNT_STATE: AccountState = {
  chainIdentifier: "",
  waitingFiles: [],
  contacts: [],
  profileText: "",
  groupNames: STANDARD_GROUP_NAMES,
  awayMessages: [],
  diaryPageCount: FIRST_PAGE,
  isDiaryOutdated: false,
  picture: NO_PICTURE,
  picturePageCount: FIRST_PAGE,
  isPictureOutdated: false,
  areWordsConfirmed: true,
};

/**
 * Creates a contact about whom nothing is known yet.
 *
 * @param screenName The screen name.
 * @param groupName The group, or an empty text.
 * @returns The contact.
 */
export function createContact(screenName: string, groupName: string): StoredContact {

  // The lanes start at their first page.
  return {
    screenName,
    groupName,
    room: ABSENT,
    isBlocked: false,
    card: ABSENT,
    pairSecret: ABSENT,
    offeredCard: ABSENT,
    messages: [],
    draft: "",
    unreadIdentifiers: [],
    reportedIdentifier: "",
    deliveredIdentifier: "",
    readIdentifier: "",
    nickname: "",
    note: "",
    isFavorite: false,
    isMuted: false,
    isAwaited: false,
    isAccepted: true,
    lastSeenAt: NEVER,
    picture: NO_PICTURE,
    ownPageCount: FIRST_PAGE,
    buddyPageCount: FIRST_PAGE,
  };
}

/**
 * Adds what messages of older versions do not have.
 *
 * @param messages The messages from a file.
 * @returns The complete messages.
 */
function completeMessages(messages: readonly StoredMessage[]): readonly StoredMessage[] {

  // Older versions knew only ordinary messages in chats of two.
  return messages.map((storedMessage) => ({ ...EARLIER_MESSAGE_PARTS, ...storedMessage, message: { ...ORDINARY_PARTS, ...storedMessage.message } }));
}

/**
 * Tells whether a key card has all of its keys. Cards of older versions have only three.
 *
 * @param card The card.
 * @returns True for a card of today.
 */
function isCompleteCard(card: Partial<KeyCard>): boolean {

  // The fourth key came later.
  return "latticeKeyHash" in card;
}

/**
 * Drops a key card of an older version. Its owner has another card now, which is trusted like the first one.
 *
 * @param card The card, or an absent value.
 * @returns The card of today, or an absent value.
 */
export function dropEarlierCard(card: Optional<KeyCard>): Optional<KeyCard> {

  // Most cards stay.
  return card.isPresent && isCompleteCard(card.value) ? card : ABSENT;
}

/**
 * Drops everybody with a key card of an older version from a room. They come back with the next invitation.
 *
 * @param room The room, or an absent value.
 * @returns The room with the seats of today.
 */
export function dropEarlierSeats(room: Optional<RoomRecord>): Optional<RoomRecord> {

  // A chat of two has no seats.
  return room.isPresent ? createPresent({ ...room.value, seats: room.value.seats.filter((seat) => isCompleteCard(seat.card)) }) : ABSENT;
}

/**
 * Adds what a contact of an older version does not have.
 *
 * @param contact The contact from a file.
 * @returns The complete contact.
 */
function completeContact(contact: StoredContact): StoredContact {

  // What the file says is more important.
  const knownContact: StoredContact = { ...createContact(contact.screenName, contact.groupName), ...contact, messages: completeMessages(contact.messages) };

  // Only key cards of today are of use.
  return { ...knownContact, card: dropEarlierCard(knownContact.card), offeredCard: dropEarlierCard(knownContact.offeredCard), room: dropEarlierSeats(knownContact.room) };
}

/**
 * Fills in what an older version of Chatten did not write yet.
 *
 * @param state The state from the file.
 * @returns The complete state.
 */
export function completeAccountState(state: AccountState): AccountState {

  // Everything that is missing starts as for a new person.
  return { ...EMPTY_ACCOUNT_STATE, ...state, contacts: state.contacts.map(completeContact) };
}
