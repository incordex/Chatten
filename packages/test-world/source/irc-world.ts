/**
 * Runs a real IRC server. The environment variable ERGO_PATH names the program (https://ergo.chat).
 */

// The native tools for files, processes and ports.
import { mkdtempSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LOCAL_HOST } from "./incordex-world.ts";

/** The Ergo program, or an empty text when it is not installed. */
export const ERGO_PATH = process.env["ERGO_PATH"] ?? "";

/** The name of the configuration file. */
const CONFIGURATION_FILE = "ircd.yaml";

/** The part of the standard configuration that opens ports. */
const LISTENERS_PATTERN = /listeners:\n[\s\S]*?\n {4}# sets the permissions/u;

/** The part of the standard configuration that needs translation files. */
const LANGUAGES_PATTERN = /(?<head>languages:\n[\s\S]*?enabled: )true/u;

/** The lowest port that the test uses. */
const LOWEST_PORT = 20_000;

/** The number of ports to choose from. */
const PORT_COUNT = 20_000;

/** The pause between two attempts to reach the server. */
const ATTEMPT_PAUSE_IN_MILLISECONDS = 100;

/** The most attempts to reach the server. */
const MAXIMUM_ATTEMPT_COUNT = 100;

/** The number of the last attempt. */
const NO_ATTEMPTS = 0;

/** One attempt. */
const ONE_ATTEMPT = 1;

/** A running IRC server. */
export interface IrcWorld {

  /** The port. */
  readonly port: number;

  /** Ends the server. */
  readonly close: () => void;
}

/**
 * Tries to reach a port.
 *
 * @param port The port.
 * @returns True when somebody listens there.
 */
function isPortOpen(port: number): Promise<boolean> {

  // The native socket reports both outcomes.
  return new Promise((resolve) => {

    // Try to connect.
    const socket = connect({ host: LOCAL_HOST, port }, () => {

      // Hang up at once.
      socket.destroy();

      // Somebody is there.
      resolve(true);
    });

    // Nobody is there.
    socket.on("error", () => resolve(false));
  });
}

/**
 * Waits until somebody listens on a port.
 *
 * @param port The port.
 * @param remainingAttempts How often to try.
 * @returns A promise that resolves when the port is open.
 */
async function waitForPort(port: number, remainingAttempts: number): Promise<void> {

  // Do not wait forever.
  if (remainingAttempts === NO_ATTEMPTS) {

    // The program probably did not start.
    throw new Error("The IRC server does not answer.");
  }

  // Try again after a pause.
  if (!(await isPortOpen(port))) {

    // Give the server some time.
    await Bun.sleep(ATTEMPT_PAUSE_IN_MILLISECONDS);

    // Use one attempt.
    return waitForPort(port, remainingAttempts - ONE_ATTEMPT);
  }
}

/**
 * Starts an IRC server with new and empty accounts.
 *
 * @returns The running server.
 */
export async function startIrcWorld(): Promise<IrcWorld> {

  // Keep all files of the server together.
  const directory = mkdtempSync(join(tmpdir(), "chatten-irc-"));

  // Choose a port that is probably free.
  const port = LOWEST_PORT + Math.floor(Math.random() * PORT_COUNT);

  // Start with the configuration that the program recommends.
  const standardConfiguration = Bun.spawnSync([ERGO_PATH, "defaultconfig"]).stdout.toString();

  // Open only one port, without encryption, on this computer.
  const configuration = standardConfiguration
    .replace(LISTENERS_PATTERN, `listeners:\n        "${LOCAL_HOST}:${port}": {}\n\n    # sets the permissions`)
    .replace(LANGUAGES_PATTERN, "$<head>false");

  // Write the configuration.
  writeFileSync(join(directory, CONFIGURATION_FILE), configuration);

  // Prepare the database.
  Bun.spawnSync([ERGO_PATH, "initdb", "--conf", CONFIGURATION_FILE], { cwd: directory });

  // Start the server.
  const serverProcess = Bun.spawn([ERGO_PATH, "run", "--conf", CONFIGURATION_FILE], { cwd: directory, stdout: "ignore", stderr: "ignore" });

  // Wait until it is ready.
  await waitForPort(port, MAXIMUM_ATTEMPT_COUNT);

  // Hand out only what others need.
  return { port, close: () => serverProcess.kill() };
}
