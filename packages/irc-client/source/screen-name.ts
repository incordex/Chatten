/**
 * Screen names. They are the account names and nicknames of IRC.
 */

/** A screen name starts with a letter and has at most sixteen characters, as in the original messenger. */
const SCREEN_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]{1,15}$/u;

/**
 * Tells whether a text can be a screen name.
 *
 * @param text The text.
 * @returns True when every IRC server accepts it and it cannot smuggle in other commands.
 */
export function isScreenName(text: string): boolean {

  // Only harmless characters are allowed.
  return SCREEN_NAME_PATTERN.test(text);
}

/**
 * Brings a screen name into the form in which names are compared.
 *
 * @param screenName The screen name as typed.
 * @returns The name in lower case.
 */
export function normalizeScreenName(screenName: string): string {

  // IRC does not distinguish capital letters.
  return screenName.toLowerCase();
}
