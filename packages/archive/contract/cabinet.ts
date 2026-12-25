/**
 * The cabinet: a contract with one lockable drawer for every page.
 *
 * Everybody has a cabinet of their own. Only its owner can fill drawers, and a full drawer can never be changed.
 * The names of the drawers look random, so the cabinet does not tell with whom its owner chats.
 */

// Everything that a contract can use comes from this module.
import { type Address, Contract, PersistentMap } from "@incordex/contract-language";

/** What an empty drawer contains. */
const EMPTY_DRAWER = "";

/** The height that stands for "never filled". */
const NEVER = 0n;

/** Keeps the pages of one person. */
export class Cabinet extends Contract {

  /** The only one who can fill drawers. */
  private readonly owner: Address;

  /** The hash of the page in each drawer. */
  private readonly contentHashes = new PersistentMap<string, string>(EMPTY_DRAWER);

  /** The block in which each drawer was filled. */
  private readonly fillingHeights = new PersistentMap<string, bigint>(NEVER);

  /**
   * Sets up an empty cabinet.
   */
  constructor() {

    // Prepare the contract.
    super();

    // Whoever pays for the cabinet owns it.
    this.owner = this.context.caller;
  }

  /**
   * Puts a page into a drawer.
   *
   * @param slot The name of the drawer.
   * @param contentHash The hash under which Incordex keeps the page.
   * @returns True, because every problem stops the call.
   */
  fill(slot: string, contentHash: string): boolean {

    // Nobody else can write in the name of the owner.
    this.require(this.context.caller === this.owner, "This cabinet belongs to somebody else.");

    // History cannot be rewritten.
    this.require(!this.contentHashes.has(slot), "This drawer is already full.");

    // Keep the hash.
    this.contentHashes.write(slot, contentHash);

    // Keep the height, which tells how safe the page is.
    this.fillingHeights.write(slot, this.context.blockHeight);

    // Report the success.
    return true;
  }

  /**
   * Looks into a drawer.
   *
   * @param slot The name of the drawer.
   * @returns The hash of the page, or an empty text.
   */
  readContentHash(slot: string): string {

    // Unknown drawers are empty.
    return this.contentHashes.read(slot);
  }

  /**
   * Reads when a drawer was filled.
   *
   * @param slot The name of the drawer.
   * @returns The height of the block, or zero.
   */
  readFillingHeight(slot: string): bigint {

    // Unknown drawers were never filled.
    return this.fillingHeights.read(slot);
  }

  /**
   * Reads who owns the cabinet.
   *
   * @returns The owner.
   */
  readOwner(): Address {

    // The owner never changes.
    return this.owner;
  }
}
