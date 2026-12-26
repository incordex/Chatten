/**
 * Starts this program a second time for another job.
 */

// The native tools for paths.
import { fileURLToPath } from "node:url";
import { ABSENT, createPresent, type Optional } from "@incordex/primitives";

/** The word that asks for the node. */
const NODE_WORD = "node";

/** The position of the first word, behind the program and its file. */
const FIRST_WORD = 2;

/** The position of the first word that belongs to the node. */
const FIRST_NODE_WORD = 3;

/** Bun shows the content of a finished program under these paths. */
const FINISHED_PROGRAM_PATTERN = /^(?:\/\$bunfs\/|[A-Za-z]:[\\/]~BUN[\\/])/u;

/**
 * Finds out whether this process is the node.
 *
 * @returns The words for the node, or an absent value for the desk.
 */
export function readNodeWords(): Optional<readonly string[]> {

  // The desk is started without a word.
  return process.argv[FIRST_WORD] === NODE_WORD ? createPresent(process.argv.slice(FIRST_NODE_WORD)) : ABSENT;
}

/**
 * Writes the words that start this program as a node.
 *
 * @returns The path of the program and its first words.
 */
export function createNodeProgram(): readonly string[] {

  // During development, Bun is the program, and it needs the file.
  return FINISHED_PROGRAM_PATTERN.test(Bun.main) ? [process.execPath, NODE_WORD] : [process.execPath, fileURLToPath(new URL("./main.ts", import.meta.url)), NODE_WORD];
}
