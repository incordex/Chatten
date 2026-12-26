/**
 * Translates the state of the desk into what the windows show.
 */

// The state, the views and the safety numbers.
import { NO_BLOCK, type StoredContact, type StoredMessage, type WaitingFile } from "@chatten/account-store";
import type { BuddyView, ConversationEvent, MessageState, MessageView, Presence, ReactionView, ReceiptState } from "@chatten/desk-protocol";
import { computeSafetyNumber, type KeyCard } from "@chatten/identity";
import { findFirst, type Optional } from "@incordex/primitives";
import type { Courier } from "./courier.ts";
import { computePictureName } from "./picture-name.ts";
import { selectWaitingMessages } from "./postman.ts";

/** The most messages that a window shows. Older ones stay on this computer and on Incordex. */
const MAXIMUM_SHOWN_MESSAGES = 500;

/** Stands for a number that does not exist yet. */
const NO_SAFETY_NUMBER = "";

/** A reaction that was taken back. */
const NO_EMOJI = "";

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
    nickname: contact.nickname,
    note: contact.note,
    isFavorite: contact.isFavorite,
    isMuted: contact.isMuted,
    isAwaited: contact.isAwaited,
    isRequest: !contact.isAccepted && !contact.isBlocked,
    lastSeenAt: contact.lastSeenAt,
    unreadCount: contact.unreadIdentifiers.length,
    lastMessageAt: readLastTime(contact),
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
 * @param unfinishedIdentifiers The messages with files that are not completely on Incordex.
 * @returns The place.
 */
function describeMessageState(storedMessage: StoredMessage, postedIdentifiers: ReadonlySet<string>, unfinishedIdentifiers: ReadonlySet<string>): MessageState {

  // A photo counts only when all of it is there.
  if (storedMessage.blockHeight !== NO_BLOCK && unfinishedIdentifiers.has(storedMessage.message.identifier)) {

    // The words are there already.
    return "posted";
  }


  // A block is the final place.
  if (storedMessage.blockHeight !== NO_BLOCK) {

    // Nothing can remove the message any more.
    return "permanent";
  }

  // The message is in a transaction, or it still waits for one.
  return postedIdentifiers.has(storedMessage.message.identifier) ? "posted" : "waiting";
}

/**
 * Selects the reactions to one message.
 *
 * @param reactions All reactions of a chat in order.
 * @param identifier The message.
 * @param isOwn Whether the reactions of the person at this computer are wanted.
 * @returns The newest reaction in a list, or an empty list.
 */
function selectReaction(reactions: readonly StoredMessage[], identifier: string, isOwn: boolean): readonly ReactionView[] {

  // Everybody has only one reaction, and the newest one counts.
  const newestReaction = findFirst(reactions.toReversed(), (reaction) => reaction.isOwn === isOwn && reaction.message.reference === identifier);

  // An empty text takes the reaction back.
  return newestReaction.isPresent && newestReaction.value.message.text !== NO_EMOJI ? [{ emoji: newestReaction.value.message.text, isOwn }] : [];
}

/**
 * Finds the position of a message.
 *
 * @param messages The messages.
 * @param identifier The message.
 * @returns The position, or a negative number.
 */
function findPosition(messages: readonly StoredMessage[], identifier: string): number {

  // Identifiers never repeat.
  return messages.findIndex((storedMessage) => storedMessage.message.identifier === identifier);
}

/**
 * Selects the messages that are lines of their own.
 *
 * @param messages The messages.
 * @returns Everything except for reactions.
 */
function selectLines(messages: readonly StoredMessage[]): readonly StoredMessage[] {

  // Reactions appear below other lines.
  return messages.filter((storedMessage) => storedMessage.message.kind !== "reaction");
}

/**
 * Selects the reactions of a chat.
 *
 * @param messages The messages.
 * @returns The reactions in order.
 */
function selectReactions(messages: readonly StoredMessage[]): readonly StoredMessage[] {

  // Everything else is a line of its own.
  return messages.filter((storedMessage) => storedMessage.message.kind === "reaction");
}

/**
 * Describes how far an own message has come.
 *
 * @param storedMessage The message.
 * @param position Its position in the chat.
 * @param deliveredPosition The position of the newest message that has arrived.
 * @param readPosition The position of the newest message that was read.
 * @returns The state.
 */
function describeReceipt(storedMessage: StoredMessage, position: number, deliveredPosition: number, readPosition: number): ReceiptState {

  // The person knows what the buddy has written.
  if (!storedMessage.isOwn || position > Math.max(deliveredPosition, readPosition)) {

    // There is nothing to show.
    return "none";
  }

  // Reading includes the delivery.
  return position <= readPosition ? "read" : "delivered";
}

/**
 * Describes the newest messages of a chat.
 *
 * @param contact The buddy.
 * @param postedIdentifiers The messages on their way.
 * @param unfinishedIdentifiers The messages with files that are not completely on Incordex.
 * @param isHistoryWanted Whether the window wants all messages.
 * @returns The views in order, and whether there are more messages in the past.
 */
export function createMessageViews(contact: StoredContact, postedIdentifiers: ReadonlySet<string>, unfinishedIdentifiers: ReadonlySet<string>, isHistoryWanted: boolean): Pick<ConversationEvent, "messages" | "hasEarlierMessages"> {

  // Reactions belong to other messages.
  const lines = selectLines(contact.messages);

  // Leave out what would slow the window down.
  const shownLines = isHistoryWanted ? lines : lines.slice(-MAXIMUM_SHOWN_MESSAGES);

  // Look up everything that all lines need.
  return { messages: describeLines(contact, shownLines, postedIdentifiers, unfinishedIdentifiers), hasEarlierMessages: shownLines.length < lines.length };
}

/**
 * Describes lines of a chat.
 *
 * @param contact The buddy.
 * @param lines The lines.
 * @param postedIdentifiers The messages on their way.
 * @param unfinishedIdentifiers The messages with files that are not completely on Incordex.
 * @returns The views in order.
 */
function describeLines(contact: StoredContact, lines: readonly StoredMessage[], postedIdentifiers: ReadonlySet<string>, unfinishedIdentifiers: ReadonlySet<string>): readonly MessageView[] {

  // Read the reactions once.
  const reactions = selectReactions(contact.messages);

  // The receipts name only the newest message.
  const deliveredPosition = findPosition(lines, contact.deliveredIdentifier);

  // Everything before it was read too.
  const readPosition = findPosition(lines, contact.readIdentifier);

  // A set finds unread messages quickly.
  const unreadIdentifiers = new Set(contact.unreadIdentifiers);

  /**
   * Describes one line.
   *
   * @param storedMessage The message.
   * @param position Its position.
   * @returns The view.
   */
  function describeLine(storedMessage: StoredMessage, position: number): MessageView {

    // Read the name of the message.
    const { identifier } = storedMessage.message;

    // Put everything together.
    return {
      message: storedMessage.message,
      isOwn: storedMessage.isOwn,
      state: describeMessageState(storedMessage, postedIdentifiers, unfinishedIdentifiers),
      blockHeight: storedMessage.blockHeight,
      receipt: describeReceipt(storedMessage, position, deliveredPosition, readPosition),
      reactions: [...selectReaction(reactions, identifier, true), ...selectReaction(reactions, identifier, false)],
      isUnread: unreadIdentifiers.has(identifier),
    };
  }

  // Describe all of them.
  return describeAll(lines, describeLine);
}

/**
 * Describes every message of a list.
 *
 * @param lines The messages.
 * @param describeLine Describes one of them.
 * @returns The views in order.
 */
function describeAll(lines: readonly StoredMessage[], describeLine: (storedMessage: StoredMessage, position: number) => MessageView): readonly MessageView[] {

  // The order stays the same.
  return lines.map(describeLine);
}

/**
 * Reads when somebody wrote most recently.
 *
 * @param contact The buddy.
 * @returns The time, or zero.
 */
function readLastTime(contact: StoredContact): number {

  // Messages are in the order of their times.
  const newestMessage = findFirst(contact.messages.toReversed(), () => true);

  // A new buddy has no messages.
  return newestMessage.isPresent ? newestMessage.value.message.sentAt : NOTHING;
}

/**
 * Lists the messages whose files are not completely on Incordex.
 *
 * @param waitingFiles The files on their way.
 * @returns The identifiers of the messages.
 */
export function listWaitingIdentifiers(waitingFiles: readonly WaitingFile[]): ReadonlySet<string> {

  // A set is quick to search.
  return new Set(waitingFiles.map((waitingFile) => waitingFile.identifier));
}
