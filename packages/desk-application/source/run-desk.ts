/**
 * The desk as a program. The native windows start it, write commands to its input, and read events from its output.
 */

// The native tools for text streams.
import { createInterface } from "node:readline";
import { Desk, STANDARD_DESK_RHYTHM } from "@chatten/desk";
import type { AddressedCommand } from "@chatten/desk-protocol";
import { createPresent } from "@incordex/primitives";
import { readDataDirectory } from "./data-directory.ts";
import { createNodeProgram } from "./second-job.ts";

/** The exit code of a program that ended as planned. */
const SUCCESS_EXIT_CODE = 0;

/** Nothing to remember. */
const NO_TEXT = "";

/** The command comes from no window. */
const NO_WINDOW = "";

/** Stands in front of a line that only the native side reads. Every event starts with a brace. */
const MEMORY_MARK = "!";

/**
 * Runs the desk until the windows are gone.
 *
 * @returns Nothing.
 */
export function runDesk(): void {

  // Everything behind the windows.
  const desk = new Desk(
    readDataDirectory(),
    (event) => {

      // One line is one event. The native side passes it to all windows.
      process.stdout.write(`${JSON.stringify(event)}\n`);
    },
    STANDARD_DESK_RHYTHM,
    (command) => {

      // The native side gives this line to the next desk after a crash. A line without a command makes it forget.
      process.stdout.write(`${MEMORY_MARK}${command.isPresent ? JSON.stringify({ command: command.value, windowLabel: NO_WINDOW } satisfies AddressedCommand) : NO_TEXT}\n`);
    },
    createPresent(createNodeProgram()),
  );

  // Read one line at a time.
  const commandReader = createInterface({ input: process.stdin });

  // One line is one command. Only the own windows can write here, so the cast is safe.
  commandReader.on("line", (commandText) => {

    // Only the windows of this program write here, so the cast is safe.
    const { command, windowLabel } = JSON.parse(commandText) as AddressedCommand;

    // A problem must not end the program.
    desk.executeCommand(command, windowLabel).catch((failure: unknown) => console.error(failure));
  });

  // The input ends when the windows are gone.
  commandReader.on("close", () => {

    // Sign off and keep the state.
    desk.close();

    // Timers would keep the program alive.
    process.exit(SUCCESS_EXIT_CODE);
  });

  // After a crash, the windows are open already and wait for the state.
  desk.executeCommand({ kind: "refresh" }).catch((failure: unknown) => console.error(failure));
}
