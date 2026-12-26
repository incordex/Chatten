/**
 * Derives everything that a person needs from one secret seed.
 *
 * Because everything comes from the seed, the seed alone brings back the wallet, the buddies and all chats.
 */

// The key derivation, the key agreement and the hashes of Incordex.
import { x25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { computeTaggedHash, createLatticeKeyPair, LATTICE_SEED_BYTE_LENGTH, type LatticeKeyPair, spendingSignatureScheme } from "@incordex/cryptography";
import { convertBytesToHexadecimal, convertTextToBytes } from "@incordex/primitives";
import { computePublicKeyHash } from "@incordex/transactions";
import type { KeyCard } from "./key-card.ts";

/** Separates the keys of Chatten from the keys of every other program. */
const DERIVATION_SALT = convertTextToBytes("chatten/identity/1");

/** Every derived key has this many bytes. */
const KEY_BYTE_LENGTH = 32;

/** The purpose of the key that pays. */
const WALLET_PURPOSE = "wallet";

/** The purpose of the key that owns the beacon coin. */
const BEACON_PURPOSE = "beacon";

/** The purpose of the key that agrees on shared secrets. */
const AGREEMENT_PURPOSE = "agreement";

/** The purpose of the key pair that a quantum computer cannot break. */
const LATTICE_PURPOSE = "lattice";

/** Separates the hashes of these public keys from all other hashes. */
const LATTICE_KEY_TAG = "chatten/lattice-key";

/** The purpose of the key for the deposit of the own node. */
const NODE_PURPOSE = "node";

/** The purpose of the key for everything that only its owner may read. */
const DIARY_PURPOSE = "diary";

/** A person with all secret keys. It must never leave this computer. */
export interface Identity {

  /** Signs transactions that pay for pages. */
  readonly walletSecretKey: Uint8Array;

  /** Owns the deposit of the own node. It lies open on the computer while the node runs, so it says nothing about the other keys. */
  readonly nodeSecretKey: Uint8Array;

  /** Agrees on a shared secret with each buddy. */
  readonly agreementSecretKey: Uint8Array;

  /** Agrees on a second secret with each buddy, which a later quantum computer cannot find out either. */
  readonly latticeKeyPair: LatticeKeyPair;

  /** Seals the buddy list and the files on this computer. */
  readonly diaryKey: Uint8Array;

  /** The public half. */
  readonly keyCard: KeyCard;
}

/**
 * Derives one key.
 *
 * @param seed The secret seed.
 * @param purpose What the key is for.
 * @returns The key.
 */
function deriveKey(seed: Uint8Array, purpose: string): Uint8Array {

  // Different purposes give independent keys.
  return hkdf(sha256, seed, DERIVATION_SALT, convertTextToBytes(purpose), KEY_BYTE_LENGTH);
}

/**
 * Computes the short form of a public key. The key itself is too long for a card.
 *
 * @param publicKey The public key.
 * @returns The hash as hexadecimal digits.
 */
export function computeLatticeKeyHash(publicKey: Uint8Array): string {

  // Nobody can find another key with the same hash.
  return convertBytesToHexadecimal(computeTaggedHash(LATTICE_KEY_TAG, [publicKey]));
}

/**
 * Computes the owner hash that belongs to a secret key.
 *
 * @param secretKey The secret key.
 * @returns The owner hash as hexadecimal digits.
 */
function computeOwner(secretKey: Uint8Array): string {

  // Incordex identifies owners by the hash of their public key.
  return convertBytesToHexadecimal(computePublicKeyHash(spendingSignatureScheme.derivePublicKey(secretKey)));
}

/**
 * Derives a whole identity.
 *
 * @param seed The secret seed.
 * @returns The identity, which is always the same for the same seed.
 */
export function deriveIdentity(seed: Uint8Array): Identity {

  // Derive the key that pays.
  const walletSecretKey = deriveKey(seed, WALLET_PURPOSE);

  // Derive the key for shared secrets.
  const agreementSecretKey = deriveKey(seed, AGREEMENT_PURPOSE);

  // Derive the second pair for shared secrets, which needs a longer seed.
  const latticeKeyPair = createLatticeKeyPair(hkdf(sha256, seed, DERIVATION_SALT, convertTextToBytes(LATTICE_PURPOSE), LATTICE_SEED_BYTE_LENGTH));

  // The secret key of the beacon is not kept, because the beacon coin is never spent.
  const beaconOwner = computeOwner(deriveKey(seed, BEACON_PURPOSE));

  // Combine the secret keys with the public card.
  return {
    walletSecretKey,
    nodeSecretKey: deriveKey(seed, NODE_PURPOSE),
    agreementSecretKey,
    latticeKeyPair,
    diaryKey: deriveKey(seed, DIARY_PURPOSE),
    keyCard: {
      agreementKey: convertBytesToHexadecimal(x25519.getPublicKey(agreementSecretKey)),
      walletOwner: computeOwner(walletSecretKey),
      beaconOwner,
      latticeKeyHash: computeLatticeKeyHash(latticeKeyPair.publicKey),
    },
  };
}
