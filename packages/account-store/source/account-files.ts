/**
 * The files of one screen name: the vault with the key, and the sealed state.
 */

// The native file functions.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Identity, lockVault, unlockVault, type Vault } from "@chatten/identity";
import { openBox, sealBytes } from "@chatten/sealing";
import { ABSENT, convertTextToBytes, createPresent, type Optional } from "@incordex/primitives";
import { type AccountState, completeAccountState, EMPTY_ACCOUNT_STATE } from "./account-state.ts";

/** The directory with one directory for each screen name. */
const ACCOUNTS_DIRECTORY = "accounts";

/** The file with the locked key. */
const VAULT_FILE = "vault.json";

/** The file with the sealed state. */
const STATE_FILE = "state.sealed";

/** The directory with photos and files. */
const ATTACHMENTS_DIRECTORY = "files";

/** The end of the name of a sealed file. */
const SEALED_SUFFIX = ".sealed";

/** Added to the name of a file while it is written. */
const UNFINISHED_SUFFIX = ".unfinished";

/** Separates the state from everything else that is sealed with the same key. */
const STATE_PURPOSE = "chatten/account-state/1";

/** Only the person can read the files. */
const PRIVATE_FILE_MODE = 0o600;

/** Characters that could lead out of the directory. */
const UNSAFE_CHARACTERS = /[^a-z0-9._-]/gu;

/** Creates missing parent directories too. */
const WITH_PARENTS = { recursive: true };

/**
 * Replaces a file in one step, so that a power cut never leaves half of it.
 *
 * @param filePath The file.
 * @param content The new content.
 * @returns Nothing.
 */
export function replaceFile(filePath: string, content: string | Uint8Array): void {

  // Write everything beside the old file.
  writeFileSync(`${filePath}${UNFINISHED_SUFFIX}`, content, { mode: PRIVATE_FILE_MODE });

  // Swap the files.
  renameSync(`${filePath}${UNFINISHED_SUFFIX}`, filePath);
}

/** Reads and writes the files of one screen name. */
export class AccountFiles {

  /** The directory of the screen name. */
  private readonly directoryPath: string;

  /** The file with the locked key. */
  private readonly vaultPath: string;

  /** The file with the sealed state. */
  private readonly statePath: string;

  /**
   * Finds the files of a screen name.
   *
   * @param dataDirectory The directory of Chatten.
   * @param serverName The IRC server, because the same name can belong to somebody else on another server.
   * @param accountName The screen name in lower case.
   */
  constructor(dataDirectory: string, serverName: string, accountName: string) {

    // Each server and each name has a directory of its own.
    this.directoryPath = join(dataDirectory, ACCOUNTS_DIRECTORY, `${accountName}@${serverName.toLowerCase()}`.replace(UNSAFE_CHARACTERS, "_"));

    // Name the vault.
    this.vaultPath = join(this.directoryPath, VAULT_FILE);

    // Name the state.
    this.statePath = join(this.directoryPath, STATE_FILE);
  }

  /**
   * Tells whether this computer knows a key for the screen name.
   *
   * @returns True when there is a vault.
   */
  hasVault(): boolean {

    // The content is checked later.
    return existsSync(this.vaultPath);
  }

  /**
   * Unlocks the key.
   *
   * @param password The password.
   * @returns The seed, or an absent value when there is none or when the password is wrong.
   */
  async readSeed(password: string): Promise<Optional<Uint8Array>> {

    // Without a vault, there is no key. Chatten wrote the file, so the cast is safe.
    return this.hasVault() ? unlockVault(JSON.parse(readFileSync(this.vaultPath, "utf8")) as Vault, password) : ABSENT;
  }

  /**
   * Locks a key and keeps it.
   *
   * @param seed The seed.
   * @param password The password.
   * @returns A promise that resolves when the file is complete.
   */
  async writeSeed(seed: Uint8Array, password: string): Promise<void> {

    // The derivation takes a moment.
    const vault = await lockVault(seed, password);

    // The first key also needs a directory.
    mkdirSync(this.directoryPath, WITH_PARENTS);

    // An older key is put aside and never deleted.
    if (this.hasVault()) {

      // The time makes the name unique.
      renameSync(this.vaultPath, `${this.vaultPath}.${Date.now()}`);
    }

    // Write the new vault.
    replaceFile(this.vaultPath, JSON.stringify(vault));
  }

  /**
   * Reads the state.
   *
   * @param identity The person.
   * @returns The state. It is empty when there is none, or when it belongs to another key.
   */
  readState(identity: Identity): AccountState {

    // A new computer starts empty, and Incordex fills the state again.
    if (!existsSync(this.statePath)) {

      // Start empty.
      return EMPTY_ACCOUNT_STATE;
    }

    // Decrypt the file.
    const openedState = openBox(identity.diaryKey, readFileSync(this.statePath), STATE_PURPOSE);

    // The box is authentic, so the cast is safe.
    return openedState.isPresent ? completeAccountState(JSON.parse(new TextDecoder().decode(openedState.value)) as AccountState) : EMPTY_ACCOUNT_STATE;
  }

  /**
   * Keeps the state.
   *
   * @param identity The person.
   * @param state The state.
   * @returns Nothing.
   */
  writeState(identity: Identity, state: AccountState): void {

    // Encrypt everything with the key of the person.
    replaceFile(this.statePath, sealBytes(identity.diaryKey, convertTextToBytes(JSON.stringify(state)), STATE_PURPOSE));
  }

  /**
   * Finds the place of a photo or a file.
   *
   * @param identifier The identifier of the message, which has only hexadecimal digits.
   * @returns The path.
   */
  private findAttachment(identifier: string): string {

    // Other signs never get into a path.
    return join(this.directoryPath, ATTACHMENTS_DIRECTORY, `${identifier.replace(UNSAFE_CHARACTERS, "_")}${SEALED_SUFFIX}`);
  }

  /**
   * Reads a photo or a file.
   *
   * @param identifier The identifier of the message.
   * @returns The sealed bytes, or an absent value when this computer does not have them.
   */
  readAttachment(identifier: string): Optional<Uint8Array> {

    // Find the file.
    const attachmentPath = this.findAttachment(identifier);

    // Incordex still has everything that is missing here.
    return existsSync(attachmentPath) ? createPresent(readFileSync(attachmentPath)) : ABSENT;
  }

  /**
   * Keeps a photo or a file.
   *
   * @param identifier The identifier of the message.
   * @param sealedBytes The sealed bytes.
   * @returns Nothing.
   */
  writeAttachment(identifier: string, sealedBytes: Uint8Array): void {

    // The first file needs a directory.
    mkdirSync(join(this.directoryPath, ATTACHMENTS_DIRECTORY), WITH_PARENTS);

    // Never leave half of a file.
    replaceFile(this.findAttachment(identifier), sealedBytes);
  }
}
