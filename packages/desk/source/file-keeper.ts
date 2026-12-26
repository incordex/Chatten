/**
 * Photos and files. The bytes lie in the cabinet of the writer, cut into parts and sealed with a key of their own.
 * The message carries this key, so only the people of the chat can open the file.
 *
 * A sealed copy stays on this computer, so that a photo appears at once the next time.
 */

// The files, the cabinets, the keys, and the facts in the message.
import type { AccountFiles } from "@chatten/account-store";
import type { ArchiveClient } from "@chatten/archive";
import type { KeyCard } from "@chatten/identity";
import { countFileParts, type FileFacts } from "@chatten/messages";
import { computeSlot, deriveFileKeys, openBox, sealBytes } from "@chatten/sealing";
import { ABSENT, concatenateBytes, convertHexadecimalToBytes, createPresent, type Optional } from "@incordex/primitives";
import { PAGE_PURPOSE } from "./postman.ts";

/** Separates the copy on this computer from the parts on Incordex. */
const COPY_PURPOSE = "chatten/file-copy";

/** The position of the first part. */
const FIRST_PART = 0;

/** The distance to the next part. */
const ONE_STEP = 1;

/** Keeps and finds photos and files. */
export class FileKeeper {

  /** The files on this computer. */
  private readonly files: AccountFiles;

  /** Works with cabinets. */
  private readonly client: ArchiveClient;

  /**
   * Prepares the keeper.
   *
   * @param files The files on this computer.
   * @param client Works with cabinets.
   */
  constructor(files: AccountFiles, client: ArchiveClient) {

    // Keep the first store.
    this.files = files;

    // Keep the second store.
    this.client = client;
  }

  /**
   * Keeps a copy on this computer.
   *
   * @param identifier The identifier of the message.
   * @param secret The secret of the file.
   * @param fileBytes The bytes.
   * @returns Nothing.
   */
  keepCopy(identifier: string, secret: string, fileBytes: Uint8Array): void {

    // The key is in the sealed state, so the copy is as safe as the message.
    this.files.writeAttachment(identifier, sealBytes(deriveFileKeys(convertHexadecimalToBytes(secret)).contentKey, fileBytes, COPY_PURPOSE));
  }

  /**
   * Reads the copy on this computer.
   *
   * @param identifier The identifier of the message.
   * @param secret The secret of the file.
   * @returns The bytes, or an absent value when there is no copy.
   */
  readCopy(identifier: string, secret: string): Optional<Uint8Array> {

    // Look for the sealed file.
    const sealedCopy = this.files.readAttachment(identifier);

    // A damaged copy counts as a missing one.
    return sealedCopy.isPresent ? openBox(deriveFileKeys(convertHexadecimalToBytes(secret)).contentKey, sealedCopy.value, COPY_PURPOSE) : ABSENT;
  }

  /**
   * Finds a file on this computer or on Incordex.
   *
   * @param identifier The identifier of the message.
   * @param facts What the message says about the file.
   * @param writerCard The key card of the writer.
   * @returns A promise of the bytes, or of an absent value when they have not arrived yet.
   */
  async findFile(identifier: string, facts: FileFacts, writerCard: KeyCard): Promise<Optional<Uint8Array>> {

    // The copy is much faster.
    const copy = this.readCopy(identifier, facts.secret);

    // Most files were here before.
    if (copy.isPresent) {

      // Nothing has to be loaded.
      return copy;
    }

    // Find the cabinet of the writer.
    const cabinetAddress = await this.client.findCabinet(writerCard);

    // Load all parts.
    const parts = cabinetAddress.isPresent ? await this.readParts(cabinetAddress.value, facts, writerCard.agreementKey, FIRST_PART) : [];

    // Put them together.
    const fileBytes = concatenateBytes(parts);

    // A part can still be on its way.
    if (fileBytes.length !== facts.byteLength) {

      // The window asks again later.
      return ABSENT;
    }

    // The next time is faster.
    this.keepCopy(identifier, facts.secret, fileBytes);

    // Return the file.
    return createPresent(fileBytes);
  }

  /**
   * Reads the parts of a file until one is missing.
   *
   * @param cabinetAddress The cabinet of the writer.
   * @param facts What the message says about the file.
   * @param writerKey The public key of the writer.
   * @param position The position of the next part.
   * @returns A promise of the parts in order.
   */
  private async readParts(cabinetAddress: string, facts: FileFacts, writerKey: string, position: number): Promise<readonly Uint8Array[]> {

    // The message says where the file ends.
    if (position >= countFileParts(facts.byteLength)) {

      // Nothing follows.
      return [];
    }

    // The keys grow out of the secret.
    const keys = deriveFileKeys(convertHexadecimalToBytes(facts.secret));

    // Compute the drawer.
    const slot = computeSlot(keys.slotKey, writerKey, position);

    // Read the drawer.
    const page = await this.client.readPage(cabinetAddress, slot);

    // Open the box.
    const part = page.isPresent ? openBox(keys.contentKey, page.value.sealedPage, `${PAGE_PURPOSE}${slot}`) : ABSENT;

    // Parts are kept in order, so a missing one ends the search.
    return part.isPresent ? [part.value, ...(await this.readParts(cabinetAddress, facts, writerKey, position + ONE_STEP))] : [];
  }
}
