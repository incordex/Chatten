/**
 * Translates the state of the desk into what the windows show.
 */

// The state, the views and the safety numbers.
import { NO_BLOCK, NO_GROUP, STANDARD_GROUP_NAMES, type StoredContact, type StoredMessage } from "@chatten/account-store";
import type { BuddyView, MessageState, MessageView, Presence } from "@chatten/desk-protocol";
import { computeSafetyNumber, type KeyCard } from "@chatten/identity";
import type { Optional } from "@incordex/primitives";
import type { Courier } from "./courier.ts";
import { computePictureName } from "./picture-name.ts";
import { selectWaitingMessages } from "./postman.ts";

/** The most messages that a window shows. Older ones stay on this computer and on Incordex. */
const MAXIMUM_SHOWN_MESSAGES = 500;

/** Stands for a number that does not exist yet. */
const NO_SAFETY_NUMBER = "";

/** The sum before the first element. */
const NOTHING = 0;

/**
 * Computes a safety number when there is a card.
 *
 * @param ownCard The own card.
 * @param buddyCard The card of the buddy, or an absent value.
 * @returns The number, or an empty text.
 */
function describeSafetyNumber(ownCard: KeyCard, buddyCard: Optional<KeyCard>): string {

  // Both cards are needed.
  return buddyCard.isPresent ? computeSafetyNumber(ownCard, buddyCard.value) : NO_SAFETY_NUMBER;
}

/**
 * Names the presence of a buddy.
 *
 * @param contact The buddy.
 * @param courier Knows who is online.
 * @returns The presence.
 */
function describePresence(contact: StoredContact, courier: Courier): Presence {

  // Blocked people look offline, as in the original messenger.
  if (contact.isBlocked || !courier.isOnline(contact.screenName)) {

    // Nobody can be reached.
    return "offline";
  }

  // The status tells whether the buddy is at the computer.
  return courier.readStatus(contact.screenName).isAway ? "away" : "online";
}

/**
 * Describes one contact.
 *
 * @param contact The contact.
 * @param courier Knows who is online.
 * @param ownCard The own card.
 * @returns The view.
 */
function createBuddyView(contact: StoredContact, courier: Courier, ownCard: KeyCard): BuddyView {

  // The status is empty for people who are offline.
  const status = courier.readStatus(contact.screenName);

  // Combine everything that is known.
  return {
    screenName: contact.screenName,
    groupName: contact.groupName,
    presence: describePresence(contact, courier),
    awayText: status.awayText,
    profileText: status.profileText,
    warningLevel: status.warningLevel,
    pictureName: computePictureName(contact.picture),
    isBlocked: contact.isBlocked,
    hasKey: contact.card.isPresent,
    hasNewKey: contact.offeredCard.isPresent,
    safetyNumber: describeSafetyNumber(ownCard, contact.card),
    newSafetyNumber: describeSafetyNumber(ownCard, contact.offeredCard),
  };
}

/**
 * Describes all contacts.
 *
 * @param contacts The contacts.
 * @param courier Knows who is online.
 * @param ownCard The own card.
 * @returns The views in the same order.
 */
export function createBuddyViews(contacts: readonly StoredContact[], courier: Courier, ownCard: KeyCard): readonly BuddyView[] {

  // Each contact is described alone.
  return contacts.map((contact) => createBuddyView(contact, courier, ownCard));
}

/**
 * Lists the groups that contacts belong to.
 *
 * @param contacts The contacts.
 * @returns The names of the groups. They can repeat.
 */
function listContactGroups(contacts: readonly StoredContact[]): readonly string[] {

  // People without a group are not on the buddy list.
  return contacts.flatMap((contact) => (contact.groupName === NO_GROUP ? [] : [contact.groupName]));
}

/**
 * Lists all groups.
 *
 * @param contacts The contacts.
 * @returns The standard groups followed by all others, each of them once.
 */
export function listGroupNames(contacts: readonly StoredContact[]): readonly string[] {

  // A set keeps the order and drops repeated names.
  return Array.from(new Set([...STANDARD_GROUP_NAMES, ...listContactGroups(contacts)]));
}

/**
 * Counts the messages that are not on Incordex yet.
 *
 * @param contacts The contacts.
 * @returns The number of messages.
 */
export function countWaitingMessages(contacts: readonly StoredContact[]): number {

  // Add up the messages of all chats.
  return contacts.reduce((messageCount, contact) => messageCount + selectWaitingMessages(contact).length, NOTHING);
}

/**
 * Names the place of a message.
 *
 * @param storedMessage The message.
 * @param postedIdentifiers The messages on their way.
 * @returns The place.
 */
function describeMessageState(storedMessage: StoredMessage, postedIdentifiers: ReadonlySet<string>): MessageState {

  // A block is the final place.
  if (storedMessage.blockHeight !== NO_BLOCK) {

    // Nothing can remove the message any more.
    return "permanent";
  }

  // The message is in a transaction, or it still waits for one.
  return postedIdentifiers.has(storedMessage.message.identifier) ? "posted" : "waiting";
}

/**
 * Describes the newest messages of a chat.
 *
 * @param contact The buddy.
 * @param postedIdentifiers The messages on their way.
 * @returns The views in order.
 */
export function createMessageViews(contact: StoredContact, postedIdentifiers: ReadonlySet<string>): readonly MessageView[] {

  // Leave out what would slow the window down.
  return contact.messages.slice(-MAXIMUM_SHOWN_MESSAGES).map((storedMessage) => ({
    message: storedMessage.message,
    isOwn: storedMessage.isOwn,
    state: describeMessageState(storedMessage, postedIdentifiers),
    blockHeight: storedMessage.blockHeight,
  }));
}
