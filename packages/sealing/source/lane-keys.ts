/**
 * Lanes. Everybody writes the pages of a chat into a lane of their own, and only the two buddies can find it.
 *
 * Each page lies in a slot whose name looks random. Without the shared secret nobody can tell
 * which slots belong together, who the reader is, or where the next page will appear.
 */

// The key agreement and the key derivation.
import { x25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import type { Identity, KeyCard } from "@chatten/identity";
import { concatenateBytes, convertBytesToHexadecimal, convertHexadecimalToBytes, convertTextToBytes, encodeUnsigned32 } from "@incordex/primitives";

/** Every key has this many bytes. */
const KEY_BYTE_LENGTH = 32;

/** Separates the keys of chats from all other keys. */
const CONVERSATION_SALT = "chatten/conversation/1";

/** Separates the keys of the diary from all other keys. */
const DIARY_SALT = convertTextToBytes("chatten/diary/1");

/** Separates the keys of the own pictures from all other keys. */
const PICTURE_SALT = convertTextToBytes("chatten/picture/1");

/** Separates photos and files from everything else. */
const FILE_SALT = convertTextToBytes("chatten/file/1");

/** Separates chat rooms from everything else. */
const ROOM_SALT = convertTextToBytes("chatten/room/1");

/** The purpose of the key that gives a room its name. */
const ROOM_NAME_PURPOSE = convertTextToBytes("name");

/** So many bytes tell rooms apart. */
const ROOM_NAME_BYTE_LENGTH = 16;

/** The start of the name of every room. No screen name can contain the colon. */
const ROOM_NAME_START = "room:";

/** The purpose of the key that seals content. */
const CONTENT_PURPOSE = convertTextToBytes("content");

/** The purpose of the key that names slots. */
const SLOT_PURPOSE = convertTextToBytes("slots");

/** The two keys that belong to a chat or to a diary. */
export interface LaneKeys {

  /** Seals the content. */
  readonly contentKey: Uint8Array;

  /** Names the slots. */
  readonly slotKey: Uint8Array;
}

/**
 * Splits one secret into two keys.
 *
 * @param secret The secret.
 * @param salt What the keys are for.
 * @returns The keys.
 */
function splitSecret(secret: Uint8Array, salt: Uint8Array): LaneKeys {

  // Independent keys protect content and names.
  return { contentKey: hkdf(sha256, secret, salt, CONTENT_PURPOSE, KEY_BYTE_LENGTH), slotKey: hkdf(sha256, secret, salt, SLOT_PURPOSE, KEY_BYTE_LENGTH) };
}

/**
 * Puts two public keys into an order that does not depend on who asks.
 *
 * @param leftKey One key.
 * @param rightKey The other key.
 * @returns Both keys in order.
 */
function orderKeys(leftKey: string, rightKey: string): readonly string[] {

  // Compare the hexadecimal digits.
  return leftKey < rightKey ? [leftKey, rightKey] : [rightKey, leftKey];
}

/**
 * Derives the keys that two buddies share.
 *
 * @param identity The own identity.
 * @param buddyCard The card of the buddy.
 * @returns The keys, which are the same on both sides. The function throws when the card is a trap.
 */
export function deriveConversationKeys(identity: Identity, buddyCard: KeyCard): LaneKeys {

  // Each side combines its own secret with the public key of the other side.
  const sharedSecret = x25519.getSharedSecret(identity.agreementSecretKey, convertHexadecimalToBytes(buddyCard.agreementKey));

  // Both sides must use the public keys in the same order.
  const orderedKeys = orderKeys(identity.keyCard.agreementKey, buddyCard.agreementKey);

  // Bind the keys to exactly these two people.
  return splitSecret(sharedSecret, convertTextToBytes([CONVERSATION_SALT, ...orderedKeys].join("/")));
}

/**
 * Derives the keys for pages that only their owner can read.
 *
 * @param identity The own identity.
 * @returns The keys.
 */
export function deriveDiaryKeys(identity: Identity): LaneKeys {

  // The diary key is already secret.
  return splitSecret(identity.diaryKey, DIARY_SALT);
}

/**
 * Derives the keys for the pages with the own pictures. Only their owner can read them.
 *
 * @param identity The own identity.
 * @returns The keys.
 */
export function derivePictureKeys(identity: Identity): LaneKeys {

  // The same secret with another purpose gives independent keys.
  return splitSecret(identity.diaryKey, PICTURE_SALT);
}

/**
 * Derives the keys for the parts of one file. Whoever gets the message with the secret can read the file, and nothing else.
 *
 * @param secret The random secret of the file.
 * @returns The keys.
 */
export function deriveFileKeys(secret: Uint8Array): LaneKeys {

  // Every file has its own secret.
  return splitSecret(secret, FILE_SALT);
}

/**
 * Derives the keys of a chat room. Everybody who was invited has the secret.
 *
 * @param secret The random secret of the room.
 * @returns The keys.
 */
export function deriveRoomKeys(secret: Uint8Array): LaneKeys {

  // Every room has its own secret.
  return splitSecret(secret, ROOM_SALT);
}

/**
 * Names a chat room. The name grows from the secret, so nobody can give a room the name of another one.
 *
 * @param secret The random secret of the room.
 * @returns A name that is no screen name.
 */
export function nameRoom(secret: Uint8Array): string {

  // The name tells nothing about the keys.
  return `${ROOM_NAME_START}${convertBytesToHexadecimal(hkdf(sha256, secret, ROOM_SALT, ROOM_NAME_PURPOSE, ROOM_NAME_BYTE_LENGTH))}`;
}

/**
 * Names the slot of a page.
 *
 * @param slotKey The key that names slots.
 * @param authorKey The public key of the writer, which separates the lanes of the two buddies.
 * @param pageIndex The position of the page in the lane.
 * @returns Hexadecimal digits that look random.
 */
export function computeSlot(slotKey: Uint8Array, authorKey: string, pageIndex: number): string {

  // Only the two buddies can compute this.
  return convertBytesToHexadecimal(hmac(sha256, slotKey, concatenateBytes([convertHexadecimalToBytes(authorKey), encodeUnsigned32(pageIndex)])));
}
