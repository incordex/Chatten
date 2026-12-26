/**
 * Turns choices into what the Lite Client reads: the words of its command, and the file with the people.
 */

// The choices and the folder.
import { join } from "node:path";
import type { NodePeople } from "@chatten/account-store";
import type { NodeSettings } from "@chatten/desk-protocol";

/** The Lite Client only answers programs on this computer. The system chooses the port, because a full node may use the usual one. */
const INTERFACE_ADDRESS = "127.0.0.1:0";

/** Others can come over every network of this computer. */
const EVERY_NETWORK = "0.0.0.0";

/** The file with the choices of the Lite Client. */
const CHOICE_FILE = "choices.txt";

/** The file with the headers of all blocks. */
const HEADER_FILE = "headers";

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
 * Writes the command of the Lite Client.
 *
 * @param nodeSettings The choices of the person.
 * @param folderPath The folder of the Lite Client.
 * @returns The words.
 */
export function createNodeWords(nodeSettings: NodeSettings, folderPath: string): readonly string[] {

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
 * Writes the choices of all accounts.
 *
 * @param nodePeople The people of all accounts.
 * @returns One line for each person.
 */
export function createChoiceLines(nodePeople: NodePeople): string {

  // Two accounts can know the same person.
  return Array.from(new Set(Object.values(nodePeople).flat()), (walletAddress) => `${createChoiceText(walletAddress)}\n`).join("");
}
