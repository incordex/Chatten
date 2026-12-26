/**
 * Tests that a visit survives a broken network, with a real IRC server.
 *
 * The tests need the Ergo IRC server. Set ERGO_PATH to its program, otherwise they are skipped.
 */

// The test runner, the world and the desk.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Desk } from "@chatten/desk";
import type { DeskEvent, DeskPhase, ServerSettings } from "@chatten/desk-protocol";
import { STANDARD_RHYTHM } from "@chatten/irc-client";
import { BreakableNetwork, ERGO_PATH, type IrcWorld, LOCAL_HOST, startIrcWorld } from "@chatten/test-world";
import { readElement } from "@incordex/primitives";

/** Every test takes less time than this. */
const TEST_LIMIT_IN_MILLISECONDS = 30_000;

/** The pause between two looks at the state. */
const LOOK_PAUSE_IN_MILLISECONDS = 20;

/** The longest wait for one thing. */
const WAITING_LIMIT_IN_MILLISECONDS = 10_000;

/** The only element of a list. */
const FIRST_POSITION = 0;

/** Nobody listens at this port. */
const DEAD_PORT = 1;

/** The pause between attempts in these tests. */
const QUICK_PAUSE_IN_MILLISECONDS = 100;

/** A new connection needs less time than this. */
const LONG_ENOUGH_IN_MILLISECONDS = 1_000;

/** The connection before a cut and the one after it. */
const TWO_CONNECTIONS = 2;

/** The last element is one step before the end. */
const LAST_COUNT = 1;

/** Whether the IRC server is installed. */
const hasIrcServer = ERGO_PATH !== "";

/** The running IRC server. The first element is the only one. */
const ircWorlds: IrcWorld[] = [];

/** One person behind a network that can break. */
interface Visitor {

  /** The desk. */
  readonly desk: Desk;

  /** The network. */
  readonly network: BreakableNetwork;

  /** Every phase of the visit, without repetitions. */
  readonly phases: DeskPhase[];
}

/**
 * Describes servers.
 *
 * @param ircPort The port of the IRC server.
 * @returns The settings. There is no Incordex node.
 */
function describeServers(ircPort: number): ServerSettings {

  // Everything runs on this computer.
  return { ircHost: LOCAL_HOST, ircPort, nodeHost: LOCAL_HOST, nodePort: DEAD_PORT };
}

/**
 * Lets a new person sign on through a network that can break.
 *
 * @param screenName The new screen name.
 * @returns A promise of the person, whose key does not exist yet.
 */
async function welcomeVisitor(screenName: string): Promise<Visitor> {

  // Lay the cable to the server.
  const network = await new BreakableNetwork(readElement(ircWorlds, FIRST_POSITION).port).open();

  // Collect the phases.
  const phases: DeskPhase[] = [];

  // Notes a new phase.
  const notePhase = (event: DeskEvent): void => {

    // Other events and repetitions do not matter.
    if (event.kind === "snapshot" && event.snapshot.phase !== phases.at(-LAST_COUNT)) {

      // Keep the order.
      phases.push(event.snapshot.phase);
    }
  };

  // Open a desk that tries again quickly.
  const desk = new Desk(mkdtempSync(join(tmpdir(), "chatten-visitor-")), notePhase, { ...STANDARD_RHYTHM, brokenPauses: [QUICK_PAUSE_IN_MILLISECONDS], limits: [] });

  // Tell where the servers are.
  await desk.executeCommand({ kind: "change-settings", settings: describeServers(network.port) });

  // Ask for the name.
  await desk.executeCommand({ kind: "sign-on", screenName, password: "correct-horse", isRegistration: true });

  // The server confirms it.
  await waitForPhase(phases, "choosing-key");

  // Return everything.
  return { desk, network, phases };
}

/**
 * Waits until a phase begins.
 *
 * @param phases The phases so far.
 * @param phase The phase.
 * @param deadline When to give up.
 * @returns A promise that resolves in this phase.
 */
async function waitForPhase(phases: readonly DeskPhase[], phase: DeskPhase, deadline = Date.now() + WAITING_LIMIT_IN_MILLISECONDS): Promise<void> {

  // Do not wait forever.
  if (Date.now() > deadline) {

    // The phases explain what went wrong.
    throw new Error(`Never ${phase}, but ${phases.join(", ")}.`);
  }

  // Look again after a pause.
  if (phases.at(-LAST_COUNT) !== phase) {

    // Give the others some time.
    await Bun.sleep(LOOK_PAUSE_IN_MILLISECONDS);

    // Look again.
    await waitForPhase(phases, phase, deadline);
  }
}

// One server is enough.
beforeAll(async () => {

  // Without the program, the tests are skipped.
  if (hasIrcServer) {

    // Start it.
    ircWorlds.push(await startIrcWorld());
  }
});

// Leave nothing running.
afterAll(() => {

  // Stop the server.
  ircWorlds.forEach((ircWorld) => ircWorld.close());
});

// The account stays open, and Setup can be changed meanwhile.
test.skipIf(!hasIrcServer)("a cut brings the person back to the same server", async () => {

  // Sign on.
  const { desk, network, phases } = await welcomeVisitor("Annika");

  // Make the key.
  await desk.executeCommand({ kind: "create-key" });

  // Everything works.
  await waitForPhase(phases, "online");

  // The person changes the server for the next time.
  await desk.executeCommand({ kind: "change-settings", settings: describeServers(DEAD_PORT) });

  // Somebody stumbles over the cable.
  network.cut();

  // The first attempt comes at once, and may be too quick for the windows to notice anything.
  await Bun.sleep(LONG_ENOUGH_IN_MILLISECONDS);

  // The visit goes on at the old server.
  await waitForPhase(phases, "online");

  // This is really a second connection.
  expect(network.connectionCount).toBe(TWO_CONNECTIONS);

  // Leave.
  desk.close();

  // Nobody was signed off in between.
  expect(phases).not.toContain("signed-off");

  // Take the network down.
  network.close();
}, TEST_LIMIT_IN_MILLISECONDS);

// Writing down twenty-four words takes longer than some networks last.
test.skipIf(!hasIrcServer)("a gap does not disturb somebody who chooses a key", async () => {

  // Sign on.
  const { desk, network, phases } = await welcomeVisitor("Bobby");

  // The network goes away.
  network.takeAway();

  // Several attempts fail.
  await Bun.sleep(QUICK_PAUSE_IN_MILLISECONDS + QUICK_PAUSE_IN_MILLISECONDS);

  // The person makes the key in the middle of the gap.
  await desk.executeCommand({ kind: "create-key" });

  // The account is open, although nobody is online.
  await waitForPhase(phases, "reconnecting");

  // The network comes back.
  network.repair();

  // The person is online.
  await waitForPhase(phases, "online");

  // Nothing had to be repeated.
  expect(phases).toEqual(["choosing-key", "signing-on", "reconnecting", "online"]);

  // Leave.
  desk.close();

  // Take the network down.
  network.close();
}, TEST_LIMIT_IN_MILLISECONDS);
