/**
 * Remembers which chats have a tab in the shared window. A window that is just opening reads the list.
 */

/** Where the names are kept. */
const OPEN_CHATS_KEY = "chatten-open-chats";

/** No chat is open. */
const NO_CHATS = "[]";

/**
 * Reads which chats have a tab.
 *
 * @returns The names, in the order of the tabs.
 */
export function readOpenChats(): readonly string[] {

  // Only this program writes here.
  return JSON.parse(localStorage.getItem(OPEN_CHATS_KEY) ?? NO_CHATS) as readonly string[];
}

/**
 * Keeps which chats have a tab.
 *
 * @param screenNames The names.
 * @returns Nothing.
 */
export function keepOpenChats(screenNames: readonly string[]): void {

  // Write them as text.
  localStorage.setItem(OPEN_CHATS_KEY, JSON.stringify(screenNames));
}

/**
 * Tells whether a chat has a tab.
 *
 * @param screenName The buddy.
 * @returns True when it has one.
 */
function hasOpenChat(screenName: string): boolean {

  // Capital letters do not make another buddy.
  return readOpenChats().some((openName) => openName.toLowerCase() === screenName.toLowerCase());
}

/**
 * Adds a chat to the list.
 *
 * @param screenName The buddy.
 * @returns Nothing.
 */
export function addOpenChat(screenName: string): void {

  // Every buddy has one tab.
  if (!hasOpenChat(screenName)) {

    // New tabs are at the end.
    keepOpenChats([...readOpenChats(), screenName]);
  }
}
