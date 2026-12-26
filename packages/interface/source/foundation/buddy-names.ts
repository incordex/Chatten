/**
 * The names of buddies as the person knows them.
 */

// The desk knows both names.
import type { BuddyView } from "@chatten/desk-protocol";

/** No nickname. */
const NO_NICKNAME = "";

/**
 * Chooses the name that stands everywhere in the windows.
 *
 * @param buddy The buddy.
 * @returns The nickname, or the screen name.
 */
export function nameBuddy(buddy: BuddyView): string {

  // Only the person sees the nickname.
  return buddy.nickname === NO_NICKNAME ? buddy.screenName : buddy.nickname;
}
