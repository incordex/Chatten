/**
 * Tests the text format of IRC and the rules for screen names.
 */

// The test runner and the client.
import { expect, test } from "bun:test";
import { formatIrcLine, isScreenName, parseIrcLine } from "@chatten/irc-client";

/** Names that everybody can have. */
const GOOD_NAMES: readonly string[] = ["Alice", "xXDragonXx", "sk8r_boi-99"];

/** The count when every name is refused. */
const NO_NAMES = 0;

/**
 * Counts the names that Chatten accepts.
 *
 * @param names The names.
 * @returns The number of accepted names.
 */
function countScreenNames(names: readonly string[]): number {

  // Check each name.
  return names.filter(isScreenName).length;
}

// The facts in front of a line decide who is trusted.
test("a line is taken apart into tags, sender, command and parameters", () => {

  // This is what a notice from a signed-on buddy looks like.
  const line = parseIrcLine("@account=MilaSk8r;time=2026-12-25T22:43:00Z :MilaSk8r!~u@host NOTICE Alice :hello there: friend");

  // The server vouches for the account.
  expect(line.tags).toEqual(new Map([["account", "MilaSk8r"], ["time", "2026-12-25T22:43:00Z"]]));

  // The nickname ends at the exclamation mark.
  expect(line.sender).toBe("MilaSk8r");

  // The command has no spaces.
  expect(line.command).toBe("NOTICE");

  // The last parameter keeps its spaces and colons.
  expect(line.parameters).toEqual(["Alice", "hello there: friend"]);
});

// A line break is the only dangerous character of IRC.
test("a text cannot smuggle a second command into a line", () => {

  // Somebody could paste a text with a line break.
  expect(formatIrcLine("NOTICE", ["MilaSk8r"], "hi\r\nQUIT")).toMatch(/^NOTICE MilaSk8r :hi +QUIT$/u);
});

// The names are also used for files and windows.
test("screen names follow the old rules", () => {

  // These names are fine.
  expect(countScreenNames(GOOD_NAMES)).toBe(GOOD_NAMES.length);

  // The third name has a Kelvin sign, which looks like a K. The last one is too long.
  expect(countScreenNames(["", "9lives", "\u212Aitten", "two words", "a", "a2345678901234567"])).toBe(NO_NAMES);
});
