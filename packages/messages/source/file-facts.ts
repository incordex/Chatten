/**
 * What a message says about a photo or a file. The bytes themselves lie on Incordex, sealed with a key of their own.
 *
 * The facts come from other people, so every one of them is checked before a window sees it.
 */

// Texts, optional values, and the size of photos.
import { ABSENT, convertBytesToHexadecimal, createPresent, type Optional } from "@incordex/primitives";
import { type PictureSize, readPhotoSize } from "./buddy-picture.ts";
import type { ChatMessage } from "./chat-message.ts";

/** The most bytes of one file. Every byte stays on Incordex forever, and somebody pays for it. */
export const MAXIMUM_FILE_BYTE_LENGTH = 4_194_304;

/** The bytes in one part. A block has room for about twice as many. */
export const FILE_PART_BYTE_LENGTH = 524_288;

/** The longest name of a file. */
const MAXIMUM_NAME_LENGTH = 120;

/** The longest side of a photo that a window draws. */
export const MAXIMUM_PHOTO_SIDE_LENGTH = 4_096;

/** A secret has exactly this form. */
const SECRET_PATTERN = /^[0-9a-f]{64}$/u;

/** Everything that systems do not like in the name of a file, and signs that turn the direction of a text. */
const UNSAFE_NAME_SIGNS = /[^\p{L}\p{N} ._()-]/gu;

/** Points at the start hide a file, and points or spaces at the end confuse Windows. */
const EDGE_SIGNS = /^[. ]+|[. ]+$/gu;

/** Replaces what is not safe. */
const SAFE_SIGN = "_";

/** The name of a file without a usable name. */
const STANDARD_NAME = "file";

/** The number of random bytes in the secret of a file. */
const SECRET_BYTE_LENGTH = 32;

/** Something that cannot be shown has no size. */
const NO_SIZE: PictureSize = { width: 0, height: 0 };

/** The first number that makes sense for a size. */
const SMALLEST_SIZE = 1;

/** What a message says about a file. */
export interface FileFacts {

  /** The name, without any directory. */
  readonly name: string;

  /** The size. */
  readonly byteLength: number;

  /** The secret from which the keys of the file grow, as hexadecimal digits. */
  readonly secret: string;

  /** Whether a window can show it as a photo. */
  readonly isPhoto: boolean;

  /** The width of a photo in pixels, or zero. */
  readonly width: number;

  /** The height of a photo in pixels, or zero. */
  readonly height: number;
}

/**
 * Makes the name of a file safe for every system.
 *
 * @param name The name from somebody else.
 * @returns A name without directories and special signs.
 */
export function cleanFileName(name: string): string {

  // Keep the end, because it tells what kind of file it is.
  const cleanName = name.normalize().replaceAll(UNSAFE_NAME_SIGNS, SAFE_SIGN).slice(-MAXIMUM_NAME_LENGTH).replaceAll(EDGE_SIGNS, "");

  // A name of dots alone is gone now.
  return cleanName === "" ? STANDARD_NAME : cleanName;
}

/**
 * Counts the parts of a file.
 *
 * @param byteLength The size of the file.
 * @returns The number of parts.
 */
export function countFileParts(byteLength: number): number {

  // The last part can be shorter.
  return Math.ceil(byteLength / FILE_PART_BYTE_LENGTH);
}

/**
 * Cuts one part out of a file.
 *
 * @param fileBytes The file.
 * @param position The position of the part.
 * @returns The bytes of the part.
 */
export function selectFilePart(fileBytes: Uint8Array, position: number): Uint8Array {

  // The end may lie behind the file.
  return fileBytes.subarray(position * FILE_PART_BYTE_LENGTH, position * FILE_PART_BYTE_LENGTH + FILE_PART_BYTE_LENGTH);
}

/**
 * Writes the facts for a message.
 *
 * @param facts The facts.
 * @returns The text.
 */
export function encodeFileFacts(facts: FileFacts): string {

  // Later versions can add facts, because unknown ones are ignored.
  return JSON.stringify(facts);
}

/**
 * Tells whether a number is a whole number in a range.
 *
 * @param value Something from another person.
 * @param smallest The smallest allowed number.
 * @param largest The largest allowed number.
 * @returns True when it is.
 */
function isWholeNumber(value: unknown, smallest: number, largest: number): value is number {

  // Everything else would end up in a calculation.
  return typeof value === "number" && Number.isInteger(value) && value >= smallest && value <= largest;
}

/**
 * Reads the object in the details of a message.
 *
 * @param details The details.
 * @returns The object. It is empty when the text is something else.
 */
export function readDetails(details: string): Readonly<Record<string, unknown>> {

  // The text can be anything.
  try {

    // Lists and texts have no names inside.
    return { ...(JSON.parse(details) as Readonly<Record<string, unknown>>) };
  } catch {

    // Nothing useful is inside.
    return {};
  }
}

/**
 * Reads the facts about a file.
 *
 * @param message The message.
 * @returns The facts, or an absent value when the message has no file or makes no sense.
 */
export function readFileFacts(message: Pick<ChatMessage, "kind" | "details">): Optional<FileFacts> {

  // Other messages have no file.
  if (message.kind !== "file") {

    // There is nothing to read.
    return ABSENT;
  }

  // Take the facts apart.
  const { name, byteLength, secret, isPhoto, width, height } = readDetails(message.details);

  // Without these, nobody can find the file.
  if (typeof name !== "string" || typeof secret !== "string" || !SECRET_PATTERN.test(secret) || !isWholeNumber(byteLength, SMALLEST_SIZE, MAXIMUM_FILE_BYTE_LENGTH)) {

    // The window says that it cannot read the message.
    return ABSENT;
  }

  // A photo needs a size, so that the window can keep a place for it.
  if (isPhoto === true && isWholeNumber(width, SMALLEST_SIZE, MAXIMUM_PHOTO_SIDE_LENGTH) && isWholeNumber(height, SMALLEST_SIZE, MAXIMUM_PHOTO_SIDE_LENGTH)) {

    // Return a photo.
    return createPresent({ name: cleanFileName(name), byteLength, secret, isPhoto: true, width, height });
  }

  // Everything else can only be saved.
  return createPresent({ name: cleanFileName(name), byteLength, secret, isPhoto: false, ...NO_SIZE });
}

/**
 * Creates the secret of a new file.
 *
 * @returns Random hexadecimal digits.
 */
export function createFileSecret(): string {

  // The system has the best random numbers.
  return convertBytesToHexadecimal(crypto.getRandomValues(new Uint8Array(SECRET_BYTE_LENGTH)));
}

/**
 * Reads the size of a photo that a window can draw.
 *
 * @param fileBytes The bytes of any file.
 * @returns The size. It is zero when this is no photo, or a gigantic one.
 */
export function readShowableSize(fileBytes: Uint8Array): PictureSize {

  // Only photos have a size.
  const photoSize = readPhotoSize(fileBytes);

  // Gigantic photos can still be saved.
  return photoSize.isPresent && Math.max(photoSize.value.width, photoSize.value.height) <= MAXIMUM_PHOTO_SIDE_LENGTH ? photoSize.value : NO_SIZE;
}

/**
 * Tells whether bytes are the photo that the message has promised. A small file can claim to be a gigantic photo.
 *
 * @param fileBytes The bytes.
 * @param facts What the message says.
 * @returns True when a window can draw them without danger.
 */
export function isPromisedPhoto(fileBytes: Uint8Array, facts: FileFacts): boolean {

  // Read the size from the file itself.
  const photoSize = readPhotoSize(fileBytes);

  // Both have to agree.
  return facts.isPhoto && photoSize.isPresent && photoSize.value.width === facts.width && photoSize.value.height === facts.height;
}

/**
 * Describes a message in one line, for quotes and saved chats.
 *
 * @param message The message.
 * @returns The words, or the name of the file.
 */
export function summarizeMessage(message: ChatMessage): string {

  // Look for a file.
  const facts = readFileFacts(message);

  // A file can come with words.
  return facts.isPresent ? [`[${facts.value.name}]`, message.text].join(" ").trim() : message.text;
}
