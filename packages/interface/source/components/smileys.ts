/**
 * Smileys. The usual signs in a message turn into small faces, which are drawn here.
 */

// Smileys are elements between texts.
import { createDrawing } from "../foundation/elements.ts";

/** Draws a face around eyes and a mouth. */
const FACE_START = `<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8.600" fill="#ffdf2e" stroke="#6b5200" stroke-width="1.200"/>`;

/** Two open eyes. */
const OPEN_EYES = `<ellipse cx="7" cy="7.800" rx="1.200" ry="1.900"/><ellipse cx="13" cy="7.800" rx="1.200" ry="1.900"/>`;

/** The end of a drawing. */
const FACE_END = `</svg>`;

/** The features of each face by its sign. */
const FACE_FEATURES: ReadonlyMap<string, string> = new Map([
  [":-)", `${OPEN_EYES}<path d="M5.500 12c2 4 7 4 9 0" fill="none" stroke="#000" stroke-width="1.300" stroke-linecap="round"/>`],
  [":-(", `${OPEN_EYES}<path d="M5.800 14.500c2-3.400 6.400-3.400 8.400 0" fill="none" stroke="#000" stroke-width="1.300" stroke-linecap="round"/>`],
  [";-)", `<ellipse cx="13" cy="7.800" rx="1.200" ry="1.900"/><path d="M5 8h4M5.500 12c2 4 7 4 9 0" fill="none" stroke="#000" stroke-width="1.300" stroke-linecap="round"/>`],
  [":-P", `${OPEN_EYES}<path d="M5.500 11.800h9" stroke="#000" stroke-width="1.300"/><path d="M9.500 12h4v2.500a2 2 0 0 1-4 0z" fill="#f0526b" stroke="#000" stroke-width=".700"/>`],
  [":-D", `${OPEN_EYES}<path d="M5 11.300h10c0 6.500-10 6.500-10 0z" fill="#fff" stroke="#000" stroke-width="1.100"/>`],
  ["=-O", `${OPEN_EYES}<ellipse cx="10" cy="13.600" rx="2" ry="2.600"/>`],
  ["8-)", `<path d="M3.500 6.500h13v1.700a2.600 2.600 0 0 1-5.200 0h-2.600a2.600 2.600 0 0 1-5.200 0z"/><path d="M6 13c2 2.600 6 2.600 8 0" fill="none" stroke="#000" stroke-width="1.300" stroke-linecap="round"/>`],
  [":'(", `${OPEN_EYES}<path d="M6.200 15c2-3 5.600-3 7.600 0" fill="none" stroke="#000" stroke-width="1.300"/><path d="M14.200 9.500c2 3 1.600 4.300 0 4.300s-2-1.300 0-4.300z" fill="#58a9ff" stroke="#134f9c" stroke-width=".500"/>`],
  ["O:-)", `${OPEN_EYES}<ellipse cx="10" cy="2" rx="5" ry="1.500" fill="none" stroke="#2f8fe0" stroke-width="1.300"/><path d="M5.500 12c2 4 7 4 9 0" fill="none" stroke="#000" stroke-width="1.300" stroke-linecap="round"/>`],
  [":-*", `${OPEN_EYES}<path d="M10 11.500c3 .300 3 2 0 2.200 3 .200 3 2 0 2.300" fill="none" stroke="#c4193a" stroke-width="1.300"/>`],
]);

/** Shorter ways to write the same faces. */
const SHORT_SIGNS: ReadonlyMap<string, string> = new Map([
  [":)", ":-)"],
  [":(", ":-("],
  [";)", ";-)"],
  [":P", ":-P"],
  [":D", ":-D"],
]);

/** Finds the signs in a text. Longer signs come first. */
const SIGN_PATTERN = /(O:-\)|:-\)|:-\(|;-\)|:-P|:-D|=-O|8-\)|:'\(|:-\*|:\)|:\(|;\)|:P|:D)/u;

/** Stands for a sign without a face. */
const NO_FACE = "";

/** All signs for the menu. */
export const SMILEY_SIGNS: readonly string[] = Array.from(FACE_FEATURES.keys());

/**
 * Draws a face.
 *
 * @param sign The sign.
 * @returns The face with the sign as its hint.
 */
export function createSmiley(sign: string): HTMLElement {

  // Short signs lead to the same faces.
  const fullSign = SHORT_SIGNS.get(sign) ?? sign;

  // Draw the face.
  const smiley = createDrawing(`${FACE_START}${FACE_FEATURES.get(fullSign) ?? NO_FACE}${FACE_END}`, "smiley");

  // The sign helps people who cannot see the face.
  smiley.title = sign;

  // Return the finished face.
  return smiley;
}

/**
 * Turns a text into texts and faces.
 *
 * @param text The text.
 * @returns The parts in order.
 */
export function createTextWithSmileys(text: string): readonly Node[] {

  // The pattern keeps the signs as parts of their own.
  return text.split(SIGN_PATTERN).map((part) => (SIGN_PATTERN.test(part) ? createSmiley(part) : document.createTextNode(part)));
}
