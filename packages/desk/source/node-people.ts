/**
 * Decides whose data the own node holds: the person, and everybody on the buddy list.
 */

// The people and their addresses.
import { NO_GROUP, type StoredContact } from "@chatten/account-store";
import type { NodePerson } from "@chatten/node-keeper";
import { convertHexadecimalToBytes } from "@incordex/primitives";
import { encodeAddress } from "@incordex/wallet";
import type { OpenAccount } from "./open-account.ts";

/**
 * Lists the buddies.
 *
 * @param contacts Everybody the person knows, and the rooms.
 * @returns The people on the buddy list with a known key. Strangers and blocked people are left out.
 */
function listBuddies(contacts: readonly StoredContact[]): readonly NodePerson[] {

  // The key card names the wallet, and the wallet pays for everything that somebody saves.
  return contacts.flatMap((contact) =>
    contact.groupName !== NO_GROUP && !contact.isBlocked && !contact.room.isPresent && contact.card.isPresent
      ? [{ screenName: contact.screenName, isOwn: false, walletAddress: encodeAddress(convertHexadecimalToBytes(contact.card.value.walletOwner)) }]
      : [],
  );
}

/**
 * Lists everybody whose data the own node holds.
 *
 * @param account The open account.
 * @returns The person at this computer, and then the buddies.
 */
export function listNodePeople(account: OpenAccount): readonly NodePerson[] {

  // The own chats matter most.
  return [{ screenName: account.screenName, isOwn: true, walletAddress: account.archiveClient.walletAddress }, ...listBuddies(account.contactBook.readState().contacts)];
}
