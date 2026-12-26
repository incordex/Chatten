/**
 * Everything that belongs to one open account: the book, the courier, the postman and the files.
 */

// The parts of an account.
import { type AccountFiles, NO_BLOCK, NO_GROUP, NO_WRITER, type StoredContact } from "@chatten/account-store";
import { ArchiveClient, type NearNodeFinder, NodeConnection, parseCoins } from "@chatten/archive";
import type { BuddyChange, Chime, SelfView, SendFileCommand, ServerSettings, TextValues } from "@chatten/desk-protocol";
import { deriveIdentity, encodeRecoveryWords, type Identity, type KeyCard } from "@chatten/identity";
import { normalizeScreenName } from "@chatten/irc-client";
import type { NodeKeeper } from "@chatten/node-keeper";
import {
  type ChatMessage,
  cleanFileName,
  countFileParts,
  createChatMessage,
  createFileSecret,
  decodePicture,
  encodeFileFacts,
  type FileFacts,
  isBuddyPicture,
  MAXIMUM_FILE_BYTE_LENGTH,
  MAXIMUM_TEXT_LENGTH,
  NO_PICTURE,
  ORDINARY_PARTS,
  PLAIN_STYLE,
  readFileFacts,
  readShowableSize,
  type TextStyle,
} from "@chatten/messages";
import { MAXIMUM_STATUS_TEXT_LENGTH } from "@chatten/whisper";
import { ABSENT, createPresent, findFirst, type Optional } from "@incordex/primitives";
import { DepositKeeper } from "./deposit-keeper.ts";
import { FileKeeper } from "./file-keeper.ts";
import { cleanGroupName, type GroupChange, listGroupNames } from "./groups.ts";
import { ContactBook } from "./contact-book.ts";
import { Courier, type NoticeSender } from "./courier.ts";
import { computePictureName } from "./picture-name.ts";
import { Postman } from "./postman.ts";
import { RoomKeeper } from "./room-keeper.ts";
import { findSeat, listNeighbours } from "./rooms.ts";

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

  /** Finds the own node, if it knows a certain block. */
  readonly findNearNode: NearNodeFinder;

  /** Runs the own node. */
  readonly nodeKeeper: NodeKeeper;

  /** Pictures that still wait for their way out are useless now. */
  readonly handleUselessPictures: () => void;

  /** Starts to watch somebody. */
  readonly watchPeople: (screenNames: readonly string[]) => void;

  /** Something in the windows is outdated. */
  readonly handleChange: () => void;

  /** The messages of one chat are outdated. */
  readonly handleConversationChange: (screenName: string) => void;

  /** Something deserves a sound. */
  readonly handleChime: (chime: Chime) => void;

  /** How long somebody who has vanished is still shown, in milliseconds. */
  readonly doorPause: number;

  /** Somebody has come for whom the person waits. */
  readonly handleAwaited: (screenName: string) => void;

  /** Somebody wrote. */
  readonly handleArrival: (screenName: string) => void;

  /** Something needs the attention of the person. */
  readonly handleNotice: (text: string, values: TextValues) => void;

  /** A buddy types, or has stopped. */
  readonly handleTyping: (accountName: string, isTyping: boolean) => void;
}

/** A file that was found. */
export interface FoundFile {

  /** What the message says about it. */
  readonly facts: FileFacts;

  /** The bytes. */
  readonly fileBytes: Uint8Array;
}

/**
 * Finds the key card of somebody who wrote a message.
 *
 * @param contact The chat.
 * @param writerName The writer in a chat room, or an empty text.
 * @returns The card, or an absent value.
 */
function findWriterCard(contact: StoredContact, writerName: string): Optional<KeyCard> {

  // Look for the seat.
  const seat = contact.room.isPresent ? findSeat(contact.room.value.seats, writerName) : ABSENT;

  // In a chat of two, there is only one other writer.
  return seat.isPresent ? createPresent(seat.value.card) : contact.card;
}

/**
 * Leaves out the rooms.
 *
 * @param contacts The buddies and the rooms.
 * @returns The people.
 */
function listPeople(contacts: readonly StoredContact[]): readonly StoredContact[] {

  // The server knows nothing about rooms.
  return contacts.filter((contact) => !contact.room.isPresent);
}

/**
 * Brings names into the form of the server.
 *
 * @param people People with names.
 * @returns The names in lower case.
 */
function normalizeNames(people: readonly Pick<StoredContact, "screenName">[]): readonly string[] {

  // Capital letters make no difference.
  return people.map((person) => normalizeScreenName(person.screenName));
}

/**
 * Lists everybody whom the server should watch.
 *
 * @param contacts The buddies and the rooms.
 * @returns The names in lower case. They can repeat.
 */
function listWatchedNames(contacts: readonly StoredContact[]): readonly string[] {

  // A room is no person, but people sit in it.
  return normalizeNames([...listPeople(contacts), ...listNeighbours(contacts)]);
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

  /** Opens chat rooms and keeps them. */
  readonly roomKeeper: RoomKeeper;

  /** Looks after the deposit of the own node. */
  readonly depositKeeper: DepositKeeper;

  /** Keeps photos and files. */
  private readonly fileKeeper: FileKeeper;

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

  /** Everybody whom the server watches. */
  private readonly watchedNames = new Set<string>();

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
    this.contactBook = new ContactBook(this.identity.keyCard, state, { handleChange: () => this.scheduleSaving(), handleConversationChange: host.handleConversationChange });

    // Prepare the way through IRC.
    this.courier = new Courier(this.identity, this.contactBook, host.sendNotice, { ...host, handleNewCard: () => this.postman.requestReading() }, host.doorPause);

    // Everything about rooms has a place of its own.
    this.roomKeeper = new RoomKeeper(screenName, this.identity.keyCard, this.contactBook, { deliverMessage: (name, message) => this.deliverMessage(name, message), handleNotice: host.handleNotice });

    // Prepare the way to Incordex.
    this.archiveClient = new ArchiveClient(this.identity, new NodeConnection({ host: settings.nodeHost, port: settings.nodePort }, host.findNearNode));

    // Photos and files take another way than words.
    this.fileKeeper = new FileKeeper(files, this.archiveClient);

    // A computer without contacts gets everything from Incordex first.
    this.postman = new Postman(this.identity, this.archiveClient, this.contactBook, state.contacts.length === EMPTY_LENGTH, {
      ...host,
      readOwnFile: ({ identifier, secret }) => this.fileKeeper.readCopy(identifier, secret),
      handleNewMessages: (name, newMessages) => this.courier.processNewMessages(normalizeScreenName(name), newMessages),
    });

    // The deposit is paid out of the postage.
    this.depositKeeper = new DepositKeeper({ ...host, ownerName: screenName, secretKey: this.identity.nodeSecretKey, client: this.archiveClient, postman: this.postman });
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

    // A new connection knows nobody.
    this.watchedNames.clear();

    // The server reports who is online.
    this.watchNewPeople();
  }

  /**
   * Starts to watch everybody who has become known since the last time. Buddies can come back with the diary, and rooms can grow.
   *
   * @returns Nothing.
   */
  private watchNewPeople(): void {

    // Leave out everybody who is watched already.
    const newNames = this.selectUnwatched(listWatchedNames(this.contactBook.readState().contacts));

    // Most changes bring nobody new.
    if (newNames.size > EMPTY_LENGTH) {

      // Remember them first, because the greeting can change the book.
      this.noteWatched(newNames);

      // Ask the server for all of them together.
      this.host.watchPeople(Array.from(newNames));

      // Somebody can be online already, for example a stranger who becomes a neighbour.
      this.greetEverybody(newNames);

      // There may be pages from the time before.
      this.postman.requestReading();
    }
  }

  /**
   * Selects the names that the server does not watch yet.
   *
   * @param names The names.
   * @returns The new ones, each once.
   */
  private selectUnwatched(names: readonly string[]): ReadonlySet<string> {

    // A set leaves out repeated names.
    return new Set(names.filter((name) => !this.watchedNames.has(name)));
  }

  /**
   * Remembers whom the server watches.
   *
   * @param names The names.
   * @returns Nothing.
   */
  private noteWatched(names: ReadonlySet<string>): void {

    // The order does not matter.
    names.forEach((name) => this.watchedNames.add(name));
  }

  /**
   * Shows the key card to everybody who is online.
   *
   * @param names The names.
   * @returns Nothing.
   */
  private greetEverybody(names: ReadonlySet<string>): void {

    // The others are greeted when they come.
    names.forEach((name) => this.greetIfOnline(name));
  }

  /**
   * Shows the key card to somebody who is online.
   *
   * @param accountName The name in lower case.
   * @returns Nothing.
   */
  private greetIfOnline(accountName: string): void {

    // Nobody else can hear it.
    if (this.courier.isOnline(accountName)) {

      // Ask for the other card.
      this.courier.sendCard(accountName, "card");
    }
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

    // The person sits in chat rooms with the new key too.
    this.roomKeeper.replaceSeatCards(screenName);

    // The new key has new lanes, so reading and writing start over.
    this.contactBook.changeContactInDiary(screenName, (contact) =>
      contact.offeredCard.isPresent ? { ...contact, card: contact.offeredCard, pairSecret: ABSENT, offeredCard: ABSENT, ownPageCount: FIRST_PAGE, buddyPageCount: FIRST_PAGE } : contact,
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
   * Sends a photo or a file.
   *
   * @param screenName The receiver.
   * @param command The words and the file.
   * @returns Nothing.
   */
  sendFile(screenName: string, command: Pick<SendFileCommand, "text" | "style" | "reference" | "fileName" | "content">): void {

    // The window sends only what fits, but nobody has to rely on that.
    const fileBytes = decodePicture(command.content);

    // An empty file would never arrive.
    if (fileBytes.length === EMPTY_LENGTH || fileBytes.length > MAXIMUM_FILE_BYTE_LENGTH) {

      // Explain it.
      this.host.handleNotice("A file can have up to 4 MB, and it must not be empty.", {});

      // Send nothing.
      return;
    }

    // Every file has a key of its own.
    const secret = createFileSecret();

    // Photos have a size.
    const { width, height } = readShowableSize(fileBytes);

    // Describe the file.
    const facts = { name: cleanFileName(command.fileName), byteLength: fileBytes.length, secret, isPhoto: width > EMPTY_LENGTH, width, height };

    // The message carries the key.
    const message = createChatMessage(command.text.slice(FIRST_POSITION, MAXIMUM_TEXT_LENGTH), command.style, { kind: "file", reference: command.reference, details: encodeFileFacts(facts) });

    // The copy has to be there before the postman looks for it.
    this.fileKeeper.keepCopy(message.identifier, secret, fileBytes);

    // The postman takes one part after the other.
    this.contactBook.addWaitingFile({ identifier: message.identifier, secret, partCount: countFileParts(fileBytes.length), keptPartCount: EMPTY_LENGTH });

    // The words arrive at once.
    this.deliverMessage(screenName, message);

    // Make the well-known sound.
    this.host.handleChime("message-out");
  }

  /**
   * Finds a photo or a file from a chat.
   *
   * @param screenName The buddy.
   * @param identifier The identifier of the message.
   * @returns A promise of the facts and the bytes, or of an absent value when the file is not there yet.
   */
  async findFile(screenName: string, identifier: string): Promise<Optional<FoundFile>> {

    // Find the chat.
    const contact = this.contactBook.findContact(screenName);

    // Find the message.
    const storedMessage = contact.isPresent ? findFirst(contact.value.messages, (candidate) => candidate.message.identifier === identifier) : ABSENT;

    // Both are there, because the window shows the message.
    if (!contact.isPresent || !storedMessage.isPresent) {

      // Nobody else asks.
      return ABSENT;
    }

    // Read what the message says.
    const facts = readFileFacts(storedMessage.value.message);

    // Files lie in the cabinet of the writer.
    const writerCard = storedMessage.value.isOwn ? createPresent(this.identity.keyCard) : findWriterCard(contact.value, storedMessage.value.writerName);

    // Load the file.
    const fileBytes = facts.isPresent && writerCard.isPresent ? await this.fileKeeper.findFile(identifier, facts.value, writerCard.value) : ABSENT;

    // Return both together.
    return facts.isPresent && fileBytes.isPresent ? createPresent({ facts: facts.value, fileBytes: fileBytes.value }) : ABSENT;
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

    // Look before the message changes something.
    const contact = this.contactBook.findContact(screenName);

    // Keep it first. The postman finds it there.
    this.contactBook.addMessages(screenName, [{ message, isOwn: true, blockHeight: NO_BLOCK, writerName: NO_WRITER }]);

    // A room has many receivers.
    if (contact.isPresent && contact.value.room.isPresent) {

      // They get it at once, if possible.
      this.courier.sendRoomMessage(screenName, contact.value.room.value.seats, message);

      // Nothing else belongs to a room.
      return;
    }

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

    // Receipts can wait for the next meeting.
    this.courier.close();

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

    // The change can bring somebody new.
    this.watchNewPeople();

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
