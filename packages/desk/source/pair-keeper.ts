/**
 * Takes care that two people have a second secret, which a later quantum computer cannot find out.
 *
 * They need it once. While they have none, messages wait, because everything on Incordex is public forever.
 */

// The people, the keys and the whispers.
import { areKeyCardsEqual, type Identity, type KeyCard } from "@chatten/identity";
import { deriveConversationKeys, type LaneKeys, isLockingSide, lockPairSecret, openPairSecret } from "@chatten/sealing";
import type { WhisperContent } from "@chatten/whisper";
import { ABSENT, createPresent, lookUp, type Optional } from "@incordex/primitives";
import type { ContactBook } from "./contact-book.ts";

/** The most secrets with strangers that are kept. */
const MAXIMUM_SECRET_COUNT = 200;

/** Without an answer, the first question is repeated after this time. Right after signing on, the server lets the long key through only slowly. */
const FIRST_RETRY_PAUSE_IN_MILLISECONDS = 30_000;

/** The pause between all later questions. */
const LATER_RETRY_PAUSE_IN_MILLISECONDS = 60_000;

/** A long public key needs many lines, so it is not sent twice within this time. */
const SHOWING_PAUSE_IN_MILLISECONDS = 20_000;

/** The first question to somebody. */
const FIRST_QUESTION = 0;

/** One more question. */
const NEXT_QUESTION = 1;

/** The long key was never sent. */
const NEVER_SHOWN = 0;

/** What the keeper needs from the courier. */
export interface PairHost {

  /** Finds the key card of somebody. */
  readonly findCard: (accountName: string) => Optional<KeyCard>;

  /** Sends a whisper to somebody who may not have the second secret yet. */
  readonly sendGreeting: (accountName: string, content: WhisperContent) => void;

  /** Both sides have the secret now, and the other side may have missed something. */
  readonly handleAgreement: (accountName: string) => void;
}

/**
 * Names the owner of a card.
 *
 * @param card The card.
 * @returns Both keys, because an attacker could copy one of them.
 */
function nameOwner(card: KeyCard): string {

  // The long keys lead to the secret.
  return `${card.agreementKey}/${card.latticeKeyHash}`;
}

/** Agrees on secrets and remembers them. */
export class PairKeeper {

  /** The person. */
  private readonly identity: Identity;

  /** The people whose secrets are kept for good. */
  private readonly contactBook: ContactBook;

  /** The courier. */
  private readonly host: PairHost;

  /** The secrets of this visit, by the owner of the card. Strangers have no other place. */
  private readonly freshSecrets = new Map<string, string>();

  /** The questions that wait for an answer, by person. */
  private readonly retryTimers = new Map<string, NodeJS.Timeout>();

  /** When the own long key was sent most recently, by person. */
  private readonly showingTimes = new Map<string, number>();

  /**
   * Prepares a keeper.
   *
   * @param identity The person.
   * @param contactBook The people whose secrets are kept for good.
   * @param host The courier.
   */
  constructor(identity: Identity, contactBook: ContactBook, host: PairHost) {

    // Keep the person.
    this.identity = identity;

    // Keep the book.
    this.contactBook = contactBook;

    // Keep the courier.
    this.host = host;
  }

  /**
   * Finds the keys for messages.
   *
   * @param accountName The person.
   * @param card The card of the person.
   * @returns The keys, or an absent value while the two have no second secret.
   */
  findKeys(accountName: string, card: KeyCard): Optional<LaneKeys> {

    // Look for the secret.
    const pairSecret = this.findSecret(accountName, card);

    // The pages on Incordex use the same keys.
    return pairSecret.isPresent ? createPresent(deriveConversationKeys(this.identity, card, pairSecret.value)) : ABSENT;
  }

  /**
   * Makes sure that there is a secret with somebody who is online.
   *
   * @param accountName The person.
   * @param questionCount How often the person was asked before.
   * @returns True when the secret is there already.
   */
  requestSecret(accountName: string, questionCount = FIRST_QUESTION): boolean {

    // The secret belongs to a card.
    const card = this.host.findCard(accountName);

    // Everybody else has to show the card first.
    if (!card.isPresent) {

      // The card starts everything again.
      return false;
    }

    // A stranger may have become a contact.
    const isKnown = this.findSecret(accountName, card.value).isPresent;

    // Once is enough for all time.
    if (isKnown) {

      // Keep it for good.
      this.keepSecret(accountName, card.value);
    } else if (!this.retryTimers.has(accountName)) {

      // Ask, and ask again later.
      this.ask(accountName, card.value, questionCount);
    }

    // The caller can go on, or has to wait.
    return isKnown;
  }

  /**
   * Shows the own long key to somebody who asks for it.
   *
   * @param accountName The person.
   * @returns Nothing.
   */
  showLongKey(accountName: string): void {

    // Both sides often start at the same moment.
    if (Date.now() - (this.showingTimes.get(accountName) ?? NEVER_SHOWN) > SHOWING_PAUSE_IN_MILLISECONDS) {

      // A flood of strangers must not fill the memory.
      if (this.showingTimes.size >= MAXIMUM_SECRET_COUNT) {

        // Start over.
        this.showingTimes.clear();
      }

      // Remember the time.
      this.showingTimes.set(accountName, Date.now());

      // The other side locks a secret with it.
      this.host.sendGreeting(accountName, { kind: "long-key", publicKey: this.identity.latticeKeyPair.publicKey });
    }
  }

  /**
   * Locks the secret with the long key of somebody.
   *
   * @param accountName The person who sent the key.
   * @param card The card of the person.
   * @param publicKey The long key.
   * @returns Nothing.
   */
  processLongKey(accountName: string, card: KeyCard, publicKey: Uint8Array): void {

    // Only one of the two locks, so that both get the same secret.
    const lockedPairSecret = isLockingSide(this.identity, card) ? lockPairSecret(this.identity, card, publicKey) : ABSENT;

    // A key that does not belong to the card is ignored.
    if (lockedPairSecret.isPresent) {

      // The answer has to arrive before everything that needs it.
      this.host.sendGreeting(accountName, { kind: "locked-secret", lockedSecret: lockedPairSecret.value.lockedSecret });

      // The own side has the secret too.
      this.noteSecret(accountName, card, lockedPairSecret.value.pairSecret);
    }
  }

  /**
   * Opens the secret that somebody has locked.
   *
   * @param accountName The person.
   * @param card The card of the person.
   * @param lockedSecret The locked secret.
   * @returns Nothing.
   */
  processLockedSecret(accountName: string, card: KeyCard, lockedSecret: Uint8Array): void {

    // Only one of the two opens.
    const pairSecret = isLockingSide(this.identity, card) ? ABSENT : openPairSecret(this.identity, lockedSecret);

    // Nonsense is ignored.
    if (pairSecret.isPresent) {

      // Both sides have the secret now.
      this.noteSecret(accountName, card, pairSecret.value);
    }
  }

  /**
   * Keeps the secret in the book, if the person stands there.
   *
   * @param accountName The person.
   * @param card The card of the person.
   * @returns Nothing.
   */
  keepSecret(accountName: string, card: KeyCard): void {

    // Look into the book.
    const contact = this.contactBook.findContact(accountName);

    // Look for the secret of this visit.
    const freshSecret = lookUp(this.freshSecrets, nameOwner(card));

    // The secret belongs to exactly one card.
    if (freshSecret.isPresent && contact.isPresent && !contact.value.pairSecret.isPresent && contact.value.card.isPresent && areKeyCardsEqual(contact.value.card.value, card)) {

      // The diary brings it to other computers, where the chat could not be read without it.
      this.contactBook.changeContactInDiary(accountName, (oldContact) => ({ ...oldContact, pairSecret: freshSecret }));
    }
  }

  /**
   * Stops all questions, because the connection is lost or the visit ends.
   *
   * @returns Nothing.
   */
  forgetQuestions(): void {

    // Nobody answers any more.
    this.stopTimers();

    // The next meeting asks again.
    this.retryTimers.clear();

    // A key on its way may be lost.
    this.showingTimes.clear();
  }

  /**
   * Stops all timers.
   *
   * @returns Nothing.
   */
  private stopTimers(): void {

    // Each question has a timer.
    this.retryTimers.forEach((retryTimer) => clearTimeout(retryTimer));
  }

  /**
   * Stops the question to one person, because the person has left.
   *
   * @param accountName The person.
   * @returns Nothing.
   */
  forgetQuestion(accountName: string): void {

    // Look for the timer.
    const retryTimer = lookUp(this.retryTimers, accountName);

    // Most people have none.
    if (retryTimer.isPresent) {

      // Nobody answers any more.
      clearTimeout(retryTimer.value);

      // The next meeting asks again.
      this.retryTimers.delete(accountName);
    }

    // A key on its way may be lost.
    this.showingTimes.delete(accountName);
  }

  /**
   * Finds the secret with somebody.
   *
   * @param accountName The person.
   * @param card The card of the person.
   * @returns The secret, or an absent value.
   */
  private findSecret(accountName: string, card: KeyCard): Optional<string> {

    // Look into the book.
    const contact = this.contactBook.findContact(accountName);

    // The secret in the book belongs to the trusted card.
    const keptSecret = contact.isPresent && contact.value.card.isPresent && areKeyCardsEqual(contact.value.card.value, card) ? contact.value.pairSecret : ABSENT;

    // Strangers are only known for this visit.
    return keptSecret.isPresent ? keptSecret : lookUp(this.freshSecrets, nameOwner(card));
  }

  /**
   * Starts to agree on a secret.
   *
   * @param accountName The person.
   * @param card The card of the person.
   * @param questionCount How often the person was asked before.
   * @returns Nothing.
   */
  private ask(accountName: string, card: KeyCard, questionCount: number): void {

    // Lines can get lost, so ask again later.
    this.retryTimers.set(
      accountName,
      setTimeout(() => {

        // Make room for the next question.
        this.retryTimers.delete(accountName);

        // Nothing happens when the secret has arrived.
        this.requestSecret(accountName, questionCount + NEXT_QUESTION);
      }, questionCount === FIRST_QUESTION ? FIRST_RETRY_PAUSE_IN_MILLISECONDS : LATER_RETRY_PAUSE_IN_MILLISECONDS),
    );

    // The side that locks needs the long key of the other one.
    if (isLockingSide(this.identity, card)) {

      // Ask for it.
      this.host.sendGreeting(accountName, { kind: "key-request" });
    } else {

      // Show the own one.
      this.showLongKey(accountName);
    }
  }

  /**
   * Notes a secret.
   *
   * @param accountName The person.
   * @param card The card of the person.
   * @param pairSecret The secret.
   * @returns Nothing.
   */
  private noteSecret(accountName: string, card: KeyCard, pairSecret: string): void {

    // A flood of strangers must not fill the memory.
    if (this.freshSecrets.size >= MAXIMUM_SECRET_COUNT) {

      // Start over.
      this.freshSecrets.clear();
    }

    // Keep it for this visit.
    this.freshSecrets.set(nameOwner(card), pairSecret);

    // Keep it for good.
    this.keepSecret(accountName, card);

    // Nobody has to ask any more.
    this.forgetQuestion(accountName);

    // Everything that waited can go out.
    this.host.handleAgreement(accountName);
  }
}
