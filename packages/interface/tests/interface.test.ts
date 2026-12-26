/**
 * Tests the parts of the interface that work without a window.
 */

// The test runner and the parts.
import { expect, test } from "bun:test";
import type { BuddyView } from "@chatten/desk-protocol";
import { MAXIMUM_TEXT_LENGTH, splitLongText } from "@chatten/messages";
import { readLinkAddress } from "../source/components/message-text.ts";
import { searchEmoji } from "../source/components/emoji-picker.ts";
import { fillIn } from "../source/foundation/language.ts";
import { describeDay } from "../source/foundation/times.ts";
import { cascadePlace, fitSize, isReachable, snapToEdge, type WindowPlace } from "../source/foundation/window-places.ts";
import { type BuddyGroup, createGroups, type GroupOptions } from "../source/windows/buddy-groups.ts";
import { findAccountProblem } from "../source/windows/register-view.ts";
import { findServerProblem } from "../source/components/server-form.ts";

/** A buddy about whom nothing special is known. */
const PLAIN_BUDDY: BuddyView = {
  screenName: "Mila",
  groupName: "Buddies",
  presence: "online",
  awayText: "",
  profileText: "",
  warningLevel: 0,
  pictureName: "",
  nickname: "",
  note: "",
  isFavorite: false,
  isMuted: false,
  isAwaited: false,
  isRequest: false,
  lastSeenAt: 0,
  unreadCount: 0,
  lastMessageAt: 0,
  isBlocked: false,
  hasKey: true,
  hasNewKey: false,
  safetyNumber: "",
  newSafetyNumber: "",
  isRoom: false,
  hasLeftRoom: false,
  members: [],
};

/** Different kinds of people. */
const PEOPLE = {
  groupNames: ["Buddies", "Family"],
  buddies: [
    { ...PLAIN_BUDDY, screenName: "Zoe" },
    { ...PLAIN_BUDDY, screenName: "Ben", presence: "away" as const },
    { ...PLAIN_BUDDY, screenName: "Dad", groupName: "Family", presence: "offline" as const, isFavorite: true },
    { ...PLAIN_BUDDY, screenName: "Tim", presence: "offline" as const, nickname: "Chess club" },
    { ...PLAIN_BUDDY, screenName: "Eve", groupName: "", isRequest: true },
  ],
};

/** What most people want to see. */
const LIST_OPTIONS: GroupOptions = { tab: "online", order: "presence", areEmptyGroupsVisible: false, query: "" };

/** An ordinary screen. */
const SCREEN: WindowPlace = { left: 0, top: 0, width: 1920, height: 1080 };

/** An ordinary window. */
const WINDOW: WindowPlace = { left: 300, top: 200, width: 500, height: 440 };

/** Close enough to an edge to stick to it. */
const NEAR_DISTANCE = 9;

/** Too far away to stick to anything. */
const FAR_DISTANCE = 120;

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

/**
 * Writes groups as short texts.
 *
 * @param groups The groups.
 * @returns One text for each group.
 */
function summarizeGroups(groups: readonly BuddyGroup[]): readonly string[] {

  // The names say enough.
  return groups.map((group) => `${group.name}: ${listNames(group.buddies)}`);
}

/**
 * Writes the names of buddies.
 *
 * @param buddies The buddies.
 * @returns The names in order.
 */
function listNames(buddies: readonly BuddyView[]): string {

  // Only the screen names matter here.
  return buddies.map((buddy) => buddy.screenName).join(" ");
}

// Nobody may be there twice, and nobody may be missing.
test("everybody stands in one group of the buddy list", () => {

  // Strangers and favorites come first. The empty group is hidden.
  expect(summarizeGroups(createGroups(PEOPLE, LIST_OPTIONS))).toEqual(["Want to Talk: Eve", "Favorites: Dad", "Buddies: Zoe Ben", "Offline: Tim"]);

  // The second page shows the groups as they are.
  expect(summarizeGroups(createGroups(PEOPLE, { ...LIST_OPTIONS, tab: "setup", order: "name" }))).toEqual(["Buddies: Ben Tim Zoe", "Family: Dad"]);

  // The search knows nicknames.
  expect(summarizeGroups(createGroups(PEOPLE, { ...LIST_OPTIONS, query: " chess " }))).toEqual(["Found: Tim"]);
});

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

// A link must lead to where it says.
test("links are recognized with their real address", () => {

  // Short links get a safe start.
  expect(readLinkAddress("www.example.org/cats")).toBe("https://www.example.org/cats");

  // A letter of another alphabet that only looks like an "a" is visible in the address.
  expect(readLinkAddress("https://ex\u0430mple.org")).toContain("xn--");

  // Everything else stays text.
  expect(readLinkAddress("javascript:alert(1)")).toBe(NO_PROBLEM);
});

// The words must fit to the calendar, not to twenty-four hours.
test("yesterday starts at midnight", () => {

  // A few minutes after midnight.
  const earlyMoment = new Date("2026-03-02T00:05:00").getTime();

  // This was yesterday.
  expect(describeDay(new Date("2026-03-01T23:55:00").getTime(), earlyMoment)).toBe("Yesterday");

  // This is today.
  expect(describeDay(earlyMoment, earlyMoment)).toBe("Today");

  // Everything else has a date.
  expect(describeDay(new Date("2026-02-28T12:00:00").getTime(), earlyMoment)).toContain("28");
});

// People look for ideas, not for official names.
test("emoji are found by other words too", () => {

  // The official name of this one is "party popper".
  expect(JSON.stringify(searchEmoji("Celebration"))).toContain("🎉");
});

// Nobody puts a window exactly at the edge by hand.
test("a window close to an edge sticks to it", () => {

  // A few dots are missing at the right side, and the top is far away.
  const nearPlace: WindowPlace = { left: SCREEN.left + SCREEN.width - WINDOW.width - NEAR_DISTANCE, top: SCREEN.top + FAR_DISTANCE, width: WINDOW.width, height: WINDOW.height };

  // Only the side changes.
  expect(snapToEdge(nearPlace, [SCREEN])).toEqual({ ...nearPlace, left: SCREEN.left + SCREEN.width - WINDOW.width });

  // A window in the middle stays there.
  const freePlace: WindowPlace = { ...nearPlace, left: SCREEN.left + FAR_DISTANCE };

  // Nothing changes.
  expect(snapToEdge(freePlace, [SCREEN])).toEqual(freePlace);
});

// Very large words must not push the buttons out of the screen.
test("a window is never larger than the screen", () => {

  // This one fits.
  expect(fitSize(WINDOW.width, WINDOW.height, [SCREEN])).toEqual([WINDOW.width, WINDOW.height]);

  // This one is too high.
  expect(fitSize(WINDOW.width, SCREEN.height + FAR_DISTANCE, [SCREEN])).toEqual([WINDOW.width, SCREEN.height]);
});
