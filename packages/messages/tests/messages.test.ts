/**
 * Tests that messages survive the binary format, and that nonsense from other people is refused.
 */

// The test runner and the messages.
import { expect, test } from "bun:test";
import { type ChatMessage, createChatMessage, decodeMessagePage, encodeMessagePage, MAXIMUM_TEXT_LENGTH, PLAIN_STYLE } from "@chatten/messages";
import { DecodingError } from "@incordex/primitives";

/** A message with every feature. */
const DECORATED_MESSAGE: ChatMessage = createChatMessage("Grüße 🐱 :-)", { isBold: true, isItalic: false, isUnderlined: true, colorIndex: 4 });

/** The start of a page without its last byte. */
const PAGE_START = 0;

/** The position in front of the last byte. */
const BEFORE_LAST_BYTE = -1;

// Everything that was typed must come back.
test("a page keeps every detail of its messages", () => {

  // Two different messages show that the borders between them are right.
  const messages = [DECORATED_MESSAGE, createChatMessage("plain", PLAIN_STYLE)];

  // Write and read.
  expect(decodeMessagePage(encodeMessagePage(messages))).toEqual(messages);
});

// Pages come from other people, so they can be broken.
test("a page that ends too early is refused", () => {

  // Cut off the last byte.
  const brokenPage = encodeMessagePage([DECORATED_MESSAGE]).slice(PAGE_START, BEFORE_LAST_BYTE);

  // The reader must say that the data is wrong, not that the program is.
  expect(() => decodeMessagePage(brokenPage)).toThrow(DecodingError);
});

// Other programs can ignore the limit.
test("a message from somebody else cannot be longer than allowed", () => {

  // Pretend to be a program without the limit.
  const longMessage = { ...DECORATED_MESSAGE, text: "a".repeat(MAXIMUM_TEXT_LENGTH + "a".length) };

  // The writer or the reader must refuse it.
  expect(() => decodeMessagePage(encodeMessagePage([longMessage]))).toThrow();
});
