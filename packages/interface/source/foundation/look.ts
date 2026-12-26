/**
 * The colors and the size of everything in a window.
 */

// The choices of the person.
import { accentColor, colorSet, textSize } from "./preferences.ts";

/** How much larger than usual everything is. */
const SCALES = { small: 0.9, normal: 1, large: 1.2, huge: 1.5 } as const;

/**
 * Reads how much larger than usual everything is.
 *
 * @returns The factor.
 */
export function readScale(): number {

  // Look it up.
  return SCALES[textSize.read()];
}

/**
 * Shows the colors that the person has chosen.
 *
 * @returns Nothing.
 */
export function showColors(): void {

  // The style sheet does the rest.
  document.documentElement.dataset["accent"] = accentColor.read();

  // The dark theme ignores this one.
  document.documentElement.dataset["colors"] = colorSet.read();
}
