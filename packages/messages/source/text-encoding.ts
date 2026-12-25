/**
 * Texts and truth values in the binary format of Incordex.
 */

// The shared binary format supplies the building blocks.
import { type BinaryReader, convertTextToBytes, DecodingError, encodeByteString, encodeUnsigned32 } from "@incordex/primitives";

/** The number that stands for false. */
const FALSE_CODE = 0;

/** The number that stands for true. */
const TRUE_CODE = 1;

/** Refuses bytes that are not valid UTF-8, because they come from other people. */
const STRICT_TEXT_DECODER = new TextDecoder("utf-8", { fatal: true });

/**
 * Writes a text with its length in front.
 *
 * @param text The text to write.
 * @returns The encoded text.
 */
export function encodeText(text: string): Uint8Array {

  // The length tells the reader where the text ends.
  return encodeByteString(convertTextToBytes(text));
}

/**
 * Reads a text with its length in front.
 *
 * @param reader The reader in front of the length.
 * @returns The text. The function throws when the bytes are not a text.
 */
export function readText(reader: BinaryReader): string {

  // Take the bytes first, because their length can be wrong too.
  const textBytes = reader.readByteString();

  // The native decoder reports broken text with an error of its own.
  try {

    // Turn the bytes into text.
    return STRICT_TEXT_DECODER.decode(textBytes);
  } catch {

    // Callers only have to know one kind of error.
    throw new DecodingError("A text is not valid UTF-8.");
  }
}

/**
 * Writes a truth value.
 *
 * @param isTrue The truth value.
 * @returns The encoded number.
 */
export function encodeBoolean(isTrue: boolean): Uint8Array {

  // One number is enough.
  return encodeUnsigned32(isTrue ? TRUE_CODE : FALSE_CODE);
}

/**
 * Reads a truth value.
 *
 * @param reader The reader in front of the number.
 * @returns The truth value.
 */
export function readBoolean(reader: BinaryReader): boolean {

  // Everything but the number for true counts as false.
  return reader.readUnsigned32() === TRUE_CODE;
}
