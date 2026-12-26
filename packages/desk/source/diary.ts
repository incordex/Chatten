/**
 * The diary: the buddy list, sealed so that only its owner can read it, and kept on Incordex like the chats.
 *
 * With it, the recovery words alone bring back all buddies and all chats on a new computer.
 */

// The diary is a part of the state of the account.
import { isDeepStrictEqual } from "node:util";
import { type AccountState, createContact, dropEarlierCard, dropEarlierSeats, STANDARD_GROUP_NAMES, type StoredContact, type RoomRecord } from "@chatten/account-store";
import { areKeyCardsEqual, type KeyCard } from "@chatten/identity";
import { normalizeScreenName } from "@chatten/irc-client";
import { ABSENT, convertTextToBytes, createPresent, findFirst, type Optional } from "@incordex/primitives";
import { forgetReading, mergeRooms } from "./rooms.ts";

/** The version of the format. Pages are permanent, so later versions must still understand this one. */
const DIARY_VERSION = 1;

/** What the diary remembers about a contact. */
interface DiaryContact {

  /** The screen name. */
  readonly screenName: string;

  /** The group, or an empty text. */
  readonly groupName: string;

  /** Whether messages are dropped. */
  readonly isBlocked: boolean;

  /** The trusted key card. */
  readonly card: Optional<KeyCard>;

  /** The second secret with the owner of the card. */
  readonly pairSecret: Optional<string>;

  /** What the person calls the buddy. */
  readonly nickname: string;

  /** What the person wants to remember. */
  readonly note: string;

  /** Whether the buddy stands at the top of the list. */
  readonly isFavorite: boolean;

  /** Whether messages arrive quietly. */
  readonly isMuted: boolean;

  /** Whether the person wants to talk to the buddy. */
  readonly isAccepted: boolean;

  /** The room, when this is a chat room. */
  readonly room: Optional<RoomRecord>;
}

/** The content of one page of the diary. */
export interface DiaryContent {

  /** The version of the format. */
  readonly version: number;

  /** What buddies can read about the person. */
  readonly profileText: string;

  /** Everybody the person knows. */
  readonly contacts: readonly DiaryContact[];

  /** The groups in the order of the person. */
  readonly groupNames: readonly string[];

  /** The away messages that the person has written. */
  readonly awayMessages: readonly string[];
}

/** What a contact has on pages that are older than these facts. */
const EARLIER_CONTACT_PARTS = { nickname: "", note: "", isFavorite: false, isMuted: false, isAccepted: true, room: ABSENT, pairSecret: ABSENT };

/** What a page has when it is older than these facts. */
const EARLIER_PAGE_PARTS = { groupNames: STANDARD_GROUP_NAMES, awayMessages: [] };

/**
 * Takes the lasting facts out of contacts.
 *
 * @param contacts The contacts.
 * @returns The facts for the diary.
 */
function createDiaryContacts(contacts: readonly StoredContact[]): readonly DiaryContact[] {

  // The messages have pages of their own.
  return contacts.map(({ screenName, groupName, isBlocked, card, pairSecret, nickname, note, isFavorite, isMuted, isAccepted, room }) => ({
    screenName,
    groupName,
    isBlocked,
    card,
    pairSecret,
    nickname,
    note,
    isFavorite,
    isMuted,
    isAccepted,
    room: forgetReading(room),
  }));
}

/**
 * Creates the content of the next page.
 *
 * @param state The state of the account.
 * @returns The content.
 */
export function createDiaryContent(state: AccountState): DiaryContent {

  // Each page is complete, so only the newest one matters.
  return { version: DIARY_VERSION, profileText: state.profileText, contacts: createDiaryContacts(state.contacts), groupNames: state.groupNames, awayMessages: state.awayMessages };
}

/**
 * Writes a page.
 *
 * @param content The content.
 * @returns The readable bytes, which still have to be sealed.
 */
export function encodeDiary(content: DiaryContent): Uint8Array {

  // Only this program reads the page again.
  return convertTextToBytes(JSON.stringify(content));
}

/**
 * Fills in what older pages do not know about contacts.
 *
 * @param contacts The contacts of a page.
 * @returns The complete contacts.
 */
function completeDiaryContacts(contacts: readonly DiaryContact[]): readonly DiaryContact[] {

  // What the page says is more important, but only key cards of today are of use.
  return contacts.map((contact) => ({ ...EARLIER_CONTACT_PARTS, ...contact, card: dropEarlierCard(contact.card), room: dropEarlierSeats(contact.room ?? ABSENT) }));
}

/**
 * Reads a page.
 *
 * @param bytes The readable bytes.
 * @returns The content.
 */
export function decodeDiary(bytes: Uint8Array): DiaryContent {

  // Only the owner can seal such a page, so the cast is safe.
  const content = JSON.parse(new TextDecoder().decode(bytes)) as DiaryContent;

  // Pages are permanent, and older ones know less.
  return { ...EARLIER_PAGE_PARTS, ...content, contacts: completeDiaryContacts(content.contacts) };
}

/**
 * Finds what the diary says about a contact.
 *
 * @param content The page.
 * @param screenName The screen name.
 * @returns The facts, or an absent value.
 */
function findDiaryContact(content: DiaryContent, screenName: string): Optional<DiaryContact> {

  // Capital letters make no difference.
  return findFirst(content.contacts, (contact) => normalizeScreenName(contact.screenName) === normalizeScreenName(screenName));
}

/**
 * Finds a contact of this computer.
 *
 * @param contacts The contacts.
 * @param screenName The screen name.
 * @returns The contact, or an absent value.
 */
function findStoredContact(contacts: readonly StoredContact[], screenName: string): Optional<StoredContact> {

  // Capital letters make no difference.
  return findFirst(contacts, (contact) => normalizeScreenName(contact.screenName) === normalizeScreenName(screenName));
}

/**
 * Chooses the second secret of a contact.
 *
 * @param contact The contact of this computer.
 * @param diaryContact The facts from the page.
 * @returns The secret that belongs to the card of the contact, or an absent value.
 */
function choosePairSecret(contact: StoredContact, diaryContact: DiaryContact): Optional<string> {

  // The secret is useless with any other card.
  const isSameCard = !contact.card.isPresent || (diaryContact.card.isPresent && areKeyCardsEqual(contact.card.value, diaryContact.card.value));

  // A secret of this computer stays.
  return contact.pairSecret.isPresent || !isSameCard ? contact.pairSecret : diaryContact.pairSecret;
}

/**
 * Combines one known contact with the page.
 *
 * @param contact The contact.
 * @param diaryContact The facts from the page.
 * @returns The contact with the facts. A key card of this computer is never replaced.
 */
function updateContact(contact: StoredContact, diaryContact: Optional<DiaryContact>): StoredContact {

  // The page may not know the contact.
  return diaryContact.isPresent
    ? {
        ...contact,
        groupName: diaryContact.value.groupName,
        isBlocked: diaryContact.value.isBlocked,
        nickname: diaryContact.value.nickname,
        note: diaryContact.value.note,
        isFavorite: diaryContact.value.isFavorite,
        isMuted: diaryContact.value.isMuted,
        isAccepted: diaryContact.value.isAccepted,
        room: mergeRooms(contact.room, diaryContact.value.room),
        card: contact.card.isPresent ? contact.card : diaryContact.value.card,
        pairSecret: choosePairSecret(contact, diaryContact.value),
      }
    : contact;
}

/**
 * Combines all known contacts with the page.
 *
 * @param contacts The contacts.
 * @param content The page.
 * @returns The contacts with the facts of the page.
 */
function updateKnownContacts(contacts: readonly StoredContact[], content: DiaryContent): readonly StoredContact[] {

  // Each contact is looked up in the page.
  return contacts.map((contact) => updateContact(contact, findDiaryContact(content, contact.screenName)));
}

/**
 * Lists the contacts of the page that this computer does not know.
 *
 * @param contacts The contacts of this computer.
 * @param content The page.
 * @returns The missing contacts.
 */
function createMissingContacts(contacts: readonly StoredContact[], content: DiaryContent): readonly StoredContact[] {

  // Their messages come from Incordex as well.
  return content.contacts.flatMap((diaryContact) =>
    findStoredContact(contacts, diaryContact.screenName).isPresent
      ? []
      : [updateContact(createContact(diaryContact.screenName, diaryContact.groupName), createPresent(diaryContact))],
  );
}

/**
 * Combines the state of this computer with a page.
 *
 * @param state The state.
 * @param content The page.
 * @returns The combined state.
 */
export function applyDiary(state: AccountState, content: DiaryContent): AccountState {

  // The own page has come back, so everything is up to date.
  if (isDeepStrictEqual(createDiaryContent(state), content)) {

    // Nothing else changes.
    return { ...state, isDiaryOutdated: false };
  }

  // Changes that are not on Incordex yet are newer than the page.
  const knownContacts = state.isDiaryOutdated ? state.contacts : updateKnownContacts(state.contacts, content);

  // Add everybody who was missing.
  return {
    ...state,
    contacts: [...knownContacts, ...createMissingContacts(knownContacts, content)],
    profileText: state.isDiaryOutdated ? state.profileText : content.profileText,
    groupNames: state.isDiaryOutdated ? state.groupNames : content.groupNames,
    awayMessages: state.isDiaryOutdated ? state.awayMessages : content.awayMessages,
  };
}
