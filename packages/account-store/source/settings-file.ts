/**
 * The file that remembers where the servers are. It contains nothing secret.
 */

// The native file functions.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ServerSettings } from "@chatten/desk-protocol";
import { replaceFile } from "./account-files.ts";

/** The name of the file. */
const SETTINGS_FILE = "settings.json";

/** Creates missing parent directories too. */
const WITH_PARENTS = { recursive: true };

/** The settings of a new installation. Both servers run on the same computer. */
export const STANDARD_SETTINGS: ServerSettings = { ircHost: "127.0.0.1", ircPort: 6667, nodeHost: "127.0.0.1", nodePort: 7332 };

/**
 * Reads the settings.
 *
 * @param dataDirectory The directory of Chatten.
 * @returns The settings, with standard values for everything that is missing.
 */
export function readSettings(dataDirectory: string): ServerSettings {

  // Name the file.
  const settingsPath = join(dataDirectory, SETTINGS_FILE);

  // Chatten wrote the file, so the cast is safe.
  return existsSync(settingsPath) ? { ...STANDARD_SETTINGS, ...(JSON.parse(readFileSync(settingsPath, "utf8")) as ServerSettings) } : STANDARD_SETTINGS;
}

/**
 * Keeps the settings.
 *
 * @param dataDirectory The directory of Chatten.
 * @param settings The settings.
 * @returns Nothing.
 */
export function writeSettings(dataDirectory: string, settings: ServerSettings): void {

  // The first start also needs a directory.
  mkdirSync(dataDirectory, WITH_PARENTS);

  // Replace the whole file.
  replaceFile(join(dataDirectory, SETTINGS_FILE), JSON.stringify(settings));
}
