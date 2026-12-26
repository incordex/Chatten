/**
 * Stands in for the Lite Client in tests. It writes down each start, and then fails or waits, as the port says.
 */

// The native tools for files.
import { appendFileSync } from "node:fs";

/** The position of the first word, behind the program and its file. */
const FIRST_WORD = 2;

/** The file for the starts. The test passes it as the first word. */
const [diaryPath = ""] = process.argv.slice(FIRST_WORD);

/** With this address of a full node, the program fails at once. */
const FAILING_ADDRESS = "broken:1";

/** The exit code of a failure. */
const FAILURE_EXIT_CODE = 1;

// One line is one start.
appendFileSync(diaryPath, "start\n");

// The test chooses what happens.
if (process.argv.includes(FAILING_ADDRESS)) {

  // Say something before the end.
  console.error("A first line.\nThe disk is full.");

  // End with a problem.
  process.exit(FAILURE_EXIT_CODE);
}

// The input ends together with the keeper.
process.stdin.on("end", () => appendFileSync(diaryPath, "end\n"));

// Wait for it.
process.stdin.resume();
