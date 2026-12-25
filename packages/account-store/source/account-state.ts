/**
 * The state of one screen name.
 */

// The state holds cards and messages.
import type { KeyCard } from "@chatten/identity";
import type { ChatMessage } from "@chatten/messages";
import { ABSENT, type Optional } from "@incordex/primitives";

/** The first position of a lane. */
const FIRST_PAGE = 0;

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
}

/** Somebody the person knows. */
export interface StoredContact {

  /** The screen name as it was typed. */
  readonly screenName: string;

  /** The group, or an empty text for somebody who is not on the buddy list. */
  readonly groupName: string;

  /** Whether messages are dropped. */
  readonly isBlocked: boolean;

  /** The trusted key card. */
  readonly card: Optional<KeyCard>;

  /** A different key card that the buddy showed later. */
  readonly offeredCard: Optional<KeyCard>;

  /** The messages in order. */
  readonly messages: readonly StoredMessage[];

  /** How many own pages of this chat are read from Incordex. */
  readonly ownPageCount: number;

  /** How many pages of the buddy are read from Incordex. */
  readonly buddyPageCount: number;
}

/** The state of one screen name. */
export interface AccountState {

  /** Everybody the person knows. */
  readonly contacts: readonly StoredContact[];

  /** What buddies can read about the person. */
  readonly profileText: string;

  /** How many pages of the diary are read from Incordex. */
  readonly diaryPageCount: number;

  /** Whether the buddy list has changes that are not on Incordex yet. */
  readonly isDiaryOutdated: boolean;
}

/** The state of a new person. */
export const EMPTY_ACCOUNT_STATE: AccountState = { contacts: [], profileText: "", diaryPageCount: FIRST_PAGE, isDiaryOutdated: false };

/**
 * Creates a contact about whom nothing is known yet.
 *
 * @param screenName The screen name.
 * @param groupName The group, or an empty text.
 * @returns The contact.
 */
export function createContact(screenName: string, groupName: string): StoredContact {

  // The lanes start at their first page.
  return { screenName, groupName, isBlocked: false, card: ABSENT, offeredCard: ABSENT, messages: [], ownPageCount: FIRST_PAGE, buddyPageCount: FIRST_PAGE };
}
