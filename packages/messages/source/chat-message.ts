/**
 * One instant message.
 */

// Messages use the shared binary format.
import {
  type BinaryReader,
  concatenateBytes,
  convertBytesToHexadecimal,
  convertHexadecimalToBytes,
  DecodingError,
  encodeUnsigned32,
  encodeUnsigned64,
} from "@incordex/primitives";
import { encodeBoolean, encodeText, readBoolean, readText } from "./text-encoding.ts";

/** The most characters of one message. The original messenger had the same limit. */
export const MAXIMUM_TEXT_LENGTH = 1_024;

/** The colors that a writer can choose. The position in the list is part of the format. */
export const TEXT_COLORS: readonly string[] = ["#000000", "#ff0000", "#0000ff", "#008000", "#800080", "#ff8000", "#008080", "#808080"];

/** The position of the standard color. */
const STANDARD_COLOR_INDEX = 0;

/** How many random bytes identify a message. */
const IDENTIFIER_BYTE_LENGTH = 16;

/** The latest time that the native date type can show, in milliseconds. */
const LATEST_POSSIBLE_TIME = 8_640_000_000_000_000n;

/** How a message looks. */
export interface TextStyle {

  /** Whether the letters are thick. */
  readonly isBold: boolean;

  /** Whether the letters lean to the right. */
  readonly isItalic: boolean;

  /** Whether a line runs below the letters. */
  readonly isUnderlined: boolean;

  /** The position of the color in the list of colors. */
  readonly colorIndex: number;
}

/** The look of a message without any formatting. */
export const PLAIN_STYLE: TextStyle = { isBold: false, isItalic: false, isUnderlined: false, colorIndex: STANDARD_COLOR_INDEX };

/** One instant message. */
export interface ChatMessage {

  /** Random hexadecimal digits. The same message arrives over IRC and over Incordex, and this tells that it is the same. */
  readonly identifier: string;

  /** When the writer pressed "Send", in milliseconds since 1970. */
  readonly sentAt: number;

  /** The words. */
  readonly text: string;

  /** How the words look. */
  readonly style: TextStyle;
}

/**
 * Creates a random identifier.
 *
 * @returns The hexadecimal digits.
 */
export function createIdentifier(): string {

  // So many random bytes never repeat.
  return convertBytesToHexadecimal(crypto.getRandomValues(new Uint8Array(IDENTIFIER_BYTE_LENGTH)));
}

/**
 * Creates a message that is sent right now.
 *
 * @param text The words.
 * @param style How the words look.
 * @returns The message.
 */
export function createChatMessage(text: string, style: TextStyle): ChatMessage {

  // Stamp the message with the clock of this computer.
  return { identifier: createIdentifier(), sentAt: Date.now(), text, style };
}

/**
 * Writes the look of a message.
 *
 * @param style The look.
 * @returns The encoded look.
 */
function encodeTextStyle(style: TextStyle): Uint8Array {

  // The order of the fields is part of the format.
  return concatenateBytes([encodeBoolean(style.isBold), encodeBoolean(style.isItalic), encodeBoolean(style.isUnderlined), encodeUnsigned32(style.colorIndex)]);
}

/**
 * Reads the look of a message.
 *
 * @param reader The reader in front of the look.
 * @returns The look. The function throws when the color does not exist.
 */
function readTextStyle(reader: BinaryReader): TextStyle {

  // Read the fields in the order in which they were written.
  const style = { isBold: readBoolean(reader), isItalic: readBoolean(reader), isUnderlined: readBoolean(reader), colorIndex: reader.readUnsigned32() };

  // The color must be in the list.
  if (style.colorIndex >= TEXT_COLORS.length) {

    // Refuse the message.
    throw new DecodingError(`The color ${style.colorIndex} is unknown.`);
  }

  // Return the checked look.
  return style;
}

/**
 * Writes a message.
 *
 * @param message The message.
 * @returns The encoded message.
 */
export function encodeChatMessage(message: ChatMessage): Uint8Array {

  // The order of the fields is part of the format.
  return concatenateBytes([
    convertHexadecimalToBytes(message.identifier),
    encodeUnsigned64(BigInt(message.sentAt)),
    encodeText(message.text),
    encodeTextStyle(message.style),
  ]);
}

/**
 * Reads the time of a message.
 *
 * @param reader The reader in front of the time.
 * @returns The time in milliseconds. The function throws when no calendar can show it.
 */
function readSendingTime(reader: BinaryReader): number {

  // The field can hold far larger numbers than a date.
  const sendingTime = reader.readUnsigned64();

  // An impossible date would break the windows that show it.
  if (sendingTime > LATEST_POSSIBLE_TIME) {

    // Refuse the message.
    throw new DecodingError("The time of a message is impossible.");
  }

  // The number is now small enough for an ordinary number.
  return Number(sendingTime);
}

/**
 * Reads the words of a message.
 *
 * @param reader The reader in front of the words.
 * @returns The words. The function throws when there are too many.
 */
function readMessageText(reader: BinaryReader): string {

  // The text comes from another person.
  const text = readText(reader);

  // Chatten itself never writes longer messages.
  if (text.length > MAXIMUM_TEXT_LENGTH) {

    // Refuse the message.
    throw new DecodingError("A message is too long.");
  }

  // Return the checked words.
  return text;
}

/**
 * Reads a message.
 *
 * @param reader The reader in front of the message.
 * @returns The message. The function throws when the bytes make no sense.
 */
export function readChatMessage(reader: BinaryReader): ChatMessage {

  // Read the fields in the order in which they were written.
  return {
    identifier: convertBytesToHexadecimal(reader.readBytes(IDENTIFIER_BYTE_LENGTH)),
    sentAt: readSendingTime(reader),
    text: readMessageText(reader),
    style: readTextStyle(reader),
  };
}
