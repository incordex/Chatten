/**
 * The courier. While buddies are online, it hands over key cards, sealed messages and sealed status texts through IRC.
 *
 * The IRC server vouches for the names, so a key card that arrives under a name belongs to that name.
 * The server never sees anything but key cards and sealed boxes.
 */

// The names, the keys and the whispers.
import { NO_BLOCK, NO_GROUP, NO_WRITER, type RoomSeat, type StoredContact, type StoredMessage } from "@chatten/account-store";
import type { Chime, TextValues } from "@chatten/desk-protocol";
import { areKeyCardsEqual, decodeKeyCard, encodeKeyCard, type Identity, type KeyCard } from "@chatten/identity";
import { type LineUrgency, normalizeScreenName } from "@chatten/irc-client";
import { type ChatMessage, decodePicture, encodePicture, NO_PICTURE } from "@chatten/messages";
import { deriveGreetingKeys, deriveRoomKeys } from "@chatten/sealing";
import {
  type AssembledWhisper,
  createFrames,
  FrameAssembler,
  type FrameKind,
  openRoomMessage,
  openWhisper,
  type PersonStatus,
  type ReceiptWhisper,
  type RoomMessageWhisper,
  sealRoomMessage,
  sealWhisper,
  type StatusWhisper,
  type WhisperContent,
} from "@chatten/whisper";
import { ABSENT, convertHexadecimalToBytes, createPresent, DecodingError, findFirst, lookUp, type Optional } from "@incordex/primitives";
import type { ContactBook } from "./contact-book.ts";
import { DoorKeeper } from "./door-keeper.ts";
import { PairKeeper } from "./pair-keeper.ts";
import { computePictureName, NO_PICTURE_NAME } from "./picture-name.ts";
import { selectWaitingMessages } from "./postman.ts";
import { findSeat, findSeatByCard, listNeighbours, selectRooms } from "./rooms.ts";
import { WarningRecord } from "./warning-record.ts";

/** The most key cards of strangers that are kept. */
const MAXIMUM_STRANGER_COUNT = 200;

/** The number of elements in an empty list. */
const EMPTY_LENGTH = 0;

/** Receipts wait this long, so that several messages share one. */
const RECEIPT_PAUSE_IN_MILLISECONDS = 400;

/** No message at all. */
const NO_IDENTIFIER = "";

/** What is known about somebody who has not sent a status. */
export const UNKNOWN_STATUS: PersonStatus = { isAway: false, awayText: "", profileText: "", warningLevel: 0 };

/** Receives what the courier learns. */
export interface CourierListener {

  /** Somebody came, went, or changed the status. */
  readonly handleChange: () => void;

  /** Something deserves a sound. */
  readonly handleChime: (chime: Chime) => void;

  /** A message has arrived. */
  readonly handleArrival: (screenName: string) => void;

  /** A key card has arrived for the first time, so there may be pages to read. */
  readonly handleNewCard: () => void;

  /** Something needs the attention of the person. */
  readonly handleNotice: (text: string, values: TextValues) => void;

  /** Somebody has come for whom the person waits. */
  readonly handleAwaited: (accountName: string) => void;

  /** A buddy types, or has stopped. */
  readonly handleTyping: (accountName: string, isTyping: boolean) => void;

  /** Pictures that still wait for their way out are useless now. */
  readonly handleUselessPictures: () => void;
}

/** Sends a line of text to somebody. */
export type NoticeSender = (accountName: string, text: string, urgency: LineUrgency) => void;

/**
 * Decides how urgent a whisper is.
 *
 * @param kind What it is about.
 * @returns The urgency.
 */
function chooseUrgency(kind: WhisperContent["kind"]): LineUrgency {

  // Everything that a person has written goes first.
  switch (kind) {
    case "typing":
      return "fleeting";
    case "status":
    case "receipt":
    case "picture-name":
    case "picture-request":
      return "status";
    case "picture":
      return "picture";
    default:
      return "message";
  }
}

/**
 * Tells whether a whisper may use keys that a later quantum computer could find out.
 *
 * @param kind What it is about.
 * @returns True for the way to better keys, for the status, and for room messages, which have a box of their own.
 */
function isGreeting(kind: WhisperContent["kind"]): boolean {

  // Everything that a person has written to somebody waits for better keys.
  switch (kind) {
    case "key-request":
    case "long-key":
    case "locked-secret":
    case "room-message":
    case "status":
      return true;
    default:
      return false;
  }
}

/**
 * Lists the messages that people can see as lines.
 *
 * @param messages The messages.
 * @returns Their identifiers.
 */
function listVisibleIdentifiers(messages: readonly StoredMessage[]): readonly string[] {

  // A reaction belongs to another line, and nobody has to hurry because somebody came to a room.
  return messages.flatMap(({ message }) => (message.kind === "reaction" || message.kind === "room" ? [] : [message.identifier]));
}

/**
 * Reads a key card from another person.
 *
 * @param content The bytes.
 * @returns The card, or an absent value when the bytes make no sense.
 */
function readForeignCard(content: Uint8Array): Optional<KeyCard> {

  // Anybody can send nonsense.
  try {

    // Decode the card.
    return createPresent(decodeKeyCard(content));
  } catch (failure) {

    // Every other error is a problem of this program.
    if (!(failure instanceof DecodingError)) {

      // Do not hide it.
      throw failure;
    }

    // Ignore the card.
    return ABSENT;
  }
}

/** Talks to buddies who are online. */
export class Courier {

  /** The person. */
  private readonly identity: Identity;

  /** The people and the messages. */
  private readonly contactBook: ContactBook;

  /** Sends lines through the current connection. */
  private readonly sendNotice: NoticeSender;

  /** Receives what the courier learns. */
  private readonly listener: CourierListener;

  /** Puts long whispers together. */
  private readonly frameAssembler = new FrameAssembler();

  /** Who is online. */
  private readonly onlineNames = new Set<string>();

  /** Agrees on a second secret with everybody. */
  private readonly pairKeeper: PairKeeper;

  /** Decides whom the list shows. */
  private readonly doorKeeper: DoorKeeper;

  /** The newest status of each person. */
  private readonly statusWhispers = new Map<string, StatusWhisper>();

  /** The key cards of people who are not in the book. */
  private readonly strangerCards = new Map<string, KeyCard>();

  /** How people spell their own names, by the name in lower case. */
  private readonly spelledNames = new Map<string, string>();

  /** Who got the current picture since they came online. A second request would only cost time. */
  private readonly suppliedNames = new Set<string>();

  /** The receipts that wait, by buddy. */
  private readonly receiptTimers = new Map<string, NodeJS.Timeout>();

  /** Counts warnings. */
  private readonly warningRecord = new WarningRecord();

  /** The away message, or an empty text. */
  private awayText = "";

  /**
   * Prepares a courier.
   *
   * @param identity The person.
   * @param contactBook The people and the messages.
   * @param sendNotice Sends lines through the current connection.
   * @param listener Receives what the courier learns.
   * @param doorPause How long somebody who has vanished is still shown, in milliseconds.
   */
  constructor(identity: Identity, contactBook: ContactBook, sendNotice: NoticeSender, listener: CourierListener, doorPause: number) {

    // Keep the person.
    this.identity = identity;

    // Keep the book.
    this.contactBook = contactBook;

    // Keep the way to the server.
    this.sendNotice = sendNotice;

    // Keep the receiver.
    this.listener = listener;

    // Protect everything against a later quantum computer.
    this.pairKeeper = new PairKeeper(identity, contactBook, {
      findCard: (accountName) => this.findCard(accountName),
      sendGreeting: (accountName, content) => this.sendGreeting(accountName, content),
      handleAgreement: (accountName) => this.processAgreement(accountName),
    });

    // Let doors close slowly.
    this.doorKeeper = new DoorKeeper(doorPause, (accountName, isOpen, isQuiet) => this.processDoor(accountName, isOpen, isQuiet));
  }

  /**
   * Tells whether somebody is online.
   *
   * @param screenName The screen name.
   * @returns True when the person can be reached at once.
   */
  isOnline(screenName: string): boolean {

    // The server reports names in one form.
    return this.onlineNames.has(normalizeScreenName(screenName));
  }

  /**
   * Tells whether the buddy list shows somebody as online. This lasts a little longer than the truth.
   *
   * @param screenName The screen name.
   * @returns True until the door is closed.
   */
  isShownOnline(screenName: string): boolean {

    // The keeper knows names in one form.
    return this.doorKeeper.isShown(normalizeScreenName(screenName));
  }

  /**
   * Reads the newest status of somebody.
   *
   * @param screenName The screen name.
   * @returns The status.
   */
  readStatus(screenName: string): PersonStatus {

    // Look for a status that the person has sent.
    const statusWhisper = lookUp(this.statusWhispers, normalizeScreenName(screenName));

    // Somebody with another program never sends one.
    return statusWhisper.isPresent ? statusWhisper.value.status : UNKNOWN_STATUS;
  }

  /**
   * Describes the status of the person at this computer.
   *
   * @returns The status.
   */
  readOwnStatus(): PersonStatus {

    // The profile is part of the lasting state.
    return {
      isAway: this.awayText.length > EMPTY_LENGTH,
      awayText: this.awayText,
      profileText: this.contactBook.readState().profileText,
      warningLevel: this.warningRecord.computeLevel(),
    };
  }

  /**
   * Leaves the computer, or comes back.
   *
   * @param awayText The away message, or an empty text.
   * @returns Nothing.
   */
  changeAwayText(awayText: string): void {

    // Keep the text.
    this.awayText = awayText;

    // Tell everybody.
    this.broadcastStatus();
  }

  /**
   * Sends the own status to all buddies who are online.
   *
   * @returns Nothing.
   */
  broadcastStatus(): void {

    // Each buddy gets a box of their own.
    this.contactBook.readState().contacts.forEach((contact) => this.sendStatus(contact));
  }

  /**
   * Tells all buddies who are online that the own picture has changed.
   *
   * @returns Nothing.
   */
  broadcastPictureName(): void {

    // Everybody may ask for the new picture.
    this.suppliedNames.clear();

    // Nobody needs the old one any more.
    this.listener.handleUselessPictures();

    // Buddies ask only for pictures that they do not have yet.
    this.sendPictureNames();
  }

  /**
   * Tells all buddies who are online which picture the person has.
   *
   * @returns Nothing.
   */
  private sendPictureNames(): void {

    // People who are offline learn it when they come back.
    this.contactBook.readState().contacts.forEach((contact) => this.sendPictureName(contact.screenName));
  }

  /**
   * Tells a buddy that the person types, or has stopped.
   *
   * @param screenName The buddy.
   * @param isTyping Whether the person types right now.
   * @returns Nothing.
   */
  sendTyping(screenName: string, isTyping: boolean): void {

    // Strangers learn nothing about the person. The sign only makes sense right now, so it is never kept.
    if (this.isAccepted(screenName)) {

      // Tell the buddy.
      this.sendWhisper(screenName, { kind: "typing", isTyping });
    }
  }

  /**
   * Forgets who is online, because the connection is lost.
   *
   * @returns Nothing.
   */
  forgetPresence(): void {

    // This was the last moment in which anything was known.
    this.noteEverybodySeen();

    // The next connection reports everybody again.
    this.onlineNames.clear();

    // The list keeps its last state.
    this.doorKeeper.freeze();

    // Pictures on their way may be lost.
    this.suppliedNames.clear();

    // So may questions about secrets.
    this.pairKeeper.forgetQuestions();

    // The buddy list changes.
    this.listener.handleChange();
  }

  /**
   * Gets ready to meet everybody again on a new connection.
   *
   * @returns Nothing.
   */
  meetEverybodyAgain(): void {

    // A second connection takes over without a gap, and lines may have got lost with the old one. Everybody counts as gone, so that both sides repeat them.
    this.forgetPresence();

    // The list waits until everybody is seen again.
    this.doorKeeper.settle();
  }

  /**
   * Processes the news that somebody came or went.
   *
   * @param accountName The person.
   * @param isOnline Whether the person came.
   * @returns Nothing.
   */
  processPresence(accountName: string, isOnline: boolean): void {

    // Servers can repeat themselves.
    if (this.onlineNames.has(accountName) !== isOnline) {

      // Remember the change.
      this.noteChangedPresence(accountName, isOnline);
    }
  }

  /**
   * Processes a line from somebody whose name the server has confirmed.
   *
   * @param senderName The person, spelled as they like it.
   * @param text The line.
   * @returns Nothing.
   */
  processNotice(senderName: string, text: string): void {

    // Names are compared in lower case.
    const accountName = normalizeScreenName(senderName);

    // Look for the sender in the book.
    const contact = this.contactBook.findContact(accountName);

    // Blocked people are not heard.
    if (contact.isPresent && contact.value.isBlocked) {

      // Drop the line.
      return;
    }

    // Long whispers arrive in several lines.
    const whisper = this.frameAssembler.addFrame(accountName, text);

    // Wait until the whisper is complete.
    if (whisper.isPresent) {

      // Keep the capital letters for the buddy list.
      this.rememberSpelling(accountName, senderName);

      // Go on with the whole whisper.
      this.processWhisper(accountName, whisper.value);
    }
  }

  /**
   * Remembers how somebody spells their own name.
   *
   * @param accountName The name in lower case.
   * @param senderName The name as the person spells it.
   * @returns Nothing.
   */
  private rememberSpelling(accountName: string, senderName: string): void {

    // A flood of strangers must not fill the memory.
    if (this.spelledNames.size >= MAXIMUM_STRANGER_COUNT) {

      // Start over.
      this.spelledNames.clear();
    }

    // Keep the spelling.
    this.spelledNames.set(accountName, senderName);
  }

  /**
   * Spells a name as its owner likes it.
   *
   * @param accountName The name in lower case.
   * @returns The name for people to read.
   */
  private spellName(accountName: string): string {

    // Names that were never seen stay in lower case.
    return this.spelledNames.get(accountName) ?? accountName;
  }

  /**
   * Sends a message to a buddy who is online.
   *
   * @param screenName The buddy.
   * @param message The message.
   * @returns Nothing.
   */
  sendMessage(screenName: string, message: ChatMessage): void {

    // The buddy may answer with a warning.
    this.warningRecord.noteSentMessage(normalizeScreenName(screenName));

    // Without a connection or a card, Incordex carries the message alone.
    this.sendWhisper(screenName, { kind: "message", message });
  }

  /**
   * Warns a buddy.
   *
   * @param screenName The buddy.
   * @returns True when the warning was fair and could be sent.
   */
  sendWarning(screenName: string): boolean {

    // Each warning needs a message of the buddy.
    const isPossible = this.isOnline(screenName) && this.warningRecord.giveWarning(normalizeScreenName(screenName));

    // Send the warning only when it counts.
    if (isPossible) {

      // The buddy raises the level.
      this.sendWhisper(screenName, { kind: "warning", sentAt: Date.now() });
    }

    // The window tells the person.
    return isPossible;
  }

  /**
   * Shows the own key card to somebody.
   *
   * @param accountName The person.
   * @param kind Whether an answer is wanted.
   * @returns Nothing.
   */
  sendCard(accountName: string, kind: FrameKind): void {

    // The card contains only public keys.
    this.sendFrames(accountName, createFrames(kind, encodeKeyCard(this.identity.keyCard)), "message");
  }

  /**
   * Remembers that somebody came or went.
   *
   * @param accountName The person.
   * @param isOnline Whether the person came.
   * @returns Nothing.
   */
  private noteChangedPresence(accountName: string, isOnline: boolean): void {

    // Both directions have a consequence.
    if (isOnline) {

      // The person is here.
      this.onlineNames.add(accountName);

      // Open the door, if it is not open yet.
      this.doorKeeper.welcome(accountName);

      // Greet the person.
      this.greet(accountName);
    } else {

      // The person is gone.
      this.onlineNames.delete(accountName);

      // The door closes a little later.
      this.doorKeeper.letGo(accountName);

      // The picture may have to be sent again.
      this.suppliedNames.delete(accountName);

      // Nobody answers questions any more.
      this.pairKeeper.forgetQuestion(accountName);

      // Remember when the person was here.
      this.noteLastSeen(accountName);
    }

    // The buddy list changes.
    this.listener.handleChange();
  }

  /**
   * Processes a door that opens or closes in the buddy list.
   *
   * @param accountName The person.
   * @param isOpen Whether the person came.
   * @param isQuiet Whether this is only news after an own gap.
   * @returns Nothing.
   */
  private processDoor(accountName: string, isOpen: boolean, isQuiet: boolean): void {

    // Only people on the buddy list are worth a sound.
    if (!isQuiet && this.isBuddy(accountName) && !this.isMuted(accountName)) {

      // A door opens or closes.
      this.listener.handleChime(isOpen ? "door-open" : "door-close");
    }

    // Both directions have a consequence.
    if (isOpen) {

      // Somebody may have waited for this.
      this.announceAwaited(accountName);
    } else {

      // The old status says nothing about the next visit.
      this.statusWhispers.delete(accountName);
    }

    // The buddy list changes.
    this.listener.handleChange();
  }

  /**
   * Notes that somebody was here a moment ago.
   *
   * @param accountName The person.
   * @returns Nothing.
   */
  private noteLastSeen(accountName: string): void {

    // Strangers have no place for it.
    if (this.contactBook.findContact(accountName).isPresent) {

      // Only this computer remembers it.
      this.contactBook.changeContact(accountName, (contact) => ({ ...contact, lastSeenAt: Date.now() }));
    }
  }

  /**
   * Notes that everybody who is online was here a moment ago, because the person leaves.
   *
   * @returns Nothing.
   */
  noteEverybodySeen(): void {

    // The list says so at the next start.
    this.onlineNames.forEach((accountName) => this.noteLastSeen(accountName));
  }

  /**
   * Tells the person that somebody has come for whom they wait.
   *
   * @param accountName The person who came.
   * @returns Nothing.
   */
  private announceAwaited(accountName: string): void {

    // Look into the book.
    const contact = this.contactBook.findContact(accountName);

    // Nobody waits most of the time.
    if (contact.isPresent && contact.value.isAwaited) {

      // Once is enough.
      this.contactBook.changeContact(accountName, (oldContact) => ({ ...oldContact, isAwaited: false }));

      // Tell the person.
      this.listener.handleAwaited(accountName);
    }
  }

  /**
   * Tells whether somebody has to be quiet.
   *
   * @param accountName The person.
   * @returns True when the person wants no sounds.
   */
  private isMuted(accountName: string): boolean {

    // Look into the book.
    const contact = this.contactBook.findContact(accountName);

    // Strangers cannot be muted.
    return contact.isPresent && contact.value.isMuted;
  }

  /**
   * Tells whether the person wants to talk to somebody.
   *
   * @param screenName The person.
   * @returns False for strangers who wrote first.
   */
  private isAccepted(screenName: string): boolean {

    // Look into the book.
    const contact = this.contactBook.findContact(screenName);

    // Somebody who is not in the book has no chat at all.
    return contact.isPresent && contact.value.isAccepted;
  }

  /**
   * Starts to share signs and pictures with a stranger, because the person wants to talk.
   *
   * @param screenName The person.
   * @returns Nothing.
   */
  acceptPerson(screenName: string): void {

    // Most people are accepted already.
    if (!this.isAccepted(screenName)) {

      // Remember it on all computers.
      this.contactBook.changeContactInDiary(screenName, (contact) => ({ ...contact, isAccepted: true }));

      // Show the own picture.
      this.sendPictureName(screenName);

      // Ask for the other one.
      this.sendWhisper(screenName, { kind: "picture-request" });

      // The writer learns that the messages have arrived.
      this.scheduleReceipt(normalizeScreenName(screenName));
    }
  }

  /**
   * Tells whether somebody is on the buddy list.
   *
   * @param accountName The person.
   * @returns True when the person has a group.
   */
  private isBuddy(accountName: string): boolean {

    // Look into the book.
    const contact = this.contactBook.findContact(accountName);

    // People without a group only wrote a message.
    return contact.isPresent && contact.value.groupName !== NO_GROUP;
  }

  /**
   * Greets somebody who came online.
   *
   * @param accountName The person.
   * @returns Nothing.
   */
  private greet(accountName: string): void {

    // Look into the book.
    const contact = this.contactBook.findContact(accountName);

    // Blocked people are not greeted, but people from the same chat room are.
    if (contact.isPresent ? !contact.value.isBlocked : this.findNeighbourCard(accountName).isPresent) {

      // The answer brings the key card and starts everything else.
      this.sendCard(accountName, "card");
    }
  }

  /**
   * Processes a complete whisper.
   *
   * @param accountName The person who sent it.
   * @param whisper The whisper.
   * @returns Nothing.
   */
  private processWhisper(accountName: string, whisper: AssembledWhisper): void {

    // Sealed boxes need a key card that was shown before.
    if (whisper.kind === "sealed") {

      // Open the box.
      this.processSealedWhisper(accountName, whisper.content);
    } else {

      // Read the card.
      const card = readForeignCard(whisper.content);

      // Ignore nonsense.
      if (card.isPresent) {

        // Remember the card.
        this.processCard(accountName, card.value, whisper.kind === "card");
      }
    }
  }

  /**
   * Processes a key card.
   *
   * @param accountName The person who showed it.
   * @param card The card.
   * @param isAnswerWanted Whether the person wants to see the own card.
   * @returns Nothing.
   */
  private processCard(accountName: string, card: KeyCard, isAnswerWanted: boolean): void {

    // Whoever shows a card is online.
    this.processPresence(accountName, true);

    // Show the own card, which the other side needs to open what follows.
    if (isAnswerWanted) {

      // An answer never asks for another answer.
      this.sendCard(accountName, "reply");
    }

    // Look into the book.
    const contact = this.contactBook.findContact(accountName);

    // Strangers are remembered only for a while.
    if (!contact.isPresent) {

      // A stranger becomes a contact with the first message.
      this.rememberStranger(accountName, card);
    } else if (!contact.value.card.isPresent) {

      // Trust the first card.
      this.trustFirstCard(contact.value, card);
    } else if (!areKeyCardsEqual(contact.value.card.value, card)) {

      // Somebody else could be behind the name now.
      this.noteDifferentCard(contact.value, card);
    } else {

      // Both sides know each other, so an earlier doubt is settled.
      this.contactBook.changeContact(contact.value.screenName, (oldContact) => ({ ...oldContact, offeredCard: ABSENT }));

      // Go on where the last visit ended.
      this.welcomeBack(contact.value);
    }

    // The person may have missed something in a chat room.
    this.sendWaitingRoomMessages(accountName);
  }

  /**
   * Remembers the card of a stranger.
   *
   * @param accountName The stranger.
   * @param card The card.
   * @returns Nothing.
   */
  private rememberStranger(accountName: string, card: KeyCard): void {

    // A flood of strangers must not fill the memory.
    if (this.strangerCards.size >= MAXIMUM_STRANGER_COUNT) {

      // Start over.
      this.strangerCards.clear();
    }

    // Keep the card.
    this.strangerCards.set(accountName, card);

    // Strangers can see the status too, as in the original messenger.
    this.sendSealed(accountName, card, this.createStatusWhisper());
  }

  /**
   * Trusts the first card of a contact.
   *
   * @param contact The contact.
   * @param card The card.
   * @returns Nothing.
   */
  private trustFirstCard(contact: StoredContact, card: KeyCard): void {

    // The card also belongs into the diary.
    this.contactBook.changeContactInDiary(contact.screenName, (oldContact) => ({ ...oldContact, card: createPresent(card) }));

    // There may be pages from the time before.
    this.listener.handleNewCard();

    // Messages can have waited for the card.
    this.welcomeBack({ ...contact, card: createPresent(card) });
  }

  /**
   * Notes that somebody shows a different card than before.
   *
   * @param contact The contact.
   * @param card The different card.
   * @returns Nothing.
   */
  private noteDifferentCard(contact: StoredContact, card: KeyCard): void {

    // Tell the person only once for each card.
    if (!contact.offeredCard.isPresent || !areKeyCardsEqual(contact.offeredCard.value, card)) {

      // The person decides.
      this.contactBook.changeContact(contact.screenName, (oldContact) => ({ ...oldContact, offeredCard: createPresent(card) }));

      // Explain what to do.
      this.listener.handleNotice("{name} signed on with a different key. Open their Buddy Info before you write to them.", { name: contact.screenName });
    }
  }

  /**
   * Goes on where the last visit of a buddy ended.
   *
   * @param contact The buddy.
   * @returns Nothing.
   */
  private welcomeBack(contact: StoredContact): void {

    // Everything else waits until both have a second secret.
    if (this.pairKeeper.requestSecret(normalizeScreenName(contact.screenName))) {

      // Send what the buddy may have missed.
      this.repeatEverything(contact);
    }
  }

  /**
   * Goes on after both sides have agreed on a second secret.
   *
   * @param accountName The person.
   * @returns Nothing.
   */
  private processAgreement(accountName: string): void {

    // Look into the book.
    const contact = this.contactBook.findContact(accountName);

    // A stranger writes first.
    if (contact.isPresent) {

      // Now the pages can be found.
      this.listener.handleNewCard();

      // The other side may have missed what was sealed with the secret.
      this.repeatEverything(contact.value);

      // The window does not say any more that the two have never met.
      this.listener.handleChange();
    }
  }

  /**
   * Sends everything that a buddy may have missed.
   *
   * @param contact The buddy.
   * @returns Nothing.
   */
  private repeatEverything(contact: StoredContact): void {

    // Send the status.
    this.sendStatus(contact);

    // Messages without a block may not be readable for the buddy yet.
    this.sendWaitingMessages(contact);

    // The picture is less urgent.
    this.sendPictureName(contact.screenName);

    // The buddy may have missed the last receipt.
    this.scheduleReceipt(normalizeScreenName(contact.screenName));
  }

  /**
   * Sends messages that are not on Incordex yet.
   *
   * @param contact The buddy.
   * @returns Nothing.
   */
  private sendWaitingMessages(contact: StoredContact): void {

    // The buddy recognizes messages that arrive twice.
    selectWaitingMessages(contact).forEach((storedMessage) => this.sendWhisper(contact.screenName, { kind: "message", message: storedMessage.message }));
  }

  /**
   * Processes a sealed box.
   *
   * @param accountName The person who sent it.
   * @param box The box.
   * @returns Nothing.
   */
  private processSealedWhisper(accountName: string, box: Uint8Array): void {

    // Find the card of the sender.
    const card = this.findCard(accountName);

    // Without a card, the box stays closed.
    if (card.isPresent) {

      // Try the keys of both kinds.
      this.openSealedWhisper(accountName, card.value, box);
    }
  }

  /**
   * Opens a sealed box.
   *
   * @param accountName The person who sent it.
   * @param card The card of the person.
   * @param box The box.
   * @returns Nothing.
   */
  private openSealedWhisper(accountName: string, card: KeyCard, box: Uint8Array): void {

    // Most boxes need the second secret.
    const keys = this.pairKeeper.findKeys(accountName, card);

    // Try it first.
    const content = keys.isPresent ? openWhisper(keys.value, card, box) : ABSENT;

    // Greetings use the keys of the cards alone.
    const greeting = content.isPresent ? ABSENT : openWhisper(deriveGreetingKeys(this.identity, card), card, box);

    // Everything else is refused when it comes with the weaker keys.
    if (content.isPresent) {

      // Go on with the content.
      this.processContent(accountName, card, content.value);
    } else if (greeting.isPresent && isGreeting(greeting.value.kind)) {

      // Go on with the greeting.
      this.processContent(accountName, card, greeting.value);
    } else if (!keys.isPresent) {

      // The other side has the secret already. Ask for it, and the message comes again.
      this.pairKeeper.requestSecret(accountName);
    }
  }

  /**
   * Finds the card of a person.
   *
   * @param accountName The person.
   * @returns The card, or an absent value.
   */
  private findCard(accountName: string): Optional<KeyCard> {

    // Look into the book first.
    const contact = this.contactBook.findContact(accountName);

    // A buddy whom the person has never met online can sit in the same room.
    const knownCard = contact.isPresent && contact.value.card.isPresent ? contact.value.card : this.findNeighbourCard(accountName);

    // Strangers have a list of their own. Somebody who was just added is still there, and goes on without a gap.
    return knownCard.isPresent ? knownCard : lookUp(this.strangerCards, accountName);
  }

  /**
   * Processes the content of a box.
   *
   * @param accountName The person who sent it.
   * @param card The card of the person.
   * @param content The content.
   * @returns Nothing.
   */
  private processContent(accountName: string, card: KeyCard, content: WhisperContent): void {

    // Each kind has its own consequence.
    switch (content.kind) {
      case "message":
        this.processMessage(accountName, card, content.message);
        break;
      case "room-message":
        this.processRoomMessage(card, content);
        break;
      case "receipt":
        this.processReceipt(accountName, content);
        break;
      case "status":
        this.processStatus(accountName, content);
        break;
      case "warning":
        this.processWarning(accountName);
        break;
      case "typing":
        this.processTyping(accountName, content.isTyping);
        break;
      case "picture-name":
        this.processPictureName(accountName, content.pictureName);
        break;
      case "picture-request":
        this.supplyPicture(accountName);
        break;
      case "picture":
        this.processPicture(accountName, encodePicture(content.pictureBytes));
        break;
      case "key-request":
        this.pairKeeper.showLongKey(accountName);
        break;
      case "long-key":
        this.pairKeeper.processLongKey(accountName, card, content.publicKey);
        break;
      case "locked-secret":
        this.pairKeeper.processLockedSecret(accountName, card, content.lockedSecret);
        break;
    }
  }

  /**
   * Processes a message.
   *
   * @param accountName The person who wrote it.
   * @param card The card of the person.
   * @param message The message.
   * @returns Nothing.
   */
  private processMessage(accountName: string, card: KeyCard, message: ChatMessage): void {

    // The first message turns a stranger into a contact.
    if (!this.contactBook.findContact(accountName).isPresent) {

      // Keep the card, so that the pages of the stranger can be found.
      this.contactBook.changeContactInDiary(this.spellName(accountName), (contact) => ({ ...contact, card: createPresent(card), isAccepted: false }));

      // Keep the second secret too, because the pages need both.
      this.pairKeeper.keepSecret(accountName, card);

      // There may be more pages.
      this.listener.handleNewCard();
    }

    // The message is what the person was typing. It can also arrive over Incordex first, so the sign ends here in any case.
    this.processTyping(accountName, false);

    // The person may answer with a warning.
    this.warningRecord.noteReceivedMessage(accountName);

    // Add the message, unless it was known already.
    const newMessages = this.contactBook.addMessages(accountName, [{ message, isOwn: false, blockHeight: NO_BLOCK, writerName: NO_WRITER }]);

    // Repeated messages make no sound.
    this.processNewMessages(accountName, newMessages);
  }

  /**
   * Processes a message of a chat room.
   *
   * @param card The card of the writer.
   * @param whisper The room and the message.
   * @returns Nothing.
   */
  private processRoomMessage(card: KeyCard, whisper: RoomMessageWhisper): void {

    // Without an invitation, there is no such room here.
    const contact = this.contactBook.findContact(whisper.roomName);

    // Only people with a seat can speak.
    const seat = contact.isPresent ? findSeatByCard(contact.value, card) : ABSENT;

    // Whoever has left does not listen any more.
    if (contact.isPresent && contact.value.room.isPresent && !contact.value.room.value.hasLeft && seat.isPresent) {

      // Open the box with the keys of the room.
      const message = openRoomMessage(deriveRoomKeys(convertHexadecimalToBytes(contact.value.room.value.secret)), card, whisper);

      // Hand over the message.
      this.addRoomMessage(whisper.roomName, seat.value, message);
    }
  }

  /**
   * Adds a message to a chat room.
   *
   * @param roomName The room.
   * @param seat The writer.
   * @param message The message, or an absent value for a box that stayed closed.
   * @returns Nothing.
   */
  private addRoomMessage(roomName: string, seat: RoomSeat, message: Optional<ChatMessage>): void {

    // Somebody could send nonsense.
    if (message.isPresent) {

      // Add the message, unless it was known already.
      const newMessages = this.contactBook.addMessages(roomName, [{ message: message.value, isOwn: false, blockHeight: NO_BLOCK, writerName: seat.screenName }]);

      // Repeated messages make no sound.
      this.processNewMessages(roomName, newMessages);
    }
  }

  /**
   * Sends a message to everybody in a chat room who is online.
   *
   * @param roomName The room.
   * @param seats Everybody else in the room.
   * @param message The message.
   * @returns Nothing.
   */
  sendRoomMessage(roomName: string, seats: readonly RoomSeat[], message: ChatMessage): void {

    // Everybody gets a box of their own, so nobody can pretend to be somebody else.
    seats.forEach((seat) => this.sendToSeat(seat, roomName, message));
  }

  /**
   * Sends a message to somebody in a chat room.
   *
   * @param seat The person.
   * @param roomName The room.
   * @param message The message.
   * @returns Nothing.
   */
  private sendToSeat(seat: RoomSeat, roomName: string, message: ChatMessage): void {

    // The person can also be a buddy.
    const contact = this.contactBook.findContact(seat.screenName);

    // The room has the keys.
    const room = this.contactBook.findContact(roomName);

    // Incordex carries the message to everybody else.
    if (room.isPresent && room.value.room.isPresent && !seat.hasLeft && this.isOnline(seat.screenName) && !(contact.isPresent && contact.value.isBlocked)) {

      // Two people in a room may never have met, so the keys of the room protect the message.
      const content = sealRoomMessage(deriveRoomKeys(convertHexadecimalToBytes(room.value.room.value.secret)), this.identity.keyCard, roomName, message);

      // The card came with the invitation.
      this.sendSealed(normalizeScreenName(seat.screenName), seat.card, content);
    }
  }

  /**
   * Sends the room messages that are not on Incordex yet to somebody who has just come.
   *
   * @param accountName The person.
   * @returns Nothing.
   */
  private sendWaitingRoomMessages(accountName: string): void {

    // Look into every room.
    selectRooms(this.contactBook.readState().contacts).forEach((contact) => this.repeatRoomMessages(contact, accountName));
  }

  /**
   * Sends the waiting messages of one room to one person.
   *
   * @param contact The room.
   * @param accountName The person.
   * @returns Nothing.
   */
  private repeatRoomMessages(contact: StoredContact, accountName: string): void {

    // Find out whether the person sits there.
    const seat = contact.room.isPresent ? findSeat(contact.room.value.seats, accountName) : ABSENT;

    // Most people do not.
    if (seat.isPresent) {

      // Send all of them.
      this.sendAllToSeat(seat.value, contact.screenName, selectWaitingMessages(contact));
    }
  }

  /**
   * Sends several room messages to one person.
   *
   * @param seat The person.
   * @param roomName The room.
   * @param storedMessages The messages.
   * @returns Nothing.
   */
  private sendAllToSeat(seat: RoomSeat, roomName: string, storedMessages: readonly StoredMessage[]): void {

    // Messages that arrive twice are recognized.
    storedMessages.forEach(({ message }) => this.sendToSeat(seat, roomName, message));
  }

  /**
   * Finds the card of somebody who sits in the same room.
   *
   * @param accountName The person.
   * @returns The card, or an absent value.
   */
  private findNeighbourCard(accountName: string): Optional<KeyCard> {

    // The card came with the invitation.
    const seat = findSeat(listNeighbours(this.contactBook.readState().contacts), accountName);

    // Most people are no neighbours.
    return seat.isPresent ? createPresent(seat.value.card) : ABSENT;
  }

  /**
   * Goes on after messages of a buddy have arrived, over IRC or from Incordex.
   *
   * @param accountName The buddy.
   * @param newMessages The messages that were not known before.
   * @returns Nothing.
   */
  processNewMessages(accountName: string, newMessages: readonly StoredMessage[]): void {

    // Reactions are quiet.
    const visibleIdentifiers = listVisibleIdentifiers(newMessages);

    // Remember what the person has not seen yet.
    if (visibleIdentifiers.length > EMPTY_LENGTH) {

      // Keep the identifiers.
      this.contactBook.changeContact(accountName, (contact) => ({ ...contact, unreadIdentifiers: [...contact.unreadIdentifiers, ...visibleIdentifiers] }));

      // Open the window and ring the bell.
      this.listener.handleArrival(accountName);
    }

    // The writer wants to know.
    this.scheduleReceipt(accountName);
  }

  /**
   * Notes that the person has seen a chat.
   *
   * @param screenName The buddy.
   * @param isBuddyTold Whether the buddy may know.
   * @returns Nothing.
   */
  noteReading(screenName: string, isBuddyTold: boolean): void {

    // The newest message of the buddy counts for all before.
    const newestIdentifier = this.findNewestMessage(screenName);

    // Nothing is unread any more.
    this.contactBook.changeContact(screenName, (contact) => ({ ...contact, unreadIdentifiers: [], reportedIdentifier: isBuddyTold ? newestIdentifier : contact.reportedIdentifier }));

    // Tell the buddy.
    this.scheduleReceipt(normalizeScreenName(screenName));
  }

  /**
   * Finds the newest message of a buddy.
   *
   * @param screenName The buddy.
   * @returns Its identifier, or an empty text.
   */
  private findNewestMessage(screenName: string): string {

    // Look for the buddy.
    const contact = this.contactBook.findContact(screenName);

    // Look from the end.
    const newestMessage = contact.isPresent ? findFirst(contact.value.messages.toReversed(), (storedMessage) => !storedMessage.isOwn) : ABSENT;

    // A new buddy has not written yet.
    return newestMessage.isPresent ? newestMessage.value.message.identifier : NO_IDENTIFIER;
  }

  /**
   * Sends a receipt soon. Several messages share one.
   *
   * @param accountName The buddy.
   * @returns Nothing.
   */
  private scheduleReceipt(accountName: string): void {

    // One timer for each buddy is enough.
    if (!this.receiptTimers.has(accountName)) {

      // Wait for more messages.
      this.receiptTimers.set(
        accountName,
        setTimeout(() => {

          // The next message needs a new timer.
          this.receiptTimers.delete(accountName);

          // Tell how far everything has come.
          this.sendReceipt(accountName);
        }, RECEIPT_PAUSE_IN_MILLISECONDS),
      );
    }
  }

  /**
   * Sends a receipt.
   *
   * @param accountName The buddy.
   * @returns Nothing.
   */
  private sendReceipt(accountName: string): void {

    // Look for the buddy.
    const contact = this.contactBook.findContact(accountName);

    // Read what has arrived.
    const deliveredIdentifier = this.findNewestMessage(accountName);

    // Without a message, there is nothing to tell.
    if (contact.isPresent && contact.value.isAccepted && deliveredIdentifier !== NO_IDENTIFIER) {

      // Only the buddy can read it.
      this.sendWhisper(accountName, { kind: "receipt", deliveredIdentifier, readIdentifier: contact.value.reportedIdentifier });
    }
  }

  /**
   * Notes how far the own messages have come.
   *
   * @param accountName The buddy.
   * @param receipt The receipt.
   * @returns Nothing.
   */
  private processReceipt(accountName: string, receipt: ReceiptWhisper): void {

    // Strangers have no chat.
    if (this.contactBook.findContact(accountName).isPresent) {

      // The window shows it beside the messages.
      this.contactBook.changeContact(accountName, (contact) => ({ ...contact, deliveredIdentifier: receipt.deliveredIdentifier, readIdentifier: receipt.readIdentifier }));
    }
  }

  /**
   * Stops everything that waits.
   *
   * @returns Nothing.
   */
  close(): void {

    // Nobody looks at the doors any more.
    this.doorKeeper.freeze();

    // Nobody asks any more.
    this.pairKeeper.forgetQuestions();

    // The next meeting sends them again.
    this.stopReceipts();
  }

  /**
   * Stops all receipts that wait.
   *
   * @returns Nothing.
   */
  private stopReceipts(): void {

    // Each buddy has a timer.
    this.receiptTimers.forEach((receiptTimer) => clearTimeout(receiptTimer));
  }

  /**
   * Processes a status.
   *
   * @param accountName The person.
   * @param statusWhisper The status.
   * @returns Nothing.
   */
  private processStatus(accountName: string, statusWhisper: StatusWhisper): void {

    // Look for an earlier status.
    const earlierWhisper = lookUp(this.statusWhispers, accountName);

    // An old status can arrive late.
    if (!earlierWhisper.isPresent || earlierWhisper.value.sentAt <= statusWhisper.sentAt) {

      // Keep the newest one.
      this.statusWhispers.set(accountName, statusWhisper);

      // The buddy list changes.
      this.listener.handleChange();
    }
  }

  /**
   * Processes a warning.
   *
   * @param accountName The person who warns.
   * @returns Nothing.
   */
  private processWarning(accountName: string): void {

    // Unfair warnings do not count.
    if (this.warningRecord.receiveWarning(accountName)) {

      // Tell the person.
      this.listener.handleNotice("{name} has warned you. Your warning level is now {level}%.", { name: this.spellName(accountName), level: String(this.warningRecord.computeLevel()) });

      // Everybody sees the new level.
      this.broadcastStatus();
    }
  }

  /**
   * Processes the sign that somebody types.
   *
   * @param accountName The person.
   * @param isTyping Whether the person types right now.
   * @returns Nothing.
   */
  private processTyping(accountName: string, isTyping: boolean): void {

    // Strangers have no window that could show it.
    if (this.contactBook.findContact(accountName).isPresent) {

      // Show the sign.
      this.listener.handleTyping(accountName, isTyping);
    }
  }

  /**
   * Processes the name of a picture.
   *
   * @param accountName The person with the picture.
   * @param pictureName The name, or an empty text for somebody without a picture.
   * @returns Nothing.
   */
  private processPictureName(accountName: string, pictureName: string): void {

    // Look into the book.
    const contact = this.contactBook.findContact(accountName);

    // Pictures of strangers are not kept, and a known picture is not needed twice.
    if (contact.isPresent && contact.value.isAccepted && computePictureName(contact.value.picture) !== pictureName) {

      // A person without a picture has nothing to send.
      if (pictureName === NO_PICTURE_NAME) {

        // Show the letter again.
        this.processPicture(accountName, NO_PICTURE);
      } else {

        // Ask for the new picture.
        this.sendWhisper(accountName, { kind: "picture-request" });
      }
    }
  }

  /**
   * Processes the picture of somebody.
   *
   * @param accountName The person.
   * @param picture The picture, or an empty text.
   * @returns Nothing.
   */
  private processPicture(accountName: string, picture: string): void {

    // Pictures of strangers would only fill the memory.
    if (this.contactBook.findContact(accountName).isPresent) {

      // Keep the picture, so that it is also shown while the buddy is offline.
      this.contactBook.changeContact(accountName, (contact) => ({ ...contact, picture }));
    }
  }

  /**
   * Sends the own picture to somebody who asks for it.
   *
   * @param accountName The person.
   * @returns Nothing.
   */
  private supplyPicture(accountName: string): void {

    // Read the picture.
    const { picture } = this.contactBook.readState();

    // Nobody needs the same picture twice, and strangers do not get it.
    if (picture !== NO_PICTURE && !this.suppliedNames.has(accountName) && this.isAccepted(accountName)) {

      // Remember the person.
      this.suppliedNames.add(accountName);

      // Send the picture.
      this.sendPicture(accountName, decodePicture(picture));
    }
  }

  /**
   * Sends a picture. Messages can overtake it.
   *
   * @param accountName The receiver.
   * @param pictureBytes The picture.
   * @returns Nothing.
   */
  private sendPicture(accountName: string, pictureBytes: Uint8Array): void {

    // The card seals the picture.
    const card = this.findCard(accountName);

    // Somebody who asks has shown the card before.
    if (card.isPresent) {

      // The receiver puts its lines together.
      this.sendSealed(accountName, card.value, { kind: "picture", pictureBytes });
    }
  }

  /**
   * Tells a contact which picture the person has.
   *
   * @param screenName The contact.
   * @returns Nothing.
   */
  private sendPictureName(screenName: string): void {

    // Strangers get no pictures.
    if (this.isAccepted(screenName)) {

      // The empty name tells that there is no picture any more.
      this.sendWhisper(screenName, { kind: "picture-name", pictureName: computePictureName(this.contactBook.readState().picture) });
    }
  }

  /**
   * Creates a whisper with the own status.
   *
   * @returns The whisper.
   */
  private createStatusWhisper(): StatusWhisper {

    // The time keeps the order.
    return { kind: "status", sentAt: Date.now(), status: this.readOwnStatus() };
  }

  /**
   * Sends the own status to one contact.
   *
   * @param contact The contact.
   * @returns Nothing.
   */
  private sendStatus(contact: StoredContact): void {

    // People who are offline get it when they come back.
    this.sendWhisper(contact.screenName, this.createStatusWhisper());
  }

  /**
   * Sends a whisper to a contact, if that is possible right now.
   *
   * @param screenName The contact.
   * @param content The whisper.
   * @returns Nothing.
   */
  private sendWhisper(screenName: string, content: WhisperContent): void {

    // Look into the book.
    const contact = this.contactBook.findContact(screenName);

    // A changed key card stops everything until the person has decided.
    if (contact.isPresent && contact.value.card.isPresent && !contact.value.offeredCard.isPresent && !contact.value.isBlocked && this.isOnline(screenName)) {

      // Seal and send.
      this.sendSealed(normalizeScreenName(screenName), contact.value.card.value, content);
    }
  }

  /**
   * Seals a whisper with the keys of the cards alone and sends it.
   *
   * @param accountName The receiver.
   * @param content The whisper. It must be a greeting.
   * @returns Nothing.
   */
  private sendGreeting(accountName: string, content: WhisperContent): void {

    // Find the card of the receiver.
    const card = this.findCard(accountName);

    // Whoever has left gets nothing.
    if (card.isPresent && this.isOnline(accountName)) {

      // The other side may not have the second secret yet.
      this.sendFrames(accountName, createFrames("sealed", sealWhisper(deriveGreetingKeys(this.identity, card.value), this.identity.keyCard, content)), chooseUrgency(content.kind));
    }
  }

  /**
   * Seals a whisper and sends it.
   *
   * @param accountName The receiver.
   * @param card The card of the receiver.
   * @param content The whisper.
   * @returns Nothing.
   */
  private sendSealed(accountName: string, card: KeyCard, content: WhisperContent): void {

    // Look for the better keys.
    const keys = this.pairKeeper.findKeys(accountName, card);

    // Without them, only greetings go out. Everything else waits, and is sent again when both sides have agreed.
    if (keys.isPresent) {

      // Only the receiver can open the box.
      this.sendFrames(accountName, createFrames("sealed", sealWhisper(keys.value, this.identity.keyCard, content)), chooseUrgency(content.kind));
    } else if (isGreeting(content.kind)) {

      // The other side may not have the secret either.
      this.sendGreeting(accountName, content);
    }
  }

  /**
   * Sends frames.
   *
   * @param accountName The receiver.
   * @param frames The frames.
   * @param urgency How urgent they are.
   * @returns Nothing.
   */
  private sendFrames(accountName: string, frames: readonly string[], urgency: LineUrgency): void {

    // Keep the order.
    frames.forEach((frame) => this.sendNotice(accountName, frame, urgency));
  }
}
