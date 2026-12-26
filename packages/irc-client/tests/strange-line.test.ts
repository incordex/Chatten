/**
 * Tests that a strange line of the server does not end the program.
 */

// The test runner, the native network and the client.
import { expect, test } from "bun:test";
import { type AddressInfo, createServer } from "node:net";
import { LOCAL_HOST } from "@chatten/test-world";
import { type LineHandler, openLineConnection } from "../source/line-connection.ts";

/** The system chooses a free port. */
const ANY_PORT = 0;

/** The line that breaks something. */
const STRANGE_LINE = "strange";

/** Three lines at once. */
const THREE_LINES = "first\r\nstrange\r\nlast\r\n";

/**
 * Creates a handler that cannot cope with the strange line.
 *
 * @param lines Collects the good lines.
 * @param finish Hears about the end.
 * @returns The handler.
 */
function createHandler(lines: string[], finish: () => void): LineHandler {

  // Return all four answers.
  return {
    handleOpen: () => {

      // The server speaks first.
    },
    handleReached: () => {

      // Nobody counts the attempts.
    },
    handleLine: (lineText) => {

      // This is a mistake of the program.
      if (lineText === STRANGE_LINE) {

        // Nobody has thought of it.
        throw new Error("Nobody has thought of this line.");
      }

      // Keep the others.
      lines.push(lineText);
    },
    handleClose: finish,
  };
}

// One broken handler ended the whole visit before.
test("the line after a strange line still arrives", async () => {

  // Say three lines to everybody.
  const server = createServer((socket) => socket.end(THREE_LINES));

  // Wait for the port.
  const port = await new Promise<number>((resolve) => server.listen(ANY_PORT, LOCAL_HOST, () => resolve((server.address() as AddressInfo).port)));

  // Collect the good lines.
  const lines: string[] = [];

  // Wait for the end.
  await new Promise<void>((resolve) => openLineConnection({ host: LOCAL_HOST, port }, createHandler(lines, resolve)));

  // Only the strange line is missing.
  expect(lines).toEqual(["first", "last"]);

  // Take the server down.
  server.close();
});
