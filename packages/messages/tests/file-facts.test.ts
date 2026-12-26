/**
 * Tests what a message says about a file, because these facts come from other people.
 */

// The test runner and the facts.
import { expect, test } from "bun:test";
import { cleanFileName, countFileParts, createFileSecret, encodeFileFacts, FILE_PART_BYTE_LENGTH, isPromisedPhoto, MAXIMUM_FILE_BYTE_LENGTH, readFileFacts, selectFilePart } from "@chatten/messages";
import { createTestPicture } from "@chatten/test-world";
import { concatenateBytes, createNumberRange } from "@incordex/primitives";

/** The width and the height of the test photo. */
const SIDE_LENGTH = 640;

/** The width and the height of a photo that would fill the memory. */
const GIGANTIC_SIDE_LENGTH = 60_000;

/** Fills the test photo. */
const FILLING = 3;

/** A few bytes more than two parts. */
const THREE_PART_BYTE_LENGTH = FILE_PART_BYTE_LENGTH + FILE_PART_BYTE_LENGTH + FILLING;

/** The positions of the parts. */
const PART_POSITIONS: readonly number[] = createNumberRange(FILLING);

/** Good facts. */
const PHOTO_FACTS = { name: "cat.jpg", byteLength: 1_000, secret: createFileSecret(), isPhoto: true, width: SIDE_LENGTH, height: SIDE_LENGTH };

/**
 * Tells whether any details describe a file.
 *
 * @param detailTexts The details.
 * @returns True when at least one is accepted.
 */
function hasGoodDetails(detailTexts: readonly string[]): boolean {

  // Read each of them.
  return detailTexts.some((details) => readFileFacts({ kind: "file", details }).isPresent);
}

/**
 * Cuts a file into parts.
 *
 * @param fileBytes The file.
 * @returns The parts.
 */
function cutFile(fileBytes: Uint8Array): readonly Uint8Array[] {

  // Take every part.
  return PART_POSITIONS.map((position) => selectFilePart(fileBytes, position));
}

// Names of files can be dangerous on the computer of somebody else.
test("the name of a file never leaves its directory", () => {

  // Nobody can choose another directory.
  expect(cleanFileName("../../.ssh/keys")).toBe("_.._.ssh_keys");

  // Windows has more signs with a meaning.
  expect(cleanFileName("C:\\Windows\\a.txt")).toBe("C__Windows_a.txt");

  // A sign that turns the text around can hide what kind of file it is.
  expect(cleanFileName("photo\u202Egpj.exe")).toBe("photo_gpj.exe");

  // Something always remains.
  expect(cleanFileName("...")).toBe("file");
});

// Later versions and strangers can write anything.
test("facts that make no sense are refused", () => {

  // Good facts survive.
  expect(readFileFacts({ kind: "file", details: encodeFileFacts(PHOTO_FACTS) })).toMatchObject({ isPresent: true, value: PHOTO_FACTS });

  // A gigantic photo can only be saved.
  expect(readFileFacts({ kind: "file", details: JSON.stringify({ ...PHOTO_FACTS, width: GIGANTIC_SIDE_LENGTH }) })).toMatchObject({ isPresent: true, value: { isPhoto: false } });

  // None of these can be found on Incordex.
  expect(hasGoodDetails(["", "null", "[]", "{}", JSON.stringify({ ...PHOTO_FACTS, secret: "short" }), JSON.stringify({ ...PHOTO_FACTS, byteLength: MAXIMUM_FILE_BYTE_LENGTH + FILLING })])).toBe(false);
});

// A small file can claim to be a gigantic photo.
test("only the promised photo is drawn", () => {

  // This is the right one.
  expect(isPromisedPhoto(createTestPicture(SIDE_LENGTH, FILLING), PHOTO_FACTS)).toBe(true);

  // This one is much larger than promised.
  expect(isPromisedPhoto(createTestPicture(GIGANTIC_SIDE_LENGTH, FILLING), PHOTO_FACTS)).toBe(false);
});

// Every byte has to arrive.
test("a file is cut into parts without losing anything", () => {

  // The last part is very short.
  const fileBytes = new Uint8Array(THREE_PART_BYTE_LENGTH).fill(FILLING);

  // Three parts are needed.
  expect(countFileParts(fileBytes.length)).toBe(PART_POSITIONS.length);

  // Together they are the file.
  expect(concatenateBytes(cutFile(fileBytes))).toEqual(fileBytes);
});
