/**
 * Turns the words of a message into texts, faces and links.
 */

// Links ask before they open.
import { createButton } from "../foundation/elements.ts";
import { translate } from "../foundation/language.ts";
import { askFirst } from "./boxes.ts";
import { createTextWithSmileys } from "./smileys.ts";

/** Finds links. A sign at the end of a sentence does not belong to the link. */
const LINK_PATTERN = /((?:https?:\/\/|www\.)[^\s<>"]*[^\s<>"'.,;:!?)\]}])/iu;

/** Finds links without the start that a browser needs. */
const SHORT_LINK_PATTERN = /^www\./iu;

/** This start is added to short links. */
const SAFE_START = "https://";

/** Words that are no link. */
const NO_ADDRESS = "";

/**
 * Finds the address behind a link.
 *
 * @param linkText The link as somebody typed it.
 * @returns The full address, or an empty text when it is none.
 */
export function readLinkAddress(linkText: string): string {

  // People leave out the start.
  const address = SHORT_LINK_PATTERN.test(linkText) ? `${SAFE_START}${linkText}` : linkText;

  // The native parser also shows letters of other alphabets that only look the same.
  return LINK_PATTERN.test(linkText) && URL.canParse(address) ? new URL(address).href : NO_ADDRESS;
}

/**
 * Turns one part of a message into elements.
 *
 * @param part The part.
 * @param openLink Opens an address in the browser.
 * @returns The elements in order.
 */
function createPart(part: string, openLink: (address: string) => void): readonly Node[] {

  // Most parts are only words.
  const address = readLinkAddress(part);

  // Smileys must not appear inside of a link.
  if (address === NO_ADDRESS) {

    // Draw words and faces.
    return createTextWithSmileys(part);
  }

  // Say where the link really leads before anything opens.
  return [
    createButton({ className: "link-button message-link", text: part, hint: address }, () =>
      askFirst(translate("Open this page in your browser? {address}", { address }), translate("Open"), () => openLink(address)),
    ),
  ];
}

/**
 * Turns a text into texts, faces and links.
 *
 * @param text The text.
 * @param openLink Opens an address in the browser.
 * @returns The elements in order.
 */
export function createMessageText(text: string, openLink: (address: string) => void): readonly Node[] {

  // The pattern keeps the links as parts of their own.
  return text.split(LINK_PATTERN).flatMap((part) => createPart(part, openLink));
}
