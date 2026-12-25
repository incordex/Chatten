/**
 * Recovery words. They are the seed in a form that fits on a piece of paper (BIP 39).
 */

// The word list comes from an audited library.
import { entropyToMnemonic, mnemonicToEntropy } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";

/** How many bytes a seed has. This gives twenty-four words. */
const SEED_BYTE_LENGTH = 32;

/** Finds the gaps between words, however many spaces or lines there are. */
const WORD_GAPS = /\s+/gu;

/** Separates the words. */
const WORD_SEPARATOR = " ";

/**
 * Creates a new random seed.
 *
 * @returns The seed.
 */
export function createSeed(): Uint8Array {

  // The operating system supplies the randomness.
  return crypto.getRandomValues(new Uint8Array(SEED_BYTE_LENGTH));
}

/**
 * Writes a seed as words.
 *
 * @param seed The seed.
 * @returns Twenty-four words.
 */
export function encodeRecoveryWords(seed: Uint8Array): string {

  // The library adds a checksum.
  return entropyToMnemonic(seed, wordlist);
}

/**
 * Reads a seed from words.
 *
 * @param recoveryWords The words as typed.
 * @returns The seed, or an absent value when a word is wrong or missing.
 */
export function decodeRecoveryWords(recoveryWords: string): Optional<Uint8Array> {

  // The library reports wrong words with an error.
  try {

    // Forgive capital letters and extra spaces.
    const seed = mnemonicToEntropy(recoveryWords.trim().toLowerCase().replace(WORD_GAPS, WORD_SEPARATOR), wordlist);

    // Shorter lists of words belong to other programs.
    return seed.length === SEED_BYTE_LENGTH ? createPresent(Uint8Array.from(seed)) : ABSENT;
  } catch {

    // The caller asks the person to look again.
    return ABSENT;
  }
}
