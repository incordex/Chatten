/**
 * Tests the parts of the interface that work without a window.
 */

// The test runner and the parts.
import { expect, test } from "bun:test";
import { MAXIMUM_TEXT_LENGTH, splitLongText } from "@chatten/messages";
import { fillIn } from "../source/foundation/language.ts";
import { cascadePlace, isReachable, type WindowPlace } from "../source/foundation/window-places.ts";
import { findAccountProblem } from "../source/windows/register-view.ts";
import { findServerProblem } from "../source/windows/setup-window.ts";

/** An ordinary screen. */
const SCREEN: WindowPlace = { left: 0, top: 0, width: 1920, height: 1080 };

/** An ordinary window. */
const WINDOW: WindowPlace = { left: 300, top: 200, width: 500, height: 440 };

/** The same window on a second screen that is gone. */
const LOST_WINDOW: WindowPlace = { ...WINDOW, left: 2400 };

/** Settings that make sense. */
const GOOD_SETTINGS = { ircHost: "irc.example.org", ircPort: 6697, nodeHost: "127.0.0.1", nodePort: 7332 };

/** The number of words in a very long text. */
const WORD_COUNT = 700;

/** A text of several thousand characters. */
const LONG_TEXT = Array.from({ length: WORD_COUNT }, (_unused, position) => `word${position}`).join(" ");

/** Many emoji without a space, each two places long, after one letter that moves them to odd places. */
const EMOJI_TEXT = `a${"🐱".repeat(MAXIMUM_TEXT_LENGTH)}`;

/** Nothing is wrong. */
const NO_PROBLEM = "";

/**
 * Tells whether all parts fit into a message.
 *
 * @param parts The parts.
 * @returns True when none is empty or too long.
 */
function doPartsFit(parts: readonly string[]): boolean {

  // The desk would cut a longer part.
  return parts.every((part) => part.length > NO_PROBLEM.length && part.length <= MAXIMUM_TEXT_LENGTH);
}

// Nothing of a long text may get lost.
test("a long text becomes several messages with all its words", () => {

  // Cut it.
  const parts = splitLongText(LONG_TEXT);

  // Every part can be sent.
  expect(doPartsFit(parts)).toBe(true);

  // Together, they are the text.
  expect(parts.join(" ")).toBe(LONG_TEXT);
});

// Half an emoji is not readable.
test("an emoji stays in one piece", () => {

  // Cut a text without spaces.
  const parts = splitLongText(EMOJI_TEXT);

  // Every part can be sent.
  expect(doPartsFit(parts)).toBe(true);

  // Text that is not in one piece would not survive this.
  expect(parts.join("")).toBe(EMOJI_TEXT);

  // Every part is readable on its own.
  expect(parts.join("|").isWellFormed()).toBe(true);
});

// Spaces are no message.
test("an empty text sends nothing", () => {

  // Only spaces were typed.
  expect(splitLongText("  \n ")).toEqual([]);
});

// Texts of the desk have names in braces.
test("values replace the names in a text", () => {

  // The name appears twice.
  expect(fillIn("{name} and {name}: {level}%", { name: "Mila", level: "10" })).toBe("Mila and Mila: 10%");
});

// A second screen can be gone.
test("a window opens only where people can reach it", () => {

  // The usual place is good.
  expect(isReachable(WINDOW, [SCREEN])).toBe(true);

  // The other screen is gone.
  expect(isReachable(LOST_WINDOW, [SCREEN])).toBe(false);

  // A new chat covers the old one only partly.
  expect(cascadePlace(WINDOW)).not.toEqual(WINDOW);
});

// An empty field must not become a setting.
test("servers need a name and a whole number", () => {

  // These are good.
  expect(findServerProblem(GOOD_SETTINGS)).toBe(NO_PROBLEM);

  // An empty number field gives this value.
  expect(findServerProblem({ ...GOOD_SETTINGS, ircPort: Number("nothing") })).not.toBe(NO_PROBLEM);

  // A space is a typing error.
  expect(findServerProblem({ ...GOOD_SETTINGS, nodeHost: "my computer" })).not.toBe(NO_PROBLEM);
});

// A typing error in the password would lock people out.
test("a new account needs the same password twice", () => {

  // This is good.
  expect(findAccountProblem({ screenName: "MilaSk8r", password: "long-enough", repeatedPassword: "long-enough" })).toBe(NO_PROBLEM);

  // This has a typing error.
  expect(findAccountProblem({ screenName: "MilaSk8r", password: "long-enough", repeatedPassword: "long-enouhg" })).not.toBe(NO_PROBLEM);

  // This is no name.
  expect(findAccountProblem({ screenName: "8ball", password: "long-enough", repeatedPassword: "long-enough" })).not.toBe(NO_PROBLEM);
});
