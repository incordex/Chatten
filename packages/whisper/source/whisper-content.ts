/**
 * What a whisper can say.
 */

// Whispers use the shared binary format.
import { type ChatMessage, encodeBoolean, encodeChatMessage, encodeRichMessage, encodeText, isBuddyPicture, isOrdinaryMessage, readBoolean, readChatMessage, readRichMessage, readText } from "@chatten/messages";
import { type BinaryReader, concatenateBytes, decodeCompletely, DecodingError, encodeByteString, encodeUnsigned32, encodeUnsigned64 } from "@incordex/primitives";

/** The number of a message. */
const MESSAGE_CODE = 1;

/** The number of a status. */
const STATUS_CODE = 2;

/** The number of a warning. */
const WARNING_CODE = 3;

/** The number of a sign that somebody types. */
const TYPING_CODE = 4;

/** The number of the name of a picture. */
const PICTURE_NAME_CODE = 5;

/** The number of a request for a picture. */
const PICTURE_REQUEST_CODE = 6;

/** The number of a picture. */
const PICTURE_CODE = 7;

/** The number of a message with special parts. Ordinary messages keep the first number, which every version knows. */
const RICH_MESSAGE_CODE = 8;

/** The number of a receipt. */
const RECEIPT_CODE = 9;

/** The number of a request for the long public key. Number 10 belonged to room messages without a box of their own, and stays unused. */
const KEY_REQUEST_CODE = 11;

/** The number of the long public key. */
const LONG_KEY_CODE = 12;

/** The number of a locked secret. */
const LOCKED_SECRET_CODE = 13;

/** The number of a message in a chat room. */
const ROOM_MESSAGE_CODE = 14;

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

/** Tells that the sender types, or has stopped. It is never kept anywhere. */
export interface TypingWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "typing";

  /** Whether the sender types right now. */
  readonly isTyping: boolean;
}

/** Tells which picture the sender has, so that the receiver can ask for it when it is new. */
export interface PictureNameWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "picture-name";

  /** The name of the picture. It is empty for somebody without a picture. */
  readonly pictureName: string;
}

/** Asks for the picture of the receiver. */
export interface PictureRequestWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "picture-request";
}

/** Carries the picture of the sender. */
export interface PictureWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "picture";

  /** The bytes of the picture. */
  readonly pictureBytes: Uint8Array;
}

/** Tells how far the messages of the buddy have come. */
export interface ReceiptWhisper {

  /** Identifies this content. */
  readonly kind: "receipt";

  /** The newest message that has arrived, or an empty text. */
  readonly deliveredIdentifier: string;

  /** The newest message that the person has read and may tell about, or an empty text. */
  readonly readIdentifier: string;
}

/** Asks for the long public key of the receiver, because the two have no second secret yet. */
export interface KeyRequestWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "key-request";
}

/** Shows the long public key of the sender. */
export interface LongKeyWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "long-key";

  /** The public key. */
  readonly publicKey: Uint8Array;
}

/** Carries the second secret, locked with the long public key of the receiver. */
export interface LockedSecretWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "locked-secret";

  /** The locked secret. */
  readonly lockedSecret: Uint8Array;
}

/** Carries a message of a chat room to one of its members. */
export interface RoomMessageWhisper {

  /** Identifies this kind of whisper. */
  readonly kind: "room-message";

  /** The name of the room. */
  readonly roomName: string;

  /** The message in a box that only opens with the keys of the room. Two members may never have met, so the keys of the whisper alone are not enough. */
  readonly box: Uint8Array;
}

/** Every possible whisper. */
export type WhisperContent =
  | MessageWhisper
  | RoomMessageWhisper
  | ReceiptWhisper
  | StatusWhisper
  | WarningWhisper
  | TypingWhisper
  | PictureNameWhisper
  | PictureRequestWhisper
  | PictureWhisper
  | KeyRequestWhisper
  | LongKeyWhisper
  | LockedSecretWhisper;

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
      return isOrdinaryMessage(content.message)
        ? [encodeUnsigned32(MESSAGE_CODE), encodeChatMessage(content.message)]
        : [encodeUnsigned32(RICH_MESSAGE_CODE), encodeRichMessage(content.message)];
    case "room-message":
      return [encodeUnsigned32(ROOM_MESSAGE_CODE), encodeText(content.roomName), encodeByteString(content.box)];
    case "receipt":
      return [encodeUnsigned32(RECEIPT_CODE), encodeText(content.deliveredIdentifier), encodeText(content.readIdentifier)];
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
    case "typing":
      return [encodeUnsigned32(TYPING_CODE), encodeBoolean(content.isTyping)];
    case "picture-name":
      return [encodeUnsigned32(PICTURE_NAME_CODE), encodeText(content.pictureName)];
    case "picture-request":
      return [encodeUnsigned32(PICTURE_REQUEST_CODE)];
    case "picture":
      return [encodeUnsigned32(PICTURE_CODE), encodeByteString(content.pictureBytes)];
    case "key-request":
      return [encodeUnsigned32(KEY_REQUEST_CODE)];
    case "long-key":
      return [encodeUnsigned32(LONG_KEY_CODE), encodeByteString(content.publicKey)];
    case "locked-secret":
      return [encodeUnsigned32(LOCKED_SECRET_CODE), encodeByteString(content.lockedSecret)];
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
 * Reads a picture.
 *
 * @param reader The reader in front of the picture.
 * @returns The bytes of the picture. The function throws when no window should draw them.
 */
function readPicture(reader: BinaryReader): Uint8Array {

  // The picture comes from another person.
  const pictureBytes = reader.readByteString();

  // A dangerous picture never reaches the windows.
  if (!isBuddyPicture(pictureBytes)) {

    // Refuse the whisper.
    throw new DecodingError("This is not a buddy picture.");
  }

  // Return the checked picture.
  return pictureBytes;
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
    case RICH_MESSAGE_CODE:
      return { kind: "message", message: readRichMessage(reader) };
    case ROOM_MESSAGE_CODE:
      return { kind: "room-message", roomName: readShortText(reader), box: reader.readByteString() };
    case RECEIPT_CODE:
      return { kind: "receipt", deliveredIdentifier: readShortText(reader), readIdentifier: readShortText(reader) };
    case STATUS_CODE:
      return { kind: "status", sentAt: Number(reader.readUnsigned64()), status: readPersonStatus(reader) };
    case WARNING_CODE:
      return { kind: "warning", sentAt: Number(reader.readUnsigned64()) };
    case TYPING_CODE:
      return { kind: "typing", isTyping: readBoolean(reader) };
    case PICTURE_NAME_CODE:
      return { kind: "picture-name", pictureName: readShortText(reader) };
    case PICTURE_REQUEST_CODE:
      return { kind: "picture-request" };
    case PICTURE_CODE:
      return { kind: "picture", pictureBytes: readPicture(reader) };
    case KEY_REQUEST_CODE:
      return { kind: "key-request" };
    case LONG_KEY_CODE:
      return { kind: "long-key", publicKey: reader.readByteString() };
    case LOCKED_SECRET_CODE:
      return { kind: "locked-secret", lockedSecret: reader.readByteString() };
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
