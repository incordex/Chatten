/**
 * Sorts the buddies into the groups that the buddy list shows.
 */

// The state and the names.
import type { BuddyView, DeskSnapshot } from "@chatten/desk-protocol";
import { nameBuddy } from "../foundation/buddy-names.ts";

/** The pages of the buddy list. */
export type BuddyListTab = "online" | "setup";

/** The order inside of a group. */
export type BuddyOrder = "presence" | "name" | "newest";

/** What the person wants to see. */
export interface GroupOptions {

  /** The page. */
  readonly tab: BuddyListTab;

  /** The order inside of a group. */
  readonly order: BuddyOrder;

  /** Whether groups without anybody are visible. */
  readonly areEmptyGroupsVisible: boolean;

  /** The words of the search, or an empty text. */
  readonly query: string;
}

/** One group with the buddies that it shows. */
export interface BuddyGroup {

  /** The name. */
  readonly name: string;

  /** Whether the person can rename, move and delete the group. */
  readonly isOwn: boolean;

  /** The numbers behind the name. */
  readonly countText: string;

  /** The buddies. */
  readonly buddies: readonly BuddyView[];
}

/** The group of strangers who wrote first. */
const REQUEST_GROUP = "Want to Talk";

/** The group of all chat rooms. */
const ROOM_GROUP = "Chat Rooms";

/** The group of buddies at the top. */
const FAVORITE_GROUP = "Favorites";

/** The group of people who only wrote a message. */
const RECENT_GROUP = "Recent";

/** The group of everybody who is not online. */
const OFFLINE_GROUP = "Offline";

/** The group with the results of the search. */
const RESULT_GROUP = "Found";

/** Nobody has this group. It stands for people who are not on the list. */
const NO_GROUP = "";

/** The number of elements in an empty list. */
const NOTHING = 0;

/** The places of the kinds of presence when the order follows them. */
const PRESENCE_RANKS: Readonly<Record<BuddyView["presence"], number>> = { online: 0, away: 1, offline: 2 };

/** Tells whether a buddy belongs somewhere. */
type BuddyTest = (buddy: BuddyView) => boolean;

/**
 * Selects buddies.
 *
 * @param buddies The buddies.
 * @param isWanted Tells whether a buddy is wanted.
 * @returns The buddies in the same order.
 */
function selectBuddies(buddies: readonly BuddyView[], isWanted: BuddyTest): readonly BuddyView[] {

  // Everybody is tested alone.
  return buddies.filter(isWanted);
}

/**
 * Compares two buddies by their names.
 *
 * @param leftBuddy The first buddy.
 * @param rightBuddy The second buddy.
 * @returns A negative number when the first one comes first.
 */
function compareNames(leftBuddy: BuddyView, rightBuddy: BuddyView): number {

  // The language of the person decides about special letters.
  return nameBuddy(leftBuddy).localeCompare(nameBuddy(rightBuddy));
}

/** Compares two buddies in each of the orders. */
const COMPARISONS: Readonly<Record<BuddyOrder, (leftBuddy: BuddyView, rightBuddy: BuddyView) => number>> = {
  presence: (leftBuddy, rightBuddy) => PRESENCE_RANKS[leftBuddy.presence] - PRESENCE_RANKS[rightBuddy.presence] || compareNames(leftBuddy, rightBuddy),
  name: compareNames,
  newest: (leftBuddy, rightBuddy) => rightBuddy.lastMessageAt - leftBuddy.lastMessageAt || compareNames(leftBuddy, rightBuddy),
};

/**
 * Sorts buddies.
 *
 * @param buddies The buddies.
 * @param order The order.
 * @returns The buddies in this order.
 */
function sortBuddies(buddies: readonly BuddyView[], order: BuddyOrder): readonly BuddyView[] {

  // The list itself stays the same.
  return buddies.toSorted(COMPARISONS[order]);
}

/**
 * Tells whether a buddy can be reached.
 *
 * @param buddy The buddy.
 * @returns True also for buddies who are away.
 */
function isReachable(buddy: BuddyView): boolean {

  // Somebody who is away gets messages too.
  return buddy.presence !== "offline";
}

/**
 * Tells whether this is a chat room in which the person sits.
 *
 * @param buddy The buddy or the room.
 * @returns False for rooms that the person has left. They are only a memory.
 */
function isOpenRoom(buddy: BuddyView): boolean {

  // Buddies are never rooms.
  return buddy.isRoom && !buddy.hasLeftRoom;
}

/**
 * Tells whether a buddy fits to the search.
 *
 * @param buddy The buddy.
 * @param query The words in lower case.
 * @returns True when one of the names or the note contains them.
 */
function fitsQuery(buddy: BuddyView, query: string): boolean {

  // People remember different things.
  return [buddy.screenName, buddy.nickname, buddy.note].join("\n").toLowerCase().includes(query);
}

/**
 * Creates a group.
 *
 * @param name The name.
 * @param buddies The buddies in it.
 * @returns The group.
 */
function createFixedGroup(name: string, buddies: readonly BuddyView[]): BuddyGroup {

  // The program made it, so it cannot be changed.
  return { name, isOwn: false, countText: `(${buddies.length})`, buddies };
}

/**
 * Creates the groups of the person.
 *
 * @param groupNames The names in order.
 * @param buddies The buddies in order.
 * @param options What the person wants to see.
 * @returns The groups.
 */
function createOwnGroups(groupNames: readonly string[], buddies: readonly BuddyView[], options: GroupOptions): readonly BuddyGroup[] {

  // Every group collects its members.
  return groupNames.map((name) => {

    // Collect everybody in the group.
    const members = selectBuddies(buddies, (buddy) => buddy.groupName === name);

    // Find out who is online.
    const onlineMembers = selectBuddies(members, isReachable);

    // The numbers mean "online of all". The first page has favorites and offline buddies in other places.
    return {
      name,
      isOwn: true,
      countText: `(${onlineMembers.length}/${members.length})`,
      buddies: options.tab === "online" ? selectBuddies(onlineMembers, (buddy) => !buddy.isFavorite) : members,
    };
  });
}

/**
 * Leaves out groups that show nobody.
 *
 * @param groups The groups.
 * @returns The other groups.
 */
function leaveOutEmpty(groups: readonly BuddyGroup[]): readonly BuddyGroup[] {

  // They would only take space.
  return groups.filter((group) => group.buddies.length > NOTHING);
}

/**
 * Creates the groups of a page.
 *
 * @param snapshot The state.
 * @param options What the person wants to see.
 * @returns The groups in order.
 */
export function createGroups(snapshot: Pick<DeskSnapshot, "buddies" | "groupNames">, options: GroupOptions): readonly BuddyGroup[] {

  // The order is the same in all groups.
  const buddies = sortBuddies(snapshot.buddies, options.order);

  // Capital letters make no difference.
  const query = options.query.trim().toLowerCase();

  // A search looks everywhere.
  if (query !== NO_GROUP) {

    // One group is enough for the results.
    return [createFixedGroup(RESULT_GROUP, selectBuddies(buddies, (buddy) => fitsQuery(buddy, query)))];
  }

  // Strangers wait at the top.
  const requestGroup = createFixedGroup(REQUEST_GROUP, selectBuddies(buddies, (buddy) => buddy.isRequest));

  // People without a group only wrote a message.
  const recentGroup = createFixedGroup(RECENT_GROUP, selectBuddies(buddies, (buddy) => buddy.groupName === NO_GROUP && !buddy.isRequest && !isOpenRoom(buddy)));

  // Rooms stay together, wherever their members are.
  const roomGroup = createFixedGroup(ROOM_GROUP, selectBuddies(buddies, (buddy) => isOpenRoom(buddy) && !(options.tab === "online" && buddy.isFavorite)));

  // These are the groups of the person.
  const ownGroups = createOwnGroups(snapshot.groupNames, buddies, options);

  // The second page arranges the groups, so it shows all of them.
  if (options.tab === "setup") {

    // Empty groups can get members there.
    return [...ownGroups, ...leaveOutEmpty([roomGroup, recentGroup])];
  }

  // Favorites stay at the top even when they are offline.
  const favoriteGroup = createFixedGroup(FAVORITE_GROUP, selectBuddies(buddies, (buddy) => buddy.isFavorite && (buddy.groupName !== NO_GROUP || isOpenRoom(buddy))));

  // Everybody else who is offline stands at the end.
  const offlineGroup = createFixedGroup(OFFLINE_GROUP, selectBuddies(buddies, (buddy) => !isReachable(buddy) && !buddy.isFavorite && buddy.groupName !== NO_GROUP));

  // The person decides about empty groups.
  return [...leaveOutEmpty([requestGroup, favoriteGroup, roomGroup]), ...(options.areEmptyGroupsVisible ? ownGroups : leaveOutEmpty(ownGroups)), ...leaveOutEmpty([recentGroup, offlineGroup])];
}
