/**
 * Key cards. Buddies exchange them once, and then find each other's pages on Incordex forever.
 */

// Cards are four hashes or keys of the same length.
import { computeTaggedHash } from "@incordex/cryptography";
import {
  type BinaryReader,
  concatenateBytes,
  convertBytesToBigInteger,
  convertBytesToHexadecimal,
  convertHexadecimalToBytes,
  decodeCompletely,
} from "@incordex/primitives";

/** Every field of a card has this many bytes. */
const FIELD_BYTE_LENGTH = 32;

/** Separates safety numbers from all other hashes. */
const SAFETY_NUMBER_TAG = "chatten/safety-number";

/** How many digits a safety number has. */
const SAFETY_NUMBER_LENGTH = 30;

/** The number above the largest safety number. */
const SAFETY_NUMBER_LIMIT = 1_000_000_000_000_000_000_000_000_000_000n;

/** Five digits at a time are easy to read aloud. */
const SAFETY_NUMBER_GROUPS = /\d{5}/gu;

/** The digit that fills short numbers. */
const FILLING_DIGIT = "0";

/** Separates the groups. */
const GROUP_SEPARATOR = " ";

/** The public half of an identity. All fields are hexadecimal digits. */
export interface KeyCard {

  /** The public key with which others agree on a shared secret. */
  readonly agreementKey: string;

  /** The owner of the wallet that pays for the pages. */
  readonly walletOwner: string;

  /** The owner of the beacon coin, which leads to the cabinet on Incordex. */
  readonly beaconOwner: string;

  /** The hash of the public key that a quantum computer cannot break. The key itself is sent when it is needed. */
  readonly latticeKeyHash: string;
}

/**
 * Writes a card.
 *
 * @param card The card.
 * @returns The bytes.
 */
export function encodeKeyCard(card: KeyCard): Uint8Array {

  // The order of the fields is part of the format.
  return concatenateBytes([
    convertHexadecimalToBytes(card.agreementKey),
    convertHexadecimalToBytes(card.walletOwner),
    convertHexadecimalToBytes(card.beaconOwner),
    convertHexadecimalToBytes(card.latticeKeyHash),
  ]);
}

/**
 * Reads one field.
 *
 * @param reader The reader in front of the field.
 * @returns The hexadecimal digits.
 */
function readField(reader: BinaryReader): string {

  // All fields have the same length.
  return convertBytesToHexadecimal(reader.readBytes(FIELD_BYTE_LENGTH));
}

/**
 * Reads the fields of a card.
 *
 * @param reader The reader at the start of the card.
 * @returns The card.
 */
function readKeyCard(reader: BinaryReader): KeyCard {

  // Read the fields in the order in which they were written.
  return { agreementKey: readField(reader), walletOwner: readField(reader), beaconOwner: readField(reader), latticeKeyHash: readField(reader) };
}

/**
 * Decodes a card.
 *
 * @param bytes The bytes.
 * @returns The card. The function throws when the length is wrong.
 */
export function decodeKeyCard(bytes: Uint8Array): KeyCard {

  // The card must fill all bytes.
  return decodeCompletely(bytes, readKeyCard);
}

/**
 * Tells whether two cards belong to the same identity.
 *
 * @param leftCard The first card.
 * @param rightCard The second card.
 * @returns True when all fields are equal.
 */
export function areKeyCardsEqual(leftCard: KeyCard, rightCard: KeyCard): boolean {

  // Compare each field.
  return (
    leftCard.agreementKey === rightCard.agreementKey &&
    leftCard.walletOwner === rightCard.walletOwner &&
    leftCard.beaconOwner === rightCard.beaconOwner &&
    leftCard.latticeKeyHash === rightCard.latticeKeyHash
  );
}

/**
 * Computes a number that both buddies can compare on the phone. Equal numbers prove that nobody swapped the keys.
 *
 * @param leftCard One card.
 * @param rightCard The other card. The order of the cards does not matter.
 * @returns Six groups of five digits.
 */
export function computeSafetyNumber(leftCard: KeyCard, rightCard: KeyCard): string {

  // Both sides must hash the cards in the same order.
  const orderedCards = leftCard.agreementKey < rightCard.agreementKey ? [encodeKeyCard(leftCard), encodeKeyCard(rightCard)] : [encodeKeyCard(rightCard), encodeKeyCard(leftCard)];

  // Shorten the hash to a number that people can read.
  const safetyNumber = convertBytesToBigInteger(computeTaggedHash(SAFETY_NUMBER_TAG, orderedCards)) % SAFETY_NUMBER_LIMIT;

  // Insert a space behind every fifth digit.
  return safetyNumber.toString().padStart(SAFETY_NUMBER_LENGTH, FILLING_DIGIT).replace(SAFETY_NUMBER_GROUPS, `$&${GROUP_SEPARATOR}`).trim();
}
