/**
 * The program behind the windows. It has two jobs: the desk, and the own node of Incordex as a second process.
 *
 * Both are in one file, because each file contains the whole runtime.
 */

// The two jobs.
import { runNodeProgram } from "@chatten/node-keeper";
import { runDesk } from "./run-desk.ts";
import { readNodeWords } from "./second-job.ts";

/** The words for the node, if this is the second process. */
const nodeWords = readNodeWords();

// The first word decides.
if (nodeWords.isPresent) {

  // The node runs until the desk ends. Nothing else may keep the process alive.
  process.exit(await runNodeProgram(nodeWords.value));
} else {

  // The windows have started this program.
  runDesk();
}
