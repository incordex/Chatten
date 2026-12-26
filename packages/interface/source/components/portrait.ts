/**
 * The small round pictures of people. Somebody without a picture gets a letter on a color that never changes.
 */

// The elements and the pictures.
import type { PictureView } from "@chatten/desk-protocol";
import { createElement } from "../foundation/elements.ts";

/** The number of colors in the style sheet. */
const COLOR_COUNT = 8;

/** The start of a text. */
const FIRST_POSITION = 0;

/** The length of the letter. */
const ONE_LETTER = 1;

/** Spreads similar names over the colors. */
const SPREADING_FACTOR = 31;

/** Keeps the sum small. It is a prime number, so that every letter matters. */
const SUM_LIMIT = 65_521;

/** The sum before the first letter. */
const NOTHING = 0;

/** Stands for a letter without a number. */
const NO_LETTER_NUMBER = 0;

/** The addresses of all known pictures by their names. */
const pictureAddresses = new Map<string, string>();

/**
 * Remembers pictures, so that the state only has to name them.
 *
 * @param pictures The pictures.
 * @returns Nothing.
 */
export function rememberPictures(pictures: readonly PictureView[]): void {

  // A name never changes its picture.
  pictures.forEach((picture) => pictureAddresses.set(picture.pictureName, picture.pictureAddress));
}

/**
 * Adds a letter to the sum of a name.
 *
 * @param sum The sum of the letters before.
 * @param letter The letter.
 * @returns The new sum.
 */
function addLetter(sum: number, letter: string): number {

  // The order of the letters matters too.
  return (sum * SPREADING_FACTOR + (letter.codePointAt(FIRST_POSITION) ?? NO_LETTER_NUMBER)) % SUM_LIMIT;
}

/**
 * Chooses the color of a name.
 *
 * @param screenName The screen name in any spelling.
 * @returns The number of the color in the style sheet. It is the same in every window and on every computer.
 */
function computeColorNumber(screenName: string): number {

  // Every letter counts.
  return Array.from(screenName.toLowerCase()).reduce(addLetter, NOTHING) % COLOR_COUNT;
}

/**
 * Draws a person.
 *
 * @param screenName The screen name.
 * @param pictureName The name of the picture, or an empty text.
 * @param className The class with the size.
 * @returns The round picture. The name stands beside it, so it says nothing new to people who cannot see it.
 */
export function createPortrait(screenName: string, pictureName: string, className: string): HTMLElement {

  // An unknown name gives an empty address.
  const pictureAddress = pictureAddresses.get(pictureName) ?? "";

  // Draw the letter first.
  const portrait = createElement("span", {
    className: `portrait ${className}`,
    text: screenName.slice(FIRST_POSITION, ONE_LETTER).toUpperCase(),
    attributes: { "aria-hidden": "true", "data-portrait-color": String(computeColorNumber(screenName)) },
  });

  // Cover it with the picture.
  if (pictureAddress !== "") {

    // The desk has checked the picture.
    portrait.append(createElement("img", { className: "portrait-picture", attributes: { src: pictureAddress, alt: "", draggable: "false" } }));
  }

  // Return the finished portrait.
  return portrait;
}
