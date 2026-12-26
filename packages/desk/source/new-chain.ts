/**
 * Starts again on another chain. A network can start over, and then nothing that was saved before exists any more.
 *
 * This computer still has all messages, so it saves them again.
 */

// The state of the account.
import { type AccountState, NO_BLOCK, type StoredContact, type StoredMessage, type WaitingFile } from "@chatten/account-store";
import { NO_PICTURE } from "@chatten/messages";
import { forgetReading } from "./rooms.ts";

/** The position of the first page of every lane. */
const FIRST_PAGE = 0;

/** No part of a file lies in the cabinet. */
const NO_PARTS = 0;

/**
 * Forgets the blocks of messages.
 *
 * @param messages The messages.
 * @returns The messages as if they were new.
 */
function forgetBlocks(messages: readonly StoredMessage[]): readonly StoredMessage[] {

  // The next pages bring new blocks.
  return messages.map((storedMessage) => ({ ...storedMessage, blockHeight: NO_BLOCK }));
}

/**
 * Forgets the pages of all chats.
 *
 * @param contacts The buddies and rooms.
 * @returns The contacts with empty lanes.
 */
function forgetPages(contacts: readonly StoredContact[]): readonly StoredContact[] {

  // Messages, keys and secrets stay.
  return contacts.map((contact) => ({ ...contact, ownPageCount: FIRST_PAGE, buddyPageCount: FIRST_PAGE, room: forgetReading(contact.room), messages: forgetBlocks(contact.messages) }));
}

/**
 * Forgets which parts of files are saved.
 *
 * @param waitingFiles The files on their way.
 * @returns The files with all parts still to go.
 */
function forgetParts(waitingFiles: readonly WaitingFile[]): readonly WaitingFile[] {

  // The sealed copies lie on this computer until the last part is saved.
  return waitingFiles.map((waitingFile) => ({ ...waitingFile, keptPartCount: NO_PARTS }));
}

/**
 * Prepares the state for another chain.
 *
 * @param state The state.
 * @param chainIdentifier The first mined block of the chain.
 * @returns The state in which everything is read from the start, and what is missing is saved again.
 */
export function startOnNewChain(state: AccountState, chainIdentifier: string): AccountState {

  // A new computer has nothing to save. It must not write an empty buddy list over the one from the recovery words.
  return {
    ...state,
    chainIdentifier,
    contacts: forgetPages(state.contacts),
    waitingFiles: forgetParts(state.waitingFiles),
    isDiaryOutdated: state.isDiaryOutdated || state.diaryPageCount > FIRST_PAGE,
    diaryPageCount: FIRST_PAGE,
    isPictureOutdated: state.picture !== NO_PICTURE && (state.isPictureOutdated || state.picturePageCount > FIRST_PAGE),
    picturePageCount: FIRST_PAGE,
  };
}
