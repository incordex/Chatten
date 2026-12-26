/**
 * Tests that no window ever draws a dangerous picture.
 */

// The test runner and the pictures.
import { expect, test } from "bun:test";
import { decodePicture, encodePicture, isBuddyPicture, MAXIMUM_PICTURE_BYTE_LENGTH, PICTURE_SIDE_LENGTH } from "@chatten/messages";
import { createTestPicture } from "@chatten/test-world";
import { concatenateBytes, convertHexadecimalToBytes } from "@incordex/primitives";

/** Fills the files. */
const FILLING_BYTE = 7;

/** A picture as Chatten creates it. */
const GOOD_PICTURE = createTestPicture(PICTURE_SIDE_LENGTH, FILLING_BYTE);

/** The largest size that such a file can claim. It would need several gigabytes of memory. */
const GIGANTIC_SIDE_LENGTH = 65_535;

/** The start of a file. */
const FILE_START = 0;

/** A file that ends inside of the segment with the size. */
const CUT_BYTE_LENGTH = 14;

/** A file whose first segment claims to have no length, which would lead a careless reader in a circle. */
const CIRCLE_FILE = "ffd8ffe000000000000000000000";

// Ordinary pictures must work.
test("a small photo of the right size is a buddy picture", () => {

  // The check skips the comment in front of the size.
  expect(isBuddyPicture(GOOD_PICTURE)).toBe(true);

  // The text form keeps every byte.
  expect(decodePicture(encodePicture(GOOD_PICTURE))).toEqual(GOOD_PICTURE);
});

// A few bytes could fill the whole memory of a buddy.
test("a file that claims a gigantic size is refused", () => {

  // The file itself is as small as the good one.
  expect(isBuddyPicture(createTestPicture(GIGANTIC_SIDE_LENGTH, FILLING_BYTE))).toBe(false);
});

// Other programs can send anything.
test("broken, large and foreign files are refused", () => {

  // The file ends too early.
  expect(isBuddyPicture(GOOD_PICTURE.slice(FILE_START, CUT_BYTE_LENGTH))).toBe(false);

  // The file is too large.
  expect(isBuddyPicture(concatenateBytes([GOOD_PICTURE, new Uint8Array(MAXIMUM_PICTURE_BYTE_LENGTH)]))).toBe(false);

  // The reader does not run in a circle.
  expect(isBuddyPicture(convertHexadecimalToBytes(CIRCLE_FILE))).toBe(false);

  // This is no photo at all.
  expect(isBuddyPicture(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBe(false);
});
