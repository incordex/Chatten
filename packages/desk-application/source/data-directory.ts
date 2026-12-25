/**
 * Finds the directory in which Chatten keeps its files.
 */

// The native tools for paths.
import { homedir } from "node:os";
import { join } from "node:path";

/** The environment variable that chooses another directory. */
const DIRECTORY_VARIABLE = "CHATTEN_DATA_DIRECTORY";

/** The standard directory in the home of the person. */
const STANDARD_DIRECTORY = ".chatten";

/**
 * Reads where the files are.
 *
 * @returns The directory.
 */
export function readDataDirectory(): string {

  // Another directory allows two people at one computer to try Chatten side by side.
  return process.env[DIRECTORY_VARIABLE] ?? join(homedir(), STANDARD_DIRECTORY);
}
