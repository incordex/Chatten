/**
 * The names of the groups that everybody has from the start. They are kept in English, and shown in the language of the
 * person, so that a buddy list looks right after a change of the language.
 */

// A name can be missing in the list.
import { findFirst } from "@incordex/primitives";
import { translate } from "./language.ts";

/** The groups of a new buddy list. */
const STANDARD_GROUP_NAMES: readonly string[] = ["Buddies", "Family", "Co-Workers"];

/**
 * Shows the name of a group.
 *
 * @param groupName The name as it is kept.
 * @returns The name in the language of the person. Names that somebody has typed stay as they are.
 */
export function showGroupName(groupName: string): string {

  // A group that somebody has called "Open" must not turn into "Öffnen".
  return STANDARD_GROUP_NAMES.includes(groupName) ? translate(groupName) : groupName;
}

/**
 * Shows the names of groups.
 *
 * @param groupNames The names as they are kept.
 * @returns The names in the language of the person.
 */
export function showGroupNames(groupNames: readonly string[]): readonly string[] {

  // The order stays the same.
  return groupNames.map(showGroupName);
}

/**
 * Reads the name of a group from a text field.
 *
 * @param shownName The name in the language of the person.
 * @returns The name as it is kept.
 */
export function readGroupName(shownName: string): string {

  // Look for a group that everybody has.
  const standardName = findFirst(STANDARD_GROUP_NAMES, (groupName) => translate(groupName) === shownName.trim());

  // Every other name counts as it is.
  return standardName.isPresent ? standardName.value : shownName;
}
