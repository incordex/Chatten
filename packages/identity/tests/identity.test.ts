/**
 * Tests that recovery words and passwords bring back exactly one identity.
 */

// The test runner and the identity.
import { expect, test } from "bun:test";
import { computeSafetyNumber, createSeed, decodeRecoveryWords, deriveIdentity, encodeRecoveryWords, lockVault, unlockVault } from "@chatten/identity";
import { createPresent } from "@incordex/primitives";

/** The seed of this test. */
const SEED = createSeed();

/** The number of recovery words. */
const WORD_COUNT = 24;

/** The right password. */
const PASSWORD = "swordfish";

// People write by hand, and not always neatly.
test("recovery words bring back the seed, also with untidy spaces and capital letters", () => {

  // Write the words down.
  const recoveryWords = encodeRecoveryWords(SEED);

  // Count them.
  expect(recoveryWords.split(" ")).toHaveLength(WORD_COUNT);

  // Read them again.
  expect(decodeRecoveryWords(`  ${recoveryWords.toUpperCase().replaceAll(" ", "\n ")} `)).toEqual(createPresent(SEED));
});

// A typing mistake must not open an empty account.
test("wrong recovery words are noticed", () => {

  // These words exist, but their checksum is wrong.
  expect(decodeRecoveryWords(Array.from({ length: WORD_COUNT }, () => "zoo").join(" ")).isPresent).toBe(false);
});

// The vault lies on a disk that others may read.
test("only the right password opens the vault", async () => {

  // Lock the seed.
  const vault = await lockVault(SEED, PASSWORD);

  // The right password opens it.
  expect(await unlockVault(vault, PASSWORD)).toEqual(createPresent(SEED));

  // Every other password does not.
  expect((await unlockVault(vault, `${PASSWORD}!`)).isPresent).toBe(false);
});

// People compare this number on the phone.
test("both sides see the same safety number, and nobody else does", () => {

  // Three people.
  const [alice, mila, stranger] = [deriveIdentity(SEED), deriveIdentity(createSeed()), deriveIdentity(createSeed())];

  // The order of the cards does not matter.
  expect(computeSafetyNumber(alice.keyCard, mila.keyCard)).toBe(computeSafetyNumber(mila.keyCard, alice.keyCard));

  // Another person in between changes the number.
  expect(computeSafetyNumber(alice.keyCard, stranger.keyCard)).not.toBe(computeSafetyNumber(alice.keyCard, mila.keyCard));
});
