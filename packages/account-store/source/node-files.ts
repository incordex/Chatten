/**
 * The files about the own node: the choices, and whose data it holds.
 */

// The native file functions.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { NodeSettings } from "@chatten/desk-protocol";
import { replaceFile } from "./account-files.ts";

/** The name of the file with the choices. */
const NODE_SETTINGS_FILE = "node-settings.json";

/** The name of the file with the people of all accounts. */
const NODE_PEOPLE_FILE = "node-people.json";

/** The name of the file that tells to whom the deposit belongs. */
const DEPOSIT_OWNER_FILE = "node-deposit-owner.txt";

/** Nobody has a deposit. */
const NO_OWNER = "";

/** Creates missing parent directories too. */
const WITH_PARENTS = { recursive: true };

/** The choices of a new installation. The node needs space and traffic, so people switch it on themselves. */
export const STANDARD_NODE_SETTINGS: NodeSettings = { isSwitchedOn: false, lightHost: "127.0.0.1", lightPort: 7331, spaceInMegabytes: 1_000, isSharing: false, sharingPort: 7333 };

/** The wallet addresses whose data is held, by the screen name of the account that wants it. */
export type NodePeople = Readonly<Record<string, readonly string[]>>;

/**
 * Reads the choices.
 *
 * @param dataDirectory The directory of Chatten.
 * @returns The choices, with standard values for everything that is missing.
 */
export function readNodeSettings(dataDirectory: string): NodeSettings {

  // Name the file.
  const settingsPath = join(dataDirectory, NODE_SETTINGS_FILE);

  // Chatten wrote the file, so the cast is safe.
  return existsSync(settingsPath) ? { ...STANDARD_NODE_SETTINGS, ...(JSON.parse(readFileSync(settingsPath, "utf8")) as NodeSettings) } : STANDARD_NODE_SETTINGS;
}

/**
 * Keeps the choices.
 *
 * @param dataDirectory The directory of Chatten.
 * @param nodeSettings The choices.
 * @returns Nothing.
 */
export function writeNodeSettings(dataDirectory: string, nodeSettings: NodeSettings): void {

  // The first start also needs a directory.
  mkdirSync(dataDirectory, WITH_PARENTS);

  // Replace the whole file.
  replaceFile(join(dataDirectory, NODE_SETTINGS_FILE), JSON.stringify(nodeSettings));
}

/**
 * Reads whose data is held.
 *
 * @param dataDirectory The directory of Chatten.
 * @returns The people of all accounts.
 */
export function readNodePeople(dataDirectory: string): NodePeople {

  // Name the file.
  const peoplePath = join(dataDirectory, NODE_PEOPLE_FILE);

  // Chatten wrote the file, so the cast is safe.
  return existsSync(peoplePath) ? (JSON.parse(readFileSync(peoplePath, "utf8")) as NodePeople) : {};
}

/**
 * Keeps whose data is held.
 *
 * @param dataDirectory The directory of Chatten.
 * @param nodePeople The people of all accounts.
 * @returns Nothing.
 */
export function writeNodePeople(dataDirectory: string, nodePeople: NodePeople): void {

  // The first start also needs a directory.
  mkdirSync(dataDirectory, WITH_PARENTS);

  // Replace the whole file.
  replaceFile(join(dataDirectory, NODE_PEOPLE_FILE), JSON.stringify(nodePeople));
}

/**
 * Reads to whom the deposit of the own node belongs.
 *
 * @param dataDirectory The directory of Chatten.
 * @returns The screen name, or an empty text.
 */
export function readDepositOwner(dataDirectory: string): string {

  // Name the file.
  const ownerPath = join(dataDirectory, DEPOSIT_OWNER_FILE);

  // Most people have no deposit.
  return existsSync(ownerPath) ? readFileSync(ownerPath, "utf8") : NO_OWNER;
}

/**
 * Keeps to whom the deposit of the own node belongs.
 *
 * @param dataDirectory The directory of Chatten.
 * @param ownerName The screen name, or an empty text.
 * @returns Nothing.
 */
export function writeDepositOwner(dataDirectory: string, ownerName: string): void {

  // The first start also needs a directory.
  mkdirSync(dataDirectory, WITH_PARENTS);

  // Replace the whole file.
  replaceFile(join(dataDirectory, DEPOSIT_OWNER_FILE), ownerName);
}
