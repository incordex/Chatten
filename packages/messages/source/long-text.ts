/**
 * Cuts long texts into several messages, so that nothing gets lost.
 */

// One message holds only so much.
import { MAXIMUM_TEXT_LENGTH } from "./chat-message.ts";

/** The start of a text. */
const FIRST_POSITION = 0;

/** A cut after a word looks good only when the message is half full. */
const SMALLEST_USEFUL_CUT = 512;

/** Finds the last space or line break of a text. */
const LAST_SPACE_PATTERN = /\s\S*$/u;

/** Finds half of a character that needs two places, such as an emoji, at the end of a text. */
const HALF_CHARACTER_PATTERN = /[\uD800-\uDBFF]$/;

/** Nothing is left. */
const NO_TEXT = "";

/**
 * Finds the place where a long text is cut.
 *
 * @param text The text, which is longer than a message.
 * @returns The number of characters in the first message.
 */
function findCut(text: string): number {

  // An emoji must stay in one piece.
  const firstPart = text.slice(FIRST_POSITION, MAXIMUM_TEXT_LENGTH).replace(HALF_CHARACTER_PATTERN, NO_TEXT);

  // Words should stay in one piece too.
  const spacePosition = firstPart.search(LAST_SPACE_PATTERN);

  // Some texts have no spaces at all.
  return spacePosition > SMALLEST_USEFUL_CUT ? spacePosition : firstPart.length;
}

/**
 * Cuts a text into parts that fit into messages.
 *
 * @param text The text as typed.
 * @returns The parts in order. An empty text has none.
 */
export function splitLongText(text: string): readonly string[] {

  // Spaces around a part say nothing.
  const trimmedText = text.trim();

  // Nobody sends empty messages.
  if (trimmedText === NO_TEXT) {

    // There is nothing to send.
    return [];
  }

  // Most texts fit.
  if (trimmedText.length <= MAXIMUM_TEXT_LENGTH) {

    // One message is enough.
    return [trimmedText];
  }

  // Look for a good place.
  const cut = findCut(trimmedText);

  // The rest can be long again.
  return [trimmedText.slice(FIRST_POSITION, cut).trimEnd(), ...splitLongText(trimmedText.slice(cut))];
}
