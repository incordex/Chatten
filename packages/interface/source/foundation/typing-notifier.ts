/**
 * Tells a buddy that the person types, without telling it for every key.
 */

// The switch of this computer.
import { isSwitchedOn } from "./preferences.ts";

/** While somebody types, the sign is repeated after this pause. */
const REPEAT_PAUSE_IN_MILLISECONDS = 4_000;

/** A sign that is not repeated disappears after this time. */
export const SIGN_LIFETIME_IN_MILLISECONDS = 7_000;

/** Stands for "no sign has been sent". */
const NEVER = 0;

/** The length of an empty text. */
const NOTHING = 0;

/** Watches the text field of one chat. */
export class TypingNotifier {

  /** Sends a sign. */
  private readonly sendSign: (isTyping: boolean) => void;

  /** When the last sign was sent. It is zero while the buddy sees none. */
  private lastSignAt = NEVER;

  /**
   * Prepares the notifier.
   *
   * @param sendSign Sends a sign.
   */
  constructor(sendSign: (isTyping: boolean) => void) {

    // Keep the way to the buddy.
    this.sendSign = sendSign;
  }

  /**
   * Notes that the text has changed.
   *
   * @param text The text in the field.
   * @returns Nothing.
   */
  noteText(text: string): void {

    // An empty field means that the person has changed their mind.
    if (text.trim().length === NOTHING) {

      // Take the sign back.
      this.withdrawSign();
    } else if (isSwitchedOn("typingSigns") && Date.now() - this.lastSignAt >= REPEAT_PAUSE_IN_MILLISECONDS) {

      // Remember the time.
      this.lastSignAt = Date.now();

      // Show the sign.
      this.sendSign(true);
    }
  }

  /**
   * Notes that the message was sent. The message itself ends the sign.
   *
   * @returns Nothing.
   */
  noteSending(): void {

    // The next text starts a new sign.
    this.lastSignAt = NEVER;
  }

  /**
   * Takes the sign back, if there is one.
   *
   * @returns Nothing.
   */
  withdrawSign(): void {

    // Most of the time, there is nothing to take back.
    if (this.lastSignAt !== NEVER) {

      // The next text starts a new sign.
      this.lastSignAt = NEVER;

      // Hide the sign.
      this.sendSign(false);
    }
  }
}
