/**
 * Tests that long whispers survive their trip over IRC.
 */

// The test runner and the whispers.
import { expect, test } from "bun:test";
import { type AssembledWhisper, createFrames, FrameAssembler } from "@chatten/whisper";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";

/** The sender. */
const SENDER = "mila";

/** The length of a content that needs several lines. */
const CONTENT_LENGTH = 1_500;

/** The one frame that completes a whisper. */
const LAST_FRAME_COUNT = 1;

/** The most characters that every IRC server lets through in one text. */
const MAXIMUM_LINE_LENGTH = 400;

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
