/**
 * Notices that Incordex has started a new chain, and removes what the own node has kept of the old one.
 *
 * A Lite Client refuses to work with blocks of another chain, so it would stay stopped forever.
 */

// The native tools for files, and the rules of Incordex.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { replaceFile } from "@chatten/account-store";
import { computeBlockIdentifier } from "@incordex/blocks";
import { createGenesisBlock, DEVELOPMENT_NETWORK_PARAMETERS } from "@incordex/chain";
import { EMPTY_STATE_ROOT } from "@incordex/contract-state";
import { convertBytesToHexadecimal } from "@incordex/primitives";

/** The file that names the chain of the folder. */
const CHAIN_FILE = "chain.txt";

/** Everything that the Lite Client has learned from the chain. The key and the size of a deposit are not among it. */
const CHAIN_CONTENT = ["headers", "catalogue.txt", "data", "validation", "earnings.json", "answered-data"];

/** A file or a whole folder, which can be missing. */
const FILE_OR_FOLDER = { recursive: true, force: true };

/** A folder that never had a chain. */
const NO_CHAIN = "";

/**
 * Names the chain that this version of Chatten works with.
 *
 * @returns The identifier of its first block.
 */
function nameChain(): string {

  // The first block follows from the rules, so nobody has to be asked.
  return convertBytesToHexadecimal(computeBlockIdentifier(createGenesisBlock(DEVELOPMENT_NETWORK_PARAMETERS, EMPTY_STATE_ROOT).header));
}

/**
 * Removes what the Lite Client has learned.
 *
 * @param folderPath The folder of the Lite Client.
 * @returns Nothing.
 */
function removeChainContent(folderPath: string): void {

  // Nobody can check this data any more, and the new chain does not know it.
  CHAIN_CONTENT.forEach((name) => rmSync(join(folderPath, name), FILE_OR_FOLDER));
}

/**
 * Prepares the folder for the present chain. The Lite Client must not run.
 *
 * @param folderPath The folder of the Lite Client.
 * @returns Nothing.
 */
export function preparePresentChain(folderPath: string): void {

  // The name lies beside the blocks.
  const chainPath = join(folderPath, CHAIN_FILE);

  // Folders from before this rule have no name.
  const knownChain = existsSync(chainPath) ? readFileSync(chainPath, "utf8") : NO_CHAIN;

  // This version knows only one chain.
  const presentChain = nameChain();

  // Most starts find the same chain.
  if (knownChain !== presentChain) {

    // Begin with the first block.
    removeChainContent(folderPath);

    // Remember it for the next start.
    replaceFile(chainPath, presentChain);
  }
}
