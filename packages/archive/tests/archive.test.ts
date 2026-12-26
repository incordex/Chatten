/**
 * Tests the parts of the archive that need no node. The desk tests cover the rest with a real node.
 */

// The test runner and the archive.
import { expect, test } from "bun:test";
import { formatCoins, parseCoins } from "@chatten/archive";
import { CABINET_BYTECODE } from "../source/cabinet-bytecode.ts";
import { compileCabinet } from "../tools/compile-cabinet.ts";

/** One coin and a half in the smallest unit. */
const COIN_AND_HALF = 1_500_000_000n;

/** The smallest amount. */
const ONE_UNIT = 1n;

/** Nothing. */
const NO_COINS = 0n;

// The compiled contract is part of the repository.
test("the stored bytecode belongs to the source of the contract", () => {

  // Everybody can check that nothing was slipped in.
  expect(CABINET_BYTECODE).toBe(compileCabinet());
});

// People see and type coins, and the program counts units.
test("amounts survive being shown and typed", () => {

  // Numbers with a point must not lose a unit.
  expect([COIN_AND_HALF, ONE_UNIT].map((amount) => parseCoins(formatCoins(amount)))).toEqual([COIN_AND_HALF, ONE_UNIT]);
});

// A typing mistake must not cost anything.
test("nonsense is no amount", () => {

  // None of these may turn into a payment.
  expect(["", "-1", "1e3", "abc", "0.0000000001"].every((amountText) => parseCoins(amountText) === NO_COINS)).toBe(true);
});
