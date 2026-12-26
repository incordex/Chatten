/**
 * Arranges the groups of the buddy list.
 */

// Groups are names. Each contact knows its own.
import { type AccountState, NO_GROUP, type StoredContact } from "@chatten/account-store";
import { findFirst } from "@incordex/primitives";

/** The parts of the state that groups can change. */
export type GroupChange = Partial<Pick<AccountState, "contacts" | "groupNames">>;

/** The longest name of a group. */
const MAXIMUM_NAME_LENGTH = 40;

/** The start of a text. */
const FIRST_POSITION = 0;

/**
 * Lists the groups that contacts belong to.
 *
 * @param contacts The contacts.
 * @returns The names of the groups. They can repeat.
 */
function listContactGroups(contacts: readonly StoredContact[]): readonly string[] {

  // People without a group are not on the buddy list.
  return contacts.flatMap((contact) => (contact.groupName === NO_GROUP ? [] : [contact.groupName]));
}

/**
 * Lists all groups.
 *
 * @param state The state of the account.
 * @returns The groups in the order of the person, followed by new ones, each of them once.
 */
export function listGroupNames(state: Pick<AccountState, "contacts" | "groupNames">): readonly string[] {

  // A set keeps the order and drops repeated names.
  return Array.from(new Set([...state.groupNames, ...listContactGroups(state.contacts)]));
}

/**
 * Makes a typed name fit for a group.
 *
 * @param groupName The name as typed.
 * @returns The name without spaces around it.
 */
export function cleanGroupName(groupName: string): string {

  // Longer names would not fit into the window.
  return groupName.trim().slice(FIRST_POSITION, MAXIMUM_NAME_LENGTH);
}

/**
 * Makes several typed names fit for groups.
 *
 * @param groupNames The names as typed.
 * @returns The names without spaces around them.
 */
function cleanGroupNames(groupNames: readonly string[]): readonly string[] {

  // Each name is cleaned alone.
  return groupNames.map(cleanGroupName);
}

/**
 * Leaves one name out of a list.
 *
 * @param groupNames The names.
 * @param unwantedName The name.
 * @returns All others in the same order.
 */
function leaveOut(groupNames: readonly string[], unwantedName: string): readonly string[] {

  // Names never repeat.
  return groupNames.filter((groupName) => groupName !== unwantedName);
}

/**
 * Moves everybody from one group to another.
 *
 * @param contacts The contacts.
 * @param oldName The group that they leave.
 * @param newName The group that they join.
 * @returns The changed contacts.
 */
function moveMembers(contacts: readonly StoredContact[], oldName: string, newName: string): readonly StoredContact[] {

  // Everybody else stays.
  return contacts.map((contact) => (contact.groupName === oldName ? { ...contact, groupName: newName } : contact));
}

/**
 * Replaces the name of a group in the list of names.
 *
 * @param groupNames The names.
 * @param oldName The old name.
 * @param newName The new name.
 * @returns The names in the same order.
 */
function replaceName(groupNames: readonly string[], oldName: string, newName: string): readonly string[] {

  // The new name takes the place of the old one.
  return groupNames.map((groupName) => (groupName === oldName ? newName : groupName));
}

/**
 * Brings the groups into a new order.
 *
 * @param state The state of the account.
 * @param wantedNames The names in the new order. New names become new groups.
 * @returns The change.
 */
export function arrangeGroups(state: AccountState, wantedNames: readonly string[]): GroupChange {

  // A window with an older list must not lose a group.
  const allNames = [...cleanGroupNames(wantedNames), ...listGroupNames(state)];

  // A group without a name would mean "not on the list".
  return { groupNames: leaveOut(Array.from(new Set(allNames)), NO_GROUP) };
}

/**
 * Gives a group another name. When the other name exists already, both groups become one.
 *
 * @param state The state of the account.
 * @param oldName The old name.
 * @param typedName The new name as typed.
 * @returns The change.
 */
export function renameGroup(state: AccountState, oldName: string, typedName: string): GroupChange {

  // Spaces around the name are typing errors.
  const newName = cleanGroupName(typedName);

  // An empty name changes nothing.
  return newName === NO_GROUP ? {} : { groupNames: Array.from(new Set(replaceName(listGroupNames(state), oldName, newName))), contacts: moveMembers(state.contacts, oldName, newName) };
}

/**
 * Deletes a group. Its members move to the first of the other groups.
 *
 * @param state The state of the account.
 * @param groupName The group.
 * @returns The change.
 */
export function deleteGroup(state: AccountState, groupName: string): GroupChange {

  // Collect the others.
  const otherNames = leaveOut(listGroupNames(state), groupName);

  // Somebody has to take the members.
  const firstName = findFirst(otherNames, () => true);

  // The last group stays.
  return firstName.isPresent ? { groupNames: otherNames, contacts: moveMembers(state.contacts, groupName, firstName.value) } : {};
}
