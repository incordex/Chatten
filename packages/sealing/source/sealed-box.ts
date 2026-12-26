/**
 * Seals bytes so that only the owner of the key can read them, and nobody can change them unnoticed.
 */

// The cipher comes from an audited library.
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { ABSENT, concatenateBytes, convertTextToBytes, createPresent, decodeCompletely, encodeByteString, type Optional } from "@incordex/primitives";

/** The cipher needs this many random bytes for every box. So many can be chosen at random without ever repeating. */
const NONCE_BYTE_LENGTH = 24;

/** The start of a byte array. */
const FIRST_POSITION = 0;

/** Boxes on Incordex grow in steps of this many bytes, so that their size says little about the length of a message. */
const PAGE_PADDING_STEP = 256;

/**
 * Fills bytes up to the next step.
 *
 * @param content The bytes.
 * @param paddingStep The size of a step in bytes.
 * @returns The length, the bytes and zeros.
 */
function addPadding(content: Uint8Array, paddingStep: number): Uint8Array {

  // The length tells where the zeros start.
  const measuredContent = encodeByteString(content);

  // Round the size up.
  const paddedByteLength = Math.ceil(measuredContent.length / paddingStep) * paddingStep;

  // New byte arrays consist of zeros.
  return concatenateBytes([measuredContent, new Uint8Array(paddedByteLength - measuredContent.length)]);
}

/**
 * Removes the zeros again.
 *
 * @param paddedContent The length, the bytes and zeros.
 * @returns The bytes.
 */
function removePadding(paddedContent: Uint8Array): Uint8Array {

  // The content was authentic, so only its length matters.
  return decodeCompletely(paddedContent, (reader) => {

    // Read the content.
    const content = reader.readByteString();

    // Skip the zeros.
    reader.readBytes(paddedContent.length - encodeByteString(content).length);

    // Return the content alone.
    return content;
  });
}

/**
 * Seals bytes.
 *
 * @param key The secret key.
 * @param content The readable bytes.
 * @param purpose Where the box belongs. A box that was moved to another place does not open.
 * @param paddingStep The box grows in steps of this many bytes. Whoever opens it does not need to know the step.
 * @returns The box.
 */
export function sealBytes(key: Uint8Array, content: Uint8Array, purpose: string, paddingStep = PAGE_PADDING_STEP): Uint8Array {

  // Every box needs new random bytes.
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTE_LENGTH));

  // Whoever opens the box needs the random bytes too.
  return concatenateBytes([nonce, xchacha20poly1305(key, nonce, convertTextToBytes(purpose)).encrypt(addPadding(content, paddingStep))]);
}

/**
 * Opens a box.
 *
 * @param key The secret key.
 * @param box The box.
 * @param purpose Where the box was found.
 * @returns The readable bytes, or an absent value when the key, the place or the box is wrong.
 */
export function openBox(key: Uint8Array, box: Uint8Array, purpose: string): Optional<Uint8Array> {

  // The cipher reports every problem with an error.
  try {

    // The random bytes are in front.
    const nonce = box.subarray(FIRST_POSITION, NONCE_BYTE_LENGTH);

    // Decrypt and check the rest.
    const paddedContent = xchacha20poly1305(key, nonce, convertTextToBytes(purpose)).decrypt(box.subarray(NONCE_BYTE_LENGTH));

    // Return the content alone.
    return createPresent(removePadding(paddedContent));
  } catch {

    // The caller only has to know that the box stays closed.
    return ABSENT;
  }
}
