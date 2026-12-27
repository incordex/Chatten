/**
 * Turns choices into what the Lite Client reads: the words of its command, and the file with the people.
 */

// The choices and the folder.
import { join } from "node:path";
import type { NodePeople } from "@chatten/account-store";
import type { NodeSettings } from "@chatten/desk-protocol";
import { decodeAddress } from "@incordex/wallet";

/** The Lite Client only answers programs on this computer. The system chooses the port, because a full node may use the usual one. */
const INTERFACE_ADDRESS = "127.0.0.1:0";

/** Others can come over every network of this computer. */
const EVERY_NETWORK = "0.0.0.0";

/** The file with the choices of the Lite Client. */
const CHOICE_FILE = "choices.txt";

/** The file with the headers of all blocks. */
const HEADER_FILE = "headers";

/** The file with the key that owns the deposit. */
const KEY_FILE = "deposit.key";

/** The file with the wanted deposit. */
const DEPOSIT_FILE = "deposit.txt";

/** The file that says whether held data takes part in the draws. */
const HELD_DATA_FILE = "earn-with-choices.txt";

/** Everything that an address has published belongs to the choice. */
const AUTHOR_KIND = "author";

/**
 * Names the file with the choices.
 *
 * @param folderPath The folder of the Lite Client.
 * @returns The path.
 */
export function nameChoiceFile(folderPath: string): string {

  // The Lite Client looks at it every few seconds.
  return join(folderPath, CHOICE_FILE);
}

/**
 * Names the file with the headers. It also leads to the running Lite Client.
 *
 * @param folderPath The folder of the Lite Client.
 * @returns The path.
 */
export function nameHeaderFile(folderPath: string): string {

  // The Lite Client chooses the same name.
  return join(folderPath, HEADER_FILE);
}

/**
 * Names the file with the key that owns the deposit.
 *
 * @param folderPath The folder of the Lite Client.
 * @returns The path.
 */
export function nameKeyFile(folderPath: string): string {

  // The command names the file, so the name is free.
  return join(folderPath, KEY_FILE);
}

/**
 * Names the file with the wanted deposit.
 *
 * @param folderPath The folder of the Lite Client.
 * @returns The path.
 */
export function nameDepositFile(folderPath: string): string {

  // The Lite Client looks at it in every round.
  return join(folderPath, DEPOSIT_FILE);
}

/**
 * Names the file that says whether held data takes part in the draws.
 *
 * @param folderPath The folder of the Lite Client.
 * @returns The path.
 */
export function nameHeldDataFile(folderPath: string): string {

  // The Lite Client looks at it in every round.
  return join(folderPath, HELD_DATA_FILE);
}

/**
 * Writes the command of the Lite Client.
 *
 * @param nodeSettings The choices of the person.
 * @param folderPath The folder of the Lite Client.
 * @param hasDeposit Whether the node has a deposit.
 * @returns The words.
 */
export function createNodeWords(nodeSettings: NodeSettings, folderPath: string, hasDeposit: boolean): readonly string[] {

  // Everything that is not named here keeps its standard value.
  return [
    "run",
    "--folder",
    folderPath,
    "--server",
    `${nodeSettings.lightHost}:${nodeSettings.lightPort}`,
    "--interface",
    INTERFACE_ADDRESS,
    "--limit",
    String(nodeSettings.spaceInMegabytes),
    ...(nodeSettings.isSharing ? ["--share", `${EVERY_NETWORK}:${nodeSettings.sharingPort}`] : []),
    ...(hasDeposit ? ["--key-file", nameKeyFile(folderPath)] : []),
  ];
}

/**
 * Writes a choice.
 *
 * @param walletAddress The address with which somebody pays for pages.
 * @returns The line for the Lite Client.
 */
export function createChoiceText(walletAddress: string): string {

  // Everybody pays for the own pages, so this covers chats, pictures, files and the buddy list.
  return `${AUTHOR_KIND} ${walletAddress}`;
}

/**
 * Tells whether the Lite Client understands an address.
 *
 * @param walletAddress The address.
 * @returns True when it does.
 */
function isUnderstood(walletAddress: string): boolean {

  // A wrong address is an error for Incordex.
  try {

    // The result does not matter.
    decodeAddress(walletAddress);

    // Nothing is wrong.
    return true;
  } catch {

    // The list is from before a change of the addresses.
    return false;
  }
}

/**
 * Lists the addresses of all accounts.
 *
 * @param nodePeople The people of all accounts.
 * @returns The addresses that the Lite Client understands.
 */
function listUnderstoodAddresses(nodePeople: NodePeople): readonly string[] {

  // One old address would stop the whole node. An account writes its list again at its next sign-on.
  return Object.values(nodePeople).flat().filter(isUnderstood);
}

/**
 * Writes the choices of all accounts.
 *
 * @param nodePeople The people of all accounts.
 * @returns One line for each person.
 */
export function createChoiceLines(nodePeople: NodePeople): string {

  // Two accounts can know the same person.
  return Array.from(new Set(listUnderstoodAddresses(nodePeople)), (walletAddress) => `${createChoiceText(walletAddress)}\n`).join("");
}
