/**
 * The second secret of two people. A quantum computer that is built later cannot find it out, although chats are public forever.
 *
 * One of the two shows a long public key. The other one locks a new secret with it and sends the locked secret back.
 * Who does what follows from the key cards, so both always agree about it.
 */

// The key exchange comes from Incordex.
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { computeLatticeKeyHash, type Identity, type KeyCard } from "@chatten/identity";
import { LATTICE_PUBLIC_KEY_BYTE_LENGTH, LOCKED_SECRET_BYTE_LENGTH, LOCKING_RANDOMNESS_BYTE_LENGTH, lockNewSecret, openLockedSecret } from "@incordex/cryptography";
import { ABSENT, convertBytesToHexadecimal, convertTextToBytes, createPresent, type Optional } from "@incordex/primitives";

/** Separates this use of the own secret key from all others. */
const LOCKING_SALT = convertTextToBytes("chatten/pair-secret/1");

/** A secret of two people, and the form in which it travels. */
export interface LockedPairSecret {

  /** The secret, as hexadecimal digits. */
  readonly pairSecret: string;

  /** The locked form for the other side. */
  readonly lockedSecret: Uint8Array;
}

/**
 * Tells which of two people locks the secret. The other one shows the long public key.
 *
 * @param identity The own identity.
 * @param buddyCard The card of the other person.
 * @returns True when the own side locks. The other side gets the opposite answer.
 */
export function isLockingSide(identity: Identity, buddyCard: KeyCard): boolean {

  // The keys are never equal, so exactly one side is smaller.
  return identity.keyCard.agreementKey < buddyCard.agreementKey;
}

/**
 * Locks the secret of two people. The same two people always get the same secret, so a lost answer can be sent again.
 *
 * @param identity The own identity.
 * @param buddyCard The trusted card of the other person.
 * @param publicKey The public key that the other person has sent.
 * @returns The secret, or an absent value when the key does not belong to the card.
 */
export function lockPairSecret(identity: Identity, buddyCard: KeyCard, publicKey: Uint8Array): Optional<LockedPairSecret> {

  // The card is trusted, and it names exactly one key.
  if (publicKey.length !== LATTICE_PUBLIC_KEY_BYTE_LENGTH || computeLatticeKeyHash(publicKey) !== buddyCard.latticeKeyHash) {

    // Somebody has sent a wrong key.
    return ABSENT;
  }

  // Only the own side can compute these bytes, and every other person leads to other ones.
  const randomness = hkdf(sha256, identity.latticeKeyPair.secretKey, LOCKING_SALT, convertTextToBytes(`${buddyCard.agreementKey}/${buddyCard.latticeKeyHash}`), LOCKING_RANDOMNESS_BYTE_LENGTH);

  // A card can also name a key that is no key.
  try {

    // Lock the secret.
    const { sharedSecret, lockedSecret } = lockNewSecret(publicKey, randomness);

    // The state of the account keeps texts.
    return createPresent({ pairSecret: convertBytesToHexadecimal(sharedSecret), lockedSecret });
  } catch {

    // There is no secret with this person.
    return ABSENT;
  }
}

/**
 * Opens the secret of two people.
 *
 * @param identity The own identity.
 * @param lockedSecret The locked secret from the other person.
 * @returns The secret as hexadecimal digits, or an absent value when the length is wrong.
 */
export function openPairSecret(identity: Identity, lockedSecret: Uint8Array): Optional<string> {

  // A changed secret opens too, but then nothing can be read with it.
  return lockedSecret.length === LOCKED_SECRET_BYTE_LENGTH ? createPresent(convertBytesToHexadecimal(openLockedSecret(lockedSecret, identity.latticeKeyPair.secretKey))) : ABSENT;
}
