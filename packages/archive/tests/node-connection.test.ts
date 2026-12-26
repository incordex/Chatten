/**
 * Tests which node gets the questions.
 */

// The test runner, the native servers and the connection.
import { expect, test } from "bun:test";
import { NodeConnection } from "@chatten/archive";
import { ABSENT, createPresent } from "@incordex/primitives";

/** The computer on which everything runs. */
const LOCAL_HOST = "127.0.0.1";

/** Lets the operating system choose a free port. */
const ANY_PORT = 0;

/** A block that everybody knows. */
const KNOWN_HEIGHT = 100;

/** The own node misses more than the newest block. */
const OLD_HEIGHT = 90;

/** The own node only misses the newest block. */
const NEARLY_NEW_HEIGHT = 99;

/** Nothing is known yet. */
const NO_HEIGHT = 0;

/**
 * Starts a server that hangs up at once, and counts who comes.
 *
 * @param name What it writes for each visitor.
 * @param visits The list for the names.
 * @returns The server.
 */
function startHangingServer(name: string, visits: string[]): Bun.TCPSocketListener {

  // The questions fail, but the choice is visible.
  return Bun.listen({
    hostname: LOCAL_HOST,
    port: ANY_PORT,
    socket: {
      open: (socket) => {

        // Somebody has chosen this server.
        visits.push(name);

        // Say nothing.
        socket.end();
      },
      data: () => {

        // The question does not matter.
      },
    },
  });
}

// The own node checks everything, but it must never make things worse.
test("the own node gets the questions as soon as it knows all blocks", async () => {

  // Write down who is asked.
  const visits: string[] = [];

  // The node of the settings.
  const farServer = startHangingServer("far", visits);

  // The own node.
  const nearServer = startHangingServer("near", visits);

  // The own node catches up during the test.
  let nearHeight = OLD_HEIGHT;

  // It only offers itself when it knows enough.
  const connection = new NodeConnection({ host: LOCAL_HOST, port: farServer.port }, (leastHeight) => (nearHeight >= leastHeight ? createPresent({ host: LOCAL_HOST, port: nearServer.port }) : ABSENT));

  /**
   * Chooses a node, and asks it something.
   *
   * @param knownHeight The newest known block.
   * @param hasFailed Whether the last question has failed.
   * @returns A promise that resolves after the answer.
   */
  async function ask(knownHeight: number, hasFailed: boolean): Promise<void> {

    // Choose first.
    connection.chooseNode(knownHeight, hasFailed);

    // Both servers hang up.
    await expect(connection.ask({ kind: "status-request" }, "status")).rejects.toThrow();
  }

  // Nobody knows how long the chain is.
  await ask(NO_HEIGHT, false);

  // The own node is behind.
  await ask(KNOWN_HEIGHT, false);

  // It has caught up.
  nearHeight = NEARLY_NEW_HEIGHT;

  // Now it is better.
  await ask(KNOWN_HEIGHT, false);

  // It has failed, so the other one is asked.
  await ask(KNOWN_HEIGHT, true);

  // The other one has failed too.
  await ask(KNOWN_HEIGHT, true);

  // Each step has gone to the right place.
  expect(visits).toEqual(["far", "far", "near", "far", "near"]);

  // End the first one.
  farServer.stop();

  // End the second one.
  nearServer.stop();
});
