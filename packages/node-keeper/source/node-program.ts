/**
 * The second process. It is the same program as the desk, started with one more word, and contains only the Lite Client.
 */

// The native tools for processes, and the commands of the Lite Client.
import { constants, setPriority } from "node:os";
import { runLiteProgram } from "@incordex/lite-application";

/** The exit code when the Lite Client could not work. */
const FAILURE_EXIT_CODE = 1;

/** Asks the Lite Client to save everything and to end. */
const END_SIGNAL = "SIGTERM";

/**
 * Describes a failure in one line.
 *
 * @param failure Whatever was thrown.
 * @returns The explanation for people.
 */
function describeFailure(failure: unknown): string {

  // The errors of the Lite Client explain what to change.
  return failure instanceof Error ? failure.message : String(failure);
}

/**
 * Lets all other programs go first, because checking blocks can wait, but typing cannot.
 *
 * @returns Nothing.
 */
function lowerPriority(): void {

  // Some systems do not allow it.
  try {

    // The own process.
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  } catch (failure) {

    // The node works all the same.
    console.log(describeFailure(failure));
  }
}

/**
 * Runs the Lite Client until the desk ends.
 *
 * @param words The command and the options.
 * @returns A promise that resolves with the exit code.
 */
export async function runNodeProgram(words: readonly string[]): Promise<number> {

  // Stay in the background.
  lowerPriority();

  // The input ends together with the desk, also after a crash. This works the same on every system.
  process.stdin.on("end", () => process.emit(END_SIGNAL));

  // Nothing is ever written there, but the end is only noticed by somebody who reads.
  process.stdin.resume();

  // A problem belongs into the window.
  try {

    // The desk asks for the state, so nobody reads the reports.
    return await runLiteProgram(words, { programWords: [process.execPath], report: (text) => console.log(text) });
  } catch (failure) {

    // The desk shows the last line.
    console.error(describeFailure(failure));

    // Tell that something is wrong.
    return FAILURE_EXIT_CODE;
  }
}
