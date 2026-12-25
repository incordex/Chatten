/**
 * Reads the named groups of a pattern without exposing missing values.
 */

/** The named groups of a match. A group that is not there has no entry, so the reader gives a standard value. */
export type PatternGroups = Readonly<Partial<Record<string, string>>>;

/** The groups of a text that does not match. */
const NO_GROUPS: PatternGroups = {};

/**
 * Matches a text and reads the named groups.
 *
 * @param pattern The pattern, which must not have the global flag.
 * @param text The text.
 * @returns The groups. They are empty when the text does not match.
 */
export function readPatternGroups(pattern: RegExp, text: string): PatternGroups {

  // Without a match, there is an empty list in place of the native null.
  const [groups = NO_GROUPS] = Array.from(text.matchAll(new RegExp(pattern.source, `${pattern.flags}g`)), (match) => match.groups ?? NO_GROUPS);

  // Return the groups of the first match.
  return groups;
}
