/**
 * The vault. It keeps the seed on this computer, locked with the password of the screen name.
 */

// The native key derivation is slow on purpose, which makes guessing passwords expensive.
import { scrypt } from "node:crypto";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import {
  ABSENT,
  concatenateBytes,
  convertBytesToHexadecimal,
  convertHexadecimalToBytes,
  createPresent,
  type Optional,
} from "@incordex/primitives";

/** How many random bytes make two equal passwords look different. */
const SALT_BYTE_LENGTH = 16;

/** The random bytes of the cipher. */
const NONCE_BYTE_LENGTH = 24;

/** The start of a byte array. */
const FIRST_POSITION = 0;

/** The length of the derived key. */
const KEY_BYTE_LENGTH = 32;

/** How much work and memory one guess costs. This is about 128 megabytes. */
const SCRYPT_COST = 131_072;

/** How many blocks the derivation mixes at once. */
const SCRYPT_BLOCK_SIZE = 8;

/** How many derivations run side by side. */
const SCRYPT_PARALLELIZATION = 1;

/** The memory limit, which has to be above what the derivation needs. */
const SCRYPT_MAXIMUM_MEMORY = 268_435_456;

/** The content of the vault file. All fields are hexadecimal digits. */
export interface Vault {

  /** Random bytes for the key derivation. */
  readonly salt: string;

  /** The sealed seed with the random bytes of the cipher in front. */
  readonly sealedSeed: string;
}

/**
 * Derives the key of the vault from the password.
 *
 * @param password The password.
 * @param salt The random bytes.
 * @returns The key.
 */
function deriveVaultKey(password: string, salt: Uint8Array): Promise<Uint8Array> {

  // The derivation runs beside the main thread, so that the program stays responsive.
  return new Promise((resolve, reject) => {

    // Accents can be typed in two ways, and normalizing makes them equal.
    scrypt(
      password.normalize("NFKC"),
      salt,
      KEY_BYTE_LENGTH,
      { cost: SCRYPT_COST, blockSize: SCRYPT_BLOCK_SIZE, parallelization: SCRYPT_PARALLELIZATION, maxmem: SCRYPT_MAXIMUM_MEMORY },
      (failure, derivedKey) => {

        // The native function reports success with a missing error.
        if (failure instanceof Error) {

          // Pass the problem on.
          reject(failure);
        } else {

          // Hand the key over.
          resolve(Uint8Array.from(derivedKey));
        }
      },
    );
  });
}

/**
 * Locks a seed.
 *
 * @param seed The secret seed.
 * @param password The password.
 * @returns The vault, which is safe to write to a file.
 */
export async function lockVault(seed: Uint8Array, password: string): Promise<Vault> {

  // Every vault gets its own random bytes.
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTE_LENGTH));

  // The cipher needs random bytes too.
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTE_LENGTH));

  // Derive the key from the password.
  const vaultKey = await deriveVaultKey(password, salt);

  // Seal the seed.
  return { salt: convertBytesToHexadecimal(salt), sealedSeed: convertBytesToHexadecimal(concatenateBytes([nonce, xchacha20poly1305(vaultKey, nonce).encrypt(seed)])) };
}

/**
 * Unlocks a vault.
 *
 * @param vault The vault.
 * @param password The password.
 * @returns The seed, or an absent value when the password is wrong.
 */
export async function unlockVault(vault: Vault, password: string): Promise<Optional<Uint8Array>> {

  // Derive the key from the password.
  const vaultKey = await deriveVaultKey(password, convertHexadecimalToBytes(vault.salt));

  // Read the sealed bytes.
  const sealedBytes = convertHexadecimalToBytes(vault.sealedSeed);

  // The cipher reports a wrong key with an error.
  try {

    // The random bytes are in front.
    return createPresent(xchacha20poly1305(vaultKey, sealedBytes.subarray(FIRST_POSITION, NONCE_BYTE_LENGTH)).decrypt(sealedBytes.subarray(NONCE_BYTE_LENGTH)));
  } catch {

    // The caller asks for the recovery words.
    return ABSENT;
  }
}
