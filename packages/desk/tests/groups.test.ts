/**
 * Tests the order of the buddy list, and that it survives on Incordex.
 */

// The test runner and the parts.
import { expect, test } from "bun:test";
import { createContact, EMPTY_ACCOUNT_STATE } from "@chatten/account-store";
import { convertTextToBytes } from "@incordex/primitives";
import { applyDiary, createDiaryContent, decodeDiary, encodeDiary } from "../source/diary.ts";
import { arrangeGroups, deleteGroup, renameGroup } from "../source/groups.ts";

/** An account with one buddy. */
const STATE = { ...EMPTY_ACCOUNT_STATE, contacts: [{ ...createContact("Mila", "Family"), nickname: "Sis", isFavorite: true }] };

/** A page that an older version has written. */
const OLD_PAGE = JSON.stringify({ version: 1, profileText: "hi", contacts: [{ screenName: "Mila", groupName: "Family", isBlocked: false, card: { isPresent: false } }] });

// Nobody may disappear from the list.
test("members follow their group", () => {

  // The new name counts for the members too.
  expect(renameGroup(STATE, "Family", " Home ")).toMatchObject({ groupNames: ["Buddies", "Home", "Co-Workers"], contacts: [{ groupName: "Home" }] });

  // An empty name changes nothing.
  expect(renameGroup(STATE, "Family", "  ")).toEqual({});

  // The members of a deleted group need another one.
  expect(deleteGroup(STATE, "Family")).toMatchObject({ groupNames: ["Buddies", "Co-Workers"], contacts: [{ groupName: "Buddies" }] });

  // A window with an old list cannot lose a group.
  expect(arrangeGroups(STATE, ["Chess", "Family"])).toEqual({ groupNames: ["Chess", "Family", "Buddies", "Co-Workers"] });
});

// A new computer gets everything from Incordex.
test("names and favorites come back with the diary, also from old pages", () => {

  // Write and read a page.
  const page = decodeDiary(encodeDiary(createDiaryContent(STATE)));

  // A new computer knows everything again.
  expect(applyDiary(EMPTY_ACCOUNT_STATE, page).contacts).toMatchObject([{ nickname: "Sis", isFavorite: true, groupName: "Family" }]);

  // The own page needs no other page.
  expect(applyDiary({ ...STATE, isDiaryOutdated: true }, page).isDiaryOutdated).toBe(false);

  // Old pages know less.
  expect(applyDiary(EMPTY_ACCOUNT_STATE, decodeDiary(convertTextToBytes(OLD_PAGE)))).toMatchObject({ profileText: "hi", contacts: [{ nickname: "", isAccepted: true }], groupNames: ["Buddies", "Family", "Co-Workers"] });
});
