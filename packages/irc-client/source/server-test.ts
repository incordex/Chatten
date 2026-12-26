/**
 * Finds out whether an IRC server fits, without signing on.
 */

// The connection, the lines and the problems.
import { createProblem, NO_PROBLEM, type Problem } from "@chatten/foundation";
import { addCapabilities, CAPABILITY_QUESTION, CONTINUATION_MARK, hasRequiredCapabilities, MISSING_ABILITIES } from "./capabilities.ts";
import { parseIrcLine } from "./irc-line.ts";
import { type IrcServerAddress, openLineConnection } from "./line-connection.ts";

/** A server that needs longer than this is not usable. */
const ANSWER_LIMIT_IN_MILLISECONDS = 10_000;

/** The abilities stand in the last part of the answer. */
const LAST_POSITION = -1;

/** The position of the step in the answer. */
const STEP_POSITION = 1;

/** The position of the mark that says that more lines follow. */
const MARK_POSITION = 2;

/** Stands for a missing part of a line. */
const NO_TEXT = "";

/**
 * Asks a server what it can do.
 *
 * @param address Where the server listens.
 * @returns The problem. Its text is empty when the server fits.
 */
export function testIrcServer(address: IrcServerAddress): Promise<Problem> {

  // The connection reports its events through functions.
  return new Promise((resolve) => {

    // The list can come in several lines.
    const capabilities = new Set<string>();

    // Connect like at the sign-on.
    const connection = openLineConnection(address, {
      handleOpen: () => connection.sendLine(CAPABILITY_QUESTION),
      handleReached: () => {

        // Only what the server says matters here.
      },
      handleLine: (lineText) => {

        // Take the line apart.
        const { command, parameters } = parseIrcLine(lineText);

        // Everything else is only a greeting.
        if (command === "CAP" && parameters.at(STEP_POSITION) === "LS") {

          // Remember this part.
          addCapabilities(parameters.at(LAST_POSITION) ?? NO_TEXT, capabilities);

          // Decide after the last part.
          if (parameters.at(MARK_POSITION) !== CONTINUATION_MARK) {

            // Tell the result.
            finish(hasRequiredCapabilities(capabilities) ? NO_PROBLEM : MISSING_ABILITIES);
          }
        }
      },
      handleClose: (problem) => finish(problem),
    });

    // Do not wait forever.
    const limitTimer = setTimeout(() => finish(createProblem("The server takes too long to answer.", "retry")), ANSWER_LIMIT_IN_MILLISECONDS);

    /**
     * Ends the test. Later calls have no effect.
     *
     * @param problem The result.
     * @returns Nothing.
     */
    function finish(problem: Problem): void {

      // The time does not matter any more.
      clearTimeout(limitTimer);

      // Hang up.
      connection.close();

      // Tell the result.
      resolve(problem);
    }
  });
}
