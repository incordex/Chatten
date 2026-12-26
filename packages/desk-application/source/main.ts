/**
 * The desk as a program. The native windows start it, write commands to its input, and read events from its output.
 */

// The native tools for text streams.
import { createInterface } from "node:readline";
import { Desk } from "@chatten/desk";
import type { AddressedCommand } from "@chatten/desk-protocol";
import { readDataDirectory } from "./data-directory.ts";

/** The exit code of a program that ended as planned. */
const SUCCESS_EXIT_CODE = 0;

/** Everything behind the windows. */
const desk = new Desk(readDataDirectory(), (event) => {

  // One line is one event. The native side passes it to all windows.
  process.stdout.write(`${JSON.stringify(event)}\n`);
});

/** Reads one line at a time. */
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
