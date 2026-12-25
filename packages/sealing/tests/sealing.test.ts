/**
 * Tests that only the two people of a chat can find and open its pages.
 */

// The test runner and the boxes.
import { expect, test } from "bun:test";
import { createSeed, deriveIdentity } from "@chatten/identity";
import { computeSlot, deriveConversationKeys, openBox, sealBytes } from "@chatten/sealing";
import { createPresent } from "@incordex/primitives";

/** The first person. */
const ALICE = deriveIdentity(createSeed());

/** The second person. */
const MILA = deriveIdentity(createSeed());

/** Somebody who listens. */
const STRANGER = deriveIdentity(createSeed());

/** What the box is for. */
const PURPOSE = "test";

/** A short content. */
const SHORT_CONTENT = new TextEncoder().encode("hi");

/** A longer content that fits into the same size. */
const LONGER_CONTENT = new TextEncoder().encode("hi, how are you doing today?");

/** The first page of a lane. */
const FIRST_PAGE = 0;

// Two people agree on keys without ever sending them.
test("both people derive the same keys, and a stranger does not", () => {

  // Each side uses the own secret and the card of the other.
  expect(deriveConversationKeys(ALICE, MILA.keyCard)).toEqual(deriveConversationKeys(MILA, ALICE.keyCard));

  // The stranger knows both cards, which is not enough.
  expect(deriveConversationKeys(STRANGER, MILA.keyCard)).not.toEqual(deriveConversationKeys(ALICE, MILA.keyCard));
});

// The seal must hold against everybody else.
test("a box opens only with its key and for its purpose", () => {

  // Seal with the keys of the chat.
  const { contentKey } = deriveConversationKeys(ALICE, MILA.keyCard);

  // Close the box.
  const box = sealBytes(contentKey, SHORT_CONTENT, PURPOSE);

  // The buddy opens it.
  expect(openBox(contentKey, box, PURPOSE)).toEqual(createPresent(SHORT_CONTENT));

  // A box cannot be moved to another place.
  expect(openBox(contentKey, box, "other").isPresent).toBe(false);

  // The stranger has another key.
  expect(openBox(deriveConversationKeys(STRANGER, MILA.keyCard).contentKey, box, PURPOSE).isPresent).toBe(false);
});

// The length of a message can give something away.
test("the size of a box does not tell how much was written", () => {

  // Use any key.
  const { contentKey } = deriveConversationKeys(ALICE, MILA.keyCard);

  // Both texts are padded to the same length.
  expect(sealBytes(contentKey, SHORT_CONTENT, PURPOSE)).toHaveLength(sealBytes(contentKey, LONGER_CONTENT, PURPOSE).length);
});

// Nobody can write over the pages of the other.
test("each writer has slots of their own", () => {

  // Use the keys of the chat.
  const { slotKey } = deriveConversationKeys(ALICE, MILA.keyCard);

  // The same page number leads to different places.
  expect(computeSlot(slotKey, ALICE.keyCard.agreementKey, FIRST_PAGE)).not.toBe(computeSlot(slotKey, MILA.keyCard.agreementKey, FIRST_PAGE));
});
