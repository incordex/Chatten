/**
 * The postman. It carries sealed pages to Incordex, and brings back the pages of buddies.
 *
 * It works in rounds. Each round first reads, and then sends at most one transaction. A message only counts as
 * permanent after the postman has read it back from Incordex, so nothing depends on what was sent.
 */

// The archive, the keys and the messages.
import { NO_BLOCK, NO_WRITER, type RoomRecord, type RoomSeat, type StoredContact, type StoredMessage, type WaitingFile } from "@chatten/account-store";
import { type ArchiveClient, ArchiveFailure, NO_COINS, type PageToKeep, type PostageGift } from "@chatten/archive";
import type { ArchiveState, TextValues } from "@chatten/desk-protocol";
import type { Identity, KeyCard } from "@chatten/identity";
import { type ChatMessage, decodeMessagePage, decodePicture, encodeMessagePage, encodePicture, MAXIMUM_MESSAGES_PER_PAGE, NO_PICTURE, selectFilePart } from "@chatten/messages";
import { computeSlot, deriveConversationKeys, deriveDiaryKeys, deriveFileKeys, derivePictureKeys, deriveRoomKeys, type LaneKeys, openBox, sealBytes } from "@chatten/sealing";
import { ABSENT, convertHexadecimalToBytes, createPresent, DecodingError, findFirst, lookUp, type Optional } from "@incordex/primitives";
import type { ContactBook } from "./contact-book.ts";
import { decodeDiary, encodeDiary } from "./diary.ts";
import { changeRoom, changeSeat } from "./rooms.ts";

/** The pause between two rounds. */
const ROUND_PAUSE_IN_MILLISECONDS = 2_000;

/** A page is trusted when this many blocks lie on top of it. A single block can still be replaced by another. */
const REQUIRED_BLOCKS_ON_TOP = 1;

/** After so many rounds, a transaction that nobody knows counts as lost. */
const MAXIMUM_UNKNOWN_ROUNDS = 5;

/** The most pages in one transaction. The rest waits for the next block. */
const MAXIMUM_PAGES_PER_TRANSACTION = 8;

/** Separates pages from everything else that is sealed with the same key. */
export const PAGE_PURPOSE = "chatten/page/";

/** The start of a list. */
const FIRST_POSITION = 0;

/** The distance to the next page or the next round. */
const ONE_STEP = 1;

/** The number of elements in an empty list. */
const EMPTY_LENGTH = 0;

/** The height before the first round. */
const NO_HEIGHT = 0;

/** What a postman knows about the chain. */
export interface PostmanView {

  /** What the postman is doing. */
  readonly state: ArchiveState;

  /** The height of the last block. */
  readonly blockHeight: number;

  /** The coins for postage. */
  readonly balance: bigint;

  /** The identifiers of messages that are on their way. */
  readonly postedIdentifiers: ReadonlySet<string>;
}

/** Receives what the postman finds. */
export interface PostmanListener {

  /** Something in the view has changed. */
  readonly handleChange: () => void;

  /** The messages of one chat have moved. */
  readonly handleConversationChange: (screenName: string) => void;

  /** A buddy wrote while the person was offline. */
  readonly handleNewMessages: (screenName: string, newMessages: readonly StoredMessage[]) => void;

  /** Something needs the attention of the person. */
  readonly handleNotice: (text: string, values: TextValues) => void;

  /** Reads the bytes of an own file. They are absent when the copy on this computer is gone. */
  readonly readOwnFile: (waitingFile: WaitingFile) => Optional<Uint8Array>;
}

/** A transaction on its way into a block. */
interface Shipment {

  /** The identifier of the transaction. */
  readonly transactionIdentifier: Uint8Array;

  /** The identifiers of the messages in it. */
  readonly messageIdentifiers: ReadonlySet<string>;

  /** The gifts in it, which are sent again when the transaction is lost. */
  readonly gifts: readonly PostageGift[];

  /** For how many rounds the node has not known the transaction. */
  readonly unknownRounds: number;
}

/** A lane to read. */
interface Lane {

  /** The cabinet with the pages. */
  readonly cabinetAddress: string;

  /** The keys of the lane. */
  readonly keys: LaneKeys;

  /** The public key of the writer. */
  readonly authorKey: string;

  /** The newest block that can be trusted. */
  readonly trustedHeight: number;

  /** Receives each page together with the position of the next one. */
  readonly deliverPage: (content: Optional<Uint8Array>, blockHeight: number, nextPageIndex: number) => void;
}

/** A page together with the messages on it. */
interface PreparedPage extends PageToKeep {

  /** The identifiers of the messages. */
  readonly messageIdentifiers: readonly string[];
}

/**
 * Seals a page for a certain drawer.
 *
 * @param keys The keys of the lane.
 * @param authorKey The public key of the writer.
 * @param pageIndex The position of the page.
 * @param content The readable page.
 * @returns The page with its drawer.
 */
function preparePage(keys: LaneKeys, authorKey: string, pageIndex: number, content: Uint8Array): PageToKeep {

  // Find the drawer.
  const slot = computeSlot(keys.slotKey, authorKey, pageIndex);

  // A page only opens in its own drawer.
  return { slot, sealedPage: sealBytes(keys.contentKey, content, `${PAGE_PURPOSE}${slot}`) };
}

/**
 * Selects the own messages that are not on Incordex yet.
 *
 * @param contact The buddy.
 * @returns The messages in order.
 */
export function selectWaitingMessages(contact: StoredContact): readonly StoredMessage[] {

  // The buddy takes care of the other messages.
  return contact.messages.filter((storedMessage) => storedMessage.isOwn && storedMessage.blockHeight === NO_BLOCK);
}

/**
 * Adds up what one person receives.
 *
 * @param gifts The gifts.
 * @param receiverOwner The owner hash of the receiver.
 * @returns The amount in units.
 */
function sumGiftsFor(gifts: readonly PostageGift[], receiverOwner: string): bigint {

  // Leave out what goes to others.
  return gifts.reduce((total, gift) => (gift.receiverOwner === receiverOwner ? total + gift.amount : total), NO_COINS);
}

/**
 * Takes the plain messages out of a list.
 *
 * @param storedMessages The messages with their places.
 * @returns The messages alone.
 */
function listMessages(storedMessages: readonly StoredMessage[]): readonly ChatMessage[] {

  // The place is not part of the page.
  return storedMessages.map((storedMessage) => storedMessage.message);
}

/**
 * Lists the identifiers of messages.
 *
 * @param messages The messages.
 * @returns The identifiers.
 */
function listIdentifiers(messages: readonly ChatMessage[]): readonly string[] {

  // Identifiers never repeat.
  return messages.map((message) => message.identifier);
}

/**
 * Collects the identifiers of all messages on pages.
 *
 * @param pages The pages.
 * @returns The identifiers.
 */
function collectIdentifiers(pages: readonly PreparedPage[]): ReadonlySet<string> {

  // The windows show which messages are on their way.
  return new Set(pages.flatMap((page) => page.messageIdentifiers));
}

/**
 * Adds the place to messages from a page.
 *
 * @param messages The messages.
 * @param isOwn Whether the person at this computer wrote them.
 * @param blockHeight The block with the page.
 * @param writerName Who wrote them in a chat room, or an empty text.
 * @returns The messages with their places.
 */
function addPlace(messages: readonly ChatMessage[], isOwn: boolean, blockHeight: number, writerName: string): readonly StoredMessage[] {

  // All messages of a page are in the same block.
  return messages.map((message) => ({ message, isOwn, blockHeight, writerName }));
}

/**
 * Reads the messages of an opened page.
 *
 * @param content The readable page, or an absent value when it stayed closed.
 * @returns The messages. A page that makes no sense has none.
 */
function readMessages(content: Optional<Uint8Array>): readonly ChatMessage[] {

  // A buddy with a broken program must not stop the postman.
  try {

    // Decode the page.
    return content.isPresent ? decodeMessagePage(content.value) : [];
  } catch (failure) {

    // Every other error is a problem of this program.
    if (!(failure instanceof DecodingError)) {

      // Do not hide it.
      throw failure;
    }

    // Skip the page.
    return [];
  }
}

/** Carries pages between this computer and Incordex. */
export class Postman {

  /** The person. */
  private readonly identity: Identity;

  /** Works with cabinets. */
  private readonly client: ArchiveClient;

  /** The people and the messages. */
  private readonly contactBook: ContactBook;

  /** Receives what the postman finds. */
  private readonly listener: PostmanListener;

  /** The keys of the diary. */
  private readonly diaryKeys: LaneKeys;

  /** The keys of the own pictures. */
  private readonly pictureKeys: LaneKeys;

  /** The known cabinets by the beacon that leads to them. */
  private readonly cabinetAddresses = new Map<string, string>();

  /** What the postman knows about the chain. */
  private view: PostmanView = { state: "searching", blockHeight: NO_HEIGHT, balance: NO_COINS, postedIdentifiers: new Set() };

  /** The transaction on its way. */
  private shipment: Optional<Shipment> = ABSENT;

  /** The gifts that wait for the next transaction. */
  private waitingGifts: readonly PostageGift[] = [];

  /** Whether the lanes have to be read even without a new block. */
  private isReadingDue = true;

  /** Whether the node did not answer in the last round. */
  private hasFailed = false;

  /** Whether the chain of the node was recognized since the start. */
  private isChainKnown = false;

  /** Whether arriving messages ring a bell. Old messages on a new computer do not. */
  private isBellOn: boolean;

  /** Whether the postman works. */
  private isWorking = true;

  /**
   * Prepares a postman.
   *
   * @param identity The person.
   * @param client Works with cabinets.
   * @param contactBook The people and the messages.
   * @param isNewComputer Whether this computer knows nothing yet.
   * @param listener Receives what the postman finds.
   */
  constructor(identity: Identity, client: ArchiveClient, contactBook: ContactBook, isNewComputer: boolean, listener: PostmanListener) {

    // Keep the person.
    this.identity = identity;

    // Keep the way to Incordex.
    this.client = client;

    // Keep the book.
    this.contactBook = contactBook;

    // Keep the receiver.
    this.listener = listener;

    // The first round on a new computer brings back old messages.
    this.isBellOn = !isNewComputer;

    // The keys of the diary never change.
    this.diaryKeys = deriveDiaryKeys(identity);

    // The own pictures have a lane of their own.
    this.pictureKeys = derivePictureKeys(identity);
  }

  /**
   * Reads what the postman knows.
   *
   * @returns The view.
   */
  readView(): PostmanView {

    // The view is never changed in place, so it is safe to share.
    return this.view;
  }

  /**
   * Works until the postman is stopped.
   *
   * @returns A promise that resolves after the last round.
   */
  async work(): Promise<void> {

    // A stopped postman goes home.
    if (this.isWorking) {

      // Do one round.
      await this.runRound();

      // Take a break.
      await Bun.sleep(ROUND_PAUSE_IN_MILLISECONDS);

      // Go on.
      return this.work();
    }
  }

  /**
   * Stops after the current round.
   *
   * @returns Nothing.
   */
  stop(): void {

    // The next round does not start.
    this.isWorking = false;
  }

  /**
   * Reads all lanes in the next round, because there is somebody new.
   *
   * @returns Nothing.
   */
  requestReading(): void {

    // The next round does the work.
    this.isReadingDue = true;
  }

  /**
   * Sends coins with the next transaction.
   *
   * @param gift The gift.
   * @returns True when there are enough coins.
   */
  sendGift(gift: PostageGift): boolean {

    // Nobody can give more than they have.
    const isAffordable = gift.amount > NO_COINS && gift.amount < this.view.balance;

    // Put the gift into the bag.
    this.waitingGifts = isAffordable ? [...this.waitingGifts, gift] : this.waitingGifts;

    // The window tells the person.
    return isAffordable;
  }

  /**
   * Adds up the coins that are on their way to somebody.
   *
   * @param receiverOwner The owner hash of the receiver.
   * @returns The amount in units.
   */
  sumGifts(receiverOwner: string): bigint {

    // Some may wait, and others may have left already.
    const gifts = this.shipment.isPresent ? [...this.waitingGifts, ...this.shipment.value.gifts] : this.waitingGifts;

    // Only one receiver matters.
    return sumGiftsFor(gifts, receiverOwner);
  }

  /**
   * Does one round, and notes problems in the view.
   *
   * @returns A promise that resolves after the round.
   */
  private async runRound(): Promise<void> {

    // Only the node that got the last transaction knows that it is waiting.
    if (this.hasFailed || !this.shipment.isPresent) {

      // Another node may be better by now.
      this.client.chooseNode(this.view.blockHeight, this.hasFailed);
    }

    // Hope for the best.
    this.hasFailed = false;

    // A missing node must not stop the program.
    try {

      // Read first, and send afterwards.
      await this.exchangePages();
    } catch (failure) {

      // Every other error is a problem of this program.
      if (!(failure instanceof ArchiveFailure)) {

        // Do not hide it.
        throw failure;
      }

      // Another node may answer.
      this.hasFailed = failure.kind === "unreachable";

      // Note the problem.
      this.noteFailure(failure);
    }
  }

  /**
   * Reads new pages and sends waiting ones.
   *
   * @returns A promise that resolves after the round.
   */
  private async exchangePages(): Promise<void> {

    // The whole round works with the same height.
    const { blockHeight } = await this.client.readStatus();

    // The node may follow another chain than the last time.
    await this.recognizeChain(blockHeight);

    // Look after the transaction on its way.
    await this.checkShipment(blockHeight - REQUIRED_BLOCKS_ON_TOP);

    // Find the own cabinet.
    const ownCabinet = await this.findCabinet(this.identity.keyCard);

    // Nothing can be new without a new block or a new buddy.
    if (this.isReadingDue || blockHeight !== this.view.blockHeight) {

      // A request during the reading counts for the next round.
      this.isReadingDue = false;

      // Read everything.
      await this.readLanes(ownCabinet, blockHeight - REQUIRED_BLOCKS_ON_TOP);
    }

    // Coins may have arrived.
    const balance = await this.client.readBalance();

    // Tell the windows.
    this.changeView({ state: this.describeState(ownCabinet, balance), blockHeight, balance });

    // Only one transaction can be on its way, because the change of a coin can be spent only after its block.
    if (!this.shipment.isPresent) {

      // Send what is waiting.
      await this.sendWaitingPages(ownCabinet);
    }
  }

  /**
   * Finds out whether the chain has started again. Then nothing that was saved before exists any more.
   *
   * @param blockHeight The newest block.
   * @returns A promise that resolves after the check.
   */
  private async recognizeChain(blockHeight: number): Promise<void> {

    // A chain never gets shorter. The first block of a very young one can still be replaced.
    if ((this.isChainKnown && blockHeight >= this.view.blockHeight) || blockHeight < REQUIRED_BLOCKS_ON_TOP) {

      // Nothing has changed.
      return;
    }

    // Ask for the first block.
    const chainIdentifier = await this.client.identifyChain();

    // Once is enough while the chain grows.
    this.isChainKnown = chainIdentifier.isPresent;

    // Start again on another chain.
    if (chainIdentifier.isPresent && this.contactBook.noteChain(chainIdentifier.value)) {

      // The cabinets of everybody have new addresses.
      this.cabinetAddresses.clear();

      // Nobody knows the last transaction any more.
      this.changeShipment(ABSENT);

      // Read everything again.
      this.isReadingDue = true;
    }
  }

  /**
   * Names what the postman is doing.
   *
   * @param ownCabinet The own cabinet.
   * @param balance The coins for postage.
   * @returns The state for the windows.
   */
  private describeState(ownCabinet: Optional<string>, balance: bigint): ArchiveState {

    // With a cabinet, everything is ready.
    if (ownCabinet.isPresent) {

      // A lack of coins lasts until the balance changes.
      return this.view.state === "needs-postage" && this.view.balance === balance ? "needs-postage" : "ready";
    }

    // The cabinet is on its way, or it still has to be paid.
    return this.shipment.isPresent ? "building-cabinet" : "needs-postage";
  }

  /**
   * Looks after the transaction on its way.
   *
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves after the check.
   */
  private async checkShipment(trustedHeight: number): Promise<void> {

    // Without a transaction, there is nothing to check.
    if (!this.shipment.isPresent) {

      // Leave.
      return;
    }

    // Take the transaction out of the optional.
    const shipment = this.shipment.value;

    // Ask the node.
    const { status, blockHeight } = await this.client.readTransaction(shipment.transactionIdentifier);

    // The transaction is safe. The lanes show what became of it.
    if (status === "confirmed" && blockHeight <= trustedHeight) {

      // Make room for the next one.
      this.changeShipment(ABSENT);
    }

    // The node has forgotten the transaction, for example after a restart.
    if (status === "unknown") {

      // Count the rounds, because blocks can be replaced for a moment.
      this.countUnknownRound(shipment);
    }
  }

  /**
   * Counts a round in which nobody knows the transaction.
   *
   * @param shipment The transaction.
   * @returns Nothing.
   */
  private countUnknownRound(shipment: Shipment): void {

    // Give up after a while.
    if (shipment.unknownRounds >= MAXIMUM_UNKNOWN_ROUNDS) {

      // The gifts were never paid.
      this.waitingGifts = [...shipment.gifts, ...this.waitingGifts];

      // The messages still count as waiting, so they are sent again.
      this.changeShipment(ABSENT);
    } else {

      // Wait for another round.
      this.changeShipment(createPresent({ ...shipment, unknownRounds: shipment.unknownRounds + ONE_STEP }));
    }
  }

  /**
   * Finds the cabinet of a person, and remembers it.
   *
   * @param card The card of the person.
   * @returns The address, or an absent value when there is none yet.
   */
  private async findCabinet(card: KeyCard): Promise<Optional<string>> {

    // A cabinet never moves.
    const knownAddress = lookUp(this.cabinetAddresses, card.beaconOwner);

    // Follow the beacon only when it is necessary.
    const cabinetAddress = knownAddress.isPresent ? knownAddress : await this.client.findCabinet(card);

    // Remember a new find.
    if (cabinetAddress.isPresent) {

      // The beacon belongs to exactly one person.
      this.cabinetAddresses.set(card.beaconOwner, cabinetAddress.value);
    }

    // Return the find.
    return cabinetAddress;
  }

  /**
   * Reads all lanes.
   *
   * @param ownCabinet The own cabinet.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when everything is read.
   */
  private async readLanes(ownCabinet: Optional<string>, trustedHeight: number): Promise<void> {

    // The diary comes first, because it can bring back buddies.
    if (ownCabinet.isPresent) {

      // Read the diary.
      await this.readDiary(ownCabinet.value, trustedHeight);

      // Read the own pictures.
      await this.readPictures(ownCabinet.value, trustedHeight);

      // Look which photos have arrived.
      await this.readWaitingFiles(ownCabinet.value, trustedHeight);
    }

    // Read the chats with everybody.
    await this.readConversations(ownCabinet, trustedHeight);

    // From now on, everything that arrives is new.
    this.isBellOn = true;
  }

  /**
   * Reads new pages of the diary.
   *
   * @param cabinetAddress The own cabinet.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when everything is read.
   */
  private readDiary(cabinetAddress: string, trustedHeight: number): Promise<void> {

    // Go on behind the last known page.
    return this.readLane(
      {
        cabinetAddress,
        keys: this.diaryKeys,
        authorKey: this.identity.keyCard.agreementKey,
        trustedHeight,
        deliverPage: (content, _blockHeight, nextPageIndex) => this.deliverDiary(content, nextPageIndex),
      },
      this.contactBook.readState().diaryPageCount,
    );
  }

  /**
   * Hands a page of the diary to the book.
   *
   * @param content The readable page.
   * @param nextPageIndex The position of the next page.
   * @returns Nothing.
   */
  private deliverDiary(content: Optional<Uint8Array>, nextPageIndex: number): void {

    // A closed page is skipped.
    if (content.isPresent) {

      // Combine the page with what is known.
      this.contactBook.processDiary(decodeDiary(content.value), nextPageIndex);
    } else {

      // Go on behind it.
      this.contactBook.skipDiaryPage(nextPageIndex);
    }
  }

  /**
   * Reads new pages with own pictures.
   *
   * @param cabinetAddress The own cabinet.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when everything is read.
   */
  private readPictures(cabinetAddress: string, trustedHeight: number): Promise<void> {

    // Go on behind the last known page.
    return this.readLane(
      {
        cabinetAddress,
        keys: this.pictureKeys,
        authorKey: this.identity.keyCard.agreementKey,
        trustedHeight,
        deliverPage: (content, _blockHeight, nextPageIndex) => {

          // A closed page counts as an empty one.
          this.contactBook.processPicturePage(content.isPresent ? encodePicture(content.value) : NO_PICTURE, nextPageIndex);
        },
      },
      this.contactBook.readState().picturePageCount,
    );
  }

  /**
   * Looks which parts of the own files have arrived.
   *
   * @param cabinetAddress The own cabinet.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when all waiting files are checked.
   */
  private async readWaitingFiles(cabinetAddress: string, trustedHeight: number): Promise<void> {

    // Only the oldest file is on its way, but a copy of this program may have sent more.
    await Promise.all(this.contactBook.readState().waitingFiles.map((waitingFile) => this.readWaitingFile(waitingFile, cabinetAddress, trustedHeight)));
  }

  /**
   * Looks which parts of one file have arrived.
   *
   * @param waitingFile The file.
   * @param cabinetAddress The own cabinet.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when the file is checked.
   */
  private readWaitingFile(waitingFile: WaitingFile, cabinetAddress: string, trustedHeight: number): Promise<void> {

    // Every file has a lane of its own.
    return this.readLane(
      {
        cabinetAddress,
        keys: deriveFileKeys(convertHexadecimalToBytes(waitingFile.secret)),
        authorKey: this.identity.keyCard.agreementKey,
        trustedHeight,
        deliverPage: (_content, _blockHeight, nextPageIndex) => {

          // One more part is safe.
          this.contactBook.noteFileParts(waitingFile.identifier, nextPageIndex);

          // The windows show whether all parts are.
          this.reportWaitingConversations();
        },
      },
      waitingFile.keptPartCount,
    );
  }

  /**
   * Finds out what a file would cost.
   *
   * @param byteLength The size of the file.
   * @param partCount The number of its parts.
   * @returns A promise of the price in units, or of an absent value when there is no cabinet yet.
   */
  async priceFile(byteLength: number, partCount: number): Promise<Optional<bigint>> {

    // The price depends on the own cabinet.
    const ownCabinet = await this.findCabinet(this.identity.keyCard);

    // Without a cabinet, nothing can be kept.
    return ownCabinet.isPresent ? createPresent(await this.client.estimatePostage(ownCabinet.value, byteLength, partCount)) : ABSENT;
  }

  /**
   * Prepares the next part of the oldest waiting file.
   *
   * @returns A list with the part, or an empty list.
   */
  private prepareFilePart(): readonly PreparedPage[] {

    // One part fills half of a block, so the others wait.
    const waitingFile = findFirst(this.contactBook.readState().waitingFiles, () => true);

    // Most of the time, nothing is waiting.
    if (!waitingFile.isPresent) {

      // Send nothing.
      return [];
    }

    // Read the copy on this computer.
    const fileBytes = this.listener.readOwnFile(waitingFile.value);

    // Somebody may have deleted the copy.
    if (!fileBytes.isPresent) {

      // Nobody can send it any more, so the next file gets its turn.
      this.contactBook.dropWaitingFile(waitingFile.value.identifier);

      // Send nothing this time.
      return [];
    }

    // Take the file out of the optional.
    const { secret, keptPartCount } = waitingFile.value;

    // Seal the part for its drawer.
    return [{ ...preparePage(deriveFileKeys(convertHexadecimalToBytes(secret)), this.identity.keyCard.agreementKey, keptPartCount, selectFilePart(fileBytes.value, keptPartCount)), messageIdentifiers: [] }];
  }

  /**
   * Reads the chats with everybody.
   *
   * @param ownCabinet The own cabinet.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when everything is read.
   */
  private async readConversations(ownCabinet: Optional<string>, trustedHeight: number): Promise<void> {

    // The chats can be read at the same time.
    await Promise.all(this.contactBook.readState().contacts.map((contact) => this.readConversation(contact, ownCabinet, trustedHeight)));
  }

  /**
   * Reads both lanes of one chat.
   *
   * @param contact The buddy.
   * @param ownCabinet The own cabinet.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when everything is read.
   */
  private async readConversation(contact: StoredContact, ownCabinet: Optional<string>, trustedHeight: number): Promise<void> {

    // Many people write in a room.
    if (contact.room.isPresent) {

      // Read all of them.
      return this.readRoom(contact, contact.room.value, ownCabinet, trustedHeight);
    }

    // Without a card and the second secret, there are no lanes.
    if (!contact.card.isPresent || !contact.pairSecret.isPresent) {

      // Wait until both are online together.
      return;
    }

    // Both lanes use the same keys.
    const keys = deriveConversationKeys(this.identity, contact.card.value, contact.pairSecret.value);

    // The own pages tell which messages are permanent.
    if (ownCabinet.isPresent) {

      // Read the own lane.
      await this.readOwnLane(contact, keys, ownCabinet.value, trustedHeight);
    }

    // The pages of the buddy are in another cabinet.
    const buddyCabinet = await this.findCabinet(contact.card.value);

    // Pages of blocked people stay where they are.
    if (buddyCabinet.isPresent && !contact.isBlocked) {

      // Read the lane of the buddy.
      await this.readLane(
        {
          cabinetAddress: buddyCabinet.value,
          keys,
          authorKey: contact.card.value.agreementKey,
          trustedHeight,
          deliverPage: (content, blockHeight, nextPageIndex) => this.deliverBuddyPage(contact.screenName, content, blockHeight, nextPageIndex),
        },
        contact.buddyPageCount,
      );
    }
  }

  /**
   * Reads the own pages of a chat.
   *
   * @param contact The chat.
   * @param keys The keys of the chat.
   * @param cabinetAddress The own cabinet.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when everything is read.
   */
  private readOwnLane(contact: StoredContact, keys: LaneKeys, cabinetAddress: string, trustedHeight: number): Promise<void> {

    // Go on behind the last known page.
    return this.readLane(
      {
        cabinetAddress,
        keys,
        authorKey: this.identity.keyCard.agreementKey,
        trustedHeight,
        deliverPage: (content, blockHeight, nextPageIndex) => this.deliverOwnPage(contact.screenName, content, blockHeight, nextPageIndex),
      },
      contact.ownPageCount,
    );
  }

  /**
   * Reads the lanes of everybody in a chat room.
   *
   * @param contact The chat.
   * @param room The room.
   * @param ownCabinet The own cabinet.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when everything is read.
   */
  private async readRoom(contact: StoredContact, room: RoomRecord, ownCabinet: Optional<string>, trustedHeight: number): Promise<void> {

    // Everybody in the room uses the same keys.
    const keys = deriveRoomKeys(convertHexadecimalToBytes(room.secret));

    // The own pages tell which messages are permanent.
    if (ownCabinet.isPresent) {

      // Read the own lane.
      await this.readOwnLane(contact, keys, ownCabinet.value, trustedHeight);
    }

    // Whoever has left does not read on.
    if (!room.hasLeft) {

      // The others can be read at the same time.
      await this.readSeats(contact.screenName, room.seats, keys, trustedHeight);
    }
  }

  /**
   * Reads the lanes of several people in a chat room.
   *
   * @param roomName The room.
   * @param seats The people.
   * @param keys The keys of the room.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when everything is read.
   */
  private async readSeats(roomName: string, seats: readonly RoomSeat[], keys: LaneKeys, trustedHeight: number): Promise<void> {

    // Nobody waits for the others.
    await Promise.all(seats.map((seat) => this.readSeat(roomName, seat, keys, trustedHeight)));
  }

  /**
   * Reads the lane of one person in a chat room.
   *
   * @param roomName The room.
   * @param seat The person.
   * @param keys The keys of the room.
   * @param trustedHeight The newest block that can be trusted.
   * @returns A promise that resolves when everything is read.
   */
  private async readSeat(roomName: string, seat: RoomSeat, keys: LaneKeys, trustedHeight: number): Promise<void> {

    // The person may also be a buddy.
    const contact = this.contactBook.findContact(seat.screenName);

    // Everybody writes into the own cabinet, so nobody can write in the name of somebody else.
    const cabinet = await this.findCabinet(seat.card);

    // Pages of blocked people stay where they are.
    if (cabinet.isPresent && !(contact.isPresent && contact.value.isBlocked)) {

      // Go on behind the last known page.
      await this.readLane(
        {
          cabinetAddress: cabinet.value,
          keys,
          authorKey: seat.card.agreementKey,
          trustedHeight,
          deliverPage: (content, blockHeight, nextPageIndex) => this.deliverRoomPage(roomName, seat.screenName, content, blockHeight, nextPageIndex),
        },
        seat.pageCount,
      );
    }
  }

  /**
   * Finds the keys of a chat.
   *
   * @param contact The buddy or the room.
   * @returns The keys. They are absent until both were online together, and while a new key card waits for the person.
   */
  private findKeys(contact: StoredContact): Optional<LaneKeys> {

    // The secret of a room came with the invitation.
    if (contact.room.isPresent) {

      // Everybody in the room uses the same keys.
      return createPresent(deriveRoomKeys(convertHexadecimalToBytes(contact.room.value.secret)));
    }

    // A doubtful card has to be checked by the person first.
    return contact.card.isPresent && contact.pairSecret.isPresent && !contact.offeredCard.isPresent
      ? createPresent(deriveConversationKeys(this.identity, contact.card.value, contact.pairSecret.value))
      : ABSENT;
  }

  /**
   * Hands an own page to the book.
   *
   * @param screenName The buddy.
   * @param content The readable page.
   * @param blockHeight The block with the page.
   * @param nextPageIndex The position of the next page.
   * @returns Nothing.
   */
  private deliverOwnPage(screenName: string, content: Optional<Uint8Array>, blockHeight: number, nextPageIndex: number): void {

    // The messages are permanent now.
    this.contactBook.addMessages(screenName, addPlace(readMessages(content), true, blockHeight, NO_WRITER));

    // Go on behind the page.
    this.contactBook.changeContact(screenName, (contact) => ({ ...contact, ownPageCount: nextPageIndex }));
  }

  /**
   * Hands a page of a buddy to the book.
   *
   * @param screenName The buddy.
   * @param content The readable page.
   * @param blockHeight The block with the page.
   * @param nextPageIndex The position of the next page.
   * @returns Nothing.
   */
  private deliverBuddyPage(screenName: string, content: Optional<Uint8Array>, blockHeight: number, nextPageIndex: number): void {

    // Most messages are known already, because they came over IRC.
    const newMessages = this.contactBook.addMessages(screenName, addPlace(readMessages(content), false, blockHeight, NO_WRITER));

    // Go on behind the page.
    this.contactBook.changeContact(screenName, (contact) => ({ ...contact, buddyPageCount: nextPageIndex }));

    // The person may want to know.
    this.announceMessages(screenName, newMessages);
  }

  /**
   * Hands a page of somebody in a chat room to the book.
   *
   * @param roomName The room.
   * @param writerName Who wrote the page.
   * @param content The readable page.
   * @param blockHeight The block with the page.
   * @param nextPageIndex The position of the next page.
   * @returns Nothing.
   */
  private deliverRoomPage(roomName: string, writerName: string, content: Optional<Uint8Array>, blockHeight: number, nextPageIndex: number): void {

    // Most messages are known already, because they came over IRC.
    const newMessages = this.contactBook.addMessages(roomName, addPlace(readMessages(content), false, blockHeight, writerName));

    // Go on behind the page.
    this.contactBook.changeContact(roomName, (contact) => changeRoom(contact, (room) => changeSeat(room, writerName, { pageCount: nextPageIndex })));

    // The person may want to know.
    this.announceMessages(roomName, newMessages);
  }

  /**
   * Announces messages from Incordex.
   *
   * @param screenName The chat.
   * @param newMessages The messages that were not known before.
   * @returns Nothing.
   */
  private announceMessages(screenName: string, newMessages: readonly StoredMessage[]): void {

    // The buddy wrote while the person was offline.
    if (newMessages.length > EMPTY_LENGTH && this.isBellOn) {

      // Ring the bell.
      this.listener.handleNewMessages(screenName, newMessages);
    }
  }

  /**
   * Reads a lane up to its end.
   *
   * @param lane The lane.
   * @param pageIndex The position of the first unread page.
   * @returns A promise that resolves at the first empty drawer.
   */
  private async readLane(lane: Lane, pageIndex: number): Promise<void> {

    // Compute the name of the next drawer.
    const slot = computeSlot(lane.keys.slotKey, lane.authorKey, pageIndex);

    // Look into the drawer.
    const page = await this.client.readPage(lane.cabinetAddress, slot);

    // Stop at an empty drawer, and at a page that could still disappear.
    if (page.isPresent && page.value.blockHeight <= lane.trustedHeight) {

      // Open the page and hand it over.
      lane.deliverPage(openBox(lane.keys.contentKey, page.value.sealedPage, `${PAGE_PURPOSE}${slot}`), page.value.blockHeight, pageIndex + ONE_STEP);

      // Go on with the next page.
      return this.readLane(lane, pageIndex + ONE_STEP);
    }
  }

  /**
   * Prepares the next page of one chat.
   *
   * @param contact The buddy.
   * @returns A list with the page, or an empty list when nothing is waiting.
   */
  private prepareConversationPage(contact: StoredContact): readonly PreparedPage[] {

    // Take as many messages as fit on a page.
    const messages = listMessages(selectWaitingMessages(contact).slice(FIRST_POSITION, MAXIMUM_MESSAGES_PER_PAGE));

    // Look for the keys only when there is something to seal.
    const keys = messages.length === EMPTY_LENGTH ? ABSENT : this.findKeys(contact);

    // Without keys or a message, there is no page.
    if (!keys.isPresent) {

      // Skip the chat.
      return [];
    }

    // Seal the page for its drawer.
    const page = preparePage(keys.value, this.identity.keyCard.agreementKey, contact.ownPageCount, encodeMessagePage(messages));

    // Remember which messages are on the page.
    return [{ ...page, messageIdentifiers: listIdentifiers(messages) }];
  }

  /**
   * Prepares the next pages of all chats.
   *
   * @returns The pages.
   */
  private prepareConversationPages(): readonly PreparedPage[] {

    // Each chat has at most one page in a transaction.
    return this.contactBook.readState().contacts.flatMap((contact) => this.prepareConversationPage(contact));
  }

  /**
   * Prepares the next page of the diary.
   *
   * @returns A list with the page, or an empty list when the diary is up to date.
   */
  private prepareDiaryPage(): readonly PreparedPage[] {

    // Read the newest state.
    const { isDiaryOutdated, diaryPageCount } = this.contactBook.readState();

    // The diary contains no messages.
    return isDiaryOutdated
      ? [{ ...preparePage(this.diaryKeys, this.identity.keyCard.agreementKey, diaryPageCount, encodeDiary(this.contactBook.createDiary())), messageIdentifiers: [] }]
      : [];
  }

  /**
   * Prepares a page with the own picture. It is separate from the diary, so that a new buddy does not pay for the picture again.
   *
   * @returns A list with the page, or an empty list when the picture is saved.
   */
  private preparePicturePage(): readonly PreparedPage[] {

    // Read the newest state.
    const { picture, isPictureOutdated, picturePageCount } = this.contactBook.readState();

    // An empty page tells other computers that the picture was removed.
    return isPictureOutdated ? [{ ...preparePage(this.pictureKeys, this.identity.keyCard.agreementKey, picturePageCount, decodePicture(picture)), messageIdentifiers: [] }] : [];
  }

  /**
   * Sends everything that is waiting.
   *
   * @param ownCabinet The own cabinet.
   * @returns A promise that resolves when the node has accepted the transaction.
   */
  private async sendWaitingPages(ownCabinet: Optional<string>): Promise<void> {

    // The first thing to pay for is the cabinet itself.
    if (!ownCabinet.isPresent) {

      // The view already tells that there are no coins at all.
      if (this.view.balance > NO_COINS) {

        // Create the cabinet.
        this.noteShipment(await this.client.createCabinet(), new Set(), []);
      }

      // The pages have to wait.
      return;
    }

    // Collect the pages.
    const smallPages = [...this.prepareDiaryPage(), ...this.preparePicturePage(), ...this.prepareConversationPages()].slice(FIRST_POSITION, MAXIMUM_PAGES_PER_TRANSACTION);

    // Words never wait for a photo.
    const pages = [...smallPages, ...this.prepareFilePart()];

    // Take the gifts out of the bag.
    const gifts = this.waitingGifts;

    // Often there is nothing to do.
    if (pages.length > EMPTY_LENGTH || gifts.length > EMPTY_LENGTH) {

      // Send everything together.
      const transactionIdentifier = await this.client.keepPages(ownCabinet.value, pages, gifts);

      // Gifts can be added while the transaction is sent.
      this.waitingGifts = this.waitingGifts.slice(gifts.length);

      // Follow the transaction.
      this.noteShipment(transactionIdentifier, collectIdentifiers(pages), gifts);
    }
  }

  /**
   * Remembers a transaction that the node has accepted.
   *
   * @param transactionIdentifier The identifier of the transaction.
   * @param messageIdentifiers The identifiers of the messages in it.
   * @param gifts The gifts in it.
   * @returns Nothing.
   */
  private noteShipment(transactionIdentifier: Uint8Array, messageIdentifiers: ReadonlySet<string>, gifts: readonly PostageGift[]): void {

    // Follow the transaction from now on.
    this.changeShipment(createPresent({ transactionIdentifier, messageIdentifiers, gifts, unknownRounds: EMPTY_LENGTH }));

    // The coins were enough.
    this.changeView({ state: this.cabinetAddresses.has(this.identity.keyCard.beaconOwner) ? "ready" : "building-cabinet" });
  }

  /**
   * Replaces the transaction on its way.
   *
   * @param shipment The transaction, or an absent value.
   * @returns Nothing.
   */
  private changeShipment(shipment: Optional<Shipment>): void {

    // Keep the transaction.
    this.shipment = shipment;

    // The windows show which messages are on their way.
    this.changeView({ postedIdentifiers: shipment.isPresent ? shipment.value.messageIdentifiers : new Set() });

    // Open windows have to be drawn again.
    this.reportWaitingConversations();
  }

  /**
   * Tells the windows of all chats with waiting messages that something has changed.
   *
   * @returns Nothing.
   */
  private reportWaitingConversations(): void {

    // A repeated report does no harm.
    this.contactBook.readState().contacts.forEach((contact) => this.listener.handleConversationChange(contact.screenName));
  }

  /**
   * Notes a problem.
   *
   * @param failure The problem.
   * @returns Nothing.
   */
  private noteFailure(failure: ArchiveFailure): void {

    // The node may be starting.
    if (failure.kind === "unreachable") {

      // Try again in the next round.
      this.changeView({ state: "unreachable" });

      // A different node may answer next time.
      this.isReadingDue = true;
    }

    // The person has to get coins.
    if (failure.kind === "not-enough-coins") {

      // Messages must not wait for a gift that is too large.
      this.dropGifts();

      // Tell the windows.
      this.changeView({ state: "needs-postage" });
    }

    // Another computer with the same key may have filled the drawer first.
    if (failure.kind === "refused") {

      // Read the lanes again before the next attempt.
      this.isReadingDue = true;
    }
  }

  /**
   * Drops the waiting gifts, and tells the person.
   *
   * @returns Nothing.
   */
  private dropGifts(): void {

    // Most of the time, there are none.
    if (this.waitingGifts.length > EMPTY_LENGTH) {

      // Forget the gifts.
      this.waitingGifts = [];

      // The person can try a smaller amount.
      this.listener.handleNotice("There were not enough coins for the postage you wanted to send.", {});
    }
  }

  /**
   * Changes a part of the view.
   *
   * @param change The changed part.
   * @returns Nothing.
   */
  private changeView(change: Partial<PostmanView>): void {

    // Keep the rest.
    this.view = { ...this.view, ...change };

    // Tell the windows.
    this.listener.handleChange();
  }
}
