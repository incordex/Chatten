/**
 * What a whisper can say.
 */

// Whispers use the shared binary format.
import { type ChatMessage, encodeBoolean, encodeChatMessage, encodeText, readBoolean, readChatMessage, readText } from "@chatten/messages";
import { type BinaryReader, concatenateBytes, decodeCompletely, DecodingError, encodeUnsigned32, encodeUnsigned64 } from "@incordex/primitives";

/** The number of a message. */
const MESSAGE_CODE = 1;

/** The number of a status. */
const STATUS_CODE = 2;

/** The number of a warning. */
const WARNING_CODE = 3;

/** The highest warning level in percent. */
const MAXIMUM_WARNING_LEVEL = 100;

/** The most characters of an away message or of a profile. */
export const MAXIMUM_STATUS_TEXT_LENGTH = 400;

/** What buddies can see about a person. */
export interface PersonStatus {

  /** Whether the person has left the computer. */
  readonly isAway: boolean;

  /** The away message. It is empty while the person is at the computer. */
  readonly awayText: string;

  /** What the person wrote about themselves. */
  readonly profileText: string;

  /** How often the person was warned lately, in percent. */
  readonly warningLevel: number;
}

/** Carries an instant message. */
export interface MessageWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "message";

  /** The message. */
  readonly message: ChatMessage;
}

/** Carries the status of the sender. */
export interface StatusWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "status";

  /** When the status was sent, so that an old one never replaces a newer one. */
  readonly sentAt: number;

  /** The status. */
  readonly status: PersonStatus;
}

/** Warns the receiver. */
export interface WarningWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "warning";

  /** When the warning was sent, so that it counts only once. */
  readonly sentAt: number;
}

/** Every possible whisper. */
export type WhisperContent = MessageWhisper | StatusWhisper | WarningWhisper;

/**
 * Lists the parts of an encoded whisper.
 *
 * @param content The whisper.
 * @returns The number of the whisper followed by its fields.
 */
function encodeWhisperParts(content: WhisperContent): readonly Uint8Array[] {

  // Each kind of whisper has its own fields.
  switch (content.kind) {
    case "message":
      return [encodeUnsigned32(MESSAGE_CODE), encodeChatMessage(content.message)];
    case "status":
      return [
        encodeUnsigned32(STATUS_CODE),
        encodeUnsigned64(BigInt(content.sentAt)),
        encodeBoolean(content.status.isAway),
        encodeText(content.status.awayText),
        encodeText(content.status.profileText),
        encodeUnsigned32(content.status.warningLevel),
      ];
    case "warning":
      return [encodeUnsigned32(WARNING_CODE), encodeUnsigned64(BigInt(content.sentAt))];
  }
}

/**
 * Writes a whisper.
 *
 * @param content The whisper.
 * @returns The readable bytes, which still have to be sealed.
 */
export function encodeWhisper(content: WhisperContent): Uint8Array {

  // The number of the whisper comes first.
  return concatenateBytes(encodeWhisperParts(content));
}

/**
 * Reads a short text.
 *
 * @param reader The reader in front of the text.
 * @returns The text. The function throws when it is too long.
 */
function readShortText(reader: BinaryReader): string {

  // The text comes from another person.
  const text = readText(reader);

  // A longer text would flood the windows.
  if (text.length > MAXIMUM_STATUS_TEXT_LENGTH) {

    // Refuse the whisper.
    throw new DecodingError("A status text is too long.");
  }

  // Return the checked text.
  return text;
}

/**
 * Reads a status.
 *
 * @param reader The reader in front of the status.
 * @returns The status.
 */
function readPersonStatus(reader: BinaryReader): PersonStatus {

  // Read the fields in the order in which they were written, and keep the level in its range.
  return {
    isAway: readBoolean(reader),
    awayText: readShortText(reader),
    profileText: readShortText(reader),
    warningLevel: Math.min(reader.readUnsigned32(), MAXIMUM_WARNING_LEVEL),
  };
}

/**
 * Reads a whisper.
 *
 * @param reader The reader at the start of the whisper.
 * @returns The whisper.
 */
function readWhisper(reader: BinaryReader): WhisperContent {

  // The number decides which fields follow.
  const whisperCode = reader.readUnsigned32();

  // Read the fields in the order in which they were written.
  switch (whisperCode) {
    case MESSAGE_CODE:
      return { kind: "message", message: readChatMessage(reader) };
    case STATUS_CODE:
      return { kind: "status", sentAt: Number(reader.readUnsigned64()), status: readPersonStatus(reader) };
    case WARNING_CODE:
      return { kind: "warning", sentAt: Number(reader.readUnsigned64()) };
    default:
      throw new DecodingError(`The whisper number ${whisperCode} is unknown.`);
  }
}

/**
 * Decodes a whisper.
 *
 * @param bytes The readable bytes.
 * @returns The whisper. The function throws when the bytes make no sense.
 */
export function decodeWhisper(bytes: Uint8Array): WhisperContent {

  // The whisper must fill all bytes.
  return decodeCompletely(bytes, readWhisper);
}
