/**
 * Postage. Keeping a page forever costs a few units of Incordex coins, just like a stamp.
 */

// Typed amounts are checked with a pattern.
import { readPatternGroups } from "@chatten/foundation";

/** How many units one coin has. */
export const UNITS_PER_COIN = 1_000_000_000n;

/** The number of digits behind the decimal point. */
const FRACTION_LENGTH = 9;

/** Fills short fractions. */
const FILLING_DIGIT = "0";

/** The zeros at the end of a fraction, and a point without a fraction. */
const TRAILING_ZEROS = /\.?0+$/u;

/** The form of an amount: digits, and at most nine more behind a point. */
const AMOUNT_PATTERN = /^(?<whole>\d{1,8})(?:\.(?<fraction>\d{1,9}))?$/u;

/** The amount zero. */
export const NO_COINS = 0n;

/** Stands for a missing part of an amount. */
const ZERO_TEXT = "0";

/**
 * Writes an amount for people.
 *
 * @param amount The amount in units.
 * @returns The amount in coins.
 */
export function formatCoins(amount: bigint): string {

  // The fraction needs all of its digits first.
  const fraction = (amount % UNITS_PER_COIN).toString().padStart(FRACTION_LENGTH, FILLING_DIGIT);

  // Leave out everything that says nothing.
  return `${amount / UNITS_PER_COIN}.${fraction}`.replace(TRAILING_ZEROS, "");
}

/**
 * Reads an amount that a person typed.
 *
 * @param amountText The amount in coins.
 * @returns The amount in units. It is zero when the text is not an amount.
 */
export function parseCoins(amountText: string): bigint {

  // Take the text apart.
  const { whole = ZERO_TEXT, fraction = ZERO_TEXT } = readPatternGroups(AMOUNT_PATTERN, amountText.trim());

  // Put the units together.
  return BigInt(whole) * UNITS_PER_COIN + BigInt(fraction.padEnd(FRACTION_LENGTH, FILLING_DIGIT));
}
