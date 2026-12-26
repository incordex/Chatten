/**
 * Creates the smallest files that count as buddy pictures.
 */

// The shared byte functions.
import { concatenateBytes, convertHexadecimalToBytes } from "@incordex/primitives";

/** The signature of a JPEG file, a comment with two free bytes, and the start of the segment with the size. */
const FILE_START = "ffd8fffe00040000ffc0001108";

/** How many bytes follow the size, so that the file needs several lines on IRC. */
const FILLING_BYTE_LENGTH = 1_000;

/** The number of bytes for the height and the width. */
const SIZE_BYTE_LENGTH = 4;

/** Where the height stands. */
const HEIGHT_POSITION = 0;

/** Where the width stands. */
const WIDTH_POSITION = 2;

/**
 * Creates a file that claims to be a photo.
 *
 * @param sideLength The width and the height that the file claims.
 * @param fillingByte Tells files apart.
 * @returns The bytes. No window could draw them, but every check looks only at the start.
 */
export function createTestPicture(sideLength: number, fillingByte: number): Uint8Array {

  // The size has two numbers.
  const sizeBytes = new Uint8Array(SIZE_BYTE_LENGTH);

  // Numbers in such files start with the larger byte.
  const sizeView = new DataView(sizeBytes.buffer);

  // Write the height.
  sizeView.setUint16(HEIGHT_POSITION, sideLength);

  // Write the width.
  sizeView.setUint16(WIDTH_POSITION, sideLength);

  // Put the file together.
  return concatenateBytes([convertHexadecimalToBytes(FILE_START), sizeBytes, new Uint8Array(FILLING_BYTE_LENGTH).fill(fillingByte)]);
}
