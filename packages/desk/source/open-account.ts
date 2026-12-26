/**
 * Everything that belongs to one open account: the book, the courier, the postman and the files.
 */

// The parts of an account.
import { type AccountFiles, NO_BLOCK, NO_GROUP } from "@chatten/account-store";
import { ArchiveClient, NodeConnection, parseCoins } from "@chatten/archive";
import type { BuddyChange, Chime, SelfView, ServerSettings, TextValues } from "@chatten/desk-protocol";
import { deriveIdentity, encodeRecoveryWords, type Identity } from "@chatten/identity";
import { normalizeScreenName } from "@chatten/irc-client";
import { type ChatMessage, createChatMessage, decodePicture, isBuddyPicture, MAXIMUM_TEXT_LENGTH, NO_PICTURE, ORDINARY_PARTS, PLAIN_STYLE, type TextStyle } from "@chatten/messages";
import { MAXIMUM_STATUS_TEXT_LENGTH } from "@chatten/whisper";
import { ABSENT } from "@incordex/primitives";
import { cleanGroupName, type GroupChange, listGroupNames } from "./groups.ts";
import { ContactBook } from "./contact-book.ts";
import { Courier, type NoticeSender } from "./courier.ts";
import { computePictureName } from "./picture-name.ts";
import { Postman } from "./postman.ts";

/** Changes are written together after this pause. */
const SAVING_PAUSE_IN_MILLISECONDS = 500;

/** The first page of a lane. */
const FIRST_PAGE = 0;

/** The start of a text. */
const FIRST_POSITION = 0;

/** The longest nickname. */
const MAXIMUM_NICKNAME_LENGTH = 40;

/** The longest emoji, such as a family, has fewer characters than this. */
const MAXIMUM_EMOJI_LENGTH = 32;

/** The number of characters in an empty text. */
const EMPTY_LENGTH = 0;

/** What the account needs from the desk. */
export interface AccountHost {

  /** Sends a line through the current connection. */
  readonly sendNotice: NoticeSender;

  /** Starts to watch somebody. */
  readonly watchPeople: (screenNames: readonly string[]) => void;

  /** Something in the windows is outdated. */
  readonly handleChange: () => void;

  /** The messages of one chat are outdated. */
  readonly handleConversationChange: (screenName: string) => void;

  /** Something deserves a sound. */
  readonly handleChime: (chime: Chime) => void;

  /** Somebody has come for whom the person waits. */
  readonly handleAwaited: (screenName: string) => void;

  /** Somebody wrote. */
  readonly handleArrival: (screenName: string) => void;

  /** Something needs the attention of the person. */
  readonly handleNotice: (text: string, values: TextValues) => void;

  /** A buddy types, or has stopped. */
  readonly handleTyping: (accountName: string, isTyping: boolean) => void;
}

/** One open account. */
export class OpenAccount {

  /** The screen name as it was typed. */
  readonly screenName: string;

  /** The people and the messages. */
  readonly contactBook: ContactBook;

  /** Talks to buddies who are online. */
  readonly courier: Courier;

  /** Carries pages to Incordex and back. */
  readonly postman: Postman;

  /** Works with cabinets. */
  readonly archiveClient: ArchiveClient;

  /** The person. */
  readonly identity: Identity;

  /** The words that bring everything back. */
  readonly recoveryWords: string;

  /** The files of the account. */
  private readonly files: AccountFiles;

  /** The desk. */
  private readonly host: AccountHost;

  /** The timer of the next saving. */
  private readonly savingTimers = new Set<NodeJS.Timeout>();

  /**
   * Opens an account.
   *
   * @param screenName The screen name as it was typed.
   * @param seed The secret seed.
   * @param files The files of the account.
   * @param settings Where the Incordex node is.
   * @param host The desk.
   */
  constructor(screenName: string, seed: Uint8Array, files: AccountFiles, settings: ServerSettings, host: AccountHost) {

    // Keep the name for the windows.
    this.screenName = screenName;

    // Derive all keys.
    this.identity = deriveIdentity(seed);

    // Keep the words, so that the person can write them down later.
    this.recoveryWords = encodeRecoveryWords(seed);

    // Keep the files.
    this.files = files;

    // Keep the desk.
    this.host = host;

    // Read what this computer remembers.
    const state = files.readState(this.identity);

    // Open the book.
    this.contactBook = new ContactBook(state, { handleChange: () => this.scheduleSaving(), handleConversationChange: host.handleConversationChange });

    // Prepare the way through IRC.
    this.courier = new Courier(this.identity, this.contactBook, host.sendNotice, { ...host, handleNewCard: () => this.postman.requestReading() });

    // Prepare the way to Incordex.
    this.archiveClient = new ArchiveClient(this.identity, new NodeConnection({ host: settings.nodeHost, port: settings.nodePort }));

    // A computer without contacts gets everything from Incordex first.
    this.postman = new Postman(this.identity, this.archiveClient, this.contactBook, state.contacts.length === EMPTY_LENGTH, {
      ...host,
      handleNewMessages: (name, newMessages) => this.courier.processNewMessages(normalizeScreenName(name), newMessages),
    });
  }

  /**
   * Describes the person for the windows.
   *
   * @returns The view.
   */
  describeSelf(): SelfView {

    // The courier knows what others see.
    const { awayText, profileText, warningLevel } = this.courier.readOwnStatus();

    // The rest is part of the lasting state.
    const { picture, awayMessages, areWordsConfirmed } = this.contactBook.readState();

    // Add the name.
    return { screenName: this.screenName, awayText, profileText, warningLevel, pictureName: computePictureName(picture), awayMessages, areWordsConfirmed };
  }

  /**
   * Starts to watch everybody, because the connection is new.
   *
   * @returns Nothing.
   */
  watchEverybody(): void {

    // The server reports who is online.
    this.host.watchPeople(this.contactBook.readState().contacts.map((contact) => contact.screenName));
  }

  /**
   * Puts somebody on the buddy list.
   *
   * @param screenName The screen name.
   * @param groupName The group.
   * @returns Nothing.
   */
  addBuddy(screenName: string, groupName: string): void {

    // Change the group, and keep everything else.
    this.contactBook.changeContactInDiary(screenName, (contact) => ({ ...contact, groupName: cleanGroupName(groupName) }));

    // A new group stays, also when everybody leaves it later.
    this.contactBook.changeLists({ groupNames: listGroupNames(this.contactBook.readState()) });

    // Whoever is on the list is no stranger.
    this.courier.acceptPerson(screenName);

    // Find out whether the buddy is online.
    this.meet(screenName);
  }

  /**
   * Changes what the person knows about a buddy. The buddy never learns it.
   *
   * @param screenName The screen name.
   * @param change The changed parts.
   * @returns Nothing.
   */
  changeBuddy(screenName: string, change: Partial<BuddyChange>): void {

    // Long notes would make every page of the diary expensive.
    const { nickname, note } = { nickname: "", note: "", ...change };

    // Leave out what the person has not changed.
    const shortTexts = {
      ...("nickname" in change ? { nickname: nickname.trim().slice(FIRST_POSITION, MAXIMUM_NICKNAME_LENGTH) } : {}),
      ...("note" in change ? { note: note.slice(FIRST_POSITION, MAXIMUM_STATUS_TEXT_LENGTH) } : {}),
    };

    // Other computers of the person learn it.
    this.contactBook.changeContactInDiary(screenName, (contact) => ({ ...contact, ...change, ...shortTexts }));
  }

  /**
   * Changes the groups of the buddy list.
   *
   * @param change The changed parts.
   * @returns Nothing.
   */
  changeGroups(change: GroupChange): void {

    // The order is the same on all computers of the person.
    this.contactBook.changeLists(change);
  }

  /**
   * Takes somebody off the buddy list. The chat stays.
   *
   * @param screenName The screen name.
   * @returns Nothing.
   */
  removeBuddy(screenName: string): void {

    // People without a group are not shown.
    this.contactBook.changeContactInDiary(screenName, (contact) => ({ ...contact, groupName: NO_GROUP }));
  }

  /**
   * Blocks somebody, or ends the block.
   *
   * @param screenName The screen name.
   * @param isBlocked Whether messages are dropped from now on.
   * @returns Nothing.
   */
  changeBlock(screenName: string, isBlocked: boolean): void {

    // The block also holds on other computers.
    this.contactBook.changeContactInDiary(screenName, (contact) => ({ ...contact, isBlocked }));

    // After a block, both sides have to meet again.
    if (!isBlocked) {

      // Exchange cards and read missed pages.
      this.meet(screenName);
    }
  }

  /**
   * Accepts the different key of somebody.
   *
   * @param screenName The screen name.
   * @returns Nothing.
   */
  trustNewKey(screenName: string): void {

    // The new key has new lanes, so reading and writing start over.
    this.contactBook.changeContactInDiary(screenName, (contact) =>
      contact.offeredCard.isPresent ? { ...contact, card: contact.offeredCard, offeredCard: ABSENT, ownPageCount: FIRST_PAGE, buddyPageCount: FIRST_PAGE } : contact,
    );

    // Exchange cards and read missed pages.
    this.meet(screenName);
  }

  /**
   * Prepares a chat with somebody who may be a stranger.
   *
   * @param screenName The screen name.
   * @returns Nothing.
   */
  openConversation(screenName: string): void {

    // Somebody new has to be watched.
    if (!this.contactBook.findContact(screenName).isPresent) {

      // Add the person without a group.
      this.contactBook.findOrAddContact(screenName);

      // Find out whether the person is online.
      this.meet(screenName);
    }
  }

  /**
   * Keeps a message that is not finished yet.
   *
   * @param screenName The buddy.
   * @param text The words so far.
   * @returns Nothing.
   */
  keepDraft(screenName: string, text: string): void {

    // The file with the draft is sealed like everything else.
    this.contactBook.changeContact(screenName, (contact) => ({ ...contact, draft: text }));
  }

  /**
   * Sends an instant message.
   *
   * @param screenName The buddy.
   * @param text The words.
   * @param style How the words look.
   * @param reference The message that this one answers, or an empty text.
   * @returns Nothing.
   */
  sendMessage(screenName: string, text: string, style: TextStyle, reference: string): void {

    // Stamp the message.
    this.deliverMessage(screenName, createChatMessage(text.slice(FIRST_POSITION, MAXIMUM_TEXT_LENGTH), style, { ...ORDINARY_PARTS, reference }));

    // Play the sound of a sent message.
    this.host.handleChime("message-out");
  }

  /**
   * Reacts to a message with an emoji.
   *
   * @param screenName The buddy.
   * @param reference The message.
   * @param emoji The emoji, or an empty text to take the reaction back.
   * @returns Nothing.
   */
  react(screenName: string, reference: string, emoji: string): void {

    // A reaction travels and stays like every other message.
    this.deliverMessage(screenName, createChatMessage(emoji.slice(FIRST_POSITION, MAXIMUM_EMOJI_LENGTH), PLAIN_STYLE, { ...ORDINARY_PARTS, kind: "reaction", reference }));
  }

  /**
   * Keeps a message and sends it.
   *
   * @param screenName The buddy.
   * @param message The message.
   * @returns Nothing.
   */
  private deliverMessage(screenName: string, message: ChatMessage): void {

    // Keep it first. The postman finds it there.
    this.contactBook.addMessages(screenName, [{ message, isOwn: true, blockHeight: NO_BLOCK }]);

    // An answer to a stranger accepts the chat.
    this.courier.acceptPerson(screenName);

    // The buddy gets it at once, if possible.
    this.courier.sendMessage(screenName, message);
  }

  /**
   * Leaves the computer, or comes back.
   *
   * @param awayText The away message, or an empty text.
   * @returns The text that buddies see.
   */
  changeAwayText(awayText: string): string {

    // Buddies refuse longer texts.
    const shortText = awayText.slice(FIRST_POSITION, MAXIMUM_STATUS_TEXT_LENGTH);

    // Tell all buddies.
    this.courier.changeAwayText(shortText);

    // The desk also tells the server.
    return shortText;
  }

  /**
   * Changes what buddies can read about the person.
   *
   * @param profileText The new text.
   * @returns Nothing.
   */
  changeProfile(profileText: string): void {

    // Buddies refuse longer texts.
    this.contactBook.changeProfile(profileText.slice(FIRST_POSITION, MAXIMUM_STATUS_TEXT_LENGTH));

    // Tell all buddies.
    this.courier.broadcastStatus();
  }

  /**
   * Changes the own picture.
   *
   * @param picture The new picture, or an empty text.
   * @returns Nothing.
   */
  changePicture(picture: string): void {

    // Buddies refuse everything else.
    if (picture === NO_PICTURE || isBuddyPicture(decodePicture(picture))) {

      // Keep the picture, and save it with the next page.
      this.contactBook.changePicture(picture);

      // Tell all buddies.
      this.courier.broadcastPictureName();
    } else {

      // Explain what is wrong.
      this.host.handleNotice("This picture cannot be used. Please try another one.", {});
    }
  }

  /**
   * Warns somebody.
   *
   * @param screenName The screen name.
   * @returns Nothing.
   */
  warn(screenName: string): void {

    // Each warning needs a message of the other side.
    this.host.handleNotice(
      this.courier.sendWarning(screenName) ? "You have warned {name}." : "You can warn {name} only once for each message, and only while they are online.",
      { name: screenName },
    );
  }

  /**
   * Gives coins to a buddy.
   *
   * @param screenName The buddy.
   * @param amountText The amount in coins, as typed.
   * @returns Nothing.
   */
  sendPostage(screenName: string, amountText: string): void {

    // The key card contains the address of the wallet.
    const contact = this.contactBook.findContact(screenName);

    // Both the card and the coins are needed.
    const isPossible = contact.isPresent && contact.value.card.isPresent && this.postman.sendGift({ receiverOwner: contact.value.card.value.walletOwner, amount: parseCoins(amountText) });

    // Tell the person.
    this.host.handleNotice(isPossible ? "Your postage for {name} leaves with the next block." : "This does not work. Check the amount, and whether you have ever met this buddy online.", { name: screenName });
  }

  /**
   * Closes the account.
   *
   * @returns Nothing.
   */
  close(): void {

    // Stop working with Incordex.
    this.postman.stop();

    // The next start shows when buddies were here.
    this.courier.noteEverybodySeen();

    // The next account must not send the pictures of this one.
    this.courier.stopPictures();

    // Receipts can wait for the next meeting.
    this.courier.stopReceipts();

    // Keep everything that has not been written yet.
    this.save();
  }

  /**
   * Finds out whether somebody is online, and shows them the key card.
   *
   * @param screenName The screen name.
   * @returns Nothing.
   */
  private meet(screenName: string): void {

    // The answer of the server starts the greeting.
    this.host.watchPeople([screenName]);

    // Somebody who is known to be online is greeted at once.
    if (this.courier.isOnline(screenName)) {

      // Ask for the key card.
      this.courier.sendCard(normalizeScreenName(screenName), "card");
    }

    // There may be pages from the time before.
    this.postman.requestReading();
  }

  /**
   * Writes the state soon.
   *
   * @returns Nothing.
   */
  private scheduleSaving(): void {

    // Several changes share one writing.
    if (this.savingTimers.size === EMPTY_LENGTH) {

      // Wait for more changes.
      this.savingTimers.add(setTimeout(() => this.save(), SAVING_PAUSE_IN_MILLISECONDS));
    }

    // The windows are outdated now.
    this.host.handleChange();
  }

  /**
   * Stops the waiting timers.
   *
   * @returns Nothing.
   */
  private clearSavingTimers(): void {

    // There is at most one.
    this.savingTimers.forEach((timer) => clearTimeout(timer));
  }

  /**
   * Writes the state now.
   *
   * @returns Nothing.
   */
  private save(): void {

    // Stop the waiting timer.
    this.clearSavingTimers();

    // The next change starts a new timer.
    this.savingTimers.clear();

    // Encrypt and write.
    this.files.writeState(this.identity, this.contactBook.readState());
  }
}
