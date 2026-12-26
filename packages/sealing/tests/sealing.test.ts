/**
 * Tests that only the two people of a chat can find and open its pages.
 */

// The test runner and the boxes.
import { expect, test } from "bun:test";
import { createSeed, deriveIdentity, type Identity } from "@chatten/identity";
import { computeSlot, deriveConversationKeys, deriveGreetingKeys, isLockingSide, lockPairSecret, openBox, openPairSecret, sealBytes } from "@chatten/sealing";
import { ABSENT, createPresent } from "@incordex/primitives";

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

/** How many bytes a secret has. */
const SECRET_BYTE_LENGTH = 32;

/** A second secret that both people have. */
const PAIR_SECRET = "1f".repeat(SECRET_BYTE_LENGTH);

/** Another second secret. */
const OTHER_PAIR_SECRET = "2e".repeat(SECRET_BYTE_LENGTH);

/** The first page of a lane. */
const FIRST_PAGE = 0;

// Two people agree on keys without ever sending them.
test("both people derive the same keys, and a stranger does not", () => {

  // Each side uses the own secret and the card of the other.
  expect(deriveConversationKeys(ALICE, MILA.keyCard, PAIR_SECRET)).toEqual(deriveConversationKeys(MILA, ALICE.keyCard, PAIR_SECRET));

  // A quantum computer could find out what the cards hide, but not the second secret.
  expect(deriveConversationKeys(ALICE, MILA.keyCard, PAIR_SECRET)).not.toEqual(deriveConversationKeys(ALICE, MILA.keyCard, OTHER_PAIR_SECRET));

  // Greetings never use the keys of messages.
  expect(deriveGreetingKeys(ALICE, MILA.keyCard)).toEqual(deriveGreetingKeys(MILA, ALICE.keyCard));

  // The stranger knows both cards, which is not enough.
  expect(deriveConversationKeys(STRANGER, MILA.keyCard, PAIR_SECRET)).not.toEqual(deriveConversationKeys(ALICE, MILA.keyCard, PAIR_SECRET));
});

// The seal must hold against everybody else.
test("a box opens only with its key and for its purpose", () => {

  // Seal with the keys of the chat.
  const { contentKey } = deriveConversationKeys(ALICE, MILA.keyCard, PAIR_SECRET);

  // Close the box.
  const box = sealBytes(contentKey, SHORT_CONTENT, PURPOSE);

  // The buddy opens it.
  expect(openBox(contentKey, box, PURPOSE)).toEqual(createPresent(SHORT_CONTENT));

  // A box cannot be moved to another place.
  expect(openBox(contentKey, box, "other").isPresent).toBe(false);

  // The stranger has another key.
  expect(openBox(deriveConversationKeys(STRANGER, MILA.keyCard, PAIR_SECRET).contentKey, box, PURPOSE).isPresent).toBe(false);
});

// The length of a message can give something away.
test("the size of a box does not tell how much was written", () => {

  // Use any key.
  const { contentKey } = deriveConversationKeys(ALICE, MILA.keyCard, PAIR_SECRET);

  // Both texts are padded to the same length.
  expect(sealBytes(contentKey, SHORT_CONTENT, PURPOSE)).toHaveLength(sealBytes(contentKey, LONGER_CONTENT, PURPOSE).length);
});

// Nobody can write over the pages of the other.
test("each writer has slots of their own", () => {

  // Use the keys of the chat.
  const { slotKey } = deriveConversationKeys(ALICE, MILA.keyCard, PAIR_SECRET);

  // The same page number leads to different places.
  expect(computeSlot(slotKey, ALICE.keyCard.agreementKey, FIRST_PAGE)).not.toBe(computeSlot(slotKey, MILA.keyCard.agreementKey, FIRST_PAGE));
});

/**
 * Finds out who locks the secret.
 *
 * @returns The locking side, and then the other one.
 */
function orderPeople(): readonly [Identity, Identity] {

  // The cards decide.
  return isLockingSide(ALICE, MILA.keyCard) ? [ALICE, MILA] : [MILA, ALICE];
}

// Chats are public forever, so they also need a secret that a later quantum computer cannot find out.
test("two people agree on a second secret, and always on the same one", () => {

  // Exactly one side locks.
  const [lockingPerson, openingPerson] = orderPeople();

  // The other side sees it the other way round.
  expect(isLockingSide(openingPerson, lockingPerson.keyCard)).toBe(false);

  // Lock a secret with the long key.
  const lockedPairSecret = lockPairSecret(lockingPerson, openingPerson.keyCard, openingPerson.latticeKeyPair.publicKey);

  // The key belongs to the card.
  expect(lockedPairSecret.isPresent && openPairSecret(openingPerson, lockedPairSecret.value.lockedSecret)).toEqual(createPresent(lockedPairSecret.isPresent ? lockedPairSecret.value.pairSecret : ""));

  // A lost answer can be sent again.
  expect(lockPairSecret(lockingPerson, openingPerson.keyCard, openingPerson.latticeKeyPair.publicKey)).toEqual(lockedPairSecret);
});

// Whoever controls the server could send a key of their own.
test("a long key that does not belong to the card is refused", () => {

  // Two people order themselves.
  const [lockingPerson, openingPerson] = orderPeople();

  // The stranger puts in another key.
  expect(lockPairSecret(lockingPerson, openingPerson.keyCard, STRANGER.latticeKeyPair.publicKey)).toEqual(ABSENT);

  // Half a key is no key.
  expect(lockPairSecret(lockingPerson, openingPerson.keyCard, SHORT_CONTENT)).toEqual(ABSENT);

  // Half a secret is no secret.
  expect(openPairSecret(openingPerson, SHORT_CONTENT)).toEqual(ABSENT);
});
