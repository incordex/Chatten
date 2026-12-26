/**
 * Tests that long whispers survive their trip over IRC.
 */

// The test runner and the whispers.
import { expect, test } from "bun:test";
import { createSeed, deriveIdentity } from "@chatten/identity";
import { createChatMessage, createIdentifier, PICTURE_SIDE_LENGTH, PLAIN_STYLE } from "@chatten/messages";
import { deriveConversationKeys, deriveRoomKeys } from "@chatten/sealing";
import { createTestPicture } from "@chatten/test-world";
import { type AssembledWhisper, createFrames, decodeWhisper, encodeWhisper, FrameAssembler, openRoomMessage, sealRoomMessage, sealWhisper, type WhisperContent } from "@chatten/whisper";
import { ABSENT, createPresent, DecodingError, type Optional } from "@incordex/primitives";

/** The sender. */
const SENDER = "mila";

/** The length of a content that needs several lines. */
const CONTENT_LENGTH = 1_500;

/** The one frame that completes a whisper. */
const LAST_FRAME_COUNT = 1;

/** The most characters that every IRC server lets through in one text. */
const MAXIMUM_LINE_LENGTH = 400;

/** How many bytes a secret has. */
const SECRET_BYTE_LENGTH = 32;

/** The second secret of two people. */
const PAIR_SECRET = "1f".repeat(SECRET_BYTE_LENGTH);

/** A content that needs several lines. */
const CONTENT = Uint8Array.from({ length: CONTENT_LENGTH }, (_byte, position) => position);

/**
 * Finds the longest frame.
 *
 * @param frames The frames.
 * @returns Its length.
 */
function measureLongestFrame(frames: readonly string[]): number {

  // Compare all of them.
  return Math.max(...frames.map((frame) => frame.length));
}

/**
 * Delivers frames one after another.
 *
 * @param assembler Puts them together.
 * @param frames The frames.
 * @returns What came out after each frame.
 */
function deliverFrames(assembler: FrameAssembler, frames: readonly string[]): readonly Optional<AssembledWhisper>[] {

  // The order of the list is the order of arrival.
  return frames.map((frame) => assembler.addFrame(SENDER, frame));
}

/**
 * Creates what comes out when only the last frame completes a whisper.
 *
 * @param frameCount The number of frames.
 * @returns The expected results.
 */
function createExpectedResults(frameCount: number): readonly Optional<AssembledWhisper>[] {

  // Everything before the last frame stays silent.
  return [...Array.from({ length: frameCount - LAST_FRAME_COUNT }, () => ABSENT), createPresent<AssembledWhisper>({ kind: "sealed", content: CONTENT })];
}

// IRC cuts lines that are too long.
test("a long whisper is complete only after its last frame, in any order", () => {

  // Cut the whisper into lines.
  const frames = createFrames("sealed", CONTENT);

  // Every line must fit.
  expect(measureLongestFrame(frames)).toBeLessThanOrEqual(MAXIMUM_LINE_LENGTH);

  // Deliver them in the wrong order. Only the last delivery completes the whisper.
  expect(deliverFrames(new FrameAssembler(), frames.toReversed())).toEqual(createExpectedResults(frames.length));
});

// A stranger could try to disturb a transfer.
test("frames of two people are never mixed", () => {

  // Cut the whisper into lines.
  const [firstFrame = "", ...otherFrames] = createFrames("sealed", CONTENT);

  // Put the lines together again.
  const assembler = new FrameAssembler();

  // Somebody else sends the first line.
  assembler.addFrame("stranger", firstFrame);

  // The whisper stays incomplete.
  expect(deliverFrames(assembler, otherFrames)).not.toContainEqual(createPresent({ kind: "sealed", content: CONTENT }));
});

// Not every notice comes from Chatten.
test("ordinary notices are left alone", () => {

  // Servers and other programs send texts too.
  expect(new FrameAssembler().addFrame(SENDER, "*** Looking up your hostname").isPresent).toBe(false);
});

/**
 * Writes and reads whispers.
 *
 * @param contents The whispers.
 * @returns What comes back.
 */
function repeatWhispers(contents: readonly WhisperContent[]): readonly WhisperContent[] {

  // Each whisper is alone.
  return contents.map((content) => decodeWhisper(encodeWhisper(content)));
}

// Typing signs and pictures use the same boxes as messages.
test("typing signs and pictures keep their content", () => {

  // One of each kind.
  const contents: readonly WhisperContent[] = [
    { kind: "typing", isTyping: true },
    { kind: "typing", isTyping: false },
    { kind: "picture-name", pictureName: "0123456789abcdef" },
    { kind: "picture-request" },
    { kind: "picture", pictureBytes: createTestPicture(PICTURE_SIDE_LENGTH, LAST_FRAME_COUNT) },
  ];

  // Write and read each of them.
  expect(repeatWhispers(contents)).toEqual([...contents]);
});

// A picture could be a trap.
test("a whisper with a dangerous picture is refused", () => {

  // The picture claims to be much larger than allowed.
  const whisperBytes = encodeWhisper({ kind: "picture", pictureBytes: createTestPicture(CONTENT_LENGTH, LAST_FRAME_COUNT) });

  // The reader does not pass it on.
  expect(() => decodeWhisper(whisperBytes)).toThrow(DecodingError);
});

// Servers slow down whoever sends many lines, so every saved line makes the chat faster.
test("a short whisper fits into one line and does not tell how much was written", () => {

  // The writer and the reader.
  const writer = deriveIdentity(createSeed());

  // Somebody else.
  const reader = deriveIdentity(createSeed());

  // The keys of their chat.
  const keys = deriveConversationKeys(writer, reader.keyCard, PAIR_SECRET);

  // A typing sign is the shortest whisper.
  const shortBox = sealWhisper(keys, writer.keyCard, { kind: "typing", isTyping: true });

  // A receipt is longer.
  const longerBox = sealWhisper(keys, writer.keyCard, { kind: "receipt", deliveredIdentifier: createIdentifier(), readIdentifier: createIdentifier() });

  // One line is enough.
  expect(createFrames("sealed", shortBox)).toHaveLength(LAST_FRAME_COUNT);

  // Both look the same from outside.
  expect(longerBox).toHaveLength(shortBox.length);
});

// Two people in a room may never have met.
test("only people with the secret of the room can read its messages, and nobody can write for somebody else", () => {

  // The writer and another member.
  const [writer, member] = [deriveIdentity(createSeed()), deriveIdentity(createSeed())];

  // The secret came with the invitation.
  const roomKeys = deriveRoomKeys(crypto.getRandomValues(new Uint8Array(SECRET_BYTE_LENGTH)));

  // Write into the room.
  const message = createChatMessage("Who is in?", PLAIN_STYLE);

  // Everybody gets the same whisper.
  const whisper = sealRoomMessage(roomKeys, writer.keyCard, SENDER, message);

  // The keys of the room open it.
  expect(openRoomMessage(roomKeys, writer.keyCard, whisper)).toEqual(createPresent(message));

  // The box belongs to its writer.
  expect(openRoomMessage(roomKeys, member.keyCard, whisper).isPresent).toBe(false);

  // Another secret opens nothing.
  expect(openRoomMessage(deriveRoomKeys(CONTENT), writer.keyCard, whisper).isPresent).toBe(false);
});
