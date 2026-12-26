/**
 * Buddy pictures: small square photos that people show to their buddies.
 *
 * Pictures come from other people. A tiny file can claim to be a gigantic photo that fills the whole memory, so the
 * size is read from the file before any window draws it.
 */

// The encoding comes from an audited library.
import { base64 } from "@scure/base";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";

/** The width and the height of every picture in pixels. */
export const PICTURE_SIDE_LENGTH = 96;

/** The most bytes of a picture. So many still travel quickly over IRC. */
export const MAXIMUM_PICTURE_BYTE_LENGTH = 3_072;

/** Stands for somebody without a picture. */
export const NO_PICTURE = "";

/** What the name of a picture file in a web page starts with. */
const PICTURE_ADDRESS_START = "data:image/jpeg;base64,";

/** The first two bytes of every JPEG file. */
const FILE_SIGNATURE = 0xffd8;

/** The start of a file. */
const FILE_START = 0;

/** The first byte of every segment of the file. */
const SEGMENT_SIGN = 0xff;

/** Where the kind of a segment stands, counted from the start of the segment. */
const KIND_OFFSET = 1;

/** Where the length of a segment stands, counted from the start of the segment. */
const LENGTH_OFFSET = 2;

/** Where the height of the photo stands in its segment. */
const HEIGHT_OFFSET = 5;

/** Where the width of the photo stands in its segment. */
const WIDTH_OFFSET = 7;

/** How many bytes a segment needs at least so that its sizes can be read. */
const READABLE_BYTE_LENGTH = 9;

/** The length counts its own two bytes, so a smaller one is a trap. */
const MINIMUM_SEGMENT_LENGTH = 2;

/** The segment with the size of a baseline photo. */
const BASELINE_SIZE_KIND = 0xc0;

/** The segment with the size of an extended photo. */
const EXTENDED_SIZE_KIND = 0xc1;

/** The segment with the size of a progressive photo. */
const PROGRESSIVE_SIZE_KIND = 0xc2;

/** The segment with the codes of a photo. */
const CODE_TABLE_KIND = 0xc4;

/** The segment with the quality of a photo. */
const QUALITY_TABLE_KIND = 0xdb;

/** The segment with the distance between two fresh starts. */
const RESTART_KIND = 0xdd;

/** The segment with a comment. */
const COMMENT_KIND = 0xfe;

/** The kinds of segments that contain the size of the photo. */
const SIZE_SEGMENT_KINDS: ReadonlySet<number> = new Set([BASELINE_SIZE_KIND, EXTENDED_SIZE_KIND, PROGRESSIVE_SIZE_KIND]);

/** The kinds of segments with tables, which can stand in front of the size. */
const TABLE_SEGMENT_KINDS: ReadonlySet<number> = new Set([CODE_TABLE_KIND, QUALITY_TABLE_KIND, RESTART_KIND, COMMENT_KIND]);

/** The first kind of segment for additional facts. */
const FIRST_FACT_KIND = 0xe0;

/** The last kind of segment for additional facts. */
const LAST_FACT_KIND = 0xef;

/** The size of a photo. */
export interface PictureSize {

  /** The width in pixels. */
  readonly width: number;

  /** The height in pixels. */
  readonly height: number;
}

/**
 * Tells whether a segment may stand in front of the size.
 *
 * @param segmentKind The kind of the segment.
 * @returns True for tables and additional facts.
 */
function isSkippableSegment(segmentKind: number): boolean {

  // Everything else would be unusual, and unusual files are refused.
  return TABLE_SEGMENT_KINDS.has(segmentKind) || (segmentKind >= FIRST_FACT_KIND && segmentKind <= LAST_FACT_KIND);
}

/**
 * Finds the size of the photo.
 *
 * @param file The file.
 * @param segmentStart Where the next segment starts.
 * @returns The size, or an absent value when the file is unusual.
 */
function findPictureSize(file: DataView, segmentStart: number): Optional<PictureSize> {

  // A segment starts with a certain byte, and the file must not end inside of it.
  if (segmentStart + READABLE_BYTE_LENGTH > file.byteLength || file.getUint8(segmentStart) !== SEGMENT_SIGN) {

    // Refuse the file.
    return ABSENT;
  }

  // The kind tells what the segment contains.
  const segmentKind = file.getUint8(segmentStart + KIND_OFFSET);

  // The search ends at the size.
  if (SIZE_SEGMENT_KINDS.has(segmentKind)) {

    // Read both numbers.
    return createPresent({ width: file.getUint16(segmentStart + WIDTH_OFFSET), height: file.getUint16(segmentStart + HEIGHT_OFFSET) });
  }

  // The length leads to the next segment.
  const segmentLength = file.getUint16(segmentStart + LENGTH_OFFSET);

  // A length that is too small would lead in a circle.
  return isSkippableSegment(segmentKind) && segmentLength >= MINIMUM_SEGMENT_LENGTH ? findPictureSize(file, segmentStart + LENGTH_OFFSET + segmentLength) : ABSENT;
}

/**
 * Reads the size of a photo from its file.
 *
 * @param bytes The bytes.
 * @returns The size, or an absent value when this is no JPEG file.
 */
export function readPhotoSize(bytes: Uint8Array): Optional<PictureSize> {

  // Numbers in the file have the larger byte first.
  const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Other files are not read any further.
  return bytes.length >= READABLE_BYTE_LENGTH && file.getUint16(FILE_START) === FILE_SIGNATURE ? findPictureSize(file, Uint16Array.BYTES_PER_ELEMENT) : ABSENT;
}

/**
 * Tells whether bytes are a picture that a window can draw without danger.
 *
 * @param bytes The bytes.
 * @returns True for a small JPEG file of the right size.
 */
export function isBuddyPicture(bytes: Uint8Array): boolean {

  // Find out how large the photo would be on a screen.
  const pictureSize = readPhotoSize(bytes);

  // Large files are too slow for IRC, and every other size of the photo is refused.
  return bytes.length <= MAXIMUM_PICTURE_BYTE_LENGTH && pictureSize.isPresent && pictureSize.value.width === PICTURE_SIDE_LENGTH && pictureSize.value.height === PICTURE_SIDE_LENGTH;
}

/**
 * Creates the address under which a window can draw a picture.
 *
 * @param picture The picture in the base64 alphabet.
 * @returns The address, which contains the whole picture.
 */
export function createPictureAddress(picture: string): string {

  // The kind of file comes first.
  return `${PICTURE_ADDRESS_START}${picture}`;
}

/**
 * Takes the picture out of an address.
 *
 * @param pictureAddress The address, as a canvas creates it.
 * @returns The picture in the base64 alphabet.
 */
export function readPictureAddress(pictureAddress: string): string {

  // Only the start has to go.
  return pictureAddress.slice(PICTURE_ADDRESS_START.length);
}

/**
 * Writes the bytes of a picture as text, because the windows and the files work with text.
 *
 * @param pictureBytes The bytes.
 * @returns The picture in the base64 alphabet. It is empty when there are no bytes.
 */
export function encodePicture(pictureBytes: Uint8Array): string {

  // The library does the work.
  return base64.encode(pictureBytes);
}

/**
 * Reads the bytes of a picture.
 *
 * @param picture The picture in the base64 alphabet.
 * @returns The bytes. The function throws when the text has other characters.
 */
export function decodePicture(picture: string): Uint8Array {

  // The library does the work.
  return base64.decode(picture);
}
