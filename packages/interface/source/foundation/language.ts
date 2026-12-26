/**
 * The words of the interface. Every text is written in English in the code, with names in braces.
 */

// The desk sends texts in the same form.
import type { TextValues } from "@chatten/desk-protocol";

/** Finds the names in braces. */
const NAME_PATTERN = /\{([a-zA-Z]+)\}/gu;

/** A text without names. */
const NO_VALUES: TextValues = {};

/**
 * Puts the values into a text.
 *
 * @param text The text with names in braces.
 * @param values The values by name.
 * @returns The finished text.
 */
export function fillIn(text: string, values: TextValues): string {

  // A name without a value stays visible, so that the mistake is found.
  return text.replaceAll(NAME_PATTERN, (placeholder, name: string) => values[name] ?? placeholder);
}

/**
 * Says something in the language of the person.
 *
 * @param text The English text, with names in braces.
 * @param values The values by name.
 * @returns The finished text.
 */
export function translate(text: string, values: TextValues = NO_VALUES): string {

  // English is the only language so far.
  return fillIn(text, values);
}
