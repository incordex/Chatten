/**
 * Keeps the people and the messages of one screen name, and tells what has changed.
 */

// The state of the account and the names on IRC.
import { type AccountState, createContact, NO_BLOCK, NO_GROUP, type StoredContact, type StoredMessage, type WaitingFile } from "@chatten/account-store";
import { normalizeScreenName } from "@chatten/irc-client";
import { NO_PICTURE } from "@chatten/messages";
import { findFirst, type Optional } from "@incordex/primitives";
import type { KeyCard } from "@chatten/identity";
import { applyDiary, createDiaryContent, type DiaryContent } from "./diary.ts";
import { startOnNewChain } from "./new-chain.ts";
import { applyRoomMessages, changeRoom, containRoomFacts } from "./rooms.ts";

/** The first page of a lane. */
const FIRST_PAGE = 0;

/** Receives what has changed. */
export interface ContactBookListener {

  /** Something in the state has changed. */
  readonly handleChange: () => void;

  /** The messages of one chat have changed. */
  readonly handleConversationChange: (screenName: string) => void;
}

/** Changes one contact. */
export type ContactChange = (contact: StoredContact) => StoredContact;

/**
 * Compares two messages by time.
 *
 * @param leftMessage The first message.
 * @param rightMessage The second message.
 * @returns A negative number when the first message is older.
 */
function compareByTime(leftMessage: StoredMessage, rightMessage: StoredMessage): number {

  // The clock of the writer decides.
  return leftMessage.message.sentAt - rightMessage.message.sentAt;
}

/**
 * Tells whether a list contains a message.
 *
 * @param messages The list.
 * @param identifier The identifier of the message.
 * @returns True when the message is in the list.
 */
function containsMessage(messages: readonly StoredMessage[], identifier: string): boolean {

  // Identifiers never repeat.
  return messages.some((storedMessage) => storedMessage.message.identifier === identifier);
}

/**
 * Selects the messages that a list does not contain yet.
 *
 * @param knownMessages The list.
 * @param arrivedMessages The messages that have arrived.
 * @returns The new messages.
 */
function selectNewMessages(knownMessages: readonly StoredMessage[], arrivedMessages: readonly StoredMessage[]): readonly StoredMessage[] {

  // The same message arrives over IRC and over Incordex.
  return arrivedMessages.filter((arrivedMessage) => !containsMessage(knownMessages, arrivedMessage.message.identifier));
}

/**
 * Notes the blocks of messages that are known already.
 *
 * @param knownMessages The known messages.
 * @param heights The blocks by identifier.
 * @returns The messages with their blocks.
 */
function noteBlocks(knownMessages: readonly StoredMessage[], heights: ReadonlyMap<string, number>): readonly StoredMessage[] {

  // A message without a new block keeps what it has.
  return knownMessages.map((knownMessage) => ({ ...knownMessage, blockHeight: heights.get(knownMessage.message.identifier) ?? knownMessage.blockHeight }));
}

/**
 * Lists the messages that have a block.
 *
 * @param messages The messages.
 * @returns The permanent messages.
 */
function selectPermanentMessages(messages: readonly StoredMessage[]): readonly StoredMessage[] {

  // Messages that arrived over IRC have no block yet.
  return messages.filter((storedMessage) => storedMessage.blockHeight !== NO_BLOCK);
}

/**
 * Selects all files but one.
 *
 * @param waitingFiles The files.
 * @param identifier The message with the file that is not wanted.
 * @returns The others.
 */
function selectOtherFiles(waitingFiles: readonly WaitingFile[], identifier: string): readonly WaitingFile[] {

  // Every message has one file.
  return waitingFiles.filter((waitingFile) => waitingFile.identifier !== identifier);
}

/**
 * Notes how many parts of one file have arrived.
 *
 * @param waitingFiles The files.
 * @param identifier The message with the file.
 * @param keptPartCount The number of parts.
 * @returns The changed list.
 */
function changePartCount(waitingFiles: readonly WaitingFile[], identifier: string, keptPartCount: number): readonly WaitingFile[] {

  // Change only this file.
  return waitingFiles.map((waitingFile) => (waitingFile.identifier === identifier ? { ...waitingFile, keptPartCount } : waitingFile));
}

/**
 * Selects the files that are not completely on Incordex.
 *
 * @param waitingFiles The files.
 * @returns The files with missing parts.
 */
function selectUnfinishedFiles(waitingFiles: readonly WaitingFile[]): readonly WaitingFile[] {

  // Compare both numbers.
  return waitingFiles.filter((waitingFile) => waitingFile.keptPartCount < waitingFile.partCount);
}

/**
 * Lists the blocks of messages.
 *
 * @param messages The permanent messages.
 * @returns The blocks by identifier.
 */
function mapHeights(messages: readonly StoredMessage[]): ReadonlyMap<string, number> {

  // Each message has one block.
  return new Map(messages.map((storedMessage) => [storedMessage.message.identifier, storedMessage.blockHeight]));
}

/** Keeps the people and the messages of one screen name. */
export class ContactBook {

  /** The current state. */
  private state: AccountState;

  /** The own card, which tells the own seat in a room from all others. */
  private readonly ownCard: KeyCard;

  /** Receives what has changed. */
  private readonly listener: ContactBookListener;

  /**
   * Opens the book.
   *
   * @param ownCard The own key card.
   * @param state The state from the last time.
   * @param listener Receives what has changed.
   */
  constructor(ownCard: KeyCard, state: AccountState, listener: ContactBookListener) {

    // Keep the card.
    this.ownCard = ownCard;

    // Go on where the last session ended.
    this.state = state;

    // Keep the receiver.
    this.listener = listener;
  }

  /**
   * Reads the whole state.
   *
   * @returns The state.
   */
  readState(): AccountState {

    // The state is never changed in place, so it is safe to share.
    return this.state;
  }

  /**
   * Finds a contact.
   *
   * @param screenName The screen name in any spelling.
   * @returns The contact, or an absent value.
   */
  findContact(screenName: string): Optional<StoredContact> {

    // Capital letters make no difference.
    const normalizedName = normalizeScreenName(screenName);

    // Search the list.
    return findFirst(this.state.contacts, (contact) => normalizeScreenName(contact.screenName) === normalizedName);
  }

  /**
   * Finds a contact, or adds one that is not on the buddy list.
   *
   * @param screenName The screen name.
   * @returns The contact.
   */
  findOrAddContact(screenName: string): StoredContact {

    // Look for the contact first.
    const knownContact = this.findContact(screenName);

    // Nothing has to be added.
    if (knownContact.isPresent) {

      // Return it.
      return knownContact.value;
    }

    // Start without any knowledge.
    const newContact = createContact(screenName, NO_GROUP);

    // Add the contact at the end.
    this.replaceState({ ...this.state, contacts: [...this.state.contacts, newContact] });

    // Return it.
    return newContact;
  }

  /**
   * Changes a contact, and adds it first when it is new.
   *
   * @param screenName The screen name.
   * @param change The change.
   * @returns Nothing.
   */
  changeContact(screenName: string, change: ContactChange): void {

    // Make sure that there is a contact.
    const oldContact = this.findOrAddContact(screenName);

    // Put the changed contact in the same place.
    this.replaceState({ ...this.state, contacts: this.replaceContact(oldContact, change(oldContact)) });

    // The window of the chat may be open.
    this.listener.handleConversationChange(oldContact.screenName);
  }

  /**
   * Changes something that also belongs into the diary on Incordex.
   *
   * @param screenName The screen name.
   * @param change The change.
   * @returns Nothing.
   */
  changeContactInDiary(screenName: string, change: ContactChange): void {

    // Change the contact.
    this.changeContact(screenName, change);

    // The page on Incordex is older now.
    this.replaceState({ ...this.state, isDiaryOutdated: true });
  }

  /**
   * Changes what buddies can read about the person.
   *
   * @param profileText The new text.
   * @returns Nothing.
   */
  changeProfile(profileText: string): void {

    // The profile is part of the diary.
    this.replaceState({ ...this.state, profileText, isDiaryOutdated: true });
  }

  /**
   * Remembers an own file that has to go to Incordex.
   *
   * @param waitingFile The file.
   * @returns Nothing.
   */
  addWaitingFile(waitingFile: WaitingFile): void {

    // The oldest file is the first one.
    this.replaceState({ ...this.state, waitingFiles: [...this.state.waitingFiles, waitingFile] });
  }

  /**
   * Notes how many parts of a file have arrived.
   *
   * @param identifier The identifier of the message with the file.
   * @param keptPartCount The number of parts.
   * @returns Nothing.
   */
  noteFileParts(identifier: string, keptPartCount: number): void {

    // A finished file leaves the list.
    this.replaceState({ ...this.state, waitingFiles: selectUnfinishedFiles(changePartCount(this.state.waitingFiles, identifier, keptPartCount)) });
  }

  /**
   * Forgets a file that cannot be sent.
   *
   * @param identifier The identifier of the message with the file.
   * @returns Nothing.
   */
  dropWaitingFile(identifier: string): void {

    // Keep all others.
    this.replaceState({ ...this.state, waitingFiles: selectOtherFiles(this.state.waitingFiles, identifier) });
  }

  /**
   * Changes the groups or the away messages, which also belong into the diary.
   *
   * @param change The changed parts.
   * @returns Nothing.
   */
  changeLists(change: Partial<Pick<AccountState, "contacts" | "groupNames" | "awayMessages">>): void {

    // The page on Incordex is older now.
    this.replaceState({ ...this.state, ...change, isDiaryOutdated: true });
  }

  /**
   * Notes whether the recovery words are written down.
   *
   * @param areWordsConfirmed Whether the person has shown it.
   * @returns Nothing.
   */
  noteWords(areWordsConfirmed: boolean): void {

    // Only this computer needs to know.
    this.replaceState({ ...this.state, areWordsConfirmed });
  }

  /**
   * Changes the own picture.
   *
   * @param picture The new picture, or an empty text.
   * @returns Nothing.
   */
  changePicture(picture: string): void {

    // Removing a picture that was never saved costs nothing.
    this.replaceState({ ...this.state, picture, isPictureOutdated: picture !== NO_PICTURE || this.state.picturePageCount > FIRST_PAGE });
  }

  /**
   * Processes a page with an own picture.
   *
   * @param picture The picture on the page, or an empty text.
   * @param nextPageIndex The position of the next page.
   * @returns Nothing.
   */
  processPicturePage(picture: string, nextPageIndex: number): void {

    // A picture that is not on Incordex yet is newer than the page.
    const newestPicture = this.state.isPictureOutdated ? this.state.picture : picture;

    // The own page has come back, or it brought an older picture.
    this.replaceState({ ...this.state, picture: newestPicture, picturePageCount: nextPageIndex, isPictureOutdated: newestPicture !== picture });
  }

  /**
   * Adds messages, and notes the blocks of messages that are known already.
   *
   * @param screenName The buddy.
   * @param arrivedMessages The messages.
   * @returns The messages that were not known before.
   */
  addMessages(screenName: string, arrivedMessages: readonly StoredMessage[]): readonly StoredMessage[] {

    // Find out what is new.
    const newMessages = selectNewMessages(this.findOrAddContact(screenName).messages, arrivedMessages);

    // Keep the messages in the order of time.
    this.changeContact(screenName, (contact) => ({
      ...contact,
      messages: [...noteBlocks(contact.messages, mapHeights(selectPermanentMessages(arrivedMessages))), ...newMessages].toSorted(compareByTime),
    }));

    // Somebody has come to a room or has left it.
    if (containRoomFacts(newMessages)) {

      // The own diary brings the room back on another computer.
      this.changeContactInDiary(screenName, (contact) => changeRoom(contact, (room) => applyRoomMessages(room, newMessages, this.ownCard)));
    }

    // The caller may want to ring a bell.
    return newMessages;
  }

  /**
   * Tells the windows that all chats have changed.
   *
   * @returns Nothing.
   */
  private reportAllConversations(): void {

    // Any of them may be open.
    this.state.contacts.forEach((contact) => this.listener.handleConversationChange(contact.screenName));
  }

  /**
   * Notes which chain the pages come from. On another chain, nothing is saved yet, so everything goes out again.
   *
   * @param chainIdentifier The first mined block of the chain.
   * @returns True when it is another chain than before.
   */
  noteChain(chainIdentifier: string): boolean {

    // Most of the time, it is still the same chain.
    const isNewChain = this.state.chainIdentifier !== chainIdentifier;

    // Everything else is lost.
    if (isNewChain) {

      // Read and write from the start.
      this.replaceState(startOnNewChain(this.state, chainIdentifier));

      // The windows show how far each message is.
      this.reportAllConversations();
    }

    // The caller remembers things about the chain too.
    return isNewChain;
  }

  /**
   * Processes a page of the diary.
   *
   * @param content The content of the page.
   * @param nextPageIndex The position of the next page.
   * @returns Nothing.
   */
  processDiary(content: DiaryContent, nextPageIndex: number): void {

    // Combine the page with what this computer knows.
    this.replaceState({ ...applyDiary(this.state, content), diaryPageCount: nextPageIndex });
  }

  /**
   * Skips a page of the diary that cannot be read.
   *
   * @param nextPageIndex The position of the next page.
   * @returns Nothing.
   */
  skipDiaryPage(nextPageIndex: number): void {

    // Go on behind the page.
    this.replaceState({ ...this.state, diaryPageCount: nextPageIndex });
  }

  /**
   * Creates the next page of the diary.
   *
   * @returns The content.
   */
  createDiary(): DiaryContent {

    // The diary is a part of the state.
    return createDiaryContent(this.state);
  }

  /**
   * Puts a changed contact in the place of the old one.
   *
   * @param oldContact The old contact.
   * @param newContact The changed contact.
   * @returns All contacts.
   */
  private replaceContact(oldContact: StoredContact, newContact: StoredContact): readonly StoredContact[] {

    // Keep the order.
    return this.state.contacts.map((contact) => (contact === oldContact ? newContact : contact));
  }

  /**
   * Replaces the state and tells the listener.
   *
   * @param state The new state.
   * @returns Nothing.
   */
  private replaceState(state: AccountState): void {

    // Keep the new state.
    this.state = state;

    // The windows and the file are older now.
    this.listener.handleChange();
  }
}
